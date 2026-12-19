mod generator_cmd;
mod graph_cmd;

use std::collections::BTreeMap;
use std::str::FromStr;
use std::sync::Mutex;

use dashu::integer::IBig;
use dashu::rational::RBig;
use mathra_core::{
    AngleUnit, BinaryOp, BoardHistory, BoardState, CardTransform, ColumnMulTrace, EquationOutcome,
    ExactValue, GridTicks, HistogramBin, LineEquation, LinearEquationTrace, LinearStep, MathBlock,
    MathError, MethodInfo, MethodStepsOutput, NormalProbResult, ParsedGraphExpr, Point2D,
    PorogapitTrace, ProofStatus, RadixEvalResult, RegressionResult, SamplingConfig, Slope, StatsSummary,
    SubtermInfo, TTestResult, Vec2D, Viewport, analyze_conic_str, analyze_segment,
    attach_unit_to_expr, available_methods, build_histogram, compute_grid_ticks,
    compute_normal_probability, eval_calculus_str, eval_conditional_str, eval_ellipsis_series_str,
    eval_human_direct_expr_str, eval_piecewise_str, eval_proof_str, eval_radix_expr_str,
    eval_unit_expr_str, eval_unit_expr_with_target, expr_str_to_interactive_latex,
    expr_str_to_latex, extract_graph_parameters, extract_integer_binary_pair, find_intersections,
    find_roots, generate_column_multiplication, generate_porogapit, generate_steps_by_method,
    has_unfilled_placeholder, is_calculus_str, is_conditional_str, is_conic_equation_str,
    is_ellipsis_series_str, is_equation_str, is_human_direct_expr_str,
    is_inequality_str, is_ode_str, is_piecewise_str, is_proof_str, is_radix_expr_str, is_system_str, is_unit_expr_str,
    list_editable_atoms, list_subterms, one_sample_t_test, parse_expr, parse_graph_expr_2d,
    polynomial_regression, sample_curve_f64, sample_domain_restricted_curve_f64,
    solve_equation_str, solve_inequality_str, solve_linear_equation, solve_ode_rk4,
    solve_system_str, split_domain_restricted_graph_expr, split_expr_str, summarize,
    with_angle_unit,
};
use serde::Serialize;
use tauri::{State, ipc::Response};

pub(crate) struct AppState {
    pub(crate) history: Mutex<BoardHistory>,
}

impl AppState {
    fn new_empty() -> Self {
        Self {
            history: Mutex::new(BoardHistory::new(BoardState::new())),
        }
    }

    fn starter_blocks() -> Vec<MathBlock> {
        vec![
            MathBlock {
                id: "b_eq".into(),
                x: -5.2,
                y: 2.2,
                label: None,
                expression: "20 + x + 10 = 90".into(),
                history_trail: Vec::new(),
                on_board: true,
                is_answer: false,
                ..Default::default()
            },
            MathBlock {
                id: "b_div".into(),
                x: -0.6,
                y: 2.2,
                label: None,
                expression: "125 / 5".into(),
                history_trail: Vec::new(),
                on_board: true,
                is_answer: false,
                ..Default::default()
            },
            MathBlock {
                id: "b_quad".into(),
                x: -5.2,
                y: -0.6,
                label: None,
                expression: "x^2 - 5x + 6 = 0".into(),
                history_trail: Vec::new(),
                on_board: true,
                is_answer: false,
                ..Default::default()
            },
            MathBlock {
                id: "b_frac".into(),
                x: -0.6,
                y: -0.6,
                label: None,
                expression: r"\frac{2}{3} + \frac{1}{6}".into(),
                history_trail: Vec::new(),
                on_board: true,
                is_answer: false,
                ..Default::default()
            },
        ]
    }
}

#[derive(Serialize)]
struct EvalDto {
    ok: bool,
    exact: bool,
    status: String,
    is_matrix: bool,
    is_system: bool,
    expr_latex: String,
    interactive_latex: String,
    display: String,
    latex: String,
    approx_f64: Option<f64>,
    error: Option<String>,
    subterms: Vec<SubtermInfo>,
    atoms: BTreeMap<String, String>,
}

#[derive(Serialize)]
struct BoardSnapshot {
    blocks: Vec<MathBlock>,
    evaluations: BTreeMap<String, EvalDto>,
    board_error: Option<String>,
    can_undo: bool,
    can_redo: bool,
    angle_unit: AngleUnit,
}

fn build_snapshot(history: &BoardHistory) -> BoardSnapshot {
    let current = history.current();
    with_angle_unit(current.angle_unit, || build_snapshot_inner(history))
}

