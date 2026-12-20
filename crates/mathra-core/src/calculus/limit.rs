use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{AngleUnit, BinaryOp, Expr, UnaryOp, parse_expr, with_angle_unit};
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::CalculusQuery;
use super::diff::{
    differentiate_expr, format_clean_f64, substitute_expr, substitute_unevaluated,
};
use super::query::parse_calculus_query;
use super::simplify::{
    extract_poly_coeffs, simplify_expr, simplify_rational_poly_quotient,
};
use super::visual::build_limit_approach_visual;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum LimitSide {
    TwoSided,
    Right,
    Left,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum LimitTarget {
    Infinity(i8),
    Finite { expr_str: String, side: LimitSide },
}

#[derive(Debug, Clone, PartialEq)]
pub(super) enum LimitOutcome {
    Finite { val: ExactValue, is_exact: bool },
    PosInfinity,
    NegInfinity,
}

impl LimitOutcome {
    pub(super) fn is_exact(&self) -> bool {
        match self {
            Self::Finite { is_exact, .. } => *is_exact,
            Self::PosInfinity | Self::NegInfinity => true,
        }
    }

    pub(super) fn to_display(&self) -> String {
        match self {
            Self::Finite { val, .. } => val.to_string(),
            Self::PosInfinity => "+∞".into(),
            Self::NegInfinity => "-∞".into(),
        }
    }

    pub(super) fn to_latex(&self) -> String {
        match self {
            Self::Finite { val, .. } => val.to_latex(),
            Self::PosInfinity => r"+\infty".into(),
            Self::NegInfinity => r"-\infty".into(),
        }
    }

    pub(super) fn to_plain_expr(&self) -> String {
        match self {
            Self::Finite { val, .. } => val.to_string(),
            Self::PosInfinity => "+inf".into(),
            Self::NegInfinity => "-inf".into(),
        }
    }

    pub(super) fn to_f64_opt(&self) -> Option<f64> {
        match self {
            Self::Finite { val, .. } => Some(val.to_f64()),
            Self::PosInfinity | Self::NegInfinity => None,
        }
    }
}

/// Parses infinity limit targets: `\infty`, `+\infty`, `inf`, `+inf`, `∞` -> `Some(1)`,
/// and `-\infty`, `-inf`, `-∞` -> `Some(-1)`.
pub(super) fn parse_infinity_target(target_str: &str) -> Option<i8> {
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

/// Parses a limit target string into infinity (`±∞`) or finite target with optional side (`a^+` / `a^-`).
///
/// Carefully preserves leading negative numbers like `-2` as two-sided (`-2`),
/// while recognizing trailing side indicators (`2^+`, `2^{+}`, `2+`, `-2-`, `3^-`, `0^{+}`, `0⁺`).
pub(super) fn parse_limit_target(target_str: &str) -> Result<LimitTarget, MathError> {
    if let Some(sign) = parse_infinity_target(target_str) {
        return Ok(LimitTarget::Infinity(sign));
    }
    let mut s = target_str.trim();
    if s.starts_with('{') && s.ends_with('}') && s.len() >= 2 {
        let inner = &s[1..s.len() - 1];
        if !inner.contains('{') && !inner.contains('}') {
            s = inner.trim();
        }
    }
    if s.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Target limit tidak boleh kosong.".into(),
        ));
    }

    let mut side = LimitSide::TwoSided;
    let mut base = s;
    for (suffix, cand_side) in [
        ("^{+}", LimitSide::Right),
        ("^{-}", LimitSide::Left),
        ("^+ ", LimitSide::Right),
        ("^- ", LimitSide::Left),
        ("^+", LimitSide::Right),
        ("^-", LimitSide::Left),
        ("⁺", LimitSide::Right),
        ("⁻", LimitSide::Left),
    ] {
        if let Some(prefix) = base.strip_suffix(suffix) {
            base = prefix.trim();
            side = cand_side;
            break;
        }
    }
    if side == LimitSide::TwoSided {
        if let Some(prefix) = base.strip_suffix('+') {
            let p = prefix.trim();
            if p.is_empty() {
                return Err(MathError::InvalidStepInput(
                    "Target limit sepihak tidak lengkap (angka sebelum '+' kosong).".into(),
                ));
            }
            if !p.ends_with(['+', '-', '*', '/', '^', '(']) {
                base = p;
                side = LimitSide::Right;
            }
        } else if let Some(prefix) = base.strip_suffix('-') {
            let p = prefix.trim();
            if p.is_empty() {
                return Err(MathError::InvalidStepInput(
                    "Target limit sepihak tidak lengkap (angka sebelum '-' kosong).".into(),
                ));
            }
            if !p.ends_with(['+', '-', '*', '/', '^', '(']) {
                base = p;
                side = LimitSide::Left;
            }
        }
    }
    // Strip wrapping braces around base (e.g. `{2}^{+}`).
    if base.starts_with('{') && base.ends_with('}') && base.len() >= 2 {
        base = base[1..base.len() - 1].trim();
    }
    if base.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Target limit sepihak tidak valid.".into(),
        ));
    }
    Ok(LimitTarget::Finite {
        expr_str: base.to_string(),
        side,
    })
}

