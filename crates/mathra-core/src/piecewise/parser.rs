//! Parser and exact `RBig` 1-variable domain interval engine for piecewise functions.
//!
//! Supported forms:
//!   - `piecewise(<expr1> | <cond1> ; <expr2> | <cond2> ; ...)` (2..=8 branches)
//!   - `piecewise(<expr1> | <cond1> ; <expr2> | <cond2>, x = <val>)`
//!   - `jika(f(x) = piecewise(...), f(<val>))`
//!   - Domain-restricted single graph curve `<expr> | <cond>` (for Studio Grafik 2D)

use std::collections::BTreeMap;

use dashu::base::Abs;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{Expr, parse_expr, sanitize_latex_decorations};

/// Hard cap on piecewise branches (anti-OOM).
pub const MAX_PIECEWISE_BRANCHES: usize = 8;

/// Exact 1-variable domain condition over `RBig`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DomainInterval {
    pub var: String,
    pub lo: Option<(RBig, bool)>,
    pub hi: Option<(RBig, bool)>,
    pub point_eq: Option<RBig>,
    pub excluded: Vec<RBig>,
    pub is_else: bool,
    pub raw_cond: String,
    pub cond_latex: String,
}

impl DomainInterval {
    #[must_use]
    pub fn contains_rbig(&self, x: &RBig) -> bool {
        if self.is_else {
            return true;
        }
        if let Some(p) = &self.point_eq {
            return x == p;
        }
        if self.excluded.iter().any(|e| e == x) {
            return false;
        }
        if let Some((lo, inc)) = &self.lo {
            if *inc {
                if x < lo {
                    return false;
                }
            } else if x <= lo {
                return false;
            }
        }
        if let Some((hi, inc)) = &self.hi {
            if *inc {
                if x > hi {
                    return false;
                }
            } else if x >= hi {
                return false;
            }
        }
        true
    }

    #[must_use]
    pub fn contains_f64(&self, x: f64) -> bool {
        if !x.is_finite() {
            return false;
        }
        if self.is_else {
            return true;
        }
        if let Some(p) = &self.point_eq {
            let pf = rbig_to_f64(p);
            return (x - pf).abs() < 1e-9;
        }
        for ex in &self.excluded {
            if (x - rbig_to_f64(ex)).abs() < 1e-9 {
                return false;
            }
        }
        if let Some((lo, inc)) = &self.lo {
            let lf = rbig_to_f64(lo);
            if *inc {
                if x < lf - 1e-12 {
                    return false;
                }
            } else if x <= lf + 1e-12 {
                return false;
            }
        }
        if let Some((hi, inc)) = &self.hi {
            let hf = rbig_to_f64(hi);
            if *inc {
                if x > hf + 1e-12 {
                    return false;
                }
            } else if x >= hf - 1e-12 {
                return false;
            }
        }
        true
    }

    /// Returns `true` when this explicit (non-`else`, non-isolated-point) domain covers `(c - eps, c)`.
    #[must_use]
    pub fn covers_left_of(&self, c: &RBig) -> bool {
        if self.is_else || self.point_eq.is_some() {
            return false;
        }
        if let Some((lo, _)) = &self.lo {
            if lo >= c {
                return false;
            }
        }
        if let Some((hi, _)) = &self.hi {
            if hi < c {
                return false;
            }
        }
        true
    }

    /// Returns `true` when this explicit (non-`else`, non-isolated-point) domain covers `(c, c + eps)`.
    #[must_use]
    pub fn covers_right_of(&self, c: &RBig) -> bool {
        if self.is_else || self.point_eq.is_some() {
            return false;
        }
        if let Some((lo, _)) = &self.lo {
            if lo > c {
                return false;
            }
        }
        if let Some((hi, _)) = &self.hi {
            if hi <= c {
                return false;
            }
        }
        true
    }

    #[must_use]
    pub fn finite_boundaries(&self) -> Vec<RBig> {
        let mut pts = Vec::new();
        if let Some(p) = &self.point_eq {
            pts.push(p.clone());
        }
        if let Some((lo, _)) = &self.lo {
            pts.push(lo.clone());
        }
        if let Some((hi, _)) = &self.hi {
            pts.push(hi.clone());
        }
        for ex in &self.excluded {
            pts.push(ex.clone());
        }
        pts
    }

