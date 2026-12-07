use std::collections::BTreeMap;
use std::str::FromStr;
use std::time::Instant;

use dashu::integer::IBig;
use mathra_core::{
    BoardHistory, BoardState, ExactValue, MathBlock, MathError, QuartileMethod, SamplingConfig,
    Viewport, compute_grid_ticks, eval_str, find_roots, generate_column_multiplication,
    generate_porogapit, linear_regression, parse_expr, polynomial_regression, sample_curve_f64,
    sample_curves_batch_f32, summarize, summarize_with_method,
};

struct XorShift64(u64);

impl XorShift64 {
    fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn range_i64(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next_u64() % span) as i64
    }
}

fn gen_rational(rng: &mut XorShift64) -> ExactValue {
    let num = rng.range_i64(-25, 25);
    let den = rng.range_i64(1, 12);
    ExactValue::from_ratio(num, den).unwrap()
}

fn gen_quadratic_radical(rng: &mut XorShift64) -> ExactValue {
    let a = gen_rational(rng);
    let b = gen_rational(rng);
    let rads = [2i64, 3, 5, 6, 7, 10, 11, 13];
    let d = rads[(rng.next_u64() as usize) % rads.len()];
    let root = ExactValue::from_int(d).checked_sqrt().unwrap();
    a.checked_add(&b.checked_mul(&root).unwrap()).unwrap()
}

#[test]
fn hardening_parser_mathlive_and_transcendentals() {
    // Transcendentals and irrational constants must be ExactValue::Decimal (inexact), never fake rationals.
    let s1 = eval_str("sin(1)").unwrap();
    assert!(!s1.is_exact(), "sin(1) must be Decimal, got {s1:?}");
    assert!((s1.to_f64() - 1.0_f64.sin()).abs() < 1e-12);

    let ln2 = eval_str("ln(2)").unwrap();
    assert!(!ln2.is_exact());
    assert!((ln2.to_f64() - 2.0_f64.ln()).abs() < 1e-12);

    let pi = eval_str("pi").unwrap();
    assert!(!pi.is_exact());
    assert!((pi.to_f64() - std::f64::consts::PI).abs() < 1e-14);

    // Exact identities remain exact.
    assert_eq!(eval_str("sin(0)").unwrap(), ExactValue::zero());
    assert!(eval_str("sin(0)").unwrap().is_exact());
    assert_eq!(eval_str("cos(0)").unwrap(), ExactValue::one());
    assert_eq!(eval_str("ln(1)").unwrap(), ExactValue::zero());
    assert_eq!(eval_str("exp(0)").unwrap(), ExactValue::one());

    // MathLive LaTeX syntax: parenless trig, absolute bars, nth roots, odd negative roots.
    let mut env = BTreeMap::new();
    env.insert("x".to_string(), ExactValue::zero());
    assert_eq!(parse_expr(r"\sin x").unwrap().eval(&env).unwrap(), ExactValue::zero());
    assert_eq!(parse_expr(r"\cos x").unwrap().eval(&env).unwrap(), ExactValue::one());

    assert_eq!(eval_str(r"\left|3 - 10\right|").unwrap(), ExactValue::from_int(7));
    assert_eq!(eval_str("2|-5| + 1").unwrap(), ExactValue::from_int(11));
    assert_eq!(eval_str(r"\sqrt[3]{-8}").unwrap(), ExactValue::from_int(-2));
    assert_eq!(eval_str(r"\sqrt[3]{27}").unwrap(), ExactValue::from_int(3));
    assert_eq!(eval_str("(-27)^(2/3)").unwrap(), ExactValue::from_int(9));

    // Even root of negative number must still fail cleanly.
    assert!(eval_str("(-16)^(1/4)").is_err());

    // Deep nesting must fail with ParseError instead of overflowing the stack.
    let deep = format!("{}1{}", "(".repeat(400), ")".repeat(400));
    assert!(matches!(
        parse_expr(&deep),
        Err(MathError::ParseError { .. })
    ));
}

