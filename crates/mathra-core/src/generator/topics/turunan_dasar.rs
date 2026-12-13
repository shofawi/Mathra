use std::collections::BTreeMap;

use crate::calculus::{differentiate_expr, is_calculus_str, simplify_expr};
use crate::expr::parse_expr;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::generator::validator::build_symbolic_fingerprint;

pub struct TurunanDasarGenerator;

#[derive(Debug, Clone, Copy)]
enum TurunanPattern {
    /// `a*x^2 + b*x + c` (Easy)
    Quadratic,
    /// `a*x^3 + b*x^2 + c*x + d` (Medium)
    Cubic,
    /// `(a*x + b)^n` (Hard)
    ChainRulePower,
}

impl TurunanPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::Quadratic => "quadratic",
            Self::Cubic => "cubic",
            Self::ChainRulePower => "chain_rule_power",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "quadratic" => Some(Self::Quadratic),
            "cubic" => Some(Self::Cubic),
            "chain_rule_power" => Some(Self::ChainRulePower),
            _ => None,
        }
    }
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan"))
        })?
        .parse::<i64>()
        .map_err(|_| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat"))
        })
}

fn sample_nonzero_i64(rng: &mut SeededRng, min: i64, max: i64) -> i64 {
    let val = rng.gen_range_i64(min, max);
    if val == 0 { 1 } else { val }
}

fn format_signed_term_plain(coeff: i64, var_part: &str, is_first: bool) -> String {
    let abs_c = coeff.abs();
    let mag = if var_part.is_empty() {
        abs_c.to_string()
    } else if abs_c == 1 {
        var_part.to_string()
    } else {
        format!("{abs_c}*{var_part}")
    };
    if is_first {
        if coeff < 0 { format!("-{mag}") } else { mag }
    } else if coeff < 0 {
        format!(" - {mag}")
    } else {
        format!(" + {mag}")
    }
}

fn format_signed_term_latex(coeff: i64, var_part: &str, is_first: bool) -> String {
    let abs_c = coeff.abs();
    let mag = if var_part.is_empty() {
        abs_c.to_string()
    } else if abs_c == 1 {
        var_part.to_string()
    } else {
        format!("{abs_c}{var_part}")
    };
    if is_first {
        if coeff < 0 { format!("-{mag}") } else { mag }
    } else if coeff < 0 {
        format!(" - {mag}")
    } else {
        format!(" + {mag}")
    }
}

