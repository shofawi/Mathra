use std::collections::BTreeMap;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations, with_angle_unit,
};
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::diff::{
    differentiate_expr, format_clean_f64, format_diff_term_latex, format_unevaluated_diff,
    substitute_expr, substitute_unevaluated,
};
use super::integral_substeps::{
    build_direct_antideriv_substeps, build_ftc_eval_substeps, build_gk15_substeps,
};
use super::integrate_symbolic::{AntiderivPlan, antiderivative_expr, antiderivative_with_plan};
use super::limit::eval_limit_with_steps;
use super::partial::{eval_gradient, eval_partial_derivative};
use super::query::{format_integrand_latex, parse_calculus_query};
use super::simplify::{is_neg_one_lit, is_one_lit, simplify_expr, strip_positive_ln_abs};
use super::visual::build_definite_riemann_visual;
use super::{CalculusQuery, CalculusResult, IntegralVisualTrace};

/// Maximum recursion depth for adaptive Gauss-Kronrod quadrature.
const MAX_GK_DEPTH: usize = 14;

/// 15-point Gauss-Kronrod nodes on [0, 1] (symmetric around 0).
const GK15_NODES: [f64; 8] = [
    0.000000000000000000000000000000000e+00,
    0.207784955007898467600689403773245e+00,
    0.405845151377397166906606412076961e+00,
    0.586087235467691130294144838258730e+00,
    0.741531185599394439863864773280788e+00,
    0.864864423359769072789712788640926e+00,
    0.949107912342758524526189684047851e+00,
    0.991455371120812639206854697526329e+00,
];

/// 15-point Kronrod weights corresponding to `GK15_NODES`.
const GK15_WEIGHTS: [f64; 8] = [
    0.209482141084727828012999174891714e+00,
    0.204432940075298892414161999234649e+00,
    0.190350578064785409913256402421014e+00,
    0.169004726639267902826583426598550e+00,
    0.140653259715525918745189590510238e+00,
    0.104790010322250183839876322541518e+00,
    0.063092092629978553290700663189204e+00,
    0.022935322010529224963732008058970e+00,
];

/// Embedded 7-point Gauss weights for indices 0, 2, 4, 6.
const G7_WEIGHTS: [f64; 4] = [
    0.417959183673469387755102040816327e+00,
    0.381830050505118944950369775488975e+00,
    0.279705391489276667901467771423780e+00,
    0.129484966168869693270611432679082e+00,
];

/// Adaptive 15-point Gauss-Kronrod quadrature on `[a, b]` accurate to ~1e-12.
pub fn integrate_gauss_kronrod_f64(
    expr: &Expr,
    var: &str,
    a: f64,
    b: f64,
    env: &BTreeMap<String, f64>,
) -> Result<f64, MathError> {
    if !a.is_finite() || !b.is_finite() {
        return Err(MathError::InvalidNumber(
            "Batas integral harus berupa bilangan hingga".into(),
        ));
    }
    if (b - a).abs() < 1e-15 {
        return Ok(0.0);
    }
    let sign = if b < a { -1.0 } else { 1.0 };
    let (lo, hi) = if b < a { (b, a) } else { (a, b) };
    let val = gk15_adaptive(expr, var, lo, hi, env, 1e-11, MAX_GK_DEPTH)?;
    if !val.is_finite() {
        return Err(MathError::InvalidStepInput(
            "Integral divergen atau tidak terdefinisi pada selang batas".into(),
        ));
    }
    Ok(sign * val)
}

pub(super) fn gk15_panel(expr: &Expr, var: &str, a: f64, b: f64, env: &BTreeMap<String, f64>) -> (f64, f64) {
    let mid = 0.5 * (a + b);
    let half = 0.5 * (b - a);
    let f_mid = expr.eval_f64(var, mid, env);
    let mut kronrod = GK15_WEIGHTS[0] * f_mid;
    let mut gauss = G7_WEIGHTS[0] * f_mid;

    for i in 1..8 {
        let dx = half * GK15_NODES[i];
        let f_sum = expr.eval_f64(var, mid - dx, env) + expr.eval_f64(var, mid + dx, env);
        kronrod += GK15_WEIGHTS[i] * f_sum;
        if i % 2 == 0 {
            gauss += G7_WEIGHTS[i / 2] * f_sum;
        }
    }
    let k_val = kronrod * half;
    let g_val = gauss * half;
    (k_val, (k_val - g_val).abs())
}

fn gk15_adaptive(
    expr: &Expr,
    var: &str,
    a: f64,
    b: f64,
    env: &BTreeMap<String, f64>,
    tol: f64,
    depth: usize,
) -> Result<f64, MathError> {
    let (val, err) = gk15_panel(expr, var, a, b, env);
    if !val.is_finite() {
        if depth == 0 {
            return Err(MathError::InvalidStepInput(
                "Fungsi memiliki singularitas pada batas integral".into(),
            ));
        }
        let mid = 0.5 * (a + b);
        return Ok(
            gk15_adaptive(expr, var, a, mid, env, tol * 0.5, depth - 1)?
                + gk15_adaptive(expr, var, mid, b, env, tol * 0.5, depth - 1)?,
        );
    }
    if err <= tol.max(1e-13 * val.abs()) {
        return Ok(val);
    }
    if depth == 0 {
        if err > 1e-2 * (1.0 + val.abs()) || val.abs() > 1e9 {
            return Err(MathError::InvalidStepInput(
                "Integral tak wajar atau divergen pada selang batas".into(),
            ));
        }
        return Ok(val);
    }
    let mid = 0.5 * (a + b);
    Ok(
        gk15_adaptive(expr, var, a, mid, env, tol * 0.5, depth - 1)?
            + gk15_adaptive(expr, var, mid, b, env, tol * 0.5, depth - 1)?,
    )
}

