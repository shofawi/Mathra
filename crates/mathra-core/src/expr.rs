use std::cell::Cell;
use std::collections::{BTreeMap, BTreeSet};

use dashu::{base::UnsignedAbs, integer::UBig, rational::RBig};
use serde::{Deserialize, Serialize};

/// Trigonometric angle unit (`Rad` default, `Deg` for degree-mode calculations).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum AngleUnit {
    #[default]
    Rad,
    Deg,
}

thread_local! {
    static ACTIVE_ANGLE_UNIT: Cell<AngleUnit> = const { Cell::new(AngleUnit::Rad) };
}

/// Returns the active thread-local trigonometric angle unit (defaults to [`AngleUnit::Rad`]).
#[must_use]
pub fn current_angle_unit() -> AngleUnit {
    ACTIVE_ANGLE_UNIT.with(Cell::get)
}

/// Runs `f` with the thread-local trigonometric angle unit temporarily set to `unit`
/// (restoring the previous unit even on unwind).
pub fn with_angle_unit<T>(unit: AngleUnit, f: impl FnOnce() -> T) -> T {
    struct Guard(AngleUnit);
    impl Drop for Guard {
        fn drop(&mut self) {
            ACTIVE_ANGLE_UNIT.with(|c| c.set(self.0));
        }
    }
    let prev = ACTIVE_ANGLE_UNIT.with(|c| {
        let old = c.get();
        c.set(unit);
        old
    });
    let _guard = Guard(prev);
    f()
}

use crate::calculus::{calculus_str_to_latex, is_calculus_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::inequality::inequality_str_to_latex;
use crate::number_theory::{
    exact_factorial, exact_ncr, exact_npr, extended_gcd_i128, mod_inverse_i128,
};
use crate::ode_num::{is_ode_str, ode_str_to_latex};
use crate::system::{is_system_str, split_system_equations};

/// Maximum AST nesting depth accepted by the parser to prevent stack overflow on pathological input.
const MAX_PARSE_DEPTH: usize = 128;

/// Maximum input byte length accepted by the expression parser.
const MAX_INPUT_BYTES: usize = 8_192;

/// Maximum number of terms evaluated in a finite `\sum` or `\prod` series (mobile anti-freeze cap).
const MAX_SERIES_TERMS: i64 = 10_000;

/// Unary operator in an expression AST.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum UnaryOp {
    Neg,
    Pos,
}

/// Binary operator in an expression AST.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum BinaryOp {
    Add,
    Sub,
    Mul,
    Div,
    Pow,
}

/// Abstract Syntax Tree for Mathra expressions.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum Expr {
    Literal(ExactValue),
    Var(String),
    Unary {
        op: UnaryOp,
        expr: Box<Expr>,
    },
    Binary {
        op: BinaryOp,
        left: Box<Expr>,
        right: Box<Expr>,
    },
    Call {
        name: String,
        args: Vec<Expr>,
    },
    Matrix(Vec<Vec<Expr>>),
    Series {
        is_product: bool,
        var: String,
        start: Box<Expr>,
        end: Box<Expr>,
        body: Box<Expr>,
    },
}

/// Targetable sub-expression inside a card for precision sub-term drag-and-drop.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SubtermInfo {
    /// Deterministic AST node path (e.g. `"L"`, `"R"`, `"LL"`, `"A0"`).
    pub path: String,
    pub plain: String,
    pub latex: String,
}

impl Expr {
    /// Formats this AST back into a clean, precedence-safe math expression string.
    #[must_use]
    pub fn to_plain_string(&self) -> String {
        self.fmt_with_prec(0, false)
    }

    fn fmt_with_prec(&self, parent_prec: u8, is_right_child: bool) -> String {
        match self {
            Self::Literal(v) => v.to_string(),
            Self::Var(name) => name.clone(),
            Self::Unary { op, expr } => {
                let sym = match op {
                    UnaryOp::Neg => "-",
                    UnaryOp::Pos => "+",
                };
                let inner = expr.fmt_with_prec(3, true);
                let s = format!("{sym}{inner}");
                if parent_prec >= 3 {
                    format!("({s})")
                } else {
                    s
                }
            }
            Self::Binary { op, left, right } => {
                let (prec, sym) = match op {
                    BinaryOp::Add => (1, " + "),
                    BinaryOp::Sub => (1, " - "),
                    BinaryOp::Mul => (2, " * "),
                    BinaryOp::Div => (2, " / "),
                    BinaryOp::Pow => (4, " ^ "),
                };
                let l_str = left.fmt_with_prec(prec, false);
                let r_str = right.fmt_with_prec(prec, true);
                let need_parens = prec < parent_prec
                    || (prec == parent_prec
                        && is_right_child
                        && matches!(op, BinaryOp::Sub | BinaryOp::Div | BinaryOp::Add))
                    || (prec == 4 && !is_right_child && parent_prec == 4);
                let combined = format!("{l_str}{sym}{r_str}");
                if need_parens {
                    format!("({combined})")
                } else {
                    combined
                }
            }
            Self::Call { name, args } => {
                if name == "log_base" && args.len() == 2 {
                    return format!(
                        "log_{{{}}}({})",
                        args[0].to_plain_string(),
                        args[1].to_plain_string()
                    );
                }
                let rendered: Vec<String> = args.iter().map(Self::to_plain_string).collect();
                format!("{name}({})", rendered.join(", "))
            }
            Self::Matrix(rows) => {
                let body = rows
                    .iter()
                    .map(|row| {
                        row.iter()
                            .map(Self::to_plain_string)
                            .collect::<Vec<_>>()
                            .join(" & ")
                    })
                    .collect::<Vec<_>>()
                    .join(r" \\ ");
                format!(r"\begin{{pmatrix}}{body}\end{{pmatrix}}")
            }
            Self::Series {
                is_product,
                var,
                start,
                end,
                body,
            } => {
                let op = if *is_product { r"\prod" } else { r"\sum" };
                let body_s = body.fmt_with_prec(2, false);
                let s = format!(
                    "{op}_{{{var}={}}}^{{{}}} {body_s}",
                    start.to_plain_string(),
                    end.to_plain_string()
                );
                if parent_prec >= 2 {
                    format!("({s})")
                } else {
                    s
                }
            }
        }
    }

    /// Formats this AST as crisp LaTeX (`\sqrt{...}`, `\frac{...}{...}`, `\begin{pmatrix}...\end{pmatrix}`).
    #[must_use]
    pub fn to_latex(&self) -> String {
        self.fmt_latex_prec_hl(0, false, "", None)
    }

    /// Formats this AST as crisp LaTeX while wrapping the sub-expression at `target_path`
    /// (`"L"`, `"R"`, `"U"`, `"A0"`, etc.) in `\boxed{...}` for animated KABATAKU highlights.
    #[must_use]
    pub fn to_latex_highlighting_path(&self, target_path: &str) -> String {
        self.fmt_latex_prec_hl(0, false, "", Some(target_path))
    }

    /// Formats this AST as interactive KaTeX LaTeX where every clickable leaf atom (number,
    /// variable, matrix cell, or series bound) is tagged with `\htmlData{path=...}{...}`.
    #[must_use]
    pub fn to_interactive_latex(&self, path: &str) -> String {
        self.fmt_interactive_latex_prec(0, false, path)
    }

