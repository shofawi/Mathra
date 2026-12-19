//! Conditional evaluation engine (`jika(<syarat_1> [; <syarat_2> ...], <target>)`).
//!
//! Supports three exact deterministic pathways:
//! - Path A (`identities`): reciprocal identities (`u ± 1/u = k`), 2-variable symmetric
//!   identities (`a ± b = s`, `ab = p`), linear/polynomial block multiples, and homogeneous ratios.
//! - Path B (`branching`): multi-branch chained substitution (`±` roots), domain filter pruning
//!   (`>`, `<`, `>=`, `<=`, `!=`), non-real branch elimination, and linear system integration.
//! - Path C (`branching` single-equation fallback): solve a single equation and substitute with
//!   Show-Before-Eval steps.

mod branching;
mod identities;

#[cfg(test)]
mod tests;

use std::collections::BTreeMap;

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, expr_str_to_latex, parse_expr, sanitize_latex_decorations};
use crate::methods::MethodInfo;
use crate::steps::{LinearStep, LinearStepKind};

/// Hard cap on simultaneously active branches to prevent combinatorial OOM/CPU blowup.
pub const MAX_ACTIVE_BRANCHES: usize = 16;

/// Hard cap on chained substitution iterations.
pub const MAX_CHAIN_DEPTH: usize = 12;

/// Parsed structure of a canonical `jika(<syarat_1> ; <syarat_2>, <target>)` expression.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedConditional {
    pub conditions: Vec<String>,
    pub target: String,
}

/// Complete exact evaluation and step-by-step trace for a `jika(...)` expression.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ConditionalEvalResult {
    pub expr_latex: String,
    pub display: String,
    pub summary_latex: String,
    pub answer_values: Vec<ExactValue>,
    pub method_title: String,
    pub steps: Vec<LinearStep>,
}

/// Returns `true` when `input` uses the explicit `jika(...)` conditional prefix (case-insensitive).
#[must_use]
pub fn is_conditional_str(input: &str) -> bool {
    !crate::proof::is_proof_str(input)
        && !crate::piecewise::is_piecewise_str(input)
        && parse_conditional(input).is_some()
}

/// Parses `jika(<syarat_1> [; <syarat_2> ...], <target>)` respecting nested parentheses/brackets/braces.
#[must_use]
pub fn parse_conditional(input: &str) -> Option<ParsedConditional> {
    let cleaned = sanitize_latex_decorations(input);
    let trimmed = cleaned.trim();
    let lower = trimmed.to_ascii_lowercase();
    if !lower.starts_with("jika") {
        return None;
    }
    let after_kw = trimmed[4..].trim_start();
    if !after_kw.starts_with('(') || !after_kw.ends_with(')') {
        return None;
    }
    // Verify the opening '(' matches the very last ')'.
    if !outer_parens_match(after_kw) {
        return None;
    }
    let inner = after_kw[1..after_kw.len() - 1].trim();
    if inner.is_empty() {
        return None;
    }

    // Split top-level commas; the last segment is `<target>`, everything before is `<conditions>`.
    let comma_parts = split_top_level(inner, ',');
    if comma_parts.len() < 2 {
        return None;
    }
    let target = comma_parts.last()?.trim().to_string();
    if target.is_empty() {
        return None;
    }
    let cond_joined = comma_parts[..comma_parts.len() - 1].join(" ; ");
    let conditions: Vec<String> = split_top_level(&cond_joined, ';')
        .into_iter()
        .map(|s| s.trim().to_string())
        .filter(|s| !s.is_empty())
        .collect();
    if conditions.is_empty() {
        return None;
    }

    Some(ParsedConditional { conditions, target })
}

/// Formats a `jika(...)` expression into clean KaTeX for cards and step headers.
#[must_use]
pub fn conditional_expr_to_latex(input: &str) -> String {
    let Some(parsed) = parse_conditional(input) else {
        return expr_str_to_latex(input);
    };
    let conds_latex = parsed
        .conditions
        .iter()
        .map(|c| condition_to_latex(c))
        .collect::<Vec<_>>()
        .join(r",\; ");
    let target_latex = expr_str_to_latex(&parsed.target);
    format!(r"\text{{Jika }}\; {conds_latex},\; \text{{cari }}\; {target_latex}")
}

