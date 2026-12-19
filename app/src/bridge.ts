import { invoke } from "@tauri-apps/api/core";
import { type GraphExprKind, type ImplicitGraphSampleDto, extractClientGraphParameters, sampleImplicitGraphFallback } from "./graph/implicitPlot";
import type { PiecewiseVisualTrace } from "./types/proofPiecewiseTypes";
export type { GraphExprKind, ImplicitGraphSampleDto, PiecewiseVisualTrace };

export interface MathBlock {
  id: string;
  x: number;
  y: number;
  label: string | null;
  expression: string;
  history_trail?: string[];
  on_board?: boolean;
  is_answer?: boolean;
  is_note?: boolean;
  color_tag?: string | null;
  title?: string | null;
  source_block_id?: string | null;
}

export interface MethodInfo {
  id: string;
  title: string;
  subtitle: string;
}

export interface RiemannBar {
  x0: number;
  x1: number;
  y: number;
}

export interface RiemannLevel {
  n: number;
  dx: number;
  sum: number;
  sum_label: string;
  bars: RiemannBar[];
}

export interface StationaryMarker {
  x: number;
  y: number;
  x_latex: string;
  y_latex: string;
  kind: "max" | "min" | "inflection" | string;
  label: string;
  step_idx: number;
}

export interface NewtonIterPoint {
  iter: number;
  step_idx: number;
  x: number;
  fx: number;
  x_next: number;
}

export interface DerivativeSample {
  x: number;
  y: number;
  slope: number;
  second: number;
}

export interface SlopeTick {
  x: number;
  y: number;
  slope: number;
}

export interface OdeStepPoint {
  step_idx: number;
  x: number;
  y: number;
}

export type IntegralVisualTrace =
  | {
      technique: "substitution";
      var: string;
      sub_var: string;
      integrand_latex: string;
      u_latex: string;
      du_latex: string;
      dx_rhs_latex: string;
      subbed_integrand_latex: string;
      integrand_in_u_latex: string;
      antideriv_in_u_latex: string;
      final_latex: string;
    }
  | {
      technique: "tabular_by_parts";
      var: string;
      integrand_latex: string;
      u_latex: string;
      dv_latex: string;
      d_col_latex: string[];
      i_col_latex: string[];
      signs_positive: boolean[];
      diagonal_terms_latex: string[];
      final_latex: string;
    }
  | {
      technique: "single_by_parts";
      var: string;
      integrand_latex: string;
      u_latex: string;
      dv_latex: string;
      du_latex: string;
      v_latex: string;
      uv_latex: string;
      v_du_latex: string;
      final_latex: string;
    }
  | {
      technique: "definite_riemann";
      var: string;
      lower_latex: string;
      upper_latex: string;
      integrand_latex: string;
      lower_val: number;
      upper_val: number;
      reversed: boolean;
      is_exact: boolean;
      antideriv_latex: string | null;
      fa_latex: string | null;
      fb_latex: string | null;
      result_latex: string;
      result_f64: number;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      curve_points: [number, number][];
      shaded_points: [number, number][];
      riemann_levels: RiemannLevel[];
      has_positive: boolean;
      has_negative: boolean;
      conclude_step: number;
    }
  | {
      technique: "stationary_curve";
      var: string;
      expr_latex: string;
      d1_latex: string;
      d2_latex: string;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      curve_points: [number, number][];
      markers: StationaryMarker[];
      summary_latex: string;
      conclude_step: number;
    }
  | {
      technique: "newton_bounce";
      var: string;
      f_latex: string;
      df_latex: string;
      x0: number;
      root_x: number;
      summary_latex: string;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      curve_points: [number, number][];
      iterations: NewtonIterPoint[];
      conclude_step: number;
    }
  | {
      technique: "derivative_tangent";
      var: string;
      order: number;
      rule_label: string;
      f_latex: string;
      d1_latex: string;
      d2_latex: string | null;
      result_latex: string;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      curve_points: [number, number][];
      deriv_curve_points: [number, number][];
      samples: DerivativeSample[];
      default_sample_idx: number;
      conclude_step: number;
    }
  | {
      technique: "limit_approach";
      var: string;
      target_latex: string;
      body_latex: string;
      result_latex: string;
      result_f64: number;
      infinity_dir: number;
      target_f64: number | null;
      is_hole: boolean;
      left_probe_label: string | null;
      right_probe_label: string | null;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      left_curve: [number, number][];
      right_curve: [number, number][];
      conclude_step: number;
    }
  | {
      technique: "ode_rk4_field";
      rhs_latex: string;
      x0: number;
      y0: number;
      x_end: number;
      y_end: number;
      h: number;
      summary_latex: string;
      x_min: number;
      x_max: number;
      y_min: number;
      y_max: number;
      x_ticks: number[];
      y_ticks: number[];
      slope_field: SlopeTick[];
      trajectory: OdeStepPoint[];
      conclude_step: number;
    };

export interface NumberLinePoint {
  label: string;
  latex: string;
  value?: number;
  closed: boolean;
}

export interface NumberLineRegion {
  sample_label: string;
  sample_x?: number;
  sample_eval_label?: string;
  sign: string;
  shaded: boolean;
}

export interface InequalityVisualTrace {
  variable: string;
  kind: "linear" | "quadratic" | "constant" | string;
  flipped: boolean;
  orig_op_symbol: string;
  final_op_symbol: string;
  divisor_label: string | null;
  target_hint: string | null;
  points: NumberLinePoint[];
  regions: NumberLineRegion[];
  solution_latex: string;
}

