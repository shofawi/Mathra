use std::collections::BTreeMap;

use dashu::base::{Abs, Gcd, UnsignedAbs};
use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{parse_expr, split_top_level_equation};
use crate::steps::{LinearSolution, LinearStep, LinearStepKind};

use super::{AlgebraVisualTrace, BalanceAction, MethodStepsOutput};

pub(super) fn generate_linear_balance_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Linear { trace } = outcome else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan linear".into(),
        ));
    };

    let mut steps = Vec::new();
    for st in &trace.steps {
        let desc = match st.kind {
            LinearStepKind::Initial => "Persamaan awal (kedua ruas setara)".to_string(),
            LinearStepKind::MoveVariableTerm => format!(
                "Kurangkan suku variabel ${}$ yang sama pada kedua ruas",
                trace.variable
            ),
            LinearStepKind::MoveConstantTerm => {
                "Kurangkan konstanta yang sama pada kedua ruas agar tetap setara".to_string()
            }
            LinearStepKind::CombineLikeTerms => {
                if st.description.contains("Tukar ruas") || st.description.contains("ruas kiri") || st.description.contains("ruas kanan") {
                    st.description.clone()
                } else {
                    "Sederhanakan kedua ruas".to_string()
                }
            }
            LinearStepKind::DivideByCoefficient => st.description.clone(),
            LinearStepKind::Conclude => match &trace.solution {
                LinearSolution::Unique(_) => {
                    if st.description.contains("simetri") {
                        st.description.clone()
                    } else {
                        "Nilai variabel akhir eksak".to_string()
                    }
                }
                _ => st.description.clone(),
            },
        };
        steps.push(LinearStep {
            kind: st.kind,
            description: desc,
            left_latex: st.left_latex.clone(),
            right_latex: st.right_latex.clone(),
            sub_steps: st.sub_steps.clone(),
        });
    }

    let conclude_step = steps.len().saturating_sub(1);
    if let Some(visual) = build_linear_balance_visual(cleaned, env, &trace, &steps, &summary_latex, conclude_step) {
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Kesetaraan Kedua Ruas".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Kesetaraan Kedua Ruas".into(),
        summary_latex,
        steps,
    })
}

