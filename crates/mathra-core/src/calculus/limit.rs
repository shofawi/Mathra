use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{AngleUnit, BinaryOp, Expr, parse_expr, with_angle_unit};
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::CalculusQuery;
use super::diff::{
    differentiate_expr, format_clean_f64, substitute_expr, substitute_unevaluated,
};
use super::query::parse_calculus_query;
use super::simplify::{extract_poly_coeffs, simplify_expr};
use super::visual::build_limit_approach_visual;

/// Parses infinity limit targets: `\infty`, `+\infty`, `inf`, `+inf`, `∞` -> `Some(1)`,
/// and `-\infty`, `-inf`, `-∞` -> `Some(-1)`.
pub(super) fn parse_infinity_target(target_str: &str) -> Option<i8> {
    let mut s = target_str.trim();
    if s.starts_with('{') && s.ends_with('}') && s.len() >= 2 {
        s = s[1..s.len() - 1].trim();
    }
    if s.starts_with('(') && s.ends_with(')') && s.len() >= 2 {
        s = s[1..s.len() - 1].trim();
    }
    let compact: String = s.chars().filter(|c| !c.is_whitespace()).collect();
    match compact.as_str() {
        r"\infty" | r"+\infty" | "inf" | "+inf" | "∞" | "+∞" => Some(1),
        r"-\infty" | "-inf" | "-∞" => Some(-1),
        _ => None,
    }
}

fn substitute_known_env(expr: &Expr, var: &str, env: &BTreeMap<String, ExactValue>) -> Expr {
    let mut out = expr.clone();
    for (k, v) in env {
        if k != var {
            out = substitute_expr(&out, k, &Expr::Literal(v.clone()));
        }
    }
    simplify_expr(&out)
}

