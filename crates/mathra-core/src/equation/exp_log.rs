//! Exact step-by-step solvers for exponential and logarithmic equations (SMA curriculum),
//! including base equalization, quadratic substitution `u = a^x > 0`, and domain-constraint
//! extraneous-root filtering with Show-Before-Eval `sub_steps`.

use std::collections::BTreeMap;

use dashu::base::UnsignedAbs;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, UnaryOp, integer_base_and_exp, try_eval_exact_log_base,
};
use crate::steps::{LinearStep, LinearStepKind};

use super::EquationOutcome;
use super::domain::{
    DomainConstraint, collect_domain_constraints, filter_roots_by_domain,
};
use super::poly::{QuadPoly, expr_to_quad_poly, solve_quadratic_exact};

/// Attempts to solve an exponential or logarithmic equation in one unknown `var` exactly.
pub(super) fn try_solve_exp_or_log_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    if let Some(out) = try_solve_log_equation(lhs, rhs, var, env)? {
        return Ok(Some(out));
    }
    if let Some(out) = try_solve_exp_equation(lhs, rhs, var, env)? {
        return Ok(Some(out));
    }
    Ok(None)
}

// =============================================================================
// SHARED HELPERS
// =============================================================================

fn eval_const_rbig(expr: &Expr, var: &str, env: &BTreeMap<String, ExactValue>) -> Option<RBig> {
    if expr.referenced_vars().contains(var) {
        return None;
    }
    match expr.eval(env).ok()? {
        ExactValue::Rational(r) => Some(r),
        _ => None,
    }
}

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

/// Solves `p(var) = 0` where `p` has degree 1 or 2, returning exact roots sorted ascending.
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

/// Builds Show-Before-Eval domain verification sub-steps for each candidate root.
fn build_domain_check_sub_steps(
    candidates: &[ExactValue],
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
        let mut failed_reason: Option<(String, String)> = None;
        let mut check_parts: Vec<String> = Vec::new();

        for cs in constraints {
            let mut local = env.clone();
            local.insert(var.to_string(), cand.clone());
            let expr = match cs {
                DomainConstraint::NumerusPositive { expr }
                | DomainConstraint::LogBaseValid { expr }
                | DomainConstraint::DenominatorNonZero { expr }
                | DomainConstraint::RadicandNonNegative { expr } => expr,
            };
            let val_tex = expr
                .eval(&local)
                .map(|v| v.to_latex())
                .unwrap_or_else(|_| r"\text{tak terdefinisi}".to_string());
            match cs.check_value(var, cand, env) {
                Ok(()) => {
                    let op_tex = match cs {
                        DomainConstraint::NumerusPositive { .. } => "> 0",
                        DomainConstraint::LogBaseValid { .. } => r"> 0,\; \neq 1",
                        DomainConstraint::DenominatorNonZero { .. } => r"\neq 0",
                        DomainConstraint::RadicandNonNegative { .. } => r"\ge 0",
                    };
                    check_parts.push(format!("{} = {val_tex} {op_tex}", expr.to_latex()));
                }
                Err(reason) => {
                    let cond_tex = format!("{} = {val_tex}", expr.to_latex());
                    failed_reason = Some((reason, cond_tex));
                    break;
                }
            }
        }

        if let Some((reason, cond_tex)) = failed_reason {
            subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Uji ${var} = {c_tex}$: {reason}"),
                format!(r"{var} = {c_tex} \Rightarrow {cond_tex}"),
                r"\text{Ditolak}".to_string(),
            ));
        } else {
            let checks_joined = if check_parts.is_empty() {
                r"\text{syarat terpenuhi}".to_string()
            } else {
                check_parts.join(r",\ ")
            };
            subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Uji ${var} = {c_tex}$: semua syarat domain terpenuhi"),
                format!(r"{var} = {c_tex} \Rightarrow {checks_joined}"),
                r"\text{Diterima}".to_string(),
            ));
        }
    }
    subs
}

