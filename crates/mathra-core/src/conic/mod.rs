//! Exact 2D Conic Sections solver (`Ax^2 + Cy^2 + Dx + Ey + F = 0`, `B = 0`).
//!
//! Classifies Circles, Ellipses, Hyperbolas, and Parabolas using exact `RBig`
//! arithmetic and simplified radicals (`ExactValue`), producing KaTeX-strict
//! step-by-step explanations with flat 1-level `sub_steps`.

use dashu::integer::IBig;
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, parse_expr, sanitize_latex_decorations};
use crate::steps::{LinearStep, LinearStepKind};

mod solvers;
use solvers::{solve_circle, solve_ellipse, solve_hyperbola, solve_parabola};

/// Geometric classification of a non-rotated 2D conic section.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ConicKind {
    Circle,
    Ellipse,
    Hyperbola,
    Parabola,
    DegeneratePoint,
    DegenerateLines,
    EmptyReal,
}

impl ConicKind {
    #[must_use]
    pub fn label_id(self) -> &'static str {
        match self {
            Self::Circle => "Lingkaran",
            Self::Ellipse => "Elips",
            Self::Hyperbola => "Hiperbola",
            Self::Parabola => "Parabola",
            Self::DegeneratePoint => "Titik Tunggal (Degenerat)",
            Self::DegenerateLines => "Dua Garis Berpotongan (Degenerat)",
            Self::EmptyReal => "Tidak Ada Kurva Real",
        }
    }
}

/// Complete exact + numeric analysis of a 2D conic equation.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ConicAnalysis {
    pub kind: ConicKind,
    pub method_title: String,
    pub standard_latex: String,
    pub summary_latex: String,
    pub display_summary: String,
    pub steps: Vec<LinearStep>,
    /// Normalized general coefficients `(A, C, D, E, F)` of `A x^2 + C y^2 + D x + E y + F = 0`.
    pub general_coeffs: [f64; 5],
    /// Center `(h, k)` for circle/ellipse/hyperbola, or vertex `(h, k)` for parabola.
    pub center: (f64, f64),
    pub radius: Option<f64>,
    pub semi_major: Option<f64>,
    pub semi_minor: Option<f64>,
    pub focal_dist: Option<f64>,
    pub vertices: Vec<(f64, f64)>,
    pub foci: Vec<(f64, f64)>,
    /// Directrix line `('x', x0)` or `('y', y0)` for parabolas.
    pub directrix: Option<(char, f64)>,
    /// Positive asymptote slope `m` in `y - k = +- m(x - h)` for hyperbolas.
    pub asymptote_slope: Option<f64>,
    /// Standard form evaluator `(h, k, denom_x, denom_y, p_val, horizontal)` for oracle verification.
    pub horizontal_axis: bool,
}

#[derive(Debug, Clone)]
struct Poly2D {
    xx: RBig,
    yy: RBig,
    xy: RBig,
    x: RBig,
    y: RBig,
    c: RBig,
}

impl Poly2D {
    fn zero() -> Self {
        Self {
            xx: RBig::ZERO,
            yy: RBig::ZERO,
            xy: RBig::ZERO,
            x: RBig::ZERO,
            y: RBig::ZERO,
            c: RBig::ZERO,
        }
    }

    fn constant(v: RBig) -> Self {
        Self {
            c: v,
            ..Self::zero()
        }
    }

    fn var_x() -> Self {
        Self {
            x: RBig::ONE,
            ..Self::zero()
        }
    }

    fn var_y() -> Self {
        Self {
            y: RBig::ONE,
            ..Self::zero()
        }
    }

    fn is_const(&self) -> bool {
        self.xx.is_zero()
            && self.yy.is_zero()
            && self.xy.is_zero()
            && self.x.is_zero()
            && self.y.is_zero()
    }

    fn is_linear(&self) -> bool {
        self.xx.is_zero() && self.yy.is_zero() && self.xy.is_zero()
    }

    fn add(&self, o: &Self) -> Self {
        Self {
            xx: &self.xx + &o.xx,
            yy: &self.yy + &o.yy,
            xy: &self.xy + &o.xy,
            x: &self.x + &o.x,
            y: &self.y + &o.y,
            c: &self.c + &o.c,
        }
    }

