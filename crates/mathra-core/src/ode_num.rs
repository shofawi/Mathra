use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use statrs::distribution::{ContinuousCDF, StudentsT};

use crate::calculus::{
    IntegralVisualTrace, NewtonIterPoint, OdeStepPoint, SlopeTick, build_nice_axis_ticks,
    differentiate_expr,
};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
    split_top_level_equation,
};
use crate::methods::MethodStepsOutput;
use crate::plotter::find_roots;
use crate::stats::welford_stats;
use crate::steps::{LinearStep, LinearStepKind};

/// Parsed first-order ODE `y' = f(x, y)` (with optional initial condition `; y(x0) = y0`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OdeQuery {
    pub rhs: String,
    pub x0: f64,
    pub y0: f64,
    pub x_end: f64,
    pub steps: usize,
}

/// Result of solving an ODE via 4th-order Runge-Kutta (RK4).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OdeResult {
    pub x_end: f64,
    pub y_end: f64,
    pub display: String,
    pub latex: String,
}

/// Returns `true` if `input` is a first-order ODE such as `y' = -y` or `y' = x + y ; y(0) = 1`.
#[must_use]
pub fn is_ode_str(input: &str) -> bool {
    parse_ode_query(input).is_some()
}

/// Parses `y' = f(x, y)` with optional `; y(x0) = y0`.
#[must_use]
pub fn parse_ode_query(input: &str) -> Option<OdeQuery> {
    let cleaned = sanitize_latex_decorations(input);
    let s = cleaned.trim();
    if s.is_empty() || has_unfilled_placeholder(s) {
        return None;
    }

    let mut parts = s.split(';');
    let main_eq = parts.next()?.trim();
    let (lhs, rhs) = split_top_level_equation(main_eq)?;
    let lhs_clean = lhs.trim().replace(' ', "");
    if lhs_clean != "y'" && lhs_clean != r"\frac{dy}{dx}" && lhs_clean != "dy/dx" {
        return None;
    }
    let rhs_s = rhs.trim();
    if rhs_s.is_empty() || parse_expr(rhs_s).is_err() {
        return None;
    }

    let mut x0 = 0.0;
    let mut y0 = 1.0;
    if let Some(ic) = parts.next()
        && let Some((ic_l, ic_r)) = split_top_level_equation(ic.trim())
    {
        let ic_l = ic_l.trim();
        if let Some(inner) = ic_l.strip_prefix("y(").and_then(|t| t.strip_suffix(')'))
            && let Ok(xv) = parse_expr(inner.trim()).and_then(|e| e.eval(&BTreeMap::new()))
            && let Ok(yv) = parse_expr(ic_r.trim()).and_then(|e| e.eval(&BTreeMap::new()))
        {
            x0 = xv.to_f64();
            y0 = yv.to_f64();
        }
    }

    Some(OdeQuery {
        rhs: rhs_s.to_string(),
        x0,
        y0,
        x_end: x0 + 1.0,
        steps: 5,
    })
}

/// Formats an ODE nicely in KaTeX.
#[must_use]
pub fn ode_str_to_latex(input: &str) -> Option<String> {
    let q = parse_ode_query(input)?;
    let rhs_tex = parse_expr(&q.rhs).map_or(q.rhs, |e| e.to_latex());
    Some(format!(
        r"y' = {rhs_tex},\quad y({}) = {}",
        fmt_num(q.x0),
        fmt_num(q.y0)
    ))
}

fn eval_ode_rhs(ast: &Expr, x: f64, y: f64, env: &BTreeMap<String, f64>) -> f64 {
    let mut local = env.clone();
    local.insert("y".to_string(), y);
    ast.eval_f64("x", x, &local)
}