/// Lists all valid solving methods for a `jika(...)` expression.
#[must_use]
pub fn available_conditional_methods(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<MethodInfo> {
    let Some(parsed) = parse_conditional(input) else {
        return Vec::new();
    };
    let mut methods = Vec::new();

    if let Some(kind) = identities::detect_identity_kind(&parsed, env) {
        match kind {
            identities::IdentityMethodKind::Reciprocal { has_real_roots } => {
                methods.push(MethodInfo {
                    id: "cond_identity".into(),
                    title: "Identitas Aljabar (Cara Cepat)".into(),
                    subtitle: "Manfaatkan pola pangkat langsung tanpa mencari akar variabelnya".into(),
                });
                if has_real_roots {
                    methods.push(MethodInfo {
                        id: "cond_reciprocal_verify".into(),
                        title: "Verifikasi Substitusi Akar".into(),
                        subtitle: "Cari akar real persamaan kuadrat lalu buktikan hasilnya sama".into(),
                    });
                }
                return methods;
            }
            identities::IdentityMethodKind::Symmetric => {
                methods.push(MethodInfo {
                    id: "cond_identity".into(),
                    title: "Identitas Simetris (Cara Cepat)".into(),
                    subtitle: "Ubah target menjadi kombinasi jumlah dan hasil kali variabel".into(),
                });
                return methods;
            }
            identities::IdentityMethodKind::BlockMultiple => {
                methods.push(MethodInfo {
                    id: "cond_identity".into(),
                    title: "Substitusi Blok Langsung".into(),
                    subtitle: "Tarik faktor pengali dari blok syarat tanpa memecah akar".into(),
                });
                return methods;
            }
            identities::IdentityMethodKind::HomogeneousRatio => {
                methods.push(MethodInfo {
                    id: "cond_identity".into(),
                    title: "Substitusi Rasio Homogen".into(),
                    subtitle: "Nyatakan satu variabel lewat rasio agar variabelnya saling mencoret".into(),
                });
                return methods;
            }
        }
    }

    methods.push(MethodInfo {
        id: "cond_branch".into(),
        title: "Substitusi Berantai & Cabang Syarat".into(),
        subtitle: "Selesaikan syarat satu per satu, saring cabang sah, lalu hitung target".into(),
    });
    methods
}

/// Evaluates `jika(...)` using the best available deterministic pathway.
pub fn eval_conditional_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ConditionalEvalResult, MathError> {
    let parsed = parse_conditional(input).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format syarat belum lengkap. Gunakan pola jika(syarat, target).".to_string(),
        )
    })?;

    if let Some(res) = identities::try_solve_identity(&parsed, env) {
        return Ok(res);
    }
    branching::solve_chained_branches(&parsed, env)
}

/// Evaluates `jika(...)` with an explicitly selected `method_id`.
pub fn eval_conditional_with_method(
    input: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ConditionalEvalResult, MathError> {
    let parsed = parse_conditional(input).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format syarat belum lengkap. Gunakan pola jika(syarat, target).".to_string(),
        )
    })?;

    match method_id {
        "cond_identity" => {
            if let Some(res) = identities::try_solve_identity(&parsed, env) {
                return Ok(res);
            }
            branching::solve_chained_branches(&parsed, env)
        }
        "cond_reciprocal_verify" => {
            if let Some(res) = identities::try_solve_reciprocal_root_verify(&parsed, env) {
                return Ok(res);
            }
            if identities::is_nonreal_reciprocal(&parsed, env) {
                return Err(MathError::InvalidStepInput(
                    "Syarat resiprokal ini tidak memiliki akar bilangan real (|u + 1/u| >= 2 untuk u real), sehingga verifikasi substitusi akar real tidak berlaku.".to_string(),
                ));
            }
            branching::solve_chained_branches(&parsed, env)
        }
        _ => branching::solve_chained_branches(&parsed, env),
    }
}

/// Splits a string on a single top-level delimiter while respecting `()`, `[]`, and `{}`.
pub(crate) fn split_top_level(input: &str, delim: char) -> Vec<&str> {
    let mut parts = Vec::new();
    let mut paren = 0usize;
    let mut bracket = 0usize;
    let mut brace = 0usize;
    let mut start = 0usize;

    for (idx, ch) in input.char_indices() {
        match ch {
            '(' => paren += 1,
            ')' => paren = paren.saturating_sub(1),
            '[' => bracket += 1,
            ']' => bracket = bracket.saturating_sub(1),
            '{' => brace += 1,
            '}' => brace = brace.saturating_sub(1),
            c if c == delim && paren == 0 && bracket == 0 && brace == 0 => {
                parts.push(&input[start..idx]);
                start = idx + ch.len_utf8();
            }
            _ => {}
        }
    }
    parts.push(&input[start..]);
    parts
}