    fn fmt_interactive_latex_prec(&self, parent_prec: u8, is_right_child: bool, path: &str) -> String {
        let leaf_path = if path.is_empty() { "ROOT" } else { path };
        match self {
            Self::Literal(v) => format!(r"\htmlData{{path={leaf_path}}}{{{}}}", v.to_latex()),
            Self::Var(name) => {
                let sym = match name.as_str() {
                    "pi" => r"\pi".to_string(),
                    "alpha" => r"\alpha".to_string(),
                    "beta" => r"\beta".to_string(),
                    "theta" => r"\theta".to_string(),
                    "lambda" => r"\lambda".to_string(),
                    "Delta" => r"\Delta".to_string(),
                    "phi" => r"\phi".to_string(),
                    other => other.to_string(),
                };
                format!(r"\htmlData{{path={leaf_path}}}{{{sym}}}")
            }
            Self::Unary { op, expr } => {
                let sym = match op {
                    UnaryOp::Neg => "-",
                    UnaryOp::Pos => "+",
                };
                let inner = expr.fmt_interactive_latex_prec(3, true, &format!("{path}U"));
                let s = format!("{sym}{inner}");
                if parent_prec >= 3 {
                    format!(r"\left({s}\right)")
                } else {
                    s
                }
            }
            Self::Binary { op, left, right } => match op {
                BinaryOp::Div => format!(
                    r"\frac{{{}}}{{{}}}",
                    left.to_interactive_latex(&format!("{path}L")),
                    right.to_interactive_latex(&format!("{path}R"))
                ),
                BinaryOp::Pow => {
                    let lp = format!("{path}L");
                    let rp = format!("{path}R");
                    let base = match left.as_ref() {
                        Self::Literal(_) | Self::Var(_) | Self::Call { .. } => {
                            left.to_interactive_latex(&lp)
                        }
                        _ => format!(r"\left({}\right)", left.to_interactive_latex(&lp)),
                    };
                    format!("{base}^{{{}}}", right.to_interactive_latex(&rp))
                }
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    let (prec, sym) = match op {
                        BinaryOp::Add => (1, " + "),
                        BinaryOp::Sub => (1, " - "),
                        BinaryOp::Mul => (
                            2,
                            mul_latex_separator(left, right, parent_prec, is_right_child),
                        ),
                        _ => unreachable!(),
                    };
                    let l_str = left.fmt_interactive_latex_prec(prec, false, &format!("{path}L"));
                    let r_str = right.fmt_interactive_latex_prec(prec, true, &format!("{path}R"));
                    let need_parens = prec < parent_prec
                        || (prec == parent_prec
                            && is_right_child
                            && matches!(op, BinaryOp::Sub | BinaryOp::Add));
                    let combined = format!("{l_str}{sym}{r_str}");
                    if need_parens {
                        format!(r"\left({combined}\right)")
                    } else {
                        combined
                    }
                }
            },
            Self::Call { name, args } => {
                let rendered: Vec<String> = args
                    .iter()
                    .enumerate()
                    .map(|(i, a)| a.to_interactive_latex(&format!("{path}A{i}")))
                    .collect();
                match (name.as_str(), rendered.as_slice()) {
                    ("sqrt", [a]) => format!(r"\sqrt{{{a}}}"),
                    ("cbrt", [a]) => format!(r"\sqrt[3]{{{a}}}"),
                    ("root", [n, a]) => format!(r"\sqrt[{n}]{{{a}}}"),
                    ("abs", [a]) => format!(r"\left|{a}\right|"),
                    ("det", [a]) => {
                        if matches!(args[0], Self::Matrix(_)) {
                            format!(r"\det {a}")
                        } else {
                            format!(r"\det\left({a}\right)")
                        }
                    }
                    ("transpose", [a]) => format!(r"\left({a}\right)^{{\mathsf{{T}}}}"),
                    ("inv", [a]) => format!(r"\left({a}\right)^{{-1}}"),
                    ("log_base", [base, arg]) => format!(r"\log_{{{base}}}\left({arg}\right)"),
                    ("sec", [a]) => format!(r"\sec\left({a}\right)"),
                    ("csc", [a]) => format!(r"\csc\left({a}\right)"),
                    ("cot", [a]) => format!(r"\cot\left({a}\right)"),
                    ("fact", [a]) => {
                        if matches!(args[0], Self::Literal(_) | Self::Var(_)) {
                            format!("{a}!")
                        } else {
                            format!(r"\left({a}\right)!")
                        }
                    }
                    _ => format!(r"\operatorname{{{name}}}\left({}\right)", rendered.join(", ")),
                }
            }
            Self::Matrix(rows) => {
                let body = rows
                    .iter()
                    .enumerate()
                    .map(|(r, row)| {
                        row.iter()
                            .enumerate()
                            .map(|(c, cell)| cell.to_interactive_latex(&format!("{path}M{r}_{c}")))
                            .collect::<Vec<_>>()
                            .join(" & ")
                    })
                    .collect::<Vec<_>>()
                    .join(r" \\ ");
                format!(r"\begin{{pmatrix}}{body}\end{{pmatrix}}")
            }
            Self::Series {
                is_product,
                var,
                start,
                end,
                body,
            } => {
                let op = if *is_product { r"\prod" } else { r"\sum" };
                let s_tex = start.to_interactive_latex(&format!("{path}S0"));
                let e_tex = end.to_interactive_latex(&format!("{path}S1"));
                let b_tex = body.fmt_interactive_latex_prec(2, false, &format!("{path}SB"));
                format!("{op}_{{{var}={s_tex}}}^{{{e_tex}}} {b_tex}")
            }
        }
    }

    fn fmt_latex_prec_hl(
        &self,
        parent_prec: u8,
        is_right_child: bool,
        path: &str,
        target: Option<&str>,
    ) -> String {
        let is_target = target == Some(path);
        let child_target = if is_target { None } else { target };
        let rendered = match self {
            Self::Literal(v) => v.to_latex(),
            Self::Var(name) => match name.as_str() {
                "pi" => r"\pi".to_string(),
                "alpha" => r"\alpha".to_string(),
                "beta" => r"\beta".to_string(),
                "theta" => r"\theta".to_string(),
                "lambda" => r"\lambda".to_string(),
                "Delta" => r"\Delta".to_string(),
                "phi" => r"\phi".to_string(),
                other => other.to_string(),
            },
            Self::Unary { op, expr } => {
                let sym = match op {
                    UnaryOp::Neg => "-",
                    UnaryOp::Pos => "+",
                };
                let inner = expr.fmt_latex_prec_hl(3, true, &format!("{path}U"), child_target);
                let s = format!("{sym}{inner}");
                if parent_prec >= 3 {
                    format!(r"\left({s}\right)")
                } else {
                    s
                }
            }
            Self::Binary { op, left, right } => match op {
                BinaryOp::Div => format!(
                    r"\frac{{{}}}{{{}}}",
                    left.fmt_latex_prec_hl(0, false, &format!("{path}L"), child_target),
                    right.fmt_latex_prec_hl(0, false, &format!("{path}R"), child_target)
                ),
                BinaryOp::Pow => {
                    let lp = format!("{path}L");
                    let rp = format!("{path}R");
                    let l_str = left.fmt_latex_prec_hl(0, false, &lp, child_target);
                    let base = match left.as_ref() {
                        Self::Literal(_) | Self::Var(_) | Self::Call { .. } => l_str,
                        _ => format!(r"\left({l_str}\right)"),
                    };
                    format!("{base}^{{{}}}", right.fmt_latex_prec_hl(0, false, &rp, child_target))
                }
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    let (prec, sym) = match op {
                        BinaryOp::Add => (1, " + "),
                        BinaryOp::Sub => (1, " - "),
                        BinaryOp::Mul => (
                            2,
                            mul_latex_separator(left, right, parent_prec, is_right_child),
                        ),
                        _ => unreachable!(),
                    };
                    let l_str = left.fmt_latex_prec_hl(prec, false, &format!("{path}L"), child_target);
                    let r_str = right.fmt_latex_prec_hl(prec, true, &format!("{path}R"), child_target);
                    let need_parens = prec < parent_prec
                        || (prec == parent_prec
                            && is_right_child
                            && matches!(op, BinaryOp::Sub | BinaryOp::Add));
                    let combined = format!("{l_str}{sym}{r_str}");
                    if need_parens {
                        format!(r"\left({combined}\right)")
                    } else {
                        combined
                    }
                }
            },
            Self::Call { name, args } => {
                let rendered_args: Vec<String> = args
                    .iter()
                    .enumerate()
                    .map(|(i, a)| a.fmt_latex_prec_hl(0, false, &format!("{path}A{i}"), child_target))
                    .collect();
                match (name.as_str(), rendered_args.as_slice()) {
                    ("sqrt", [a]) => format!(r"\sqrt{{{a}}}"),
                    ("cbrt", [a]) => format!(r"\sqrt[3]{{{a}}}"),
                    ("root", [n, a]) => format!(r"\sqrt[{n}]{{{a}}}"),
                    ("abs", [a]) => format!(r"\left|{a}\right|"),
                    ("det", [a]) => {
                        if matches!(args[0], Self::Matrix(_)) {
                            format!(r"\det {a}")
                        } else {
                            format!(r"\det\left({a}\right)")
                        }
                    }
                    ("transpose", [a]) => format!(r"\left({a}\right)^{{\mathsf{{T}}}}"),
                    ("inv", [a]) => format!(r"\left({a}\right)^{{-1}}"),
                    ("log_base", [base, arg]) => format!(r"\log_{{{base}}}\left({arg}\right)"),
                    ("sec", [a]) => format!(r"\sec\left({a}\right)"),
                    ("csc", [a]) => format!(r"\csc\left({a}\right)"),
                    ("cot", [a]) => format!(r"\cot\left({a}\right)"),
                    ("fact", [a]) => {
                        if matches!(args[0], Self::Literal(_) | Self::Var(_)) {
                            format!("{a}!")
                        } else {
                            format!(r"\left({a}\right)!")
                        }
                    }
                    _ => format!(r"\operatorname{{{name}}}\left({}\right)", rendered_args.join(", ")),
                }
            }
            Self::Matrix(rows) => {
                let body = rows
                    .iter()
                    .map(|row| {
                        row.iter()
                            .map(Self::to_latex)
                            .collect::<Vec<_>>()
                            .join(" & ")
                    })
                    .collect::<Vec<_>>()
                    .join(r" \\ ");
                format!(r"\begin{{pmatrix}}{body}\end{{pmatrix}}")
            }
            Self::Series {
                is_product,
                var,
                start,
                end,
                body,
            } => {
                let op = if *is_product { r"\prod" } else { r"\sum" };
                let body_s = body.fmt_latex_prec_hl(2, false, &format!("{path}SB"), child_target);
                format!(
                    "{op}_{{{var}={}}}^{{{}}} {body_s}",
                    start.to_latex(),
                    end.to_latex()
                )
            }
        };
        if is_target {
            format!(r"\boxed{{{rendered}}}")
        } else {
            rendered
        }
    }

    /// Collects all variable names referenced by this expression (for Reactive DAG tracking).
    #[must_use]
    pub fn referenced_vars(&self) -> BTreeSet<String> {
        let mut vars = BTreeSet::new();
        self.collect_vars(&mut vars);
        vars
    }

    fn collect_vars(&self, out: &mut BTreeSet<String>) {
        match self {
            Self::Literal(_) => {}
            Self::Var(name) => {
                out.insert(name.clone());
            }
            Self::Unary { expr, .. } => expr.collect_vars(out),
            Self::Binary { left, right, .. } => {
                left.collect_vars(out);
                right.collect_vars(out);
            }
            Self::Call { args, .. } => {
                for arg in args {
                    arg.collect_vars(out);
                }
            }
            Self::Matrix(rows) => {
                for row in rows {
                    for cell in row {
                        cell.collect_vars(out);
                    }
                }
            }
            Self::Series {
                var,
                start,
                end,
                body,
                ..
            } => {
                start.collect_vars(out);
                end.collect_vars(out);
                let mut inner_vars = BTreeSet::new();
                body.collect_vars(&mut inner_vars);
                inner_vars.remove(var);
                out.extend(inner_vars);
            }
        }
    }

    /// Evaluates this expression against a map of exact variable bindings.
    pub fn eval(&self, env: &BTreeMap<String, ExactValue>) -> Result<ExactValue, MathError> {
        match self {
            Self::Literal(v) => Ok(v.clone()),
            Self::Var(name) => {
                if let Some(v) = env.get(name) {
                    return Ok(v.clone());
                }
                match name.as_str() {
                    "pi" => ExactValue::from_inexact_decimal_str(
                        "3.141592653589793238462643383279503",
                    ),
                    "e" => ExactValue::from_inexact_decimal_str(
                        "2.718281828459045235360287471352662",
                    ),
                    _ => Err(MathError::UndefinedVariable(name.clone())),
                }
            }
            Self::Unary { op, expr } => {
                let val = expr.eval(env)?;
                match op {
                    UnaryOp::Pos => Ok(val),
                    UnaryOp::Neg => Ok(val.checked_neg()),
                }
            }
            Self::Binary { op, left, right } => {
                // Exact logarithm identity fast-path: `log(200) - log(2) -> log(100) = 2`,
                // `log(4) + log(25) -> log(100) = 2`, `ln(5) - ln(5) -> ln(1) = 0`.
                if matches!(op, BinaryOp::Add | BinaryOp::Sub)
                    && let Self::Call {
                        name: n1,
                        args: a1,
                    } = left.as_ref()
                    && let Self::Call {
                        name: n2,
                        args: a2,
                    } = right.as_ref()
                    && n1 == n2
                    && matches!(n1.as_str(), "log" | "ln")
                    && a1.len() == 1
                    && a2.len() == 1
                    && let (Ok(v1), Ok(v2)) = (a1[0].eval(env), a2[0].eval(env))
                    && v1.is_exact()
                    && v2.is_exact()
                    && !v1.is_zero()
                    && !v1.is_negative()
                    && !v2.is_zero()
                    && !v2.is_negative()
                {
                    let combined = if matches!(op, BinaryOp::Add) {
                        v1.checked_mul(&v2)
                    } else {
                        v1.checked_div(&v2)
                    };
                    if let Ok(arg_val) = combined
                        && let Ok(log_res) = eval_function(n1, &[Self::Literal(arg_val)], env)
                        && log_res.is_exact()
                    {
                        return Ok(log_res);
                    }
                }
                let lhs = left.eval(env)?;
                let rhs = right.eval(env)?;
                match op {
                    BinaryOp::Add => lhs.checked_add(&rhs),
                    BinaryOp::Sub => lhs.checked_sub(&rhs),
                    BinaryOp::Mul => lhs.checked_mul(&rhs),
                    BinaryOp::Div => lhs.checked_div(&rhs),
                    BinaryOp::Pow => lhs.checked_pow(&rhs),
                }
            }
            Self::Call { name, args } => eval_function(name, args, env),
            Self::Matrix(rows) => {
                let mut eval_rows = Vec::with_capacity(rows.len());
                for row in rows {
                    let mut eval_row = Vec::with_capacity(row.len());
                    for cell in row {
                        eval_row.push(cell.eval(env)?);
                    }
                    eval_rows.push(eval_row);
                }
                ExactValue::from_matrix(eval_rows)
            }
            Self::Series {
                is_product,
                var,
                start,
                end,
                body,
            } => {
                let s_val = start.eval(env)?;
                let e_val = end.eval(env)?;
                let (s_int, e_int) = match (&s_val, &e_val) {
                    (ExactValue::Rational(sr), ExactValue::Rational(er)) => {
                        let si = i64::try_from(sr.clone()).map_err(|_| {
                            MathError::InvalidStepInput(
                                "Batas bawah deret harus bilangan bulat".to_string(),
                            )
                        })?;
                        let ei = i64::try_from(er.clone()).map_err(|_| {
                            MathError::InvalidStepInput(
                                "Batas atas deret harus bilangan bulat".to_string(),
                            )
                        })?;
                        (si, ei)
                    }
                    _ => {
                        return Err(MathError::InvalidStepInput(
                            "Batas deret harus bilangan bulat".to_string(),
                        ));
                    }
                };
                if e_int < s_int {
                    return Ok(if *is_product {
                        ExactValue::one()
                    } else {
                        ExactValue::zero()
                    });
                }
                let count = e_int.saturating_sub(s_int).saturating_add(1);
                if count > MAX_SERIES_TERMS {
                    return Err(MathError::ResourceLimitExceeded(format!(
                        "Jumlah suku deret melebihi batas ({MAX_SERIES_TERMS})"
                    )));
                }
                let mut acc = if *is_product {
                    ExactValue::one()
                } else {
                    ExactValue::zero()
                };
                let mut local_env = env.clone();
                for k in s_int..=e_int {
                    local_env.insert(var.clone(), ExactValue::from_int(k));
                    let term = body.eval(&local_env)?;
                    acc = if *is_product {
                        acc.checked_mul(&term)?
                    } else {
                        acc.checked_add(&term)?
                    };
                }
                Ok(acc)
            }
        }
    }

    /// Fast floating-point evaluation for 60fps curve sampling and root finding.
    ///
    /// Returns `f64::NAN` on domain errors (e.g. `sqrt(-1)`, `ln(-2)`), and `±INFINITY`
    /// or `NAN` at division by zero so callers can detect discontinuities.
    #[must_use]
    pub fn eval_f64(&self, x_var: &str, x_val: f64, env: &BTreeMap<String, f64>) -> f64 {
        match self {
            Self::Literal(v) => v.to_f64(),
            Self::Var(name) => {
                if name == x_var {
                    x_val
                } else if let Some(&v) = env.get(name) {
                    v
                } else {
                    match name.as_str() {
                        "pi" => std::f64::consts::PI,
                        "e" => std::f64::consts::E,
                        _ => f64::NAN,
                    }
                }
            }
            Self::Unary { op, expr } => {
                let v = expr.eval_f64(x_var, x_val, env);
                match op {
                    UnaryOp::Pos => v,
                    UnaryOp::Neg => -v,
                }
            }
            Self::Binary { op, left, right } => {
                let l = left.eval_f64(x_var, x_val, env);
                let r = right.eval_f64(x_var, x_val, env);
                match op {
                    BinaryOp::Add => l + r,
                    BinaryOp::Sub => l - r,
                    BinaryOp::Mul => l * r,
                    BinaryOp::Div => {
                        if r == 0.0 {
                            f64::NAN
                        } else {
                            l / r
                        }
                    }
                    BinaryOp::Pow => l.powf(r),
                }
            }
            Self::Call { name, args } => {
                if name == "log_base" && args.len() == 2 {
                    let base = args[0].eval_f64(x_var, x_val, env);
                    let arg = args[1].eval_f64(x_var, x_val, env);
                    if !base.is_finite()
                        || !arg.is_finite()
                        || base <= 0.0
                        || (base - 1.0).abs() < 1e-15
                        || arg <= 0.0
                    {
                        return f64::NAN;
                    }
                    return arg.ln() / base.ln();
                }
                if name == "root" && args.len() == 2 {
                    let n = args[0].eval_f64(x_var, x_val, env);
                    let a = args[1].eval_f64(x_var, x_val, env);
                    if !n.is_finite() || n == 0.0 || !a.is_finite() {
                        return f64::NAN;
                    }
                    if (n - 3.0).abs() < 1e-12 {
                        return a.cbrt();
                    }
                    if a < 0.0 {
                        let ni = n.round();
                        if (n - ni).abs() < 1e-12 && (ni as i64) % 2 != 0 {
                            return -(-a).powf(1.0 / n);
                        }
                        return f64::NAN;
                    }
                    return a.powf(1.0 / n);
                }
                if args.len() != 1 {
                    return f64::NAN;
                }
                let a = args[0].eval_f64(x_var, x_val, env);
                let is_deg = current_angle_unit() == AngleUnit::Deg;
                match name.as_str() {
                    "sqrt" => a.sqrt(),
                    "cbrt" => a.cbrt(),
                    "abs" => a.abs(),
                    "sin" => (if is_deg { a.to_radians() } else { a }).sin(),
                    "cos" => (if is_deg { a.to_radians() } else { a }).cos(),
                    "tan" => (if is_deg { a.to_radians() } else { a }).tan(),
                    "sec" => {
                        let c = (if is_deg { a.to_radians() } else { a }).cos();
                        if c.abs() < 1e-12 { f64::NAN } else { 1.0 / c }
                    }
                    "csc" => {
                        let s = (if is_deg { a.to_radians() } else { a }).sin();
                        if s.abs() < 1e-12 { f64::NAN } else { 1.0 / s }
                    }
                    "cot" => {
                        let rad = if is_deg { a.to_radians() } else { a };
                        let s = rad.sin();
                        if s.abs() < 1e-12 {
                            f64::NAN
                        } else {
                            rad.cos() / s
                        }
                    }
                    "asin" => {
                        let r = a.asin();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    "acos" => {
                        let r = a.acos();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    "atan" => {
                        let r = a.atan();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    "ln" => a.ln(),
                    "log" | "log10" => a.log10(),
                    "exp" => a.exp(),
                    "floor" => a.floor(),
                    "ceil" => a.ceil(),
                    _ => f64::NAN,
                }
            }
            Self::Matrix(_) => f64::NAN,
            Self::Series {
                is_product,
                var,
                start,
                end,
                body,
            } => {
                let s = start.eval_f64(x_var, x_val, env).round() as i64;
                let e = end.eval_f64(x_var, x_val, env).round() as i64;
                if e < s {
                    return if *is_product { 1.0 } else { 0.0 };
                }
                if e.saturating_sub(s) > MAX_SERIES_TERMS {
                    return f64::NAN;
                }
                let mut acc = if *is_product { 1.0 } else { 0.0 };
                let mut local_env = env.clone();
                for k in s..=e {
                    local_env.insert(var.clone(), k as f64);
                    let t = body.eval_f64(x_var, x_val, &local_env);
                    if !t.is_finite() {
                        return f64::NAN;
                    }
                    acc = if *is_product { acc * t } else { acc + t };
                }
                acc
            }
        }
    }
}

fn eval_function(
    name: &str,
    args: &[Expr],
    env: &BTreeMap<String, ExactValue>,
) -> Result<ExactValue, MathError> {
    match name {
        "sqrt" => {
            ensure_arity(name, 1, args.len())?;
            args[0].eval(env)?.checked_sqrt()
        }
        "cbrt" => {
            ensure_arity(name, 1, args.len())?;
            let exp = ExactValue::from_ratio(1, 3)?;
            args[0].eval(env)?.checked_pow(&exp)
        }
        "root" => {
            ensure_arity(name, 2, args.len())?;
            let deg = exact_to_u64(&args[0].eval(env)?, name)?;
            if deg < 2 || deg > 64 {
                return Err(MathError::InvalidStepInput(format!(
                    "derajat akar harus antara 2 sampai 64 (diterima {deg})"
                )));
            }
            let exp = ExactValue::from_ratio(1, deg as i64)?;
            args[1].eval(env)?.checked_pow(&exp)
        }
        "abs" => {
            ensure_arity(name, 1, args.len())?;
            Ok(args[0].eval(env)?.abs())
        }
        "det" => {
            ensure_arity(name, 1, args.len())?;
            args[0].eval(env)?.matrix_det()
        }
        "transpose" => {
            ensure_arity(name, 1, args.len())?;
            args[0].eval(env)?.matrix_transpose()
        }
        "inv" => {
            ensure_arity(name, 1, args.len())?;
            args[0].eval(env)?.matrix_inverse()
        }
        "floor" | "ceil" => {
            ensure_arity(name, 1, args.len())?;
            let x = args[0].eval(env)?.to_f64();
            let v = if name == "floor" { x.floor() } else { x.ceil() };
            if !v.is_finite() {
                return Err(MathError::InvalidNumber(format!("{name}({x})")));
            }
            Ok(ExactValue::from_int(v as i64))
        }
        "fact" => {
            ensure_arity(name, 1, args.len())?;
            let n = exact_to_u64(&args[0].eval(env)?, name)?;
            exact_factorial(n)
        }
        "npr" => {
            ensure_arity(name, 2, args.len())?;
            let n = exact_to_u64(&args[0].eval(env)?, name)?;
            let r = exact_to_u64(&args[1].eval(env)?, name)?;
            exact_npr(n, r)
        }
        "ncr" => {
            ensure_arity(name, 2, args.len())?;
            let n = exact_to_u64(&args[0].eval(env)?, name)?;
            let r = exact_to_u64(&args[1].eval(env)?, name)?;
            exact_ncr(n, r)
        }
        "gcd" | "egcd" => {
            ensure_arity(name, 2, args.len())?;
            let a = exact_to_i128(&args[0].eval(env)?, name)?;
            let b = exact_to_i128(&args[1].eval(env)?, name)?;
            let (g, _, _) = extended_gcd_i128(a, b);
            Ok(ExactValue::from_int(g))
        }
        "lcm" => {
            ensure_arity(name, 2, args.len())?;
            let a = exact_to_i128(&args[0].eval(env)?, name)?;
            let b = exact_to_i128(&args[1].eval(env)?, name)?;
            if a == 0 || b == 0 {
                return Ok(ExactValue::zero());
            }
            let (g, _, _) = extended_gcd_i128(a, b);
            let lcm = (a / g)
                .checked_mul(b)
                .map(i128::abs)
                .ok_or_else(|| MathError::InvalidNumber("KPK melebihi batas i128".into()))?;
            Ok(ExactValue::from_int(lcm))
        }
        "modinv" => {
            ensure_arity(name, 2, args.len())?;
            let a = exact_to_i128(&args[0].eval(env)?, name)?;
            let m = exact_to_i128(&args[1].eval(env)?, name)?;
            let inv = mod_inverse_i128(a, m)?;
            Ok(ExactValue::from_int(inv))
        }
        "log_base" => {
            ensure_arity(name, 2, args.len())?;
            let base_val = args[0].eval(env)?;
            let arg_val = args[1].eval(env)?;
            let base_f = base_val.to_f64();
            let arg_f = arg_val.to_f64();
            if base_val.is_zero()
                || base_val.is_negative()
                || base_val == ExactValue::one()
                || !base_f.is_finite()
                || base_f <= 0.0
                || (base_f - 1.0).abs() < 1e-15
            {
                return Err(MathError::InvalidStepInput(
                    "Basis logaritma harus positif dan tidak sama dengan 1".to_string(),
                ));
            }
            if arg_val.is_zero() || arg_val.is_negative() || !arg_f.is_finite() || arg_f <= 0.0 {
                return Err(MathError::InvalidStepInput(
                    "Numerus logaritma harus bernilai positif (> 0)".to_string(),
                ));
            }
            if arg_val == ExactValue::one() {
                return Ok(ExactValue::zero());
            }
            if arg_val == base_val {
                return Ok(ExactValue::one());
            }
            if let Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } = &args[1]
                && let Ok(pow_base) = left.eval(env)
                && pow_base == base_val
                && let Ok(exp_val) = right.eval(env)
                && exp_val.is_exact()
            {
                return Ok(exp_val);
            }
            if let Some(exact_log) = try_eval_exact_log_base(&base_val, &arg_val) {
                return Ok(exact_log);
            }
            ExactValue::from_f64_decimal(arg_f.ln() / base_f.ln())
        }
        "sin" | "cos" | "tan" | "sec" | "csc" | "cot" | "asin" | "acos" | "atan" | "ln"
        | "log" | "log10" | "exp" => {
            ensure_arity(name, 1, args.len())?;
            if let Some(exact_val) = try_eval_exact_special_call(name, &args[0], env)? {
                return Ok(exact_val);
            }
            let arg = args[0].eval(env)?;
            // Exact identities at 0 and 1.
            if arg.is_zero() {
                match name {
                    "sin" | "tan" | "asin" | "atan" => return Ok(ExactValue::zero()),
                    "cos" | "sec" | "exp" => return Ok(ExactValue::one()),
                    "csc" | "cot" => return Err(MathError::DivisionByZero),
                    _ => {}
                }
            }
            if arg == ExactValue::one() && matches!(name, "ln" | "log" | "log10") {
                return Ok(ExactValue::zero());
            }
            let x = arg.to_f64();
            let is_deg = current_angle_unit() == AngleUnit::Deg;
            let res = match name {
                "sin" => (if is_deg { x.to_radians() } else { x }).sin(),
                "cos" => (if is_deg { x.to_radians() } else { x }).cos(),
                "tan" => (if is_deg { x.to_radians() } else { x }).tan(),
                "sec" => {
                    let c = (if is_deg { x.to_radians() } else { x }).cos();
                    if c.abs() < 1e-12 {
                        return Err(MathError::DivisionByZero);
                    }
                    1.0 / c
                }
                "csc" => {
                    let s = (if is_deg { x.to_radians() } else { x }).sin();
                    if s.abs() < 1e-12 {
                        return Err(MathError::DivisionByZero);
                    }
                    1.0 / s
                }
                "cot" => {
                    let rad = if is_deg { x.to_radians() } else { x };
                    let s = rad.sin();
                    if s.abs() < 1e-12 {
                        return Err(MathError::DivisionByZero);
                    }
                    rad.cos() / s
                }
                "asin" => {
                    let r = x.asin();
                    if is_deg { r.to_degrees() } else { r }
                }
                "acos" => {
                    let r = x.acos();
                    if is_deg { r.to_degrees() } else { r }
                }
                "atan" => {
                    let r = x.atan();
                    if is_deg { r.to_degrees() } else { r }
                }
                "ln" => x.ln(),
                "log" | "log10" => x.log10(),
                "exp" => x.exp(),
                _ => f64::NAN,
            };
            ExactValue::from_f64_decimal(res)
        }
        _ => Err(MathError::UnknownFunction(name.to_string())),
    }
}

fn exact_to_i128(val: &ExactValue, fn_name: &str) -> Result<i128, MathError> {
    if let ExactValue::Rational(r) = val
        && r.denominator().is_one()
        && let Ok(n) = i128::try_from(r.numerator().clone())
    {
        return Ok(n);
    }
    Err(MathError::InvalidStepInput(format!(
        "{fn_name} memerlukan bilangan bulat"
    )))
}

fn exact_to_u64(val: &ExactValue, fn_name: &str) -> Result<u64, MathError> {
    let n = exact_to_i128(val, fn_name)?;
    u64::try_from(n).map_err(|_| {
        MathError::InvalidStepInput(format!("{fn_name} memerlukan bilangan bulat tak negatif"))
    })
}

fn ensure_arity(name: &str, expected: usize, got: usize) -> Result<(), MathError> {
    if expected == got {
        Ok(())
    } else {
        Err(MathError::InvalidArity {
            name: name.to_string(),
            expected,
            got,
        })
    }
}

/// Extracts `r` if `expr` is an exact rational multiple `r * pi` (or `0`).
fn extract_pi_multiple(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<dashu::rational::RBig> {
    use dashu::rational::RBig;
    match expr {
        Expr::Var(name) if name == "pi" && !env.contains_key("pi") => Some(RBig::ONE),
        Expr::Literal(ExactValue::Rational(r)) if r.is_zero() => Some(RBig::ZERO),
        Expr::Unary { op, expr: inner } => {
            let m = extract_pi_multiple(inner, env)?;
            Some(match op {
                UnaryOp::Pos => m,
                UnaryOp::Neg => -m,
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => {
                Some(extract_pi_multiple(left, env)? + extract_pi_multiple(right, env)?)
            }
            BinaryOp::Sub => {
                Some(extract_pi_multiple(left, env)? - extract_pi_multiple(right, env)?)
            }
            BinaryOp::Mul => {
                if let Some(m) = extract_pi_multiple(left, env)
                    && let Ok(ExactValue::Rational(q)) = right.eval(env)
                {
                    return Some(m * q);
                }
                if let Some(m) = extract_pi_multiple(right, env)
                    && let Ok(ExactValue::Rational(q)) = left.eval(env)
                {
                    return Some(m * q);
                }
                None
            }
            BinaryOp::Div => {
                let m = extract_pi_multiple(left, env)?;
                if let Ok(ExactValue::Rational(q)) = right.eval(env)
                    && !q.is_zero()
                {
                    return Some(m / q);
                }
                None
            }
            BinaryOp::Pow => None,
        },
        _ => None,
    }
}

/// Evaluates exact special-angle trig (`sin/cos/tan` at multiples of `π/6` and `π/4`) and
/// exact logarithmic identities (`ln(e^k) = k`, `log(10^k) = k`) before falling back to `f64`.
pub(crate) fn try_eval_exact_special_call(
    name: &str,
    arg_expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Option<ExactValue>, MathError> {
    use dashu::rational::RBig;

    match name {
        "sin" | "cos" | "tan" | "sec" | "csc" | "cot" => {
            let pi_mult = match current_angle_unit() {
                AngleUnit::Rad => extract_pi_multiple(arg_expr, env),
                AngleUnit::Deg => match arg_expr.eval(env) {
                    Ok(ExactValue::Rational(deg)) => Some(deg / RBig::from(180)),
                    _ => None,
                },
            };
            let Some(pi_mult) = pi_mult else {
                return Ok(None);
            };
            // Check if angle = (k / 12) * pi for integer k (covers all multiples of pi/6 and pi/4).
            let scaled = &pi_mult * RBig::from(12);
            let Ok(k_raw) = i64::try_from(scaled) else {
                return Ok(None);
            };
            let k = k_raw.rem_euclid(24);
            // Exact sin(k * pi / 12) for special k in {0,2,3,4,6,8,9,10,12,14,15,16,18,20,21,22}.
            let exact_sin = |idx: i64| -> Result<Option<ExactValue>, MathError> {
                let q = idx.rem_euclid(24);
                let (sign, ref_k) = if q <= 6 {
                    (1, q)
                } else if q <= 12 {
                    (1, 12 - q)
                } else if q <= 18 {
                    (-1, q - 12)
                } else {
                    (-1, 24 - q)
                };
                let mag = match ref_k {
                    0 => ExactValue::zero(),
                    2 => ExactValue::from_ratio(1, 2)?,
                    3 => ExactValue::from_int(2)
                        .checked_sqrt()?
                        .checked_div(&ExactValue::from_int(2))?,
                    4 => ExactValue::from_int(3)
                        .checked_sqrt()?
                        .checked_div(&ExactValue::from_int(2))?,
                    6 => ExactValue::one(),
                    _ => return Ok(None),
                };
                Ok(Some(if sign < 0 { mag.checked_neg() } else { mag }))
            };

            match name {
                "sin" => exact_sin(k),
                "cos" => exact_sin(k + 6),
                "tan" => {
                    let (Some(s), Some(c)) = (exact_sin(k)?, exact_sin(k + 6)?) else {
                        return Ok(None);
                    };
                    if c.is_zero() {
                        return Err(MathError::DivisionByZero);
                    }
                    Ok(Some(s.checked_div(&c)?))
                }
                "sec" => {
                    let Some(c) = exact_sin(k + 6)? else {
                        return Ok(None);
                    };
                    if c.is_zero() {
                        return Err(MathError::DivisionByZero);
                    }
                    Ok(Some(ExactValue::one().checked_div(&c)?))
                }
                "csc" => {
                    let Some(s) = exact_sin(k)? else {
                        return Ok(None);
                    };
                    if s.is_zero() {
                        return Err(MathError::DivisionByZero);
                    }
                    Ok(Some(ExactValue::one().checked_div(&s)?))
                }
                "cot" => {
                    let (Some(s), Some(c)) = (exact_sin(k)?, exact_sin(k + 6)?) else {
                        return Ok(None);
                    };
                    if s.is_zero() {
                        return Err(MathError::DivisionByZero);
                    }
                    Ok(Some(c.checked_div(&s)?))
                }
                _ => Ok(None),
            }
        }
        "asin" | "acos" | "atan" if current_angle_unit() == AngleUnit::Deg => {
            let Ok(v) = arg_expr.eval(env) else {
                return Ok(None);
            };
            let zero = ExactValue::zero();
            let one = ExactValue::one();
            let neg_one = ExactValue::from_int(-1);
            let half = ExactValue::from_ratio(1, 2)?;
            let neg_half = neg_one.checked_mul(&half)?;
            let two = ExactValue::from_int(2);
            let three = ExactValue::from_int(3);
            let sqrt2_2 = ExactValue::from_int(2).checked_sqrt()?.checked_div(&two)?;
            let neg_sqrt2_2 = neg_one.checked_mul(&sqrt2_2)?;
            let sqrt3 = three.checked_sqrt()?;
            let neg_sqrt3 = neg_one.checked_mul(&sqrt3)?;
            let sqrt3_2 = sqrt3.checked_div(&two)?;
            let neg_sqrt3_2 = neg_one.checked_mul(&sqrt3_2)?;
            let sqrt3_3 = sqrt3.checked_div(&three)?;
            let neg_sqrt3_3 = neg_one.checked_mul(&sqrt3_3)?;

            let deg = match name {
                "asin" => {
                    if v == zero {
                        Some(0)
                    } else if v == half {
                        Some(30)
                    } else if v == neg_half {
                        Some(-30)
                    } else if v == sqrt2_2 {
                        Some(45)
                    } else if v == neg_sqrt2_2 {
                        Some(-45)
                    } else if v == sqrt3_2 {
                        Some(60)
                    } else if v == neg_sqrt3_2 {
                        Some(-60)
                    } else if v == one {
                        Some(90)
                    } else if v == neg_one {
                        Some(-90)
                    } else {
                        None
                    }
                }
                "acos" => {
                    if v == one {
                        Some(0)
                    } else if v == sqrt3_2 {
                        Some(30)
                    } else if v == sqrt2_2 {
                        Some(45)
                    } else if v == half {
                        Some(60)
                    } else if v == zero {
                        Some(90)
                    } else if v == neg_half {
                        Some(120)
                    } else if v == neg_sqrt2_2 {
                        Some(135)
                    } else if v == neg_sqrt3_2 {
                        Some(150)
                    } else if v == neg_one {
                        Some(180)
                    } else {
                        None
                    }
                }
                "atan" => {
                    if v == zero {
                        Some(0)
                    } else if v == sqrt3_3 {
                        Some(30)
                    } else if v == neg_sqrt3_3 {
                        Some(-30)
                    } else if v == one {
                        Some(45)
                    } else if v == neg_one {
                        Some(-45)
                    } else if v == sqrt3 {
                        Some(60)
                    } else if v == neg_sqrt3 {
                        Some(-60)
                    } else {
                        None
                    }
                }
                _ => None,
            };
            Ok(deg.map(ExactValue::from_int))
        }
        "ln" => {
            if matches!(arg_expr, Expr::Var(v) if v == "e" && !env.contains_key("e")) {
                return Ok(Some(ExactValue::one()));
            }
            if let Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } = arg_expr
                && matches!(left.as_ref(), Expr::Var(v) if v == "e" && !env.contains_key("e"))
                && let Ok(exp_val) = right.eval(env)
                && exp_val.is_exact()
            {
                return Ok(Some(exp_val));
            }
            Ok(None)
        }
        "log" | "log10" => {
            if let Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } = arg_expr
                && matches!(left.eval(env), Ok(v) if v == ExactValue::from_int(10))
                && let Ok(exp_val) = right.eval(env)
                && exp_val.is_exact()
            {
                return Ok(Some(exp_val));
            }
            if let Ok(ExactValue::Rational(r)) = arg_expr.eval(env)
                && r > RBig::ZERO
            {
                // Exact integer power of 10: 1, 10, 100, 1000, ... or 1/10, 1/100, ...
                if let Ok(n) = i64::try_from(r.clone())
                    && let Some(k) = exact_power_of_10(n)
                {
                    return Ok(Some(ExactValue::from_int(k)));
                }
                if let Ok(inv_n) = i64::try_from(RBig::ONE / r)
                    && let Some(k) = exact_power_of_10(inv_n)
                {
                    return Ok(Some(ExactValue::from_int(-k)));
                }
            }
            Ok(None)
        }
        _ => Ok(None),
    }
}

fn exact_power_of_10(mut n: i64) -> Option<i64> {
    if n <= 0 {
        return None;
    }
    let mut k = 0i64;
    while n > 1 {
        if n % 10 != 0 {
            return None;
        }
        n /= 10;
        k += 1;
    }
    Some(k)
}

/// Decomposes an integer `n >= 2` into `(r, k)` with maximal `k >= 1` such that `r^k == n`.
pub(crate) fn integer_base_and_exp(n: u128) -> (u128, u32) {
    debug_assert!(n >= 2);
    let max_k = 127 - n.leading_zeros();
    for k in (2..=max_k).rev() {
        // Binary search `r` in `[2, hi]` such that `r^k == n`.
        let mut lo = 2u128;
        let bits = (128 - n.leading_zeros()).div_ceil(k);
        let mut hi = if bits >= 128 {
            u128::MAX
        } else {
            (1u128 << bits).saturating_add(1)
        };
        while lo <= hi {
            let mid = lo + (hi - lo) / 2;
            match mid.checked_pow(k) {
                Some(p) if p == n => return (mid, k),
                Some(p) if p < n => lo = mid + 1,
                _ => {
                    if mid == 0 {
                        break;
                    }
                    hi = mid - 1;
                }
            }
        }
    }
    (n, 1)
}

/// Evaluates `log_a(b)` as an exact rational `p/q` whenever `a > 0, a != 1, b > 0`
/// are exact rationals satisfying `a^(p/q) = b`.
pub(crate) fn try_eval_exact_log_base(base: &ExactValue, arg: &ExactValue) -> Option<ExactValue> {
    let (ExactValue::Rational(a_raw), ExactValue::Rational(b_raw)) = (base, arg) else {
        return None;
    };
    if *a_raw <= RBig::ZERO || *a_raw == RBig::ONE || *b_raw <= RBig::ZERO {
        return None;
    }
    if *b_raw == RBig::ONE {
        return Some(ExactValue::zero());
    }
    let mut sign = 1i64;
    let a = if *a_raw < RBig::ONE {
        sign = -sign;
        RBig::ONE / a_raw.clone()
    } else {
        a_raw.clone()
    };
    let b = if *b_raw < RBig::ONE {
        sign = -sign;
        RBig::ONE / b_raw.clone()
    } else {
        b_raw.clone()
    };

    // Now both `a > 1` and `b > 1` in lowest terms, so `a_n >= 2` and `b_n >= 2`.
    let a_n = u128::try_from(a.numerator().unsigned_abs()).ok()?;
    let a_d = u128::try_from(a.denominator().clone()).ok()?;
    let b_n = u128::try_from(b.numerator().unsigned_abs()).ok()?;
    let b_d = u128::try_from(b.denominator().clone()).ok()?;
    if a_n < 2 || b_n < 2 {
        return None;
    }

    let (ra_n, ka_n) = integer_base_and_exp(a_n);
    let (rb_n, kb_n) = integer_base_and_exp(b_n);
    if ra_n != rb_n {
        return None;
    }

    match (a_d == 1, b_d == 1) {
        (true, true) => {}
        (false, false) => {
            let (ra_d, ka_d) = integer_base_and_exp(a_d);
            let (rb_d, kb_d) = integer_base_and_exp(b_d);
            if ra_d != rb_d || u64::from(kb_n) * u64::from(ka_d) != u64::from(ka_n) * u64::from(kb_d)
            {
                return None;
            }
        }
        _ => return None,
    }

    let num = RBig::from(sign * i64::from(kb_n));
    let den = RBig::from(i64::from(ka_n));
    Some(ExactValue::Rational(num / den))
}

/// Strips decorative LaTeX styling commands emitted by MathLive (e.g. `\textcolor{#ffffff}{...}`,
/// `\color{...}`, `\mathrm{...}`, `\displaystyle`, spacing macros) so math parsing stays resilient.
#[must_use]
pub fn sanitize_latex_decorations(input: &str) -> String {
    let mut s = input
        .replace(r"\displaystyle", " ")
        .replace(r"\textstyle", " ")
        .replace(r"\scriptstyle", " ")
        .replace(r"\qquad", " ")
        .replace(r"\quad", " ")
        .replace(r"\,", " ")
        .replace(r"\;", " ")
        .replace(r"\:", " ")
        .replace(r"\!", "");
    s = strip_escaped_spaces(&s);

    // Unwrap two-argument color wrappers: `\textcolor{...}{inner}` -> `inner`.
    for cmd in [r"\textcolor", r"\colorbox"] {
        while let Some(idx) = s.find(cmd) {
            let after_cmd = idx + cmd.len();
            let Some(arg1_end) = find_braced_group_end(&s, after_cmd) else {
                break;
            };
            if let Some((inner_start, arg2_end)) = find_braced_group_span(&s, arg1_end) {
                let inner = s[inner_start..arg2_end - 1].to_string();
                s.replace_range(idx..arg2_end, &inner);
            } else {
                s.replace_range(idx..arg1_end, "");
            }
        }
    }

    // Strip one-argument declarations like `\color{#ffffff}`.
    while let Some(idx) = s.find(r"\color") {
        let after_cmd = idx + r"\color".len();
        if let Some(arg_end) = find_braced_group_end(&s, after_cmd) {
            s.replace_range(idx..arg_end, "");
        } else {
            break;
        }
    }

    // Unwrap single-argument font wrappers: `\mathrm{x}` -> `x`.
    for cmd in [r"\mathrm", r"\mathbf", r"\mathit", r"\mathsf", r"\operatorname"] {
        while let Some(idx) = s.find(cmd) {
            let after_cmd = idx + cmd.len();
            if let Some((inner_start, arg_end)) = find_braced_group_span(&s, after_cmd) {
                let inner = s[inner_start..arg_end - 1].to_string();
                s.replace_range(idx..arg_end, &inner);
            } else {
                break;
            }
        }
    }

    s
}

/// Replaces LaTeX forced-space escapes (`\ `) with plain spaces without corrupting
/// matrix row breaks (`\\ `).
fn strip_escaped_spaces(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut chars = input.chars().peekable();
    while let Some(ch) = chars.next() {
        if ch == '\\' {
            match chars.peek().copied() {
                Some('\\') => {
                    chars.next();
                    out.push_str(r"\\");
                }
                Some(' ') => {
                    chars.next();
                    out.push(' ');
                }
                _ => out.push('\\'),
            }
        } else {
            out.push(ch);
        }
    }
    out
}

fn find_braced_group_span(s: &str, from: usize) -> Option<(usize, usize)> {
    let bytes = s.as_bytes();
    let mut i = from;
    while i < bytes.len() && bytes[i].is_ascii_whitespace() {
        i += 1;
    }
    if i >= bytes.len() || bytes[i] != b'{' {
        return None;
    }
    let inner_start = i + 1;
    let mut depth = 0usize;
    while i < bytes.len() {
        match bytes[i] {
            b'{' => depth += 1,
            b'}' => {
                depth -= 1;
                if depth == 0 {
                    return Some((inner_start, i + 1));
                }
            }
            _ => {}
        }
        i += 1;
    }
    None
}


fn find_braced_group_end(s: &str, from: usize) -> Option<usize> {
    find_braced_group_span(s, from).map(|(_, end)| end)
}

/// Replaces MathLive unfilled placeholder tokens (`\placeholder{...}`, `\placeholder`, `#?`)
/// with crisp KaTeX boxes (`\square`) for clean visual card rendering.
#[must_use]
pub fn normalize_placeholders_for_katex(input: &str) -> String {
    let mut s = sanitize_latex_decorations(input);
    while let Some(idx) = s.find(r"\placeholder") {
        let after = idx + r"\placeholder".len();
        if let Some(end) = find_braced_group_end(&s, after) {
            s.replace_range(idx..end, r"\square");
        } else {
            s.replace_range(idx..after, r"\square");
        }
    }
    s.replace("#?", r"\square")
}

/// Returns `true` if the expression still contains unfilled MathLive placeholder slots.
#[must_use]
pub fn has_unfilled_placeholder(input: &str) -> bool {
    input.contains("#?") || input.contains(r"\placeholder") || input.contains(r"\square")
}

/// Parses an expression string (plain math or common MathLive LaTeX) into an [`Expr`] AST.
pub fn parse_expr(input: &str) -> Result<Expr, MathError> {
    if input.len() > MAX_INPUT_BYTES {
        return Err(MathError::ResourceLimitExceeded(format!(
            "expression exceeds maximum length ({MAX_INPUT_BYTES} bytes)"
        )));
    }
    if has_unfilled_placeholder(input) {
        return Err(MathError::IncompleteExpression);
    }
    let cleaned = sanitize_latex_decorations(input);
    let tokens = tokenize(&cleaned)?;
    let mut parser = Parser::new(tokens, cleaned.len());
    let expr = parser.parse_bp(0)?;
    if let Some(tok) = parser.peek() {
        return Err(MathError::ParseError {
            position: tok.pos,
            message: format!("unexpected token `{:?}`", tok.kind),
        });
    }
    Ok(expr)
}

/// Parses and immediately evaluates an expression without external variables.
pub fn eval_str(input: &str) -> Result<ExactValue, MathError> {
    let expr = parse_expr(input)?;
    expr.eval(&BTreeMap::new())
}

/// Splits `input` at a single top-level `=` (ignoring `=` nested inside `{...}` such as `\sum_{i=1}^{5}`,
/// and ignoring relational operators `<=`, `>=`, `!=`, `==`).
#[must_use]
pub fn split_top_level_equation(input: &str) -> Option<(&str, &str)> {
    let bytes = input.as_bytes();
    let mut depth = 0usize;
    let mut eq_idx: Option<usize> = None;
    for (idx, ch) in input.char_indices() {
        match ch {
            '{' => depth += 1,
            '}' => depth = depth.saturating_sub(1),
            '=' if depth == 0 => {
                let prev = idx.checked_sub(1).and_then(|p| bytes.get(p)).copied();
                let next = bytes.get(idx + 1).copied();
                if matches!(prev, Some(b'<' | b'>' | b'!' | b'=')) || matches!(next, Some(b'=')) {
                    continue;
                }
                if eq_idx.is_some() {
                    return None;
                }
                eq_idx = Some(idx);
            }
            _ => {}
        }
    }
    let pos = eq_idx?;
    Some((&input[..pos], &input[pos + 1..]))
}

/// Unary mathematical transformation applied directly to a card via drag-and-drop.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum CardTransform {
    Sqrt,
    Square,
    Cube,
    Abs,
    Reciprocal,
    Negate,
    Percent,
    Sin,
    Cos,
    Tan,
    Asin,
    Acos,
    Atan,
    Ln,
    Log10,
    Exp,
}

impl CardTransform {
    /// Short human-readable label for the card evolution trail.
    #[must_use]
    pub fn symbol(self) -> &'static str {
        match self {
            Self::Sqrt => "√",
            Self::Square => "²",
            Self::Cube => "³",
            Self::Abs => "|·|",
            Self::Reciprocal => "1/x",
            Self::Negate => "±",
            Self::Percent => "%",
            Self::Sin => "sin",
            Self::Cos => "cos",
            Self::Tan => "tan",
            Self::Asin => "asin",
            Self::Acos => "acos",
            Self::Atan => "atan",
            Self::Ln => "ln",
            Self::Log10 => "log",
            Self::Exp => "exp",
        }
    }
}

/// Formats an expression or equation string into crisp LaTeX for KaTeX card rendering,
/// converting unfilled MathLive placeholders into clean `\square` boxes.
#[must_use]
pub fn expr_str_to_latex(input: &str) -> String {
    if has_unfilled_placeholder(input) {
        return normalize_placeholders_for_katex(input);
    }
    let cleaned = sanitize_latex_decorations(input);
    if let Some(tex) = calculus_str_to_latex(&cleaned) {
        return tex;
    }
    if let Some(tex) = ode_str_to_latex(&cleaned) {
        return tex;
    }
    if let Some(tex) = inequality_str_to_latex(&cleaned) {
        return tex;
    }
    if is_system_str(&cleaned) {
        let eqs = split_system_equations(&cleaned);
        let body = eqs
            .iter()
            .map(|e| expr_str_to_latex(e))
            .collect::<Vec<_>>()
            .join(r" \\ ");
        return format!(r"\begin{{cases}} {body} \end{{cases}}");
    }
    if let Some((l, r)) = split_top_level_equation(&cleaned) {
        if let (Ok(la), Ok(ra)) = (parse_expr(l.trim()), parse_expr(r.trim())) {
            return format!("{} = {}", la.to_latex(), ra.to_latex());
        }
        return cleaned;
    }
    parse_expr(&cleaned).map_or(cleaned, |ast| ast.to_latex())
}

/// Formats an expression or equation string into interactive KaTeX LaTeX where each leaf atom
/// carries `\htmlData{path=...}{...}` so users can double-click a specific number to edit it.
#[must_use]
pub fn expr_str_to_interactive_latex(input: &str) -> String {
    if has_unfilled_placeholder(input) {
        return normalize_placeholders_for_katex(input);
    }
    let cleaned = sanitize_latex_decorations(input);
    if let Some(tex) = calculus_str_to_latex(&cleaned) {
        return tex;
    }
    if let Some(tex) = ode_str_to_latex(&cleaned) {
        return tex;
    }
    if let Some(tex) = inequality_str_to_latex(&cleaned) {
        return tex;
    }
    if is_system_str(&cleaned) {
        let eqs = split_system_equations(&cleaned);
        let body = eqs
            .iter()
            .enumerate()
            .map(|(k, eq)| {
                if let Some((l, r)) = split_top_level_equation(eq)
                    && let (Ok(la), Ok(ra)) = (parse_expr(l.trim()), parse_expr(r.trim()))
                {
                    return format!(
                        "{} = {}",
                        la.to_interactive_latex(&format!("Q{k}E0")),
                        ra.to_interactive_latex(&format!("Q{k}E1"))
                    );
                }
                expr_str_to_latex(eq)
            })
            .collect::<Vec<_>>()
            .join(r" \\ ");
        return format!(r"\begin{{cases}} {body} \end{{cases}}");
    }
    if let Some((l, r)) = split_top_level_equation(&cleaned) {
        if let (Ok(la), Ok(ra)) = (parse_expr(l.trim()), parse_expr(r.trim())) {
            return format!(
                "{} = {}",
                la.to_interactive_latex("E0"),
                ra.to_interactive_latex("E1")
            );
        }
        return cleaned;
    }
    parse_expr(&cleaned).map_or(cleaned, |ast| ast.to_interactive_latex(""))
}

/// Maps every clickable leaf atom path (e.g. `"E0L"`, `"M0_1"`, `"Q0E0L"`, `"ROOT"`) to its plain editable value.
#[must_use]
pub fn list_editable_atoms(input: &str) -> BTreeMap<String, String> {
    let mut out = BTreeMap::new();
    let cleaned = sanitize_latex_decorations(input);
    if is_calculus_str(&cleaned) || is_ode_str(&cleaned) {
        return out;
    }
    if is_system_str(&cleaned) {
        for (k, eq) in split_system_equations(&cleaned).iter().enumerate() {
            if let Some((l, r)) = split_top_level_equation(eq) {
                if let Ok(la) = parse_expr(l.trim()) {
                    collect_atoms(&la, &format!("Q{k}E0"), &mut out);
                }
                if let Ok(ra) = parse_expr(r.trim()) {
                    collect_atoms(&ra, &format!("Q{k}E1"), &mut out);
                }
            }
        }
        return out;
    }
    if let Some((l, r)) = split_top_level_equation(&cleaned) {
        if let Ok(la) = parse_expr(l.trim()) {
            collect_atoms(&la, "E0", &mut out);
        }
        if let Ok(ra) = parse_expr(r.trim()) {
            collect_atoms(&ra, "E1", &mut out);
        }
        return out;
    }
    if let Ok(ast) = parse_expr(&cleaned) {
        collect_atoms(&ast, "", &mut out);
    }
    out
}

fn collect_atoms(expr: &Expr, path: &str, out: &mut BTreeMap<String, String>) {
    let leaf_path = if path.is_empty() { "ROOT" } else { path };
    match expr {
        Expr::Literal(_) | Expr::Var(_) => {
            out.insert(leaf_path.to_string(), expr.to_plain_string());
        }
        Expr::Unary { expr: inner, .. } => collect_atoms(inner, &format!("{path}U"), out),
        Expr::Binary { left, right, .. } => {
            collect_atoms(left, &format!("{path}L"), out);
            collect_atoms(right, &format!("{path}R"), out);
        }
        Expr::Call { args, .. } => {
            for (i, arg) in args.iter().enumerate() {
                collect_atoms(arg, &format!("{path}A{i}"), out);
            }
        }
        Expr::Matrix(rows) => {
            for (r, row) in rows.iter().enumerate() {
                for (c, cell) in row.iter().enumerate() {
                    collect_atoms(cell, &format!("{path}M{r}_{c}"), out);
                }
            }
        }
        Expr::Series {
            start, end, body, ..
        } => {
            collect_atoms(start, &format!("{path}S0"), out);
            collect_atoms(end, &format!("{path}S1"), out);
            collect_atoms(body, &format!("{path}SB"), out);
        }
    }
}

/// Replaces the AST node at `path` (e.g. `"E0L"`, `"M1_0"`, `"S1"`, or `"ROOT"`) with `replacement`.
pub fn replace_node_at_path(
    input: &str,
    path: &str,
    replacement: &str,
) -> Result<String, MathError> {
    let cleaned_rep = sanitize_latex_decorations(replacement);
    let rep_ast = parse_expr(cleaned_rep.trim())?;
    let cleaned = sanitize_latex_decorations(input);

    if path.is_empty() || path == "ROOT" {
        return Ok(rep_ast.to_plain_string());
    }

    if let Some(rest_q) = path.strip_prefix('Q')
        && is_system_str(&cleaned)
    {
        let digits_end = rest_q
            .find(|c: char| !c.is_ascii_digit())
            .unwrap_or(rest_q.len());
        let eq_idx: usize = rest_q[..digits_end]
            .parse()
            .map_err(|_| MathError::InvalidStepInput(format!("path sistem tidak valid: `{path}`")))?;
        let sub_path = &rest_q[digits_end..];
        let mut eqs = split_system_equations(&cleaned);
        if eq_idx >= eqs.len() {
            return Err(MathError::InvalidStepInput(format!(
                "indeks persamaan sistem di luar batas: {eq_idx}"
            )));
        }
        eqs[eq_idx] = replace_node_at_path(&eqs[eq_idx], sub_path, replacement)?;
        return Ok(eqs.join(" ; "));
    }

    if let Some((l, r)) = split_top_level_equation(&cleaned) {
        let mut lhs = parse_expr(l.trim())?;
        let mut rhs = parse_expr(r.trim())?;
        if let Some(sub) = path.strip_prefix("E0") {
            lhs = replace_ast_node(lhs, sub, rep_ast)?;
        } else if let Some(sub) = path.strip_prefix("E1") {
            rhs = replace_ast_node(rhs, sub, rep_ast)?;
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "path tidak cocok untuk persamaan: `{path}`"
            )));
        }
        return Ok(format!(
            "{} = {}",
            lhs.to_plain_string(),
            rhs.to_plain_string()
        ));
    }

    let ast = parse_expr(&cleaned)?;
    let updated = replace_ast_node(ast, path, rep_ast)?;
    Ok(updated.to_plain_string())
}

