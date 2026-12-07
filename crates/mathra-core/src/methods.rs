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
use crate::equation::{EquationOutcome, is_equation_str, solve_equation_str};
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    AngleUnit, BinaryOp, Expr, current_angle_unit, extract_integer_binary_pair,
    has_unfilled_placeholder, parse_expr, sanitize_latex_decorations, split_top_level_equation,
    try_eval_exact_special_call,
};
use crate::inequality::{InequalityVisualTrace, generate_inequality_steps, is_inequality_str};
use crate::linalg::{
    generate_eigen_steps, generate_gram_schmidt_steps, generate_lu_steps, generate_svd_steps,
};
use crate::number_theory::{generate_egcd_steps, generate_prime_factor_steps};
use crate::ode_num::{generate_newton_raphson_steps, generate_ode_rk4_steps, is_ode_str};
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
}

/// Inspects an expression/equation and returns all mathematically valid solving methods
/// ordered from most intuitive to most general.
#[must_use]
pub fn available_methods(expression: &str, env: &BTreeMap<String, ExactValue>) -> Vec<MethodInfo> {
    if has_unfilled_placeholder(expression) {
        return Vec::new();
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

    // 3. Integer multiplication (`a * b`) -> Bersusun SVG & Distributif Nilai Tempat.
    if let Some((_, BinaryOp::Mul, _)) = extract_integer_binary_pair(&cleaned) {
        methods.push(MethodInfo {
            id: "mul_bersusun".into(),
            title: "Perkalian Bersusun (SVG)".into(),
            subtitle: "Langkah baris parsial nilai tempat standar".into(),
        });
        methods.push(MethodInfo {
            id: "mul_distributive".into(),
            title: "Distributif Nilai Tempat".into(),
            subtitle: "Urai pengali jadi puluhan + satuan".into(),
        });
    }

    // 4. Matrix, Trig Visual, or general compound expression.
    if let Ok(ast) = parse_expr(&cleaned) {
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
            if let Some((r, c)) = val.matrix_dims() {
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
                // `gcd(a, b)` or `egcd(a, b)` -> Extended Euclidean Algorithm (Bézout).
                if let Expr::Call { name, args } = &ast
                    && matches!(name.as_str(), "gcd" | "egcd")
                    && args.len() == 2
                {
                    methods.push(MethodInfo {
                        id: "nt_egcd".into(),
                        title: "Algoritma Euclid diperluas (Bézout)".into(),
                        subtitle: "Cari FPB serta koefisien ax + by = FPB".into(),
                    });
                }
                if methods.is_empty() && !matches!(ast, Expr::Literal(_) | Expr::Var(_)) {
                    methods.push(MethodInfo {
                        id: "expr_kabataku".into(),
                        title: "Urutan Operasi (KABATAKU)".into(),
                        subtitle: "Evaluasi bertahap dari kurung/pangkat hingga akhir".into(),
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
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            generate_matrix_rref_steps(&val)
        }
        "mat_eigen" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            generate_eigen_steps(&val)
        }
        "mat_lu" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            generate_lu_steps(&val)
        }
        "mat_svd" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
            generate_svd_steps(&val)
        }
        "mat_gram_schmidt" => {
            let ast = parse_expr(&cleaned)?;
            let val = ast.eval(env)?;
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
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Bentuk segitiga siku-siku: tinggi = sin(θ), alas = cos(θ)".into(),
            left_latex: sin_cos_pair.clone(),
            right_latex: sin_cos_pair,
        },
    ];
    if name == "tan" {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hitung kemiringan tan(θ) = tinggi ÷ alas = sin(θ) ÷ cos(θ)".into(),
            left_latex: format!(r"\tan({deg_tex}) = \frac{{{sin_latex}}}{{{cos_latex}}}"),
            right_latex: result_latex.clone(),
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

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Bentuk standar persamaan kuadrat ax² + bx + c = 0".into(),
            left_latex: standard_lhs.clone(),
            right_latex: "0".into(),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!(
                "Cari pasangan p, q dengan p + q = {} dan p × q = {}",
                b.to_latex(),
                ac.to_latex()
            ),
            left_latex: format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
            right_latex: format!("p = {},\\ q = {}", p_val.to_latex(), q_val.to_latex()),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Faktorkan ke bentuk perkalian faktor linear".into(),
            left_latex: factored.clone(),
            right_latex: "0".into(),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Setarakan tiap faktor dengan nol untuk memperoleh akar".into(),
            left_latex: if r1 == r2 {
                variable.clone()
            } else {
                format!("{variable}_1,\\ {variable}_2")
            },
            right_latex: if r1 == r2 {
                r1.to_latex()
            } else {
                format!("{},\\ {}", r1.to_latex(), r2.to_latex())
            },
        },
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

    let mut steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Bagi kedua ruas dengan a dan pindahkan konstanta ke kanan".into(),
            left_latex: init_lhs_latex.clone(),
            right_latex: neg_c_over_a.to_latex(),
        },
        LinearStep {
            kind: LinearStepKind::MoveConstantTerm,
            description: format!(
                "Tambahkan (b / 2a)² = {} pada kedua ruas",
                half_p_sq.to_latex()
            ),
            left_latex: binom.clone(),
            right_latex: rhs_sq.to_latex(),
        },
    ];

    let no_real_roots = rhs_sq.is_negative();
    let sqrt_rhs_latex = if no_real_roots {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Ruas kanan negatif: kuadrat bilangan real tidak mungkin negatif".into(),
            left_latex: variable.clone(),
            right_latex: r"\emptyset".into(),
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
        });
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Selesaikan untuk memperoleh akar eksak".into(),
            left_latex: if roots.len() == 1 {
                variable.clone()
            } else {
                format!("{variable}_1,\\ {variable}_2")
            },
            right_latex: roots
                .iter()
                .map(ExactValue::to_latex)
                .collect::<Vec<_>>()
                .join(r",\ "),
        });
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
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Cari FPB({a}, {b}) = {g}, lalu bagi pembilang & penyebut dengan {g}"),
            left_latex: format!(r"\frac{{{a} \div {g}}}{{{b} \div {g}}}"),
            right_latex: format!(r"\frac{{{num_red}}}{{{den_red}}}"),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Bentuk paling sederhana eksak".into(),
            left_latex: format!(r"\frac{{{a}}}{{{b}}}"),
            right_latex: result_latex.clone(),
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
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Hitung luas tiap kotak parsial dengan sifat distributif".into(),
            left_latex: dist_terms,
            right_latex: partial_sums,
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Jumlahkan seluruh luas kotak parsial".into(),
            left_latex: format!(r"{a} \times {b}"),
            right_latex: total.to_string(),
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

