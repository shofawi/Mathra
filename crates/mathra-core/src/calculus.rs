use std::collections::BTreeMap;

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, Expr, UnaryOp, has_unfilled_placeholder, parse_expr,
    sanitize_latex_decorations, with_angle_unit,
};
use crate::methods::MethodStepsOutput;
use crate::plotter::heckbert_nice_num;
use crate::steps::{LinearStep, LinearStepKind};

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

/// Parsed top-level calculus query written directly on a board card.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum CalculusQuery {
    Derivative {
        var: String,
        body: String,
        order: u8,
    },
    IndefiniteIntegral {
        var: String,
        body: String,
    },
    DefiniteIntegral {
        var: String,
        lower: String,
        upper: String,
        body: String,
    },
    Limit {
        var: String,
        target: String,
        body: String,
    },
}

/// Evaluation result of a calculus card.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CalculusResult {
    pub is_exact: bool,
    pub display: String,
    pub latex: String,
    pub plain_expr: String,
}

/// Single rectangular bar in a Midpoint Riemann Sum ("gedung" under/over a curve).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiemannBar {
    pub x0: f64,
    pub x1: f64,
    pub y: f64,
}

/// Complete Riemann Sum approximation at resolution `n` (`n = 4, 8, 16`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiemannLevel {
    pub n: usize,
    pub dx: f64,
    pub sum: f64,
    pub sum_label: String,
    pub bars: Vec<RiemannBar>,
}

/// Classified critical point plotted on the animated Stationary Points curve.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StationaryMarker {
    pub x: f64,
    pub y: f64,
    pub x_latex: String,
    pub y_latex: String,
    /// `"max" | "min" | "inflection"`
    pub kind: String,
    pub label: String,
    pub step_idx: usize,
}

/// One tangent-line bounce `(x, 0) -> (x, f(x)) -> (x_next, 0)` in Newton-Raphson.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NewtonIterPoint {
    pub iter: usize,
    pub step_idx: usize,
    pub x: f64,
    pub fx: f64,
    pub x_next: f64,
}

/// One pre-sampled point along `f(x)` for the interactive Derivative Tangent Slider.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DerivativeSample {
    pub x: f64,
    pub y: f64,
    pub slope: f64,
    pub second: f64,
}

/// One slope-field dash segment `(x, y)` with direction `dy/dx = slope` for ODE RK4 visual.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlopeTick {
    pub x: f64,
    pub y: f64,
    pub slope: f64,
}

/// One marching point along an RK4 trajectory.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OdeStepPoint {
    pub step_idx: usize,
    pub x: f64,
    pub y: f64,
}

/// Visual animation trace for symbolic integration techniques (`u`-substitution and integration by parts),
/// definite integral Riemann Sum visualizations, stationary-point curves, Newton-Raphson bounces,
/// interactive derivative tangent sliders, limit approaches, and ODE RK4 slope fields.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "technique", rename_all = "snake_case")]
pub enum IntegralVisualTrace {
    Substitution {
        var: String,
        sub_var: String,
        integrand_latex: String,
        u_latex: String,
        du_latex: String,
        dx_rhs_latex: String,
        subbed_integrand_latex: String,
        integrand_in_u_latex: String,
        antideriv_in_u_latex: String,
        final_latex: String,
    },
    TabularByParts {
        var: String,
        integrand_latex: String,
        u_latex: String,
        dv_latex: String,
        d_col_latex: Vec<String>,
        i_col_latex: Vec<String>,
        signs_positive: Vec<bool>,
        diagonal_terms_latex: Vec<String>,
        final_latex: String,
    },
    SingleByParts {
        var: String,
        integrand_latex: String,
        u_latex: String,
        dv_latex: String,
        du_latex: String,
        v_latex: String,
        uv_latex: String,
        v_du_latex: String,
        final_latex: String,
    },
    DefiniteRiemann {
        var: String,
        lower_latex: String,
        upper_latex: String,
        integrand_latex: String,
        lower_val: f64,
        upper_val: f64,
        reversed: bool,
        is_exact: bool,
        antideriv_latex: Option<String>,
        fa_latex: Option<String>,
        fb_latex: Option<String>,
        result_latex: String,
        result_f64: f64,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        shaded_points: Vec<[f64; 2]>,
        riemann_levels: Vec<RiemannLevel>,
        has_positive: bool,
        has_negative: bool,
        conclude_step: usize,
    },
    StationaryCurve {
        var: String,
        expr_latex: String,
        d1_latex: String,
        d2_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        markers: Vec<StationaryMarker>,
        summary_latex: String,
        conclude_step: usize,
    },
    NewtonBounce {
        var: String,
        f_latex: String,
        df_latex: String,
        x0: f64,
        root_x: f64,
        summary_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        iterations: Vec<NewtonIterPoint>,
        conclude_step: usize,
    },
    DerivativeTangent {
        var: String,
        order: u8,
        rule_label: String,
        f_latex: String,
        d1_latex: String,
        d2_latex: Option<String>,
        result_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        deriv_curve_points: Vec<[f64; 2]>,
        samples: Vec<DerivativeSample>,
        default_sample_idx: usize,
        conclude_step: usize,
    },
    LimitApproach {
        var: String,
        target_latex: String,
        body_latex: String,
        result_latex: String,
        result_f64: f64,
        /// `0 = finite`, `1 = +inf`, `-1 = -inf`
        infinity_dir: i8,
        target_f64: Option<f64>,
        is_hole: bool,
        left_probe_label: Option<String>,
        right_probe_label: Option<String>,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        left_curve: Vec<[f64; 2]>,
        right_curve: Vec<[f64; 2]>,
        conclude_step: usize,
    },
    OdeRk4Field {
        rhs_latex: String,
        x0: f64,
        y0: f64,
        x_end: f64,
        y_end: f64,
        h: f64,
        summary_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        slope_field: Vec<SlopeTick>,
        trajectory: Vec<OdeStepPoint>,
        conclude_step: usize,
    },
}

/// Returns `true` if `input` is a calculus notation (`\frac{d}{dx}`, `\int`, `\lim`, `diff(...)`, etc.).
#[must_use]
pub fn is_calculus_str(input: &str) -> bool {
    parse_calculus_query(input).is_some()
}

/// Parses supported MathLive/plain calculus notations into a structured [`CalculusQuery`].
#[must_use]
pub fn parse_calculus_query(input: &str) -> Option<CalculusQuery> {
    let cleaned = sanitize_latex_decorations(input);
    let s = cleaned.trim();
    if s.is_empty() || has_unfilled_placeholder(s) {
        return None;
    }

    // 1. `\frac{d}{dx}(...)` or `\frac{d}{dx} ...` or `d/dx(...)`
    if let Some(rest) = s.strip_prefix(r"\frac{d}{d") {
        let close = rest.find('}')?;
        let var = rest[..close].trim().to_string();
        if var.is_empty() || !var.chars().all(|c| c.is_ascii_alphabetic()) {
            return None;
        }
        let body = strip_outer_parens(rest[close + 1..].trim());
        if !body.is_empty() {
            return Some(CalculusQuery::Derivative {
                var,
                body: body.to_string(),
                order: 1,
            });
        }
    }
    if let Some(rest) = s.strip_prefix("d/d") {
        let var_end = rest
            .find(|c: char| !c.is_ascii_alphabetic())
            .unwrap_or(rest.len());
        let var = rest[..var_end].trim().to_string();
        if !var.is_empty() {
            let body = strip_outer_parens(rest[var_end..].trim());
            if !body.is_empty() {
                return Some(CalculusQuery::Derivative {
                    var,
                    body: body.to_string(),
                    order: 1,
                });
            }
        }
    }
    if let Some(inner) = strip_call(s, "diff") {
        let parts = split_top_level_commas(inner);
        if parts.len() == 2 {
            return Some(CalculusQuery::Derivative {
                body: parts[0].trim().to_string(),
                var: parts[1].trim().to_string(),
                order: 1,
            });
        }
    }

    // 2. `\int_{a}^{b} body dx` or `\int body dx`
    if let Some(rest) = s.strip_prefix(r"\int") {
        return parse_latex_integral(rest.trim());
    }
    if let Some(inner) = strip_call(s, "int") {
        let parts = split_top_level_commas(inner);
        if parts.len() == 2 {
            return Some(CalculusQuery::IndefiniteIntegral {
                body: parts[0].trim().to_string(),
                var: parts[1].trim().to_string(),
            });
        }
        if parts.len() == 4 {
            return Some(CalculusQuery::DefiniteIntegral {
                body: parts[0].trim().to_string(),
                var: parts[1].trim().to_string(),
                lower: parts[2].trim().to_string(),
                upper: parts[3].trim().to_string(),
            });
        }
    }

    // 3. `\lim_{x \to a} body` or `lim(body, x, a)`
    if let Some(rest) = s.strip_prefix(r"\lim") {
        let rest = rest.trim();
        if let Some(after_us) = rest.strip_prefix('_')
            && let Some((sub_inner, after_sub)) = extract_braced(after_us)
        {
            let arrow_split = sub_inner
                .split_once(r"\to")
                .or_else(|| sub_inner.split_once(r"\rightarrow"))
                .or_else(|| sub_inner.split_once("->"));
            if let Some((var_s, target_s)) = arrow_split {
                let var = var_s.trim().to_string();
                let target = target_s.trim().to_string();
                let body = after_sub.trim().to_string();
                if !var.is_empty() && !target.is_empty() && !body.is_empty() {
                    return Some(CalculusQuery::Limit { var, target, body });
                }
            }
        }
    }
    if let Some(inner) = strip_call(s, "lim") {
        let parts = split_top_level_commas(inner);
        if parts.len() == 3 {
            return Some(CalculusQuery::Limit {
                body: parts[0].trim().to_string(),
                var: parts[1].trim().to_string(),
                target: parts[2].trim().to_string(),
            });
        }
    }

    None
}

fn parse_latex_integral(mut rest: &str) -> Option<CalculusQuery> {
    let mut lower: Option<String> = None;
    let mut upper: Option<String> = None;

    for _ in 0..2 {
        rest = rest.trim();
        if let Some(after_us) = rest.strip_prefix('_') {
            let (grp, rem) = extract_braced_or_token(after_us)?;
            lower = Some(grp);
            rest = rem;
        } else if let Some(after_hat) = rest.strip_prefix('^') {
            let (grp, rem) = extract_braced_or_token(after_hat)?;
            upper = Some(grp);
            rest = rem;
        } else {
            break;
        }
    }

    let body_raw = rest.trim();
    if body_raw.is_empty() {
        return None;
    }

    // Extract trailing differential `dx`, `dt`, `du`, etc. (default `x` if omitted).
    let (body, var) = split_trailing_differential(body_raw);
    if body.is_empty() {
        return None;
    }

    match (lower, upper) {
        (Some(lo), Some(hi)) => Some(CalculusQuery::DefiniteIntegral {
            var,
            lower: lo,
            upper: hi,
            body,
        }),
        (None, None) => Some(CalculusQuery::IndefiniteIntegral { var, body }),
        _ => None,
    }
}

fn split_trailing_differential(s: &str) -> (String, String) {
    let trimmed = s.trim();
    // Look for trailing `d<single_letter>` optionally preceded by whitespace.
    let bytes = trimmed.as_bytes();
    if bytes.len() >= 2 {
        let last = bytes[bytes.len() - 1] as char;
        let prev = bytes[bytes.len() - 2] as char;
        if prev == 'd' && last.is_ascii_alphabetic() {
            let raw_before_d = &trimmed[..bytes.len() - 2];
            // Ensure `d` isn't part of an identifier like `mod` or `end` (check before trimming whitespace!).
            let valid_boundary = raw_before_d.is_empty()
                || !raw_before_d
                    .chars()
                    .last()
                    .is_some_and(|c| c.is_ascii_alphabetic());
            let before_d = raw_before_d.trim_end();
            if valid_boundary && !before_d.is_empty() {
                return (before_d.to_string(), last.to_string());
            }
        }
    }
    (trimmed.to_string(), "x".to_string())
}

fn strip_outer_parens(s: &str) -> &str {
    let s = s.trim();
    if let Some(inner) = s.strip_prefix(r"\left(").and_then(|t| t.strip_suffix(r"\right)")) {
        return inner.trim();
    }
    if s.starts_with('(') && s.ends_with(')') {
        let mut depth = 0i32;
        for (i, ch) in s.char_indices() {
            match ch {
                '(' => depth += 1,
                ')' => {
                    depth -= 1;
                    if depth == 0 && i < s.len() - 1 {
                        return s;
                    }
                }
                _ => {}
            }
        }
        return s[1..s.len() - 1].trim();
    }
    s
}

fn strip_call<'a>(s: &'a str, name: &str) -> Option<&'a str> {
    let rest = s.strip_prefix(name)?.trim();
    if rest.starts_with('(') && rest.ends_with(')') {
        Some(&rest[1..rest.len() - 1])
    } else {
        None
    }
}

fn split_top_level_commas(s: &str) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut depth = 0usize;
    let mut start = 0usize;
    for (idx, ch) in s.char_indices() {
        match ch {
            '(' | '{' | '[' => depth += 1,
            ')' | '}' | ']' => depth = depth.saturating_sub(1),
            ',' if depth == 0 => {
                parts.push(&s[start..idx]);
                start = idx + 1;
            }
            _ => {}
        }
    }
    parts.push(&s[start..]);
    parts
}

fn extract_braced(s: &str) -> Option<(String, &str)> {
    let s = s.trim_start();
    if !s.starts_with('{') {
        return None;
    }
    let mut depth = 0usize;
    for (idx, ch) in s.char_indices() {
        match ch {
            '{' => depth += 1,
            '}' => {
                depth -= 1;
                if depth == 0 {
                    return Some((s[1..idx].to_string(), &s[idx + 1..]));
                }
            }
            _ => {}
        }
    }
    None
}

fn extract_braced_or_token(s: &str) -> Option<(String, &str)> {
    let s = s.trim_start();
    if s.starts_with('{') {
        return extract_braced(s);
    }
    let mut end = 0usize;
    for (idx, ch) in s.char_indices() {
        if ch.is_whitespace() || ch == '^' || ch == '_' {
            break;
        }
        end = idx + ch.len_utf8();
    }
    if end == 0 {
        None
    } else {
        Some((s[..end].to_string(), &s[end..]))
    }
}

fn format_integrand_latex(expr: &Expr) -> String {
    if matches!(
        expr,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        }
    ) {
        format!(r"\left({}\right)", expr.to_latex())
    } else {
        expr.to_latex()
    }
}

/// Formats a [`CalculusQuery`] into clean KaTeX LaTeX for board card rendering.
#[must_use]
pub fn calculus_str_to_latex(input: &str) -> Option<String> {
    let q = parse_calculus_query(input)?;
    Some(match q {
        CalculusQuery::Derivative { var, body, .. } => {
            let b = parse_expr(&body).map_or(body, |e| e.to_latex());
            format!(r"\frac{{d}}{{d{var}}}\left({b}\right)")
        }
        CalculusQuery::IndefiniteIntegral { var, body } => {
            let b = parse_expr(&body).map_or(body, |e| format_integrand_latex(&e));
            format!(r"\int {b}\, d{var}")
        }
        CalculusQuery::DefiniteIntegral {
            var,
            lower,
            upper,
            body,
        } => {
            let lo = parse_expr(&lower).map_or(lower, |e| e.to_latex());
            let hi = parse_expr(&upper).map_or(upper, |e| e.to_latex());
            let b = parse_expr(&body).map_or(body, |e| format_integrand_latex(&e));
            format!(r"\int_{{{lo}}}^{{{hi}}} {b}\, d{var}")
        }
        CalculusQuery::Limit { var, target, body } => {
            let t = parse_infinity_target(&target)
                .map(|sign| {
                    if sign > 0 {
                        r"\infty".to_string()
                    } else {
                        r"-\infty".to_string()
                    }
                })
                .unwrap_or_else(|| parse_expr(&target).map_or(target, |e| e.to_latex()));
            let b = parse_expr(&body).map_or(body, |e| e.to_latex());
            format!(r"\lim_{{{var} \to {t}}} {b}")
        }
    })
}

// =============================================================================
// 1. ALGEBRAIC SIMPLIFIER
// =============================================================================

/// Recursively simplifies an [`Expr`] AST without losing exactness:
/// folds constants, cancels `0 + u`, `1 * u`, `0 * u`, `u^0`, `u^1`, double negations,
/// and combines like monomial terms (`a*x^k + b*x^k`).
#[must_use]
pub fn simplify_expr(expr: &Expr) -> Expr {
    let mut cur = simplify_once(expr);
    for _ in 0..4 {
        let next = simplify_once(&cur);
        if next == cur {
            break;
        }
        cur = next;
    }
    cur
}

fn simplify_once(expr: &Expr) -> Expr {
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Series { .. } => expr.clone(),
        Expr::Matrix(rows) => Expr::Matrix(
            rows.iter()
                .map(|r| r.iter().map(simplify_once).collect())
                .collect(),
        ),
        Expr::Call { name, args } => {
            let s_args: Vec<Expr> = args.iter().map(simplify_once).collect();
            let candidate = Expr::Call {
                name: name.clone(),
                args: s_args,
            };
            if candidate.referenced_vars().is_empty()
                && let Ok(v) = candidate.eval(&BTreeMap::new())
                && v.is_exact()
            {
                return Expr::Literal(v);
            }
            candidate
        }
        Expr::Unary { op, expr: inner } => {
            let s = simplify_once(inner);
            match op {
                UnaryOp::Pos => s,
                UnaryOp::Neg => match s {
                    Expr::Literal(v) => Expr::Literal(v.checked_neg()),
                    Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: dbl,
                    } => *dbl,
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left,
                        right,
                    } => {
                        if let Expr::Literal(c) = *left {
                            simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.checked_neg())),
                                right,
                            })
                        } else {
                            Expr::Unary {
                                op: UnaryOp::Neg,
                                expr: Box::new(Expr::Binary {
                                    op: BinaryOp::Mul,
                                    left,
                                    right,
                                }),
                            }
                        }
                    }
                    other => Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(other),
                    },
                },
            }
        }
        Expr::Binary { op, left, right } => {
            let l = simplify_once(left);
            let r = simplify_once(right);

            // Fold exact rational constants.
            if let (Expr::Literal(lv), Expr::Literal(rv)) = (&l, &r) {
                let folded = match op {
                    BinaryOp::Add => lv.checked_add(rv).ok(),
                    BinaryOp::Sub => lv.checked_sub(rv).ok(),
                    BinaryOp::Mul => lv.checked_mul(rv).ok(),
                    BinaryOp::Div => lv.checked_div(rv).ok(),
                    BinaryOp::Pow => lv.checked_pow(rv).ok(),
                };
                if let Some(v) = folded
                    && v.is_exact()
                {
                    return Expr::Literal(v);
                }
            }

            match op {
                BinaryOp::Add => {
                    if is_zero_lit(&l) {
                        return r;
                    }
                    if is_zero_lit(&r) {
                        return l;
                    }
                    // Turn `a + (-b)` into `a - b`.
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: inner,
                        });
                    }
                    if let Expr::Literal(ref rv) = r
                        && rv.is_negative()
                    {
                        return Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: Box::new(Expr::Literal(rv.abs())),
                        };
                    }
                    // Turn `a + (-c * u)` into `a - c * u`.
                    if let Expr::Binary {
                        op: BinaryOp::Mul,
                        left: mul_l,
                        right: mul_r,
                    } = &r
                        && let Expr::Literal(c) = mul_l.as_ref()
                        && c.is_negative()
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.abs())),
                                right: mul_r.clone(),
                            })),
                        });
                    }
                    // Combine like scaled terms: `c1*u + c2*u -> (c1+c2)*u`.
                    if let Some((c1, base1)) = split_const_factor(&l)
                        && let Some((c2, base2)) = split_const_factor(&r)
                        && base1 == base2
                    {
                        let sum = c1 + c2;
                        return scale_expr(sum, base1);
                    }
                    Expr::Binary {
                        op: BinaryOp::Add,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Sub => {
                    if is_zero_lit(&r) {
                        return l;
                    }
                    if is_zero_lit(&l) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(r),
                        });
                    }
                    if l == r {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Add,
                            left: Box::new(l),
                            right: inner,
                        });
                    }
                    if let Some((c1, base1)) = split_const_factor(&l)
                        && let Some((c2, base2)) = split_const_factor(&r)
                        && base1 == base2
                    {
                        let diff = c1 - c2;
                        return scale_expr(diff, base1);
                    }
                    Expr::Binary {
                        op: BinaryOp::Sub,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Mul => {
                    if is_zero_lit(&l) || is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if is_one_lit(&l) {
                        return r;
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_neg_one_lit(&l) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(r),
                        });
                    }
                    if is_neg_one_lit(&r) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(l),
                        });
                    }
                    // Put numeric constant on the left: `u * 3 -> 3 * u`.
                    if matches!(r, Expr::Literal(_)) && !matches!(l, Expr::Literal(_)) {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(r),
                            right: Box::new(l),
                        });
                    }
                    // Fold associative scalar: `c1 * (c2 * u) -> (c1*c2) * u`.
                    if let Expr::Literal(ExactValue::Rational(c1)) = &l
                        && let Expr::Binary {
                            op: BinaryOp::Mul,
                            left: inner_l,
                            right: inner_r,
                        } = &r
                        && let Expr::Literal(ExactValue::Rational(c2)) = inner_l.as_ref()
                    {
                        return scale_expr(c1 * c2, (**inner_r).clone());
                    }
                    // Lift scalar out of right-hand product: `u * (c * v) -> (c * u) * v`.
                    if !matches!(&l, Expr::Literal(_))
                        && let Expr::Binary {
                            op: BinaryOp::Mul,
                            left: inner_l,
                            right: inner_r,
                        } = &r
                        && let Expr::Literal(ExactValue::Rational(c)) = inner_l.as_ref()
                    {
                        let scaled_l = scale_expr(c.clone(), l);
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(scaled_l),
                            right: inner_r.clone(),
                        });
                    }
                    // Pull unary neg out of left or right factor: `(-u) * v -> -(u * v)`, `u * (-v) -> -(u * v)`.
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = l
                    {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: inner,
                                right: Box::new(r),
                            })),
                        });
                    }
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        if let Expr::Literal(c) = l {
                            return simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.checked_neg())),
                                right: inner,
                            });
                        }
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(l),
                                right: inner,
                            })),
                        });
                    }
                    // Combine same base powers: `x * x -> x^2`, `x^a * x^b -> x^(a+b)`.
                    if let (Some((b1, e1)), Some((b2, e2))) =
                        (split_rational_power(&l), split_rational_power(&r))
                        && b1 == b2
                    {
                        return power_expr(b1, e1 + e2);
                    }
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Div => {
                    if is_zero_lit(&l) && !is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_neg_one_lit(&r) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(l),
                        });
                    }
                    if l == r && !is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::one());
                    }
                    // `(c1 * u) / c2 -> (c1 / c2) * u`
                    if let Expr::Literal(ExactValue::Rational(c2)) = &r
                        && !c2.is_zero()
                        && let Some((c1, base)) = split_const_factor(&l)
                    {
                        return scale_expr(c1 / c2, base);
                    }
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Pow => {
                    if is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::one());
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_one_lit(&l) {
                        return Expr::Literal(ExactValue::one());
                    }
                    if is_zero_lit(&l)
                        && let Expr::Literal(ExactValue::Rational(rv)) = &r
                        && *rv > RBig::ZERO
                    {
                        return Expr::Literal(ExactValue::zero());
                    }
                    Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
            }
        }
    }
}

