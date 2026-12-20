//! Humanized step-by-step and `Dari mana?` (`sub_steps`) builders for Proglin.

use dashu::base::Abs;
use dashu::rational::RBig;

use crate::steps::{LinearStep, LinearStepKind};

use super::solver::{ExactCorner, SolvedProglin, rbig_to_f64};
use super::{
    ConstraintRel, LinearConstraint, LinearObjective, LinearProgVisualTrace, LpCornerPoint,
    LpLineSpec, LpStatus, ParsedProglin,
};

pub(crate) fn fmt_rbig_plain(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
}

pub(crate) fn fmt_rbig_tex(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else if r < &RBig::ZERO {
        format!(r"-\frac{{{}}}{{{}}}", r.numerator().clone().abs(), r.denominator())
    } else {
        format!(r"\frac{{{}}}{{{}}}", r.numerator(), r.denominator())
    }
}

pub(crate) fn fmt_linear_expr_tex(
    a: &RBig,
    b: &RBig,
    c0: &RBig,
    var_x: &str,
    var_y: &str,
) -> String {
    let mut parts: Vec<String> = Vec::new();
    let push_term = |parts: &mut Vec<String>, coeff: &RBig, var: &str| {
        if coeff.is_zero() {
            return;
        }
        let neg = coeff < &RBig::ZERO;
        let abs_c = coeff.clone().abs();
        let coeff_str = if abs_c == RBig::ONE {
            String::new()
        } else {
            fmt_rbig_tex(&abs_c)
        };
        if parts.is_empty() {
            if neg {
                parts.push(format!("-{coeff_str}{var}"));
            } else {
                parts.push(format!("{coeff_str}{var}"));
            }
        } else if neg {
            parts.push(format!("- {coeff_str}{var}"));
        } else {
            parts.push(format!("+ {coeff_str}{var}"));
        }
    };

    push_term(&mut parts, a, var_x);
    push_term(&mut parts, b, var_y);
    if !c0.is_zero() || parts.is_empty() {
        if parts.is_empty() {
            parts.push(fmt_rbig_tex(c0));
        } else if c0 < &RBig::ZERO {
            parts.push(format!("- {}", fmt_rbig_tex(&c0.clone().abs())));
        } else {
            parts.push(format!("+ {}", fmt_rbig_tex(c0)));
        }
    }
    parts.join(" ")
}

pub(crate) fn fmt_linear_expr_plain(
    a: &RBig,
    b: &RBig,
    c0: &RBig,
    var_x: &str,
    var_y: &str,
) -> String {
    let mut parts: Vec<String> = Vec::new();
    let push_term = |parts: &mut Vec<String>, coeff: &RBig, var: &str| {
        if coeff.is_zero() {
            return;
        }
        let neg = coeff < &RBig::ZERO;
        let abs_c = coeff.clone().abs();
        let coeff_str = if abs_c == RBig::ONE {
            String::new()
        } else if abs_c.denominator().is_one() {
            abs_c.numerator().to_string()
        } else {
            format!("({}/{})*", abs_c.numerator(), abs_c.denominator())
        };
        if parts.is_empty() {
            if neg {
                parts.push(format!("-{coeff_str}{var}"));
            } else {
                parts.push(format!("{coeff_str}{var}"));
            }
        } else if neg {
            parts.push(format!("- {coeff_str}{var}"));
        } else {
            parts.push(format!("+ {coeff_str}{var}"));
        }
    };

    push_term(&mut parts, a, var_x);
    push_term(&mut parts, b, var_y);
    if !c0.is_zero() || parts.is_empty() {
        if parts.is_empty() {
            parts.push(fmt_rbig_plain(c0));
        } else if c0 < &RBig::ZERO {
            parts.push(format!("- {}", fmt_rbig_plain(&c0.clone().abs())));
        } else {
            parts.push(format!("+ {}", fmt_rbig_plain(c0)));
        }
    }
    parts.join(" ")
}