fn build_snapshot_inner(history: &BoardHistory) -> BoardSnapshot {
    let current = history.current();
    let mut evaluations = BTreeMap::new();
    let mut board_error = None;

    match current.evaluate_all() {
        Ok(map) => {
            let mut env = BTreeMap::new();
            for block in &current.blocks {
                if block.on_board
                    && let Some(label) = &block.label
                    && !label.is_empty()
                    && let Some(Ok(v)) = map.get(&block.id)
                {
                    env.insert(label.clone(), v.clone());
                }
            }

            for block in &current.blocks {
                if block.is_note {
                    evaluations.insert(
                        block.id.clone(),
                        EvalDto {
                            ok: true,
                            exact: true,
                            status: "note".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: String::new(),
                            interactive_latex: String::new(),
                            display: block.expression.clone(),
                            latex: String::new(),
                            approx_f64: None,
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    );
                    continue;
                }
                let expr_latex = expr_str_to_latex(&block.expression);
                let interactive_latex = expr_str_to_interactive_latex(&block.expression);
                let subterms = list_subterms(&block.expression);
                let atoms = list_editable_atoms(&block.expression);
                let is_incomplete = has_unfilled_placeholder(&block.expression);
                let dto = if is_incomplete {
                    EvalDto {
                        ok: false,
                        exact: false,
                        status: "incomplete".into(),
                        is_matrix: false,
                        is_system: is_system_str(&block.expression),
                        expr_latex,
                        interactive_latex,
                        display: String::new(),
                        latex: String::new(),
                        approx_f64: None,
                        error: Some(MathError::IncompleteExpression.to_string()),
                        subterms,
                        atoms,
                    }
                } else if is_proof_str(&block.expression) {
                    match eval_proof_str(&block.expression, &env) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: res.status != ProofStatus::NumericallyConsistent,
                            status: if res.status == ProofStatus::NumericallyConsistent {
                                "ready_decimal".into()
                            } else {
                                "ready_exact".into()
                            },
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.summary_latex,
                            approx_f64: None,
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: mathra_core::proof_expr_to_latex(&block.expression),
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_piecewise_str(&block.expression) {
                    match eval_piecewise_str(&block.expression, &env) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.summary_latex,
                            approx_f64: res.visual.eval_point.as_ref().map(|(_, y, _, _)| *y),
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: mathra_core::piecewise_expr_to_latex(&block.expression),
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_conditional_str(&block.expression) {
                    match eval_conditional_str(&block.expression, &env) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: res.answer_values.iter().all(ExactValue::is_exact),
                            status: if res.answer_values.iter().all(ExactValue::is_exact) {
                                "ready_exact".into()
                            } else {
                                "ready_decimal".into()
                            },
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.summary_latex,
                            approx_f64: res
                                .answer_values
                                .first()
                                .filter(|_| res.answer_values.len() == 1)
                                .map(ExactValue::to_f64),
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: mathra_core::conditional_expr_to_latex(&block.expression),
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_ellipsis_series_str(&block.expression) {
                    match eval_ellipsis_series_str(&block.expression, &env) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: res.answer.is_exact(),
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.summary_latex,
                            approx_f64: Some(res.answer.to_f64()),
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: mathra_core::ellipsis_series_to_latex(&block.expression),
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_human_direct_expr_str(&block.expression) {
                    match eval_human_direct_expr_str(&block.expression) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.summary_latex,
                            approx_f64: None,
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_radix_expr_str(&block.expression) {
                    match eval_radix_expr_str(&block.expression) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: res.expr_latex,
                            interactive_latex: String::new(),
                            display: res.display,
                            latex: res.latex,
                            approx_f64: Some(res.value as f64),
                            error: None,
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_unit_expr_str(&block.expression, &env) {
                    let pretty_expr = block.expression.replace('*', r" \cdot ");
                    match eval_unit_expr_str(&block.expression, &env) {
                        Ok(res) => {
                            let full_display = match &res.alt_note {
                                Some(note) => format!("{} ({note})", res.display),
                                None => res.display.clone(),
                            };
                            EvalDto {
                                ok: true,
                                exact: true,
                                status: "ready_exact".into(),
                                is_matrix: false,
                                is_system: false,
                                expr_latex: pretty_expr,
                                interactive_latex: String::new(),
                                display: full_display,
                                latex: res.latex,
                                approx_f64: Some(res.approx_f64),
                                error: None,
                                subterms: Vec::new(),
                                atoms: BTreeMap::new(),
                            }
                        }
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex: pretty_expr,
                            interactive_latex: String::new(),
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e),
                            subterms: Vec::new(),
                            atoms: BTreeMap::new(),
                        },
                    }
                } else if is_calculus_str(&block.expression) {
                    match eval_calculus_str(&block.expression, &env) {
                        Ok(res) => EvalDto {
                            ok: true,
                            exact: res.is_exact,
                            status: if res.is_exact {
                                "ready_exact".into()
                            } else {
                                "ready_decimal".into()
                            },
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: res.display,
                            latex: res.latex,
                            approx_f64: None,
                            error: None,
                            subterms,
                            atoms,
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms,
                            atoms,
                        },
                    }
                } else if is_ode_str(&block.expression) {
                    match solve_ode_rk4(&block.expression, &env) {
                        Ok(ode) => EvalDto {
                            ok: true,
                            exact: false,
                            status: "ready_decimal".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: ode.display,
                            latex: ode.latex,
                            approx_f64: Some(ode.y_end),
                            error: None,
                            subterms,
                            atoms,
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms,
                            atoms,
                        },
                    }
                } else if is_inequality_str(&block.expression) {
                    match solve_inequality_str(&block.expression, &env) {
                        Ok(sol) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: sol.display,
                            latex: sol.latex,
                            approx_f64: None,
                            error: None,
                            subterms,
                            atoms,
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms,
                            atoms,
                        },
                    }
                } else if is_system_str(&block.expression) {
                    match solve_system_str(&block.expression, &env) {
                        Ok(sol) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: true,
                            expr_latex,
                            interactive_latex,
                            display: sol.display_summary(),
                            latex: sol.to_latex(),
                            approx_f64: None,
                            error: None,
                            subterms,
                            atoms,
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: true,
                            expr_latex,
                            interactive_latex,
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms,
                            atoms,
                        },
                    }
                } else if is_conic_equation_str(&block.expression) {
                    match analyze_conic_str(&block.expression) {
                        Ok(conic) => EvalDto {
                            ok: true,
                            exact: true,
                            status: "ready_exact".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: conic.display_summary,
                            latex: conic.standard_latex,
                            approx_f64: None,
                            error: None,
                            subterms,
                            atoms,
                        },
                        Err(e) => EvalDto {
                            ok: false,
                            exact: false,
                            status: "error".into(),
                            is_matrix: false,
                            is_system: false,
                            expr_latex,
                            interactive_latex,
                            display: String::new(),
                            latex: String::new(),
                            approx_f64: None,
                            error: Some(e.to_string()),
                            subterms,
                            atoms,
                        },
                    }
                } else if is_equation_str(&block.expression) {
                    match solve_equation_str(&block.expression, &env) {
                        Ok(outcome) => {
                            let is_multi_var =
                                matches!(outcome, EquationOutcome::LinearRelation { .. });
                            let exact = outcome.is_exact();
                            EvalDto {
                                ok: true,
                                exact,
                                status: if is_multi_var {
                                    "multi_var".into()
                                } else if exact {
                                    "ready_exact".into()
                                } else {
                                    "ready_decimal".into()
                                },
                                is_matrix: false,
                                is_system: false,
                                expr_latex,
                                interactive_latex,
                                display: outcome.display_summary(),
                                latex: outcome.to_latex(),
                                approx_f64: None,
                                error: None,
                                subterms,
                                atoms,
                            }
                        }
                        Err(e) => {
                            let status = if matches!(e, MathError::IncompleteExpression) {
                                "incomplete".into()
                            } else {
                                "error".into()
                            };
                            EvalDto {
                                ok: false,
                                exact: false,
                                status,
                                is_matrix: false,
                                is_system: false,
                                expr_latex,
                                interactive_latex,
                                display: String::new(),
                                latex: String::new(),
                                approx_f64: None,
                                error: Some(e.to_string()),
                                subterms,
                                atoms,
                            }
                        }
                    }
                } else {
                    match map.get(&block.id) {
                        Some(Ok(v)) => {
                            let exact = v.is_exact();
                            EvalDto {
                                ok: true,
                                exact,
                                status: if exact {
                                    "ready_exact".into()
                                } else {
                                    "ready_decimal".into()
                                },
                                is_matrix: v.matrix_dims().is_some(),
                                is_system: false,
                                expr_latex,
                                interactive_latex,
                                display: v.to_string(),
                                latex: v.to_latex(),
                                approx_f64: v.matrix_dims().is_none().then(|| v.to_f64()),
                                error: None,
                                subterms,
                                atoms,
                            }
                        }
                        Some(Err(e)) => {
                            let is_fn_x = matches!(&e, MathError::UndefinedVariable(v) if v == "x")
                                && parse_expr(&block.expression).is_ok_and(|ast| {
                                    let unbound: Vec<String> = ast
                                        .referenced_vars()
                                        .into_iter()
                                        .filter(|v| !env.contains_key(v) && v != "pi" && v != "e")
                                        .collect();
                                    unbound.len() == 1 && unbound[0] == "x"
                                });
                            if is_fn_x {
                                EvalDto {
                                    ok: true,
                                    exact: true,
                                    status: "function_x".into(),
                                    is_matrix: false,
                                    is_system: false,
                                    expr_latex,
                                    interactive_latex,
                                    display: "Fungsi f(x)".into(),
                                    latex: String::new(),
                                    approx_f64: None,
                                    error: None,
                                    subterms,
                                    atoms,
                                }
                            } else {
                                let status = if matches!(e, MathError::IncompleteExpression) {
                                    "incomplete".into()
                                } else {
                                    "error".into()
                                };
                                EvalDto {
                                    ok: false,
                                    exact: false,
                                    status,
                                    is_matrix: false,
                                    is_system: false,
                                    expr_latex,
                                    interactive_latex,
                                    display: String::new(),
                                    latex: String::new(),
                                    approx_f64: None,
                                    error: Some(e.to_string()),
                                    subterms,
                                    atoms,
                                }
                            }
                        }
                        None => continue,
                    }
                };
                evaluations.insert(block.id.clone(), dto);
            }
        }
        Err(e) => {
            board_error = Some(e.to_string());
        }
    }

    BoardSnapshot {
        blocks: current.blocks.clone(),
        evaluations,
        board_error,
        can_undo: history.can_undo(),
        can_redo: history.can_redo(),
        angle_unit: current.angle_unit,
    }
}

fn extract_exact_env(history: &BoardHistory) -> BTreeMap<String, ExactValue> {
    let mut env = BTreeMap::new();
    let current = history.current();
    if let Ok(evals) = current.evaluate_all() {
        for block in &current.blocks {
            if block.on_board
                && let Some(label) = &block.label
                && !label.is_empty()
                && let Some(Ok(val)) = evals.get(&block.id)
            {
                env.insert(label.clone(), val.clone());
            }
        }
    }
    env
}

pub(crate) fn extract_f64_env(history: &BoardHistory) -> BTreeMap<String, f64> {
    let mut env = BTreeMap::new();
    let current = history.current();
    if let Ok(evals) = current.evaluate_all() {
        for block in &current.blocks {
            if let Some(label) = &block.label
                && !label.is_empty()
                && let Some(Ok(val)) = evals.get(&block.id)
            {
                let f = val.to_f64();
                if f.is_finite() {
                    env.insert(label.clone(), f);
                }
            }
        }
    }
    env
}

#[tauri::command]
fn get_board_snapshot(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let history = state.history.lock().map_err(|e| e.to_string())?;
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn upsert_board_block(
    state: State<'_, AppState>,
    block: MathBlock,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.commit(|b| b.upsert_block(block));
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn remove_board_block(state: State<'_, AppState>, id: String) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.commit(|b| {
        b.remove_block(&id);
    });
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn clear_board(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    if !history.current().blocks.is_empty() {
        history.commit(|b| {
            b.clear_blocks();
        });
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn move_board_block(
    state: State<'_, AppState>,
    id: String,
    x: f64,
    y: f64,
    on_board: bool,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.commit(|b| {
        b.move_block(&id, x, y, on_board);
    });
    Ok(build_snapshot(&history))
}

fn parse_binary_op(op: &str) -> Result<BinaryOp, String> {
    match op {
        "add" | "+" => Ok(BinaryOp::Add),
        "sub" | "-" => Ok(BinaryOp::Sub),
        "mul" | "*" => Ok(BinaryOp::Mul),
        "div" | "/" => Ok(BinaryOp::Div),
        "pow" | "^" => Ok(BinaryOp::Pow),
        _ => Err(format!("Operator tidak dikenal: `{op}`")),
    }
}

#[tauri::command]
fn merge_board_system(
    state: State<'_, AppState>,
    source_id: String,
    target_id: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut merge_err: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.merge_as_system(&source_id, &target_id) {
            merge_err = Some(e.to_string());
        }
    });
    if let Some(err) = merge_err {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn merge_board_blocks(
    state: State<'_, AppState>,
    source_id: String,
    target_id: String,
    op: String,
) -> Result<BoardSnapshot, String> {
    let is_eq = op.trim().eq_ignore_ascii_case("eq") || op.trim() == "=";
    let bin_op = if is_eq {
        None
    } else {
        Some(parse_binary_op(&op)?)
    };
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut merge_err: Option<String> = None;
    history.commit(|b| {
        let res = if let Some(bop) = bin_op {
            b.merge_blocks(&source_id, &target_id, bop)
        } else {
            b.merge_blocks_as_equation(&source_id, &target_id)
        };
        if let Err(e) = res {
            merge_err = Some(e.to_string());
        }
    });
    if let Some(err) = merge_err {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

fn parse_card_transform(kind: &str) -> Result<CardTransform, String> {
    match kind {
        "sqrt" => Ok(CardTransform::Sqrt),
        "square" => Ok(CardTransform::Square),
        "cube" => Ok(CardTransform::Cube),
        "abs" => Ok(CardTransform::Abs),
        "reciprocal" => Ok(CardTransform::Reciprocal),
        "negate" => Ok(CardTransform::Negate),
        "percent" => Ok(CardTransform::Percent),
        "sin" => Ok(CardTransform::Sin),
        "cos" => Ok(CardTransform::Cos),
        "tan" => Ok(CardTransform::Tan),
        "asin" => Ok(CardTransform::Asin),
        "acos" => Ok(CardTransform::Acos),
        "atan" => Ok(CardTransform::Atan),
        "ln" => Ok(CardTransform::Ln),
        "log" | "log10" => Ok(CardTransform::Log10),
        "exp" => Ok(CardTransform::Exp),
        _ => Err(format!("Transformasi tidak dikenal: `{kind}`")),
    }
}

#[tauri::command]
fn transform_board_block(
    state: State<'_, AppState>,
    id: String,
    transform: String,
    path: Option<String>,
) -> Result<BoardSnapshot, String> {
    let tf = parse_card_transform(&transform)?;
    let path_str = path.unwrap_or_default();
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut err_out: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.transform_block_at_path(&id, &path_str, tf) {
            err_out = Some(e.to_string());
        }
    });
    if let Some(err) = err_out {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn replace_block_atom(
    state: State<'_, AppState>,
    id: String,
    path: String,
    replacement: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut err_out: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.replace_block_at_path(&id, &path, &replacement) {
            err_out = Some(e.to_string());
        }
    });
    if let Some(err) = err_out {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn apply_matrix_op(
    state: State<'_, AppState>,
    id: String,
    op: String,
) -> Result<BoardSnapshot, String> {
    let fn_name = match op.as_str() {
        "det" | "transpose" | "inv" => op.as_str(),
        _ => return Err(format!("Operasi matriks tidak dikenal: `{op}`")),
    };
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut err_out: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.apply_matrix_function(&id, fn_name) {
            err_out = Some(e.to_string());
        }
    });
    if let Some(err) = err_out {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn split_board_block(
    state: State<'_, AppState>,
    id: String,
    new_id: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut split_err: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.split_block(&id, new_id) {
            split_err = Some(e.to_string());
        }
    });
    if let Some(err) = split_err {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn attach_block_unit(
    state: State<'_, AppState>,
    id: String,
    unit_key: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let mut err_out: Option<String> = None;
    history.commit(|b| {
        if let Some(blk) = b.blocks.iter_mut().find(|blk| blk.id == id) {
            match attach_unit_to_expr(&blk.expression, &unit_key) {
                Ok(next_expr) => {
                    blk.history_trail.push(format!("satuan: {unit_key}"));
                    blk.expression = next_expr;
                }
                Err(e) => err_out = Some(e),
            }
        } else {
            err_out = Some("Kartu tidak ditemukan".into());
        }
    });
    if let Some(err) = err_out {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn generate_answer_block(
    state: State<'_, AppState>,
    source_id: String,
    new_id: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    let env = extract_exact_env(&history);
    if let Some(src) = history.current().blocks.iter().find(|b| b.id == source_id).cloned()
        && is_unit_expr_str(&src.expression, &env)
    {
        let out = eval_unit_expr_str(&src.expression, &env)?;
        let trail_note = match &out.alt_note {
            Some(n) => format!("{} ({n})", src.expression),
            None => src.expression.clone(),
        };
        history.commit(|b| {
            b.upsert_block(MathBlock {
                id: new_id,
                x: src.x + 3.6,
                y: src.y,
                label: None,
                expression: out.latex.clone(),
                history_trail: vec![trail_note],
                on_board: true,
                is_answer: true,
                ..Default::default()
            });
        });
        return Ok(build_snapshot(&history));
    }
    let mut gen_err: Option<String> = None;
    history.commit(|b| {
        if let Err(e) = b.generate_answer_block(&source_id, new_id) {
            gen_err = Some(e.to_string());
        }
    });
    if let Some(err) = gen_err {
        return Err(err);
    }
    Ok(build_snapshot(&history))
}

#[derive(Serialize)]
struct BlockActionsDto {
    can_split: bool,
    is_equation: bool,
    porogapit_pair: Option<(String, String)>,
    mul_pair: Option<(String, String)>,
    has_x_var: bool,
}

#[tauri::command]
fn inspect_block_actions(expression: String) -> BlockActionsDto {
    let is_sys = is_system_str(&expression);
    let is_calc = is_calculus_str(&expression);
    let is_ode = is_ode_str(&expression);
    let is_ineq = is_inequality_str(&expression);
    let is_eq = is_equation_str(&expression);
    let can_split = if is_sys || is_eq {
        true
    } else if is_calc || is_ode || is_ineq {
        false
    } else {
        split_expr_str(&expression).ok().flatten().is_some()
    };
    let pair = if is_sys || is_eq || is_calc || is_ode || is_ineq {
        None
    } else {
        extract_integer_binary_pair(&expression)
    };
    let porogapit_pair = match &pair {
        Some((a, BinaryOp::Div, b)) => Some((a.clone(), b.clone())),
        _ => None,
    };
    let mul_pair = match &pair {
        Some((a, BinaryOp::Mul, b)) => Some((a.clone(), b.clone())),
        _ => None,
    };
    let has_x_var = !is_sys
        && !is_eq
        && !is_calc
        && !is_ode
        && !is_ineq
        && parse_expr(&expression)
            .map(|ast| ast.referenced_vars().contains("x"))
            .unwrap_or(false);

    BlockActionsDto {
        can_split,
        is_equation: is_eq,
        porogapit_pair,
        mul_pair,
        has_x_var,
    }
}

#[derive(Serialize)]
struct EquationStepsDto {
    summary: String,
    summary_latex: String,
    steps: Vec<LinearStep>,
}

#[tauri::command]
fn solve_equation_card(
    state: State<'_, AppState>,
    expression: String,
) -> Result<EquationStepsDto, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_exact_env(&history), history.current().angle_unit)
    };

    let outcome = with_angle_unit(unit, || solve_equation_str(&expression, &env))
        .map_err(|e| e.to_string())?;
    let steps = outcome.steps().map(|s| s.to_vec()).unwrap_or_default();
    Ok(EquationStepsDto {
        summary: outcome.display_summary(),
        summary_latex: outcome.to_latex(),
        steps,
    })
}

#[derive(Serialize)]
struct UnitVisualDto {
    display: String,
    latex: String,
    approx_f64: f64,
    alt_note: Option<String>,
    dim_kind: String,
    output_unit_key: String,
    output_unit_symbol: String,
    source_units: Vec<String>,
    available_units: Vec<String>,
    term_factors: Vec<mathra_core::units::UnitTermFactor>,
    quantity_label: Option<String>,
    steps: Vec<(String, String)>,
}

#[tauri::command]
fn evaluate_unit_visual(
    state: State<'_, AppState>,
    expression: String,
    target_unit: Option<String>,
) -> Result<UnitVisualDto, String> {
    let env = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        extract_exact_env(&history)
    };
    let out = eval_unit_expr_with_target(&expression, &env, target_unit.as_deref())?;
    Ok(UnitVisualDto {
        display: out.display,
        latex: out.latex,
        approx_f64: out.approx_f64,
        alt_note: out.alt_note,
        dim_kind: out.dim_kind,
        output_unit_key: out.output_unit_key,
        output_unit_symbol: out.output_unit_symbol,
        source_units: out.source_units,
        available_units: out.available_units,
        term_factors: out.term_factors,
        quantity_label: out.quantity_label,
        steps: out.steps,
    })
}

#[tauri::command]
fn list_block_methods(
    state: State<'_, AppState>,
    expression: String,
) -> Result<Vec<MethodInfo>, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_exact_env(&history), history.current().angle_unit)
    };
    if is_unit_expr_str(&expression, &env) {
        return Ok(vec![MethodInfo {
            id: "unit_steps".into(),
            title: "Konversi & hitung satuan".into(),
            subtitle: "Samakan dimensi SI secara eksak".into(),
        }]);
    }
    Ok(with_angle_unit(unit, || available_methods(&expression, &env)))
}

#[tauri::command]
fn generate_block_steps(
    state: State<'_, AppState>,
    expression: String,
    method_id: String,
) -> Result<MethodStepsOutput, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_exact_env(&history), history.current().angle_unit)
    };
    if method_id == "unit_steps" && is_unit_expr_str(&expression, &env) {
        let out = eval_unit_expr_str(&expression, &env)?;
        let total = out.steps.len();
        let steps = out
            .steps
            .iter()
            .enumerate()
            .map(|(i, (desc, tex))| LinearStep {
                kind: if i == 0 {
                    mathra_core::steps::LinearStepKind::Initial
                } else if i + 1 == total {
                    mathra_core::steps::LinearStepKind::Conclude
                } else {
                    mathra_core::steps::LinearStepKind::CombineLikeTerms
                },
                description: desc.clone(),
                left_latex: tex.clone(),
                right_latex: tex.clone(),
                sub_steps: Vec::new(),
            })
            .collect();
        let summary_latex = match &out.alt_note {
            Some(n) => format!("{} \\quad \\text{{({n})}}", out.latex),
            None => out.latex.clone(),
        };
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Konversi & Hitung Satuan".into(),
            summary_latex,
            steps,
        });
    }
    with_angle_unit(unit, || generate_steps_by_method(&expression, &method_id, &env))
        .map_err(|e| e.to_string())
}