fn is_zero_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if v.is_zero())
}

fn is_one_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if *v == ExactValue::one())
}

fn is_neg_one_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if *v == ExactValue::from_int(-1))
}

fn split_const_factor(e: &Expr) -> Option<(RBig, Expr)> {
    match e {
        Expr::Literal(_) => None,
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (c, base) = split_const_factor(inner).unwrap_or((RBig::ONE, (**inner).clone()));
            Some((-c, base))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(c)) = left.as_ref() {
                Some((c.clone(), (**right).clone()))
            } else {
                Some((RBig::ONE, e.clone()))
            }
        }
        _ => Some((RBig::ONE, e.clone())),
    }
}

fn split_rational_power(e: &Expr) -> Option<(Expr, RBig)> {
    match e {
        Expr::Literal(_) => None,
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(exp)) = right.as_ref() {
                Some(((**left).clone(), exp.clone()))
            } else {
                None
            }
        }
        _ => Some((e.clone(), RBig::ONE)),
    }
}

fn scale_expr(c: RBig, base: Expr) -> Expr {
    if c.is_zero() {
        return Expr::Literal(ExactValue::zero());
    }
    if c == RBig::ONE {
        return base;
    }
    if c == RBig::from(-1) {
        return simplify_once(&Expr::Unary {
            op: UnaryOp::Neg,
            expr: Box::new(base),
        });
    }
    simplify_once(&Expr::Binary {
        op: BinaryOp::Mul,
        left: Box::new(Expr::Literal(ExactValue::Rational(c))),
        right: Box::new(base),
    })
}

fn power_expr(base: Expr, exp: RBig) -> Expr {
    if exp.is_zero() {
        return Expr::Literal(ExactValue::one());
    }
    if exp == RBig::ONE {
        return base;
    }
    simplify_once(&Expr::Binary {
        op: BinaryOp::Pow,
        left: Box::new(base),
        right: Box::new(Expr::Literal(ExactValue::Rational(exp))),
    })
}

// =============================================================================
// 2. SYMBOLIC DIFFERENTIATION
// =============================================================================

fn poly_div_rem(a: &[RBig], b: &[RBig]) -> Option<(Vec<RBig>, Vec<RBig>)> {
    let b = poly_trim(b.to_vec());
    if b.is_empty() {
        return None;
    }
    let mut rem = poly_trim(a.to_vec());
    let deg_b = b.len() - 1;
    let lead_b = b[deg_b].clone();
    if rem.len() < b.len() {
        return Some((Vec::new(), rem));
    }
    let mut quot = vec![RBig::ZERO; rem.len() - b.len() + 1];
    while rem.len() >= b.len() {
        let shift = rem.len() - b.len();
        let coeff = &rem[rem.len() - 1] / &lead_b;
        quot[shift] = coeff.clone();
        for (i, bc) in b.iter().enumerate() {
            let sub = &coeff * bc;
            rem[shift + i] = &rem[shift + i] - sub;
        }
        rem = poly_trim(rem);
    }
    Some((poly_trim(quot), rem))
}

fn poly_gcd(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let mut x = poly_trim(a.to_vec());
    let mut y = poly_trim(b.to_vec());
    for _ in 0..32 {
        if y.is_empty() {
            break;
        }
        let Some((_, r)) = poly_div_rem(&x, &y) else {
            break;
        };
        x = y;
        y = r;
    }
    if x.is_empty() {
        return vec![RBig::ONE];
    }
    let lead = x[x.len() - 1].clone();
    if !lead.is_zero() {
        for c in &mut x {
            *c = &*c / &lead;
        }
    }
    poly_trim(x)
}

/// Simplifies a rational polynomial quotient `num / den` in `var` using exact `RBig` polynomial
/// arithmetic and Euclidean GCD. Returns `Some((simplified_expr, did_cancel_factor))`.
fn simplify_rational_poly_quotient(num: &Expr, den: &Expr, var: &str) -> Option<(Expr, bool)> {
    let p = extract_poly_coeffs(num, var, 12)?;
    let q = extract_poly_coeffs(den, var, 12)?;
    if q.is_empty() {
        return None;
    }
    if p.is_empty() {
        return Some((Expr::Literal(ExactValue::zero()), false));
    }
    let g = poly_gcd(&p, &q);
    if g.len() > 1 {
        let (p_red, rem_p) = poly_div_rem(&p, &g)?;
        let (q_red, rem_q) = poly_div_rem(&q, &g)?;
        if !rem_p.is_empty() || !rem_q.is_empty() || q_red.is_empty() {
            return None;
        }
        if q_red.len() == 1 {
            let scale = RBig::ONE / &q_red[0];
            let p_scaled = poly_scale(&p_red, &scale);
            return Some((simplify_expr(&poly_to_expr(&p_scaled, var)), true));
        }
        let lead_q = q_red[q_red.len() - 1].clone();
        let (p_norm, q_norm) = if lead_q < RBig::ZERO {
            (poly_scale(&p_red, &RBig::from(-1)), poly_scale(&q_red, &RBig::from(-1)))
        } else {
            (p_red, q_red)
        };
        return Some((
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(poly_to_expr(&p_norm, var)),
                right: Box::new(poly_to_expr(&q_norm, var)),
            }),
            true,
        ));
    }
    // No common non-constant factor: still clean up unexpanded polynomial numerator while preserving
    // factored denominator (e.g. `(x - 1)^2`).
    let clean_num = poly_to_expr(&p, var);
    Some((
        simplify_expr(&Expr::Binary {
            op: BinaryOp::Div,
            left: Box::new(clean_num),
            right: Box::new(den.clone()),
        }),
        false,
    ))
}

/// Computes the exact simplified symbolic derivative `d(expr)/d(var)`.
pub fn differentiate_expr(expr: &Expr, var: &str) -> Result<Expr, MathError> {
    let raw = diff_raw(expr, var)?;
    let simplified = simplify_expr(&raw);
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &simplified
        && let Some((rat_simplified, _)) = simplify_rational_poly_quotient(left, right, var)
    {
        return Ok(rat_simplified);
    }
    Ok(simplified)
}

fn diff_raw(expr: &Expr, var: &str) -> Result<Expr, MathError> {
    if !expr.referenced_vars().contains(var) {
        return Ok(Expr::Literal(ExactValue::zero()));
    }

    match expr {
        Expr::Literal(_) => Ok(Expr::Literal(ExactValue::zero())),
        Expr::Var(name) => Ok(if name == var {
            Expr::Literal(ExactValue::one())
        } else {
            Expr::Literal(ExactValue::zero())
        }),
        Expr::Unary { op, expr: inner } => {
            let d = diff_raw(inner, var)?;
            Ok(match op {
                UnaryOp::Pos => d,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(d),
                },
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => Ok(Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(diff_raw(left, var)?),
                right: Box::new(diff_raw(right, var)?),
            }),
            BinaryOp::Sub => Ok(Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(diff_raw(left, var)?),
                right: Box::new(diff_raw(right, var)?),
            }),
            BinaryOp::Mul => {
                // Constant multiple shortcut keeps AST super clean.
                if !left.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(diff_raw(right, var)?),
                    });
                }
                if !right.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(diff_raw(left, var)?),
                        right: right.clone(),
                    });
                }
                // Product rule: u'v + uv'
                let du = diff_raw(left, var)?;
                let dv = diff_raw(right, var)?;
                Ok(Expr::Binary {
                    op: BinaryOp::Add,
                    left: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(du),
                        right: right.clone(),
                    }),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(dv),
                    }),
                })
            }
            BinaryOp::Div => {
                if !right.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(diff_raw(left, var)?),
                        right: right.clone(),
                    });
                }
                // Quotient rule: (u'v - uv') / v^2
                let du = diff_raw(left, var)?;
                let dv = diff_raw(right, var)?;
                let num = Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(du),
                        right: right.clone(),
                    }),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(dv),
                    }),
                };
                let den = Expr::Binary {
                    op: BinaryOp::Pow,
                    left: right.clone(),
                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                };
                Ok(Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(num),
                    right: Box::new(den),
                })
            }
            BinaryOp::Pow => {
                let l_has = left.referenced_vars().contains(var);
                let r_has = right.referenced_vars().contains(var);
                match (l_has, r_has) {
                    // Power + Chain rule: n * u^(n - 1) * u'
                    (true, false) => {
                        let du = diff_raw(left, var)?;
                        let exp_minus_1 = Expr::Binary {
                            op: BinaryOp::Sub,
                            left: right.clone(),
                            right: Box::new(Expr::Literal(ExactValue::one())),
                        };
                        let u_pow = Expr::Binary {
                            op: BinaryOp::Pow,
                            left: left.clone(),
                            right: Box::new(exp_minus_1),
                        };
                        Ok(Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: right.clone(),
                                right: Box::new(u_pow),
                            }),
                            right: Box::new(du),
                        })
                    }
                    // Exponential rule: a^v * ln(a) * v' (or e^v * v')
                    (false, true) => {
                        let dv = diff_raw(right, var)?;
                        let is_e = matches!(left.as_ref(), Expr::Var(n) if n == "e");
                        if is_e {
                            Ok(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(expr.clone()),
                                right: Box::new(dv),
                            })
                        } else {
                            let ln_a = Expr::Call {
                                name: "ln".to_string(),
                                args: vec![(**left).clone()],
                            };
                            Ok(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Binary {
                                    op: BinaryOp::Mul,
                                    left: Box::new(expr.clone()),
                                    right: Box::new(ln_a),
                                }),
                                right: Box::new(dv),
                            })
                        }
                    }
                    // General logarithmic differentiation: u^v * (v' ln(u) + v * u'/u)
                    (true, true) => {
                        let du = diff_raw(left, var)?;
                        let dv = diff_raw(right, var)?;
                        let term1 = Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(dv),
                            right: Box::new(Expr::Call {
                                name: "ln".to_string(),
                                args: vec![(**left).clone()],
                            }),
                        };
                        let term2 = Expr::Binary {
                            op: BinaryOp::Div,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: right.clone(),
                                right: Box::new(du),
                            }),
                            right: left.clone(),
                        };
                        Ok(Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(expr.clone()),
                            right: Box::new(Expr::Binary {
                                op: BinaryOp::Add,
                                left: Box::new(term1),
                                right: Box::new(term2),
                            }),
                        })
                    }
                    (false, false) => Ok(Expr::Literal(ExactValue::zero())),
                }
            }
        },
        Expr::Call { name, args } if args.len() == 1 => {
            let u = &args[0];
            let du = diff_raw(u, var)?;
            let outer_prime = match name.as_str() {
                "sin" => Expr::Call {
                    name: "cos".into(),
                    args: vec![u.clone()],
                },
                "cos" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Call {
                        name: "sin".into(),
                        args: vec![u.clone()],
                    }),
                },
                "tan" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        }),
                        right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                    }),
                },
                "exp" => Expr::Call {
                    name: "exp".into(),
                    args: vec![u.clone()],
                },
                "ln" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(u.clone()),
                },
                "log" | "log10" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(u.clone()),
                        right: Box::new(Expr::Call {
                            name: "ln".into(),
                            args: vec![Expr::Literal(ExactValue::from_int(10))],
                        }),
                    }),
                },
                "sqrt" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(Expr::Literal(ExactValue::from_int(2))),
                        right: Box::new(Expr::Call {
                            name: "sqrt".into(),
                            args: vec![u.clone()],
                        }),
                    }),
                },
                "asin" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Call {
                        name: "sqrt".into(),
                        args: vec![Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(Expr::Literal(ExactValue::one())),
                            right: Box::new(Expr::Binary {
                                op: BinaryOp::Pow,
                                left: Box::new(u.clone()),
                                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                            }),
                        }],
                    }),
                },
                "acos" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(Expr::Literal(ExactValue::one())),
                        right: Box::new(Expr::Call {
                            name: "sqrt".into(),
                            args: vec![Expr::Binary {
                                op: BinaryOp::Sub,
                                left: Box::new(Expr::Literal(ExactValue::one())),
                                right: Box::new(Expr::Binary {
                                    op: BinaryOp::Pow,
                                    left: Box::new(u.clone()),
                                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                                }),
                            }],
                        }),
                    }),
                },
                "atan" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Add,
                        left: Box::new(Expr::Literal(ExactValue::one())),
                        right: Box::new(Expr::Binary {
                            op: BinaryOp::Pow,
                            left: Box::new(u.clone()),
                            right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                        }),
                    }),
                },
                "abs" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(u.clone()),
                    right: Box::new(Expr::Call {
                        name: "abs".into(),
                        args: vec![u.clone()],
                    }),
                },
                _ => {
                    return Err(MathError::InvalidStepInput(format!(
                        "Turunan fungsi `{name}` belum didukung"
                    )));
                }
            };
            Ok(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(outer_prime),
                right: Box::new(du),
            })
        }
        _ => Err(MathError::InvalidStepInput(
            "Bentuk ekspresi ini belum mendukung turunan simbolik".to_string(),
        )),
    }
}

/// Identifies the top-level differentiation rule used for human-friendly step descriptions.
fn describe_diff_rule(expr: &Expr, var: &str) -> &'static str {
    if !expr.referenced_vars().contains(var) {
        return "Aturan konstanta: turunan konstanta adalah 0";
    }
    match expr {
        Expr::Var(_) => "Aturan variabel: turunan terhadap variabel sendiri adalah 1",
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } => "Aturan penjumlahan/pengurangan: turunkan tiap suku",
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if left.referenced_vars().contains(var) && right.referenced_vars().contains(var) {
                "Aturan perkalian: $(u \\cdot v)' = u' \\cdot v + u \\cdot v'$"
            } else {
                "Aturan pengali konstanta: $(c \\cdot u)' = c \\cdot u'$"
            }
        }
        Expr::Binary {
            op: BinaryOp::Div,
            right,
            ..
        } => {
            if right.referenced_vars().contains(var) {
                "Aturan pembagian: $\\left(\\frac{u}{v}\\right)' = \\frac{u' \\cdot v - u \\cdot v'}{v^{2}}$"
            } else {
                "Aturan pembagi konstanta"
            }
        }
        Expr::Binary {
            op: BinaryOp::Pow, ..
        } => "Aturan pangkat dan rantai: $(u^{n})' = n u^{n-1} \\cdot u'$",
        Expr::Call { .. } => "Aturan turunan fungsi dan rantai: $(f(u))' = f'(u) \\cdot u'$",
        _ => "Turunkan ekspresi secara simbolik",
    }
}

// =============================================================================
// 3. EXACT ANTIDERIVATIVE & ADAPTIVE GAUSS-KRONROD DEFINITE INTEGRAL
// =============================================================================

/// Computes an exact symbolic antiderivative `F(var)` such that `F'(var) = expr`,
/// covering direct rules, inverse trig (`arctan`/`arcsin`), `u`-substitution, and
/// tabular integration by parts (all non-trivial results verified by FTC `d/dx(F) = f`).
#[must_use]
pub fn antiderivative_expr(expr: &Expr, var: &str) -> Option<Expr> {
    antiderivative_with_plan(expr, var).map(|(res, _)| res)
}

#[derive(Debug, Clone)]
struct ByPartsRow {
    sign_positive: bool,
    u_deriv: Expr,
    v_integ: Expr,
}

#[derive(Debug, Clone)]
enum AntiderivPlan {
    Direct,
    InverseTrig {
        kind: &'static str,
    },
    Substitution {
        sub_var: String,
        u_expr: Expr,
        du_expr: Expr,
        integrand_in_u: Expr,
        antideriv_in_u: Expr,
    },
    ByParts {
        u_expr: Expr,
        dv_expr: Expr,
        du_expr: Expr,
        v_expr: Expr,
        v_du_expr: Expr,
        tabular_rows: Vec<ByPartsRow>,
    },
}

/// Test sample points (including narrow `(-0.5, 0.5)` points for `arcsin` domains).
const FTC_TEST_XS: [f64; 12] = [
    0.13, 0.29, 0.41, 0.73, 1.19, 1.61, 2.09, -0.17, -0.31, -0.43, -0.89, -1.37,
];

/// Verifies `d/d(var)[candidate] == integrand` numerically across multiple sample points
/// so no invalid antiderivative can ever be returned.
fn verify_antiderivative_ftc(integrand: &Expr, candidate: &Expr, var: &str) -> bool {
    let Ok(df) = differentiate_expr(candidate, var) else {
        return false;
    };
    let empty = BTreeMap::new();
    with_angle_unit(AngleUnit::Rad, || {
        let mut valid = 0usize;
        for x in FTC_TEST_XS {
            let fx = integrand.eval_f64(var, x, &empty);
            if !fx.is_finite() || fx.abs() > 1e12 {
                continue;
            }
            let dfx = df.eval_f64(var, x, &empty);
            if !dfx.is_finite() {
                return false;
            }
            let tol = 1e-6 * (1.0 + fx.abs());
            if (dfx - fx).abs() > tol {
                return false;
            }
            valid += 1;
        }
        valid >= 3
    })
}

fn snap_to_small_rational(v: f64) -> Option<RBig> {
    if !v.is_finite() || v.abs() < 1e-12 || v.abs() > 1e9 {
        return None;
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-10 {
        return Some(RBig::from(rounded as i64));
    }
    for den in 2i64..=240 {
        let scaled = v * (den as f64);
        let num = scaled.round();
        if (scaled - num).abs() < 1e-9 * (den as f64) && num.abs() < 1e12 {
            return Some(RBig::from_parts((num as i64).into(), (den as u64).into()));
        }
    }
    None
}

fn poly_trim(mut coeffs: Vec<RBig>) -> Vec<RBig> {
    while coeffs.last().is_some_and(RBig::is_zero) {
        coeffs.pop();
    }
    coeffs
}

fn poly_add(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let n = a.len().max(b.len());
    let mut out = vec![RBig::ZERO; n];
    for (i, v) in a.iter().enumerate() {
        out[i] += v;
    }
    for (i, v) in b.iter().enumerate() {
        out[i] += v;
    }
    poly_trim(out)
}

fn poly_scale(a: &[RBig], s: &RBig) -> Vec<RBig> {
    if s.is_zero() {
        return Vec::new();
    }
    poly_trim(a.iter().map(|c| c * s).collect())
}

fn poly_mul(a: &[RBig], b: &[RBig], max_deg: usize) -> Option<Vec<RBig>> {
    if a.is_empty() || b.is_empty() {
        return Some(Vec::new());
    }
    let deg = (a.len() - 1) + (b.len() - 1);
    if deg > max_deg {
        return None;
    }
    let mut out = vec![RBig::ZERO; deg + 1];
    for (i, ca) in a.iter().enumerate() {
        if ca.is_zero() {
            continue;
        }
        for (j, cb) in b.iter().enumerate() {
            if !cb.is_zero() {
                out[i + j] += ca * cb;
            }
        }
    }
    Some(poly_trim(out))
}

fn poly_derivative(coeffs: &[RBig]) -> Vec<RBig> {
    if coeffs.len() <= 1 {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(coeffs.len() - 1);
    for (k, c) in coeffs.iter().enumerate().skip(1) {
        out.push(c * RBig::from(k as i64));
    }
    poly_trim(out)
}

/// Extracts exact rational polynomial coefficients `[c_0, c_1, ..., c_d]` in `var` up to `max_deg`.
fn extract_poly_coeffs(expr: &Expr, var: &str, max_deg: usize) -> Option<Vec<RBig>> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => {
            if r.is_zero() {
                Some(Vec::new())
            } else {
                Some(vec![r.clone()])
            }
        }
        Expr::Var(n) if n == var => Some(vec![RBig::ZERO, RBig::ONE]),
        Expr::Unary { op, expr: inner } => {
            let p = extract_poly_coeffs(inner, var, max_deg)?;
            Some(match op {
                UnaryOp::Pos => p,
                UnaryOp::Neg => p.into_iter().map(|c| -c).collect(),
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                Some(poly_add(&l, &r))
            }
            BinaryOp::Sub => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                let neg_r: Vec<RBig> = r.into_iter().map(|c| -c).collect();
                Some(poly_add(&l, &neg_r))
            }
            BinaryOp::Mul => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                poly_mul(&l, &r, max_deg)
            }
            BinaryOp::Div => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, 0)?;
                if r.len() != 1 || r[0].is_zero() {
                    return None;
                }
                let inv = RBig::ONE / &r[0];
                Some(poly_scale(&l, &inv))
            }
            BinaryOp::Pow => {
                let base = extract_poly_coeffs(left, var, max_deg)?;
                let Expr::Literal(ExactValue::Rational(exp_r)) = right.as_ref() else {
                    return None;
                };
                if !exp_r.denominator().is_one() || *exp_r < RBig::ZERO {
                    return None;
                }
                let exp_u: usize = exp_r.numerator().try_into().ok()?;
                if exp_u > max_deg {
                    return None;
                }
                let mut acc = vec![RBig::ONE];
                for _ in 0..exp_u {
                    acc = poly_mul(&acc, &base, max_deg)?;
                }
                Some(acc)
            }
        },
        _ => None,
    }
}

