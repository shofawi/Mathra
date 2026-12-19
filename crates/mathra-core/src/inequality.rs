use std::collections::{BTreeMap, BTreeSet};

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, UnaryOp, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
};
use crate::methods::MethodStepsOutput;
use crate::ode_num::is_ode_str;
use crate::steps::{LinearStep, LinearStepKind};

/// Inequality comparison operator.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum IneqOp {
    Lt,
    Le,
    Gt,
    Ge,
}

impl IneqOp {
    #[must_use]
    pub fn flip(self) -> Self {
        match self {
            Self::Lt => Self::Gt,
            Self::Le => Self::Ge,
            Self::Gt => Self::Lt,
            Self::Ge => Self::Le,
        }
    }

    #[must_use]
    pub fn to_latex(self) -> &'static str {
        match self {
            Self::Lt => "<",
            Self::Le => r"\le",
            Self::Gt => ">",
            Self::Ge => r"\ge",
        }
    }

    #[must_use]
    pub fn to_symbol(self) -> &'static str {
        match self {
            Self::Lt => "<",
            Self::Le => "≤",
            Self::Gt => ">",
            Self::Ge => "≥",
        }
    }

    #[must_use]
    pub fn holds_for_zero(self) -> bool {
        matches!(self, Self::Le | Self::Ge)
    }

    #[must_use]
    pub fn is_less_dir(self) -> bool {
        matches!(self, Self::Lt | Self::Le)
    }

    #[must_use]
    pub fn holds_for_f64(self, val: f64) -> bool {
        match self {
            Self::Lt => val < -1e-12,
            Self::Le => val <= 1e-12,
            Self::Gt => val > 1e-12,
            Self::Ge => val >= -1e-12,
        }
    }
}

fn scan_top_level_ineq_ops(cleaned: &str) -> Vec<(usize, usize, IneqOp)> {
    let bytes = cleaned.as_bytes();
    let mut brace_depth = 0usize;
    let mut paren_depth = 0usize;
    let mut bracket_depth = 0usize;
    let mut i = 0usize;
    let mut found = Vec::new();

    while i < bytes.len() {
        match bytes[i] {
            b'{' => {
                brace_depth += 1;
                i += 1;
            }
            b'}' => {
                brace_depth = brace_depth.saturating_sub(1);
                i += 1;
            }
            b'(' => {
                paren_depth += 1;
                i += 1;
            }
            b')' => {
                paren_depth = paren_depth.saturating_sub(1);
                i += 1;
            }
            b'[' => {
                bracket_depth += 1;
                i += 1;
            }
            b']' => {
                bracket_depth = bracket_depth.saturating_sub(1);
                i += 1;
            }
            _ if brace_depth > 0 || paren_depth > 0 || bracket_depth > 0 => {
                i += 1;
            }
            _ => {
                let tail = &cleaned[i..];
                // Skip logic/ratio arrows (`->`, `<->`) so they never look like inequalities.
                if tail.starts_with("<->") {
                    i += 3;
                    continue;
                }
                if tail.starts_with("->") {
                    i += 2;
                    continue;
                }
                let matched = if tail.starts_with(r"\leq") {
                    Some((IneqOp::Le, 4))
                } else if tail.starts_with(r"\geq") {
                    Some((IneqOp::Ge, 4))
                } else if tail.starts_with(r"\le")
                    && !tail[3..].starts_with(|c: char| c.is_ascii_alphabetic())
                {
                    Some((IneqOp::Le, 3))
                } else if tail.starts_with(r"\ge")
                    && !tail[3..].starts_with(|c: char| c.is_ascii_alphabetic())
                {
                    Some((IneqOp::Ge, 3))
                } else if tail.starts_with("<=") {
                    Some((IneqOp::Le, 2))
                } else if tail.starts_with(">=") {
                    Some((IneqOp::Ge, 2))
                } else if tail.starts_with('≤') {
                    Some((IneqOp::Le, '≤'.len_utf8()))
                } else if tail.starts_with('≥') {
                    Some((IneqOp::Ge, '≥'.len_utf8()))
                } else if tail.starts_with('<') {
                    Some((IneqOp::Lt, 1))
                } else if tail.starts_with('>') {
                    Some((IneqOp::Gt, 1))
                } else {
                    None
                };
                if let Some((op, len)) = matched {
                    found.push((i, len, op));
                    i += len;
                } else {
                    i += tail.chars().next().map_or(1, char::len_utf8);
                }
            }
        }
    }
    found
}

/// Splits a top-level single inequality `LHS op RHS` (outside `{...}` / `(...)`).
#[must_use]
pub fn split_top_level_inequality(input: &str) -> Option<(String, IneqOp, String)> {
    let cleaned = sanitize_latex_decorations(input);
    let ops = scan_top_level_ineq_ops(&cleaned);
    if ops.len() != 1 {
        return None;
    }
    let (idx, len, op) = ops[0];
    let lhs = cleaned[..idx].trim().to_string();
    let rhs = cleaned[idx + len..].trim().to_string();
    if lhs.is_empty() || rhs.is_empty() {
        return None;
    }
    Some((lhs, op, rhs))
}

/// Splits a top-level chained inequality `A op1 B op2 C` where `op1` and `op2` point in the
/// same direction (both `<`/`<=` or both `>`/`>=`).
#[must_use]
pub fn split_chained_inequality(input: &str) -> Option<(String, IneqOp, String, IneqOp, String)> {
    let cleaned = sanitize_latex_decorations(input);
    let ops = scan_top_level_ineq_ops(&cleaned);
    if ops.len() != 2 {
        return None;
    }
    let (i1, len1, op1) = ops[0];
    let (i2, len2, op2) = ops[1];
    if op1.is_less_dir() != op2.is_less_dir() {
        return None;
    }
    let left = cleaned[..i1].trim().to_string();
    let mid = cleaned[i1 + len1..i2].trim().to_string();
    let right = cleaned[i2 + len2..].trim().to_string();
    if left.is_empty() || mid.is_empty() || right.is_empty() {
        return None;
    }
    Some((left, op1, mid, op2, right))
}

/// Returns `true` if `input` is a top-level single or chained inequality (`<`, `>`, `≤`, `≥`).
#[must_use]
pub fn is_inequality_str(input: &str) -> bool {
    !crate::conditional::is_conditional_str(input) && !crate::proof::is_proof_str(input) && !crate::piecewise::is_piecewise_str(input)
        && !is_calculus_str(input)
        && !is_ode_str(input)
        && (split_top_level_inequality(input).is_some()
            || split_chained_inequality(input).is_some())
}

/// Renders a single or chained inequality cleanly to KaTeX LaTeX.
#[must_use]
pub fn inequality_str_to_latex(input: &str) -> Option<String> {
    if let Some((a, op1, b, op2, c)) = split_chained_inequality(input) {
        let al = parse_expr(&a).map_or(a, |e| e.to_latex());
        let bl = parse_expr(&b).map_or(b, |e| e.to_latex());
        let cl = parse_expr(&c).map_or(c, |e| e.to_latex());
        return Some(format!("{al} {} {bl} {} {cl}", op1.to_latex(), op2.to_latex()));
    }
    let (lhs, op, rhs) = split_top_level_inequality(input)?;
    let l = parse_expr(&lhs).map_or(lhs, |e| e.to_latex());
    let r = parse_expr(&rhs).map_or(rhs, |e| e.to_latex());
    Some(format!("{l} {} {r}", op.to_latex()))
}

/// One interval region on the number line separated by critical points.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NumberLineRegion {
    pub sample_label: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub sample_x: Option<f64>,
    #[serde(default)]
    pub sample_eval_label: String,
    /// `"+", "-", or ""`
    pub sign: String,
    pub shaded: bool,
}

/// One critical point (root / boundary) on the number line.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NumberLinePoint {
    pub label: String,
    pub latex: String,
    #[serde(default)]
    pub value: f64,
    /// `true` = filled dot `●` (`≤`, `≥`, `=`); `false` = hollow dot `○` (`<`, `>`, `≠`).
    pub closed: bool,
}

/// Structured visual trace for animated number-line, sign test (`+ / −`), and negative-division sign flip.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct InequalityVisualTrace {
    pub variable: String,
    /// `"linear"` | `"quadratic"` | `"constant"`
    pub kind: String,
    pub flipped: bool,
    pub orig_op_symbol: String,
    pub final_op_symbol: String,
    pub divisor_label: Option<String>,
    pub target_hint: Option<String>,
    pub points: Vec<NumberLinePoint>,
    pub regions: Vec<NumberLineRegion>,
    pub solution_latex: String,
}

/// Exact outcome of solving a linear or quadratic inequality in one variable.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct InequalitySolution {
    pub variable: String,
    pub display: String,
    pub latex: String,
    pub steps: Vec<LinearStep>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub visual: Option<InequalityVisualTrace>,
}

