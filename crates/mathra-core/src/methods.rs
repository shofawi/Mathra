use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::base::{Abs, Gcd, UnsignedAbs};
use dashu::integer::IBig;
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::{
    CalculusQuery, IntegralVisualTrace, antiderivative_expr, generate_definite_integral_steps,
    generate_derivative_steps, generate_indefinite_integral_steps, generate_limit_steps,
    generate_stationary_points_steps, parse_calculus_query,
};
use crate::elementary::{
    eval_clock_angle_str, eval_lattice_call_str, eval_pie_chart_str, eval_ratio_scale_str,
    generate_lattice_mul_trace, is_clock_angle_expr_str, is_lattice_call_expr_str,
    is_pie_chart_expr_str, is_ratio_scale_expr_str,
};
use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, ExponentLawPattern, Expr, FactCombPattern, LogLawPattern, PercentOpKind,
    RadicalOpPattern, current_angle_unit, extract_common_factor_dist, extract_decimal_binary_pair,
    extract_exponent_law, extract_fact_comb, extract_fraction_binary_pair,
    extract_integer_binary_pair, extract_log_law, extract_percent_op, extract_radical_op,
    extract_series_expand, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
    split_top_level_equation, try_eval_exact_special_call,
};
use crate::human_methods::{
    HumanVisualTrace, eval_abs_relation_str, eval_horner_str, eval_pascal_binomial_str,
    eval_sequence_gauss_str, eval_truth_table_str, is_abs_relation_str, is_explicit_horner_str,
    is_horner_query, is_pascal_binomial_query, is_sequence_query_str, is_truth_table_str,
};
use crate::inequality::{InequalityVisualTrace, generate_inequality_steps, is_inequality_str};
use crate::junior_high::{
    eval_circle_similarity_str, eval_geo_transform_str, eval_venn_str,
    is_circle_similarity_expr_str, is_geo_transform_expr_str, is_venn_expr_str,
};
use crate::linalg::{
    generate_eigen_steps, generate_gram_schmidt_steps, generate_lu_steps, generate_svd_steps,
};
use crate::number_theory::{
    generate_egcd_steps, generate_prime_factor_steps, prime_factorize_u64,
};
use crate::ode_num::{generate_newton_raphson_steps, generate_ode_rk4_steps, is_ode_str};
use crate::radix::{RadixVisualTrace, eval_radix_expr_str, is_radix_expr_str};
use crate::senior_high::{
    eval_complex_str, eval_func_comp_inv_str, eval_linear_prog_str, eval_prob_bayes_binom_str,
    is_complex_expr_str, is_func_comp_inv_expr_str, is_linear_prog_expr_str,
    is_prob_bayes_binom_expr_str,
};
use crate::steps::{
    ColumnMulTrace, LinearSolution, LinearStep, LinearStepKind, PorogapitTrace,
    generate_column_multiplication, generate_porogapit,
};
use crate::system::{
    LinearSystem, generate_cramer_steps, generate_elimination_steps,
    generate_gauss_jordan_system_steps, generate_isolate_var_steps, generate_matrix_rref_steps,
    generate_mixed_steps, generate_substitution_steps, is_system_str,
};

/// Metadata describing one auto-detected solving method available for a board card.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MethodInfo {
    pub id: String,
    pub title: String,
    pub subtitle: String,
}

/// Structured visual animation trace for Matrix 2×2 & 3×3 determinant (Sarrus) and 2×2 Adjoin inverse.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum MatrixVisualTrace {
    Det2x2 {
        cells_latex: [[String; 2]; 2],
        ad_latex: String,
        bc_latex: String,
        det_latex: String,
    },
    Det3x3Sarrus {
        cells_latex: [[String; 3]; 3],
        pos_products_latex: [String; 3],
        pos_sum_latex: String,
        neg_products_latex: [String; 3],
        neg_sum_latex: String,
        det_latex: String,
    },
    Inv2x2Adjoin {
        orig_latex: [[String; 2]; 2],
        adj_latex: [[String; 2]; 2],
        inv_latex: Option<[[String; 2]; 2]>,
        ad_latex: String,
        bc_latex: String,
        det_latex: String,
        singular: bool,
    },
}

/// One focused reduction step in the animated KABATAKU visual workbench.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct KabatakuFrame {
    pub step_idx: usize,
    /// Active priority ribbon bucket: `"paren" | "pow" | "mul_div" | "add_sub"`.
    pub priority: String,
    pub op_label: String,
    pub highlighted_expr_latex: String,
    pub focus_before_latex: String,
    pub focus_after_latex: String,
    pub after_expr_latex: String,
}

/// One branching split in the animated Prime Factor Tree (Pohon Faktor) SVG.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct FactorTreeSplit {
    pub step_idx: usize,
    pub parent: String,
    pub prime_leaf: String,
    pub quotient: String,
    pub quotient_is_prime: bool,
}

/// One variable column-replacement frame in Aturan Cramer (`D_x`, `D_y`, `D_z`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CramerVarFrame {
    pub var: String,
    pub col_idx: usize,
    pub det_step_idx: usize,
    pub val_step_idx: usize,
    pub replaced_cells: Vec<Vec<String>>,
    pub dk_latex: String,
    pub val_latex: String,
}

/// One step snapshot of the Gauss-Jordan (OBE) matrix with pivot & active row highlights.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ObeFrame {
    pub step_idx: usize,
    pub op_label: String,
    pub op_latex: String,
    pub cells: Vec<Vec<String>>,
    pub pivot_cell: Option<(usize, usize)>,
    pub active_row: Option<usize>,
    pub swap_row: Option<usize>,
}

/// One division rung `dividend = quotient * divisor + remainder` in the Extended Euclidean Ladder.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct EuclidRung {
    pub step_idx: usize,
    pub dividend: String,
    pub divisor: String,
    pub quotient: String,
    pub remainder: String,
    pub is_zero_rem: bool,
}

/// One symmetric operation applied to both pans of the Balance Scale (`linear_balance`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BalanceAction {
    pub step_idx: usize,
    pub op_latex: String,
    pub left_after_latex: String,
    pub right_after_latex: String,
}

/// Structured visual animation trace for SPLDV, Linear Transposition/Balance, Quadratic Factoring/ABC/Completing Square,
/// KABATAKU, Factor Tree, Area Model Multiplication, and Fraction GCD.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
pub enum AlgebraVisualTrace {
    SpldvElimination {
        var_u: String,
        var_v: String,
        eq1_latex: String,
        eq2_latex: String,
        mult1_latex: String,
        mult2_latex: String,
        scaled_eq1_latex: String,
        scaled_eq2_latex: String,
        elim_op: String,
        cancelled_var: String,
        reduced_u_latex: String,
        u_val_latex: String,
        second_stage_label: String,
        second_stage_eq_latex: String,
        v_val_latex: String,
        solution_latex: String,
        is_mixed: bool,
    },
    SpldvSubstitution {
        var_u: String,
        var_v: String,
        eq1_latex: String,
        eq2_latex: String,
        src_eq_num: usize,
        dst_eq_num: usize,
        isolated_u_latex: String,
        substituted_eq_latex: String,
        reduced_v_latex: String,
        v_val_latex: String,
        u_val_latex: String,
        solution_latex: String,
    },
    LinearTranspose {
        variable: String,
        init_lhs_latex: String,
        init_rhs_latex: String,
        moved_var_from_latex: Option<String>,
        moved_var_to_latex: Option<String>,
        move_var_step: Option<usize>,
        moved_const_from_latex: Option<String>,
        moved_const_to_latex: Option<String>,
        move_const_step: Option<usize>,
        combined_lhs_latex: String,
        combined_rhs_latex: String,
        combine_step: usize,
        coeff_latex: String,
        rhs_num_latex: String,
        needs_div: bool,
        div_step: Option<usize>,
        solution_latex: String,
        conclude_step: usize,
    },
    QuadraticFactor {
        variable: String,
        standard_lhs_latex: String,
        a_latex: String,
        b_latex: String,
        c_latex: String,
        ac_latex: String,
        p_latex: String,
        q_latex: String,
        factored_lhs_latex: String,
        root1_latex: String,
        root2_latex: String,
        double_root: bool,
        solution_latex: String,
    },
    Kabataku {
        initial_expr_latex: String,
        frames: Vec<KabatakuFrame>,
        final_latex: String,
        conclude_step: usize,
        #[serde(default)]
        is_exact: bool,
    },
    FactorTree {
        n_str: String,
        is_prime: bool,
        splits: Vec<FactorTreeSplit>,
        factor_groups: Vec<(String, u32)>,
        factorization_latex: String,
        conclude_step: usize,
    },
    AreaModelMul {
        a_str: String,
        b_str: String,
        row_parts: Vec<String>,
        col_parts: Vec<String>,
        cells: Vec<Vec<(String, String)>>,
        sum_terms: Vec<String>,
        total_str: String,
        conclude_step: usize,
    },
    CompletingSquareArea {
        variable: String,
        init_lhs_latex: String,
        neg_c_over_a_latex: String,
        half_p_latex: String,
        half_p_abs_latex: String,
        half_p_negative: bool,
        has_wings: bool,
        corner_sq_latex: String,
        binom_latex: String,
        rhs_sq_latex: String,
        sqrt_rhs_latex: Option<String>,
        no_real_roots: bool,
        solution_latex: String,
        conclude_step: usize,
    },
    QuadraticAbc {
        variable: String,
        a_latex: String,
        b_latex: String,
        c_latex: String,
        a_positive: bool,
        disc_latex: String,
        /// `1` if `D > 0` (2 real roots), `0` if `D == 0` (double root), `-1` if `D < 0` (no real roots).
        disc_sign: i8,
        formula_sub_latex: String,
        solution_latex: String,
        conclude_step: usize,
    },
    LinearBalance {
        variable: String,
        init_lhs_latex: String,
        init_rhs_latex: String,
        actions: Vec<BalanceAction>,
        solution_latex: String,
        conclude_step: usize,
    },
    FractionGcd {
        orig_num: String,
        orig_den: String,
        gcd_str: String,
        red_num: String,
        red_den: String,
        result_latex: String,
        /// Optional proportion `0.0 < ratio <= 1.0` for equivalent fraction bar visualization.
        bar_ratio: Option<f64>,
        orig_bar_parts: Option<(usize, usize)>,
        red_bar_parts: Option<(usize, usize)>,
        conclude_step: usize,
    },
    CramerColumns {
        vars: Vec<String>,
        coeff_cells: Vec<Vec<String>>,
        rhs_col: Vec<String>,
        d_latex: String,
        singular: bool,
        var_frames: Vec<CramerVarFrame>,
        solution_latex: String,
        conclude_step: usize,
    },
    ObePivot {
        is_augmented: bool,
        vars: Vec<String>,
        frames: Vec<ObeFrame>,
        summary_latex: String,
        conclude_step: usize,
    },
    EuclidLadder {
        a_str: String,
        b_str: String,
        gcd_str: String,
        x_str: String,
        y_str: String,
        rungs: Vec<EuclidRung>,
        bezout_latex: String,
        conclude_step: usize,
    },
}

/// Structured output returned when generating step-by-step explanations with a specific method.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum MethodStepsOutput {
    StepsList {
        method_title: String,
        summary_latex: String,
        steps: Vec<LinearStep>,
    },
    Porogapit {
        method_title: String,
        trace: PorogapitTrace,
        formatted_quotient: String,
    },
    ColumnMul {
        method_title: String,
        trace: ColumnMulTrace,
    },
    TrigVisual {
        method_title: String,
        func_name: String,
        angle_deg: f64,
        angle_rad: f64,
        angle_label: String,
        sin_latex: String,
        cos_latex: String,
        tan_latex: String,
        result_latex: String,
        result_display: String,
        explanation: String,
        steps: Vec<LinearStep>,
    },
    IntegralVisual {
        method_title: String,
        summary_latex: String,
        visual: IntegralVisualTrace,
        steps: Vec<LinearStep>,
    },
    InequalityVisual {
        method_title: String,
        summary_latex: String,
        visual: InequalityVisualTrace,
        steps: Vec<LinearStep>,
    },
    MatrixVisual {
        method_title: String,
        summary_latex: String,
        visual: MatrixVisualTrace,
        steps: Vec<LinearStep>,
    },
    AlgebraVisual {
        method_title: String,
        summary_latex: String,
        visual: AlgebraVisualTrace,
        steps: Vec<LinearStep>,
    },
    RadixVisual {
        method_title: String,
        summary_latex: String,
        visual: RadixVisualTrace,
        steps: Vec<LinearStep>,
    },
    HumanVisual {
        method_title: String,
        summary_latex: String,
        visual: HumanVisualTrace,
        steps: Vec<LinearStep>,
    },
}

