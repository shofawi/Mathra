//! Cluster C shortcuts: nested double radicals and digit-block exact square/cube roots.

use std::collections::BTreeMap;

use dashu::base::SquareRoot;
use dashu::integer::UBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr};
use crate::methods::MethodInfo;
use crate::steps::LinearStep;

use super::{ShortcutOutput, expr_as_pos_u64, expr_as_simple_i64, step, sub};

pub const ID_NESTED_RADICAL: &str = "shortcut_nested_radical";
pub const ID_ROOT_DIGIT_BLOCK: &str = "shortcut_root_digit_block";

pub(crate) fn detect_all(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    let mut out = Vec::new();
    if let Some(s) = try_nested_radical(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_root_digit_block(ast, env) {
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
        ID_NESTED_RADICAL => try_nested_radical(ast, env),
        ID_ROOT_DIGIT_BLOCK => try_root_digit_block(ast, env),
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

/// Exact integer square root via `dashu::integer::UBig` (zero `f64`).
fn exact_isqrt_ubig(n: &UBig) -> Option<UBig> {
    let root = n.sqrt();
    if &root * &root == *n {
        Some(root)
    } else {
        None
    }
}

/// Exact integer cube root via pure `u128` binary search (zero `f64`).
fn exact_icbrt(n: u64) -> Option<u64> {
    if n == 0 {
        return Some(0);
    }
    let target = u128::from(n);
    let mut lo: u128 = 1;
    let mut hi: u128 = 2_642_245; // floor(u64::MAX^(1/3))
    while lo <= hi {
        let mid = lo + (hi - lo) / 2;
        let cube = mid * mid * mid;
        match cube.cmp(&target) {
            std::cmp::Ordering::Equal => return Some(mid as u64),
            std::cmp::Ordering::Less => lo = mid + 1,
            std::cmp::Ordering::Greater => hi = mid - 1,
        }
    }
    None
}

/// Extracts `(outer_coeff, radicand)` from `sqrt(c)` -> `(1, c)` or `k * sqrt(d)` -> `(k, d)`.
fn extract_scaled_sqrt(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<(u64, u64)> {
    match expr {
        Expr::Call { name, args } if name == "sqrt" && args.len() == 1 => {
            let rad = expr_as_pos_u64(&args[0], env)?;
            Some((1, rad))
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let (Some(k), Some((1, d))) = (
                expr_as_pos_u64(left, env),
                extract_scaled_sqrt(right, env),
            ) {
                return Some((k, d));
            }
            if let (Some((1, d)), Some(k)) = (
                extract_scaled_sqrt(left, env),
                expr_as_pos_u64(right, env),
            ) {
                return Some((k, d));
            }
            None
        }
        _ => None,
    }
}

/// Splits `n` into `(outside, square_free)` such that `sqrt(n) = outside * sqrt(square_free)`.
fn simplify_int_sqrt(n: u64) -> (u64, u64) {
    let mut out = 1u64;
    let mut rem = n;
    let mut f = 2u64;
    while f.saturating_mul(f) <= rem {
        while rem.is_multiple_of(f * f) {
            rem /= f * f;
            out *= f;
        }
        f += if f == 2 { 1 } else { 2 };
    }
    (out, rem)
}

fn format_simplified_sqrt(n: u64) -> String {
    let (out, rem) = simplify_int_sqrt(n);
    if rem == 1 {
        out.to_string()
    } else if out == 1 {
        format!(r"\sqrt{{{rem}}}")
    } else {
        format!(r"{out}\sqrt{{{rem}}}")
    }
}

/// Formats `sqrt(p) ± sqrt(q)` cleanly, simplifying perfect squares and like radicals.
fn format_surd_sum_diff(p: u64, q: u64, is_plus: bool) -> String {
    let (op, rp) = simplify_int_sqrt(p);
    let (oq, rq) = simplify_int_sqrt(q);

    if rp == rq {
        let coeff = if is_plus {
            op as i64 + oq as i64
        } else {
            op as i64 - oq as i64
        };
        if coeff == 0 {
            return "0".to_string();
        }
        if rp == 1 {
            return coeff.to_string();
        }
        return if coeff == 1 {
            format!(r"\sqrt{{{rp}}}")
        } else {
            format!(r"{coeff}\sqrt{{{rp}}}")
        };
    }

    let left = format_simplified_sqrt(p);
    let right = format_simplified_sqrt(q);
    if is_plus {
        format!("{left} + {right}")
    } else {
        format!("{left} - {right}")
    }
}

/// 1. Nested double radical: `sqrt(a ± 2*sqrt(b))`, `sqrt(a ± sqrt(c))`, `sqrt(a ± k*sqrt(d))`.
fn try_nested_radical(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let Expr::Call { name, args } = ast else {
        return None;
    };
    if name != "sqrt" || args.len() != 1 {
        return None;
    }

    let (is_plus, left, right) = match &args[0] {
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

    let a = expr_as_pos_u64(left, env)?;
    let (k, d) = extract_scaled_sqrt(right, env)?;

    // Normalize `k * sqrt(d)` into `2 * sqrt(b)`.
    let (b, normalize_step): (u64, Option<LinearStep>) = if k == 2 {
        (d, None)
    } else if k == 1 {
        if !d.is_multiple_of(4) {
            return None;
        }
        let b_val = d / 4;
        let op_s = if is_plus { "+" } else { "-" };
        (
            b_val,
            Some(step(
                format!("Munculkan angka $2$ di depan akar dalam dengan memecah $\\sqrt{{{d}}} = \\sqrt{{4 \\cdot {b_val}}} = 2\\sqrt{{{b_val}}}$"),
                format!(r"\sqrt{{{a} {op_s} \sqrt{{{d}}}}}"),
                format!(r"\sqrt{{{a} {op_s} 2\sqrt{{{b_val}}}}}"),
                vec![sub(
                    "Keluarkan $\\sqrt{4} = 2$ dari dalam akar",
                    format!(r"\sqrt{{{d}}} = \sqrt{{4 \cdot {b_val}}}"),
                    format!(r"2\sqrt{{{b_val}}}"),
                )],
            )),
        )
    } else if k.is_multiple_of(2) {
        let m = k / 2;
        let b_val = m.checked_mul(m)?.checked_mul(d)?;
        let op_s = if is_plus { "+" } else { "-" };
        (
            b_val,
            Some(step(
                format!("Masukkan faktor ${m}$ kembali ke dalam akar agar menyisakan angka $2$ di depan"),
                format!(r"\sqrt{{{a} {op_s} {k}\sqrt{{{d}}}}}"),
                format!(r"\sqrt{{{a} {op_s} 2\sqrt{{{b_val}}}}}"),
                vec![sub(
                    format!("Karena ${k} = 2 \\cdot {m}$, masukkan ${m}^2 = {}$ ke dalam akar", m * m),
                    format!(r"2 \cdot {m}\sqrt{{{d}}}"),
                    format!(r"2\sqrt{{{b_val}}}"),
                )],
            )),
        )
    } else {
        return None;
    };

    if b == 0 {
        return None;
    }

    // Solve p + q = a and p * q = b with exact `UBig` discriminant a^2 - 4b (zero `f64`).
    let a_ub = UBig::from(a);
    let a_sq = &a_ub * &a_ub;
    let four_b = UBig::from(4u8) * UBig::from(b);
    if a_sq < four_b {
        return None;
    }
    let disc = a_sq - four_b;
    let s_ub = exact_isqrt_ubig(&disc)?;
    let s = u64::try_from(&s_ub).ok()?;
    let a_plus_s = a.checked_add(s)?;
    if !a_plus_s.is_multiple_of(2) || a < s {
        return None;
    }
    let p = a_plus_s / 2;
    let q = (a - s) / 2;
    if q == 0 || p < q {
        return None;
    }

    let op_s = if is_plus { "+" } else { "-" };
    let mut steps = Vec::new();
    if let Some(norm) = normalize_step {
        steps.push(norm);
    }

    let raw_surd = format!(r"\sqrt{{{p}}} {op_s} \sqrt{{{q}}}");
    let final_surd = format_surd_sum_diff(p, q, is_plus);

    let find_sub = vec![
        sub(
            "Syarat penjumlahan dua bilangan",
            format!("{p} + {q}"),
            a.to_string(),
        ),
        sub(
            "Syarat perkalian dua bilangan",
            format!("{p} \\cdot {q}"),
            b.to_string(),
        ),
    ];

    let order_note = if is_plus {
        format!(
            "Trik cepat akar ganda: cari $p$ dan $q$ dengan $p + q = {a}$ dan $p \\cdot q = {b}$, diperoleh $p = {p}$ dan $q = {q}$"
        )
    } else {
        format!(
            "Trik cepat akar ganda: cari $p \\ge q$ dengan $p + q = {a}$ dan $p \\cdot q = {b}$, diperoleh $p = {p}$ dan $q = {q}$ (taruh yang besar di depan agar hasil tak negatif)"
        )
    };

    steps.push(step(
        order_note,
        format!(r"\sqrt{{{a} {op_s} 2\sqrt{{{b}}}}}"),
        raw_surd.clone(),
        find_sub,
    ));

    if final_surd != raw_surd {
        steps.push(step(
            "Sederhanakan bentuk akar yang punya kuadrat sempurna",
            raw_surd,
            final_surd,
            Vec::new(),
        ));
    }

    Some(ShortcutOutput {
        id: ID_NESTED_RADICAL,
        title: "Trik Cepat: Akar Bersarang Ganda".to_string(),
        subtitle: "Pakai pola √((p + q) ± 2√(pq)) = √p ± √q dengan p >= q".to_string(),
        steps,
    })
}

/// Extracts signed cube-root radicand from `cbrt(n)`, `root(3, n)`, or `n^(1/3)` (from `\sqrt[3]{n}`).
fn extract_cube_root_arg(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<i64> {
    match ast {
        Expr::Call { name, args } if name == "cbrt" && args.len() == 1 => {
            expr_as_simple_i64(&args[0], env)
        }
        Expr::Call { name, args }
            if name == "root" && args.len() == 2 && expr_as_simple_i64(&args[0], env) == Some(3) =>
        {
            expr_as_simple_i64(&args[1], env)
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            let is_one_third = matches!(
                right.as_ref(),
                Expr::Binary {
                    op: BinaryOp::Div,
                    left: num,
                    right: den,
                } if expr_as_simple_i64(num, env) == Some(1)
                    && expr_as_simple_i64(den, env) == Some(3)
            );
            if is_one_third {
                expr_as_simple_i64(left, env)
            } else {
                None
            }
        }
        _ => None,
    }
}

/// 2. Digit-block shortcut for exact 3–6 digit square roots (`sqrt(2916) = 54`)
///    and exact 4–6 digit cube roots (`cbrt(17576) = 26`, `cbrt(-17576) = -26`).
fn try_root_digit_block(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    // 2A: Exact square root of 3–6 digit perfect square.
    if let Expr::Call { name, args } = ast
        && name == "sqrt"
        && args.len() == 1
        && let Some(n) = expr_as_pos_u64(&args[0], env)
        && (100..=999_999).contains(&n)
        && let Some(root_ub) = exact_isqrt_ubig(&UBig::from(n))
        && let Ok(root) = u64::try_from(&root_ub)
    {
        let front = n / 100;
        let back = n % 100;
        let d = root / 10;
        let u = root % 10;
        let last_digit = n % 10;

        let candidates: Vec<u64> = match last_digit {
            0 => vec![0],
            5 => vec![5],
            1 => vec![1, 9],
            4 => vec![2, 8],
            6 => vec![4, 6],
            9 => vec![3, 7],
            _ => return None,
        };

        let mut steps = vec![
            step(
                format!("Trik blok digit: pisahkan 2 angka paling kanan pada ${n}$ menjadi blok depan ${front}$ dan belakang ${back:02}$"),
                format!(r"\sqrt{{{n}}}"),
                format!(r"\sqrt{{{front}\mid {back:02}}}"),
                Vec::new(),
            ),
            step(
                format!("Cari kuadrat terbesar yang tidak melebihi ${front}$: ${d}^2 = {} \\le {front} < {}^2$", d * d, d + 1),
                format!(r"{front} \to \text{{depan }} {d}"),
                format!(r"{d}\_"),
                Vec::new(),
            ),
        ];

        if candidates.len() == 1 {
            steps.push(step(
                format!("Karena angka terakhirnya ${last_digit}$, digit satuannya pasti ${u}$"),
                format!(r"{d}\mid {u}"),
                root.to_string(),
                Vec::new(),
            ));
        } else {
            let (small_c, big_c) = (candidates[0], candidates[1]);
            let pivot = d * (d + 1);
            let cmp_desc = if front < pivot {
                format!("Karena ${front} < {pivot}$, pilih kandidat satuan yang kecil (${small_c}$)")
            } else {
                format!("Karena ${front} \\ge {pivot}$, pilih kandidat satuan yang besar (${big_c}$)")
            };
            let cmp_sym = if front < pivot { "<" } else { r"\ge" };

            steps.push(step(
                format!(
                    "Akhiran ${last_digit}$ punya kandidat satuan ${small_c}$ atau ${big_c}$; bandingkan blok depan ${front}$ dengan ${d} \\cdot {} = {pivot}$",
                    d + 1
                ),
                format!("{front} {cmp_sym} {pivot}"),
                root.to_string(),
                vec![
                    sub(
                        format!("Uji pembanding ${d}({d} + 1)$"),
                        format!("{d} \\cdot {}", d + 1),
                        pivot.to_string(),
                    ),
                    sub(cmp_desc, format!("{d}\\mid {u}"), root.to_string()),
                ],
            ));
        }

        return Some(ShortcutOutput {
            id: ID_ROOT_DIGIT_BLOCK,
            title: "Trik Cepat: Blok Digit Akar Kuadrat".to_string(),
            subtitle: "Pisahkan 2 digit kanan lalu pilih satuan lewat uji d(d + 1)".to_string(),
            steps,
        });
    }

    // 2B: Exact cube root of 4–6 digit perfect cube (`1000..=999_999`, positive or negative).
    if let Some(signed_n) = extract_cube_root_arg(ast, env)
        && (1_000..=999_999).contains(&signed_n.unsigned_abs())
        && let Some(root) = exact_icbrt(signed_n.unsigned_abs())
    {
        let is_neg = signed_n < 0;
        let n = signed_n.unsigned_abs();
        let front = n / 1000;
        let back = n % 1000;
        let d = root / 10;
        let u = root % 10;
        let last_digit = n % 10;
        let sign_str = if is_neg { "-" } else { "" };

        let pair_note = match last_digit {
            2 | 8 | 3 | 7 => format!(
                "Pada akar kubik, akhiran $2 \\leftrightarrow 8$ dan $3 \\leftrightarrow 7$ saling tukar, jadi akhiran ${last_digit}$ langsung memberi satuan ${u}$"
            ),
            _ => format!(
                "Pada akar kubik, selain pasangan $2 \\leftrightarrow 8$ dan $3 \\leftrightarrow 7$, digit akhir tetap sama: akhiran ${last_digit}$ langsung memberi satuan ${u}$"
            ),
        };

        let mut steps = Vec::new();
        if is_neg {
            steps.push(step(
                "Karena pangkat tiga bernilai ganjil, tanda minus bisa ditarik ke luar akar: $\\sqrt[3]{-n} = -\\sqrt[3]{n}$",
                format!(r"\sqrt[3]{{-{n}}}"),
                format!(r"-\sqrt[3]{{{n}}}"),
                Vec::new(),
            ));
        }
        steps.push(step(
            format!("Trik blok digit akar kubik: pisahkan 3 angka paling kanan pada ${n}$ menjadi blok depan ${front}$ dan belakang ${back:03}$"),
            format!(r"{sign_str}\sqrt[3]{{{n}}}"),
            format!(r"{sign_str}\sqrt[3]{{{front}\mid {back:03}}}"),
            Vec::new(),
        ));
        steps.push(step(
            format!(
                "Cari pangkat tiga terbesar yang tidak melebihi ${front}$: ${d}^3 = {} \\le {front} < {}^3$",
                d.pow(3),
                d + 1
            ),
            format!(r"{front} \to \text{{puluhan }} {d}"),
            format!(r"{sign_str}{d}\_"),
            Vec::new(),
        ));
        steps.push(step(
            "Tentukan satuan langsung dari angka paling kanan (unik untuk setiap digit 0–9)",
            format!(r"{sign_str}{d}\mid {u}"),
            format!("{sign_str}{root}"),
            vec![sub(
                pair_note,
                format!("{u}^3 = {}", u.pow(3)),
                format!(r"\text{{akhiran }} {last_digit} \to {u}"),
            )],
        ));

        return Some(ShortcutOutput {
            id: ID_ROOT_DIGIT_BLOCK,
            title: "Trik Cepat: Blok Digit Akar Kubik".to_string(),
            subtitle: "Pisahkan 3 digit kanan lalu baca pasangan digit akhir kubik".to_string(),
            steps,
        });
    }

    None
}