/// Formats a limit target cleanly into KaTeX-strict LaTeX (`2^{+}`, `3^{-}`, `\infty`, `-2`).
pub(super) fn format_limit_target_latex(target_str: &str) -> String {
    match parse_limit_target(target_str) {
        Ok(LimitTarget::Infinity(sign)) => {
            if sign > 0 {
                r"\infty".to_string()
            } else {
                r"-\infty".to_string()
            }
        }
        Ok(LimitTarget::Finite { expr_str, side }) => {
            let base_tex = parse_expr(&expr_str).map_or(expr_str, |e| e.to_latex());
            match side {
                LimitSide::TwoSided => base_tex,
                LimitSide::Right => format!("{base_tex}^{{+}}"),
                LimitSide::Left => format!("{base_tex}^{{-}}"),
            }
        }
        Err(_) => parse_expr(target_str).map_or_else(|_| target_str.to_string(), |e| e.to_latex()),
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
        let fmt_pow_x = |k: usize| -> String {
            if k == 1 {
                var.to_string()
            } else {
                format!("{var}^{{{k}}}")
            }
        };
        if deg_p < deg_q {
            let zero = ExactValue::zero();
            let pow_q = fmt_pow_x(deg_q);
            let lead_q = ExactValue::Rational(q[deg_q].clone()).to_latex();
            let lim_subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Bagi pembilang dan penyebut dengan pangkat tertinggi penyebut ${pow_q}$"),
                    format!(r"\deg(P) = {deg_p} < \deg(Q) = {deg_q}"),
                    format!(r"\text{{pembagi }} {pow_q}"),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Saat ${var} \\to {inf_tex}$, semua suku berbentuk $\\frac{{c}}{{{var}^k}}$ menuju $0$ sehingga pembilang menuju $0$ dan penyebut menuju ${lead_q}$"),
                    format!(r"\frac{{0}}{{{lead_q}}}"),
                    "0".to_string(),
                ),
            ];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Derajat pembilang ({deg_p}) lebih kecil dari penyebut ({deg_q}); bagi keduanya dengan ${pow_q}$"
                    ),
                    format!(r"\deg(P) = {deg_p} < \deg(Q) = {deg_q}"),
                    "0",
                )
                .with_sub_steps(lim_subs),
            );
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
            let lead_p_tex = ExactValue::Rational(lead_p).to_latex();
            let lead_q_tex = ExactValue::Rational(lead_q).to_latex();
            let mut lim_subs = Vec::new();
            if deg_p >= 1 {
                let pow_n = fmt_pow_x(deg_p);
                let vanish_eq = format!(
                    r"\lim_{{{var} \to {inf_tex}}} \frac{{c}}{{{var}^k}} = 0 \quad (k \ge 1)"
                );
                lim_subs.push(LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Bagi pembilang dan penyebut dengan pangkat tertinggi ${pow_n}$"),
                    format!(r"\text{{koefisien }} {pow_n}: \quad P \to {lead_p_tex},\; Q \to {lead_q_tex}"),
                    format!(r"\text{{koefisien }} {pow_n}: \quad P \to {lead_p_tex},\; Q \to {lead_q_tex}"),
                ));
                lim_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Semua suku berpangkat lebih rendah menjadi pecahan dengan penyebut tak hingga sehingga menuju $0$",
                    vanish_eq.clone(),
                    vanish_eq,
                ));
                lim_subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Ambil perbandingan koefisien pangkat tertingginya",
                    format!(r"\frac{{{lead_p_tex}}}{{{lead_q_tex}}}"),
                    ratio.to_latex(),
                ));
            }
            let pow_desc = if deg_p >= 1 {
                format!("${}$", fmt_pow_x(deg_p))
            } else {
                "konstanta".to_string()
            };
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Derajat pembilang dan penyebut sama ({deg_p}); bagi dengan {pow_desc} hingga tersisa rasio koefisien pangkat tertinggi"
                    ),
                    format!(r"\frac{{{lead_p_tex}}}{{{lead_q_tex}}}"),
                    ratio.to_latex(),
                )
                .with_sub_steps(lim_subs),
            );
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

