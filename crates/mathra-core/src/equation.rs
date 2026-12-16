use std::collections::{BTreeMap, BTreeSet};

use dashu::base::{Gcd, UnsignedAbs};
use dashu::integer::IBig;
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, Expr, UnaryOp, has_unfilled_placeholder, parse_expr,
    sanitize_latex_decorations, split_top_level_equation,
};
use crate::inequality::is_inequality_str;
use crate::ode_num::is_ode_str;
use crate::plotter::find_roots;
use crate::steps::{
    LinearEquationTrace, LinearSolution, LinearStep, LinearStepKind, solve_linear_equation,
};
use crate::system::{LinearEqRow, is_system_str};

/// Result of solving a full equation string `LHS = RHS`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum EquationOutcome {
    /// Both sides contain no unknown variables (e.g. `10 + 10 = 20`).
    TruthCheck {
        lhs: ExactValue,
        rhs: ExactValue,
        is_true: bool,
    },
    /// Degree-1 linear equation solved with full *pindah ruas* step trace.
    Linear { trace: LinearEquationTrace },
    /// Degree-2 quadratic equation solved exactly via quadratic formula (`ExactValue` radicals).
    Quadratic {
        variable: String,
        a: ExactValue,
        b: ExactValue,
        c: ExactValue,
        discriminant: ExactValue,
        roots: Vec<ExactValue>,
        steps: Vec<LinearStep>,
    },
    /// Degree-3 or degree-4 polynomial equation factored via Rational Root Theorem + Horner deflation.
    Polynomial {
        variable: String,
        coeffs: Vec<ExactValue>,
        roots: Vec<ExactValue>,
        factored_latex: String,
        steps: Vec<LinearStep>,
    },
    /// Single linear equation with 2+ unknowns (e.g. `2x + y = 10`), valid as a relation
    /// that can be isolated or combined with another equation into a system (SPLDV/SPLTV).
    LinearRelation {
        vars: Vec<String>,
        simplified_latex: String,
    },
    /// Higher-degree or transcendental equation solved numerically via Brent + Golden-Section.
    NumericRoots { variable: String, roots: Vec<f64> },
    /// Periodic family of exact solutions (e.g. trigonometric equations such as
    /// `sin(x) = 1/2` -> `x = 30^\circ + k \cdot 360^\circ` or `x = 150^\circ + k \cdot 360^\circ`).
    Periodic {
        variable: String,
        principal_roots: Vec<ExactValue>,
        principal_latex: Vec<String>,
        period_latex: String,
        angle_unit: AngleUnit,
        steps: Vec<LinearStep>,
    },
}

/// Explicit algebraic domain constraint extracted from an expression AST
/// (for extraneous-root filtering in logarithmic, rational, and radical equations).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum DomainConstraint {
    /// Logarithm numerus must be strictly positive: `expr > 0`.
    NumerusPositive { expr: Expr },
    /// Logarithm base must be strictly positive and not equal to 1: `expr > 0, expr != 1`.
    LogBaseValid { expr: Expr },
    /// Fraction denominator must be non-zero: `expr != 0`.
    DenominatorNonZero { expr: Expr },
    /// Even-root radicand must be non-negative: `expr >= 0`.
    RadicandNonNegative { expr: Expr },
}

impl DomainConstraint {
    /// Returns a KaTeX-strict LaTeX representation of this domain condition.
    #[must_use]
    pub fn condition_latex(&self) -> String {
        match self {
            Self::NumerusPositive { expr } => format!("{} > 0", expr.to_latex()),
            Self::LogBaseValid { expr } => {
                let t = expr.to_latex();
                format!(r"{t} > 0,\; {t} \neq 1")
            }
            Self::DenominatorNonZero { expr } => format!(r"{} \neq 0", expr.to_latex()),
            Self::RadicandNonNegative { expr } => format!(r"{} \ge 0", expr.to_latex()),
        }
    }

    /// Evaluates whether `candidate` for `var` satisfies this domain constraint.
    /// Returns `Ok(())` when valid, or `Err(reason)` with a KaTeX-strict inline-math explanation.
    pub fn check_value(
        &self,
        var: &str,
        candidate: &ExactValue,
        env: &BTreeMap<String, ExactValue>,
    ) -> Result<(), String> {
        let mut local = env.clone();
        local.insert(var.to_string(), candidate.clone());

        let expr = match self {
            Self::NumerusPositive { expr }
            | Self::LogBaseValid { expr }
            | Self::DenominatorNonZero { expr }
            | Self::RadicandNonNegative { expr } => expr,
        };

        let eval_res = expr.eval(&local);
        let Ok(val) = eval_res else {
            return Err(format!(
                "Ditolak karena syarat domain ${}$ tidak terdefinisi pada ${var} = {}$",
                self.condition_latex(),
                candidate.to_latex()
            ));
        };
        let val_f = val.to_f64();
        let val_tex = val.to_latex();

        match self {
            Self::NumerusPositive { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero() && !val.is_negative()
                } else {
                    val_f.is_finite() && val_f > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena syarat numerus ${} > 0$ tidak terpenuhi (bernilai ${val_tex}$)",
                        expr.to_latex()
                    ))
                }
            }
            Self::LogBaseValid { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero() && !val.is_negative() && val != ExactValue::one()
                } else {
                    val_f.is_finite() && val_f > 1e-12 && (val_f - 1.0).abs() > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    let t = expr.to_latex();
                    Err(format!(
                        "Ditolak karena syarat basis logaritma ${t} > 0$ dan ${t} \\neq 1$ tidak terpenuhi (bernilai ${val_tex}$)"
                    ))
                }
            }
            Self::DenominatorNonZero { expr } => {
                let ok = if val.is_exact() {
                    !val.is_zero()
                } else {
                    val_f.is_finite() && val_f.abs() > 1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena penyebut ${}$ bernilai $0$",
                        expr.to_latex()
                    ))
                }
            }
            Self::RadicandNonNegative { expr } => {
                let ok = if val.is_exact() {
                    !val.is_negative()
                } else {
                    val_f.is_finite() && val_f >= -1e-12
                };
                if ok {
                    Ok(())
                } else {
                    Err(format!(
                        "Ditolak karena isi akar ${} \\ge 0$ tidak terpenuhi (bernilai ${val_tex}$)",
                        expr.to_latex()
                    ))
                }
            }
        }
    }
}

/// Candidate root rejected as extraneous by a domain or equation plug-back check.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RejectedRoot {
    pub value: ExactValue,
    pub constraint: Option<DomainConstraint>,
    /// Natural-language explanation with inline `$...$` LaTeX (ready for `sub_steps`).
    pub reason: String,
    /// Pure KaTeX-strict LaTeX summary of the violated condition.
    pub condition_latex: String,
}

/// Partition of candidate roots into domain-valid roots and rejected extraneous roots.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DomainCheckResult {
    pub valid: Vec<ExactValue>,
    pub rejected: Vec<RejectedRoot>,
}

/// Walks `expr` and collects all explicit algebraic domain constraints that depend on `var`.
#[must_use]
pub fn collect_domain_constraints(expr: &Expr, var: &str) -> Vec<DomainConstraint> {
    fn push_unique(out: &mut Vec<DomainConstraint>, c: DomainConstraint) {
        if !out.contains(&c) {
            out.push(c);
        }
    }

    fn walk(expr: &Expr, var: &str, out: &mut Vec<DomainConstraint>) {
        match expr {
            Expr::Literal(_) | Expr::Var(_) => {}
            Expr::Unary { expr: inner, .. } => walk(inner, var, out),
            Expr::Binary { op, left, right } => {
                walk(left, var, out);
                walk(right, var, out);
                match op {
                    BinaryOp::Div => {
                        if right.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::DenominatorNonZero {
                                    expr: (**right).clone(),
                                },
                            );
                        }
                    }
                    BinaryOp::Pow => {
                        if left.referenced_vars().contains(var)
                            && let Ok(ExactValue::Rational(exp_r)) = right.eval(&BTreeMap::new())
                        {
                            if exp_r < RBig::ZERO {
                                push_unique(
                                    out,
                                    DomainConstraint::DenominatorNonZero {
                                        expr: (**left).clone(),
                                    },
                                );
                            }
                            if let Ok(den) = u64::try_from(exp_r.denominator().clone())
                                && den > 1
                                && den.is_multiple_of(2)
                            {
                                push_unique(
                                    out,
                                    DomainConstraint::RadicandNonNegative {
                                        expr: (**left).clone(),
                                    },
                                );
                            }
                        }
                    }
                    BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {}
                }
            }
            Expr::Call { name, args } => {
                for arg in args {
                    walk(arg, var, out);
                }
                match (name.as_str(), args.as_slice()) {
                    ("ln" | "log" | "log10", [arg]) if arg.referenced_vars().contains(var) => {
                        push_unique(
                            out,
                            DomainConstraint::NumerusPositive { expr: arg.clone() },
                        );
                    }
                    ("log_base", [base, arg]) => {
                        if base.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::LogBaseValid { expr: base.clone() },
                            );
                        }
                        if arg.referenced_vars().contains(var) {
                            push_unique(
                                out,
                                DomainConstraint::NumerusPositive { expr: arg.clone() },
                            );
                        }
                    }
                    ("sqrt", [arg]) if arg.referenced_vars().contains(var) => {
                        push_unique(
                            out,
                            DomainConstraint::RadicandNonNegative { expr: arg.clone() },
                        );
                    }
                    _ => {}
                }
            }
            Expr::Matrix(rows) => {
                for row in rows {
                    for cell in row {
                        walk(cell, var, out);
                    }
                }
            }
            Expr::Series {
                start, end, body, ..
            } => {
                walk(start, var, out);
                walk(end, var, out);
                walk(body, var, out);
            }
        }
    }

    let mut out = Vec::new();
    walk(expr, var, &mut out);
    out
}

