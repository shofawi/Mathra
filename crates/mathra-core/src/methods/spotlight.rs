use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, ExponentLawPattern, Expr, LogLawPattern, PercentOpKind, RadicalOpPattern,
    extract_common_factor_dist, extract_decimal_binary_pair, extract_exponent_law,
    extract_fraction_binary_pair, extract_integer_binary_pair, extract_log_law,
    extract_percent_op, extract_radical_op, parse_expr,
};
use crate::steps::{LinearStep, LinearStepKind};

use super::MethodStepsOutput;

pub(super) fn generate_add_bersusun_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Add, b_s)) = extract_integer_binary_pair(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Penjumlahan bersusun memerlukan dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s.clone()))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s.clone()))?;
    let sum = (&a + &b).to_string();
    Ok(MethodStepsOutput::StepsList {
        method_title: "Penjumlahan Bersusun".into(),
        summary_latex: sum.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Susun sesuai nilai tempat (satuan lurus satuan)".into(),
                left_latex: format!("{a_s} + {b_s}"),
                right_latex: sum.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir penjumlahan bersusun".into(),
                left_latex: sum.clone(),
                right_latex: sum,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_sub_bersusun_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Sub, b_s)) = extract_integer_binary_pair(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Pengurangan bersusun memerlukan dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s.clone()))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s.clone()))?;
    let diff = (&a - &b).to_string();
    Ok(MethodStepsOutput::StepsList {
        method_title: "Pengurangan Bersusun".into(),
        summary_latex: diff.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Susun sesuai nilai tempat dan pinjam bila digit atas lebih kecil".into(),
                left_latex: format!("{a_s} - {b_s}"),
                right_latex: diff.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir pengurangan bersusun".into(),
                left_latex: diff.clone(),
                right_latex: diff,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_frac_visual_op_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((n1, d1, op, n2, d2)) = extract_fraction_binary_pair(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Operasi pecahan visual memerlukan dua bilangan dengan minimal satu pecahan"
                .into(),
        ));
    };
    let op_sym = match op {
        BinaryOp::Add => "+",
        BinaryOp::Sub => "-",
        BinaryOp::Mul => "*",
        BinaryOp::Div => "/",
        _ => {
            return Err(MathError::InvalidStepInput(
                "Operator pecahan harus +, -, *, atau /".into(),
            ));
        }
    };
    let a_r = RBig::from_parts_signed(n1.into(), d1.into());
    let b_r = RBig::from_parts_signed(n2.into(), d2.into());
    let res_r = match op {
        BinaryOp::Add => a_r + b_r,
        BinaryOp::Sub => a_r - b_r,
        BinaryOp::Mul => a_r * b_r,
        BinaryOp::Div => {
            if b_r.is_zero() {
                return Err(MathError::DivisionByZero);
            }
            a_r / b_r
        }
        _ => unreachable!(),
    };
    let res_val = ExactValue::Rational(res_r);
    let summary_latex = res_val.to_latex();
    Ok(MethodStepsOutput::StepsList {
        method_title: "Operasi Pecahan Visual".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Siapkan kedua pecahan untuk dioperasikan".into(),
                left_latex: format!("{n1}/{d1} {op_sym} {n2}/{d2}"),
                right_latex: summary_latex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir dalam bentuk paling sederhana".into(),
                left_latex: summary_latex.clone(),
                right_latex: summary_latex,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_sqrt_simplify_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let ast = parse_expr(&cleaned)?;
    let Expr::Call { name, args } = ast else {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan akar memerlukan bentuk sqrt(n)".into(),
        ));
    };
    if name != "sqrt" || args.len() != 1 {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan akar memerlukan satu argumen bulat ≥ 2".into(),
        ));
    }
    let ExactValue::Rational(r) = args[0].eval(env)? else {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan akar memerlukan bilangan bulat positif ≥ 2".into(),
        ));
    };
    if !r.denominator().is_one() {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan akar memerlukan bilangan bulat positif ≥ 2".into(),
        ));
    }
    let n = u64::try_from(r.numerator().clone()).map_err(|_| {
        MathError::InvalidStepInput("Bilangan di dalam akar harus bulat positif ≥ 2".into())
    })?;
    if !(2..=1_000_000_000).contains(&n) {
        return Err(MathError::InvalidStepInput(
            "Bilangan di dalam akar harus di antara 2 sampai 1.000.000.000".into(),
        ));
    }
    let exact_root = ExactValue::from_int(n).checked_sqrt()?;
    let summary_latex = exact_root.to_latex();
    // Compute largest perfect square factor outside^2 * inside = n
    let mut outside: u64 = 1;
    let mut inside: u64 = n;
    let mut d: u64 = 2;
    while d * d <= inside {
        while inside % (d * d) == 0 {
            outside *= d;
            inside /= d * d;
        }
        d += if d == 2 { 1 } else { 2 };
    }
    let sqrt_subs = if outside > 1 && inside > 1 {
        let sq = outside * outside;
        let eq1 = format!(r"\sqrt{{{n}}} = \sqrt{{{sq} \cdot {inside}}}");
        let eq2 = format!(r"\sqrt{{{sq}}} \cdot \sqrt{{{inside}}} = {summary_latex}");
        vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Pisahkan faktor kuadrat sempurna terbesar dari ${n}$"),
                eq1.clone(),
                eq1,
            ),
            LinearStep::new(
                LinearStepKind::Conclude,
                "Tarik akar dari faktor kuadrat sempurnanya",
                eq2.clone(),
                eq2,
            ),
        ]
    } else if outside > 1 && inside == 1 {
        let eq = format!(r"\sqrt{{{n}}} = \sqrt{{{outside}^2}} = {outside}");
        vec![LinearStep::new(
            LinearStepKind::Conclude,
            format!("Karena ${n} = {outside}^2$, akarnya bernilai bilangan bulat"),
            eq.clone(),
            eq,
        )]
    } else {
        Vec::new()
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Sederhanakan Akar Kuadrat".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Faktorkan ${n}$ untuk mencari faktor kuadrat sempurna di dalam akar"),
                format!("sqrt({n})"),
                summary_latex.clone(),
            )
            .with_sub_steps(sqrt_subs),
            LinearStep::new(
                LinearStepKind::Conclude,
                format!("Hasil penyederhanaan $\\sqrt{{{n}}}$"),
                summary_latex.clone(),
                summary_latex,
            ),
        ],
    })
}

