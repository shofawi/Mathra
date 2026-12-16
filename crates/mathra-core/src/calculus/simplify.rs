use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};

/// Recursively simplifies an [`Expr`] AST without losing exactness:
/// folds constants, cancels `0 + u`, `1 * u`, `0 * u`, `u^0`, `u^1`, double negations,
/// and combines like monomial terms (`a*x^k + b*x^k`).
#[must_use]
pub fn simplify_expr(expr: &Expr) -> Expr {
    let mut cur = simplify_once(expr);
    for _ in 0..4 {
        let next = simplify_once(&cur);
        if next == cur {
            break;
        }
        cur = next;
    }
    cur
}

fn simplify_once(expr: &Expr) -> Expr {
    match expr {
        Expr::Literal(_) | Expr::Var(_) | Expr::Series { .. } => expr.clone(),
        Expr::Matrix(rows) => Expr::Matrix(
            rows.iter()
                .map(|r| r.iter().map(simplify_once).collect())
                .collect(),
        ),
        Expr::Call { name, args } => {
            let s_args: Vec<Expr> = args.iter().map(simplify_once).collect();
            let candidate = Expr::Call {
                name: name.clone(),
                args: s_args,
            };
            if candidate.referenced_vars().is_empty()
                && let Ok(v) = candidate.eval(&BTreeMap::new())
                && v.is_exact()
            {
                return Expr::Literal(v);
            }
            candidate
        }
        Expr::Unary { op, expr: inner } => {
            let s = simplify_once(inner);
            match op {
                UnaryOp::Pos => s,
                UnaryOp::Neg => match s {
                    Expr::Literal(v) => Expr::Literal(v.checked_neg()),
                    Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: dbl,
                    } => *dbl,
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left,
                        right,
                    } => {
                        if let Expr::Literal(c) = *left {
                            simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.checked_neg())),
                                right,
                            })
                        } else {
                            Expr::Unary {
                                op: UnaryOp::Neg,
                                expr: Box::new(Expr::Binary {
                                    op: BinaryOp::Mul,
                                    left,
                                    right,
                                }),
                            }
                        }
                    }
                    other => Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(other),
                    },
                },
            }
        }
        Expr::Binary { op, left, right } => {
            let l = simplify_once(left);
            let r = simplify_once(right);

            // Fold exact rational constants.
            if let (Expr::Literal(lv), Expr::Literal(rv)) = (&l, &r) {
                let folded = match op {
                    BinaryOp::Add => lv.checked_add(rv).ok(),
                    BinaryOp::Sub => lv.checked_sub(rv).ok(),
                    BinaryOp::Mul => lv.checked_mul(rv).ok(),
                    BinaryOp::Div => lv.checked_div(rv).ok(),
                    BinaryOp::Pow => lv.checked_pow(rv).ok(),
                };
                if let Some(v) = folded
                    && v.is_exact()
                {
                    return Expr::Literal(v);
                }
            }

            match op {
                BinaryOp::Add => {
                    if is_zero_lit(&l) {
                        return r;
                    }
                    if is_zero_lit(&r) {
                        return l;
                    }
                    // Turn `a + (-b)` into `a - b`.
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: inner,
                        });
                    }
                    if let Expr::Literal(ref rv) = r
                        && rv.is_negative()
                    {
                        return Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: Box::new(Expr::Literal(rv.abs())),
                        };
                    }
                    // Turn `a + (-c * u)` into `a - c * u`.
                    if let Expr::Binary {
                        op: BinaryOp::Mul,
                        left: mul_l,
                        right: mul_r,
                    } = &r
                        && let Expr::Literal(c) = mul_l.as_ref()
                        && c.is_negative()
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Sub,
                            left: Box::new(l),
                            right: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.abs())),
                                right: mul_r.clone(),
                            })),
                        });
                    }
                    // Combine like scaled terms: `c1*u + c2*u -> (c1+c2)*u`.
                    if let Some((c1, base1)) = split_const_factor(&l)
                        && let Some((c2, base2)) = split_const_factor(&r)
                        && base1 == base2
                    {
                        let sum = c1 + c2;
                        return scale_expr(sum, base1);
                    }
                    Expr::Binary {
                        op: BinaryOp::Add,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Sub => {
                    if is_zero_lit(&r) {
                        return l;
                    }
                    if is_zero_lit(&l) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(r),
                        });
                    }
                    if l == r {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Add,
                            left: Box::new(l),
                            right: inner,
                        });
                    }
                    if let Some((c1, base1)) = split_const_factor(&l)
                        && let Some((c2, base2)) = split_const_factor(&r)
                        && base1 == base2
                    {
                        let diff = c1 - c2;
                        return scale_expr(diff, base1);
                    }
                    Expr::Binary {
                        op: BinaryOp::Sub,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Mul => {
                    if is_zero_lit(&l) || is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if is_one_lit(&l) {
                        return r;
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_neg_one_lit(&l) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(r),
                        });
                    }
                    if is_neg_one_lit(&r) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(l),
                        });
                    }
                    // Put numeric constant on the left: `u * 3 -> 3 * u`.
                    if matches!(r, Expr::Literal(_)) && !matches!(l, Expr::Literal(_)) {
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(r),
                            right: Box::new(l),
                        });
                    }
                    // Fold associative scalar: `c1 * (c2 * u) -> (c1*c2) * u`.
                    if let Expr::Literal(ExactValue::Rational(c1)) = &l
                        && let Expr::Binary {
                            op: BinaryOp::Mul,
                            left: inner_l,
                            right: inner_r,
                        } = &r
                        && let Expr::Literal(ExactValue::Rational(c2)) = inner_l.as_ref()
                    {
                        return scale_expr(c1 * c2, (**inner_r).clone());
                    }
                    // Lift scalar out of right-hand product: `u * (c * v) -> (c * u) * v`.
                    if !matches!(&l, Expr::Literal(_))
                        && let Expr::Binary {
                            op: BinaryOp::Mul,
                            left: inner_l,
                            right: inner_r,
                        } = &r
                        && let Expr::Literal(ExactValue::Rational(c)) = inner_l.as_ref()
                    {
                        let scaled_l = scale_expr(c.clone(), l);
                        return simplify_once(&Expr::Binary {
                            op: BinaryOp::Mul,
                            left: Box::new(scaled_l),
                            right: inner_r.clone(),
                        });
                    }
                    // Pull unary neg out of left or right factor: `(-u) * v -> -(u * v)`, `u * (-v) -> -(u * v)`.
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = l
                    {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: inner,
                                right: Box::new(r),
                            })),
                        });
                    }
                    if let Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: inner,
                    } = r
                    {
                        if let Expr::Literal(c) = l {
                            return simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(Expr::Literal(c.checked_neg())),
                                right: inner,
                            });
                        }
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(simplify_once(&Expr::Binary {
                                op: BinaryOp::Mul,
                                left: Box::new(l),
                                right: inner,
                            })),
                        });
                    }
                    // Combine same base powers: `x * x -> x^2`, `x^a * x^b -> x^(a+b)`.
                    if let (Some((b1, e1)), Some((b2, e2))) =
                        (split_rational_power(&l), split_rational_power(&r))
                        && b1 == b2
                    {
                        return power_expr(b1, e1 + e2);
                    }
                    Expr::Binary {
                        op: BinaryOp::Mul,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Div => {
                    if is_zero_lit(&l) && !is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::zero());
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_neg_one_lit(&r) {
                        return simplify_once(&Expr::Unary {
                            op: UnaryOp::Neg,
                            expr: Box::new(l),
                        });
                    }
                    if l == r && !is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::one());
                    }
                    // `(c1 * u) / c2 -> (c1 / c2) * u`
                    if let Expr::Literal(ExactValue::Rational(c2)) = &r
                        && !c2.is_zero()
                        && let Some((c1, base)) = split_const_factor(&l)
                    {
                        return scale_expr(c1 / c2, base);
                    }
                    Expr::Binary {
                        op: BinaryOp::Div,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
                BinaryOp::Pow => {
                    if is_zero_lit(&r) {
                        return Expr::Literal(ExactValue::one());
                    }
                    if is_one_lit(&r) {
                        return l;
                    }
                    if is_one_lit(&l) {
                        return Expr::Literal(ExactValue::one());
                    }
                    if is_zero_lit(&l)
                        && let Expr::Literal(ExactValue::Rational(rv)) = &r
                        && *rv > RBig::ZERO
                    {
                        return Expr::Literal(ExactValue::zero());
                    }
                    Expr::Binary {
                        op: BinaryOp::Pow,
                        left: Box::new(l),
                        right: Box::new(r),
                    }
                }
            }
        }
    }
}

