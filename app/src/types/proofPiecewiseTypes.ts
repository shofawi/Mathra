// Shared DTO types for Identity Proving (`buktikan`) and Piecewise Functions (`piecewise`).

export type PiecewiseContinuityKind =
  | "continuous"
  | "jump_discontinuity"
  | "removable_hole"
  | "one_sided_or_undefined";

export interface PiecewiseBranchDto {
  expr_raw: string;
  expr_latex: string;
  cond_raw: string;
  cond_latex: string;
  graph_expr: string;
  lo: number | null;
  lo_inclusive: boolean;
  hi: number | null;
  hi_inclusive: boolean;
  excluded: number[];
  is_else: boolean;
  is_point: boolean;
}

export interface PiecewiseBoundaryMarker {
  x: number;
  y: number;
  x_latex: string;
  y_latex: string;
  closed: boolean;
  label: string;
}

export interface PiecewiseContinuityItem {
  x: number;
  x_latex: string;
  left_limit_latex: string;
  right_limit_latex: string;
  value_latex: string;
  kind: PiecewiseContinuityKind;
  status_label: string;
}

export interface PiecewiseVisualTrace {
  var: string;
  cases_latex: string;
  branches: PiecewiseBranchDto[];
  markers: PiecewiseBoundaryMarker[];
  continuities: PiecewiseContinuityItem[];
  domain_warnings: string[];
  eval_point: [number, number, string, string] | null;
}

export interface PiecewiseGraphPayload {
  varName: string;
  branches: { expr: string; cond: string; graphExpr: string }[];
  markers: { x: number; y: number; closed: boolean; label: string }[];
  summaryText: string;
}
