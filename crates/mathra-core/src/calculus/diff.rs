use std::collections::BTreeMap;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::query::{format_integrand_latex, parse_calculus_query};
use super::simplify::{
    extract_poly_coeffs, is_neg_one_lit, is_one_lit, poly_to_expr, simplify_expr,
    simplify_rational_poly_quotient,
};
use super::visual::{build_derivative_tangent_visual, build_stationary_curve_visual};
use super::{CalculusQuery, StationaryMarker};

/// Computes the exact simplified symbolic derivative `d(expr)/d(var)`.
pub fn differentiate_expr(expr: &Expr, var: &str) -> Result<Expr, MathError> {
    let raw = diff_raw(expr, var)?;
    let simplified = simplify_expr(&raw);
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &simplified
        && let Some((rat_simplified, _)) = simplify_rational_poly_quotient(left, right, var)
    {
        return Ok(rat_simplified);
    }
    Ok(simplified)
}

fn diff_raw(expr: &Expr, var: &str) -> Result<Expr, MathError> {
    if !expr.referenced_vars().contains(var) {
        return Ok(Expr::Literal(ExactValue::zero()));
    }

    match expr {
        Expr::Literal(_) => Ok(Expr::Literal(ExactValue::zero())),
        Expr::Var(name) => Ok(if name == var {
            Expr::Literal(ExactValue::one())
        } else {
            Expr::Literal(ExactValue::zero())
        }),
        Expr::Unary { op, expr: inner } => {
            let d = diff_raw(inner, var)?;
            Ok(match op {
                UnaryOp::Pos => d,
                UnaryOp::Neg => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(d),
                },
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => Ok(Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(diff_raw(left, var)?),
                right: Box::new(diff_raw(right, var)?),
            }),
            BinaryOp::Sub => Ok(Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(diff_raw(left, var)?),
                right: Box::new(diff_raw(right, var)?),
            }),
            BinaryOp::Mul => {
                // Constant multiple shortcut keeps AST super clean.
                if !left.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(diff_raw(right, var)?),
                    });
                }
                if !right.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(diff_raw(left, var)?),
                        right: right.clone(),
                    });
                }
                // Product rule: u'v + uv'
                let du = diff_raw(left, var)?;
                let dv = diff_raw(right, var)?;
                Ok(Expr::Binary {
                    op: BinaryOp::Add,
                    left: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(du),
                        right: right.clone(),
                    }),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(dv),
                    }),
                })
            }
            BinaryOp::Div => {
                if !right.referenced_vars().contains(var) {
                    return Ok(Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(diff_raw(left, var)?),
                        right: right.clone(),
                    });
                }
                // Quotient rule: (u'v - uv') / v^2
                let du = diff_raw(left, var)?;
                let dv = diff_raw(right, var)?;
                let num = Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(du),
                        right: right.clone(),
                    }),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: left.clone(),
                        right: Box::new(dv),
                    }),
                };
                let den = Expr::Binary {
                    op: BinaryOp::Pow,
                    left: right.clone(),
                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                };
                Ok(Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(num),
                    right: Box::new(den),
                })
            }
            BinaryOp::Pow => {
                let l_has = left.referenced_vars().contains(var);
                let r_has = right.referenced_vars().contains(var);
                match (l_has, r_has) {
                    // Power + Chain rule: n * u^(n - 1) * u'
                    (true, false) => {
                        let du = diff_raw(left, var)?;
                        let exp_minus_1 = Expr::Binary {
                            op: BinaryOp::Sub,
                            left: right.clone(),
                            right: Box::new(Expr::Literal(ExactValue::one())),
                        };
                        let u_pow = Expr::Binary {
                            op: BinaryOp::Pow,
                            left: left.clone(),
                            right: Box::new(exp_minus_1),
                        };
                        Ok(Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: right.clone(),
                                right: Box::new(u_pow),
                            }),
                            right: Box::new(du),
                        })
                    }
                    // Exponential rule: a^v * ln(a) * v' (or e^v * v')
                    (false, true) => {
                        let dv = diff_raw(right, var)?;
                        let is_e = matches!(left.as_ref(), Expr::Var(n) if n == "e");
                        if is_e {
                            Ok(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(expr.clone()),
                                right: Box::new(dv),
                            })
                        } else {
                            let ln_a = Expr::Call {
                                name: "ln".to_string(),
                                args: vec![(**left).clone()],
                            };
                            Ok(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Binary {
                                    op: BinaryOp::Mul,
                                    left: Box::new(expr.clone()),
                                    right: Box::new(ln_a),
                                }),
                                right: Box::new(dv),
                            })
                        }
                    }
                    // General logarithmic differentiation: u^v * (v' ln(u) + v * u'/u)
                    (true, true) => {
                        let du = diff_raw(left, var)?;
                        let dv = diff_raw(right, var)?;
                        let term1 = Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(dv),
                            right: Box::new(Expr::Call {
                                name: "ln".to_string(),
                                args: vec![(**left).clone()],
                            }),
                        };
                        let term2 = Expr::Binary {
                            op: BinaryOp::Div,
                            left: Box::new(Expr::Binary {
                                op: BinaryOp::Mul,
                                left: right.clone(),
                                right: Box::new(du),
                            }),
                            right: left.clone(),
                        };
                        Ok(Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(expr.clone()),
                            right: Box::new(Expr::Binary {
                                op: BinaryOp::Add,
                                left: Box::new(term1),
                                right: Box::new(term2),
                            }),
                        })
                    }
                    (false, false) => Ok(Expr::Literal(ExactValue::zero())),
                }
            }
        },
        Expr::Call { name, args } if args.len() == 1 => {
            let u = &args[0];
            let du = diff_raw(u, var)?;
            let outer_prime = match name.as_str() {
                "sin" => Expr::Call {
                    name: "cos".into(),
                    args: vec![u.clone()],
                },
                "cos" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Call {
                        name: "sin".into(),
                        args: vec![u.clone()],
                    }),
                },
                "tan" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(Expr::Call {
                            name: "cos".into(),
                            args: vec![u.clone()],
                        }),
                        right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                    }),
                },
                "sec" => Expr::Binary {
                    op: BinaryOp::Mul,
                    left: Box::new(Expr::Call {
                        name: "sec".into(),
                        args: vec![u.clone()],
                    }),
                    right: Box::new(Expr::Call {
                        name: "tan".into(),
                        args: vec![u.clone()],
                    }),
                },
                "csc" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(Expr::Call {
                            name: "csc".into(),
                            args: vec![u.clone()],
                        }),
                        right: Box::new(Expr::Call {
                            name: "cot".into(),
                            args: vec![u.clone()],
                        }),
                    }),
                },
                "cot" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(Expr::Call {
                            name: "csc".into(),
                            args: vec![u.clone()],
                        }),
                        right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                    }),
                },
                "exp" => Expr::Call {
                    name: "exp".into(),
                    args: vec![u.clone()],
                },
                "ln" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(u.clone()),
                },
                "log" | "log10" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(u.clone()),
                        right: Box::new(Expr::Call {
                            name: "ln".into(),
                            args: vec![Expr::Literal(ExactValue::from_int(10))],
                        }),
                    }),
                },
                "sqrt" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(Expr::Literal(ExactValue::from_int(2))),
                        right: Box::new(Expr::Call {
                            name: "sqrt".into(),
                            args: vec![u.clone()],
                        }),
                    }),
                },
                "asin" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Call {
                        name: "sqrt".into(),
                        args: vec![Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(Expr::Literal(ExactValue::one())),
                            right: Box::new(Expr::Binary {
                                op: BinaryOp::Pow,
                                left: Box::new(u.clone()),
                                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                            }),
                        }],
                    }),
                },
                "acos" => Expr::Unary {
                    op: UnaryOp::Neg,
                    expr: Box::new(Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(Expr::Literal(ExactValue::one())),
                        right: Box::new(Expr::Call {
                            name: "sqrt".into(),
                            args: vec![Expr::Binary {
                                op: BinaryOp::Sub,
                                left: Box::new(Expr::Literal(ExactValue::one())),
                                right: Box::new(Expr::Binary {
                                    op: BinaryOp::Pow,
                                    left: Box::new(u.clone()),
                                    right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                                }),
                            }],
                        }),
                    }),
                },
                "atan" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Add,
                        left: Box::new(Expr::Literal(ExactValue::one())),
                        right: Box::new(Expr::Binary {
                            op: BinaryOp::Pow,
                            left: Box::new(u.clone()),
                            right: Box::new(Expr::Literal(ExactValue::from_int(2))),
                        }),
                    }),
                },
                "abs" => Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(u.clone()),
                    right: Box::new(Expr::Call {
                        name: "abs".into(),
                        args: vec![u.clone()],
                    }),
                },
                _ => {
                    return Err(MathError::InvalidStepInput(format!(
                        "Turunan fungsi `{name}` belum didukung"
                    )));
                }
            };
            Ok(Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(outer_prime),
                right: Box::new(du),
            })
        }
        Expr::Call { name, args } if name == "log_base" && args.len() == 2 => {
            let base = &args[0];
            let u = &args[1];
            if !base.referenced_vars().contains(var) {
                let du = diff_raw(u, var)?;
                let outer_prime = Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Literal(ExactValue::one())),
                    right: Box::new(Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(u.clone()),
                        right: Box::new(Expr::Call {
                            name: "ln".into(),
                            args: vec![base.clone()],
                        }),
                    }),
                };
                Ok(Expr::Binary {
                    op: BinaryOp::Mul,
                    left: Box::new(outer_prime),
                    right: Box::new(du),
                })
            } else {
                // Variable base `log_{a(x)}(u(x)) = ln(u) / ln(a)`
                let rewritten = Expr::Binary {
                    op: BinaryOp::Div,
                    left: Box::new(Expr::Call {
                        name: "ln".into(),
                        args: vec![u.clone()],
                    }),
                    right: Box::new(Expr::Call {
                        name: "ln".into(),
                        args: vec![base.clone()],
                    }),
                };
                diff_raw(&rewritten, var)
            }
        }
        _ => Err(MathError::InvalidStepInput(
            "Bentuk ekspresi ini belum mendukung turunan simbolik".to_string(),
        )),
    }
}

