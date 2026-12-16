use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{AngleUnit, BinaryOp, Expr, UnaryOp, with_angle_unit};

use crate::steps::LinearStep;

use super::diff::{differentiate_expr, substitute_expr};
use super::partial_fractions::try_partial_fractions;
use super::simplify::{
    exact_sqrt_expr, extract_poly_coeffs, is_zero_lit, poly_add, poly_derivative, poly_mul,
    poly_scale, poly_to_expr, power_expr, scale_expr, simplify_expr, snap_to_small_rational,
    strip_positive_ln_abs,
};

/// Computes an exact symbolic antiderivative `F(var)` such that `F'(var) = expr`,
/// covering direct rules, inverse trig (`arctan`/`arcsin`), `u`-substitution, and
/// tabular integration by parts (all non-trivial results verified by FTC `d/dx(F) = f`).
#[must_use]
pub fn antiderivative_expr(expr: &Expr, var: &str) -> Option<Expr> {
    antiderivative_with_plan(expr, var).map(|(res, _)| res)
}

#[derive(Debug, Clone)]
pub(super) struct ByPartsRow {
    pub(super) sign_positive: bool,
    pub(super) u_deriv: Expr,
    pub(super) v_integ: Expr,
}

#[derive(Debug, Clone)]
pub(super) enum AntiderivPlan {
    Direct,
    InverseTrig {
        kind: &'static str,
    },
    Substitution {
        sub_var: String,
        u_expr: Expr,
        du_expr: Expr,
        integrand_in_u: Expr,
        antideriv_in_u: Expr,
    },
    ByParts {
        u_expr: Expr,
        dv_expr: Expr,
        du_expr: Expr,
        v_expr: Expr,
        v_du_expr: Expr,
        tabular_rows: Vec<ByPartsRow>,
    },
    PartialFractions {
        improper_quotient: Option<Expr>,
        improper_remainder: Option<Expr>,
        den_expr: Expr,
        factored_den_latex: String,
        template_latex: String,
        decomposed_latex: String,
        coeff_sub_steps: Vec<LinearStep>,
    },
}

/// Test sample points (including narrow `(-0.5, 0.5)` points for `arcsin` domains).
const FTC_TEST_XS: [f64; 12] = [
    0.13, 0.29, 0.41, 0.73, 1.19, 1.61, 2.09, -0.17, -0.31, -0.43, -0.89, -1.37,
];

/// Verifies `d/d(var)[candidate] == integrand` numerically across multiple sample points
/// so no invalid antiderivative can ever be returned.
pub(super) fn verify_antiderivative_ftc(integrand: &Expr, candidate: &Expr, var: &str) -> bool {
    let Ok(df) = differentiate_expr(candidate, var) else {
        return false;
    };
    let empty = BTreeMap::new();
    with_angle_unit(AngleUnit::Rad, || {
        let mut valid = 0usize;
        for x in FTC_TEST_XS {
            let fx = integrand.eval_f64(var, x, &empty);
            if !fx.is_finite() || fx.abs() > 1e12 {
                continue;
            }
            let dfx = df.eval_f64(var, x, &empty);
            if !dfx.is_finite() {
                return false;
            }
            let tol = 1e-6 * (1.0 + fx.abs());
            if (dfx - fx).abs() > tol {
                return false;
            }
            valid += 1;
        }
        valid >= 3
    })
}

pub(super) fn antiderivative_with_plan(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let s = simplify_expr(expr);
    antideriv_plan_inner(&s, var).map(|(res, plan)| {
        let simplified = simplify_expr(&res);
        let (stripped, _) = strip_positive_ln_abs(&simplified, var);
        (stripped, plan)
    })
}

