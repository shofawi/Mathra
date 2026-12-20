use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};
use crate::steps::{LinearStep, LinearStepKind};

use super::diff::{format_clean_f64, substitute_unevaluated};
use super::integrate_definite::gk15_panel;
use super::integrate_symbolic::antiderivative_expr;
use super::simplify::simplify_expr;

/// Splits a simplified expression into top-level additive signed terms `(is_neg, term)`.
fn split_additive_terms(expr: &Expr, is_neg: bool, out: &mut Vec<(bool, Expr)>) {
    match expr {
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            split_additive_terms(left, is_neg, out);
            split_additive_terms(right, is_neg, out);
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            split_additive_terms(left, is_neg, out);
            split_additive_terms(right, !is_neg, out);
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            split_additive_terms(inner, !is_neg, out);
        }
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => {
            split_additive_terms(inner, is_neg, out);
        }
        other => out.push((is_neg, other.clone())),
    }
}

/// Extracts `(coeff, exponent)` when `expr` is a power monomial `c * var^n` with integer `n >= 0`.
fn extract_monomial_power(expr: &Expr, var: &str) -> Option<(RBig, i64)> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some((r.clone(), 0)),
        Expr::Var(name) if name == var => Some((RBig::ONE, 1)),
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (c, n) = extract_monomial_power(inner, var)?;
            Some((-c, n))
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } if matches!(left.as_ref(), Expr::Var(name) if name == var) => {
            if let Expr::Literal(ExactValue::Rational(r)) = right.as_ref()
                && r.denominator().is_one()
            {
                let n = r.numerator().to_string().parse::<i64>().ok()?;
                if (0..=12).contains(&n) {
                    return Some((RBig::ONE, n));
                }
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(c)) = left.as_ref() {
                let (c2, n) = extract_monomial_power(right, var)?;
                return Some((c * &c2, n));
            }
            if let Expr::Literal(ExactValue::Rational(c)) = right.as_ref() {
                let (c2, n) = extract_monomial_power(left, var)?;
                return Some((c * &c2, n));
            }
            None
        }
        _ => None,
    }
}

fn format_term_for_integral(expr: &Expr) -> String {
    let tex = expr.to_latex();
    if tex.starts_with('-')
        || matches!(
            expr,
            Expr::Binary {
                op: BinaryOp::Add | BinaryOp::Sub,
                ..
            }
        )
    {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

/// Builds 1-level flat `Dari mana?` sub-steps showing term-by-term direct antiderivatives
/// (e.g. `9x^2 -> 3x^3`, `-6x -> -3x^2`, `-2 -> -2x`).
pub(super) fn build_direct_antideriv_substeps(ast: &Expr, var: &str) -> Vec<LinearStep> {
    let simplified = simplify_expr(ast);
    let mut terms = Vec::new();
    split_additive_terms(&simplified, false, &mut terms);
    if terms.is_empty() || terms.len() > 6 {
        return Vec::new();
    }
    // Single bare constant (e.g. `\int 5 dx`) is already immediate.
    if terms.len() == 1 && !terms[0].1.referenced_vars().contains(var) {
        return Vec::new();
    }

    let mut subs = Vec::new();
    for (is_neg, term) in terms {
        let pos_term = simplify_expr(&term);
        let Some(pos_anti) = antiderivative_expr(&pos_term, var) else {
            continue;
        };
        let pos_term_tex = pos_term.to_latex();
        let pos_anti_tex = pos_anti.to_latex();
        let term_tex = if is_neg {
            if let Some(stripped) = pos_term_tex.strip_prefix('-') {
                stripped.to_string()
            } else {
                format!(r"\left(-{pos_term_tex}\right)")
            }
        } else {
            format_term_for_integral(&pos_term)
        };
        let anti_tex = if is_neg {
            if let Some(stripped) = pos_anti_tex.strip_prefix('-') {
                stripped.to_string()
            } else {
                format!("-{pos_anti_tex}")
            }
        } else {
            pos_anti_tex
        };
        let signed = if is_neg {
            simplify_expr(&Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(pos_term.clone()),
            })
        } else {
            pos_term.clone()
        };

        if !pos_term.referenced_vars().contains(var) {
            let eq = format!(r"\int {term_tex}\, d{var} = {anti_tex}");
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Integralkan suku konstanta menjadi kelipatan ${var}$"),
                eq.clone(),
                eq,
            ));
            continue;
        }

        if let Some((coeff, n)) = extract_monomial_power(&signed, var)
            && n >= 1
        {
            let new_pow = n + 1;
            let neg = coeff < RBig::ZERO;
            let abs_c = if neg { -coeff.clone() } else { coeff.clone() };
            let sign_prefix = if neg { "-" } else { "" };
            let num_tex = if abs_c == RBig::ONE {
                format!("{var}^{{{new_pow}}}")
            } else {
                format!("{}{var}^{{{new_pow}}}", ExactValue::Rational(abs_c).to_latex())
            };
            let raw_frac = format!(r"{sign_prefix}\frac{{{num_tex}}}{{{new_pow}}}");
            let eq = if raw_frac.replace(' ', "") == anti_tex.replace(' ', "") {
                format!(r"\int {term_tex}\, d{var} = {anti_tex}")
            } else {
                format!(r"\int {term_tex}\, d{var} = {raw_frac} = {anti_tex}")
            };
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Naikkan pangkat ${var}$ jadi ${new_pow}$ lalu bagi dengan ${new_pow}$"),
                eq.clone(),
                eq,
            ));
            continue;
        }

        let desc = if anti_tex.contains(r"\ln") {
            r"Gunakan aturan logaritma $\int \frac{1}{u}\,du = \ln|u|$".to_string()
        } else {
            format!("Cari antiturunan suku ini terhadap ${var}$ dengan aturan dasar")
        };
        let eq = format!(r"\int {term_tex}\, d{var} = {anti_tex}");
        subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            desc,
            eq.clone(),
            eq,
        ));
    }

    subs
}