fn outer_parens_match(s: &str) -> bool {
    let mut depth = 0usize;
    for (idx, ch) in s.char_indices() {
        match ch {
            '(' => depth += 1,
            ')' => {
                if depth == 0 {
                    return false;
                }
                depth -= 1;
                if depth == 0 && idx + ch.len_utf8() < s.len() {
                    return false;
                }
            }
            _ => {}
        }
    }
    depth == 0
}

/// Domain comparison operator inside a `jika(...)` filter condition.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum RelOp {
    Gt,
    Lt,
    Ge,
    Le,
    Ne,
}

impl RelOp {
    pub(crate) fn latex(self) -> &'static str {
        match self {
            Self::Gt => ">",
            Self::Lt => "<",
            Self::Ge => r"\ge",
            Self::Le => r"\le",
            Self::Ne => r"\ne",
        }
    }
}

/// Splits a top-level inequality/filter condition (`!=`, `>=`, `<=`, `>`, `<`, `\ne`, `\ge`, `\le`).
pub(crate) fn split_top_level_relation(input: &str) -> Option<(String, RelOp, String)> {
    let cleaned = sanitize_latex_decorations(input);
    let s = cleaned.trim();
    let mut paren = 0usize;
    let mut bracket = 0usize;
    let mut brace = 0usize;
    let bytes = s.as_bytes();
    let mut i = 0usize;

    while i < bytes.len() {
        let rest = &s[i..];
        let ch = rest.chars().next()?;
        match ch {
            '(' => paren += 1,
            ')' => paren = paren.saturating_sub(1),
            '[' => bracket += 1,
            ']' => bracket = bracket.saturating_sub(1),
            '{' => brace += 1,
            '}' => brace = brace.saturating_sub(1),
            _ => {}
        }

        if paren == 0 && bracket == 0 && brace == 0 {
            let matched: Option<(RelOp, usize)> = if rest.starts_with(r"\neq") {
                Some((RelOp::Ne, 4))
            } else if rest.starts_with(r"\ne") && !rest[3..].starts_with(|c: char| c.is_ascii_alphabetic()) {
                Some((RelOp::Ne, 3))
            } else if rest.starts_with(r"\geq") {
                Some((RelOp::Ge, 4))
            } else if rest.starts_with(r"\ge") && !rest[3..].starts_with(|c: char| c.is_ascii_alphabetic()) {
                Some((RelOp::Ge, 3))
            } else if rest.starts_with(r"\leq") {
                Some((RelOp::Le, 4))
            } else if rest.starts_with(r"\le") && !rest[3..].starts_with(|c: char| c.is_ascii_alphabetic()) {
                Some((RelOp::Le, 3))
            } else if rest.starts_with("!=") {
                Some((RelOp::Ne, 2))
            } else if rest.starts_with('≠') {
                Some((RelOp::Ne, '≠'.len_utf8()))
            } else if rest.starts_with(">=") {
                Some((RelOp::Ge, 2))
            } else if rest.starts_with('≥') {
                Some((RelOp::Ge, '≥'.len_utf8()))
            } else if rest.starts_with("<=") {
                Some((RelOp::Le, 2))
            } else if rest.starts_with('≤') {
                Some((RelOp::Le, '≤'.len_utf8()))
            } else if rest.starts_with('>') {
                Some((RelOp::Gt, 1))
            } else if rest.starts_with('<') {
                Some((RelOp::Lt, 1))
            } else {
                None
            };

            if let Some((op, len)) = matched {
                let lhs = s[..i].trim();
                let rhs = s[i + len..].trim();
                if !lhs.is_empty() && !rhs.is_empty() {
                    return Some((lhs.to_string(), op, rhs.to_string()));
                }
            }
        }
        i += ch.len_utf8();
    }
    None
}

/// Formats one condition (either `=` equation or `<, >, <=, >=, !=` filter) into KaTeX.
pub(crate) fn condition_to_latex(cond: &str) -> String {
    if let Some((l, op, r)) = split_top_level_relation(cond) {
        return format!("{} {} {}", expr_str_to_latex(&l), op.latex(), expr_str_to_latex(&r));
    }
    expr_str_to_latex(cond)
}

