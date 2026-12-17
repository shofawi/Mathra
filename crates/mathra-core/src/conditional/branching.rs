//! Paths B & C of `jika(...)`: multi-branch chained substitution (`±` roots), domain filter
//! pruning (`>`, `<`, `>=`, `<=`, `!=`), non-real branch elimination, linear system solving,
//! and single-equation Show-Before-Eval substitution.

use std::collections::BTreeMap;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, sanitize_latex_decorations, split_top_level_equation};
use crate::steps::{LinearSolution, LinearStep, LinearStepKind};
use crate::system::{SystemSolution, is_system_str, solve_system_str};

use super::{
    ConditionalEvalResult, MAX_ACTIVE_BRANCHES, MAX_CHAIN_DEPTH, ParsedConditional, RelOp,
    condition_to_latex, conditional_expr_to_latex, dedup_exact_values, exact_values_equal,
    format_answer_set, format_substituted_latex, make_step, parse_clean, split_top_level_relation,
    substitute_expr, unbound_vars,
};

#[derive(Debug, Clone)]
struct EqCondition {
    lhs: Expr,
    rhs: Expr,
    latex: String,
}

#[derive(Debug, Clone)]
struct DomainFilter {
    lhs: Expr,
    op: RelOp,
    rhs: Expr,
    latex: String,
}

#[derive(Debug, Clone)]
struct BranchState {
    bindings: BTreeMap<String, ExactValue>,
    remaining_eqs: Vec<EqCondition>,
    trace_notes: Vec<LinearStep>,
}

#[derive(Debug, Clone)]
struct PrunedBranch {
    binding_latex: String,
    reason_desc: String,
    detail_left: String,
    detail_right: String,
}