fn build_linear_balance_visual(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
    trace: &crate::steps::LinearEquationTrace,
    steps: &[LinearStep],
    summary_latex: &str,
    conclude_step: usize,
) -> Option<AlgebraVisualTrace> {
    if !matches!(trace.solution, LinearSolution::Unique(_)) {
        return None;
    }
    let (lhs_s, rhs_s) = split_top_level_equation(cleaned)?;
    let lhs_ast = parse_expr(lhs_s.trim()).ok()?;
    let rhs_ast = parse_expr(rhs_s.trim()).ok()?;
    let mut env0 = env.clone();
    env0.insert(trace.variable.clone(), ExactValue::zero());
    let mut env1 = env.clone();
    env1.insert(trace.variable.clone(), ExactValue::one());
    let (ExactValue::Rational(b), ExactValue::Rational(lhs1)) =
        (lhs_ast.eval(&env0).ok()?, lhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let (ExactValue::Rational(d), ExactValue::Rational(rhs1)) =
        (rhs_ast.eval(&env0).ok()?, rhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let a = lhs1 - &b;
    let c = rhs1 - &d;
    let swapped = a.is_zero() && c > RBig::ZERO;
    let (eff_a, eff_b, eff_c, _eff_d) = if swapped {
        (c.clone(), d.clone(), RBig::ZERO, b.clone())
    } else {
        (a.clone(), b.clone(), c.clone(), d.clone())
    };
    let eff_coeff = &eff_a - &eff_c;
    if eff_coeff.is_zero() {
        return None;
    }

    let init_step = steps.first()?;
    let mut actions = Vec::new();
    for (idx, st) in steps.iter().enumerate() {
        let op_latex = match st.kind {
            LinearStepKind::CombineLikeTerms if idx > 0 && st.description.contains("Sederhanakan ruas") => {
                Some(r"\text{Sederhanakan}".to_string())
            }
            LinearStepKind::CombineLikeTerms if st.description.contains("Tukar ruas") => {
                Some(r"\text{Tukar ruas}".to_string())
            }
            LinearStepKind::Conclude if st.description.contains("Tukar ruas") => {
                Some(r"\text{Tukar ruas}".to_string())
            }
            LinearStepKind::MoveVariableTerm if !eff_c.is_zero() => {
                Some(fmt_signed_var_term(&(-eff_c.clone()), &trace.variable))
            }
            LinearStepKind::MoveConstantTerm if !eff_b.is_zero() => {
                Some(fmt_signed_const(&(-eff_b.clone())))
            }
            LinearStepKind::DivideByCoefficient if eff_coeff != RBig::ONE => {
                Some(format!(r"\div {}", ExactValue::Rational(eff_coeff.clone()).to_latex()))
            }
            _ => None,
        };
        if let Some(op) = op_latex {
            actions.push(BalanceAction {
                step_idx: idx,
                op_latex: op,
                left_after_latex: st.left_latex.clone(),
                right_after_latex: st.right_latex.clone(),
            });
        }
    }

    Some(AlgebraVisualTrace::LinearBalance {
        variable: trace.variable.clone(),
        init_lhs_latex: init_step.left_latex.clone(),
        init_rhs_latex: init_step.right_latex.clone(),
        actions,
        solution_latex: summary_latex.to_string(),
        conclude_step,
    })
}

pub(super) fn generate_quadratic_factor_steps(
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
        roots,
        ..
    } = outcome
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan kuadrat".into(),
        ));
    };

    if roots.is_empty() || !roots.iter().all(|r| matches!(r, ExactValue::Rational(_))) {
        return Err(MathError::InvalidStepInput(
            "Persamaan ini tidak memiliki faktor rasional; gunakan Rumus ABC atau Melengkapkan Kuadrat".into(),
        ));
    }

    let r1 = &roots[0];
    let r2 = if roots.len() > 1 { &roots[1] } else { &roots[0] };
    let fmt_factor = |r: &ExactValue| -> String {
        if r.is_zero() {
            variable.clone()
        } else if r.is_negative() {
            format!(r"\left({variable} + {}\right)", r.abs().to_latex())
        } else {
            format!(r"\left({variable} - {}\right)", r.to_latex())
        }
    };

    let lead = if a == ExactValue::one() {
        String::new()
    } else if a == ExactValue::from_int(-1) {
        "-".to_string()
    } else {
        a.to_latex()
    };

    let standard_lhs = fmt_quad_standard_lhs(&a, &b, &c, &variable);
    let ac = a.checked_mul(&c)?;
    let neg_a = a.checked_neg();
    let p_val = neg_a.checked_mul(r1)?;
    let q_val = neg_a.checked_mul(r2)?;

    let factored = if r1 == r2 {
        format!("{lead}{}^2", fmt_factor(r1))
    } else {
        format!("{lead}{}{}", fmt_factor(r1), fmt_factor(r2))
    };

    let fmt_val_paren = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let fmt_int_lin_term = |coeff: &IBig, v: &str, is_first: bool| -> String {
        if coeff.is_zero() {
            return String::new();
        }
        let neg = *coeff < IBig::ZERO;
        let abs_c = coeff.unsigned_abs();
        let mag = if abs_c.is_one() {
            v.to_string()
        } else {
            format!("{abs_c}{v}")
        };
        if is_first {
            if neg { format!("-{mag}") } else { mag }
        } else if neg {
            format!(" - {mag}")
        } else {
            format!(" + {mag}")
        }
    };
    let fmt_int_const_term = |val: &IBig| -> String {
        if val.is_zero() {
            String::new()
        } else if *val < IBig::ZERO {
            format!(" - {}", val.unsigned_abs())
        } else {
            format!(" + {val}")
        }
    };
    let fmt_int_binom = |m: &IBig, k: &IBig, v: &str| -> String {
        format!(
            r"\left({}{}\right)",
            fmt_int_lin_term(m, v, true),
            fmt_int_const_term(k)
        )
    };

    let mut pq_subs = Vec::new();
    if a != ExactValue::one() {
        pq_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung hasil kali $a \\cdot c$",
            format!(r"a \cdot c = {} \cdot {} = {}", fmt_val_paren(&a), fmt_val_paren(&c), ac.to_latex()),
            format!(r"a \cdot c = {} \cdot {} = {}", fmt_val_paren(&a), fmt_val_paren(&c), ac.to_latex()),
        ));
    }
    pq_subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        "Periksa jumlah $p + q$ cocok dengan $b$",
        format!("{} + {} = {}", p_val.to_latex(), fmt_val_paren(&q_val), b.to_latex()),
        format!("{} + {} = {}", p_val.to_latex(), fmt_val_paren(&q_val), b.to_latex()),
    ));
    pq_subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        "Periksa hasil kali $p \\cdot q$ cocok dengan $ac$",
        format!(r"{} \cdot {} = {}", fmt_val_paren(&p_val), fmt_val_paren(&q_val), ac.to_latex()),
        format!(r"{} \cdot {} = {}", fmt_val_paren(&p_val), fmt_val_paren(&q_val), ac.to_latex()),
    ));

    // When `a != 1` and coefficients are integers, show middle-term splitting & grouping in `Dari mana?`.
    let mut factor_subs = Vec::new();
    if a != ExactValue::one()
        && let (
            ExactValue::Rational(ra),
            ExactValue::Rational(rp),
            ExactValue::Rational(rq),
            ExactValue::Rational(rc),
        ) = (&a, &p_val, &q_val, &c)
        && ra.denominator().is_one()
        && rp.denominator().is_one()
        && rq.denominator().is_one()
        && rc.denominator().is_one()
    {
        let ia = ra.numerator().clone();
        let ip = rp.numerator().clone();
        let iq = rq.numerator().clone();
        let ic = rc.numerator().clone();
        if !ip.is_zero() && !iq.is_zero() {
            let g1 = ia.clone().unsigned_abs().gcd(ip.clone().unsigned_abs());
            let s1 = if ia < IBig::ZERO {
                -IBig::from(g1)
            } else {
                IBig::from(g1)
            };
            let m = &ia / &s1;
            let k = &ip / &s1;
            if !m.is_zero() && (&iq % &m).is_zero() {
                let s2 = &iq / &m;
                let lead_x2 = if ia == IBig::ONE {
                    format!("{variable}^2")
                } else if ia == -IBig::ONE {
                    format!("-{variable}^2")
                } else {
                    format!("{ia}{variable}^2")
                };
                let split_lhs = format!(
                    "{lead_x2}{}{}{}",
                    fmt_int_lin_term(&ip, &variable, false),
                    fmt_int_lin_term(&iq, &variable, false),
                    fmt_int_const_term(&ic),
                );
                let inner_binom = fmt_int_binom(&m, &k, &variable);
                let s1x = fmt_int_lin_term(&s1, &variable, true);
                let s2_signed = if s2 < IBig::ZERO {
                    format!(" - {}", s2.clone().unsigned_abs())
                } else {
                    format!(" + {s2}")
                };
                let grouped_lhs = format!("{s1x}{inner_binom}{s2_signed}{inner_binom}");
                let combined_lhs = format!(
                    "{}{}",
                    fmt_int_binom(&s1, &s2, &variable),
                    inner_binom
                );
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Pecah suku tengah ${}{variable}$ menjadi $p{variable} + q{variable}$", b.to_latex()),
                    split_lhs,
                    "0",
                ));
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Kelompokkan dua pasang suku lalu tarik faktor persekutuannya",
                    grouped_lhs,
                    "0",
                ));
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Gabungkan faktor luar dengan faktor persekutuan yang sama",
                    combined_lhs,
                    "0",
                ));
            }
        }
    }

    let mut root_subs = Vec::new();
    if r1 == r2 {
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            "Selesaikan faktor linear sama dengan nol",
            format!("{} = 0 \\implies {variable} = {}", fmt_factor(r1), r1.to_latex()),
            format!("{} = 0 \\implies {variable} = {}", fmt_factor(r1), r1.to_latex()),
        ));
    } else {
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Faktor pertama menghasilkan ${variable}_1$"),
            format!("{} = 0 \\implies {variable}_1 = {}", fmt_factor(r1), r1.to_latex()),
            format!("{} = 0 \\implies {variable}_1 = {}", fmt_factor(r1), r1.to_latex()),
        ));
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Faktor kedua menghasilkan ${variable}_2$"),
            format!("{} = 0 \\implies {variable}_2 = {}", fmt_factor(r2), r2.to_latex()),
            format!("{} = 0 \\implies {variable}_2 = {}", fmt_factor(r2), r2.to_latex()),
        ));
    }

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Susun ke bentuk standar $a{variable}^2 + b{variable} + c = 0$"),
            left_latex: standard_lhs.clone(),
            right_latex: "0".into(),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Cari pasangan $p, q$ dengan $p + q = {}$ dan $p \\cdot q = {}$",
                b.to_latex(),
                ac.to_latex()
            ),
            format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
            format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
        )
        .with_sub_steps(pq_subs),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Faktorkan ke bentuk perkalian faktor linear",
            factored.clone(),
            "0",
        )
        .with_sub_steps(factor_subs),
        LinearStep::new(
            LinearStepKind::Conclude,
            "Setarakan tiap faktor dengan $0$ untuk memperoleh akar",
            if r1 == r2 {
                variable.clone()
            } else {
                format!("{variable}_1,\\ {variable}_2")
            },
            if r1 == r2 {
                r1.to_latex()
            } else {
                format!("{},\\ {}", r1.to_latex(), r2.to_latex())
            },
        )
        .with_sub_steps(root_subs),
    ];

    let visual = AlgebraVisualTrace::QuadraticFactor {
        variable,
        standard_lhs_latex: standard_lhs,
        a_latex: a.to_latex(),
        b_latex: b.to_latex(),
        c_latex: c.to_latex(),
        ac_latex: ac.to_latex(),
        p_latex: p_val.to_latex(),
        q_latex: q_val.to_latex(),
        factored_lhs_latex: factored,
        root1_latex: r1.to_latex(),
        root2_latex: r2.to_latex(),
        double_root: r1 == r2,
        solution_latex: summary_latex.clone(),
    };

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Metode Pemfaktoran".into(),
        summary_latex,
        visual,
        steps,
    })
}