/// Identifies the top-level differentiation rule used for human-friendly step descriptions.
fn describe_diff_rule(expr: &Expr, var: &str) -> &'static str {
    if !expr.referenced_vars().contains(var) {
        return "Aturan konstanta: turunan konstanta adalah 0";
    }
    match expr {
        Expr::Var(_) => "Aturan variabel: turunan terhadap variabel sendiri adalah 1",
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } => "Aturan penjumlahan/pengurangan: turunkan tiap suku",
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if left.referenced_vars().contains(var) && right.referenced_vars().contains(var) {
                "Aturan perkalian: $(u \\cdot v)' = u' \\cdot v + u \\cdot v'$"
            } else {
                "Aturan pengali konstanta: $(c \\cdot u)' = c \\cdot u'$"
            }
        }
        Expr::Binary {
            op: BinaryOp::Div,
            right,
            ..
        } => {
            if right.referenced_vars().contains(var) {
                "Aturan pembagian: $\\left(\\frac{u}{v}\\right)' = \\frac{u' \\cdot v - u \\cdot v'}{v^{2}}$"
            } else {
                "Aturan pembagi konstanta"
            }
        }
        Expr::Binary {
            op: BinaryOp::Pow, ..
        } => "Aturan pangkat dan rantai: $(u^{n})' = n u^{n-1} \\cdot u'$",
        Expr::Call { .. } => "Aturan turunan fungsi dan rantai: $(f(u))' = f'(u) \\cdot u'$",
        _ => "Turunkan ekspresi secara simbolik",
    }
}