pub(super) fn is_zero_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if v.is_zero())
}

pub(super) fn is_one_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if *v == ExactValue::one())
}

pub(super) fn is_neg_one_lit(e: &Expr) -> bool {
    matches!(e, Expr::Literal(v) if *v == ExactValue::from_int(-1))
}

fn split_const_factor(e: &Expr) -> Option<(RBig, Expr)> {
    match e {
        Expr::Literal(_) => None,
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => {
            let (c, base) = split_const_factor(inner).unwrap_or((RBig::ONE, (**inner).clone()));
            Some((-c, base))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(c)) = left.as_ref() {
                Some((c.clone(), (**right).clone()))
            } else {
                Some((RBig::ONE, e.clone()))
            }
        }
        _ => Some((RBig::ONE, e.clone())),
    }
}

fn split_rational_power(e: &Expr) -> Option<(Expr, RBig)> {
    match e {
        Expr::Literal(_) => None,
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(exp)) = right.as_ref() {
                Some(((**left).clone(), exp.clone()))
            } else {
                None
            }
        }
        _ => Some((e.clone(), RBig::ONE)),
    }
}

pub(super) fn scale_expr(c: RBig, base: Expr) -> Expr {
    if c.is_zero() {
        return Expr::Literal(ExactValue::zero());
    }
    if c == RBig::ONE {
        return base;
    }
    if c == RBig::from(-1) {
        return simplify_once(&Expr::Unary {
            op: UnaryOp::Neg,
            expr: Box::new(base),
        });
    }
    simplify_once(&Expr::Binary {
        op: BinaryOp::Mul,
        left: Box::new(Expr::Literal(ExactValue::Rational(c))),
        right: Box::new(base),
    })
}