/// Solves `jika(...)` via chained substitution, multi-branch root exploration, and domain filters.
pub(crate) fn solve_chained_branches(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ConditionalEvalResult, MathError> {
    let target_ast = parse_clean(&parsed.target)?;
    let target_latex = target_ast.to_latex();

    let mut eqs = Vec::new();
    let mut filters = Vec::new();
    for raw in &parsed.conditions {
        let cleaned = sanitize_latex_decorations(raw);
        if let Some((l, op, r)) = split_top_level_relation(&cleaned) {
            let lhs = parse_clean(&l)?;
            let rhs = parse_clean(&r)?;
            let latex = format!("{} {} {}", lhs.to_latex(), op.latex(), rhs.to_latex());
            filters.push(DomainFilter { lhs, op, rhs, latex });
        } else if let Some((l, r)) = split_top_level_equation(&cleaned) {
            let lhs = parse_clean(l)?;
            let rhs = parse_clean(r)?;
            let latex = format!("{} = {}", lhs.to_latex(), rhs.to_latex());
            eqs.push(EqCondition { lhs, rhs, latex });
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "Syarat `{}` perlu memuat tanda sama dengan (=) atau pembanding (<, >, <=, >=, !=).",
                raw.trim()
            )));
        }
    }

    if eqs.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Syarat `jika(...)` memerlukan minimal satu persamaan (=) untuk menentukan nilai variabel.".to_string(),
        ));
    }

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    let expr_latex = conditional_expr_to_latex(&raw_expr);
    let is_single_eq_no_filter = eqs.len() == 1 && filters.is_empty();

    let mut steps = Vec::new();
    let all_conds_latex = parsed
        .conditions
        .iter()
        .map(|c| condition_to_latex(c))
        .collect::<Vec<_>>()
        .join(r",\;\; ");
    steps.push(make_step(
        LinearStepKind::Initial,
        "Catat seluruh syarat yang diketahui dan bentuk yang ingin dicari.".to_string(),
        all_conds_latex,
        format!(r"\text{{Cari }}\; {target_latex}"),
        Vec::new(),
    ));

    let mut active = vec![BranchState {
        bindings: env.clone(),
        remaining_eqs: eqs,
        trace_notes: Vec::new(),
    }];
    let mut solved_branches: Vec<BranchState> = Vec::new();
    let mut pruned: Vec<PrunedBranch> = Vec::new();

    for _depth in 0..MAX_CHAIN_DEPTH {
        if active.is_empty() {
            break;
        }
        let mut next_active: Vec<BranchState> = Vec::new();

        for mut branch in active {
            // 1. Apply any domain filter whose variables are already bound.
            if let Some(violation) = check_bound_filters(&filters, &branch.bindings) {
                pruned.push(PrunedBranch {
                    binding_latex: format_bindings_latex(&branch.bindings, env),
                    reason_desc: format!(
                        "Cabang ${}$ gugur karena syarat soal meminta ${}$.",
                        format_bindings_latex(&branch.bindings, env),
                        violation.latex
                    ),
                    detail_left: format_bindings_latex(&branch.bindings, env),
                    detail_right: format!(r"\text{{melanggar }}\; {}", violation.latex),
                });
                continue;
            }

            // 2. Drop/verify equations that already have 0 unbound variables.
            let mut consistent = true;
            let mut still_open = Vec::new();
            for eq in branch.remaining_eqs {
                let mut free = unbound_vars(&eq.lhs, &branch.bindings);
                free.extend(unbound_vars(&eq.rhs, &branch.bindings));
                free.sort();
                free.dedup();
                if free.is_empty() {
                    let lv = eq.lhs.eval(&branch.bindings);
                    let rv = eq.rhs.eval(&branch.bindings);
                    match (lv, rv) {
                        (Ok(a), Ok(b)) if exact_values_equal(&a, &b) => {}
                        _ => {
                            consistent = false;
                            let b_tex = format_bindings_latex(&branch.bindings, env);
                            pruned.push(PrunedBranch {
                                binding_latex: b_tex.clone(),
                                reason_desc: format!(
                                    "Cabang ${b_tex}$ gugur karena tidak memenuhi persamaan ${}$.",
                                    eq.latex
                                ),
                                detail_left: format_substituted_latex(&eq.lhs, &branch.bindings),
                                detail_right: format_substituted_latex(&eq.rhs, &branch.bindings),
                            });
                            break;
                        }
                    }
                } else {
                    still_open.push(eq);
                }
            }
            if !consistent {
                continue;
            }
            branch.remaining_eqs = still_open;

            if branch.remaining_eqs.is_empty() {
                solved_branches.push(branch);
                continue;
            }

            // 3. Find an equation with exactly 1 unbound variable.
            let one_var_idx = branch.remaining_eqs.iter().position(|eq| {
                let mut free = unbound_vars(&eq.lhs, &branch.bindings);
                free.extend(unbound_vars(&eq.rhs, &branch.bindings));
                free.sort();
                free.dedup();
                free.len() == 1
            });

            if let Some(eq_idx) = one_var_idx {
                let eq = branch.remaining_eqs.remove(eq_idx);
                let mut free = unbound_vars(&eq.lhs, &branch.bindings);
                free.extend(unbound_vars(&eq.rhs, &branch.bindings));
                free.sort();
                free.dedup();
                let var = free[0].clone();

                let sub_lhs = substitute_expr(&eq.lhs, &branch.bindings);
                let sub_rhs = substitute_expr(&eq.rhs, &branch.bindings);
                let eq_plain = format!(
                    "{} = {}",
                    expr_to_safe_plain(&sub_lhs),
                    expr_to_safe_plain(&sub_rhs)
                );
                let sub_eq_latex = format!(
                    "{} = {}",
                    format_substituted_latex(&eq.lhs, &branch.bindings),
                    format_substituted_latex(&eq.rhs, &branch.bindings)
                );

                match solve_single_var_roots(&eq_plain, &branch.bindings) {
                    Ok(roots) if !roots.is_empty() => {
                        for root in roots {
                            if next_active.len() + solved_branches.len() >= MAX_ACTIVE_BRANCHES {
                                return Err(MathError::ResourceLimitExceeded(format!(
                                    "Jumlah cabang melebihi batas aman ({MAX_ACTIVE_BRANCHES} cabang aktif)."
                                )));
                            }
                            let mut child = branch.clone();
                            child.bindings.insert(var.clone(), root.clone());
                            child.trace_notes.push(make_step(
                                LinearStepKind::CombineLikeTerms,
                                format!("Dari ${sub_eq_latex}$ diperoleh ${var} = {}$.", root.to_latex()),
                                var.clone(),
                                root.to_latex(),
                                Vec::new(),
                            ));
                            next_active.push(child);
                        }
                    }
                    _ => {
                        let b_tex = format_bindings_latex(&branch.bindings, env);
                        let desc = if b_tex.is_empty() {
                            format!(
                                "Persamaan ${sub_eq_latex}$ tidak memiliki akar bilangan real."
                            )
                        } else {
                            format!(
                                "Cabang ${b_tex}$ gugur karena ${sub_eq_latex}$ tidak punya akar bilangan real."
                            )
                        };
                        pruned.push(PrunedBranch {
                            binding_latex: b_tex,
                            reason_desc: desc,
                            detail_left: format_substituted_latex(&eq.lhs, &branch.bindings),
                            detail_right: format_substituted_latex(&eq.rhs, &branch.bindings),
                        });
                    }
                }
                continue;
            }

            // 4. No single-variable equation: check if all remaining equations form a linear system (SPLDV/SPLTV).
            let sys_str = branch
                .remaining_eqs
                .iter()
                .map(|eq| {
                    format!(
                        "{} = {}",
                        expr_to_safe_plain(&substitute_expr(&eq.lhs, &branch.bindings)),
                        expr_to_safe_plain(&substitute_expr(&eq.rhs, &branch.bindings))
                    )
                })
                .collect::<Vec<_>>()
                .join(" ; ");

            if is_system_str(&sys_str) {
                match solve_system_str(&sys_str, &branch.bindings) {
                    Ok(SystemSolution::Unique(sol_map)) => {
                        let pairs_tex = sol_map
                            .iter()
                            .map(|(k, v)| format!("{k} = {}", v.to_latex()))
                            .collect::<Vec<_>>()
                            .join(r",\;\; ");
                        for (k, v) in sol_map {
                            branch.bindings.insert(k, v);
                        }
                        branch.remaining_eqs.clear();
                        branch.trace_notes.push(make_step(
                            LinearStepKind::CombineLikeTerms,
                            "Selesaikan sistem persamaan linear yang tersisa.".to_string(),
                            r"\text{Solusi sistem}".to_string(),
                            pairs_tex,
                            Vec::new(),
                        ));
                        next_active.push(branch);
                        continue;
                    }
                    Ok(other) => {
                        let b_tex = format_bindings_latex(&branch.bindings, env);
                        pruned.push(PrunedBranch {
                            binding_latex: b_tex,
                            reason_desc: format!(
                                "Sistem persamaan tidak menghasilkan solusi tunggal ({}).",
                                other.display_summary()
                            ),
                            detail_left: r"\text{Sistem}".to_string(),
                            detail_right: r"\text{tanpa solusi tunggal}".to_string(),
                        });
                        continue;
                    }
                    Err(_) => {}
                }
            }

            return Err(MathError::InvalidStepInput(
                "Syarat persamaan saling bergantung dan belum bisa dipecah menjadi satu variabel per langkah.".to_string(),
            ));
        }

        active = next_active;
    }

    if !active.is_empty() {
        return Err(MathError::ResourceLimitExceeded(
            "Kedalaman substitusi berantai melebihi batas aman.".to_string(),
        ));
    }

    // Final filter sweep on solved branches (in case a filter depended on variables solved at the end)
    let mut valid_evals: Vec<(BranchState, ExactValue)> = Vec::new();
    for branch in solved_branches {
        if let Some(violation) = check_bound_filters(&filters, &branch.bindings) {
            let b_tex = format_bindings_latex(&branch.bindings, env);
            pruned.push(PrunedBranch {
                binding_latex: b_tex.clone(),
                reason_desc: format!(
                    "Cabang ${b_tex}$ gugur karena syarat soal meminta ${}$.",
                    violation.latex
                ),
                detail_left: b_tex,
                detail_right: format!(r"\text{{melanggar }}\; {}", violation.latex),
            });
            continue;
        }
        let rem_target_vars = unbound_vars(&target_ast, &branch.bindings);
        if !rem_target_vars.is_empty() {
            return Err(MathError::InvalidStepInput(format!(
                "Variabel {} pada target belum ditentukan nilainya oleh syarat yang diberikan.",
                rem_target_vars.join(", ")
            )));
        }
        match target_ast.eval(&branch.bindings) {
            Ok(val) => valid_evals.push((branch, val)),
            Err(e) => {
                let b_tex = format_bindings_latex(&branch.bindings, env);
                pruned.push(PrunedBranch {
                    binding_latex: b_tex.clone(),
                    reason_desc: format!(
                        "Cabang ${b_tex}$ gugur saat mengevaluasi target ({e})."
                    ),
                    detail_left: b_tex,
                    detail_right: r"\text{tak terdefinisi}".to_string(),
                });
            }
        }
    }

    if valid_evals.is_empty() {
        let reason = pruned
            .first()
            .map(|p| p.reason_desc.clone())
            .unwrap_or_else(|| "Tidak ada cabang nilai real yang memenuhi semua syarat.".to_string());
        return Err(MathError::InvalidStepInput(reason));
    }

    // Build clean, humanized step trace
    if is_single_eq_no_filter && valid_evals.len() == 1 && pruned.is_empty() {
        let (branch, val) = &valid_evals[0];
        let b_tex = format_bindings_latex(&branch.bindings, env);
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            "Selesaikan syarat persamaan untuk mendapatkan nilai variabelnya.".to_string(),
            b_tex,
            String::new(),
            branch.trace_notes.clone(),
        ));
        let sub_target = format_substituted_latex(&target_ast, &branch.bindings);
        steps.push(make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Masukkan nilai variabel ke bentuk target ${target_latex}$."),
            target_latex.clone(),
            format!("{sub_target} = {}", val.to_latex()),
            Vec::new(),
        ));
        steps.push(make_step(
            LinearStepKind::Conclude,
            "Hitung hasil eksaknya.".to_string(),
            target_latex.clone(),
            val.to_latex(),
            Vec::new(),
        ));
    } else {
        // Multi-branch or filtered trace
        let mut branch_sub_steps: Vec<LinearStep> = Vec::new();
        for (idx, (branch, val)) in valid_evals.iter().enumerate() {
            let b_tex = format_bindings_latex(&branch.bindings, env);
            let sub_target = format_substituted_latex(&target_ast, &branch.bindings);
            branch_sub_steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Cabang sah {}: untuk ${b_tex}$, substitusi ke target.", idx + 1),
                target_latex.clone(),
                format!("{sub_target} = {}", val.to_latex()),
                Vec::new(),
            ));
        }

        let summary_bindings = valid_evals
            .iter()
            .map(|(b, _)| format_bindings_latex(&b.bindings, env))
            .collect::<Vec<_>>()
            .join(r" \;\text{atau}\; ");
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            if valid_evals.len() == 1 {
                "Selesaikan syarat secara berantai hingga diperoleh kombinasi variabel yang sah.".to_string()
            } else {
                format!(
                    "Selesaikan syarat secara berantai; terdapat {} cabang nilai yang sah.",
                    valid_evals.len()
                )
            },
            r"\text{Cabang sah}".to_string(),
            summary_bindings,
            branch_sub_steps,
        ));

        if !pruned.is_empty() {
            let pruned_subs: Vec<LinearStep> = pruned
                .iter()
                .map(|p| {
                    make_step(
                        LinearStepKind::MoveConstantTerm,
                        p.reason_desc.clone(),
                        p.detail_left.clone(),
                        p.detail_right.clone(),
                        Vec::new(),
                    )
                })
                .collect();
            let first_reason = pruned[0].reason_desc.clone();
            steps.push(make_step(
                LinearStepKind::MoveConstantTerm,
                if pruned.len() == 1 {
                    first_reason
                } else {
                    format!("{} cabang lainnya gugur karena melanggar syarat atau non-real.", pruned.len())
                },
                r"\text{Cabang gugur}".to_string(),
                pruned
                    .iter()
                    .map(|p| {
                        if p.binding_latex.is_empty() {
                            r"\text{non-real}".to_string()
                        } else {
                            p.binding_latex.clone()
                        }
                    })
                    .collect::<Vec<_>>()
                    .join(r",\;\; "),
                pruned_subs,
            ));
        }
    }

    let answers = dedup_exact_values(valid_evals.into_iter().map(|(_, v)| v).collect());
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);

    if !(is_single_eq_no_filter && steps.last().is_some_and(|s| s.kind == LinearStepKind::Conclude)) {
        let conclude_desc = if answers.len() == 1 {
            "Hasil akhir eksak dari cabang yang memenuhi syarat.".to_string()
        } else {
            "Semua kemungkinan hasil eksak dari cabang yang sah.".to_string()
        };
        let rhs_ans = answers
            .iter()
            .map(ExactValue::to_latex)
            .collect::<Vec<_>>()
            .join(r" \;\text{atau}\; ");
        steps.push(make_step(
            LinearStepKind::Conclude,
            conclude_desc,
            target_latex,
            rhs_ans,
            Vec::new(),
        ));
    }

    Ok(ConditionalEvalResult {
        expr_latex,
        display,
        summary_latex,
        answer_values: answers,
        method_title: if is_single_eq_no_filter {
            "Substitusi Persamaan ke Target".to_string()
        } else {
            "Substitusi Berantai & Cabang Syarat".to_string()
        },
        steps,
    })
}

