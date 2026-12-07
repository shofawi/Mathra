use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::expr::Expr;

/// Visible Cartesian viewport and pixel dimensions for adaptive sampling.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Viewport {
    pub x_min: f64,
    pub x_max: f64,
    pub y_min: f64,
    pub y_max: f64,
    pub width_px: f64,
    pub height_px: f64,
}

impl Viewport {
    #[must_use]
    pub fn new(
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        width_px: f64,
        height_px: f64,
    ) -> Self {
        Self {
            x_min,
            x_max,
            y_min,
            y_max,
            width_px: width_px.max(1.0),
            height_px: height_px.max(1.0),
        }
    }

    #[must_use]
    pub fn x_span(&self) -> f64 {
        (self.x_max - self.x_min).abs().max(f64::EPSILON)
    }

    #[must_use]
    pub fn y_span(&self) -> f64 {
        (self.y_max - self.y_min).abs().max(f64::EPSILON)
    }
}

/// Grid tick layout produced by Heckbert's 1–2–5 nice-number algorithm.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GridTicks {
    /// Major step size strictly of the form `{1, 2, 5} * 10^k`.
    pub major_step: f64,
    /// Minor subdivision step size.
    pub minor_step: f64,
    /// Major tick values inside `[min, max]`.
    pub major_ticks: Vec<f64>,
}

/// Heckbert's nice-number rounding to `{1, 2, 5} * 10^k`.
#[must_use]
pub fn heckbert_nice_num(range: f64, round: bool) -> f64 {
    let range = range.abs();
    if !range.is_finite() || range == 0.0 {
        return 1.0;
    }
    let exp = range.log10().floor();
    let pow10 = 10.0_f64.powf(exp);
    let frac = range / pow10;

    let nice_frac = if round {
        if frac < 1.5 {
            1.0
        } else if frac < 3.0 {
            2.0
        } else if frac < 7.0 {
            5.0
        } else {
            10.0
        }
    } else if frac <= 1.0 {
        1.0
    } else if frac <= 2.0 {
        2.0
    } else if frac <= 5.0 {
        5.0
    } else {
        10.0
    };

    nice_frac * pow10
}

/// Computes clean 1–2–5 grid ticks across `[min, max]` targeting `target_ticks` major lines.
#[must_use]
pub fn compute_grid_ticks(min: f64, max: f64, target_ticks: usize) -> GridTicks {
    if !min.is_finite() || !max.is_finite() {
        return GridTicks {
            major_step: 1.0,
            minor_step: 0.2,
            major_ticks: Vec::new(),
        };
    }
    let (lo, hi) = if min <= max { (min, max) } else { (max, min) };
    let span = hi - lo;
    if !span.is_finite() || span <= 0.0 {
        return GridTicks {
            major_step: 1.0,
            minor_step: 0.2,
            major_ticks: vec![lo],
        };
    }

    let target = target_ticks.max(2) as f64;
    let nice_range = heckbert_nice_num(span, false);
    let raw_step = if nice_range.is_finite() {
        heckbert_nice_num(nice_range / (target - 1.0), true)
    } else {
        heckbert_nice_num(span / (target - 1.0), true)
    };
    let major_step = if raw_step.is_finite() && raw_step > 0.0 {
        raw_step
    } else {
        (span / (target - 1.0)).max(f64::MIN_POSITIVE)
    };

    // Choose crisp minor step matching 1–2–5 mantissa.
    let exp = major_step.log10().floor();
    let pow10 = 10.0_f64.powf(exp);
    let mantissa = if pow10.is_finite() && pow10 > 0.0 {
        (major_step / pow10).round()
    } else {
        1.0
    };
    let minor_step = if (mantissa - 2.0).abs() < 0.1 {
        major_step / 4.0
    } else {
        major_step / 5.0
    };

    let start_f = (lo / major_step).ceil();
    let end_f = (hi / major_step).floor();
    if !start_f.is_finite() || !end_f.is_finite() || end_f < start_f {
        return GridTicks {
            major_step,
            minor_step,
            major_ticks: Vec::new(),
        };
    }

    let max_ticks = 2_000_usize;
    let raw_count = (end_f - start_f) + 1.0;
    let count = if raw_count.is_finite() {
        (raw_count.clamp(0.0, max_ticks as f64)) as usize
    } else {
        max_ticks
    };

    let mut major_ticks = Vec::with_capacity(count);
    for idx in 0..count {
        let mut val = (start_f + idx as f64) * major_step;
        if !val.is_finite() {
            break;
        }
        if val.abs() < 1e-12 * major_step {
            val = 0.0;
        }
        major_ticks.push(val);
    }

    GridTicks {
        major_step,
        minor_step,
        major_ticks,
    }
}

