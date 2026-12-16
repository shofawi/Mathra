//! Multivariable Partial Derivatives (`\frac{\partial}{\partial x}`, `partial(f, x)`)
//! and Gradient Vectors (`\nabla f`, `grad(f)`) using existing symbolic `differentiate_expr`.

use crate::error::MathError;
use crate::expr::{AngleUnit, BinaryOp, Expr, UnaryOp, parse_expr, with_angle_unit};
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::diff::differentiate_expr;
use super::query::{split_top_level_commas, strip_call, strip_outer_parens};
use super::{CalculusQuery, CalculusResult};

/// Parses partial derivative and gradient notations into [`CalculusQuery`].
#[must_use]
pub(super) fn parse_partial_or_gradient_query(s: &str) -> Option<CalculusQuery> {
    // 1. `\frac{\partial}{\partial x}(...)` or `\frac{\partial }{\partial x} ...`
    if let Some(after_frac) = s.strip_prefix(r"\frac{")
        && let Some(num_end) = after_frac.find('}')
        && after_frac[..num_end].trim() == r"\partial"
    {
        let after_num = after_frac[num_end + 1..].trim_start();
        if let Some(after_den_open) = after_num.strip_prefix('{')
            && let Some(den_end) = after_den_open.find('}')
        {
            let den = after_den_open[..den_end].trim();
            if let Some(var_raw) = den.strip_prefix(r"\partial") {
                let var = var_raw.trim();
                if is_valid_diff_var(var) {
                    let body = strip_outer_parens(after_den_open[den_end + 1..].trim());
                    if !body.is_empty() {
                        return Some(CalculusQuery::PartialDerivative {
                            var: var.to_string(),
                            body: body.to_string(),
                        });
                    }
                }
            }
        }
    }

    // 2. `\partial/\partial x (...)` or `∂/∂x (...)`
    if let Some(rest) = s
        .strip_prefix(r"\partial/\partial")
        .or_else(|| s.strip_prefix(r"\partial / \partial"))
        .or_else(|| s.strip_prefix("∂/∂"))
        .or_else(|| s.strip_prefix("∂ / ∂"))
    {
        let trimmed = rest.trim_start();
        let var_end = trimmed
            .find(|c: char| !c.is_ascii_alphabetic())
            .unwrap_or(trimmed.len());
        let var = trimmed[..var_end].trim();
        if is_valid_diff_var(var) {
            let body = strip_outer_parens(trimmed[var_end..].trim());
            if !body.is_empty() {
                return Some(CalculusQuery::PartialDerivative {
                    var: var.to_string(),
                    body: body.to_string(),
                });
            }
        }
    }

    // 3. `partial(body, var)`
    if let Some(inner) = strip_call(s, "partial") {
        let parts = split_top_level_commas(inner);
        if parts.len() == 2 {
            let body = parts[0].trim();
            let var = parts[1].trim();
            if !body.is_empty() && is_valid_diff_var(var) {
                return Some(CalculusQuery::PartialDerivative {
                    var: var.to_string(),
                    body: body.to_string(),
                });
            }
        }
        return None;
    }

    // 4. `\nabla(...)` / `\nabla ...` / `∇(...)` / `grad(...)`
    if let Some(inner) = strip_call(s, "grad") {
        let body = inner.trim();
        if !body.is_empty() {
            return Some(CalculusQuery::Gradient {
                body: body.to_string(),
            });
        }
        return None;
    }
    if let Some(rest) = s
        .strip_prefix(r"\nabla")
        .or_else(|| s.strip_prefix('∇'))
    {
        // Guard against matching an identifier starting with `\nabla` letter suffix
        let ok_boundary = rest.is_empty()
            || !rest.chars().next().is_some_and(|c| c.is_ascii_alphabetic())
            || s.starts_with('∇');
        if ok_boundary {
            let body = strip_outer_parens(rest.trim());
            if !body.is_empty() {
                return Some(CalculusQuery::Gradient {
                    body: body.to_string(),
                });
            }
        }
    }

    None
}

fn is_valid_diff_var(var: &str) -> bool {
    !var.is_empty()
        && var.len() <= 4
        && var.chars().all(|c| c.is_ascii_alphabetic())
        && !matches!(
            var,
            "pi" | "e" | "sin" | "cos" | "tan" | "ln" | "log" | "exp" | "sqrt" | "abs"
        )
}

