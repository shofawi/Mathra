use std::collections::BTreeMap;

use dashu::base::UnsignedAbs;
use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::exact::ExactValue;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DimVec {
    pub length: i8,
    pub mass: i8,
}

impl DimVec {
    pub const SCALAR: Self = Self { length: 0, mass: 0 };
    pub const LENGTH: Self = Self { length: 1, mass: 0 };
    pub const AREA: Self = Self { length: 2, mass: 0 };
    pub const VOLUME: Self = Self { length: 3, mass: 0 };
    pub const MASS: Self = Self { length: 0, mass: 1 };

    pub fn add(self, other: Self) -> Self {
        Self {
            length: self.length.saturating_add(other.length),
            mass: self.mass.saturating_add(other.mass),
        }
    }

    pub fn sub(self, other: Self) -> Self {
        Self {
            length: self.length.saturating_sub(other.length),
            mass: self.mass.saturating_sub(other.mass),
        }
    }

    pub fn label_id(self) -> &'static str {
        match (self.length, self.mass) {
            (0, 0) => "Bilangan murni",
            (1, 0) => "Panjang",
            (2, 0) => "Luas",
            (3, 0) => "Volume",
            (0, 1) => "Massa",
            _ => "Dimensi gabungan",
        }
    }
}

#[derive(Debug, Clone, Copy)]
pub struct UnitSpec {
    pub key: &'static str,
    pub symbol: &'static str,
    pub latex: &'static str,
    pub dim: DimVec,
    /// Exact rational conversion factor `num / den` to SI base unit (`m`, `m^2`, `m^3`, `kg`).
    pub num: i64,
    pub den: i64,
    /// True if single-letter ambiguous with algebra variables unless tagged or paired.
    pub single_letter: bool,
}

impl UnitSpec {
    pub fn to_base_ratio(&self) -> RBig {
        RBig::from_parts(IBig::from(self.num), IBig::from(self.den).into_parts().1)
    }
}

pub const UNIT_SPECS: &[UnitSpec] = &[
    // Length (base = m)
    UnitSpec { key: "mm", symbol: "mm", latex: r"\text{mm}", dim: DimVec::LENGTH, num: 1, den: 1_000, single_letter: false },
    UnitSpec { key: "cm", symbol: "cm", latex: r"\text{cm}", dim: DimVec::LENGTH, num: 1, den: 100, single_letter: false },
    UnitSpec { key: "dm", symbol: "dm", latex: r"\text{dm}", dim: DimVec::LENGTH, num: 1, den: 10, single_letter: false },
    UnitSpec { key: "m", symbol: "m", latex: r"\text{m}", dim: DimVec::LENGTH, num: 1, den: 1, single_letter: true },
    UnitSpec { key: "dam", symbol: "dam", latex: r"\text{dam}", dim: DimVec::LENGTH, num: 10, den: 1, single_letter: false },
    UnitSpec { key: "hm", symbol: "hm", latex: r"\text{hm}", dim: DimVec::LENGTH, num: 100, den: 1, single_letter: false },
    UnitSpec { key: "km", symbol: "km", latex: r"\text{km}", dim: DimVec::LENGTH, num: 1_000, den: 1, single_letter: false },
    // Area (base = m^2)
    UnitSpec { key: "mm2", symbol: "mm²", latex: r"\text{mm}^2", dim: DimVec::AREA, num: 1, den: 1_000_000, single_letter: false },
    UnitSpec { key: "cm2", symbol: "cm²", latex: r"\text{cm}^2", dim: DimVec::AREA, num: 1, den: 10_000, single_letter: false },
    UnitSpec { key: "dm2", symbol: "dm²", latex: r"\text{dm}^2", dim: DimVec::AREA, num: 1, den: 100, single_letter: false },
    UnitSpec { key: "m2", symbol: "m²", latex: r"\text{m}^2", dim: DimVec::AREA, num: 1, den: 1, single_letter: false },
    UnitSpec { key: "are", symbol: "are", latex: r"\text{are}", dim: DimVec::AREA, num: 100, den: 1, single_letter: false },
    UnitSpec { key: "ha", symbol: "ha", latex: r"\text{ha}", dim: DimVec::AREA, num: 10_000, den: 1, single_letter: false },
    UnitSpec { key: "km2", symbol: "km²", latex: r"\text{km}^2", dim: DimVec::AREA, num: 1_000_000, den: 1, single_letter: false },
    // Volume (base = m^3; 1 L = 1/1000 m^3; 1 mL = 1 cm^3 = 1/1_000_000 m^3)
    UnitSpec { key: "mm3", symbol: "mm³", latex: r"\text{mm}^3", dim: DimVec::VOLUME, num: 1, den: 1_000_000_000, single_letter: false },
    UnitSpec { key: "mL", symbol: "mL", latex: r"\text{mL}", dim: DimVec::VOLUME, num: 1, den: 1_000_000, single_letter: false },
    UnitSpec { key: "cm3", symbol: "cm³", latex: r"\text{cm}^3", dim: DimVec::VOLUME, num: 1, den: 1_000_000, single_letter: false },
    UnitSpec { key: "cL", symbol: "cL", latex: r"\text{cL}", dim: DimVec::VOLUME, num: 1, den: 100_000, single_letter: false },
    UnitSpec { key: "dL", symbol: "dL", latex: r"\text{dL}", dim: DimVec::VOLUME, num: 1, den: 10_000, single_letter: false },
    UnitSpec { key: "L", symbol: "L", latex: r"\text{L}", dim: DimVec::VOLUME, num: 1, den: 1_000, single_letter: true },
    UnitSpec { key: "dm3", symbol: "dm³", latex: r"\text{dm}^3", dim: DimVec::VOLUME, num: 1, den: 1_000, single_letter: false },
    UnitSpec { key: "m3", symbol: "m³", latex: r"\text{m}^3", dim: DimVec::VOLUME, num: 1, den: 1, single_letter: false },
    // Mass (base = kg)
    UnitSpec { key: "mg", symbol: "mg", latex: r"\text{mg}", dim: DimVec::MASS, num: 1, den: 1_000_000, single_letter: false },
    UnitSpec { key: "cg", symbol: "cg", latex: r"\text{cg}", dim: DimVec::MASS, num: 1, den: 100_000, single_letter: false },
    UnitSpec { key: "dg", symbol: "dg", latex: r"\text{dg}", dim: DimVec::MASS, num: 1, den: 10_000, single_letter: false },
    UnitSpec { key: "g", symbol: "g", latex: r"\text{g}", dim: DimVec::MASS, num: 1, den: 1_000, single_letter: true },
    UnitSpec { key: "dag", symbol: "dag", latex: r"\text{dag}", dim: DimVec::MASS, num: 1, den: 100, single_letter: false },
    UnitSpec { key: "hg", symbol: "hg", latex: r"\text{hg}", dim: DimVec::MASS, num: 1, den: 10, single_letter: false },
    UnitSpec { key: "kg", symbol: "kg", latex: r"\text{kg}", dim: DimVec::MASS, num: 1, den: 1, single_letter: false },
    UnitSpec { key: "kw", symbol: "kw", latex: r"\text{kw}", dim: DimVec::MASS, num: 100, den: 1, single_letter: false },
    UnitSpec { key: "ton", symbol: "ton", latex: r"\text{ton}", dim: DimVec::MASS, num: 1_000, den: 1, single_letter: false },
];

