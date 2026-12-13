use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::number_theory::{exact_factorial, exact_ncr, exact_npr};

pub struct KombinatorikaGenerator;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum KombPattern {
    CombinationBasic,
    FactorialRatio,
    PermutationBasic,
    CombinedSum,
}

impl KombPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::CombinationBasic => "ncr_basic",
            Self::FactorialRatio => "fact_ratio",
            Self::PermutationBasic => "npr_basic",
            Self::CombinedSum => "ncr_sum",
        }
    }

    fn parse(raw: &str) -> Option<Self> {
        match raw {
            "ncr_basic" => Some(Self::CombinationBasic),
            "fact_ratio" => Some(Self::FactorialRatio),
            "npr_basic" => Some(Self::PermutationBasic),
            "ncr_sum" => Some(Self::CombinedSum),
            _ => None,
        }
    }
}

fn param_u64(bp: &ProblemBlueprint, key: &str) -> Result<u64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan.")))?
        .parse::<u64>()
        .map_err(|_| GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan cacah.")))
}

fn scalar_distractor(val: ExactValue, misconception_id: &str, hint: &str) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

impl TopicGenerator for KombinatorikaGenerator {
    fn id(&self) -> &'static str {
        "kombinatorika"
    }

    fn title(&self) -> &'static str {
        "Kombinatorika & Faktorial"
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
            Difficulty::Easy => {
                if rng.gen_bool() {
                    let n = rng.gen_range_i64(5, 8) as u64;
                    let r = rng.gen_range_i64(2, 3) as u64;
                    parameters.insert("n".to_string(), n.to_string());
                    parameters.insert("r".to_string(), r.to_string());
                    (
                        KombPattern::CombinationBasic,
                        format!("ncr({n}, {r})"),
                        "Hitung nilai kombinasi berikut.".to_string(),
                        format!("C({n},\\, {r}) = \\binom{{{n}}}{{{r}}}"),
                    )
                } else {
                    let n = rng.gen_range_i64(5, 9) as u64;
                    let gap = rng.gen_range_i64(2, 3) as u64;
                    let k = n - gap;
                    parameters.insert("n".to_string(), n.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    (
                        KombPattern::FactorialRatio,
                        format!("{n}! / {k}!"),
                        "Sederhanakan dan hitung nilai pembagian faktorial berikut.".to_string(),
                        format!("\\frac{{{n}!}}{{{k}!}}"),
                    )
                }
            }
            Difficulty::Medium => {
                if rng.gen_bool() {
                    let n = rng.gen_range_i64(5, 8) as u64;
                    let r = rng.gen_range_i64(2, 3) as u64;
                    parameters.insert("n".to_string(), n.to_string());
                    parameters.insert("r".to_string(), r.to_string());
                    (
                        KombPattern::PermutationBasic,
                        format!("npr({n}, {r})"),
                        "Hitung nilai permutasi berikut.".to_string(),
                        format!("P({n},\\, {r})"),
                    )
                } else {
                    let n = rng.gen_range_i64(7, 10) as u64;
                    let r = rng.gen_range_i64(3, 4) as u64;
                    parameters.insert("n".to_string(), n.to_string());
                    parameters.insert("r".to_string(), r.to_string());
                    (
                        KombPattern::CombinationBasic,
                        format!("ncr({n}, {r})"),
                        "Hitung nilai kombinasi berikut.".to_string(),
                        format!("C({n},\\, {r}) = \\binom{{{n}}}{{{r}}}"),
                    )
                }
            }
            Difficulty::Hard => {
                let n1 = rng.gen_range_i64(6, 9) as u64;
                let r1 = rng.gen_range_i64(2, 3) as u64;
                let n2 = rng.gen_range_i64(5, 8) as u64;
                let r2 = 2u64;
                parameters.insert("n1".to_string(), n1.to_string());
                parameters.insert("r1".to_string(), r1.to_string());
                parameters.insert("n2".to_string(), n2.to_string());
                parameters.insert("r2".to_string(), r2.to_string());
                (
                    KombPattern::CombinedSum,
                    format!("ncr({n1}, {r1}) + ncr({n2}, {r2})"),
                    "Hitung hasil penjumlahan kombinasi berikut.".to_string(),
                    format!("\\binom{{{n1}}}{{{r1}}} + \\binom{{{n2}}}{{{r2}}}"),
                )
            }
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
        let val = eval_str(&blueprint.board_expression)?;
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
        let Some(pattern) = KombPattern::parse(pat_str) else {
            return Vec::new();
        };

        match pattern {
            KombPattern::CombinationBasic => {
                let (Ok(n), Ok(r)) = (param_u64(blueprint, "n"), param_u64(blueprint, "r")) else {
                    return Vec::new();
                };
                let mut out = Vec::new();
                if let Ok(npr_val) = exact_npr(n, r) {
                    out.push(Ok(scalar_distractor(
                        npr_val.clone(),
                        "comb_confused_ncr_with_npr",
                        "Ini menghitung permutasi P(n, r), bukan kombinasi. Pada kombinasi urutan tidak dibedakan sehingga perlu dibagi r!.",
                    )));
                    if let Ok(div_r) = npr_val.checked_div(&ExactValue::from_int(r as i64)) {
                        out.push(Ok(scalar_distractor(
                            div_r,
                            "comb_divided_by_r_not_rfact",
                            "Pembaginya baru r saja, padahal rumus kombinasi membagi dengan r! (faktorial r).",
                        )));
                    }
                }
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int((n * r) as i64),
                    "comb_linear_multiply",
                    "Kombinasi tidak dihitung dengan mengalikan n dan r secara langsung.",
                )));
                if n > r && let Ok(off) = exact_ncr(n - 1, r) {
                    out.push(Ok(scalar_distractor(
                        off,
                        "comb_off_by_one_n",
                        "Cek kembali jumlah faktor di pembilang. Faktor perkalian dimulai dari n turun sebanyak r suku.",
                    )));
                }
                out
            }
            KombPattern::FactorialRatio => {
                let (Ok(n), Ok(k)) = (param_u64(blueprint, "n"), param_u64(blueprint, "k")) else {
                    return Vec::new();
                };
                let mut out = Vec::new();
                if let Ok(sub_fact) = exact_factorial(n.saturating_sub(k)) {
                    out.push(Ok(scalar_distractor(
                        sub_fact,
                        "comb_factorial_subtract_cancel",
                        "Pembagian n!/k! tidak sama dengan (n - k)!. Uraikan n! sampai k! lalu coret k!.",
                    )));
                }
                if let Ok(wrong_incl_k) = exact_npr(n, n.saturating_sub(k) + 1) {
                    out.push(Ok(scalar_distractor(
                        wrong_incl_k,
                        "comb_included_canceled_k",
                        "Faktor k ikut terkalikan padahal k! di pembilang dan penyebut sudah saling habis dibagi.",
                    )));
                }
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int((n * (n - 1)) as i64),
                    "comb_stopped_early",
                    "Periksa berapa faktor yang tersisa setelah k! dicoret dari n!.",
                )));
                if let Ok(ratio_plain) = ExactValue::from_ratio(n as i64, k as i64) {
                    out.push(Ok(scalar_distractor(
                        ratio_plain,
                        "comb_ignored_factorial",
                        "Tanda faktorial (!) tidak boleh langsung dicoret begitu saja menjadi n/k.",
                    )));
                }
                out
            }
            KombPattern::PermutationBasic => {
                let (Ok(n), Ok(r)) = (param_u64(blueprint, "n"), param_u64(blueprint, "r")) else {
                    return Vec::new();
                };
                let mut out = Vec::new();
                if let Ok(ncr_val) = exact_ncr(n, r) {
                    out.push(Ok(scalar_distractor(
                        ncr_val,
                        "comb_confused_npr_with_ncr",
                        "Hasilnya terbagi dengan r! seperti kombinasi. Pada permutasi P(n, r), urutan diperhatikan sehingga tidak dibagi r!.",
                    )));
                }
                if r >= 2 && let Ok(short_prod) = exact_npr(n, r - 1) {
                    out.push(Ok(scalar_distractor(
                        short_prod,
                        "comb_off_by_one_factor",
                        "Jumlah faktor perkaliannya kurang satu. P(n, r) mengalikan r faktor berurutan dari n turun.",
                    )));
                }
                out.push(Ok(scalar_distractor(
                    ExactValue::from_int((n * r) as i64),
                    "comb_linear_multiply",
                    "Permutasi dihitung dengan perkalian berurutan n(n-1)... sebanyak r faktor, bukan n dikali r.",
                )));
                if let Ok(pow_val) =
                    ExactValue::from_int(n as i64).checked_pow(&ExactValue::from_int(r as i64))
                {
                    out.push(Ok(scalar_distractor(
                        pow_val,
                        "comb_with_repetition",
                        "Hasil n pangkat r berlaku bila unsur boleh berulang. Untuk P(n, r) tiap unsur dipakai paling banyak sekali.",
                    )));
                }
                out
            }
            KombPattern::CombinedSum => {
                let (Ok(n1), Ok(r1), Ok(n2), Ok(r2)) = (
                    param_u64(blueprint, "n1"),
                    param_u64(blueprint, "r1"),
                    param_u64(blueprint, "n2"),
                    param_u64(blueprint, "r2"),
                ) else {
                    return Vec::new();
                };
                let mut out = Vec::new();
                if let (Ok(p1), Ok(p2)) = (exact_npr(n1, r1), exact_npr(n2, r2))
                    && let Ok(sum_p) = p1.checked_add(&p2)
                {
                    out.push(Ok(scalar_distractor(
                        sum_p,
                        "comb_used_npr_in_sum",
                        "Kedua suku dihitung memakai permutasi. Ingat untuk membagi masing-masing dengan r!.",
                    )));
                }
                if let (Ok(c1), Ok(c2)) = (exact_ncr(n1, r1), exact_ncr(n2, r2)) {
                    if let Ok(diff_c) = c1.checked_sub(&c2) {
                        out.push(Ok(scalar_distractor(
                            diff_c,
                            "comb_subtracted_instead_add",
                            "Kedua kombinasi dikurangkan, padahal tanda operasinya adalah penjumlahan.",
                        )));
                    }
                    if let Ok(mul_c) = c1.checked_mul(&c2) {
                        out.push(Ok(scalar_distractor(
                            mul_c,
                            "comb_multiplied_instead_add",
                            "Kedua kombinasi dikalikan. Perhatikan operasi di tengah adalah tambah (+), bukan kali.",
                        )));
                    }
                }
                if let Ok(merged) = exact_ncr(n1 + n2, r1 + r2) {
                    out.push(Ok(scalar_distractor(
                        merged,
                        "comb_added_indices_directly",
                        "Indeks atas dan bawah kombinasi tidak boleh dijumlahkan langsung. Hitung masing-masing kombinasi dulu lalu jumlahkan.",
                    )));
                }
                out
            }
        }
    }
}
