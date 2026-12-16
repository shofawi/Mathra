//! Pure-Rust Human-Friendly Calculation Methods & Visual Traces for Mathra:
//!   1. Horner's Method (`horner`): synthetic polynomial division & evaluation P(k)
//!   2. Pascal's Triangle (`pascal`): binomial expansion (u ± v)^n
//!   3. Absolute Value Number-Line Distance (`abs_rel`): |ax + b| = r and <, <=, >, >=
//!   4. Gauss Pairing & Jump Ladder (`sequence`): arithmetic & geometric sequences/series
//!   5. Propositional Logic Truth Table (`truth_table`): ∧, ∨, ¬, ⊕, →, ↔ & De Morgan

use std::collections::BTreeSet;

use dashu::base::Abs;
use dashu::integer::IBig;
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::elementary::{
    ClockAngleVisualTrace, LatticeMulVisualTrace, PieChartVisualTrace, RatioScaleVisualTrace,
    eval_clock_angle_str, eval_lattice_call_str, eval_pie_chart_str, eval_ratio_scale_str,
    is_clock_angle_expr_str, is_elementary_direct_expr_str, is_lattice_call_expr_str,
    is_pie_chart_expr_str, is_ratio_scale_expr_str,
};
use crate::error::MathError;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::junior_high::{
    CircleSimilarityVisualTrace, GeoTransformVisualTrace, VennVisualTrace,
    eval_circle_similarity_str, eval_geo_transform_str, eval_venn_str,
    is_circle_similarity_expr_str, is_geo_transform_expr_str, is_junior_high_direct_expr_str,
    is_venn_expr_str,
};
use crate::senior_high::{
    ComplexArgandVisualTrace, FuncCompInvVisualTrace, LinearProgVisualTrace,
    ProbBayesBinomVisualTrace, eval_complex_str, eval_func_comp_inv_str, eval_linear_prog_str,
    eval_prob_bayes_binom_str, is_complex_expr_str, is_func_comp_inv_expr_str,
    is_linear_prog_expr_str, is_prob_bayes_binom_expr_str, is_senior_high_direct_expr_str,
};
use crate::steps::{LinearStep, LinearStepKind};