/// Configuration for adaptive curve sampling.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct SamplingConfig {
    /// Maximum screen-space deviation in pixels before subdividing an interval.
    pub tolerance_px: f64,
    /// Maximum recursive subdivision depth per coarse interval.
    pub max_depth: u8,
    /// Number of initial uniform intervals across the viewport width.
    pub initial_intervals: usize,
    /// Upper cap on emitted `(x, y)` pairs per curve so pathological oscillations
    /// like `sin(1/x)` never exceed mobile memory or 60fps frame budgets.
    pub max_points: usize,
}

impl Default for SamplingConfig {
    fn default() -> Self {
        Self {
            tolerance_px: 0.75,
            max_depth: 8,
            initial_intervals: 128,
            max_points: 16_384,
        }
    }
}

/// Samples a single function `y = f(x)` adaptively, returning a flat interleaved buffer
/// `[x0, y0, x1, y1, ...]` with `[f64::NAN, f64::NAN]` separating discontinuous segments
/// (e.g. vertical asymptotes in `1/x` or `tan(x)`).
#[must_use]
pub fn sample_curve_f64(
    expr: &Expr,
    x_var: &str,
    env: &BTreeMap<String, f64>,
    viewport: &Viewport,
    config: &SamplingConfig,
) -> Vec<f64> {
    let intervals = config.initial_intervals.max(16);
    let mut out = Vec::with_capacity(intervals * 4);
    let dx = (viewport.x_max - viewport.x_min) / (intervals as f64);

    let mut prev_x = viewport.x_min;
    let mut prev_y = expr.eval_f64(x_var, prev_x, env);
    let mut segment_open = false;

    if is_plottable_y(prev_y, viewport) {
        out.push(prev_x);
        out.push(prev_y);
        segment_open = true;
    }

    for i in 1..=intervals {
        let next_x = if i == intervals {
            viewport.x_max
        } else {
            viewport.x_min + (i as f64) * dx
        };
        let next_y = expr.eval_f64(x_var, next_x, env);

        subdivide_interval(
            expr,
            x_var,
            env,
            viewport,
            config,
            prev_x,
            prev_y,
            next_x,
            next_y,
            0,
            &mut segment_open,
            &mut out,
        );

        prev_x = next_x;
        prev_y = next_y;
    }

    // Trim trailing NaN separator if present.
    while out.len() >= 2 && out[out.len() - 1].is_nan() && out[out.len() - 2].is_nan() {
        out.truncate(out.len() - 2);
    }

    out
}

/// Batched flat `f32` curve buffer plus per-curve slice ranges for single-call binary IPC.
#[derive(Debug, Clone, PartialEq)]
pub struct BatchedCurvesF32 {
    /// Flat `[x0, y0, x1, y1, ...]` with `[NaN, NaN]` separating discontinuities and curves.
    pub buffer: Vec<f32>,
    /// `(start_float_index, end_float_index)` inside `buffer` for each input expression.
    pub curve_ranges: Vec<(usize, usize)>,
}