    /// Exact `RBig` intersection test between two explicit (non-`else`) domain intervals.
    /// Returns a human-readable LaTeX description of an overlapping witness point/interval when non-empty.
    #[must_use]
    pub fn overlap_witness_latex(&self, other: &Self) -> Option<String> {
        if self.is_else || other.is_else {
            return None;
        }
        if let Some(p) = &self.point_eq {
            if other.contains_rbig(p) {
                return Some(format!("{} = {}", self.var, rbig_to_latex(p)));
            }
            return None;
        }
        if let Some(p) = &other.point_eq {
            if self.contains_rbig(p) {
                return Some(format!("{} = {}", self.var, rbig_to_latex(p)));
            }
            return None;
        }

        // Intersect lower bounds
        let eff_lo: Option<(RBig, bool)> = match (&self.lo, &other.lo) {
            (None, b) | (b, None) => b.clone(),
            (Some((a, ia)), Some((b, ib))) => {
                if a > b {
                    Some((a.clone(), *ia))
                } else if b > a {
                    Some((b.clone(), *ib))
                } else {
                    Some((a.clone(), *ia && *ib))
                }
            }
        };
        // Intersect upper bounds
        let eff_hi: Option<(RBig, bool)> = match (&self.hi, &other.hi) {
            (None, b) | (b, None) => b.clone(),
            (Some((a, ia)), Some((b, ib))) => {
                if a < b {
                    Some((a.clone(), *ia))
                } else if b < a {
                    Some((b.clone(), *ib))
                } else {
                    Some((a.clone(), *ia && *ib))
                }
            }
        };

        match (&eff_lo, &eff_hi) {
            (Some((l, il)), Some((h, ih))) => {
                if l > h {
                    return None;
                }
                if l == h {
                    if *il && *ih && !self.excluded.contains(l) && !other.excluded.contains(l) {
                        return Some(format!("{} = {}", self.var, rbig_to_latex(l)));
                    }
                    return None;
                }
                let op_l = if *il { r"\le" } else { "<" };
                let op_h = if *ih { r"\le" } else { "<" };
                Some(format!(
                    "{} {op_l} {} {op_h} {}",
                    rbig_to_latex(l),
                    self.var,
                    rbig_to_latex(h)
                ))
            }
            (Some((l, il)), None) => {
                let op = if *il { r"\ge" } else { ">" };
                Some(format!("{} {op} {}", self.var, rbig_to_latex(l)))
            }
            (None, Some((h, ih))) => {
                let op = if *ih { r"\le" } else { "<" };
                Some(format!("{} {op} {}", self.var, rbig_to_latex(h)))
            }
            (None, None) => Some(format!(r"{} \in \mathbb{{R}}", self.var)),
        }
    }

    #[must_use]
    pub fn to_graph_bounds(&self) -> (Option<f64>, bool, Option<f64>, bool, Vec<f64>) {
        if let Some(p) = &self.point_eq {
            let pf = rbig_to_f64(p);
            return (Some(pf), true, Some(pf), true, Vec::new());
        }
        let lo = self.lo.as_ref().map(|(v, _)| rbig_to_f64(v));
        let lo_inc = self.lo.as_ref().is_some_and(|(_, inc)| *inc);
        let hi = self.hi.as_ref().map(|(v, _)| rbig_to_f64(v));
        let hi_inc = self.hi.as_ref().is_some_and(|(_, inc)| *inc);
        let ex = self.excluded.iter().map(rbig_to_f64).collect();
        (lo, lo_inc, hi, hi_inc, ex)
    }
}

#[derive(Debug, Clone)]
pub struct ParsedPiecewiseBranch {
    pub expr_raw: String,
    pub expr_ast: Expr,
    pub expr_latex: String,
    pub domain: DomainInterval,
}

#[derive(Debug, Clone)]
pub struct ParsedPiecewise {
    pub var: String,
    pub fn_name: Option<String>,
    pub branches: Vec<ParsedPiecewiseBranch>,
    pub eval_at: Option<(String, RBig)>,
}

pub(crate) fn rbig_to_f64(r: &RBig) -> f64 {
    ExactValue::Rational(r.clone()).to_f64()
}

pub(crate) fn rbig_to_latex(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else if r < &RBig::ZERO {
        format!(
            r"-\frac{{{}}}{{{}}}",
            r.numerator().clone().abs(),
            r.denominator()
        )
    } else {
        format!(r"\frac{{{}}}{{{}}}", r.numerator(), r.denominator())
    }
}