/// Checks if `expr` is an affine form `k * target + m` for some exact non-zero rational `k` and `m`,
/// where `predicate` extracts the target sub-expression.
fn extract_linear_target<T>(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    pred: &impl Fn(&Expr) -> Option<T>,
) -> Option<(RBig, T, RBig)> {
    if let Some(t) = pred(expr) {
        return Some((RBig::ONE, t, RBig::ZERO));
    }
    match expr {
        Expr::Unary { op, expr: inner } => {
            let (k, t, m) = extract_linear_target(inner, var, env, pred)?;
            Some(match op {
                UnaryOp::Pos => (k, t, m),
                UnaryOp::Neg => (-k, t, -m),
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => {
                if let Some(c) = eval_const_rbig(left, var, env) {
                    let (k, t, m) = extract_linear_target(right, var, env, pred)?;
                    return Some((k, t, m + c));
                }
                if let Some(c) = eval_const_rbig(right, var, env) {
                    let (k, t, m) = extract_linear_target(left, var, env, pred)?;
                    return Some((k, t, m + c));
                }
                None
            }
            BinaryOp::Sub => {
                if let Some(c) = eval_const_rbig(right, var, env) {
                    let (k, t, m) = extract_linear_target(left, var, env, pred)?;
                    return Some((k, t, m - c));
                }
                if let Some(c) = eval_const_rbig(left, var, env) {
                    let (k, t, m) = extract_linear_target(right, var, env, pred)?;
                    return Some((-k, t, c - m));
                }
                None
            }
            BinaryOp::Mul => {
                if let Some(c) = eval_const_rbig(left, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_linear_target(right, var, env, pred)?;
                    return Some((k * &c, t, m * c));
                }
                if let Some(c) = eval_const_rbig(right, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_linear_target(left, var, env, pred)?;
                    return Some((k * &c, t, m * c));
                }
                None
            }
            BinaryOp::Div => {
                if let Some(c) = eval_const_rbig(right, var, env)
                    && !c.is_zero()
                {
                    let (k, t, m) = extract_linear_target(left, var, env, pred)?;
                    return Some((k / &c, t, m / c));
                }
                None
            }
            BinaryOp::Pow => None,
        },
        _ => None,
    }
}

/// Isolates `target = rhs_val` from an equation `lhs = rhs` where one side is `k * target + m`
/// and the other side is a constant `n`.
fn isolate_target_eq_const<T>(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    pred: &impl Fn(&Expr) -> Option<T>,
) -> Option<(T, RBig, bool)> {
    if let (Some((k, t, m)), Some(n)) = (
        extract_linear_target(lhs, var, env, pred),
        eval_const_rbig(rhs, var, env),
    ) && !k.is_zero()
    {
        let needed_iso = k != RBig::ONE || !m.is_zero();
        return Some((t, (n - m) / k, needed_iso));
    }
    if let (Some(n), Some((k, t, m))) = (
        eval_const_rbig(lhs, var, env),
        extract_linear_target(rhs, var, env, pred),
    ) && !k.is_zero()
    {
        let needed_iso = k != RBig::ONE || !m.is_zero();
        return Some((t, (n - m) / k, needed_iso));
    }
    None
}

// =============================================================================
// 1. EXPONENTIAL EQUATIONS
// =============================================================================

#[derive(Debug, Clone)]
enum ExpBase {
    Rational(RBig),
    Euler,
}

impl ExpBase {
    fn to_latex(&self) -> String {
        match self {
            Self::Rational(r) => fmt_rbig_latex(r),
            Self::Euler => "e".to_string(),
        }
    }

    fn to_f64(&self) -> f64 {
        match self {
            Self::Rational(r) => ExactValue::Rational(r.clone()).to_f64(),
            Self::Euler => std::f64::consts::E,
        }
    }

    fn exact_log(&self, val: &RBig) -> Option<RBig> {
        if *val <= RBig::ZERO {
            return None;
        }
        if *val == RBig::ONE {
            return Some(RBig::ZERO);
        }
        match self {
            Self::Euler => None,
            Self::Rational(a) => {
                match try_eval_exact_log_base(
                    &ExactValue::Rational(a.clone()),
                    &ExactValue::Rational(val.clone()),
                ) {
                    Some(ExactValue::Rational(r)) => Some(r),
                    _ => None,
                }
            }
        }
    }

    fn log_call_latex(&self, arg_tex: &str) -> String {
        match self {
            Self::Euler => format!(r"\ln\left({arg_tex}\right)"),
            Self::Rational(r) if *r == RBig::from(10) => {
                format!(r"\log\left({arg_tex}\right)")
            }
            Self::Rational(r) => format!(r"\log_{{{}}}\left({arg_tex}\right)", fmt_rbig_latex(r)),
        }
    }
}

/// Extracts `(base, exponent_poly)` from `a^{f(x)}` or `exp(f(x))`.
fn extract_exp_power(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(ExpBase, QuadPoly, Expr)> {
    match expr {
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } if !left.referenced_vars().contains(var) && right.referenced_vars().contains(var) => {
            let exp_poly = expr_to_quad_poly(right, var, env)?;
            if exp_poly.c1.is_zero() && exp_poly.c2.is_zero() {
                return None;
            }
            if matches!(left.as_ref(), Expr::Var(v) if v == "e" && !env.contains_key("e")) {
                return Some((ExpBase::Euler, exp_poly, (**right).clone()));
            }
            let base_r = eval_const_rbig(left, var, env)?;
            if base_r <= RBig::ZERO || base_r == RBig::ONE {
                return None;
            }
            Some((ExpBase::Rational(base_r), exp_poly, (**right).clone()))
        }
        Expr::Call { name, args }
            if name == "exp" && args.len() == 1 && args[0].referenced_vars().contains(var) =>
        {
            let exp_poly = expr_to_quad_poly(&args[0], var, env)?;
            if exp_poly.c1.is_zero() && exp_poly.c2.is_zero() {
                return None;
            }
            Some((ExpBase::Euler, exp_poly, args[0].clone()))
        }
        _ => None,
    }
}

/// Finds a common rational base `r > 0, r != 1` and exact rational exponents `(pa, pb)`
/// such that `a = r^pa` and `b = r^pb`.
fn find_common_rational_base(a: &RBig, b: &RBig) -> Option<(RBig, RBig, RBig)> {
    if *a <= RBig::ZERO || *a == RBig::ONE || *b <= RBig::ZERO || *b == RBig::ONE {
        return None;
    }
    if a == b {
        return Some((a.clone(), RBig::ONE, RBig::ONE));
    }
    // Check if `b` is already a rational power of `a`.
    if let Some(ExactValue::Rational(k)) = try_eval_exact_log_base(
        &ExactValue::Rational(a.clone()),
        &ExactValue::Rational(b.clone()),
    ) {
        // Prefer the minimal integer base when `a` itself is a power (e.g. 4 = 2^2, 8 = 2^3 -> base 2).
        let a_flipped = *a < RBig::ONE;
        let a_gt1 = if a_flipped {
            RBig::ONE / a.clone()
        } else {
            a.clone()
        };
        if let (Ok(an), Ok(ad)) = (
            u128::try_from(a_gt1.numerator().unsigned_abs()),
            u128::try_from(a_gt1.denominator().clone()),
        ) && an >= 2
        {
            let (ran, kan) = integer_base_and_exp(an);
            if ad == 1 && kan > 1 {
                let r_base = RBig::from(ran);
                let pa = if a_flipped {
                    -RBig::from(kan)
                } else {
                    RBig::from(kan)
                };
                let pb = &pa * &k;
                return Some((r_base, pa, pb));
            }
            if ad >= 2 {
                let (rad, kad) = integer_base_and_exp(ad);
                if kan == kad && kan > 1 {
                    let r_base = RBig::from(ran) / RBig::from(rad);
                    let pa = if a_flipped {
                        -RBig::from(kan)
                    } else {
                        RBig::from(kan)
                    };
                    let pb = &pa * &k;
                    return Some((r_base, pa, pb));
                }
            }
        }
        return Some((a.clone(), RBig::ONE, k));
    }
    None
}

fn try_solve_exp_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    // 1) Two powers on opposite sides: `a^{f(x)} = b^{g(x)}` (e.g. `4^{x+1} = 8^{x-1}`)
    if let (Some((base_a, poly_f, expr_f)), Some((base_b, poly_g, expr_g))) = (
        extract_exp_power(lhs, var, env),
        extract_exp_power(rhs, var, env),
    ) {
        let common = match (&base_a, &base_b) {
            (ExpBase::Euler, ExpBase::Euler) => {
                Some(("e".to_string(), RBig::ONE, RBig::ONE, false))
            }
            (ExpBase::Rational(ra), ExpBase::Rational(rb)) => {
                find_common_rational_base(ra, rb).map(|(r_base, pa, pb)| {
                    let changed = ra != rb;
                    (fmt_rbig_latex(&r_base), pa, pb, changed)
                })
            }
            _ => None,
        };
        if let Some((base_tex, pa, pb, changed_base)) = common {
            let scaled_f = QuadPoly {
                c0: &poly_f.c0 * &pa,
                c1: &poly_f.c1 * &pa,
                c2: &poly_f.c2 * &pa,
            };
            let scaled_g = QuadPoly {
                c0: &poly_g.c0 * &pb,
                c1: &poly_g.c1 * &pb,
                c2: &poly_g.c2 * &pb,
            };
            let diff = QuadPoly {
                c0: &scaled_f.c0 - &scaled_g.c0,
                c1: &scaled_f.c1 - &scaled_g.c1,
                c2: &scaled_f.c2 - &scaled_g.c2,
            };
            if let Some(roots) = solve_quad_poly_zero(&diff, var)? {
                let mut steps = vec![LinearStep::new(
                    LinearStepKind::Initial,
                    "Tulis persamaan eksponen awal",
                    lhs.to_latex(),
                    rhs.to_latex(),
                )];
                if changed_base {
                    let pa_tex = fmt_rbig_latex(&pa);
                    let pb_tex = fmt_rbig_latex(&pb);
                    let sub_eqs = vec![
                        LinearStep::new(
                            LinearStepKind::Initial,
                            format!(
                                "Ubah basis kiri ${}$ menjadi ${base_tex}^{{{pa_tex}}}$",
                                base_a.to_latex()
                            ),
                            format!("{} = {base_tex}^{{{pa_tex}}}", base_a.to_latex()),
                            format!("{base_tex}^{{{pa_tex}}}"),
                        ),
                        LinearStep::new(
                            LinearStepKind::Initial,
                            format!(
                                "Ubah basis kanan ${}$ menjadi ${base_tex}^{{{pb_tex}}}$",
                                base_b.to_latex()
                            ),
                            format!("{} = {base_tex}^{{{pb_tex}}}", base_b.to_latex()),
                            format!("{base_tex}^{{{pb_tex}}}"),
                        ),
                    ];
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!("Samakan kedua basis menjadi ${base_tex}$"),
                            format!("{base_tex}^{{{}}}", fmt_quad_poly_latex(&scaled_f, var)),
                            format!("{base_tex}^{{{}}}", fmt_quad_poly_latex(&scaled_g, var)),
                        )
                        .with_sub_steps(sub_eqs),
                    );
                }
                let lhs_exp_tex = if changed_base {
                    fmt_quad_poly_latex(&scaled_f, var)
                } else {
                    expr_f.to_latex()
                };
                let rhs_exp_tex = if changed_base {
                    fmt_quad_poly_latex(&scaled_g, var)
                } else {
                    expr_g.to_latex()
                };
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Basis sudah sama, samakan kedua pangkatnya",
                    lhs_exp_tex,
                    rhs_exp_tex,
                ));
                let summary = format_roots_eq_latex(var, &roots);
                steps.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    if roots.is_empty() {
                        "Persamaan pangkat tidak memiliki akar real"
                    } else {
                        "Selesaikan persamaan pangkat untuk memperoleh nilai akhir"
                    },
                    summary.clone(),
                    summary,
                ));
                return Ok(Some(EquationOutcome::ExactRoots {
                    variable: var.to_string(),
                    family: "exp".to_string(),
                    roots,
                    symbolic_latex: None,
                    steps,
                }));
            }
        }
    }

    // 2) Single exponential isolated against a constant: `k * a^{f(x)} + m = n` -> `a^{f(x)} = c`
    if let Some(((base, exp_poly, exp_expr), c_val, needed_iso)) =
        isolate_target_eq_const(lhs, rhs, var, env, &|e| extract_exp_power(e, var, env))
    {
        let base_tex = base.to_latex();
        let exp_tex = exp_expr.to_latex();
        let c_tex = fmt_rbig_latex(&c_val);
        let mut steps = vec![LinearStep::new(
            LinearStepKind::Initial,
            "Tulis persamaan eksponen awal",
            lhs.to_latex(),
            rhs.to_latex(),
        )];
        if needed_iso {
            steps.push(LinearStep::new(
                LinearStepKind::MoveConstantTerm,
                "Pisahkan suku berpangkat di satu ruas",
                format!("{base_tex}^{{{exp_tex}}}"),
                c_tex.clone(),
            ));
        }
        // `a^u > 0` for all real `u`
        if c_val <= RBig::ZERO {
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!(
                    "Hasil pangkat ${base_tex}^{{{exp_tex}}}$ selalu positif ($> 0$), jadi tidak mungkin bernilai ${c_tex}$"
                ),
                format!("{base_tex}^{{{exp_tex}}} > 0"),
                r"\text{Tidak ada solusi real}".to_string(),
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "exp".to_string(),
                roots: Vec::new(),
                symbolic_latex: None,
                steps,
            }));
        }

        if let Some(m_exact) = base.exact_log(&c_val) {
            let m_tex = fmt_rbig_latex(&m_exact);
            let sub = vec![LinearStep::new(
                LinearStepKind::Initial,
                format!("Tulis ${c_tex}$ sebagai pangkat dari ${base_tex}$"),
                format!("{c_tex} = {base_tex}^{{{m_tex}}}"),
                format!("{base_tex}^{{{m_tex}}}"),
            )];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Samakan basis kedua ruas menjadi ${base_tex}$"),
                    format!("{base_tex}^{{{exp_tex}}}"),
                    format!("{base_tex}^{{{m_tex}}}"),
                )
                .with_sub_steps(sub),
            );
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Basis sudah sama, samakan pangkatnya",
                exp_tex,
                m_tex,
            ));
            let diff = QuadPoly {
                c0: &exp_poly.c0 - &m_exact,
                c1: exp_poly.c1.clone(),
                c2: exp_poly.c2.clone(),
            };
            if let Some(roots) = solve_quad_poly_zero(&diff, var)? {
                let summary = format_roots_eq_latex(var, &roots);
                steps.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    if roots.is_empty() {
                        "Persamaan pangkat tidak memiliki akar real"
                    } else {
                        "Selesaikan persamaan pangkat untuk mendapatkan hasil akhir"
                    },
                    summary.clone(),
                    summary,
                ));
                return Ok(Some(EquationOutcome::ExactRoots {
                    variable: var.to_string(),
                    family: "exp".to_string(),
                    roots,
                    symbolic_latex: None,
                    steps,
                }));
            }
        } else if exp_poly.c2.is_zero() && !exp_poly.c1.is_zero() {
            // Exact logarithmic form for `a^{p*x + q} = c` when `c > 0` is not a rational power of `a`.
            let log_tex = base.log_call_latex(&c_tex);
            let log_f64 = ExactValue::Rational(c_val.clone()).to_f64().ln() / base.to_f64().ln();
            let p_f64 = ExactValue::Rational(exp_poly.c1.clone()).to_f64();
            let q_f64 = ExactValue::Rational(exp_poly.c0.clone()).to_f64();
            let x_f64 = (log_f64 - q_f64) / p_f64;
            let root_dec = ExactValue::from_f64_decimal(x_f64)?;

            let rhs_sym = if exp_poly.c1 == RBig::ONE && exp_poly.c0.is_zero() {
                log_tex.clone()
            } else {
                let num_tex = if exp_poly.c0.is_zero() {
                    log_tex.clone()
                } else if exp_poly.c0 > RBig::ZERO {
                    format!("{log_tex} - {}", fmt_rbig_latex(&exp_poly.c0))
                } else {
                    format!("{log_tex} + {}", fmt_rbig_latex(&(-exp_poly.c0.clone())))
                };
                if exp_poly.c1 == RBig::ONE {
                    num_tex
                } else {
                    format!(r"\frac{{{num_tex}}}{{{}}}", fmt_rbig_latex(&exp_poly.c1))
                }
            };
            let sym_eq = format!("{var} = {rhs_sym}");
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Ambil logaritma pada kedua ruas karena basis tidak bulat sama",
                exp_tex,
                log_tex,
            ));
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                "Nyatakan variabel dalam bentuk logaritma eksak",
                sym_eq.clone(),
                format!(r"{rhs_sym} \approx {}", root_dec.to_latex()),
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "exp".to_string(),
                roots: vec![root_dec],
                symbolic_latex: Some(sym_eq),
                steps,
            }));
        }
    }

    // 3) Quadratic substitution in `u = a^x`: `p * a^{2x} + q * a^x + r = 0`
    if let Some(out) = try_solve_exp_quadratic_substitution(lhs, rhs, var, env)? {
        return Ok(Some(out));
    }

    Ok(None)
}