fn format_sample_num(v: f64) -> String {
    if v.abs() < 1e-12 {
        return "0".to_string();
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-9 {
        return format!("{}", rounded as i64);
    }
    let s = format!("{v:.2}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn pick_nice_sample_pair(lo: Option<f64>, hi: Option<f64>) -> (f64, String) {
    let val = match (lo, hi) {
        (None, Some(r)) => {
            if r > 0.0 && r <= 25.0 {
                0.0
            } else {
                r.floor() - 1.0
            }
        }
        (Some(r), None) => {
            if r < 0.0 && r >= -25.0 {
                0.0
            } else {
                r.ceil() + 1.0
            }
        }
        (Some(l), Some(h)) => {
            if l < 0.0 && 0.0 < h {
                0.0
            } else {
                let candidate = l.floor() + 1.0;
                if candidate > l + 1e-9 && candidate < h - 1e-9 {
                    candidate
                } else {
                    0.5 * (l + h)
                }
            }
        }
        (None, None) => 0.0,
    };
    (val, format_sample_num(val))
}

fn build_quad_sign_test_sub_step(
    region_desc: &str,
    var: &str,
    a: &ExactValue,
    b: &ExactValue,
    c: &ExactValue,
    sample_lbl: &str,
    eval_lbl: &str,
    sign_str: &str,
) -> LinearStep {
    let sample_p = if sample_lbl.starts_with('-') || sample_lbl.contains('.') {
        format!(r"\left({sample_lbl}\right)")
    } else {
        sample_lbl.to_string()
    };
    let mut terms = String::new();
    // Term a * x^2
    if *a == ExactValue::one() {
        terms.push_str(&format!("{sample_p}^2"));
    } else if *a == ExactValue::from_int(-1) {
        terms.push_str(&format!("-{sample_p}^2"));
    } else {
        terms.push_str(&format!(r"{} \cdot {sample_p}^2", a.to_latex()));
    }
    // Term b * x
    if !b.is_zero() {
        let abs_b = b.abs();
        let sign = if b.is_negative() { " - " } else { " + " };
        if abs_b == ExactValue::one() {
            terms.push_str(&format!(r"{sign}\left({sample_lbl}\right)"));
        } else {
            terms.push_str(&format!(r"{sign}{}\left({sample_lbl}\right)", abs_b.to_latex()));
        }
    }
    // Term c
    if !c.is_zero() {
        let sign = if c.is_negative() { " - " } else { " + " };
        terms.push_str(&format!("{sign}{}", c.abs().to_latex()));
    }

    let cmp = if sign_str == "+" { "> 0" } else { "< 0" };
    let eq = format!(r"{var} = {sample_lbl} \implies {terms} = {eval_lbl} {cmp}");
    LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        format!("Uji {region_desc} dengan titik ${var} = {sample_lbl}$"),
        eq.clone(),
        eq,
    )
}

fn eval_ineq_sample_label(
    lhs_ast: &Expr,
    rhs_ast: &Expr,
    var: &str,
    sample_x: f64,
    env: &BTreeMap<String, ExactValue>,
) -> String {
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let v = lhs_ast.eval_f64(var, sample_x, &f64_env) - rhs_ast.eval_f64(var, sample_x, &f64_env);
    if !v.is_finite() {
        return String::new();
    }
    if v.abs() < 1e-12 {
        return "0".to_string();
    }
    let sign = if v > 0.0 { "+" } else { "−" };
    let mag = v.abs();
    let body = if mag >= 1e5 {
        format!("{mag:.1e}")
    } else {
        format_sample_num(mag)
    };
    format!("{sign}{body}")
}

fn target_sign_hint(op: IneqOp) -> String {
    match op {
        IneqOp::Lt => "Cari daerah bertanda − (karena < 0)".to_string(),
        IneqOp::Le => "Cari daerah bertanda − beserta titik akarnya (≤ 0)".to_string(),
        IneqOp::Gt => "Cari daerah bertanda + (karena > 0)".to_string(),
        IneqOp::Ge => "Cari daerah bertanda + beserta titik akarnya (≥ 0)".to_string(),
    }
}

/// Solves a linear, chained, quadratic, or rational inequality
/// (e.g. `-3x + 6 >= 0`, `1 < 2x - 3 <= 7`, `x^2 - 5x + 6 <= 0`, or `(x - 2)/(x + 1) <= 0`)
/// with complete exact step-by-step reasoning.
pub fn solve_inequality_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<InequalitySolution, MathError> {
    if has_unfilled_placeholder(input) {
        return Err(MathError::IncompleteExpression);
    }
    if let Some((left_s, op1, mid_s, op2, right_s)) = split_chained_inequality(input) {
        return solve_chained_inequality(&left_s, op1, &mid_s, op2, &right_s, env);
    }
    let Some((lhs_s, op, rhs_s)) = split_top_level_inequality(input) else {
        return Err(MathError::InvalidStepInput(
            "Bukan pertidaksamaan yang valid".into(),
        ));
    };

    let lhs_ast = parse_expr(&lhs_s)?;
    let rhs_ast = parse_expr(&rhs_s)?;

    let all_vars: BTreeSet<String> = lhs_ast
        .referenced_vars()
        .into_iter()
        .chain(rhs_ast.referenced_vars())
        .filter(|v| v != "pi" && v != "e")
        .collect();

    if all_vars.is_empty() {
        let lv = lhs_ast.eval(env)?;
        let rv = rhs_ast.eval(env)?;
        let diff = lv.checked_sub(&rv)?;
        let holds = op.holds_for_f64(diff.to_f64());
        let txt = if holds { "Benar" } else { "Salah" };
        return Ok(InequalitySolution {
            variable: String::new(),
            display: txt.to_string(),
            latex: format!(r"\text{{{txt}}}"),
            steps: vec![LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!(
                    "Bandingkan nilai kedua ruas (${} {} {}$)",
                    lv.to_latex(),
                    op.to_latex(),
                    rv.to_latex()
                ),
                left_latex: format!("{} {} {}", lv.to_latex(), op.to_latex(), rv.to_latex()),
                right_latex: format!(r"\text{{{txt}}}"),
                sub_steps: Vec::new(),
            }],
            visual: None,
        });
    }

    // Check if the expression is a rational inequality P(x)/Q(x) op C (with deg(Q) >= 1) BEFORE
    // falling through to `solve_equation_str` (which would otherwise treat it numerically).
    if let Some(var) = pick_single_ineq_var(&all_vars, env)
        && let Some(sol) = try_solve_rational_inequality(&lhs_ast, op, &rhs_ast, &var, env)?
    {
        return Ok(sol);
    }

    // Reuse our exact equation normalizer on `LHS = RHS` to classify Linear vs Quadratic!
    let eq_src = format!("{lhs_s} = {rhs_s}");
    let eq_outcome = solve_equation_str(&eq_src, env)?;

    match eq_outcome {
        EquationOutcome::Linear { trace } => {
            let var = trace.variable.clone();
            // Extract exact linear form `a*x + c op 0` via LHS - RHS evaluated at x = 0 and x = 1.
            let mut env0 = env.clone();
            env0.insert(var.clone(), ExactValue::zero());
            let mut env1 = env.clone();
            env1.insert(var.clone(), ExactValue::one());
            let f0 = lhs_ast.eval(&env0)?.checked_sub(&rhs_ast.eval(&env0)?)?;
            let f1 = lhs_ast.eval(&env1)?.checked_sub(&rhs_ast.eval(&env1)?)?;
            let a = f1.checked_sub(&f0)?; // coeff of var
            let c = f0; // constant on LHS: a*x + c op 0  =>  a*x op -c
            let rhs_c = c.checked_neg();

            let mut steps = vec![LinearStep {
                kind: LinearStepKind::Initial,
                description: "Pertidaksamaan awal".into(),
                left_latex: format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
                right_latex: format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
                sub_steps: Vec::new(),
            }];

            if a.is_zero() {
                let holds = op.holds_for_f64(c.to_f64());
                let (disp, tex) = if holds {
                    ("Semua bilangan real".to_string(), r"\forall x \in \mathbb{R}".to_string())
                } else {
                    ("Tidak ada solusi".to_string(), r"\emptyset".to_string())
                };
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!("Suku {var} saling menghilangkan"),
                    left_latex: format!("{} {} 0", c.to_latex(), op.to_latex()),
                    right_latex: tex.clone(),
                    sub_steps: Vec::new(),
                });
                return Ok(InequalitySolution {
                    variable: var.clone(),
                    display: disp,
                    latex: tex.clone(),
                    steps,
                    visual: Some(InequalityVisualTrace {
                        variable: var.clone(),
                        kind: "constant".into(),
                        flipped: false,
                        orig_op_symbol: op.to_symbol().into(),
                        final_op_symbol: op.to_symbol().into(),
                        divisor_label: None,
                        target_hint: Some(if holds {
                            "Selalu benar untuk semua bilangan real".into()
                        } else {
                            "Tidak ada nilai yang memenuhi".into()
                        }),
                        points: Vec::new(),
                        regions: vec![NumberLineRegion {
                            sample_label: "0".into(),
                            sample_x: Some(0.0),
                            sample_eval_label: eval_ineq_sample_label(&lhs_ast, &rhs_ast, &var, 0.0, env),
                            sign: String::new(),
                            shaded: holds,
                        }],
                        solution_latex: tex,
                    }),
                });
            }

            steps.push(LinearStep {
                kind: LinearStepKind::MoveConstantTerm,
                description: "Pindahkan konstanta ke ruas kanan".into(),
                left_latex: format!("{} {var} {} {}", a.to_latex(), op.to_latex(), rhs_c.to_latex()),
                right_latex: format!("{} {var} {} {}", a.to_latex(), op.to_latex(), rhs_c.to_latex()),
                sub_steps: Vec::new(),
            });

            let flipped = a.is_negative();
            let final_op = if flipped { op.flip() } else { op };
            let bound = rhs_c.checked_div(&a)?;

            let desc = if flipped {
                format!(
                    "Bagi kedua ruas dengan {} — karena negatif, tanda {} berbalik jadi {}",
                    a,
                    op.to_symbol(),
                    final_op.to_symbol()
                )
            } else {
                format!("Bagi kedua ruas dengan {} — karena positif, tanda {} tetap", a, op.to_symbol())
            };
            let latex = format!("{var} {} {}", final_op.to_latex(), bound.to_latex());
            let display = format!("{var} {} {bound}", final_op.to_symbol());
            steps.push(LinearStep {
                kind: LinearStepKind::DivideByCoefficient,
                description: desc,
                left_latex: latex.clone(),
                right_latex: latex.clone(),
                sub_steps: Vec::new(),
            });

            let closed = final_op.holds_for_zero();
            let shade_left = matches!(final_op, IneqOp::Lt | IneqOp::Le);
            let shade_right = matches!(final_op, IneqOp::Gt | IneqOp::Ge);
            let dot_note = if closed {
                "titik penuh ● karena batas ikut masuk"
            } else {
                "titik bolong ○ karena batas tidak ikut masuk"
            };
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Arsir garis bilangan ({dot_note})"),
                left_latex: latex.clone(),
                right_latex: latex.clone(),
                sub_steps: Vec::new(),
            });

            let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(bound.to_f64()));
            let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(bound.to_f64()), None);
            let visual = InequalityVisualTrace {
                variable: var.clone(),
                kind: "linear".into(),
                flipped,
                orig_op_symbol: op.to_symbol().into(),
                final_op_symbol: final_op.to_symbol().into(),
                divisor_label: Some(a.to_string()),
                target_hint: Some(if shade_left {
                    format!("Arsir ke kiri dari {bound} ({dot_note})")
                } else {
                    format!("Arsir ke kanan dari {bound} ({dot_note})")
                }),
                points: vec![NumberLinePoint {
                    label: bound.to_string(),
                    latex: bound.to_latex(),
                    value: bound.to_f64(),
                    closed,
                }],
                regions: vec![
                    NumberLineRegion {
                        sample_label: sl_lbl,
                        sample_x: Some(sl_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: shade_left,
                    },
                    NumberLineRegion {
                        sample_label: sr_lbl,
                        sample_x: Some(sr_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: shade_right,
                    },
                ],
                solution_latex: latex.clone(),
            };

            Ok(InequalitySolution {
                variable: var,
                display,
                latex,
                steps,
                visual: Some(visual),
            })
        }
        EquationOutcome::Quadratic {
            variable,
            a,
            b,
            c,
            roots,
            ..
        } => {
            let a_pos = !a.is_negative();
            let mut steps = vec![LinearStep {
                kind: LinearStepKind::Initial,
                description: "Ubah ke bentuk baku kuadrat di ruas kiri".into(),
                left_latex: format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
                right_latex: format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
                sub_steps: Vec::new(),
            }];

            if roots.is_empty() {
                // Parabola never crosses x-axis: sign is always sign(a).
                let test_val = if a_pos { 1.0 } else { -1.0 };
                let holds = op.holds_for_f64(test_val);
                let (disp, tex) = if holds {
                    (
                        format!("Semua bilangan real ({variable} ∈ ℝ)"),
                        format!(r"{variable} \in \mathbb{{R}}"),
                    )
                } else {
                    ("Tidak ada solusi real".to_string(), r"\emptyset".to_string())
                };
                let sign_str = if a_pos { "+" } else { "-" };
                let eval0 = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, 0.0, env);
                let zero_subs = vec![build_quad_sign_test_sub_step(
                    "seluruh garis bilangan",
                    &variable,
                    &a,
                    &b,
                    &c,
                    "0",
                    &eval0,
                    sign_str,
                )];
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Karena $D < 0$ (tidak ada akar real), tanda selalu ${sign_str}$ di seluruh garis bilangan"
                        ),
                        format!(r"\text{{Tanda di semua }} {variable} \text{{ adalah }} {sign_str}"),
                        format!(r"\text{{Tanda di semua }} {variable} \text{{ adalah }} {sign_str}"),
                    )
                    .with_sub_steps(zero_subs),
                );
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: if holds {
                        "Semua titik memenuhi pertidaksamaan".into()
                    } else {
                        "Tidak ada daerah yang memenuhi pertidaksamaan".into()
                    },
                    left_latex: r"\text{Himpunan solusi}".into(),
                    right_latex: tex.clone(),
                    sub_steps: Vec::new(),
                });
                let visual = InequalityVisualTrace {
                    variable: variable.clone(),
                    kind: "quadratic".into(),
                    flipped: false,
                    orig_op_symbol: op.to_symbol().into(),
                    final_op_symbol: op.to_symbol().into(),
                    divisor_label: None,
                    target_hint: Some(target_sign_hint(op)),
                    points: Vec::new(),
                    regions: vec![NumberLineRegion {
                        sample_label: "0".into(),
                        sample_x: Some(0.0),
                        sample_eval_label: eval0,
                        sign: sign_str.into(),
                        shaded: holds,
                    }],
                    solution_latex: tex.clone(),
                };
                return Ok(InequalitySolution {
                    variable,
                    display: disp,
                    latex: tex,
                    steps,
                    visual: Some(visual),
                });
            }

            if roots.len() == 1 {
                let r = &roots[0];
                let outer_holds = op.holds_for_f64(if a_pos { 1.0 } else { -1.0 });
                let root_holds = op.holds_for_zero();
                let sign_str = if a_pos { "+" } else { "-" };
                let (disp, tex) = match (outer_holds, root_holds) {
                    (true, true) => (
                        format!("Semua bilangan real ({variable} ∈ ℝ)"),
                        format!(r"{variable} \in \mathbb{{R}}"),
                    ),
                    (true, false) => (
                        format!("{variable} ≠ {r}"),
                        format!(r"{variable} \neq {}", r.to_latex()),
                    ),
                    (false, true) => (
                        format!("{variable} = {r}"),
                        format!("{variable} = {}", r.to_latex()),
                    ),
                    (false, false) => ("Tidak ada solusi real".to_string(), r"\emptyset".to_string()),
                };
                steps.push(LinearStep {
                    kind: LinearStepKind::CombineLikeTerms,
                    description: format!("Cari akar kembar pembuat nol: ${variable} = {}$", r.to_latex()),
                    left_latex: format!("{variable} = {}", r.to_latex()),
                    right_latex: format!("{variable} = {}", r.to_latex()),
                    sub_steps: Vec::new(),
                });
                let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(r.to_f64()));
                let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(r.to_f64()), None);
                let ev_l = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, sl_x, env);
                let ev_r = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, sr_x, env);
                let one_root_subs = vec![
                    build_quad_sign_test_sub_step("selang kiri", &variable, &a, &b, &c, &sl_lbl, &ev_l, sign_str),
                    build_quad_sign_test_sub_step("selang kanan", &variable, &a, &b, &c, &sr_lbl, &ev_r, sign_str),
                ];
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Uji titik di kiri (${sl_lbl} \\implies {ev_l}$) dan kanan (${sr_lbl} \\implies {ev_r}$), keduanya bertanda ${sign_str}$"
                        ),
                        format!(r"\text{{Kiri: }} {sign_str}, \quad \text{{Kanan: }} {sign_str}"),
                        format!(r"\text{{Kiri: }} {sign_str}, \quad \text{{Kanan: }} {sign_str}"),
                    )
                    .with_sub_steps(one_root_subs),
                );
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: "Arsir daerah yang cocok pada garis bilangan".into(),
                    left_latex: r"\text{Solusi}".into(),
                    right_latex: tex.clone(),
                    sub_steps: Vec::new(),
                });
                let visual = InequalityVisualTrace {
                    variable: variable.clone(),
                    kind: "quadratic".into(),
                    flipped: false,
                    orig_op_symbol: op.to_symbol().into(),
                    final_op_symbol: op.to_symbol().into(),
                    divisor_label: None,
                    target_hint: Some(target_sign_hint(op)),
                    points: vec![NumberLinePoint {
                        label: r.to_string(),
                        latex: r.to_latex(),
                        value: r.to_f64(),
                        closed: root_holds,
                    }],
                    regions: vec![
                        NumberLineRegion {
                            sample_label: sl_lbl,
                            sample_x: Some(sl_x),
                            sample_eval_label: ev_l,
                            sign: sign_str.into(),
                            shaded: outer_holds,
                        },
                        NumberLineRegion {
                            sample_label: sr_lbl,
                            sample_x: Some(sr_x),
                            sample_eval_label: ev_r,
                            sign: sign_str.into(),
                            shaded: outer_holds,
                        },
                    ],
                    solution_latex: tex.clone(),
                };
                return Ok(InequalitySolution {
                    variable,
                    display: disp,
                    latex: tex,
                    steps,
                    visual: Some(visual),
                });
            }

            // Two distinct roots sorted r1 < r2.
            let (r1, r2) = if roots[0].to_f64() <= roots[1].to_f64() {
                (&roots[0], &roots[1])
            } else {
                (&roots[1], &roots[0])
            };

            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Cari akar pembuat nol untuk membagi garis bilangan: ${variable}_1 = {}$ dan ${variable}_2 = {}$",
                    r1.to_latex(),
                    r2.to_latex()
                ),
                left_latex: format!("{variable}_1 = {},\\ {variable}_2 = {}", r1.to_latex(), r2.to_latex()),
                right_latex: format!("{variable}_1 = {},\\ {variable}_2 = {}", r1.to_latex(), r2.to_latex()),
                sub_steps: Vec::new(),
            });

            // Sign outside (r1, r2) matches sign(a); inside (r1, r2) is opposite sign(a).
            let outer_sign = if a_pos { "+" } else { "-" };
            let inner_sign = if a_pos { "-" } else { "+" };
            let (sl_x, s_left) = pick_nice_sample_pair(None, Some(r1.to_f64()));
            let (sm_x, s_mid) = pick_nice_sample_pair(Some(r1.to_f64()), Some(r2.to_f64()));
            let (sr_x, s_right) = pick_nice_sample_pair(Some(r2.to_f64()), None);
            let ev_l = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, sl_x, env);
            let ev_m = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, sm_x, env);
            let ev_r = eval_ineq_sample_label(&lhs_ast, &rhs_ast, &variable, sr_x, env);

            let sign_test_subs = vec![
                build_quad_sign_test_sub_step("selang kiri", &variable, &a, &b, &c, &s_left, &ev_l, outer_sign),
                build_quad_sign_test_sub_step("selang tengah", &variable, &a, &b, &c, &s_mid, &ev_m, inner_sign),
                build_quad_sign_test_sub_step("selang kanan", &variable, &a, &b, &c, &s_right, &ev_r, outer_sign),
            ];
            let sign_summary = format!(
                r"\text{{Kiri ({variable}={s_left}): }} {outer_sign}, \quad \text{{Tengah ({variable}={s_mid}): }} {inner_sign}, \quad \text{{Kanan ({variable}={s_right}): }} {outer_sign}"
            );
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Uji satu titik di tiap selang (${s_left} \\implies {ev_l}$, ${s_mid} \\implies {ev_m}$, ${s_right} \\implies {ev_r}$)"
                    ),
                    sign_summary.clone(),
                    sign_summary,
                )
                .with_sub_steps(sign_test_subs),
            );

            let outer_holds = op.holds_for_f64(if a_pos { 1.0 } else { -1.0 });
            let inclusive = op.holds_for_zero();

            let (disp, tex) = if outer_holds {
                let (lo_op_s, hi_op_s, lo_op_tex, hi_op_tex) = if inclusive {
                    ("≤", "≥", r"\le", r"\ge")
                } else {
                    ("<", ">", "<", ">")
                };
                (
                    format!("{variable} {lo_op_s} {r1} atau {variable} {hi_op_s} {r2}"),
                    format!(
                        r"{variable} {lo_op_tex} {} \;\text{{atau}}\; {variable} {hi_op_tex} {}",
                        r1.to_latex(),
                        r2.to_latex()
                    ),
                )
            } else {
                let (op_s, op_tex) = if inclusive { ("≤", r"\le") } else { ("<", "<") };
                (
                    format!("{r1} {op_s} {variable} {op_s} {r2}"),
                    format!(
                        "{} {op_tex} {variable} {op_tex} {}",
                        r1.to_latex(),
                        r2.to_latex()
                    ),
                )
            };

            let dot_note = if inclusive {
                "titik penuh ●"
            } else {
                "titik bolong ○"
            };
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Arsir daerah yang sesuai tanda {} ({dot_note})", op.to_symbol()),
                left_latex: r"\text{Himpunan solusi}".into(),
                right_latex: tex.clone(),
                sub_steps: Vec::new(),
            });

            let visual = InequalityVisualTrace {
                variable: variable.clone(),
                kind: "quadratic".into(),
                flipped: false,
                orig_op_symbol: op.to_symbol().into(),
                final_op_symbol: op.to_symbol().into(),
                divisor_label: None,
                target_hint: Some(target_sign_hint(op)),
                points: vec![
                    NumberLinePoint {
                        label: r1.to_string(),
                        latex: r1.to_latex(),
                        value: r1.to_f64(),
                        closed: inclusive,
                    },
                    NumberLinePoint {
                        label: r2.to_string(),
                        latex: r2.to_latex(),
                        value: r2.to_f64(),
                        closed: inclusive,
                    },
                ],
                regions: vec![
                    NumberLineRegion {
                        sample_label: s_left,
                        sample_x: Some(sl_x),
                        sample_eval_label: ev_l,
                        sign: outer_sign.into(),
                        shaded: outer_holds,
                    },
                    NumberLineRegion {
                        sample_label: s_mid,
                        sample_x: Some(sm_x),
                        sample_eval_label: ev_m,
                        sign: inner_sign.into(),
                        shaded: !outer_holds,
                    },
                    NumberLineRegion {
                        sample_label: s_right,
                        sample_x: Some(sr_x),
                        sample_eval_label: ev_r,
                        sign: outer_sign.into(),
                        shaded: outer_holds,
                    },
                ],
                solution_latex: tex.clone(),
            };

            Ok(InequalitySolution {
                variable,
                display: disp,
                latex: tex,
                steps,
                visual: Some(visual),
            })
        }
        _ => Err(MathError::InvalidStepInput(
            "Pertidaksamaan saat ini mendukung bentuk linear, berantai, kuadrat, dan rasional satu variabel".into(),
        )),
    }
}

