//! Exact 2-variable linear programming (`proglin` / `linearprog`) using `RBig`.
//!
//! Supports both canonical Composer syntax:
//!   `proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)`
//!   `proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)`
//! and legacy syntax:
//!   `proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)`

mod solver;
mod steps;

use std::collections::BTreeSet;

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::steps::LinearStep;
use crate::exact::ExactValue;

use self::solver::solve_proglin_exact;
use self::steps::build_proglin_output;

pub const MAX_PROGLIN_CONSTRAINTS: usize = 12;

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
    #[serde(default)]
    pub var_x: String,
    #[serde(default)]
    pub var_y: String,
    /// `"optimal"` | `"multiple_optimal"` | `"open_boundary"` | `"unbounded"` | `"infeasible"`
    #[serde(default)]
    pub status: String,
    #[serde(default)]
    pub constraint_exprs: Vec<String>,
    #[serde(default)]
    pub objective_expr: String,
    #[serde(default)]
    pub obj_cx: f64,
    #[serde(default)]
    pub obj_cy: f64,
    #[serde(default)]
    pub obj_c0: f64,
    #[serde(default)]
    pub opt_z_f64: Option<f64>,
    #[serde(default)]
    pub optimal_points: Vec<(f64, f64)>,
    #[serde(default)]
    pub status_note: Option<String>,
    #[serde(default)]
    pub search_line_mode: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum LpStatus {
    Optimal,
    MultipleOptimal,
    OpenBoundary,
    Unbounded,
    Infeasible,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum ConstraintRel {
    Le,
    Ge,
    Lt,
    Gt,
    Eq,
}

#[derive(Debug, Clone)]
pub(crate) struct LinearConstraint {
    pub a: RBig,
    pub b: RBig,
    pub rhs: RBig,
    pub rel: ConstraintRel,
    pub label: String,
}

#[derive(Debug, Clone)]
pub(crate) struct LinearObjective {
    pub cu: RBig,
    pub cv: RBig,
    pub c0: RBig,
}

#[derive(Debug, Clone)]
pub(crate) struct ParsedProglin {
    pub maximize: bool,
    pub var_x: String,
    pub var_y: String,
    pub objective: LinearObjective,
    pub constraints: Vec<LinearConstraint>,
}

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

fn split_top_delim(input: &str, delim: char) -> Vec<String> {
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
            c if c == delim && depth == 0 => {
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

fn normalize_proglin_input(raw: &str) -> String {
    let pre = raw
        .replace("\\leq", "<=")
        .replace("\\le", "<=")
        .replace("\\geq", ">=")
        .replace("\\ge", ">=")
        .replace('≤', "<=")
        .replace('≥', ">=")
        .replace('−', "-")
        .replace('–', "-");
    sanitize_latex_decorations(&pre)
}

fn collect_vars(expr: &Expr, out: &mut BTreeSet<String>) {
    match expr {
        Expr::Var(name) => {
            out.insert(name.clone());
        }
        Expr::Unary { expr, .. } => collect_vars(expr, out),
        Expr::Binary { left, right, .. } => {
            collect_vars(left, out);
            collect_vars(right, out);
        }
        Expr::Call { args, .. } => {
            for a in args {
                collect_vars(a, out);
            }
        }
        Expr::Matrix(rows) => {
            for row in rows {
                for cell in row {
                    collect_vars(cell, out);
                }
            }
        }
        Expr::Series {
            start, end, body, ..
        } => {
            collect_vars(start, out);
            collect_vars(end, out);
            collect_vars(body, out);
        }
        Expr::Literal(_) => {}
    }
}

/// Extracts exact `(a, b, c)` from `a * var_x + b * var_y + c`.
pub(crate) fn extract_linear_2d_vars(
    expr: &Expr,
    var_x: &str,
    var_y: &str,
) -> Result<(RBig, RBig, RBig), MathError> {
    let zero = RBig::ZERO;
    let one = RBig::ONE;
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Ok((zero.clone(), zero, r.clone())),
        Expr::Var(v) if v == var_x => Ok((one, zero.clone(), zero)),
        Expr::Var(v) if v == var_y => Ok((zero.clone(), one, zero)),
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (a, b, c) = extract_linear_2d_vars(inner, var_x, var_y)?;
            Ok((-a, -b, -c))
        }
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => extract_linear_2d_vars(inner, var_x, var_y),
        Expr::Binary {
            op: BinaryOp::Add,
            left: l,
            right: r,
        } => {
            let (a1, b1, c1) = extract_linear_2d_vars(l, var_x, var_y)?;
            let (a2, b2, c2) = extract_linear_2d_vars(r, var_x, var_y)?;
            Ok((a1 + a2, b1 + b2, c1 + c2))
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left: l,
            right: r,
        } => {
            let (a1, b1, c1) = extract_linear_2d_vars(l, var_x, var_y)?;
            let (a2, b2, c2) = extract_linear_2d_vars(r, var_x, var_y)?;
            Ok((a1 - a2, b1 - b2, c1 - c2))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left: l,
            right: r,
        } => {
            let (a1, b1, c1) = extract_linear_2d_vars(l, var_x, var_y)?;
            let (a2, b2, c2) = extract_linear_2d_vars(r, var_x, var_y)?;
            if a1.is_zero() && b1.is_zero() {
                Ok((&c1 * &a2, &c1 * &b2, &c1 * &c2))
            } else if a2.is_zero() && b2.is_zero() {
                Ok((&c2 * &a1, &c2 * &b1, &c2 * &c1))
            } else {
                Err(MathError::InvalidStepInput(
                    "Program linear hanya mendukung bentuk linear (tidak boleh perkalian antarvariabel)."
                        .into(),
                ))
            }
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left: l,
            right: r,
        } => {
            let (a1, b1, c1) = extract_linear_2d_vars(l, var_x, var_y)?;
            let (a2, b2, c2) = extract_linear_2d_vars(r, var_x, var_y)?;
            if !a2.is_zero() || !b2.is_zero() || c2.is_zero() {
                return Err(MathError::InvalidStepInput(
                    "Pembagi pada program linear harus berupa konstanta bukan nol.".into(),
                ));
            }
            Ok((a1 / &c2, b1 / &c2, c1 / c2))
        }
        _ => Err(MathError::InvalidStepInput(format!(
            "Kendala dan fungsi tujuan program linear harus berbentuk linear dalam {var_x} dan {var_y}."
        ))),
    }
}

fn parse_goal_keyword(s: &str) -> Option<bool> {
    match s.trim().to_ascii_lowercase().as_str() {
        "maks" | "max" | "maksimum" | "maksimalkan" | "maximize" => Some(true),
        "min" | "minimum" | "minimalkan" | "minimize" => Some(false),
        _ => None,
    }
}

fn strip_objective_lhs(s: &str) -> &str {
    let trimmed = s.trim();
    if let Some((lhs, rhs)) = trimmed.split_once('=') {
        let l = lhs.trim();
        let l_clean = l.to_ascii_lowercase();
        if l_clean == "z"
            || l_clean == "f(x,y)"
            || l_clean == "f(x, y)"
            || (l.len() <= 8 && l.contains('(') && l.ends_with(')'))
        {
            return rhs.trim();
        }
    }
    trimmed
}

fn split_constraint_relation(s: &str) -> Option<(&str, ConstraintRel, &str)> {
    // Check 2-char operators before 1-char operators so `<=` is never split as `<` + `=`
    if let Some((l, r)) = s.split_once("<=") {
        return Some((l.trim(), ConstraintRel::Le, r.trim()));
    }
    if let Some((l, r)) = s.split_once(">=") {
        return Some((l.trim(), ConstraintRel::Ge, r.trim()));
    }
    if let Some((l, r)) = s.split_once('<') {
        return Some((l.trim(), ConstraintRel::Lt, r.trim()));
    }
    if let Some((l, r)) = s.split_once('>') {
        return Some((l.trim(), ConstraintRel::Gt, r.trim()));
    }
    if let Some((l, r)) = s.split_once('=') {
        return Some((l.trim(), ConstraintRel::Eq, r.trim()));
    }
    None
}

pub(crate) fn parse_proglin_str(raw: &str) -> Result<ParsedProglin, MathError> {
    let normalized = normalize_proglin_input(raw);
    let inner = fast_call_inner(normalized.trim(), &["proglin", "linearprog"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format program linear: proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)"
                .into(),
        )
    })?;

    let top_commas = split_top_delim(inner, ',');
    if top_commas.len() < 2 {
        return Err(MathError::InvalidStepInput(
            "Program linear butuh fungsi tujuan dan minimal 1 kendala.".into(),
        ));
    }

    // Determine canonical (`proglin(maks, obj, c1 ; c2)`) vs legacy (`proglin(max: obj, c1, c2)`)
    let (maximize, obj_raw_str, raw_constraint_chunks, is_legacy_syntax) =
        if let Some(goal) = parse_goal_keyword(&top_commas[0]) {
            if top_commas.len() < 3 {
                return Err(MathError::InvalidStepInput(
                    "Tuliskan fungsi tujuan dan daftar kendala setelah kata maks atau min.".into(),
                ));
            }
            let obj_s = strip_objective_lhs(&top_commas[1]).to_string();
            let mut chunks = Vec::new();
            for part in &top_commas[2..] {
                for seg in split_top_delim(part, ';') {
                    if !seg.is_empty() {
                        chunks.push(seg);
                    }
                }
            }
            (goal, obj_s, chunks, false)
        } else {
            let head = top_commas[0].trim();
            let head_lower = head.to_ascii_lowercase();
            let (goal, obj_part) = if let Some(rest) = head_lower.strip_prefix("max:") {
                (true, head[head.len() - rest.len()..].trim())
            } else if let Some(rest) = head_lower.strip_prefix("maks:") {
                (true, head[head.len() - rest.len()..].trim())
            } else if let Some(rest) = head_lower.strip_prefix("min:") {
                (false, head[head.len() - rest.len()..].trim())
            } else {
                (true, head)
            };
            let obj_s = strip_objective_lhs(obj_part).to_string();
            let mut chunks = Vec::new();
            for part in &top_commas[1..] {
                for seg in split_top_delim(part, ';') {
                    if !seg.is_empty() {
                        chunks.push(seg);
                    }
                }
            }
            (goal, obj_s, chunks, true)
        };

    if obj_raw_str.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Fungsi tujuan program linear tidak boleh kosong.".into(),
        ));
    }
    if raw_constraint_chunks.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Program linear butuh minimal 1 kendala.".into(),
        ));
    }
    if raw_constraint_chunks.len() > MAX_PROGLIN_CONSTRAINTS {
        return Err(MathError::InvalidStepInput(format!(
            "Maksimal {MAX_PROGLIN_CONSTRAINTS} kendala linear agar perhitungan tetap cepat dan mudah dibaca."
        )));
    }

    let obj_ast = parse_expr(&obj_raw_str)?;
    let mut parsed_raw_constraints: Vec<(Expr, ConstraintRel, Expr, String)> =
        Vec::with_capacity(raw_constraint_chunks.len());
    let mut vars = BTreeSet::new();
    collect_vars(&obj_ast, &mut vars);

    for chunk in &raw_constraint_chunks {
        let (lhs_s, rel, rhs_s) = split_constraint_relation(chunk).ok_or_else(|| {
            MathError::InvalidStepInput(format!(
                "Kendala `{chunk}` harus memakai tanda <=, >=, <, >, atau =."
            ))
        })?;
        if lhs_s.is_empty() || rhs_s.is_empty() {
            return Err(MathError::InvalidStepInput(format!(
                "Kendala `{chunk}` tidak lengkap."
            )));
        }
        let lhs_ast = parse_expr(lhs_s)?;
        let rhs_ast = parse_expr(rhs_s)?;
        collect_vars(&lhs_ast, &mut vars);
        collect_vars(&rhs_ast, &mut vars);
        parsed_raw_constraints.push((lhs_ast, rel, rhs_ast, chunk.trim().to_string()));
    }

    if vars.len() > 2 {
        let list: Vec<String> = vars.into_iter().collect();
        return Err(MathError::InvalidStepInput(format!(
            "Program linear 2 variabel hanya mendukung maksimal 2 variabel (ditemukan: {}).",
            list.join(", ")
        )));
    }

    let (var_x, var_y) = if vars.is_empty() {
        ("x".to_string(), "y".to_string())
    } else if vars.len() == 1 {
        let only = vars.into_iter().next().unwrap();
        if only == "y" {
            ("x".to_string(), "y".to_string())
        } else if only == "x" {
            ("x".to_string(), "y".to_string())
        } else if only == "b" {
            ("a".to_string(), "b".to_string())
        } else {
            let second = if only == "a" { "b" } else { "y" };
            (only, second.to_string())
        }
    } else {
        let mut it = vars.into_iter();
        let v1 = it.next().unwrap();
        let v2 = it.next().unwrap();
        if (v1 == "x" && v2 == "y") || (v1 == "y" && v2 == "x") {
            ("x".to_string(), "y".to_string())
        } else {
            (v1, v2)
        }
    };

    let (cu, cv, c0) = extract_linear_2d_vars(&obj_ast, &var_x, &var_y)?;
    let mut constraints: Vec<LinearConstraint> = Vec::with_capacity(parsed_raw_constraints.len() + 2);
    let mut has_u_nonneg = false;
    let mut has_v_nonneg = false;

    for (lhs_ast, rel, rhs_ast, label) in parsed_raw_constraints {
        let (la, lb, lc) = extract_linear_2d_vars(&lhs_ast, &var_x, &var_y)?;
        let (ra, rb, rc) = extract_linear_2d_vars(&rhs_ast, &var_x, &var_y)?;
        let a = la - ra;
        let b = lb - rb;
        let rhs = rc - lc;

        if b.is_zero() && a == RBig::ONE && rhs.is_zero() && matches!(rel, ConstraintRel::Ge) {
            has_u_nonneg = true;
        }
        if b.is_zero() && a == -RBig::ONE && rhs.is_zero() && matches!(rel, ConstraintRel::Le) {
            has_u_nonneg = true;
        }
        if a.is_zero() && b == RBig::ONE && rhs.is_zero() && matches!(rel, ConstraintRel::Ge) {
            has_v_nonneg = true;
        }
        if a.is_zero() && b == -RBig::ONE && rhs.is_zero() && matches!(rel, ConstraintRel::Le) {
            has_v_nonneg = true;
        }

        constraints.push(LinearConstraint {
            a,
            b,
            rhs,
            rel,
            label,
        });
    }

    // Preserve backward compatibility with legacy `proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)`
    // which assumes quadrant I (`x >= 0, y >= 0`) when omitted.
    if is_legacy_syntax {
        if !has_u_nonneg {
            constraints.push(LinearConstraint {
                a: RBig::ONE,
                b: RBig::ZERO,
                rhs: RBig::ZERO,
                rel: ConstraintRel::Ge,
                label: format!("{var_x} >= 0"),
            });
        }
        if !has_v_nonneg {
            constraints.push(LinearConstraint {
                a: RBig::ZERO,
                b: RBig::ONE,
                rhs: RBig::ZERO,
                rel: ConstraintRel::Ge,
                label: format!("{var_y} >= 0"),
            });
        }
    }

    Ok(ParsedProglin {
        maximize,
        var_x,
        var_y,
        objective: LinearObjective { cu, cv, c0 },
        constraints,
    })
}