// =============================================================================
// 3. EXACT ANTIDERIVATIVE & ADAPTIVE GAUSS-KRONROD DEFINITE INTEGRAL
// =============================================================================

/// Structurally substitutes `var` with `value` without evaluating or simplifying the AST,
/// preserving the raw substituted expression so students can see where numbers come from
/// before exact `RBig` evaluation (Show-Before-Eval).
#[must_use]
pub fn substitute_unevaluated(expr: &Expr, var: &str, value: &Expr) -> Expr {
    let safe_val = match value {
        Expr::Literal(v) if v.is_negative() => Expr::Unary {
            op: UnaryOp::Neg,
            expr: Box::new(Expr::Literal(v.abs())),
        },
        other => other.clone(),
    };
    substitute_expr(expr, var, &safe_val)
}

pub(super) fn format_unevaluated_diff(expr: &Expr, var: &str, upper: &Expr, lower: &Expr) -> String {
    let hi = substitute_unevaluated(expr, var, upper);
    let lo = substitute_unevaluated(expr, var, lower);
    let hi_is_sum = matches!(
        hi,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        }
    );
    let lo_needs_paren = matches!(
        lo,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } | Expr::Unary {
            op: UnaryOp::Neg,
            ..
        }
    ) || lo.to_latex().starts_with('-');
    let hi_raw = super::integral_substeps::polish_mul_neg_latex(&hi.to_latex());
    let lo_raw = super::integral_substeps::polish_mul_neg_latex(&lo.to_latex());
    let hi_tex = if hi_is_sum {
        format!(r"\left({hi_raw}\right)")
    } else {
        hi_raw
    };
    let lo_tex = if lo_needs_paren {
        format!(r"\left({lo_raw}\right)")
    } else {
        lo_raw
    };
    format!("{hi_tex} - {lo_tex}")
}

pub(super) fn format_diff_term_latex(expr: &Expr, var: &str) -> String {
    if is_one_lit(expr) {
        return format!("d{var}");
    }
    if is_neg_one_lit(expr) {
        return format!("-d{var}");
    }
    format!(r"{}\, d{var}", format_integrand_latex(expr))
}