fn fmt_signed_var_term(coeff: &RBig, var: &str) -> String {
    let neg = *coeff < RBig::ZERO;
    let abs_c = coeff.clone().abs();
    let mag = if abs_c == RBig::ONE {
        var.to_string()
    } else {
        format!("{}{var}", ExactValue::Rational(abs_c).to_latex())
    };
    if neg {
        format!("-{mag}")
    } else {
        format!("+{mag}")
    }
}

fn fmt_signed_const(val: &RBig) -> String {
    let neg = *val < RBig::ZERO;
    let abs_v = ExactValue::Rational(val.clone().abs()).to_latex();
    if neg {
        format!("-{abs_v}")
    } else {
        format!("+{abs_v}")
    }
}

pub(super) fn build_linear_transpose_visual(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
    trace: &crate::steps::LinearEquationTrace,
    summary_latex: &str,
) -> Option<AlgebraVisualTrace> {
    if !matches!(trace.solution, LinearSolution::Unique(_)) {
        return None;
    }
    let (lhs_s, rhs_s) = split_top_level_equation(cleaned)?;
    let lhs_ast = parse_expr(lhs_s.trim()).ok()?;
    let rhs_ast = parse_expr(rhs_s.trim()).ok()?;

    let mut env0 = env.clone();
    env0.insert(trace.variable.clone(), ExactValue::zero());
    let mut env1 = env.clone();
    env1.insert(trace.variable.clone(), ExactValue::one());

    let (ExactValue::Rational(b), ExactValue::Rational(lhs1)) =
        (lhs_ast.eval(&env0).ok()?, lhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let (ExactValue::Rational(d), ExactValue::Rational(rhs1)) =
        (rhs_ast.eval(&env0).ok()?, rhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };

    let a = lhs1 - &b;
    let c = rhs1 - &d;
    let swapped = a.is_zero() && c > RBig::ZERO;
    let (eff_a, eff_b, eff_c, eff_d) = if swapped {
        (c.clone(), d.clone(), RBig::ZERO, b.clone())
    } else {
        (a.clone(), b.clone(), c.clone(), d.clone())
    };
    let coeff = &eff_a - &eff_c;
    if coeff.is_zero() {
        return None;
    }
    let rhs_val = &eff_d - &eff_b;

    let init_step = trace.steps.first()?;
    let move_var_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::MoveVariableTerm);
    let move_const_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::MoveConstantTerm);
    let combine_step = trace
        .steps
        .iter()
        .rposition(|s| s.kind == LinearStepKind::CombineLikeTerms)
        .unwrap_or(0);
    let div_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::DivideByCoefficient);
    let conclude_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::Conclude)
        .unwrap_or_else(|| trace.steps.len().saturating_sub(1));

    let (moved_var_from_latex, moved_var_to_latex) = if !eff_c.is_zero() {
        (
            Some(fmt_signed_var_term(&eff_c, &trace.variable)),
            Some(fmt_signed_var_term(&(-eff_c.clone()), &trace.variable)),
        )
    } else {
        (None, None)
    };
    let (moved_const_from_latex, moved_const_to_latex) = if !eff_b.is_zero() {
        (
            Some(fmt_signed_const(&eff_b)),
            Some(fmt_signed_const(&(-eff_b.clone()))),
        )
    } else {
        (None, None)
    };

    let combined_step = trace.steps.get(combine_step).unwrap_or(init_step);

    Some(AlgebraVisualTrace::LinearTranspose {
        variable: trace.variable.clone(),
        init_lhs_latex: init_step.left_latex.clone(),
        init_rhs_latex: init_step.right_latex.clone(),
        moved_var_from_latex,
        moved_var_to_latex,
        move_var_step,
        moved_const_from_latex,
        moved_const_to_latex,
        move_const_step,
        combined_lhs_latex: combined_step.left_latex.clone(),
        combined_rhs_latex: combined_step.right_latex.clone(),
        combine_step,
        coeff_latex: ExactValue::Rational(coeff.clone()).to_latex(),
        rhs_num_latex: ExactValue::Rational(rhs_val).to_latex(),
        needs_div: div_step.is_some(),
        div_step,
        solution_latex: summary_latex.to_string(),
        conclude_step,
    })
}