/// Checks whether approaching `a` from `side` falls outside the real domain of `sqrt(...)` or `ln(...)`/`log(...)`.
fn check_one_sided_real_domain(
    expr: &Expr,
    var: &str,
    a: f64,
    side: LimitSide,
    f64_env: &BTreeMap<String, f64>,
) -> Result<(), MathError> {
    let dir = match side {
        LimitSide::Right => 1.0,
        LimitSide::Left => -1.0,
        LimitSide::TwoSided => return Ok(()),
    };
    let side_word = if side == LimitSide::Right { "kanan" } else { "kiri" };
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. } => Ok(()),
        Expr::Unary { expr: inner, .. } => {
            check_one_sided_real_domain(inner, var, a, side, f64_env)
        }
        Expr::Binary { left, right, .. } => {
            check_one_sided_real_domain(left, var, a, side, f64_env)?;
            check_one_sided_real_domain(right, var, a, side, f64_env)
        }
        Expr::Call { name, args } => {
            for arg in args {
                check_one_sided_real_domain(arg, var, a, side, f64_env)?;
            }
            if args.len() == 1 && matches!(name.as_str(), "sqrt" | "ln" | "log") {
                let v1 = args[0].eval_f64(var, a + dir * 1e-4, f64_env);
                let v2 = args[0].eval_f64(var, a + dir * 1e-6, f64_env);
                if name == "sqrt" && v1.is_finite() && v2.is_finite() && v1 < -1e-12 && v2 < -1e-12
                {
                    return Err(MathError::InvalidStepInput(format!(
                        "Fungsi akar tidak terdefinisi di bilangan real saat mendekati dari sisi {side_word} (isi akar bernilai negatif)."
                    )));
                }
                if (name == "ln" || name == "log")
                    && v1.is_finite()
                    && v2.is_finite()
                    && v1 <= 0.0
                    && v2 <= 0.0
                {
                    return Err(MathError::InvalidStepInput(format!(
                        "Fungsi logaritma tidak terdefinisi di bilangan real saat mendekati dari sisi {side_word} (numerus tidak positif)."
                    )));
                }
            }
            Ok(())
        }
    }
}

/// Resolves `abs(g(x))` symbolically on one side (`a^+` or `a^-`) by probing the sign of `g` near `a`.
fn resolve_abs_one_sided(
    expr: &Expr,
    var: &str,
    a: f64,
    side: LimitSide,
    f64_env: &BTreeMap<String, f64>,
    notes: &mut Vec<(Expr, bool)>,
) -> Expr {
    let dir = if side == LimitSide::Right { 1.0 } else { -1.0 };
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. } => expr.clone(),
        Expr::Unary { op, expr: inner } => Expr::Unary {
            op: *op,
            expr: Box::new(resolve_abs_one_sided(inner, var, a, side, f64_env, notes)),
        },
        Expr::Binary { op, left, right } => Expr::Binary {
            op: *op,
            left: Box::new(resolve_abs_one_sided(left, var, a, side, f64_env, notes)),
            right: Box::new(resolve_abs_one_sided(right, var, a, side, f64_env, notes)),
        },
        Expr::Call { name, args } if name == "abs" && args.len() == 1 => {
            let inner = resolve_abs_one_sided(&args[0], var, a, side, f64_env, notes);
            let v1 = inner.eval_f64(var, a + dir * 1e-4, f64_env);
            let v2 = inner.eval_f64(var, a + dir * 1e-6, f64_env);
            if v1.is_finite() && v2.is_finite() {
                if v1 > 0.0 && v2 > 0.0 {
                    notes.push((inner.clone(), true));
                    return inner;
                }
                if v1 < 0.0 && v2 < 0.0 {
                    notes.push((inner.clone(), false));
                    return Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(inner),
                    };
                }
            }
            Expr::Call {
                name: name.clone(),
                args: vec![inner],
            }
        }
        Expr::Call { name, args } => Expr::Call {
            name: name.clone(),
            args: args
                .iter()
                .map(|arg| resolve_abs_one_sided(arg, var, a, side, f64_env, notes))
                .collect(),
        },
    }
}