    fn sub(&self, o: &Self) -> Self {
        Self {
            xx: &self.xx - &o.xx,
            yy: &self.yy - &o.yy,
            xy: &self.xy - &o.xy,
            x: &self.x - &o.x,
            y: &self.y - &o.y,
            c: &self.c - &o.c,
        }
    }

    fn neg(&self) -> Self {
        Self {
            xx: -&self.xx,
            yy: -&self.yy,
            xy: -&self.xy,
            x: -&self.x,
            y: -&self.y,
            c: -&self.c,
        }
    }

    fn scale(&self, k: &RBig) -> Self {
        Self {
            xx: &self.xx * k,
            yy: &self.yy * k,
            xy: &self.xy * k,
            x: &self.x * k,
            y: &self.y * k,
            c: &self.c * k,
        }
    }

    fn mul(&self, o: &Self) -> Option<Self> {
        if self.is_const() {
            return Some(o.scale(&self.c));
        }
        if o.is_const() {
            return Some(self.scale(&o.c));
        }
        if self.is_linear() && o.is_linear() {
            return Some(Self {
                xx: &self.x * &o.x,
                yy: &self.y * &o.y,
                xy: &self.x * &o.y + &self.y * &o.x,
                x: &self.x * &o.c + &self.c * &o.x,
                y: &self.y * &o.c + &self.c * &o.y,
                c: &self.c * &o.c,
            });
        }
        None
    }
}

fn extract_poly2d(expr: &Expr) -> Option<Poly2D> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(Poly2D::constant(r.clone())),
        Expr::Literal(_) => None,
        Expr::Var(name) => match name.as_str() {
            "x" => Some(Poly2D::var_x()),
            "y" => Some(Poly2D::var_y()),
            _ => None,
        },
        Expr::Unary { op, expr: inner } => {
            let p = extract_poly2d(inner)?;
            Some(match op {
                UnaryOp::Pos => p,
                UnaryOp::Neg => p.neg(),
            })
        }
        Expr::Binary { op, left, right } => {
            let l = extract_poly2d(left)?;
            let r = extract_poly2d(right)?;
            match op {
                BinaryOp::Add => Some(l.add(&r)),
                BinaryOp::Sub => Some(l.sub(&r)),
                BinaryOp::Mul => l.mul(&r),
                BinaryOp::Div => {
                    if r.is_const() && !r.c.is_zero() {
                        Some(l.scale(&(RBig::ONE / &r.c)))
                    } else {
                        None
                    }
                }
                BinaryOp::Pow => {
                    if !r.is_const() || !r.c.denominator().is_one() {
                        return None;
                    }
                    let exp = i32::try_from(r.c.numerator()).ok()?;
                    match exp {
                        0 => Some(Poly2D::constant(RBig::ONE)),
                        1 => Some(l),
                        2 => l.mul(&l),
                        _ => None,
                    }
                }
            }
        }
        _ => None,
    }
}

/// Splits an equation containing a single top-level `=` (rejecting `;`, `<`, `>`, `<=`, `>=`).
fn split_single_equation(input: &str) -> Option<(String, String)> {
    let cleaned = sanitize_latex_decorations(input);
    let s = cleaned.trim();
    if s.is_empty()
        || s.contains(';')
        || s.contains('<')
        || s.contains('>')
        || s.contains('≤')
        || s.contains('≥')
        || s.contains(r"\le")
        || s.contains(r"\ge")
    {
        return None;
    }
    let mut depth = 0i32;
    let mut eq_pos = None;
    for (i, ch) in s.char_indices() {
        match ch {
            '(' | '[' | '{' => depth += 1,
            ')' | ']' | '}' => depth = (depth - 1).max(0),
            '=' if depth == 0 => {
                if eq_pos.is_some() {
                    return None;
                }
                eq_pos = Some(i);
            }
            _ => {}
        }
    }
    let pos = eq_pos?;
    let lhs = s[..pos].trim();
    let rhs = s[pos + 1..].trim();
    if lhs.is_empty() || rhs.is_empty() {
        return None;
    }
    Some((lhs.to_string(), rhs.to_string()))
}