fn antideriv_plan_inner(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    // 1. Direct elementary & inverse-trig antiderivatives.
    if let Some((f, plan)) = antideriv_direct(expr, var) {
        return Some((f, plan));
    }

    // 2. Tabular integration by parts (handles `(x^2 + 1) * e^(2x)`, `x * sin(x)`, `x * ln(x)`, etc.).
    if let Some(res) = try_integration_by_parts(expr, var) {
        return Some(res);
    }

    // 3. General `u`-substitution (handles `8x / sqrt(x^2 + 5)`, `x * sin(x^2)`, `sin^2(x)*cos(x)`, etc.).
    if let Some(res) = try_u_substitution(expr, var) {
        return Some(res);
    }

    // 4. Exact Partial Fraction Decomposition for rational `P(x) / Q(x)` (distinct, repeated, improper).
    if let Some(res) = try_partial_fractions(expr, var) {
        return Some(res);
    }

    // 4. Linearity recursion: pull out negation, sums/differences, or constant factors.
    match expr {
        Expr::Unary { op, expr: inner } => {
            let (f, _plan) = antideriv_plan_inner(inner, var)?;
            let signed = match op {
                UnaryOp::Pos => f,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(f),
                },
            };
            Some((signed, AntiderivPlan::Direct))
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            left,
            right,
        } => {
            let (fl, _pl) = antideriv_plan_inner(left, var)?;
            let (fr, _pr) = antideriv_plan_inner(right, var)?;
            Some((
                Expr::Binary {
                    op: match expr {
                        Expr::Binary { op, .. } => *op,
                        _ => BinaryOp::Add,
                    },
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                AntiderivPlan::Direct,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if !left.referenced_vars().contains(var) {
                let (f, _plan) = antideriv_plan_inner(right, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(f),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            if !right.referenced_vars().contains(var) {
                let (f, _plan) = antideriv_plan_inner(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: right.clone(),
                        right: Box::new(f),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } if !right.referenced_vars().contains(var) => {
            let (f, _plan) = antideriv_plan_inner(left, var)?;
            Some((
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(f),
                    right: right.clone(),
                },
                AntiderivPlan::Direct,
            ))
        }
        _ => None,
    }
}

fn antideriv_direct(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    if !expr.referenced_vars().contains(var) {
        return Some((
            Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(expr.clone()),
                right: Box::new(Expr::Var(var.to_string())),
            },
            AntiderivPlan::Direct,
        ));
    }

    match expr {
        Expr::Var(name) if name == var => Some((
            Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Binary {
                    op: BinaryOp::Pow,
                    left: Box::new(Expr::Var(var.to_string())),
                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                }),
                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
            },
            AntiderivPlan::Direct,
        )),
        Expr::Unary { op, expr: inner } => {
            let (f, plan) = antideriv_direct(inner, var)?;
            let out = match op {
                UnaryOp::Pos => f,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(f),
                },
            };
            Some((out, plan))
        }
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            let (fl, pl) = antideriv_direct(left, var)?;
            let (fr, pr) = antideriv_direct(right, var)?;
            let plan = if !matches!(pl, AntiderivPlan::Direct) {
                pl
            } else {
                pr
            };
            Some((
                Expr::Binary {
                    op: BinaryOp::Add,
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                plan,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            let (fl, pl) = antideriv_direct(left, var)?;
            let (fr, pr) = antideriv_direct(right, var)?;
            let plan = if !matches!(pl, AntiderivPlan::Direct) {
                pl
            } else {
                pr
            };
            Some((
                Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(fl),
                    right: Box::new(fr),
                },
                plan,
            ))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if !left.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(right, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(f),
                    },
                    plan,
                ));
            }
            if !right.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: right.clone(),
                        right: Box::new(f),
                    },
                    plan,
                ));
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            if !right.referenced_vars().contains(var) {
                let (f, plan) = antideriv_direct(left, var)?;
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(f),
                        right: right.clone(),
                    },
                    plan,
                ));
            }
            if !left.referenced_vars().contains(var) {
                // c / (a*x + b) -> (c/a) * ln(|a*x + b|)
                if let Some((a, _b)) = extract_linear_arg(right, var)
                    && !a.is_zero()
                {
                    let ln_abs = Expr::Call {
                        name: "ln".into(),
                        args: vec![Expr::Call {
                            name: "abs".into(),
                            args: vec![(**right).clone()],
                        }],
                    };
                    return Some((
                        Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Div,
                                left: left.clone(),
                                right: Box::new(Expr::Literal(ExactValue::Rational(a))),
                            }),
                            right: Box::new(ln_abs),
                        },
                        AntiderivPlan::Direct,
                    ));
                }
                // c / x^n -> c * x^(-n)
                if let Expr::Binary {
                    op: BinaryOp::Pow,
                    left: base,
                    right: exp,
                } = right.as_ref()
                    && matches!(base.as_ref(), Expr::Var(n) if n == var)
                    && let Expr::Literal(ExactValue::Rational(n)) = exp.as_ref()
                {
                    let neg_n = -n.clone();
                    let rew = Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(Expr::Binary {
                            op: BinaryOp::Pow,
                            left: base.clone(),
                            right: Box::new(Expr::Literal(ExactValue::Rational(neg_n))),
                        }),
                    };
                    return antideriv_direct(&rew, var);
                }
                // c / (a*x^2 + b) -> (c / sqrt(a*b)) * atan(sqrt(a/b) * x)  (when a*b > 0)
                if let Some(q) = extract_poly_coeffs(right, var, 2)
                    && q.len() == 3
                    && q[1].is_zero()
                    && !q[0].is_zero()
                    && !q[2].is_zero()
                {
                    let same_sign = (q[0] > RBig::ZERO && q[2] > RBig::ZERO)
                        || (q[0] < RBig::ZERO && q[2] < RBig::ZERO);
                    if same_sign {
                        let neg = q[0] < RBig::ZERO;
                        let b = if neg { -q[0].clone() } else { q[0].clone() };
                        let a = if neg { -q[2].clone() } else { q[2].clone() };
                        if let (Some(sqrt_ab), Some(sqrt_a_over_b)) =
                            (exact_sqrt_expr(&a * &b), exact_sqrt_expr(&a / &b))
                        {
                            let num_c = if neg {
                                Expr::Unary {
                                    op: UnaryOp::Neg,
                                    expr: left.clone(),
                                }
                            } else {
                                (**left).clone()
                            };
                            let arg = Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(sqrt_a_over_b),
                                right: Box::new(Expr::Var(var.to_string())),
                            };
                            let cand = simplify_expr(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Binary {
                                    op: BinaryOp::Div,
                                    left: Box::new(num_c),
                                    right: Box::new(sqrt_ab),
                                }),
                                right: Box::new(Expr::Call {
                                    name: "atan".into(),
                                    args: vec![arg],
                                }),
                            });
                            if verify_antiderivative_ftc(expr, &cand, var) {
                                return Some((cand, AntiderivPlan::InverseTrig { kind: "arctan" }));
                            }
                        }
                    }
                }
                // c / sqrt(b - a*x^2) -> (c / sqrt(a)) * asin(sqrt(a/b) * x)  (when a > 0, b > 0)
                if let Expr::Call { name, args } = right.as_ref()
                    && name == "sqrt"
                    && args.len() == 1
                    && let Some(q) = extract_poly_coeffs(&args[0], var, 2)
                    && q.len() == 3
                    && q[1].is_zero()
                    && q[0] > RBig::ZERO
                    && q[2] < RBig::ZERO
                {
                    let b = q[0].clone();
                    let a = -q[2].clone();
                    if let (Some(sqrt_a), Some(sqrt_a_over_b)) =
                        (exact_sqrt_expr(a.clone()), exact_sqrt_expr(&a / &b))
                    {
                        let arg = Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(sqrt_a_over_b),
                            right: Box::new(Expr::Var(var.to_string())),
                        };
                        let cand = simplify_expr(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Div,
                                left: left.clone(),
                                right: Box::new(sqrt_a),
                            }),
                            right: Box::new(Expr::Call {
                                name: "asin".into(),
                                args: vec![arg],
                            }),
                        });
                        if verify_antiderivative_ftc(expr, &cand, var) {
                            return Some((cand, AntiderivPlan::InverseTrig { kind: "arcsin" }));
                        }
                    }
                }
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            // (a*x + b)^n -> (a*x + b)^(n+1) / (a*(n+1))  (for n != -1)
            if let Some((a, _b)) = extract_linear_arg(left, var)
                && !a.is_zero()
                && let Expr::Literal(ExactValue::Rational(n)) = right.as_ref()
            {
                let np1 = n + RBig::ONE;
                if np1.is_zero() {
                    let ln_abs = Expr::Call {
                        name: "ln".into(),
                        args: vec![Expr::Call {
                            name: "abs".into(),
                            args: vec![(**left).clone()],
                        }],
                    };
                    return Some((scale_expr(RBig::ONE / a, ln_abs), AntiderivPlan::Direct));
                }
                let denom = a * &np1;
                let pow_term = Expr::Binary {
                    op: BinaryOp::Pow,
                    left: left.clone(),
                    right: Box::new(Expr::Literal(ExactValue::Rational(np1))),
                };
                return Some((
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(pow_term),
                        right: Box::new(Expr::Literal(ExactValue::Rational(denom))),
                    },
                    AntiderivPlan::Direct,
                ));
            }
            // e^(a*x + b) -> (1/a) * e^(a*x + b)
            if matches!(left.as_ref(), Expr::Var(v) if v == "e")
                && let Some((a, _b)) = extract_linear_arg(right, var)
                && !a.is_zero()
            {
                return Some((
                    scale_expr(RBig::ONE / a, expr.clone()),
                    AntiderivPlan::Direct,
                ));
            }
            None
        }
        Expr::Call { name, args } if args.len() == 1 => {
            let u = &args[0];
            let (a, _b) = extract_linear_arg(u, var)?;
            if a.is_zero() {
                return None;
            }
            let inv_a = RBig::ONE / a;
            match name.as_str() {
                "sin" => Some((
                    scale_expr(
                        -inv_a,
                        Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "cos" => Some((
                    scale_expr(
                        inv_a,
                        Expr::Call {
                            name: "sin".into(),
                            args: vec![u.clone()],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "tan" => Some((
                    scale_expr(
                        -inv_a,
                        Expr::Call {
                            name: "ln".into(),
                            args: vec![Expr::Call {
                                name: "abs".into(),
                                args: vec![Expr::Call {
                                    name: "cos".into(),
                                    args: vec![u.clone()],
                                }],
                            }],
                        },
                    ),
                    AntiderivPlan::Direct,
                )),
                "exp" => Some((scale_expr(inv_a, expr.clone()), AntiderivPlan::Direct)),
                "sqrt" => {
                    // sqrt(ax+b) = (ax+b)^(1/2)
                    let half = RBig::from_parts(1u8.into(), 2u8.into());
                    let rew = Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(u.clone()),
                        right: Box::new(Expr::Literal(ExactValue::Rational(half))),
                    };
                    antideriv_direct(&rew, var)
                }
                _ => None,
            }
        }
        _ => None,
    }
}

/// Flattens top-level multiplications, unary negations, and divisions by rational constants
/// into `(scalar_multiplier, factors)`.
fn flatten_product_factors(expr: &Expr) -> (RBig, Vec<Expr>) {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => (r.clone(), Vec::new()),
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => flatten_product_factors(inner),
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (s, fs) = flatten_product_factors(inner);
            (-s, fs)
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let (sl, mut fl) = flatten_product_factors(left);
            let (sr, fr) = flatten_product_factors(right);
            fl.extend(fr);
            (sl * sr, fl)
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(r)) = right.as_ref()
                && !r.is_zero()
            {
                let (sl, fl) = flatten_product_factors(left);
                return (sl / r, fl);
            }
            (RBig::ONE, vec![expr.clone()])
        }
        _ => (RBig::ONE, vec![expr.clone()]),
    }
}

/// Tabular Integration by Parts (DI method) for `P(x) * dv(x)` where `P(x)` is a polynomial
/// (degree <= 6) and `dv(x)` is `e^(ax+b)`, `exp(ax+b)`, `sin(ax+b)`, `cos(ax+b)`, or `ln(ax+b)`.
fn try_integration_by_parts(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let (scalar, factors) = flatten_product_factors(expr);
    if scalar.is_zero() || factors.is_empty() {
        return None;
    }

    // Partition factors into polynomial factors and exactly one transcendental factor.
    let mut poly = vec![scalar];
    let mut special: Option<Expr> = None;

    for f in factors {
        if let Some(pf) = extract_poly_coeffs(&f, var, 6) {
            poly = poly_mul(&poly, &pf, 6)?;
        } else if special.is_none() {
            special = Some(f);
        } else {
            return None;
        }
    }

    let special = special?;

    // Standalone `c * ln(a*x + b)` via LIATE (`u = ln(a*x + b)`, `dv = c dx`).
    if poly.len() == 1
        && let Expr::Call { name, args } = &special
        && name == "ln"
        && args.len() == 1
        && let Some((a, b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
    {
        let c = poly[0].clone();
        let dv_expr = Expr::Literal(ExactValue::Rational(c.clone()));
        let du_expr = if b.is_zero() {
            Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(Expr::Var(var.to_string())),
            }
        } else {
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::Rational(a.clone()))),
                right: Box::new(args[0].clone()),
            })
        };
        let v_expr = if b.is_zero() {
            scale_expr(c.clone(), Expr::Var(var.to_string()))
        } else {
            poly_to_expr(&[&c * &b / &a, c.clone()], var)
        };
        let v_du_expr = Expr::Literal(ExactValue::Rational(c.clone()));
        let uv_term = Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(v_expr.clone()),
            right: Box::new(special.clone()),
        };
        let rem_term = scale_expr(c, Expr::Var(var.to_string()));
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Sub,
            left: Box::new(uv_term),
            right: Box::new(rem_term),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: special,
                    dv_expr,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows: Vec::new(),
                },
            ));
        }
    }

    // Require a non-constant polynomial factor for all other ByParts families.
    if poly.len() <= 1 {
        return None;
    }

    let poly_expr = poly_to_expr(&poly, var);

    // Case A: `P(x) * e^(a*x + b)` or `P(x) * exp(a*x + b)`
    let exp_arg = match &special {
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } if matches!(left.as_ref(), Expr::Var(v) if v == "e") => Some(right.as_ref()),
        Expr::Call { name, args } if name == "exp" && args.len() == 1 => Some(&args[0]),
        _ => None,
    };
    if let Some(arg) = exp_arg
        && let Some((a, _b)) = extract_linear_arg(arg, var)
        && !a.is_zero()
    {
        let inv_a = RBig::ONE / &a;
        let mut q = Vec::new();
        let mut cur_p = poly.clone();
        let mut factor = inv_a.clone(); // (-1)^k / a^(k+1)
        let mut inv_a_pow = inv_a.clone();
        let mut sign_pos = true;
        let mut tabular_rows = Vec::new();

        while !cur_p.is_empty() {
            let u_deriv = poly_to_expr(&cur_p, var);
            let v_integ = simplify_expr(&scale_expr(inv_a_pow.clone(), special.clone()));
            tabular_rows.push(ByPartsRow {
                sign_positive: sign_pos,
                u_deriv,
                v_integ,
            });
            let term = poly_scale(&cur_p, &factor);
            q = poly_add(&q, &term);
            cur_p = poly_derivative(&cur_p);
            factor = -&factor * &inv_a;
            inv_a_pow *= &inv_a;
            sign_pos = !sign_pos;
        }
        let q_expr = poly_to_expr(&q, var);
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(q_expr),
            right: Box::new(special.clone()),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = poly_to_expr(&poly_derivative(&poly), var);
            let v_expr = simplify_expr(&scale_expr(inv_a, special.clone()));
            let v_du_expr = simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(du_expr.clone()),
                right: Box::new(v_expr.clone()),
            });
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: poly_expr,
                    dv_expr: special,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows,
                },
            ));
        }
    }

    // Case B: `P(x) * sin(a*x + b)` or `P(x) * cos(a*x + b)`
    if let Expr::Call { name, args } = &special
        && matches!(name.as_str(), "sin" | "cos")
        && args.len() == 1
        && let Some((a, _b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
    {
        let u_arg = args[0].clone();
        let inv_a = RBig::ONE / &a;
        let mut q_sin: Vec<RBig> = Vec::new();
        let mut q_cos: Vec<RBig> = Vec::new();
        let mut cur_p = poly.clone();
        let mut is_sin = name == "sin";
        let mut v_sign = RBig::ONE;
        let mut di_sign = RBig::ONE;
        let mut inv_a_pow = RBig::ONE;
        let mut sign_pos = true;
        let mut tabular_rows = Vec::new();

        while !cur_p.is_empty() {
            // One integration step on current trig function:
            // int(sin) = -cos, int(cos) = +sin.
            if is_sin {
                is_sin = false;
                v_sign = -v_sign;
            } else {
                is_sin = true;
            }
            inv_a_pow *= &inv_a;
            let v_call = Expr::Call {
                name: if is_sin { "sin" } else { "cos" }.into(),
                args: vec![u_arg.clone()],
            };
            let v_integ = simplify_expr(&scale_expr(&v_sign * &inv_a_pow, v_call));
            tabular_rows.push(ByPartsRow {
                sign_positive: sign_pos,
                u_deriv: poly_to_expr(&cur_p, var),
                v_integ,
            });
            let coeff = &di_sign * &v_sign * &inv_a_pow;
            let scaled = poly_scale(&cur_p, &coeff);
            if is_sin {
                q_sin = poly_add(&q_sin, &scaled);
            } else {
                q_cos = poly_add(&q_cos, &scaled);
            }
            cur_p = poly_derivative(&cur_p);
            di_sign = -di_sign;
            sign_pos = !sign_pos;
        }

        let sin_part = if q_sin.is_empty() {
            None
        } else {
            Some(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(poly_to_expr(&q_sin, var)),
                right: Box::new(Expr::Call {
                    name: "sin".into(),
                    args: vec![u_arg.clone()],
                }),
            })
        };
        let cos_part = if q_cos.is_empty() {
            None
        } else {
            Some(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(poly_to_expr(&q_cos, var)),
                right: Box::new(Expr::Call {
                    name: "cos".into(),
                    args: vec![u_arg],
                }),
            })
        };
        let combined = match (sin_part, cos_part) {
            (Some(s), Some(c)) => Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(s),
                right: Box::new(c),
            },
            (Some(s), None) => s,
            (None, Some(c)) => c,
            (None, None) => return None,
        };
        let cand = simplify_expr(&combined);
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = poly_to_expr(&poly_derivative(&poly), var);
            let v_expr = tabular_rows[0].v_integ.clone();
            let v_du_expr = simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(du_expr.clone()),
                right: Box::new(v_expr.clone()),
            });
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: poly_expr,
                    dv_expr: special,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows,
                },
            ));
        }
    }

    // Case C: `P(x) * ln(a*x)` (LIATE: `u = ln(a*x)`, `dv = P(x) dx`)
    if let Expr::Call { name, args } = &special
        && name == "ln"
        && args.len() == 1
        && let Some((a, b)) = extract_linear_arg(&args[0], var)
        && !a.is_zero()
        && b.is_zero()
    {
        let mut q_ln = vec![RBig::ZERO; poly.len() + 1];
        let mut q_rem = vec![RBig::ZERO; poly.len() + 1];
        let mut q_v_du = vec![RBig::ZERO; poly.len()];
        for (k, c) in poly.iter().enumerate() {
            if c.is_zero() {
                continue;
            }
            let kp1 = RBig::from((k + 1) as i64);
            q_ln[k + 1] = c / &kp1;
            q_rem[k + 1] = -(c / (&kp1 * &kp1));
            q_v_du[k] = c / &kp1;
        }
        let v_expr = poly_to_expr(&q_ln, var);
        let ln_term = Expr::Binary {
            op: BinaryOp::Mul,
            left: Box::new(v_expr.clone()),
            right: Box::new(special.clone()),
        };
        let rem_term = poly_to_expr(&q_rem, var);
        let cand = simplify_expr(&Expr::Binary {
            op: BinaryOp::Add,
            left: Box::new(ln_term),
            right: Box::new(rem_term),
        });
        if verify_antiderivative_ftc(expr, &cand, var) {
            let du_expr = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(Expr::Var(var.to_string())),
            };
            let v_du_expr = poly_to_expr(&q_v_du, var);
            return Some((
                cand,
                AntiderivPlan::ByParts {
                    u_expr: special,
                    dv_expr: poly_expr,
                    du_expr,
                    v_expr,
                    v_du_expr,
                    tabular_rows: Vec::new(),
                },
            ));
        }
    }

    None
}

