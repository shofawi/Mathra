//! Misconception-Based Deterministic Question Generator (`mathra-core`).
//!
//! 5-stage pipeline with 6-layer safeguards:
//! 1. Parameter Sampler (Constructive Backward)
//! 2. Problem Builder (`ProblemBlueprint` with valid `board_expression`)
//! 3. Dual-Track Execution (True Solver + prioritized Buggy Solvers)
//! 4. Validation, Complexity Guard & Exact `HashSet<CanonicalAnswer>` Anti-Collision
//! 5. Deterministic Shuffler & Output Contract (`GeneratedQuestion`)

pub mod seed;
pub mod topics;
pub mod types;
pub mod validator;

use std::collections::HashSet;

use crate::expr::parse_expr;
use crate::generator::seed::{MAX_RETRIES, SeededRng, derive_attempt_seed};
use crate::generator::topics::aljabar_hots::AljabarHotsGenerator;
use crate::generator::topics::barisan_deret::BarisanDeretGenerator;
use crate::generator::topics::biner_bitwise::BinerBitwiseGenerator;
use crate::generator::topics::eksponen_log::EksponenLogGenerator;
use crate::generator::topics::fungsi_komposisi_invers::FungsiKomposisiInversGenerator;
use crate::generator::topics::hitung_cepat_tiu::HitungCepatTiuGenerator;
use crate::generator::topics::integral_dasar::IntegralDasarGenerator;
use crate::generator::topics::kabataku::KabatakuGenerator;
use crate::generator::topics::kombinatorika::KombinatorikaGenerator;
use crate::generator::topics::kuadrat::KuadratGenerator;
use crate::generator::topics::limit_dasar::LimitDasarGenerator;
use crate::generator::topics::linear::LinearGenerator;
use crate::generator::topics::matriks_det::MatriksDetGenerator;
use crate::generator::topics::matriks_invers_eigen::MatriksInversEigenGenerator;
use crate::generator::topics::pecahan::PecahanGenerator;
use crate::generator::topics::pertidaksamaan::PertidaksamaanGenerator;
use crate::generator::topics::spldv::SpldvGenerator;
use crate::generator::topics::statistika_dasar::StatistikaDasarGenerator;
use crate::generator::topics::trigonometri_dasar::TrigonometriDasarGenerator;
use crate::generator::topics::turunan_dasar::TurunanDasarGenerator;
use crate::generator::types::{
    AnswerEvaluation, CanonicalAnswer, Difficulty, Distractor, GeneratedQuestion, GeneratorError,
    GeneratorTopicInfo, OptionItem, ProblemBlueprint, QuestionMode, QuestionSource,
};
use crate::generator::validator::{
    ast_depth, build_smart_perturbation, evaluate_answer_against_question,
    is_canonical_human_readable, max_ast_depth_for_difficulty,
};

/// Contract implemented by every topic generator module under `generator/topics/`.
pub trait TopicGenerator: Send + Sync {
    fn id(&self) -> &'static str;
    fn title(&self) -> &'static str;
    fn level(&self) -> &'static str;

    /// Stage 1 & 2: Constructive backward parameter sampling + `ProblemBlueprint` assembly.
    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint;

    /// Stage 3A: Exact ground-truth solver returning `(CanonicalAnswer, display_latex)`.
    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError>;

    /// Stage 3B: Prioritized pedagogical Buggy Solvers (must never panic or `.unwrap()`).
    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>>;
}

fn resolve_topic(topic_id: &str) -> Option<Box<dyn TopicGenerator>> {
    match topic_id {
        "kabataku" => Some(Box::new(KabatakuGenerator)),
        "pecahan" => Some(Box::new(PecahanGenerator)),
        "linear" => Some(Box::new(LinearGenerator)),
        "kuadrat" => Some(Box::new(KuadratGenerator)),
        "spldv" => Some(Box::new(SpldvGenerator)),
        "eksponen_log" => Some(Box::new(EksponenLogGenerator)),
        "turunan_dasar" => Some(Box::new(TurunanDasarGenerator)),
        "biner_bitwise" => Some(Box::new(BinerBitwiseGenerator)),
        "integral_dasar" => Some(Box::new(IntegralDasarGenerator)),
        "matriks_det" => Some(Box::new(MatriksDetGenerator)),
        "kombinatorika" => Some(Box::new(KombinatorikaGenerator)),
        "statistika_dasar" => Some(Box::new(StatistikaDasarGenerator)),
        "pertidaksamaan" => Some(Box::new(PertidaksamaanGenerator)),
        "limit_dasar" => Some(Box::new(LimitDasarGenerator)),
        "barisan_deret" => Some(Box::new(BarisanDeretGenerator)),
        "trigonometri_dasar" => Some(Box::new(TrigonometriDasarGenerator)),
        "matriks_invers_eigen" => Some(Box::new(MatriksInversEigenGenerator)),
        "fungsi_komposisi_invers" => Some(Box::new(FungsiKomposisiInversGenerator)),
        "aljabar_hots" => Some(Box::new(AljabarHotsGenerator)),
        "hitung_cepat_tiu" => Some(Box::new(HitungCepatTiuGenerator)),
        _ => None,
    }
}

