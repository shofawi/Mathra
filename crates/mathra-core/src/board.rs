use std::collections::{BTreeMap, BTreeSet, VecDeque};

use serde::{Deserialize, Serialize};

use crate::calculus::{eval_calculus_str, is_calculus_str};
use crate::conditional::{eval_conditional_str, is_conditional_str};
use crate::conic::{analyze_conic_str, is_conic_equation_str};
use crate::ellipsis_series::{eval_ellipsis_series_str, is_ellipsis_series_str};
use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, CardTransform, apply_transform_at_path, list_editable_atoms,
    merge_expr_strs, parse_expr, replace_node_at_path, sanitize_latex_decorations, split_expr_str,
    split_top_level_equation, with_angle_unit,
};
use crate::human_methods::{eval_human_direct_expr_str, is_human_direct_expr_str};
use crate::inequality::{is_inequality_str, solve_inequality_str};
use crate::ode_num::{is_ode_str, solve_ode_rk4};
use crate::piecewise::{eval_piecewise_str, is_piecewise_str};
use crate::proof::{eval_proof_str, is_proof_str};
use crate::radix::{eval_radix_expr_str, is_radix_expr_str};
use crate::steps::LinearSolution;
use crate::system::{
    SystemSolution, is_system_str, solve_system_str, split_system_equations,
};

/// Current `.mathra` document schema version.
pub const SCHEMA_VERSION: u32 = 1;

/// Default maximum snapshots retained in [`BoardHistory`].
const DEFAULT_MAX_HISTORY: usize = 200;

/// An expression or variable block positioned on the infinite Mathra canvas.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
pub struct MathBlock {
    pub id: String,
    pub x: f64,
    pub y: f64,
    /// Optional variable name bound by this block (e.g. `"a"`, `"m"`).
    pub label: Option<String>,
    /// Raw expression or MathLive LaTeX string.
    pub expression: String,
    /// Chronological evolution trail showing how this expression evolved via merges/answers.
    #[serde(default)]
    pub history_trail: Vec<String>,
    /// Whether this block is placed visually on the spatial board canvas.
    #[serde(default)]
    pub on_board: bool,
    /// `true` when this card was explicitly generated as a final answer card (styled distinctly).
    #[serde(default)]
    pub is_answer: bool,
    /// `true` when this block is a plain-text sticky note (skipped by DAG math evaluation).
    #[serde(default)]
    pub is_note: bool,
    /// Optional accent color tag (`"cyan" | "emerald" | "amber" | "rose" | "violet"` or `#rrggbb`).
    #[serde(default)]
    pub color_tag: Option<String>,
    /// Optional free-form display title shown in the card header (e.g. `"No 1"`, `"Soal Budi"`).
    /// Completely separate from `label`, which binds reactive DAG math variables.
    #[serde(default)]
    pub title: Option<String>,
    /// Optional ID of the source card that spawned this answer card (used for detachable luminous branches).
    #[serde(default)]
    pub source_block_id: Option<String>,
}

/// Serializable `.mathra` board state (source of truth shared across Desktop & Android).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct BoardState {
    pub schema_version: u32,
    pub blocks: Vec<MathBlock>,
    #[serde(default)]
    pub angle_unit: AngleUnit,
}

impl Default for BoardState {
    fn default() -> Self {
        Self::new()
    }
}

