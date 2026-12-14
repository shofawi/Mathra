use std::collections::BTreeMap;

use dashu::base::Gcd;
use dashu::integer::IBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, Expr, FactCombPattern, current_angle_unit, extract_fact_comb,
    extract_series_expand, parse_expr,
};
use crate::number_theory::prime_factorize_u64;
use crate::steps::{LinearStep, LinearStepKind};

use super::MethodStepsOutput;

pub(super) fn generate_fact_comb_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some(pat) = extract_fact_comb(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Coret faktorial memerlukan bentuk seperti 7! / 5!, ncr(10, 3), atau npr(5, 3)"
                .into(),
        ));
    };
    let ast = parse_expr(&cleaned)?;
    let val = ast.eval(env)?;
    let exact_latex = val.to_latex();
    let exact_plain = match &val {
        ExactValue::Rational(r) if r.denominator().is_one() => r.numerator().to_string(),
        ExactValue::Rational(r) => format!("{}/{}", r.numerator(), r.denominator()),
        _ => val.to_string(),
    };
    let payload = match pat {
        FactCombPattern::Ratio { n, k } => format!("fact|ratio|{n}|{k}|{exact_plain}"),
        FactCombPattern::RatioTwo { n, a, b } => {
            format!("fact|ratio2|{n}|{a}|{b}|{exact_plain}")
        }
        FactCombPattern::Perm { n, r } => format!("fact|npr|{n}|{r}|{exact_plain}"),
        FactCombPattern::Comb { n, r } => format!("fact|ncr|{n}|{r}|{exact_plain}"),
        FactCombPattern::Single { n } => format!("fact|single|{n}|{exact_plain}"),
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Coret Faktorial & Kombinatorika".into(),
        summary_latex: exact_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Urai faktorial pembilang lalu coret faktor yang sama".into(),
                left_latex: payload,
                right_latex: exact_latex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir eksak".into(),
                left_latex: exact_latex.clone(),
                right_latex: exact_latex,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_nt_sengkedan_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(&cleaned)?;
    let Expr::Call { name, args } = ast else {
        return Err(MathError::InvalidStepInput(
            "Tabel sengkedan memerlukan format gcd(a, b) atau lcm(a, b)".into(),
        ));
    };
    if !matches!(name.as_str(), "gcd" | "egcd" | "lcm") || args.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Tabel sengkedan memerlukan format gcd(a, b) atau lcm(a, b)".into(),
        ));
    }
    let to_pos_u64 = |e: &Expr| -> Result<u64, MathError> {
        if let ExactValue::Rational(r) = e.eval(env)?
            && r.denominator().is_one()
            && let Ok(n) = u64::try_from(r.numerator().clone())
            && (1..=1_000_000_000_000).contains(&n)
        {
            return Ok(n);
        }
        Err(MathError::InvalidStepInput(
            "Tabel sengkedan memerlukan dua bilangan bulat positif (1..10^12)".into(),
        ))
    };
    let a0 = to_pos_u64(&args[0])?;
    let b0 = to_pos_u64(&args[1])?;
    let mode = if name == "lcm" { "kpk" } else { "fpb" };

    // Collect sorted unique prime factors of a0 and b0.
    let mut primes: Vec<u64> = prime_factorize_u64(a0)
        .into_iter()
        .chain(prime_factorize_u64(b0))
        .map(|(p, _)| p)
        .collect();
    primes.sort_unstable();
    primes.dedup();

    #[derive(Clone)]
    struct RawRow {
        prime: u64,
        exp: u32,
        cur_a: u64,
        cur_b: u64,
        shared: bool,
    }
    let mut cur_a = a0;
    let mut cur_b = b0;
    let mut raw_rows: Vec<RawRow> = Vec::new();
    for p in primes {
        while cur_a % p == 0 || cur_b % p == 0 {
            let div_a = cur_a % p == 0;
            let div_b = cur_b % p == 0;
            let shared = div_a && div_b;
            raw_rows.push(RawRow {
                prime: p,
                exp: 1,
                cur_a,
                cur_b,
                shared,
            });
            if div_a {
                cur_a /= p;
            }
            if div_b {
                cur_b /= p;
            }
        }
    }

    // Compress consecutive identical (prime, shared) rows when raw_rows > 12 (anti-DOM-flood).
    let rows: Vec<RawRow> = if raw_rows.len() > 12 {
        let mut grouped: Vec<RawRow> = Vec::new();
        for r in raw_rows {
            if let Some(last) = grouped.last_mut()
                && last.prime == r.prime
                && last.shared == r.shared
            {
                last.exp += r.exp;
            } else {
                grouped.push(r);
            }
        }
        grouped
    } else {
        raw_rows
    };

    let fpb = a0.gcd(b0);
    let kpk = IBig::from(a0 / fpb) * IBig::from(b0);
    let fpb_s = fpb.to_string();
    let kpk_s = kpk.to_string();
    let summary_latex = if mode == "kpk" {
        kpk_s.clone()
    } else {
        fpb_s.clone()
    };

    let encoded_rows: Vec<String> = rows
        .iter()
        .map(|r| {
            let div_lbl = if r.exp == 1 {
                r.prime.to_string()
            } else {
                format!("{}^{}", r.prime, r.exp)
            };
            let sh = if r.shared { "1" } else { "0" };
            format!("{div_lbl},{},{},{sh}", r.cur_a, r.cur_b)
        })
        .collect();
    let payload = format!(
        "sengkedan|{mode}|{a0}|{b0}|{fpb_s}|{kpk_s}|{}",
        encoded_rows.join(";")
    );

    Ok(MethodStepsOutput::StepsList {
        method_title: if mode == "kpk" {
            "Tabel Sengkedan KPK & FPB".into()
        } else {
            "Tabel Sengkedan FPB & KPK".into()
        },
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Bagi kedua bilangan dengan faktor prima hingga menjadi 1"
                    .into(),
                left_latex: payload,
                right_latex: summary_latex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("FPB = {fpb_s}, KPK = {kpk_s}"),
                left_latex: summary_latex.clone(),
                right_latex: summary_latex,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_series_expand_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some(ser) = extract_series_expand(&cleaned, env) else {
        return Err(MathError::InvalidStepInput(
            "Uraian deret memerlukan bentuk sigma (\\sum) atau produk (\\prod) berhingga"
                .into(),
        ));
    };
    let kind_tag = if ser.is_product { "prod" } else { "sum" };
    // Sanitize `|` / `;` / `,` in body_plain just in case.
    let body_clean = ser
        .body_plain
        .replace('|', "/")
        .replace(';', " ")
        .replace(',', " ");
    let encoded_terms: Vec<String> = ser
        .terms
        .iter()
        .map(|t| {
            if t.is_ellipsis {
                "...".to_string()
            } else {
                format!("{},{},{}", t.index, t.value_str, t.running_str)
            }
        })
        .collect();
    let payload = format!(
        "series|{kind_tag}|{}|{}|{}|{}|{}|{}|{}",
        ser.var,
        ser.start,
        ser.end,
        ser.count,
        body_clean,
        ser.total_plain,
        encoded_terms.join(";")
    );
    Ok(MethodStepsOutput::StepsList {
        method_title: if ser.is_product {
            "Uraian Perkalian Produk (Π)".into()
        } else {
            "Uraian Deret Sigma (Σ)".into()
        },
        summary_latex: ser.total_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: format!(
                    "Substitusikan {} = {} sampai {} ({} suku)",
                    ser.var, ser.start, ser.end, ser.count
                ),
                left_latex: payload,
                right_latex: ser.total_latex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir deret".into(),
                left_latex: ser.total_latex.clone(),
                right_latex: ser.total_latex,
                sub_steps: Vec::new(),
            },
        ],
    })
}