#[test]
fn property_exact_value_algebraic_axioms() {
    let mut rng = XorShift64::new(0x5EED_CAFE_1234_5678);

    // 200 randomized exact radical & rational algebraic axiom checks.
    for _ in 0..200 {
        let x = gen_quadratic_radical(&mut rng);
        let y = gen_quadratic_radical(&mut rng);
        let z = gen_rational(&mut rng);

        // Commutativity: x + y == y + x and x * y == y * x.
        assert_eq!(x.checked_add(&y).unwrap(), y.checked_add(&x).unwrap());
        assert_eq!(x.checked_mul(&y).unwrap(), y.checked_mul(&x).unwrap());

        // Additive inverse: (x + y) - y == x.
        let sum = x.checked_add(&y).unwrap();
        assert_eq!(sum.checked_sub(&y).unwrap(), x);

        // Distributivity: z * (x + y) == z * x + z * y.
        let lhs = z.checked_mul(&sum).unwrap();
        let rhs = z
            .checked_mul(&x)
            .unwrap()
            .checked_add(&z.checked_mul(&y).unwrap())
            .unwrap();
        assert_eq!(lhs, rhs);

        // Multiplicative inverse: (x / y) * y == x for non-zero binomial radical y.
        if !y.is_zero() {
            let q = x.checked_div(&y).unwrap();
            let back = q.checked_mul(&y).unwrap();
            if q.is_exact() && back.is_exact() {
                assert_eq!(back, x, "inverse failed for x={x}, y={y}");
            } else {
                assert!((back.to_f64() - x.to_f64()).abs() < 1e-11);
            }
        }

        // Consistency between f64 and 34-digit decimal representation.
        let dec_f64 = x.to_decimal().to_f64().value();
        let direct_f64 = x.to_f64();
        let scale = direct_f64.abs().max(1.0);
        assert!(
            (dec_f64 - direct_f64).abs() <= 1e-12 * scale,
            "f64 mismatch for {x}: {direct_f64} vs {dec_f64}"
        );
    }

    // 100 positive rationals: (sqrt(r))^2 == r exactly.
    for _ in 0..100 {
        let num = rng.range_i64(0, 500);
        let den = rng.range_i64(1, 50);
        let r = ExactValue::from_ratio(num, den).unwrap();
        let root = r.checked_sqrt().unwrap();
        let sq = root.checked_mul(&root).unwrap();
        assert_eq!(sq, r, "(sqrt({r}))^2 != {r}");
    }

    // 3-term radical denominator fallback: 1 / (1 + √2 + √3) must match high-precision oracle.
    let v = eval_str(r"\frac{1}{1 + \sqrt{2} + \sqrt{3}}").unwrap();
    let expected = 1.0 / (1.0 + 2.0_f64.sqrt() + 3.0_f64.sqrt());
    assert!((v.to_f64() - expected).abs() < 1e-14);
}

