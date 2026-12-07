use std::collections::BTreeMap;
use std::str::FromStr;

use dashu::integer::IBig;
use dashu::rational::RBig;
use mathra_core::{
    BoardHistory, BoardState, ExactValue, LinearSolution, MathBlock, Point2D, SamplingConfig,
    Viewport, analyze_segment, eval_str, find_roots, generate_column_multiplication,
    generate_porogapit, linear_regression, parse_expr, polynomial_regression, sample_curve_f64,
    solve_linear_equation, summarize,
};

#[test]
fn accuracy_exact_arithmetic_and_radicals() {
    // Classic IEEE-754 failure: 0.1 + 0.2 - 0.3 must be exact 0.
    assert_eq!(eval_str("0.1 + 0.2 - 0.3").unwrap(), ExactValue::zero());

    // Huge integer cancellation impossible in f64 (53-bit mantissa).
    let huge = eval_str("(1000000000000000000000000000001 / 3) - (1000000000000000000000000000000 / 3)")
        .unwrap();
    assert_eq!(huge, ExactValue::from_ratio(1, 3).unwrap());

    // Radical binomial expansion: (√2 + √3)^2 = 5 + 2√6.
    assert_eq!(
        eval_str(r"(\sqrt{2} + \sqrt{3})^2").unwrap().to_string(),
        "5 + 2√6"
    );

    // Rationalizing difference of two square roots: 1 / (√5 - √2) = (√5 + √2)/3 = √2/3 + √5/3.
    let rat = eval_str(r"\frac{1}{\sqrt{5} - \sqrt{2}}").unwrap();
    assert_eq!(rat.to_string(), "√2/3 + √5/3");
    assert_eq!(rat.to_latex(), r"\frac{\sqrt{2}}{3} + \frac{\sqrt{5}}{3}");

    // Geometry distance: A(-1, 2) to B(3, 8) -> √(4^2 + 6^2) = √52 = 2√13.
    let seg = analyze_segment(&Point2D::from_ints(-1, 2), &Point2D::from_ints(3, 8)).unwrap();
    assert_eq!(seg.distance_exact.to_string(), "2√13");
    assert!((seg.distance_f64 - 52.0_f64.sqrt()).abs() < 1e-12);
}

#[test]
fn accuracy_linear_equation_step_by_step() {
    // 2x + 5 = 5x - 4  =>  x = 3
    let t1 = solve_linear_equation(
        "x",
        &RBig::from(2),
        &RBig::from(5),
        &RBig::from(5),
        &RBig::from(-4),
    );
    assert_eq!(t1.solution, LinearSolution::Unique(ExactValue::from_int(3)));
    assert!(t1.steps.len() >= 4);

    // 3x + 2 = 4  =>  x = 2/3
    let t2 = solve_linear_equation(
        "x",
        &RBig::from(3),
        &RBig::from(2),
        &RBig::ZERO,
        &RBig::from(4),
    );
    assert_eq!(
        t2.solution,
        LinearSolution::Unique(ExactValue::from_ratio(2, 3).unwrap())
    );

    // 2x + 3 = 2x + 7  =>  NoSolution
    let t3 = solve_linear_equation(
        "x",
        &RBig::from(2),
        &RBig::from(3),
        &RBig::from(2),
        &RBig::from(7),
    );
    assert_eq!(t3.solution, LinearSolution::NoSolution);

    // 2x + 3 = 2x + 3  =>  InfiniteSolutions
    let t4 = solve_linear_equation(
        "x",
        &RBig::from(2),
        &RBig::from(3),
        &RBig::from(2),
        &RBig::from(3),
    );
    assert_eq!(t4.solution, LinearSolution::InfiniteSolutions);
}