/// Converts polynomial coefficients `[c_0, c_1, ..., c_d]` into a clean descending-degree AST.
fn poly_to_expr(coeffs: &[RBig], var: &str) -> Expr {
    let trimmed = poly_trim(coeffs.to_vec());
    if trimmed.is_empty() {
        return Expr::Literal(ExactValue::zero());
    }
    let mut acc: Option<Expr> = None;
    for (k, c) in trimmed.iter().enumerate().rev() {
        if c.is_zero() {
            continue;
        }
        let is_neg = *c < RBig::ZERO;
        let abs_c = if is_neg { -c.clone() } else { c.clone() };
        let term = if k == 0 {
            Expr::Literal(ExactValue::Rational(abs_c))
        } else {
            let xk = power_expr(Expr::Var(var.to_string()), RBig::from(k as i64));
            scale_expr(abs_c, xk)
        };
        acc = Some(match acc {
            None => {
                if is_neg {
                    simplify_once(&Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(term),
                    })
                } else {
                    term
                }
            }
            Some(prev) => Expr::Binary {
                op: if is_neg { BinaryOp::Sub } else { BinaryOp::Add },
                left: Box::new(prev),
                right: Box::new(term),
            },
        });
    }
    acc.unwrap_or_else(|| Expr::Literal(ExactValue::zero()))
}

fn antiderivative_with_plan(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let s = simplify_expr(expr);
    antideriv_plan_inner(&s, var).map(|(res, plan)| {
        let simplified = simplify_expr(&res);
        let (stripped, _) = strip_positive_ln_abs(&simplified, var);
        (stripped, plan)
    })
}

fn antideriv_plan_inner(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    // 1. Direct elementary & inverse-trig antiderivatives.
    if let Some((f, plan)) = antideriv_direct(expr, var) {
        return Some((f, plan));
    }

    // 2. Tabular integration by parts (handles `(x^2 + 1) * e^(2x)`, `x * sin(x)`, `x * ln(x)`, etc.).
    if let Some(res) = try_integration_by_parts(expr, var) {
        return Some(res);
    }

    // 3. General `u`-substitution (handles `8x / sqrt(x^2 + 5)`, `x * sin(x^2)`, `sin^2(x)*cos(x)`, etc.).
    if let Some(res) = try_u_substitution(expr, var) {
        return Some(res);
    }

    // 4. Linearity recursion: pull out negation, sums/differences, or constant factors.
    match expr {
        Expr::Unary { op, expr: inner } => {
            let (f, _plan) = antideriv_plan_inner(inner, var)?;
            let signed = match op {
                UnaryOp::Pos => f,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(f),
                },
            };
            Some((signed, AntiderivPlan::Direct))
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            left,
            right,
        } => {
            let (fl, _pl) = antideriv_plan_inner(left, var)?;
            let (fr, _pr) = antideriv_plan_inner(right, var)?;
            Some((
                Expr::Binary {
                    op: match expr {
                        Expr::Binary { op, .. } => *op,
                        _ => BinaryOp::Add,
                    },
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                AntiderivPlan::Direct,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if !left.referenced_vars().contains(var) {
                let (f, _plan) = antideriv_plan_inner(right, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(f),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            if !right.referenced_vars().contains(var) {
                let (f, _plan) = antideriv_plan_inner(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: right.clone(),
                        right: Box::new(f),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } if !right.referenced_vars().contains(var) => {
            let (f, _plan) = antideriv_plan_inner(left, var)?;
            Some((
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(f),
                    right: right.clone(),
                },
                AntiderivPlan::Direct,
            ))
        }
        _ => None,
    }
}

/// Conservative exact positivity predicate over all real values of `var`.
/// Returns `true` only when `expr > 0` holds for every real `var` without unknown parameters.
pub fn is_strictly_positive_real(expr: &Expr, var: &str) -> bool {
    if !only_known_real_vars(expr, var) {
        return false;
    }

    if let Some(coeffs) = extract_poly_coeffs(expr, var, 12) {
        let deg = coeffs.len().saturating_sub(1);
        match deg {
            0 => return coeffs.first().is_some_and(|c| *c > RBig::ZERO),
            1 => return false,
            2 => {
                let c = &coeffs[0];
                let b = &coeffs[1];
                let a = &coeffs[2];
                let disc = b * b - RBig::from(4) * a * c;
                return *a > RBig::ZERO && disc < RBig::ZERO;
            }
            _ => {
                if coeffs[0] > RBig::ZERO
                    && coeffs
                        .iter()
                        .enumerate()
                        .all(|(k, c)| if k % 2 == 1 { c.is_zero() } else { *c >= RBig::ZERO })
                {
                    return true;
                }
            }
        }
    }

    match expr {
        Expr::Literal(ExactValue::Rational(r)) => *r > RBig::ZERO,
        Expr::Var(v) if v == "e" || v == "pi" => true,
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => is_strictly_positive_real(inner, var),
        Expr::Call { name, args } if name == "exp" && args.len() == 1 => {
            only_known_real_vars(&args[0], var)
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if matches!(left.as_ref(), Expr::Var(v) if v == "e") {
                return only_known_real_vars(right, var);
            }
            is_strictly_positive_real(left, var) && only_known_real_vars(right, var)
        }
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            (is_strictly_positive_real(left, var) && is_nonnegative_real(right, var))
                || (is_nonnegative_real(left, var) && is_strictly_positive_real(right, var))
        }
        Expr::Binary {
            op: BinaryOp::Mul | BinaryOp::Div,
            left,
            right,
        } => is_strictly_positive_real(left, var) && is_strictly_positive_real(right, var),
        _ => false,
    }
}

fn only_known_real_vars(expr: &Expr, var: &str) -> bool {
    expr.referenced_vars()
        .iter()
        .all(|v| v == var || v == "e" || v == "pi")
}

fn is_nonnegative_real(expr: &Expr, var: &str) -> bool {
    if is_strictly_positive_real(expr, var) {
        return true;
    }
    if !only_known_real_vars(expr, var) {
        return false;
    }
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => *r >= RBig::ZERO,
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => is_nonnegative_real(inner, var),
        Expr::Call { name, args }
            if matches!(name.as_str(), "abs" | "sqrt") && args.len() == 1 =>
        {
            only_known_real_vars(&args[0], var)
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(r)) = right.as_ref()
                && r.denominator().is_one()
                && let Ok(k) = u32::try_from(r.numerator().clone())
                && k >= 2
                && k % 2 == 0
            {
                return only_known_real_vars(left, var);
            }
            false
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Mul,
            left,
            right,
        } => is_nonnegative_real(left, var) && is_nonnegative_real(right, var),
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => is_nonnegative_real(left, var) && is_strictly_positive_real(right, var),
        _ => false,
    }
}

/// Removes `abs(...)` inside `ln(abs(u))` whenever `u` is provably strictly positive for all real
/// `var`, returning the simplified AST along with the first strictly positive argument found.
fn strip_positive_ln_abs(expr: &Expr, var: &str) -> (Expr, Option<Expr>) {
    match expr {
        Expr::Call { name, args } if name == "ln" && args.len() == 1 => {
            if let Expr::Call {
                name: inner_name,
                args: inner_args,
            } = &args[0]
                && inner_name == "abs"
                && inner_args.len() == 1
                && is_strictly_positive_real(&inner_args[0], var)
            {
                let pos = inner_args[0].clone();
                return (
                    Expr::Call {
                        name: "ln".into(),
                        args: vec![pos.clone()],
                    },
                    Some(pos),
                );
            }
            let (new_arg, found) = strip_positive_ln_abs(&args[0], var);
            (
                Expr::Call {
                    name: name.clone(),
                    args: vec![new_arg],
                },
                found,
            )
        }
        Expr::Unary { op, expr: inner } => {
            let (new_inner, found) = strip_positive_ln_abs(inner, var);
            (
                Expr::Unary {
                    op: *op,
                    expr: Box::new(new_inner),
                },
                found,
            )
        }
        Expr::Binary { op, left, right } => {
            let (nl, fl) = strip_positive_ln_abs(left, var);
            let (nr, fr) = strip_positive_ln_abs(right, var);
            (
                Expr::Binary {
                    op: *op,
                    left: Box::new(nl),
                    right: Box::new(nr),
                },
                fl.or(fr),
            )
        }
        Expr::Call { name, args } => {
            let mut found = None;
            let new_args = args
                .iter()
                .map(|a| {
                    let (na, fa) = strip_positive_ln_abs(a, var);
                    if found.is_none() {
                        found = fa;
                    }
                    na
                })
                .collect();
            (
                Expr::Call {
                    name: name.clone(),
                    args: new_args,
                },
                found,
            )
        }
        _ => (expr.clone(), None),
    }
}

fn exact_sqrt_expr(r: RBig) -> Option<Expr> {
    if r <= RBig::ZERO {
        return None;
    }
    let val = ExactValue::Rational(r.clone()).checked_sqrt().ok()?;
    if matches!(val, ExactValue::Rational(_)) {
        Some(Expr::Literal(val))
    } else {
        Some(Expr::Call {
            name: "sqrt".into(),
            args: vec![Expr::Literal(ExactValue::Rational(r))],
        })
    }
}

fn antideriv_direct(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    if !expr.referenced_vars().contains(var) {
        return Some((
            Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(expr.clone()),
                right: Box::new(Expr::Var(var.to_string())),
            },
            AntiderivPlan::Direct,
        ));
    }

    match expr {
        Expr::Var(name) if name == var => Some((
            Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Binary {
                    op: BinaryOp::Pow,
                    left: Box::new(Expr::Var(var.to_string())),
                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                }),
                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
            },
            AntiderivPlan::Direct,
        )),
        Expr::Unary { op, expr: inner } => {
            let (f, plan) = antideriv_direct(inner, var)?;
            let out = match op {
                UnaryOp::Pos => f,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(f),
                },
            };
            Some((out, plan))
        }
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            let (fl, pl) = antideriv_direct(left, var)?;
            let (fr, pr) = antideriv_direct(right, var)?;
            let plan = if !matches!(pl, AntiderivPlan::Direct) {
                pl
            } else {
                pr
            };
            Some((
                Expr::Binary {
                    op: BinaryOp::Add,
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                plan,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            let (fl, pl) = antideriv_direct(left, var)?;
            let (fr, pr) = antideriv_direct(right, var)?;
            let plan = if !matches!(pl, AntiderivPlan::Direct) {
                pl
            } else {
                pr
            };
            Some((
                Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                plan,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if !left.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(right, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(f),
                    },
                    plan,
                ));
            }
            if !right.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: right.clone(),
                        right: Box::new(f),
                    },
                    plan,
                ));
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            if !right.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(f),
                        right: right.clone(),
                    },
                    plan,
                ));
            }
            if !left.referenced_vars().contains(var) {
                // c / (a*x + b) -> (c/a) * ln(|a*x + b|)
                if let Some((a, _b)) = extract_linear_arg(right, var)
                    && !a.is_zero()
                {
                    let ln_abs = Expr::Call {
                        name: "ln".into(),
                        args: vec![Expr::Call {
                            name: "abs".into(),
                            args: vec![(**right).clone()],
                        }],
                    };
                    return Some((
                        Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Div,
                                left: left.clone(),
                                right: Box::new(Expr::Literal(ExactValue::Rational(a))),
                            }),
                            right: Box::new(ln_abs),
                        },
                        AntiderivPlan::Direct,
                    ));
                }
                // c / x^n -> c * x^(-n)
                if let Expr::Binary {
                    op: BinaryOp::Pow,
                    left: base,
                    right: exp,
                } = right.as_ref()
                    && matches!(base.as_ref(), Expr::Var(n) if n == var)
                    && let Expr::Literal(ExactValue::Rational(n)) = exp.as_ref()
                {
                    let neg_n = -n.clone();
                    let rew = Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(Expr::Binary {
                            op: BinaryOp::Pow,
                            left: base.clone(),
                            right: Box::new(Expr::Literal(ExactValue::Rational(neg_n))),
                        }),
                    };
                    return antideriv_direct(&rew, var);
                }
                // c / (a*x^2 + b) -> (c / sqrt(a*b)) * atan(sqrt(a/b) * x)  (when a*b > 0)
                if let Some(q) = extract_poly_coeffs(right, var, 2)
                    && q.len() == 3
                    && q[1].is_zero()
                    && !q[0].is_zero()
                    && !q[2].is_zero()
                {
                    let same_sign = (q[0] > RBig::ZERO && q[2] > RBig::ZERO)
                        || (q[0] < RBig::ZERO && q[2] < RBig::ZERO);
                    if same_sign {
                        let neg = q[0] < RBig::ZERO;
                        let b = if neg { -q[0].clone() } else { q[0].clone() };
                        let a = if neg { -q[2].clone() } else { q[2].clone() };
                        if let (Some(sqrt_ab), Some(sqrt_a_over_b)) =
                            (exact_sqrt_expr(&a * &b), exact_sqrt_expr(&a / &b))
                        {
                            let num_c = if neg {
                                Expr::Unary {
                                    op: UnaryOp::Neg,
                                    expr: left.clone(),
                                }
                            } else {
                                (**left).clone()
                            };
                            let arg = Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(sqrt_a_over_b),
                                right: Box::new(Expr::Var(var.to_string())),
                            };
                            let cand = simplify_expr(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Binary {
                                    op: BinaryOp::Div,
                                    left: Box::new(num_c),
                                    right: Box::new(sqrt_ab),
                                }),
                                right: Box::new(Expr::Call {
                                    name: "atan".into(),
                                    args: vec![arg],
                                }),
                            });
                            if verify_antiderivative_ftc(expr, &cand, var) {
                                return Some((cand, AntiderivPlan::InverseTrig { kind: "arctan" }));
                            }
                        }
                    }
                }
                // c / sqrt(b - a*x^2) -> (c / sqrt(a)) * asin(sqrt(a/b) * x)  (when a > 0, b > 0)
                if let Expr::Call { name, args } = right.as_ref()
                    && name == "sqrt"
                    && args.len() == 1
                    && let Some(q) = extract_poly_coeffs(&args[0], var, 2)
                    && q.len() == 3
                    && q[1].is_zero()
                    && q[0] > RBig::ZERO
                    && q[2] < RBig::ZERO
                {
                    let b = q[0].clone();
                    let a = -q[2].clone();
                    if let (Some(sqrt_a), Some(sqrt_a_over_b)) =
                        (exact_sqrt_expr(a.clone()), exact_sqrt_expr(&a / &b))
                    {
                        let arg = Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(sqrt_a_over_b),
                            right: Box::new(Expr::Var(var.to_string())),
                        };
                        let cand = simplify_expr(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Div,
                                left: left.clone(),
                                right: Box::new(sqrt_a),
                            }),
                            right: Box::new(Expr::Call {
                                name: "asin".into(),
                                args: vec![arg],
                            }),
                        });
                        if verify_antiderivative_ftc(expr, &cand, var) {
                            return Some((cand, AntiderivPlan::InverseTrig { kind: "arcsin" }));
                        }
                    }
                }
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            // (a*x + b)^n -> (a*x + b)^(n+1) / (a*(n+1))  (for n != -1)
            if let Some((a, _b)) = extract_linear_arg(left, var)
                && !a.is_zero()
                && let Expr::Literal(ExactValue::Rational(n)) = right.as_ref()
            {
                let np1 = n + RBig::ONE;
                if np1.is_zero() {
                    let ln_abs = Expr::Call {
                        name: "ln".into(),
                        args: vec![Expr::Call {
                            name: "abs".into(),
                            args: vec![(**left).clone()],
                        }],
                    };
                    return Some((scale_expr(RBig::ONE / a, ln_abs), AntiderivPlan::Direct));
                }
                let denom = a * &np1;
                let pow_term = Expr::Binary {
                    op: BinaryOp::Pow,
                    left: left.clone(),
                    right: Box::new(Expr::Literal(ExactValue::Rational(np1))),
                };
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(pow_term),
                        right: Box::new(Expr::Literal(ExactValue::Rational(denom))),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            // e^(a*x + b) -> (1/a) * e^(a*x + b)
            if matches!(left.as_ref(), Expr::Var(v) if v == "e")
                && let Some((a, _b)) = extract_linear_arg(right, var)
                && !a.is_zero()
            {
                return Some((
                    scale_expr(RBig::ONE / a, expr.clone()),
                    AntiderivPlan::Direct,
                ));
            }
            None
        }
        Expr::Call { name, args } if args.len() == 1 => {
            let u = &args[0];
            let (a, _b) = extract_linear_arg(u, var)?;
            if a.is_zero() {
                return None;
            }
            let inv_a = RBig::ONE / a;
            match name.as_str() {
                "sin" => Some((
                    scale_expr(
                        -inv_a,
                        Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "cos" => Some((
                    scale_expr(
                        inv_a,
                        Expr::Call {
                            name: "sin".into(),
                            args: vec![u.clone()],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "tan" => Some((
                    scale_expr(
                        -inv_a,
                        Expr::Call {
                            name: "ln".into(),
                            args: vec![Expr::Call {
                                name: "abs".into(),
                                args: vec![Expr::Call {
                                    name: "cos".into(),
                                    args: vec![u.clone()],
                                }],
                            }],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "exp" => Some((scale_expr(inv_a, expr.clone()), AntiderivPlan::Direct)),
                "sqrt" => {
                    // sqrt(ax+b) = (ax+b)^(1/2)
                    let half = RBig::from_parts(1u8.into(), 2u8.into());
                    let rew = Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(u.clone()),
                        right: Box::new(Expr::Literal(ExactValue::Rational(half))),
                    };
                    antideriv_direct(&rew, var)
                }
                _ => None,
            }
        }
        _ => None,
    }
}

/// Flattens top-level multiplications, unary negations, and divisions by rational constants
/// into `(scalar_multiplier, factors)`.
fn flatten_product_factors(expr: &Expr) -> (RBig, Vec<Expr>) {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => (r.clone(), Vec::new()),
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => flatten_product_factors(inner),
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (s, fs) = flatten_product_factors(inner);
            (-s, fs)
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let (sl, mut fl) = flatten_product_factors(left);
            let (sr, fr) = flatten_product_factors(right);
            fl.extend(fr);
            (sl * sr, fl)
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(r)) = right.as_ref()
                && !r.is_zero()
            {
                let (sl, fl) = flatten_product_factors(left);
                return (sl / r, fl);
            }
            (RBig::ONE, vec![expr.clone()])
        }
        _ => (RBig::ONE, vec![expr.clone()]),
    }
}

/// Tabular Integration by Parts (DI method) for `P(x) * dv(x)` where `P(x)` is a polynomial
/// (degree <= 6) and `dv(x)` is `e^(ax+b)`, `exp(ax+b)`, `sin(ax+b)`, `cos(ax+b)`, or `ln(ax+b)`.
fn try_integration_by_parts(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let (scalar, factors) = flatten_product_factors(expr);
    if scalar.is_zero() || factors.is_empty() {
        return None;
    }

    // Partition factors into polynomial factors and exactly one transcendental factor.
    let mut poly = vec![scalar];
    let mut special: Option<Expr> = None;

    for f in factors {
        if let Some(pf) = extract_poly_coeffs(&f, var, 6) {
            poly = poly_mul(&poly, &pf, 6)?;
        } else if special.is_none() {
            special = Some(f);
        } else {
            return None;
        }
    }

    let special = special?;

    // Standalone `c * ln(a*x + b)` via LIATE (`u = ln(a*x + b)`, `dv = c dx`).
    if poly.len() == 1
        && let Expr::Call { name, args } = &special
        && name == "ln"
        && args.len() == 1
        && let Some((a, b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
    {
        let c = poly[0].clone();
        let dv_expr = Expr::Literal(ExactValue::Rational(c.clone()));
        let du_expr = if b.is_zero() {
            Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(Expr::Var(var.to_string())),
            }
        } else {
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::Rational(a.clone()))),
                right: Box::new(args[0].clone()),
            })
        };
        let v_expr = if b.is_zero() {
            scale_expr(c.clone(), Expr::Var(var.to_string()))
        } else {
            poly_to_expr(&[&c * &b / &a, c.clone()], var)
        };
        let v_du_expr = Expr::Literal(ExactValue::Rational(c.clone()));
        let uv_term = Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(v_expr.clone()),
            right: Box::new(special.clone()),
        };
        let rem_term = scale_expr(c, Expr::Var(var.to_string()));
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Sub,
            left: Box::new(uv_term),
            right: Box::new(rem_term),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: special,
                    dv_expr,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows: Vec::new(),
                },
            ));
        }
    }

    // Require a non-constant polynomial factor for all other ByParts families.
    if poly.len() <= 1 {
        return None;
    }

    let poly_expr = poly_to_expr(&poly, var);

    // Case A: `P(x) * e^(a*x + b)` or `P(x) * exp(a*x + b)`
    let exp_arg = match &special {
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } if matches!(left.as_ref(), Expr::Var(v) if v == "e") => Some(right.as_ref()),
        Expr::Call { name, args } if name == "exp" && args.len() == 1 => Some(&args[0]),
        _ => None,
    };
    if let Some(arg) = exp_arg
        && let Some((a, _b)) = extract_linear_arg(arg, var)
        && !a.is_zero()
    {
        let inv_a = RBig::ONE / &a;
        let mut q = Vec::new();
        let mut cur_p = poly.clone();
        let mut factor = inv_a.clone(); // (-1)^k / a^(k+1)
        let mut inv_a_pow = inv_a.clone();
        let mut sign_pos = true;
        let mut tabular_rows = Vec::new();

        while !cur_p.is_empty() {
            let u_deriv = poly_to_expr(&cur_p, var);
            let v_integ = simplify_expr(&scale_expr(inv_a_pow.clone(), special.clone()));
            tabular_rows.push(ByPartsRow {
                sign_positive: sign_pos,
                u_deriv,
                v_integ,
            });
            let term = poly_scale(&cur_p, &factor);
            q = poly_add(&q, &term);
            cur_p = poly_derivative(&cur_p);
            factor = -&factor * &inv_a;
            inv_a_pow *= &inv_a;
            sign_pos = !sign_pos;
        }
        let q_expr = poly_to_expr(&q, var);
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(q_expr),
            right: Box::new(special.clone()),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = poly_to_expr(&poly_derivative(&poly), var);
            let v_expr = simplify_expr(&scale_expr(inv_a, special.clone()));
            let v_du_expr = simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(du_expr.clone()),
                right: Box::new(v_expr.clone()),
            });
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: poly_expr,
                    dv_expr: special,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows,
                },
            ));
        }
    }

    // Case B: `P(x) * sin(a*x + b)` or `P(x) * cos(a*x + b)`
    if let Expr::Call { name, args } = &special
        && matches!(name.as_str(), "sin" | "cos")
        && args.len() == 1
        && let Some((a, _b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
    {
        let u_arg = args[0].clone();
        let inv_a = RBig::ONE / &a;
        let mut q_sin: Vec<RBig> = Vec::new();
        let mut q_cos: Vec<RBig> = Vec::new();
        let mut cur_p = poly.clone();
        let mut is_sin = name == "sin";
        let mut v_sign = RBig::ONE;
        let mut di_sign = RBig::ONE;
        let mut inv_a_pow = RBig::ONE;
        let mut sign_pos = true;
        let mut tabular_rows = Vec::new();

        while !cur_p.is_empty() {
            // One integration step on current trig function:
            // int(sin) = -cos, int(cos) = +sin.
            if is_sin {
                is_sin = false;
                v_sign = -v_sign;
            } else {
                is_sin = true;
            }
            inv_a_pow *= &inv_a;
            let v_call = Expr::Call {
                name: if is_sin { "sin" } else { "cos" }.into(),
                args: vec![u_arg.clone()],
            };
            let v_integ = simplify_expr(&scale_expr(&v_sign * &inv_a_pow, v_call));
            tabular_rows.push(ByPartsRow {
                sign_positive: sign_pos,
                u_deriv: poly_to_expr(&cur_p, var),
                v_integ,
            });
            let coeff = &di_sign * &v_sign * &inv_a_pow;
            let scaled = poly_scale(&cur_p, &coeff);
            if is_sin {
                q_sin = poly_add(&q_sin, &scaled);
            } else {
                q_cos = poly_add(&q_cos, &scaled);
            }
            cur_p = poly_derivative(&cur_p);
            di_sign = -di_sign;
            sign_pos = !sign_pos;
        }

        let sin_part = if q_sin.is_empty() {
            None
        } else {
            Some(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(poly_to_expr(&q_sin, var)),
                right: Box::new(Expr::Call {
                    name: "sin".into(),
                    args: vec![u_arg.clone()],
                }),
            })
        };
        let cos_part = if q_cos.is_empty() {
            None
        } else {
            Some(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(poly_to_expr(&q_cos, var)),
                right: Box::new(Expr::Call {
                    name: "cos".into(),
                    args: vec![u_arg],
                }),
            })
        };
        let combined = match (sin_part, cos_part) {
            (Some(s), Some(c)) => Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(s),
                right: Box::new(c),
            },
            (Some(s), None) => s,
            (None, Some(c)) => c,
            (None, None) => return None,
        };
        let cand = simplify_expr(&combined);
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = poly_to_expr(&poly_derivative(&poly), var);
            let v_expr = tabular_rows[0].v_integ.clone();
            let v_du_expr = simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(du_expr.clone()),
                right: Box::new(v_expr.clone()),
            });
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: poly_expr,
                    dv_expr: special,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows,
                },
            ));
        }
    }

    // Case C: `P(x) * ln(a*x)` (LIATE: `u = ln(a*x)`, `dv = P(x) dx`)
    if let Expr::Call { name, args } = &special
        && name == "ln"
        && args.len() == 1
        && let Some((a, b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
        && b.is_zero()
    {
        let mut q_ln = vec![RBig::ZERO; poly.len() + 1];
        let mut q_rem = vec![RBig::ZERO; poly.len() + 1];
        let mut q_v_du = vec![RBig::ZERO; poly.len()];
        for (k, c) in poly.iter().enumerate() {
            if c.is_zero() {
                continue;
            }
            let kp1 = RBig::from((k + 1) as i64);
            q_ln[k + 1] = c / &kp1;
            q_rem[k + 1] = -(c / (&kp1 * &kp1));
            q_v_du[k] = c / &kp1;
        }
        let v_expr = poly_to_expr(&q_ln, var);
        let ln_term = Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(v_expr.clone()),
            right: Box::new(special.clone()),
        };
        let rem_term = poly_to_expr(&q_rem, var);
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Add,
            left: Box::new(ln_term),
            right: Box::new(rem_term),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(Expr::Var(var.to_string())),
            };
            let v_du_expr = poly_to_expr(&q_v_du, var);
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: special,
                    dv_expr: poly_expr,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows: Vec::new(),
                },
            ));
        }
    }

    None
}

