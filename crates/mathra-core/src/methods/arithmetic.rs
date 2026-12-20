use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::base::{Gcd, UnsignedAbs};
use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, extract_integer_binary_pair, parse_expr, try_eval_exact_special_call,
};
use crate::steps::{LinearStep, LinearStepKind};

use super::{AlgebraVisualTrace, KabatakuFrame, MethodStepsOutput};

pub(super) fn generate_fraction_gcd_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Div, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan FPB memerlukan pembagian dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    if b.is_zero() {
        return Err(MathError::DivisionByZero);
    }

    let g = a.clone().unsigned_abs().gcd(b.clone().unsigned_abs());
    let g_int = IBig::from(g.clone());
    let reduced = ExactValue::Rational(RBig::from_parts_signed(a.clone(), b.clone()));
    let num_red = &a / &g_int;
    let den_red = &b / &g_int;

    let result_latex = reduced.to_latex();
    let mut gcd_subs = Vec::new();
    if g_int > IBig::ONE {
        let mut x = a.clone().unsigned_abs();
        let mut y = b.clone().unsigned_abs();
        let mut euclid_steps = 0usize;
        while !y.is_zero() && euclid_steps < 4 {
            let q = &x / &y;
            let r = &x % &y;
            let eq = format!(r"{x} = {y} \cdot {q} + {r}");
            gcd_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Cari FPB memakai pembagian berulang (algoritma Euclid)",
                eq.clone(),
                eq,
            ));
            x = y;
            y = r;
            euclid_steps += 1;
        }
        gcd_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Bagi pembilang dengan FPB ${g}$"),
            format!(r"{a} \div {g}"),
            num_red.to_string(),
        ));
        gcd_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Bagi penyebut dengan FPB ${g}$"),
            format!(r"{b} \div {g}"),
            den_red.to_string(),
        ));
    }
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Tulis pembagian sebagai pecahan".into(),
            left_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            right_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Cari $\\operatorname{{FPB}}({a}, {b}) = {g}$, lalu bagi pembilang dan penyebut dengan ${g}$"),
            format!(r"\frac{{{a} \div {g}}}{{{b} \div {g}}}"),
            format!(r"\frac{{{num_red}}}{{{den_red}}}"),
        )
        .with_sub_steps(gcd_subs),
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Bentuk paling sederhana eksak".into(),
            left_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            right_latex: result_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];

    // Equivalent fraction visual bars for clean positive proper fractions (e.g. 12/18 = 2/3).
    let (bar_ratio, orig_bar_parts, red_bar_parts) =
        if a > IBig::ZERO && b > IBig::ZERO && a <= b {
            let af = reduced.to_f64();
            let orig_pair = usize::try_from(&a)
                .ok()
                .zip(usize::try_from(&b).ok())
                .filter(|&(_, den)| den <= 24);
            let red_pair = usize::try_from(&num_red)
                .ok()
                .zip(usize::try_from(&den_red).ok())
                .filter(|&(_, den)| den <= 24);
            (
                (af.is_finite() && af > 0.0 && af <= 1.0).then_some(af),
                orig_pair,
                red_pair,
            )
        } else {
            (None, None, None)
        };

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Sederhanakan Pecahan (FPB)".into(),
        summary_latex: result_latex.clone(),
        visual: AlgebraVisualTrace::FractionGcd {
            orig_num: a.to_string(),
            orig_den: b.to_string(),
            gcd_str: g.to_string(),
            red_num: num_red.to_string(),
            red_den: den_red.to_string(),
            result_latex,
            bar_ratio,
            orig_bar_parts,
            red_bar_parts,
            conclude_step: 2,
        },
        steps,
    })
}

fn decompose_place_values(n: &IBig) -> Vec<IBig> {
    let abs_str = n.clone().unsigned_abs().to_string();
    let sign = if *n < IBig::ZERO { -1i64 } else { 1i64 };
    let mut parts = Vec::new();
    for (idx, ch) in abs_str.chars().enumerate() {
        let d = (ch as u8 - b'0') as i64;
        if d == 0 {
            continue;
        }
        let place = abs_str.len() - 1 - idx;
        parts.push(IBig::from(d * sign) * IBig::from(10u8).pow(place));
    }
    if parts.is_empty() {
        parts.push(IBig::ZERO);
    }
    parts
}

