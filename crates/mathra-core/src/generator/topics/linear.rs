use std::collections::BTreeMap;

use dashu::integer::IBig;

use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::steps::LinearSolution;

pub struct LinearGenerator;

#[derive(Debug, Clone, Copy)]
enum LinearPattern {
    /// `a*x + b = rhs` (Easy)
    OneSide,
    /// `a*x + b = c*x + d` with integer root `x` (Medium)
    BothSides,
    /// `a*x + b = c*x + d` with exact fractional root `x = p/q` (Hard)
    FractionRoot,
    /// `a*(x + k) + b = c*x + d` (Hard)
    ParenBothSides,
}

impl LinearPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::OneSide => "one_side",
            Self::BothSides => "both_sides",
            Self::FractionRoot => "fraction_root",
            Self::ParenBothSides => "paren_both_sides",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "one_side" => Some(Self::OneSide),
            "both_sides" => Some(Self::BothSides),
            "fraction_root" => Some(Self::FractionRoot),
            "paren_both_sides" => Some(Self::ParenBothSides),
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

fn sample_nonzero_i64(rng: &mut SeededRng, min: i64, max: i64) -> i64 {
    let val = rng.gen_range_i64(min, max);
    if val != 0 {
        return val;
    }
    if max >= 1 { 1 } else { -1 }
}

fn pick_from(rng: &mut SeededRng, pool: &[i64]) -> i64 {
    if pool.is_empty() {
        return 2;
    }
    let idx = rng.gen_range_usize(0, pool.len() - 1);
    pool.get(idx).copied().unwrap_or(2)
}

fn fmt_x_term_plain(coeff: i64) -> String {
    match coeff {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        c => format!("{c}*x"),
    }
}

fn fmt_x_term_latex(coeff: i64) -> String {
    match coeff {
        1 => "x".to_string(),
        -1 => "-x".to_string(),
        c => format!("{c}x"),
    }
}

fn fmt_signed_const(val: i64) -> String {
    if val >= 0 {
        format!(" + {val}")
    } else {
        format!(" - {}", val.unsigned_abs())
    }
}

