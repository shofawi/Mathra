//! Anti-Collision, Full-Catalog Coexistence, Cross-Topic Composition & Independent Oracle Suite.
//!
//! Verifies that Dasar + Tahap A + Tahap B + Tahap C NEVER collide across classifiers,
//! board reactive DAG evaluation, interactive KaTeX rendering, method dispatch, or JSON serialization.

use std::collections::BTreeMap;
use std::time::Instant;

use mathra_core::expr::split_top_level_equation;
use mathra_core::{
    BoardState, EquationOutcome, ExactValue, MathBlock, MethodStepsOutput, SystemSolution,
    available_methods, eval_calculus_str, eval_str, expr_str_to_interactive_latex,
    expr_str_to_latex, extended_gcd_i128, generate_steps_by_method, has_unfilled_placeholder,
    is_calculus_str, is_equation_str, is_inequality_str, is_ode_str, is_prime_u64, is_system_str,
    list_editable_atoms, mod_inverse_i128, one_sample_t_test, parse_expr, prime_factorize_u64,
    solve_equation_str, solve_inequality_str, solve_ode_rk4, solve_system_str,
};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Route {
    Calculus,
    Ode,
    Inequality,
    System,
    Equation,
    Expression,
    Incomplete,
}

fn detect_routes(input: &str) -> Vec<Route> {
    if has_unfilled_placeholder(input) {
        return vec![Route::Incomplete];
    }
    let mut matched = Vec::new();
    if is_calculus_str(input) {
        matched.push(Route::Calculus);
    }
    if is_ode_str(input) {
        matched.push(Route::Ode);
    }
    if is_inequality_str(input) {
        matched.push(Route::Inequality);
    }
    if is_system_str(input) {
        matched.push(Route::System);
    }
    if is_equation_str(input) {
        matched.push(Route::Equation);
    }
    if matched.is_empty() {
        matched.push(Route::Expression);
    }
    matched
}

#[test]
fn test_classifier_mutual_exclusion_matrix() {
    let cases: &[(&str, Route)] = &[
        // Dasar & Expressions
        ("125 / 5", Route::Expression),
        ("23 * 14", Route::Expression),
        (r"\frac{2}{3} + \frac{1}{6}", Route::Expression),
        ("5 + 3 * 2^2", Route::Expression),
        (r"2\sqrt{3} + \sqrt{12}", Route::Expression),
        (r"sin(\pi / 6)^2 + cos(\pi / 6)^2", Route::Expression),
        ("log(1000) + log(10)", Route::Expression),
        ("ln(e^3)", Route::Expression),
        (r"\sqrt[3]{27}", Route::Expression),
        (r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}", Route::Expression),
        (
            r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}",
            Route::Expression,
        ),
        (r"\sum_{i=1}^{5} i^2", Route::Expression),
        (r"\prod_{k=1}^{5} k", Route::Expression),
        ("x^3 - 3x^2 + 2", Route::Expression),
        ("360", Route::Expression),
        ("997", Route::Expression),
        ("gcd(240, 46)", Route::Expression),
        ("ncr(10, 3)", Route::Expression),
        ("npr(10, 3)", Route::Expression),
        ("fact(10)", Route::Expression),
        ("lcm(21, 6)", Route::Expression),
        ("modinv(17, 3120)", Route::Expression),
        // Equations (Linear, Quadratic, 2-var relation, Transcendental)
        ("2x + 5 = 5x - 4", Route::Equation),
        ("10 + a = 9", Route::Equation),
        ("x^2 - 5x + 6 = 0", Route::Equation),
        ("x^2 - 2 = 0", Route::Equation),
        ("x^3 - 6x^2 + 11x - 6 = 0", Route::Equation),
        ("2x^3 - 3x^2 - 8x - 3 = 0", Route::Equation),
        ("x^4 - 5x^2 + 4 = 0", Route::Equation),
        ("2x + y = 10", Route::Equation),
        ("cos(x) = x", Route::Equation),
        ("x^3 - x - 2 = 0", Route::Equation),
        (r"\textcolor{#ffffff}{2x + 4 = 10}", Route::Equation),
        // Systems (SPLDV, SPLTV)
        ("2x + y = 10 ; x - y = 2", Route::System),
        (
            "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2",
            Route::System,
        ),
        (r"\displaystyle 3x - 2y = 7 ; x + 4y = 11", Route::System),
        // Inequalities (all operator variants)
        ("2x + 3 < 9", Route::Inequality),
        ("2x + 3 <= 9", Route::Inequality),
        ("2x + 3 > 9", Route::Inequality),
        ("2x + 3 >= 9", Route::Inequality),
        (r"-3x + 6 \ge 0", Route::Inequality),
        (r"x^2 - 5x + 6 \le 0", Route::Inequality),
        (r"x^2 - 4 \leq 0", Route::Inequality),
        (r"x^2 - 4 \geq 0", Route::Inequality),
        ("x^2 - 4 ≤ 0", Route::Inequality),
        ("x^2 - 4 ≥ 0", Route::Inequality),
        ("1 < 2x - 3 <= 7", Route::Inequality),
        ("-5 <= -2x + 1 < 9", Route::Inequality),
        ("(x - 2)/(x + 1) <= 0", Route::Inequality),
        (r"\frac{x + 2}{x - 1} \ge 2", Route::Inequality),
        ("(x^2 - 4)/(x - 1) < 0", Route::Inequality),
        // Calculus (Derivatives, Indefinite & Definite Integrals, Limits)
        (r"\frac{d}{dx}(sin(2x) + x^3)", Route::Calculus),
        ("d/dx(x^4 + 2x)", Route::Calculus),
        (r"\int (3x^2 + 2x) dx", Route::Calculus),
        (r"\int_{0}^{2} (3x^2 + 2x) dx", Route::Calculus),
        (r"\int_{0}^{\pi} sin(x) dx", Route::Calculus),
        (r"\int_{0}^{1} exp(-x^2) dx", Route::Calculus),
        (r"\lim_{x \to 0} \frac{sin(x)}{x}", Route::Calculus),
        (r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", Route::Calculus),
        // ODE (with and without `; y(x0) = y0` initial condition, plus Leibniz notation!)
        ("y' = -y", Route::Ode),
        ("y' = y * (1 - y) ; y(0) = 0.5", Route::Ode),
        ("y' = x + y ; y(0) = 1", Route::Ode),
        (r"\frac{dy}{dx} = -y", Route::Ode),
        ("dy/dx = x + y ; y(0) = 1", Route::Ode),
        // Incomplete placeholders
        (r"\frac{\placeholder{}}{2} + 1", Route::Incomplete),
        (r"\square + 5 = 10", Route::Incomplete),
        ("2 * #? + 1", Route::Incomplete),
    ];

    let mut collisions = Vec::new();
    for &(expr, expected) in cases {
        let routes = detect_routes(expr);
        if routes.len() != 1 || routes[0] != expected {
            collisions.push(format!(
                "`{expr}` -> got {:?}, expected [{expected:?}]",
                routes
            ));
        }
    }
    assert!(
        collisions.is_empty(),
        "Classifier routing collisions detected ({}):\n{}",
        collisions.len(),
        collisions.join("\n")
    );

    // Ensure `split_top_level_equation` NEVER mis-splits `<=`, `>=`, or `!=`!
    for ineq in [
        "2x + 3 <= 9",
        "-3x + 6 >= 0",
        "x != 3",
        "a <= b",
        "x^2 - 5x + 6 >= 0",
    ] {
        assert!(
            split_top_level_equation(ineq).is_none(),
            "split_top_level_equation mistakenly split `{ineq}`"
        );
    }
}