/// Detects `c * ln(u)` or `c * log(u)` boundary divergence when `u(a) = 0` and `u(a ± eps) > 0`.
fn try_log_boundary_infinity(
    expr: &Expr,
    var: &str,
    a: f64,
    side: LimitSide,
    f64_env: &BTreeMap<String, f64>,
) -> Option<(i8, Expr)> {
    let dir = if side == LimitSide::Right { 1.0 } else { -1.0 };
    let (scale_sign, inner_call) = match expr {
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => (-1i8, inner.as_ref()),
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if !left.referenced_vars().contains(var) {
                let c = left.eval_f64(var, a, f64_env);
                if c.is_finite() && c.abs() > 1e-12 {
                    (if c > 0.0 { 1i8 } else { -1i8 }, right.as_ref())
                } else {
                    return None;
                }
            } else if !right.referenced_vars().contains(var) {
                let c = right.eval_f64(var, a, f64_env);
                if c.is_finite() && c.abs() > 1e-12 {
                    (if c > 0.0 { 1i8 } else { -1i8 }, left.as_ref())
                } else {
                    return None;
                }
            } else {
                return None;
            }
        }
        other => (1i8, other),
    };
    if let Expr::Call { name, args } = inner_call
        && (name == "ln" || name == "log")
        && args.len() == 1
    {
        let u = &args[0];
        let u0 = u.eval_f64(var, a, f64_env);
        let u1 = u.eval_f64(var, a + dir * 1e-4, f64_env);
        let u2 = u.eval_f64(var, a + dir * 1e-6, f64_env);
        if u0.is_finite()
            && u0.abs() < 1e-12
            && u1.is_finite()
            && u2.is_finite()
            && u1 > 0.0
            && u2 > 0.0
        {
            // ln(0^+) -> -∞, flipped if multiplied by negative constant.
            return Some((-scale_sign, u.clone()));
        }
    }
    None
}