/// Lists all currently registered generator topics.
#[must_use]
pub fn list_generator_topics() -> Vec<GeneratorTopicInfo> {
    let all: Vec<Box<dyn TopicGenerator>> = vec![
        Box::new(KabatakuGenerator),
        Box::new(PecahanGenerator),
        Box::new(LinearGenerator),
        Box::new(KuadratGenerator),
        Box::new(SpldvGenerator),
        Box::new(EksponenLogGenerator),
        Box::new(TurunanDasarGenerator),
        Box::new(BinerBitwiseGenerator),
        Box::new(IntegralDasarGenerator),
        Box::new(MatriksDetGenerator),
        Box::new(KombinatorikaGenerator),
        Box::new(StatistikaDasarGenerator),
        Box::new(PertidaksamaanGenerator),
        Box::new(LimitDasarGenerator),
        Box::new(BarisanDeretGenerator),
        Box::new(TrigonometriDasarGenerator),
        Box::new(MatriksInversEigenGenerator),
        Box::new(FungsiKomposisiInversGenerator),
        Box::new(AljabarHotsGenerator),
        Box::new(HitungCepatTiuGenerator),
    ];
    all.into_iter()
        .map(|g| GeneratorTopicInfo {
            topic_id: g.id().to_string(),
            title: g.title().to_string(),
            level: g.level().to_string(),
        })
        .collect()
}

struct AttemptCandidate {
    resolved_seed: u64,
    blueprint: ProblemBlueprint,
    correct_canonical: CanonicalAnswer,
    correct_latex: String,
    distractors: Vec<Distractor>,
    seen: HashSet<CanonicalAnswer>,
}

fn execute_blueprint_attempt(
    topic_gen: &dyn TopicGenerator,
    blueprint: ProblemBlueprint,
    resolved_seed: u64,
    target_distractors: usize,
) -> Result<AttemptCandidate, GeneratorError> {
    // Verify AST complexity if expression parses as a standard expression.
    if let Ok(ast) = parse_expr(&blueprint.expr_plain)
        && ast_depth(&ast) > max_ast_depth_for_difficulty(blueprint.difficulty)
    {
        return Err(GeneratorError::InvalidBlueprint(
            "Kedalaman AST melebihi batas keterbacaan.".to_string(),
        ));
    }

    // Track A: True Solver
    let (correct_canonical, correct_latex) = topic_gen.solve_true(&blueprint)?;
    if !is_canonical_human_readable(&correct_canonical, blueprint.difficulty) {
        return Err(GeneratorError::InvalidBlueprint(
            "Kunci jawaban melebihi batas kompleksitas digit.".to_string(),
        ));
    }

    // Layer 2: Exact Canonical Collision Guard
    let mut seen = HashSet::new();
    seen.insert(correct_canonical.clone());

    // Track B: Buggy Solvers (Layer 1 isolated via Result)
    let mut distractors = Vec::new();
    for buggy_res in topic_gen.run_buggy_solvers(&blueprint) {
        let Ok(cand) = buggy_res else {
            continue;
        };
        if !is_canonical_human_readable(&cand.canonical, blueprint.difficulty) {
            continue;
        }
        if seen.insert(cand.canonical.clone()) {
            distractors.push(cand);
            if distractors.len() >= target_distractors {
                break;
            }
        }
    }

    Ok(AttemptCandidate {
        resolved_seed,
        blueprint,
        correct_canonical,
        correct_latex,
        distractors,
        seen,
    })
}

fn finalize_question(
    mut cand: AttemptCandidate,
    base_seed: u64,
    mode: QuestionMode,
    option_count: usize,
) -> Result<GeneratedQuestion, GeneratorError> {
    let target_distractors = option_count.saturating_sub(1);
    let mut rng = SeededRng::new(cand.resolved_seed ^ 0xA5A5_5A5A_1234_5678);

    // Layer 5: Smart Perturbation fallback if pure Buggy Solvers fell short.
    while cand.distractors.len() < target_distractors {
        let Some(fb) = build_smart_perturbation(&cand.correct_canonical, &cand.seen, &mut rng)
        else {
            return Err(GeneratorError::ExhaustedRetries {
                topic: cand.blueprint.topic_id,
                seed: base_seed,
            });
        };
        cand.seen.insert(fb.canonical.clone());
        cand.distractors.push(fb);
    }

    // Stage 5: Deterministic shuffle of options A..F
    let mut raw_slots: Vec<(bool, String, Option<Distractor>)> = Vec::with_capacity(option_count);
    raw_slots.push((true, cand.correct_latex.clone(), None));
    for d in &cand.distractors[..target_distractors] {
        raw_slots.push((false, d.display_latex.clone(), Some(d.clone())));
    }
    rng.shuffle(&mut raw_slots);

    let labels = ["A", "B", "C", "D", "E", "F"];
    let mut correct_index = 0usize;
    let mut options = Vec::with_capacity(option_count);
    for (idx, (is_correct, latex, dist_opt)) in raw_slots.into_iter().enumerate() {
        if is_correct {
            correct_index = idx;
        }
        let label = labels.get(idx).copied().unwrap_or("?").to_string();
        options.push(OptionItem {
            label,
            display_latex: latex,
            misconception_id: dist_opt.as_ref().map(|d| d.misconception_id.clone()),
            diagnostic_hint: dist_opt.as_ref().map(|d| d.diagnostic_hint.clone()),
            source: dist_opt.map(|d| d.source),
        });
    }

    let question_id = format!(
        "{}:{:?}:{}",
        cand.blueprint.topic_id, cand.blueprint.difficulty, base_seed
    )
    .to_lowercase();

    Ok(GeneratedQuestion {
        question_id,
        topic_id: cand.blueprint.topic_id,
        difficulty: cand.blueprint.difficulty,
        mode,
        seed: base_seed,
        resolved_seed: cand.resolved_seed,
        prompt_text: cand.blueprint.prompt_text,
        prompt_latex: cand.blueprint.prompt_latex,
        board_expression: cand.blueprint.board_expression,
        options,
        correct_index,
        correct_latex: cand.correct_latex,
        correct_canonical: cand.correct_canonical,
        distractor_diagnostics: cand.distractors,
    })
}

