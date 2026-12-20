//! Exact `RBig` piecewise evaluation, domain overlap checks, boundary continuity analysis,
//! and 2D graph payload generation (filled vs hollow endpoint markers).

use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::calculus::{eval_calculus_str, simplify_expr};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::parse_expr;
use crate::steps::{LinearStep, LinearStepKind};

use super::parser::{
    ParsedPiecewise, ParsedPiecewiseBranch, rbig_to_f64, rbig_to_latex, rbig_to_plain,
};
use super::{
    PiecewiseBoundaryMarker, PiecewiseBranchDto, PiecewiseContinuityItem, PiecewiseContinuityKind,
    PiecewiseEvalResult, PiecewiseVisualTrace,
};

const MAX_BOUNDARY_CHECKS: usize = 6;

fn exact_values_equal(a: &ExactValue, b: &ExactValue) -> bool {
    if a == b {
        return true;
    }
    let af = a.to_f64();
    let bf = b.to_f64();
    af.is_finite() && bf.is_finite() && (af - bf).abs() < 1e-10
}

fn eval_branch_at_rbig(
    branch: &ParsedPiecewiseBranch,
    var: &str,
    c: &RBig,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ExactValue> {
    let mut local = env.clone();
    local.insert(var.to_string(), ExactValue::Rational(c.clone()));
    let val = branch.expr_ast.eval(&local).ok()?;
    let f = val.to_f64();
    if f.is_finite() && f.abs() < 1e15 {
        Some(val)
    } else {
        None
    }
}

fn eval_branch_one_sided_limit(
    branch: &ParsedPiecewiseBranch,
    var: &str,
    c: &RBig,
    is_right: bool,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ExactValue> {
    if let Some(direct) = eval_branch_at_rbig(branch, var, c, env) {
        return Some(direct);
    }
    // Indeterminate form such as (x^2 - 1)/(x - 1) at x = 1: delegate to Mathra's one-sided limit engine.
    let side = if is_right { "+" } else { "-" };
    let query = format!(
        r"\lim_{{{var} \to {}^{{{side}}}}} ({})",
        rbig_to_plain(c),
        branch.expr_raw
    );
    let calc = eval_calculus_str(&query, env).ok()?;
    let trimmed = calc.plain_expr.trim();
    if trimmed.is_empty()
        || trimmed.contains("oo")
        || trimmed.contains("∞")
        || trimmed.contains("Tidak")
    {
        return None;
    }
    let ast = parse_expr(trimmed).ok()?;
    let val = ast.eval(env).ok()?;
    if val.to_f64().is_finite() {
        Some(val)
    } else {
        None
    }
}

fn find_branch_for_point<'a>(
    pw: &'a ParsedPiecewise,
    c: &RBig,
) -> Option<(usize, &'a ParsedPiecewiseBranch)> {
    // Explicit branches take precedence over `lainnya`/`else`.
    for (idx, b) in pw.branches.iter().enumerate() {
        if !b.domain.is_else && b.domain.contains_rbig(c) {
            return Some((idx, b));
        }
    }
    for (idx, b) in pw.branches.iter().enumerate() {
        if b.domain.is_else {
            return Some((idx, b));
        }
    }
    None
}

fn find_branch_left_of<'a>(
    pw: &'a ParsedPiecewise,
    c: &RBig,
) -> Option<(usize, &'a ParsedPiecewiseBranch)> {
    for (idx, b) in pw.branches.iter().enumerate() {
        if !b.domain.is_else && b.domain.covers_left_of(c) {
            return Some((idx, b));
        }
    }
    for (idx, b) in pw.branches.iter().enumerate() {
        if b.domain.is_else {
            return Some((idx, b));
        }
    }
    None
}

fn find_branch_right_of<'a>(
    pw: &'a ParsedPiecewise,
    c: &RBig,
) -> Option<(usize, &'a ParsedPiecewiseBranch)> {
    for (idx, b) in pw.branches.iter().enumerate() {
        if !b.domain.is_else && b.domain.covers_right_of(c) {
            return Some((idx, b));
        }
    }
    for (idx, b) in pw.branches.iter().enumerate() {
        if b.domain.is_else {
            return Some((idx, b));
        }
    }
    None
}