#[tauri::command]
fn set_angle_unit(state: State<'_, AppState>, unit: AngleUnit) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    if history.current().angle_unit != unit {
        history.commit(|b| b.angle_unit = unit);
    }
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn undo_board(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.undo();
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn redo_board(state: State<'_, AppState>) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.redo();
    Ok(build_snapshot(&history))
}

#[tauri::command]
fn export_mathra_json(state: State<'_, AppState>) -> Result<String, String> {
    let history = state.history.lock().map_err(|e| e.to_string())?;
    history.current().to_mathra_json().map_err(|e| e.to_string())
}

#[tauri::command]
fn import_mathra_json(
    state: State<'_, AppState>,
    json: String,
) -> Result<BoardSnapshot, String> {
    let loaded = BoardState::from_mathra_json(&json).map_err(|e| e.to_string())?;
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
    history.commit(|b| *b = loaded);
    Ok(build_snapshot(&history))
}

/// Samples all visible curves into a single raw little-endian binary payload for zero-JSON 60fps IPC.
///
/// Binary layout:
/// - `u32`: `curve_count`
/// - `curve_count * 2 * u32`: `(start_float_idx, end_float_idx)` per curve
/// - `N * f32`: flat interleaved `[x0, y0, x1, y1, ...]` with `[NaN, NaN]` segment/curve breaks
#[tauri::command]
fn sample_curves_binary(
    state: State<'_, AppState>,
    expressions: Vec<String>,
    x_min: f64,
    x_max: f64,
    y_min: f64,
    y_max: f64,
    width_px: f64,
    height_px: f64,
    params: Option<BTreeMap<String, f64>>,
) -> Result<Response, String> {
    let (mut env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_f64_env(&history), history.current().angle_unit)
    };
    if let Some(extra) = params {
        for (k, v) in extra {
            if v.is_finite() {
                env.insert(k, v);
            }
        }
    }

    let viewport = Viewport::new(x_min, x_max, y_min, y_max, width_px, height_px);
    let cfg = SamplingConfig::default();

    let mut buffer: Vec<f32> = Vec::new();
    let mut full_ranges = vec![(0u32, 0u32); expressions.len()];

    with_angle_unit(unit, || {
        for (idx, src) in expressions.iter().enumerate() {
            let trimmed = src.trim();
            if trimmed.is_empty() {
                continue;
            }
            let pts = if let Some((rhs, domain)) = split_domain_restricted_graph_expr(trimmed) {
                sample_domain_restricted_curve_f64(&rhs, &domain, "x", &env, &viewport, &cfg)
            } else if let Ok(ParsedGraphExpr::Explicit { rhs }) = parse_graph_expr_2d(trimmed) {
                sample_curve_f64(&rhs, "x", &env, &viewport, &cfg)
            } else {
                continue;
            };
            if !buffer.is_empty() {
                buffer.push(f32::NAN);
                buffer.push(f32::NAN);
            }
            let start = buffer.len() as u32;
            buffer.extend(pts.into_iter().map(|v| v as f32));
            let end = buffer.len() as u32;
            full_ranges[idx] = (start, end);
        }
    });

    let header_bytes = 4 + full_ranges.len() * 8;
    let body_bytes = buffer.len() * 4;
    let mut bytes = Vec::with_capacity(header_bytes + body_bytes);

    bytes.extend_from_slice(&(full_ranges.len() as u32).to_le_bytes());
    for (start, end) in full_ranges {
        bytes.extend_from_slice(&start.to_le_bytes());
        bytes.extend_from_slice(&end.to_le_bytes());
    }
    for v in buffer {
        bytes.extend_from_slice(&v.to_le_bytes());
    }

    Ok(Response::new(bytes))
}

