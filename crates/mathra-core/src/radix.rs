//! Pure-Rust exact Multi-Base (Binary, Octal, Decimal, Hexadecimal), Two's Complement,
//! Bitwise (`AND`, `OR`, `XOR`, `NOT`, `<<`, `>>`), and Modulo arithmetic engine for Mathra.
//!
//! Uses 100% exact `i128` integer math with checked overflow guards and zero floating-point drift.

use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::steps::{LinearStep, LinearStepKind};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixDivRow {
    pub dividend: String,
    pub divisor: u32,
    pub quotient: String,
    pub remainder: u32,
    pub remainder_digit: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixBitWeight {
    pub weight: u64,
    pub bit: u8,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixNibble {
    pub bits: String,
    pub hex_digit: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixBitRow {
    pub label: String,
    pub bits: String,
    pub is_carry: bool,
    pub is_result: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixVisualTrace {
    /// `"convert"` | `"twos"` | `"bitwise"` | `"modulo"`
    pub kind: String,
    pub bit_width: u8,
    pub dec_str: String,
    pub bin_grouped: String,
    pub oct_str: String,
    pub hex_str: String,
    #[serde(default)]
    pub division_rows: Vec<RadixDivRow>,
    #[serde(default)]
    pub power_weights: Vec<RadixBitWeight>,
    #[serde(default)]
    pub nibbles: Vec<RadixNibble>,
    #[serde(default)]
    pub bit_rows: Vec<RadixBitRow>,
    #[serde(default)]
    pub summary_note: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RadixEvalResult {
    pub value: i128,
    pub bit_width: u8,
    pub dec_str: String,
    pub bin_str: String,
    pub bin_grouped: String,
    pub oct_str: String,
    pub hex_str: String,
    pub display: String,
    pub latex: String,
    pub expr_latex: String,
    pub badge: String,
    pub steps: Vec<LinearStep>,
    pub visual: RadixVisualTrace,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TargetBase {
    Auto,
    Bin,
    Oct,
    Dec,
    Hex,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum RadixOp {
    And,
    Or,
    Xor,
    Nand,
    Nor,
    Shl,
    Shr,
    Add,
    Sub,
    Mul,
    Mod,
}

impl RadixOp {
    fn symbol(self) -> &'static str {
        match self {
            Self::And => "AND",
            Self::Or => "OR",
            Self::Xor => "XOR",
            Self::Nand => "NAND",
            Self::Nor => "NOR",
            Self::Shl => "<<",
            Self::Shr => ">>",
            Self::Add => "+",
            Self::Sub => "-",
            Self::Mul => "*",
            Self::Mod => "mod",
        }
    }

    fn latex(self) -> &'static str {
        match self {
            Self::And => r"\;\text{AND}\;",
            Self::Or => r"\;\text{OR}\;",
            Self::Xor => r"\;\text{XOR}\;",
            Self::Nand => r"\;\text{NAND}\;",
            Self::Nor => r"\;\text{NOR}\;",
            Self::Shl => r" \ll ",
            Self::Shr => r" \gg ",
            Self::Add => " + ",
            Self::Sub => " - ",
            Self::Mul => r" \times ",
            Self::Mod => r"\;\text{mod}\;",
        }
    }
}

/// Cleans MathLive/LaTeX decorations into a plain ASCII token string for radix parsing.
fn normalize_radix_input(raw: &str) -> String {
    let mut s = raw.trim().to_string();
    // Unwrap \text{...}, \mathrm{...}, \operatorname{...}
    for macro_name in [r"\operatorname{", r"\mathrm{", r"\text{"] {
        while let Some(pos) = s.find(macro_name) {
            let after = pos + macro_name.len();
            if let Some(rel_end) = s[after..].find('}') {
                let inner = s[after..after + rel_end].to_string();
                let mut next = String::with_capacity(s.len());
                next.push_str(&s[..pos]);
                next.push(' ');
                next.push_str(&inner);
                next.push(' ');
                next.push_str(&s[after + rel_end + 1..]);
                s = next;
            } else {
                break;
            }
        }
    }
    s = s
        .replace(r"\ll", "<<")
        .replace(r"\gg", ">>")
        .replace(r"\cdot", "*")
        .replace(r"\times", "*")
        .replace('×', "*")
        .replace('−', "-")
        .replace('–', "-")
        .replace('⊕', " XOR ")
        .replace(r"\oplus", " XOR ")
        .replace(r"\bmod", " mod ")
        .replace(r"\,", " ")
        .replace(r"\;", " ")
        .replace(r"\ ", " ")
        .replace(r"\_", "_");
    // Collapse whitespace
    s.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Returns `true` when `input` unambiguously belongs to the multi-base / bitwise / modulo domain,
/// while strictly avoiding collisions with algebra (`2x + 5 = 15`), matrices, calculus, or SI units.
#[must_use]
pub fn is_radix_expr_str(input: &str) -> bool {
    let raw = input.trim();
    if raw.is_empty()
        || raw.contains(r"\begin{")
        || raw.contains(r"\int")
        || raw.contains(r"\lim")
        || raw.contains(r"\sum")
        || raw.contains(r"\prod")
        || raw.contains('=')
        || raw.contains(';')
        || crate::human_methods::is_truth_table_str(raw)
    {
        return false;
    }

    let s = normalize_radix_input(raw);
    let lower = s.to_ascii_lowercase();

    // Reject single `<` or `>` inequalities while allowing `<<` and `>>` shift operators
    let without_shifts = lower.replace("<<", " ").replace(">>", " ");
    if without_shifts.contains('<') || without_shifts.contains('>') {
        return false;
    }

    // Check explicit radix prefixes: 0b..., 0o..., 0x...
    for tok in lower.split(|c: char| c.is_whitespace() || matches!(c, '+' | '-' | '*' | '(' | ')' | '~')) {
        let t = tok.trim();
        if t.starts_with("0b") || t.starts_with("0o") || t.starts_with("0x") {
            return true;
        }
        // Subscript base notation: 101010_2, 2A_16, 52_{8} (must contain valid digits for the base,
        // never matching arbitrary-base logarithms like `log_2(8)` or `\log_{16}(x)`).
        if let Some((digits, base_part)) = t.rsplit_once('_') {
            let b = base_part.trim_matches(|c| c == '{' || c == '}');
            let body = digits.replace('_', "");
            let valid_digits = !body.is_empty()
                && match b {
                    "2" => body.chars().all(|c| matches!(c, '0' | '1')),
                    "8" => body.chars().all(|c| matches!(c, '0'..='7')),
                    "10" => body.chars().all(|c| c.is_ascii_digit()),
                    "16" => {
                        body.chars().all(|c| c.is_ascii_hexdigit())
                            && (body.len() >= 2 || body.chars().all(|c| c.is_ascii_digit()))
                    }
                    _ => false,
                };
            if valid_digits {
                return true;
            }
        }
    }

    // Explicit `to bin|hex|oct|dec` conversion
    if lower.contains(" to bin")
        || lower.contains(" to hex")
        || lower.contains(" to oct")
        || lower.contains(" to dec")
        || lower.contains(" to biner")
        || lower.contains(" to hexa")
        || lower.contains(" to oktal")
        || lower.contains(" to desimal")
        || lower.starts_with("twos(")
        || lower.starts_with("2s(")
    {
        return true;
    }

    // Explicit bitwise / shift / modulo operators
    if lower.contains("<<") || lower.contains(">>") || lower.contains('~') {
        return true;
    }
    let words: Vec<&str> = lower.split_whitespace().collect();
    if words
        .iter()
        .any(|w| matches!(*w, "and" | "or" | "xor" | "not" | "nand" | "nor" | "mod"))
    {
        return true;
    }
    false
}

#[derive(Debug, Clone)]
struct ParsedLiteral {
    value: i128,
    base: u32,
    raw: String,
}

fn parse_radix_literal(tok: &str) -> Result<ParsedLiteral, MathError> {
    let raw = tok.trim();
    let cleaned = raw.trim_matches(|c| c == '(' || c == ')').replace('_', "");
    if cleaned.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Operand bilangan basis kosong.".to_string(),
        ));
    }

    // Check subscript base notation BEFORE stripping underscores: e.g. `101010_2` or `2A_{16}`
    let no_parens = raw.trim_matches(|c| c == '(' || c == ')');
    if let Some((num_part, base_part)) = no_parens.rsplit_once('_') {
        let b_str = base_part.trim_matches(|c| c == '{' || c == '}');
        if let Ok(base) = b_str.parse::<u32>()
            && matches!(base, 2 | 8 | 10 | 16)
        {
            let neg = num_part.starts_with('-');
            let body = num_part.trim_start_matches(['-', '+']).replace('_', "");
            if body.is_empty() {
                return Err(MathError::InvalidStepInput(format!(
                    "Digit bilangan basis-{base} tidak boleh kosong: `{raw}`"
                )));
            }
            let mag = i128::from_str_radix(&body, base).map_err(|_| {
                MathError::InvalidStepInput(format!(
                    "Digit tidak valid untuk basis-{base}: `{raw}`"
                ))
            })?;
            let value = if neg {
                mag.checked_neg().ok_or_else(|| {
                    MathError::InvalidStepInput("Angka basis terlalu besar (overflow).".into())
                })?
            } else {
                mag
            };
            return Ok(ParsedLiteral {
                value,
                base,
                raw: no_parens.to_string(),
            });
        }
    }

    let neg = cleaned.starts_with('-');
    let body = cleaned.trim_start_matches(['-', '+']);
    let lower = body.to_ascii_lowercase();

    let (base, digits) = if let Some(rest) = lower.strip_prefix("0b") {
        (2u32, rest)
    } else if let Some(rest) = lower.strip_prefix("0o") {
        (8u32, rest)
    } else if let Some(rest) = lower.strip_prefix("0x") {
        (16u32, rest)
    } else {
        (10u32, lower.as_str())
    };

    if digits.is_empty() {
        return Err(MathError::InvalidStepInput(format!(
            "Bilangan basis-{base} belum memiliki digit: `{raw}`"
        )));
    }

    let mag = i128::from_str_radix(digits, base).map_err(|_| {
        MathError::InvalidStepInput(format!(
            "Digit `{raw}` tidak sah untuk bilangan basis-{base}."
        ))
    })?;
    let value = if neg {
        mag.checked_neg().ok_or_else(|| {
            MathError::InvalidStepInput("Angka basis terlalu besar (overflow).".into())
        })?
    } else {
        mag
    };

    Ok(ParsedLiteral {
        value,
        base,
        raw: no_parens.to_string(),
    })
}

fn choose_bit_width(values: &[i128]) -> u8 {
    let fits_8 = values.iter().all(|&v| (-128..=255).contains(&v));
    if fits_8 {
        return 8;
    }
    let fits_16 = values.iter().all(|&v| (-32_768..=65_535).contains(&v));
    if fits_16 {
        return 16;
    }
    32
}

fn mask_bits(val: i128, width: u8) -> u128 {
    let mask = (1u128 << (width as u32)) - 1;
    (val as u128) & mask
}

fn to_bin_padded(val: i128, width: u8) -> String {
    let u = mask_bits(val, width);
    format!("{u:0>w$b}", w = width as usize)
}

fn group_nibbles(bin: &str) -> String {
    let pad = (4 - (bin.len() % 4)) % 4;
    let full = format!("{}{bin}", "0".repeat(pad));
    full.as_bytes()
        .chunks(4)
        .map(|c| std::str::from_utf8(c).unwrap_or(""))
        .collect::<Vec<_>>()
        .join(" ")
}

fn build_nibbles(bin: &str) -> Vec<RadixNibble> {
    let pad = (4 - (bin.len() % 4)) % 4;
    let full = format!("{}{bin}", "0".repeat(pad));
    full.as_bytes()
        .chunks(4)
        .map(|chunk| {
            let bits = std::str::from_utf8(chunk).unwrap_or("0000").to_string();
            let v = u8::from_str_radix(&bits, 2).unwrap_or(0);
            RadixNibble {
                bits,
                hex_digit: format!("{v:X}"),
            }
        })
        .collect()
}

fn build_division_rows(n: u128, base: u32) -> Vec<RadixDivRow> {
    let b = base as u128;
    let mut rows = Vec::new();
    let mut cur = n;
    if cur == 0 {
        rows.push(RadixDivRow {
            dividend: "0".into(),
            divisor: base,
            quotient: "0".into(),
            remainder: 0,
            remainder_digit: "0".into(),
        });
        return rows;
    }
    while cur > 0 && rows.len() < 16 {
        let q = cur / b;
        let r = (cur % b) as u32;
        rows.push(RadixDivRow {
            dividend: cur.to_string(),
            divisor: base,
            quotient: q.to_string(),
            remainder: r,
            remainder_digit: format!("{r:X}"),
        });
        cur = q;
    }
    rows
}

fn build_power_weights(bin: &str) -> Vec<RadixBitWeight> {
    let len = bin.len();
    if len > 16 {
        return Vec::new();
    }
    bin.chars()
        .enumerate()
        .map(|(i, ch)| {
            let exp = (len - 1 - i) as u32;
            RadixBitWeight {
                weight: 1u64 << exp,
                bit: if ch == '1' { 1 } else { 0 },
            }
        })
        .collect()
}

fn strip_target_suffix(s: &str) -> (&str, TargetBase) {
    let lower = s.to_ascii_lowercase();
    for (suffix, target) in [
        (" to binary", TargetBase::Bin),
        (" to biner", TargetBase::Bin),
        (" to bin", TargetBase::Bin),
        (" to hexa", TargetBase::Hex),
        (" to hex", TargetBase::Hex),
        (" to oktal", TargetBase::Oct),
        (" to oct", TargetBase::Oct),
        (" to desimal", TargetBase::Dec),
        (" to dec", TargetBase::Dec),
    ] {
        if lower.ends_with(suffix) {
            let cut = s.len() - suffix.len();
            return (s[..cut].trim(), target);
        }
    }
    (s.trim(), TargetBase::Auto)
}

fn parse_op_token(tok: &str) -> Option<RadixOp> {
    match tok.to_ascii_uppercase().as_str() {
        "AND" | "&" => Some(RadixOp::And),
        "OR" | "|" => Some(RadixOp::Or),
        "XOR" => Some(RadixOp::Xor),
        "NAND" => Some(RadixOp::Nand),
        "NOR" => Some(RadixOp::Nor),
        "<<" => Some(RadixOp::Shl),
        ">>" => Some(RadixOp::Shr),
        "+" => Some(RadixOp::Add),
        "-" => Some(RadixOp::Sub),
        "*" => Some(RadixOp::Mul),
        "MOD" => Some(RadixOp::Mod),
        _ => None,
    }
}

/// Inserts spaces around binary symbols (`<<`, `>>`, `+`, `*`, `&`, `|`, `~`) while preserving
/// unary leading `-` on numeric literals.
fn tokenize_radix(core: &str) -> Vec<String> {
    let mut spaced = String::with_capacity(core.len() + 12);
    let chars: Vec<char> = core.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if i + 1 < chars.len() && chars[i] == '<' && chars[i + 1] == '<' {
            spaced.push_str(" << ");
            i += 2;
            continue;
        }
        if i + 1 < chars.len() && chars[i] == '>' && chars[i + 1] == '>' {
            spaced.push_str(" >> ");
            i += 2;
            continue;
        }
        match chars[i] {
            '+' | '*' | '&' | '|' | '~' => {
                spaced.push(' ');
                spaced.push(chars[i]);
                spaced.push(' ');
            }
            '-' => {
                let prev_non_ws = spaced.chars().rev().find(|c| !c.is_whitespace());
                let is_unary = matches!(prev_non_ws, None | Some('+' | '-' | '*' | '&' | '|' | '~' | '(' | '<' | '>'));
                if is_unary {
                    spaced.push('-');
                } else {
                    spaced.push_str(" - ");
                }
            }
            c => spaced.push(c),
        }
        i += 1;
    }
    spaced.split_whitespace().map(str::to_string).collect()
}

fn format_display_and_latex(
    val: i128,
    width: u8,
    target: TargetBase,
    input_base: u32,
    is_mod: bool,
) -> (String, String, String, String, String, String) {
    let u = mask_bits(val, width);
    let hex_digits = (width as usize) / 4;
    let dec_str = val.to_string();
    let bin_str = to_bin_padded(val, width);
    let bin_grouped = group_nibbles(&bin_str);
    let oct_str = format!("0o{u:o}");
    let hex_str = format!("0x{u:0>w$X}", w = hex_digits);

    if is_mod {
        let disp = format!("{val}");
        let ltx = format!("{val}");
        return (dec_str, bin_str, bin_grouped, oct_str, hex_str, disp + "||" + &ltx);
    }

    let (display, latex) = match target {
        TargetBase::Bin => (
            format!("0b{bin_grouped} ({dec_str}₁₀ · {hex_str})"),
            format!(r"\text{{0b}}{bin_str}\;(\text{{{hex_str}}})"),
        ),
        TargetBase::Hex => (
            format!("{hex_str} ({dec_str}₁₀ · 0b{bin_grouped})"),
            format!(r"\text{{{hex_str}}}\;({dec_str}_{{10}})"),
        ),
        TargetBase::Oct => (
            format!("{oct_str} ({dec_str}₁₀ · {hex_str})"),
            format!(r"\text{{{oct_str}}}\;({dec_str}_{{10}})"),
        ),
        TargetBase::Dec => (
            format!("{dec_str} ({hex_str} · 0b{bin_grouped})"),
            format!(r"{dec_str}_{{10}}\;(\text{{{hex_str}}})"),
        ),
        TargetBase::Auto => {
            if val < 0 {
                (
                    format!("0b{bin_grouped} (Two's {width}-bit · {hex_str})"),
                    format!(r"\text{{0b}}{bin_str}\;(\text{{{hex_str}}})"),
                )
            } else if input_base == 10 {
                (
                    format!("0b{bin_grouped} ({hex_str} · {oct_str})"),
                    format!(r"\text{{0b}}{bin_str}\;(\text{{{hex_str}}})"),
                )
            } else {
                (
                    format!("{dec_str} ({hex_str} · 0b{bin_grouped})"),
                    format!(r"{dec_str}_{{10}}\;(\text{{{hex_str}}})"),
                )
            }
        }
    };
    (dec_str, bin_str, bin_grouped, oct_str, hex_str, display + "||" + &latex)
}

/// Evaluates any multi-base, Two's Complement, Bitwise, Shift, or Modulo expression exactly.
pub fn eval_radix_expr_str(input: &str) -> Result<RadixEvalResult, MathError> {
    let norm = normalize_radix_input(input);
    if norm.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Ekspresi basis bilangan kosong.".to_string(),
        ));
    }

    // Special form: twos(-18) or 2s(-18)
    let lower = norm.to_ascii_lowercase();
    if (lower.starts_with("twos(") || lower.starts_with("2s(")) && norm.ends_with(')') {
        let open = norm.find('(').unwrap();
        let inner = &norm[open + 1..norm.len() - 1];
        let lit = parse_radix_literal(inner)?;
        return eval_single_radix(lit, TargetBase::Bin, true);
    }

    let (core, target) = strip_target_suffix(&norm);
    let tokens = tokenize_radix(core);
    if tokens.is_empty() {
        return Err(MathError::InvalidStepInput(
            "Ekspresi basis bilangan belum lengkap.".to_string(),
        ));
    }

    // 1. Unary NOT / ~
    if tokens.len() == 2 && matches!(tokens[0].to_ascii_uppercase().as_str(), "NOT" | "~") {
        let lit = parse_radix_literal(&tokens[1])?;
        let width = choose_bit_width(&[lit.value]);
        let a_u = mask_bits(lit.value, width);
        let mask = (1u128 << (width as u32)) - 1;
        let res_u = (!a_u) & mask;
        let res_val = res_u as i128;
        let a_bin = to_bin_padded(lit.value, width);
        let r_bin = to_bin_padded(res_val, width);
        let (dec_str, bin_str, bin_grouped, oct_str, hex_str, dl) =
            format_display_and_latex(res_val, width, target, lit.base, false);
        let (display, latex) = dl.split_once("||").unwrap();
        let nibbles = build_nibbles(&bin_str);
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Representasi {width}-bit dari {}", lit.raw),
                left_latex: r"\text{A}".to_string(),
                right_latex: format!(r"\text{{0b}}{a_bin}\;({}_{{10}})", lit.value),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Balik setiap bit (0 menjadi 1, dan 1 menjadi 0)".to_string(),
                left_latex: format!(r"\text{{NOT}}(\text{{0b}}{a_bin})"),
                right_latex: format!(r"\text{{0b}}{r_bin}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Hasil dalam 4 basis: DEC {dec_str}, HEX {hex_str}, OCT {oct_str}"),
                left_latex: r"\text{Hasil}".to_string(),
                right_latex: latex.to_string(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(RadixEvalResult {
            value: res_val,
            bit_width: width,
            dec_str: dec_str.clone(),
            bin_str,
            bin_grouped: bin_grouped.clone(),
            oct_str: oct_str.clone(),
            hex_str: hex_str.clone(),
            display: display.to_string(),
            latex: latex.to_string(),
            expr_latex: format!(r"\text{{NOT}}\;{}", lit.raw),
            badge: "Bitwise NOT".to_string(),
            steps,
            visual: RadixVisualTrace {
                kind: "bitwise".to_string(),
                bit_width: width,
                dec_str,
                bin_grouped,
                oct_str,
                hex_str,
                division_rows: Vec::new(),
                power_weights: build_power_weights(&r_bin),
                nibbles,
                bit_rows: vec![
                    RadixBitRow { label: format!("A ({})", lit.value), bits: a_bin, is_carry: false, is_result: false },
                    RadixBitRow { label: "NOT A".to_string(), bits: r_bin, is_carry: false, is_result: true },
                ],
                summary_note: format!("Bitwise NOT {width}-bit membalik semua bit."),
            },
        });
    }

    // 2. Binary expression: <lhs> <op> <rhs>
    if tokens.len() == 3
        && let Some(op) = parse_op_token(&tokens[1])
    {
        let left = parse_radix_literal(&tokens[0])?;
        let right = parse_radix_literal(&tokens[2])?;
        return eval_binary_radix(left, op, right, target);
    }

    // 3. Single literal conversion
    if tokens.len() == 1 {
        let lit = parse_radix_literal(&tokens[0])?;
        return eval_single_radix(lit, target, false);
    }

    Err(MathError::InvalidStepInput(format!(
        "Format ekspresi biner/hex tidak dikenali: `{input}`. Contoh: `42 to bin`, `0x2A + 0x0E`, `0b1010 XOR 0b0110`, `17 mod 5`."
    )))
}

