//! Exact step-by-step solvers for irrational (square root) equations and basic periodic
//! trigonometric equations (`sin`, `cos`, `tan` at special angles in Degree & Radian modes).

use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{AngleUnit, BinaryOp, Expr, UnaryOp, current_angle_unit};
use crate::steps::{LinearStep, LinearStepKind};

use super::EquationOutcome;
use super::domain::{
    DomainConstraint, collect_domain_constraints, filter_roots_with_equation_check,
};
use super::poly::{QuadPoly, expr_to_quad_poly, solve_quadratic_exact};

/// Attempts to solve an irrational (square root) or basic special-angle trigonometric equation.
pub(super) fn try_solve_radical_or_trig_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    if let Some(out) = try_solve_radical_equation(lhs, rhs, var, env)? {
        return Ok(Some(out));
    }
    if let Some(out) = try_solve_trig_equation(lhs, rhs, var, env)? {
        return Ok(Some(out));
    }
    Ok(None)
}

// =============================================================================
// SHARED HELPERS
// =============================================================================

fn eval_const_exact(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ExactValue> {
    if expr.referenced_vars().contains(var) {
        return None;
    }
    expr.eval(env).ok()
}

fn eval_const_rbig(expr: &Expr, var: &str, env: &BTreeMap<String, ExactValue>) -> Option<RBig> {
    match eval_const_exact(expr, var, env)? {
        ExactValue::Rational(r) => Some(r),
        _ => None,
    }
}

fn fmt_rbig_latex(r: &RBig) -> String {
    ExactValue::Rational(r.clone()).to_latex()
}

fn fmt_quad_poly_latex(p: &QuadPoly, var: &str) -> String {
    let mut terms: Vec<String> = Vec::new();
    let push_term = |terms: &mut Vec<String>, c: &RBig, suffix: &str| {
        if c.is_zero() {
            return;
        }
        let neg = *c < RBig::ZERO;
        let abs_c = if neg { -c.clone() } else { c.clone() };
        let body = if suffix.is_empty() {
            fmt_rbig_latex(&abs_c)
        } else if abs_c == RBig::ONE {
            suffix.to_string()
        } else {
            format!("{}{suffix}", fmt_rbig_latex(&abs_c))
        };
        if terms.is_empty() {
            if neg {
                terms.push(format!("-{body}"));
            } else {
                terms.push(body);
            }
        } else if neg {
            terms.push(format!("- {body}"));
        } else {
            terms.push(format!("+ {body}"));
        }
    };
    push_term(&mut terms, &p.c2, &format!("{var}^{{2}}"));
    push_term(&mut terms, &p.c1, var);
    push_term(&mut terms, &p.c0, "");
    if terms.is_empty() {
        "0".to_string()
    } else {
        terms.join(" ")
    }
}

fn format_roots_eq_latex(var: &str, roots: &[ExactValue]) -> String {
    if roots.is_empty() {
        r"\text{Tidak ada solusi real}".to_string()
    } else if roots.len() == 1 {
        format!("{var} = {}", roots[0].to_latex())
    } else {
        roots
            .iter()
            .enumerate()
            .map(|(i, r)| format!("{var}_{} = {}", i + 1, r.to_latex()))
            .collect::<Vec<_>>()
            .join(r",\ ")
    }
}

fn solve_quad_poly_zero(p: &QuadPoly, var: &str) -> Result<Option<Vec<ExactValue>>, MathError> {
    if p.c2.is_zero() {
        if p.c1.is_zero() {
            return Ok(if p.c0.is_zero() { None } else { Some(Vec::new()) });
        }
        let root = -&p.c0 / &p.c1;
        return Ok(Some(vec![ExactValue::Rational(root)]));
    }
    let out = solve_quadratic_exact(var, &p.c2, &p.c1, &p.c0)?;
    if let EquationOutcome::Quadratic { roots, .. } = out {
        Ok(Some(roots))
    } else {
        Ok(None)
    }
}

fn collect_all_constraints(lhs: &Expr, rhs: &Expr, var: &str) -> Vec<DomainConstraint> {
    let mut cs = collect_domain_constraints(lhs, var);
    for c in collect_domain_constraints(rhs, var) {
        if !cs.contains(&c) {
            cs.push(c);
        }
    }
    cs
}

// =============================================================================
// 1. IRRATIONAL (SQUARE ROOT) EQUATIONS
// =============================================================================

#[derive(Debug, Clone)]
struct SqrtLinearTerm {
    radicand_expr: Expr,
    radicand_poly: QuadPoly, // c2 == 0, c1 != 0
}

fn extract_sqrt_linear(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<SqrtLinearTerm> {
    let Expr::Call { name, args } = expr else {
        return None;
    };
    if name != "sqrt" || args.len() != 1 || !args[0].referenced_vars().contains(var) {
        return None;
    }
    let poly = expr_to_quad_poly(&args[0], var, env)?;
    if !poly.c2.is_zero() || poly.c1.is_zero() {
        return None;
    }
    Some(SqrtLinearTerm {
        radicand_expr: args[0].clone(),
        radicand_poly: poly,
    })
}

/// Checks if `expr` is `sqrt(u) +/- poly` (linear shift) so forms like `sqrt(2x + 3) - x = 0`
/// or `sqrt(x + 1) - 3 = 0` isolate cleanly to `sqrt(u) = poly`.
fn isolate_single_sqrt_vs_linear(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(SqrtLinearTerm, QuadPoly, Expr, bool)> {
    // Direct `sqrt(u) = p(x)` or `p(x) = sqrt(u)`
    if let (Some(sq), Some(rp)) = (
        extract_sqrt_linear(lhs, var, env),
        expr_to_quad_poly(rhs, var, env).filter(|p| p.c2.is_zero()),
    ) {
        return Some((sq, rp, rhs.clone(), false));
    }
    if let (Some(lp), Some(sq)) = (
        expr_to_quad_poly(lhs, var, env).filter(|p| p.c2.is_zero()),
        extract_sqrt_linear(rhs, var, env),
    ) {
        return Some((sq, lp, lhs.clone(), false));
    }

    // Shifted `sqrt(u) + q(x) = r(x)` or `sqrt(u) - q(x) = r(x)`
    let extract_shifted = |side: &Expr, other: &Expr| -> Option<(SqrtLinearTerm, QuadPoly, Expr, bool)> {
        let other_p = expr_to_quad_poly(other, var, env).filter(|p| p.c2.is_zero())?;
        let Expr::Binary { op, left, right } = side else {
            return None;
        };
        match op {
            BinaryOp::Add => {
                if let (Some(sq), Some(qp)) = (
                    extract_sqrt_linear(left, var, env),
                    expr_to_quad_poly(right, var, env).filter(|p| p.c2.is_zero()),
                ) {
                    let target = QuadPoly {
                        c0: &other_p.c0 - &qp.c0,
                        c1: &other_p.c1 - &qp.c1,
                        c2: RBig::ZERO,
                    };
                    let expr_rhs = Expr::Binary {
                        op: BinaryOp::Sub,
                        left: Box::new(other.clone()),
                        right: right.clone(),
                    };
                    return Some((sq, target, expr_rhs, true));
                }
                if let (Some(qp), Some(sq)) = (
                    expr_to_quad_poly(left, var, env).filter(|p| p.c2.is_zero()),
                    extract_sqrt_linear(right, var, env),
                ) {
                    let target = QuadPoly {
                        c0: &other_p.c0 - &qp.c0,
                        c1: &other_p.c1 - &qp.c1,
                        c2: RBig::ZERO,
                    };
                    let expr_rhs = Expr::Binary {
                        op: BinaryOp::Sub,
                        left: Box::new(other.clone()),
                        right: left.clone(),
                    };
                    return Some((sq, target, expr_rhs, true));
                }
                None
            }
            BinaryOp::Sub => {
                if let (Some(sq), Some(qp)) = (
                    extract_sqrt_linear(left, var, env),
                    expr_to_quad_poly(right, var, env).filter(|p| p.c2.is_zero()),
                ) {
                    let target = QuadPoly {
                        c0: &other_p.c0 + &qp.c0,
                        c1: &other_p.c1 + &qp.c1,
                        c2: RBig::ZERO,
                    };
                    let expr_rhs = Expr::Binary {
                        op: BinaryOp::Add,
                        left: Box::new(other.clone()),
                        right: right.clone(),
                    };
                    return Some((sq, target, expr_rhs, true));
                }
                None
            }
            _ => None,
        }
    };

    extract_shifted(lhs, rhs).or_else(|| extract_shifted(rhs, lhs))
}

/// Checks if equation is `sqrt(u) = sqrt(v)` or `sqrt(u) - sqrt(v) = 0`.
fn isolate_two_sqrts(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(SqrtLinearTerm, SqrtLinearTerm, bool)> {
    if let (Some(s1), Some(s2)) = (
        extract_sqrt_linear(lhs, var, env),
        extract_sqrt_linear(rhs, var, env),
    ) {
        return Some((s1, s2, false));
    }
    if let Some(r_zero) = eval_const_rbig(rhs, var, env)
        && r_zero.is_zero()
        && let Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } = lhs
        && let (Some(s1), Some(s2)) = (
            extract_sqrt_linear(left, var, env),
            extract_sqrt_linear(right, var, env),
        )
    {
        return Some((s1, s2, true));
    }
    None
}

/// Builds Show-Before-Eval plug-back verification sub-steps for each candidate root in a radical equation.
fn build_radical_plugback_sub_steps(
    candidates: &[ExactValue],
    lhs: &Expr,
    rhs: &Expr,
    constraints: &[DomainConstraint],
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<LinearStep> {
    let mut subs = Vec::new();
    for cand in candidates {
        if subs.len() >= 8 {
            break;
        }
        let c_tex = cand.to_latex();
        let mut domain_err: Option<String> = None;
        for cs in constraints {
            if let Err(reason) = cs.check_value(var, cand, env) {
                domain_err = Some(reason);
                break;
            }
        }
        if let Some(reason) = domain_err {
            subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Uji ${var} = {c_tex}$: {reason}"),
                format!("{var} = {c_tex}"),
                r"\text{Ditolak}".to_string(),
            ));
            continue;
        }
        let mut local = env.clone();
        local.insert(var.to_string(), cand.clone());
        match (lhs.eval(&local), rhs.eval(&local)) {
            (Ok(lv), Ok(rv)) => {
                let lt = lv.to_latex();
                let rt = rv.to_latex();
                let matches = if lv.is_exact() && rv.is_exact() {
                    lv == rv
                } else {
                    (lv.to_f64() - rv.to_f64()).abs() < 1e-9
                };
                if matches {
                    subs.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        format!(
                            "Substitusi balik ${var} = {c_tex}$: ruas kiri $= {lt}$ sama dengan ruas kanan $= {rt}$"
                        ),
                        format!(r"{var} = {c_tex} \Rightarrow {lt} = {rt}"),
                        r"\text{Diterima}".to_string(),
                    ));
                } else {
                    subs.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        format!(
                            "Substitusi balik ${var} = {c_tex}$: ruas kiri $= {lt}$ tidak sama dengan ruas kanan $= {rt}$ (akar semu)"
                        ),
                        format!(r"{var} = {c_tex} \Rightarrow {lt} \neq {rt}"),
                        r"\text{Ditolak}".to_string(),
                    ));
                }
            }
            _ => {
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Pada ${var} = {c_tex}$, akar bernilai tak real sehingga ditolak"),
                    format!("{var} = {c_tex}"),
                    r"\text{Ditolak}".to_string(),
                ));
            }
        }
    }
    subs
}