/// Runs the full 5-stage procedural generator pipeline for a given `(topic_id, difficulty, seed)`.
pub fn generate_question(
    topic_id: &str,
    difficulty: Difficulty,
    mode: QuestionMode,
    base_seed: u64,
    option_count: usize,
) -> Result<GeneratedQuestion, GeneratorError> {
    if !(2..=6).contains(&option_count) {
        return Err(GeneratorError::InvalidOptionCount(option_count));
    }
    let topic_gen = resolve_topic(topic_id)
        .ok_or_else(|| GeneratorError::UnknownTopic(topic_id.to_string()))?;

    let target_distractors = option_count - 1;
    let mut best_effort: Option<AttemptCandidate> = None;

    for attempt in 0..MAX_RETRIES {
        let current_seed = derive_attempt_seed(base_seed, attempt);
        let mut rng = SeededRng::new(current_seed);
        let blueprint = topic_gen.sample_blueprint(difficulty, &mut rng, current_seed);
        let Ok(cand) =
            execute_blueprint_attempt(&*topic_gen, blueprint, current_seed, target_distractors)
        else {
            continue;
        };

        if cand.distractors.len() >= target_distractors {
            return finalize_question(cand, base_seed, mode, option_count);
        }

        let is_better = best_effort
            .as_ref()
            .is_none_or(|prev| cand.distractors.len() > prev.distractors.len());
        if is_better {
            best_effort = Some(cand);
        }
    }

    if let Some(best) = best_effort {
        return finalize_question(best, base_seed, mode, option_count);
    }

    Err(GeneratorError::ExhaustedRetries {
        topic: topic_id.to_string(),
        seed: base_seed,
    })
}

/// Executes Stages 3–5 from an explicit `ProblemBlueprint` (used by future Neuro-Symbolic LLM mode).
pub fn generate_from_blueprint(
    blueprint: ProblemBlueprint,
    mode: QuestionMode,
    option_count: usize,
) -> Result<GeneratedQuestion, GeneratorError> {
    if !(2..=6).contains(&option_count) {
        return Err(GeneratorError::InvalidOptionCount(option_count));
    }
    let topic_gen = resolve_topic(&blueprint.topic_id)
        .ok_or_else(|| GeneratorError::UnknownTopic(blueprint.topic_id.clone()))?;
    let base_seed = blueprint.seed;
    let cand = execute_blueprint_attempt(&*topic_gen, blueprint, base_seed, option_count - 1)?;
    finalize_question(cand, base_seed, mode, option_count)
}

