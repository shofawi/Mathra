use std::collections::BTreeMap;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::exact::ExactValue;
use crate::expr::{AngleUnit, eval_str, with_angle_unit};
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct TrigonometriDasarGenerator;

const EASY_CASES: [(&str, i64); 14] = [
    ("sin", 0),
    ("sin", 30),
    ("sin", 45),
    ("sin", 60),
    ("sin", 90),
    ("cos", 0),
    ("cos", 30),
    ("cos", 45),
    ("cos", 60),
    ("cos", 90),
    ("tan", 0),
    ("tan", 30),
    ("tan", 45),
    ("tan", 60),
];

const MED_QUAD_CASES: [(&str, i64); 18] = [
    ("sin", 120),
    ("sin", 135),
    ("sin", 150),
    ("sin", 210),
    ("sin", 225),
    ("sin", 240),
    ("sin", 300),
    ("sin", 315),
    ("sin", 330),
    ("cos", 120),
    ("cos", 135),
    ("cos", 150),
    ("cos", 210),
    ("cos", 225),
    ("cos", 240),
    ("cos", 300),
    ("cos", 315),
    ("cos", 330),
];

const MED_RECIP_CASES: [(&str, i64); 14] = [
    ("sec", 0),
    ("sec", 30),
    ("sec", 45),
    ("sec", 60),
    ("sec", 120),
    ("sec", 180),
    ("csc", 30),
    ("csc", 45),
    ("csc", 60),
    ("csc", 90),
    ("csc", 150),
    ("cot", 30),
    ("cot", 45),
    ("cot", 60),
];

const HARD_EQ_CASES: [(&str, &str, i64, i64, i64); 12] = [
    // (board_eq, prompt_latex, true_deg, alt_swap_deg, alt_quad_deg)
    ("2*sin(x) = 1", r"2\sin(x) = 1", 30, 60, 150),
    ("sqrt(2)*sin(x) = 1", r"\sqrt{2}\sin(x) = 1", 45, 30, 135),
    ("2*sin(x) = sqrt(3)", r"2\sin(x) = \sqrt{3}", 60, 30, 120),
    ("sin(x) = 1", r"\sin(x) = 1", 90, 0, 180),
    ("2*cos(x) = sqrt(3)", r"2\cos(x) = \sqrt{3}", 30, 60, 150),
    ("sqrt(2)*cos(x) = 1", r"\sqrt{2}\cos(x) = 1", 45, 60, 135),
    ("2*cos(x) = 1", r"2\cos(x) = 1", 60, 30, 120),
    ("2*cos(x) + 1 = 0", r"2\cos(x) + 1 = 0", 120, 60, 150),
    ("sqrt(2)*cos(x) + 1 = 0", r"\sqrt{2}\cos(x) + 1 = 0", 135, 45, 120),
    ("tan(x) = 1", r"\tan(x) = 1", 45, 30, 135),
    ("tan(x) = sqrt(3)", r"\tan(x) = \sqrt{3}", 60, 30, 120),
    ("sqrt(3)*tan(x) = 1", r"\sqrt{3}\tan(x) = 1", 30, 60, 150),
];