#[derive(Debug, Clone, PartialEq)]
enum OuterSubKind {
    Inv,
    Pow(RBig),
    Sin,
    Cos,
    Tan,
    Exp,
    ExpE,
    Ln,
}

fn push_sub_candidate(
    list: &mut Vec<(Expr, Vec<OuterSubKind>)>,
    u: Expr,
    kind: OuterSubKind,
    var: &str,
) {
    if !u.referenced_vars().contains(var) || matches!(&u, Expr::Var(v) if v == var) {
        return;
    }
    if let Some((_, kinds)) = list.iter_mut().find(|(existing, _)| existing == &u) {
        if !kinds.contains(&kind) {
            kinds.push(kind);
        }
    } else {
        list.push((u, vec![kind]));
    }
}

fn collect_u_sub_candidates(
    expr: &Expr,
    var: &str,
    in_denom: bool,
    out: &mut Vec<(Expr, Vec<OuterSubKind>)>,
) {
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Matrix(_) | Expr::Series { .. } => {}
        Expr::Unary { expr: inner, .. } => {
            collect_u_sub_candidates(inner, var, in_denom, out);
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Div => {
                collect_u_sub_candidates(left, var, in_denom, out);
                if right.referenced_vars().contains(var) {
                    push_sub_candidate(out, (**right).clone(), OuterSubKind::Inv, var);
                }
                collect_u_sub_candidates(right, var, !in_denom, out);
            }
            BinaryOp::Pow => {
                if matches!(left.as_ref(), Expr::Var(v) if v == "e")
                    && right.referenced_vars().contains(var)
                {
                    push_sub_candidate(out, (**right).clone(), OuterSubKind::ExpE, var);
                    push_sub_candidate(
                        out,
                        expr.clone(),
                        if in_denom {
                            OuterSubKind::Inv
                        } else {
                            OuterSubKind::Pow(RBig::ONE)
                        },
                        var,
                    );
                } else if left.referenced_vars().contains(var)
                    && let Expr::Literal(ExactValue::Rational(n)) = right.as_ref()
                {
                    let eff_n = if in_denom { -n.clone() } else { n.clone() };
                    let kind = if eff_n == RBig::from(-1) {
                        OuterSubKind::Inv
                    } else {
                        OuterSubKind::Pow(eff_n)
                    };
                    push_sub_candidate(out, (**left).clone(), kind, var);
                }
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
            BinaryOp::Mul => {
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
            BinaryOp::Add | BinaryOp::Sub => {
                if in_denom && expr.referenced_vars().contains(var) {
                    push_sub_candidate(out, expr.clone(), OuterSubKind::Inv, var);
                }
                collect_u_sub_candidates(left, var, in_denom, out);
                collect_u_sub_candidates(right, var, in_denom, out);
            }
        },
        Expr::Call { name, args } if args.len() == 1 => {
            let arg = &args[0];
            if arg.referenced_vars().contains(var) {
                match name.as_str() {
                    "sqrt" => {
                        let half = RBig::from_parts(1u8.into(), 2u8.into());
                        let exp = if in_denom { -half } else { half };
                        push_sub_candidate(out, arg.clone(), OuterSubKind::Pow(exp), var);
                    }
                    "sin" => push_sub_candidate(out, arg.clone(), OuterSubKind::Sin, var),
                    "cos" => push_sub_candidate(out, arg.clone(), OuterSubKind::Cos, var),
                    "tan" => push_sub_candidate(out, arg.clone(), OuterSubKind::Tan, var),
                    "exp" => push_sub_candidate(out, arg.clone(), OuterSubKind::Exp, var),
                    "ln" => push_sub_candidate(out, arg.clone(), OuterSubKind::Ln, var),
                    _ => {}
                }
                // Also register the function call itself as a candidate `u`
                // (e.g., `sin(x)^2 * cos(x)`, `ln(x) / x`, `1 / (x * ln(x))`, `cos(x) * e^sin(x)`).
                if matches!(name.as_str(), "sin" | "cos" | "tan" | "ln" | "exp" | "sqrt") {
                    push_sub_candidate(
                        out,
                        expr.clone(),
                        if in_denom {
                            OuterSubKind::Inv
                        } else {
                            OuterSubKind::Pow(RBig::ONE)
                        },
                        var,
                    );
                }
            }
            collect_u_sub_candidates(arg, var, in_denom, out);
        }
        Expr::Call { args, .. } => {
            for a in args {
                collect_u_sub_candidates(a, var, in_denom, out);
            }
        }
    }
}

/// Builds `(g(u), G(u))` where `dG/du = g(u)` for a `u`-substitution outer template.
fn build_outer_template(u: &Expr, kind: &OuterSubKind) -> Option<(Expr, Expr)> {
    let half = RBig::from_parts(1u8.into(), 2u8.into());
    match kind {
        OuterSubKind::Inv => {
            let g = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(Expr::Literal(ExactValue::one())),
                right: Box::new(u.clone()),
            };
            let big_g = Expr::Call {
                name: "ln".into(),
                args: vec![Expr::Call {
                    name: "abs".into(),
                    args: vec![u.clone()],
                }],
            };
            Some((g, big_g))
        }
        OuterSubKind::Pow(n) => {
            let np1 = n + RBig::ONE;
            if np1.is_zero() {
                return build_outer_template(u, &OuterSubKind::Inv);
            }
            let g = if *n == -half.clone() {
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Call {
                        name: "sqrt".into(),
                        args: vec![u.clone()],
                    }),
                }
            } else if *n == half {
                Expr::Call {
                    name: "sqrt".into(),
                    args: vec![u.clone()],
                }
            } else {
                power_expr(u.clone(), n.clone())
            };
            let pow_u = if np1 == half {
                Expr::Call {
                    name: "sqrt".into(),
                    args: vec![u.clone()],
                }
            } else if np1 < RBig::ZERO {
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(power_expr(u.clone(), -np1.clone())),
                }
            } else {
                power_expr(u.clone(), np1.clone())
            };
            let big_g = scale_expr(RBig::ONE / np1, pow_u);
            Some((g, big_g))
        }
        OuterSubKind::Sin => Some((
            Expr::Call {
                name: "sin".into(),
                args: vec![u.clone()],
            },
            Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(Expr::Call {
                    name: "cos".into(),
                    args: vec![u.clone()],
                }),
            },
        )),
        OuterSubKind::Cos => Some((
            Expr::Call {
                name: "cos".into(),
                args: vec![u.clone()],
            },
            Expr::Call {
                name: "sin".into(),
                args: vec![u.clone()],
            },
        )),
        OuterSubKind::Tan => Some((
            Expr::Call {
                name: "tan".into(),
                args: vec![u.clone()],
            },
            Expr::Unary {
                op: UnaryOp::Neg,
                expr: Box::new(Expr::Call {
                    name: "ln".into(),
                    args: vec![Expr::Call {
                        name: "abs".into(),
                        args: vec![Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        }],
                    }],
                }),
            },
        )),
        OuterSubKind::Exp => {
            let e = Expr::Call {
                name: "exp".into(),
                args: vec![u.clone()],
            };
            Some((e.clone(), e))
        }
        OuterSubKind::ExpE => {
            let e = Expr::Binary {
                op: BinaryOp::Pow,
                left: Box::new(Expr::Var("e".into())),
                right: Box::new(u.clone()),
            };
            Some((e.clone(), e))
        }
        OuterSubKind::Ln => {
            let g = Expr::Call {
                name: "ln".into(),
                args: vec![u.clone()],
            };
            let big_g = Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(Expr::Binary {
                    op: BinaryOp::Mul,
                    left: Box::new(u.clone()),
                    right: Box::new(g.clone()),
                }),
                right: Box::new(u.clone()),
            };
            Some((g, big_g))
        }
    }
}

