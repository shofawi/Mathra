//! Senior high (SMA) and college-bridge exact visual calculation methods:
//!   1. 2-variable linear programming (`proglin` / `linearprog`)
//!   2. Function composition and inverse (`komposisi`, `invers`)
//!   3. Complex numbers and Argand plane (`kompleks` / `argand`)
//!   4. Binomial distribution and Bayes probability tree (`binomial`, `bayes`)

use std::collections::BTreeMap;

use dashu::base::Abs;
use dashu::integer::{IBig, UBig};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::simplify_expr;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::number_theory::exact_ncr;
use crate::steps::{LinearStep, LinearStepKind};

// ============================================================================
// Structured visual trace types (Rust -> IPC -> Frontend SVG)
// ============================================================================

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LpCornerPoint {
    pub x_str: String,
    pub y_str: String,
    pub x_f64: f64,
    pub y_f64: f64,
    pub z_str: String,
    pub z_f64: f64,
    pub is_optimal: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LpLineSpec {
    pub label: String,
    pub a: f64,
    pub b: f64,
    pub c: f64,
    pub is_le: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct LinearProgVisualTrace {
    pub maximize: bool,
    pub objective_label: String,
    pub lines: Vec<LpLineSpec>,
    pub polygon: Vec<(f64, f64)>,
    pub corners: Vec<LpCornerPoint>,
    pub opt_x_str: String,
    pub opt_y_str: String,
    pub opt_z_str: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct FuncCompInvVisualTrace {
    /// `"komposisi"` | `"invers"`
    pub mode: String,
    pub f_latex: String,
    pub g_latex: String,
    pub primary_title: String,
    pub primary_latex: String,
    pub secondary_title: String,
    pub secondary_latex: String,
    pub sample_x: f64,
    pub sample_mid: Option<f64>,
    pub sample_out: Option<f64>,
    /// Curve samples `(x, y)` for `f(x)` and `f^-1(x)` when `mode == "invers"`
    pub f_samples: Vec<(f64, f64)>,
    pub inv_samples: Vec<(f64, f64)>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ComplexArgandVisualTrace {
    pub expr_label: String,
    pub re_str: String,
    pub im_str: String,
    pub re_f64: f64,
    pub im_f64: f64,
    pub rect_str: String,
    pub conj_str: String,
    pub mod_sq_str: String,
    pub modulus_str: String,
    pub modulus_f64: f64,
    pub arg_deg_str: String,
    pub arg_deg_f64: f64,
    pub polar_str: String,
    pub euler_str: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BinomialBarItem {
    pub k: u32,
    pub prob_f64: f64,
    pub prob_str: String,
    pub is_target: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProbBayesBinomVisualTrace {
    /// `"binomial"` | `"bayes"`
    pub mode: String,
    pub main_label: String,
    pub main_value: String,
    pub secondary_label: String,
    pub secondary_value: String,
    pub extra_label: String,
    pub extra_value: String,
    /// Binomial bars
    pub bars: Vec<BinomialBarItem>,
    /// Bayes tree values: [P(A), P(A'), P(B|A), P(B|A'), P(A∩B), P(A'∩B), P(B), P(A|B)]
    pub bayes_probs: Vec<f64>,
    pub bayes_labels: Vec<String>,
}

// ============================================================================
// Rational & parsing helpers
// ============================================================================

fn fmt_rbig(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
}

fn fmt_rbig_clean(r: &RBig) -> String {
    if r.denominator().is_one() {
        return r.numerator().to_string();
    }
    let mut d = r.denominator().clone();
    let mut p2 = 0u32;
    let mut p5 = 0u32;
    let two = UBig::from(2u8);
    let five = UBig::from(5u8);
    let zero = UBig::ZERO;
    while (&d % &two) == zero {
        d /= &two;
        p2 += 1;
    }
    while (&d % &five) == zero {
        d /= &five;
        p5 += 1;
    }
    let dp = p2.max(p5);
    if d.is_one() && dp <= 6 {
        let scale = IBig::from(10u8).pow(dp as usize);
        let scaled = (r * RBig::from(scale)).numerator().clone();
        let neg = scaled < IBig::ZERO;
        let abs_s = scaled.abs().to_string();
        let dp_u = dp as usize;
        let formatted = if abs_s.len() <= dp_u {
            format!("0.{}{abs_s}", "0".repeat(dp_u - abs_s.len()))
        } else {
            let split = abs_s.len() - dp_u;
            format!("{}.{}", &abs_s[..split], &abs_s[split..])
        };
        let trimmed = formatted.trim_end_matches('0').trim_end_matches('.');
        if neg { format!("-{trimmed}") } else { trimmed.to_string() }
    } else {
        fmt_rbig(r)
    }
}

fn rbig_to_f64(r: &RBig) -> f64 {
    let n: f64 = r.numerator().to_string().parse().unwrap_or(0.0);
    let d: f64 = r.denominator().to_string().parse().unwrap_or(1.0);
    if d == 0.0 { 0.0 } else { n / d }
}

fn parse_rbig_lit(raw: &str) -> Result<RBig, MathError> {
    let s = raw.trim().replace(' ', "");
    if s.is_empty() {
        return Err(MathError::InvalidStepInput("Angka kosong".into()));
    }
    if let Some((num_s, den_s)) = s.split_once('/') {
        let n = parse_rbig_lit(num_s)?;
        let d = parse_rbig_lit(den_s)?;
        if d.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        return Ok(n / d);
    }
    let (neg, body) = if let Some(rest) = s.strip_prefix('-') {
        (true, rest)
    } else if let Some(rest) = s.strip_prefix('+') {
        (false, rest)
    } else {
        (false, s.as_str())
    };
    if let Some((ip, fp)) = body.split_once('.') {
        if !ip.chars().all(|c| c.is_ascii_digit())
            || !fp.chars().all(|c| c.is_ascii_digit())
            || (ip.is_empty() && fp.is_empty())
        {
            return Err(MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")));
        }
        let digits = format!("{}{}", if ip.is_empty() { "0" } else { ip }, fp);
        let num = IBig::from_str_radix(&digits, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")))?;
        let den = UBig::from(10u8).pow(fp.len());
        Ok(RBig::from_parts(if neg { -num } else { num }, den))
    } else {
        if !body.chars().all(|c| c.is_ascii_digit()) {
            return Err(MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")));
        }
        let num = IBig::from_str_radix(body, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")))?;
        Ok(RBig::from(if neg { -num } else { num }))
    }
}

#[inline]
fn fast_call_inner<'a>(s: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    let trimmed = s.trim();
    if !trimmed.ends_with(')') {
        return None;
    }
    for &p in prefixes {
        if trimmed.len() > p.len()
            && trimmed.is_char_boundary(p.len())
            && trimmed[..p.len()].eq_ignore_ascii_case(p)
        {
            let rest = trimmed[p.len()..].trim();
            if rest.starts_with('(') && rest.ends_with(')') {
                return Some(&rest[1..rest.len() - 1]);
            }
        }
    }
    None
}

#[inline]
fn match_call(raw: &str, prefixes: &[&str]) -> bool {
    if !raw.contains('(') {
        return false;
    }
    if fast_call_inner(raw, prefixes).is_some() {
        return true;
    }
    if raw.contains('\\') {
        let s = sanitize_latex_decorations(raw);
        return fast_call_inner(&s, prefixes).is_some();
    }
    false
}

fn split_top_commas(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut depth = 0i32;
    for ch in input.chars() {
        match ch {
            '(' | '[' | '{' => {
                depth += 1;
                cur.push(ch);
            }
            ')' | ']' | '}' => {
                depth -= 1;
                cur.push(ch);
            }
            ',' if depth == 0 => {
                let t = cur.trim().to_string();
                if !t.is_empty() {
                    out.push(t);
                }
                cur.clear();
            }
            _ => cur.push(ch),
        }
    }
    let t = cur.trim().to_string();
    if !t.is_empty() {
        out.push(t);
    }
    out
}

// ============================================================================
// Zero-allocation detectors
// ============================================================================

#[must_use]
pub fn is_linear_prog_expr_str(raw: &str) -> bool {
    match_call(raw, &["proglin", "linearprog"])
}

#[must_use]
pub fn is_func_comp_inv_expr_str(raw: &str) -> bool {
    match_call(raw, &["komposisi", "invers"])
}

#[must_use]
pub fn is_complex_expr_str(raw: &str) -> bool {
    match_call(raw, &["kompleks", "argand"])
}

#[must_use]
pub fn is_prob_bayes_binom_expr_str(raw: &str) -> bool {
    match_call(raw, &["binomial", "bayes"])
}

#[must_use]
pub fn is_senior_high_direct_expr_str(raw: &str) -> bool {
    if !raw.contains('(') {
        return false;
    }
    match_call(
        raw,
        &[
            "proglin",
            "linearprog",
            "komposisi",
            "invers",
            "kompleks",
            "argand",
            "binomial",
            "bayes",
        ],
    )
}

// ============================================================================
// 1. Program Linear 2 Variabel (Exact Rational Corner-Point Method)
// ============================================================================

/// Extracts `(a, b, c)` from a linear expression `a*x + b*y + c`.
fn extract_linear_2d(expr: &Expr) -> Result<(RBig, RBig, RBig), MathError> {
    let zero = RBig::ZERO;
    let one = RBig::ONE;
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Ok((zero.clone(), zero, r.clone())),
        Expr::Var(v) if v == "x" => Ok((one, zero.clone(), zero)),
        Expr::Var(v) if v == "y" => Ok((zero.clone(), one, zero)),
        Expr::Unary { op: UnaryOp::Neg, expr: inner } => {
            let (a, b, c) = extract_linear_2d(inner)?;
            Ok((-a, -b, -c))
        }
        Expr::Unary { op: UnaryOp::Pos, expr: inner } => extract_linear_2d(inner),
        Expr::Binary { op: BinaryOp::Add, left: l, right: r } => {
            let (a1, b1, c1) = extract_linear_2d(l)?;
            let (a2, b2, c2) = extract_linear_2d(r)?;
            Ok((a1 + a2, b1 + b2, c1 + c2))
        }
        Expr::Binary { op: BinaryOp::Sub, left: l, right: r } => {
            let (a1, b1, c1) = extract_linear_2d(l)?;
            let (a2, b2, c2) = extract_linear_2d(r)?;
            Ok((a1 - a2, b1 - b2, c1 - c2))
        }
        Expr::Binary { op: BinaryOp::Mul, left: l, right: r } => {
            let (a1, b1, c1) = extract_linear_2d(l)?;
            let (a2, b2, c2) = extract_linear_2d(r)?;
            if a1.is_zero() && b1.is_zero() {
                Ok((&c1 * &a2, &c1 * &b2, &c1 * &c2))
            } else if a2.is_zero() && b2.is_zero() {
                Ok((&c2 * &a1, &c2 * &b1, &c2 * &c1))
            } else {
                Err(MathError::InvalidStepInput("Program linear hanya mendukung persamaan linear x dan y.".into()))
            }
        }
        Expr::Binary { op: BinaryOp::Div, left: l, right: r } => {
            let (a1, b1, c1) = extract_linear_2d(l)?;
            let (a2, b2, c2) = extract_linear_2d(r)?;
            if !a2.is_zero() || !b2.is_zero() || c2.is_zero() {
                return Err(MathError::InvalidStepInput("Pembagi pada program linear harus konstanta bukan nol.".into()));
            }
            Ok((a1 / &c2, b1 / &c2, c1 / c2))
        }
        _ => Err(MathError::InvalidStepInput("Kendala/tujuan program linear harus berbentuk ax + by.".into())),
    }
}

pub fn eval_linear_prog_str(
    raw: &str,
) -> Result<(String, String, String, String, String, LinearProgVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = fast_call_inner(s.trim(), &["proglin", "linearprog"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format: proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)".into(),
        )
    })?;
    let parts = split_top_commas(inner);
    if parts.len() < 2 {
        return Err(MathError::InvalidStepInput(
            "Program linear butuh fungsi tujuan dan minimal 1 kendala.".into(),
        ));
    }

    let obj_raw = parts[0].trim();
    let obj_lower = obj_raw.to_ascii_lowercase();
    let (maximize, obj_expr_str) = if let Some(rest) = obj_lower.strip_prefix("max:") {
        (true, obj_raw[obj_raw.len() - rest.len()..].trim())
    } else if let Some(rest) = obj_lower.strip_prefix("maks:") {
        (true, obj_raw[obj_raw.len() - rest.len()..].trim())
    } else if let Some(rest) = obj_lower.strip_prefix("min:") {
        (false, obj_raw[obj_raw.len() - rest.len()..].trim())
    } else {
        (true, obj_raw)
    };
    let obj_ast = parse_expr(obj_expr_str)?;
    let (cx, cy, c0) = extract_linear_2d(&obj_ast)?;

    // Parse constraints: a*x + b*y <= rhs  (or >= rhs)
    #[derive(Clone)]
    struct Constraint {
        a: RBig,
        b: RBig,
        rhs: RBig,
        is_le: bool,
        label: String,
    }
    let mut constraints: Vec<Constraint> = Vec::new();
    let mut has_x_nonneg = false;
    let mut has_y_nonneg = false;

    for raw_c in &parts[1..] {
        let c_str = raw_c
            .replace("\\le", "<=")
            .replace("\\ge", ">=")
            .replace('≤', "<=")
            .replace('≥', ">=");
        let (lhs_s, rhs_s, is_le) = if let Some((l, r)) = c_str.split_once("<=") {
            (l.trim(), r.trim(), true)
        } else if let Some((l, r)) = c_str.split_once(">=") {
            (l.trim(), r.trim(), false)
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "Kendala `{raw_c}` harus memakai <= atau >="
            )));
        };
        let (al, bl, cl) = extract_linear_2d(&parse_expr(lhs_s)?)?;
        let (ar, br, cr) = extract_linear_2d(&parse_expr(rhs_s)?)?;
        let a = al - ar;
        let b = bl - br;
        let rhs = cr - cl;
        if a > RBig::ZERO && b.is_zero() && rhs.is_zero() && !is_le {
            has_x_nonneg = true;
        }
        if a.is_zero() && b > RBig::ZERO && rhs.is_zero() && !is_le {
            has_y_nonneg = true;
        }
        constraints.push(Constraint {
            a,
            b,
            rhs,
            is_le,
            label: raw_c.trim().to_string(),
        });
    }
    if !has_x_nonneg {
        constraints.push(Constraint {
            a: RBig::ONE,
            b: RBig::ZERO,
            rhs: RBig::ZERO,
            is_le: false,
            label: "x >= 0".into(),
        });
    }
    if !has_y_nonneg {
        constraints.push(Constraint {
            a: RBig::ZERO,
            b: RBig::ONE,
            rhs: RBig::ZERO,
            is_le: false,
            label: "y >= 0".into(),
        });
    }

    // Intersect every pair of boundary lines exactly using Cramer's rule
    let mut feasible_pts: Vec<(RBig, RBig)> = Vec::new();
    for i in 0..constraints.len() {
        for j in (i + 1)..constraints.len() {
            let c1 = &constraints[i];
            let c2 = &constraints[j];
            let det = &c1.a * &c2.b - &c2.a * &c1.b;
            if det.is_zero() {
                continue;
            }
            let x = (&c1.rhs * &c2.b - &c2.rhs * &c1.b) / &det;
            let y = (&c1.a * &c2.rhs - &c2.a * &c1.rhs) / &det;
            let ok = constraints.iter().all(|cn| {
                let lhs_val = &cn.a * &x + &cn.b * &y;
                if cn.is_le { lhs_val <= cn.rhs } else { lhs_val >= cn.rhs }
            });
            if ok && !feasible_pts.iter().any(|(px, py)| px == &x && py == &y) {
                feasible_pts.push((x, y));
            }
        }
    }

    if feasible_pts.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Tidak ada daerah layak (kendala saling bertentangan).".into(),
        ));
    }

    // Order polygon vertices counter-clockwise around centroid
    let n_f = feasible_pts.len() as f64;
    let mean_x = feasible_pts.iter().map(|(x, _)| rbig_to_f64(x)).sum::<f64>() / n_f;
    let mean_y = feasible_pts.iter().map(|(_, y)| rbig_to_f64(y)).sum::<f64>() / n_f;
    feasible_pts.sort_by(|(x1, y1), (x2, y2)| {
        let a1 = (rbig_to_f64(y1) - mean_y).atan2(rbig_to_f64(x1) - mean_x);
        let a2 = (rbig_to_f64(y2) - mean_y).atan2(rbig_to_f64(x2) - mean_x);
        a1.total_cmp(&a2)
    });

    // Evaluate objective Z at each corner point
    let z_vals: Vec<RBig> = feasible_pts
        .iter()
        .map(|(x, y)| &cx * x + &cy * y + &c0)
        .collect();
    let mut best_idx = 0usize;
    for i in 1..z_vals.len() {
        let better = if maximize {
            z_vals[i] > z_vals[best_idx]
        } else {
            z_vals[i] < z_vals[best_idx]
        };
        if better {
            best_idx = i;
        }
    }

    let opt_x_s = fmt_rbig_clean(&feasible_pts[best_idx].0);
    let opt_y_s = fmt_rbig_clean(&feasible_pts[best_idx].1);
    let opt_z_s = fmt_rbig_clean(&z_vals[best_idx]);
    let kind_word = if maximize { "Maksimum" } else { "Minimum" };

    let corners: Vec<LpCornerPoint> = feasible_pts
        .iter()
        .enumerate()
        .map(|(i, (x, y))| LpCornerPoint {
            x_str: fmt_rbig_clean(x),
            y_str: fmt_rbig_clean(y),
            x_f64: rbig_to_f64(x),
            y_f64: rbig_to_f64(y),
            z_str: fmt_rbig_clean(&z_vals[i]),
            z_f64: rbig_to_f64(&z_vals[i]),
            is_optimal: z_vals[i] == z_vals[best_idx],
        })
        .collect();

    let polygon: Vec<(f64, f64)> = corners.iter().map(|c| (c.x_f64, c.y_f64)).collect();
    let lines: Vec<LpLineSpec> = constraints
        .iter()
        .filter(|c| !(c.a.is_zero() && c.rhs.is_zero()) && !(c.b.is_zero() && c.rhs.is_zero()))
        .map(|c| LpLineSpec {
            label: c.label.clone(),
            a: rbig_to_f64(&c.a),
            b: rbig_to_f64(&c.b),
            c: rbig_to_f64(&c.rhs),
            is_le: c.is_le,
        })
        .collect();

    let corner_summary = corners
        .iter()
        .map(|c| format!("({}, {}) -> Z={}", c.x_str, c.y_str, c.z_str))
        .collect::<Vec<_>>()
        .join(", ");

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Tentukan daerah himpunan penyelesaian (DHP) dari {} kendala di kuadran I.", constraints.len()),
            left_latex: format!(r"\text{{Tujuan ({kind_word})}}"),
            right_latex: format!(r"Z = {}", obj_ast.to_latex()),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Uji semua {} titik pojok daerah layak: {corner_summary}.", corners.len()),
            left_latex: r"\text{Titik pojok}".into(),
            right_latex: format!(r"{}\;\text{{titik layak}}", corners.len()),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Nilai {kind_word} adalah Z = {opt_z_s} pada titik pojok ({opt_x_s}, {opt_y_s})."),
            left_latex: format!(r"Z_{{\text{{{kind_word}}}}}"),
            right_latex: format!(r"{opt_z_s}\;\text{{di}}\;({opt_x_s}, {opt_y_s})"),
            sub_steps: Vec::new(),
        },
    ];

    let visual = LinearProgVisualTrace {
        maximize,
        objective_label: format!("{kind_word} Z = {obj_expr_str}"),
        lines,
        polygon,
        corners,
        opt_x_str: opt_x_s.clone(),
        opt_y_str: opt_y_s.clone(),
        opt_z_str: opt_z_s.clone(),
    };

    Ok((
        "sma_linear_prog".into(),
        format!("Program Linear 2 Variabel ({kind_word})"),
        format!(r"\text{{proglin}}({obj_expr_str})"),
        format!("Z_{} = {opt_z_s} di ({opt_x_s}, {opt_y_s})", if maximize { "max" } else { "min" }),
        format!(r"Z = {opt_z_s}\;\text{{di}}\;({opt_x_s}, {opt_y_s})"),
        visual,
        steps,
    ))
}

