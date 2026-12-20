use std::collections::BTreeMap;

use dashu::base::{Gcd, UnsignedAbs};
use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};
use crate::steps::{LinearStep, LinearStepKind};

use super::EquationOutcome;

/// Polynomial `c0 + c1*u + c2*u^2` with exact `RBig` coefficients.
#[derive(Debug, Clone)]
pub(super) struct QuadPoly {
    pub(super) c0: RBig,
    pub(super) c1: RBig,
    pub(super) c2: RBig,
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

    pub(super) fn sub(&self, o: &Self) -> Self {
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

    pub(super) fn degree(&self) -> usize {
        if !self.c2.is_zero() {
            2
        } else if !self.c1.is_zero() {
            1
        } else {
            0
        }
    }
}

pub(super) fn expr_to_quad_poly(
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

pub(super) fn solve_quadratic_exact(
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
pub(super) struct PolyDeg4 {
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

    pub(super) fn degree(&self) -> usize {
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

    pub(super) fn sub(&self, o: &Self) -> Self {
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

pub(super) fn expr_to_poly_deg4(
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

pub(super) fn try_solve_polynomial_deg3_4(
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
            let empty_eq = format!(r"{quad_tex} = 0 \implies \emptyset");
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Faktor kuadrat ${quad_tex} = 0$ memiliki $D < 0$ sehingga tidak menambah akar real"),
                    empty_eq.clone(),
                    empty_eq,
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
            let quad_eq = format!(r"{quad_tex} = 0 \implies {qr_tex}");
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Selesaikan faktor kuadrat tersisa ${quad_tex} = 0$"),
                    quad_eq.clone(),
                    quad_eq,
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
        let lin_eq = format!(r"{lin_tex} = 0 \implies {var} = {}", lin_ev.to_latex());
        steps.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Selesaikan faktor linear tersisa ${lin_tex} = 0$"),
            lin_eq.clone(),
            lin_eq,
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

