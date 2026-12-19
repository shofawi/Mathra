//! Expression-level method detection: arithmetic spotlight, matrices, number theory,
//! KABATAKU, single-variable calculus suggestions, and mental-math shortcuts.

use std::collections::BTreeMap;

use crate::calculus::antiderivative_expr;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, extract_common_factor_dist, extract_decimal_binary_pair, extract_exponent_law,
    extract_fact_comb, extract_fraction_binary_pair, extract_integer_binary_pair, extract_log_law,
    extract_percent_op, extract_radical_op, extract_series_expand, parse_expr,
};
use crate::human_methods::{is_horner_query, is_pascal_binomial_query};

use super::super::MethodInfo;

pub(super) fn detect_expression_methods(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<MethodInfo> {
    let mut methods = Vec::new();

    // 2. Integer division (`a / b`) -> Porogapit Sisa, Porogapit Desimal, Sederhanakan FPB.
    if let Some((_, BinaryOp::Div, _)) = extract_integer_binary_pair(cleaned) {
        methods.push(MethodInfo {
            id: "div_porogapit_int".into(),
            title: "Porogapit Bulat & Sisa (SVG)".into(),
            subtitle: "Pembagian bersusun dengan hasil bulat & sisa".into(),
        });
        methods.push(MethodInfo {
            id: "div_porogapit_dec".into(),
            title: "Porogapit Desimal (SVG)".into(),
            subtitle: "Lanjutkan koma desimal & deteksi berulang".into(),
        });
        methods.push(MethodInfo {
            id: "div_fraction_gcd".into(),
            title: "Sederhanakan Pecahan (FPB)".into(),
            subtitle: "Bagi pembilang & penyebut dengan FPB".into(),
        });
    }

    // 3. Integer multiplication (`a * b`) -> Bersusun SVG, Metode Kisi (Lattice), & Distributif Nilai Tempat.
    if let Some((_, BinaryOp::Mul, _)) = extract_integer_binary_pair(cleaned) {
        methods.push(MethodInfo {
            id: "mul_bersusun".into(),
            title: "Perkalian Bersusun (SVG)".into(),
            subtitle: "Langkah baris parsial nilai tempat standar".into(),
        });
        methods.push(MethodInfo {
            id: "mul_lattice".into(),
            title: "Perkalian Kotak / Metode Kisi (Lattice SVG)".into(),
            subtitle: "Kotak diagonal puluhan-satuan, jumlahkan jalur miring".into(),
        });
        methods.push(MethodInfo {
            id: "mul_distributive".into(),
            title: "Distributif Nilai Tempat".into(),
            subtitle: "Urai pengali jadi puluhan + satuan".into(),
        });
    }

    // 3b. Integer addition & subtraction (`a + b`, `a - b`) -> Bersusun Simpanan / Pinjam-Coret SVG.
    if let Some((a_s, op @ (BinaryOp::Add | BinaryOp::Sub), b_s)) =
        extract_integer_binary_pair(cleaned)
        && !a_s.starts_with('-')
        && !b_s.starts_with('-')
    {
        if matches!(op, BinaryOp::Add) {
            methods.push(MethodInfo {
                id: "add_bersusun".into(),
                title: "Penjumlahan Bersusun (SVG)".into(),
                subtitle: "Simpanan per digit bertahap (Spotlight)".into(),
            });
        } else {
            methods.push(MethodInfo {
                id: "sub_bersusun".into(),
                title: "Pengurangan Bersusun (SVG)".into(),
                subtitle: "Pinjam-coret berantai per digit (Spotlight)".into(),
            });
        }
    }

    // 3c. Fraction binary operations.
    if extract_fraction_binary_pair(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "frac_visual_op".into(),
            title: "Operasi Pecahan Visual (SVG)".into(),
            subtitle: "Batang KPK, grid luas, & balik-kali (Spotlight)".into(),
        });
    }

    // 3d. Exponent laws.
    if extract_exponent_law(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "exp_laws".into(),
            title: "Sifat Pangkat / Eksponen (SVG)".into(),
            subtitle: "Gabungkan pangkat basis sama sebelum dihitung (Spotlight)".into(),
        });
    }

    // 3e. Radical arithmetic & rationalization.
    if extract_radical_op(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "rad_ops".into(),
            title: "Operasi & Rasionalisasi Akar (SVG)".into(),
            subtitle: "Samakan bentuk akar atau rasionalkan penyebut (Spotlight)".into(),
        });
    }

    // 3f. Logarithm laws.
    if extract_log_law(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "log_laws".into(),
            title: "Sifat Logaritma (SVG)".into(),
            subtitle: "Gabungkan argumen logaritma sebelum dievaluasi (Spotlight)".into(),
        });
    }

    // 3g. Decimal column arithmetic.
    if extract_decimal_binary_pair(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "dec_bersusun".into(),
            title: "Operasi Desimal Bersusun (SVG)".into(),
            subtitle: "Luruskan koma atau geser posisi desimal (Spotlight)".into(),
        });
    }

    // 3h. Common-factor distributive shortcut.
    if extract_common_factor_dist(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "dist_factor".into(),
            title: "Faktor Persekutuan / Distributif Balik (SVG)".into(),
            subtitle: "Tarik faktor sama keluar kurung agar ringan dihitung (Spotlight)".into(),
        });
    }

    // 3i. Factorial cancellation & combinatorics.
    if extract_fact_comb(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "fact_comb".into(),
            title: "Coret Faktorial & Kombinatorika (SVG)".into(),
            subtitle: "Urai faktorial dan coret faktor yang sama (Spotlight)".into(),
        });
    }

    // 3j. Visual percentage & discount/tax proportion bar.
    if extract_percent_op(cleaned).is_some() {
        methods.push(MethodInfo {
            id: "pct_visual".into(),
            title: "Persentase & Diskon Visual (SVG)".into(),
            subtitle: "Batang proporsi 100% untuk persen, diskon, dan pajak (Spotlight)".into(),
        });
    }

    // 3k. Finite Sigma & Product Series expansion.
    if let Some(ser) = extract_series_expand(cleaned, env) {
        methods.push(MethodInfo {
            id: "series_expand".into(),
            title: if ser.is_product {
                "Uraian Perkalian Produk Π (SVG)".into()
            } else {
                "Uraian Deret Sigma Σ (SVG)".into()
            },
            subtitle: "Jabarkan tiap suku indeks beserta akumulasi berjalan (Spotlight)".into(),
        });
    }

    // 4. Matrix, Trig Visual, or general compound expression.
    if let Ok(ast) = parse_expr(cleaned) {
        // Direct square root of positive integer -> Visual Prime-Pair Simplification.
        if let Expr::Call { name, args } = &ast
            && name == "sqrt"
            && args.len() == 1
            && let Ok(ExactValue::Rational(r)) = args[0].eval(env)
            && r.denominator().is_one()
            && let Ok(n) = u64::try_from(r.numerator().clone())
            && (2..=1_000_000_000).contains(&n)
        {
            methods.push(MethodInfo {
                id: "sqrt_simplify".into(),
                title: "Sederhanakan Akar Kuadrat (SVG)".into(),
                subtitle: "Pasangkan faktor prima kembar & keluarkan (Spotlight)".into(),
            });
        }
        // Direct trig call `sin(θ)`, `cos(θ)`, `tan(θ)` -> Visual Unit Circle & Triangle Animation.
        if let Expr::Call { name, args } = &ast
            && matches!(name.as_str(), "sin" | "cos" | "tan")
            && args.len() == 1
            && args[0].eval(env).is_ok_and(|v| v.to_f64().is_finite())
        {
            methods.push(MethodInfo {
                id: "trig_unit_circle".into(),
                title: "Visual lingkaran & segitiga (animasi)".into(),
                subtitle: "Lihat putaran sudut, tinggi (sin), dan alas (cos)".into(),
            });
        }

        if let Ok(val) = ast.eval(env) {
            append_evaluated_expr_methods(&ast, &val, env, &mut methods);
        } else {
            append_symbolic_x_methods(cleaned, &ast, env, &mut methods);
        }

        // Prepend deterministic mental-math / algebraic shortcuts while keeping standard methods.
        let mut sc = crate::shortcuts::available_shortcut_methods(cleaned, &ast, env);
        if !sc.is_empty() {
            sc.append(&mut methods);
            methods = sc;
        }
    }

    methods
}