pub(super) fn generate_mul_distributive_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Distributif memerlukan perkalian dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    let total = &a * &b;

    let parts_a = decompose_place_values(&a);
    let parts_b = decompose_place_values(&b);
    let use_2d_area = parts_a.len() <= 4 && parts_b.len() <= 4;

    let expanded_a = parts_a
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(" + ");
    let expanded_b = parts_b
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(" + ");

    let (init_rhs, dist_terms, partial_sums) = if use_2d_area && parts_a.len() > 1 {
        let mut d_terms = Vec::new();
        let mut p_sums = Vec::new();
        for pa in &parts_a {
            for pb in &parts_b {
                d_terms.push(format!(r"\left({pa} \cdot {pb}\right)"));
                p_sums.push((pa * pb).to_string());
            }
        }
        (
            format!(r"\left({expanded_a}\right) \times \left({expanded_b}\right)"),
            d_terms.join(" + "),
            p_sums.join(" + "),
        )
    } else {
        let d_terms = parts_b
            .iter()
            .map(|p| format!(r"\left({a} \cdot {p}\right)"))
            .collect::<Vec<_>>()
            .join(" + ");
        let p_sums = parts_b
            .iter()
            .map(|p| (&a * p).to_string())
            .collect::<Vec<_>>()
            .join(" + ");
        (
            format!(r"{a} \times \left({expanded_b}\right)"),
            d_terms,
            p_sums,
        )
    };

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Uraikan bilangan menurut nilai tempatnya (Model Luas)".into(),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: init_rhs,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung luas tiap kotak parsial dengan sifat distributif".into(),
            left_latex: dist_terms,
            right_latex: partial_sums,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Jumlahkan seluruh luas kotak parsial".into(),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: total.to_string(),
            sub_steps: Vec::new(),
        },
    ];

    if use_2d_area {
        let row_parts: Vec<String> = parts_a.iter().map(ToString::to_string).collect();
        let col_parts: Vec<String> = parts_b.iter().map(ToString::to_string).collect();
        let mut cells = Vec::with_capacity(parts_a.len());
        let mut sum_terms = Vec::with_capacity(parts_a.len() * parts_b.len());
        for pa in &parts_a {
            let mut row = Vec::with_capacity(parts_b.len());
            for pb in &parts_b {
                let prod = (pa * pb).to_string();
                row.push((format!("{pa} × {pb}"), prod.clone()));
                sum_terms.push(prod);
            }
            cells.push(row);
        }
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Distributif Nilai Tempat (Model Luas)".into(),
            summary_latex: total.to_string(),
            visual: AlgebraVisualTrace::AreaModelMul {
                a_str: a.to_string(),
                b_str: b.to_string(),
                row_parts,
                col_parts,
                cells,
                sum_terms,
                total_str: total.to_string(),
                conclude_step: 2,
            },
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Distributif Nilai Tempat".into(),
        summary_latex: total.to_string(),
        steps,
    })
}