fn replace_ast_node(expr: Expr, path: &str, replacement: Expr) -> Result<Expr, MathError> {
    if path.is_empty() || path == "ROOT" {
        return Ok(replacement);
    }
    let first = path.as_bytes()[0] as char;
    let rest = &path[1..];
    match (first, expr) {
        ('L', Expr::Binary { op, left, right }) => Ok(Expr::Binary {
            op,
            left: Box::new(replace_ast_node(*left, rest, replacement)?),
            right,
        }),
        ('R', Expr::Binary { op, left, right }) => Ok(Expr::Binary {
            op,
            left,
            right: Box::new(replace_ast_node(*right, rest, replacement)?),
        }),
        ('U', Expr::Unary { op, expr: inner }) => Ok(Expr::Unary {
            op,
            expr: Box::new(replace_ast_node(*inner, rest, replacement)?),
        }),
        ('A', Expr::Call { name, mut args }) => {
            let digits_end = rest
                .find(|c: char| !c.is_ascii_digit())
                .unwrap_or(rest.len());
            let idx: usize = rest[..digits_end]
                .parse()
                .map_err(|_| MathError::InvalidStepInput(format!("path tidak valid: `{path}`")))?;
            if idx >= args.len() {
                return Err(MathError::InvalidStepInput(format!(
                    "indeks argumen di luar batas: {idx}"
                )));
            }
            let target = std::mem::replace(&mut args[idx], Expr::Literal(ExactValue::zero()));
            args[idx] = replace_ast_node(target, &rest[digits_end..], replacement)?;
            Ok(Expr::Call { name, args })
        }
        ('M', Expr::Matrix(mut rows)) => {
            let Some(us_idx) = rest.find('_') else {
                return Err(MathError::InvalidStepInput(format!(
                    "path matriks tidak valid: `{path}`"
                )));
            };
            let row_idx: usize = rest[..us_idx]
                .parse()
                .map_err(|_| MathError::InvalidStepInput(format!("baris tidak valid: `{path}`")))?;
            let after_us = &rest[us_idx + 1..];
            let col_end = after_us
                .find(|c: char| !c.is_ascii_digit())
                .unwrap_or(after_us.len());
            let col_idx: usize = after_us[..col_end]
                .parse()
                .map_err(|_| MathError::InvalidStepInput(format!("kolom tidak valid: `{path}`")))?;
            if row_idx >= rows.len() || col_idx >= rows[row_idx].len() {
                return Err(MathError::InvalidStepInput(format!(
                    "posisi sel matriks di luar batas: ({row_idx}, {col_idx})"
                )));
            }
            let target = std::mem::replace(
                &mut rows[row_idx][col_idx],
                Expr::Literal(ExactValue::zero()),
            );
            rows[row_idx][col_idx] = replace_ast_node(target, &after_us[col_end..], replacement)?;
            Ok(Expr::Matrix(rows))
        }
        (
            'S',
            Expr::Series {
                is_product,
                var,
                mut start,
                mut end,
                mut body,
            },
        ) => {
            if let Some(sub) = rest.strip_prefix('0') {
                start = Box::new(replace_ast_node(*start, sub, replacement)?);
            } else if let Some(sub) = rest.strip_prefix('1') {
                end = Box::new(replace_ast_node(*end, sub, replacement)?);
            } else if let Some(sub) = rest.strip_prefix('B') {
                body = Box::new(replace_ast_node(*body, sub, replacement)?);
            } else {
                return Err(MathError::InvalidStepInput(format!(
                    "path deret tidak valid: `{path}`"
                )));
            }
            Ok(Expr::Series {
                is_product,
                var,
                start,
                end,
                body,
            })
        }
        _ => Err(MathError::InvalidStepInput(format!(
            "path `{path}` tidak cocok dengan ekspresi"
        ))),
    }
}

