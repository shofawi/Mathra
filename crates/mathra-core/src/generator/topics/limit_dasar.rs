use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::calculus::{eval_calculus_str, is_calculus_str};
use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct LimitDasarGenerator;

fn sample_nonzero(rng: &mut SeededRng, min: i64, max_incl: i64) -> i64 {
    for _ in 0..32 {
        let v = rng.gen_range_i64(min, max_incl);
        if v != 0 {
            return v;
        }
    }
    1
}

fn param_i64(bp: &ProblemBlueprint, key: &str, default: i64) -> i64 {
    bp.parameters
        .get(key)
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(default)
}

fn fmt_signed_term(coeff: i64, var_pow: &str, is_first: bool) -> String {
    if coeff == 0 {
        return String::new();
    }
    let abs_c = coeff.abs();
    let mag = if var_pow.is_empty() {
        abs_c.to_string()
    } else if abs_c == 1 {
        var_pow.to_string()
    } else {
        format!("{abs_c}{var_pow}")
    };
    if is_first {
        if coeff < 0 {
            format!("-{mag}")
        } else {
            mag
        }
    } else if coeff < 0 {
        format!(" - {mag}")
    } else {
        format!(" + {mag}")
    }
}

fn fmt_poly2(a: i64, b: i64, c: i64) -> String {
    let mut out = String::new();
    if a != 0 {
        out.push_str(&fmt_signed_term(a, "x^2", true));
    }
    if b != 0 {
        out.push_str(&fmt_signed_term(b, "x", out.is_empty()));
    }
    if c != 0 || out.is_empty() {
        out.push_str(&fmt_signed_term(c, "", out.is_empty()));
    }
    out
}

fn fmt_x_minus(a: i64) -> String {
    if a == 0 {
        "x".to_string()
    } else if a > 0 {
        format!("x - {a}")
    } else {
        format!("x + {}", a.abs())
    }
}

fn make_scalar_distractor(
    val: ExactValue,
    misconception_id: &str,
    hint: &str,
) -> Result<Distractor, GeneratorError> {
    Ok(Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    })
}