/// Expands a standalone integer power `b^n` (for `2 <= n <= 32`, `|b| >= 2`, and result `<= 50`
/// digits) into a flat exponentiation-by-squaring sequence so students see how large powers are
/// built without step explosion.
fn try_generate_int_power_steps(
    orig: &Expr,
    final_val: &ExactValue,
) -> Option<MethodStepsOutput> {
    let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = orig
    else {
        return None;
    };

    let base_int: IBig = match left.as_ref() {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => r.numerator().clone(),
        Expr::Unary {
            op: crate::UnaryOp::Neg,
            expr: inner,
        } => match inner.as_ref() {
            Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
                -r.numerator().clone()
            }
            _ => return None,
        },
        _ => return None,
    };
    if base_int.clone().unsigned_abs() <= dashu::integer::UBig::ONE {
        return None;
    }

    let exp_u32: u32 = match right.as_ref() {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
            u32::try_from(r.numerator().clone()).ok()?
        }
        _ => return None,
    };
    if !(2..=32).contains(&exp_u32) {
        return None;
    }

    let ExactValue::Rational(final_r) = final_val else {
        return None;
    };
    if !final_r.denominator().is_one() {
        return None;
    }
    if final_r.numerator().unsigned_abs().to_string().len() > 50 {
        return None;
    }

    let initial_expr_latex = orig.to_latex();
    let final_latex = final_val.to_latex();
    let fmt_int_grouped = |v: &IBig| -> String {
        let neg = *v < IBig::ZERO;
        let digits = v.clone().unsigned_abs().to_string();
        if digits.len() < 5 {
            return v.to_string();
        }
        let mut grouped = String::with_capacity(digits.len() + (digits.len() / 3) * 2);
        let rem = digits.len() % 3;
        for (idx, ch) in digits.chars().enumerate() {
            if idx > 0 && (idx == rem || (idx > rem && (idx - rem) % 3 == 0)) {
                grouped.push_str(r"\,");
            }
            grouped.push(ch);
        }
        if neg {
            format!("-{grouped}")
        } else {
            grouped
        }
    };
    let final_grouped = fmt_int_grouped(final_r.numerator());
    let base_is_neg = base_int < IBig::ZERO;
    let base_pow_tex = if base_is_neg {
        format!(r"\left({base_int}\right)")
    } else {
        base_int.to_string()
    };
    let fmt_int_mul = |v: &IBig| -> String {
        let s = fmt_int_grouped(v);
        if *v < IBig::ZERO {
            format!(r"\left({s}\right)")
        } else {
            s
        }
    };
    let fmt_pow = |p: u32| -> String {
        if p == 1 {
            base_pow_tex.clone()
        } else {
            format!("{base_pow_tex}^{{{p}}}")
        }
    };

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        "Ekspresi awal",
        initial_expr_latex.clone(),
        initial_expr_latex.clone(),
    )];
    let mut concluded_in_last = false;

    if exp_u32 == 2 {
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kalikan basis dengan dirinya sendiri",
            format!(r"{base_pow_tex} \cdot {base_pow_tex}"),
            final_grouped.clone(),
        ));
    } else if exp_u32 == 3 {
        let sq = &base_int * &base_int;
        let sq_s = fmt_int_grouped(&sq);
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Hitung kuadrat terlebih dahulu (${base_pow_tex}^{{2}}$)"),
            format!("{base_pow_tex}^{{2}}"),
            sq_s.clone(),
        ));
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Kalikan hasil kuadrat dengan ${base_pow_tex}$"),
            format!(r"{sq_s} \cdot {base_pow_tex}"),
            final_grouped.clone(),
        ));
    } else {
        let mut doublings: Vec<(u32, IBig)> = vec![(1, base_int.clone())];
        let mut p = 1u32;
        let mut cur_val = base_int.clone();
        while p * 2 <= exp_u32 {
            let prev_p = p;
            let prev_val = cur_val.clone();
            p *= 2;
            cur_val = &prev_val * &prev_val;
            let prev_mul = fmt_int_mul(&prev_val);
            let cur_grouped = fmt_int_grouped(&cur_val);
            let is_exact_target = p == exp_u32;
            let desc = if p == 2 {
                format!(
                    "Hitung kuadrat dasar: ${base_pow_tex}^{{2}} = {base_pow_tex} \\cdot {base_pow_tex}$"
                )
            } else {
                format!(
                    "Kuadratkan hasil sebelumnya: $({base_pow_tex}^{{{prev_p}}})^{{2}} = {prev_mul} \\cdot {prev_mul}$"
                )
            };
            steps.push(LinearStep::new(
                if is_exact_target {
                    concluded_in_last = true;
                    LinearStepKind::Conclude
                } else {
                    LinearStepKind::CombineLikeTerms
                },
                desc,
                format!("{base_pow_tex}^{{{p}}}"),
                cur_grouped,
            ));
            doublings.push((p, cur_val.clone()));
        }

        let active_bits: Vec<(u32, IBig)> = doublings
            .into_iter()
            .rev()
            .filter(|(bit_p, _)| (exp_u32 & bit_p) != 0)
            .collect();

        if active_bits.len() >= 2 {
            let mut acc_exp = active_bits[0].0;
            let mut acc_val = active_bits[0].1.clone();
            for &(bit_p, ref bit_val) in &active_bits[1..] {
                let next_exp = acc_exp + bit_p;
                let next_val = &acc_val * bit_val;
                let next_grouped = fmt_int_grouped(&next_val);
                let left_pow = fmt_pow(acc_exp);
                let right_pow = fmt_pow(bit_p);
                if next_exp == exp_u32 && active_bits.len() == 2 {
                    concluded_in_last = true;
                    steps.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        format!(
                            "Gabungkan pangkat ${exp_u32} = {acc_exp} + {bit_p}$ untuk memperoleh hasil akhir"
                        ),
                        format!("{base_pow_tex}^{{{exp_u32}}}"),
                        format!(r"{left_pow} \cdot {right_pow} = {next_grouped}"),
                    ));
                } else {
                    steps.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Gabungkan ${left_pow}$ dan ${right_pow}$ (${acc_exp} + {bit_p} = {next_exp}$)"
                        ),
                        format!(r"{left_pow} \cdot {right_pow}"),
                        format!(
                            r"{} \cdot {} = {next_grouped}",
                            fmt_int_mul(&acc_val),
                            fmt_int_mul(bit_val)
                        ),
                    ));
                }
                acc_exp = next_exp;
                acc_val = next_val;
            }
        }
    }

    if !concluded_in_last {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Hasil akhir eksak",
            initial_expr_latex,
            final_grouped,
        ));
    }

    Some(MethodStepsOutput::StepsList {
        method_title: if exp_u32 >= 4 {
            "Evaluasi Pangkat (Pengelompokan Kuadrat)".into()
        } else {
            "Evaluasi Pangkat Bulat".into()
        },
        summary_latex: final_latex,
        steps,
    })
}

