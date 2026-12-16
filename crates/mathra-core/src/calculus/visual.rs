use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::{Expr, parse_expr};
use crate::plotter::heckbert_nice_num;

use super::diff::format_clean_f64;
use super::limit::{LimitSide, LimitTarget, parse_limit_target};
use super::{
    DerivativeSample, IntegralVisualTrace, RiemannBar, RiemannLevel, StationaryMarker,
};

#[allow(clippy::too_many_arguments)]
pub(super) fn build_derivative_tangent_visual(
    ast: &Expr,
    d1: &Expr,
    d2: Option<&Expr>,
    var: &str,
    order: u8,
    rule_label: &str,
    result_latex: &str,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    // Only plot univariate functions (no unresolved extra parameters besides pi/e/var).
    let extra_vars = ast
        .referenced_vars()
        .into_iter()
        .any(|v| v != var && v != "pi" && v != "e");
    if extra_vars {
        return None;
    }
    let f64_env = BTreeMap::new();

    // Auto-select domain: prefer [-3, 3], switch to [0.25, 6.25] for positive-only domains (ln, sqrt).
    let sample_domain = |lo: f64, hi: f64| -> Vec<DerivativeSample> {
        let n = 60usize;
        let mut out = Vec::with_capacity(n + 1);
        for i in 0..=n {
            let x = lo + (hi - lo) * (i as f64) / (n as f64);
            let y = ast.eval_f64(var, x, &f64_env);
            let slope = d1.eval_f64(var, x, &f64_env);
            let second = d2.map_or(0.0, |e| e.eval_f64(var, x, &f64_env));
            if y.is_finite()
                && slope.is_finite()
                && y.abs() < 1e4
                && slope.abs() < 1e4
            {
                out.push(DerivativeSample {
                    x,
                    y,
                    slope,
                    second: if second.is_finite() { second } else { 0.0 },
                });
            }
        }
        out
    };

    let (x_min, x_max, samples) = {
        let sym = sample_domain(-3.0, 3.0);
        let has_neg = sym.iter().any(|s| s.x < -0.05);
        if sym.len() >= 40 && has_neg {
            (-3.0, 3.0, sym)
        } else {
            let pos = sample_domain(0.25, 6.25);
            if pos.len() >= 16 {
                (0.25, 6.25, pos)
            } else if sym.len() >= 10 {
                (-3.0, 3.0, sym)
            } else {
                return None;
            }
        }
    };

    // Determine comfortable Y bounds around f(x) (using inner percentiles to ignore asymptotes).
    let mut ys: Vec<f64> = samples.iter().map(|s| s.y).collect();
    ys.sort_by(f64::total_cmp);
    let q_lo = ys[ys.len() / 12];
    let q_hi = ys[(ys.len() * 11 / 12).min(ys.len() - 1)];
    let y_core_lo = q_lo.min(0.0);
    let y_core_hi = q_hi.max(0.0);
    let y_span = (y_core_hi - y_core_lo).max(2.0);
    let y_pad = y_span * 0.22;
    let y_min = y_core_lo - y_pad;
    let y_max = y_core_hi + y_pad;
    let y_clip_lo = y_min - y_span * 0.8;
    let y_clip_hi = y_max + y_span * 0.8;

    let curve_points: Vec<[f64; 2]> = samples
        .iter()
        .filter(|s| s.y >= y_clip_lo && s.y <= y_clip_hi)
        .map(|s| [s.x, s.y])
        .collect();
    if curve_points.len() < 4 {
        return None;
    }

    let overlay_expr = if order >= 2 { d2.unwrap_or(d1) } else { d1 };
    let deriv_curve_points: Vec<[f64; 2]> = samples
        .iter()
        .filter_map(|s| {
            let v = overlay_expr.eval_f64(var, s.x, &f64_env);
            if v.is_finite() && v >= y_clip_lo && v <= y_clip_hi {
                Some([s.x, v])
            } else {
                None
            }
        })
        .collect();

    // Filter slider samples to those visibly inside [y_min, y_max] so the tangent dot never hides offscreen.
    let visible_samples: Vec<DerivativeSample> = samples
        .into_iter()
        .filter(|s| s.y >= y_min && s.y <= y_max)
        .collect();
    if visible_samples.len() < 3 {
        return None;
    }

    let default_sample_idx = (visible_samples.len() * 2 / 3).min(visible_samples.len() - 1);
    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::DerivativeTangent {
        var: var.to_string(),
        order,
        rule_label: rule_label.to_string(),
        f_latex: ast.to_latex(),
        d1_latex: d1.to_latex(),
        d2_latex: d2.map(Expr::to_latex),
        result_latex: result_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        deriv_curve_points,
        samples: visible_samples,
        default_sample_idx,
        conclude_step,
    })
}