// ============================================================================
// 2. Fungsi Komposisi & Fungsi Invers (Exact Symbolic + Plot Trace)
// ============================================================================

fn subst_var(expr: &Expr, var: &str, repl: &Expr) -> Expr {
    match expr {
        Expr::Var(v) if v == var => repl.clone(),
        Expr::Unary { op, expr: inner } => Expr::Unary {
            op: *op,
            expr: Box::new(subst_var(inner, var, repl)),
        },
        Expr::Binary { op, left: l, right: r } => Expr::Binary {
            op: *op,
            left: Box::new(subst_var(l, var, repl)),
            right: Box::new(subst_var(r, var, repl)),
        },
        Expr::Call { name, args } => Expr::Call {
            name: name.clone(),
            args: args.iter().map(|a| subst_var(a, var, repl)).collect(),
        },
        _ => expr.clone(),
    }
}

/// Extracts `(a, b)` if `expr` is linear `a*x + b` with exact rational coefficients.
fn extract_linear_1d(expr: &Expr) -> Option<(RBig, RBig)> {
    let (ax, ay, c) = extract_linear_2d(expr).ok()?;
    if !ay.is_zero() {
        return None;
    }
    Some((ax, c))
}

fn fmt_linear_1d_expr(a: &RBig, b: &RBig) -> String {
    let a_s = fmt_rbig_clean(a);
    let b_abs = fmt_rbig_clean(&b.clone().abs());
    let ax = if a.is_zero() {
        String::new()
    } else if a == &RBig::ONE {
        "x".into()
    } else if a == &-RBig::ONE {
        "-x".into()
    } else {
        format!("{a_s}*x")
    };
    if ax.is_empty() {
        fmt_rbig_clean(b)
    } else if b.is_zero() {
        ax
    } else if b < &RBig::ZERO {
        format!("{ax} - {b_abs}")
    } else {
        format!("{ax} + {b_abs}")
    }
}