#[derive(Debug, Clone, PartialEq)]
enum OuterSubKind {
    Inv,
    Pow(RBig),
    Sin,
    Cos,
    Tan,
    Exp,
    ExpE,
    Ln,
}

fn push_sub_candidate(
    list: &mut Vec<(Expr, Vec<OuterSubKind>)>,
    u: Expr,
    kind: OuterSubKind,
    var: &str,
) {
    if !u.referenced_vars().contains(var) || matches!(&u, Expr::Var(v) if v == var) {
        return;
    }
    if let Some((_, kinds)) = list.iter_mut().find(|(existing, _)| existing == &u) {
        if !kinds.contains(&kind) {
            kinds.push(kind);
        }
    } else {
        list.push((u, vec![kind]));
    }
}

fn collect_u_sub_candidates(
    expr: &Expr,
    var: &str,
    in_denom: bool,
    out: &mut Vec<(Expr, Vec<OuterSubKind>)>,
) {
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. } => {}
        Expr::Unary { expr: inner, .. } => {
            collect_u_sub_candidates(inner, var, in_denom, out);
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Div => {
                collect_u_sub_candidates(left, var, in_denom, out);
                if right.referenced_vars().contains(var) {
                    push_sub_candidate(out, (**right).clone(), OuterSubKind::Inv, var);
                }
                collect_u_sub_candidates(right, var, !in_denom, out);
            }
            BinaryOp::Pow => {
                if matches!(left.as_ref(), Expr::Var(v) if v == "e")
                    && right.referenced_vars().contains(var)
                {
                    push_sub_candidate(out, (**right).clone(), OuterSubKind::ExpE, var);
                    push_sub_candidate(
                        out,
                        expr.clone(),
                        if in_denom {
                            OuterSubKind::Inv
                        } else {
                            OuterSubKind::Pow(RBig::ONE)
                        },
                        var,
                    );
                } else if left.referenced_vars().contains(var)
                    && let Expr::Literal(ExactValue::Rational(n)) = right.as_ref()
                {
                    let eff_n = if in_denom { -n.clone() } else { n.clone() };
                    let kind = if eff_n == RBig::from(-1) {
                        OuterSubKind::Inv
                    } else {
                        OuterSubKind::Pow(eff_n)
                    };
                    push_sub_candidate(out, (**left).clone(), kind, var);
                }
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
            BinaryOp::Mul => {
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
            BinaryOp::Add | BinaryOp::Sub => {
                if in_denom && expr.referenced_vars().contains(var) {
                    push_sub_candidate(out, expr.clone(), OuterSubKind::Inv, var);
                }
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
        },
        Expr::Call { name, args } if args.len() == 1 => {
            let arg = &args[0];
            if arg.referenced_vars().contains(var) {
                match name.as_str() {
                    "sqrt" => {
                        let half = RBig::from_parts(1u8.into(), 2u8.into());
                        let exp = if in_denom { -half } else { half };
                        push_sub_candidate(out, arg.clone(), OuterSubKind::Pow(exp), var);
                    }
                    "sin" => push_sub_candidate(out, arg.clone(), OuterSubKind::Sin, var),
                    "cos" => push_sub_candidate(out, arg.clone(), OuterSubKind::Cos, var),
                    "tan" => push_sub_candidate(out, arg.clone(), OuterSubKind::Tan, var),
                    "exp" => push_sub_candidate(out, arg.clone(), OuterSubKind::Exp, var),
                    "ln" => push_sub_candidate(out, arg.clone(), OuterSubKind::Ln, var),
                    _ => {}
                }
                // Also register the function call itself as a candidate `u`
                // (e.g., `sin(x)^2 * cos(x)`, `ln(x) / x`, `1 / (x * ln(x))`, `cos(x) * e^sin(x)`).
                if matches!(name.as_str(), "sin" | "cos" | "tan" | "ln" | "exp" | "sqrt") {
                    push_sub_candidate(
                        out,
                        expr.clone(),
                        if in_denom {
                            OuterSubKind::Inv
                        } else {
                            OuterSubKind::Pow(RBig::ONE)
                        },
                        var,
                    );
                }
            }
            collect_u_sub_candidates(arg, var, in_denom, out);
        }
        Expr::Call { args, .. } => {
            for a in args {
                collect_u_sub_candidates(a, var, in_denom, out);
            }
        }
    }
}

/// Builds `(g(u), G(u))` where `dG/du = g(u)` for a `u`-substitution outer template.
fn build_outer_template(u: &Expr, kind: &OuterSubKind) -> Option<(Expr, Expr)> {
    let half = RBig::from_parts(1u8.into(), 2u8.into());
    match kind {
        OuterSubKind::Inv => {
            let g = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(u.clone()),
            };
            let big_g = Expr::Call {
                name: "ln".into(),
                args: vec![Expr::Call {
                    name: "abs".into(),
                    args: vec![u.clone()],
                }],
            };
            Some((g, big_g))
        }
        OuterSubKind::Pow(n) => {
            let np1 = n + RBig::ONE;
            if np1.is_zero() {
                return build_outer_template(u, &OuterSubKind::Inv);
            }
            let g = if *n == -half.clone() {
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Call {
                        name: "sqrt".into(),
                        args: vec![u.clone()],
                    }),
                }
            } else if *n == half {
                Expr::Call {
                    name: "sqrt".into(),
                    args: vec![u.clone()],
                }
            } else {
                power_expr(u.clone(), n.clone())
            };
            let pow_u = if np1 == half {
                Expr::Call {
                    name: "sqrt".into(),
                    args: vec![u.clone()],
                }
            } else if np1 < RBig::ZERO {
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(power_expr(u.clone(), -np1.clone())),
                }
            } else {
                power_expr(u.clone(), np1.clone())
            };
            let big_g = scale_expr(RBig::ONE / np1, pow_u);
            Some((g, big_g))
        }
        OuterSubKind::Sin => Some((
            Expr::Call {
                name: "sin".into(),
                args: vec![u.clone()],
            },
            Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(Expr::Call {
                    name: "cos".into(),
                    args: vec![u.clone()],
                }),
            },
        )),
        OuterSubKind::Cos => Some((
            Expr::Call {
                name: "cos".into(),
                args: vec![u.clone()],
            },
            Expr::Call {
                name: "sin".into(),
                args: vec![u.clone()],
            },
        )),
        OuterSubKind::Tan => Some((
            Expr::Call {
                name: "tan".into(),
                args: vec![u.clone()],
            },
            Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(Expr::Call {
                    name: "ln".into(),
                    args: vec![Expr::Call {
                        name: "abs".into(),
                        args: vec![Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        }],
                    }],
                }),
            },
        )),
        OuterSubKind::Exp => {
            let e = Expr::Call {
                name: "exp".into(),
                args: vec![u.clone()],
            };
            Some((e.clone(), e))
        }
        OuterSubKind::ExpE => {
            let e = Expr::Binary {
                op: BinaryOp::Pow,
                left: Box::new(Expr::Var("e".into())),
                right: Box::new(u.clone()),
            };
            Some((e.clone(), e))
        }
        OuterSubKind::Ln => {
            let g = Expr::Call {
                name: "ln".into(),
                args: vec![u.clone()],
            };
            let big_g = Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(Expr::Binary {
                    op: BinaryOp::Mul,
                    left: Box::new(u.clone()),
                    right: Box::new(g.clone()),
                }),
                right: Box::new(u.clone()),
            };
            Some((g, big_g))
        }
    }
}

/// Attempts `u`-substitution `∫ c · g(u(x)) · u'(x) dx = c · G(u(x))` with mandatory FTC verification.
fn try_u_substitution(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let mut candidates: Vec<(Expr, Vec<OuterSubKind>)> = Vec::new();
    collect_u_sub_candidates(expr, var, false, &mut candidates);
    if candidates.is_empty() {
        return None;
    }

    let empty = BTreeMap::new();
    with_angle_unit(AngleUnit::Rad, || {
        for (u_expr, kinds) in candidates {
            let Ok(du_expr) = differentiate_expr(&u_expr, var) else {
                continue;
            };
            if is_zero_lit(&du_expr) {
                continue;
            }
            for kind in &kinds {
                let Some((g_u, _big_g_u)) = build_outer_template(&u_expr, kind) else {
                    continue;
                };
                // Check whether `expr(x) / (g(u(x)) * u'(x))` is a constant rational `c`.
                let mut ratio: Option<f64> = None;
                let mut consistent = true;
                let mut hits = 0usize;
                for x in FTC_TEST_XS {
                    let fx = expr.eval_f64(var, x, &empty);
                    let gx = g_u.eval_f64(var, x, &empty);
                    let dux = du_expr.eval_f64(var, x, &empty);
                    let denom = gx * dux;
                    if !fx.is_finite() || !denom.is_finite() || denom.abs() < 1e-10 {
                        continue;
                    }
                    let r = fx / denom;
                    if !r.is_finite() {
                        continue;
                    }
                    match ratio {
                        None => {
                            ratio = Some(r);
                            hits += 1;
                        }
                        Some(prev) => {
                            if (r - prev).abs() <= 1e-6 * (1.0 + prev.abs()) {
                                hits += 1;
                            } else {
                                consistent = false;
                                break;
                            }
                        }
                    }
                }
                if !consistent || hits < 3 {
                    continue;
                }
                let Some(c_val) = ratio else {
                    continue;
                };
                let Some(c_rat) = snap_to_small_rational(c_val) else {
                    continue;
                };
                // Avoid variable collision when the integration variable is already `u`.
                let sub_var = if var == "u" { "w" } else { "u" };
                let sub_var_expr = Expr::Var(sub_var.to_string());
                let Some((g_sym, big_g_sym)) = build_outer_template(&sub_var_expr, kind) else {
                    continue;
                };
                let integrand_in_u = simplify_expr(&scale_expr(c_rat.clone(), g_sym));
                let antideriv_in_u = simplify_expr(&scale_expr(c_rat, big_g_sym));
                let cand_raw = simplify_expr(&substitute_expr(&antideriv_in_u, sub_var, &u_expr));
                let (cand, _) = strip_positive_ln_abs(&cand_raw, var);
                if verify_antiderivative_ftc(expr, &cand, var) {
                    return Some((
                        cand,
                        AntiderivPlan::Substitution {
                            sub_var: sub_var.to_string(),
                            u_expr,
                            du_expr,
                            integrand_in_u,
                            antideriv_in_u,
                        },
                    ));
                }
            }
        }
        None
    })
}

/// If `expr` is affine `a*var + b` with exact rational `(a, b)`, returns `Some((a, b))`.
fn extract_linear_arg(expr: &Expr, var: &str) -> Option<(RBig, RBig)> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some((RBig::ZERO, r.clone())),
        Expr::Var(n) if n == var => Some((RBig::ONE, RBig::ZERO)),
        Expr::Unary { op, expr: inner } => {
            let (a, b) = extract_linear_arg(inner, var)?;
            Some(match op {
                UnaryOp::Pos => (a, b),
                UnaryOp::Neg => (-a, -b),
            })
        }
        Expr::Binary { op, left, right } => {
            let (al, bl) = extract_linear_arg(left, var)?;
            let (ar, br) = extract_linear_arg(right, var)?;
            match op {
                BinaryOp::Add => Some((al + ar, bl + br)),
                BinaryOp::Sub => Some((al - ar, bl - br)),
                BinaryOp::Mul => {
                    if al.is_zero() {
                        Some((&bl * &ar, &bl * &br))
                    } else if ar.is_zero() {
                        Some((&al * &br, &bl * &br))
                    } else {
                        None
                    }
                }
                BinaryOp::Div if ar.is_zero() && !br.is_zero() => Some((al / &br, bl / &br)),
                _ => None,
            }
        }
        _ => None,
    }
}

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

fn gk15_panel(expr: &Expr, var: &str, a: f64, b: f64, env: &BTreeMap<String, f64>) -> (f64, f64) {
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
            let (val, is_exact, _) = eval_limit_with_steps(&body, &var, &target, env)?;
            Ok(CalculusResult {
                is_exact,
                display: val.to_string(),
                latex: val.to_latex(),
                plain_expr: val.to_string(),
            })
        }
    }
}

/// Structurally substitutes `var` with `value` without evaluating or simplifying the AST,
/// preserving the raw substituted expression so students can see where numbers come from
/// before exact `RBig` evaluation (Show-Before-Eval).
#[must_use]
pub fn substitute_unevaluated(expr: &Expr, var: &str, value: &Expr) -> Expr {
    let safe_val = match value {
        Expr::Literal(v) if v.is_negative() => Expr::Unary {
            op: UnaryOp::Neg,
            expr: Box::new(Expr::Literal(v.abs())),
        },
        other => other.clone(),
    };
    substitute_expr(expr, var, &safe_val)
}

fn format_unevaluated_diff(expr: &Expr, var: &str, upper: &Expr, lower: &Expr) -> String {
    let hi = substitute_unevaluated(expr, var, upper);
    let lo = substitute_unevaluated(expr, var, lower);
    let hi_is_sum = matches!(
        hi,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        }
    );
    let lo_needs_paren = matches!(
        lo,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } | Expr::Unary {
            op: UnaryOp::Neg,
            ..
        }
    ) || lo.to_latex().starts_with('-');
    let hi_tex = if hi_is_sum {
        format!(r"\left({}\right)", hi.to_latex())
    } else {
        hi.to_latex()
    };
    let lo_tex = if lo_needs_paren {
        format!(r"\left({}\right)", lo.to_latex())
    } else {
        lo.to_latex()
    };
    format!("{hi_tex} - {lo_tex}")
}

fn format_diff_term_latex(expr: &Expr, var: &str) -> String {
    if is_one_lit(expr) {
        return format!("d{var}");
    }
    if is_neg_one_lit(expr) {
        return format!("-d{var}");
    }
    format!(r"{}\, d{var}", format_integrand_latex(expr))
}

