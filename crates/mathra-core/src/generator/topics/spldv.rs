use std::collections::BTreeMap;

use dashu::base::Abs;
use dashu::integer::UBig;
use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::system::{LinearSystem, SystemSolution, is_system_str, solve_system_str};

pub struct SpldvGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SpldvPattern {
    /// Small coefficients in `[-3, 4]` with at least one `±1` coefficient (Easy).
    EasyUnitCoeff,
    /// General non-zero integer coefficients in `[-5, 6]` with `det != 0` (Medium).
    MediumGeneral,
    /// Larger non-unit coefficients in `[-7, 8]` with `det != 0` (Hard).
    HardLargeInt,
    /// Exact half-integer `x` or `y` yielding clean integer RHS `c1, c2` via backward sampling (Hard).
    HardHalfInt,
}

impl SpldvPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::EasyUnitCoeff => "easy_unit_coeff",
            Self::MediumGeneral => "medium_general",
            Self::HardLargeInt => "hard_large_int",
            Self::HardHalfInt => "hard_half_int",
        }
    }
}

fn pick_from_slice<T: Copy>(slice: &[T], rng: &mut SeededRng, fallback: T) -> T {
    if slice.is_empty() {
        return fallback;
    }
    let idx = rng.gen_range_usize(0, slice.len() - 1);
    slice.get(idx).copied().unwrap_or(fallback)
}

fn format_linear_eq_plain(a: i64, b: i64, c: i64) -> String {
    let mut out = match a {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        _ => format!("{a}*x"),
    };

    match b {
        1 => out.push_str(" + y"),
        -1 => out.push_str(" - y"),
        v if v > 1 => out.push_str(&format!(" + {v}*y")),
        v => out.push_str(&format!(" - {}*y", v.unsigned_abs())),
    }

    out.push_str(&format!(" = {c}"));
    out
}

fn format_linear_eq_latex(a: i64, b: i64, c: i64) -> String {
    let mut out = match a {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        _ => format!("{a}x"),
    };

    match b {
        1 => out.push_str(" + y"),
        -1 => out.push_str(" - y"),
        v if v > 1 => out.push_str(&format!(" + {v}y")),
        v => out.push_str(&format!(" - {}y", v.unsigned_abs())),
    }

    out.push_str(&format!(" = {c}"));
    out
}

fn format_tuple_latex(x: &ExactValue, y: &ExactValue) -> String {
    format!("({}, {})", x.to_latex(), y.to_latex())
}