/// Attempts `u`-substitution `∫ c · g(u(x)) · u'(x) dx = c · G(u(x))` with mandatory FTC verification.
fn try_u_substitution(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let mut candidates: Vec<(Expr, Vec<OuterSubKind>)> = Vec::new();
    collect_u_sub_candidates(expr, var, false, &mut candidates);
    if candidates.is_empty() {
        return None;
    }

    let empty = BTreeMap::new();
    with_angle_unit(AngleUnit::Rad, || {
        for (u_expr, kinds) in candidates {
            let Ok(du_expr) = differentiate_expr(&u_expr, var) else {
                continue;
            };
            if is_zero_lit(&du_expr) {
                continue;
            }
            for kind in &kinds {
                let Some((g_u, _big_g_u)) = build_outer_template(&u_expr, kind) else {
                    continue;
                };
                // Check whether `expr(x) / (g(u(x)) * u'(x))` is a constant rational `c`.
                let mut ratio: Option<f64> = None;
                let mut consistent = true;
                let mut hits = 0usize;
                for x in FTC_TEST_XS {
                    let fx = expr.eval_f64(var, x, &empty);
                    let gx = g_u.eval_f64(var, x, &empty);
                    let dux = du_expr.eval_f64(var, x, &empty);
                    let denom = gx * dux;
                    if !fx.is_finite() || !denom.is_finite() || denom.abs() < 1e-10 {
                        continue;
                    }
                    let r = fx / denom;
                    if !r.is_finite() {
                        continue;
                    }
                    match ratio {
                        None => {
                            ratio = Some(r);
                            hits += 1;
                        }
                        Some(prev) => {
                            if (r - prev).abs() <= 1e-6 * (1.0 + prev.abs()) {
                                hits += 1;
                            } else {
                                consistent = false;
                                break;
                            }
                        }
                    }
                }
                if !consistent || hits < 3 {
                    continue;
                }
                let Some(c_val) = ratio else {
                    continue;
                };
                let Some(c_rat) = snap_to_small_rational(c_val) else {
                    continue;
                };
                // Avoid variable collision when the integration variable is already `u`.
                let sub_var = if var == "u" { "w" } else { "u" };
                let sub_var_expr = Expr::Var(sub_var.to_string());
                let Some((g_sym, big_g_sym)) = build_outer_template(&sub_var_expr, kind) else {
                    continue;
                };
                let integrand_in_u = simplify_expr(&scale_expr(c_rat.clone(), g_sym));
                let antideriv_in_u = simplify_expr(&scale_expr(c_rat, big_g_sym));
                let cand_raw = simplify_expr(&substitute_expr(&antideriv_in_u, sub_var, &u_expr));
                let (cand, _) = strip_positive_ln_abs(&cand_raw, var);
                if verify_antiderivative_ftc(expr, &cand, var) {
                    return Some((
                        cand,
                        AntiderivPlan::Substitution {
                            sub_var: sub_var.to_string(),
                            u_expr,
                            du_expr,
                            integrand_in_u,
                            antideriv_in_u,
                        },
                    ));
                }
            }
        }
        None
    })
}