pub(super) fn power_expr(base: Expr, exp: RBig) -> Expr {
    if exp.is_zero() {
        return Expr::Literal(ExactValue::one());
    }
    if exp == RBig::ONE {
        return base;
    }
    simplify_once(&Expr::Binary {
        op: BinaryOp::Pow,
        left: Box::new(base),
        right: Box::new(Expr::Literal(ExactValue::Rational(exp))),
    })
}

// =============================================================================
// 2. SYMBOLIC DIFFERENTIATION
// =============================================================================

fn poly_div_rem(a: &[RBig], b: &[RBig]) -> Option<(Vec<RBig>, Vec<RBig>)> {
    let b = poly_trim(b.to_vec());
    if b.is_empty() {
        return None;
    }
    let mut rem = poly_trim(a.to_vec());
    let deg_b = b.len() - 1;
    let lead_b = b[deg_b].clone();
    if rem.len() < b.len() {
        return Some((Vec::new(), rem));
    }
    let mut quot = vec![RBig::ZERO; rem.len() - b.len() + 1];
    while rem.len() >= b.len() {
        let shift = rem.len() - b.len();
        let coeff = &rem[rem.len() - 1] / &lead_b;
        quot[shift] = coeff.clone();
        for (i, bc) in b.iter().enumerate() {
            let sub = &coeff * bc;
            rem[shift + i] = &rem[shift + i] - sub;
        }
        rem = poly_trim(rem);
    }
    Some((poly_trim(quot), rem))
}

fn poly_gcd(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let mut x = poly_trim(a.to_vec());
    let mut y = poly_trim(b.to_vec());
    for _ in 0..32 {
        if y.is_empty() {
            break;
        }
        let Some((_, r)) = poly_div_rem(&x, &y) else {
            break;
        };
        x = y;
        y = r;
    }
    if x.is_empty() {
        return vec![RBig::ONE];
    }
    let lead = x[x.len() - 1].clone();
    if !lead.is_zero() {
        for c in &mut x {
            *c = &*c / &lead;
        }
    }
    poly_trim(x)
}

