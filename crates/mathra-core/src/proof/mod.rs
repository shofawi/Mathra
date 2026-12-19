//! Identity proving engine (`buktikan(lhs, rhs)` and `Buktikan lhs = rhs`).
//!
//! 3-layer anti-hallucination design:
//!   1. Safe-domain counterexample probe (14 points) -> immediately disproves false identities
//!      with a concrete Show-Before-Eval counterexample.
//!   2. Exact symbolic proof (algebraic RBig polynomials/rationals, sin/cos Pythagorean ring,
//!      double-angle rules, and basic exponent/log laws).
//!   3. Honest fallback (`Cocok secara numerik`) when all points agree but symbolic rules do
//!      not yet cover the identity — never fabricates proof steps.

mod poly;
mod symbolic;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{Expr, parse_expr, sanitize_latex_decorations};
use crate::steps::{LinearStep, LinearStepKind};

use self::symbolic::{fmt_clean_f64, run_counterexample_probe, run_symbolic_proof};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ProofStatus {
    ProvenExact,
    Disproven,
    NumericallyConsistent,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ProofEvalResult {
    pub status: ProofStatus,
    pub method_title: String,
    pub expr_latex: String,
    pub display: String,
    pub summary_latex: String,
    pub domain_notes: Vec<String>,
    pub steps: Vec<LinearStep>,
}

fn split_top_char(input: &str, sep: char) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut depth = 0i32;
    for ch in input.chars() {
        match ch {
            '(' | '[' | '{' => {
                depth += 1;
                cur.push(ch);
            }
            ')' | ']' | '}' => {
                depth -= 1;
                cur.push(ch);
            }
            c if c == sep && depth == 0 => {
                out.push(cur.trim().to_string());
                cur.clear();
            }
            _ => cur.push(ch),
        }
    }
    out.push(cur.trim().to_string());
    out
}

fn fast_call_inner<'a>(raw: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    let trimmed = raw.trim();
    if !trimmed.ends_with(')') {
        return None;
    }
    for &p in prefixes {
        if trimmed.len() > p.len()
            && trimmed.is_char_boundary(p.len())
            && trimmed[..p.len()].eq_ignore_ascii_case(p)
        {
            let rest = trimmed[p.len()..].trim();
            if rest.starts_with('(') && rest.ends_with(')') {
                return Some(&rest[1..rest.len() - 1]);
            }
        }
    }
    None
}

fn strip_plain_prove_prefix(raw: &str) -> Option<&str> {
    let trimmed = raw.trim();
    for prefix in ["buktikan:", "buktikan ", "prove:", "prove "] {
        if trimmed.len() > prefix.len()
            && trimmed.is_char_boundary(prefix.len())
            && trimmed[..prefix.len()].eq_ignore_ascii_case(prefix)
        {
            let rest = trimmed[prefix.len()..].trim();
            if !rest.is_empty() && rest.contains('=') {
                return Some(rest);
            }
        }
    }
    None
}

/// Fast detector for `buktikan(...)` or alias `Buktikan <lhs> = <rhs>`.
#[must_use]
pub fn is_proof_str(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.len() < 9 {
        return false;
    }
    if fast_call_inner(trimmed, &["buktikan", "prove"]).is_some() {
        return true;
    }
    if strip_plain_prove_prefix(trimmed).is_some() {
        return true;
    }
    if trimmed.contains('\\') {
        let cleaned = sanitize_latex_decorations(trimmed);
        return fast_call_inner(cleaned.trim(), &["buktikan", "prove"]).is_some()
            || strip_plain_prove_prefix(cleaned.trim()).is_some();
    }
    false
}

pub fn parse_proof_str(raw: &str) -> Result<(String, String, Expr, Expr), MathError> {
    let cleaned = sanitize_latex_decorations(raw);
    let trimmed = cleaned.trim();

    let (lhs_raw, rhs_raw) = if let Some(inner) = fast_call_inner(trimmed, &["buktikan", "prove"]) {
        let comma_parts = split_top_char(inner, ',');
        if comma_parts.len() == 2 && !comma_parts[0].is_empty() && !comma_parts[1].is_empty() {
            (comma_parts[0].clone(), comma_parts[1].clone())
        } else {
            let eq_parts = split_top_char(inner, '=');
            if eq_parts.len() == 2 && !eq_parts[0].is_empty() && !eq_parts[1].is_empty() {
                (eq_parts[0].clone(), eq_parts[1].clone())
            } else {
                return Err(MathError::InvalidStepInput(
                    "Format bukti: buktikan(ruas_kiri, ruas_kanan) atau buktikan(ruas_kiri = ruas_kanan)."
                        .into(),
                ));
            }
        }
    } else if let Some(body) = strip_plain_prove_prefix(trimmed) {
        let eq_parts = split_top_char(body, '=');
        if eq_parts.len() == 2 && !eq_parts[0].is_empty() && !eq_parts[1].is_empty() {
            (eq_parts[0].clone(), eq_parts[1].clone())
        } else {
            return Err(MathError::InvalidStepInput(
                "Tuliskan dua ruas yang dipisahkan tanda `=` setelah kata Buktikan.".into(),
            ));
        }
    } else {
        return Err(MathError::InvalidStepInput(
            "Format bukti: buktikan(ruas_kiri, ruas_kanan).".into(),
        ));
    };

    let lhs_ast = parse_expr(&lhs_raw)?;
    let rhs_ast = parse_expr(&rhs_raw)?;
    Ok((lhs_raw, rhs_raw, lhs_ast, rhs_ast))
}