/// Evaluates one-sided limit `\lim_{var -> a^+} body` or `\lim_{var -> a^-} body`.
fn eval_one_sided_limit_with_steps(
    ast: &Expr,
    var: &str,
    target_val: &ExactValue,
    side: LimitSide,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(LimitOutcome, Vec<LinearStep>), MathError> {
    let side_sup = if side == LimitSide::Right { "+" } else { "-" };
    let side_word = if side == LimitSide::Right { "kanan" } else { "kiri" };
    let dir = if side == LimitSide::Right { 1.0 } else { -1.0 };
    let t_tex = format!("{}^{{{side_sup}}}", target_val.to_latex());
    let lim_tex = format!(r"\lim_{{{var} \to {t_tex}}} {}", ast.to_latex());

    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let t = target_val.to_f64();
    let probe_eps = 1e-3;
    let probe_x = t + dir * probe_eps;
    let probe_x_str = format_clean_f64(probe_x);

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        format!(
            "Dekati ${var} = {}$ dari sisi {side_word} (${var} \\to {t_tex}$)",
            target_val.to_latex()
        ),
        lim_tex.clone(),
        lim_tex.clone(),
    )];

    // 1. Real-domain guard for sqrt / ln / log approaching from outside domain.
    check_one_sided_real_domain(ast, var, t, side, &f64_env)?;

    // 2. Resolve absolute value `|g(x)|` symbolically on the active side.
    let mut abs_notes: Vec<(Expr, bool)> = Vec::new();
    let mut work_ast = resolve_abs_one_sided(ast, var, t, side, &f64_env, &mut abs_notes);
    if !abs_notes.is_empty() {
        let mut simplified = simplify_expr(&work_ast);
        if let Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } = &simplified
            && let Some((cancelled, _)) = simplify_rational_poly_quotient(left, right, var)
        {
            simplified = simplify_expr(&cancelled);
        }
        let mut abs_subs = Vec::new();
        for (inner, is_pos) in abs_notes.iter().take(4) {
            let inner_tex = inner.to_latex();
            let v_probe = inner.eval_f64(var, probe_x, &f64_env);
            let sign_rel = if *is_pos { "> 0" } else { "< 0" };
            let repl_tex = if *is_pos {
                inner_tex.clone()
            } else {
                format!(r"-\left({inner_tex}\right)")
            };
            abs_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Uji titik dekat di sisi {side_word}: ${var} = {probe_x_str}$ memberi ${inner_tex} \\approx {} {sign_rel}$",
                    format_clean_f64(v_probe)
                ),
                format!(r"\left|{inner_tex}\right|"),
                repl_tex,
            ));
        }
        let next_lim = format!(r"\lim_{{{var} \to {t_tex}}} {}", simplified.to_latex());
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Hilangkan tanda nilai mutlak sesuai tanda di sisi {side_word}, lalu sederhanakan"
                ),
                lim_tex.clone(),
                next_lim,
            )
            .with_sub_steps(abs_subs),
        );
        work_ast = simplified;
    }

    // 3. Logarithmic domain boundary (`lim_{x -> 0^+} ln(x) = -∞`).
    if let Some((inf_sign, u_expr)) = try_log_boundary_infinity(&work_ast, var, t, side, &f64_env)
    {
        let outcome = if inf_sign > 0 {
            LimitOutcome::PosInfinity
        } else {
            LimitOutcome::NegInfinity
        };
        let u_probe = u_expr.eval_f64(var, probe_x, &f64_env);
        let log_probe = work_ast.eval_f64(var, probe_x, &f64_env);
        let sub_steps = vec![LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Saat ${var} = {probe_x_str}$ (sisi {side_word}), numerus ${} \\approx {} > 0$ mendekati $0^{{+}}$",
                u_expr.to_latex(),
                format_clean_f64(u_probe)
            ),
            format!(r"f({probe_x_str}) \approx {}", format_clean_f64(log_probe)),
            outcome.to_latex(),
        )];
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                format!(
                    "Numerus logaritma menuju $0^{{+}}$ dari sisi {side_word}, sehingga nilai fungsi menuju ${}$",
                    outcome.to_latex()
                ),
                lim_tex,
                outcome.to_latex(),
            )
            .with_sub_steps(sub_steps),
        );
        return Ok((outcome, steps));
    }

    // 4. Direct substitution with one-sided continuity check.
    let mut sub_env = env.clone();
    sub_env.insert(var.to_string(), target_val.clone());
    if let Ok(direct) = work_ast.eval(&sub_env) {
        let side_chk = work_ast.eval_f64(var, t + dir * 1e-6, &f64_env);
        let d_f64 = direct.to_f64();
        let continuous_on_side = side_chk.is_finite()
            && (side_chk - d_f64).abs() <= 1e-2 * (1.0 + d_f64.abs());
        if continuous_on_side {
            let probe_val = work_ast.eval_f64(var, probe_x, &f64_env);
            let subs = if probe_val.is_finite() {
                vec![LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Cek nilai dekat di sisi {side_word} pada ${var} = {probe_x_str}$"),
                    format!(r"f({probe_x_str}) \approx {}", format_clean_f64(probe_val)),
                    direct.to_latex(),
                )]
            } else {
                Vec::new()
            };
            steps.push(
                LinearStep::new(
                    LinearStepKind::Conclude,
                    format!(
                        "Fungsi kontinu dari sisi {side_word} di ${var} = {}$, jadi nilai limit diperoleh dari substitusi langsung",
                        target_val.to_latex()
                    ),
                    format!(r"\lim_{{{var} \to {t_tex}}} {}", work_ast.to_latex()),
                    direct.to_latex(),
                )
                .with_sub_steps(subs),
            );
            let is_exact = direct.is_exact();
            return Ok((LimitOutcome::Finite { val: direct, is_exact }, steps));
        }
    }

    // 5. Quotient cases: `0/0` (L'Hôpital) or vertical asymptote `c / 0` (`±∞`).
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &work_ast
    {
        let mut num = (**left).clone();
        let mut den = (**right).clone();

        // 5A. Indeterminate 0/0 -> L'Hôpital up to order 3.
        for order in 1..=3 {
            let num_v = num.eval(&sub_env);
            let den_v = den.eval(&sub_env);
            let is_zero_over_zero =
                matches!((&num_v, &den_v), (Ok(nv), Ok(dv)) if nv.is_zero() && dv.is_zero());
            if !is_zero_over_zero {
                break;
            }
            let prev_num = num.clone();
            let prev_den = den.clone();
            num = differentiate_expr(&prev_num, var)?;
            den = differentiate_expr(&prev_den, var)?;
            let next_lim = format!(
                r"\lim_{{{var} \to {t_tex}}} \frac{{{}}}{{{}}}",
                num.to_latex(),
                den.to_latex()
            );
            let sub_val_expr = Expr::Literal(target_val.clone());
            let raw_num_sub = substitute_unevaluated(&prev_num, var, &sub_val_expr).to_latex();
            let raw_den_sub = substitute_unevaluated(&prev_den, var, &sub_val_expr).to_latex();
            let lhopital_subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!(
                        "Substitusi ${var} = {}$ menghasilkan bentuk tak tentu $\\frac{{0}}{{0}}$",
                        target_val.to_latex()
                    ),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan pembilang dan penyebut terhadap ${var}$"),
                    format!(r"\frac{{{}}}{{{}}}", num.to_latex(), den.to_latex()),
                    format!(r"\frac{{{}}}{{{}}}", num.to_latex(), den.to_latex()),
                ),
            ];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Bentuk tak tentu $\\frac{{0}}{{0}}$, terapkan Aturan L'Hôpital ke-${order}$"),
                    format!(
                        r"\lim_{{{var} \to {t_tex}}} \frac{{{}}}{{{}}}",
                        prev_num.to_latex(),
                        prev_den.to_latex()
                    ),
                    next_lim.clone(),
                )
                .with_sub_steps(lhopital_subs),
            );
            if let (Ok(nv), Ok(dv)) = (num.eval(&sub_env), den.eval(&sub_env))
                && !dv.is_zero()
                && let Ok(q) = nv.checked_div(&dv)
            {
                let is_exact = q.is_exact();
                steps.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Substitusi ${var} = {}$ setelah Aturan L'Hôpital", target_val.to_latex()),
                    next_lim,
                    q.to_latex(),
                ));
                return Ok((LimitOutcome::Finite { val: q, is_exact }, steps));
            }
        }

        // 5B. Vertical asymptote `c / 0` (`c != 0`) -> exact sign analysis on `a^+` / `a^-`.
        let num_at_a = num.eval_f64(var, t, &f64_env);
        let den_at_a = den.eval_f64(var, t, &f64_env);
        if num_at_a.is_finite()
            && num_at_a.abs() > 1e-12
            && den_at_a.is_finite()
            && den_at_a.abs() < 1e-12
        {
            let d1 = den.eval_f64(var, t + dir * 1e-4, &f64_env);
            let d2 = den.eval_f64(var, t + dir * 1e-6, &f64_env);
            if d1.is_finite() && d2.is_finite() && d1 * d2 > 0.0 {
                let den_pos = d2 > 0.0;
                let num_pos = num_at_a > 0.0;
                let outcome = if num_pos == den_pos {
                    LimitOutcome::PosInfinity
                } else {
                    LimitOutcome::NegInfinity
                };
                let num_tex = num.eval(&sub_env).map_or_else(
                    |_| format_clean_f64(num_at_a),
                    |v| v.to_latex(),
                );
                let den_zero_tex = if den_pos { "0^{+}" } else { "0^{-}" };
                let den_probe = den.eval_f64(var, probe_x, &f64_env);
                let val_probe = work_ast.eval_f64(var, probe_x, &f64_env);
                let sign_subs = vec![
                    LinearStep::new(
                        LinearStepKind::Initial,
                        format!(
                            "Saat ${var} = {}$, pembilang bernilai ${num_tex}$ ({}) sedangkan penyebut menuju $0$",
                            target_val.to_latex(),
                            if num_pos { "positif" } else { "negatif" }
                        ),
                        format!(r"\frac{{{num_tex}}}{{{den_zero_tex}}}"),
                        outcome.to_latex(),
                    ),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Uji titik dekat di sisi {side_word}: ${var} = {probe_x_str}$ memberi penyebut ${} \\approx {}$ ({})",
                            den.to_latex(),
                            format_clean_f64(den_probe),
                            if den_pos { "positif" } else { "negatif" }
                        ),
                        format!(r"f({probe_x_str}) \approx {}", format_clean_f64(val_probe)),
                        outcome.to_latex(),
                    ),
                ];
                steps.push(
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        format!(
                            "Penyebut menuju ${den_zero_tex}$ sementara pembilang tetap ${num_tex}$, jadi fungsi divergen menuju ${}$",
                            outcome.to_latex()
                        ),
                        lim_tex,
                        outcome.to_latex(),
                    )
                    .with_sub_steps(sign_subs),
                );
                return Ok((outcome, steps));
            }
        }
    }

    // 6. One-sided numerical fallback (finite convergence or ±∞ divergence on active side).
    let v1 = work_ast.eval_f64(var, t + dir * 1e-5, &f64_env);
    let v2 = work_ast.eval_f64(var, t + dir * 1e-7, &f64_env);
    if v1.is_finite() && v2.is_finite() {
        if v2.abs() > 1e6 && v2.abs() > 10.0 * v1.abs() && v1 * v2 > 0.0 {
            let outcome = if v2 > 0.0 {
                LimitOutcome::PosInfinity
            } else {
                LimitOutcome::NegInfinity
            };
            let subs = vec![LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Nilai semakin membesar tanpa batas saat ${var} \\to {t_tex}$"),
                format!(r"f({probe_x_str}) \approx {}", format_clean_f64(work_ast.eval_f64(var, probe_x, &f64_env))),
                outcome.to_latex(),
            )];
            steps.push(
                LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Dari sisi {side_word}, nilai fungsi divergen menuju ${}$", outcome.to_latex()),
                    lim_tex,
                    outcome.to_latex(),
                )
                .with_sub_steps(subs),
            );
            return Ok((outcome, steps));
        }
        if (v2 - v1).abs() <= 1e-2 * (1.0 + v2.abs()) {
            let (val, is_exact) = if (v2 - v2.round()).abs() < 1e-7 && (v1 - v2.round()).abs() < 1e-4
            {
                (ExactValue::from_int(v2.round() as i64), true)
            } else {
                let clean = format_clean_f64(v2);
                (ExactValue::from_inexact_decimal_str(&clean)?, false)
            };
            let subs = vec![LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Uji nilai di sisi {side_word} pada ${var} = {probe_x_str}$"),
                format!(r"f({probe_x_str}) \approx {}", format_clean_f64(work_ast.eval_f64(var, probe_x, &f64_env))),
                val.to_latex(),
            )];
            steps.push(
                LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Limit dari sisi {side_word} mendekati nilai stabil"),
                    lim_tex,
                    val.to_latex(),
                )
                .with_sub_steps(subs),
            );
            return Ok((LimitOutcome::Finite { val, is_exact }, steps));
        }
    }

    Err(MathError::InvalidStepInput(format!(
        "Limit dari sisi {side_word} tidak terdefinisi di bilangan real atau berosilasi pada titik tersebut."
    )))
}