/// Lists targetable leaf/sub-expression nodes inside `input` for precision sub-term drag-and-drop.
#[must_use]
pub fn list_subterms(input: &str) -> Vec<SubtermInfo> {
    let mut out = Vec::new();
    let cleaned = sanitize_latex_decorations(input);
    if let Some((l, r)) = split_top_level_equation(&cleaned) {
        if let Ok(la) = parse_expr(l.trim()) {
            collect_subterms(&la, "E0", &mut out);
        }
        if let Ok(ra) = parse_expr(r.trim()) {
            collect_subterms(&ra, "E1", &mut out);
        }
        return out;
    }
    if let Ok(ast) = parse_expr(&cleaned) {
        // Only expose subterms when the expression is compound (not already a single atom).
        if !matches!(
            ast,
            Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. }
        ) {
            collect_subterms(&ast, "", &mut out);
        }
    }
    out
}

fn collect_subterms(expr: &Expr, path: &str, out: &mut Vec<SubtermInfo>) {
    if out.len() >= 10 {
        return;
    }
    match expr {
        Expr::Literal(_) | Expr::Var(_) => {
            if !path.is_empty() {
                out.push(SubtermInfo {
                    path: path.to_string(),
                    plain: expr.to_plain_string(),
                    latex: expr.to_latex(),
                });
            }
        }
        Expr::Unary { expr: inner, .. } => {
            if !path.is_empty() {
                out.push(SubtermInfo {
                    path: path.to_string(),
                    plain: expr.to_plain_string(),
                    latex: expr.to_latex(),
                });
            }
            collect_subterms(inner, &format!("{path}U"), out);
        }
        Expr::Binary { left, right, .. } => {
            collect_subterms(left, &format!("{path}L"), out);
            collect_subterms(right, &format!("{path}R"), out);
        }
        Expr::Call { args, .. } => {
            if !path.is_empty() {
                out.push(SubtermInfo {
                    path: path.to_string(),
                    plain: expr.to_plain_string(),
                    latex: expr.to_latex(),
                });
            }
            for (i, arg) in args.iter().enumerate() {
                collect_subterms(arg, &format!("{path}A{i}"), out);
            }
        }
        Expr::Matrix(_) | Expr::Series { .. } => {}
    }
}

/// Applies `transform` specifically to the AST node addressed by `path` (or the whole expression
/// when `path` is empty). E.g. `5 + 1` with `path = "L"` and `Square` becomes `5 ^ 2 + 1`.
pub fn apply_transform_at_path(
    input: &str,
    path: &str,
    transform: CardTransform,
) -> Result<String, MathError> {
    if path.is_empty() {
        return apply_transform_str(input, transform);
    }
    if let Some((l, r)) = split_top_level_equation(input) {
        let mut lhs = parse_expr(l.trim())?;
        let mut rhs = parse_expr(r.trim())?;
        if let Some(sub) = path.strip_prefix("E0") {
            lhs = transform_node_at(lhs, sub, transform)?;
        } else if let Some(sub) = path.strip_prefix("E1") {
            rhs = transform_node_at(rhs, sub, transform)?;
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "path sub-term tidak valid: `{path}`"
            )));
        }
        return Ok(format!("{} = {}", lhs.to_plain_string(), rhs.to_plain_string()));
    }

    let ast = parse_expr(input)?;
    let updated = transform_node_at(ast, path, transform)?;
    Ok(updated.to_plain_string())
}

fn wrap_ast_with_transform(ast: Expr, transform: CardTransform) -> Expr {
    match transform {
        CardTransform::Sqrt => Expr::Call {
            name: "sqrt".to_string(),
            args: vec![ast],
        },
        CardTransform::Square => Expr::Binary {
            op: BinaryOp::Pow,
            left: Box::new(ast),
            right: Box::new(Expr::Literal(ExactValue::from_int(2))),
        },
        CardTransform::Cube => Expr::Binary {
            op: BinaryOp::Pow,
            left: Box::new(ast),
            right: Box::new(Expr::Literal(ExactValue::from_int(3))),
        },
        CardTransform::Abs => Expr::Call {
            name: "abs".to_string(),
            args: vec![ast],
        },
        CardTransform::Reciprocal => Expr::Binary {
            op: BinaryOp::Div,
            left: Box::new(Expr::Literal(ExactValue::one())),
            right: Box::new(ast),
        },
        CardTransform::Negate => match ast {
            Expr::Unary {
                op: UnaryOp::Neg,
                expr,
            } => *expr,
            Expr::Literal(v) => Expr::Literal(v.checked_neg()),
            other => Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(other),
            },
        },
        CardTransform::Percent => Expr::Binary {
            op: BinaryOp::Div,
            left: Box::new(ast),
            right: Box::new(Expr::Literal(ExactValue::from_int(100))),
        },
        CardTransform::Sin => Expr::Call {
            name: "sin".to_string(),
            args: vec![ast],
        },
        CardTransform::Cos => Expr::Call {
            name: "cos".to_string(),
            args: vec![ast],
        },
        CardTransform::Tan => Expr::Call {
            name: "tan".to_string(),
            args: vec![ast],
        },
        CardTransform::Asin => Expr::Call {
            name: "asin".to_string(),
            args: vec![ast],
        },
        CardTransform::Acos => Expr::Call {
            name: "acos".to_string(),
            args: vec![ast],
        },
        CardTransform::Atan => Expr::Call {
            name: "atan".to_string(),
            args: vec![ast],
        },
        CardTransform::Ln => Expr::Call {
            name: "ln".to_string(),
            args: vec![ast],
        },
        CardTransform::Log10 => Expr::Call {
            name: "log".to_string(),
            args: vec![ast],
        },
        CardTransform::Exp => Expr::Call {
            name: "exp".to_string(),
            args: vec![ast],
        },
    }
}

fn transform_node_at(
    expr: Expr,
    path: &str,
    transform: CardTransform,
) -> Result<Expr, MathError> {
    if path.is_empty() {
        return Ok(wrap_ast_with_transform(expr, transform));
    }
    let first = path.as_bytes()[0] as char;
    let rest = &path[1..];
    match (first, expr) {
        ('L', Expr::Binary { op, left, right }) => Ok(Expr::Binary {
            op,
            left: Box::new(transform_node_at(*left, rest, transform)?),
            right,
        }),
        ('R', Expr::Binary { op, left, right }) => Ok(Expr::Binary {
            op,
            left,
            right: Box::new(transform_node_at(*right, rest, transform)?),
        }),
        ('U', Expr::Unary { op, expr: inner }) => Ok(Expr::Unary {
            op,
            expr: Box::new(transform_node_at(*inner, rest, transform)?),
        }),
        ('A', Expr::Call { name, mut args }) => {
            let digits_end = rest
                .find(|c: char| !c.is_ascii_digit())
                .unwrap_or(rest.len());
            let idx: usize = rest[..digits_end]
                .parse()
                .map_err(|_| MathError::InvalidStepInput(format!("path tidak valid: `{path}`")))?;
            if idx >= args.len() {
                return Err(MathError::InvalidStepInput(format!(
                    "indeks argumen di luar batas: {idx}"
                )));
            }
            let target = std::mem::replace(&mut args[idx], Expr::Literal(ExactValue::zero()));
            args[idx] = transform_node_at(target, &rest[digits_end..], transform)?;
            Ok(Expr::Call { name, args })
        }
        _ => Err(MathError::InvalidStepInput(format!(
            "path sub-term `{path}` tidak cocok dengan struktur ekspresi"
        ))),
    }
}

/// Applies a precedence-safe unary transformation to an expression string (or to both sides
/// if `input` is an equation `LHS = RHS`).
pub fn apply_transform_str(input: &str, transform: CardTransform) -> Result<String, MathError> {
    if let Some((l, r)) = split_top_level_equation(input) {
        let lhs = apply_transform_single(l.trim(), transform)?;
        let rhs = apply_transform_single(r.trim(), transform)?;
        return Ok(format!("{lhs} = {rhs}"));
    }
    apply_transform_single(input, transform)
}

fn apply_transform_single(input: &str, transform: CardTransform) -> Result<String, MathError> {
    let ast = parse_expr(input)?;
    let transformed = wrap_ast_with_transform(ast, transform);
    Ok(transformed.to_plain_string())
}

/// Safely merges two expression strings with `op`, automatically adding parentheses only when
/// operator precedence requires them (e.g. `10 + 10` merged via `/` with `5` becomes `(10 + 10) / 5`).
pub fn merge_expr_strs(left: &str, op: BinaryOp, right: &str) -> Result<String, MathError> {
    // Preserve explicit unit expressions (`\text{cm}`, `\text{m}`, `12 cm`) cleanly when merging cards!
    let empty_env = BTreeMap::new();
    let has_unit_tag = left.contains(r"\text{")
        || right.contains(r"\text{")
        || crate::units::is_unit_expr_str(left, &empty_env)
        || crate::units::is_unit_expr_str(right, &empty_env);
    if has_unit_tag {
        let l = left.trim();
        let r = right.trim();
        let wrap = |s: &str, force: bool| -> String {
            if force && (s.contains('+') || s.contains(" - ")) && !(s.starts_with('(') && s.ends_with(')')) {
                format!("({s})")
            } else {
                s.to_string()
            }
        };
        let combined = match op {
            BinaryOp::Add => format!("{l} + {r}"),
            BinaryOp::Sub => format!("{l} - {}", wrap(r, true)),
            BinaryOp::Mul => format!("{} * {}", wrap(l, true), wrap(r, true)),
            BinaryOp::Div => format!("{} / {}", wrap(l, true), wrap(r, true)),
            BinaryOp::Pow => format!("({}) ^ ({})", l, r),
        };
        return Ok(combined);
    }

    let lhs = parse_expr(left)?;
    let rhs = parse_expr(right)?;
    let combined = Expr::Binary {
        op,
        left: Box::new(lhs),
        right: Box::new(rhs),
    };
    Ok(combined.to_plain_string())
}

/// Splits an expression into two sub-expressions based on its root AST operator.
///
/// - For a binary expression `A op B`, returns `Some((A, op, B))`.
/// - For an integer literal `n` with `|n| >= 4`, factors composite numbers into a balanced
///   product pair (e.g. `12 -> (3, Mul, 4)`) or splits primes/small numbers into an additive
///   pair (e.g. `7 -> (3, Add, 4)`), so every card on the spatial board can be split intuitively.
pub fn split_expr_str(input: &str) -> Result<Option<(String, BinaryOp, String)>, MathError> {
    let expr = parse_expr(input)?;
    match expr {
        Expr::Binary { op, left, right } => {
            Ok(Some((left.to_plain_string(), op, right.to_plain_string())))
        }
        Expr::Literal(ExactValue::Rational(r)) => {
            if let Ok(n) = i64::try_from(r) {
                let abs_n = n.unsigned_abs();
                if abs_n < 2 {
                    return Ok(None);
                }
                let sign_prefix = if n < 0 { "-" } else { "" };
                // Look for balanced non-trivial factor pair near sqrt(|n|).
                let root = (abs_n as f64).sqrt().floor() as u64;
                for d in (2..=root).rev() {
                    if abs_n % d == 0 {
                        let other = abs_n / d;
                        return Ok(Some((
                            format!("{sign_prefix}{d}"),
                            BinaryOp::Mul,
                            other.to_string(),
                        )));
                    }
                }
                // Prime or small integer >= 2: split additively into two halves.
                let half = abs_n / 2;
                let rest = abs_n - half;
                return Ok(Some((
                    format!("{sign_prefix}{half}"),
                    BinaryOp::Add,
                    format!("{sign_prefix}{rest}"),
                )));
            }
            Ok(None)
        }
        _ => Ok(None),
    }
}

