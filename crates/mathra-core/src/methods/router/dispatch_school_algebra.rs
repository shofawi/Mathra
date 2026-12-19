//! Step generation dispatcher for conditional, ellipsis, school/human, radix,
//! algebraic equation, and arithmetic spotlight methods.

use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::integer::IBig;

use crate::conditional::eval_conditional_with_method;
use crate::elementary::{
    eval_clock_angle_str, eval_lattice_call_str, eval_pie_chart_str, eval_ratio_scale_str,
    generate_lattice_mul_trace, is_lattice_call_expr_str,
};
use crate::ellipsis_series::eval_ellipsis_series_str;
use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, extract_integer_binary_pair, parse_expr};
use crate::human_methods::{
    HumanVisualTrace, eval_abs_relation_str, eval_horner_str, eval_pascal_binomial_str,
    eval_sequence_gauss_str, eval_truth_table_str,
};
use crate::junior_high::{
    eval_circle_similarity_str, eval_geo_transform_str, eval_venn_str,
};
use crate::piecewise::eval_piecewise_str;
use crate::proof::eval_proof_str;
use crate::radix::eval_radix_expr_str;
use crate::senior_high::{
    eval_complex_str, eval_func_comp_inv_str, eval_linear_prog_selidik_str, eval_linear_prog_str,
    eval_prob_bayes_binom_str,
};
use crate::steps::{generate_column_multiplication, generate_porogapit};

use super::super::algebra::{
    build_linear_transpose_visual, generate_linear_balance_steps,
    generate_quadratic_complete_square_steps, generate_quadratic_factor_steps,
};
use super::super::arithmetic::{
    generate_fraction_gcd_steps, generate_kabataku_steps, generate_mul_distributive_steps,
};
use super::super::discrete_trig::{
    generate_fact_comb_steps, generate_nt_sengkedan_steps, generate_series_expand_steps,
};
use super::super::polynomial::generate_polynomial_factor_steps;
use super::super::spotlight::{
    generate_add_bersusun_steps, generate_dec_bersusun_steps, generate_dist_factor_steps,
    generate_exp_laws_steps, generate_frac_visual_op_steps, generate_log_laws_steps,
    generate_pct_visual_steps, generate_rad_ops_steps, generate_sqrt_simplify_steps,
    generate_sub_bersusun_steps,
};
use super::super::{AlgebraVisualTrace, MethodStepsOutput};