/// Decomposes an expression into `c2 * base^{2*var} + c1 * base^{var} + c0` for a single rational `base > 0, base != 1`.
fn collect_exp_quad_terms(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    sign: &RBig,
    base_slot: &mut Option<RBig>,
    c2: &mut RBig,
    c1: &mut RBig,
    c0: &mut RBig,
) -> bool {
    if let Some(c) = eval_const_rbig(expr, var, env) {
        *c0 += sign * c;
        return true;
    }
    match expr {
        Expr::Unary { op, expr: inner } => {
            let next_sign = match op {
                UnaryOp::Pos => sign.clone(),
                UnaryOp::Neg => -sign.clone(),
            };
            collect_exp_quad_terms(inner, var, env, &next_sign, base_slot, c2, c1, c0)
        }
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            collect_exp_quad_terms(left, var, env, sign, base_slot, c2, c1, c0)
                && collect_exp_quad_terms(right, var, env, sign, base_slot, c2, c1, c0)
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            let neg_sign = -sign.clone();
            collect_exp_quad_terms(left, var, env, sign, base_slot, c2, c1, c0)
                && collect_exp_quad_terms(right, var, env, &neg_sign, base_slot, c2, c1, c0)
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let Some(k) = eval_const_rbig(left, var, env) {
                let scaled = sign * k;
                return collect_exp_quad_terms(right, var, env, &scaled, base_slot, c2, c1, c0);
            }
            if let Some(k) = eval_const_rbig(right, var, env) {
                let scaled = sign * k;
                return collect_exp_quad_terms(left, var, env, &scaled, base_slot, c2, c1, c0);
            }
            false
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            let Some((ExpBase::Rational(b_raw), exp_poly, _)) = extract_exp_power(expr, var, env)
            else {
                // Also support `(a^x)^2`
                if let Some((ExpBase::Rational(b_inner), inner_poly, _)) =
                    extract_exp_power(left, var, env)
                    && let Some(outer_exp) = eval_const_rbig(right, var, env)
                    && outer_exp == RBig::from(2)
                    && inner_poly.c2.is_zero()
                    && inner_poly.c1 == RBig::ONE
                    && inner_poly.c0.is_zero()
                {
                    if let Some(existing) = base_slot.as_ref() {
                        if *existing != b_inner {
                            return false;
                        }
                    } else {
                        *base_slot = Some(b_inner);
                    }
                    *c2 += sign.clone();
                    return true;
                }
                return false;
            };
            if !exp_poly.c2.is_zero() {
                return false;
            }
            // Shift `b^{k*x + shift} = b^{shift} * b^{k*x}` when `shift` is integer.
            let shift_factor = if exp_poly.c0.is_zero() {
                RBig::ONE
            } else if let Ok(s_int) = i32::try_from(exp_poly.c0.clone()) {
                if s_int.abs() > 16 {
                    return false;
                }
                if s_int >= 0 {
                    b_raw.pow(s_int as usize)
                } else {
                    RBig::ONE / b_raw.pow(s_int.unsigned_abs() as usize)
                }
            } else {
                return false;
            };
            let coeff = sign * shift_factor;

            // Normalize base against `base_slot` (handles `4^x` alongside `2^x` as `(2^2)^x = 2^{2x}`).
            if let Some(existing) = base_slot.clone() {
                if b_raw == existing {
                    if exp_poly.c1 == RBig::ONE {
                        *c1 += coeff;
                        return true;
                    }
                    if exp_poly.c1 == RBig::from(2) {
                        *c2 += coeff;
                        return true;
                    }
                    return false;
                }
                if b_raw == &existing * &existing && exp_poly.c1 == RBig::ONE {
                    *c2 += coeff;
                    return true;
                }
                if existing == &b_raw * &b_raw && exp_poly.c1 == RBig::ONE && c2.is_zero() {
                    // Promote `existing = b_raw^2` from `c1` into `c2` and set base to `b_raw`!
                    *c2 = c1.clone();
                    *c1 = coeff;
                    *base_slot = Some(b_raw);
                    return true;
                }
                false
            } else if exp_poly.c1 == RBig::ONE {
                *base_slot = Some(b_raw);
                *c1 += coeff;
                true
            } else if exp_poly.c1 == RBig::from(2) {
                *base_slot = Some(b_raw);
                *c2 += coeff;
                true
            } else {
                false
            }
        }
        _ => false,
    }
}