/// Orders free variables of `expr` canonically (`x, y, z, t, u, v, w`, then alphabetical),
/// excluding built-in constants. Defaults to `["x", "y"]` for constant expressions.
#[must_use]
pub fn ordered_gradient_vars(expr: &Expr) -> Vec<String> {
    let mut vars: Vec<String> = expr
        .referenced_vars()
        .into_iter()
        .filter(|v| !matches!(v.as_str(), "pi" | "π" | "e" | "tau" | "inf" | "infinity"))
        .collect();
    if vars.is_empty() {
        return vec!["x".into(), "y".into()];
    }
    fn var_rank(name: &str) -> (usize, &str) {
        match name {
            "x" => (0, name),
            "y" => (1, name),
            "z" => (2, name),
            "t" => (3, name),
            "u" => (4, name),
            "v" => (5, name),
            "w" => (6, name),
            _ => (7, name),
        }
    }
    vars.sort_by(|a, b| var_rank(a).cmp(&var_rank(b)));
    vars
}

/// Computes `(parsed_body, Vec<(var_name, partial_expr)>)` in radian calculus mode.
pub fn compute_gradient_components(body: &str) -> Result<(Expr, Vec<(String, Expr)>), MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        let ast = parse_expr(body)?;
        let vars = ordered_gradient_vars(&ast);
        let mut comps = Vec::with_capacity(vars.len());
        for v in vars {
            let d = differentiate_expr(&ast, &v)?;
            comps.push((v, d));
        }
        Ok((ast, comps))
    })
}

/// Evaluates a first-order partial derivative card.
pub fn eval_partial_derivative(var: &str, body: &str) -> Result<CalculusResult, MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        let ast = parse_expr(body)?;
        let d = differentiate_expr(&ast, var)?;
        Ok(CalculusResult {
            is_exact: true,
            display: d.to_plain_string(),
            latex: d.to_latex(),
            plain_expr: d.to_plain_string(),
        })
    })
}

/// Evaluates a gradient vector card `\nabla f`.
pub fn eval_gradient(body: &str) -> Result<CalculusResult, MathError> {
    let (_ast, comps) = compute_gradient_components(body)?;
    let latex_parts: Vec<String> = comps.iter().map(|(_, e)| e.to_latex()).collect();
    let plain_parts: Vec<String> = comps.iter().map(|(_, e)| e.to_plain_string()).collect();
    Ok(CalculusResult {
        is_exact: true,
        display: format!("<{}>", plain_parts.join(", ")),
        latex: format!(r"\left\langle {} \right\rangle", latex_parts.join(r",\; ")),
        plain_expr: format!("<{}>", plain_parts.join(", ")),
    })
}

fn flatten_additive_terms(expr: &Expr) -> Vec<(bool, Expr)> {
    match expr {
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            let mut v = flatten_additive_terms(left);
            v.extend(flatten_additive_terms(right));
            v
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            let mut v = flatten_additive_terms(left);
            for (neg, t) in flatten_additive_terms(right) {
                v.push((!neg, t));
            }
            v
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => flatten_additive_terms(inner)
            .into_iter()
            .map(|(neg, t)| (!neg, t))
            .collect(),
        _ => vec![(false, expr.clone())],
    }
}

fn make_step(
    kind: LinearStepKind,
    description: impl Into<String>,
    left_latex: impl Into<String>,
    right_latex: impl Into<String>,
    sub_steps: Vec<LinearStep>,
) -> LinearStep {
    LinearStep {
        kind,
        description: description.into(),
        left_latex: left_latex.into(),
        right_latex: right_latex.into(),
        sub_steps,
    }
}

