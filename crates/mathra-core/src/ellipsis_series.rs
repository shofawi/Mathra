//! Deterministic exact solver for explicit ellipsis series (`u1 + u2 [+ u3] + ... + u_n`).
//!
//! Only activates when an explicit ellipsis token (`...`, `…`, `\dots`, `\cdots`, `\ldots`)
//! appears between top-level additive terms. Supports:
//! 1. Telescopic fraction series (`c/(k(k+d)) + ... + c/(m(m+d))`)
//! 2. Arithmetic series (Gauss pairing method, exact `RBig`)
//! 3. Geometric series (exact `RBig` with exponent anti-OOM cap)

use std::collections::BTreeMap;

use dashu::base::BitTest;
use dashu::integer::IBig;
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::steps::{LinearStep, LinearStepKind};

/// Hard cap on geometric series term count to prevent exponential OOM/CPU blowup.
const MAX_GEOM_TERMS: usize = 512;

/// Complete exact evaluation and step-by-step trace for an ellipsis series.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EllipsisSeriesEval {
    pub expr_latex: String,
    pub display: String,
    pub summary_latex: String,
    pub answer: ExactValue,
    pub method_title: String,
    pub steps: Vec<LinearStep>,
}

#[derive(Debug, Clone)]
struct ParsedEllipsis {
    left_terms: Vec<String>,
    last_term: String,
}

/// Returns `true` when `input` is an explicit additive series containing an ellipsis token.
#[must_use]
pub fn is_ellipsis_series_str(input: &str) -> bool {
    parse_ellipsis_series(input).is_some()
}

/// Formats an ellipsis series into clean KaTeX (e.g. `2018 + 2019 + 2020 + \dots + 2048`).
#[must_use]
pub fn ellipsis_series_to_latex(input: &str) -> String {
    let Some(parsed) = parse_ellipsis_series(input) else {
        return crate::expr::expr_str_to_latex(input);
    };
    let left_tex = format_term_list_latex(&parsed.left_terms);
    let last_tex = term_to_latex_signed(&parsed.last_term, true);
    format!(r"{left_tex} + \dots {last_tex}")
}

/// Evaluates an explicit ellipsis series using exact `RBig` arithmetic.
pub fn eval_ellipsis_series_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<EllipsisSeriesEval, MathError> {
    let parsed = parse_ellipsis_series(input).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format deret elipsis belum lengkap. Tulis minimal dua suku awal, tanda `...`, lalu suku terakhir.".to_string(),
        )
    })?;

    let expr_latex = ellipsis_series_to_latex(input);

    // Parse ASTs for all terms
    let mut left_asts = Vec::with_capacity(parsed.left_terms.len());
    for t in &parsed.left_terms {
        left_asts.push(parse_expr(&sanitize_latex_decorations(t))?);
    }
    let last_ast = parse_expr(&sanitize_latex_decorations(&parsed.last_term))?;

    // 1. Check telescopic fraction pattern first (inspects denominator factorization `a * b`).
    if let Some(res) = try_solve_telescopic(&left_asts, &last_ast, &expr_latex, env) {
        return Ok(res);
    }

    // Evaluate all terms to exact rationals for arithmetic/geometric checks.
    let mut left_vals = Vec::with_capacity(left_asts.len());
    for ast in &left_asts {
        let v = ast.eval(env)?;
        let ExactValue::Rational(r) = v else {
            return Err(MathError::InvalidStepInput(
                "Suku deret elipsis harus berupa bilangan rasional eksak.".to_string(),
            ));
        };
        left_vals.push(r);
    }
    let ExactValue::Rational(last_val) = last_ast.eval(env)? else {
        return Err(MathError::InvalidStepInput(
            "Suku terakhir deret elipsis harus berupa bilangan rasional eksak.".to_string(),
        ));
    };

    // 2. Check arithmetic series (Gauss pairing).
    if let Some(res) = try_solve_arithmetic(&left_vals, &last_val, &expr_latex)? {
        return Ok(res);
    }

    // 3. Check geometric series.
    if let Some(res) = try_solve_geometric(&left_vals, &last_val, &expr_latex)? {
        return Ok(res);
    }

    Err(MathError::InvalidStepInput(
        "Pola suku sebelum dan sesudah `...` belum konsisten sebagai deret aritmetika, geometri, atau teleskopik.".to_string(),
    ))
}

