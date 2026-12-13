use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct MatriksDetGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum MatriksPattern {
    Det2x2Pos,
    Det2x2Signed,
    Det3x3Sarrus,
}

impl MatriksPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::Det2x2Pos => "det_2x2_pos",
            Self::Det2x2Signed => "det_2x2_signed",
            Self::Det3x3Sarrus => "det_3x3_sarrus",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "det_2x2_pos" => Some(Self::Det2x2Pos),
            "det_2x2_signed" => Some(Self::Det2x2Signed),
            "det_3x3_sarrus" => Some(Self::Det3x3Sarrus),
            _ => None,
        }
    }
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan.")))?
        .parse::<i64>()
        .map_err(|_| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat.")))
}

fn scalar_distractor(val: ExactValue, misconception_id: &str, hint: &str) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn sample_nonzero(rng: &mut SeededRng, lo: i64, hi: i64) -> i64 {
    let v = rng.gen_range_i64(lo, hi);
    if v == 0 { 1 } else { v }
}

impl TopicGenerator for MatriksDetGenerator {
    fn id(&self) -> &'static str {
        "matriks_det"
    }

    fn title(&self) -> &'static str {
        "Determinan Matriks"
    }

    fn level(&self) -> &'static str {
        "sma"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, matrix_tex) = match difficulty {
            Difficulty::Easy => {
                let a = rng.gen_range_i64(2, 7);
                let b = rng.gen_range_i64(1, 6);
                let c = rng.gen_range_i64(1, 6);
                let mut d = rng.gen_range_i64(2, 7);
                if a * d == b * c {
                    d += 1;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                (
                    MatriksPattern::Det2x2Pos,
                    format!("\\begin{{pmatrix}}{a} & {b} \\\\ {c} & {d}\\end{{pmatrix}}"),
                )
            }
            Difficulty::Medium => {
                let a = sample_nonzero(rng, -6, 6);
                let b = rng.gen_range_i64(-6, -1);
                let c = sample_nonzero(rng, -5, 6);
                let mut d = sample_nonzero(rng, -6, 6);
                if a * d == b * c {
                    d = if d >= 6 { d - 1 } else { d + 1 };
                    if d == 0 {
                        d = 2;
                    }
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                (
                    MatriksPattern::Det2x2Signed,
                    format!("\\begin{{pmatrix}}{a} & {b} \\\\ {c} & {d}\\end{{pmatrix}}"),
                )
            }
            Difficulty::Hard => {
                // 3x3 integer matrix with modest entries and clean Sarrus determinant.
                let a = sample_nonzero(rng, 1, 4);
                let b = rng.gen_range_i64(-3, 3);
                let c = rng.gen_range_i64(0, 3);
                let d = rng.gen_range_i64(-2, 3);
                let e = sample_nonzero(rng, 1, 4);
                let f = rng.gen_range_i64(-2, 3);
                let g = rng.gen_range_i64(0, 2);
                let h = rng.gen_range_i64(-2, 3);
                let mut k = sample_nonzero(rng, 1, 4);
                let main_diag = a * e * k + b * f * g + c * d * h;
                let anti_diag = c * e * g + b * d * k + a * f * h;
                if main_diag == anti_diag {
                    k += 1;
                }
                for (name, val) in [
                    ("a", a),
                    ("b", b),
                    ("c", c),
                    ("d", d),
                    ("e", e),
                    ("f", f),
                    ("g", g),
                    ("h", h),
                    ("k", k),
                ] {
                    parameters.insert(name.to_string(), val.to_string());
                }
                (
                    MatriksPattern::Det3x3Sarrus,
                    format!(
                        "\\begin{{pmatrix}}{a} & {b} & {c} \\\\ {d} & {e} & {f} \\\\ {g} & {h} & {k}\\end{{pmatrix}}"
                    ),
                )
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        let board_expression = format!("det({matrix_tex})");
        let prompt_latex = format!("\\det{matrix_tex}");

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            expr_plain: board_expression.clone(),
            board_expression,
            prompt_text: "Hitung nilai determinan dari matriks berikut.".to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let val = eval_str(&blueprint.board_expression)?;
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
        let Some(pattern) = MatriksPattern::parse(pat_str) else {
            return Vec::new();
        };

        match pattern {
            MatriksPattern::Det2x2Pos | MatriksPattern::Det2x2Signed => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let add_diag = a * d + b * c;
                let rev_sub = b * c - a * d;
                let row_mul = a * b - c * d;
                let col_mul = a * c - b * d;
                let abs_bc_sub = a * d - (b * c).abs();
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(add_diag),
                        "matrix_det_add_diagonals",
                        "Hasil kali kedua diagonal dijumlahkan, padahal determinan 2x2 adalah ad dikurangi bc.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(rev_sub),
                        "matrix_det_reverse_sub",
                        "Urutan pengurangan diagonal terbalik menjadi bc dikurangi ad.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(row_mul),
                        "matrix_det_row_product",
                        "Perkalian dilakukan per baris (ab dikurangi cd), bukan menyilang secara diagonal.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(col_mul),
                        "matrix_det_col_product",
                        "Perkalian dilakukan per kolom (ac dikurangi bd), bukan menyilang secara diagonal.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(abs_bc_sub),
                        "matrix_det_sign_trap",
                        "Perhatikan tanda negatif saat menghitung dikurangi bc pada elemen bertanda minus.",
                    )),
                ]
            }
            MatriksPattern::Det3x3Sarrus => {
                let (Ok(a), Ok(b), Ok(c), Ok(d), Ok(e), Ok(f), Ok(g), Ok(h), Ok(k)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "e"),
                    param_i64(blueprint, "f"),
                    param_i64(blueprint, "g"),
                    param_i64(blueprint, "h"),
                    param_i64(blueprint, "k"),
                ) else {
                    return Vec::new();
                };
                let main_sum = a * e * k + b * f * g + c * d * h;
                let anti_sum = c * e * g + b * d * k + a * f * h;
                let add_all = main_sum + anti_sum;
                let rev_all = anti_sum - main_sum;
                let main_only = main_sum;
                let diag_only = a * e * k - c * e * g;
                let missed_cofactor_sign =
                    a * (e * k - f * h) + b * (d * k - f * g) + c * (d * h - e * g);
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(add_all),
                        "matrix_det_3x3_add_sarrus",
                        "Diagonal samping ikut dijumlahkan pada aturan Sarrus. Jumlah diagonal samping harus dikurangkan dari diagonal utama.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(missed_cofactor_sign),
                        "matrix_det_3x3_cofactor_sign",
                        "Tanda kofaktor pada kolom kedua belum dibalik menjadi negatif pada ekspansi baris pertama.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(rev_all),
                        "matrix_det_3x3_reverse_sub",
                        "Pengurangan Sarrus terbalik antara jumlah diagonal utama dan diagonal samping.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(diag_only),
                        "matrix_det_3x3_only_two_diags",
                        "Hanya menghitung dua diagonal utama tanpa dua pasang diagonal Sarrus lainnya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(main_only),
                        "matrix_det_3x3_forgot_anti",
                        "Jumlah tiga diagonal samping belum dikurangkan dari hasil diagonal utama.",
                    )),
                ]
            }
        }
    }
}
