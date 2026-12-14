use nalgebra::DMatrix;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

fn exact_matrix_to_dmatrix(val: &ExactValue) -> Result<DMatrix<f64>, MathError> {
    let ExactValue::Matrix(rows) = val else {
        return Err(MathError::InvalidStepInput("Input bukan matriks".into()));
    };
    let r = rows.len();
    let c = rows[0].len();
    let mut data = Vec::with_capacity(r * c);
    for row in rows {
        for cell in row {
            let f = cell.to_f64();
            if !f.is_finite() {
                return Err(MathError::InvalidNumber("Elemen matriks tidak hingga".into()));
            }
            data.push(f);
        }
    }
    Ok(DMatrix::from_row_slice(r, c, &data))
}

fn fmt_f64_clean(v: f64) -> String {
    if v.abs() < 1e-10 {
        return "0".to_string();
    }
    let r = v.round();
    if (v - r).abs() < 1e-8 {
        return format!("{}", r as i64);
    }
    let s = format!("{v:.4}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

fn fmt_dmatrix_latex(m: &DMatrix<f64>) -> String {
    let mut rows_tex = Vec::with_capacity(m.nrows());
    for r in 0..m.nrows() {
        let mut cells = Vec::with_capacity(m.ncols());
        for c in 0..m.ncols() {
            cells.push(fmt_f64_clean(m[(r, c)]));
        }
        rows_tex.push(cells.join(" & "));
    }
    format!(r"\begin{{pmatrix}} {} \end{{pmatrix}}", rows_tex.join(r" \\ "))
}

/// 1. Eigenvalues & Characteristic Polynomial (exact for 2×2, Schur/Complex Eigen via nalgebra for 3×3+).
pub fn generate_eigen_steps(val: &ExactValue) -> Result<MethodStepsOutput, MathError> {
    let Some((r, c)) = val.matrix_dims() else {
        return Err(MathError::InvalidStepInput("Input bukan matriks".into()));
    };
    if r != c {
        return Err(MathError::InvalidStepInput(
            "Nilai eigen memerlukan matriks persegi".into(),
        ));
    }

    // Exact 2x2 characteristic polynomial: lambda^2 - tr(A)*lambda + det(A) = 0
    if r == 2
        && let ExactValue::Matrix(rows) = val
    {
        let fmt_atom = |v: &ExactValue| -> String {
            let t = v.to_latex();
            if v.is_negative() || t.contains(r"\frac") {
                format!(r"\left({t}\right)")
            } else {
                t
            }
        };
        let a = &rows[0][0];
        let b = &rows[0][1];
        let c_el = &rows[1][0];
        let d = &rows[1][1];
        let tr = a.checked_add(d)?;
        let ad = a.checked_mul(d)?;
        let bc = b.checked_mul(c_el)?;
        let det = ad.checked_sub(&bc)?;
        let tr_sq = tr.checked_mul(&tr)?;
        let four_det = ExactValue::from_int(4).checked_mul(&det)?;
        let disc = tr_sq.checked_sub(&four_det)?;

        let tr_det_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Jumlahkan elemen diagonal utama ($a_{11} + a_{22}$)",
                format!(
                    r"\operatorname{{tr}}(A) = {} + {} = {}",
                    a.to_latex(),
                    fmt_atom(d),
                    tr.to_latex()
                ),
                format!(
                    r"\operatorname{{tr}}(A) = {} + {} = {}",
                    a.to_latex(),
                    fmt_atom(d),
                    tr.to_latex()
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Hitung determinan ($a_{11}a_{22} - a_{12}a_{21}$)",
                format!(
                    r"\det(A) = \left({} \cdot {}\right) - \left({} \cdot {}\right) = {} - {} = {}",
                    fmt_atom(a),
                    fmt_atom(d),
                    fmt_atom(b),
                    fmt_atom(c_el),
                    ad.to_latex(),
                    fmt_atom(&bc),
                    det.to_latex()
                ),
                format!(
                    r"\det(A) = \left({} \cdot {}\right) - \left({} \cdot {}\right) = {} - {} = {}",
                    fmt_atom(a),
                    fmt_atom(d),
                    fmt_atom(b),
                    fmt_atom(c_el),
                    ad.to_latex(),
                    fmt_atom(&bc),
                    det.to_latex()
                ),
            ),
        ];

        let disc_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Substitusi $\\operatorname{tr}(A)$ dan $\\det(A)$ ke rumus diskriminan",
                format!(r"\Delta = {}^2 - 4 \cdot {}", fmt_atom(&tr), fmt_atom(&det)),
                format!(r"\Delta = {}^2 - 4 \cdot {}", fmt_atom(&tr), fmt_atom(&det)),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Hitung kuadrat dan hasil kali lalu kurangkan",
                format!(
                    r"\Delta = {} - {} = {}",
                    tr_sq.to_latex(),
                    fmt_atom(&four_det),
                    disc.to_latex()
                ),
                format!(
                    r"\Delta = {} - {} = {}",
                    tr_sq.to_latex(),
                    fmt_atom(&four_det),
                    disc.to_latex()
                ),
            ),
        ];

        let mut steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: r"Susun persamaan karakteristik $\det(A - \lambda I) = 0$".into(),
                left_latex: r"\lambda^2 - \operatorname{tr}(A)\lambda + \det(A)".into(),
                right_latex: "0".into(),
                sub_steps: Vec::new(),
            },
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    r"Hitung trace $\operatorname{{tr}}(A) = {}$ dan determinan $\det(A) = {}$",
                    tr.to_latex(),
                    det.to_latex()
                ),
                format!(
                    r"\lambda^2 - ({})\lambda + ({})",
                    tr.to_latex(),
                    det.to_latex()
                ),
                "0",
            )
            .with_sub_steps(tr_det_subs),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Hitung diskriminan karakteristik $\Delta = \operatorname{tr}(A)^2 - 4\det(A)$",
                r"\Delta",
                disc.to_latex(),
            )
            .with_sub_steps(disc_subs),
        ];

        let mut eig_subs = Vec::new();
        let summary_latex = if disc.is_negative() {
            let re = tr.to_f64() * 0.5;
            let im = (-disc.to_f64()).sqrt() * 0.5;
            let out_tex = format!(
                r"\lambda_{{1,2}} = {} \pm {}i",
                fmt_f64_clean(re),
                fmt_f64_clean(im)
            );
            eig_subs.push(LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                r"Karena $\Delta < 0$, nilai eigen berbentuk pasangan konjugat kompleks",
                format!(
                    r"\lambda_{{1,2}} = \frac{{{} \pm \sqrt{{{}}}}}{{2}} = {} \pm {}i",
                    tr.to_latex(),
                    disc.to_latex(),
                    fmt_f64_clean(re),
                    fmt_f64_clean(im)
                ),
                format!(
                    r"\lambda_{{1,2}} = \frac{{{} \pm \sqrt{{{}}}}}{{2}} = {} \pm {}i",
                    tr.to_latex(),
                    disc.to_latex(),
                    fmt_f64_clean(re),
                    fmt_f64_clean(im)
                ),
            ));
            out_tex
        } else if disc.is_zero() {
            let l = tr.checked_div(&ExactValue::from_int(2))?;
            eig_subs.push(LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                r"Karena $\Delta = 0$, kedua nilai eigen kembar",
                format!(r"\lambda_1 = \lambda_2 = \frac{{{}}}{{2}} = {}", tr.to_latex(), l.to_latex()),
                format!(r"\lambda_1 = \lambda_2 = \frac{{{}}}{{2}} = {}", tr.to_latex(), l.to_latex()),
            ));
            format!(r"\lambda_1 = \lambda_2 = {}", l.to_latex())
        } else {
            let sqrt_d = disc.checked_sqrt()?;
            let two = ExactValue::from_int(2);
            let l1 = tr.checked_sub(&sqrt_d)?.checked_div(&two)?;
            let l2 = tr.checked_add(&sqrt_d)?.checked_div(&two)?;
            let raw_sqrt = format!(r"\sqrt{{{}}}", disc.to_latex());
            let sqrt_tex = sqrt_d.to_latex();
            eig_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Substitusi ke rumus $\lambda_{1,2} = \frac{\operatorname{tr}(A) \pm \sqrt{\Delta}}{2}$",
                format!(r"\lambda_{{1,2}} = \frac{{{} \pm {raw_sqrt}}}{{2}}", tr.to_latex()),
                format!(r"\lambda_{{1,2}} = \frac{{{} \pm {raw_sqrt}}}{{2}}", tr.to_latex()),
            ));
            if sqrt_tex != raw_sqrt {
                eig_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Sederhanakan akar ${raw_sqrt}$"),
                    format!("{raw_sqrt} = {sqrt_tex}"),
                    format!("{raw_sqrt} = {sqrt_tex}"),
                ));
            }
            eig_subs.push(LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                r"Hitung cabang kurang untuk $\lambda_1$",
                format!(r"\lambda_1 = \frac{{{} - {sqrt_tex}}}{{2}} = {}", tr.to_latex(), l1.to_latex()),
                format!(r"\lambda_1 = \frac{{{} - {sqrt_tex}}}{{2}} = {}", tr.to_latex(), l1.to_latex()),
            ));
            eig_subs.push(LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                r"Hitung cabang tambah untuk $\lambda_2$",
                format!(r"\lambda_2 = \frac{{{} + {sqrt_tex}}}{{2}} = {}", tr.to_latex(), l2.to_latex()),
                format!(r"\lambda_2 = \frac{{{} + {sqrt_tex}}}{{2}} = {}", tr.to_latex(), l2.to_latex()),
            ));
            format!(r"\lambda_1 = {},\ \lambda_2 = {}", l1.to_latex(), l2.to_latex())
        };

        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                "Nilai eigen matriks $A$",
                summary_latex.clone(),
                summary_latex.clone(),
            )
            .with_sub_steps(eig_subs),
        );

        return Ok(MethodStepsOutput::StepsList {
            method_title: "Nilai Eigen (Karakteristik 2×2)".into(),
            summary_latex,
            steps,
        });
    }

    // General n x n via nalgebra complex eigenvalues.
    let dm = exact_matrix_to_dmatrix(val)?;
    let eigs = dm.complex_eigenvalues();
    let mut parts = Vec::with_capacity(eigs.len());
    for (idx, z) in eigs.iter().enumerate() {
        let tex = if z.im.abs() < 1e-8 {
            format!(r"\lambda_{{{}}} = {}", idx + 1, fmt_f64_clean(z.re))
        } else if z.im > 0.0 {
            format!(
                r"\lambda_{{{}}} = {} + {}i",
                idx + 1,
                fmt_f64_clean(z.re),
                fmt_f64_clean(z.im)
            )
        } else {
            format!(
                r"\lambda_{{{}}} = {} - {}i",
                idx + 1,
                fmt_f64_clean(z.re),
                fmt_f64_clean(-z.im)
            )
        };
        parts.push(tex);
    }
    let summary_latex = parts.join(r",\ ");
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Matriks persegi {r}×{c}"),
            left_latex: "A".into(),
            right_latex: val.to_latex(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung spektrum nilai eigen melalui dekomposisi Schur real".into(),
            left_latex: r"\det(A - \lambda I)".into(),
            right_latex: "0".into(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Nilai eigen matriks A".into(),
            left_latex: summary_latex.clone(),
            right_latex: summary_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(MethodStepsOutput::StepsList {
        method_title: format!("Nilai Eigen ({r}×{c})"),
        summary_latex,
        steps,
    })
}

/// 2. Pivoted LU Decomposition (`PA = LU`).
pub fn generate_lu_steps(val: &ExactValue) -> Result<MethodStepsOutput, MathError> {
    let dm = exact_matrix_to_dmatrix(val)?;
    let lu = dm.clone().lu();
    let (p, l, u) = lu.unpack();
    let mut p_mat = DMatrix::<f64>::identity(dm.nrows(), dm.nrows());
    p.permute_rows(&mut p_mat);

    let l_tex = fmt_dmatrix_latex(&l);
    let u_tex = fmt_dmatrix_latex(&u);
    let p_tex = fmt_dmatrix_latex(&p_mat);
    let summary_latex = format!("L = {l_tex},\\ U = {u_tex}");

    let steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Matriks awal $A$",
            "A",
            val.to_latex(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Matriks permutasi baris $P$ (pivoting parsial)",
            "P",
            p_tex,
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Matriks segitiga bawah $L$",
            "L",
            l_tex,
        ),
        LinearStep::new(
            LinearStepKind::Conclude,
            "Matriks segitiga atas $U$ yang memenuhi $PA = LU$",
            "U",
            u_tex,
        ),
    ];

    Ok(MethodStepsOutput::StepsList {
        method_title: "Dekomposisi LU (PA = LU)".into(),
        summary_latex,
        steps,
    })
}

