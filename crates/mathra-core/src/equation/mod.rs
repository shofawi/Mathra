pub mod domain;
mod exp_log;
mod poly;
mod radical_trig;
#[cfg(test)]
mod tests;

pub use domain::{
    DomainCheckResult, DomainConstraint, RejectedRoot, collect_domain_constraints,
    filter_roots_by_domain, filter_roots_with_equation_check,
};

use std::collections::{BTreeMap, BTreeSet};

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, Expr, has_unfilled_placeholder, parse_expr,
    sanitize_latex_decorations, split_top_level_equation,
};
use crate::inequality::is_inequality_str;
use crate::ode_num::is_ode_str;
use crate::plotter::find_roots;
use crate::steps::{
    LinearEquationTrace, LinearSolution, LinearStep, solve_linear_equation,
    solve_linear_equation_with_raw,
};
use poly::{expr_to_poly_deg4, expr_to_quad_poly, solve_quadratic_exact, try_solve_polynomial_deg3_4};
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
    /// Exact solution set for exponential, logarithmic, irrational (radical), or bounded trig
    /// equations, carrying domain-filtered roots, optional symbolic LaTeX, and step trace.
    ExactRoots {
        variable: String,
        /// `"exp"` | `"log"` | `"radical"` | `"trig"`
        family: String,
        roots: Vec<ExactValue>,
        symbolic_latex: Option<String>,
        steps: Vec<LinearStep>,
    },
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
            Self::ExactRoots {
                variable,
                roots,
                symbolic_latex,
                ..
            } => {
                if roots.is_empty() && symbolic_latex.is_none() {
                    "Tidak ada solusi real".to_string()
                } else if roots.len() == 1 {
                    format!("{variable} = {}", roots[0])
                } else if !roots.is_empty() {
                    roots
                        .iter()
                        .enumerate()
                        .map(|(i, r)| format!("{variable}{} = {r}", i + 1))
                        .collect::<Vec<_>>()
                        .join(", ")
                } else {
                    symbolic_latex.clone().unwrap_or_default()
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
            Self::ExactRoots {
                variable,
                roots,
                symbolic_latex,
                ..
            } => {
                if let Some(sym) = symbolic_latex {
                    return sym.clone();
                }
                if roots.is_empty() {
                    r"\text{Tidak ada solusi real}".to_string()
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
        }
    }

    /// Returns structured steps if available (linear, quadratic, polynomial, or periodic steps).
    #[must_use]
    pub fn steps(&self) -> Option<&[LinearStep]> {
        match self {
            Self::Linear { trace } => Some(&trace.steps),
            Self::Quadratic { steps, .. }
            | Self::Polynomial { steps, .. }
            | Self::Periodic { steps, .. }
            | Self::ExactRoots { steps, .. } => Some(steps),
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
    !crate::conditional::is_conditional_str(&cleaned)
        && !crate::proof::is_proof_str(&cleaned)
        && !crate::piecewise::is_piecewise_str(&cleaned)
        && !is_system_str(&cleaned)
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
            // Exact linear equation preserving raw user sides on Step 1 + symmetry shortcut.
            let trace = solve_linear_equation_with_raw(
                &var,
                &lp.c1,
                &lp.c0,
                &rp.c1,
                &rp.c0,
                Some(&lhs_ast),
                Some(&rhs_ast),
                env,
            );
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

    // Try exact exponential & logarithmic equations (with domain & extraneous-root filtering).
    if let Some(outcome) = exp_log::try_solve_exp_or_log_equation(&lhs_ast, &rhs_ast, &var, env)? {
        return Ok(outcome);
    }

    // Try exact irrational (square root) & basic trigonometric periodic equations.
    if let Some(outcome) =
        radical_trig::try_solve_radical_or_trig_equation(&lhs_ast, &rhs_ast, &var, env)?
    {
        return Ok(outcome);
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