#[test]
fn hardening_plotter_off_grid_tangent_and_step() {
    let env = BTreeMap::new();
    let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);

    // 1. Off-grid pole for 1/x using ODD initial_intervals = 127 (x=0 is never sampled directly).
    let odd_cfg = SamplingConfig {
        initial_intervals: 127,
        ..SamplingConfig::default()
    };
    let recip = parse_expr("1 / x").unwrap();
    let pts_odd = sample_curve_f64(&recip, "x", &env, &vp, &odd_cfg);
    assert!(pts_odd.iter().any(|v| v.is_nan()));
    for pair in pts_odd.chunks_exact(2).collect::<Vec<_>>().windows(2) {
        let (x0, y0) = (pair[0][0], pair[0][1]);
        let (x1, y1) = (pair[1][0], pair[1][1]);
        if x0.is_finite() && y0.is_finite() && x1.is_finite() && y1.is_finite() {
            assert!(
                !(x0 < 0.0 && x1 > 0.0),
                "off-grid 1/x crossed x=0: ({x0}, {y0}) -> ({x1}, {y1})"
            );
        }
    }

    // 2. Irrational pole 1 / (x - sqrt(2)): no segment crosses √2 and no false root.
    let pole = 2.0_f64.sqrt();
    let irr_pole = parse_expr("1 / (x - sqrt(2))").unwrap();
    assert!(find_roots(&irr_pole, "x", &env, -5.0, 5.0, 512).is_empty());
    let pts_irr = sample_curve_f64(&irr_pole, "x", &env, &vp, &SamplingConfig::default());
    for pair in pts_irr.chunks_exact(2).collect::<Vec<_>>().windows(2) {
        let (x0, y0) = (pair[0][0], pair[0][1]);
        let (x1, y1) = (pair[1][0], pair[1][1]);
        if x0.is_finite() && y0.is_finite() && x1.is_finite() && y1.is_finite() {
            assert!(
                !(x0 < pole && x1 > pole),
                "irrational pole crossed √2: ({x0}, {y0}) -> ({x1}, {y1})"
            );
        }
    }

    // 3. Even-multiplicity (tangent) roots without sign change.
    let tangent = parse_expr("(x - 1.37)^2").unwrap();
    let t_roots = find_roots(&tangent, "x", &env, -2.0, 4.0, 512);
    assert_eq!(t_roots.len(), 1, "expected 1 tangent root, got {t_roots:?}");
    assert!((t_roots[0] - 1.37).abs() < 1e-6, "got {}", t_roots[0]);

    let mixed = parse_expr("(x - 2)^2 * (x + 1)").unwrap();
    let m_roots = find_roots(&mixed, "x", &env, -3.0, 4.0, 512);
    assert_eq!(m_roots.len(), 2, "expected roots at -1 and 2, got {m_roots:?}");
    assert!((m_roots[0] + 1.0).abs() < 1e-6);
    assert!((m_roots[1] - 2.0).abs() < 1e-6);

    let trig_tangent = parse_expr("1 - cos(x)").unwrap();
    let c_roots = find_roots(&trig_tangent, "x", &env, -4.0, 4.0, 512);
    assert_eq!(c_roots.len(), 1, "expected root at 0, got {c_roots:?}");
    assert!(c_roots[0].abs() < 1e-6);

    // 4. Step discontinuity floor(x) inserts NaN breaks at integer jumps.
    let step_vp = Viewport::new(-2.5, 2.5, -3.5, 3.5, 800.0, 600.0);
    let floor_expr = parse_expr("floor(x)").unwrap();
    let floor_pts = sample_curve_f64(&floor_expr, "x", &env, &step_vp, &SamplingConfig::default());
    let floor_breaks = floor_pts
        .chunks_exact(2)
        .filter(|p| p[0].is_nan() && p[1].is_nan())
        .count();
    assert!(
        floor_breaks >= 5,
        "expected >= 5 step breaks for floor(x) on [-2.5, 2.5], got {floor_breaks}"
    );

    // 5. Pathological oscillation sin(1/x) respects max_points cap cleanly.
    let osc_vp = Viewport::new(-1.0, 1.0, -1.5, 1.5, 800.0, 600.0);
    let osc_cfg = SamplingConfig {
        max_points: 8_000,
        ..SamplingConfig::default()
    };
    let osc = parse_expr("sin(1 / x)").unwrap();
    let osc_pts = sample_curve_f64(&osc, "x", &env, &osc_vp, &osc_cfg);
    assert!(
        osc_pts.len() <= osc_cfg.max_points * 2 + 4,
        "oscillation exceeded point budget: {} floats",
        osc_pts.len()
    );
}

