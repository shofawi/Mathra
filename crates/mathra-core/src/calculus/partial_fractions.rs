//! Exact symbolic Partial Fraction Decomposition (`RBig` / `ExactValue`) for rational
//! functions `P(x) / Q(x)` with linear distinct, repeated, and improper polynomial cases.

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};
use crate::steps::{LinearStep, LinearStepKind};

use super::integrate_symbolic::{AntiderivPlan, verify_antiderivative_ftc};
use super::simplify::{
    extract_poly_coeffs, poly_mul, poly_scale, poly_to_expr, scale_expr, simplify_expr,
    strip_positive_ln_abs,
};

/// A primitive integer linear factor `p * var + q` with `p > 0` and `gcd(p, |q|) = 1`.
#[derive(Debug, Clone, PartialEq, Eq)]
struct LinearFactor {
    p: RBig,
    q: RBig,
}

impl LinearFactor {
    /// Builds a primitive integer linear factor for rational root `r = -q / p`.
    fn from_root(root: &RBig) -> Self {
        let p = RBig::from(IBig::from(root.denominator().clone()));
        let q = -RBig::from(root.numerator().clone());
        Self { p, q }
    }

    fn root(&self) -> RBig {
        -&self.q / &self.p
    }

    fn eval(&self, x: &RBig) -> RBig {
        &self.p * x + &self.q
    }

    fn to_expr(&self, var: &str) -> Expr {
        poly_to_expr(&[self.q.clone(), self.p.clone()], var)
    }

    fn to_latex(&self, var: &str) -> String {
        self.to_expr(var).to_latex()
    }

    fn to_parenthesized_latex(&self, var: &str) -> String {
        if self.q.is_zero() {
            self.to_latex(var)
        } else {
            format!(r"\left({}\right)", self.to_latex(var))
        }
    }
}

/// Exact polynomial division `num = quot * den + rem` with `deg(rem) < deg(den)`.
fn poly_div_rem(num: &[RBig], den: &[RBig]) -> Option<(Vec<RBig>, Vec<RBig>)> {
    if den.is_empty() {
        return None;
    }
    let den_deg = den.len() - 1;
    let den_lead = &den[den_deg];
    if den_lead.is_zero() {
        return None;
    }
    let mut rem = num.to_vec();
    trim_poly(&mut rem);
    if rem.len() <= den_deg {
        return Some((Vec::new(), rem));
    }
    let q_len = rem.len() - den_deg;
    let mut quot = vec![RBig::ZERO; q_len];
    while rem.len() >= den.len() {
        let cur_deg = rem.len() - 1;
        let shift = cur_deg - den_deg;
        let coeff = &rem[cur_deg] / den_lead;
        quot[shift] = coeff.clone();
        for (i, d) in den.iter().enumerate() {
            rem[shift + i] = &rem[shift + i] - &(&coeff * d);
        }
        trim_poly(&mut rem);
    }
    trim_poly(&mut quot);
    Some((quot, rem))
}

fn trim_poly(v: &mut Vec<RBig>) {
    while v.last().is_some_and(RBig::is_zero) {
        v.pop();
    }
}

fn eval_poly(coeffs: &[RBig], x: &RBig) -> RBig {
    let mut acc = RBig::ZERO;
    for c in coeffs.iter().rev() {
        acc = &acc * x + c;
    }
    acc
}

fn integer_divisors_small(n: i64) -> Vec<i64> {
    let abs_n = n.unsigned_abs();
    if abs_n == 0 || abs_n > 20_000 {
        return Vec::new();
    }
    let mut divs = Vec::new();
    let mut d = 1u64;
    while d * d <= abs_n {
        if abs_n % d == 0 {
            divs.push(d as i64);
            if d * d != abs_n {
                divs.push((abs_n / d) as i64);
            }
            if divs.len() > 64 {
                return Vec::new();
            }
        }
        d += 1;
    }
    divs.sort_unstable();
    divs
}

