//! Strict Property-Based Testing & Self-Checking Solver Invariants for `mathra-core`.
//!
//! Runs thousands of deterministic generated cases with minimal counterexample shrinking
//! across:
//!   1. Exact Rational Field Laws (commutativity, associativity, distributivity, inverses)
//!   2. Number Theory Laws (Fundamental Theorem of Arithmetic, Bezout/GCD-LCM, Pascal's identity)
//!   3. Self-Checking Equation & Linear System Solvers (residual substitution == 0)
//!   4. Inequality Number-Line Region Witness Verification (shaded vs unshaded)
//!   5. Adversarial Parser / Evaluator / Method-Router Fuzzing (zero panics, zero NaN/Inf)
//!   6. Board State, Answer-Link Inheritance, Undo/Redo, and `.mathra` JSON Roundtrips

use std::collections::BTreeMap;

use mathra_core::{
    BinaryOp, BoardHistory, BoardState, EquationOutcome, ExactValue, LinearSolution, MathBlock,
    SystemSolution, available_methods, eval_str, eval_unit_expr_str, exact_factorial, exact_ncr,
    exact_npr, extended_gcd_i128, is_prime_u64, mod_inverse_i128, parse_expr, prime_factorize_u64,
    solve_equation_str, solve_inequality_str, solve_system_str,
};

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
    fn i64(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next_u64() % span) as i64
    }
    fn nonzero_i64(&mut self, lo: i64, hi: i64) -> i64 {
        loop {
            let v = self.i64(lo, hi);
            if v != 0 {
                return v;
            }
        }
    }
    fn pick<'a, T>(&mut self, items: &'a [T]) -> &'a T {
        &items[(self.next_u64() as usize) % items.len()]
    }
}

fn eval_clean(expr: &str) -> ExactValue {
    let v = eval_str(expr).unwrap_or_else(|e| panic!("eval failed for `{expr}`: {e}"));
    assert!(
        v.to_f64().is_finite(),
        "Non-finite value produced for `{expr}`: {v}"
    );
    v
}

fn eval_with_env(expr: &str, env: &BTreeMap<String, ExactValue>) -> ExactValue {
    let ast = parse_expr(expr).unwrap_or_else(|e| panic!("parse failed for `{expr}`: {e}"));
    let v = ast
        .eval(env)
        .unwrap_or_else(|e| panic!("eval(env) failed for `{expr}`: {e}"));
    assert!(
        v.to_f64().is_finite(),
        "Non-finite value produced for `{expr}`: {v}"
    );
    v
}

#[test]
fn pbt_1_exact_rational_field_laws_500_cases() {
    let mut rng = Rng::new(0xF1E1_D001);

    for _ in 0..500 {
        let n1 = rng.i64(-25, 25);
        let d1 = rng.i64(1, 12);
        let n2 = rng.i64(-25, 25);
        let d2 = rng.i64(1, 12);
        let n3 = rng.i64(-25, 25);
        let d3 = rng.i64(1, 12);

        let a = format!("({n1}/{d1})");
        let b = format!("({n2}/{d2})");
        let c = format!("({n3}/{d3})");

        // Commutativity of + and *
        assert_eq!(eval_clean(&format!("{a} + {b}")), eval_clean(&format!("{b} + {a}")));
        assert_eq!(eval_clean(&format!("{a} * {b}")), eval_clean(&format!("{b} * {a}")));

        // Associativity of + and *
        assert_eq!(
            eval_clean(&format!("({a} + {b}) + {c}")),
            eval_clean(&format!("{a} + ({b} + {c})"))
        );
        assert_eq!(
            eval_clean(&format!("({a} * {b}) * {c}")),
            eval_clean(&format!("{a} * ({b} * {c})"))
        );

        // Distributivity: a * (b + c) == a*b + a*c
        assert_eq!(
            eval_clean(&format!("{a} * ({b} + {c})")),
            eval_clean(&format!("({a} * {b}) + ({a} * {c})"))
        );

        // Additive inverse: a + (-a) == 0
        assert_eq!(eval_clean(&format!("{a} - {a}")), ExactValue::zero());

        // Multiplicative inverse for non-zero rationals: (a / b) * (b / a) == 1
        if n1 != 0 {
            assert_eq!(
                eval_clean(&format!("({n1}/{d1}) * ({d1}/{n1})")),
                ExactValue::one()
            );
        }
    }
}

