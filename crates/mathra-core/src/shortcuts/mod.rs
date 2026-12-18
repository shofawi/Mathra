//! Deterministic TIU / UTBK / school mental-math & algebraic shortcut methods.
//!
//! All shortcuts coexist alongside standard methods (`KABATAKU`, `sqrt_simplify`, etc.)
//! and are always backed by exact `dashu` (`RBig`/`IBig`) arithmetic.

mod algebraic;
mod mental_arith;
mod radicals;
#[cfg(test)]
mod tests;

use std::collections::BTreeMap;

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr};
use crate::methods::{MethodInfo, MethodStepsOutput};
use crate::steps::{LinearStep, LinearStepKind};

pub const SHORTCUT_PREFIX: &str = "shortcut_";

/// Returns `true` when `method_id` belongs to the shortcut engine.
pub fn is_shortcut_method_id(id: &str) -> bool {
    id.starts_with(SHORTCUT_PREFIX)
}

/// Internal result produced by each shortcut solver.
#[derive(Debug, Clone)]
pub(crate) struct ShortcutOutput {
    pub id: &'static str,
    pub title: String,
    pub subtitle: String,
    pub steps: Vec<LinearStep>,
}

/// Lists all applicable shortcut methods for `cleaned` / `ast`, ordered by priority.
///
/// Never hijacks expressions containing unbound variables.
pub fn available_shortcut_methods(
    cleaned: &str,
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<MethodInfo> {
    if has_unbound_vars(ast, env) {
        return Vec::new();
    }

    let mut out = Vec::new();

    // Cluster A: Algebraic & exponent numeric identities.
    for candidate in algebraic::detect_all(ast, env) {
        push_unique(&mut out, candidate);
    }

    // Cluster C: Double nested radicals & exact digit-block square/cube roots.
    for candidate in radicals::detect_all(ast, env) {
        push_unique(&mut out, candidate);
    }

    // Cluster B: Mental arithmetic & TIU special/commutative percents.
    for candidate in mental_arith::detect_all(cleaned, ast, env) {
        push_unique(&mut out, candidate);
    }

    // Keep the method menu focused (at most 2 shortcuts before standard methods).
    out.truncate(2);
    out
}

/// Generates step-by-step output for a requested `shortcut_*` method ID.
pub fn generate_shortcut_steps(
    cleaned: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    if has_unbound_vars(&ast, env) {
        return Err(MathError::InvalidStepInput(
            "trik hitung cepat hanya berlaku untuk ekspresi numerik".to_string(),
        ));
    }

    if let Some(mut res) = algebraic::solve_by_id(method_id, &ast, env)
        .or_else(|| radicals::solve_by_id(method_id, &ast, env))
        .or_else(|| mental_arith::solve_by_id(method_id, cleaned, &ast, env))
    {
        if let Some(last) = res.steps.last_mut() {
            last.kind = LinearStepKind::Conclude;
        }
        let summary_latex = res
            .steps
            .last()
            .map(|s| s.right_latex.clone())
            .unwrap_or_default();
        return Ok(MethodStepsOutput::StepsList {
            method_title: res.title,
            summary_latex,
            steps: res.steps,
        });
    }

    Err(MathError::InvalidStepInput(format!(
        "metode trik cepat '{method_id}' tidak cocok untuk ekspresi ini"
    )))
}

fn push_unique(out: &mut Vec<MethodInfo>, item: MethodInfo) {
    if !out.iter().any(|m| m.id == item.id) {
        out.push(item);
    }
}

pub(crate) fn has_unbound_vars(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> bool {
    ast.referenced_vars()
        .into_iter()
        .any(|v| !env.contains_key(&v) && v != "pi" && v != "e")
}

pub(crate) fn step(
    description: impl Into<String>,
    left_latex: impl Into<String>,
    right_latex: impl Into<String>,
    sub_steps: Vec<LinearStep>,
) -> LinearStep {
    LinearStep {
        kind: LinearStepKind::CombineLikeTerms,
        description: description.into(),
        left_latex: left_latex.into(),
        right_latex: right_latex.into(),
        sub_steps,
    }
}

pub(crate) fn sub(
    description: impl Into<String>,
    left_latex: impl Into<String>,
    right_latex: impl Into<String>,
) -> LinearStep {
    LinearStep {
        kind: LinearStepKind::CombineLikeTerms,
        description: description.into(),
        left_latex: left_latex.into(),
        right_latex: right_latex.into(),
        sub_steps: Vec::new(),
    }
}

/// Extracts an exact rational from a simple numeric AST node (literal, unary sign,
/// fraction `a/b`, or bound env var) WITHOUT evaluating arbitrary powers.
pub(crate) fn expr_as_simple_rational(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<RBig> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(r.clone()),
        Expr::Var(name) => match env.get(name) {
            Some(ExactValue::Rational(r)) => Some(r.clone()),
            _ => None,
        },
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => Some(-expr_as_simple_rational(inner, env)?),
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => expr_as_simple_rational(inner, env),
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let l = expr_as_simple_rational(left, env)?;
            let r = expr_as_simple_rational(right, env)?;
            if r.is_zero() {
                None
            } else {
                Some(l / r)
            }
        }
        _ => None,
    }
}