fn append_evaluated_expr_methods(
    ast: &Expr,
    val: &ExactValue,
    env: &BTreeMap<String, ExactValue>,
    methods: &mut Vec<MethodInfo>,
) {
    let det_inner_mat = if let Expr::Call { name, args } = ast
        && name == "det"
        && args.len() == 1
    {
        args[0]
            .eval(env)
            .ok()
            .filter(|inner| inner.matrix_dims().is_some_and(|(r, c)| r == c && r >= 2))
    } else {
        None
    };
    if let Some(mat_val) = det_inner_mat {
        if let Some((r, c)) = mat_val.matrix_dims() {
            if r == c && (r == 2 || r == 3) {
                methods.push(MethodInfo {
                    id: "mat_det_formula".into(),
                    title: if r == 2 {
                        "Determinan 2×2 (ad − bc)".into()
                    } else {
                        "Determinan 3×3 (Aturan Sarrus)".into()
                    },
                    subtitle: "Hitung determinan eksak langkah demi langkah".into(),
                });
            }
            let all_rational_mat = matches!(
                &mat_val,
                ExactValue::Matrix(rows)
                    if rows
                        .iter()
                        .all(|row| row.iter().all(|c| matches!(c, ExactValue::Rational(_))))
            );
            if all_rational_mat && r <= 6 && c <= 6 {
                methods.push(MethodInfo {
                    id: "mat_rref".into(),
                    title: "Eliminasi Gauss-Jordan (OBE)".into(),
                    subtitle: "Reduksi baris elementer ke bentuk eselon tereduksi".into(),
                });
            }
            if r == c && (2..=6).contains(&r) {
                methods.push(MethodInfo {
                    id: "mat_lu".into(),
                    title: "Dekomposisi LU (PA = LU)".into(),
                    subtitle: "Faktorisasi segitiga bawah L dan atas U".into(),
                });
            }
        }
    } else if let Some((r, c)) = val.matrix_dims() {
        if r == c && (r == 2 || r == 3) {
            methods.push(MethodInfo {
                id: "mat_det_formula".into(),
                title: if r == 2 {
                    "Determinan 2×2 (ad − bc)".into()
                } else {
                    "Determinan 3×3 (Aturan Sarrus)".into()
                },
                subtitle: "Hitung determinan eksak langkah demi langkah".into(),
            });
        }
        if r == 2 && c == 2 && val.matrix_det().is_ok_and(|d| !d.is_zero()) {
            methods.push(MethodInfo {
                id: "mat_inv_adjoin".into(),
                title: "Invers 2×2 (Metode Adjoin)".into(),
                subtitle: "Rumus A⁻¹ = (1/det) · adj(A)".into(),
            });
        }
        let all_rational_mat = matches!(
            val,
            ExactValue::Matrix(rows)
                if rows
                    .iter()
                    .all(|row| row.iter().all(|c| matches!(c, ExactValue::Rational(_))))
        );
        if all_rational_mat && r <= 6 && c <= 6 {
            methods.push(MethodInfo {
                id: "mat_rref".into(),
                title: "Eliminasi Gauss-Jordan (OBE)".into(),
                subtitle: "Reduksi baris elementer ke bentuk eselon tereduksi".into(),
            });
        }
        if r == c && (2..=6).contains(&r) {
            methods.push(MethodInfo {
                id: "mat_eigen".into(),
                title: "Nilai Eigen (λ)".into(),
                subtitle: "Persamaan karakteristik eksak 2×2 atau spektrum Schur".into(),
            });
            methods.push(MethodInfo {
                id: "mat_lu".into(),
                title: "Dekomposisi LU (PA = LU)".into(),
                subtitle: "Faktorisasi segitiga bawah L dan atas U".into(),
            });
        }
        if r <= 6 && c <= 6 {
            methods.push(MethodInfo {
                id: "mat_svd".into(),
                title: "Dekomposisi SVD & Rank".into(),
                subtitle: "Nilai singular, rank numerik, dan bilangan kondisi".into(),
            });
            methods.push(MethodInfo {
                id: "mat_gram_schmidt".into(),
                title: "Ortogonalisasi Gram-Schmidt".into(),
                subtitle: "Bangun matriks basis ortonormal Q dari kolom A".into(),
            });
        }
    } else {
        // Single positive integer >= 2 -> Prime Factorization & Miller-Rabin primality test.
        if let Expr::Literal(ExactValue::Rational(r)) = ast
            && r.denominator().is_one()
            && let Ok(n) = u64::try_from(r.numerator().clone())
            && n >= 2
        {
            methods.push(MethodInfo {
                id: "nt_prime_factor".into(),
                title: "Faktorisasi prima & uji prima".into(),
                subtitle: "Uji Miller-Rabin & dekomposisi faktor prima".into(),
            });
        }
        // `gcd(a, b)`, `egcd(a, b)`, `lcm(a, b)` -> Tabel Sengkedan FPB/KPK (+ Euclid for gcd/egcd).
        if let Expr::Call { name, args } = ast
            && matches!(name.as_str(), "gcd" | "egcd" | "lcm")
            && args.len() == 2
        {
            let pos_pair = match (args[0].eval(env), args[1].eval(env)) {
                (Ok(ExactValue::Rational(ra)), Ok(ExactValue::Rational(rb)))
                    if ra.denominator().is_one() && rb.denominator().is_one() =>
                {
                    match (
                        u64::try_from(ra.numerator().clone()),
                        u64::try_from(rb.numerator().clone()),
                    ) {
                        (Ok(a), Ok(b))
                            if (1..=1_000_000_000_000).contains(&a)
                                && (1..=1_000_000_000_000).contains(&b) =>
                        {
                            Some((a, b))
                        }
                        _ => None,
                    }
                }
                _ => None,
            };
            if pos_pair.is_some() {
                methods.push(MethodInfo {
                    id: "nt_sengkedan".into(),
                    title: if name == "lcm" {
                        "Tabel Sengkedan KPK & FPB (SVG)".into()
                    } else {
                        "Tabel Sengkedan FPB & KPK (SVG)".into()
                    },
                    subtitle: "Bagi serentak dengan prima untuk cari FPB dan KPK (Spotlight)".into(),
                });
            }
            if matches!(name.as_str(), "gcd" | "egcd") {
                methods.push(MethodInfo {
                    id: "nt_egcd".into(),
                    title: "Algoritma Euclid diperluas (Bézout)".into(),
                    subtitle: "Cari FPB serta koefisien ax + by = FPB".into(),
                });
            }
        }
        let only_kabataku_shortcut = methods.len() == 1
            && matches!(
                methods[0].id.as_str(),
                "exp_laws"
                    | "rad_ops"
                    | "log_laws"
                    | "dec_bersusun"
                    | "dist_factor"
                    | "fact_comb"
                    | "pct_visual"
                    | "nt_sengkedan"
                    | "series_expand"
            );
        if (methods.is_empty() || only_kabataku_shortcut)
            && !matches!(ast, Expr::Literal(_) | Expr::Var(_))
        {
            methods.push(MethodInfo {
                id: "expr_kabataku".into(),
                title: "Urutan Operasi (KABATAKU)".into(),
                subtitle: "Evaluasi bertahap dari kurung/pangkat hingga akhir".into(),
            });
        }
        let is_standalone_int = matches!(ast, Expr::Literal(_))
            || matches!(
                ast,
                Expr::Unary { expr: inner, .. } if matches!(inner.as_ref(), Expr::Literal(_))
            );
        if is_standalone_int
            && let ExactValue::Rational(r) = val
            && r.denominator().is_one()
            && let Ok(int_val) = i64::try_from(r.numerator())
            && (-32_768..=65_535).contains(&int_val)
        {
            methods.push(MethodInfo {
                id: "radix_convert".into(),
                title: "Konversi ke Biner, Oktal & Heksadesimal".into(),
                subtitle: "Tabel bagi-2 bersusun, pita bobot 2ⁿ, dan 4-bit nibble Hex".into(),
            });
        }
    }
}