fn build_derivative_sub_steps(ast: &Expr, var: &str, deriv: &Expr) -> Vec<LinearStep> {
    let mul_pair_expr = |a: &Expr, b: &Expr| -> Expr {
        if is_one_lit(a) {
            b.clone()
        } else if is_one_lit(b) {
            a.clone()
        } else {
            Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(a.clone()),
                right: Box::new(b.clone()),
            }
        }
    };

    match ast {
        Expr::Binary {
            op: BinaryOp::Div,
            left: u,
            right: v,
        } if v.referenced_vars().contains(var) => {
            let (Ok(du), Ok(dv)) = (differentiate_expr(u, var), differentiate_expr(v, var)) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", u.to_latex(), du.to_latex());
            let v_s = format!(r"v = {}, \quad v' = {}", v.to_latex(), dv.to_latex());
            let num_raw_expr = Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(mul_pair_expr(&du, v)),
                right: Box::new(mul_pair_expr(u, &dv)),
            };
            let den_sq_expr = Expr::Binary {
                op: BinaryOp::Pow,
                left: v.clone(),
                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
            };
            let raw_formula = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(num_raw_expr.clone()),
                right: Box::new(den_sq_expr.clone()),
            }
            .to_latex();

            let cancelled_note = match simplify_rational_poly_quotient(&num_raw_expr, &den_sq_expr, var) {
                Some((_, true)) => {
                    let expanded_num_tex = extract_poly_coeffs(&num_raw_expr, var, 12)
                        .map(|p| poly_to_expr(&p, var).to_latex());
                    if let Some(exp_tex) = expanded_num_tex {
                        format!(
                            "Jabarkan pembilang menjadi ${exp_tex}$, lalu coret faktor sama (berlaku untuk ${} \\neq 0$)",
                            v.to_latex()
                        )
                    } else {
                        format!(
                            "Coret faktor sama pada pembilang dan penyebut (berlaku untuk ${} \\neq 0$)",
                            v.to_latex()
                        )
                    }
                }
                _ => "Jabarkan pembilang lalu sederhanakan hasil akhirnya".to_string(),
            };

            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Ambil pembilang $u$ lalu cari turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Ambil penyebut $v$ lalu cari turunannya $v'$",
                    v_s.clone(),
                    v_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    r"Masukkan ke rumus pembagian $\frac{u'v - uv'}{v^{2}}$",
                    raw_formula.clone(),
                    raw_formula,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    cancelled_note,
                    format!("f'({var})"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left: u,
            right: v,
        } if u.referenced_vars().contains(var) && v.referenced_vars().contains(var) => {
            let (Ok(du), Ok(dv)) = (differentiate_expr(u, var), differentiate_expr(v, var)) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", u.to_latex(), du.to_latex());
            let v_s = format!(r"v = {}, \quad v' = {}", v.to_latex(), dv.to_latex());
            let raw_formula = Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(mul_pair_expr(&du, v)),
                right: Box::new(mul_pair_expr(u, &dv)),
            }
            .to_latex();
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai faktor pertama $u$ dan turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai faktor kedua $v$ dan turunannya $v'$",
                    v_s.clone(),
                    v_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Masukkan ke rumus perkalian $u'v + uv'$",
                    raw_formula.clone(),
                    raw_formula,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Sederhanakan suku-sukunya",
                    format!("f'({var})"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left: inner,
            right: exp,
        } if inner.referenced_vars().contains(var)
            && !matches!(inner.as_ref(), Expr::Var(v) if v == var)
            && !exp.referenced_vars().contains(var) =>
        {
            let Ok(du) = differentiate_expr(inner, var) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", inner.to_latex(), du.to_latex());
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Misalkan bagian dalam kurung sebagai $u$, lalu turunkan",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Turunkan pangkat luar lalu kalikan dengan $u'$",
                    format!(r"\frac{{d}}{{d{var}}}\left(u^{{{}}}\right) \cdot u'", exp.to_latex()),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Call { name, args }
            if args.len() == 1
                && args[0].referenced_vars().contains(var)
                && !matches!(&args[0], Expr::Var(v) if v == var) =>
        {
            let inner = &args[0];
            let Ok(du) = differentiate_expr(inner, var) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", inner.to_latex(), du.to_latex());
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai isi fungsi sebagai $u$ lalu cari turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan fungsi luar $\\operatorname{{{name}}}(u)$ lalu kalikan dengan $u'$"),
                    format!(r"\left(\operatorname{{{name}}}(u)\right)' \cdot u'"),
                    deriv.to_latex(),
                ),
            ]
        }
        _ => Vec::new(),
    }
}

fn substitute_expr(expr: &Expr, var: &str, replacement: &Expr) -> Expr {
    match expr {
        Expr::Literal(_) => expr.clone(),
        Expr::Var(n) if n == var => replacement.clone(),
        Expr::Var(_) => expr.clone(),
        Expr::Unary { op, expr: inner } => Expr::Unary {
            op: *op,
            expr: Box::new(substitute_expr(inner, var, replacement)),
        },
        Expr::Binary { op, left, right } => Expr::Binary {
            op: *op,
            left: Box::new(substitute_expr(left, var, replacement)),
            right: Box::new(substitute_expr(right, var, replacement)),
        },
        Expr::Call { name, args } => Expr::Call {
            name: name.clone(),
            args: args
                .iter()
                .map(|a| substitute_expr(a, var, replacement))
                .collect(),
        },
        Expr::Matrix(rows) => Expr::Matrix(
            rows.iter()
                .map(|r| {
                    r.iter()
                        .map(|c| substitute_expr(c, var, replacement))
                        .collect()
                })
                .collect(),
        ),
        Expr::Series {
            is_product,
            var: s_var,
            start,
            end,
            body,
        } => Expr::Series {
            is_product: *is_product,
            var: s_var.clone(),
            start: Box::new(substitute_expr(start, var, replacement)),
            end: Box::new(substitute_expr(end, var, replacement)),
            body: if s_var == var {
                body.clone()
            } else {
                Box::new(substitute_expr(body, var, replacement))
            },
        },
    }
}

fn format_clean_f64(v: f64) -> String {
    if v.abs() < 1e-12 {
        return "0".to_string();
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-10 {
        return format!("{}", rounded as i64);
    }
    let s = format!("{v:.10}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// Generates step-by-step symbolic derivative (`order = 1` for `f'(x)`, `order = 2` for `f''(x)`).
pub fn generate_derivative_steps(
    expr_str: &str,
    var: &str,
    order: u8,
) -> Result<MethodStepsOutput, MathError> {
    let body = match parse_calculus_query(expr_str) {
        Some(CalculusQuery::Derivative { body, .. }) => body,
        _ => sanitize_latex_decorations(expr_str),
    };
    let ast = parse_expr(&body)?;
    let rule = describe_diff_rule(&ast, var);
    let d1 = differentiate_expr(&ast, var)?;

    let d1_subs = build_derivative_sub_steps(&ast, var, &d1);
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Fungsi awal terhadap ${var}$"),
            format!("f({var})"),
            ast.to_latex(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            rule,
            format!(r"\frac{{d}}{{d{var}}}\left({}\right)", ast.to_latex()),
            d1.to_latex(),
        )
        .with_sub_steps(d1_subs),
    ];

    if order >= 2 {
        let rule2 = describe_diff_rule(&d1, var);
        let d2 = differentiate_expr(&d1, var)?;
        let d2_tex = d2.to_latex();
        let d2_subs = build_derivative_sub_steps(&d1, var, &d2);
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                format!("Turunkan sekali lagi ({rule2})"),
                format!("f''({var})"),
                d2_tex.clone(),
            )
            .with_sub_steps(d2_subs),
        );
        let conclude_step = steps.len().saturating_sub(1);
        if let Some(visual) = build_derivative_tangent_visual(
            &ast,
            &d1,
            Some(&d2),
            var,
            2,
            rule2,
            &d2_tex,
            conclude_step,
        ) {
            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: format!("Turunan Kedua f''({var})"),
                summary_latex: d2_tex,
                visual,
                steps,
            });
        }
        return Ok(MethodStepsOutput::StepsList {
            method_title: format!("Turunan Kedua f''({var})"),
            summary_latex: d2_tex,
            steps,
        });
    }

    let d1_tex = d1.to_latex();
    let d2_opt = differentiate_expr(&d1, var).ok();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Turunan pertama".into(),
        left_latex: format!("f'({var})"),
        right_latex: d1_tex.clone(),
        sub_steps: Vec::new(),
    });
    let conclude_step = steps.len().saturating_sub(1);
    if let Some(visual) = build_derivative_tangent_visual(
        &ast,
        &d1,
        d2_opt.as_ref(),
        var,
        1,
        rule,
        &d1_tex,
        conclude_step,
    ) {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: format!("Turunan Pertama f'({var})"),
            summary_latex: d1_tex,
            visual,
            steps,
        });
    }
    Ok(MethodStepsOutput::StepsList {
        method_title: format!("Turunan Pertama f'({var})"),
        summary_latex: d1_tex,
        steps,
    })
}

#[allow(clippy::too_many_arguments)]
fn build_derivative_tangent_visual(
    ast: &Expr,
    d1: &Expr,
    d2: Option<&Expr>,
    var: &str,
    order: u8,
    rule_label: &str,
    result_latex: &str,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    // Only plot univariate functions (no unresolved extra parameters besides pi/e/var).
    let extra_vars = ast
        .referenced_vars()
        .into_iter()
        .any(|v| v != var && v != "pi" && v != "e");
    if extra_vars {
        return None;
    }
    let f64_env = BTreeMap::new();

    // Auto-select domain: prefer [-3, 3], switch to [0.25, 6.25] for positive-only domains (ln, sqrt).
    let sample_domain = |lo: f64, hi: f64| -> Vec<DerivativeSample> {
        let n = 60usize;
        let mut out = Vec::with_capacity(n + 1);
        for i in 0..=n {
            let x = lo + (hi - lo) * (i as f64) / (n as f64);
            let y = ast.eval_f64(var, x, &f64_env);
            let slope = d1.eval_f64(var, x, &f64_env);
            let second = d2.map_or(0.0, |e| e.eval_f64(var, x, &f64_env));
            if y.is_finite()
                && slope.is_finite()
                && y.abs() < 1e4
                && slope.abs() < 1e4
            {
                out.push(DerivativeSample {
                    x,
                    y,
                    slope,
                    second: if second.is_finite() { second } else { 0.0 },
                });
            }
        }
        out
    };

    let (x_min, x_max, samples) = {
        let sym = sample_domain(-3.0, 3.0);
        let has_neg = sym.iter().any(|s| s.x < -0.05);
        if sym.len() >= 40 && has_neg {
            (-3.0, 3.0, sym)
        } else {
            let pos = sample_domain(0.25, 6.25);
            if pos.len() >= 16 {
                (0.25, 6.25, pos)
            } else if sym.len() >= 10 {
                (-3.0, 3.0, sym)
            } else {
                return None;
            }
        }
    };

    // Determine comfortable Y bounds around f(x) (using inner percentiles to ignore asymptotes).
    let mut ys: Vec<f64> = samples.iter().map(|s| s.y).collect();
    ys.sort_by(f64::total_cmp);
    let q_lo = ys[ys.len() / 12];
    let q_hi = ys[(ys.len() * 11 / 12).min(ys.len() - 1)];
    let y_core_lo = q_lo.min(0.0);
    let y_core_hi = q_hi.max(0.0);
    let y_span = (y_core_hi - y_core_lo).max(2.0);
    let y_pad = y_span * 0.22;
    let y_min = y_core_lo - y_pad;
    let y_max = y_core_hi + y_pad;
    let y_clip_lo = y_min - y_span * 0.8;
    let y_clip_hi = y_max + y_span * 0.8;

    let curve_points: Vec<[f64; 2]> = samples
        .iter()
        .filter(|s| s.y >= y_clip_lo && s.y <= y_clip_hi)
        .map(|s| [s.x, s.y])
        .collect();
    if curve_points.len() < 4 {
        return None;
    }

    let overlay_expr = if order >= 2 { d2.unwrap_or(d1) } else { d1 };
    let deriv_curve_points: Vec<[f64; 2]> = samples
        .iter()
        .filter_map(|s| {
            let v = overlay_expr.eval_f64(var, s.x, &f64_env);
            if v.is_finite() && v >= y_clip_lo && v <= y_clip_hi {
                Some([s.x, v])
            } else {
                None
            }
        })
        .collect();

    // Filter slider samples to those visibly inside [y_min, y_max] so the tangent dot never hides offscreen.
    let visible_samples: Vec<DerivativeSample> = samples
        .into_iter()
        .filter(|s| s.y >= y_min && s.y <= y_max)
        .collect();
    if visible_samples.len() < 3 {
        return None;
    }

    let default_sample_idx = (visible_samples.len() * 2 / 3).min(visible_samples.len() - 1);
    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::DerivativeTangent {
        var: var.to_string(),
        order,
        rule_label: rule_label.to_string(),
        f_latex: ast.to_latex(),
        d1_latex: d1.to_latex(),
        d2_latex: d2.map(Expr::to_latex),
        result_latex: result_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        deriv_curve_points,
        samples: visible_samples,
        default_sample_idx,
        conclude_step,
    })
}

/// Builds 1-level flat `sub_steps` explaining how `f'(x) = 0` is solved for critical points.
fn build_stationary_solve_sub_steps(outcome: &EquationOutcome, var: &str) -> Vec<LinearStep> {
    let fmt_atom = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };

    match outcome {
        EquationOutcome::Linear { trace } => {
            let filtered: Vec<LinearStep> = trace
                .steps
                .iter()
                .filter(|s| s.kind != LinearStepKind::Initial)
                .take(6)
                .map(|s| {
                    let mut flat = s.clone();
                    flat.sub_steps.clear();
                    flat
                })
                .collect();
            if !filtered.is_empty() {
                filtered
            } else {
                trace
                    .steps
                    .iter()
                    .take(6)
                    .map(|s| {
                        let mut flat = s.clone();
                        flat.sub_steps.clear();
                        flat
                    })
                    .collect()
            }
        }
        EquationOutcome::Quadratic {
            variable,
            a,
            b,
            c,
            discriminant,
            roots,
            ..
        } => {
            let a_tex = a.to_latex();
            let b_tex = b.to_latex();
            let c_tex = c.to_latex();
            let a_p = fmt_atom(a);
            let b_p = fmt_atom(b);
            let c_p = fmt_atom(c);
            let disc_tex = discriminant.to_latex();
            let coeff_eq = format!(r"a = {a_tex},\; b = {b_tex},\; c = {c_tex}");
            let disc_eq = format!(r"D = {b_p}^2 - 4 \cdot {a_p} \cdot {c_p} = {disc_tex}");

            let mut subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Identifikasi koefisien persamaan kuadrat $f'({var}) = 0$"),
                    coeff_eq.clone(),
                    coeff_eq,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Hitung diskriminan $D = b^2 - 4ac$",
                    disc_eq.clone(),
                    disc_eq,
                ),
            ];

            let two = ExactValue::from_int(2);
            let neg_b = b.checked_neg();
            if roots.is_empty() {
                let empty_eq = format!(r"{variable} \in \emptyset");
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Karena $D < 0$, persamaan $f'({var}) = 0$ tidak punya akar real"),
                    empty_eq.clone(),
                    empty_eq,
                ));
            } else if roots.len() == 1 {
                let r0_tex = roots[0].to_latex();
                let eq = if let Ok(denom) = two.checked_mul(a) {
                    format!(
                        r"{variable} = \frac{{-{b_p}}}{{2 \cdot {a_p}}} = \frac{{{}}}{{{}}} = {r0_tex}",
                        neg_b.to_latex(),
                        denom.to_latex()
                    )
                } else {
                    format!(r"{variable} = {r0_tex}")
                };
                subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Karena $D = 0$, cari satu akar kembar lewat ${variable} = \\frac{{-b}}{{2a}}$"),
                    eq.clone(),
                    eq,
                ));
            } else {
                let abc_eq = match (two.checked_mul(a), discriminant.checked_sqrt()) {
                    (Ok(denom), Ok(sqrt_d)) => format!(
                        r"{variable} = \frac{{-{b_p} \pm \sqrt{{{disc_tex}}}}}{{2 \cdot {a_p}}} = \frac{{{} \pm {}}}{{{}}}",
                        neg_b.to_latex(),
                        sqrt_d.to_latex(),
                        denom.to_latex()
                    ),
                    _ => format!(r"{variable} = \frac{{-{b_p} \pm \sqrt{{{disc_tex}}}}}{{2 \cdot {a_p}}}"),
                };
                subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Masukkan $a, b,$ dan $D$ ke rumus ABC"),
                    abc_eq.clone(),
                    abc_eq,
                ));
                let split_eq = format!(
                    r"{variable}_1 = {},\; {variable}_2 = {}",
                    roots[0].to_latex(),
                    roots[1].to_latex()
                );
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Pisahkan dua akar sebagai calon titik stasioner",
                    split_eq.clone(),
                    split_eq,
                ));
            }
            subs
        }
        EquationOutcome::NumericRoots { variable, roots } if !roots.is_empty() => roots
            .iter()
            .take(6)
            .enumerate()
            .map(|(i, &r)| {
                let eq = format!(r"{variable}_{{{}}} \approx {}", i + 1, format_clean_f64(r));
                LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Hampiri akar numerik $f'({var}) = 0$"),
                    eq.clone(),
                    eq,
                )
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// Finds stationary points (`f'(x) = 0`) and classifies local min/max via second derivative test `f''(x)`.
pub fn generate_stationary_points_steps(
    expr_str: &str,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(&sanitize_latex_decorations(expr_str))?;
    let d1 = differentiate_expr(&ast, var)?;
    let d2 = differentiate_expr(&d1, var)?;
    let eq_src = format!("{} = 0", d1.to_plain_string());
    let outcome = solve_equation_str(&eq_src, env)?;

    let d1_subs = build_derivative_sub_steps(&ast, var, &d1);
    let solve_subs = build_stationary_solve_sub_steps(&outcome, var);
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Cari turunan pertama $f'({var})$"),
            format!("f'({var})"),
            d1.to_latex(),
        )
        .with_sub_steps(d1_subs),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Atur syarat stasioner $f'({var}) = 0$"),
            d1.to_latex(),
            "0",
        ),
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Selesaikan persamaan $f'({var}) = 0$ untuk mencari titik kritis"),
            outcome.to_latex(),
            outcome.to_latex(),
        )
        .with_sub_steps(solve_subs),
    ];

    // Classify exact critical points using second derivative test f''(x).
    let crit_vals: Vec<ExactValue> = match &outcome {
        EquationOutcome::Linear { trace } => match &trace.solution {
            crate::steps::LinearSolution::Unique(v) => vec![v.clone()],
            _ => Vec::new(),
        },
        EquationOutcome::Quadratic { roots, .. }
        | EquationOutcome::Polynomial { roots, .. } => roots.clone(),
        _ => Vec::new(),
    };

    let mut markers = Vec::new();
    if !crit_vals.is_empty() {
        let d2_subs = build_derivative_sub_steps(&d1, var, &d2);
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Cari turunan kedua $f''({var})$ untuk uji ekstrem"),
                format!("f''({var})"),
                d2.to_latex(),
            )
            .with_sub_steps(d2_subs),
        );
        for x0 in &crit_vals {
            let mut local = env.clone();
            local.insert(var.to_string(), x0.clone());
            if let (Ok(y0), Ok(c2)) = (ast.eval(&local), d2.eval(&local)) {
                let (kind_tag, kind_label, short_label) = if c2.is_zero() {
                    ("inflection", "titik belok / perlu uji lanjut", "Belok")
                } else if c2.is_negative() {
                    ("max", "maksimum lokal", "Puncak")
                } else {
                    ("min", "minimum lokal", "Lembah")
                };
                let step_idx = steps.len();
                let xf = x0.to_f64();
                let yf = y0.to_f64();
                let x0_tex = x0.to_latex();
                let y0_tex = y0.to_latex();
                let c2_tex = c2.to_latex();
                if xf.is_finite() && yf.is_finite() {
                    markers.push(StationaryMarker {
                        x: xf,
                        y: yf,
                        x_latex: x0_tex.clone(),
                        y_latex: y0_tex.clone(),
                        kind: kind_tag.to_string(),
                        label: format!("{short_label} ({x0}, {y0})"),
                        step_idx,
                    });
                }

                // Show-Before-Eval sub_steps for f(x0) and f''(x0)
                let x0_expr = Expr::Literal(x0.clone());
                let y0_raw = substitute_unevaluated(&ast, var, &x0_expr).to_latex();
                let c2_raw = substitute_unevaluated(&d2, var, &x0_expr).to_latex();
                let y0_eq = if y0_raw == y0_tex {
                    format!(r"f\left({x0_tex}\right) = {y0_tex}")
                } else {
                    format!(r"f\left({x0_tex}\right) = {y0_raw} = {y0_tex}")
                };
                let c2_eq = if c2_raw == c2_tex {
                    format!(r"f''\left({x0_tex}\right) = {c2_tex}")
                } else {
                    format!(r"f''\left({x0_tex}\right) = {c2_raw} = {c2_tex}")
                };
                let (verdict_desc, verdict_eq) = if c2.is_zero() {
                    (
                        format!(
                            "Karena $f''({x0_tex}) = 0$, uji turunan kedua belum memastikan jenis ekstrem"
                        ),
                        format!(r"f''\left({x0_tex}\right) = 0 \implies \text{{perlu uji tanda }} f'({var})"),
                    )
                } else if c2.is_negative() {
                    (
                        format!("Karena $f''({x0_tex}) = {c2_tex} < 0$, kurva cekung ke bawah"),
                        format!(r"f''\left({x0_tex}\right) < 0 \implies \text{{maksimum lokal}}"),
                    )
                } else {
                    (
                        format!("Karena $f''({x0_tex}) = {c2_tex} > 0$, kurva cekung ke atas"),
                        format!(r"f''\left({x0_tex}\right) > 0 \implies \text{{minimum lokal}}"),
                    )
                };
                let crit_subs = vec![
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Hitung ordinat dengan mengganti ${var} = {x0_tex}$ ke $f({var})$"),
                        y0_eq.clone(),
                        y0_eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Uji kelengkungan dengan mengganti ${var} = {x0_tex}$ ke $f''({var})$"),
                        c2_eq.clone(),
                        c2_eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        verdict_desc,
                        verdict_eq.clone(),
                        verdict_eq,
                    ),
                ];

                let pt_eq = format!(
                    r"\left({x0_tex}, {y0_tex}\right) \;\rightarrow\; \text{{{kind_label}}}"
                );
                steps.push(
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        format!("Pada ${var} = {x0_tex}$, nilai $f''({x0_tex}) = {c2_tex}$ ({kind_label})"),
                        pt_eq.clone(),
                        pt_eq,
                    )
                    .with_sub_steps(crit_subs),
                );
            }
        }
    } else {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Hasil titik stasioner",
            r"\text{Hasil}",
            outcome.to_latex(),
        ));
    }

    let summary_latex = outcome.to_latex();
    let conclude_step = steps.len().saturating_sub(1);
    if !markers.is_empty()
        && let Some(visual) = build_stationary_curve_visual(
            &ast,
            var,
            &d1.to_latex(),
            &d2.to_latex(),
            env,
            markers,
            &summary_latex,
            conclude_step,
        )
    {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: "Titik Stasioner & Uji Ekstrem".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Titik Stasioner & Uji Ekstrem".into(),
        summary_latex,
        steps,
    })
}