/// Simplifies a rational polynomial quotient `num / den` in `var` using exact `RBig` polynomial
/// arithmetic and Euclidean GCD. Returns `Some((simplified_expr, did_cancel_factor))`.
pub(super) fn simplify_rational_poly_quotient(num: &Expr, den: &Expr, var: &str) -> Option<(Expr, bool)> {
    let p = extract_poly_coeffs(num, var, 12)?;
    let q = extract_poly_coeffs(den, var, 12)?;
    if q.is_empty() {
        return None;
    }
    if p.is_empty() {
        return Some((Expr::Literal(ExactValue::zero()), false));
    }
    let g = poly_gcd(&p, &q);
    if g.len() > 1 {
        let (p_red, rem_p) = poly_div_rem(&p, &g)?;
        let (q_red, rem_q) = poly_div_rem(&q, &g)?;
        if !rem_p.is_empty() || !rem_q.is_empty() || q_red.is_empty() {
            return None;
        }
        if q_red.len() == 1 {
            let scale = RBig::ONE / &q_red[0];
            let p_scaled = poly_scale(&p_red, &scale);
            return Some((simplify_expr(&poly_to_expr(&p_scaled, var)), true));
        }
        let lead_q = q_red[q_red.len() - 1].clone();
        let (p_norm, q_norm) = if lead_q < RBig::ZERO {
            (poly_scale(&p_red, &RBig::from(-1)), poly_scale(&q_red, &RBig::from(-1)))
        } else {
            (p_red, q_red)
        };
        return Some((
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(poly_to_expr(&p_norm, var)),
                right: Box::new(poly_to_expr(&q_norm, var)),
            }),
            true,
        ));
    }
    // No common non-constant factor: still clean up unexpanded polynomial numerator while preserving
    // factored denominator (e.g. `(x - 1)^2`).
    let clean_num = poly_to_expr(&p, var);
    Some((
        simplify_expr(&Expr::Binary {
            op: BinaryOp::Div,
            left: Box::new(clean_num),
            right: Box::new(den.clone()),
        }),
        false,
    ))
}

pub(super) fn snap_to_small_rational(v: f64) -> Option<RBig> {
    if !v.is_finite() || v.abs() < 1e-12 || v.abs() > 1e9 {
        return None;
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-10 {
        return Some(RBig::from(rounded as i64));
    }
    for den in 2i64..=240 {
        let scaled = v * (den as f64);
        let num = scaled.round();
        if (scaled - num).abs() < 1e-9 * (den as f64) && num.abs() < 1e12 {
            return Some(RBig::from_parts((num as i64).into(), (den as u64).into()));
        }
    }
    None
}

fn poly_trim(mut coeffs: Vec<RBig>) -> Vec<RBig> {
    while coeffs.last().is_some_and(RBig::is_zero) {
        coeffs.pop();
    }
    coeffs
}

pub(super) fn poly_add(a: &[RBig], b: &[RBig]) -> Vec<RBig> {
    let n = a.len().max(b.len());
    let mut out = vec![RBig::ZERO; n];
    for (i, v) in a.iter().enumerate() {
        out[i] += v;
    }
    for (i, v) in b.iter().enumerate() {
        out[i] += v;
    }
    poly_trim(out)
}

pub(super) fn poly_scale(a: &[RBig], s: &RBig) -> Vec<RBig> {
    if s.is_zero() {
        return Vec::new();
    }
    poly_trim(a.iter().map(|c| c * s).collect())
}

pub(super) fn poly_mul(a: &[RBig], b: &[RBig], max_deg: usize) -> Option<Vec<RBig>> {
    if a.is_empty() || b.is_empty() {
        return Some(Vec::new());
    }
    let deg = (a.len() - 1) + (b.len() - 1);
    if deg > max_deg {
        return None;
    }
    let mut out = vec![RBig::ZERO; deg + 1];
    for (i, ca) in a.iter().enumerate() {
        if ca.is_zero() {
            continue;
        }
        for (j, cb) in b.iter().enumerate() {
            if !cb.is_zero() {
                out[i + j] += ca * cb;
            }
        }
    }
    Some(poly_trim(out))
}

pub(super) fn poly_derivative(coeffs: &[RBig]) -> Vec<RBig> {
    if coeffs.len() <= 1 {
        return Vec::new();
    }
    let mut out = Vec::with_capacity(coeffs.len() - 1);
    for (k, c) in coeffs.iter().enumerate().skip(1) {
        out.push(c * RBig::from(k as i64));
    }
    poly_trim(out)
}

/// Extracts exact rational polynomial coefficients `[c_0, c_1, ..., c_d]` in `var` up to `max_deg`.
pub(super) fn extract_poly_coeffs(expr: &Expr, var: &str, max_deg: usize) -> Option<Vec<RBig>> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => {
            if r.is_zero() {
                Some(Vec::new())
            } else {
                Some(vec![r.clone()])
            }
        }
        Expr::Var(n) if n == var => Some(vec![RBig::ZERO, RBig::ONE]),
        Expr::Unary { op, expr: inner } => {
            let p = extract_poly_coeffs(inner, var, max_deg)?;
            Some(match op {
                UnaryOp::Pos => p,
                UnaryOp::Neg => p.into_iter().map(|c| -c).collect(),
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                Some(poly_add(&l, &r))
            }
            BinaryOp::Sub => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                let neg_r: Vec<RBig> = r.into_iter().map(|c| -c).collect();
                Some(poly_add(&l, &neg_r))
            }
            BinaryOp::Mul => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, max_deg)?;
                poly_mul(&l, &r, max_deg)
            }
            BinaryOp::Div => {
                let l = extract_poly_coeffs(left, var, max_deg)?;
                let r = extract_poly_coeffs(right, var, 0)?;
                if r.len() != 1 || r[0].is_zero() {
                    return None;
                }
                let inv = RBig::ONE / &r[0];
                Some(poly_scale(&l, &inv))
            }
            BinaryOp::Pow => {
                let base = extract_poly_coeffs(left, var, max_deg)?;
                let Expr::Literal(ExactValue::Rational(exp_r)) = right.as_ref() else {
                    return None;
                };
                if !exp_r.denominator().is_one() || *exp_r < RBig::ZERO {
                    return None;
                }
                let exp_u: usize = exp_r.numerator().try_into().ok()?;
                if exp_u > max_deg {
                    return None;
                }
                let mut acc = vec![RBig::ONE];
                for _ in 0..exp_u {
                    acc = poly_mul(&acc, &base, max_deg)?;
                }
                Some(acc)
            }
        },
        _ => None,
    }
}

