//! Property-based testing suite with deterministic generation and minimal counterexample shrinking
//! covering Units & Dimensional Analysis, 2D Vectors & Coordinate Geometry, Exact Matrices,
//! Student-t Hypothesis Testing, and `.mathra` Board Serialization.

use std::collections::BTreeMap;

use mathra_core::{
    BoardHistory, ExactValue, LineEquation, MathBlock, Point2D, Vec2D, analyze_segment,
    one_sample_t_test, eval_unit_expr_str, eval_unit_expr_with_target, is_unit_expr_str,
    merge_expr_strs, BinaryOp,
};

/// Fast deterministic PRNG (xorshift64*) so every PBT failure is 100% reproducible.
struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed | 1)
    }
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn range_i64(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next_u64() % span) as i64
    }
    fn pick<'a, T>(&mut self, slice: &'a [T]) -> &'a T {
        let idx = (self.next_u64() as usize) % slice.len();
        &slice[idx]
    }
}

/// Shrinks an `(i64, i64)` counterexample toward `(0, 0)` while predicate keeps failing.
fn shrink_pair<F: Fn(i64, i64) -> bool>(mut a: i64, mut b: i64, fails: F) -> (i64, i64) {
    for _ in 0..32 {
        let mut shrunk = false;
        for (na, nb) in [(a / 2, b), (a, b / 2), (a - a.signum(), b), (a, b - b.signum())] {
            if (na != a || nb != b) && fails(na, nb) {
                a = na;
                b = nb;
                shrunk = true;
                break;
            }
        }
        if !shrunk {
            break;
        }
    }
    (a, b)
}

#[test]
fn pbt_1_unit_conversion_roundtrip_and_commutativity_500_cases() {
    let empty = BTreeMap::new();
    let families: &[&[&str]] = &[
        &["km", "hm", "dam", "m", "dm", "cm", "mm"],
        &["km2", "ha", "are", "m2", "dm2", "cm2", "mm2"],
        &["m3", "L", "dL", "cL", "mL", "mm3"],
        &["ton", "kw", "kg", "hg", "dag", "g", "dg", "cg", "mg"],
    ];
    let mut rng = Rng::new(0xA11CE_0001);

    for _ in 0..500 {
        let fam = rng.pick(families);
        let u1 = *rng.pick(fam);
        let u2 = *rng.pick(fam);
        let a = rng.range_i64(1, 2500);
        let b = rng.range_i64(1, 2500);

        // 1. Exact roundtrip: `a u1 -> u2 -> u1 == a u1`
        let expr1 = format!("{a}\\text{{{u1}}}");
        let in_u2 = eval_unit_expr_with_target(&expr1, &empty, Some(u2))
            .unwrap_or_else(|e| panic!("roundtrip forward failed for {expr1} -> {u2}: {e}"));
        let back = eval_unit_expr_with_target(&in_u2.latex, &empty, Some(u1))
            .unwrap_or_else(|e| panic!("roundtrip back failed for {} -> {u1}: {e}", in_u2.latex));
        assert!(
            (back.approx_f64 - a as f64).abs() <= 1e-9 * (a as f64).max(1.0),
            "Roundtrip drift: {a} {u1} -> {} -> {}",
            in_u2.display,
            back.display
        );

        // 2. Commutativity: `a u1 + b u2 == b u2 + a u1` in target `u1`
        let ab = eval_unit_expr_with_target(
            &format!("{a}\\text{{{u1}}} + {b}\\text{{{u2}}}"),
            &empty,
            Some(u1),
        )
        .expect("a u1 + b u2");
        let ba = eval_unit_expr_with_target(
            &format!("{b}\\text{{{u2}}} + {a}\\text{{{u1}}}"),
            &empty,
            Some(u1),
        )
        .expect("b u2 + a u1");
        assert_eq!(
            ab.display, ba.display,
            "Addition not commutative for {a}{u1} + {b}{u2}"
        );
    }
}