/// All 33 built-in formulas mirrored directly from `app/src/formulas.ts`.
const ALL_CATALOG_FORMULAS: &[(&str, &str)] = &[
    ("f_poro", "125 / 5"),
    ("f_mul", "23 * 14"),
    ("f_frac", r"\frac{2}{3} + \frac{1}{6}"),
    ("f_kabataku", "5 + 3 * 2^2"),
    ("f_spldv", "2x + y = 10 ; x - y = 2"),
    ("f_spltv", "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2"),
    ("f_lin", "2x + 5 = 5x - 4"),
    ("f_quad_fac", "x^2 - 5x + 6 = 0"),
    ("f_quad_rad", "x^2 - 2 = 0"),
    ("f_sqrt_simp", r"2\sqrt{3} + \sqrt{12}"),
    ("f_ineq_lin", r"-3x + 6 \ge 0"),
    ("f_ineq_quad", r"x^2 - 5x + 6 \le 0"),
    ("f_fn_poly", "x^3 - 3x^2 + 2"),
    ("f_diff_chain", r"\frac{d}{dx}(sin(2x) + x^3)"),
    ("f_int_def", r"\int_{0}^{2} (3x^2 + 2x) dx"),
    ("f_int_gauss", r"\int_{0}^{1} exp(-x^2) dx"),
    ("f_lim_lhop", r"\lim_{x \to 0} \frac{sin(x)}{x}"),
    ("f_pyth", r"\sqrt{3^2 + 4^2}"),
    ("f_circle_area", r"\pi * 7^2"),
    ("f_dist", r"\sqrt{(4 - 1)^2 + (6 - 2)^2}"),
    ("f_slope", r"\frac{6 - 2}{4 - 1}"),
    ("f_trig_id", r"sin(\pi / 6)^2 + cos(\pi / 6)^2"),
    ("f_log", "log(1000) + log(10)"),
    ("f_ln", "ln(e^3)"),
    ("f_nth_root", r"\sqrt[3]{27}"),
    ("f_mat2", r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}"),
    (
        "f_mat3",
        r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}",
    ),
    ("f_sum", r"\sum_{i=1}^{5} i^2"),
    ("f_prod", r"\prod_{k=1}^{5} k"),
    ("f_ode_decay", "y' = -y"),
    ("f_ode_logistic", "y' = y * (1 - y) ; y(0) = 0.5"),
    ("f_newton", "cos(x) = x"),
    ("f_eigen_mat", r"\begin{pmatrix}2 & 1 \\ 1 & 2\end{pmatrix}"),
    ("f_egcd", "gcd(240, 46)"),
    ("f_ncr", "ncr(10, 3)"),
    ("f_prime_fac", "360"),
];