/// Samples multiple visible curves into one batched `f32` buffer separated by `[NaN, NaN]`,
/// designed for zero-JSON binary IPC (`tauri::ipc::Response`) at 60fps.
#[must_use]
pub fn sample_curves_batch_f32(
    exprs: &[&Expr],
    x_var: &str,
    env: &BTreeMap<String, f64>,
    viewport: &Viewport,
    config: &SamplingConfig,
) -> BatchedCurvesF32 {
    let mut buffer = Vec::new();
    let mut curve_ranges = Vec::with_capacity(exprs.len());

    for (idx, expr) in exprs.iter().enumerate() {
        if idx > 0 && !buffer.is_empty() {
            buffer.push(f32::NAN);
            buffer.push(f32::NAN);
        }
        let start = buffer.len();
        let pts = sample_curve_f64(expr, x_var, env, viewport, config);
        buffer.extend(pts.into_iter().map(|v| v as f32));
        let end = buffer.len();
        curve_ranges.push((start, end));
    }

    BatchedCurvesF32 {
        buffer,
        curve_ranges,
    }
}

fn is_plottable_y(y: f64, viewport: &Viewport) -> bool {
    if !y.is_finite() {
        return false;
    }
    let margin = viewport.y_span() * 20.0;
    y >= viewport.y_min - margin && y <= viewport.y_max + margin
}

fn is_near_visible(y: f64, viewport: &Viewport) -> bool {
    if !y.is_finite() {
        return false;
    }
    let margin = viewport.y_span() * 1.5;
    y >= viewport.y_min - margin && y <= viewport.y_max + margin
}

fn push_break(segment_open: &mut bool, out: &mut Vec<f64>) {
    if *segment_open {
        out.push(f64::NAN);
        out.push(f64::NAN);
        *segment_open = false;
    }
}

#[allow(clippy::too_many_arguments)]
fn subdivide_interval(
    expr: &Expr,
    x_var: &str,
    env: &BTreeMap<String, f64>,
    viewport: &Viewport,
    config: &SamplingConfig,
    x0: f64,
    y0: f64,
    x1: f64,
    y1: f64,
    depth: u8,
    segment_open: &mut bool,
    out: &mut Vec<f64>,
) {
    let ok0 = is_plottable_y(y0, viewport);
    let ok1 = is_plottable_y(y1, viewport);

    let xm = 0.5 * (x0 + x1);
    let ym = expr.eval_f64(x_var, xm, env);
    let okm = is_plottable_y(ym, viewport);

    // If neither endpoint nor midpoint is finite/plottable, break segment unless we can zoom into a boundary.
    if !ok0 && !ok1 && !okm {
        push_break(segment_open, out);
        return;
    }

    // Domain boundary transition (one valid, one invalid): refine to get crisp approach.
    if !ok0 || !ok1 || !okm {
        if depth < config.max_depth {
            subdivide_interval(
                expr,
                x_var,
                env,
                viewport,
                config,
                x0,
                y0,
                xm,
                ym,
                depth + 1,
                segment_open,
                out,
            );
            subdivide_interval(
                expr,
                x_var,
                env,
                viewport,
                config,
                xm,
                ym,
                x1,
                y1,
                depth + 1,
                segment_open,
                out,
            );
        } else {
            push_break(segment_open, out);
            if ok1 {
                out.push(x1);
                out.push(y1);
                *segment_open = true;
            }
        }
        return;
    }

    // Both endpoints and midpoint are plottable. Check for vertical asymptote / jump discontinuity.
    let max_floats = config.max_points.saturating_mul(2);
    if out.len() >= max_floats {
        return;
    }

    let dy_total = (y1 - y0).abs();
    let dy_left = ym - y0;
    let dy_right = y1 - ym;
    let dx_px = (x1 - x0).abs() / viewport.x_span() * viewport.width_px;
    let dy_px = dy_total / viewport.y_span() * viewport.height_px;

    let non_monotonic_jump = (dy_left * dy_right) < 0.0
        && dy_total > viewport.y_span() * 0.5
        && (dy_left.abs() > viewport.y_span() * 0.5 || dy_right.abs() > viewport.y_span() * 0.5);

    let huge_asymptote_jump = dy_total > viewport.y_span() * 1.25
        && (y0 * y1 <= 0.0 || non_monotonic_jump);

    // Off-grid vertical pole signature: sign flip across a sub-pixel interval where values stay large or explode.
    let off_grid_pole = y0 * y1 < 0.0
        && dx_px < 0.5
        && (y0.abs().min(y1.abs()) > viewport.y_span() * 0.4
            || ym.abs() > y0.abs().max(y1.abs()) * 1.5);

    // Step discontinuity signature (e.g. `floor(x)`, `ceil(x)`): sharp jump across tiny dx with flat plateau.
    let step_jump = dx_px < 0.25
        && dy_px > 12.0
        && ((ym - y0).abs() < 0.05 * dy_total || (y1 - ym).abs() < 0.05 * dy_total);

    if depth >= config.max_depth {
        if huge_asymptote_jump || non_monotonic_jump || off_grid_pole || step_jump {
            // Break the stroke instead of drawing a fake vertical line across the asymptote/step.
            push_break(segment_open, out);
            out.push(x1);
            out.push(y1);
            *segment_open = true;
            return;
        }
        if !*segment_open {
            out.push(x0);
            out.push(y0);
            *segment_open = true;
        }
        out.push(x1);
        out.push(y1);
        return;
    }

    // Screen-space linearity check.
    let any_near = is_near_visible(y0, viewport)
        || is_near_visible(ym, viewport)
        || is_near_visible(y1, viewport);

    let need_subdivide = if huge_asymptote_jump
        || non_monotonic_jump
        || off_grid_pole
        || (dy_px > 12.0 && ((ym - y0).abs() < 0.05 * dy_total || (y1 - ym).abs() < 0.05 * dy_total))
        || (y0 * y1 < 0.0 && dy_total > viewport.y_span() * 0.5)
    {
        true
    } else if !any_near {
        false
    } else {
        let sx0 = (x0 - viewport.x_min) / viewport.x_span() * viewport.width_px;
        let sy0 = (viewport.y_max - y0) / viewport.y_span() * viewport.height_px;
        let sxm = (xm - viewport.x_min) / viewport.x_span() * viewport.width_px;
        let sym = (viewport.y_max - ym) / viewport.y_span() * viewport.height_px;
        let sx1 = (x1 - viewport.x_min) / viewport.x_span() * viewport.width_px;
        let sy1 = (viewport.y_max - y1) / viewport.y_span() * viewport.height_px;

        let dev = point_to_segment_distance(sxm, sym, sx0, sy0, sx1, sy1);
        dev > config.tolerance_px
    };

    if need_subdivide {
        subdivide_interval(
            expr,
            x_var,
            env,
            viewport,
            config,
            x0,
            y0,
            xm,
            ym,
            depth + 1,
            segment_open,
            out,
        );
        subdivide_interval(
            expr,
            x_var,
            env,
            viewport,
            config,
            xm,
            ym,
            x1,
            y1,
            depth + 1,
            segment_open,
            out,
        );
    } else {
        if !*segment_open {
            out.push(x0);
            out.push(y0);
            *segment_open = true;
        }
        out.push(x1);
        out.push(y1);
    }
}