/// Factors a quadratic `a x^2 + b x + c` into two exact rational roots (possibly equal).
fn factor_quadratic_roots(coeffs: &[RBig]) -> Option<(RBig, RBig)> {
    if coeffs.len() != 3 {
        return None;
    }
    let c = &coeffs[0];
    let b = &coeffs[1];
    let a = &coeffs[2];
    if a.is_zero() {
        return None;
    }
    let disc = b * b - RBig::from(4) * a * c;
    if disc < RBig::ZERO {
        return None;
    }
    let sqrt_d = if disc.is_zero() {
        RBig::ZERO
    } else {
        match ExactValue::Rational(disc).checked_sqrt().ok()? {
            ExactValue::Rational(r) => r,
            _ => return None,
        }
    };
    let two_a = RBig::from(2) * a;
    let r1 = (-b - &sqrt_d) / &two_a;
    let r2 = (-b + &sqrt_d) / &two_a;
    if r1 <= r2 {
        Some((r1, r2))
    } else {
        Some((r2, r1))
    }
}

/// Finds all rational roots of a degree-2 or degree-3 polynomial (with multiplicity).
fn factor_linear_roots(den: &[RBig]) -> Option<Vec<RBig>> {
    match den.len() {
        3 => {
            let (r1, r2) = factor_quadratic_roots(den)?;
            Some(vec![r1, r2])
        }
        4 => {
            // Clear denominators into small i64 coefficients for Rational Root Theorem.
            let mut lcm_den: i128 = 1;
            for c in den {
                let d: i128 = c.denominator().try_into().ok()?;
                lcm_den = lcm_i128(lcm_den, d)?;
                if lcm_den > 10_000 {
                    return None;
                }
            }
            let mut ints = [0i64; 4];
            for (i, c) in den.iter().enumerate() {
                let scaled = c * RBig::from(IBig::from(lcm_den));
                if !scaled.denominator().is_one() {
                    return None;
                }
                ints[i] = scaled.numerator().try_into().ok()?;
            }
            // Check root r = 0 first if constant term is 0.
            let found_root = if ints[0] == 0 {
                Some(RBig::ZERO)
            } else {
                let p_divs = integer_divisors_small(ints[0]);
                let q_divs = integer_divisors_small(ints[3]);
                let mut hit = None;
                'outer: for &p in &p_divs {
                    for &q in &q_divs {
                        for sign in [1i64, -1i64] {
                            let cand = RBig::from_parts(IBig::from(sign * p), (q as u64).into());
                            if eval_poly(den, &cand).is_zero() {
                                hit = Some(cand);
                                break 'outer;
                            }
                        }
                    }
                }
                hit
            }?;
            // Divide out `(x - found_root)` to obtain the quadratic quotient.
            let lin = vec![-found_root.clone(), RBig::ONE];
            let (quad, rem) = poly_div_rem(den, &lin)?;
            if !rem.is_empty() || quad.len() != 3 {
                return None;
            }
            let (r2, r3) = factor_quadratic_roots(&quad)?;
            let mut roots = vec![found_root, r2, r3];
            roots.sort();
            Some(roots)
        }
        _ => None,
    }
}

fn gcd_i128(mut a: i128, mut b: i128) -> i128 {
    a = a.abs();
    b = b.abs();
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a.max(1)
}

fn lcm_i128(a: i128, b: i128) -> Option<i128> {
    let g = gcd_i128(a, b);
    (a / g).checked_mul(b)
}

fn fmt_rbig(r: &RBig) -> String {
    ExactValue::Rational(r.clone()).to_latex()
}