/// Evaluates a compound expression one highest-priority KABATAKU step at a time:
/// deeper parentheses -> powers/functions -> multiplication/division -> addition/subtraction
/// (ties broken left-to-right), returning an animated `AlgebraVisualTrace::Kabataku`.
pub(super) fn generate_kabataku_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let orig = parse_expr(cleaned)?;
    let initial_expr_latex = orig.to_latex();
    let mut cur = orig.clone();
    let final_val = cur.eval(env)?;

    if let Some(pow_out) = try_generate_int_power_steps(&orig, &final_val) {
        return Ok(pow_out);
    }

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Ekspresi awal".into(),
        left_latex: initial_expr_latex.clone(),
        right_latex: initial_expr_latex.clone(),
        sub_steps: Vec::new(),
    }];
    let mut frames = Vec::new();

    for _ in 0..24 {
        let mut cands = Vec::new();
        collect_kabataku_candidates(&cur, env, "", 0, false, 0, &mut cands)?;
        let Some(best) = cands.into_iter().reduce(|acc, item| {
            if item.score > acc.score {
                item
            } else {
                acc
            }
        }) else {
            break;
        };

        let prev_latex = cur.to_latex();
        let highlighted_expr_latex = cur.to_latex_highlighting_path(&best.path);
        let next_expr = replace_expr_at_path(&cur, &best.path, best.replacement);
        let next_latex = next_expr.to_latex();

        if prev_latex != next_latex {
            let step_idx = steps.len();
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: best.desc,
                left_latex: prev_latex,
                right_latex: next_latex.clone(),
                sub_steps: best.sub_steps,
            });
            frames.push(KabatakuFrame {
                step_idx,
                priority: best.priority,
                op_label: best.op_label,
                highlighted_expr_latex,
                focus_before_latex: best.focus_before_latex,
                focus_after_latex: best.focus_after_latex,
                after_expr_latex: next_latex,
            });
        }
        cur = next_expr;
    }

    let final_latex = final_val.to_latex();
    let is_exact = final_val.is_exact();
    let already_concluded = steps.last().is_some_and(|last| {
        last.kind != LinearStepKind::Initial
            && last.left_latex == initial_expr_latex
            && last.right_latex == final_latex
    });
    let conclude_step = if already_concluded {
        steps.len().saturating_sub(1)
    } else {
        let idx = steps.len();
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: if is_exact {
                "Hasil akhir eksak".into()
            } else {
                "Hasil pendekatan (desimal)".into()
            },
            left_latex: initial_expr_latex.clone(),
            right_latex: final_latex.clone(),
            sub_steps: Vec::new(),
        });
        idx
    };

    if frames.is_empty() {
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Urutan Operasi (KABATAKU)".into(),
            summary_latex: final_latex,
            steps,
        });
    }

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Urutan Operasi (KABATAKU)".into(),
        summary_latex: final_latex.clone(),
        visual: AlgebraVisualTrace::Kabataku {
            initial_expr_latex,
            frames,
            final_latex,
            conclude_step,
            is_exact,
        },
        steps,
    })
}

struct KabatakuCandidate {
    path: String,
    score: usize,
    priority: String,
    op_label: String,
    desc: String,
    focus_before_latex: String,
    focus_after_latex: String,
    replacement: Expr,
    sub_steps: Vec<LinearStep>,
}