fn tuple_distractor(
    x: ExactValue,
    y: ExactValue,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    let display_latex = format_tuple_latex(&x, &y);
    Distractor {
        canonical: CanonicalAnswer::Tuple(vec![x, y]),
        display_latex,
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn has_small_denominator(val: &ExactValue, max_den: u8) -> bool {
    match val {
        ExactValue::Rational(r) => *r.denominator() <= UBig::from(max_den),
        _ => false,
    }
}

/// Simulates adding equations when coefficients have the same sign (or subtracting when opposite)
/// during elimination while still assuming the target variable cancelled out.
fn compute_wrong_elim_op(sys: &LinearSystem) -> Option<(ExactValue, ExactValue)> {
    if sys.matrix.len() != 2 || sys.vars.len() != 2 {
        return None;
    }
    let x_idx = sys.vars.iter().position(|v| v == "x")?;
    let y_idx = sys.vars.iter().position(|v| v == "y")?;
    let a1 = &sys.matrix[0][x_idx];
    let b1 = &sys.matrix[0][y_idx];
    let c1 = &sys.rhs[0];
    let a2 = &sys.matrix[1][x_idx];
    let b2 = &sys.matrix[1][y_idx];
    let c2 = &sys.rhs[1];

    // First attempt: eliminate `y` with the opposite add/sub operation.
    if !b1.is_zero() && !b2.is_zero() {
        let same_sign_b = (*b1 > RBig::ZERO) == (*b2 > RBig::ZERO);
        let m1 = b2.clone().abs();
        let m2 = b1.clone().abs();
        let (den_x, num_x) = if same_sign_b {
            (a1 * &m1 + a2 * &m2, c1 * &m1 + c2 * &m2)
        } else {
            (a1 * &m1 - a2 * &m2, c1 * &m1 - c2 * &m2)
        };
        if !den_x.is_zero() {
            let x_bug = &num_x / &den_x;
            let y_bug = &(c1 - &(a1 * &x_bug)) / b1;
            return Some((ExactValue::Rational(x_bug), ExactValue::Rational(y_bug)));
        }
    }

    // Fallback: eliminate `x` with the opposite add/sub operation if `den_x == 0`.
    if !a1.is_zero() && !a2.is_zero() {
        let same_sign_a = (*a1 > RBig::ZERO) == (*a2 > RBig::ZERO);
        let m1 = a2.clone().abs();
        let m2 = a1.clone().abs();
        let (den_y, num_y) = if same_sign_a {
            (b1 * &m1 + b2 * &m2, c1 * &m1 + c2 * &m2)
        } else {
            (b1 * &m1 - b2 * &m2, c1 * &m1 - c2 * &m2)
        };
        if !den_y.is_zero() {
            let y_bug = &num_y / &den_y;
            let x_bug = &(c1 - &(b1 * &y_bug)) / a1;
            return Some((ExactValue::Rational(x_bug), ExactValue::Rational(y_bug)));
        }
    }

    None
}

impl TopicGenerator for SpldvGenerator {
    fn id(&self) -> &'static str {
        "spldv"
    }

    fn title(&self) -> &'static str {
        "Sistem Persamaan Linear 2 Variabel"
    }

    fn level(&self) -> &'static str {
        "smp"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();

        let (pattern, a1, b1, c1, a2, b2, c2) = match difficulty {
            Difficulty::Easy => {
                // Pick distinct non-zero (x, y) with x != -y so swap and sign flips never collide.
                let x_pool: Vec<i64> = (-5..=7).filter(|&v| v != 0).collect();
                let x = pick_from_slice(&x_pool, rng, 3);
                let y_pool: Vec<i64> = x_pool
                    .iter()
                    .copied()
                    .filter(|&v| v != x && v != -x)
                    .collect();
                let y = pick_from_slice(&y_pool, rng, 2);

                let a_pool = [1i64, 2, 3, 4];
                let b_pool = [-3i64, -2, -1, 1, 2, 3, 4];
                let unit_any = [-1i64, 1];
                let unit_slot = rng.gen_range_usize(0, 3);

                let a1 = if unit_slot == 0 {
                    1
                } else {
                    pick_from_slice(&a_pool, rng, 2)
                };
                let b1 = if unit_slot == 1 {
                    pick_from_slice(&unit_any, rng, 1)
                } else {
                    pick_from_slice(&b_pool, rng, 3)
                };
                let a2 = if unit_slot == 2 {
                    1
                } else {
                    pick_from_slice(&a_pool, rng, 1)
                };
                let b2_source: &[i64] = if unit_slot == 3 { &unit_any } else { &b_pool };
                let b2_pool: Vec<i64> = b2_source
                    .iter()
                    .copied()
                    .filter(|&v| a1 * v != a2 * b1)
                    .collect();
                let b2 = pick_from_slice(&b2_pool, rng, -1);

                let c1 = a1 * x + b1 * y;
                let c2 = a2 * x + b2 * y;
                (SpldvPattern::EasyUnitCoeff, a1, b1, c1, a2, b2, c2)
            }
            Difficulty::Medium => {
                let x_pool: Vec<i64> = (-6..=8).filter(|&v| v != 0).collect();
                let x = pick_from_slice(&x_pool, rng, -2);
                let y_pool: Vec<i64> = x_pool
                    .iter()
                    .copied()
                    .filter(|&v| v != x && v != -x)
                    .collect();
                let y = pick_from_slice(&y_pool, rng, 5);

                let a1_pool = [1i64, 2, 3, 4, 5, 6];
                let a2_pool = [-5i64, -4, -3, -2, 2, 3, 4, 5, 6];
                let b_pool: Vec<i64> = (-5..=6).filter(|&v| v != 0).collect();

                let a1 = pick_from_slice(&a1_pool, rng, 2);
                let b1 = pick_from_slice(&b_pool, rng, 3);
                let a2 = pick_from_slice(&a2_pool, rng, 3);
                let b2_pool: Vec<i64> = b_pool
                    .iter()
                    .copied()
                    .filter(|&v| a1 * v != a2 * b1 && (a1.abs() > 1 || b1.abs() > 1 || v.abs() >= 2))
                    .collect();
                let b2 = pick_from_slice(&b2_pool, rng, -2);

                let c1 = a1 * x + b1 * y;
                let c2 = a2 * x + b2 * y;
                (SpldvPattern::MediumGeneral, a1, b1, c1, a2, b2, c2)
            }
            Difficulty::Hard => {
                if rng.gen_bool() {
                    // Larger non-unit integer coefficients requiring two-sided scaling.
                    let x_pool: Vec<i64> = (-9..=10).filter(|&v| v != 0).collect();
                    let x = pick_from_slice(&x_pool, rng, -4);
                    let y_pool: Vec<i64> = x_pool
                        .iter()
                        .copied()
                        .filter(|&v| v != x && v != -x)
                        .collect();
                    let y = pick_from_slice(&y_pool, rng, 7);

                    let a1_pool = [2i64, 3, 4, 5, 6, 7, 8];
                    let coeff_pool = [-7i64, -6, -5, -4, -3, -2, 2, 3, 4, 5, 6, 7, 8];

                    let a1 = pick_from_slice(&a1_pool, rng, 3);
                    let b1 = pick_from_slice(&coeff_pool, rng, -4);
                    let a2 = pick_from_slice(&coeff_pool, rng, 5);
                    let b2_pool: Vec<i64> = coeff_pool
                        .iter()
                        .copied()
                        .filter(|&v| a1 * v != a2 * b1)
                        .collect();
                    let b2 = pick_from_slice(&b2_pool, rng, 2);

                    let c1 = a1 * x + b1 * y;
                    let c2 = a2 * x + b2 * y;
                    (SpldvPattern::HardLargeInt, a1, b1, c1, a2, b2, c2)
                } else {
                    // Exact half-integer x or y with clean integer RHS via backward sampling.
                    let odd_k_pool = [-11i64, -9, -7, -5, -3, -1, 1, 3, 5, 7, 9, 11];
                    let int_pool: Vec<i64> = (-6..=7).filter(|&v| v != 0).collect();
                    let even_pos = [2i64, 4, 6];
                    let even_any = [-6i64, -4, -2, 2, 4, 6];
                    let odd_pos = [1i64, 3, 5];
                    let odd_any = [-5i64, -3, -1, 1, 3, 5];

                    let k = pick_from_slice(&odd_k_pool, rng, 3);
                    let w = pick_from_slice(&int_pool, rng, -2);

                    if rng.gen_bool() {
                        // x = k / 2, y = w
                        let a1 = pick_from_slice(&even_pos, rng, 2);
                        let a2 = pick_from_slice(&even_any, rng, 4);
                        let b1 = pick_from_slice(&odd_any, rng, 3);
                        let b2_pool: Vec<i64> = odd_any
                            .iter()
                            .copied()
                            .filter(|&v| a1 * v != a2 * b1)
                            .collect();
                        let b2 = pick_from_slice(&b2_pool, rng, -1);
                        let c1 = (a1 / 2) * k + b1 * w;
                        let c2 = (a2 / 2) * k + b2 * w;
                        (SpldvPattern::HardHalfInt, a1, b1, c1, a2, b2, c2)
                    } else {
                        // x = w, y = k / 2
                        let a1 = pick_from_slice(&odd_pos, rng, 3);
                        let a2 = pick_from_slice(&odd_any, rng, -1);
                        let b1 = pick_from_slice(&even_any, rng, 2);
                        let b2_pool: Vec<i64> = even_any
                            .iter()
                            .copied()
                            .filter(|&v| a1 * v != a2 * b1)
                            .collect();
                        let b2 = pick_from_slice(&b2_pool, rng, 4);
                        let c1 = a1 * w + (b1 / 2) * k;
                        let c2 = a2 * w + (b2 / 2) * k;
                        (SpldvPattern::HardHalfInt, a1, b1, c1, a2, b2, c2)
                    }
                }
            }
        };

        let eq1_plain = format_linear_eq_plain(a1, b1, c1);
        let eq2_plain = format_linear_eq_plain(a2, b2, c2);
        let expr_plain = format!("{eq1_plain} ; {eq2_plain}");

        let eq1_latex = format_linear_eq_latex(a1, b1, c1);
        let eq2_latex = format_linear_eq_latex(a2, b2, c2);
        let prompt_latex = format!(r"\begin{{cases}} {eq1_latex} \\ {eq2_latex} \end{{cases}}");

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        parameters.insert("a1".to_string(), a1.to_string());
        parameters.insert("b1".to_string(), b1.to_string());
        parameters.insert("c1".to_string(), c1.to_string());
        parameters.insert("a2".to_string(), a2.to_string());
        parameters.insert("b2".to_string(), b2.to_string());
        parameters.insert("c2".to_string(), c2.to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text: "Tentukan pasangan (x, y) yang memenuhi sistem persamaan linear berikut."
                .to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_system_str(&blueprint.expr_plain) {
            return Err(GeneratorError::InvalidBlueprint(
                "Ekspresi bukan sistem persamaan linear dua variabel yang valid.".to_string(),
            ));
        }
        let empty = BTreeMap::new();
        let sol = solve_system_str(&blueprint.expr_plain, &empty)?;
        match sol {
            SystemSolution::Unique(map) => {
                let Some(x_val) = map.get("x").cloned() else {
                    return Err(GeneratorError::InvalidBlueprint(
                        "Variabel 'x' tidak ditemukan dalam solusi sistem.".to_string(),
                    ));
                };
                let Some(y_val) = map.get("y").cloned() else {
                    return Err(GeneratorError::InvalidBlueprint(
                        "Variabel 'y' tidak ditemukan dalam solusi sistem.".to_string(),
                    ));
                };
                if map.len() != 2 {
                    return Err(GeneratorError::InvalidBlueprint(
                        "Sistem harus memiliki tepat dua variabel (x dan y).".to_string(),
                    ));
                }
                let latex = format_tuple_latex(&x_val, &y_val);
                Ok((CanonicalAnswer::Tuple(vec![x_val, y_val]), latex))
            }
            _ => Err(GeneratorError::InvalidBlueprint(
                "Sistem persamaan tidak memiliki solusi tunggal.".to_string(),
            )),
        }
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let empty = BTreeMap::new();
        let sol = match solve_system_str(&blueprint.expr_plain, &empty) {
            Ok(s) => s,
            Err(err) => return vec![Err(GeneratorError::from(err))],
        };

        let SystemSolution::Unique(map) = sol else {
            return Vec::new();
        };
        let (Some(x_val), Some(y_val)) = (map.get("x").cloned(), map.get("y").cloned()) else {
            return Vec::new();
        };

        let wrong_elim_opt = LinearSystem::parse(&blueprint.expr_plain, &empty)
            .ok()
            .and_then(|sys| compute_wrong_elim_op(&sys));

        let max_clean_den = match blueprint.difficulty {
            Difficulty::Easy => 1u8,
            Difficulty::Medium => 2u8,
            Difficulty::Hard => 4u8,
        };
        let wrong_elim_is_clean = wrong_elim_opt.as_ref().is_some_and(|(xb, yb)| {
            has_small_denominator(xb, max_clean_den) && has_small_denominator(yb, max_clean_den)
        });

        let swapped = tuple_distractor(
            y_val.clone(),
            x_val.clone(),
            "spldv_swapped_xy",
            "Urutan pasangan (x, y) tertukar. Tulis nilai x di posisi pertama lalu nilai y di posisi kedua.",
        );
        let flip_y = tuple_distractor(
            x_val.clone(),
            y_val.checked_neg(),
            "spldv_sign_flip_y",
            "Tanda positif atau negatif pada nilai y terbalik. Cek kembali langkah pengurangan atau pembagian tanda saat mencari y.",
        );
        let flip_x = tuple_distractor(
            x_val.checked_neg(),
            y_val.clone(),
            "spldv_sign_flip_x",
            "Tanda pada nilai x terbalik saat substitusi balik. Perhatikan perubahan tanda ketika memindahkan suku ke ruas kanan.",
        );
        let flip_both = tuple_distractor(
            x_val.checked_neg(),
            y_val.checked_neg(),
            "spldv_both_sign_flip",
            "Kedua nilai x dan y memiliki tanda yang terbalik. Uji kembali hasilmu ke salah satu persamaan awal.",
        );
        let wrong_elim_dist = wrong_elim_opt.map(|(xb, yb)| {
            tuple_distractor(
                xb,
                yb,
                "spldv_elim_add_instead_of_sub",
                "Operasi eliminasi tertukar antara penjumlahan dan pengurangan. Jika tanda koefisien yang dieliminasi sama, kurangkan kedua persamaan; jika berlawanan, jumlahkan.",
            )
        });

        let mut distractors: Vec<Result<Distractor, GeneratorError>> = Vec::with_capacity(5);
        distractors.push(Ok(swapped));
        distractors.push(Ok(flip_y));
        if wrong_elim_is_clean {
            if let Some(d) = wrong_elim_dist {
                distractors.push(Ok(d));
            }
            distractors.push(Ok(flip_x));
            distractors.push(Ok(flip_both));
        } else {
            distractors.push(Ok(flip_x));
            distractors.push(Ok(flip_both));
            if let Some(d) = wrong_elim_dist {
                distractors.push(Ok(d));
            }
        }

        distractors
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn spldv_all_difficulties_produce_valid_systems_and_distinct_distractors() {
        let topic_gen = SpldvGenerator;
        for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for seed in 1u64..=200 {
                let mut rng = SeededRng::new(seed);
                let bp = topic_gen.sample_blueprint(difficulty, &mut rng, seed);
                assert!(
                    is_system_str(&bp.board_expression),
                    "invalid board_expression on seed {seed}: {}",
                    bp.board_expression
                );
                assert!(
                    !bp.board_expression.contains("+ -"),
                    "awkward sign formatting on seed {seed}: {}",
                    bp.board_expression
                );

                let (canonical, latex) = topic_gen
                    .solve_true(&bp)
                    .expect("solve_true must succeed");
                assert!(latex.starts_with('(') && latex.ends_with(')'));

                let mut seen = HashSet::new();
                seen.insert(canonical);
                let mut distinct_buggy = 0usize;
                for res in topic_gen.run_buggy_solvers(&bp) {
                    if let Ok(d) = res
                        && seen.insert(d.canonical)
                    {
                        distinct_buggy += 1;
                    }
                }
                assert!(
                    distinct_buggy >= 4,
                    "expected >= 4 distinct buggy distractors for {difficulty:?} seed {seed}, got {distinct_buggy}"
                );
            }
        }
    }
}