fn try_solve_radical_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    let constraints = collect_all_constraints(lhs, rhs, var);

    // 1) Two square roots: `sqrt(ax + b) = sqrt(cx + d)`
    if let Some((s1, s2, needed_iso)) = isolate_two_sqrts(lhs, rhs, var, env) {
        let diff = QuadPoly {
            c0: &s1.radicand_poly.c0 - &s2.radicand_poly.c0,
            c1: &s1.radicand_poly.c1 - &s2.radicand_poly.c1,
            c2: RBig::ZERO,
        };
        if let Some(candidates) = solve_quad_poly_zero(&diff, var)? {
            let check = filter_roots_with_equation_check(
                &candidates,
                lhs,
                rhs,
                &constraints,
                var,
                env,
            );
            let subs = build_radical_plugback_sub_steps(
                &candidates,
                lhs,
                rhs,
                &constraints,
                var,
                env,
            );
            let cond_joined = constraints
                .iter()
                .map(DomainConstraint::condition_latex)
                .collect::<Vec<_>>()
                .join(r",\ ");
            let mut steps = vec![LinearStep::new(
                LinearStepKind::Initial,
                format!("Catat syarat isi akar: ${cond_joined}$"),
                lhs.to_latex(),
                rhs.to_latex(),
            )];
            if needed_iso {
                steps.push(LinearStep::new(
                    LinearStepKind::MoveConstantTerm,
                    "Pindahkan salah satu bentuk akar ke ruas kanan",
                    format!(r"\sqrt{{{}}}", s1.radicand_expr.to_latex()),
                    format!(r"\sqrt{{{}}}", s2.radicand_expr.to_latex()),
                ));
            }
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kuadratkan kedua ruas untuk menghilangkan tanda akar",
                s1.radicand_expr.to_latex(),
                s2.radicand_expr.to_latex(),
            ));
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Cari kandidat akar lalu uji balik ke persamaan awal",
                    format_roots_eq_latex(var, &candidates),
                    format_roots_eq_latex(var, &check.valid),
                )
                .with_sub_steps(subs),
            );
            let final_tex = format_roots_eq_latex(var, &check.valid);
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                if check.valid.is_empty() {
                    "Kandidat akar membuat isi akar negatif, sehingga tidak ada solusi real"
                } else {
                    "Ambil akar yang lolos uji balik persamaan awal"
                },
                final_tex.clone(),
                final_tex,
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "radical".to_string(),
                roots: check.valid,
                symbolic_latex: None,
                steps,
            }));
        }
    }

    // 2) Single square root against constant or linear expression: `sqrt(ax + b) = px + q`
    if let Some((sq, rhs_poly, _rhs_raw, needed_iso)) =
        isolate_single_sqrt_vs_linear(lhs, rhs, var, env)
    {
        let sq_tex = format!(r"\sqrt{{{}}}", sq.radicand_expr.to_latex());
        let rhs_poly_tex = fmt_quad_poly_latex(&rhs_poly, var);
        let cond_tex = format!(r"{} \ge 0", sq.radicand_expr.to_latex());

        let mut steps = vec![LinearStep::new(
            LinearStepKind::Initial,
            format!("Catat syarat isi akar ${cond_tex}$ dan akar utama selalu tak negatif ($\\ge 0$)"),
            lhs.to_latex(),
            rhs.to_latex(),
        )];
        if needed_iso {
            steps.push(LinearStep::new(
                LinearStepKind::MoveConstantTerm,
                "Pisahkan bentuk akar di satu ruas sebelum mengkuadratkan",
                sq_tex.clone(),
                rhs_poly_tex.clone(),
            ));
        }

        // Fast-path: `sqrt(ax + b) = c` with constant `c < 0` -> NoSolution immediately!
        if rhs_poly.c1.is_zero() && rhs_poly.c0 < RBig::ZERO {
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!(
                    "Akar kuadrat utama ${sq_tex}$ selalu bernilai $\\ge 0$, jadi tidak mungkin sama dengan ${rhs_poly_tex}$"
                ),
                format!(r"{sq_tex} \ge 0"),
                r"\text{Tidak ada solusi real}".to_string(),
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "radical".to_string(),
                roots: Vec::new(),
                symbolic_latex: None,
                steps,
            }));
        }

        // Square both sides: `(px + q)^2 - (ax + b) = 0`
        let rhs_sq = QuadPoly {
            c0: &rhs_poly.c0 * &rhs_poly.c0,
            c1: RBig::from(2) * &rhs_poly.c1 * &rhs_poly.c0,
            c2: &rhs_poly.c1 * &rhs_poly.c1,
        };
        let diff = QuadPoly {
            c0: &rhs_sq.c0 - &sq.radicand_poly.c0,
            c1: &rhs_sq.c1 - &sq.radicand_poly.c1,
            c2: rhs_sq.c2.clone(),
        };

        if let Some(candidates) = solve_quad_poly_zero(&diff, var)? {
            let check = filter_roots_with_equation_check(
                &candidates,
                lhs,
                rhs,
                &constraints,
                var,
                env,
            );
            let subs = build_radical_plugback_sub_steps(
                &candidates,
                lhs,
                rhs,
                &constraints,
                var,
                env,
            );

            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kuadratkan kedua ruas untuk membuka tanda akar",
                sq.radicand_expr.to_latex(),
                fmt_quad_poly_latex(&rhs_sq, var),
            ));
            if !diff.c2.is_zero() {
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Pindahkan semua suku ke satu ruas membentuk persamaan kuadrat",
                    fmt_quad_poly_latex(&diff, var),
                    "0".to_string(),
                ));
            }
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Cari kandidat akar lalu uji balik ke persamaan asal untuk membuang akar semu",
                    format_roots_eq_latex(var, &candidates),
                    format_roots_eq_latex(var, &check.valid),
                )
                .with_sub_steps(subs),
            );
            let final_tex = format_roots_eq_latex(var, &check.valid);
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                if check.valid.is_empty() {
                    "Semua kandidat ditolak saat uji balik, sehingga tidak ada solusi real"
                } else if !check.rejected.is_empty() {
                    "Pertahankan akar sah dan buang akar semu hasil pengkuadratan"
                } else {
                    "Solusi lolos uji balik pada persamaan asal"
                },
                final_tex.clone(),
                final_tex,
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "radical".to_string(),
                roots: check.valid,
                symbolic_latex: None,
                steps,
            }));
        }
    }

    Ok(None)
}