#[derive(Serialize)]
struct GridAndRootsDto {
    x_grid: GridTicks,
    y_grid: GridTicks,
    roots: Vec<(f64, f64)>,
    intersections: Vec<(f64, f64)>,
    y_intercepts: Vec<(f64, f64)>,
}

#[tauri::command]
fn compute_grid_and_roots(
    state: State<'_, AppState>,
    expressions: Vec<String>,
    x_min: f64,
    x_max: f64,
    y_min: f64,
    y_max: f64,
    params: Option<BTreeMap<String, f64>>,
) -> Result<GridAndRootsDto, String> {
    let (mut env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_f64_env(&history), history.current().angle_unit)
    };
    if let Some(extra) = params {
        for (k, v) in extra {
            if v.is_finite() {
                env.insert(k, v);
            }
        }
    }

    let x_grid = compute_grid_ticks(x_min, x_max, 10);
    let y_grid = compute_grid_ticks(y_min, y_max, 8);

    let mut parsed = Vec::new();
    for src in &expressions {
        if let Ok(ParsedGraphExpr::Explicit { rhs }) = parse_graph_expr_2d(src.trim()) {
            parsed.push(rhs);
        }
    }

    let (roots, intersections, y_intercepts) = with_angle_unit(unit, || {
        let mut r = Vec::new();
        let mut y_int = Vec::new();
        let zero_visible = x_min <= 0.0 && 0.0 <= x_max;
        for ast in &parsed {
            for rx in find_roots(ast, "x", &env, x_min, x_max, 256) {
                r.push((rx, 0.0));
            }
            if zero_visible {
                let y0 = ast.eval_f64("x", 0.0, &env);
                if y0.is_finite() && y0 >= y_min && y0 <= y_max {
                    y_int.push((0.0, y0));
                }
            }
        }
        let mut inter = Vec::new();
        if parsed.len() >= 2 {
            for i in 0..parsed.len() {
                for j in (i + 1)..parsed.len() {
                    inter.extend(find_intersections(
                        &parsed[i],
                        &parsed[j],
                        "x",
                        &env,
                        x_min,
                        x_max,
                        256,
                    ));
                }
            }
        }
        (r, inter, y_int)
    });

    Ok(GridAndRootsDto {
        x_grid,
        y_grid,
        roots,
        intersections,
        y_intercepts,
    })
}