fn point_to_segment_distance(px: f64, py: f64, ax: f64, ay: f64, bx: f64, by: f64) -> f64 {
    let dx = bx - ax;
    let dy = by - ay;
    let len_sq = dx * dx + dy * dy;
    if len_sq < 1e-18 {
        return ((px - ax).powi(2) + (py - ay).powi(2)).sqrt();
    }
    let cross = ((px - ax) * dy - (py - ay) * dx).abs();
    cross / len_sq.sqrt()
}

/// Finds real roots of `f(x) = 0` on `[x_min, x_max]` using bracket scanning + Brent's method,
/// automatically filtering out false sign-changes across vertical asymptotes (`1/x`, `tan(x)`).
#[must_use]
pub fn find_roots(
    expr: &Expr,
    x_var: &str,
    env: &BTreeMap<String, f64>,
    x_min: f64,
    x_max: f64,
    scan_steps: usize,
) -> Vec<f64> {
    find_roots_fn(
        |x| expr.eval_f64(x_var, x, env),
        x_min,
        x_max,
        scan_steps,
    )
}

/// Finds intersection points `(x, y)` of `f(x) = g(x)` on `[x_min, x_max]`.
#[must_use]
pub fn find_intersections(
    f: &Expr,
    g: &Expr,
    x_var: &str,
    env: &BTreeMap<String, f64>,
    x_min: f64,
    x_max: f64,
    scan_steps: usize,
) -> Vec<(f64, f64)> {
    let xs = find_roots_fn(
        |x| f.eval_f64(x_var, x, env) - g.eval_f64(x_var, x, env),
        x_min,
        x_max,
        scan_steps,
    );
    xs.into_iter()
        .filter_map(|x| {
            let y = f.eval_f64(x_var, x, env);
            y.is_finite().then_some((x, y))
        })
        .collect()
}