#[allow(clippy::too_many_arguments)]
pub(super) fn build_stationary_curve_visual(
    ast: &Expr,
    var: &str,
    d1_latex: &str,
    d2_latex: &str,
    env: &BTreeMap<String, ExactValue>,
    markers: Vec<StationaryMarker>,
    summary_latex: &str,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    let mut f64_env: BTreeMap<String, f64> =
        env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    f64_env.remove(var);

    let mut x_lo = f64::INFINITY;
    let mut x_hi = f64::NEG_INFINITY;
    let mut y_lo = 0.0_f64;
    let mut y_hi = 0.0_f64;
    for m in &markers {
        x_lo = x_lo.min(m.x);
        x_hi = x_hi.max(m.x);
        y_lo = y_lo.min(m.y);
        y_hi = y_hi.max(m.y);
    }
    let x_span = (x_hi - x_lo).max(2.0);
    let x_pad = x_span * 0.65;
    let x_min = x_lo - x_pad;
    let x_max = x_hi + x_pad;

    let sample_n = 96usize;
    let mut raw_pts = Vec::with_capacity(sample_n + 1);
    for i in 0..=sample_n {
        let x = x_min + (x_max - x_min) * (i as f64) / (sample_n as f64);
        let y = ast.eval_f64(var, x, &f64_env);
        if y.is_finite() {
            raw_pts.push([x, y]);
        }
    }
    if raw_pts.len() < 4 {
        return None;
    }

    // Keep y-window focused around stationary points + inner curve so outer cubic tails don't squash crests.
    let inner_lo = x_lo - x_span * 0.35;
    let inner_hi = x_hi + x_span * 0.35;
    for &[x, y] in &raw_pts {
        if x >= inner_lo && x <= inner_hi {
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
        }
    }
    let y_span = (y_hi - y_lo).max(1.0);
    let y_pad = y_span * 0.24;
    let y_min = y_lo - y_pad;
    let y_max = y_hi + y_pad;
    let y_clip_lo = y_min - y_span * 0.6;
    let y_clip_hi = y_max + y_span * 0.6;

    let curve_points: Vec<[f64; 2]> = raw_pts
        .into_iter()
        .filter(|&[_, y]| y >= y_clip_lo && y <= y_clip_hi)
        .collect();
    if curve_points.len() < 2 {
        return None;
    }

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::StationaryCurve {
        var: var.to_string(),
        expr_latex: ast.to_latex(),
        d1_latex: d1_latex.to_string(),
        d2_latex: d2_latex.to_string(),
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        markers,
        summary_latex: summary_latex.to_string(),
        conclude_step,
    })
}