fn build_derivative_sub_steps(ast: &Expr, var: &str, deriv: &Expr) -> Vec<LinearStep> {
    let mul_pair_expr = |a: &Expr, b: &Expr| -> Expr {
        if is_one_lit(a) {
            b.clone()
        } else if is_one_lit(b) {
            a.clone()
        } else {
            Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(a.clone()),
                right: Box::new(b.clone()),
            }
        }
    };

    match ast {
        Expr::Binary {
            op: BinaryOp::Div,
            left: u,
            right: v,
        } if v.referenced_vars().contains(var) => {
            let (Ok(du), Ok(dv)) = (differentiate_expr(u, var), differentiate_expr(v, var)) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", u.to_latex(), du.to_latex());
            let v_s = format!(r"v = {}, \quad v' = {}", v.to_latex(), dv.to_latex());
            let num_raw_expr = Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(mul_pair_expr(&du, v)),
                right: Box::new(mul_pair_expr(u, &dv)),
            };
            let den_sq_expr = Expr::Binary {
                op: BinaryOp::Pow,
                left: v.clone(),
                right: Box::new(Expr::Literal(ExactValue::from_int(2))),
            };
            let raw_formula = Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(num_raw_expr.clone()),
                right: Box::new(den_sq_expr.clone()),
            }
            .to_latex();

            let cancelled_note = match simplify_rational_poly_quotient(&num_raw_expr, &den_sq_expr, var) {
                Some((_, true)) => {
                    let expanded_num_tex = extract_poly_coeffs(&num_raw_expr, var, 12)
                        .map(|p| poly_to_expr(&p, var).to_latex());
                    if let Some(exp_tex) = expanded_num_tex {
                        format!(
                            "Jabarkan pembilang menjadi ${exp_tex}$, lalu coret faktor sama (berlaku untuk ${} \\neq 0$)",
                            v.to_latex()
                        )
                    } else {
                        format!(
                            "Coret faktor sama pada pembilang dan penyebut (berlaku untuk ${} \\neq 0$)",
                            v.to_latex()
                        )
                    }
                }
                _ => "Jabarkan pembilang lalu sederhanakan hasil akhirnya".to_string(),
            };

            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Ambil pembilang $u$ lalu cari turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Ambil penyebut $v$ lalu cari turunannya $v'$",
                    v_s.clone(),
                    v_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    r"Masukkan ke rumus pembagian $\frac{u'v - uv'}{v^{2}}$",
                    raw_formula.clone(),
                    raw_formula,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    cancelled_note,
                    format!("f'({var})"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left: u,
            right: v,
        } if u.referenced_vars().contains(var) && v.referenced_vars().contains(var) => {
            let (Ok(du), Ok(dv)) = (differentiate_expr(u, var), differentiate_expr(v, var)) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", u.to_latex(), du.to_latex());
            let v_s = format!(r"v = {}, \quad v' = {}", v.to_latex(), dv.to_latex());
            let raw_formula = Expr::Binary {
                op: BinaryOp::Add,
                left: Box::new(mul_pair_expr(&du, v)),
                right: Box::new(mul_pair_expr(u, &dv)),
            }
            .to_latex();
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai faktor pertama $u$ dan turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai faktor kedua $v$ dan turunannya $v'$",
                    v_s.clone(),
                    v_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Masukkan ke rumus perkalian $u'v + uv'$",
                    raw_formula.clone(),
                    raw_formula,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Sederhanakan suku-sukunya",
                    format!("f'({var})"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left: inner,
            right: exp,
        } if inner.referenced_vars().contains(var)
            && !matches!(inner.as_ref(), Expr::Var(v) if v == var)
            && !exp.referenced_vars().contains(var) =>
        {
            let Ok(du) = differentiate_expr(inner, var) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", inner.to_latex(), du.to_latex());
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Misalkan bagian dalam kurung sebagai $u$, lalu turunkan",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Turunkan pangkat luar lalu kalikan dengan $u'$",
                    format!(r"\frac{{d}}{{d{var}}}\left(u^{{{}}}\right) \cdot u'", exp.to_latex()),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Call { name, args }
            if args.len() == 1
                && args[0].referenced_vars().contains(var)
                && !matches!(&args[0], Expr::Var(v) if v == var) =>
        {
            let inner = &args[0];
            let Ok(du) = differentiate_expr(inner, var) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", inner.to_latex(), du.to_latex());
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai isi fungsi sebagai $u$ lalu cari turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan fungsi luar $\\operatorname{{{name}}}(u)$ lalu kalikan dengan $u'$"),
                    format!(r"\left(\operatorname{{{name}}}(u)\right)' \cdot u'"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Call { name, args }
            if name == "log_base"
                && args.len() == 2
                && !args[0].referenced_vars().contains(var)
                && args[1].referenced_vars().contains(var)
                && !matches!(&args[1], Expr::Var(v) if v == var) =>
        {
            let base = &args[0];
            let inner = &args[1];
            let Ok(du) = differentiate_expr(inner, var) else {
                return Vec::new();
            };
            let u_s = format!(r"u = {}, \quad u' = {}", inner.to_latex(), du.to_latex());
            let base_tex = base.to_latex();
            vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    "Tandai numerus logaritma sebagai $u$ lalu cari turunannya $u'$",
                    u_s.clone(),
                    u_s,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        r"Gunakan aturan turunan logaritma berbasis $\left(\log_{{{base_tex}}}(u)\right)' = \frac{{u'}}{{u \ln\left({base_tex}\right)}}$"
                    ),
                    format!(r"\frac{{u'}}{{u \ln\left({base_tex}\right)}}"),
                    deriv.to_latex(),
                ),
            ]
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        } => {
            fn collect_diff_terms(expr: &Expr, is_neg: bool, out: &mut Vec<(bool, Expr)>) {
                match expr {
                    Expr::Binary {
                        op: BinaryOp::Add,
                        left,
                        right,
                    } => {
                        collect_diff_terms(left, is_neg, out);
                        collect_diff_terms(right, is_neg, out);
                    }
                    Expr::Binary {
                        op: BinaryOp::Sub,
                        left,
                        right,
                    } => {
                        collect_diff_terms(left, is_neg, out);
                        collect_diff_terms(right, !is_neg, out);
                    }
                    Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } => collect_diff_terms(inner, !is_neg, out),
                    Expr::Unary {
                        op: UnaryOp::Pos,
                        expr: inner,
                    } => collect_diff_terms(inner, is_neg, out),
                    other => out.push((is_neg, other.clone())),
                }
            }
            let mut terms = Vec::new();
            collect_diff_terms(ast, false, &mut terms);
            if terms.len() < 2 || terms.len() > 6 {
                return Vec::new();
            }
            let mut subs = Vec::new();
            for (is_neg, term) in terms {
                let signed = if is_neg {
                    simplify_expr(&Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(term),
                    })
                } else {
                    term
                };
                let Ok(dt) = differentiate_expr(&signed, var) else {
                    continue;
                };
                let t_tex = signed.to_latex();
                let desc = if !signed.referenced_vars().contains(var) {
                    "Turunan konstanta selalu bernilai $0$".to_string()
                } else {
                    format!("Turunkan suku ${t_tex}$ terhadap ${var}$")
                };
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    desc,
                    format!(r"\frac{{d}}{{d{var}}}\left({t_tex}\right)"),
                    dt.to_latex(),
                ));
            }
            subs
        }
        _ => Vec::new(),
    }
}