struct ParsedConic {
    poly: Poly2D,
    explicit_y_fn: bool,
}

fn parse_conic_internal(input: &str) -> Option<ParsedConic> {
    let (lhs_s, rhs_s) = split_single_equation(input)?;
    let lhs = parse_expr(&lhs_s).ok()?;
    let rhs = parse_expr(&rhs_s).ok()?;
    let lp = extract_poly2d(&lhs)?;
    let rp = extract_poly2d(&rhs)?;
    let poly = lp.sub(&rp);

    // Reject cross-term xy, purely linear, or single-variable equations.
    if !poly.xy.is_zero() {
        return None;
    }
    let has_quad = !poly.xx.is_zero() || !poly.yy.is_zero();
    if !has_quad {
        return None;
    }
    let has_x = !poly.xx.is_zero() || !poly.x.is_zero();
    let has_y = !poly.yy.is_zero() || !poly.y.is_zero();
    if !has_x || !has_y {
        return None;
    }
    // For parabolas, the linear partner variable must be non-zero.
    if poly.xx.is_zero() && poly.x.is_zero() {
        return None;
    }
    if poly.yy.is_zero() && poly.y.is_zero() {
        return None;
    }

    let explicit_y_fn =
        matches!(&lhs, Expr::Var(v) if v == "y") && !rhs.referenced_vars().contains("y");

    Some(ParsedConic {
        poly,
        explicit_y_fn,
    })
}

/// Returns `true` for non-explicit 2D conic equations (`x^2 + y^2 = 25`, `x^2/9 + y^2/4 = 1`,
/// `y^2 - 4y - 8x + 12 = 0`, etc.), strictly excluding 1-var equations, linear lines, and `y = f(x)`.
#[must_use]
pub fn is_conic_equation_str(input: &str) -> bool {
    parse_conic_internal(input).is_some_and(|c| !c.explicit_y_fn)
}

/// Returns `true` for any conic equation including explicit parabolas like `y = x^2 - 4x + 3`,
/// so `Analisis Irisan Kerucut` can appear as an optional method without replacing existing routes.
#[must_use]
pub fn is_conic_candidate_str(input: &str) -> bool {
    parse_conic_internal(input).is_some()
}

// =============================================================================
// LaTeX & ExactValue Formatting Helpers (100% KaTeX-Strict, No Raw Unicode Math)
// =============================================================================

fn rbig_to_latex(r: &RBig) -> String {
    ExactValue::Rational(r.clone()).to_latex()
}

fn rbig_to_f64(r: &RBig) -> f64 {
    r.to_f64().value()
}

fn rbig_is_neg(r: &RBig) -> bool {
    r < &RBig::ZERO
}

fn rbig_is_pos(r: &RBig) -> bool {
    r > &RBig::ZERO
}

fn rbig_abs(r: &RBig) -> RBig {
    if rbig_is_neg(r) { -r } else { r.clone() }
}

fn exact_sqrt_positive(r: &RBig) -> ExactValue {
    assert!(rbig_is_pos(r));
    ExactValue::Rational(r.clone())
        .checked_sqrt()
        .unwrap_or_else(|_| ExactValue::from_int(0))
}

fn exact_div_positive_sqrt(num_sq: &RBig, den_sq: &RBig) -> ExactValue {
    let ratio_sq = num_sq / den_sq;
    exact_sqrt_positive(&ratio_sq)
}

/// Formats `(var - shift)` cleanly: `x`, `(x - 2)`, or `(x + 3)`.
fn fmt_shifted_var(var: &str, shift: &RBig, with_parens: bool) -> String {
    if shift.is_zero() {
        return var.to_string();
    }
    let body = if rbig_is_pos(shift) {
        format!("{var} - {}", rbig_to_latex(shift))
    } else {
        format!("{var} + {}", rbig_to_latex(&(-shift)))
    };
    if with_parens {
        format!(r"\left({body}\right)")
    } else {
        body
    }
}

/// Formats `(var - shift)^2` cleanly: `x^2`, `(x - 2)^2`, or `(x + 3)^2`.
fn fmt_shifted_sq(var: &str, shift: &RBig) -> String {
    if shift.is_zero() {
        format!("{var}^2")
    } else {
        format!("{}^2", fmt_shifted_var(var, shift, true))
    }
}