impl TopicGenerator for LimitDasarGenerator {
    fn id(&self) -> &'static str {
        "limit_dasar"
    }

    fn title(&self) -> &'static str {
        "Limit Fungsi Dasar"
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

        match difficulty {
            Difficulty::Easy => {
                // Direct substitution polynomial: lim_{x -> a} (m*x^2 + n*x + c)
                let a = sample_nonzero(rng, -4, 4);
                let m = rng.gen_range_i64(1, 3);
                let n = sample_nonzero(rng, -5, 5);
                let c = sample_nonzero(rng, -8, 8);

                parameters.insert("variant".into(), "0".into());
                parameters.insert("a".into(), a.to_string());
                parameters.insert("m".into(), m.to_string());
                parameters.insert("n".into(), n.to_string());
                parameters.insert("c".into(), c.to_string());

                let poly = fmt_poly2(m, n, c);
                let board_expression = format!(r"\lim_{{x \to {a}}} ({poly})");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: poly,
                    board_expression: board_expression.clone(),
                    prompt_text: "Hitung nilai limit berikut dengan substitusi langsung.".to_string(),
                    prompt_latex: board_expression,
                    parameters,
                }
            }
            Difficulty::Medium => {
                // Constructive 0/0 cancellation: (x - a)(k*x + b) / (x - a)
                let a = sample_nonzero(rng, -5, 5);
                let k = rng.gen_range_i64(1, 3);
                let mut b = sample_nonzero(rng, -7, 7);
                for _ in 0..32 {
                    if k * a + b != 0 && k * a + b != a && k * a + b != b {
                        break;
                    }
                    b = sample_nonzero(rng, -7, 7);
                }
                let num_a = k;
                let num_b = b - k * a;
                let num_c = -a * b;

                parameters.insert("variant".into(), "1".into());
                parameters.insert("a".into(), a.to_string());
                parameters.insert("k".into(), k.to_string());
                parameters.insert("b".into(), b.to_string());

                let num_str = fmt_poly2(num_a, num_b, num_c);
                let den_str = fmt_x_minus(a);
                let board_expression = format!(r"\lim_{{x \to {a}}} \frac{{{num_str}}}{{{den_str}}}");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: format!("({num_str}) / ({den_str})"),
                    board_expression: board_expression.clone(),
                    prompt_text: "Hitung nilai limit bentuk tak tentu berikut.".to_string(),
                    prompt_latex: board_expression,
                    parameters,
                }
            }
            Difficulty::Hard => {
                // Rational limit at infinity: lim_{x -> \infty} (p*x^2 + q*x + r) / (s*x^2 + t*x + u)
                let s = rng.gen_range_i64(1, 4);
                let p = sample_nonzero(rng, -9, 9);
                let mut q = sample_nonzero(rng, -7, 7);
                let t = sample_nonzero(rng, -5, 5);
                for _ in 0..32 {
                    if p * t != q * s {
                        break;
                    }
                    q = sample_nonzero(rng, -7, 7);
                }
                let mut r = sample_nonzero(rng, -8, 8);
                let u = sample_nonzero(rng, -5, 5);
                for _ in 0..32 {
                    if p * u != r * s {
                        break;
                    }
                    r = sample_nonzero(rng, -8, 8);
                }

                parameters.insert("variant".into(), "2".into());
                parameters.insert("p".into(), p.to_string());
                parameters.insert("q".into(), q.to_string());
                parameters.insert("r".into(), r.to_string());
                parameters.insert("s".into(), s.to_string());
                parameters.insert("t".into(), t.to_string());
                parameters.insert("u".into(), u.to_string());

                let num_str = fmt_poly2(p, q, r);
                let den_str = fmt_poly2(s, t, u);
                let board_expression =
                    format!(r"\lim_{{x \to \infty}} \frac{{{num_str}}}{{{den_str}}}");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: format!("({num_str}) / ({den_str})"),
                    board_expression: board_expression.clone(),
                    prompt_text: "Tentukan nilai limit di tak hingga berikut.".to_string(),
                    prompt_latex: board_expression,
                    parameters,
                }
            }
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_calculus_str(&blueprint.board_expression) {
            return Err(GeneratorError::InvalidBlueprint(
                "Notasi limit pada ekspresi papan tidak dikenali.".to_string(),
            ));
        }
        let env = BTreeMap::new();
        let calc_res = eval_calculus_str(&blueprint.board_expression, &env)?;
        let exact_val = eval_str(&calc_res.plain_expr)?;
        let latex = exact_val.to_latex();
        Ok((CanonicalAnswer::Scalar(exact_val), latex))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let variant = param_i64(blueprint, "variant", 0);
        let mut out = Vec::new();

        match variant {
            0 => {
                let a = param_i64(blueprint, "a", 2);
                let m = param_i64(blueprint, "m", 1);
                let n = param_i64(blueprint, "n", 1);
                let c = param_i64(blueprint, "c", 1);

                out.push(make_scalar_distractor(
                    ExactValue::from_int(m * a + n * a + c),
                    "limit_forgot_square",
                    "Pada suku x^2, bilangan pengganti x harus dikuadratkan dulu sebelum dikalikan koefisiennya.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(-m * a * a + n * a + c),
                    "limit_wrong_square_sign",
                    "Kuadrat bilangan negatif selalu positif, jadi periksa kembali tanda pada suku x^2.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(m * a * a - n * a + c),
                    "limit_wrong_middle_sign",
                    "Periksa tanda perkalian pada suku tengah saat memasukkan nilai x.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(c),
                    "limit_plugged_zero",
                    "Masukkan nilai x yang dituju oleh limit, bukan x = 0.",
                ));
            }
            1 => {
                let a = param_i64(blueprint, "a", 2);
                let k = param_i64(blueprint, "k", 1);
                let b = param_i64(blueprint, "b", 3);

                out.push(make_scalar_distractor(
                    ExactValue::zero(),
                    "limit_zero_over_zero_is_zero",
                    "Bentuk 0/0 bukan berarti hasilnya 0. Faktorkan pembilang lalu coret faktor pembuat nolnya dulu.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(b),
                    "limit_forgot_subst_after_cancel",
                    "Setelah faktor (x - a) dicoret, masukkan kembali nilai x ke faktor yang tersisa.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(-k * a + b),
                    "limit_wrong_subst_sign",
                    "Periksa tanda nilai x yang disubstitusikan ke faktor tersisa setelah pencoretan.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::from_int(a),
                    "limit_returned_target_x",
                    "Nilai limit adalah hasil fungsi setelah disederhanakan, bukan angka x yang didekati.",
                ));
            }
            _ => {
                let p = param_i64(blueprint, "p", 3);
                let q = param_i64(blueprint, "q", 2);
                let r = param_i64(blueprint, "r", 1);
                let s = param_i64(blueprint, "s", 2);
                let t = param_i64(blueprint, "t", 1);
                let u = param_i64(blueprint, "u", 1);

                out.push(make_scalar_distractor(
                    ExactValue::Rational(RBig::from(r) / RBig::from(u)),
                    "limit_inf_used_constants",
                    "Untuk limit x menuju tak hingga, bandingkan koefisien pangkat tertinggi, bukan suku konstantanya.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::Rational(RBig::from(q) / RBig::from(t)),
                    "limit_inf_used_linear_terms",
                    "Bagi pembilang dan penyebut dengan x^2 sehingga yang tersisa adalah rasio koefisien pangkat tertinggi.",
                ));

                out.push(make_scalar_distractor(
                    ExactValue::zero(),
                    "limit_inf_always_zero",
                    "Limit menuju tak hingga bernilai 0 jika pangkat penyebut lebih tinggi. Di sini derajat pembilang dan penyebut sama.",
                ));

                if p != 0 {
                    out.push(make_scalar_distractor(
                        ExactValue::Rational(RBig::from(s) / RBig::from(p)),
                        "limit_inf_inverted_ratio",
                        "Hati-hati urutannya: koefisien pangkat tertinggi pembilang dibagi koefisien pangkat tertinggi penyebut.",
                    ));
                }
            }
        }

        out
    }
}