export type MatrixVisualTrace =
  | {
      mode: "det2x2";
      cells_latex: [[string, string], [string, string]];
      ad_latex: string;
      bc_latex: string;
      det_latex: string;
    }
  | {
      mode: "det3x3_sarrus";
      cells_latex: [[string, string, string], [string, string, string], [string, string, string]];
      pos_products_latex: [string, string, string];
      pos_sum_latex: string;
      neg_products_latex: [string, string, string];
      neg_sum_latex: string;
      det_latex: string;
    }
  | {
      mode: "inv2x2_adjoin";
      orig_latex: [[string, string], [string, string]];
      adj_latex: [[string, string], [string, string]];
      inv_latex: [[string, string], [string, string]] | null;
      ad_latex: string;
      bc_latex: string;
      det_latex: string;
      singular: boolean;
    };

export interface KabatakuFrame {
  step_idx: number;
  priority: "paren" | "pow" | "mul_div" | "add_sub" | string;
  op_label: string;
  highlighted_expr_latex: string;
  focus_before_latex: string;
  focus_after_latex: string;
  after_expr_latex: string;
}

export interface FactorTreeSplit {
  step_idx: number;
  parent: string;
  prime_leaf: string;
  quotient: string;
  quotient_is_prime: boolean;
}

export interface BalanceAction {
  step_idx: number;
  op_latex: string;
  left_after_latex: string;
  right_after_latex: string;
}

export interface CramerVarFrame {
  var: string;
  col_idx: number;
  det_step_idx: number;
  val_step_idx: number;
  replaced_cells: string[][];
  dk_latex: string;
  val_latex: string;
}

export interface ObeFrame {
  step_idx: number;
  op_label: string;
  op_latex: string;
  cells: string[][];
  pivot_cell: [number, number] | null;
  active_row: number | null;
  swap_row: number | null;
}

export interface EuclidRung {
  step_idx: number;
  dividend: string;
  divisor: string;
  quotient: string;
  remainder: string;
  is_zero_rem: boolean;
}

export type AlgebraVisualTrace =
  | {
      mode: "spldv_elimination";
      var_u: string;
      var_v: string;
      eq1_latex: string;
      eq2_latex: string;
      mult1_latex: string;
      mult2_latex: string;
      scaled_eq1_latex: string;
      scaled_eq2_latex: string;
      elim_op: string;
      cancelled_var: string;
      reduced_u_latex: string;
      u_val_latex: string;
      second_stage_label: string;
      second_stage_eq_latex: string;
      v_val_latex: string;
      solution_latex: string;
      is_mixed: boolean;
    }
  | {
      mode: "spldv_substitution";
      var_u: string;
      var_v: string;
      eq1_latex: string;
      eq2_latex: string;
      src_eq_num: number;
      dst_eq_num: number;
      isolated_u_latex: string;
      substituted_eq_latex: string;
      reduced_v_latex: string;
      v_val_latex: string;
      u_val_latex: string;
      solution_latex: string;
    }
  | {
      mode: "linear_transpose";
      variable: string;
      init_lhs_latex: string;
      init_rhs_latex: string;
      moved_var_from_latex: string | null;
      moved_var_to_latex: string | null;
      move_var_step: number | null;
      moved_const_from_latex: string | null;
      moved_const_to_latex: string | null;
      move_const_step: number | null;
      combined_lhs_latex: string;
      combined_rhs_latex: string;
      combine_step: number;
      coeff_latex: string;
      rhs_num_latex: string;
      needs_div: boolean;
      div_step: number | null;
      solution_latex: string;
      conclude_step: number;
    }
  | {
      mode: "quadratic_factor";
      variable: string;
      standard_lhs_latex: string;
      a_latex: string;
      b_latex: string;
      c_latex: string;
      ac_latex: string;
      p_latex: string;
      q_latex: string;
      factored_lhs_latex: string;
      root1_latex: string;
      root2_latex: string;
      double_root: boolean;
      solution_latex: string;
    }
  | {
      mode: "kabataku";
      initial_expr_latex: string;
      frames: KabatakuFrame[];
      final_latex: string;
      conclude_step: number;
      is_exact?: boolean;
    }
  | {
      mode: "factor_tree";
      n_str: string;
      is_prime: boolean;
      splits: FactorTreeSplit[];
      factor_groups: [string, number][];
      factorization_latex: string;
      conclude_step: number;
    }
  | {
      mode: "area_model_mul";
      a_str: string;
      b_str: string;
      row_parts: string[];
      col_parts: string[];
      cells: [string, string][][];
      sum_terms: string[];
      total_str: string;
      conclude_step: number;
    }
  | {
      mode: "completing_square_area";
      variable: string;
      init_lhs_latex: string;
      neg_c_over_a_latex: string;
      half_p_latex: string;
      half_p_abs_latex: string;
      half_p_negative: boolean;
      has_wings: boolean;
      corner_sq_latex: string;
      binom_latex: string;
      rhs_sq_latex: string;
      sqrt_rhs_latex: string | null;
      no_real_roots: boolean;
      solution_latex: string;
      conclude_step: number;
    }
  | {
      mode: "quadratic_abc";
      variable: string;
      a_latex: string;
      b_latex: string;
      c_latex: string;
      a_positive: boolean;
      disc_latex: string;
      disc_sign: number;
      formula_sub_latex: string;
      solution_latex: string;
      conclude_step: number;
    }
  | {
      mode: "linear_balance";
      variable: string;
      init_lhs_latex: string;
      init_rhs_latex: string;
      actions: BalanceAction[];
      solution_latex: string;
      conclude_step: number;
    }
  | {
      mode: "fraction_gcd";
      orig_num: string;
      orig_den: string;
      gcd_str: string;
      red_num: string;
      red_den: string;
      result_latex: string;
      bar_ratio: number | null;
      orig_bar_parts: [number, number] | null;
      red_bar_parts: [number, number] | null;
      conclude_step: number;
    }
  | {
      mode: "cramer_columns";
      vars: string[];
      coeff_cells: string[][];
      rhs_col: string[];
      d_latex: string;
      singular: boolean;
      var_frames: CramerVarFrame[];
      solution_latex: string;
      conclude_step: number;
    }
  | {
      mode: "obe_pivot";
      is_augmented: boolean;
      vars: string[];
      frames: ObeFrame[];
      summary_latex: string;
      conclude_step: number;
    }
  | {
      mode: "euclid_ladder";
      a_str: string;
      b_str: string;
      gcd_str: string;
      x_str: string;
      y_str: string;
      rungs: EuclidRung[];
      bezout_latex: string;
      conclude_step: number;
    };

