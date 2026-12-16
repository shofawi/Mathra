use std::collections::BTreeMap;

use mathra_core::{
    AngleUnit, ImplicitGraphSample, ImplicitSamplingConfig, Viewport, sample_implicit_graph,
    with_angle_unit,
};
use tauri::State;

use crate::{AppState, extract_f64_env};

#[allow(clippy::too_many_arguments)]
pub(crate) fn sample_implicit_graphs_core(
    expressions: &[String],
    x_min: f64,
    x_max: f64,
    y_min: f64,
    y_max: f64,
    width_px: f64,
    height_px: f64,
    resolution: Option<usize>,
    env: &BTreeMap<String, f64>,
    unit: AngleUnit,
) -> Vec<ImplicitGraphSample> {
    let viewport = Viewport::new(x_min, x_max, y_min, y_max, width_px, height_px);
    let mut cfg = ImplicitSamplingConfig::default();
    if let Some(res) = resolution {
        cfg.resolution = res.clamp(16, 256);
    }

    with_angle_unit(unit, || {
        expressions
            .iter()
            .map(|expr| sample_implicit_graph(expr, env, &viewport, &cfg))
            .collect()
    })
}

#[allow(clippy::too_many_arguments)]
#[tauri::command]
pub fn sample_implicit_graphs(
    state: State<'_, AppState>,
    expressions: Vec<String>,
    x_min: f64,
    x_max: f64,
    y_min: f64,
    y_max: f64,
    width_px: f64,
    height_px: f64,
    resolution: Option<usize>,
    params: Option<BTreeMap<String, f64>>,
) -> Result<Vec<ImplicitGraphSample>, String> {
    let (mut env, unit) = {
        let history = state.history.lock().map_err(|e| e.to_string())?;
        (extract_f64_env(&history), history.current().angle_unit)
    };
    if let Some(extra) = params {
        for (k, v) in extra {
            if v.is_finite() {
                env.insert(k, v);
            }
        }
    }

    Ok(sample_implicit_graphs_core(
        &expressions,
        x_min,
        x_max,
        y_min,
        y_max,
        width_px,
        height_px,
        resolution,
        &env,
        unit,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use mathra_core::{GraphExprKind, extract_graph_parameters};

    #[test]
    fn ipc_sample_implicit_graphs_serializes_implicit_inequality_and_explicit_cleanly() {
        let mut env = BTreeMap::new();
        env.insert("r".to_string(), 4.0);
        let exprs = vec![
            "x^2 + y^2 = r^2".to_string(),
            "x^2 + y^2 <= 9".to_string(),
            "2x + y < 6".to_string(),
            "x^2 - 2".to_string(),
        ];

        let samples = sample_implicit_graphs_core(
            &exprs,
            -6.0,
            6.0,
            -6.0,
            6.0,
            800.0,
            600.0,
            Some(96),
            &env,
            AngleUnit::Rad,
        );
        assert_eq!(samples.len(), 4);

        assert_eq!(samples[0].kind, GraphExprKind::Implicit);
        assert!(!samples[0].strict);
        assert!(!samples[0].segments.is_empty());
        assert!(samples[0].fill_rects.is_empty());
        assert!(samples[0].error.is_none());

        assert_eq!(samples[1].kind, GraphExprKind::Inequality2d);
        assert!(!samples[1].strict);
        assert!(!samples[1].segments.is_empty());
        assert!(!samples[1].fill_rects.is_empty());

        assert_eq!(samples[2].kind, GraphExprKind::Inequality2d);
        assert!(samples[2].strict);
        assert!(!samples[2].segments.is_empty());
        assert!(!samples[2].fill_rects.is_empty());

        assert_eq!(samples[3].kind, GraphExprKind::Explicit);
        assert!(samples[3].segments.is_empty());
        assert!(samples[3].fill_rects.is_empty());

        // Verify JSON contract roundtrip with serde_json.
        let json = serde_json::to_string(&samples).expect("serialize ImplicitGraphSample");
        let parsed: Vec<ImplicitGraphSample> =
            serde_json::from_str(&json).expect("deserialize ImplicitGraphSample");
        assert_eq!(parsed.len(), 4);
        assert_eq!(parsed[2].kind, GraphExprKind::Inequality2d);
        assert!(parsed[2].strict);

        // Parameter detection must exclude x and y.
        let params = extract_graph_parameters(&exprs);
        assert_eq!(params, vec!["r"]);
    }
}