/// Formats `\frac{(var - shift)^2}{denom}` or `(var - shift)^2` if `denom == 1`.
fn fmt_conic_term(var: &str, shift: &RBig, denom: &RBig) -> String {
    let num = fmt_shifted_sq(var, shift);
    if *denom == RBig::ONE {
        num
    } else {
        format!(r"\frac{{{num}}}{{{}}}", rbig_to_latex(denom))
    }
}

/// Formats `A(x^2 + bx)` or `x^2 + bx` cleanly for grouping steps.
fn fmt_quad_group(coeff: &RBig, var: &str, lin_coeff: &RBig) -> String {
    let lin_part = if lin_coeff.is_zero() {
        String::new()
    } else {
        let sign = if rbig_is_neg(lin_coeff) { " - " } else { " + " };
        let abs = rbig_abs(lin_coeff);
        if abs == RBig::ONE {
            format!("{sign}{var}")
        } else {
            format!("{sign}{}{var}", rbig_to_latex(&abs))
        }
    };
    let inner = format!("{var}^2{lin_part}");
    if *coeff == RBig::ONE {
        if lin_part.is_empty() {
            inner
        } else {
            format!(r"\left({inner}\right)")
        }
    } else if *coeff == -RBig::ONE {
        format!(r"-\left({inner}\right)")
    } else {
        format!(r"{}\left({inner}\right)", rbig_to_latex(coeff))
    }
}

/// Formats `(h +- delta, k)` or `(h, k +- delta)` cleanly in LaTeX.
fn fmt_pm_pair(h: &RBig, k: &RBig, delta: &ExactValue, on_x: bool) -> String {
    let fmt_coord = |base: &RBig| -> String {
        match delta {
            ExactValue::Rational(r) => {
                let p1 = ExactValue::Rational(base + r).to_latex();
                let p2 = ExactValue::Rational(base - r).to_latex();
                format!("{p1} \\text{{ dan }} {p2}")
            }
            _ => {
                if base.is_zero() {
                    format!(r"\pm {}", delta.to_latex())
                } else {
                    format!(r"{} \pm {}", rbig_to_latex(base), delta.to_latex())
                }
            }
        }
    };
    if on_x {
        if let ExactValue::Rational(r) = delta {
            format!(
                r"\left({}, {}\right),\; \left({}, {}\right)",
                rbig_to_latex(&(h - r)),
                rbig_to_latex(k),
                rbig_to_latex(&(h + r)),
                rbig_to_latex(k),
            )
        } else {
            format!(r"\left({}, {}\right)", fmt_coord(h), rbig_to_latex(k))
        }
    } else if let ExactValue::Rational(r) = delta {
        format!(
            r"\left({}, {}\right),\; \left({}, {}\right)",
            rbig_to_latex(h),
            rbig_to_latex(&(k - r)),
            rbig_to_latex(h),
            rbig_to_latex(&(k + r)),
        )
    } else {
        format!(r"\left({}, {}\right)", rbig_to_latex(h), fmt_coord(k))
    }
}

fn make_step(
    kind: LinearStepKind,
    description: impl Into<String>,
    left_latex: impl Into<String>,
    right_latex: impl Into<String>,
    sub_steps: Vec<LinearStep>,
) -> LinearStep {
    LinearStep {
        kind,
        description: description.into(),
        left_latex: left_latex.into(),
        right_latex: right_latex.into(),
        sub_steps,
    }
}

fn fmt_general_poly_latex(p: &Poly2D) -> String {
    let mut terms: Vec<(bool, String)> = Vec::new();
    let mut push_term = |coeff: &RBig, body: &str| {
        if coeff.is_zero() {
            return;
        }
        let neg = rbig_is_neg(coeff);
        let abs = rbig_abs(coeff);
        let s = if body.is_empty() {
            rbig_to_latex(&abs)
        } else if abs == RBig::ONE {
            body.to_string()
        } else {
            format!("{}{body}", rbig_to_latex(&abs))
        };
        terms.push((neg, s));
    };
    push_term(&p.xx, "x^2");
    push_term(&p.yy, "y^2");
    push_term(&p.x, "x");
    push_term(&p.y, "y");
    push_term(&p.c, "");

    if terms.is_empty() {
        return "0".to_string();
    }
    let mut out = String::new();
    for (idx, (neg, s)) in terms.into_iter().enumerate() {
        if idx == 0 {
            if neg {
                out.push('-');
            }
            out.push_str(&s);
        } else if neg {
            out.push_str(" - ");
            out.push_str(&s);
        } else {
            out.push_str(" + ");
            out.push_str(&s);
        }
    }
    out
}

