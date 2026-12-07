use std::collections::BTreeMap;
use std::str::FromStr;
use std::sync::Mutex;

use dashu::integer::IBig;
use dashu::rational::RBig;
use mathra_core::{
    AngleUnit, BinaryOp, BoardHistory, BoardState, CardTransform, ColumnMulTrace, EquationOutcome,
    ExactValue, GridTicks, HistogramBin, LineEquation, LinearEquationTrace, LinearStep, MathBlock,
    MathError, MethodInfo, MethodStepsOutput, Point2D, PorogapitTrace, RegressionResult,
    SamplingConfig, Slope, StatsSummary, SubtermInfo, TTestResult, Vec2D, Viewport,
    analyze_segment, available_methods, build_histogram, compute_grid_ticks, eval_calculus_str,
    expr_str_to_interactive_latex, expr_str_to_latex, extract_integer_binary_pair,
    find_intersections, find_roots, generate_column_multiplication, generate_porogapit,
    generate_steps_by_method, has_unfilled_placeholder, is_calculus_str, is_equation_str,
    is_inequality_str, is_ode_str, is_system_str, list_editable_atoms, list_subterms,
    one_sample_t_test, parse_expr, polynomial_regression, sample_curves_batch_f32,
    solve_equation_str, solve_inequality_str, solve_linear_equation, solve_ode_rk4,
    solve_system_str, split_expr_str, summarize, with_angle_unit,
};
use serde::Serialize;
use tauri::{State, ipc::Response};

struct AppState {
    history: Mutex<BoardHistory>,
}

