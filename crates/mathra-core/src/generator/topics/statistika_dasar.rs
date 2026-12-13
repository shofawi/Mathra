use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::eval_str;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct StatistikaDasarGenerator;

fn parse_data_list(bp: &ProblemBlueprint) -> Result<Vec<i64>, GeneratorError> {
    let raw = bp
        .parameters
        .get("data")
        .ok_or_else(|| GeneratorError::InvalidBlueprint("Parameter 'data' tidak ditemukan.".to_string()))?;
    let mut vals = Vec::new();
    for part in raw.split(',') {
        let v = part
            .trim()
            .parse::<i64>()
            .map_err(|_| GeneratorError::InvalidBlueprint("Data statistika tidak valid.".to_string()))?;
        vals.push(v);
    }
    if vals.len() < 3 {
        return Err(GeneratorError::InvalidBlueprint(
            "Jumlah data statistika minimal 3.".to_string(),
        ));
    }
    Ok(vals)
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

impl TopicGenerator for StatistikaDasarGenerator {
    fn id(&self) -> &'static str {
        "statistika_dasar"
    }

    fn title(&self) -> &'static str {
        "Statistika Deskriptif (Mean)"
    }

    fn level(&self) -> &'static str {
        "smp"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (count, values) = match difficulty {
            Difficulty::Easy => {
                // 4 small integers whose sum is cleanly divisible by 4 (exact integer mean).
                let target_mean = rng.gen_range_i64(5, 14);
                let d1 = rng.gen_range_i64(-3, 3);
                let d2 = rng.gen_range_i64(-3, 4);
                let mut d3 = rng.gen_range_i64(-3, 3);
                if d1 == 0 && d2 == 0 && d3 == 0 {
                    d3 = 2;
                }
                let d4 = -(d1 + d2 + d3);
                let mut arr = vec![
                    target_mean + d1,
                    target_mean + d2,
                    target_mean + d3,
                    target_mean + d4,
                ];
                rng.shuffle(&mut arr);
                (4usize, arr)
            }
            Difficulty::Medium => {
                // 5 integers with wider spread (mean may be integer or exact decimal/fraction).
                let base = rng.gen_range_i64(6, 18);
                let mut arr = Vec::with_capacity(5);
                for _ in 0..4 {
                    arr.push(base + rng.gen_range_i64(-5, 6));
                }
                // Make sum cleanly divisible by 5 half the time, or exact .2/.4/.6/.8 otherwise.
                let partial_sum: i64 = arr.iter().sum();
                let rem = partial_sum.rem_euclid(5);
                let last = if rng.gen_bool() {
                    base + ((5 - rem) % 5)
                } else {
                    base + rng.gen_range_i64(-4, 5)
                };
                arr.push(last);
                rng.shuffle(&mut arr);
                (5usize, arr)
            }
            Difficulty::Hard => {
                // 6 integers with possible skewness/outliers so mean != midrange != median.
                let base = rng.gen_range_i64(8, 22);
                let mut arr = Vec::with_capacity(6);
                for _ in 0..5 {
                    arr.push(base + rng.gen_range_i64(-7, 7));
                }
                let outlier = base + rng.gen_range_i64(8, 16);
                arr.push(outlier);
                rng.shuffle(&mut arr);
                (6usize, arr)
            }
        };

        let csv = values
            .iter()
            .map(i64::to_string)
            .collect::<Vec<_>>()
            .join(",");
        let sum_expr = values
            .iter()
            .map(|v| {
                if *v < 0 {
                    format!("({v})")
                } else {
                    v.to_string()
                }
            })
            .collect::<Vec<_>>()
            .join(" + ");
        let board_expression = format!("({sum_expr}) / {count}");
        let list_latex = values
            .iter()
            .map(i64::to_string)
            .collect::<Vec<_>>()
            .join(",\\; ");
        let prompt_latex = format!("\\bar{{x}} = \\text{{rata-rata dari }}\\; {list_latex}");

        parameters.insert("data".to_string(), csv);

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            expr_plain: board_expression.clone(),
            board_expression,
            prompt_text: "Tentukan nilai rata-rata (mean) dari kumpulan data berikut.".to_string(),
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
        let Ok(vals) = parse_data_list(blueprint) else {
            return Vec::new();
        };
        let n = vals.len() as i64;
        let total: i64 = vals.iter().sum();
        let mut sorted = vals.clone();
        sorted.sort_unstable();

        let mut out = Vec::new();

        // 1. Wrong divisor n - 1
        if let Ok(div_m1) = ExactValue::from_ratio(total, n - 1) {
            out.push(Ok(scalar_distractor(
                div_m1,
                "stats_wrong_divisor_minus1",
                "Pembaginya kurang satu dari banyaknya data. Pastikan kamu menghitung seluruh datum dengan benar.",
            )));
        }

        // 2. Midrange confusion: (min + max) / 2
        if let (Some(&lo), Some(&hi)) = (sorted.first(), sorted.last())
            && let Ok(midrange) = ExactValue::from_ratio(lo + hi, 2)
        {
            out.push(Ok(scalar_distractor(
                midrange,
                "stats_confused_midrange",
                "Rata-rata tidak cukup dihitung dari nilai terkecil dan terbesar saja. Jumlahkan seluruh data lalu bagi banyaknya data.",
            )));
        }

        // 3. Median confusion instead of mean
        let median_res = if sorted.len() % 2 == 1 {
            Ok(ExactValue::from_int(sorted[sorted.len() / 2]))
        } else {
            let mid = sorted.len() / 2;
            ExactValue::from_ratio(sorted[mid - 1] + sorted[mid], 2)
        };
        if let Ok(med_val) = median_res {
            out.push(Ok(scalar_distractor(
                med_val,
                "stats_confused_median",
                "Nilai ini adalah median (nilai tengah setelah diurutkan), bukan mean (rata-rata).",
            )));
        }

        // 4. Dropped last item from sum but divided by n
        if let Some(&last) = vals.last()
            && let Ok(dropped) = ExactValue::from_ratio(total - last, n)
        {
            out.push(Ok(scalar_distractor(
                dropped,
                "stats_dropped_one_datum",
                "Ada satu data yang terlewat saat menjumlahkan. Periksa lagi seluruh bilangan sebelum dibagi.",
            )));
        }

        // 5. Wrong divisor n + 1
        if let Ok(div_p1) = ExactValue::from_ratio(total, n + 1) {
            out.push(Ok(scalar_distractor(
                div_p1,
                "stats_wrong_divisor_plus1",
                "Pembaginya kelebihan satu dari banyaknya data. Hitung ulang berapa banyak bilangan yang diberikan.",
            )));
        }

        out
    }
}
