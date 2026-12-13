use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::{eval_str, parse_expr};
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct KabatakuGenerator;

#[derive(Debug, Clone, Copy)]
enum KabatakuPattern {
    /// `a + b * c` (Easy)
    AddMul,
    /// `a - b * c` (Easy)
    SubMul,
    /// `a + b * (c + d)` (Medium)
    AddMulParen,
    /// `a - (b + c) * d` (Medium)
    SubParenMul,
    /// `a + b / c * d` with exact integer division `b = q * c` (Hard)
    AddDivMul,
    /// `(a + b) * c - d * e` (Hard)
    TwoGroupMulSub,
}

impl KabatakuPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::AddMul => "add_mul",
            Self::SubMul => "sub_mul",
            Self::AddMulParen => "add_mul_paren",
            Self::SubParenMul => "sub_paren_mul",
            Self::AddDivMul => "add_div_mul",
            Self::TwoGroupMulSub => "two_group_mul_sub",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "add_mul" => Some(Self::AddMul),
            "sub_mul" => Some(Self::SubMul),
            "add_mul_paren" => Some(Self::AddMulParen),
            "sub_paren_mul" => Some(Self::SubParenMul),
            "add_div_mul" => Some(Self::AddDivMul),
            "two_group_mul_sub" => Some(Self::TwoGroupMulSub),
            _ => None,
        }
    }
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan")))?
        .parse::<i64>()
        .map_err(|_| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat")))
}