impl AppState {
    fn new_with_starter_board() -> Self {
        let mut board = BoardState::new();
        board.upsert_block(MathBlock {
            id: "b_eq".into(),
            x: -5.2,
            y: 2.2,
            label: None,
            expression: "20 + x + 10 = 90".into(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
        });
        board.upsert_block(MathBlock {
            id: "b_div".into(),
            x: -0.6,
            y: 2.2,
            label: None,
            expression: "125 / 5".into(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
        });
        board.upsert_block(MathBlock {
            id: "b_quad".into(),
            x: -5.2,
            y: -0.6,
            label: None,
            expression: "x^2 - 5x + 6 = 0".into(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
        });
        board.upsert_block(MathBlock {
            id: "b_frac".into(),
            x: -0.6,
            y: -0.6,
            label: None,
            expression: r"\frac{2}{3} + \frac{1}{6}".into(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
        });
        Self {
            history: Mutex::new(BoardHistory::new(board)),
        }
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

fn extract_f64_env(history: &BoardHistory) -> BTreeMap<String, f64> {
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
fn generate_answer_block(
    state: State<'_, AppState>,
    source_id: String,
    new_id: String,
) -> Result<BoardSnapshot, String> {
    let mut history = state.history.lock().map_err(|e| e.to_string())?;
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

#[tauri::command]
fn list_block_methods(
    state: State<'_, AppState>,
    expression: String,
) -> Result<Vec<MethodInfo>, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_exact_env(&history), history.current().angle_unit)
    };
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
) -> Result<Response, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_f64_env(&history), history.current().angle_unit)
    };

    let viewport = Viewport::new(x_min, x_max, y_min, y_max, width_px, height_px);
    let cfg = SamplingConfig::default();

    let mut parsed = Vec::with_capacity(expressions.len());
    let mut valid_indices = Vec::with_capacity(expressions.len());
    for (idx, src) in expressions.iter().enumerate() {
        let trimmed = src.trim();
        if trimmed.is_empty() {
            continue;
        }
        if let Ok(ast) = parse_expr(trimmed) {
            parsed.push(ast);
            valid_indices.push(idx);
        }
    }

    let expr_refs: Vec<_> = parsed.iter().collect();
    let batch = with_angle_unit(unit, || {
        sample_curves_batch_f32(&expr_refs, "x", &env, &viewport, &cfg)
    });

    // Map ranges back to input expression count (invalid/empty expressions get (0, 0)).
    let mut full_ranges = vec![(0u32, 0u32); expressions.len()];
    for (valid_pos, &orig_idx) in valid_indices.iter().enumerate() {
        let (s, e) = batch.curve_ranges[valid_pos];
        full_ranges[orig_idx] = (s as u32, e as u32);
    }

    let header_bytes = 4 + full_ranges.len() * 8;
    let body_bytes = batch.buffer.len() * 4;
    let mut bytes = Vec::with_capacity(header_bytes + body_bytes);

    bytes.extend_from_slice(&(full_ranges.len() as u32).to_le_bytes());
    for (start, end) in full_ranges {
        bytes.extend_from_slice(&start.to_le_bytes());
        bytes.extend_from_slice(&end.to_le_bytes());
    }
    for v in batch.buffer {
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
}

#[tauri::command]
fn compute_grid_and_roots(
    state: State<'_, AppState>,
    expressions: Vec<String>,
    x_min: f64,
    x_max: f64,
    y_min: f64,
    y_max: f64,
) -> Result<GridAndRootsDto, String> {
    let (env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_f64_env(&history), history.current().angle_unit)
    };

    let x_grid = compute_grid_ticks(x_min, x_max, 10);
    let y_grid = compute_grid_ticks(y_min, y_max, 8);

    let mut parsed = Vec::new();
    for src in &expressions {
        if let Ok(ast) = parse_expr(src.trim()) {
            parsed.push(ast);
        }
    }

    let (roots, intersections) = with_angle_unit(unit, || {
        let mut r = Vec::new();
        for ast in &parsed {
            for rx in find_roots(ast, "x", &env, x_min, x_max, 256) {
                r.push((rx, 0.0));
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
        (r, inter)
    });

    Ok(GridAndRootsDto {
        x_grid,
        y_grid,
        roots,
        intersections,
    })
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
    angle_deg: f64,
    resultant_x: f64,
    resultant_y: f64,
    resultant_latex: String,
    dot_latex: String,
    vec_angle_deg: Option<f64>,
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

    let line_latex = match &seg.line_equation {
        Some(LineEquation::SlopeIntercept { slope, intercept }) => {
            if intercept.is_zero() {
                format!("y = {}x", slope.to_latex())
            } else if intercept.is_negative() {
                format!("y = {}x - {}", slope.to_latex(), intercept.abs().to_latex())
            } else {
                format!("y = {}x + {}", slope.to_latex(), intercept.to_latex())
            }
        }
        Some(LineEquation::Vertical { x }) => format!("x = {}", x.to_latex()),
        None => r"\text{Titik berimpit}".to_string(),
    };

    let va = Vec2D::new(eax, eay);
    let vb = Vec2D::new(ebx, eby);
    let vr = va.add(&vb).map_err(|e| e.to_string())?;
    let dot = va.dot(&vb).map_err(|e| e.to_string())?;
    let vec_angle_deg = va.angle_between_deg(&vb).ok();

    Ok(GeometryHudDto {
        dx_latex: seg.dx.to_latex(),
        dy_latex: seg.dy.to_latex(),
        distance_latex: seg.distance_exact.to_latex(),
        distance_f64: seg.distance_f64,
        slope_latex,
        midpoint_latex: format!("\\left({},\\ {}\\right)", seg.midpoint.x.to_latex(), seg.midpoint.y.to_latex()),
        line_latex,
        angle_deg: seg.angle_deg,
        resultant_x: vr.x.to_f64(),
        resultant_y: vr.y.to_f64(),
        resultant_latex: format!("\\left({},\\ {}\\right)", vr.x.to_latex(), vr.y.to_latex()),
        dot_latex: dot.to_latex(),
        vec_angle_deg,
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(AppState::new_with_starter_board())
        .invoke_handler(tauri::generate_handler![
            get_board_snapshot,
            upsert_board_block,
            remove_board_block,
            clear_board,
            move_board_block,
            merge_board_blocks,
            merge_board_system,
            transform_board_block,
            replace_block_atom,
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
            compute_grid_and_roots,
            analyze_points_and_vectors,
            compute_porogapit,
            compute_column_mul,
            solve_linear_steps,
            compute_statistics,
            compute_regression,
            compute_t_test,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Mathra");
}