export type MethodStepsOutput =
  | {
      kind: "steps_list";
      method_title: string;
      summary_latex: string;
      steps: LinearStep[];
    }
  | {
      kind: "porogapit";
      method_title: string;
      trace: PorogapitTrace;
      formatted_quotient: string;
    }
  | {
      kind: "column_mul";
      method_title: string;
      trace: ColumnMulTrace;
    }
  | {
      kind: "trig_visual";
      method_title: string;
      func_name: string;
      angle_deg: number;
      angle_rad: number;
      angle_label: string;
      sin_latex: string;
      cos_latex: string;
      tan_latex: string;
      result_latex: string;
      result_display: string;
      explanation: string;
      steps: LinearStep[];
    }
  | {
      kind: "integral_visual";
      method_title: string;
      summary_latex: string;
      visual: IntegralVisualTrace;
      steps: LinearStep[];
    }
  | {
      kind: "inequality_visual";
      method_title: string;
      summary_latex: string;
      visual: InequalityVisualTrace;
      steps: LinearStep[];
    }
  | {
      kind: "matrix_visual";
      method_title: string;
      summary_latex: string;
      visual: MatrixVisualTrace;
      steps: LinearStep[];
    }
  | {
      kind: "algebra_visual";
      method_title: string;
      summary_latex: string;
      visual: AlgebraVisualTrace;
      steps: LinearStep[];
    }
  | {
      kind: "radix_visual";
      method_title: string;
      summary_latex: string;
      visual: RadixVisualTrace;
      steps: LinearStep[];
    }
  | { kind: "human_visual"; method_title: string; summary_latex: string; visual: HumanVisualTrace; steps: LinearStep[] }
  | { kind: "piecewise_visual"; method_title: string; summary_latex: string; visual: PiecewiseVisualTrace; steps: LinearStep[] };

