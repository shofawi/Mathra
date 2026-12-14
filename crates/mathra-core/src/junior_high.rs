//! Junior high (SMP) exact visual calculation methods:
//!   1. Set operations and 2/3-circle Venn diagrams (`venn` / `himpunan`)
//!   2. 2D geometric transformations (`translasi`, `refleksi`, `rotasi`, `dilatasi`)
//!   3. Circle central/inscribed angles and triangle similarity (`sudutlingkaran`, `sebangun`)

use std::cmp::Ordering;
use std::collections::BTreeSet;

use dashu::base::Abs;
use dashu::integer::{IBig, UBig};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::expr::sanitize_latex_decorations;
use crate::steps::{LinearStep, LinearStepKind};

// ============================================================================
// Structured visual trace types (Rust -> IPC -> Frontend SVG)
// ============================================================================

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VennVisualTrace {
    pub set_count: u8,
    pub label_a: String,
    pub label_b: String,
    pub label_c: Option<String>,
    pub has_universe: bool,
    pub elements_a: Vec<String>,
    pub elements_b: Vec<String>,
    pub elements_c: Vec<String>,
    pub only_a: Vec<String>,
    pub only_b: Vec<String>,
    pub only_c: Vec<String>,
    pub ab_only: Vec<String>,
    pub ac_only: Vec<String>,
    pub bc_only: Vec<String>,
    pub abc_all: Vec<String>,
    pub outside: Vec<String>,
    pub union_all: Vec<String>,
    pub inter_ab: Vec<String>,
    pub diff_ab: Vec<String>,
    pub diff_ba: Vec<String>,
    pub sym_diff_ab: Vec<String>,
    pub inclusion_exclusion_note: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct GeoTransformVisualTrace {
    /// `"translasi"` | `"refleksi"` | `"rotasi"` | `"dilatasi"`
    pub transform_kind: String,
    pub rule_label: String,
    pub ax_str: String,
    pub ay_str: String,
    pub ax_f64: f64,
    pub ay_f64: f64,
    pub bx_str: String,
    pub by_str: String,
    pub bx_f64: f64,
    pub by_f64: f64,
    pub center_x: f64,
    pub center_y: f64,
    pub param_label: String,
    /// Optional mirror line descriptor: `"x"`, `"y"`, `"y=x"`, `"y=-x"`, `"origin"`, `"x=h"`, `"y=k"`
    pub mirror_axis: Option<String>,
    pub mirror_const: Option<f64>,
    pub angle_deg: Option<f64>,
    pub scale_k: Option<f64>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CircleSimilarityVisualTrace {
    /// `"circle_angle"` | `"similarity"`
    pub mode: String,
    pub primary_label: String,
    pub primary_value: String,
    pub secondary_label: String,
    pub secondary_value: String,
    pub extra_label: String,
    pub extra_value: String,
    /// Circle mode degrees
    pub central_deg: Option<f64>,
    pub inscribed_deg: Option<f64>,
    pub opposite_deg: Option<f64>,
    /// Similarity mode sides (a1 -> a2, b1 -> b2) and scale factor k
    pub side_a1: Option<f64>,
    pub side_a2: Option<f64>,
    pub side_b1: Option<f64>,
    pub side_b2: Option<f64>,
    pub scale_str: Option<String>,
    pub area_ratio_str: Option<String>,
}

// ============================================================================
// Exact rational & string helpers
// ============================================================================

fn fmt_rbig(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
}

fn fmt_rbig_clean(r: &RBig) -> String {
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
    let dp = p2.max(p5);
    if d.is_one() && dp <= 6 {
        let scale = IBig::from(10u8).pow(dp as usize);
        let scaled = (r * RBig::from(scale)).numerator().clone();
        let neg = scaled < IBig::ZERO;
        let abs_s = scaled.abs().to_string();
        let dp_u = dp as usize;
        let formatted = if abs_s.len() <= dp_u {
            format!("0.{}{abs_s}", "0".repeat(dp_u - abs_s.len()))
        } else {
            let split = abs_s.len() - dp_u;
            format!("{}.{}", &abs_s[..split], &abs_s[split..])
        };
        let trimmed = formatted.trim_end_matches('0').trim_end_matches('.');
        if neg { format!("-{trimmed}") } else { trimmed.to_string() }
    } else {
        fmt_rbig(r)
    }
}

fn rbig_to_f64(r: &RBig) -> f64 {
    let n: f64 = r.numerator().to_string().parse().unwrap_or(0.0);
    let d: f64 = r.denominator().to_string().parse().unwrap_or(1.0);
    if d == 0.0 { 0.0 } else { n / d }
}

fn parse_rbig_lit(raw: &str) -> Result<RBig, MathError> {
    let s = raw.trim().replace(' ', "");
    if s.is_empty() {
        return Err(MathError::InvalidStepInput("Angka kosong".into()));
    }
    if let Some((num_s, den_s)) = s.split_once('/') {
        let n = parse_rbig_lit(num_s)?;
        let d = parse_rbig_lit(den_s)?;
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
    if let Some((ip, fp)) = body.split_once('.') {
        if !ip.chars().all(|c| c.is_ascii_digit())
            || !fp.chars().all(|c| c.is_ascii_digit())
            || (ip.is_empty() && fp.is_empty())
        {
            return Err(MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")));
        }
        let digits = format!("{}{}", if ip.is_empty() { "0" } else { ip }, fp);
        let num = IBig::from_str_radix(&digits, 10)
            .map_err(|_| MathError::InvalidStepInput(format!("Angka tidak valid: `{raw}`")))?;
        let den = UBig::from(10u8).pow(fp.len());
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
fn match_call(raw: &str, prefixes: &[&str]) -> bool {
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

fn split_top_level_commas(input: &str) -> Vec<String> {
    let mut out = Vec::new();
    let mut cur = String::new();
    let mut depth_paren = 0i32;
    let mut depth_brace = 0i32;
    let mut depth_brack = 0i32;
    for ch in input.chars() {
        match ch {
            '(' => {
                depth_paren += 1;
                cur.push(ch);
            }
            ')' => {
                depth_paren -= 1;
                cur.push(ch);
            }
            '{' => {
                depth_brace += 1;
                cur.push(ch);
            }
            '}' => {
                depth_brace -= 1;
                cur.push(ch);
            }
            '[' => {
                depth_brack += 1;
                cur.push(ch);
            }
            ']' => {
                depth_brack -= 1;
                cur.push(ch);
            }
            ',' if depth_paren == 0 && depth_brace == 0 && depth_brack == 0 => {
                let t = cur.trim().to_string();
                if !t.is_empty() {
                    out.push(t);
                }
                cur.clear();
            }
            _ => cur.push(ch),
        }
    }
    let t = cur.trim().to_string();
    if !t.is_empty() {
        out.push(t);
    }
    out
}

fn sort_elements_natural(set: &BTreeSet<String>) -> Vec<String> {
    let mut v: Vec<String> = set.iter().cloned().collect();
    v.sort_by(|a, b| match (a.parse::<i64>(), b.parse::<i64>()) {
        (Ok(na), Ok(nb)) => na.cmp(&nb),
        (Ok(_), Err(_)) => Ordering::Less,
        (Err(_), Ok(_)) => Ordering::Greater,
        (Err(_), Err(_)) => a.cmp(b),
    });
    v
}

fn fmt_set_brace(items: &[String]) -> String {
    if items.is_empty() {
        "∅".into()
    } else {
        format!("{{{}}}", items.join(", "))
    }
}

fn fmt_set_latex(items: &[String]) -> String {
    if items.is_empty() {
        r"\varnothing".into()
    } else {
        format!(r"\{{{}\}}", items.join(", "))
    }
}

fn parse_point_pair(raw: &str) -> Result<(RBig, RBig), MathError> {
    let t = raw.trim();
    let inner = t
        .strip_prefix('(')
        .and_then(|s| s.strip_suffix(')'))
        .unwrap_or(t);
    let parts = split_top_level_commas(inner);
    if parts.len() != 2 {
        return Err(MathError::InvalidStepInput(format!(
            "Koordinat harus berbentuk (x, y), diterima `{raw}`"
        )));
    }
    Ok((parse_rbig_lit(&parts[0])?, parse_rbig_lit(&parts[1])?))
}

// ============================================================================
// Zero-allocation detectors
// ============================================================================

#[must_use]
pub fn is_venn_expr_str(raw: &str) -> bool {
    match_call(raw, &["himpunan", "venn"])
}

#[must_use]
pub fn is_geo_transform_expr_str(raw: &str) -> bool {
    match_call(raw, &["translasi", "refleksi", "rotasi", "dilatasi"])
}

#[must_use]
pub fn is_circle_similarity_expr_str(raw: &str) -> bool {
    match_call(raw, &["sudutlingkaran", "sebangun"])
}

#[must_use]
pub fn is_junior_high_direct_expr_str(raw: &str) -> bool {
    if !raw.contains('(') {
        return false;
    }
    match_call(
        raw,
        &[
            "himpunan",
            "venn",
            "translasi",
            "refleksi",
            "rotasi",
            "dilatasi",
            "sudutlingkaran",
            "sebangun",
        ],
    )
}

// ============================================================================
// 1. Himpunan & Diagram Venn (2 atau 3 himpunan + semesta S opsional)
// ============================================================================

fn parse_named_set(entry: &str, default_name: &str) -> Result<(String, BTreeSet<String>), MathError> {
    let (name, body_raw) = if let Some((l, r)) = entry.split_once('=') {
        let n = l.trim();
        (if n.is_empty() { default_name.to_string() } else { n.to_string() }, r.trim())
    } else {
        (default_name.to_string(), entry.trim())
    };
    let stripped = body_raw
        .strip_prefix('{')
        .and_then(|s| s.strip_suffix('}'))
        .or_else(|| body_raw.strip_prefix('[').and_then(|s| s.strip_suffix(']')))
        .ok_or_else(|| {
            MathError::InvalidStepInput(format!(
                "Anggota himpunan `{name}` harus diapit kurung kurawal `{{...}}`"
            ))
        })?;
    let mut set = BTreeSet::new();
    for item in stripped.split(',').map(|s| s.trim()).filter(|s| !s.is_empty()) {
        if set.len() >= 30 {
            return Err(MathError::ResourceLimitExceeded(
                "Maksimal 30 anggota per himpunan agar diagram Venn tetap terbaca.".into(),
            ));
        }
        set.insert(item.to_string());
    }
    Ok((name, set))
}

pub fn eval_venn_str(
    raw: &str,
) -> Result<(String, String, String, String, String, VennVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let inner = fast_call_inner(s.trim(), &["himpunan", "venn"]).ok_or_else(|| {
        MathError::InvalidStepInput(
            "Format himpunan: himpunan(A={1,2,3,4}, B={3,4,5,6}) atau venn(S={1..6}, A={...}, B={...})".into(),
        )
    })?;
    let parts = split_top_level_commas(inner);
    if parts.len() < 2 || parts.len() > 4 {
        return Err(MathError::InvalidStepInput(
            "Himpunan menerima 2 atau 3 himpunan (opsional semesta S di awal).".into(),
        ));
    }

    let mut universe: Option<BTreeSet<String>> = None;
    let mut named_sets: Vec<(String, BTreeSet<String>)> = Vec::new();
    let default_names = ["A", "B", "C", "D"];
    for (idx, part) in parts.iter().enumerate() {
        let (name, set) = parse_named_set(part, default_names[idx.min(3)])?;
        if (name.eq_ignore_ascii_case("S") || name.eq_ignore_ascii_case("U")) && universe.is_none() {
            universe = Some(set);
        } else {
            named_sets.push((name, set));
        }
    }
    if named_sets.len() < 2 || named_sets.len() > 3 {
        return Err(MathError::InvalidStepInput(
            "Diagram Venn memerlukan 2 atau 3 himpunan (misal A dan B, atau A, B, dan C).".into(),
        ));
    }

    let (label_a, set_a) = named_sets[0].clone();
    let (label_b, set_b) = named_sets[1].clone();
    let (label_c, set_c) = if named_sets.len() == 3 {
        (Some(named_sets[2].0.clone()), named_sets[2].1.clone())
    } else {
        (None, BTreeSet::new())
    };
    let set_count: u8 = if label_c.is_some() { 3 } else { 2 };

    let union_all_set: BTreeSet<String> = set_a.union(&set_b).cloned().collect::<BTreeSet<_>>()
        .union(&set_c)
        .cloned()
        .collect();
    let inter_ab_set: BTreeSet<String> = set_a.intersection(&set_b).cloned().collect();
    let inter_ac_set: BTreeSet<String> = set_a.intersection(&set_c).cloned().collect();
    let inter_bc_set: BTreeSet<String> = set_b.intersection(&set_c).cloned().collect();
    let abc_all_set: BTreeSet<String> = inter_ab_set.intersection(&set_c).cloned().collect();

    let only_a_set: BTreeSet<String> = set_a
        .iter()
        .filter(|x| !set_b.contains(*x) && !set_c.contains(*x))
        .cloned()
        .collect();
    let only_b_set: BTreeSet<String> = set_b
        .iter()
        .filter(|x| !set_a.contains(*x) && !set_c.contains(*x))
        .cloned()
        .collect();
    let only_c_set: BTreeSet<String> = set_c
        .iter()
        .filter(|x| !set_a.contains(*x) && !set_b.contains(*x))
        .cloned()
        .collect();

    let ab_only_set: BTreeSet<String> = inter_ab_set
        .iter()
        .filter(|x| !set_c.contains(*x))
        .cloned()
        .collect();
    let ac_only_set: BTreeSet<String> = inter_ac_set
        .iter()
        .filter(|x| !set_b.contains(*x))
        .cloned()
        .collect();
    let bc_only_set: BTreeSet<String> = inter_bc_set
        .iter()
        .filter(|x| !set_a.contains(*x))
        .cloned()
        .collect();

    let diff_ab_set: BTreeSet<String> = set_a.difference(&set_b).cloned().collect();
    let diff_ba_set: BTreeSet<String> = set_b.difference(&set_a).cloned().collect();
    let sym_diff_set: BTreeSet<String> = set_a.symmetric_difference(&set_b).cloned().collect();

    let has_universe = universe.is_some();
    let outside_set: BTreeSet<String> = match &universe {
        Some(u) => u.difference(&union_all_set).cloned().collect(),
        None => BTreeSet::new(),
    };

    let only_a = sort_elements_natural(&only_a_set);
    let only_b = sort_elements_natural(&only_b_set);
    let only_c = sort_elements_natural(&only_c_set);
    let ab_only = sort_elements_natural(&ab_only_set);
    let ac_only = sort_elements_natural(&ac_only_set);
    let bc_only = sort_elements_natural(&bc_only_set);
    let abc_all = sort_elements_natural(&abc_all_set);
    let outside = sort_elements_natural(&outside_set);
    let union_all = sort_elements_natural(&union_all_set);
    let inter_ab = sort_elements_natural(&inter_ab_set);
    let diff_ab = sort_elements_natural(&diff_ab_set);
    let diff_ba = sort_elements_natural(&diff_ba_set);
    let sym_diff_ab = sort_elements_natural(&sym_diff_set);

    let inc_exc_note = if set_count == 2 {
        format!(
            "|{label_a} ∪ {label_b}| = {} + {} - {} = {}",
            set_a.len(),
            set_b.len(),
            inter_ab.len(),
            union_all.len()
        )
    } else {
        let lc = label_c.as_deref().unwrap_or("C");
        format!(
            "|{label_a} ∪ {label_b} ∪ {lc}| = {} + {} + {} - {} - {} - {} + {} = {}",
            set_a.len(),
            set_b.len(),
            set_c.len(),
            inter_ab.len(),
            inter_ac_set.len(),
            inter_bc_set.len(),
            abc_all.len(),
            union_all.len()
        )
    };

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Identifikasi anggota tiap himpunan: |{label_a}| = {}, |{label_b}| = {}{}.",
                set_a.len(),
                set_b.len(),
                if let Some(lc) = &label_c { format!(", |{lc}| = {}", set_c.len()) } else { String::new() }
            ),
            left_latex: format!(r"{label_a} = {}", fmt_set_latex(&sort_elements_natural(&set_a))),
            right_latex: format!(r"{label_b} = {}", fmt_set_latex(&sort_elements_natural(&set_b))),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Irisan (anggota bersama) {label_a} ∩ {label_b} = {}.", fmt_set_brace(&inter_ab)),
            left_latex: format!(r"{label_a} \cap {label_b}"),
            right_latex: fmt_set_latex(&inter_ab),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Selisih: {label_a} - {label_b} = {}, {label_b} - {label_a} = {}.", fmt_set_brace(&diff_ab), fmt_set_brace(&diff_ba)),
            left_latex: format!(r"{label_a} - {label_b} = {}", fmt_set_latex(&diff_ab)),
            right_latex: format!(r"{label_b} - {label_a} = {}", fmt_set_latex(&diff_ba)),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Gabungan keseluruhan = {} ({inc_exc_note}).", fmt_set_brace(&union_all)),
            left_latex: if let Some(lc) = &label_c {
                format!(r"{label_a} \cup {label_b} \cup {lc}")
            } else {
                format!(r"{label_a} \cup {label_b}")
            },
            right_latex: fmt_set_latex(&union_all),
            sub_steps: Vec::new(),
        },
    ];

    let visual = VennVisualTrace {
        set_count,
        label_a: label_a.clone(),
        label_b: label_b.clone(),
        label_c: label_c.clone(),
        has_universe,
        elements_a: sort_elements_natural(&set_a),
        elements_b: sort_elements_natural(&set_b),
        elements_c: sort_elements_natural(&set_c),
        only_a,
        only_b,
        only_c,
        ab_only,
        ac_only,
        bc_only,
        abc_all,
        outside,
        union_all: union_all.clone(),
        inter_ab: inter_ab.clone(),
        diff_ab,
        diff_ba,
        sym_diff_ab,
        inclusion_exclusion_note: inc_exc_note,
    };

    let display = format!(
        "{label_a}∩{label_b} = {}, Gabungan = {} ({} anggota)",
        fmt_set_brace(&inter_ab),
        fmt_set_brace(&union_all),
        union_all.len()
    );
    let summary_latex = format!(
        r"{label_a}\cap {label_b} = {},\;\; |{}\cup {}| = {}",
        fmt_set_latex(&inter_ab),
        label_a,
        label_b,
        union_all.len()
    );

    Ok((
        "smp_venn".into(),
        format!("Himpunan & Diagram Venn {set_count}-Lingkaran (SMP)"),
        format!(r"\text{{Venn}}({label_a}, {label_b}{})", label_c.as_ref().map(|c| format!(", {c}")).unwrap_or_default()),
        display,
        summary_latex,
        visual,
        steps,
    ))
}

// ============================================================================
// 2. Transformasi Geometri 2D (Translasi, Refleksi, Rotasi, Dilatasi)
// ============================================================================

pub fn eval_geo_transform_str(
    raw: &str,
) -> Result<(String, String, String, String, String, GeoTransformVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let trimmed = s.trim();

    // A. Translasi: translasi((x, y), (dx, dy))
    if let Some(inner) = fast_call_inner(trimmed, &["translasi"]) {
        let parts = split_top_level_commas(inner);
        let (ax, ay, dx, dy) = if parts.len() == 2 {
            let (x, y) = parse_point_pair(&parts[0])?;
            let (tx, ty) = parse_point_pair(&parts[1])?;
            (x, y, tx, ty)
        } else if parts.len() == 4 {
            (
                parse_rbig_lit(&parts[0])?,
                parse_rbig_lit(&parts[1])?,
                parse_rbig_lit(&parts[2])?,
                parse_rbig_lit(&parts[3])?,
            )
        } else {
            return Err(MathError::InvalidStepInput(
                "Format translasi: translasi((2, 3), (4, -1))".into(),
            ));
        };
        let bx = &ax + &dx;
        let by = &ay + &dy;

        let ax_s = fmt_rbig_clean(&ax);
        let ay_s = fmt_rbig_clean(&ay);
        let dx_s = fmt_rbig_clean(&dx);
        let dy_s = fmt_rbig_clean(&dy);
        let bx_s = fmt_rbig_clean(&bx);
        let by_s = fmt_rbig_clean(&by);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Titik asal A({ax_s}, {ay_s}) digeser oleh vektor translasi T({dx_s}, {dy_s})."),
                left_latex: format!(r"A({ax_s}, {ay_s})"),
                right_latex: format!(r"T = \begin{{pmatrix}}{dx_s}\\{dy_s}\end{{pmatrix}}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Jumlahkan masing-masing koordinat: x' = x + a dan y' = y + b.".into(),
                left_latex: format!(r"x' = {ax_s} + ({dx_s}) = {bx_s}"),
                right_latex: format!(r"y' = {ay_s} + ({dy_s}) = {by_s}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Bayangan hasil translasi adalah A'({bx_s}, {by_s})."),
                left_latex: r"A'".into(),
                right_latex: format!(r"({bx_s}, {by_s})"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = GeoTransformVisualTrace {
            transform_kind: "translasi".into(),
            rule_label: "(x, y) → (x + a, y + b)".into(),
            ax_str: ax_s.clone(),
            ay_str: ay_s.clone(),
            ax_f64: rbig_to_f64(&ax),
            ay_f64: rbig_to_f64(&ay),
            bx_str: bx_s.clone(),
            by_str: by_s.clone(),
            bx_f64: rbig_to_f64(&bx),
            by_f64: rbig_to_f64(&by),
            center_x: 0.0,
            center_y: 0.0,
            param_label: format!("T({dx_s}, {dy_s})"),
            mirror_axis: None,
            mirror_const: None,
            angle_deg: None,
            scale_k: None,
        };

        return Ok((
            "smp_geo_transform".into(),
            "Transformasi Geometri: Translasi (SMP)".into(),
            format!(r"\text{{translasi}}(({ax_s},{ay_s}), ({dx_s},{dy_s}))"),
            format!("A'({bx_s}, {by_s})"),
            format!(r"A'({bx_s}, {by_s})"),
            visual,
            steps,
        ));
    }

    // B. Refleksi: refleksi((x, y), x | y | y=x | y=-x | O | x=h | y=k)
    if let Some(inner) = fast_call_inner(trimmed, &["refleksi"]) {
        let parts = split_top_level_commas(inner);
        if parts.len() != 2 {
            return Err(MathError::InvalidStepInput(
                "Format refleksi: refleksi((3, 4), x), refleksi((3, 4), y=x), atau refleksi((3, 4), x=5)".into(),
            ));
        }
        let (ax, ay) = parse_point_pair(&parts[0])?;
        let axis_raw = parts[1].trim().to_ascii_lowercase().replace(' ', "");
        let two = RBig::from(2i64);

        let (bx, by, rule, param_lbl, mirror_axis, mirror_const) = if axis_raw == "x" || axis_raw == "sumbux" || axis_raw == "y=0" {
            (ax.clone(), -&ay, "(x, y) → (x, -y)".to_string(), "Sumbu-X".to_string(), "x".to_string(), None)
        } else if axis_raw == "y" || axis_raw == "sumbuy" || axis_raw == "x=0" {
            (-&ax, ay.clone(), "(x, y) → (-x, y)".to_string(), "Sumbu-Y".to_string(), "y".to_string(), None)
        } else if axis_raw == "y=x" || axis_raw == "x=y" {
            (ay.clone(), ax.clone(), "(x, y) → (y, x)".to_string(), "Garis y = x".to_string(), "y=x".to_string(), None)
        } else if axis_raw == "y=-x" || axis_raw == "x=-y" {
            (-&ay, -&ax, "(x, y) → (-y, -x)".to_string(), "Garis y = -x".to_string(), "y=-x".to_string(), None)
        } else if axis_raw == "o" || axis_raw == "(0,0)" || axis_raw == "asal" {
            (-&ax, -&ay, "(x, y) → (-x, -y)".to_string(), "Titik Asal O(0,0)".to_string(), "origin".to_string(), None)
        } else if let Some(h_str) = axis_raw.strip_prefix("x=") {
            let h = parse_rbig_lit(h_str)?;
            let h_s = fmt_rbig_clean(&h);
            (&two * &h - &ax, ay.clone(), format!("(x, y) → (2({h_s}) - x, y)"), format!("Garis x = {h_s}"), "x=h".to_string(), Some(rbig_to_f64(&h)))
        } else if let Some(k_str) = axis_raw.strip_prefix("y=") {
            let k = parse_rbig_lit(k_str)?;
            let k_s = fmt_rbig_clean(&k);
            (ax.clone(), &two * &k - &ay, format!("(x, y) → (x, 2({k_s}) - y)"), format!("Garis y = {k_s}"), "y=k".to_string(), Some(rbig_to_f64(&k)))
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "Sumbu cermin `{}` tidak dikenal. Gunakan x, y, y=x, y=-x, O, x=h, atau y=k.",
                parts[1]
            )));
        };

        let ax_s = fmt_rbig_clean(&ax);
        let ay_s = fmt_rbig_clean(&ay);
        let bx_s = fmt_rbig_clean(&bx);
        let by_s = fmt_rbig_clean(&by);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Cerminkan titik A({ax_s}, {ay_s}) terhadap {param_lbl}."),
                left_latex: format!(r"A({ax_s}, {ay_s})"),
                right_latex: format!(r"\text{{Cermin: {param_lbl}}}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Terapkan aturan pencerminan {rule}."),
                left_latex: format!(r"x' = {bx_s}"),
                right_latex: format!(r"y' = {by_s}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Bayangan refleksi berada di A'({bx_s}, {by_s}) dengan jarak tegak lurus sama ke cermin."),
                left_latex: r"A'".into(),
                right_latex: format!(r"({bx_s}, {by_s})"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = GeoTransformVisualTrace {
            transform_kind: "refleksi".into(),
            rule_label: rule,
            ax_str: ax_s.clone(),
            ay_str: ay_s.clone(),
            ax_f64: rbig_to_f64(&ax),
            ay_f64: rbig_to_f64(&ay),
            bx_str: bx_s.clone(),
            by_str: by_s.clone(),
            bx_f64: rbig_to_f64(&bx),
            by_f64: rbig_to_f64(&by),
            center_x: 0.0,
            center_y: 0.0,
            param_label: param_lbl,
            mirror_axis: Some(mirror_axis),
            mirror_const,
            angle_deg: None,
            scale_k: None,
        };

        return Ok((
            "smp_geo_transform".into(),
            "Transformasi Geometri: Refleksi (SMP)".into(),
            format!(r"\text{{refleksi}}(({ax_s},{ay_s}), {})", parts[1].trim()),
            format!("A'({bx_s}, {by_s})"),
            format!(r"A'({bx_s}, {by_s})"),
            visual,
            steps,
        ));
    }

    // C. Rotasi: rotasi((x, y), angle_deg[, (cx, cy)])
    if let Some(inner) = fast_call_inner(trimmed, &["rotasi"]) {
        let parts = split_top_level_commas(inner);
        if parts.len() != 2 && parts.len() != 3 {
            return Err(MathError::InvalidStepInput(
                "Format rotasi: rotasi((3, 2), 90) atau rotasi((4, 2), 90, (1, 1))".into(),
            ));
        }
        let (ax, ay) = parse_point_pair(&parts[0])?;
        let ang_clean = parts[1].trim().trim_end_matches('°');
        let ang_r = parse_rbig_lit(ang_clean)?;
        let ang_f64 = rbig_to_f64(&ang_r);
        let (cx, cy) = if parts.len() == 3 {
            parse_point_pair(&parts[2])?
        } else {
            (RBig::ZERO, RBig::ZERO)
        };

        let dx = &ax - &cx;
        let dy = &ay - &cy;

        // Exact integer multiples of 90 degrees stay pure rational
        let (bx_s, by_s, bx_f, by_f, rule) = if ang_r.denominator().is_one() {
            let deg_i: i64 = ang_r.numerator().to_string().parse().unwrap_or(0);
            let norm = deg_i.rem_euclid(360);
            match norm {
                0 => {
                    let bx = ax.clone();
                    let by = ay.clone();
                    (fmt_rbig_clean(&bx), fmt_rbig_clean(&by), rbig_to_f64(&bx), rbig_to_f64(&by), "(x, y) → (x, y)".into())
                }
                90 => {
                    let bx = &cx - &dy;
                    let by = &cy + &dx;
                    (fmt_rbig_clean(&bx), fmt_rbig_clean(&by), rbig_to_f64(&bx), rbig_to_f64(&by), "(dx, dy) → (-dy, dx)".into())
                }
                180 => {
                    let bx = &cx - &dx;
                    let by = &cy - &dy;
                    (fmt_rbig_clean(&bx), fmt_rbig_clean(&by), rbig_to_f64(&bx), rbig_to_f64(&by), "(dx, dy) → (-dx, -dy)".into())
                }
                270 => {
                    let bx = &cx + &dy;
                    let by = &cy - &dx;
                    (fmt_rbig_clean(&bx), fmt_rbig_clean(&by), rbig_to_f64(&bx), rbig_to_f64(&by), "(dx, dy) → (dy, -dx)".into())
                }
                _ => {
                    let rad = ang_f64.to_radians();
                    let (s_v, c_v) = rad.sin_cos();
                    let bx = rbig_to_f64(&cx) + rbig_to_f64(&dx) * c_v - rbig_to_f64(&dy) * s_v;
                    let by = rbig_to_f64(&cy) + rbig_to_f64(&dx) * s_v + rbig_to_f64(&dy) * c_v;
                    (format!("{bx:.3}").trim_end_matches('0').trim_end_matches('.').to_string(),
                     format!("{by:.3}").trim_end_matches('0').trim_end_matches('.').to_string(),
                     bx, by, "Matriks rotasi [cos θ, -sin θ; sin θ, cos θ]".into())
                }
            }
        } else {
            let rad = ang_f64.to_radians();
            let (s_v, c_v) = rad.sin_cos();
            let bx = rbig_to_f64(&cx) + rbig_to_f64(&dx) * c_v - rbig_to_f64(&dy) * s_v;
            let by = rbig_to_f64(&cy) + rbig_to_f64(&dx) * s_v + rbig_to_f64(&dy) * c_v;
            (format!("{bx:.3}").trim_end_matches('0').trim_end_matches('.').to_string(),
             format!("{by:.3}").trim_end_matches('0').trim_end_matches('.').to_string(),
             bx, by, "Matriks rotasi [cos θ, -sin θ; sin θ, cos θ]".into())
        };

        let ax_s = fmt_rbig_clean(&ax);
        let ay_s = fmt_rbig_clean(&ay);
        let cx_s = fmt_rbig_clean(&cx);
        let cy_s = fmt_rbig_clean(&cy);
        let ang_s = fmt_rbig_clean(&ang_r);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Putar titik A({ax_s}, {ay_s}) sebesar {ang_s}° terhadap pusat P({cx_s}, {cy_s})."),
                left_latex: format!(r"A({ax_s}, {ay_s})"),
                right_latex: format!(r"R[P({cx_s},{cy_s}),\; {ang_s}^\circ]"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Gunakan aturan rotasi {rule} dari selisih pusat dx = {}, dy = {}.", fmt_rbig_clean(&dx), fmt_rbig_clean(&dy)),
                left_latex: format!(r"x' = {bx_s}"),
                right_latex: format!(r"y' = {by_s}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Bayangan hasil rotasi adalah A'({bx_s}, {by_s})."),
                left_latex: r"A'".into(),
                right_latex: format!(r"({bx_s}, {by_s})"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = GeoTransformVisualTrace {
            transform_kind: "rotasi".into(),
            rule_label: rule,
            ax_str: ax_s.clone(),
            ay_str: ay_s.clone(),
            ax_f64: rbig_to_f64(&ax),
            ay_f64: rbig_to_f64(&ay),
            bx_str: bx_s.clone(),
            by_str: by_s.clone(),
            bx_f64: bx_f,
            by_f64: by_f,
            center_x: rbig_to_f64(&cx),
            center_y: rbig_to_f64(&cy),
            param_label: format!("Rotasi {ang_s}° pusat ({cx_s},{cy_s})"),
            mirror_axis: None,
            mirror_const: None,
            angle_deg: Some(ang_f64),
            scale_k: None,
        };

        return Ok((
            "smp_geo_transform".into(),
            "Transformasi Geometri: Rotasi (SMP)".into(),
            format!(r"\text{{rotasi}}(({ax_s},{ay_s}), {ang_s}^\circ)"),
            format!("A'({bx_s}, {by_s})"),
            format!(r"A'({bx_s}, {by_s})"),
            visual,
            steps,
        ));
    }

    // D. Dilatasi: dilatasi((x, y), k[, (cx, cy)])
    if let Some(inner) = fast_call_inner(trimmed, &["dilatasi"]) {
        let parts = split_top_level_commas(inner);
        if parts.len() != 2 && parts.len() != 3 {
            return Err(MathError::InvalidStepInput(
                "Format dilatasi: dilatasi((2, -3), 3) atau dilatasi((3, 4), 2, (1, 1))".into(),
            ));
        }
        let (ax, ay) = parse_point_pair(&parts[0])?;
        let k = parse_rbig_lit(&parts[1])?;
        let (cx, cy) = if parts.len() == 3 {
            parse_point_pair(&parts[2])?
        } else {
            (RBig::ZERO, RBig::ZERO)
        };

        let bx = &cx + &k * (&ax - &cx);
        let by = &cy + &k * (&ay - &cy);

        let ax_s = fmt_rbig_clean(&ax);
        let ay_s = fmt_rbig_clean(&ay);
        let cx_s = fmt_rbig_clean(&cx);
        let cy_s = fmt_rbig_clean(&cy);
        let k_s = fmt_rbig_clean(&k);
        let bx_s = fmt_rbig_clean(&bx);
        let by_s = fmt_rbig_clean(&by);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Dilatasikan titik A({ax_s}, {ay_s}) dengan faktor skala k = {k_s} dan pusat P({cx_s}, {cy_s})."),
                left_latex: format!(r"A({ax_s}, {ay_s})"),
                right_latex: format!(r"D[P({cx_s},{cy_s}),\; k={k_s}]"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Hitung x' = px + k(x - px) dan y' = py + k(y - py).".into(),
                left_latex: format!(r"x' = {cx_s} + {k_s}({ax_s} - {cx_s}) = {bx_s}"),
                right_latex: format!(r"y' = {cy_s} + {k_s}({ay_s} - {cy_s}) = {by_s}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Bayangan dilatasi berada di A'({bx_s}, {by_s})."),
                left_latex: r"A'".into(),
                right_latex: format!(r"({bx_s}, {by_s})"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = GeoTransformVisualTrace {
            transform_kind: "dilatasi".into(),
            rule_label: "(x, y) → (px + k(x - px), py + k(y - py))".into(),
            ax_str: ax_s.clone(),
            ay_str: ay_s.clone(),
            ax_f64: rbig_to_f64(&ax),
            ay_f64: rbig_to_f64(&ay),
            bx_str: bx_s.clone(),
            by_str: by_s.clone(),
            bx_f64: rbig_to_f64(&bx),
            by_f64: rbig_to_f64(&by),
            center_x: rbig_to_f64(&cx),
            center_y: rbig_to_f64(&cy),
            param_label: format!("Skala k = {k_s} pusat ({cx_s},{cy_s})"),
            mirror_axis: None,
            mirror_const: None,
            angle_deg: None,
            scale_k: Some(rbig_to_f64(&k)),
        };

        return Ok((
            "smp_geo_transform".into(),
            "Transformasi Geometri: Dilatasi (SMP)".into(),
            format!(r"\text{{dilatasi}}(({ax_s},{ay_s}), k={k_s})"),
            format!("A'({bx_s}, {by_s})"),
            format!(r"A'({bx_s}, {by_s})"),
            visual,
            steps,
        ));
    }

    Err(MathError::InvalidStepInput(
        "Format transformasi tidak dikenal. Contoh: translasi((2,3),(4,-1)), refleksi((3,4),y=x), rotasi((3,2),90), dilatasi((2,-3),3)".into(),
    ))
}

// ============================================================================
// 3. Sudut Lingkaran & Kesebangunan Segitiga (SMP)
// ============================================================================

pub fn eval_circle_similarity_str(
    raw: &str,
) -> Result<(String, String, String, String, String, CircleSimilarityVisualTrace, Vec<LinearStep>), MathError> {
    let s = sanitize_latex_decorations(raw);
    let trimmed = s.trim();

    // A. Sudut pusat & sudut keliling lingkaran
    if let Some(inner) = fast_call_inner(trimmed, &["sudutlingkaran"]) {
        let clean = inner.trim();
        let (is_central, val_str) = if let Some((k, v)) = clean.split_once('=') {
            let kl = k.trim().to_ascii_lowercase();
            (kl.starts_with("pusat") || kl == "p" || kl == "o", v.trim())
        } else if let Some((k, v)) = clean.split_once(',') {
            let kl = k.trim().to_ascii_lowercase();
            (kl.starts_with("pusat") || kl == "p" || kl == "o", v.trim())
        } else {
            return Err(MathError::InvalidStepInput(
                "Format: sudutlingkaran(pusat=80) atau sudutlingkaran(keliling=35)".into(),
            ));
        };

        let deg_val = parse_rbig_lit(val_str.trim_end_matches('°'))?;
        let zero = RBig::ZERO;
        let two = RBig::from(2u32);
        let full_180 = RBig::from(180u32);
        let full_360 = RBig::from(360u32);

        let (central, inscribed) = if is_central {
            if deg_val <= zero || deg_val >= full_360 {
                return Err(MathError::InvalidStepInput("Sudut pusat harus antara 0° dan 360°.".into()));
            }
            (deg_val.clone(), &deg_val / &two)
        } else {
            if deg_val <= zero || deg_val >= full_180 {
                return Err(MathError::InvalidStepInput("Sudut keliling harus antara 0° dan 180°.".into()));
            }
            (&deg_val * &two, deg_val.clone())
        };
        let opposite = &full_180 - &inscribed;
        let reflex = &full_360 - &central;

        let c_s = fmt_rbig_clean(&central);
        let i_s = fmt_rbig_clean(&inscribed);
        let o_s = fmt_rbig_clean(&opposite);
        let r_s = fmt_rbig_clean(&reflex);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: if is_central {
                    format!("Diketahui sudut pusat ∠AOB = {c_s}° menghadap busur AB.")
                } else {
                    format!("Diketahui sudut keliling ∠ACB = {i_s}° menghadap busur AB.")
                },
                left_latex: if is_central { r"\angle AOB".into() } else { r"\angle ACB".into() },
                right_latex: if is_central { format!(r"{c_s}^\circ") } else { format!(r"{i_s}^\circ") },
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Teorema sudut lingkaran: sudut pusat = 2 × sudut keliling pada busur yang sama.".into(),
                left_latex: r"\angle AOB = 2 \times \angle ACB".into(),
                right_latex: format!(r"{c_s}^\circ = 2 \times {i_s}^\circ"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Sudut pusat = {c_s}°, sudut keliling = {i_s}°, sudut segiempat tali busur berhadapan = 180° - {i_s}° = {o_s}° (refleks pusat = {r_s}°)."),
                left_latex: format!(r"\angle AOB = {c_s}^\circ,\;\; \angle ACB = {i_s}^\circ"),
                right_latex: format!(r"\angle ADB = {o_s}^\circ"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = CircleSimilarityVisualTrace {
            mode: "circle_angle".into(),
            primary_label: "Sudut Pusat (∠AOB)".into(),
            primary_value: format!("{c_s}°"),
            secondary_label: "Sudut Keliling (∠ACB)".into(),
            secondary_value: format!("{i_s}°"),
            extra_label: "Segi Empat Tali Busur (∠ADB)".into(),
            extra_value: format!("{o_s}°"),
            central_deg: Some(rbig_to_f64(&central)),
            inscribed_deg: Some(rbig_to_f64(&inscribed)),
            opposite_deg: Some(rbig_to_f64(&opposite)),
            side_a1: None,
            side_a2: None,
            side_b1: None,
            side_b2: None,
            scale_str: None,
            area_ratio_str: None,
        };

        return Ok((
            "smp_circle_similarity".into(),
            "Sudut Pusat & Sudut Keliling Lingkaran (SMP)".into(),
            format!(r"\text{{sudutlingkaran}}({})", clean),
            format!("Pusat = {c_s}°, Keliling = {i_s}°"),
            format!(r"\angle_{{\text{{pusat}}}} = {c_s}^\circ,\;\; \angle_{{\text{{keliling}}}} = {i_s}^\circ"),
            visual,
            steps,
        ));
    }

    // B. Kesebangunan segitiga: sebangun(6, 9, 4, ?) atau sebangun(6 -> 9, 4 -> ?)
    if let Some(inner) = fast_call_inner(trimmed, &["sebangun"]) {
        let parts = split_top_level_commas(inner);
        let (a1, a2, b1) = if parts.len() == 2 {
            let split_arrow = |p: &str| -> Option<(String, String)> {
                for sep in ["->", "=>", "→", ":"] {
                    if let Some((l, r)) = p.split_once(sep) {
                        return Some((l.trim().to_string(), r.trim().to_string()));
                    }
                }
                None
            };
            let (l1, r1) = split_arrow(&parts[0]).ok_or_else(|| {
                MathError::InvalidStepInput("Format: sebangun(6 -> 9, 4 -> ?) atau sebangun(6, 9, 4, ?)".into())
            })?;
            let (l2, _) = split_arrow(&parts[1]).ok_or_else(|| {
                MathError::InvalidStepInput("Format: sebangun(6 -> 9, 4 -> ?)".into())
            })?;
            (parse_rbig_lit(&l1)?, parse_rbig_lit(&r1)?, parse_rbig_lit(&l2)?)
        } else if parts.len() == 3 || parts.len() == 4 {
            (
                parse_rbig_lit(&parts[0])?,
                parse_rbig_lit(&parts[1])?,
                parse_rbig_lit(&parts[2])?,
            )
        } else {
            return Err(MathError::InvalidStepInput(
                "Format: sebangun(6, 9, 4, ?) atau sebangun(6 -> 9, 4 -> ?)".into(),
            ));
        };

        if a1 <= RBig::ZERO || a2 <= RBig::ZERO || b1 <= RBig::ZERO {
            return Err(MathError::InvalidStepInput("Semua panjang sisi harus lebih dari 0.".into()));
        }
        let k = &a2 / &a1;
        let b2 = &b1 * &k;
        let area_ratio = &k * &k;

        let a1_s = fmt_rbig_clean(&a1);
        let a2_s = fmt_rbig_clean(&a2);
        let b1_s = fmt_rbig_clean(&b1);
        let b2_s = fmt_rbig_clean(&b2);
        let k_s = fmt_rbig_clean(&k);
        let ar_s = fmt_rbig_clean(&area_ratio);

        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Pada dua segitiga sebangun, perbandingan sisi-sisi bersesuaian selalu sama.".into(),
                left_latex: format!(r"\frac{{{a2_s}}}{{{a1_s}}}"),
                right_latex: format!(r"\frac{{x}}{{{b1_s}}}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: format!("Faktor skala kesebangunan k = {a2_s} ÷ {a1_s} = {k_s}, lalu kalikan dengan sisi {b1_s}."),
                left_latex: format!(r"k = {k_s}"),
                right_latex: format!(r"x = {b1_s} \times {k_s} = {b2_s}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Sisi bersesuaian x = {b2_s}, dengan perbandingan luas k² = {ar_s}."),
                left_latex: format!(r"x = {b2_s}"),
                right_latex: format!(r"\frac{{L_2}}{{L_1}} = k^2 = {ar_s}"),
                sub_steps: Vec::new(),
            },
        ];

        let visual = CircleSimilarityVisualTrace {
            mode: "similarity".into(),
            primary_label: "Sisi Dicari (x)".into(),
            primary_value: b2_s.clone(),
            secondary_label: "Faktor Skala (k)".into(),
            secondary_value: k_s.clone(),
            extra_label: "Rasio Luas (k²)".into(),
            extra_value: ar_s.clone(),
            central_deg: None,
            inscribed_deg: None,
            opposite_deg: None,
            side_a1: Some(rbig_to_f64(&a1)),
            side_a2: Some(rbig_to_f64(&a2)),
            side_b1: Some(rbig_to_f64(&b1)),
            side_b2: Some(rbig_to_f64(&b2)),
            scale_str: Some(k_s),
            area_ratio_str: Some(ar_s),
        };

        return Ok((
            "smp_circle_similarity".into(),
            "Kesebangunan Segitiga (SMP)".into(),
            format!(r"\text{{sebangun}}({a1_s} \to {a2_s},\ {b1_s} \to ?)"),
            format!("x = {b2_s}"),
            format!(r"x = {b2_s}"),
            visual,
            steps,
        ));
    }

    Err(MathError::InvalidStepInput(
        "Format tidak dikenal. Contoh: sudutlingkaran(pusat=80) atau sebangun(6, 9, 4, ?)".into(),
    ))
}