pub fn eval_func_comp_inv_str(
    raw: &str,
) -> Result<(String, String, String, String, String, FuncCompInvVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let trimmed = s.trim();

    // A. Komposisi: komposisi(f(x), g(x))
    if let Some(inner) = fast_call_inner(trimmed, &["komposisi"]) {
        let parts = split_top_commas(inner);
        if parts.len() != 2 {
            return Err(MathError::InvalidStepInput(
                "Format komposisi: komposisi(2*x + 3, x^2 - 1)".into(),
            ));
        }
        let f_ast = parse_expr(&parts[0])?;
        let g_ast = parse_expr(&parts[1])?;
        let fg_ast = simplify_expr(&subst_var(&f_ast, "x", &g_ast));
        let gf_ast = simplify_expr(&subst_var(&g_ast, "x", &f_ast));

        let empty_f64 = BTreeMap::new();
        let sample_x = 2.0;
        let g2 = g_ast.eval_f64("x", sample_x, &empty_f64);
        let fg2 = fg_ast.eval_f64("x", sample_x, &empty_f64);

        let f_tex = f_ast.to_latex();
        let g_tex = g_ast.to_latex();
        let fg_tex = fg_ast.to_latex();
        let gf_tex = gf_ast.to_latex();

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Fungsi komposisi (f ∘ g)(x) berarti memasukkan seluruh rumus g(x) ke setiap variabel x di f(x).".into(),
                left_latex: format!(r"f(x) = {f_tex}"),
                right_latex: format!(r"g(x) = {g_tex}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Substitusikan x -> g(x) ke f(x) lalu sederhanakan menjadi {fg_tex}."),
                left_latex: r"(f \circ g)(x) = f(g(x))".into(),
                right_latex: fg_tex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Sebagai pembanding, arah sebaliknya (g ∘ f)(x) = {gf_tex}. Pada x = 2: g(2) = {g2:.3} -> f(g(2)) = {fg2:.3}."),
                left_latex: r"(g \circ f)(x)".into(),
                right_latex: gf_tex.clone(),
                sub_steps: Vec::new(),
            },
        ];

        let visual = FuncCompInvVisualTrace {
            mode: "komposisi".into(),
            f_latex: f_tex,
            g_latex: g_tex,
            primary_title: "(f ∘ g)(x)".into(),
            primary_latex: fg_tex.clone(),
            secondary_title: "(g ∘ f)(x)".into(),
            secondary_latex: gf_tex,
            sample_x,
            sample_mid: if g2.is_finite() { Some(g2) } else { None },
            sample_out: if fg2.is_finite() { Some(fg2) } else { None },
            f_samples: Vec::new(),
            inv_samples: Vec::new(),
        };

        return Ok((
            "sma_func_comp_inv".into(),
            "Fungsi Komposisi (f ∘ g)(x) (SMA)".into(),
            format!(r"\text{{komposisi}}({}, {})", parts[0], parts[1]),
            format!("(f∘g)(x) = {}", fg_ast.to_plain_string()),
            format!(r"(f \circ g)(x) = {fg_tex}"),
            visual,
            steps,
        ));
    }

    // B. Invers: invers(f(x)) for linear ax+b and rational linear (ax+b)/(cx+d)
    if let Some(inner) = fast_call_inner(trimmed, &["invers"]) {
        let f_ast = parse_expr(inner.trim())?;
        let f_tex = f_ast.to_latex();

        let (inv_str, domain_note) = if let Some((a, b)) = extract_linear_1d(&f_ast) {
            if a.is_zero() {
                return Err(MathError::InvalidStepInput("Fungsi konstan tidak memiliki invers.".into()));
            }
            let inv_a = RBig::ONE / &a;
            let inv_b = -&b / &a;
            (fmt_linear_1d_expr(&inv_a, &inv_b), "Semua bilangan real (R)".to_string())
        } else if let Expr::Binary { op: BinaryOp::Div, left: num_e, right: den_e } = &f_ast {
            let Some((a, b)) = extract_linear_1d(num_e) else {
                return Err(MathError::InvalidStepInput(
                    "Invers mendukung bentuk linear ax + b atau pecahan linear (ax + b)/(cx + d).".into(),
                ));
            };
            let Some((c, d)) = extract_linear_1d(den_e) else {
                return Err(MathError::InvalidStepInput(
                    "Penyebut fungsi invers harus linear cx + d.".into(),
                ));
            };
            let det = &a * &d - &b * &c;
            if det.is_zero() {
                return Err(MathError::InvalidStepInput("Fungsi konstan (ad - bc = 0) tidak memiliki invers.".into()));
            }
            // Inverse of (ax + b)/(cx + d) is (-dx + b)/(cx - a)
            let num_inv = fmt_linear_1d_expr(&(-&d), &b);
            let den_inv = fmt_linear_1d_expr(&c, &(-&a));
            let asymp = if !c.is_zero() {
                format!("x ≠ {}", fmt_rbig_clean(&(&a / &c)))
            } else {
                "Semua bilangan real".into()
            };
            (format!("({num_inv}) / ({den_inv})"), asymp)
        } else {
            return Err(MathError::InvalidStepInput(
                "Invers saat ini mendukung fungsi linear ax + b dan pecahan linear (ax + b)/(cx + d).".into(),
            ));
        };

        let inv_ast = simplify_expr(&parse_expr(&inv_str)?);
        let inv_tex = inv_ast.to_latex();

        // Sample curves for visual y = x reflection check
        let empty_f64 = BTreeMap::new();
        let mut f_samples = Vec::new();
        let mut inv_samples = Vec::new();
        for i in -20..=20 {
            let xv = (i as f64) * 0.25;
            let yf = f_ast.eval_f64("x", xv, &empty_f64);
            if yf.is_finite() && yf.abs() <= 8.0 {
                f_samples.push((xv, yf));
            }
            let yi = inv_ast.eval_f64("x", xv, &empty_f64);
            if yi.is_finite() && yi.abs() <= 8.0 {
                inv_samples.push((xv, yi));
            }
        }

        let sample_x = 2.0;
        let f2 = f_ast.eval_f64("x", sample_x, &empty_f64);
        let back2 = if f2.is_finite() {
            inv_ast.eval_f64("x", f2, &empty_f64)
        } else {
            f64::NAN
        };

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Misalkan y = f(x), lalu nyatakan x dalam variabel y.".into(),
                left_latex: "y".into(),
                right_latex: f_tex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Tukar variabel y kembali menjadi x untuk memperoleh rumus fungsi invers f⁻¹(x).".into(),
                left_latex: r"f^{-1}(x)".into(),
                right_latex: inv_tex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Syarat domain invers: {domain_note}. Grafik f⁻¹(x) selalu merupakan cerminan f(x) terhadap garis y = x."),
                left_latex: r"f^{-1}(f(x))".into(),
                right_latex: "x".into(),
                sub_steps: Vec::new(),
            },
        ];

        let visual = FuncCompInvVisualTrace {
            mode: "invers".into(),
            f_latex: f_tex,
            g_latex: domain_note.clone(),
            primary_title: "f⁻¹(x)".into(),
            primary_latex: inv_tex.clone(),
            secondary_title: "Domain Invers".into(),
            secondary_latex: domain_note,
            sample_x,
            sample_mid: if f2.is_finite() { Some(f2) } else { None },
            sample_out: if back2.is_finite() { Some(back2) } else { None },
            f_samples,
            inv_samples,
        };

        return Ok((
            "sma_func_comp_inv".into(),
            "Fungsi Invers f⁻¹(x) (SMA)".into(),
            format!(r"\text{{invers}}({})", inner.trim()),
            format!("f^-1(x) = {}", inv_ast.to_plain_string()),
            format!(r"f^{{-1}}(x) = {inv_tex}"),
            visual,
            steps,
        ));
    }

    Err(MathError::InvalidStepInput(
        "Format: komposisi(2*x + 3, x^2 - 1) atau invers((2*x + 1)/(x - 3))".into(),
    ))
}