// =============================================================================
// 4. HIGH-LEVEL EVALUATION & STEP-BY-STEP GENERATORS
// =============================================================================

/// Evaluates any [`CalculusQuery`] card directly (for status badge & Answer Card).
pub fn eval_calculus_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<CalculusResult, MathError> {
    with_angle_unit(AngleUnit::Rad, || eval_calculus_str_rad(input, env))
}

fn eval_calculus_str_rad(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<CalculusResult, MathError> {
    let Some(query) = parse_calculus_query(input) else {
        return Err(MathError::InvalidStepInput(
            "Notasi kalkulus tidak dikenali".into(),
        ));
    };

    match query {
        CalculusQuery::Derivative { var, body, order } => {
            let mut ast = parse_expr(&body)?;
            for _ in 0..order {
                ast = differentiate_expr(&ast, &var)?;
            }
            Ok(CalculusResult {
                is_exact: true,
                display: ast.to_plain_string(),
                latex: ast.to_latex(),
                plain_expr: ast.to_plain_string(),
            })
        }
        CalculusQuery::IndefiniteIntegral { var, body } => {
            let ast = parse_expr(&body)?;
            let Some(anti) = antiderivative_expr(&ast, &var) else {
                return Err(MathError::InvalidStepInput(
                    "Bentuk integral tak tentu ini belum punya antiturunan elementer sederhana"
                        .into(),
                ));
            };
            Ok(CalculusResult {
                is_exact: true,
                display: format!("{} + C", anti.to_plain_string()),
                latex: format!("{} + C", anti.to_latex()),
                plain_expr: anti.to_plain_string(),
            })
        }
        CalculusQuery::DefiniteIntegral {
            var,
            lower,
            upper,
            body,
        } => {
            let ast = parse_expr(&body)?;
            let a_ast = parse_expr(&lower)?;
            let b_ast = parse_expr(&upper)?;

            let a_val = a_ast.eval(env)?;
            let b_val = b_ast.eval(env)?;
            let f64_env: BTreeMap<String, f64> =
                env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
            let a_f64 = a_val.to_f64();
            let b_f64 = b_val.to_f64();

            // Self-verification: run adaptive GK15 check so an interior pole/singularity
            // (e.g. `∫_{-1}^{1} 1/x^2 dx`, where naive FTC gives bogus `-2`!) is NEVER missed.
            let gk_check = integrate_gauss_kronrod_f64(&ast, &var, a_f64, b_f64, &f64_env);

            // Try exact symbolic substitution F(b_ast) - F(a_ast) FIRST so bounds like `\pi` or `e`
            // Use exact trig/log identities (`-cos(\pi) = 1`, `ln(e) = 1`) instead of decimal approximations.
            if let Some(anti) = antiderivative_expr(&ast, &var) {
                let fa_expr = substitute_expr(&anti, &var, &a_ast);
                let fb_expr = substitute_expr(&anti, &var, &b_ast);
                if let (Ok(fa), Ok(fb)) = (fa_expr.eval(env), fb_expr.eval(env))
                    && let Ok(diff) = fb.checked_sub(&fa)
                {
                    match gk_check {
                        Ok(num)
                            if (diff.to_f64() - num).abs()
                                <= 1e-3 * (1.0 + diff.to_f64().abs().max(num.abs())) =>
                        {
                            return Ok(CalculusResult {
                                is_exact: diff.is_exact(),
                                display: diff.to_string(),
                                latex: diff.to_latex(),
                                plain_expr: diff.to_string(),
                            });
                        }
                        Err(_) => {
                            return Err(MathError::InvalidStepInput(
                                "Integral tak wajar: terdapat asimtot atau diskontinuitas di dalam selang batas"
                                    .into(),
                            ));
                        }
                        Ok(_) => {
                            // Naive FTC disagreed sharply with numerical quadrature (e.g. branch cut / pole).
                            return Err(MathError::InvalidStepInput(
                                "Integral tidak kontinu pada selang batas (FTC tidak berlaku langsung)"
                                    .into(),
                            ));
                        }
                    }
                }
            }

            // Fallback: adaptive 15-point Gauss-Kronrod quadrature (accurate ~1e-12).
            let num = gk_check?;
            let clean = format_clean_f64(num);
            Ok(CalculusResult {
                is_exact: false,
                display: clean.clone(),
                latex: clean.clone(),
                plain_expr: clean,
            })
        }
        CalculusQuery::Limit { var, target, body } => {
            let (outcome, _) = eval_limit_with_steps(&body, &var, &target, env)?;
            Ok(CalculusResult {
                is_exact: outcome.is_exact(),
                display: outcome.to_display(),
                latex: outcome.to_latex(),
                plain_expr: outcome.to_plain_expr(),
            })
        }
        CalculusQuery::PartialDerivative { var, body } => eval_partial_derivative(&var, &body),
        CalculusQuery::Gradient { body } => eval_gradient(&body),
    }
}

/// Structurally replaces exact AST occurrences of `target` in `expr` with `replacement`.
fn replace_subexpr(expr: &Expr, target: &Expr, replacement: &Expr) -> (Expr, bool) {
    if expr == target {
        return (replacement.clone(), true);
    }
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. } => {
            (expr.clone(), false)
        }
        Expr::Unary { op, expr: inner } => {
            let (next, hit) = replace_subexpr(inner, target, replacement);
            (
                Expr::Unary {
                    op: *op,
                    expr: Box::new(next),
                },
                hit,
            )
        }
        Expr::Binary { op, left, right } => {
            let (nl, hl) = replace_subexpr(left, target, replacement);
            let (nr, hr) = replace_subexpr(right, target, replacement);
            (
                Expr::Binary {
                    op: *op,
                    left: Box::new(nl),
                    right: Box::new(nr),
                },
                hl || hr,
            )
        }
        Expr::Call { name, args } => {
            let mut any = false;
            let mut new_args = Vec::with_capacity(args.len());
            for a in args {
                let (na, h) = replace_subexpr(a, target, replacement);
                any |= h;
                new_args.push(na);
            }
            (
                Expr::Call {
                    name: name.clone(),
                    args: new_args,
                },
                any,
            )
        }
    }
}