fn fmt_raw_frac_latex(num: &IBig, den: &dashu::integer::UBig) -> String {
    if den.is_one() {
        return num.to_string();
    }
    if *num < IBig::ZERO {
        format!(r"-\frac{{{}}}{{{den}}}", num.unsigned_abs())
    } else {
        format!(r"\frac{{{num}}}{{{den}}}")
    }
}

fn fmt_signed_frac_paren(r: &RBig) -> String {
    let tex = ExactValue::Rational(r.clone()).to_latex();
    if *r < RBig::ZERO {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

/// Builds 1-level flat `Dari mana?` sub-steps when a KABATAKU binary step simplifies an integer
/// fraction (`18/24 -> 3/4`) or performs `+`, `-`, `*`, `/` where at least one operand is a
/// non-integer rational fraction. Returns `(is_single_frac_simplify, sub_steps)`.
fn build_kabataku_fraction_sub_steps(
    op: BinaryOp,
    lv: &ExactValue,
    rv: &ExactValue,
    result: &ExactValue,
) -> (bool, Vec<LinearStep>) {
    let (ExactValue::Rational(r1), ExactValue::Rational(r2), ExactValue::Rational(res_r)) =
        (lv, rv, result)
    else {
        return (false, Vec::new());
    };

    // Guard digit sizes so giant rationals never bloat `Dari mana?`.
    let small_enough = |r: &RBig| -> bool {
        r.numerator().unsigned_abs().to_string().len() <= 12
            && r.denominator().to_string().len() <= 12
    };
    if !small_enough(r1) || !small_enough(r2) || !small_enough(res_r) {
        return (false, Vec::new());
    }

    let d1 = r1.denominator();
    let d2 = r2.denominator();
    let res_tex = result.to_latex();

    // Case 1: Single fraction simplification (e.g. `18 / 24 -> 3/4`).
    if matches!(op, BinaryOp::Div)
        && d1.is_one()
        && d2.is_one()
        && !res_r.denominator().is_one()
    {
        let n_abs = r1.numerator().unsigned_abs();
        let d_abs = r2.numerator().unsigned_abs();
        let g = n_abs.clone().gcd(&d_abs);
        if g > dashu::integer::UBig::ONE {
            let neg = (*r1.numerator() < IBig::ZERO) ^ (*r2.numerator() < IBig::ZERO);
            let sign_prefix = if neg { "-" } else { "" };
            let subs = vec![
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Cari pembagi terbesar (FPB) pembilang dan penyebut",
                    format!(r"\operatorname{{FPB}}({n_abs}, {d_abs}) = {g}"),
                    format!(r"\operatorname{{FPB}}({n_abs}, {d_abs}) = {g}"),
                ),
                LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Bagi pembilang dan penyebut dengan ${g}$"),
                    format!(r"{sign_prefix}\frac{{{n_abs} \div {g}}}{{{d_abs} \div {g}}} = {res_tex}"),
                    format!(r"{sign_prefix}\frac{{{n_abs} \div {g}}}{{{d_abs} \div {g}}} = {res_tex}"),
                ),
            ];
            return (true, subs);
        }
        return (false, Vec::new());
    }

    // Plain integer arithmetic stays flat without `sub_steps`.
    if d1.is_one() && d2.is_one() {
        return (false, Vec::new());
    }

    let n1 = r1.numerator();
    let n2 = r2.numerator();
    let f1_tex = lv.to_latex();
    let f2_tex = rv.to_latex();

    match op {
        BinaryOp::Add | BinaryOp::Sub => {
            let g_d = d1.clone().gcd(d2);
            let lcm = (d1 / &g_d) * d2;
            let m1 = &lcm / d1;
            let m2 = &lcm / d2;
            let sn1 = n1 * IBig::from(m1.clone());
            let sn2 = n2 * IBig::from(m2.clone());
            let raw_num = if matches!(op, BinaryOp::Add) {
                &sn1 + &sn2
            } else {
                &sn1 - &sn2
            };

            let mut subs = Vec::with_capacity(4);
            if d1 != d2 {
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Samakan penyebut memakai KPK",
                    format!(r"\operatorname{{KPK}}({d1}, {d2}) = {lcm}"),
                    format!(r"\operatorname{{KPK}}({d1}, {d2}) = {lcm}"),
                ));
                let mut conv_parts = Vec::new();
                if !m1.is_one() {
                    conv_parts.push(format!("{f1_tex} = {}", fmt_raw_frac_latex(&sn1, &lcm)));
                }
                if !m2.is_one() {
                    conv_parts.push(format!("{f2_tex} = {}", fmt_raw_frac_latex(&sn2, &lcm)));
                }
                if !conv_parts.is_empty() {
                    let conv_tex = conv_parts.join(r",\; ");
                    subs.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Ubah pecahan ke penyebut ${lcm}$"),
                        conv_tex.clone(),
                        conv_tex,
                    ));
                }
            }

            let op_sym = if matches!(op, BinaryOp::Add) { "+" } else { "-" };
            let op_verb = if matches!(op, BinaryOp::Add) {
                "Jumlahkan"
            } else {
                "Kurangkan"
            };
            let s1_tex = fmt_raw_frac_latex(&sn1, &lcm);
            let s2_tex = if sn2 < IBig::ZERO {
                format!(r"\left({}\right)", fmt_raw_frac_latex(&sn2, &lcm))
            } else {
                fmt_raw_frac_latex(&sn2, &lcm)
            };
            let raw_tex = fmt_raw_frac_latex(&raw_num, &lcm);
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("{op_verb} pembilang pada penyebut ${lcm}$"),
                format!("{s1_tex} {op_sym} {s2_tex} = {raw_tex}"),
                format!("{s1_tex} {op_sym} {s2_tex} = {raw_tex}"),
            ));

            if !raw_num.is_zero() {
                let raw_is_neg = raw_num < IBig::ZERO;
                let raw_abs = raw_num.unsigned_abs();
                let g_red = raw_abs.clone().gcd(&lcm);
                if g_red > dashu::integer::UBig::ONE {
                    let sign_prefix = if raw_is_neg { "-" } else { "" };
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Sederhanakan dengan $\\operatorname{{FPB}}({raw_abs}, {lcm}) = {g_red}$"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{lcm} \div {g_red}}} = {res_tex}"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{lcm} \div {g_red}}} = {res_tex}"),
                    ));
                }
            } else if !lcm.is_one() {
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Pembilang bernilai $0$, sehingga hasilnya $0$",
                    format!(r"\frac{{0}}{{{lcm}}} = 0"),
                    format!(r"\frac{{0}}{{{lcm}}} = 0"),
                ));
            }
            (false, subs)
        }
        BinaryOp::Mul | BinaryOp::Div => {
            let mut subs = Vec::with_capacity(3);
            let (eff_n2, eff_d2) = if matches!(op, BinaryOp::Div) {
                if n2.is_zero() {
                    return (false, Vec::new());
                }
                let recip_num = if *n2 < IBig::ZERO {
                    -IBig::from(d2.clone())
                } else {
                    IBig::from(d2.clone())
                };
                let recip_den = n2.unsigned_abs();
                let recip_r = RBig::from_parts(recip_num.clone(), recip_den.clone());
                let recip_tex = fmt_signed_frac_paren(&recip_r);
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Balik pecahan pembagi lalu ubah pembagian menjadi perkalian",
                    format!(r"{f1_tex} \div {} = {f1_tex} \cdot {recip_tex}", fmt_signed_frac_paren(r2)),
                    format!(r"{f1_tex} \div {} = {f1_tex} \cdot {recip_tex}", fmt_signed_frac_paren(r2)),
                ));
                (recip_num, recip_den)
            } else {
                (n2.clone(), d2.clone())
            };

            let raw_num = n1 * &eff_n2;
            let raw_den = d1 * &eff_d2;
            let n2_mul = if eff_n2 < IBig::ZERO {
                format!(r"\left({eff_n2}\right)")
            } else {
                eff_n2.to_string()
            };
            let raw_tex = fmt_raw_frac_latex(&raw_num, &raw_den);
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan pembilang dengan pembilang dan penyebut dengan penyebut",
                format!(r"\frac{{{n1} \cdot {n2_mul}}}{{{d1} \cdot {eff_d2}}} = {raw_tex}"),
                format!(r"\frac{{{n1} \cdot {n2_mul}}}{{{d1} \cdot {eff_d2}}} = {raw_tex}"),
            ));

            if !raw_num.is_zero() {
                let raw_is_neg = raw_num < IBig::ZERO;
                let raw_abs = raw_num.unsigned_abs();
                let g_red = raw_abs.clone().gcd(&raw_den);
                if g_red > dashu::integer::UBig::ONE {
                    let sign_prefix = if raw_is_neg { "-" } else { "" };
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Sederhanakan dengan $\\operatorname{{FPB}}({raw_abs}, {raw_den}) = {g_red}$"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{raw_den} \div {g_red}}} = {res_tex}"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{raw_den} \div {g_red}}} = {res_tex}"),
                    ));
                }
            }
            (false, subs)
        }
        BinaryOp::Pow => (false, Vec::new()),
    }
}