#[allow(clippy::too_many_arguments)]
fn build_stationary_curve_visual(
    ast: &Expr,
    var: &str,
    d1_latex: &str,
    d2_latex: &str,
    env: &BTreeMap<String, ExactValue>,
    markers: Vec<StationaryMarker>,
    summary_latex: &str,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    let mut f64_env: BTreeMap<String, f64> =
        env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    f64_env.remove(var);

    let mut x_lo = f64::INFINITY;
    let mut x_hi = f64::NEG_INFINITY;
    let mut y_lo = 0.0_f64;
    let mut y_hi = 0.0_f64;
    for m in &markers {
        x_lo = x_lo.min(m.x);
        x_hi = x_hi.max(m.x);
        y_lo = y_lo.min(m.y);
        y_hi = y_hi.max(m.y);
    }
    let x_span = (x_hi - x_lo).max(2.0);
    let x_pad = x_span * 0.65;
    let x_min = x_lo - x_pad;
    let x_max = x_hi + x_pad;

    let sample_n = 96usize;
    let mut raw_pts = Vec::with_capacity(sample_n + 1);
    for i in 0..=sample_n {
        let x = x_min + (x_max - x_min) * (i as f64) / (sample_n as f64);
        let y = ast.eval_f64(var, x, &f64_env);
        if y.is_finite() {
            raw_pts.push([x, y]);
        }
    }
    if raw_pts.len() < 4 {
        return None;
    }

    // Keep y-window focused around stationary points + inner curve so outer cubic tails don't squash crests.
    let inner_lo = x_lo - x_span * 0.35;
    let inner_hi = x_hi + x_span * 0.35;
    for &[x, y] in &raw_pts {
        if x >= inner_lo && x <= inner_hi {
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
        }
    }
    let y_span = (y_hi - y_lo).max(1.0);
    let y_pad = y_span * 0.24;
    let y_min = y_lo - y_pad;
    let y_max = y_hi + y_pad;
    let y_clip_lo = y_min - y_span * 0.6;
    let y_clip_hi = y_max + y_span * 0.6;

    let curve_points: Vec<[f64; 2]> = raw_pts
        .into_iter()
        .filter(|&[_, y]| y >= y_clip_lo && y <= y_clip_hi)
        .collect();
    if curve_points.len() < 2 {
        return None;
    }

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::StationaryCurve {
        var: var.to_string(),
        expr_latex: ast.to_latex(),
        d1_latex: d1_latex.to_string(),
        d2_latex: d2_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        markers,
        summary_latex: summary_latex.to_string(),
        conclude_step,
    })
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
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Cari antiturunan $F({var})$ lalu tambahkan konstanta $C$"),
                left_latex: format!("F({var}) + C"),
                right_latex: summary.clone(),
                sub_steps: Vec::new(),
            });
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
                    steps.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Masukkan batas atas ${var} = {b_tex}$ lalu kurangi batas bawah ${var} = {a_tex}$"),
                        raw_diff,
                        format!("{} - {fa_fmt}", fb.to_latex()),
                    ));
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
                steps = vec![
                    LinearStep::new(
                        LinearStepKind::Initial,
                        format!("Cari antiturunan $F({var})$ dari aturan integrasi dasar"),
                        format!("F({var})"),
                        anti.to_latex(),
                    ),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Masukkan batas atas ${var} = {b_tex}$ lalu kurangi batas bawah ${var} = {a_tex}$"),
                        eval_left,
                        eval_diff,
                    ),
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
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Susun integral tentu pada selang batas".into(),
            left_latex: format!(r"\int_{{{a_tex}}}^{{{b_tex}}} {body_tex}\, d{var}"),
            right_latex: format!(r"\int_{{{a_tex}}}^{{{b_tex}}} {body_tex}\, d{var}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung luas dengan kuadratur adaptif Gauss-Kronrod 15 titik".into(),
            left_latex: r"\text{Pendekatan}".into(),
            right_latex: clean.clone(),
            sub_steps: Vec::new(),
        },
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

pub(crate) fn build_nice_axis_ticks(lo: f64, hi: f64, max_ticks: usize) -> Vec<f64> {
    let span = hi - lo;
    if !span.is_finite() || span <= 0.0 || max_ticks < 2 {
        return Vec::new();
    }
    let step = heckbert_nice_num(span / (max_ticks as f64 - 1.0), true);
    if !step.is_finite() || step <= 0.0 {
        return Vec::new();
    }
    let start = (lo / step).ceil() * step;
    let mut ticks = Vec::new();
    let mut t = start;
    for _ in 0..32 {
        if t > hi + step * 1e-6 {
            break;
        }
        let snapped = if t.abs() < step * 1e-6 { 0.0 } else { t };
        if snapped >= lo - step * 1e-6 && snapped <= hi + step * 1e-6 {
            ticks.push(snapped);
        }
        t += step;
    }
    ticks
}

#[allow(clippy::too_many_arguments)]
fn build_definite_riemann_visual(
    ast: &Expr,
    var: &str,
    lower_latex: &str,
    upper_latex: &str,
    integrand_latex: &str,
    lower_val: f64,
    upper_val: f64,
    f64_env: &BTreeMap<String, f64>,
    is_exact: bool,
    antideriv_latex: Option<String>,
    fa_latex: Option<String>,
    fb_latex: Option<String>,
    result_latex: &str,
    result_f64: f64,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    if !lower_val.is_finite() || !upper_val.is_finite() || !result_f64.is_finite() {
        return None;
    }
    let span = (upper_val - lower_val).abs();
    if span < 1e-12 {
        return None;
    }
    let lo = lower_val.min(upper_val);
    let hi = lower_val.max(upper_val);
    let reversed = lower_val > upper_val;
    let sign_mul = if reversed { -1.0 } else { 1.0 };

    // 1. Midpoint Riemann Sum levels (n = 4, 8, 16)
    let mut riemann_levels = Vec::with_capacity(3);
    let mut y_lo = 0.0_f64;
    let mut y_hi = 0.0_f64;
    let mut has_positive = false;
    let mut has_negative = false;

    for n in [4usize, 8, 16] {
        let dx = (hi - lo) / (n as f64);
        let mut bars = Vec::with_capacity(n);
        let mut sum = 0.0_f64;
        for i in 0..n {
            let x0 = lo + (i as f64) * dx;
            let x1 = x0 + dx;
            let xm = 0.5 * (x0 + x1);
            let y = ast.eval_f64(var, xm, f64_env);
            if !y.is_finite() {
                return None;
            }
            if y > 1e-9 {
                has_positive = true;
            } else if y < -1e-9 {
                has_negative = true;
            }
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
            sum += y * dx * sign_mul;
            bars.push(RiemannBar { x0, x1, y });
        }
        riemann_levels.push(RiemannLevel {
            n,
            dx,
            sum,
            sum_label: format_clean_f64(sum),
            bars,
        });
    }

    // 2. Fine shaded curve samples strictly inside [lo, hi]
    let shade_n = 64usize;
    let mut shaded_points = Vec::with_capacity(shade_n + 1);
    for i in 0..=shade_n {
        let mut t = (i as f64) / (shade_n as f64);
        let mut x = lo + span * t;
        let mut y = ast.eval_f64(var, x, f64_env);
        if !y.is_finite() && (i == 0 || i == shade_n) {
            t = if i == 0 { 1e-4 } else { 1.0 - 1e-4 };
            x = lo + span * t;
            y = ast.eval_f64(var, x, f64_env);
        }
        if y.is_finite() {
            if y > 1e-9 {
                has_positive = true;
            } else if y < -1e-9 {
                has_negative = true;
            }
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
            shaded_points.push([x, y]);
        }
    }
    if shaded_points.len() < 2 {
        return None;
    }

    // 3. Padded window [x_min, x_max] and full curve polyline (96 pts)
    let x_pad = span * 0.16;
    let x_min = lo - x_pad;
    let x_max = hi + x_pad;
    let core_y_span = (y_hi - y_lo).max(0.5);
    let y_clamp_max = y_hi + core_y_span * 1.5;
    let y_clamp_min = y_lo - core_y_span * 1.5;

    let curve_n = 96usize;
    let mut curve_points = Vec::with_capacity(curve_n + 1);
    for i in 0..=curve_n {
        let x = x_min + (x_max - x_min) * (i as f64) / (curve_n as f64);
        let y = ast.eval_f64(var, x, f64_env);
        if y.is_finite() && y >= y_clamp_min && y <= y_clamp_max {
            curve_points.push([x, y]);
        }
    }

    let y_pad = ((y_hi - y_lo) * 0.16).max(0.35);
    let y_min = (y_lo - y_pad).min(-y_pad * 0.45);
    let y_max = (y_hi + y_pad).max(y_pad * 0.45);

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::DefiniteRiemann {
        var: var.to_string(),
        lower_latex: lower_latex.to_string(),
        upper_latex: upper_latex.to_string(),
        integrand_latex: integrand_latex.to_string(),
        lower_val,
        upper_val,
        reversed,
        is_exact,
        antideriv_latex,
        fa_latex,
        fb_latex,
        result_latex: result_latex.to_string(),
        result_f64,
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        shaded_points,
        riemann_levels,
        has_positive,
        has_negative,
        conclude_step,
    })
}

/// Parses infinity limit targets: `\infty`, `+\infty`, `inf`, `+inf`, `∞` -> `Some(1)`,
/// and `-\infty`, `-inf`, `-∞` -> `Some(-1)`.
fn parse_infinity_target(target_str: &str) -> Option<i8> {
    let mut s = target_str.trim();
    if s.starts_with('{') && s.ends_with('}') && s.len() >= 2 {
        s = s[1..s.len() - 1].trim();
    }
    if s.starts_with('(') && s.ends_with(')') && s.len() >= 2 {
        s = s[1..s.len() - 1].trim();
    }
    let compact: String = s.chars().filter(|c| !c.is_whitespace()).collect();
    match compact.as_str() {
        r"\infty" | r"+\infty" | "inf" | "+inf" | "∞" | "+∞" => Some(1),
        r"-\infty" | "-inf" | "-∞" => Some(-1),
        _ => None,
    }
}

fn substitute_known_env(expr: &Expr, var: &str, env: &BTreeMap<String, ExactValue>) -> Expr {
    let mut out = expr.clone();
    for (k, v) in env {
        if k != var {
            out = substitute_expr(&out, k, &Expr::Literal(v.clone()));
        }
    }
    simplify_expr(&out)
}

/// Evaluates `lim_{var -> ±∞} ast` using exact rational polynomial degree rules
/// with a Richardson-extrapolated multi-scale numerical convergence fallback.
fn eval_limit_at_infinity_with_steps(
    ast: &Expr,
    var: &str,
    sign: i8,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(ExactValue, bool, Vec<LinearStep>), MathError> {
    let inf_tex = if sign > 0 { r"\infty" } else { r"-\infty" };
    let lim_tex = format!(r"\lim_{{{var} \to {inf_tex}}} {}", ast.to_latex());

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!(
            "Amati perilaku fungsi saat {var} menuju {}",
            if sign > 0 { "+∞" } else { "-∞" }
        ),
        left_latex: lim_tex.clone(),
        right_latex: lim_tex.clone(),
        sub_steps: Vec::new(),
    }];

    // Constant expression wrt `var`.
    if !ast.referenced_vars().contains(var) {
        let val = ast.eval(env)?;
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Fungsi konstan tetap sama saat variabel menuju tak hingga".into(),
            left_latex: lim_tex,
            right_latex: val.to_latex(),
            sub_steps: Vec::new(),
        });
        return Ok((val.clone(), val.is_exact(), steps));
    }

    let resolved = substitute_known_env(ast, var, env);

    // 1. Exact rational polynomial rule: `P(x) / Q(x)`
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &resolved
        && let (Some(p), Some(q)) = (
            extract_poly_coeffs(left, var, 12),
            extract_poly_coeffs(right, var, 12),
        )
        && !q.is_empty()
    {
        let deg_q = q.len() - 1;
        if p.is_empty() {
            let zero = ExactValue::zero();
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Pembilang bernilai 0 sehingga limit bernilai 0".into(),
                left_latex: lim_tex,
                right_latex: zero.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((zero, true, steps));
        }
        let deg_p = p.len() - 1;
        if deg_p < deg_q {
            let zero = ExactValue::zero();
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Derajat pembilang ({deg_p}) lebih kecil dari penyebut ({deg_q}); bagi keduanya dengan {var}^{deg_q}"
                ),
                left_latex: format!(r"\deg(P) = {deg_p} < \deg(Q) = {deg_q}"),
                right_latex: "0".into(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Limit fungsi rasional menuju 0".into(),
                left_latex: lim_tex,
                right_latex: zero.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((zero, true, steps));
        }
        if deg_p == deg_q {
            let lead_p = p[deg_p].clone();
            let lead_q = q[deg_q].clone();
            let ratio = ExactValue::Rational(&lead_p / &lead_q);
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Derajat pembilang dan penyebut sama ({deg_p}); bagi dengan {var}^{deg_p} hingga tersisa rasio koefisien pangkat tertinggi"
                ),
                left_latex: format!(
                    r"\frac{{{}}}{{{}}}",
                    ExactValue::Rational(lead_p).to_latex(),
                    ExactValue::Rational(lead_q).to_latex()
                ),
                right_latex: ratio.to_latex(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil limit tak hingga (eksak)".into(),
                left_latex: lim_tex,
                right_latex: ratio.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((ratio, true, steps));
        }
        // deg_p > deg_q -> diverges to +∞ or -∞
        let lead_ratio = &p[deg_p] / &q[deg_q];
        let mut dir = if lead_ratio > RBig::ZERO { 1i8 } else { -1i8 };
        if sign < 0 && (deg_p - deg_q) % 2 == 1 {
            dir = -dir;
        }
        let dir_str = if dir > 0 { "+∞" } else { "-∞" };
        return Err(MathError::InvalidStepInput(format!(
            "Limit divergen menuju {dir_str} (derajat pembilang {deg_p} > derajat penyebut {deg_q})"
        )));
    }

    // 2. Non-constant pure polynomial always diverges at ±∞.
    if let Some(p) = extract_poly_coeffs(&resolved, var, 12)
        && p.len() > 1
    {
        let deg = p.len() - 1;
        let mut dir = if p[deg] > RBig::ZERO { 1i8 } else { -1i8 };
        if sign < 0 && deg % 2 == 1 {
            dir = -dir;
        }
        let dir_str = if dir > 0 { "+∞" } else { "-∞" };
        return Err(MathError::InvalidStepInput(format!(
            "Limit polinomial divergen menuju {dir_str}"
        )));
    }

    // 3. Multi-scale numerical convergence check with off-phase sampling (blocks oscillation & divergence)
    //    and 1-step Richardson extrapolation to remove O(1/x) bias.
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let s = f64::from(sign);
    let xs = [1e3 * s, 1e5 * s, 1.37e6 * s, 1e6 * s, 1e7 * s];
    let vs: Vec<f64> = xs
        .iter()
        .map(|&x| resolved.eval_f64(var, x, &f64_env))
        .collect();

    if vs.iter().all(|v| v.is_finite()) {
        let (v0, v1, v_off, v2, v3) = (vs[0], vs[1], vs[2], vs[3], vs[4]);
        let scale = 1.0 + v3.abs();
        let stabilized = (v3 - v2).abs() <= 1e-4 * scale
            && (v3 - v_off).abs() <= 1e-4 * scale
            && (v2 - v1).abs() <= 1e-3 * scale
            && (v3 - v0).abs() <= 5e-2 * scale;
        if stabilized {
            // 1-step Richardson extrapolation on (1e6, v2) and (1e7, v3) removes O(1/x) error.
            let x2 = 1e6 * s;
            let x3 = 1e7 * s;
            let rich = (x3 * v3 - x2 * v2) / (x3 - x2);
            let mut est = if rich.is_finite() && (rich - v3).abs() <= (v3 - v2).abs() + 1e-9 {
                rich
            } else {
                v3
            };
            if est.abs() < 1e-7 {
                est = 0.0;
            }
            let clean = format_clean_f64(est);
            let is_exact_zero_or_int =
                (est - est.round()).abs() < 1e-8 && (v3 - est.round()).abs() < 1e-4;
            let val = if is_exact_zero_or_int {
                ExactValue::from_int(est.round() as i64)
            } else {
                ExactValue::from_inexact_decimal_str(&clean)?
            };
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Uji nilai untuk ${var}$ sangat besar (hingga ${}$): nilai stabil mendekati ${}$",
                    if sign > 0 { "+10^7" } else { "-10^7" },
                    val.to_latex()
                ),
                left_latex: format!(
                    r"f({}) \approx {}",
                    if sign > 0 { "10^7" } else { "-10^7" },
                    format_clean_f64(v3)
                ),
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil limit tak hingga".into(),
                left_latex: lim_tex,
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((val, is_exact_zero_or_int, steps));
        }
    }

    Err(MathError::InvalidStepInput(format!(
        "Limit divergen atau berosilasi saat {var} menuju {}",
        if sign > 0 { "+∞" } else { "-∞" }
    )))
}

