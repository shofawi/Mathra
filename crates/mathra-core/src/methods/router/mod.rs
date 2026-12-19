//! Top-level method discovery and step generation router.
//!
//! Split into domain/expression detectors and method dispatchers so every file
//! stays compact and maintainable while preserving exact method ordering.

mod detect_domains;
mod detect_expr;
mod dispatch_calc_matrix;
mod dispatch_school_algebra;

use std::collections::BTreeMap;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{has_unfilled_placeholder, sanitize_latex_decorations};

use super::{MethodInfo, MethodStepsOutput};

/// Inspects an expression/equation and returns all mathematically valid solving methods
/// ordered from most intuitive to most general.
#[must_use]
pub fn available_methods(expression: &str, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    if has_unfilled_placeholder(expression) {
        return Vec::new();
    }

    if let Some(early) = detect_domains::detect_early_prefix_methods(expression, env) {
        return early;
    }

    let cleaned = sanitize_latex_decorations(expression);

    if let Some(domain_methods) = detect_domains::detect_structured_domain_methods(&cleaned, env) {
        return domain_methods;
    }

    detect_expr::detect_expression_methods(&cleaned, env)
}

/// Generates structured step-by-step output for `expression` using the chosen `method_id`.
pub fn generate_steps_by_method(
    expression: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let cleaned = sanitize_latex_decorations(expression);

    if crate::shortcuts::is_shortcut_method_id(method_id) {
        return crate::shortcuts::generate_shortcut_steps(&cleaned, method_id, env);
    }

    if let Some(res) =
        dispatch_school_algebra::try_dispatch_school_or_algebra(expression, &cleaned, method_id, env)
    {
        return res;
    }

    if let Some(res) = dispatch_calc_matrix::try_dispatch_calc_matrix_or_nt(&cleaned, method_id, env)
    {
        return res;
    }

    Err(MathError::InvalidStepInput(format!(
        "Metode tidak dikenal: `{method_id}`"
    )))
}