/// Filters `candidates` against explicit `constraints`, partitioning into valid vs rejected roots.
#[must_use]
pub fn filter_roots_by_domain(
    candidates: &[ExactValue],
    constraints: &[DomainConstraint],
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> DomainCheckResult {
    let mut valid = Vec::new();
    let mut rejected = Vec::new();
    for cand in candidates {
        let mut failed: Option<RejectedRoot> = None;
        for c in constraints {
            if let Err(reason) = c.check_value(var, cand, env) {
                failed = Some(RejectedRoot {
                    value: cand.clone(),
                    constraint: Some(c.clone()),
                    reason,
                    condition_latex: c.condition_latex(),
                });
                break;
            }
        }
        if let Some(rej) = failed {
            rejected.push(rej);
        } else {
            valid.push(cand.clone());
        }
    }
    DomainCheckResult { valid, rejected }
}

/// Filters `candidates` against both explicit `constraints` and exact/numeric equation plug-back
/// (`lhs(r) == rhs(r)`), catching extraneous roots introduced by squaring (e.g. `\sqrt{2x+3} = x`).
#[must_use]
pub fn filter_roots_with_equation_check(
    candidates: &[ExactValue],
    lhs: &Expr,
    rhs: &Expr,
    constraints: &[DomainConstraint],
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> DomainCheckResult {
    let mut res = filter_roots_by_domain(candidates, constraints, var, env);
    let mut verified = Vec::with_capacity(res.valid.len());
    for cand in res.valid {
        let mut local = env.clone();
        local.insert(var.to_string(), cand.clone());
        match (lhs.eval(&local), rhs.eval(&local)) {
            (Ok(lv), Ok(rv)) => {
                let matches = if lv.is_exact() && rv.is_exact() {
                    lv == rv
                } else {
                    let lf = lv.to_f64();
                    let rf = rv.to_f64();
                    lf.is_finite() && rf.is_finite() && (lf - rf).abs() < 1e-9
                };
                if matches {
                    verified.push(cand);
                } else {
                    let lt = lv.to_latex();
                    let rt = rv.to_latex();
                    res.rejected.push(RejectedRoot {
                        value: cand,
                        constraint: None,
                        reason: format!(
                            "Ditolak saat uji balik ke persamaan asal (${lt} \\neq {rt}$)"
                        ),
                        condition_latex: format!(r"{lt} \neq {rt}"),
                    });
                }
            }
            _ => {
                let ct = cand.to_latex();
                res.rejected.push(RejectedRoot {
                    value: cand,
                    constraint: None,
                    reason: format!(
                        "Ditolak karena persamaan asal tidak terdefinisi pada ${var} = {ct}$"
                    ),
                    condition_latex: format!("{var} = {ct}"),
                });
            }
        }
    }
    DomainCheckResult {
        valid: verified,
        rejected: res.rejected,
    }
}

impl EquationOutcome {
    /// Human-readable short summary (e.g. `"x = 60"`, `"b = 10"`, `"x = 2, 3"`, `"Benar"`).
    #[must_use]
    pub fn display_summary(&self) -> String {
        match self {
            Self::TruthCheck { lhs, rhs, is_true } => {
                if *is_true {
                    format!("Benar ({lhs} = {rhs})")
                } else {
                    format!("Salah ({lhs} ≠ {rhs})")
                }
            }
            Self::Linear { trace } => match &trace.solution {
                LinearSolution::Unique(v) => format!("{} = {v}", trace.variable),
                LinearSolution::NoSolution => "Tidak ada solusi".to_string(),
                LinearSolution::InfiniteSolutions => "Solusi tak hingga".to_string(),
            },
            Self::Quadratic {
                variable, roots, ..
            } => {
                if roots.is_empty() {
                    "Tidak ada akar real".to_string()
                } else if roots.len() == 1 {
                    format!("{variable} = {}", roots[0])
                } else {
                    format!("{variable}₁ = {}, {variable}₂ = {}", roots[0], roots[1])
                }
            }
            Self::Polynomial {
                variable, roots, ..
            } => {
                if roots.is_empty() {
                    "Tidak ada akar real".to_string()
                } else if roots.len() == 1 {
                    format!("{variable} = {}", roots[0])
                } else {
                    let parts: Vec<String> = roots
                        .iter()
                        .enumerate()
                        .map(|(i, r)| format!("{variable}{} = {r}", i + 1))
                        .collect();
                    parts.join(", ")
                }
            }
            Self::LinearRelation { vars, .. } => {
                format!("Persamaan {} variabel ({})", vars.len(), vars.join(", "))
            }
            Self::NumericRoots { variable, roots } => {
                if roots.is_empty() {
                    "Tidak ditemukan akar pada [-100, 100]".to_string()
                } else {
                    let parts: Vec<String> = roots.iter().map(|r| format!("{r:.4}")).collect();
                    format!("{variable} ≈ {}", parts.join(", "))
                }
            }
            Self::Periodic {
                variable,
                principal_roots,
                principal_latex,
                period_latex,
                angle_unit,
                ..
            } => {
                if principal_roots.is_empty() && principal_latex.is_empty() {
                    "Tidak ada solusi real".to_string()
                } else {
                    let period_plain = period_latex
                        .replace(r"^\circ", "°")
                        .replace(r"\pi", "π");
                    let items: Vec<String> = if !principal_roots.is_empty() {
                        principal_roots
                            .iter()
                            .map(|r| match angle_unit {
                                AngleUnit::Deg => format!("{variable} = {r}° + k·{period_plain}"),
                                AngleUnit::Rad => format!("{variable} = {r} + k·{period_plain}"),
                            })
                            .collect()
                    } else {
                        principal_latex
                            .iter()
                            .map(|rt| {
                                let p = rt.replace(r"^\circ", "°").replace(r"\pi", "π");
                                format!("{variable} = {p} + k·{period_plain}")
                            })
                            .collect()
                    };
                    format!("{}, k ∈ Z", items.join(" atau "))
                }
            }
        }
    }

    /// LaTeX summary for crisp KaTeX rendering on cards.
    #[must_use]
    pub fn to_latex(&self) -> String {
        match self {
            Self::TruthCheck { lhs, rhs, is_true } => {
                if *is_true {
                    format!(r"\text{{Benar}}\ ({} = {})", lhs.to_latex(), rhs.to_latex())
                } else {
                    format!(
                        r"\text{{Salah}}\ ({} \neq {})",
                        lhs.to_latex(),
                        rhs.to_latex()
                    )
                }
            }
            Self::Linear { trace } => match &trace.solution {
                LinearSolution::Unique(v) => format!("{} = {}", trace.variable, v.to_latex()),
                LinearSolution::NoSolution => r"\text{Tidak ada solusi}".to_string(),
                LinearSolution::InfiniteSolutions => r"\text{Solusi tak hingga}".to_string(),
            },
            Self::Quadratic {
                variable, roots, ..
            } => {
                if roots.is_empty() {
                    r"\text{Tidak ada akar real}".to_string()
                } else if roots.len() == 1 {
                    format!("{variable} = {}", roots[0].to_latex())
                } else {
                    format!(
                        "{variable}_1 = {},\\ {variable}_2 = {}",
                        roots[0].to_latex(),
                        roots[1].to_latex()
                    )
                }
            }
            Self::Polynomial {
                variable, roots, ..
            } => {
                if roots.is_empty() {
                    r"\text{Tidak ada akar real}".to_string()
                } else if roots.len() == 1 {
                    format!("{variable} = {}", roots[0].to_latex())
                } else {
                    roots
                        .iter()
                        .enumerate()
                        .map(|(i, r)| format!("{variable}_{} = {}", i + 1, r.to_latex()))
                        .collect::<Vec<_>>()
                        .join(r",\ ")
                }
            }
            Self::LinearRelation {
                simplified_latex, ..
            } => simplified_latex.clone(),
            Self::NumericRoots { variable, roots } => {
                if roots.is_empty() {
                    r"\text{Tidak ada akar di }[-100,100]".to_string()
                } else {
                    let parts: Vec<String> = roots.iter().map(|r| format!("{r:.4}")).collect();
                    format!(r"{variable} \approx {}", parts.join(",\\ "))
                }
            }
            Self::Periodic {
                variable,
                principal_roots,
                principal_latex,
                period_latex,
                angle_unit,
                ..
            } => {
                if principal_roots.is_empty() && principal_latex.is_empty() {
                    r"\text{Tidak ada solusi real}".to_string()
                } else {
                    let root_terms: Vec<String> = if !principal_latex.is_empty() {
                        principal_latex.clone()
                    } else {
                        principal_roots
                            .iter()
                            .map(|r| match angle_unit {
                                AngleUnit::Deg => format!(r"{}^\circ", r.to_latex()),
                                AngleUnit::Rad => r.to_latex(),
                            })
                            .collect()
                    };
                    let branches: Vec<String> = root_terms
                        .into_iter()
                        .map(|rt| format!(r"{variable} = {rt} + k \cdot {period_latex}"))
                        .collect();
                    format!(r"{},\; k \in \mathbb{{Z}}", branches.join(r" \;\text{atau}\; "))
                }
            }
        }
    }

    /// Returns structured steps if available (linear, quadratic, polynomial, or periodic steps).
    #[must_use]
    pub fn steps(&self) -> Option<&[LinearStep]> {
        match self {
            Self::Linear { trace } => Some(&trace.steps),
            Self::Quadratic { steps, .. }
            | Self::Polynomial { steps, .. }
            | Self::Periodic { steps, .. } => Some(steps),
            Self::TruthCheck { .. }
            | Self::LinearRelation { .. }
            | Self::NumericRoots { .. } => None,
        }
    }

    /// Returns whether the solution is exact.
    #[must_use]
    pub fn is_exact(&self) -> bool {
        !matches!(self, Self::NumericRoots { .. })
    }
}

/// Checks whether an input string represents a single top-level equation containing `=` outside `{...}`
/// (excluding multi-equation `;`-separated systems).
#[must_use]
pub fn is_equation_str(input: &str) -> bool {
    let cleaned = sanitize_latex_decorations(input);
    !is_system_str(&cleaned)
        && !is_inequality_str(&cleaned)
        && !is_calculus_str(&cleaned)
        && !is_ode_str(&cleaned)
        && split_top_level_equation(&cleaned).is_some()
}

/// Solves a full equation string such as `20 + x + 10 = 90`, `10 + b + 10 = 30`,
/// `2(x + 3) = 5x - 6`, or `x^2 - 5x + 6 = 0`, using known variables from `env`.
pub fn solve_equation_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<EquationOutcome, MathError> {
    let cleaned = sanitize_latex_decorations(input);
    if has_unfilled_placeholder(&cleaned) {
        return Err(MathError::IncompleteExpression);
    }
    let Some((lhs_raw, rhs_raw)) = split_top_level_equation(&cleaned) else {
        return Err(MathError::ParseError {
            position: cleaned.find('=').unwrap_or(0),
            message: "persamaan harus memiliki tepat satu tanda `=`".to_string(),
        });
    };
    let lhs_str = lhs_raw.trim();
    let rhs_str = rhs_raw.trim();
    if lhs_str.is_empty() || rhs_str.is_empty() {
        return Err(MathError::ParseError {
            position: cleaned.find('=').unwrap_or(0),
            message: "ruas kiri dan kanan persamaan tidak boleh kosong".to_string(),
        });
    }

    let lhs_ast = parse_expr(lhs_str)?;
    let rhs_ast = parse_expr(rhs_str)?;

    // Collect all algebraic variable names (excluding constants `pi` and `e`).
    let all_vars: BTreeSet<String> = lhs_ast
        .referenced_vars()
        .into_iter()
        .chain(rhs_ast.referenced_vars())
        .filter(|v| v != "pi" && v != "e")
        .collect();

    if all_vars.is_empty() {
        let lv = lhs_ast.eval(env)?;
        let rv = rhs_ast.eval(env)?;
        let is_true = lv == rv;
        return Ok(EquationOutcome::TruthCheck {
            lhs: lv,
            rhs: rv,
            is_true,
        });
    }

    // Determine unknowns not bound on the board. If every letter in the equation happens to be
    // bound on the board (e.g. user writes `10 + a = 9` while a board variable `a` exists),
    // treat those letters as unknowns to solve for instead of turning the equation into a TruthCheck!
    let unbound: BTreeSet<String> = all_vars
        .iter()
        .filter(|v| !env.contains_key(*v))
        .cloned()
        .collect();

    let (mut unknowns, effective_env): (BTreeSet<String>, BTreeMap<String, ExactValue>) =
        if unbound.is_empty() {
            let mut stripped = env.clone();
            for v in &all_vars {
                stripped.remove(v);
            }
            (all_vars, stripped)
        } else {
            (unbound, env.clone())
        };
    let env = &effective_env;

    if unknowns.len() > 1 {
        // First try exact affine linear simplification: cancels zero-coefficient terms like `n - n`.
        if let Ok(row) = LinearEqRow::parse(&cleaned, env) {
            if row.coeffs.is_empty() {
                let is_true = row.rhs.is_zero();
                return Ok(EquationOutcome::TruthCheck {
                    lhs: ExactValue::zero(),
                    rhs: ExactValue::Rational(row.rhs),
                    is_true,
                });
            }
            if row.coeffs.len() == 1 {
                let (v, c) = row.coeffs.into_iter().next().unwrap();
                let trace = solve_linear_equation(&v, &c, &RBig::ZERO, &RBig::ZERO, &row.rhs);
                return Ok(EquationOutcome::Linear { trace });
            }
            let vars: Vec<String> = row.coeffs.keys().cloned().collect();
            let simplified_latex = format!(
                "{} = {}",
                vars.iter()
                    .enumerate()
                    .map(|(idx, v)| {
                        let c = row.coeff(v);
                        let neg = c < RBig::ZERO;
                        let abs_c = if neg { -c } else { c };
                        let ct = if abs_c == RBig::ONE {
                            String::new()
                        } else {
                            ExactValue::Rational(abs_c).to_latex()
                        };
                        if idx == 0 {
                            if neg {
                                format!("-{ct}{v}")
                            } else {
                                format!("{ct}{v}")
                            }
                        } else if neg {
                            format!(" - {ct}{v}")
                        } else {
                            format!(" + {ct}{v}")
                        }
                    })
                    .collect::<String>(),
                ExactValue::Rational(row.rhs).to_latex()
            );
            return Ok(EquationOutcome::LinearRelation {
                vars,
                simplified_latex,
            });
        }
        let names: Vec<String> = unknowns.into_iter().collect();
        return Err(MathError::InvalidStepInput(format!(
            "Persamaan memiliki lebih dari satu variabel: {}",
            names.join(", ")
        )));
    }

    let var = unknowns.pop_first().unwrap_or_else(|| "x".to_string());

    // Try exact polynomial normalization up to degree 2 (covers all linear & quadratic equations).
    if let (Some(lp), Some(rp)) = (
        expr_to_quad_poly(&lhs_ast, &var, env),
        expr_to_quad_poly(&rhs_ast, &var, env),
    ) {
        let a2 = &lp.c2 - &rp.c2;
        if a2.is_zero() {
            // Exact linear equation: lp.c1 * var + lp.c0 = rp.c1 * var + rp.c0
            let trace = solve_linear_equation(&var, &lp.c1, &lp.c0, &rp.c1, &rp.c0);
            return Ok(EquationOutcome::Linear { trace });
        }

        // Exact quadratic equation: a*var^2 + b*var + c = 0
        let a = a2;
        let b = &lp.c1 - &rp.c1;
        let c = &lp.c0 - &rp.c0;
        return solve_quadratic_exact(&var, &a, &b, &c);
    }

    // Try exact degree 3 or 4 polynomial via Rational Root Theorem + Horner deflation.
    if let (Some(lp), Some(rp)) = (
        expr_to_poly_deg4(&lhs_ast, &var, env),
        expr_to_poly_deg4(&rhs_ast, &var, env),
    ) {
        let diff_poly = lp.sub(&rp);
        if matches!(diff_poly.degree(), 3 | 4)
            && let Some(outcome) = try_solve_polynomial_deg3_4(&var, &diff_poly)?
        {
            return Ok(outcome);
        }
    }

    // Fallback: solve `lhs - rhs = 0` numerically via Brent + Golden-Section on [-100, 100].
    let diff_ast = Expr::Binary {
        op: BinaryOp::Sub,
        left: Box::new(lhs_ast),
        right: Box::new(rhs_ast),
    };
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let roots = find_roots(&diff_ast, &var, &f64_env, -100.0, 100.0, 1024);
    Ok(EquationOutcome::NumericRoots {
        variable: var,
        roots,
    })
}

/// Polynomial `c0 + c1*u + c2*u^2` with exact `RBig` coefficients.
#[derive(Debug, Clone)]
struct QuadPoly {
    c0: RBig,
    c1: RBig,
    c2: RBig,
}

impl QuadPoly {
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
        let deg_a = self.degree();
        let deg_b = o.degree();
        if deg_a + deg_b > 2 {
            return None;
        }
        let c0 = &self.c0 * &o.c0;
        let c1 = &self.c0 * &o.c1 + &self.c1 * &o.c0;
        let c2 = &self.c0 * &o.c2 + &self.c1 * &o.c1 + &self.c2 * &o.c0;
        Some(Self { c0, c1, c2 })
    }

    fn div_const(&self, k: &RBig) -> Option<Self> {
        if k.is_zero() {
            return None;
        }
        Some(Self {
            c0: &self.c0 / k,
            c1: &self.c1 / k,
            c2: &self.c2 / k,
        })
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
}

fn expr_to_quad_poly(
    expr: &Expr,
    unknown: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<QuadPoly> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(QuadPoly::constant(r.clone())),
        Expr::Literal(
            ExactValue::Radical { .. } | ExactValue::Decimal(_) | ExactValue::Matrix(_),
        ) => None,
        Expr::Var(name) => {
            if name == unknown {
                Some(QuadPoly::var())
            } else if let Some(ExactValue::Rational(r)) = env.get(name) {
                Some(QuadPoly::constant(r.clone()))
            } else {
                None
            }
        }
        Expr::Unary { op, expr } => {
            let p = expr_to_quad_poly(expr, unknown, env)?;
            match op {
                UnaryOp::Pos => Some(p),
                UnaryOp::Neg => Some(p.neg()),
            }
        }
        Expr::Binary { op, left, right } => {
            let lp = expr_to_quad_poly(left, unknown, env)?;
            let rp = expr_to_quad_poly(right, unknown, env)?;
            match op {
                BinaryOp::Add => Some(lp.add(&rp)),
                BinaryOp::Sub => Some(lp.sub(&rp)),
                BinaryOp::Mul => lp.mul(&rp),
                BinaryOp::Div => {
                    if rp.degree() == 0 {
                        lp.div_const(&rp.c0)
                    } else {
                        None
                    }
                }
                BinaryOp::Pow => {
                    if rp.degree() != 0 {
                        return None;
                    }
                    let exp_i = i64::try_from(rp.c0.clone()).ok()?;
                    match exp_i {
                        0 => Some(QuadPoly::constant(RBig::ONE)),
                        1 => Some(lp),
                        2 => lp.mul(&lp),
                        _ if lp.degree() == 0 => {
                            let val = ExactValue::Rational(lp.c0)
                                .checked_pow(&ExactValue::from_int(exp_i))
                                .ok()?;
                            match val {
                                ExactValue::Rational(r) => Some(QuadPoly::constant(r)),
                                _ => None,
                            }
                        }
                        _ => None,
                    }
                }
            }
        }
        Expr::Call { .. } | Expr::Series { .. } => {
            if !expr.referenced_vars().contains(unknown)
                && let Ok(ExactValue::Rational(r)) = expr.eval(env)
            {
                return Some(QuadPoly::constant(r));
            }
            None
        }
        Expr::Matrix(_) => None,
    }
}

fn fmt_exact_atom_paren(v: &ExactValue) -> String {
    let tex = v.to_latex();
    if v.is_negative() || tex.contains(r"\frac") || tex.contains(" + ") || tex.contains(" - ") {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

fn solve_quadratic_exact(
    var: &str,
    a: &RBig,
    b: &RBig,
    c: &RBig,
) -> Result<EquationOutcome, MathError> {
    let ea = ExactValue::Rational(a.clone());
    let eb = ExactValue::Rational(b.clone());
    let ec = ExactValue::Rational(c.clone());

    let four = ExactValue::from_int(4);
    let two = ExactValue::from_int(2);
    let b_sq = eb.checked_mul(&eb)?;
    let four_ac = four.checked_mul(&ea)?.checked_mul(&ec)?;
    let disc = b_sq.checked_sub(&four_ac)?;

    let a_p = fmt_exact_atom_paren(&ea);
    let b_p = fmt_exact_atom_paren(&eb);
    let c_p = fmt_exact_atom_paren(&ec);
    let four_ac_p = fmt_exact_atom_paren(&four_ac);

    let disc_sub_steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Baca koefisien persamaan kuadrat",
            format!("a = {},\\; b = {},\\; c = {}", ea.to_latex(), eb.to_latex(), ec.to_latex()),
            format!("a = {},\\; b = {},\\; c = {}", ea.to_latex(), eb.to_latex(), ec.to_latex()),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Substitusi $a, b, c$ ke rumus $D = b^2 - 4ac$",
            format!("D = {b_p}^{{2}} - 4 \\cdot {a_p} \\cdot {c_p}"),
            format!("D = {b_p}^{{2}} - 4 \\cdot {a_p} \\cdot {c_p}"),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung masing-masing suku lalu kurangkan",
            format!("D = {} - {} = {}", b_sq.to_latex(), four_ac_p, disc.to_latex()),
            format!("D = {} - {} = {}", b_sq.to_latex(), four_ac_p, disc.to_latex()),
        ),
    ];

    let mut steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Susun ke bentuk standar $a{var}^2 + b{var} + c = 0$"),
            left_latex: format!(
                "{}{var}^2 + {}{var} + {}",
                ea.to_latex(),
                eb.to_latex(),
                ec.to_latex()
            ),
            right_latex: "0".to_string(),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung diskriminan $D = b^2 - 4ac$",
            "D",
            disc.to_latex(),
        )
        .with_sub_steps(disc_sub_steps),
    ];

    let denom = two.checked_mul(&ea)?;
    let neg_b = eb.checked_neg();

    let roots = if disc.is_negative() {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Karena $D < 0$, persamaan tidak memiliki akar real".to_string(),
            left_latex: var.to_string(),
            right_latex: r"\emptyset".to_string(),
            sub_steps: Vec::new(),
        });
        Vec::new()
    } else if disc.is_zero() {
        let r = neg_b.checked_div(&denom)?;
        let double_subs = vec![LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Substitusi $b = {}$ dan $a = {}$ ke ${var} = \\frac{{-b}}{{2a}}$", eb.to_latex(), ea.to_latex()),
            format!(r"{var} = \frac{{-{b_p}}}{{2 \cdot {a_p}}} = \frac{{{}}}{{{}}} = {}", neg_b.to_latex(), denom.to_latex(), r.to_latex()),
            format!(r"{var} = \frac{{-{b_p}}}{{2 \cdot {a_p}}} = \frac{{{}}}{{{}}} = {}", neg_b.to_latex(), denom.to_latex(), r.to_latex()),
        )];
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                "Karena $D = 0$, persamaan punya satu akar kembar",
                var.to_string(),
                r.to_latex(),
            )
            .with_sub_steps(double_subs),
        );
        vec![r]
    } else {
        let sqrt_d = disc.checked_sqrt()?;
        let r_minus = neg_b.checked_sub(&sqrt_d)?.checked_div(&denom)?;
        let r_plus = neg_b.checked_add(&sqrt_d)?.checked_div(&denom)?;
        let (first, second, minus_is_first) = if r_minus.to_f64() <= r_plus.to_f64() {
            (r_minus.clone(), r_plus.clone(), true)
        } else {
            (r_plus.clone(), r_minus.clone(), false)
        };

        let raw_sqrt_tex = format!(r"\sqrt{{{}}}", disc.to_latex());
        let sqrt_d_tex = sqrt_d.to_latex();
        let mut abc_subs = vec![LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Masukkan nilai $a, b,$ dan $D$ ke rumus ABC",
            format!(r"{var} = \frac{{-{b_p} \pm {raw_sqrt_tex}}}{{2 \cdot {a_p}}}"),
            format!(r"{var} = \frac{{-{b_p} \pm {raw_sqrt_tex}}}{{2 \cdot {a_p}}}"),
        )];
        if sqrt_d_tex != raw_sqrt_tex {
            let rad_desc = if matches!(sqrt_d, ExactValue::Rational(_)) {
                format!("Hitung akar kuadrat dari $D = {}$", disc.to_latex())
            } else {
                format!("Sederhanakan bentuk akar ${raw_sqrt_tex}$")
            };
            abc_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                rad_desc,
                format!("{raw_sqrt_tex} = {sqrt_d_tex}"),
                format!("{raw_sqrt_tex} = {sqrt_d_tex}"),
            ));
        }
        abc_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Sederhanakan pembilang $-b$ dan penyebut $2a$",
            format!("-b = {},\\; 2a = {}", neg_b.to_latex(), denom.to_latex()),
            format!("-b = {},\\; 2a = {}", neg_b.to_latex(), denom.to_latex()),
        ));

        let (op1, op2) = if minus_is_first { ("-", "+") } else { ("+", "-") };
        let split_subs = vec![
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!("Hitung cabang pertama untuk ${var}_1$"),
                format!(
                    r"{var}_1 = \frac{{{} {op1} {sqrt_d_tex}}}{{{}}} = {}",
                    neg_b.to_latex(),
                    denom.to_latex(),
                    first.to_latex()
                ),
                format!(
                    r"{var}_1 = \frac{{{} {op1} {sqrt_d_tex}}}{{{}}} = {}",
                    neg_b.to_latex(),
                    denom.to_latex(),
                    first.to_latex()
                ),
            ),
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!("Hitung cabang kedua untuk ${var}_2$"),
                format!(
                    r"{var}_2 = \frac{{{} {op2} {sqrt_d_tex}}}{{{}}} = {}",
                    neg_b.to_latex(),
                    denom.to_latex(),
                    second.to_latex()
                ),
                format!(
                    r"{var}_2 = \frac{{{} {op2} {sqrt_d_tex}}}{{{}}} = {}",
                    neg_b.to_latex(),
                    denom.to_latex(),
                    second.to_latex()
                ),
            ),
        ];

        steps.push(
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!(r"Gunakan rumus ABC ${var} = \frac{{-b \pm \sqrt{{D}}}}{{2a}}$"),
                var.to_string(),
                format!(
                    r"\frac{{{} \pm {sqrt_d_tex}}}{{{}}}",
                    neg_b.to_latex(),
                    denom.to_latex()
                ),
            )
            .with_sub_steps(abc_subs),
        );
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                "Pisahkan tanda $+$ dan $-$ untuk memperoleh akar eksak",
                format!("{var}_1,\\ {var}_2"),
                format!("{},\\ {}", first.to_latex(), second.to_latex()),
            )
            .with_sub_steps(split_subs),
        );
        vec![first, second]
    };

    Ok(EquationOutcome::Quadratic {
        variable: var.to_string(),
        a: ea,
        b: eb,
        c: ec,
        discriminant: disc,
        roots,
        steps,
    })
}