/// Builds completing-the-square sub-steps for `A x^2 + D x` and/or `C y^2 + E y`.
fn build_completing_square_sub_steps(
    a: &RBig,
    d: &RBig,
    c: &RBig,
    e: &RBig,
    f: &RBig,
) -> Vec<LinearStep> {
    let two = RBig::from(IBig::from(2));
    let mut subs = Vec::new();

    if !a.is_zero() && !d.is_zero() {
        let b_x = d / a;
        let half_x = &b_x / &two;
        let sq_x = &half_x * &half_x;
        let add_x = a * &sq_x;
        subs.push(make_step(
            LinearStepKind::MoveVariableTerm,
            format!(
                "Untuk suku $x$, ambil setengah koefisien ${}$ lalu kuadratkan:",
                rbig_to_latex(&b_x)
            ),
            format!(r"\left(\frac{{{}}}{{2}}\right)^2", rbig_to_latex(&b_x)),
            rbig_to_latex(&sq_x),
            Vec::new(),
        ));
        if *a != RBig::ONE {
            subs.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Karena ada faktor pengali ${}$ di luar kurung, tambahkan hasil kalinya ke ruas kanan:",
                    rbig_to_latex(a)
                ),
                format!(r"{} \cdot {}", rbig_to_latex(a), rbig_to_latex(&sq_x)),
                rbig_to_latex(&add_x),
                Vec::new(),
            ));
        }
    }

    if !c.is_zero() && !e.is_zero() {
        let b_y = e / c;
        let half_y = &b_y / &two;
        let sq_y = &half_y * &half_y;
        let add_y = c * &sq_y;
        subs.push(make_step(
            LinearStepKind::MoveVariableTerm,
            format!(
                "Untuk suku $y$, ambil setengah koefisien ${}$ lalu kuadratkan:",
                rbig_to_latex(&b_y)
            ),
            format!(r"\left(\frac{{{}}}{{2}}\right)^2", rbig_to_latex(&b_y)),
            rbig_to_latex(&sq_y),
            Vec::new(),
        ));
        if *c != RBig::ONE {
            subs.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Kalikan dengan faktor ${}$ di depan kurung $y$ untuk menyeimbangkan ruas kanan:",
                    rbig_to_latex(c)
                ),
                format!(r"{} \cdot {}", rbig_to_latex(c), rbig_to_latex(&sq_y)),
                rbig_to_latex(&add_y),
                Vec::new(),
            ));
        }
    }

    if !a.is_zero() && !c.is_zero() {
        let h = -d / (&two * a);
        let k = -e / (&two * c);
        let add_x = a * &h * &h;
        let add_y = c * &k * &k;
        let rhs = &add_x + &add_y - f;
        subs.push(make_step(
            LinearStepKind::CombineLikeTerms,
            "Jumlahkan konstanta ruas kanan setelah penyeimbangan kedua suku:",
            format!(
                "{} + {} + {}",
                rbig_to_latex(&(-f)),
                rbig_to_latex(&add_x),
                rbig_to_latex(&add_y)
            ),
            rbig_to_latex(&rhs),
            Vec::new(),
        ));
    }

    subs
}

// =============================================================================
// Main Entry Point: Exact Conic Classification & Step-by-Step Generator
// =============================================================================

