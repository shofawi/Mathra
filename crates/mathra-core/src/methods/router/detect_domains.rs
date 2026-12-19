//! Early prefix/school detectors and structured domain detectors
//! (calculus queries, inequalities, ODEs, systems, equations, and conics).

use std::collections::BTreeMap;

use crate::calculus::{CalculusQuery, antiderivative_expr, parse_calculus_query};
use crate::conditional::{available_conditional_methods, is_conditional_str};
use crate::conic::{is_conic_candidate_str, is_conic_equation_str};
use crate::elementary::{
    is_clock_angle_expr_str, is_lattice_call_expr_str, is_pie_chart_expr_str,
    is_ratio_scale_expr_str,
};
use crate::ellipsis_series::is_ellipsis_series_str;
use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::exact::ExactValue;
use crate::expr::parse_expr;
use crate::human_methods::{
    is_abs_relation_str, is_explicit_horner_str, is_sequence_query_str, is_truth_table_str,
};
use crate::inequality::is_inequality_str;
use crate::junior_high::{
    is_circle_similarity_expr_str, is_geo_transform_expr_str, is_venn_expr_str,
};
use crate::ode_num::is_ode_str;
use crate::piecewise::is_piecewise_str;
use crate::proof::is_proof_str;
use crate::radix::is_radix_expr_str;
use crate::senior_high::{
    is_complex_expr_str, is_func_comp_inv_expr_str, is_linear_prog_expr_str,
    is_prob_bayes_binom_expr_str,
};
use crate::system::{LinearSystem, is_system_str};

use super::super::MethodInfo;

pub(super) fn detect_early_prefix_methods(
    expression: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<Vec<MethodInfo>> {
    if is_proof_str(expression) {
        return Some(vec![MethodInfo {
            id: "proof_identity".into(),
            title: "Pembuktian Identitas (Aljabar & Trigonometri)".into(),
            subtitle: "Uji penyangkal otomatis, lalu buktikan kesamaan kedua ruas secara eksak".into(),
        }]);
    }
    if is_piecewise_str(expression) {
        return Some(vec![MethodInfo {
            id: "piecewise_analysis".into(),
            title: "Analisis Fungsi Sebagian (Piecewise)".into(),
            subtitle: "Cek tumpang tindih domain, evaluasi titik, dan kontinuitas tiap batas".into(),
        }]);
    }
    if is_conditional_str(expression) {
        return Some(available_conditional_methods(expression, env));
    }
    if is_ellipsis_series_str(expression) {
        return Some(vec![MethodInfo {
            id: "ellipsis_series".into(),
            title: "Jumlah Deret Berpola (Elipsis ...)".into(),
            subtitle: "Deteksi otomatis deret Gauss aritmetika, geometri, atau teleskopik".into(),
        }]);
    }
    if is_linear_prog_expr_str(expression) {
        return Some(vec![
            MethodInfo {
                id: "sma_linear_prog".into(),
                title: "Uji Titik Pojok (Program Linear 2 Variabel)".into(),
                subtitle: "Cari semua titik pojok daerah layak secara eksak lalu uji ke fungsi tujuan".into(),
            },
            MethodInfo {
                id: "sma_linear_prog_selidik".into(),
                title: "Garis Selidik (Program Linear 2 Variabel)".into(),
                subtitle: "Geser garis selidik ax + by = k sampai menyentuh titik optimum".into(),
            },
        ]);
    }
    if is_func_comp_inv_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "sma_func_comp_inv".into(),
            title: "Fungsi Komposisi & Fungsi Invers (SMA)".into(),
            subtitle: "Substitusi (f ∘ g)(x), pembanding (g ∘ f)(x), dan cerminan invers y = x".into(),
        }]);
    }
    if is_complex_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "sma_complex_argand".into(),
            title: "Bilangan Kompleks & Bidang Argand (SMA/Kuliah)".into(),
            subtitle: "Bentuk Kartesius, konjugat, modulus, argumen, polar, dan Euler".into(),
        }]);
    }
    if is_prob_bayes_binom_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "sma_prob_bayes_binom".into(),
            title: "Peluang Binomial & Pohon Teorema Bayes".into(),
            subtitle: "Grafik batang distribusi Binomial atau pohon peluang bersyarat eksak".into(),
        }]);
    }
    if is_venn_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "smp_venn".into(),
            title: "Himpunan & Diagram Venn (SMP)".into(),
            subtitle: "Irisan, gabungan, selisih, komplemen, dan aturan inklusi-eksklusi".into(),
        }]);
    }
    if is_geo_transform_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "smp_geo_transform".into(),
            title: "Transformasi Geometri 2D (Kartesius)".into(),
            subtitle: "Translasi, refleksi, rotasi, dan dilatasi dengan grafik titik asal-bayangan".into(),
        }]);
    }
    if is_circle_similarity_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "smp_circle_similarity".into(),
            title: "Sudut Lingkaran & Kesebangunan (SMP)".into(),
            subtitle: "Teorema sudut pusat-keliling dan perbandingan sisi/luas segitiga sebangun".into(),
        }]);
    }
    if is_ratio_scale_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "elem_ratio_scale".into(),
            title: "Perbandingan & Skala Peta (Visual SD)".into(),
            subtitle: "Kali silang (senilai), kali sejajar (berbalik), & segitiga JP-S-JS".into(),
        }]);
    }
    if is_clock_angle_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "elem_clock_angle".into(),
            title: "Sudut Jam Analog (SVG Interaktif)".into(),
            subtitle: "Jarum jam 30°/jam + 0.5°/menit, jarum menit 6°/menit, sudut terkecil & refleks".into(),
        }]);
    }
    if is_pie_chart_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "elem_pie_chart".into(),
            title: "Diagram Lingkaran SD (Persen & 360°)".into(),
            subtitle: "Ubah tiap kategori menjadi pecahan, persentase 100%, & sudut pusat 360°".into(),
        }]);
    }
    if is_lattice_call_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "mul_lattice".into(),
            title: "Perkalian Kotak / Metode Kisi (Lattice SVG)".into(),
            subtitle: "Belah kotak diagonal puluhan-satuan lalu jumlahkan per jalur miring".into(),
        }]);
    }
    if is_truth_table_str(expression) {
        return Some(vec![MethodInfo {
            id: "human_truth_table".into(),
            title: "Tabel Kebenaran & Logika Proposisi".into(),
            subtitle: "Evaluasi semua kombinasi Benar/Salah & cek Tautologi/De Morgan".into(),
        }]);
    }
    if is_abs_relation_str(expression) {
        return Some(vec![MethodInfo {
            id: "human_abs_distance".into(),
            title: "Busur Jarak Garis Bilangan (Nilai Mutlak)".into(),
            subtitle: "Pusat jangkar c lalu melangkah ±d ke kiri & kanan".into(),
        }]);
    }
    if is_sequence_query_str(expression) {
        return Some(vec![MethodInfo {
            id: "human_gauss".into(),
            title: "Pasangan Gauss & Tangga Lompatan (Barisan/Deret)".into(),
            subtitle: "Cari Uₙ, Sₙ, dan busur pasangan ujung kiri-kanan".into(),
        }]);
    }
    if is_explicit_horner_str(expression) {
        return Some(vec![MethodInfo {
            id: "human_horner".into(),
            title: "Tabel Horner (Pembagian Polinomial)".into(),
            subtitle: "Turun · Kali · Tambah dalam 1 tabel ringkas + Sisa".into(),
        }]);
    }
    if is_radix_expr_str(expression) {
        return Some(vec![MethodInfo {
            id: "radix_steps".into(),
            title: "Konversi Basis & Tabel Bit (Biner/Hex/Oktal)".into(),
            subtitle: "Tabel bagi-2 bersusun, pita pangkat dua, nibble hex & kolom bitwise".into(),
        }]);
    }
    None
}