#[must_use]
pub fn proof_expr_to_latex(raw: &str) -> String {
    if let Ok((_, _, lhs, rhs)) = parse_proof_str(raw) {
        format!("{} = {}", lhs.to_latex(), rhs.to_latex())
    } else {
        raw.trim().to_string()
    }
}

pub fn eval_proof_str(
    raw: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ProofEvalResult, MathError> {
    let (_, _, lhs, rhs) = parse_proof_str(raw)?;
    let lhs_tex = lhs.to_latex();
    let rhs_tex = rhs.to_latex();
    let expr_latex = format!("{lhs_tex} = {rhs_tex}");

    // Layer 1: 14-point counterexample probe inside valid domain
    let probe = run_counterexample_probe(&lhs, &rhs, env);
    if let Some(hit) = probe.counterexample {
        let lhs_str = fmt_clean_f64(hit.lhs_val);
        let rhs_str = fmt_clean_f64(hit.rhs_val);
        let assign_tex = if hit.assignments.is_empty() {
            r"\text{Nilai konstan}".to_string()
        } else {
            hit.assignments
                .iter()
                .map(|(v, val)| format!("{v} = {}", fmt_clean_f64(*val)))
                .collect::<Vec<_>>()
                .join(r",\;")
        };
        let assign_plain = if hit.assignments.is_empty() {
            "kedua ruas".to_string()
        } else {
            hit.assignments
                .iter()
                .map(|(v, val)| format!("{v} = {}", fmt_clean_f64(*val)))
                .collect::<Vec<_>>()
                .join(", ")
        };

        let sub_steps = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Hitung ruas kiri pada ${assign_tex}$"),
                lhs_tex.clone(),
                lhs_str.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Hitung ruas kanan pada ${assign_tex}$"),
                rhs_tex.clone(),
                rhs_str.clone(),
            ),
        ];

        let steps = vec![
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Uji apakah ${lhs_tex} = {rhs_tex}$ berlaku untuk semua nilai dalam domainnya"),
                lhs_tex.clone(),
                rhs_tex.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!(
                    "Coba substitusi contoh penyangkal ${assign_tex}$: ruas kiri bernilai ${lhs_str}$, sedangkan ruas kanan bernilai ${rhs_str}$"
                ),
                assign_tex.clone(),
                format!(r"{lhs_str} \ne {rhs_str}"),
            )
            .with_sub_steps(sub_steps),
            LinearStep::new(
                LinearStepKind::Conclude,
                format!(
                    "Karena pada ${assign_tex}$ diperoleh ${lhs_str} \\ne {rhs_str}$, pernyataan ini bukan identitas (terbantahkan)."
                ),
                r"\text{Terbantahkan}",
                format!(r"{lhs_str} \ne {rhs_str}"),
            ),
        ];

        return Ok(ProofEvalResult {
            status: ProofStatus::Disproven,
            method_title: "Pembuktian Identitas (Contoh Penyangkal)".into(),
            expr_latex,
            display: format!("Terbantahkan (pada {assign_plain}: {lhs_str} ≠ {rhs_str})"),
            summary_latex: format!(r"\text{{Terbantahkan}}\;\left({assign_tex}\right)"),
            domain_notes: Vec::new(),
            steps,
        });
    }

    // Layer 2: Exact symbolic proof
    let (sym_status, sym_hit) = run_symbolic_proof(&lhs, &rhs);
    if sym_status == ProofStatus::ProvenExact {
        if let Some(hit) = sym_hit {
            return Ok(ProofEvalResult {
                status: ProofStatus::ProvenExact,
                method_title: "Pembuktian Identitas (Simbolik Eksak)".into(),
                expr_latex,
                display: "Terbukti (Eksak)".into(),
                summary_latex: r"\text{Terbukti (Eksak)}".into(),
                domain_notes: hit.domain_notes,
                steps: hit.steps,
            });
        }
    }

    // Layer 3: Honest numeric-only status (never fabricate fake algebraic steps)
    let sample_subs: Vec<LinearStep> = probe
        .sample_checks
        .iter()
        .take(4)
        .map(|(assigns, lv, rv)| {
            let a_tex = if assigns.is_empty() {
                r"\text{Uji nilai}".to_string()
            } else {
                assigns
                    .iter()
                    .map(|(v, val)| format!("{v} = {}", fmt_clean_f64(*val)))
                    .collect::<Vec<_>>()
                    .join(r",\;")
            };
            let ls = fmt_clean_f64(*lv);
            let rs = fmt_clean_f64(*rv);
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Pada ${a_tex}$, kedua ruas bernilai sama (${ls}$)"),
                a_tex,
                format!(r"{ls} \approx {rs}"),
            )
        })
        .collect();

    let steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Periksa kesamaan ${lhs_tex} = {rhs_tex}$ pada titik uji aman dalam domainnya"),
            lhs_tex,
            rhs_tex,
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Seluruh {} titik uji numerik cocok tanpa penyangkal, tetapi bentuk ini berada di luar aturan bukti simbolik saat ini",
                probe.tested_count
            ),
            r"\text{Uji numerik}",
            format!(r"{}\;\text{{titik cocok}}", probe.tested_count),
        )
        .with_sub_steps(sample_subs),
        LinearStep::new(
            LinearStepKind::Conclude,
            "Kedua ruas cocok secara numerik pada seluruh titik uji, tetapi belum ada bukti simbolik penuh.",
            r"\text{Status}",
            r"\text{Cocok secara numerik}",
        ),
    ];

    Ok(ProofEvalResult {
        status: ProofStatus::NumericallyConsistent,
        method_title: "Pembuktian Identitas (Uji Numerik)".into(),
        expr_latex,
        display: "Cocok secara numerik (belum ada bukti simbolik penuh)".into(),
        summary_latex: r"\text{Cocok secara numerik}".into(),
        domain_notes: Vec::new(),
        steps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn proves_algebraic_identity_exact() {
        let env = BTreeMap::new();
        let res = eval_proof_str("buktikan((x + 1)^2 - (x - 1)^2, 4*x)", &env).unwrap();
        assert_eq!(res.status, ProofStatus::ProvenExact);
        assert!(res.display.contains("Terbukti"));
        assert!(res.steps.len() >= 3);
    }

    #[test]
    fn proves_trig_fraction_and_tan_cot_identities_exact() {
        let env = BTreeMap::new();
        let r1 = eval_proof_str(
            "buktikan(sin(x)/(1 + cos(x)) + (1 + cos(x))/sin(x), 2*csc(x))",
            &env,
        )
        .unwrap();
        assert_eq!(r1.status, ProofStatus::ProvenExact);
        assert!(r1.steps.iter().any(|s| !s.sub_steps.is_empty()));

        let r2 = eval_proof_str("buktikan(tan(x) + cot(x), sec(x)*csc(x))", &env).unwrap();
        assert_eq!(r2.status, ProofStatus::ProvenExact);
        assert!(!r2.domain_notes.is_empty());
    }

    #[test]
    fn disproves_false_identity_with_concrete_counterexample() {
        let env = BTreeMap::new();
        let res = eval_proof_str("buktikan((x + 2)^2, x^2 + 4)", &env).unwrap();
        assert_eq!(res.status, ProofStatus::Disproven);
        assert!(res.display.contains("Terbantahkan"));
        assert!(res.display.contains("x = 1") && res.display.contains("9") && res.display.contains("5"));
    }

    #[test]
    fn supports_plain_buktikan_alias_and_exp_log_laws() {
        let env = BTreeMap::new();
        assert!(is_proof_str("Buktikan (x + 1)^2 - (x - 1)^2 = 4*x"));
        let r1 = eval_proof_str("Buktikan (x + 1)^2 - (x - 1)^2 = 4*x", &env).unwrap();
        assert_eq!(r1.status, ProofStatus::ProvenExact);

        let r2 = eval_proof_str("buktikan(ln(e^x), x)", &env).unwrap();
        assert_eq!(r2.status, ProofStatus::ProvenExact);
    }

    #[test]
    fn proves_radical_rationalization_and_double_angle_exact() {
        let env = BTreeMap::new();
        let r1 = eval_proof_str("buktikan(1/(sqrt(x) + 1), (sqrt(x) - 1)/(x - 1))", &env).unwrap();
        assert_eq!(r1.status, ProofStatus::ProvenExact);

        let r2 = eval_proof_str("buktikan(sin(2*x), 2*sin(x)*cos(x))", &env).unwrap();
        assert_eq!(r2.status, ProofStatus::ProvenExact);
    }

    #[test]
    fn honest_numeric_fallback_never_fabricates_proof() {
        let env = BTreeMap::new();
        // atan(x) + atan(1/x) = pi/2 for x > 0 (Wait: for x < 0 it's -pi/2 so disproven!)
        // Instead use a true identity outside symbolic ring: sin(3*x) = 3*sin(x) - 4*sin(x)^3
        let res = eval_proof_str("buktikan(sin(3*x), 3*sin(x) - 4*sin(x)^3)", &env).unwrap();
        assert_eq!(res.status, ProofStatus::NumericallyConsistent);
        assert!(res.display.contains("Cocok secara numerik"));
    }
}