/// If `input` is a top-level binary operation between two integer literals (e.g. `125 / 5` or `105 * 203`),
/// returns `Some((left_int_str, op, right_int_str))` so the UI can offer Porogapit / Bersusun directly.
#[must_use]
pub fn extract_integer_binary_pair(input: &str) -> Option<(String, BinaryOp, String)> {
    let Expr::Binary { op, left, right } = parse_expr(input).ok()? else {
        return None;
    };
    let l = expr_as_int_string(&left)?;
    let r = expr_as_int_string(&right)?;
    Some((l, op, r))
}

/// Extracts a binary operation between two exact fractions (or fraction + integer),
/// e.g. `2/3 + 1/4`, `\frac{5}{6} - \frac{1}{3}`, `2/3 * 3/4`, `\frac{3}{4} \div \frac{2}{5}`.
/// At least one operand must have denominator > 1 so plain integer arithmetic never collides.
pub fn extract_fraction_binary_pair(input: &str) -> Option<(i64, i64, BinaryOp, i64, i64)> {
    if input.contains('%') {
        return None;
    }
    let ast = parse_expr(input).ok()?;
    // Handle plain-text `a/b * c/d`, which left-associates as `((a/b) * c) / d`.
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &ast
        && let Expr::Binary {
            op: BinaryOp::Mul,
            left: ll,
            right: lr,
        } = left.as_ref()
        && let Some((n1, d1)) = expr_as_fraction_pair(ll)
        && d1 > 1
        && let Some(n2) = expr_as_i64(lr)
        && let Some(d2) = expr_as_i64(right)
        && d2 > 1
        && n1.abs() <= 9999
        && d1 <= 9999
        && n2.abs() <= 9999
        && d2 <= 9999
    {
        return Some((n1, d1, BinaryOp::Mul, n2, d2));
    }

    let Expr::Binary { op, left, right } = ast else {
        return None;
    };
    if !matches!(op, BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul | BinaryOp::Div) {
        return None;
    }
    let (n1, d1) = expr_as_fraction_pair(&left)?;
    let (n2, d2) = expr_as_fraction_pair(&right)?;
    if d1 <= 1 && d2 <= 1 {
        return None;
    }
    if matches!(op, BinaryOp::Div) && n2 == 0 {
        return None;
    }
    if n1.abs() > 9999 || d1 > 9999 || n2.abs() > 9999 || d2 > 9999 {
        return None;
    }
    Some((n1, d1, op, n2, d2))
}

fn expr_as_i64(expr: &Expr) -> Option<i64> {
    let s = expr_as_int_string(expr)?;
    s.parse::<i64>().ok()
}

fn expr_as_fraction_pair(expr: &Expr) -> Option<(i64, i64)> {
    match expr {
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let mut n = expr_as_i64(left)?;
            let mut d = expr_as_i64(right)?;
            if d == 0 {
                return None;
            }
            if d < 0 {
                n = n.checked_neg()?;
                d = d.checked_neg()?;
            }
            Some((n, d))
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (n, d) = expr_as_fraction_pair(inner)?;
            Some((n.checked_neg()?, d))
        }
        _ => Some((expr_as_i64(expr)?, 1)),
    }
}

/// One multiplicative/divisive factor in an exponent-law chain (`sign = +1` for `*`, `-1` for `/`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExpChainTerm {
    pub sign: i8,
    pub raw_base: i64,
    pub raw_exp: i64,
    /// Power `k` such that `raw_base == root^k` (`k == 1` when already matching `root`).
    pub base_pow_k: i64,
}

/// Recognized exponent-law pattern suitable for visual simplification before evaluation.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExponentLawPattern {
    /// Power of a power: `(base^m)^n = base^(m * n)`.
    PowerOfPower { base: i64, inner_exp: i64, outer_exp: i64 },
    /// Product / quotient chain of powers with a shared integer base `root`
    /// (including rewritable bases like `4^2 * 2^3` where `4 = 2^2`).
    Chain {
        root_base: i64,
        terms: Vec<ExpChainTerm>,
    },
}

/// Detects integer exponent-law patterns: `(a^m)^n`, `a^m * a^n`, `a^m / a^n`,
/// `a^m * a^n / a^k`, and rewritable common bases like `4^2 * 2^3` or `9^2 / 3^3`.
pub fn extract_exponent_law(input: &str) -> Option<ExponentLawPattern> {
    let ast = parse_expr(input).ok()?;

    // 1. Power of a power: `(a^m)^n`
    if let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = &ast
        && let Expr::Binary {
            op: BinaryOp::Pow,
            left: base_expr,
            right: inner_expr,
        } = left.as_ref()
        && let Some(base) = expr_as_i64(base_expr)
        && let Some(inner_exp) = expr_as_i64(inner_expr)
        && let Some(outer_exp) = expr_as_i64(right)
        && base.abs() >= 2
        && base.abs() <= 999
        && inner_exp.abs() <= 500
        && outer_exp.abs() <= 500
    {
        return Some(ExponentLawPattern::PowerOfPower {
            base,
            inner_exp,
            outer_exp,
        });
    }

    // 2. Flatten multiplicative/divisive chain: `a^m * a^n / a^k`
    let mut raw_terms: Vec<(i8, i64, i64, bool)> = Vec::new();
    fn collect_chain(
        expr: &Expr,
        sign: i8,
        out: &mut Vec<(i8, i64, i64, bool)>,
    ) -> Option<()> {
        match expr {
            Expr::Binary {
                op: BinaryOp::Mul,
                left,
                right,
            } => {
                collect_chain(left, sign, out)?;
                collect_chain(right, sign, out)?;
                Some(())
            }
            Expr::Binary {
                op: BinaryOp::Div,
                left,
                right,
            } => {
                collect_chain(left, sign, out)?;
                collect_chain(right, -sign, out)?;
                Some(())
            }
            Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } => {
                let b = expr_as_i64(left)?;
                let e = expr_as_i64(right)?;
                if b.abs() < 2 || b.abs() > 1024 || e.abs() > 1000 {
                    return None;
                }
                out.push((sign, b, e, true));
                Some(())
            }
            _ => {
                let b = expr_as_i64(expr)?;
                if b.abs() < 2 || b.abs() > 1024 {
                    return None;
                }
                out.push((sign, b, 1, false));
                Some(())
            }
        }
    }

    collect_chain(&ast, 1, &mut raw_terms)?;
    if raw_terms.len() < 2 || raw_terms.len() > 8 {
        return None;
    }
    // Require at least one explicit `^` exponent so plain `2 * 2` or `8 / 2` stays integer arithmetic!
    if !raw_terms.iter().any(|(_, _, _, has_pow)| *has_pow) {
        return None;
    }

    // Fast path: all bases already identical!
    let first_b = raw_terms[0].1;
    if raw_terms.iter().all(|(_, b, _, _)| *b == first_b) {
        return Some(ExponentLawPattern::Chain {
            root_base: first_b,
            terms: raw_terms
                .into_iter()
                .map(|(sign, raw_base, raw_exp, _)| ExpChainTerm {
                    sign,
                    raw_base,
                    raw_exp,
                    base_pow_k: 1,
                })
                .collect(),
        });
    }

    // Shared integer root base (e.g. `4^2 * 2^3` -> root 2; `9^2 / 3^3` -> root 3).
    if raw_terms.iter().all(|(_, b, _, _)| *b >= 2) {
        fn exact_log_base(val: i64, root: i64) -> Option<i64> {
            let mut acc: i64 = 1;
            for k in 1..=12 {
                acc = acc.checked_mul(root)?;
                if acc == val {
                    return Some(k);
                }
                if acc > val {
                    return None;
                }
            }
            None
        }

        let min_b = raw_terms.iter().map(|(_, b, _, _)| *b).min()?;
        for root in 2..=min_b.min(32) {
            let mut mapped = Vec::with_capacity(raw_terms.len());
            let mut all_ok = true;
            for &(sign, raw_base, raw_exp, _) in &raw_terms {
                if let Some(k) = exact_log_base(raw_base, root) {
                    mapped.push(ExpChainTerm {
                        sign,
                        raw_base,
                        raw_exp,
                        base_pow_k: k,
                    });
                } else {
                    all_ok = false;
                    break;
                }
            }
            if all_ok {
                return Some(ExponentLawPattern::Chain {
                    root_base: root,
                    terms: mapped,
                });
            }
        }
    }

    None
}

/// Recognized radical simplification/operation pattern (`sqrt(12)+sqrt(27)`, `6/sqrt(3)`, `sqrt(8)*sqrt(2)`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum RadicalOpPattern {
    AddSub {
        op: BinaryOp,
        c1: i64,
        r1: u64,
        c2: i64,
        r2: u64,
    },
    Mul {
        c1: i64,
        r1: u64,
        c2: i64,
        r2: u64,
    },
    Rationalize {
        num: i64,
        den_coeff: i64,
        den_rad: u64,
    },
}

fn expr_as_sqrt_term(expr: &Expr) -> Option<(i64, u64)> {
    match expr {
        Expr::Call { name, args } if name == "sqrt" && args.len() == 1 => {
            let r = expr_as_i64(&args[0])?;
            if (2..=1_000_000).contains(&r) {
                Some((1, r as u64))
            } else {
                None
            }
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (c, r) = expr_as_sqrt_term(inner)?;
            Some((-c, r))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let Some(c) = expr_as_i64(left)
                && c != 0
                && c.abs() <= 999
                && let Some((1, r)) = expr_as_sqrt_term(right)
            {
                return Some((c, r));
            }
            if let Some(c) = expr_as_i64(right)
                && c != 0
                && c.abs() <= 999
                && let Some((1, r)) = expr_as_sqrt_term(left)
            {
                return Some((c, r));
            }
            None
        }
        _ => None,
    }
}

/// Detects radical arithmetic (`sqrt(12) + sqrt(27)`, `sqrt(8) * sqrt(2)`, `6 / sqrt(3)`).
pub fn extract_radical_op(input: &str) -> Option<RadicalOpPattern> {
    let ast = parse_expr(input).ok()?;
    let Expr::Binary { op, left, right } = ast else {
        return None;
    };
    match op {
        BinaryOp::Add | BinaryOp::Sub => {
            let (c1, r1) = expr_as_sqrt_term(&left)?;
            let (c2, r2) = expr_as_sqrt_term(&right)?;
            Some(RadicalOpPattern::AddSub { op, c1, r1, c2, r2 })
        }
        BinaryOp::Mul => {
            let (c1, r1) = expr_as_sqrt_term(&left)?;
            let (c2, r2) = expr_as_sqrt_term(&right)?;
            Some(RadicalOpPattern::Mul { c1, r1, c2, r2 })
        }
        BinaryOp::Div => {
            let num = expr_as_i64(&left)?;
            if num == 0 || num.abs() > 9999 {
                return None;
            }
            let (den_coeff, den_rad) = expr_as_sqrt_term(&right)?;
            // Only rationalize when `den_rad` is NOT already a perfect square.
            let root = (den_rad as f64).sqrt().round() as u64;
            if root * root == den_rad {
                return None;
            }
            Some(RadicalOpPattern::Rationalize {
                num,
                den_coeff,
                den_rad,
            })
        }
        _ => None,
    }
}

/// Recognized logarithm-law pattern (`log(4) + log(25)`, `log(200) - log(2)`, `ln(e^5)`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LogLawPattern {
    Combine {
        func: String,
        op: BinaryOp,
        a: i64,
        b: i64,
    },
    Power {
        func: String,
        base_label: String,
        exp: i64,
    },
}

/// Detects logarithm-law shortcuts (`log(4)+log(25)`, `log(200)-log(2)`, `ln(e^5)`, `log(10^4)`).
pub fn extract_log_law(input: &str) -> Option<LogLawPattern> {
    let ast = parse_expr(input).ok()?;
    match ast {
        Expr::Binary {
            op: op @ (BinaryOp::Add | BinaryOp::Sub),
            left,
            right,
        } => {
            let Expr::Call {
                name: n1,
                args: a1,
            } = left.as_ref()
            else {
                return None;
            };
            let Expr::Call {
                name: n2,
                args: a2,
            } = right.as_ref()
            else {
                return None;
            };
            if n1 != n2 || !matches!(n1.as_str(), "log" | "ln") || a1.len() != 1 || a2.len() != 1 {
                return None;
            }
            let x = expr_as_i64(&a1[0])?;
            let y = expr_as_i64(&a2[0])?;
            if x <= 0 || y <= 0 || x > 1_000_000 || y > 1_000_000 {
                return None;
            }
            Some(LogLawPattern::Combine {
                func: n1.clone(),
                op,
                a: x,
                b: y,
            })
        }
        Expr::Call { name, args } if matches!(name.as_str(), "log" | "ln") && args.len() == 1 => {
            let Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } = &args[0]
            else {
                return None;
            };
            let exp = expr_as_i64(right)?;
            if exp.abs() > 100 {
                return None;
            }
            let base_label = match left.as_ref() {
                Expr::Var(v) if v == "e" && name == "ln" => "e".to_string(),
                _ => {
                    let b = expr_as_i64(left)?;
                    if !(2..=1000).contains(&b) {
                        return None;
                    }
                    b.to_string()
                }
            };
            Some(LogLawPattern::Power {
                func: name,
                base_label,
                exp,
            })
        }
        _ => None,
    }
}

/// Detects positive terminating decimal binary operations (`12.5 + 3.75`, `10.2 - 4.85`, `2.4 * 1.5`).
/// Requires an explicit decimal point `.` so plain integers and fractions never collide.
pub fn extract_decimal_binary_pair(input: &str) -> Option<(String, BinaryOp, String)> {
    if !input.contains('.') {
        return None;
    }
    let ast = parse_expr(input).ok()?;
    let Expr::Binary { op, left, right } = ast else {
        return None;
    };
    if !matches!(op, BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul) {
        return None;
    }
    fn expr_as_pos_decimal(expr: &Expr) -> Option<(String, bool)> {
        let Expr::Literal(ExactValue::Rational(r)) = expr else {
            return None;
        };
        if *r < RBig::ZERO {
            return None;
        }
        let num = r.numerator().clone();
        let den = r.denominator().clone();
        if den.is_one() {
            let s = num.to_string();
            if s.len() > 8 {
                return None;
            }
            return Some((s, false));
        }
        // Check terminating base-10 decimal up to 4 fractional digits
        for k in 1u32..=4 {
            let pow10 = UBig::from(10u64).pow(k as usize);
            if (&pow10 % &den).is_zero() {
                let scale = &pow10 / &den;
                let scaled = (num.unsigned_abs() * scale).to_string();
                let k_us = k as usize;
                let formatted = if scaled.len() <= k_us {
                    let zeros = "0".repeat(k_us - scaled.len());
                    format!("0.{zeros}{scaled}")
                } else {
                    let split = scaled.len() - k_us;
                    format!("{}.{}", &scaled[..split], &scaled[split..])
                };
                let trimmed = formatted.trim_end_matches('0').trim_end_matches('.');
                if trimmed.len() > 10 {
                    return None;
                }
                return Some((trimmed.to_string(), true));
            }
        }
        None
    }
    let (ls, l_dec) = expr_as_pos_decimal(&left)?;
    let (rs, r_dec) = expr_as_pos_decimal(&right)?;
    if !l_dec && !r_dec {
        return None;
    }
    Some((ls, op, rs))
}

/// Detects distributive common-factor shortcut (`7 * 18 + 7 * 12` -> `7 * (18 + 12)`).
pub fn extract_common_factor_dist(input: &str) -> Option<(i64, i64, BinaryOp, i64)> {
    let ast = parse_expr(input).ok()?;
    let Expr::Binary {
        op: op @ (BinaryOp::Add | BinaryOp::Sub),
        left,
        right,
    } = ast
    else {
        return None;
    };
    let Expr::Binary {
        op: BinaryOp::Mul,
        left: l1,
        right: l2,
    } = left.as_ref()
    else {
        return None;
    };
    let Expr::Binary {
        op: BinaryOp::Mul,
        left: r1,
        right: r2,
    } = right.as_ref()
    else {
        return None;
    };
    let a = expr_as_i64(l1)?;
    let b = expr_as_i64(l2)?;
    let c = expr_as_i64(r1)?;
    let d = expr_as_i64(r2)?;
    if [a, b, c, d].iter().any(|x| x.abs() < 2 || x.abs() > 9999) {
        return None;
    }
    if a == c {
        Some((a, b, op, d))
    } else if a == d {
        Some((a, b, op, c))
    } else if b == c {
        Some((b, a, op, d))
    } else if b == d {
        Some((b, a, op, c))
    } else {
        None
    }
}

/// Structured pattern for factorial cancellation & combinatorics (`7! / 5!`, `ncr(10, 3)`, `npr(5, 3)`, `5!`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum FactCombPattern {
    /// `n! / k!` with `0 <= n, k <= 500`.
    Ratio { n: u64, k: u64 },
    /// `n! / (a! * b!)` with `0 <= n, a, b <= 500`.
    RatioTwo { n: u64, a: u64, b: u64 },
    /// `npr(n, r)` with `0 <= r <= n <= 500`.
    Perm { n: u64, r: u64 },
    /// `ncr(n, r)` with `0 <= r <= n <= 500`.
    Comb { n: u64, r: u64 },
    /// Single `n!` with `2 <= n <= 500`.
    Single { n: u64 },
}

fn expr_as_nonneg_u64(expr: &Expr, max_val: u64) -> Option<u64> {
    let Expr::Literal(ExactValue::Rational(r)) = expr else {
        return None;
    };
    if !r.denominator().is_one() || *r < RBig::ZERO {
        return None;
    }
    let v = u64::try_from(r.numerator().clone()).ok()?;
    (v <= max_val).then_some(v)
}

fn expr_as_fact_u64(expr: &Expr) -> Option<u64> {
    let Expr::Call { name, args } = expr else {
        return None;
    };
    if name != "fact" || args.len() != 1 {
        return None;
    }
    expr_as_nonneg_u64(&args[0], 500)
}

/// Detects factorial cancellation or combinatorics expressions (`7! / 5!`, `10! / (3! * 7!)`, `ncr(10, 3)`, `npr(5, 3)`, `5!`).
pub fn extract_fact_comb(input: &str) -> Option<FactCombPattern> {
    let ast = parse_expr(input).ok()?;
    match &ast {
        Expr::Call { name, args } if name == "ncr" && args.len() == 2 => {
            let n = expr_as_nonneg_u64(&args[0], 500)?;
            let r = expr_as_nonneg_u64(&args[1], 500)?;
            (r <= n).then_some(FactCombPattern::Comb { n, r })
        }
        Expr::Call { name, args } if name == "npr" && args.len() == 2 => {
            let n = expr_as_nonneg_u64(&args[0], 500)?;
            let r = expr_as_nonneg_u64(&args[1], 500)?;
            (r <= n).then_some(FactCombPattern::Perm { n, r })
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let n = expr_as_fact_u64(left)?;
            if let Some(k) = expr_as_fact_u64(right) {
                return Some(FactCombPattern::Ratio { n, k });
            }
            if let Expr::Binary {
                op: BinaryOp::Mul,
                left: r1,
                right: r2,
            } = right.as_ref()
                && let (Some(a), Some(b)) = (expr_as_fact_u64(r1), expr_as_fact_u64(r2))
            {
                return Some(FactCombPattern::RatioTwo { n, a, b });
            }
            None
        }
        _ => {
            let n = expr_as_fact_u64(&ast)?;
            (n >= 2).then_some(FactCombPattern::Single { n })
        }
    }
}

/// Visual percentage operation category.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PercentOpKind {
    /// `p% * base` or `base * p%`
    Of,
    /// `base * (1 - p%)` or `base - p% * base`
    Discount,
    /// `base * (1 + p%)` or `base + p% * base`
    Markup,
}

/// Structured pattern for visual percentage & discount/tax operations.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct PercentOpPattern {
    pub kind: PercentOpKind,
    pub pct: RBig,
    pub base: RBig,
}