fn generate_matrix_det_steps(
    cleaned: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let val = parse_expr(cleaned)?.eval(env)?;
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
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Hitung hasil kali kedua diagonal".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!("{} - {}", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan untuk dapat determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: det.to_latex(),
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
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Salin kolom 1 dan kolom 2 ke sebelah kanan matriks (Aturan Sarrus)".into(),
                left_latex: r"\text{Susun kolom bantu Sarrus (3×5)}".into(),
                right_latex: r"\text{Susun kolom bantu Sarrus (3×5)}".into(),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Kalikan 3 diagonal kanan bawah (hijau +) lalu jumlahkan".into(),
                left_latex: r"S_+".into(),
                right_latex: format!(
                    "{} + {} + {} = {}",
                    pos_products_latex[0],
                    fmt_sub_rhs_latex(&p2),
                    fmt_sub_rhs_latex(&p3),
                    pos_sum.to_latex()
                ),
            },
            LinearStep {
                kind: LinearStepKind::CombineLikeTerms,
                description: "Kalikan 3 diagonal kiri bawah (merah −) lalu jumlahkan".into(),
                left_latex: r"S_-".into(),
                right_latex: format!(
                    "{} + {} + {} = {}",
                    neg_products_latex[0],
                    fmt_sub_rhs_latex(&n2),
                    fmt_sub_rhs_latex(&n3),
                    neg_sum.to_latex()
                ),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kurangkan S₊ − S₋ untuk dapat determinan eksak".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!(
                    "{} - {} = {}",
                    pos_sum.to_latex(),
                    fmt_sub_rhs_latex(&neg_sum),
                    det.to_latex()
                ),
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

    // Failsafe: singular matrix (det == 0) explains clearly why no inverse exists instead of `1/0`.
    if det.is_zero() {
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Hitung determinan det(A) = ad − bc terlebih dulu".into(),
                left_latex: r"\det(A)".into(),
                right_latex: format!("{} - {} = 0", ad.to_latex(), fmt_sub_rhs_latex(&bc)),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Determinan bernilai 0 (matriks singular), jadi matriks tidak memiliki invers".into(),
                left_latex: r"A^{-1}".into(),
                right_latex: r"\text{Tidak ada (singular)}".into(),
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

    let adj = ExactValue::Matrix(adj_m);
    let inv = val.matrix_inverse()?;
    let inv_latex = if let ExactValue::Matrix(im) = &inv {
        Some([
            [im[0][0].to_latex(), im[0][1].to_latex()],
            [im[1][0].to_latex(), im[1][1].to_latex()],
        ])
    } else {
        None
    };

    let steps = vec![
        LinearStep {
            kind: LinearStepKind::Initial,
            description: "Hitung determinan det(A) = ad − bc".into(),
            left_latex: r"\det(A)".into(),
            right_latex: format!(
                "{} - {} = {}",
                ad.to_latex(),
                fmt_sub_rhs_latex(&bc),
                det.to_latex()
            ),
        },
        LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: "Bentuk adjoin: tukar posisi a ⇄ d, lalu balik tanda b dan c".into(),
            left_latex: r"\operatorname{adj}(A)".into(),
            right_latex: adj.to_latex(),
        },
        LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: format!("Bagi semua elemen adjoin dengan det(A) = {det}"),
            left_latex: r"A^{-1}".into(),
            right_latex: format!(r"\frac{{1}}{{{}}} {}", det.to_latex(), adj.to_latex()),
        },
        LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hasil invers matriks eksak".into(),
            left_latex: r"A^{-1}".into(),
            right_latex: inv.to_latex(),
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

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Ekspresi awal".into(),
        left_latex: initial_expr_latex.clone(),
        right_latex: initial_expr_latex.clone(),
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
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Hasil akhir eksak".into(),
        left_latex: initial_expr_latex.clone(),
        right_latex: final_latex.clone(),
    });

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
                desc: format!("Substitusi nilai variabel `{name}` = {v}"),
                focus_before_latex: expr.to_latex(),
                focus_after_latex: after,
                replacement: Expr::Literal(v),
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
                        "Nilai eksak {name}({}) = {exact_val}",
                        args[0].to_plain_string()
                    ),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(exact_val),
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
                    desc: format!("Hitung fungsi `{name}`"),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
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
                let v = expr.eval(env)?;
                let after = v.to_latex();
                if matches!(op, BinaryOp::Div) && after == expr.to_latex() {
                    return Ok(());
                }
                let (op_word, op_title, base_prio) = match op {
                    BinaryOp::Pow => ("pangkat", "Pangkat", "pow"),
                    BinaryOp::Mul => ("perkalian", "Perkalian", "mul_div"),
                    BinaryOp::Div => ("pembagian", "Pembagian", "mul_div"),
                    BinaryOp::Add => ("penjumlahan", "Penjumlahan", "add_sub"),
                    BinaryOp::Sub => ("pengurangan", "Pengurangan", "add_sub"),
                };
                let priority = if eff_depth > 0 { "paren" } else { base_prio };
                let op_label = if eff_depth > 0 {
                    format!("Dalam kurung · {op_title}")
                } else {
                    op_title.to_string()
                };
                out.push(KabatakuCandidate {
                    path: path.to_string(),
                    score: eff_depth * 10 + my_prec as usize,
                    priority: priority.into(),
                    op_label,
                    desc: format!("Hitung {op_word}: {} = {v}", expr.to_plain_string()),
                    focus_before_latex: expr.to_latex(),
                    focus_after_latex: after,
                    replacement: Expr::Literal(v),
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

        // Multiplication: bersusun & distributive (Area Model 2x2!)
        let mul = available_methods("23 * 14", &env);
        assert_eq!(mul.len(), 2);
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
    }
}