fn scalar_distractor(
    val: ExactValue,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

impl TopicGenerator for KabatakuGenerator {
    fn id(&self) -> &'static str {
        "kabataku"
    }

    fn title(&self) -> &'static str {
        "Urutan Operasi (Kabataku)"
    }

    fn level(&self) -> &'static str {
        "sd"
    }

    fn sample_blueprint(&self, difficulty: Difficulty, rng: &mut SeededRng, seed: u64) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, expr_plain, prompt_latex) = match difficulty {
            Difficulty::Easy => {
                let pat = if rng.gen_bool() {
                    KabatakuPattern::AddMul
                } else {
                    KabatakuPattern::SubMul
                };
                let b = rng.gen_range_i64(2, 9);
                let c = rng.gen_range_i64(2, 9);
                let a = match pat {
                    KabatakuPattern::AddMul => rng.gen_range_i64(2, 18),
                    KabatakuPattern::SubMul => {
                        let prod = b * c;
                        rng.gen_range_i64(prod + 2, prod + 20)
                    }
                    _ => 10,
                };
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                match pat {
                    KabatakuPattern::AddMul => (pat, format!("{a} + {b} * {c}"), format!("{a} + {b} \\times {c}")),
                    _ => (pat, format!("{a} - {b} * {c}"), format!("{a} - {b} \\times {c}")),
                }
            }
            Difficulty::Medium => {
                let pat = if rng.gen_bool() {
                    KabatakuPattern::AddMulParen
                } else {
                    KabatakuPattern::SubParenMul
                };
                let c = rng.gen_range_i64(2, 8);
                let d = rng.gen_range_i64(2, 7);
                let b = rng.gen_range_i64(2, 7);
                let a = match pat {
                    KabatakuPattern::AddMulParen => rng.gen_range_i64(3, 18),
                    KabatakuPattern::SubParenMul => {
                        let prod = (b + c) * d;
                        rng.gen_range_i64(prod + 2, prod + 24)
                    }
                    _ => 12,
                };
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                match pat {
                    KabatakuPattern::AddMulParen => (
                        pat,
                        format!("{a} + {b} * ({c} + {d})"),
                        format!("{a} + {b} \\times ({c} + {d})"),
                    ),
                    _ => (
                        pat,
                        format!("{a} - ({b} + {c}) * {d}"),
                        format!("{a} - ({b} + {c}) \\times {d}"),
                    ),
                }
            }
            Difficulty::Hard => {
                let pat = if rng.gen_bool() {
                    KabatakuPattern::AddDivMul
                } else {
                    KabatakuPattern::TwoGroupMulSub
                };
                match pat {
                    KabatakuPattern::AddDivMul => {
                        // Constructive backward sampling: b = q * c so division is always exact.
                        let c = rng.gen_range_i64(2, 8);
                        let q = rng.gen_range_i64(2, 9);
                        let b = q * c;
                        let d = rng.gen_range_i64(2, 7);
                        let a = rng.gen_range_i64(3, 20);
                        parameters.insert("a".to_string(), a.to_string());
                        parameters.insert("b".to_string(), b.to_string());
                        parameters.insert("c".to_string(), c.to_string());
                        parameters.insert("d".to_string(), d.to_string());
                        (
                            pat,
                            format!("{a} + {b} / {c} * {d}"),
                            format!("{a} + {b} \\div {c} \\times {d}"),
                        )
                    }
                    _ => {
                        let a = rng.gen_range_i64(2, 8);
                        let b = rng.gen_range_i64(2, 8);
                        let c = rng.gen_range_i64(3, 8);
                        let d = rng.gen_range_i64(2, 6);
                        let e = rng.gen_range_i64(2, 6);
                        parameters.insert("a".to_string(), a.to_string());
                        parameters.insert("b".to_string(), b.to_string());
                        parameters.insert("c".to_string(), c.to_string());
                        parameters.insert("d".to_string(), d.to_string());
                        parameters.insert("e".to_string(), e.to_string());
                        (
                            pat,
                            format!("({a} + {b}) * {c} - {d} * {e}"),
                            format!("({a} + {b}) \\times {c} - {d} \\times {e}"),
                        )
                    }
                }
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text: "Hitung hasil dari operasi berikut sesuai urutan yang benar.".to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let _ast = parse_expr(&blueprint.expr_plain)?;
        let val = eval_str(&blueprint.expr_plain)?;
        let latex = val.to_latex();
        Ok((CanonicalAnswer::Scalar(val), latex))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .map(String::as_str)
            .unwrap_or("");
        let Some(pattern) = KabatakuPattern::parse(pat_str) else {
            // Generic blueprint fallback: evaluate a simple sign flip or left-grouped variant if possible.
            return vec![eval_str(&blueprint.expr_plain).map(|v| {
                scalar_distractor(
                    v.checked_neg(),
                    "kabataku_sign_error",
                    "Tanda positif atau negatif pada hasil akhir terbalik. Cek kembali operasi pengurangannya.",
                )
            }).map_err(GeneratorError::from)];
        };

        match pattern {
            KabatakuPattern::AddMul => {
                let (Ok(a), Ok(b), Ok(c)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Left-to-right (a + b) * c
                    eval_str(&format!("({a} + {b}) * {c}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Kamu menjumlahkan dulu dari kiri ke kanan. Kerjakan perkalian lebih dulu sebelum penjumlahan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Multiply treated as add (a + b + c)
                    eval_str(&format!("{a} + {b} + {c}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_mul_as_add",
                                "Tanda kali terhitung sebagai penjumlahan. Kalikan dua angka di kanan dulu sebelum ditambah.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Subtract instead of add (b * c - a)
                    eval_str(&format!("{b} * {c} - {a}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_wrong_sign",
                                "Operasi penjumlahan tertukar menjadi pengurangan. Pastikan kedua bagian dijumlahkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Distributive mistake (a * c + b)
                    eval_str(&format!("{a} * {c} + {b}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_wrong_pairing",
                                "Angka pengali tertukar ke suku pertama. Hanya dua angka yang diapit tanda kali yang dikalikan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
            KabatakuPattern::SubMul => {
                let (Ok(a), Ok(b), Ok(c)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Left-to-right (a - b) * c
                    eval_str(&format!("({a} - {b}) * {c}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Kamu mengurangkan dulu dari kiri ke kanan. Selesaikan perkalian lebih dulu baru dikurangkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Sign error a + b * c
                    eval_str(&format!("{a} + {b} * {c}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_sign_flip",
                                "Tanda kurang terhitung sebagai tambah. Hasil perkalian seharusnya mengurangi bilangan pertama.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Multiply treated as subtract (a - b - c)
                    eval_str(&format!("{a} - {b} - {c}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_mul_as_sub",
                                "Perkalian di bagian kanan belum dikerjakan, malah dikurangkan satu per satu.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Reversed subtraction (b * c - a)
                    eval_str(&format!("{b} * {c} - {a}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_reversed_sub",
                                "Urutan pengurangannya terbalik. Bilangan pertama yang dikurangi oleh hasil kali.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
            KabatakuPattern::AddMulParen => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Drop parentheses a + b * c + d
                    eval_str(&format!("{a} + {b} * {c} + {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_drop_parens",
                                "Tanda kurung diabaikan sehingga hanya suku pertama di dalam kurung yang dikalikan. Jumlahkan isi kurung dulu baru dikalikan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Left-to-right (a + b) * (c + d)
                    eval_str(&format!("({a} + {b}) * ({c} + {d})"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Kamu menjumlahkan dua angka di depan sebelum mengalikan dengan isi kurung. Kalikan dulu pengali dengan hasil dalam kurung.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Add everything a + b + c + d
                    eval_str(&format!("{a} + {b} + {c} + {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_mul_as_add",
                                "Tanda kali sebelum kurung terhitung sebagai penjumlahan biasa.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Multiply inside parens a + b * (c * d)
                    eval_str(&format!("{a} + {b} * ({c} * {d})"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_paren_op_swap",
                                "Operasi di dalam kurung adalah penjumlahan, bukan perkalian.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
            KabatakuPattern::SubParenMul => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Drop parens -> a - b + c * d
                    eval_str(&format!("{a} - {b} + {c} * {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_drop_parens",
                                "Tanda kurung dan tanda minus di depannya belum diterapkan ke seluruh isi kurung. Jumlahkan isi kurung lalu kalikan, baru kurangkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Sign distribution error -> a - b * d + c * d
                    eval_str(&format!("{a} - {b} * {d} + {c} * {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_sign_distribution",
                                "Tanda minus di depan kurung hanya mengenai suku pertama, sedangkan suku kedua tetap ditambah. Kedua suku di dalam kurung ikut dikurangkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Left-to-right -> (a - (b + c)) * d
                    eval_str(&format!("({a} - ({b} + {c})) * {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Pengurangan dikerjakan lebih dulu daripada perkalian. Kalikan hasil dalam kurung dulu sebelum mengurangi angka depan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Sign flip -> a + (b + c) * d
                    eval_str(&format!("{a} + ({b} + {c}) * {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_sign_flip",
                                "Tanda kurang sebelum kurung terhitung sebagai penjumlahan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
            KabatakuPattern::AddDivMul => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Multiply before divide -> a + b / (c * d)
                    eval_str(&format!("{a} + {b} / ({c} * {d})"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_mul_before_div",
                                "Pembagian dan perkalian punya tingkat yang sama, jadi kerjakan dari kiri ke kanan: bagi dulu baru kali.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Left-to-right including add -> ((a + b) / c) * d
                    eval_str(&format!("(({a} + {b}) / {c}) * {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Penjumlahan di depan tidak boleh dikerjakan sebelum pembagian dan perkalian selesai.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Divide after multiplying -> a + (b / c) + d
                    eval_str(&format!("{a} + {b} / {c} + {d}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_mul_as_add",
                                "Tanda kali di akhir terhitung sebagai penjumlahan. Hasil pembagian perlu dikalikan dengan angka terakhir.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Subtract instead of add -> (b / c) * d - a
                    eval_str(&format!("({b} / {c}) * {d} - {a}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_wrong_sign",
                                "Suku pertama seharusnya ditambahkan, tidak dikurangkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
            KabatakuPattern::TwoGroupMulSub => {
                let (Ok(a), Ok(b), Ok(c), Ok(d), Ok(e)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "e"),
                ) else {
                    return Vec::new();
                };
                vec![
                    // Bug 1: Drop parentheses -> a + b * c - d * e
                    eval_str(&format!("{a} + {b} * {c} - {d} * {e}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_drop_parens",
                                "Tanda kurung di awal terlewat sehingga hanya suku kedua yang dikalikan. Jumlahkan isi kurung dulu baru dikalikan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 2: Left-to-right after parens -> (((a + b) * c) - d) * e
                    eval_str(&format!("((({a} + {b}) * {c}) - {d}) * {e}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_left_to_right",
                                "Kamu mengurangkan dulu sebelum menyelesaikan perkalian di kanan. Hitung kedua perkalian dulu baru dikurangkan.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 3: Sign flip -> (a + b) * c + d * e
                    eval_str(&format!("({a} + {b}) * {c} + {d} * {e}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_sign_flip",
                                "Operasi di tengah adalah pengurangan, sehingga hasil perkalian kedua seharusnya mengurangi yang pertama.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    // Bug 4: Only distribute first multiplication -> a * c + b - d * e
                    eval_str(&format!("{a} * {c} + {b} - {d} * {e}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "kabataku_partial_dist",
                                "Saat membuka kurung, kedua angka di dalamnya ikut dikalikan, tidak hanya angka pertama.",
                            )
                        })
                        .map_err(GeneratorError::from),
                ]
            }
        }
    }
}
