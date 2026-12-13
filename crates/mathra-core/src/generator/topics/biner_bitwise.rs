use std::collections::BTreeMap;

use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::radix::{eval_radix_expr_str, is_radix_expr_str};

pub struct BinerBitwiseGenerator;

#[derive(Debug, Clone, Copy)]
enum BinerPattern {
    /// `N to bin` (Easy)
    DecToBin,
    /// `N to hex` (Easy)
    DecToHex,
    /// `0bXXXXXX AND 0bYYYYYY` (Medium)
    BitwiseAnd,
    /// `0bXXXXXX OR 0bYYYYYY` (Medium)
    BitwiseOr,
    /// `0bXXXXXXX XOR 0bYYYYYYY` (Hard)
    BitwiseXor,
    /// `0bXXXXXX << s` (Hard)
    ShiftLeft,
    /// `0bXXXXXX >> s` (Hard)
    ShiftRight,
}

impl BinerPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::DecToBin => "dec_to_bin",
            Self::DecToHex => "dec_to_hex",
            Self::BitwiseAnd => "bitwise_and",
            Self::BitwiseOr => "bitwise_or",
            Self::BitwiseXor => "bitwise_xor",
            Self::ShiftLeft => "shift_left",
            Self::ShiftRight => "shift_right",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "dec_to_bin" => Some(Self::DecToBin),
            "dec_to_hex" => Some(Self::DecToHex),
            "bitwise_and" => Some(Self::BitwiseAnd),
            "bitwise_or" => Some(Self::BitwiseOr),
            "bitwise_xor" => Some(Self::BitwiseXor),
            "shift_left" => Some(Self::ShiftLeft),
            "shift_right" => Some(Self::ShiftRight),
            _ => None,
        }
    }
}

fn param_u64(bp: &ProblemBlueprint, key: &str) -> Result<u64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan"))
        })?
        .parse::<u64>()
        .map_err(|_| {
            GeneratorError::InvalidBlueprint(format!(
                "Parameter '{key}' bukan bilangan cacah valid"
            ))
        })
}

fn normalize_radix_digits(val: u128, base: u8) -> String {
    match base {
        16 => format!("{val:X}"),
        _ => format!("{val:b}"),
    }
}

fn format_radix_latex(base: u8, normalized: &str) -> String {
    format!("\\text{{{normalized}}}_{{{base}}}")
}