/// Exact univariate polynomial up to degree 4 with `RBig` coefficients (`coeffs[k]` = coeff of `x^k`).
#[derive(Debug, Clone)]
struct PolyDeg4 {
    coeffs: Vec<RBig>,
}

impl PolyDeg4 {
    fn from_coeffs(mut coeffs: Vec<RBig>) -> Self {
        while coeffs.len() > 1 && coeffs.last().is_some_and(RBig::is_zero) {
            coeffs.pop();
        }
        if coeffs.is_empty() {
            coeffs.push(RBig::ZERO);
        }
        Self { coeffs }
    }

    fn constant(c0: RBig) -> Self {
        Self { coeffs: vec![c0] }
    }

    fn var() -> Self {
        Self {
            coeffs: vec![RBig::ZERO, RBig::ONE],
        }
    }

    fn degree(&self) -> usize {
        if self.coeffs.len() <= 1 {
            0
        } else {
            self.coeffs.len() - 1
        }
    }

    fn coeff(&self, k: usize) -> RBig {
        self.coeffs.get(k).cloned().unwrap_or(RBig::ZERO)
    }

    fn add(&self, o: &Self) -> Self {
        let len = self.coeffs.len().max(o.coeffs.len());
        let mut out = Vec::with_capacity(len);
        for i in 0..len {
            out.push(self.coeff(i) + o.coeff(i));
        }
        Self::from_coeffs(out)
    }