/// Returns `true` if `e` is already an atomic literal, signed literal (e.g. `-3`), or
/// already-irreducible exact fraction (e.g. `2/3` whose evaluated LaTeX equals `\frac{2}{3}`).
fn is_reduced_atom(e: &Expr, env: &BTreeMap<String, ExactValue>) -> bool {
    match e {
        Expr::Literal(_) => true,
        Expr::Unary { expr: inner, .. } if matches!(inner.as_ref(), Expr::Literal(_)) => {
            e.eval(env)
                .map(|v| v.to_latex() == e.to_latex())
                .unwrap_or(false)
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } if is_reduced_atom(left, env) && is_reduced_atom(right, env) => e
            .eval(env)
            .map(|v| v.to_latex() == e.to_latex())
            .unwrap_or(false),
        _ => false,
    }
}

fn collect_kabataku_candidates(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
    path: &str,
    parent_prec: u8,
    is_right_child: bool,
    paren_depth: usize,
    out: &mut Vec<KabatakuCandidate>,
) -> Result<(), MathError> {
    match expr {
        Expr::Literal(_) | Expr::Matrix(_) | Expr::Series { .. } => Ok(()),
        Expr::Var(name) => {
            let v = expr.eval(env)?;
            let after = v.to_latex();
            out.push(KabatakuCandidate {
                path: path.to_string(),
                score: paren_depth * 10 + 4,
                priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                op_label: format!("Substitusi {name}"),
                desc: format!("Substitusi nilai variabel ${name} = {}$", v.to_latex()),
                focus_before_latex: expr.to_latex(),
                focus_after_latex: after,
                replacement: Expr::Literal(v),
                sub_steps: Vec::new(),
            });
            Ok(())
        }
        Expr::Unary { expr: inner, .. } => {
            if is_reduced_atom(inner, env) {
                let v = expr.eval(env)?;
                let after = v.to_latex();
                if after != expr.to_latex() {
                    out.push(KabatakuCandidate {
                        path: path.to_string(),
                        score: paren_depth * 10 + 3,
                        priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                        op_label: "Tanda bilangan".into(),
                        desc: "Sederhanakan tanda bilangan".into(),
                        focus_before_latex: expr.to_latex(),
                        focus_after_latex: after,
                        replacement: Expr::Literal(v),
                        sub_steps: Vec::new(),
                    });
                }
                Ok(())
            } else {
                collect_kabataku_candidates(
                    inner,
                    env,
                    &format!("{path}U"),
                    3,
                    true,
                    paren_depth,
                    out,
                )
            }
        }
        Expr::Call { name, args } => {
            if args.len() == 1
                && let Ok(Some(exact_val)) = try_eval_exact_special_call(name, &args[0], env)
            {
                let after = exact_val.to_latex();
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: paren_depth * 10 + 3,
                    priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                    op_label: format!("Fungsi {name}"),
                    desc: format!(
                        "Nilai eksak ${} = {}$",
                        expr.to_latex(),
                        exact_val.to_latex()
                    ),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(exact_val),
                    sub_steps: Vec::new(),
                });
                return Ok(());
            }
            let all_atomic = args.iter().all(|a| is_reduced_atom(a, env));
            if all_atomic {
                let v = expr.eval(env)?;
                let after = v.to_latex();
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: paren_depth * 10 + 3,
                    priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                    op_label: format!("Fungsi {name}"),
                    desc: format!("Hitung fungsi ${}$", expr.to_latex()),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
                    sub_steps: Vec::new(),
                });
                Ok(())
            } else {
                for (i, arg) in args.iter().enumerate() {
                    if !is_reduced_atom(arg, env) {
                        collect_kabataku_candidates(
                            arg,
                            env,
                            &format!("{path}A{i}"),
                            0,
                            false,
                            paren_depth + 1,
                            out,
                        )?;
                    }
                }
                Ok(())
            }
        }
        Expr::Binary { op, left, right } => {
            let my_prec: u8 = match op {
                BinaryOp::Add | BinaryOp::Sub => 1,
                BinaryOp::Mul | BinaryOp::Div => 2,
                BinaryOp::Pow => 3,
            };
            let has_parens = match op {
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    parent_prec == 4
                        || my_prec < parent_prec
                        || (my_prec == parent_prec
                            && is_right_child
                            && matches!(op, BinaryOp::Add | BinaryOp::Sub))
                }
                BinaryOp::Div | BinaryOp::Pow => parent_prec == 4,
            };
            let eff_depth = paren_depth + usize::from(has_parens);

            if is_reduced_atom(left, env) && is_reduced_atom(right, env) {
                let lv = left.eval(env)?;
                let rv = right.eval(env)?;
                let v = expr.eval(env)?;
                let after = v.to_latex();
                if matches!(op, BinaryOp::Div) && after == expr.to_latex() {
                    return Ok(());
                }
                let (is_single_frac_simplify, frac_subs) =
                    build_kabataku_fraction_sub_steps(*op, &lv, &rv, &v);
                let (op_word, op_title, base_prio) = if is_single_frac_simplify {
                    ("pecahan", "Sederhanakan pecahan", "mul_div")
                } else {
                    match op {
                        BinaryOp::Pow => ("pangkat", "Pangkat", "pow"),
                        BinaryOp::Mul => ("perkalian", "Perkalian", "mul_div"),
                        BinaryOp::Div => ("pembagian", "Pembagian", "mul_div"),
                        BinaryOp::Add => ("penjumlahan", "Penjumlahan", "add_sub"),
                        BinaryOp::Sub => ("pengurangan", "Pengurangan", "add_sub"),
                    }
                };
                let priority = if eff_depth > 0 { "paren" } else { base_prio };
                let op_label = if eff_depth > 0 {
                    format!("Dalam kurung · {op_title}")
                } else {
                    op_title.to_string()
                };
                let expr_tex = expr.to_latex();
                let desc = if is_single_frac_simplify {
                    format!("Sederhanakan pecahan: ${expr_tex} = {after}$")
                } else if after.len() > 20 {
                    format!("Evaluasi nilai eksak ${expr_tex}$")
                } else {
                    format!("Hitung {op_word}: ${expr_tex} = {after}$")
                };
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: eff_depth * 10 + my_prec as usize,
                    priority: priority.into(),
                    op_label,
                    desc,
                    focus_before_latex: expr_tex,
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
                    sub_steps: frac_subs,
                });
                return Ok(());
            }

            let lp = format!("{path}L");
            let rp = format!("{path}R");
            match op {
                BinaryOp::Div => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, 0, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, 0, false, eff_depth, out)?;
                    }
                }
                BinaryOp::Pow => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, 4, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, 0, false, eff_depth + 1, out)?;
                    }
                }
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, my_prec, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, my_prec, true, eff_depth, out)?;
                    }
                }
            }
            Ok(())
        }
    }
}