// ============================================================================
// Structured Visual Trace Types (shared across Rust -> IPC -> Frontend SVG)
// ============================================================================

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct HornerVisualTrace {
    pub var: String,
    pub k_str: String,
    pub dividend_latex: String,
    pub divisor_latex: String,
    pub coeffs: Vec<String>,
    pub products: Vec<String>,
    pub results: Vec<String>,
    pub quotient_latex: String,
    pub remainder_str: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PascalTermItem {
    pub coeff: String,
    pub u_pow: u32,
    pub v_pow: u32,
    pub term_latex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PascalVisualTrace {
    pub n: u32,
    pub u_latex: String,
    pub v_latex: String,
    pub is_minus: bool,
    pub rows: Vec<Vec<String>>,
    pub terms: Vec<PascalTermItem>,
    pub expanded_latex: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct AbsVisualTrace {
    pub var: String,
    pub op: String,
    pub center_str: String,
    pub center_f64: f64,
    pub radius_str: String,
    pub radius_f64: f64,
    pub left_str: String,
    pub left_f64: f64,
    pub right_str: String,
    pub right_f64: f64,
    /// `"points"` | `"inside"` | `"outside"` | `"single"` | `"none"` | `"all"`
    pub region_mode: String,
    pub closed: bool,
    pub solution_latex: String,
    pub solution_display: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SequenceVisualTrace {
    /// `"arithmetic"` | `"geometric"`
    pub seq_kind: String,
    pub first_str: String,
    pub step_str: String,
    pub n: u32,
    pub terms: Vec<String>,
    pub un_str: String,
    pub sn_str: String,
    pub pair_sum_str: Option<String>,
    pub gauss_pairs: Vec<(String, String)>,
    pub inf_sum_str: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TruthTableVisualTrace {
    pub vars: Vec<String>,
    pub headers: Vec<String>,
    pub rows: Vec<Vec<bool>>,
    /// `"Tautologi"` | `"Kontradiksi"` | `"Kontingensi"`
    pub classification: String,
    pub true_count: usize,
    pub total_rows: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum HumanVisualTrace {
    Horner(HornerVisualTrace),
    Pascal(PascalVisualTrace),
    AbsDistance(AbsVisualTrace),
    SequenceGauss(SequenceVisualTrace),
    TruthTable(TruthTableVisualTrace),
    RatioScale(RatioScaleVisualTrace),
    ClockAngle(ClockAngleVisualTrace),
    LatticeMul(LatticeMulVisualTrace),
    PieChart(PieChartVisualTrace),
    VennDiagram(VennVisualTrace),
    GeoTransform(GeoTransformVisualTrace),
    CircleSimilarity(CircleSimilarityVisualTrace),
    LinearProg(LinearProgVisualTrace),
    FuncCompInv(FuncCompInvVisualTrace),
    ComplexArgand(ComplexArgandVisualTrace),
    ProbBayesBinom(ProbBayesBinomVisualTrace),
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct HumanMethodEval {
    pub method_id: String,
    pub method_title: String,
    pub expr_latex: String,
    pub display: String,
    pub summary_latex: String,
    pub visual: HumanVisualTrace,
    pub steps: Vec<LinearStep>,
}

// ============================================================================
// Helpers: RBig formatting & Polynomial extraction
// ============================================================================

fn fmt_rbig(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
}

fn fmt_rbig_latex(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        let neg = *r < RBig::ZERO;
        let num = r.numerator().abs();
        let den = r.denominator();
        if neg {
            format!(r"-\frac{{{num}}}{{{den}}}")
        } else {
            format!(r"\frac{{{num}}}{{{den}}}")
        }
    }
}

fn rbig_to_f64(r: &RBig) -> f64 {
    let n: f64 = r.numerator().to_string().parse().unwrap_or(0.0);
    let d: f64 = r.denominator().to_string().parse().unwrap_or(1.0);
    if d == 0.0 { 0.0 } else { n / d }
}

fn parse_rbig_token(s: &str) -> Result<RBig, MathError> {
    let t = s.trim();
    if let Some((a, b)) = t.split_once('/') {
        let n = IBig::from_str_radix(a.trim(), 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{t}`")))?;
        let d = IBig::from_str_radix(b.trim(), 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Penyebut tidak valid: `{t}`")))?;
        if d.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        return Ok(RBig::from_parts_signed(n, d));
    }
    if let Some((int_p, frac_p)) = t.split_once('.') {
        let neg = int_p.starts_with('-');
        let int_clean = int_p.trim_start_matches(['-', '+']);
        let digits = format!("{int_clean}{frac_p}");
        let n_abs = IBig::from_str_radix(&digits, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Desimal tidak valid: `{t}`")))?;
        let n = if neg { -n_abs } else { n_abs };
        let den = IBig::from(10u32).pow(frac_p.len());
        return Ok(RBig::from_parts_signed(n, den));
    }
    let n = IBig::from_str_radix(t, 10)
        .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{t}`")))?;
    Ok(RBig::from(n))
}

/// Extracts exact polynomial coefficients `[c_0, c_1, ..., c_d]` (ascending degree) in variable `var`.
fn extract_poly_asc(expr: &Expr, var: &str) -> Option<Vec<RBig>> {
    match expr {
        Expr::Literal(v) => {
            if let crate::ExactValue::Rational(r) = v {
                Some(vec![r.clone()])
            } else {
                None
            }
        }
        Expr::Var(name) => {
            if name == var {
                Some(vec![RBig::ZERO, RBig::ONE])
            } else {
                None
            }
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let mut p = extract_poly_asc(inner, var)?;
            for c in &mut p {
                *c = -c.clone();
            }
            Some(p)
        }
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => extract_poly_asc(inner, var),
        Expr::Binary { op, left, right } => {
            let a = extract_poly_asc(left, var)?;
            let b = extract_poly_asc(right, var)?;
            match op {
                BinaryOp::Add => Some(poly_add(&a, &b)),
                BinaryOp::Sub => Some(poly_sub(&a, &b)),
                BinaryOp::Mul => {
                    let out = poly_mul(&a, &b);
                    if out.len() > 10 { None } else { Some(out) }
                }
                BinaryOp::Pow => {
                    if b.len() == 1 && b[0].denominator().is_one() {
                        let exp = i32::try_from(b[0].numerator()).ok()?;
                        if !(0..=8).contains(&exp) {
                            return None;
                        }
                        let mut acc = vec![RBig::ONE];
                        for _ in 0..exp {
                            acc = poly_mul(&acc, &a);
                            if acc.len() > 10 {
                                return None;
                            }
                        }
                        Some(acc)
                    } else {
                        None
                    }
                }
                BinaryOp::Div => {
                    if b.len() == 1 && !b[0].is_zero() {
                        Some(a.into_iter().map(|c| c / &b[0]).collect())
                    } else {
                        None
                    }
                }
            }
        }
        _ => None,
    }
}

fn poly_trim(mut p: Vec<RBig>) -> Vec<RBig> {
    while p.len() > 1 && p.last().is_some_and(RBig::is_zero) {
        p.pop();
    }
    p
}

fn poly_add(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let n = a.len().max(b.len());
    let mut out = vec![RBig::ZERO; n];
    for i in 0..n {
        if i < a.len() {
            out[i] += &a[i];
        }
        if i < b.len() {
            out[i] += &b[i];
        }
    }
    poly_trim(out)
}

fn poly_sub(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let n = a.len().max(b.len());
    let mut out = vec![RBig::ZERO; n];
    for i in 0..n {
        if i < a.len() {
            out[i] += &a[i];
        }
        if i < b.len() {
            out[i] -= &b[i];
        }
    }
    poly_trim(out)
}

fn poly_mul(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let mut out = vec![RBig::ZERO; a.len() + b.len() - 1];
    for (i, ca) in a.iter().enumerate() {
        for (j, cb) in b.iter().enumerate() {
            out[i + j] += ca * cb;
        }
    }
    poly_trim(out)
}

fn format_poly_desc_latex(coeffs_desc: &[RBig], var: &str) -> String {
    let deg = coeffs_desc.len().saturating_sub(1);
    let mut parts: Vec<String> = Vec::new();
    for (idx, c) in coeffs_desc.iter().enumerate() {
        if c.is_zero() {
            continue;
        }
        let p = deg - idx;
        let neg = *c < RBig::ZERO;
        let abs_c = c.clone().abs();
        let coeff_str = if p > 0 && abs_c == RBig::ONE {
            String::new()
        } else {
            fmt_rbig_latex(&abs_c)
        };
        let var_str = match p {
            0 => String::new(),
            1 => var.to_string(),
            _ => format!("{var}^{{{p}}}"),
        };
        let body = format!("{coeff_str}{var_str}");
        if parts.is_empty() {
            parts.push(if neg { format!("-{body}") } else { body });
        } else {
            parts.push(if neg {
                format!(" - {body}")
            } else {
                format!(" + {body}")
            });
        }
    }
    if parts.is_empty() {
        "0".to_string()
    } else {
        parts.concat()
    }
}

// ============================================================================
// 1. HORNER'S METHOD (Synthetic Polynomial Division & Evaluation)
// ============================================================================

/// Detects `(P(x)) / (x - k)` or explicit `horner(P(x), k)`.
#[must_use]
pub fn is_horner_query(input: &str) -> bool {
    let cleaned = sanitize_latex_decorations(input);
    let trimmed = cleaned.trim();
    if trimmed.to_ascii_lowercase().starts_with("horner(") && trimmed.ends_with(')') {
        return true;
    }
    extract_horner_parts(&cleaned).is_some()
}

/// Returns `true` ONLY for explicit `horner(...)` calls that board evaluation should claim directly.
#[must_use]
pub fn is_explicit_horner_str(input: &str) -> bool {
    let t = sanitize_latex_decorations(input);
    let l = t.trim().to_ascii_lowercase();
    l.starts_with("horner(") && l.ends_with(')')
}

fn extract_horner_parts(cleaned: &str) -> Option<(String, Vec<RBig>, RBig)> {
    let trimmed = cleaned.trim();
    if trimmed.to_ascii_lowercase().starts_with("horner(") && trimmed.ends_with(')') {
        let inner = &trimmed[7..trimmed.len() - 1];
        let (p_str, k_str) = inner.rsplit_once(',')?;
        let p_ast = parse_expr(p_str.trim()).ok()?;
        let vars = p_ast.referenced_vars();
        let var = vars.into_iter().next().unwrap_or_else(|| "x".to_string());
        let asc = extract_poly_asc(&p_ast, &var)?;
        if asc.len() < 2 {
            return None;
        }
        let k = parse_rbig_token(k_str.trim()).ok()?;
        let mut desc = asc;
        desc.reverse();
        return Some((var, desc, k));
    }

    let ast = parse_expr(trimmed).ok()?;
    let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = ast
    else {
        return None;
    };
    let vars = left.referenced_vars();
    if vars.len() != 1 {
        return None;
    }
    let var = vars.into_iter().next()?;
    let p_asc = extract_poly_asc(&left, &var)?;
    let d_asc = extract_poly_asc(&right, &var)?;
    // Divisor must be monic linear `x - k` (i.e. d_asc = [-k, 1]) and dividend degree >= 2
    if p_asc.len() < 3 || d_asc.len() != 2 || d_asc[1] != RBig::ONE {
        return None;
    }
    let k = -d_asc[0].clone();
    let mut desc = p_asc;
    desc.reverse();
    Some((var, desc, k))
}

pub fn eval_horner_str(input: &str) -> Result<HumanMethodEval, MathError> {
    let cleaned = sanitize_latex_decorations(input);
    let (var, coeffs_desc, k) = extract_horner_parts(&cleaned).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Metode Horner memerlukan bentuk polinomial dibagi (x - k) atau horner(P(x), k)."
                .to_string(),
        )
    })?;

    let n = coeffs_desc.len();
    let mut products: Vec<RBig> = vec![RBig::ZERO; n];
    let mut results: Vec<RBig> = vec![RBig::ZERO; n];
    results[0] = coeffs_desc[0].clone();
    for i in 1..n {
        products[i] = &results[i - 1] * &k;
        results[i] = &coeffs_desc[i] + &products[i];
    }

    let quotient_desc = &results[..n - 1];
    let remainder = results[n - 1].clone();
    let dividend_latex = format_poly_desc_latex(&coeffs_desc, &var);
    let divisor_latex = if k == RBig::ZERO {
        var.clone()
    } else if k > RBig::ZERO {
        format!("{var} - {}", fmt_rbig_latex(&k))
    } else {
        format!("{var} + {}", fmt_rbig_latex(&k.clone().abs()))
    };
    let quotient_latex = format_poly_desc_latex(quotient_desc, &var);
    let rem_str = fmt_rbig(&remainder);
    let rem_latex = fmt_rbig_latex(&remainder);
    let k_str = fmt_rbig(&k);

    let summary_latex = if remainder.is_zero() {
        quotient_latex.clone()
    } else {
        format!(r"{quotient_latex},\;\text{{sisa}}\;{rem_latex}")
    };
    let display = if remainder.is_zero() {
        format!("Hasil bagi: {quotient_latex} (sisa 0)")
    } else {
        format!("Hasil bagi: {quotient_latex}, sisa {rem_str}")
    };

    let k_latex = fmt_rbig_latex(&k);
    let rem_latex = fmt_rbig_latex(&remainder);
    let coeffs_joined = coeffs_desc
        .iter()
        .map(fmt_rbig_latex)
        .collect::<Vec<_>>()
        .join(r",\; ");
    let init_tex = format!(r"k = {k_latex},\;\; \text{{koefisien: }}\; {coeffs_joined}");
    let results_joined = results
        .iter()
        .map(fmt_rbig_latex)
        .collect::<Vec<_>>()
        .join(r",\; ");
    let results_tex = format!(r"\text{{Baris hasil: }}\; {results_joined}");

    let mut steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!(
                "Ambil akar pembagi ${divisor_latex} = 0 \\implies {var} = {k_latex}$, lalu tulis semua koefisien berurutan"
            ),
            left_latex: init_tex.clone(),
            right_latex: init_tex,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!(
                "Turunkan koefisien pertama ${}$, lalu ulangi: kalikan dengan ${k_latex}$ dan jumlahkan ke kolom berikutnya",
                fmt_rbig_latex(&coeffs_desc[0])
            ),
            left_latex: results_tex.clone(),
            right_latex: results_tex,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!(
                "Angka paling kanan adalah $\\text{{Sisa}} = {rem_latex}$ (sama dengan $P({k_latex})$), sisanya koefisien hasil bagi"
            ),
            left_latex: format!(r"Q({var})"),
            right_latex: summary_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];
    let _ = &mut steps;

    Ok(HumanMethodEval {
        method_id: "human_horner".into(),
        method_title: "Metode Horner (Pembagian Polinomial)".into(),
        expr_latex: format!(r"\frac{{{dividend_latex}}}{{{divisor_latex}}}"),
        display,
        summary_latex,
        visual: HumanVisualTrace::Horner(HornerVisualTrace {
            var,
            k_str,
            dividend_latex,
            divisor_latex,
            coeffs: coeffs_desc.iter().map(fmt_rbig).collect(),
            products: products
                .iter()
                .enumerate()
                .map(|(i, v)| if i == 0 { "—".into() } else { fmt_rbig(v) })
                .collect(),
            results: results.iter().map(fmt_rbig).collect(),
            quotient_latex,
            remainder_str: rem_str,
        }),
        steps,
    })
}

// ============================================================================
// 2. PASCAL'S TRIANGLE (Binomial Expansion `(u ± v)^n`)
// ============================================================================

fn extract_binomial_power(cleaned: &str) -> Option<(Expr, Expr, bool, u32)> {
    let ast = parse_expr(cleaned.trim()).ok()?;
    let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = ast
    else {
        return None;
    };
    let Expr::Literal(crate::ExactValue::Rational(exp_r)) = right.as_ref() else {
        return None;
    };
    if !exp_r.denominator().is_one() {
        return None;
    }
    let n = u32::try_from(exp_r.numerator()).ok()?;
    if !(2..=8).contains(&n) {
        return None;
    }
    match left.as_ref() {
        Expr::Binary {
            op: BinaryOp::Add,
            left: u,
            right: v,
        } => Some((u.as_ref().clone(), v.as_ref().clone(), false, n)),
        Expr::Binary {
            op: BinaryOp::Sub,
            left: u,
            right: v,
        } => Some((u.as_ref().clone(), v.as_ref().clone(), true, n)),
        _ => None,
    }
}

#[must_use]
pub fn is_pascal_binomial_query(input: &str) -> bool {
    let cleaned = sanitize_latex_decorations(input);
    extract_binomial_power(&cleaned).is_some()
}

fn pascal_rows_exact(n: u32) -> Vec<Vec<u64>> {
    let mut rows: Vec<Vec<u64>> = Vec::with_capacity((n + 1) as usize);
    for r in 0..=n as usize {
        let mut row = vec![1u64; r + 1];
        for j in 1..r {
            row[j] = rows[r - 1][j - 1] + rows[r - 1][j];
        }
        rows.push(row);
    }
    rows
}

fn fmt_factor_pow(expr_latex: &str, p: u32) -> String {
    if p == 0 {
        return String::new();
    }
    let needs_paren = expr_latex.len() > 1 && !expr_latex.chars().all(|c| c.is_ascii_alphanumeric());
    if p == 1 {
        if needs_paren {
            format!(r"({expr_latex})")
        } else {
            expr_latex.to_string()
        }
    } else if needs_paren {
        format!(r"({expr_latex})^{{{p}}}")
    } else {
        format!(r"{expr_latex}^{{{p}}}")
    }
}

pub fn eval_pascal_binomial_str(input: &str) -> Result<HumanMethodEval, MathError> {
    let cleaned = sanitize_latex_decorations(input);
    let (u, v, is_minus, n) = extract_binomial_power(&cleaned).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Ekspansi Segitiga Pascal memerlukan bentuk (u + v)^n dengan n = 2..8.".to_string(),
        )
    })?;

    let rows_u64 = pascal_rows_exact(n);
    let last_row = &rows_u64[n as usize];
    let u_latex = u.to_latex();
    let v_latex = v.to_latex();

    // If expression is a univariate polynomial in `x` (or any single var), also produce exact simplified polynomial!
    let all_vars: BTreeSet<String> = u
        .referenced_vars()
        .into_iter()
        .chain(v.referenced_vars())
        .collect();
    let simplified_poly = if all_vars.len() == 1 {
        let var = all_vars.iter().next().unwrap().clone();
        let ast = parse_expr(&cleaned).ok();
        ast.and_then(|a| extract_poly_asc(&a, &var)).map(|mut asc| {
            asc.reverse();
            format_poly_desc_latex(&asc, &var)
        })
    } else {
        None
    };

    let mut terms = Vec::new();
    let mut raw_parts = Vec::new();
    for (k_idx, &c) in last_row.iter().enumerate() {
        let k = k_idx as u32;
        let u_pow = n - k;
        let v_pow = k;
        let neg = is_minus && (k % 2 == 1);
        let up = fmt_factor_pow(&u_latex, u_pow);
        let vp = fmt_factor_pow(&v_latex, v_pow);
        let c_part = if c == 1 && (!up.is_empty() || !vp.is_empty()) {
            String::new()
        } else {
            format!("{c}")
        };
        let first_factor = if !up.is_empty() { &up } else { &vp };
        let first_is_implicit_safe = first_factor.starts_with(|ch: char| ch.is_ascii_alphabetic())
            || first_factor.starts_with(r"\left(");
        let sep = if !c_part.is_empty() && !first_factor.is_empty() && !first_is_implicit_safe {
            r"\cdot "
        } else {
            ""
        };
        let sep_uv = if !up.is_empty() && !vp.is_empty() {
            r"\cdot "
        } else {
            ""
        };
        let term_body = format!("{c_part}{sep}{up}{sep_uv}{vp}");
        let signed_term = if neg {
            format!("-{term_body}")
        } else {
            term_body.clone()
        };
        terms.push(PascalTermItem {
            coeff: c.to_string(),
            u_pow,
            v_pow,
            term_latex: signed_term,
        });
        if k_idx == 0 {
            raw_parts.push(if neg { format!("-{term_body}") } else { term_body });
        } else {
            raw_parts.push(if neg {
                format!(" - {term_body}")
            } else {
                format!(" + {term_body}")
            });
        }
    }

    let raw_expanded = raw_parts.concat();
    let expanded_latex = simplified_poly.unwrap_or_else(|| raw_expanded.clone());
    let op_sym = if is_minus { "-" } else { "+" };
    let expr_latex = format!(r"\left({u_latex} {op_sym} {v_latex}\right)^{{{n}}}");

    let row_str = last_row
        .iter()
        .map(u64::to_string)
        .collect::<Vec<_>>()
        .join(", ");

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Ambil baris ke-{n} dari Segitiga Pascal sebagai koefisien binomial"),
            left_latex: format!(r"\text{{Baris }}n={n}"),
            right_latex: row_str.clone(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Pasangkan koefisien dengan pangkat {u_latex} turun ({n}..0) dan pangkat {v_latex} naik (0..{n})"),
            left_latex: expr_latex.clone(),
            right_latex: raw_expanded,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Sederhanakan koefisien tiap suku untuk hasil akhir".to_string(),
            left_latex: expr_latex.clone(),
            right_latex: expanded_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(HumanMethodEval {
        method_id: "human_pascal".into(),
        method_title: format!("Segitiga Pascal (Ekspansi Pangkat {n})"),
        expr_latex,
        display: expanded_latex.clone(),
        summary_latex: expanded_latex.clone(),
        visual: HumanVisualTrace::Pascal(PascalVisualTrace {
            n,
            u_latex,
            v_latex,
            is_minus,
            rows: rows_u64
                .into_iter()
                .map(|r| r.into_iter().map(|x| x.to_string()).collect())
                .collect(),
            terms,
            expanded_latex,
        }),
        steps,
    })
}

// ============================================================================
// 3. ABSOLUTE VALUE NUMBER-LINE DISTANCE (`|ax + b| = r`, `<`, `<=`, `>`, `>=`)
// ============================================================================

fn normalize_abs_relation(input: &str) -> String {
    sanitize_latex_decorations(input)
        .replace(r"\left|", "|")
        .replace(r"\right|", "|")
        .replace(r"\lvert", "|")
        .replace(r"\rvert", "|")
        .replace(r"\le", "<=")
        .replace(r"\leq", "<=")
        .replace(r"\ge", ">=")
        .replace(r"\geq", ">=")
        .replace('≤', "<=")
        .replace('≥', ">=")
        .replace('−', "-")
        .trim()
        .to_string()
}

fn split_abs_relation(norm: &str) -> Option<(String, String, String)> {
    for op in ["<=", ">=", "=", "<", ">"] {
        if let Some(pos) = norm.find(op) {
            let lhs = norm[..pos].trim();
            let rhs = norm[pos + op.len()..].trim();
            if rhs.contains('=') || rhs.contains('<') || rhs.contains('>') {
                return None;
            }
            // Extract inside of `|...|` or `abs(...)`
            let inside = if lhs.starts_with('|') && lhs.ends_with('|') && lhs.len() >= 3 {
                lhs[1..lhs.len() - 1].trim()
            } else if lhs.to_ascii_lowercase().starts_with("abs(") && lhs.ends_with(')') {
                lhs[4..lhs.len() - 1].trim()
            } else {
                return None;
            };
            if !inside.contains('|') {
                return Some((inside.to_string(), op.to_string(), rhs.to_string()));
            }
        }
    }
    None
}

#[must_use]
pub fn is_abs_relation_str(input: &str) -> bool {
    let norm = normalize_abs_relation(input);
    split_abs_relation(&norm).is_some()
}

pub fn eval_abs_relation_str(input: &str) -> Result<HumanMethodEval, MathError> {
    let norm = normalize_abs_relation(input);
    let (inside_str, op, rhs_str) = split_abs_relation(&norm).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format nilai mutlak harus seperti |x - 3| = 5 atau |2x - 4| < 6.".to_string(),
        )
    })?;

    let inside_ast = parse_expr(&inside_str)?;
    let vars = inside_ast.referenced_vars();
    if vars.len() != 1 {
        return Err(MathError::InvalidStepInput(
            "Nilai mutlak garis bilangan mendukung 1 variabel (mis. x).".to_string(),
        ));
    }
    let var = vars.into_iter().next().unwrap();
    let poly = extract_poly_asc(&inside_ast, &var).ok_or_else(|| {
        MathError::InvalidStepInput("Ekspresi di dalam nilai mutlak harus linear (ax + b).".into())
    })?;
    if poly.len() != 2 || poly[1].is_zero() {
        return Err(MathError::InvalidStepInput(
            "Ekspresi di dalam |...| harus berderajat 1 (mis. x - 3 atau 2x + 4).".into(),
        ));
    }
    let b = poly[0].clone();
    let a = poly[1].clone();
    let rhs_val = crate::eval_str(&rhs_str)?;
    let crate::ExactValue::Rational(r) = rhs_val else {
        return Err(MathError::InvalidStepInput(
            "Ruas kanan nilai mutlak harus berupa bilangan rasional.".into(),
        ));
    };

    let center = -&b / &a;
    let abs_a = a.clone().abs();
    let op_latex = match op.as_str() {
        "<=" => r"\le",
        ">=" => r"\ge",
        other => other,
    };
    let expr_latex = format!(r"\left|{}\right| {} {}", inside_ast.to_latex(), op_latex, fmt_rbig_latex(&r));

    // Handle negative RHS r < 0
    if r < RBig::ZERO {
        let is_all = matches!(op.as_str(), ">" | ">=");
        let (sol_disp, sol_ltx, region_mode) = if is_all {
            (
                format!("Semua bilangan real ({var} ∈ ℝ)"),
                format!(r"{var} \in \mathbb{{R}}"),
                "all".to_string(),
            )
        } else {
            (
                "Tidak ada solusi (∅)".to_string(),
                r"\varnothing".to_string(),
                "none".to_string(),
            )
        };
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Nilai mutlak selalu bernilai ≥ 0, sedangkan ruas kanan negatif ({})", fmt_rbig(&r)),
                left_latex: format!(r"\left|{}\right| \ge 0", inside_ast.to_latex()),
                right_latex: format!(r"{} < 0", fmt_rbig_latex(&r)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: sol_disp.clone(),
                left_latex: r"\text{Solusi}".to_string(),
                right_latex: sol_ltx.clone(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(HumanMethodEval {
            method_id: "human_abs_distance".into(),
            method_title: "Jarak Garis Bilangan (Nilai Mutlak)".into(),
            expr_latex,
            display: sol_disp.clone(),
            summary_latex: sol_ltx.clone(),
            visual: HumanVisualTrace::AbsDistance(AbsVisualTrace {
                var,
                op,
                center_str: fmt_rbig(&center),
                center_f64: rbig_to_f64(&center),
                radius_str: "0".into(),
                radius_f64: 0.0,
                left_str: fmt_rbig(&center),
                left_f64: rbig_to_f64(&center),
                right_str: fmt_rbig(&center),
                right_f64: rbig_to_f64(&center),
                region_mode,
                closed: false,
                solution_latex: sol_ltx,
                solution_display: sol_disp,
            }),
            steps,
        });
    }

    let radius = &r / &abs_a;
    let left_pt = &center - &radius;
    let right_pt = &center + &radius;
    let closed = matches!(op.as_str(), "=" | "<=" | ">=");

    let (region_mode, sol_disp, sol_ltx) = match op.as_str() {
        "=" => {
            if radius.is_zero() {
                (
                    "single".to_string(),
                    format!("{var} = {}", fmt_rbig(&center)),
                    format!(r"{var} = {}", fmt_rbig_latex(&center)),
                )
            } else {
                (
                    "points".to_string(),
                    format!("{var} = {} atau {var} = {}", fmt_rbig(&left_pt), fmt_rbig(&right_pt)),
                    format!(r"{var} = {}\;\text{{atau}}\;{var} = {}", fmt_rbig_latex(&left_pt), fmt_rbig_latex(&right_pt)),
                )
            }
        }
        "<" => (
            if radius.is_zero() { "none".into() } else { "inside".into() },
            if radius.is_zero() {
                "Tidak ada solusi (∅)".into()
            } else {
                format!("{} < {var} < {}", fmt_rbig(&left_pt), fmt_rbig(&right_pt))
            },
            if radius.is_zero() {
                r"\varnothing".into()
            } else {
                format!(r"{} < {var} < {}", fmt_rbig_latex(&left_pt), fmt_rbig_latex(&right_pt))
            },
        ),
        "<=" => (
            if radius.is_zero() { "single".into() } else { "inside".into() },
            if radius.is_zero() {
                format!("{var} = {}", fmt_rbig(&center))
            } else {
                format!("{} ≤ {var} ≤ {}", fmt_rbig(&left_pt), fmt_rbig(&right_pt))
            },
            if radius.is_zero() {
                format!(r"{var} = {}", fmt_rbig_latex(&center))
            } else {
                format!(r"{} \le {var} \le {}", fmt_rbig_latex(&left_pt), fmt_rbig_latex(&right_pt))
            },
        ),
        ">" => (
            "outside".to_string(),
            format!("{var} < {} atau {var} > {}", fmt_rbig(&left_pt), fmt_rbig(&right_pt)),
            format!(r"{var} < {}\;\text{{atau}}\;{var} > {}", fmt_rbig_latex(&left_pt), fmt_rbig_latex(&right_pt)),
        ),
        ">=" => (
            if radius.is_zero() { "all".into() } else { "outside".into() },
            if radius.is_zero() {
                format!("Semua bilangan real ({var} ∈ ℝ)")
            } else {
                format!("{var} ≤ {} atau {var} ≥ {}", fmt_rbig(&left_pt), fmt_rbig(&right_pt))
            },
            if radius.is_zero() {
                format!(r"{var} \in \mathbb{{R}}")
            } else {
                format!(r"{var} \le {}\;\text{{atau}}\;{var} \ge {}", fmt_rbig_latex(&left_pt), fmt_rbig_latex(&right_pt))
            },
        ),
        _ => unreachable!(),
    };

    let center_s = fmt_rbig(&center);
    let rad_s = fmt_rbig(&radius);
    let left_s = fmt_rbig(&left_pt);
    let right_s = fmt_rbig(&right_pt);

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Ubah ke bentuk jarak dari titik pusat: berdiri di pusat {center_s} dengan radius langkah {rad_s}"),
            left_latex: format!(r"\text{{Pusat }}c = {}", fmt_rbig_latex(&center)),
            right_latex: format!(r"\text{{Jarak }}d = {}", fmt_rbig_latex(&radius)),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Melangkah {rad_s} ke kiri ({center_s} − {rad_s} = {left_s}) dan {rad_s} ke kanan ({center_s} + {rad_s} = {right_s})"),
            left_latex: format!(r"\text{{Kiri}} = {}", fmt_rbig_latex(&left_pt)),
            right_latex: format!(r"\text{{Kanan}} = {}", fmt_rbig_latex(&right_pt)),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Himpunan penyelesaian sesuai tanda `{op}`: {sol_disp}"),
            left_latex: r"\text{HP}".to_string(),
            right_latex: sol_ltx.clone(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(HumanMethodEval {
        method_id: "human_abs_distance".into(),
        method_title: "Jarak Garis Bilangan (Nilai Mutlak)".into(),
        expr_latex,
        display: sol_disp.clone(),
        summary_latex: sol_ltx.clone(),
        visual: HumanVisualTrace::AbsDistance(AbsVisualTrace {
            var,
            op,
            center_str: center_s,
            center_f64: rbig_to_f64(&center),
            radius_str: rad_s,
            radius_f64: rbig_to_f64(&radius),
            left_str: left_s,
            left_f64: rbig_to_f64(&left_pt),
            right_str: right_s,
            right_f64: rbig_to_f64(&right_pt),
            region_mode,
            closed,
            solution_latex: sol_ltx,
            solution_display: sol_disp,
        }),
        steps,
    })
}

// ============================================================================
// 4. GAUSS PAIRING & JUMP LADDER (Arithmetic & Geometric Sequences/Series)
// ============================================================================

#[must_use]
pub fn is_sequence_query_str(input: &str) -> bool {
    let l = sanitize_latex_decorations(input).trim().to_ascii_lowercase();
    (l.starts_with("aritmetika(")
        || l.starts_with("aritmatika(")
        || l.starts_with("geometri(")
        || l.starts_with("deret(")
        || l.starts_with("barisan("))
        && l.ends_with(')')
}

pub fn eval_sequence_gauss_str(input: &str) -> Result<HumanMethodEval, MathError> {
    let cleaned = sanitize_latex_decorations(input);
    let trimmed = cleaned.trim();
    let lower = trimmed.to_ascii_lowercase();
    let open = trimmed.find('(').ok_or_else(|| {
        MathError::InvalidStepInput("Gunakan aritmetika(a, b, n), geometri(a, r, n), atau deret(u1, u2, u3, ...).".into())
    })?;
    if !trimmed.ends_with(')') {
        return Err(MathError::InvalidStepInput("Kurung tutup `)` hilang.".into()));
    }
    let fn_name = lower[..open].trim();
    let args: Vec<&str> = trimmed[open + 1..trimmed.len() - 1]
        .split(',')
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .collect();

    let (is_arith, a, step_val, n) = match fn_name {
        "aritmetika" | "aritmatika" => {
            if args.len() != 3 {
                return Err(MathError::InvalidStepInput(
                    "Format: aritmetika(suku_awal, beda, n), contoh: aritmetika(3, 4, 10)".into(),
                ));
            }
            let a = parse_rbig_token(args[0])?;
            let b = parse_rbig_token(args[1])?;
            let n: u32 = args[2].parse().map_err(|_| {
                MathError::InvalidStepInput("Jumlah suku n harus bilangan bulat positif 2..=100.".into())
            })?;
            if !(2..=100).contains(&n) {
                return Err(MathError::InvalidStepInput("n harus di antara 2 sampai 100.".into()));
            }
            (true, a, b, n)
        }
        "geometri" => {
            if args.len() != 3 {
                return Err(MathError::InvalidStepInput(
                    "Format: geometri(suku_awal, rasio, n), contoh: geometri(2, 3, 6) atau geometri(12, 1/2, inf)".into(),
                ));
            }
            let strip_key = |raw_arg: &str, key: &str| -> String {
                let t = raw_arg.trim();
                let lower_t = t.to_ascii_lowercase();
                if let Some(rest) = lower_t.strip_prefix(key)
                    && let Some(eq_rest) = rest.trim_start().strip_prefix('=')
                {
                    let offset = t.len() - eq_rest.len();
                    return t[offset..].trim().to_string();
                }
                t.to_string()
            };
            let a_raw = strip_key(args[0], "a");
            let r_raw = strip_key(args[1], "r");
            let n_raw = strip_key(args[2], "n");
            let a = parse_rbig_token(&a_raw)?;
            let r = parse_rbig_token(&r_raw)?;
            let n_lower = n_raw.trim().to_ascii_lowercase();
            if matches!(n_lower.as_str(), "inf" | "infinity" | r"\infty" | "∞") {
                return eval_infinite_geometric_series(a, r);
            }
            let n: u32 = n_raw.parse().map_err(|_| {
                MathError::InvalidStepInput(
                    "Jumlah suku n harus bilangan bulat 2..=20 atau inf untuk deret tak hingga.".into(),
                )
            })?;
            if !(2..=20).contains(&n) {
                return Err(MathError::InvalidStepInput("n geometri harus di antara 2 sampai 20.".into()));
            }
            (false, a, r, n)
        }
        "deret" | "barisan" => {
            if args.len() < 3 {
                return Err(MathError::InvalidStepInput(
                    "Masukkan minimal 3 suku, contoh: deret(3, 7, 11, 15)".into(),
                ));
            }
            let mut vals = Vec::new();
            let mut custom_n: Option<u32> = None;
            for arg in args {
                if let Some(rest) = arg.to_ascii_lowercase().strip_prefix("n=") {
                    custom_n = Some(rest.trim().parse().map_err(|_| {
                        MathError::InvalidStepInput("n= harus bilangan bulat positif.".into())
                    })?);
                } else {
                    vals.push(parse_rbig_token(arg)?);
                }
            }
            if vals.len() < 3 {
                return Err(MathError::InvalidStepInput("Minimal 3 suku diperlukan untuk mendeteksi pola.".into()));
            }
            let n = custom_n.unwrap_or(vals.len() as u32);
            let d1 = &vals[1] - &vals[0];
            let is_ap = vals.windows(2).all(|w| &w[1] - &w[0] == d1);
            if is_ap {
                if !(2..=100).contains(&n) {
                    return Err(MathError::InvalidStepInput("n harus 2..=100.".into()));
                }
                (true, vals[0].clone(), d1, n)
            } else if !vals[0].is_zero() {
                let r1 = &vals[1] / &vals[0];
                let is_gp = vals.windows(2).all(|w| !w[0].is_zero() && &w[1] / &w[0] == r1);
                if is_gp {
                    if !(2..=20).contains(&n) {
                        return Err(MathError::InvalidStepInput("n geometri harus 2..=20.".into()));
                    }
                    (false, vals[0].clone(), r1, n)
                } else {
                    return Err(MathError::InvalidStepInput(
                        "Pola belum konstan (bukan aritmetika maupun geometri murni).".into(),
                    ));
                }
            } else {
                return Err(MathError::InvalidStepInput(
                    "Pola tidak dapat dikenali sebagai aritmetika atau geometri.".into(),
                ));
            }
        }
        _ => return Err(MathError::InvalidStepInput("Fungsi barisan tidak dikenal.".into())),
    };

    if is_arith {
        let mut all_terms: Vec<RBig> = Vec::with_capacity(n as usize);
        for i in 0..n {
            all_terms.push(&a + &(&step_val * RBig::from(i)));
        }
        let un = all_terms.last().unwrap().clone();
        let pair_sum = &a + &un;
        let sn = (&pair_sum * RBig::from(n)) / RBig::from(2u32);

        let shown_terms: Vec<String> = if n <= 8 {
            all_terms.iter().map(fmt_rbig).collect()
        } else {
            vec![
                fmt_rbig(&all_terms[0]),
                fmt_rbig(&all_terms[1]),
                fmt_rbig(&all_terms[2]),
                "...".into(),
                fmt_rbig(&all_terms[(n - 2) as usize]),
                fmt_rbig(&all_terms[(n - 1) as usize]),
            ]
        };

        let mut gauss_pairs = Vec::new();
        let pair_count = (n / 2).min(4) as usize;
        for i in 0..pair_count {
            gauss_pairs.push((
                fmt_rbig(&all_terms[i]),
                fmt_rbig(&all_terms[(n as usize) - 1 - i]),
            ));
        }

        let a_s = fmt_rbig(&a);
        let b_s = fmt_rbig(&step_val);
        let un_s = fmt_rbig(&un);
        let sn_s = fmt_rbig(&sn);
        let ps_s = fmt_rbig(&pair_sum);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Identifikasi barisan aritmetika: suku awal a = {a_s}, lompatan konstan b = {b_s}, banyak suku n = {n}"),
                left_latex: format!(r"U_{{{n}}} = a + ({n}-1)b"),
                right_latex: format!(r"{} + ({})({}) = {}", fmt_rbig_latex(&a), n - 1, fmt_rbig_latex(&step_val), fmt_rbig_latex(&un)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Trik Pasangan Gauss: ujung kiri + ujung kanan selalu berjumlah {a_s} + {un_s} = {ps_s}"),
                left_latex: format!(r"U_1 + U_{{{n}}}"),
                right_latex: format!(r"{} + {} = {}", fmt_rbig_latex(&a), fmt_rbig_latex(&un), fmt_rbig_latex(&pair_sum)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Kalikan jumlah tiap pasangan ({ps_s}) dengan banyaknya pasangan ({n}/2)"),
                left_latex: format!(r"S_{{{n}}} = \frac{{{n}}}{{2}} \cdot ({ps_s})"),
                right_latex: fmt_rbig_latex(&sn),
                sub_steps: Vec::new(),
            },
        ];

        return Ok(HumanMethodEval {
            method_id: "human_gauss".into(),
            method_title: "Trik Pasangan Gauss (Barisan & Deret Aritmetika)".into(),
            expr_latex: format!(r"\text{{Aritmetika}}(a={a_s},\;b={b_s},\;n={n})"),
            display: format!("U{n} = {un_s}, S{n} = {sn_s}"),
            summary_latex: format!(r"U_{{{n}}} = {},\; S_{{{n}}} = {}", fmt_rbig_latex(&un), fmt_rbig_latex(&sn)),
            visual: HumanVisualTrace::SequenceGauss(SequenceVisualTrace {
                seq_kind: "arithmetic".into(),
                first_str: a_s,
                step_str: b_s,
                n,
                terms: shown_terms,
                un_str: un_s,
                sn_str: sn_s,
                pair_sum_str: Some(ps_s),
                gauss_pairs,
                inf_sum_str: None,
            }),
            steps,
        });
    }

    // Geometric progression
    let mut all_terms: Vec<RBig> = Vec::with_capacity(n as usize);
    let mut cur = a.clone();
    let mut sn = RBig::ZERO;
    for _ in 0..n {
        sn += &cur;
        all_terms.push(cur.clone());
        cur *= &step_val;
    }
    let un = all_terms.last().unwrap().clone();
    let inf_sum = if step_val.clone().abs() < RBig::ONE {
        let denom = RBig::ONE - &step_val;
        Some(fmt_rbig(&(&a / &denom)))
    } else {
        None
    };

    let shown_terms: Vec<String> = if n <= 8 {
        all_terms.iter().map(fmt_rbig).collect()
    } else {
        vec![
            fmt_rbig(&all_terms[0]),
            fmt_rbig(&all_terms[1]),
            fmt_rbig(&all_terms[2]),
            "...".into(),
            fmt_rbig(&all_terms[(n - 2) as usize]),
            fmt_rbig(&all_terms[(n - 1) as usize]),
        ]
    };
    let a_s = fmt_rbig(&a);
    let r_s = fmt_rbig(&step_val);
    let un_s = fmt_rbig(&un);
    let sn_s = fmt_rbig(&sn);

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Barisan geometri: suku awal a = {a_s}, pengali rasio r = {r_s}, banyak suku n = {n}"),
            left_latex: format!(r"U_{{{n}}} = a \cdot r^{{{}}}", n - 1),
            right_latex: fmt_rbig_latex(&un),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: match &inf_sum {
                Some(s_inf) => format!("Jumlah {n} suku pertama S{n} = {sn_s} (konvergen tak hingga S∞ = {s_inf})"),
                None => format!("Jumlah {n} suku pertama S{n} = {sn_s}"),
            },
            left_latex: format!(r"S_{{{n}}}"),
            right_latex: fmt_rbig_latex(&sn),
            sub_steps: Vec::new(),
        },
    ];

    Ok(HumanMethodEval {
        method_id: "human_gauss".into(),
        method_title: "Tangga Rasio (Barisan & Deret Geometri)".into(),
        expr_latex: format!(r"\text{{Geometri}}(a={a_s},\;r={r_s},\;n={n})"),
        display: format!("U{n} = {un_s}, S{n} = {sn_s}"),
        summary_latex: format!(r"U_{{{n}}} = {},\; S_{{{n}}} = {}", fmt_rbig_latex(&un), fmt_rbig_latex(&sn)),
        visual: HumanVisualTrace::SequenceGauss(SequenceVisualTrace {
            seq_kind: "geometric".into(),
            first_str: a_s,
            step_str: r_s,
            n,
            terms: shown_terms,
            un_str: un_s,
            sn_str: sn_s,
            pair_sum_str: None,
            gauss_pairs: Vec::new(),
            inf_sum_str: inf_sum,
        }),
        steps,
    })
}