fn append_symbolic_x_methods(
    cleaned: &str,
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
    methods: &mut Vec<MethodInfo>,
) {
    // Pure function of `x` (e.g. `x^3 - 3x^2 + 2`, `sin(2x)`): offer Calculus methods!
    let unbound: Vec<String> = ast
        .referenced_vars()
        .into_iter()
        .filter(|v| !env.contains_key(v) && v != "pi" && v != "e")
        .collect();
    if unbound.len() == 1 && unbound[0] == "x" {
        if is_horner_query(cleaned) {
            methods.push(MethodInfo {
                id: "human_horner".into(),
                title: "Metode Horner (Pembagian Polinomial)".into(),
                subtitle: "Turun · Kali · Tambah dalam tabel ringkas + Sisa".into(),
            });
        }
        if is_pascal_binomial_query(cleaned) {
            methods.push(MethodInfo {
                id: "human_pascal".into(),
                title: "Piramida Segitiga Pascal (Ekspansi Binomial)".into(),
                subtitle: "Koefisien dari baris ke-n Segitiga Pascal".into(),
            });
        }
        methods.push(MethodInfo {
            id: "calc_diff1".into(),
            title: "Turunan pertama f'(x)".into(),
            subtitle: "Turunkan simbolik terhadap x".into(),
        });
        methods.push(MethodInfo {
            id: "calc_diff2".into(),
            title: "Turunan kedua f''(x)".into(),
            subtitle: "Cek kecekungan & titik belok".into(),
        });
        methods.push(MethodInfo {
            id: "calc_stationary".into(),
            title: "Titik stasioner (f'(x) = 0)".into(),
            subtitle: "Cari puncak/lembah & uji turunan kedua".into(),
        });
        if antiderivative_expr(ast, "x").is_some() {
            methods.push(MethodInfo {
                id: "calc_indef_int".into(),
                title: "Integral tak tentu ∫ f(x) dx".into(),
                subtitle: "Cari antiturunan F(x) + C".into(),
            });
        }
    } else if is_pascal_binomial_query(cleaned) {
        methods.push(MethodInfo {
            id: "human_pascal".into(),
            title: "Piramida Segitiga Pascal (Ekspansi Binomial)".into(),
            subtitle: "Koefisien dari baris ke-n Segitiga Pascal".into(),
        });
    }
}
