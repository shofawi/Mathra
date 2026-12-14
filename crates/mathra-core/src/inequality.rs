use std::collections::{BTreeMap, BTreeSet};

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    Expr, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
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
    pub fn holds_for_f64(self, val: f64) -> bool {
        match self {
            Self::Lt => val < -1e-12,
            Self::Le => val <= 1e-12,
            Self::Gt => val > 1e-12,
            Self::Ge => val >= -1e-12,
        }
    }
}

/// Splits a top-level inequality `LHS op RHS` (outside `{...}` braces).
#[must_use]
pub fn split_top_level_inequality(input: &str) -> Option<(String, IneqOp, String)> {
    let cleaned = sanitize_latex_decorations(input);
    let bytes = cleaned.as_bytes();
    let mut depth = 0usize;
    let mut i = 0usize;

    while i < bytes.len() {
        match bytes[i] {
            b'{' => {
                depth += 1;
                i += 1;
            }
            b'}' => {
                depth = depth.saturating_sub(1);
                i += 1;
            }
            _ if depth > 0 => {
                i += 1;
            }
            _ => {
                let tail = &cleaned[i..];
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
                    let lhs = cleaned[..i].trim().to_string();
                    let rhs = cleaned[i + len..].trim().to_string();
                    if !lhs.is_empty() && !rhs.is_empty() {
                        return Some((lhs, op, rhs));
                    }
                    return None;
                }
                i += tail.chars().next().map_or(1, char::len_utf8);
            }
        }
    }
    None
}

/// Returns `true` if `input` is a top-level inequality (`<`, `>`, `≤`, `≥`).
#[must_use]
pub fn is_inequality_str(input: &str) -> bool {
    !is_calculus_str(input) && !is_ode_str(input) && split_top_level_inequality(input).is_some()
}

/// Renders an inequality cleanly to KaTeX LaTeX.
#[must_use]
pub fn inequality_str_to_latex(input: &str) -> Option<String> {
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

/// Solves a linear or quadratic inequality (e.g. `-3x + 6 >= 0` or `x^2 - 5x + 6 <= 0`)
/// with complete exact step-by-step reasoning.
pub fn solve_inequality_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<InequalitySolution, MathError> {
    if has_unfilled_placeholder(input) {
        return Err(MathError::IncompleteExpression);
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
                description: format!("Bandingkan nilai kedua ruas ({lv} {} {rv})", op.to_symbol()),
                left_latex: format!("{} {} {}", lv.to_latex(), op.to_latex(), rv.to_latex()),
                right_latex: format!(r"\text{{{txt}}}"),
                sub_steps: Vec::new(),
            }],
            visual: None,
        });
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
            "Pertidaksamaan saat ini mendukung bentuk linear dan kuadrat satu variabel".into(),
        )),
    }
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