fn is_terminating_pos_rational(r: &RBig) -> bool {
    if *r <= RBig::ZERO {
        return false;
    }
    let den = r.denominator();
    if den.is_one() {
        return true;
    }
    let pow10 = UBig::from(10_000u64);
    (&pow10 % den).is_zero()
}

fn expr_as_pos_base_rbig(expr: &Expr) -> Option<RBig> {
    let Expr::Literal(ExactValue::Rational(r)) = expr else {
        return None;
    };
    if !is_terminating_pos_rational(r) {
        return None;
    }
    if *r > RBig::from(1_000_000_000_000i64) {
        return None;
    }
    Some(r.clone())
}

fn expr_as_percent_rbig(expr: &Expr) -> Option<RBig> {
    let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = expr
    else {
        return None;
    };
    let Expr::Literal(ExactValue::Rational(den)) = right.as_ref() else {
        return None;
    };
    if *den != RBig::from(100) {
        return None;
    }
    let p = expr_as_pos_base_rbig(left)?;
    if p > RBig::from(1000) {
        return None;
    }
    Some(p)
}

fn expr_as_one_plus_minus_pct(expr: &Expr) -> Option<(PercentOpKind, RBig)> {
    let Expr::Binary { op, left, right } = expr else {
        return None;
    };
    let Expr::Literal(ExactValue::Rational(one)) = left.as_ref() else {
        return None;
    };
    if *one != RBig::ONE {
        return None;
    }
    let pct = expr_as_percent_rbig(right)?;
    match op {
        BinaryOp::Sub if pct < RBig::from(100) => Some((PercentOpKind::Discount, pct)),
        BinaryOp::Add => Some((PercentOpKind::Markup, pct)),
        _ => None,
    }
}

/// Detects visual percentage & discount/tax expressions (`25% * 800`, `200 * (1 - 15%)`, `150 * (1 + 10%)`, `200 - 15% * 200`).
/// Requires an explicit `%` in input so plain fractions like `25/100 * 800` never collide.
pub fn extract_percent_op(input: &str) -> Option<PercentOpPattern> {
    if !input.contains('%') {
        return None;
    }
    let ast = parse_expr(input).ok()?;
    match &ast {
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let (Some(pct), Some(base)) =
                (expr_as_percent_rbig(left), expr_as_pos_base_rbig(right))
            {
                return Some(PercentOpPattern {
                    kind: PercentOpKind::Of,
                    pct,
                    base,
                });
            }
            if let (Some(base), Some(pct)) =
                (expr_as_pos_base_rbig(left), expr_as_percent_rbig(right))
            {
                return Some(PercentOpPattern {
                    kind: PercentOpKind::Of,
                    pct,
                    base,
                });
            }
            if let (Some(base), Some((kind, pct))) =
                (expr_as_pos_base_rbig(left), expr_as_one_plus_minus_pct(right))
            {
                return Some(PercentOpPattern { kind, pct, base });
            }
            if let (Some((kind, pct)), Some(base)) =
                (expr_as_one_plus_minus_pct(left), expr_as_pos_base_rbig(right))
            {
                return Some(PercentOpPattern { kind, pct, base });
            }
            None
        }
        Expr::Binary {
            op: op @ (BinaryOp::Sub | BinaryOp::Add),
            left,
            right,
        } => {
            let base = expr_as_pos_base_rbig(left)?;
            let Expr::Binary {
                op: BinaryOp::Mul,
                left: r1,
                right: r2,
            } = right.as_ref()
            else {
                return None;
            };
            let pct = if let (Some(p), Some(b2)) =
                (expr_as_percent_rbig(r1), expr_as_pos_base_rbig(r2))
                && b2 == base
            {
                p
            } else if let (Some(b2), Some(p)) =
                (expr_as_pos_base_rbig(r1), expr_as_percent_rbig(r2))
                && b2 == base
            {
                p
            } else {
                return None;
            };
            match op {
                BinaryOp::Sub if pct < RBig::from(100) => Some(PercentOpPattern {
                    kind: PercentOpKind::Discount,
                    pct,
                    base,
                }),
                BinaryOp::Add => Some(PercentOpPattern {
                    kind: PercentOpKind::Markup,
                    pct,
                    base,
                }),
                _ => None,
            }
        }
        _ => None,
    }
}

/// One evaluated index term in a finite sigma (`\sum`) or product (`\prod`) series expansion.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeriesExpandTerm {
    pub index: i64,
    pub value_str: String,
    pub running_str: String,
    pub is_ellipsis: bool,
}

/// Structured trace for expanding a finite `\sum` or `\prod` expression term by term.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SeriesExpandSpec {
    pub is_product: bool,
    pub var: String,
    pub start: i64,
    pub end: i64,
    pub count: i64,
    pub body_plain: String,
    pub total_latex: String,
    pub total_plain: String,
    pub terms: Vec<SeriesExpandTerm>,
}

fn format_exact_compact(v: &ExactValue) -> String {
    match v {
        ExactValue::Rational(r) if r.denominator().is_one() => r.numerator().to_string(),
        ExactValue::Rational(r) => format!("{}/{}", r.numerator(), r.denominator()),
        _ => v.to_string(),
    }
}

/// Extracts and evaluates a top-level finite `\sum` or `\prod` expression for visual term-by-term expansion.
pub fn extract_series_expand(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<SeriesExpandSpec> {
    let ast = parse_expr(input).ok()?;
    let Expr::Series {
        is_product,
        var,
        start,
        end,
        body,
    } = ast
    else {
        return None;
    };
    let (ExactValue::Rational(sr), ExactValue::Rational(er)) =
        (start.eval(env).ok()?, end.eval(env).ok()?)
    else {
        return None;
    };
    if !sr.denominator().is_one() || !er.denominator().is_one() {
        return None;
    }
    let s_int = i64::try_from(sr.numerator().clone()).ok()?;
    let e_int = i64::try_from(er.numerator().clone()).ok()?;
    if e_int < s_int {
        return None;
    }
    let count = e_int.saturating_sub(s_int).saturating_add(1);
    if count > MAX_SERIES_TERMS {
        return None;
    }

    let mut acc = if is_product {
        ExactValue::one()
    } else {
        ExactValue::zero()
    };
    let mut local_env = env.clone();
    let compress = count > 8;
    let mut terms: Vec<SeriesExpandTerm> = Vec::new();
    let mut emitted_ellipsis = false;

    for (offset, k) in (s_int..=e_int).enumerate() {
        local_env.insert(var.clone(), ExactValue::from_int(k));
        let term = body.eval(&local_env).ok()?;
        acc = if is_product {
            acc.checked_mul(&term).ok()?
        } else {
            acc.checked_add(&term).ok()?
        };
        let keep = !compress || offset < 4 || k >= e_int - 1;
        if keep {
            terms.push(SeriesExpandTerm {
                index: k,
                value_str: format_exact_compact(&term),
                running_str: format_exact_compact(&acc),
                is_ellipsis: false,
            });
        } else if !emitted_ellipsis {
            emitted_ellipsis = true;
            terms.push(SeriesExpandTerm {
                index: k,
                value_str: "…".to_string(),
                running_str: "…".to_string(),
                is_ellipsis: true,
            });
        }
    }

    Some(SeriesExpandSpec {
        is_product,
        var,
        start: s_int,
        end: e_int,
        count,
        body_plain: body.to_plain_string(),
        total_latex: acc.to_latex(),
        total_plain: format_exact_compact(&acc),
        terms,
    })
}

fn expr_as_int_string(expr: &Expr) -> Option<String> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
            Some(r.numerator().to_string())
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let s = expr_as_int_string(inner)?;
            Some(format!("-{s}"))
        }
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum TokenKind {
    Number(String),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    Bang,
    Caret,
    LParen,
    RParen,
    LBrace,
    RBrace,
    LBracket,
    RBracket,
    Pipe,
    Comma,
    Equals,
    Underscore,
    Ampersand,
    RowSep,
    LatexBegin,
    LatexEnd,
    LatexSum,
    LatexProd,
    SqrtSymbol,
    LatexFrac,
    LatexSqrt,
}

#[derive(Debug, Clone)]
struct Token {
    kind: TokenKind,
    pos: usize,
}

/// Normalizes TeX single-token shorthand arguments on `\frac`, `\dfrac`, `\tfrac`, and `\sqrt`
/// (e.g. MathLive mobile output `\frac96\cdot\frac76` -> `\frac{9}{6}\cdot\frac{7}{6}`,
/// `\frac1{12}` -> `\frac{1}{12}`, `\sqrt9` -> `\sqrt{9}`, `\sqrt[3]8` -> `\sqrt[3]{8}`).
fn normalize_tex_shorthand(input: &str) -> std::borrow::Cow<'_, str> {
    if !input.contains("\\frac")
        && !input.contains("\\dfrac")
        && !input.contains("\\tfrac")
        && !input.contains("\\sqrt")
    {
        return std::borrow::Cow::Borrowed(input);
    }

    fn read_tex_arg(chars: &[char], mut i: usize) -> Option<(String, usize)> {
        while i < chars.len() && chars[i].is_whitespace() {
            i += 1;
        }
        if i >= chars.len() {
            return None;
        }
        if chars[i] == '{' {
            let start = i + 1;
            let mut depth = 1usize;
            i += 1;
            while i < chars.len() && depth > 0 {
                if chars[i] == '{' {
                    depth += 1;
                } else if chars[i] == '}' {
                    depth -= 1;
                }
                i += 1;
            }
            if depth != 0 {
                return None;
            }
            let inner: String = chars[start..i - 1].iter().collect();
            let norm_inner = normalize_tex_shorthand(&inner);
            return Some((format!("{{{norm_inner}}}"), i));
        }
        if chars[i] == '\\' {
            let start = i;
            i += 1;
            while i < chars.len() && chars[i].is_ascii_alphabetic() {
                i += 1;
            }
            if i == start + 1 {
                return None;
            }
            let cmd: String = chars[start..i].iter().collect();
            if matches!(cmd.as_str(), "\\frac" | "\\dfrac" | "\\tfrac") {
                if let Some((a, next1)) = read_tex_arg(chars, i)
                    && let Some((b, next2)) = read_tex_arg(chars, next1)
                {
                    return Some((format!("{{{cmd}{a}{b}}}"), next2));
                }
                return None;
            }
            if cmd == "\\sqrt" {
                let mut deg = String::new();
                let mut j = i;
                while j < chars.len() && chars[j].is_whitespace() {
                    j += 1;
                }
                if j < chars.len() && chars[j] == '[' {
                    let d_start = j;
                    while j < chars.len() && chars[j] != ']' {
                        j += 1;
                    }
                    if j < chars.len() {
                        j += 1;
                        deg = chars[d_start..j].iter().collect();
                    }
                }
                if let Some((a, next1)) = read_tex_arg(chars, j) {
                    return Some((format!("{{\\sqrt{deg}{a}}}"), next1));
                }
                return None;
            }
            return Some((format!("{{{cmd}}}"), i));
        }
        if chars[i].is_ascii_alphanumeric() {
            let ch = chars[i];
            return Some((format!("{{{ch}}}"), i + 1));
        }
        None
    }

    let chars: Vec<char> = input.chars().collect();
    let mut out = String::with_capacity(input.len() + 16);
    let mut i = 0usize;
    while i < chars.len() {
        if chars[i] == '\\' {
            let start = i;
            let mut j = i + 1;
            while j < chars.len() && chars[j].is_ascii_alphabetic() {
                j += 1;
            }
            let cmd: String = chars[start..j].iter().collect();
            if matches!(cmd.as_str(), "\\frac" | "\\dfrac" | "\\tfrac") {
                if let Some((a, next1)) = read_tex_arg(&chars, j)
                    && let Some((b, next2)) = read_tex_arg(&chars, next1)
                {
                    out.push_str("\\frac");
                    out.push_str(&a);
                    out.push_str(&b);
                    i = next2;
                    continue;
                }
            } else if cmd == "\\sqrt" {
                let mut k = j;
                while k < chars.len() && chars[k].is_whitespace() {
                    k += 1;
                }
                let mut deg = String::new();
                if k < chars.len() && chars[k] == '[' {
                    let d_start = k;
                    while k < chars.len() && chars[k] != ']' {
                        k += 1;
                    }
                    if k < chars.len() {
                        k += 1;
                        deg = chars[d_start..k].iter().collect();
                    }
                }
                if let Some((a, next1)) = read_tex_arg(&chars, k) {
                    out.push_str("\\sqrt");
                    out.push_str(&deg);
                    out.push_str(&a);
                    i = next1;
                    continue;
                }
            }
        }
        out.push(chars[i]);
        i += 1;
    }
    std::borrow::Cow::Owned(out)
}

fn tokenize(input: &str) -> Result<Vec<Token>, MathError> {
    let normalized = normalize_tex_shorthand(input);
    let input = normalized.as_ref();
    let mut tokens = Vec::new();
    let chars: Vec<(usize, char)> = input.char_indices().collect();
    let mut i = 0;

    while i < chars.len() {
        let (pos, ch) = chars[i];

        if ch.is_whitespace() {
            i += 1;
            continue;
        }

        // Number literal (digits, optional decimal point, optional scientific exponent).
        if ch.is_ascii_digit()
            || (ch == '.'
                && i + 1 < chars.len()
                && chars[i + 1].1.is_ascii_digit())
        {
            let start = pos;
            let mut has_dot = ch == '.';
            i += 1;
            while i < chars.len() {
                let c = chars[i].1;
                if c.is_ascii_digit() {
                    i += 1;
                } else if c == '.' && !has_dot {
                    has_dot = true;
                    i += 1;
                } else {
                    break;
                }
            }
            // Optional scientific notation exponent (e.g. `1e-3`, `2.5E4`).
            if i < chars.len() && matches!(chars[i].1, 'e' | 'E') {
                let save = i;
                i += 1;
                if i < chars.len() && matches!(chars[i].1, '+' | '-') {
                    i += 1;
                }
                let exp_digits_start = i;
                while i < chars.len() && chars[i].1.is_ascii_digit() {
                    i += 1;
                }
                if i == exp_digits_start {
                    // Not a valid exponent; backtrack so `e` can be parsed as an identifier.
                    i = save;
                }
            }
            let end = if i < chars.len() {
                chars[i].0
            } else {
                input.len()
            };
            tokens.push(Token {
                kind: TokenKind::Number(input[start..end].to_string()),
                pos,
            });
            continue;
        }

        // LaTeX backslash command, `\\` matrix row separator, or `\%` percent sign.
        if ch == '\\' {
            if i + 1 < chars.len() && chars[i + 1].1 == '\\' {
                tokens.push(Token {
                    kind: TokenKind::RowSep,
                    pos,
                });
                i += 2;
                continue;
            }
            if i + 1 < chars.len() && chars[i + 1].1 == '%' {
                tokens.push(Token {
                    kind: TokenKind::Percent,
                    pos,
                });
                i += 2;
                continue;
            }
            if i + 1 < chars.len() && matches!(chars[i + 1].1, '!' | ',' | ';' | ':') {
                // Ignore LaTeX spacing escapes (`\!`, `\,`, `\;`, `\:`).
                i += 2;
                continue;
            }
            i += 1;
            let cmd_start = if i < chars.len() { chars[i].0 } else { input.len() };
            while i < chars.len() && chars[i].1.is_ascii_alphabetic() {
                i += 1;
            }
            let cmd_end = if i < chars.len() { chars[i].0 } else { input.len() };
            let cmd = &input[cmd_start..cmd_end];
            match cmd {
                "begin" => tokens.push(Token {
                    kind: TokenKind::LatexBegin,
                    pos,
                }),
                "end" => tokens.push(Token {
                    kind: TokenKind::LatexEnd,
                    pos,
                }),
                "frac" | "dfrac" | "tfrac" => tokens.push(Token {
                    kind: TokenKind::LatexFrac,
                    pos,
                }),
                "sqrt" => tokens.push(Token {
                    kind: TokenKind::LatexSqrt,
                    pos,
                }),
                "sum" => tokens.push(Token {
                    kind: TokenKind::LatexSum,
                    pos,
                }),
                "prod" => tokens.push(Token {
                    kind: TokenKind::LatexProd,
                    pos,
                }),
                "times" | "cdot" => tokens.push(Token {
                    kind: TokenKind::Star,
                    pos,
                }),
                "div" => tokens.push(Token {
                    kind: TokenKind::Slash,
                    pos,
                }),
                "left" | "right" => {
                    // Ignore sizing modifiers; the delimiter token follows immediately.
                }
                "" => {
                    return Err(MathError::ParseError {
                        position: pos,
                        message: "empty LaTeX command".to_string(),
                    });
                }
                other => {
                    tokens.push(Token {
                        kind: TokenKind::Ident(other.to_string()),
                        pos,
                    });
                }
            }
            continue;
        }

        // Identifier (variable or function name).
        if ch.is_ascii_alphabetic() {
            let start = pos;
            i += 1;
            while i < chars.len() && (chars[i].1.is_ascii_alphanumeric() || chars[i].1 == '_') {
                // Keep plain-text `log_2(8)` / `log_{2}(x)` split into `log` + `_` + base,
                // while preserving `log_base(...)` as a single identifier.
                if chars[i].1 == '_' && &input[start..chars[i].0] == "log" {
                    let rest = &input[chars[i].0..];
                    let is_log_base = rest.starts_with("_base")
                        && !rest
                            .as_bytes()
                            .get(5)
                            .is_some_and(|b| b.is_ascii_alphanumeric() || *b == b'_');
                    if !is_log_base {
                        break;
                    }
                }
                i += 1;
            }
            let end = if i < chars.len() {
                chars[i].0
            } else {
                input.len()
            };
            tokens.push(Token {
                kind: TokenKind::Ident(input[start..end].to_string()),
                pos,
            });
            continue;
        }

        let kind = match ch {
            '+' => TokenKind::Plus,
            '-' | '−' => TokenKind::Minus,
            '*' | '×' | '·' => TokenKind::Star,
            '/' | '÷' => TokenKind::Slash,
            '%' => TokenKind::Percent,
            '!' => TokenKind::Bang,
            '^' => TokenKind::Caret,
            '_' => TokenKind::Underscore,
            '=' => TokenKind::Equals,
            '(' => TokenKind::LParen,
            ')' => TokenKind::RParen,
            '{' => TokenKind::LBrace,
            '}' => TokenKind::RBrace,
            '[' => TokenKind::LBracket,
            ']' => TokenKind::RBracket,
            '|' => TokenKind::Pipe,
            ',' => TokenKind::Comma,
            '&' => TokenKind::Ampersand,
            '√' => TokenKind::SqrtSymbol,
            'π' => TokenKind::Ident("pi".to_string()),
            'α' => TokenKind::Ident("alpha".to_string()),
            'β' => TokenKind::Ident("beta".to_string()),
            'θ' => TokenKind::Ident("theta".to_string()),
            'λ' => TokenKind::Ident("lambda".to_string()),
            'Δ' => TokenKind::Ident("Delta".to_string()),
            'φ' => TokenKind::Ident("phi".to_string()),
            _ => {
                return Err(MathError::ParseError {
                    position: pos,
                    message: format!("unexpected character `{ch}`"),
                });
            }
        };
        tokens.push(Token { kind, pos });
        i += 1;
    }

    Ok(tokens)
}

struct Parser {
    tokens: Vec<Token>,
    cursor: usize,
    eof_pos: usize,
    depth: usize,
    in_abs_bar: bool,
}

impl Parser {
    fn new(tokens: Vec<Token>, eof_pos: usize) -> Self {
        Self {
            tokens,
            cursor: 0,
            eof_pos,
            depth: 0,
            in_abs_bar: false,
        }
    }