fn build_cases_latex(pw: &ParsedPiecewise) -> String {
    let fname = pw.fn_name.as_deref().unwrap_or("f");
    let rows: Vec<String> = pw
        .branches
        .iter()
        .map(|b| format!("{} & \\text{{jika }} {}", b.expr_latex, b.domain.cond_latex))
        .collect();
    let body = format!(r"{fname}({}) = \begin{{cases}} {} \end{{cases}}", pw.var, rows.join(r" \\ "));
    if let Some((ev_var, ev_val)) = &pw.eval_at {
        format!(r"{body},\; {ev_var} = {}", rbig_to_latex(ev_val))
    } else {
        body
    }
}

fn detect_domain_overlaps(pw: &ParsedPiecewise) -> Vec<String> {
    let mut warnings = Vec::new();
    for i in 0..pw.branches.len() {
        for j in (i + 1)..pw.branches.len() {
            let bi = &pw.branches[i];
            let bj = &pw.branches[j];
            if bi.domain.is_else || bj.domain.is_else {
                continue;
            }
            if let Some(witness) = bi.domain.overlap_witness_latex(&bj.domain) {
                let si = simplify_expr(&bi.expr_ast);
                let sj = simplify_expr(&bj.expr_ast);
                if si != sj {
                    warnings.push(format!(
                        "Cabang {} dan cabang {} bertumpuk pada ${witness}$ dengan rumus berbeda; cabang pertama dipakai lebih dulu.",
                        i + 1,
                        j + 1
                    ));
                }
            }
        }
    }
    warnings
}

fn collect_sorted_boundaries(pw: &ParsedPiecewise) -> Vec<RBig> {
    let mut pts: Vec<RBig> = Vec::new();
    for b in &pw.branches {
        for p in b.domain.finite_boundaries() {
            if !pts.contains(&p) {
                pts.push(p);
            }
        }
    }
    pts.sort();
    pts.truncate(MAX_BOUNDARY_CHECKS);
    pts
}

fn push_unique_marker(markers: &mut Vec<PiecewiseBoundaryMarker>, m: PiecewiseBoundaryMarker) {
    // If a filled marker already exists at the exact same (x, y), keep the filled marker.
    if let Some(existing) = markers
        .iter_mut()
        .find(|e| (e.x - m.x).abs() < 1e-9 && (e.y - m.y).abs() < 1e-9)
    {
        if m.closed {
            existing.closed = true;
            existing.label = m.label;
        }
        return;
    }
    markers.push(m);
}

fn compute_else_graph_expr(pw: &ParsedPiecewise, branch: &ParsedPiecewiseBranch) -> String {
    // Derive a clean plotting restriction for `lainnya` when explicit branches are simple.
    let explicit: Vec<&ParsedPiecewiseBranch> =
        pw.branches.iter().filter(|b| !b.domain.is_else).collect();
    if explicit.len() == 1 {
        let d = &explicit[0].domain;
        if let Some(p) = &d.point_eq {
            return format!("{} | {} != {}", branch.expr_raw, pw.var, rbig_to_plain(p));
        }
        if d.lo.is_none() {
            if let Some((hi, inc)) = &d.hi {
                let op = if *inc { ">" } else { ">=" };
                return format!("{} | {} {op} {}", branch.expr_raw, pw.var, rbig_to_plain(hi));
            }
        }
        if d.hi.is_none() {
            if let Some((lo, inc)) = &d.lo {
                let op = if *inc { "<" } else { "<=" };
                return format!("{} | {} {op} {}", branch.expr_raw, pw.var, rbig_to_plain(lo));
            }
        }
    }
    branch.expr_raw.clone()
}

