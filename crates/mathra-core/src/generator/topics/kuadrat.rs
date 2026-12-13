use std::collections::BTreeMap;

use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct KuadratGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum KuadratPattern {
    /// Monic `(x - r1)(x - r2) = 0` with small distinct non-zero integer roots (Easy).
    MonicEasy,
    /// Monic `(x - r1)(x - r2) = 0` with larger or mixed-sign integer roots (Medium).
    MonicMedium,
    /// Scaled non-monic `a*(x - r1)(x - r2) = 0` with `a in {2, 3}` (Medium).
    ScaledNonMonic,
    /// Non-monic `(p*x - q)(x - r2) = 0` giving one reduced fraction root `q/p` and one integer root `r2` (Hard).
    FractionalRoot,
}

impl KuadratPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::MonicEasy => "monic_easy",
            Self::MonicMedium => "monic_medium",
            Self::ScaledNonMonic => "scaled_non_monic",
            Self::FractionalRoot => "fractional_root",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "monic_easy" => Some(Self::MonicEasy),
            "monic_medium" => Some(Self::MonicMedium),
            "scaled_non_monic" => Some(Self::ScaledNonMonic),
            "fractional_root" => Some(Self::FractionalRoot),
            _ => None,
        }
    }
}

fn gcd_u64(mut a: u64, mut b: u64) -> u64 {
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}

fn pick_from_slice<T: Copy>(slice: &[T], rng: &mut SeededRng, fallback: T) -> T {
    if slice.is_empty() {
        return fallback;
    }
    let idx = rng.gen_range_usize(0, slice.len() - 1);
    slice.get(idx).copied().unwrap_or(fallback)
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan"))
        })?
        .parse::<i64>()
        .map_err(|_| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat"))
        })
}

fn format_set_latex(ans: &CanonicalAnswer) -> String {
    if let CanonicalAnswer::SortedSet(items) = ans {
        let body = items
            .iter()
            .map(ExactValue::to_latex)
            .collect::<Vec<_>>()
            .join(", ");
        format!("\\{{{body}\\}}")
    } else {
        String::new()
    }
}

fn format_quadratic_plain(a: i64, b: i64, c: i64) -> String {
    let mut out = match a {
        1 => "x^2".to_string(),
        -1 => "-x^2".to_string(),
        _ => format!("{a}*x^2"),
    };

    match b {
        0 => {}
        1 => out.push_str(" + x"),
        -1 => out.push_str(" - x"),
        v if v > 1 => out.push_str(&format!(" + {v}*x")),
        v => out.push_str(&format!(" - {}*x", v.unsigned_abs())),
    }

    if c > 0 {
        out.push_str(&format!(" + {c}"));
    } else if c < 0 {
        out.push_str(&format!(" - {}", c.unsigned_abs()));
    }

    out.push_str(" = 0");
    out
}

fn format_quadratic_latex(a: i64, b: i64, c: i64) -> String {
    let mut out = match a {
        1 => "x^2".to_string(),
        -1 => "-x^2".to_string(),
        _ => format!("{a}x^2"),
    };

    match b {
        0 => {}
        1 => out.push_str(" + x"),
        -1 => out.push_str(" - x"),
        v if v > 1 => out.push_str(&format!(" + {v}x")),
        v => out.push_str(&format!(" - {}x", v.unsigned_abs())),
    }

    if c > 0 {
        out.push_str(&format!(" + {c}"));
    } else if c < 0 {
        out.push_str(&format!(" - {}", c.unsigned_abs()));
    }

    out.push_str(" = 0");
    out
}