    fn enter_depth(&mut self) -> Result<(), MathError> {
        self.depth += 1;
        if self.depth > MAX_PARSE_DEPTH {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: format!("expression exceeds maximum nesting depth ({MAX_PARSE_DEPTH})"),
            });
        }
        Ok(())
    }

    fn exit_depth(&mut self) {
        self.depth = self.depth.saturating_sub(1);
    }

    fn peek(&self) -> Option<&Token> {
        self.tokens.get(self.cursor)
    }

    fn next(&mut self) -> Option<Token> {
        let tok = self.tokens.get(self.cursor).cloned()?;
        self.cursor += 1;
        Some(tok)
    }

    fn current_pos(&self) -> usize {
        self.peek().map_or(self.eof_pos, |t| t.pos)
    }

    fn expect(&mut self, expected: TokenKind, label: &str) -> Result<(), MathError> {
        match self.next() {
            Some(tok) if tok.kind == expected => Ok(()),
            Some(tok) => Err(MathError::ParseError {
                position: tok.pos,
                message: format!("expected {label}"),
            }),
            None => Err(MathError::ParseError {
                position: self.eof_pos,
                message: format!("expected {label}, reached end of input"),
            }),
        }
    }

    fn parse_bp(&mut self, min_bp: u8) -> Result<Expr, MathError> {
        self.enter_depth()?;
        let res = self.parse_bp_inner(min_bp);
        self.exit_depth();
        res
    }

    fn parse_bp_inner(&mut self, min_bp: u8) -> Result<Expr, MathError> {
        let mut lhs = self.parse_prefix()?;

        loop {
            // Check for postfix percent operator (`50%` or `50\%` -> exact `50 / 100`).
            if self.peek().is_some_and(|t| t.kind == TokenKind::Percent) {
                let l_bp = 7;
                if l_bp < min_bp {
                    break;
                }
                self.next();
                lhs = Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(lhs),
                    right: Box::new(Expr::Literal(ExactValue::from_int(100))),
                };
                continue;
            }

            // Check for postfix factorial operator (`7!` -> `fact(7)`).
            if self.peek().is_some_and(|t| t.kind == TokenKind::Bang) {
                let l_bp = 7;
                if l_bp < min_bp {
                    break;
                }
                self.next();
                lhs = Expr::Call {
                    name: "fact".to_string(),
                    args: vec![lhs],
                };
                continue;
            }

            // Check for explicit infix operators.
            if let Some((op, l_bp, r_bp)) = self.peek().and_then(infix_binding_power) {
                if l_bp < min_bp {
                    break;
                }
                self.next();
                let rhs = self.parse_bp(r_bp)?;
                lhs = Expr::Binary {
                    op,
                    left: Box::new(lhs),
                    right: Box::new(rhs),
                };
                continue;
            }

            // Check for implicit multiplication (e.g. `2x`, `2(3+4)`, `(x+1)(x-1)`, `2\sqrt{3}`, `2|x|`).
            let can_implicit_pipe =
                !self.in_abs_bar && self.peek().is_some_and(|t| t.kind == TokenKind::Pipe);
            if self.peek().is_some_and(starts_implicit_mul) || can_implicit_pipe {
                let (l_bp, r_bp) = (3, 4); // Same precedence as `*`
                if l_bp < min_bp {
                    break;
                }
                let rhs = self.parse_bp(r_bp)?;
                lhs = Expr::Binary {
                    op: BinaryOp::Mul,
                    left: Box::new(lhs),
                    right: Box::new(rhs),
                };
                continue;
            }

            break;
        }

        Ok(lhs)
    }

    fn parse_prefix(&mut self) -> Result<Expr, MathError> {
        let tok = self.next().ok_or_else(|| MathError::ParseError {
            position: self.eof_pos,
            message: "expected expression".to_string(),
        })?;

        match tok.kind {
            TokenKind::Number(lit) => Ok(Expr::Literal(ExactValue::from_decimal_str(&lit)?)),
            TokenKind::Plus => {
                // Prefix `+` binds looser than `^` (bp 5 < 6).
                let expr = self.parse_bp(5)?;
                Ok(Expr::Unary {
                    op: UnaryOp::Pos,
                    expr: Box::new(expr),
                })
            }
            TokenKind::Minus => {
                // Prefix `-` binds looser than `^`, so `-2^2 == -(2^2) == -4`.
                let expr = self.parse_bp(5)?;
                Ok(Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(expr),
                })
            }
            TokenKind::LParen => {
                let inner = self.parse_bp(0)?;
                self.expect(TokenKind::RParen, "`)`")?;
                Ok(inner)
            }
            TokenKind::LBrace => {
                let inner = self.parse_bp(0)?;
                self.expect(TokenKind::RBrace, "`}`")?;
                Ok(inner)
            }
            TokenKind::Pipe => {
                let prev_abs = self.in_abs_bar;
                self.in_abs_bar = true;
                let inner = self.parse_bp(0)?;
                self.in_abs_bar = prev_abs;
                self.expect(TokenKind::Pipe, "`|`")?;
                Ok(Expr::Call {
                    name: "abs".to_string(),
                    args: vec![inner],
                })
            }
            TokenKind::SqrtSymbol => {
                let arg = self.parse_primary_or_group()?;
                Ok(Expr::Call {
                    name: "sqrt".to_string(),
                    args: vec![arg],
                })
            }
            TokenKind::LatexSqrt => {
                // Optional nth-root index: `\sqrt[3]{8}` -> `8^(1/3)`.
                let degree = if self.peek().is_some_and(|t| t.kind == TokenKind::LBracket) {
                    self.next();
                    let n = self.parse_bp(0)?;
                    self.expect(TokenKind::RBracket, "`]`")?;
                    Some(n)
                } else {
                    None
                };
                let arg = self.parse_braced_or_primary()?;
                if let Some(n) = degree {
                    Ok(Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(arg),
                        right: Box::new(Expr::Binary {
                            op: BinaryOp::Div,
                            left: Box::new(Expr::Literal(ExactValue::one())),
                            right: Box::new(n),
                        }),
                    })
                } else {
                    Ok(Expr::Call {
                        name: "sqrt".to_string(),
                        args: vec![arg],
                    })
                }
            }
            TokenKind::LatexFrac => {
                let num = self.parse_braced_or_primary()?;
                let den = self.parse_braced_or_primary()?;
                Ok(Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(num),
                    right: Box::new(den),
                })
            }
            TokenKind::LatexBegin => self.parse_latex_matrix(),
            TokenKind::LatexSum => self.parse_latex_series(false),
            TokenKind::LatexProd => self.parse_latex_series(true),
            TokenKind::Ident(name) => {
                // Arbitrary-base logarithm: `\log_{a}(b)`, `\log_a(b)`, `\log_a b`, `log_2(8)`, `log_{2}(x + 1)`.
                if name == "log" && self.peek().is_some_and(|t| t.kind == TokenKind::Underscore) {
                    return self.parse_log_base();
                }
                let canonical = canonical_function_name(&name, self.peek().is_some_and(|t| t.kind == TokenKind::LParen));
                if let Some(fn_name) = canonical {
                    if self.peek().is_some_and(|t| t.kind == TokenKind::LParen) {
                        self.next(); // consume `(`
                        let mut args = Vec::new();
                        if !self.peek().is_some_and(|t| t.kind == TokenKind::RParen) {
                            loop {
                                args.push(self.parse_bp(0)?);
                                if self.peek().is_some_and(|t| t.kind == TokenKind::Comma) {
                                    self.next();
                                } else {
                                    break;
                                }
                            }
                        }
                        self.expect(TokenKind::RParen, "`)`")?;
                        Ok(Expr::Call {
                            name: fn_name.to_string(),
                            args,
                        })
                    } else if self.peek().is_some_and(starts_function_arg) {
                        // Support MathLive/LaTeX parenless calls such as `\sin x`, `\cos\pi`, `\ln 2`.
                        let arg = self.parse_primary_or_group()?;
                        Ok(Expr::Call {
                            name: fn_name.to_string(),
                            args: vec![arg],
                        })
                    } else {
                        Ok(Expr::Var(name))
                    }
                } else {
                    Ok(Expr::Var(name))
                }
            }
            other => Err(MathError::ParseError {
                position: tok.pos,
                message: format!("unexpected token `{other:?}`"),
            }),
        }
    }

    #[inline(never)]
    fn parse_log_base(&mut self) -> Result<Expr, MathError> {
        self.next(); // consume `_`
        let base = match self.peek().map(|t| &t.kind) {
            Some(TokenKind::LBrace) => {
                self.next();
                if self.peek().is_some_and(|t| t.kind == TokenKind::RBrace) {
                    return Err(MathError::ParseError {
                        position: self.current_pos(),
                        message: "basis logaritma tidak boleh kosong".to_string(),
                    });
                }
                let b = self.parse_bp(0)?;
                self.expect(TokenKind::RBrace, "`}`")?;
                b
            }
            Some(TokenKind::LParen) => {
                self.next();
                let b = self.parse_bp(0)?;
                self.expect(TokenKind::RParen, "`)`")?;
                b
            }
            Some(TokenKind::Number(_)) => {
                if let Some(Token {
                    kind: TokenKind::Number(lit),
                    ..
                }) = self.next()
                {
                    Expr::Literal(ExactValue::from_decimal_str(&lit)?)
                } else {
                    unreachable!()
                }
            }
            Some(TokenKind::Ident(_)) => {
                if let Some(Token {
                    kind: TokenKind::Ident(var_name),
                    ..
                }) = self.next()
                {
                    Expr::Var(var_name)
                } else {
                    unreachable!()
                }
            }
            _ => {
                return Err(MathError::ParseError {
                    position: self.current_pos(),
                    message: "basis logaritma tidak valid (contoh: \\log_{2}(8))".to_string(),
                });
            }
        };
        let arg = if self.peek().is_some_and(|t| t.kind == TokenKind::LParen) {
            self.next();
            if self.peek().is_some_and(|t| t.kind == TokenKind::RParen) {
                return Err(MathError::ParseError {
                    position: self.current_pos(),
                    message: "numerus logaritma tidak boleh kosong".to_string(),
                });
            }
            let a = self.parse_bp(0)?;
            self.expect(TokenKind::RParen, "`)`")?;
            a
        } else if self.peek().is_some_and(starts_function_arg) {
            self.parse_primary_or_group()?
        } else {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: "logaritma berbasis memerlukan numerus (contoh: \\log_{2}(8))".to_string(),
            });
        };
        Ok(Expr::Call {
            name: "log_base".to_string(),
            args: vec![base, arg],
        })
    }

    fn parse_latex_matrix(&mut self) -> Result<Expr, MathError> {
        self.expect(TokenKind::LBrace, "`{`")?;
        let env_name = match self.next() {
            Some(Token {
                kind: TokenKind::Ident(name),
                ..
            }) => name,
            Some(tok) => {
                return Err(MathError::ParseError {
                    position: tok.pos,
                    message: "expected matrix environment name (e.g. pmatrix, bmatrix)".to_string(),
                });
            }
            None => {
                return Err(MathError::ParseError {
                    position: self.eof_pos,
                    message: "unexpected end after \\begin{".to_string(),
                });
            }
        };
        self.expect(TokenKind::RBrace, "`}`")?;

        let is_det = matches!(env_name.as_str(), "vmatrix" | "Vmatrix");
        if !matches!(
            env_name.as_str(),
            "pmatrix" | "bmatrix" | "Bmatrix" | "vmatrix" | "Vmatrix" | "matrix" | "smallmatrix"
        ) {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: format!("environment LaTeX tidak didukung: `{env_name}`"),
            });
        }

        let mut rows: Vec<Vec<Expr>> = Vec::new();
        let mut current_row: Vec<Expr> = Vec::new();

        loop {
            if self.peek().is_some_and(|t| t.kind == TokenKind::LatexEnd) {
                if !current_row.is_empty() {
                    rows.push(current_row);
                }
                break;
            }
            current_row.push(self.parse_bp(0)?);

            match self.peek().map(|t| &t.kind) {
                Some(TokenKind::Ampersand) => {
                    self.next();
                }
                Some(TokenKind::RowSep) => {
                    self.next();
                    rows.push(std::mem::take(&mut current_row));
                }
                Some(TokenKind::LatexEnd) => {
                    rows.push(current_row);
                    break;
                }
                Some(other) => {
                    return Err(MathError::ParseError {
                        position: self.current_pos(),
                        message: format!("unexpected token `{other:?}` inside matrix"),
                    });
                }
                None => {
                    return Err(MathError::ParseError {
                        position: self.eof_pos,
                        message: "missing \\end{...} for matrix".to_string(),
                    });
                }
            }
        }

        self.expect(TokenKind::LatexEnd, "`\\end`")?;
        self.expect(TokenKind::LBrace, "`{`")?;
        let end_name = match self.next() {
            Some(Token {
                kind: TokenKind::Ident(name),
                ..
            }) => name,
            _ => {
                return Err(MathError::ParseError {
                    position: self.current_pos(),
                    message: "expected closing environment name".to_string(),
                });
            }
        };
        self.expect(TokenKind::RBrace, "`}`")?;
        if end_name != env_name {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: format!("mismatched \\begin{{{env_name}}} and \\end{{{end_name}}}"),
            });
        }

        let mat_expr = Expr::Matrix(rows);
        if is_det {
            Ok(Expr::Call {
                name: "det".to_string(),
                args: vec![mat_expr],
            })
        } else {
            Ok(mat_expr)
        }
    }

    fn parse_latex_series(&mut self, is_product: bool) -> Result<Expr, MathError> {
        let mut lower: Option<(String, Expr)> = None;
        let mut upper: Option<Expr> = None;

        for _ in 0..2 {
            match self.peek().map(|t| &t.kind) {
                Some(TokenKind::Underscore) => {
                    self.next();
                    let has_brace = self.peek().is_some_and(|t| t.kind == TokenKind::LBrace);
                    if has_brace {
                        self.next();
                    }
                    let var = match self.next() {
                        Some(Token {
                            kind: TokenKind::Ident(v),
                            ..
                        }) => v,
                        _ => {
                            return Err(MathError::ParseError {
                                position: self.current_pos(),
                                message: "Variabel indeks deret harus berupa huruf (misal i=1)"
                                    .to_string(),
                            });
                        }
                    };
                    self.expect(TokenKind::Equals, "`=`")?;
                    let start = self.parse_bp(0)?;
                    if has_brace {
                        self.expect(TokenKind::RBrace, "`}`")?;
                    }
                    lower = Some((var, start));
                }
                Some(TokenKind::Caret) => {
                    self.next();
                    upper = Some(self.parse_braced_or_primary()?);
                }
                _ => break,
            }
        }

        let Some((var, start)) = lower else {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: "Deret memerlukan batas bawah (misal _{i=1})".to_string(),
            });
        };
        let Some(end) = upper else {
            return Err(MathError::ParseError {
                position: self.current_pos(),
                message: "Deret memerlukan batas atas (misal ^{5})".to_string(),
            });
        };

        let body = self.parse_bp(3)?;
        Ok(Expr::Series {
            is_product,
            var,
            start: Box::new(start),
            end: Box::new(end),
            body: Box::new(body),
        })
    }

    fn parse_braced_or_primary(&mut self) -> Result<Expr, MathError> {
        if self.peek().is_some_and(|t| t.kind == TokenKind::LBrace) {
            self.next();
            let expr = self.parse_bp(0)?;
            self.expect(TokenKind::RBrace, "`}`")?;
            Ok(expr)
        } else {
            self.parse_primary_or_group()
        }
    }

    fn parse_primary_or_group(&mut self) -> Result<Expr, MathError> {
        match self.peek().map(|t| &t.kind) {
            Some(TokenKind::LParen) => {
                self.next();
                let expr = self.parse_bp(0)?;
                self.expect(TokenKind::RParen, "`)`")?;
                Ok(expr)
            }
            Some(TokenKind::LBrace) => {
                self.next();
                let expr = self.parse_bp(0)?;
                self.expect(TokenKind::RBrace, "`}`")?;
                Ok(expr)
            }
            Some(_) => self.parse_bp(7),
            None => Err(MathError::ParseError {
                position: self.current_pos(),
                message: "expected operand".to_string(),
            }),
        }
    }
}

fn canonical_function_name(name: &str, followed_by_lparen: bool) -> Option<&'static str> {
    match name {
        "sqrt" => Some("sqrt"),
        "cbrt" => Some("cbrt"),
        "root" if followed_by_lparen => Some("root"),
        "abs" => Some("abs"),
        "det" => Some("det"),
        "transpose" => Some("transpose"),
        "inv" => Some("inv"),
        "sin" => Some("sin"),
        "cos" => Some("cos"),
        "tan" => Some("tan"),
        "sec" => Some("sec"),
        "csc" => Some("csc"),
        "cot" => Some("cot"),
        "asin" => Some("asin"),
        "acos" => Some("acos"),
        "atan" => Some("atan"),
        "ln" => Some("ln"),
        "log" => Some("log"),
        "log10" => Some("log10"),
        "log_base" => Some("log_base"),
        "exp" => Some("exp"),
        "floor" => Some("floor"),
        "ceil" => Some("ceil"),
        "fact" => Some("fact"),
        "npr" => Some("npr"),
        "ncr" => Some("ncr"),
        "gcd" => Some("gcd"),
        "egcd" => Some("egcd"),
        "lcm" => Some("lcm"),
        "modinv" => Some("modinv"),
        _ if followed_by_lparen => match name.to_ascii_lowercase().as_str() {
            "ncr" => Some("ncr"),
            "npr" => Some("npr"),
            "gcd" | "fpb" => Some("gcd"),
            "lcm" | "kpk" => Some("lcm"),
            "fact" => Some("fact"),
            _ => None,
        },
        _ => None,
    }
}

fn infix_binding_power(tok: &Token) -> Option<(BinaryOp, u8, u8)> {
    match tok.kind {
        TokenKind::Plus => Some((BinaryOp::Add, 1, 2)),
        TokenKind::Minus => Some((BinaryOp::Sub, 1, 2)),
        TokenKind::Star => Some((BinaryOp::Mul, 3, 4)),
        TokenKind::Slash => Some((BinaryOp::Div, 3, 4)),
        // Right-associative: `l_bp > r_bp` -> `2^3^2 == 2^(3^2)`.
        TokenKind::Caret => Some((BinaryOp::Pow, 7, 6)),
        _ => None,
    }
}

fn is_nonneg_numeric_or_frac_lhs(expr: &Expr) -> bool {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => *r >= RBig::ZERO,
        Expr::Literal(ExactValue::Decimal(d)) => !d.to_string().starts_with('-'),
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            matches!(left.as_ref(), Expr::Literal(ExactValue::Rational(n)) if *n >= RBig::ZERO)
                && matches!(right.as_ref(), Expr::Literal(ExactValue::Rational(d)) if *d > RBig::ZERO)
        }
        _ => false,
    }
}

fn is_implicit_mul_safe_rhs(expr: &Expr) -> bool {
    match expr {
        Expr::Var(_) => true,
        Expr::Call { name, args } => {
            if name == "fact" {
                !matches!(args.first(), Some(Expr::Literal(_)))
            } else {
                true
            }
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } => true,
        Expr::Binary {
            op: BinaryOp::Pow,
            left: base,
            ..
        } => match base.as_ref() {
            Expr::Literal(_) | Expr::Matrix(_) | Expr::Series { .. } => false,
            Expr::Var(_) | Expr::Unary { .. } | Expr::Binary { .. } => true,
            Expr::Call { name, args } => {
                if name == "fact" {
                    !matches!(args.first(), Some(Expr::Literal(_)))
                } else {
                    true
                }
            }
        },
        Expr::Binary {
            op: BinaryOp::Mul,
            left: rl,
            ..
        } => is_implicit_mul_safe_rhs(rl),
        _ => false,
    }
}

fn is_paren_group_rhs(expr: &Expr) -> bool {
    match expr {
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } => true,
        Expr::Binary {
            op: BinaryOp::Pow,
            left: base,
            ..
        } => matches!(
            base.as_ref(),
            Expr::Binary {
                op: BinaryOp::Add | BinaryOp::Sub,
                ..
            }
        ),
        _ => false,
    }
}

fn is_var_term_lhs_safe_before_paren(expr: &Expr) -> bool {
    match expr {
        Expr::Var(name) => canonical_function_name(name, true).is_none(),
        Expr::Binary {
            op: BinaryOp::Pow,
            left: base,
            ..
        } => matches!(base.as_ref(), Expr::Var(_)),
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => is_nonneg_numeric_or_frac_lhs(left) && is_var_term_lhs_safe_before_paren(right),
        _ => false,
    }
}

fn is_paren_group_lhs(expr: &Expr) -> bool {
    matches!(
        expr,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        }
    )
}

fn is_exp_e_rhs(expr: &Expr) -> bool {
    matches!(
        expr,
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            ..
        } if matches!(left.as_ref(), Expr::Var(v) if v == "e")
    )
}

fn is_non_e_var_term_lhs(expr: &Expr) -> bool {
    match expr {
        Expr::Var(name) => name != "e" && canonical_function_name(name, false).is_none(),
        Expr::Binary {
            op: BinaryOp::Pow,
            left: base,
            ..
        } => matches!(base.as_ref(), Expr::Var(v) if v != "e"),
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => is_nonneg_numeric_or_frac_lhs(left) && is_non_e_var_term_lhs(right),
        _ => false,
    }
}