fn radix_distractor(
    base: u8,
    raw: &str,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    let canonical = CanonicalAnswer::radix_text(base, raw);
    let display_latex = match &canonical {
        CanonicalAnswer::RadixText { normalized, .. } => format_radix_latex(base, normalized),
        _ => format_radix_latex(base, raw),
    };
    Distractor {
        canonical,
        display_latex,
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn reversed_bin_string(val: u64) -> String {
    let bin = format!("{val:b}");
    let rev: String = bin.chars().rev().collect();
    let trimmed = rev.trim_start_matches('0');
    if trimmed.is_empty() {
        "0".to_string()
    } else if rev.len() == bin.len() && rev != bin {
        // Keep full bit length when reading remainders top-to-bottom so even inputs show leading 0.
        rev
    } else {
        trimmed.to_string()
    }
}

/// Samples a pair `(a, b)` in `[low, high]` whose bits guarantee distinct `AND`, `OR`, `XOR`,
/// and non-zero overlap so every bitwise misconception produces a distinct answer.
fn sample_rich_bit_pair(rng: &mut SeededRng, low: u64, high: u64) -> (u64, u64) {
    for _ in 0..32 {
        let a = rng.gen_range_i64(low as i64, high as i64) as u64;
        let b = rng.gen_range_i64(low as i64, high as i64) as u64;
        if (a & b) > 0 && (a & !b) > 0 && (!a & b) > 0 {
            return (a, b);
        }
    }
    // Deterministic safe fallback with all four bit combinations (00, 01, 10, 11).
    let a = (low | 0b1010).min(high);
    let b = (low | 0b1100).min(high);
    (a, b)
}

impl TopicGenerator for BinerBitwiseGenerator {
    fn id(&self) -> &'static str {
        "biner_bitwise"
    }

    fn title(&self) -> &'static str {
        "Konversi Biner & Bitwise"
    }

    fn level(&self) -> &'static str {
        "kuliah"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, target_base, expr_plain, prompt_text, prompt_latex) = match difficulty {
            Difficulty::Easy => {
                if rng.gen_bool() {
                    let mut n = rng.gen_range_i64(10, 62) as u64;
                    if n.is_power_of_two() {
                        n += 3;
                    }
                    parameters.insert("n".to_string(), n.to_string());
                    (
                        BinerPattern::DecToBin,
                        2u8,
                        format!("{n} to bin"),
                        "Ubah bilangan desimal berikut ke bentuk biner (basis 2).".to_string(),
                        format!("{n}_{{10}} = (\\dots)_2"),
                    )
                } else {
                    let mut n = rng.gen_range_i64(26, 250) as u64;
                    // Prefer values with at least one hex letter A..F for stronger pedagogical value.
                    if (n % 16) < 10 && (n / 16) < 10 {
                        let base_hi = (n / 16).max(1);
                        let lo = 10 + (n % 6);
                        n = base_hi * 16 + lo;
                    }
                    parameters.insert("n".to_string(), n.to_string());
                    (
                        BinerPattern::DecToHex,
                        16u8,
                        format!("{n} to hex"),
                        "Ubah bilangan desimal berikut ke bentuk heksadesimal (basis 16)."
                            .to_string(),
                        format!("{n}_{{10}} = (\\dots)_{{16}}"),
                    )
                }
            }
            Difficulty::Medium => {
                let (a, b) = sample_rich_bit_pair(rng, 16, 63);
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                if rng.gen_bool() {
                    (
                        BinerPattern::BitwiseAnd,
                        2u8,
                        format!("0b{a:06b} AND 0b{b:06b}"),
                        "Hitung hasil operasi bitwise AND berikut dalam bentuk biner.".to_string(),
                        format!("\\text{{0b}}{a:06b} \\;\\text{{AND}}\\; \\text{{0b}}{b:06b}"),
                    )
                } else {
                    (
                        BinerPattern::BitwiseOr,
                        2u8,
                        format!("0b{a:06b} OR 0b{b:06b}"),
                        "Hitung hasil operasi bitwise OR berikut dalam bentuk biner.".to_string(),
                        format!("\\text{{0b}}{a:06b} \\;\\text{{OR}}\\; \\text{{0b}}{b:06b}"),
                    )
                }
            }
            Difficulty::Hard => match rng.gen_range_usize(0, 2) {
                0 => {
                    let (a, b) = sample_rich_bit_pair(rng, 32, 127);
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    (
                        BinerPattern::BitwiseXor,
                        2u8,
                        format!("0b{a:07b} XOR 0b{b:07b}"),
                        "Hitung hasil operasi bitwise XOR berikut dalam bentuk biner.".to_string(),
                        format!("\\text{{0b}}{a:07b} \\;\\text{{XOR}}\\; \\text{{0b}}{b:07b}"),
                    )
                }
                1 => {
                    let shift = if rng.gen_bool() { 1u64 } else { 2u64 };
                    let a_max = if shift == 1 { 63 } else { 31 };
                    let a = rng.gen_range_i64(10, a_max) as u64;
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("shift".to_string(), shift.to_string());
                    (
                        BinerPattern::ShiftLeft,
                        2u8,
                        format!("0b{a:06b} << {shift}"),
                        "Hitung hasil operasi geser bit ke kiri (left shift) berikut dalam bentuk biner."
                            .to_string(),
                        format!("\\text{{0b}}{a:06b} \\ll {shift}"),
                    )
                }
                _ => {
                    let shift = if rng.gen_bool() { 1u64 } else { 2u64 };
                    let mut a = rng.gen_range_i64(20, 63) as u64;
                    // Ensure at least one low bit is dropped when shifting right.
                    if (a & ((1u64 << shift) - 1)) == 0 {
                        a |= 1;
                    }
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("shift".to_string(), shift.to_string());
                    (
                        BinerPattern::ShiftRight,
                        2u8,
                        format!("0b{a:06b} >> {shift}"),
                        "Hitung hasil operasi geser bit ke kanan (right shift) berikut dalam bentuk biner."
                            .to_string(),
                        format!("\\text{{0b}}{a:06b} \\gg {shift}"),
                    )
                }
            },
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());
        parameters.insert("target_base".to_string(), target_base.to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text,
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        if !is_radix_expr_str(&blueprint.board_expression) {
            return Err(GeneratorError::InvalidBlueprint(
                "Ekspresi papan tidak dikenali sebagai ekspresi radiks atau bitwise.".to_string(),
            ));
        }
        let evaluated = eval_radix_expr_str(&blueprint.expr_plain)?;
        let val = u128::try_from(evaluated.value).map_err(|_| {
            GeneratorError::InvalidBlueprint(
                "Hasil konversi biner/bitwise harus bilangan tak negatif.".to_string(),
            )
        })?;
        let target_base = blueprint
            .parameters
            .get("target_base")
            .and_then(|s| s.parse::<u8>().ok())
            .unwrap_or_else(|| {
                if blueprint
                    .expr_plain
                    .to_ascii_lowercase()
                    .ends_with("to hex")
                {
                    16
                } else {
                    2
                }
            });
        let normalized = normalize_radix_digits(val, target_base);
        let latex = format_radix_latex(target_base, &normalized);
        Ok((CanonicalAnswer::radix_text(target_base, &normalized), latex))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .map(String::as_str)
            .unwrap_or("");
        let Some(pattern) = BinerPattern::parse(pat_str) else {
            return Vec::new();
        };

        match pattern {
            BinerPattern::DecToBin => {
                let Ok(n) = param_u64(blueprint, "n") else {
                    return Vec::new();
                };
                let rev = reversed_bin_string(n);
                vec![
                    Ok(radix_distractor(
                        2,
                        &rev,
                        "biner_reversed_bits",
                        "Sisa pembagian dengan 2 terbaca dari atas ke bawah. Susun digit biner dari sisa bagi terakhir ke awal.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(n + 1), 2),
                        "biner_off_by_one",
                        "Hasil biner lebih besar satu dari nilai aslinya. Periksa kembali sisa bagi pertama untuk menentukan bit paling kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(n.saturating_sub(1)), 2),
                        "biner_off_by_one_low",
                        "Hasil biner kurang satu dari nilai aslinya. Cek lagi apakah bilangannya ganjil atau genap untuk bit terakhir.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(n ^ 0b100), 2),
                        "biner_wrong_bit_weight",
                        "Bit pada posisi bobot 4 terbalik. Jumlahkan ulang bobot pangkat dua yang aktif agar cocok dengan nilai desimal.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(n ^ 0b010), 2),
                        "biner_wrong_second_bit",
                        "Bit pada posisi bobot 2 keliru. Periksa hasil bagi pada langkah kedua pembagian dengan 2.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(n << 1), 2),
                        "biner_extra_trailing_zero",
                        "Ada satu angka nol berlebih di ujung kanan biner sehingga nilainya menjadi dua kali lipat.",
                    )),
                ]
            }
            BinerPattern::DecToHex => {
                let Ok(n) = param_u64(blueprint, "n") else {
                    return Vec::new();
                };
                let off_hi = if n + 16 <= 255 { n + 16 } else { n - 16 };
                let swapped = ((n & 0x0F) << 4) | ((n >> 4) & 0x0F);
                let base10_confused = if n < 160 {
                    (n / 10) * 16 + (n % 10)
                } else {
                    n ^ 0x11
                };
                vec![
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(off_hi), 16),
                        "hex_decimal_digit_error",
                        "Digit kiri heksadesimal meleset satu tingkat. Bagi bilangan desimal dengan 16 untuk menentukan digit pertama.",
                    )),
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(swapped), 16),
                        "hex_swapped_nibbles",
                        "Posisi kedua digit heksadesimal tertukar. Hasil bagi dengan 16 ditulis di kiri, lalu sisa baginya di kanan.",
                    )),
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(n + 1), 16),
                        "biner_off_by_one",
                        "Digit satuan heksadesimal kelebihan satu. Ingat pemetaan huruf dimulai dari A untuk angka 10.",
                    )),
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(n.saturating_sub(1)), 16),
                        "hex_off_by_one_low",
                        "Digit satuan heksadesimal kurang satu. Hitung ulang sisa pembagian bilangan dengan 16.",
                    )),
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(base10_confused), 16),
                        "hex_base10_confusion",
                        "Pembagiannya masih menggunakan basis 10. Untuk heksadesimal, bagi bilangan desimal dengan 16.",
                    )),
                    Ok(radix_distractor(
                        16,
                        &normalize_radix_digits(u128::from(n + 2), 16),
                        "hex_letter_offset_error",
                        "Pemetaan sisa bagi ke huruf A sampai F meleset. Cocokkan kembali nilai 10 untuk A hingga 15 untuk F.",
                    )),
                ]
            }
            BinerPattern::BitwiseAnd => {
                let (Ok(a), Ok(b)) = (param_u64(blueprint, "a"), param_u64(blueprint, "b")) else {
                    return Vec::new();
                };
                let res = a & b;
                vec![
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a | b), 2),
                        "bitwise_and_as_or",
                        "Kamu menggunakan aturan OR yang menghasilkan 1 bila salah satu bit 1. Pada AND, hasil bernilai 1 hanya jika kedua bit sama-sama 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a ^ b), 2),
                        "bitwise_and_as_xor",
                        "Operasi yang terpakai adalah XOR. Pada AND, dua bit berbeda menghasilkan 0 dan dua bit 1 menghasilkan 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from((!res) & 0b11_1111), 2),
                        "bitwise_inverted_result",
                        "Seluruh bit hasilnya terbalik seperti operasi NAND. Pastikan hasil 1 muncul hanya pada kolom yang kedua bitnya 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 1), 2),
                        "biner_off_by_one",
                        "Bit paling kanan keliru dihitung. Bandingkan kembali pasangan bit di kolom paling kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 2), 2),
                        "bitwise_single_bit_slip",
                        "Kolom bit kedua dari kanan kurang tepat. Cocokkan kedua bit pada posisi bobot 2.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a + b), 2),
                        "bitwise_add_instead_and",
                        "Kedua bilangan terjumlahkan secara aritmetika biner. Operasi AND hanya membandingkan bit pada kolom yang sejajar.",
                    )),
                ]
            }
            BinerPattern::BitwiseOr => {
                let (Ok(a), Ok(b)) = (param_u64(blueprint, "a"), param_u64(blueprint, "b")) else {
                    return Vec::new();
                };
                let res = a | b;
                vec![
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a & b), 2),
                        "bitwise_and_as_or",
                        "Kamu memakai aturan AND sehingga hanya kolom yang keduanya 1 yang bernilai 1. Pada OR, cukup salah satu bit bernilai 1 untuk menghasilkan 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a ^ b), 2),
                        "bitwise_or_as_xor",
                        "Pasangan 1 dengan 1 kamu hitung menjadi 0 seperti pada XOR. Dalam operasi OR, 1 OR 1 tetap menghasilkan 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a + b), 2),
                        "bitwise_add_instead_or",
                        "Kedua bilangan dijumlahkan dengan carry biner. Operasi bitwise OR hanya membandingkan per kolom bit tanpa simpanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from((!res) & 0b11_1111), 2),
                        "bitwise_inverted_result",
                        "Hasil bitnya terbalik menjadi operasi NOR. Pada OR, hasil bernilai 0 hanya saat kedua bit sama-sama 0.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 1), 2),
                        "biner_off_by_one",
                        "Bit paling kanan kurang tepat. Cek kembali pasangan bit di ujung kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 2), 2),
                        "bitwise_single_bit_slip",
                        "Kolom bit kedua dari kanan keliru. Periksa pasangan bit pada posisi bobot 2.",
                    )),
                ]
            }
            BinerPattern::BitwiseXor => {
                let (Ok(a), Ok(b)) = (param_u64(blueprint, "a"), param_u64(blueprint, "b")) else {
                    return Vec::new();
                };
                let res = a ^ b;
                vec![
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a | b), 2),
                        "bitwise_xor_as_or",
                        "Pasangan 1 bertemu 1 kamu hitung sebagai 1 seperti operasi OR. Pada XOR, dua bit yang sama menghasilkan 0.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a & b), 2),
                        "bitwise_xor_as_and",
                        "Kamu memakai aturan AND untuk mencari bit yang sama-sama 1. Operasi XOR menghasilkan 1 saat kedua bit berbeda.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from((!res) & 0b111_1111), 2),
                        "bitwise_xnor_inverted",
                        "Aturan XOR terbalik menjadi XNOR. Pada XOR, bit sama bernilai 0 dan bit berbeda bernilai 1.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a + b), 2),
                        "bitwise_add_instead_xor",
                        "Kamu menjumlahkan biner dengan membawa carry. Operasi XOR bekerja per kolom bit tanpa carry ke kiri.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 1), 2),
                        "biner_off_by_one",
                        "Bit paling kanan keliru. Periksa apakah kedua bit paling kanan sama atau berbeda.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 4), 2),
                        "bitwise_single_bit_slip",
                        "Salah satu kolom bit di tengah terlewat. Bandingkan pasangan bit pada posisi bobot 4.",
                    )),
                ]
            }
            BinerPattern::ShiftLeft => {
                let (Ok(a), Ok(shift)) =
                    (param_u64(blueprint, "a"), param_u64(blueprint, "shift"))
                else {
                    return Vec::new();
                };
                let res = a << shift;
                let wrong_amt = if shift == 1 { a << 2 } else { a << 1 };
                let fill_ones = res | ((1u64 << shift) - 1);
                vec![
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a >> shift), 2),
                        "bitwise_wrong_shift_dir",
                        "Arah gesernya terbalik ke kanan. Operator << menggeser seluruh bit ke kiri dan menambahkan 0 di ujung kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(wrong_amt), 2),
                        "bitwise_wrong_shift_amount",
                        "Jumlah langkah geser bit tidak cocok dengan angka di sebelah kanan operator.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(fill_ones), 2),
                        "bitwise_shift_fill_ones",
                        "Posisi kosong di ujung kanan terisi angka 1. Geser kiri selalu mengisi bit baru di kanan dengan angka 0.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a + shift), 2),
                        "bitwise_shift_as_add",
                        "Operasi geser bit terhitung seperti penjumlahan biasa. Menggeser ke kiri sebanyak k langkah berarti mengalikan dengan 2 pangkat k.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &reversed_bin_string(res),
                        "biner_reversed_bits",
                        "Urutan bit hasil akhir terbaca terbalik dari kanan ke kiri.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res ^ 2), 2),
                        "biner_off_by_one",
                        "Ada satu bit yang salah posisi setelah digeser ke kiri. Periksa ulang setiap posisi bit.",
                    )),
                ]
            }
            BinerPattern::ShiftRight => {
                let (Ok(a), Ok(shift)) =
                    (param_u64(blueprint, "a"), param_u64(blueprint, "shift"))
                else {
                    return Vec::new();
                };
                let res = a >> shift;
                let wrong_amt = if shift == 1 { a >> 2 } else { a >> 1 };
                let fill_high = res | (1u64 << 5);
                vec![
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a << shift), 2),
                        "bitwise_wrong_shift_dir",
                        "Arah gesernya terbalik ke kiri. Operator >> menggeser bit ke kanan dan membuang bit paling kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(wrong_amt), 2),
                        "bitwise_wrong_shift_amount",
                        "Jumlah langkah geser bit ke kanan tidak sesuai angka penggesernya.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(fill_high), 2),
                        "bitwise_shift_fill_ones",
                        "Bit paling kiri ikut terisi angka 1 saat digeser. Pada geser kanan bilangan tak bertanda, cukup buang bit paling kanan.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(a.saturating_sub(shift)), 2),
                        "bitwise_shift_as_add",
                        "Operasi geser bit terhitung seperti pengurangan biasa. Menggeser ke kanan 1 bit sama dengan membagi bulat dengan 2.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &normalize_radix_digits(u128::from(res + 1), 2),
                        "biner_off_by_one",
                        "Nilai hasil geser kanan kelebihan satu. Bit yang terbuang di ujung kanan langsung dihilangkan tanpa pembulatan ke atas.",
                    )),
                    Ok(radix_distractor(
                        2,
                        &reversed_bin_string(res),
                        "biner_reversed_bits",
                        "Urutan bit hasil akhir terbalik dari kanan ke kiri.",
                    )),
                ]
            }
        }
    }
}
