use std::collections::{BTreeMap, HashSet};

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{Expr, eval_str, parse_expr};
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    AnswerEvaluation, AnswerStatus, CanonicalAnswer, Difficulty, Distractor, DistractorSource,
    GeneratedQuestion, GeneratorError, SymbolicFingerprint,
};

/// Exact rational probe points used for `SymbolicFingerprint` without touching `f64`.
fn rational_probe_points() -> Vec<ExactValue> {
    vec![
        ExactValue::from_int(2),
        ExactValue::from_int(3),
        ExactValue::from_int(-5),
        ExactValue::Rational(RBig::from_parts(IBig::from(1), 2u8.into())),
        ExactValue::Rational(RBig::from_parts(IBig::from(7), 3u8.into())),
    ]
}

/// Evaluates a symbolic expression at exact rational probe points to construct a hashable fingerprint.
pub fn build_symbolic_fingerprint(
    expr: &Expr,
    var: &str,
) -> Result<SymbolicFingerprint, GeneratorError> {
    let probes = rational_probe_points();
    let mut probe_values = Vec::with_capacity(probes.len());
    let mut valid_count = 0usize;

    for point in probes {
        let mut env = BTreeMap::new();
        env.insert(var.to_string(), point);
        match expr.eval(&env) {
            Ok(val) if val.is_exact() => {
                valid_count += 1;
                probe_values.push(Some(val));
            }
            _ => probe_values.push(None),
        }
    }

    if valid_count < 3 {
        return Err(GeneratorError::InvalidBlueprint(format!(
            "Ekspresi simbolik gagal dievaluasi secara eksak pada cukup banyak titik uji untuk variabel '{var}'"
        )));
    }

    Ok(SymbolicFingerprint {
        variable: var.to_string(),
        probe_values,
    })
}

/// Maximum decimal digits allowed for numerators/denominators per difficulty level.
#[must_use]
pub fn max_digits_for_difficulty(difficulty: Difficulty) -> usize {
    match difficulty {
        Difficulty::Easy => 4,
        Difficulty::Medium => 5,
        Difficulty::Hard => 6,
    }
}

/// Maximum AST nesting depth allowed per difficulty level.
#[must_use]
pub fn max_ast_depth_for_difficulty(difficulty: Difficulty) -> usize {
    match difficulty {
        Difficulty::Easy => 6,
        Difficulty::Medium => 8,
        Difficulty::Hard => 10,
    }
}

#[must_use]
pub fn ast_depth(expr: &Expr) -> usize {
    match expr {
        Expr::Literal(_) | Expr::Var(_) => 1,
        Expr::Unary { expr: inner, .. } => 1 + ast_depth(inner),
        Expr::Binary { left, right, .. } => 1 + ast_depth(left).max(ast_depth(right)),
        Expr::Call { args, .. } => 1 + args.iter().map(ast_depth).max().unwrap_or(0),
        Expr::Matrix(rows) => {
            1 + rows
                .iter()
                .flat_map(|r| r.iter())
                .map(ast_depth)
                .max()
                .unwrap_or(0)
        }
        Expr::Series {
            start, end, body, ..
        } => 1 + ast_depth(start).max(ast_depth(end)).max(ast_depth(body)),
    }
}

fn decimal_digits_of_rbig_parts(r: &RBig) -> (usize, usize) {
    let num_str = r.numerator().to_string();
    let num_digits = num_str.trim_start_matches('-').len();
    let den_digits = r.denominator().to_string().len();
    (num_digits, den_digits)
}

/// Layer 3 Complexity Guard: checks whether an exact value stays readable for human learners.
#[must_use]
pub fn is_exact_human_readable(val: &ExactValue, difficulty: Difficulty) -> bool {
    let limit = max_digits_for_difficulty(difficulty);
    match val {
        ExactValue::Rational(r) => {
            let (nd, dd) = decimal_digits_of_rbig_parts(r);
            nd <= limit && dd <= limit
        }
        ExactValue::Radical { rational, terms } => {
            let (nd, dd) = decimal_digits_of_rbig_parts(rational);
            if nd > limit || dd > limit || terms.len() > 2 {
                return false;
            }
            terms.iter().all(|(rad, coeff)| {
                let (cnd, cdd) = decimal_digits_of_rbig_parts(coeff);
                rad.to_string().len() <= limit && cnd <= limit && cdd <= limit
            })
        }
        ExactValue::Decimal(_) => false,
        ExactValue::Matrix(rows) => rows
            .iter()
            .all(|r| r.iter().all(|c| is_exact_human_readable(c, difficulty))),
    }
}