/// Evaluates `lim_{var -> ±∞} ast` using exact rational polynomial degree rules
/// with a Richardson-extrapolated multi-scale numerical convergence fallback.
fn eval_limit_at_infinity_with_steps(
    ast: &Expr,
    var: &str,
    sign: i8,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(ExactValue, bool, Vec<LinearStep>), MathError> {
    let inf_tex = if sign > 0 { r"\infty" } else { r"-\infty" };
    let lim_tex = format!(r"\lim_{{{var} \to {inf_tex}}} {}", ast.to_latex());

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!(
            "Amati perilaku fungsi saat {var} menuju {}",
            if sign > 0 { "+∞" } else { "-∞" }
        ),
        left_latex: lim_tex.clone(),
        right_latex: lim_tex.clone(),
        sub_steps: Vec::new(),
    }];

    // Constant expression wrt `var`.
    if !ast.referenced_vars().contains(var) {
        let val = ast.eval(env)?;
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Fungsi konstan tetap sama saat variabel menuju tak hingga".into(),
            left_latex: lim_tex,
            right_latex: val.to_latex(),
            sub_steps: Vec::new(),
        });
        return Ok((val.clone(), val.is_exact(), steps));
    }

    let resolved = substitute_known_env(ast, var, env);

    // 1. Exact rational polynomial rule: `P(x) / Q(x)`
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &resolved
        && let (Some(p), Some(q)) = (
            extract_poly_coeffs(left, var, 12),
            extract_poly_coeffs(right, var, 12),
        )
        && !q.is_empty()
    {
        let deg_q = q.len() - 1;
        if p.is_empty() {
            let zero = ExactValue::zero();
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Pembilang bernilai 0 sehingga limit bernilai 0".into(),
                left_latex: lim_tex,
                right_latex: zero.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((zero, true, steps));
        }
        let deg_p = p.len() - 1;
        if deg_p < deg_q {
            let zero = ExactValue::zero();
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Derajat pembilang ({deg_p}) lebih kecil dari penyebut ({deg_q}); bagi keduanya dengan {var}^{deg_q}"
                ),
                left_latex: format!(r"\deg(P) = {deg_p} < \deg(Q) = {deg_q}"),
                right_latex: "0".into(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Limit fungsi rasional menuju 0".into(),
                left_latex: lim_tex,
                right_latex: zero.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((zero, true, steps));
        }
        if deg_p == deg_q {
            let lead_p = p[deg_p].clone();
            let lead_q = q[deg_q].clone();
            let ratio = ExactValue::Rational(&lead_p / &lead_q);
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Derajat pembilang dan penyebut sama ({deg_p}); bagi dengan {var}^{deg_p} hingga tersisa rasio koefisien pangkat tertinggi"
                ),
                left_latex: format!(
                    r"\frac{{{}}}{{{}}}",
                    ExactValue::Rational(lead_p).to_latex(),
                    ExactValue::Rational(lead_q).to_latex()
                ),
                right_latex: ratio.to_latex(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil limit tak hingga (eksak)".into(),
                left_latex: lim_tex,
                right_latex: ratio.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((ratio, true, steps));
        }
        // deg_p > deg_q -> diverges to +∞ or -∞
        let lead_ratio = &p[deg_p] / &q[deg_q];
        let mut dir = if lead_ratio > RBig::ZERO { 1i8 } else { -1i8 };
        if sign < 0 && (deg_p - deg_q) % 2 == 1 {
            dir = -dir;
        }
        let dir_str = if dir > 0 { "+∞" } else { "-∞" };
        return Err(MathError::InvalidStepInput(format!(
            "Limit divergen menuju {dir_str} (derajat pembilang {deg_p} > derajat penyebut {deg_q})"
        )));
    }

    // 2. Non-constant pure polynomial always diverges at ±∞.
    if let Some(p) = extract_poly_coeffs(&resolved, var, 12)
        && p.len() > 1
    {
        let deg = p.len() - 1;
        let mut dir = if p[deg] > RBig::ZERO { 1i8 } else { -1i8 };
        if sign < 0 && deg % 2 == 1 {
            dir = -dir;
        }
        let dir_str = if dir > 0 { "+∞" } else { "-∞" };
        return Err(MathError::InvalidStepInput(format!(
            "Limit polinomial divergen menuju {dir_str}"
        )));
    }

    // 3. Multi-scale numerical convergence check with off-phase sampling (blocks oscillation & divergence)
    //    and 1-step Richardson extrapolation to remove O(1/x) bias.
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let s = f64::from(sign);
    let xs = [1e3 * s, 1e5 * s, 1.37e6 * s, 1e6 * s, 1e7 * s];
    let vs: Vec<f64> = xs
        .iter()
        .map(|&x| resolved.eval_f64(var, x, &f64_env))
        .collect();

    if vs.iter().all(|v| v.is_finite()) {
        let (v0, v1, v_off, v2, v3) = (vs[0], vs[1], vs[2], vs[3], vs[4]);
        let scale = 1.0 + v3.abs();
        let stabilized = (v3 - v2).abs() <= 1e-4 * scale
            && (v3 - v_off).abs() <= 1e-4 * scale
            && (v2 - v1).abs() <= 1e-3 * scale
            && (v3 - v0).abs() <= 5e-2 * scale;
        if stabilized {
            // 1-step Richardson extrapolation on (1e6, v2) and (1e7, v3) removes O(1/x) error.
            let x2 = 1e6 * s;
            let x3 = 1e7 * s;
            let rich = (x3 * v3 - x2 * v2) / (x3 - x2);
            let mut est = if rich.is_finite() && (rich - v3).abs() <= (v3 - v2).abs() + 1e-9 {
                rich
            } else {
                v3
            };
            if est.abs() < 1e-7 {
                est = 0.0;
            }
            let clean = format_clean_f64(est);
            let is_exact_zero_or_int =
                (est - est.round()).abs() < 1e-8 && (v3 - est.round()).abs() < 1e-4;
            let val = if is_exact_zero_or_int {
                ExactValue::from_int(est.round() as i64)
            } else {
                ExactValue::from_inexact_decimal_str(&clean)?
            };
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!(
                    "Uji nilai untuk ${var}$ sangat besar (hingga ${}$): nilai stabil mendekati ${}$",
                    if sign > 0 { "+10^7" } else { "-10^7" },
                    val.to_latex()
                ),
                left_latex: format!(
                    r"f({}) \approx {}",
                    if sign > 0 { "10^7" } else { "-10^7" },
                    format_clean_f64(v3)
                ),
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil limit tak hingga".into(),
                left_latex: lim_tex,
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((val, is_exact_zero_or_int, steps));
        }
    }

    Err(MathError::InvalidStepInput(format!(
        "Limit divergen atau berosilasi saat {var} menuju {}",
        if sign > 0 { "+∞" } else { "-∞" }
    )))
}

