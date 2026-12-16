use std::collections::BTreeMap;

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct MatriksInversEigenGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Pattern {
    InvUnimodular,
    InvNonUnitDet,
    Eigen2x2,
}

impl Pattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::InvUnimodular => "inv_unimodular",
            Self::InvNonUnitDet => "inv_non_unit_det",
            Self::Eigen2x2 => "eigen_2x2",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "inv_unimodular" => Some(Self::InvUnimodular),
            "inv_non_unit_det" => Some(Self::InvNonUnitDet),
            "eigen_2x2" => Some(Self::Eigen2x2),
            _ => None,
        }
    }
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan.")))?
        .parse::<i64>()
        .map_err(|_| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat.")))
}

fn rat_exact(num: i64, den: i64) -> Option<ExactValue> {
    if den == 0 {
        return None;
    }
    let (n, d) = if den < 0 { (-num, -den) } else { (num, den) };
    Some(ExactValue::Rational(RBig::from_parts(
        IBig::from(n),
        (d as u64).into(),
    )))
}

fn mat2_exact(a: i64, b: i64, c: i64, d: i64, div: i64) -> Option<ExactValue> {
    Some(ExactValue::Matrix(vec![
        vec![rat_exact(a, div)?, rat_exact(b, div)?],
        vec![rat_exact(c, div)?, rat_exact(d, div)?],
    ]))
}