#[test]
fn pbt_2_unit_distributive_scaling_and_inverse_division_400_cases() {
    let empty = BTreeMap::new();
    let families: &[&[&str]] = &[
        &["km", "m", "cm", "mm"],
        &["ha", "are", "m2", "cm2"],
        &["m3", "L", "mL"],
        &["ton", "kw", "kg", "hg", "g", "mg"],
    ];
    let mut rng = Rng::new(0xBEEF_0002);

    for _ in 0..400 {
        let fam = rng.pick(families);
        let u1 = *rng.pick(fam);
        let u2 = *rng.pick(fam);
        let a = rng.range_i64(1, 200);
        let b = rng.range_i64(1, 200);
        let k = rng.range_i64(2, 19);

        // Distributive scaling: (a u1 + b u2) * k == (a*k) u1 + (b*k) u2
        let lhs = eval_unit_expr_with_target(
            &format!("({a}\\text{{{u1}}} + {b}\\text{{{u2}}}) * {k}"),
            &empty,
            Some(u1),
        )
        .expect("lhs distributive");
        let rhs = eval_unit_expr_with_target(
            &format!("{}\\text{{{u1}}} + {}\\text{{{u2}}}", a * k, b * k),
            &empty,
            Some(u1),
        )
        .expect("rhs distributive");
        assert_eq!(lhs.display, rhs.display, "Distributive mismatch for {u1}, {u2}");

        // Same-dimension ratio is ALWAYS dimensionless scalar: (a u1) / (b u1) == a / b
        let ratio = eval_unit_expr_str(&format!("{a}\\text{{{u1}}} / {b}\\text{{{u1}}}"), &empty)
            .expect("ratio");
        assert_eq!(ratio.dim_kind, "scalar");
        assert!(ratio.output_unit_symbol.is_empty());
        assert!(
            (ratio.approx_f64 - (a as f64) / (b as f64)).abs() < 1e-9,
            "Ratio mismatch: {a}/{b} vs {}",
            ratio.approx_f64
        );
    }
}

#[test]
fn pbt_3_cross_dimension_rejection_and_compound_si_inverse_400_cases() {
    let empty = BTreeMap::new();
    let dims: &[(&str, &[&str])] = &[
        ("length", &["km", "m", "dm", "cm", "mm"]),
        ("area", &["km2", "ha", "are", "m2", "cm2"]),
        ("volume", &["m3", "L", "mL"]),
        ("mass", &["ton", "kw", "kg", "hg", "dag", "g", "dg", "cg", "mg"]),
    ];
    let mut rng = Rng::new(0xCAFE_0003);

    for _ in 0..400 {
        let i1 = (rng.next_u64() as usize) % dims.len();
        let i2 = (i1 + 1 + ((rng.next_u64() as usize) % (dims.len() - 1))) % dims.len();
        let u1 = *rng.pick(dims[i1].1);
        let u2 = *rng.pick(dims[i2].1);
        let a = rng.range_i64(1, 90);
        let b = rng.range_i64(1, 90);

        // Cross-dimension addition & subtraction MUST ALWAYS error!
        assert!(
            eval_unit_expr_str(&format!("{a}\\text{{{u1}}} + {b}\\text{{{u2}}}"), &empty).is_err(),
            "Cross-dimension add must fail: {a}{u1} + {b}{u2}"
        );
        assert!(
            eval_unit_expr_str(&format!("{a}\\text{{{u1}}} - {b}\\text{{{u2}}}"), &empty).is_err(),
            "Cross-dimension sub must fail: {a}{u1} - {b}{u2}"
        );

        // Cross-dimension multiplication MUST succeed with finite value & non-empty term_factors!
        let prod = eval_unit_expr_str(&format!("{a}\\text{{{u1}}} * {b}\\text{{{u2}}}"), &empty)
            .unwrap_or_else(|e| panic!("Compound product failed for {a}{u1} * {b}{u2}: {e}"));
        assert!(prod.approx_f64.is_finite() && prod.approx_f64 > 0.0);
        assert_eq!(prod.term_factors.len(), 2);

        // Inverse property: `(a u1 * b u2) / (b u2)` returns back to exact `a u1`!
        let inv = eval_unit_expr_with_target(
            &format!("({a}\\text{{{u1}}} * {b}\\text{{{u2}}}) / ({b}\\text{{{u2}}})"),
            &empty,
            Some(u1),
        )
        .unwrap_or_else(|e| panic!("Inverse failed for {a}{u1}, {b}{u2}: {e}"));
        assert!(
            (inv.approx_f64 - a as f64).abs() <= 1e-9 * (a as f64).max(1.0),
            "Inverse drift: expected {a} {u1}, got {}",
            inv.display
        );
    }
}