pub(crate) fn build_nice_axis_ticks(lo: f64, hi: f64, max_ticks: usize) -> Vec<f64> {
    let span = hi - lo;
    if !span.is_finite() || span <= 0.0 || max_ticks < 2 {
        return Vec::new();
    }
    let step = heckbert_nice_num(span / (max_ticks as f64 - 1.0), true);
    if !step.is_finite() || step <= 0.0 {
        return Vec::new();
    }
    let start = (lo / step).ceil() * step;
    let mut ticks = Vec::new();
    let mut t = start;
    for _ in 0..32 {
        if t > hi + step * 1e-6 {
            break;
        }
        let snapped = if t.abs() < step * 1e-6 { 0.0 } else { t };
        if snapped >= lo - step * 1e-6 && snapped <= hi + step * 1e-6 {
            ticks.push(snapped);
        }
        t += step;
    }
    ticks
}

#[allow(clippy::too_many_arguments)]
pub(super) fn build_definite_riemann_visual(
    ast: &Expr,
    var: &str,
    lower_latex: &str,
    upper_latex: &str,
    integrand_latex: &str,
    lower_val: f64,
    upper_val: f64,
    f64_env: &BTreeMap<String, f64>,
    is_exact: bool,
    antideriv_latex: Option<String>,
    fa_latex: Option<String>,
    fb_latex: Option<String>,
    result_latex: &str,
    result_f64: f64,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    if !lower_val.is_finite() || !upper_val.is_finite() || !result_f64.is_finite() {
        return None;
    }
    let span = (upper_val - lower_val).abs();
    if span < 1e-12 {
        return None;
    }
    let lo = lower_val.min(upper_val);
    let hi = lower_val.max(upper_val);
    let reversed = lower_val > upper_val;
    let sign_mul = if reversed { -1.0 } else { 1.0 };

    // 1. Midpoint Riemann Sum levels (n = 4, 8, 16)
    let mut riemann_levels = Vec::with_capacity(3);
    let mut y_lo = 0.0_f64;
    let mut y_hi = 0.0_f64;
    let mut has_positive = false;
    let mut has_negative = false;

    for n in [4usize, 8, 16] {
        let dx = (hi - lo) / (n as f64);
        let mut bars = Vec::with_capacity(n);
        let mut sum = 0.0_f64;
        for i in 0..n {
            let x0 = lo + (i as f64) * dx;
            let x1 = x0 + dx;
            let xm = 0.5 * (x0 + x1);
            let y = ast.eval_f64(var, xm, f64_env);
            if !y.is_finite() {
                return None;
            }
            if y > 1e-9 {
                has_positive = true;
            } else if y < -1e-9 {
                has_negative = true;
            }
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
            sum += y * dx * sign_mul;
            bars.push(RiemannBar { x0, x1, y });
        }
        riemann_levels.push(RiemannLevel {
            n,
            dx,
            sum,
            sum_label: format_clean_f64(sum),
            bars,
        });
    }

    // 2. Fine shaded curve samples strictly inside [lo, hi]
    let shade_n = 64usize;
    let mut shaded_points = Vec::with_capacity(shade_n + 1);
    for i in 0..=shade_n {
        let mut t = (i as f64) / (shade_n as f64);
        let mut x = lo + span * t;
        let mut y = ast.eval_f64(var, x, f64_env);
        if !y.is_finite() && (i == 0 || i == shade_n) {
            t = if i == 0 { 1e-4 } else { 1.0 - 1e-4 };
            x = lo + span * t;
            y = ast.eval_f64(var, x, f64_env);
        }
        if y.is_finite() {
            if y > 1e-9 {
                has_positive = true;
            } else if y < -1e-9 {
                has_negative = true;
            }
            y_lo = y_lo.min(y);
            y_hi = y_hi.max(y);
            shaded_points.push([x, y]);
        }
    }
    if shaded_points.len() < 2 {
        return None;
    }

    // 3. Padded window [x_min, x_max] and full curve polyline (96 pts)
    let x_pad = span * 0.16;
    let x_min = lo - x_pad;
    let x_max = hi + x_pad;
    let core_y_span = (y_hi - y_lo).max(0.5);
    let y_clamp_max = y_hi + core_y_span * 1.5;
    let y_clamp_min = y_lo - core_y_span * 1.5;

    let curve_n = 96usize;
    let mut curve_points = Vec::with_capacity(curve_n + 1);
    for i in 0..=curve_n {
        let x = x_min + (x_max - x_min) * (i as f64) / (curve_n as f64);
        let y = ast.eval_f64(var, x, f64_env);
        if y.is_finite() && y >= y_clamp_min && y <= y_clamp_max {
            curve_points.push([x, y]);
        }
    }

    let y_pad = ((y_hi - y_lo) * 0.16).max(0.35);
    let y_min = (y_lo - y_pad).min(-y_pad * 0.45);
    let y_max = (y_hi + y_pad).max(y_pad * 0.45);

    let x_ticks = build_nice_axis_ticks(x_min, x_max, 6);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    Some(IntegralVisualTrace::DefiniteRiemann {
        var: var.to_string(),
        lower_latex: lower_latex.to_string(),
        upper_latex: upper_latex.to_string(),
        integrand_latex: integrand_latex.to_string(),
        lower_val,
        upper_val,
        reversed,
        is_exact,
        antideriv_latex,
        fa_latex,
        fb_latex,
        result_latex: result_latex.to_string(),
        result_f64,
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        curve_points,
        shaded_points,
        riemann_levels,
        has_positive,
        has_negative,
        conclude_step,
    })
}