// ============================================================================
// 3. Bilangan Kompleks & Bidang Argand (Exact Rational Complex Engine)
// ============================================================================

#[derive(Clone, Debug)]
struct ExactComplex {
    re: RBig,
    im: RBig,
}

impl ExactComplex {
    fn new(re: RBig, im: RBig) -> Self {
        Self { re, im }
    }
    fn add(&self, o: &Self) -> Self {
        Self::new(&self.re + &o.re, &self.im + &o.im)
    }
    fn sub(&self, o: &Self) -> Self {
        Self::new(&self.re - &o.re, &self.im - &o.im)
    }
    fn mul(&self, o: &Self) -> Self {
        Self::new(
            &self.re * &o.re - &self.im * &o.im,
            &self.re * &o.im + &self.im * &o.re,
        )
    }
    fn div(&self, o: &Self) -> Result<Self, MathError> {
        let denom = &o.re * &o.re + &o.im * &o.im;
        if denom.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        let re = (&self.re * &o.re + &self.im * &o.im) / &denom;
        let im = (&self.im * &o.re - &self.re * &o.im) / &denom;
        Ok(Self::new(re, im))
    }
    fn pow_u32(&self, n: u32) -> Self {
        let mut acc = Self::new(RBig::ONE, RBig::ZERO);
        let mut base = self.clone();
        let mut exp = n;
        while exp > 0 {
            if exp & 1 == 1 {
                acc = acc.mul(&base);
            }
            base = base.mul(&base);
            exp >>= 1;
        }
        acc
    }
    fn format_rect(&self) -> String {
        let re_s = fmt_rbig_clean(&self.re);
        let im_abs = self.im.clone().abs();
        let im_abs_s = fmt_rbig_clean(&im_abs);
        let im_unit = if im_abs == RBig::ONE {
            "i".to_string()
        } else {
            format!("{im_abs_s}i")
        };
        if self.im.is_zero() {
            re_s
        } else if self.re.is_zero() {
            if self.im < RBig::ZERO { format!("-{im_unit}") } else { im_unit }
        } else if self.im < RBig::ZERO {
            format!("{re_s} - {im_unit}")
        } else {
            format!("{re_s} + {im_unit}")
        }
    }
}

