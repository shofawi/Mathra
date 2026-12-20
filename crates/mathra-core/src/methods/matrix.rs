use std::collections::BTreeMap;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{Expr, parse_expr};
use crate::steps::{LinearStep, LinearStepKind};

use super::{MatrixVisualTrace, MethodStepsOutput};

fn fmt_sub_rhs_latex(v: &ExactValue) -> String {
    if v.is_negative() {
        format!(r"\left({}\right)", v.to_latex())
    } else {
        v.to_latex()
    }
}

pub(super) fn eval_matrix_target(
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ExactValue, MathError> {
    if let Expr::Call { name, args } = ast
        && name == "det"
        && args.len() == 1
    {
        let inner = args[0].eval(env)?;
        if inner.matrix_dims().is_some() {
            return Ok(inner);
        }
    }
    ast.eval(env)
}

pub(super) fn generate_matrix_det_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let val = eval_matrix_target(&parse_expr(cleaned)?, env)?;
    let ExactValue::Matrix(m) = &val else {
        return Err(MathError::InvalidStepInput(
            "Ekspresi bukan matriks".into(),
        ));
    };
    let n = m.len();
    if n == 2 && m[0].len() == 2 {
        let ad = m[0][0].checked_mul(&m[1][1])?;
        let bc = m[0][1].checked_mul(&m[1][0])?;
        let det = ad.checked_sub(&bc)?;
        let cells_latex = [
            [m[0][0].to_latex(), m[0][1].to_latex()],
            [m[1][0].to_latex(), m[1][1].to_latex()],
        ];
        let fmt_det_atom = |v: &ExactValue| -> String {
            let t = v.to_latex();
            if v.is_negative() || t.contains(r"\frac") {
                format!(r"\left({t}\right)")
            } else {
                t
            }
        };
        let det2_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan elemen diagonal utama ($a \\cdot d$)",
                format!(r"{} \cdot {}", fmt_det_atom(&m[0][0]), fmt_det_atom(&m[1][1])),
                ad.to_latex(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan elemen diagonal samping ($b \\cdot c$)",
                format!(r"{} \cdot {}", fmt_det_atom(&m[0][1]), fmt_det_atom(&m[1][0])),
                bc.to_latex(),
            ),
        ];
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Kalikan diagonal utama (hijau +) lalu diagonal samping (merah −)".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!(
                    r"\left({} \cdot {}\right) - \left({} \cdot {}\right)",
                    cells_latex[0][0], cells_latex[1][1], cells_latex[0][1], cells_latex[1][0]
                ),
                sub_steps: Vec::new(),
            },
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Hitung hasil kali kedua diagonal",
                r"\det(A)",
                format!("{} - {}", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
            )
            .with_sub_steps(det2_subs),
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan untuk dapat determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: det.to_latex(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Determinan 2×2 (ad − bc)".into(),
            summary_latex: det.to_latex(),
            visual: MatrixVisualTrace::Det2x2 {
                cells_latex,
                ad_latex: ad.to_latex(),
                bc_latex: bc.to_latex(),
                det_latex: det.to_latex(),
            },
            steps,
        });
    }

    if n == 3 && m[0].len() == 3 {
        let p1 = m[0][0].checked_mul(&m[1][1])?.checked_mul(&m[2][2])?;
        let p2 = m[0][1].checked_mul(&m[1][2])?.checked_mul(&m[2][0])?;
        let p3 = m[0][2].checked_mul(&m[1][0])?.checked_mul(&m[2][1])?;
        let pos_sum = p1.checked_add(&p2)?.checked_add(&p3)?;

        let n1 = m[0][2].checked_mul(&m[1][1])?.checked_mul(&m[2][0])?;
        let n2 = m[0][0].checked_mul(&m[1][2])?.checked_mul(&m[2][1])?;
        let n3 = m[0][1].checked_mul(&m[1][0])?.checked_mul(&m[2][2])?;
        let neg_sum = n1.checked_add(&n2)?.checked_add(&n3)?;

        let det = pos_sum.checked_sub(&neg_sum)?;
        let cells_latex = [
            [m[0][0].to_latex(), m[0][1].to_latex(), m[0][2].to_latex()],
            [m[1][0].to_latex(), m[1][1].to_latex(), m[1][2].to_latex()],
            [m[2][0].to_latex(), m[2][1].to_latex(), m[2][2].to_latex()],
        ];
        let pos_products_latex = [p1.to_latex(), p2.to_latex(), p3.to_latex()];
        let neg_products_latex = [n1.to_latex(), n2.to_latex(), n3.to_latex()];
        let fmt_mat_atom = |v: &ExactValue| -> String {
            let t = v.to_latex();
            if v.is_negative() || t.contains(r"\frac") {
                format!(r"\left({t}\right)")
            } else {
                t
            }
        };
        let pos_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-1",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][2]),
                    pos_products_latex[0]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][2]),
                    pos_products_latex[0]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-2",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][0]),
                    pos_products_latex[1]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][0]),
                    pos_products_latex[1]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-3",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][1]),
                    pos_products_latex[2]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][1]),
                    pos_products_latex[2]
                ),
            ),
        ];
        let neg_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-1",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][0]),
                    neg_products_latex[0]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][0]),
                    neg_products_latex[0]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-2",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][1]),
                    neg_products_latex[1]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][1]),
                    neg_products_latex[1]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-3",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][2]),
                    neg_products_latex[2]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][2]),
                    neg_products_latex[2]
                ),
            ),
        ];
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Salin kolom 1 dan kolom 2 ke sebelah kanan matriks (Aturan Sarrus)".into(),
                left_latex: r"\text{Susun kolom bantu Sarrus }(3 \times 5)".into(),
                right_latex: r"\text{Susun kolom bantu Sarrus }(3 \times 5)".into(),
                sub_steps: Vec::new(),
            },
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan 3 diagonal kanan bawah ($+$) lalu jumlahkan",
                r"S_+",
                format!(
                    "{} + {} + {} = {}",
                    pos_products_latex[0],
                    fmt_sub_rhs_latex(&p2),
                    fmt_sub_rhs_latex(&p3),
                    pos_sum.to_latex()
                ),
            )
            .with_sub_steps(pos_subs),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan 3 diagonal kiri bawah ($-$) lalu jumlahkan",
                r"S_-",
                format!(
                    "{} + {} + {} = {}",
                    neg_products_latex[0],
                    fmt_sub_rhs_latex(&n2),
                    fmt_sub_rhs_latex(&n3),
                    neg_sum.to_latex()
                ),
            )
            .with_sub_steps(neg_subs),
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan $S_+ - S_-$ untuk memperoleh determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!(
                    "{} - {} = {}",
                    pos_sum.to_latex(),
                    fmt_sub_rhs_latex(&neg_sum),
                    det.to_latex()
                ),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Determinan 3×3 (Aturan Sarrus)".into(),
            summary_latex: det.to_latex(),
            visual: MatrixVisualTrace::Det3x3Sarrus {
                cells_latex,
                pos_products_latex,
                pos_sum_latex: pos_sum.to_latex(),
                neg_products_latex,
                neg_sum_latex: neg_sum.to_latex(),
                det_latex: det.to_latex(),
            },
            steps,
        });
    }

    Err(MathError::InvalidStepInput(
        "Aturan Sarrus & rumus langsung hanya berlaku untuk matriks 2×2 dan 3×3 (gunakan LU/RREF untuk 4×4 ke atas)"
            .into(),
    ))
}