fn solve_single_var_roots(
    eq_str: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<Vec<ExactValue>, MathError> {
    let outcome = solve_equation_str(eq_str, env)?;
    let roots = match outcome {
        EquationOutcome::Linear { trace } => match trace.solution {
            LinearSolution::Unique(v) => vec![v],
            _ => Vec::new(),
        },
        EquationOutcome::Quadratic { roots, .. }
        | EquationOutcome::Polynomial { roots, .. }
        | EquationOutcome::ExactRoots { roots, .. } => roots,
        EquationOutcome::NumericRoots { roots, .. } => roots
            .into_iter()
            .filter_map(|f| ExactValue::from_f64_decimal(f).ok())
            .collect(),
        EquationOutcome::Periodic {
            principal_roots, ..
        } => principal_roots,
        EquationOutcome::TruthCheck { .. } | EquationOutcome::LinearRelation { .. } => Vec::new(),
    };
    Ok(dedup_exact_values(roots))
}

fn check_bound_filters<'a>(
    filters: &'a [DomainFilter],
    bindings: &BTreeMap<String, ExactValue>,
) -> Option<&'a DomainFilter> {
    for f in filters {
        if !unbound_vars(&f.lhs, bindings).is_empty() || !unbound_vars(&f.rhs, bindings).is_empty() {
            continue;
        }
        let Ok(lv) = f.lhs.eval(bindings) else {
            return Some(f);
        };
        let Ok(rv) = f.rhs.eval(bindings) else {
            return Some(f);
        };
        let Ok(diff) = lv.checked_sub(&rv) else {
            return Some(f);
        };
        let is_zero = diff.is_zero() || (!diff.is_exact() && diff.to_f64().abs() <= 1e-11);
        let is_neg = !is_zero && diff.is_negative();
        let is_pos = !is_zero && !is_neg;

        let ok = match f.op {
            RelOp::Gt => is_pos,
            RelOp::Lt => is_neg,
            RelOp::Ge => is_pos || is_zero,
            RelOp::Le => is_neg || is_zero,
            RelOp::Ne => !is_zero,
        };
        if !ok {
            return Some(f);
        }
    }
    None
}