fn eval_single_radix(
    lit: ParsedLiteral,
    target: TargetBase,
    force_twos: bool,
) -> Result<RadixEvalResult, MathError> {
    let width = choose_bit_width(&[lit.value]);
    let is_twos = force_twos || lit.value < 0;
    let (dec_str, bin_str, bin_grouped, oct_str, hex_str, dl) =
        format_display_and_latex(lit.value, width, target, lit.base, false);
    let (display, latex) = dl.split_once("||").unwrap();
    let nibbles = build_nibbles(&bin_str);

    if is_twos && lit.value < 0 {
        let mag = lit.value.unsigned_abs();
        let pos_bin = to_bin_padded(mag as i128, width);
        let inv_val = (!(mask_bits(mag as i128, width))) & ((1u128 << (width as u32)) - 1);
        let inv_bin = to_bin_padded(inv_val as i128, width);
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Tulis nilai positif +{mag} dalam biner {width}-bit"),
                left_latex: format!(r"+{mag}_{{10}}"),
                right_latex: format!(r"\text{{0b}}{pos_bin}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Langkah 1 (One's Complement): balik semua bit 0 ↔ 1".to_string(),
                left_latex: format!(r"\text{{NOT}}(\text{{0b}}{pos_bin})"),
                right_latex: format!(r"\text{{0b}}{inv_bin}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Langkah 2 (Two's Complement): tambahkan 1 → 0b{bin_grouped} ({hex_str})"),
                left_latex: format!(r"\text{{0b}}{inv_bin} + 1"),
                right_latex: format!(r"\text{{0b}}{bin_str}\;(\text{{{hex_str}}})"),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(RadixEvalResult {
            value: lit.value,
            bit_width: width,
            dec_str: dec_str.clone(),
            bin_str: bin_str.clone(),
            bin_grouped: bin_grouped.clone(),
            oct_str: oct_str.clone(),
            hex_str: hex_str.clone(),
            display: display.to_string(),
            latex: latex.to_string(),
            expr_latex: format!(r"\text{{Two's}}({})", lit.value),
            badge: format!("Two's Complement {width}-Bit"),
            steps,
            visual: RadixVisualTrace {
                kind: "twos".to_string(),
                bit_width: width,
                dec_str,
                bin_grouped: bin_grouped.clone(),
                oct_str,
                hex_str: hex_str.clone(),
                division_rows: Vec::new(),
                power_weights: Vec::new(),
                nibbles,
                bit_rows: vec![
                    RadixBitRow { label: format!("1. +{mag}"), bits: pos_bin, is_carry: false, is_result: false },
                    RadixBitRow { label: "2. Balik".into(), bits: inv_bin, is_carry: false, is_result: false },
                    RadixBitRow { label: "3. + 1".into(), bits: bin_str, is_carry: false, is_result: true },
                ],
                summary_note: format!("Bit paling kiri = 1 menandakan bilangan negatif ({} = {hex_str}).", lit.value),
            },
        });
    }

    let u = mask_bits(lit.value, width);
    let div_base = match target {
        TargetBase::Hex => 16,
        TargetBase::Oct => 8,
        _ => 2,
    };
    let div_rows = build_division_rows(lit.value.unsigned_abs(), div_base);
    let power_weights = build_power_weights(&bin_str);
    let active_weights: Vec<String> = power_weights
        .iter()
        .filter(|pw| pw.bit == 1)
        .map(|pw| pw.weight.to_string())
        .collect();
    let sum_expr = if active_weights.is_empty() {
        "0".to_string()
    } else {
        format!("{} = {}", active_weights.join(" + "), u)
    };

    let nib_explain = nibbles
        .iter()
        .map(|n| format!("{}={}", n.bits, n.hex_digit))
        .collect::<Vec<_>>()
        .join(", ");

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Identifikasi nilai desimal dari {} (basis-{})", lit.raw, lit.base),
            left_latex: lit.raw.clone(),
            right_latex: format!(r"{}_{{10}}", lit.value),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Pita bobot pangkat dua ({width}-bit): {sum_expr}"),
            left_latex: r"\text{Biner}".to_string(),
            right_latex: format!(r"\text{{0b}}{bin_str}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Kelompokkan 4-bit nibble ({nib_explain}) → {hex_str}, Oktal {oct_str}"),
            left_latex: r"\text{4 Basis}".to_string(),
            right_latex: latex.to_string(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(RadixEvalResult {
        value: lit.value,
        bit_width: width,
        dec_str: dec_str.clone(),
        bin_str,
        bin_grouped: bin_grouped.clone(),
        oct_str: oct_str.clone(),
        hex_str: hex_str.clone(),
        display: display.to_string(),
        latex: latex.to_string(),
        expr_latex: lit.raw,
        badge: match lit.base {
            2 => "Bilangan Biner".into(),
            8 => "Bilangan Oktal".into(),
            16 => "Bilangan Heksadesimal".into(),
            _ => "Konversi Basis".into(),
        },
        steps,
        visual: RadixVisualTrace {
            kind: "convert".to_string(),
            bit_width: width,
            dec_str,
            bin_grouped,
            oct_str,
            hex_str,
            division_rows: div_rows,
            power_weights,
            nibbles,
            bit_rows: Vec::new(),
            summary_note: format!("Bobot aktif: {sum_expr}"),
        },
    })
}

fn eval_binary_radix(
    left: ParsedLiteral,
    op: RadixOp,
    right: ParsedLiteral,
    target: TargetBase,
) -> Result<RadixEvalResult, MathError> {
    if op == RadixOp::Mod {
        if right.value == 0 {
            return Err(MathError::DivisionByZero);
        }
        let m = right.value.abs();
        let rem = left.value.rem_euclid(m);
        let q = (left.value - rem) / m;
        let width = choose_bit_width(&[left.value, right.value, rem]);
        let (dec_str, bin_str, bin_grouped, oct_str, hex_str, dl) =
            format_display_and_latex(rem, width, target, 10, true);
        let (display, latex) = dl.split_once("||").unwrap();
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!("Bagi {} dengan modulus {m}", left.value),
                left_latex: format!("{}", left.value),
                right_latex: format!(r"({q} \times {m}) + {rem}"),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("Sisa pembagian Euclidean adalah {rem} (0 ≤ {rem} < {m})"),
                left_latex: format!(r"{} \bmod {m}", left.value),
                right_latex: format!("{rem}"),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(RadixEvalResult {
            value: rem,
            bit_width: width,
            dec_str: dec_str.clone(),
            bin_str,
            bin_grouped: bin_grouped.clone(),
            oct_str: oct_str.clone(),
            hex_str: hex_str.clone(),
            display: display.to_string(),
            latex: latex.to_string(),
            expr_latex: format!(r"{} \bmod {}", left.raw, right.raw),
            badge: "Aritmetika Modulo".to_string(),
            steps,
            visual: RadixVisualTrace {
                kind: "modulo".to_string(),
                bit_width: width,
                dec_str,
                bin_grouped,
                oct_str,
                hex_str,
                division_rows: vec![RadixDivRow {
                    dividend: left.value.to_string(),
                    divisor: m.min(u32::MAX as i128) as u32,
                    quotient: q.to_string(),
                    remainder: rem.min(u32::MAX as i128) as u32,
                    remainder_digit: rem.to_string(),
                }],
                power_weights: Vec::new(),
                nibbles: Vec::new(),
                bit_rows: Vec::new(),
                summary_note: format!("{} = ({q} × {m}) + {rem}", left.value),
            },
        });
    }

    let prelim_width = choose_bit_width(&[left.value, right.value]);
    let a_u = mask_bits(left.value, prelim_width);
    let b_u = mask_bits(right.value, prelim_width);
    let mask = (1u128 << (prelim_width as u32)) - 1;

    let res_val: i128 = match op {
        RadixOp::And => (a_u & b_u) as i128,
        RadixOp::Or => (a_u | b_u) as i128,
        RadixOp::Xor => (a_u ^ b_u) as i128,
        RadixOp::Nand => ((!(a_u & b_u)) & mask) as i128,
        RadixOp::Nor => ((!(a_u | b_u)) & mask) as i128,
        RadixOp::Shl => {
            if right.value < 0 || right.value >= 64 {
                return Err(MathError::InvalidStepInput(
                    "Jumlah geser bit (<<) harus di antara 0 sampai 63.".to_string(),
                ));
            }
            ((a_u << (right.value as u32)) & mask) as i128
        }
        RadixOp::Shr => {
            if right.value < 0 || right.value >= 64 {
                return Err(MathError::InvalidStepInput(
                    "Jumlah geser bit (>>) harus di antara 0 sampai 63.".to_string(),
                ));
            }
            (a_u >> (right.value as u32)) as i128
        }
        RadixOp::Add => left.value.checked_add(right.value).ok_or_else(|| {
            MathError::InvalidStepInput("Hasil penjumlahan biner terlalu besar (overflow).".into())
        })?,
        RadixOp::Sub => left.value.checked_sub(right.value).ok_or_else(|| {
            MathError::InvalidStepInput("Hasil pengurangan biner terlalu besar (overflow).".into())
        })?,
        RadixOp::Mul => left.value.checked_mul(right.value).ok_or_else(|| {
            MathError::InvalidStepInput("Hasil perkalian biner terlalu besar (overflow).".into())
        })?,
        RadixOp::Mod => unreachable!(),
    };

    let width = if matches!(op, RadixOp::Add | RadixOp::Sub | RadixOp::Mul) {
        choose_bit_width(&[left.value, right.value, res_val])
    } else {
        prelim_width
    };

    let a_bin = to_bin_padded(left.value, width);
    let b_bin = to_bin_padded(right.value, width);
    let r_bin = to_bin_padded(res_val, width);
    let (dec_str, bin_str, bin_grouped, oct_str, hex_str, dl) =
        format_display_and_latex(res_val, width, target, left.base, false);
    let (display, latex) = dl.split_once("||").unwrap();
    let nibbles = build_nibbles(&bin_str);

    let mut bit_rows = Vec::new();
    if op == RadixOp::Add && left.value >= 0 && right.value >= 0 {
        let mut carries = vec!['0'; width as usize];
        let ab = a_bin.as_bytes();
        let bb = b_bin.as_bytes();
        let mut c = 0u8;
        for i in (0..width as usize).rev() {
            let sum = (ab[i] - b'0') + (bb[i] - b'0') + c;
            c = sum >> 1;
            if i > 0 {
                carries[i - 1] = if c == 1 { '1' } else { '0' };
            }
        }
        bit_rows.push(RadixBitRow {
            label: "Simpan".into(),
            bits: carries.into_iter().collect(),
            is_carry: true,
            is_result: false,
        });
    }

    bit_rows.push(RadixBitRow {
        label: format!("A ({})", left.value),
        bits: a_bin.clone(),
        is_carry: false,
        is_result: false,
    });
    if !matches!(op, RadixOp::Shl | RadixOp::Shr) {
        bit_rows.push(RadixBitRow {
            label: format!("{} B ({})", op.symbol(), right.value),
            bits: b_bin.clone(),
            is_carry: false,
            is_result: false,
        });
    }
    bit_rows.push(RadixBitRow {
        label: format!("Hasil ({res_val})"),
        bits: r_bin.clone(),
        is_carry: false,
        is_result: true,
    });

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Ubah operand ke biner {width}-bit: A = {} ({}), B = {} ({})", left.raw, left.value, right.raw, right.value),
            left_latex: format!(r"A = \text{{0b}}{a_bin}"),
            right_latex: format!(r"B = \text{{0b}}{b_bin}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Terapkan operasi {} bit per kolom", op.symbol()),
            left_latex: format!(r"\text{{0b}}{a_bin}{}\text{{0b}}{b_bin}", op.latex()),
            right_latex: format!(r"\text{{0b}}{r_bin}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: format!("Hasil akhir: DEC {dec_str} · BIN 0b{bin_grouped} · HEX {hex_str} · OCT {oct_str}"),
            left_latex: r"\text{Hasil}".to_string(),
            right_latex: latex.to_string(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(RadixEvalResult {
        value: res_val,
        bit_width: width,
        dec_str: dec_str.clone(),
        bin_str,
        bin_grouped: bin_grouped.clone(),
        oct_str: oct_str.clone(),
        hex_str: hex_str.clone(),
        display: display.to_string(),
        latex: latex.to_string(),
        expr_latex: format!(r"{}{}{}", left.raw, op.latex(), right.raw),
        badge: match op {
            RadixOp::Add => "Tambah Biner".into(),
            RadixOp::Sub => "Kurang Biner".into(),
            RadixOp::Mul => "Kali Biner".into(),
            RadixOp::Shl => "Shift Kiri (<<)".into(),
            RadixOp::Shr => "Shift Kanan (>>)".into(),
            _ => format!("Bitwise {}", op.symbol()),
        },
        steps,
        visual: RadixVisualTrace {
            kind: "bitwise".to_string(),
            bit_width: width,
            dec_str,
            bin_grouped,
            oct_str,
            hex_str: hex_str.clone(),
            division_rows: Vec::new(),
            power_weights: build_power_weights(&r_bin),
            nibbles,
            bit_rows,
            summary_note: format!("{} {} {} = {res_val} ({hex_str})", left.raw, op.symbol(), right.raw),
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn radix_detection_avoids_algebra_and_units() {
        assert!(is_radix_expr_str("0b101010"));
        assert!(is_radix_expr_str("0x2A + 0x0E"));
        assert!(is_radix_expr_str("42 to bin"));
        assert!(is_radix_expr_str("0b1100 XOR 0b0101"));
        assert!(is_radix_expr_str("17 mod 5"));
        assert!(is_radix_expr_str("0b00010101 << 2"));
        assert!(is_radix_expr_str("twos(-18)"));

        // Must NEVER collide with standard math, equations, inequalities, units, matrices
        assert!(!is_radix_expr_str("2x + 5 = 15"));
        assert!(!is_radix_expr_str("-2x < 6"));
        assert!(!is_radix_expr_str("3x >= 9"));
        assert!(!is_radix_expr_str(r"1\text{km} + 250\text{m}"));
        assert!(!is_radix_expr_str(r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}"));
        assert!(!is_radix_expr_str("360"));
        assert!(!is_radix_expr_str("x^2 - 5x + 6"));
        assert!(!is_radix_expr_str("log_2(8)"));
        assert!(!is_radix_expr_str(r"\log_{16}(256)"));
        assert!(is_radix_expr_str("101010_2"));
        assert!(is_radix_expr_str("2A_16"));
        assert!(is_radix_expr_str("52_{8}"));
    }

    #[test]
    fn radix_core_evaluations_are_exact() {
        let r1 = eval_radix_expr_str("42 to bin").unwrap();
        assert_eq!(r1.value, 42);
        assert_eq!(r1.bin_str, "00101010");
        assert_eq!(r1.hex_str, "0x2A");
        assert_eq!(r1.oct_str, "0o52");

        let r2 = eval_radix_expr_str("0x2A + 0x0E").unwrap();
        assert_eq!(r2.value, 56);
        assert_eq!(r2.hex_str, "0x38");

        let r3 = eval_radix_expr_str("0b11001010 XOR 0b00111100").unwrap();
        assert_eq!(r3.value, 246);
        assert_eq!(r3.hex_str, "0xF6");

        let r4 = eval_radix_expr_str("twos(-18)").unwrap();
        assert_eq!(r4.value, -18);
        assert_eq!(r4.bin_str, "11101110");
        assert_eq!(r4.hex_str, "0xEE");

        let r5 = eval_radix_expr_str("17 mod 5").unwrap();
        assert_eq!(r5.value, 2);

        assert!(eval_radix_expr_str("0b102").is_err());
        assert!(eval_radix_expr_str("17 mod 0").is_err());
    }
}
