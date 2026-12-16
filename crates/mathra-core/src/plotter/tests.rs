use std::collections::BTreeMap;
use std::time::Instant;

use super::*;
use crate::expr::parse_expr;

#[test]
fn heckbert_grid_always_uses_1_2_5_multiples() {
    for &(min, max, target) in &[
        (-10.0, 10.0, 10),
        (-0.037, 0.089, 8),
        (0.0, 4700.0, 7),
        (-3.14, 3.14, 6),
    ] {
        let ticks = compute_grid_ticks(min, max, target);
        let exp = ticks.major_step.log10().floor();
        let mantissa = ticks.major_step / 10.0_f64.powf(exp);
        let is_1_2_5 = (mantissa - 1.0).abs() < 1e-9
            || (mantissa - 2.0).abs() < 1e-9
            || (mantissa - 5.0).abs() < 1e-9;
        assert!(
            is_1_2_5,
            "major_step {} (mantissa {}) is not 1-2-5 for [{min}, {max}]",
            ticks.major_step, mantissa
        );
        assert!(!ticks.major_ticks.is_empty());
    }
}

#[test]
fn adaptive_sampling_breaks_asymptotes_without_fake_vertical_lines() {
    let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
    let env = BTreeMap::new();
    let cfg = SamplingConfig::default();

    // 1/x has a vertical asymptote at x = 0.
    let recip = parse_expr("1 / x").unwrap();
    let pts = sample_curve_f64(&recip, "x", &env, &vp, &cfg);
    assert!(
        pts.iter().any(|v| v.is_nan()),
        "expected NaN discontinuity break for 1/x"
    );

    // Verify no consecutive valid pair jumps across x = 0 from negative y to positive y.
    for pair in pts.chunks_exact(2).collect::<Vec<_>>().windows(2) {
        let (x0, y0) = (pair[0][0], pair[0][1]);
        let (x1, y1) = (pair[1][0], pair[1][1]);
        if x0.is_finite() && y0.is_finite() && x1.is_finite() && y1.is_finite() {
            assert!(
                !(x0 < 0.0 && x1 > 0.0),
                "fake asymptote line crossed x=0: ({x0}, {y0}) -> ({x1}, {y1})"
            );
        }
    }

    // tan(x) has asymptotes at ±π/2 and ±3π/2 inside [-5, 5].
    let tan_expr = parse_expr("tan(x)").unwrap();
    let tan_pts = sample_curve_f64(&tan_expr, "x", &env, &vp, &cfg);
    let nan_breaks = tan_pts
        .chunks_exact(2)
        .filter(|p| p[0].is_nan() && p[1].is_nan())
        .count();
    assert!(
        nan_breaks >= 4,
        "expected at least 4 asymptote breaks for tan(x) on [-5, 5], got {nan_breaks}"
    );
}

#[test]
fn batched_curves_f32_packs_multiple_curves_with_nan_separator() {
    let vp = Viewport::new(-4.0, 4.0, -4.0, 4.0, 600.0, 400.0);
    let env = BTreeMap::new();
    let f = parse_expr("x^2 - 1").unwrap();
    let g = parse_expr("2x + 1").unwrap();

    let batch = sample_curves_batch_f32(&[&f, &g], "x", &env, &vp, &SamplingConfig::default());
    assert_eq!(batch.curve_ranges.len(), 2);
    let (_, end0) = batch.curve_ranges[0];
    let (start1, _) = batch.curve_ranges[1];
    assert_eq!(start1, end0 + 2);
    assert!(batch.buffer[end0].is_nan());
    assert!(batch.buffer[end0 + 1].is_nan());
}