fn rk4_integrate(
    ast: &Expr,
    x0: f64,
    y0: f64,
    x_end: f64,
    n: usize,
    f64_env: &BTreeMap<String, f64>,
) -> Option<f64> {
    let h = (x_end - x0) / (n as f64);
    let mut x = x0;
    let mut y = y0;
    for _ in 0..n {
        let k1 = eval_ode_rhs(ast, x, y, f64_env);
        let k2 = eval_ode_rhs(ast, x + 0.5 * h, y + 0.5 * h * k1, f64_env);
        let k3 = eval_ode_rhs(ast, x + 0.5 * h, y + 0.5 * h * k2, f64_env);
        let k4 = eval_ode_rhs(ast, x + h, y + h * k3, f64_env);
        y += (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
        x += h;
        if !y.is_finite() || y.abs() > 1e100 {
            return None;
        }
    }
    Some(y)
}

/// Solves `y' = f(x, y)` using RK4 with automatic step-doubling verification (`n=100 vs 200`,
/// refining to `1000 vs 2000` for stiff ODEs so unstable/divergent outputs are never returned silently).
pub fn solve_ode_rk4(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<OdeResult, MathError> {
    let Some(q) = parse_ode_query(input) else {
        return Err(MathError::InvalidStepInput(
            "Format ODE tidak valid (contoh: y' = -y)".into(),
        ));
    };
    let ast = parse_expr(&q.rhs)?;
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();

    let y = if let (Some(y100), Some(y200)) = (
        rk4_integrate(&ast, q.x0, q.y0, q.x_end, 100, &f64_env),
        rk4_integrate(&ast, q.x0, q.y0, q.x_end, 200, &f64_env),
    ) && (y200 - y100).abs() <= 1e-5 * (1.0 + y200.abs())
    {
        y200
    } else if let (Some(y1000), Some(y2000)) = (
        rk4_integrate(&ast, q.x0, q.y0, q.x_end, 1000, &f64_env),
        rk4_integrate(&ast, q.x0, q.y0, q.x_end, 2000, &f64_env),
    ) && (y2000 - y1000).abs() <= 1e-4 * (1.0 + y2000.abs())
    {
        y2000
    } else {
        return Err(MathError::InvalidStepInput(
            "Solusi ODE terlalu kaku atau divergen pada selang ini".into(),
        ));
    };

    let disp = format!("y({}) ≈ {:.6}", fmt_num(q.x_end), y);
    let tex = format!(r"y({}) \approx {:.6}", fmt_num(q.x_end), y);
    Ok(OdeResult {
        x_end: q.x_end,
        y_end: y,
        display: disp,
        latex: tex,
    })
}

/// Generates step-by-step RK4 iteration trace for `y' = f(x, y)`.
pub fn generate_ode_rk4_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some(q) = parse_ode_query(input) else {
        return Err(MathError::InvalidStepInput("Bukan persamaan ODE".into()));
    };
    let ast = parse_expr(&q.rhs)?;
    let f64_env: BTreeMap<String, f64> = env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    let h = (q.x_end - q.x0) / (q.steps as f64);

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        format!(
            "Kondisi awal $y({}) = {}$ dengan langkah $h = {}$",
            fmt_num(q.x0),
            fmt_num(q.y0),
            fmt_num(h)
        ),
        format!("y' = {}", ast.to_latex()),
        format!("y' = {}", ast.to_latex()),
    )];

    let fmt_p4 = |v: f64| -> String {
        if v < 0.0 {
            format!(r"\left({v:.4}\right)")
        } else {
            format!("{v:.4}")
        }
    };

    let mut x = q.x0;
    let mut y = q.y0;
    let mut trajectory = vec![OdeStepPoint {
        step_idx: 0,
        x,
        y,
    }];
    for i in 1..=q.steps {
        let x_mid = x + 0.5 * h;
        let k1 = eval_ode_rhs(&ast, x, y, &f64_env);
        let y_k2 = y + 0.5 * h * k1;
        let k2 = eval_ode_rhs(&ast, x_mid, y_k2, &f64_env);
        let y_k3 = y + 0.5 * h * k2;
        let k3 = eval_ode_rhs(&ast, x_mid, y_k3, &f64_env);
        let x_next = x + h;
        let y_k4 = y + h * k3;
        let k4 = eval_ode_rhs(&ast, x_next, y_k4, &f64_env);
        let y_next = y + (h / 6.0) * (k1 + 2.0 * k2 + 2.0 * k3 + k4);
        let step_idx = steps.len();

        let k1_eq = format!(r"k_1 = f({x:.4}, {y:.4}) = {k1:.6}");
        let k2_eq = format!(r"k_2 = f({x_mid:.4}, {y_k2:.4}) = {k2:.6}");
        let k3_eq = format!(r"k_3 = f({x_mid:.4}, {y_k3:.4}) = {k3:.6}");
        let k4_eq = format!(r"k_4 = f({x_next:.4}, {y_k4:.4}) = {k4:.6}");
        let avg_eq = format!(
            r"y_{{{i}}} = {y:.6} + \frac{{{}}}{{6}}\left({k1:.4} + 2 \cdot {} + 2 \cdot {} + {}\right) = {y_next:.6}",
            fmt_num(h),
            fmt_p4(k2),
            fmt_p4(k3),
            fmt_p4(k4)
        );
        let rk4_subs = vec![
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Gradien awal", k1_eq.clone(), k1_eq),
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Gradien tengah ke-1", k2_eq.clone(), k2_eq),
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Gradien tengah ke-2", k3_eq.clone(), k3_eq),
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Gradien ujung", k4_eq.clone(), k4_eq),
            LinearStep::new(LinearStepKind::Conclude, "Rata-rata tertimbang RK4", avg_eq.clone(), avg_eq),
        ];

        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Langkah {i} dari $x = {}$ ke $x = {}$", fmt_num(x), fmt_num(x_next)),
                format!("y({:.2})", x_next),
                format!("{y_next:.6}"),
            )
            .with_sub_steps(rk4_subs),
        );
        if x_next.is_finite() && y_next.is_finite() {
            trajectory.push(OdeStepPoint {
                step_idx,
                x: x_next,
                y: y_next,
            });
        }
        x = x_next;
        y = y_next;
    }

    let summary_latex = format!(r"y({}) \approx {:.6}", fmt_num(q.x_end), y);
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Hasil metode Runge-Kutta Orde 4 (RK4)".into(),
        left_latex: summary_latex.clone(),
        right_latex: summary_latex.clone(),
        sub_steps: Vec::new(),
    });

    if trajectory.len() >= 2
        && let Some(visual) = build_ode_rk4_visual(
            &ast,
            &f64_env,
            q.x0,
            q.y0,
            q.x_end,
            y,
            h,
            &summary_latex,
            trajectory,
            conclude_step,
        )
    {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: "Runge-Kutta Orde 4 (RK4)".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Runge-Kutta Orde 4 (RK4)".into(),
        summary_latex,
        steps,
    })
}