impl BoardState {
    /// Creates an empty board with [`SCHEMA_VERSION`].
    #[must_use]
    pub fn new() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            blocks: Vec::new(),
            angle_unit: AngleUnit::Rad,
        }
    }

    /// Inserts or replaces a block by its `id`, stripping decorative MathLive LaTeX styling
    /// (such as `\textcolor{#ffffff}{...}`) so expressions and trails stay clean.
    pub fn upsert_block(&mut self, mut block: MathBlock) {
        block.title = block
            .title
            .map(|t| t.trim().to_string())
            .filter(|t| !t.is_empty());
        if block.is_note {
            block.expression = block.expression.trim().to_string();
            block.label = None;
            block.is_answer = false;
        } else {
            block.expression = sanitize_latex_decorations(&block.expression)
                .trim()
                .to_string();
            block.history_trail = block
                .history_trail
                .into_iter()
                .map(|entry| sanitize_latex_decorations(&entry))
                .collect();
        }
        if let Some(existing) = self.blocks.iter_mut().find(|b| b.id == block.id) {
            *existing = block;
        } else {
            self.blocks.push(block);
        }
    }

    /// Removes a block by `id`, returning `true` if a block was removed.
    pub fn remove_block(&mut self, id: &str) -> bool {
        let before = self.blocks.len();
        self.blocks.retain(|b| b.id != id);
        self.blocks.len() != before
    }

    /// Removes all blocks from the board, returning `true` if any block was removed.
    pub fn clear_blocks(&mut self) -> bool {
        if self.blocks.is_empty() {
            return false;
        }
        self.blocks.clear();
        true
    }

    /// Moves a block on the spatial board and updates whether it is placed on the board.
    pub fn move_block(&mut self, id: &str, x: f64, y: f64, on_board: bool) -> bool {
        if let Some(block) = self.blocks.iter_mut().find(|b| b.id == id) {
            block.x = x;
            block.y = y;
            block.on_board = on_board;
            true
        } else {
            false
        }
    }

    /// Combines two equation or system blocks into a single linear system (`eq1 ; eq2`),
    /// removing `source_id` and preserving history.
    pub fn merge_as_system(
        &mut self,
        source_id: &str,
        target_id: &str,
    ) -> Result<String, MathError> {
        if source_id == target_id {
            return Err(MathError::InvalidStepInput(
                "Tidak bisa menggabungkan kartu dengan dirinya sendiri".to_string(),
            ));
        }
        let source_expr = self
            .blocks
            .iter()
            .find(|b| b.id == source_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {source_id}")))?;
        let target_expr = self
            .blocks
            .iter()
            .find(|b| b.id == target_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {target_id}")))?;

        let combined = format!("{} ; {}", target_expr.trim(), source_expr.trim());
        if !is_system_str(&combined) {
            return Err(MathError::InvalidStepInput(
                "Gabung sistem memerlukan kartu berupa persamaan (`=`)".to_string(),
            ));
        }
        if let Some(target) = self.blocks.iter_mut().find(|b| b.id == target_id) {
            target
                .history_trail
                .push(format!("sistem: {target_expr} & {source_expr}"));
            target.expression = combined.clone();
            target.label = None;
            target.on_board = true;
        }
        self.remove_block(source_id);
        Ok(combined)
    }

    /// Merges `source_id` into `target_id` with `op`, evolving `target_id`'s expression while
    /// preserving the step inside `history_trail` and removing `source_id`.
    pub fn merge_blocks(
        &mut self,
        source_id: &str,
        target_id: &str,
        op: BinaryOp,
    ) -> Result<String, MathError> {
        if source_id == target_id {
            return Err(MathError::InvalidStepInput(
                "cannot merge a block with itself".to_string(),
            ));
        }
        let source_expr = self
            .blocks
            .iter()
            .find(|b| b.id == source_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {source_id}")))?;
        let target_expr = self
            .blocks
            .iter()
            .find(|b| b.id == target_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {target_id}")))?;

        let merged = merge_expr_strs(&target_expr, op, &source_expr)?;
        let op_sym = match op {
            BinaryOp::Add => "+",
            BinaryOp::Sub => "−",
            BinaryOp::Mul => "×",
            BinaryOp::Div => "÷",
            BinaryOp::Pow => "^",
        };

        if let Some(target) = self.blocks.iter_mut().find(|b| b.id == target_id) {
            let t_clean = clean_trail_expr(&target_expr);
            let s_clean = clean_trail_expr(&source_expr);
            target
                .history_trail
                .push(format!("{t_clean} {op_sym} {s_clean}"));
            target.expression = merged.clone();
            target.on_board = true;
        }
        self.remove_block(source_id);
        Ok(merged)
    }

    /// Combines two expression blocks into an equation (`target = source`) on `target_id`.
    pub fn merge_blocks_as_equation(
        &mut self,
        source_id: &str,
        target_id: &str,
    ) -> Result<String, MathError> {
        if source_id == target_id {
            return Err(MathError::InvalidStepInput(
                "cannot merge a block with itself".to_string(),
            ));
        }
        let source_expr = self
            .blocks
            .iter()
            .find(|b| b.id == source_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {source_id}")))?;
        let target_expr = self
            .blocks
            .iter()
            .find(|b| b.id == target_id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {target_id}")))?;

        let merged = format!("{target_expr} = {source_expr}");
        if let Some(target) = self.blocks.iter_mut().find(|b| b.id == target_id) {
            let t_clean = clean_trail_expr(&target_expr);
            let s_clean = clean_trail_expr(&source_expr);
            target
                .history_trail
                .push(format!("{t_clean} = {s_clean}"));
            target.expression = merged.clone();
            target.on_board = true;
            target.is_answer = false;
        }
        self.remove_block(source_id);
        Ok(merged)
    }

    /// Applies a drag-and-drop unary transformation (`√`, `²`, `³`, `|x|`, `1/x`, `±`) to a card
    /// (either the whole card when `path` is empty, or a targeted sub-term AST path like `"L"`),
    /// recording the evolution step in `history_trail`.
    pub fn transform_block(
        &mut self,
        id: &str,
        transform: CardTransform,
    ) -> Result<String, MathError> {
        self.transform_block_at_path(id, "", transform)
    }

    /// Applies `transform` to a specific sub-term node `path` inside block `id`.
    pub fn transform_block_at_path(
        &mut self,
        id: &str,
        path: &str,
        transform: CardTransform,
    ) -> Result<String, MathError> {
        let orig_expr = self
            .blocks
            .iter()
            .find(|b| b.id == id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {id}")))?;

        let evolved = apply_transform_at_path(&orig_expr, path, transform)?;
        if let Some(block) = self.blocks.iter_mut().find(|b| b.id == id) {
            block
                .history_trail
                .push(format!("{}({})", transform.symbol(), orig_expr));
            block.expression = evolved.clone();
            block.on_board = true;
        }
        Ok(evolved)
    }

    /// Replaces a single clickable atom (number, variable, or matrix cell) addressed by `path`.
    pub fn replace_block_at_path(
        &mut self,
        id: &str,
        path: &str,
        replacement: &str,
    ) -> Result<String, MathError> {
        let orig_expr = self
            .blocks
            .iter()
            .find(|b| b.id == id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {id}")))?;

        let old_atom = list_editable_atoms(&orig_expr)
            .get(path)
            .cloned()
            .unwrap_or_else(|| orig_expr.clone());
        let evolved = replace_node_at_path(&orig_expr, path, replacement)?;
        if let Some(block) = self.blocks.iter_mut().find(|b| b.id == id) {
            block
                .history_trail
                .push(format!("ubah {old_atom} -> {}", replacement.trim()));
            block.expression = evolved.clone();
            block.on_board = true;
        }
        Ok(evolved)
    }

    /// Wraps a matrix block with a matrix function (`det`, `transpose`, `inv`).
    pub fn apply_matrix_function(&mut self, id: &str, fn_name: &str) -> Result<String, MathError> {
        let orig_expr = self
            .blocks
            .iter()
            .find(|b| b.id == id)
            .map(|b| b.expression.clone())
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {id}")))?;
        let evolved = format!("{fn_name}({orig_expr})");
        if let Some(block) = self.blocks.iter_mut().find(|b| b.id == id) {
            block.history_trail.push(format!("{fn_name}({orig_expr})"));
            block.expression = evolved.clone();
            block.on_board = true;
        }
        Ok(evolved)
    }

    /// Splits a block into two side-by-side cards on the board based on `=` or its root AST operator.
    pub fn split_block(&mut self, id: &str, new_id: String) -> Result<bool, MathError> {
        let Some(orig) = self.blocks.iter().find(|b| b.id == id).cloned() else {
            return Ok(false);
        };

        let split_pair = if is_system_str(&orig.expression) {
            let mut eqs = split_system_equations(&orig.expression);
            if eqs.len() >= 2 {
                let last = eqs.pop().unwrap();
                Some((eqs.join(" ; "), last))
            } else {
                None
            }
        } else if let Some((l, r)) = split_top_level_equation(&orig.expression) {
            if !l.trim().is_empty() && !r.trim().is_empty() {
                Some((l.trim().to_string(), r.trim().to_string()))
            } else {
                None
            }
        } else {
            split_expr_str(&orig.expression)?.map(|(l, _op, r)| (l, r))
        };

        let Some((left_expr, right_expr)) = split_pair else {
            return Ok(false);
        };

        if let Some(existing) = self.blocks.iter_mut().find(|b| b.id == id) {
            existing
                .history_trail
                .push(format!("pecah dari: {}", orig.expression));
            existing.expression = left_expr;
            existing.x -= 1.2;
            existing.on_board = true;
        }

        self.blocks.push(MathBlock {
            id: new_id,
            x: orig.x + 2.4,
            y: orig.y,
            label: None,
            expression: right_expr,
            history_trail: vec![format!("pecah dari: {}", orig.expression)],
            on_board: true,
            is_answer: false,
            ..Default::default()
        });
        Ok(true)
    }

    /// Evaluates `source_id` in the Reactive DAG (or solves it if it is an equation with `=`)
    /// and spawns an evolved answer card right below it in world coordinates.
    pub fn generate_answer_block(
        &mut self,
        source_id: &str,
        new_id: String,
    ) -> Result<String, MathError> {
        with_angle_unit(self.angle_unit, || {
            self.generate_answer_block_inner(source_id, new_id)
        })
    }

    fn generate_answer_block_inner(
        &mut self,
        source_id: &str,
        new_id: String,
    ) -> Result<String, MathError> {
        let source = self
            .blocks
            .iter()
            .find(|b| b.id == source_id)
            .cloned()
            .ok_or_else(|| MathError::InvalidStepInput(format!("block not found: {source_id}")))?;

        let evals = self.evaluate_all()?;
        let mut env = BTreeMap::new();
        for b in &self.blocks {
            if let Some(label) = &b.label
                && !label.is_empty()
                && let Some(Ok(val)) = evals.get(&b.id)
            {
                env.insert(label.clone(), val.clone());
            }
        }

        let (ans_expr, ans_label) = if is_proof_str(&source.expression) {
            let res = eval_proof_str(&source.expression, &env)?;
            (res.display, None)
        } else if is_piecewise_str(&source.expression) {
            let res = eval_piecewise_str(&source.expression, &env)?;
            (res.display, None)
        } else if is_conditional_str(&source.expression) {
            let res = eval_conditional_str(&source.expression, &env)?;
            (res.display, None)
        } else if is_ellipsis_series_str(&source.expression) {
            let res = eval_ellipsis_series_str(&source.expression, &env)?;
            (res.display, None)
        } else if is_human_direct_expr_str(&source.expression) {
            let res = eval_human_direct_expr_str(&source.expression)?;
            (res.display, None)
        } else if is_radix_expr_str(&source.expression) {
            let res = eval_radix_expr_str(&source.expression)?;
            (res.dec_str, None)
        } else if is_calculus_str(&source.expression) {
            let res = eval_calculus_str(&source.expression, &env)?;
            (res.plain_expr, None)
        } else if is_ode_str(&source.expression) {
            let ode = solve_ode_rk4(&source.expression, &env)?;
            (ode.display, None)
        } else if is_inequality_str(&source.expression) {
            let sol = solve_inequality_str(&source.expression, &env)?;
            (sol.display, None)
        } else if is_system_str(&source.expression) {
            match solve_system_str(&source.expression, &env)? {
                SystemSolution::Unique(map) => {
                    let expr = map
                        .iter()
                        .map(|(k, v)| format!("{k} = {v}"))
                        .collect::<Vec<_>>()
                        .join(" ; ");
                    (expr, None)
                }
                other => {
                    return Err(MathError::InvalidStepInput(other.display_summary()));
                }
            }
        } else if is_conic_equation_str(&source.expression) {
            let conic = analyze_conic_str(&source.expression)?;
            (conic.standard_latex, None)
        } else if is_equation_str(&source.expression) {
            let outcome = solve_equation_str(&source.expression, &env)?;
            match outcome {
                EquationOutcome::Linear { trace } => match trace.solution {
                    LinearSolution::Unique(v) => (format!("{} = {v}", trace.variable), None),
                    _ => {
                        return Err(MathError::InvalidStepInput(
                            EquationOutcome::Linear { trace }.display_summary(),
                        ));
                    }
                },
                EquationOutcome::Quadratic { roots, .. }
                | EquationOutcome::Polynomial { roots, .. }
                | EquationOutcome::ExactRoots { roots, .. }
                    if !roots.is_empty() =>
                {
                    (roots[0].to_string(), None)
                }
                other => {
                    return Err(MathError::InvalidStepInput(other.display_summary()));
                }
            }
        } else {
            let val = evals
                .get(source_id)
                .ok_or_else(|| MathError::InvalidStepInput(format!("no eval for {source_id}")))?
                .clone()?;
            (val.to_string(), None)
        };

        let mut trail = source.history_trail.clone();
        trail.push(format!("hasil dari: {}", clean_trail_expr(&source.expression)));

        self.blocks.push(MathBlock {
            id: new_id,
            x: source.x,
            y: source.y - 2.85,
            label: ans_label,
            expression: ans_expr.clone(),
            history_trail: trail,
            on_board: true,
            is_answer: true,
            color_tag: source.color_tag.clone(),
            source_block_id: Some(source.id.clone()),
            ..Default::default()
        });
        Ok(ans_expr)
    }

    /// Serializes this board into a `.mathra` JSON string.
    pub fn to_mathra_json(&self) -> Result<String, MathError> {
        serde_json::to_string_pretty(self).map_err(|e| MathError::Serialization(e.to_string()))
    }

    /// Deserializes a `.mathra` JSON string, enforcing supported `schema_version`.
    pub fn from_mathra_json(json: &str) -> Result<Self, MathError> {
        let state: Self =
            serde_json::from_str(json).map_err(|e| MathError::Serialization(e.to_string()))?;
        if state.schema_version != SCHEMA_VERSION {
            return Err(MathError::UnsupportedSchemaVersion(state.schema_version));
        }
        Ok(state)
    }

    /// Resolves block dependencies as a Reactive DAG and evaluates every block in topological order.
    ///
    /// Returns `Err(MathError::CyclicDependency(_))` if variable bindings form a cycle.
    /// Per-block math/parse errors are reported inside each block's entry so unrelated blocks
    /// remain reactive and valid.
    pub fn evaluate_all(&self) -> Result<BTreeMap<String, Result<ExactValue, MathError>>, MathError> {
        with_angle_unit(self.angle_unit, || self.evaluate_all_inner())
    }

    fn evaluate_all_inner(&self) -> Result<BTreeMap<String, Result<ExactValue, MathError>>, MathError> {
        let mut label_to_block: BTreeMap<String, usize> = BTreeMap::new();
        for (idx, block) in self.blocks.iter().enumerate() {
            if block.is_note {
                continue;
            }
            if let Some(label) = &block.label
                && !label.is_empty()
            {
                if label_to_block.insert(label.clone(), idx).is_some() {
                    return Err(MathError::DuplicateVariable(label.clone()));
                }
            }
        }

        let n = self.blocks.len();
        let mut parsed = Vec::with_capacity(n);
        let mut adj: Vec<Vec<usize>> = vec![Vec::new(); n];
        let mut in_degree: Vec<usize> = vec![0; n];

        for (idx, block) in self.blocks.iter().enumerate() {
            if block.is_note {
                parsed.push(Err(MathError::InvalidStepInput("note".to_string())));
                continue;
            }
            if is_proof_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("proof".to_string())));
                continue;
            }
            if is_piecewise_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("piecewise".to_string())));
                continue;
            }
            if is_conditional_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("conditional".to_string())));
                continue;
            }
            if is_ellipsis_series_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("ellipsis_series".to_string())));
                continue;
            }
            if is_human_direct_expr_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("human_direct".to_string())));
                continue;
            }
            if is_radix_expr_str(&block.expression) {
                parsed.push(Err(MathError::InvalidStepInput("radix".to_string())));
                continue;
            }
            if is_equation_str(&block.expression) {
                // Collect dependencies from both sides of the equation for DAG ordering.
                let mut deps = BTreeSet::new();
                for side in block.expression.split('=') {
                    if let Ok(side_ast) = parse_expr(side.trim()) {
                        for v in side_ast.referenced_vars() {
                            if let Some(&dep_idx) = label_to_block.get(&v) {
                                deps.insert(dep_idx);
                            }
                        }
                    }
                }
                for dep_idx in deps {
                    if dep_idx == idx {
                        return Err(MathError::CyclicDependency(block.id.clone()));
                    }
                    adj[dep_idx].push(idx);
                    in_degree[idx] += 1;
                }
                parsed.push(Err(MathError::InvalidStepInput("equation".to_string())));
                continue;
            }

            match parse_expr(&block.expression) {
                Ok(expr) => {
                    let deps: BTreeSet<usize> = expr
                        .referenced_vars()
                        .into_iter()
                        .filter_map(|v| label_to_block.get(&v).copied())
                        .collect();

                    for dep_idx in deps {
                        if dep_idx == idx {
                            return Err(MathError::CyclicDependency(block.id.clone()));
                        }
                        adj[dep_idx].push(idx);
                        in_degree[idx] += 1;
                    }
                    parsed.push(Ok(expr));
                }
                Err(err) => parsed.push(Err(err)),
            }
        }

        // Kahn's topological sort for deterministic reactive evaluation order.
        let mut queue: VecDeque<usize> = in_degree
            .iter()
            .enumerate()
            .filter_map(|(i, &deg)| (deg == 0).then_some(i))
            .collect();

        let mut order = Vec::with_capacity(n);
        while let Some(u) = queue.pop_front() {
            order.push(u);
            for &v in &adj[u] {
                in_degree[v] -= 1;
                if in_degree[v] == 0 {
                    queue.push_back(v);
                }
            }
        }

        if order.len() != n {
            let cycle_block = in_degree
                .iter()
                .enumerate()
                .find(|&(_, &deg)| deg > 0)
                .map_or_else(
                    || "unknown".to_string(),
                    |(idx, _)| self.blocks[idx].id.clone(),
                );
            return Err(MathError::CyclicDependency(cycle_block));
        }

        let mut env: BTreeMap<String, ExactValue> = BTreeMap::new();
        let mut results: BTreeMap<String, Result<ExactValue, MathError>> = BTreeMap::new();

        for idx in order {
            let block = &self.blocks[idx];
            if block.is_note {
                continue;
            }
            let eval_res = if is_radix_expr_str(&block.expression) {
                eval_radix_expr_str(&block.expression).map(|r| ExactValue::from_int(r.value))
            } else if is_equation_str(&block.expression) {
                match solve_equation_str(&block.expression, &env) {
                    Ok(EquationOutcome::Linear { trace }) => match trace.solution {
                        LinearSolution::Unique(v) => Ok(v),
                        _ => Err(MathError::InvalidStepInput(
                            EquationOutcome::Linear { trace }.display_summary(),
                        )),
                    },
                    Ok(
                        EquationOutcome::Quadratic { roots, .. }
                        | EquationOutcome::Polynomial { roots, .. }
                        | EquationOutcome::ExactRoots { roots, .. },
                    ) if roots.len() == 1 => Ok(roots[0].clone()),
                    Ok(other) => Err(MathError::InvalidStepInput(other.display_summary())),
                    Err(err) => Err(err),
                }
            } else {
                match &parsed[idx] {
                    Ok(expr) => expr.eval(&env),
                    Err(err) => Err(err.clone()),
                }
            };

            if let Ok(val) = &eval_res
                && let Some(label) = &block.label
                && !label.is_empty()
            {
                env.insert(label.clone(), val.clone());
            }

            results.insert(block.id.clone(), eval_res);
        }

        Ok(results)
    }
}