fn format_bindings_latex(
    bindings: &BTreeMap<String, ExactValue>,
    base_env: &BTreeMap<String, ExactValue>,
) -> String {
    bindings
        .iter()
        .filter(|(k, _)| !base_env.contains_key(*k))
        .map(|(k, v)| format!("{k} = {}", v.to_latex()))
        .collect::<Vec<_>>()
        .join(r",\; ")
}

/// Converts an AST into a parser-safe plain math string where negative literals and radicals
/// are parenthesized so `a^2 * (-5)` never parses ambiguously.
fn expr_to_safe_plain(expr: &Expr) -> String {
    match expr {
        Expr::Literal(v) => {
            let s = v.to_string();
            if v.is_negative() || matches!(v, ExactValue::Radical { .. }) || s.contains('/') {
                format!("({s})")
            } else {
                s
            }
        }
        Expr::Var(v) => v.clone(),
        Expr::Unary { op, expr: inner } => match op {
            UnaryOp::Neg => format!("(-{})", expr_to_safe_plain(inner)),
            UnaryOp::Pos => expr_to_safe_plain(inner),
        },
        Expr::Binary { op, left, right } => {
            let sym = match op {
                BinaryOp::Add => "+",
                BinaryOp::Sub => "-",
                BinaryOp::Mul => "*",
                BinaryOp::Div => "/",
                BinaryOp::Pow => "^",
            };
            format!("({} {sym} {})", expr_to_safe_plain(left), expr_to_safe_plain(right))
        }
        Expr::Call { name, args } => {
            let a = args.iter().map(expr_to_safe_plain).collect::<Vec<_>>().join(", ");
            format!("{name}({a})")
        }
        _ => expr.to_plain_string(),
    }
}
