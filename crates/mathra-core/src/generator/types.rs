use std::cmp::Ordering;
use std::collections::BTreeMap;
use std::hash::{Hash, Hasher};

use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::error::MathError;
use crate::exact::ExactValue;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Difficulty {
    Easy,
    Medium,
    Hard,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum QuestionMode {
    MultipleChoice,
    ExactInput,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum DistractorSource {
    BuggySolver,
    FallbackPerturbation,
}

/// Exact rational probe-point fingerprint for symbolic expressions (zero `f64`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SymbolicFingerprint {
    pub variable: String,
    /// Exact evaluations at canonical `dashu::rational::RBig` probe points.
    pub probe_values: Vec<Option<ExactValue>>,
}

impl Hash for SymbolicFingerprint {
    fn hash<H: Hasher>(&self, state: &mut H) {
        self.variable.hash(state);
        self.probe_values.len().hash(state);
        for item in &self.probe_values {
            match item {
                None => 0u8.hash(state),
                Some(v) => {
                    1u8.hash(state);
                    hash_exact_value(v, state);
                }
            }
        }
    }
}

/// Canonical exact representation supporting scalar, set, tuple, symbolic, and radix answers.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", content = "value", rename_all = "snake_case")]
pub enum CanonicalAnswer {
    Scalar(ExactValue),
    SortedSet(Vec<ExactValue>),
    Tuple(Vec<ExactValue>),
    Symbolic(SymbolicFingerprint),
    RadixText { base: u8, normalized: String },
    IntervalText(String),
}

impl CanonicalAnswer {
    /// Builds a deduplicated, deterministically sorted set of exact values.
    #[must_use]
    pub fn sorted_set(mut items: Vec<ExactValue>) -> Self {
        items.sort_by(cmp_exact_value);
        items.dedup();
        Self::SortedSet(items)
    }

    #[must_use]
    pub fn radix_text(base: u8, raw: &str) -> Self {
        let normalized = raw.trim().to_ascii_uppercase();
        Self::RadixText { base, normalized }
    }

    /// Builds a normalized canonical inequality/interval text representation
    /// (e.g. `"x <= 4"`, `"-2 < x <= 5"`, `"x < -1 atau x >= 3"`).
    #[must_use]
    pub fn interval_text(raw: &str) -> Self {
        let mut s = raw
            .replace(r"\leq", "<=")
            .replace(r"\geq", ">=")
            .replace(r"\le", "<=")
            .replace(r"\ge", ">=")
            .replace('≤', "<=")
            .replace('≥', ">=")
            .replace('−', "-")
            .replace(r"\text{atau}", " atau ")
            .replace(r"\;", " ")
            .replace(r"\,", " ")
            .replace(r"\ ", " ");
        // Normalize spacing around comparison operators and `atau`/`or`.
        s = s
            .replace("<=", " <= ")
            .replace(">=", " >= ");
        // Protect `<=` / `>=` temporarily while spacing bare `<` / `>`.
        s = s
            .replace("<=", "__LE__")
            .replace(">=", "__GE__")
            .replace('<', " < ")
            .replace('>', " > ")
            .replace("__LE__", "<=")
            .replace("__GE__", ">=");
        let tokens: Vec<String> = s
            .split_whitespace()
            .map(|tok| {
                let low = tok.to_ascii_lowercase();
                if low == "or" || low == "atau" {
                    "atau".to_string()
                } else {
                    tok.to_string()
                }
            })
            .collect();
        Self::IntervalText(tokens.join(" "))
    }
}

impl Hash for CanonicalAnswer {
    fn hash<H: Hasher>(&self, state: &mut H) {
        match self {
            Self::Scalar(v) => {
                0u8.hash(state);
                hash_exact_value(v, state);
            }
            Self::SortedSet(items) => {
                1u8.hash(state);
                items.len().hash(state);
                for v in items {
                    hash_exact_value(v, state);
                }
            }
            Self::Tuple(items) => {
                2u8.hash(state);
                items.len().hash(state);
                for v in items {
                    hash_exact_value(v, state);
                }
            }
            Self::Symbolic(fp) => {
                3u8.hash(state);
                fp.hash(state);
            }
            Self::RadixText { base, normalized } => {
                4u8.hash(state);
                base.hash(state);
                normalized.hash(state);
            }
            Self::IntervalText(text) => {
                5u8.hash(state);
                text.hash(state);
            }
        }
    }
}

/// Canonical hash matching `ExactValue`'s `Eq` semantics without converting to `f64`.
pub fn hash_exact_value<H: Hasher>(val: &ExactValue, state: &mut H) {
    match val {
        ExactValue::Rational(r) => {
            0u8.hash(state);
            r.numerator().hash(state);
            r.denominator().hash(state);
        }
        ExactValue::Radical { rational, terms } => {
            1u8.hash(state);
            rational.numerator().hash(state);
            rational.denominator().hash(state);
            terms.len().hash(state);
            for (radicand, coeff) in terms {
                radicand.hash(state);
                coeff.numerator().hash(state);
                coeff.denominator().hash(state);
            }
        }
        ExactValue::Decimal(d) => {
            2u8.hash(state);
            d.to_string().hash(state);
        }
        ExactValue::Matrix(rows) => {
            3u8.hash(state);
            rows.len().hash(state);
            for row in rows {
                row.len().hash(state);
                for cell in row {
                    hash_exact_value(cell, state);
                }
            }
        }
    }
}

/// Deterministic total ordering for sorting `CanonicalAnswer::SortedSet` without `f64` equality pitfalls.
#[must_use]
pub fn cmp_exact_value(a: &ExactValue, b: &ExactValue) -> Ordering {
    match (a, b) {
        (ExactValue::Rational(ra), ExactValue::Rational(rb)) => ra.cmp(rb),
        _ => a
            .to_decimal()
            .cmp(&b.to_decimal())
            .then_with(|| a.to_latex().cmp(&b.to_latex())),
    }
}

/// Structured intermediate representation shared between procedural samplers and future LLM blueprints.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProblemBlueprint {
    pub topic_id: String,
    pub difficulty: Difficulty,
    pub seed: u64,
    pub expr_plain: String,
    pub board_expression: String,
    pub prompt_text: String,
    pub prompt_latex: String,
    #[serde(default)]
    pub parameters: BTreeMap<String, String>,
}