fn fmt_clean_deg(deg: f64) -> String {
    let r = deg.round();
    if (deg - r).abs() < 1e-6 {
        format!("{}°", r as i64)
    } else {
        let s = format!("{deg:.2}");
        format!("{}°", s.trim_end_matches('0').trim_end_matches('.'))
    }
}

pub(super) fn generate_trig_visual_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(cleaned)?;
    let Expr::Call { name, args } = ast else {
        return Err(MathError::InvalidStepInput(
            "Visual trigonometri memerlukan sin(θ), cos(θ), atau tan(θ)".into(),
        ));
    };
    if !matches!(name.as_str(), "sin" | "cos" | "tan") || args.len() != 1 {
        return Err(MathError::InvalidStepInput(
            "Visual trigonometri memerlukan sin(θ), cos(θ), atau tan(θ)".into(),
        ));
    }
    let arg_ast = &args[0];
    let arg_val = arg_ast.eval(env)?;
    let raw_f64 = arg_val.to_f64();
    if !raw_f64.is_finite() {
        return Err(MathError::InvalidNumber("Sudut tidak hingga".into()));
    }

    let unit = current_angle_unit();
    let (angle_deg, angle_rad, angle_label) = match unit {
        AngleUnit::Deg => (raw_f64, raw_f64.to_radians(), fmt_clean_deg(raw_f64)),
        AngleUnit::Rad => {
            let deg = raw_f64.to_degrees();
            let deg_s = fmt_clean_deg(deg);
            let lbl = format!("{} ({deg_s})", arg_ast.to_plain_string());
            (deg, raw_f64, lbl)
        }
    };

    let eval_trig_exact = |fn_name: &str| -> Result<ExactValue, MathError> {
        let call = Expr::Call {
            name: fn_name.to_string(),
            args: vec![arg_ast.clone()],
        };
        call.eval(env)
    };

    let sin_val = eval_trig_exact("sin")?;
    let cos_val = eval_trig_exact("cos")?;
    let tan_res = eval_trig_exact("tan");

    let sin_latex = sin_val.to_latex();
    let cos_latex = cos_val.to_latex();
    let (tan_latex, tan_display) = match &tan_res {
        Ok(v) => (v.to_latex(), v.to_string()),
        Err(_) => (r"\text{tak terdefinisi}".to_string(), "tak terdefinisi".to_string()),
    };

    let (result_latex, result_display) = match name.as_str() {
        "sin" => (sin_latex.clone(), sin_val.to_string()),
        "cos" => (cos_latex.clone(), cos_val.to_string()),
        _ => (tan_latex.clone(), tan_display),
    };

    let norm_deg = ((angle_deg % 360.0) + 360.0) % 360.0;
    let near = |target: f64| (norm_deg - target).abs() < 1e-4;
    let explanation = if near(0.0) || near(180.0) || near(360.0) {
        "Jarum rebah datar pada sumbu mendatar (X). Tingginya (sin) adalah 0, sedangkan panjang mendatarnya (cos) penuh sepanjang jari-jari (±1).".to_string()
    } else if near(90.0) || near(270.0) {
        "Jarum berdiri tegak lurus pada sumbu tegak (Y). Tingginya (sin) penuh sepanjang jari-jari (±1), sedangkan bayangan mendatarnya (cos) habis menjadi 0 (karena itu tan = sin ÷ 0 tidak terdefinisi).".to_string()
    } else if near(30.0) || near(150.0) || near(210.0) || near(330.0) {
        "Segitiga siku-siku 30°–60°–90° adalah separuh segitiga sama sisi dengan sisi miring 1. Karena itu tingginya (sin) tepat separuh dari 1 yaitu 1/2, lalu alasnya (cos) didapat dari Pythagoras: √(1² − (1/2)²) = √3/2.".to_string()
    } else if near(45.0) || near(135.0) || near(225.0) || near(315.0) {
        "Pada sudut 45°, segitiga siku-sikunya sama kaki sehingga tinggi (sin) dan alas (cos) sama panjang. Dari Pythagoras s² + s² = 1², didapat panjang keduanya √2/2 dan tan = tinggi ÷ alas = ±1.".to_string()
    } else if near(60.0) || near(120.0) || near(240.0) || near(300.0) {
        "Kebalikan dari segitiga 30°: sekarang alas mendatarnya (cos) yang tepat separuh sisi miring (1/2), sedangkan tingginya (sin) = √(1² − (1/2)²) = √3/2.".to_string()
    } else {
        format!(
            "Putar jarum sepanjang 1 sejauh {} dari arah kanan. Tinggi ujung jarum ke lantai adalah sin, bayangan mendatarnya adalah cos, dan kemiringannya (sin ÷ cos) adalah tan.",
            fmt_clean_deg(angle_deg)
        )
    };

    let deg_tex = fmt_clean_deg(angle_deg).replace('°', r"^{\circ}");
    let sin_cos_pair = format!(
        r"\sin({deg_tex}) = {sin_latex},\quad \cos({deg_tex}) = {cos_latex}"
    );
    let mut steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Putar jarum jari-jari r = 1 sejauh {}", fmt_clean_deg(angle_deg)),
            left_latex: r"\theta".into(),
            right_latex: deg_tex.clone(),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Bentuk segitiga siku-siku: tinggi = sin(θ), alas = cos(θ)".into(),
            left_latex: sin_cos_pair.clone(),
            right_latex: sin_cos_pair,
            sub_steps: Vec::new(),
        },
    ];
    if name == "tan" {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hitung kemiringan tan(θ) = tinggi ÷ alas = sin(θ) ÷ cos(θ)".into(),
            left_latex: format!(r"\tan({deg_tex}) = \frac{{{sin_latex}}}{{{cos_latex}}}"),
            right_latex: result_latex.clone(),
            sub_steps: Vec::new(),
        });
    } else {
        let label = if name == "sin" {
            "Baca panjang garis tinggi (depan sudut)"
        } else {
            "Baca panjang garis alas (samping sudut)"
        };
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: label.into(),
            left_latex: format!(r"\operatorname{{{name}}}({deg_tex})"),
            right_latex: result_latex.clone(),
            sub_steps: Vec::new(),
        });
    }

    Ok(MethodStepsOutput::TrigVisual {
        method_title: format!("Visual {name}({angle_label})"),
        func_name: name,
        angle_deg,
        angle_rad,
        angle_label,
        sin_latex,
        cos_latex,
        tan_latex,
        result_latex,
        result_display,
        explanation,
        steps,
    })
}