pub(super) fn generate_exp_laws_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some(pat) = extract_exponent_law(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Sifat pangkat memerlukan operasi pangkat dengan basis sama (misal 2^2 * 2^3)"
                .into(),
        ));
    };
    let (root, total_exp, payload) = match &pat {
        ExponentLawPattern::PowerOfPower {
            base,
            inner_exp,
            outer_exp,
        } => (
            *base,
            inner_exp.saturating_mul(*outer_exp),
            format!("powpow|{base}|{inner_exp}|{outer_exp}"),
        ),
        ExponentLawPattern::Chain { root_base, terms } => {
            let sum_e: i64 = terms
                .iter()
                .map(|t| (t.sign as i64) * t.raw_exp * t.base_pow_k)
                .sum();
            let enc_terms = terms
                .iter()
                .map(|t| format!("{}:{}:{}:{}", t.sign, t.raw_base, t.raw_exp, t.base_pow_k))
                .collect::<Vec<_>>()
                .join(",");
            (*root_base, sum_e, format!("chain|{root_base}|{enc_terms}"))
        }
    };
    // Compute exact simplified result directly from `root^total_exp` so even `2^100 * 2^50 / 2^145 = 2^5 = 32`
    // avoids huge intermediate evaluation AND stays 100% exact!
    let (summary_latex, exact_display) = if total_exp.abs() <= 64 {
        let exact_v = ExactValue::from_int(root).checked_pow(&ExactValue::from_int(total_exp))?;
        (exact_v.to_latex(), exact_v.to_string())
    } else {
        let tex = format!("{root}^{{{total_exp}}}");
        let disp = format!("{root}^{total_exp}");
        (tex, disp)
    };
    let exp_subs = match &pat {
        ExponentLawPattern::PowerOfPower {
            base,
            inner_exp,
            outer_exp,
        } => {
            let eq = format!(
                r"\left({base}^{{{inner_exp}}}\right)^{{{outer_exp}}} = {base}^{{{inner_exp} \cdot {outer_exp}}} = {base}^{{{total_exp}}}"
            );
            let mut subs = vec![LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan pangkat dalam dan pangkat luar",
                eq.clone(),
                eq,
            )];
            if total_exp.abs() <= 64 && summary_latex != format!("{root}^{{{total_exp}}}") {
                let ev = format!(r"{root}^{{{total_exp}}} = {summary_latex}");
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Hitung nilai pangkat akhirnya",
                    ev.clone(),
                    ev,
                ));
            }
            subs
        }
        ExponentLawPattern::Chain { root_base, terms } => {
            let mut exp_parts = Vec::new();
            for (i, t) in terms.iter().enumerate() {
                let eff = t.raw_exp * t.base_pow_k;
                if i == 0 {
                    if t.sign < 0 {
                        exp_parts.push(format!("-{eff}"));
                    } else {
                        exp_parts.push(format!("{eff}"));
                    }
                } else if t.sign < 0 {
                    exp_parts.push(format!("- {eff}"));
                } else {
                    exp_parts.push(format!("+ {eff}"));
                }
            }
            let comb_eq = format!(
                r"{root_base}^{{{}}} = {root_base}^{{{total_exp}}}",
                exp_parts.join(" ")
            );
            let mut subs = vec![LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Gabungkan pangkat pada basis sama ${root_base}$"),
                comb_eq.clone(),
                comb_eq,
            )];
            if total_exp.abs() <= 64 && summary_latex != format!("{root}^{{{total_exp}}}") {
                let ev = format!(r"{root}^{{{total_exp}}} = {summary_latex}");
                subs.push(LinearStep::new(
                    LinearStepKind::Conclude,
                    "Hitung nilai pangkat akhirnya",
                    ev.clone(),
                    ev,
                ));
            }
            subs
        }
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Sifat Pangkat / Eksponen".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep::new(
                LinearStepKind::Initial,
                format!("Samakan basis ke ${root}$ lalu gabungkan pangkatnya terlebih dahulu"),
                format!("{payload}|{exact_display}"),
                summary_latex.clone(),
            )
            .with_sub_steps(exp_subs),
            LinearStep::new(
                LinearStepKind::Conclude,
                "Hasil akhir penyederhanaan pangkat",
                summary_latex.clone(),
                summary_latex,
            ),
        ],
    })
}