pub fn lookup_unit(raw: &str) -> Option<&'static UnitSpec> {
    let clean = raw.trim().replace("²", "2").replace("³", "3").replace("^2", "2").replace("^3", "3");
    match clean.as_str() {
        "mm" => find_spec("mm"),
        "cm" => find_spec("cm"),
        "dm" => find_spec("dm"),
        "m" => find_spec("m"),
        "dam" => find_spec("dam"),
        "hm" => find_spec("hm"),
        "km" => find_spec("km"),
        "mm2" => find_spec("mm2"),
        "cm2" => find_spec("cm2"),
        "dm2" => find_spec("dm2"),
        "m2" => find_spec("m2"),
        "are" => find_spec("are"),
        "ha" => find_spec("ha"),
        "km2" => find_spec("km2"),
        "mm3" => find_spec("mm3"),
        "mL" | "ml" | "cc" => find_spec("mL"),
        "cm3" => find_spec("cm3"),
        "cL" | "cl" => find_spec("cL"),
        "dL" | "dl" => find_spec("dL"),
        "L" | "liter" | "Liter" => find_spec("L"),
        "dm3" => find_spec("dm3"),
        "m3" => find_spec("m3"),
        "mg" => find_spec("mg"),
        "cg" => find_spec("cg"),
        "dg" => find_spec("dg"),
        "g" | "gr" | "gram" => find_spec("g"),
        "dag" => find_spec("dag"),
        "hg" | "ons" => find_spec("hg"),
        "kg" => find_spec("kg"),
        "kw" | "kuintal" | "kwintal" => find_spec("kw"),
        "ton" => find_spec("ton"),
        _ => None,
    }
}

fn find_spec(key: &str) -> Option<&'static UnitSpec> {
    UNIT_SPECS.iter().find(|u| u.key == key)
}

pub fn attach_unit_to_expr(expr: &str, unit_key: &str) -> Result<String, String> {
    let spec = lookup_unit(unit_key)
        .ok_or_else(|| format!("Satuan '{unit_key}' tidak dikenal"))?;
    let trimmed = expr.trim();
    if trimmed.is_empty() {
        return Ok(format!("1{}", spec.latex));
    }
    // If expression already ends with `\text{...}` (optionally `^2`/`^3`), replace that trailing unit cleanly.
    if let Some(pos) = trimmed.rfind(r"\text{") {
        let tail = &trimmed[pos..];
        if let Some(close) = tail.find('}') {
            let after = &tail[close + 1..];
            if after.is_empty() || after == "^2" || after == "^3" {
                let prefix = trimmed[..pos].trim_end();
                return Ok(format!("{prefix}{}", spec.latex));
            }
        }
    }
    // Wrap multi-term expressions in parentheses so unit applies cleanly to the whole card.
    let needs_parens = trimmed.contains('+') || trimmed.contains(" - ");
    if needs_parens {
        Ok(format!("({trimmed}){}", spec.latex))
    } else {
        Ok(format!("{trimmed}{}", spec.latex))
    }
}