pub(super) fn substitute_expr(expr: &Expr, var: &str, replacement: &Expr) -> Expr {
    match expr {
        Expr::Literal(_) => expr.clone(),
        Expr::Var(n) if n == var => replacement.clone(),
        Expr::Var(_) => expr.clone(),
        Expr::Unary { op, expr: inner } => Expr::Unary {
            op: *op,
            expr: Box::new(substitute_expr(inner, var, replacement)),
        },
        Expr::Binary { op, left, right } => Expr::Binary {
            op: *op,
            left: Box::new(substitute_expr(left, var, replacement)),
            right: Box::new(substitute_expr(right, var, replacement)),
        },
        Expr::Call { name, args } => Expr::Call {
            name: name.clone(),
            args: args
                .iter()
                .map(|a| substitute_expr(a, var, replacement))
                .collect(),
        },
        Expr::Matrix(rows) => Expr::Matrix(
            rows.iter()
                .map(|r| {
                    r.iter()
                        .map(|c| substitute_expr(c, var, replacement))
                        .collect()
                })
                .collect(),
        ),
        Expr::Series {
            is_product,
            var: s_var,
            start,
            end,
            body,
        } => Expr::Series {
            is_product: *is_product,
            var: s_var.clone(),
            start: Box::new(substitute_expr(start, var, replacement)),
            end: Box::new(substitute_expr(end, var, replacement)),
            body: if s_var == var {
                body.clone()
            } else {
                Box::new(substitute_expr(body, var, replacement))
            },
        },
    }
}