pub(crate) fn rbig_to_plain(r: &RBig) -> String {
    if r.denominator().is_one() {
        r.numerator().to_string()
    } else {
        format!("{}/{}", r.numerator(), r.denominator())
    }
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

fn outer_parens_match(s: &str) -> bool {
    let bytes = s.as_bytes();
    if bytes.first() != Some(&b'(') || bytes.last() != Some(&b')') {
        return false;
    }
    let mut depth = 0i32;
    for (i, ch) in s.char_indices() {
        match ch {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 && i + ch.len_utf8() < s.len() {
                    return false;
                }
            }
            _ => {}
        }
    }
    depth == 0
}

fn unwrap_call<'a>(raw: &'a str, kw: &str) -> Option<&'a str> {
    let trimmed = raw.trim();
    if trimmed.len() <= kw.len() + 1 || !trimmed.is_char_boundary(kw.len()) {
        return None;
    }
    if !trimmed[..kw.len()].eq_ignore_ascii_case(kw) {
        return None;
    }
    let rest = trimmed[kw.len()..].trim();
    if outer_parens_match(rest) {
        Some(&rest[1..rest.len() - 1])
    } else {
        None
    }
}

fn eval_const_rbig(raw: &str) -> Result<RBig, MathError> {
    let ast = parse_expr(raw)?;
    let val = ast.eval(&BTreeMap::new())?;
    match val {
        ExactValue::Rational(r) => Ok(r),
        _ => Err(MathError::InvalidStepInput(format!(
            "Batas domain `{raw}` harus berupa bilangan rasional eksak."
        ))),
    }
}

fn is_valid_var_ident(s: &str) -> bool {
    let t = s.trim();
    !t.is_empty()
        && t.len() <= 4
        && t.chars().all(|c| c.is_ascii_alphabetic())
        && !matches!(t, "e" | "pi" | "else" | "lainnya" | "otherwise")
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum CmpOp {
    Lt,
    Le,
    Gt,
    Ge,
    Eq,
    Ne,
}

impl CmpOp {
    fn flip(self) -> Self {
        match self {
            Self::Lt => Self::Gt,
            Self::Le => Self::Ge,
            Self::Gt => Self::Lt,
            Self::Ge => Self::Le,
            Self::Eq => Self::Eq,
            Self::Ne => Self::Ne,
        }
    }

    fn latex(self) -> &'static str {
        match self {
            Self::Lt => "<",
            Self::Le => r"\le",
            Self::Gt => ">",
            Self::Ge => r"\ge",
            Self::Eq => "=",
            Self::Ne => r"\ne",
        }
    }
}

fn normalize_cond_ops(raw: &str) -> String {
    sanitize_latex_decorations(raw)
        .replace(r"\leqslant", "<=")
        .replace(r"\geqslant", ">=")
        .replace(r"\leq", "<=")
        .replace(r"\geq", ">=")
        .replace(r"\neq", "!=")
        .replace(r"\ne", "!=")
        .replace('≤', "<=")
        .replace('≥', ">=")
        .replace('≠', "!=")
        .replace('−', "-")
        .trim()
        .to_string()
}

/// Scans top-level comparison operators in a condition string.
fn split_comparisons(s: &str) -> Vec<(String, Option<CmpOp>)> {
    let chars: Vec<(usize, char)> = s.char_indices().collect();
    let mut parts = Vec::new();
    let mut start = 0usize;
    let mut depth = 0i32;
    let mut i = 0usize;
    while i < chars.len() {
        let (byte_pos, ch) = chars[i];
        match ch {
            '(' | '[' | '{' => {
                depth += 1;
                i += 1;
            }
            ')' | ']' | '}' => {
                depth -= 1;
                i += 1;
            }
            _ if depth == 0 => {
                let next_ch = chars.get(i + 1).map(|(_, c)| *c);
                let found = match (ch, next_ch) {
                    ('<', Some('=')) => Some((CmpOp::Le, 2)),
                    ('>', Some('=')) => Some((CmpOp::Ge, 2)),
                    ('!', Some('=')) => Some((CmpOp::Ne, 2)),
                    ('<', _) => Some((CmpOp::Lt, 1)),
                    ('>', _) => Some((CmpOp::Gt, 1)),
                    ('=', _) => Some((CmpOp::Eq, 1)),
                    _ => None,
                };
                if let Some((op, step)) = found {
                    parts.push((s[start..byte_pos].trim().to_string(), Some(op)));
                    let next_idx = i + step;
                    start = chars.get(next_idx).map(|(p, _)| *p).unwrap_or(s.len());
                    i = next_idx;
                } else {
                    i += 1;
                }
            }
            _ => {
                i += 1;
            }
        }
    }
    parts.push((s[start..].trim().to_string(), None));
    parts
}