export type HumanVisualTrace =
  | {
      kind: "horner";
      var: string;
      k_str: string;
      dividend_latex: string;
      divisor_latex: string;
      coeffs: string[];
      products: string[];
      results: string[];
      quotient_latex: string;
      remainder_str: string;
    }
  | {
      kind: "pascal";
      n: number;
      u_latex: string;
      v_latex: string;
      is_minus: boolean;
      rows: string[][];
      terms: { coeff: string; u_pow: number; v_pow: number; term_latex: string }[];
      expanded_latex: string;
    }
  | {
      kind: "abs_distance";
      var: string;
      op: string;
      center_str: string;
      center_f64: number;
      radius_str: string;
      radius_f64: number;
      left_str: string;
      left_f64: number;
      right_str: string;
      right_f64: number;
      region_mode: "points" | "inside" | "outside" | "single" | "none" | "all";
      closed: boolean;
      solution_latex: string;
      solution_display: string;
    }
  | {
      kind: "sequence_gauss";
      seq_kind: "arithmetic" | "geometric";
      first_str: string;
      step_str: string;
      n: number;
      terms: string[];
      un_str: string;
      sn_str: string;
      pair_sum_str: string | null;
      gauss_pairs: [string, string][];
      inf_sum_str: string | null;
    }
  | {
      kind: "truth_table";
      vars: string[];
      headers: string[];
      rows: boolean[][];
      classification: string;
      true_count: number;
      total_rows: number;
    }
  | {
      kind: "ratio_scale";
      mode: "senilai" | "berbalik" | "skala_jarak_sebenarnya" | "skala_jarak_peta" | "skala_rasio" | string;
      label_a1: string;
      label_b1: string;
      label_a2: string;
      label_b2: string;
      val_a1: string;
      val_b1: string;
      val_a2: string;
      val_b2: string;
      result_value: string;
      result_unit: string;
      formula_latex: string;
      ratio_check_str: string;
    }
  | {
      kind: "clock_angle";
      hour_24: number;
      hour_12: number;
      minute: number;
      time_label: string;
      hour_angle_str: string;
      hour_angle_f64: number;
      minute_angle_str: string;
      minute_angle_f64: number;
      raw_diff_str: string;
      smallest_angle_str: string;
      smallest_angle_f64: number;
      reflex_angle_str: string;
      reflex_angle_f64: number;
    }
  | {
      kind: "lattice_mul";
      negative: boolean;
      top_digits: number[];
      right_digits: number[];
      grid: { tens: number; ones: number }[][];
      diag_raw_sums: number[];
      diag_carries_in: number[];
      diag_digits_out: number[];
      final_product: string;
    }
  | {
      kind: "pie_chart";
      total_str: string;
      total_f64: number;
      slices: {
        label: string;
        value_str: string;
        value_f64: number;
        fraction_str: string;
        percent_str: string;
        percent_f64: number;
        angle_deg_str: string;
        angle_deg_f64: number;
        start_deg: number;
        end_deg: number;
      }[];
    }
  | {
      kind: "venn_diagram";
      set_count: number;
      label_a: string;
      label_b: string;
      label_c: string | null;
      has_universe: boolean;
      elements_a: string[];
      elements_b: string[];
      elements_c: string[];
      only_a: string[];
      only_b: string[];
      only_c: string[];
      ab_only: string[];
      ac_only: string[];
      bc_only: string[];
      abc_all: string[];
      outside: string[];
      union_all: string[];
      inter_ab: string[];
      diff_ab: string[];
      diff_ba: string[];
      sym_diff_ab: string[];
      inclusion_exclusion_note: string;
    }
  | {
      kind: "geo_transform";
      transform_kind: "translasi" | "refleksi" | "rotasi" | "dilatasi" | string;
      rule_label: string;
      ax_str: string;
      ay_str: string;
      ax_f64: number;
      ay_f64: number;
      bx_str: string;
      by_str: string;
      bx_f64: number;
      by_f64: number;
      center_x: number;
      center_y: number;
      param_label: string;
      mirror_axis: string | null;
      mirror_const: number | null;
      angle_deg: number | null;
      scale_k: number | null;
    }
  | {
      kind: "circle_similarity";
      mode: "circle_angle" | "similarity" | string;
      primary_label: string;
      primary_value: string;
      secondary_label: string;
      secondary_value: string;
      extra_label: string;
      extra_value: string;
      central_deg: number | null;
      inscribed_deg: number | null;
      opposite_deg: number | null;
      side_a1: number | null;
      side_a2: number | null;
      side_b1: number | null;
      side_b2: number | null;
      scale_str: string | null;
      area_ratio_str: string | null;
    }
  | {
      kind: "linear_prog";
      maximize: boolean;
      objective_label: string;
      lines: { label: string; a: number; b: number; c: number; is_le: boolean }[];
      polygon: [number, number][];
      corners: {
        x_str: string;
        y_str: string;
        x_f64: number;
        y_f64: number;
        z_str: string;
        z_f64: number;
        is_optimal: boolean;
      }[];
      opt_x_str: string;
      opt_y_str: string;
      opt_z_str: string;
      var_x?: string;
      var_y?: string;
      status?: string;
      constraint_exprs?: string[];
      objective_expr?: string;
      obj_cx?: number;
      obj_cy?: number;
      obj_c0?: number;
      opt_z_f64?: number | null;
      optimal_points?: [number, number][];
      status_note?: string | null;
      search_line_mode?: boolean;
    }
  | {
      kind: "func_comp_inv";
      mode: "komposisi" | "invers" | string;
      f_latex: string;
      g_latex: string;
      primary_title: string;
      primary_latex: string;
      secondary_title: string;
      secondary_latex: string;
      sample_x: number;
      sample_mid: number | null;
      sample_out: number | null;
      f_samples: [number, number][];
      inv_samples: [number, number][];
    }
  | {
      kind: "complex_argand";
      expr_label: string;
      re_str: string;
      im_str: string;
      re_f64: number;
      im_f64: number;
      rect_str: string;
      conj_str: string;
      mod_sq_str: string;
      modulus_str: string;
      modulus_f64: number;
      arg_deg_str: string;
      arg_deg_f64: number;
      polar_str: string;
      euler_str: string;
    }
  | {
      kind: "prob_bayes_binom";
      mode: "binomial" | "bayes" | string;
      main_label: string;
      main_value: string;
      secondary_label: string;
      secondary_value: string;
      extra_label: string;
      extra_value: string;
      bars: { k: number; prob_f64: number; prob_str: string; is_target: boolean }[];
      bayes_probs: number[];
      bayes_labels: string[];
    };

export interface RadixVisualTrace {
  kind: string;
  bit_width: number;
  dec_str: string;
  bin_grouped: string;
  oct_str: string;
  hex_str: string;
  division_rows: {
    dividend: string;
    divisor: number;
    quotient: string;
    remainder: number;
    remainder_digit: string;
  }[];
  power_weights: { weight: number; bit: number }[];
  nibbles: { bits: string; hex_digit: string }[];
  bit_rows: { label: string; bits: string; is_carry: boolean; is_result: boolean }[];
  summary_note: string;
}

export interface RadixEvalResult {
  value: number;
  bit_width: number;
  dec_str: string;
  bin_str: string;
  bin_grouped: string;
  oct_str: string;
  hex_str: string;
  display: string;
  latex: string;
  expr_latex: string;
  badge: string;
  steps: LinearStep[];
  visual: RadixVisualTrace;
}

export interface BlockActionsDto {
  can_split: boolean;
  is_equation: boolean;
  porogapit_pair: [string, string] | null;
  mul_pair: [string, string] | null;
  has_x_var: boolean;
}

export interface EquationStepsDto {
  summary: string;
  summary_latex: string;
  steps: LinearStep[];
}

export interface SubtermInfo {
  path: string;
  plain: string;
  latex: string;
}

export type EvalStatus =
  | "ready_exact"
  | "ready_decimal"
  | "multi_var"
  | "function_x"
  | "note"
  | "incomplete"
  | "error";

export interface EvalDto {
  ok: boolean;
  exact: boolean;
  status: EvalStatus;
  is_matrix: boolean;
  is_system: boolean;
  expr_latex: string;
  interactive_latex: string;
  display: string;
  latex: string;
  approx_f64: number | null;
  error: string | null;
  subterms: SubtermInfo[];
  atoms: Record<string, string>;
}

export type AngleUnit = "rad" | "deg";