fn fmt_quad_standard_lhs(a: &ExactValue, b: &ExactValue, c: &ExactValue, var: &str) -> String {
    let mut out = if *a == ExactValue::one() {
        format!("{var}^2")
    } else if *a == ExactValue::from_int(-1) {
        format!("-{var}^2")
    } else {
        format!("{}{var}^2", a.to_latex())
    };
    if !b.is_zero() {
        let abs_b = b.abs();
        let mag = if abs_b == ExactValue::one() {
            var.to_string()
        } else {
            format!("{}{var}", abs_b.to_latex())
        };
        if b.is_negative() {
            out.push_str(&format!(" - {mag}"));
        } else {
            out.push_str(&format!(" + {mag}"));
        }
    }
    if !c.is_zero() {
        let abs_c = c.abs().to_latex();
        if c.is_negative() {
            out.push_str(&format!(" - {abs_c}"));
        } else {
            out.push_str(&format!(" + {abs_c}"));
        }
    }
    out
}

pub(super) fn generate_quadratic_complete_square_steps(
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
        roots,
        ..
    } = outcome
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan kuadrat".into(),
        ));
    };

    let two = ExactValue::from_int(2);
    let b_over_a = b.checked_div(&a)?;
    let neg_c_over_a = c.checked_neg().checked_div(&a)?;
    let half_p = b_over_a.checked_div(&two)?;
    let half_p_sq = half_p.checked_mul(&half_p)?;
    let rhs_sq = neg_c_over_a.checked_add(&half_p_sq)?;

    let binom = if half_p.is_zero() {
        format!("{variable}^2")
    } else if half_p.is_negative() {
        format!(r"\left({variable} - {}\right)^2", half_p.abs().to_latex())
    } else {
        format!(r"\left({variable} + {}\right)^2", half_p.to_latex())
    };

    let init_lhs_latex = if b_over_a.is_zero() {
        format!("{variable}^2")
    } else {
        let abs_ba = b_over_a.abs();
        let coeff_s = if abs_ba == ExactValue::one() {
            String::new()
        } else {
            abs_ba.to_latex()
        };
        if b_over_a.is_negative() {
            format!("{variable}^2 - {coeff_s}{variable}")
        } else {
            format!("{variable}^2 + {coeff_s}{variable}")
        }
    };

    let fmt_cs_paren = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let mut init_subs = Vec::new();
    if a != ExactValue::one() {
        init_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Bagi koefisien ${variable}$ dan konstanta dengan $a = {}$", a.to_latex()),
            format!(
                r"\frac{{b}}{{a}} = \frac{{{}}}{{{}}} = {},\; -\frac{{c}}{{a}} = \frac{{{}}}{{{}}} = {}",
                b.to_latex(),
                a.to_latex(),
                b_over_a.to_latex(),
                c.checked_neg().to_latex(),
                a.to_latex(),
                neg_c_over_a.to_latex(),
            ),
            format!(
                r"\frac{{b}}{{a}} = \frac{{{}}}{{{}}} = {},\; -\frac{{c}}{{a}} = \frac{{{}}}{{{}}} = {}",
                b.to_latex(),
                a.to_latex(),
                b_over_a.to_latex(),
                c.checked_neg().to_latex(),
                a.to_latex(),
                neg_c_over_a.to_latex(),
            ),
        ));
    }

    let complete_subs = vec![
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Ambil setengah dari koefisien ${variable}$ ($\\frac{{b}}{{2a}}$)"),
            format!(
                r"\frac{{b}}{{2a}} = \frac{{1}}{{2}} \cdot {} = {}",
                fmt_cs_paren(&b_over_a),
                half_p.to_latex()
            ),
            format!(
                r"\frac{{b}}{{2a}} = \frac{{1}}{{2}} \cdot {} = {}",
                fmt_cs_paren(&b_over_a),
                half_p.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kuadratkan hasilnya untuk membentuk kuadrat sempurna",
            format!(
                r"\left(\frac{{b}}{{2a}}\right)^2 = {}^2 = {}",
                fmt_cs_paren(&half_p),
                half_p_sq.to_latex()
            ),
            format!(
                r"\left(\frac{{b}}{{2a}}\right)^2 = {}^2 = {}",
                fmt_cs_paren(&half_p),
                half_p_sq.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Jumlahkan ke ruas kanan secara eksak",
            format!(
                "{} + {} = {}",
                neg_c_over_a.to_latex(),
                half_p_sq.to_latex(),
                rhs_sq.to_latex()
            ),
            format!(
                "{} + {} = {}",
                neg_c_over_a.to_latex(),
                half_p_sq.to_latex(),
                rhs_sq.to_latex()
            ),
        ),
    ];

    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Bagi kedua ruas dengan $a$ dan pindahkan konstanta ke ruas kanan",
            init_lhs_latex.clone(),
            neg_c_over_a.to_latex(),
        )
        .with_sub_steps(init_subs),
        LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!(
                "Tambahkan $\\left(\\frac{{b}}{{2a}}\\right)^2 = {}$ ke kedua ruas",
                half_p_sq.to_latex()
            ),
            binom.clone(),
            rhs_sq.to_latex(),
        )
        .with_sub_steps(complete_subs),
    ];

    let no_real_roots = rhs_sq.is_negative();
    let sqrt_rhs_latex = if no_real_roots {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Ruas kanan negatif sehingga tidak ada akar real".into(),
            left_latex: variable.clone(),
            right_latex: r"\emptyset".into(),
            sub_steps: Vec::new(),
        });
        None
    } else {
        let sqrt_rhs = rhs_sq.checked_sqrt()?;
        let sqrt_tex = sqrt_rhs.to_latex();
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: "Tarik akar kuadrat pada kedua ruas".into(),
            left_latex: if half_p.is_zero() {
                variable.clone()
            } else if half_p.is_negative() {
                format!("{variable} - {}", half_p.abs().to_latex())
            } else {
                format!("{variable} + {}", half_p.to_latex())
            },
            right_latex: format!(r"\pm {sqrt_tex}"),
            sub_steps: Vec::new(),
        });
        let neg_half_p = half_p.checked_neg();
        let mut finish_subs = Vec::new();
        if roots.len() == 2 && !half_p.is_zero() {
            finish_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Pindahkan konstanta ke kanan untuk mencari ${variable}_1$"),
                format!(
                    "{variable}_1 = {} - {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[0].to_latex()
                ),
                format!(
                    "{variable}_1 = {} - {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[0].to_latex()
                ),
            ));
            finish_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Cabang tambah untuk mencari ${variable}_2$"),
                format!(
                    "{variable}_2 = {} + {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[1].to_latex()
                ),
                format!(
                    "{variable}_2 = {} + {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[1].to_latex()
                ),
            ));
        }
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                "Selesaikan untuk memperoleh akar eksak",
                if roots.len() == 1 {
                    variable.clone()
                } else {
                    format!("{variable}_1,\\ {variable}_2")
                },
                roots
                    .iter()
                    .map(ExactValue::to_latex)
                    .collect::<Vec<_>>()
                    .join(r",\ "),
            )
            .with_sub_steps(finish_subs),
        );
        Some(sqrt_tex)
    };

    let conclude_step = steps.len().saturating_sub(1);
    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Melengkapkan Kuadrat Sempurna".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::CompletingSquareArea {
            variable,
            init_lhs_latex,
            neg_c_over_a_latex: neg_c_over_a.to_latex(),
            half_p_latex: half_p.to_latex(),
            half_p_abs_latex: half_p.abs().to_latex(),
            half_p_negative: half_p.is_negative(),
            has_wings: !half_p.is_zero(),
            corner_sq_latex: half_p_sq.to_latex(),
            binom_latex: binom,
            rhs_sq_latex: rhs_sq.to_latex(),
            sqrt_rhs_latex,
            no_real_roots,
            solution_latex: summary_latex,
            conclude_step,
        },
        steps,
    })
}