#[derive(Debug, Clone)]
enum UTok {
    Num(RBig),
    Unit(&'static UnitSpec),
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    LParen,
    RParen,
}

fn parse_decimal_rbig(s: &str) -> Option<RBig> {
    if let Some((int_p, frac_p)) = s.split_once('.') {
        let digits = format!("{int_p}{frac_p}");
        let n = IBig::from_str_radix(&digits, 10).ok()?;
        let pow10 = IBig::from(10u32).pow(frac_p.len());
        Some(RBig::from_parts(n, pow10.into_parts().1))
    } else {
        let n = IBig::from_str_radix(s, 10).ok()?;
        Some(RBig::from(n))
    }
}

/// Tokenizes a candidate unit expression with strict 3-layer disambiguation:
/// 1. `\text{mm}` / `\text{m}` / `\text{L}` (optional `^2`/`^3`) -> explicit unit token (always wins).
/// 2. Plain keyboard text: requires a number + whitespace before the unit token, NEVER overrides
///    variables defined in `env`, and rejects equations (`=`, `;`).
fn tokenize_unit_expr(
    raw: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(Vec<UTok>, bool)> {
    if raw.contains('=') || raw.contains(';') || raw.contains(r"\begin") || raw.contains(r"\int") || raw.contains(r"\lim") {
        return None;
    }

    // Pre-normalize common MathLive decorations while keeping `\text{...}`.
    let normalized = raw
        .replace(r"\cdot", "*")
        .replace(r"\times", "*")
        .replace(r"\div", "/")
        .replace(r"\left(", "(")
        .replace(r"\right)", ")")
        .replace(r"\%", "%")
        .replace(r"\,", " ")
        .replace(r"\;", " ")
        .replace(r"\ ", " ");

    let bytes = normalized.as_bytes();
    let len = bytes.len();
    let mut i = 0usize;
    let mut tokens = Vec::new();
    let mut has_explicit_unit = false;
    let mut has_unambiguous_plain_unit = false;
    let mut plain_units_present: Vec<&'static UnitSpec> = Vec::new();
    let mut saw_space_since_last = false;

    while i < len {
        let ch = normalized[i..].chars().next()?;
        if ch.is_whitespace() {
            saw_space_since_last = true;
            i += ch.len_utf8();
            continue;
        }

        // Explicit `\text{...}` (optional `^2` / `^3` / `^{2}` / `^{3}`)
        if normalized[i..].starts_with(r"\text{") {
            let start = i + 6;
            let close = normalized[start..].find('}')?;
            let inner = normalized[start..start + close].trim();
            i = start + close + 1;
            let mut suffix = "";
            if normalized[i..].starts_with("^{2}") {
                suffix = "2";
                i += 4;
            } else if normalized[i..].starts_with("^2") {
                suffix = "2";
                i += 2;
            } else if normalized[i..].starts_with("^{3}") {
                suffix = "3";
                i += 4;
            } else if normalized[i..].starts_with("^3") {
                suffix = "3";
                i += 2;
            }
            let combined = format!("{inner}{suffix}");
            let spec = lookup_unit(&combined)?;
            tokens.push(UTok::Unit(spec));
            has_explicit_unit = true;
            saw_space_since_last = false;
            continue;
        }

        // Numbers
        if ch.is_ascii_digit() || (ch == '.' && i + 1 < len && bytes[i + 1].is_ascii_digit()) {
            let start = i;
            let mut dot = false;
            while i < len {
                let c = bytes[i] as char;
                if c.is_ascii_digit() {
                    i += 1;
                } else if c == '.' && !dot {
                    dot = true;
                    i += 1;
                } else {
                    break;
                }
            }
            let num = parse_decimal_rbig(&normalized[start..i])?;
            tokens.push(UTok::Num(num));
            saw_space_since_last = false;
            continue;
        }

        // Operators
        match ch {
            '+' => { tokens.push(UTok::Plus); i += 1; saw_space_since_last = false; continue; }
            '-' => { tokens.push(UTok::Minus); i += 1; saw_space_since_last = false; continue; }
            '*' => { tokens.push(UTok::Star); i += 1; saw_space_since_last = false; continue; }
            '/' => { tokens.push(UTok::Slash); i += 1; saw_space_since_last = false; continue; }
            '%' => { tokens.push(UTok::Percent); i += 1; saw_space_since_last = false; continue; }
            '(' => { tokens.push(UTok::LParen); i += 1; saw_space_since_last = false; continue; }
            ')' => { tokens.push(UTok::RParen); i += 1; saw_space_since_last = false; continue; }
            _ => {}
        }

        // Plain identifier candidate: 3-layer guard so `mm` stays `m * m` when algebraic.
        if ch.is_ascii_alphabetic() {
            let start = i;
            while i < len {
                let c = normalized[i..].chars().next()?;
                if c.is_ascii_alphabetic() || c == '²' || c == '³' {
                    i += c.len_utf8();
                } else {
                    break;
                }
            }
            let mut word = normalized[start..i].to_string();
            if normalized[i..].starts_with("^2") || normalized[i..].starts_with("2") {
                if normalized[i..].starts_with("^2") { i += 2; } else { i += 1; }
                word.push('2');
            } else if normalized[i..].starts_with("^3") || normalized[i..].starts_with("3") {
                if normalized[i..].starts_with("^3") { i += 2; } else { i += 1; }
                word.push('3');
            }

            // Layer 3: Plain keyboard unit MUST follow a number (or `)`), AND MUST be separated
            // by whitespace so `2mm` or standalone `mm` stays algebra `2 * m * m` / `m * m`.
            let follows_value = matches!(tokens.last(), Some(UTok::Num(_) | UTok::RParen));
            if !follows_value || !saw_space_since_last {
                return None;
            }

            // Layer 2: if any single letter or full word is defined on the board, algebra takes precedence.
            if env.contains_key(&word)
                || word.chars().any(|c| c.is_ascii_alphabetic() && env.contains_key(&c.to_string()))
            {
                return None;
            }

            let spec = lookup_unit(&word)?;
            if !spec.single_letter {
                has_unambiguous_plain_unit = true;
            }
            plain_units_present.push(spec);
            tokens.push(UTok::Unit(spec));
            saw_space_since_last = false;
            continue;
        }

        // Any other token (like `sin`, `\frac`, etc.) -> hand off to main algebra parser
        return None;
    }

    if !has_explicit_unit && plain_units_present.is_empty() {
        return None;
    }
    // Single-letter plain unit (`5 m` or `2 L`) without `\text{}` is only treated as unit
    // when paired with at least one unambiguous unit (`1 km + 250 m`, `500 mL + 2 L`).
    if !has_explicit_unit && !has_unambiguous_plain_unit {
        return None;
    }

    Some((tokens, has_explicit_unit))
}

pub fn is_unit_expr_str(expr: &str, env: &BTreeMap<String, ExactValue>) -> bool {
    tokenize_unit_expr(expr, env).is_some()
}

#[derive(Debug, Clone)]
struct Quantity {
    base_val: RBig,
    dim: DimVec,
    pref: Option<&'static UnitSpec>,
}

#[derive(Debug, Clone, serde::Serialize)]
pub struct UnitTermFactor {
    pub op: String,
    pub raw_val: String,
    pub unit_symbol: String,
    pub dim_label: String,
    pub si_val: String,
    pub si_unit: String,
    pub factor_label: String,
}

struct UnitParser {
    tokens: Vec<UTok>,
    pos: usize,
    used_units: Vec<&'static UnitSpec>,
    term_factors: Vec<UnitTermFactor>,
    pending_op: String,
}

impl UnitParser {
    fn peek(&self) -> Option<&UTok> {
        self.tokens.get(self.pos)
    }

    fn next(&mut self) -> Option<UTok> {
        if self.pos < self.tokens.len() {
            let t = self.tokens[self.pos].clone();
            self.pos += 1;
            Some(t)
        } else {
            None
        }
    }

    fn parse_add_sub(&mut self) -> Result<Quantity, String> {
        let mut lhs = self.parse_mul_div()?;
        while let Some(op) = self.peek().cloned() {
            match op {
                UTok::Plus | UTok::Minus => {
                    self.next();
                    self.pending_op = if matches!(op, UTok::Plus) {
                        "+".into()
                    } else {
                        "−".into()
                    };
                    let rhs = self.parse_mul_div()?;
                    if lhs.dim != rhs.dim {
                        return Err(format!(
                            "Satuan tidak sejenis: {} tidak bisa {} dengan {}",
                            lhs.dim.label_id(),
                            if matches!(op, UTok::Plus) { "dijumlahkan" } else { "dikurangkan" },
                            rhs.dim.label_id()
                        ));
                    }
                    let base_val = if matches!(op, UTok::Plus) {
                        lhs.base_val + rhs.base_val
                    } else {
                        lhs.base_val - rhs.base_val
                    };
                    lhs = Quantity {
                        base_val,
                        dim: lhs.dim,
                        pref: lhs.pref.or(rhs.pref),
                    };
                }
                _ => break,
            }
        }
        Ok(lhs)
    }

    fn parse_mul_div(&mut self) -> Result<Quantity, String> {
        let mut lhs = self.parse_unary()?;
        while let Some(op) = self.peek().cloned() {
            match op {
                UTok::Star | UTok::Slash => {
                    self.next();
                    self.pending_op = if matches!(op, UTok::Star) {
                        "×".into()
                    } else {
                        "÷".into()
                    };
                    let rhs = self.parse_unary()?;
                    if matches!(op, UTok::Star) {
                        let new_dim = lhs.dim.add(rhs.dim);
                        let pref = if rhs.dim == DimVec::SCALAR {
                            lhs.pref
                        } else if lhs.dim == DimVec::SCALAR {
                            rhs.pref
                        } else {
                            None
                        };
                        lhs = Quantity {
                            base_val: lhs.base_val * rhs.base_val,
                            dim: new_dim,
                            pref,
                        };
                    } else {
                        if rhs.base_val == RBig::ZERO {
                            return Err("Pembagian dengan nol tidak terdefinisi".into());
                        }
                        let new_dim = lhs.dim.sub(rhs.dim);
                        let pref = if rhs.dim == DimVec::SCALAR {
                            lhs.pref
                        } else {
                            None
                        };
                        lhs = Quantity {
                            base_val: lhs.base_val / rhs.base_val,
                            dim: new_dim,
                            pref,
                        };
                    }
                }
                _ => break,
            }
        }
        Ok(lhs)
    }

    fn parse_unary(&mut self) -> Result<Quantity, String> {
        match self.peek() {
            Some(UTok::Plus) => {
                self.next();
                self.parse_unary()
            }
            Some(UTok::Minus) => {
                self.next();
                let mut q = self.parse_unary()?;
                q.base_val = -q.base_val;
                Ok(q)
            }
            _ => self.parse_postfix(),
        }
    }

    fn parse_postfix(&mut self) -> Result<Quantity, String> {
        let mut q = self.parse_primary()?;
        loop {
            match self.peek().cloned() {
                Some(UTok::Unit(spec)) => {
                    self.next();
                    self.used_units.push(spec);
                    let raw_str = rbig_to_clean_string(&q.base_val);
                    let si_rbig = &q.base_val * spec.to_base_ratio();
                    let si_str = rbig_to_clean_string(&si_rbig);
                    let si_unit = match spec.dim {
                        DimVec::LENGTH => "m",
                        DimVec::AREA => "m²",
                        DimVec::VOLUME => "m³",
                        DimVec::MASS => "kg",
                        _ => "",
                    };
                    let factor_label = if spec.num == spec.den {
                        "× 1".to_string()
                    } else if spec.num > spec.den {
                        format!("× {}", format_int_sep(spec.num / spec.den))
                    } else {
                        format!("÷ {}", format_int_sep(spec.den / spec.num))
                    };
                    let op = std::mem::take(&mut self.pending_op);
                    self.term_factors.push(UnitTermFactor {
                        op,
                        raw_val: raw_str,
                        unit_symbol: spec.symbol.to_string(),
                        dim_label: spec.dim.label_id().to_string(),
                        si_val: si_str,
                        si_unit: si_unit.to_string(),
                        factor_label,
                    });
                    q = Quantity {
                        base_val: si_rbig,
                        dim: q.dim.add(spec.dim),
                        pref: if q.dim == DimVec::SCALAR { Some(spec) } else { None },
                    };
                }
                Some(UTok::Percent) => {
                    self.next();
                    q.base_val /= RBig::from(100);
                }
                _ => break,
            }
        }
        Ok(q)
    }

    fn parse_primary(&mut self) -> Result<Quantity, String> {
        match self.next() {
            Some(UTok::Num(n)) => Ok(Quantity {
                base_val: n,
                dim: DimVec::SCALAR,
                pref: None,
            }),
            Some(UTok::LParen) => {
                let inner = self.parse_add_sub()?;
                match self.next() {
                    Some(UTok::RParen) => Ok(inner),
                    _ => Err("Tanda kurung tutup ')' belum lengkap".into()),
                }
            }
            Some(UTok::Unit(spec)) => {
                self.used_units.push(spec);
                Ok(Quantity {
                    base_val: spec.to_base_ratio(),
                    dim: spec.dim,
                    pref: Some(spec),
                })
            }
            _ => Err("Format ekspresi satuan belum lengkap".into()),
        }
    }
}

pub(crate) fn rbig_to_clean_string_pub(r: &RBig) -> String {
    rbig_to_clean_string(r)
}

fn rbig_to_clean_string(r: &RBig) -> String {
    if r == &RBig::ZERO {
        return "0".to_string();
    }
    let (num_ibig, den_ubig) = r.clone().into_parts();
    let is_neg = num_ibig < IBig::ZERO;
    let abs_num = num_ibig.unsigned_abs();
    if den_ubig == dashu::integer::UBig::ONE {
        return if is_neg {
            format!("-{abs_num}")
        } else {
            abs_num.to_string()
        };
    }

    // Exact terminating decimal expansion when denominator = 2^a * 5^b (covers 100% of metric conversions!).
    let mut rem_den = den_ubig.clone();
    let mut pow2 = 0usize;
    let mut pow5 = 0usize;
    let two = dashu::integer::UBig::from(2u8);
    let five = dashu::integer::UBig::from(5u8);
    while (&rem_den % &two) == dashu::integer::UBig::ZERO {
        rem_den /= &two;
        pow2 += 1;
    }
    while (&rem_den % &five) == dashu::integer::UBig::ZERO {
        rem_den /= &five;
        pow5 += 1;
    }
    let dec_places = pow2.max(pow5);
    if rem_den == dashu::integer::UBig::ONE && dec_places <= 18 {
        let mut scaled = abs_num;
        if pow2 < dec_places {
            scaled *= two.pow(dec_places - pow2);
        }
        if pow5 < dec_places {
            scaled *= five.pow(dec_places - pow5);
        }
        let digits = scaled.to_string();
        let raw = if digits.len() <= dec_places {
            let zeros = "0".repeat(dec_places - digits.len());
            format!("0.{zeros}{digits}")
        } else {
            let split = digits.len() - dec_places;
            format!("{}.{}", &digits[..split], &digits[split..])
        };
        let trimmed = raw.trim_end_matches('0').trim_end_matches('.');
        return if is_neg {
            format!("-{trimmed}")
        } else {
            trimmed.to_string()
        };
    }

    // Fallback for non-terminating rationals (e.g. `1/3`): adaptive precision so non-zero never truncates to "0".
    let f = r.to_f64().value();
    if !f.is_finite() {
        return r.to_string();
    }
    let prec = if f.abs() >= 1e-3 {
        6
    } else if f.abs() >= 1e-8 {
        12
    } else {
        16
    };
    let s = format!("{f:.prec$}");
    let trimmed = s.trim_end_matches('0').trim_end_matches('.');
    if trimmed.is_empty() || trimmed == "-0" {
        "0".to_string()
    } else {
        trimmed.to_string()
    }
}

fn pick_output_unit(q: &Quantity, used: &[&'static UnitSpec]) -> Option<&'static UnitSpec> {
    if let Some(p) = q.pref
        && p.dim == q.dim
    {
        return Some(p);
    }
    // If all inputs share the same length unit (e.g. `100 cm * 60 cm * 70 cm`), pick the matching area or volume unit.
    if q.dim == DimVec::AREA {
        if used.iter().all(|u| u.key == "cm") {
            return find_spec("cm2");
        }
        if used.iter().all(|u| u.key == "mm") {
            return find_spec("mm2");
        }
        return find_spec("m2");
    }
    if q.dim == DimVec::VOLUME {
        if used.iter().all(|u| u.key == "cm") {
            return find_spec("cm3");
        }
        if used.iter().all(|u| u.key == "mm") {
            return find_spec("mm3");
        }
        let liters = (&q.base_val * RBig::from(1000)).to_f64().value().abs();
        if liters < 1.0 {
            return find_spec("mL");
        }
        if liters < 10_000.0 {
            return find_spec("L");
        }
        return find_spec("m3");
    }
    if q.dim == DimVec::LENGTH {
        return find_spec("m");
    }
    if q.dim == DimVec::MASS {
        return find_spec("kg");
    }
    None
}

#[derive(Debug, Clone)]
pub struct UnitEvalOutcome {
    pub display: String,
    pub latex: String,
    pub approx_f64: f64,
    pub alt_note: Option<String>,
    pub dim_kind: String,
    pub output_unit_key: String,
    pub output_unit_symbol: String,
    pub source_units: Vec<String>,
    pub available_units: Vec<String>,
    pub term_factors: Vec<UnitTermFactor>,
    pub quantity_label: Option<String>,
    pub steps: Vec<(String, String)>,
}

fn format_int_sep(n: i64) -> String {
    let s = n.abs().to_string();
    let mut out = String::with_capacity(s.len() + s.len() / 3);
    for (i, ch) in s.chars().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    out.chars().rev().collect()
}

fn quantity_label_for_dim(dim: DimVec) -> Option<String> {
    match (dim.length, dim.mass) {
        (-3, 1) => Some("Massa jenis (ρ)".into()),
        (2, 1) => Some("Momen inersia (I)".into()),
        (0, 2) => Some("Hasil kali dua massa (m₁·m₂)".into()),
        (-2, 1) => Some("Massa per luas".into()),
        (-1, 1) => Some("Massa per panjang (λ)".into()),
        (1, 1) => Some("Momen massa (m·r)".into()),
        _ => None,
    }
}

fn available_units_for_dim(dim: DimVec) -> (&'static str, Vec<String>) {
    match (dim.length, dim.mass) {
        (1, 0) => (
            "length",
            ["km", "hm", "dam", "m", "dm", "cm", "mm"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
        ),
        (2, 0) => (
            "area",
            ["km2", "ha", "are", "m2", "dm2", "cm2", "mm2"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
        ),
        (3, 0) => (
            "volume",
            ["m3", "L", "dL", "cL", "mL", "mm3"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
        ),
        (0, 1) => (
            "mass",
            ["ton", "kw", "kg", "hg", "dag", "g", "dg", "cg", "mg"]
                .iter()
                .map(|s| s.to_string())
                .collect(),
        ),
        _ => ("scalar", Vec::new()),
    }
}

fn format_pow_plain(sym: &str, exp: i8) -> String {
    match exp {
        1 => sym.to_string(),
        2 => format!("{sym}²"),
        3 => format!("{sym}³"),
        n => format!("{sym}^{n}"),
    }
}

fn format_pow_latex(sym: &str, exp: i8) -> String {
    match exp {
        1 => format!(r"\text{{{sym}}}"),
        n => format!(r"\text{{{sym}}}^{{{n}}}"),
    }
}

fn format_compound_si_unit(dim: DimVec) -> (String, String) {
    let mut num_plain = Vec::new();
    let mut den_plain = Vec::new();
    let mut num_latex = Vec::new();
    let mut den_latex = Vec::new();

    if dim.mass > 0 {
        num_plain.push(format_pow_plain("kg", dim.mass));
        num_latex.push(format_pow_latex("kg", dim.mass));
    } else if dim.mass < 0 {
        den_plain.push(format_pow_plain("kg", -dim.mass));
        den_latex.push(format_pow_latex("kg", -dim.mass));
    }

    if dim.length > 0 {
        num_plain.push(format_pow_plain("m", dim.length));
        num_latex.push(format_pow_latex("m", dim.length));
    } else if dim.length < 0 {
        den_plain.push(format_pow_plain("m", -dim.length));
        den_latex.push(format_pow_latex("m", -dim.length));
    }

    let plain = match (num_plain.is_empty(), den_plain.is_empty()) {
        (false, true) => num_plain.join("·"),
        (false, false) => format!("{}/{}", num_plain.join("·"), den_plain.join("·")),
        (true, false) => format!("1/{}", den_plain.join("·")),
        (true, true) => String::new(),
    };
    let latex = match (num_latex.is_empty(), den_latex.is_empty()) {
        (false, true) => num_latex.join(r"\cdot "),
        (false, false) => format!(
            r"\frac{{{}}}{{{}}}",
            num_latex.join(r"\cdot "),
            den_latex.join(r"\cdot ")
        ),
        (true, false) => format!(r"\frac{{1}}{{{}}}", den_latex.join(r"\cdot ")),
        (true, true) => String::new(),
    };
    (plain, latex)
}

pub fn eval_unit_expr_str(
    expr: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<UnitEvalOutcome, String> {
    eval_unit_expr_with_target(expr, env, None)
}

pub fn eval_unit_expr_with_target(
    expr: &str,
    env: &BTreeMap<String, ExactValue>,
    target_unit: Option<&str>,
) -> Result<UnitEvalOutcome, String> {
    let (tokens, _) =
        tokenize_unit_expr(expr, env).ok_or_else(|| "Bukan ekspresi satuan".to_string())?;
    let mut parser = UnitParser {
        tokens,
        pos: 0,
        used_units: Vec::new(),
        term_factors: Vec::new(),
        pending_op: String::new(),
    };
    let q = parser.parse_add_sub()?;
    if parser.pos != parser.tokens.len() {
        return Err("Token tak terduga di akhir ekspresi satuan".into());
    }
    let term_factors = parser.term_factors;
    let quantity_label = quantity_label_for_dim(q.dim);

    let mut source_units: Vec<String> = Vec::new();
    for u in &parser.used_units {
        // Normalize aliases like cm3->mL, dm3->L for staircase rung matching
        let canon = match u.key {
            "cm3" => "mL",
            "dm3" => "L",
            other => other,
        };
        if !source_units.iter().any(|s| s == canon) {
            source_units.push(canon.to_string());
        }
    }

    if q.dim == DimVec::SCALAR {
        let num_str = rbig_to_clean_string(&q.base_val);
        let approx = q.base_val.to_f64().value();
        return Ok(UnitEvalOutcome {
            display: num_str.clone(),
            latex: num_str.clone(),
            approx_f64: approx,
            alt_note: Some("Rasio tanpa satuan".into()),
            dim_kind: "scalar".into(),
            output_unit_key: String::new(),
            output_unit_symbol: String::new(),
            source_units,
            available_units: Vec::new(),
            term_factors,
            quantity_label,
            steps: vec![("Hasil rasio eksak".into(), num_str)],
        });
    }

    let chosen_target = target_unit
        .and_then(lookup_unit)
        .filter(|u| u.dim == q.dim);
    let Some(out_unit) = chosen_target.or_else(|| pick_output_unit(&q, &parser.used_units)) else {
        // Compound SI dimension (e.g. `21 kg * 96 g = 2.016 kg²`, `10 kg / 2 m³ = 5 kg/m³`).
        let (unit_plain, unit_latex) = format_compound_si_unit(q.dim);
        let num_str = rbig_to_clean_string(&q.base_val);
        let approx = q.base_val.to_f64().value();
        let display = format!("{num_str} {unit_plain}");
        let latex = format!("{num_str}\\,{unit_latex}");
        let note = match &quantity_label {
            Some(ql) => format!("Satuan gabungan SI ({unit_plain}) · {ql}"),
            None => format!("Satuan gabungan SI ({unit_plain})"),
        };
        return Ok(UnitEvalOutcome {
            display,
            latex: latex.clone(),
            approx_f64: approx,
            alt_note: Some(note),
            dim_kind: "scalar".into(),
            output_unit_key: unit_plain.clone(),
            output_unit_symbol: unit_plain,
            source_units,
            available_units: Vec::new(),
            term_factors,
            quantity_label,
            steps: vec![
                ("Ekspresi awal".into(), expr.replace('*', r" \cdot ")),
                ("Hasil eksak dalam satuan gabungan SI".into(), latex),
            ],
        });
    };
    let val_in_out = &q.base_val / out_unit.to_base_ratio();
    let num_str = rbig_to_clean_string(&val_in_out);
    let approx = val_in_out.to_f64().value();
    let (dim_kind, available_units) = available_units_for_dim(q.dim);

    let display = format!("{num_str} {}", out_unit.symbol);
    let latex = format!("{num_str}\\,{}", out_unit.latex);

    // Build practical secondary note (e.g. `= 420 L` for `420000 cm³`, `= 3.44 m²` for `34400 cm²`)
    let alt_note = match q.dim {
        DimVec::VOLUME => {
            let liters = &q.base_val * RBig::from(1000);
            let l_str = rbig_to_clean_string(&liters);
            let m3_str = rbig_to_clean_string(&q.base_val);
            if out_unit.key == "L" {
                let ml = &q.base_val * RBig::from(1_000_000);
                Some(format!("= {} mL ({m3_str} m³)", rbig_to_clean_string(&ml)))
            } else if out_unit.key == "mL" || out_unit.key == "cm3" {
                Some(format!("= {l_str} L ({m3_str} m³)"))
            } else {
                Some(format!("= {l_str} L ({m3_str} m³)"))
            }
        }
        DimVec::AREA => {
            if out_unit.key != "m2" {
                Some(format!("= {} m²", rbig_to_clean_string(&q.base_val)))
            } else {
                let cm2 = &q.base_val * RBig::from(10_000);
                Some(format!("= {} cm²", rbig_to_clean_string(&cm2)))
            }
        }
        DimVec::LENGTH => {
            if out_unit.key != "m" {
                Some(format!("= {} m", rbig_to_clean_string(&q.base_val)))
            } else {
                let cm = &q.base_val * RBig::from(100);
                Some(format!("= {} cm", rbig_to_clean_string(&cm)))
            }
        }
        DimVec::MASS => {
            if out_unit.key != "kg" {
                Some(format!("= {} kg", rbig_to_clean_string(&q.base_val)))
            } else {
                let g = &q.base_val * RBig::from(1000);
                Some(format!("= {} g", rbig_to_clean_string(&g)))
            }
        }
        _ => None,
    };

    let base_sym = match q.dim {
        DimVec::LENGTH => r"\text{m}",
        DimVec::AREA => r"\text{m}^2",
        DimVec::VOLUME => r"\text{m}^3",
        DimVec::MASS => r"\text{kg}",
        _ => "",
    };
    let steps = vec![
        ("Ekspresi awal".into(), expr.replace('*', r" \cdot ")),
        (
            "Nilai eksak dalam satuan dasar SI".into(),
            format!("{}\\,{base_sym}", rbig_to_clean_string(&q.base_val)),
        ),
        (
            format!("Hasil akhir dalam {}", out_unit.symbol),
            latex.clone(),
        ),
    ];

    let canon_out_key = match out_unit.key {
        "cm3" => "mL",
        "dm3" => "L",
        k => k,
    };

    Ok(UnitEvalOutcome {
        display,
        latex,
        approx_f64: approx,
        alt_note,
        dim_kind: dim_kind.into(),
        output_unit_key: canon_out_key.into(),
        output_unit_symbol: out_unit.symbol.into(),
        source_units,
        available_units,
        term_factors,
        quantity_label,
        steps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_mm_vs_algebra_variable_without_collision() {
        let empty = BTreeMap::new();
        // Standalone `mm` or `2mm` (no space) -> NOT a unit expression (stays algebra m*m)!
        assert!(!is_unit_expr_str("mm", &empty));
        assert!(!is_unit_expr_str("2mm", &empty));
        assert!(!is_unit_expr_str("y = mx + c", &empty));
        assert!(!is_unit_expr_str("5 m", &empty));

        // Explicit `\text{mm}` ALWAYS wins as millimeter, even if `m = 5` is defined!
        let mut with_m = BTreeMap::new();
        with_m.insert("m".to_string(), ExactValue::from_int(5));
        assert!(is_unit_expr_str(r"12\text{mm}", &with_m));
        // Plain `12 mm` yields to board variable `m = 5`!
        assert!(!is_unit_expr_str("12 mm", &with_m));
        // Plain `12 mm` with no board var `m` IS millimeter!
        assert!(is_unit_expr_str("12 mm", &empty));
    }

    #[test]
    fn evaluates_mixed_units_bathtub_volume_and_rejects_mismatch() {
        let empty = BTreeMap::new();
        let len = eval_unit_expr_str("1 km + 250 m - 50 cm", &empty).expect("mixed length");
        assert_eq!(len.display, "1.2495 km");

        // Bathtub 100 cm * 60 cm * 70 cm = 420000 cm³ (= 420 L)
        let tub = eval_unit_expr_str(r"100\text{cm} * 60\text{cm} * 70\text{cm}", &empty)
            .expect("bathtub volume");
        assert_eq!(tub.display, "420000 cm³");
        assert!(tub.alt_note.as_deref().unwrap_or("").contains("420 L"));

        // Dimension collision: meters + liters MUST error cleanly!
        let err = eval_unit_expr_str(r"5\text{m} + 2\text{L}", &empty).unwrap_err();
        assert!(err.contains("tidak sejenis"));

        // Target output unit switching (`km` vs `m` vs `cm`) + card merge!
        let merged = crate::expr::merge_expr_strs(r"10\text{cm}", crate::expr::BinaryOp::Add, r"1\text{m}")
            .expect("merge unit cards");
        let in_m = eval_unit_expr_with_target(&merged, &empty, Some("m")).expect("in m");
        assert_eq!(in_m.display, "1.1 m");
        let in_km = eval_unit_expr_with_target("1 km + 250 m", &empty, Some("km")).expect("in km");
        assert_eq!(in_km.display, "1.25 km");
        let in_m2 = eval_unit_expr_with_target("1 km + 250 m", &empty, Some("m")).expect("in m2");
        assert_eq!(in_m2.display, "1250 m");

        // Full mass ladder (`ton`, `kw`, `kg`, `hg/ons`, `dag`, `g`, `dg`, `cg`, `mg`)
        let mass = eval_unit_expr_with_target(
            r"1\text{kg} + 5\text{hg} + 20\text{dag} + 50\text{dg} + 500\text{cg}",
            &empty,
            Some("g"),
        )
        .expect("full mass ladder");
        assert_eq!(mass.display, "1710 g");
        let ton_kw = eval_unit_expr_with_target(r"1\text{ton} + 2\text{kw}", &empty, Some("kg"))
            .expect("ton + kuintal");
        assert_eq!(ton_kw.display, "1200 kg");

        // Compound SI dimensions (`21 kg * 96 g = 2.016 kg²`, `10 kg / 2 m³ = 5 kg/m³`)
        let kg2 = eval_unit_expr_str(r"21\text{kg} * 96\text{g}", &empty).expect("kg * g -> kg²");
        assert_eq!(kg2.display, "2.016 kg²");
        let density = eval_unit_expr_str(r"10\text{kg} / 2\text{m}^3", &empty).expect("density");
        assert_eq!(density.display, "5 kg/m³");
    }
}