// ---------------------------------------------------------------------------
// Top-Level Ellipsis Tokenizer & Term Splitter
// ---------------------------------------------------------------------------

fn find_top_level_ellipsis(s: &str) -> Option<(usize, usize)> {
    let mut paren = 0usize;
    let mut bracket = 0usize;
    let mut brace = 0usize;
    let bytes = s.as_bytes();
    let mut i = 0usize;
    let mut found: Option<(usize, usize)> = None;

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
            let tok_len = if rest.starts_with(r"\cdots") {
                Some(6)
            } else if rest.starts_with(r"\ldots") {
                Some(6)
            } else if rest.starts_with(r"\dots") {
                Some(5)
            } else if rest.starts_with("...") {
                Some(3)
            } else if rest.starts_with('…') {
                Some('…'.len_utf8())
            } else {
                None
            };
            if let Some(len) = tok_len {
                if found.is_some() {
                    // Reject ambiguous multiple ellipses
                    return None;
                }
                found = Some((i, i + len));
                i += len;
                continue;
            }
        }
        i += ch.len_utf8();
    }
    found
}

fn parse_ellipsis_series(input: &str) -> Option<ParsedEllipsis> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return None;
    }
    // Never collide with `jika(...)`, equations, inequalities, systems, or calculus queries.
    let lower = trimmed.to_ascii_lowercase();
    if lower.starts_with("jika")
        || trimmed.contains('=')
        || trimmed.contains(';')
        || trimmed.contains('<')
        || trimmed.contains('>')
        || trimmed.contains(r"\int")
        || trimmed.contains(r"\lim")
        || trimmed.contains(r"\sum")
    {
        return None;
    }

    let (start, end) = find_top_level_ellipsis(trimmed)?;
    let left_raw = trimmed[..start].trim();
    let right_raw = trimmed[end..].trim();
    if left_raw.is_empty() || right_raw.is_empty() {
        return None;
    }

    // Must have an additive connector (`+` or `-`) before and after the ellipsis.
    let left_body = left_raw
        .strip_suffix('+')
        .or_else(|| left_raw.strip_suffix('-'))
        .map(str::trim)?;
    let right_neg = right_raw.starts_with('-') || right_raw.starts_with('−');
    let right_body = if let Some(rest) = right_raw.strip_prefix('+') {
        rest.trim().to_string()
    } else if let Some(rest) = right_raw.strip_prefix('-').or_else(|| right_raw.strip_prefix('−')) {
        format!("-({})", rest.trim())
    } else {
        return None;
    };
    if left_body.is_empty() || right_body.is_empty() {
        return None;
    }
    let _ = right_neg;

    let left_terms = split_additive_terms(left_body);
    if left_terms.len() < 2 || left_terms.len() > 6 {
        return None;
    }
    let right_terms = split_additive_terms(&right_body);
    if right_terms.len() != 1 {
        return None;
    }

    Some(ParsedEllipsis {
        left_terms,
        last_term: right_terms.into_iter().next()?,
    })
}