fn replace_expr_at_path(expr: &Expr, path: &str, replacement: Expr) -> Expr {
    if path.is_empty() {
        return replacement;
    }
    match expr {
        Expr::Unary { op, expr: inner } if path.starts_with('U') => Expr::Unary {
            op: *op,
            expr: Box::new(replace_expr_at_path(inner, &path[1..], replacement)),
        },
        Expr::Binary { op, left, right } if path.starts_with('L') => Expr::Binary {
            op: *op,
            left: Box::new(replace_expr_at_path(left, &path[1..], replacement)),
            right: right.clone(),
        },
        Expr::Binary { op, left, right } if path.starts_with('R') => Expr::Binary {
            op: *op,
            left: left.clone(),
            right: Box::new(replace_expr_at_path(right, &path[1..], replacement)),
        },
        Expr::Call { name, args } if path.starts_with('A') => {
            let rest = &path[1..];
            let digit_len = rest.bytes().take_while(u8::is_ascii_digit).count();
            if let Ok(idx) = rest[..digit_len].parse::<usize>()
                && idx < args.len()
            {
                let mut next_args = args.clone();
                next_args[idx] = replace_expr_at_path(&args[idx], &rest[digit_len..], replacement);
                return Expr::Call {
                    name: name.clone(),
                    args: next_args,
                };
            }
            expr.clone()
        }
        _ => expr.clone(),
    }
}