export interface BoardSnapshot {
  blocks: MathBlock[];
  evaluations: Record<string, EvalDto>;
  board_error: string | null;
  can_undo: boolean;
  can_redo: boolean;
  angle_unit?: AngleUnit;
}

export interface GridTicks {
  major_step: number;
  minor_step: number;
  major_ticks: number[];
}

export interface GridAndRootsDto {
  x_grid: GridTicks;
  y_grid: GridTicks;
  roots: [number, number][];
  intersections: [number, number][];
  y_intercepts?: [number, number][];
}

export interface GeometryHudDto {
  dx_latex: string;
  dy_latex: string;
  distance_latex: string;
  distance_f64: number;
  slope_latex: string;
  midpoint_latex: string;
  line_latex: string;
  line_plain: string;
  angle_deg: number;
  mag_a_latex: string;
  mag_b_latex: string;
  mag_r_latex: string;
  resultant_x: number;
  resultant_y: number;
  resultant_latex: string;
  diff_x: number;
  diff_y: number;
  diff_latex: string;
  mag_diff_latex: string;
  dot_latex: string;
  cross_z_latex: string;
  vec_angle_deg: number | null;
  proj_x: number | null;
  proj_y: number | null;
  proj_latex: string | null;
}

export interface PorogapitStep {
  index: number;
  digit_column: number;
  brought_down_digit: number | null;
  is_decimal_step: boolean;
  working_value: string;
  quotient_digit: number;
  product: string;
  remainder: string;
}

export interface PorogapitTrace {
  dividend: string;
  divisor: string;
  is_negative: boolean;
  integer_quotient: string;
  decimal_digits: string;
  remainder: string;
  repeating_start: number | null;
  steps: PorogapitStep[];
}

export interface PorogapitResponse {
  trace: PorogapitTrace;
  formatted_quotient: string;
}

export interface PartialProduct {
  multiplier_digit: number;
  shift: number;
  value: string;
  carries: number[];
}

export interface ColumnMulTrace {
  multiplicand: string;
  multiplier: string;
  is_negative: boolean;
  partial_products: PartialProduct[];
  final_product: string;
}

export interface LinearStep {
  kind: string;
  description: string;
  left_latex: string;
  right_latex: string;
  sub_steps?: LinearStep[];
}

export interface LinearEquationTrace {
  variable: string;
  steps: LinearStep[];
  solution: { Unique: unknown } | "NoSolution" | "InfiniteSolutions";
}

export interface StatsSummary {
  count: number;
  sum: number;
  min: number;
  max: number;
  range: number;
  mean: number;
  median: number;
  modes: number[];
  q1: number;
  q3: number;
  iqr: number;
  whisker_low: number;
  whisker_high: number;
  outliers: number[];
  population_variance: number;
  population_std_dev: number;
  sample_variance: number | null;
  sample_std_dev: number | null;
}

export interface HistogramBin {
  start: number;
  end: number;
  count: number;
}

export interface NormalProbResult {
  mean: number;
  std_dev: number;
  mode: "lte" | "gte" | "between" | string;
  x1: number;
  x2: number | null;
  z1: number;
  z2: number | null;
  probability: number;
  percent: number;
  pdf_x1: number;
}

export interface TTestResult {
  count: number;
  mean: number;
  sample_std_dev: number;
  mu0: number;
  t_stat: number;
  df: number;
  p_value_two_tailed: number;
  ci95_low: number;
  ci95_high: number;
  significant_005: boolean;
}

export interface StatsResponse {
  summary: StatsSummary;
  histogram: HistogramBin[];
}

export interface RegressionResult {
  degree: number;
  coefficients: number[];
  r_squared: number;
  rmse: number;
}

export interface BatchedCurvesBinary {
  ranges: [number, number][];
  points: Float32Array;
}

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function getBoardSnapshot(): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("get_board_snapshot");
}

export async function upsertBoardBlock(block: MathBlock): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("upsert_board_block", { block });
}

export async function removeBoardBlock(id: string): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("remove_board_block", { id });
}

export async function clearBoard(): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("clear_board");
}

export async function moveBoardBlock(
  id: string,
  x: number,
  y: number,
  onBoard: boolean,
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("move_board_block", { id, x, y, onBoard });
}

export async function mergeBoardBlocks(
  sourceId: string,
  targetId: string,
  op: "add" | "sub" | "mul" | "div" | "pow" | "eq",
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("merge_board_blocks", { sourceId, targetId, op });
}

export async function mergeBoardSystem(
  sourceId: string,
  targetId: string,
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("merge_board_system", { sourceId, targetId });
}

export type CardTransformKind =
  | "sqrt"
  | "square"
  | "cube"
  | "abs"
  | "reciprocal"
  | "negate"
  | "percent"
  | "sin"
  | "cos"
  | "tan"
  | "asin"
  | "acos"
  | "atan"
  | "ln"
  | "log"
  | "exp";

export async function transformBoardBlock(
  id: string,
  transform: CardTransformKind,
  path?: string,
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("transform_board_block", { id, transform, path: path ?? null });
}

export async function replaceBlockAtom(
  id: string,
  path: string,
  replacement: string,
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("replace_block_atom", { id, path, replacement });
}

export async function applyMatrixOp(
  id: string,
  op: "det" | "transpose" | "inv",
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("apply_matrix_op", { id, op });
}

export async function splitBoardBlock(id: string, newId: string): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("split_board_block", { id, newId });
}

export async function generateAnswerBlock(
  sourceId: string,
  newId: string,
): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("generate_answer_block", { sourceId, newId });
}