pub(crate) fn evaluate_parsed_piecewise(
    pw: &ParsedPiecewise,
    env: &BTreeMap<String, ExactValue>,
) -> Result<PiecewiseEvalResult, MathError> {
    let var = &pw.var;
    let fname = pw.fn_name.as_deref().unwrap_or("f");
    let expr_latex = build_cases_latex(pw);
    let domain_warnings = detect_domain_overlaps(pw);

    let mut steps: Vec<LinearStep> = Vec::new();
    steps.push(LinearStep::new(
        LinearStepKind::Initial,
        format!(
            "Fungsi sebagian memiliki {} cabang terdefinisi menurut syarat nilai ${var}$",
            pw.branches.len()
        ),
        format!("{fname}({var})"),
        expr_latex.clone(),
    ));

    if !domain_warnings.is_empty() {
        let warn_subs: Vec<LinearStep> = domain_warnings
            .iter()
            .enumerate()
            .map(|(i, w)| {
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    w.clone(),
                    format!(r"\text{{Peringatan }}{}", i + 1),
                    r"\text{Cek ulang batas}",
                )
            })
            .collect();
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Ditemukan irisan domain antar cabang dengan rumus yang berbeda",
                r"\text{Irisan domain}",
                format!(r"{}\;\text{{peringatan}}", domain_warnings.len()),
            )
            .with_sub_steps(warn_subs),
        );
    }

    // 1. Optional exact point evaluation (`x = c` or `f(c)`).
    let mut eval_point_dto: Option<(f64, f64, String, String)> = None;
    let mut point_summary_display: Option<String> = None;
    let mut point_summary_latex: Option<String> = None;

    if let Some((ev_var, ev_val)) = &pw.eval_at {
        let c_tex = rbig_to_latex(ev_val);
        let c_f64 = rbig_to_f64(ev_val);
        if let Some((b_idx, branch)) = find_branch_for_point(pw, ev_val) {
            if let Some(val) = eval_branch_at_rbig(branch, var, ev_val, env) {
                let val_tex = val.to_latex();
                let val_plain = val.to_string();
                let val_f64 = val.to_f64();
                eval_point_dto = Some((c_f64, val_f64, c_tex.clone(), val_tex.clone()));
                point_summary_display = Some(format!("{fname}({}) = {val_plain}", rbig_to_plain(ev_val)));
                point_summary_latex = Some(format!("{fname}({c_tex}) = {val_tex}"));

                let subs = vec![
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Nilai ${ev_var} = {c_tex}$ memenuhi syarat cabang {} (${}$)",
                            b_idx + 1,
                            branch.domain.cond_latex
                        ),
                        format!("{ev_var} = {c_tex}"),
                        branch.domain.cond_latex.clone(),
                    ),
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Substitusi ${var} = {c_tex}$ ke rumus ${}$ menghasilkan ${val_tex}$",
                            branch.expr_latex
                        ),
                        format!("{fname}({c_tex})"),
                        val_tex.clone(),
                    ),
                ];
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Evaluasi titik ${ev_var} = {c_tex}$ memakai cabang {} (${}$)",
                            b_idx + 1,
                            branch.expr_latex
                        ),
                        format!("{fname}({c_tex})"),
                        val_tex,
                    )
                    .with_sub_steps(subs),
                );
            } else {
                point_summary_display =
                    Some(format!("Tidak terdefinisi pada {ev_var} = {}", rbig_to_plain(ev_val)));
                point_summary_latex =
                    Some(format!(r"\text{{Tidak terdefinisi pada }}\;{ev_var} = {c_tex}"));
                steps.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Cabang {} terpilih untuk ${ev_var} = {c_tex}$, tetapi rumusnya tidak terdefinisi di titik ini (misalnya pembagian nol)",
                        b_idx + 1
                    ),
                    format!("{fname}({c_tex})"),
                    r"\text{Tidak terdefinisi}",
                ));
            }
        } else {
            point_summary_display =
                Some(format!("Tidak terdefinisi pada {ev_var} = {}", rbig_to_plain(ev_val)));
            point_summary_latex =
                Some(format!(r"\text{{Tidak terdefinisi pada }}\;{ev_var} = {c_tex}"));
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Titik ${ev_var} = {c_tex}$ berada di celah luar semua syarat cabang, sehingga fungsi tidak terdefinisi di sini"
                ),
                format!("{fname}({c_tex})"),
                r"\text{Tidak terdefinisi}",
            ));
        }
    }

    // 2. Boundary continuity analysis & filled/hollow graph endpoint markers.
    let boundaries = collect_sorted_boundaries(pw);
    let mut continuities: Vec<PiecewiseContinuityItem> = Vec::new();
    let mut markers: Vec<PiecewiseBoundaryMarker> = Vec::new();

    for c in &boundaries {
        let c_tex = rbig_to_latex(c);
        let c_f64 = rbig_to_f64(c);

        let left_branch = find_branch_left_of(pw, c);
        let right_branch = find_branch_right_of(pw, c);
        let at_branch = find_branch_for_point(pw, c);

        let left_lim =
            left_branch.and_then(|(_, b)| eval_branch_one_sided_limit(b, var, c, false, env));
        let right_lim =
            right_branch.and_then(|(_, b)| eval_branch_one_sided_limit(b, var, c, true, env));
        let f_at = at_branch.and_then(|(_, b)| eval_branch_at_rbig(b, var, c, env));

        let kind = match (&left_lim, &right_lim, &f_at) {
            (Some(l), Some(r), Some(fv))
                if exact_values_equal(l, r) && exact_values_equal(l, fv) =>
            {
                PiecewiseContinuityKind::Continuous
            }
            (Some(l), Some(r), _) if exact_values_equal(l, r) => {
                PiecewiseContinuityKind::RemovableHole
            }
            (Some(l), Some(r), _) if !exact_values_equal(l, r) => {
                PiecewiseContinuityKind::JumpDiscontinuity
            }
            _ => PiecewiseContinuityKind::OneSidedOrUndefined,
        };

        let left_tex = left_lim
            .as_ref()
            .map_or_else(|| r"\text{tidak ada}".to_string(), ExactValue::to_latex);
        let right_tex = right_lim
            .as_ref()
            .map_or_else(|| r"\text{tidak ada}".to_string(), ExactValue::to_latex);
        let f_at_tex = f_at
            .as_ref()
            .map_or_else(|| r"\text{tidak terdefinisi}".to_string(), ExactValue::to_latex);

        // Emit filled (●) vs hollow (○) endpoint markers for 2D Graph Studio.
        if let Some(fv) = &f_at {
            let yf = fv.to_f64();
            if yf.is_finite() {
                push_unique_marker(
                    &mut markers,
                    PiecewiseBoundaryMarker {
                        x: c_f64,
                        y: yf,
                        x_latex: c_tex.clone(),
                        y_latex: fv.to_latex(),
                        closed: true,
                        label: format!("({}, {})", rbig_to_plain(c), fv),
                    },
                );
            }
        }
        if let (Some((_, lb)), Some(lv)) = (left_branch, &left_lim) {
            let yf = lv.to_f64();
            if yf.is_finite() {
                let closed = lb.domain.contains_rbig(c)
                    && f_at.as_ref().is_some_and(|fv| exact_values_equal(fv, lv));
                if !closed {
                    push_unique_marker(
                        &mut markers,
                        PiecewiseBoundaryMarker {
                            x: c_f64,
                            y: yf,
                            x_latex: c_tex.clone(),
                            y_latex: lv.to_latex(),
                            closed: false,
                            label: format!("({}, {}) terbuka", rbig_to_plain(c), lv),
                        },
                    );
                }
            }
        }
        if let (Some((_, rb)), Some(rv)) = (right_branch, &right_lim) {
            let yf = rv.to_f64();
            if yf.is_finite() {
                let closed = rb.domain.contains_rbig(c)
                    && f_at.as_ref().is_some_and(|fv| exact_values_equal(fv, rv));
                if !closed {
                    push_unique_marker(
                        &mut markers,
                        PiecewiseBoundaryMarker {
                            x: c_f64,
                            y: yf,
                            x_latex: c_tex.clone(),
                            y_latex: rv.to_latex(),
                            closed: false,
                            label: format!("({}, {}) terbuka", rbig_to_plain(c), rv),
                        },
                    );
                }
            }
        }

        let summary_text = match kind {
            PiecewiseContinuityKind::Continuous => format!(
                "Kontinu di ${var} = {c_tex}$ karena limit kiri, limit kanan, dan nilai fungsi sama-sama ${f_at_tex}$."
            ),
            PiecewiseContinuityKind::JumpDiscontinuity => format!(
                "Diskontinu lompat di ${var} = {c_tex}$ karena limit kiri ${left_tex}$ berbeda dengan limit kanan ${right_tex}$."
            ),
            PiecewiseContinuityKind::RemovableHole => format!(
                "Diskontinu lubang di ${var} = {c_tex}$ karena limit kiri dan kanan sama (${left_tex}$), tetapi nilai fungsi di titik ini ${f_at_tex}$."
            ),
            PiecewiseContinuityKind::OneSidedOrUndefined => format!(
                "Batas terbuka atau sepihak di ${var} = {c_tex}$ (limit kiri: ${left_tex}$, limit kanan: ${right_tex}$, nilai titik: ${f_at_tex}$)."
            ),
        };

        let status_label = kind.label_id().to_string();
        let subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Limit dari kiri menuju ${var} = {c_tex}^-$"),
                format!(r"\lim_{{{var} \to {c_tex}^-}} {fname}({var})"),
                left_tex.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Limit dari kanan menuju ${var} = {c_tex}^+$"),
                format!(r"\lim_{{{var} \to {c_tex}^+}} {fname}({var})"),
                right_tex.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Nilai fungsi tepat di ${var} = {c_tex}$"),
                format!("{fname}({c_tex})"),
                f_at_tex.clone(),
            ),
        ];

        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                summary_text.clone(),
                format!("{var} = {c_tex}"),
                format!(r"\text{{{status_label}}}"),
            )
            .with_sub_steps(subs),
        );

        continuities.push(PiecewiseContinuityItem {
            x: c_f64,
            x_latex: c_tex,
            left_limit_latex: left_tex,
            right_limit_latex: right_tex,
            value_latex: f_at_tex,
            kind,
            status_label,
        });
    }

    // Build final summary (point evaluation takes headline when requested, alongside continuity summary).
    let continuity_plain = if continuities.is_empty() {
        format!("{} cabang terdefinisi", pw.branches.len())
    } else {
        continuities
            .iter()
            .map(|c| format!("{} di {} = {}", c.status_label, var, c.x_latex))
            .collect::<Vec<_>>()
            .join("; ")
    };

    let (display, summary_latex) = if let (Some(pd), Some(pl)) =
        (point_summary_display, point_summary_latex)
    {
        let full_disp = if continuities.is_empty() {
            pd
        } else {
            format!("{pd} ({continuity_plain})")
        };
        (full_disp, pl)
    } else if let Some(first) = continuities.first() {
        let tex = if continuities.len() == 1 {
            format!(
                r"\text{{{}}}\;\text{{di}}\;{var} = {}",
                first.status_label, first.x_latex
            )
        } else {
            continuities
                .iter()
                .map(|c| format!(r"\text{{{}}}\;({var} = {})", c.status_label, c.x_latex))
                .collect::<Vec<_>>()
                .join(r",\;")
        };
        (continuity_plain.clone(), tex)
    } else {
        (
            format!("Fungsi sebagian ({} cabang)", pw.branches.len()),
            format!(r"\text{{Fungsi sebagian}}\;({}\;\text{{cabang}})", pw.branches.len()),
        )
    };

    let conclude_left = if summary_latex.contains('=') {
        summary_latex.clone()
    } else {
        format!("{fname}({var})")
    };
    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        format!("Ringkasan fungsi sebagian: {display}"),
        conclude_left,
        summary_latex.clone(),
    ));

    // Build 2D Graph Studio branch DTOs.
    let branch_dtos: Vec<PiecewiseBranchDto> = pw
        .branches
        .iter()
        .map(|b| {
            let (lo, lo_inc, hi, hi_inc, excluded) = b.domain.to_graph_bounds();
            let graph_expr = if b.domain.is_else {
                compute_else_graph_expr(pw, b)
            } else {
                format!("{} | {}", b.expr_raw, b.domain.raw_cond)
            };
            PiecewiseBranchDto {
                expr_raw: b.expr_raw.clone(),
                expr_latex: b.expr_latex.clone(),
                cond_raw: b.domain.raw_cond.clone(),
                cond_latex: b.domain.cond_latex.clone(),
                graph_expr,
                lo,
                lo_inclusive: lo_inc,
                hi,
                hi_inclusive: hi_inc,
                excluded,
                is_else: b.domain.is_else,
                is_point: b.domain.point_eq.is_some(),
            }
        })
        .collect();

    let visual = PiecewiseVisualTrace {
        var: var.clone(),
        cases_latex: expr_latex.clone(),
        branches: branch_dtos,
        markers,
        continuities,
        domain_warnings,
        eval_point: eval_point_dto,
    };

    Ok(PiecewiseEvalResult {
        method_title: "Analisis Fungsi Sebagian (Piecewise)".into(),
        expr_latex,
        display,
        summary_latex,
        visual,
        steps,
    })
}