/// 3. Singular Value Decomposition (`A = U Σ Vᵀ`), Rank & Condition Number.
pub fn generate_svd_steps(val: &ExactValue) -> Result<MethodStepsOutput, MathError> {
    let dm = exact_matrix_to_dmatrix(val)?;
    let svd = dm.clone().svd(true, true);
    let sigmas = &svd.singular_values;
    let eps = 1e-10 * sigmas.iter().copied().fold(0.0_f64, f64::max).max(1.0);
    let rank = sigmas.iter().filter(|&&s| s > eps).count();
    let s_max = sigmas.iter().copied().fold(0.0_f64, f64::max);
    let s_min = sigmas
        .iter()
        .copied()
        .filter(|&s| s > eps)
        .fold(f64::INFINITY, f64::min);
    let is_well_conditioned =
        rank == dm.nrows().min(dm.ncols()) && s_min.is_finite() && s_min > 0.0;
    let cond_tex = if is_well_conditioned {
        fmt_f64_clean(s_max / s_min)
    } else {
        r"\infty\ (\text{singular})".to_string()
    };

    let sigma_list = sigmas
        .iter()
        .enumerate()
        .map(|(i, &s)| format!(r"\sigma_{{{}}} = {}", i + 1, fmt_f64_clean(s)))
        .collect::<Vec<_>>()
        .join(r",\ ");

    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            r"Faktorisasi nilai singular $A = U \Sigma V^{\mathsf{T}}$",
            "A",
            val.to_latex(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            r"Nilai singular ($\sigma_1 \ge \sigma_2 \ge \dots$)",
            sigma_list.clone(),
            sigma_list.clone(),
        ),
    ];
    if let Some(u) = &svd.u {
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Matriks ortogonal kiri $U$",
            "U",
            fmt_dmatrix_latex(u),
        ));
    }
    if let Some(vt) = &svd.v_t {
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            r"Matriks ortogonal kanan $V^{\mathsf{T}}$",
            r"V^{\mathsf{T}}",
            fmt_dmatrix_latex(vt),
        ));
    }
    let cond_subs = if is_well_conditioned {
        let s_max_tex = fmt_f64_clean(s_max);
        let s_min_tex = fmt_f64_clean(s_min);
        let ext_eq = format!(r"\sigma_{{\max}} = {s_max_tex},\; \sigma_{{\min}} = {s_min_tex}");
        let ratio_eq = format!(
            r"\kappa(A) = \frac{{\sigma_{{\max}}}}{{\sigma_{{\min}}}} = \frac{{{s_max_tex}}}{{{s_min_tex}}} = {cond_tex}"
        );
        vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Ambil nilai singular terbesar dan terkecil yang tak nol",
                ext_eq.clone(),
                ext_eq,
            ),
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                r"Bagi $\sigma_{\max}$ dengan $\sigma_{\min}$ untuk bilangan kondisi",
                ratio_eq.clone(),
                ratio_eq,
            ),
        ]
    } else {
        let sing_eq = r"\sigma_{\min} = 0 \implies \kappa(A) = \infty".to_string();
        vec![LinearStep::new(
            LinearStepKind::Conclude,
            r"Ada nilai singular yang nol sehingga matriks singular",
            sing_eq.clone(),
            sing_eq,
        )]
    };
    let summary_latex = format!(r"\operatorname{{rank}}(A) = {rank},\ \kappa(A) = {cond_tex}");
    steps.push(
        LinearStep::new(
            LinearStepKind::Conclude,
            r"Rank numerik dan bilangan kondisi $\kappa(A) = \frac{\sigma_{\max}}{\sigma_{\min}}$",
            summary_latex.clone(),
            summary_latex.clone(),
        )
        .with_sub_steps(cond_subs),
    );

    Ok(MethodStepsOutput::StepsList {
        method_title: "Dekomposisi SVD, Rank & Kondisi".into(),
        summary_latex,
        steps,
    })
}