export async function inspectBlockActions(expression: string): Promise<BlockActionsDto> {
  return invoke<BlockActionsDto>("inspect_block_actions", { expression });
}

export async function solveEquationCard(expression: string): Promise<EquationStepsDto> {
  return invoke<EquationStepsDto>("solve_equation_card", { expression });
}

export async function listBlockMethods(expression: string): Promise<MethodInfo[]> {
  return invoke<MethodInfo[]>("list_block_methods", { expression });
}

export async function generateBlockSteps(
  expression: string,
  methodId: string,
): Promise<MethodStepsOutput> {
  return invoke<MethodStepsOutput>("generate_block_steps", { expression, methodId });
}

export async function undoBoard(): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("undo_board");
}

export async function setAngleUnit(unit: AngleUnit): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("set_angle_unit", { unit });
}

export async function redoBoard(): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("redo_board");
}

export async function exportMathraJson(): Promise<string> {
  return invoke<string>("export_mathra_json");
}

export async function importMathraJson(json: string): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("import_mathra_json", { json });
}

function buildFallbackGridTicks(min: number, max: number): GridTicks {
  const span = Math.abs(max - min);
  if (!Number.isFinite(span) || span <= 1e-12) {
    return { major_step: 1, minor_step: 0.2, major_ticks: [0] };
  }
  const raw = span / 8;
  const pow10 = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow10;
  const mult = norm <= 1.5 ? 1 : norm <= 3.5 ? 2 : norm <= 7.5 ? 5 : 10;
  const major_step = mult * pow10;
  const minor_step = major_step / (mult === 2 ? 4 : 5);
  const lo = Math.min(min, max);
  const hi = Math.max(min, max);
  const start = Math.ceil(lo / major_step) * major_step;
  const major_ticks: number[] = [];
  for (let v = start; v <= hi + major_step * 1e-6 && major_ticks.length < 64; v += major_step) {
    major_ticks.push(Math.abs(v) < major_step * 1e-9 ? 0 : Number(v.toPrecision(10)));
  }
  return { major_step, minor_step, major_ticks };
}

function buildFallbackGeometryHud(ax: number, ay: number, bx: number, by: number): GeometryHudDto {
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : Number(n.toFixed(3)).toString());
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  const angle_deg = (Math.atan2(dy, dx) * 180) / Math.PI;
  const rx = ax + bx;
  const ry = ay + by;
  const vx = ax - bx;
  const vy = ay - by;
  const dot = ax * bx + ay * by;
  const cross = ax * by - ay * bx;
  const magA = Math.hypot(ax, ay);
  const magB = Math.hypot(bx, by);
  const vecAngle =
    magA > 1e-9 && magB > 1e-9
      ? (Math.acos(Math.max(-1, Math.min(1, dot / (magA * magB)))) * 180) / Math.PI
      : null;
  const slope_latex = Math.abs(dx) < 1e-9 ? "\\infty" : fmt(dy / dx);
  const line_plain =
    Math.abs(dx) < 1e-9
      ? `x = ${fmt(ax)}`
      : `y = ${fmt(dy / dx)}x + ${fmt(ay - (dy / dx) * ax)}`;
  const denomB = bx * bx + by * by;
  const projScale = denomB > 1e-9 ? dot / denomB : null;
  const proj_x = projScale !== null ? projScale * bx : null;
  const proj_y = projScale !== null ? projScale * by : null;
  return {
    dx_latex: fmt(dx),
    dy_latex: fmt(dy),
    distance_latex: fmt(dist),
    distance_f64: dist,
    slope_latex,
    midpoint_latex: `\\left(${fmt((ax + bx) * 0.5)},\\; ${fmt((ay + by) * 0.5)}\\right)`,
    line_latex: line_plain,
    line_plain,
    angle_deg,
    mag_a_latex: fmt(magA),
    mag_b_latex: fmt(magB),
    mag_r_latex: fmt(Math.hypot(rx, ry)),
    resultant_x: rx,
    resultant_y: ry,
    resultant_latex: `\\left(${fmt(rx)},\\; ${fmt(ry)}\\right)`,
    diff_x: vx,
    diff_y: vy,
    diff_latex: `\\left(${fmt(vx)},\\; ${fmt(vy)}\\right)`,
    mag_diff_latex: fmt(Math.hypot(vx, vy)),
    dot_latex: fmt(dot),
    cross_z_latex: fmt(cross),
    vec_angle_deg: vecAngle,
    proj_x,
    proj_y,
    proj_latex:
      proj_x !== null && proj_y !== null ? `\\left(${fmt(proj_x)},\\; ${fmt(proj_y)}\\right)` : null,
  };
}

/**
 * Receives ALL visible curve points in ONE raw binary ArrayBuffer (zero JSON serialization).
 * Header layout (little-endian): [u32 curveCount, (u32 start, u32 end) * curveCount]
 * Body layout: flat Float32Array [x0, y0, x1, y1, ...] with NaN segment/curve breaks.
 */
