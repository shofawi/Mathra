//! Step generation dispatcher for calculus, inequalities, linear systems, matrices,
//! conics, ODE/numerical methods, trig unit circle, and number theory.

use std::collections::BTreeMap;

use crate::calculus::{
    CalculusQuery, generate_definite_integral_steps, generate_derivative_steps,
    generate_gradient_steps, generate_indefinite_integral_steps, generate_limit_steps,
    generate_partial_derivative_steps, generate_stationary_points_steps, parse_calculus_query,
};
use crate::conic::analyze_conic_str;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{Expr, parse_expr};
use crate::inequality::generate_inequality_steps;
use crate::linalg::{
    generate_eigen_steps, generate_gram_schmidt_steps, generate_lu_steps, generate_svd_steps,
};
use crate::number_theory::{generate_egcd_steps, generate_prime_factor_steps};
use crate::ode_num::{generate_newton_raphson_steps, generate_ode_rk4_steps};
use crate::system::{
    generate_cramer_steps, generate_elimination_steps, generate_gauss_jordan_system_steps,
    generate_isolate_var_steps, generate_matrix_rref_steps, generate_mixed_steps,
    generate_substitution_steps,
};

use super::super::MethodStepsOutput;
use super::super::discrete_trig::generate_trig_visual_steps;
use super::super::matrix::{
    eval_matrix_target, generate_matrix_adjoin_inv_steps, generate_matrix_det_steps,
};

pub(super) fn try_dispatch_calc_matrix_or_nt(
    cleaned: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<Result<MethodStepsOutput, MathError>> {
    let out = match method_id {
        "calc_diff1" => {
            let var = match parse_calculus_query(cleaned) {
                Some(CalculusQuery::Derivative { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_derivative_steps(cleaned, &var, 1)
        }
        "calc_diff2" => {
            let var = match parse_calculus_query(cleaned) {
                Some(CalculusQuery::Derivative { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_derivative_steps(cleaned, &var, 2)
        }
        "calc_stationary" => generate_stationary_points_steps(cleaned, "x", env),
        "calc_indef_int" => {
            let var = match parse_calculus_query(cleaned) {
                Some(CalculusQuery::IndefiniteIntegral { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_indefinite_integral_steps(cleaned, &var)
        }
        "calc_def_int_exact" => generate_definite_integral_steps(cleaned, env, false),
        "calc_def_int_num" => generate_definite_integral_steps(cleaned, env, true),
        "calc_limit" => generate_limit_steps(cleaned, env),
        "ineq_solve" => generate_inequality_steps(cleaned, env),
        "sys_elimination" => generate_elimination_steps(cleaned, env),
        "sys_substitution" => generate_substitution_steps(cleaned, env),
        "sys_mixed" => generate_mixed_steps(cleaned, env),
        "sys_cramer" => generate_cramer_steps(cleaned, env),
        "sys_gauss_jordan" => generate_gauss_jordan_system_steps(cleaned, env),
        "mat_det_formula" => generate_matrix_det_steps(cleaned, env),
        "mat_inv_adjoin" => generate_matrix_adjoin_inv_steps(cleaned, env),
        "mat_rref" => dispatch_matrix_op(cleaned, env, generate_matrix_rref_steps),
        "mat_eigen" => dispatch_matrix_op(cleaned, env, generate_eigen_steps),
        "mat_lu" => dispatch_matrix_op(cleaned, env, generate_lu_steps),
        "mat_svd" => dispatch_matrix_op(cleaned, env, generate_svd_steps),
        "mat_gram_schmidt" => dispatch_matrix_op(cleaned, env, generate_gram_schmidt_steps),
        "conic_analysis" => analyze_conic_str(cleaned).map(|analysis| MethodStepsOutput::StepsList {
            method_title: analysis.method_title,
            summary_latex: analysis.summary_latex,
            steps: analysis.steps,
        }),
        "calc_partial" => dispatch_calc_partial(cleaned),
        "calc_gradient" => dispatch_calc_gradient(cleaned),
        "ode_rk4" => generate_ode_rk4_steps(cleaned, env),
        "eq_newton_raphson" => generate_newton_raphson_steps(cleaned, env),
        "trig_unit_circle" => generate_trig_visual_steps(cleaned, env),
        "nt_prime_factor" => dispatch_prime_factor(cleaned, env),
        "nt_egcd" => dispatch_egcd(cleaned, env),
        other if other.starts_with("iso_") => {
            let var = &other["iso_".len()..];
            generate_isolate_var_steps(cleaned, var, env)
        }
        _ => return None,
    };
    Some(out)
}

fn dispatch_matrix_op(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
    f: fn(&ExactValue) -> Result<MethodStepsOutput, MathError>,
) -> Result<MethodStepsOutput, MathError> {
    let val = eval_matrix_target(&parse_expr(cleaned)?, env)?;
    f(&val)
}

fn dispatch_calc_partial(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some(CalculusQuery::PartialDerivative { var, body }) = parse_calculus_query(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Bukan notasi turunan parsial yang dikenali".into(),
        ));
    };
    generate_partial_derivative_steps(&var, &body)
}

fn dispatch_calc_gradient(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some(CalculusQuery::Gradient { body }) = parse_calculus_query(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Bukan notasi vektor gradien yang dikenali".into(),
        ));
    };
    generate_gradient_steps(&body)
}

fn dispatch_prime_factor(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    let val = ast.eval(env)?;
    let ExactValue::Rational(r) = val else {
        return Err(MathError::InvalidStepInput(
            "Faktorisasi prima memerlukan bilangan bulat ≥ 2".into(),
        ));
    };
    if !r.denominator().is_one() {
        return Err(MathError::InvalidStepInput(
            "Faktorisasi prima memerlukan bilangan bulat ≥ 2".into(),
        ));
    }
    let n = u64::try_from(r.numerator().clone())
        .map_err(|_| MathError::InvalidStepInput("Bilangan terlalu besar atau negatif".into()))?;
    generate_prime_factor_steps(n)
}

fn dispatch_egcd(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    let Expr::Call { name, args } = ast else {
        return Err(MathError::InvalidStepInput(
            "Euclid diperluas memerlukan format gcd(a, b)".into(),
        ));
    };
    if !matches!(name.as_str(), "gcd" | "egcd") || args.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Euclid diperluas memerlukan format gcd(a, b)".into(),
        ));
    }
    let to_int = |e: &Expr| -> Result<i128, MathError> {
        if let ExactValue::Rational(r) = e.eval(env)?
            && r.denominator().is_one()
            && let Ok(n) = i128::try_from(r.numerator().clone())
        {
            return Ok(n);
        }
        Err(MathError::InvalidStepInput(
            "Argumen gcd harus bilangan bulat".into(),
        ))
    };
    let a = to_int(&args[0])?;
    let b = to_int(&args[1])?;
    generate_egcd_steps(a, b)
}