pub(super) fn generate_matrix_adjoin_inv_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    let val = if let Expr::Call { name, args } = &ast
        && name == "inv"
        && args.len() == 1
    {
        args[0].eval(env)?
    } else {
        ast.eval(env)?
    };
    let ExactValue::Matrix(m) = &val else {
        return Err(MathError::InvalidStepInput(
            "Ekspresi bukan matriks".into(),
        ));
    };
    if m.len() != 2 || m[0].len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Metode Adjoin langkah cepat saat ini untuk matriks 2×2".into(),
        ));
    }
    let ad = m[0][0].checked_mul(&m[1][1])?;
    let bc = m[0][1].checked_mul(&m[1][0])?;
    let det = ad.checked_sub(&bc)?;
    let orig_latex = [
        [m[0][0].to_latex(), m[0][1].to_latex()],
        [m[1][0].to_latex(), m[1][1].to_latex()],
    ];
    let adj_m = vec![
        vec![m[1][1].clone(), m[0][1].checked_neg()],
        vec![m[1][0].checked_neg(), m[0][0].clone()],
    ];
    let adj_latex = [
        [adj_m[0][0].to_latex(), adj_m[0][1].to_latex()],
        [adj_m[1][0].to_latex(), adj_m[1][1].to_latex()],
    ];

    let fmt_inv_atom = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let det_subs = vec![
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kalikan diagonal utama ($ad$) dan diagonal samping ($bc$)",
            format!(
                r"ad = {} \cdot {} = {},\; bc = {} \cdot {} = {}",
                fmt_inv_atom(&m[0][0]),
                fmt_inv_atom(&m[1][1]),
                ad.to_latex(),
                fmt_inv_atom(&m[0][1]),
                fmt_inv_atom(&m[1][0]),
                bc.to_latex()
            ),
            format!(
                r"ad = {} \cdot {} = {},\; bc = {} \cdot {} = {}",
                fmt_inv_atom(&m[0][0]),
                fmt_inv_atom(&m[1][1]),
                ad.to_latex(),
                fmt_inv_atom(&m[0][1]),
                fmt_inv_atom(&m[1][0]),
                bc.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kurangkan $ad - bc$ untuk memperoleh determinan",
            format!(
                r"\det(A) = {} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
            format!(
                r"\det(A) = {} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
        ),
    ];

    // Failsafe: singular matrix (det == 0) explains clearly why no inverse exists instead of `1/0`.
    if det.is_zero() {
        let steps = vec![
            LinearStep::new(
                LinearStepKind::Initial,
                "Hitung determinan $\\det(A) = ad - bc$ terlebih dulu",
                r"\det(A)",
                format!("{} - {} = 0", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
            )
            .with_sub_steps(det_subs),
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Karena $\\det(A) = 0$ (matriks singular), matriks tidak memiliki invers".into(),
                left_latex: r"A^{-1}".into(),
                right_latex: r"\text{Tidak ada (singular)}".into(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Invers 2×2 (Matriks Singular)".into(),
            summary_latex: r"\text{Tidak ada invers}".into(),
            visual: MatrixVisualTrace::Inv2x2Adjoin {
                orig_latex,
                adj_latex,
                inv_latex: None,
                ad_latex: ad.to_latex(),
                bc_latex: bc.to_latex(),
                det_latex: "0".into(),
                singular: true,
            },
            steps,
        });
    }

    let inv_det = ExactValue::one().checked_div(&det)?;
    let inv_det_tex = inv_det.to_latex();
    let inv = val.matrix_inverse()?;
    let mut scale_subs = Vec::with_capacity(4);
    let inv_latex = if let ExactValue::Matrix(im) = &inv {
        for r in 0..2 {
            for c in 0..2 {
                let eq = format!(
                    r"{inv_det_tex} \cdot {} = {}",
                    fmt_inv_atom(&adj_m[r][c]),
                    im[r][c].to_latex()
                );
                scale_subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Elemen baris ${}$, kolom ${}$", r + 1, c + 1),
                    eq.clone(),
                    eq,
                ));
            }
        }
        Some([
            [im[0][0].to_latex(), im[0][1].to_latex()],
            [im[1][0].to_latex(), im[1][1].to_latex()],
        ])
    } else {
        None
    };
    let adj = ExactValue::Matrix(adj_m);

    let steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Hitung determinan $\\det(A) = ad - bc$",
            r"\det(A)",
            format!(
                "{} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
        )
        .with_sub_steps(det_subs),
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Bentuk adjoin: tukar posisi $a$ dengan $d$, lalu balik tanda $b$ dan $c$".into(),
            left_latex: r"\operatorname{adj}(A)".into(),
            right_latex: adj.to_latex(),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Kalikan tiap elemen adjoin dengan $\\frac{{1}}{{\\det(A)}} = {inv_det_tex}$"),
            r"A^{-1}",
            format!(r"{inv_det_tex} {}", adj.to_latex()),
        )
        .with_sub_steps(scale_subs),
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hasil invers matriks eksak".into(),
            left_latex: r"A^{-1}".into(),
            right_latex: inv.to_latex(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(MethodStepsOutput::MatrixVisual {
        method_title: "Invers 2×2 (Metode Adjoin)".into(),
        summary_latex: inv.to_latex(),
        visual: MatrixVisualTrace::Inv2x2Adjoin {
            orig_latex,
            adj_latex,
            inv_latex,
            ad_latex: ad.to_latex(),
            bc_latex: bc.to_latex(),
            det_latex: det.to_latex(),
            singular: false,
        },
        steps,
    })
}
