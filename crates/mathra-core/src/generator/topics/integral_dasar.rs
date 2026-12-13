use std::collections::BTreeMap;

use crate::calculus::{eval_calculus_str, is_calculus_str};
use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct IntegralDasarGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum IntegralPattern {
    LinearZeroBound,
    QuadraticPositiveBounds,
    QuadraticCrossZero,
}

impl IntegralPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::LinearZeroBound => "linear_zero",
            Self::QuadraticPositiveBounds => "quad_pos",
            Self::QuadraticCrossZero => "quad_cross_zero",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "linear_zero" => Some(Self::LinearZeroBound),
            "quad_pos" => Some(Self::QuadraticPositiveBounds),
            "quad_cross_zero" => Some(Self::QuadraticCrossZero),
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

fn format_poly_plain(terms: &[(i64, &str)]) -> String {
    let mut out = String::new();
    for &(coeff, var) in terms {
        if coeff == 0 {
            continue;
        }
        let abs = coeff.abs();
        let term = if var.is_empty() {
            abs.to_string()
        } else if abs == 1 {
            var.to_string()
        } else {
            format!("{abs}*{var}")
        };
        if out.is_empty() {
            if coeff < 0 {
                out.push('-');
            }
            out.push_str(&term);
        } else if coeff < 0 {
            out.push_str(" - ");
            out.push_str(&term);
        } else {
            out.push_str(" + ");
            out.push_str(&term);
        }
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

fn format_poly_latex(terms: &[(i64, &str)]) -> String {
    let mut out = String::new();
    for &(coeff, var) in terms {
        if coeff == 0 {
            continue;
        }
        let abs = coeff.abs();
        let term = if var.is_empty() {
            abs.to_string()
        } else if abs == 1 {
            var.to_string()
        } else {
            format!("{abs}{var}")
        };
        if out.is_empty() {
            if coeff < 0 {
                out.push('-');
            }
            out.push_str(&term);
        } else if coeff < 0 {
            out.push_str(" - ");
            out.push_str(&term);
        } else {
            out.push_str(" + ");
            out.push_str(&term);
        }
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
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

// Evaluates antiderivative F(x) = a*x^3 + b*x^2 + c*x exactly in i64.
fn eval_cubic_anti(a: i64, b: i64, c: i64, x: i64) -> i64 {
    a * x * x * x + b * x * x + c * x
}

impl TopicGenerator for IntegralDasarGenerator {
    fn id(&self) -> &'static str {
        "integral_dasar"
    }

    fn title(&self) -> &'static str {
        "Integral Dasar"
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
        let (pattern, lo, hi, body_plain, body_latex) = match difficulty {
            Difficulty::Easy => {
                // \int_0^hi (2*a*x + c) dx -> F(x) = a*x^2 + c*x
                let a = rng.gen_range_i64(1, 5);
                let c = sample_nonzero(rng, -5, 6);
                let hi = rng.gen_range_i64(2, 5);
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("lo".to_string(), "0".to_string());
                parameters.insert("hi".to_string(), hi.to_string());
                (
                    IntegralPattern::LinearZeroBound,
                    0i64,
                    hi,
                    format_poly_plain(&[(2 * a, "x"), (c, "")]),
                    format_poly_latex(&[(2 * a, "x"), (c, "")]),
                )
            }
            Difficulty::Medium => {
                // \int_lo^hi (3*a*x^2 + 2*b*x + c) dx -> F(x) = a*x^3 + b*x^2 + c*x
                let a = rng.gen_range_i64(1, 3);
                let b = sample_nonzero(rng, -3, 4);
                let c = sample_nonzero(rng, -4, 5);
                let lo = rng.gen_range_i64(1, 2);
                let hi = lo + rng.gen_range_i64(1, 2);
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("lo".to_string(), lo.to_string());
                parameters.insert("hi".to_string(), hi.to_string());
                (
                    IntegralPattern::QuadraticPositiveBounds,
                    lo,
                    hi,
                    format_poly_plain(&[(3 * a, "x^2"), (2 * b, "x"), (c, "")]),
                    format_poly_latex(&[(3 * a, "x^{2}"), (2 * b, "x"), (c, "")]),
                )
            }
            Difficulty::Hard => {
                // \int_lo^hi (3*a*x^2 + 2*b*x + c) dx with lo < 0 < hi
                let a = rng.gen_range_i64(1, 3);
                let b = sample_nonzero(rng, -3, 3);
                let c = sample_nonzero(rng, -4, 5);
                let lo = rng.gen_range_i64(-2, -1);
                let hi = rng.gen_range_i64(1, 3);
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("lo".to_string(), lo.to_string());
                parameters.insert("hi".to_string(), hi.to_string());
                (
                    IntegralPattern::QuadraticCrossZero,
                    lo,
                    hi,
                    format_poly_plain(&[(3 * a, "x^2"), (2 * b, "x"), (c, "")]),
                    format_poly_latex(&[(3 * a, "x^{2}"), (2 * b, "x"), (c, "")]),
                )
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        let board_expression = format!("\\int_{{{lo}}}^{{{hi}}} ({body_plain}) dx");
        let prompt_latex = format!("\\int_{{{lo}}}^{{{hi}}} \\left({body_latex}\\right)\\,dx");

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            expr_plain: body_plain,
            board_expression,
            prompt_text: "Hitung nilai eksak dari integral tentu berikut.".to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_calculus_str(&blueprint.board_expression) {
            return Err(GeneratorError::InvalidBlueprint(
                "Notasi integral pada ekspresi papan tidak dikenali.".to_string(),
            ));
        }
        let empty_env = BTreeMap::new();
        let calc_res = eval_calculus_str(&blueprint.board_expression, &empty_env)?;
        let exact_val = eval_str(&calc_res.plain_expr)?;
        let latex = exact_val.to_latex();
        Ok((CanonicalAnswer::Scalar(exact_val), latex))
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
        let Some(pattern) = IntegralPattern::parse(pat_str) else {
            return Vec::new();
        };

        match pattern {
            IntegralPattern::LinearZeroBound => {
                let (Ok(a), Ok(c), Ok(hi)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "hi"),
                ) else {
                    return Vec::new();
                };
                // True: a*hi^2 + c*hi
                let true_val = a * hi * hi + c * hi;
                let forgot_div2 = 2 * a * hi * hi + c * hi;
                let dropped_const = a * hi * hi;
                let eval_integrand_only = 2 * a * hi + c;
                let wrong_sign_const = a * hi * hi - c * hi;
                let reversed = -true_val;
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(forgot_div2),
                        "integral_forgot_divide_power",
                        "Pangkat x sudah naik menjadi 2, tetapi koefisiennya belum dibagi 2.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(dropped_const),
                        "integral_dropped_constant",
                        "Suku konstanta ikut hilang saat diintegralkan. Integral konstanta c adalah c dikali x.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(eval_integrand_only),
                        "integral_subst_without_integrate",
                        "Batas atas langsung dimasukkan ke fungsi awal tanpa mencari antiturunannya dulu.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(wrong_sign_const),
                        "integral_wrong_sign_const",
                        "Tanda pada suku konstanta terbalik saat menghitung antiturunan.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(reversed),
                        "integral_reversed_bounds",
                        "Urutan batas integral terbalik. Gunakan F(batas atas) dikurangi F(batas bawah).",
                    )),
                ]
            }
            IntegralPattern::QuadraticPositiveBounds | IntegralPattern::QuadraticCrossZero => {
                let (Ok(a), Ok(b), Ok(c), Ok(lo), Ok(hi)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "lo"),
                    param_i64(blueprint, "hi"),
                ) else {
                    return Vec::new();
                };
                let f_hi = eval_cubic_anti(a, b, c, hi);
                let f_lo = eval_cubic_anti(a, b, c, lo);
                let add_bounds = f_hi + f_lo;
                let forgot_lower = f_hi;
                let reversed = f_lo - f_hi;
                // Forgot to divide x^3 by 3 and x^2 by 2
                let forgot_div =
                    (3 * a * hi * hi * hi + 2 * b * hi * hi + c * hi)
                        - (3 * a * lo * lo * lo + 2 * b * lo * lo + c * lo);
                let dropped_const = eval_cubic_anti(a, b, 0, hi) - eval_cubic_anti(a, b, 0, lo);
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(add_bounds),
                        "integral_add_bounds_instead_sub",
                        "Nilai batas atas dan batas bawah dijumlahkan, padahal integral tentu dihitung dengan F(atas) dikurangi F(bawah).",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(forgot_lower),
                        "integral_forgot_lower_bound",
                        "Nilai antiturunan di batas bawah belum dikurangkan dari hasil batas atas.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(reversed),
                        "integral_reversed_bounds",
                        "Pengurangan batas terbalik menjadi F(bawah) dikurangi F(atas).",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(forgot_div),
                        "integral_forgot_divide_power",
                        "Pangkat baru sudah dinaikkan satu, tetapi koefisien tiap suku belum dibagi pangkat barunya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(dropped_const),
                        "integral_dropped_constant",
                        "Suku konstanta belum ikut diintegralkan menjadi c dikali x.",
                    )),
                ]
            }
        }
    }
}