fn pick_single_ineq_var(
    all_vars: &BTreeSet<String>,
    env: &BTreeMap<String, ExactValue>,
) -> Option<String> {
    let unbound: Vec<&String> = all_vars.iter().filter(|v| !env.contains_key(*v)).collect();
    if unbound.len() == 1 {
        Some(unbound[0].clone())
    } else if unbound.is_empty() && all_vars.len() == 1 {
        all_vars.iter().next().cloned()
    } else {
        None
    }
}

#[derive(Debug, Clone)]
struct Poly2 {
    c0: RBig,
    c1: RBig,
    c2: RBig,
}

impl Poly2 {
    fn constant(c0: RBig) -> Self {
        Self {
            c0,
            c1: RBig::ZERO,
            c2: RBig::ZERO,
        }
    }
    fn var() -> Self {
        Self {
            c0: RBig::ZERO,
            c1: RBig::ONE,
            c2: RBig::ZERO,
        }
    }
    fn degree(&self) -> usize {
        if !self.c2.is_zero() {
            2
        } else if !self.c1.is_zero() {
            1
        } else {
            0
        }
    }
    fn is_zero(&self) -> bool {
        self.c0.is_zero() && self.c1.is_zero() && self.c2.is_zero()
    }
    fn add(&self, o: &Self) -> Self {
        Self {
            c0: &self.c0 + &o.c0,
            c1: &self.c1 + &o.c1,
            c2: &self.c2 + &o.c2,
        }
    }
    fn sub(&self, o: &Self) -> Self {
        Self {
            c0: &self.c0 - &o.c0,
            c1: &self.c1 - &o.c1,
            c2: &self.c2 - &o.c2,
        }
    }
    fn neg(&self) -> Self {
        Self {
            c0: -&self.c0,
            c1: -&self.c1,
            c2: -&self.c2,
        }
    }
    fn mul(&self, o: &Self) -> Option<Self> {
        if self.degree() + o.degree() > 2 {
            return None;
        }
        Some(Self {
            c0: &self.c0 * &o.c0,
            c1: &self.c0 * &o.c1 + &self.c1 * &o.c0,
            c2: &self.c0 * &o.c2 + &self.c1 * &o.c1 + &self.c2 * &o.c0,
        })
    }
    fn eval_rbig(&self, x: &RBig) -> RBig {
        &self.c0 + &self.c1 * x + &self.c2 * x * x
    }
    fn eval_f64(&self, x: f64) -> f64 {
        ExactValue::Rational(self.c0.clone()).to_f64()
            + ExactValue::Rational(self.c1.clone()).to_f64() * x
            + ExactValue::Rational(self.c2.clone()).to_f64() * x * x
    }
    fn to_latex(&self, var: &str) -> String {
        let mut parts: Vec<(bool, String)> = Vec::new();
        if !self.c2.is_zero() {
            let neg = self.c2 < RBig::ZERO;
            let abs_v = if neg { -&self.c2 } else { self.c2.clone() };
            let t = if abs_v == RBig::ONE {
                format!("{var}^2")
            } else {
                format!("{}{var}^2", ExactValue::Rational(abs_v).to_latex())
            };
            parts.push((neg, t));
        }
        if !self.c1.is_zero() {
            let neg = self.c1 < RBig::ZERO;
            let abs_v = if neg { -&self.c1 } else { self.c1.clone() };
            let t = if abs_v == RBig::ONE {
                var.to_string()
            } else {
                format!("{}{var}", ExactValue::Rational(abs_v).to_latex())
            };
            parts.push((neg, t));
        }
        if !self.c0.is_zero() || parts.is_empty() {
            let neg = self.c0 < RBig::ZERO;
            let abs_v = if neg { -&self.c0 } else { self.c0.clone() };
            parts.push((neg, ExactValue::Rational(abs_v).to_latex()));
        }
        let mut out = String::new();
        for (idx, (neg, term)) in parts.into_iter().enumerate() {
            if idx == 0 {
                if neg {
                    out.push('-');
                }
                out.push_str(&term);
            } else if neg {
                out.push_str(" - ");
                out.push_str(&term);
            } else {
                out.push_str(" + ");
                out.push_str(&term);
            }
        }
        out
    }
    fn eval_subst_latex(&self, sample_lbl: &str) -> String {
        let sp = if sample_lbl.starts_with('-') || sample_lbl.contains('.') {
            format!(r"\left({sample_lbl}\right)")
        } else {
            sample_lbl.to_string()
        };
        let mut out = String::new();
        let mut first = true;
        if !self.c2.is_zero() {
            let neg = self.c2 < RBig::ZERO;
            let abs_v = if neg { -&self.c2 } else { self.c2.clone() };
            if neg {
                out.push('-');
            }
            if abs_v == RBig::ONE {
                out.push_str(&format!("{sp}^2"));
            } else {
                out.push_str(&format!(r"{} \cdot {sp}^2", ExactValue::Rational(abs_v).to_latex()));
            }
            first = false;
        }
        if !self.c1.is_zero() {
            let neg = self.c1 < RBig::ZERO;
            let abs_v = if neg { -&self.c1 } else { self.c1.clone() };
            if first {
                if neg {
                    out.push('-');
                }
            } else {
                out.push_str(if neg { " - " } else { " + " });
            }
            if abs_v == RBig::ONE {
                out.push_str(&sp);
            } else {
                out.push_str(&format!(r"{}\left({sample_lbl}\right)", ExactValue::Rational(abs_v).to_latex()));
            }
            first = false;
        }
        if !self.c0.is_zero() || first {
            let neg = self.c0 < RBig::ZERO;
            let abs_v = if neg { -&self.c0 } else { self.c0.clone() };
            if first {
                if neg {
                    out.push('-');
                }
            } else {
                out.push_str(if neg { " - " } else { " + " });
            }
            out.push_str(&ExactValue::Rational(abs_v).to_latex());
        }
        out
    }
    fn real_roots_exact(&self) -> Result<Vec<ExactValue>, MathError> {
        match self.degree() {
            0 => Ok(Vec::new()),
            1 => Ok(vec![ExactValue::Rational(-&self.c0 / &self.c1)]),
            2 => {
                let a = ExactValue::Rational(self.c2.clone());
                let b = ExactValue::Rational(self.c1.clone());
                let c = ExactValue::Rational(self.c0.clone());
                let disc = b
                    .checked_mul(&b)?
                    .checked_sub(&ExactValue::from_int(4).checked_mul(&a)?.checked_mul(&c)?)?;
                if disc.is_negative() {
                    return Ok(Vec::new());
                }
                let denom = ExactValue::from_int(2).checked_mul(&a)?;
                let neg_b = b.checked_neg();
                if disc.is_zero() {
                    return Ok(vec![neg_b.checked_div(&denom)?]);
                }
                let sq = disc.checked_sqrt()?;
                let r1 = neg_b.checked_sub(&sq)?.checked_div(&denom)?;
                let r2 = neg_b.checked_add(&sq)?.checked_div(&denom)?;
                if r1.to_f64() <= r2.to_f64() {
                    Ok(vec![r1, r2])
                } else {
                    Ok(vec![r2, r1])
                }
            }
            _ => Ok(Vec::new()),
        }
    }
}