fn mul_latex_separator(
    left: &Expr,
    right: &Expr,
    parent_prec: u8,
    is_right_child: bool,
) -> &'static str {
    if parent_prec == 2 && is_right_child {
        return r" \cdot ";
    }
    if (is_nonneg_numeric_or_frac_lhs(left) && is_implicit_mul_safe_rhs(right))
        || (is_var_term_lhs_safe_before_paren(left) && is_paren_group_rhs(right))
        || (is_paren_group_lhs(left) && is_exp_e_rhs(right))
    {
        return "";
    }
    if is_non_e_var_term_lhs(left) && is_exp_e_rhs(right) {
        return " ";
    }
    r" \cdot "
}

fn starts_implicit_mul(tok: &Token) -> bool {
    matches!(
        tok.kind,
        TokenKind::LParen
            | TokenKind::Ident(_)
            | TokenKind::SqrtSymbol
            | TokenKind::LatexSqrt
            | TokenKind::LatexFrac
            | TokenKind::LatexBegin
            | TokenKind::LatexSum
            | TokenKind::LatexProd
    )
}

fn starts_function_arg(tok: &Token) -> bool {
    matches!(
        tok.kind,
        TokenKind::Number(_)
            | TokenKind::Ident(_)
            | TokenKind::LBrace
            | TokenKind::SqrtSymbol
            | TokenKind::LatexSqrt
            | TokenKind::LatexFrac
            | TokenKind::LatexBegin
            | TokenKind::Pipe
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn evaluates_precedence_and_right_associative_power() {
        assert_eq!(eval_str("2 + 3 * 4").unwrap(), ExactValue::from_int(14));
        assert_eq!(eval_str("2^3^2").unwrap(), ExactValue::from_int(512));
        assert_eq!(eval_str("-2^2").unwrap(), ExactValue::from_int(-4));
        assert_eq!(eval_str("(-2)^2").unwrap(), ExactValue::from_int(4));
    }

    #[test]
    fn parses_mathlive_latex_and_implicit_multiplication() {
        let v = eval_str(r"\frac{2}{3} + \frac{1}{6}").unwrap();
        assert_eq!(v, ExactValue::from_ratio(5, 6).unwrap());

        let r = eval_str(r"2\sqrt{3} + \sqrt{12}").unwrap();
        assert_eq!(r.to_string(), "4√3");

        let unicode = eval_str("√13 × √13").unwrap();
        assert_eq!(unicode, ExactValue::from_int(13));

        let grouped = eval_str(r"\left(1 + \sqrt{2}\right)^2").unwrap();
        assert_eq!(grouped.to_string(), "3 + 2√2");
    }

    #[test]
    fn evaluates_variables_and_tracks_dependencies() {
        let expr = parse_expr("2x + 3y").unwrap();
        let vars: Vec<String> = expr.referenced_vars().into_iter().collect();
        assert_eq!(vars, vec!["x".to_string(), "y".to_string()]);

        let mut env = BTreeMap::new();
        env.insert("x".to_string(), ExactValue::from_ratio(1, 2).unwrap());
        env.insert("y".to_string(), ExactValue::from_int(4));
        assert_eq!(expr.eval(&env).unwrap(), ExactValue::from_int(13));
    }

    #[test]
    fn reports_parse_and_runtime_errors_cleanly() {
        assert!(matches!(
            parse_expr("2 + * 3"),
            Err(MathError::ParseError { .. })
        ));
        assert_eq!(
            eval_str("1 / (3 - 3)"),
            Err(MathError::DivisionByZero)
        );
        assert_eq!(
            eval_str("sqrt(-9)"),
            Err(MathError::NegativeSqrt)
        );
        assert_eq!(
            eval_str("x + 1"),
            Err(MathError::UndefinedVariable("x".to_string()))
        );
    }

    #[test]
    fn evaluates_exact_sigma_product_greek_vars_and_function_wraps() {
        // Exact finite summation: sum_{i=1}^{5} i^2 = 1 + 4 + 9 + 16 + 25 = 55.
        assert_eq!(
            eval_str(r"\sum_{i=1}^{5} i^2").unwrap(),
            ExactValue::from_int(55)
        );
        // Reversed superscript/subscript order & rational body: sum^{4}_{k=1} 1/k = 25/12.
        assert_eq!(
            eval_str(r"\sum^{4}_{k=1} \frac{1}{k}").unwrap(),
            ExactValue::from_ratio(25, 12).unwrap()
        );
        // Exact product: prod_{k=1}^{5} k = 5! = 120.
        assert_eq!(
            eval_str(r"\prod_{k=1}^{5} k").unwrap(),
            ExactValue::from_int(120)
        );
        // Bound index `i` is NOT treated as an external dependency, while `a` is.
        let s_ast = parse_expr(r"\sum_{i=1}^{3} (a * i)").unwrap();
        let vars: Vec<String> = s_ast.referenced_vars().into_iter().collect();
        assert_eq!(vars, vec!["a".to_string()]);
        // Top-level equation splitter ignores `=` inside `_{i=1}`.
        assert!(split_top_level_equation(r"\sum_{i=1}^{5} i^2").is_none());
        assert!(split_top_level_equation(r"\sum_{i=1}^{5} i = 15").is_some());
        // Greek variable & function wrap transforms.
        let g = parse_expr(r"2\theta + \alpha").unwrap();
        assert_eq!(g.to_latex(), r"2\theta + \alpha");
        assert_eq!(
            apply_transform_at_path("x + 1", "L", CardTransform::Sin).unwrap(),
            "sin(x) + 1"
        );

        // Precision atom replacement (double-click specific number in equation / matrix / series).
        let eq_atoms = list_editable_atoms("20 + x + 10 = 90");
        assert_eq!(eq_atoms.get("E0LL").map(String::as_str), Some("20"));
        assert_eq!(eq_atoms.get("E1").map(String::as_str), Some("90"));
        assert_eq!(
            replace_node_at_path("20 + x + 10 = 90", "E0LL", "35").unwrap(),
            "35 + x + 10 = 90"
        );
        let mat_src = r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}";
        assert_eq!(
            replace_node_at_path(mat_src, "M1_0", "9").unwrap(),
            r"\begin{pmatrix}1 & 2 \\ 9 & 4\end{pmatrix}"
        );
        let inter = expr_str_to_interactive_latex("20 + x = 90");
        assert!(inter.contains(r"\htmlData{path=E0L}{20}"));
        assert!(inter.contains(r"\htmlData{path=E1}{90}"));

        // Exact special trig angles & log identities (no 0.9999999999... drift!).
        let trig_id = eval_str(r"sin(\pi / 6)^2 + cos(\pi / 6)^2").unwrap();
        assert_eq!(trig_id, ExactValue::one());
        assert!(trig_id.is_exact());
        assert_eq!(eval_str(r"ln(e^3)").unwrap(), ExactValue::from_int(3));
        assert_eq!(eval_str(r"log(1000) + log(10)").unwrap(), ExactValue::from_int(4));
    }

    #[test]
    fn evaluates_exact_degree_mode_trig_and_inverse_trig_without_affecting_calculus() {
        with_angle_unit(AngleUnit::Deg, || {
            assert_eq!(eval_str("sin(30)").unwrap(), ExactValue::from_ratio(1, 2).unwrap());
            assert_eq!(eval_str("cos(60)").unwrap(), ExactValue::from_ratio(1, 2).unwrap());
            assert_eq!(eval_str("tan(45)").unwrap(), ExactValue::one());
            assert_eq!(eval_str("sin(30)^2 + cos(30)^2").unwrap(), ExactValue::one());
            assert_eq!(eval_str("cos(180)").unwrap(), ExactValue::from_int(-1));
            assert!(matches!(eval_str("tan(90)"), Err(MathError::DivisionByZero)));

            // Exact inverse trig in degrees!
            assert_eq!(eval_str("asin(1/2)").unwrap(), ExactValue::from_int(30));
            assert_eq!(eval_str("acos(1/2)").unwrap(), ExactValue::from_int(60));
            assert_eq!(eval_str("atan(1)").unwrap(), ExactValue::from_int(45));
            assert_eq!(eval_str("acos(-1)").unwrap(), ExactValue::from_int(180));
            assert_eq!(eval_str("asin(sqrt(2)/2)").unwrap(), ExactValue::from_int(45));

            // Symbolic calculus stays exact in radians even while board is in DEG mode!
            let int_res = crate::calculus::eval_calculus_str(
                r"\int_{0}^{\pi} sin(x) dx",
                &BTreeMap::new(),
            )
            .unwrap();
            assert_eq!(int_res.display, "2");
        });
        // Restored back to Rad after scope!
        assert_eq!(current_angle_unit(), AngleUnit::Rad);
    }

    #[test]
    fn evaluates_exact_percent_operator_plain_and_latex() {
        assert_eq!(eval_str("50%").unwrap(), ExactValue::from_ratio(1, 2).unwrap());
        assert_eq!(eval_str(r"50\%").unwrap(), ExactValue::from_ratio(1, 2).unwrap());
        assert_eq!(eval_str("200 * 15%").unwrap(), ExactValue::from_int(30));
        assert_eq!(eval_str("200 * (1 - 25%)").unwrap(), ExactValue::from_int(150));
        assert_eq!(eval_str("-50%").unwrap(), ExactValue::from_ratio(-1, 2).unwrap());
        assert_eq!(eval_str("(10 + 5)%").unwrap(), ExactValue::from_ratio(3, 20).unwrap());
        assert_eq!(eval_str("50%(200)").unwrap(), ExactValue::from_int(100));
        assert_eq!(
            apply_transform_str("25", CardTransform::Percent).unwrap(),
            "25 / 100"
        );
    }

    #[test]
    fn parses_mathlive_mobile_tex_shorthand_frac_and_sqrt() {
        assert_eq!(
            eval_str(r"\frac96\cdot\frac76").unwrap(),
            ExactValue::from_ratio(7, 4).unwrap()
        );
        assert_eq!(
            eval_str(r"\frac96\cdot\frac66").unwrap(),
            ExactValue::from_ratio(3, 2).unwrap()
        );
        assert_eq!(eval_str(r"\frac1{12} + \frac{11}{12}").unwrap(), ExactValue::one());
        assert_eq!(eval_str(r"\frac{12}3").unwrap(), ExactValue::from_int(4));
        assert_eq!(eval_str(r"\dfrac96").unwrap(), ExactValue::from_ratio(3, 2).unwrap());
        assert_eq!(eval_str(r"\sqrt9").unwrap(), ExactValue::from_int(3));
        assert_eq!(eval_str(r"\sqrt[3]8").unwrap(), ExactValue::from_int(2));
        assert_eq!(
            eval_str(r"\frac{\frac12}3").unwrap(),
            ExactValue::from_ratio(1, 6).unwrap()
        );
    }

    #[test]
    fn formats_textbook_implicit_mul_and_roundtrips() {
        let omit_cases = [
            ("6 * x", "6x"),
            ("3 * x^2", "3x^{2}"),
            (r"2 * \theta", r"2\theta"),
            ("2 * sin(x)", r"2\operatorname{sin}\left(x\right)"),
            ("2 * (x + 1)", r"2\left(x + 1\right)"),
            ("2 * sqrt(x)", r"2\sqrt{x}"),
            ("(1 / 2) * x", r"\frac{1}{2}x"),
            ("2 * x * (x - 2)", r"2x\left(x - 2\right)"),
            ("x * (x - 2)", r"x\left(x - 2\right)"),
            ("3 * x^2 * (x + 1)", r"3x^{2}\left(x + 1\right)"),
            ("2 * x * (x - 2)^2", r"2x\left(x - 2\right)^{2}"),
            ("x * e^(3 * x)", r"x e^{3x}"),
            ("(1 / 3) * x * e^(3 * x)", r"\frac{1}{3}x e^{3x}"),
            ("((1 / 3) * x - 1 / 9) * e^(3 * x)", r"\left(\frac{1}{3}x - \frac{1}{9}\right)e^{3x}"),
        ];
        for (src, expected_latex) in omit_cases {
            let ast = parse_expr(src).unwrap();
            let latex = ast.to_latex();
            assert_eq!(latex, expected_latex, "implicit mul mismatch for `{src}`");
            let reparsed = parse_expr(&latex).unwrap_or_else(|e| {
                panic!("roundtrip parse failed for `{src}` -> `{latex}`: {e}")
            });
            assert_eq!(
                reparsed.to_latex(),
                latex,
                "roundtrip LaTeX mismatch for `{src}`"
            );
        }

        let keep_dot_cases = [
            ("3 * 4", r"3 \cdot 4"),
            ("(1 / 2) * 4", r"\frac{1}{2} \cdot 4"),
            ("x * 4", r"x \cdot 4"),
            ("2 * (-x)", r"2 \cdot -x"),
            ("2 * 3^2", r"2 \cdot 3^{2}"),
            ("2 * 5!", r"2 \cdot 5!"),
        ];
        for (src, expected_latex) in keep_dot_cases {
            let ast = parse_expr(src).unwrap();
            let latex = ast.to_latex();
            assert_eq!(latex, expected_latex, "explicit cdot mismatch for `{src}`");
            let reparsed = parse_expr(&latex).unwrap_or_else(|e| {
                panic!("roundtrip parse failed for `{src}` -> `{latex}`: {e}")
            });
            assert_eq!(
                reparsed.to_latex(),
                latex,
                "roundtrip LaTeX mismatch for `{src}`"
            );
        }
    }

    #[test]
    fn formats_det_of_matrix_without_double_parens_and_roundtrips() {
        let src = r"det(\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix})";
        let ast = parse_expr(src).unwrap();
        let latex = ast.to_latex();
        assert!(
            !latex.contains(r"\det\left(\begin{pmatrix}"),
            "det(Matrix) must not emit double parens det((...)): {latex}"
        );
        assert!(
            latex.starts_with(r"\det \begin{pmatrix}"),
            "expected clean \\det \\begin{{pmatrix}}..., got: {latex}"
        );
        let reparsed = parse_expr(&latex).unwrap_or_else(|e| {
            panic!("roundtrip parse failed for `{latex}`: {e}")
        });
        assert_eq!(reparsed.to_latex(), latex);
        assert_eq!(
            reparsed.eval(&BTreeMap::new()).unwrap(),
            ExactValue::from_int(25)
        );
    }

    #[test]
    fn parses_roundtrips_and_evaluates_log_base_exact_and_domain_errors() {
        // Parse variants (LaTeX & plain text, braced & unbraced, parenless & parenthesized)
        for src in [
            r"\log_{2}(8)",
            r"\log_2(8)",
            r"\log_2 8",
            r"\log_{2} 8",
            "log_2(8)",
            "log_{2}(8)",
            "log_base(2, 8)",
        ] {
            let ast = parse_expr(src).unwrap_or_else(|e| panic!("failed to parse `{src}`: {e}"));
            assert_eq!(
                ast.eval(&BTreeMap::new()).unwrap(),
                ExactValue::from_int(3),
                "unexpected value for `{src}`"
            );
            let latex = ast.to_latex();
            assert_eq!(latex, r"\log_{2}\left(8\right)");
            let reparsed = parse_expr(&latex).unwrap();
            assert_eq!(reparsed, ast, "roundtrip mismatch for `{src}`");
        }

        // Exact rational logarithms
        assert_eq!(eval_str(r"\log_4(8)").unwrap(), ExactValue::from_ratio(3, 2).unwrap());
        assert_eq!(eval_str(r"\log_2(\frac{1}{8})").unwrap(), ExactValue::from_int(-3));
        assert_eq!(eval_str("log_9(3)").unwrap(), ExactValue::from_ratio(1, 2).unwrap());
        assert_eq!(eval_str("log_7(1)").unwrap(), ExactValue::zero());
        assert_eq!(eval_str("log_5(5)").unwrap(), ExactValue::one());
        assert_eq!(
            eval_str(r"\log_{\frac{2}{3}}\left(\frac{9}{4}\right)").unwrap(),
            ExactValue::from_int(-2)
        );

        // Symbolic arg + plain text + roundtrip
        let sym = parse_expr("log_{2}(x + 1)").unwrap();
        assert_eq!(sym.to_latex(), r"\log_{2}\left(x + 1\right)");
        assert_eq!(parse_expr(&sym.to_latex()).unwrap(), sym);
        assert_eq!(parse_expr(&sym.to_plain_string()).unwrap(), sym);

        let parenless_sym = parse_expr(r"\log_2 x").unwrap();
        assert_eq!(parenless_sym.to_latex(), r"\log_{2}\left(x\right)");
        assert!((parenless_sym.eval_f64("x", 16.0, &BTreeMap::new()) - 4.0).abs() < 1e-12);
        assert!(parenless_sym.eval_f64("x", -1.0, &BTreeMap::new()).is_nan());

        // Irrational fallback via change of base
        let irr = eval_str("log_2(3)").unwrap().to_f64();
        assert!((irr - 3.0_f64.ln() / 2.0_f64.ln()).abs() < 1e-9);

        // Existing log(x) and ln(x) stay intact
        assert_eq!(eval_str("log(100)").unwrap(), ExactValue::from_int(2));
        assert_eq!(eval_str("ln(e)").unwrap(), ExactValue::one());

        // Domain errors (0 panic)
        for bad in [
            "log_1(8)",
            "log_0(8)",
            r"\log_{-2}(8)",
            "log_2(0)",
            "log_2(-4)",
        ] {
            assert!(eval_str(bad).is_err(), "expected domain error for `{bad}`");
        }

        // Malformed syntax (0 panic)
        for malformed in [r"\log_", r"\log_{}(8)", r"\log_2()"] {
            assert!(
                parse_expr(malformed).is_err(),
                "expected parse error for `{malformed}`"
            );
        }
    }

    #[test]
    fn parses_roundtrips_and_evaluates_sec_csc_cot_exact_and_asymptotes() {
        // Must NOT split `sec`/`csc`/`cot` into implicit product of letters
        let s_ast = parse_expr("2sec(x) + csc(x) - cot(x)").unwrap();
        assert_eq!(
            s_ast.to_latex(),
            r"2\sec\left(x\right) + \csc\left(x\right) - \cot\left(x\right)"
        );
        assert_eq!(parse_expr(&s_ast.to_latex()).unwrap(), s_ast);

        // Exact special angles in Degree mode
        with_angle_unit(AngleUnit::Deg, || {
            assert_eq!(eval_str("sec(60)").unwrap(), ExactValue::from_int(2));
            assert_eq!(eval_str(r"\csc(30)").unwrap(), ExactValue::from_int(2));
            assert_eq!(eval_str(r"\cot(45)").unwrap(), ExactValue::one());
            assert_eq!(eval_str("sec(0)").unwrap(), ExactValue::one());

            let sec30 = eval_str("sec(30)").unwrap();
            assert_eq!(sec30.to_latex(), r"\frac{2\sqrt{3}}{3}");
            assert!(sec30.is_exact());

            // Asymptotes return clean domain errors (never panic, never Infinity)
            assert!(eval_str("sec(90)").is_err());
            assert!(eval_str("csc(0)").is_err());
            assert!(eval_str("cot(0)").is_err());
            assert!(parse_expr("sec(x)").unwrap().eval_f64("x", 90.0, &BTreeMap::new()).is_nan());
            assert!(parse_expr("csc(x)").unwrap().eval_f64("x", 0.0, &BTreeMap::new()).is_nan());
            assert!(parse_expr("cot(x)").unwrap().eval_f64("x", 0.0, &BTreeMap::new()).is_nan());
        });

        // Exact special angles in Radian mode
        with_angle_unit(AngleUnit::Rad, || {
            assert_eq!(eval_str(r"\sec(\pi/3)").unwrap(), ExactValue::from_int(2));
            assert_eq!(eval_str(r"\csc(\pi/6)").unwrap(), ExactValue::from_int(2));
            assert_eq!(eval_str(r"\cot(\pi/4)").unwrap(), ExactValue::one());
            assert!(eval_str(r"\sec(\pi/2)").is_err());
            assert!(eval_str(r"\csc(0)").is_err());
            assert!(eval_str(r"\cot(\pi)").is_err());
        });

        // Empty args fail cleanly
        assert!(eval_str("sec()").is_err());
        assert!(eval_str("csc()").is_err());
        assert!(eval_str("cot()").is_err());
    }
}