/// Analyzes a 2D conic equation into exact standard form, properties, and step-by-step trace.
pub fn analyze_conic_str(input: &str) -> Result<ConicAnalysis, MathError> {
    let parsed = parse_conic_internal(input).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Persamaan bukan irisan kerucut 2 variabel (Ax^2 + Cy^2 + Dx + Ey + F = 0).".into(),
        )
    })?;
    let mut p = parsed.poly;
    let mut steps = Vec::new();

    steps.push(make_step(
        LinearStepKind::Initial,
        "Tulis ulang persamaan dalam bentuk umum $Ax^2 + Cy^2 + Dx + Ey + F = 0$:",
        fmt_general_poly_latex(&p),
        "0",
        Vec::new(),
    ));

    let general_coeffs = [
        rbig_to_f64(&p.xx),
        rbig_to_f64(&p.yy),
        rbig_to_f64(&p.x),
        rbig_to_f64(&p.y),
        rbig_to_f64(&p.c),
    ];

    // 1. Parabola: exactly one of A, C is zero.
    if p.xx.is_zero() || p.yy.is_zero() {
        return solve_parabola(p, general_coeffs, steps);
    }

    // Normalize sign so A > 0 when A and C share the same sign (Circle / Ellipse).
    if rbig_is_neg(&p.xx) && rbig_is_neg(&p.yy) {
        p = p.neg();
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            "Kalikan kedua ruas dengan $-1$ agar koefisien kuadrat bernilai positif:",
            fmt_general_poly_latex(&p),
            "0",
            Vec::new(),
        ));
    }

    let ac = &p.xx * &p.yy;
    if p.xx == p.yy {
        solve_circle(p, general_coeffs, steps)
    } else if rbig_is_pos(&ac) {
        solve_ellipse(p, general_coeffs, steps)
    } else {
        solve_hyperbola(p, general_coeffs, steps)
    }
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn classifies_circle_ellipse_hyperbola_parabola_and_rejects_non_conics() {
        assert!(!is_conic_equation_str("x^2 - 5x + 6 = 0"));
        assert!(!is_conic_equation_str("y = 2x + 1"));
        assert!(!is_conic_equation_str("2x + y = 10 ; x - y = 2"));
        assert!(!is_conic_equation_str("y = x^2 - 4x + 3"));
        assert!(is_conic_candidate_str("y = x^2 - 4x + 3"));

        let c = analyze_conic_str("x^2 + y^2 - 4x + 6y - 12 = 0").unwrap();
        assert_eq!(c.kind, ConicKind::Circle);
        assert!((c.center.0 - 2.0).abs() < 1e-9 && (c.center.1 + 3.0).abs() < 1e-9);
        assert!((c.radius.unwrap() - 5.0).abs() < 1e-9);

        let e = analyze_conic_str("9x^2 + 4y^2 - 36x + 8y + 4 = 0").unwrap();
        assert_eq!(e.kind, ConicKind::Ellipse);
        assert!((e.center.0 - 2.0).abs() < 1e-9 && (e.center.1 + 1.0).abs() < 1e-9);
        assert!((e.semi_major.unwrap() - 3.0).abs() < 1e-9);
        assert!((e.semi_minor.unwrap() - 2.0).abs() < 1e-9);

        let h = analyze_conic_str("x^2 - y^2 = 4").unwrap();
        assert_eq!(h.kind, ConicKind::Hyperbola);
        assert!((h.semi_major.unwrap() - 2.0).abs() < 1e-9);
        assert!((h.asymptote_slope.unwrap() - 1.0).abs() < 1e-9);

        let ph = analyze_conic_str("y^2 - 4y - 8x + 12 = 0").unwrap();
        assert_eq!(ph.kind, ConicKind::Parabola);
        assert!((ph.center.0 - 1.0).abs() < 1e-9 && (ph.center.1 - 2.0).abs() < 1e-9);
        assert_eq!(ph.directrix, Some(('x', -1.0)));

        let pv = analyze_conic_str("x^2 - 6x - 4y + 5 = 0").unwrap();
        assert_eq!(pv.kind, ConicKind::Parabola);
        assert!((pv.center.0 - 3.0).abs() < 1e-9 && (pv.center.1 + 1.0).abs() < 1e-9);
        assert_eq!(pv.directrix, Some(('y', -2.0)));

        let deg = analyze_conic_str("x^2 + y^2 = 0").unwrap();
        assert_eq!(deg.kind, ConicKind::DegeneratePoint);
        let empty = analyze_conic_str("x^2 + y^2 = -9").unwrap();
        assert_eq!(empty.kind, ConicKind::EmptyReal);
    }
}