fn set_distractor(
    items: Vec<ExactValue>,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    let canonical = CanonicalAnswer::sorted_set(items);
    let display_latex = format_set_latex(&canonical);
    Distractor {
        canonical,
        display_latex,
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

impl TopicGenerator for KuadratGenerator {
    fn id(&self) -> &'static str {
        "kuadrat"
    }

    fn title(&self) -> &'static str {
        "Persamaan Kuadrat"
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

        let (pattern, a, b, c) = match difficulty {
            Difficulty::Easy => {
                // Constructive backward sampling: (x - r1)(x - r2) = 0 with r1 != r2, r1 + r2 != 0.
                let pool: Vec<i64> = (-7..=8).filter(|&v| v != 0).collect();
                let r1 = pick_from_slice(&pool, rng, 2);
                let r2_pool: Vec<i64> = pool
                    .iter()
                    .copied()
                    .filter(|&v| v != r1 && r1 + v != 0)
                    .collect();
                let r2 = pick_from_slice(&r2_pool, rng, 3);
                let a = 1i64;
                let b = -(r1 + r2);
                let c = r1 * r2;
                parameters.insert("r1".to_string(), r1.to_string());
                parameters.insert("r2".to_string(), r2.to_string());
                (KuadratPattern::MonicEasy, a, b, c)
            }
            Difficulty::Medium => {
                if rng.gen_bool() {
                    // Monic with larger magnitude or opposite-sign roots.
                    let pool: Vec<i64> = (-10..=12).filter(|&v| v != 0).collect();
                    let r1 = pick_from_slice(&pool, rng, -6);
                    let r2_pool: Vec<i64> = pool
                        .iter()
                        .copied()
                        .filter(|&v| {
                            v != r1
                                && r1 + v != 0
                                && (r1.abs() >= 6 || v.abs() >= 6 || (r1 < 0) != (v < 0))
                        })
                        .collect();
                    let r2 = pick_from_slice(&r2_pool, rng, 4);
                    let a = 1i64;
                    let b = -(r1 + r2);
                    let c = r1 * r2;
                    parameters.insert("r1".to_string(), r1.to_string());
                    parameters.insert("r2".to_string(), r2.to_string());
                    (KuadratPattern::MonicMedium, a, b, c)
                } else {
                    // Non-monic scaled: a*(x - r1)(x - r2) = 0 with a in {2, 3}.
                    let a = pick_from_slice(&[2i64, 3], rng, 2);
                    let pool: Vec<i64> = (-6..=7).filter(|&v| v != 0).collect();
                    let r1 = pick_from_slice(&pool, rng, -2);
                    let r2_pool: Vec<i64> = pool
                        .iter()
                        .copied()
                        .filter(|&v| v != r1 && r1 + v != 0)
                        .collect();
                    let r2 = pick_from_slice(&r2_pool, rng, 5);
                    let b = -a * (r1 + r2);
                    let c = a * r1 * r2;
                    parameters.insert("r1".to_string(), r1.to_string());
                    parameters.insert("r2".to_string(), r2.to_string());
                    (KuadratPattern::ScaledNonMonic, a, b, c)
                }
            }
            Difficulty::Hard => {
                // Non-monic (p*x - q)(x - r2) = 0 with reduced fraction root q/p and integer root r2.
                let p = pick_from_slice(&[2i64, 3, 4], rng, 2);
                let q_pool: Vec<i64> = (-9i64..=9)
                    .filter(|&q| q != 0 && gcd_u64(q.unsigned_abs(), p.unsigned_abs()) == 1)
                    .collect();
                let q = pick_from_slice(&q_pool, rng, 1);
                let r2_pool: Vec<i64> = (-6..=7)
                    .filter(|&r| r != 0 && r != q && r != -q)
                    .collect();
                let r2 = pick_from_slice(&r2_pool, rng, 3);
                let a = p;
                let b = -(p * r2 + q);
                let c = q * r2;
                parameters.insert("p".to_string(), p.to_string());
                parameters.insert("q".to_string(), q.to_string());
                parameters.insert("r2".to_string(), r2.to_string());
                (KuadratPattern::FractionalRoot, a, b, c)
            }
        };

        let expr_plain = format_quadratic_plain(a, b, c);
        let prompt_latex = format_quadratic_latex(a, b, c);

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        parameters.insert("a".to_string(), a.to_string());
        parameters.insert("b".to_string(), b.to_string());
        parameters.insert("c".to_string(), c.to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text: "Tentukan himpunan penyelesaian dari persamaan kuadrat berikut."
                .to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_equation_str(&blueprint.expr_plain) {
            return Err(GeneratorError::InvalidBlueprint(
                "Ekspresi bukan persamaan kuadrat yang valid.".to_string(),
            ));
        }
        let empty = BTreeMap::new();
        let outcome = solve_equation_str(&blueprint.expr_plain, &empty)?;
        match outcome {
            EquationOutcome::Quadratic { roots, .. } if !roots.is_empty() => {
                let canonical = CanonicalAnswer::sorted_set(roots);
                let latex = format_set_latex(&canonical);
                Ok((canonical, latex))
            }
            _ => Err(GeneratorError::InvalidBlueprint(
                "Persamaan tidak menghasilkan akar kuadrat real eksak.".to_string(),
            )),
        }
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let empty = BTreeMap::new();
        let outcome = match solve_equation_str(&blueprint.expr_plain, &empty) {
            Ok(out) => out,
            Err(err) => return vec![Err(GeneratorError::from(err))],
        };

        let EquationOutcome::Quadratic {
            a, b, c, roots, ..
        } = outcome
        else {
            return Vec::new();
        };

        if roots.is_empty() {
            return Vec::new();
        }

        let two = ExactValue::from_int(2);

        if roots.len() == 1 {
            let r = &roots[0];
            let mut out = vec![Ok(set_distractor(
                vec![r.checked_neg()],
                "kuadrat_factor_sign_flip",
                "Tanda akarmu terbalik. Setelah memfaktorkan, samakan faktor dengan nol agar tanda pindah ruasnya tepat.",
            ))];
            if let Ok(doubled) = r.checked_mul(&two) {
                out.push(Ok(set_distractor(
                    vec![doubled],
                    "kuadrat_abc_forgot_2a",
                    "Pada rumus ABC, penyebutnya adalah 2a. Hasilmu tampak hanya dibagi a sehingga nilai akarnya menjadi dua kali lipat.",
                )));
            }
            return out;
        }

        let r1 = &roots[0];
        let r2 = &roots[1];
        let pattern = blueprint
            .parameters
            .get("pattern")
            .and_then(|s| KuadratPattern::parse(s));

        let mut distractors: Vec<Result<Distractor, GeneratorError>> = Vec::new();

        // Bug 1: Factor sign flip -> {-r1, -r2}
        distractors.push(Ok(set_distractor(
            vec![r1.checked_neg(), r2.checked_neg()],
            "kuadrat_factor_sign_flip",
            "Tanda kedua akarmu terbalik. Setelah memfaktorkan, samakan masing-masing faktor dengan nol agar tanda pindah ruasnya tepat.",
        )));

        // Bug 2: Non-monic forgot to divide by `a` (or `p`)
        if pattern == Some(KuadratPattern::FractionalRoot) {
            if let (Ok(q_val), Ok(r2_int)) =
                (param_i64(blueprint, "q"), param_i64(blueprint, "r2"))
                && q_val != r2_int
            {
                distractors.push(Ok(set_distractor(
                    vec![ExactValue::from_int(q_val), ExactValue::from_int(r2_int)],
                    "kuadrat_forgot_divide_a",
                    "Koefisien di depan x^2 belum dipakai untuk membagi hasil akhir. Untuk bentuk ax^2 + bx + c = 0, bagi hasil faktornya dengan nilai a.",
                )));
            }
        } else if a != ExactValue::one() {
            let forgot_a = a
                .checked_mul(r1)
                .and_then(|v1| a.checked_mul(r2).map(|v2| (v1, v2)))
                .map(|(v1, v2)| {
                    set_distractor(
                        vec![v1, v2],
                        "kuadrat_forgot_divide_a",
                        "Koefisien di depan x^2 belum dipakai untuk membagi hasil akhir. Untuk bentuk ax^2 + bx + c = 0, bagi hasil faktornya dengan nilai a.",
                    )
                })
                .map_err(GeneratorError::from);
            distractors.push(forgot_a);
        }

        // Bug 3: Partial sign flip -> {-r1, r2}
        let neg_r1 = r1.checked_neg();
        if neg_r1 != *r2 {
            distractors.push(Ok(set_distractor(
                vec![neg_r1, r2.clone()],
                "kuadrat_partial_sign_flip",
                "Salah satu akar masih salah tanda. Pastikan setiap faktor disamakan dengan nol secara terpisah sebelum memindahkan konstantanya.",
            )));
        }

        // Bug 4: Quadratic formula divides by `a` instead of `2a` -> {2*r1, 2*r2}
        let forgot_2a = r1
            .checked_mul(&two)
            .and_then(|v1| r2.checked_mul(&two).map(|v2| (v1, v2)))
            .map(|(v1, v2)| {
                set_distractor(
                    vec![v1, v2],
                    "kuadrat_abc_forgot_2a",
                    "Pada rumus ABC, penyebutnya adalah 2a. Hasilmu tampak hanya dibagi a sehingga nilai akarnya menjadi dua kali lipat.",
                )
            })
            .map_err(GeneratorError::from);
        distractors.push(forgot_2a);

        // Bug 5: Confuses roots with equation coefficients {b, c} (or {-b, c} if b == c)
        if b != c {
            distractors.push(Ok(set_distractor(
                vec![b.clone(), c.clone()],
                "kuadrat_sum_product_swap",
                "Angka koefisien b dan c langsung diambil sebagai akar. Cari dua bilangan yang hasil kalinya ac dan jumlahnya b, lalu tentukan akarnya.",
            )));
        } else {
            let neg_b = b.checked_neg();
            if neg_b != c {
                distractors.push(Ok(set_distractor(
                    vec![neg_b, c.clone()],
                    "kuadrat_sum_product_swap",
                    "Angka koefisien b dan c langsung diambil sebagai akar. Cari dua bilangan yang hasil kalinya ac dan jumlahnya b, lalu tentukan akarnya.",
                )));
            }
        }

        // Bug 6: Alternate partial sign flip -> {r1, -r2} for 5-6 option slots or collision backup
        let neg_r2 = r2.checked_neg();
        if *r1 != neg_r2 {
            distractors.push(Ok(set_distractor(
                vec![r1.clone(), neg_r2],
                "kuadrat_partial_sign_flip",
                "Salah satu akar masih salah tanda. Pastikan setiap faktor disamakan dengan nol secara terpisah sebelum memindahkan konstantanya.",
            )));
        }

        distractors
    }
}

#[cfg(test)]
mod tests {
    use std::collections::HashSet;

    use super::*;

    #[test]
    fn kuadrat_all_difficulties_produce_valid_equations_and_distinct_distractors() {
        let topic_gen = KuadratGenerator;
        for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for seed in 1u64..=200 {
                let mut rng = SeededRng::new(seed);
                let bp = topic_gen.sample_blueprint(difficulty, &mut rng, seed);
                assert!(
                    is_equation_str(&bp.board_expression),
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
                assert!(latex.starts_with("\\{") && latex.ends_with("\\}"));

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
                    distinct_buggy >= 3,
                    "expected >= 3 distinct buggy distractors for {difficulty:?} seed {seed}, got {distinct_buggy}"
                );
            }
        }
    }
}