pub(super) fn format_clean_f64(v: f64) -> String {
    if v.abs() < 1e-12 {
        return "0".to_string();
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-10 {
        return format!("{}", rounded as i64);
    }
    let s = format!("{v:.10}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// Generates step-by-step symbolic derivative (`order = 1` for `f'(x)`, `order = 2` for `f''(x)`).
pub fn generate_derivative_steps(
    expr_str: &str,
    var: &str,
    order: u8,
) -> Result<MethodStepsOutput, MathError> {
    let body = match parse_calculus_query(expr_str) {
        Some(CalculusQuery::Derivative { body, .. }) => body,
        _ => sanitize_latex_decorations(expr_str),
    };
    let ast = parse_expr(&body)?;
    let rule = describe_diff_rule(&ast, var);
    let d1 = differentiate_expr(&ast, var)?;

    let d1_subs = build_derivative_sub_steps(&ast, var, &d1);
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Fungsi awal terhadap ${var}$"),
            format!("f({var})"),
            ast.to_latex(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            rule,
            format!(r"\frac{{d}}{{d{var}}}\left({}\right)", ast.to_latex()),
            d1.to_latex(),
        )
        .with_sub_steps(d1_subs),
    ];

    if order >= 2 {
        let rule2 = describe_diff_rule(&d1, var);
        let d2 = differentiate_expr(&d1, var)?;
        let d2_tex = d2.to_latex();
        let d2_subs = build_derivative_sub_steps(&d1, var, &d2);
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                format!("Turunkan sekali lagi ({rule2})"),
                format!("f''({var})"),
                d2_tex.clone(),
            )
            .with_sub_steps(d2_subs),
        );
        let conclude_step = steps.len().saturating_sub(1);
        if let Some(visual) = build_derivative_tangent_visual(
            &ast,
            &d1,
            Some(&d2),
            var,
            2,
            rule2,
            &d2_tex,
            conclude_step,
        ) {
            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: format!("Turunan Kedua f''({var})"),
                summary_latex: d2_tex,
                visual,
                steps,
            });
        }
        return Ok(MethodStepsOutput::StepsList {
            method_title: format!("Turunan Kedua f''({var})"),
            summary_latex: d2_tex,
            steps,
        });
    }

    let d1_tex = d1.to_latex();
    let d2_opt = differentiate_expr(&d1, var).ok();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Turunan pertama".into(),
        left_latex: format!("f'({var})"),
        right_latex: d1_tex.clone(),
        sub_steps: Vec::new(),
    });
    let conclude_step = steps.len().saturating_sub(1);
    if let Some(visual) = build_derivative_tangent_visual(
        &ast,
        &d1,
        d2_opt.as_ref(),
        var,
        1,
        rule,
        &d1_tex,
        conclude_step,
    ) {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: format!("Turunan Pertama f'({var})"),
            summary_latex: d1_tex,
            visual,
            steps,
        });
    }
    Ok(MethodStepsOutput::StepsList {
        method_title: format!("Turunan Pertama f'({var})"),
        summary_latex: d1_tex,
        steps,
    })
}