#[test]
fn property_porogapit_and_bersusun_invariants() {
    // Internal zeros in quotient and multi-digit divisors.
    let t1 = generate_porogapit(&IBig::from(1005), &IBig::from(5), 0).unwrap();
    assert_eq!(t1.integer_quotient, "201");
    assert_eq!(t1.remainder, "0");

    let t2 = generate_porogapit(&IBig::from(4024), &IBig::from(4), 0).unwrap();
    assert_eq!(t2.integer_quotient, "1006");
    assert_eq!(t2.remainder, "0");

    let t3 = generate_porogapit(&IBig::from(123_456), &IBig::from(123), 0).unwrap();
    assert_eq!(t3.integer_quotient, "1003");
    assert_eq!(t3.remainder, "87");

    // 50-digit arbitrary precision dividend (> u128::MAX).
    let huge_div = IBig::from_str("99999999999999999999999999999999999999999999999999").unwrap();
    let d97 = IBig::from(97);
    let t_huge = generate_porogapit(&huge_div, &d97, 0).unwrap();
    let q_huge = IBig::from_str(&t_huge.integer_quotient).unwrap();
    let r_huge = IBig::from_str(&t_huge.remainder).unwrap();
    assert_eq!(&q_huge * &d97 + &r_huge, huge_div);
    assert!(r_huge >= IBig::ZERO && r_huge < d97);

    // 100 randomized porogapit invariant checks.
    let mut rng = XorShift64::new(0xABCD_EF01_9876_5432);
    for _ in 0..100 {
        let a = rng.range_i64(-1_000_000, 1_000_000);
        let mut b = rng.range_i64(-500, 500);
        if b == 0 {
            b = 7;
        }
        let dividend = IBig::from(a);
        let divisor = IBig::from(b);
        let trace = generate_porogapit(&dividend, &divisor, 0).unwrap();

        let abs_a = IBig::from(a.unsigned_abs());
        let abs_b = IBig::from(b.unsigned_abs());
        let q = IBig::from_str(&trace.integer_quotient).unwrap();
        let r = IBig::from_str(&trace.remainder).unwrap();

        // Fundamental Euclidean division invariant.
        assert_eq!(&q * &abs_b + &r, abs_a);
        assert!(r >= IBig::ZERO && r < abs_b);

        // Step-level invariants: exact subtraction, valid quotient digit, strictly increasing columns.
        let mut prev_col: Option<usize> = None;
        for step in &trace.steps {
            assert!(step.quotient_digit <= 9);
            let w = IBig::from_str(&step.working_value).unwrap();
            let p = IBig::from_str(&step.product).unwrap();
            let rem = IBig::from_str(&step.remainder).unwrap();
            assert_eq!(p, &abs_b * IBig::from(step.quotient_digit));
            assert_eq!(&w - &p, rem);
            assert!(rem >= IBig::ZERO && rem < abs_b);
            if let Some(pc) = prev_col {
                assert!(step.digit_column > pc, "column must advance strictly");
            }
            prev_col = Some(step.digit_column);
        }
    }

    // Column multiplication internal zeros & zero operands.
    let m1 = generate_column_multiplication(&IBig::from(105), &IBig::from(203));
    assert_eq!(m1.final_product, "21315");
    assert_eq!(m1.partial_products.len(), 3);
    assert_eq!(m1.partial_products[1].value, "0");

    let m_zero_l = generate_column_multiplication(&IBig::ZERO, &IBig::from(456));
    assert_eq!(m_zero_l.final_product, "0");
    assert!(!m_zero_l.is_negative);

    let m_zero_r = generate_column_multiplication(&IBig::from(-456), &IBig::ZERO);
    assert_eq!(m_zero_r.final_product, "0");
    assert!(!m_zero_r.is_negative);

    // 50 randomized column multiplication partial-product reconstruction checks.
    for _ in 0..50 {
        let a = rng.range_i64(-50_000, 50_000);
        let b = rng.range_i64(-50_000, 50_000);
        let trace = generate_column_multiplication(&IBig::from(a), &IBig::from(b));
        assert_eq!(trace.final_product, (i128::from(a) * i128::from(b)).to_string());

        let mut sum = IBig::ZERO;
        for row in &trace.partial_products {
            sum += IBig::from_str(&row.value).unwrap() * IBig::from(10u8).pow(row.shift);
        }
        assert_eq!(sum, IBig::from(a.unsigned_abs()) * IBig::from(b.unsigned_abs()));
    }
}