#[test]
fn brent_finds_accurate_roots_intersections_and_rejects_asymptotes() {
    let env = BTreeMap::new();

    // Roots of x^2 - 2 = 0 are ±√2.
    let quad = parse_expr("x^2 - 2").unwrap();
    let roots = find_roots(&quad, "x", &env, -5.0, 5.0, 512);
    assert_eq!(roots.len(), 2);
    assert!((roots[0] + 2.0_f64.sqrt()).abs() < 1e-10);
    assert!((roots[1] - 2.0_f64.sqrt()).abs() < 1e-10);

    // 1/x has NO real roots despite sign change across x = 0.
    let recip = parse_expr("1 / x").unwrap();
    assert!(find_roots(&recip, "x", &env, -5.0, 5.0, 512).is_empty());

    // tan(x) on [-2, 2] has only x = 0 as root (not ±π/2).
    let tan_expr = parse_expr("tan(x)").unwrap();
    let tan_roots = find_roots(&tan_expr, "x", &env, -2.0, 2.0, 512);
    assert_eq!(tan_roots.len(), 1);
    assert!(tan_roots[0].abs() < 1e-10);

    // Intersection of y = x^2 and y = x + 2 at (-1, 1) and (2, 4).
    let f = parse_expr("x^2").unwrap();
    let g = parse_expr("x + 2").unwrap();
    let hits = find_intersections(&f, &g, "x", &env, -5.0, 5.0, 512);
    assert_eq!(hits.len(), 2);
    assert!((hits[0].0 + 1.0).abs() < 1e-10 && (hits[0].1 - 1.0).abs() < 1e-10);
    assert!((hits[1].0 - 2.0).abs() < 1e-10 && (hits[1].1 - 4.0).abs() < 1e-10);
}

#[test]
fn classifies_explicit_implicit_inequality_and_excludes_xy_from_parameters() {
    assert_eq!(classify_graph_expr("x^2 - 2"), GraphExprKind::Explicit);
    assert_eq!(classify_graph_expr("y = 2x + 1"), GraphExprKind::Explicit);
    assert_eq!(classify_graph_expr("x^2 + y^2 = 25"), GraphExprKind::Implicit);
    assert_eq!(classify_graph_expr("x = 3"), GraphExprKind::Implicit);
    assert_eq!(classify_graph_expr("y^2 = 4x"), GraphExprKind::Implicit);
    assert_eq!(classify_graph_expr("x^2 + y^2 <= 16"), GraphExprKind::Inequality2d);
    assert_eq!(classify_graph_expr("2x + y < 6"), GraphExprKind::Inequality2d);
    assert_eq!(classify_graph_expr("y >= x^2 - 2"), GraphExprKind::Inequality2d);
    assert_eq!(classify_graph_expr("x > 1"), GraphExprKind::Inequality2d);

    let params = extract_graph_parameters(&[
        "x^2 + y^2 = r^2".to_string(),
        "a*x + b*y <= 6".to_string(),
        "k*sin(x) + pi".to_string(),
    ]);
    assert_eq!(params, vec!["a", "b", "k", "r"]);
}

#[test]
fn marching_squares_circle_accuracy_all_quadrants_and_no_nan() {
    let vp = Viewport::new(-7.0, 7.0, -7.0, 7.0, 800.0, 800.0);
    let env = BTreeMap::new();
    let cfg = ImplicitSamplingConfig::default();

    let out = sample_implicit_graph("x^2 + y^2 = 25", &env, &vp, &cfg);
    assert_eq!(out.kind, GraphExprKind::Implicit);
    assert!(!out.strict);
    assert!(out.error.is_none());
    assert!(out.fill_rects.is_empty());
    assert!(out.segments.len() >= 100 * 4, "expected rich circle contour");
    assert_eq!(out.segments.len() % 4, 0);

    let mut q = [false; 4];
    for seg in out.segments.chunks_exact(4) {
        for &(x, y) in &[(seg[0] as f64, seg[1] as f64), (seg[2] as f64, seg[3] as f64)] {
            assert!(x.is_finite() && y.is_finite(), "non-finite segment endpoint");
            let err = (x * x + y * y - 25.0).abs();
            assert!(err < 0.05, "circle point ({x}, {y}) residual too large: {err}");
            if x > 0.5 && y > 0.5 {
                q[0] = true;
            } else if x < -0.5 && y > 0.5 {
                q[1] = true;
            } else if x < -0.5 && y < -0.5 {
                q[2] = true;
            } else if x > 0.5 && y < -0.5 {
                q[3] = true;
            }
        }
    }
    assert!(q.iter().all(|&seen| seen), "all 4 quadrants must be covered: {q:?}");

    // Parameterized circle x^2 + y^2 = a^2 with a = 4.
    let mut penv = BTreeMap::new();
    penv.insert("a".to_string(), 4.0);
    let param_out = sample_implicit_graph("x^2 + y^2 = a^2", &penv, &vp, &cfg);
    assert!(param_out.segments.len() >= 80 * 4);
    for seg in param_out.segments.chunks_exact(4) {
        let err = ((seg[0] as f64).powi(2) + (seg[1] as f64).powi(2) - 16.0).abs();
        assert!(err < 0.05, "param circle residual too large: {err}");
    }
}