#[derive(Debug, Clone)]
struct RatPoly2 {
    num: Poly2,
    den: Poly2,
}

fn expr_to_rat_poly2(
    expr: &Expr,
    unknown: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<RatPoly2> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(RatPoly2 {
            num: Poly2::constant(r.clone()),
            den: Poly2::constant(RBig::ONE),
        }),
        Expr::Var(name) => {
            if name == unknown {
                Some(RatPoly2 {
                    num: Poly2::var(),
                    den: Poly2::constant(RBig::ONE),
                })
            } else if let Some(ExactValue::Rational(r)) = env.get(name) {
                Some(RatPoly2 {
                    num: Poly2::constant(r.clone()),
                    den: Poly2::constant(RBig::ONE),
                })
            } else {
                None
            }
        }
        Expr::Unary { op, expr } => {
            let p = expr_to_rat_poly2(expr, unknown, env)?;
            match op {
                UnaryOp::Pos => Some(p),
                UnaryOp::Neg => Some(RatPoly2 {
                    num: p.num.neg(),
                    den: p.den,
                }),
            }
        }
        Expr::Binary { op, left, right } => {
            let l = expr_to_rat_poly2(left, unknown, env)?;
            let r = expr_to_rat_poly2(right, unknown, env)?;
            match op {
                BinaryOp::Add | BinaryOp::Sub => {
                    let same_den = l.den.c0 == r.den.c0 && l.den.c1 == r.den.c1 && l.den.c2 == r.den.c2;
                    if same_den {
                        let num = if *op == BinaryOp::Add {
                            l.num.add(&r.num)
                        } else {
                            l.num.sub(&r.num)
                        };
                        return Some(RatPoly2 { num, den: l.den });
                    }
                    let ld = l.den.mul(&r.den)?;
                    let ln = l.num.mul(&r.den)?;
                    let rn = r.num.mul(&l.den)?;
                    let num = if *op == BinaryOp::Add {
                        ln.add(&rn)
                    } else {
                        ln.sub(&rn)
                    };
                    Some(RatPoly2 { num, den: ld })
                }
                BinaryOp::Mul => Some(RatPoly2 {
                    num: l.num.mul(&r.num)?,
                    den: l.den.mul(&r.den)?,
                }),
                BinaryOp::Div => {
                    if r.num.is_zero() {
                        return None;
                    }
                    Some(RatPoly2 {
                        num: l.num.mul(&r.den)?,
                        den: l.den.mul(&r.num)?,
                    })
                }
                BinaryOp::Pow => {
                    if r.num.degree() != 0 || r.den.degree() != 0 {
                        return None;
                    }
                    let exp_r = &r.num.c0 / &r.den.c0;
                    let exp_i = i64::try_from(exp_r).ok()?;
                    match exp_i {
                        0 => Some(RatPoly2 {
                            num: Poly2::constant(RBig::ONE),
                            den: Poly2::constant(RBig::ONE),
                        }),
                        1 => Some(l),
                        2 => Some(RatPoly2 {
                            num: l.num.mul(&l.num)?,
                            den: l.den.mul(&l.den)?,
                        }),
                        _ => None,
                    }
                }
            }
        }
        _ => None,
    }
}