fn fmt_rbig_paren(r: &RBig) -> String {
    let tex = fmt_rbig(r);
    if *r < RBig::ZERO || tex.contains(r"\frac") {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

fn fmt_term_fraction(coeff: &RBig, denom_tex: &str) -> String {
    if coeff.denominator().is_one() {
        format!(r"\frac{{{}}}{{{denom_tex}}}", fmt_rbig(coeff))
    } else {
        let num = RBig::from(coeff.numerator().clone());
        let den = RBig::from(IBig::from(coeff.denominator().clone()));
        format!(r"\frac{{{}}}{{{}\cdot {denom_tex}}}", fmt_rbig(&num), fmt_rbig(&den))
    }
}

fn join_signed_terms(terms: &[(RBig, String)]) -> String {
    let mut out = String::new();
    for (coeff, denom_tex) in terms {
        if coeff.is_zero() {
            continue;
        }
        let is_neg = *coeff < RBig::ZERO;
        let abs_c = if is_neg { -coeff.clone() } else { coeff.clone() };
        let piece = fmt_term_fraction(&abs_c, denom_tex);
        if out.is_empty() {
            if is_neg {
                out.push('-');
            }
            out.push_str(&piece);
        } else if is_neg {
            out.push_str(" - ");
            out.push_str(&piece);
        } else {
            out.push_str(" + ");
            out.push_str(&piece);
        }
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

fn add_expr(acc: Option<Expr>, term: Expr) -> Option<Expr> {
    match acc {
        None => Some(term),
        Some(prev) => Some(Expr::Binary {
            op: BinaryOp::Add,
            left: Box::new(prev),
            right: Box::new(term),
        }),
    }
}

fn integrate_poly(coeffs: &[RBig], var: &str) -> Option<Expr> {
    if coeffs.is_empty() {
        return None;
    }
    let mut out = vec![RBig::ZERO; coeffs.len() + 1];
    for (k, c) in coeffs.iter().enumerate() {
        if !c.is_zero() {
            out[k + 1] = c / RBig::from((k + 1) as i64);
        }
    }
    Some(poly_to_expr(&out, var))
}

fn integrate_linear_inv(coeff: &RBig, factor: &LinearFactor, var: &str) -> Expr {
    let scale = coeff / &factor.p;
    let ln_abs = Expr::Call {
        name: "ln".into(),
        args: vec![Expr::Call {
            name: "abs".into(),
            args: vec![factor.to_expr(var)],
        }],
    };
    scale_expr(scale, ln_abs)
}

fn integrate_linear_sq_inv(coeff: &RBig, factor: &LinearFactor, var: &str) -> Expr {
    // ∫ coeff / (p*x + q)^2 dx = (-coeff / p) / (p*x + q)
    let scale = -coeff / &factor.p;
    let inv_lin = Expr::Binary {
        op: BinaryOp::Div,
        left: Box::new(Expr::Literal(ExactValue::one())),
        right: Box::new(factor.to_expr(var)),
    };
    if scale < RBig::ZERO {
        let abs_s = -scale;
        let num = Expr::Literal(ExactValue::Rational(abs_s));
        let frac = Expr::Binary {
            op: BinaryOp::Div,
            left: Box::new(num),
            right: Box::new(factor.to_expr(var)),
        };
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: Box::new(frac),
        }
    } else {
        simplify_expr(&scale_expr(scale, inv_lin))
    }
}

fn format_factored_denominator(lead: &RBig, factors: &[(LinearFactor, usize)], var: &str) -> String {
    let mut body = String::new();
    for (f, mult) in factors {
        let part = if *mult == 1 {
            f.to_parenthesized_latex(var)
        } else {
            format!("{}^{{{mult}}}", f.to_parenthesized_latex(var))
        };
        body.push_str(&part);
    }
    if *lead == RBig::ONE {
        body
    } else if *lead == RBig::from(-1) {
        format!("-{body}")
    } else {
        format!("{}{body}", fmt_rbig(lead))
    }
}

/// Attempts exact Partial Fraction Decomposition for rational `P(var) / Q(var)`.
///
/// Covers:
/// - 2 or 3 distinct linear rational factors (`(ax + b)(cx + d)...`),
/// - repeated linear factor `(ax + b)^2` (with non-constant or improper numerator),
/// - repeated + distinct cubic `(ax + b)^2 (cx + d)`,
/// - improper rational functions (`deg(P) >= deg(Q)` via polynomial long division first).
pub(super) fn try_partial_fractions(expr: &Expr, var: &str) -> Option<(Expr, AntiderivPlan)> {
    let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = expr
    else {
        return None;
    };

    let num = extract_poly_coeffs(left, var, 6)?;
    let den = extract_poly_coeffs(right, var, 3)?;
    if num.is_empty() || den.len() < 3 {
        // Needs deg(den) in {2, 3}.
        return None;
    }
    // Skip pure monomial denominators like `c * x^2` (already elementary power rule).
    if den[..den.len() - 1].iter().all(RBig::is_zero) {
        return None;
    }

    let roots = factor_linear_roots(&den)?;

    // Perform Euclidean division if improper (`deg(num) >= deg(den)`).
    let (quot, rem) = poly_div_rem(&num, &den)?;
    if rem.is_empty() {
        // Exact polynomial quotient with zero remainder: no partial fractions needed.
        return None;
    }
    let improper_quotient = if quot.is_empty() {
        None
    } else {
        Some(poly_to_expr(&quot, var))
    };
    let improper_remainder = if quot.is_empty() {
        None
    } else {
        Some(poly_to_expr(&rem, var))
    };

    // Group roots with multiplicities into primitive linear factors.
    let mut grouped: Vec<(LinearFactor, usize)> = Vec::new();
    for r in &roots {
        let f = LinearFactor::from_root(r);
        if let Some((_, mult)) = grouped.iter_mut().find(|(existing, _)| *existing == f) {
            *mult += 1;
        } else {
            grouped.push((f, 1));
        }
    }

    // Compute exact leading constant `c0` such that `den(x) = c0 * prod (p_i x + q_i)^{m_i}`.
    let mut prod_poly = vec![RBig::ONE];
    for (f, mult) in &grouped {
        let lin = vec![f.q.clone(), f.p.clone()];
        for _ in 0..*mult {
            prod_poly = poly_mul(&prod_poly, &lin, 4)?;
        }
    }
    let c0 = den.last()? / prod_poly.last()?;
    if c0.is_zero() {
        return None;
    }

    // Normalize remainder by `c0`: `rem(x) / den(x) = r_norm(x) / prod f_i^{m_i}`.
    let inv_c0 = RBig::ONE / &c0;
    let r_norm = poly_scale(&rem, &inv_c0);
    let factored_den_latex = format_factored_denominator(&c0, &grouped, var);

    let mut anti_acc = integrate_poly(&quot, var);
    let mut coeff_sub_steps: Vec<LinearStep> = Vec::new();
    let template_latex: String;
    let decomposed_latex: String;

    // Case A: All factors distinct (2 or 3 linear factors).
    if grouped.iter().all(|(_, m)| *m == 1) {
        let factors: Vec<LinearFactor> = grouped.iter().map(|(f, _)| f.clone()).collect();
        let names = ["A", "B", "C"];
        let mut tpl_parts = Vec::new();
        let mut solved_terms: Vec<(RBig, String)> = Vec::new();

        for (i, fi) in factors.iter().enumerate() {
            let sym = names[i];
            let f_tex = fi.to_latex(var);
            tpl_parts.push(format!(r"\frac{{{sym}}}{{{f_tex}}}"));

            let ri = fi.root();
            let num_val = eval_poly(&r_norm, &ri);
            let mut den_prod = RBig::ONE;
            let mut den_parts_tex = Vec::new();
            for (j, fj) in factors.iter().enumerate() {
                if i == j {
                    continue;
                }
                let v = fj.eval(&ri);
                if v.is_zero() {
                    return None;
                }
                den_parts_tex.push(fmt_rbig_paren(&v));
                den_prod = &den_prod * &v;
            }
            let coeff = &num_val / &den_prod;
            solved_terms.push((coeff.clone(), f_tex.clone()));

            let den_rhs = if den_parts_tex.len() == 1 {
                fmt_rbig(&den_prod)
            } else {
                den_parts_tex.join(r" \cdot ")
            };
            coeff_sub_steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Cari ${sym}$ dengan memasukkan akar ${var} = {}$ (metode tutup)",
                    fmt_rbig(&ri)
                ),
                format!(r"{sym} = \frac{{{}}}{{{den_rhs}}}", fmt_rbig(&num_val)),
                fmt_rbig(&coeff),
            ));

            if !coeff.is_zero() {
                anti_acc = add_expr(anti_acc, integrate_linear_inv(&coeff, fi, var));
            }
        }

        template_latex = tpl_parts.join(" + ");
        decomposed_latex = join_signed_terms(&solved_terms);
    }
    // Case B: Single repeated quadratic linear factor `(p x + q)^2`.
    else if grouped.len() == 1 && grouped[0].1 == 2 {
        let f = &grouped[0].0;
        let f_tex = f.to_latex(var);
        let f_sq_tex = format!("{}^2", f.to_parenthesized_latex(var));
        let n0 = r_norm.first().cloned().unwrap_or(RBig::ZERO);
        let n1 = r_norm.get(1).cloned().unwrap_or(RBig::ZERO);

        // If `n1 == 0` and no improper quotient, `c / (p x + q)^2` is simpler via u-sub.
        if n1.is_zero() && improper_quotient.is_none() {
            return None;
        }

        // n1*x + n0 = A*(p*x + q) + B => A = n1 / p, B = n0 - A*q.
        let a_val = &n1 / &f.p;
        let b_val = &n0 - &(&a_val * &f.q);

        template_latex = format!(r"\frac{{A}}{{{f_tex}}} + \frac{{B}}{{{f_sq_tex}}}");
        decomposed_latex = join_signed_terms(&[(a_val.clone(), f_tex), (b_val.clone(), f_sq_tex)]);

        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::Initial,
            "Samakan pembilang setelah menyamakan penyebut",
            poly_to_expr(&r_norm, var).to_latex(),
            format!(r"A{} + B", f.to_parenthesized_latex(var)),
        ));
        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Samakan koefisien ${var}$ untuk mendapat $A$"),
            if f.p == RBig::ONE {
                format!("A = {}", fmt_rbig(&n1))
            } else {
                format!(r"A = \frac{{{}}}{{{}}}", fmt_rbig(&n1), fmt_rbig(&f.p))
            },
            fmt_rbig(&a_val),
        ));
        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Samakan suku konstanta untuk mendapat $B$",
            format!(
                r"B = {} - {} \cdot {}",
                fmt_rbig(&n0),
                fmt_rbig_paren(&a_val),
                fmt_rbig_paren(&f.q)
            ),
            fmt_rbig(&b_val),
        ));

        if !a_val.is_zero() {
            anti_acc = add_expr(anti_acc, integrate_linear_inv(&a_val, f, var));
        }
        if !b_val.is_zero() {
            anti_acc = add_expr(anti_acc, integrate_linear_sq_inv(&b_val, f, var));
        }
    }
    // Case C: Cubic `(p1 x + q1)^2 (p2 x + q2)` -> `A/f1 + B/f1^2 + C/f2`.
    else if grouped.len() == 2 && (grouped[0].1 == 2 || grouped[1].1 == 2) {
        let (f1, f2) = if grouped[0].1 == 2 {
            (&grouped[0].0, &grouped[1].0)
        } else {
            (&grouped[1].0, &grouped[0].0)
        };
        let r1 = f1.root();
        let r2 = f2.root();
        let f1_tex = f1.to_latex(var);
        let f1_sq_tex = format!("{}^2", f1.to_parenthesized_latex(var));
        let f2_tex = f2.to_latex(var);

        let f2_at_r1 = f2.eval(&r1);
        let f1_at_r2 = f1.eval(&r2);
        if f2_at_r1.is_zero() || f1_at_r2.is_zero() {
            return None;
        }
        let num_at_r1 = eval_poly(&r_norm, &r1);
        let num_at_r2 = eval_poly(&r_norm, &r2);
        let b_val = &num_at_r1 / &f2_at_r1;
        let f1_at_r2_sq = &f1_at_r2 * &f1_at_r2;
        let c_val = &num_at_r2 / &f1_at_r2_sq;
        let r2_coeff = r_norm.get(2).cloned().unwrap_or(RBig::ZERO);
        let p1_sq = &f1.p * &f1.p;
        let a_val = (&r2_coeff - &(&c_val * &p1_sq)) / (&f1.p * &f2.p);

        template_latex = format!(
            r"\frac{{A}}{{{f1_tex}}} + \frac{{B}}{{{f1_sq_tex}}} + \frac{{C}}{{{f2_tex}}}"
        );
        decomposed_latex = join_signed_terms(&[
            (a_val.clone(), f1_tex),
            (b_val.clone(), f1_sq_tex),
            (c_val.clone(), f2_tex),
        ]);

        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Masukkan ${var} = {}$ untuk mendapat $B$", fmt_rbig(&r1)),
            format!(r"B = \frac{{{}}}{{{}}}", fmt_rbig(&num_at_r1), fmt_rbig(&f2_at_r1)),
            fmt_rbig(&b_val),
        ));
        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Masukkan ${var} = {}$ untuk mendapat $C$", fmt_rbig(&r2)),
            format!(r"C = \frac{{{}}}{{{}}}", fmt_rbig(&num_at_r2), fmt_rbig(&f1_at_r2_sq)),
            fmt_rbig(&c_val),
        ));
        coeff_sub_steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Samakan koefisien ${var}^2$ untuk mendapat $A$"),
            format!(
                r"A = \frac{{{} - {} \cdot {}}}{{{}}}",
                fmt_rbig(&r2_coeff),
                fmt_rbig_paren(&c_val),
                fmt_rbig(&p1_sq),
                fmt_rbig(&(&f1.p * &f2.p))
            ),
            fmt_rbig(&a_val),
        ));

        if !a_val.is_zero() {
            anti_acc = add_expr(anti_acc, integrate_linear_inv(&a_val, f1, var));
        }
        if !b_val.is_zero() {
            anti_acc = add_expr(anti_acc, integrate_linear_sq_inv(&b_val, f1, var));
        }
        if !c_val.is_zero() {
            anti_acc = add_expr(anti_acc, integrate_linear_inv(&c_val, f2, var));
        }
    } else {
        return None;
    }

    let raw_cand = anti_acc?;
    let simplified = simplify_expr(&raw_cand);
    let (cand, _) = strip_positive_ln_abs(&simplified, var);

    if !verify_antiderivative_ftc(expr, &cand, var) {
        return None;
    }

    // Combine polynomial quotient with decomposed proper fractions cleanly.
    let full_decomposed = if let Some(ref q_expr) = improper_quotient {
        let q_tex = q_expr.to_latex();
        if let Some(rest) = decomposed_latex.strip_prefix('-') {
            format!("{q_tex} - {}", rest.trim_start())
        } else {
            format!("{q_tex} + {decomposed_latex}")
        }
    } else {
        decomposed_latex
    };

    Some((
        cand,
        AntiderivPlan::PartialFractions {
            improper_quotient,
            improper_remainder,
            den_expr: (**right).clone(),
            factored_den_latex,
            template_latex,
            decomposed_latex: full_decomposed,
            coeff_sub_steps,
        },
    ))
}