/// Tagged enum preventing invalid/conflicting combinations between procedural seed and explicit blueprint.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum QuestionSource {
    Procedural {
        topic_id: String,
        difficulty: Difficulty,
        seed: u64,
    },
    Blueprint(ProblemBlueprint),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Distractor {
    pub canonical: CanonicalAnswer,
    pub display_latex: String,
    pub misconception_id: String,
    pub diagnostic_hint: String,
    pub source: DistractorSource,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct OptionItem {
    pub label: String,
    pub display_latex: String,
    pub misconception_id: Option<String>,
    pub diagnostic_hint: Option<String>,
    pub source: Option<DistractorSource>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GeneratedQuestion {
    pub question_id: String,
    pub topic_id: String,
    pub difficulty: Difficulty,
    pub mode: QuestionMode,
    pub seed: u64,
    pub resolved_seed: u64,
    pub prompt_text: String,
    pub prompt_latex: String,
    pub board_expression: String,
    pub options: Vec<OptionItem>,
    pub correct_index: usize,
    pub correct_latex: String,
    pub correct_canonical: CanonicalAnswer,
    pub distractor_diagnostics: Vec<Distractor>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum AnswerStatus {
    Correct,
    Misconception,
    Incorrect,
    InvalidInput,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AnswerEvaluation {
    pub status: AnswerStatus,
    pub misconception_id: Option<String>,
    pub diagnostic_hint: Option<String>,
    pub normalized_user_latex: Option<String>,
    pub expected_latex: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GeneratorTopicInfo {
    pub topic_id: String,
    pub title: String,
    pub level: String,
}

#[derive(Debug, Error)]
pub enum GeneratorError {
    #[error("Topik generator tidak dikenal: {0}")]
    UnknownTopic(String),
    #[error("Jumlah opsi pilihan ganda harus antara 2 sampai 6 (diterima: {0})")]
    InvalidOptionCount(usize),
    #[error("Blueprint soal tidak valid: {0}")]
    InvalidBlueprint(String),
    #[error("Gagal mengevaluasi soal: {0}")]
    Math(#[from] MathError),
    #[error("Generator kehabisan percobaan pada topik '{topic}' untuk seed {seed}")]
    ExhaustedRetries { topic: String, seed: u64 },
}