    fn sub(&self, o: &Self) -> Self {
        let len = self.coeffs.len().max(o.coeffs.len());
        let mut out = Vec::with_capacity(len);
        for i in 0..len {
            out.push(self.coeff(i) - o.coeff(i));
        }
        Self::from_coeffs(out)
    }

    fn neg(&self) -> Self {
        Self::from_coeffs(self.coeffs.iter().map(|c| -c).collect())
    }

    fn mul(&self, o: &Self) -> Option<Self> {
        let da = self.degree();
        let db = o.degree();
        if da + db > 4 {
            return None;
        }
        let mut out = vec![RBig::ZERO; da + db + 1];
        for (i, ca) in self.coeffs.iter().enumerate() {
            for (j, cb) in o.coeffs.iter().enumerate() {
                out[i + j] += ca * cb;
            }
        }
        Some(Self::from_coeffs(out))
    }

    fn div_const(&self, k: &RBig) -> Option<Self> {
        if k.is_zero() {
            return None;
        }
        Some(Self::from_coeffs(self.coeffs.iter().map(|c| c / k).collect()))
    }
}

fn expr_to_poly_deg4(
    expr: &Expr,
    unknown: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<PolyDeg4> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(PolyDeg4::constant(r.clone())),
        Expr::Literal(_) | Expr::Matrix(_) => None,
        Expr::Var(name) => {
            if name == unknown {
                Some(PolyDeg4::var())
            } else if let Some(ExactValue::Rational(r)) = env.get(name) {
                Some(PolyDeg4::constant(r.clone()))
            } else {
                None
            }
        }
        Expr::Unary { op, expr } => {
            let p = expr_to_poly_deg4(expr, unknown, env)?;
            match op {
                UnaryOp::Pos => Some(p),
                UnaryOp::Neg => Some(p.neg()),
            }
        }
        Expr::Binary { op, left, right } => {
            let lp = expr_to_poly_deg4(left, unknown, env)?;
            let rp = expr_to_poly_deg4(right, unknown, env)?;
            match op {
                BinaryOp::Add => Some(lp.add(&rp)),
                BinaryOp::Sub => Some(lp.sub(&rp)),
                BinaryOp::Mul => lp.mul(&rp),
                BinaryOp::Div => {
                    if rp.degree() == 0 {
                        lp.div_const(&rp.coeff(0))
                    } else {
                        None
                    }
                }
                BinaryOp::Pow => {
                    if rp.degree() != 0 {
                        return None;
                    }
                    let exp_i = i64::try_from(rp.coeff(0)).ok()?;
                    match exp_i {
                        0 => Some(PolyDeg4::constant(RBig::ONE)),
                        1 => Some(lp),
                        2..=4 => {
                            let mut acc = lp.clone();
                            for _ in 1..exp_i {
                                acc = acc.mul(&lp)?;
                            }
                            Some(acc)
                        }
                        _ if lp.degree() == 0 => {
                            let val = ExactValue::Rational(lp.coeff(0))
                                .checked_pow(&ExactValue::from_int(exp_i))
                                .ok()?;
                            match val {
                                ExactValue::Rational(r) => Some(PolyDeg4::constant(r)),
                                _ => None,
                            }
                        }
                        _ => None,
                    }
                }
            }
        }
        Expr::Call { .. } | Expr::Series { .. } => {
            if !expr.referenced_vars().contains(unknown)
                && let Ok(ExactValue::Rational(r)) = expr.eval(env)
            {
                return Some(PolyDeg4::constant(r));
            }
            None
        }
    }
}