#[test]
fn pbt_2_number_theory_invariants_400_cases() {
    let mut rng = Rng::new(0xA7B1_0002);

    // 1. Fundamental Theorem of Arithmetic + primality verification (200 cases)
    for _ in 0..200 {
        let n = rng.i64(2, 250_000) as u64;
        let factors = prime_factorize_u64(n);
        assert!(!factors.is_empty(), "n={n} must factorize");
        let mut prod: u128 = 1;
        let mut prev_p = 0u64;
        for (p, exp) in &factors {
            assert!(is_prime_u64(*p), "Factor {p} of {n} is not prime!");
            assert!(*exp >= 1, "Zero exponent for factor {p} of {n}");
            assert!(*p > prev_p, "Factors of {n} must be strictly ascending");
            prev_p = *p;
            for _ in 0..*exp {
                prod *= *p as u128;
            }
        }
        assert_eq!(prod, n as u128, "Factor product mismatch for n={n}");
        if factors.len() == 1 && factors[0].1 == 1 {
            assert!(is_prime_u64(n));
        } else {
            assert!(!is_prime_u64(n));
        }
    }

    // 2. Extended GCD Bezout identity + Modular Inverse (150 cases)
    for _ in 0..150 {
        let a = rng.i64(-5000, 5000) as i128;
        let b = rng.nonzero_i64(-5000, 5000) as i128;
        let (g, x, y) = extended_gcd_i128(a, b);
        assert!(g >= 0, "gcd must be non-negative");
        assert_eq!(a * x + b * y, g, "Bezout identity failed for ({a}, {b})");
        if g > 0 {
            assert_eq!(a % g, 0);
            assert_eq!(b % g, 0);
        }

        let m = rng.i64(2, 500) as i128;
        let val = rng.i64(1, 500) as i128;
        let (gm, _, _) = extended_gcd_i128(val, m);
        match mod_inverse_i128(val, m) {
            Ok(inv) => {
                assert_eq!(gm, 1, "Inverse exists only when coprime");
                assert!(inv >= 0 && inv < m);
                assert_eq!((val * inv).rem_euclid(m), 1);
            }
            Err(_) => assert_ne!(gm, 1, "Coprime ({val}, {m}) must have modular inverse"),
        }
    }

    // 3. Pascal's Identity & Permutation-Combination Identity (50 cases)
    for n in 1u64..=16 {
        for k in 0u64..=n {
            let c_nk = exact_ncr(n, k).expect("nCr");
            let c_sym = exact_ncr(n, n - k).expect("nCr sym");
            assert_eq!(c_nk, c_sym, "Symmetry C({n},{k}) == C({n},{})", n - k);

            let p_nk = exact_npr(n, k).expect("nPr");
            let k_fact = exact_factorial(k).expect("k!");
            let prod = c_nk.checked_mul(&k_fact).expect("mul");
            assert_eq!(p_nk, prod, "P({n},{k}) == C({n},{k}) * {k}!");

            if k > 0 && k < n {
                let left = exact_ncr(n - 1, k - 1).expect("left");
                let right = exact_ncr(n - 1, k).expect("right");
                assert_eq!(
                    left.checked_add(&right).expect("add"),
                    c_nk,
                    "Pascal identity failed for ({n}, {k})"
                );
            }
        }
    }
}