/// Deterministic Rust-owned Undo/Redo history for [`BoardState`].
#[derive(Debug, Clone)]
pub struct BoardHistory {
    undo_stack: VecDeque<BoardState>,
    redo_stack: Vec<BoardState>,
    current: BoardState,
    max_history: usize,
}

impl Default for BoardHistory {
    fn default() -> Self {
        Self::new(BoardState::new())
    }
}

impl BoardHistory {
    #[must_use]
    pub fn new(initial: BoardState) -> Self {
        Self {
            undo_stack: VecDeque::new(),
            redo_stack: Vec::new(),
            current: initial,
            max_history: DEFAULT_MAX_HISTORY,
        }
    }

    #[must_use]
    pub fn current(&self) -> &BoardState {
        &self.current
    }

    #[must_use]
    pub fn can_undo(&self) -> bool {
        !self.undo_stack.is_empty()
    }

    #[must_use]
    pub fn can_redo(&self) -> bool {
        !self.redo_stack.is_empty()
    }

    /// Applies a state mutation, recording the previous state on the undo stack.
    pub fn commit(&mut self, mutate: impl FnOnce(&mut BoardState)) {
        let previous = self.current.clone();
        mutate(&mut self.current);
        if self.current != previous {
            if self.undo_stack.len() >= self.max_history {
                self.undo_stack.pop_front();
            }
            self.undo_stack.push_back(previous);
            self.redo_stack.clear();
        }
    }