/// Evaluates raw user input for either a procedural question or an explicit blueprint via `QuestionSource`.
pub fn evaluate_generated_answer(
    source: &QuestionSource,
    user_input_raw: &str,
) -> Result<AnswerEvaluation, GeneratorError> {
    let question = match source {
        QuestionSource::Procedural {
            topic_id,
            difficulty,
            seed,
        } => generate_question(topic_id, *difficulty, QuestionMode::ExactInput, *seed, 4)?,
        QuestionSource::Blueprint(bp) => {
            generate_from_blueprint(bp.clone(), QuestionMode::ExactInput, 4)?
        }
    };
    Ok(evaluate_answer_against_question(&question, user_input_raw))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::exact::ExactValue;
    use crate::expr::{eval_str, parse_expr};
    use crate::generator::types::{AnswerStatus, DistractorSource};
    use crate::generator::validator::build_symbolic_fingerprint;

    #[test]
    fn kabataku_determinism_is_bit_identical() {
        let q1 = generate_question("kabataku", Difficulty::Medium, QuestionMode::MultipleChoice, 42, 4)
            .expect("generate q1");
        let q2 = generate_question("kabataku", Difficulty::Medium, QuestionMode::MultipleChoice, 42, 4)
            .expect("generate q2");
        assert_eq!(q1, q2);
        assert_eq!(q1.options.len(), 4);
        assert!(q1.correct_index < 4);
    }

    #[test]
    fn kabataku_stress_1000_seeds_zero_panics_zero_collisions_and_valid_board_expr() {
        for difficulty in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for seed in 1u64..=1_000 {
                let q = generate_question("kabataku", difficulty, QuestionMode::MultipleChoice, seed, 4)
                    .unwrap_or_else(|e| panic!("seed {seed} ({difficulty:?}) failed: {e}"));

                assert_eq!(q.options.len(), 4, "seed {seed} must produce 4 options");
                assert!(q.correct_index < 4);

                // Every displayed option must be distinct and match canonical exact uniqueness.
                let mut seen_canon = HashSet::new();
                seen_canon.insert(q.correct_canonical.clone());
                for d in &q.distractor_diagnostics {
                    assert!(
                        seen_canon.insert(d.canonical.clone()),
                        "duplicate canonical distractor on seed {seed}: {:?}",
                        d.canonical
                    );
                }
                assert!(seen_canon.len() >= 4, "seed {seed} had fewer than 4 unique canonical values");

                // board_expression must parse and evaluate via mathra-core to the exact same answer.
                assert!(
                    parse_expr(&q.board_expression).is_ok(),
                    "board_expression failed to parse on seed {seed}: {}",
                    q.board_expression
                );
                let board_val = eval_str(&q.board_expression)
                    .unwrap_or_else(|e| panic!("board_expression eval failed on seed {seed}: {e}"));
                assert_eq!(
                    CanonicalAnswer::Scalar(board_val),
                    q.correct_canonical,
                    "board_expression mismatch on seed {seed}"
                );
            }
        }
    }

    #[test]
    fn evaluate_generated_answer_supports_procedural_and_blueprint_tagged_enum() {
        let q = generate_question("kabataku", Difficulty::Easy, QuestionMode::ExactInput, 77, 4)
            .expect("generate question");

        let source_proc = QuestionSource::Procedural {
            topic_id: "kabataku".to_string(),
            difficulty: Difficulty::Easy,
            seed: 77,
        };

        // Verify serde tagged enum serialization matches `{ "mode": "procedural", ... }`
        let json_proc = serde_json::to_string(&source_proc).expect("serialize procedural source");
        assert!(json_proc.contains("\"mode\":\"procedural\""));
        let roundtrip: QuestionSource =
            serde_json::from_str(&json_proc).expect("deserialize procedural source");
        assert_eq!(roundtrip, source_proc);

        // Equivalent exact form (e.g. `N + 0` or `2*N / 2`) must be graded Correct.
        let ExactValue::Rational(ref r) = (match &q.correct_canonical {
            CanonicalAnswer::Scalar(v) => v.clone(),
            _ => panic!("expected scalar"),
        }) else {
            panic!("expected rational");
        };
        let equiv_input = format!("({} * 2) / 2", r.numerator());
        let eval_ok = evaluate_generated_answer(&source_proc, &equiv_input).expect("eval ok");
        assert_eq!(eval_ok.status, AnswerStatus::Correct);

        // Input matching a BuggySolver distractor must return Misconception with diagnostic_hint.
        let first_buggy = q
            .distractor_diagnostics
            .iter()
            .find(|d| d.source == DistractorSource::BuggySolver)
            .expect("at least one buggy distractor");
        let buggy_str = match &first_buggy.canonical {
            CanonicalAnswer::Scalar(v) => v.to_decimal().to_string(),
            _ => panic!("expected scalar"),
        };
        let eval_mis = evaluate_generated_answer(&source_proc, &buggy_str).expect("eval mis");
        assert_eq!(eval_mis.status, AnswerStatus::Misconception);
        assert_eq!(
            eval_mis.misconception_id.as_deref(),
            Some(first_buggy.misconception_id.as_str())
        );
        assert!(eval_mis.diagnostic_hint.is_some());

        // Invalid input returns InvalidInput without panicking.
        let eval_bad = evaluate_generated_answer(&source_proc, "???+++").expect("eval bad");
        assert_eq!(eval_bad.status, AnswerStatus::InvalidInput);

        // Blueprint mode via tagged enum `{ "mode": "blueprint", ... }`
        let mut params = std::collections::BTreeMap::new();
        params.insert("pattern".to_string(), "add_mul".to_string());
        params.insert("a".to_string(), "2".to_string());
        params.insert("b".to_string(), "3".to_string());
        params.insert("c".to_string(), "4".to_string());
        let bp = ProblemBlueprint {
            topic_id: "kabataku".to_string(),
            difficulty: Difficulty::Easy,
            seed: 999,
            expr_plain: "2 + 3 * 4".to_string(),
            board_expression: "2 + 3 * 4".to_string(),
            prompt_text: "Hitung nilai dari ekspresi berikut.".to_string(),
            prompt_latex: "2 + 3 \\times 4".to_string(),
            parameters: params,
        };
        let source_bp = QuestionSource::Blueprint(bp);
        let eval_bp_ok = evaluate_generated_answer(&source_bp, "14.0").expect("bp ok");
        assert_eq!(eval_bp_ok.status, AnswerStatus::Correct);
        let eval_bp_mis = evaluate_generated_answer(&source_bp, "20").expect("bp mis");
        assert_eq!(eval_bp_mis.status, AnswerStatus::Misconception);
        assert_eq!(
            eval_bp_mis.misconception_id.as_deref(),
            Some("kabataku_left_to_right")
        );
    }

    #[test]
    fn symbolic_fingerprint_rbig_equates_algebraically_identical_expressions() {
        let e1 = parse_expr("3*x^2 + 2*x").expect("e1");
        let e2 = parse_expr("2*x + 3*x^2").expect("e2");
        let e3 = parse_expr("x * (3*x + 2)").expect("e3");
        let e4 = parse_expr("3*x^2 + 2*x + 1").expect("e4");

        let fp1 = CanonicalAnswer::Symbolic(build_symbolic_fingerprint(&e1, "x").expect("fp1"));
        let fp2 = CanonicalAnswer::Symbolic(build_symbolic_fingerprint(&e2, "x").expect("fp2"));
        let fp3 = CanonicalAnswer::Symbolic(build_symbolic_fingerprint(&e3, "x").expect("fp3"));
        let fp4 = CanonicalAnswer::Symbolic(build_symbolic_fingerprint(&e4, "x").expect("fp4"));

        assert_eq!(fp1, fp2);
        assert_eq!(fp1, fp3);
        assert_ne!(fp1, fp4);

        let mut set = HashSet::new();
        assert!(set.insert(fp1));
        assert!(!set.insert(fp2));
        assert!(!set.insert(fp3));
        assert!(set.insert(fp4));
    }

    #[test]
    fn exact_equivalence_0_5_equals_half() {
        let half = CanonicalAnswer::Scalar(ExactValue::from_ratio(1, 2).expect("1/2"));
        let (parsed_dec, _) =
            validator::parse_user_answer("0.5", &half).expect("parse 0.5");
        assert_eq!(parsed_dec, half);

        let set_a = CanonicalAnswer::sorted_set(vec![ExactValue::from_int(3), ExactValue::from_int(2)]);
        let (set_b, _) =
            validator::parse_user_answer("{2, 3}", &set_a).expect("parse {2, 3}");
        assert_eq!(set_a, set_b);
    }

    #[test]
    fn all_20_topics_1000_seed_stress_determinism_and_board_compat() {
        let topics = list_generator_topics();
        assert_eq!(
            topics.len(),
            20,
            "expected 20 topics across Wave 1 through Cosmos Trickster"
        );

        let empty_env = std::collections::BTreeMap::new();
        for info in &topics {
            let tid = info.topic_id.as_str();

            // Verify bit-identical determinism across all 3 difficulties.
            for diff in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
                let q1 = generate_question(tid, diff, QuestionMode::MultipleChoice, 123, 4)
                    .unwrap_or_else(|e| panic!("determinism {tid} {diff:?} q1 failed: {e}"));
                let q2 = generate_question(tid, diff, QuestionMode::MultipleChoice, 123, 4)
                    .unwrap_or_else(|e| panic!("determinism {tid} {diff:?} q2 failed: {e}"));
                assert_eq!(q1, q2, "non-deterministic output on {tid} {diff:?}");
            }

            // 1,000-seed stress loop rotating Easy/Medium/Hard (8,000 generated questions total).
            for seed in 1u64..=1_000 {
                let diff = match seed % 3 {
                    0 => Difficulty::Easy,
                    1 => Difficulty::Medium,
                    _ => Difficulty::Hard,
                };
                let q = generate_question(tid, diff, QuestionMode::MultipleChoice, seed, 4)
                    .unwrap_or_else(|e| panic!("{tid} seed {seed} ({diff:?}) failed: {e}"));

                assert_eq!(q.options.len(), 4, "{tid} seed {seed} options len != 4");
                assert!(q.correct_index < 4, "{tid} seed {seed} invalid correct_index");
                assert!(!q.prompt_text.trim().is_empty(), "{tid} seed {seed} empty prompt_text");
                assert!(!q.prompt_latex.trim().is_empty(), "{tid} seed {seed} empty prompt_latex");

                // Every displayed option must have a unique canonical answer.
                let mut seen_canon = HashSet::new();
                seen_canon.insert(q.correct_canonical.clone());
                for d in &q.distractor_diagnostics {
                    assert!(
                        seen_canon.insert(d.canonical.clone()),
                        "{tid} seed {seed} duplicate canonical distractor: {:?}",
                        d.canonical
                    );
                }
                assert!(
                    seen_canon.len() >= 4,
                    "{tid} seed {seed} had fewer than 4 unique canonical options"
                );

                // Verify `board_expression` compatibility with `mathra-core` domain parsers/solvers.
                match tid {
                    "kabataku"
                    | "pecahan"
                    | "eksponen_log"
                    | "matriks_det"
                    | "kombinatorika"
                    | "statistika_dasar" => {
                        assert!(
                            parse_expr(&q.board_expression).is_ok(),
                            "{tid} seed {seed} board_expression failed parse_expr: {}",
                            q.board_expression
                        );
                        let board_val = eval_str(&q.board_expression).unwrap_or_else(|e| {
                            panic!("{tid} seed {seed} board_expression failed eval_str ({}): {e}", q.board_expression)
                        });
                        assert_eq!(
                            CanonicalAnswer::Scalar(board_val),
                            q.correct_canonical,
                            "{tid} seed {seed} board_expression eval mismatch: {}",
                            q.board_expression
                        );
                    }
                    "integral_dasar" | "limit_dasar" => {
                        assert!(
                            crate::calculus::is_calculus_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_calculus_str: {}",
                            q.board_expression
                        );
                        let calc_res =
                            crate::calculus::eval_calculus_str(&q.board_expression, &empty_env)
                                .unwrap_or_else(|e| {
                                    panic!(
                                        "{tid} seed {seed} eval_calculus_str failed ({}): {e}",
                                        q.board_expression
                                    )
                                });
                        let board_val = eval_str(&calc_res.plain_expr).unwrap_or_else(|e| {
                            panic!(
                                "{tid} seed {seed} calculus result eval_str failed ({}): {e}",
                                calc_res.plain_expr
                            )
                        });
                        assert_eq!(
                            CanonicalAnswer::Scalar(board_val),
                            q.correct_canonical,
                            "{tid} seed {seed} calculus board_expression mismatch: {}",
                            q.board_expression
                        );
                    }
                    "pertidaksamaan" => {
                        assert!(
                            crate::inequality::is_inequality_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_inequality_str: {}",
                            q.board_expression
                        );
                        let sol =
                            crate::inequality::solve_inequality_str(&q.board_expression, &empty_env)
                                .unwrap_or_else(|e| {
                                    panic!(
                                        "{tid} seed {seed} solve_inequality_str failed ({}): {e}",
                                        q.board_expression
                                    )
                                });
                        assert_eq!(
                            CanonicalAnswer::interval_text(&sol.display),
                            q.correct_canonical,
                            "{tid} seed {seed} inequality board_expression mismatch: {}",
                            q.board_expression
                        );
                    }
                    "linear" | "kuadrat" => {
                        assert!(
                            crate::equation::is_equation_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_equation_str: {}",
                            q.board_expression
                        );
                        assert!(
                            crate::equation::solve_equation_str(&q.board_expression, &empty_env).is_ok(),
                            "{tid} seed {seed} solve_equation_str failed: {}",
                            q.board_expression
                        );
                    }
                    "spldv" => {
                        assert!(
                            crate::system::is_system_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_system_str: {}",
                            q.board_expression
                        );
                        assert!(
                            crate::system::solve_system_str(&q.board_expression, &empty_env).is_ok(),
                            "{tid} seed {seed} solve_system_str failed: {}",
                            q.board_expression
                        );
                    }
                    "biner_bitwise" => {
                        assert!(
                            crate::radix::is_radix_expr_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_radix_expr_str: {}",
                            q.board_expression
                        );
                        assert!(
                            crate::radix::eval_radix_expr_str(&q.board_expression).is_ok(),
                            "{tid} seed {seed} eval_radix_expr_str failed: {}",
                            q.board_expression
                        );
                    }
                    "turunan_dasar" => {
                        assert!(
                            crate::calculus::is_calculus_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_calculus_str: {}",
                            q.board_expression
                        );
                    }
                    "barisan_deret" => {
                        assert!(
                            crate::human_methods::is_sequence_query_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_sequence_query_str: {}",
                            q.board_expression
                        );
                        assert!(
                            crate::human_methods::eval_sequence_gauss_str(&q.board_expression).is_ok(),
                            "{tid} seed {seed} eval_sequence_gauss_str failed: {}",
                            q.board_expression
                        );
                    }
                    "trigonometri_dasar" => {
                        if crate::equation::is_equation_str(&q.board_expression) {
                            let out = crate::expr::with_angle_unit(crate::expr::AngleUnit::Deg, || {
                                crate::equation::solve_equation_str(&q.board_expression, &empty_env)
                            });
                            assert!(
                                matches!(out, Ok(crate::equation::EquationOutcome::Periodic { .. })),
                                "{tid} seed {seed} trig eq failed Periodic solve ({}): {out:?}",
                                q.board_expression
                            );
                        } else {
                            let val = crate::expr::with_angle_unit(crate::expr::AngleUnit::Deg, || {
                                eval_str(&q.board_expression)
                            })
                            .unwrap_or_else(|e| {
                                panic!(
                                    "{tid} seed {seed} trig eval failed ({}): {e}",
                                    q.board_expression
                                )
                            });
                            assert_eq!(
                                CanonicalAnswer::Scalar(val),
                                q.correct_canonical,
                                "{tid} seed {seed} trig board_expression mismatch: {}",
                                q.board_expression
                            );
                        }
                    }
                    "matriks_invers_eigen" => {
                        let board_val = eval_str(&q.board_expression).unwrap_or_else(|e| {
                            panic!(
                                "{tid} seed {seed} matrix board_expression eval failed ({}): {e}",
                                q.board_expression
                            )
                        });
                        if q.board_expression.starts_with("inv(") {
                            assert_eq!(
                                CanonicalAnswer::Scalar(board_val),
                                q.correct_canonical,
                                "{tid} seed {seed} inv board_expression mismatch: {}",
                                q.board_expression
                            );
                        } else {
                            assert!(
                                crate::linalg::generate_eigen_steps(&board_val).is_ok(),
                                "{tid} seed {seed} eigen board_expression failed: {}",
                                q.board_expression
                            );
                        }
                    }
                    "fungsi_komposisi_invers" => {
                        assert!(
                            crate::senior_high::is_func_comp_inv_expr_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_func_comp_inv_expr_str: {}",
                            q.board_expression
                        );
                        assert!(
                            crate::senior_high::eval_func_comp_inv_str(&q.board_expression).is_ok(),
                            "{tid} seed {seed} eval_func_comp_inv_str failed: {}",
                            q.board_expression
                        );
                    }
                    "aljabar_hots" => {
                        assert!(
                            crate::conditional::is_conditional_str(&q.board_expression),
                            "{tid} seed {seed} not recognized by is_conditional_str: {}",
                            q.board_expression
                        );
                        let cond = crate::conditional::eval_conditional_str(
                            &q.board_expression,
                            &empty_env,
                        )
                        .unwrap_or_else(|e| {
                            panic!(
                                "{tid} seed {seed} eval_conditional_str failed ({}): {e}",
                                q.board_expression
                            )
                        });
                        assert_eq!(
                            cond.answer_values.len(),
                            1,
                            "{tid} seed {seed} expected single conditional answer ({}), got {:?}",
                            q.board_expression,
                            cond.answer_values
                        );
                        assert_eq!(
                            CanonicalAnswer::Scalar(cond.answer_values[0].clone()),
                            q.correct_canonical,
                            "{tid} seed {seed} conditional board_expression mismatch: {}",
                            q.board_expression
                        );
                    }
                    "hitung_cepat_tiu" => {
                        if crate::ellipsis_series::is_ellipsis_series_str(&q.board_expression) {
                            let ser = crate::ellipsis_series::eval_ellipsis_series_str(
                                &q.board_expression,
                                &empty_env,
                            )
                            .unwrap_or_else(|e| {
                                panic!(
                                    "{tid} seed {seed} eval_ellipsis_series_str failed ({}): {e}",
                                    q.board_expression
                                )
                            });
                            assert_eq!(
                                CanonicalAnswer::Scalar(ser.answer),
                                q.correct_canonical,
                                "{tid} seed {seed} ellipsis board_expression mismatch: {}",
                                q.board_expression
                            );
                        } else if q.board_expression.starts_with("sqrt(") {
                            let methods =
                                crate::methods::available_methods(&q.board_expression, &empty_env);
                            assert_eq!(
                                methods.first().map(|m| m.id.as_str()),
                                Some("shortcut_nested_radical"),
                                "{tid} seed {seed} missing shortcut_nested_radical: {}",
                                q.board_expression
                            );
                            let val = eval_str(&q.board_expression).unwrap_or_else(|e| {
                                panic!(
                                    "{tid} seed {seed} nested radical eval failed ({}): {e}",
                                    q.board_expression
                                )
                            });
                            let CanonicalAnswer::Scalar(ref expected_v) = q.correct_canonical else {
                                panic!("{tid} seed {seed} expected scalar radical");
                            };
                            assert!(
                                (val.to_f64() - expected_v.to_f64()).abs() < 1e-9,
                                "{tid} seed {seed} nested radical numeric mismatch: {}",
                                q.board_expression
                            );
                        } else {
                            let val = eval_str(&q.board_expression).unwrap_or_else(|e| {
                                panic!(
                                    "{tid} seed {seed} eval_str failed ({}): {e}",
                                    q.board_expression
                                )
                            });
                            assert_eq!(
                                CanonicalAnswer::Scalar(val),
                                q.correct_canonical,
                                "{tid} seed {seed} board_expression mismatch: {}",
                                q.board_expression
                            );
                            let methods =
                                crate::methods::available_methods(&q.board_expression, &empty_env);
                            assert!(
                                methods
                                    .first()
                                    .is_some_and(|m| crate::shortcuts::is_shortcut_method_id(&m.id)),
                                "{tid} seed {seed} expected shortcut method first for {}",
                                q.board_expression
                            );
                        }
                    }
                    other => panic!("unexpected topic id in list: {other}"),
                }
            }
        }
    }

    #[test]
    fn wave1_exact_input_evaluation_across_all_canonical_variants() {
        // 1. Scalar (`pecahan`, `linear`, `eksponen_log`)
        for (tid, diff, seed) in [
            ("pecahan", Difficulty::Medium, 11u64),
            ("linear", Difficulty::Easy, 15u64),
            ("eksponen_log", Difficulty::Easy, 21u64),
        ] {
            let q = generate_question(tid, diff, QuestionMode::ExactInput, seed, 4)
                .expect("generate scalar q");
            let ExactValue::Rational(ref r) = (match &q.correct_canonical {
                CanonicalAnswer::Scalar(v) => v.clone(),
                _ => panic!("expected scalar for {tid}"),
            }) else {
                panic!("expected rational for {tid}");
            };
            let equiv = format!("({} * 3) / ({} * 3)", r.numerator(), r.denominator());
            let src = QuestionSource::Procedural {
                topic_id: tid.to_string(),
                difficulty: diff,
                seed,
            };
            let ev = evaluate_generated_answer(&src, &equiv).expect("eval scalar");
            assert_eq!(ev.status, AnswerStatus::Correct, "{tid} equiv input failed");
        }

        // 2. SortedSet (`kuadrat`) - unordered roots `{r2, r1}` must pass
        let mut kuadrat_seed = None;
        for seed in 1u64..=100 {
            let q = generate_question("kuadrat", Difficulty::Easy, QuestionMode::ExactInput, seed, 4)
                .expect("kuadrat q");
            if let CanonicalAnswer::SortedSet(items) = &q.correct_canonical
                && items.len() == 2
                && items[0] != items[1]
            {
                kuadrat_seed = Some((seed, items.clone()));
                break;
            }
        }
        let (k_seed, k_roots) = kuadrat_seed.expect("find distinct kuadrat roots");
        let k_src = QuestionSource::Procedural {
            topic_id: "kuadrat".to_string(),
            difficulty: Difficulty::Easy,
            seed: k_seed,
        };
        let reversed = format!("{{{}, {}}}", k_roots[1].to_decimal(), k_roots[0].to_decimal());
        let ev_k = evaluate_generated_answer(&k_src, &reversed).expect("eval kuadrat");
        assert_eq!(ev_k.status, AnswerStatus::Correct);

        // 3. Tuple (`spldv`) - `(x, y)` Correct, `(y, x)` triggers `spldv_swapped_xy`
        let mut spldv_seed = None;
        for seed in 1u64..=100 {
            let q = generate_question("spldv", Difficulty::Easy, QuestionMode::ExactInput, seed, 4)
                .expect("spldv q");
            if let CanonicalAnswer::Tuple(items) = &q.correct_canonical
                && items.len() == 2
                && items[0] != items[1]
                && q.distractor_diagnostics
                    .iter()
                    .any(|d| d.misconception_id == "spldv_swapped_xy")
            {
                spldv_seed = Some((seed, items.clone()));
                break;
            }
        }
        let (s_seed, s_vals) = spldv_seed.expect("find spldv seed with spldv_swapped_xy");
        let s_src = QuestionSource::Procedural {
            topic_id: "spldv".to_string(),
            difficulty: Difficulty::Easy,
            seed: s_seed,
        };
        let s_ok = format!("({}, {})", s_vals[0].to_decimal(), s_vals[1].to_decimal());
        assert_eq!(
            evaluate_generated_answer(&s_src, &s_ok).expect("spldv ok").status,
            AnswerStatus::Correct
        );
        let s_swap = format!("({}, {})", s_vals[1].to_decimal(), s_vals[0].to_decimal());
        let ev_swap = evaluate_generated_answer(&s_src, &s_swap).expect("spldv swap");
        assert_eq!(ev_swap.status, AnswerStatus::Misconception);
        assert_eq!(ev_swap.misconception_id.as_deref(), Some("spldv_swapped_xy"));

        // 4. RadixText (`biner_bitwise`) - prefixed input (`0b` / `0x`) matches normalized answer
        for seed in 1u64..=20 {
            let q = generate_question(
                "biner_bitwise",
                Difficulty::Easy,
                QuestionMode::ExactInput,
                seed,
                4,
            )
            .expect("biner q");
            if let CanonicalAnswer::RadixText { base, normalized } = &q.correct_canonical {
                let prefixed = match base {
                    2 => format!("0b{}", normalized.to_ascii_lowercase()),
                    16 => format!("0x{}", normalized.to_ascii_lowercase()),
                    8 => format!("0o{}", normalized.to_ascii_lowercase()),
                    _ => normalized.clone(),
                };
                let b_src = QuestionSource::Procedural {
                    topic_id: "biner_bitwise".to_string(),
                    difficulty: Difficulty::Easy,
                    seed,
                };
                let ev_b = evaluate_generated_answer(&b_src, &prefixed).expect("eval radix");
                assert_eq!(ev_b.status, AnswerStatus::Correct, "biner_bitwise seed {seed} base {base}");
            }
        }

        // 5. Symbolic (`turunan_dasar`) - equivalent expression (`expr + 0`) matches via RBig fingerprint
        let q_td = generate_question(
            "turunan_dasar",
            Difficulty::Easy,
            QuestionMode::ExactInput,
            19,
            4,
        )
        .expect("turunan q");
        let base_ast = parse_expr(&format!("\\frac{{d}}{{dx}}({})", q_td.board_expression));
        let _ = base_ast;
        let orig_ast = parse_expr(
            &q_td
                .board_expression
                .trim_start_matches("\\frac{d}{dx}(")
                .trim_end_matches(')'),
        )
        .expect("parse base poly");
        let deriv_ast = crate::calculus::differentiate_expr(&orig_ast, "x").expect("diff poly");
        let equiv_sym = format!("({}) + x - x", deriv_ast.to_latex());
        let td_src = QuestionSource::Procedural {
            topic_id: "turunan_dasar".to_string(),
            difficulty: Difficulty::Easy,
            seed: 19,
        };
        let ev_td = evaluate_generated_answer(&td_src, &equiv_sym).expect("eval symbolic");
        assert_eq!(ev_td.status, AnswerStatus::Correct);
    }
}
