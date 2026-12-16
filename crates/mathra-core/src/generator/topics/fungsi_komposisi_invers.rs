use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::parse_expr;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::generator::validator::build_symbolic_fingerprint;

pub struct FungsiKomposisiInversGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Pattern {
    CompEval,
    CompSymbolic,
    InvLinear,
    InvRational,
}

impl Pattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::CompEval => "comp_eval",
            Self::CompSymbolic => "comp_symbolic",
            Self::InvLinear => "inv_linear",
            Self::InvRational => "inv_rational",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "comp_eval" => Some(Self::CompEval),
            "comp_symbolic" => Some(Self::CompSymbolic),
            "inv_linear" => Some(Self::InvLinear),
            "inv_rational" => Some(Self::InvRational),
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

fn pick_from(rng: &mut SeededRng, choices: &[i64]) -> i64 {
    choices[rng.gen_range_usize(0, choices.len() - 1)]
}

fn fmt_linear_plain(a: i64, b: i64) -> String {
    let ax = match a {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        v => format!("{v}*x"),
    };
    if b == 0 {
        ax
    } else if b > 0 {
        format!("{ax} + {b}")
    } else {
        format!("{ax} - {}", b.abs())
    }
}

fn fmt_linear_latex(a: i64, b: i64) -> String {
    let ax = match a {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        v => format!("{v}x"),
    };
    if b == 0 {
        ax
    } else if b > 0 {
        format!("{ax} + {b}")
    } else {
        format!("{ax} - {}", b.abs())
    }
}

fn fmt_rational_latex(num_a: i64, num_b: i64, den_c: i64, den_d: i64) -> String {
    // Keep denominator leading coefficient positive for clean textbook presentation.
    let (na, nb, dc, dd) = if den_c < 0 {
        (-num_a, -num_b, -den_c, -den_d)
    } else {
        (num_a, num_b, den_c, den_d)
    };
    format!(
        r"\frac{{{}}}{{{}}}",
        fmt_linear_latex(na, nb),
        fmt_linear_latex(dc, dd)
    )
}

fn fmt_rational_plain(num_a: i64, num_b: i64, den_c: i64, den_d: i64) -> String {
    let (na, nb, dc, dd) = if den_c < 0 {
        (-num_a, -num_b, -den_c, -den_d)
    } else {
        (num_a, num_b, den_c, den_d)
    };
    format!(
        "({})/({})",
        fmt_linear_plain(na, nb),
        fmt_linear_plain(dc, dd)
    )
}