    /// Reverts to the previous state if available.
    pub fn undo(&mut self) -> bool {
        if let Some(prev) = self.undo_stack.pop_back() {
            let current = std::mem::replace(&mut self.current, prev);
            self.redo_stack.push(current);
            true
        } else {
            false
        }
    }

    /// Re-applies the most recently undone state if available.
    pub fn redo(&mut self) -> bool {
        if let Some(next) = self.redo_stack.pop() {
            let current = std::mem::replace(&mut self.current, next);
            self.undo_stack.push_back(current);
            true
        } else {
            false
        }
    }
}

/// Converts a raw MathLive/LaTeX expression into readable plain math for card `history_trail`
/// (e.g. `\frac{2}{3} + \frac{1}{6}` -> `2 / 3 + 1 / 6`) without failing on non-AST inputs.
fn clean_trail_expr(raw: &str) -> String {
    let cleaned = sanitize_latex_decorations(raw);
    let trimmed = cleaned.trim();
    if let Some((l, r)) = split_top_level_equation(trimmed) {
        let lp = parse_expr(l.trim())
            .map_or_else(|_| l.trim().to_string(), |e| e.to_plain_string());
        let rp = parse_expr(r.trim())
            .map_or_else(|_| r.trim().to_string(), |e| e.to_plain_string());
        return format!("{lp} = {rp}");
    }
    parse_expr(trimmed).map_or_else(|_| trimmed.to_string(), |e| e.to_plain_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mk_block(id: &str, x: f64, y: f64, label: Option<&str>, expression: &str) -> MathBlock {
        MathBlock {
            id: id.to_string(),
            x,
            y,
            label: label.map(str::to_string),
            expression: expression.to_string(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
            ..Default::default()
        }
    }

    #[test]
    fn reactive_dag_evaluates_in_dependency_order() {
        let mut board = BoardState::new();
        board.upsert_block(mk_block("b2", 100.0, 0.0, Some("c"), "sqrt(a^2 + b^2)"));
        board.upsert_block(mk_block("b0", 0.0, 0.0, Some("a"), "2"));
        board.upsert_block(mk_block("b1", 0.0, 50.0, Some("b"), "3"));

        let results = board.evaluate_all().unwrap();
        assert_eq!(results["b2"].as_ref().unwrap().to_string(), "√13");
    }

    #[test]
    fn detects_cyclic_dependencies() {
        let mut board = BoardState::new();
        board.upsert_block(mk_block("b1", 0.0, 0.0, Some("a"), "b + 1"));
        board.upsert_block(mk_block("b2", 0.0, 40.0, Some("b"), "a + 1"));

        assert!(matches!(
            board.evaluate_all(),
            Err(MathError::CyclicDependency(_))
        ));
    }

    #[test]
    fn mathra_schema_roundtrip_and_version_check() {
        let mut board = BoardState::new();
        board.upsert_block(mk_block("n1", 10.0, 20.0, Some("x"), r"\frac{2}{3}"));

        let json = board.to_mathra_json().unwrap();
        assert!(json.contains("\"schema_version\": 1"));

        let loaded = BoardState::from_mathra_json(&json).unwrap();
        assert_eq!(loaded, board);

        let bad_version = json.replace("\"schema_version\": 1", "\"schema_version\": 99");
        assert_eq!(
            BoardState::from_mathra_json(&bad_version),
            Err(MathError::UnsupportedSchemaVersion(99))
        );
    }

    #[test]
    fn undo_redo_history_tracks_commits() {
        let mut history = BoardHistory::default();
        assert!(!history.can_undo());

        history.commit(|b| {
            b.upsert_block(mk_block("b1", 0.0, 0.0, Some("x"), "5"));
        });
        assert!(history.can_undo());
        assert_eq!(history.current().blocks.len(), 1);

        assert!(history.undo());
        assert!(history.current().blocks.is_empty());
        assert!(history.can_redo());

        assert!(history.redo());
        assert_eq!(history.current().blocks.len(), 1);

        // Clear all blocks in a single undoable commit and restore in 1 click!
        history.commit(|b| {
            b.upsert_block(mk_block("b2", 1.0, 1.0, None, "10"));
        });
        assert_eq!(history.current().blocks.len(), 2);
        history.commit(|b| {
            assert!(b.clear_blocks());
        });
        assert!(history.current().blocks.is_empty());
        assert!(history.undo());
        assert_eq!(history.current().blocks.len(), 2);
    }

    #[test]
    fn merge_split_and_generate_answer_evolution_flow() {
        let mut history = BoardHistory::default();
        history.commit(|b| {
            b.upsert_block(mk_block("n1", 40.0, 40.0, None, "10"));
            b.upsert_block(mk_block("n2", 200.0, 40.0, None, "10"));
            b.upsert_block(mk_block("n3", 360.0, 40.0, None, "5"));
        });

        // Merge 10 + 10 -> "10 + 10"
        history.commit(|b| {
            let merged = b.merge_blocks("n2", "n1", BinaryOp::Add).unwrap();
            assert_eq!(merged, "10 + 10");
        });
        assert_eq!(history.current().blocks.len(), 2);

        // Merge (10 + 10) / 5 -> "(10 + 10) / 5" (precedence-safe parens!)
        history.commit(|b| {
            let merged = b.merge_blocks("n3", "n1", BinaryOp::Div).unwrap();
            assert_eq!(merged, "(10 + 10) / 5");
        });
        assert_eq!(history.current().blocks.len(), 1);
        assert_eq!(history.current().blocks[0].history_trail.len(), 2);

        // Generate answer block -> "4"
        history.commit(|b| {
            let ans = b.generate_answer_block("n1", "ans1".into()).unwrap();
            assert_eq!(ans, "4");
        });
        assert_eq!(history.current().blocks.len(), 2);

        // Split "(10 + 10) / 5" -> "10 + 10" and "5"
        history.commit(|b| {
            assert!(b.split_block("n1", "split1".into()).unwrap());
        });
        assert_eq!(history.current().blocks.len(), 3);
        let left = history.current().blocks.iter().find(|b| b.id == "n1").unwrap();
        let right = history.current().blocks.iter().find(|b| b.id == "split1").unwrap();
        assert_eq!(left.expression, "10 + 10");
        assert_eq!(right.expression, "5");

        // Undo restores pre-split state cleanly
        assert!(history.undo());
        assert_eq!(history.current().blocks.len(), 2);

        // Merge two expression blocks with `=` into an equation!
        history.commit(|b| {
            b.upsert_block(mk_block("eq_l", 0.0, 0.0, None, "2*x + 3"));
            b.upsert_block(mk_block("eq_r", 10.0, 0.0, None, "11"));
            let eq = b.merge_blocks_as_equation("eq_r", "eq_l").unwrap();
            assert_eq!(eq, "2*x + 3 = 11");
        });
        assert!(history.current().blocks.iter().any(|b| b.expression == "2*x + 3 = 11"));
    }

    #[test]
    fn dock_unary_transforms_evolve_cards_and_equations_safely() {
        let mut board = BoardState::new();
        board.upsert_block(mk_block("c1", 0.0, 0.0, None, "12"));
        board.upsert_block(mk_block("c2", 2.0, 0.0, None, "x + 1"));
        board.upsert_block(mk_block("c3", 4.0, 0.0, None, "5"));

        // √12 -> sqrt(12) (= 2√3)
        let s1 = board.transform_block("c1", CardTransform::Sqrt).unwrap();
        assert_eq!(s1, "sqrt(12)");
        let evals = board.evaluate_all().unwrap();
        assert_eq!(evals["c1"].as_ref().unwrap().to_string(), "2√3");

        // (x + 1)^2 keeps safe parens
        let s2 = board.transform_block("c2", CardTransform::Square).unwrap();
        assert_eq!(s2, "(x + 1) ^ 2");

        // Negate twice returns to positive 5
        let n1 = board.transform_block("c3", CardTransform::Negate).unwrap();
        assert_eq!(n1, "-5");
        let n2 = board.transform_block("c3", CardTransform::Negate).unwrap();
        assert_eq!(n2, "5");
        let r1 = board
            .transform_block("c3", CardTransform::Reciprocal)
            .unwrap();
        assert_eq!(r1, "1 / 5");
    }

    #[test]
    fn subterm_transform_and_exact_matrix_operations_work() {
        // Sub-term drop: `5 + 1` -> square ONLY left term `5` => `5 ^ 2 + 1 = 26` (vs root `(5 + 1)^2 = 36`).
        let mut board = BoardState::new();
        board.upsert_block(mk_block("e1", 0.0, 0.0, None, "5 + 1"));
        let evolved = board
            .transform_block_at_path("e1", "L", CardTransform::Square)
            .unwrap();
        assert_eq!(evolved, "5 ^ 2 + 1");
        let ev = board.evaluate_all().unwrap();
        assert_eq!(ev["e1"].as_ref().unwrap(), &ExactValue::from_int(26));

        // Exact 2x2 Matrix parsing, determinant, inverse, and multiplication.
        let det = crate::eval_str(r"\begin{vmatrix}1 & 2 \\ 3 & 4\end{vmatrix}").unwrap();
        assert_eq!(det, ExactValue::from_int(-2));

        let inv = crate::eval_str(r"inv(\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix})").unwrap();
        assert_eq!(
            inv.to_latex(),
            r"\begin{pmatrix}-2 & 1 \\ \frac{3}{2} & -\frac{1}{2}\end{pmatrix}"
        );

        let prod = crate::eval_str(
            r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix} * inv(\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix})",
        )
        .unwrap();
        assert_eq!(prod.to_latex(), r"\begin{pmatrix}1 & 0 \\ 0 & 1\end{pmatrix}");

        // Friendly error for unfilled MathLive `#?` placeholder & `\textcolor` Dark Mode cleanup.
        let err = crate::parse_expr(r"\begin{pmatrix}#? & #? \\ #? & #?\end{pmatrix}").unwrap_err();
        assert_eq!(err, MathError::IncompleteExpression);
        assert_eq!(
            crate::expr_str_to_latex(r"\sum_{\placeholder}^{\placeholder} \placeholder"),
            r"\sum_{\square}^{\square} \square"
        );
        let colored = crate::eval_str(r"\textcolor{#ffffff}{\begin{pmatrix}7 & 7 \\ 7 & 7\end{pmatrix}}").unwrap();
        assert_eq!(
            colored.to_latex(),
            r"\begin{pmatrix}7 & 7 \\ 7 & 7\end{pmatrix}"
        );

        // Expr::to_latex renders crisp `\sqrt{...}` instead of italic `sqrt(...)`.
        assert_eq!(
            crate::expr_str_to_latex("sqrt((5 / 1) + 1)"),
            r"\sqrt{\frac{5}{1} + 1}"
        );

        // Merging raw LaTeX fractions records readable plain math in `history_trail` (no raw `\frac`).
        let mut b2 = BoardState::new();
        b2.upsert_block(mk_block("a", 0.0, 0.0, None, "125 / 5"));
        b2.upsert_block(mk_block("b", 2.0, 0.0, None, r"\frac{2}{3} + \frac{1}{6}"));
        b2.merge_blocks("b", "a", BinaryOp::Mul).unwrap();
        let trail = &b2.blocks[0].history_trail[0];
        assert!(!trail.contains(r"\frac"), "unexpected raw LaTeX in trail: {trail}");
        assert!(trail.contains("2 / 3"), "expected plain fraction in trail: {trail}");
    }

    #[test]
    fn note_blocks_and_color_tags_roundtrip_without_polluting_dag() {
        let mut board = BoardState::new();
        board.upsert_block(MathBlock {
            id: "note_1".into(),
            x: -3.0,
            y: 3.0,
            label: Some("ignored_var".into()),
            expression: "Soal Budi: hitung 2x + 5 saat x = 10!".into(),
            on_board: true,
            is_note: true,
            color_tag: Some("rose".into()),
            ..Default::default()
        });
        board.upsert_block(MathBlock {
            id: "calc_1".into(),
            x: 0.0,
            y: 0.0,
            label: Some("x".into()),
            title: Some("  Soal Budi No 1  ".into()),
            expression: "10".into(),
            on_board: true,
            color_tag: Some("#f472b6".into()),
            ..Default::default()
        });

        // Note block clears variable label and never causes DAG parse error!
        let note = board.blocks.iter().find(|b| b.id == "note_1").unwrap();
        assert!(note.is_note);
        assert_eq!(note.label, None);
        assert_eq!(note.color_tag.as_deref(), Some("rose"));

        let calc = board.blocks.iter().find(|b| b.id == "calc_1").unwrap();
        assert_eq!(calc.title.as_deref(), Some("Soal Budi No 1"));
        assert_eq!(calc.label.as_deref(), Some("x"));
        assert_eq!(calc.color_tag.as_deref(), Some("#f472b6"));

        let evals = board.evaluate_all().unwrap();
        assert!(!evals.contains_key("note_1"));
        assert_eq!(
            evals.get("calc_1").unwrap().as_ref().unwrap(),
            &ExactValue::from_int(10)
        );

        // Roundtrip `.mathra` schema v1 preserves `is_note` and `color_tag`,
        // AND legacy v1 JSON without those fields still loads cleanly!
        let json = board.to_mathra_json().unwrap();
        let restored = BoardState::from_mathra_json(&json).unwrap();
        assert_eq!(board, restored);

        let legacy_json = r#"{"schema_version":1,"blocks":[{"id":"old","x":0.0,"y":0.0,"label":null,"expression":"2+2","on_board":true}]}"#;
        let legacy = BoardState::from_mathra_json(legacy_json).unwrap();
        assert!(!legacy.blocks[0].is_note);
        assert_eq!(legacy.blocks[0].color_tag, None);
    }
}