#[test]
fn test_full_catalog_coexistence_on_single_board() {
    let t0 = Instant::now();
    let mut board = BoardState::new();

    // Add reactive variables alongside all 36 catalog cards on the SAME board!
    // Including `a = 10` and `k = 5` to test variable scoping & zero accidental hijacking.
    board.upsert_block(MathBlock {
        id: "var_k".into(),
        x: -10.0,
        y: 5.0,
        label: Some("k".into()),
        expression: "5".into(),
        history_trail: Vec::new(),
        on_board: true,
        is_answer: false,
        ..Default::default()
    });
    board.upsert_block(MathBlock {
        id: "var_a".into(),
        x: -10.0,
        y: 3.0,
        label: Some("a".into()),
        expression: "10".into(),
        history_trail: Vec::new(),
        on_board: true,
        is_answer: false,
        ..Default::default()
    });
    board.upsert_block(MathBlock {
        id: "use_k".into(),
        x: -10.0,
        y: 1.0,
        label: None,
        expression: "2*k + 3".into(),
        history_trail: Vec::new(),
        on_board: true,
        is_answer: false,
        ..Default::default()
    });
    board.upsert_block(MathBlock {
        id: "eq_a".into(),
        x: -10.0,
        y: -1.0,
        label: None,
        expression: "10 + a = 9".into(),
        history_trail: Vec::new(),
        on_board: true,
        is_answer: false,
        ..Default::default()
    });

    for (idx, &(id, expr)) in ALL_CATALOG_FORMULAS.iter().enumerate() {
        board.upsert_block(MathBlock {
            id: id.into(),
            x: (idx % 6) as f64 * 4.0,
            y: -((idx / 6) as f64 * 3.0),
            label: None,
            expression: expr.into(),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
            ..Default::default()
        });
    }

    // 1. JSON `.mathra` roundtrip on the 40-card mixed board.
    let json = board.to_mathra_json().expect("serialize mixed board");
    let reloaded = BoardState::from_mathra_json(&json).expect("deserialize mixed board");
    assert_eq!(board, reloaded);

    // 2. Reactive DAG evaluates without cycle or interference.
    let evals = board.evaluate_all().expect("evaluate_all on 40-card mixed board");
    assert_eq!(
        evals.get("use_k").unwrap().as_ref().unwrap(),
        &ExactValue::from_int(13)
    );

    // Build board `env` identically to Tauri `build_snapshot`.
    let mut env = BTreeMap::new();
    for b in &board.blocks {
        if b.on_board
            && let Some(lbl) = &b.label
            && !lbl.is_empty()
            && let Some(Ok(v)) = evals.get(&b.id)
        {
            env.insert(lbl.clone(), v.clone());
        }
    }

    // Verify `10 + a = 9` is NOT hijacked by `var_a = 10` on the board!
    let eq_a_out = solve_equation_str("10 + a = 9", &env).unwrap();
    assert_eq!(eq_a_out.display_summary(), "a = -1");

    // 3. Every single catalog card must render, route uniquely, evaluate/solve, and execute ALL its methods!
    let mut total_methods_executed = 0usize;
    for &(id, expr) in ALL_CATALOG_FORMULAS {
        let tex = expr_str_to_latex(expr);
        let itex = expr_str_to_interactive_latex(expr);
        assert!(!tex.is_empty(), "empty LaTeX for `{id}`: `{expr}`");
        assert!(!itex.is_empty(), "empty interactive LaTeX for `{id}`: `{expr}`");
        let _atoms = list_editable_atoms(expr);

        let routes = detect_routes(expr);
        assert_eq!(
            routes.len(),
            1,
            "catalog `{id}` (`{expr}`) matched multiple routes: {:?}",
            routes
        );
        match routes[0] {
            Route::Calculus => {
                eval_calculus_str(expr, &env)
                    .unwrap_or_else(|e| panic!("catalog `{id}` calculus failed: {e}"));
            }
            Route::Ode => {
                solve_ode_rk4(expr, &env)
                    .unwrap_or_else(|e| panic!("catalog `{id}` ODE failed: {e}"));
            }
            Route::Inequality => {
                solve_inequality_str(expr, &env)
                    .unwrap_or_else(|e| panic!("catalog `{id}` inequality failed: {e}"));
            }
            Route::System => {
                let sol = solve_system_str(expr, &env)
                    .unwrap_or_else(|e| panic!("catalog `{id}` system failed: {e}"));
                assert!(matches!(sol, SystemSolution::Unique(_)));
            }
            Route::Equation => {
                solve_equation_str(expr, &env)
                    .unwrap_or_else(|e| panic!("catalog `{id}` equation failed: {e}"));
            }
            Route::Expression => {
                if id != "f_fn_poly" {
                    let ast = parse_expr(expr)
                        .unwrap_or_else(|e| panic!("catalog `{id}` parse failed: {e}"));
                    ast.eval(&env)
                        .unwrap_or_else(|e| panic!("catalog `{id}` eval failed: {e}"));
                }
            }
            Route::Incomplete => panic!("catalog `{id}` should not be incomplete"),
        }

        let methods = available_methods(expr, &env);
        for m in &methods {
            let out = generate_steps_by_method(expr, &m.id, &env).unwrap_or_else(|e| {
                panic!("catalog `{id}` (`{expr}`) method `{}` failed: {e}", m.id)
            });
            match out {
                MethodStepsOutput::StepsList { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::Porogapit { trace, .. } => assert!(!trace.steps.is_empty()),
                MethodStepsOutput::ColumnMul { trace, .. } => {
                    assert!(!trace.partial_products.is_empty())
                }
                MethodStepsOutput::TrigVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::IntegralVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::InequalityVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::MatrixVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::AlgebraVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::RadixVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::HumanVisual { steps, .. } => assert!(!steps.is_empty()),
                MethodStepsOutput::PiecewiseVisual { steps, .. } => assert!(!steps.is_empty()),
            }
            total_methods_executed += 1;
        }
    }

    // 4. Test `generate_answer_block` on one representative card from EVERY route on the live mixed board!
    for src_id in [
        "f_frac",
        "f_lin",
        "f_spldv",
        "f_ineq_quad",
        "f_int_def",
        "f_ode_logistic",
        "f_ncr",
        "f_mat2",
    ] {
        let ans_id = format!("ans_{src_id}");
        board
            .generate_answer_block(src_id, ans_id)
            .unwrap_or_else(|e| panic!("generate_answer_block failed for `{src_id}`: {e}"));
    }

    println!(
        "Full 36-catalog coexistence board verified: {} methods executed + 8 cross-route answer spawns in {} ms",
        total_methods_executed,
        t0.elapsed().as_millis()
    );
}

#[test]
fn test_cross_topic_compositions_and_edge_cases() {
    let mut env = BTreeMap::new();
    env.insert("k".to_string(), ExactValue::from_int(2));
    env.insert("x".to_string(), ExactValue::from_int(99)); // Must NOT hijack x-equations!

    // 1. Cross-chapter algebraic compositions
    assert_eq!(
        eval_str("ncr(10, 3) + gcd(240, 46) * fact(4)").unwrap(),
        ExactValue::from_int(168)
    );
    assert_eq!(
        eval_str(r"det(\begin{pmatrix}2 & 1 \\ 1 & 2\end{pmatrix}) + npr(5, 2)").unwrap(),
        ExactValue::from_int(23)
    );
    assert_eq!(
        eval_str(r"sin(\pi/6) + \frac{1}{2} + log(100) + ln(e^3)").unwrap(),
        ExactValue::from_int(6)
    );
    assert_eq!(
        eval_str("modinv(17, 3120) - 2753 + lcm(12, 18) - 36").unwrap(),
        ExactValue::zero()
    );

    // 2. Board parameter `k = 2` flows into ODE `y' = -k*y ; y(0) = 2` -> y(1) = 2*e^(-2)
    let ode_k = solve_ode_rk4("y' = -k * y ; y(0) = 2", &env).unwrap();
    let expected_y1 = 2.0 * (-2.0_f64).exp();
    assert!((ode_k.y_end - expected_y1).abs() < 1e-6);

    // 3. Board variable `x = 99` must NOT hijack `cos(x) = x`, `x^2 - 5x + 6 = 0`, or `x^2 - 5x + 6 <= 0`!
    let quad = solve_equation_str("x^2 - 5x + 6 = 0", &env).unwrap();
    assert!(matches!(quad, EquationOutcome::Quadratic { roots, .. } if roots.len() == 2));

    let nr_x = generate_steps_by_method("cos(x) = x", "eq_newton_raphson", &env).unwrap();
    assert!(matches!(
        nr_x,
        MethodStepsOutput::StepsList { summary_latex, .. }
            | MethodStepsOutput::IntegralVisual { summary_latex, .. }
            if summary_latex.contains("0.739085")
    ));

    // 4. Newton-Raphson on non-x variable `t`!
    let nr_t = generate_steps_by_method("cos(t) = t", "eq_newton_raphson", &BTreeMap::new()).unwrap();
    assert!(matches!(
        nr_t,
        MethodStepsOutput::StepsList { summary_latex, .. }
            | MethodStepsOutput::IntegralVisual { summary_latex, .. }
            if summary_latex.contains("t") && summary_latex.contains("0.739085")
    ));

    // 5. Singular rank-deficient matrix (rank 1, kappa = inf, Gram-Schmidt skips linearly dependent col!)
    let sing = r"\begin{pmatrix}1 & 2 \\ 2 & 4\end{pmatrix}";
    let svd = generate_steps_by_method(sing, "mat_svd", &BTreeMap::new()).unwrap();
    assert!(matches!(svd, MethodStepsOutput::StepsList { summary_latex, .. } if summary_latex.contains("= 1") && summary_latex.contains(r"\infty")));
    let gs = generate_steps_by_method(sing, "mat_gram_schmidt", &BTreeMap::new()).unwrap();
    assert!(matches!(gs, MethodStepsOutput::StepsList { steps, .. } if steps.iter().any(|s| s.description.contains("bergantung linear"))));

    // 6. Malformed / adversarial inputs never panic across ANY entrypoint!
    let malformed = [
        "",
        "   ",
        "=",
        "==",
        ";;;",
        "y' =",
        "y' = ; y(0) = 1",
        "<= >=",
        r"\frac{d}{dx}()",
        r"\int_{0}^{1} dx",
        r"\lim_{x \to 0}",
        "fact(-5)",
        "fact(99999)",
        "modinv(2, 4)",
        "gcd(0, 0)",
        "gcd(1.5, 3)",
        r"\begin{pmatrix}1 & 2 \\ 3\end{pmatrix}",
    ];
    let empty = BTreeMap::new();
    for bad in malformed {
        let _ = detect_routes(bad);
        let _ = expr_str_to_latex(bad);
        let _ = expr_str_to_interactive_latex(bad);
        let _ = list_editable_atoms(bad);
        let _ = available_methods(bad, &empty);
    }
}

#[test]
fn test_full_abc_python_oracle_if_present() {
    let Ok(path) = std::env::var("MATHRA_FULL_ORACLE_JSON") else {
        return;
    };
    let raw = std::fs::read_to_string(&path).expect("failed to read MATHRA_FULL_ORACLE_JSON");
    let cases: Vec<serde_json::Value> = serde_json::from_str(&raw).expect("invalid oracle JSON");
    let empty = BTreeMap::new();
    let mut verified = 0usize;

    for case in &cases {
        let kind = case["kind"].as_str().unwrap();
        match kind {
            "expr" => {
                let expr = case["expr"].as_str().unwrap();
                let expected = case["expected"].as_str().unwrap();
                let got = eval_str(expr)
                    .unwrap_or_else(|e| panic!("oracle expr `{expr}` failed: {e}"));
                assert_eq!(got.to_string(), expected, "oracle expr mismatch on `{expr}`");
            }
            "prime" => {
                let n = case["n"].as_u64().unwrap();
                let expected_prime = case["is_prime"].as_bool().unwrap();
                let expected_factors: Vec<(u64, u32)> = case["factors"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|p| (p[0].as_u64().unwrap(), p[1].as_u64().unwrap() as u32))
                    .collect();
                assert_eq!(is_prime_u64(n), expected_prime, "oracle primality mismatch on {n}");
                assert_eq!(prime_factorize_u64(n), expected_factors, "oracle factor mismatch on {n}");
            }
            "egcd_modinv" => {
                let a = case["a"].as_i64().unwrap() as i128;
                let b = case["b"].as_i64().unwrap() as i128;
                let expected_g = case["gcd"].as_i64().unwrap() as i128;
                let (g, x, y) = extended_gcd_i128(a, b);
                assert_eq!(g, expected_g);
                assert_eq!(a * x + b * y, g);
                if let Some(exp_inv) = case["modinv"].as_i64() {
                    assert_eq!(mod_inverse_i128(a, b).unwrap(), exp_inv as i128);
                }
            }
            "calculus_num" => {
                let expr = case["expr"].as_str().unwrap();
                let expected = case["expected_f64"].as_f64().unwrap();
                let res = eval_calculus_str(expr, &empty)
                    .unwrap_or_else(|e| panic!("oracle calc `{expr}` failed: {e}"));
                let got: f64 = eval_str(&res.plain_expr)
                    .map(|v| v.to_f64())
                    .unwrap_or_else(|_| res.display.parse::<f64>().unwrap());
                assert!(
                    (got - expected).abs() < 1e-6 * (1.0 + expected.abs()),
                    "oracle calc mismatch on `{expr}`: got={got} expected={expected}"
                );
            }
            "ode" => {
                let expr = case["expr"].as_str().unwrap();
                let expected = case["expected_y1"].as_f64().unwrap();
                let res = solve_ode_rk4(expr, &empty)
                    .unwrap_or_else(|e| panic!("oracle ODE `{expr}` failed: {e}"));
                assert!(
                    (res.y_end - expected).abs() < 1e-5 * (1.0 + expected.abs()),
                    "oracle ODE mismatch on `{expr}`: got={} expected={expected}",
                    res.y_end
                );
            }
            "ttest" => {
                let vals: Vec<f64> = case["values"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .map(|v| v.as_f64().unwrap())
                    .collect();
                let mu0 = case["mu0"].as_f64().unwrap();
                let exp_t = case["t_stat"].as_f64().unwrap();
                let exp_p = case["p_value"].as_f64().unwrap();
                let res = one_sample_t_test(&vals, mu0).unwrap();
                assert!(
                    (res.t_stat - exp_t).abs() < 1e-6,
                    "oracle t_stat mismatch: got={} expected={exp_t}",
                    res.t_stat
                );
                assert!(
                    (res.p_value_two_tailed - exp_p).abs() < 1e-4,
                    "oracle p_value mismatch: got={} expected={exp_p}",
                    res.p_value_two_tailed
                );
            }
            other => panic!("unknown oracle kind: {other}"),
        }
        verified += 1;
    }
    println!("Full Tahap A+B+C independent Python oracle verified: {verified}/{verified} (100.0%)");
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ExtendedRoute {
    // 15+ specialized school & human prefix detectors (in available_methods precedence)
    LinearProg,
    FuncCompInv,
    ComplexArgand,
    ProbBayesBinom,
    Venn,
    GeoTransform,
    CircleSimilarity,
    RatioScale,
    ClockAngle,
    PieChart,
    LatticeCall,
    TruthTable,
    AbsRelation,
    SequenceGauss,
    ExplicitHorner,
    Radix,
    // 6 core routes
    Calculus,
    Ode,
    Inequality,
    System,
    Equation,
    Expression,
}

fn detect_extended_routes(input: &str) -> Vec<ExtendedRoute> {
    let mut matched = Vec::new();
    if mathra_core::is_linear_prog_expr_str(input) {
        matched.push(ExtendedRoute::LinearProg);
    }
    if mathra_core::is_func_comp_inv_expr_str(input) {
        matched.push(ExtendedRoute::FuncCompInv);
    }
    if mathra_core::is_complex_expr_str(input) {
        matched.push(ExtendedRoute::ComplexArgand);
    }
    if mathra_core::is_prob_bayes_binom_expr_str(input) {
        matched.push(ExtendedRoute::ProbBayesBinom);
    }
    if mathra_core::is_venn_expr_str(input) {
        matched.push(ExtendedRoute::Venn);
    }
    if mathra_core::is_geo_transform_expr_str(input) {
        matched.push(ExtendedRoute::GeoTransform);
    }
    if mathra_core::is_circle_similarity_expr_str(input) {
        matched.push(ExtendedRoute::CircleSimilarity);
    }
    if mathra_core::is_ratio_scale_expr_str(input) {
        matched.push(ExtendedRoute::RatioScale);
    }
    if mathra_core::is_clock_angle_expr_str(input) {
        matched.push(ExtendedRoute::ClockAngle);
    }
    if mathra_core::is_pie_chart_expr_str(input) {
        matched.push(ExtendedRoute::PieChart);
    }
    if mathra_core::is_lattice_call_expr_str(input) {
        matched.push(ExtendedRoute::LatticeCall);
    }
    if mathra_core::is_truth_table_str(input) {
        matched.push(ExtendedRoute::TruthTable);
    }
    if mathra_core::is_abs_relation_str(input) {
        matched.push(ExtendedRoute::AbsRelation);
    }
    if mathra_core::is_sequence_query_str(input) {
        matched.push(ExtendedRoute::SequenceGauss);
    }
    if mathra_core::is_explicit_horner_str(input) {
        matched.push(ExtendedRoute::ExplicitHorner);
    }
    if mathra_core::is_radix_expr_str(input) {
        matched.push(ExtendedRoute::Radix);
    }
    // Only check core routes when no dedicated prefix detector matched, except check
    // cross-contamination against specialized prefixes!
    if matched.is_empty() {
        if is_calculus_str(input) {
            matched.push(ExtendedRoute::Calculus);
        }
        if is_ode_str(input) {
            matched.push(ExtendedRoute::Ode);
        }
        if is_inequality_str(input) {
            matched.push(ExtendedRoute::Inequality);
        }
        if is_system_str(input) {
            matched.push(ExtendedRoute::System);
        }
        if is_equation_str(input) {
            matched.push(ExtendedRoute::Equation);
        }
        if matched.is_empty() {
            matched.push(ExtendedRoute::Expression);
        }
    }
    matched
}

#[test]
fn test_full_prefix_and_boundary_anti_collision_matrix() {
    let empty = BTreeMap::new();

    // Every specialized prefix detector must match uniquely (no two prefix detectors collide)
    // AND route to its exact expected method ID in `available_methods`.
    let prefix_cases: &[(&str, ExtendedRoute, &str)] = &[
        ("proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)", ExtendedRoute::LinearProg, "sma_linear_prog"),
        ("proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)", ExtendedRoute::LinearProg, "sma_linear_prog"),
        ("proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)", ExtendedRoute::LinearProg, "sma_linear_prog"),
        ("komposisi(2*x + 3, x^2 - 1)", ExtendedRoute::FuncCompInv, "sma_func_comp_inv"),
        ("invers((2*x + 1)/(x - 3))", ExtendedRoute::FuncCompInv, "sma_func_comp_inv"),
        ("kompleks((3 + 4*i)/(1 - 2*i))", ExtendedRoute::ComplexArgand, "sma_complex_argand"),
        ("binomial(5, 2, 0.4)", ExtendedRoute::ProbBayesBinom, "sma_prob_bayes_binom"),
        ("bayes(0.02, 0.95, 0.05)", ExtendedRoute::ProbBayesBinom, "sma_prob_bayes_binom"),
        ("himpunan(A={1,2,3}, B={2,3,4})", ExtendedRoute::Venn, "smp_venn"),
        ("translasi((2, 3), (4, -1))", ExtendedRoute::GeoTransform, "smp_geo_transform"),
        ("refleksi((3, 5), x)", ExtendedRoute::GeoTransform, "smp_geo_transform"),
        ("rotasi((2, 1), 90)", ExtendedRoute::GeoTransform, "smp_geo_transform"),
        ("dilatasi((2, 3), 2)", ExtendedRoute::GeoTransform, "smp_geo_transform"),
        ("sudutlingkaran(pusat=80)", ExtendedRoute::CircleSimilarity, "smp_circle_similarity"),
        ("sebangun(6 -> 9, 4 -> ?)", ExtendedRoute::CircleSimilarity, "smp_circle_similarity"),
        ("senilai(3 -> 12000, 5 -> ?)", ExtendedRoute::RatioScale, "elem_ratio_scale"),
        ("skala(1:500000, jp=4)", ExtendedRoute::RatioScale, "elem_ratio_scale"),
        ("jam(03:30)", ExtendedRoute::ClockAngle, "elem_clock_angle"),
        ("diagram(IPA=30, IPS=20, MTK=50)", ExtendedRoute::PieChart, "elem_pie_chart"),
        ("kisi(23, 14)", ExtendedRoute::LatticeCall, "mul_lattice"),
        ("p AND q -> r", ExtendedRoute::TruthTable, "human_truth_table"),
        ("|x - 3| < 5", ExtendedRoute::AbsRelation, "human_abs_distance"),
        ("|2x - 4| = 6", ExtendedRoute::AbsRelation, "human_abs_distance"),
        ("aritmetika(3, 4, 10)", ExtendedRoute::SequenceGauss, "human_gauss"),
        ("geometri(2, 3, 5)", ExtendedRoute::SequenceGauss, "human_gauss"),
        ("deret(2, 5, 8, 11)", ExtendedRoute::SequenceGauss, "human_gauss"),
        ("horner(x^3 - 2x^2 + 3x - 4, 2)", ExtendedRoute::ExplicitHorner, "human_horner"),
        ("0b1010 + 0b0101", ExtendedRoute::Radix, "radix_steps"),
    ];

    let mut failures = Vec::new();
    for &(expr, expected_route, expected_method_id) in prefix_cases {
        let routes = detect_extended_routes(expr);
        if routes != vec![expected_route] {
            failures.push(format!("`{expr}` -> routes {:?}, expected [{expected_route:?}]", routes));
        }
        let methods = available_methods(expr, &empty);
        if !methods.iter().any(|m| m.id == expected_method_id) {
            failures.push(format!(
                "`{expr}` -> available_methods {:?}, missing `{expected_method_id}`",
                methods.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
            ));
        }
    }

    // Critical boundary collision guards:
    // 1) `invers(...)` (SMA function inverse) vs `inv([[...]])` (matrix inverse)
    let mat_inv_expr = r"inv(\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix})";
    assert!(
        !mathra_core::is_func_comp_inv_expr_str(mat_inv_expr),
        "matrix `inv(...)` must NEVER trigger `is_func_comp_inv_expr_str`"
    );
    assert_eq!(detect_extended_routes(mat_inv_expr), vec![ExtendedRoute::Expression]);

    // 2) Variables `p, q, r` in algebra equations/systems vs propositional truth tables
    for alg in ["3*p + 5 = 20", "2*p + 3*q = 12 ; p - q = 1", "p^2 - 5*p + 6 = 0"] {
        assert!(
            !mathra_core::is_truth_table_str(alg),
            "algebra `{alg}` with p/q/r must NEVER trigger `is_truth_table_str`"
        );
    }
    assert_eq!(detect_extended_routes("3*p + 5 = 20"), vec![ExtendedRoute::Equation]);
    assert_eq!(detect_extended_routes("2*p + 3*q = 12 ; p - q = 1"), vec![ExtendedRoute::System]);

    // 3) Index variable `i` in sigma sum vs imaginary unit `i` in `kompleks(...)`
    let sigma_i = r"\sum_{i=1}^{5} i";
    assert!(
        !mathra_core::is_complex_expr_str(sigma_i),
        "sigma series with index `i` must NEVER trigger `is_complex_expr_str`"
    );
    assert_eq!(detect_extended_routes(sigma_i), vec![ExtendedRoute::Expression]);
    assert!(
        available_methods(sigma_i, &empty).iter().any(|m| m.id == "series_expand"),
        "sigma series must route to series_expand"
    );

    // 4) Absolute value inequalities: `|x - 3| < 5` must route to `human_abs_distance`,
    //    while scaled variant `2|x - 3| < 5` must stay panic-free and deterministic.
    let abs_methods = available_methods("|x - 3| < 5", &empty);
    assert_eq!(abs_methods.first().map(|m| m.id.as_str()), Some("human_abs_distance"));
    let scaled_abs_methods = available_methods("2|x - 3| < 5", &empty);
    for m in &scaled_abs_methods {
        let _ = generate_steps_by_method("2|x - 3| < 5", &m.id, &empty);
    }

    // 5) Chained inequalities, rational inequalities, and degree 3-4 polynomials must route cleanly
    //    without colliding with any of the 16 specialized prefix detectors.
    for (expr, expected_route, expected_method) in [
        ("1 < 2*x - 3 <= 7", ExtendedRoute::Inequality, "ineq_solve"),
        ("-5 <= -2*x + 1 < 9", ExtendedRoute::Inequality, "ineq_solve"),
        ("(x - 2)/(x + 1) <= 0", ExtendedRoute::Inequality, "ineq_solve"),
        ("(x + 2)/(x - 1) >= 2", ExtendedRoute::Inequality, "ineq_solve"),
        ("x^3 - 6*x^2 + 11*x - 6 = 0", ExtendedRoute::Equation, "poly_rational_horner"),
        ("x^4 - 5*x^2 + 4 = 0", ExtendedRoute::Equation, "poly_rational_horner"),
    ] {
        assert_eq!(
            detect_extended_routes(expr),
            vec![expected_route],
            "extended route collision on `{expr}`"
        );
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id == expected_method),
            "expected method `{expected_method}` for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 6) Arbitrary-base logarithms & reciprocal trig (`log_a(b)`, `sec`/`csc`/`cot`) must route cleanly
    //    to `Expression` without colliding with any specialized prefix detector or breaking implicit mul.
    for expr in [
        "log_2(8)",
        r"\log_{3}(27)",
        "sec(60)",
        "csc(30)",
        "cot(45)",
        "log_2(x) + sec(x)",
    ] {
        assert_eq!(
            detect_extended_routes(expr),
            vec![ExtendedRoute::Expression],
            "unexpected route collision for `{expr}`"
        );
        let ast = mathra_core::parse_expr(expr)
            .unwrap_or_else(|e| panic!("failed to parse `{expr}`: {e}"));
        let latex = ast.to_latex();
        assert_eq!(
            mathra_core::parse_expr(&latex).unwrap(),
            ast,
            "roundtrip failed for `{expr}` -> `{latex}`"
        );
    }

    // 7) v0.2.10 Tahap 3: Exponential, logarithmic, irrational, trig equations & infinite geometric series
    //    must route cleanly without colliding with prefix detectors or Radix.
    for (expr, expected_route, expected_method) in [
        ("2^(2*x - 1) = 32", ExtendedRoute::Equation, "eq_exp_exact"),
        ("4^(x + 1) = 8^(x - 1)", ExtendedRoute::Equation, "eq_exp_exact"),
        ("2^(2*x) - 5*2^x + 4 = 0", ExtendedRoute::Equation, "eq_exp_exact"),
        (r"\log_{2}(x - 1) = 3", ExtendedRoute::Equation, "eq_log_exact"),
        (r"\log_{2}(x - 1) + \log_{2}(x + 1) = 3", ExtendedRoute::Equation, "eq_log_exact"),
        ("sqrt(2*x + 3) = x", ExtendedRoute::Equation, "eq_radical_exact"),
        ("2*sin(x) - 1 = 0", ExtendedRoute::Equation, "eq_trig_periodic"),
        ("geometri(12, 1/2, inf)", ExtendedRoute::SequenceGauss, "human_gauss"),
        ("geometri(2, 3, inf)", ExtendedRoute::SequenceGauss, "human_gauss"),
    ] {
        assert_eq!(
            detect_extended_routes(expr),
            vec![expected_route],
            "v0.2.10 route collision on `{expr}`"
        );
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id == expected_method),
            "expected method `{expected_method}` for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 8) v0.3.0 Tahap 3: Conic sections (general & standard), partial derivatives, and gradients
    //    must route cleanly without colliding with prefix detectors or 1-var equations.
    assert!(!mathra_core::is_conic_equation_str("x^2 - 5*x + 6 = 0"));
    assert!(!mathra_core::is_conic_equation_str("y = 2*x + 1"));
    assert!(!mathra_core::is_conic_equation_str("2*x + y = 10 ; x - y = 2"));
    assert!(!mathra_core::is_conic_equation_str("y = x^2 - 4*x + 3"));
    assert!(mathra_core::is_conic_candidate_str("y = x^2 - 4*x + 3"));
    assert!(
        available_methods("y = x^2 - 4*x + 3", &empty)
            .iter()
            .any(|m| m.id == "conic_analysis"),
        "explicit parabola y = x^2 - 4x + 3 should offer optional conic_analysis method"
    );

    for (expr, expected_route, expected_method) in [
        ("x^2 + y^2 = 25", ExtendedRoute::Equation, "conic_analysis"),
        ("x^2 + y^2 - 4*x + 6*y - 12 = 0", ExtendedRoute::Equation, "conic_analysis"),
        ("x^2/9 + y^2/4 = 1", ExtendedRoute::Equation, "conic_analysis"),
        ("9*x^2 + 4*y^2 - 36*x + 8*y + 4 = 0", ExtendedRoute::Equation, "conic_analysis"),
        ("x^2 - y^2 = 4", ExtendedRoute::Equation, "conic_analysis"),
        ("y^2 - 4*y - 8*x + 12 = 0", ExtendedRoute::Equation, "conic_analysis"),
        ("x^2 - 6*x - 4*y + 5 = 0", ExtendedRoute::Equation, "conic_analysis"),
        (r"\frac{\partial}{\partial x}(x^2*y + sin(x*y))", ExtendedRoute::Calculus, "calc_partial"),
        (r"\frac{\partial}{\partial y}(x^2*y + y^3)", ExtendedRoute::Calculus, "calc_partial"),
        ("partial(x^2*y + y^3, x)", ExtendedRoute::Calculus, "calc_partial"),
        ("partial(x^2*y + y^3, y)", ExtendedRoute::Calculus, "calc_partial"),
        (r"\nabla(x^2*y + y^3)", ExtendedRoute::Calculus, "calc_gradient"),
        ("grad(x^2 + y^2 + z^2)", ExtendedRoute::Calculus, "calc_gradient"),
    ] {
        assert_eq!(
            detect_extended_routes(expr),
            vec![expected_route],
            "v0.3.0 Tahap 3 route collision on `{expr}`"
        );
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id == expected_method),
            "expected method `{expected_method}` for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 9) v0.3.0 Tahap 4: Partial fraction integrals, one-sided limits (`a+`/`a-`),
    //    negative two-sided limits (`-2`), and infinity limits (`+∞`/`-∞`).
    for (expr, expected_route, expected_method) in [
        (r"\int \frac{2x + 3}{x^2 - x - 2} dx", ExtendedRoute::Calculus, "calc_indef_int"),
        (r"\int \frac{3x + 5}{(x + 1)^2} dx", ExtendedRoute::Calculus, "calc_indef_int"),
        (r"\int_{2}^{4} \frac{1}{x^2 - 1} dx", ExtendedRoute::Calculus, "calc_def_int_exact"),
        (r"\lim_{x \to 2^{+}} \frac{1}{x - 2}", ExtendedRoute::Calculus, "calc_limit"),
        (r"\lim_{x \to 2^{-}} \frac{1}{x - 2}", ExtendedRoute::Calculus, "calc_limit"),
        ("lim_{x -> 2+} 1/(x - 2)", ExtendedRoute::Calculus, "calc_limit"),
        ("lim_{x -> 3-} |x - 3|/(x - 3)", ExtendedRoute::Calculus, "calc_limit"),
        ("limit(1/(x - 2), x, 2+)", ExtendedRoute::Calculus, "calc_limit"),
        ("limit(|x - 3|/(x - 3), x, 3-)", ExtendedRoute::Calculus, "calc_limit"),
        (r"\lim_{x \to -2} (x^2 + 1)", ExtendedRoute::Calculus, "calc_limit"),
        (r"\lim_{x \to +\infty} \frac{2x + 1}{x - 3}", ExtendedRoute::Calculus, "calc_limit"),
        (r"\lim_{x \to -\infty} \frac{2x + 1}{x - 3}", ExtendedRoute::Calculus, "calc_limit"),
    ] {
        assert_eq!(
            detect_extended_routes(expr),
            vec![expected_route],
            "v0.3.0 Tahap 4 route collision on `{expr}`"
        );
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id == expected_method),
            "expected method `{expected_method}` for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 10) v0.3.1 Tahap 2A: `jika(...)` conditional and explicit ellipsis series (`...`)
    //     must never collide with equations, systems, inequalities, or plain arithmetic.
    for expr in [
        "jika(x + 1/x = 4, x^2 + 1/x^2)",
        "jika(x - 1/x = 3, x^2 + 1/x^2)",
        "jika(x^2 + x^2 = 50 ; a^2 * x = 45, x - a)",
        "jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)",
    ] {
        assert!(mathra_core::is_conditional_str(expr), "must detect jika: `{expr}`");
        assert!(!is_equation_str(expr), "jika must not collide with equation: `{expr}`");
        assert!(!is_system_str(expr), "jika must not collide with system: `{expr}`");
        assert!(!is_inequality_str(expr), "jika must not collide with inequality: `{expr}`");
        assert!(!mathra_core::is_ellipsis_series_str(expr), "jika must not collide with ellipsis: `{expr}`");
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id.starts_with("cond_")),
            "expected cond_* method for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    for expr in [
        "2018 + 2019 + 2020 + ... + 2048",
        "2 + 4 + 8 + ... + 1024",
        "1/(1*2) + 1/(2*3) + ... + 1/(99*100)",
    ] {
        assert!(mathra_core::is_ellipsis_series_str(expr), "must detect ellipsis: `{expr}`");
        assert!(!mathra_core::is_conditional_str(expr));
        assert!(!is_equation_str(expr));
        assert!(!is_system_str(expr));
        let ms = available_methods(expr, &empty);
        assert!(
            ms.iter().any(|m| m.id == "ellipsis_series"),
            "expected ellipsis_series method for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 11) v0.3.1 Tahap 2B: shortcuts must coexist with standard methods and NEVER hijack
    //     algebraic variable expressions, equations, matrices, radix, or `jika(...)`.
    for (expr, expected_shortcut, expected_standard) in [
        ("15^2 - 14^2", "shortcut_diff_squares", "expr_kabataku"),
        ("3^8 + 3^8 + 3^8", "shortcut_exp_same_base", "expr_kabataku"),
        ("68 * 11", "shortcut_mul_11", "mul_bersusun"),
        ("37.5% * 64", "shortcut_percent_tiu", "pct_visual"),
        ("sqrt(2916)", "shortcut_root_digit_block", "sqrt_simplify"),
        ("sqrt(7 + 2*sqrt(10))", "shortcut_nested_radical", "expr_kabataku"),
    ] {
        let ms = available_methods(expr, &empty);
        assert_eq!(
            ms.first().map(|m| m.id.as_str()),
            Some(expected_shortcut),
            "expected shortcut `{expected_shortcut}` first for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
        assert!(
            ms.iter().any(|m| m.id == expected_standard),
            "standard method `{expected_standard}` must coexist with shortcut on `{expr}`"
        );
    }

    for non_shortcut in [
        "x^2 - 9",
        "x^2 - 14^2 = 0",
        "jika(x + 1/x = 4, x^2 + 1/x^2)",
        "0b1010 + 0b0101",
        r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}",
    ] {
        let ms = available_methods(non_shortcut, &empty);
        assert!(
            !ms.iter().any(|m| mathra_core::is_shortcut_method_id(&m.id)),
            "shortcut unexpectedly hijacked `{non_shortcut}`: {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    // 12) v0.3.2 Tahap 2: `buktikan(...)` and `piecewise(...)` (plus aliases) must never
    //     collide with equations, systems, inequalities, `jika(...)`, or `proglin(...)`.
    for expr in [
        "buktikan((x + 1)^2 - (x - 1)^2, 4*x)",
        "buktikan(sin(x)/(1 + cos(x)) + (1 + cos(x))/sin(x), 2*csc(x))",
        "buktikan(tan(x) + cot(x), sec(x)*csc(x))",
        "buktikan((x + 2)^2, x^2 + 4)",
        "Buktikan (x + 1)^2 - (x - 1)^2 = 4*x",
    ] {
        assert!(mathra_core::is_proof_str(expr), "must detect proof: `{expr}`");
        assert!(!is_equation_str(expr), "proof must not collide with equation: `{expr}`");
        assert!(!is_system_str(expr), "proof must not collide with system: `{expr}`");
        assert!(!is_inequality_str(expr), "proof must not collide with inequality: `{expr}`");
        assert!(!mathra_core::is_conditional_str(expr), "proof must not collide with conditional: `{expr}`");
        assert!(!mathra_core::is_piecewise_str(expr), "proof must not collide with piecewise: `{expr}`");
        let ms = available_methods(expr, &empty);
        assert_eq!(
            ms.first().map(|m| m.id.as_str()),
            Some("proof_identity"),
            "expected proof_identity for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    for expr in [
        "piecewise(x^2 | x < 1 ; 2 - x | x >= 1)",
        "piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)",
        "piecewise(x + 1 | x != 1 ; 5 | x = 1, x = 1)",
        "jika(f(x) = piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1), f(1))",
    ] {
        assert!(mathra_core::is_piecewise_str(expr), "must detect piecewise: `{expr}`");
        assert!(!is_equation_str(expr), "piecewise must not collide with equation: `{expr}`");
        assert!(!is_system_str(expr), "piecewise must not collide with system: `{expr}`");
        assert!(!is_inequality_str(expr), "piecewise must not collide with inequality: `{expr}`");
        assert!(!mathra_core::is_conditional_str(expr), "piecewise must not collide with conditional: `{expr}`");
        assert!(!mathra_core::is_proof_str(expr), "piecewise must not collide with proof: `{expr}`");
        let ms = available_methods(expr, &empty);
        assert_eq!(
            ms.first().map(|m| m.id.as_str()),
            Some("piecewise_analysis"),
            "expected piecewise_analysis for `{expr}`, got {:?}",
            ms.iter().map(|m| m.id.as_str()).collect::<Vec<_>>()
        );
    }

    assert!(
        failures.is_empty(),
        "Extended prefix anti-collision failures ({}):\n{}",
        failures.len(),
        failures.join("\n")
    );
}