/// Checks complexity of any `CanonicalAnswer`.
#[must_use]
pub fn is_canonical_human_readable(ans: &CanonicalAnswer, difficulty: Difficulty) -> bool {
    match ans {
        CanonicalAnswer::Scalar(v) => is_exact_human_readable(v, difficulty),
        CanonicalAnswer::SortedSet(items) | CanonicalAnswer::Tuple(items) => {
            !items.is_empty()
                && items
                    .iter()
                    .all(|v| is_exact_human_readable(v, difficulty))
        }
        CanonicalAnswer::Symbolic(fp) => fp.probe_values.iter().any(Option::is_some),
        CanonicalAnswer::RadixText { normalized, .. } => {
            !normalized.is_empty() && normalized.len() <= 32
        }
        CanonicalAnswer::IntervalText(text) => !text.is_empty() && text.len() <= 64,
    }
}

/// Layer 5 Smart Perturbation fallback (always checked against `seen` Collision Guard).
pub fn build_smart_perturbation(
    correct: &CanonicalAnswer,
    seen: &HashSet<CanonicalAnswer>,
    rng: &mut SeededRng,
) -> Option<Distractor> {
    let fallback_hint =
        "Coba periksa lagi urutan langkah dan tanda hitungmu. Bandingkan dengan cara penyelesaian di papan."
            .to_string();

    match correct {
        CanonicalAnswer::Scalar(ExactValue::Matrix(rows)) => {
            for r in 0..rows.len() {
                for c in 0..rows[r].len() {
                    for delta in [1i64, -1, 2, -2] {
                        if let Ok(shifted) = rows[r][c].checked_add(&ExactValue::from_int(delta)) {
                            let mut next = rows.clone();
                            next[r][c] = shifted;
                            let mat = ExactValue::Matrix(next);
                            let canonical = CanonicalAnswer::Scalar(mat.clone());
                            if !seen.contains(&canonical) {
                                return Some(Distractor {
                                    display_latex: mat.to_latex(),
                                    canonical,
                                    misconception_id: "fallback_perturbation".to_string(),
                                    diagnostic_hint: fallback_hint,
                                    source: DistractorSource::FallbackPerturbation,
                                });
                            }
                        }
                    }
                }
            }
            None
        }
        CanonicalAnswer::Scalar(val) => {
            let mut candidates: Vec<ExactValue> = Vec::new();
            if !val.is_zero() {
                candidates.push(val.checked_neg());
            }
            for delta in [1i64, -1, 2, -2, 3, -3, 4, -4, 5, -5] {
                if let Ok(shifted) = val.checked_add(&ExactValue::from_int(delta)) {
                    candidates.push(shifted);
                }
            }
            if let Ok(doubled) = val.checked_mul(&ExactValue::from_int(2)) {
                candidates.push(doubled);
            }
            rng.shuffle(&mut candidates);
            for cand in candidates {
                let canonical = CanonicalAnswer::Scalar(cand.clone());
                if !seen.contains(&canonical) {
                    return Some(Distractor {
                        display_latex: cand.to_latex(),
                        canonical,
                        misconception_id: "fallback_perturbation".to_string(),
                        diagnostic_hint: fallback_hint,
                        source: DistractorSource::FallbackPerturbation,
                    });
                }
            }
            None
        }
        CanonicalAnswer::SortedSet(items) => {
            for delta in [1i64, -1, 2, -2] {
                if let Some(first) = items.first()
                    && let Ok(shifted) = first.checked_add(&ExactValue::from_int(delta))
                {
                    let mut next = items.clone();
                    next[0] = shifted;
                    let canonical = CanonicalAnswer::sorted_set(next);
                    if !seen.contains(&canonical) {
                        let display_latex = format_set_latex(&canonical);
                        return Some(Distractor {
                            canonical,
                            display_latex,
                            misconception_id: "fallback_perturbation".to_string(),
                            diagnostic_hint: fallback_hint,
                            source: DistractorSource::FallbackPerturbation,
                        });
                    }
                }
            }
            None
        }
        CanonicalAnswer::Tuple(items) => {
            for idx in 0..items.len() {
                for delta in [1i64, -1, 2, -2] {
                    if let Ok(shifted) = items[idx].checked_add(&ExactValue::from_int(delta)) {
                        let mut next = items.clone();
                        next[idx] = shifted;
                        let canonical = CanonicalAnswer::Tuple(next.clone());
                        if !seen.contains(&canonical) {
                            let inner = next
                                .iter()
                                .map(ExactValue::to_latex)
                                .collect::<Vec<_>>()
                                .join(", ");
                            return Some(Distractor {
                                canonical,
                                display_latex: format!("({inner})"),
                                misconception_id: "fallback_perturbation".to_string(),
                                diagnostic_hint: fallback_hint,
                                source: DistractorSource::FallbackPerturbation,
                            });
                        }
                    }
                }
            }
            None
        }
        CanonicalAnswer::RadixText { base, normalized } => {
            if *base == 2 {
                let bytes = normalized.as_bytes();
                for i in (0..bytes.len()).rev() {
                    if bytes[i] == b'0' || bytes[i] == b'1' {
                        let mut flipped = bytes.to_vec();
                        flipped[i] = if bytes[i] == b'0' { b'1' } else { b'0' };
                        if let Ok(s) = String::from_utf8(flipped) {
                            let canonical = CanonicalAnswer::radix_text(*base, &s);
                            if !seen.contains(&canonical) {
                                return Some(Distractor {
                                    display_latex: format!("\\text{{{s}}}_2"),
                                    canonical,
                                    misconception_id: "fallback_perturbation".to_string(),
                                    diagnostic_hint: fallback_hint,
                                    source: DistractorSource::FallbackPerturbation,
                                });
                            }
                        }
                    }
                }
            }
            None
        }
        CanonicalAnswer::Symbolic(_) | CanonicalAnswer::IntervalText(_) => None,
    }
}

