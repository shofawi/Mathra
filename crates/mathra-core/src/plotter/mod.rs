pub mod explicit;
pub mod implicit;

#[cfg(test)]
mod tests;

use serde::{Deserialize, Serialize};

pub use explicit::{
    BatchedCurvesF32, SamplingConfig, find_intersections, find_roots, sample_curve_f64,
    sample_curves_batch_f32, sample_domain_restricted_curve_f64,
};
pub use implicit::{
    GraphExprKind, ImplicitGraphSample, ImplicitSamplingConfig, InequalityOp, ParsedGraphExpr,
    classify_graph_expr, extract_graph_parameters, parse_graph_expr_2d, sample_implicit_graph,
};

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

/// Grid tick layout produced by Heckbert's 1-2-5 nice-number algorithm.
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

/// Computes clean 1-2-5 grid ticks across `[min, max]` targeting `target_ticks` major lines.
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

    // Choose crisp minor step matching 1-2-5 mantissa.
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