fn fmt_rel_tex(rel: ConstraintRel) -> &'static str {
    match rel {
        ConstraintRel::Le => r"\le",
        ConstraintRel::Ge => r"\ge",
        ConstraintRel::Lt => "<",
        ConstraintRel::Gt => ">",
        ConstraintRel::Eq => "=",
    }
}

fn fmt_rel_plain(rel: ConstraintRel) -> &'static str {
    match rel {
        ConstraintRel::Le => "<=",
        ConstraintRel::Ge => ">=",
        ConstraintRel::Lt => "<",
        ConstraintRel::Gt => ">",
        ConstraintRel::Eq => "=",
    }
}

fn fmt_constraint_tex(c: &LinearConstraint, var_x: &str, var_y: &str) -> String {
    let lhs = fmt_linear_expr_tex(&c.a, &c.b, &RBig::ZERO, var_x, var_y);
    let rhs = fmt_rbig_tex(&c.rhs);
    format!("{lhs} {} {rhs}", fmt_rel_tex(c.rel))
}

fn fmt_boundary_eq_tex(c: &LinearConstraint, var_x: &str, var_y: &str) -> String {
    let lhs = fmt_linear_expr_tex(&c.a, &c.b, &RBig::ZERO, var_x, var_y);
    let rhs = fmt_rbig_tex(&c.rhs);
    format!("{lhs} = {rhs}")
}

fn fmt_constraint_graph_expr(c: &LinearConstraint) -> String {
    // Studio Grafik 2D plots in (x, y) coordinates.
    let lhs = fmt_linear_expr_plain(&c.a, &c.b, &RBig::ZERO, "x", "y");
    let rhs = fmt_rbig_plain(&c.rhs);
    format!("{lhs} {} {rhs}", fmt_rel_plain(c.rel))
}

fn fmt_eval_corner_substep(
    corner: &ExactCorner,
    obj: &LinearObjective,
    kind_lower: &str,
) -> LinearStep {
    let u_tex = fmt_rbig_tex(&corner.u);
    let v_tex = fmt_rbig_tex(&corner.v);
    let z_tex = fmt_rbig_tex(&corner.z);

    let tu = &obj.cu * &corner.u;
    let tv = &obj.cv * &corner.v;

    let mut raw_parts: Vec<String> = Vec::new();
    let mut eval_parts: Vec<String> = Vec::new();

    if !obj.cu.is_zero() {
        let cu_tex = fmt_rbig_tex(&obj.cu);
        raw_parts.push(format!(r"{cu_tex}\left({u_tex}\right)"));
        eval_parts.push(fmt_rbig_tex(&tu));
    }
    if !obj.cv.is_zero() {
        if raw_parts.is_empty() {
            let cv_tex = fmt_rbig_tex(&obj.cv);
            raw_parts.push(format!(r"{cv_tex}\left({v_tex}\right)"));
            eval_parts.push(fmt_rbig_tex(&tv));
        } else {
            let neg_cv = obj.cv < RBig::ZERO;
            let abs_cv = fmt_rbig_tex(&obj.cv.clone().abs());
            if neg_cv {
                raw_parts.push(format!(r"- {abs_cv}\left({v_tex}\right)"));
            } else {
                raw_parts.push(format!(r"+ {abs_cv}\left({v_tex}\right)"));
            }
            if tv < RBig::ZERO {
                eval_parts.push(format!("- {}", fmt_rbig_tex(&tv.clone().abs())));
            } else {
                eval_parts.push(format!("+ {}", fmt_rbig_tex(&tv)));
            }
        }
    }
    if !obj.c0.is_zero() || raw_parts.is_empty() {
        if raw_parts.is_empty() {
            raw_parts.push(fmt_rbig_tex(&obj.c0));
            eval_parts.push(fmt_rbig_tex(&obj.c0));
        } else if obj.c0 < RBig::ZERO {
            let abs_c0 = fmt_rbig_tex(&obj.c0.clone().abs());
            raw_parts.push(format!("- {abs_c0}"));
            eval_parts.push(format!("- {abs_c0}"));
        } else {
            let pos_c0 = fmt_rbig_tex(&obj.c0);
            raw_parts.push(format!("+ {pos_c0}"));
            eval_parts.push(format!("+ {pos_c0}"));
        }
    }

    let raw_join = raw_parts.join(" ");
    let eval_join = eval_parts.join(" ");
    let eq = if eval_join == z_tex {
        format!(r"Z\left({u_tex}, {v_tex}\right) = {raw_join} = {z_tex}")
    } else {
        format!(r"Z\left({u_tex}, {v_tex}\right) = {raw_join} = {eval_join} = {z_tex}")
    };

    let desc = if corner.is_optimal {
        format!(
            "Titik $({u_tex}, {v_tex})$ memberi nilai {kind_lower} $Z = {z_tex}$"
        )
    } else {
        format!("Substitusi titik $({u_tex}, {v_tex})$ ke fungsi tujuan $Z$")
    };
    LinearStep::new(LinearStepKind::CombineLikeTerms, desc, eq.clone(), eq)
}