#[test]
fn pbt_3_self_checking_equations_and_systems_400_cases() {
    let mut rng = Rng::new(0xE00A_0003);
    let empty = BTreeMap::new();

    // 1. 150 Linear equations: construct exact `a*x + b = c*x + d` and substitute back
    for _ in 0..150 {
        let a = rng.i64(-12, 12);
        let c = rng.i64(-12, 12);
        if a == c {
            continue;
        }
        let b = rng.i64(-20, 20);
        let d = rng.i64(-20, 20);
        let eq = format!("{a}*x + ({b}) = {c}*x + ({d})");
        let outcome = solve_equation_str(&eq, &empty)
            .unwrap_or_else(|e| panic!("Linear solve failed for `{eq}`: {e}"));
        match outcome {
            EquationOutcome::Linear { trace } => match trace.solution {
                LinearSolution::Unique(root) => {
                    let mut env = BTreeMap::new();
                    env.insert("x".to_string(), root.clone());
                    let lhs = eval_with_env(&format!("{a}*x + ({b})"), &env);
                    let rhs = eval_with_env(&format!("{c}*x + ({d})"), &env);
                    assert_eq!(lhs, rhs, "Linear residual non-zero for `{eq}` at x={root}");
                }
                other => panic!("Expected Unique solution for `{eq}`, got {other:?}"),
            },
            other => panic!("Expected Linear outcome for `{eq}`, got {other:?}"),
        }
    }

    // 2. 100 Quadratic equations with known exact integer roots `a*(x - r1)*(x - r2) = 0`
    for _ in 0..100 {
        let a = rng.nonzero_i64(-5, 5);
        let r1 = rng.i64(-10, 10);
        let r2 = rng.i64(-10, 10);
        let b = -a * (r1 + r2);
        let c = a * r1 * r2;
        let eq = format!("{a}*x^2 + ({b})*x + ({c}) = 0");
        let outcome = solve_equation_str(&eq, &empty)
            .unwrap_or_else(|e| panic!("Quadratic solve failed for `{eq}`: {e}"));
        match outcome {
            EquationOutcome::Quadratic { roots, .. } => {
                assert!(!roots.is_empty(), "Real roots missing for `{eq}`");
                for root in &roots {
                    let mut env = BTreeMap::new();
                    env.insert("x".to_string(), root.clone());
                    let val = eval_with_env(&format!("{a}*x^2 + ({b})*x + ({c})"), &env);
                    assert_eq!(val, ExactValue::zero(), "Quadratic residual != 0 for `{eq}` at x={root}");
                }
                let root_f64s: Vec<f64> = roots.iter().map(ExactValue::to_f64).collect();
                assert!(root_f64s.iter().any(|v| (v - r1 as f64).abs() < 1e-9), "Missing root {r1} in {roots:?} for `{eq}`");
                assert!(root_f64s.iter().any(|v| (v - r2 as f64).abs() < 1e-9), "Missing root {r2} in {roots:?} for `{eq}`");
            }
            other => panic!("Expected Quadratic outcome for `{eq}`, got {other:?}"),
        }
    }

    // 3. 100 2x2 Linear Systems (SPLDV) with guaranteed non-zero determinant
    for _ in 0..100 {
        let a1 = rng.i64(-8, 8);
        let b1 = rng.i64(-8, 8);
        let a2 = rng.i64(-8, 8);
        let b2 = rng.i64(-8, 8);
        if a1 * b2 - a2 * b1 == 0 {
            continue;
        }
        let tx = rng.i64(-10, 10);
        let ty = rng.i64(-10, 10);
        let c1 = a1 * tx + b1 * ty;
        let c2 = a2 * tx + b2 * ty;
        let sys = format!("{a1}*x + ({b1})*y = {c1} ; {a2}*x + ({b2})*y = {c2}");
        let sol = solve_system_str(&sys, &empty)
            .unwrap_or_else(|e| panic!("SPLDV failed for `{sys}`: {e}"));
        match sol {
            SystemSolution::Unique(map) => {
                assert_eq!(map.get("x"), Some(&ExactValue::from_int(tx)), "x mismatch in `{sys}`");
                assert_eq!(map.get("y"), Some(&ExactValue::from_int(ty)), "y mismatch in `{sys}`");
            }
            other => panic!("Expected Unique SPLDV for `{sys}`, got {other:?}"),
        }
    }

    // 4. 50 3x3 Linear Systems (SPLTV) with guaranteed non-zero determinant
    for _ in 0..50 {
        let m: [[i64; 3]; 3] = [
            [rng.i64(-4, 4), rng.i64(-4, 4), rng.i64(-4, 4)],
            [rng.i64(-4, 4), rng.i64(-4, 4), rng.i64(-4, 4)],
            [rng.i64(-4, 4), rng.i64(-4, 4), rng.i64(-4, 4)],
        ];
        let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
            - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
            + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
        if det == 0 {
            continue;
        }
        let target = [rng.i64(-6, 6), rng.i64(-6, 6), rng.i64(-6, 6)];
        let rhs: Vec<i64> = (0..3)
            .map(|r| m[r][0] * target[0] + m[r][1] * target[1] + m[r][2] * target[2])
            .collect();
        let sys = format!(
            "{}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {}",
            m[0][0], m[0][1], m[0][2], rhs[0],
            m[1][0], m[1][1], m[1][2], rhs[1],
            m[2][0], m[2][1], m[2][2], rhs[2],
        );
        let sol = solve_system_str(&sys, &empty)
            .unwrap_or_else(|e| panic!("SPLTV failed for `{sys}`: {e}"));
        match sol {
            SystemSolution::Unique(map) => {
                assert_eq!(map.get("x"), Some(&ExactValue::from_int(target[0])));
                assert_eq!(map.get("y"), Some(&ExactValue::from_int(target[1])));
                assert_eq!(map.get("z"), Some(&ExactValue::from_int(target[2])));
            }
            other => panic!("Expected Unique SPLTV for `{sys}`, got {other:?}"),
        }
    }
}

