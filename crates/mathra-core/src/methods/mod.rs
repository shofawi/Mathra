use serde::{Deserialize, Serialize};

use crate::calculus::IntegralVisualTrace;
use crate::human_methods::HumanVisualTrace;
use crate::inequality::InequalityVisualTrace;
use crate::piecewise::PiecewiseVisualTrace;
use crate::radix::RadixVisualTrace;
use crate::steps::{ColumnMulTrace, LinearStep, PorogapitTrace};

mod algebra;
mod arithmetic;
mod discrete_trig;
mod matrix;
mod polynomial;
mod router;
mod spotlight;

#[cfg(test)]
mod tests;

pub use router::{available_methods, generate_steps_by_method};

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
    PiecewiseVisual {
        method_title: String,
        summary_latex: String,
        visual: PiecewiseVisualTrace,
        steps: Vec<LinearStep>,
    },
}