#[allow(clippy::too_many_arguments)]
fn build_ode_rk4_visual(
    ast: &Expr,
    f64_env: &BTreeMap<String, f64>,
    x0: f64,
    y0: f64,
    x_end: f64,
    y_end: f64,
    h: f64,
    summary_latex: &str,
    trajectory: Vec<OdeStepPoint>,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    if !x0.is_finite() || !y0.is_finite() || !x_end.is_finite() || !y_end.is_finite() {
        return None;
    }
    let mut x_lo = x0.min(x_end);
    let mut x_hi = x0.max(x_end);
    let mut y_lo = y0.min(y_end).min(0.0);
    let mut y_hi = y0.max(y_end).max(0.0);
    for pt in &trajectory {
        x_lo = x_lo.min(pt.x);
        x_hi = x_hi.max(pt.x);
        y_lo = y_lo.min(pt.y);
        y_hi = y_hi.max(pt.y);
    }
    let x_span = (x_hi - x_lo).max(0.5);
    let y_span = (y_hi - y_lo).max(0.5);
    let x_min = x_lo - x_span * 0.14;
    let x_max = x_hi + x_span * 0.14;
    let y_min = y_lo - y_span * 0.2;
    let y_max = y_hi + y_span * 0.2;

    // 8 x 5 slope-field grid ("medan arah")
    let nx = 8usize;
    let ny = 5usize;
    let mut slope_field = Vec::with_capacity(nx * ny);
    for ix in 0..nx {
        let gx = x_min + (x_max - x_min) * (ix as f64 + 0.5) / (nx as f64);
        for iy in 0..ny {
            let gy = y_min + (y_max - y_min) * (iy as f64 + 0.5) / (ny as f64);
            let s = eval_ode_rhs(ast, gx, gy, f64_env);
            if s.is_finite() {
                slope_field.push(SlopeTick {
                    x: gx,
                    y: gy,
                    slope: s,
                });
            }
        }
    }

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::OdeRk4Field {
        rhs_latex: ast.to_latex(),
        x0,
        y0,
        x_end,
        y_end,
        h,
        summary_latex: summary_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        slope_field,
        trajectory,
        conclude_step,
    })
}