fn fmt_paren_x_k(k: i64) -> String {
    if k >= 0 {
        format!("(x + {k})")
    } else {
        format!("(x - {})", k.unsigned_abs())
    }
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

fn solve_equation_root(expr: &str) -> Result<ExactValue, GeneratorError> {
    if !is_equation_str(expr) {
        return Err(GeneratorError::InvalidBlueprint(format!(
            "Ekspresi '{expr}' bukan persamaan linear yang sah"
        )));
    }
    let env = BTreeMap::new();
    match solve_equation_str(expr, &env)? {
        EquationOutcome::Linear { trace } => match trace.solution {
            LinearSolution::Unique(val) => Ok(val),
            LinearSolution::NoSolution | LinearSolution::InfiniteSolutions => {
                Err(GeneratorError::InvalidBlueprint(
                    "Persamaan linear harus memiliki tepat satu solusi".to_string(),
                ))
            }
        },
        _ => Err(GeneratorError::InvalidBlueprint(
            "Persamaan harus berderajat satu dengan satu variabel".to_string(),
        )),
    }
}

impl TopicGenerator for LinearGenerator {
    fn id(&self) -> &'static str {
        "linear"
    }

    fn title(&self) -> &'static str {
        "Persamaan Linear 1 Variabel"
    }

    fn level(&self) -> &'static str {
        "smp"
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
                // Constructive backward sampling: pick root `x` first, then build `a*x + b = rhs`.
                let x = sample_nonzero_i64(rng, -8, 12);
                let a = rng.gen_range_i64(2, 9);
                let mut b = sample_nonzero_i64(rng, -15, 15);
                let mut rhs = a * x + b;
                if rhs == 0 {
                    b = if b > 0 { b + 1 } else { b - 1 };
                    rhs = a * x + b;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("rhs".to_string(), rhs.to_string());
                let plain = format!("{}{} = {rhs}", fmt_x_term_plain(a), fmt_signed_const(b));
                let latex = format!("{}{} = {rhs}", fmt_x_term_latex(a), fmt_signed_const(b));
                (LinearPattern::OneSide, plain, latex)
            }
            Difficulty::Medium => {
                // Constructive backward sampling: `a*x + b = c*x + d` with `a != c`.
                let x = sample_nonzero_i64(rng, -9, 12);
                let a = rng.gen_range_i64(3, 10);
                let mut c = rng.gen_range_i64(1, 8);
                if c == a {
                    c = if a > 2 { a - 2 } else { a + 2 };
                }
                let mut b = sample_nonzero_i64(rng, -15, 15);
                let mut d = (a - c) * x + b;
                if d == 0 {
                    b = if b == -1 { 2 } else { b + 1 };
                    d = (a - c) * x + b;
                }
                parameters.insert("a".to_string(), a.to_string());
                parameters.insert("b".to_string(), b.to_string());
                parameters.insert("c".to_string(), c.to_string());
                parameters.insert("d".to_string(), d.to_string());
                let plain = format!(
                    "{}{} = {}{}",
                    fmt_x_term_plain(a),
                    fmt_signed_const(b),
                    fmt_x_term_plain(c),
                    fmt_signed_const(d)
                );
                let latex = format!(
                    "{}{} = {}{}",
                    fmt_x_term_latex(a),
                    fmt_signed_const(b),
                    fmt_x_term_latex(c),
                    fmt_signed_const(d)
                );
                (LinearPattern::BothSides, plain, latex)
            }
            Difficulty::Hard => {
                if rng.gen_bool() {
                    // Hard pattern 1: exact simple fraction root `x = p/q` with `q in {2, 3, 4, 5}`.
                    let q = pick_from(rng, &[2, 3, 4, 5]);
                    let mut candidates = Vec::new();
                    for cand in -9i64..=11 {
                        if cand != 0 && gcd_u64(cand.unsigned_abs(), q.unsigned_abs()) == 1 {
                            candidates.push(cand);
                        }
                    }
                    let p = pick_from(rng, &candidates);
                    let m = rng.gen_range_i64(1, 2);
                    let c = rng.gen_range_i64(1, 6);
                    let a = c + m * q;
                    let mut b = sample_nonzero_i64(rng, -12, 12);
                    let mut d = m * p + b;
                    if d == 0 {
                        b = if b == -1 { 2 } else { b + 1 };
                        d = m * p + b;
                    }
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("c".to_string(), c.to_string());
                    parameters.insert("d".to_string(), d.to_string());
                    let plain = format!(
                        "{}{} = {}{}",
                        fmt_x_term_plain(a),
                        fmt_signed_const(b),
                        fmt_x_term_plain(c),
                        fmt_signed_const(d)
                    );
                    let latex = format!(
                        "{}{} = {}{}",
                        fmt_x_term_latex(a),
                        fmt_signed_const(b),
                        fmt_x_term_latex(c),
                        fmt_signed_const(d)
                    );
                    (LinearPattern::FractionRoot, plain, latex)
                } else {
                    // Hard pattern 2: parentheses `a*(x + k) + b = c*x + d`.
                    let x = sample_nonzero_i64(rng, -6, 9);
                    let a = rng.gen_range_i64(2, 6);
                    let mut c = rng.gen_range_i64(1, 5);
                    if c == a {
                        c = if a > 1 { a - 1 } else { a + 1 };
                    }
                    let k = sample_nonzero_i64(rng, -6, 6);
                    let mut b = sample_nonzero_i64(rng, -10, 10);
                    let mut d = a * (x + k) + b - c * x;
                    if d == 0 {
                        b = if b == -1 { 2 } else { b + 1 };
                        d = a * (x + k) + b - c * x;
                    }
                    parameters.insert("a".to_string(), a.to_string());
                    parameters.insert("k".to_string(), k.to_string());
                    parameters.insert("b".to_string(), b.to_string());
                    parameters.insert("c".to_string(), c.to_string());
                    parameters.insert("d".to_string(), d.to_string());
                    let paren = fmt_paren_x_k(k);
                    let plain = format!(
                        "{a}*{paren}{} = {}{}",
                        fmt_signed_const(b),
                        fmt_x_term_plain(c),
                        fmt_signed_const(d)
                    );
                    let latex = format!(
                        "{a}{paren}{} = {}{}",
                        fmt_signed_const(b),
                        fmt_x_term_latex(c),
                        fmt_signed_const(d)
                    );
                    (LinearPattern::ParenBothSides, plain, latex)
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
            prompt_text: "Tentukan nilai x yang memenuhi persamaan berikut.".to_string(),
            prompt_latex,
            parameters,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let eq_root = solve_equation_root(&blueprint.expr_plain)?;

        let pat_str = blueprint
            .parameters
            .get("pattern")
            .map(String::as_str)
            .unwrap_or("");
        let computed = match LinearPattern::parse(pat_str) {
            Some(LinearPattern::OneSide) => {
                let a = IBig::from(param_i64(blueprint, "a")?);
                let b = IBig::from(param_i64(blueprint, "b")?);
                let rhs = IBig::from(param_i64(blueprint, "rhs")?);
                ratio(rhs - b, a)?
            }
            Some(LinearPattern::BothSides | LinearPattern::FractionRoot) => {
                let a = IBig::from(param_i64(blueprint, "a")?);
                let b = IBig::from(param_i64(blueprint, "b")?);
                let c = IBig::from(param_i64(blueprint, "c")?);
                let d = IBig::from(param_i64(blueprint, "d")?);
                ratio(d - b, a - c)?
            }
            Some(LinearPattern::ParenBothSides) => {
                let a = IBig::from(param_i64(blueprint, "a")?);
                let k = IBig::from(param_i64(blueprint, "k")?);
                let b = IBig::from(param_i64(blueprint, "b")?);
                let c = IBig::from(param_i64(blueprint, "c")?);
                let d = IBig::from(param_i64(blueprint, "d")?);
                let ak = &a * &k;
                ratio(d - b - ak, a - c)?
            }
            None => eq_root.clone(),
        };

        if computed != eq_root {
            return Err(GeneratorError::InvalidBlueprint(
                "Hasil parameter persamaan tidak cocok dengan solver persamaan".to_string(),
            ));
        }

        let latex = computed.to_latex();
        Ok((CanonicalAnswer::Scalar(computed), latex))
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
        let Some(pattern) = LinearPattern::parse(pat_str) else {
            return vec![solve_equation_root(&blueprint.expr_plain).map(|v| {
                scalar_distractor(
                    v.checked_neg(),
                    "linear_negated_root",
                    "Tanda positif atau negatif pada nilai x terbalik. Cek kembali hasil pembagian pada langkah akhir.",
                )
            })];
        };

        match pattern {
            LinearPattern::OneSide => {
                let (Ok(a), Ok(b), Ok(rhs)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "rhs"),
                ) else {
                    return Vec::new();
                };
                let (ai, bi, rhsi) = (IBig::from(a), IBig::from(b), IBig::from(rhs));
                let diff = &rhsi - &bi;
                vec![
                    // Bug 1: Forgot to flip sign when moving b -> (rhs + b) / a
                    frac_distractor(
                        &rhsi + &bi,
                        ai.clone(),
                        "linear_forgot_sign_flip",
                        "Tanda konstanta belum dibalik saat pindah ruas. Kalau di kiri ditambah, pindah ke kanan menjadi dikurang, begitu pula sebaliknya.",
                    ),
                    // Bug 2: Inverted division -> a / (rhs - b)
                    frac_distractor(
                        ai.clone(),
                        diff.clone(),
                        "linear_inverted_division",
                        "Urutan pembagian saat mencari x terbalik. Bagilah konstanta di ruas kanan dengan koefisien x.",
                    ),
                    // Bug 3: Negated root -> -(rhs - b) / a
                    frac_distractor(
                        -&diff,
                        ai.clone(),
                        "linear_negated_root",
                        "Tanda positif atau negatif pada hasil x terbalik. Cek lagi tanda ruas kanan setelah pindah ruas.",
                    ),
                    // Bug 4: Subtract coefficient instead of dividing -> (rhs - b) - a
                    frac_distractor(
                        &diff - &ai,
                        IBig::from(1),
                        "linear_sub_coeff_instead_of_div",
                        "Koefisien x seharusnya dipindahkan dengan pembagian. Bagilah ruas kanan dengan koefisien x setelah konstanta dipindah.",
                    ),
                    // Bug 5: Ignored constant b -> rhs / a
                    frac_distractor(
                        rhsi,
                        ai,
                        "linear_ignore_const",
                        "Konstanta di ruas kiri belum dipindahkan ke ruas kanan. Pindahkan konstanta dulu sebelum membagi dengan koefisien x.",
                    ),
                ]
            }
            LinearPattern::BothSides | LinearPattern::FractionRoot => {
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
                let coeff_diff = &ai - &ci;
                let coeff_sum = &ai + &ci;
                let const_diff = &di - &bi;
                let const_sum = &di + &bi;
                vec![
                    // Bug 1: Add coefficients instead of subtracting -> (d - b) / (a + c)
                    frac_distractor(
                        const_diff.clone(),
                        coeff_sum.clone(),
                        "linear_add_instead_of_sub_coeff",
                        "Suku x dari ruas kanan dijumlahkan ke ruas kiri tanpa membalik tanda. Kurangkan koefisien x ruas kanan saat memindahkannya.",
                    ),
                    // Bug 2: Forgot sign flip on constant b -> (d + b) / (a - c)
                    frac_distractor(
                        const_sum.clone(),
                        coeff_diff.clone(),
                        "linear_forgot_sign_flip",
                        "Konstanta dari ruas kiri dipindah ke kanan tanpa membalik tandanya. Balik tanda plus dan minus saat melewati tanda sama dengan.",
                    ),
                    // Bug 3: Inverted division -> (a - c) / (d - b)
                    frac_distractor(
                        coeff_diff.clone(),
                        const_diff.clone(),
                        "linear_inverted_division",
                        "Pembagian di langkah akhir terbalik. Bagilah selisih konstanta dengan selisih koefisien x.",
                    ),
                    // Bug 4: Negated root -> -(d - b) / (a - c)
                    frac_distractor(
                        -&const_diff,
                        coeff_diff,
                        "linear_negated_root",
                        "Tanda pada hasil akhir x terbalik. Periksa kembali tanda positif dan negatif saat membagi ruas kanan dengan koefisien x.",
                    ),
                    // Bug 5: Forgot sign flip on both variable and constant -> (d + b) / (a + c)
                    frac_distractor(
                        const_sum,
                        coeff_sum,
                        "linear_forgot_both_sign_flips",
                        "Kedua suku yang dipindah ruas belum dibalik tandanya. Setiap suku yang melewati tanda sama dengan harus berubah tanda.",
                    ),
                ]
            }
            LinearPattern::ParenBothSides => {
                let (Ok(a), Ok(k), Ok(b), Ok(c), Ok(d)) = (
                    param_i64(blueprint, "a"),
                    param_i64(blueprint, "k"),
                    param_i64(blueprint, "b"),
                    param_i64(blueprint, "c"),
                    param_i64(blueprint, "d"),
                ) else {
                    return Vec::new();
                };
                let (ai, ki, bi, ci, di) = (
                    IBig::from(a),
                    IBig::from(k),
                    IBig::from(b),
                    IBig::from(c),
                    IBig::from(d),
                );
                let coeff_diff = &ai - &ci;
                let coeff_sum = &ai + &ci;
                let expanded_const = &ai * &ki + &bi;
                let rhs_true = &di - &expanded_const;
                vec![
                    // Bug 1: Forgot to multiply k by a -> a*x + k + b = c*x + d
                    frac_distractor(
                        &di - &bi - &ki,
                        coeff_diff.clone(),
                        "linear_drop_parens_const",
                        "Angka di dalam kurung belum ikut dikalikan dengan pengali di depan kurung. Kalikan pengali depan kurung ke x dan juga ke konstanta di dalamnya.",
                    ),
                    // Bug 2: Add coefficients instead of subtracting -> (d - b - a*k) / (a + c)
                    frac_distractor(
                        rhs_true.clone(),
                        coeff_sum,
                        "linear_add_instead_of_sub_coeff",
                        "Suku x dari ruas kanan dijumlahkan ke ruas kiri tanpa membalik tandanya. Kurangkan koefisien x saat memindahkannya ke ruas kiri.",
                    ),
                    // Bug 3: Forgot sign flip on left constants -> (d + b + a*k) / (a - c)
                    frac_distractor(
                        &di + &expanded_const,
                        coeff_diff.clone(),
                        "linear_forgot_sign_flip",
                        "Konstanta di ruas kiri dipindah ke kanan tanpa membalik tandanya. Pastikan tandanya berubah saat melewati tanda sama dengan.",
                    ),
                    // Bug 4: Inverted division -> (a - c) / (d - b - a*k)
                    frac_distractor(
                        coeff_diff.clone(),
                        rhs_true.clone(),
                        "linear_inverted_division",
                        "Urutan pembagian di langkah terakhir terbalik. Bagilah konstanta di ruas kanan dengan koefisien x.",
                    ),
                    // Bug 5: Negated root -> -(d - b - a*k) / (a - c)
                    frac_distractor(
                        -&rhs_true,
                        coeff_diff,
                        "linear_negated_root",
                        "Tanda pada nilai x terbalik. Cek kembali hasil pengurangan dan pembagian tanda negatif pada langkah akhir.",
                    ),
                ]
            }
        }
    }
}
