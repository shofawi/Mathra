use serde::{Deserialize, Serialize};

mod diff;
mod integral_substeps;
mod integrate_definite;
mod integrate_symbolic;
mod limit;
mod partial;
mod partial_fractions;
mod query;
mod simplify;
mod visual;

#[cfg(test)]
mod tests;

pub use diff::{
    differentiate_expr, generate_derivative_steps, generate_stationary_points_steps,
    substitute_unevaluated,
};
pub use integrate_definite::{
    eval_calculus_str, generate_definite_integral_steps, generate_indefinite_integral_steps,
    integrate_gauss_kronrod_f64,
};
pub use integrate_symbolic::antiderivative_expr;
pub use limit::generate_limit_steps;
pub use partial::{
    compute_gradient_components, eval_gradient, eval_partial_derivative, generate_gradient_steps,
    generate_partial_derivative_steps, ordered_gradient_vars,
};
pub use query::{calculus_str_to_latex, is_calculus_str, parse_calculus_query};
pub use simplify::{is_strictly_positive_real, simplify_expr};
pub(crate) use visual::build_nice_axis_ticks;

/// Parsed top-level calculus query written directly on a board card.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum CalculusQuery {
    Derivative {
        var: String,
        body: String,
        order: u8,
    },
    IndefiniteIntegral {
        var: String,
        body: String,
    },
    DefiniteIntegral {
        var: String,
        lower: String,
        upper: String,
        body: String,
    },
    Limit {
        var: String,
        target: String,
        body: String,
    },
    PartialDerivative {
        var: String,
        body: String,
    },
    Gradient {
        body: String,
    },
}

/// Evaluation result of a calculus card.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CalculusResult {
    pub is_exact: bool,
    pub display: String,
    pub latex: String,
    pub plain_expr: String,
}

/// Single rectangular bar in a Midpoint Riemann Sum ("gedung" under/over a curve).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiemannBar {
    pub x0: f64,
    pub x1: f64,
    pub y: f64,
}

/// Complete Riemann Sum approximation at resolution `n` (`n = 4, 8, 16`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RiemannLevel {
    pub n: usize,
    pub dx: f64,
    pub sum: f64,
    pub sum_label: String,
    pub bars: Vec<RiemannBar>,
}

/// Classified critical point plotted on the animated Stationary Points curve.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StationaryMarker {
    pub x: f64,
    pub y: f64,
    pub x_latex: String,
    pub y_latex: String,
    /// `"max" | "min" | "inflection"`
    pub kind: String,
    pub label: String,
    pub step_idx: usize,
}

/// One tangent-line bounce `(x, 0) -> (x, f(x)) -> (x_next, 0)` in Newton-Raphson.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NewtonIterPoint {
    pub iter: usize,
    pub step_idx: usize,
    pub x: f64,
    pub fx: f64,
    pub x_next: f64,
}

/// One pre-sampled point along `f(x)` for the interactive Derivative Tangent Slider.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct DerivativeSample {
    pub x: f64,
    pub y: f64,
    pub slope: f64,
    pub second: f64,
}

/// One slope-field dash segment `(x, y)` with direction `dy/dx = slope` for ODE RK4 visual.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SlopeTick {
    pub x: f64,
    pub y: f64,
    pub slope: f64,
}

/// One marching point along an RK4 trajectory.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct OdeStepPoint {
    pub step_idx: usize,
    pub x: f64,
    pub y: f64,
}

/// Visual animation trace for symbolic integration techniques (`u`-substitution and integration by parts),
/// definite integral Riemann Sum visualizations, stationary-point curves, Newton-Raphson bounces,
/// interactive derivative tangent sliders, limit approaches, and ODE RK4 slope fields.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "technique", rename_all = "snake_case")]
pub enum IntegralVisualTrace {
    Substitution {
        var: String,
        sub_var: String,
        integrand_latex: String,
        u_latex: String,
        du_latex: String,
        dx_rhs_latex: String,
        subbed_integrand_latex: String,
        integrand_in_u_latex: String,
        antideriv_in_u_latex: String,
        final_latex: String,
    },
    TabularByParts {
        var: String,
        integrand_latex: String,
        u_latex: String,
        dv_latex: String,
        d_col_latex: Vec<String>,
        i_col_latex: Vec<String>,
        signs_positive: Vec<bool>,
        diagonal_terms_latex: Vec<String>,
        final_latex: String,
    },
    SingleByParts {
        var: String,
        integrand_latex: String,
        u_latex: String,
        dv_latex: String,
        du_latex: String,
        v_latex: String,
        uv_latex: String,
        v_du_latex: String,
        final_latex: String,
    },
    DefiniteRiemann {
        var: String,
        lower_latex: String,
        upper_latex: String,
        integrand_latex: String,
        lower_val: f64,
        upper_val: f64,
        reversed: bool,
        is_exact: bool,
        antideriv_latex: Option<String>,
        fa_latex: Option<String>,
        fb_latex: Option<String>,
        result_latex: String,
        result_f64: f64,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        shaded_points: Vec<[f64; 2]>,
        riemann_levels: Vec<RiemannLevel>,
        has_positive: bool,
        has_negative: bool,
        conclude_step: usize,
    },
    StationaryCurve {
        var: String,
        expr_latex: String,
        d1_latex: String,
        d2_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        markers: Vec<StationaryMarker>,
        summary_latex: String,
        conclude_step: usize,
    },
    NewtonBounce {
        var: String,
        f_latex: String,
        df_latex: String,
        x0: f64,
        root_x: f64,
        summary_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        iterations: Vec<NewtonIterPoint>,
        conclude_step: usize,
    },
    DerivativeTangent {
        var: String,
        order: u8,
        rule_label: String,
        f_latex: String,
        d1_latex: String,
        d2_latex: Option<String>,
        result_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        curve_points: Vec<[f64; 2]>,
        deriv_curve_points: Vec<[f64; 2]>,
        samples: Vec<DerivativeSample>,
        default_sample_idx: usize,
        conclude_step: usize,
    },
    LimitApproach {
        var: String,
        target_latex: String,
        body_latex: String,
        result_latex: String,
        result_f64: f64,
        /// `0 = finite`, `1 = +inf`, `-1 = -inf`
        infinity_dir: i8,
        target_f64: Option<f64>,
        is_hole: bool,
        left_probe_label: Option<String>,
        right_probe_label: Option<String>,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        left_curve: Vec<[f64; 2]>,
        right_curve: Vec<[f64; 2]>,
        conclude_step: usize,
    },
    OdeRk4Field {
        rhs_latex: String,
        x0: f64,
        y0: f64,
        x_end: f64,
        y_end: f64,
        h: f64,
        summary_latex: String,
        x_min: f64,
        x_max: f64,
        y_min: f64,
        y_max: f64,
        x_ticks: Vec<f64>,
        y_ticks: Vec<f64>,
        slope_field: Vec<SlopeTick>,
        trajectory: Vec<OdeStepPoint>,
        conclude_step: usize,
    },
}