fn eval_complex_ast(expr: &Expr) -> Result<ExactComplex, MathError> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Ok(ExactComplex::new(r.clone(), RBig::ZERO)),
        Expr::Var(v) if v == "i" => Ok(ExactComplex::new(RBig::ZERO, RBig::ONE)),
        Expr::Unary { op: UnaryOp::Neg, expr: inner } => {
            let z = eval_complex_ast(inner)?;
            Ok(ExactComplex::new(-z.re, -z.im))
        }
        Expr::Unary { op: UnaryOp::Pos, expr: inner } => eval_complex_ast(inner),
        Expr::Binary { op: BinaryOp::Add, left: l, right: r } => Ok(eval_complex_ast(l)?.add(&eval_complex_ast(r)?)),
        Expr::Binary { op: BinaryOp::Sub, left: l, right: r } => Ok(eval_complex_ast(l)?.sub(&eval_complex_ast(r)?)),
        Expr::Binary { op: BinaryOp::Mul, left: l, right: r } => Ok(eval_complex_ast(l)?.mul(&eval_complex_ast(r)?)),
        Expr::Binary { op: BinaryOp::Div, left: l, right: r } => eval_complex_ast(l)?.div(&eval_complex_ast(r)?),
        Expr::Binary { op: BinaryOp::Pow, left: l, right: r } => {
            let base = eval_complex_ast(l)?;
            let exp_z = eval_complex_ast(r)?;
            if !exp_z.im.is_zero() || !exp_z.re.denominator().is_one() {
                return Err(MathError::InvalidStepInput(
                    "Pangkat bilangan kompleks eksak mendukung pangkat bilangan bulat (misal -12..12).".into(),
                ));
            }
            let n: i32 = exp_z
                .re
                .numerator()
                .to_string()
                .parse()
                .map_err(|_| MathError::ExponentTooLarge(999))?;
            if n.abs() > 16 {
                return Err(MathError::ExponentTooLarge(n as i64));
            }
            if n >= 0 {
                Ok(base.pow_u32(n as u32))
            } else {
                let pos = base.pow_u32((-n) as u32);
                ExactComplex::new(RBig::ONE, RBig::ZERO).div(&pos)
            }
        }
        _ => Err(MathError::InvalidStepInput(
            "Ekspresi kompleks hanya mendukung angka, i, dan operator +, -, *, /, ^.".into(),
        )),
    }
}