#[test]
fn accuracy_porogapit_and_column_multiplication() {
    // Large integer porogapit: verify dividend == quotient * divisor + remainder.
    let dividend = IBig::from(987_654_321_i64);
    let divisor = IBig::from(37_i64);
    let trace = generate_porogapit(&dividend, &divisor, 0).unwrap();
    let q = IBig::from_str(&trace.integer_quotient).unwrap();
    let r = IBig::from_str(&trace.remainder).unwrap();
    assert_eq!(&q * &divisor + &r, dividend);
    assert!(r >= IBig::ZERO && r < divisor);

    // Repeating decimal 1/7 = 0.(142857).
    let seventh = generate_porogapit(&IBig::from(1), &IBig::from(7), 12).unwrap();
    assert_eq!(seventh.decimal_digits, "142857");
    assert_eq!(seventh.repeating_start, Some(0));
    assert_eq!(seventh.formatted_quotient(), "0.(142857)");

    // Column multiplication: -456 * 789 = -359784, verify sum of shifted partial products.
    let mul = generate_column_multiplication(&IBig::from(-456), &IBig::from(789));
    assert_eq!(mul.final_product, "-359784");
    assert!(mul.is_negative);
    let mut reconstructed = IBig::ZERO;
    for row in &mul.partial_products {
        let val = IBig::from_str(&row.value).unwrap();
        let shift_mul = IBig::from(10u8).pow(row.shift);
        reconstructed += val * shift_mul;
    }
    assert_eq!(reconstructed, IBig::from(359_784));
}

#[test]
fn accuracy_plotter_roots_and_domain_boundaries() {
    let env = BTreeMap::new();

    // sin(x) roots on [-7, 7] -> -2π, -π, 0, π, 2π.
    let sin_expr = parse_expr("sin(x)").unwrap();
    let roots = find_roots(&sin_expr, "x", &env, -7.0, 7.0, 512);
    let expected = [
        -2.0 * std::f64::consts::PI,
        -std::f64::consts::PI,
        0.0,
        std::f64::consts::PI,
        2.0 * std::f64::consts::PI,
    ];
    assert_eq!(roots.len(), expected.len());
    for (got, exp) in roots.iter().zip(expected.iter()) {
        assert!((got - exp).abs() < 1e-11, "root mismatch: got {got}, expected {exp}");
    }

    // Cubic roots of (x - 1)(x - 2)(x - 3) = x^3 - 6x^2 + 11x - 6.
    let cubic = parse_expr("x^3 - 6x^2 + 11x - 6").unwrap();
    let cubic_roots = find_roots(&cubic, "x", &env, 0.0, 4.0, 512);
    assert_eq!(cubic_roots.len(), 3);
    assert!((cubic_roots[0] - 1.0).abs() < 1e-11);
    assert!((cubic_roots[1] - 2.0).abs() < 1e-11);
    assert!((cubic_roots[2] - 3.0).abs() < 1e-11);

    // Shifted asymptote 1/(x - 2): no false roots and no stroke crossing x = 2.
    let shifted = parse_expr("1 / (x - 2)").unwrap();
    assert!(find_roots(&shifted, "x", &env, -2.0, 6.0, 512).is_empty());
    let vp = Viewport::new(-2.0, 6.0, -5.0, 5.0, 800.0, 600.0);
    let pts = sample_curve_f64(&shifted, "x", &env, &vp, &SamplingConfig::default());
    for pair in pts.chunks_exact(2).collect::<Vec<_>>().windows(2) {
        let (x0, y0) = (pair[0][0], pair[0][1]);
        let (x1, y1) = (pair[1][0], pair[1][1]);
        if x0.is_finite() && y0.is_finite() && x1.is_finite() && y1.is_finite() {
            assert!(
                !(x0 < 2.0 && x1 > 2.0),
                "fake asymptote line crossed x=2: ({x0}, {y0}) -> ({x1}, {y1})"
            );
        }
    }

    // Domain boundary: sqrt(x) on [-3, 4] must never emit valid points for x < 0.
    let root_expr = parse_expr("sqrt(x)").unwrap();
    let sqrt_pts = sample_curve_f64(&root_expr, "x", &env, &vp, &SamplingConfig::default());
    assert!(!sqrt_pts.is_empty());
    for pair in sqrt_pts.chunks_exact(2) {
        if pair[0].is_finite() && pair[1].is_finite() {
            assert!(pair[0] >= -1e-12, "plotted sqrt(x) at negative x = {}", pair[0]);
            assert!((pair[1] - pair[0].max(0.0).sqrt()).abs() < 1e-9);
        }
    }
}

