use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use mathra_core::generator::seed::splitmix64;
use mathra_core::generator::types::{
    AnswerEvaluation, Difficulty, GeneratedQuestion, GeneratorTopicInfo, QuestionMode,
    QuestionSource,
};
use mathra_core::generator::{
    evaluate_generated_answer as core_evaluate_generated_answer,
    generate_question as core_generate_question,
    list_generator_topics as core_list_generator_topics,
};

/// Upper bound for auto-generated seeds (50-bit safe range, well under JS `Number.MAX_SAFE_INTEGER`).
pub const MAX_JS_SAFE_SEED: u64 = 900_000_000_000_000;

static SEED_COUNTER: AtomicU64 = AtomicU64::new(1);

/// Generates a non-zero random seed strictly inside `1..=MAX_JS_SAFE_SEED` so JSON <-> JS `number`
/// roundtrips remain 100% lossless without external RNG crates.
#[must_use]
pub fn next_safe_seed() -> u64 {
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_nanos() as u64)
        .unwrap_or(0x9E37_79B9_7F4A_7C15);
    let seq = SEED_COUNTER.fetch_add(1, Ordering::Relaxed);
    let mixed = splitmix64(nanos ^ seq.wrapping_mul(0x9E37_79B9_7F4A_7C15));
    (mixed % MAX_JS_SAFE_SEED) + 1
}

#[tauri::command]
pub fn list_generator_topics() -> Result<Vec<GeneratorTopicInfo>, String> {
    Ok(core_list_generator_topics())
}