fn fmt_poly_desc_latex(desc_coeffs: &[RBig], var: &str) -> String {
    let deg = desc_coeffs.len().saturating_sub(1);
    let mut parts: Vec<(bool, String)> = Vec::new();
    for (idx, c) in desc_coeffs.iter().enumerate() {
        if c.is_zero() {
            continue;
        }
        let power = deg - idx;
        let neg = *c < RBig::ZERO;
        let abs_c = if neg { -c.clone() } else { c.clone() };
        let term = match power {
            0 => ExactValue::Rational(abs_c).to_latex(),
            1 => {
                if abs_c == RBig::ONE {
                    var.to_string()
                } else {
                    format!("{}{var}", ExactValue::Rational(abs_c).to_latex())
                }
            }
            p => {
                if abs_c == RBig::ONE {
                    format!("{var}^{p}")
                } else {
                    format!("{}{var}^{p}", ExactValue::Rational(abs_c).to_latex())
                }
            }
        };
        parts.push((neg, term));
    }
    if parts.is_empty() {
        return "0".to_string();
    }
    let mut out = String::new();
    for (i, (neg, term)) in parts.into_iter().enumerate() {
        if i == 0 {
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

fn fmt_poly_eval_subst_latex(desc_coeffs: &[RBig], r: &RBig) -> String {
    let deg = desc_coeffs.len().saturating_sub(1);
    let r_ev = ExactValue::Rational(r.clone());
    let rp = fmt_exact_atom_paren(&r_ev);
    let mut parts: Vec<(bool, String)> = Vec::new();
    for (idx, c) in desc_coeffs.iter().enumerate() {
        if c.is_zero() {
            continue;
        }
        let power = deg - idx;
        let neg = *c < RBig::ZERO;
        let abs_c = if neg { -c.clone() } else { c.clone() };
        let term = match power {
            0 => ExactValue::Rational(abs_c).to_latex(),
            1 => {
                if abs_c == RBig::ONE {
                    rp.clone()
                } else {
                    format!(r"{} \cdot {rp}", ExactValue::Rational(abs_c).to_latex())
                }
            }
            p => {
                if abs_c == RBig::ONE {
                    format!("{rp}^{p}")
                } else {
                    format!(r"{} \cdot {rp}^{p}", ExactValue::Rational(abs_c).to_latex())
                }
            }
        };
        parts.push((neg, term));
    }
    if parts.is_empty() {
        return "0".to_string();
    }
    let mut out = String::new();
    for (i, (neg, term)) in parts.into_iter().enumerate() {
        if i == 0 {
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

fn fmt_linear_root_factor(var: &str, r: &RBig) -> String {
    if r.is_zero() {
        return var.to_string();
    }
    let q = IBig::from(r.denominator().clone());
    let p = r.numerator().clone();
    // Factor for root x = p/q is (q*x - p)
    let qx = if q == IBig::ONE {
        var.to_string()
    } else {
        format!("{q}{var}")
    };
    if p > IBig::ZERO {
        format!("({qx} - {p})")
    } else {
        format!("({qx} + {})", p.unsigned_abs())
    }
}

fn positive_divisors_u64(n: u64) -> Vec<u64> {
    if n == 0 || n > 1_000_000 {
        return Vec::new();
    }
    let mut small = Vec::new();
    let mut large = Vec::new();
    let mut d = 1u64;
    while d * d <= n {
        if n % d == 0 {
            small.push(d);
            if d * d != n {
                large.push(n / d);
            }
        }
        d += 1;
        if small.len() + large.len() > 64 {
            break;
        }
    }
    large.reverse();
    small.extend(large);
    small
}

fn clear_to_primitive_ints(desc: &[RBig]) -> Option<Vec<i64>> {
    // Compute LCM of denominators.
    let mut lcm_den = IBig::ONE;
    for c in desc {
        let d = IBig::from(c.denominator().clone());
        let g = lcm_den.clone().unsigned_abs().gcd(d.clone().unsigned_abs());
        lcm_den = (&lcm_den / IBig::from(g)) * &d;
        if lcm_den > IBig::from(100_000i64) {
            return None;
        }
    }
    let mut ints: Vec<i64> = Vec::with_capacity(desc.len());
    for c in desc {
        let scaled = c * RBig::from(lcm_den.clone());
        let val = i64::try_from(scaled).ok()?;
        if val.unsigned_abs() > 1_000_000 {
            return None;
        }
        ints.push(val);
    }
    // Divide by overall GCD and ensure leading coefficient is positive.
    let mut overall_g = 0u64;
    for &v in &ints {
        overall_g = overall_g.gcd(v.unsigned_abs());
    }
    if overall_g > 1 {
        for v in &mut ints {
            *v /= overall_g as i64;
        }
    }
    if ints.first().is_some_and(|&lead| lead < 0) {
        for v in &mut ints {
            *v = -*v;
        }
    }
    Some(ints)
}

fn horner_eval_and_deflate(desc: &[RBig], r: &RBig) -> (Vec<RBig>, RBig) {
    let mut out = Vec::with_capacity(desc.len().saturating_sub(1));
    let mut acc = desc[0].clone();
    out.push(acc.clone());
    for c in &desc[1..desc.len() - 1] {
        acc = &acc * r + c;
        out.push(acc.clone());
    }
    let rem = &acc * r + &desc[desc.len() - 1];
    (out, rem)
}

fn find_first_rational_root(desc: &[RBig]) -> Option<RBig> {
    let ints = clear_to_primitive_ints(desc)?;
    let lead = ints.first().copied()?.unsigned_abs();
    let tail = ints.last().copied()?.unsigned_abs();
    if lead == 0 || tail == 0 {
        return None;
    }
    let p_divs = positive_divisors_u64(tail);
    let q_divs = positive_divisors_u64(lead);

    // Try integer candidates (q = 1) first, then simple fractions sorted by small denominator.
    let mut candidates: Vec<RBig> = Vec::new();
    for &q in &q_divs {
        for &p in &p_divs {
            if p.gcd(q) != 1 {
                continue;
            }
            let pos = RBig::from(p as i64) / RBig::from(q as i64);
            let neg = -pos.clone();
            candidates.push(pos);
            candidates.push(neg);
        }
    }

    for cand in candidates {
        let (_, rem) = horner_eval_and_deflate(desc, &cand);
        if rem.is_zero() {
            return Some(cand);
        }
    }
    None
}

fn try_solve_polynomial_deg3_4(
    var: &str,
    poly: &PolyDeg4,
) -> Result<Option<EquationOutcome>, MathError> {
    let deg = poly.degree();
    if !(3..=4).contains(&deg) {
        return Ok(None);
    }

    // Store coefficients descending `[a_n, ..., a_1, a_0]`, normalized to primitive integer form if possible.
    let mut orig_desc: Vec<RBig> = (0..=deg).rev().map(|k| poly.coeff(k)).collect();
    if let Some(ints) = clear_to_primitive_ints(&orig_desc) {
        orig_desc = ints.into_iter().map(RBig::from).collect();
    } else if orig_desc[0] < RBig::ZERO {
        orig_desc = orig_desc.into_iter().map(|c| -c).collect();
    }

    let init_poly_tex = fmt_poly_desc_latex(&orig_desc, var);
    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        format!("Susun polinomial derajat {deg} ke bentuk standar $P({var}) = 0$"),
        init_poly_tex.clone(),
        "0".to_string(),
    )];

    let mut work_desc = orig_desc.clone();
    let mut exact_roots: Vec<ExactValue> = Vec::new();
    let mut factor_tokens: Vec<String> = Vec::new();

    // Factor out direct powers of `x` when constant term is 0.
    let mut zero_mult = 0usize;
    while work_desc.len() > 2 && work_desc.last().is_some_and(RBig::is_zero) {
        work_desc.pop();
        zero_mult += 1;
    }
    if zero_mult > 0 {
        exact_roots.push(ExactValue::zero());
        let x_fac = if zero_mult == 1 {
            var.to_string()
        } else {
            format!("{var}^{zero_mult}")
        };
        factor_tokens.push(x_fac.clone());
        let rem_tex = fmt_poly_desc_latex(&work_desc, var);
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Karena suku konstantanya $0$, keluarkan faktor ${x_fac}$ sehingga didapat akar ${var} = 0$"),
            format!("{x_fac}({rem_tex})"),
            "0".to_string(),
        ));
    }

    // Repeatedly apply Rational Root Theorem + Horner deflation until degree <= 2.
    while work_desc.len() > 3 {
        let Some(root_r) = find_first_rational_root(&work_desc) else {
            // No rational root found -> fall back cleanly to NumericRoots.
            return Ok(None);
        };
        let (quot_desc, rem) = horner_eval_and_deflate(&work_desc, &root_r);
        if !rem.is_zero() {
            return Ok(None);
        }

        let r_ev = ExactValue::Rational(root_r.clone());
        let r_tex = r_ev.to_latex();
        let r_paren = fmt_exact_atom_paren(&r_ev);
        let subst_tex = fmt_poly_eval_subst_latex(&work_desc, &root_r);

        // Build flat 1-level Show-Before-Eval sub_steps (max 6-8 rows): root test + Horner row ops.
        let mut horner_subs = vec![LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Uji kandidat akar ${var} = {r_tex}$ pada polinomial"),
            format!("P({r_tex}) = {subst_tex} = 0"),
            format!("P({r_tex}) = {subst_tex} = 0"),
        )];
        let lead_tex = ExactValue::Rational(quot_desc[0].clone()).to_latex();
        horner_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Turunkan koefisien utama pada baris Horner",
            format!("b_0 = {lead_tex}"),
            format!("b_0 = {lead_tex}"),
        ));
        for i in 1..work_desc.len() {
            if horner_subs.len() >= 8 {
                break;
            }
            let prev_b = ExactValue::Rational(quot_desc[i - 1].clone());
            let c_cur = ExactValue::Rational(work_desc[i].clone());
            let next_val = if i < quot_desc.len() {
                ExactValue::Rational(quot_desc[i].clone())
            } else {
                ExactValue::zero()
            };
            let prev_p = fmt_exact_atom_paren(&prev_b);
            let c_p = fmt_exact_atom_paren(&c_cur);
            let is_rem = i == work_desc.len() - 1;
            let row_desc = if is_rem {
                "Hitung sisa pembagian Horner (harus $0$)".to_string()
            } else {
                format!("Kalikan hasil sebelumnya dengan ${r_tex}$ lalu tambah koefisien ke-{}", i + 1)
            };
            let lhs_lbl = if is_rem {
                r"\text{Sisa}".to_string()
            } else {
                format!("b_{i}")
            };
            let row_eq = format!(
                r"{lhs_lbl} = {prev_p} \cdot {r_paren} + {c_p} = {}",
                next_val.to_latex()
            );
            horner_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                row_desc,
                row_eq.clone(),
                row_eq,
            ));
        }

        // Normalize quotient factor when `r = p/q` with `q > 1` so `(q*x - p) * (Q/q)` stays integer-clean.
        let q_den = RBig::from(IBig::from(root_r.denominator().clone()));
        let reduced_quot: Vec<RBig> = quot_desc.iter().map(|c| c / &q_den).collect();
        let lin_fac = fmt_linear_root_factor(var, &root_r);
        let quot_tex = fmt_poly_desc_latex(&reduced_quot, var);

        exact_roots.push(r_ev);
        factor_tokens.push(lin_fac.clone());

        let prefix_facs = factor_tokens.join("");
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Ditemukan akar rasional ${var} = {r_tex}$; bagi dengan metode Horner"),
                format!("{prefix_facs}({quot_tex})"),
                "0".to_string(),
            )
            .with_sub_steps(horner_subs),
        );

        work_desc = reduced_quot;
    }

    // Solve the remaining linear or quadratic factor exactly.
    let factored_latex = if work_desc.len() == 3 {
        let qa = work_desc[0].clone();
        let qb = work_desc[1].clone();
        let qc = work_desc[2].clone();
        let quad_tex = fmt_poly_desc_latex(&work_desc, var);
        let quad_out = solve_quadratic_exact(var, &qa, &qb, &qc)?;
        let EquationOutcome::Quadratic {
            roots: q_roots,
            discriminant,
            ..
        } = quad_out
        else {
            return Ok(None);
        };
        let all_rat_quad = !q_roots.is_empty()
            && q_roots.iter().all(|r| matches!(r, ExactValue::Rational(_)));
        let quad_subs = vec![LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Hitung diskriminan faktor kuadrat ${quad_tex} = 0$"),
            format!("D = {}", discriminant.to_latex()),
            format!("D = {}", discriminant.to_latex()),
        )];
        if q_roots.is_empty() {
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Faktor kuadrat ${quad_tex} = 0$ memiliki $D < 0$ sehingga tidak menambah akar real"),
                    format!("{quad_tex} = 0"),
                    r"\emptyset".to_string(),
                )
                .with_sub_steps(quad_subs),
            );
            factor_tokens.push(format!("({quad_tex})"));
        } else {
            let qr_tex = q_roots
                .iter()
                .map(|r| format!("{var} = {}", r.to_latex()))
                .collect::<Vec<_>>()
                .join(r",\ ");
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Selesaikan faktor kuadrat tersisa ${quad_tex} = 0$"),
                    format!("{quad_tex} = 0"),
                    qr_tex,
                )
                .with_sub_steps(quad_subs),
            );
            if all_rat_quad && q_roots.len() == 2 {
                if let (ExactValue::Rational(r1), ExactValue::Rational(r2)) =
                    (&q_roots[0], &q_roots[1])
                {
                    factor_tokens.push(fmt_linear_root_factor(var, r1));
                    factor_tokens.push(fmt_linear_root_factor(var, r2));
                }
            } else if all_rat_quad && q_roots.len() == 1 {
                if let ExactValue::Rational(r1) = &q_roots[0] {
                    factor_tokens.push(format!("{}^2", fmt_linear_root_factor(var, r1)));
                }
            } else {
                factor_tokens.push(format!("({quad_tex})"));
            }
            exact_roots.extend(q_roots);
        }
        format!("{} = 0", factor_tokens.join(""))
    } else if work_desc.len() == 2 && !work_desc[0].is_zero() {
        let lin_r = -&work_desc[1] / &work_desc[0];
        let lin_ev = ExactValue::Rational(lin_r.clone());
        let lin_tex = fmt_poly_desc_latex(&work_desc, var);
        factor_tokens.push(fmt_linear_root_factor(var, &lin_r));
        steps.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Selesaikan faktor linear tersisa ${lin_tex} = 0$"),
            format!("{lin_tex} = 0"),
            format!("{var} = {}", lin_ev.to_latex()),
        ));
        exact_roots.push(lin_ev);
        format!("{} = 0", factor_tokens.join(""))
    } else {
        format!("{} = 0", factor_tokens.join(""))
    };

    // Sort and deduplicate real roots ascending.
    exact_roots.sort_by(|a, b| a.to_f64().total_cmp(&b.to_f64()));
    let mut dedup_roots: Vec<ExactValue> = Vec::with_capacity(exact_roots.len());
    for r in exact_roots {
        if !dedup_roots.contains(&r) {
            dedup_roots.push(r);
        }
    }

    let roots_summary_tex = if dedup_roots.len() == 1 {
        format!("{var} = {}", dedup_roots[0].to_latex())
    } else {
        dedup_roots
            .iter()
            .enumerate()
            .map(|(i, r)| format!("{var}_{} = {}", i + 1, r.to_latex()))
            .collect::<Vec<_>>()
            .join(r",\ ")
    };

    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Kumpulkan seluruh akar real eksak dari setiap faktor",
        factored_latex.clone(),
        roots_summary_tex,
    ));

    let coeffs_exact = orig_desc
        .into_iter()
        .rev()
        .map(ExactValue::Rational)
        .collect();

    Ok(Some(EquationOutcome::Polynomial {
        variable: var.to_string(),
        coeffs: coeffs_exact,
        roots: dedup_roots,
        factored_latex,
        steps,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_user_linear_equations_with_any_variable_name() {
        let empty = BTreeMap::new();

        // Exact case from user's screenshot: 20 + x + 10 = 90 => x = 60
        let r1 = solve_equation_str("20 + x + 10 = 90", &empty).unwrap();
        assert_eq!(r1.display_summary(), "x = 60");
        assert!(r1.steps().unwrap().len() >= 3);

        // User's example: 10 + b + 10 = 30 => b = 10
        let r2 = solve_equation_str("10 + b + 10 = 30", &empty).unwrap();
        assert_eq!(r2.display_summary(), "b = 10");

        // Parentheses distribution: 2(x + 3) = 5x - 6 => x = 4
        let r3 = solve_equation_str("2(x + 3) = 5x - 6", &empty).unwrap();
        assert_eq!(r3.display_summary(), "x = 4");

        // Uses existing board variables reactively: a = 5, a + b + 10 = 30 => b = 15
        let mut env = BTreeMap::new();
        env.insert("a".to_string(), ExactValue::from_int(5));
        let r4 = solve_equation_str("a + b + 10 = 30", &env).unwrap();
        assert_eq!(r4.display_summary(), "b = 15");

        // Regression: `10 + a = 9` solves for `a = -1` even if `env` has `a = 5`!
        let r5 = solve_equation_str("10 + a = 9", &env).unwrap();
        assert_eq!(r5.display_summary(), "a = -1");
        assert!(r5.steps().unwrap().len() >= 2);
    }

    #[test]
    fn solves_quadratic_equations_with_exact_radicals_and_truth_checks() {
        let empty = BTreeMap::new();

        let q1 = solve_equation_str("x^2 - 5x + 6 = 0", &empty).unwrap();
        assert_eq!(q1.display_summary(), "x₁ = 2, x₂ = 3");

        let q2 = solve_equation_str("x^2 - 2 = 0", &empty).unwrap();
        assert_eq!(q2.display_summary(), "x₁ = -√2, x₂ = √2");

        let q3 = solve_equation_str("x^2 + 1 = 0", &empty).unwrap();
        assert_eq!(q3.display_summary(), "Tidak ada akar real");

        let t1 = solve_equation_str("10 + 10 = 20", &empty).unwrap();
        assert!(matches!(t1, EquationOutcome::TruthCheck { is_true: true, .. }));

        let t2 = solve_equation_str("10 + 10 = 25", &empty).unwrap();
        assert!(matches!(t2, EquationOutcome::TruthCheck { is_true: false, .. }));
    }

    #[test]
    fn collects_domain_constraints_and_filters_extraneous_roots() {
        let empty = BTreeMap::new();

        // 1. Logarithmic numerus & variable base constraints
        let log_ast = parse_expr(r"\log_{2}(x - 1)").unwrap();
        let log_cs = collect_domain_constraints(&log_ast, "x");
        assert_eq!(log_cs.len(), 1);
        assert!(matches!(log_cs[0], DomainConstraint::NumerusPositive { .. }));
        assert_eq!(log_cs[0].condition_latex(), "x - 1 > 0");

        let log_res = filter_roots_by_domain(
            &[
                ExactValue::from_int(0),
                ExactValue::from_int(1),
                ExactValue::from_int(3),
            ],
            &log_cs,
            "x",
            &empty,
        );
        assert_eq!(log_res.valid, vec![ExactValue::from_int(3)]);
        assert_eq!(log_res.rejected.len(), 2);
        assert_eq!(log_res.rejected[0].value, ExactValue::from_int(0));
        assert_eq!(log_res.rejected[1].value, ExactValue::from_int(1));
        for rej in &log_res.rejected {
            assert_eq!(rej.reason.matches('$').count() % 2, 0);
            assert!(!rej.condition_latex.contains('≠'));
            assert!(!rej.condition_latex.contains('≥'));
        }

        // Variable base log_x(x + 2) yields both LogBaseValid and NumerusPositive
        let vbase = parse_expr(r"\log_{x}(x + 2)").unwrap();
        let vbase_cs = collect_domain_constraints(&vbase, "x");
        assert!(vbase_cs.iter().any(|c| matches!(c, DomainConstraint::LogBaseValid { .. })));
        assert!(vbase_cs.iter().any(|c| matches!(c, DomainConstraint::NumerusPositive { .. })));
        let vbase_res = filter_roots_by_domain(
            &[ExactValue::from_int(1), ExactValue::from_int(2)],
            &vbase_cs,
            "x",
            &empty,
        );
        assert_eq!(vbase_res.valid, vec![ExactValue::from_int(2)]);
        assert_eq!(vbase_res.rejected.len(), 1);

        // 2. Radical equation `\sqrt{2x + 3} = x`: candidates [3, -1, -2]
        //    -2 fails RadicandNonNegative; -1 passes radicand >= 0 but fails plug-back (1 != -1); 3 is valid!
        let lhs = parse_expr("sqrt(2*x + 3)").unwrap();
        let rhs = parse_expr("x").unwrap();
        let rad_cs = collect_domain_constraints(&lhs, "x");
        assert_eq!(rad_cs.len(), 1);
        assert!(matches!(rad_cs[0], DomainConstraint::RadicandNonNegative { .. }));
        assert_eq!(rad_cs[0].condition_latex(), r"2x + 3 \ge 0");

        let rad_res = filter_roots_with_equation_check(
            &[
                ExactValue::from_int(3),
                ExactValue::from_int(-1),
                ExactValue::from_int(-2),
            ],
            &lhs,
            &rhs,
            &rad_cs,
            "x",
            &empty,
        );
        assert_eq!(rad_res.valid, vec![ExactValue::from_int(3)]);
        assert_eq!(rad_res.rejected.len(), 2);
        assert!(rad_res.rejected.iter().any(|r| r.value == ExactValue::from_int(-2) && r.constraint.is_some()));
        assert!(rad_res.rejected.iter().any(|r| r.value == ExactValue::from_int(-1) && r.constraint.is_none() && r.condition_latex.contains(r"\neq")));

        // 3. Rational denominator constraint
        let rat = parse_expr(r"\frac{x + 1}{x - 2}").unwrap();
        let rat_cs = collect_domain_constraints(&rat, "x");
        assert_eq!(rat_cs.len(), 1);
        assert!(matches!(rat_cs[0], DomainConstraint::DenominatorNonZero { .. }));
        let rat_res = filter_roots_by_domain(
            &[ExactValue::from_int(2), ExactValue::from_int(5)],
            &rat_cs,
            "x",
            &empty,
        );
        assert_eq!(rat_res.valid, vec![ExactValue::from_int(5)]);
        assert_eq!(rat_res.rejected.len(), 1);
    }

    #[test]
    fn formats_periodic_equation_outcome_katex_strict() {
        let deg_out = EquationOutcome::Periodic {
            variable: "x".to_string(),
            principal_roots: vec![ExactValue::from_int(30), ExactValue::from_int(150)],
            principal_latex: Vec::new(),
            period_latex: r"360^\circ".to_string(),
            angle_unit: AngleUnit::Deg,
            steps: Vec::new(),
        };
        let deg_tex = deg_out.to_latex();
        assert_eq!(
            deg_tex,
            r"x = 30^\circ + k \cdot 360^\circ \;\text{atau}\; x = 150^\circ + k \cdot 360^\circ,\; k \in \mathbb{Z}"
        );
        assert!(deg_out.is_exact());
        assert!(deg_out.steps().is_some());
        for forbidden in ['°', 'π', '∈', 'ℤ', '·', '×'] {
            assert!(!deg_tex.contains(forbidden), "raw unicode `{forbidden}` in `{deg_tex}`");
        }

        let rad_out = EquationOutcome::Periodic {
            variable: "x".to_string(),
            principal_roots: Vec::new(),
            principal_latex: vec![r"\frac{\pi}{6}".to_string(), r"\frac{5\pi}{6}".to_string()],
            period_latex: r"2\pi".to_string(),
            angle_unit: AngleUnit::Rad,
            steps: Vec::new(),
        };
        let rad_tex = rad_out.to_latex();
        assert_eq!(
            rad_tex,
            r"x = \frac{\pi}{6} + k \cdot 2\pi \;\text{atau}\; x = \frac{5\pi}{6} + k \cdot 2\pi,\; k \in \mathbb{Z}"
        );
        for forbidden in ['°', 'π', '∈', 'ℤ', '·', '×'] {
            assert!(!rad_tex.contains(forbidden), "raw unicode `{forbidden}` in `{rad_tex}`");
        }

        let empty_out = EquationOutcome::Periodic {
            variable: "x".to_string(),
            principal_roots: Vec::new(),
            principal_latex: Vec::new(),
            period_latex: r"2\pi".to_string(),
            angle_unit: AngleUnit::Rad,
            steps: Vec::new(),
        };
        assert_eq!(empty_out.to_latex(), r"\text{Tidak ada solusi real}");
    }
}
