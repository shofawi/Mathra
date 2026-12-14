//! Pure-Rust Elementary (SD) Complete Visual Calculation Methods for Mathra:
//!   1. Perbandingan Senilai, Berbalik Nilai & Skala Peta (`ratio_scale`)
//!   2. Sudut Jam Analog (`clock_angle`)
//!   3. Perkalian Kotak / Metode Kisi (`lattice_mul`)
//!   4. Diagram Lingkaran SD (`pie_chart`)

use dashu::base::Abs;
use dashu::integer::{IBig, UBig};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::expr::sanitize_latex_decorations;
use crate::steps::{LinearStep, LinearStepKind};

// ============================================================================
// Structured Visual Trace Types (shared across Rust -> IPC -> Frontend SVG)
// ============================================================================

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RatioScaleVisualTrace {
    /// `"senilai"` | `"berbalik"` | `"skala_jarak_sebenarnya"` | `"skala_jarak_peta"` | `"skala_rasio"`
    pub mode: String,
    pub label_a1: String,
    pub label_b1: String,
    pub label_a2: String,
    pub label_b2: String,
    pub val_a1: String,
    pub val_b1: String,
    pub val_a2: String,
    pub val_b2: String,
    pub result_value: String,
    pub result_unit: String,
    pub formula_latex: String,
    pub ratio_check_str: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ClockAngleVisualTrace {
    pub hour_24: u32,
    pub hour_12: u32,
    pub minute: u32,
    pub time_label: String,
    pub hour_angle_str: String,
    pub hour_angle_f64: f64,
    pub minute_angle_str: String,
    pub minute_angle_f64: f64,
    pub raw_diff_str: String,
    pub smallest_angle_str: String,
    pub smallest_angle_f64: f64,
    pub reflex_angle_str: String,
    pub reflex_angle_f64: f64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LatticeCell {
    pub tens: u8,
    pub ones: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LatticeMulVisualTrace {
    pub negative: bool,
    pub top_digits: Vec<u8>,
    pub right_digits: Vec<u8>,
    /// Row-major `rows = right_digits.len()`, `cols = top_digits.len()`.
    pub grid: Vec<Vec<LatticeCell>>,
    /// Diagonal sums from right-most (least significant) to left-most (most significant).
    pub diag_raw_sums: Vec<u32>,
    /// Carry entering each diagonal (LSB -> MSB).
    pub diag_carries_in: Vec<u32>,
    /// Final written digit per diagonal (LSB -> MSB).
    pub diag_digits_out: Vec<u8>,
    pub final_product: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PieSliceItem {
    pub label: String,
    pub value_str: String,
    pub value_f64: f64,
    pub fraction_str: String,
    pub percent_str: String,
    pub percent_f64: f64,
    pub angle_deg_str: String,
    pub angle_deg_f64: f64,
    pub start_deg: f64,
    pub end_deg: f64,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PieChartVisualTrace {
    pub total_str: String,
    pub total_f64: f64,
    pub slices: Vec<PieSliceItem>,
}

// ============================================================================
// Exact RBig helpers
// ============================================================================

fn fmt_rbig(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
}

fn fmt_rbig_decimal_or_frac(r: &RBig) -> String {
    if r.denominator().is_one() {
        return r.numerator().to_string();
    }
    let mut d = r.denominator().clone();
    let mut p2 = 0u32;
    let mut p5 = 0u32;
    let two = UBig::from(2u8);
    let five = UBig::from(5u8);
    let zero = UBig::ZERO;
    while (&d % &two) == zero {
        d /= &two;
        p2 += 1;
    }
    while (&d % &five) == zero {
        d /= &five;
        p5 += 1;
    }
    let dec_places = p2.max(p5);
    if d.is_one() && dec_places <= 6 {
        let scale = IBig::from(10u8).pow(dec_places as usize);
        let scaled = (r * RBig::from(scale)).numerator().clone();
        let neg = scaled < IBig::ZERO;
        let abs_s = scaled.abs().to_string();
        let dp = dec_places as usize;
        let formatted = if abs_s.len() <= dp {
            let pad = "0".repeat(dp - abs_s.len());
            format!("0.{pad}{abs_s}")
        } else {
            let split = abs_s.len() - dp;
            format!("{}.{}", &abs_s[..split], &abs_s[split..])
        };
        let trimmed = formatted.trim_end_matches('0').trim_end_matches('.');
        if neg {
            format!("-{trimmed}")
        } else {
            trimmed.to_string()
        }
    } else {
        fmt_rbig(r)
    }
}

fn rbig_to_f64(r: &RBig) -> f64 {
    let n: f64 = r.numerator().to_string().parse().unwrap_or(0.0);
    let d: f64 = r.denominator().to_string().parse().unwrap_or(1.0);
    if d == 0.0 { 0.0 } else { n / d }
}

fn fmt_rbig_latex(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        let neg = r < &RBig::ZERO;
        let abs_r = r.clone().abs();
        let body = format!(r"\frac{{{}}}{{{}}}", abs_r.numerator(), abs_r.denominator());
        if neg { format!("-{body}") } else { body }
    }
}

fn parse_rbig_literal(raw: &str) -> Result<RBig, MathError> {
    let s = raw.trim().replace(',', ".").replace(' ', "");
    if s.is_empty() {
        return Err(MathError::InvalidStepInput("Angka kosong".into()));
    }
    if let Some((num_s, den_s)) = s.split_once('/') {
        let n = parse_rbig_literal(num_s)?;
        let d = parse_rbig_literal(den_s)?;
        if d.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        return Ok(n / d);
    }
    let (neg, body) = if let Some(rest) = s.strip_prefix('-') {
        (true, rest)
    } else if let Some(rest) = s.strip_prefix('+') {
        (false, rest)
    } else {
        (false, s.as_str())
    };
    if let Some((int_part, frac_part)) = body.split_once('.') {
        if !int_part.chars().all(|c| c.is_ascii_digit())
            || !frac_part.chars().all(|c| c.is_ascii_digit())
            || (int_part.is_empty() && frac_part.is_empty())
        {
            return Err(MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")));
        }
        let digits = format!(
            "{}{}",
            if int_part.is_empty() { "0" } else { int_part },
            frac_part
        );
        let num = IBig::from_str_radix(&digits, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")))?;
        let den = UBig::from(10u8).pow(frac_part.len());
        Ok(RBig::from_parts(if neg { -num } else { num }, den))
    } else {
        if !body.chars().all(|c| c.is_ascii_digit()) {
            return Err(MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")));
        }
        let num = IBig::from_str_radix(body, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")))?;
        Ok(RBig::from(if neg { -num } else { num }))
    }
}

fn parse_length_cm(raw: &str) -> Result<(RBig, String, RBig), MathError> {
    let s = raw.trim().to_ascii_lowercase().replace(' ', "");
    let units: &[(&str, i64, u64)] = &[
        ("km", 100_000, 1),
        ("hm", 10_000, 1),
        ("dam", 1_000, 1),
        ("dm", 10, 1),
        ("cm", 1, 1),
        ("mm", 1, 10),
        ("m", 100, 1),
    ];
    for &(u, mul, div) in units {
        if let Some(num_part) = s.strip_suffix(u)
            && !num_part.is_empty()
        {
            let v = parse_rbig_literal(num_part)?;
            let factor = RBig::from_parts(IBig::from(mul), UBig::from(div));
            return Ok((v.clone(), u.to_string(), v * factor));
        }
    }
    let v = parse_rbig_literal(&s)?;
    Ok((v.clone(), "cm".to_string(), v))
}

fn format_cm_smart(cm: &RBig) -> (String, String) {
    let hundred_k = RBig::from(100_000i64);
    let hundred = RBig::from(100i64);
    if cm >= &hundred_k {
        let km = cm / &hundred_k;
        (fmt_rbig_decimal_or_frac(&km), "km".into())
    } else if cm >= &hundred {
        let m = cm / &hundred;
        (fmt_rbig_decimal_or_frac(&m), "m".into())
    } else {
        (fmt_rbig_decimal_or_frac(cm), "cm".into())
    }
}

fn strip_call<'a>(s: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    let trimmed = s.trim();
    let lower = trimmed.to_ascii_lowercase();
    for &p in prefixes {
        if lower.starts_with(p) {
            let rest = trimmed[p.len()..].trim();
            if rest.starts_with('(') && rest.ends_with(')') {
                return Some(&rest[1..rest.len() - 1]);
            }
        }
    }
    None
}

// ============================================================================
// Detectors (zero-collision with algebra, radix, units, calculus, logic)
// ============================================================================

#[inline]
fn fast_call_inner<'a>(s: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    let trimmed = s.trim();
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

#[inline]
fn match_elementary_call(raw: &str, prefixes: &[&str]) -> bool {
    if !raw.contains('(') {
        return false;
    }
    if fast_call_inner(raw, prefixes).is_some() {
        return true;
    }
    if raw.contains('\\') {
        let s = sanitize_latex_decorations(raw);
        return fast_call_inner(&s, prefixes).is_some();
    }
    false
}

#[must_use]
pub fn is_ratio_scale_expr_str(raw: &str) -> bool {
    match_elementary_call(raw, &["senilai", "berbalik", "skala"])
}

#[must_use]
pub fn is_clock_angle_expr_str(raw: &str) -> bool {
    match_elementary_call(raw, &["sudutjam", "jam", "clock"])
}

#[must_use]
pub fn is_pie_chart_expr_str(raw: &str) -> bool {
    match_elementary_call(raw, &["diagram", "pie", "lingkaran"])
}

#[must_use]
pub fn is_lattice_call_expr_str(raw: &str) -> bool {
    match_elementary_call(raw, &["kisi", "lattice"])
}

#[must_use]
pub fn is_elementary_direct_expr_str(raw: &str) -> bool {
    if !raw.contains('(') {
        return false;
    }
    match_elementary_call(
        raw,
        &[
            "senilai",
            "berbalik",
            "skala",
            "sudutjam",
            "jam",
            "clock",
            "diagram",
            "pie",
            "lingkaran",
            "kisi",
            "lattice",
        ],
    )
}

// ============================================================================
// 1. Perbandingan Senilai, Berbalik Nilai & Skala Peta
// ============================================================================

fn parse_arrow_pair(part: &str) -> Option<(String, String)> {
    for sep in ["->", "=>", "→", "⇒"] {
        if let Some((l, r)) = part.split_once(sep) {
            return Some((l.trim().to_string(), r.trim().to_string()));
        }
    }
    None
}

pub fn eval_ratio_scale_str(
    raw: &str,
) -> Result<(String, String, String, String, String, RatioScaleVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let trimmed = s.trim();

    // Case A: senilai(...)
    if let Some(inner) = strip_call(trimmed, &["senilai"]) {
        let parts: Vec<&str> = inner.split(',').map(|p| p.trim()).filter(|p| !p.is_empty()).collect();
        let (a1, b1, a2) = if parts.len() == 2 {
            let (l1, r1) = parse_arrow_pair(parts[0]).ok_or_else(|| {
                MathError::InvalidStepInput(
                    "Format: senilai(3 -> 12000, 5 -> ?) atau senilai(3, 12000, 5)".into(),
                )
            })?;
            let (l2, r2) = parse_arrow_pair(parts[1]).ok_or_else(|| {
                MathError::InvalidStepInput("Format: senilai(3 -> 12000, 5 -> ?)".into())
            })?;
            if r2 != "?" && !r2.eq_ignore_ascii_case("x") {
                return Err(MathError::InvalidStepInput(
                    "Gunakan `?` atau `x` untuk nilai yang dicari".into(),
                ));
            }
            (parse_rbig_literal(&l1)?, parse_rbig_literal(&r1)?, parse_rbig_literal(&l2)?)
        } else if parts.len() == 3 {
            (
                parse_rbig_literal(parts[0])?,
                parse_rbig_literal(parts[1])?,
                parse_rbig_literal(parts[2])?,
            )
        } else {
            return Err(MathError::InvalidStepInput(
                "Format: senilai(3 -> 12000, 5 -> ?) atau senilai(3, 12000, 5)".into(),
            ));
        };

        if a1.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        let unit_rate = &b1 / &a1;
        let b2 = (&a2 * &b1) / &a1;

        let a1_s = fmt_rbig_decimal_or_frac(&a1);
        let b1_s = fmt_rbig_decimal_or_frac(&b1);
        let a2_s = fmt_rbig_decimal_or_frac(&a2);
        let b2_s = fmt_rbig_decimal_or_frac(&b2);
        let rate_s = fmt_rbig_decimal_or_frac(&unit_rate);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Susun perbandingan senilai (makin besar A, makin besar B).".into(),
                left_latex: format!(r"\frac{{{}}}{{{}}}", fmt_rbig_latex(&a1), fmt_rbig_latex(&b1)),
                right_latex: format!(r"\frac{{{}}}{{x}}", fmt_rbig_latex(&a2)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Cari nilai satuan (1 unit = {b1_s} ÷ {a1_s} = {rate_s}) atau kalikan silang."),
                left_latex: "x".into(),
                right_latex: format!(r"\frac{{{}\times {}}}{{{}}}", fmt_rbig_latex(&a2), fmt_rbig_latex(&b1), fmt_rbig_latex(&a1)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Hasil perbandingan senilai: x = {b2_s} (rasio tetap {rate_s})."),
                left_latex: "x".into(),
                right_latex: fmt_rbig_latex(&b2),
                sub_steps: Vec::new(),
            },
        ];

        let visual = RatioScaleVisualTrace {
            mode: "senilai".into(),
            label_a1: "Jumlah 1".into(),
            label_b1: "Nilai 1".into(),
            label_a2: "Jumlah 2".into(),
            label_b2: "Nilai 2 (x)".into(),
            val_a1: a1_s.clone(),
            val_b1: b1_s.clone(),
            val_a2: a2_s.clone(),
            val_b2: b2_s.clone(),
            result_value: b2_s.clone(),
            result_unit: String::new(),
            formula_latex: format!(r"\frac{{{}}}{{{}}} = \frac{{{}}}{{{}}}", a1_s, b1_s, a2_s, b2_s),
            ratio_check_str: format!("{b1_s}/{a1_s} = {b2_s}/{a2_s} = {rate_s}"),
        };

        return Ok((
            "elem_ratio_scale".into(),
            "Perbandingan Senilai (SD)".into(),
            format!(r"\text{{senilai}}({a1_s} \to {b1_s},\ {a2_s} \to ?)"),
            format!("x = {b2_s}"),
            format!(r"x = {}", fmt_rbig_latex(&b2)),
            visual,
            steps,
        ));
    }

    // Case B: berbalik(...)
    if let Some(inner) = strip_call(trimmed, &["berbalik"]) {
        let parts: Vec<&str> = inner.split(',').map(|p| p.trim()).filter(|p| !p.is_empty()).collect();
        let (a1, b1, a2) = if parts.len() == 2 {
            let (l1, r1) = parse_arrow_pair(parts[0]).ok_or_else(|| {
                MathError::InvalidStepInput(
                    "Format: berbalik(6 -> 10, 4 -> ?) atau berbalik(6, 10, 4)".into(),
                )
            })?;
            let (l2, r2) = parse_arrow_pair(parts[1]).ok_or_else(|| {
                MathError::InvalidStepInput("Format: berbalik(6 -> 10, 4 -> ?)".into())
            })?;
            if r2 != "?" && !r2.eq_ignore_ascii_case("x") {
                return Err(MathError::InvalidStepInput(
                    "Gunakan `?` atau `x` untuk nilai yang dicari".into(),
                ));
            }
            (parse_rbig_literal(&l1)?, parse_rbig_literal(&r1)?, parse_rbig_literal(&l2)?)
        } else if parts.len() == 3 {
            (
                parse_rbig_literal(parts[0])?,
                parse_rbig_literal(parts[1])?,
                parse_rbig_literal(parts[2])?,
            )
        } else {
            return Err(MathError::InvalidStepInput(
                "Format: berbalik(6 -> 10, 4 -> ?) atau berbalik(6, 10, 4)".into(),
            ));
        };

        if a2.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        let total_work = &a1 * &b1;
        let b2 = &total_work / &a2;

        let a1_s = fmt_rbig_decimal_or_frac(&a1);
        let b1_s = fmt_rbig_decimal_or_frac(&b1);
        let a2_s = fmt_rbig_decimal_or_frac(&a2);
        let b2_s = fmt_rbig_decimal_or_frac(&b2);
        let work_s = fmt_rbig_decimal_or_frac(&total_work);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Susun perbandingan berbalik nilai (hasil kali sejajar selalu tetap).".into(),
                left_latex: format!(r"{}\times {}", fmt_rbig_latex(&a1), fmt_rbig_latex(&b1)),
                right_latex: format!(r"{}\times x", fmt_rbig_latex(&a2)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Total hasil kali tetap = {a1_s} × {b1_s} = {work_s}, lalu bagi dengan {a2_s}."),
                left_latex: "x".into(),
                right_latex: format!(r"\frac{{{}}}{{{}}}", fmt_rbig_latex(&total_work), fmt_rbig_latex(&a2)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Hasil perbandingan berbalik nilai: x = {b2_s}."),
                left_latex: "x".into(),
                right_latex: fmt_rbig_latex(&b2),
                sub_steps: Vec::new(),
            },
        ];

        let visual = RatioScaleVisualTrace {
            mode: "berbalik".into(),
            label_a1: "Besaran A1".into(),
            label_b1: "Besaran B1".into(),
            label_a2: "Besaran A2".into(),
            label_b2: "Besaran B2 (x)".into(),
            val_a1: a1_s.clone(),
            val_b1: b1_s.clone(),
            val_a2: a2_s.clone(),
            val_b2: b2_s.clone(),
            result_value: b2_s.clone(),
            result_unit: String::new(),
            formula_latex: format!(r"{a1_s}\times {b1_s} = {a2_s}\times {b2_s} = {work_s}"),
            ratio_check_str: format!("{a1_s} × {b1_s} = {a2_s} × {b2_s} = {work_s}"),
        };

        return Ok((
            "elem_ratio_scale".into(),
            "Perbandingan Berbalik Nilai (SD)".into(),
            format!(r"\text{{berbalik}}({a1_s} \to {b1_s},\ {a2_s} \to ?)"),
            format!("x = {b2_s}"),
            format!(r"x = {}", fmt_rbig_latex(&b2)),
            visual,
            steps,
        ));
    }

    // Case C: skala(...)
    if let Some(inner) = strip_call(trimmed, &["skala"]) {
        let parts: Vec<&str> = inner.split(',').map(|p| p.trim()).filter(|p| !p.is_empty()).collect();
        if parts.len() == 2 && parts[0].contains(':') {
            let (s_left, s_right) = parts[0].split_once(':').unwrap();
            let sl = parse_rbig_literal(s_left)?;
            let sr = parse_rbig_literal(s_right)?;
            if sl.is_zero() || sr <= RBig::ZERO {
                return Err(MathError::InvalidStepInput(
                    "Skala harus positif, misal 1:500000".into(),
                ));
            }
            let scale_factor = &sr / &sl;
            let (jp_val, jp_unit, jp_cm) = parse_length_cm(parts[1])?;
            if jp_cm <= RBig::ZERO {
                return Err(MathError::InvalidStepInput("Jarak peta harus positif".into()));
            }
            let js_cm = &jp_cm * &scale_factor;
            let (js_smart_val, js_smart_unit) = format_cm_smart(&js_cm);
            let sf_s = fmt_rbig_decimal_or_frac(&scale_factor);
            let jp_cm_s = fmt_rbig_decimal_or_frac(&jp_cm);
            let jp_s = format!("{} {}", fmt_rbig_decimal_or_frac(&jp_val), jp_unit);
            let js_cm_s = fmt_rbig_decimal_or_frac(&js_cm);

            let steps = vec![
                LinearStep {
                    kind: LinearStepKind::Initial,
                    description: format!("Diketahui skala 1 : {sf_s} dan jarak pada peta (JP) = {jp_s}."),
                    left_latex: format!(r"\text{{Skala}} = 1:{sf_s}"),
                    right_latex: format!(r"\text{{JP}} = {jp_cm_s}\;\text{{cm}}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::CombineLikeTerms,
                    description: format!("Hitung Jarak Sebenarnya: JS = JP × {sf_s} = {js_cm_s} cm."),
                    left_latex: r"\text{JS}".into(),
                    right_latex: format!(r"{jp_cm_s} \times {sf_s} = {js_cm_s}\;\text{{cm}}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!("Konversi satuan: {js_cm_s} cm = {js_smart_val} {js_smart_unit}."),
                    left_latex: r"\text{JS}".into(),
                    right_latex: format!(r"{js_smart_val}\;\text{{{js_smart_unit}}}"),
                    sub_steps: Vec::new(),
                },
            ];

            let visual = RatioScaleVisualTrace {
                mode: "skala_jarak_sebenarnya".into(),
                label_a1: "Peta".into(),
                label_b1: "Sebenarnya".into(),
                label_a2: "Jarak Peta (JP)".into(),
                label_b2: "Jarak Sebenarnya (JS)".into(),
                val_a1: "1 cm".into(),
                val_b1: format!("{sf_s} cm"),
                val_a2: jp_s,
                val_b2: format!("{js_smart_val} {js_smart_unit}"),
                result_value: js_smart_val.clone(),
                result_unit: js_smart_unit.clone(),
                formula_latex: format!(r"\text{{JS}} = {js_smart_val}\;\text{{{js_smart_unit}}}"),
                ratio_check_str: format!("{js_cm_s} cm = {js_smart_val} {js_smart_unit}"),
            };

            return Ok((
                "elem_ratio_scale".into(),
                "Skala Peta: Cari Jarak Sebenarnya (SD)".into(),
                format!(r"\text{{skala}}(1:{sf_s},\ {})", parts[1]),
                format!("JS = {js_smart_val} {js_smart_unit}"),
                format!(r"\text{{JS}} = {js_smart_val}\;\text{{{js_smart_unit}}}"),
                visual,
                steps,
            ));
        } else if parts.len() == 3 && parts[0].contains(':') {
            let (s_left, s_right) = parts[0].split_once(':').unwrap();
            let sl = parse_rbig_literal(s_left)?;
            let sr = parse_rbig_literal(s_right)?;
            if sl.is_zero() || sr <= RBig::ZERO {
                return Err(MathError::InvalidStepInput("Skala harus positif".into()));
            }
            let scale_factor = &sr / &sl;
            let (js_val, js_unit, js_cm) = parse_length_cm(parts[2])?;
            if js_cm <= RBig::ZERO {
                return Err(MathError::InvalidStepInput("Jarak sebenarnya harus positif".into()));
            }
            let jp_cm = &js_cm / &scale_factor;
            let sf_s = fmt_rbig_decimal_or_frac(&scale_factor);
            let js_s = format!("{} {}", fmt_rbig_decimal_or_frac(&js_val), js_unit);
            let js_cm_s = fmt_rbig_decimal_or_frac(&js_cm);
            let jp_cm_s = fmt_rbig_decimal_or_frac(&jp_cm);

            let steps = vec![
                LinearStep {
                    kind: LinearStepKind::Initial,
                    description: format!("Ubah Jarak Sebenarnya ke cm: {js_s} = {js_cm_s} cm."),
                    left_latex: format!(r"\text{{JS}} = {js_cm_s}\;\text{{cm}}"),
                    right_latex: format!(r"\text{{Skala}} = 1:{sf_s}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::CombineLikeTerms,
                    description: format!("Hitung Jarak Peta: JP = {js_cm_s} ÷ {sf_s}."),
                    left_latex: r"\text{JP}".into(),
                    right_latex: format!(r"\frac{{{js_cm_s}}}{{{sf_s}}}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!("Jarak pada peta adalah {jp_cm_s} cm."),
                    left_latex: r"\text{JP}".into(),
                    right_latex: format!(r"{jp_cm_s}\;\text{{cm}}"),
                    sub_steps: Vec::new(),
                },
            ];

            let visual = RatioScaleVisualTrace {
                mode: "skala_jarak_peta".into(),
                label_a1: "Peta".into(),
                label_b1: "Sebenarnya".into(),
                label_a2: "Jarak Peta (JP)".into(),
                label_b2: "Jarak Sebenarnya (JS)".into(),
                val_a1: "1 cm".into(),
                val_b1: format!("{sf_s} cm"),
                val_a2: format!("{jp_cm_s} cm"),
                val_b2: js_s,
                result_value: jp_cm_s.clone(),
                result_unit: "cm".into(),
                formula_latex: format!(r"\text{{JP}} = {jp_cm_s}\;\text{{cm}}"),
                ratio_check_str: format!("{jp_cm_s} cm × {sf_s} = {js_cm_s} cm"),
            };

            return Ok((
                "elem_ratio_scale".into(),
                "Skala Peta: Cari Jarak Peta (SD)".into(),
                format!(r"\text{{skala}}(1:{sf_s},\ ?,\ {})", parts[2]),
                format!("JP = {jp_cm_s} cm"),
                format!(r"\text{{JP}} = {jp_cm_s}\;\text{{cm}}"),
                visual,
                steps,
            ));
        } else if parts.len() == 2 {
            let (jp_val, jp_unit, jp_cm) = parse_length_cm(parts[0])?;
            let (js_val, js_unit, js_cm) = parse_length_cm(parts[1])?;
            if jp_cm <= RBig::ZERO || js_cm <= RBig::ZERO {
                return Err(MathError::InvalidStepInput(
                    "Jarak peta dan jarak sebenarnya harus positif".into(),
                ));
            }
            let ratio = &js_cm / &jp_cm;
            let ratio_s = fmt_rbig_decimal_or_frac(&ratio);
            let jp_cm_s = fmt_rbig_decimal_or_frac(&jp_cm);
            let js_cm_s = fmt_rbig_decimal_or_frac(&js_cm);
            let jp_s = format!("{} {}", fmt_rbig_decimal_or_frac(&jp_val), jp_unit);
            let js_s = format!("{} {}", fmt_rbig_decimal_or_frac(&js_val), js_unit);

            let steps = vec![
                LinearStep {
                    kind: LinearStepKind::Initial,
                    description: format!("Samakan satuan ke cm: JP = {jp_cm_s} cm dan JS = {js_cm_s} cm."),
                    left_latex: format!(r"\text{{JP}} = {jp_cm_s}\;\text{{cm}}"),
                    right_latex: format!(r"\text{{JS}} = {js_cm_s}\;\text{{cm}}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::CombineLikeTerms,
                    description: format!("Bagi kedua ruas dengan JP ({jp_cm_s}) agar bentuk menjadi 1 : n."),
                    left_latex: r"\text{Skala}".into(),
                    right_latex: format!(r"1 : \frac{{{js_cm_s}}}{{{jp_cm_s}}}"),
                    sub_steps: Vec::new(),
                },
                LinearStep {
                    kind: LinearStepKind::Conclude,
                    description: format!("Skala peta adalah 1 : {ratio_s}."),
                    left_latex: r"\text{Skala}".into(),
                    right_latex: format!(r"1 : {ratio_s}"),
                    sub_steps: Vec::new(),
                },
            ];

            let visual = RatioScaleVisualTrace {
                mode: "skala_rasio".into(),
                label_a1: "Jarak Peta (JP)".into(),
                label_b1: "Jarak Sebenarnya (JS)".into(),
                label_a2: "Skala Peta".into(),
                label_b2: "Artinya".into(),
                val_a1: jp_s,
                val_b1: js_s,
                val_a2: format!("1 : {ratio_s}"),
                val_b2: format!("1 cm = {ratio_s} cm"),
                result_value: format!("1 : {ratio_s}"),
                result_unit: String::new(),
                formula_latex: format!(r"\text{{Skala}} = 1 : {ratio_s}"),
                ratio_check_str: format!("{jp_cm_s} : {js_cm_s} = 1 : {ratio_s}"),
            };

            return Ok((
                "elem_ratio_scale".into(),
                "Skala Peta: Cari Skala (SD)".into(),
                format!(r"\text{{skala}}({}, {})", parts[0], parts[1]),
                format!("Skala = 1 : {ratio_s}"),
                format!(r"1 : {ratio_s}"),
                visual,
                steps,
            ));
        }
    }

    Err(MathError::InvalidStepInput(
        "Format perbandingan/skala tidak dikenal. Contoh: senilai(3->12000, 5->?), berbalik(6->10, 4->?), skala(1:500000, 4cm)".into(),
    ))
}

// ============================================================================
// 2. Sudut Jam Analog (Exact Rational Clock Angle)
// ============================================================================

pub fn eval_clock_angle_str(
    raw: &str,
) -> Result<(String, String, String, String, String, ClockAngleVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = strip_call(s.trim(), &["sudutjam", "jam", "clock"]).ok_or_else(|| {
        MathError::InvalidStepInput("Format jam: jam(03:30) atau jam(9, 15)".into())
    })?;
    let clean_inner = inner.trim();
    let (h_str, m_str) = if let Some((h, m)) = clean_inner.split_once(':') {
        (h.trim(), m.trim())
    } else if let Some((h, m)) = clean_inner.split_once(',') {
        (h.trim(), m.trim())
    } else if let Some((h, m)) = clean_inner.split_once('.') {
        (h.trim(), m.trim())
    } else {
        (clean_inner, "0")
    };

    let h_raw: u32 = h_str
        .parse()
        .map_err(|_| MathError::InvalidStepInput(format!("Jam tidak valid: `{h_str}`")))?;
    let m_raw: u32 = m_str
        .parse()
        .map_err(|_| MathError::InvalidStepInput(format!("Menit tidak valid: `{m_str}`")))?;
    if h_raw > 24 || m_raw >= 60 {
        return Err(MathError::InvalidStepInput(
            "Jam harus 0..24 dan menit harus 0..59".into(),
        ));
    }

    let h12 = h_raw % 12;
    let half = RBig::from_parts(IBig::from(1), UBig::from(2u8));
    let hour_angle = RBig::from(30 * h12) + &half * RBig::from(m_raw);
    let minute_angle = RBig::from(6 * m_raw);
    let raw_diff = (&hour_angle - &minute_angle).abs();
    let full = RBig::from(360u32);
    let half_circle = RBig::from(180u32);
    let smallest = if raw_diff > half_circle {
        &full - &raw_diff
    } else {
        raw_diff.clone()
    };
    let reflex = &full - &smallest;

    let time_label = format!("{:02}:{:02}", h_raw, m_raw);
    let ha_s = fmt_rbig_decimal_or_frac(&hour_angle);
    let ma_s = fmt_rbig_decimal_or_frac(&minute_angle);
    let rd_s = fmt_rbig_decimal_or_frac(&raw_diff);
    let sm_s = fmt_rbig_decimal_or_frac(&smallest);
    let rf_s = fmt_rbig_decimal_or_frac(&reflex);

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Pada pukul {time_label} (format 12 jam: {h12} jam {m_raw} menit), tiap angka jam = 30° dan tiap menit = 6°."),
            left_latex: format!(r"H = {h12}"),
            right_latex: format!(r"M = {m_raw}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Sudut jarum pendek (jam): 30° × {h12} + 0.5° × {m_raw} = {ha_s}°."),
            left_latex: r"\theta_{\text{jam}}".into(),
            right_latex: format!(r"30({h12}) + 0.5({m_raw}) = {ha_s}^\circ"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Sudut jarum panjang (menit): 6° × {m_raw} = {ma_s}°."),
            left_latex: r"\theta_{\text{menit}}".into(),
            right_latex: format!(r"6({m_raw}) = {ma_s}^\circ"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: if raw_diff > half_circle {
                format!("Selisih = |{ha_s}° - {ma_s}°| = {rd_s}° (> 180°), maka sudut terkecil = 360° - {rd_s}° = {sm_s}° (refleks = {rf_s}°).")
            } else {
                format!("Selisih sudut terkecil = |{ha_s}° - {ma_s}°| = {sm_s}° (sudut refleks = {rf_s}°).")
            },
            left_latex: r"\theta_{\text{kecil}}".into(),
            right_latex: format!(r"{sm_s}^\circ\;\;(\text{{refleks }} {rf_s}^\circ)"),
            sub_steps: Vec::new(),
        },
    ];

    let visual = ClockAngleVisualTrace {
        hour_24: h_raw,
        hour_12: h12,
        minute: m_raw,
        time_label: time_label.clone(),
        hour_angle_str: ha_s,
        hour_angle_f64: rbig_to_f64(&hour_angle),
        minute_angle_str: ma_s,
        minute_angle_f64: rbig_to_f64(&minute_angle),
        raw_diff_str: rd_s,
        smallest_angle_str: sm_s.clone(),
        smallest_angle_f64: rbig_to_f64(&smallest),
        reflex_angle_str: rf_s,
        reflex_angle_f64: rbig_to_f64(&reflex),
    };

    Ok((
        "elem_clock_angle".into(),
        "Sudut Jam Analog (SD)".into(),
        format!(r"\text{{jam}}({time_label})"),
        format!("{sm_s}°"),
        format!(r"{sm_s}^\circ"),
        visual,
        steps,
    ))
}

// ============================================================================
// 3. Perkalian Kotak / Metode Kisi (Lattice Multiplication)
// ============================================================================

pub fn generate_lattice_mul_trace(
    a: &IBig,
    b: &IBig,
) -> Result<(LatticeMulVisualTrace, Vec<LinearStep>), MathError> {
    let neg = (a < &IBig::ZERO) ^ (b < &IBig::ZERO) && !a.is_zero() && !b.is_zero();
    let abs_a_str = a.abs().to_string();
    let abs_b_str = b.abs().to_string();
    if abs_a_str.len() > 8 || abs_b_str.len() > 8 {
        return Err(MathError::ResourceLimitExceeded(
            "Metode Kisi (Lattice) mendukung hingga 8 digit per bilangan agar tabel tetap terbaca.".into(),
        ));
    }

    let top_digits: Vec<u8> = abs_a_str.bytes().map(|c| c - b'0').collect();
    let right_digits: Vec<u8> = abs_b_str.bytes().map(|c| c - b'0').collect();
    let cols = top_digits.len();
    let rows = right_digits.len();

    let mut grid = Vec::with_capacity(rows);
    for &rd in &right_digits {
        let mut row_cells = Vec::with_capacity(cols);
        for &td in &top_digits {
            let prod = td * rd;
            row_cells.push(LatticeCell {
                tens: prod / 10,
                ones: prod % 10,
            });
        }
        grid.push(row_cells);
    }

    let diag_count = cols + rows;
    let mut diag_raw_sums = vec![0u32; diag_count];
    for r in 0..rows {
        for c in 0..cols {
            let base = (cols - 1 - c) + (rows - 1 - r);
            diag_raw_sums[base] += grid[r][c].ones as u32;
            diag_raw_sums[base + 1] += grid[r][c].tens as u32;
        }
    }

    let mut diag_carries_in = vec![0u32; diag_count];
    let mut diag_digits_out = vec![0u8; diag_count];
    let mut carry = 0u32;
    for k in 0..diag_count {
        diag_carries_in[k] = carry;
        let total = diag_raw_sums[k] + carry;
        diag_digits_out[k] = (total % 10) as u8;
        carry = total / 10;
    }

    let mut digits_msb: Vec<u8> = diag_digits_out.iter().copied().rev().collect();
    while digits_msb.len() > 1 && digits_msb[0] == 0 {
        digits_msb.remove(0);
    }
    let abs_prod_str: String = digits_msb.iter().map(|d| (b'0' + *d) as char).collect();
    let final_product = if neg && abs_prod_str != "0" {
        format!("-{abs_prod_str}")
    } else {
        abs_prod_str
    };

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Buat kotak kisi {cols} kolom ({abs_a_str}) × {rows} baris ({abs_b_str}), belah diagonal (kiri atas = puluhan, kanan bawah = satuan)."),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: format!(r"{cols}\times {rows}\;\text{{kotak}}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Isi seluruh {} kotak dengan hasil kali setiap pasangan digit.", rows * cols),
            left_latex: r"\text{Kotak kisi}".into(),
            right_latex: format!(r"{}\;\text{{hasil kali digit}}", rows * cols),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Jumlahkan setiap jalur diagonal dari kanan bawah ke kiri atas sambil membawa simpanan.".into(),
            left_latex: r"\text{Diagonal (kanan}\to\text{kiri)}".into(),
            right_latex: diag_raw_sums
                .iter()
                .map(|v| v.to_string())
                .collect::<Vec<_>>()
                .join(", "),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Baca digit hasil dari kiri atas turun ke kanan bawah: {final_product}."),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: final_product.clone(),
            sub_steps: Vec::new(),
        },
    ];

    let trace = LatticeMulVisualTrace {
        negative: neg,
        top_digits,
        right_digits,
        grid,
        diag_raw_sums,
        diag_carries_in,
        diag_digits_out,
        final_product,
    };

    Ok((trace, steps))
}

pub fn eval_lattice_call_str(
    raw: &str,
) -> Result<(String, String, String, String, String, LatticeMulVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = strip_call(s.trim(), &["kisi", "lattice"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format kisi: kisi(24, 37) atau pilih metode Kisi pada 24 * 37".into(),
        )
    })?;
    let parts: Vec<&str> = inner
        .split([',', '*', '×'])
        .map(|p| p.trim())
        .filter(|p| !p.is_empty())
        .collect();
    if parts.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Format kisi butuh 2 bilangan bulat, contoh: kisi(24, 37)".into(),
        ));
    }
    let a = IBig::from_str_radix(parts[0], 10)
        .map_err(|_| MathError::InvalidStepInput(format!("Bilangan bulat tidak valid: `{}`", parts[0])))?;
    let b = IBig::from_str_radix(parts[1], 10)
        .map_err(|_| MathError::InvalidStepInput(format!("Bilangan bulat tidak valid: `{}`", parts[1])))?;
    let (trace, steps) = generate_lattice_mul_trace(&a, &b)?;
    let prod = trace.final_product.clone();
    Ok((
        "mul_lattice".into(),
        "Perkalian Kotak / Metode Kisi (Lattice)".into(),
        format!(r"{a} \times {b}"),
        prod.clone(),
        prod,
        trace,
        steps,
    ))
}

// ============================================================================
// 4. Diagram Lingkaran SD (Exact Fraction, Percent 100%, Degrees 360°)
// ============================================================================

pub fn eval_pie_chart_str(
    raw: &str,
) -> Result<(String, String, String, String, String, PieChartVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = strip_call(s.trim(), &["diagram", "pie", "lingkaran"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format diagram: diagram(Matematika:12, IPA:8, Bahasa:10, Seni:6)".into(),
        )
    })?;
    let entries: Vec<&str> = inner.split(',').map(|p| p.trim()).filter(|p| !p.is_empty()).collect();
    if entries.len() < 2 {
        return Err(MathError::InvalidStepInput(
            "Diagram lingkaran butuh minimal 2 kategori, contoh: diagram(Apel:15, Jeruk:25, Mangga:10)".into(),
        ));
    }
    if entries.len() > 12 {
        return Err(MathError::ResourceLimitExceeded(
            "Maksimal 12 kategori agar diagram lingkaran tetap rapi terbaca.".into(),
        ));
    }

    let mut parsed_items: Vec<(String, RBig)> = Vec::with_capacity(entries.len());
    let mut total = RBig::ZERO;
    for (idx, ent) in entries.iter().enumerate() {
        let (label, val_str) = if let Some((l, v)) = ent.split_once(':') {
            (l.trim().to_string(), v.trim())
        } else if let Some((l, v)) = ent.split_once('=') {
            (l.trim().to_string(), v.trim())
        } else {
            (format!("Bagian {}", idx + 1), *ent)
        };
        let label = if label.is_empty() {
            format!("Bagian {}", idx + 1)
        } else {
            label
        };
        let val = parse_rbig_literal(val_str)?;
        if val <= RBig::ZERO {
            return Err(MathError::InvalidStepInput(format!(
                "Nilai kategori `{label}` harus lebih dari 0"
            )));
        }
        total += &val;
        parsed_items.push((label, val));
    }

    let hundred = RBig::from(100u32);
    let full_deg = RBig::from(360u32);
    let mut slices = Vec::with_capacity(parsed_items.len());
    let mut cursor_deg = 0.0f64;

    for (label, val) in &parsed_items {
        let frac = val / &total;
        let pct = &frac * &hundred;
        let deg = &frac * &full_deg;
        let deg_f64 = rbig_to_f64(&deg);
        let start_deg = cursor_deg;
        cursor_deg += deg_f64;
        slices.push(PieSliceItem {
            label: label.clone(),
            value_str: fmt_rbig_decimal_or_frac(val),
            value_f64: rbig_to_f64(val),
            fraction_str: fmt_rbig(&frac),
            percent_str: format!("{}%", fmt_rbig_decimal_or_frac(&pct)),
            percent_f64: rbig_to_f64(&pct),
            angle_deg_str: format!("{}°", fmt_rbig_decimal_or_frac(&deg)),
            angle_deg_f64: deg_f64,
            start_deg,
            end_deg: cursor_deg.min(360.0),
        });
    }

    let total_s = fmt_rbig_decimal_or_frac(&total);
    let sum_terms = parsed_items
        .iter()
        .map(|(_, v)| fmt_rbig_decimal_or_frac(v))
        .collect::<Vec<_>>()
        .join(" + ");

    let first = &slices[0];
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Jumlahkan seluruh data ({} kategori) untuk mencari total keseluruhan.", slices.len()),
            left_latex: r"\text{Total}".into(),
            right_latex: format!("{sum_terms} = {total_s}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Hitung persen tiap bagian = (nilai ÷ {total_s}) × 100%. Contoh {}: {} = {}.", first.label, first.fraction_str, first.percent_str),
            left_latex: r"\text{Persen}".into(),
            right_latex: format!(r"\frac{{\text{{bagian}}}}{{{total_s}}} \times 100\%"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Hitung sudut pusat tiap bagian = (nilai ÷ {total_s}) × 360°. Contoh {}: {}.", first.label, first.angle_deg_str),
            left_latex: r"\text{Sudut}".into(),
            right_latex: format!(r"\frac{{\text{{bagian}}}}{{{total_s}}} \times 360^\circ"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Diagram lingkaran selesai dengan {} juring tepat berjumlah 100% dan 360°.", slices.len()),
            left_latex: r"\text{Total}".into(),
            right_latex: format!(r"{total_s}\;(100\% = 360^\circ)"),
            sub_steps: Vec::new(),
        },
    ];

    let visual = PieChartVisualTrace {
        total_str: total_s.clone(),
        total_f64: rbig_to_f64(&total),
        slices: slices.clone(),
    };

    let summary = format!("Total = {total_s} ({} kategori, 360°)", slices.len());
    let summary_latex = format!(r"\text{{Total}} = {total_s}\;(360^\circ)");
    Ok((
        "elem_pie_chart".into(),
        "Diagram Lingkaran (Persen & Derajat SD)".into(),
        format!(r"\text{{diagram}}({}\;\text{{kategori}})", slices.len()),
        summary,
        summary_latex,
        visual,
        steps,
    ))
}