/// Generates step-by-step Newton-Raphson iterations for a non-linear/transcendental equation `LHS = RHS`.
pub fn generate_newton_raphson_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let cleaned = sanitize_latex_decorations(input);
    let Some((lhs_s, rhs_s)) = split_top_level_equation(&cleaned) else {
        return Err(MathError::InvalidStepInput("Bukan persamaan".into()));
    };
    let lhs = parse_expr(lhs_s.trim())?;
    let rhs = parse_expr(rhs_s.trim())?;
    let f_ast = Expr::Binary {
        op: BinaryOp::Sub,
        left: Box::new(lhs),
        right: Box::new(rhs),
    };
    let vars: Vec<String> = f_ast
        .referenced_vars()
        .into_iter()
        .filter(|v| v != "pi" && v != "e")
        .collect();
    let var = vars
        .iter()
        .find(|v| !env.contains_key(*v))
        .or_else(|| vars.first())
        .cloned()
        .ok_or_else(|| MathError::InvalidStepInput("Tidak ada variabel yang dicari".into()))?;
    let df_ast = differentiate_expr(&f_ast, &var)?;
    let mut f64_env: BTreeMap<String, f64> =
        env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    f64_env.remove(&var);

    // Pick a sensible initial guess slightly perturbed from the first real root so user sees real convergence!
    let roots = find_roots(&f_ast, &var, &f64_env, -50.0, 50.0, 512);
    let x0 = roots.first().map_or(1.0, |&r| (r + 0.35).clamp(-49.0, 49.0));
    let mut x = x0;

    let f_tex = f_ast.to_latex();
    let df_tex = df_ast.to_latex();
    let step0_tex = format!(r"f({var}) = {f_tex},\quad f'({var}) = {df_tex}");
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Ubah ke $f({var}) = 0$ dan cari turunan $f'({var})$"),
            step0_tex.clone(),
            step0_tex,
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Tebakan awal ${var}_0 = {x:.4}$"),
            format!("{var}_0"),
            format!("{x:.6}"),
        ),
    ];

    let mut iterations = Vec::new();
    for iter in 1..=8 {
        let fx = f_ast.eval_f64(&var, x, &f64_env);
        let dfx = df_ast.eval_f64(&var, x, &f64_env);
        if !fx.is_finite() || !dfx.is_finite() || dfx.abs() < 1e-12 {
            break;
        }
        let x_next = x - fx / dfx;
        let delta = (x_next - x).abs();
        let step_idx = steps.len();
        let fx_eq = format!(r"f({x:.6}) = {fx:.6}");
        let dfx_eq = format!(r"f'({x:.6}) = {dfx:.6}");
        let upd_eq = format!(r"{var}_{{{iter}}} = {x:.6} - \frac{{{fx:.6}}}{{{dfx:.6}}} = {x_next:.8}");
        let nr_subs = vec![
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Nilai fungsi", fx_eq.clone(), fx_eq),
            LinearStep::new(LinearStepKind::CombineLikeTerms, "Nilai turunan", dfx_eq.clone(), dfx_eq),
            LinearStep::new(LinearStepKind::DivideByCoefficient, "Substitusi rumus Newton", upd_eq.clone(), upd_eq),
        ];
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Iterasi {iter} ($|\\Delta {var}| = {delta:.2e}$)"),
                format!("{var}_{{{iter}}}"),
                format!("{x_next:.8}"),
            )
            .with_sub_steps(nr_subs),
        );
        if x_next.is_finite() {
            iterations.push(NewtonIterPoint {
                iter,
                step_idx,
                x,
                fx,
                x_next,
            });
        }
        x = x_next;
        if delta < 1e-9 {
            break;
        }
    }

    // Self-verification: confirm `x` stayed bounded and absolute residual `|f(x)|` actually
    // converged near 0 (never scale by `|x|`, otherwise diverging `x -> -1e8` on `exp(x) = -1` passes!).
    let final_residual = f_ast.eval_f64(&var, x, &f64_env).abs();
    if !x.is_finite() || x.abs() > 1e12 || !final_residual.is_finite() || final_residual > 1e-6 {
        return Err(MathError::InvalidStepInput(format!(
            "Iterasi Newton-Raphson belum konvergen ke akar real (|f({var})| = {final_residual:.2e})"
        )));
    }

    let summary_latex = format!(r"{var} \approx {x:.8}");
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Akar konvergen dengan metode Newton-Raphson".into(),
        left_latex: summary_latex.clone(),
        right_latex: summary_latex.clone(),
        sub_steps: Vec::new(),
    });

    if !iterations.is_empty()
        && let Some(visual) = build_newton_bounce_visual(
            &f_ast,
            &var,
            &f_tex,
            &df_tex,
            &f64_env,
            x0,
            x,
            &summary_latex,
            iterations,
            conclude_step,
        )
    {
        return Ok(MethodStepsOutput::IntegralVisual {
            method_title: "Iterasi Newton-Raphson".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Iterasi Newton-Raphson".into(),
        summary_latex,
        steps,
    })
}