/// Evaluates 2-variable linear programming using the exact corner-point method (`sma_linear_prog`).
pub fn eval_linear_prog_str(
    raw: &str,
) -> Result<
    (
        String,
        String,
        String,
        String,
        String,
        LinearProgVisualTrace,
        Vec<LinearStep>,
    ),
    MathError,
> {
    let parsed = parse_proglin_str(raw)?;
    let solved = solve_proglin_exact(&parsed);
    Ok(build_proglin_output(&parsed, &solved, false))
}

/// Evaluates 2-variable linear programming using the search-line method (`sma_linear_prog_selidik`).
pub fn eval_linear_prog_selidik_str(
    raw: &str,
) -> Result<
    (
        String,
        String,
        String,
        String,
        String,
        LinearProgVisualTrace,
        Vec<LinearStep>,
    ),
    MathError,
> {
    let parsed = parse_proglin_str(raw)?;
    let solved = solve_proglin_exact(&parsed);
    Ok(build_proglin_output(&parsed, &solved, true))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn proglin_maks_corner_exact() {
        let (_, _, _, _, summary, vis, steps) = eval_linear_prog_str(
            "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        )
        .unwrap();
        assert_eq!(vis.status, "optimal");
        assert_eq!(vis.opt_z_str, "40");
        assert_eq!(vis.opt_x_str, "0");
        assert_eq!(vis.opt_y_str, "10");
        assert_eq!(vis.corners.len(), 4);
        assert!(summary.contains("40"));
        assert!(steps.iter().any(|s| !s.sub_steps.is_empty()));
    }

    #[test]
    fn proglin_maks_intersection_exact() {
        let (_, _, _, _, _, vis, _) = eval_linear_prog_str(
            "proglin(maks, 5x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        )
        .unwrap();
        assert_eq!(vis.status, "optimal");
        assert_eq!(vis.opt_z_str, "46");
        assert_eq!(vis.opt_x_str, "6");
        assert_eq!(vis.opt_y_str, "4");
    }

    #[test]
    fn proglin_min_unbounded_above_finite_optimum() {
        let (_, _, _, _, _, vis, _) = eval_linear_prog_str(
            "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
        )
        .unwrap();
        assert_eq!(vis.status, "optimal");
        assert_eq!(vis.opt_z_str, "16");
        assert_eq!(vis.opt_x_str, "0");
        assert_eq!(vis.opt_y_str, "8");
        assert_eq!(vis.corners.len(), 3);
        assert!(vis.polygon.len() >= 4, "display polygon should clip unbounded region");
    }

    #[test]
    fn proglin_maks_unbounded_detected_honestly() {
        let (_, _, _, display, summary, vis, _) =
            eval_linear_prog_str("proglin(maks, x + y, x + y >= 6 ; x >= 0 ; y >= 0)").unwrap();
        assert_eq!(vis.status, "unbounded");
        assert!(vis.opt_z_f64.is_none());
        assert!(display.to_lowercase().contains("tak terbatas"));
        assert!(summary.to_lowercase().contains("tak terbatas"));
    }

    #[test]
    fn proglin_infeasible_empty_region() {
        let (_, _, _, display, summary, vis, _) =
            eval_linear_prog_str("proglin(maks, 3x + 4y, x + y <= 2 ; x + y >= 5)").unwrap();
        assert_eq!(vis.status, "infeasible");
        assert!(vis.corners.is_empty());
        assert!(vis.opt_z_f64.is_none());
        assert!(display.to_lowercase().contains("kosong"));
        assert!(summary.to_lowercase().contains("kosong"));
    }

    #[test]
    fn proglin_multiple_optimal_edge() {
        let (_, _, _, _, _, vis, _) =
            eval_linear_prog_str("proglin(maks, 2x + 2y, x + y <= 8 ; x >= 0 ; y >= 0)").unwrap();
        assert_eq!(vis.status, "multiple_optimal");
        assert_eq!(vis.opt_z_str, "16");
        assert_eq!(vis.optimal_points.len(), 2);
        assert!(vis.status_note.is_some());
    }

    #[test]
    fn proglin_open_boundary_strict_inequality() {
        let (_, _, _, _, _, vis, _) =
            eval_linear_prog_str("proglin(maks, x + y, x + y < 10 ; x >= 0 ; y >= 0)").unwrap();
        assert_eq!(vis.status, "open_boundary");
        assert_eq!(vis.opt_z_str, "10");
        assert!(vis.status_note.is_some());
    }

    #[test]
    fn proglin_custom_variables_and_exact_fractions() {
        let (_, _, _, _, _, vis, _) = eval_linear_prog_str(
            "proglin(maks, 3a + 5b, 2a + b <= 5 ; a + 2b <= 4 ; a >= 0 ; b >= 0)",
        )
        .unwrap();
        assert_eq!(vis.var_x, "a");
        assert_eq!(vis.var_y, "b");
        assert_eq!(vis.status, "optimal");
        // Intersection of 2a+b=5 and a+2b=4 is (2, 1) -> Z = 11; (0, 2) -> Z = 10; (5/2, 0) -> 15/2
        assert_eq!(vis.opt_x_str, "2");
        assert_eq!(vis.opt_y_str, "1");
        assert_eq!(vis.opt_z_str, "11");
        assert!(vis.corners.iter().any(|c| c.x_str == "5/2" && c.y_str == "0"));
    }

    #[test]
    fn proglin_legacy_and_garis_selidik_work() {
        let (mid, _, _, _, _, vis, steps) = eval_linear_prog_selidik_str(
            "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
        )
        .unwrap();
        assert_eq!(mid, "sma_linear_prog_selidik");
        assert!(vis.search_line_mode);
        assert_eq!(vis.status, "optimal");
        assert_eq!(vis.opt_x_str, "2");
        assert_eq!(vis.opt_y_str, "4");
        assert_eq!(vis.opt_z_str, "26");
        assert!(steps.len() >= 4);
    }

    #[test]
    fn proglin_rejects_over_12_constraints() {
        let mut cs = Vec::new();
        for i in 1..=13 {
            cs.push(format!("x + y <= {}", i + 10));
        }
        let expr = format!("proglin(maks, x + y, {})", cs.join(" ; "));
        assert!(eval_linear_prog_str(&expr).is_err());
    }
}