fn f64_to_clean_rbig(v: f64) -> RBig {
    let rounded = v.round();
    if (v - rounded).abs() < 1e-9 {
        return RBig::from(rounded as i64);
    }
    let scaled = (v * 100.0).round() as i64;
    RBig::from(scaled) / RBig::from(100)
}

fn fmt_signed_eval_rbig(v: &RBig) -> String {
    if v.is_zero() {
        return "0".to_string();
    }
    let sign = if *v > RBig::ZERO { "+" } else { "-" };
    let abs_v = if *v < RBig::ZERO { -v.clone() } else { v.clone() };
    format!("{sign}{}", ExactValue::Rational(abs_v).to_latex())
}

fn fmt_signed_eval_plain(v: &RBig) -> String {
    if v.is_zero() {
        return "0".to_string();
    }
    let sign = if *v > RBig::ZERO { "+" } else { "−" };
    let abs_v = if *v < RBig::ZERO { -v.clone() } else { v.clone() };
    let ev = ExactValue::Rational(abs_v);
    format!("{sign}{ev}")
}

fn build_interval_set_notation(
    var: &str,
    points: &[NumberLinePoint],
    regions: &[NumberLineRegion],
) -> (String, String) {
    let mut parts_disp: Vec<String> = Vec::new();
    let mut parts_tex: Vec<String> = Vec::new();

    if points.is_empty() {
        if regions.first().is_some_and(|r| r.shaded) {
            return (
                format!("Semua bilangan real ({var} ∈ ℝ)"),
                format!(r"{var} \in \mathbb{{R}}"),
            );
        }
        return ("Tidak ada solusi real".to_string(), r"\emptyset".to_string());
    }

    // Walk contiguous runs of shaded regions and isolated closed points.
    let n = points.len();
    let mut r_idx = 0usize;
    while r_idx < regions.len() {
        if !regions[r_idx].shaded {
            // Check if the right boundary point of this unshaded region is an isolated closed point.
            if r_idx < n && points[r_idx].closed && !regions[r_idx + 1].shaded {
                parts_disp.push(format!("{var} = {}", points[r_idx].label));
                parts_tex.push(format!("{var} = {}", points[r_idx].latex));
            }
            r_idx += 1;
            continue;
        }
        let start_r = r_idx;
        let mut end_r = r_idx;
        while end_r < n && points[end_r].closed && regions[end_r + 1].shaded {
            end_r += 1;
        }
        match (start_r == 0, end_r == n) {
            (true, true) => {
                return (
                    format!("Semua bilangan real ({var} ∈ ℝ)"),
                    format!(r"{var} \in \mathbb{{R}}"),
                );
            }
            (true, false) => {
                let p = &points[end_r];
                let (op_s, op_t) = if p.closed { ("≤", r"\le") } else { ("<", "<") };
                parts_disp.push(format!("{var} {op_s} {}", p.label));
                parts_tex.push(format!("{var} {op_t} {}", p.latex));
            }
            (false, true) => {
                let p = &points[start_r - 1];
                let (op_s, op_t) = if p.closed { ("≥", r"\ge") } else { (">", ">") };
                parts_disp.push(format!("{var} {op_s} {}", p.label));
                parts_tex.push(format!("{var} {op_t} {}", p.latex));
            }
            (false, false) => {
                let lp = &points[start_r - 1];
                let rp = &points[end_r];
                let (lop_s, lop_t) = if lp.closed { ("≤", r"\le") } else { ("<", "<") };
                let (rop_s, rop_t) = if rp.closed { ("≤", r"\le") } else { ("<", "<") };
                parts_disp.push(format!("{} {lop_s} {var} {rop_s} {}", lp.label, rp.label));
                parts_tex.push(format!("{} {lop_t} {var} {rop_t} {}", lp.latex, rp.latex));
            }
        }
        r_idx = end_r + 1;
    }

    if parts_disp.is_empty() {
        ("Tidak ada solusi real".to_string(), r"\emptyset".to_string())
    } else {
        (parts_disp.join(" atau "), parts_tex.join(r" \;\text{atau}\; "))
    }
}

