use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::integer::IBig;

use crate::calculus::{
    CalculusQuery, antiderivative_expr, generate_definite_integral_steps,
    generate_derivative_steps, generate_gradient_steps, generate_indefinite_integral_steps,
    generate_limit_steps, generate_partial_derivative_steps, generate_stationary_points_steps,
    parse_calculus_query,
};
use crate::conditional::{
    available_conditional_methods, eval_conditional_with_method, is_conditional_str,
};
use crate::conic::{analyze_conic_str, is_conic_candidate_str, is_conic_equation_str};
use crate::elementary::{
    eval_clock_angle_str, eval_lattice_call_str, eval_pie_chart_str, eval_ratio_scale_str,
    generate_lattice_mul_trace, is_clock_angle_expr_str, is_lattice_call_expr_str,
    is_pie_chart_expr_str, is_ratio_scale_expr_str,
};
use crate::ellipsis_series::{eval_ellipsis_series_str, is_ellipsis_series_str};
use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, extract_common_factor_dist, extract_decimal_binary_pair,
    extract_exponent_law, extract_fact_comb, extract_fraction_binary_pair,
    extract_integer_binary_pair, extract_log_law, extract_percent_op, extract_radical_op,
    extract_series_expand, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
};
use crate::human_methods::{
    HumanVisualTrace, eval_abs_relation_str, eval_horner_str, eval_pascal_binomial_str,
    eval_sequence_gauss_str, eval_truth_table_str, is_abs_relation_str, is_explicit_horner_str,
    is_horner_query, is_pascal_binomial_query, is_sequence_query_str, is_truth_table_str,
};
use crate::inequality::{generate_inequality_steps, is_inequality_str};
use crate::junior_high::{
    eval_circle_similarity_str, eval_geo_transform_str, eval_venn_str,
    is_circle_similarity_expr_str, is_geo_transform_expr_str, is_venn_expr_str,
};
use crate::linalg::{
    generate_eigen_steps, generate_gram_schmidt_steps, generate_lu_steps, generate_svd_steps,
};
use crate::number_theory::{generate_egcd_steps, generate_prime_factor_steps};
use crate::ode_num::{generate_newton_raphson_steps, generate_ode_rk4_steps, is_ode_str};
use crate::radix::{eval_radix_expr_str, is_radix_expr_str};
use crate::senior_high::{
    eval_complex_str, eval_func_comp_inv_str, eval_linear_prog_str, eval_prob_bayes_binom_str,
    is_complex_expr_str, is_func_comp_inv_expr_str, is_linear_prog_expr_str,
    is_prob_bayes_binom_expr_str,
};
use crate::steps::{generate_column_multiplication, generate_porogapit};
use crate::system::{
    LinearSystem, generate_cramer_steps, generate_elimination_steps,
    generate_gauss_jordan_system_steps, generate_isolate_var_steps, generate_matrix_rref_steps,
    generate_mixed_steps, generate_substitution_steps, is_system_str,
};

use super::algebra::{
    build_linear_transpose_visual, generate_linear_balance_steps,
    generate_quadratic_complete_square_steps, generate_quadratic_factor_steps,
};
use super::arithmetic::{
    generate_fraction_gcd_steps, generate_kabataku_steps, generate_mul_distributive_steps,
};
use super::discrete_trig::{
    generate_fact_comb_steps, generate_nt_sengkedan_steps, generate_series_expand_steps,
    generate_trig_visual_steps,
};
use super::matrix::{
    eval_matrix_target, generate_matrix_adjoin_inv_steps, generate_matrix_det_steps,
};
use super::polynomial::generate_polynomial_factor_steps;
use super::spotlight::{
    generate_add_bersusun_steps, generate_dec_bersusun_steps, generate_dist_factor_steps,
    generate_exp_laws_steps, generate_frac_visual_op_steps, generate_log_laws_steps,
    generate_pct_visual_steps, generate_rad_ops_steps, generate_sqrt_simplify_steps,
    generate_sub_bersusun_steps,
};
use super::{AlgebraVisualTrace, MethodInfo, MethodStepsOutput};