/// Extracts all free parameter names (excluding `x`, `y`, and built-in constants) from curve expressions.
#[tauri::command]
fn list_curve_parameters(expressions: Vec<String>) -> Vec<String> {
    extract_graph_parameters(&expressions)
}

#[derive(Serialize)]
struct GeometryHudDto {
    dx_latex: String,
    dy_latex: String,
    distance_latex: String,
    distance_f64: f64,
    slope_latex: String,
    midpoint_latex: String,
    line_latex: String,
    line_plain: String,
    angle_deg: f64,
    mag_a_latex: String,
    mag_b_latex: String,
    mag_r_latex: String,
    resultant_x: f64,
    resultant_y: f64,
    resultant_latex: String,
    diff_x: f64,
    diff_y: f64,
    diff_latex: String,
    mag_diff_latex: String,
    dot_latex: String,
    cross_z_latex: String,
    vec_angle_deg: Option<f64>,
    proj_x: Option<f64>,
    proj_y: Option<f64>,
    proj_latex: Option<String>,
}

fn f64_to_clean_exact(v: f64) -> Result<ExactValue, String> {
    // Snap to 2 decimal places for exact interactive grid/drag readouts.
    let s = format!("{v:.2}");
    ExactValue::from_decimal_str(&s).map_err(|e| e.to_string())
}

#[tauri::command]
fn analyze_points_and_vectors(
    ax: f64,
    ay: f64,
    bx: f64,
    by: f64,
) -> Result<GeometryHudDto, String> {
    let eax = f64_to_clean_exact(ax)?;
    let eay = f64_to_clean_exact(ay)?;
    let ebx = f64_to_clean_exact(bx)?;
    let eby = f64_to_clean_exact(by)?;

    let p_a = Point2D::new(eax.clone(), eay.clone());
    let p_b = Point2D::new(ebx.clone(), eby.clone());
    let seg = analyze_segment(&p_a, &p_b).map_err(|e| e.to_string())?;

    let slope_latex = match &seg.slope {
        Slope::Finite(m) => m.to_latex(),
        Slope::Vertical => r"\infty\ (\text{vertikal})".to_string(),
    };

    let (line_latex, line_plain) = match &seg.line_equation {
        Some(LineEquation::SlopeIntercept { slope, intercept }) => {
            if slope.is_zero() {
                (
                    format!("y = {}", intercept.to_latex()),
                    format!("y = {intercept}"),
                )
            } else if intercept.is_zero() {
                (
                    format!("y = {}x", slope.to_latex()),
                    format!("y = ({slope})*x"),
                )
            } else if intercept.is_negative() {
                let abs_c = intercept.abs();
                (
                    format!("y = {}x - {}", slope.to_latex(), abs_c.to_latex()),
                    format!("y = ({slope})*x - {abs_c}"),
                )
            } else {
                (
                    format!("y = {}x + {}", slope.to_latex(), intercept.to_latex()),
                    format!("y = ({slope})*x + {intercept}"),
                )
            }
        }
        Some(LineEquation::Vertical { x }) => {
            (format!("x = {}", x.to_latex()), format!("x = {x}"))
        }
        None => (r"\text{Titik berimpit}".to_string(), String::new()),
    };

    let va = Vec2D::new(eax, eay);
    let vb = Vec2D::new(ebx, eby);
    let vr = va.add(&vb).map_err(|e| e.to_string())?;
    let vd = va.sub(&vb).map_err(|e| e.to_string())?;
    let mag_a = va.magnitude_exact().map_err(|e| e.to_string())?;
    let mag_b = vb.magnitude_exact().map_err(|e| e.to_string())?;
    let mag_r = vr.magnitude_exact().map_err(|e| e.to_string())?;
    let mag_d = vd.magnitude_exact().map_err(|e| e.to_string())?;
    let dot = va.dot(&vb).map_err(|e| e.to_string())?;
    let cross_z = va.cross_z(&vb).map_err(|e| e.to_string())?;
    let vec_angle_deg = va.angle_between_deg(&vb).ok();
    let (proj_x, proj_y, proj_latex) = match va.project_onto(&vb) {
        Ok(p) => (
            Some(p.x.to_f64()),
            Some(p.y.to_f64()),
            Some(format!("\\left({},\\ {}\\right)", p.x.to_latex(), p.y.to_latex())),
        ),
        Err(_) => (None, None, None),
    };

    Ok(GeometryHudDto {
        dx_latex: seg.dx.to_latex(),
        dy_latex: seg.dy.to_latex(),
        distance_latex: seg.distance_exact.to_latex(),
        distance_f64: seg.distance_f64,
        slope_latex,
        midpoint_latex: format!("\\left({},\\ {}\\right)", seg.midpoint.x.to_latex(), seg.midpoint.y.to_latex()),
        line_latex,
        line_plain,
        angle_deg: seg.angle_deg,
        mag_a_latex: mag_a.to_latex(),
        mag_b_latex: mag_b.to_latex(),
        mag_r_latex: mag_r.to_latex(),
        resultant_x: vr.x.to_f64(),
        resultant_y: vr.y.to_f64(),
        resultant_latex: format!("\\left({},\\ {}\\right)", vr.x.to_latex(), vr.y.to_latex()),
        diff_x: vd.x.to_f64(),
        diff_y: vd.y.to_f64(),
        diff_latex: format!("\\left({},\\ {}\\right)", vd.x.to_latex(), vd.y.to_latex()),
        mag_diff_latex: mag_d.to_latex(),
        dot_latex: dot.to_latex(),
        cross_z_latex: cross_z.to_latex(),
        vec_angle_deg,
        proj_x,
        proj_y,
        proj_latex,
    })
}

#[derive(Serialize)]
struct PorogapitResponse {
    trace: PorogapitTrace,
    formatted_quotient: String,
}

#[tauri::command]
fn compute_porogapit(
    dividend: String,
    divisor: String,
    decimals: usize,
) -> Result<PorogapitResponse, String> {
    let a = IBig::from_str(dividend.trim()).map_err(|_| "Bilangan yang dibagi harus bilangan bulat".to_string())?;
    let b = IBig::from_str(divisor.trim()).map_err(|_| "Pembagi harus bilangan bulat".to_string())?;
    let trace = generate_porogapit(&a, &b, decimals).map_err(|e| e.to_string())?;
    let formatted_quotient = trace.formatted_quotient();
    Ok(PorogapitResponse {
        trace,
        formatted_quotient,
    })
}