/// Builds 1-level flat `sub_steps` explaining how `f'(x) = 0` is solved for critical points.
fn build_stationary_solve_sub_steps(outcome: &EquationOutcome, var: &str) -> Vec<LinearStep> {
    let fmt_atom = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };

    match outcome {
        EquationOutcome::Linear { trace } => {
            let filtered: Vec<LinearStep> = trace
                .steps
                .iter()
                .filter(|s| s.kind != LinearStepKind::Initial)
                .take(6)
                .map(|s| {
                    let mut flat = s.clone();
                    flat.sub_steps.clear();
                    flat
                })
                .collect();
            if !filtered.is_empty() {
                filtered
            } else {
                trace
                    .steps
                    .iter()
                    .take(6)
                    .map(|s| {
                        let mut flat = s.clone();
                        flat.sub_steps.clear();
                        flat
                    })
                    .collect()
            }
        }
        EquationOutcome::Quadratic {
            variable,
            a,
            b,
            c,
            discriminant,
            roots,
            ..
        } => {
            let a_tex = a.to_latex();
            let b_tex = b.to_latex();
            let c_tex = c.to_latex();
            let a_p = fmt_atom(a);
            let b_p = fmt_atom(b);
            let c_p = fmt_atom(c);
            let disc_tex = discriminant.to_latex();
            let coeff_eq = format!(r"a = {a_tex},\; b = {b_tex},\; c = {c_tex}");
            let disc_eq = format!(r"D = {b_p}^2 - 4 \cdot {a_p} \cdot {c_p} = {disc_tex}");

            let mut subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!("Identifikasi koefisien persamaan kuadrat $f'({var}) = 0$"),
                    coeff_eq.clone(),
                    coeff_eq,
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Hitung diskriminan $D = b^2 - 4ac$",
                    disc_eq.clone(),
                    disc_eq,
                ),
            ];

            let two = ExactValue::from_int(2);
            let neg_b = b.checked_neg();
            if roots.is_empty() {
                let empty_eq = format!(r"{variable} \in \emptyset");
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Karena $D < 0$, persamaan $f'({var}) = 0$ tidak punya akar real"),
                    empty_eq.clone(),
                    empty_eq,
                ));
            } else if roots.len() == 1 {
                let r0_tex = roots[0].to_latex();
                let eq = if let Ok(denom) = two.checked_mul(a) {
                    format!(
                        r"{variable} = \frac{{-{b_p}}}{{2 \cdot {a_p}}} = \frac{{{}}}{{{}}} = {r0_tex}",
                        neg_b.to_latex(),
                        denom.to_latex()
                    )
                } else {
                    format!(r"{variable} = {r0_tex}")
                };
                subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Karena $D = 0$, cari satu akar kembar lewat ${variable} = \\frac{{-b}}{{2a}}$"),
                    eq.clone(),
                    eq,
                ));
            } else {
                let abc_eq = match (two.checked_mul(a), discriminant.checked_sqrt()) {
                    (Ok(denom), Ok(sqrt_d)) => format!(
                        r"{variable} = \frac{{-{b_p} \pm \sqrt{{{disc_tex}}}}}{{2 \cdot {a_p}}} = \frac{{{} \pm {}}}{{{}}}",
                        neg_b.to_latex(),
                        sqrt_d.to_latex(),
                        denom.to_latex()
                    ),
                    _ => format!(r"{variable} = \frac{{-{b_p} \pm \sqrt{{{disc_tex}}}}}{{2 \cdot {a_p}}}"),
                };
                subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Masukkan $a, b,$ dan $D$ ke rumus ABC"),
                    abc_eq.clone(),
                    abc_eq,
                ));
                let split_eq = format!(
                    r"{variable}_1 = {},\; {variable}_2 = {}",
                    roots[0].to_latex(),
                    roots[1].to_latex()
                );
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Pisahkan dua akar sebagai calon titik stasioner",
                    split_eq.clone(),
                    split_eq,
                ));
            }
            subs
        }
        EquationOutcome::NumericRoots { variable, roots } if !roots.is_empty() => roots
            .iter()
            .take(6)
            .enumerate()
            .map(|(i, &r)| {
                let eq = format!(r"{variable}_{{{}}} \approx {}", i + 1, format_clean_f64(r));
                LinearStep::new(
                    LinearStepKind::Conclude,
                    format!("Hampiri akar numerik $f'({var}) = 0$"),
                    eq.clone(),
                    eq,
                )
            })
            .collect(),
        _ => Vec::new(),
    }
}