/// Inspects an expression/equation and returns all mathematically valid solving methods
/// ordered from most intuitive to most general.
#[must_use]
pub fn available_methods(expression: &str, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    if has_unfilled_placeholder(expression) {
        return Vec::new();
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

    // 1. Equations (`=`) -> Linear, Quadratic, or 2-variable linear relation.
    if is_equation_str(&cleaned) {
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
                EquationOutcome::TruthCheck { .. } => {}
            }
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

    match method_id {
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
        "add_bersusun" => {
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
        "sub_bersusun" => {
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
        "frac_visual_op" => {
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
        "sqrt_simplify" => {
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
        "exp_laws" => {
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
        "rad_ops" => {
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
        "log_laws" => {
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
        "dec_bersusun" => {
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
        "dist_factor" => {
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
        "fact_comb" => {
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
        "pct_visual" => {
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
        "nt_sengkedan" => {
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
        "series_expand" => {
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

fn fmt_clean_deg(deg: f64) -> String {
    let r = deg.round();
    if (deg - r).abs() < 1e-6 {
        format!("{}°", r as i64)
    } else {
        let s = format!("{deg:.2}");
        format!("{}°", s.trim_end_matches('0').trim_end_matches('.'))
    }
}

fn generate_trig_visual_steps(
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

fn generate_linear_balance_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Linear { trace } = outcome else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan linear".into(),
        ));
    };

    let mut steps = Vec::new();
    for st in &trace.steps {
        let desc = match st.kind {
            LinearStepKind::Initial => "Persamaan awal (kedua ruas setara)".to_string(),
            LinearStepKind::MoveVariableTerm => format!(
                "Kurangkan suku variabel `{}` yang sama pada kedua ruas",
                trace.variable
            ),
            LinearStepKind::MoveConstantTerm => {
                "Kurangkan konstanta ruas kiri pada kedua ruas secara setara".to_string()
            }
            LinearStepKind::CombineLikeTerms => "Sederhanakan kedua ruas".to_string(),
            LinearStepKind::DivideByCoefficient => st.description.clone(),
            LinearStepKind::Conclude => match &trace.solution {
                LinearSolution::Unique(_) => "Nilai variabel akhir eksak".to_string(),
                _ => st.description.clone(),
            },
        };
        steps.push(LinearStep {
            kind: st.kind,
            description: desc,
            left_latex: st.left_latex.clone(),
            right_latex: st.right_latex.clone(),
            sub_steps: Vec::new(),
        });
    }

    let conclude_step = steps.len().saturating_sub(1);
    if let Some(visual) = build_linear_balance_visual(cleaned, env, &trace, &steps, &summary_latex, conclude_step) {
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Kesetaraan Kedua Ruas".into(),
            summary_latex,
            visual,
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Kesetaraan Kedua Ruas".into(),
        summary_latex,
        steps,
    })
}

fn build_linear_balance_visual(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
    trace: &crate::steps::LinearEquationTrace,
    steps: &[LinearStep],
    summary_latex: &str,
    conclude_step: usize,
) -> Option<AlgebraVisualTrace> {
    if !matches!(trace.solution, LinearSolution::Unique(_)) {
        return None;
    }
    let (lhs_s, rhs_s) = split_top_level_equation(cleaned)?;
    let lhs_ast = parse_expr(lhs_s.trim()).ok()?;
    let rhs_ast = parse_expr(rhs_s.trim()).ok()?;
    let mut env0 = env.clone();
    env0.insert(trace.variable.clone(), ExactValue::zero());
    let mut env1 = env.clone();
    env1.insert(trace.variable.clone(), ExactValue::one());
    let (ExactValue::Rational(b), ExactValue::Rational(lhs1)) =
        (lhs_ast.eval(&env0).ok()?, lhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let (ExactValue::Rational(d), ExactValue::Rational(rhs1)) =
        (rhs_ast.eval(&env0).ok()?, rhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let a = lhs1 - &b;
    let c = rhs1 - &d;
    let coeff = &a - &c;
    if coeff.is_zero() {
        return None;
    }

    let init_step = steps.first()?;
    let mut actions = Vec::new();
    for (idx, st) in steps.iter().enumerate() {
        let op_latex = match st.kind {
            LinearStepKind::MoveVariableTerm if !c.is_zero() => {
                Some(fmt_signed_var_term(&(-c.clone()), &trace.variable))
            }
            LinearStepKind::MoveConstantTerm if !b.is_zero() => {
                Some(fmt_signed_const(&(-b.clone())))
            }
            LinearStepKind::DivideByCoefficient if coeff != RBig::ONE => {
                Some(format!(r"\div {}", ExactValue::Rational(coeff.clone()).to_latex()))
            }
            _ => None,
        };
        if let Some(op) = op_latex {
            actions.push(BalanceAction {
                step_idx: idx,
                op_latex: op,
                left_after_latex: st.left_latex.clone(),
                right_after_latex: st.right_latex.clone(),
            });
        }
    }

    Some(AlgebraVisualTrace::LinearBalance {
        variable: trace.variable.clone(),
        init_lhs_latex: init_step.left_latex.clone(),
        init_rhs_latex: init_step.right_latex.clone(),
        actions,
        solution_latex: summary_latex.to_string(),
        conclude_step,
    })
}

fn generate_quadratic_factor_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Quadratic {
        variable,
        a,
        b,
        c,
        roots,
        ..
    } = outcome
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan kuadrat".into(),
        ));
    };

    if roots.is_empty() || !roots.iter().all(|r| matches!(r, ExactValue::Rational(_))) {
        return Err(MathError::InvalidStepInput(
            "Persamaan ini tidak memiliki faktor rasional; gunakan Rumus ABC atau Melengkapkan Kuadrat".into(),
        ));
    }

    let r1 = &roots[0];
    let r2 = if roots.len() > 1 { &roots[1] } else { &roots[0] };
    let fmt_factor = |r: &ExactValue| -> String {
        if r.is_zero() {
            variable.clone()
        } else if r.is_negative() {
            format!(r"\left({variable} + {}\right)", r.abs().to_latex())
        } else {
            format!(r"\left({variable} - {}\right)", r.to_latex())
        }
    };

    let lead = if a == ExactValue::one() {
        String::new()
    } else if a == ExactValue::from_int(-1) {
        "-".to_string()
    } else {
        a.to_latex()
    };

    let standard_lhs = fmt_quad_standard_lhs(&a, &b, &c, &variable);
    let ac = a.checked_mul(&c)?;
    let neg_a = a.checked_neg();
    let p_val = neg_a.checked_mul(r1)?;
    let q_val = neg_a.checked_mul(r2)?;

    let factored = if r1 == r2 {
        format!("{lead}{}^2", fmt_factor(r1))
    } else {
        format!("{lead}{}{}", fmt_factor(r1), fmt_factor(r2))
    };

    let fmt_val_paren = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let fmt_int_lin_term = |coeff: &IBig, v: &str, is_first: bool| -> String {
        if coeff.is_zero() {
            return String::new();
        }
        let neg = *coeff < IBig::ZERO;
        let abs_c = coeff.unsigned_abs();
        let mag = if abs_c.is_one() {
            v.to_string()
        } else {
            format!("{abs_c}{v}")
        };
        if is_first {
            if neg { format!("-{mag}") } else { mag }
        } else if neg {
            format!(" - {mag}")
        } else {
            format!(" + {mag}")
        }
    };
    let fmt_int_const_term = |val: &IBig| -> String {
        if val.is_zero() {
            String::new()
        } else if *val < IBig::ZERO {
            format!(" - {}", val.unsigned_abs())
        } else {
            format!(" + {val}")
        }
    };
    let fmt_int_binom = |m: &IBig, k: &IBig, v: &str| -> String {
        format!(
            r"\left({}{}\right)",
            fmt_int_lin_term(m, v, true),
            fmt_int_const_term(k)
        )
    };

    let mut pq_subs = Vec::new();
    if a != ExactValue::one() {
        pq_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung hasil kali $a \\cdot c$",
            format!(r"a \cdot c = {} \cdot {} = {}", fmt_val_paren(&a), fmt_val_paren(&c), ac.to_latex()),
            format!(r"a \cdot c = {} \cdot {} = {}", fmt_val_paren(&a), fmt_val_paren(&c), ac.to_latex()),
        ));
    }
    pq_subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        "Periksa jumlah $p + q$ cocok dengan $b$",
        format!("{} + {} = {}", p_val.to_latex(), fmt_val_paren(&q_val), b.to_latex()),
        format!("{} + {} = {}", p_val.to_latex(), fmt_val_paren(&q_val), b.to_latex()),
    ));
    pq_subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        "Periksa hasil kali $p \\cdot q$ cocok dengan $ac$",
        format!(r"{} \cdot {} = {}", fmt_val_paren(&p_val), fmt_val_paren(&q_val), ac.to_latex()),
        format!(r"{} \cdot {} = {}", fmt_val_paren(&p_val), fmt_val_paren(&q_val), ac.to_latex()),
    ));

    // When `a != 1` and coefficients are integers, show middle-term splitting & grouping in `Dari mana?`.
    let mut factor_subs = Vec::new();
    if a != ExactValue::one()
        && let (
            ExactValue::Rational(ra),
            ExactValue::Rational(rp),
            ExactValue::Rational(rq),
            ExactValue::Rational(rc),
        ) = (&a, &p_val, &q_val, &c)
        && ra.denominator().is_one()
        && rp.denominator().is_one()
        && rq.denominator().is_one()
        && rc.denominator().is_one()
    {
        let ia = ra.numerator().clone();
        let ip = rp.numerator().clone();
        let iq = rq.numerator().clone();
        let ic = rc.numerator().clone();
        if !ip.is_zero() && !iq.is_zero() {
            let g1 = ia.clone().unsigned_abs().gcd(ip.clone().unsigned_abs());
            let s1 = if ia < IBig::ZERO {
                -IBig::from(g1)
            } else {
                IBig::from(g1)
            };
            let m = &ia / &s1;
            let k = &ip / &s1;
            if !m.is_zero() && (&iq % &m).is_zero() {
                let s2 = &iq / &m;
                let lead_x2 = if ia == IBig::ONE {
                    format!("{variable}^2")
                } else if ia == -IBig::ONE {
                    format!("-{variable}^2")
                } else {
                    format!("{ia}{variable}^2")
                };
                let split_lhs = format!(
                    "{lead_x2}{}{}{}",
                    fmt_int_lin_term(&ip, &variable, false),
                    fmt_int_lin_term(&iq, &variable, false),
                    fmt_int_const_term(&ic),
                );
                let inner_binom = fmt_int_binom(&m, &k, &variable);
                let s1x = fmt_int_lin_term(&s1, &variable, true);
                let s2_signed = if s2 < IBig::ZERO {
                    format!(" - {}", s2.clone().unsigned_abs())
                } else {
                    format!(" + {s2}")
                };
                let grouped_lhs = format!("{s1x}{inner_binom}{s2_signed}{inner_binom}");
                let combined_lhs = format!(
                    "{}{}",
                    fmt_int_binom(&s1, &s2, &variable),
                    inner_binom
                );
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    format!("Pecah suku tengah ${}{variable}$ menjadi $p{variable} + q{variable}$", b.to_latex()),
                    split_lhs,
                    "0",
                ));
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Kelompokkan dua pasang suku lalu tarik faktor persekutuannya",
                    grouped_lhs,
                    "0",
                ));
                factor_subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Gabungkan faktor luar dengan faktor persekutuan yang sama",
                    combined_lhs,
                    "0",
                ));
            }
        }
    }

    let mut root_subs = Vec::new();
    if r1 == r2 {
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            "Selesaikan faktor linear sama dengan nol",
            format!("{} = 0 \\implies {variable} = {}", fmt_factor(r1), r1.to_latex()),
            format!("{} = 0 \\implies {variable} = {}", fmt_factor(r1), r1.to_latex()),
        ));
    } else {
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Faktor pertama menghasilkan ${variable}_1$"),
            format!("{} = 0 \\implies {variable}_1 = {}", fmt_factor(r1), r1.to_latex()),
            format!("{} = 0 \\implies {variable}_1 = {}", fmt_factor(r1), r1.to_latex()),
        ));
        root_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Faktor kedua menghasilkan ${variable}_2$"),
            format!("{} = 0 \\implies {variable}_2 = {}", fmt_factor(r2), r2.to_latex()),
            format!("{} = 0 \\implies {variable}_2 = {}", fmt_factor(r2), r2.to_latex()),
        ));
    }

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: format!("Susun ke bentuk standar $a{variable}^2 + b{variable} + c = 0$"),
            left_latex: standard_lhs.clone(),
            right_latex: "0".into(),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Cari pasangan $p, q$ dengan $p + q = {}$ dan $p \\cdot q = {}$",
                b.to_latex(),
                ac.to_latex()
            ),
            format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
            format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
        )
        .with_sub_steps(pq_subs),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Faktorkan ke bentuk perkalian faktor linear",
            factored.clone(),
            "0",
        )
        .with_sub_steps(factor_subs),
        LinearStep::new(
            LinearStepKind::Conclude,
            "Setarakan tiap faktor dengan $0$ untuk memperoleh akar",
            if r1 == r2 {
                variable.clone()
            } else {
                format!("{variable}_1,\\ {variable}_2")
            },
            if r1 == r2 {
                r1.to_latex()
            } else {
                format!("{},\\ {}", r1.to_latex(), r2.to_latex())
            },
        )
        .with_sub_steps(root_subs),
    ];

    let visual = AlgebraVisualTrace::QuadraticFactor {
        variable,
        standard_lhs_latex: standard_lhs,
        a_latex: a.to_latex(),
        b_latex: b.to_latex(),
        c_latex: c.to_latex(),
        ac_latex: ac.to_latex(),
        p_latex: p_val.to_latex(),
        q_latex: q_val.to_latex(),
        factored_lhs_latex: factored,
        root1_latex: r1.to_latex(),
        root2_latex: r2.to_latex(),
        double_root: r1 == r2,
        solution_latex: summary_latex.clone(),
    };

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Metode Pemfaktoran".into(),
        summary_latex,
        visual,
        steps,
    })
}

fn fmt_signed_var_term(coeff: &RBig, var: &str) -> String {
    let neg = *coeff < RBig::ZERO;
    let abs_c = coeff.clone().abs();
    let mag = if abs_c == RBig::ONE {
        var.to_string()
    } else {
        format!("{}{var}", ExactValue::Rational(abs_c).to_latex())
    };
    if neg {
        format!("-{mag}")
    } else {
        format!("+{mag}")
    }
}

fn fmt_signed_const(val: &RBig) -> String {
    let neg = *val < RBig::ZERO;
    let abs_v = ExactValue::Rational(val.clone().abs()).to_latex();
    if neg {
        format!("-{abs_v}")
    } else {
        format!("+{abs_v}")
    }
}

fn build_linear_transpose_visual(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
    trace: &crate::steps::LinearEquationTrace,
    summary_latex: &str,
) -> Option<AlgebraVisualTrace> {
    if !matches!(trace.solution, LinearSolution::Unique(_)) {
        return None;
    }
    let (lhs_s, rhs_s) = split_top_level_equation(cleaned)?;
    let lhs_ast = parse_expr(lhs_s.trim()).ok()?;
    let rhs_ast = parse_expr(rhs_s.trim()).ok()?;

    let mut env0 = env.clone();
    env0.insert(trace.variable.clone(), ExactValue::zero());
    let mut env1 = env.clone();
    env1.insert(trace.variable.clone(), ExactValue::one());

    let (ExactValue::Rational(b), ExactValue::Rational(lhs1)) =
        (lhs_ast.eval(&env0).ok()?, lhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };
    let (ExactValue::Rational(d), ExactValue::Rational(rhs1)) =
        (rhs_ast.eval(&env0).ok()?, rhs_ast.eval(&env1).ok()?)
    else {
        return None;
    };

    let a = lhs1 - &b;
    let c = rhs1 - &d;
    let coeff = &a - &c;
    if coeff.is_zero() {
        return None;
    }
    let rhs_val = &d - &b;

    let init_step = trace.steps.first()?;
    let move_var_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::MoveVariableTerm);
    let move_const_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::MoveConstantTerm);
    let combine_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::CombineLikeTerms)
        .unwrap_or(0);
    let div_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::DivideByCoefficient);
    let conclude_step = trace
        .steps
        .iter()
        .position(|s| s.kind == LinearStepKind::Conclude)
        .unwrap_or_else(|| trace.steps.len().saturating_sub(1));

    let (moved_var_from_latex, moved_var_to_latex) = if !c.is_zero() {
        (
            Some(fmt_signed_var_term(&c, &trace.variable)),
            Some(fmt_signed_var_term(&(-c.clone()), &trace.variable)),
        )
    } else {
        (None, None)
    };
    let (moved_const_from_latex, moved_const_to_latex) = if !b.is_zero() {
        (
            Some(fmt_signed_const(&b)),
            Some(fmt_signed_const(&(-b.clone()))),
        )
    } else {
        (None, None)
    };

    let combined_step = trace.steps.get(combine_step).unwrap_or(init_step);

    Some(AlgebraVisualTrace::LinearTranspose {
        variable: trace.variable.clone(),
        init_lhs_latex: init_step.left_latex.clone(),
        init_rhs_latex: init_step.right_latex.clone(),
        moved_var_from_latex,
        moved_var_to_latex,
        move_var_step,
        moved_const_from_latex,
        moved_const_to_latex,
        move_const_step,
        combined_lhs_latex: combined_step.left_latex.clone(),
        combined_rhs_latex: combined_step.right_latex.clone(),
        combine_step,
        coeff_latex: ExactValue::Rational(coeff.clone()).to_latex(),
        rhs_num_latex: ExactValue::Rational(rhs_val).to_latex(),
        needs_div: coeff != RBig::ONE,
        div_step,
        solution_latex: summary_latex.to_string(),
        conclude_step,
    })
}

fn fmt_quad_standard_lhs(a: &ExactValue, b: &ExactValue, c: &ExactValue, var: &str) -> String {
    let mut out = if *a == ExactValue::one() {
        format!("{var}^2")
    } else if *a == ExactValue::from_int(-1) {
        format!("-{var}^2")
    } else {
        format!("{}{var}^2", a.to_latex())
    };
    if !b.is_zero() {
        let abs_b = b.abs();
        let mag = if abs_b == ExactValue::one() {
            var.to_string()
        } else {
            format!("{}{var}", abs_b.to_latex())
        };
        if b.is_negative() {
            out.push_str(&format!(" - {mag}"));
        } else {
            out.push_str(&format!(" + {mag}"));
        }
    }
    if !c.is_zero() {
        let abs_c = c.abs().to_latex();
        if c.is_negative() {
            out.push_str(&format!(" - {abs_c}"));
        } else {
            out.push_str(&format!(" + {abs_c}"));
        }
    }
    out
}