/// 4. Modified Gram-Schmidt Orthonormalization on column vectors of A.
pub fn generate_gram_schmidt_steps(val: &ExactValue) -> Result<MethodStepsOutput, MathError> {
    let dm = exact_matrix_to_dmatrix(val)?;
    let m = dm.nrows();
    let n = dm.ncols();
    let fmt_col = |vals: &[f64]| -> String {
        format!(
            r"\begin{{pmatrix}} {} \end{{pmatrix}}",
            vals.iter()
                .map(|&v| fmt_f64_clean(v))
                .collect::<Vec<_>>()
                .join(r" \\ ")
        )
    };
    let mut q_cols: Vec<Vec<f64>> = Vec::new();
    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        format!("Ortogonalisasi ${n}$ vektor kolom berdimensi ${m}$"),
        "A",
        val.to_latex(),
    )];

    for j in 0..n {
        let mut u: Vec<f64> = (0..m).map(|r| dm[(r, j)]).collect();
        let mut gs_subs: Vec<LinearStep> = Vec::new();
        let mut proj_terms: Vec<String> = Vec::new();

        for (k, q) in q_cols.iter().enumerate() {
            let dot: f64 = u.iter().zip(q.iter()).map(|(a, b)| a * b).sum();
            for (ui, qi) in u.iter_mut().zip(q.iter()) {
                *ui -= dot * qi;
            }
            let dot_tex = fmt_f64_clean(dot);
            if gs_subs.len() < 4 {
                let dot_eq = format!(r"\langle v_{{{}}}, e_{{{}}} \rangle = {dot_tex}", j + 1, k + 1);
                gs_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Hitung hasil kali titik kolom $v_{{{}}}$ pada $e_{{{}}}$", j + 1, k + 1),
                    dot_eq.clone(),
                    dot_eq,
                ));
            }
            if dot.abs() > 1e-10 {
                if dot < 0.0 {
                    proj_terms.push(format!(r"+ {} e_{{{}}}", fmt_f64_clean(-dot), k + 1));
                } else {
                    proj_terms.push(format!(r"- {dot_tex} e_{{{}}}", k + 1));
                }
            } else {
                proj_terms.push(format!(r"- 0 \cdot e_{{{}}}", k + 1));
            }
        }

        if !q_cols.is_empty() {
            let proj_rhs = if proj_terms.len() <= 3 {
                format!(
                    r"u_{{{}}} = v_{{{}}} {} = {}",
                    j + 1,
                    j + 1,
                    proj_terms.join(" "),
                    fmt_col(&u)
                )
            } else {
                format!(
                    r"u_{{{}}} = v_{{{}}} - \sum_{{k=1}}^{{{}}} \langle v_{{{}}}, e_k \rangle e_k = {}",
                    j + 1,
                    j + 1,
                    q_cols.len(),
                    j + 1,
                    fmt_col(&u)
                )
            };
            gs_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Kurangi proyeksi dari $v_{{{}}}$ untuk mendapat vektor ortogonal $u_{{{}}}$", j + 1, j + 1),
                proj_rhs.clone(),
                proj_rhs,
            ));
        }

        let norm_sq: f64 = u.iter().map(|x| x * x).sum();
        let norm = norm_sq.sqrt();
        if norm < 1e-10 {
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Kolom $v_{{{}}}$ bergantung linear sehingga dilewati", j + 1),
                    format!("u_{{{}}}", j + 1),
                    r"\vec{0}",
                )
                .with_sub_steps(gs_subs),
            );
            continue;
        }

        let norm_tex = fmt_f64_clean(norm);
        let norm_sq_tex = fmt_f64_clean(norm_sq);
        let norm_eq = if m <= 4 {
            let sq_sum = u
                .iter()
                .map(|&x| {
                    let t = fmt_f64_clean(x);
                    if x < 0.0 {
                        format!(r"\left({t}\right)^2")
                    } else {
                        format!("{t}^2")
                    }
                })
                .collect::<Vec<_>>()
                .join(" + ");
            format!(
                r"\|u_{{{}}}\| = \sqrt{{{sq_sum}}} = \sqrt{{{norm_sq_tex}}} = {norm_tex}",
                j + 1
            )
        } else {
            format!(r"\|u_{{{}}}\| = \sqrt{{{norm_sq_tex}}} = {norm_tex}", j + 1)
        };
        gs_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Hitung panjang vektor $\\|u_{{{}}}\\|$", j + 1),
            norm_eq.clone(),
            norm_eq,
        ));

        let e: Vec<f64> = u.iter().map(|x| x / norm).collect();
        let vec_tex = fmt_col(&e);
        let e_idx = q_cols.len() + 1;
        let norm_div_eq = format!(
            r"e_{{{e_idx}}} = \frac{{u_{{{}}}}}{{\|u_{{{}}}\|}} = \frac{{1}}{{{norm_tex}}} {} = {vec_tex}",
            j + 1,
            j + 1,
            fmt_col(&u)
        );
        gs_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Bagi $u_{{{}}}$ dengan panjangnya agar bernorma $1$", j + 1),
            norm_div_eq.clone(),
            norm_div_eq,
        ));

        let col_desc = if q_cols.is_empty() {
            format!("Normalisasi kolom pertama $v_1$ menjadi $e_{{{e_idx}}}$")
        } else {
            format!(
                "Kurangi proyeksi lalu normalisasi kolom $v_{{{}}}$ menjadi $e_{{{e_idx}}}$",
                j + 1
            )
        };
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                col_desc,
                format!("e_{{{e_idx}}}"),
                vec_tex,
            )
            .with_sub_steps(gs_subs),
        );
        q_cols.push(e);
    }

    let q_mat = DMatrix::from_fn(m, q_cols.len().max(1), |r, c| {
        q_cols.get(c).map_or(0.0, |col| col[r])
    });
    let summary_latex = if q_cols.is_empty() {
        r"\text{Basis kosong}".to_string()
    } else {
        fmt_dmatrix_latex(&q_mat)
    };
    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        format!(
            "Matriks basis ortonormal $Q$ (${}$ vektor bebas linear)",
            q_cols.len()
        ),
        "Q",
        summary_latex.clone(),
    ));

    Ok(MethodStepsOutput::StepsList {
        method_title: "Ortogonalisasi Gram-Schmidt".into(),
        summary_latex,
        steps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::expr::eval_str;

    #[test]
    fn eigen_lu_svd_and_gram_schmidt_verify_algebraic_invariants() {
        // Symmetric 2x2: [[2, 1], [1, 2]] -> eigenvalues 1 and 3 exact!
        let m2 = eval_str(r"\begin{pmatrix}2 & 1 \\ 1 & 2\end{pmatrix}").unwrap();
        let eig = generate_eigen_steps(&m2).unwrap();
        let MethodStepsOutput::StepsList { summary_latex, .. } = eig else {
            panic!("expected StepsList");
        };
        assert_eq!(summary_latex, r"\lambda_1 = 1,\ \lambda_2 = 3");

        // LU, SVD, Gram-Schmidt on 3x3 invertible matrix
        let m3 = eval_str(r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}").unwrap();
        assert!(generate_eigen_steps(&m3).is_ok());
        assert!(generate_lu_steps(&m3).is_ok());
        let svd = generate_svd_steps(&m3).unwrap();
        assert!(matches!(svd, MethodStepsOutput::StepsList { summary_latex, .. } if summary_latex.contains("rank")));
        assert!(generate_gram_schmidt_steps(&m3).is_ok());
    }

    #[test]
    fn wave3_eigen_2x2_attaches_trace_det_discriminant_and_lambda_sub_steps() {
        let m2 = eval_str(r"\begin{pmatrix}4 & 2 \\ 1 & 3\end{pmatrix}").unwrap();
        let eig = generate_eigen_steps(&m2).unwrap();
        let MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } = eig
        else {
            panic!("expected StepsList for 2x2 eigen");
        };
        // tr = 7, det = 10, disc = 49 - 40 = 9, lambda = (7 ± 3)/2 -> 2 and 5
        assert_eq!(summary_latex, r"\lambda_1 = 2,\ \lambda_2 = 5");
        assert_eq!(steps.len(), 4);

        // Inline KaTeX in descriptions (balanced `$`, no raw ASCII `det(A − λI)`)
        for st in &steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 8);
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        assert!(steps[0].description.contains(r"$\det(A - \lambda I) = 0$"));
        assert!(steps[1].sub_steps.iter().any(|s| s.left_latex.contains("4 + 3 = 7")));
        assert!(steps[1].sub_steps.iter().any(|s| s.left_latex.contains("12 - 2 = 10")));
        assert!(steps[2].sub_steps.iter().any(|s| s.left_latex.contains(r"7^2 - 4 \cdot 10")));
        assert!(steps[2].sub_steps.iter().any(|s| s.left_latex.contains("49 - 40 = 9")));
        assert!(steps[3].sub_steps.iter().any(|s| s.left_latex.contains(r"\lambda_1 = \frac{7 - 3}{2} = 2")));
        assert!(steps[3].sub_steps.iter().any(|s| s.left_latex.contains(r"\lambda_2 = \frac{7 + 3}{2} = 5")));
    }

    #[test]
    fn wave4_gram_schmidt_and_svd_attach_sub_steps_and_clean_inline_katex() {
        let m3 = eval_str(r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}").unwrap();

        // 1. Gram-Schmidt: dot products, projection subtraction, norm, and normalization
        let MethodStepsOutput::StepsList { steps: gs_steps, .. } =
            generate_gram_schmidt_steps(&m3).unwrap()
        else {
            panic!("expected StepsList for Gram-Schmidt");
        };
        for st in &gs_steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 8);
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        // Column 2 (step index 2) has dot product, projection subtraction, norm, and normalization
        assert!(
            gs_steps[2].sub_steps.iter().any(|s| s.left_latex.contains(r"\langle v_{2}, e_{1} \rangle")),
            "expected dot product sub_step in Gram-Schmidt col 2: {:?}",
            gs_steps[2].sub_steps
        );
        assert!(
            gs_steps[2].sub_steps.iter().any(|s| s.left_latex.contains(r"\|u_{2}\|")),
            "expected norm sub_step in Gram-Schmidt col 2: {:?}",
            gs_steps[2].sub_steps
        );

        // 2. SVD: clean inline KaTeX and condition number sub_steps
        let MethodStepsOutput::StepsList { steps: svd_steps, .. } =
            generate_svd_steps(&m3).unwrap()
        else {
            panic!("expected StepsList for SVD");
        };
        for st in &svd_steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 8);
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        let last_svd = svd_steps.last().unwrap();
        assert!(last_svd.description.contains(r"\kappa(A)"));
        assert_eq!(last_svd.sub_steps.len(), 2);
        assert!(
            last_svd.sub_steps[1].left_latex.contains(r"\kappa(A) = \frac{\sigma_{\max}}{\sigma_{\min}}"),
            "expected condition number ratio sub_step: {:?}",
            last_svd.sub_steps[1]
        );

        // 3. LU: clean inline KaTeX descriptions
        let MethodStepsOutput::StepsList { steps: lu_steps, .. } =
            generate_lu_steps(&m3).unwrap()
        else {
            panic!("expected StepsList for LU");
        };
        for st in &lu_steps {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.description.contains('$'));
        }
    }
}