fn mat_distractor(val: ExactValue, misconception_id: &str, hint: &str) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn set_distractor(items: Vec<i64>, misconception_id: &str, hint: &str) -> Distractor {
    let vals: Vec<ExactValue> = items.into_iter().map(ExactValue::from_int).collect();
    let canonical = CanonicalAnswer::sorted_set(vals);
    let display_latex = if let CanonicalAnswer::SortedSet(ref sorted) = canonical {
        let inner = sorted
            .iter()
            .map(ExactValue::to_latex)
            .collect::<Vec<_>>()
            .join(", ");
        format!(r"\{{{inner}\}}")
    } else {
        String::new()
    };
    Distractor {
        display_latex,
        canonical,
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn pick_nonzero(rng: &mut SeededRng, choices: &[i64]) -> i64 {
    let idx = rng.gen_range_usize(0, choices.len() - 1);
    choices[idx]
}

impl TopicGenerator for MatriksInversEigenGenerator {
    fn id(&self) -> &'static str {
        "matriks_invers_eigen"
    }

    fn title(&self) -> &'static str {
        "Invers Matriks & Nilai Eigen"
    }

    fn level(&self) -> &'static str {
        "kuliah"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, a, b, c, d, extra_l1, extra_l2) = match difficulty {
            Difficulty::Easy => {
                // Backward unimodular 2x2 with det in {-1, +1} and a != d, b != 0, c != 0.
                let det = if rng.gen_range_i64(0, 1) == 0 { 1 } else { -1 };
                let p = pick_nonzero(rng, &[-3, -2, -1, 1, 2, 3]);
                let mut q = pick_nonzero(rng, &[-2, -1, 1, 2]);
                let mut a_v = 1i64;
                let mut b_v = p;
                let mut c_v = q;
                let mut d_v = p * q + det;
                if a_v == d_v {
                    q = -q;
                    c_v = q;
                    d_v = p * q + det;
                }
                if rng.gen_range_i64(0, 1) == 1 {
                    std::mem::swap(&mut a_v, &mut d_v);
                    b_v = -b_v;
                    c_v = -c_v;
                }
                (Pattern::InvUnimodular, a_v, b_v, c_v, d_v, 0, 0)
            }
            Difficulty::Medium => {
                // Backward 2x2 with det in {-3, -2, 2, 3}, giving clean halves or thirds in A^-1.
                let det = pick_nonzero(rng, &[-3, -2, 2, 3]);
                let p = pick_nonzero(rng, &[-3, -2, -1, 1, 2, 3]);
                let q = pick_nonzero(rng, &[-2, -1, 1, 2]);
                let mut a_v = 1i64;
                let mut b_v = p;
                let c_v = q;
                let mut d_v = p * q + det;
                if a_v == d_v || d_v == 0 {
                    // Use a = 2 if a == d, adjusting d cleanly for even det or shifting p.
                    let p2 = if p > 0 { -p } else { p + 1 };
                    let p2 = if p2 == 0 { 2 } else { p2 };
                    b_v = p2;
                    d_v = p2 * q + det;
                }
                if rng.gen_range_i64(0, 1) == 1 {
                    std::mem::swap(&mut a_v, &mut d_v);
                }
                (Pattern::InvNonUnitDet, a_v, b_v, c_v, d_v, 0, 0)
            }
            Difficulty::Hard => {
                // Backward 2x2 with distinct integer eigenvalues l1 < l2 via P * diag(l1, l2) * P^-1.
                let l1 = rng.gen_range_i64(-4, 3);
                let gap = rng.gen_range_i64(1, 5);
                let l2 = l1 + gap;
                let p = pick_nonzero(rng, &[-1, 1]);
                let q = pick_nonzero(rng, &[-1, 1]);
                let pq = p * q;
                let diff = l1 - l2;
                let a_v = l1 + pq * diff;
                let b_v = -p * diff;
                let c_v = q * (1 + pq) * diff;
                let d_v = l2 - pq * diff;
                (Pattern::Eigen2x2, a_v, b_v, c_v, d_v, l1, l2)
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        parameters.insert("a".to_string(), a.to_string());
        parameters.insert("b".to_string(), b.to_string());
        parameters.insert("c".to_string(), c.to_string());
        parameters.insert("d".to_string(), d.to_string());
        if pattern == Pattern::Eigen2x2 {
            parameters.insert("l1".to_string(), extra_l1.to_string());
            parameters.insert("l2".to_string(), extra_l2.to_string());
        }

        let matrix_tex = format!(r"\begin{{pmatrix}}{a} & {b} \\ {c} & {d}\end{{pmatrix}}");
        let (board_expression, prompt_text, prompt_latex) = match pattern {
            Pattern::InvUnimodular | Pattern::InvNonUnitDet => (
                format!("inv({matrix_tex})"),
                "Tentukan invers matriks berikut.".to_string(),
                format!(r"A = {matrix_tex}, \quad A^{{-1}} = \text{{?}}"),
            ),
            Pattern::Eigen2x2 => (
                matrix_tex.clone(),
                "Tentukan himpunan nilai eigen dari matriks berikut.".to_string(),
                format!(r"A = {matrix_tex}, \quad \det(A - \lambda I) = 0"),
            ),
        };

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            expr_plain: board_expression.clone(),
            board_expression,
            prompt_text,
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .map(String::as_str)
            .unwrap_or("");
        let pattern = Pattern::parse(pat_str).ok_or_else(|| {
            GeneratorError::InvalidBlueprint("Pola soal matriks invers/eigen tidak valid.".into())
        })?;

        match pattern {
            Pattern::InvUnimodular | Pattern::InvNonUnitDet => {
                let val = eval_str(&blueprint.board_expression)?;
                let latex = val.to_latex();
                Ok((CanonicalAnswer::Scalar(val), latex))
            }
            Pattern::Eigen2x2 => {
                let l1 = param_i64(blueprint, "l1")?;
                let l2 = param_i64(blueprint, "l2")?;
                let canonical = CanonicalAnswer::sorted_set(vec![
                    ExactValue::from_int(l1),
                    ExactValue::from_int(l2),
                ]);
                let latex = format!(r"\{{{l1}, {l2}\}}");
                Ok((canonical, latex))
            }
        }
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .map(String::as_str)
            .unwrap_or("");
        let Some(pattern) = Pattern::parse(pat_str) else {
            return Vec::new();
        };
        let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
            param_i64(blueprint, "a"),
            param_i64(blueprint, "b"),
            param_i64(blueprint, "c"),
            param_i64(blueprint, "d"),
        ) else {
            return Vec::new();
        };

        match pattern {
            Pattern::InvUnimodular | Pattern::InvNonUnitDet => {
                let det = a * d - b * c;
                if det == 0 {
                    return Vec::new();
                }
                let mut out = Vec::new();
                if let Some(m) = mat2_exact(d, -b, -c, a, 1) {
                    out.push(Ok(mat_distractor(
                        m,
                        "matrix_inv_forgot_det",
                        "Matriks adjoin belum dibagi dengan determinan det(A) = ad - bc.",
                    )));
                }
                if let Some(m) = mat2_exact(d, b, c, a, det) {
                    out.push(Ok(mat_distractor(
                        m,
                        "matrix_inv_forgot_negate_offdiag",
                        "Tanda elemen diagonal samping (b dan c) harus dibalik menjadi -b dan -c.",
                    )));
                }
                if let Some(m) = mat2_exact(a, -b, -c, d, det) {
                    out.push(Ok(mat_distractor(
                        m,
                        "matrix_inv_forgot_swap_main_diag",
                        "Elemen diagonal utama (a dan d) perlu ditukar posisinya pada matriks adjoin.",
                    )));
                }
                if let Some(m) = mat2_exact(-d, b, c, -a, det) {
                    out.push(Ok(mat_distractor(
                        m,
                        "matrix_inv_negated_main_diag",
                        "Tanda negatif diberikan pada diagonal samping, bukan diagonal utama.",
                    )));
                }
                if let Some(m) = mat2_exact(a, c, b, d, 1) {
                    out.push(Ok(mat_distractor(
                        m,
                        "matrix_inv_transpose_instead",
                        "Itu hasil transpos matriks, bukan invers. Gunakan (1/det A) kali adjoin A.",
                    )));
                }
                out
            }
            Pattern::Eigen2x2 => {
                let (Ok(l1), Ok(l2)) = (param_i64(blueprint, "l1"), param_i64(blueprint, "l2"))
                else {
                    return Vec::new();
                };
                let tr = a + d;
                let det = a * d - b * c;
                vec![
                    Ok(set_distractor(
                        vec![-l1, -l2],
                        "eigen_wrong_trace_sign",
                        "Tanda suku tengah persamaan karakteristik adalah negatif (-tr(A)λ), sehingga tanda kedua nilai eigenmu terbalik.",
                    )),
                    Ok(set_distractor(
                        vec![a, d],
                        "eigen_diagonal_entries",
                        "Entri diagonal utama hanya langsung jadi nilai eigen bila matriksnya segitiga; selesaikan det(A - λI) = 0.",
                    )),
                    Ok(set_distractor(
                        vec![tr, det],
                        "eigen_trace_and_det",
                        "Trace dan determinan masing-masing adalah jumlah dan hasil kali nilai eigen, bukan nilai eigennya langsung.",
                    )),
                    Ok(set_distractor(
                        vec![l1, -l2],
                        "eigen_one_sign_flipped",
                        "Cek kembali tanda akar saat memfaktorkan polinomial karakteristik λ^2 - tr(A)λ + det(A) = 0.",
                    )),
                    Ok(set_distractor(
                        vec![l1 + 1, l2 + 1],
                        "eigen_shifted_roots",
                        "Pastikan hasil penjumlahan kedua akar sama dengan tr(A) dan hasil kalinya sama dengan det(A).",
                    )),
                ]
            }
        }
    }
}