fn build_intersection_substeps(
    problem: &ParsedProglin,
    corners: &[ExactCorner],
) -> Vec<LinearStep> {
    let mut subs = Vec::new();
    for corner in corners.iter().take(8) {
        let u_tex = fmt_rbig_tex(&corner.u);
        let v_tex = fmt_rbig_tex(&corner.v);
        if let Some((i, j)) = corner.from_pair {
            let eq1 = fmt_boundary_eq_tex(&problem.constraints[i], &problem.var_x, &problem.var_y);
            let eq2 = fmt_boundary_eq_tex(&problem.constraints[j], &problem.var_x, &problem.var_y);
            let desc = format!(
                "Potongkan garis batas ${eq1}$ dan ${eq2}$ untuk memperoleh titik pojok"
            );
            let expr = format!(
                r"\left({u_tex}, {v_tex}\right)"
            );
            let lhs = format!(r"{eq1},\;{eq2}");
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                desc,
                lhs,
                expr,
            ));
        }
    }
    subs
}

pub(crate) fn build_proglin_output(
    problem: &ParsedProglin,
    solved: &SolvedProglin,
    search_line_mode: bool,
) -> (
    String,
    String,
    String,
    String,
    String,
    LinearProgVisualTrace,
    Vec<LinearStep>,
) {
    let kind_word = if problem.maximize { "Maksimum" } else { "Minimum" };
    let kind_lower = if problem.maximize { "maksimum" } else { "minimum" };
    let method_id = if search_line_mode {
        "sma_linear_prog_selidik".to_string()
    } else {
        "sma_linear_prog".to_string()
    };
    let method_title = if search_line_mode {
        format!("Program Linear 2 Variabel (Garis Selidik · {kind_word})")
    } else {
        format!("Program Linear 2 Variabel (Uji Titik Pojok · {kind_word})")
    };

    let obj_tex = fmt_linear_expr_tex(
        &problem.objective.cu,
        &problem.objective.cv,
        &problem.objective.c0,
        &problem.var_x,
        &problem.var_y,
    );
    let obj_plain = fmt_linear_expr_plain(
        &problem.objective.cu,
        &problem.objective.cv,
        &problem.objective.c0,
        &problem.var_x,
        &problem.var_y,
    );
    let expr_latex = format!(r"\text{{proglin}}({obj_tex})");

    let constraints_tex: Vec<String> = problem
        .constraints
        .iter()
        .map(|c| fmt_constraint_tex(c, &problem.var_x, &problem.var_y))
        .collect();
    let constraint_exprs: Vec<String> = problem
        .constraints
        .iter()
        .map(fmt_constraint_graph_expr)
        .collect();

    let lines: Vec<LpLineSpec> = problem
        .constraints
        .iter()
        .map(|c| LpLineSpec {
            label: c.label.clone(),
            a: rbig_to_f64(&c.a),
            b: rbig_to_f64(&c.b),
            c: rbig_to_f64(&c.rhs),
            is_le: matches!(c.rel, ConstraintRel::Le | ConstraintRel::Lt),
        })
        .collect();

    let visual_corners: Vec<LpCornerPoint> = solved
        .corners
        .iter()
        .map(|c| LpCornerPoint {
            x_str: fmt_rbig_plain(&c.u),
            y_str: fmt_rbig_plain(&c.v),
            x_f64: rbig_to_f64(&c.u),
            y_f64: rbig_to_f64(&c.v),
            z_str: fmt_rbig_plain(&c.z),
            z_f64: rbig_to_f64(&c.z),
            is_optimal: c.is_optimal,
        })
        .collect();

    let optimal_points: Vec<(f64, f64)> = solved
        .optimal_indices
        .iter()
        .map(|&idx| {
            let c = &solved.corners[idx];
            (rbig_to_f64(&c.u), rbig_to_f64(&c.v))
        })
        .collect();

    let constraint_subs: Vec<LinearStep> = problem
        .constraints
        .iter()
        .take(8)
        .enumerate()
        .map(|(i, c)| {
            let tex = fmt_constraint_tex(c, &problem.var_x, &problem.var_y);
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Kendala {}", i + 1),
                tex.clone(),
                tex,
            )
        })
        .collect();

    let step1_constraints_rhs = if constraints_tex.len() <= 4 {
        constraints_tex.join(r",\;")
    } else {
        format!(r"{}\;\text{{kendala linear}}", constraints_tex.len())
    };
    let step1 = LinearStep::new(
        LinearStepKind::Initial,
        format!(
            "Tuliskan fungsi tujuan $Z = {obj_tex}$ ({kind_lower}) beserta {} kendala linearnya",
            problem.constraints.len()
        ),
        format!(r"Z = {obj_tex}"),
        step1_constraints_rhs,
    )
    .with_sub_steps(constraint_subs);

    let (status_str, opt_x_str, opt_y_str, opt_z_str, opt_z_f64, display, summary_latex, status_note, steps) =
        match solved.status {
            LpStatus::Infeasible => {
                let note = "Kendala saling bertentangan sehingga tidak ada satu pun titik yang memenuhi seluruh pertidaksamaan."
                    .to_string();
                let steps = vec![
                    step1,
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        "Tidak ditemukan irisan yang memenuhi seluruh kendala secara bersamaan. Daerah layak kosong sehingga nilai optimum tidak ada.",
                        r"\text{Daerah layak}",
                        r"\emptyset\;(\text{kosong})",
                    ),
                ];
                (
                    "infeasible".to_string(),
                    "-".to_string(),
                    "-".to_string(),
                    "Tidak ada".to_string(),
                    None,
                    "Daerah layak kosong (tidak ada solusi)".to_string(),
                    r"\text{Daerah layak kosong}".to_string(),
                    Some(note),
                    steps,
                )
            }
            LpStatus::Unbounded => {
                let (ru_tex, rv_tex) = solved
                    .unbounded_ray
                    .as_ref()
                    .map(|(ru, rv)| (fmt_rbig_tex(ru), fmt_rbig_tex(rv)))
                    .unwrap_or_else(|| ("1".into(), "1".into()));
                let dir_word = if problem.maximize {
                    "terus membesar tanpa batas"
                } else {
                    "terus mengecil tanpa batas"
                };
                let note = format!(
                    "Daerah layak terbuka ke arah ({ru_tex}, {rv_tex}) sehingga nilai Z {dir_word}."
                );
                let mut steps = vec![step1];
                if !solved.corners.is_empty() {
                    let corner_list: Vec<String> = solved
                        .corners
                        .iter()
                        .take(6)
                        .map(|c| format!(r"\left({}, {}\right)", fmt_rbig_tex(&c.u), fmt_rbig_tex(&c.v)))
                        .collect();
                    steps.push(
                        LinearStep::new(
                            LinearStepKind::CombineLikeTerms,
                            format!(
                                "Terdapat {} titik pojok batas, tetapi daerah layak masih terbuka ke arah vektor $({ru_tex}, {rv_tex})$",
                                solved.corners.len()
                            ),
                            r"\text{Arah terbuka}",
                            corner_list.join(r",\;")
                        )
                        .with_sub_steps(build_intersection_substeps(problem, &solved.corners)),
                    );
                }
                let conclude_desc = if search_line_mode {
                    format!(
                        "Garis selidik ${obj_tex} = k$ dapat digeser terus ke arah $({ru_tex}, {rv_tex})$ tanpa pernah meninggalkan daerah layak, sehingga nilai {kind_lower} tak terbatas."
                    )
                } else {
                    format!(
                        "Di sepanjang arah $({ru_tex}, {rv_tex})$, seluruh kendala tetap terpenuhi sementara nilai $Z$ {dir_word}. Nilai {kind_lower} tak terbatas."
                    )
                };
                let conclude_rhs = if problem.maximize {
                    r"\text{Nilai maksimum tak terbatas}"
                } else {
                    r"\text{Nilai minimum tak terbatas}"
                };
                steps.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    conclude_desc,
                    format!(r"Z_{{\text{{{kind_word}}}}}"),
                    conclude_rhs,
                ));
                let disp = format!("Nilai {kind_lower} tak terbatas");
                (
                    "unbounded".to_string(),
                    "-".to_string(),
                    "-".to_string(),
                    "Tak terbatas".to_string(),
                    None,
                    disp,
                    conclude_rhs.to_string(),
                    Some(note),
                    steps,
                )
            }
            LpStatus::Optimal | LpStatus::MultipleOptimal | LpStatus::OpenBoundary => {
                let opt_z = solved.opt_z.as_ref().expect("optimal status has opt_z");
                let first_opt = &solved.corners[solved.optimal_indices[0]];
                let opt_x_plain = fmt_rbig_plain(&first_opt.u);
                let opt_y_plain = fmt_rbig_plain(&first_opt.v);
                let opt_z_plain = fmt_rbig_plain(opt_z);
                let opt_x_tex = fmt_rbig_tex(&first_opt.u);
                let opt_y_tex = fmt_rbig_tex(&first_opt.v);
                let opt_z_tex = fmt_rbig_tex(opt_z);

                let corner_list_tex: String = solved
                    .corners
                    .iter()
                    .take(6)
                    .map(|c| format!(r"\left({}, {}\right)", fmt_rbig_tex(&c.u), fmt_rbig_tex(&c.v)))
                    .collect::<Vec<_>>()
                    .join(r",\;");

                let inter_subs = build_intersection_substeps(problem, &solved.corners);
                let step2 = LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!(
                        "Tentukan seluruh {} titik pojok yang memenuhi semua kendala",
                        solved.corners.len()
                    ),
                    r"\text{Titik pojok}",
                    if corner_list_tex.is_empty() {
                        format!(r"{}\;\text{{titik layak}}", solved.corners.len())
                    } else {
                        corner_list_tex
                    },
                )
                .with_sub_steps(inter_subs);

                let eval_subs: Vec<LinearStep> = solved
                    .corners
                    .iter()
                    .take(8)
                    .map(|c| fmt_eval_corner_substep(c, &problem.objective, kind_lower))
                    .collect();

                let step3 = if search_line_mode {
                    let shift_dir = if problem.maximize {
                        "sejauh mungkin searah kenaikan nilai $k$"
                    } else {
                        "sedekat mungkin searah penurunan nilai $k$"
                    };
                    let selidik_eq = format!(r"{obj_tex} = k \implies k = {opt_z_tex}");
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Geser garis selidik ${obj_tex} = k$ sejajar {shift_dir} hingga menyentuh titik pojok terakhir daerah layak"
                        ),
                        selidik_eq.clone(),
                        selidik_eq,
                    )
                    .with_sub_steps(eval_subs)
                } else {
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Uji nilai fungsi tujuan $Z = {obj_tex}$ pada setiap titik pojok"
                        ),
                        format!(r"Z = {obj_tex}"),
                        format!(r"{}\;\text{{titik diuji}}", solved.corners.len()),
                    )
                    .with_sub_steps(eval_subs)
                };

                let (status_key, status_note, conclude_desc, conclude_rhs, display, summary_latex) =
                    match solved.status {
                        LpStatus::MultipleOptimal if solved.optimal_indices.len() >= 2 => {
                            let second_opt = &solved.corners[*solved.optimal_indices.last().unwrap()];
                            let x2_plain = fmt_rbig_plain(&second_opt.u);
                            let y2_plain = fmt_rbig_plain(&second_opt.v);
                            let x2_tex = fmt_rbig_tex(&second_opt.u);
                            let y2_tex = fmt_rbig_tex(&second_opt.v);
                            let note = format!(
                                "Solusi optimum tak tunggal: semua titik pada ruas garis dari ({opt_x_plain}, {opt_y_plain}) sampai ({x2_plain}, {y2_plain}) menghasilkan Z = {opt_z_plain}."
                            );
                            let desc = format!(
                                "Nilai {kind_lower} $Z = {opt_z_tex}$ tercapai sama besar di dua titik pojok, yaitu $({opt_x_tex}, {opt_y_tex})$ dan $({x2_tex}, {y2_tex})$. Setiap titik di sepanjang ruas garis penghubungnya juga memberikan nilai $Z = {opt_z_tex}$."
                            );
                            let rhs = format!(
                                r"{opt_z_tex}\;\text{{di ruas}}\;\left({opt_x_tex}, {opt_y_tex}\right)\;\text{{sampai}}\;\left({x2_tex}, {y2_tex}\right)"
                            );
                            let disp = format!(
                                "Z_{} = {opt_z_plain} di ruas ({opt_x_plain}, {opt_y_plain}) sampai ({x2_plain}, {y2_plain})",
                                if problem.maximize { "max" } else { "min" }
                            );
                            let sum = format!(
                                r"Z = {opt_z_tex}\;\text{{di ruas}}\;\left({opt_x_tex}, {opt_y_tex}\right)\;\text{{sampai}}\;\left({x2_tex}, {y2_tex}\right)"
                            );
                            ("multiple_optimal", Some(note), desc, rhs, disp, sum)
                        }
                        LpStatus::MultipleOptimal => {
                            let note = format!(
                                "Solusi optimum tak tunggal sepanjang garis batas yang memuat ({opt_x_plain}, {opt_y_plain}) dengan nilai Z = {opt_z_plain}."
                            );
                            let desc = format!(
                                "Nilai {kind_lower} $Z = {opt_z_tex}$ tercapai di seluruh titik pada garis batas yang memuat $({opt_x_tex}, {opt_y_tex})$."
                            );
                            let rhs = format!(r"{opt_z_tex}\;\text{{di garis batas}}");
                            let disp = format!(
                                "Z_{} = {opt_z_plain} di garis batas melalui ({opt_x_plain}, {opt_y_plain})",
                                if problem.maximize { "max" } else { "min" }
                            );
                            let sum = format!(r"Z = {opt_z_tex}\;\text{{di garis batas}}");
                            ("multiple_optimal", Some(note), desc, rhs, disp, sum)
                        }
                        LpStatus::OpenBoundary => {
                            let bound_word = if problem.maximize { "supremum" } else { "infimum" };
                            let note = format!(
                                "Titik batas ({opt_x_plain}, {opt_y_plain}) berada pada pertidaksamaan ketat (< atau >), sehingga Z = {opt_z_plain} hanya menjadi nilai batas ({bound_word}) dan tidak dicapai di dalam daerah terbuka."
                            );
                            let desc = format!(
                                "Batas nilai {kind_lower} mendekati $Z = {opt_z_tex}$ di titik batas $({opt_x_tex}, {opt_y_tex})$. Karena kendala memakai tanda ketat ($<$ atau $>$), titik tersebut berada di luar daerah layak sehingga nilai $Z = {opt_z_tex}$ tidak tercapai tepat di dalam daerah terbuka."
                            );
                            let rhs = format!(
                                r"{opt_z_tex}\;\text{{(batas terbuka di)}}\;\left({opt_x_tex}, {opt_y_tex}\right)"
                            );
                            let disp = format!(
                                "Batas Z_{} = {opt_z_plain} (terbuka) di ({opt_x_plain}, {opt_y_plain})",
                                if problem.maximize { "max" } else { "min" }
                            );
                            let sum = format!(
                                r"Z \to {opt_z_tex}\;\text{{di batas terbuka}}\;\left({opt_x_tex}, {opt_y_tex}\right)"
                            );
                            ("open_boundary", Some(note), desc, rhs, disp, sum)
                        }
                        _ => {
                            let desc = if solved.region_unbounded {
                                format!(
                                    "Meskipun daerah layak terbuka ke satu sisi, nilai {kind_lower} tetap tercapai berhingga pada $Z = {opt_z_tex}$ di titik pojok $({opt_x_tex}, {opt_y_tex})$."
                                )
                            } else {
                                format!(
                                    "Nilai {kind_lower} tercapai pada $Z = {opt_z_tex}$ di titik pojok $({opt_x_tex}, {opt_y_tex})$."
                                )
                            };
                            let rhs = format!(
                                r"{opt_z_tex}\;\text{{di}}\;\left({opt_x_tex}, {opt_y_tex}\right)"
                            );
                            let disp = format!(
                                "Z_{} = {opt_z_plain} di ({opt_x_plain}, {opt_y_plain})",
                                if problem.maximize { "max" } else { "min" }
                            );
                            let sum = format!(
                                r"Z = {opt_z_tex}\;\text{{di}}\;\left({opt_x_tex}, {opt_y_tex}\right)"
                            );
                            ("optimal", None, desc, rhs, disp, sum)
                        }
                    };

                let step4 = LinearStep::new(
                    LinearStepKind::Conclude,
                    conclude_desc,
                    format!(r"Z_{{\text{{{kind_word}}}}}"),
                    conclude_rhs,
                );

                (
                    status_key.to_string(),
                    opt_x_plain,
                    opt_y_plain,
                    opt_z_plain,
                    Some(rbig_to_f64(opt_z)),
                    display,
                    summary_latex,
                    status_note,
                    vec![step1, step2, step3, step4],
                )
            }
        };

    let visual = LinearProgVisualTrace {
        maximize: problem.maximize,
        objective_label: format!("{kind_word} Z = {obj_plain}"),
        lines,
        polygon: solved.display_polygon.clone(),
        corners: visual_corners,
        opt_x_str,
        opt_y_str,
        opt_z_str,
        var_x: problem.var_x.clone(),
        var_y: problem.var_y.clone(),
        status: status_str,
        constraint_exprs,
        objective_expr: obj_plain,
        obj_cx: rbig_to_f64(&problem.objective.cu),
        obj_cy: rbig_to_f64(&problem.objective.cv),
        obj_c0: rbig_to_f64(&problem.objective.c0),
        opt_z_f64,
        optimal_points,
        status_note,
        search_line_mode,
    };

    (
        method_id,
        method_title,
        expr_latex,
        display,
        summary_latex,
        visual,
        steps,
    )
}