/// Converts polynomial coefficients `[c_0, c_1, ..., c_d]` into a clean descending-degree AST.
pub(super) fn poly_to_expr(coeffs: &[RBig], var: &str) -> Expr {
    let trimmed = poly_trim(coeffs.to_vec());
    if trimmed.is_empty() {
        return Expr::Literal(ExactValue::zero());
    }
    let mut acc: Option<Expr> = None;
    for (k, c) in trimmed.iter().enumerate().rev() {
        if c.is_zero() {
            continue;
        }
        let is_neg = *c < RBig::ZERO;
        let abs_c = if is_neg { -c.clone() } else { c.clone() };
        let term = if k == 0 {
            Expr::Literal(ExactValue::Rational(abs_c))
        } else {
            let xk = power_expr(Expr::Var(var.to_string()), RBig::from(k as i64));
            scale_expr(abs_c, xk)
        };
        acc = Some(match acc {
            None => {
                if is_neg {
                    simplify_once(&Expr::Unary {
                        op: UnaryOp::Neg,
                        expr: Box::new(term),
                    })
                } else {
                    term
                }
            }
            Some(prev) => Expr::Binary {
                op: if is_neg { BinaryOp::Sub } else { BinaryOp::Add },
                left: Box::new(prev),
                right: Box::new(term),
            },
        });
    }
    acc.unwrap_or_else(|| Expr::Literal(ExactValue::zero()))
}

/// Conservative exact positivity predicate over all real values of `var`.
/// Returns `true` only when `expr > 0` holds for every real `var` without unknown parameters.
pub fn is_strictly_positive_real(expr: &Expr, var: &str) -> bool {
    if !only_known_real_vars(expr, var) {
        return false;
    }

    if let Some(coeffs) = extract_poly_coeffs(expr, var, 12) {
        let deg = coeffs.len().saturating_sub(1);
        match deg {
            0 => return coeffs.first().is_some_and(|c| *c > RBig::ZERO),
            1 => return false,
            2 => {
                let c = &coeffs[0];
                let b = &coeffs[1];
                let a = &coeffs[2];
                let disc = b * b - RBig::from(4) * a * c;
                return *a > RBig::ZERO && disc < RBig::ZERO;
            }
            _ => {
                if coeffs[0] > RBig::ZERO
                    && coeffs
                        .iter()
                        .enumerate()
                        .all(|(k, c)| if k % 2 == 1 { c.is_zero() } else { *c >= RBig::ZERO })
                {
                    return true;
                }
            }
        }
    }

    match expr {
        Expr::Literal(ExactValue::Rational(r)) => *r > RBig::ZERO,
        Expr::Var(v) if v == "e" || v == "pi" => true,
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => is_strictly_positive_real(inner, var),
        Expr::Call { name, args } if name == "exp" && args.len() == 1 => {
            only_known_real_vars(&args[0], var)
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if matches!(left.as_ref(), Expr::Var(v) if v == "e") {
                return only_known_real_vars(right, var);
            }
            is_strictly_positive_real(left, var) && only_known_real_vars(right, var)
        }
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            (is_strictly_positive_real(left, var) && is_nonnegative_real(right, var))
                || (is_nonnegative_real(left, var) && is_strictly_positive_real(right, var))
        }
        Expr::Binary {
            op: BinaryOp::Mul | BinaryOp::Div,
            left,
            right,
        } => is_strictly_positive_real(left, var) && is_strictly_positive_real(right, var),
        _ => false,
    }
}