/// Substitutes bound variables from `bindings` directly into an AST node.
pub(crate) fn substitute_expr(expr: &Expr, bindings: &BTreeMap<String, ExactValue>) -> Expr {
    match expr {
        Expr::Literal(_) => expr.clone(),
        Expr::Var(name) => bindings
            .get(name)
            .map(|v| Expr::Literal(v.clone()))
            .unwrap_or_else(|| expr.clone()),
        Expr::Unary { op, expr: inner } => Expr::Unary {
            op: *op,
            expr: Box::new(substitute_expr(inner, bindings)),
        },
        Expr::Binary { op, left, right } => Expr::Binary {
            op: *op,
            left: Box::new(substitute_expr(left, bindings)),
            right: Box::new(substitute_expr(right, bindings)),
        },
        Expr::Call { name, args } => Expr::Call {
            name: name.clone(),
            args: args.iter().map(|a| substitute_expr(a, bindings)).collect(),
        },
        Expr::Matrix(rows) => Expr::Matrix(
            rows.iter()
                .map(|r| r.iter().map(|c| substitute_expr(c, bindings)).collect())
                .collect(),
        ),
        Expr::Series {
            is_product,
            var,
            start,
            end,
            body,
        } => {
            let mut inner_map = bindings.clone();
            inner_map.remove(var);
            Expr::Series {
                is_product: *is_product,
                var: var.clone(),
                start: Box::new(substitute_expr(start, bindings)),
                end: Box::new(substitute_expr(end, bindings)),
                body: Box::new(substitute_expr(body, &inner_map)),
            }
        }
    }
}

/// Formats a substituted expression for Show-Before-Eval display, wrapping negative literals in parens.
pub(crate) fn format_substituted_latex(expr: &Expr, bindings: &BTreeMap<String, ExactValue>) -> String {
    format_sub_prec(expr, bindings, 0)
}

fn format_sub_prec(expr: &Expr, bindings: &BTreeMap<String, ExactValue>, parent_prec: u8) -> String {
    match expr {
        Expr::Literal(v) => v.to_latex(),
        Expr::Var(name) => {
            if let Some(val) = bindings.get(name) {
                let s = format_conditional_val_latex(val);
                if val.is_negative() || matches!(val, ExactValue::Radical { .. }) {
                    format!(r"\left({s}\right)")
                } else {
                    s
                }
            } else {
                Expr::Var(name.clone()).to_latex()
            }
        }
        Expr::Unary { op, expr: inner } => {
            let inner_s = format_sub_prec(inner, bindings, 3);
            match op {
                UnaryOp::Neg => format!("-{inner_s}"),
                UnaryOp::Pos => inner_s,
            }
        }
        Expr::Binary { op, left, right } => {
            let prec = match op {
                BinaryOp::Add | BinaryOp::Sub => 1,
                BinaryOp::Mul | BinaryOp::Div => 2,
                BinaryOp::Pow => 4,
            };
            let out = match op {
                BinaryOp::Add => format!(
                    "{} + {}",
                    format_sub_prec(left, bindings, 1),
                    format_sub_prec(right, bindings, 1)
                ),
                BinaryOp::Sub => format!(
                    "{} - {}",
                    format_sub_prec(left, bindings, 1),
                    format_sub_prec(right, bindings, 2)
                ),
                BinaryOp::Mul => {
                    let l = format_sub_prec(left, bindings, 2);
                    let r = format_sub_prec(right, bindings, 2);
                    format!(r"{l} \cdot {r}")
                }
                BinaryOp::Div => {
                    let l = format_sub_prec(left, bindings, 0);
                    let r = format_sub_prec(right, bindings, 0);
                    format!(r"\frac{{{l}}}{{{r}}}")
                }
                BinaryOp::Pow => {
                    let l = format_sub_prec(left, bindings, 4);
                    let r = format_sub_prec(right, bindings, 0);
                    let base = if matches!(left.as_ref(), Expr::Var(v) if bindings.contains_key(v))
                        && !l.starts_with(r"\left(")
                    {
                        format!(r"\left({l}\right)")
                    } else {
                        l
                    };
                    format!("{base}^{{{r}}}")
                }
            };
            if prec < parent_prec {
                format!(r"\left({out}\right)")
            } else {
                out
            }
        }
        _ => substitute_expr(expr, bindings).to_latex(),
    }
}

/// Returns unbound variable names excluding mathematical constants (`pi`, `e`) and keys in `bound`.
pub(crate) fn unbound_vars(expr: &Expr, bound: &BTreeMap<String, ExactValue>) -> Vec<String> {
    expr.referenced_vars()
        .into_iter()
        .filter(|v| v != "pi" && v != "e" && !bound.contains_key(v))
        .collect()
}

