use std::collections::BTreeMap;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;

use super::MethodStepsOutput;

pub(super) fn generate_polynomial_factor_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Polynomial { steps, .. } = outcome else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan polinomial derajat 3 atau 4 berakar rasional".into(),
        ));
    };

    Ok(MethodStepsOutput::StepsList {
        method_title: "Pemfaktoran Polinomial (Horner)".into(),
        summary_latex,
        steps,
    })
}