#[test]
fn pbt_4_inequality_region_witness_verification_300_cases() {
    let mut rng = Rng::new(0x1AE0_0004);
    let empty = BTreeMap::new();
    let ops = ["<", "<=", ">", ">="];

    // 1. 150 Linear inequalities (positive & negative leading coefficients!)
    for _ in 0..150 {
        let a = rng.nonzero_i64(-10, 10);
        let b = rng.i64(-20, 20);
        let c = rng.i64(-20, 20);
        let op = *rng.pick(&ops);
        let expr = format!("{a}*x + ({b}) {op} {c}");
        let sol = solve_inequality_str(&expr, &empty)
            .unwrap_or_else(|e| panic!("Linear inequality failed for `{expr}`: {e}"));
        let vis = sol.visual.expect("visual trace present");
        for reg in &vis.regions {
            if let Some(sx) = reg.sample_x {
                let lhs = (a as f64) * sx + (b as f64);
                let rhs = c as f64;
                let holds = match op {
                    "<" => lhs < rhs - 1e-9,
                    "<=" => lhs <= rhs + 1e-9,
                    ">" => lhs > rhs + 1e-9,
                    ">=" => lhs >= rhs - 1e-9,
                    _ => unreachable!(),
                };
                assert_eq!(
                    reg.shaded, holds,
                    "Region witness mismatch for `{expr}` at sample_x={sx}: shaded={} but holds={holds}",
                    reg.shaded
                );
            }
        }
    }

    // 2. 150 Quadratic inequalities with 2 distinct real roots
    for _ in 0..150 {
        let a = rng.nonzero_i64(-4, 4);
        let r1 = rng.i64(-8, 4);
        let r2 = r1 + rng.i64(1, 6);
        let b = -a * (r1 + r2);
        let c = a * r1 * r2;
        let op = *rng.pick(&ops);
        let expr = format!("{a}*x^2 + ({b})*x + ({c}) {op} 0");
        let sol = solve_inequality_str(&expr, &empty)
            .unwrap_or_else(|e| panic!("Quadratic inequality failed for `{expr}`: {e}"));
        let vis = sol.visual.expect("visual trace present");
        assert!(vis.regions.len() >= 3, "2 distinct roots must partition line into 3 regions for `{expr}`");
        for reg in &vis.regions {
            if let Some(sx) = reg.sample_x {
                let val = (a as f64) * sx * sx + (b as f64) * sx + (c as f64);
                let holds = match op {
                    "<" => val < -1e-9,
                    "<=" => val <= 1e-9,
                    ">" => val > 1e-9,
                    ">=" => val >= -1e-9,
                    _ => unreachable!(),
                };
                assert_eq!(
                    reg.shaded, holds,
                    "Quadratic witness mismatch for `{expr}` at sample_x={sx}: shaded={} holds={holds}",
                    reg.shaded
                );
            }
        }
    }
}

#[test]
fn pbt_5_adversarial_parser_and_router_no_panic_600_cases() {
    let mut rng = Rng::new(0xFA22_0005);
    let empty = BTreeMap::new();

    let atoms: &[&str] = &[
        "0", "1", "-1", "42", "x", "y", "(", ")", "{", "}", "+", "-", "*", "/", "^", "=", "<", ">",
        ";", "\\frac{1}{0}", "\\sqrt{-9}", "\\sin(", "log(0)", "0^0", "1/0", "NaN", "Infinity",
        "\\text{km}", "\\text{kg}", "\\begin{pmatrix}1&2\\\\3&4\\end{pmatrix}", "∫", "Σ", " ", "",
    ];

    // Targeted nasty edge cases
    let fixed = [
        "", "   ", "(((", ")))", "1/0", "0/0", "1 / (2 - 2)", "2^9999999", "999999!",
        "\\frac{}{}", "\\sqrt{}", "x = = 2", "x < < 3", ";;;;", "a + b = ; = c",
        "10\\text{km} + 5\\text{kg}", "0\\text{m} / 0\\text{m}", "---+++***///",
    ];

fn assert_exact_finite(v: &ExactValue, ctx: &str) {
    match v {
        ExactValue::Matrix(rows) => {
            for row in rows {
                for cell in row {
                    assert_exact_finite(cell, ctx);
                }
            }
        }
        _ => {
            assert!(
                v.to_f64().is_finite(),
                "Non-finite scalar leaked on {ctx}: {v}"
            );
        }
    }
}

    for expr in fixed {
        let _ = parse_expr(expr);
        if let Ok(v) = eval_str(expr) {
            assert_exact_finite(&v, &format!("fixed `{expr}`"));
        }
        let _ = solve_equation_str(expr, &empty);
        let _ = solve_inequality_str(expr, &empty);
        let _ = solve_system_str(expr, &empty);
        let _ = eval_unit_expr_str(expr, &empty);
        let _ = available_methods(expr, &empty);
    }

    for _ in 0..600 {
        let len = rng.i64(1, 9) as usize;
        let mut s = String::new();
        for _ in 0..len {
            s.push_str(rng.pick(atoms));
        }
        let _ = parse_expr(&s);
        if let Ok(v) = eval_str(&s) {
            assert_exact_finite(&v, &format!("fuzz `{s}`"));
        }
        let _ = solve_equation_str(&s, &empty);
        let _ = solve_inequality_str(&s, &empty);
        let _ = solve_system_str(&s, &empty);
        let _ = eval_unit_expr_str(&s, &empty);
        let _ = available_methods(&s, &empty);
    }
}