#[test]
fn pbt_4_unit_anti_collision_and_card_merge_300_cases() {
    let mut env_m = BTreeMap::new();
    env_m.insert("m".to_string(), ExactValue::from_int(7));
    let empty = BTreeMap::new();

    let units = ["km", "m", "dm", "cm", "mm"];
    let mut rng = Rng::new(0xD00D_0004);

    for _ in 0..300 {
        let a = rng.range_i64(1, 500);
        let b = rng.range_i64(1, 500);
        let u1 = *rng.pick(&units);
        let u2 = *rng.pick(&units);

        // Explicit `\text{mm}` NEVER yields to variable `m`; plain `a mm` DOES yield when `m` is defined.
        assert!(is_unit_expr_str(&format!("{a}\\text{{mm}}"), &env_m));
        assert!(!is_unit_expr_str(&format!("{a} mm"), &env_m));
        assert!(!is_unit_expr_str(&format!("{a}mm"), &empty));

        // Card drag-and-drop merge across all 4 binary ops
        let left = format!("{a}\\text{{{u1}}}");
        let right = format!("{b}\\text{{{u2}}}");
        for op in [BinaryOp::Add, BinaryOp::Sub, BinaryOp::Mul, BinaryOp::Div] {
            let merged = merge_expr_strs(&left, op, &right)
                .unwrap_or_else(|e| panic!("merge failed for {left} {op:?} {right}: {e}"));
            let out = eval_unit_expr_str(&merged, &empty)
                .unwrap_or_else(|e| panic!("merged eval failed for {merged}: {e}"));
            assert!(out.approx_f64.is_finite());
        }
    }
}