/// Evaluates `lim_{var -> target} body` via infinity rules, direct substitution, L'Hôpital (up to order 3), or numeric check.
fn eval_limit_with_steps(
    body_str: &str,
    var: &str,
    target_str: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(ExactValue, bool, Vec<LinearStep>), MathError> {
    let ast = parse_expr(body_str)?;
    if let Some(inf_sign) = parse_infinity_target(target_str) {
        return eval_limit_at_infinity_with_steps(&ast, var, inf_sign, env);
    }
    let target_val = parse_expr(target_str)?.eval(env)?;

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!("Substitusi langsung ${var} = {}$", target_val.to_latex()),
        left_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
        right_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
        sub_steps: Vec::new(),
    }];

    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let t = target_val.to_f64();

    // 1. Direct substitution, checked against two-sided continuity (catches jump discontinuities like `floor(x)` at 0).
    let mut sub_env = env.clone();
    sub_env.insert(var.to_string(), target_val.clone());
    if let Ok(direct) = ast.eval(&sub_env) {
        let l_chk = ast.eval_f64(var, t - 1e-6, &f64_env);
        let r_chk = ast.eval_f64(var, t + 1e-6, &f64_env);
        let d_f64 = direct.to_f64();
        let continuous = l_chk.is_finite()
            && r_chk.is_finite()
            && (l_chk - r_chk).abs() <= 1e-2 * (1.0 + d_f64.abs())
            && (l_chk - d_f64).abs() <= 1e-2 * (1.0 + d_f64.abs());
        if continuous {
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Substitusi langsung menghasilkan nilai terdefinisi".into(),
                left_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
                right_latex: direct.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((direct.clone(), direct.is_exact(), steps));
        }
        return Err(MathError::InvalidStepInput(
            "Limit tidak ada karena limit kiri ≠ limit kanan (diskontinuitas loncatan)".into(),
        ));
    }

    // 2. Indeterminate 0/0: apply L'Hopital's rule up to order 3.
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &ast
    {
        let mut num = (**left).clone();
        let mut den = (**right).clone();

        for order in 1..=3 {
            let num_v = num.eval(&sub_env);
            let den_v = den.eval(&sub_env);
            let is_zero_over_zero = matches!((&num_v, &den_v), (Ok(nv), Ok(dv)) if nv.is_zero() && dv.is_zero());
            if !is_zero_over_zero {
                break;
            }
            let prev_num_expr = num.clone();
            let prev_den_expr = den.clone();
            let prev_num_tex = prev_num_expr.to_latex();
            let prev_den_tex = prev_den_expr.to_latex();
            num = differentiate_expr(&prev_num_expr, var)?;
            den = differentiate_expr(&prev_den_expr, var)?;
            let next_lim_tex = format!(
                r"\lim_{{{var} \to {}}} \frac{{{}}}{{{}}}",
                target_val.to_latex(),
                num.to_latex(),
                den.to_latex()
            );
            let sub_val_expr = Expr::Literal(target_val.clone());
            let raw_num_sub = substitute_unevaluated(&prev_num_expr, var, &sub_val_expr).to_latex();
            let raw_den_sub = substitute_unevaluated(&prev_den_expr, var, &sub_val_expr).to_latex();
            let lhopital_subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!(
                        "Bukti bentuk tak tentu saat ${var} = {}$: pembilang dan penyebut sama-sama bernilai $0$",
                        target_val.to_latex()
                    ),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan pembilang terhadap ${var}$"),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_num_tex}\right) = {}", num.to_latex()),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_num_tex}\right) = {}", num.to_latex()),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan penyebut terhadap ${var}$"),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_den_tex}\right) = {}", den.to_latex()),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_den_tex}\right) = {}", den.to_latex()),
                ),
            ];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Bentuk tak tentu $\\frac{{0}}{{0}}$, terapkan Aturan L'Hôpital ke-${order}$ (turunkan pembilang dan penyebut)"
                    ),
                    format!(
                        r"\lim_{{{var} \to {}}} \frac{{{prev_num_tex}}}{{{prev_den_tex}}}",
                        target_val.to_latex()
                    ),
                    next_lim_tex.clone(),
                )
                .with_sub_steps(lhopital_subs),
            );

            if let (Ok(nv), Ok(dv)) = (num.eval(&sub_env), den.eval(&sub_env))
                && !dv.is_zero()
                && let Ok(q) = nv.checked_div(&dv)
            {
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!(
                        "Substitusi ${var} = {}$ setelah Aturan L'Hôpital",
                        target_val.to_latex()
                    ),
                    left_latex: next_lim_tex,
                    right_latex: q.to_latex(),
                    sub_steps: Vec::new(),
                });
                return Ok((q.clone(), q.is_exact(), steps));
            }
        }
    }

    // 3. Fallback: two-scale two-sided numeric limit check (detects `±∞` divergence like `1/x^2` AND left != right!).
    let l1 = ast.eval_f64(var, t - 1e-5, &f64_env);
    let r1 = ast.eval_f64(var, t + 1e-5, &f64_env);
    let l2 = ast.eval_f64(var, t - 1e-7, &f64_env);
    let r2 = ast.eval_f64(var, t + 1e-7, &f64_env);

    // Reject divergence to +∞ / -∞ (values explode by >10x as h shrinks 100x!).
    if l1.is_finite()
        && r1.is_finite()
        && l2.is_finite()
        && r2.is_finite()
        && l2.abs() > 1e6
        && r2.abs() > 1e6
        && l2.abs() > 10.0 * l1.abs()
        && r2.abs() > 10.0 * r1.abs()
    {
        return Err(MathError::InvalidStepInput(
            "Limit divergen menuju tak hingga (±∞)".into(),
        ));
    }

    if l1.is_finite() && r1.is_finite() && l2.is_finite() && r2.is_finite() {
        let tol = 1e-3 * (1.0 + l2.abs().max(r2.abs()));
        let sides_agree = (l2 - r2).abs() <= tol;
        let stabilized = (l2 - l1).abs() <= 1e-2 * (1.0 + l2.abs())
            && (r2 - r1).abs() <= 1e-2 * (1.0 + r2.abs());
        if sides_agree && stabilized {
            let mid = 0.5 * (l2 + r2);
            let clean = format_clean_f64(mid);
            let val = ExactValue::from_inexact_decimal_str(&clean)?;
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Limit kiri dan kanan konvergen secara numerik".into(),
                left_latex: r"\text{Hasil}".into(),
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((val, false, steps));
        }
        if !sides_agree {
            return Err(MathError::InvalidStepInput(
                "Limit tidak ada karena limit kiri ≠ limit kanan".into(),
            ));
        }
    }

    Err(MathError::InvalidStepInput(
        "Limit tidak ada atau divergen pada titik tersebut".into(),
    ))
}

/// Generates step-by-step limit steps (`\lim_{x \to a} f(x)`).
pub fn generate_limit_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        let Some(CalculusQuery::Limit { var, target, body }) = parse_calculus_query(input) else {
            return Err(MathError::InvalidStepInput("Bukan notasi limit".into()));
        };
        let (val, _exact, steps) = eval_limit_with_steps(&body, &var, &target, env)?;
        let summary_latex = val.to_latex();
        let conclude_step = steps.len().saturating_sub(1);
        if let Some(visual) = build_limit_approach_visual(
            &body,
            &var,
            &target,
            env,
            &summary_latex,
            val.to_f64(),
            conclude_step,
        ) {
            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: "Limit & Aturan L'Hôpital".into(),
                summary_latex,
                visual,
                steps,
            });
        }
        Ok(MethodStepsOutput::StepsList {
            method_title: "Limit & Aturan L'Hôpital".into(),
            summary_latex,
            steps,
        })
    })
}