pub(super) fn try_dispatch_school_or_algebra(
    expression: &str,
    cleaned: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<Result<MethodStepsOutput, MathError>> {
    let out = match method_id {
        "proof_identity" => eval_proof_str(expression, env).map(|res| MethodStepsOutput::StepsList {
            method_title: res.method_title,
            summary_latex: res.summary_latex,
            steps: res.steps,
        }),
        "piecewise_analysis" => eval_piecewise_str(expression, env).map(|res| {
            MethodStepsOutput::PiecewiseVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            }
        }),
        "cond_identity" | "cond_reciprocal_verify" | "cond_branch" => {
            eval_conditional_with_method(expression, method_id, env).map(|res| {
                MethodStepsOutput::StepsList {
                    method_title: res.method_title,
                    summary_latex: res.summary_latex,
                    steps: res.steps,
                }
            })
        }
        "ellipsis_series" => eval_ellipsis_series_str(expression, env).map(|res| {
            MethodStepsOutput::StepsList {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                steps: res.steps,
            }
        }),
        "human_horner" => eval_horner_str(expression).map(|res| MethodStepsOutput::HumanVisual {
            method_title: res.method_title,
            summary_latex: res.summary_latex,
            visual: res.visual,
            steps: res.steps,
        }),
        "human_pascal" => {
            eval_pascal_binomial_str(expression).map(|res| MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "human_abs_distance" => {
            eval_abs_relation_str(expression).map(|res| MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "human_gauss" => {
            eval_sequence_gauss_str(expression).map(|res| MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "sma_linear_prog" => eval_linear_prog_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::LinearProg(visual),
                steps,
            },
        ),
        "sma_linear_prog_selidik" => eval_linear_prog_selidik_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::LinearProg(visual),
                steps,
            },
        ),
        "sma_func_comp_inv" => eval_func_comp_inv_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::FuncCompInv(visual),
                steps,
            },
        ),
        "sma_complex_argand" => eval_complex_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ComplexArgand(visual),
                steps,
            },
        ),
        "sma_prob_bayes_binom" => eval_prob_bayes_binom_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ProbBayesBinom(visual),
                steps,
            },
        ),
        "smp_venn" => eval_venn_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::VennDiagram(visual),
                steps,
            },
        ),
        "smp_geo_transform" => eval_geo_transform_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::GeoTransform(visual),
                steps,
            },
        ),
        "smp_circle_similarity" => eval_circle_similarity_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::CircleSimilarity(visual),
                steps,
            },
        ),
        "elem_ratio_scale" => eval_ratio_scale_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::RatioScale(visual),
                steps,
            },
        ),
        "elem_clock_angle" => eval_clock_angle_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ClockAngle(visual),
                steps,
            },
        ),
        "elem_pie_chart" => eval_pie_chart_str(expression).map(
            |(_, method_title, _, _, summary_latex, visual, steps)| MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::PieChart(visual),
                steps,
            },
        ),
        "mul_lattice" => dispatch_mul_lattice(expression, cleaned),
        "human_truth_table" => {
            eval_truth_table_str(expression).map(|res| MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "radix_steps" => eval_radix_expr_str(expression).map(|res| MethodStepsOutput::RadixVisual {
            method_title: format!("{} ({}-Bit)", res.badge, res.bit_width),
            summary_latex: res.latex,
            visual: res.visual,
            steps: res.steps,
        }),
        "radix_convert" => dispatch_radix_convert(cleaned, env),
        "linear_transpose" => dispatch_linear_transpose(cleaned, env),
        "linear_balance" => generate_linear_balance_steps(cleaned, env),
        "quad_abc" => dispatch_quad_abc(cleaned, env),
        "quad_factor" => generate_quadratic_factor_steps(cleaned, env),
        "quad_complete" => generate_quadratic_complete_square_steps(cleaned, env),
        "poly_rational_horner" => generate_polynomial_factor_steps(cleaned, env),
        "eq_exp_exact" | "eq_log_exact" | "eq_radical_exact" => {
            dispatch_exact_roots_eq(cleaned, env)
        }
        "eq_trig_periodic" => dispatch_trig_periodic(cleaned, env),
        "div_porogapit_int" => dispatch_porogapit(cleaned, 0, "Porogapit Bulat & Sisa"),
        "div_porogapit_dec" => dispatch_porogapit(cleaned, 8, "Porogapit Desimal"),
        "div_fraction_gcd" => generate_fraction_gcd_steps(cleaned),
        "mul_bersusun" => dispatch_mul_bersusun(cleaned),
        "mul_distributive" => generate_mul_distributive_steps(cleaned),
        "add_bersusun" => generate_add_bersusun_steps(cleaned),
        "sub_bersusun" => generate_sub_bersusun_steps(cleaned),
        "frac_visual_op" => generate_frac_visual_op_steps(cleaned),
        "sqrt_simplify" => generate_sqrt_simplify_steps(cleaned, env),
        "exp_laws" => generate_exp_laws_steps(cleaned),
        "rad_ops" => generate_rad_ops_steps(cleaned, env),
        "log_laws" => generate_log_laws_steps(cleaned, env),
        "dec_bersusun" => generate_dec_bersusun_steps(cleaned, env),
        "dist_factor" => generate_dist_factor_steps(cleaned),
        "fact_comb" => generate_fact_comb_steps(cleaned, env),
        "pct_visual" => generate_pct_visual_steps(cleaned),
        "nt_sengkedan" => generate_nt_sengkedan_steps(cleaned, env),
        "series_expand" => generate_series_expand_steps(cleaned, env),
        "expr_kabataku" => generate_kabataku_steps(cleaned, env),
        _ => return None,
    };
    Some(out)
}

fn dispatch_mul_lattice(expression: &str, cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    if is_lattice_call_expr_str(expression) {
        let (_, method_title, _, _, summary_latex, visual, steps) =
            eval_lattice_call_str(expression)?;
        Ok(MethodStepsOutput::HumanVisual {
            method_title,
            summary_latex,
            visual: HumanVisualTrace::LatticeMul(visual),
            steps,
        })
    } else {
        let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(cleaned) else {
            return Err(MathError::InvalidStepInput(
                "Metode Kisi (Lattice) memerlukan perkalian dua bilangan bulat".into(),
            ));
        };
        let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
        let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
        let (visual, steps) = generate_lattice_mul_trace(&a, &b)?;
        let summary_latex = visual.final_product.clone();
        Ok(MethodStepsOutput::HumanVisual {
            method_title: "Perkalian Kotak / Metode Kisi (Lattice)".into(),
            summary_latex,
            visual: HumanVisualTrace::LatticeMul(visual),
            steps,
        })
    }
}

