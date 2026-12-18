//! Cluster B shortcuts: mental arithmetic and TIU special/commutative percentages.

use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, PercentOpKind, extract_percent_op};
use crate::methods::MethodInfo;

use super::{
    ShortcutOutput, expr_as_pos_u64, expr_as_simple_i64, rbig_as_ibig, rbig_to_latex, step, sub,
};

pub const ID_MUL_11: &str = "shortcut_mul_11";
pub const ID_SAME_TENS_SUM10: &str = "shortcut_same_tens_sum10";
pub const ID_MIDPOINT_DIFF_SQ: &str = "shortcut_midpoint_diff_sq";
pub const ID_NIKHILAM: &str = "shortcut_nikhilam";
pub const ID_COMP_9_BASE10: &str = "shortcut_comp_9_base10";
pub const ID_COMP_POW2: &str = "shortcut_comp_pow2";
pub const ID_PERCENT_TIU: &str = "shortcut_percent_tiu";

pub(crate) fn detect_all(
    cleaned: &str,
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<MethodInfo> {
    let mut out = Vec::new();
    if let Some(s) = try_percent_tiu(cleaned) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_same_tens_sum10(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_mul_11(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_comp_9_base10(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_comp_pow2(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_midpoint_diff_sq(ast, env) {
        out.push(to_info(&s));
    }
    if let Some(s) = try_nikhilam(ast, env) {
        out.push(to_info(&s));
    }
    out
}

pub(crate) fn solve_by_id(
    method_id: &str,
    cleaned: &str,
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ShortcutOutput> {
    match method_id {
        ID_MUL_11 => try_mul_11(ast, env),
        ID_SAME_TENS_SUM10 => try_same_tens_sum10(ast, env),
        ID_MIDPOINT_DIFF_SQ => try_midpoint_diff_sq(ast, env),
        ID_NIKHILAM => try_nikhilam(ast, env),
        ID_COMP_9_BASE10 => try_comp_9_base10(ast, env),
        ID_COMP_POW2 => try_comp_pow2(ast, env),
        ID_PERCENT_TIU => try_percent_tiu(cleaned),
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

fn extract_pos_mul(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<(u64, u64)> {
    if let Expr::Binary {
        op: BinaryOp::Mul,
        left,
        right,
    } = ast
    {
        return Some((expr_as_pos_u64(left, env)?, expr_as_pos_u64(right, env)?));
    }
    None
}

/// 1. Multiply by 11 (digit insertion + carry): `68 * 11 = 748`.
fn try_mul_11(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let (a, b) = extract_pos_mul(ast, env)?;
    let n = if b == 11 && (10..=999_999).contains(&a) {
        a
    } else if a == 11 && (10..=999_999).contains(&b) {
        b
    } else {
        return None;
    };

    let ans = u128::from(n) * 11;
    let orig_l = ast.to_latex();
    let digits: Vec<u64> = n
        .to_string()
        .bytes()
        .map(|ch| u64::from(ch - b'0'))
        .collect();

    if digits.len() == 2 {
        let d1 = digits[0];
        let d2 = digits[1];
        let mid = d1 + d2;
        let mut sub_steps = vec![
            sub(
                format!("Pisahkan digit depan (${d1}$) dan digit belakang (${d2}$)"),
                format!("{d1}\\,\\text{{[tengah]}}\\,{d2}"),
                format!("{d1} + {d2} = {mid}"),
            ),
        ];
        let steps = if mid >= 10 {
            let keep = mid % 10;
            let front = d1 + 1;
            sub_steps.push(sub(
                format!(
                    "Karena ${mid} \\ge 10$, tulis satuan ${keep}$ di tengah dan tambahkan simpanan $1$ ke depan (${d1} + 1 = {front}$)"
                ),
                format!("({d1} + 1)\\mid {keep}\\mid {d2}"),
                ans.to_string(),
            ));
            vec![
                step(
                    format!(
                        "Trik cepat kali 11: sisipkan jumlah digit ${d1} + {d2} = {mid}$ di antara ${d1}$ dan ${d2}$"
                    ),
                    orig_l,
                    format!("{d1}\\mid {mid}\\mid {d2}"),
                    sub_steps,
                ),
                step(
                    format!("Tambahkan simpanan $1$ ke digit depan sehingga menjadi ${ans}$"),
                    format!("{front}\\mid {keep}\\mid {d2}"),
                    ans.to_string(),
                    Vec::new(),
                ),
            ]
        } else {
            vec![
                step(
                    format!(
                        "Trik cepat kali 11: sisipkan jumlah digit ${d1} + {d2} = {mid}$ di antara ${d1}$ dan ${d2}$"
                    ),
                    orig_l,
                    format!("{d1}\\mid {mid}\\mid {d2}"),
                    sub_steps,
                ),
                step(
                    "Gabungkan ketiga digit langsung tanpa simpanan",
                    format!("{d1}\\mid {mid}\\mid {d2}"),
                    ans.to_string(),
                    Vec::new(),
                ),
            ]
        };

        return Some(ShortcutOutput {
            id: ID_MUL_11,
            title: "Trik Cepat: Kali 11 (Sisip Digit)".to_string(),
            subtitle: "Jumlahkan digit yang bersebelahan dan simpan jika >= 10".to_string(),
            steps,
        });
    }

    // 3 to 6 digits: pair-sum from right to left with carry.
    let mut rev_digits = Vec::new();
    let mut sub_steps = Vec::new();
    let last = *digits.last()?;
    rev_digits.push(last);
    sub_steps.push(sub(
        "Digit paling kanan langsung turun",
        last.to_string(),
        last.to_string(),
    ));

    let mut carry = 0u64;
    for i in (1..digits.len()).rev() {
        let left_d = digits[i - 1];
        let right_d = digits[i];
        let s = left_d + right_d + carry;
        let out_d = s % 10;
        let next_carry = s / 10;
        let desc = if carry > 0 {
            format!(
                "Jumlahkan pasangan digit ${left_d} + {right_d}$ ditambah simpanan $1$, tulis ${out_d}$"
            )
        } else {
            format!("Jumlahkan pasangan digit ${left_d} + {right_d}$, tulis ${out_d}$")
        };
        let lhs = if carry > 0 {
            format!("{left_d} + {right_d} + {carry}")
        } else {
            format!("{left_d} + {right_d}")
        };
        sub_steps.push(sub(desc, lhs, s.to_string()));
        rev_digits.push(out_d);
        carry = next_carry;
    }

    let first_out = digits[0] + carry;
    sub_steps.push(sub(
        if carry > 0 {
            format!("Digit paling kiri ditambah simpanan $1$: ${} + 1 = {first_out}$", digits[0])
        } else {
            "Digit paling kiri turun langsung".to_string()
        },
        if carry > 0 {
            format!("{} + 1", digits[0])
        } else {
            digits[0].to_string()
        },
        first_out.to_string(),
    ));

    let steps = vec![
        step(
            format!("Trik cepat kali 11: jumlahkan tiap pasangan digit bersebelahan pada ${n}$ dari kanan ke kiri"),
            orig_l,
            ans.to_string(),
            sub_steps,
        ),
    ];

    Some(ShortcutOutput {
        id: ID_MUL_11,
        title: "Trik Cepat: Kali 11 (Sisip Digit)".to_string(),
        subtitle: "Jumlahkan pasangan digit bersebelahan dari kanan ke kiri".to_string(),
        steps,
    })
}

/// 2. Same tens & units sum to 10 (includes squares ending in 5): `35^2 = 1225`, `43 * 47 = 2021`.
fn try_same_tens_sum10(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let (a, b, is_sq5) = match ast {
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } if expr_as_simple_i64(right, env) == Some(2) => {
            let n = expr_as_pos_u64(left, env)?;
            if (15..=995).contains(&n) && n % 10 == 5 {
                (n, n, true)
            } else {
                return None;
            }
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let x = expr_as_pos_u64(left, env)?;
            let y = expr_as_pos_u64(right, env)?;
            if !(11..=999).contains(&x) || !(11..=999).contains(&y) {
                return None;
            }
            let tx = x / 10;
            let ty = y / 10;
            let ux = x % 10;
            let uy = y % 10;
            if tx >= 1 && tx == ty && ux > 0 && uy > 0 && ux + uy == 10 {
                (x, y, x == y && ux == 5)
            } else {
                return None;
            }
        }
        _ => return None,
    };

    let d = a / 10;
    let u1 = a % 10;
    let u2 = b % 10;
    let front = d * (d + 1);
    let back = u1 * u2;
    let back_str = format!("{back:02}");
    let ans = front * 100 + back;
    let orig_l = ast.to_latex();

    let mut sub_steps = vec![
        sub(
            format!("Kalikan angka depan ${d}$ dengan kakaknya (${d} + 1 = {}$)", d + 1),
            format!("{d} \\cdot {}", d + 1),
            front.to_string(),
        ),
        sub(
            if back < 10 {
                format!(
                    "Kalikan satuannya: ${u1} \\cdot {u2} = {back}$, lalu tulis sebagai dua digit ${back_str}$"
                )
            } else {
                format!("Kalikan satuannya: ${u1} \\cdot {u2} = {back}$")
            },
            format!("{u1} \\cdot {u2}"),
            back_str.clone(),
        ),
    ];

    if is_sq5 {
        sub_steps[1] = sub(
            "Akhiran 5 selalu menghasilkan $5 \\cdot 5 = 25$ di dua digit belakang",
            "5 \\cdot 5",
            "25",
        );
    }

    let steps = vec![
        step(
            if is_sq5 {
                format!("Trik cepat kuadrat akhiran 5: kalikan ${d}$ dengan ${}$, lalu tempelkan $25$", d + 1)
            } else {
                format!(
                    "Trik cepat puluhan sama (${d}$) dan satuan berjumlah $10$ (${u1} + {u2} = 10$)"
                )
            },
            orig_l,
            format!("{front}\\mid {back_str}"),
            sub_steps,
        ),
        step(
            "Gabungkan bagian depan dan dua digit belakang",
            format!("{front}\\mid {back_str}"),
            ans.to_string(),
            Vec::new(),
        ),
    ];

    let title = if is_sq5 {
        "Trik Cepat: Kuadrat Akhiran 5"
    } else {
        "Trik Cepat: Puluhan Sama, Satuan Jumlah 10"
    };

    Some(ShortcutOutput {
        id: ID_SAME_TENS_SUM10,
        title: title.to_string(),
        subtitle: "Hitung d(d + 1) di depan lalu tempelkan hasil kali satuannya".to_string(),
        steps,
    })
}

/// 3. Hidden difference of squares via midpoint: `48 * 52 = (50 - 2)(50 + 2) = 2496`.
fn try_midpoint_diff_sq(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let (a, b) = extract_pos_mul(ast, env)?;
    if a == b || a < 12 || b < 12 || a > 10_000 || b > 10_000 {
        return None;
    }
    if (a + b) % 2 != 0 {
        return None;
    }
    let m = (a + b) / 2;
    let d = a.abs_diff(b) / 2;
    if d == 0 || d > 15 || !m.is_multiple_of(10) {
        return None;
    }

    let m_sq = u128::from(m) * u128::from(m);
    let d_sq = u128::from(d) * u128::from(d);
    let ans = m_sq - d_sq;
    let orig_l = ast.to_latex();

    let steps = vec![
        step(
            format!("Trik cepat nilai tengah: titik tengah ${a}$ dan ${b}$ adalah $m = {m}$ dengan jarak $d = {d}$"),
            orig_l,
            format!("({m} - {d})({m} + {d})"),
            vec![
                sub(
                    "Cari nilai tengah $m$ dan setengah jarak $d$",
                    format!(r"m = \frac{{{a} + {b}}}{{2}} = {m},\; d = {m} - {} = {d}", a.min(b)),
                    format!("({m} - {d})({m} + {d})"),
                ),
            ],
        ),
        step(
            "Pakai selisih dua kuadrat $(m - d)(m + d) = m^2 - d^2$",
            format!("{m}^2 - {d}^2"),
            format!("{m_sq} - {d_sq}"),
            Vec::new(),
        ),
        step(
            "Kurangkan hasilnya",
            format!("{m_sq} - {d_sq}"),
            ans.to_string(),
            Vec::new(),
        ),
    ];

    Some(ShortcutOutput {
        id: ID_MIDPOINT_DIFF_SQ,
        title: "Trik Cepat: Nilai Tengah (Selisih Kuadrat)".to_string(),
        subtitle: "Ubah perkalian simetris menjadi m² - d² di sekitar angka bulat".to_string(),
        steps,
    })
}

/// 4. Vedic Nikhilam near base 100 or 1000: `97 * 96 = 9312`, `104 * 106 = 11024`.
fn try_nikhilam(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    let (a_u, b_u) = extract_pos_mul(ast, env)?;
    let a = i64::try_from(a_u).ok()?;
    let b = i64::try_from(b_u).ok()?;

    let (base, pad_width): (i64, usize) =
        if (85..=115).contains(&a) && (85..=115).contains(&b) && a != 100 && b != 100 {
            (100, 2)
        } else if (985..=1015).contains(&a)
            && (985..=1015).contains(&b)
            && a != 1000
            && b != 1000
        {
            (1000, 3)
        } else {
            return None;
        };

    let d1 = a - base;
    let d2 = b - base;
    let raw_left = a + d2;
    let raw_right = d1 * d2;
    let ans = i128::from(a) * i128::from(b);
    let orig_l = ast.to_latex();

    let fmt_dev = |d: i64| -> String {
        if d >= 0 { format!("+{d}") } else { d.to_string() }
    };
    let fmt_dev_spaced = |d: i64| -> String {
        if d >= 0 {
            format!("+ {d}")
        } else {
            format!("- {}", -d)
        }
    };

    let (adj_left, adj_right, carry_note) = if raw_right < 0 {
        let borrow = (-raw_right + base - 1) / base;
        let l = raw_left - borrow;
        let r = raw_right + borrow * base;
        (
            l,
            r,
            Some(sub(
                format!(
                    "Karena bagian kanan negatif (${raw_right}$), pinjam ${borrow}$ dari kiri lalu tambahkan ${}$ ke kanan",
                    borrow * base
                ),
                format!("({raw_left} - {borrow})\\mid ({} - {})", borrow * base, -raw_right),
                format!("{l}\\mid {r:0pad_width$}"),
            )),
        )
    } else if raw_right >= base {
        let carry = raw_right / base;
        let l = raw_left + carry;
        let r = raw_right % base;
        (
            l,
            r,
            Some(sub(
                format!("Bagian kanan melebihi {pad_width} digit, bawa simpanan ${carry}$ ke kiri"),
                format!("({raw_left} + {carry})\\mid {r:0pad_width$}"),
                format!("{l}\\mid {r:0pad_width$}"),
            )),
        )
    } else {
        (raw_left, raw_right, None)
    };

    let mut sub_steps = vec![
        sub(
            format!(
                "Hitung jumlah silang: ${a} {} = {raw_left}$ (sama dengan ${b} {}$)",
                fmt_dev_spaced(d2),
                fmt_dev_spaced(d1)
            ),
            format!("{a} {}", fmt_dev_spaced(d2)),
            raw_left.to_string(),
        ),
        sub(
            format!("Kalikan kedua selisihnya (format {pad_width} digit)"),
            format!("({})({})", fmt_dev(d1), fmt_dev(d2)),
            raw_right.to_string(),
        ),
    ];
    if let Some(note) = carry_note {
        sub_steps.push(note);
    }

    let steps = vec![
        step(
            format!(
                "Trik cepat Nikhilam (basis ${base}$): selisihnya ${}$ dan ${}$",
                fmt_dev(d1),
                fmt_dev(d2)
            ),
            orig_l,
            format!("{adj_left}\\mid {adj_right:0pad_width$}"),
            sub_steps,
        ),
        step(
            "Gabungkan bagian kiri dan kanan",
            format!("{adj_left}\\mid {adj_right:0pad_width$}"),
            ans.to_string(),
            Vec::new(),
        ),
    ];

    Some(ShortcutOutput {
        id: ID_NIKHILAM,
        title: format!("Trik Cepat: Nikhilam Basis {base}"),
        subtitle: format!("Pakai selisih terhadap {base}: jumlah silang di kiri, hasil kali selisih di kanan"),
        steps,
    })
}

/// 5. Compensation `× 9/99/999/9999` and base-`10^k` subtraction (aturan 9-9-9-10).
fn try_comp_9_base10(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    match ast {
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let a = expr_as_pos_u64(left, env)?;
            let b = expr_as_pos_u64(right, env)?;
            let (n, k) = if matches!(b, 9 | 99 | 999 | 9999) && a >= 2 && a <= 100_000 {
                (a, b)
            } else if matches!(a, 9 | 99 | 999 | 9999) && b >= 2 && b <= 100_000 {
                (b, a)
            } else {
                return None;
            };

            let pow10 = k + 1;
            let big = u128::from(n) * u128::from(pow10);
            let ans = big - u128::from(n);
            let orig_l = ast.to_latex();

            let steps = vec![
                step(
                    format!("Trik cepat kompensasi: tulis ${k} = {pow10} - 1$"),
                    orig_l,
                    format!("{n}({pow10} - 1)"),
                    Vec::new(),
                ),
                step(
                    format!("Kalikan ${n}$ dengan ${pow10}$ lalu kurangkan kembali dengan ${n}$"),
                    format!("{n} \\cdot {pow10} - {n}"),
                    format!("{big} - {n}"),
                    Vec::new(),
                ),
                step(
                    "Selesaikan pengurangan",
                    format!("{big} - {n}"),
                    ans.to_string(),
                    Vec::new(),
                ),
            ];

            Some(ShortcutOutput {
                id: ID_COMP_9_BASE10,
                title: format!("Trik Cepat: Kompensasi Kali {k}"),
                subtitle: format!("Ubah × {k} menjadi × {pow10} lalu kurangi sekali"),
                steps,
            })
        }
        Expr::Binary {
            op: BinaryOp::Sub,
            left,
            right,
        } => {
            let base = expr_as_pos_u64(left, env)?;
            let n = expr_as_pos_u64(right, env)?;
            if n >= base || base < 100 || base > 1_000_000_000 {
                return None;
            }
            // Check base is exact power of 10 (`10^k`).
            let mut tmp = base;
            let mut k = 0usize;
            while tmp > 1 {
                if !tmp.is_multiple_of(10) {
                    return None;
                }
                tmp /= 10;
                k += 1;
            }
            if k < 2 {
                return None;
            }

            let ans = base - n;
            let orig_l = ast.to_latex();
            let padded = format!("{n:0k$}");
            let chars: Vec<u8> = padded.bytes().map(|c| c - b'0').collect();

            // Find the rightmost non-zero digit for the "all from 9, last from 10" rule.
            let last_nz = chars.iter().rposition(|&d| d != 0)?;
            let mut sub_steps = Vec::new();
            for (idx, &d) in chars.iter().enumerate() {
                if idx < last_nz {
                    sub_steps.push(sub(
                        format!("Digit ke-{} kurangkan dari $9$", idx + 1),
                        format!("9 - {d}"),
                        (9 - d).to_string(),
                    ));
                } else if idx == last_nz {
                    sub_steps.push(sub(
                        "Digit tak-nol paling kanan kurangkan dari $10$",
                        format!("10 - {d}"),
                        (10 - d).to_string(),
                    ));
                } else {
                    sub_steps.push(sub(
                        "Digit nol di belakang tetap $0$",
                        "0",
                        "0",
                    ));
                }
            }

            let rule_label = format!("{}10", "9-".repeat(last_nz.min(4)));
            let steps = vec![
                step(
                    format!(
                        "Trik cepat pengurangan basis ${base}$ (aturan {rule_label}): semua digit depan dari $9$, digit tak-nol terakhir dari $10$"
                    ),
                    orig_l,
                    ans.to_string(),
                    sub_steps,
                ),
            ];

            Some(ShortcutOutput {
                id: ID_COMP_9_BASE10,
                title: "Trik Cepat: Aturan 9-9-9-10".to_string(),
                subtitle: "Kurangkan dari basis 10^k langsung per digit tanpa pinjam berantai".to_string(),
                steps,
            })
        }
        _ => None,
    }
}

/// 6. Power-of-2 compensation for `× / ÷ 5, 25, 125`: `84 * 25 = 2100`, `360 / 5 = 72`.
fn try_comp_pow2(ast: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<ShortcutOutput> {
    match ast {
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let a = expr_as_pos_u64(left, env)?;
            let b = expr_as_pos_u64(right, env)?;
            let (n, k, div2, mul10) = match (a, b) {
                (n, 5) | (5, n) if n >= 4 && n.is_multiple_of(2) => (n, 5u64, 2u64, 10u64),
                (n, 25) | (25, n) if n >= 4 && n.is_multiple_of(4) => (n, 25, 4, 100),
                (n, 125) | (125, n) if n >= 8 && n.is_multiple_of(8) => (n, 125, 8, 1000),
                _ => return None,
            };

            let q = n / div2;
            let ans = u128::from(q) * u128::from(mul10);
            let orig_l = ast.to_latex();

            let steps = vec![
                step(
                    format!("Trik cepat: ganti $\\cdot {k}$ menjadi $\\frac{{{mul10}}}{{{div2}}}$"),
                    orig_l,
                    format!(r"\frac{{{n}}}{{{div2}}} \cdot {mul10}"),
                    Vec::new(),
                ),
                step(
                    format!("Bagi ${n}$ dengan ${div2}$ lebih dulu agar ringan"),
                    format!(r"\frac{{{n}}}{{{div2}}} \cdot {mul10}"),
                    format!("{q} \\cdot {mul10}"),
                    vec![sub("Hasil bagi", format!(r"\frac{{{n}}}{{{div2}}}"), q.to_string())],
                ),
                step(
                    format!("Kalikan dengan ${mul10}$"),
                    format!("{q} \\cdot {mul10}"),
                    ans.to_string(),
                    Vec::new(),
                ),
            ];

            Some(ShortcutOutput {
                id: ID_COMP_POW2,
                title: format!("Trik Cepat: Kompensasi Kali {k}"),
                subtitle: format!("Bagi {div2} terlebih dahulu lalu kali {mul10}"),
                steps,
            })
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let n = expr_as_pos_u64(left, env)?;
            let k = expr_as_pos_u64(right, env)?;
            let (mul2, div10) = match k {
                5 if n >= 5 => (2u64, 10u64),
                25 if n >= 25 => (4u64, 100u64),
                125 if n >= 125 => (8u64, 1000u64),
                _ => return None,
            };

            let doubled = u128::from(n) * u128::from(mul2);
            let exact = RBig::from(n) / RBig::from(k);
            let ans_l = rbig_to_latex(&exact);
            let orig_l = ast.to_latex();

            let steps = vec![
                step(
                    format!("Trik cepat bagi {k}: kalikan pembilang dan penyebut dengan ${mul2}$ agar penyebut jadi ${div10}$"),
                    orig_l,
                    format!(r"\frac{{{n} \cdot {mul2}}}{{{div10}}}"),
                    Vec::new(),
                ),
                step(
                    format!("Hitung pembilang ${n} \\cdot {mul2} = {doubled}$"),
                    format!(r"\frac{{{n} \cdot {mul2}}}{{{div10}}}"),
                    format!(r"\frac{{{doubled}}}{{{div10}}}"),
                    Vec::new(),
                ),
                step(
                    format!("Bagi dengan ${div10}$ (geser koma desimal)"),
                    format!(r"\frac{{{doubled}}}{{{div10}}}"),
                    ans_l,
                    Vec::new(),
                ),
            ];

            Some(ShortcutOutput {
                id: ID_COMP_POW2,
                title: format!("Trik Cepat: Kompensasi Bagi {k}"),
                subtitle: format!("Kali {mul2} lalu bagi {div10} agar cukup menggeser koma"),
                steps,
            })
        }
        _ => None,
    }
}

/// TIU special percentage lookup table: exact percentage `p` -> `(num, den)` where `p/100 = num/den`.
fn lookup_tiu_special_pct(pct: &RBig) -> Option<(u64, u64)> {
    // Compare `pct * 2` to catch `.5` percentages cleanly.
    let doubled = pct * RBig::from(2u8);
    let ib = rbig_as_ibig(&doubled)?;
    let two_p = i64::try_from(&ib).ok()?;
    match two_p {
        25 => Some((1, 8)),  // 12.5%
        40 => Some((1, 5)),  // 20%
        50 => Some((1, 4)),  // 25%
        75 => Some((3, 8)),  // 37.5%
        80 => Some((2, 5)),  // 40%
        100 => Some((1, 2)), // 50%
        120 => Some((3, 5)), // 60%
        125 => Some((5, 8)), // 62.5%
        150 => Some((3, 4)), // 75%
        160 => Some((4, 5)), // 80%
        175 => Some((7, 8)), // 87.5%
        _ => None,
    }
}

fn format_pct_label(pct: &RBig) -> String {
    if pct.denominator().is_one() {
        format!(r"{}\%", pct.numerator())
    } else if pct.denominator() == &dashu::integer::UBig::from(2u8) {
        let two_p = pct.numerator();
        if let Ok(v) = i64::try_from(two_p) {
            return format!(r"{}.5\%", v / 2);
        }
        format!(r"{}\%", rbig_to_latex(pct))
    } else {
        format!(r"{}\%", rbig_to_latex(pct))
    }
}

/// 7. TIU special percentages (`37.5% * 64 = 24`) & commutative percentages (`16% * 25 = 4`).
fn try_percent_tiu(cleaned: &str) -> Option<ShortcutOutput> {
    let pat = extract_percent_op(cleaned)?;
    if pat.kind != PercentOpKind::Of {
        return None;
    }

    let pct_l = format_pct_label(&pat.pct);
    let base_l = rbig_to_latex(&pat.base);
    let orig_l = format!(r"{pct_l} \cdot {base_l}");
    let ans = (&pat.pct / RBig::from(100u8)) * &pat.base;
    let ans_l = rbig_to_latex(&ans);

    // 7A: TIU special fraction table.
    if let Some((num, den)) = lookup_tiu_special_pct(&pat.pct) {
        let mut sub_steps = vec![sub(
            format!("Hafalan pecahan istimewa TIU: ${pct_l} = \\frac{{{num}}}{{{den}}}$"),
            pct_l.clone(),
            format!(r"\frac{{{num}}}{{{den}}}"),
        )];

        let mid_step = if let Some(base_ib) = rbig_as_ibig(&pat.base)
            && let Ok(base_i) = i64::try_from(&base_ib)
            && base_i > 0
            && (base_i as u64).is_multiple_of(den)
        {
            let q = (base_i as u64) / den;
            sub_steps.push(sub(
                format!("Bagi ${base_i}$ dengan penyebut ${den}$ terlebih dahulu"),
                format!(r"\frac{{{base_i}}}{{{den}}}"),
                q.to_string(),
            ));
            if num == 1 {
                format!("{q}")
            } else {
                format!("{num} \\cdot {q}")
            }
        } else {
            format!(r"\frac{{{num} \cdot {base_l}}}{{{den}}}")
        };

        let mut steps = vec![step(
            format!("Trik cepat persen istimewa: ubah ${pct_l}$ menjadi pecahan $\\frac{{{num}}}{{{den}}}$"),
            orig_l,
            format!(r"\frac{{{num}}}{{{den}}} \cdot {base_l}"),
            sub_steps,
        )];
        if mid_step == ans_l {
            steps.push(step(
                "Sederhanakan perkalian pecahannya",
                format!(r"\frac{{{num}}}{{{den}}} \cdot {base_l}"),
                ans_l.clone(),
                Vec::new(),
            ));
        } else {
            steps.push(step(
                "Sederhanakan pembagian terhadap penyebut terlebih dahulu",
                format!(r"\frac{{{num}}}{{{den}}} \cdot {base_l}"),
                mid_step.clone(),
                Vec::new(),
            ));
            steps.push(step(
                "Hitung hasil akhirnya",
                mid_step,
                ans_l.clone(),
                Vec::new(),
            ));
        }

        return Some(ShortcutOutput {
            id: ID_PERCENT_TIU,
            title: "Trik Cepat: Persen Istimewa TIU".to_string(),
            subtitle: "Ubah persen hafalan (12,5%, 37,5%, 62,5%, dst.) jadi pecahan sederhana"
                .to_string(),
            steps,
        });
    }

    // 7B: Commutative percentage (`a% * b = b% * a`) when `b` is a nice percentage anchor.
    let base_i = i64::try_from(&rbig_as_ibig(&pat.base)?).ok()?;
    let pct_i = i64::try_from(&rbig_as_ibig(&pat.pct)?).ok()?;
    let (num, den) = match base_i {
        10 => (1u64, 10u64),
        20 => (1, 5),
        25 => (1, 4),
        50 => (1, 2),
        75 => (3, 4),
        _ => return None,
    };
    if pct_i <= 0 || !(pct_i as u64).is_multiple_of(den) {
        return None;
    }

    let q = (pct_i as u64) / den;
    let swapped_l = format!(r"{base_i}\% \cdot {pct_i}");
    let frac_l = format!(r"\frac{{{num}}}{{{den}}} \cdot {pct_i}");

    let mut steps = vec![
        step(
            "Trik cepat persen komutatif: tukar posisi karena $a\\% \\cdot b = b\\% \\cdot a$",
            orig_l,
            swapped_l.clone(),
            vec![sub(
                "Alasan sifat komutatif persen",
                format!(r"\frac{{{pct_i}}}{{100}} \cdot {base_i} = \frac{{{base_i}}}{{100}} \cdot {pct_i}"),
                swapped_l.clone(),
            )],
        ),
        step(
            format!("Ubah ${base_i}\\%$ menjadi pecahan $\\frac{{{num}}}{{{den}}}$"),
            swapped_l,
            frac_l.clone(),
            Vec::new(),
        ),
    ];
    if num == 1 {
        steps.push(step(
            format!("Bagi ${pct_i}$ dengan ${den}$"),
            frac_l,
            ans_l,
            Vec::new(),
        ));
    } else {
        let mid_l = format!("{num} \\cdot {q}");
        steps.push(step(
            format!("Bagi ${pct_i}$ dengan ${den}$ lebih dulu"),
            frac_l,
            mid_l.clone(),
            Vec::new(),
        ));
        steps.push(step(
            format!("Kalikan hasilnya dengan ${num}$"),
            mid_l,
            ans_l,
            Vec::new(),
        ));
    }

    Some(ShortcutOutput {
        id: ID_PERCENT_TIU,
        title: "Trik Cepat: Persen Komutatif".to_string(),
        subtitle: "Tukar a% × b menjadi b% × a agar persennya langsung jadi pecahan mudah".to_string(),
        steps,
    })
}