/// Finds stationary points (`f'(x) = 0`) and classifies local min/max via second derivative test `f''(x)`.
pub fn generate_stationary_points_steps(
    expr_str: &str,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(&sanitize_latex_decorations(expr_str))?;
    let d1 = differentiate_expr(&ast, var)?;
    let d2 = differentiate_expr(&d1, var)?;
    let eq_src = format!("{} = 0", d1.to_plain_string());
    let outcome = solve_equation_str(&eq_src, env)?;

    let d1_subs = build_derivative_sub_steps(&ast, var, &d1);
    let solve_subs = build_stationary_solve_sub_steps(&outcome, var);
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Cari turunan pertama $f'({var})$"),
            format!("f'({var})"),
            d1.to_latex(),
        )
        .with_sub_steps(d1_subs),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Atur syarat stasioner $f'({var}) = 0$"),
            d1.to_latex(),
            "0",
        ),
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Selesaikan persamaan $f'({var}) = 0$ untuk mencari titik kritis"),
            outcome.to_latex(),
            outcome.to_latex(),
        )
        .with_sub_steps(solve_subs),
    ];

    // Classify exact critical points using second derivative test f''(x).
    let crit_vals: Vec<ExactValue> = match &outcome {
        EquationOutcome::Linear { trace } => match &trace.solution {
            crate::steps::LinearSolution::Unique(v) => vec![v.clone()],
            _ => Vec::new(),
        },
        EquationOutcome::Quadratic { roots, .. }
        | EquationOutcome::Polynomial { roots, .. } => roots.clone(),
        _ => Vec::new(),
    };

    let mut markers = Vec::new();
    if !crit_vals.is_empty() {
        let d2_subs = build_derivative_sub_steps(&d1, var, &d2);
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Cari turunan kedua $f''({var})$ untuk uji ekstrem"),
                format!("f''({var})"),
                d2.to_latex(),
            )
            .with_sub_steps(d2_subs),
        );
        for x0 in &crit_vals {
            let mut local = env.clone();
            local.insert(var.to_string(), x0.clone());
            if let (Ok(y0), Ok(c2)) = (ast.eval(&local), d2.eval(&local)) {
                let (kind_tag, kind_label, short_label) = if c2.is_zero() {
                    ("inflection", "titik belok / perlu uji lanjut", "Belok")
                } else if c2.is_negative() {
                    ("max", "maksimum lokal", "Puncak")
                } else {
                    ("min", "minimum lokal", "Lembah")
                };
                let step_idx = steps.len();
                let xf = x0.to_f64();
                let yf = y0.to_f64();
                let x0_tex = x0.to_latex();
                let y0_tex = y0.to_latex();
                let c2_tex = c2.to_latex();
                if xf.is_finite() && yf.is_finite() {
                    markers.push(StationaryMarker {
                        x: xf,
                        y: yf,
                        x_latex: x0_tex.clone(),
                        y_latex: y0_tex.clone(),
                        kind: kind_tag.to_string(),
                        label: format!("{short_label} ({x0}, {y0})"),
                        step_idx,
                    });
                }

                // Show-Before-Eval sub_steps for f(x0) and f''(x0)
                let x0_expr = Expr::Literal(x0.clone());
                let y0_raw = substitute_unevaluated(&ast, var, &x0_expr).to_latex();
                let c2_raw = substitute_unevaluated(&d2, var, &x0_expr).to_latex();
                let y0_eq = if y0_raw == y0_tex {
                    format!(r"f\left({x0_tex}\right) = {y0_tex}")
                } else {
                    format!(r"f\left({x0_tex}\right) = {y0_raw} = {y0_tex}")
                };
                let c2_eq = if c2_raw == c2_tex {
                    format!(r"f''\left({x0_tex}\right) = {c2_tex}")
                } else {
                    format!(r"f''\left({x0_tex}\right) = {c2_raw} = {c2_tex}")
                };
                let (verdict_desc, verdict_eq) = if c2.is_zero() {
                    (
                        format!(
                            "Karena $f''({x0_tex}) = 0$, uji turunan kedua belum memastikan jenis ekstrem"
                        ),
                        format!(r"f''\left({x0_tex}\right) = 0 \implies \text{{perlu uji tanda }} f'({var})"),
                    )
                } else if c2.is_negative() {
                    (
                        format!("Karena $f''({x0_tex}) = {c2_tex} < 0$, kurva cekung ke bawah"),
                        format!(r"f''\left({x0_tex}\right) < 0 \implies \text{{maksimum lokal}}"),
                    )
                } else {
                    (
                        format!("Karena $f''({x0_tex}) = {c2_tex} > 0$, kurva cekung ke atas"),
                        format!(r"f''\left({x0_tex}\right) > 0 \implies \text{{minimum lokal}}"),
                    )
                };
                let crit_subs = vec![
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Hitung ordinat dengan mengganti ${var} = {x0_tex}$ ke $f({var})$"),
                        y0_eq.clone(),
                        y0_eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Uji kelengkungan dengan mengganti ${var} = {x0_tex}$ ke $f''({var})$"),
                        c2_eq.clone(),
                        c2_eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        verdict_desc,
                        verdict_eq.clone(),
                        verdict_eq,
                    ),
                ];

                let pt_eq = format!(
                    r"\left({x0_tex}, {y0_tex}\right) \;\rightarrow\; \text{{{kind_label}}}"
                );
                steps.push(
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        format!("Pada ${var} = {x0_tex}$, nilai $f''({x0_tex}) = {c2_tex}$ ({kind_label})"),
                        pt_eq.clone(),
                        pt_eq,
                    )
                    .with_sub_steps(crit_subs),
                );
            }
        }
    } else {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Hasil titik stasioner",
            r"\text{Hasil}",
            outcome.to_latex(),
        ));
    }

    let summary_latex = outcome.to_latex();
    let conclude_step = steps.len().saturating_sub(1);
    if !markers.is_empty()
        && let Some(visual) = build_stationary_curve_visual(
            &ast,
            var,
            &d1.to_latex(),
            &d2.to_latex(),
            env,
            markers,
            &summary_latex,
            conclude_step,
        )
    {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: "Titik Stasioner & Uji Ekstrem".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Titik Stasioner & Uji Ekstrem".into(),
        summary_latex,
        steps,
    })
}
