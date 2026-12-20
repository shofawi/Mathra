use crate::expr::{
    BinaryOp, Expr, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
};

use super::CalculusQuery;
use super::limit::format_limit_target_latex;
use super::partial::parse_partial_or_gradient_query;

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

    // 0. Multivariable partial derivatives (`\frac{\partial}{\partial x}`, `partial(...)`) & gradient (`\nabla`, `grad(...)`).
    if let Some(pq) = parse_partial_or_gradient_query(s) {
        return Some(pq);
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

    // 3. `\lim_{x \to a} body`, `lim_{x -> a} body`, `lim(body, x, a)`, or `limit(body, x, a)`
    if let Some(rest) = s
        .strip_prefix(r"\lim")
        .or_else(|| s.strip_prefix("lim").filter(|r| r.trim_start().starts_with('_')))
    {
        let rest = rest.trim();
        if let Some(after_us) = rest.strip_prefix('_')
            && let Some((sub_inner, after_sub)) = extract_braced(after_us)
        {
            let arrow_split = sub_inner
                .split_once(r"\to")
                .or_else(|| sub_inner.split_once(r"\rightarrow"))
                .or_else(|| sub_inner.split_once("->"))
                .or_else(|| sub_inner.split_once('→'));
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
    if let Some(inner) = strip_call(s, "limit").or_else(|| strip_call(s, "lim")) {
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
    rest = rest.trim_start();
    if let Some(after) = rest.strip_prefix(r"\limits") {
        rest = after;
    } else if let Some(after) = rest.strip_prefix(r"\nolimits") {
        rest = after;
    }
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

fn trim_trailing_latex_spaces(mut s: &str) -> &str {
    loop {
        let t = s.trim_end();
        if let Some(prev) = t
            .strip_suffix(r"\,")
            .or_else(|| t.strip_suffix(r"\;"))
            .or_else(|| t.strip_suffix(r"\:"))
            .or_else(|| t.strip_suffix(r"\!"))
            .or_else(|| t.strip_suffix(r"\quad"))
            .or_else(|| t.strip_suffix(r"\qquad"))
        {
            s = prev;
        } else {
            return t;
        }
    }
}

fn split_trailing_differential(s: &str) -> (String, String) {
    let trimmed = s.trim();
    let bytes = trimmed.as_bytes();
    if bytes.is_empty() {
        return (String::new(), "x".to_string());
    }
    let last = bytes[bytes.len() - 1] as char;
    if !last.is_ascii_alphabetic() {
        return (trimmed.to_string(), "x".to_string());
    }

    let before_var = &trimmed[..bytes.len() - 1];

    // Explicit LaTeX differential markers: `\text{d}x`, `\mathrm{d}x`, `\operatorname{d}x`, `\differentialD x`
    let before_var_trim = before_var.trim_end();
    for marker in [
        r"\text{d}",
        r"\mathrm{d}",
        r"\operatorname{d}",
        r"\differentialD",
    ] {
        if let Some(raw_before) = before_var_trim.strip_suffix(marker) {
            let body = trim_trailing_latex_spaces(raw_before);
            if !body.is_empty() {
                return (body.to_string(), last.to_string());
            }
        }
    }

    // Plain `dx` or `d x` with non-alphabetic boundary before `d` (avoids splitting `mod`, `end`, `rad`).
    if let Some(raw_before_d) = before_var_trim.strip_suffix('d') {
        let valid_boundary = raw_before_d.is_empty()
            || !raw_before_d
                .chars()
                .last()
                .is_some_and(|c| c.is_ascii_alphabetic());
        let body = trim_trailing_latex_spaces(raw_before_d);
        if valid_boundary && !body.is_empty() {
            return (body.to_string(), last.to_string());
        }
    }
    (trimmed.to_string(), "x".to_string())
}

pub(super) fn strip_outer_parens(s: &str) -> &str {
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

pub(super) fn strip_call<'a>(s: &'a str, name: &str) -> Option<&'a str> {
    let rest = s.strip_prefix(name)?.trim();
    if rest.starts_with('(') && rest.ends_with(')') {
        Some(&rest[1..rest.len() - 1])
    } else {
        None
    }
}

pub(super) fn split_top_level_commas(s: &str) -> Vec<&str> {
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
    if s.is_empty() {
        return None;
    }
    if s.starts_with('{') {
        return extract_braced(s);
    }
    // Single LaTeX command token such as `\pi` or `\infty`.
    if let Some(after_bs) = s.strip_prefix('\\') {
        let mut cmd_end = 1usize;
        for (idx, ch) in after_bs.char_indices() {
            if ch.is_ascii_alphabetic() {
                cmd_end = 1 + idx + ch.len_utf8();
            } else {
                break;
            }
        }
        return Some((s[..cmd_end].to_string(), &s[cmd_end..]));
    }

    // Signed or multi-digit numeric bound ONLY when cleanly terminated by whitespace, `^`, `_`, `(`, or `\`.
    // Otherwise (e.g. MathLive unbraced `^29x^2` or `^2x^2`) fall back to standard LaTeX single-char token `2`.
    let bytes = s.as_bytes();
    let mut num_end = 0usize;
    if bytes[0] == b'-' && bytes.len() > 1 && bytes[1].is_ascii_digit() {
        num_end = 1;
    }
    let digit_start = num_end;
    let mut seen_dot = false;
    while num_end < bytes.len() {
        let b = bytes[num_end];
        if b.is_ascii_digit() {
            num_end += 1;
        } else if b == b'.' && !seen_dot && num_end + 1 < bytes.len() && bytes[num_end + 1].is_ascii_digit() {
            seen_dot = true;
            num_end += 1;
        } else {
            break;
        }
    }
    if num_end > digit_start {
        let next_ch = s[num_end..].chars().next();
        let clean_boundary = next_ch.is_none()
            || matches!(next_ch, Some(c) if c.is_whitespace() || matches!(c, '^' | '_' | '(' | '\\'));
        if clean_boundary {
            return Some((s[..num_end].to_string(), &s[num_end..]));
        }
        // Negative sign + single digit before integrand (e.g. `_-2x` -> `-2`, `x`)
        if bytes[0] == b'-' && bytes.len() >= 2 && bytes[1].is_ascii_digit() {
            return Some((s[..2].to_string(), &s[2..]));
        }
    }

    let first = s.chars().next()?;
    let end = first.len_utf8();
    Some((s[..end].to_string(), &s[end..]))
}

pub(super) fn format_integrand_latex(expr: &Expr) -> String {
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
            let t = format_limit_target_latex(&target);
            let b = parse_expr(&body).map_or(body, |e| e.to_latex());
            format!(r"\lim_{{{var} \to {t}}} {b}")
        }
        CalculusQuery::PartialDerivative { var, body } => {
            let b = parse_expr(&body).map_or(body, |e| e.to_latex());
            format!(r"\frac{{\partial}}{{\partial {var}}}\left({b}\right)")
        }
        CalculusQuery::Gradient { body } => {
            let b = parse_expr(&body).map_or(body, |e| e.to_latex());
            format!(r"\nabla \left({b}\right)")
        }
    })
}

// =============================================================================
// 1. ALGEBRAIC SIMPLIFIER
// =============================================================================