/// Extracts an exact `i64` from a simple numeric AST node.
pub(crate) fn expr_as_simple_i64(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<i64> {
    let r = expr_as_simple_rational(expr, env)?;
    if !r.denominator().is_one() {
        return None;
    }
    i64::try_from(r.numerator()).ok()
}

/// Extracts an exact positive `u64` from a simple numeric AST node.
pub(crate) fn expr_as_pos_u64(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<u64> {
    let v = expr_as_simple_i64(expr, env)?;
    if v > 0 { Some(v as u64) } else { None }
}

/// Extracts an exact non-negative `u64` from a simple numeric AST node.
pub(crate) fn expr_as_nonneg_u64(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<u64> {
    let v = expr_as_simple_i64(expr, env)?;
    if v >= 0 { Some(v as u64) } else { None }
}

/// Renders an exact rational cleanly in LaTeX (integers plain, fractions `\frac{a}{b}`).
pub(crate) fn rbig_to_latex(r: &RBig) -> String {
    ExactValue::Rational(r.clone()).to_latex()
}

/// Renders an exact rational, wrapping negative or fractional values in `\left(...\right)`
/// when placed inside a power or product context.
pub(crate) fn rbig_paren_if_needed(r: &RBig) -> String {
    let s = rbig_to_latex(r);
    if r < &RBig::ZERO || !r.denominator().is_one() {
        format!(r"\left({s}\right)")
    } else {
        s
    }
}

/// Checks if an `RBig` represents an exact integer and returns its `IBig`.
pub(crate) fn rbig_as_ibig(r: &RBig) -> Option<IBig> {
    if r.denominator().is_one() {
        Some(r.numerator().clone())
    } else {
        None
    }
}

/// Safe exact integer exponentiation with a strict bit budget (anti-OOM).
pub(crate) fn checked_pow_u64_small(base: u64, exp: u64, max_bits: usize) -> Option<u128> {
    if exp == 0 {
        return Some(1);
    }
    if base == 0 {
        return Some(0);
    }
    if base == 1 {
        return Some(1);
    }
    let limit_bits = max_bits.min(126);
    let mut acc: u128 = 1;
    let mut b: u128 = u128::from(base);
    let mut e = exp;
    while e > 0 {
        if e & 1 == 1 {
            acc = acc.checked_mul(b)?;
            if 128 - acc.leading_zeros() as usize > limit_bits {
                return None;
            }
        }
        e >>= 1;
        if e > 0 {
            b = b.checked_mul(b)?;
            if 128 - b.leading_zeros() as usize > limit_bits {
                return None;
            }
        }
    }
    Some(acc)
}