export async function sampleCurvesBinary(
  expressions: string[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  widthPx: number,
  heightPx: number,
  params?: Record<string, number>,
): Promise<BatchedCurvesBinary> {
  if (!isTauriRuntime()) {
    return { ranges: [], points: new Float32Array(0) };
  }
  try {
    const raw = await invoke<ArrayBuffer>("sample_curves_binary", {
      expressions,
      xMin,
      xMax,
      yMin,
      yMax,
      widthPx,
      heightPx,
      params: params && Object.keys(params).length > 0 ? params : null,
    });
    if (!(raw instanceof ArrayBuffer) || raw.byteLength < 4) {
      return { ranges: [], points: new Float32Array(0) };
    }
    const view = new DataView(raw);
    const curveCount = view.getUint32(0, true);
    if (raw.byteLength < 4 + curveCount * 8) {
      return { ranges: [], points: new Float32Array(0) };
    }
    const ranges: [number, number][] = [];
    let offset = 4;
    for (let i = 0; i < curveCount; i++) {
      const start = view.getUint32(offset, true);
      const end = view.getUint32(offset + 4, true);
      ranges.push([start, end]);
      offset += 8;
    }
    const points = new Float32Array(raw, offset);
    return { ranges, points };
  } catch {
    return { ranges: [], points: new Float32Array(0) };
  }
}

export async function computeGridAndRoots(
  expressions: string[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  params?: Record<string, number>,
): Promise<GridAndRootsDto> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<GridAndRootsDto>("compute_grid_and_roots", {
        expressions,
        xMin,
        xMax,
        yMin,
        yMax,
        params: params && Object.keys(params).length > 0 ? params : null,
      });
      if (
        res &&
        res.x_grid &&
        Array.isArray(res.x_grid.major_ticks) &&
        res.y_grid &&
        Array.isArray(res.y_grid.major_ticks) &&
        Array.isArray(res.roots) &&
        Array.isArray(res.intersections)
      ) {
        return res;
      }
    } catch {
      // Fallback to local 1-2-5 Cartesian grid when running under a minimal preview shim.
    }
  }
  return {
    x_grid: buildFallbackGridTicks(xMin, xMax),
    y_grid: buildFallbackGridTicks(yMin, yMax),
    roots: [],
    intersections: [],
    y_intercepts: [],
  };
}

export async function sampleImplicitGraphs(
  expressions: string[],
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  widthPx: number,
  heightPx: number,
  resolution?: number,
  params?: Record<string, number>,
): Promise<ImplicitGraphSampleDto[]> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<ImplicitGraphSampleDto[]>("sample_implicit_graphs", {
        expressions,
        xMin,
        xMax,
        yMin,
        yMax,
        widthPx,
        heightPx,
        resolution: resolution ?? null,
        params: params && Object.keys(params).length > 0 ? params : null,
      });
      if (Array.isArray(res)) return res;
    } catch {
      // Fallback to local JS marching squares if running under a minimal preview shim.
    }
  }
  return expressions.map((expr) =>
    sampleImplicitGraphFallback(
      expr,
      xMin,
      xMax,
      yMin,
      yMax,
      widthPx,
      heightPx,
      resolution ?? 80,
      params ?? {},
    ),
  );
}

export async function listCurveParameters(expressions: string[]): Promise<string[]> {
  if (!isTauriRuntime()) {
    return extractClientGraphParameters(expressions);
  }
  try {
    const res = await invoke<string[]>("list_curve_parameters", { expressions });
    if (Array.isArray(res)) return res;
  } catch {
    // Fallback to client detector if Tauri shim doesn't handle list_curve_parameters.
  }
  return extractClientGraphParameters(expressions);
}

export async function analyzePointsAndVectors(
  ax: number,
  ay: number,
  bx: number,
  by: number,
): Promise<GeometryHudDto> {
  if (isTauriRuntime()) {
    try {
      const res = await invoke<GeometryHudDto>("analyze_points_and_vectors", { ax, ay, bx, by });
      if (
        res &&
        typeof res.distance_f64 === "number" &&
        Number.isFinite(res.distance_f64) &&
        typeof res.angle_deg === "number" &&
        typeof res.resultant_x === "number" &&
        typeof res.resultant_y === "number"
      ) {
        return res;
      }
    } catch {
      // Fallback to local 2D vector calculation in web preview / minimal shim mode.
    }
  }
  return buildFallbackGeometryHud(ax, ay, bx, by);
}

export async function computePorogapit(
  dividend: string,
  divisor: string,
  decimals: number,
): Promise<PorogapitResponse> {
  return invoke<PorogapitResponse>("compute_porogapit", { dividend, divisor, decimals });
}

export async function computeColumnMul(a: string, b: string): Promise<ColumnMulTrace> {
  return invoke<ColumnMulTrace>("compute_column_mul", { a, b });
}

export async function solveLinearSteps(
  varName: string,
  a: string,
  b: string,
  c: string,
  d: string,
): Promise<LinearEquationTrace> {
  return invoke<LinearEquationTrace>("solve_linear_steps", { var: varName, a, b, c, d });
}

export async function computeStatistics(
  values: number[],
  bins: number | null,
): Promise<StatsResponse> {
  return invoke<StatsResponse>("compute_statistics", { values, bins });
}

export async function computeRegression(
  points: [number, number][],
  degree: number,
): Promise<RegressionResult> {
  return invoke<RegressionResult>("compute_regression", { points, degree });
}

export async function computeTTest(values: number[], mu0: number): Promise<TTestResult> {
  return invoke<TTestResult>("compute_t_test", { values, mu0 });
}

export async function computeNormalProb(
  mean: number,
  stdDev: number,
  mode: "lte" | "gte" | "between",
  x1: number,
  x2: number | null,
): Promise<NormalProbResult> {
  return invoke<NormalProbResult>("compute_normal_prob", { mean, stdDev, mode, x1, x2 });
}

export async function loadStarterExamples(): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("load_starter_examples");
}

export async function readSystemClipboard(): Promise<string> {
  return invoke<string>("read_system_clipboard");
}

export async function writeSystemClipboard(text: string): Promise<void> {
  return invoke<void>("write_system_clipboard", { text });
}

export async function attachBlockUnit(id: string, unitKey: string): Promise<BoardSnapshot> {
  return invoke<BoardSnapshot>("attach_block_unit", { id, unitKey });
}