#[tauri::command]
fn compute_column_mul(a: String, b: String) -> Result<ColumnMulTrace, String> {
    let ia = IBig::from_str(a.trim()).map_err(|_| "Input pertama harus bilangan bulat".to_string())?;
    let ib = IBig::from_str(b.trim()).map_err(|_| "Input kedua harus bilangan bulat".to_string())?;
    Ok(generate_column_multiplication(&ia, &ib))
}

fn parse_rbig_coeff(input: &str) -> Result<RBig, String> {
    let val = mathra_core::eval_str(input.trim()).map_err(|e| e.to_string())?;
    match val {
        ExactValue::Rational(r) => Ok(r),
        _ => Err(format!("Koefisien harus bilangan rasional: `{input}`")),
    }
}

#[tauri::command]
fn solve_linear_steps(
    var: String,
    a: String,
    b: String,
    c: String,
    d: String,
) -> Result<LinearEquationTrace, String> {
    let var_name = if var.trim().is_empty() { "x" } else { var.trim() };
    let ra = parse_rbig_coeff(&a)?;
    let rb = parse_rbig_coeff(&b)?;
    let rc = parse_rbig_coeff(&c)?;
    let rd = parse_rbig_coeff(&d)?;
    Ok(solve_linear_equation(var_name, &ra, &rb, &rc, &rd))
}

#[derive(Serialize)]
struct StatsResponse {
    summary: StatsSummary,
    histogram: Vec<HistogramBin>,
}

#[tauri::command]
fn compute_statistics(values: Vec<f64>, bins: Option<usize>) -> Result<StatsResponse, String> {
    let summary = summarize(&values).map_err(|e| e.to_string())?;
    let histogram = build_histogram(&values, bins).map_err(|e| e.to_string())?;
    Ok(StatsResponse { summary, histogram })
}

#[tauri::command]
fn compute_regression(
    points: Vec<(f64, f64)>,
    degree: usize,
) -> Result<RegressionResult, String> {
    polynomial_regression(&points, degree).map_err(|e| e.to_string())
}

#[tauri::command]
fn compute_t_test(values: Vec<f64>, mu0: f64) -> Result<TTestResult, String> {
    one_sample_t_test(&values, mu0).map_err(|e| e.to_string())
}

#[tauri::command]
fn compute_normal_prob(
    mean: f64,
    std_dev: f64,
    mode: String,
    x1: f64,
    x2: Option<f64>,
) -> Result<NormalProbResult, String> {
    compute_normal_probability(mean, std_dev, &mode, x1, x2).map_err(|e| e.to_string())
}

#[tauri::command]
fn load_starter_examples(state: State<'_, AppState>) -> BoardSnapshot {
    let mut history = state.history.lock().expect("board history lock");
    history.commit(|board| {
        for blk in AppState::starter_blocks() {
            board.upsert_block(blk);
        }
    });
    build_snapshot(&history)
}