fn wrap_factor_latex(expr: &Expr) -> String {
    if matches!(
        expr,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } | Expr::Unary {
            op: UnaryOp::Neg,
            ..
        }
    ) {
        format!(r"\left({}\right)", expr.to_latex())
    } else {
        expr.to_latex()
    }
}

/// Formats `dx` in terms of `d(sub_var)` cleanly without stacked fractions (e.g. `1/x` -> `x\, du`).
fn format_dx_rhs_latex(du_expr: &Expr, sub_var: &str) -> String {
    if is_one_lit(du_expr) {
        return format!("d{sub_var}");
    }
    if is_neg_one_lit(du_expr) {
        return format!("-d{sub_var}");
    }
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = du_expr
    {
        if is_one_lit(left) {
            return format!(r"{}\, d{sub_var}", wrap_factor_latex(right));
        }
        return format!(
            r"\frac{{{}}}{{{}}}\, d{sub_var}",
            right.to_latex(),
            left.to_latex()
        );
    }
    format!(r"\frac{{d{sub_var}}}{{{}}}", du_expr.to_latex())
}

/// Generates step-by-step indefinite integral `∫ f(x) dx = F(x) + C`.
pub fn generate_indefinite_integral_steps(
    expr_str: &str,
    var: &str,
) -> Result<MethodStepsOutput, MathError> {
    let body = match parse_calculus_query(expr_str) {
        Some(CalculusQuery::IndefiniteIntegral { body, .. }) => body,
        _ => sanitize_latex_decorations(expr_str),
    };
    let ast = parse_expr(&body)?;
    let Some((anti, plan)) = antiderivative_with_plan(&ast, var) else {
        return Err(MathError::InvalidStepInput(
            "Integral tak tentu ini tidak memiliki bentuk antiturunan dasar".into(),
        ));
    };

    let body_tex = format_integrand_latex(&ast);
    let integral_tex = format!(r"\int {body_tex}\, d{var}");
    let summary = format!("{} + C", anti.to_latex());

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!("Integralkan terhadap ${var}$"),
        left_latex: integral_tex.clone(),
        right_latex: integral_tex.clone(),
        sub_steps: Vec::new(),
    }];

    let method_title = match plan {
        AntiderivPlan::Direct => {
            let direct_subs = build_direct_antideriv_substeps(&ast, var);
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Cari antiturunan $F({var})$ lalu tambahkan konstanta $C$"),
                    format!("F({var}) + C"),
                    summary.clone(),
                )
                .with_sub_steps(direct_subs),
            );
            "Integral Tak Tentu (Antiturunan)"
        }
        AntiderivPlan::InverseTrig { kind } => {
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Kenali bentuk baku invers trigonometri ({kind}), lalu tambahkan $C$"
                ),
                left_latex: format!("F({var}) + C"),
                right_latex: summary.clone(),
                sub_steps: Vec::new(),
            });
            "Integral Tak Tentu (Invers Trigonometri)"
        }
        AntiderivPlan::Substitution {
            sub_var,
            u_expr,
            du_expr,
            integrand_in_u,
            antideriv_in_u,
        } => {
            // Step 1: Misalkan u = ...
            let misal_tex = format!("{sub_var} = {}", u_expr.to_latex());
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Misalkan ${sub_var}$ untuk menyederhanakan bentuk integral"),
                left_latex: misal_tex.clone(),
                right_latex: misal_tex,
                sub_steps: Vec::new(),
            });

            // Step 2: Turunkan u lalu nyatakan dx dalam du (left == right so no stray `=`!).
            let dx_rhs = format_dx_rhs_latex(&du_expr, &sub_var);
            let diff_imp_tex = format!(
                r"\frac{{d{sub_var}}}{{d{var}}} = {} \implies d{var} = {dx_rhs}",
                du_expr.to_latex()
            );
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Turunkan ${sub_var}$ terhadap ${var}$, lalu cari $d{var}$"),
                left_latex: diff_imp_tex.clone(),
                right_latex: diff_imp_tex,
                sub_steps: Vec::new(),
            });

            // Step 3: Substitusi ke soal dan sederhanakan ke variabel u.
            let integrand_in_u_tex = format_integrand_latex(&integrand_in_u);
            let int_u_tex = format!(r"\int {integrand_in_u_tex}\, d{sub_var}");
            let simplified_ast = simplify_expr(&ast);
            let (subbed_ast, replaced) =
                replace_subexpr(&simplified_ast, &u_expr, &Expr::Var(sub_var.clone()));
            let subbed_integrand_tex = if replaced {
                format_integrand_latex(&subbed_ast)
            } else {
                body_tex.clone()
            };
            let sub_left = if replaced {
                format!(r"\int {subbed_integrand_tex} \cdot {dx_rhs}")
            } else {
                integral_tex.clone()
            };
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Masukkan ke soal dan sederhanakan hingga tersisa variabel ${sub_var}$"
                ),
                left_latex: sub_left,
                right_latex: int_u_tex.clone(),
                sub_steps: Vec::new(),
            });

            // Step 4: Integralkan dalam variabel u.
            let antideriv_in_u_tex = format!("{} + C", antideriv_in_u.to_latex());
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Integralkan terhadap ${sub_var}$ lalu tambah konstanta $C$"),
                left_latex: int_u_tex,
                right_latex: antideriv_in_u_tex.clone(),
                sub_steps: Vec::new(),
            });

            // Step 5 (and optional positivity note): Kembalikan u = ... ke variabel asal.
            let u_tex = u_expr.to_latex();
            let raw_subbed = simplify_expr(&substitute_expr(&antideriv_in_u, &sub_var, &u_expr));
            let (_, pos_arg) = strip_positive_ln_abs(&raw_subbed, var);
            if let Some(pos_expr) = pos_arg {
                let raw_summary = format!("{} + C", raw_subbed.to_latex());
                steps.push(LinearStep {
                    kind: LinearStepKind::CombineLikeTerms,
                    description: format!("Kembalikan ${sub_var} = {u_tex}$ ke variabel asal"),
                    left_latex: antideriv_in_u_tex.clone(),
                    right_latex: raw_summary,
                    sub_steps: Vec::new(),
                });
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!(
                        "Karena ${} > 0$ untuk semua ${var} \\in \\mathbb{{R}}$, tanda mutlak dapat dihilangkan",
                        pos_expr.to_latex()
                    ),
                    left_latex: integral_tex.clone(),
                    right_latex: summary.clone(),
                    sub_steps: Vec::new(),
                });
            } else {
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!("Kembalikan ${sub_var} = {u_tex}$ ke hasil akhir"),
                    left_latex: integral_tex.clone(),
                    right_latex: summary.clone(),
                    sub_steps: Vec::new(),
                });
            }

            let visual = IntegralVisualTrace::Substitution {
                var: var.to_string(),
                sub_var: sub_var.clone(),
                integrand_latex: body_tex,
                u_latex: u_expr.to_latex(),
                du_latex: du_expr.to_latex(),
                dx_rhs_latex: dx_rhs,
                subbed_integrand_latex: subbed_integrand_tex,
                integrand_in_u_latex: integrand_in_u_tex,
                antideriv_in_u_latex: antideriv_in_u_tex,
                final_latex: summary.clone(),
            };

            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: format!("Integral Tak Tentu (Substitusi {sub_var})"),
                summary_latex: summary,
                visual,
                steps,
            });
        }
        AntiderivPlan::ByParts {
            u_expr,
            dv_expr,
            du_expr,
            v_expr,
            v_du_expr,
            tabular_rows,
        } => {
            // Step 1: Pilih u dan dv (left == right so no stray `=`!).
            let dv_diff_tex = format_diff_term_latex(&dv_expr, var);
            let du_diff_tex = format_diff_term_latex(&du_expr, var);
            let pick_tex = format!(
                r"u = {}, \quad dv = {dv_diff_tex}",
                u_expr.to_latex()
            );
            if tabular_rows.len() >= 3 {
                // Polynomial of degree >= 2: tabular integration by parts.
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Polinomial berderajat tinggi paling cepat diselesaikan dengan tabel parsial: turunkan $u$ sampai $0$ dan integralkan $dv$ berulang",
                    pick_tex.clone(),
                    pick_tex,
                ));

                // Step 2: Signed diagonal product terms (+, −, +, ...).
                let mut d_col_latex = Vec::with_capacity(tabular_rows.len() + 1);
                let mut i_col_latex = Vec::with_capacity(tabular_rows.len() + 1);
                let mut signs_positive = Vec::with_capacity(tabular_rows.len());
                let mut diagonal_terms_latex = Vec::with_capacity(tabular_rows.len());
                let mut diag_parts = Vec::with_capacity(tabular_rows.len());

                i_col_latex.push(dv_expr.to_latex());
                for (idx, row) in tabular_rows.iter().enumerate() {
                    d_col_latex.push(row.u_deriv.to_latex());
                    i_col_latex.push(row.v_integ.to_latex());
                    signs_positive.push(row.sign_positive);
                    let prod_tex = format!(
                        r"{} \cdot {}",
                        wrap_factor_latex(&row.u_deriv),
                        wrap_factor_latex(&row.v_integ)
                    );
                    diagonal_terms_latex.push(if row.sign_positive {
                        format!("+{prod_tex}")
                    } else {
                        format!("-{prod_tex}")
                    });
                    let sign_str = if idx == 0 {
                        if row.sign_positive { "" } else { "-" }
                    } else if row.sign_positive {
                        " + "
                    } else {
                        " - "
                    };
                    diag_parts.push(format!("{sign_str}{prod_tex}"));
                }
                d_col_latex.push("0".to_string());

                let diag_tex = diag_parts.join("");
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Kalikan secara diagonal dengan tanda bergantian (+, -, +)",
                    diag_tex.clone(),
                    diag_tex,
                ));

                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Sederhanakan, gabungkan suku sejenis, lalu tambah $C$",
                    format!("F({var}) + C"),
                    summary.clone(),
                ));

                steps.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Hasil integral tak tentu",
                    integral_tex,
                    summary.clone(),
                ));

                let visual = IntegralVisualTrace::TabularByParts {
                    var: var.to_string(),
                    integrand_latex: body_tex,
                    u_latex: u_expr.to_latex(),
                    dv_latex: format_integrand_latex(&dv_expr),
                    d_col_latex,
                    i_col_latex,
                    signs_positive,
                    diagonal_terms_latex,
                    final_latex: summary.clone(),
                };

                return Ok(MethodStepsOutput::IntegralVisual {
                    method_title: "Integral Tak Tentu (Integral Parsial Tabular)".into(),
                    summary_latex: summary,
                    visual,
                    steps,
                });
            }

            // Single-step integration by parts: u*v - integral(v du).
            let pick_desc = if matches!(&u_expr, Expr::Call { name, .. } if name == "ln") {
                "Menurut aturan LIATE, pilih fungsi logaritma sebagai $u$ agar turunannya jadi aljabar, lalu sisanya sebagai $dv$"
            } else {
                "Menurut aturan LIATE, pilih $u$ yang turunannya cepat menyederhana dan $dv$ yang mudah diintegralkan"
            };
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                pick_desc,
                pick_tex.clone(),
                pick_tex,
            ));

            let du_v_tex = format!(r"du = {du_diff_tex}, \quad v = {}", v_expr.to_latex());
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Turunkan $u$ untuk mendapat $du$, lalu integralkan $dv$ untuk mendapat $v$",
                du_v_tex.clone(),
                du_v_tex,
            ));

            let uv_expr = simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(u_expr.clone()),
                right: Box::new(v_expr.clone()),
            });
            let uv_tex = uv_expr.to_latex();
            let v_du_tex = format_integrand_latex(&v_du_expr);
            let formula_applied = format!(r"{uv_tex} - \int {v_du_tex}\, d{var}");
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Masukkan ke rumus integral parsial $\int u\, dv = u \cdot v - \int v\, du$",
                r"u \cdot v - \int v\, du",
                formula_applied.clone(),
            ));

            let mut conclude_desc = "Hasil integral tak tentu";
            if let Some(rem_anti) = antiderivative_expr(&v_du_expr, var) {
                let rem_tex = rem_anti.to_latex();
                let expanded_expr = simplify_expr(&Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(uv_expr.clone()),
                    right: Box::new(rem_anti.clone()),
                });
                let expanded_tex = expanded_expr.to_latex();
                let expanded_summary = format!("{expanded_tex} + C");
                let rem_sub = vec![LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Cari antiturunan integral sisa terhadap ${var}$"),
                    format!(r"\int {v_du_tex}\, d{var}"),
                    rem_tex.clone(),
                )];
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Hitung integral sisanya ($\\int {v_du_tex}\\,d{var} = {rem_tex}$), lalu gabungkan"
                        ),
                        formula_applied,
                        expanded_summary,
                    )
                    .with_sub_steps(rem_sub),
                );
                if expanded_tex != anti.to_latex() {
                    conclude_desc = "Faktorkan bentuk akhir agar lebih ringkas";
                }
            }

            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                conclude_desc,
                integral_tex,
                summary.clone(),
            ));

            let visual = IntegralVisualTrace::SingleByParts {
                var: var.to_string(),
                integrand_latex: body_tex,
                u_latex: u_expr.to_latex(),
                dv_latex: format_integrand_latex(&dv_expr),
                du_latex: format_integrand_latex(&du_expr),
                v_latex: v_expr.to_latex(),
                uv_latex: uv_tex,
                v_du_latex: v_du_tex,
                final_latex: summary.clone(),
            };

            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: "Integral Tak Tentu (Integral Parsial)".into(),
                summary_latex: summary,
                visual,
                steps,
            });
        }
        AntiderivPlan::PartialFractions {
            improper_quotient,
            improper_remainder,
            den_expr,
            factored_den_latex,
            template_latex,
            decomposed_latex,
            coeff_sub_steps,
        } => {
            if let (Some(q_expr), Some(r_expr)) = (&improper_quotient, &improper_remainder) {
                let den_tex = den_expr.to_latex();
                let split_tex = format!(
                    r"{} + \frac{{{}}}{{{den_tex}}}",
                    q_expr.to_latex(),
                    r_expr.to_latex()
                );
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Derajat pembilang tidak lebih kecil dari penyebut, jadi bagi polinomial dulu untuk memisahkan bagian utuh dan sisanya",
                    body_tex.clone(),
                    split_tex,
                ));
            }
            let den_tex = den_expr.to_latex();
            if den_tex != factored_den_latex {
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Faktorkan penyebut menjadi faktor linear agar pecahan bisa dipecah",
                    den_tex,
                    factored_den_latex.clone(),
                ));
            }
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Uraikan ke bentuk pecahan parsial ${template_latex}$ lalu cari koefisien eksaknya"),
                    body_tex.clone(),
                    decomposed_latex.clone(),
                )
                .with_sub_steps(coeff_sub_steps),
            );
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Integralkan tiap suku terhadap ${var}$ lalu tambahkan konstanta $C$"),
                format!(r"\int \left({decomposed_latex}\right)\, d{var}"),
                summary.clone(),
            ));
            "Integral Tak Tentu (Pecahan Parsial)"
        }
    };

    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Hasil integral tak tentu".into(),
        left_latex: integral_tex,
        right_latex: summary.clone(),
        sub_steps: Vec::new(),
    });

    Ok(MethodStepsOutput::StepsList {
        method_title: method_title.into(),
        summary_latex: summary,
        steps,
    })
}