#[test]
fn pbt_5_vector_2d_exact_algebraic_axioms_and_projection_orthogonality_500_cases() {
    let mut rng = Rng::new(0xE11E_0005);

    for _ in 0..500 {
        let ux = rng.range_i64(-25, 25);
        let uy = rng.range_i64(-25, 25);
        let vx = rng.range_i64(-25, 25);
        let vy = rng.range_i64(-25, 25);
        if vx == 0 && vy == 0 {
            continue;
        }

        let u = Vec2D::from_ints(ux, uy);
        let v = Vec2D::from_ints(vx, vy);

        // 1. Exact commutativity & additive inverse
        let uv = u.add(&v).unwrap();
        let vu = v.add(&u).unwrap();
        assert_eq!(uv, vu);
        assert_eq!(uv.sub(&v).unwrap(), u);

        // 2. Exact Lagrange Identity: (u·v)^2 + (u×v)^2 == ||u||^2 * ||v||^2
        let dot = u.dot(&v).unwrap();
        let cross = u.cross_z(&v).unwrap();
        let lhs = dot
            .checked_mul(&dot)
            .unwrap()
            .checked_add(&cross.checked_mul(&cross).unwrap())
            .unwrap();
        let norm_u_sq = u.dot(&u).unwrap();
        let norm_v_sq = v.dot(&v).unwrap();
        let rhs = norm_u_sq.checked_mul(&norm_v_sq).unwrap();
        if lhs != rhs {
            let (sx, sy) = shrink_pair(ux, uy, |x, y| {
                let tu = Vec2D::from_ints(x, y);
                let d = tu.dot(&v).unwrap();
                let c = tu.cross_z(&v).unwrap();
                let l = d.checked_mul(&d).unwrap().checked_add(&c.checked_mul(&c).unwrap()).unwrap();
                let r = tu.dot(&tu).unwrap().checked_mul(&norm_v_sq).unwrap();
                l != r
            });
            panic!("Lagrange identity failed (shrunk u=({sx},{sy}), v=({vx},{vy}))");
        }

        // 3. Exact orthogonal projection: (u - proj_v(u)) · v == 0 (EXACT zero!)
        let proj = u.project_onto(&v).unwrap();
        let residual = u.sub(&proj).unwrap();
        let ortho_dot = residual.dot(&v).unwrap();
        assert!(
            ortho_dot.is_zero(),
            "Projection not orthogonal for u=({ux},{uy}), v=({vx},{vy}): dot = {ortho_dot}"
        );

        // 4. Projection idempotence: proj_v(proj_v(u)) == proj_v(u)
        let proj2 = proj.project_onto(&v).unwrap();
        assert_eq!(proj, proj2, "Projection not idempotent");

        // 5. Cauchy-Schwarz inequality & angle bounds [0, 180]
        if ux != 0 || uy != 0 {
            let cs_lhs = dot.to_f64().abs();
            let cs_rhs = u.magnitude_f64() * v.magnitude_f64() + 1e-10;
            assert!(cs_lhs <= cs_rhs, "Cauchy-Schwarz violated");
            let ang = u.angle_between_deg(&v).unwrap();
            assert!((0.0..=180.0001).contains(&ang), "Angle out of bounds: {ang}");
        }
    }
}

#[test]
fn pbt_6_segment_geometry_symmetry_and_zero_line_residual_400_cases() {
    let mut rng = Rng::new(0xF00D_0006);

    for _ in 0..400 {
        let ax = rng.range_i64(-30, 30);
        let ay = rng.range_i64(-30, 30);
        let bx = rng.range_i64(-30, 30);
        let by = rng.range_i64(-30, 30);

        let a = Point2D::from_ints(ax, ay);
        let b = Point2D::from_ints(bx, by);
        let ab = analyze_segment(&a, &b).unwrap();
        let ba = analyze_segment(&b, &a).unwrap();

        // Distance & midpoint symmetry
        assert_eq!(ab.distance_exact, ba.distance_exact);
        assert_eq!(ab.midpoint, ba.midpoint);

        // Midpoint bisection invariant: d(A, M) + d(M, B) == d(A, B)
        let am = analyze_segment(&a, &ab.midpoint).unwrap();
        let mb = analyze_segment(&ab.midpoint, &b).unwrap();
        assert!(
            ((am.distance_f64 + mb.distance_f64) - ab.distance_f64).abs() < 1e-11,
            "Midpoint triangle error"
        );

        // Exact line equation containment: BOTH A and B satisfy the line equation with ZERO residual!
        if let Some(eq) = &ab.line_equation {
            match eq {
                LineEquation::SlopeIntercept { slope, intercept } => {
                    let ya = slope.checked_mul(&a.x).unwrap().checked_add(intercept).unwrap();
                    let yb = slope.checked_mul(&b.x).unwrap().checked_add(intercept).unwrap();
                    assert_eq!(ya, a.y, "Point A not on its own line");
                    assert_eq!(yb, b.y, "Point B not on its own line");
                }
                LineEquation::Vertical { x } => {
                    assert_eq!(*x, a.x);
                    assert_eq!(*x, b.x);
                }
            }
        }
    }
}

