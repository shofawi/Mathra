use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::human_methods::eval_sequence_gauss_str;

pub struct BarisanDeretGenerator;

fn param_i64(bp: &ProblemBlueprint, key: &str, default: i64) -> i64 {
    bp.parameters
        .get(key)
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(default)
}

fn sample_nonzero(rng: &mut SeededRng, min: i64, max_incl: i64) -> i64 {
    for _ in 0..32 {
        let v = rng.gen_range_i64(min, max_incl);
        if v != 0 {
            return v;
        }
    }
    2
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

impl TopicGenerator for BarisanDeretGenerator {
    fn id(&self) -> &'static str {
        "barisan_deret"
    }

    fn title(&self) -> &'static str {
        "Barisan & Deret"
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
                // Arithmetic Un = a + (n - 1)b
                let a = rng.gen_range_i64(-8, 12);
                let b = sample_nonzero(rng, -6, 8);
                let n = rng.gen_range_i64(5, 14);

                parameters.insert("variant".into(), "0".into());
                parameters.insert("a".into(), a.to_string());
                parameters.insert("b".into(), b.to_string());
                parameters.insert("n".into(), n.to_string());

                let board_expression = format!("aritmetika({a}, {b}, {n})");
                let prompt_latex = format!(r"a = {a},\; b = {b},\; U_{{{n}}} = \;?");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: format!("{a} + ({n} - 1) * {b}"),
                    board_expression,
                    prompt_text: "Tentukan suku ke-n dari barisan aritmetika berikut.".to_string(),
                    prompt_latex,
                    parameters,
                }
            }
            Difficulty::Medium => {
                let pick = rng.gen_range_i64(0, 1);
                if pick == 0 {
                    // Arithmetic Sn with even n so Sn is always integer
                    let a = rng.gen_range_i64(1, 10);
                    let b = rng.gen_range_i64(2, 6);
                    let even_ns = [4i64, 6, 8, 10];
                    let n = even_ns[rng.gen_range_usize(0, even_ns.len() - 1)];

                    parameters.insert("variant".into(), "1".into());
                    parameters.insert("a".into(), a.to_string());
                    parameters.insert("b".into(), b.to_string());
                    parameters.insert("n".into(), n.to_string());

                    let board_expression = format!("aritmetika({a}, {b}, {n})");
                    let prompt_latex = format!(r"a = {a},\; b = {b},\; S_{{{n}}} = \;?");
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: format!("({n} / 2) * (2 * {a} + ({n} - 1) * {b})"),
                        board_expression,
                        prompt_text: "Hitung jumlah n suku pertama deret aritmetika berikut."
                            .to_string(),
                        prompt_latex,
                        parameters,
                    }
                } else {
                    // Geometric Un = a * r^(n - 1)
                    let a = rng.gen_range_i64(1, 5);
                    let ratios = [2i64, 3, -2];
                    let r = ratios[rng.gen_range_usize(0, ratios.len() - 1)];
                    let n = if r.abs() == 3 {
                        rng.gen_range_i64(4, 5)
                    } else {
                        rng.gen_range_i64(4, 6)
                    };

                    parameters.insert("variant".into(), "2".into());
                    parameters.insert("a".into(), a.to_string());
                    parameters.insert("r".into(), r.to_string());
                    parameters.insert("n".into(), n.to_string());

                    let board_expression = format!("geometri({a}, {r}, {n})");
                    let prompt_latex = format!(r"a = {a},\; r = {r},\; U_{{{n}}} = \;?");
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: format!("{a} * ({r})^({n} - 1)"),
                        board_expression,
                        prompt_text: "Tentukan suku ke-n dari barisan geometri berikut.".to_string(),
                        prompt_latex,
                        parameters,
                    }
                }
            }
            Difficulty::Hard => {
                let pick = rng.gen_range_i64(0, 1);
                if pick == 0 {
                    // Finite Geometric Sn = a * (r^n - 1) / (r - 1)
                    let a = rng.gen_range_i64(1, 4);
                    let r = if rng.gen_range_i64(0, 1) == 0 { 2 } else { 3 };
                    let n = if r == 3 { 4 } else { rng.gen_range_i64(4, 5) };

                    parameters.insert("variant".into(), "3".into());
                    parameters.insert("a".into(), a.to_string());
                    parameters.insert("r".into(), r.to_string());
                    parameters.insert("n".into(), n.to_string());

                    let board_expression = format!("geometri({a}, {r}, {n})");
                    let prompt_latex = format!(r"a = {a},\; r = {r},\; S_{{{n}}} = \;?");
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: format!("{a} * ({r}^{n} - 1) / ({r} - 1)"),
                        board_expression,
                        prompt_text: "Hitung jumlah n suku pertama deret geometri berikut."
                            .to_string(),
                        prompt_latex,
                        parameters,
                    }
                } else {
                    // Infinite Convergent Geometric Series S_inf = a / (1 - r), |r| < 1
                    let ratios: [(i64, i64); 7] = [
                        (1, 2),
                        (1, 3),
                        (2, 3),
                        (1, 4),
                        (3, 4),
                        (-1, 2),
                        (-1, 3),
                    ];
                    let (rn, rd) = ratios[rng.gen_range_usize(0, ratios.len() - 1)];
                    let a_choices = [2i64, 3, 4, 6, 8, 9, 10, 12, 15, 18];
                    let a = a_choices[rng.gen_range_usize(0, a_choices.len() - 1)];

                    parameters.insert("variant".into(), "4".into());
                    parameters.insert("a".into(), a.to_string());
                    parameters.insert("rn".into(), rn.to_string());
                    parameters.insert("rd".into(), rd.to_string());

                    let r_val = ExactValue::from_ratio(rn, rd).unwrap_or_else(|_| ExactValue::zero());
                    let board_expression = format!("geometri({a}, {rn}/{rd}, inf)");
                    let prompt_latex = format!(
                        r"a = {a},\; r = {},\; S_{{\infty}} = \;?",
                        r_val.to_latex()
                    );
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: format!("{a} / (1 - ({rn} / {rd}))"),
                        board_expression,
                        prompt_text: "Hitung jumlah deret geometri tak hingga konvergen berikut."
                            .to_string(),
                        prompt_latex,
                        parameters,
                    }
                }
            }
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        // Cross-verify board_expression works cleanly through the sequence solver.
        eval_sequence_gauss_str(&blueprint.board_expression)?;

        let variant = param_i64(blueprint, "variant", 0);
        let val = match variant {
            0 => {
                let a = param_i64(blueprint, "a", 2);
                let b = param_i64(blueprint, "b", 3);
                let n = param_i64(blueprint, "n", 5);
                ExactValue::from_int(a + (n - 1) * b)
            }
            1 => {
                let a = param_i64(blueprint, "a", 2);
                let b = param_i64(blueprint, "b", 3);
                let n = param_i64(blueprint, "n", 6);
                let sn = (n * (2 * a + (n - 1) * b)) / 2;
                ExactValue::from_int(sn)
            }
            2 => {
                let a = param_i64(blueprint, "a", 2);
                let r = param_i64(blueprint, "r", 2);
                let n = param_i64(blueprint, "n", 5);
                ExactValue::from_int(a * r.pow((n - 1) as u32))
            }
            3 => {
                let a = param_i64(blueprint, "a", 2);
                let r = param_i64(blueprint, "r", 2);
                let n = param_i64(blueprint, "n", 4);
                let sn = a * (r.pow(n as u32) - 1) / (r - 1);
                ExactValue::from_int(sn)
            }
            _ => {
                let a = RBig::from(param_i64(blueprint, "a", 12));
                let rn = param_i64(blueprint, "rn", 1);
                let rd = param_i64(blueprint, "rd", 2);
                let r = RBig::from(rn) / RBig::from(rd);
                let denom = RBig::ONE - r;
                ExactValue::Rational(a / denom)
            }
        };

        let latex = val.to_latex();
        Ok((CanonicalAnswer::Scalar(val), latex))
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
                let b = param_i64(blueprint, "b", 3);
                let n = param_i64(blueprint, "n", 5);
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a + n * b),
                    "arith_forgot_minus_one",
                    "Rumus suku ke-n aritmetika adalah $U_n = a + (n - 1)b$, bukan $a + nb$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a - (n - 1) * b),
                    "arith_wrong_sign_diff",
                    "Perhatikan tanda beda $b$ saat menjumlahkan $a + (n - 1)b$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(b + (n - 1) * a),
                    "arith_swapped_a_b",
                    "Suku awal $a$ dan beda $b$ tertukar saat dimasukkan ke rumus $U_n$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a + (n - 2) * b),
                    "arith_off_by_one",
                    "Banyak lompatan dari $U_1$ ke $U_n$ adalah $n - 1$, bukan $n - 2$.",
                ));
            }
            1 => {
                let a = param_i64(blueprint, "a", 2);
                let b = param_i64(blueprint, "b", 3);
                let n = param_i64(blueprint, "n", 6);
                let un = a + (n - 1) * b;
                out.push(make_scalar_distractor(
                    ExactValue::from_int(un),
                    "arith_sn_gave_un",
                    "Kamu menghitung suku ke-n ($U_n$), padahal soal meminta jumlah $n$ suku ($S_n$).",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(n * (2 * a + (n - 1) * b)),
                    "arith_sn_forgot_div2",
                    "Rumus jumlah deret aritmetika perlu dibagi $2$: $S_n = \\frac{n}{2}(2a + (n - 1)b)$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int((n * (2 * a + n * b)) / 2),
                    "arith_sn_forgot_minus_one",
                    "Pengali beda $b$ pada rumus $S_n$ adalah $n - 1$, bukan $n$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int((n * (a + (n - 1) * b)) / 2),
                    "arith_sn_forgot_2a",
                    "Suku awal $a$ di dalam kurung rumus $S_n$ harus dikali $2$ ($2a + (n-1)b$).",
                ));
            }
            2 => {
                let a = param_i64(blueprint, "a", 2);
                let r = param_i64(blueprint, "r", 2);
                let n = param_i64(blueprint, "n", 5);
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a * r.pow(n as u32)),
                    "geom_forgot_minus_one",
                    "Pangkat rasio pada suku ke-n geometri adalah $n - 1$, bukan $n$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a + (n - 1) * r),
                    "geom_used_arith_formula",
                    "Barisan geometri dikalikan rasio $r$, bukan dijumlahkan seperti aritmetika.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a * r.pow((n - 2) as u32)),
                    "geom_underpowered",
                    "Dari $U_1$ ke $U_n$ ada $n - 1$ kali perkalian rasio $r$, bukan $n - 2$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(-(a * r.pow((n - 1) as u32))),
                    "geom_wrong_sign",
                    "Cek kembali tanda positif atau negatif saat memangkatkan rasio $r$.",
                ));
            }
            3 => {
                let a = param_i64(blueprint, "a", 2);
                let r = param_i64(blueprint, "r", 2);
                let n = param_i64(blueprint, "n", 4);
                let un = a * r.pow((n - 1) as u32);
                out.push(make_scalar_distractor(
                    ExactValue::from_int(un),
                    "geom_sn_gave_un",
                    "Kamu menghitung suku ke-n ($U_n$), padahal soal meminta jumlah $n$ suku ($S_n$).",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a * (r.pow((n - 1) as u32) - 1) / (r - 1)),
                    "geom_sn_used_n_minus_1",
                    "Pada rumus $S_n = a\\frac{r^n - 1}{r - 1}$, pangkat rasio adalah $n$, bukan $n - 1$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a * r.pow(n as u32)),
                    "geom_sn_forgot_minus_1",
                    "Jangan lupa kurangi $1$ lalu bagi $r - 1$ pada rumus $S_n$.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::from_int(a * (r.pow(n as u32) + 1) / (r - 1)),
                    "geom_sn_plus_instead_of_minus",
                    "Pembilang rumus jumlah deret geometri memakai $r^n - 1$, bukan $r^n + 1$.",
                ));
            }
            _ => {
                let a_i = param_i64(blueprint, "a", 12);
                let rn = param_i64(blueprint, "rn", 1);
                let rd = param_i64(blueprint, "rd", 2);
                let a = RBig::from(a_i);
                let r = RBig::from(rn) / RBig::from(rd);
                let one_plus_r = RBig::ONE + &r;
                if !one_plus_r.is_zero() {
                    out.push(make_scalar_distractor(
                        ExactValue::Rational(&a / one_plus_r),
                        "geom_inf_used_one_plus_r",
                        "Penyebut rumus deret tak hingga adalah $1 - r$, bukan $1 + r$.",
                    ));
                }
                if !r.is_zero() {
                    out.push(make_scalar_distractor(
                        ExactValue::Rational(&a / &r),
                        "geom_inf_div_by_r",
                        "Bagi suku awal $a$ dengan $1 - r$, bukan langsung dengan rasio $r$.",
                    ));
                }
                out.push(make_scalar_distractor(
                    ExactValue::Rational(&a * (RBig::ONE - &r)),
                    "geom_inf_multiplied",
                    "Rumus jumlah tak hingga membagi $a$ dengan $1 - r$, bukan mengalikannya.",
                ));
                out.push(make_scalar_distractor(
                    ExactValue::Rational(&a + (&a * &r)),
                    "geom_inf_only_two_terms",
                    "Hasil itu baru menjumlahkan dua suku pertama; gunakan $S_{\\infty} = \\frac{a}{1 - r}$.",
                ));
            }
        }

        out
    }
}