fn find_roots_fn<F: Fn(f64) -> f64>(f: F, x_min: f64, x_max: f64, scan_steps: usize) -> Vec<f64> {
    if !x_min.is_finite() || !x_max.is_finite() || x_max <= x_min {
        return Vec::new();
    }
    let steps = scan_steps.max(64);
    let dx = (x_max - x_min) / (steps as f64);
    let dedup_tol = 1e-6 * (x_max - x_min).max(1.0);
    let mut roots: Vec<f64> = Vec::new();

    let mut x_prev: Option<f64> = None;
    let mut y_prev: Option<f64> = None;
    let mut x0 = x_min;
    let mut y0 = f(x0);

    for i in 1..=steps {
        let x1 = if i == steps {
            x_max
        } else {
            x_min + (i as f64) * dx
        };
        let y1 = f(x1);

        if y0.is_finite() && y0.abs() < 1e-12 {
            push_unique_root(&mut roots, x0, dedup_tol);
        }

        // Case 1: Sign-change bracket -> Brent's method.
        if y0.is_finite() && y1.is_finite() && ((y0 < 0.0 && y1 > 0.0) || (y0 > 0.0 && y1 < 0.0)) {
            if let Some(r) = brent_root(&f, x0, x1, 1e-12, 100) {
                if is_continuous_root(&f, r, x_max - x_min, 1e-5) {
                    push_unique_root(&mut roots, r, dedup_tol);
                }
            }
        }

        // Case 2: Local minimum of |f(x)| without sign change (even-multiplicity / tangent root, e.g. (x - r)^2).
        if let (Some(xp), Some(yp)) = (x_prev, y_prev)
            && yp.is_finite()
            && y0.is_finite()
            && y1.is_finite()
            && yp.signum() == y0.signum()
            && y0.signum() == y1.signum()
            && y0.abs() <= yp.abs()
            && y0.abs() <= y1.abs()
            && y0.abs() < 2.0
        {
            let r = golden_section_min_abs(&f, xp, x1, 1e-11, 120);
            if is_continuous_root(&f, r, x_max - x_min, 1e-6) {
                push_unique_root(&mut roots, r, dedup_tol);
            }
        }

        x_prev = Some(x0);
        y_prev = Some(y0);
        x0 = x1;
        y0 = y1;
    }

    if y0.is_finite() && y0.abs() < 1e-12 {
        push_unique_root(&mut roots, x0, dedup_tol);
    }

    roots
}

fn is_continuous_root<F: Fn(f64) -> f64>(f: &F, r: f64, span: f64, f_tol: f64) -> bool {
    let fr = f(r);
    let eps = 1e-7 * span.max(1.0);
    let fl = f(r - eps);
    let fr_plus = f(r + eps);
    fr.is_finite()
        && fr.abs() < f_tol
        && fl.is_finite()
        && fr_plus.is_finite()
        && (fl - fr_plus).abs() < 1e3
}

/// Golden-section search minimizing `|f(x)|` over `[a, b]` to locate even-multiplicity tangent roots.
fn golden_section_min_abs<F: Fn(f64) -> f64>(
    f: &F,
    mut a: f64,
    mut b: f64,
    tol: f64,
    max_iter: usize,
) -> f64 {
    let inv_phi = (5.0_f64.sqrt() - 1.0) * 0.5;
    let mut c = b - inv_phi * (b - a);
    let mut d = a + inv_phi * (b - a);
    let mut fc = f(c).abs();
    let mut fd = f(d).abs();

    for _ in 0..max_iter {
        if (b - a).abs() < tol {
            break;
        }
        if fc < fd {
            b = d;
            d = c;
            fd = fc;
            c = b - inv_phi * (b - a);
            fc = f(c).abs();
        } else {
            a = c;
            c = d;
            fc = fd;
            d = a + inv_phi * (b - a);
            fd = f(d).abs();
        }
    }
    0.5 * (a + b)
}