fn solve_chained_inequality(
    left_s: &str,
    op1: IneqOp,
    mid_s: &str,
    op2: IneqOp,
    right_s: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<InequalitySolution, MathError> {
    let left_ast = parse_expr(left_s)?;
    let mid_ast = parse_expr(mid_s)?;
    let right_ast = parse_expr(right_s)?;

    let all_vars: BTreeSet<String> = left_ast
        .referenced_vars()
        .into_iter()
        .chain(mid_ast.referenced_vars())
        .chain(right_ast.referenced_vars())
        .filter(|v| v != "pi" && v != "e")
        .collect();

    let Some(var) = pick_single_ineq_var(&all_vars, env) else {
        return Err(MathError::InvalidStepInput(
            "Pertidaksamaan berantai memerlukan tepat satu variabel".into(),
        ));
    };

    let mut clean_env = env.clone();
    clean_env.remove(&var);

    let (Some(lp), Some(mp), Some(rp)) = (
        expr_to_rat_poly2(&left_ast, &var, &clean_env),
        expr_to_rat_poly2(&mid_ast, &var, &clean_env),
        expr_to_rat_poly2(&right_ast, &var, &clean_env),
    ) else {
        return Err(MathError::InvalidStepInput(
            "Pertidaksamaan berantai saat ini mendukung bentuk linear satu variabel".into(),
        ));
    };

    if lp.den.degree() != 0
        || mp.den.degree() != 0
        || rp.den.degree() != 0
        || lp.num.degree() > 1
        || mp.num.degree() > 1
        || rp.num.degree() > 1
    {
        return Err(MathError::InvalidStepInput(
            "Pertidaksamaan berantai saat ini mendukung bentuk linear satu variabel".into(),
        ));
    }

    let l_c1 = &lp.num.c1 / &lp.den.c0;
    let l_c0 = &lp.num.c0 / &lp.den.c0;
    let m_c1 = &mp.num.c1 / &mp.den.c0;
    let m_c0 = &mp.num.c0 / &mp.den.c0;
    let r_c1 = &rp.num.c1 / &rp.den.c0;
    let r_c0 = &rp.num.c0 / &rp.den.c0;

    let init_tex = format!(
        "{} {} {} {} {}",
        left_ast.to_latex(),
        op1.to_latex(),
        mid_ast.to_latex(),
        op2.to_latex(),
        right_ast.to_latex()
    );
    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        "Pertidaksamaan berantai awal",
        init_tex.clone(),
        init_tex,
    )];

    // Standard simultaneous 3-part form: `L op1 a*x + b op2 R` (a != 0)
    let (lo_val, lo_closed, hi_val, hi_closed, flipped, divisor_lbl) = if l_c1.is_zero()
        && r_c1.is_zero()
        && !m_c1.is_zero()
    {
        let mut l_now = l_c0.clone();
        let mut r_now = r_c0.clone();
        let a = m_c1.clone();
        let b = m_c0.clone();

        if !b.is_zero() {
            l_now = &l_now - &b;
            r_now = &r_now - &b;
            let action_desc = if b > RBig::ZERO {
                format!("Kurangi ketiga ruas dengan ${}$", ExactValue::Rational(b.clone()).to_latex())
            } else {
                format!(
                    "Tambah ketiga ruas dengan ${}$",
                    ExactValue::Rational(-b.clone()).to_latex()
                )
            };
            let mid_term = if a == RBig::ONE {
                var.clone()
            } else if a == -RBig::ONE {
                format!("-{var}")
            } else {
                format!("{}{var}", ExactValue::Rational(a.clone()).to_latex())
            };
            let row_tex = format!(
                "{} {} {mid_term} {} {}",
                ExactValue::Rational(l_now.clone()).to_latex(),
                op1.to_latex(),
                op2.to_latex(),
                ExactValue::Rational(r_now.clone()).to_latex()
            );
            steps.push(LinearStep::new(
                LinearStepKind::MoveConstantTerm,
                action_desc,
                row_tex.clone(),
                row_tex,
            ));
        }

        let is_neg = a < RBig::ZERO;
        let b1 = &l_now / &a;
        let b2 = &r_now / &a;
        let f_op1 = if is_neg { op1.flip() } else { op1 };
        let f_op2 = if is_neg { op2.flip() } else { op2 };

        let (lo_v, lo_op, hi_v, hi_op) = if f_op1.is_less_dir() {
            (b1.clone(), f_op1, b2.clone(), f_op2)
        } else {
            (b2.clone(), f_op2.flip(), b1.clone(), f_op1.flip())
        };

        if a != RBig::ONE {
            let a_ev = ExactValue::Rational(a.clone());
            let l_ev = ExactValue::Rational(l_now.clone());
            let r_ev = ExactValue::Rational(r_now.clone());
            let b1_ev = ExactValue::Rational(b1.clone());
            let b2_ev = ExactValue::Rational(b2.clone());
            let mut div_subs = Vec::new();
            let has_frac = !b1.denominator().is_one() || !b2.denominator().is_one() || !a.denominator().is_one();
            if is_neg || has_frac {
                div_subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    "Hitung batas kiri dengan membagi ruas kiri",
                    format!(r"\frac{{{}}}{{{}}} = {}", l_ev.to_latex(), a_ev.to_latex(), b1_ev.to_latex()),
                    format!(r"\frac{{{}}}{{{}}} = {}", l_ev.to_latex(), a_ev.to_latex(), b1_ev.to_latex()),
                ));
                div_subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    "Hitung batas kanan dengan membagi ruas kanan",
                    format!(r"\frac{{{}}}{{{}}} = {}", r_ev.to_latex(), a_ev.to_latex(), b2_ev.to_latex()),
                    format!(r"\frac{{{}}}{{{}}} = {}", r_ev.to_latex(), a_ev.to_latex(), b2_ev.to_latex()),
                ));
                if is_neg {
                    div_subs.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Karena dibagi bilangan negatif ${}$, kedua tanda berbalik lalu batas kecil ditulis di kiri",
                            a_ev.to_latex()
                        ),
                        format!(
                            "{} {} {var} {} {}",
                            ExactValue::Rational(lo_v.clone()).to_latex(),
                            lo_op.to_latex(),
                            hi_op.to_latex(),
                            ExactValue::Rational(hi_v.clone()).to_latex()
                        ),
                        format!(
                            "{} {} {var} {} {}",
                            ExactValue::Rational(lo_v.clone()).to_latex(),
                            lo_op.to_latex(),
                            hi_op.to_latex(),
                            ExactValue::Rational(hi_v.clone()).to_latex()
                        ),
                    ));
                }
            }
            let div_desc = if is_neg {
                format!(
                    "Bagi ketiga ruas dengan ${}$ lalu balik kedua tanda pertidaksamaan",
                    a_ev.to_latex()
                )
            } else {
                format!("Bagi ketiga ruas dengan ${}$ (positif, tanda tetap)", a_ev.to_latex())
            };
            let div_tex = format!(
                "{} {} {var} {} {}",
                ExactValue::Rational(lo_v.clone()).to_latex(),
                lo_op.to_latex(),
                hi_op.to_latex(),
                ExactValue::Rational(hi_v.clone()).to_latex()
            );
            steps.push(
                LinearStep::new(LinearStepKind::DivideByCoefficient, div_desc, div_tex.clone(), div_tex)
                    .with_sub_steps(div_subs),
            );
        }

        (
            Some(lo_v),
            lo_op.holds_for_zero(),
            Some(hi_v),
            hi_op.holds_for_zero(),
            is_neg,
            Some(ExactValue::Rational(a).to_string()),
        )
    } else {
        // General linear chain: solve `L op1 M` AND `M op2 R` and intersect both half-lines.
        let mut lo: Option<(RBig, bool)> = None;
        let mut hi: Option<(RBig, bool)> = None;
        let mut any_flip = false;
        let mut part_subs = Vec::new();
        let pairs = [
            ("Bagian kiri", &l_c1, &l_c0, op1, &m_c1, &m_c0),
            ("Bagian kanan", &m_c1, &m_c0, op2, &r_c1, &r_c0),
        ];
        for (label, ac1, ac0, op_p, bc1, bc0) in pairs {
            // (ac1 - bc1)*x op_p (bc0 - ac0)
            let coeff = ac1 - bc1;
            let rhs_v = bc0 - ac0;
            if coeff.is_zero() {
                if !op_p.holds_for_f64(ExactValue::Rational(-rhs_v).to_f64()) {
                    let empty_tex = r"\emptyset".to_string();
                    steps.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        format!("{label} tidak pernah terpenuhi sehingga irisannya kosong"),
                        empty_tex.clone(),
                        empty_tex.clone(),
                    ));
                    return Ok(InequalitySolution {
                        variable: var,
                        display: "Tidak ada solusi real".into(),
                        latex: empty_tex,
                        steps,
                        visual: None,
                    });
                }
                continue;
            }
            let neg = coeff < RBig::ZERO;
            if neg {
                any_flip = true;
            }
            let eff_op = if neg { op_p.flip() } else { op_p };
            let bound = &rhs_v / &coeff;
            let b_tex = ExactValue::Rational(bound.clone()).to_latex();
            part_subs.push(LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!("Selesaikan {label}: ${var} {} {b_tex}$", eff_op.to_latex()),
                format!("{var} {} {b_tex}", eff_op.to_latex()),
                format!("{var} {} {b_tex}", eff_op.to_latex()),
            ));
            let closed = eff_op.holds_for_zero();
            if eff_op.is_less_dir() {
                // x <= bound or x < bound (upper bound)
                hi = match hi {
                    None => Some((bound, closed)),
                    Some((cur, cur_c)) => {
                        if bound < cur || (bound == cur && !closed && cur_c) {
                            Some((bound, closed))
                        } else {
                            Some((cur, cur_c))
                        }
                    }
                };
            } else {
                // x >= bound or x > bound (lower bound)
                lo = match lo {
                    None => Some((bound, closed)),
                    Some((cur, cur_c)) => {
                        if bound > cur || (bound == cur && !closed && cur_c) {
                            Some((bound, closed))
                        } else {
                            Some((cur, cur_c))
                        }
                    }
                };
            }
        }
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Pecah menjadi dua pertidaksamaan lalu ambil irisan solusinya",
                r"\text{Irisan dua pertidaksamaan}",
                r"\text{Irisan dua pertidaksamaan}",
            )
            .with_sub_steps(part_subs),
        );
        (
            lo.as_ref().map(|(v, _)| v.clone()),
            lo.as_ref().is_some_and(|(_, c)| *c),
            hi.as_ref().map(|(v, _)| v.clone()),
            hi.as_ref().is_some_and(|(_, c)| *c),
            any_flip,
            None,
        )
    };

    // Assemble final interval, number line points, and regions.
    let (points, regions, disp, tex, hint) = match (lo_val, hi_val) {
        (Some(lv), Some(hv)) => {
            if lv > hv || (lv == hv && (!lo_closed || !hi_closed)) {
                let empty_tex = r"\emptyset".to_string();
                let regions = vec![NumberLineRegion {
                    sample_label: "0".into(),
                    sample_x: Some(0.0),
                    sample_eval_label: String::new(),
                    sign: String::new(),
                    shaded: false,
                }];
                (
                    Vec::new(),
                    regions,
                    "Tidak ada solusi real".to_string(),
                    empty_tex,
                    "Batas kiri melebihi batas kanan sehingga tidak ada irisan".to_string(),
                )
            } else if lv == hv {
                let ev = ExactValue::Rational(lv);
                let pt = NumberLinePoint {
                    label: ev.to_string(),
                    latex: ev.to_latex(),
                    value: ev.to_f64(),
                    closed: true,
                };
                let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(pt.value));
                let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(pt.value), None);
                let regions = vec![
                    NumberLineRegion {
                        sample_label: sl_lbl,
                        sample_x: Some(sl_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: false,
                    },
                    NumberLineRegion {
                        sample_label: sr_lbl,
                        sample_x: Some(sr_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: false,
                    },
                ];
                let d = format!("{var} = {}", pt.label);
                let t = format!("{var} = {}", pt.latex);
                (
                    vec![pt],
                    regions,
                    d,
                    t,
                    "Hanya satu titik yang memenuhi kedua batas".to_string(),
                )
            } else {
                let l_ev = ExactValue::Rational(lv);
                let h_ev = ExactValue::Rational(hv);
                let p1 = NumberLinePoint {
                    label: l_ev.to_string(),
                    latex: l_ev.to_latex(),
                    value: l_ev.to_f64(),
                    closed: lo_closed,
                };
                let p2 = NumberLinePoint {
                    label: h_ev.to_string(),
                    latex: h_ev.to_latex(),
                    value: h_ev.to_f64(),
                    closed: hi_closed,
                };
                let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(p1.value));
                let (sm_x, sm_lbl) = pick_nice_sample_pair(Some(p1.value), Some(p2.value));
                let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(p2.value), None);
                let regions = vec![
                    NumberLineRegion {
                        sample_label: sl_lbl,
                        sample_x: Some(sl_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: false,
                    },
                    NumberLineRegion {
                        sample_label: sm_lbl,
                        sample_x: Some(sm_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: true,
                    },
                    NumberLineRegion {
                        sample_label: sr_lbl,
                        sample_x: Some(sr_x),
                        sample_eval_label: String::new(),
                        sign: String::new(),
                        shaded: false,
                    },
                ];
                let (d, t) = build_interval_set_notation(&var, &[p1.clone(), p2.clone()], &regions);
                let hint = format!("Arsir selang di antara {} dan {}", p1.label, p2.label);
                (vec![p1, p2], regions, d, t, hint)
            }
        }
        (Some(lv), None) => {
            let l_ev = ExactValue::Rational(lv);
            let pt = NumberLinePoint {
                label: l_ev.to_string(),
                latex: l_ev.to_latex(),
                value: l_ev.to_f64(),
                closed: lo_closed,
            };
            let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(pt.value));
            let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(pt.value), None);
            let regions = vec![
                NumberLineRegion {
                    sample_label: sl_lbl,
                    sample_x: Some(sl_x),
                    sample_eval_label: String::new(),
                    sign: String::new(),
                    shaded: false,
                },
                NumberLineRegion {
                    sample_label: sr_lbl,
                    sample_x: Some(sr_x),
                    sample_eval_label: String::new(),
                    sign: String::new(),
                    shaded: true,
                },
            ];
            let (d, t) = build_interval_set_notation(&var, &[pt.clone()], &regions);
            (vec![pt], regions, d, t, "Arsir selang ke kanan dari batas".to_string())
        }
        (None, Some(hv)) => {
            let h_ev = ExactValue::Rational(hv);
            let pt = NumberLinePoint {
                label: h_ev.to_string(),
                latex: h_ev.to_latex(),
                value: h_ev.to_f64(),
                closed: hi_closed,
            };
            let (sl_x, sl_lbl) = pick_nice_sample_pair(None, Some(pt.value));
            let (sr_x, sr_lbl) = pick_nice_sample_pair(Some(pt.value), None);
            let regions = vec![
                NumberLineRegion {
                    sample_label: sl_lbl,
                    sample_x: Some(sl_x),
                    sample_eval_label: String::new(),
                    sign: String::new(),
                    shaded: true,
                },
                NumberLineRegion {
                    sample_label: sr_lbl,
                    sample_x: Some(sr_x),
                    sample_eval_label: String::new(),
                    sign: String::new(),
                    shaded: false,
                },
            ];
            let (d, t) = build_interval_set_notation(&var, &[pt.clone()], &regions);
            (vec![pt], regions, d, t, "Arsir selang ke kiri dari batas".to_string())
        }
        (None, None) => (
            Vec::new(),
            vec![NumberLineRegion {
                sample_label: "0".into(),
                sample_x: Some(0.0),
                sample_eval_label: String::new(),
                sign: String::new(),
                shaded: true,
            }],
            format!("Semua bilangan real ({var} ∈ ℝ)"),
            format!(r"{var} \in \mathbb{{R}}"),
            "Semua bilangan real memenuhi pertidaksamaan".to_string(),
        ),
    };

    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Tulis himpunan penyelesaian lalu tandai batas pada garis bilangan",
        r"\text{Himpunan solusi}",
        tex.clone(),
    ));

    let visual = InequalityVisualTrace {
        variable: var.clone(),
        kind: "chained".into(),
        flipped,
        orig_op_symbol: op1.to_symbol().into(),
        final_op_symbol: if flipped {
            op1.flip().to_symbol().into()
        } else {
            op1.to_symbol().into()
        },
        divisor_label: divisor_lbl,
        target_hint: Some(hint),
        points,
        regions,
        solution_latex: tex.clone(),
    };

    Ok(InequalitySolution {
        variable: var,
        display: disp,
        latex: tex,
        steps,
        visual: Some(visual),
    })
}