#[test]
fn accuracy_anscombe_quartet_and_shifted_cubic_qr() {
    // Anscombe's Quartet Dataset I — classic textbook statistics benchmark.
    let xs = [10.0, 8.0, 13.0, 9.0, 11.0, 14.0, 6.0, 4.0, 12.0, 7.0, 5.0];
    let ys = [
        8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68,
    ];

    let sx = summarize(&xs).unwrap();
    let sy = summarize(&ys).unwrap();
    assert!((sx.mean - 9.0).abs() < 1e-12);
    assert!((sx.sample_variance.unwrap() - 11.0).abs() < 1e-12);
    assert!((sy.mean - 7.500_909_090_909_091).abs() < 1e-9);
    assert!((sy.sample_variance.unwrap() - 4.127_269_090_909_091).abs() < 1e-9);

    let pts: Vec<(f64, f64)> = xs.into_iter().zip(ys).collect();
    let reg = linear_regression(&pts).unwrap();
    assert!((reg.coefficients[0] - 3.000_090_909_090_909).abs() < 1e-6);
    assert!((reg.coefficients[1] - 0.500_090_909_090_909).abs() < 1e-6);
    assert!((reg.r_squared - 0.666_542_459_508_775).abs() < 1e-6);

    // Cubic polynomial fit with large x-offset (1000..=1010) to verify centered QR stability.
    // y = 2 - 3*(x - 1000) + 0.5*(x - 1000)^2 - 0.25*(x - 1000)^3
    let cubic_pts: Vec<(f64, f64)> = (0..=10)
        .map(|k| {
            let t = k as f64;
            let x = 1000.0 + t;
            let y = 2.0 - 3.0 * t + 0.5 * t * t - 0.25 * t * t * t;
            (x, y)
        })
        .collect();
    let fit = polynomial_regression(&cubic_pts, 3).unwrap();
    assert!((fit.r_squared - 1.0).abs() < 1e-12);
    assert!(fit.rmse < 1e-9);
    for &(x, y) in &cubic_pts {
        assert!((fit.predict(x) - y).abs() < 1e-6);
    }
}

#[test]
fn accuracy_reactive_board_and_undo_redo_flow() {
    let mut history = BoardHistory::new(BoardState::new());
    history.commit(|b| {
        b.upsert_block(MathBlock {
            id: "x1".into(),
            x: 0.0,
            y: 0.0,
            label: Some("x1".into()),
            expression: "1".into(),
            ..Default::default()
        });
        b.upsert_block(MathBlock {
            id: "y1".into(),
            x: 0.0,
            y: 40.0,
            label: Some("y1".into()),
            expression: "2".into(),
            ..Default::default()
        });
        b.upsert_block(MathBlock {
            id: "x2".into(),
            x: 0.0,
            y: 80.0,
            label: Some("x2".into()),
            expression: "3".into(),
            ..Default::default()
        });
        b.upsert_block(MathBlock {
            id: "y2".into(),
            x: 0.0,
            y: 120.0,
            label: Some("y2".into()),
            expression: "5".into(),
            ..Default::default()
        });
        b.upsert_block(MathBlock {
            id: "dist".into(),
            x: 200.0,
            y: 0.0,
            label: Some("d".into()),
            expression: r"\sqrt{(x2 - x1)^2 + (y2 - y1)^2}".into(),
            ..Default::default()
        });
    });

    let eval1 = history.current().evaluate_all().unwrap();
    assert_eq!(eval1["dist"].as_ref().unwrap().to_string(), "√13");

    // Simulate dragging point B from (3, 5) to (4, 6) -> Δx=3, Δy=4 -> d = 5.
    history.commit(|b| {
        b.upsert_block(MathBlock {
            id: "x2".into(),
            x: 0.0,
            y: 80.0,
            label: Some("x2".into()),
            expression: "4".into(),
            ..Default::default()
        });
        b.upsert_block(MathBlock {
            id: "y2".into(),
            x: 0.0,
            y: 120.0,
            label: Some("y2".into()),
            expression: "6".into(),
            ..Default::default()
        });
    });
    let eval2 = history.current().evaluate_all().unwrap();
    assert_eq!(eval2["dist"].as_ref().unwrap().to_string(), "5");

    // Undo restores exact √13.
    assert!(history.undo());
    let eval_undo = history.current().evaluate_all().unwrap();
    assert_eq!(eval_undo["dist"].as_ref().unwrap().to_string(), "√13");
}