pub(super) fn generate_rad_ops_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some(pat) = extract_radical_op(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Operasi akar memerlukan bentuk seperti sqrt(12) + sqrt(27) atau 6 / sqrt(3)"
                .into(),
        ));
    };
    let ast = parse_expr(&cleaned)?;
    let val = ast.eval(env)?;
    let summary_latex = val.to_latex();
    let exact_display = val.to_string();
    let payload = match pat {
        RadicalOpPattern::AddSub { op, c1, r1, c2, r2 } => {
            let sym = if matches!(op, BinaryOp::Add) { "+" } else { "-" };
            format!("addsub|{sym}|{c1}|{r1}|{c2}|{r2}|{exact_display}")
        }
        RadicalOpPattern::Mul { c1, r1, c2, r2 } => {
            format!("mul|{c1}|{r1}|{c2}|{r2}|{exact_display}")
        }
        RadicalOpPattern::Rationalize {
            num,
            den_coeff,
            den_rad,
        } => format!("rat|{num}|{den_coeff}|{den_rad}|{exact_display}"),
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Operasi & Rasionalisasi Akar".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Sederhanakan akar terlebih dahulu sebelum digabungkan".into(),
                left_latex: payload,
                right_latex: summary_latex.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir bentuk akar sederhana".into(),
                left_latex: summary_latex.clone(),
                right_latex: summary_latex,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_log_laws_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some(pat) = extract_log_law(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Sifat logaritma memerlukan bentuk seperti log(4) + log(25) atau ln(e^5)".into(),
        ));
    };
    // Combine argument FIRST so `log(4) + log(25) -> log(100) = 2` is 100% exact without float drift!
    let combined_expr_str = match &pat {
        LogLawPattern::Combine { func, op, a, b } => {
            if matches!(op, BinaryOp::Add) {
                format!("{func}({a} * {b})")
            } else {
                format!("{func}({a} / {b})")
            }
        }
        LogLawPattern::Power {
            func,
            base_label,
            exp,
        } => format!("({exp}) * {func}({base_label})"),
    };
    let val = parse_expr(&combined_expr_str)?.eval(env)?;
    let summary_latex = val.to_latex();
    let exact_display = val.to_string();
    let log_subs = match &pat {
        LogLawPattern::Combine { func, op, a, b } => {
            let f_tex = format!(r"\{func}");
            if matches!(op, BinaryOp::Add) {
                let eq = format!(r"{f_tex}({a}) + {f_tex}({b}) = {f_tex}\left({a} \cdot {b}\right)");
                let ev = format!(r"{f_tex}\left({a} \cdot {b}\right) = {summary_latex}");
                vec![
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        "Jumlah logaritma sebasis digabung menjadi perkalian argumen",
                        eq.clone(),
                        eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        "Hitung nilai logaritma gabungannya",
                        ev.clone(),
                        ev,
                    ),
                ]
            } else {
                let eq = format!(r"{f_tex}({a}) - {f_tex}({b}) = {f_tex}\left(\frac{{{a}}}{{{b}}}\right)");
                let ev = format!(r"{f_tex}\left(\frac{{{a}}}{{{b}}}\right) = {summary_latex}");
                vec![
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        "Selisih logaritma sebasis digabung menjadi pembagian argumen",
                        eq.clone(),
                        eq,
                    ),
                    LinearStep::new(
                        LinearStepKind::Conclude,
                        "Hitung nilai logaritma gabungannya",
                        ev.clone(),
                        ev,
                    ),
                ]
            }
        }
        LogLawPattern::Power {
            func,
            base_label,
            exp,
        } => {
            let f_tex = format!(r"\{func}");
            let eq = format!(
                r"{f_tex}\left({base_label}^{{{exp}}}\right) = {exp} \cdot {f_tex}({base_label}) = {summary_latex}"
            );
            vec![LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Turunkan pangkat argumen ke depan sebagai pengali",
                eq.clone(),
                eq,
            )]
        }
    };
    let payload = match pat {
        LogLawPattern::Combine { func, op, a, b } => {
            let sym = if matches!(op, BinaryOp::Add) { "+" } else { "-" };
            format!("combine|{func}|{sym}|{a}|{b}|{exact_display}")
        }
        LogLawPattern::Power {
            func,
            base_label,
            exp,
        } => format!("power|{func}|{base_label}|{exp}|{exact_display}"),
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Sifat Logaritma".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep::new(
                LinearStepKind::Initial,
                "Gabungkan logaritma memakai sifat dasar sebelum dihitung",
                payload,
                summary_latex.clone(),
            )
            .with_sub_steps(log_subs),
            LinearStep::new(
                LinearStepKind::Conclude,
                "Hasil akhir penyederhanaan logaritma",
                summary_latex.clone(),
                summary_latex,
            ),
        ],
    })
}