// =============================================================================
// 2. BASIC TRIGONOMETRIC EQUATIONS (PERIODIC SOLUTIONS)
// =============================================================================

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TrigKind {
    Sin,
    Cos,
    Tan,
}

impl TrigKind {
    fn latex_name(self) -> &'static str {
        match self {
            Self::Sin => r"\sin",
            Self::Cos => r"\cos",
            Self::Tan => r"\tan",
        }
    }
}

#[derive(Debug, Clone)]
struct TrigCallTerm {
    kind: TrigKind,
    arg_expr: Expr,
    /// `a * var + b_deg_or_pi_mult`: `a` is non-zero rational; `b` is rational degrees (Deg mode)
    /// or rational multiple of `pi` (Rad mode).
    a: RBig,
    b: RBig,
}

/// Extracts `a * var + b` where `b` is a rational constant (for Deg mode) or a rational multiple
/// of `pi` (for Rad mode, including `0`).
fn extract_trig_inner_linear(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    unit: AngleUnit,
) -> Option<(RBig, RBig)> {
    match unit {
        AngleUnit::Deg => {
            let p = expr_to_quad_poly(expr, var, env)?;
            if !p.c2.is_zero() || p.c1.is_zero() {
                return None;
            }
            Some((p.c1, p.c0))
        }
        AngleUnit::Rad => {
            // In Rad mode, support `a * var` or `a * var +/- k * pi`.
            let extract_pi_const = |e: &Expr| -> Option<RBig> {
                if e.referenced_vars().contains(var) {
                    return None;
                }
                match e {
                    Expr::Literal(ExactValue::Rational(r)) if r.is_zero() => Some(RBig::ZERO),
                    Expr::Var(n) if n == "pi" && !env.contains_key("pi") => Some(RBig::ONE),
                    Expr::Unary { op, expr: inner } => {
                        let m = match inner.as_ref() {
                            Expr::Var(n) if n == "pi" && !env.contains_key("pi") => Some(RBig::ONE),
                            _ => None,
                        }?;
                        Some(if matches!(op, UnaryOp::Neg) { -m } else { m })
                    }
                    Expr::Binary { op: BinaryOp::Mul, left, right } => {
                        if matches!(left.as_ref(), Expr::Var(n) if n == "pi") {
                            return eval_const_rbig(right, var, env);
                        }
                        if matches!(right.as_ref(), Expr::Var(n) if n == "pi") {
                            return eval_const_rbig(left, var, env);
                        }
                        None
                    }
                    Expr::Binary { op: BinaryOp::Div, left, right } => {
                        let d = eval_const_rbig(right, var, env)?;
                        if d.is_zero() {
                            return None;
                        }
                        if matches!(left.as_ref(), Expr::Var(n) if n == "pi") {
                            return Some(RBig::ONE / d);
                        }
                        if let Expr::Binary { op: BinaryOp::Mul, left: ml, right: mr } = left.as_ref() {
                            if matches!(ml.as_ref(), Expr::Var(n) if n == "pi") {
                                return eval_const_rbig(mr, var, env).map(|k| k / d);
                            }
                            if matches!(mr.as_ref(), Expr::Var(n) if n == "pi") {
                                return eval_const_rbig(ml, var, env).map(|k| k / d);
                            }
                        }
                        None
                    }
                    _ => None,
                }
            };

            if let Some(p) = expr_to_quad_poly(expr, var, env)
                && p.c2.is_zero()
                && !p.c1.is_zero()
                && p.c0.is_zero()
            {
                return Some((p.c1, RBig::ZERO));
            }
            if let Expr::Binary { op, left, right } = expr
                && matches!(op, BinaryOp::Add | BinaryOp::Sub)
            {
                if let (Some(p), Some(pi_k)) = (
                    expr_to_quad_poly(left, var, env).filter(|p| p.c2.is_zero() && !p.c1.is_zero() && p.c0.is_zero()),
                    extract_pi_const(right),
                ) {
                    let b = if matches!(op, BinaryOp::Sub) { -pi_k } else { pi_k };
                    return Some((p.c1, b));
                }
                if matches!(op, BinaryOp::Add)
                    && let (Some(pi_k), Some(p)) = (
                        extract_pi_const(left),
                        expr_to_quad_poly(right, var, env).filter(|p| p.c2.is_zero() && !p.c1.is_zero() && p.c0.is_zero()),
                    )
                {
                    return Some((p.c1, pi_k));
                }
            }
            None
        }
    }
}

