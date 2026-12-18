//! Cluster A shortcuts: exponent grouping and numeric algebraic identities.

use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};
use crate::methods::MethodInfo;
use crate::steps::LinearStep;

use super::{
    ShortcutOutput, checked_pow_u64_small, expr_as_nonneg_u64, expr_as_pos_u64,
    expr_as_simple_i64, expr_as_simple_rational, rbig_as_ibig, rbig_paren_if_needed, rbig_to_latex,
    step, sub,
};

pub const ID_EXP_SAME_BASE: &str = "shortcut_exp_same_base";
pub const ID_DIFF_SQUARES: &str = "shortcut_diff_squares";
pub const ID_ADJ_SUBST: &str = "shortcut_adj_subst";
pub const ID_PERFECT_SQ_NUM: &str = "shortcut_perfect_square_num";
pub const ID_DIST_NICE: &str = "shortcut_dist_nice";

pub(crate) fn detect_all(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    let mut out = Vec::new();
    if let Some(s) = try_exp_same_base(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_diff_squares(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_adj_subst(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_perfect_square_num(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_dist_nice(ast, env) {
        out.push(to_info(&s));
    }
    out
}

pub(crate) fn solve_by_id(
    method_id: &str,
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ShortcutOutput> {
    match method_id {
        ID_EXP_SAME_BASE => try_exp_same_base(ast, env),
        ID_DIFF_SQUARES => try_diff_squares(ast, env),
        ID_ADJ_SUBST => try_adj_subst(ast, env),
        ID_PERFECT_SQ_NUM => try_perfect_square_num(ast, env),
        ID_DIST_NICE => try_dist_nice(ast, env),
        _ => None,
    }
}

fn to_info(s: &ShortcutOutput) -> MethodInfo {
    MethodInfo {
        id: s.id.to_string(),
        title: s.title.clone(),
        subtitle: s.subtitle.clone(),
    }
}

/// Flattens top-level `+` and `-` chains into `(sign, &Expr)` terms.
fn flatten_additive<'a>(expr: &'a Expr, sign: i8, out: &mut Vec<(i8, &'a Expr)>) {
    match expr {
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => {
            flatten_additive(left, sign, out);
            flatten_additive(right, sign, out);
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            flatten_additive(left, sign, out);
            flatten_additive(right, -sign, out);
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => flatten_additive(inner, -sign, out),
        Expr::Unary {
            op: UnaryOp::Pos,
            expr: inner,
        } => flatten_additive(inner, sign, out),
        other => out.push((sign, other)),
    }
}

/// Extracts `(base, exp)` from `a^n` where `a >= 2` and `n >= 0`.
fn extract_int_pow(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<(u64, u64)> {
    if let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = expr
    {
        let base = expr_as_pos_u64(left, env)?;
        let exp = expr_as_nonneg_u64(right, env)?;
        if base >= 2 {
            return Some((base, exp));
        }
    }
    None
}

/// Checks whether `k = base^m` for an exact integer `m >= 1`.
fn exact_log_int(k: u64, base: u64) -> Option<u64> {
    if base < 2 || k < base {
        return None;
    }
    let mut cur = k;
    let mut m = 0u64;
    while cur > 1 {
        if !cur.is_multiple_of(base) {
            return None;
        }
        cur /= base;
        m += 1;
    }
    Some(m)
}

/// 1. Same-base exponent sums & differences (`3^8 + 3^8 + 3^8`, `2^200 + 2^200`, `2^10 + 2^8`).
fn try_exp_same_base(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    if !matches!(
        ast,
        Expr::Binary {
            op: BinaryOp::Add | BinaryOp::Sub,
            ..
        }
    ) {
        return None;
    }
    let mut terms = Vec::new();
    flatten_additive(ast, 1, &mut terms);
    if terms.len() < 2 || terms.len() > 16 {
        return None;
    }

    let mut parsed: Vec<(i8, u64, u64)> = Vec::with_capacity(terms.len());
    for (sign, term) in &terms {
        let (b, e) = extract_int_pow(term, env)?;
        parsed.push((*sign, b, e));
    }

    let base = parsed[0].1;
    if !parsed.iter().all(|(_, b, _)| *b == base) {
        return None;
    }
    // Require at least one exponent >= 2 so tiny expressions like `2^1 + 2^1` don't trigger noise.
    let max_e = parsed.iter().map(|(_, _, e)| *e).max()?;
    let min_e = parsed.iter().map(|(_, _, e)| *e).min()?;
    if max_e < 2 {
        return None;
    }

    let orig_latex = ast.to_latex();

    // Case 1A: All terms have the exact same exponent and positive sign (`3^8 + 3^8 + 3^8`, `2^200 + 2^200`).
    if max_e == min_e && parsed.iter().all(|(s, _, _)| *s == 1) {
        let count = parsed.len() as u64;
        let exp = min_e;
        let mut steps: Vec<LinearStep> = Vec::new();

        let warning_sub = vec![
            sub(
                format!(
                    "Ada {count} suku identik ${base}^{{{exp}}}$, jadi penulisannya sama dengan ${count} \\cdot {base}^{{{exp}}}$"
                ),
                orig_latex.clone(),
                format!("{count} \\cdot {base}^{{{exp}}}"),
            ),
            sub(
                format!(
                    "Hati-hati: pada penjumlahan, pangkat tidak dijumlahkan (bukan ${base}^{{{}}}$) dan basis tidak dijumlahkan (bukan ${}^{{{exp}}}$)",
                    exp.saturating_mul(count),
                    base.saturating_mul(count),
                ),
                format!("{count} \\cdot {base}^{{{exp}}}"),
                format!("{count} \\cdot {base}^{{{exp}}}"),
            ),
        ];

        steps.push(step(
            format!(
                "Trik cepat: kelompokkan {count} suku kembar ${base}^{{{exp}}}$ menjadi perkalian"
            ),
            orig_latex.clone(),
            format!("{count} \\cdot {base}^{{{exp}}}"),
            warning_sub,
        ));

        if let Some(m) = exact_log_int(count, base) {
            let new_exp = exp.checked_add(m)?;
            let factor_step_latex = if m == 1 {
                format!("{base}^1 \\cdot {base}^{{{exp}}} = {base}^{{{exp} + 1}}")
            } else {
                format!("{base}^{{{m}}} \\cdot {base}^{{{exp}}} = {base}^{{{exp} + {m}}}")
            };
            steps.push(step(
                format!(
                    "Karena ${count} = {base}^{{{m}}}$, gabungkan pangkat dengan sifat $a^m \\cdot a^n = a^{{m+n}}$"
                ),
                factor_step_latex,
                format!("{base}^{{{new_exp}}}"),
                Vec::new(),
            ));

            if let Some(exact_val) = checked_pow_u64_small(base, new_exp, 40) {
                steps.push(step(
                    format!("Hitung nilai eksak ${base}^{{{new_exp}}}$"),
                    format!("{base}^{{{new_exp}}}"),
                    exact_val.to_string(),
                    Vec::new(),
                ));
            } else {
                steps.push(step(
                    format!(
                        "Bentuk eksak paling ringkas adalah ${base}^{{{new_exp}}}$ (terlalu besar untuk dijabarkan penuh)"
                    ),
                    orig_latex,
                    format!("{base}^{{{new_exp}}}"),
                    Vec::new(),
                ));
            }
        } else {
            let coeff_pow = checked_pow_u64_small(base, exp, 40)
                .and_then(|p| p.checked_mul(u128::from(count)));
            if let Some(exact_val) = coeff_pow {
                steps.push(step(
                    format!("Hitung hasil akhir ${count} \\cdot {base}^{{{exp}}}$"),
                    format!("{count} \\cdot {base}^{{{exp}}}"),
                    exact_val.to_string(),
                    Vec::new(),
                ));
            } else {
                steps.push(step(
                    "Hasil eksak paling ringkas dalam bentuk pangkat",
                    orig_latex,
                    format!("{count} \\cdot {base}^{{{exp}}}"),
                    Vec::new(),
                ));
            }
        }

        return Some(ShortcutOutput {
            id: ID_EXP_SAME_BASE,
            title: "Trik Cepat: Eksponen Basis Sama".to_string(),
            subtitle: "Kelompokkan suku berpangkat sama tanpa mengurai satu per satu".to_string(),
            steps,
        });
    }

    // Case 1B: Mixed exponents with the same base (`2^10 + 2^8`, `3^7 - 3^5`), gap <= 12.
    let gap = max_e.saturating_sub(min_e);
    if gap == 0 || gap > 12 {
        return None;
    }

    let mut inner_parts: Vec<String> = Vec::new();
    let mut inner_vals: Vec<(i8, u128)> = Vec::new();
    let mut inner_sum: i128 = 0;
    for (idx, (sign, _, e)) in parsed.iter().enumerate() {
        let diff = e - min_e;
        let term_val = checked_pow_u64_small(base, diff, 36)?;
        let term_latex = if diff == 0 {
            "1".to_string()
        } else if diff == 1 {
            base.to_string()
        } else {
            format!("{base}^{{{diff}}}")
        };
        if idx == 0 {
            if *sign < 0 {
                inner_parts.push(format!("-{term_latex}"));
            } else {
                inner_parts.push(term_latex);
            }
        } else if *sign < 0 {
            inner_parts.push(format!(" - {term_latex}"));
        } else {
            inner_parts.push(format!(" + {term_latex}"));
        }
        inner_vals.push((*sign, term_val));
        inner_sum += if *sign < 0 {
            -(term_val as i128)
        } else {
            term_val as i128
        };
    }

    let inner_expr_latex = inner_parts.join("");
    let inner_eval_parts: Vec<String> = inner_vals
        .iter()
        .enumerate()
        .map(|(i, (s, v))| {
            if i == 0 {
                if *s < 0 { format!("-{v}") } else { v.to_string() }
            } else if *s < 0 {
                format!(" - {v}")
            } else {
                format!(" + {v}")
            }
        })
        .collect();

    let mut steps = vec![
        step(
            format!(
                "Trik cepat: tarik pangkat terkecil ${base}^{{{min_e}}}$ keluar kurung"
            ),
            orig_latex.clone(),
            format!("{base}^{{{min_e}}}\\left({inner_expr_latex}\\right)"),
            vec![sub(
                format!(
                    "Setiap suku dibagi ${base}^{{{min_e}}}$, jadi pangkatnya berkurang {min_e}"
                ),
                format!("\\frac{{{orig_latex}}}{{{base}^{{{min_e}}}}}"),
                inner_expr_latex.clone(),
            )],
        ),
        step(
            "Hitung nilai di dalam kurung terlebih dahulu",
            format!("{base}^{{{min_e}}}\\left({}\\right)", inner_eval_parts.join("")),
            if inner_sum == 0 {
                "0".to_string()
            } else {
                format!("{inner_sum} \\cdot {base}^{{{min_e}}}")
            },
            Vec::new(),
        ),
    ];

    if inner_sum == 0 {
        steps.push(step(
            "Perkalian dengan nol menghasilkan nol",
            orig_latex,
            "0",
            Vec::new(),
        ));
    } else if inner_sum > 0
        && let Ok(c_u64) = u64::try_from(inner_sum)
        && let Some(m) = exact_log_int(c_u64, base)
    {
        let new_e = min_e.checked_add(m)?;
        steps.push(step(
            format!("Karena ${c_u64} = {base}^{{{m}}}$, gabungkan pangkat menjadi ${base}^{{{new_e}}}$"),
            format!("{base}^{{{m}}} \\cdot {base}^{{{min_e}}}"),
            format!("{base}^{{{new_e}}}"),
            Vec::new(),
        ));
        if let Some(exact_val) = checked_pow_u64_small(base, new_e, 40) {
            steps.push(step(
                format!("Hitung hasil eksak ${base}^{{{new_e}}}$"),
                format!("{base}^{{{new_e}}}"),
                exact_val.to_string(),
                Vec::new(),
            ));
        }
    } else if let Some(pow_val) = checked_pow_u64_small(base, min_e, 40)
        && let Some(final_val) = inner_sum.checked_mul(pow_val as i128)
    {
        steps.push(step(
            format!("Kalikan koefisien dengan ${base}^{{{min_e}}} = {pow_val}$"),
            format!("{inner_sum} \\cdot {pow_val}"),
            final_val.to_string(),
            Vec::new(),
        ));
    } else {
        steps.push(step(
            format!(
                "Bentuk eksak paling ringkas adalah ${inner_sum} \\cdot {base}^{{{min_e}}}$ (terlalu besar untuk dijabarkan penuh)"
            ),
            orig_latex,
            format!("{inner_sum} \\cdot {base}^{{{min_e}}}"),
            Vec::new(),
        ));
    }

    Some(ShortcutOutput {
        id: ID_EXP_SAME_BASE,
        title: "Trik Cepat: Eksponen Basis Sama".to_string(),
        subtitle: "Faktorkan pangkat terkecil agar hitungan di dalam kurung kecil".to_string(),
        steps,
    })
}

/// Extracts base `a` from `a^2` where `a` is an exact rational.
fn extract_square_base(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<RBig> {
    if let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = expr
        && expr_as_simple_i64(right, env) == Some(2)
    {
        return expr_as_simple_rational(left, env);
    }
    None
}

/// 2. Difference of two squares: `a^2 - b^2 = (a + b)(a - b)`.
fn try_diff_squares(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let Expr::Binary {
        op: BinaryOp::Sub,
        left,
        right,
    } = ast
    else {
        return None;
    };

    let a = extract_square_base(left, env)?;
    let b = extract_square_base(right, env)?;
    if a <= RBig::ZERO || b <= RBig::ZERO {
        return None;
    }

    let sum = &a + &b;
    let diff = &a - &b;
    let ans = &sum * &diff;

    let a_l = rbig_to_latex(&a);
    let b_l = rbig_to_latex(&b);
    let sum_l = rbig_to_latex(&sum);
    let diff_l = rbig_to_latex(&diff);
    let ans_l = rbig_to_latex(&ans);
    let orig_l = ast.to_latex();

    let sub_calc = vec![
        sub(
            "Jumlahkan kedua bilangan",
            format!("{a_l} + {b_l}"),
            sum_l.clone(),
        ),
        sub(
            "Cari selisih kedua bilangan",
            format!("{a_l} - {b_l}"),
            diff_l.clone(),
        ),
    ];

    let steps = vec![
        step(
            "Trik cepat: pakai identitas selisih dua kuadrat $a^2 - b^2 = (a + b)(a - b)$",
            orig_l,
            format!(r"\left({a_l} + {b_l}\right)\left({a_l} - {b_l}\right)"),
            Vec::new(),
        ),
        step(
            "Hitung isi masing-masing kurung lebih dulu",
            format!(r"\left({a_l} + {b_l}\right)\left({a_l} - {b_l}\right)"),
            format!(
                "{} \\cdot {}",
                rbig_paren_if_needed(&sum),
                rbig_paren_if_needed(&diff)
            ),
            sub_calc,
        ),
        step(
            "Kalikan hasil jumlah dan selisihnya",
            format!(
                "{} \\cdot {}",
                rbig_paren_if_needed(&sum),
                rbig_paren_if_needed(&diff)
            ),
            ans_l,
            Vec::new(),
        ),
    ];

    Some(ShortcutOutput {
        id: ID_DIFF_SQUARES,
        title: "Trik Cepat: Selisih Dua Kuadrat".to_string(),
        subtitle: "Ubah a² - b² menjadi (a + b)(a - b) tanpa mengkuadratkan".to_string(),
        steps,
    })
}

/// Extracts `(a, b)` from integer product `a * b`.
fn extract_int_mul(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<(i64, i64)> {
    if let Expr::Binary {
        op: BinaryOp::Mul,
        left,
        right,
    } = expr
    {
        let a = expr_as_simple_i64(left, env)?;
        let b = expr_as_simple_i64(right, env)?;
        return Some((a, b));
    }
    None
}

/// 3. Adjacent-number substitution: `a * b - c^2` or `c^2 - a * b` where `a = c ± d`, `b = c ∓ d`.
fn try_adj_subst(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let Expr::Binary {
        op: BinaryOp::Sub,
        left,
        right,
    } = ast
    else {
        return None;
    };

    let (prod_first, a, b, c) = if let (Some((a, b)), Some(c_r)) =
        (extract_int_mul(left, env), extract_square_base(right, env))
    {
        let c = i64::try_from(rbig_as_ibig(&c_r)?).ok()?;
        (true, a, b, c)
    } else if let (Some(c_r), Some((a, b))) =
        (extract_square_base(left, env), extract_int_mul(right, env))
    {
        let c = i64::try_from(rbig_as_ibig(&c_r)?).ok()?;
        (false, a, b, c)
    } else {
        return None;
    };

    let da = a.checked_sub(c)?;
    let db = b.checked_sub(c)?;
    if da == 0 || da != -db {
        return None;
    }
    let d = da.unsigned_abs();
    if d == 0 || d > 50 {
        return None;
    }

    let d_sq = i64::try_from(d.checked_mul(d)?).ok()?;
    let ans = if prod_first { -d_sq } else { d_sq };
    let orig_l = ast.to_latex();

    let (subst_l, expand_l, cancel_sub) = if prod_first {
        (
            format!("(x + {d})(x - {d}) - x^2"),
            format!("(x^2 - {d_sq}) - x^2"),
            sub(
                format!(
                    "Suku $x^2$ dan $-x^2$ saling menghabiskan tanpa perlu menghitung ${c}^2$"
                ),
                format!("x^2 - x^2 - {d_sq}"),
                ans.to_string(),
            ),
        )
    } else {
        (
            format!("x^2 - (x + {d})(x - {d})"),
            format!("x^2 - (x^2 - {d_sq})"),
            sub(
                format!(
                    "Buka tanda kurung: $-(-{d_sq})$ menjadi $+{d_sq}$, lalu $x^2 - x^2 = 0$"
                ),
                format!("x^2 - x^2 + {d_sq}"),
                ans.to_string(),
            ),
        )
    };

    let steps = vec![
        step(
            format!(
                "Trik cepat: misalkan $x = {c}$, sehingga ${} = x + {d}$ dan ${} = x - {d}$",
                a.max(b),
                a.min(b)
            ),
            orig_l,
            subst_l.clone(),
            Vec::new(),
        ),
        step(
            format!("Jabarkan $(x + {d})(x - {d}) = x^2 - {d}^2 = x^2 - {d_sq}$"),
            subst_l,
            expand_l.clone(),
            Vec::new(),
        ),
        step(
            "Coret suku $x^2$ yang saling menghilangkan",
            expand_l,
            ans.to_string(),
            vec![cancel_sub],
        ),
    ];

    Some(ShortcutOutput {
        id: ID_ADJ_SUBST,
        title: "Trik Cepat: Pemisalan Angka Berdekatan".to_string(),
        subtitle: "Ubah angka besar di sekitar c menjadi variabel x agar x² saling coret".to_string(),
        steps,
    })
}

/// Evaluates a simple product/number node (e.g. `2 * 47 * 3` or `282`) into `RBig`.
fn eval_simple_product(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<RBig> {
    if let Some(r) = expr_as_simple_rational(expr, env) {
        return Some(r);
    }
    if let Expr::Binary {
        op: BinaryOp::Mul,
        left,
        right,
    } = expr
    {
        return Some(eval_simple_product(left, env)? * eval_simple_product(right, env)?);
    }
    None
}

/// 4. Numeric perfect square: `a^2 ± 2*a*b + b^2 = (a ± b)^2`.
fn try_perfect_square_num(
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ShortcutOutput> {
    let mut terms = Vec::new();
    flatten_additive(ast, 1, &mut terms);
    if terms.len() != 3 {
        return None;
    }

    // Find two positive square terms and one middle term.
    let mut sq_indices = Vec::new();
    for (idx, (sign, expr)) in terms.iter().enumerate() {
        if *sign == 1
            && let Some(base) = extract_square_base(expr, env)
            && base > RBig::ZERO
        {
            sq_indices.push((idx, base));
        }
    }
    if sq_indices.len() != 2 {
        return None;
    }

    let (i1, a) = sq_indices[0].clone();
    let (i2, b) = sq_indices[1].clone();
    let mid_idx = 3 - i1 - i2;
    let (mid_sign, mid_expr) = terms[mid_idx];
    let mid_val = eval_simple_product(mid_expr, env)?;
    let signed_mid = if mid_sign < 0 { -mid_val } else { mid_val };

    let two_ab = RBig::from(2u8) * &a * &b;
    let is_plus = if signed_mid == two_ab {
        true
    } else if signed_mid == -two_ab.clone() {
        false
    } else {
        return None;
    };

    let combined = if is_plus { &a + &b } else { &a - &b };
    let ans = &combined * &combined;

    let a_l = rbig_to_latex(&a);
    let b_l = rbig_to_latex(&b);
    let op_str = if is_plus { "+" } else { "-" };
    let ans_l = rbig_to_latex(&ans);
    let orig_l = ast.to_latex();

    let steps = vec![
        step(
            format!(
                "Trik cepat: kenali pola kuadrat sempurna $a^2 {op_str} 2ab + b^2 = (a {op_str} b)^2$ dengan $a = {a_l}$ dan $b = {b_l}$"
            ),
            orig_l,
            format!(r"\left({a_l} {op_str} {b_l}\right)^2"),
            vec![sub(
                "Cek suku tengah terhadap $2ab$",
                format!("2 \\cdot {a_l} \\cdot {b_l}"),
                rbig_to_latex(&two_ab),
            )],
        ),
        step(
            "Hitung penjumlahan atau pengurangan di dalam kurung",
            format!(r"\left({a_l} {op_str} {b_l}\right)^2"),
            format!("{}^2", rbig_paren_if_needed(&combined)),
            Vec::new(),
        ),
        step(
            "Kuadratkan hasil ringkasnya",
            format!("{}^2", rbig_paren_if_needed(&combined)),
            ans_l,
            Vec::new(),
        ),
    ];

    Some(ShortcutOutput {
        id: ID_PERFECT_SQ_NUM,
        title: "Trik Cepat: Kuadrat Sempurna Numerik".to_string(),
        subtitle: "Lipat pola a² ± 2ab + b² langsung menjadi (a ± b)²".to_string(),
        steps,
    })
}

/// Checks if a rational value is "nice" for mental multiplication (0, multiple of 10, or |v| <= 20).
fn is_nice_combined(r: &RBig) -> bool {
    let Some(ib) = rbig_as_ibig(r) else {
        return false;
    };
    let Ok(v) = i64::try_from(&ib) else {
        return false;
    };
    v == 0 || v.abs() <= 20 || v % 10 == 0
}

/// 5. Nice distributive factoring: `k*a ± k*b = k(a ± b)` when `a ± b` is round or small.
fn try_dist_nice(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let (is_add, left, right) = match ast {
        Expr::Binary {
            op: BinaryOp::Add,
            left,
            right,
        } => (true, left, right),
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => (false, left, right),
        _ => return None,
    };

    let (l1, l2) = match left.as_ref() {
        Expr::Binary {
            op: BinaryOp::Mul,
            left: a,
            right: b,
        } => (expr_as_simple_rational(a, env)?, expr_as_simple_rational(b, env)?),
        _ => return None,
    };
    let (r1, r2) = match right.as_ref() {
        Expr::Binary {
            op: BinaryOp::Mul,
            left: a,
            right: b,
        } => (expr_as_simple_rational(a, env)?, expr_as_simple_rational(b, env)?),
        _ => return None,
    };

    // Match common factor `k` in any operand order.
    let (k, a, b) = if l1 == r1 {
        (l1, l2, r2)
    } else if l1 == r2 {
        (l1, l2, r1)
    } else if l2 == r1 {
        (l2, l1, r2)
    } else if l2 == r2 {
        (l2, l1, r1)
    } else {
        return None;
    };

    if k.is_zero() {
        return None;
    }

    let combined = if is_add { &a + &b } else { &a - &b };
    if !is_nice_combined(&combined) {
        return None;
    }

    let ans = &k * &combined;
    let op_str = if is_add { "+" } else { "-" };
    let k_l = rbig_to_latex(&k);
    let a_l = rbig_to_latex(&a);
    let b_l = rbig_to_latex(&b);
    let comb_l = rbig_to_latex(&combined);
    let ans_l = rbig_to_latex(&ans);
    let orig_l = ast.to_latex();

    let steps = vec![
        step(
            format!("Trik cepat: tarik faktor sama ${k_l}$ keluar kurung"),
            orig_l,
            format!(r"{}\left({a_l} {op_str} {b_l}\right)", rbig_paren_if_needed(&k)),
            Vec::new(),
        ),
        step(
            "Jumlahkan atau kurangkan angka di dalam kurung jadi bilangan bulat cantik",
            format!(r"{}\left({a_l} {op_str} {b_l}\right)", rbig_paren_if_needed(&k)),
            format!("{} \\cdot {}", rbig_paren_if_needed(&k), rbig_paren_if_needed(&combined)),
            vec![sub(
                "Hitung isi kurung",
                format!("{a_l} {op_str} {b_l}"),
                comb_l,
            )],
        ),
        step(
            "Kalikan faktor dengan hasil kurung",
            format!("{} \\cdot {}", rbig_paren_if_needed(&k), rbig_paren_if_needed(&combined)),
            ans_l,
            Vec::new(),
        ),
    ];

    Some(ShortcutOutput {
        id: ID_DIST_NICE,
        title: "Trik Cepat: Faktor Distributif Cantik".to_string(),
        subtitle: "Keluarkan faktor yang sama supaya pasangan di dalam kurung bulat".to_string(),
        steps,
    })
}