fn try_solve_exp_quadratic_substitution(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    let mut base_slot: Option<RBig> = None;
    let mut c2 = RBig::ZERO;
    let mut c1 = RBig::ZERO;
    let mut c0 = RBig::ZERO;

    let neg_one = -RBig::ONE;
    if !collect_exp_quad_terms(lhs, var, env, &RBig::ONE, &mut base_slot, &mut c2, &mut c1, &mut c0)
        || !collect_exp_quad_terms(rhs, var, env, &neg_one, &mut base_slot, &mut c2, &mut c1, &mut c0)
    {
        return Ok(None);
    }
    let Some(base_r) = base_slot else {
        return Ok(None);
    };
    if c2.is_zero() || c1.is_zero() {
        return Ok(None);
    }

    let u_poly = QuadPoly {
        c0: c0.clone(),
        c1: c1.clone(),
        c2: c2.clone(),
    };
    let Some(u_roots) = solve_quad_poly_zero(&u_poly, "u")? else {
        return Ok(None);
    };

    let base = ExpBase::Rational(base_r.clone());
    let base_tex = base.to_latex();
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Tulis persamaan eksponen bentuk kuadrat",
            lhs.to_latex(),
            rhs.to_latex(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Misalkan $u = {base_tex}^{{{var}}}$ (syarat $u > 0$) sehingga persamaan menjadi kuadrat dalam $u$"),
            fmt_quad_poly_latex(&u_poly, "u"),
            "0".to_string(),
        ),
    ];

    let mut filter_subs = Vec::new();
    let mut valid_u: Vec<ExactValue> = Vec::new();
    for u in &u_roots {
        let u_tex = u.to_latex();
        if u.is_zero() || u.is_negative() {
            filter_subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Akar $u = {u_tex}$ tidak memenuhi syarat ${base_tex}^{{{var}}} > 0$, jadi ditolak"),
                format!("u = {u_tex} \\le 0"),
                r"\text{Ditolak}".to_string(),
            ));
        } else {
            filter_subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Akar $u = {u_tex}$ memenuhi syarat $u > 0$, lanjutkan mencari ${var}$"),
                format!("u = {u_tex} > 0"),
                r"\text{Diterima}".to_string(),
            ));
            valid_u.push(u.clone());
        }
    }

    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Selesaikan persamaan kuadrat dalam $u$, lalu saring syarat $u > 0$",
            format_roots_eq_latex("u", &u_roots),
            if valid_u.is_empty() {
                r"\text{Tidak ada } u > 0".to_string()
            } else {
                format_roots_eq_latex("u", &valid_u)
            },
        )
        .with_sub_steps(filter_subs),
    );

    let mut final_roots: Vec<ExactValue> = Vec::new();
    let mut sym_parts: Vec<String> = Vec::new();
    let mut all_exact_rational = true;
    let mut back_subs = Vec::new();

    for u in &valid_u {
        let u_tex = u.to_latex();
        if let ExactValue::Rational(ur) = u
            && let Some(x_exact) = base.exact_log(ur)
        {
            let x_val = ExactValue::Rational(x_exact);
            let x_tex = x_val.to_latex();
            let eq = format!(r"{base_tex}^{{{var}}} = {base_tex}^{{{x_tex}}} \implies {var} = {x_tex}");
            back_subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Substitusi balik ${base_tex}^{{{var}}} = {u_tex}$"),
                eq.clone(),
                eq,
            ));
            sym_parts.push(x_tex);
            final_roots.push(x_val);
        } else {
            all_exact_rational = false;
            let x_f64 = u.to_f64().ln() / base.to_f64().ln();
            let x_dec = ExactValue::from_f64_decimal(x_f64)?;
            let log_tex = base.log_call_latex(&u_tex);
            let eq = format!(r"{base_tex}^{{{var}}} = {u_tex} \implies {var} = {log_tex}");
            back_subs.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Substitusi balik ${base_tex}^{{{var}}} = {u_tex}$ memakai logaritma"),
                eq.clone(),
                eq,
            ));
            sym_parts.push(log_tex);
            final_roots.push(x_dec);
        }
    }

    let symbolic_latex = if !final_roots.is_empty() && !all_exact_rational {
        let joined = if sym_parts.len() == 1 {
            format!("{var} = {}", sym_parts[0])
        } else {
            sym_parts
                .iter()
                .enumerate()
                .map(|(i, s)| format!("{var}_{} = {s}", i + 1))
                .collect::<Vec<_>>()
                .join(r",\ ")
        };
        Some(joined)
    } else {
        None
    };

    let final_tex = symbolic_latex
        .clone()
        .unwrap_or_else(|| format_roots_eq_latex(var, &final_roots));

    steps.push(
        LinearStep::new(
            LinearStepKind::Conclude,
            if final_roots.is_empty() {
                "Tidak ada nilai $u > 0$ yang memenuhi, sehingga persamaan tidak punya solusi real"
            } else {
                "Kembalikan ke bentuk eksponen asal untuk memperoleh semua solusi sah"
            },
            final_tex.clone(),
            final_tex,
        )
        .with_sub_steps(back_subs),
    );

    Ok(Some(EquationOutcome::ExactRoots {
        variable: var.to_string(),
        family: "exp".to_string(),
        roots: final_roots,
        symbolic_latex,
        steps,
    }))
}