#[test]
fn pbt_7_student_t_shift_invariance_and_ci95_duality_250_cases() {
    let mut rng = Rng::new(0x7777_0007);

    for _ in 0..250 {
        let n = rng.range_i64(4, 24) as usize;
        let base = rng.range_i64(-50, 50) as f64;
        let mut xs: Vec<f64> = (0..n)
            .map(|_| base + (rng.range_i64(-40, 40) as f64) * 0.25)
            .collect();
        // Guarantee non-zero variance
        xs[0] += 1.5;
        xs[1] -= 1.5;

        let mean = xs.iter().sum::<f64>() / (n as f64);

        // 1. Testing at sample mean MUST give t = 0 and p = 1.0
        let at_mean = one_sample_t_test(&xs, mean).expect("t-test at mean");
        assert!(at_mean.t_stat.abs() < 1e-10, "t at mean = {}", at_mean.t_stat);
        assert!((at_mean.p_value_two_tailed - 1.0).abs() < 1e-9);

        // 2. Shift invariance: shifting both data and mu0 by +shift leaves t & p unchanged!
        let mu0 = mean + (rng.range_i64(-30, 30) as f64) * 0.2;
        let shift = rng.range_i64(-200, 200) as f64;
        let xs_shifted: Vec<f64> = xs.iter().map(|v| v + shift).collect();

        let r1 = one_sample_t_test(&xs, mu0).expect("r1");
        let r2 = one_sample_t_test(&xs_shifted, mu0 + shift).expect("r2");
        assert!((r1.t_stat - r2.t_stat).abs() < 1e-9, "t_stat not shift-invariant");
        assert!(
            (r1.p_value_two_tailed - r2.p_value_two_tailed).abs() < 1e-9,
            "p_value not shift-invariant"
        );

        // 3. Fundamental CI95 <-> two-tailed alpha=0.05 duality!
        //    (Skip tiny boundary epsilon around 0.05 to avoid float ties.)
        if (r1.p_value_two_tailed - 0.05).abs() > 1e-3 {
            let outside_ci = mu0 < r1.ci95_low || mu0 > r1.ci95_high;
            assert_eq!(
                r1.significant_005, outside_ci,
                "CI95 duality mismatch: mu0={mu0}, CI=[{}, {}], p={}",
                r1.ci95_low, r1.ci95_high, r1.p_value_two_tailed
            );
        }
    }
}

#[test]
fn pbt_8_board_roundtrip_and_undo_redo_with_unit_cards_100_cases() {
    let mut rng = Rng::new(0xB0AD_0008);
    let units = ["km", "m", "cm", "kg", "g", "L", "mL"];

    for case_idx in 0..100 {
        let mut hist = BoardHistory::new(Default::default());
        let a = rng.range_i64(1, 50);
        let b = rng.range_i64(1, 50);
        let u = *rng.pick(&units);

        hist.commit(|board| {
            board.upsert_block(MathBlock {
                id: format!("v_{case_idx}"),
                x: 0.0,
                y: 0.0,
                label: Some("x".into()),
                expression: format!("{a}"),
                history_trail: vec![],
                on_board: true,
                is_answer: false,
                ..Default::default()
            });
            board.upsert_block(MathBlock {
                id: format!("u_{case_idx}"),
                x: 2.0,
                y: 0.0,
                label: None,
                expression: format!("{a}\\text{{{u}}} + {b}\\text{{{u}}}"),
                history_trail: vec![],
                on_board: true,
                is_answer: false,
                ..Default::default()
            });
        });

        let eval_before = hist.current().evaluate_all().expect("eval before");
        let json = hist.current().to_mathra_json().expect("export .mathra");
        let restored = mathra_core::BoardState::from_mathra_json(&json).expect("import .mathra");
        let eval_after = restored.evaluate_all().expect("eval after");

        assert_eq!(eval_before.len(), eval_after.len());
        for (id, ev) in &eval_before {
            assert_eq!(format!("{ev:?}"), format!("{:?}", eval_after[id]));
        }

        // Undo then redo restores exact block count & evaluations
        assert!(hist.undo());
        assert_eq!(hist.current().blocks.len(), 0);
        assert!(hist.redo());
        assert_eq!(hist.current().blocks.len(), 2);
    }
}