fn format_set_latex(ans: &CanonicalAnswer) -> String {
    if let CanonicalAnswer::SortedSet(items) = ans {
        let body = items
            .iter()
            .map(ExactValue::to_latex)
            .collect::<Vec<_>>()
            .join(", ");
        format!("\\{{{body}\\}}")
    } else {
        String::new()
    }
}

/// Parses raw user input according to the expected answer kind into a canonical value + LaTeX display.
pub fn parse_user_answer(
    raw: &str,
    expected: &CanonicalAnswer,
) -> Result<(CanonicalAnswer, String), String> {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return Err("Jawaban belum diisi.".to_string());
    }

    match expected {
        CanonicalAnswer::Scalar(_) => {
            let val = eval_str(trimmed)
                .map_err(|_| "Format angka atau pecahan tidak bisa dibaca.".to_string())?;
            let latex = val.to_latex();
            Ok((CanonicalAnswer::Scalar(val), latex))
        }
        CanonicalAnswer::SortedSet(_) => {
            let stripped = trimmed
                .trim_start_matches('{')
                .trim_end_matches('}')
                .trim();
            if stripped.is_empty() {
                return Err("Masukkan anggota himpunan dipisahkan koma.".to_string());
            }
            let mut vals = Vec::new();
            for part in stripped.split(',') {
                let v = eval_str(part.trim())
                    .map_err(|_| format!("Nilai '{}' tidak valid.", part.trim()))?;
                vals.push(v);
            }
            let canonical = CanonicalAnswer::sorted_set(vals);
            let latex = format_set_latex(&canonical);
            Ok((canonical, latex))
        }
        CanonicalAnswer::Tuple(_) => {
            let stripped = trimmed
                .trim_start_matches('(')
                .trim_end_matches(')')
                .trim();
            let mut vals = Vec::new();
            for part in stripped.split(',') {
                let v = eval_str(part.trim())
                    .map_err(|_| format!("Koordinat '{}' tidak valid.", part.trim()))?;
                vals.push(v);
            }
            let inner = vals
                .iter()
                .map(ExactValue::to_latex)
                .collect::<Vec<_>>()
                .join(", ");
            Ok((CanonicalAnswer::Tuple(vals), format!("({inner})")))
        }
        CanonicalAnswer::Symbolic(expected_fp) => {
            let expr = parse_expr(trimmed)
                .map_err(|_| "Ekspresi aljabar tidak bisa dibaca.".to_string())?;
            let fp = build_symbolic_fingerprint(&expr, &expected_fp.variable)
                .map_err(|_| "Ekspresi tidak bisa dievaluasi secara eksak.".to_string())?;
            Ok((CanonicalAnswer::Symbolic(fp), expr.to_latex()))
        }
        CanonicalAnswer::RadixText { base, .. } => {
            let clean = trimmed
                .trim_start_matches("0b")
                .trim_start_matches("0B")
                .trim_start_matches("0x")
                .trim_start_matches("0X")
                .trim_start_matches("0o")
                .trim_start_matches("0O")
                .replace(['_', ' '], "")
                .to_ascii_uppercase();
            if clean.is_empty() {
                return Err("Format bilangan radiks kosong.".to_string());
            }
            let canonical = CanonicalAnswer::radix_text(*base, &clean);
            Ok((canonical, format!("\\text{{{clean}}}_{{{base}}}")))
        }
        CanonicalAnswer::IntervalText(_) => {
            let canonical = CanonicalAnswer::interval_text(trimmed);
            let CanonicalAnswer::IntervalText(ref norm) = canonical else {
                unreachable!();
            };
            let has_cmp = norm.contains("<=")
                || norm.contains(">=")
                || norm.contains('<')
                || norm.contains('>');
            if !has_cmp || !norm.chars().any(|c| c.is_ascii_alphabetic()) {
                return Err("Tulis selang pertidaksamaan, misalnya x <= 4 atau -2 < x <= 5.".to_string());
            }
            let latex = norm
                .replace("<=", r"\le")
                .replace(">=", r"\ge")
                .replace(" atau ", r" \;\text{atau}\; ");
            Ok((canonical, latex))
        }
    }
}

