// Definisi tipe visual untuk metode hitung intuitif dan materi jenjang SD sampai Kuliah.

export type HumanVisualTraceView =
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
      region_mode: string;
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
      mode: string;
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
      transform_kind: string;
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
      mode: string;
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
      mode: string;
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
      mode: string;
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

