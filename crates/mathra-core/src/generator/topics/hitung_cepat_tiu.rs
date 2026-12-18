use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct HitungCepatTiuGenerator;

#[derive(Debug, Clone, Copy)]
enum TiuPattern {
    /// `a^2 - b^2` (Easy)
    DiffSquares,
    /// `(10d + 5)^2` (Easy)
    SquareEnd5,
    /// `n * 11` with carry (Easy)
    Mul11Carry,
    /// Special TIU percentages `37.5% * 64`, etc. (Easy)
    SpecialPercent,
    /// `3^n + 3^n + 3^n` or `2^n + 2^n` (Medium)
    ExpSameBase,
    /// `(m - d) * (m + d)` around round midpoint (Medium)
    MidpointMul,
    /// `a + (a+1) + (a+2) + ... + b` (Medium)
    GaussEllipsis,
    /// `(c + d)(c - d) - c^2` or `c^2 - (c + d)(c - d)` (Hard)
    AdjSubst,
    /// `sqrt((p + q) ± 2*sqrt(p*q))` (Hard)
    NestedRadical,
    /// `1/(1*2) + 1/(2*3) + ... + 1/(n*(n+1))` (Hard)
    TelescopicEllipsis,
}

impl TiuPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::DiffSquares => "diff_squares",
            Self::SquareEnd5 => "square_end_5",
            Self::Mul11Carry => "mul_11_carry",
            Self::SpecialPercent => "special_percent",
            Self::ExpSameBase => "exp_same_base",
            Self::MidpointMul => "midpoint_mul",
            Self::GaussEllipsis => "gauss_ellipsis",
            Self::AdjSubst => "adj_subst",
            Self::NestedRadical => "nested_radical",
            Self::TelescopicEllipsis => "telescopic_ellipsis",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "diff_squares" => Some(Self::DiffSquares),
            "square_end_5" => Some(Self::SquareEnd5),
            "mul_11_carry" => Some(Self::Mul11Carry),
            "special_percent" => Some(Self::SpecialPercent),
            "exp_same_base" => Some(Self::ExpSameBase),
            "midpoint_mul" => Some(Self::MidpointMul),
            "gauss_ellipsis" => Some(Self::GaussEllipsis),
            "adj_subst" => Some(Self::AdjSubst),
            "nested_radical" => Some(Self::NestedRadical),
            "telescopic_ellipsis" => Some(Self::TelescopicEllipsis),
            _ => None,
        }
    }
}

const SPECIAL_PCTS: [(&str, i64, i64); 6] = [
    ("12.5", 1, 8),
    ("25", 1, 4),
    ("37.5", 3, 8),
    ("62.5", 5, 8),
    ("75", 3, 4),
    ("87.5", 7, 8),
];

const NESTED_PAIRS: [(i64, i64); 10] = [
    (5, 2),
    (5, 3),
    (7, 2),
    (7, 3),
    (7, 5),
    (6, 5),
    (11, 2),
    (11, 3),
    (10, 3),
    (10, 7),
];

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

fn scalar_distractor(val: ExactValue, misconception_id: &str, diagnostic_hint: &str) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn int_distractor(val: i64, misconception_id: &str, diagnostic_hint: &str) -> Distractor {
    scalar_distractor(ExactValue::from_int(val), misconception_id, diagnostic_hint)
}

fn exact_surd_pair(p: i64, q: i64, is_plus: bool) -> Result<ExactValue, GeneratorError> {
    let sp = ExactValue::from_int(p).checked_sqrt()?;
    let sq = ExactValue::from_int(q).checked_sqrt()?;
    let combined = if is_plus {
        sp.checked_add(&sq)?
    } else {
        sp.checked_sub(&sq)?
    };
    Ok(combined)
}