fn dispatch_radix_convert(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    let val = ast.eval(env)?;
    let int_val = match &val {
        ExactValue::Rational(r) if r.denominator().is_one() => i64::try_from(r.numerator()).ok(),
        _ => None,
    }
    .ok_or_else(|| {
        MathError::InvalidStepInput("Konversi biner/hex memerlukan hasil bilangan bulat.".into())
    })?;
    let expr_q = if int_val < 0 {
        format!("twos({int_val})")
    } else {
        format!("{int_val} to bin")
    };
    let res = eval_radix_expr_str(&expr_q)?;
    Ok(MethodStepsOutput::RadixVisual {
        method_title: format!("Konversi Basis ({int_val}₁₀ → Biner / Oktal / Hex)"),
        summary_latex: res.latex,
        visual: res.visual,
        steps: res.steps,
    })
}

fn dispatch_linear_transpose(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let EquationOutcome::Linear { trace } = solve_equation_str(cleaned, env)? else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan linear".to_string(),
        ));
    };
    let summary_latex = EquationOutcome::Linear {
        trace: trace.clone(),
    }
    .to_latex();
    if let Some(visual) = build_linear_transpose_visual(cleaned, env, &trace, &summary_latex) {
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Metode Pindah Ruas".into(),
            summary_latex,
            visual,
            steps: trace.steps,
        });
    }
    Ok(MethodStepsOutput::StepsList {
        method_title: "Metode Pindah Ruas".into(),
        summary_latex,
        steps: trace.steps,
    })
}

fn dispatch_quad_abc(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Quadratic {
        variable,
        a,
        b,
        c,
        discriminant,
        steps,
        ..
    } = outcome
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan kuadrat".to_string(),
        ));
    };
    let disc_sign = if discriminant.is_zero() {
        0i8
    } else if discriminant.is_negative() {
        -1i8
    } else {
        1i8
    };
    let neg_b = b.checked_neg();
    let two_a = a.checked_mul(&ExactValue::from_int(2))?;
    let formula_sub_latex = format!(
        r"{variable} = \frac{{{} \pm \sqrt{{{}}}}}{{{}}}",
        neg_b.to_latex(),
        discriminant.to_latex(),
        two_a.to_latex()
    );
    let conclude_step = steps.len().saturating_sub(1);
    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Rumus ABC (Kuadratik)".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::QuadraticAbc {
            variable,
            a_latex: a.to_latex(),
            b_latex: b.to_latex(),
            c_latex: c.to_latex(),
            a_positive: !a.is_negative(),
            disc_latex: discriminant.to_latex(),
            disc_sign,
            formula_sub_latex,
            solution_latex: summary_latex,
            conclude_step,
        },
        steps,
    })
}

fn dispatch_exact_roots_eq(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::ExactRoots { family, steps, .. } = outcome else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan eksponen, logaritma, atau irasional yang didukung".into(),
        ));
    };
    let method_title = match family.as_str() {
        "exp" => "Persamaan Eksponen",
        "log" => "Persamaan Logaritma & Cek Domain",
        "radical" => "Persamaan Irasional & Uji Balik",
        _ => "Penyelesaian Persamaan Eksak",
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: method_title.into(),
        summary_latex,
        steps,
    })
}

fn dispatch_trig_periodic(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    match outcome {
        EquationOutcome::Periodic { steps, .. } => Ok(MethodStepsOutput::StepsList {
            method_title: "Persamaan Trigonometri (Periodik)".into(),
            summary_latex,
            steps,
        }),
        EquationOutcome::ExactRoots { family, steps, .. } if family == "trig" => {
            Ok(MethodStepsOutput::StepsList {
                method_title: "Persamaan Trigonometri".into(),
                summary_latex,
                steps,
            })
        }
        _ => Err(MathError::InvalidStepInput(
            "Bukan persamaan trigonometri sudut istimewa".into(),
        )),
    }
}

fn dispatch_porogapit(
    cleaned: &str,
    max_decimals: usize,
    title: &str,
) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Div, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Porogapit memerlukan pembagian dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    let trace = generate_porogapit(&a, &b, max_decimals)?;
    let formatted_quotient = trace.formatted_quotient();
    Ok(MethodStepsOutput::Porogapit {
        method_title: title.into(),
        trace,
        formatted_quotient,
    })
}

fn dispatch_mul_bersusun(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Perkalian bersusun memerlukan dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    Ok(MethodStepsOutput::ColumnMul {
        method_title: "Perkalian Bersusun".into(),
        trace: generate_column_multiplication(&a, &b),
    })
}