pub fn eval_complex_str(
    raw: &str,
) -> Result<(String, String, String, String, String, ComplexArgandVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = fast_call_inner(s.trim(), &["kompleks", "argand"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format kompleks: kompleks(3 + 4i), kompleks((2+3i)*(4-i)), atau kompleks((1+i)^4)".into(),
        )
    })?;
    let ast = parse_expr(inner.trim())?;
    let z = eval_complex_ast(&ast)?;
    let conj = ExactComplex::new(z.re.clone(), -&z.im);
    let mod_sq = &z.re * &z.re + &z.im * &z.im;
    let re_f = rbig_to_f64(&z.re);
    let im_f = rbig_to_f64(&z.im);
    let mod_f = (re_f * re_f + im_f * im_f).sqrt();
    let arg_deg = im_f.atan2(re_f).to_degrees();
    let arg_deg_clean = if arg_deg.abs() < 1e-12 { 0.0 } else { arg_deg };

    let re_s = fmt_rbig_clean(&z.re);
    let im_s = fmt_rbig_clean(&z.im);
    let rect_s = z.format_rect();
    let conj_s = conj.format_rect();
    let mod_sq_s = fmt_rbig_clean(&mod_sq);
    let mod_s = if (mod_f - mod_f.round()).abs() < 1e-10 {
        format!("{}", mod_f.round() as i64)
    } else {
        format!("√({mod_sq_s}) ≈ {mod_f:.4}")
    };
    let arg_s = if (arg_deg_clean - arg_deg_clean.round()).abs() < 1e-9 {
        format!("{}°", arg_deg_clean.round() as i64)
    } else {
        format!("{arg_deg_clean:.2}°")
    };
    let polar_s = format!("{mod_s}(cos {arg_s} + i sin {arg_s})");
    let euler_s = format!("{mod_s} · e^(i·{arg_s})");

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Evaluasi bentuk Kartesius z = a + bi dengan aturan i² = -1.".into(),
            left_latex: "z".into(),
            right_latex: rect_s.clone(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Hitung modulus r = √(a² + b²) = √({mod_sq_s}) dan argumen θ = atan2({im_s}, {re_s}) = {arg_s}."),
            left_latex: format!(r"|z| = \sqrt{{{mod_sq_s}}}"),
            right_latex: format!(r"\theta = {arg_s}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Konjugat z̄ = {conj_s}, bentuk polar {polar_s}, dan bentuk Euler {euler_s}."),
            left_latex: r"\bar{z}".into(),
            right_latex: conj_s.clone(),
            sub_steps: Vec::new(),
        },
    ];

    let visual = ComplexArgandVisualTrace {
        expr_label: inner.trim().to_string(),
        re_str: re_s,
        im_str: im_s,
        re_f64: re_f,
        im_f64: im_f,
        rect_str: rect_s.clone(),
        conj_str: conj_s,
        mod_sq_str: mod_sq_s,
        modulus_str: mod_s,
        modulus_f64: mod_f,
        arg_deg_str: arg_s,
        arg_deg_f64: arg_deg_clean,
        polar_str: polar_s,
        euler_str: euler_s,
    };

    Ok((
        "sma_complex_argand".into(),
        "Bilangan Kompleks & Bidang Argand (SMA/Kuliah)".into(),
        format!(r"\text{{kompleks}}({})", inner.trim()),
        format!("z = {rect_s}"),
        format!(r"z = {rect_s}"),
        visual,
        steps,
    ))
}