fn generate_quadratic_complete_square_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let outcome = solve_equation_str(cleaned, env)?;
    let summary_latex = outcome.to_latex();
    let EquationOutcome::Quadratic {
        variable,
        a,
        b,
        c,
        roots,
        ..
    } = outcome
    else {
        return Err(MathError::InvalidStepInput(
            "Bukan persamaan kuadrat".into(),
        ));
    };

    let two = ExactValue::from_int(2);
    let b_over_a = b.checked_div(&a)?;
    let neg_c_over_a = c.checked_neg().checked_div(&a)?;
    let half_p = b_over_a.checked_div(&two)?;
    let half_p_sq = half_p.checked_mul(&half_p)?;
    let rhs_sq = neg_c_over_a.checked_add(&half_p_sq)?;

    let binom = if half_p.is_zero() {
        format!("{variable}^2")
    } else if half_p.is_negative() {
        format!(r"\left({variable} - {}\right)^2", half_p.abs().to_latex())
    } else {
        format!(r"\left({variable} + {}\right)^2", half_p.to_latex())
    };

    let init_lhs_latex = if b_over_a.is_zero() {
        format!("{variable}^2")
    } else {
        let abs_ba = b_over_a.abs();
        let coeff_s = if abs_ba == ExactValue::one() {
            String::new()
        } else {
            abs_ba.to_latex()
        };
        if b_over_a.is_negative() {
            format!("{variable}^2 - {coeff_s}{variable}")
        } else {
            format!("{variable}^2 + {coeff_s}{variable}")
        }
    };

    let fmt_cs_paren = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let mut init_subs = Vec::new();
    if a != ExactValue::one() {
        init_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Bagi koefisien ${variable}$ dan konstanta dengan $a = {}$", a.to_latex()),
            format!(
                r"\frac{{b}}{{a}} = \frac{{{}}}{{{}}} = {},\; -\frac{{c}}{{a}} = \frac{{{}}}{{{}}} = {}",
                b.to_latex(),
                a.to_latex(),
                b_over_a.to_latex(),
                c.checked_neg().to_latex(),
                a.to_latex(),
                neg_c_over_a.to_latex(),
            ),
            format!(
                r"\frac{{b}}{{a}} = \frac{{{}}}{{{}}} = {},\; -\frac{{c}}{{a}} = \frac{{{}}}{{{}}} = {}",
                b.to_latex(),
                a.to_latex(),
                b_over_a.to_latex(),
                c.checked_neg().to_latex(),
                a.to_latex(),
                neg_c_over_a.to_latex(),
            ),
        ));
    }

    let complete_subs = vec![
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Ambil setengah dari koefisien ${variable}$ ($\\frac{{b}}{{2a}}$)"),
            format!(
                r"\frac{{b}}{{2a}} = \frac{{1}}{{2}} \cdot {} = {}",
                fmt_cs_paren(&b_over_a),
                half_p.to_latex()
            ),
            format!(
                r"\frac{{b}}{{2a}} = \frac{{1}}{{2}} \cdot {} = {}",
                fmt_cs_paren(&b_over_a),
                half_p.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kuadratkan hasilnya untuk membentuk kuadrat sempurna",
            format!(
                r"\left(\frac{{b}}{{2a}}\right)^2 = {}^2 = {}",
                fmt_cs_paren(&half_p),
                half_p_sq.to_latex()
            ),
            format!(
                r"\left(\frac{{b}}{{2a}}\right)^2 = {}^2 = {}",
                fmt_cs_paren(&half_p),
                half_p_sq.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Jumlahkan ke ruas kanan secara eksak",
            format!(
                "{} + {} = {}",
                neg_c_over_a.to_latex(),
                half_p_sq.to_latex(),
                rhs_sq.to_latex()
            ),
            format!(
                "{} + {} = {}",
                neg_c_over_a.to_latex(),
                half_p_sq.to_latex(),
                rhs_sq.to_latex()
            ),
        ),
    ];

    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Bagi kedua ruas dengan $a$ dan pindahkan konstanta ke ruas kanan",
            init_lhs_latex.clone(),
            neg_c_over_a.to_latex(),
        )
        .with_sub_steps(init_subs),
        LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!(
                "Tambahkan $\\left(\\frac{{b}}{{2a}}\\right)^2 = {}$ ke kedua ruas",
                half_p_sq.to_latex()
            ),
            binom.clone(),
            rhs_sq.to_latex(),
        )
        .with_sub_steps(complete_subs),
    ];

    let no_real_roots = rhs_sq.is_negative();
    let sqrt_rhs_latex = if no_real_roots {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Ruas kanan negatif sehingga tidak ada akar real".into(),
            left_latex: variable.clone(),
            right_latex: r"\emptyset".into(),
            sub_steps: Vec::new(),
        });
        None
    } else {
        let sqrt_rhs = rhs_sq.checked_sqrt()?;
        let sqrt_tex = sqrt_rhs.to_latex();
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: "Tarik akar kuadrat pada kedua ruas".into(),
            left_latex: if half_p.is_zero() {
                variable.clone()
            } else if half_p.is_negative() {
                format!("{variable} - {}", half_p.abs().to_latex())
            } else {
                format!("{variable} + {}", half_p.to_latex())
            },
            right_latex: format!(r"\pm {sqrt_tex}"),
            sub_steps: Vec::new(),
        });
        let neg_half_p = half_p.checked_neg();
        let mut finish_subs = Vec::new();
        if roots.len() == 2 && !half_p.is_zero() {
            finish_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Pindahkan konstanta ke kanan untuk mencari ${variable}_1$"),
                format!(
                    "{variable}_1 = {} - {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[0].to_latex()
                ),
                format!(
                    "{variable}_1 = {} - {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[0].to_latex()
                ),
            ));
            finish_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Cabang tambah untuk mencari ${variable}_2$"),
                format!(
                    "{variable}_2 = {} + {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[1].to_latex()
                ),
                format!(
                    "{variable}_2 = {} + {sqrt_tex} = {}",
                    neg_half_p.to_latex(),
                    roots[1].to_latex()
                ),
            ));
        }
        steps.push(
            LinearStep::new(
                LinearStepKind::Conclude,
                "Selesaikan untuk memperoleh akar eksak",
                if roots.len() == 1 {
                    variable.clone()
                } else {
                    format!("{variable}_1,\\ {variable}_2")
                },
                roots
                    .iter()
                    .map(ExactValue::to_latex)
                    .collect::<Vec<_>>()
                    .join(r",\ "),
            )
            .with_sub_steps(finish_subs),
        );
        Some(sqrt_tex)
    };

    let conclude_step = steps.len().saturating_sub(1);
    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Melengkapkan Kuadrat Sempurna".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::CompletingSquareArea {
            variable,
            init_lhs_latex,
            neg_c_over_a_latex: neg_c_over_a.to_latex(),
            half_p_latex: half_p.to_latex(),
            half_p_abs_latex: half_p.abs().to_latex(),
            half_p_negative: half_p.is_negative(),
            has_wings: !half_p.is_zero(),
            corner_sq_latex: half_p_sq.to_latex(),
            binom_latex: binom,
            rhs_sq_latex: rhs_sq.to_latex(),
            sqrt_rhs_latex,
            no_real_roots,
            solution_latex: summary_latex,
            conclude_step,
        },
        steps,
    })
}

fn generate_fraction_gcd_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Div, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Penyederhanaan FPB memerlukan pembagian dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    if b.is_zero() {
        return Err(MathError::DivisionByZero);
    }

    let g = a.clone().unsigned_abs().gcd(b.clone().unsigned_abs());
    let g_int = IBig::from(g.clone());
    let reduced = ExactValue::Rational(RBig::from_parts_signed(a.clone(), b.clone()));
    let num_red = &a / &g_int;
    let den_red = &b / &g_int;

    let result_latex = reduced.to_latex();
    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Tulis pembagian sebagai pecahan".into(),
            left_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            right_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Cari $\\operatorname{{FPB}}({a}, {b}) = {g}$, lalu bagi pembilang dan penyebut dengan ${g}$"),
            left_latex: format!(r"\frac{{{a} \div {g}}}{{{b} \div {g}}}"),
            right_latex: format!(r"\frac{{{num_red}}}{{{den_red}}}"),
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Bentuk paling sederhana eksak".into(),
            left_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            right_latex: result_latex.clone(),
            sub_steps: Vec::new(),
        },
    ];

    // Equivalent fraction visual bars for clean positive proper fractions (e.g. 12/18 = 2/3).
    let (bar_ratio, orig_bar_parts, red_bar_parts) =
        if a > IBig::ZERO && b > IBig::ZERO && a <= b {
            let af = reduced.to_f64();
            let orig_pair = usize::try_from(&a)
                .ok()
                .zip(usize::try_from(&b).ok())
                .filter(|&(_, den)| den <= 24);
            let red_pair = usize::try_from(&num_red)
                .ok()
                .zip(usize::try_from(&den_red).ok())
                .filter(|&(_, den)| den <= 24);
            (
                (af.is_finite() && af > 0.0 && af <= 1.0).then_some(af),
                orig_pair,
                red_pair,
            )
        } else {
            (None, None, None)
        };

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Sederhanakan Pecahan (FPB)".into(),
        summary_latex: result_latex.clone(),
        visual: AlgebraVisualTrace::FractionGcd {
            orig_num: a.to_string(),
            orig_den: b.to_string(),
            gcd_str: g.to_string(),
            red_num: num_red.to_string(),
            red_den: den_red.to_string(),
            result_latex,
            bar_ratio,
            orig_bar_parts,
            red_bar_parts,
            conclude_step: 2,
        },
        steps,
    })
}

fn decompose_place_values(n: &IBig) -> Vec<IBig> {
    let abs_str = n.clone().unsigned_abs().to_string();
    let sign = if *n < IBig::ZERO { -1i64 } else { 1i64 };
    let mut parts = Vec::new();
    for (idx, ch) in abs_str.chars().enumerate() {
        let d = (ch as u8 - b'0') as i64;
        if d == 0 {
            continue;
        }
        let place = abs_str.len() - 1 - idx;
        parts.push(IBig::from(d * sign) * IBig::from(10u8).pow(place));
    }
    if parts.is_empty() {
        parts.push(IBig::ZERO);
    }
    parts
}

fn generate_mul_distributive_steps(cleaned: &str) -> Result<MethodStepsOutput, MathError> {
    let Some((a_s, BinaryOp::Mul, b_s)) = extract_integer_binary_pair(cleaned) else {
        return Err(MathError::InvalidStepInput(
            "Distributif memerlukan perkalian dua bilangan bulat".into(),
        ));
    };
    let a = IBig::from_str(&a_s).map_err(|_| MathError::InvalidNumber(a_s))?;
    let b = IBig::from_str(&b_s).map_err(|_| MathError::InvalidNumber(b_s))?;
    let total = &a * &b;

    let parts_a = decompose_place_values(&a);
    let parts_b = decompose_place_values(&b);
    let use_2d_area = parts_a.len() <= 4 && parts_b.len() <= 4;

    let expanded_a = parts_a
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(" + ");
    let expanded_b = parts_b
        .iter()
        .map(ToString::to_string)
        .collect::<Vec<_>>()
        .join(" + ");

    let (init_rhs, dist_terms, partial_sums) = if use_2d_area && parts_a.len() > 1 {
        let mut d_terms = Vec::new();
        let mut p_sums = Vec::new();
        for pa in &parts_a {
            for pb in &parts_b {
                d_terms.push(format!(r"\left({pa} \cdot {pb}\right)"));
                p_sums.push((pa * pb).to_string());
            }
        }
        (
            format!(r"\left({expanded_a}\right) \times \left({expanded_b}\right)"),
            d_terms.join(" + "),
            p_sums.join(" + "),
        )
    } else {
        let d_terms = parts_b
            .iter()
            .map(|p| format!(r"\left({a} \cdot {p}\right)"))
            .collect::<Vec<_>>()
            .join(" + ");
        let p_sums = parts_b
            .iter()
            .map(|p| (&a * p).to_string())
            .collect::<Vec<_>>()
            .join(" + ");
        (
            format!(r"{a} \times \left({expanded_b}\right)"),
            d_terms,
            p_sums,
        )
    };

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Uraikan bilangan menurut nilai tempatnya (Model Luas)".into(),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: init_rhs,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung luas tiap kotak parsial dengan sifat distributif".into(),
            left_latex: dist_terms,
            right_latex: partial_sums,
            sub_steps: Vec::new(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Jumlahkan seluruh luas kotak parsial".into(),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: total.to_string(),
            sub_steps: Vec::new(),
        },
    ];

    if use_2d_area {
        let row_parts: Vec<String> = parts_a.iter().map(ToString::to_string).collect();
        let col_parts: Vec<String> = parts_b.iter().map(ToString::to_string).collect();
        let mut cells = Vec::with_capacity(parts_a.len());
        let mut sum_terms = Vec::with_capacity(parts_a.len() * parts_b.len());
        for pa in &parts_a {
            let mut row = Vec::with_capacity(parts_b.len());
            for pb in &parts_b {
                let prod = (pa * pb).to_string();
                row.push((format!("{pa} × {pb}"), prod.clone()));
                sum_terms.push(prod);
            }
            cells.push(row);
        }
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Distributif Nilai Tempat (Model Luas)".into(),
            summary_latex: total.to_string(),
            visual: AlgebraVisualTrace::AreaModelMul {
                a_str: a.to_string(),
                b_str: b.to_string(),
                row_parts,
                col_parts,
                cells,
                sum_terms,
                total_str: total.to_string(),
                conclude_step: 2,
            },
            steps,
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: "Distributif Nilai Tempat".into(),
        summary_latex: total.to_string(),
        steps,
    })
}

fn fmt_sub_rhs_latex(v: &ExactValue) -> String {
    if v.is_negative() {
        format!(r"\left({}\right)", v.to_latex())
    } else {
        v.to_latex()
    }
}