fn build_partial_sub_steps(expr: &Expr, var: &str) -> Vec<LinearStep> {
    let terms = flatten_additive_terms(expr);
    let mut subs = Vec::new();

    if terms.len() > 1 {
        for (idx, (neg, term)) in terms.into_iter().take(6).enumerate() {
            if let Ok(dt) = differentiate_expr(&term, var) {
                let signed_term = if neg {
                    Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(term.clone()),
                    }
                } else {
                    term.clone()
                };
                let signed_dt = if neg {
                    differentiate_expr(&signed_term, var).unwrap_or(dt)
                } else {
                    dt
                };
                let has_var = term.referenced_vars().contains(var);
                let note = if has_var {
                    format!("Suku ke-{} mengandung ${var}$, turunkan terhadap ${var}$:", idx + 1)
                } else {
                    format!(
                        "Suku ke-{} tidak mengandung ${var}$, jadi diperlakukan sebagai konstanta (turunannya $0$):",
                        idx + 1
                    )
                };
                subs.push(make_step(
                    LinearStepKind::CombineLikeTerms,
                    note,
                    format!(
                        r"\frac{{\partial}}{{\partial {var}}}\left({}\right)",
                        signed_term.to_latex()
                    ),
                    signed_dt.to_latex(),
                    Vec::new(),
                ));
            }
        }
        return subs;
    }

    // Single composite term: Product, Quotient, or Chain rule Show-Before-Eval sub-steps.
    match expr {
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } if left.referenced_vars().contains(var) && right.referenced_vars().contains(var) => {
            if let (Ok(du), Ok(dv)) = (differentiate_expr(left, var), differentiate_expr(right, var)) {
                subs.push(make_step(
                    LinearStepKind::MoveVariableTerm,
                    format!("Pisahkan kedua faktor yang memuat ${var}$: $u$ dan $v$:"),
                    format!(r"u = {},\; v = {}", left.to_latex(), right.to_latex()),
                    format!(
                        r"\frac{{\partial u}}{{\partial {var}}} = {},\; \frac{{\partial v}}{{\partial {var}}} = {}",
                        du.to_latex(),
                        dv.to_latex()
                    ),
                    Vec::new(),
                ));
                subs.push(make_step(
                    LinearStepKind::CombineLikeTerms,
                    "Masukkan ke aturan perkalian $u'v + uv'$:",
                    format!(r"\frac{{\partial}}{{\partial {var}}}(u \cdot v)"),
                    format!(
                        r"\left({}\right)\left({}\right) + \left({}\right)\left({}\right)",
                        du.to_latex(),
                        right.to_latex(),
                        left.to_latex(),
                        dv.to_latex()
                    ),
                    Vec::new(),
                ));
            }
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } if right.referenced_vars().contains(var) => {
            if let (Ok(du), Ok(dv)) = (differentiate_expr(left, var), differentiate_expr(right, var)) {
                subs.push(make_step(
                    LinearStepKind::MoveVariableTerm,
                    format!("Tentukan turunan pembilang $u$ dan penyebut $v$ terhadap ${var}$:"),
                    format!(r"u = {},\; v = {}", left.to_latex(), right.to_latex()),
                    format!(
                        r"\frac{{\partial u}}{{\partial {var}}} = {},\; \frac{{\partial v}}{{\partial {var}}} = {}",
                        du.to_latex(),
                        dv.to_latex()
                    ),
                    Vec::new(),
                ));
            }
        }
        Expr::Call { name, args } if args.len() == 1 => {
            let inner = &args[0];
            if !matches!(inner, Expr::Var(v) if v == var) && inner.referenced_vars().contains(var)
                && let Ok(du) = differentiate_expr(inner, var)
            {
                let outer_tex = match name.as_str() {
                    "sin" | "cos" | "tan" | "sec" | "csc" | "cot" | "ln" | "log" | "exp" => {
                        format!(r"\{name}(u)")
                    }
                    "asin" => r"\arcsin(u)".to_string(),
                    "acos" => r"\arccos(u)".to_string(),
                    "atan" => r"\arctan(u)".to_string(),
                    "sqrt" => r"\sqrt{u}".to_string(),
                    "abs" => r"|u|".to_string(),
                    other => format!(r"\operatorname{{{other}}}(u)"),
                };
                subs.push(make_step(
                    LinearStepKind::MoveVariableTerm,
                    format!("Terapkan aturan rantai pada fungsi luar ${outer_tex}$ dengan $u = {}$:", inner.to_latex()),
                    format!(r"\frac{{\partial u}}{{\partial {var}}}"),
                    du.to_latex(),
                    Vec::new(),
                ));
            }
        }
        _ => {}
    }

    subs
}