/// Checks whether two `ExactValue` numbers are equal (exact comparison for Rationals/Radicals,
/// tolerant comparison for decimal fallbacks).
pub(crate) fn exact_values_equal(a: &ExactValue, b: &ExactValue) -> bool {
    if a == b {
        return true;
    }
    if let Ok(diff) = a.checked_sub(b) {
        if diff.is_zero() {
            return true;
        }
        if !a.is_exact() || !b.is_exact() {
            return diff.to_f64().abs() <= 1e-11;
        }
    }
    false
}

/// Deduplicates exact answers while preserving deterministic order.
pub(crate) fn dedup_exact_values(values: Vec<ExactValue>) -> Vec<ExactValue> {
    let mut out: Vec<ExactValue> = Vec::new();
    for val in values {
        if !out.iter().any(|existing| exact_values_equal(existing, &val)) {
            out.push(val);
        }
    }
    out
}

/// Formats a finite `f64` cleanly to at most 6 decimal places without trailing zeros.
pub(crate) fn format_approx_f64(x: f64) -> String {
    let clean = if x.abs() < 1e-12 { 0.0 } else { x };
    let s = format!("{clean:.6}");
    let trimmed = s.trim_end_matches('0').trim_end_matches('.');
    if trimmed == "-0" || trimmed.is_empty() {
        "0".to_string()
    } else {
        trimmed.to_string()
    }
}

/// Formats an `ExactValue` cleanly for conditional steps: exact values keep full exact LaTeX,
/// while inexact `Decimal` values stay clean 6-decimal approximations (no fake huge fractions).
pub(crate) fn format_conditional_val_latex(val: &ExactValue) -> String {
    match val {
        ExactValue::Decimal(_) => format_approx_f64(val.to_f64()),
        _ => val.to_latex(),
    }
}

/// Formats a list of 1+ answers into plain display text and KaTeX summary (`=` or `\approx`).
pub(crate) fn format_answer_set(target_latex: &str, answers: &[ExactValue]) -> (String, String) {
    format_answer_set_with_approx(target_latex, answers, false)
}

pub(crate) fn format_answer_set_with_approx(
    target_latex: &str,
    answers: &[ExactValue],
    is_approx: bool,
) -> (String, String) {
    if answers.is_empty() {
        return (
            "Tidak ada nilai yang memenuhi syarat".to_string(),
            r"\text{Tidak ada nilai yang memenuhi syarat}".to_string(),
        );
    }
    let approx = is_approx || answers.iter().any(|v| !v.is_exact());
    let rel_tex = if approx { r"\approx" } else { "=" };
    let fmt_plain = |v: &ExactValue| -> String {
        if approx {
            format_approx_f64(v.to_f64())
        } else {
            v.to_string()
        }
    };
    let fmt_tex = |v: &ExactValue| -> String {
        if approx {
            format_approx_f64(v.to_f64())
        } else {
            v.to_latex()
        }
    };
    if answers.len() == 1 {
        let val = &answers[0];
        let disp = if approx {
            format!("≈ {}", fmt_plain(val))
        } else {
            fmt_plain(val)
        };
        return (disp, format!("{target_latex} {rel_tex} {}", fmt_tex(val)));
    }
    let display_body = answers
        .iter()
        .map(fmt_plain)
        .collect::<Vec<_>>()
        .join(" atau ");
    let display = if approx {
        format!("≈ {display_body}")
    } else {
        display_body
    };
    let rhs_latex = answers
        .iter()
        .map(fmt_tex)
        .collect::<Vec<_>>()
        .join(r" \;\text{atau}\; ");
    (display, format!("{target_latex} {rel_tex} {rhs_latex}"))
}

/// Convenience helper for creating a flat `LinearStep` with optional `sub_steps`.
pub(crate) fn make_step(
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

/// Evaluates an expression if it contains no unbound variables, returning its exact rational if rational.
pub(crate) fn eval_const_rational(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<RBig> {
    if !unbound_vars(expr, env).is_empty() {
        return None;
    }
    match expr.eval(env).ok()? {
        ExactValue::Rational(r) => Some(r),
        _ => None,
    }
}

/// Evaluates an expression if it contains no unbound variables.
pub(crate) fn eval_const_exact(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ExactValue> {
    if !unbound_vars(expr, env).is_empty() {
        return None;
    }
    expr.eval(env).ok()
}

/// Parses an expression string with sanitization.
pub(crate) fn parse_clean(s: &str) -> Result<Expr, MathError> {
    parse_expr(&sanitize_latex_decorations(s))
}
