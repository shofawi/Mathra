use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};

pub struct AljabarHotsGenerator;

#[derive(Debug, Clone, Copy)]
enum HotsPattern {
    /// `jika(x + 1/x = k, x^2 + 1/x^2)` -> `k^2 - 2` (Easy)
    RecipPlusSq,
    /// `jika(x - 1/x = k, x^2 + 1/x^2)` -> `k^2 + 2` (Medium)
    RecipMinusSq,
    /// `jika(a + b = s ; a*b = p, a^2 + b^2)` -> `s^2 - 2p` (Medium)
    SymSumSq,
    /// `jika(m^2 = r^2 ; m > 0 ; m + m*n = t, n^2)` -> `n^2` (Hard)
    ChainedPosBranch,
    /// `jika(x + 1/x = k, x^3 + 1/x^3)` -> `k^3 - 3k` (Hard)
    RecipPlusCube,
}

impl HotsPattern {
    fn as_str(self) -> &'static str {
        match self {
            Self::RecipPlusSq => "recip_plus_sq",
            Self::RecipMinusSq => "recip_minus_sq",
            Self::SymSumSq => "sym_sum_sq",
            Self::ChainedPosBranch => "chained_pos_branch",
            Self::RecipPlusCube => "recip_plus_cube",
        }
    }

    fn parse(s: &str) -> Option<Self> {
        match s {
            "recip_plus_sq" => Some(Self::RecipPlusSq),
            "recip_minus_sq" => Some(Self::RecipMinusSq),
            "sym_sum_sq" => Some(Self::SymSumSq),
            "chained_pos_branch" => Some(Self::ChainedPosBranch),
            "recip_plus_cube" => Some(Self::RecipPlusCube),
            _ => None,
        }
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

fn int_distractor(val: i64, misconception_id: &str, diagnostic_hint: &str) -> Distractor {
    let ev = ExactValue::from_int(val);
    Distractor {
        display_latex: ev.to_latex(),
        canonical: CanonicalAnswer::Scalar(ev),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: diagnostic_hint.to_string(),
        source: DistractorSource::BuggySolver,
    }
}

impl TopicGenerator for AljabarHotsGenerator {
    fn id(&self) -> &'static str {
        "aljabar_hots"
    }

    fn title(&self) -> &'static str {
        "Aljabar Bersyarat & HOTS"
    }

    fn level(&self) -> &'static str {
        "sma"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut params = BTreeMap::new();
        let (pattern, prompt_text, prompt_latex, board_expr) = match difficulty {
            Difficulty::Easy => {
                let k = rng.gen_range_i64(3, 12);
                params.insert("k".into(), k.to_string());
                (
                    HotsPattern::RecipPlusSq,
                    "Tentukan nilai bentuk kuadrat resiprokal berikut:".to_string(),
                    format!(
                        r"\text{{Jika }} x + \frac{{1}}{{x}} = {k}, \text{{ maka }} x^2 + \frac{{1}}{{x^2}} = \dots"
                    ),
                    format!("jika(x + 1/x = {k}, x^2 + 1/x^2)"),
                )
            }
            Difficulty::Medium => {
                if rng.gen_range_usize(0, 1) == 0 {
                    let k = rng.gen_range_i64(2, 11);
                    params.insert("k".into(), k.to_string());
                    (
                        HotsPattern::RecipMinusSq,
                        "Tentukan nilai bentuk kuadrat resiprokal berikut:".to_string(),
                        format!(
                            r"\text{{Jika }} x - \frac{{1}}{{x}} = {k}, \text{{ maka }} x^2 + \frac{{1}}{{x^2}} = \dots"
                        ),
                        format!("jika(x - 1/x = {k}, x^2 + 1/x^2)"),
                    )
                } else {
                    let s = rng.gen_range_i64(6, 15);
                    let p = rng.gen_range_i64(2, 14);
                    params.insert("s".into(), s.to_string());
                    params.insert("p".into(), p.to_string());
                    (
                        HotsPattern::SymSumSq,
                        "Gunakan identitas aljabar untuk mencari nilai berikut:".to_string(),
                        format!(
                            r"\text{{Jika }} a + b = {s} \text{{ dan }} ab = {p}, \text{{ maka }} a^2 + b^2 = \dots"
                        ),
                        format!("jika(a + b = {s} ; a*b = {p}, a^2 + b^2)"),
                    )
                }
            }
            Difficulty::Hard => {
                if rng.gen_range_usize(0, 1) == 0 {
                    let r = rng.gen_range_i64(3, 9);
                    let n = rng.gen_range_i64(2, 8);
                    let r2 = r * r;
                    let t = r * (1 + n);
                    params.insert("r".into(), r.to_string());
                    params.insert("n".into(), n.to_string());
                    params.insert("r2".into(), r2.to_string());
                    params.insert("t".into(), t.to_string());
                    (
                        HotsPattern::ChainedPosBranch,
                        "Perhatikan syarat domain lalu tentukan nilai yang diminta:".to_string(),
                        format!(
                            r"\text{{Jika }} m^2 = {r2},\; m > 0, \text{{ dan }} m + mn = {t}, \text{{ maka }} n^2 = \dots"
                        ),
                        format!("jika(m^2 = {r2} ; m > 0 ; m + m*n = {t}, n^2)"),
                    )
                } else {
                    let k = rng.gen_range_i64(3, 7);
                    params.insert("k".into(), k.to_string());
                    (
                        HotsPattern::RecipPlusCube,
                        "Tentukan nilai bentuk kubik resiprokal berikut:".to_string(),
                        format!(
                            r"\text{{Jika }} x + \frac{{1}}{{x}} = {k}, \text{{ maka }} x^3 + \frac{{1}}{{x^3}} = \dots"
                        ),
                        format!("jika(x + 1/x = {k}, x^3 + 1/x^3)"),
                    )
                }
            }
        };

        params.insert("pattern".into(), pattern.as_str().to_string());

        ProblemBlueprint {
            topic_id: self.id().to_string(),
            difficulty,
            seed,
            prompt_text,
            prompt_latex,
            expr_plain: board_expr.clone(),
            board_expression: board_expr,
            parameters: params,
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let pat_str = blueprint
            .parameters
            .get("pattern")
            .ok_or_else(|| GeneratorError::InvalidBlueprint("Parameter 'pattern' hilang".into()))?;
        let pattern = HotsPattern::parse(pat_str).ok_or_else(|| {
            GeneratorError::InvalidBlueprint(format!("Pola aljabar_hots tidak dikenal: {pat_str}"))
        })?;

        let ans = match pattern {
            HotsPattern::RecipPlusSq => {
                let k = param_i64(blueprint, "k")?;
                k * k - 2
            }
            HotsPattern::RecipMinusSq => {
                let k = param_i64(blueprint, "k")?;
                k * k + 2
            }
            HotsPattern::SymSumSq => {
                let s = param_i64(blueprint, "s")?;
                let p = param_i64(blueprint, "p")?;
                s * s - 2 * p
            }
            HotsPattern::ChainedPosBranch => {
                let n = param_i64(blueprint, "n")?;
                n * n
            }
            HotsPattern::RecipPlusCube => {
                let k = param_i64(blueprint, "k")?;
                k * k * k - 3 * k
            }
        };

        let ev = ExactValue::from_int(ans);
        Ok((CanonicalAnswer::Scalar(ev.clone()), ev.to_latex()))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let Some(pattern) = blueprint
            .parameters
            .get("pattern")
            .and_then(|s| HotsPattern::parse(s))
        else {
            return Vec::new();
        };

        match pattern {
            HotsPattern::RecipPlusSq => {
                let Ok(k) = param_i64(blueprint, "k") else {
                    return Vec::new();
                };
                vec![
                    Ok(int_distractor(
                        k * k,
                        "hots_recip_forgot_minus_2",
                        "Saat menguadratkan (x + 1/x)², muncul suku tengah +2. Jadi hasilnya k² - 2, bukan langsung k².",
                    )),
                    Ok(int_distractor(
                        k * k + 2,
                        "hots_recip_wrong_sign",
                        "Tanda di soal adalah tambah, sehingga suku +2 pindah ruas menjadi -2, bukan +2.",
                    )),
                    Ok(int_distractor(
                        2 * k,
                        "hots_recip_double_instead_square",
                        "Ruas kanan dikuadratkan menjadi k², bukan dikali dua menjadi 2k.",
                    )),
                ]
            }
            HotsPattern::RecipMinusSq => {
                let Ok(k) = param_i64(blueprint, "k") else {
                    return Vec::new();
                };
                vec![
                    Ok(int_distractor(
                        k * k - 2,
                        "hots_recip_minus_wrong_sign",
                        "Pada (x - 1/x)² muncul suku -2. Saat pindah ruas ke kanan tandanya berubah menjadi +2.",
                    )),
                    Ok(int_distractor(
                        k * k,
                        "hots_recip_minus_forgot_plus_2",
                        "Hasil (x - 1/x)² punya suku tengah -2, sehingga x² + 1/x² = k² + 2, bukan k².",
                    )),
                    Ok(int_distractor(
                        k * k + 4,
                        "hots_recip_minus_added_4",
                        "Suku tengah 2·x·(1/x) bernilai 2, bukan 4.",
                    )),
                ]
            }
            HotsPattern::SymSumSq => {
                let (Ok(s), Ok(p)) = (param_i64(blueprint, "s"), param_i64(blueprint, "p")) else {
                    return Vec::new();
                };
                vec![
                    Ok(int_distractor(
                        s * s + 2 * p,
                        "hots_sym_wrong_sign",
                        "Karena (a + b)² = a² + 2ab + b², suku 2ab harus dikurangkan dari (a + b)², bukan ditambahkan.",
                    )),
                    Ok(int_distractor(
                        s * s - p,
                        "hots_sym_forgot_factor_2",
                        "Jangan lupa angka 2 pada rumus (a + b)² = a² + 2ab + b², jadi kurangkan 2ab, bukan ab saja.",
                    )),
                    Ok(int_distractor(
                        s * s,
                        "hots_sym_forgot_2ab",
                        "a² + b² tidak sama dengan (a + b)²; masih ada suku 2ab yang perlu dikurangkan.",
                    )),
                ]
            }
            HotsPattern::ChainedPosBranch => {
                let Ok(n) = param_i64(blueprint, "n") else {
                    return Vec::new();
                };
                let neg_branch_n = -n - 2;
                vec![
                    Ok(int_distractor(
                        neg_branch_n * neg_branch_n,
                        "hots_ignored_positive_domain",
                        "Syarat m > 0 menggugurkan cabang m negatif. Pakai akar m yang positif saja sebelum mencari n.",
                    )),
                    Ok(int_distractor(
                        n,
                        "hots_forgot_square_target",
                        "Yang ditanyakan adalah n², bukan nilai n saja.",
                    )),
                    Ok(int_distractor(
                        (n + 1) * (n + 1),
                        "hots_forgot_subtract_m",
                        "Pada m + mn = t, kurangkan m terlebih dahulu sebelum membagi dengan m.",
                    )),
                ]
            }
            HotsPattern::RecipPlusCube => {
                let Ok(k) = param_i64(blueprint, "k") else {
                    return Vec::new();
                };
                vec![
                    Ok(int_distractor(
                        k * k * k + 3 * k,
                        "hots_cube_wrong_sign",
                        "Dari (x + 1/x)³ = x³ + 1/x³ + 3(x + 1/x), suku 3k pindah ruas menjadi -3k, bukan +3k.",
                    )),
                    Ok(int_distractor(
                        k * k * k - k,
                        "hots_cube_forgot_factor_3",
                        "Koefisien suku tengah pangkat tiga adalah 3, sehingga rumusnya k³ - 3k, bukan k³ - k.",
                    )),
                    Ok(int_distractor(
                        k * k * k,
                        "hots_cube_forgot_3k",
                        "x³ + 1/x³ tidak sama dengan (x + 1/x)³; masih perlu dikurangi 3k.",
                    )),
                ]
            }
        }
    }
}