fn eval_infinite_geometric_series(a: RBig, r: RBig) -> Result<HumanMethodEval, MathError> {
    let mut shown_terms = Vec::with_capacity(6);
    let mut cur = a.clone();
    for _ in 0..5 {
        shown_terms.push(fmt_rbig(&cur));
        cur *= &r;
    }
    shown_terms.push("...".into());

    let a_s = fmt_rbig(&a);
    let r_s = fmt_rbig(&r);
    let a_tex = fmt_rbig_latex(&a);
    let r_tex = fmt_rbig_latex(&r);
    let r_sub_tex = if r < RBig::ZERO {
        format!(r"\left({r_tex}\right)")
    } else {
        r_tex.clone()
    };

    if r.clone().abs() < RBig::ONE {
        let one_minus_r = RBig::ONE - &r;
        let s_inf = &a / &one_minus_r;
        let s_inf_s = fmt_rbig(&s_inf);
        let one_minus_r_tex = fmt_rbig_latex(&one_minus_r);
        let s_inf_tex = fmt_rbig_latex(&s_inf);

        let sub_steps = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Hitung penyebut $1 - r = 1 - {r_sub_tex}$"),
                format!("1 - {r_sub_tex}"),
                one_minus_r_tex.clone(),
            ),
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!("Bagi suku awal $a = {a_tex}$ dengan penyebut ${one_minus_r_tex}$"),
                format!(r"\frac{{{a_tex}}}{{{one_minus_r_tex}}}"),
                s_inf_tex.clone(),
            ),
        ];

        let steps = vec![
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Periksa syarat konvergensi deret geometri tak hingga: $|r| = |{r_tex}| < 1$ terpenuhi"),
                format!(r"|r| = \left|{r_tex}\right| < 1"),
                r"\text{Konvergen}".to_string(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Substitusi $a = {a_tex}$ dan $r = {r_tex}$ ke rumus $S_{{\\infty}} = \\frac{{a}}{{1 - r}}$"),
                format!(r"S_{{\infty}} = \frac{{{a_tex}}}{{1 - {r_sub_tex}}}"),
                s_inf_tex.clone(),
            )
            .with_sub_steps(sub_steps),
            LinearStep::new(
                LinearStepKind::Conclude,
                format!("Jumlah deret geometri tak hingga bernilai eksak $S_{{\\infty}} = {s_inf_tex}$"),
                r"S_{\infty}".to_string(),
                s_inf_tex.clone(),
            ),
        ];

        Ok(HumanMethodEval {
            method_id: "human_gauss".into(),
            method_title: "Deret Geometri Tak Hingga".into(),
            expr_latex: format!(r"\text{{Geometri}}(a={a_tex},\; r={r_tex},\; n=\infty)"),
            display: format!("S∞ = {s_inf_s}"),
            summary_latex: format!(r"S_{{\infty}} = {s_inf_tex}"),
            visual: HumanVisualTrace::SequenceGauss(SequenceVisualTrace {
                seq_kind: "geometric".into(),
                first_str: a_s,
                step_str: r_s,
                n: 5,
                terms: shown_terms,
                un_str: "0".into(),
                sn_str: s_inf_s.clone(),
                pair_sum_str: None,
                gauss_pairs: Vec::new(),
                inf_sum_str: Some(s_inf_s),
            }),
            steps,
        })
    } else {
        let steps = vec![
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Periksa syarat konvergensi: $|r| = |{r_tex}| \\ge 1$, sehingga syarat $|r| < 1$ tidak terpenuhi"),
                format!(r"|r| = \left|{r_tex}\right| \ge 1"),
                r"\text{Divergen}".to_string(),
            ),
            LinearStep::new(
                LinearStepKind::Conclude,
                "Karena $|r| \\ge 1$, suku barisan tidak mengecil menuju $0$ sehingga jumlah tak hingganya divergen",
                r"S_{\infty}".to_string(),
                r"\text{Divergen}".to_string(),
            ),
        ];

        Ok(HumanMethodEval {
            method_id: "human_gauss".into(),
            method_title: "Deret Geometri Tak Hingga (Divergen)".into(),
            expr_latex: format!(r"\text{{Geometri}}(a={a_tex},\; r={r_tex},\; n=\infty)"),
            display: "Divergen (|r| >= 1)".into(),
            summary_latex: r"\text{Deret divergen }\left(|r| \ge 1\right)".to_string(),
            visual: HumanVisualTrace::SequenceGauss(SequenceVisualTrace {
                seq_kind: "geometric".into(),
                first_str: a_s,
                step_str: r_s,
                n: 5,
                terms: shown_terms,
                un_str: "Divergen".into(),
                sn_str: "Divergen".into(),
                pair_sum_str: None,
                gauss_pairs: Vec::new(),
                inf_sum_str: Some("Divergen".into()),
            }),
            steps,
        })
    }
}