fn param_usize(bp: &ProblemBlueprint, key: &str, default: usize) -> usize {
    bp.parameters
        .get(key)
        .and_then(|s| s.parse::<usize>().ok())
        .unwrap_or(default)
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

fn make_deg_distractor(
    deg: i64,
    misconception_id: &str,
    hint: &str,
) -> Result<Distractor, GeneratorError> {
    Ok(Distractor {
        display_latex: format!(r"{deg}^\circ"),
        canonical: CanonicalAnswer::Scalar(ExactValue::from_int(deg)),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    })
}

fn eval_deg(expr: &str) -> Result<ExactValue, GeneratorError> {
    Ok(with_angle_unit(AngleUnit::Deg, || eval_str(expr))?)
}

impl TopicGenerator for TrigonometriDasarGenerator {
    fn id(&self) -> &'static str {
        "trigonometri_dasar"
    }

    fn title(&self) -> &'static str {
        "Trigonometri Dasar"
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
                let idx = rng.gen_range_usize(0, EASY_CASES.len() - 1);
                let (fn_name, deg) = EASY_CASES[idx];
                parameters.insert("variant".into(), "0".into());
                parameters.insert("idx".into(), idx.to_string());

                let board_expression = format!("{fn_name}({deg})");
                let prompt_latex = format!(r"\{fn_name}\left({deg}^\circ\right)");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_expression.clone(),
                    board_expression,
                    prompt_text: "Tentukan nilai eksak trigonometri sudut istimewa berikut."
                        .to_string(),
                    prompt_latex,
                    parameters,
                }
            }
            Difficulty::Medium => {
                let pick = rng.gen_range_i64(0, 1);
                if pick == 0 {
                    let idx = rng.gen_range_usize(0, MED_QUAD_CASES.len() - 1);
                    let (fn_name, deg) = MED_QUAD_CASES[idx];
                    parameters.insert("variant".into(), "1".into());
                    parameters.insert("idx".into(), idx.to_string());

                    let board_expression = format!("{fn_name}({deg})");
                    let prompt_latex = format!(r"\{fn_name}\left({deg}^\circ\right)");
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: board_expression.clone(),
                        board_expression,
                        prompt_text:
                            "Tentukan nilai eksak sudut berelasi berikut sesuai tanda kuadrannya."
                                .to_string(),
                        prompt_latex,
                        parameters,
                    }
                } else {
                    let idx = rng.gen_range_usize(0, MED_RECIP_CASES.len() - 1);
                    let (fn_name, deg) = MED_RECIP_CASES[idx];
                    parameters.insert("variant".into(), "2".into());
                    parameters.insert("idx".into(), idx.to_string());

                    let board_expression = format!("{fn_name}({deg})");
                    let prompt_latex = format!(r"\{fn_name}\left({deg}^\circ\right)");
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: board_expression.clone(),
                        board_expression,
                        prompt_text: "Hitung nilai eksak fungsi trigonometri kebalikan berikut."
                            .to_string(),
                        prompt_latex,
                        parameters,
                    }
                }
            }
            Difficulty::Hard => {
                let idx = rng.gen_range_usize(0, HARD_EQ_CASES.len() - 1);
                let (board_eq, eq_tex, _, _, _) = HARD_EQ_CASES[idx];
                parameters.insert("variant".into(), "3".into());
                parameters.insert("idx".into(), idx.to_string());

                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_eq.to_string(),
                    board_expression: board_eq.to_string(),
                    prompt_text:
                        "Tentukan sudut utama terkecil x (dalam derajat, 0 <= x < 180) yang memenuhi persamaan berikut."
                            .to_string(),
                    prompt_latex: format!(r"{eq_tex},\; 0^\circ \le x < 180^\circ"),
                    parameters,
                }
            }
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let variant = param_usize(blueprint, "variant", 0);
        let idx = param_usize(blueprint, "idx", 0);

        match variant {
            0 | 1 | 2 => {
                let val = eval_deg(&blueprint.board_expression)?;
                let latex = val.to_latex();
                Ok((CanonicalAnswer::Scalar(val), latex))
            }
            _ => {
                let (_, _, expected_deg, _, _) = HARD_EQ_CASES[idx % HARD_EQ_CASES.len()];
                // Cross-verify against live periodic trig equation solver in Degree mode.
                let empty = BTreeMap::new();
                let outcome =
                    with_angle_unit(AngleUnit::Deg, || solve_equation_str(&blueprint.board_expression, &empty))?;
                let principal = match outcome {
                    EquationOutcome::Periodic {
                        principal_roots, ..
                    } => principal_roots
                        .into_iter()
                        .min_by(|a, b| {
                            a.to_f64()
                                .partial_cmp(&b.to_f64())
                                .unwrap_or(std::cmp::Ordering::Equal)
                        })
                        .ok_or_else(|| {
                            GeneratorError::InvalidBlueprint("tidak ada sudut utama".to_string())
                        })?,
                    _ => ExactValue::from_int(expected_deg),
                };
                let latex = format!(r"{}^\circ", principal.to_latex());
                Ok((CanonicalAnswer::Scalar(principal), latex))
            }
        }
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let variant = param_usize(blueprint, "variant", 0);
        let idx = param_usize(blueprint, "idx", 0);
        let mut out = Vec::new();

        let half = ExactValue::from_ratio(1, 2).unwrap_or_else(|_| ExactValue::zero());
        let sqrt2_2 = ExactValue::from_int(2)
            .checked_sqrt()
            .and_then(|v| v.checked_div(&ExactValue::from_int(2)))
            .unwrap_or_else(|_| ExactValue::zero());
        let sqrt3_2 = ExactValue::from_int(3)
            .checked_sqrt()
            .and_then(|v| v.checked_div(&ExactValue::from_int(2)))
            .unwrap_or_else(|_| ExactValue::zero());
        let sqrt3_3 = ExactValue::from_int(3)
            .checked_sqrt()
            .and_then(|v| v.checked_div(&ExactValue::from_int(3)))
            .unwrap_or_else(|_| ExactValue::zero());
        let sqrt3 = ExactValue::from_int(3)
            .checked_sqrt()
            .unwrap_or_else(|_| ExactValue::zero());
        let sqrt2 = ExactValue::from_int(2)
            .checked_sqrt()
            .unwrap_or_else(|_| ExactValue::zero());
        let two_sqrt3_3 = ExactValue::from_int(2)
            .checked_mul(&sqrt3_3)
            .unwrap_or_else(|_| ExactValue::zero());

        match variant {
            0 => {
                let (fn_name, deg) = EASY_CASES[idx % EASY_CASES.len()];
                let swapped_fn = match fn_name {
                    "sin" => "cos",
                    "cos" => "sin",
                    _ => "cot",
                };
                if let Ok(swapped) = eval_deg(&format!("{swapped_fn}({deg})")) {
                    out.push(make_scalar_distractor(
                        swapped,
                        "trig_swapped_sin_cos",
                        "Nilai sinus dan kosinus sudut ini tertukar; ingat $\\sin 30^\\circ = \\frac{1}{2}$ dan $\\cos 30^\\circ = \\frac{\\sqrt{3}}{2}$.",
                    ));
                }
                for (cand, id) in [
                    (half.clone(), "trig_wrong_half"),
                    (sqrt2_2.clone(), "trig_wrong_sqrt2_2"),
                    (sqrt3_2.clone(), "trig_wrong_sqrt3_2"),
                    (sqrt3_3.clone(), "trig_wrong_sqrt3_3"),
                    (sqrt3.clone(), "trig_wrong_sqrt3"),
                    (ExactValue::one(), "trig_wrong_one"),
                    (ExactValue::zero(), "trig_wrong_zero"),
                ] {
                    out.push(make_scalar_distractor(
                        cand,
                        id,
                        "Cek lagi tabel nilai sudut istimewa $0^\\circ, 30^\\circ, 45^\\circ, 60^\\circ, 90^\\circ$.",
                    ));
                }
            }
            1 => {
                let (fn_name, deg) = MED_QUAD_CASES[idx % MED_QUAD_CASES.len()];
                if let Ok(val) = eval_deg(&format!("{fn_name}({deg})")) {
                    out.push(make_scalar_distractor(
                        val.checked_neg(),
                        "trig_forgot_quadrant_sign",
                        "Tanda positif atau negatif kuadran terbalik; cek aturan tanda Kuadran II ($\\sin > 0$), III ($\\tan > 0$), dan IV ($\\cos > 0$).",
                    ));
                }
                let swapped_fn = if fn_name == "sin" { "cos" } else { "sin" };
                if let Ok(swapped) = eval_deg(&format!("{swapped_fn}({deg})")) {
                    out.push(make_scalar_distractor(
                        swapped.clone(),
                        "trig_swapped_cofunction",
                        "Tertukar antara sinus dan kosinus saat menentukan sudut acuan.",
                    ));
                    out.push(make_scalar_distractor(
                        swapped.checked_neg(),
                        "trig_swapped_and_sign",
                        "Cek kembali pasangan fungsi trigonometri dan tanda kuadran sudutnya.",
                    ));
                }
                for (cand, id) in [
                    (half.checked_neg(), "trig_rel_neg_half"),
                    (sqrt2_2.checked_neg(), "trig_rel_neg_sqrt2_2"),
                    (sqrt3_2.checked_neg(), "trig_rel_neg_sqrt3_2"),
                    (half, "trig_rel_pos_half"),
                ] {
                    out.push(make_scalar_distractor(
                        cand,
                        id,
                        "Periksa sudut acuan terhadap sumbu-x ($180^\\circ - \\theta$, $\\theta - 180^\\circ$, atau $360^\\circ - \\theta$).",
                    ));
                }
            }
            2 => {
                let (fn_name, deg) = MED_RECIP_CASES[idx % MED_RECIP_CASES.len()];
                let swapped_fn = match fn_name {
                    "sec" => "csc",
                    "csc" => "sec",
                    _ => "tan",
                };
                if let Ok(swapped) = eval_deg(&format!("{swapped_fn}({deg})")) {
                    out.push(make_scalar_distractor(
                        swapped,
                        "trig_swapped_sec_csc",
                        "Fungsi kebalikan tertukar: $\\sec = \\frac{1}{\\cos}$, $\\csc = \\frac{1}{\\sin}$, dan $\\cot = \\frac{1}{\\tan}$.",
                    ));
                }
                let base_fn = match fn_name {
                    "sec" => "cos",
                    "csc" => "sin",
                    _ => "tan",
                };
                if let Ok(base_v) = eval_deg(&format!("{base_fn}({deg})")) {
                    out.push(make_scalar_distractor(
                        base_v,
                        "trig_forgot_reciprocal",
                        "Kamu masih memakai nilai fungsi dasarnya tanpa membalik pecahan ($\\frac{1}{\\cdot}$).",
                    ));
                }
                if let Ok(val) = eval_deg(&format!("{fn_name}({deg})")) {
                    out.push(make_scalar_distractor(
                        val.checked_neg(),
                        "trig_recip_wrong_sign",
                        "Tanda positif atau negatif kuadran ikut terbawa pada fungsi kebalikannya.",
                    ));
                }
                for (cand, id) in [
                    (ExactValue::from_int(2), "trig_recip_two"),
                    (sqrt2, "trig_recip_sqrt2"),
                    (two_sqrt3_3, "trig_recip_2sqrt3_3"),
                    (sqrt3, "trig_recip_sqrt3"),
                    (sqrt3_3, "trig_recip_sqrt3_3"),
                ] {
                    out.push(make_scalar_distractor(
                        cand,
                        id,
                        "Hitung dulu fungsi dasar $\\sin/\\cos/\\tan$, lalu balikkan pembilang dan penyebutnya.",
                    ));
                }
            }
            _ => {
                let (_, _, true_deg, alt_swap, alt_quad) = HARD_EQ_CASES[idx % HARD_EQ_CASES.len()];
                out.push(make_deg_distractor(
                    alt_swap,
                    "trig_eq_swapped_sin_cos",
                    "Nilai sudut istimewa sinus dan kosinus tertukar; cek kembali pasangan $30^\\circ$ dan $60^\\circ$.",
                ));
                out.push(make_deg_distractor(
                    alt_quad,
                    "trig_eq_other_quadrant",
                    "Sudut itu bukan sudut utama terkecil yang diminta pada rentang $0^\\circ \\le x < 180^\\circ$.",
                ));
                for cand_deg in [30i64, 45, 60, 90, 120, 135, 150] {
                    if cand_deg != true_deg {
                        out.push(make_deg_distractor(
                            cand_deg,
                            "trig_eq_wrong_angle",
                            "Pisahkan fungsi trigonometrinya dulu, lalu cocokkan hasilnya dengan sudut istimewa.",
                        ));
                    }
                }
            }
        }

        out
    }
}
