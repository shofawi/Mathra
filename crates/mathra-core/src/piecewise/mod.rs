//! Exact piecewise function analysis (`piecewise(...)` and `jika(f(x) = piecewise(...), f(c))`).
//!
//! Features:
//!   - 2..=8 branches with exact `RBig` 1-variable intervals (`<`, `<=`, `>`, `>=`, `=`, `!=`,
//!     compound intervals `a <= x < b`, and `lainnya` / `else`).
//!   - Exact `RBig` domain overlap detection.
//!   - Exact point evaluation with Show-Before-Eval (and gap detection).
//!   - Boundary continuity analysis (left limit, right limit, function value -> Kontinu /
//!     Diskontinu lompat / Diskontinu lubang).
//!   - 2D Graph Studio payload with domain-restricted branch expressions and filled/hollow
//!     endpoint markers (`●` / `○`).

mod eval;
mod parser;

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::steps::LinearStep;

pub use parser::{
    DomainInterval, MAX_PIECEWISE_BRANCHES, ParsedPiecewise, ParsedPiecewiseBranch,
    is_piecewise_str, parse_domain_condition, parse_piecewise_str,
    split_domain_restricted_graph_expr,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum PiecewiseContinuityKind {
    Continuous,
    JumpDiscontinuity,
    RemovableHole,
    OneSidedOrUndefined,
}

impl PiecewiseContinuityKind {
    #[must_use]
    pub fn label_id(self) -> &'static str {
        match self {
            Self::Continuous => "Kontinu",
            Self::JumpDiscontinuity => "Diskontinu lompat",
            Self::RemovableHole => "Diskontinu lubang",
            Self::OneSidedOrUndefined => "Batas sepihak",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PiecewiseBranchDto {
    pub expr_raw: String,
    pub expr_latex: String,
    pub cond_raw: String,
    pub cond_latex: String,
    /// Domain-restricted curve expression ready for Studio Grafik 2D (e.g. `x^2 | x < 0`).
    pub graph_expr: String,
    pub lo: Option<f64>,
    pub lo_inclusive: bool,
    pub hi: Option<f64>,
    pub hi_inclusive: bool,
    pub excluded: Vec<f64>,
    pub is_else: bool,
    pub is_point: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PiecewiseBoundaryMarker {
    pub x: f64,
    pub y: f64,
    pub x_latex: String,
    pub y_latex: String,
    /// `true` = filled circle (`●`, `<=`/`>=`/`=`), `false` = hollow circle (`○`, `<`/`>`/`!=`).
    pub closed: bool,
    pub label: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PiecewiseContinuityItem {
    pub x: f64,
    pub x_latex: String,
    pub left_limit_latex: String,
    pub right_limit_latex: String,
    pub value_latex: String,
    pub kind: PiecewiseContinuityKind,
    pub status_label: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PiecewiseVisualTrace {
    pub var: String,
    pub cases_latex: String,
    pub branches: Vec<PiecewiseBranchDto>,
    pub markers: Vec<PiecewiseBoundaryMarker>,
    pub continuities: Vec<PiecewiseContinuityItem>,
    pub domain_warnings: Vec<String>,
    /// Optional `(x, y, x_latex, y_latex)` when an explicit evaluation point was given.
    pub eval_point: Option<(f64, f64, String, String)>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PiecewiseEvalResult {
    pub method_title: String,
    pub expr_latex: String,
    pub display: String,
    pub summary_latex: String,
    pub visual: PiecewiseVisualTrace,
    pub steps: Vec<LinearStep>,
}

#[must_use]
pub fn piecewise_expr_to_latex(raw: &str) -> String {
    if let Ok(pw) = parse_piecewise_str(raw) {
        let fname = pw.fn_name.as_deref().unwrap_or("f");
        let rows: Vec<String> = pw
            .branches
            .iter()
            .map(|b| format!("{} & \\text{{jika }} {}", b.expr_latex, b.domain.cond_latex))
            .collect();
        format!(
            r"{fname}({}) = \begin{{cases}} {} \end{{cases}}",
            pw.var,
            rows.join(r" \\ ")
        )
    } else {
        raw.trim().to_string()
    }
}

pub fn eval_piecewise_str(
    raw: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<PiecewiseEvalResult, MathError> {
    let parsed = parse_piecewise_str(raw)?;
    eval::evaluate_parsed_piecewise(&parsed, env)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn continuous_boundary_is_classified_as_kontinu() {
        let env = BTreeMap::new();
        let res = eval_piecewise_str("piecewise(x^2 | x < 1 ; 2 - x | x >= 1)", &env).unwrap();
        assert_eq!(res.visual.continuities.len(), 1);
        assert_eq!(
            res.visual.continuities[0].kind,
            PiecewiseContinuityKind::Continuous
        );
        assert!(res.display.contains("Kontinu"));
        assert!(res.visual.markers.iter().any(|m| m.closed && (m.x - 1.0).abs() < 1e-9 && (m.y - 1.0).abs() < 1e-9));
        assert!(!res.visual.markers.iter().any(|m| !m.closed));
    }

    #[test]
    fn jump_discontinuity_emits_hollow_and_filled_endpoint_markers() {
        let env = BTreeMap::new();
        let res = eval_piecewise_str("piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)", &env).unwrap();
        assert_eq!(res.visual.continuities.len(), 1);
        assert_eq!(
            res.visual.continuities[0].kind,
            PiecewiseContinuityKind::JumpDiscontinuity
        );
        assert!(res.display.contains("Diskontinu lompat"));
        let hollow = res.visual.markers.iter().find(|m| !m.closed);
        let filled = res.visual.markers.iter().find(|m| m.closed);
        assert!(hollow.is_some());
        assert!(filled.is_some());
        assert!((hollow.unwrap().y - 0.0).abs() < 1e-9);
        assert!((filled.unwrap().y - 1.0).abs() < 1e-9);
    }

    #[test]
    fn removable_hole_and_point_evaluation_work_cleanly() {
        let env = BTreeMap::new();
        let res =
            eval_piecewise_str("piecewise(x + 1 | x != 1 ; 5 | x = 1, x = 1)", &env).unwrap();
        assert_eq!(res.visual.continuities.len(), 1);
        assert_eq!(
            res.visual.continuities[0].kind,
            PiecewiseContinuityKind::RemovableHole
        );
        assert!(res.display.contains("f(1) = 5"));
        assert!(res.visual.markers.iter().any(|m| !m.closed && (m.y - 2.0).abs() < 1e-9));
        assert!(res.visual.markers.iter().any(|m| m.closed && (m.y - 5.0).abs() < 1e-9));

        let res2 =
            eval_piecewise_str("piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1, x = 1)", &env).unwrap();
        assert!(res2.display.contains("f(1) = 2"));
    }

    #[test]
    fn detects_gap_undefined_overlap_warning_and_jika_alias() {
        let env = BTreeMap::new();
        let gap =
            eval_piecewise_str("piecewise(x^2 | x < 0 ; x + 2 | x > 1, x = 0.5)", &env).unwrap();
        assert!(gap.display.contains("Tidak terdefinisi"));

        let overlap =
            eval_piecewise_str("piecewise(x^2 | x <= 2 ; x + 5 | x >= 1)", &env).unwrap();
        assert!(!overlap.visual.domain_warnings.is_empty());

        let alias =
            eval_piecewise_str("jika(f(x) = piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1), f(1))", &env)
                .unwrap();
        assert!(alias.display.contains("f(1) = 2"));
    }

    #[test]
    fn supports_compound_intervals_else_and_domain_restricted_graph_curve() {
        let env = BTreeMap::new();
        let res = eval_piecewise_str(
            "piecewise(-1 | x < 0 ; x | 0 <= x < 2 ; 4 | lainnya, x = 1)",
            &env,
        )
        .unwrap();
        assert!(res.display.contains("f(1) = 1"));
        assert_eq!(res.visual.branches.len(), 3);

        let restricted = split_domain_restricted_graph_expr("x^2 | x < 0");
        assert!(restricted.is_some());
        assert!(split_domain_restricted_graph_expr("|x| + 1").is_none());
    }
}