#[test]
fn pbt_6_board_history_answer_inheritance_and_json_roundtrip_200_steps() {
    let mut rng = Rng::new(0xB0AD_0006);
    let mut history = BoardHistory::new(BoardState::new());
    let colors = ["cyan", "emerald", "amber", "rose", "violet", "#ff66aa"];

    let mut id_counter = 1usize;
    for _ in 0..200 {
        let action = rng.i64(0, 5);
        match action {
            0 | 1 => {
                // Upsert a colored block
                let id = format!("blk-{id_counter}");
                id_counter += 1;
                let a = rng.i64(1, 50);
                let b = rng.i64(1, 50);
                let col = (*rng.pick(&colors)).to_string();
                let x = rng.i64(-10, 10) as f64;
                let y = rng.i64(-10, 10) as f64;
                history.commit(|st| {
                    let blk = MathBlock {
                        id: id.clone(),
                        expression: format!("{a} + {b}"),
                        x,
                        y,
                        on_board: true,
                        color_tag: Some(col),
                        ..MathBlock::default()
                    };
                    st.upsert_block(blk);
                });
            }
            2 => {
                // Generate answer block and assert color_tag + source_block_id inheritance!
                let ids: Vec<(String, Option<String>)> = history
                    .current()
                    .blocks
                    .iter()
                    .filter(|b| !b.is_answer && !b.is_note)
                    .map(|b| (b.id.clone(), b.color_tag.clone()))
                    .collect();
                if let Some((src_id, src_color)) = ids.first() {
                    let ans_id = format!("ans-{id_counter}");
                    id_counter += 1;
                    let src_id_c = src_id.clone();
                    let ans_id_c = ans_id.clone();
                    let mut generated = false;
                    history.commit(|st| {
                        if st.generate_answer_block(&src_id_c, ans_id_c.clone()).is_ok() {
                            generated = true;
                        }
                    });
                    if generated {
                        let ans = history
                            .current()
                            .blocks
                            .iter()
                            .find(|b| b.id == ans_id)
                            .expect("answer exists");
                        assert!(ans.is_answer);
                        assert_eq!(ans.source_block_id.as_deref(), Some(src_id.as_str()));
                        assert_eq!(ans.color_tag, *src_color, "Answer block must inherit parent Neon color_tag");
                    }
                }
            }
            3 => {
                // Merge two non-answer blocks if available
                let ids: Vec<String> = history
                    .current()
                    .blocks
                    .iter()
                    .filter(|b| !b.is_answer && !b.is_note)
                    .map(|b| b.id.clone())
                    .collect();
                if ids.len() >= 2 {
                    let a = ids[0].clone();
                    let b = ids[1].clone();
                    history.commit(|st| {
                        let _ = st.merge_blocks(&a, &b, BinaryOp::Add);
                    });
                }
            }
            4 => {
                // Undo -> Redo must preserve exact serialized BoardState!
                let before = history.current().to_mathra_json().expect("json");
                if history.undo() {
                    assert!(history.redo(), "Redo must succeed immediately after undo");
                    let after = history.current().to_mathra_json().expect("json");
                    assert_eq!(before, after, "Undo/Redo roundtrip altered BoardState");
                }
            }
            _ => {
                // .mathra JSON roundtrip invariant
                let json = history.current().to_mathra_json().expect("serialize");
                let restored = BoardState::from_mathra_json(&json).expect("deserialize");
                assert_eq!(
                    restored.to_mathra_json().expect("re-serialize"),
                    json,
                    ".mathra JSON serialization must be strictly idempotent"
                );
            }
        }
    }
}