#[allow(clippy::too_many_arguments)]
fn build_newton_bounce_visual(
    f_ast: &Expr,
    var: &str,
    f_tex: &str,
    df_tex: &str,
    f64_env: &BTreeMap<String, f64>,
    x0: f64,
    root_x: f64,
    summary_latex: &str,
    iterations: Vec<NewtonIterPoint>,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    let mut x_lo = x0.min(root_x);
    let mut x_hi = x0.max(root_x);
    let mut y_lo = 0.0_f64;
    let mut y_hi = 0.0_f64;
    for it in &iterations {
        x_lo = x_lo.min(it.x).min(it.x_next);
        x_hi = x_hi.max(it.x).max(it.x_next);
        y_lo = y_lo.min(it.fx);
        y_hi = y_hi.max(it.fx);
    }
    let x_span = (x_hi - x_lo).max(0.4);
    let x_pad = x_span * 0.32;
    let x_min = x_lo - x_pad;
    let x_max = x_hi + x_pad;

    let sample_n = 80usize;
    let mut curve_points = Vec::with_capacity(sample_n + 1);
    for i in 0..=sample_n {
        let sx = x_min + (x_max - x_min) * (i as f64) / (sample_n as f64);
        let sy = f_ast.eval_f64(var, sx, f64_env);
        if sy.is_finite() {
            y_lo = y_lo.min(sy);
            y_hi = y_hi.max(sy);
            curve_points.push([sx, sy]);
        }
    }
    if curve_points.len() < 4 {
        return None;
    }

    let y_pad = ((y_hi - y_lo) * 0.18).max(0.25);
    let y_min = (y_lo - y_pad).min(-y_pad * 0.5);
    let y_max = (y_hi + y_pad).max(y_pad * 0.5);

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::NewtonBounce {
        var: var.to_string(),
        f_latex: f_tex.to_string(),
        df_latex: df_tex.to_string(),
        x0,
        root_x,
        summary_latex: summary_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        iterations,
        conclude_step,
    })
}

/// 1-Sample Student's t-Test result (`statrs`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct TTestResult {
    pub count: usize,
    pub mean: f64,
    pub sample_std_dev: f64,
    pub mu0: f64,
    pub t_stat: f64,
    pub df: f64,
    pub p_value_two_tailed: f64,
    pub ci95_low: f64,
    pub ci95_high: f64,
    pub significant_005: bool,
}

/// Runs a 1-sample Student's t-test against hypothesized mean `mu0` using `statrs::distribution::StudentsT`.
pub fn one_sample_t_test(values: &[f64], mu0: f64) -> Result<TTestResult, MathError> {
    if values.len() < 2 {
        return Err(MathError::InvalidStepInput(format!(
            "Uji-t memerlukan minimal 2 data sampel (tersedia {})",
            values.len()
        )));
    }
    if !mu0.is_finite() || values.iter().any(|v| !v.is_finite()) {
        return Err(MathError::InvalidNumber(
            "Semua data dan hipotesis μ₀ harus berupa angka hingga".into(),
        ));
    }
    let w = welford_stats(values)?;
    let s = w.sample_std_dev.unwrap_or(0.0);
    let n = values.len() as f64;
    let df = n - 1.0;
    let se = s / n.sqrt();
    if se <= 1e-15 {
        return Err(MathError::InvalidStepInput(
            "Standar deviasi sampel 0 (semua data identik)".into(),
        ));
    }
    let t_stat = (w.mean - mu0) / se;
    let dist = StudentsT::new(0.0, 1.0, df)
        .map_err(|e| MathError::InvalidStepInput(format!("Distribusi t gagal: {e}")))?;
    let p_value_two_tailed = 2.0 * (1.0 - dist.cdf(t_stat.abs()));
    let t_crit = dist.inverse_cdf(0.975);
    let margin = t_crit * se;

    Ok(TTestResult {
        count: values.len(),
        mean: w.mean,
        sample_std_dev: s,
        mu0,
        t_stat,
        df,
        p_value_two_tailed,
        ci95_low: w.mean - margin,
        ci95_high: w.mean + margin,
        significant_005: p_value_two_tailed < 0.05,
    })
}

