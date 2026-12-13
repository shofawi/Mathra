use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::{eval_str, parse_expr};
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct EksponenLogGenerator;

#[derive(Debug, Clone, Copy)]
enum EkspLogPattern {
    /// `base^m * base^n` (Easy)
    ExpMul,
    /// `base^m / base^n` with `m > n` (Easy)
    ExpDiv,
    /// `log(10^k)` (Easy)
    LogTenPow,
    /// `(base^m)^n` (Medium)
    PowerOfPower,
    /// `log(a) + log(b)` where `a * b = 10^k` (Medium & Hard)
    LogSum,
    /// `log(a) - log(b)` where `a / b = 10^k` (Medium & Hard, including negative `k`)
    LogDiff,
    /// `(base^m * base^n) / base^p` (Hard)
    ExpMulDiv,
}

impl EkspLogPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::ExpMul => "exp_mul",
            Self::ExpDiv => "exp_div",
            Self::LogTenPow => "log_ten_pow",
            Self::PowerOfPower => "power_of_power",
            Self::LogSum => "log_sum",
            Self::LogDiff => "log_diff",
            Self::ExpMulDiv => "exp_mul_div",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "exp_mul" => Some(Self::ExpMul),
            "exp_div" => Some(Self::ExpDiv),
            "log_ten_pow" => Some(Self::LogTenPow),
            "power_of_power" => Some(Self::PowerOfPower),
            "log_sum" => Some(Self::LogSum),
            "log_diff" => Some(Self::LogDiff),
            "exp_mul_div" => Some(Self::ExpMulDiv),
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

