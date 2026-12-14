use std::collections::{BTreeMap, BTreeSet};

use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, UnaryOp, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
    split_top_level_equation,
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
    /// Single linear equation with 2+ unknowns (e.g. `2x + y = 10`), valid as a relation
    /// that can be isolated or combined with another equation into a system (SPLDV/SPLTV).
    LinearRelation {
        vars: Vec<String>,
        simplified_latex: String,
    },
    /// Higher-degree or transcendental equation solved numerically via Brent + Golden-Section.
    NumericRoots { variable: String, roots: Vec<f64> },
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
        }
    }

    /// Returns structured steps if available (linear *pindah ruas* or quadratic ABC steps).
    #[must_use]
    pub fn steps(&self) -> Option<&[LinearStep]> {
        match self {
            Self::Linear { trace } => Some(&trace.steps),
            Self::Quadratic { steps, .. } => Some(steps),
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
    let disc = eb
        .checked_mul(&eb)?
        .checked_sub(&four.checked_mul(&ea)?.checked_mul(&ec)?)?;

    let mut steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Bentuk standar persamaan kuadrat ax² + bx + c = 0".to_string(),
            left_latex: format!(
                "{}{var}^2 + {}{var} + {}",
                ea.to_latex(),
                eb.to_latex(),
                ec.to_latex()
            ),
            right_latex: "0".to_string(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung diskriminan D = b² − 4ac".to_string(),
            left_latex: "D".to_string(),
            right_latex: disc.to_latex(),
            sub_steps: Vec::new(),
        },
    ];

    let denom = two.checked_mul(&ea)?;
    let neg_b = eb.checked_neg();

    let roots = if disc.is_negative() {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Diskriminan negatif (D < 0): tidak ada akar real".to_string(),
            left_latex: var.to_string(),
            right_latex: r"\emptyset".to_string(),
            sub_steps: Vec::new(),
        });
        Vec::new()
    } else if disc.is_zero() {
        let r = neg_b.checked_div(&denom)?;
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Akar kembar (D = 0)".to_string(),
            left_latex: var.to_string(),
            right_latex: r.to_latex(),
            sub_steps: Vec::new(),
        });
        vec![r]
    } else {
        let sqrt_d = disc.checked_sqrt()?;
        let r1 = neg_b.checked_sub(&sqrt_d)?.checked_div(&denom)?;
        let r2 = neg_b.checked_add(&sqrt_d)?.checked_div(&denom)?;
        let (first, second) = if r1.to_f64() <= r2.to_f64() {
            (r1, r2)
        } else {
            (r2, r1)
        };
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: "Rumus kuadratik x = (−b ± √D) / 2a".to_string(),
            left_latex: var.to_string(),
            right_latex: format!(
                r"\frac{{{} \pm {}}}{{{}}}",
                neg_b.to_latex(),
                sqrt_d.to_latex(),
                denom.to_latex()
            ),
            sub_steps: Vec::new(),
        });
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Akar eksak persamaan kuadrat".to_string(),
            left_latex: format!("{var}_1,\\ {var}_2"),
            right_latex: format!("{},\\ {}", first.to_latex(), second.to_latex()),
            sub_steps: Vec::new(),
        });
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
}