/// Wraps bare negative numeric factors after `\cdot` (e.g. `2 \cdot -2` -> `2\left(-2\right)`).
pub(super) fn polish_mul_neg_latex(tex: &str) -> String {
    let needle = r" \cdot -";
    let mut out = String::with_capacity(tex.len() + 16);
    let mut rest = tex;
    while let Some(pos) = rest.find(needle) {
        out.push_str(&rest[..pos]);
        let after = &rest[pos + needle.len()..];
        let mut end = 0usize;
        let bytes = after.as_bytes();
        while end < bytes.len() && (bytes[end].is_ascii_digit() || bytes[end] == b'.') {
            end += 1;
        }
        if end > 0 {
            out.push_str(&format!(r"\left(-{}\right)", &after[..end]));
            rest = &after[end..];
        } else {
            out.push_str(needle);
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

/// Builds 1-level flat `Dari mana?` Show-Before-Eval sub-steps for `F(b)` and `F(a)`.
pub(super) fn build_ftc_eval_substeps(
    anti: &Expr,
    var: &str,
    a_ast: &Expr,
    b_ast: &Expr,
    fa: &ExactValue,
    fb: &ExactValue,
) -> Vec<LinearStep> {
    let a_tex = a_ast.to_latex();
    let b_tex = b_ast.to_latex();
    let fb_raw = polish_mul_neg_latex(&substitute_unevaluated(anti, var, b_ast).to_latex());
    let fa_raw = polish_mul_neg_latex(&substitute_unevaluated(anti, var, a_ast).to_latex());
    let fb_tex = fb.to_latex();
    let fa_tex = fa.to_latex();

    let fb_eq = if fb_raw.replace(' ', "") == fb_tex.replace(' ', "") {
        format!(r"F\left({b_tex}\right) = {fb_tex}")
    } else {
        format!(r"F\left({b_tex}\right) = {fb_raw} = {fb_tex}")
    };
    let fa_eq = if fa_raw.replace(' ', "") == fa_tex.replace(' ', "") {
        format!(r"F\left({a_tex}\right) = {fa_tex}")
    } else {
        format!(r"F\left({a_tex}\right) = {fa_raw} = {fa_tex}")
    };

    vec![
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Ganti ${var} = {b_tex}$ ke dalam $F({var})$ untuk batas atas"),
            fb_eq.clone(),
            fb_eq,
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Ganti ${var} = {a_tex}$ ke dalam $F({var})$ untuk batas bawah"),
            fa_eq.clone(),
            fa_eq,
        ),
    ]
}

fn format_gk_sample(v: f64) -> String {
    if v.abs() < 1e-12 {
        return "0".to_string();
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-9 && rounded.abs() < 1e12 {
        return format!("{}", rounded as i64);
    }
    let s = format!("{v:.6}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn format_gk_err_latex(err: f64) -> String {
    if !err.is_finite() || err <= 0.0 || err < 1e-12 {
        return r"< 10^{-12}".to_string();
    }
    if err >= 1e-3 {
        return format!(r"\approx {}", format_gk_sample(err));
    }
    let exp = err.log10().floor() as i32;
    let mant = err / 10_f64.powi(exp);
    let mant_s = format!("{mant:.2}")
        .trim_end_matches('0')
        .trim_end_matches('.')
        .to_string();
    format!(r"\approx {mant_s} \times 10^{{{exp}}}")
}

/// Builds 1-level flat `Dari mana?` sub-steps explaining Gauss-Kronrod 15-point quadrature:
/// interval transform `[a, b] -> [-1, 1]`, integrand key-point samples, and `|I_15 - I_7|` error check.
pub(super) fn build_gk15_substeps(
    ast: &Expr,
    var: &str,
    a: f64,
    b: f64,
    f64_env: &BTreeMap<String, f64>,
    final_val: f64,
) -> Vec<LinearStep> {
    let mut subs = Vec::new();
    let mid = 0.5 * (a + b);
    let half = 0.5 * (b - a);
    let a_s = format_clean_f64(a);
    let b_s = format_clean_f64(b);
    let m_s = format_clean_f64(mid);
    let h_s = format_clean_f64(half);

    // 1. Interval mapping `[a, b] -> [-1, 1]`
    let map_eq = format!(
        r"\left[{a_s},\, {b_s}\right] \to \left[-1,\, 1\right]:\quad m = {m_s},\; h = {h_s}"
    );
    subs.push(LinearStep::new(
        LinearStepKind::Initial,
        "Petakan selang batas ke $[-1, 1]$ memakai titik tengah $m$ dan setengah lebar $h$",
        map_eq.clone(),
        map_eq,
    ));

    // 2. Key-point integrand samples `f(a), f(m), f(b)` (only finite values)
    let mut sample_parts = Vec::new();
    for (x_val, x_label) in [(a, a_s.as_str()), (mid, m_s.as_str()), (b, b_s.as_str())] {
        let y = ast.eval_f64(var, x_val, f64_env);
        if y.is_finite() {
            sample_parts.push(format!(r"f\left({x_label}\right) \approx {}", format_gk_sample(y)));
        }
    }
    if !sample_parts.is_empty() {
        let sample_eq = sample_parts.join(r",\;\; ");
        subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Ukur nilai fungsi di ujung dan tengah selang sebagai acuan bobot kuadratur",
            sample_eq.clone(),
            sample_eq,
        ));
    }

    // 3. Embedded 15-point Kronrod vs 7-point Gauss error estimate
    let sign = if b < a { -1.0 } else { 1.0 };
    let (lo, hi) = if b < a { (b, a) } else { (a, b) };
    let (k_panel, err_panel) = gk15_panel(ast, var, lo, hi, f64_env);
    let final_s = format_clean_f64(final_val);
    let err_tex = format_gk_err_latex(err_panel);
    let err_eq = if k_panel.is_finite() && err_panel <= 1e-11 * (1.0 + k_panel.abs()) {
        format!(
            r"I_{{15}} \approx {},\quad \left|I_{{15}} - I_{{7}}\right| {err_tex}",
            format_clean_f64(sign * k_panel)
        )
    } else {
        format!(
            r"I \approx {final_s},\quad \text{{galat panel awal }} \left|I_{{15}} - I_{{7}}\right| {err_tex}"
        )
    };
    subs.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Bandingkan aturan Kronrod 15 titik ($I_{15}$) dan Gauss 7 titik ($I_7$) untuk cek galat",
        err_eq.clone(),
        err_eq,
    ));

    subs
}