/// If `expr` is affine `a*var + b` with exact rational `(a, b)`, returns `Some((a, b))`.
fn extract_linear_arg(expr: &Expr, var: &str) -> Option<(RBig, RBig)> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some((RBig::ZERO, r.clone())),
        Expr::Var(n) if n == var => Some((RBig::ONE, RBig::ZERO)),
        Expr::Unary { op, expr: inner } => {
            let (a, b) = extract_linear_arg(inner, var)?;
            Some(match op {
                UnaryOp::Pos => (a, b),
                UnaryOp::Neg => (-a, -b),
            })
        }
        Expr::Binary { op, left, right } => {
            let (al, bl) = extract_linear_arg(left, var)?;
            let (ar, br) = extract_linear_arg(right, var)?;
            match op {
                BinaryOp::Add => Some((al + ar, bl + br)),
                BinaryOp::Sub => Some((al - ar, bl - br)),
                BinaryOp::Mul => {
                    if al.is_zero() {
                        Some((&bl * &ar, &bl * &br))
                    } else if ar.is_zero() {
                        Some((&al * &br, &bl * &br))
                    } else {
                        None
                    }
                }
                BinaryOp::Div if ar.is_zero() && !br.is_zero() => Some((al / &br, bl / &br)),
                _ => None,
            }
        }
        _ => None,
    }
}