/// Parses a 1-variable domain condition (`x < 0`, `0 <= x < 3`, `x != 1`, `lainnya`, etc.).
pub fn parse_domain_condition(raw: &str, default_var: &str) -> Result<DomainInterval, MathError> {
    let norm = normalize_cond_ops(raw);
    let lower = norm.to_ascii_lowercase();
    if matches!(
        lower.as_str(),
        "lainnya" | "else" | "otherwise" | "selainnya"
    ) {
        return Ok(DomainInterval {
            var: default_var.to_string(),
            lo: None,
            hi: None,
            point_eq: None,
            excluded: Vec::new(),
            is_else: true,
            raw_cond: norm,
            cond_latex: r"\text{lainnya}".into(),
        });
    }

    let parts = split_comparisons(&norm);
    // Single comparison: `A op B`
    if parts.len() == 2 {
        let lhs = parts[0].0.trim();
        let op = parts[0].1.ok_or_else(|| {
            MathError::InvalidStepInput(format!("Syarat domain tidak valid: `{raw}`."))
        })?;
        let rhs = parts[1].0.trim();

        let (var, eff_op, bound_str) = if is_valid_var_ident(lhs) {
            (lhs.to_string(), op, rhs)
        } else if is_valid_var_ident(rhs) {
            (rhs.to_string(), op.flip(), lhs)
        } else {
            return Err(MathError::InvalidStepInput(format!(
                "Syarat domain harus memuat 1 variabel (misal `x < 0`): `{raw}`."
            )));
        };

        let val = eval_const_rbig(bound_str)?;
        let val_tex = rbig_to_latex(&val);
        let cond_latex = format!("{var} {} {val_tex}", eff_op.latex());

        return Ok(match eff_op {
            CmpOp::Lt => DomainInterval {
                var,
                lo: None,
                hi: Some((val, false)),
                point_eq: None,
                excluded: Vec::new(),
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
            CmpOp::Le => DomainInterval {
                var,
                lo: None,
                hi: Some((val, true)),
                point_eq: None,
                excluded: Vec::new(),
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
            CmpOp::Gt => DomainInterval {
                var,
                lo: Some((val, false)),
                hi: None,
                point_eq: None,
                excluded: Vec::new(),
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
            CmpOp::Ge => DomainInterval {
                var,
                lo: Some((val, true)),
                hi: None,
                point_eq: None,
                excluded: Vec::new(),
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
            CmpOp::Eq => DomainInterval {
                var,
                lo: None,
                hi: None,
                point_eq: Some(val),
                excluded: Vec::new(),
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
            CmpOp::Ne => DomainInterval {
                var,
                lo: None,
                hi: None,
                point_eq: None,
                excluded: vec![val],
                is_else: false,
                raw_cond: norm,
                cond_latex,
            },
        });
    }

    // Compound interval: `a op1 x op2 b`
    if parts.len() == 3 {
        let a_str = parts[0].0.trim();
        let op1 = parts[0].1.ok_or_else(|| {
            MathError::InvalidStepInput(format!("Interval domain tidak valid: `{raw}`."))
        })?;
        let mid = parts[1].0.trim();
        let op2 = parts[1].1.ok_or_else(|| {
            MathError::InvalidStepInput(format!("Interval domain tidak valid: `{raw}`."))
        })?;
        let b_str = parts[2].0.trim();

        if !is_valid_var_ident(mid) {
            return Err(MathError::InvalidStepInput(format!(
                "Interval majemuk harus berbentuk `a <= x < b`: `{raw}`."
            )));
        }
        let a_val = eval_const_rbig(a_str)?;
        let b_val = eval_const_rbig(b_str)?;

        let (lo, hi) = match (op1, op2) {
            (CmpOp::Lt | CmpOp::Le, CmpOp::Lt | CmpOp::Le) => {
                let lo_inc = op1 == CmpOp::Le;
                let hi_inc = op2 == CmpOp::Le;
                if a_val > b_val || (a_val == b_val && !(lo_inc && hi_inc)) {
                    return Err(MathError::InvalidStepInput(format!(
                        "Batas interval kosong atau terbalik pada `{raw}`."
                    )));
                }
                ((a_val, lo_inc), (b_val, hi_inc))
            }
            (CmpOp::Gt | CmpOp::Ge, CmpOp::Gt | CmpOp::Ge) => {
                let hi_inc = op1 == CmpOp::Ge;
                let lo_inc = op2 == CmpOp::Ge;
                if b_val > a_val || (a_val == b_val && !(lo_inc && hi_inc)) {
                    return Err(MathError::InvalidStepInput(format!(
                        "Batas interval kosong atau terbalik pada `{raw}`."
                    )));
                }
                ((b_val, lo_inc), (a_val, hi_inc))
            }
            _ => {
                return Err(MathError::InvalidStepInput(format!(
                    "Arah tanda ketaksamaan harus searah pada `{raw}`."
                )));
            }
        };

        let op_l = if lo.1 { r"\le" } else { "<" };
        let op_h = if hi.1 { r"\le" } else { "<" };
        let cond_latex = format!(
            "{} {op_l} {mid} {op_h} {}",
            rbig_to_latex(&lo.0),
            rbig_to_latex(&hi.0)
        );
        return Ok(DomainInterval {
            var: mid.to_string(),
            lo: Some(lo),
            hi: Some(hi),
            point_eq: None,
            excluded: Vec::new(),
            is_else: false,
            raw_cond: norm,
            cond_latex,
        });
    }

    Err(MathError::InvalidStepInput(format!(
        "Syarat domain tidak dikenali: `{raw}`. Contoh: `x < 0`, `0 <= x < 3`, `x != 1`, atau `lainnya`."
    )))
}

/// Parses a domain-restricted single graph curve `<expr> | <cond>` (e.g. `x^2 | x < 0`).
/// Returns `None` for ordinary expressions or absolute values like `|x|`.
#[must_use]
pub fn split_domain_restricted_graph_expr(raw: &str) -> Option<(Expr, DomainInterval)> {
    let cleaned = sanitize_latex_decorations(raw);
    let trimmed = cleaned.trim();
    if is_piecewise_str(trimmed) || !trimmed.contains('|') {
        return None;
    }
    let parts = split_top_char(trimmed, '|');
    if parts.len() != 2 || parts[0].is_empty() || parts[1].is_empty() {
        return None;
    }
    let cond = parse_domain_condition(&parts[1], "x").ok()?;
    let mut lhs = parts[0].trim();
    // Allow optional `y = ...` prefix before `|`
    if let Some(rest) = lhs
        .strip_prefix("y=")
        .or_else(|| lhs.strip_prefix("y ="))
        .or_else(|| lhs.strip_prefix("f(x)="))
        .or_else(|| lhs.strip_prefix("f(x) ="))
    {
        lhs = rest.trim();
    }
    let ast = parse_expr(lhs).ok()?;
    Some((ast, cond))
}

fn parse_eval_point_spec(raw: &str, default_var: &str) -> Result<(String, RBig), MathError> {
    let trimmed = sanitize_latex_decorations(raw);
    let t = trimmed.trim();
    if let Some((lhs, rhs)) = t.split_once('=') {
        let v = lhs.trim();
        let val = eval_const_rbig(rhs.trim())?;
        let var_name = if is_valid_var_ident(v) {
            v.to_string()
        } else {
            default_var.to_string()
        };
        return Ok((var_name, val));
    }
    // Check `f(c)` call form
    if let Some(open) = t.find('(') {
        if t.ends_with(')') && is_valid_var_ident(t[..open].trim()) {
            let inner = t[open + 1..t.len() - 1].trim();
            let val = eval_const_rbig(inner)?;
            return Ok((default_var.to_string(), val));
        }
    }
    let val = eval_const_rbig(t)?;
    Ok((default_var.to_string(), val))
}

/// Fast detector for `piecewise(...)` and `jika(f(x) = piecewise(...), f(c))`.
#[must_use]
pub fn is_piecewise_str(raw: &str) -> bool {
    let trimmed = raw.trim();
    if trimmed.len() < 11 {
        return false;
    }
    let lower = trimmed.to_ascii_lowercase();
    if !lower.contains("piecewise") {
        return false;
    }
    if unwrap_call(trimmed, "piecewise").is_some() {
        return true;
    }
    if let Some(inner) = unwrap_call(trimmed, "jika") {
        if inner.to_ascii_lowercase().contains("piecewise(") {
            return true;
        }
    }
    if trimmed.contains('\\') {
        let cleaned = sanitize_latex_decorations(trimmed);
        let c = cleaned.trim();
        if unwrap_call(c, "piecewise").is_some() {
            return true;
        }
        if let Some(inner) = unwrap_call(c, "jika") {
            return inner.to_ascii_lowercase().contains("piecewise(");
        }
    }
    false
}

/// Parses `piecewise(e1 | c1 ; e2 | c2 [; ...][, x = val])` or `jika(f(x) = piecewise(...), f(c))`.
pub fn parse_piecewise_str(raw: &str) -> Result<ParsedPiecewise, MathError> {
    let cleaned = sanitize_latex_decorations(raw);
    let trimmed = cleaned.trim();

    let (pw_inner, eval_spec_opt, fn_name) = if let Some(inner) = unwrap_call(trimmed, "piecewise")
    {
        let comma_parts = split_top_char(inner, ',');
        if comma_parts.len() == 1 {
            (comma_parts[0].clone(), None, None)
        } else if comma_parts.len() == 2 && !comma_parts[1].is_empty() {
            (comma_parts[0].clone(), Some(comma_parts[1].clone()), None)
        } else {
            return Err(MathError::InvalidStepInput(
                "Format piecewise: piecewise(rumus1 | syarat1 ; rumus2 | syarat2 [, x = nilai])."
                    .into(),
            ));
        }
    } else if let Some(jika_inner) = unwrap_call(trimmed, "jika") {
        let comma_parts = split_top_char(jika_inner, ',');
        if comma_parts.len() != 2 {
            return Err(MathError::InvalidStepInput(
                "Format alias: jika(f(x) = piecewise(...), f(nilai)).".into(),
            ));
        }
        let def_part = comma_parts[0].trim();
        let target_part = comma_parts[1].trim().to_string();
        let (fname, rhs_pw) = if let Some((lhs, rhs)) = def_part.split_once('=') {
            let fn_ident = lhs
                .trim()
                .split('(')
                .next()
                .map(str::trim)
                .filter(|s| is_valid_var_ident(s))
                .map(str::to_string);
            (fn_ident, rhs.trim())
        } else {
            (None, def_part)
        };
        let Some(inner) = unwrap_call(rhs_pw, "piecewise") else {
            return Err(MathError::InvalidStepInput(
                "Definisi di dalam jika(...) harus memuat piecewise(...).".into(),
            ));
        };
        (inner.to_string(), Some(target_part), fname)
    } else {
        return Err(MathError::InvalidStepInput(
            "Format piecewise: piecewise(rumus1 | syarat1 ; rumus2 | syarat2).".into(),
        ));
    };

    let branch_strs: Vec<String> = split_top_char(&pw_inner, ';')
        .into_iter()
        .filter(|s| !s.is_empty())
        .collect();

    if branch_strs.len() < 2 {
        return Err(MathError::InvalidStepInput(
            "Fungsi sebagian memerlukan minimal 2 cabang yang dipisahkan `;`.".into(),
        ));
    }
    if branch_strs.len() > MAX_PIECEWISE_BRANCHES {
        return Err(MathError::InvalidStepInput(format!(
            "Fungsi sebagian dibatasi maksimal {MAX_PIECEWISE_BRANCHES} cabang agar tetap cepat."
        )));
    }

    let mut branches = Vec::with_capacity(branch_strs.len());
    let mut detected_var: Option<String> = None;

    for (idx, bstr) in branch_strs.iter().enumerate() {
        let pipe_parts = split_top_char(bstr, '|');
        if pipe_parts.len() != 2 || pipe_parts[0].is_empty() || pipe_parts[1].is_empty() {
            return Err(MathError::InvalidStepInput(format!(
                "Cabang {} harus memakai pemisah `|`, contoh: `x^2 | x < 0`.",
                idx + 1
            )));
        }
        let expr_raw = pipe_parts[0].trim().to_string();
        let expr_ast = parse_expr(&expr_raw)?;
        let expr_latex = expr_ast.to_latex();
        let default_v = detected_var.as_deref().unwrap_or("x");
        let domain = parse_domain_condition(&pipe_parts[1], default_v)?;
        if !domain.is_else && detected_var.is_none() {
            detected_var = Some(domain.var.clone());
        }
        branches.push(ParsedPiecewiseBranch {
            expr_raw,
            expr_ast,
            expr_latex,
            domain,
        });
    }

    let var = detected_var.unwrap_or_else(|| "x".to_string());
    // Ensure any `else` branch inherits the unified variable name.
    for b in &mut branches {
        if b.domain.is_else {
            b.domain.var = var.clone();
        }
    }

    let eval_at = if let Some(spec) = eval_spec_opt {
        Some(parse_eval_point_spec(&spec, &var)?)
    } else {
        None
    };

    Ok(ParsedPiecewise {
        var,
        fn_name,
        branches,
        eval_at,
    })
}