#[test]
fn hardening_stats_edge_cases_and_quartiles() {
    // Empty and non-finite inputs fail cleanly.
    assert!(summarize(&[]).is_err());
    assert!(summarize(&[1.0, f64::NAN, 3.0]).is_err());
    assert!(summarize(&[1.0, f64::INFINITY]).is_err());

    // Single-element dataset.
    let s1 = summarize(&[42.0]).unwrap();
    assert_eq!(s1.count, 1);
    assert_eq!(s1.mean, 42.0);
    assert_eq!(s1.median, 42.0);
    assert_eq!(s1.q1, 42.0);
    assert_eq!(s1.q3, 42.0);
    assert_eq!(s1.iqr, 0.0);
    assert_eq!(s1.modes, vec![42.0]);
    assert_eq!(s1.sample_variance, None);
    assert!(s1.outliers.is_empty());

    // Multimodal and no-mode datasets.
    let multi = summarize(&[1.0, 1.0, 2.0, 2.0, 3.0]).unwrap();
    assert_eq!(multi.modes, vec![1.0, 2.0]);

    let no_mode = summarize(&[1.0, 2.0, 3.0, 4.0]).unwrap();
    assert!(no_mode.modes.is_empty());

    // Indonesian SMP-SMA textbook Tukey-exclusive quartiles.
    let odd_data = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0];
    let s_odd = summarize(&odd_data).unwrap();
    assert_eq!(s_odd.q1, 2.0);
    assert_eq!(s_odd.median, 4.0);
    assert_eq!(s_odd.q3, 6.0);
    assert_eq!(s_odd.iqr, 4.0);

    let even_data = [1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0];
    let s_even = summarize(&even_data).unwrap();
    assert_eq!(s_even.q1, 2.5);
    assert_eq!(s_even.median, 4.5);
    assert_eq!(s_even.q3, 6.5);
    assert_eq!(s_even.iqr, 4.0);

    // Continuous R-8 mode still available explicitly.
    let s_r8 = summarize_with_method(&odd_data, QuartileMethod::ContinuousR8).unwrap();
    assert!((s_r8.median - 4.0).abs() < 1e-12);
    assert!(s_r8.q1 < s_r8.q3);

    // Singular regression matrix (all x equal) and insufficient points return clean Err.
    assert!(linear_regression(&[(2.0, 1.0), (2.0, 5.0), (2.0, 9.0)]).is_err());
    assert!(polynomial_regression(&[(1.0, 2.0), (2.0, 3.0)], 2).is_err());

    // Degree-4 exact polynomial recovery.
    let deg4_pts: Vec<(f64, f64)> = (-4..=4)
        .map(|i| {
            let x = i as f64;
            (x, 1.0 - x + 2.0 * x.powi(2) - 0.5 * x.powi(3) + 0.1 * x.powi(4))
        })
        .collect();
    let fit4 = polynomial_regression(&deg4_pts, 4).unwrap();
    assert!((fit4.r_squared - 1.0).abs() < 1e-12);
    assert!(fit4.rmse < 1e-10);
}