fn eval_matrix_target(
    ast: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Result<ExactValue, MathError> {
    if let Expr::Call { name, args } = ast
        && name == "det"
        && args.len() == 1
    {
        let inner = args[0].eval(env)?;
        if inner.matrix_dims().is_some() {
            return Ok(inner);
        }
    }
    ast.eval(env)
}

fn generate_matrix_det_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let val = eval_matrix_target(&parse_expr(cleaned)?, env)?;
    let ExactValue::Matrix(m) = &val else {
        return Err(MathError::InvalidStepInput(
            "Ekspresi bukan matriks".into(),
        ));
    };
    let n = m.len();
    if n == 2 && m[0].len() == 2 {
        let ad = m[0][0].checked_mul(&m[1][1])?;
        let bc = m[0][1].checked_mul(&m[1][0])?;
        let det = ad.checked_sub(&bc)?;
        let cells_latex = [
            [m[0][0].to_latex(), m[0][1].to_latex()],
            [m[1][0].to_latex(), m[1][1].to_latex()],
        ];
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Kalikan diagonal utama (hijau +) lalu diagonal samping (merah −)".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!(
                    r"\left({} \cdot {}\right) - \left({} \cdot {}\right)",
                    cells_latex[0][0], cells_latex[1][1], cells_latex[0][1], cells_latex[1][0]
                ),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Hitung hasil kali kedua diagonal".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!("{} - {}", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan untuk dapat determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: det.to_latex(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Determinan 2×2 (ad − bc)".into(),
            summary_latex: det.to_latex(),
            visual: MatrixVisualTrace::Det2x2 {
                cells_latex,
                ad_latex: ad.to_latex(),
                bc_latex: bc.to_latex(),
                det_latex: det.to_latex(),
            },
            steps,
        });
    }

    if n == 3 && m[0].len() == 3 {
        let p1 = m[0][0].checked_mul(&m[1][1])?.checked_mul(&m[2][2])?;
        let p2 = m[0][1].checked_mul(&m[1][2])?.checked_mul(&m[2][0])?;
        let p3 = m[0][2].checked_mul(&m[1][0])?.checked_mul(&m[2][1])?;
        let pos_sum = p1.checked_add(&p2)?.checked_add(&p3)?;

        let n1 = m[0][2].checked_mul(&m[1][1])?.checked_mul(&m[2][0])?;
        let n2 = m[0][0].checked_mul(&m[1][2])?.checked_mul(&m[2][1])?;
        let n3 = m[0][1].checked_mul(&m[1][0])?.checked_mul(&m[2][2])?;
        let neg_sum = n1.checked_add(&n2)?.checked_add(&n3)?;

        let det = pos_sum.checked_sub(&neg_sum)?;
        let cells_latex = [
            [m[0][0].to_latex(), m[0][1].to_latex(), m[0][2].to_latex()],
            [m[1][0].to_latex(), m[1][1].to_latex(), m[1][2].to_latex()],
            [m[2][0].to_latex(), m[2][1].to_latex(), m[2][2].to_latex()],
        ];
        let pos_products_latex = [p1.to_latex(), p2.to_latex(), p3.to_latex()];
        let neg_products_latex = [n1.to_latex(), n2.to_latex(), n3.to_latex()];
        let fmt_mat_atom = |v: &ExactValue| -> String {
            let t = v.to_latex();
            if v.is_negative() || t.contains(r"\frac") {
                format!(r"\left({t}\right)")
            } else {
                t
            }
        };
        let pos_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-1",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][2]),
                    pos_products_latex[0]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][2]),
                    pos_products_latex[0]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-2",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][0]),
                    pos_products_latex[1]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][0]),
                    pos_products_latex[1]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal utama ke-3",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][1]),
                    pos_products_latex[2]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][1]),
                    pos_products_latex[2]
                ),
            ),
        ];
        let neg_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-1",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][0]),
                    neg_products_latex[0]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][2]),
                    fmt_mat_atom(&m[1][1]),
                    fmt_mat_atom(&m[2][0]),
                    neg_products_latex[0]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-2",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][1]),
                    neg_products_latex[1]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][0]),
                    fmt_mat_atom(&m[1][2]),
                    fmt_mat_atom(&m[2][1]),
                    neg_products_latex[1]
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Diagonal sekunder ke-3",
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][2]),
                    neg_products_latex[2]
                ),
                format!(
                    r"{} \cdot {} \cdot {} = {}",
                    fmt_mat_atom(&m[0][1]),
                    fmt_mat_atom(&m[1][0]),
                    fmt_mat_atom(&m[2][2]),
                    neg_products_latex[2]
                ),
            ),
        ];
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Salin kolom 1 dan kolom 2 ke sebelah kanan matriks (Aturan Sarrus)".into(),
                left_latex: r"\text{Susun kolom bantu Sarrus }(3 \times 5)".into(),
                right_latex: r"\text{Susun kolom bantu Sarrus }(3 \times 5)".into(),
                sub_steps: Vec::new(),
            },
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan 3 diagonal kanan bawah ($+$) lalu jumlahkan",
                r"S_+",
                format!(
                    "{} + {} + {} = {}",
                    pos_products_latex[0],
                    fmt_sub_rhs_latex(&p2),
                    fmt_sub_rhs_latex(&p3),
                    pos_sum.to_latex()
                ),
            )
            .with_sub_steps(pos_subs),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan 3 diagonal kiri bawah ($-$) lalu jumlahkan",
                r"S_-",
                format!(
                    "{} + {} + {} = {}",
                    neg_products_latex[0],
                    fmt_sub_rhs_latex(&n2),
                    fmt_sub_rhs_latex(&n3),
                    neg_sum.to_latex()
                ),
            )
            .with_sub_steps(neg_subs),
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan $S_+ - S_-$ untuk memperoleh determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!(
                    "{} - {} = {}",
                    pos_sum.to_latex(),
                    fmt_sub_rhs_latex(&neg_sum),
                    det.to_latex()
                ),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Determinan 3×3 (Aturan Sarrus)".into(),
            summary_latex: det.to_latex(),
            visual: MatrixVisualTrace::Det3x3Sarrus {
                cells_latex,
                pos_products_latex,
                pos_sum_latex: pos_sum.to_latex(),
                neg_products_latex,
                neg_sum_latex: neg_sum.to_latex(),
                det_latex: det.to_latex(),
            },
            steps,
        });
    }

    Err(MathError::InvalidStepInput(
        "Aturan Sarrus & rumus langsung hanya berlaku untuk matriks 2×2 dan 3×3 (gunakan LU/RREF untuk 4×4 ke atas)"
            .into(),
    ))
}

fn generate_matrix_adjoin_inv_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let val = parse_expr(cleaned)?.eval(env)?;
    let ExactValue::Matrix(m) = &val else {
        return Err(MathError::InvalidStepInput(
            "Ekspresi bukan matriks".into(),
        ));
    };
    if m.len() != 2 || m[0].len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Metode Adjoin langkah cepat saat ini untuk matriks 2×2".into(),
        ));
    }
    let ad = m[0][0].checked_mul(&m[1][1])?;
    let bc = m[0][1].checked_mul(&m[1][0])?;
    let det = ad.checked_sub(&bc)?;
    let orig_latex = [
        [m[0][0].to_latex(), m[0][1].to_latex()],
        [m[1][0].to_latex(), m[1][1].to_latex()],
    ];
    let adj_m = vec![
        vec![m[1][1].clone(), m[0][1].checked_neg()],
        vec![m[1][0].checked_neg(), m[0][0].clone()],
    ];
    let adj_latex = [
        [adj_m[0][0].to_latex(), adj_m[0][1].to_latex()],
        [adj_m[1][0].to_latex(), adj_m[1][1].to_latex()],
    ];

    let fmt_inv_atom = |v: &ExactValue| -> String {
        let t = v.to_latex();
        if v.is_negative() || t.contains(r"\frac") {
            format!(r"\left({t}\right)")
        } else {
            t
        }
    };
    let det_subs = vec![
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kalikan diagonal utama ($ad$) dan diagonal samping ($bc$)",
            format!(
                r"ad = {} \cdot {} = {},\; bc = {} \cdot {} = {}",
                fmt_inv_atom(&m[0][0]),
                fmt_inv_atom(&m[1][1]),
                ad.to_latex(),
                fmt_inv_atom(&m[0][1]),
                fmt_inv_atom(&m[1][0]),
                bc.to_latex()
            ),
            format!(
                r"ad = {} \cdot {} = {},\; bc = {} \cdot {} = {}",
                fmt_inv_atom(&m[0][0]),
                fmt_inv_atom(&m[1][1]),
                ad.to_latex(),
                fmt_inv_atom(&m[0][1]),
                fmt_inv_atom(&m[1][0]),
                bc.to_latex()
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kurangkan $ad - bc$ untuk memperoleh determinan",
            format!(
                r"\det(A) = {} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
            format!(
                r"\det(A) = {} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
        ),
    ];

    // Failsafe: singular matrix (det == 0) explains clearly why no inverse exists instead of `1/0`.
    if det.is_zero() {
        let steps = vec![
            LinearStep::new(
                LinearStepKind::Initial,
                "Hitung determinan $\\det(A) = ad - bc$ terlebih dulu",
                r"\det(A)",
                format!("{} - {} = 0", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
            )
            .with_sub_steps(det_subs),
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Karena $\\det(A) = 0$ (matriks singular), matriks tidak memiliki invers".into(),
                left_latex: r"A^{-1}".into(),
                right_latex: r"\text{Tidak ada (singular)}".into(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::MatrixVisual {
            method_title: "Invers 2×2 (Matriks Singular)".into(),
            summary_latex: r"\text{Tidak ada invers}".into(),
            visual: MatrixVisualTrace::Inv2x2Adjoin {
                orig_latex,
                adj_latex,
                inv_latex: None,
                ad_latex: ad.to_latex(),
                bc_latex: bc.to_latex(),
                det_latex: "0".into(),
                singular: true,
            },
            steps,
        });
    }

    let inv_det = ExactValue::one().checked_div(&det)?;
    let inv_det_tex = inv_det.to_latex();
    let inv = val.matrix_inverse()?;
    let mut scale_subs = Vec::with_capacity(4);
    let inv_latex = if let ExactValue::Matrix(im) = &inv {
        for r in 0..2 {
            for c in 0..2 {
                let eq = format!(
                    r"{inv_det_tex} \cdot {} = {}",
                    fmt_inv_atom(&adj_m[r][c]),
                    im[r][c].to_latex()
                );
                scale_subs.push(LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Elemen baris ${}$, kolom ${}$", r + 1, c + 1),
                    eq.clone(),
                    eq,
                ));
            }
        }
        Some([
            [im[0][0].to_latex(), im[0][1].to_latex()],
            [im[1][0].to_latex(), im[1][1].to_latex()],
        ])
    } else {
        None
    };
    let adj = ExactValue::Matrix(adj_m);

    let steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Hitung determinan $\\det(A) = ad - bc$",
            r"\det(A)",
            format!(
                "{} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
        )
        .with_sub_steps(det_subs),
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Bentuk adjoin: tukar posisi $a$ dengan $d$, lalu balik tanda $b$ dan $c$".into(),
            left_latex: r"\operatorname{adj}(A)".into(),
            right_latex: adj.to_latex(),
            sub_steps: Vec::new(),
        },
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Kalikan tiap elemen adjoin dengan $\\frac{{1}}{{\\det(A)}} = {inv_det_tex}$"),
            r"A^{-1}",
            format!(r"{inv_det_tex} {}", adj.to_latex()),
        )
        .with_sub_steps(scale_subs),
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hasil invers matriks eksak".into(),
            left_latex: r"A^{-1}".into(),
            right_latex: inv.to_latex(),
            sub_steps: Vec::new(),
        },
    ];

    Ok(MethodStepsOutput::MatrixVisual {
        method_title: "Invers 2×2 (Metode Adjoin)".into(),
        summary_latex: inv.to_latex(),
        visual: MatrixVisualTrace::Inv2x2Adjoin {
            orig_latex,
            adj_latex,
            inv_latex,
            ad_latex: ad.to_latex(),
            bc_latex: bc.to_latex(),
            det_latex: det.to_latex(),
            singular: false,
        },
        steps,
    })
}

/// Expands a standalone integer power `b^n` (for `2 <= n <= 32`, `|b| >= 2`, and result `<= 50`
/// digits) into a flat exponentiation-by-squaring sequence so students see how large powers are
/// built without step explosion.
fn try_generate_int_power_steps(
    orig: &Expr,
    final_val: &ExactValue,
) -> Option<MethodStepsOutput> {
    let Expr::Binary {
        op: BinaryOp::Pow,
        left,
        right,
    } = orig
    else {
        return None;
    };

    let base_int: IBig = match left.as_ref() {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => r.numerator().clone(),
        Expr::Unary {
            op: crate::UnaryOp::Neg,
            expr: inner,
        } => match inner.as_ref() {
            Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
                -r.numerator().clone()
            }
            _ => return None,
        },
        _ => return None,
    };
    if base_int.clone().unsigned_abs() <= dashu::integer::UBig::ONE {
        return None;
    }

    let exp_u32: u32 = match right.as_ref() {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
            u32::try_from(r.numerator().clone()).ok()?
        }
        _ => return None,
    };
    if !(2..=32).contains(&exp_u32) {
        return None;
    }

    let ExactValue::Rational(final_r) = final_val else {
        return None;
    };
    if !final_r.denominator().is_one() {
        return None;
    }
    if final_r.numerator().unsigned_abs().to_string().len() > 50 {
        return None;
    }

    let initial_expr_latex = orig.to_latex();
    let final_latex = final_val.to_latex();
    let fmt_int_grouped = |v: &IBig| -> String {
        let neg = *v < IBig::ZERO;
        let digits = v.clone().unsigned_abs().to_string();
        if digits.len() < 5 {
            return v.to_string();
        }
        let mut grouped = String::with_capacity(digits.len() + (digits.len() / 3) * 2);
        let rem = digits.len() % 3;
        for (idx, ch) in digits.chars().enumerate() {
            if idx > 0 && (idx == rem || (idx > rem && (idx - rem) % 3 == 0)) {
                grouped.push_str(r"\,");
            }
            grouped.push(ch);
        }
        if neg {
            format!("-{grouped}")
        } else {
            grouped
        }
    };
    let final_grouped = fmt_int_grouped(final_r.numerator());
    let base_is_neg = base_int < IBig::ZERO;
    let base_pow_tex = if base_is_neg {
        format!(r"\left({base_int}\right)")
    } else {
        base_int.to_string()
    };
    let fmt_int_mul = |v: &IBig| -> String {
        let s = fmt_int_grouped(v);
        if *v < IBig::ZERO {
            format!(r"\left({s}\right)")
        } else {
            s
        }
    };
    let fmt_pow = |p: u32| -> String {
        if p == 1 {
            base_pow_tex.clone()
        } else {
            format!("{base_pow_tex}^{{{p}}}")
        }
    };

    let mut steps = vec![LinearStep::new(
        LinearStepKind::Initial,
        "Ekspresi awal",
        initial_expr_latex.clone(),
        initial_expr_latex.clone(),
    )];
    let mut concluded_in_last = false;

    if exp_u32 == 2 {
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Kalikan basis dengan dirinya sendiri",
            format!(r"{base_pow_tex} \cdot {base_pow_tex}"),
            final_grouped.clone(),
        ));
    } else if exp_u32 == 3 {
        let sq = &base_int * &base_int;
        let sq_s = fmt_int_grouped(&sq);
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Hitung kuadrat terlebih dahulu (${base_pow_tex}^{{2}}$)"),
            format!("{base_pow_tex}^{{2}}"),
            sq_s.clone(),
        ));
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Kalikan hasil kuadrat dengan ${base_pow_tex}$"),
            format!(r"{sq_s} \cdot {base_pow_tex}"),
            final_grouped.clone(),
        ));
    } else {
        let mut doublings: Vec<(u32, IBig)> = vec![(1, base_int.clone())];
        let mut p = 1u32;
        let mut cur_val = base_int.clone();
        while p * 2 <= exp_u32 {
            let prev_p = p;
            let prev_val = cur_val.clone();
            p *= 2;
            cur_val = &prev_val * &prev_val;
            let prev_mul = fmt_int_mul(&prev_val);
            let cur_grouped = fmt_int_grouped(&cur_val);
            let is_exact_target = p == exp_u32;
            let desc = if p == 2 {
                format!(
                    "Hitung kuadrat dasar: ${base_pow_tex}^{{2}} = {base_pow_tex} \\cdot {base_pow_tex}$"
                )
            } else {
                format!(
                    "Kuadratkan hasil sebelumnya: $({base_pow_tex}^{{{prev_p}}})^{{2}} = {prev_mul} \\cdot {prev_mul}$"
                )
            };
            steps.push(LinearStep::new(
                if is_exact_target {
                    concluded_in_last = true;
                    LinearStepKind::Conclude
                } else {
                    LinearStepKind::CombineLikeTerms
                },
                desc,
                format!("{base_pow_tex}^{{{p}}}"),
                cur_grouped,
            ));
            doublings.push((p, cur_val.clone()));
        }

        let active_bits: Vec<(u32, IBig)> = doublings
            .into_iter()
            .rev()
            .filter(|(bit_p, _)| (exp_u32 & bit_p) != 0)
            .collect();

        if active_bits.len() >= 2 {
            let mut acc_exp = active_bits[0].0;
            let mut acc_val = active_bits[0].1.clone();
            for &(bit_p, ref bit_val) in &active_bits[1..] {
                let next_exp = acc_exp + bit_p;
                let next_val = &acc_val * bit_val;
                let next_grouped = fmt_int_grouped(&next_val);
                let left_pow = fmt_pow(acc_exp);
                let right_pow = fmt_pow(bit_p);
                if next_exp == exp_u32 && active_bits.len() == 2 {
                    concluded_in_last = true;
                    steps.push(LinearStep::new(
                        LinearStepKind::Conclude,
                        format!(
                            "Gabungkan pangkat ${exp_u32} = {acc_exp} + {bit_p}$ untuk memperoleh hasil akhir"
                        ),
                        format!("{base_pow_tex}^{{{exp_u32}}}"),
                        format!(r"{left_pow} \cdot {right_pow} = {next_grouped}"),
                    ));
                } else {
                    steps.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!(
                            "Gabungkan ${left_pow}$ dan ${right_pow}$ (${acc_exp} + {bit_p} = {next_exp}$)"
                        ),
                        format!(r"{left_pow} \cdot {right_pow}"),
                        format!(
                            r"{} \cdot {} = {next_grouped}",
                            fmt_int_mul(&acc_val),
                            fmt_int_mul(bit_val)
                        ),
                    ));
                }
                acc_exp = next_exp;
                acc_val = next_val;
            }
        }
    }

    if !concluded_in_last {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Hasil akhir eksak",
            initial_expr_latex,
            final_grouped,
        ));
    }

    Some(MethodStepsOutput::StepsList {
        method_title: if exp_u32 >= 4 {
            "Evaluasi Pangkat (Pengelompokan Kuadrat)".into()
        } else {
            "Evaluasi Pangkat Bulat".into()
        },
        summary_latex: final_latex,
        steps,
    })
}