pub(super) fn build_limit_approach_visual(
    body: &str,
    var: &str,
    target_str: &str,
    env: &BTreeMap<String, ExactValue>,
    result_latex: &str,
    result_f64: f64,
    conclude_step: usize,
) -> Option<IntegralVisualTrace> {
    if !result_f64.is_finite() {
        return None;
    }
    let ast = parse_expr(body).ok()?;
    let mut f64_env: BTreeMap<String, f64> =
        env.iter().map(|(k, v)| (k.clone(), v.to_f64())).collect();
    f64_env.remove(var);

    let parsed_target = parse_limit_target(target_str).ok()?;
    let body_latex = ast.to_latex();

    if let LimitTarget::Infinity(inf_dir) = parsed_target {
        let (x_min, x_max) = if inf_dir > 0 { (0.5, 24.0) } else { (-24.0, -0.5) };
        let target_latex = if inf_dir > 0 {
            r"\infty".to_string()
        } else {
            r"-\infty".to_string()
        };
        let n = 80usize;
        let mut pts = Vec::with_capacity(n + 1);
        let mut y_lo = result_f64.min(0.0);
        let mut y_hi = result_f64.max(0.0);
        for i in 0..=n {
            let x = x_min + (x_max - x_min) * (i as f64) / (n as f64);
            let y = ast.eval_f64(var, x, &f64_env);
            if y.is_finite() && (y - result_f64).abs() < 40.0 * (1.0 + result_f64.abs()) {
                y_lo = y_lo.min(y);
                y_hi = y_hi.max(y);
                pts.push([x, y]);
            }
        }
        if pts.len() < 4 {
            return None;
        }
        let y_span = (y_hi - y_lo).max(1.0);
        let y_pad = y_span * 0.22;
        let y_min = y_lo - y_pad;
        let y_max = y_hi + y_pad;
        let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
        let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);
        let probe_x = if inf_dir > 0 { 24.0 } else { -24.0 };
        let probe_y = ast.eval_f64(var, probe_x, &f64_env);
        let probe_lbl = if probe_y.is_finite() {
            Some(format!("f({probe_x:.0}) ≈ {}", format_clean_f64(probe_y)))
        } else {
            None
        };
        let (left_probe_label, right_probe_label) = if inf_dir < 0 {
            (probe_lbl, None)
        } else {
            (None, probe_lbl)
        };
        return Some(IntegralVisualTrace::LimitApproach {
            var: var.to_string(),
            target_latex,
            body_latex,
            result_latex: result_latex.to_string(),
            result_f64,
            infinity_dir: inf_dir,
            target_f64: None,
            is_hole: false,
            left_probe_label,
            right_probe_label,
            x_min,
            x_max,
            y_min,
            y_max,
            x_ticks,
            y_ticks,
            left_curve: pts,
            right_curve: Vec::new(),
            conclude_step,
        });
    }

    // Finite target x -> c (two-sided, right c^+, or left c^-)
    let LimitTarget::Finite {
        expr_str: base_target,
        side,
    } = parsed_target
    else {
        return None;
    };
    let t_ast = parse_expr(&base_target).ok()?;
    let c = t_ast.eval(env).ok()?.to_f64();
    if !c.is_finite() {
        return None;
    }
    let direct_y = ast.eval_f64(var, c, &f64_env);
    let is_hole = !direct_y.is_finite() || (direct_y - result_f64).abs() > 1e-3;
    let x_min = c - 2.4;
    let x_max = c + 2.4;

    let half_n = 36usize;
    let eps = 0.018;
    let mut left_curve = Vec::with_capacity(half_n + 1);
    let mut right_curve = Vec::with_capacity(half_n + 1);
    let mut y_lo = result_f64.min(0.0);
    let mut y_hi = result_f64.max(0.0);
    let y_guard = 25.0 * (1.0 + result_f64.abs());

    for i in 0..=half_n {
        if side != LimitSide::Right {
            let xl = x_min + ((c - eps) - x_min) * (i as f64) / (half_n as f64);
            let yl = ast.eval_f64(var, xl, &f64_env);
            if yl.is_finite() && (yl - result_f64).abs() < y_guard {
                y_lo = y_lo.min(yl);
                y_hi = y_hi.max(yl);
                left_curve.push([xl, yl]);
            }
        }
        if side != LimitSide::Left {
            let xr = (c + eps) + (x_max - (c + eps)) * (i as f64) / (half_n as f64);
            let yr = ast.eval_f64(var, xr, &f64_env);
            if yr.is_finite() && (yr - result_f64).abs() < y_guard {
                y_lo = y_lo.min(yr);
                y_hi = y_hi.max(yr);
                right_curve.push([xr, yr]);
            }
        }
    }
    if left_curve.len() < 2 && right_curve.len() < 2 {
        return None;
    }

    let y_span = (y_hi - y_lo).max(1.0);
    let y_pad = y_span * 0.24;
    let y_min = y_lo - y_pad;
    let y_max = y_hi + y_pad;
    let x_ticks = build_nice_axis_ticks(x_min, x_max, 5);
    let y_ticks = build_nice_axis_ticks(y_min, y_max, 5);

    let ly_probe = ast.eval_f64(var, c - 0.01, &f64_env);
    let ry_probe = ast.eval_f64(var, c + 0.01, &f64_env);
    let left_probe_label = (side != LimitSide::Right && ly_probe.is_finite())
        .then(|| format!("kiri ({var}→{}⁻) ≈ {:.4}", format_clean_f64(c), ly_probe));
    let right_probe_label = (side != LimitSide::Left && ry_probe.is_finite())
        .then(|| format!("kanan ({var}→{}⁺) ≈ {:.4}", format_clean_f64(c), ry_probe));
    let target_latex = match side {
        LimitSide::TwoSided => t_ast.to_latex(),
        LimitSide::Right => format!("{}^{{+}}", t_ast.to_latex()),
        LimitSide::Left => format!("{}^{{-}}", t_ast.to_latex()),
    };

    Some(IntegralVisualTrace::LimitApproach {
        var: var.to_string(),
        target_latex,
        body_latex,
        result_latex: result_latex.to_string(),
        result_f64,
        infinity_dir: 0,
        target_f64: Some(c),
        is_hole,
        left_probe_label,
        right_probe_label,
        x_min,
        x_max,
        y_min,
        y_max,
        x_ticks,
        y_ticks,
        left_curve,
        right_curve,
        conclude_step,
    })
}