fn fmt_num(v: f64) -> String {
    if (v - v.round()).abs() < 1e-9 {
        format!("{}", v.round() as i64)
    } else {
        let s = format!("{v:.4}");
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn rk4_newton_raphson_and_t_test_achieve_high_accuracy() {
        let empty = BTreeMap::new();
        // ODE: y' = -y, y(0) = 1 => y(1) = e^(-1) = 0.36787944117...
        let ode = solve_ode_rk4("y' = -y", &empty).unwrap();
        assert!((ode.y_end - (-1.0_f64).exp()).abs() < 1e-7);
        assert!(generate_ode_rk4_steps("y' = -y", &empty).is_ok());

        // Newton-Raphson: cos(x) = x => Dottie number 0.7390851332...
        let nr = generate_newton_raphson_steps("cos(x) = x", &empty).unwrap();
        let MethodStepsOutput::IntegralVisual {
            summary_latex,
            visual:
                IntegralVisualTrace::NewtonBounce {
                    root_x,
                    iterations,
                    ..
                },
            ..
        } = nr
        else {
            panic!("expected IntegralVisual::NewtonBounce");
        };
        assert!(summary_latex.contains("0.73908513"));
        assert!((root_x - 0.7390851332).abs() < 1e-6);
        assert!(iterations.len() >= 2);

        // 1-Sample t-test: sample [10, 12, 11, 13, 14] (mean=12, s=sqrt(2.5)=1.5811) vs mu0=10
        let tt = one_sample_t_test(&[10.0, 12.0, 11.0, 13.0, 14.0], 10.0).unwrap();
        assert!((tt.mean - 12.0).abs() < 1e-12);
        assert!((tt.t_stat - 2.8284271247).abs() < 1e-6);
        assert!((tt.p_value_two_tailed - 0.047420655).abs() < 1e-5);
        assert!(tt.significant_005);
    }

    #[test]
    fn wave4_rk4_and_newton_raphson_attach_compact_iteration_sub_steps() {
        let empty = BTreeMap::new();

        // 1. RK4: each iteration step exposes exactly 5 compact sub_steps (k1..k4 + weighted average)
        let ode_out = generate_ode_rk4_steps("y' = -y", &empty).unwrap();
        let ode_steps = match ode_out {
            MethodStepsOutput::IntegralVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected ODE output: {other:?}"),
        };
        let iter_steps: Vec<&LinearStep> = ode_steps
            .iter()
            .filter(|s| s.kind == LinearStepKind::CombineLikeTerms)
            .collect();
        assert!(!iter_steps.is_empty());
        for st in &ode_steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 5, "RK4 sub_steps must be <= 5: {}", st.sub_steps.len());
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        for st in iter_steps {
            assert_eq!(st.sub_steps.len(), 5);
            assert!(st.sub_steps[0].left_latex.starts_with("k_1 ="));
            assert!(st.sub_steps[1].left_latex.starts_with("k_2 ="));
            assert!(st.sub_steps[2].left_latex.starts_with("k_3 ="));
            assert!(st.sub_steps[3].left_latex.starts_with("k_4 ="));
            assert!(st.sub_steps[4].left_latex.contains(r"\frac{"));
        }

        // 2. Newton-Raphson: each iteration step exposes 3 compact sub_steps (<= 4)
        let nr_out = generate_newton_raphson_steps("cos(x) = x", &empty).unwrap();
        let nr_steps = match nr_out {
            MethodStepsOutput::IntegralVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected Newton-Raphson output: {other:?}"),
        };
        for st in &nr_steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 4, "Newton sub_steps must be <= 4: {}", st.sub_steps.len());
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        let nr_iters: Vec<&LinearStep> = nr_steps
            .iter()
            .filter(|s| s.description.starts_with("Iterasi "))
            .collect();
        assert!(nr_iters.len() >= 2);
        for st in nr_iters {
            assert_eq!(st.sub_steps.len(), 3);
            assert!(st.sub_steps[0].left_latex.starts_with("f("));
            assert!(st.sub_steps[1].left_latex.starts_with("f'("));
            assert!(st.sub_steps[2].left_latex.contains(r"\frac{"));
        }
    }
}