/// Inspects an expression/equation and returns all mathematically valid solving methods
/// ordered from most intuitive to most general.
#[must_use]
pub fn available_methods(expression: &str, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    if has_unfilled_placeholder(expression) {
        return Vec::new();
    }
    if is_conditional_str(expression) {
        return available_conditional_methods(expression, env);
    }
    if is_ellipsis_series_str(expression) {
        return vec![MethodInfo {
            id: "ellipsis_series".into(),
            title: "Jumlah Deret Berpola (Elipsis ...)".into(),
            subtitle: "Deteksi otomatis deret Gauss aritmetika, geometri, atau teleskopik".into(),
        }];
    }
    if is_linear_prog_expr_str(expression) {
        return vec![MethodInfo {
            id: "sma_linear_prog".into(),
            title: "Program Linear 2 Variabel (Arsiran & Titik Pojok)".into(),
            subtitle: "Gambar daerah layak DHP dan uji seluruh titik pojok secara eksak".into(),
        }];
    }
    if is_func_comp_inv_expr_str(expression) {
        return vec![MethodInfo {
            id: "sma_func_comp_inv".into(),
            title: "Fungsi Komposisi & Fungsi Invers (SMA)".into(),
            subtitle: "Substitusi (f ∘ g)(x), pembanding (g ∘ f)(x), dan cerminan invers y = x".into(),
        }];
    }
    if is_complex_expr_str(expression) {
        return vec![MethodInfo {
            id: "sma_complex_argand".into(),
            title: "Bilangan Kompleks & Bidang Argand (SMA/Kuliah)".into(),
            subtitle: "Bentuk Kartesius, konjugat, modulus, argumen, polar, dan Euler".into(),
        }];
    }
    if is_prob_bayes_binom_expr_str(expression) {
        return vec![MethodInfo {
            id: "sma_prob_bayes_binom".into(),
            title: "Peluang Binomial & Pohon Teorema Bayes".into(),
            subtitle: "Grafik batang distribusi Binomial atau pohon peluang bersyarat eksak".into(),
        }];
    }
    if is_venn_expr_str(expression) {
        return vec![MethodInfo {
            id: "smp_venn".into(),
            title: "Himpunan & Diagram Venn (SMP)".into(),
            subtitle: "Irisan, gabungan, selisih, komplemen, dan aturan inklusi-eksklusi".into(),
        }];
    }
    if is_geo_transform_expr_str(expression) {
        return vec![MethodInfo {
            id: "smp_geo_transform".into(),
            title: "Transformasi Geometri 2D (Kartesius)".into(),
            subtitle: "Translasi, refleksi, rotasi, dan dilatasi dengan grafik titik asal-bayangan".into(),
        }];
    }
    if is_circle_similarity_expr_str(expression) {
        return vec![MethodInfo {
            id: "smp_circle_similarity".into(),
            title: "Sudut Lingkaran & Kesebangunan (SMP)".into(),
            subtitle: "Teorema sudut pusat-keliling dan perbandingan sisi/luas segitiga sebangun".into(),
        }];
    }
    if is_ratio_scale_expr_str(expression) {
        return vec![MethodInfo {
            id: "elem_ratio_scale".into(),
            title: "Perbandingan & Skala Peta (Visual SD)".into(),
            subtitle: "Kali silang (senilai), kali sejajar (berbalik), & segitiga JP-S-JS".into(),
        }];
    }
    if is_clock_angle_expr_str(expression) {
        return vec![MethodInfo {
            id: "elem_clock_angle".into(),
            title: "Sudut Jam Analog (SVG Interaktif)".into(),
            subtitle: "Jarum jam 30°/jam + 0.5°/menit, jarum menit 6°/menit, sudut terkecil & refleks".into(),
        }];
    }
    if is_pie_chart_expr_str(expression) {
        return vec![MethodInfo {
            id: "elem_pie_chart".into(),
            title: "Diagram Lingkaran SD (Persen & 360°)".into(),
            subtitle: "Ubah tiap kategori menjadi pecahan, persentase 100%, & sudut pusat 360°".into(),
        }];
    }
    if is_lattice_call_expr_str(expression) {
        return vec![MethodInfo {
            id: "mul_lattice".into(),
            title: "Perkalian Kotak / Metode Kisi (Lattice SVG)".into(),
            subtitle: "Belah kotak diagonal puluhan-satuan lalu jumlahkan per jalur miring".into(),
        }];
    }
    if is_truth_table_str(expression) {
        return vec![MethodInfo {
            id: "human_truth_table".into(),
            title: "Tabel Kebenaran & Logika Proposisi".into(),
            subtitle: "Evaluasi semua kombinasi Benar/Salah & cek Tautologi/De Morgan".into(),
        }];
    }
    if is_abs_relation_str(expression) {
        return vec![MethodInfo {
            id: "human_abs_distance".into(),
            title: "Busur Jarak Garis Bilangan (Nilai Mutlak)".into(),
            subtitle: "Pusat jangkar c lalu melangkah ±d ke kiri & kanan".into(),
        }];
    }
    if is_sequence_query_str(expression) {
        return vec![MethodInfo {
            id: "human_gauss".into(),
            title: "Pasangan Gauss & Tangga Lompatan (Barisan/Deret)".into(),
            subtitle: "Cari Uₙ, Sₙ, dan busur pasangan ujung kiri-kanan".into(),
        }];
    }
    if is_explicit_horner_str(expression) {
        return vec![MethodInfo {
            id: "human_horner".into(),
            title: "Tabel Horner (Pembagian Polinomial)".into(),
            subtitle: "Turun · Kali · Tambah dalam 1 tabel ringkas + Sisa".into(),
        }];
    }
    if is_radix_expr_str(expression) {
        return vec![MethodInfo {
            id: "radix_steps".into(),
            title: "Konversi Basis & Tabel Bit (Biner/Hex/Oktal)".into(),
            subtitle: "Tabel bagi-2 bersusun, pita pangkat dua, nibble hex & kolom bitwise".into(),
        }];
    }
    let cleaned = sanitize_latex_decorations(expression);
    let mut methods = Vec::new();

    // 0a. Explicit calculus notation (`\frac{d}{dx}`, `\int`, `\lim`).
    if let Some(cq) = parse_calculus_query(&cleaned) {
        match cq {
            CalculusQuery::Derivative { var, .. } => {
                methods.push(MethodInfo {
                    id: "calc_diff1".into(),
                    title: format!("Turunan pertama terhadap {var}"),
                    subtitle: "Terapkan aturan pangkat, produk, bagi, dan rantai".into(),
                });
                methods.push(MethodInfo {
                    id: "calc_diff2".into(),
                    title: format!("Turunan kedua terhadap {var}"),
                    subtitle: "Turunkan sekali lagi untuk kecekungan".into(),
                });
            }
            CalculusQuery::IndefiniteIntegral { .. } => {
                methods.push(MethodInfo {
                    id: "calc_indef_int".into(),
                    title: "Integral tak tentu (antiturunan)".into(),
                    subtitle: "Cari F(x) + C secara simbolik".into(),
                });
            }
            CalculusQuery::DefiniteIntegral { var, body, .. } => {
                if let Ok(ast) = parse_expr(&body)
                    && antiderivative_expr(&ast, &var).is_some()
                {
                    methods.push(MethodInfo {
                        id: "calc_def_int_exact".into(),
                        title: "Teorema Dasar Kalkulus (eksak)".into(),
                        subtitle: "Hitung antiturunan lalu F(b) − F(a)".into(),
                    });
                }
                methods.push(MethodInfo {
                    id: "calc_def_int_num".into(),
                    title: "Kuadratur Gauss-Kronrod 15".into(),
                    subtitle: "Integrasi numerik adaptif presisi tinggi".into(),
                });
            }
            CalculusQuery::Limit { .. } => {
                methods.push(MethodInfo {
                    id: "calc_limit".into(),
                    title: "Limit & Aturan L'Hôpital".into(),
                    subtitle: "Substitusi langsung atau turunkan 0/0".into(),
                });
            }
            CalculusQuery::PartialDerivative { var, .. } => {
                methods.push(MethodInfo {
                    id: "calc_partial".into(),
                    title: format!("Turunan Parsial terhadap {var}"),
                    subtitle: "Turunkan terhadap satu variabel dan tahan variabel lain sebagai konstanta".into(),
                });
            }
            CalculusQuery::Gradient { .. } => {
                methods.push(MethodInfo {
                    id: "calc_gradient".into(),
                    title: "Vektor Gradien".into(),
                    subtitle: "Hitung turunan parsial tiap variabel lalu susun jadi vektor".into(),
                });
            }
        }
        return methods;
    }

    // 0b. Linear & Quadratic Inequalities (`<`, `>`, `<=`, `>=`).
    if is_inequality_str(&cleaned) {
        methods.push(MethodInfo {
            id: "ineq_solve".into(),
            title: "Selesaikan pertidaksamaan".into(),
            subtitle: "Uji tanda selang & balik tanda saat bagi negatif".into(),
        });
        return methods;
    }

    // 0c. First-order ODE (`y' = f(x, y)`).
    if is_ode_str(&cleaned) {
        methods.push(MethodInfo {
            id: "ode_rk4".into(),
            title: "Runge-Kutta Orde 4 (RK4)".into(),
            subtitle: "Integrasi numerik persamaan diferensial biasa orde 1".into(),
        });
        return methods;
    }

    // 0. Multi-equation linear systems (`;`) -> SPLDV (Eliminasi, Substitusi, Campuran, Cramer, OBE) & SPLTV.
    if is_system_str(&cleaned) {
        if let Ok(sys) = LinearSystem::parse(&cleaned, env) {
            let m = sys.matrix.len();
            let n = sys.vars.len();
            if m == 2 && n == 2 {
                methods.push(MethodInfo {
                    id: "sys_elimination".into(),
                    title: "Metode Eliminasi".into(),
                    subtitle: "Samakan koefisien lalu kurangkan untuk hilangkan satu variabel".into(),
                });
                methods.push(MethodInfo {
                    id: "sys_substitution".into(),
                    title: "Metode Substitusi".into(),
                    subtitle: "Nyatakan satu variabel lalu masukkan ke persamaan lain".into(),
                });
                methods.push(MethodInfo {
                    id: "sys_mixed".into(),
                    title: "Campuran (Eliminasi + Substitusi)".into(),
                    subtitle: "Eliminasi variabel pertama lalu substitusi balik".into(),
                });
            }
            if m == n && (2..=3).contains(&n) {
                methods.push(MethodInfo {
                    id: "sys_cramer".into(),
                    title: "Aturan Cramer (Determinan)".into(),
                    subtitle: "Hitung rasio determinan D dan matriks pengganti".into(),
                });
            }
            methods.push(MethodInfo {
                id: "sys_gauss_jordan".into(),
                title: "Eliminasi Gauss-Jordan (OBE)".into(),
                subtitle: "Operasi baris elementer pada matriks diperbesar [A | b]".into(),
            });
        }
        return methods;
    }

    // 1. Equations (`=`) -> Conic sections, Linear, Quadratic, or 2-variable linear relation.
    if is_equation_str(&cleaned) {
        if is_conic_equation_str(&cleaned) {
            methods.push(MethodInfo {
                id: "conic_analysis".into(),
                title: "Analisis Irisan Kerucut".into(),
                subtitle: "Ubah ke bentuk baku dan cari pusat, fokus, puncak, serta asimtot/direktriks".into(),
            });
            return methods;
        }
        if let Ok(outcome) = solve_equation_str(&cleaned, env) {
            match outcome {
                EquationOutcome::Linear { .. } => {
                    methods.push(MethodInfo {
                        id: "linear_transpose".into(),
                        title: "Metode Pindah Ruas".into(),
                        subtitle: "Pindahkan suku variabel & konstanta melintasi =".into(),
                    });
                    methods.push(MethodInfo {
                        id: "linear_balance".into(),
                        title: "Kesetaraan Kedua Ruas".into(),
                        subtitle: "Tambah, kurang, dan bagi kedua ruas secara setara".into(),
                    });
                }
                EquationOutcome::Quadratic { ref roots, .. } => {
                    let all_rational = !roots.is_empty()
                        && roots.iter().all(|r| matches!(r, ExactValue::Rational(_)));
                    if all_rational {
                        methods.push(MethodInfo {
                            id: "quad_factor".into(),
                            title: "Pemfaktoran".into(),
                            subtitle: "Ubah ke bentuk a(x − x₁)(x − x₂) = 0".into(),
                        });
                    }
                    methods.push(MethodInfo {
                        id: "quad_complete".into(),
                        title: "Melengkapkan Kuadrat Sempurna".into(),
                        subtitle: "Bentuk (x + p)² = q lalu tarik akar".into(),
                    });
                    methods.push(MethodInfo {
                        id: "quad_abc".into(),
                        title: "Rumus ABC (Kuadratik)".into(),
                        subtitle: "Hitung diskriminan D = b² − 4ac".into(),
                    });
                }
                EquationOutcome::Polynomial { .. } => {
                    methods.push(MethodInfo {
                        id: "poly_rational_horner".into(),
                        title: "Pemfaktoran Polinomial (Horner)".into(),
                        subtitle: "Cari akar rasional lalu deflasi berulang hingga faktor kuadrat"
                            .into(),
                    });
                    methods.push(MethodInfo {
                        id: "eq_newton_raphson".into(),
                        title: "Iterasi Newton-Raphson".into(),
                        subtitle: "Pendekatan akar numerik cepat memakai turunan f'(x)".into(),
                    });
                }
                EquationOutcome::LinearRelation { ref vars, .. } => {
                    for v in vars {
                        methods.push(MethodInfo {
                            id: format!("iso_{v}"),
                            title: format!("Nyatakan {v}"),
                            subtitle: format!("Sederhanakan dan nyatakan {v} dalam variabel lain"),
                        });
                    }
                }
                EquationOutcome::NumericRoots { .. } => {
                    methods.push(MethodInfo {
                        id: "eq_newton_raphson".into(),
                        title: "Iterasi Newton-Raphson".into(),
                        subtitle: "Pendekatan akar numerik cepat memakai turunan f'(x)".into(),
                    });
                }
                EquationOutcome::ExactRoots { ref family, .. } => {
                    let (id, title, subtitle) = match family.as_str() {
                        "exp" => (
                            "eq_exp_exact",
                            "Persamaan Eksponen",
                            "Samakan basis, substitusi, atau ubah ke logaritma eksak",
                        ),
                        "log" => (
                            "eq_log_exact",
                            "Persamaan Logaritma & Cek Domain",
                            "Gabungkan logaritma lalu saring akar yang melanggar syarat numerus",
                        ),
                        "radical" => (
                            "eq_radical_exact",
                            "Persamaan Irasional & Uji Balik",
                            "Kuadratkan kedua ruas lalu uji balik untuk membuang akar semu",
                        ),
                        "trig" => (
                            "eq_trig_periodic",
                            "Persamaan Trigonometri",
                            "Cek rentang nilai dan tentukan solusi periodik",
                        ),
                        _ => (
                            "eq_exp_exact",
                            "Penyelesaian Persamaan Eksak",
                            "Selesaikan persamaan langkah demi langkah",
                        ),
                    };
                    methods.push(MethodInfo {
                        id: id.into(),
                        title: title.into(),
                        subtitle: subtitle.into(),
                    });
                }
                EquationOutcome::Periodic { .. } => {
                    methods.push(MethodInfo {
                        id: "eq_trig_periodic".into(),
                        title: "Persamaan Trigonometri (Periodik)".into(),
                        subtitle: "Tentukan sudut istimewa tiap kuadran dan periode umum".into(),
                    });
                }
                EquationOutcome::TruthCheck { .. } => {}
            }
        }
        if is_conic_candidate_str(&cleaned) {
            methods.push(MethodInfo {
                id: "conic_analysis".into(),
                title: "Analisis Irisan Kerucut".into(),
                subtitle: "Ubah ke bentuk baku parabola dan cari puncak, fokus, serta direktriks".into(),
            });
        }
        return methods;
    }

    // 2. Integer division (`a / b`) -> Porogapit Sisa, Porogapit Desimal, Sederhanakan FPB.
    if let Some((_, BinaryOp::Div, _)) = extract_integer_binary_pair(&cleaned) {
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
    if let Some((_, BinaryOp::Mul, _)) = extract_integer_binary_pair(&cleaned) {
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
        extract_integer_binary_pair(&cleaned)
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

    // 3c. Fraction binary operations (`2/3 + 1/4`, `5/6 - 1/3`, `2/3 * 3/4`, `(3/4)/(2/5)`).
    if extract_fraction_binary_pair(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "frac_visual_op".into(),
            title: "Operasi Pecahan Visual (SVG)".into(),
            subtitle: "Batang KPK, grid luas, & balik-kali (Spotlight)".into(),
        });
    }

    // 3d. Exponent laws (`2^2 * 2^3`, `2^5 / 2^2`, `(2^3)^2`, `4^2 * 2^3`, `2^10 * 2^5 / 2^12`).
    if extract_exponent_law(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "exp_laws".into(),
            title: "Sifat Pangkat / Eksponen (SVG)".into(),
            subtitle: "Gabungkan pangkat basis sama sebelum dihitung (Spotlight)".into(),
        });
    }

    // 3e. Radical arithmetic & rationalization (`sqrt(12) + sqrt(27)`, `6 / sqrt(3)`, `sqrt(8) * sqrt(2)`).
    if extract_radical_op(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "rad_ops".into(),
            title: "Operasi & Rasionalisasi Akar (SVG)".into(),
            subtitle: "Samakan bentuk akar atau rasionalkan penyebut (Spotlight)".into(),
        });
    }

    // 3f. Logarithm laws (`log(4) + log(25)`, `log(200) - log(2)`, `ln(e^5)`).
    if extract_log_law(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "log_laws".into(),
            title: "Sifat Logaritma (SVG)".into(),
            subtitle: "Gabungkan argumen logaritma sebelum dievaluasi (Spotlight)".into(),
        });
    }

    // 3g. Decimal column arithmetic (`12.5 + 3.75`, `10.2 - 4.85`, `2.4 * 1.5`).
    if extract_decimal_binary_pair(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "dec_bersusun".into(),
            title: "Operasi Desimal Bersusun (SVG)".into(),
            subtitle: "Luruskan koma atau geser posisi desimal (Spotlight)".into(),
        });
    }

    // 3h. Common-factor distributive shortcut (`7 * 18 + 7 * 12 = 7 * (18 + 12)`).
    if extract_common_factor_dist(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "dist_factor".into(),
            title: "Faktor Persekutuan / Distributif Balik (SVG)".into(),
            subtitle: "Tarik faktor sama keluar kurung agar ringan dihitung (Spotlight)".into(),
        });
    }

    // 3i. Factorial cancellation & combinatorics (`7! / 5!`, `ncr(10, 3)`, `npr(5, 3)`, `5!`).
    if extract_fact_comb(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "fact_comb".into(),
            title: "Coret Faktorial & Kombinatorika (SVG)".into(),
            subtitle: "Urai faktorial dan coret faktor yang sama (Spotlight)".into(),
        });
    }

    // 3j. Visual percentage & discount/tax proportion bar (`25% * 800`, `200 * (1 - 15%)`, `150 * (1 + 10%)`).
    if extract_percent_op(&cleaned).is_some() {
        methods.push(MethodInfo {
            id: "pct_visual".into(),
            title: "Persentase & Diskon Visual (SVG)".into(),
            subtitle: "Batang proporsi 100% untuk persen, diskon, dan pajak (Spotlight)".into(),
        });
    }

    // 3k. Finite Sigma & Product Series expansion (`\sum_{i=1}^{5} i^2`, `\prod_{k=1}^{5} k`).
    if let Some(ser) = extract_series_expand(&cleaned, env) {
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
    if let Ok(ast) = parse_expr(&cleaned) {
        // Direct square root of positive integer `sqrt(72)`, `\sqrt{144}` -> Visual Prime-Pair Simplification!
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
        // Direct trig call `sin(θ)`, `cos(θ)`, `tan(θ)` -> Visual Unit Circle & Triangle Animation!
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
            let det_inner_mat = if let Expr::Call { name, args } = &ast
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
                    &val,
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
                if let Expr::Literal(ExactValue::Rational(r)) = &ast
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
                if let Expr::Call { name, args } = &ast
                    && matches!(name.as_str(), "gcd" | "egcd" | "lcm")
                    && args.len() == 2
                {
                    let pos_pair = match (args[0].eval(env), args[1].eval(env)) {
                        (
                            Ok(ExactValue::Rational(ra)),
                            Ok(ExactValue::Rational(rb)),
                        ) if ra.denominator().is_one() && rb.denominator().is_one() => {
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
                            subtitle: "Bagi serentak dengan prima untuk cari FPB dan KPK (Spotlight)"
                                .into(),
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
                        &ast,
                        Expr::Unary { expr: inner, .. } if matches!(inner.as_ref(), Expr::Literal(_))
                    );
                if is_standalone_int
                    && let ExactValue::Rational(r) = &val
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
        } else {
            // Pure function of `x` (e.g. `x^3 - 3x^2 + 2`, `sin(2x)`): offer Calculus methods!
            let unbound: Vec<String> = ast
                .referenced_vars()
                .into_iter()
                .filter(|v| !env.contains_key(v) && v != "pi" && v != "e")
                .collect();
            if unbound.len() == 1 && unbound[0] == "x" {
                if is_horner_query(&cleaned) {
                    methods.push(MethodInfo {
                        id: "human_horner".into(),
                        title: "Metode Horner (Pembagian Polinomial)".into(),
                        subtitle: "Turun · Kali · Tambah dalam tabel ringkas + Sisa".into(),
                    });
                }
                if is_pascal_binomial_query(&cleaned) {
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
                if antiderivative_expr(&ast, "x").is_some() {
                    methods.push(MethodInfo {
                        id: "calc_indef_int".into(),
                        title: "Integral tak tentu ∫ f(x) dx".into(),
                        subtitle: "Cari antiturunan F(x) + C".into(),
                    });
                }
            } else if is_pascal_binomial_query(&cleaned) {
                methods.push(MethodInfo {
                    id: "human_pascal".into(),
                    title: "Piramida Segitiga Pascal (Ekspansi Binomial)".into(),
                    subtitle: "Koefisien dari baris ke-n Segitiga Pascal".into(),
                });
            }
        }
        // Prepend deterministic mental-math / algebraic shortcuts while keeping standard methods.
        let mut sc = crate::shortcuts::available_shortcut_methods(&cleaned, &ast, env);
        if !sc.is_empty() {
            sc.append(&mut methods);
            methods = sc;
        }
    }

    methods
}

/// Generates structured step-by-step output for `expression` using the chosen `method_id`.
pub fn generate_steps_by_method(
    expression: &str,
    method_id: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let cleaned = sanitize_latex_decorations(expression);

    if crate::shortcuts::is_shortcut_method_id(method_id) {
        return crate::shortcuts::generate_shortcut_steps(&cleaned, method_id, env);
    }

    match method_id {
        "cond_identity" | "cond_reciprocal_verify" | "cond_branch" => {
            let res = eval_conditional_with_method(expression, method_id, env)?;
            Ok(MethodStepsOutput::StepsList {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                steps: res.steps,
            })
        }
        "ellipsis_series" => {
            let res = eval_ellipsis_series_str(expression, env)?;
            Ok(MethodStepsOutput::StepsList {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                steps: res.steps,
            })
        }
        "human_horner" => {
            let res = eval_horner_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "human_pascal" => {
            let res = eval_pascal_binomial_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "human_abs_distance" => {
            let res = eval_abs_relation_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "human_gauss" => {
            let res = eval_sequence_gauss_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "sma_linear_prog" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_linear_prog_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::LinearProg(visual),
                steps,
            })
        }
        "sma_func_comp_inv" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_func_comp_inv_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::FuncCompInv(visual),
                steps,
            })
        }
        "sma_complex_argand" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_complex_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ComplexArgand(visual),
                steps,
            })
        }
        "sma_prob_bayes_binom" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_prob_bayes_binom_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ProbBayesBinom(visual),
                steps,
            })
        }
        "smp_venn" => {
            let (_, method_title, _, _, summary_latex, visual, steps) = eval_venn_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::VennDiagram(visual),
                steps,
            })
        }
        "smp_geo_transform" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_geo_transform_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::GeoTransform(visual),
                steps,
            })
        }
        "smp_circle_similarity" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_circle_similarity_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::CircleSimilarity(visual),
                steps,
            })
        }
        "elem_ratio_scale" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_ratio_scale_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::RatioScale(visual),
                steps,
            })
        }
        "elem_clock_angle" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_clock_angle_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::ClockAngle(visual),
                steps,
            })
        }
        "elem_pie_chart" => {
            let (_, method_title, _, _, summary_latex, visual, steps) =
                eval_pie_chart_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title,
                summary_latex,
                visual: HumanVisualTrace::PieChart(visual),
                steps,
            })
        }
        "mul_lattice" => {
            if is_lattice_call_expr_str(expression) {
                let (_, method_title, _, _, summary_latex, visual, steps) =
                    eval_lattice_call_str(expression)?;
                Ok(MethodStepsOutput::HumanVisual {
                    method_title,
                    summary_latex,
                    visual: HumanVisualTrace::LatticeMul(visual),
                    steps,
                })
            } else {
                let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(&cleaned) else {
                    return Err(MathError::InvalidStepInput(
                        "Metode Kisi (Lattice) memerlukan perkalian dua bilangan bulat".into(),
                    ));
                };
                let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
                let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
                let (visual, steps) = generate_lattice_mul_trace(&a, &b)?;
                let summary_latex = visual.final_product.clone();
                Ok(MethodStepsOutput::HumanVisual {
                    method_title: "Perkalian Kotak / Metode Kisi (Lattice)".into(),
                    summary_latex,
                    visual: HumanVisualTrace::LatticeMul(visual),
                    steps,
                })
            }
        }
        "human_truth_table" => {
            let res = eval_truth_table_str(expression)?;
            Ok(MethodStepsOutput::HumanVisual {
                method_title: res.method_title,
                summary_latex: res.summary_latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "radix_steps" => {
            let res = eval_radix_expr_str(expression)?;
            Ok(MethodStepsOutput::RadixVisual {
                method_title: format!("{} ({}-Bit)", res.badge, res.bit_width),
                summary_latex: res.latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "radix_convert" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            let int_val = match &val {
                ExactValue::Rational(r) if r.denominator().is_one() => {
                    i64::try_from(r.numerator()).ok()
                }
                _ => None,
            }
            .ok_or_else(|| {
                MathError::InvalidStepInput(
                    "Konversi biner/hex memerlukan hasil bilangan bulat.".to_string(),
                )
            })?;
            let expr_q = if int_val < 0 {
                format!("twos({int_val})")
            } else {
                format!("{int_val} to bin")
            };
            let res = eval_radix_expr_str(&expr_q)?;
            Ok(MethodStepsOutput::RadixVisual {
                method_title: format!("Konversi Basis ({int_val}₁₀ → Biner / Oktal / Hex)"),
                summary_latex: res.latex,
                visual: res.visual,
                steps: res.steps,
            })
        }
        "linear_transpose" => {
            let EquationOutcome::Linear { trace } = solve_equation_str(&cleaned, env)? else {
                return Err(MathError::InvalidStepInput(
                    "Bukan persamaan linear".to_string(),
                ));
            };
            let summary_latex = EquationOutcome::Linear {
                trace: trace.clone(),
            }
            .to_latex();
            if let Some(visual) = build_linear_transpose_visual(&cleaned, env, &trace, &summary_latex) {
                return Ok(MethodStepsOutput::AlgebraVisual {
                    method_title: "Metode Pindah Ruas".into(),
                    summary_latex,
                    visual,
                    steps: trace.steps,
                });
            }
            Ok(MethodStepsOutput::StepsList {
                method_title: "Metode Pindah Ruas".into(),
                summary_latex,
                steps: trace.steps,
            })
        }
        "linear_balance" => generate_linear_balance_steps(&cleaned, env),
        "quad_abc" => {
            let outcome = solve_equation_str(&cleaned, env)?;
            let summary_latex = outcome.to_latex();
            let EquationOutcome::Quadratic {
                variable,
                a,
                b,
                c,
                discriminant,
                steps,
                ..
            } = outcome
            else {
                return Err(MathError::InvalidStepInput(
                    "Bukan persamaan kuadrat".to_string(),
                ));
            };
            let disc_sign = if discriminant.is_zero() {
                0i8
            } else if discriminant.is_negative() {
                -1i8
            } else {
                1i8
            };
            let neg_b = b.checked_neg();
            let two_a = a.checked_mul(&ExactValue::from_int(2))?;
            let formula_sub_latex = format!(
                r"{variable} = \frac{{{} \pm \sqrt{{{}}}}}{{{}}}",
                neg_b.to_latex(),
                discriminant.to_latex(),
                two_a.to_latex()
            );
            let conclude_step = steps.len().saturating_sub(1);
            Ok(MethodStepsOutput::AlgebraVisual {
                method_title: "Rumus ABC (Kuadratik)".into(),
                summary_latex: summary_latex.clone(),
                visual: AlgebraVisualTrace::QuadraticAbc {
                    variable,
                    a_latex: a.to_latex(),
                    b_latex: b.to_latex(),
                    c_latex: c.to_latex(),
                    a_positive: !a.is_negative(),
                    disc_latex: discriminant.to_latex(),
                    disc_sign,
                    formula_sub_latex,
                    solution_latex: summary_latex,
                    conclude_step,
                },
                steps,
            })
        }
        "quad_factor" => generate_quadratic_factor_steps(&cleaned, env),
        "quad_complete" => generate_quadratic_complete_square_steps(&cleaned, env),
        "poly_rational_horner" => generate_polynomial_factor_steps(&cleaned, env),
        "eq_exp_exact" | "eq_log_exact" | "eq_radical_exact" => {
            let outcome = solve_equation_str(&cleaned, env)?;
            let summary_latex = outcome.to_latex();
            let EquationOutcome::ExactRoots { family, steps, .. } = outcome else {
                return Err(MathError::InvalidStepInput(
                    "Bukan persamaan eksponen, logaritma, atau irasional yang didukung".into(),
                ));
            };
            let method_title = match family.as_str() {
                "exp" => "Persamaan Eksponen",
                "log" => "Persamaan Logaritma & Cek Domain",
                "radical" => "Persamaan Irasional & Uji Balik",
                _ => "Penyelesaian Persamaan Eksak",
            };
            Ok(MethodStepsOutput::StepsList {
                method_title: method_title.into(),
                summary_latex,
                steps,
            })
        }
        "eq_trig_periodic" => {
            let outcome = solve_equation_str(&cleaned, env)?;
            let summary_latex = outcome.to_latex();
            match outcome {
                EquationOutcome::Periodic { steps, .. } => Ok(MethodStepsOutput::StepsList {
                    method_title: "Persamaan Trigonometri (Periodik)".into(),
                    summary_latex,
                    steps,
                }),
                EquationOutcome::ExactRoots { family, steps, .. } if family == "trig" => {
                    Ok(MethodStepsOutput::StepsList {
                        method_title: "Persamaan Trigonometri".into(),
                        summary_latex,
                        steps,
                    })
                }
                _ => Err(MathError::InvalidStepInput(
                    "Bukan persamaan trigonometri sudut istimewa".into(),
                )),
            }
        }
        "div_porogapit_int" => {
            let Some((a_s, BinaryOp::Div, b_s)) = extract_integer_binary_pair(&cleaned) else {
                return Err(MathError::InvalidStepInput(
                    "Porogapit memerlukan pembagian dua bilangan bulat".into(),
                ));
            };
            let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
            let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
            let trace = generate_porogapit(&a, &b, 0)?;
            let formatted_quotient = trace.formatted_quotient();
            Ok(MethodStepsOutput::Porogapit {
                method_title: "Porogapit Bulat & Sisa".into(),
                trace,
                formatted_quotient,
            })
        }
        "div_porogapit_dec" => {
            let Some((a_s, BinaryOp::Div, b_s)) = extract_integer_binary_pair(&cleaned) else {
                return Err(MathError::InvalidStepInput(
                    "Porogapit memerlukan pembagian dua bilangan bulat".into(),
                ));
            };
            let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
            let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
            let trace = generate_porogapit(&a, &b, 8)?;
            let formatted_quotient = trace.formatted_quotient();
            Ok(MethodStepsOutput::Porogapit {
                method_title: "Porogapit Desimal".into(),
                trace,
                formatted_quotient,
            })
        }
        "div_fraction_gcd" => generate_fraction_gcd_steps(&cleaned),
        "mul_bersusun" => {
            let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(&cleaned) else {
                return Err(MathError::InvalidStepInput(
                    "Perkalian bersusun memerlukan dua bilangan bulat".into(),
                ));
            };
            let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
            let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
            Ok(MethodStepsOutput::ColumnMul {
                method_title: "Perkalian Bersusun".into(),
                trace: generate_column_multiplication(&a, &b),
            })
        }
        "mul_distributive" => generate_mul_distributive_steps(&cleaned),
        "add_bersusun" => generate_add_bersusun_steps(&cleaned),
        "sub_bersusun" => generate_sub_bersusun_steps(&cleaned),
        "frac_visual_op" => generate_frac_visual_op_steps(&cleaned),
        "sqrt_simplify" => generate_sqrt_simplify_steps(&cleaned, env),
        "exp_laws" => generate_exp_laws_steps(&cleaned),
        "rad_ops" => generate_rad_ops_steps(&cleaned, env),
        "log_laws" => generate_log_laws_steps(&cleaned, env),
        "dec_bersusun" => generate_dec_bersusun_steps(&cleaned, env),
        "dist_factor" => generate_dist_factor_steps(&cleaned),
        "fact_comb" => generate_fact_comb_steps(&cleaned, env),
        "pct_visual" => generate_pct_visual_steps(&cleaned),
        "nt_sengkedan" => generate_nt_sengkedan_steps(&cleaned, env),
        "series_expand" => generate_series_expand_steps(&cleaned, env),
        "calc_diff1" => {
            let var = match parse_calculus_query(&cleaned) {
                Some(CalculusQuery::Derivative { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_derivative_steps(&cleaned, &var, 1)
        }
        "calc_diff2" => {
            let var = match parse_calculus_query(&cleaned) {
                Some(CalculusQuery::Derivative { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_derivative_steps(&cleaned, &var, 2)
        }
        "calc_stationary" => generate_stationary_points_steps(&cleaned, "x", env),
        "calc_indef_int" => {
            let var = match parse_calculus_query(&cleaned) {
                Some(CalculusQuery::IndefiniteIntegral { var, .. }) => var,
                _ => "x".to_string(),
            };
            generate_indefinite_integral_steps(&cleaned, &var)
        }
        "calc_def_int_exact" => generate_definite_integral_steps(&cleaned, env, false),
        "calc_def_int_num" => generate_definite_integral_steps(&cleaned, env, true),
        "calc_limit" => generate_limit_steps(&cleaned, env),
        "ineq_solve" => generate_inequality_steps(&cleaned, env),
        "sys_elimination" => generate_elimination_steps(&cleaned, env),
        "sys_substitution" => generate_substitution_steps(&cleaned, env),
        "sys_mixed" => generate_mixed_steps(&cleaned, env),
        "sys_cramer" => generate_cramer_steps(&cleaned, env),
        "sys_gauss_jordan" => generate_gauss_jordan_system_steps(&cleaned, env),
        "mat_det_formula" => generate_matrix_det_steps(&cleaned, env),
        "mat_inv_adjoin" => generate_matrix_adjoin_inv_steps(&cleaned, env),
        "mat_rref" => {
            let val = eval_matrix_target(&parse_expr(&cleaned)?, env)?;
            generate_matrix_rref_steps(&val)
        }
        "mat_eigen" => {
            let val = eval_matrix_target(&parse_expr(&cleaned)?, env)?;
            generate_eigen_steps(&val)
        }
        "mat_lu" => {
            let val = eval_matrix_target(&parse_expr(&cleaned)?, env)?;
            generate_lu_steps(&val)
        }
        "mat_svd" => {
            let val = eval_matrix_target(&parse_expr(&cleaned)?, env)?;
            generate_svd_steps(&val)
        }
        "mat_gram_schmidt" => {
            let val = eval_matrix_target(&parse_expr(&cleaned)?, env)?;
            generate_gram_schmidt_steps(&val)
        }
        "conic_analysis" => {
            let analysis = analyze_conic_str(&cleaned)?;
            Ok(MethodStepsOutput::StepsList {
                method_title: analysis.method_title,
                summary_latex: analysis.summary_latex,
                steps: analysis.steps,
            })
        }
        "calc_partial" => {
            let Some(CalculusQuery::PartialDerivative { var, body }) =
                parse_calculus_query(&cleaned)
            else {
                return Err(MathError::InvalidStepInput(
                    "Bukan notasi turunan parsial yang dikenali".into(),
                ));
            };
            generate_partial_derivative_steps(&var, &body)
        }
        "calc_gradient" => {
            let Some(CalculusQuery::Gradient { body }) = parse_calculus_query(&cleaned) else {
                return Err(MathError::InvalidStepInput(
                    "Bukan notasi vektor gradien yang dikenali".into(),
                ));
            };
            generate_gradient_steps(&body)
        }
        "ode_rk4" => generate_ode_rk4_steps(&cleaned, env),
        "eq_newton_raphson" => generate_newton_raphson_steps(&cleaned, env),
        "trig_unit_circle" => generate_trig_visual_steps(&cleaned, env),
        "nt_prime_factor" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            let ExactValue::Rational(r) = val else {
                return Err(MathError::InvalidStepInput(
                    "Faktorisasi prima memerlukan bilangan bulat ≥ 2".into(),
                ));
            };
            if !r.denominator().is_one() {
                return Err(MathError::InvalidStepInput(
                    "Faktorisasi prima memerlukan bilangan bulat ≥ 2".into(),
                ));
            }
            let n = u64::try_from(r.numerator().clone()).map_err(|_| {
                MathError::InvalidStepInput("Bilangan terlalu besar atau negatif".into())
            })?;
            generate_prime_factor_steps(n)
        }
        "nt_egcd" => {
            let ast = parse_expr(&cleaned)?;
            let Expr::Call { name, args } = ast else {
                return Err(MathError::InvalidStepInput(
                    "Euclid diperluas memerlukan format gcd(a, b)".into(),
                ));
            };
            if !matches!(name.as_str(), "gcd" | "egcd") || args.len() != 2 {
                return Err(MathError::InvalidStepInput(
                    "Euclid diperluas memerlukan format gcd(a, b)".into(),
                ));
            }
            let to_int = |e: &Expr| -> Result<i128, MathError> {
                if let ExactValue::Rational(r) = e.eval(env)?
                    && r.denominator().is_one()
                    && let Ok(n) = i128::try_from(r.numerator().clone())
                {
                    return Ok(n);
                }
                Err(MathError::InvalidStepInput(
                    "Argumen gcd harus bilangan bulat".into(),
                ))
            };
            let a = to_int(&args[0])?;
            let b = to_int(&args[1])?;
            generate_egcd_steps(a, b)
        }
        other if other.starts_with("iso_") => {
            let var = &other["iso_".len()..];
            generate_isolate_var_steps(&cleaned, var, env)
        }
        "expr_kabataku" => generate_kabataku_steps(&cleaned, env),
        _ => Err(MathError::InvalidStepInput(format!(
            "Metode tidak dikenal: `{method_id}`"
        ))),
    }
}
