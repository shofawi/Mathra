use std::collections::BTreeMap;

use dashu::integer::IBig;

use crate::exact::ExactValue;
use crate::expr::{eval_str, parse_expr};
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct PecahanGenerator;

#[derive(Debug, Clone, Copy)]
enum PecahanPattern {
    /// `(a)/(b) + (c)/(d)` (Easy)
    Add,
    /// `(a)/(b) - (c)/(d)` with positive result (Easy)
    Sub,
    /// `((a)/(b)) * ((c)/(d))` (Medium)
    Mul,
    /// `((a)/(b)) / ((c)/(d))` (Medium)
    Div,
    /// `((a)/(b) + (c)/(d)) * ((e)/(f))` (Hard)
    AddThenMul,
    /// `(a)/(b) + ((c)/(d)) / ((e)/(f))` (Hard)
    AddDiv,
}

impl PecahanPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::Add => "add",
            Self::Sub => "sub",
            Self::Mul => "mul",
            Self::Div => "div",
            Self::AddThenMul => "add_then_mul",
            Self::AddDiv => "add_div",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "add" => Some(Self::Add),
            "sub" => Some(Self::Sub),
            "mul" => Some(Self::Mul),
            "div" => Some(Self::Div),
            "add_then_mul" => Some(Self::AddThenMul),
            "add_div" => Some(Self::AddDiv),
            _ => None,
        }
    }
}

fn gcd_u64(mut a: u64, mut b: u64) -> u64 {
    while b != 0 {
        let r = a % b;
        a = b;
        b = r;
    }
    a
}

fn pick_from(rng: &mut SeededRng, pool: &[i64]) -> i64 {
    if pool.is_empty() {
        return 2;
    }
    let idx = rng.gen_range_usize(0, pool.len() - 1);
    pool.get(idx).copied().unwrap_or(2)
}

fn sample_coprime_num(rng: &mut SeededRng, den: i64, max_num: i64) -> i64 {
    let den_u = den.unsigned_abs().max(2);
    let cap = max_num.max(1);
    let mut candidates = Vec::new();
    for n in 1..=cap {
        if gcd_u64(n.unsigned_abs(), den_u) == 1 {
            candidates.push(n);
        }
    }
    if candidates.is_empty() {
        return 1;
    }
    let idx = rng.gen_range_usize(0, candidates.len() - 1);
    candidates.get(idx).copied().unwrap_or(1)
}

fn param_i64(bp: &ProblemBlueprint, key: &str) -> Result<i64, GeneratorError> {
    bp.parameters
        .get(key)
        .ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' tidak ditemukan"))
        })?
        .parse::<i64>()
        .map_err(|_| {
            GeneratorError::InvalidBlueprint(format!("Parameter '{key}' bukan bilangan bulat"))
        })
}

fn ratio(num: IBig, den: IBig) -> Result<ExactValue, GeneratorError> {
    ExactValue::from_ratio(num, den).map_err(GeneratorError::from)
}