#[cfg(target_os = "linux")]
fn run_clipboard_cmd_with_timeout(
    bin: &str,
    args: &[&str],
    input: Option<&[u8]>,
    timeout_ms: u64,
) -> Option<Vec<u8>> {
    use std::io::{Read, Write};
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};

    let mut cmd = Command::new(bin);
    cmd.args(args).stderr(Stdio::null());
    if input.is_some() {
        cmd.stdin(Stdio::piped()).stdout(Stdio::null());
    } else {
        cmd.stdin(Stdio::null()).stdout(Stdio::piped());
    }

    let mut child = cmd.spawn().ok()?;
    if let Some(bytes) = input {
        if let Some(mut stdin) = child.stdin.take() {
            let _ = stdin.write_all(bytes);
        }
    }

    let stdout_handle = child.stdout.take().map(|mut out| {
        std::thread::spawn(move || {
            let mut buf = Vec::new();
            let _ = out.read_to_end(&mut buf);
            buf
        })
    });

    let deadline = Instant::now() + Duration::from_millis(timeout_ms);
    loop {
        match child.try_wait() {
            Ok(Some(status)) => {
                if !status.success() {
                    return None;
                }
                if input.is_some() {
                    return Some(Vec::new());
                }
                return Some(
                    stdout_handle
                        .and_then(|h| h.join().ok())
                        .unwrap_or_default(),
                );
            }
            Ok(None) => {
                if Instant::now() >= deadline {
                    // For wl-copy/xclip write mode, holding clipboard in background is normal.
                    if input.is_some() {
                        return Some(Vec::new());
                    }
                    let _ = child.kill();
                    let _ = child.wait();
                    return None;
                }
                std::thread::sleep(Duration::from_millis(10));
            }
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
}

#[tauri::command]
async fn read_system_clipboard() -> Result<String, String> {
    #[cfg(target_os = "linux")]
    {
        let res = tauri::async_runtime::spawn_blocking(|| {
            let candidates: &[(&str, &[&str])] = &[
                ("wl-paste", &["--no-newline"]),
                ("xclip", &["-o", "-selection", "clipboard"]),
                ("xsel", &["--clipboard", "--output"]),
            ];
            for (bin, args) in candidates {
                if let Some(bytes) = run_clipboard_cmd_with_timeout(bin, args, None, 700) {
                    let text = String::from_utf8_lossy(&bytes).to_string();
                    if !text.trim().is_empty() {
                        return Ok(text);
                    }
                }
            }
            Err("clipboard_unavailable".to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
        return res;
    }
    #[cfg(not(target_os = "linux"))]
    {
        Err("clipboard_unavailable".into())
    }
}

#[tauri::command]
async fn write_system_clipboard(text: String) -> Result<(), String> {
    #[cfg(target_os = "linux")]
    {
        let res = tauri::async_runtime::spawn_blocking(move || {
            let candidates: &[(&str, &[&str])] = &[
                ("wl-copy", &[]),
                ("xclip", &["-selection", "clipboard"]),
                ("xsel", &["--clipboard", "--input"]),
            ];
            for (bin, args) in candidates {
                if run_clipboard_cmd_with_timeout(bin, args, Some(text.as_bytes()), 500).is_some() {
                    return Ok(());
                }
            }
            Err("clipboard_unavailable".to_string())
        })
        .await
        .map_err(|e| e.to_string())?;
        return res;
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = text;
        Err("clipboard_unavailable".into())
    }
}

fn sanitize_export_filename(raw: &str, default_ext: &str) -> String {
    let base = raw
        .trim()
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("mathra-export");
    let mut cleaned: String = base
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') {
                c
            } else {
                '-'
            }
        })
        .collect();
    while cleaned.contains("..") {
        cleaned = cleaned.replace("..", ".");
    }
    cleaned = cleaned.trim_matches(['.', '-']).to_string();
    if cleaned.is_empty() {
        cleaned = format!("mathra-export.{default_ext}");
    }
    if !cleaned
        .to_ascii_lowercase()
        .ends_with(&format!(".{default_ext}"))
    {
        cleaned.push('.');
        cleaned.push_str(default_ext);
    }
    cleaned
}

fn decode_base64_std(input: &str) -> Result<Vec<u8>, String> {
    let mut out = Vec::with_capacity((input.len() * 3) / 4);
    let mut buf: u32 = 0;
    let mut bits: u32 = 0;
    for b in input.bytes() {
        let val = match b {
            b'A'..=b'Z' => b - b'A',
            b'a'..=b'z' => b - b'a' + 26,
            b'0'..=b'9' => b - b'0' + 52,
            b'+' => 62,
            b'/' => 63,
            b'=' | b'\r' | b'\n' | b' ' | b'\t' => continue,
            _ => return Err(format!("Karakter base64 tidak valid: {b}")),
        };
        buf = (buf << 6) | (val as u32);
        bits += 6;
        if bits >= 8 {
            bits -= 8;
            out.push(((buf >> bits) & 0xff) as u8);
        }
    }
    if out.is_empty() {
        return Err("Data gambar kosong.".into());
    }
    Ok(out)
}

fn resolve_xdg_user_dir(xdg_key: &str, fallbacks: &[&str]) -> std::path::PathBuf {
    let home = std::env::var_os("HOME")
        .or_else(|| std::env::var_os("USERPROFILE"))
        .map(std::path::PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);

    let xdg_file = home.join(".config").join("user-dirs.dirs");
    if let Ok(content) = std::fs::read_to_string(&xdg_file) {
        let prefix = format!("{xdg_key}=");
        for line in content.lines() {
            let trimmed = line.trim();
            if let Some(rest) = trimmed.strip_prefix(&prefix) {
                let unquoted = rest.trim().trim_matches('"');
                let resolved = if let Some(rel) = unquoted.strip_prefix("$HOME/") {
                    home.join(rel)
                } else {
                    std::path::PathBuf::from(unquoted)
                };
                if resolved.exists() {
                    return resolved;
                }
            }
        }
    }

    for name in fallbacks {
        let cand = home.join(name);
        if cand.exists() {
            return cand;
        }
    }
    home.join(fallbacks[0])
}

fn unique_path_in_dir(dir: &std::path::Path, file_name: &str) -> std::path::PathBuf {
    let first = dir.join(file_name);
    if !first.exists() {
        return first;
    }
    let stem = first
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("mathra");
    let ext = first.extension().and_then(|s| s.to_str()).unwrap_or("");
    for i in 2..=999 {
        let cand = if ext.is_empty() {
            dir.join(format!("{stem}-{i}"))
        } else {
            dir.join(format!("{stem}-{i}.{ext}"))
        };
        if !cand.exists() {
            return cand;
        }
    }
    first
}

#[tauri::command]
fn save_png_file(file_name: String, base64_data: String) -> Result<String, String> {
    let safe_name = sanitize_export_filename(&file_name, "png");
    let raw_b64 = base64_data
        .split_once(",")
        .map(|(_, b)| b)
        .unwrap_or(&base64_data);
    let bytes = decode_base64_std(raw_b64)?;
    let base_dir = resolve_xdg_user_dir("XDG_PICTURES_DIR", &["Pictures", "Gambar", "Downloads", "Unduhan"]);
    let target_dir = base_dir.join("Mathra");
    std::fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Gagal membuat folder {}: {e}", target_dir.display()))?;
    let target_path = unique_path_in_dir(&target_dir, &safe_name);
    std::fs::write(&target_path, &bytes)
        .map_err(|e| format!("Gagal menyimpan PNG ke {}: {e}", target_path.display()))?;
    Ok(target_path.to_string_lossy().to_string())
}

#[tauri::command]
fn save_mathra_file(file_name: String, json_content: String) -> Result<String, String> {
    let safe_name = sanitize_export_filename(&file_name, "mathra");
    let base_dir = resolve_xdg_user_dir("XDG_DOWNLOAD_DIR", &["Downloads", "Unduhan", "Documents", "Dokumen"]);
    let target_dir = base_dir.join("Mathra");
    std::fs::create_dir_all(&target_dir)
        .map_err(|e| format!("Gagal membuat folder {}: {e}", target_dir.display()))?;
    let target_path = unique_path_in_dir(&target_dir, &safe_name);
    std::fs::write(&target_path, json_content.as_bytes())
        .map_err(|e| format!("Gagal menyimpan .mathra ke {}: {e}", target_path.display()))?;
    Ok(target_path.to_string_lossy().to_string())
}

#[tauri::command]
fn list_saved_mathra_files() -> Result<Vec<String>, String> {
    let base_dir = resolve_xdg_user_dir("XDG_DOWNLOAD_DIR", &["Downloads", "Unduhan", "Documents", "Dokumen"]);
    let target_dir = base_dir.join("Mathra");
    if !target_dir.exists() {
        return Ok(Vec::new());
    }
    let mut entries: Vec<(std::time::SystemTime, String)> = Vec::new();
    let rd = std::fs::read_dir(&target_dir).map_err(|e| e.to_string())?;
    for entry in rd.flatten() {
        let p = entry.path();
        if p.is_file()
            && let Some(ext) = p.extension().and_then(|s| s.to_str())
            && (ext.eq_ignore_ascii_case("mathra") || ext.eq_ignore_ascii_case("json"))
            && let Some(name) = p.file_name().and_then(|s| s.to_str())
        {
            let mtime = entry
                .metadata()
                .and_then(|m| m.modified())
                .unwrap_or(std::time::UNIX_EPOCH);
            entries.push((mtime, name.to_string()));
        }
    }
    entries.sort_by(|a, b| b.0.cmp(&a.0));
    Ok(entries.into_iter().take(20).map(|(_, name)| name).collect())
}

#[tauri::command]
fn read_saved_mathra_file(file_name: String) -> Result<String, String> {
    let safe_name = sanitize_export_filename(&file_name, "mathra");
    let base_dir = resolve_xdg_user_dir("XDG_DOWNLOAD_DIR", &["Downloads", "Unduhan", "Documents", "Dokumen"]);
    let target_path = base_dir.join("Mathra").join(&safe_name);
    std::fs::read_to_string(&target_path)
        .map_err(|e| format!("Gagal membaca file {}: {e}", target_path.display()))
}

#[tauri::command]
fn eval_radix_expr(expression: String) -> Result<RadixEvalResult, String> {
    eval_radix_expr_str(&expression).map_err(|e| e.to_string())
}

#[tauri::command]
fn get_fullscreen_state(window: tauri::Window) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        window.is_fullscreen().map_err(|e| e.to_string())
    }
    #[cfg(not(desktop))]
    {
        let _ = window;
        Ok(false)
    }
}

#[tauri::command]
fn set_fullscreen_state(window: tauri::Window, fullscreen: bool) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        window.set_fullscreen(fullscreen).map_err(|e| e.to_string())?;
        window.is_fullscreen().map_err(|e| e.to_string())
    }
    #[cfg(not(desktop))]
    {
        let _ = (window, fullscreen);
        Ok(false)
    }
}