/// Generates step-by-step trace for first-order partial derivative `\frac{\partial}{\partial var}(body)`.
pub fn generate_partial_derivative_steps(
    var: &str,
    body: &str,
) -> Result<MethodStepsOutput, MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        let ast = parse_expr(body)?;
        let deriv = differentiate_expr(&ast, var)?;
        let body_tex = ast.to_latex();
        let deriv_tex = deriv.to_latex();

        let held_vars: Vec<String> = ordered_gradient_vars(&ast)
            .into_iter()
            .filter(|v| v != var)
            .collect();
        let held_desc = if held_vars.is_empty() {
            format!("Turunkan fungsi terhadap variabel ${var}$:")
        } else {
            let list = held_vars
                .iter()
                .map(|v| format!("${v}$"))
                .collect::<Vec<_>>()
                .join(", ");
            format!(
                "Turunkan terhadap ${var}$, sedangkan variabel {list} dianggap konstan (tetap):"
            )
        };

        let mut steps = Vec::new();
        steps.push(make_step(
            LinearStepKind::Initial,
            held_desc,
            format!(r"\frac{{\partial}}{{\partial {var}}}\left({body_tex}\right)"),
            r"\text{dicari}",
            Vec::new(),
        ));

        let subs = build_partial_sub_steps(&ast, var);
        let rule_desc = if subs.len() > 1 && flatten_additive_terms(&ast).len() > 1 {
            format!("Turunkan tiap suku terhadap ${var}$ lalu gabungkan hasilnya:")
        } else {
            format!("Terapkan aturan turunan parsial terhadap ${var}$ dan sederhanakan:")
        };
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            rule_desc,
            format!(r"\frac{{\partial f}}{{\partial {var}}}"),
            deriv_tex.clone(),
            subs,
        ));

        steps.push(make_step(
            LinearStepKind::Conclude,
            format!("Hasil turunan parsial pertama terhadap ${var}$:"),
            format!(r"\frac{{\partial f}}{{\partial {var}}}"),
            deriv_tex.clone(),
            Vec::new(),
        ));

        Ok(MethodStepsOutput::StepsList {
            method_title: format!("Turunan Parsial terhadap {var}"),
            summary_latex: format!(r"\frac{{\partial f}}{{\partial {var}}} = {deriv_tex}"),
            steps,
        })
    })
}

/// Generates step-by-step trace for gradient vector `\nabla f`.
pub fn generate_gradient_steps(body: &str) -> Result<MethodStepsOutput, MathError> {
    let (ast, comps) = compute_gradient_components(body)?;
    let body_tex = ast.to_latex();
    let var_names: Vec<&str> = comps.iter().map(|(v, _)| v.as_str()).collect();
    let vars_inline = var_names
        .iter()
        .map(|v| format!("${v}$"))
        .collect::<Vec<_>>()
        .join(", ");
    let def_parts: Vec<String> = var_names
        .iter()
        .map(|v| format!(r"\frac{{\partial f}}{{\partial {v}}}"))
        .collect();
    let def_vec = format!(r"\left\langle {} \right\rangle", def_parts.join(r",\; "));

    let mut steps = Vec::new();
    steps.push(make_step(
        LinearStepKind::Initial,
        format!(
            "Gradien $\\nabla f$ mengumpulkan semua turunan parsial terhadap variabel {vars_inline}:"
        ),
        format!(r"\nabla \left({body_tex}\right)"),
        def_vec,
        Vec::new(),
    ));

    for (v, d_expr) in &comps {
        let others: Vec<String> = var_names
            .iter()
            .filter(|&&ov| ov != v.as_str())
            .map(|ov| format!("${ov}$"))
            .collect();
        let desc = if others.is_empty() {
            format!("Hitung turunan parsial terhadap ${v}$:")
        } else {
            format!(
                "Hitung komponen $\\frac{{\\partial f}}{{\\partial {v}}}$ dengan menahan {} sebagai konstanta:",
                others.join(", ")
            )
        };
        let subs = build_partial_sub_steps(&ast, v);
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            desc,
            format!(r"\frac{{\partial f}}{{\partial {v}}}"),
            d_expr.to_latex(),
            subs,
        ));
    }

    let final_parts: Vec<String> = comps.iter().map(|(_, e)| e.to_latex()).collect();
    let final_vec = format!(r"\left\langle {} \right\rangle", final_parts.join(r",\; "));

    steps.push(make_step(
        LinearStepKind::Conclude,
        "Susun setiap komponen turunan parsial menjadi vektor gradien:",
        r"\nabla f",
        final_vec.clone(),
        Vec::new(),
    ));

    Ok(MethodStepsOutput::StepsList {
        method_title: "Vektor Gradien".into(),
        summary_latex: format!(r"\nabla f = {final_vec}"),
        steps,
    })
}