fn extract_trig_call(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    unit: AngleUnit,
) -> Option<TrigCallTerm> {
    let Expr::Call { name, args } = expr else {
        return None;
    };
    if args.len() != 1 || !args[0].referenced_vars().contains(var) {
        return None;
    }
    let kind = match name.as_str() {
        "sin" => TrigKind::Sin,
        "cos" => TrigKind::Cos,
        "tan" => TrigKind::Tan,
        _ => return None,
    };
    let (a, b) = extract_trig_inner_linear(&args[0], var, env, unit)?;
    Some(TrigCallTerm {
        kind,
        arg_expr: args[0].clone(),
        a,
        b,
    })
}

/// Extracts `k * trig(ax + b) + m` where `k` and `m` are exact `ExactValue`s (supports `sqrt(2)*cos(2x) - 1`).
fn extract_exact_linear_trig(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    unit: AngleUnit,
) -> Option<(ExactValue, TrigCallTerm, ExactValue)> {
    if let Some(t) = extract_trig_call(expr, var, env, unit) {
        return Some((ExactValue::one(), t, ExactValue::zero()));
    }
    match expr {
        Expr::Unary { op, expr: inner } => {
            let (k, t, m) = extract_exact_linear_trig(inner, var, env, unit)?;
            Some(match op {
                UnaryOp::Pos => (k, t, m),
                UnaryOp::Neg => (k.checked_neg(), t, m.checked_neg()),
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => {
                if let Some(c) = eval_const_exact(left, var, env) {
                    let (k, t, m) = extract_exact_linear_trig(right, var, env, unit)?;
                    return Some((k, t, m.checked_add(&c).ok()?));
                }
                if let Some(c) = eval_const_exact(right, var, env) {
                    let (k, t, m) = extract_exact_linear_trig(left, var, env, unit)?;
                    return Some((k, t, m.checked_add(&c).ok()?));
                }
                None
            }
            BinaryOp::Sub => {
                if let Some(c) = eval_const_exact(right, var, env) {
                    let (k, t, m) = extract_exact_linear_trig(left, var, env, unit)?;
                    return Some((k, t, m.checked_sub(&c).ok()?));
                }
                if let Some(c) = eval_const_exact(left, var, env) {
                    let (k, t, m) = extract_exact_linear_trig(right, var, env, unit)?;
                    return Some((k.checked_neg(), t, c.checked_sub(&m).ok()?));
                }
                None
            }
            BinaryOp::Mul => {
                if let Some(c) = eval_const_exact(left, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_exact_linear_trig(right, var, env, unit)?;
                    return Some((k.checked_mul(&c).ok()?, t, m.checked_mul(&c).ok()?));
                }
                if let Some(c) = eval_const_exact(right, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_exact_linear_trig(left, var, env, unit)?;
                    return Some((k.checked_mul(&c).ok()?, t, m.checked_mul(&c).ok()?));
                }
                None
            }
            BinaryOp::Div => {
                if let Some(c) = eval_const_exact(right, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_exact_linear_trig(left, var, env, unit)?;
                    return Some((k.checked_div(&c).ok()?, t, m.checked_div(&c).ok()?));
                }
                None
            }
            BinaryOp::Pow => None,
        },
        _ => None,
    }
}

/// Formats an exact rational multiple of `\pi` as clean KaTeX-strict LaTeX (e.g. `0`, `\pi`, `2\pi`, `\frac{\pi}{6}`, `\frac{5\pi}{6}`).
fn fmt_pi_multiple_latex(q: &RBig) -> String {
    if q.is_zero() {
        return "0".to_string();
    }
    let neg = *q < RBig::ZERO;
    let abs_q = if neg { -q.clone() } else { q.clone() };
    let num = abs_q.numerator();
    let den = abs_q.denominator();
    let sign = if neg { "-" } else { "" };
    if den.is_one() {
        if *num == dashu::integer::IBig::ONE {
            format!(r"{sign}\pi")
        } else {
            format!(r"{sign}{num}\pi")
        }
    } else if *num == dashu::integer::IBig::ONE {
        format!(r"{sign}\frac{{\pi}}{{{den}}}")
    } else {
        format!(r"{sign}\frac{{{num}\pi}}{{{den}}}")
    }
}

/// Maps exact special trig RHS `c` to `(principal_degrees, period_degrees, quadrant_note)`.
fn match_special_trig_rhs(
    kind: TrigKind,
    c: &ExactValue,
) -> Option<(Vec<i64>, i64, &'static str)> {
    let zero = ExactValue::zero();
    let one = ExactValue::one();
    let neg_one = ExactValue::from_int(-1);
    let half = ExactValue::from_ratio(1, 2).ok()?;
    let neg_half = half.checked_neg();
    let two = ExactValue::from_int(2);
    let three = ExactValue::from_int(3);
    let sqrt2_2 = ExactValue::from_int(2).checked_sqrt().ok()?.checked_div(&two).ok()?;
    let neg_sqrt2_2 = sqrt2_2.checked_neg();
    let sqrt3 = three.checked_sqrt().ok()?;
    let neg_sqrt3 = sqrt3.checked_neg();
    let sqrt3_2 = sqrt3.checked_div(&two).ok()?;
    let neg_sqrt3_2 = sqrt3_2.checked_neg();
    let sqrt3_3 = sqrt3.checked_div(&three).ok()?;
    let neg_sqrt3_3 = sqrt3_3.checked_neg();

    match kind {
        TrigKind::Sin => {
            if *c == zero {
                Some((vec![0], 180, "Nilai sinus nol terjadi pada kelipatan $180^\\circ$ ($\\pi$)"))
            } else if *c == half {
                Some((vec![30, 150], 360, "Sinus positif berada di Kuadran I ($30^\\circ$) dan Kuadran II ($150^\\circ$)"))
            } else if *c == neg_half {
                Some((vec![210, 330], 360, "Sinus negatif berada di Kuadran III ($210^\\circ$) dan Kuadran IV ($330^\\circ$)"))
            } else if *c == sqrt2_2 {
                Some((vec![45, 135], 360, "Sinus positif berada di Kuadran I ($45^\\circ$) dan Kuadran II ($135^\\circ$)"))
            } else if *c == neg_sqrt2_2 {
                Some((vec![225, 315], 360, "Sinus negatif berada di Kuadran III ($225^\\circ$) dan Kuadran IV ($315^\\circ$)"))
            } else if *c == sqrt3_2 {
                Some((vec![60, 120], 360, "Sinus positif berada di Kuadran I ($60^\\circ$) dan Kuadran II ($120^\\circ$)"))
            } else if *c == neg_sqrt3_2 {
                Some((vec![240, 300], 360, "Sinus negatif berada di Kuadran III ($240^\\circ$) dan Kuadran IV ($300^\\circ$)"))
            } else if *c == one {
                Some((vec![90], 360, "Sinus mencapai nilai maksimum $1$ di sudut $90^\\circ$ ($\\frac{\\pi}{2}$)"))
            } else if *c == neg_one {
                Some((vec![270], 360, "Sinus mencapai nilai minimum $-1$ di sudut $270^\\circ$ ($\\frac{3\\pi}{2}$)"))
            } else {
                None
            }
        }
        TrigKind::Cos => {
            if *c == zero {
                Some((vec![90], 180, "Nilai kosinus nol terjadi di $90^\\circ$ lalu berulang setiap $180^\\circ$"))
            } else if *c == half {
                Some((vec![60, 300], 360, "Kosinus positif berada di Kuadran I ($60^\\circ$) dan Kuadran IV ($300^\\circ$)"))
            } else if *c == neg_half {
                Some((vec![120, 240], 360, "Kosinus negatif berada di Kuadran II ($120^\\circ$) dan Kuadran III ($240^\\circ$)"))
            } else if *c == sqrt2_2 {
                Some((vec![45, 315], 360, "Kosinus positif berada di Kuadran I ($45^\\circ$) dan Kuadran IV ($315^\\circ$)"))
            } else if *c == neg_sqrt2_2 {
                Some((vec![135, 225], 360, "Kosinus negatif berada di Kuadran II ($135^\\circ$) dan Kuadran III ($225^\\circ$)"))
            } else if *c == sqrt3_2 {
                Some((vec![30, 330], 360, "Kosinus positif berada di Kuadran I ($30^\\circ$) dan Kuadran IV ($330^\\circ$)"))
            } else if *c == neg_sqrt3_2 {
                Some((vec![150, 210], 360, "Kosinus negatif berada di Kuadran II ($150^\\circ$) dan Kuadran III ($210^\\circ$)"))
            } else if *c == one {
                Some((vec![0], 360, "Kosinus mencapai nilai maksimum $1$ di sudut $0^\\circ$ ($0$)"))
            } else if *c == neg_one {
                Some((vec![180], 360, "Kosinus mencapai nilai minimum $-1$ di sudut $180^\\circ$ ($\\pi$)"))
            } else {
                None
            }
        }
        TrigKind::Tan => {
            if *c == zero {
                Some((vec![0], 180, "Tangen bernilai $0$ di sudut $0^\\circ$ dengan periode $180^\\circ$ ($\\pi$)"))
            } else if *c == sqrt3_3 {
                Some((vec![30], 180, "Tangen bernilai $\\frac{\\sqrt{3}}{3}$ di Kuadran I ($30^\\circ$) dengan periode $180^\\circ$"))
            } else if *c == neg_sqrt3_3 {
                Some((vec![150], 180, "Tangen negatif bernilai $-\\frac{\\sqrt{3}}{3}$ di Kuadran II ($150^\\circ$) dengan periode $180^\\circ$"))
            } else if *c == one {
                Some((vec![45], 180, "Tangen bernilai $1$ di Kuadran I ($45^\\circ$) dengan periode $180^\\circ$"))
            } else if *c == neg_one {
                Some((vec![135], 180, "Tangen bernilai $-1$ di Kuadran II ($135^\\circ$) dengan periode $180^\\circ$"))
            } else if *c == sqrt3 {
                Some((vec![60], 180, "Tangen bernilai $\\sqrt{3}$ di Kuadran I ($60^\\circ$) dengan periode $180^\\circ$"))
            } else if *c == neg_sqrt3 {
                Some((vec![120], 180, "Tangen bernilai $-\\sqrt{3}$ di Kuadran II ($120^\\circ$) dengan periode $180^\\circ$"))
            } else {
                None
            }
        }
    }
}

fn try_solve_trig_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    let unit = current_angle_unit();
    let isolated = if let (Some((k, t, m)), Some(n)) = (
        extract_exact_linear_trig(lhs, var, env, unit),
        eval_const_exact(rhs, var, env),
    ) {
        let num = n.checked_sub(&m).ok();
        let c = num.and_then(|v| v.checked_div(&k).ok());
        c.map(|val| (t, val, k != ExactValue::one() || !m.is_zero()))
    } else if let (Some(n), Some((k, t, m))) = (
        eval_const_exact(lhs, var, env),
        extract_exact_linear_trig(rhs, var, env, unit),
    ) {
        let num = n.checked_sub(&m).ok();
        let c = num.and_then(|v| v.checked_div(&k).ok());
        c.map(|val| (t, val, k != ExactValue::one() || !m.is_zero()))
    } else {
        None
    };

    let Some((term, c_val, needed_iso)) = isolated else {
        return Ok(None);
    };

    let fn_tex = term.kind.latex_name();
    let arg_tex = term.arg_expr.to_latex();
    let c_tex = c_val.to_latex();

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        "Tulis persamaan trigonometri awal",
        lhs.to_latex(),
        rhs.to_latex(),
    )];
    if needed_iso {
        steps.push(LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!("Pisahkan ${fn_tex}({arg_tex})$ di satu ruas"),
            format!(r"{fn_tex}\left({arg_tex}\right)"),
            c_tex.clone(),
        ));
    }

    // Range guard for sin & cos: `|c| > 1` -> exact NoSolution
    if matches!(term.kind, TrigKind::Sin | TrigKind::Cos) && c_val.to_f64().abs() > 1.0 + 1e-12 {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            format!(
                "Nilai ${fn_tex}$ selalu berada pada rentang $[-1, 1]$, sehingga tidak mungkin bernilai ${c_tex}$"
            ),
            format!(r"-1 \le {fn_tex}\left({arg_tex}\right) \le 1"),
            r"\text{Tidak ada solusi real}".to_string(),
        ));
        return Ok(Some(EquationOutcome::ExactRoots {
            variable: var.to_string(),
            family: "trig".to_string(),
            roots: Vec::new(),
            symbolic_latex: None,
            steps,
        }));
    }

    let Some((deg_angles, period_deg, quadrant_note)) = match_special_trig_rhs(term.kind, &c_val)
    else {
        return Ok(None);
    };

    let abs_a = if term.a < RBig::ZERO {
        -term.a.clone()
    } else {
        term.a.clone()
    };

    let (principal_roots, principal_latex, period_latex, raw_branch_tex, solve_subs) = match unit {
        AngleUnit::Deg => {
            let period_r = RBig::from(period_deg) / &abs_a;
            let period_tex = format!(r"{}^\circ", fmt_rbig_latex(&period_r));
            let orig_period_tex = format!(r"{period_deg}^\circ");
            let mut p_roots = Vec::new();
            let mut p_latex = Vec::new();
            let mut raw_branches = Vec::new();
            let mut subs = vec![LinearStep::new(
                LinearStepKind::Initial,
                quadrant_note,
                format!(r"{fn_tex}\left({arg_tex}\right) = {c_tex}"),
                deg_angles
                    .iter()
                    .map(|d| format!(r"{d}^\circ"))
                    .collect::<Vec<_>>()
                    .join(r",\ "),
            )];

            for &theta in &deg_angles {
                let raw_eq = format!(r"{arg_tex} = {theta}^\circ + k \cdot {orig_period_tex}");
                raw_branches.push(raw_eq.clone());
                let mut x0 = (RBig::from(theta) - &term.b) / &term.a;
                // Normalize principal root into `[0, period_r)` cleanly.
                while x0 < RBig::ZERO {
                    x0 += &period_r;
                }
                while x0 >= period_r {
                    x0 -= &period_r;
                }
                let x0_tex = format!(r"{}^\circ", fmt_rbig_latex(&x0));
                if term.a != RBig::ONE || !term.b.is_zero() {
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Selesaikan ${arg_tex} = {theta}^\\circ + k \\cdot {orig_period_tex}$ untuk ${var}$"),
                        raw_eq,
                        format!(r"{var} = {x0_tex} + k \cdot {period_tex}"),
                    ));
                }
                p_roots.push(ExactValue::Rational(x0));
                p_latex.push(x0_tex);
            }
            (p_roots, p_latex, period_tex, raw_branches.join(r" \;\text{atau}\; "), subs)
        }
        AngleUnit::Rad => {
            let period_pi = RBig::from(period_deg) / RBig::from(180);
            let scaled_period_pi = &period_pi / &abs_a;
            let period_tex = fmt_pi_multiple_latex(&scaled_period_pi);
            let orig_period_tex = fmt_pi_multiple_latex(&period_pi);
            let mut p_roots = Vec::new();
            let mut p_latex = Vec::new();
            let mut raw_branches = Vec::new();
            let mut subs = vec![LinearStep::new(
                LinearStepKind::Initial,
                quadrant_note,
                format!(r"{fn_tex}\left({arg_tex}\right) = {c_tex}"),
                deg_angles
                    .iter()
                    .map(|&d| fmt_pi_multiple_latex(&(RBig::from(d) / RBig::from(180))))
                    .collect::<Vec<_>>()
                    .join(r",\ "),
            )];

            for &theta_deg in &deg_angles {
                let theta_pi = RBig::from(theta_deg) / RBig::from(180);
                let theta_tex = fmt_pi_multiple_latex(&theta_pi);
                let raw_eq = format!(r"{arg_tex} = {theta_tex} + k \cdot {orig_period_tex}");
                raw_branches.push(raw_eq.clone());
                let mut x0_pi = (&theta_pi - &term.b) / &term.a;
                while x0_pi < RBig::ZERO {
                    x0_pi += &scaled_period_pi;
                }
                while x0_pi >= scaled_period_pi {
                    x0_pi -= &scaled_period_pi;
                }
                let x0_tex = fmt_pi_multiple_latex(&x0_pi);
                if term.a != RBig::ONE || !term.b.is_zero() {
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Selesaikan ${arg_tex} = {theta_tex} + k \\cdot {orig_period_tex}$ untuk ${var}$"),
                        raw_eq,
                        format!(r"{var} = {x0_tex} + k \cdot {period_tex}"),
                    ));
                }
                let rad_val = if x0_pi.is_zero() {
                    ExactValue::zero()
                } else {
                    ExactValue::from_f64_decimal(
                        ExactValue::Rational(x0_pi).to_f64() * std::f64::consts::PI,
                    )?
                };
                p_roots.push(rad_val);
                p_latex.push(x0_tex);
            }
            (p_roots, p_latex, period_tex, raw_branches.join(r" \;\text{atau}\; "), subs)
        }
    };

    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Tentukan sudut acuan dari nilai istimewa lalu susun bentuk umum periodiknya",
            raw_branch_tex,
            format!(r"{},\; k \in \mathbb{{Z}}", principal_latex
                .iter()
                .map(|rt| format!(r"{var} = {rt} + k \cdot {period_latex}"))
                .collect::<Vec<_>>()
                .join(r" \;\text{atau}\; ")),
        )
        .with_sub_steps(solve_subs),
    );

    let outcome = EquationOutcome::Periodic {
        variable: var.to_string(),
        principal_roots,
        principal_latex,
        period_latex,
        angle_unit: unit,
        steps: Vec::new(),
    };
    let final_tex = outcome.to_latex();
    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Himpunan solusi umum untuk seluruh bilangan bulat $k$",
        final_tex.clone(),
        final_tex,
    ));

    if let EquationOutcome::Periodic {
        variable,
        principal_roots,
        principal_latex,
        period_latex,
        angle_unit,
        ..
    } = outcome
    {
        Ok(Some(EquationOutcome::Periodic {
            variable,
            principal_roots,
            principal_latex,
            period_latex,
            angle_unit,
            steps,
        }))
    } else {
        unreachable!()
    }
}