#[tauri::command]
pub fn generate_question(
    topic_id: String,
    difficulty: Difficulty,
    mode: Option<QuestionMode>,
    seed: Option<u64>,
    option_count: Option<usize>,
) -> Result<GeneratedQuestion, String> {
    let resolved_seed = seed.unwrap_or_else(next_safe_seed);
    let resolved_mode = mode.unwrap_or(QuestionMode::MultipleChoice);
    let resolved_options = option_count.unwrap_or(4);
    core_generate_question(
        &topic_id,
        difficulty,
        resolved_mode,
        resolved_seed,
        resolved_options,
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn evaluate_generated_answer(
    source: QuestionSource,
    user_input_raw: String,
) -> Result<AnswerEvaluation, String> {
    core_evaluate_generated_answer(&source, &user_input_raw).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use std::collections::{BTreeMap, HashSet};

    use mathra_core::generator::types::{AnswerStatus, DistractorSource, ProblemBlueprint};

    use super::*;

    #[test]
    fn safe_seed_generator_stays_within_50_bit_js_bounds_and_varies() {
        let mut seen = HashSet::new();
        for _ in 0..500 {
            let s = next_safe_seed();
            assert!(
                (1..=MAX_JS_SAFE_SEED).contains(&s),
                "seed out of safe 50-bit JS range: {s}"
            );
            assert!(seen.insert(s), "unexpected duplicate safe seed: {s}");
        }
    }

    #[test]
    fn ipc_list_generator_topics_returns_all_20_topics_and_serializes() {
        let topics = list_generator_topics().expect("list_generator_topics");
        assert_eq!(topics.len(), 20);

        let ids: HashSet<&str> = topics.iter().map(|t| t.topic_id.as_str()).collect();
        for expected in [
            "kabataku",
            "pecahan",
            "linear",
            "kuadrat",
            "spldv",
            "eksponen_log",
            "turunan_dasar",
            "biner_bitwise",
            "integral_dasar",
            "matriks_det",
            "kombinatorika",
            "statistika_dasar",
            "pertidaksamaan",
            "limit_dasar",
            "barisan_deret",
            "trigonometri_dasar",
            "matriks_invers_eigen",
            "fungsi_komposisi_invers",
            "aljabar_hots",
            "hitung_cepat_tiu",
        ] {
            assert!(ids.contains(expected), "missing topic id: {expected}");
        }

        let json = serde_json::to_string(&topics).expect("serialize topics");
        let parsed: Vec<GeneratorTopicInfo> =
            serde_json::from_str(&json).expect("deserialize topics");
        assert_eq!(parsed, topics);
    }

    #[test]
    fn ipc_generate_question_serializes_cleanly_for_all_20_topics() {
        let topics = list_generator_topics().expect("topics");
        for topic in topics {
            // Auto seed (None) must stay within JS 50-bit safe range.
            let q_auto = generate_question(
                topic.topic_id.clone(),
                Difficulty::Medium,
                None,
                None,
                None,
            )
            .unwrap_or_else(|e| panic!("auto generate failed for {}: {e}", topic.topic_id));
            assert!(
                (1..=MAX_JS_SAFE_SEED).contains(&q_auto.seed),
                "auto seed out of safe range for {}: {}",
                topic.topic_id,
                q_auto.seed
            );

            // Explicit deterministic seed roundtrip through serde_json (validates CanonicalAnswer tagging).
            let q_fixed = generate_question(
                topic.topic_id.clone(),
                Difficulty::Easy,
                Some(QuestionMode::MultipleChoice),
                Some(42),
                Some(4),
            )
            .unwrap_or_else(|e| panic!("fixed generate failed for {}: {e}", topic.topic_id));
            let json = serde_json::to_string(&q_fixed).unwrap_or_else(|e| {
                panic!("serde_json serialize failed for {}: {e}", topic.topic_id)
            });
            let roundtrip: GeneratedQuestion = serde_json::from_str(&json).unwrap_or_else(|e| {
                panic!("serde_json deserialize failed for {}: {e}", topic.topic_id)
            });
            assert_eq!(roundtrip, q_fixed);
        }
    }

    #[test]
    fn ipc_evaluate_generated_answer_handles_all_4_statuses_and_json_contract() {
        // Use a deterministic procedural kabataku question.
        let q = generate_question(
            "kabataku".to_string(),
            Difficulty::Easy,
            Some(QuestionMode::ExactInput),
            Some(77),
            Some(4),
        )
        .expect("generate kabataku");

        let source = QuestionSource::Procedural {
            topic_id: q.topic_id.clone(),
            difficulty: q.difficulty,
            seed: q.seed,
        };

        // 1. Correct
        let correct_input = q.correct_latex.clone();
        let ev_ok = evaluate_generated_answer(source.clone(), correct_input).expect("eval ok");
        assert_eq!(ev_ok.status, AnswerStatus::Correct);

        // 2. Misconception
        let first_buggy = q
            .distractor_diagnostics
            .iter()
            .find(|d| d.source == DistractorSource::BuggySolver)
            .expect("at least one buggy distractor");
        let ev_mis =
            evaluate_generated_answer(source.clone(), first_buggy.display_latex.clone())
                .expect("eval mis");
        assert_eq!(ev_mis.status, AnswerStatus::Misconception);
        assert_eq!(
            ev_mis.misconception_id.as_deref(),
            Some(first_buggy.misconception_id.as_str())
        );

        // 3. Incorrect (value far outside both correct and distractors)
        let ev_wrong =
            evaluate_generated_answer(source.clone(), "9999999".to_string()).expect("eval wrong");
        assert_eq!(ev_wrong.status, AnswerStatus::Incorrect);

        // 4. InvalidInput (must never panic and must preserve status for non-shield-penalizing UI)
        let ev_invalid =
            evaluate_generated_answer(source, "???+++".to_string()).expect("eval invalid");
        assert_eq!(ev_invalid.status, AnswerStatus::InvalidInput);
        let invalid_json = serde_json::to_string(&ev_invalid).expect("serialize eval");
        assert!(invalid_json.contains("\"status\":\"invalid_input\""));

        // 5. Blueprint tagged enum variant roundtrip through JSON
        let mut params = BTreeMap::new();
        params.insert("pattern".to_string(), "add_mul".to_string());
        params.insert("a".to_string(), "2".to_string());
        params.insert("b".to_string(), "3".to_string());
        params.insert("c".to_string(), "4".to_string());
        let bp_source = QuestionSource::Blueprint(ProblemBlueprint {
            topic_id: "kabataku".to_string(),
            difficulty: Difficulty::Easy,
            seed: 101,
            expr_plain: "2 + 3 * 4".to_string(),
            board_expression: "2 + 3 * 4".to_string(),
            prompt_text: "Hitung nilai dari ekspresi berikut.".to_string(),
            prompt_latex: "2 + 3 \\times 4".to_string(),
            parameters: params,
        });
        let bp_json = serde_json::to_string(&bp_source).expect("serialize blueprint source");
        assert!(bp_json.contains("\"mode\":\"blueprint\""));
        let bp_parsed: QuestionSource =
            serde_json::from_str(&bp_json).expect("deserialize blueprint source");
        let ev_bp = evaluate_generated_answer(bp_parsed, "14".to_string()).expect("eval bp");
        assert_eq!(ev_bp.status, AnswerStatus::Correct);
    }
}