/// Evaluates `lim_{var -> target} body` via infinity rules, direct substitution, L'Hôpital (up to order 3), or numeric check.
pub(super) fn eval_limit_with_steps(
    body_str: &str,
    var: &str,
    target_str: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<(ExactValue, bool, Vec<LinearStep>), MathError> {
    let ast = parse_expr(body_str)?;
    if let Some(inf_sign) = parse_infinity_target(target_str) {
        return eval_limit_at_infinity_with_steps(&ast, var, inf_sign, env);
    }
    let target_val = parse_expr(target_str)?.eval(env)?;

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!("Substitusi langsung ${var} = {}$", target_val.to_latex()),
        left_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
        right_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
        sub_steps: Vec::new(),
    }];

    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let t = target_val.to_f64();

    // 1. Direct substitution, checked against two-sided continuity (catches jump discontinuities like `floor(x)` at 0).
    let mut sub_env = env.clone();
    sub_env.insert(var.to_string(), target_val.clone());
    if let Ok(direct) = ast.eval(&sub_env) {
        let l_chk = ast.eval_f64(var, t - 1e-6, &f64_env);
        let r_chk = ast.eval_f64(var, t + 1e-6, &f64_env);
        let d_f64 = direct.to_f64();
        let continuous = l_chk.is_finite()
            && r_chk.is_finite()
            && (l_chk - r_chk).abs() <= 1e-2 * (1.0 + d_f64.abs())
            && (l_chk - d_f64).abs() <= 1e-2 * (1.0 + d_f64.abs());
        if continuous {
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Substitusi langsung menghasilkan nilai terdefinisi".into(),
                left_latex: format!(r"\lim_{{{var} \to {}}} {}", target_val.to_latex(), ast.to_latex()),
                right_latex: direct.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((direct.clone(), direct.is_exact(), steps));
        }
        return Err(MathError::InvalidStepInput(
            "Limit tidak ada karena limit kiri ≠ limit kanan (diskontinuitas loncatan)".into(),
        ));
    }

    // 2. Indeterminate 0/0: apply L'Hopital's rule up to order 3.
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &ast
    {
        let mut num = (**left).clone();
        let mut den = (**right).clone();

        for order in 1..=3 {
            let num_v = num.eval(&sub_env);
            let den_v = den.eval(&sub_env);
            let is_zero_over_zero = matches!((&num_v, &den_v), (Ok(nv), Ok(dv)) if nv.is_zero() && dv.is_zero());
            if !is_zero_over_zero {
                break;
            }
            let prev_num_expr = num.clone();
            let prev_den_expr = den.clone();
            let prev_num_tex = prev_num_expr.to_latex();
            let prev_den_tex = prev_den_expr.to_latex();
            num = differentiate_expr(&prev_num_expr, var)?;
            den = differentiate_expr(&prev_den_expr, var)?;
            let next_lim_tex = format!(
                r"\lim_{{{var} \to {}}} \frac{{{}}}{{{}}}",
                target_val.to_latex(),
                num.to_latex(),
                den.to_latex()
            );
            let sub_val_expr = Expr::Literal(target_val.clone());
            let raw_num_sub = substitute_unevaluated(&prev_num_expr, var, &sub_val_expr).to_latex();
            let raw_den_sub = substitute_unevaluated(&prev_den_expr, var, &sub_val_expr).to_latex();
            let lhopital_subs = vec![
                LinearStep::new(
                    LinearStepKind::Initial,
                    format!(
                        "Bukti bentuk tak tentu saat ${var} = {}$: pembilang dan penyebut sama-sama bernilai $0$",
                        target_val.to_latex()
                    ),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                    format!(r"\frac{{{raw_num_sub}}}{{{raw_den_sub}}} = \frac{{0}}{{0}}"),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan pembilang terhadap ${var}$"),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_num_tex}\right) = {}", num.to_latex()),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_num_tex}\right) = {}", num.to_latex()),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Turunkan penyebut terhadap ${var}$"),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_den_tex}\right) = {}", den.to_latex()),
                    format!(r"\frac{{d}}{{d{var}}}\left({prev_den_tex}\right) = {}", den.to_latex()),
                ),
            ];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Bentuk tak tentu $\\frac{{0}}{{0}}$, terapkan Aturan L'Hôpital ke-${order}$ (turunkan pembilang dan penyebut)"
                    ),
                    format!(
                        r"\lim_{{{var} \to {}}} \frac{{{prev_num_tex}}}{{{prev_den_tex}}}",
                        target_val.to_latex()
                    ),
                    next_lim_tex.clone(),
                )
                .with_sub_steps(lhopital_subs),
            );

            if let (Ok(nv), Ok(dv)) = (num.eval(&sub_env), den.eval(&sub_env))
                && !dv.is_zero()
                && let Ok(q) = nv.checked_div(&dv)
            {
                steps.push(LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!(
                        "Substitusi ${var} = {}$ setelah Aturan L'Hôpital",
                        target_val.to_latex()
                    ),
                    left_latex: next_lim_tex,
                    right_latex: q.to_latex(),
                    sub_steps: Vec::new(),
                });
                return Ok((q.clone(), q.is_exact(), steps));
            }
        }
    }

    // 3. Fallback: two-scale two-sided numeric limit check (detects `±∞` divergence like `1/x^2` AND left != right!).
    let l1 = ast.eval_f64(var, t - 1e-5, &f64_env);
    let r1 = ast.eval_f64(var, t + 1e-5, &f64_env);
    let l2 = ast.eval_f64(var, t - 1e-7, &f64_env);
    let r2 = ast.eval_f64(var, t + 1e-7, &f64_env);

    // Reject divergence to +∞ / -∞ (values explode by >10x as h shrinks 100x!).
    if l1.is_finite()
        && r1.is_finite()
        && l2.is_finite()
        && r2.is_finite()
        && l2.abs() > 1e6
        && r2.abs() > 1e6
        && l2.abs() > 10.0 * l1.abs()
        && r2.abs() > 10.0 * r1.abs()
    {
        return Err(MathError::InvalidStepInput(
            "Limit divergen menuju tak hingga (±∞)".into(),
        ));
    }

    if l1.is_finite() && r1.is_finite() && l2.is_finite() && r2.is_finite() {
        let tol = 1e-3 * (1.0 + l2.abs().max(r2.abs()));
        let sides_agree = (l2 - r2).abs() <= tol;
        let stabilized = (l2 - l1).abs() <= 1e-2 * (1.0 + l2.abs())
            && (r2 - r1).abs() <= 1e-2 * (1.0 + r2.abs());
        if sides_agree && stabilized {
            let mid = 0.5 * (l2 + r2);
            let clean = format_clean_f64(mid);
            let val = ExactValue::from_inexact_decimal_str(&clean)?;
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Limit kiri dan kanan konvergen secara numerik".into(),
                left_latex: r"\text{Hasil}".into(),
                right_latex: val.to_latex(),
                sub_steps: Vec::new(),
            });
            return Ok((val, false, steps));
        }
        if !sides_agree {
            return Err(MathError::InvalidStepInput(
                "Limit tidak ada karena limit kiri ≠ limit kanan".into(),
            ));
        }
    }

    Err(MathError::InvalidStepInput(
        "Limit tidak ada atau divergen pada titik tersebut".into(),
    ))
}

/// Generates step-by-step limit steps (`\lim_{x \to a} f(x)`).
pub fn generate_limit_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    with_angle_unit(AngleUnit::Rad, || {
        let Some(CalculusQuery::Limit { var, target, body }) = parse_calculus_query(input) else {
            return Err(MathError::InvalidStepInput("Bukan notasi limit".into()));
        };
        let (val, _exact, steps) = eval_limit_with_steps(&body, &var, &target, env)?;
        let summary_latex = val.to_latex();
        let conclude_step = steps.len().saturating_sub(1);
        if let Some(visual) = build_limit_approach_visual(
            &body,
            &var,
            &target,
            env,
            &summary_latex,
            val.to_f64(),
            conclude_step,
        ) {
            return Ok(MethodStepsOutput::IntegralVisual {
                method_title: "Limit & Aturan L'Hôpital".into(),
                summary_latex,
                visual,
                steps,
            });
        }
        Ok(MethodStepsOutput::StepsList {
            method_title: "Limit & Aturan L'Hôpital".into(),
            summary_latex,
            steps,
        })
    })
}