export interface UnitTermFactor {
  op: string;
  raw_val: string;
  unit_symbol: string;
  dim_label: string;
  si_val: string;
  si_unit: string;
  factor_label: string;
}

export interface UnitVisualDto {
  display: string;
  latex: string;
  approx_f64: number;
  alt_note: string | null;
  dim_kind: "length" | "area" | "volume" | "mass" | "scalar";
  output_unit_key: string;
  output_unit_symbol: string;
  source_units: string[];
  available_units: string[];
  term_factors: UnitTermFactor[];
  quantity_label: string | null;
  steps: [string, string][];
}

export async function evaluateUnitVisual(
  expression: string,
  targetUnit: string | null = null,
): Promise<UnitVisualDto> {
  return invoke<UnitVisualDto>("evaluate_unit_visual", { expression, targetUnit });
}

export async function evalRadixExpr(expression: string): Promise<RadixEvalResult> {
  return invoke<RadixEvalResult>("eval_radix_expr", { expression });
}

export async function savePngFile(fileName: string, base64Data: string): Promise<string> {
  return invoke<string>("save_png_file", { fileName, base64Data });
}

export async function saveMathraFile(fileName: string, jsonContent: string): Promise<string> {
  return invoke<string>("save_mathra_file", { fileName, jsonContent });
}

export async function listSavedMathraFiles(): Promise<string[]> {
  return invoke<string[]>("list_saved_mathra_files");
}

export async function readSavedMathraFile(fileName: string): Promise<string> {
  return invoke<string>("read_saved_mathra_file", { fileName });
}

export async function getFullscreenState(): Promise<boolean> {
  return invoke<boolean>("get_fullscreen_state");
}

export async function toggleFullscreen(): Promise<boolean> {
  return invoke<boolean>("toggle_fullscreen");
}

export async function setFullscreenState(fullscreen: boolean): Promise<boolean> {
  return invoke<boolean>("set_fullscreen_state", { fullscreen });
}

// --- Deterministic Question Generator IPC (mathra-core::generator) ---

export type GeneratorDifficulty = "easy" | "medium" | "hard";
export type GeneratorQuestionMode = "multiple_choice" | "exact_input";
export type GeneratorDistractorSource = "buggy_solver" | "fallback_perturbation";
export type GeneratorAnswerStatus =
  | "correct"
  | "misconception"
  | "incorrect"
  | "invalid_input";

export interface GeneratorTopicInfo {
  topic_id: string;
  title: string;
  level: string;
}

export interface SymbolicFingerprint {
  variable: string;
  probe_values: (unknown | null)[];
}

export type CanonicalAnswer =
  | { kind: "scalar"; value: unknown }
  | { kind: "sorted_set"; value: unknown[] }
  | { kind: "tuple"; value: unknown[] }
  | { kind: "symbolic"; value: SymbolicFingerprint }
  | { kind: "radix_text"; value: { base: number; normalized: string } }
  | { kind: "interval_text"; value: string };

export interface ProblemBlueprint {
  topic_id: string;
  difficulty: GeneratorDifficulty;
  seed: number;
  expr_plain: string;
  board_expression: string;
  prompt_text: string;
  prompt_latex: string;
  parameters: Record<string, string>;
}

export type QuestionSource =
  | {
      mode: "procedural";
      topic_id: string;
      difficulty: GeneratorDifficulty;
      seed: number;
    }
  | ({ mode: "blueprint" } & ProblemBlueprint);

export interface GeneratorDistractor {
  canonical: CanonicalAnswer;
  display_latex: string;
  misconception_id: string;
  diagnostic_hint: string;
  source: GeneratorDistractorSource;
}

export interface GeneratorOptionItem {
  label: string;
  display_latex: string;
  misconception_id: string | null;
  diagnostic_hint: string | null;
  source: GeneratorDistractorSource | null;
}

export interface GeneratedQuestion {
  question_id: string;
  topic_id: string;
  difficulty: GeneratorDifficulty;
  mode: GeneratorQuestionMode;
  seed: number;
  resolved_seed: number;
  prompt_text: string;
  prompt_latex: string;
  board_expression: string;
  options: GeneratorOptionItem[];
  correct_index: number;
  correct_latex: string;
  correct_canonical: CanonicalAnswer;
  distractor_diagnostics: GeneratorDistractor[];
}

export interface AnswerEvaluation {
  status: GeneratorAnswerStatus;
  misconception_id: string | null;
  diagnostic_hint: string | null;
  normalized_user_latex: string | null;
  expected_latex: string;
}

export interface GenerateQuestionParams {
  topicId: string;
  difficulty: GeneratorDifficulty;
  mode?: GeneratorQuestionMode;
  seed?: number;
  optionCount?: number;
}

export const MAX_GENERATOR_SAFE_SEED = 900_000_000_000_000;

export async function listGeneratorTopics(): Promise<GeneratorTopicInfo[]> {
  return invoke<GeneratorTopicInfo[]>("list_generator_topics");
}

export async function generateQuestion(
  params: GenerateQuestionParams,
): Promise<GeneratedQuestion> {
  return invoke<GeneratedQuestion>("generate_question", {
    topicId: params.topicId,
    difficulty: params.difficulty,
    mode: params.mode ?? null,
    seed: params.seed ?? null,
    optionCount: params.optionCount ?? null,
  });
}

export async function evaluateGeneratedAnswer(
  source: QuestionSource,
  userInputRaw: string,
): Promise<AnswerEvaluation> {
  return invoke<AnswerEvaluation>("evaluate_generated_answer", {
    source,
    userInputRaw,
  });
}