/// Splits an additive expression into signed term strings at top-level `+` and `-`.
fn split_additive_terms(s: &str) -> Vec<String> {
    let mut terms = Vec::new();
    let mut paren = 0usize;
    let mut bracket = 0usize;
    let mut brace = 0usize;
    let mut start = 0usize;
    let mut neg_next = false;

    let chars: Vec<(usize, char)> = s.char_indices().collect();
    for (idx_pos, &(byte_idx, ch)) in chars.iter().enumerate() {
        match ch {
            '(' => paren += 1,
            ')' => paren = paren.saturating_sub(1),
            '[' => bracket += 1,
            ']' => bracket = bracket.saturating_sub(1),
            '{' => brace += 1,
            '}' => brace = brace.saturating_sub(1),
            '+' | '-' | '−' if paren == 0 && bracket == 0 && brace == 0 => {
                // Skip leading sign at very beginning of expression or immediately after another operator
                if idx_pos == 0 {
                    if ch != '+' {
                        neg_next = true;
                        start = byte_idx + ch.len_utf8();
                    } else {
                        start = byte_idx + 1;
                    }
                    continue;
                }
                let seg = s[start..byte_idx].trim();
                if !seg.is_empty() {
                    let term = if neg_next {
                        format!("-({seg})")
                    } else {
                        seg.to_string()
                    };
                    terms.push(term);
                }
                neg_next = ch != '+';
                start = byte_idx + ch.len_utf8();
            }
            _ => {}
        }
    }

    let tail = s[start..].trim();
    if !tail.is_empty() {
        let term = if neg_next {
            format!("-({tail})")
        } else {
            tail.to_string()
        };
        terms.push(term);
    }
    terms
}

fn format_term_list_latex(terms: &[String]) -> String {
    let mut out = String::new();
    for (i, t) in terms.iter().enumerate() {
        if i == 0 {
            out.push_str(&term_to_latex_signed(t, false));
        } else {
            out.push(' ');
            out.push_str(&term_to_latex_signed(t, true));
        }
    }
    out
}