fn try_solve_rational_inequality(
    lhs_ast: &Expr,
    op: IneqOp,
    rhs_ast: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<InequalitySolution>, MathError> {
    let mut clean_env = env.clone();
    clean_env.remove(var);

    let (Some(lr), Some(rr)) = (
        expr_to_rat_poly2(lhs_ast, var, &clean_env),
        expr_to_rat_poly2(rhs_ast, var, &clean_env),
    ) else {
        return Ok(None);
    };

    // Only intercept genuine rational inequalities (denominator depends on `var`).
    if lr.den.degree() == 0 && rr.den.degree() == 0 {
        return Ok(None);
    }

    // Move RHS to LHS into a single fraction: (lr.num * rr.den - rr.num * lr.den) / (lr.den * rr.den) op 0
    let Some(common_den) = lr.den.mul(&rr.den) else {
        return Ok(None);
    };
    let same_den =
        lr.den.c0 == rr.den.c0 && lr.den.c1 == rr.den.c1 && lr.den.c2 == rr.den.c2;
    let (num_poly, den_poly) = if same_den {
        (lr.num.sub(&rr.num), lr.den.clone())
    } else {
        let (Some(ln), Some(rn)) = (lr.num.mul(&rr.den), rr.num.mul(&lr.den)) else {
            return Ok(None);
        };
        (ln.sub(&rn), common_den)
    };

    if den_poly.degree() == 0 || den_poly.is_zero() {
        return Ok(None);
    }

    let num_tex = num_poly.to_latex(var);
    let den_tex = den_poly.to_latex(var);
    let frac_tex = format!(r"\frac{{{num_tex}}}{{{den_tex}}}");

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        "Pertidaksamaan rasional awal",
        format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
        format!("{} {} {}", lhs_ast.to_latex(), op.to_latex(), rhs_ast.to_latex()),
    )];

    if !rr.num.is_zero() {
        let rhs_moved = format!("{frac_tex} {} 0", op.to_latex());
        steps.push(LinearStep::new(
            LinearStepKind::MoveVariableTerm,
            "Pindahkan ruas kanan ke kiri lalu samakan penyebutnya agar ruas kanan menjadi $0$",
            rhs_moved.clone(),
            rhs_moved,
        ));
    }

    let num_roots = num_poly.real_roots_exact()?;
    let den_roots = den_poly.real_roots_exact()?;

    // Merge critical points; denominator poles ALWAYS stay open (`closed = false`) even for <= / >=!
    #[derive(Clone)]
    struct CritPt {
        val: ExactValue,
        f64_v: f64,
        is_pole: bool,
    }
    let mut raw_pts: Vec<CritPt> = Vec::new();
    for r in &num_roots {
        raw_pts.push(CritPt {
            val: r.clone(),
            f64_v: r.to_f64(),
            is_pole: false,
        });
    }
    for r in &den_roots {
        raw_pts.push(CritPt {
            val: r.clone(),
            f64_v: r.to_f64(),
            is_pole: true,
        });
    }
    raw_pts.sort_by(|a, b| a.f64_v.total_cmp(&b.f64_v));

    let mut merged_pts: Vec<CritPt> = Vec::new();
    for pt in raw_pts {
        if let Some(last) = merged_pts.last_mut()
            && (last.f64_v - pt.f64_v).abs() < 1e-9
        {
            last.is_pole = last.is_pole || pt.is_pole;
            continue;
        }
        merged_pts.push(pt);
    }

    // Critical points & domain condition step with Show-Before-Eval sub_steps.
    let mut crit_subs = Vec::new();
    if num_roots.is_empty() {
        crit_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Pembilang ${num_tex} = 0$ tidak memiliki akar real"),
            format!(r"{num_tex} = 0 \implies \emptyset"),
            format!(r"{num_tex} = 0 \implies \emptyset"),
        ));
    } else {
        let nr_tex = num_roots
            .iter()
            .map(|r| format!("{var} = {}", r.to_latex()))
            .collect::<Vec<_>>()
            .join(r",\ ");
        crit_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Pembuat nol pembilang dari ${num_tex} = 0$"),
            nr_tex.clone(),
            nr_tex,
        ));
    }
    let dr_tex = den_roots
        .iter()
        .map(|r| format!(r"{var} \neq {}", r.to_latex()))
        .collect::<Vec<_>>()
        .join(r",\ ");
    if !den_roots.is_empty() {
        crit_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Syarat penyebut ${den_tex} \\neq 0$ (titik kutub selalu terbuka)"),
            dr_tex.clone(),
            dr_tex.clone(),
        ));
    } else {
        crit_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Penyebut ${den_tex}$ tidak pernah bernilai $0$ di bilangan real"),
            format!(r"{den_tex} \neq 0 \; \forall {var} \in \mathbb{{R}}"),
            format!(r"{den_tex} \neq 0 \; \forall {var} \in \mathbb{{R}}"),
        ));
    }

    let crit_summary = merged_pts
        .iter()
        .map(|p| {
            if p.is_pole {
                format!(r"{var} \neq {}", p.val.to_latex())
            } else {
                format!("{var} = {}", p.val.to_latex())
            }
        })
        .collect::<Vec<_>>()
        .join(r",\ ");
    let crit_latex = if crit_summary.is_empty() {
        format!(r"{den_tex} \neq 0")
    } else {
        crit_summary
    };
    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Cari pembuat nol pembilang dan syarat domain penyebut (${den_tex} \\neq 0$)"),
            crit_latex.clone(),
            crit_latex,
        )
        .with_sub_steps(crit_subs),
    );

    // Build number-line points: poles are ALWAYS open (`closed = false`), numerator roots follow op.
    let inclusive = op.holds_for_zero();
    let nl_points: Vec<NumberLinePoint> = merged_pts
        .iter()
        .map(|p| NumberLinePoint {
            label: p.val.to_string(),
            latex: p.val.to_latex(),
            value: p.f64_v,
            closed: !p.is_pole && inclusive,
        })
        .collect();

    // Test one exact rational sample in each of the (merged_pts.len() + 1) intervals.
    let region_count = nl_points.len() + 1;
    let mut regions: Vec<NumberLineRegion> = Vec::with_capacity(region_count);
    let mut sign_subs: Vec<LinearStep> = Vec::with_capacity(region_count);
    let mut sign_tags: Vec<String> = Vec::with_capacity(region_count);

    for idx in 0..region_count {
        let lo = if idx == 0 { None } else { Some(nl_points[idx - 1].value) };
        let hi = if idx == nl_points.len() {
            None
        } else {
            Some(nl_points[idx].value)
        };
        let (sx, slbl) = pick_nice_sample_pair(lo, hi);
        let sx_r = f64_to_clean_rbig(sx);
        let n_val = num_poly.eval_rbig(&sx_r);
        let d_val = den_poly.eval_rbig(&sx_r);

        let (eval_f, eval_tex, eval_plain) = if !d_val.is_zero() {
            let q_val = &n_val / &d_val;
            let f = ExactValue::Rational(q_val.clone()).to_f64();
            (f, fmt_signed_eval_rbig(&q_val), fmt_signed_eval_plain(&q_val))
        } else {
            let f = num_poly.eval_f64(sx) / den_poly.eval_f64(sx);
            let s = if f >= 0.0 { "+1" } else { "-1" };
            (f, s.to_string(), s.to_string())
        };

        let sign_str = if eval_f > 0.0 { "+" } else { "-" };
        let shaded = op.holds_for_f64(eval_f);
        let region_name = if region_count == 1 {
            "seluruh garis bilangan".to_string()
        } else if idx == 0 {
            format!("selang kiri (${var} < {}$)", nl_points[0].latex)
        } else if idx == region_count - 1 {
            format!("selang kanan (${var} > {}$)", nl_points[nl_points.len() - 1].latex)
        } else {
            format!(
                "selang antara ${}$ dan ${}$",
                nl_points[idx - 1].latex,
                nl_points[idx].latex
            )
        };

        let cmp_tex = if sign_str == "+" { "> 0" } else { "< 0" };
        let sub_eq = format!(
            r"{var} = {slbl} \implies \frac{{{}}}{{{}}} = {eval_tex} {cmp_tex}",
            num_poly.eval_subst_latex(&slbl),
            den_poly.eval_subst_latex(&slbl)
        );
        if sign_subs.len() < 8 {
            sign_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Uji {region_name} memakai ${var} = {slbl}$"),
                sub_eq.clone(),
                sub_eq,
            ));
        }

        sign_tags.push(format!(r"\text{{({var}={slbl}): }} {sign_str}"));
        regions.push(NumberLineRegion {
            sample_label: slbl,
            sample_x: Some(sx),
            sample_eval_label: eval_plain,
            sign: sign_str.into(),
            shaded,
        });
    }

    let sign_summary = sign_tags.join(r", \quad ");
    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Uji satu titik pada setiap selang untuk menentukan tanda pecahan",
            sign_summary.clone(),
            sign_summary,
        )
        .with_sub_steps(sign_subs),
    );

    let (disp, tex) = build_interval_set_notation(var, &nl_points, &regions);
    let pole_note = if den_roots.is_empty() {
        ""
    } else {
        " (titik pembuat nol penyebut tetap terbuka)"
    };
    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        format!(
            "Pilih selang yang memenuhi tanda ${} 0${pole_note}",
            op.to_latex()
        ),
        r"\text{Himpunan solusi}",
        tex.clone(),
    ));

    let visual = InequalityVisualTrace {
        variable: var.to_string(),
        kind: "rational".into(),
        flipped: false,
        orig_op_symbol: op.to_symbol().into(),
        final_op_symbol: op.to_symbol().into(),
        divisor_label: None,
        target_hint: Some(target_sign_hint(op)),
        points: nl_points,
        regions,
        solution_latex: tex.clone(),
    };

    Ok(Some(InequalitySolution {
        variable: var.to_string(),
        display: disp,
        latex: tex,
        steps,
        visual: Some(visual),
    }))
}