impl TopicGenerator for HitungCepatTiuGenerator {
    fn id(&self) -> &'static str {
        "hitung_cepat_tiu"
    }

    fn title(&self) -> &'static str {
        "Hitung Cepat TIU & UTBK"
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
        let mut params = BTreeMap::new();
        let (pattern, prompt_text, prompt_latex, board_expr) = match difficulty {
            Difficulty::Easy => match rng.gen_range_usize(0, 3) {
                0 => {
                    let gap = match rng.gen_range_usize(0, 2) {
                        0 => 1i64,
                        1 => 2,
                        _ => 4,
                    };
                    let b = rng.gen_range_i64(14, 95);
                    let a = b + gap;
                    params.insert("a".into(), a.to_string());
                    params.insert("b".into(), b.to_string());
                    (
                        TiuPattern::DiffSquares,
                        "Hitung cepat selisih kuadrat berikut:".to_string(),
                        format!("{a}^2 - {b}^2"),
                        format!("{a}^2 - {b}^2"),
                    )
                }
                1 => {
                    let d = rng.gen_range_i64(2, 8);
                    let n = d * 10 + 5;
                    params.insert("d".into(), d.to_string());
                    params.insert("n".into(), n.to_string());
                    (
                        TiuPattern::SquareEnd5,
                        "Hitung cepat kuadrat bilangan berakhiran 5:".to_string(),
                        format!("{n}^2"),
                        format!("{n}^2"),
                    )
                }
                2 => {
                    // Pick 2-digit number with digit sum >= 10 so carry is genuinely tested.
                    let d1 = rng.gen_range_i64(3, 8);
                    let min_d2 = (10 - d1).max(2);
                    let d2 = rng.gen_range_i64(min_d2, 9);
                    let n = d1 * 10 + d2;
                    params.insert("n".into(), n.to_string());
                    (
                        TiuPattern::Mul11Carry,
                        "Hitung cepat perkalian dengan 11 berikut:".to_string(),
                        format!(r"{n} \times 11"),
                        format!("{n} * 11"),
                    )
                }
                _ => {
                    let idx = rng.gen_range_usize(0, SPECIAL_PCTS.len() - 1);
                    let (pct_s, num, den) = SPECIAL_PCTS[idx];
                    let mult = rng.gen_range_i64(3, 18);
                    let base = den * mult;
                    params.insert("num".into(), num.to_string());
                    params.insert("den".into(), den.to_string());
                    params.insert("base".into(), base.to_string());
                    let pct_disp = pct_s.replace('.', ",");
                    (
                        TiuPattern::SpecialPercent,
                        "Hitung cepat persen istimewa TIU berikut:".to_string(),
                        format!(r"{pct_disp}\% \times {base}"),
                        format!("{pct_s}% * {base}"),
                    )
                }
            },
            Difficulty::Medium => match rng.gen_range_usize(0, 2) {
                0 => {
                    if rng.gen_range_usize(0, 1) == 0 {
                        let n = rng.gen_range_i64(4, 8);
                        params.insert("base".into(), "3".into());
                        params.insert("n".into(), n.to_string());
                        (
                            TiuPattern::ExpSameBase,
                            "Tentukan hasil penjumlahan pangkat basis sama:".to_string(),
                            format!("3^{{{n}}} + 3^{{{n}}} + 3^{{{n}}}"),
                            format!("3^{n} + 3^{n} + 3^{n}"),
                        )
                    } else {
                        let n = rng.gen_range_i64(5, 13);
                        params.insert("base".into(), "2".into());
                        params.insert("n".into(), n.to_string());
                        (
                            TiuPattern::ExpSameBase,
                            "Tentukan hasil penjumlahan pangkat basis sama:".to_string(),
                            format!("2^{{{n}}} + 2^{{{n}}}"),
                            format!("2^{n} + 2^{n}"),
                        )
                    }
                }
                1 => {
                    const MIDS: [i64; 7] = [30, 40, 50, 60, 70, 80, 100];
                    let m = MIDS[rng.gen_range_usize(0, MIDS.len() - 1)];
                    let d = rng.gen_range_i64(1, 6);
                    let a = m - d;
                    let b = m + d;
                    params.insert("m".into(), m.to_string());
                    params.insert("d".into(), d.to_string());
                    (
                        TiuPattern::MidpointMul,
                        "Hitung cepat perkalian dengan trik nilai tengah:".to_string(),
                        format!(r"{a} \times {b}"),
                        format!("{a} * {b}"),
                    )
                }
                _ => {
                    let a = rng.gen_range_i64(12, 75);
                    let count = rng.gen_range_i64(11, 35);
                    let b = a + count - 1;
                    params.insert("a".into(), a.to_string());
                    params.insert("b".into(), b.to_string());
                    (
                        TiuPattern::GaussEllipsis,
                        "Hitung jumlah deret berurutan berikut:".to_string(),
                        format!(r"{a} + {} + {} + \dots + {b}", a + 1, a + 2),
                        format!("{a} + {} + {} + ... + {b}", a + 1, a + 2),
                    )
                }
            },
            Difficulty::Hard => match rng.gen_range_usize(0, 2) {
                0 => {
                    let c = rng.gen_range_i64(2020, 2099);
                    let d = rng.gen_range_i64(1, 9);
                    let prod_first = rng.gen_range_usize(0, 1) == 0;
                    let a = c + d;
                    let b = c - d;
                    params.insert("c".into(), c.to_string());
                    params.insert("d".into(), d.to_string());
                    params.insert("prod_first".into(), if prod_first { "1" } else { "0" }.into());
                    let (latex, plain) = if prod_first {
                        (
                            format!(r"{a} \times {b} - {c}^2"),
                            format!("{a} * {b} - {c}^2"),
                        )
                    } else {
                        (
                            format!(r"{c}^2 - {a} \times {b}"),
                            format!("{c}^2 - {a} * {b}"),
                        )
                    };
                    (
                        TiuPattern::AdjSubst,
                        "Hitung cepat dengan pemisalan angka berdekatan:".to_string(),
                        latex,
                        plain,
                    )
                }
                1 => {
                    let (p, q) = NESTED_PAIRS[rng.gen_range_usize(0, NESTED_PAIRS.len() - 1)];
                    let is_plus = rng.gen_range_usize(0, 1) == 0;
                    let a = p + q;
                    let b = p * q;
                    let op = if is_plus { "+" } else { "-" };
                    params.insert("p".into(), p.to_string());
                    params.insert("q".into(), q.to_string());
                    params.insert("is_plus".into(), if is_plus { "1" } else { "0" }.into());
                    (
                        TiuPattern::NestedRadical,
                        "Sederhanakan bentuk akar bersarang ganda berikut:".to_string(),
                        format!(r"\sqrt{{{a} {op} 2\sqrt{{{b}}}}}"),
                        format!("sqrt({a} {op} 2*sqrt({b}))"),
                    )
                }
                _ => {
                    let n = rng.gen_range_i64(15, 99);
                    params.insert("n".into(), n.to_string());
                    (
                        TiuPattern::TelescopicEllipsis,
                        "Hitung jumlah deret teleskopik berikut:".to_string(),
                        format!(
                            r"\frac{{1}}{{1 \cdot 2}} + \frac{{1}}{{2 \cdot 3}} + \dots + \frac{{1}}{{{n} \cdot {}}}",
                            n + 1
                        ),
                        format!("1/(1*2) + 1/(2*3) + ... + 1/({n}*{})", n + 1),
                    )
                }
            },
        };

        params.insert("pattern".into(), pattern.as_str().to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            prompt_text,
            prompt_latex,
            expr_plain: board_expr.clone(),
            board_expression: board_expr,
            parameters: params,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .ok_or_else(|| GeneratorError::InvalidBlueprint("Parameter 'pattern' hilang".into()))?;
        let pattern = TiuPattern::parse(pat_str).ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!(
                "Pola hitung_cepat_tiu tidak dikenal: {pat_str}"
            ))
        })?;

        let ev = match pattern {
            TiuPattern::DiffSquares => {
                let a = param_i64(blueprint, "a")?;
                let b = param_i64(blueprint, "b")?;
                ExactValue::from_int((a + b) * (a - b))
            }
            TiuPattern::SquareEnd5 => {
                let n = param_i64(blueprint, "n")?;
                ExactValue::from_int(n * n)
            }
            TiuPattern::Mul11Carry => {
                let n = param_i64(blueprint, "n")?;
                ExactValue::from_int(n * 11)
            }
            TiuPattern::SpecialPercent => {
                let num = param_i64(blueprint, "num")?;
                let den = param_i64(blueprint, "den")?;
                let base = param_i64(blueprint, "base")?;
                ExactValue::from_int((base / den) * num)
            }
            TiuPattern::ExpSameBase => {
                let base = param_i64(blueprint, "base")?;
                let n = param_i64(blueprint, "n")?;
                ExactValue::from_int(base).checked_pow(&ExactValue::from_int(n + 1))?
            }
            TiuPattern::MidpointMul => {
                let m = param_i64(blueprint, "m")?;
                let d = param_i64(blueprint, "d")?;
                ExactValue::from_int(m * m - d * d)
            }
            TiuPattern::GaussEllipsis => {
                let a = param_i64(blueprint, "a")?;
                let b = param_i64(blueprint, "b")?;
                let count = b - a + 1;
                ExactValue::from_int(count * (a + b) / 2)
            }
            TiuPattern::AdjSubst => {
                let d = param_i64(blueprint, "d")?;
                let prod_first = param_i64(blueprint, "prod_first")? == 1;
                ExactValue::from_int(if prod_first { -(d * d) } else { d * d })
            }
            TiuPattern::NestedRadical => {
                let p = param_i64(blueprint, "p")?;
                let q = param_i64(blueprint, "q")?;
                let is_plus = param_i64(blueprint, "is_plus")? == 1;
                exact_surd_pair(p, q, is_plus)?
            }
            TiuPattern::TelescopicEllipsis => {
                let n = param_i64(blueprint, "n")?;
                ExactValue::from_ratio(n, n + 1)?
            }
        };

        Ok((CanonicalAnswer::Scalar(ev.clone()), ev.to_latex()))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let Some(pattern) = blueprint
            .parameters
            .get("pattern")
            .and_then(|s| TiuPattern::parse(s))
        else {
            return Vec::new();
        };

        match pattern {
            TiuPattern::DiffSquares => {
                let (Ok(a), Ok(b)) = (param_i64(blueprint, "a"), param_i64(blueprint, "b")) else {
                    return Vec::new();
                };
                let gap = a - b;
                let mut list = vec![
                    Ok(int_distractor(
                        gap * gap,
                        "tiu_diff_sq_as_sub_sq",
                        "Hati-hati: a² - b² = (a + b)(a - b), bukan (a - b)².",
                    )),
                    Ok(int_distractor(
                        a + b,
                        "tiu_diff_sq_forgot_gap",
                        "Jangan lupa mengalikan (a + b) dengan selisihnya (a - b).",
                    )),
                    Ok(int_distractor(
                        (a + b) * gap + 2,
                        "tiu_diff_sq_off_by_2",
                        "Periksa kembali penjumlahan a + b sebelum dikalikan (a - b).",
                    )),
                ];
                if gap == 1 {
                    list.push(Ok(int_distractor(
                        (a + b) * 2,
                        "tiu_diff_sq_doubled",
                        "Karena a - b = 1, hasilnya cukup a + b saja tanpa dikali 2.",
                    )));
                }
                list
            }
            TiuPattern::SquareEnd5 => {
                let Ok(d) = param_i64(blueprint, "d") else {
                    return Vec::new();
                };
                vec![
                    Ok(int_distractor(
                        d * d * 100 + 25,
                        "tiu_sq5_used_d_squared",
                        "Digit depan dikalikan kakaknya: d(d + 1), bukan d × d.",
                    )),
                    Ok(int_distractor(
                        (d + 1) * (d + 1) * 100 + 25,
                        "tiu_sq5_used_d_plus_1_sq",
                        "Bagian depan adalah d(d + 1), bukan (d + 1)².",
                    )),
                    Ok(int_distractor(
                        d * (d + 1) * 100 + 5,
                        "tiu_sq5_wrote_05_not_25",
                        "Dua digit terakhir untuk kuadrat akhiran 5 selalu 25 (dari 5 × 5), bukan 05.",
                    )),
                ]
            }
            TiuPattern::Mul11Carry => {
                let Ok(n) = param_i64(blueprint, "n") else {
                    return Vec::new();
                };
                let d1 = n / 10;
                let d2 = n % 10;
                let mid = d1 + d2;
                vec![
                    Ok(int_distractor(
                        d1 * 100 + (mid % 10) * 10 + d2,
                        "tiu_mul11_forgot_carry",
                        "Karena jumlah dua digitnya ≥ 10, jangan lupa menambahkan simpanan 1 ke digit paling depan.",
                    )),
                    Ok(int_distractor(
                        d1 * 1000 + mid * 10 + d2,
                        "tiu_mul11_no_carry_4digit",
                        "Hasil jumlah digit tengah tidak boleh langsung ditulis dua angka tanpa carry ke digit depan.",
                    )),
                    Ok(int_distractor(
                        n * 10 + d1,
                        "tiu_mul11_added_tens_digit",
                        "Perkalian dengan 11 setara n × 10 + n, bukan hanya menambah digit puluhannya.",
                    )),
                ]
            }
            TiuPattern::SpecialPercent => {
                let (Ok(num), Ok(den), Ok(base)) = (
                    param_i64(blueprint, "num"),
                    param_i64(blueprint, "den"),
                    param_i64(blueprint, "base"),
                ) else {
                    return Vec::new();
                };
                let q = base / den;
                let alt_num = if num + 2 < den { num + 2 } else { (num - 2).max(1) };
                vec![
                    Ok(int_distractor(
                        q * alt_num,
                        "tiu_pct_wrong_numerator",
                        "Cek kembali hafalan pecahan istimewa TIU (12,5% = 1/8, 37,5% = 3/8, 62,5% = 5/8, 87,5% = 7/8).",
                    )),
                    Ok(int_distractor(
                        q,
                        "tiu_pct_forgot_multiply_num",
                        "Setelah membagi dengan penyebut pecahan, jangan lupa mengalikannya dengan pembilang.",
                    )),
                    Ok(int_distractor(
                        q * num + q,
                        "tiu_pct_off_by_one_part",
                        "Hitung ulang jumlah bagian pembilang pada pecahan persen istimewanya.",
                    )),
                ]
            }
            TiuPattern::ExpSameBase => {
                let (Ok(base), Ok(n)) = (param_i64(blueprint, "base"), param_i64(blueprint, "n"))
                else {
                    return Vec::new();
                };
                let Ok(same_pow) = ExactValue::from_int(base).checked_pow(&ExactValue::from_int(n))
                else {
                    return Vec::new();
                };
                let Ok(plus_two) =
                    ExactValue::from_int(base).checked_pow(&ExactValue::from_int(n + 2))
                else {
                    return Vec::new();
                };
                let Ok(wrong_mult) = same_pow.checked_mul(&ExactValue::from_int(base + 1)) else {
                    return Vec::new();
                };
                vec![
                    Ok(scalar_distractor(
                        plus_two,
                        "tiu_exp_added_exponents_wrongly",
                        "Pada penjumlahan pangkat kembar, pangkat tidak dijumlahkan begitu saja; kelompokkan dulu menjadi k · aⁿ.",
                    )),
                    Ok(scalar_distractor(
                        same_pow,
                        "tiu_exp_forgot_count_factor",
                        "Ada beberapa suku identik yang dijumlahkan, jadi hasilnya bukan tetap aⁿ saja.",
                    )),
                    Ok(scalar_distractor(
                        wrong_mult,
                        "tiu_exp_miscounted_terms",
                        "Hitung tepat banyaknya suku kembar sebelum menggabungkannya dengan pangkat.",
                    )),
                ]
            }
            TiuPattern::MidpointMul => {
                let (Ok(m), Ok(d)) = (param_i64(blueprint, "m"), param_i64(blueprint, "d")) else {
                    return Vec::new();
                };
                let third_val = if d == 2 { m * m + d } else { m * m - 2 * d };
                vec![
                    Ok(int_distractor(
                        m * m + d * d,
                        "tiu_mid_added_d_sq",
                        "Rumus nilai tengah adalah (m - d)(m + d) = m² - d², jadi d² dikurangkan, bukan ditambahkan.",
                    )),
                    Ok(int_distractor(
                        m * m - d,
                        "tiu_mid_forgot_square_d",
                        "Jarak d dari titik tengah harus dikuadratkan menjadi d², bukan d saja.",
                    )),
                    Ok(int_distractor(
                        third_val,
                        "tiu_mid_used_2d",
                        "Pada (m - d)(m + d), suku pengurangnya adalah d², bukan hasil kali biasa atau penjumlahan.",
                    )),
                ]
            }
            TiuPattern::GaussEllipsis => {
                let (Ok(a), Ok(b)) = (param_i64(blueprint, "a"), param_i64(blueprint, "b")) else {
                    return Vec::new();
                };
                let count = b - a + 1;
                vec![
                    Ok(int_distractor(
                        (b - a) * (a + b) / 2,
                        "tiu_gauss_forgot_plus_one",
                        "Banyak suku dari a sampai b adalah (b - a) + 1. Jangan lupa menambah 1 agar ujung ikut terhitung.",
                    )),
                    Ok(int_distractor(
                        count * (a + b),
                        "tiu_gauss_forgot_div_2",
                        "Jumlah deret Gauss harus dibagi 2 karena setiap pasangan ujung terdiri dari dua suku.",
                    )),
                    Ok(int_distractor(
                        (count + 1) * (a + b) / 2,
                        "tiu_gauss_extra_term",
                        "Periksa kembali banyaknya suku n = (b - a) + 1 agar tidak kelebihan satu suku.",
                    )),
                ]
            }
            TiuPattern::AdjSubst => {
                let (Ok(d), Ok(pf)) = (
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "prod_first"),
                ) else {
                    return Vec::new();
                };
                let ans = if pf == 1 { -(d * d) } else { d * d };
                vec![
                    Ok(int_distractor(
                        -ans,
                        "tiu_adj_wrong_sign",
                        "Perhatikan urutan pengurangannya saat membuka tanda kurung pada (x² - d²) dan x².",
                    )),
                    Ok(int_distractor(
                        if pf == 1 { -d } else { d },
                        "tiu_adj_forgot_square_d",
                        "Dari (x + d)(x - d) = x² - d², sisa konstantanya adalah d², bukan d.",
                    )),
                    Ok(int_distractor(
                        0,
                        "tiu_adj_assumed_zero",
                        "Suku x² memang saling coret, tetapi masih menyisakan suku konstanta ±d².",
                    )),
                ]
            }
            TiuPattern::NestedRadical => {
                let (Ok(p), Ok(q), Ok(ip)) = (
                    param_i64(blueprint, "p"),
                    param_i64(blueprint, "q"),
                    param_i64(blueprint, "is_plus"),
                ) else {
                    return Vec::new();
                };
                let is_plus = ip == 1;
                let mut list = Vec::new();
                if let Ok(flipped) = exact_surd_pair(p, q, !is_plus) {
                    list.push(Ok(scalar_distractor(
                        flipped,
                        "tiu_nested_rad_wrong_sign",
                        "Tanda di antara √p dan √q mengikuti tanda di depan 2√(pq).",
                    )));
                }
                if !is_plus
                    && let Ok(neg_order) = exact_surd_pair(q, p, false)
                {
                    list.push(Ok(scalar_distractor(
                        neg_order,
                        "tiu_nested_rad_swapped_order",
                        "Nilai akar kuadrat utama tidak pernah negatif, jadi letakkan √p yang lebih besar di depan.",
                    )));
                }
                if let Ok(sum_root) = ExactValue::from_int(p + q).checked_sqrt() {
                    list.push(Ok(scalar_distractor(
                        sum_root,
                        "tiu_nested_rad_merged_sum",
                        "Akar tidak bisa langsung digabung jadi √(p + q); pecah menjadi √p ± √q dengan p·q = b.",
                    )));
                }
                list.push(Ok(int_distractor(
                    if is_plus { p + q } else { p - q },
                    "tiu_nested_rad_dropped_roots",
                    "Hasil penyederhanaan pola √((p + q) ± 2√(pq)) masih berbentuk √p ± √q, bukan p ± q.",
                )));
                list
            }
            TiuPattern::TelescopicEllipsis => {
                let Ok(n) = param_i64(blueprint, "n") else {
                    return Vec::new();
                };
                let mut list = Vec::new();
                if let Ok(tail_only) = ExactValue::from_ratio(1, n + 1) {
                    list.push(Ok(scalar_distractor(
                        tail_only,
                        "tiu_tele_tail_only",
                        "Sisa deret teleskopik adalah 1 - 1/(n + 1), bukan hanya suku terakhir 1/(n + 1).",
                    )));
                }
                if let Ok(off_n) = ExactValue::from_ratio(n - 1, n) {
                    list.push(Ok(scalar_distractor(
                        off_n,
                        "tiu_tele_off_by_one_n",
                        "Suku terakhir 1/(n(n + 1)) pecah menjadi 1/n - 1/(n + 1), jadi penyebut akhirnya n + 1.",
                    )));
                }
                if let Ok(inv) = ExactValue::from_ratio(n + 1, n) {
                    list.push(Ok(scalar_distractor(
                        inv,
                        "tiu_tele_flipped_fraction",
                        "Karena deret bernilai 1 - 1/(n + 1), hasilnya selalu kurang dari 1, yaitu n/(n + 1).",
                    )));
                }
                list
            }
        }
    }
}