fn build_poly_plain(terms: &[(i64, &str)]) -> String {
    let mut out = String::new();
    let mut first = true;
    for &(coeff, var_part) in terms {
        if coeff == 0 {
            continue;
        }
        out.push_str(&format_signed_term_plain(coeff, var_part, first));
        first = false;
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

fn build_poly_latex(terms: &[(i64, &str)]) -> String {
    let mut out = String::new();
    let mut first = true;
    for &(coeff, var_part) in terms {
        if coeff == 0 {
            continue;
        }
        out.push_str(&format_signed_term_latex(coeff, var_part, first));
        first = false;
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

fn build_linear_inner_plain(a: i64, b: i64) -> String {
    build_poly_plain(&[(a, "x"), (b, "")])
}

fn build_linear_inner_latex(a: i64, b: i64) -> String {
    build_poly_latex(&[(a, "x"), (b, "")])
}

fn symbolic_distractor_from_plain(
    expr_str: &str,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Result<Distractor, GeneratorError> {
    let parsed = parse_expr(expr_str)?;
    let simplified = simplify_expr(&parsed);
    let fp = build_symbolic_fingerprint(&simplified, "x")?;
    Ok(Distractor {
        display_latex: simplified.to_latex(),
        canonical: CanonicalAnswer::Symbolic(fp),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    })
}

fn format_chain_term_plain(coeff: i64, inner: &str, power: i64, extra_const: i64) -> String {
    let base_part = if power == 1 {
        format!("{coeff}*({inner})")
    } else {
        format!("{coeff}*({inner})^{power}")
    };
    if extra_const == 0 {
        base_part
    } else if extra_const > 0 {
        format!("{base_part} + {extra_const}")
    } else {
        format!("{base_part} - {}", extra_const.abs())
    }
}

impl TopicGenerator for TurunanDasarGenerator {
    fn id(&self) -> &'static str {
        "turunan_dasar"
    }

    fn title(&self) -> &'static str {
        "Turunan Dasar"
    }

    fn level(&self) -> &'static str {
        "sma"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, base_expr, base_latex) = match difficulty {
            Difficulty::Easy => {
                let a = rng.gen_range_i64(2, 7);
                let b = sample_nonzero_i64(rng, -8, 9);
                let mut c = rng.gen_range_i64(1, 9);
                if c == -2 * b {
                    c = if c < 9 { c + 1 } else { c - 1 };
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                (
                    TurunanPattern::Quadratic,
                    build_poly_plain(&[(a, "x^2"), (b, "x"), (c, "")]),
                    build_poly_latex(&[(a, "x^{2}"), (b, "x"), (c, "")]),
                )
            }
            Difficulty::Medium => {
                let a = rng.gen_range_i64(1, 5);
                let b = sample_nonzero_i64(rng, -6, 6);
                let c = sample_nonzero_i64(rng, -8, 8);
                let d = rng.gen_range_i64(1, 9);
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                (
                    TurunanPattern::Cubic,
                    build_poly_plain(&[(a, "x^3"), (b, "x^2"), (c, "x"), (d, "")]),
                    build_poly_latex(&[(a, "x^{3}"), (b, "x^{2}"), (c, "x"), (d, "")]),
                )
            }
            Difficulty::Hard => {
                let mut a = rng.gen_range_i64(2, 5);
                let b = sample_nonzero_i64(rng, -5, 5);
                let n = rng.gen_range_i64(2, 4);
                if a == 2 && n == 2 {
                    a = 3;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("n".to_string(), n.to_string());
                let inner_plain = build_linear_inner_plain(a, b);
                let inner_latex = build_linear_inner_latex(a, b);
                (
                    TurunanPattern::ChainRulePower,
                    format!("({inner_plain})^{n}"),
                    format!("({inner_latex})^{{{n}}}"),
                )
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());

        let board_expression = format!("\\frac{{d}}{{dx}}({base_expr})");
        let prompt_latex = format!("\\frac{{d}}{{dx}}\\left({base_latex}\\right)");

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            expr_plain: base_expr,
            board_expression,
            prompt_text: "Tentukan turunan pertama terhadap x dari fungsi berikut.".to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_calculus_str(&blueprint.board_expression) {
            return Err(GeneratorError::InvalidBlueprint(
                "Ekspresi papan tidak dikenali sebagai notasi turunan kalkulus.".to_string(),
            ));
        }
        let base_ast = parse_expr(&blueprint.expr_plain)?;
        let deriv_ast = differentiate_expr(&base_ast, "x")?;
        let fp = build_symbolic_fingerprint(&deriv_ast, "x")?;
        let latex = deriv_ast.to_latex();
        Ok((CanonicalAnswer::Symbolic(fp), latex))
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
        let Some(pattern) = TurunanPattern::parse(pat_str) else {
            return Vec::new();
        };

        match pattern {
            TurunanPattern::Quadratic => {
                let (Ok(a), Ok(b), Ok(c)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                ) else {
                    return Vec::new();
                };
                vec![
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(2 * a, "x^2"), (b, "x")]),
                        "turunan_forgot_decrease_power",
                        "Pangkat variabelnya belum dikurangi satu setelah turun ke depan. Turunan dari x pangkat n adalah n dikali x pangkat n kurang 1.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(a, "x"), (b, "")]),
                        "turunan_forgot_multiply_exp",
                        "Pangkat variabel sudah berkurang satu, tetapi pangkat awal belum dikalikan ke koefisien di depannya.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(2 * a, "x"), (b + c, "")]),
                        "turunan_keep_constant",
                        "Suku konstanta masih terbawa di hasil turunan. Turunan dari bilangan konstanta selalu bernilai nol.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(2 * a, "x"), (-b, "")]),
                        "turunan_wrong_sign_term",
                        "Tanda pada suku kedua terbalik. Periksa lagi tanda positif atau negatif di depan suku x pada fungsi awal.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(2 * a, "x")]),
                        "turunan_drop_linear_term",
                        "Turunan dari suku linear yang memuat x ikut hilang. Turunan dari b dikali x menghasilkan konstanta b.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(a, "x^2"), (b, "")]),
                        "turunan_partial_diff",
                        "Suku berpangkat dua belum ikut diturunkan. Terapkan aturan pangkat pada setiap suku yang memuat x.",
                    ),
                ]
            }
            TurunanPattern::Cubic => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                vec![
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(3 * a, "x^3"), (2 * b, "x^2"), (c, "x")]),
                        "turunan_forgot_decrease_power",
                        "Setiap pangkat perlu dikurangi satu setelah dikalikan ke depan. Cek kembali pangkat pada masing-masing suku.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(a, "x^2"), (b, "x"), (c, "")]),
                        "turunan_forgot_multiply_exp",
                        "Pangkat setiap suku sudah berkurang satu, tetapi pangkat awalnya belum ikut dikalikan ke koefisien.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(3 * a, "x^2"), (2 * b, "x"), (c + d, "")]),
                        "turunan_keep_constant",
                        "Konstanta di ujung fungsi masih tertinggal di hasil akhir. Turunan konstanta bernilai nol sehingga langsung hilang.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(3 * a, "x^2"), (-2 * b, "x"), (c, "")]),
                        "turunan_wrong_sign_term",
                        "Tanda pada suku tengah berubah saat menurunkan pangkat dua. Ikuti tanda asli dari koefisien fungsi awal.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(3 * a, "x^2"), (b, "x"), (c, "")]),
                        "turunan_partial_power_rule",
                        "Suku pangkat tiga sudah tepat, tetapi koefisien suku pangkat dua belum dikalikan dengan pangkat 2.",
                    ),
                    symbolic_distractor_from_plain(
                        &build_poly_plain(&[(3 * a, "x^2"), (2 * b, "x")]),
                        "turunan_drop_linear_term",
                        "Suku konstanta hasil turunan dari suku x terlewat. Turunan dari c dikali x adalah c.",
                    ),
                ]
            }
            TurunanPattern::ChainRulePower => {
                let (Ok(a), Ok(b), Ok(n)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "n"),
                ) else {
                    return Vec::new();
                };
                let inner = build_linear_inner_plain(a, b);
                let flipped_inner = build_linear_inner_plain(a, -b);
                let dropped_inner = format!("{a}*x");
                vec![
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n, &inner, n - 1, 0),
                        "turunan_forgot_chain_rule",
                        "Kamu belum mengalikan hasil dengan turunan bagian di dalam kurung. Sesuai aturan rantai, kalikan juga dengan koefisien x di dalam kurung.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n * a, &inner, n, 0),
                        "turunan_forgot_decrease_power",
                        "Pangkat di luar kurung belum dikurangi satu setelah diturunkan sebagai pengali.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(a, &inner, n - 1, 0),
                        "turunan_forgot_multiply_exp",
                        "Turunan bagian dalam sudah dikalikan, tetapi pangkat luarnya belum ikut turun sebagai pengali di depan.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n * a, &flipped_inner, n - 1, 0),
                        "turunan_wrong_sign_term",
                        "Tanda suku konstanta di dalam kurung terbalik. Bentuk di dalam kurung tetap sama seperti fungsi awal.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n * a, &dropped_inner, n - 1, 0),
                        "turunan_drop_inner_const",
                        "Konstanta di dalam kurung ikut dihilangkan saat memakai aturan rantai. Bagian di dalam kurung harus tetap utuh.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n + a, &inner, n - 1, 0),
                        "turunan_add_exp_and_inner",
                        "Pangkat luar dan turunan dalam terjumlahkan. Pada aturan rantai, keduanya dikalikan.",
                    ),
                    symbolic_distractor_from_plain(
                        &format_chain_term_plain(n * a, &inner, n - 1, b),
                        "turunan_keep_constant",
                        "Konstanta dari dalam kurung masih ditambahkan lagi di luar hasil turunan.",
                    ),
                ]
            }
        }
    }
}