fn scalar_distractor(
    val: ExactValue,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn pow_exact(base: i64, exp: i64) -> Result<ExactValue, GeneratorError> {
    ExactValue::from_int(base)
        .checked_pow(&ExactValue::from_int(exp))
        .map_err(GeneratorError::from)
}

const LOG_SUM_MEDIUM: [(i64, i64, i64); 8] = [
    (4, 25, 2),
    (20, 5, 2),
    (50, 2, 2),
    (25, 40, 3),
    (8, 125, 3),
    (20, 50, 3),
    (4, 250, 3),
    (5, 200, 3),
];

const LOG_DIFF_MEDIUM: [(i64, i64, i64); 8] = [
    (200, 2, 2),
    (500, 5, 2),
    (300, 3, 2),
    (400, 4, 2),
    (8000, 8, 3),
    (6000, 6, 3),
    (2000, 2, 3),
    (5000, 5, 3),
];

const LOG_SUM_HARD: [(i64, i64, i64); 8] = [
    (125, 80, 4),
    (250, 40, 4),
    (500, 20, 4),
    (16, 625, 4),
    (500, 200, 5),
    (250, 400, 5),
    (125, 800, 5),
    (160, 625, 5),
];

const LOG_DIFF_HARD: [(i64, i64, i64); 8] = [
    (2, 200, -2),
    (5, 500, -2),
    (4, 4000, -3),
    (3, 3000, -3),
    (7, 7000, -3),
    (2, 20000, -4),
    (5, 50000, -4),
    (8, 80000, -4),
];

impl TopicGenerator for EksponenLogGenerator {
    fn id(&self) -> &'static str {
        "eksponen_log"
    }

    fn title(&self) -> &'static str {
        "Eksponen & Logaritma"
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
        let (pattern, expr_plain, prompt_text, prompt_latex) = match difficulty {
            Difficulty::Easy => match rng.gen_range_usize(0, 2) {
                0 => {
                    let base = if rng.gen_bool() { 2i64 } else { 3i64 };
                    let (m, n) = if base == 2 {
                        let m_val = rng.gen_range_i64(1, 3);
                        let mut n_val = rng.gen_range_i64(2, 4);
                        if m_val == 2 && n_val == 2 {
                            n_val = 3;
                        }
                        (m_val, n_val)
                    } else {
                        const PAIRS: [(i64, i64); 6] =
                            [(1, 2), (2, 1), (1, 3), (3, 1), (2, 3), (3, 2)];
                        PAIRS[rng.gen_range_usize(0, PAIRS.len() - 1)]
                    };
                    parameters.insert("base".to_string(), base.to_string());
                    parameters.insert("m".to_string(), m.to_string());
                    parameters.insert("n".to_string(), n.to_string());
                    (
                        EkspLogPattern::ExpMul,
                        format!("{base}^{m} * {base}^{n}"),
                        "Hitung hasil perkalian bilangan berpangkat berikut.".to_string(),
                        format!("{base}^{{{m}}} \\times {base}^{{{n}}}"),
                    )
                }
                1 => {
                    let base = match rng.gen_range_usize(0, 2) {
                        0 => 2i64,
                        1 => 3i64,
                        _ => 5i64,
                    };
                    let (m, n) = match base {
                        2 => {
                            let n_val = rng.gen_range_i64(2, 4);
                            let diff = rng.gen_range_i64(1, 4);
                            (n_val + diff, n_val)
                        }
                        3 => {
                            let n_val = rng.gen_range_i64(1, 3);
                            let diff = rng.gen_range_i64(1, 3);
                            (n_val + diff, n_val)
                        }
                        _ => {
                            let n_val = rng.gen_range_i64(1, 2);
                            let diff = rng.gen_range_i64(1, 2);
                            (n_val + diff, n_val)
                        }
                    };
                    parameters.insert("base".to_string(), base.to_string());
                    parameters.insert("m".to_string(), m.to_string());
                    parameters.insert("n".to_string(), n.to_string());
                    (
                        EkspLogPattern::ExpDiv,
                        format!("{base}^{m} / {base}^{n}"),
                        "Hitung hasil pembagian bilangan berpangkat berikut.".to_string(),
                        format!("\\frac{{{base}^{{{m}}}}}{{{base}^{{{n}}}}}"),
                    )
                }
                _ => {
                    let k = rng.gen_range_i64(2, 6);
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        EkspLogPattern::LogTenPow,
                        format!("log(10^{k})"),
                        "Tentukan nilai logaritma basis 10 berikut.".to_string(),
                        format!("\\log(10^{{{k}}})"),
                    )
                }
            },
            Difficulty::Medium => match rng.gen_range_usize(0, 2) {
                0 => {
                    let base = if rng.gen_bool() { 2i64 } else { 3i64 };
                    let (m, n) = if base == 2 {
                        const PAIRS: [(i64, i64); 6] =
                            [(2, 3), (3, 2), (3, 3), (2, 4), (4, 2), (2, 5)];
                        PAIRS[rng.gen_range_usize(0, PAIRS.len() - 1)]
                    } else {
                        const PAIRS: [(i64, i64); 4] = [(2, 3), (3, 2), (3, 3), (2, 4)];
                        PAIRS[rng.gen_range_usize(0, PAIRS.len() - 1)]
                    };
                    parameters.insert("base".to_string(), base.to_string());
                    parameters.insert("m".to_string(), m.to_string());
                    parameters.insert("n".to_string(), n.to_string());
                    (
                        EkspLogPattern::PowerOfPower,
                        format!("({base}^{m})^{n}"),
                        "Hitung nilai perpangkatan berikut.".to_string(),
                        format!("({base}^{{{m}}})^{{{n}}}"),
                    )
                }
                1 => {
                    let (a, b, k) = LOG_SUM_MEDIUM[rng.gen_range_usize(0, LOG_SUM_MEDIUM.len() - 1)];
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        EkspLogPattern::LogSum,
                        format!("log({a}) + log({b})"),
                        "Sederhanakan dan hitung nilai penjumlahan logaritma basis 10 berikut."
                            .to_string(),
                        format!("\\log({a}) + \\log({b})"),
                    )
                }
                _ => {
                    let (a, b, k) =
                        LOG_DIFF_MEDIUM[rng.gen_range_usize(0, LOG_DIFF_MEDIUM.len() - 1)];
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        EkspLogPattern::LogDiff,
                        format!("log({a}) - log({b})"),
                        "Sederhanakan dan hitung nilai pengurangan logaritma basis 10 berikut."
                            .to_string(),
                        format!("\\log({a}) - \\log({b})"),
                    )
                }
            },
            Difficulty::Hard => match rng.gen_range_usize(0, 2) {
                0 => {
                    let base = match rng.gen_range_usize(0, 2) {
                        0 => 2i64,
                        1 => 3i64,
                        _ => 5i64,
                    };
                    let (m, n, max_exp) = match base {
                        2 => {
                            let m_val = rng.gen_range_i64(2, 4);
                            let mut n_val = rng.gen_range_i64(2, 5);
                            if m_val == 2 && n_val == 2 {
                                n_val = 3;
                            }
                            (m_val, n_val, 5i64)
                        }
                        3 => {
                            let m_val = rng.gen_range_i64(2, 3);
                            let mut n_val = rng.gen_range_i64(2, 4);
                            if m_val == 2 && n_val == 2 {
                                n_val = 3;
                            }
                            (m_val, n_val, 4i64)
                        }
                        _ => {
                            let m_val = rng.gen_range_i64(2, 3);
                            let mut n_val = rng.gen_range_i64(2, 3);
                            if m_val == 2 && n_val == 2 {
                                n_val = 3;
                            }
                            (m_val, n_val, 3i64)
                        }
                    };
                    let s = m + n;
                    let p_min = (s - max_exp).max(2);
                    let p_max = s + 2;
                    let mut p = rng.gen_range_i64(p_min, p_max);
                    if p == s {
                        p = s - 1;
                    }
                    parameters.insert("base".to_string(), base.to_string());
                    parameters.insert("m".to_string(), m.to_string());
                    parameters.insert("n".to_string(), n.to_string());
                    parameters.insert("p".to_string(), p.to_string());
                    (
                        EkspLogPattern::ExpMulDiv,
                        format!("({base}^{m} * {base}^{n}) / {base}^{p}"),
                        "Hitung nilai eksak dari bentuk eksponen berikut.".to_string(),
                        format!("\\frac{{{base}^{{{m}}} \\times {base}^{{{n}}}}}{{{base}^{{{p}}}}}"),
                    )
                }
                1 => {
                    let (a, b, k) = LOG_SUM_HARD[rng.gen_range_usize(0, LOG_SUM_HARD.len() - 1)];
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        EkspLogPattern::LogSum,
                        format!("log({a}) + log({b})"),
                        "Gunakan sifat logaritma basis 10 untuk menghitung nilai berikut."
                            .to_string(),
                        format!("\\log({a}) + \\log({b})"),
                    )
                }
                _ => {
                    let (a, b, k) = LOG_DIFF_HARD[rng.gen_range_usize(0, LOG_DIFF_HARD.len() - 1)];
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        EkspLogPattern::LogDiff,
                        format!("log({a}) - log({b})"),
                        "Gunakan sifat logaritma basis 10 untuk menghitung nilai berikut."
                            .to_string(),
                        format!("\\log({a}) - \\log({b})"),
                    )
                }
            },
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text,
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let _ast = parse_expr(&blueprint.expr_plain)?;
        let val = eval_str(&blueprint.expr_plain)?;
        if !val.is_exact() {
            return Err(GeneratorError::InvalidBlueprint(
                "Hasil evaluasi eksponen atau logaritma harus berupa nilai eksak.".to_string(),
            ));
        }
        let latex = val.to_latex();
        Ok((CanonicalAnswer::Scalar(val), latex))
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
        let Some(pattern) = EkspLogPattern::parse(pat_str) else {
            return vec![
                eval_str(&blueprint.expr_plain)
                    .map(|v| {
                        scalar_distractor(
                            v.checked_neg(),
                            "eksp_wrong_exp_sign",
                            "Tanda hasil akhir terbalik. Periksa lagi tanda pangkat atau urutan pengurangannya.",
                        )
                    })
                    .map_err(GeneratorError::from),
            ];
        };

        match pattern {
            EkspLogPattern::ExpMul => {
                let (Ok(base), Ok(m), Ok(n)) = (
                    param_i64(blueprint, "base"),
                    param_i64(blueprint, "m"),
                    param_i64(blueprint, "n"),
                ) else {
                    return Vec::new();
                };
                vec![
                    pow_exact(base, m * n).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_mul_exponents",
                            "Kamu mengalikan kedua pangkatnya. Pada perkalian dengan basis sama, pangkatnya dijumlahkan.",
                        )
                    }),
                    Ok(scalar_distractor(
                        ExactValue::from_int(base * (m + n)),
                        "eksp_mul_base_and_exp",
                        "Basis dikalikan langsung dengan jumlah pangkat. Hitung sebagai perpangkatan berulang dari basisnya.",
                    )),
                    pow_exact(base, m.abs_diff(n) as i64).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_sub_instead_add",
                            "Pangkatnya terkurangi. Pengurangan pangkat berlaku saat operasinya pembagian.",
                        )
                    }),
                    eval_str(&format!("{base}^{m} + {base}^{n}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "eksp_add_values_wrong",
                                "Dua bilangan berpangkat itu dijumlahkan langsung. Perhatikan tanda perkalian di antara keduanya.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    pow_exact(base * base, m + n).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_double_base_mul",
                            "Kedua basisnya ikut dikalikan. Saat menjumlahkan pangkat, basisnya tetap sama.",
                        )
                    }),
                ]
            }
            EkspLogPattern::ExpDiv => {
                let (Ok(base), Ok(m), Ok(n)) = (
                    param_i64(blueprint, "base"),
                    param_i64(blueprint, "m"),
                    param_i64(blueprint, "n"),
                ) else {
                    return Vec::new();
                };
                let mut out = Vec::with_capacity(6);
                if n >= 2 && m % n == 0 && (m / n) != (m - n) {
                    out.push(pow_exact(base, m / n).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_div_exponents",
                            "Kamu membagi kedua pangkatnya. Pada pembagian dengan basis sama, kurangkan pangkat pembilang dengan pangkat penyebut.",
                        )
                    }));
                }
                out.push(pow_exact(base, m + n).map(|v| {
                    scalar_distractor(
                        v,
                        "eksp_add_in_div",
                        "Pangkat pembilang dan penyebut malah dijumlahkan seperti pada perkalian. Untuk pembagian basis sama, kurangkan pangkatnya.",
                    )
                }));
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int(base * (m - n)),
                    "eksp_mul_base_and_exp",
                    "Basis dikalikan langsung dengan selisih pangkat. Hitung sebagai perpangkatan dari basis tersebut.",
                )));
                out.push(pow_exact(base, n - m).map(|v| {
                    scalar_distractor(
                        v,
                        "eksp_reversed_sub_exp",
                        "Urutan pengurangan pangkatnya terbalik sehingga menjadi pecahan. Kurangkan pangkat atas dengan pangkat bawah.",
                    )
                }));
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int(m - n),
                    "eksp_forgot_base",
                    "Kamu baru menghitung selisih pangkatnya saja. Gunakan selisih itu sebagai pangkat dari basisnya.",
                )));
                out.push(
                    eval_str(&format!("{base}^{m} - {base}^{n}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "eksp_sub_values_wrong",
                                "Nilai pembilang dan penyebut dikurangkan langsung. Pada pembagian basis sama, kurangkan pangkatnya.",
                            )
                        })
                        .map_err(GeneratorError::from),
                );
                out
            }
            EkspLogPattern::LogTenPow => {
                let Ok(k) = param_i64(blueprint, "k") else {
                    return Vec::new();
                };
                let mut out = vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(10 * k),
                        "log_mul_base_exp",
                        "Basis 10 ikut dikalikan dengan pangkatnya. Nilai logaritma basis 10 dari 10 berpangkat langsung sama dengan pangkatnya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k + 1),
                        "log_off_by_one_high",
                        "Nilai pangkatnya terhitung kelebihan satu. Periksa lagi angka pangkat yang menempel pada 10.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k - 1),
                        "log_off_by_one_low",
                        "Nilai pangkatnya terhitung kurang satu. Cek kembali pangkat pada basis 10.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(10 + k),
                        "log_add_base_exp",
                        "Basis 10 dan pangkatnya terjumlahkan. Logaritma basis 10 cukup mengambil nilai pangkatnya.",
                    )),
                ];
                if k <= 4 {
                    out.push(pow_exact(10, k).map(|v| {
                        scalar_distractor(
                            v,
                            "log_eval_inner_only",
                            "Kamu baru menghitung nilai di dalam kurung tanpa mengambil logaritma basis 10.",
                        )
                    }));
                }
                if k > 1 {
                    out.push(
                        ExactValue::from_ratio(1, k)
                            .map(|v| {
                                scalar_distractor(
                                    v,
                                    "log_reciprocal_result",
                                    "Hasil logaritma terbalik menjadi pecahan. Nilai logaritma dari 10 berpangkat bilangan bulat langsung menghasilkan pangkatnya.",
                                )
                            })
                            .map_err(GeneratorError::from),
                    );
                }
                out
            }
            EkspLogPattern::PowerOfPower => {
                let (Ok(base), Ok(m), Ok(n)) = (
                    param_i64(blueprint, "base"),
                    param_i64(blueprint, "m"),
                    param_i64(blueprint, "n"),
                ) else {
                    return Vec::new();
                };
                let mut out = vec![
                    pow_exact(base, m + n).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_add_power_of_power",
                            "Kamu menjumlahkan kedua pangkatnya. Saat bilangan berpangkat dipangkatkan lagi, kalikan kedua pangkatnya.",
                        )
                    }),
                    Ok(scalar_distractor(
                        ExactValue::from_int(base * (m * n)),
                        "eksp_mul_base_and_exp",
                        "Basis dikalikan langsung dengan hasil kali pangkat. Seharusnya hasil kali pangkat tetap menjadi pangkat dari basis.",
                    )),
                    eval_str(&format!("{base}^{m} * {n}"))
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "eksp_outer_on_base_only",
                                "Pangkat luar dikalikan ke hasil di dalam kurung. Kalikan pangkat luar dengan pangkat dalam lalu pangkatkan basisnya.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    Ok(scalar_distractor(
                        ExactValue::from_int(m * n),
                        "eksp_forgot_base",
                        "Kamu baru mengalikan kedua pangkatnya saja. Pasang hasil kali itu sebagai pangkat dari basisnya.",
                    )),
                ];
                if let Ok(tower_exp) = u32::try_from(n)
                    && let Some(e) = m.checked_pow(tower_exp)
                    && e <= 14
                {
                    out.push(pow_exact(base, e).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_tower_power",
                            "Pangkatnya dihitung seperti menara pangkat dari atas. Karena ada tanda kurung, kalikan pangkat dalam dan pangkat luar.",
                        )
                    }));
                }
                if m != n {
                    out.push(pow_exact(base, m.abs_diff(n) as i64).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_sub_power_of_power",
                            "Kedua pangkat terkurangi. Untuk pangkat dipangkatkan lagi, kalikan kedua pangkatnya.",
                        )
                    }));
                }
                out
            }
            EkspLogPattern::LogSum => {
                let (Ok(a), Ok(b), Ok(k)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "k"),
                ) else {
                    return Vec::new();
                };
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(a * b),
                        "log_forgot_take_log",
                        "Perkalian kedua numerus sudah tepat, tetapi kamu belum mengambil logaritma basis 10 dari hasil kalinya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(a + b),
                        "log_add_args",
                        "Kedua numerus langsung dijumlahkan. Pada penjumlahan logaritma basis sama, kalikan kedua numerus lalu hitung logaritmanya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k + 1),
                        "log_off_by_one_high",
                        "Nilai pangkat sepuluhnya kelebihan satu. Hitung jumlah angka nol pada hasil kali kedua numerus.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k - 1),
                        "log_off_by_one_low",
                        "Nilai pangkat sepuluhnya kurang satu. Periksa lagi jumlah nol pada hasil perkalian kedua numerus.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(10 * k),
                        "log_mul_by_ten",
                        "Hasil logaritma ikut dikalikan 10. Nilai logaritma basis 10 langsung mengambil pangkat dari 10.",
                    )),
                ]
            }
            EkspLogPattern::LogDiff => {
                let (Ok(a), Ok(b), Ok(k)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "k"),
                ) else {
                    return Vec::new();
                };
                let sign_hint = if k < 0 {
                    "Karena numerus pertama lebih kecil dari numerus kedua, hasil baginya berbentuk pecahan sehingga logaritmanya bernilai negatif."
                } else {
                    "Tanda hasil akhir terbalik menjadi negatif. Karena numerus pertama lebih besar, hasil logaritmanya bernilai positif."
                };
                vec![
                    Ok(scalar_distractor(
                        ExactValue::from_int(-k),
                        "log_neg_sign",
                        sign_hint,
                    )),
                    ExactValue::from_ratio(a, b)
                        .map(|v| {
                            scalar_distractor(
                                v,
                                "log_forgot_take_log",
                                "Pembagian kedua numerus sudah benar, tetapi nilai logaritma basis 10 dari hasilnya belum diambil.",
                            )
                        })
                        .map_err(GeneratorError::from),
                    Ok(scalar_distractor(
                        ExactValue::from_int(a - b),
                        "log_add_args",
                        "Kedua numerus dikurangkan langsung. Pada pengurangan logaritma basis sama, bagi numerus pertama dengan kedua lalu ambil logaritmanya.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k + 1),
                        "log_off_by_one_high",
                        "Nilai pangkat sepuluhnya meleset satu ke atas. Periksa kembali hasil pembagian kedua numerus.",
                    )),
                    Ok(scalar_distractor(
                        ExactValue::from_int(k - 1),
                        "log_off_by_one_low",
                        "Nilai pangkat sepuluhnya meleset satu ke bawah. Cek jumlah nol pada hasil bagi numerus.",
                    )),
                ]
            }
            EkspLogPattern::ExpMulDiv => {
                let (Ok(base), Ok(m), Ok(n), Ok(p)) = (
                    param_i64(blueprint, "base"),
                    param_i64(blueprint, "m"),
                    param_i64(blueprint, "n"),
                    param_i64(blueprint, "p"),
                ) else {
                    return Vec::new();
                };
                let mut out = Vec::with_capacity(7);
                let mul_exp = m * n - p;
                if mul_exp <= 16 {
                    out.push(pow_exact(base, mul_exp).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_mul_exponents",
                            "Pangkat pada perkalian pembilang terkalikan. Jumlahkan dulu pangkat pembilang, lalu kurangkan dengan pangkat penyebut.",
                        )
                    }));
                }
                if m + n + p <= 18 {
                    out.push(pow_exact(base, m + n + p).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_add_in_div",
                            "Pangkat penyebut ikut dijumlahkan. Pada pembagian basis sama, kurangkan pangkat penyebut dari total pangkat pembilang.",
                        )
                    }));
                }
                out.push(pow_exact(base, p - m - n).map(|v| {
                    scalar_distractor(
                        v,
                        "eksp_wrong_exp_sign",
                        "Urutan pengurangan pangkat terbalik antara pembilang dan penyebut.",
                    )
                }));
                out.push(pow_exact(base, m - n - p).map(|v| {
                    scalar_distractor(
                        v,
                        "eksp_sub_in_mul",
                        "Dua pangkat pada pembilang terkurangi. Pangkat pada perkalian seharusnya dijumlahkan dulu.",
                    )
                }));
                if p >= 2 && (m + n) % p == 0 && ((m + n) / p) != (m + n - p) {
                    out.push(pow_exact(base, (m + n) / p).map(|v| {
                        scalar_distractor(
                            v,
                            "eksp_div_exponents",
                            "Total pangkat pembilang dibagi oleh pangkat penyebut. Untuk pembagian basis sama, kurangkan kedua pangkatnya.",
                        )
                    }));
                }
                out.push(pow_exact(base, m - n + p).map(|v| {
                    scalar_distractor(
                        v,
                        "eksp_swap_add_sub",
                        "Tanda tambah dan kurang pada pangkat tertukar. Jumlahkan pangkat pembilang lalu kurangkan pangkat penyebut.",
                    )
                }));
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int(m + n - p),
                    "eksp_forgot_base",
                    "Kamu baru mendapatkan pangkat akhirnya saja. Pasang nilai itu sebagai pangkat dari basisnya.",
                )));
                out
            }
        }
    }
}