// =============================================================================
// 2. LOGARITHMIC EQUATIONS
// =============================================================================

#[derive(Debug, Clone, PartialEq, Eq)]
enum LogBase {
    Rational(RBig),
    Euler,
}

impl LogBase {
    fn to_latex(&self) -> String {
        match self {
            Self::Rational(r) => fmt_rbig_latex(r),
            Self::Euler => "e".to_string(),
        }
    }

    fn call_latex(&self, arg_tex: &str) -> String {
        match self {
            Self::Euler => format!(r"\ln\left({arg_tex}\right)"),
            Self::Rational(r) if *r == RBig::from(10) => format!(r"\log\left({arg_tex}\right)"),
            Self::Rational(r) => format!(r"\log_{{{}}}\left({arg_tex}\right)", fmt_rbig_latex(r)),
        }
    }

    /// Computes exact `base^c` as `RBig` when `c` is an integer (or `c = 0` for base `e`).
    fn pow_exact(&self, c: &RBig) -> Option<RBig> {
        if c.is_zero() {
            return Some(RBig::ONE);
        }
        match self {
            Self::Euler => None,
            Self::Rational(a) => {
                let exp_i = i32::try_from(c.clone()).ok()?;
                if exp_i.abs() > 20 {
                    return None;
                }
                if exp_i >= 0 {
                    Some(a.pow(exp_i as usize))
                } else {
                    Some(RBig::ONE / a.pow(exp_i.unsigned_abs() as usize))
                }
            }
        }
    }
}