/// Evaluates a compound expression one highest-priority KABATAKU step at a time:
/// deeper parentheses -> powers/functions -> multiplication/division -> addition/subtraction
/// (ties broken left-to-right), returning an animated `AlgebraVisualTrace::Kabataku`.
fn generate_kabataku_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let orig = parse_expr(cleaned)?;
    let initial_expr_latex = orig.to_latex();
    let mut cur = orig.clone();
    let final_val = cur.eval(env)?;

    if let Some(pow_out) = try_generate_int_power_steps(&orig, &final_val) {
        return Ok(pow_out);
    }

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Ekspresi awal".into(),
        left_latex: initial_expr_latex.clone(),
        right_latex: initial_expr_latex.clone(),
        sub_steps: Vec::new(),
    }];
    let mut frames = Vec::new();

    for _ in 0..24 {
        let mut cands = Vec::new();
        collect_kabataku_candidates(&cur, env, "", 0, false, 0, &mut cands)?;
        let Some(best) = cands.into_iter().reduce(|acc, item| {
            if item.score > acc.score {
                item
            } else {
                acc
            }
        }) else {
            break;
        };

        let prev_latex = cur.to_latex();
        let highlighted_expr_latex = cur.to_latex_highlighting_path(&best.path);
        let next_expr = replace_expr_at_path(&cur, &best.path, best.replacement);
        let next_latex = next_expr.to_latex();

        if prev_latex != next_latex {
            let step_idx = steps.len();
            steps.push(LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: best.desc,
                left_latex: prev_latex,
                right_latex: next_latex.clone(),
                sub_steps: best.sub_steps,
            });
            frames.push(KabatakuFrame {
                step_idx,
                priority: best.priority,
                op_label: best.op_label,
                highlighted_expr_latex,
                focus_before_latex: best.focus_before_latex,
                focus_after_latex: best.focus_after_latex,
                after_expr_latex: next_latex,
            });
        }
        cur = next_expr;
    }

    let final_latex = final_val.to_latex();
    let is_exact = final_val.is_exact();
    let already_concluded = steps.last().is_some_and(|last| {
        last.kind != LinearStepKind::Initial
            && last.left_latex == initial_expr_latex
            && last.right_latex == final_latex
    });
    let conclude_step = if already_concluded {
        steps.len().saturating_sub(1)
    } else {
        let idx = steps.len();
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: if is_exact {
                "Hasil akhir eksak".into()
            } else {
                "Hasil pendekatan (desimal)".into()
            },
            left_latex: initial_expr_latex.clone(),
            right_latex: final_latex.clone(),
            sub_steps: Vec::new(),
        });
        idx
    };

    if frames.is_empty() {
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Urutan Operasi (KABATAKU)".into(),
            summary_latex: final_latex,
            steps,
        });
    }

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Urutan Operasi (KABATAKU)".into(),
        summary_latex: final_latex.clone(),
        visual: AlgebraVisualTrace::Kabataku {
            initial_expr_latex,
            frames,
            final_latex,
            conclude_step,
            is_exact,
        },
        steps,
    })
}

struct KabatakuCandidate {
    path: String,
    score: usize,
    priority: String,
    op_label: String,
    desc: String,
    focus_before_latex: String,
    focus_after_latex: String,
    replacement: Expr,
    sub_steps: Vec<LinearStep>,
}

fn fmt_raw_frac_latex(num: &IBig, den: &dashu::integer::UBig) -> String {
    if den.is_one() {
        return num.to_string();
    }
    if *num < IBig::ZERO {
        format!(r"-\frac{{{}}}{{{den}}}", num.unsigned_abs())
    } else {
        format!(r"\frac{{{num}}}{{{den}}}")
    }
}

fn fmt_signed_frac_paren(r: &RBig) -> String {
    let tex = ExactValue::Rational(r.clone()).to_latex();
    if *r < RBig::ZERO {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

/// Builds 1-level flat `Dari mana?` sub-steps when a KABATAKU binary step simplifies an integer
/// fraction (`18/24 -> 3/4`) or performs `+`, `-`, `*`, `/` where at least one operand is a
/// non-integer rational fraction. Returns `(is_single_frac_simplify, sub_steps)`.
fn build_kabataku_fraction_sub_steps(
    op: BinaryOp,
    lv: &ExactValue,
    rv: &ExactValue,
    result: &ExactValue,
) -> (bool, Vec<LinearStep>) {
    let (ExactValue::Rational(r1), ExactValue::Rational(r2), ExactValue::Rational(res_r)) =
        (lv, rv, result)
    else {
        return (false, Vec::new());
    };

    // Guard digit sizes so giant rationals never bloat `Dari mana?`.
    let small_enough = |r: &RBig| -> bool {
        r.numerator().unsigned_abs().to_string().len() <= 12
            && r.denominator().to_string().len() <= 12
    };
    if !small_enough(r1) || !small_enough(r2) || !small_enough(res_r) {
        return (false, Vec::new());
    }

    let d1 = r1.denominator();
    let d2 = r2.denominator();
    let res_tex = result.to_latex();

    // Case 1: Single fraction simplification (e.g. `18 / 24 -> 3/4`).
    if matches!(op, BinaryOp::Div)
        && d1.is_one()
        && d2.is_one()
        && !res_r.denominator().is_one()
    {
        let n_abs = r1.numerator().unsigned_abs();
        let d_abs = r2.numerator().unsigned_abs();
        let g = n_abs.clone().gcd(&d_abs);
        if g > dashu::integer::UBig::ONE {
            let neg = (*r1.numerator() < IBig::ZERO) ^ (*r2.numerator() < IBig::ZERO);
            let sign_prefix = if neg { "-" } else { "" };
            let subs = vec![
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Cari pembagi terbesar (FPB) pembilang dan penyebut",
                    format!(r"\operatorname{{FPB}}({n_abs}, {d_abs}) = {g}"),
                    format!(r"\operatorname{{FPB}}({n_abs}, {d_abs}) = {g}"),
                ),
                LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    format!("Bagi pembilang dan penyebut dengan ${g}$"),
                    format!(r"{sign_prefix}\frac{{{n_abs} \div {g}}}{{{d_abs} \div {g}}} = {res_tex}"),
                    format!(r"{sign_prefix}\frac{{{n_abs} \div {g}}}{{{d_abs} \div {g}}} = {res_tex}"),
                ),
            ];
            return (true, subs);
        }
        return (false, Vec::new());
    }

    // Plain integer arithmetic stays flat without `sub_steps`.
    if d1.is_one() && d2.is_one() {
        return (false, Vec::new());
    }

    let n1 = r1.numerator();
    let n2 = r2.numerator();
    let f1_tex = lv.to_latex();
    let f2_tex = rv.to_latex();

    match op {
        BinaryOp::Add | BinaryOp::Sub => {
            let g_d = d1.clone().gcd(d2);
            let lcm = (d1 / &g_d) * d2;
            let m1 = &lcm / d1;
            let m2 = &lcm / d2;
            let sn1 = n1 * IBig::from(m1.clone());
            let sn2 = n2 * IBig::from(m2.clone());
            let raw_num = if matches!(op, BinaryOp::Add) {
                &sn1 + &sn2
            } else {
                &sn1 - &sn2
            };

            let mut subs = Vec::with_capacity(4);
            if d1 != d2 {
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Samakan penyebut memakai KPK",
                    format!(r"\operatorname{{KPK}}({d1}, {d2}) = {lcm}"),
                    format!(r"\operatorname{{KPK}}({d1}, {d2}) = {lcm}"),
                ));
                let mut conv_parts = Vec::new();
                if !m1.is_one() {
                    conv_parts.push(format!("{f1_tex} = {}", fmt_raw_frac_latex(&sn1, &lcm)));
                }
                if !m2.is_one() {
                    conv_parts.push(format!("{f2_tex} = {}", fmt_raw_frac_latex(&sn2, &lcm)));
                }
                if !conv_parts.is_empty() {
                    let conv_tex = conv_parts.join(r",\; ");
                    subs.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("Ubah pecahan ke penyebut ${lcm}$"),
                        conv_tex.clone(),
                        conv_tex,
                    ));
                }
            }

            let op_sym = if matches!(op, BinaryOp::Add) { "+" } else { "-" };
            let op_verb = if matches!(op, BinaryOp::Add) {
                "Jumlahkan"
            } else {
                "Kurangkan"
            };
            let s1_tex = fmt_raw_frac_latex(&sn1, &lcm);
            let s2_tex = if sn2 < IBig::ZERO {
                format!(r"\left({}\right)", fmt_raw_frac_latex(&sn2, &lcm))
            } else {
                fmt_raw_frac_latex(&sn2, &lcm)
            };
            let raw_tex = fmt_raw_frac_latex(&raw_num, &lcm);
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("{op_verb} pembilang pada penyebut ${lcm}$"),
                format!("{s1_tex} {op_sym} {s2_tex} = {raw_tex}"),
                format!("{s1_tex} {op_sym} {s2_tex} = {raw_tex}"),
            ));

            if !raw_num.is_zero() {
                let raw_is_neg = raw_num < IBig::ZERO;
                let raw_abs = raw_num.unsigned_abs();
                let g_red = raw_abs.clone().gcd(&lcm);
                if g_red > dashu::integer::UBig::ONE {
                    let sign_prefix = if raw_is_neg { "-" } else { "" };
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Sederhanakan dengan $\\operatorname{{FPB}}({raw_abs}, {lcm}) = {g_red}$"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{lcm} \div {g_red}}} = {res_tex}"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{lcm} \div {g_red}}} = {res_tex}"),
                    ));
                }
            } else if !lcm.is_one() {
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Pembilang bernilai $0$, sehingga hasilnya $0$",
                    format!(r"\frac{{0}}{{{lcm}}} = 0"),
                    format!(r"\frac{{0}}{{{lcm}}} = 0"),
                ));
            }
            (false, subs)
        }
        BinaryOp::Mul | BinaryOp::Div => {
            let mut subs = Vec::with_capacity(3);
            let (eff_n2, eff_d2) = if matches!(op, BinaryOp::Div) {
                if n2.is_zero() {
                    return (false, Vec::new());
                }
                let recip_num = if *n2 < IBig::ZERO {
                    -IBig::from(d2.clone())
                } else {
                    IBig::from(d2.clone())
                };
                let recip_den = n2.unsigned_abs();
                let recip_r = RBig::from_parts(recip_num.clone(), recip_den.clone());
                let recip_tex = fmt_signed_frac_paren(&recip_r);
                subs.push(LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Balik pecahan pembagi lalu ubah pembagian menjadi perkalian",
                    format!(r"{f1_tex} \div {} = {f1_tex} \cdot {recip_tex}", fmt_signed_frac_paren(r2)),
                    format!(r"{f1_tex} \div {} = {f1_tex} \cdot {recip_tex}", fmt_signed_frac_paren(r2)),
                ));
                (recip_num, recip_den)
            } else {
                (n2.clone(), d2.clone())
            };

            let raw_num = n1 * &eff_n2;
            let raw_den = d1 * &eff_d2;
            let n2_mul = if eff_n2 < IBig::ZERO {
                format!(r"\left({eff_n2}\right)")
            } else {
                eff_n2.to_string()
            };
            let raw_tex = fmt_raw_frac_latex(&raw_num, &raw_den);
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan pembilang dengan pembilang dan penyebut dengan penyebut",
                format!(r"\frac{{{n1} \cdot {n2_mul}}}{{{d1} \cdot {eff_d2}}} = {raw_tex}"),
                format!(r"\frac{{{n1} \cdot {n2_mul}}}{{{d1} \cdot {eff_d2}}} = {raw_tex}"),
            ));

            if !raw_num.is_zero() {
                let raw_is_neg = raw_num < IBig::ZERO;
                let raw_abs = raw_num.unsigned_abs();
                let g_red = raw_abs.clone().gcd(&raw_den);
                if g_red > dashu::integer::UBig::ONE {
                    let sign_prefix = if raw_is_neg { "-" } else { "" };
                    subs.push(LinearStep::new(
                        LinearStepKind::DivideByCoefficient,
                        format!("Sederhanakan dengan $\\operatorname{{FPB}}({raw_abs}, {raw_den}) = {g_red}$"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{raw_den} \div {g_red}}} = {res_tex}"),
                        format!(r"{sign_prefix}\frac{{{raw_abs} \div {g_red}}}{{{raw_den} \div {g_red}}} = {res_tex}"),
                    ));
                }
            }
            (false, subs)
        }
        BinaryOp::Pow => (false, Vec::new()),
    }
}

/// Returns `true` if `e` is already an atomic literal, signed literal (e.g. `-3`), or
/// already-irreducible exact fraction (e.g. `2/3` whose evaluated LaTeX equals `\frac{2}{3}`).
fn is_reduced_atom(e: &Expr, env: &BTreeMap<String, ExactValue>) -> bool {
    match e {
        Expr::Literal(_) => true,
        Expr::Unary { expr: inner, .. } if matches!(inner.as_ref(), Expr::Literal(_)) => {
            e.eval(env)
                .map(|v| v.to_latex() == e.to_latex())
                .unwrap_or(false)
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } if is_reduced_atom(left, env) && is_reduced_atom(right, env) => e
            .eval(env)
            .map(|v| v.to_latex() == e.to_latex())
            .unwrap_or(false),
        _ => false,
    }
}