// ============================================================================
// 5. PROPOSITIONAL LOGIC & TRUTH TABLE (`p ∧ q`, `p ∨ q`, `p → q`, `p ↔ q`, `¬p`)
// ============================================================================

#[derive(Debug, Clone, PartialEq, Eq)]
enum LogicTok {
    Var(String),
    Not,
    And,
    Or,
    Xor,
    Impl,
    Iff,
    LParen,
    RParen,
}

#[derive(Debug, Clone)]
enum LogicAst {
    Var(String),
    Not(Box<LogicAst>),
    And(Box<LogicAst>, Box<LogicAst>),
    Or(Box<LogicAst>, Box<LogicAst>),
    Xor(Box<LogicAst>, Box<LogicAst>),
    Impl(Box<LogicAst>, Box<LogicAst>),
    Iff(Box<LogicAst>, Box<LogicAst>),
}

impl LogicAst {
    fn eval(&self, env: &[(String, bool)]) -> bool {
        match self {
            Self::Var(v) => env.iter().find(|(k, _)| k == v).map(|(_, b)| *b).unwrap_or(false),
            Self::Not(a) => !a.eval(env),
            Self::And(a, b) => a.eval(env) && b.eval(env),
            Self::Or(a, b) => a.eval(env) || b.eval(env),
            Self::Xor(a, b) => a.eval(env) ^ b.eval(env),
            Self::Impl(a, b) => !a.eval(env) || b.eval(env),
            Self::Iff(a, b) => a.eval(env) == b.eval(env),
        }
    }