#[derive(Debug, Clone)]
struct LogCallTerm {
    base: LogBase,
    arg_expr: Expr,
    arg_poly: QuadPoly,
}

fn extract_log_call(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<LogCallTerm> {
    let Expr::Call { name, args } = expr else {
        return None;
    };
    let (base, arg_expr) = match (name.as_str(), args.as_slice()) {
        ("ln", [u]) => (LogBase::Euler, u.clone()),
        ("log" | "log10", [u]) => (LogBase::Rational(RBig::from(10)), u.clone()),
        ("log_base", [b, u]) => {
            let br = eval_const_rbig(b, var, env)?;
            if br <= RBig::ZERO || br == RBig::ONE {
                return None;
            }
            (LogBase::Rational(br), u.clone())
        }
        _ => return None,
    };
    if !arg_expr.referenced_vars().contains(var) {
        return None;
    }
    let arg_poly = expr_to_quad_poly(&arg_expr, var, env)?;
    Some(LogCallTerm {
        base,
        arg_expr,
        arg_poly,
    })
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

fn multiply_linear_polys(a: &QuadPoly, b: &QuadPoly) -> Option<QuadPoly> {
    if !a.c2.is_zero() || !b.c2.is_zero() {
        return None;
    }
    Some(QuadPoly {
        c0: &a.c0 * &b.c0,
        c1: &a.c0 * &b.c1 + &a.c1 * &b.c0,
        c2: &a.c1 * &b.c1,
    })
}

fn try_solve_log_equation(
    lhs: &Expr,
    rhs: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<EquationOutcome>, MathError> {
    let constraints = collect_all_constraints(lhs, rhs, var);

    // 1) Equal-base logarithms: `log_a(f(x)) = log_a(g(x))`
    if let (Some(l_term), Some(r_term)) = (
        extract_log_call(lhs, var, env),
        extract_log_call(rhs, var, env),
    ) && l_term.base == r_term.base
    {
        let diff = QuadPoly {
            c0: &l_term.arg_poly.c0 - &r_term.arg_poly.c0,
            c1: &l_term.arg_poly.c1 - &r_term.arg_poly.c1,
            c2: &l_term.arg_poly.c2 - &r_term.arg_poly.c2,
        };
        if let Some(candidates) = solve_quad_poly_zero(&diff, var)? {
            let check = filter_roots_by_domain(&candidates, &constraints, var, env);
            let check_subs = build_domain_check_sub_steps(&candidates, &constraints, var, env);
            let cond_joined = constraints
                .iter()
                .map(DomainConstraint::condition_latex)
                .collect::<Vec<_>>()
                .join(r",\ ");

            let mut steps = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Tulis persamaan logaritma dengan syarat domain ${cond_joined}$"),
                    lhs.to_latex(),
                    rhs.to_latex(),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Basis logaritma sudah sama, samakan kedua numerusnya",
                    l_term.arg_expr.to_latex(),
                    r_term.arg_expr.to_latex(),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Selesaikan persamaan aljabar untuk mendapat kandidat akar, lalu uji terhadap syarat domain",
                    format_roots_eq_latex(var, &candidates),
                    format_roots_eq_latex(var, &check.valid),
                )
                .with_sub_steps(check_subs),
            ];
            let final_tex = format_roots_eq_latex(var, &check.valid);
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                if check.valid.is_empty() {
                    "Semua kandidat akar melanggar syarat numerus positif, sehingga tidak ada solusi real"
                } else if !check.rejected.is_empty() {
                    "Ambil hanya akar yang memenuhi syarat domain (akar palsu dibuang)"
                } else {
                    "Solusi memenuhi seluruh syarat domain"
                },
                final_tex.clone(),
                final_tex,
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "log".to_string(),
                roots: check.valid,
                symbolic_latex: None,
                steps,
            }));
        }
    }

    // 2) Single logarithm isolated against constant: `k * log_a(f(x)) + m = n` -> `log_a(f(x)) = c`
    if let Some((term, c_val, needed_iso)) =
        isolate_target_eq_const(lhs, rhs, var, env, &|e| extract_log_call(e, var, env))
        && let Some(rhs_pow) = term.base.pow_exact(&c_val)
    {
        let diff = QuadPoly {
            c0: &term.arg_poly.c0 - &rhs_pow,
            c1: term.arg_poly.c1.clone(),
            c2: term.arg_poly.c2.clone(),
        };
        if let Some(candidates) = solve_quad_poly_zero(&diff, var)? {
            let check = filter_roots_by_domain(&candidates, &constraints, var, env);
            let check_subs = build_domain_check_sub_steps(&candidates, &constraints, var, env);
            let c_tex = fmt_rbig_latex(&c_val);
            let pow_tex = fmt_rbig_latex(&rhs_pow);
            let cond_joined = constraints
                .iter()
                .map(DomainConstraint::condition_latex)
                .collect::<Vec<_>>()
                .join(r",\ ");

            let mut steps = vec![LinearStep::new(
                LinearStepKind::Initial,
                format!("Tulis persamaan logaritma dengan syarat domain ${cond_joined}$"),
                lhs.to_latex(),
                rhs.to_latex(),
            )];
            if needed_iso {
                steps.push(LinearStep::new(
                    LinearStepKind::MoveConstantTerm,
                    "Pisahkan bentuk logaritma di satu ruas",
                    term.base.call_latex(&term.arg_expr.to_latex()),
                    c_tex.clone(),
                ));
            }
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Ubah ke bentuk eksponen memakai definisi $\\log_a(u) = c \\iff u = a^c$ (${}^{{{c_tex}}} = {pow_tex}$)",
                    term.base.to_latex()
                ),
                term.arg_expr.to_latex(),
                pow_tex,
            ));
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Cari kandidat akar lalu periksa syarat numerus $> 0$",
                    format_roots_eq_latex(var, &candidates),
                    format_roots_eq_latex(var, &check.valid),
                )
                .with_sub_steps(check_subs),
            );
            let final_tex = format_roots_eq_latex(var, &check.valid);
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                if check.valid.is_empty() {
                    "Kandidat akar melanggar syarat numerus positif, sehingga tidak ada solusi real"
                } else if !check.rejected.is_empty() {
                    "Ambil hanya akar yang lolos uji domain"
                } else {
                    "Nilai akhir memenuhi syarat domain logaritma"
                },
                final_tex.clone(),
                final_tex,
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "log".to_string(),
                roots: check.valid,
                symbolic_latex: None,
                steps,
            }));
        }
    }

    // 3) Sum or difference of two same-base logarithms: `log_a(f) +/- log_a(g) = c` or `= log_a(h)`
    let extract_log_pair = |expr: &Expr| -> Option<(BinaryOp, LogCallTerm, LogCallTerm)> {
        let Expr::Binary { op, left, right } = expr else {
            return None;
        };
        if !matches!(op, BinaryOp::Add | BinaryOp::Sub) {
            return None;
        }
        let t1 = extract_log_call(left, var, env)?;
        let t2 = extract_log_call(right, var, env)?;
        if t1.base != t2.base {
            return None;
        }
        Some((*op, t1, t2))
    };

    let pair_and_rhs = if let Some((op, t1, t2)) = extract_log_pair(lhs) {
        Some((op, t1, t2, rhs))
    } else if let Some((op, t1, t2)) = extract_log_pair(rhs) {
        Some((op, t1, t2, lhs))
    } else {
        None
    };

    if let Some((op, t1, t2, other_side)) = pair_and_rhs {
        let rhs_const = eval_const_rbig(other_side, var, env);
        let rhs_log = extract_log_call(other_side, var, env).filter(|t| t.base == t1.base);

        let solved_poly_and_desc: Option<(QuadPoly, String, String, String)> =
            (|| -> Option<(QuadPoly, String, String, String)> {
                if let Some(c_val) = rhs_const {
                    let pow_val = t1.base.pow_exact(&c_val)?;
                    let pow_tex = fmt_rbig_latex(&pow_val);
                    let c_tex = fmt_rbig_latex(&c_val);
                    match op {
                        BinaryOp::Add => {
                            let prod = multiply_linear_polys(&t1.arg_poly, &t2.arg_poly)?;
                            let combined_tex = t1.base.call_latex(&format!(
                                r"\left({}\right)\left({}\right)",
                                t1.arg_expr.to_latex(),
                                t2.arg_expr.to_latex()
                            ));
                            let diff = QuadPoly {
                                c0: &prod.c0 - &pow_val,
                                c1: prod.c1.clone(),
                                c2: prod.c2.clone(),
                            };
                            Some((
                                diff,
                                format!(
                                    "Gabungkan penjumlahan logaritma basis sama dengan $\\log_a(u) + \\log_a(v) = \\log_a(uv)$, lalu ubah ${}^{{{c_tex}}} = {pow_tex}$",
                                    t1.base.to_latex()
                                ),
                                combined_tex,
                                format!("{} = {pow_tex}", fmt_quad_poly_latex(&prod, var)),
                            ))
                        }
                        BinaryOp::Sub => {
                            // `f(x) / g(x) = a^c` => `f(x) - a^c * g(x) = 0`
                            let combined_tex = t1.base.call_latex(&format!(
                                r"\frac{{{}}}{{{}}}",
                                t1.arg_expr.to_latex(),
                                t2.arg_expr.to_latex()
                            ));
                            let diff = QuadPoly {
                                c0: &t1.arg_poly.c0 - &(&pow_val * &t2.arg_poly.c0),
                                c1: &t1.arg_poly.c1 - &(&pow_val * &t2.arg_poly.c1),
                                c2: &t1.arg_poly.c2 - &(&pow_val * &t2.arg_poly.c2),
                            };
                            Some((
                                diff,
                                format!(
                                    "Gabungkan selisih logaritma basis sama dengan $\\log_a(u) - \\log_a(v) = \\log_a(u/v)$, lalu ubah ${}^{{{c_tex}}} = {pow_tex}$",
                                    t1.base.to_latex()
                                ),
                                combined_tex,
                                format!(
                                    "{} = {pow_tex}\\left({}\\right)",
                                    t1.arg_expr.to_latex(),
                                    t2.arg_expr.to_latex()
                                ),
                            ))
                        }
                        _ => None,
                    }
                } else if let Some(t3) = rhs_log {
                    match op {
                        BinaryOp::Add => {
                            let prod = multiply_linear_polys(&t1.arg_poly, &t2.arg_poly)?;
                            let combined_tex = t1.base.call_latex(&format!(
                                r"\left({}\right)\left({}\right)",
                                t1.arg_expr.to_latex(),
                                t2.arg_expr.to_latex()
                            ));
                            let diff = QuadPoly {
                                c0: &prod.c0 - &t3.arg_poly.c0,
                                c1: &prod.c1 - &t3.arg_poly.c1,
                                c2: &prod.c2 - &t3.arg_poly.c2,
                            };
                            Some((
                                diff,
                                "Gabungkan ruas logaritma dengan sifat penjumlahan, lalu samakan numerusnya".to_string(),
                                combined_tex,
                                format!("{} = {}", fmt_quad_poly_latex(&prod, var), t3.arg_expr.to_latex()),
                            ))
                        }
                        BinaryOp::Sub => {
                            let prod = multiply_linear_polys(&t2.arg_poly, &t3.arg_poly)?;
                            let combined_tex = t1.base.call_latex(&format!(
                                r"\frac{{{}}}{{{}}}",
                                t1.arg_expr.to_latex(),
                                t2.arg_expr.to_latex()
                            ));
                            let diff = QuadPoly {
                                c0: &t1.arg_poly.c0 - &prod.c0,
                                c1: &t1.arg_poly.c1 - &prod.c1,
                                c2: &t1.arg_poly.c2 - &prod.c2,
                            };
                            Some((
                                diff,
                                "Gabungkan selisih logaritma lalu samakan numerusnya".to_string(),
                                combined_tex,
                                format!("{} = {}", t1.arg_expr.to_latex(), fmt_quad_poly_latex(&prod, var)),
                            ))
                        }
                        _ => None,
                    }
                } else {
                    None
                }
            })();

        if let Some((diff, combine_desc, combined_tex, eq_tex)) = solved_poly_and_desc
            && let Some(candidates) = solve_quad_poly_zero(&diff, var)?
        {
            let check = filter_roots_by_domain(&candidates, &constraints, var, env);
            let check_subs = build_domain_check_sub_steps(&candidates, &constraints, var, env);
            let cond_joined = constraints
                .iter()
                .map(DomainConstraint::condition_latex)
                .collect::<Vec<_>>()
                .join(r",\ ");

            let mut steps = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Catat syarat domain numerus awal: ${cond_joined}$"),
                    lhs.to_latex(),
                    rhs.to_latex(),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    combine_desc,
                    combined_tex,
                    eq_tex,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Selesaikan persamaan polinomial lalu uji setiap kandidat ke syarat numerus awal",
                    format_roots_eq_latex(var, &candidates),
                    format_roots_eq_latex(var, &check.valid),
                )
                .with_sub_steps(check_subs),
            ];
            let final_tex = format_roots_eq_latex(var, &check.valid);
            steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                if check.valid.is_empty() {
                    "Tidak ada kandidat akar yang memenuhi syarat domain awal"
                } else if !check.rejected.is_empty() {
                    "Pertahankan akar sah dan buang akar palsu yang membuat numerus tidak positif"
                } else {
                    "Semua akar memenuhi syarat domain awal"
                },
                final_tex.clone(),
                final_tex,
            ));
            return Ok(Some(EquationOutcome::ExactRoots {
                variable: var.to_string(),
                family: "log".to_string(),
                roots: check.valid,
                symbolic_latex: None,
                steps,
            }));
        }
    }

    // Keep `eval_const_exact` available for future variable-base extensions without dead-code warning.
    let _ = eval_const_exact;

    Ok(None)
}