fn scalar_distractor(
    val: ExactValue,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Distractor {
    Distractor {
        display_latex: val.to_latex(),
        canonical: CanonicalAnswer::Scalar(val),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

fn frac_distractor(
    num: IBig,
    den: IBig,
    misconception_id: &str,
    diagnostic_hint: &str,
) -> Result<Distractor, GeneratorError> {
    let val = ratio(num, den)?;
    Ok(scalar_distractor(val, misconception_id, diagnostic_hint))
}

impl TopicGenerator for PecahanGenerator {
    fn id(&self) -> &'static str {
        "pecahan"
    }

    fn title(&self) -> &'static str {
        "Operasi Pecahan"
    }

    fn level(&self) -> &'static str {
        "sd"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();
        let (pattern, expr_plain, prompt_latex) = match difficulty {
            Difficulty::Easy => {
                let pat = if rng.gen_bool() {
                    PecahanPattern::Add
                } else {
                    PecahanPattern::Sub
                };
                let same_den = rng.gen_range_usize(0, 9) < 3;
                let (mut b, mut d) = if same_den {
                    let common = pick_from(rng, &[3, 4, 5, 6, 8, 9]);
                    (common, common)
                } else {
                    let b_val = pick_from(rng, &[2, 3, 4, 5, 6, 8, 9]);
                    let mut d_val = pick_from(rng, &[2, 3, 4, 5, 6, 8, 9]);
                    if d_val == b_val {
                        d_val = if b_val == 2 { 3 } else { 2 };
                    }
                    (b_val, d_val)
                };

                let mut a = sample_coprime_num(rng, b, b + 2);
                let mut c = sample_coprime_num(rng, d, d + 2);

                match pat {
                    PecahanPattern::Add => {
                        if b == d && a == c {
                            a += b;
                        }
                        parameters.insert("a".to_string(), a.to_string());
                        parameters.insert("b".to_string(), b.to_string());
                        parameters.insert("c".to_string(), c.to_string());
                        parameters.insert("d".to_string(), d.to_string());
                        (
                            pat,
                            format!("({a})/({b}) + ({c})/({d})"),
                            format!(r"\frac{{{a}}}{{{b}}} + \frac{{{c}}}{{{d}}}"),
                        )
                    }
                    _ => {
                        // Constructive backward ordering so `a/b - c/d > 0`.
                        if a * d < c * b {
                            std::mem::swap(&mut a, &mut c);
                            std::mem::swap(&mut b, &mut d);
                        }
                        if a * d == c * b {
                            a += b;
                        }
                        parameters.insert("a".to_string(), a.to_string());
                        parameters.insert("b".to_string(), b.to_string());
                        parameters.insert("c".to_string(), c.to_string());
                        parameters.insert("d".to_string(), d.to_string());
                        (
                            pat,
                            format!("({a})/({b}) - ({c})/({d})"),
                            format!(r"\frac{{{a}}}{{{b}}} - \frac{{{c}}}{{{d}}}"),
                        )
                    }
                }
            }
            Difficulty::Medium => {
                let pat = if rng.gen_bool() {
                    PecahanPattern::Mul
                } else {
                    PecahanPattern::Div
                };
                let b = pick_from(rng, &[2, 3, 4, 5, 6, 7, 8, 9]);
                let d = pick_from(rng, &[2, 3, 4, 5, 6, 7, 8, 9]);
                let mut a = sample_coprime_num(rng, b, b + 3);
                let c = sample_coprime_num(rng, d, d + 3);
                if (matches!(pat, PecahanPattern::Div) && a * d == b * c)
                    || (matches!(pat, PecahanPattern::Mul) && a == c && b == d)
                {
                    a += b;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                match pat {
                    PecahanPattern::Mul => (
                        pat,
                        format!("(({a})/({b})) * (({c})/({d}))"),
                        format!(r"\frac{{{a}}}{{{b}}} \times \frac{{{c}}}{{{d}}}"),
                    ),
                    _ => (
                        pat,
                        format!("(({a})/({b})) / (({c})/({d}))"),
                        format!(r"\frac{{{a}}}{{{b}}} \div \frac{{{c}}}{{{d}}}"),
                    ),
                }
            }
            Difficulty::Hard => {
                let pat = if rng.gen_bool() {
                    PecahanPattern::AddThenMul
                } else {
                    PecahanPattern::AddDiv
                };
                let b = pick_from(rng, &[2, 3, 4, 5, 6]);
                let d = pick_from(rng, &[2, 3, 4, 5, 6]);
                let f = pick_from(rng, &[2, 3, 4, 5, 6]);
                let a = sample_coprime_num(rng, b, b + 1);
                let mut c = sample_coprime_num(rng, d, d + 1);
                let e = sample_coprime_num(rng, f, f + 1);
                if matches!(pat, PecahanPattern::AddDiv) && c * f == d * e {
                    c += d;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                parameters.insert("e".to_string(), e.to_string());
                parameters.insert("f".to_string(), f.to_string());
                match pat {
                    PecahanPattern::AddThenMul => (
                        pat,
                        format!("(({a})/({b}) + ({c})/({d})) * (({e})/({f}))"),
                        format!(
                            r"\left(\frac{{{a}}}{{{b}}} + \frac{{{c}}}{{{d}}}\right) \times \frac{{{e}}}{{{f}}}"
                        ),
                    ),
                    _ => (
                        pat,
                        format!("({a})/({b}) + (({c})/({d})) / (({e})/({f}))"),
                        format!(
                            r"\frac{{{a}}}{{{b}}} + \frac{{{c}}}{{{d}}} \div \frac{{{e}}}{{{f}}}"
                        ),
                    ),
                }
            }
        };

        parameters.insert("pattern".to_string(), pattern.as_str().to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            board_expression: expr_plain.clone(),
            expr_plain,
            prompt_text: "Hitung hasil operasi pecahan berikut dalam bentuk paling sederhana."
                .to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let _ast = parse_expr(&blueprint.expr_plain)?;
        let val = eval_str(&blueprint.expr_plain)?;
        let latex = val.to_latex();
        Ok((CanonicalAnswer::Scalar(val), latex))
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
        let Some(pattern) = PecahanPattern::parse(pat_str) else {
            return vec![
                eval_str(&blueprint.expr_plain)
                    .map(|v| {
                        scalar_distractor(
                            v.checked_neg(),
                            "pecahan_sign_flip",
                            "Tanda positif atau negatif pada hasil akhir terbalik. Cek kembali operasi pengurangannya.",
                        )
                    })
                    .map_err(GeneratorError::from),
            ];
        };

        match pattern {
            PecahanPattern::Add => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                );
                vec![
                    // Bug 1: Add numerators and denominators directly: (a + c) / (b + d)
                    frac_distractor(
                        &ai + &ci,
                        &bi + &di,
                        "pecahan_add_denominators",
                        "Penyebut tidak boleh dijumlahkan langsung. Samakan penyebut kedua pecahan dulu sebelum menjumlahkan pembilangnya.",
                    ),
                    // Bug 2: Multiply denominators without scaling numerators: (a + c) / (b * d)
                    frac_distractor(
                        &ai + &ci,
                        &bi * &di,
                        "pecahan_cross_add_wrong",
                        "Penyebut sudah dikalikan, tetapi kedua pembilang belum ikut disesuaikan. Kalikan silang tiap pembilang sebelum menjumlahkan.",
                    ),
                    // Bug 3: Scale only first numerator: (a * d + c) / (b * d)
                    frac_distractor(
                        &ai * &di + &ci,
                        &bi * &di,
                        "pecahan_cross_add_one_side",
                        "Hanya pembilang pertama yang disesuaikan ke penyebut baru. Pembilang kedua juga perlu dikalikan dengan penyebut pertama.",
                    ),
                    // Bug 4: Sign flip (subtract instead of add): (a * d - c * b) / (b * d)
                    frac_distractor(
                        &ai * &di - &ci * &bi,
                        &bi * &di,
                        "pecahan_sign_flip",
                        "Operasi pada soal adalah penjumlahan, sedangkan hasilmu berasal dari pengurangan kedua pecahan.",
                    ),
                    // Bug 5: Multiply instead of add: (a * c) / (b * d)
                    frac_distractor(
                        &ai * &ci,
                        &bi * &di,
                        "pecahan_mul_instead_of_add",
                        "Kedua pecahan terhitung seperti perkalian. Samakan penyebutnya lalu jumlahkan kedua pembilang.",
                    ),
                ]
            }
            PecahanPattern::Sub => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                );
                let direct_den_bug = if b != d {
                    frac_distractor(
                        &ai - &ci,
                        &bi - &di,
                        "pecahan_add_denominators",
                        "Pembilang dan penyebut tidak boleh dikurangkan langsung. Samakan penyebutnya dulu sebelum mengurangkan pembilang.",
                    )
                } else {
                    frac_distractor(
                        &ai - &ci,
                        &bi + &di,
                        "pecahan_add_denominators",
                        "Penyebut yang sudah sama cukup dipertahankan. Jangan menjumlahkan kedua penyebut saat mengurangkan pecahan.",
                    )
                };
                vec![
                    // Bug 1: Sign flip (add instead of subtract)
                    frac_distractor(
                        &ai * &di + &ci * &bi,
                        &bi * &di,
                        "pecahan_sign_flip",
                        "Tanda kurang terhitung sebagai penjumlahan. Kurangkan pecahan kedua dari pecahan pertama setelah penyebutnya sama.",
                    ),
                    // Bug 2: Scale only first numerator: (a * d - c) / (b * d)
                    frac_distractor(
                        &ai * &di - &ci,
                        &bi * &di,
                        "pecahan_cross_add_wrong",
                        "Pembilang kedua belum disesuaikan saat menyamakan penyebut. Kalikan juga pembilang kedua dengan penyebut pertama.",
                    ),
                    // Bug 3: Subtract or add denominators directly
                    direct_den_bug,
                    // Bug 4: Reversed subtraction: c/d - a/b
                    frac_distractor(
                        &ci * &bi - &ai * &di,
                        &bi * &di,
                        "pecahan_reversed_sub",
                        "Urutan pengurangannya terbalik sehingga hasilnya bertanda negatif. Pecahan pertama yang dikurangi oleh pecahan kedua.",
                    ),
                    // Bug 5: Multiply denominators without scaling numerators: (a - c) / (b * d)
                    frac_distractor(
                        &ai - &ci,
                        &bi * &di,
                        "pecahan_cross_sub_unscaled",
                        "Penyebut sudah dikalikan, tetapi kedua pembilang belum ikut dikalikan silang sebelum dikurangkan.",
                    ),
                ]
            }
            PecahanPattern::Mul => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                );
                vec![
                    // Bug 1: Invert second fraction as if dividing: (a * d) / (b * c)
                    frac_distractor(
                        &ai * &di,
                        &bi * &ci,
                        "pecahan_invert_second_mul",
                        "Pecahan kedua ikut dibalik seperti pada pembagian. Pada perkalian pecahan, kalikan langsung pembilang dengan pembilang dan penyebut dengan penyebut.",
                    ),
                    // Bug 2: Add numerators and denominators directly: (a + c) / (b + d)
                    frac_distractor(
                        &ai + &ci,
                        &bi + &di,
                        "pecahan_add_denominators",
                        "Pembilang dan penyebut malah dijumlahkan. Kalikan pembilang dengan pembilang, lalu kalikan penyebut dengan penyebut.",
                    ),
                    // Bug 3: Multiply numerators, add denominators: (a * c) / (b + d)
                    frac_distractor(
                        &ai * &ci,
                        &bi + &di,
                        "pecahan_only_mul_numerators",
                        "Penyebut pada perkalian pecahan juga perlu dikalikan. Kalikan kedua pembilang dan kedua penyebutnya.",
                    ),
                    // Bug 4: Invert first fraction then multiply: (b * c) / (a * d)
                    frac_distractor(
                        &bi * &ci,
                        &ai * &di,
                        "pecahan_invert_first_div",
                        "Pecahan pertama terbalik saat mengalikan. Biarkan kedua pecahan tetap pada posisinya lalu kalikan lurus.",
                    ),
                    // Bug 5: Add fractions instead of multiplying
                    frac_distractor(
                        &ai * &di + &ci * &bi,
                        &bi * &di,
                        "pecahan_add_instead_of_mul",
                        "Tanda kali terhitung sebagai penjumlahan pecahan. Kalikan langsung kedua pembilang dan kedua penyebut.",
                    ),
                ]
            }
            PecahanPattern::Div => {
                let (Ok(a), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                );
                vec![
                    // Bug 1: Forgot to invert second fraction: (a * c) / (b * d)
                    frac_distractor(
                        &ai * &ci,
                        &bi * &di,
                        "pecahan_forgot_invert_div",
                        "Pecahan kedua belum dibalik saat mengubah pembagian menjadi perkalian. Balik pecahan pembaginya dulu, lalu kalikan.",
                    ),
                    // Bug 2: Inverted first fraction instead of second: (b * c) / (a * d)
                    frac_distractor(
                        &bi * &ci,
                        &ai * &di,
                        "pecahan_invert_first_div",
                        "Pecahan pertama yang terbalik saat membagi. Biarkan pecahan pertama tetap, lalu balik pecahan kedua sebelum dikalikan.",
                    ),
                    // Bug 3: Inverted both fractions: (b * d) / (a * c)
                    frac_distractor(
                        &bi * &di,
                        &ai * &ci,
                        "pecahan_invert_both_div",
                        "Kedua pecahan ikut dibalik semuanya. Cukup balik pecahan kedua saja saat mengubah tanda bagi menjadi kali.",
                    ),
                    // Bug 4: Ignored denominator of divisor: a / (b * c)
                    frac_distractor(
                        ai.clone(),
                        &bi * &ci,
                        "pecahan_ignore_div_denominator",
                        "Penyebut dari pecahan pembagi ikut terlewat. Kalikan pecahan pertama dengan kebalikan pecahan kedua secara utuh.",
                    ),
                    // Bug 5: Added numerators and denominators directly: (a + c) / (b + d)
                    frac_distractor(
                        &ai + &ci,
                        &bi + &di,
                        "pecahan_add_denominators",
                        "Operasi pembagian terhitung seperti menjumlahkan pembilang dan penyebut. Balik pecahan kedua lalu kalikan.",
                    ),
                ]
            }
            PecahanPattern::AddThenMul => {
                let (Ok(a), Ok(b), Ok(c), Ok(d), Ok(e), Ok(f)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "e"),
                    param_i64(blueprint, "f"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di, ei, fi) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                    IBig::from(e),
                    IBig::from(f),
                );
                let sum_num = &ai * &di + &ci * &bi;
                let sum_den = &bi * &di;
                vec![
                    // Bug 1: Drop parentheses -> a/b + (c/d) * (e/f)
                    frac_distractor(
                        &ai * &di * &fi + &ci * &ei * &bi,
                        &bi * &di * &fi,
                        "pecahan_drop_parens",
                        "Tanda kurung terlewat sehingga hanya pecahan kedua yang dikalikan. Jumlahkan dulu dua pecahan di dalam kurung, baru kalikan.",
                    ),
                    // Bug 2: Add numerators and denominators inside parens -> ((a+c)/(b+d)) * (e/f)
                    frac_distractor(
                        (&ai + &ci) * &ei,
                        (&bi + &di) * &fi,
                        "pecahan_add_denominators",
                        "Di dalam kurung, pembilang dan penyebut dijumlahkan langsung. Samakan penyebut di dalam kurung dulu sebelum mengalikan.",
                    ),
                    // Bug 3: Cross-add without scaling numerators inside parens -> ((a+c)/(b*d)) * (e/f)
                    frac_distractor(
                        (&ai + &ci) * &ei,
                        &sum_den * &fi,
                        "pecahan_cross_add_wrong",
                        "Saat menyamakan penyebut di dalam kurung, kedua pembilang belum ikut dikalikan silang. Sesuaikan pembilangnya dulu.",
                    ),
                    // Bug 4: Divide by last fraction instead of multiplying -> (a/b + c/d) / (e/f)
                    frac_distractor(
                        &sum_num * &fi,
                        &sum_den * &ei,
                        "pecahan_invert_second_mul",
                        "Pecahan terakhir dibalik seperti pada pembagian. Kalikan hasil di dalam kurung langsung dengan pecahan terakhir.",
                    ),
                    // Bug 5: Sign flip inside parens -> (a/b - c/d) * (e/f)
                    frac_distractor(
                        (&ai * &di - &ci * &bi) * &ei,
                        &sum_den * &fi,
                        "pecahan_sign_flip",
                        "Operasi di dalam kurung adalah penjumlahan, sedangkan hasilmu menggunakan pengurangan.",
                    ),
                ]
            }
            PecahanPattern::AddDiv => {
                let (Ok(a), Ok(b), Ok(c), Ok(d), Ok(e), Ok(f)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                    param_i64(blueprint, "e"),
                    param_i64(blueprint, "f"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, ci, di, ei, fi) = (
                    IBig::from(a),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                    IBig::from(e),
                    IBig::from(f),
                );
                let div_num = &ci * &fi;
                let div_den = &di * &ei;
                vec![
                    // Bug 1: Forgot to invert divisor -> a/b + (c*e)/(d*f)
                    frac_distractor(
                        &ai * &di * &fi + &ci * &ei * &bi,
                        &bi * &di * &fi,
                        "pecahan_forgot_invert_div",
                        "Pecahan pembagi di bagian kanan belum dibalik. Ubah pembagian menjadi perkalian dengan kebalikan pecahan terakhir dulu.",
                    ),
                    // Bug 2: Left-to-right -> (a/b + c/d) / (e/f)
                    frac_distractor(
                        (&ai * &di + &ci * &bi) * &fi,
                        &bi * &di * &ei,
                        "pecahan_left_to_right",
                        "Penjumlahan dikerjakan lebih dulu dari kiri ke kanan. Selesaikan pembagian pecahan dulu sebelum menjumlahkan.",
                    ),
                    // Bug 3: Invert first fraction of division -> a/b + (d*e)/(c*f)
                    frac_distractor(
                        &ai * &ci * &fi + &di * &ei * &bi,
                        &bi * &ci * &fi,
                        "pecahan_invert_first_div",
                        "Pada bagian pembagian, pecahan di kiri tanda bagi yang terbalik. Balik pecahan pembagi yang paling kanan saja.",
                    ),
                    // Bug 4: Add numerators and denominators directly after dividing -> (a + c*f)/(b + d*e)
                    frac_distractor(
                        &ai + &div_num,
                        &bi + &div_den,
                        "pecahan_add_denominators",
                        "Setelah pembagian selesai, pembilang dan penyebutnya dijumlahkan langsung. Samakan penyebut kedua pecahan dulu.",
                    ),
                    // Bug 5: Sign flip -> a/b - (c/d)/(e/f)
                    frac_distractor(
                        &ai * &div_den - &div_num * &bi,
                        &bi * &div_den,
                        "pecahan_sign_flip",
                        "Operasi utamanya adalah penjumlahan, sedangkan hasilmu mengurangkan hasil pembagian dari pecahan pertama.",
                    ),
                ]
            }
        }
    }
}