pub(super) fn detect_structured_domain_methods(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<Vec<MethodInfo>> {
    let mut methods = Vec::new();

    // 0a. Explicit calculus notation (`\frac{d}{dx}`, `\int`, `\lim`).
    if let Some(cq) = parse_calculus_query(cleaned) {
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
        return Some(methods);
    }

    // 0b. Linear & Quadratic Inequalities (`<`, `>`, `<=`, `>=`).
    if is_inequality_str(cleaned) {
        methods.push(MethodInfo {
            id: "ineq_solve".into(),
            title: "Selesaikan pertidaksamaan".into(),
            subtitle: "Uji tanda selang & balik tanda saat bagi negatif".into(),
        });
        return Some(methods);
    }

    // 0c. First-order ODE (`y' = f(x, y)`).
    if is_ode_str(cleaned) {
        methods.push(MethodInfo {
            id: "ode_rk4".into(),
            title: "Runge-Kutta Orde 4 (RK4)".into(),
            subtitle: "Integrasi numerik persamaan diferensial biasa orde 1".into(),
        });
        return Some(methods);
    }

    // 0. Multi-equation linear systems (`;`) -> SPLDV & SPLTV.
    if is_system_str(cleaned) {
        if let Ok(sys) = LinearSystem::parse(cleaned, env) {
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
        return Some(methods);
    }

    // 1. Equations (`=`) -> Conic sections, Linear, Quadratic, Polynomial, Transcendental, or LinearRelation.
    if is_equation_str(cleaned) {
        if is_conic_equation_str(cleaned) {
            methods.push(MethodInfo {
                id: "conic_analysis".into(),
                title: "Analisis Irisan Kerucut".into(),
                subtitle: "Ubah ke bentuk baku dan cari pusat, fokus, puncak, serta asimtot/direktriks".into(),
            });
            return Some(methods);
        }
        if let Ok(outcome) = solve_equation_str(cleaned, env) {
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
        if is_conic_candidate_str(cleaned) {
            methods.push(MethodInfo {
                id: "conic_analysis".into(),
                title: "Analisis Irisan Kerucut".into(),
                subtitle: "Ubah ke bentuk baku parabola dan cari puncak, fokus, serta direktriks".into(),
            });
        }
        return Some(methods);
    }

    None
}