#[tauri::command]
fn toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    #[cfg(desktop)]
    {
        let next = !window.is_fullscreen().unwrap_or(false);
        window.set_fullscreen(next).map_err(|e| e.to_string())?;
        window.is_fullscreen().map_err(|e| e.to_string())
    }
    #[cfg(not(desktop))]
    {
        let _ = window;
        Ok(false)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new_empty())
        .invoke_handler(tauri::generate_handler![
            get_board_snapshot,
            load_starter_examples,
            read_system_clipboard,
            write_system_clipboard,
            upsert_board_block,
            remove_board_block,
            clear_board,
            move_board_block,
            merge_board_blocks,
            merge_board_system,
            transform_board_block,
            replace_block_atom,
            attach_block_unit,
            evaluate_unit_visual,
            eval_radix_expr,
            save_png_file,
            save_mathra_file,
            list_saved_mathra_files,
            read_saved_mathra_file,
            get_fullscreen_state,
            set_fullscreen_state,
            toggle_fullscreen,
            apply_matrix_op,
            split_board_block,
            generate_answer_block,
            inspect_block_actions,
            solve_equation_card,
            list_block_methods,
            generate_block_steps,
            set_angle_unit,
            undo_board,
            redo_board,
            export_mathra_json,
            import_mathra_json,
            sample_curves_binary,
            graph_cmd::sample_implicit_graphs,
            compute_grid_and_roots,
            list_curve_parameters,
            analyze_points_and_vectors,
            compute_porogapit,
            compute_column_mul,
            solve_linear_steps,
            compute_statistics,
            compute_regression,
            compute_t_test,
            compute_normal_prob,
            generator_cmd::list_generator_topics,
            generator_cmd::generate_question,
            generator_cmd::evaluate_generated_answer,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mathra");
}

#[cfg(test)]
mod ipc_contract_tests {
    use super::*;

    #[test]
    fn ipc_native_file_save_sanitization_and_base64_contract() {
        assert_eq!(
            sanitize_export_filename("../../etc/passwd", "png"),
            "passwd.png"
        );
        assert_eq!(
            sanitize_export_filename("Soal Budi #1", "mathra"),
            "Soal-Budi--1.mathra"
        );
        // Valid 1x1 transparent PNG base64
        let tiny_png_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
        let decoded = decode_base64_std(tiny_png_b64).expect("decode png b64");
        assert_eq!(&decoded[0..8], &[137, 80, 78, 71, 13, 10, 26, 10]);
        assert!(decode_base64_std("@@@invalid@@@").is_err());
    }

    #[test]
    fn ipc_senior_high_sma_complete_contract() {
        let empty = BTreeMap::new();
        assert!(generate_steps_by_method("proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)", "sma_linear_prog", &empty).is_ok());
        assert!(generate_steps_by_method("komposisi(2*x + 3, x^2 - 1)", "sma_func_comp_inv", &empty).is_ok());
        assert!(generate_steps_by_method("invers((2*x + 1)/(x - 3))", "sma_func_comp_inv", &empty).is_ok());
        assert!(generate_steps_by_method("kompleks((3 + 4i) / (1 - 2i))", "sma_complex_argand", &empty).is_ok());
        assert!(generate_steps_by_method("binomial(5, 2, 0.4)", "sma_prob_bayes_binom", &empty).is_ok());
        assert!(generate_steps_by_method("bayes(0.02, 0.95, 0.05)", "sma_prob_bayes_binom", &empty).is_ok());
    }

    #[test]
    fn ipc_junior_high_smp_complete_contract() {
        let empty = BTreeMap::new();
        assert!(generate_steps_by_method("venn(S={1,2,3,4,5,6}, A={1,2,3}, B={3,4,5})", "smp_venn", &empty).is_ok());
        assert!(generate_steps_by_method("translasi((2, 3), (4, -1))", "smp_geo_transform", &empty).is_ok());
        assert!(generate_steps_by_method("refleksi((3, 4), y=x)", "smp_geo_transform", &empty).is_ok());
        assert!(generate_steps_by_method("rotasi((3, 2), 90)", "smp_geo_transform", &empty).is_ok());
        assert!(generate_steps_by_method("dilatasi((2, -3), 3)", "smp_geo_transform", &empty).is_ok());
        assert!(generate_steps_by_method("sudutlingkaran(pusat=80)", "smp_circle_similarity", &empty).is_ok());
        assert!(generate_steps_by_method("sebangun(6, 9, 4, ?)", "smp_circle_similarity", &empty).is_ok());
    }

    #[test]
    fn ipc_elementary_sd_complete_contract() {
        let empty = BTreeMap::new();
        assert!(generate_steps_by_method("senilai(3 -> 12000, 5 -> ?)", "elem_ratio_scale", &empty).is_ok());
        assert!(generate_steps_by_method("berbalik(6 -> 10, 4 -> ?)", "elem_ratio_scale", &empty).is_ok());
        assert!(generate_steps_by_method("skala(1:500000, 4cm)", "elem_ratio_scale", &empty).is_ok());
        assert!(generate_steps_by_method("jam(03:30)", "elem_clock_angle", &empty).is_ok());
        assert!(generate_steps_by_method("24 * 37", "mul_lattice", &empty).is_ok());
        assert!(generate_steps_by_method("diagram(Matematika:12, IPA:8, Bahasa:10, Seni:6)", "elem_pie_chart", &empty).is_ok());
    }

    #[test]
    fn ipc_human_five_methods_contract() {
        let empty = BTreeMap::new();
        assert!(generate_steps_by_method("(x^3 - 4*x^2 + x + 6)/(x - 2)", "human_horner", &empty).is_ok());
        assert!(generate_steps_by_method("(x + 2)^4", "human_pascal", &empty).is_ok());
        assert!(generate_steps_by_method("|x - 3| = 5", "human_abs_distance", &empty).is_ok());
        assert!(generate_steps_by_method("aritmetika(3, 4, 10)", "human_gauss", &empty).is_ok());
        assert!(generate_steps_by_method("NOT(p AND q) <-> (NOT p OR NOT q)", "human_truth_table", &empty).is_ok());
    }

    #[test]
    fn ipc_radix_binary_hex_bitwise_contract() {
        let r = eval_radix_expr("0x2A + 0x0E".into()).expect("radix add");
        assert_eq!(r.value, 56);
        assert_eq!(r.hex_str, "0x38");
        assert_eq!(r.bin_str, "00111000");

        let x = eval_radix_expr("0b11001010 XOR 0b00111100".into()).expect("xor");
        assert_eq!(x.value, 246);
        assert_eq!(x.hex_str, "0xF6");

        let neg = eval_radix_expr("twos(-18)".into()).expect("twos");
        assert_eq!(neg.value, -18);
        assert_eq!(neg.hex_str, "0xEE");

        assert!(eval_radix_expr("0b102".into()).is_err());
        assert!(eval_radix_expr("17 mod 0".into()).is_err());
    }

    #[test]
    fn ipc_analyze_points_and_vectors_contract() {
        let dto = analyze_points_and_vectors(3.0, 4.0, 0.0, 5.0).expect("geo hud");
        assert_eq!(dto.mag_a_latex, "5");
        assert_eq!(dto.mag_b_latex, "5");
        assert_eq!(dto.resultant_x, 3.0);
        assert_eq!(dto.resultant_y, 9.0);
        assert_eq!(dto.diff_x, 3.0);
        assert_eq!(dto.diff_y, -1.0);
        assert_eq!(dto.dot_latex, "20");
        assert_eq!(dto.cross_z_latex, "15");
        assert!((dto.proj_x.unwrap() - 0.0).abs() < 1e-12);
        assert!((dto.proj_y.unwrap() - 4.0).abs() < 1e-12);
        assert!(!dto.line_plain.is_empty());

        // Vertical segment (x = 2) must not divide by zero
        let vert = analyze_points_and_vectors(2.0, 1.0, 2.0, 5.0).expect("vertical");
        assert_eq!(vert.distance_latex, "4");
        assert!(vert.slope_latex.contains("vertikal"));
        assert_eq!(vert.line_plain, "x = 2");
    }

    #[test]
    fn ipc_unit_visual_and_compound_si_contract() {
        let empty = BTreeMap::new();
        let out = eval_unit_expr_with_target(r"10\text{dg} * 10\text{dm} * 1\text{m}", &empty, None)
            .expect("compound inertia");
        assert_eq!(out.display, "0.001 kg·m²");
        assert_eq!(out.term_factors.len(), 3);
        assert_eq!(out.quantity_label.as_deref(), Some("Momen inersia (I)"));

        let density = eval_unit_expr_with_target(r"10\text{kg} / 2\text{m}^3", &empty, None)
            .expect("density");
        assert_eq!(density.display, "5 kg/m³");
        assert_eq!(density.quantity_label.as_deref(), Some("Massa jenis (ρ)"));

        let are = eval_unit_expr_with_target(r"10\text{cm} * 1\text{km}", &empty, Some("are"))
            .expect("are");
        assert_eq!(are.display, "1 are");
        assert_eq!(are.term_factors.len(), 2);
    }

    #[test]
    fn ipc_stats_ttest_normal_and_porogapit_contracts() {
        let tt = compute_t_test(vec![78.0, 82.0, 85.0, 79.0, 88.0, 91.0, 84.0, 86.0, 80.0, 87.0], 80.0)
            .expect("t-test");
        assert!((tt.df - 9.0).abs() < 1e-12);
        assert!(tt.t_stat > 2.5);
        assert!(tt.p_value_two_tailed < 0.05);
        assert!(tt.significant_005);

        let norm = compute_normal_prob(0.0, 1.0, "between".into(), -1.0, Some(1.0)).expect("normal");
        assert!((norm.probability - 0.68268949).abs() < 1e-4);

        let poro = compute_porogapit("125".into(), "4".into(), 2).expect("porogapit");
        assert_eq!(poro.formatted_quotient, "31.25");

        let cmul = compute_column_mul("23".into(), "45".into()).expect("column mul");
        assert_eq!(cmul.final_product, "1035");
    }

    #[test]
    fn ipc_board_state_starter_and_snapshot_contract() {
        let state = AppState::new_empty();
        let hist = state.history.lock().expect("lock");
        let snap_empty = build_snapshot(&hist);
        assert_eq!(snap_empty.blocks.len(), 0);
        assert!(!snap_empty.can_undo);
        assert!(!snap_empty.can_redo);
    }
}