fn scalar_distractor(val: i64, misconception_id: &str, hint: &str) -> Distractor {
    let ev = ExactValue::from_int(val);
    Distractor {
        display_latex: ev.to_latex(),
        canonical: CanonicalAnswer::Scalar(ev),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn symbolic_distractor(
    plain: &str,
    display_latex: String,
    misconception_id: &str,
    hint: &str,
) -> Result<Distractor, GeneratorError> {
    let expr = parse_expr(plain)?;
    let fp = build_symbolic_fingerprint(&expr, "x")?;
    Ok(Distractor {
        display_latex,
        canonical: CanonicalAnswer::Symbolic(fp),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    })
}

impl TopicGenerator for FungsiKomposisiInversGenerator {
    fn id(&self) -> &'static str {
        "fungsi_komposisi_invers"
    }

    fn title(&self) -> &'static str {
        "Komposisi & Invers Fungsi"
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
        let pattern = match difficulty {
            Difficulty::Easy => Pattern::CompEval,
            Difficulty::Medium => {
                if seed % 2 == 0 {
                    Pattern::CompSymbolic
                } else {
                    Pattern::InvLinear
                }
            }
            Difficulty::Hard => Pattern::InvRational,
        };
        parameters.insert("pattern".to_string(), pattern.as_str().to_string());

        match pattern {
            Pattern::CompEval => {
                let a = pick_from(rng, &[2, 3, 4, -2, -3]);
                let b = pick_from(rng, &[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
                let mut c = pick_from(rng, &[2, 3, -2, 1]);
                let mut d = pick_from(rng, &[-4, -3, -2, -1, 1, 2, 3, 4]);
                if a == c && b == d {
                    d = -d;
                }
                if c == a {
                    c = if a == 2 { 3 } else { 2 };
                }
                let k = pick_from(rng, &[-3, -2, -1, 1, 2, 3, 4]);
                for (name, v) in [("a", a), ("b", b), ("c", c), ("d", d), ("k", k)] {
                    parameters.insert(name.to_string(), v.to_string());
                }
                let f_plain = fmt_linear_plain(a, b);
                let g_plain = fmt_linear_plain(c, d);
                let f_tex = fmt_linear_latex(a, b);
                let g_tex = fmt_linear_latex(c, d);
                let board_expression = format!("komposisi({f_plain}, {g_plain})");
                let prompt_latex = format!(
                    r"f(x) = {f_tex},\; g(x) = {g_tex},\quad (f \circ g)({k}) = \text{{?}}"
                );
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_expression.clone(),
                    board_expression,
                    prompt_text: "Hitung nilai komposisi fungsi berikut.".to_string(),
                    prompt_latex,
                    parameters,
                }
            }
            Pattern::CompSymbolic => {
                let a = pick_from(rng, &[2, 3, 4, -2, -3]);
                let b = pick_from(rng, &[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
                let c = pick_from(rng, &[2, 3, -2]);
                let mut d = pick_from(rng, &[-4, -3, -2, -1, 1, 2, 3, 4]);
                // Avoid accidental equality `(f o g)(x) == (g o f)(x)`.
                if a * d + b == c * b + d {
                    d = if d == 1 { 2 } else { 1 };
                }
                for (name, v) in [("a", a), ("b", b), ("c", c), ("d", d)] {
                    parameters.insert(name.to_string(), v.to_string());
                }
                let f_plain = fmt_linear_plain(a, b);
                let g_plain = fmt_linear_plain(c, d);
                let f_tex = fmt_linear_latex(a, b);
                let g_tex = fmt_linear_latex(c, d);
                let board_expression = format!("komposisi({f_plain}, {g_plain})");
                let prompt_latex = format!(
                    r"f(x) = {f_tex},\; g(x) = {g_tex},\quad (f \circ g)(x) = \text{{?}}"
                );
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_expression.clone(),
                    board_expression,
                    prompt_text: "Tentukan rumus fungsi komposisi (f o g)(x) berikut.".to_string(),
                    prompt_latex,
                    parameters,
                }
            }
            Pattern::InvLinear => {
                let a = pick_from(rng, &[2, 3, 4, 5, -2, -3]);
                let mut b = pick_from(rng, &[-7, -5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 7]);
                if b == a || b == -a {
                    b += 1;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                let f_plain = fmt_linear_plain(a, b);
                let f_tex = fmt_linear_latex(a, b);
                let board_expression = format!("invers({f_plain})");
                let prompt_latex = format!(r"f(x) = {f_tex},\quad f^{{-1}}(x) = \text{{?}}");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_expression.clone(),
                    board_expression,
                    prompt_text: "Tentukan fungsi invers dari fungsi linear berikut.".to_string(),
                    prompt_latex,
                    parameters,
                }
            }
            Pattern::InvRational => {
                let a = pick_from(rng, &[2, 3, 4, -2, -3]);
                let c = pick_from(rng, &[1, 2]);
                let mut d = pick_from(rng, &[-5, -4, -3, -1, 1, 3, 4, 5]);
                // Keep a != d and a != -d so swapping/negating a and d yields distinct distractors.
                while d == a || d == -a || d == 0 {
                    d += 1;
                }
                let mut b = pick_from(rng, &[-5, -4, -3, -2, -1, 1, 2, 3, 4, 5]);
                while a * d - b * c == 0 || b == 0 || b == -d {
                    b += 1;
                }
                for (name, v) in [("a", a), ("b", b), ("c", c), ("d", d)] {
                    parameters.insert(name.to_string(), v.to_string());
                }
                let f_plain = fmt_rational_plain(a, b, c, d);
                let f_tex = fmt_rational_latex(a, b, c, d);
                let board_expression = format!("invers({f_plain})");
                let prompt_latex = format!(r"f(x) = {f_tex},\quad f^{{-1}}(x) = \text{{?}}");
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: board_expression.clone(),
                    board_expression,
                    prompt_text: "Tentukan fungsi invers dari fungsi pecahan linear berikut."
                        .to_string(),
                    prompt_latex,
                    parameters,
                }
            }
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
            GeneratorError::InvalidBlueprint("Pola soal komposisi/invers tidak valid.".into())
        })?;

        match pattern {
            Pattern::CompEval => {
                let (a, b, c, d, k) = (
                    param_i64(blueprint, "a")?,
                    param_i64(blueprint, "b")?,
                    param_i64(blueprint, "c")?,
                    param_i64(blueprint, "d")?,
                    param_i64(blueprint, "k")?,
                );
                let val = ExactValue::from_int(a * (c * k + d) + b);
                let latex = val.to_latex();
                Ok((CanonicalAnswer::Scalar(val), latex))
            }
            Pattern::CompSymbolic => {
                let (a, b, c, d) = (
                    param_i64(blueprint, "a")?,
                    param_i64(blueprint, "b")?,
                    param_i64(blueprint, "c")?,
                    param_i64(blueprint, "d")?,
                );
                let slope = a * c;
                let intercept = a * d + b;
                let plain = fmt_linear_plain(slope, intercept);
                let expr = parse_expr(&plain)?;
                let fp = build_symbolic_fingerprint(&expr, "x")?;
                Ok((
                    CanonicalAnswer::Symbolic(fp),
                    fmt_linear_latex(slope, intercept),
                ))
            }
            Pattern::InvLinear => {
                let (a, b) = (param_i64(blueprint, "a")?, param_i64(blueprint, "b")?);
                let (num_a, num_b, den) = if a < 0 {
                    (-1, b, -a)
                } else {
                    (1, -b, a)
                };
                let plain = format!("({})/{den}", fmt_linear_plain(num_a, num_b));
                let latex = format!(r"\frac{{{}}}{{{den}}}", fmt_linear_latex(num_a, num_b));
                let expr = parse_expr(&plain)?;
                let fp = build_symbolic_fingerprint(&expr, "x")?;
                Ok((CanonicalAnswer::Symbolic(fp), latex))
            }
            Pattern::InvRational => {
                let (a, b, c, d) = (
                    param_i64(blueprint, "a")?,
                    param_i64(blueprint, "b")?,
                    param_i64(blueprint, "c")?,
                    param_i64(blueprint, "d")?,
                );
                // f(x) = (ax + b)/(cx + d) => f^-1(x) = (-dx + b)/(cx - a)
                let plain = fmt_rational_plain(-d, b, c, -a);
                let latex = fmt_rational_latex(-d, b, c, -a);
                let expr = parse_expr(&plain)?;
                let fp = build_symbolic_fingerprint(&expr, "x")?;
                Ok((CanonicalAnswer::Symbolic(fp), latex))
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

        match pattern {
            Pattern::CompEval => {
                let (Ok(a), Ok(b), Ok(c), Ok(d), Ok(k)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "k"),
                ) else {
                    return Vec::new();
                };
                let rev = c * (a * k + b) + d;
                let sum_fg = (a * k + b) + (c * k + d);
                let no_dist = a * c * k + b;
                let wrong_d = a * (c * k - d) + b;
                vec![
                    Ok(scalar_distractor(
                        rev,
                        "comp_reversed_order",
                        "Urutan komposisi terbalik menjadi (g o f)(k); hitung g(k) dulu lalu masukkan ke f.",
                    )),
                    Ok(scalar_distractor(
                        sum_fg,
                        "comp_added_functions",
                        "Komposisi bukan penjumlahan f(k) + g(k), melainkan memasukkan hasil g(k) ke dalam f.",
                    )),
                    Ok(scalar_distractor(
                        no_dist,
                        "comp_missed_inner_const",
                        "Konstanta pada g(k) ikut dikalikan oleh koefisien fungsi f.",
                    )),
                    Ok(scalar_distractor(
                        wrong_d,
                        "comp_wrong_inner_sign",
                        "Periksa kembali tanda penjumlahan atau pengurangan saat menghitung g(k).",
                    )),
                ]
            }
            Pattern::CompSymbolic => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let c1 = (a * c, c * b + d);
                let c2 = (a * c, b + d);
                let c3 = (a * c, a * d - b);
                let c4 = (a + c, b + d);
                vec![
                    symbolic_distractor(
                        &fmt_linear_plain(c1.0, c1.1),
                        fmt_linear_latex(c1.0, c1.1),
                        "comp_sym_reversed",
                        "Urutan komposisi terbalik menjadi (g o f)(x); substitusikan g(x) ke dalam f(x).",
                    ),
                    symbolic_distractor(
                        &fmt_linear_plain(c2.0, c2.1),
                        fmt_linear_latex(c2.0, c2.1),
                        "comp_sym_missed_dist",
                        "Koefisien luar f harus dikalikan ke seluruh suku g(x), termasuk konstantanya.",
                    ),
                    symbolic_distractor(
                        &fmt_linear_plain(c3.0, c3.1),
                        fmt_linear_latex(c3.0, c3.1),
                        "comp_sym_wrong_const_sign",
                        "Periksa tanda konstanta dari f(x) saat digabungkan dengan hasil substitusi.",
                    ),
                    symbolic_distractor(
                        &fmt_linear_plain(c4.0, c4.1),
                        fmt_linear_latex(c4.0, c4.1),
                        "comp_sym_added",
                        "Komposisi mengganti x di f dengan g(x), bukan menjumlahkan f(x) dan g(x).",
                    ),
                ]
            }
            Pattern::InvLinear => {
                let (Ok(a), Ok(b)) = (param_i64(blueprint, "a"), param_i64(blueprint, "b")) else {
                    return Vec::new();
                };
                let (na_plus, nb_plus, den) = if a < 0 {
                    (-1, -b, -a)
                } else {
                    (1, b, a)
                };
                let d1_plain = format!("({})/{den}", fmt_linear_plain(na_plus, nb_plus));
                let d1_tex = format!(r"\frac{{{}}}{{{den}}}", fmt_linear_latex(na_plus, nb_plus));

                let d2_plain = format!("x/{a} - ({b})");
                let d2_tex = if b > 0 {
                    format!(r"\frac{{x}}{{{a}}} - {b}")
                } else {
                    format!(r"\frac{{x}}{{{a}}} + {}", b.abs())
                };

                let d3_plain = fmt_linear_plain(a, -b);
                let d3_tex = fmt_linear_latex(a, -b);

                let (na4, nb4, den4) = if b < 0 { (-1, a, -b) } else { (1, -a, b) };
                let d4_plain = format!("({})/{den4}", fmt_linear_plain(na4, nb4));
                let d4_tex = format!(r"\frac{{{}}}{{{den4}}}", fmt_linear_latex(na4, nb4));

                vec![
                    symbolic_distractor(
                        &d1_plain,
                        d1_tex,
                        "inv_linear_wrong_const_sign",
                        "Saat memindahkan konstanta ke ruas lain, tandanya harus berlawanan.",
                    ),
                    symbolic_distractor(
                        &d2_plain,
                        d2_tex,
                        "inv_linear_partial_div",
                        "Konstanta setelah pindah ruas ikut dibagi dengan koefisien x.",
                    ),
                    symbolic_distractor(
                        &d3_plain,
                        d3_tex,
                        "inv_linear_forgot_div",
                        "Setelah membalik konstanta, bagi seluruh ruas dengan koefisien x.",
                    ),
                    symbolic_distractor(
                        &d4_plain,
                        d4_tex,
                        "inv_linear_swapped_ab",
                        "Posisi koefisien x dan konstanta tertukar saat mengisolasi variabel.",
                    ),
                ]
            }
            Pattern::InvRational => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                vec![
                    symbolic_distractor(
                        &fmt_rational_plain(d, b, c, a),
                        fmt_rational_latex(d, b, c, a),
                        "inv_rat_forgot_negate_ad",
                        "Pada invers pecahan linear, tukar a dan d sekaligus balik tanda keduanya menjadi -d dan -a.",
                    ),
                    symbolic_distractor(
                        &fmt_rational_plain(-a, b, c, -d),
                        fmt_rational_latex(-a, b, c, -d),
                        "inv_rat_forgot_swap_ad",
                        "Tanda a dan d sudah dibalik, tetapi posisinya belum ditukar.",
                    ),
                    symbolic_distractor(
                        &fmt_rational_plain(-d, -b, c, -a),
                        fmt_rational_latex(-d, -b, c, -a),
                        "inv_rat_negated_b",
                        "Konstanta b dan koefisien c tetap pada posisi serta tanda semula.",
                    ),
                    symbolic_distractor(
                        &fmt_rational_plain(c, d, a, b),
                        fmt_rational_latex(c, d, a, b),
                        "inv_rat_reciprocal",
                        "Itu kebalikan 1/f(x), bukan fungsi invers f^-1(x). Selesaikan y = f(x) untuk x.",
                    ),
                ]
            }
        }
    }
}