    fn pretty(&self) -> String {
        match self {
            Self::Var(v) => v.clone(),
            Self::Not(a) => match a.as_ref() {
                Self::Var(_) | Self::Not(_) => format!("¬{}", a.pretty()),
                _ => format!("¬({})", a.pretty()),
            },
            Self::And(a, b) => format!("({} ∧ {})", a.pretty(), b.pretty()),
            Self::Or(a, b) => format!("({} ∨ {})", a.pretty(), b.pretty()),
            Self::Xor(a, b) => format!("({} ⊕ {})", a.pretty(), b.pretty()),
            Self::Impl(a, b) => format!("({} → {})", a.pretty(), b.pretty()),
            Self::Iff(a, b) => format!("({} ↔ {})", a.pretty(), b.pretty()),
        }
    }

    fn pretty_top(&self) -> String {
        let s = self.pretty();
        if s.starts_with('(') && s.ends_with(')') {
            s[1..s.len() - 1].to_string()
        } else {
            s
        }
    }

    fn collect_subexprs<'a>(&'a self, out: &mut Vec<&'a LogicAst>) {
        match self {
            Self::Var(_) => {}
            Self::Not(a) => {
                a.collect_subexprs(out);
                out.push(self);
            }
            Self::And(a, b) | Self::Or(a, b) | Self::Xor(a, b) | Self::Impl(a, b) | Self::Iff(a, b) => {
                a.collect_subexprs(out);
                b.collect_subexprs(out);
                out.push(self);
            }
        }
    }
}