#[test]
fn marching_squares_ellipse_hyperbola_and_asymptote_guard() {
    let vp = Viewport::new(-6.0, 6.0, -6.0, 6.0, 800.0, 800.0);
    let env = BTreeMap::new();
    let cfg = ImplicitSamplingConfig::default();

    // Ellipse x^2/9 + y^2/4 = 1
    let ell = sample_implicit_graph("x^2/9 + y^2/4 = 1", &env, &vp, &cfg);
    assert!(ell.error.is_none() && ell.segments.len() >= 60 * 4);
    for seg in ell.segments.chunks_exact(4) {
        let (x, y) = (seg[0] as f64, seg[1] as f64);
        let err = (x * x / 9.0 + y * y / 4.0 - 1.0).abs();
        assert!(err < 0.05, "ellipse point ({x}, {y}) residual {err}");
    }

    // Hyperbola x^2 - y^2 = 4 (two branches: x >= 2 and x <= -2)
    let hyp = sample_implicit_graph("x^2 - y^2 = 4", &env, &vp, &cfg);
    assert!(hyp.error.is_none() && hyp.segments.len() >= 60 * 4);
    let mut has_pos = false;
    let mut has_neg = false;
    for seg in hyp.segments.chunks_exact(4) {
        let (x1, y1, x2, _y2) = (seg[0] as f64, seg[1] as f64, seg[2] as f64, seg[3] as f64);
        assert!((x1 * x1 - y1 * y1 - 4.0).abs() < 0.05);
        assert!(!(x1 < -1.0 && x2 > 1.0), "branches must not connect across x=0");
        if x1 > 1.5 {
            has_pos = true;
        }
        if x1 < -1.5 {
            has_neg = true;
        }
    }
    assert!(has_pos && has_neg, "both hyperbola branches must be present");

    // Reciprocal asymptote guard: 1/x + 1/y = 1 must NOT draw fake segments crossing x=0 or y=0
    let asym = sample_implicit_graph("1/x + 1/y = 1", &env, &vp, &cfg);
    assert!(asym.error.is_none());
    assert!(asym.segments.len() >= 40 * 4, "valid curve branches must still be drawn");
    for seg in asym.segments.chunks_exact(4) {
        let (x1, y1, x2, y2) = (seg[0] as f64, seg[1] as f64, seg[2] as f64, seg[3] as f64);
        assert!(x1.is_finite() && y1.is_finite() && x2.is_finite() && y2.is_finite());
        assert!(
            !(x1 * x2 < 0.0 && (x1 - x2).abs() < 1.0 && y1.abs() > 0.25),
            "fake segment crossed vertical asymptote x=0: ({x1},{y1})->({x2},{y2})"
        );
        assert!(
            !(y1 * y2 < 0.0 && (y1 - y2).abs() < 1.0 && x1.abs() > 0.25),
            "fake segment crossed horizontal asymptote y=0: ({x1},{y1})->({x2},{y2})"
        );
    }
}