pub(super) fn generate_dec_bersusun_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, op, b_s)) = extract_decimal_binary_pair(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Operasi desimal bersusun memerlukan dua bilangan desimal/bulat dengan koma"
                .into(),
        ));
    };
    let ast = parse_expr(&cleaned)?;
    let val = ast.eval(env)?;
    let summary_latex = val.to_latex();
    let op_sym = match op {
        BinaryOp::Add => "+",
        BinaryOp::Sub => "-",
        BinaryOp::Mul => "*",
        _ => unreachable!(),
    };
    // Format exact clean decimal result using f64-safe string from RBig!
    let dec_disp = match &val {
        ExactValue::Rational(r) => crate::units::rbig_to_clean_string_pub(r),
        _ => val.to_string(),
    };
    Ok(MethodStepsOutput::StepsList {
        method_title: "Operasi Desimal Bersusun".into(),
        summary_latex: summary_latex.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Sejajarkan koma desimal (tambah/kurang) atau hitung jumlah desimal (kali)".into(),
                left_latex: format!("dec|{op_sym}|{a_s}|{b_s}|{dec_disp}"),
                right_latex: dec_disp.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir operasi desimal".into(),
                left_latex: dec_disp.clone(),
                right_latex: dec_disp,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_dist_factor_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((k, x, op, y)) = extract_common_factor_dist(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Faktor persekutuan memerlukan bentuk seperti 7 * 18 + 7 * 12".into(),
        ));
    };
    let op_sym = if matches!(op, BinaryOp::Add) { "+" } else { "-" };
    let inner = if matches!(op, BinaryOp::Add) {
        x.saturating_add(y)
    } else {
        x.saturating_sub(y)
    };
    let total = (IBig::from(k) * IBig::from(inner)).to_string();
    Ok(MethodStepsOutput::StepsList {
        method_title: "Faktor Persekutuan (Distributif Balik)".into(),
        summary_latex: total.clone(),
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Keluarkan faktor yang sama ke depan kurung".into(),
                left_latex: format!("dist|{op_sym}|{k}|{x}|{y}|{total}"),
                right_latex: total.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir distributif balik".into(),
                left_latex: total.clone(),
                right_latex: total,
                sub_steps: Vec::new(),
            },
        ],
    })
}