/// Evaluates `lim_{var -> target} body` via infinity rules, one-sided rules, direct substitution, L'Hôpital (up to order 3), or numeric check.
pub(super) fn eval_limit_with_steps(
    body_str: &str,
    var: &str,
    target_str: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(LimitOutcome, Vec<LinearStep>), MathError> {
    let ast = parse_expr(body_str)?;
    let parsed_target = parse_limit_target(target_str)?;
    let (target_expr_str, side) = match parsed_target {
        LimitTarget::Infinity(inf_sign) => {
            let (val, is_exact, steps) =
                eval_limit_at_infinity_with_steps(&ast, var, inf_sign, env)?;
            return Ok((LimitOutcome::Finite { val, is_exact }, steps));
        }
        LimitTarget::Finite { expr_str, side } => (expr_str, side),
    };
    let target_val = parse_expr(&target_expr_str)?.eval(env)?;
    if side != LimitSide::TwoSided {
        return eval_one_sided_limit_with_steps(&ast, var, &target_val, side, env);
    }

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
            let is_exact = direct.is_exact();
            return Ok((LimitOutcome::Finite { val: direct, is_exact }, steps));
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
                let is_exact = q.is_exact();
                return Ok((LimitOutcome::Finite { val: q, is_exact }, steps));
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
            return Ok((LimitOutcome::Finite { val, is_exact: false }, steps));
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
        let (outcome, steps) = eval_limit_with_steps(&body, &var, &target, env)?;
        let summary_latex = outcome.to_latex();
        let conclude_step = steps.len().saturating_sub(1);
        if let Some(res_f64) = outcome.to_f64_opt()
            && let Some(visual) = build_limit_approach_visual(
                &body,
                &var,
                &target,
                env,
                &summary_latex,
                res_f64,
                conclude_step,
            )
        {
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