/// Evaluates raw user input against a generated question (exact match + misconception diagnosis).
#[must_use]
pub fn evaluate_answer_against_question(
    question: &GeneratedQuestion,
    user_input_raw: &str,
) -> AnswerEvaluation {
    let parsed = match parse_user_answer(user_input_raw, &question.correct_canonical) {
        Ok(res) => res,
        Err(msg) => {
            return AnswerEvaluation {
                status: AnswerStatus::InvalidInput,
                misconception_id: None,
                diagnostic_hint: Some(msg),
                normalized_user_latex: None,
                expected_latex: question.correct_latex.clone(),
            };
        }
    };

    let (user_canonical, user_latex) = parsed;
    if user_canonical == question.correct_canonical {
        return AnswerEvaluation {
            status: AnswerStatus::Correct,
            misconception_id: None,
            diagnostic_hint: Some("Jawaban kamu tepat.".to_string()),
            normalized_user_latex: Some(user_latex),
            expected_latex: question.correct_latex.clone(),
        };
    }

    if let Some(matched) = question
        .distractor_diagnostics
        .iter()
        .find(|d| d.source == DistractorSource::BuggySolver && d.canonical == user_canonical)
    {
        return AnswerEvaluation {
            status: AnswerStatus::Misconception,
            misconception_id: Some(matched.misconception_id.clone()),
            diagnostic_hint: Some(matched.diagnostic_hint.clone()),
            normalized_user_latex: Some(user_latex),
            expected_latex: question.correct_latex.clone(),
        };
    }

    AnswerEvaluation {
        status: AnswerStatus::Incorrect,
        misconception_id: None,
        diagnostic_hint: Some(
            "Hasilnya belum cocok dengan kunci jawaban. Buka soal ini di papan untuk melihat langkah hitungnya."
                .to_string(),
        ),
        normalized_user_latex: Some(user_latex),
        expected_latex: question.correct_latex.clone(),
    }
}