#[test]
fn hardening_board_dag_isolation_and_history() {
    // 1. Self-cycle.
    let mut self_cycle = BoardState::new();
    self_cycle.upsert_block(MathBlock {
        id: "b1".into(),
        x: 0.0,
        y: 0.0,
        label: Some("a".into()),
        expression: "a + 1".into(),
        ..Default::default()
    });
    assert!(matches!(
        self_cycle.evaluate_all(),
        Err(MathError::CyclicDependency(_))
    ));

    // 2. 3-node cycle a -> b -> c -> a.
    let mut tri_cycle = BoardState::new();
    for (id, label, expr) in [("b1", "a", "c + 1"), ("b2", "b", "a + 1"), ("b3", "c", "b + 1")] {
        tri_cycle.upsert_block(MathBlock {
            id: id.into(),
            x: 0.0,
            y: 0.0,
            label: Some(label.into()),
            expression: expr.into(),
            ..Default::default()
        });
    }
    assert!(matches!(
        tri_cycle.evaluate_all(),
        Err(MathError::CyclicDependency(_))
    ));

    // 3. Duplicate variable label returns explicit error.
    let mut dup = BoardState::new();
    dup.upsert_block(MathBlock {
        id: "b1".into(),
        x: 0.0,
        y: 0.0,
        label: Some("x".into()),
        expression: "1".into(),
        ..Default::default()
    });
    dup.upsert_block(MathBlock {
        id: "b2".into(),
        x: 10.0,
        y: 0.0,
        label: Some("x".into()),
        expression: "2".into(),
        ..Default::default()
    });
    assert_eq!(
        dup.evaluate_all(),
        Err(MathError::DuplicateVariable("x".to_string()))
    );

    // 4. Partial failure isolation: broken block does not crash unrelated blocks.
    let mut isolated = BoardState::new();
    isolated.upsert_block(MathBlock {
        id: "bad".into(),
        x: 0.0,
        y: 0.0,
        label: Some("u".into()),
        expression: "1 / 0".into(),
        ..Default::default()
    });
    isolated.upsert_block(MathBlock {
        id: "dep".into(),
        x: 0.0,
        y: 40.0,
        label: Some("v".into()),
        expression: "u + 5".into(),
        ..Default::default()
    });
    isolated.upsert_block(MathBlock {
        id: "ok".into(),
        x: 100.0,
        y: 0.0,
        label: Some("w".into()),
        expression: "2 + 3".into(),
        ..Default::default()
    });
    let res = isolated.evaluate_all().unwrap();
    assert_eq!(res["bad"], Err(MathError::DivisionByZero));
    assert!(res["dep"].is_err());
    assert_eq!(res["ok"], Ok(ExactValue::from_int(5)));

    // 5. History eviction cap (200) and redo clearing on new branch.
    let mut history = BoardHistory::default();
    for i in 0..225 {
        history.commit(|b| {
            b.upsert_block(MathBlock {
                id: "counter".into(),
                x: 0.0,
                y: 0.0,
                label: Some("n".into()),
                expression: i.to_string(),
                ..Default::default()
            });
        });
    }
    let mut undo_count = 0;
    while history.undo() {
        undo_count += 1;
    }
    assert_eq!(undo_count, 200);
    assert!(history.can_redo());

    history.commit(|b| {
        b.upsert_block(MathBlock {
            id: "branch".into(),
            x: 0.0,
            y: 0.0,
            label: None,
            expression: "99".into(),
            ..Default::default()
        });
    });
    assert!(!history.can_redo());
}

#[test]
fn hardening_60fps_frame_budget() {
    let vp = Viewport::new(-10.0, 10.0, -10.0, 10.0, 1080.0, 1920.0);
    let env = BTreeMap::new();
    let cfg = SamplingConfig::default();

    let e1 = parse_expr("x^2 - 2").unwrap();
    let e2 = parse_expr("sin(x)").unwrap();
    let e3 = parse_expr("1 / x").unwrap();
    let e4 = parse_expr("tan(x)").unwrap();
    let e5 = parse_expr("sqrt(x + 3)").unwrap();
    let exprs = [&e1, &e2, &e3, &e4, &e5];

    let mut board = BoardState::new();
    for i in 0..50 {
        board.upsert_block(MathBlock {
            id: format!("b{i}"),
            x: (i as f64) * 10.0,
            y: 0.0,
            label: Some(format!("v{i}")),
            expression: if i == 0 {
                "1".to_string()
            } else {
                format!("v{} + 1/2", i - 1)
            },
            ..Default::default()
        });
    }

    // Warm-up run.
    let _ = sample_curves_batch_f32(&exprs, "x", &env, &vp, &cfg);
    let _ = board.evaluate_all().unwrap();

    let start = Instant::now();
    let batch = sample_curves_batch_f32(&exprs, "x", &env, &vp, &cfg);
    let _gx = compute_grid_ticks(vp.x_min, vp.x_max, 10);
    let _gy = compute_grid_ticks(vp.y_min, vp.y_max, 10);
    let dag_res = board.evaluate_all().unwrap();
    let elapsed = start.elapsed();

    assert_eq!(batch.curve_ranges.len(), 5);
    assert_eq!(
        dag_res["b49"].as_ref().unwrap(),
        &ExactValue::from_ratio(51, 2).unwrap()
    );

    #[cfg(not(debug_assertions))]
    assert!(
        elapsed.as_secs_f64() * 1000.0 < 4.0,
        "release frame exceeded 4 ms budget: {:.2} ms",
        elapsed.as_secs_f64() * 1000.0
    );

    #[cfg(debug_assertions)]
    assert!(
        elapsed.as_secs_f64() * 1000.0 < 150.0,
        "debug frame unexpectedly slow: {:.2} ms",
        elapsed.as_secs_f64() * 1000.0
    );
}