/// Generates step-by-step definite integral using exact FTC (`F(b) - F(a)`) or Gauss-Kronrod quadrature.
pub fn generate_definite_integral_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
    force_numeric: bool,
) -> Result<MethodStepsOutput, MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        generate_definite_integral_steps_rad(input, env, force_numeric)
    })
}

fn generate_definite_integral_steps_rad(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
    force_numeric: bool,
) -> Result<MethodStepsOutput, MathError> {
    let Some(CalculusQuery::DefiniteIntegral {
        var,
        lower,
        upper,
        body,
    }) = parse_calculus_query(input)
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan notasi integral tentu".into(),
        ));
    };

    let ast = parse_expr(&body)?;
    let a_ast = parse_expr(&lower)?;
    let b_ast = parse_expr(&upper)?;
    let a_val = a_ast.eval(env)?;
    let b_val = b_ast.eval(env)?;
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let gk_check = integrate_gauss_kronrod_f64(&ast, &var, a_val.to_f64(), b_val.to_f64(), &f64_env);

    if !force_numeric && let Some((anti, plan)) = antiderivative_with_plan(&ast, &var) {
        let fa_expr = substitute_expr(&anti, &var, &a_ast);
        let fb_expr = substitute_expr(&anti, &var, &b_ast);
        if let (Ok(fa), Ok(fb)) = (fa_expr.eval(env), fb_expr.eval(env))
            && let Ok(diff) = fb.checked_sub(&fa)
        {
            match gk_check {
                Ok(num)
                    if (diff.to_f64() - num).abs()
                        <= 1e-3 * (1.0 + diff.to_f64().abs().max(num.abs())) => {}
                _ => {
                    return Err(MathError::InvalidStepInput(
                        "Integral tak wajar: terdapat asimtot atau diskontinuitas di dalam selang batas"
                            .into(),
                    ));
                }
            }
            let fa_fmt = if fa.is_negative() {
                format!(r"\left({}\right)", fa.to_latex())
            } else {
                fa.to_latex()
            };
            let body_tex = format_integrand_latex(&ast);
            let a_tex = a_ast.to_latex();
            let b_tex = b_ast.to_latex();
            let integral_tex = format!(r"\int_{{{a_tex}}}^{{{b_tex}}} {body_tex}\, d{var}");
            let result_latex = diff.to_latex();
            let result_f64 = diff.to_f64();

            let mut steps: Vec<LinearStep> = Vec::new();
            match plan {
                AntiderivPlan::Substitution {
                    sub_var,
                    u_expr,
                    du_expr,
                    integrand_in_u,
                    antideriv_in_u,
                } => {
                    let ua_raw = substitute_unevaluated(&u_expr, &var, &a_ast);
                    let ub_raw = substitute_unevaluated(&u_expr, &var, &b_ast);
                    if let (Ok(ua_val), Ok(ub_val)) = (ua_raw.eval(env), ub_raw.eval(env))
                        && let (Ok(ga_val), Ok(gb_val)) = (
                            substitute_expr(&antideriv_in_u, &sub_var, &Expr::Literal(ua_val.clone()))
                                .eval(env),
                            substitute_expr(&antideriv_in_u, &sub_var, &Expr::Literal(ub_val.clone()))
                                .eval(env),
                        )
                        && gb_val.checked_sub(&ga_val).ok().as_ref() == Some(&diff)
                    {
                        let u_tex = u_expr.to_latex();
                        let du_tex = du_expr.to_latex();
                        let ua_tex = ua_val.to_latex();
                        let ub_tex = ub_val.to_latex();
                        let dx_rhs = format_dx_rhs_latex(&du_expr, &sub_var);
                        let integrand_in_u_tex = format_integrand_latex(&integrand_in_u);
                        let int_u_bounds_tex =
                            format!(r"\int_{{{ua_tex}}}^{{{ub_tex}}} {integrand_in_u_tex}\, d{sub_var}");

                        let simplified_ast = simplify_expr(&ast);
                        let (subbed_ast, replaced) =
                            replace_subexpr(&simplified_ast, &u_expr, &Expr::Var(sub_var.clone()));
                        let sub_left = if replaced {
                            format!(
                                r"\int_{{{ua_tex}}}^{{{ub_tex}}} {} \cdot {dx_rhs}",
                                format_integrand_latex(&subbed_ast)
                            )
                        } else {
                            integral_tex.clone()
                        };

                        let ga_fmt = if ga_val.is_negative() {
                            format!(r"\left({}\right)", ga_val.to_latex())
                        } else {
                            ga_val.to_latex()
                        };
                        let raw_bounds_diff = format_unevaluated_diff(
                            &antideriv_in_u,
                            &sub_var,
                            &Expr::Literal(ub_val.clone()),
                            &Expr::Literal(ua_val.clone()),
                        );
                        let bounds_shift_tex = format!(
                            r"{var} = {a_tex} \implies {sub_var} = {ua_tex}, \quad {var} = {b_tex} \implies {sub_var} = {ub_tex}"
                        );
                        let sub_details = vec![
                            LinearStep::new(
                                LinearStepKind::Initial,
                                format!("Hitung batas bawah dengan memasukkan ${var} = {a_tex}$ ke ${sub_var} = {u_tex}$"),
                                format!("{sub_var}({a_tex})"),
                                format!("{} = {ua_tex}", ua_raw.to_latex()),
                            ),
                            LinearStep::new(
                                LinearStepKind::Initial,
                                format!("Hitung batas atas dengan memasukkan ${var} = {b_tex}$ ke ${sub_var} = {u_tex}$"),
                                format!("{sub_var}({b_tex})"),
                                format!("{} = {ub_tex}", ub_raw.to_latex()),
                            ),
                            LinearStep::new(
                                LinearStepKind::CombineLikeTerms,
                                format!("Turunkan ${sub_var}$ terhadap ${var}$ agar $d{var}$ bisa diganti $d{sub_var}$"),
                                format!(r"\frac{{d{sub_var}}}{{d{var}}} = {du_tex} \implies d{var} = {dx_rhs}"),
                                format!(r"\frac{{d{sub_var}}}{{d{var}}} = {du_tex} \implies d{var} = {dx_rhs}"),
                            ),
                            LinearStep::new(
                                LinearStepKind::CombineLikeTerms,
                                format!("Masukkan ke integral sehingga faktor ${var}$ saling mencoret"),
                                sub_left,
                                int_u_bounds_tex.clone(),
                            ),
                        ];

                        steps.push(LinearStep::new(
                            LinearStepKind::Initial,
                            format!(
                                "Turunan ${u_tex}$ adalah ${du_tex}$, yang sebanding dengan faktor lain di luar kurung. Kita pakai substitusi ${sub_var} = {u_tex}$."
                            ),
                            integral_tex.clone(),
                            integral_tex.clone(),
                        ));
                        steps.push(
                            LinearStep::new(
                                LinearStepKind::CombineLikeTerms,
                                format!("Geser batas integrasi dari ${var}$ ke ${sub_var}$ supaya tidak perlu substitusi balik"),
                                bounds_shift_tex.clone(),
                                bounds_shift_tex,
                            )
                            .with_sub_steps(sub_details),
                        );
                        steps.push(LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!("Integralkan bentuk sederhana dalam ${sub_var}$"),
                            int_u_bounds_tex,
                            format!(
                                r"\left[{}\right]_{{{ua_tex}}}^{{{ub_tex}}}",
                                antideriv_in_u.to_latex()
                            ),
                        ));
                        steps.push(LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!("Masukkan batas atas ${sub_var} = {ub_tex}$ lalu kurangi batas bawah ${sub_var} = {ua_tex}$"),
                            raw_bounds_diff,
                            format!("{} - {ga_fmt}", gb_val.to_latex()),
                        ));
                        steps.push(LinearStep::new(
                            LinearStepKind::Conclude,
                            "Sederhanakan selisih batas untuk mendapat hasil eksak",
                            integral_tex.clone(),
                            result_latex.clone(),
                        ));
                    }
                }
                AntiderivPlan::ByParts {
                    u_expr,
                    dv_expr,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    ..
                } => {
                    let pick_tex = format!(
                        r"u = {}, \quad dv = {}",
                        u_expr.to_latex(),
                        format_diff_term_latex(&dv_expr, &var)
                    );
                    let du_v_tex = format!(
                        r"du = {}, \quad v = {}",
                        format_diff_term_latex(&du_expr, &var),
                        v_expr.to_latex()
                    );
                    let uv_expr = simplify_expr(&Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(u_expr.clone()),
                        right: Box::new(v_expr.clone()),
                    });
                    let parts_subs = vec![
                        LinearStep::new(
                            LinearStepKind::Initial,
                            "Pilih $u$ dan $dv$ mengikuti aturan LIATE",
                            pick_tex.clone(),
                            pick_tex,
                        ),
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            "Cari turunan $du$ dan antiturunan $v$",
                            du_v_tex.clone(),
                            du_v_tex,
                        ),
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            r"Terapkan $u \cdot v - \int v\,du$ lalu sederhanakan",
                            format!(
                                r"{} - \int {}\, d{var}",
                                uv_expr.to_latex(),
                                format_integrand_latex(&v_du_expr)
                            ),
                            anti.to_latex(),
                        ),
                    ];
                    let raw_diff = format_unevaluated_diff(&anti, &var, &b_ast, &a_ast);
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::Initial,
                            format!(
                                "Integran berupa perkalian dua jenis fungsi, jadi kita cari antiturunan $F({var})$ lewat integral parsial (aturan LIATE)"
                            ),
                            format!("F({var})"),
                            anti.to_latex(),
                        )
                        .with_sub_steps(parts_subs),
                    );
                    let eval_subs = build_ftc_eval_substeps(&anti, &var, &a_ast, &b_ast, &fa, &fb);
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!("Masukkan batas atas ${var} = {b_tex}$ lalu kurangi batas bawah ${var} = {a_tex}$"),
                            raw_diff,
                            format!("{} - {fa_fmt}", fb.to_latex()),
                        )
                        .with_sub_steps(eval_subs),
                    );
                    steps.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        "Sederhanakan selisih batas untuk mendapat hasil eksak",
                        integral_tex.clone(),
                        result_latex.clone(),
                    ));
                }
                AntiderivPlan::PartialFractions {
                    improper_quotient,
                    improper_remainder,
                    den_expr,
                    factored_den_latex,
                    template_latex,
                    decomposed_latex,
                    coeff_sub_steps,
                } => {
                    let mut pf_subs = Vec::new();
                    if let (Some(q_expr), Some(r_expr)) = (&improper_quotient, &improper_remainder) {
                        pf_subs.push(LinearStep::new(
                            LinearStepKind::Initial,
                            "Bagi polinomial lebih dulu karena derajat pembilang tidak lebih kecil dari penyebut",
                            body_tex.clone(),
                            format!(
                                r"{} + \frac{{{}}}{{{}}}",
                                q_expr.to_latex(),
                                r_expr.to_latex(),
                                den_expr.to_latex()
                            ),
                        ));
                    }
                    pf_subs.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Faktorkan penyebut jadi ${factored_den_latex}$ lalu susun ${template_latex}$"),
                        body_tex.clone(),
                        decomposed_latex.clone(),
                    ));
                    for sub in coeff_sub_steps.into_iter().take(4) {
                        pf_subs.push(sub);
                    }
                    let raw_diff = format_unevaluated_diff(&anti, &var, &b_ast, &a_ast);
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::Initial,
                            format!(
                                "Pecah fungsi rasional dengan pecahan parsial untuk mendapat antiturunan $F({var})$"
                            ),
                            format!("F({var})"),
                            anti.to_latex(),
                        )
                        .with_sub_steps(pf_subs),
                    );
                    let eval_subs = build_ftc_eval_substeps(&anti, &var, &a_ast, &b_ast, &fa, &fb);
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!("Masukkan batas atas ${var} = {b_tex}$ lalu kurangi batas bawah ${var} = {a_tex}$"),
                            raw_diff,
                            format!("{} - {fa_fmt}", fb.to_latex()),
                        )
                        .with_sub_steps(eval_subs),
                    );
                    steps.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        "Sederhanakan selisih batas untuk mendapat hasil eksak",
                        integral_tex.clone(),
                        result_latex.clone(),
                    ));
                }
                AntiderivPlan::Direct | AntiderivPlan::InverseTrig { .. } => {}
            }

            if steps.is_empty() {
                let raw_diff = format_unevaluated_diff(&anti, &var, &b_ast, &a_ast);
                let eval_diff = format!("{} - {fa_fmt}", fb.to_latex());
                let eval_left = if raw_diff == eval_diff {
                    format!("F({b_tex}) - F({a_tex})")
                } else {
                    raw_diff
                };
                let direct_subs = build_direct_antideriv_substeps(&ast, &var);
                let eval_subs = build_ftc_eval_substeps(&anti, &var, &a_ast, &b_ast, &fa, &fb);
                steps = vec![
                    LinearStep::new(
                        LinearStepKind::Initial,
                        format!("Cari antiturunan $F({var})$ dari aturan integrasi dasar"),
                        format!("F({var})"),
                        anti.to_latex(),
                    )
                    .with_sub_steps(direct_subs),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Masukkan batas atas ${var} = {b_tex}$ lalu kurangi batas bawah ${var} = {a_tex}$"),
                        eval_left,
                        eval_diff,
                    )
                    .with_sub_steps(eval_subs),
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        "Hitung selisih batas untuk mendapat hasil eksak",
                        integral_tex,
                        result_latex.clone(),
                    ),
                ];
            }
            if let Some(visual) = build_definite_riemann_visual(
                &ast,
                &var,
                &a_tex,
                &b_tex,
                &body_tex,
                a_val.to_f64(),
                b_val.to_f64(),
                &f64_env,
                true,
                Some(anti.to_latex()),
                Some(fa.to_latex()),
                Some(fb.to_latex()),
                &result_latex,
                result_f64,
                steps.len() - 1,
            ) {
                return Ok(MethodStepsOutput::IntegralVisual {
                    method_title: "Teorema Dasar Kalkulus (Eksak)".into(),
                    summary_latex: result_latex,
                    visual,
                    steps,
                });
            }
            return Ok(MethodStepsOutput::StepsList {
                method_title: "Teorema Dasar Kalkulus (Eksak)".into(),
                summary_latex: result_latex,
                steps,
            });
        }
    }

    // Adaptive 15-point Gauss-Kronrod quadrature.
    let num = gk_check?;
    let clean = format_clean_f64(num);
    let a_tex = a_ast.to_latex();
    let b_tex = b_ast.to_latex();
    let body_tex = format_integrand_latex(&ast);
    let gk_subs = build_gk15_substeps(&ast, &var, a_val.to_f64(), b_val.to_f64(), &f64_env, num);
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Susun integral tentu pada selang batas".into(),
            left_latex: format!(r"\int_{{{a_tex}}}^{{{b_tex}}} {body_tex}\, d{var}"),
            right_latex: format!(r"\int_{{{a_tex}}}^{{{b_tex}}} {body_tex}\, d{var}"),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung luas dengan kuadratur adaptif Gauss-Kronrod 15 titik",
            r"\text{Pendekatan}",
            clean.clone(),
        )
        .with_sub_steps(gk_subs),
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Nilai integral tentu (akurasi tinggi)".into(),
            left_latex: r"\text{Hasil}".into(),
            right_latex: clean.clone(),
            sub_steps: Vec::new(),
        },
    ];
    if let Some(visual) = build_definite_riemann_visual(
        &ast,
        &var,
        &a_tex,
        &b_tex,
        &body_tex,
        a_val.to_f64(),
        b_val.to_f64(),
        &f64_env,
        false,
        None,
        None,
        None,
        &clean,
        num,
        steps.len() - 1,
    ) {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: "Integrasi Numerik (Gauss-Kronrod 15)".into(),
            summary_latex: clean,
            visual,
            steps,
        });
    }
    Ok(MethodStepsOutput::StepsList {
        method_title: "Integrasi Numerik (Gauss-Kronrod 15)".into(),
        summary_latex: clean,
        steps,
    })
}