fn collect_kabataku_candidates(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
    path: &str,
    parent_prec: u8,
    is_right_child: bool,
    paren_depth: usize,
    out: &mut Vec<KabatakuCandidate>,
) -> Result<(), MathError> {
    match expr {
        Expr::Literal(_) | Expr::Matrix(_) | Expr::Series { .. } => Ok(()),
        Expr::Var(name) => {
            let v = expr.eval(env)?;
            let after = v.to_latex();
            out.push(KabatakuCandidate {
                path: path.to_string(),
                score: paren_depth * 10 + 4,
                priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                op_label: format!("Substitusi {name}"),
                desc: format!("Substitusi nilai variabel ${name} = {}$", v.to_latex()),
                focus_before_latex: expr.to_latex(),
                focus_after_latex: after,
                replacement: Expr::Literal(v),
                sub_steps: Vec::new(),
            });
            Ok(())
        }
        Expr::Unary { expr: inner, .. } => {
            if is_reduced_atom(inner, env) {
                let v = expr.eval(env)?;
                let after = v.to_latex();
                if after != expr.to_latex() {
                    out.push(KabatakuCandidate {
                        path: path.to_string(),
                        score: paren_depth * 10 + 3,
                        priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                        op_label: "Tanda bilangan".into(),
                        desc: "Sederhanakan tanda bilangan".into(),
                        focus_before_latex: expr.to_latex(),
                        focus_after_latex: after,
                        replacement: Expr::Literal(v),
                        sub_steps: Vec::new(),
                    });
                }
                Ok(())
            } else {
                collect_kabataku_candidates(
                    inner,
                    env,
                    &format!("{path}U"),
                    3,
                    true,
                    paren_depth,
                    out,
                )
            }
        }
        Expr::Call { name, args } => {
            if args.len() == 1
                && let Ok(Some(exact_val)) = try_eval_exact_special_call(name, &args[0], env)
            {
                let after = exact_val.to_latex();
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: paren_depth * 10 + 3,
                    priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                    op_label: format!("Fungsi {name}"),
                    desc: format!(
                        "Nilai eksak ${} = {}$",
                        expr.to_latex(),
                        exact_val.to_latex()
                    ),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(exact_val),
                    sub_steps: Vec::new(),
                });
                return Ok(());
            }
            let all_atomic = args.iter().all(|a| is_reduced_atom(a, env));
            if all_atomic {
                let v = expr.eval(env)?;
                let after = v.to_latex();
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: paren_depth * 10 + 3,
                    priority: if paren_depth > 0 { "paren" } else { "pow" }.into(),
                    op_label: format!("Fungsi {name}"),
                    desc: format!("Hitung fungsi ${}$", expr.to_latex()),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
                    sub_steps: Vec::new(),
                });
                Ok(())
            } else {
                for (i, arg) in args.iter().enumerate() {
                    if !is_reduced_atom(arg, env) {
                        collect_kabataku_candidates(
                            arg,
                            env,
                            &format!("{path}A{i}"),
                            0,
                            false,
                            paren_depth + 1,
                            out,
                        )?;
                    }
                }
                Ok(())
            }
        }
        Expr::Binary { op, left, right } => {
            let my_prec: u8 = match op {
                BinaryOp::Add | BinaryOp::Sub => 1,
                BinaryOp::Mul | BinaryOp::Div => 2,
                BinaryOp::Pow => 3,
            };
            let has_parens = match op {
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    parent_prec == 4
                        || my_prec < parent_prec
                        || (my_prec == parent_prec
                            && is_right_child
                            && matches!(op, BinaryOp::Add | BinaryOp::Sub))
                }
                BinaryOp::Div | BinaryOp::Pow => parent_prec == 4,
            };
            let eff_depth = paren_depth + usize::from(has_parens);

            if is_reduced_atom(left, env) && is_reduced_atom(right, env) {
                let lv = left.eval(env)?;
                let rv = right.eval(env)?;
                let v = expr.eval(env)?;
                let after = v.to_latex();
                if matches!(op, BinaryOp::Div) && after == expr.to_latex() {
                    return Ok(());
                }
                let (is_single_frac_simplify, frac_subs) =
                    build_kabataku_fraction_sub_steps(*op, &lv, &rv, &v);
                let (op_word, op_title, base_prio) = if is_single_frac_simplify {
                    ("pecahan", "Sederhanakan pecahan", "mul_div")
                } else {
                    match op {
                        BinaryOp::Pow => ("pangkat", "Pangkat", "pow"),
                        BinaryOp::Mul => ("perkalian", "Perkalian", "mul_div"),
                        BinaryOp::Div => ("pembagian", "Pembagian", "mul_div"),
                        BinaryOp::Add => ("penjumlahan", "Penjumlahan", "add_sub"),
                        BinaryOp::Sub => ("pengurangan", "Pengurangan", "add_sub"),
                    }
                };
                let priority = if eff_depth > 0 { "paren" } else { base_prio };
                let op_label = if eff_depth > 0 {
                    format!("Dalam kurung · {op_title}")
                } else {
                    op_title.to_string()
                };
                let expr_tex = expr.to_latex();
                let desc = if is_single_frac_simplify {
                    format!("Sederhanakan pecahan: ${expr_tex} = {after}$")
                } else if after.len() > 20 {
                    format!("Evaluasi nilai eksak ${expr_tex}$")
                } else {
                    format!("Hitung {op_word}: ${expr_tex} = {after}$")
                };
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: eff_depth * 10 + my_prec as usize,
                    priority: priority.into(),
                    op_label,
                    desc,
                    focus_before_latex: expr_tex,
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
                    sub_steps: frac_subs,
                });
                return Ok(());
            }

            let lp = format!("{path}L");
            let rp = format!("{path}R");
            match op {
                BinaryOp::Div => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, 0, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, 0, false, eff_depth, out)?;
                    }
                }
                BinaryOp::Pow => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, 4, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, 0, false, eff_depth + 1, out)?;
                    }
                }
                BinaryOp::Add | BinaryOp::Sub | BinaryOp::Mul => {
                    if !is_reduced_atom(left, env) {
                        collect_kabataku_candidates(left, env, &lp, my_prec, false, eff_depth, out)?;
                    }
                    if !is_reduced_atom(right, env) {
                        collect_kabataku_candidates(right, env, &rp, my_prec, true, eff_depth, out)?;
                    }
                }
            }
            Ok(())
        }
    }
}