fn build_limit_approach_visual(
    body: &str,
    var: &str,
    target_str: &str,
    env: &BTreeMap<String, ExactValue>,
    result_latex: &str,
    result_f64: f64,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    if !result_f64.is_finite() {
        return None;
    }
    let ast = parse_expr(body).ok()?;
    let mut f64_env: BTreeMap<String, f64> =
        env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    f64_env.remove(var);

    let inf_dir = parse_infinity_target(target_str).unwrap_or(0);
    let body_latex = ast.to_latex();

    if inf_dir != 0 {
        let (x_min, x_max) = if inf_dir > 0 { (0.5, 24.0) } else { (-24.0, -0.5) };
        let target_latex = if inf_dir > 0 {
            r"\infty".to_string()
        } else {
            r"-\infty".to_string()
        };
        let n = 80usize;
        let mut pts = Vec::with_capacity(n + 1);
        let mut y_lo = result_f64.min(0.0);
        let mut y_hi = result_f64.max(0.0);
        for i in 0..=n {
            let x = x_min + (x_max - x_min) * (i as f64) / (n as f64);
            let y = ast.eval_f64(var, x, &f64_env);
            if y.is_finite() && (y - result_f64).abs() < 40.0 * (1.0 + result_f64.abs()) {
                y_lo = y_lo.min(y);
                y_hi = y_hi.max(y);
                pts.push([x, y]);
            }
        }
        if pts.len() < 4 {
            return None;
        }
        let y_span = (y_hi - y_lo).max(1.0);
        let y_pad = y_span * 0.22;
        let y_min = y_lo - y_pad;
        let y_max = y_hi + y_pad;
        let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
        let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);
        let probe_x = if inf_dir > 0 { 24.0 } else { -24.0 };
        let probe_y = ast.eval_f64(var, probe_x, &f64_env);
        let probe_lbl = if probe_y.is_finite() {
            Some(format!("f({probe_x:.0}) ≈ {}", format_clean_f64(probe_y)))
        } else {
            None
        };
        let (left_probe_label, right_probe_label) = if inf_dir < 0 {
            (probe_lbl, None)
        } else {
            (None, probe_lbl)
        };
        return Some(IntegralVisualTrace::LimitApproach {
            var: var.to_string(),
            target_latex,
            body_latex,
            result_latex: result_latex.to_string(),
            result_f64,
            infinity_dir: inf_dir,
            target_f64: None,
            is_hole: false,
            left_probe_label,
            right_probe_label,
            x_min,
            x_max,
            y_min,
            y_max,
            x_ticks,
            y_ticks,
            left_curve: pts,
            right_curve: Vec::new(),
            conclude_step,
        });
    }

    // Finite target x -> c
    let t_ast = parse_expr(target_str).ok()?;
    let c = t_ast.eval(env).ok()?.to_f64();
    if !c.is_finite() {
        return None;
    }
    let direct_y = ast.eval_f64(var, c, &f64_env);
    let is_hole = !direct_y.is_finite() || (direct_y - result_f64).abs() > 1e-3;
    let x_min = c - 2.4;
    let x_max = c + 2.4;

    let half_n = 36usize;
    let eps = 0.018;
    let mut left_curve = Vec::with_capacity(half_n + 1);
    let mut right_curve = Vec::with_capacity(half_n + 1);
    let mut y_lo = result_f64.min(0.0);
    let mut y_hi = result_f64.max(0.0);
    let y_guard = 25.0 * (1.0 + result_f64.abs());

    for i in 0..=half_n {
        let xl = x_min + ((c - eps) - x_min) * (i as f64) / (half_n as f64);
        let yl = ast.eval_f64(var, xl, &f64_env);
        if yl.is_finite() && (yl - result_f64).abs() < y_guard {
            y_lo = y_lo.min(yl);
            y_hi = y_hi.max(yl);
            left_curve.push([xl, yl]);
        }
        let xr = (c + eps) + (x_max - (c + eps)) * (i as f64) / (half_n as f64);
        let yr = ast.eval_f64(var, xr, &f64_env);
        if yr.is_finite() && (yr - result_f64).abs() < y_guard {
            y_lo = y_lo.min(yr);
            y_hi = y_hi.max(yr);
            right_curve.push([xr, yr]);
        }
    }
    if left_curve.len() < 2 && right_curve.len() < 2 {
        return None;
    }

    let y_span = (y_hi - y_lo).max(1.0);
    let y_pad = y_span * 0.24;
    let y_min = y_lo - y_pad;
    let y_max = y_hi + y_pad;
    let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    let ly_probe = ast.eval_f64(var, c - 0.01, &f64_env);
    let ry_probe = ast.eval_f64(var, c + 0.01, &f64_env);
    let left_probe_label = ly_probe
        .is_finite()
        .then(|| format!("kiri ({var}→{}⁻) ≈ {:.4}", format_clean_f64(c), ly_probe));
    let right_probe_label = ry_probe
        .is_finite()
        .then(|| format!("kanan ({var}→{}⁺) ≈ {:.4}", format_clean_f64(c), ry_probe));

    Some(IntegralVisualTrace::LimitApproach {
        var: var.to_string(),
        target_latex: t_ast.to_latex(),
        body_latex,
        result_latex: result_latex.to_string(),
        result_f64,
        infinity_dir: 0,
        target_f64: Some(c),
        is_hole,
        left_probe_label,
        right_probe_label,
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        left_curve,
        right_curve,
        conclude_step,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn symbolic_derivatives_match_exact_rules_and_numerical_central_diff() {
        let env = BTreeMap::new();
        // Polynomial: d/dx(x^3 - 3x^2 + 2x - 7) = 3x^2 - 6x + 2
        let p = parse_expr("x^3 - 3*x^2 + 2*x - 7").unwrap();
        let dp = differentiate_expr(&p, "x").unwrap();
        let sample_xs = [-2.3, -0.7, 0.0, 1.4, 3.1];
        for x in sample_xs {
            let exact_slope = dp.eval_f64("x", x, &env);
            let h = 1e-6;
            let num_slope = (p.eval_f64("x", x + h, &env) - p.eval_f64("x", x - h, &env)) / (2.0 * h);
            assert!((exact_slope - num_slope).abs() < 1e-6, "poly mismatch at x={x}");
        }

        // Chain, product, quotient, trig, log, exp, sqrt!
        let cases = [
            ("sin(2*x)", 0.7),
            ("cos(x^2)", 1.1),
            ("x * exp(x)", 0.5),
            ("(x^2 + 1) / (x + 2)", 1.3),
            ("ln(x^2 + 1)", 2.0),
            ("sqrt(3*x + 1)", 1.5),
            ("tan(x)", 0.4),
            ("atan(2*x)", 0.6),
        ];
        for (src, x) in cases {
            let ast = parse_expr(src).unwrap();
            let d = differentiate_expr(&ast, "x").unwrap();
            let sym_v = d.eval_f64("x", x, &env);
            let h = 1e-6;
            let num_v =
                (ast.eval_f64("x", x + h, &env) - ast.eval_f64("x", x - h, &env)) / (2.0 * h);
            assert!(
                (sym_v - num_v).abs() < 1e-5,
                "derivative mismatch on `{src}` at x={x}: sym={sym_v} vs num={num_v} (d={})",
                d.to_plain_string()
            );
        }
    }

    #[test]
    fn exact_ftc_and_gauss_kronrod_definite_integrals_agree_and_limits_apply_lhopital() {
        let env = BTreeMap::new();
        // Exact FTC: int_0^2 (3*x^2 + 2*x) dx = [x^3 + x^2]_0^2 = 8 + 4 = 12.
        let r1 = eval_calculus_str(r"\int_{0}^{2} (3*x^2 + 2*x) dx", &env).unwrap();
        assert!(r1.is_exact);
        assert_eq!(r1.display, "12");

        // Exact trig FTC: int_0^pi sin(x) dx = 2.
        let r2 = eval_calculus_str(r"\int_{0}^{\pi} sin(x) dx", &env).unwrap();
        assert!(r2.is_exact);
        assert_eq!(r2.display, "2");

        // Non-elementary Gauss-Kronrod: int_0^1 exp(-x^2) dx = 0.746824132812427...
        let r3 = eval_calculus_str(r"\int_{0}^{1} exp(-x^2) dx", &env).unwrap();
        let v3: f64 = r3.display.parse().unwrap();
        assert!((v3 - 0.746824132812427).abs() < 1e-9);

        // Fundamental theorem check: d/dx(antideriv(f)) == f!
        let f = parse_expr("4*x^3 - 2*x + cos(2*x)").unwrap();
        let big_f = antiderivative_expr(&f, "x").unwrap();
        let df = differentiate_expr(&big_f, "x").unwrap();
        let fenv = BTreeMap::new();
        for x in [-1.2, 0.3, 2.1] {
            assert!((f.eval_f64("x", x, &fenv) - df.eval_f64("x", x, &fenv)).abs() < 1e-10);
        }

        // L'Hôpital limits!
        let l1 = eval_calculus_str(r"\lim_{x \to 0} \frac{sin(x)}{x}", &env).unwrap();
        assert!(l1.is_exact);
        assert_eq!(l1.display, "1");

        let l2 = eval_calculus_str(r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", &env).unwrap();
        assert!(l2.is_exact);
        assert_eq!(l2.display, "4");

        // 2nd-order L'Hôpital: lim_{x->0} (1 - cos(x)) / x^2 = 1/2!
        let l3 = eval_calculus_str(r"\lim_{x \to 0} \frac{1 - cos(x)}{x^2}", &env).unwrap();
        assert!(l3.is_exact);
        assert_eq!(l3.display, "1/2");
    }

    #[test]
    fn advanced_symbolic_indefinite_integrals_usub_byparts_and_inverse_trig() {
        let env = BTreeMap::new();
        let fenv = BTreeMap::new();

        // Both exact textbook integrals from user test cases + full u-sub / by-parts / inverse-trig suite!
        let cases = [
            r"\int \frac{8x}{\sqrt{x^2 + 5}} dx",
            r"\int (x^2 + 1)e^{2x} dx",
            r"\int (x^2 + 1)\mathrm{e}^{2x}\,\mathrm{d}x",
            r"\int e^x dx",
            r"\int 3x^2 + 2x dx",
            r"\int (x^2 + 1)*exp(2*x) dx",
            r"\int \frac{2x}{x^2 + 1} dx",
            r"\int x*sin(x^2) dx",
            r"\int x*e^{x^2} dx",
            r"\int sin(x)^2 * cos(x) dx",
            r"\int x*(x^2 + 1)^3 dx",
            r"\int \frac{ln(x)}{x} dx",
            r"\int \frac{e^x}{e^x + 1} dx",
            r"\int \frac{2x + 3}{(x^2 + 3x + 1)^2} dx",
            r"\int x*e^{2x} dx",
            r"\int x*sin(x) dx",
            r"\int x^2*cos(x) dx",
            r"\int x*ln(x) dx",
            r"\int ln(3*x + 2) dx",
            r"\int \frac{1}{x^2 + 4} dx",
            r"\int \frac{1}{x^2 + 1} dx",
            r"\int \frac{1}{\sqrt{4 - x^2}} dx",
            r"\int tan(2*x) dx",
        ];

        for query_str in cases {
            let res = eval_calculus_str(query_str, &env)
                .unwrap_or_else(|e| panic!("failed to integrate `{query_str}`: {e}"));
            assert!(res.is_exact, "expected exact result for `{query_str}`");

            // Independent FTC check: d/dx(F) == f across valid domain points!
            let Some(CalculusQuery::IndefiniteIntegral { var, body }) =
                parse_calculus_query(query_str)
            else {
                panic!("failed to parse `{query_str}`");
            };
            let integrand = parse_expr(&body).unwrap();
            let anti = parse_expr(&res.plain_expr).unwrap();
            let df = differentiate_expr(&anti, &var).unwrap();
            let mut valid = 0usize;
            for x in [0.23, 0.57, 0.91, 1.37, 1.83] {
                let fx = integrand.eval_f64(&var, x, &fenv);
                if !fx.is_finite() {
                    continue;
                }
                let dfx = df.eval_f64(&var, x, &fenv);
                assert!(
                    (fx - dfx).abs() <= 1e-6 * (1.0 + fx.abs()),
                    "FTC mismatch on `{query_str}` at x={x}: f={fx} vs F'={dfx} (F={})",
                    res.plain_expr
                );
                valid += 1;
            }
            assert!(valid >= 3, "too few valid domain points for `{query_str}`");
        }

        // Verify pedagogical 5-step substitution + IntegralVisual trace & no stray `=` notation bugs!
        let cos_steps = generate_indefinite_integral_steps(r"\int 6x*cos(x^2) dx", "x").unwrap();
        match cos_steps {
            MethodStepsOutput::IntegralVisual {
                method_title,
                visual,
                steps,
                ..
            } => {
                assert!(method_title.contains("Substitusi u"), "title={method_title}");
                assert_eq!(steps.len(), 6, "expected initial + 5 substitution steps");
                assert!(matches!(
                    visual,
                    IntegralVisualTrace::Substitution { ref sub_var, .. } if sub_var == "u"
                ));
                // Step 1: u = x^2 (single statement: left == right, no stray `=`!)
                assert_eq!(steps[1].left_latex, steps[1].right_latex);
                assert!(steps[1].left_latex.starts_with("u = "));
                // Step 2: du/dx = 2x => dx = du/(2x) (single statement: left == right!)
                assert_eq!(steps[2].left_latex, steps[2].right_latex);
                assert!(steps[2].left_latex.contains(r"\implies dx = "));
                // Step 3: substituted integral -> simplified integral in u
                assert!(steps[3].right_latex.contains("du"));
                // Step 4: antiderivative in u before substituting back
                assert!(
                    steps[4].right_latex.contains("sin")
                        && steps[4].right_latex.contains(r"\left(u\right)"),
                    "got {}",
                    steps[4].right_latex
                );
                // Step 5: final answer substituted back to x^2
                assert!(steps[5].description.contains("Kembalikan"));
            }
            _ => panic!("expected IntegralVisual"),
        }

        // Variable collision guard: `\int 6u cos(u^2) du` must switch substitution var to `w`!
        let u_var_steps =
            generate_indefinite_integral_steps(r"\int 6u*cos(u^2) du", "u").unwrap();
        match u_var_steps {
            MethodStepsOutput::IntegralVisual {
                method_title,
                visual,
                steps,
                ..
            } => {
                assert!(method_title.contains("Substitusi w"), "title={method_title}");
                assert!(steps[1].left_latex.starts_with("w = "), "got {}", steps[1].left_latex);
                assert!(matches!(
                    visual,
                    IntegralVisualTrace::Substitution { ref sub_var, .. } if sub_var == "w"
                ));
            }
            _ => panic!("expected IntegralVisual"),
        }

        // Clean `dx` reciprocal: `\int ln(x)/x dx` has `du/dx = 1/x`, so `dx = x\, du` (not stacked fraction!).
        let ln_sub_steps =
            generate_indefinite_integral_steps(r"\int \frac{ln(x)}{x} dx", "x").unwrap();
        match ln_sub_steps {
            MethodStepsOutput::IntegralVisual { steps, .. } => {
                assert!(
                    steps[2].left_latex.contains(r"dx = x\, du"),
                    "expected clean reciprocal dx = x du, got {}",
                    steps[2].left_latex
                );
            }
            _ => panic!("expected IntegralVisual"),
        }

        // Tabular DI by-parts for degree >= 2: `\int (x^2 + 1)e^{2x} dx`
        let parts_steps =
            generate_indefinite_integral_steps(r"\int (x^2 + 1)e^{2x} dx", "x").unwrap();
        match parts_steps {
            MethodStepsOutput::IntegralVisual {
                method_title,
                visual,
                steps,
                ..
            } => {
                assert!(method_title.contains("Tabular"), "title={method_title}");
                assert!(matches!(
                    visual,
                    IntegralVisualTrace::TabularByParts { ref d_col_latex, ref i_col_latex, ref signs_positive, .. }
                        if d_col_latex.len() == 4 && i_col_latex.len() == 4 && signs_positive == &[true, false, true]
                ));
                // Pick u & dv step must have left == right (no stray `u = ... = dv = ...`)!
                assert_eq!(steps[1].left_latex, steps[1].right_latex);
                assert!(steps[1].left_latex.contains(r"\quad dv = "));
                // Diagonal step must also have left == right!
                assert_eq!(steps[2].left_latex, steps[2].right_latex);
            }
            _ => panic!("expected IntegralVisual"),
        }

        // Single-step by-parts for degree 1 & LIATE `ln`: `\int x*ln(x) dx`
        let ln_parts = generate_indefinite_integral_steps(r"\int x*ln(x) dx", "x").unwrap();
        match ln_parts {
            MethodStepsOutput::IntegralVisual {
                method_title,
                visual,
                steps,
                ..
            } => {
                assert!(method_title.contains("Parsial"), "title={method_title}");
                assert!(matches!(visual, IntegralVisualTrace::SingleByParts { .. }));
                assert_eq!(steps[1].left_latex, steps[1].right_latex);
                assert!(
                    steps[1].left_latex.starts_with("u = ")
                        && steps[1].left_latex.contains("ln"),
                    "got {}",
                    steps[1].left_latex
                );
                assert_eq!(steps[2].left_latex, steps[2].right_latex);
                assert!(steps[3].left_latex.contains(r"u \cdot v - \int v\, du"));
            }
            _ => panic!("expected IntegralVisual"),
        }

        // Sum of substitution + constant must NOT emit a false whole-integral `u`-sub step!
        let mixed_steps =
            generate_indefinite_integral_steps(r"\int (6x*cos(x^2) + 5) dx", "x").unwrap();
        match mixed_steps {
            MethodStepsOutput::StepsList { method_title, .. } => {
                assert!(
                    !method_title.contains("Substitusi"),
                    "mixed sum should not claim whole-expr substitution: {method_title}"
                );
            }
            _ => panic!("expected StepsList"),
        }

        // Definite integral with u-sub: int_0^2 8x / sqrt(x^2 + 5) dx = 8*(3 - sqrt(5)) ≈ 6.11145618
        let def_u = eval_calculus_str(r"\int_{0}^{2} \frac{8x}{\sqrt{x^2 + 5}} dx", &env).unwrap();
        let def_v: f64 = def_u.display.parse().unwrap_or_else(|_| {
            parse_expr(&def_u.plain_expr)
                .unwrap()
                .eval(&env)
                .unwrap()
                .to_f64()
        });
        assert!((def_v - 8.0 * (3.0 - 5.0_f64.sqrt())).abs() < 1e-6);

        // Ensure tabular trig combining never emits ugly `+ -` (e.g. `(x^2 + 2) sin(x)` -> `2x sin(x) - x^2 cos(x)`).
        let trig_tab = eval_calculus_str(r"\int (x^2 + 2)*sin(x) dx", &env).unwrap();
        assert!(
            !trig_tab.latex.contains("+ -") && !trig_tab.plain_expr.contains("+ -"),
            "unexpected `+ -` in {}",
            trig_tab.latex
        );

        // Non-elementary integral MUST still be rejected (Zero False Confidence).
        assert!(eval_calculus_str(r"\int e^{-x^2} dx", &env).is_err());
    }

    #[test]
    fn limits_at_positive_and_negative_infinity() {
        let env = BTreeMap::new();

        // LaTeX formatting for infinity targets.
        let tex = calculus_str_to_latex(r"\lim_{x \to -\infty} \frac{1}{x}").unwrap();
        assert!(tex.contains(r"-\infty"), "tex={tex}");
        let tex_pos = calculus_str_to_latex("lim(1/x, x, inf)").unwrap();
        assert!(tex_pos.contains(r"\infty"), "tex_pos={tex_pos}");

        // Exact rational degree rules.
        let r_eq = eval_calculus_str(r"\lim_{x \to \infty} \frac{3x^2 + 2x - 1}{x^2 - 5}", &env)
            .unwrap();
        assert!(r_eq.is_exact);
        assert_eq!(r_eq.display, "3");

        let r_lt =
            eval_calculus_str(r"\lim_{x \to \infty} \frac{4x + 1}{2x^2 + 3}", &env).unwrap();
        assert!(r_lt.is_exact);
        assert_eq!(r_lt.display, "0");

        let r_neg =
            eval_calculus_str(r"\lim_{x \to -\infty} \frac{5x^3 - x}{2x^3 + 7}", &env).unwrap();
        assert!(r_neg.is_exact);
        assert_eq!(r_neg.display, "5/2");

        // Divergent rational ratios must return honest errors.
        let div_pos = eval_calculus_str(r"\lim_{x \to \infty} \frac{x^3 + 1}{x^2 + 2}", &env);
        assert!(div_pos.is_err());
        let div_neg = eval_calculus_str(r"\lim_{x \to -\infty} \frac{x^3 + 1}{x^2 + 2}", &env);
        assert!(div_neg.is_err());

        // Transcendental & radical limits at ±∞.
        let lim_e =
            eval_calculus_str(r"\lim_{x \to \infty} (1 + \frac{1}{x})^x", &env).unwrap();
        let e_val: f64 = lim_e.display.parse().unwrap();
        assert!(
            (e_val - std::f64::consts::E).abs() < 1e-5,
            "expected e, got {e_val}"
        );

        let lim_rad_pos =
            eval_calculus_str(r"\lim_{x \to \infty} \frac{\sqrt{4x^2 + 1}}{x + 3}", &env).unwrap();
        assert_eq!(lim_rad_pos.display, "2");

        let lim_rad_neg =
            eval_calculus_str(r"\lim_{x \to -\infty} \frac{\sqrt{4x^2 + 1}}{x + 3}", &env)
                .unwrap();
        assert_eq!(lim_rad_neg.display, "-2");

        let lim_exp = eval_calculus_str(r"\lim_{x \to \infty} exp(-x)", &env).unwrap();
        assert_eq!(lim_exp.display, "0");

        let lim_atan = eval_calculus_str(r"\lim_{x \to \infty} atan(x)", &env).unwrap();
        let atan_v: f64 = lim_atan.display.parse().unwrap();
        assert!((atan_v - std::f64::consts::FRAC_PI_2).abs() < 1e-6);

        // Oscillatory & unbounded limits MUST be rejected!
        assert!(eval_calculus_str(r"\lim_{x \to \infty} sin(x)", &env).is_err());
        assert!(eval_calculus_str(r"\lim_{x \to \infty} ln(x)", &env).is_err());
    }

    #[test]
    fn definite_integral_riemann_visual_trace_and_convergence() {
        let env = BTreeMap::new();

        // 1. Exact positive polynomial: int_0^2 (3x^2 + 2x + 1) dx = 14
        let out_pos =
            generate_definite_integral_steps(r"\int_{0}^{2} (3*x^2 + 2*x + 1) dx", &env, false)
                .unwrap();
        let MethodStepsOutput::IntegralVisual {
            summary_latex,
            visual:
                IntegralVisualTrace::DefiniteRiemann {
                    is_exact,
                    riemann_levels,
                    has_positive,
                    has_negative,
                    result_f64,
                    curve_points,
                    shaded_points,
                    ..
                },
            ..
        } = out_pos
        else {
            panic!("expected DefiniteRiemann visual for exact polynomial");
        };
        assert_eq!(summary_latex, "14");
        assert!(is_exact && has_positive && !has_negative);
        assert_eq!(riemann_levels.len(), 3);
        assert_eq!(riemann_levels[0].n, 4);
        assert_eq!(riemann_levels[2].n, 16);
        assert!((riemann_levels[2].sum - result_f64).abs() < (riemann_levels[0].sum - result_f64).abs());
        assert!(curve_points.len() >= 50 && shaded_points.len() >= 50);

        // 2. Sign-crossing curve: int_{-1}^{3} (x^3 - x) dx = 16 (both + and - regions!)
        let out_cross =
            generate_definite_integral_steps(r"\int_{-1}^{3} (x^3 - x) dx", &env, false).unwrap();
        assert!(matches!(
            out_cross,
            MethodStepsOutput::IntegralVisual {
                ref summary_latex,
                visual: IntegralVisualTrace::DefiniteRiemann {
                    has_positive: true,
                    has_negative: true,
                    ..
                },
                ..
            } if summary_latex == "16"
        ));

        // 3. Non-elementary numerical curve: int_0^1 exp(-x^2) dx
        let out_num =
            generate_definite_integral_steps(r"\int_{0}^{1} exp(-x^2) dx", &env, true).unwrap();
        assert!(matches!(
            out_num,
            MethodStepsOutput::IntegralVisual {
                visual: IntegralVisualTrace::DefiniteRiemann {
                    is_exact: false,
                    ref riemann_levels,
                    ..
                },
                ..
            } if riemann_levels.len() == 3
        ));

        // 4. Interactive Derivative Tangent Slider (1st & 2nd order + positive-only ln(x) domain)
        let d1_vis = generate_derivative_steps("x^3 - 3*x", "x", 1).unwrap();
        assert!(matches!(
            d1_vis,
            MethodStepsOutput::IntegralVisual {
                visual: IntegralVisualTrace::DerivativeTangent {
                    order: 1,
                    ref samples,
                    ..
                },
                ..
            } if samples.len() >= 15
        ));
        let d2_vis = generate_derivative_steps("x^3 - 3*x", "x", 2).unwrap();
        assert!(matches!(
            d2_vis,
            MethodStepsOutput::IntegralVisual {
                visual: IntegralVisualTrace::DerivativeTangent {
                    order: 2,
                    d2_latex: Some(_),
                    ..
                },
                ..
            }
        ));
        let d_ln = generate_derivative_steps("ln(x)", "x", 1).unwrap();
        assert!(matches!(
            d_ln,
            MethodStepsOutput::IntegralVisual {
                visual: IntegralVisualTrace::DerivativeTangent { x_min, .. },
                ..
            } if x_min > 0.0
        ));
    }

    #[test]
    fn positivity_guard_checks_strictly_positive_expressions_and_simplifies_ln_abs() {
        for pos in [
            "5",
            "3*x^2 + 2",
            "x^2 + x + 1",
            "x^4 + 1",
            "exp(x)",
            "e^(2*x) + 1",
            "(x - 1)^2 + 1",
            "(3*x^2 + 2) * (x^2 + 1)",
        ] {
            let ast = parse_expr(pos).unwrap();
            assert!(
                is_strictly_positive_real(&ast, "x"),
                "expected `{pos}` to be strictly positive"
            );
        }

        for non_pos in [
            "0",
            "-3",
            "x",
            "2*x + 1",
            "x^2",
            "x^2 - 1",
            "x^2 + 2*x + 1",
            "x^2 + a",
        ] {
            let ast = parse_expr(non_pos).unwrap();
            assert!(
                !is_strictly_positive_real(&ast, "x"),
                "expected `{non_pos}` NOT to be strictly positive"
            );
        }

        // Positive denominator `3x^2 + 2`: drops `|...|` and emits positivity note.
        let pos_int = generate_indefinite_integral_steps("6*x / (3*x^2 + 2)", "x").unwrap();
        let MethodStepsOutput::IntegralVisual {
            summary_latex,
            steps,
            visual: IntegralVisualTrace::Substitution { final_latex, .. },
            ..
        } = pos_int
        else {
            panic!("expected Substitution visual for 6x/(3x^2+2)");
        };
        assert!(!summary_latex.contains(r"\left|"), "should strip abs: {summary_latex}");
        assert!(!final_latex.contains(r"\left|"), "visual final should strip abs: {final_latex}");
        assert!(
            steps.iter().any(|s| s.description.contains("tanda mutlak dapat dihilangkan")),
            "expected positivity explanation step: {steps:?}"
        );

        // Indefinite-sign denominator `x^2 - 1`: MUST keep `|...|`.
        let mixed_int = generate_indefinite_integral_steps("2*x / (x^2 - 1)", "x").unwrap();
        let MethodStepsOutput::IntegralVisual { summary_latex: mixed_sum, .. } = mixed_int else {
            panic!("expected Substitution visual for 2x/(x^2-1)");
        };
        assert!(
            mixed_sum.contains(r"\left|"),
            "must preserve abs for sign-changing denominator: {mixed_sum}"
        );
    }

    #[test]
    fn routes_ln_linear_to_integration_by_parts_and_passes_ftc() {
        for expr_src in ["ln(2*x)", "ln(2*x + 3)", "4 * ln(2*x + 3)"] {
            let ast = parse_expr(expr_src).unwrap();
            let (anti, plan) = antiderivative_with_plan(&ast, "x")
                .unwrap_or_else(|| panic!("expected antiderivative for `{expr_src}`"));
            assert!(
                matches!(plan, AntiderivPlan::ByParts { .. }),
                "expected ByParts plan for `{expr_src}`, got {plan:?}"
            );
            assert!(
                verify_antiderivative_ftc(&ast, &anti, "x"),
                "FTC verification failed for `{expr_src}` -> `{}`",
                anti.to_latex()
            );

            let out = generate_indefinite_integral_steps(expr_src, "x").unwrap();
            assert!(
                matches!(
                    out,
                    MethodStepsOutput::IntegralVisual {
                        visual: IntegralVisualTrace::SingleByParts { .. },
                        ..
                    }
                ),
                "expected SingleByParts visual for `{expr_src}`, got {out:?}"
            );
        }
    }

    #[test]
    fn definite_integral_substitution_propagates_plan_bounds_and_show_before_eval() {
        let env = BTreeMap::new();
        let out = generate_definite_integral_steps(r"\int_{0}^{2} x * (1 + x^2)^3 dx", &env, false)
            .unwrap();
        let MethodStepsOutput::IntegralVisual {
            summary_latex,
            steps,
            ..
        } = out
        else {
            panic!("expected IntegralVisual for definite integral");
        };
        assert_eq!(summary_latex, "78");
        assert!(
            steps.iter().any(|s| s.left_latex.contains("u = 1") && s.left_latex.contains("u = 5")),
            "expected shifted u bounds 1 and 5 in steps: {steps:?}"
        );
        assert!(
            steps.iter().any(|s| !s.sub_steps.is_empty()),
            "expected sub_steps (`Dari mana?`) on definite substitution: {steps:?}"
        );
        assert!(
            steps.iter().any(|s| s.left_latex.contains("5^{4}") && s.left_latex.contains("1^{4}")),
            "expected Show-Before-Eval raw substitution 5^4 and 1^4: {steps:?}"
        );
    }

    #[test]
    fn by_parts_x_exp_3x_omits_unit_du_simplifies_uv_and_expands_before_factoring() {
        let ast = parse_expr("x * e^(3*x)").unwrap();
        let (anti, plan) = antiderivative_with_plan(&ast, "x").unwrap();
        assert!(matches!(plan, AntiderivPlan::ByParts { .. }));
        assert!(verify_antiderivative_ftc(&ast, &anti, "x"));

        let out = generate_indefinite_integral_steps("x * e^(3*x)", "x").unwrap();
        let MethodStepsOutput::IntegralVisual { steps, .. } = out else {
            panic!("expected IntegralVisual for x*e^(3x)");
        };
        assert!(
            steps.iter().all(|s| !s.left_latex.contains(r"du = 1\, dx") && !s.left_latex.contains("du = 1 dx")),
            "must omit unit coefficient in du = dx: {steps:?}"
        );
        assert!(
            steps.iter().any(|s| s.left_latex.contains("du = dx")),
            "expected clean `du = dx` in steps: {steps:?}"
        );
        assert!(
            steps.iter().all(|s| !s.right_latex.contains(r"x \cdot \frac{1}{3} \cdot e^{3x}")),
            "must canonicalize u*v scalar to front: {steps:?}"
        );
        assert!(
            steps.iter().any(|s| s.right_latex.contains(r"\frac{1}{3}x e^{3x}")),
            "expected canonical `\\frac{{1}}{{3}}x e^{{3x}}`: {steps:?}"
        );
        assert!(
            steps.iter().any(|s| s.right_latex.contains(r"\frac{1}{9}e^{3x}")),
            "expected expanded intermediate term `\\frac{{1}}{{9}}e^{{3x}}`: {steps:?}"
        );
    }

    #[test]
    fn derivative_quotient_rule_attaches_u_v_sub_steps() {
        let out = generate_derivative_steps("(x^2 - 4) / (x - 2)", "x", 1).unwrap();
        let (summary_latex, steps) = match out {
            MethodStepsOutput::IntegralVisual {
                summary_latex,
                steps,
                ..
            }
            | MethodStepsOutput::StepsList {
                summary_latex,
                steps,
                ..
            } => (summary_latex, steps),
            other => panic!("unexpected derivative output: {other:?}"),
        };
        assert_eq!(summary_latex, "1", "rational quotient (x^2-4)/(x-2) derivative must simplify to 1");
        assert!(
            !steps[1].sub_steps.is_empty(),
            "quotient rule step must expose u/v sub_steps: {steps:?}"
        );
        assert!(
            steps[1].sub_steps.iter().any(|sub| sub.left_latex.contains("u =") && sub.left_latex.contains("u' =")),
            "expected u and u' declaration in sub_steps: {:?}",
            steps[1].sub_steps
        );
        assert!(
            steps[1].sub_steps.iter().any(|sub| sub.left_latex.contains("v =") && sub.left_latex.contains("v' =")),
            "expected v and v' declaration in sub_steps: {:?}",
            steps[1].sub_steps
        );
        assert!(
            steps[1].sub_steps.iter().all(|sub| !sub.left_latex.contains(r"2x \cdot \left(x - 2\right)")),
            "quotient sub_steps must not emit manual cdot before parens: {:?}",
            steps[1].sub_steps
        );
        assert!(
            steps[1].sub_steps.iter().any(|sub| sub.description.contains(r"x - 2 \neq 0")),
            "expected domain cancellation note x - 2 != 0: {:?}",
            steps[1].sub_steps
        );
    }

    #[test]
    fn wave2_limit_lhopital_attaches_zero_over_zero_and_derivative_sub_steps() {
        let env = BTreeMap::new();
        let out = generate_limit_steps(r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", &env).unwrap();
        let (summary_latex, steps) = match out {
            MethodStepsOutput::IntegralVisual {
                summary_latex,
                steps,
                ..
            }
            | MethodStepsOutput::StepsList {
                summary_latex,
                steps,
                ..
            } => (summary_latex, steps),
            other => panic!("unexpected limit output: {other:?}"),
        };
        assert_eq!(summary_latex, "4");
        let lhop_step = steps
            .iter()
            .find(|s| s.description.contains("L'Hôpital"))
            .expect("expected L'Hôpital step");
        assert!(
            lhop_step.description.contains(r"$\frac{0}{0}$"),
            "L'Hôpital description must wrap 0/0 in inline math: {}",
            lhop_step.description
        );
        assert_eq!(lhop_step.sub_steps.len(), 3);
        assert!(
            lhop_step.sub_steps[0].left_latex.contains(r"= \frac{0}{0}"),
            "first sub_step must prove 0/0 via substitution: {:?}",
            lhop_step.sub_steps[0]
        );
        assert!(
            lhop_step.sub_steps[1].left_latex.contains("= 2x"),
            "second sub_step must show numerator derivative = 2x: {:?}",
            lhop_step.sub_steps[1]
        );
        assert!(
            lhop_step.sub_steps[2].left_latex.contains("= 1"),
            "third sub_step must show denominator derivative = 1: {:?}",
            lhop_step.sub_steps[2]
        );
        assert!(lhop_step.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()));
    }

    #[test]
    fn wave4_stationary_points_attach_solve_and_show_before_eval_sub_steps() {
        let env = BTreeMap::new();
        // f(x) = x^3 - 3x^2 + 2 -> f'(x) = 3x^2 - 6x = 0 -> x = 0 (max, y=2), x = 2 (min, y=-2)
        let out = generate_stationary_points_steps("x^3 - 3*x^2 + 2", "x", &env).unwrap();
        let steps = match out {
            MethodStepsOutput::IntegralVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected stationary output: {other:?}"),
        };
        assert!(steps.len() >= 6);
        for st in &steps {
            assert_eq!(st.description.matches('$').count() % 2, 0, "unbalanced `$` in {}", st.description);
            assert!(
                !st.description.contains('→'),
                "ASCII arrow leaked into description: {}",
                st.description
            );
            assert!(st.sub_steps.len() <= 8, "sub_steps exceed cap: {}", st.sub_steps.len());
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty(), "sub_steps must stay 1-level flat");
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        // Step 2 solves f'(x) = 0 with quadratic sub_steps (a,b,c + D + ABC + roots)
        assert!(
            steps[2].sub_steps.len() >= 3,
            "f'(x)=0 step must expose solving sub_steps: {:?}",
            steps[2].sub_steps
        );
        assert!(
            steps[2].sub_steps.iter().any(|s| s.left_latex.contains("D =")),
            "expected discriminant sub_step in f'(x)=0: {:?}",
            steps[2].sub_steps
        );
        // Critical point steps expose Show-Before-Eval f(x0) and f''(x0)
        let crit_steps: Vec<&LinearStep> = steps
            .iter()
            .filter(|s| s.kind == LinearStepKind::Conclude)
            .collect();
        assert_eq!(crit_steps.len(), 2);
        for cs in crit_steps {
            assert_eq!(cs.sub_steps.len(), 3);
            assert!(
                cs.sub_steps[0].left_latex.contains(r"f\left("),
                "expected Show-Before-Eval f(x0): {:?}",
                cs.sub_steps[0]
            );
            assert!(
                cs.sub_steps[1].left_latex.contains(r"f''\left("),
                "expected Show-Before-Eval f''(x0): {:?}",
                cs.sub_steps[1]
            );
        }

        // Also test linear f'(x) = 0 case: f(x) = x^2 - 4x + 5 -> f'(x) = 2x - 4 = 0 -> x = 2
        let out_lin = generate_stationary_points_steps("x^2 - 4*x + 5", "x", &env).unwrap();
        let lin_steps = match out_lin {
            MethodStepsOutput::IntegralVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected stationary output: {other:?}"),
        };
        assert!(!lin_steps[2].sub_steps.is_empty(), "linear f'(x)=0 must expose isolation sub_steps");
    }
}