pub(super) fn generate_pct_visual_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some(pat) = extract_percent_op(&cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Visual persen memerlukan bentuk seperti 25% * 800 atau 200 * (1 - 15%)".into(),
        ));
    };
    let pct_ratio = &pat.pct / RBig::from(100);
    let delta = &pat.base * &pct_ratio;
    let final_r = match pat.kind {
        PercentOpKind::Of => delta.clone(),
        PercentOpKind::Discount => &pat.base - &delta,
        PercentOpKind::Markup => &pat.base + &delta,
    };
    let mode = match pat.kind {
        PercentOpKind::Of => "of",
        PercentOpKind::Discount => "discount",
        PercentOpKind::Markup => "markup",
    };
    let pct_s = crate::units::rbig_to_clean_string_pub(&pat.pct);
    let base_s = crate::units::rbig_to_clean_string_pub(&pat.base);
    let delta_s = crate::units::rbig_to_clean_string_pub(&delta);
    let final_s = crate::units::rbig_to_clean_string_pub(&final_r);
    let summary_latex = ExactValue::Rational(final_r).to_latex();
    Ok(MethodStepsOutput::StepsList {
        method_title: "Persentase & Diskon Visual".into(),
        summary_latex,
        steps: vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Bandingkan porsi persen terhadap nilai dasar 100%".into(),
                left_latex: format!("pct|{mode}|{pct_s}|{base_s}|{delta_s}|{final_s}"),
                right_latex: final_s.clone(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Hasil akhir persentase".into(),
                left_latex: final_s.clone(),
                right_latex: final_s,
                sub_steps: Vec::new(),
            },
        ],
    })
}