fn replace_expr_at_path(expr: &Expr, path: &str, replacement: Expr) -> Expr {
    if path.is_empty() {
        return replacement;
    }
    match expr {
        Expr::Unary { op, expr: inner } if path.starts_with('U') => Expr::Unary {
            op: *op,
            expr: Box::new(replace_expr_at_path(inner, &path[1..], replacement)),
        },
        Expr::Binary { op, left, right } if path.starts_with('L') => Expr::Binary {
            op: *op,
            left: Box::new(replace_expr_at_path(left, &path[1..], replacement)),
            right: right.clone(),
        },
        Expr::Binary { op, left, right } if path.starts_with('R') => Expr::Binary {
            op: *op,
            left: left.clone(),
            right: Box::new(replace_expr_at_path(right, &path[1..], replacement)),
        },
        Expr::Call { name, args } if path.starts_with('A') => {
            let rest = &path[1..];
            let digit_len = rest.bytes().take_while(u8::is_ascii_digit).count();
            if let Ok(idx) = rest[..digit_len].parse::<usize>()
                && idx < args.len()
            {
                let mut next_args = args.clone();
                next_args[idx] = replace_expr_at_path(&args[idx], &rest[digit_len..], replacement);
                return Expr::Call {
                    name: name.clone(),
                    args: next_args,
                };
            }
            expr.clone()
        }
        _ => expr.clone(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn detects_and_generates_all_quadratic_methods_accurately() {
        let env = BTreeMap::new();
        // Rational roots -> offers Factoring, Complete Square, AND Rumus ABC.
        let m_rat = available_methods("x^2 - 5x + 6 = 0", &env);
        let ids: Vec<&str> = m_rat.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(ids, vec!["quad_factor", "quad_complete", "quad_abc"]);

        for id in ids {
            let out = generate_steps_by_method("x^2 - 5x + 6 = 0", id, &env).unwrap();
            let (summary_latex, steps) = match out {
                MethodStepsOutput::StepsList {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::AlgebraVisual {
                    summary_latex,
                    steps,
                    ..
                } => (summary_latex, steps),
                _ => panic!("expected StepsList or AlgebraVisual"),
            };
            assert!(summary_latex.contains("2") && summary_latex.contains("3"));
            assert!(steps.len() >= 3);
        }

        // Verify QuadraticFactor visual trace for monic & non-monic equations (p + q = b, p*q = a*c).
        let qf = generate_steps_by_method("2x^2 - 5x + 2 = 0", "quad_factor", &env).unwrap();
        assert!(matches!(
            qf,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::QuadraticFactor {
                    ref b_latex,
                    ref ac_latex,
                    ref p_latex,
                    ref q_latex,
                    double_root: false,
                    ..
                },
                ..
            } if b_latex == "-5" && ac_latex == "4"
                && ((p_latex == "-1" && q_latex == "-4") || (p_latex == "-4" && q_latex == "-1"))
        ));

        // Verify LinearTranspose visual trace for both 1-sided & 2-sided transposition.
        let lt1 = generate_steps_by_method("20 + x + 10 = 90", "linear_transpose", &env).unwrap();
        assert!(matches!(
            lt1,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::LinearTranspose {
                    move_var_step: None,
                    move_const_step: Some(1),
                    needs_div: false,
                    ..
                },
                ..
            }
        ));
        let lt2 = generate_steps_by_method("5x + 6 = 2x + 18", "linear_transpose", &env).unwrap();
        assert!(matches!(
            lt2,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::LinearTranspose {
                    move_var_step: Some(1),
                    move_const_step: Some(2),
                    needs_div: true,
                    div_step: Some(4),
                    ref coeff_latex,
                    ref rhs_num_latex,
                    ..
                },
                ..
            } if coeff_latex == "3" && rhs_num_latex == "12"
        ));

        // Irrational roots -> skips Factoring, offers Complete Square & Rumus ABC!
        let m_irr = available_methods("x^2 - 2 = 0", &env);
        let irr_ids: Vec<&str> = m_irr.iter().map(|m| m.id.as_str()).collect();
        assert_eq!(irr_ids, vec!["quad_complete", "quad_abc"]);
    }

    #[test]
    fn detects_and_generates_linear_div_mul_matrix_and_kabataku_methods() {
        let env = BTreeMap::new();

        // Linear: both transpose & balance
        let lin = available_methods("20 + x + 10 = 90", &env);
        assert_eq!(lin.len(), 2);
        assert!(generate_steps_by_method("20 + x + 10 = 90", "linear_balance", &env).is_ok());

        // Division: porogapit int, porogapit dec, fraction GCD (visual!)
        let div = available_methods("125 / 5", &env);
        assert_eq!(div.len(), 3);
        let gcd_out = generate_steps_by_method("125 / 5", "div_fraction_gcd", &env).unwrap();
        assert!(matches!(
            gcd_out,
            MethodStepsOutput::AlgebraVisual {
                ref summary_latex,
                visual: AlgebraVisualTrace::FractionGcd { ref gcd_str, .. },
                ..
            } if summary_latex == "25" && gcd_str == "5"
        ));
        let gcd_bar = generate_steps_by_method("12 / 18", "div_fraction_gcd", &env).unwrap();
        assert!(matches!(
            gcd_bar,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::FractionGcd {
                    ref gcd_str,
                    orig_bar_parts: Some((12, 18)),
                    red_bar_parts: Some((2, 3)),
                    ..
                },
                ..
            } if gcd_str == "6"
        ));

        // Multiplication: bersusun, lattice (kisi), & distributive (Area Model 2x2!)
        let mul = available_methods("23 * 14", &env);
        assert_eq!(mul.len(), 3);
        let lat = generate_steps_by_method("23 * 14", "mul_lattice", &env).unwrap();
        assert!(matches!(
            lat,
            MethodStepsOutput::HumanVisual {
                ref summary_latex,
                visual: HumanVisualTrace::LatticeMul(ref lv),
                ..
            } if summary_latex == "322" && lv.final_product == "322"
        ));
        let dist = generate_steps_by_method("23 * 14", "mul_distributive", &env).unwrap();
        assert!(matches!(
            dist,
            MethodStepsOutput::AlgebraVisual {
                ref summary_latex,
                visual: AlgebraVisualTrace::AreaModelMul {
                    ref row_parts,
                    ref col_parts,
                    ref sum_terms,
                    ..
                },
                ..
            } if summary_latex == "322"
                && row_parts == &["20", "3"]
                && col_parts == &["10", "4"]
                && sum_terms == &["200", "80", "30", "12"]
        ));

        // Completing the square Area Model: x^2 + 6x - 7 = 0 -> (x + 3)^2 = 16
        let comp = generate_steps_by_method("x^2 + 6x - 7 = 0", "quad_complete", &env).unwrap();
        assert!(matches!(
            comp,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::CompletingSquareArea {
                    ref half_p_latex,
                    ref corner_sq_latex,
                    ref rhs_sq_latex,
                    has_wings: true,
                    no_real_roots: false,
                    ..
                },
                ..
            } if half_p_latex == "3" && corner_sq_latex == "9" && rhs_sq_latex == "16"
        ));
        // Negative RHS completing the square failsafe: x^2 + 2x + 5 = 0 -> (x + 1)^2 = -4
        let comp_neg = generate_steps_by_method("x^2 + 2x + 5 = 0", "quad_complete", &env).unwrap();
        assert!(matches!(
            comp_neg,
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::CompletingSquareArea {
                    no_real_roots: true,
                    sqrt_rhs_latex: None,
                    ..
                },
                ..
            }
        ));

        // Matrix 2x2: det, adjoin inverse, OBE, Eigen, LU, SVD, Gram-Schmidt
        let mat_expr = r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}";
        let mat_m = available_methods(mat_expr, &env);
        assert_eq!(mat_m.len(), 7);
        let det = generate_steps_by_method(mat_expr, "mat_det_formula", &env).unwrap();
        assert!(matches!(
            det,
            MethodStepsOutput::MatrixVisual {
                ref summary_latex,
                visual: MatrixVisualTrace::Det2x2 { .. },
                ..
            } if summary_latex == "-2"
        ));
        let inv_out = generate_steps_by_method(mat_expr, "mat_inv_adjoin", &env).unwrap();
        assert!(matches!(
            inv_out,
            MethodStepsOutput::MatrixVisual {
                visual: MatrixVisualTrace::Inv2x2Adjoin { singular: false, inv_latex: Some(_), .. },
                ..
            }
        ));

        // Verify A * A^-1 == I exact identity check!
        let mat_val = parse_expr(mat_expr).unwrap().eval(&env).unwrap();
        let inv_val = mat_val.matrix_inverse().unwrap();
        let prod = mat_val.checked_mul(&inv_val).unwrap();
        let eye = ExactValue::Matrix(vec![
            vec![ExactValue::one(), ExactValue::zero()],
            vec![ExactValue::zero(), ExactValue::one()],
        ]);
        assert_eq!(prod, eye);

        // Matrix 3x3 Sarrus visual & anti double-negative (`- (-6)` instead of `- -6`)
        let mat3 = r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}";
        let det3 = generate_steps_by_method(mat3, "mat_det_formula", &env).unwrap();
        assert!(matches!(
            det3,
            MethodStepsOutput::MatrixVisual {
                ref summary_latex,
                visual: MatrixVisualTrace::Det3x3Sarrus { .. },
                ..
            } if summary_latex == "8"
        ));

        // Negative anti-diagonal product must wrap in parens (no `8 - -6`)
        let mat_neg = r"\begin{pmatrix}2 & -3 \\ 2 & 4\end{pmatrix}";
        let det_neg = generate_steps_by_method(mat_neg, "mat_det_formula", &env).unwrap();
        if let MethodStepsOutput::MatrixVisual { steps, .. } = det_neg {
            assert!(!steps[1].right_latex.contains("- -"), "got {}", steps[1].right_latex);
        }

        // Singular 2x2 failsafe on Adjoin inverse: det == 0 returns clear singular visual (never 1/0!)
        let sing_expr = r"\begin{pmatrix}2 & 4 \\ 1 & 2\end{pmatrix}";
        let sing_out = generate_steps_by_method(sing_expr, "mat_inv_adjoin", &env).unwrap();
        assert!(matches!(
            sing_out,
            MethodStepsOutput::MatrixVisual {
                visual: MatrixVisualTrace::Inv2x2Adjoin { singular: true, inv_latex: None, .. },
                ..
            }
        ));

        // 4x4 Sarrus guard: MUST reject Sarrus on 4x4!
        let mat4 = r"\begin{pmatrix}1&0&0&0\\0&1&0&0\\0&0&1&0\\0&0&0&1\end{pmatrix}";
        assert!(generate_steps_by_method(mat4, "mat_det_formula", &env).is_err());

        // KABATAKU compound expression: power -> mul -> add
        let kab = generate_steps_by_method("5 + 3 * 2^2", "expr_kabataku", &env).unwrap();
        assert!(matches!(
            kab,
            MethodStepsOutput::AlgebraVisual {
                ref summary_latex,
                visual: AlgebraVisualTrace::Kabataku { ref frames, .. },
                ref steps,
                ..
            } if summary_latex == "17" && steps.len() >= 4
                && frames.len() == 3
                && frames[0].priority == "pow"
                && frames[1].priority == "mul_div"
                && frames[2].priority == "add_sub"
        ));

        // KABATAKU parentheses MUST run BEFORE outer division!
        let kab_paren =
            generate_steps_by_method(r"\frac{125}{5} \cdot (\frac{2}{3} + \frac{1}{6})", "expr_kabataku", &env)
                .unwrap();
        assert!(matches!(
            kab_paren,
            MethodStepsOutput::AlgebraVisual {
                ref summary_latex,
                visual: AlgebraVisualTrace::Kabataku { ref frames, .. },
                ..
            } if summary_latex == r"\frac{125}{6}"
                && frames.len() == 3
                && frames[0].priority == "paren"
                && frames[0].focus_after_latex == r"\frac{5}{6}"
                && frames[1].priority == "mul_div"
                && frames[1].focus_after_latex == "25"
        ));

        // Trig visual unit circle (both RAD and DEG + undefined tan(90°))
        let trig_rad_m = available_methods(r"sin(\pi / 6)", &env);
        assert!(trig_rad_m.iter().any(|m| m.id == "trig_unit_circle"));
        let tv_rad = generate_steps_by_method(r"sin(\pi / 6)", "trig_unit_circle", &env).unwrap();
        assert!(matches!(tv_rad, MethodStepsOutput::TrigVisual { angle_deg, result_display, .. } if (angle_deg - 30.0).abs() < 1e-6 && result_display == "1/2"));

        crate::expr::with_angle_unit(AngleUnit::Deg, || {
            let tv_deg = generate_steps_by_method("cos(60)", "trig_unit_circle", &env).unwrap();
            assert!(matches!(tv_deg, MethodStepsOutput::TrigVisual { angle_deg, result_display, .. } if (angle_deg - 60.0).abs() < 1e-6 && result_display == "1/2"));
            let tv_tan90 = generate_steps_by_method("tan(90)", "trig_unit_circle", &env).unwrap();
            assert!(matches!(tv_tan90, MethodStepsOutput::TrigVisual { result_display, .. } if result_display == "tak terdefinisi"));
        });

        // Column addition & subtraction (add_bersusun / sub_bersusun)
        let add_m = available_methods("568 + 475", &env);
        assert!(add_m.iter().any(|m| m.id == "add_bersusun"));
        let add_out = generate_steps_by_method("568 + 475", "add_bersusun", &env).unwrap();
        assert!(matches!(add_out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "1043"));

        let sub_m = available_methods("502 - 168", &env);
        assert!(sub_m.iter().any(|m| m.id == "sub_bersusun"));
        let sub_out = generate_steps_by_method("502 - 168", "sub_bersusun", &env).unwrap();
        assert!(matches!(sub_out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "334"));

        let sub_neg = generate_steps_by_method("56 - 93", "sub_bersusun", &env).unwrap();
        assert!(matches!(sub_neg, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "-37"));

        // Fraction binary operations (`frac_visual_op`) + anti-collision with plain integers!
        assert!(!add_m.iter().any(|m| m.id == "frac_visual_op"));
        for (expr, expected_tex) in [
            ("2/3 + 1/4", r"\frac{11}{12}"),
            ("5/6 - 1/3", r"\frac{1}{2}"),
            ("2/3 * 3/4", r"\frac{1}{2}"),
            (r"\frac{3}{4} \div \frac{2}{5}", r"\frac{15}{8}"),
            (r"\frac96\cdot\frac76", r"\frac{7}{4}"),
            (r"\frac96\cdot\frac66", r"\frac{3}{2}"),
            (r"\frac1{12} + \frac{11}{12}", "1"),
            ("2 + 1/3", r"\frac{7}{3}"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "frac_visual_op"),
                "expected frac_visual_op for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "frac_visual_op", &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected result for `{expr}`: {out:?}"
            );
        }

        // Square root prime-pair simplification (`sqrt_simplify`)
        for (expr, expected_tex) in [
            ("sqrt(72)", r"6\sqrt{2}"),
            (r"\sqrt{144}", "12"),
            ("sqrt(30)", r"\sqrt{30}"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "sqrt_simplify"),
                "expected sqrt_simplify for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "sqrt_simplify", &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected sqrt_simplify result for `{expr}`: {out:?}"
            );
        }

        // Exponent laws (`exp_laws`) + coexistence with KABATAKU + anti-collision with plain `2 * 2`!
        let plain_mul = available_methods("2 * 2", &env);
        assert!(!plain_mul.iter().any(|m| m.id == "exp_laws"));

        for (expr, expected_tex) in [
            ("2^2 * 2^2", "16"),
            (r"2^3 \cdot 2^4", "128"),
            ("2^5 / 2^2", "8"),
            (r"\frac{3^2}{3^5}", r"\frac{1}{27}"),
            ("(2^3)^2", "64"),
            ("4^2 * 2^3", "128"),
            ("2^10 * 2^5 / 2^12", "8"),
            ("2^100 * 2^50 / 2^145", "32"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "exp_laws"),
                "expected exp_laws for `{expr}`"
            );
            assert!(
                ms.iter().any(|m| m.id == "expr_kabataku"),
                "expected expr_kabataku coexistence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "exp_laws", &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected exp_laws result for `{expr}`: {out:?}"
            );
        }

        // KABATAKU upgrades: rad_ops, log_laws, dec_bersusun, dist_factor (each coexisting with KABATAKU!)
        for (expr, method_id, expected_tex) in [
            ("sqrt(12) + sqrt(27)", "rad_ops", r"5\sqrt{3}"),
            (r"\frac{6}{\sqrt3}", "rad_ops", r"2\sqrt{3}"),
            ("sqrt(8) * sqrt(2)", "rad_ops", "4"),
            ("log(4) + log(25)", "log_laws", "2"),
            ("log(200) - log(2)", "log_laws", "2"),
            ("ln(e^5)", "log_laws", "5"),
            ("12.5 + 3.75", "dec_bersusun", r"\frac{65}{4}"),
            ("10.2 - 4.85", "dec_bersusun", r"\frac{107}{20}"),
            ("2.4 * 1.5", "dec_bersusun", r"\frac{18}{5}"),
            ("7 * 18 + 7 * 12", "dist_factor", "210"),
            (r"15 \cdot 43 - 15 \cdot 23", "dist_factor", "300"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == method_id),
                "expected {method_id} for `{expr}`, got {ms:?}"
            );
            assert!(
                ms.iter().any(|m| m.id == "expr_kabataku"),
                "expected KABATAKU coexistence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, method_id, &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected {method_id} result for `{expr}`: {out:?}"
            );
        }
        // Anti-collision: plain fraction `1/2 + 1/4` MUST NOT trigger dec_bersusun!
        assert!(!available_methods("1/2 + 1/4", &env).iter().any(|m| m.id == "dec_bersusun"));

        // Exact log-identity in main evaluator (`log(200) - log(2) = 2` exact!)
        let log_sub = crate::expr::parse_expr("log(200) - log(2)").unwrap().eval(&env).unwrap();
        assert_eq!(log_sub, ExactValue::from_int(2));
        assert!(log_sub.is_exact());
        let log_add = crate::expr::parse_expr("log(4) + log(25)").unwrap().eval(&env).unwrap();
        assert_eq!(log_add, ExactValue::from_int(2));
        assert!(log_add.is_exact());

        // Inexact KABATAKU (`log(4) + log(25)^2`) must format cleanly (<= 6 decimal places, no 32-digit noise!)
        // and label conclusion honestly as `is_exact: false` ("Hasil pendekatan (desimal)").
        let kab_dec = generate_steps_by_method("log(4) + log(25)^2", "expr_kabataku", &env).unwrap();
        assert!(matches!(
            kab_dec,
            MethodStepsOutput::AlgebraVisual {
                ref summary_latex,
                visual: AlgebraVisualTrace::Kabataku { is_exact: false, .. },
                ref steps,
                ..
            } if summary_latex == "2.556296"
                && steps.last().is_some_and(|s| s.description.contains("pendekatan"))
        ));

        // Factorial cancellation & combinatorics (`fact_comb`) + postfix `!` + case-insensitive `nCr`/`nPr`
        for (expr, expected_tex) in [
            ("7! / 5!", "42"),
            (r"\frac{7!}{5!}", "42"),
            ("10! / (3! * 7!)", "120"),
            ("ncr(10, 3)", "120"),
            ("nCr(10, 3)", "120"),
            ("npr(5, 3)", "60"),
            ("nPr(5, 3)", "60"),
            ("5!", "120"),
            ("100! / 98!", "9900"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "fact_comb"),
                "expected fact_comb for `{expr}`, got {ms:?}"
            );
            assert!(
                ms.iter().any(|m| m.id == "expr_kabataku"),
                "expected KABATAKU coexistence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "fact_comb", &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected fact_comb result for `{expr}`: {out:?}"
            );
        }

        // Indonesian Sengkedan Table (`nt_sengkedan`) for `gcd`, `FPB`, `lcm`, `KPK` + huge grouped compression
        for (expr, expected_tex, expect_egcd) in [
            ("gcd(24, 36)", "12", true),
            ("FPB(24, 36)", "12", true),
            ("lcm(12, 18)", "36", false),
            ("KPK(12, 18)", "36", false),
            ("gcd(7, 11)", "1", true),
            ("gcd(12000000, 9000000)", "3000000", true),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "nt_sengkedan"),
                "expected nt_sengkedan for `{expr}`, got {ms:?}"
            );
            assert_eq!(
                ms.iter().any(|m| m.id == "nt_egcd"),
                expect_egcd,
                "unexpected nt_egcd presence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "nt_sengkedan", &env).unwrap();
            let MethodStepsOutput::StepsList {
                summary_latex,
                steps,
                ..
            } = out
            else {
                panic!("expected StepsList for nt_sengkedan `{expr}`");
            };
            assert_eq!(summary_latex, expected_tex, "wrong summary for `{expr}`");
            // Anti-DOM-flood check: grouped rows for huge `12000000, 9000000` must stay <= 12 rows!
            let row_part = steps[0].left_latex.split('|').nth(6).unwrap_or("");
            let row_count = if row_part.is_empty() {
                0
            } else {
                row_part.split(';').count()
            };
            assert!(
                row_count <= 12,
                "sengkedan exceeded 12 rows ({row_count}) for `{expr}`"
            );
        }

        // Visual percentage & discount/tax (`pct_visual`) + anti-collision against plain `25/100 * 800`
        for (expr, expected_tex) in [
            ("25% * 800", "200"),
            (r"25\% \cdot 800", "200"),
            ("200 * (1 - 15%)", "170"),
            ("200 - 15% * 200", "170"),
            ("150 * (1 + 10%)", "165"),
            ("150 + 10% * 150", "165"),
            ("12.5% * 400", "50"),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "pct_visual"),
                "expected pct_visual for `{expr}`, got {ms:?}"
            );
            assert!(
                !ms.iter().any(|m| m.id == "frac_visual_op"),
                "pct_visual `{expr}` must NOT collide with frac_visual_op!"
            );
            assert!(
                ms.iter().any(|m| m.id == "expr_kabataku"),
                "expected KABATAKU coexistence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "pct_visual", &env).unwrap();
            assert!(
                matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
                "unexpected pct_visual result for `{expr}`: {out:?}"
            );
        }
        assert!(
            !available_methods("25/100 * 800", &env)
                .iter()
                .any(|m| m.id == "pct_visual")
        );

        // Finite Sigma & Product Series expansion (`series_expand`) + compression for 100 terms
        for (expr, expected_tex, expect_ellipsis) in [
            (r"\sum_{i=1}^{5} i^2", "55", false),
            (r"\prod_{k=1}^{5} k", "120", false),
            (r"\sum_{i=1}^{100} i", "5050", true),
        ] {
            let ms = available_methods(expr, &env);
            assert!(
                ms.iter().any(|m| m.id == "series_expand"),
                "expected series_expand for `{expr}`, got {ms:?}"
            );
            assert!(
                ms.iter().any(|m| m.id == "expr_kabataku"),
                "expected KABATAKU coexistence for `{expr}`"
            );
            let out = generate_steps_by_method(expr, "series_expand", &env).unwrap();
            let MethodStepsOutput::StepsList {
                summary_latex,
                steps,
                ..
            } = out
            else {
                panic!("expected StepsList for series_expand `{expr}`");
            };
            assert_eq!(summary_latex, expected_tex);
            let payload = &steps[0].left_latex;
            assert_eq!(
                payload.contains(";...;"),
                expect_ellipsis,
                "ellipsis compression mismatch for `{expr}`: {payload}"
            );
        }
    }

    #[test]
    fn expands_integer_power_by_squaring_with_strict_bounds() {
        let env = BTreeMap::new();

        // 8^9 -> 8^2 = 64, 8^4 = 4096, 8^8 = 16777216, 8^9 = 8^8 \cdot 8 = 134217728
        let out_8_9 = generate_steps_by_method("8^9", "expr_kabataku", &env).unwrap();
        let MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } = out_8_9
        else {
            panic!("expected flat StepsList for 8^9");
        };
        assert_eq!(summary_latex, "134217728");
        assert!(steps.iter().any(|s| s.left_latex == "8^{2}" && s.right_latex == "64"));
        assert!(steps.iter().any(|s| s.left_latex == "8^{4}" && s.right_latex == "4096"));
        assert!(steps.iter().any(|s| s.left_latex == "8^{8}" && s.right_latex == r"16\,777\,216"));
        assert!(
            steps
                .iter()
                .any(|s| s.left_latex == "8^{9}" && s.right_latex == r"8^{8} \cdot 8 = 134\,217\,728")
        );
        // Must not append a duplicate trailing `Hasil akhir eksak` row when the last step already concludes `8^9`.
        assert_eq!(steps.len(), 5, "8^9 should not repeat final conclusion row: {steps:?}");
        assert_eq!(steps.last().unwrap().kind, LinearStepKind::Conclude);

        // Small power 2^3 -> 2 natural computation rows (plus Initial + Conclude)
        let out_2_3 = generate_steps_by_method("2^3", "expr_kabataku", &env).unwrap();
        let MethodStepsOutput::StepsList {
            summary_latex: s23,
            steps: st23,
            ..
        } = out_2_3
        else {
            panic!("expected flat StepsList for 2^3");
        };
        assert_eq!(s23, "8");
        assert_eq!(st23.len(), 4);

        // Guard: 8^50 exceeds n <= 32, must NOT expand into squaring chain, must NOT repeat 46-digit number in description,
        // and must NOT duplicate trailing `Hasil akhir eksak` row.
        let out_8_50 = generate_steps_by_method("8^50", "expr_kabataku", &env).unwrap();
        let steps_50 = match out_8_50 {
            MethodStepsOutput::AlgebraVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected output for 8^50: {other:?}"),
        };
        assert_eq!(
            steps_50.len(),
            2,
            "8^50 should have Initial + single exact evaluation step (no duplicate Conclude), got: {steps_50:?}"
        );
        assert!(
            !steps_50.iter().any(|s| s.description.contains("1427247692705959881058285969449495136382746624")),
            "8^50 description must not repeat 46-digit number: {steps_50:?}"
        );
        assert!(
            !steps_50.iter().any(|s| s.description == "Hasil akhir eksak"),
            "8^50 must not duplicate trailing Hasil akhir eksak row: {steps_50:?}"
        );

        // Guard: 100^30 has n <= 32 but 61 digits (> 50), must NOT expand
        let out_100_30 = generate_steps_by_method("100^30", "expr_kabataku", &env).unwrap();
        let step_count_digits = match out_100_30 {
            MethodStepsOutput::AlgebraVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps.len(),
            other => panic!("unexpected output for 100^30: {other:?}"),
        };
        assert!(
            step_count_digits <= 3,
            "100^30 (> 50 digits) should stay concise, got {step_count_digits} steps"
        );
    }

    #[test]
    fn routes_det_of_matrix_to_determinant_and_matrix_methods() {
        let env = BTreeMap::new();
        let expr = r"det(\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix})";
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "mat_det_formula"),
            "det(3x3) must offer mat_det_formula (Sarrus), got: {ms:?}"
        );
        assert!(
            ms.iter().any(|m| m.id == "mat_rref"),
            "det(3x3) must offer mat_rref (Gauss-Jordan), got: {ms:?}"
        );
        assert_eq!(
            ms[0].id, "mat_det_formula",
            "mat_det_formula should be primary method for det(Matrix)"
        );

        let out = generate_steps_by_method(expr, "mat_det_formula", &env).unwrap();
        let MethodStepsOutput::MatrixVisual { summary_latex, .. } = out else {
            panic!("expected MatrixVisual for det(3x3)");
        };
        assert_eq!(summary_latex, "25");

        // RREF and LU should also resolve inner matrix cleanly
        assert!(generate_steps_by_method(expr, "mat_rref", &env).is_ok());
        assert!(generate_steps_by_method(expr, "mat_lu", &env).is_ok());
    }

    #[test]
    fn wave2_quadratic_sub_steps_cover_factoring_completing_and_abc_radical() {
        let env = BTreeMap::new();
        let assert_clean_sub_steps = |steps: &[LinearStep], ctx: &str| {
            for st in steps {
                assert!(
                    st.sub_steps.len() <= 8,
                    "{ctx}: sub_steps must stay <= 8, got {}",
                    st.sub_steps.len()
                );
                for sub in &st.sub_steps {
                    assert!(
                        sub.sub_steps.is_empty(),
                        "{ctx}: sub_steps must stay strictly 1-level flat"
                    );
                    // Balanced `$` inline math delimiters in descriptions
                    assert_eq!(
                        sub.description.matches('$').count() % 2,
                        0,
                        "{ctx}: unbalanced $ in sub description: {}",
                        sub.description
                    );
                }
                assert_eq!(
                    st.description.matches('$').count() % 2,
                    0,
                    "{ctx}: unbalanced $ in step description: {}",
                    st.description
                );
            }
        };

        // 1. Pemfaktoran with a != 1: 2x^2 + 5x + 2 = 0 -> middle-term split & grouping
        let out_fac = generate_steps_by_method("2x^2 + 5x + 2 = 0", "quad_factor", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: fac_steps, .. } = out_fac else {
            panic!("expected AlgebraVisual for quad_factor");
        };
        assert_clean_sub_steps(&fac_steps, "quad_factor");
        assert!(
            fac_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("a \\cdot c")),
            "quad_factor must verify ac product in sub_steps: {:?}",
            fac_steps[1].sub_steps
        );
        assert!(
            fac_steps[2]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains("2x^2") && s.left_latex.contains("4x")),
            "quad_factor a != 1 must show middle-term splitting in sub_steps: {:?}",
            fac_steps[2].sub_steps
        );
        assert!(
            fac_steps[2]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"\left(2x + 1\right)\left(x + 2\right)")),
            "quad_factor a != 1 must show grouped factors (2x+1)(x+2): {:?}",
            fac_steps[2].sub_steps
        );

        // 2. Melengkapkan kuadrat: x^2 + 6x + 5 = 0
        let out_cs = generate_steps_by_method("x^2 + 6x + 5 = 0", "quad_complete", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: cs_steps, .. } = out_cs else {
            panic!("expected AlgebraVisual for quad_complete");
        };
        assert_clean_sub_steps(&cs_steps, "quad_complete");
        assert!(
            cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains(r"\frac{b}{2a}")),
            "quad_complete must show b/(2a) in sub_steps: {:?}",
            cs_steps[1].sub_steps
        );
        assert!(
            cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("= 9")),
            "quad_complete must show (b/2a)^2 = 9 in sub_steps: {:?}",
            cs_steps[1].sub_steps
        );
        assert!(
            cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("-5 + 9 = 4")),
            "quad_complete must show RHS addition -5 + 9 = 4: {:?}",
            cs_steps[1].sub_steps
        );

        // 3. Rumus ABC with non-square radical discriminant: x^2 - 4x - 8 = 0 => D = 16 - 4(1)(-8) = 48, sqrt(48) = 4*sqrt(3)
        let out_abc = generate_steps_by_method("x^2 - 4x - 8 = 0", "quad_abc", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: abc_steps, .. } = out_abc else {
            panic!("expected AlgebraVisual for quad_abc");
        };
        assert_clean_sub_steps(&abc_steps, "quad_abc");
        assert!(
            abc_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("4 \\cdot 1 \\cdot \\left(-8\\right)")),
            "quad_abc discriminant must show Show-Before-Eval substitution: {:?}",
            abc_steps[1].sub_steps
        );
        assert!(
            abc_steps[2].sub_steps.iter().any(|s| s.left_latex.contains(r"\sqrt{48} = 4\sqrt{3}")),
            "quad_abc must simplify sqrt(48) = 4*sqrt(3) in sub_steps: {:?}",
            abc_steps[2].sub_steps
        );
        assert!(
            abc_steps[3].sub_steps.len() == 2
                && abc_steps[3].sub_steps.iter().any(|s| s.left_latex.contains("x_1"))
                && abc_steps[3].sub_steps.iter().any(|s| s.left_latex.contains("x_2")),
            "quad_abc conclude step must separate x_1 and x_2 in sub_steps: {:?}",
            abc_steps[3].sub_steps
        );

        // Guard: simple linear equation `2x = 6` must NOT attach unnecessary sub_steps
        let out_lin = generate_steps_by_method("2x = 6", "linear_balance", &env).unwrap();
        let lin_steps = match out_lin {
            MethodStepsOutput::AlgebraVisual { steps, .. }
            | MethodStepsOutput::StepsList { steps, .. } => steps,
            other => panic!("unexpected linear output: {other:?}"),
        };
        assert!(
            lin_steps.iter().all(|s| s.sub_steps.is_empty()),
            "trivial linear equation must keep sub_steps empty: {lin_steps:?}"
        );
    }

    #[test]
    fn wave2_kabataku_fraction_sub_steps_and_plain_integer_guard() {
        let env = BTreeMap::new();
        let out = generate_steps_by_method("5/6 + 3/4 + 18/24", "expr_kabataku", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual {
            summary_latex,
            steps,
            visual: AlgebraVisualTrace::Kabataku { frames, .. },
            ..
        } = out
        else {
            panic!("expected AlgebraVisual Kabataku for 5/6 + 3/4 + 18/24");
        };
        assert_eq!(summary_latex, r"\frac{7}{3}");

        // 1. `18/24 -> 3/4` uses `"Sederhanakan pecahan"` label & FPB(18, 24) = 6 sub_steps
        let simp_frame = frames
            .iter()
            .find(|f| f.op_label.contains("Sederhanakan pecahan"))
            .expect("expected Sederhanakan pecahan frame for 18/24");
        let simp_step = &steps[simp_frame.step_idx];
        assert!(simp_step.description.starts_with("Sederhanakan pecahan"));
        assert!(
            simp_step
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"\operatorname{FPB}(18, 24) = 6")),
            "expected FPB(18, 24) = 6 in sub_steps: {:?}",
            simp_step.sub_steps
        );
        assert!(
            simp_step
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"\frac{18 \div 6}{24 \div 6} = \frac{3}{4}")),
            "expected 18÷6 / 24÷6 = 3/4 in sub_steps: {:?}",
            simp_step.sub_steps
        );

        // 2. `19/12 + 3/4 -> 7/3` exposes raw unreduced `28/12` before FPB(28, 12) = 4 -> `7/3`
        let final_add_step = steps
            .iter()
            .find(|s| s.sub_steps.iter().any(|sub| sub.left_latex.contains(r"\frac{28}{12}")))
            .expect("expected raw unreduced 28/12 in sub_steps");
        assert!(
            final_add_step
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"\frac{28 \div 4}{12 \div 4} = \frac{7}{3}")),
            "expected FPB reduction 28/12 -> 7/3 in sub_steps: {:?}",
            final_add_step.sub_steps
        );

        // 3. Fraction division inside KABATAKU (`(1/2) / (3/4) + 1/3`) shows flip-and-multiply
        let out_div =
            generate_steps_by_method("(1/2) / (3/4) + 1/3", "expr_kabataku", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual {
            steps: div_steps, ..
        } = out_div
        else {
            panic!("expected AlgebraVisual for fraction division KABATAKU");
        };
        assert!(
            div_steps
                .iter()
                .any(|s| s.sub_steps.iter().any(|sub| sub.left_latex.contains(r"\div") && sub.left_latex.contains(r"\frac{4}{3}"))),
            "expected flip-and-multiply sub_step for (1/2)/(3/4): {div_steps:?}"
        );

        // 4. All sub_steps are 1-level flat and <= 8 rows
        for st in steps.iter().chain(div_steps.iter()) {
            assert!(st.sub_steps.len() <= 8);
            assert!(st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()));
        }

        // 5. Guard: plain integer arithmetic (`2 + 3 * 4`) must NOT emit sub_steps
        let out_int = generate_steps_by_method("2 + 3 * 4", "expr_kabataku", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual {
            steps: int_steps, ..
        } = out_int
        else {
            panic!("expected AlgebraVisual for 2 + 3 * 4");
        };
        assert!(
            int_steps.iter().all(|s| s.sub_steps.is_empty()),
            "plain integer KABATAKU must keep sub_steps empty: {int_steps:?}"
        );
    }

    #[test]
    fn wave3_sarrus_3x3_and_adjoin_2x2_attach_flat_sub_steps() {
        let env = BTreeMap::new();

        // 1. Determinan 3x3 Sarrus: [[2, 1, 3], [4, 2, 1], [1, 3, 2]] -> S_+ and S_- expose 3 diagonal products each
        let expr3 = r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}";
        let out_sarrus = generate_steps_by_method(expr3, "mat_det_formula", &env).unwrap();
        let MethodStepsOutput::MatrixVisual {
            summary_latex,
            steps: sarrus_steps,
            ..
        } = out_sarrus
        else {
            panic!("expected MatrixVisual for Sarrus 3x3");
        };
        assert_eq!(summary_latex, "25");
        assert_eq!(sarrus_steps[1].sub_steps.len(), 3, "S_+ must expose 3 main diagonal products");
        assert_eq!(sarrus_steps[2].sub_steps.len(), 3, "S_- must expose 3 secondary diagonal products");
        assert!(
            sarrus_steps[1]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"2 \cdot 2 \cdot 2 = 8")),
            "S_+ must show 2 * 2 * 2 = 8: {:?}",
            sarrus_steps[1].sub_steps
        );
        assert!(
            sarrus_steps[1]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"3 \cdot 4 \cdot 3 = 36")),
            "S_+ must show 3 * 4 * 3 = 36: {:?}",
            sarrus_steps[1].sub_steps
        );
        assert!(
            sarrus_steps
                .iter()
                .all(|st| st.sub_steps.len() <= 8 && st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()))
        );

        // 2. Invers Adjoin 2x2: [[4, 7], [2, 6]] -> det = 24 - 14 = 10, 4 element scaling sub_steps
        let expr2 = r"\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix}";
        let out_inv = generate_steps_by_method(expr2, "mat_inv_adjoin", &env).unwrap();
        let MethodStepsOutput::MatrixVisual {
            steps: inv_steps, ..
        } = out_inv
        else {
            panic!("expected MatrixVisual for Inv Adjoin 2x2");
        };
        assert_eq!(inv_steps[0].sub_steps.len(), 2, "det(A) step must show ad, bc, and ad - bc");
        assert!(
            inv_steps[0]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"4 \cdot 6 = 24") && s.left_latex.contains(r"7 \cdot 2 = 14")),
            "det(A) sub_steps must show Show-Before-Eval ad and bc: {:?}",
            inv_steps[0].sub_steps
        );
        assert_eq!(inv_steps[2].sub_steps.len(), 4, "scalar multiply step must show all 4 elements");
        assert!(
            inv_steps[2]
                .sub_steps
                .iter()
                .any(|s| s.left_latex.contains(r"\frac{1}{10} \cdot 6 = \frac{3}{5}")),
            "expected element (1,1) scaling 1/10 * 6 = 3/5: {:?}",
            inv_steps[2].sub_steps
        );
        assert!(
            inv_steps
                .iter()
                .all(|st| st.sub_steps.len() <= 8 && st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()))
        );
    }

    #[test]
    fn wave5_sqrt_exp_and_log_laws_preserve_payloads_and_attach_sub_steps() {
        let env = BTreeMap::new();

        // 1. sqrt(72) = sqrt(36 * 2) = 6*sqrt(2), payload `sqrt(72)` stays intact
        let MethodStepsOutput::StepsList {
            summary_latex: s72,
            steps: st72,
            ..
        } = generate_steps_by_method("sqrt(72)", "sqrt_simplify", &env).unwrap()
        else {
            panic!("expected StepsList for sqrt(72)");
        };
        assert_eq!(st72[0].left_latex, "sqrt(72)");
        assert!(s72.contains("6") && s72.contains(r"\sqrt{2}"));
        assert_eq!(st72[0].sub_steps.len(), 2);
        assert!(st72[0].sub_steps[0].left_latex.contains(r"\sqrt{36 \cdot 2}"));

        // Square-free sqrt(10) has empty sub_steps (no jump)
        let MethodStepsOutput::StepsList { steps: st10, .. } =
            generate_steps_by_method("sqrt(10)", "sqrt_simplify", &env).unwrap()
        else {
            panic!("expected StepsList for sqrt(10)");
        };
        assert!(st10[0].sub_steps.is_empty());

        // 2. exp_laws: 2^2 * 2^3 -> chain payload stays intact + sub_steps
        let MethodStepsOutput::StepsList { steps: exp_st, .. } =
            generate_steps_by_method("2^2 * 2^3", "exp_laws", &env).unwrap()
        else {
            panic!("expected StepsList for exp_laws");
        };
        assert!(exp_st[0].left_latex.starts_with("chain|2|"));
        assert!(!exp_st[0].sub_steps.is_empty());

        // 3. log_laws: log(4) + log(25) -> combine payload stays intact + sub_steps
        let MethodStepsOutput::StepsList { steps: log_st, .. } =
            generate_steps_by_method("log(4) + log(25)", "log_laws", &env).unwrap()
        else {
            panic!("expected StepsList for log_laws");
        };
        assert!(log_st[0].left_latex.starts_with("combine|log|+|4|25|"));
        assert_eq!(log_st[0].sub_steps.len(), 2);

        for all in [st72, st10, exp_st, log_st] {
            for st in &all {
                assert_eq!(st.description.matches('$').count() % 2, 0);
                assert!(st.sub_steps.len() <= 8);
                for sub in &st.sub_steps {
                    assert!(sub.sub_steps.is_empty());
                    assert_eq!(sub.description.matches('$').count() % 2, 0);
                }
            }
        }
    }
}