/// Step-by-step output wrapper for `methods.rs`.
pub fn generate_inequality_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sol = solve_inequality_str(input, env)?;
    if let Some(visual) = sol.visual {
        return Ok(MethodStepsOutput::InequalityVisual {
            method_title: "Pertidaksamaan & Garis Bilangan".into(),
            summary_latex: sol.latex,
            visual,
            steps: sol.steps,
        });
    }
    Ok(MethodStepsOutput::StepsList {
        method_title: "Penyelesaian Pertidaksamaan".into(),
        summary_latex: sol.latex,
        steps: sol.steps,
    })
}

/// Suppresses unused import warning if RBig is needed later.
#[allow(dead_code)]
fn _rbig_marker(_: RBig) {}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_linear_and_quadratic_inequalities_with_sign_flip_and_intervals() {
        let env = BTreeMap::new();

        // Linear positive coeff: 2x + 3 < 9 => x < 3
        let l1 = solve_inequality_str("2x + 3 < 9", &env).unwrap();
        assert_eq!(l1.display, "x < 3");

        // Linear negative coeff (MUST flip sign!): -3x + 6 >= 0 => x <= 2
        let l2 = solve_inequality_str("-3x + 6 >= 0", &env).unwrap();
        assert_eq!(l2.display, "x ≤ 2");
        assert!(l2.steps.iter().any(|s| s.description.contains("berbalik")));

        // Quadratic bounded interval: x^2 - 5x + 6 <= 0 => 2 <= x <= 3
        let q1 = solve_inequality_str(r"x^2 - 5x + 6 \le 0", &env).unwrap();
        assert_eq!(q1.display, "2 ≤ x ≤ 3");

        // Quadratic outer rays: x^2 - 5x + 6 > 0 => x < 2 atau x > 3
        let q2 = solve_inequality_str("x^2 - 5x + 6 > 0", &env).unwrap();
        assert_eq!(q2.display, "x < 2 atau x > 3");

        // Negative leading coeff quadratic: -x^2 + 4 > 0 => -2 < x < 2
        let q3 = solve_inequality_str("-x^2 + 4 > 0", &env).unwrap();
        assert_eq!(q3.display, "-2 < x < 2");

        // Always true: x^2 + 1 > 0
        let q4 = solve_inequality_str("x^2 + 1 > 0", &env).unwrap();
        assert!(q4.display.contains("Semua bilangan real"));

        // Verify visual trace for linear negative-division flip: -3x + 6 >= 0
        let v_lin = l2.visual.as_ref().expect("linear visual trace");
        assert_eq!(v_lin.kind, "linear");
        assert!(v_lin.flipped);
        assert_eq!(v_lin.orig_op_symbol, "≥");
        assert_eq!(v_lin.final_op_symbol, "≤");
        assert_eq!(v_lin.points.len(), 1);
        assert!(v_lin.points[0].closed);
        assert!(v_lin.regions[0].shaded && !v_lin.regions[1].shaded);

        // Linear positive coeff: 2x + 3 < 9 -> hollow dot at 3, left shaded, NOT flipped
        let v_lin_pos = l1.visual.as_ref().expect("linear visual trace");
        assert!(!v_lin_pos.flipped);
        assert!(!v_lin_pos.points[0].closed);
        assert!(v_lin_pos.regions[0].shaded && !v_lin_pos.regions[1].shaded);

        // Quadratic 2-root bounded: x^2 - 5x + 6 <= 0 -> + - +, middle shaded, closed dots
        let v_q1 = q1.visual.as_ref().expect("quadratic visual trace");
        assert_eq!(v_q1.points.len(), 2);
        assert!(v_q1.points[0].closed && v_q1.points[1].closed);
        assert_eq!(v_q1.regions.len(), 3);
        assert_eq!(v_q1.regions[0].sign, "+");
        assert_eq!(v_q1.regions[1].sign, "-");
        assert_eq!(v_q1.regions[2].sign, "+");
        assert!(!v_q1.regions[0].shaded && v_q1.regions[1].shaded && !v_q1.regions[2].shaded);
        assert_eq!(v_q1.regions[0].sample_label, "0");
        assert_eq!(v_q1.regions[1].sample_label, "2.5");

        // Quadratic 2-root outer rays: x^2 - 5x + 6 > 0 -> hollow dots, outer shaded
        let v_q2 = q2.visual.as_ref().expect("quadratic outer visual");
        assert!(!v_q2.points[0].closed && !v_q2.points[1].closed);
        assert!(v_q2.regions[0].shaded && !v_q2.regions[1].shaded && v_q2.regions[2].shaded);

        // Negative leading coeff: -x^2 + 4 > 0 -> - + -, middle sample = "0", middle shaded
        let v_q3 = q3.visual.as_ref().expect("neg-a quadratic visual");
        assert_eq!(v_q3.regions[0].sign, "-");
        assert_eq!(v_q3.regions[1].sign, "+");
        assert_eq!(v_q3.regions[2].sign, "-");
        assert_eq!(v_q3.regions[1].sample_label, "0");
        assert!(!v_q3.regions[0].shaded && v_q3.regions[1].shaded && !v_q3.regions[2].shaded);

        // Double root cases: (x - 2)^2 <= 0 (single closed dot!), (x - 2)^2 > 0 (hollow dot, both sides shaded!)
        let d_le = solve_inequality_str("x^2 - 4x + 4 <= 0", &env).unwrap();
        assert_eq!(d_le.display, "x = 2");
        let v_dle = d_le.visual.as_ref().unwrap();
        assert_eq!(v_dle.points.len(), 1);
        assert!((v_dle.points[0].value - 2.0).abs() < 1e-9);
        assert!(v_dle.points[0].closed);
        assert!(!v_dle.regions[0].shaded && !v_dle.regions[1].shaded);
        assert_eq!(v_dle.regions[0].sample_eval_label, "+4");
        assert_eq!(v_dle.regions[1].sample_eval_label, "+1");

        // Large-magnitude inequality: -x + 1000 >= 0 => x <= 1000 (sample stays near 1000, not 0!)
        let big_lin = solve_inequality_str("-x + 1000 >= 0", &env).unwrap();
        assert_eq!(big_lin.display, "x ≤ 1000");
        let v_big = big_lin.visual.as_ref().unwrap();
        assert!((v_big.points[0].value - 1000.0).abs() < 1e-9);
        assert_eq!(v_big.regions[0].sample_label, "999");

        let d_gt = solve_inequality_str("x^2 - 4x + 4 > 0", &env).unwrap();
        assert_eq!(d_gt.display, "x ≠ 2");
        let v_dgt = d_gt.visual.as_ref().unwrap();
        assert!(!v_dgt.points[0].closed);
        assert!(v_dgt.regions[0].shaded && v_dgt.regions[1].shaded);

        // No real solutions: x^2 + 1 < 0 -> empty set, unshaded single region
        let q_empty = solve_inequality_str("x^2 + 1 < 0", &env).unwrap();
        assert_eq!(q_empty.latex, r"\emptyset");
        let v_empty = q_empty.visual.as_ref().unwrap();
        assert!(v_empty.points.is_empty());
        assert_eq!(v_empty.regions.len(), 1);
        assert!(!v_empty.regions[0].shaded);

        // Radical roots: x^2 - 2 <= 0 -> -√2 <= x <= √2
        let q_rad = solve_inequality_str("x^2 - 2 <= 0", &env).unwrap();
        assert!(q_rad.display.contains("√2"));
        assert_eq!(q_rad.visual.as_ref().unwrap().points.len(), 2);

        // Method wrapper returns InequalityVisual
        let out = generate_inequality_steps("x^2 - 5x + 6 <= 0", &env).unwrap();
        assert!(matches!(out, MethodStepsOutput::InequalityVisual { .. }));
    }

    #[test]
    fn wave3_quadratic_inequality_attaches_sign_test_sub_steps_and_linear_stays_empty() {
        let env = BTreeMap::new();

        // 1. Quadratic inequality with 2 roots: x^2 - 5x + 6 <= 0 -> 3 raw sign-test sub_steps
        let q = solve_inequality_str("x^2 - 5x + 6 <= 0", &env).unwrap();
        let sign_step = q
            .steps
            .iter()
            .find(|s| s.description.contains("Uji satu titik"))
            .expect("expected sign-test step for quadratic inequality");
        assert_eq!(sign_step.sub_steps.len(), 3);
        assert!(
            sign_step.sub_steps[0].left_latex.contains(r"x = 0 \implies 0^2 - 5\left(0\right) + 6 = +6 > 0"),
            "expected raw test-point substitution at x=0: {:?}",
            sign_step.sub_steps[0]
        );
        assert!(
            sign_step.sub_steps[1].left_latex.contains("x = 2.5") && sign_step.sub_steps[1].left_latex.contains("< 0"),
            "expected middle interval negative test substitution: {:?}",
            sign_step.sub_steps[1]
        );
        for st in &q.steps {
            assert!(st.sub_steps.len() <= 8);
            assert!(st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()));
            assert_eq!(st.description.matches('$').count() % 2, 0);
        }

        // 2. Simple linear inequality `2x - 4 > 6` must stay clean with ZERO sub_steps
        let lin = solve_inequality_str("2x - 4 > 6", &env).unwrap();
        assert!(
            lin.steps.iter().all(|s| s.sub_steps.is_empty()),
            "simple linear inequality must keep sub_steps empty: {:?}",
            lin.steps
        );
    }
}