fn tokenize_logic(raw: &str) -> Option<(Vec<LogicTok>, BTreeSet<String>, bool)> {
    let mut s = raw.trim().to_string();
    // Unwrap \text{...} / \mathrm{...}
    for m in [r"\operatorname{", r"\mathrm{", r"\text{"] {
        while let Some(pos) = s.find(m) {
            let after = pos + m.len();
            if let Some(rel_end) = s[after..].find('}') {
                let inner = s[after..after + rel_end].to_string();
                let mut next = String::with_capacity(s.len());
                next.push_str(&s[..pos]);
                next.push(' ');
                next.push_str(&inner);
                next.push(' ');
                next.push_str(&s[after + rel_end + 1..]);
                s = next;
            } else {
                break;
            }
        }
    }
    s = s
        .replace(r"\leftrightarrow", " <-> ")
        .replace('↔', " <-> ")
        .replace(r"\rightarrow", " -> ")
        .replace(r"\to", " -> ")
        .replace('→', " -> ")
        .replace(r"\land", " AND ")
        .replace('∧', " AND ")
        .replace(r"\lor", " OR ")
        .replace('∨', " OR ")
        .replace(r"\neg", " NOT ")
        .replace(r"\lnot", " NOT ")
        .replace('¬', " NOT ")
        .replace('~', " NOT ")
        .replace(r"\oplus", " XOR ")
        .replace('⊕', " XOR ")
        .replace('(', " ( ")
        .replace(')', " ) ");

    let mut toks = Vec::new();
    let mut vars = BTreeSet::new();
    let mut has_op = false;

    for w in s.split_whitespace() {
        let up = w.to_ascii_uppercase();
        match up.as_str() {
            "(" => toks.push(LogicTok::LParen),
            ")" => toks.push(LogicTok::RParen),
            "NOT" | "!" => {
                toks.push(LogicTok::Not);
                has_op = true;
            }
            "AND" | "&" | "&&" => {
                toks.push(LogicTok::And);
                has_op = true;
            }
            "OR" | "|" | "||" => {
                toks.push(LogicTok::Or);
                has_op = true;
            }
            "XOR" => {
                toks.push(LogicTok::Xor);
                has_op = true;
            }
            "->" | "=>" => {
                toks.push(LogicTok::Impl);
                has_op = true;
            }
            "<->" | "<=>" => {
                toks.push(LogicTok::Iff);
                has_op = true;
            }
            _ => {
                let low = w.to_ascii_lowercase();
                if matches!(low.as_str(), "p" | "q" | "r" | "s") {
                    vars.insert(low.clone());
                    toks.push(LogicTok::Var(low));
                } else {
                    // Reject any numeric literal or non-logic word so we NEVER collide with radix or algebra!
                    return None;
                }
            }
        }
    }
    if vars.is_empty() || vars.len() > 4 || !has_op {
        return None;
    }
    Some((toks, vars, has_op))
}