#[test]
fn inequality_2d_shading_oracle_and_strict_flag() {
    let vp = Viewport::new(-6.0, 6.0, -6.0, 6.0, 800.0, 800.0);
    let env = BTreeMap::new();
    let cfg = ImplicitSamplingConfig::default();

    // Non-strict disk: x^2 + y^2 <= 9
    let disk = sample_implicit_graph("x^2 + y^2 <= 9", &env, &vp, &cfg);
    assert_eq!(disk.kind, GraphExprKind::Inequality2d);
    assert!(!disk.strict);
    assert!(!disk.segments.is_empty());
    assert!(!disk.fill_rects.is_empty());
    assert_eq!(disk.fill_rects.len() % 4, 0);

    let mut covers_origin = false;
    let mut covers_outside = false;
    for rect in disk.fill_rects.chunks_exact(4) {
        let (x0, x1, y0, y1) = (rect[0] as f64, rect[1] as f64, rect[2] as f64, rect[3] as f64);
        let cx = 0.5 * (x0 + x1);
        let cy = 0.5 * (y0 + y1);
        assert!(
            cx * cx + cy * cy <= 9.0 + 1e-4,
            "fill rect center ({cx}, {cy}) outside disk x^2 + y^2 <= 9"
        );
        if x0 <= 0.0 && 0.0 <= x1 && y0 <= 0.0 && 0.0 <= y1 {
            covers_origin = true;
        }
        if x0 <= 5.0 && 5.0 <= x1 && y0 <= 5.0 && 5.0 <= y1 {
            covers_outside = true;
        }
    }
    assert!(covers_origin, "origin (0,0) must be shaded inside x^2+y^2<=9");
    assert!(!covers_outside, "point (5,5) must NOT be shaded inside x^2+y^2<=9");

    // Strict half-plane: 2x + y < 6
    let half = sample_implicit_graph("2x + y < 6", &env, &vp, &cfg);
    assert_eq!(half.kind, GraphExprKind::Inequality2d);
    assert!(half.strict, "strict `<` must set strict=true");
    assert!(!half.segments.is_empty());
    assert!(!half.fill_rects.is_empty());

    let mut covers_inside = false;
    let mut covers_far_outside = false;
    for rect in half.fill_rects.chunks_exact(4) {
        let (x0, x1, y0, y1) = (rect[0] as f64, rect[1] as f64, rect[2] as f64, rect[3] as f64);
        let cx = 0.5 * (x0 + x1);
        let cy = 0.5 * (y0 + y1);
        assert!(
            2.0 * cx + cy < 6.0 + 1e-4,
            "fill rect center ({cx}, {cy}) violates 2x + y < 6"
        );
        if x0 <= 0.0 && 0.0 <= x1 && y0 <= 0.0 && 0.0 <= y1 {
            covers_inside = true;
        }
        if x0 <= 5.0 && 5.0 <= x1 && y0 <= 5.0 && 5.0 <= y1 {
            covers_far_outside = true;
        }
    }
    assert!(covers_inside, "(0,0) must be shaded for 2x+y<6");
    assert!(!covers_far_outside, "(5,5) must NOT be shaded for 2x+y<6");
}

#[test]
fn implicit_plotter_zero_panics_on_malformed_and_empty_sets_and_meets_60fps_budget() {
    let vp = Viewport::new(-6.0, 6.0, -6.0, 6.0, 800.0, 600.0);
    let env = BTreeMap::new();
    let cfg = ImplicitSamplingConfig::default();

    for bad in [
        "",
        "x^2 + y^2 =",
        "x^2 + y^2 <= <= 4",
        "1/0 + y = 1",
        "x^2 + y^2 = -9",
        "x = y = 1",
        "<= 5",
        "sqrt(-x^2 - y^2 - 1) = 0",
    ] {
        let res = sample_implicit_graph(bad, &env, &vp, &cfg);
        assert!(res.segments.iter().all(|v| v.is_finite()));
        assert!(res.fill_rects.iter().all(|v| v.is_finite()));
    }
    let empty_circle = sample_implicit_graph("x^2 + y^2 = -9", &env, &vp, &cfg);
    assert!(empty_circle.segments.is_empty());

    // 60fps performance budget check for interactive + settled resolution.
    let interactive_cfg = ImplicitSamplingConfig {
        resolution: 64,
        ..ImplicitSamplingConfig::default()
    };
    let t0 = Instant::now();
    let s1 = sample_implicit_graph("x^2 + y^2 = 16", &env, &vp, &interactive_cfg);
    let s2 = sample_implicit_graph("x^2 + y^2 <= 9", &env, &vp, &interactive_cfg);
    let elapsed_ms = t0.elapsed().as_secs_f64() * 1000.0;
    assert!(!s1.segments.is_empty() && !s2.fill_rects.is_empty());
    assert!(
        elapsed_ms < 16.6,
        "implicit + inequality interactive sampling exceeded 16.6ms budget: {elapsed_ms:.3}ms"
    );
}