fn push_unique_root(roots: &mut Vec<f64>, candidate: f64, tol: f64) {
    let cleaned = if candidate.abs() < 1e-12 {
        0.0
    } else {
        candidate
    };
    if roots.last().is_none_or(|&prev| (cleaned - prev).abs() > tol) {
        roots.push(cleaned);
    }
}

/// Brent's root-finding algorithm on a bracket `[a, b]` where `f(a)` and `f(b)` have opposite signs.
fn brent_root<F: Fn(f64) -> f64>(
    f: &F,
    mut a: f64,
    mut b: f64,
    tol: f64,
    max_iter: usize,
) -> Option<f64> {
    let mut fa = f(a);
    let mut fb = f(b);
    if !fa.is_finite() || !fb.is_finite() || fa * fb > 0.0 {
        return None;
    }
    if fa.abs() < fb.abs() {
        std::mem::swap(&mut a, &mut b);
        std::mem::swap(&mut fa, &mut fb);
    }

    let mut c = a;
    let mut fc = fa;
    let mut d = b - a;
    let mut mflag = true;

    for _ in 0..max_iter {
        if fb.abs() < tol || (b - a).abs() < tol {
            return Some(b);
        }

        let mut s = if (fa - fc).abs() > f64::EPSILON && (fb - fc).abs() > f64::EPSILON {
            // Inverse quadratic interpolation.
            a * fb * fc / ((fa - fb) * (fa - fc))
                + b * fa * fc / ((fb - fa) * (fb - fc))
                + c * fa * fb / ((fc - fa) * (fc - fb))
        } else {
            // Secant step.
            b - fb * (b - a) / (fb - fa)
        };

        let cond1 = !((3.0 * a + b) / 4.0..=b).contains(&s)
            && !(b..=(3.0 * a + b) / 4.0).contains(&s);
        let cond2 = mflag && (s - b).abs() >= (b - c).abs() * 0.5;
        let cond3 = !mflag && (s - b).abs() >= (c - d).abs() * 0.5;
        let cond4 = mflag && (b - c).abs() < tol;
        let cond5 = !mflag && (c - d).abs() < tol;

        if cond1 || cond2 || cond3 || cond4 || cond5 || !s.is_finite() {
            s = 0.5 * (a + b);
            mflag = true;
        } else {
            mflag = false;
        }

        let fs = f(s);
        if !fs.is_finite() {
            return None;
        }
        d = c;
        c = b;
        fc = fb;

        if fa * fs < 0.0 {
            b = s;
            fb = fs;
        } else {
            a = s;
            fa = fs;
        }

        if fa.abs() < fb.abs() {
            std::mem::swap(&mut a, &mut b);
            std::mem::swap(&mut fa, &mut fb);
        }
    }

    Some(b)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::expr::parse_expr;

    #[test]
    fn heckbert_grid_always_uses_1_2_5_multiples() {
        for &(min, max, target) in &[
            (-10.0, 10.0, 10),
            (-0.037, 0.089, 8),
            (0.0, 4700.0, 7),
            (-3.14, 3.14, 6),
        ] {
            let ticks = compute_grid_ticks(min, max, target);
            let exp = ticks.major_step.log10().floor();
            let mantissa = ticks.major_step / 10.0_f64.powf(exp);
            let is_1_2_5 = (mantissa - 1.0).abs() < 1e-9
                || (mantissa - 2.0).abs() < 1e-9
                || (mantissa - 5.0).abs() < 1e-9;
            assert!(
                is_1_2_5,
                "major_step {} (mantissa {}) is not 1-2-5 for [{min}, {max}]",
                ticks.major_step, mantissa
            );
            assert!(!ticks.major_ticks.is_empty());
        }
    }

    #[test]
    fn adaptive_sampling_breaks_asymptotes_without_fake_vertical_lines() {
        let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
        let env = BTreeMap::new();
        let cfg = SamplingConfig::default();

        // 1/x has a vertical asymptote at x = 0.
        let recip = parse_expr("1 / x").unwrap();
        let pts = sample_curve_f64(&recip, "x", &env, &vp, &cfg);
        assert!(
            pts.iter().any(|v| v.is_nan()),
            "expected NaN discontinuity break for 1/x"
        );

        // Verify no consecutive valid pair jumps across x = 0 from negative y to positive y.
        for pair in pts.chunks_exact(2).collect::<Vec<_>>().windows(2) {
            let (x0, y0) = (pair[0][0], pair[0][1]);
            let (x1, y1) = (pair[1][0], pair[1][1]);
            if x0.is_finite() && y0.is_finite() && x1.is_finite() && y1.is_finite() {
                assert!(
                    !(x0 < 0.0 && x1 > 0.0),
                    "fake asymptote line crossed x=0: ({x0}, {y0}) -> ({x1}, {y1})"
                );
            }
        }

        // tan(x) has asymptotes at ±π/2 and ±3π/2 inside [-5, 5].
        let tan_expr = parse_expr("tan(x)").unwrap();
        let tan_pts = sample_curve_f64(&tan_expr, "x", &env, &vp, &cfg);
        let nan_breaks = tan_pts
            .chunks_exact(2)
            .filter(|p| p[0].is_nan() && p[1].is_nan())
            .count();
        assert!(
            nan_breaks >= 4,
            "expected at least 4 asymptote breaks for tan(x) on [-5, 5], got {nan_breaks}"
        );
    }

    #[test]
    fn batched_curves_f32_packs_multiple_curves_with_nan_separator() {
        let vp = Viewport::new(-4.0, 4.0, -4.0, 4.0, 600.0, 400.0);
        let env = BTreeMap::new();
        let f = parse_expr("x^2 - 1").unwrap();
        let g = parse_expr("2x + 1").unwrap();

        let batch = sample_curves_batch_f32(&[&f, &g], "x", &env, &vp, &SamplingConfig::default());
        assert_eq!(batch.curve_ranges.len(), 2);
        let (_, end0) = batch.curve_ranges[0];
        let (start1, _) = batch.curve_ranges[1];
        assert_eq!(start1, end0 + 2);
        assert!(batch.buffer[end0].is_nan());
        assert!(batch.buffer[end0 + 1].is_nan());
    }

    #[test]
    fn brent_finds_accurate_roots_intersections_and_rejects_asymptotes() {
        let env = BTreeMap::new();

        // Roots of x^2 - 2 = 0 are ±√2.
        let quad = parse_expr("x^2 - 2").unwrap();
        let roots = find_roots(&quad, "x", &env, -5.0, 5.0, 512);
        assert_eq!(roots.len(), 2);
        assert!((roots[0] + 2.0_f64.sqrt()).abs() < 1e-10);
        assert!((roots[1] - 2.0_f64.sqrt()).abs() < 1e-10);

        // 1/x has NO real roots despite sign change across x = 0.
        let recip = parse_expr("1 / x").unwrap();
        assert!(find_roots(&recip, "x", &env, -5.0, 5.0, 512).is_empty());

        // tan(x) on [-2, 2] has only x = 0 as root (not ±π/2).
        let tan_expr = parse_expr("tan(x)").unwrap();
        let tan_roots = find_roots(&tan_expr, "x", &env, -2.0, 2.0, 512);
        assert_eq!(tan_roots.len(), 1);
        assert!(tan_roots[0].abs() < 1e-10);

        // Intersection of y = x^2 and y = x + 2 at (-1, 1) and (2, 4).
        let f = parse_expr("x^2").unwrap();
        let g = parse_expr("x + 2").unwrap();
        let hits = find_intersections(&f, &g, "x", &env, -5.0, 5.0, 512);
        assert_eq!(hits.len(), 2);
        assert!((hits[0].0 + 1.0).abs() < 1e-10 && (hits[0].1 - 1.0).abs() < 1e-10);
        assert!((hits[1].0 - 2.0).abs() < 1e-10 && (hits[1].1 - 4.0).abs() < 1e-10);
    }
}