fn term_to_latex_signed(term: &str, with_leading_plus: bool) -> String {
    let clean = sanitize_latex_decorations(term);
    let trimmed = clean.trim();
    if let Some(rest) = trimmed.strip_prefix("-(").and_then(|r| r.strip_suffix(')')) {
        let inner = crate::expr::expr_str_to_latex(rest);
        if with_leading_plus {
            format!("- {inner}")
        } else {
            format!("-{inner}")
        }
    } else if let Some(rest) = trimmed.strip_prefix('-') {
        let inner = crate::expr::expr_str_to_latex(rest.trim());
        if with_leading_plus {
            format!("- {inner}")
        } else {
            format!("-{inner}")
        }
    } else {
        let inner = crate::expr::expr_str_to_latex(trimmed);
        if with_leading_plus {
            format!("+ {inner}")
        } else {
            inner
        }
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

// ---------------------------------------------------------------------------
// 1. Telescopic Fraction Series: c / (a * b)
// ---------------------------------------------------------------------------

struct TelescopicTerm {
    num: RBig,
    f1: RBig,
    f2: RBig,
}

fn extract_telescopic_term(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<TelescopicTerm> {
    let (sign, inner) = match expr {
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: e,
        } => (RBig::from(-1), e.as_ref()),
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: e,
        } => (RBig::ONE, e.as_ref()),
        other => (RBig::ONE, other),
    };
    let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = inner
    else {
        return None;
    };
    let ExactValue::Rational(num_raw) = left.eval(env).ok()? else {
        return None;
    };
    let Expr::Binary {
        op: BinaryOp::Mul,
        left: d1,
        right: d2,
    } = right.as_ref()
    else {
        return None;
    };
    let ExactValue::Rational(a) = d1.eval(env).ok()? else {
        return None;
    };
    let ExactValue::Rational(b) = d2.eval(env).ok()? else {
        return None;
    };
    if a.is_zero() || b.is_zero() || b <= a {
        return None;
    }
    Some(TelescopicTerm {
        num: sign * num_raw,
        f1: a,
        f2: b,
    })
}

fn try_solve_telescopic(
    left_asts: &[Expr],
    last_ast: &Expr,
    expr_latex: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<EllipsisSeriesEval> {
    let mut terms = Vec::with_capacity(left_asts.len());
    for ast in left_asts {
        terms.push(extract_telescopic_term(ast, env)?);
    }
    let last = extract_telescopic_term(last_ast, env)?;

    let c = &terms[0].num;
    let d = &terms[0].f2 - &terms[0].f1;
    if c.is_zero() || d <= RBig::ZERO {
        return None;
    }
    for (i, t) in terms.iter().enumerate() {
        if &t.num != c || (&t.f2 - &t.f1) != d {
            return None;
        }
        if i > 0 && t.f1 != terms[i - 1].f2 {
            return None;
        }
    }
    if &last.num != c || (&last.f2 - &last.f1) != d {
        return None;
    }

    // Verify `(last.f1 - terms[0].f1) / d` is an integer >= 1
    let span = &last.f1 - &terms[0].f1;
    let q = &span / &d;
    if !q.denominator().is_one() || q <= RBig::ZERO {
        return None;
    }

    let a1 = &terms[0].f1;
    let b1 = &terms[0].f2;
    let a2 = &terms[1].f1;
    let b2 = &terms[1].f2;
    let am = &last.f1;
    let bm = &last.f2;

    let inv_a1 = RBig::ONE / a1;
    let inv_bm = RBig::ONE / bm;
    let diff_inv = &inv_a1 - &inv_bm;
    let factor = c / &d;
    let sum_r = &factor * &diff_inv;
    let ans = ExactValue::Rational(sum_r);

    let c_tex = ExactValue::Rational(c.clone()).to_latex();
    let d_tex = ExactValue::Rational(d.clone()).to_latex();
    let a1_tex = ExactValue::Rational(a1.clone()).to_latex();
    let b1_tex = ExactValue::Rational(b1.clone()).to_latex();
    let a2_tex = ExactValue::Rational(a2.clone()).to_latex();
    let b2_tex = ExactValue::Rational(b2.clone()).to_latex();
    let am_tex = ExactValue::Rational(am.clone()).to_latex();
    let bm_tex = ExactValue::Rational(bm.clone()).to_latex();
    let factor_tex = ExactValue::Rational(factor.clone()).to_latex();

    let factor_prefix = if factor == RBig::ONE {
        String::new()
    } else {
        factor_tex.clone()
    };

    let decomp_sub = vec![
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Cek identitas pecahan parsial: selisih dua faktor penyebut selalu ${d_tex}$."),
            format!(r"\frac{{{c_tex}}}{{k(k + {d_tex})}}"),
            format!(r"{factor_prefix}\left(\frac{{1}}{{k}} - \frac{{1}}{{k + {d_tex}}}\right)"),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!(r"Suku $-\frac{{1}}{{{b1_tex}}}$ dari suku pertama langsung saling menghapus dengan $+\frac{{1}}{{{a2_tex}}}$ dari suku kedua, dan seterusnya hingga suku terakhir."),
            format!(r"\left(\frac{{1}}{{{a1_tex}}} - \frac{{1}}{{{b1_tex}}}\right) + \left(\frac{{1}}{{{a2_tex}}} - \frac{{1}}{{{b2_tex}}}\right) + \dots + \left(\frac{{1}}{{{am_tex}}} - \frac{{1}}{{{bm_tex}}}\right)"),
            format!(r"\frac{{1}}{{{a1_tex}}} - \frac{{1}}{{{bm_tex}}}"),
            Vec::new(),
        ),
    ];

    let steps = vec![
        make_step(
            LinearStepKind::Initial,
            "Kenali pola deret pecahan teleskopik dengan penyebut berurutan.".to_string(),
            "S".to_string(),
            expr_latex.to_string(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Pecah setiap suku menjadi selisih dua pecahan agar suku-suku di tengah saling mencoret.".to_string(),
            "S".to_string(),
            format!(r"{factor_prefix}\left(\frac{{1}}{{{a1_tex}}} - \frac{{1}}{{{b1_tex}}} + \frac{{1}}{{{a2_tex}}} - \frac{{1}}{{{b2_tex}}} + \dots + \frac{{1}}{{{am_tex}}} - \frac{{1}}{{{bm_tex}}}\right)"),
            decomp_sub,
        ),
        make_step(
            LinearStepKind::MoveConstantTerm,
            "Setelah seluruh suku tengah habis, hanya tersisa pecahan paling awal dan paling akhir.".to_string(),
            "S".to_string(),
            format!(r"{factor_prefix}\left(\frac{{1}}{{{a1_tex}}} - \frac{{1}}{{{bm_tex}}}\right)"),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::Conclude,
            "Hitung selisih kedua pecahan tersisa secara eksak.".to_string(),
            "S".to_string(),
            ans.to_latex(),
            Vec::new(),
        ),
    ];

    Some(EllipsisSeriesEval {
        expr_latex: expr_latex.to_string(),
        display: ans.to_string(),
        summary_latex: format!("S = {}", ans.to_latex()),
        answer: ans,
        method_title: "Deret Teleskopik (Saling Mencoret)".to_string(),
        steps,
    })
}

// ---------------------------------------------------------------------------
// 2. Arithmetic Series (Gauss Pairing)
// ---------------------------------------------------------------------------

fn try_solve_arithmetic(
    left: &[RBig],
    last: &RBig,
    expr_latex: &str,
) -> Result<Option<EllipsisSeriesEval>, MathError> {
    let u1 = &left[0];
    let u2 = &left[1];
    let b = u2 - u1;
    if b.is_zero() {
        return Ok(None);
    }
    for i in 2..left.len() {
        if (&left[i] - &left[i - 1]) != b {
            return Ok(None);
        }
    }

    // Arithmetic difference matches all initial terms. Now validate terminal term `last`.
    let diff_total = last - u1;
    let steps_count = &diff_total / &b;
    if !steps_count.denominator().is_one() || steps_count < RBig::from(2) {
        return Err(MathError::InvalidStepInput(format!(
            "Suku terakhir ({}) tidak jatuh pada pola aritmetika dengan suku awal {} dan beda {}.",
            ExactValue::Rational(last.clone()),
            ExactValue::Rational(u1.clone()),
            ExactValue::Rational(b),
        )));
    }
    let n_ibig: IBig = steps_count.numerator().clone() + IBig::ONE;
    let n_r = RBig::from(n_ibig.clone());
    let pair_sum = u1 + last;
    let sn_r = (&pair_sum * &n_r) / RBig::from(2);
    let ans = ExactValue::Rational(sn_r);

    let u1_tex = ExactValue::Rational(u1.clone()).to_latex();
    let u1_sub_tex = if u1 < &RBig::ZERO {
        format!(r"\left({u1_tex}\right)")
    } else {
        u1_tex.clone()
    };
    let u2_tex = ExactValue::Rational(u2.clone()).to_latex();
    let un_tex = ExactValue::Rational(last.clone()).to_latex();
    let b_tex = ExactValue::Rational(b.clone()).to_latex();
    let n_tex = n_ibig.to_string();
    let pair_tex = ExactValue::Rational(pair_sum.clone()).to_latex();

    let steps = vec![
        make_step(
            LinearStepKind::Initial,
            format!("Amati deret aritmetika dengan suku awal $u_1 = {u1_tex}$ dan suku akhir $u_n = {un_tex}$."),
            "S_n".to_string(),
            expr_latex.to_string(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Cari beda antar suku yang berurutan: $b = {u2_tex} - {u1_sub_tex} = {b_tex}$."),
            "b".to_string(),
            b_tex.clone(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::MoveVariableTerm,
            format!("Hitung banyak suku $n$ memakai rumus $n = \\frac{{u_n - u_1}}{{b}} + 1$."),
            "n".to_string(),
            format!(r"\frac{{{un_tex} - {u1_sub_tex}}}{{{b_tex}}} + 1 = {n_tex}"),
            vec![make_step(
                LinearStepKind::DivideByCoefficient,
                "Jangan lupa tambah $1$ karena suku pertama dan suku terakhir sama-sama ikut dihitung.".to_string(),
                r"\frac{u_n - u_1}{b} + 1".to_string(),
                format!(r"{} + 1 = {n_tex}", ExactValue::Rational(steps_count).to_latex()),
                Vec::new(),
            )],
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Pasangkan ujung kiri dan kanan (Metode Gauss): setiap pasangan bernilai sama.".to_string(),
            format!("S_{{{n_tex}}}"),
            format!(r"\frac{{{u1_tex} + {un_tex}}}{{2}} \cdot {n_tex} = \frac{{{pair_tex}}}{{2}} \cdot {n_tex}"),
            vec![make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Jumlah tiap pasangan ujung adalah ${u1_tex} + {un_tex} = {pair_tex}$, lalu dikalikan $\\frac{{{n_tex}}}{{2}}$ pasangan."),
                format!(r"\frac{{{pair_tex} \cdot {n_tex}}}{{2}}"),
                ans.to_latex(),
                Vec::new(),
            )],
        ),
        make_step(
            LinearStepKind::Conclude,
            "Jumlah seluruh deret aritmetika diperoleh secara eksak.".to_string(),
            format!("S_{{{n_tex}}}"),
            ans.to_latex(),
            Vec::new(),
        ),
    ];

    Ok(Some(EllipsisSeriesEval {
        expr_latex: expr_latex.to_string(),
        display: ans.to_string(),
        summary_latex: format!("S_{{{n_tex}}} = {}", ans.to_latex()),
        answer: ans,
        method_title: "Deret Aritmetika (Metode Gauss)".to_string(),
        steps,
    }))
}

// ---------------------------------------------------------------------------
// 3. Geometric Series
// ---------------------------------------------------------------------------

fn try_solve_geometric(
    left: &[RBig],
    last: &RBig,
    expr_latex: &str,
) -> Result<Option<EllipsisSeriesEval>, MathError> {
    let u1 = &left[0];
    let u2 = &left[1];
    if u1.is_zero() || u2.is_zero() {
        return Ok(None);
    }
    let r = u2 / u1;
    if r.is_zero() || r == RBig::ONE {
        return Ok(None);
    }
    for i in 2..left.len() {
        if (&left[i - 1] * &r) != left[i] {
            return Ok(None);
        }
    }

    // Find exact integer exponent k >= 2 such that u1 * r^k == last (so n = k + 1).
    let mut cur = u1.clone();
    let mut found_n: Option<usize> = None;
    for step in 1..=MAX_GEOM_TERMS {
        cur = &cur * &r;
        if cur == *last && step >= 2 {
            found_n = Some(step + 1);
            break;
        }
        // Guard exact rational growth against OOM on huge exponents
        if cur.numerator().bit_len() > 2_048 || cur.denominator().bit_len() > 2_048 {
            return Err(MathError::ResourceLimitExceeded(
                "Pangkat deret geometri terlalu besar untuk dihitung eksak secara aman.".to_string(),
            ));
        }
    }

    let Some(n) = found_n else {
        return Err(MathError::InvalidStepInput(format!(
            "Suku terakhir ({}) tidak cocok dengan pola geometri bersuku awal {} dan rasio {} (dalam batas {MAX_GEOM_TERMS} suku).",
            ExactValue::Rational(last.clone()),
            ExactValue::Rational(u1.clone()),
            ExactValue::Rational(r),
        )));
    };

    // r^n = (last / u1) * r
    let r_pow_n = (last / u1) * &r;
    let sn_r = (u1 * (&r_pow_n - RBig::ONE)) / (&r - RBig::ONE);
    let ans = ExactValue::Rational(sn_r);

    let u1_tex = ExactValue::Rational(u1.clone()).to_latex();
    let u2_tex = ExactValue::Rational(u2.clone()).to_latex();
    let un_tex = ExactValue::Rational(last.clone()).to_latex();
    let r_tex = ExactValue::Rational(r.clone()).to_latex();
    let r_pow_n_tex = ExactValue::Rational(r_pow_n.clone()).to_latex();
    let r_paren = if r < RBig::ZERO || !r.denominator().is_one() {
        format!(r"\left({r_tex}\right)")
    } else {
        r_tex.clone()
    };

    let steps = vec![
        make_step(
            LinearStepKind::Initial,
            format!("Kenali deret geometri dengan suku awal $u_1 = {u1_tex}$ dan suku akhir $u_n = {un_tex}$."),
            "S_n".to_string(),
            expr_latex.to_string(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Hitung rasio tetap antar suku: $r = \\frac{{{u2_tex}}}{{{u1_tex}}} = {r_tex}$."),
            "r".to_string(),
            r_tex.clone(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::MoveVariableTerm,
            format!("Cari banyak suku $n$ dari $u_1 \\cdot r^{{n - 1}} = {un_tex}$, diperoleh $n = {n}$."),
            "n".to_string(),
            n.to_string(),
            vec![make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Cek pangkat: ${u1_tex} \\cdot {r_paren}^{{{}}} = {un_tex}$, sehingga $n - 1 = {}$ dan $n = {n}$.", n - 1, n - 1),
                format!(r"{u1_tex} \cdot {r_paren}^{{{}}}", n - 1),
                un_tex,
                Vec::new(),
            )],
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Gunakan rumus jumlah deret geometri $S_n = u_1 \\cdot \\frac{{r^n - 1}}{{r - 1}}$."),
            format!("S_{{{n}}}"),
            format!(r"{u1_tex} \cdot \frac{{{r_paren}^{{{n}}} - 1}}{{{r_tex} - 1}} = {u1_tex} \cdot \frac{{{r_pow_n_tex} - 1}}{{{r_tex} - 1}}"),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::Conclude,
            "Sederhanakan untuk mendapatkan jumlah deret geometri secara eksak.".to_string(),
            format!("S_{{{n}}}"),
            ans.to_latex(),
            Vec::new(),
        ),
    ];

    Ok(Some(EllipsisSeriesEval {
        expr_latex: expr_latex.to_string(),
        display: ans.to_string(),
        summary_latex: format!("S_{{{n}}} = {}", ans.to_latex()),
        answer: ans,
        method_title: "Deret Geometri (Rasio Tetap)".to_string(),
        steps,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_only_explicit_ellipsis_series() {
        assert!(is_ellipsis_series_str("2018 + 2019 + 2020 + ... + 2048"));
        assert!(is_ellipsis_series_str(r"2 + 4 + 8 + \dots + 1024"));
        assert!(is_ellipsis_series_str("1/(1*2) + 1/(2*3) + … + 1/(99*100)"));
        assert!(!is_ellipsis_series_str("2018 + 2019 + 2020"));
        assert!(!is_ellipsis_series_str("jika(x + 1/x = 4, x^2 + 1/x^2)"));
    }

    #[test]
    fn solves_gauss_arithmetic_series_exact() {
        let env = BTreeMap::new();
        let res = eval_ellipsis_series_str("2018 + 2019 + 2020 + ... + 2048", &env).unwrap();
        assert_eq!(res.answer, ExactValue::from_int(63_023));
        assert!(res.summary_latex.contains("S_{31}"));

        // Negative difference: 20 + 17 + 14 + ... + (-1) -> b = -3, n = 8, S = (19/2)*8 = 76
        let neg = eval_ellipsis_series_str("20 + 17 + 14 + ... + (-1)", &env).unwrap();
        assert_eq!(neg.answer, ExactValue::from_int(76));

        // Fractional difference: 1/2 + 1 + 3/2 + ... + 5 -> b = 1/2, n = 10, S = (11/2)/2 * 10 = 55/2
        let frac = eval_ellipsis_series_str("1/2 + 1 + 3/2 + ... + 5", &env).unwrap();
        assert_eq!(frac.answer, ExactValue::from_ratio(55, 2).unwrap());
    }

    #[test]
    fn solves_geometric_series_exact() {
        let env = BTreeMap::new();
        let res = eval_ellipsis_series_str("2 + 4 + 8 + ... + 1024", &env).unwrap();
        assert_eq!(res.answer, ExactValue::from_int(2_046));
        assert!(res.summary_latex.contains("S_{10}"));

        // Alternating sign ratio r = -2: 1 - 2 + 4 + ... + (-32) -> n = 6, S = (1 * ((-2)^6 - 1)) / (-3) = -21
        let alt = eval_ellipsis_series_str("1 - 2 + 4 + ... + (-32)", &env).unwrap();
        assert_eq!(alt.answer, ExactValue::from_int(-21));
    }

    #[test]
    fn solves_telescopic_fraction_series_plain_and_latex() {
        let env = BTreeMap::new();
        let plain = eval_ellipsis_series_str("1/(1*2) + 1/(2*3) + ... + 1/(99*100)", &env).unwrap();
        assert_eq!(plain.answer, ExactValue::from_ratio(99, 100).unwrap());

        let latex = eval_ellipsis_series_str(
            r"\frac{1}{1 \cdot 2} + \frac{1}{2 \cdot 3} + \dots + \frac{1}{99 \cdot 100}",
            &env,
        )
        .unwrap();
        assert_eq!(latex.answer, ExactValue::from_ratio(99, 100).unwrap());

        // Gap d = 2: 1/(1*3) + 1/(3*5) + ... + 1/(9*11) = 1/2 * (1 - 1/11) = 5/11
        let gap2 = eval_ellipsis_series_str("1/(1*3) + 1/(3*5) + ... + 1/(9*11)", &env).unwrap();
        assert_eq!(gap2.answer, ExactValue::from_ratio(5, 11).unwrap());

        // Gap d = 2 up to 99*101: 1/(1*3) + 1/(3*5) + ... + 1/(99*101) = 50/101
        let gap2_big =
            eval_ellipsis_series_str("1/(1*3) + 1/(3*5) + ... + 1/(99*101)", &env).unwrap();
        assert_eq!(gap2_big.answer, ExactValue::from_ratio(50, 101).unwrap());
        assert_eq!(gap2_big.answer.to_latex(), r"\frac{50}{101}");
    }

    #[test]
    fn solves_decreasing_arithmetic_and_rejects_misaligned_geometric() {
        let env = BTreeMap::new();
        // Decreasing arithmetic: 100 + 98 + 96 + ... + 2 = 2550
        let dec = eval_ellipsis_series_str("100 + 98 + 96 + ... + 2", &env).unwrap();
        assert_eq!(dec.answer, ExactValue::from_int(2_550));
        assert!(dec.summary_latex.contains("S_{50}"));

        // Misaligned geometric: 2 + 4 + 8 + ... + 100 must fail cleanly
        assert!(eval_ellipsis_series_str("2 + 4 + 8 + ... + 100", &env).is_err());
    }

    #[test]
    fn rejects_inconsistent_patterns_cleanly() {
        let env = BTreeMap::new();
        // Arithmetic step 2 cannot land on 9 from 2
        assert!(eval_ellipsis_series_str("2 + 4 + 6 + ... + 9", &env).is_err());
        // Neither arithmetic nor geometric
        assert!(eval_ellipsis_series_str("1 + 2 + 5 + ... + 20", &env).is_err());
    }
}