// ============================================================================
// 4. Distribusi Binomial & Pohon Peluang Teorema Bayes (Exact RBig)
// ============================================================================

fn strip_eq_key(p: &str) -> &str {
    p.split_once('=').map(|(_, v)| v.trim()).unwrap_or(p.trim())
}

fn rbig_pow_u32(base: &RBig, exp: u32) -> RBig {
    let mut acc = RBig::ONE;
    let mut b = base.clone();
    let mut e = exp;
    while e > 0 {
        if e & 1 == 1 {
            acc *= &b;
        }
        b = &b * &b;
        e >>= 1;
    }
    acc
}

pub fn eval_prob_bayes_binom_str(
    raw: &str,
) -> Result<(String, String, String, String, String, ProbBayesBinomVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let trimmed = s.trim();

    // A. Binomial: binomial(n, k, p) or binomial(n=5, k=2, p=0.4)
    if let Some(inner) = fast_call_inner(trimmed, &["binomial"]) {
        let parts = split_top_commas(inner);
        if parts.len() != 3 {
            return Err(MathError::InvalidStepInput(
                "Format binomial: binomial(5, 2, 0.4) atau binomial(n=5, k=2, p=1/2)".into(),
            ));
        }
        let n: u32 = strip_eq_key(&parts[0])
            .parse()
            .map_err(|_| MathError::InvalidStepInput("Parameter n harus bilangan bulat >= 1.".into()))?;
        let k: u32 = strip_eq_key(&parts[1])
            .parse()
            .map_err(|_| MathError::InvalidStepInput("Parameter k harus bilangan bulat >= 0.".into()))?;
        let p = parse_rbig_lit(strip_eq_key(&parts[2]))?;

        if n == 0 || n > 20 {
            return Err(MathError::ResourceLimitExceeded("Distribusi Binomial visual mendukung n = 1..20.".into()));
        }
        if k > n {
            return Err(MathError::InvalidStepInput("Nilai k tidak boleh lebih besar dari n.".into()));
        }
        if p < RBig::ZERO || p > RBig::ONE {
            return Err(MathError::InvalidStepInput("Peluang p harus berada di rentang 0 sampai 1.".into()));
        }

        let q = RBig::ONE - &p;
        let mut bars = Vec::with_capacity((n + 1) as usize);
        let mut cdf_k = RBig::ZERO;
        let mut pmf_k = RBig::ZERO;

        for j in 0..=n {
            let comb_val = exact_ncr(n as u64, j as u64)?;
            let comb_r = match comb_val {
                ExactValue::Rational(r) => r,
                _ => return Err(MathError::InvalidStepInput("Gagal menghitung kombinasi C(n,k).".into())),
            };
            let prob = comb_r * rbig_pow_u32(&p, j) * rbig_pow_u32(&q, n - j);
            if j <= k {
                cdf_k += &prob;
            }
            if j == k {
                pmf_k = prob.clone();
            }
            let pf = rbig_to_f64(&prob);
            bars.push(BinomialBarItem {
                k: j,
                prob_f64: pf,
                prob_str: format!("{:.4}", pf),
                is_target: j == k,
            });
        }

        let mean = RBig::from(n) * &p;
        let var = &mean * &q;
        let comb_k = exact_ncr(n as u64, k as u64)?;
        let pmf_f = rbig_to_f64(&pmf_k);
        let cdf_f = rbig_to_f64(&cdf_k);
        let p_s = fmt_rbig_clean(&p);
        let q_s = fmt_rbig_clean(&q);
        let mean_s = fmt_rbig_clean(&mean);
        let var_s = fmt_rbig_clean(&var);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Percobaan Binomial dengan n = {n}, target k = {k}, peluang sukses p = {p_s}, gagal q = 1 - p = {q_s}."),
                left_latex: format!(r"X \sim B({n}, {p_s})"),
                right_latex: format!(r"\binom{{{n}}}{{{k}}} = {comb_k}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Hitung P(X = {k}) = C({n},{k}) · ({p_s})^{k} · ({q_s})^{}.", n - k),
                left_latex: format!(r"P(X = {k})"),
                right_latex: format!(r"{} \approx {:.4}", fmt_rbig(&pmf_k), pmf_f),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Peluang kumulatif P(X ≤ {k}) ≈ {cdf_f:.4} ({:.2}%), rata-rata μ = np = {mean_s}, varians σ² = {var_s}.", cdf_f * 100.0),
                left_latex: format!(r"P(X \le {k}) \approx {cdf_f:.4}"),
                right_latex: format!(r"\mu = {mean_s},\;\; \sigma^2 = {var_s}"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = ProbBayesBinomVisualTrace {
            mode: "binomial".into(),
            main_label: format!("P(X = {k})"),
            main_value: format!("{:.4} ({:.2}%)", pmf_f, pmf_f * 100.0),
            secondary_label: format!("P(X ≤ {k})"),
            secondary_value: format!("{:.4} ({:.2}%)", cdf_f, cdf_f * 100.0),
            extra_label: "Rata-rata μ / Varians σ²".into(),
            extra_value: format!("{mean_s} / {var_s}"),
            bars,
            bayes_probs: Vec::new(),
            bayes_labels: Vec::new(),
        };

        return Ok((
            "sma_prob_bayes_binom".into(),
            format!("Distribusi Binomial B({n}, {p_s}) (SMA/Kuliah)"),
            format!(r"\text{{binomial}}({n}, {k}, {p_s})"),
            format!("P(X={k}) ≈ {pmf_f:.4} ({:.2}%)", pmf_f * 100.0),
            format!(r"P(X={k}) \approx {pmf_f:.4}"),
            visual,
            steps,
        ));
    }

    // B. Bayes: bayes(P(A), P(B|A), P(B|A'))
    if let Some(inner) = fast_call_inner(trimmed, &["bayes"]) {
        let parts = split_top_commas(inner);
        if parts.len() != 3 {
            return Err(MathError::InvalidStepInput(
                "Format Bayes: bayes(P(A), P(B|A), P(B|A')), misal bayes(0.02, 0.95, 0.05)".into(),
            ));
        }
        let p_a = parse_rbig_lit(strip_eq_key(&parts[0]))?;
        let p_b_given_a = parse_rbig_lit(strip_eq_key(&parts[1]))?;
        let p_b_given_na = parse_rbig_lit(strip_eq_key(&parts[2]))?;

        for (name, val) in [("P(A)", &p_a), ("P(B|A)", &p_b_given_a), ("P(B|A')", &p_b_given_na)] {
            if val < &RBig::ZERO || val > &RBig::ONE {
                return Err(MathError::InvalidStepInput(format!("{name} harus antara 0 dan 1.")));
            }
        }
        let p_na = RBig::ONE - &p_a;
        let p_ab = &p_a * &p_b_given_a;
        let p_nab = &p_na * &p_b_given_na;
        let p_b = &p_ab + &p_nab;
        if p_b.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        let p_a_given_b = &p_ab / &p_b;

        let post_f = rbig_to_f64(&p_a_given_b);
        let pb_f = rbig_to_f64(&p_b);
        let pab_f = rbig_to_f64(&p_ab);
        let pnab_f = rbig_to_f64(&p_nab);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Bangun cabang pohon peluang: P(A) = {}, P(A') = {}.", fmt_rbig_clean(&p_a), fmt_rbig_clean(&p_na)),
                left_latex: format!(r"P(A) = {},\; P(A') = {}", fmt_rbig_clean(&p_a), fmt_rbig_clean(&p_na)),
                right_latex: format!(r"P(B|A) = {},\; P(B|A') = {}", fmt_rbig_clean(&p_b_given_a), fmt_rbig_clean(&p_b_given_na)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Hitung peluang total P(B) = P(A∩B) + P(A'∩B) = {pab_f:.5} + {pnab_f:.5} = {pb_f:.5}."),
                left_latex: r"P(B)".into(),
                right_latex: format!(r"{} \approx {pb_f:.5}", fmt_rbig(&p_b)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Teorema Bayes: P(A|B) = P(A∩B) / P(B) = {} ≈ {post_f:.4} ({:.2}%).", fmt_rbig(&p_a_given_b), post_f * 100.0),
                left_latex: r"P(A|B)".into(),
                right_latex: format!(r"{} \approx {:.2}\%", fmt_rbig(&p_a_given_b), post_f * 100.0),
                sub_steps: Vec::new(),
            },
        ];

        let visual = ProbBayesBinomVisualTrace {
            mode: "bayes".into(),
            main_label: "Posterior P(A|B)".into(),
            main_value: format!("{:.4} ({:.2}%)", post_f, post_f * 100.0),
            secondary_label: "Peluang Total P(B)".into(),
            secondary_value: format!("{:.5}", pb_f),
            extra_label: "Pecahan Eksak".into(),
            extra_value: fmt_rbig(&p_a_given_b),
            bars: Vec::new(),
            bayes_probs: vec![
                rbig_to_f64(&p_a),
                rbig_to_f64(&p_na),
                rbig_to_f64(&p_b_given_a),
                rbig_to_f64(&p_b_given_na),
                pab_f,
                pnab_f,
                pb_f,
                post_f,
            ],
            bayes_labels: vec![
                fmt_rbig_clean(&p_a),
                fmt_rbig_clean(&p_na),
                fmt_rbig_clean(&p_b_given_a),
                fmt_rbig_clean(&p_b_given_na),
                format!("{pab_f:.4}"),
                format!("{pnab_f:.4}"),
                format!("{pb_f:.4}"),
                format!("{:.2}%", post_f * 100.0),
            ],
        };

        return Ok((
            "sma_prob_bayes_binom".into(),
            "Teorema Bayes & Pohon Peluang (SMA/Kuliah)".into(),
            format!(r"\text{{bayes}}({}, {}, {})", fmt_rbig_clean(&p_a), fmt_rbig_clean(&p_b_given_a), fmt_rbig_clean(&p_b_given_na)),
            format!("P(A|B) ≈ {post_f:.4} ({:.2}%)", post_f * 100.0),
            format!(r"P(A|B) = {} \approx {:.2}\%", fmt_rbig(&p_a_given_b), post_f * 100.0),
            visual,
            steps,
        ));
    }

    Err(MathError::InvalidStepInput(
        "Format: binomial(5, 2, 0.4) atau bayes(0.02, 0.95, 0.05)".into(),
    ))
}