struct LogicParser {
    toks: Vec<LogicTok>,
    pos: usize,
}

impl LogicParser {
    fn peek(&self) -> Option<&LogicTok> {
        self.toks.get(self.pos)
    }
    fn next(&mut self) -> Option<LogicTok> {
        let t = self.toks.get(self.pos).cloned();
        if t.is_some() {
            self.pos += 1;
        }
        t
    }
    fn parse_iff(&mut self) -> Result<LogicAst, MathError> {
        let mut lhs = self.parse_impl()?;
        while self.peek() == Some(&LogicTok::Iff) {
            self.next();
            let rhs = self.parse_impl()?;
            lhs = LogicAst::Iff(Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }
    fn parse_impl(&mut self) -> Result<LogicAst, MathError> {
        let lhs = self.parse_or()?;
        if self.peek() == Some(&LogicTok::Impl) {
            self.next();
            let rhs = self.parse_impl()?; // right-associative
            return Ok(LogicAst::Impl(Box::new(lhs), Box::new(rhs)));
        }
        Ok(lhs)
    }
    fn parse_or(&mut self) -> Result<LogicAst, MathError> {
        let mut lhs = self.parse_xor()?;
        while self.peek() == Some(&LogicTok::Or) {
            self.next();
            let rhs = self.parse_xor()?;
            lhs = LogicAst::Or(Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }
    fn parse_xor(&mut self) -> Result<LogicAst, MathError> {
        let mut lhs = self.parse_and()?;
        while self.peek() == Some(&LogicTok::Xor) {
            self.next();
            let rhs = self.parse_and()?;
            lhs = LogicAst::Xor(Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }
    fn parse_and(&mut self) -> Result<LogicAst, MathError> {
        let mut lhs = self.parse_unary()?;
        while self.peek() == Some(&LogicTok::And) {
            self.next();
            let rhs = self.parse_unary()?;
            lhs = LogicAst::And(Box::new(lhs), Box::new(rhs));
        }
        Ok(lhs)
    }
    fn parse_unary(&mut self) -> Result<LogicAst, MathError> {
        if self.peek() == Some(&LogicTok::Not) {
            self.next();
            let inner = self.parse_unary()?;
            return Ok(LogicAst::Not(Box::new(inner)));
        }
        match self.next() {
            Some(LogicTok::Var(v)) => Ok(LogicAst::Var(v)),
            Some(LogicTok::LParen) => {
                let inner = self.parse_iff()?;
                if self.next() != Some(LogicTok::RParen) {
                    return Err(MathError::InvalidStepInput("Kurung tutup `)` hilang pada ekspresi logika.".into()));
                }
                Ok(inner)
            }
            _ => Err(MathError::InvalidStepInput("Ekspresi logika proposisi tidak valid.".into())),
        }
    }
}

/// Returns `true` ONLY for pure propositional logic formulas over `{p, q, r, s}` with logic operators.
#[must_use]
pub fn is_truth_table_str(input: &str) -> bool {
    let raw = input.trim();
    if raw.is_empty() || raw.contains(';') || raw.contains(r"\begin{") {
        return false;
    }
    if let Some((toks, _, _)) = tokenize_logic(raw) {
        let mut parser = LogicParser { toks, pos: 0 };
        parser.parse_iff().is_ok() && parser.pos == parser.toks.len()
    } else {
        false
    }
}

pub fn eval_truth_table_str(input: &str) -> Result<HumanMethodEval, MathError> {
    let (toks, var_set, _) = tokenize_logic(input).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format logika proposisi harus memakai variabel p, q, r dan operator AND/OR/NOT/->/<->.".into(),
        )
    })?;
    let mut parser = LogicParser { toks, pos: 0 };
    let ast = parser.parse_iff()?;
    if parser.pos != parser.toks.len() {
        return Err(MathError::InvalidStepInput("Token berlebih di akhir ekspresi logika.".into()));
    }

    let vars: Vec<String> = var_set.into_iter().collect();
    let mut raw_subs = Vec::new();
    ast.collect_subexprs(&mut raw_subs);
    let mut unique_subs: Vec<&LogicAst> = Vec::new();
    let mut seen_labels = BTreeSet::new();
    for sub in raw_subs {
        let lbl = sub.pretty_top();
        if seen_labels.insert(lbl) {
            unique_subs.push(sub);
        }
    }

    let mut headers = vars.clone();
    for sub in &unique_subs {
        headers.push(sub.pretty_top());
    }

    let total_rows = 1usize << vars.len();
    let mut rows = Vec::with_capacity(total_rows);
    let mut true_count = 0usize;

    // Standard textbook order: True (1) first down to False (0)
    for mask in (0..total_rows).rev() {
        let mut env = Vec::with_capacity(vars.len());
        let mut row = Vec::with_capacity(headers.len());
        for (i, v) in vars.iter().enumerate() {
            let bit = ((mask >> (vars.len() - 1 - i)) & 1) == 1;
            env.push((v.clone(), bit));
            row.push(bit);
        }
        for sub in &unique_subs {
            row.push(sub.eval(&env));
        }
        if *row.last().unwrap_or(&false) {
            true_count += 1;
        }
        rows.push(row);
    }

    let classification = if true_count == total_rows {
        "Tautologi".to_string()
    } else if true_count == 0 {
        "Kontradiksi".to_string()
    } else {
        "Kontingensi".to_string()
    };

    let formula_pretty = ast.pretty_top();
    let formula_latex = formula_pretty
        .replace('¬', r"\neg ")
        .replace('∧', r"\land")
        .replace('∨', r"\lor")
        .replace('⊕', r"\oplus")
        .replace('↔', r"\leftrightarrow")
        .replace('→', r"\to");
    let display = format!("{classification} ({true_count}/{total_rows} Benar)");
    let summary_latex = format!(r"\text{{{classification}}}\;({true_count}/{total_rows}\;\text{{Benar}})");

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Terdapat {} variabel ({}), sehingga tabel kebenaran memiliki $2^{{{}}} = {total_rows}$ baris kombinasi", vars.len(), vars.join(", "), vars.len()),
            left_latex: format!(r"\text{{Variabel: }}{}", vars.join(", ")),
            right_latex: format!(r"2^{{{}}} = {total_rows}\;\text{{baris}}", vars.len()),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Kolom akhir ${formula_latex}$ bernilai Benar pada {true_count} dari {total_rows} baris ({classification})"),
            left_latex: formula_latex.clone(),
            right_latex: summary_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(HumanMethodEval {
        method_id: "human_truth_table".into(),
        method_title: "Tabel Kebenaran & Logika Proposisi".into(),
        expr_latex: formula_latex,
        display,
        summary_latex,
        visual: HumanVisualTrace::TruthTable(TruthTableVisualTrace {
            vars,
            headers,
            rows,
            classification,
            true_count,
            total_rows,
        }),
        steps,
    })
}

/// Unified detector for expressions directly routed to human & elementary SD methods on board cards.
#[must_use]
pub fn is_human_direct_expr_str(input: &str) -> bool {
    is_explicit_horner_str(input)
        || is_abs_relation_str(input)
        || is_sequence_query_str(input)
        || is_truth_table_str(input)
        || is_elementary_direct_expr_str(input)
        || is_junior_high_direct_expr_str(input)
        || is_senior_high_direct_expr_str(input)
}

pub fn eval_human_direct_expr_str(input: &str) -> Result<HumanMethodEval, MathError> {
    if is_explicit_horner_str(input) {
        eval_horner_str(input)
    } else if is_abs_relation_str(input) {
        eval_abs_relation_str(input)
    } else if is_sequence_query_str(input) {
        eval_sequence_gauss_str(input)
    } else if is_truth_table_str(input) {
        eval_truth_table_str(input)
    } else if is_ratio_scale_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_ratio_scale_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::RatioScale(visual),
            steps,
        })
    } else if is_clock_angle_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_clock_angle_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::ClockAngle(visual),
            steps,
        })
    } else if is_pie_chart_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_pie_chart_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::PieChart(visual),
            steps,
        })
    } else if is_lattice_call_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_lattice_call_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::LatticeMul(visual),
            steps,
        })
    } else if is_venn_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_venn_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::VennDiagram(visual),
            steps,
        })
    } else if is_geo_transform_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_geo_transform_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::GeoTransform(visual),
            steps,
        })
    } else if is_circle_similarity_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_circle_similarity_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::CircleSimilarity(visual),
            steps,
        })
    } else if is_linear_prog_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_linear_prog_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::LinearProg(visual),
            steps,
        })
    } else if is_func_comp_inv_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_func_comp_inv_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::FuncCompInv(visual),
            steps,
        })
    } else if is_complex_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_complex_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::ComplexArgand(visual),
            steps,
        })
    } else if is_prob_bayes_binom_expr_str(input) {
        let (method_id, method_title, expr_latex, display, summary_latex, visual, steps) =
            eval_prob_bayes_binom_str(input)?;
        Ok(HumanMethodEval {
            method_id,
            method_title,
            expr_latex,
            display,
            summary_latex,
            visual: HumanVisualTrace::ProbBayesBinom(visual),
            steps,
        })
    } else {
        Err(MathError::InvalidStepInput("Bukan ekspresi metode khusus.".into()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn all_five_human_methods_produce_exact_results() {
        // 1. Horner: (x^3 - 4x^2 + x + 6) / (x - 2) = x^2 - 2x - 3, remainder 0
        let h = eval_horner_str("(x^3 - 4*x^2 + x + 6) / (x - 2)").unwrap();
        let HumanVisualTrace::Horner(hv) = h.visual else { panic!("expected Horner") };
        assert_eq!(hv.remainder_str, "0");
        assert_eq!(hv.results, vec!["1", "-2", "-3", "0"]);
        // Step 0 must NEVER form a false equality like `k = 2 = 1, -4, 1, 6`
        assert_eq!(h.steps[0].left_latex, h.steps[0].right_latex);
        assert!(h.steps[0].left_latex.contains("k = 2"));
        assert!(h.steps[0].left_latex.contains("koefisien"));
        assert!(!h.steps[0].left_latex.contains("k = 2 ="));
        assert!(h.steps[0].description.contains('$') && h.steps[2].description.contains('$'));

        // 2. Pascal: (x + 2)^4 = x^4 + 8x^3 + 24x^2 + 32x + 16
        let p = eval_pascal_binomial_str("(x + 2)^4").unwrap();
        let HumanVisualTrace::Pascal(pv) = p.visual else { panic!("expected Pascal") };
        assert_eq!(pv.rows[4], vec!["1", "4", "6", "4", "1"]);
        assert!(pv.expanded_latex.contains("x^{4}") && pv.expanded_latex.contains("16"));

        // 3. Abs: |x - 3| = 5 -> x = -2 or x = 8; |2x - 4| < 6 -> -1 < x < 5
        let a1 = eval_abs_relation_str("|x - 3| = 5").unwrap();
        let HumanVisualTrace::AbsDistance(av1) = a1.visual else { panic!("expected Abs") };
        assert_eq!(av1.center_str, "3");
        assert_eq!(av1.left_str, "-2");
        assert_eq!(av1.right_str, "8");
        let a2 = eval_abs_relation_str("|2*x - 4| < 6").unwrap();
        let HumanVisualTrace::AbsDistance(av2) = a2.visual else { panic!("expected Abs") };
        assert_eq!(av2.left_str, "-1");
        assert_eq!(av2.right_str, "5");
        assert_eq!(av2.region_mode, "inside");

        // 4. Gauss Sequence: aritmetika(3, 4, 10) -> U10 = 39, S10 = 210
        let sq = eval_sequence_gauss_str("aritmetika(3, 4, 10)").unwrap();
        let HumanVisualTrace::SequenceGauss(sv) = sq.visual else { panic!("expected Seq") };
        assert_eq!(sv.un_str, "39");
        assert_eq!(sv.sn_str, "210");
        assert_eq!(sv.pair_sum_str.as_deref(), Some("42"));

        // 4b. Infinite geometric series S_inf = a / (1 - r) + divergence guard
        let s_inf = eval_sequence_gauss_str("geometri(12, 1/2, inf)").unwrap();
        assert_eq!(s_inf.display, "S∞ = 24");
        assert!(s_inf.summary_latex.contains("24"));
        assert!(!s_inf.steps[1].sub_steps.is_empty());

        let s_inf_named = eval_sequence_gauss_str("geometri(a=9, r=-1/3, n=inf)").unwrap();
        assert!(s_inf_named.display.contains("27/4"));

        let s_div = eval_sequence_gauss_str("geometri(2, 3, inf)").unwrap();
        assert!(s_div.display.contains("Divergen"));
        assert!(s_div.summary_latex.to_ascii_lowercase().contains("divergen"));

        // 5. Truth Table: De Morgan's Law is a Tautology (4/4 True)
        let tt = eval_truth_table_str("NOT(p AND q) <-> (NOT p OR NOT q)").unwrap();
        let HumanVisualTrace::TruthTable(tv) = tt.visual else { panic!("expected TruthTable") };
        assert_eq!(tv.classification, "Tautologi");
        assert_eq!(tv.true_count, 4);
        assert_eq!(tv.total_rows, 4);
    }
}