fn only_known_real_vars(expr: &Expr, var: &str) -> bool {
    expr.referenced_vars()
        .iter()
        .all(|v| v == var || v == "e" || v == "pi")
}

fn is_nonnegative_real(expr: &Expr, var: &str) -> bool {
    if is_strictly_positive_real(expr, var) {
        return true;
    }
    if !only_known_real_vars(expr, var) {
        return false;
    }
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => *r >= RBig::ZERO,
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => is_nonnegative_real(inner, var),
        Expr::Call { name, args }
            if matches!(name.as_str(), "abs" | "sqrt") && args.len() == 1 =>
        {
            only_known_real_vars(&args[0], var)
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if let Expr::Literal(ExactValue::Rational(r)) = right.as_ref()
                && r.denominator().is_one()
                && let Ok(k) = u32::try_from(r.numerator().clone())
                && k >= 2
                && k % 2 == 0
            {
                return only_known_real_vars(left, var);
            }
            false
        }
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Mul,
            left,
            right,
        } => is_nonnegative_real(left, var) && is_nonnegative_real(right, var),
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => is_nonnegative_real(left, var) && is_strictly_positive_real(right, var),
        _ => false,
    }
}

/// Removes `abs(...)` inside `ln(abs(u))` whenever `u` is provably strictly positive for all real
/// `var`, returning the simplified AST along with the first strictly positive argument found.
pub(super) fn strip_positive_ln_abs(expr: &Expr, var: &str) -> (Expr, Option<Expr>) {
    match expr {
        Expr::Call { name, args } if name == "ln" && args.len() == 1 => {
            if let Expr::Call {
                name: inner_name,
                args: inner_args,
            } = &args[0]
                && inner_name == "abs"
                && inner_args.len() == 1
                && is_strictly_positive_real(&inner_args[0], var)
            {
                let pos = inner_args[0].clone();
                return (
                    Expr::Call {
                        name: "ln".into(),
                        args: vec![pos.clone()],
                    },
                    Some(pos),
                );
            }
            let (new_arg, found) = strip_positive_ln_abs(&args[0], var);
            (
                Expr::Call {
                    name: name.clone(),
                    args: vec![new_arg],
                },
                found,
            )
        }
        Expr::Unary { op, expr: inner } => {
            let (new_inner, found) = strip_positive_ln_abs(inner, var);
            (
                Expr::Unary {
                    op: *op,
                    expr: Box::new(new_inner),
                },
                found,
            )
        }
        Expr::Binary { op, left, right } => {
            let (nl, fl) = strip_positive_ln_abs(left, var);
            let (nr, fr) = strip_positive_ln_abs(right, var);
            (
                Expr::Binary {
                    op: *op,
                    left: Box::new(nl),
                    right: Box::new(nr),
                },
                fl.or(fr),
            )
        }
        Expr::Call { name, args } => {
            let mut found = None;
            let new_args = args
                .iter()
                .map(|a| {
                    let (na, fa) = strip_positive_ln_abs(a, var);
                    if found.is_none() {
                        found = fa;
                    }
                    na
                })
                .collect();
            (
                Expr::Call {
                    name: name.clone(),
                    args: new_args,
                },
                found,
            )
        }
        _ => (expr.clone(), None),
    }
}

pub(super) fn exact_sqrt_expr(r: RBig) -> Option<Expr> {
    if r <= RBig::ZERO {
        return None;
    }
    let val = ExactValue::Rational(r.clone()).checked_sqrt().ok()?;
    if matches!(val, ExactValue::Rational(_)) {
        Some(Expr::Literal(val))
    } else {
        Some(Expr::Call {
            name: "sqrt".into(),
            args: vec![Expr::Literal(ExactValue::Rational(r))],
        })
    }
}
