//! Mathematical Plug-Back Oracles & Global `LinearStep` Invariants.
//!
//! Independently verifies exact solver outputs by substituting solutions back into the
//! original mathematical objects (not string matching), and sweeps all solver domains +
//! all 12 Sektor Latihan generator topics to guarantee structural step invariants.

use std::collections::BTreeMap;

use mathra_core::{
    Difficulty, EquationOutcome, ExactValue, LinearStep, MethodStepsOutput, QuestionMode,
    SystemSolution, antiderivative_expr, available_methods, eval_str, generate_question,
    generate_steps_by_method, list_generator_topics, parse_expr, solve_equation_str,
    solve_inequality_str, solve_system_str,
};

fn count_unescaped_dollars(s: &str) -> usize {
    let bytes = s.as_bytes();
    let mut count = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        if bytes[i] == b'\\' && i + 1 < bytes.len() {
            i += 2;
            continue;
        }
        if bytes[i] == b'$' {
            count += 1;
        }
        i += 1;
    }
    count
}

fn assert_no_bad_tokens(s: &str, ctx: &str) {
    assert!(
        !s.contains("NaN") && !s.contains("Infinity") && !s.contains("inf_err"),
        "{ctx}: numeric poison token found in `{s}`"
    );
}

fn extract_steps(out: &MethodStepsOutput) -> (&str, &[LinearStep]) {
    match out {
        MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::IntegralVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::AlgebraVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::MatrixVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::InequalityVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::HumanVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::RadixVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::PiecewiseVisual {
            summary_latex,
            steps,
            ..
        } => (summary_latex.as_str(), steps.as_slice()),
        MethodStepsOutput::TrigVisual { steps, .. } => ("", steps.as_slice()),
        MethodStepsOutput::Porogapit { .. } | MethodStepsOutput::ColumnMul { .. } => ("", &[]),
    }
}

fn assert_global_step_invariants(out: &MethodStepsOutput, ctx: &str) {
    let (summary, steps) = extract_steps(out);
    assert_no_bad_tokens(summary, &format!("{ctx}::summary"));
    for (idx, st) in steps.iter().enumerate() {
        let sctx = format!("{ctx}::step[{idx}]");
        assert!(
            !st.description.trim().is_empty(),
            "{sctx}: description must not be empty"
        );
        assert_no_bad_tokens(&st.description, &sctx);
        assert_no_bad_tokens(&st.left_latex, &sctx);
        assert_no_bad_tokens(&st.right_latex, &sctx);
        assert_eq!(
            count_unescaped_dollars(&st.description) % 2,
            0,
            "{sctx}: unbalanced `$` in description: `{}`",
            st.description
        );
        assert!(
            st.sub_steps.len() <= 8,
            "{sctx}: sub_steps length {} exceeds max 8",
            st.sub_steps.len()
        );
        for (sidx, sub) in st.sub_steps.iter().enumerate() {
            let subctx = format!("{sctx}::sub[{sidx}]");
            assert!(
                sub.sub_steps.is_empty(),
                "{subctx}: nested sub_steps forbidden (must be 1-level flat)"
            );
            assert!(
                !sub.description.trim().is_empty(),
                "{subctx}: sub_step description must not be empty"
            );
            assert_no_bad_tokens(&sub.description, &subctx);
            assert_no_bad_tokens(&sub.left_latex, &subctx);
            assert_no_bad_tokens(&sub.right_latex, &subctx);
            assert_eq!(
                count_unescaped_dollars(&sub.description) % 2,
                0,
                "{subctx}: unbalanced `$` in sub_step description: `{}`",
                sub.description
            );
        }
    }
}

#[test]
fn oracle_plug_back_equations() {
    let env = BTreeMap::new();
    let cases = [
        ("2*x + 5 = 5*x - 4", "2*x + 5", "5*x - 4"),
        ("3*(x - 2) = 15", "3*(x - 2)", "15"),
        ("x^2 - 5*x + 6 = 0", "x^2 - 5*x + 6", "0"),
        ("2*x^2 + 5*x + 2 = 0", "2*x^2 + 5*x + 2", "0"),
        ("x^2 - 6*x + 2 = 0", "x^2 - 6*x + 2", "0"),
        ("x^2 - 4*x + 4 = 0", "x^2 - 4*x + 4", "0"),
        ("x^3 - 6*x^2 + 11*x - 6 = 0", "x^3 - 6*x^2 + 11*x - 6", "0"),
        ("2*x^3 - 3*x^2 - 8*x - 3 = 0", "2*x^3 - 3*x^2 - 8*x - 3", "0"),
        ("x^4 - 5*x^2 + 4 = 0", "x^4 - 5*x^2 + 4", "0"),
        ("x^3 - 4*x = 0", "x^3 - 4*x", "0"),
        ("x^3 - x - 2 = 0", "x^3 - x - 2", "0"),
        ("cos(x) = x", "cos(x)", "x"),
    ];

    let empty_f64 = BTreeMap::new();
    for (eq, lhs_s, rhs_s) in cases {
        let out = solve_equation_str(eq, &env)
            .unwrap_or_else(|e| panic!("equation `{eq}` failed: {e}"));
        let lhs = parse_expr(lhs_s).unwrap();
        let rhs = parse_expr(rhs_s).unwrap();
        let roots_f64: Vec<f64> = match &out {
            EquationOutcome::Linear { trace } => match &trace.solution {
                mathra_core::LinearSolution::Unique(v) => vec![v.to_f64()],
                other => panic!("expected unique linear root for `{eq}`, got {other:?}"),
            },
            EquationOutcome::Quadratic { roots, .. }
            | EquationOutcome::Polynomial { roots, .. }
            | EquationOutcome::ExactRoots { roots, .. } => {
                roots.iter().map(ExactValue::to_f64).collect()
            }
            EquationOutcome::NumericRoots { roots, .. } => roots.clone(),
            other => panic!("unexpected outcome for `{eq}`: {other:?}"),
        };
        assert!(!roots_f64.is_empty(), "expected >= 1 root for `{eq}`");
        for r in roots_f64 {
            let lv = lhs.eval_f64("x", r, &empty_f64);
            let rv = rhs.eval_f64("x", r, &empty_f64);
            let err = (lv - rv).abs();
            assert!(
                err < 1e-6,
                "plug-back failed on `{eq}` at x={r}: lhs={lv}, rhs={rv}, |err|={err}"
            );
        }
    }
}

#[test]
fn oracle_plug_back_transcendental_radical_and_periodic_trig_equations() {
    use mathra_core::{AngleUnit, with_angle_unit};

    let env = BTreeMap::new();
    let empty_f64 = BTreeMap::new();

    // 1. Exponential, logarithmic & irrational equations + explicit extraneous-root rejection
    let exact_cases: &[(&str, &str, &str, &[f64])] = &[
        ("2^(2*x - 1) = 32", "2^(2*x - 1)", "32", &[]),
        ("4^(x + 1) = 8^(x - 1)", "4^(x + 1)", "8^(x - 1)", &[]),
        ("3^(x^2 - 4) = 1", "3^(x^2 - 4)", "1", &[]),
        ("2^x = 5", "2^x", "5", &[]),
        ("2^(2*x) - 5*2^x + 4 = 0", "2^(2*x) - 5*2^x + 4", "0", &[]),
        (r"\log_{2}(x - 1) = 3", r"\log_{2}(x - 1)", "3", &[]),
        (r"\log_{2}(x + 3) = \log_{2}(2*x - 1)", r"\log_{2}(x + 3)", r"\log_{2}(2*x - 1)", &[]),
        // Extraneous root -3 MUST NOT pass!
        (r"\log_{2}(x - 1) + \log_{2}(x + 1) = 3", r"\log_{2}(x - 1) + \log_{2}(x + 1)", "3", &[-3.0]),
        (r"\log_{3}(x + 2) - \log_{3}(x - 2) = 1", r"\log_{3}(x + 2) - \log_{3}(x - 2)", "1", &[]),
        // Extraneous root -1 MUST NOT pass!
        ("sqrt(2*x + 3) = x", "sqrt(2*x + 3)", "x", &[-1.0]),
        ("sqrt(2*x + 1) = sqrt(x + 4)", "sqrt(2*x + 1)", "sqrt(x + 4)", &[]),
    ];

    for &(eq, lhs_s, rhs_s, forbidden_extraneous) in exact_cases {
        let out = solve_equation_str(eq, &env)
            .unwrap_or_else(|e| panic!("equation `{eq}` failed: {e}"));
        let EquationOutcome::ExactRoots { roots, .. } = out else {
            panic!("expected ExactRoots for `{eq}`, got {out:?}");
        };
        assert!(!roots.is_empty(), "expected >= 1 valid root for `{eq}`");
        let lhs = parse_expr(lhs_s).unwrap();
        let rhs = parse_expr(rhs_s).unwrap();
        for r in &roots {
            let rf = r.to_f64();
            let lv = lhs.eval_f64("x", rf, &empty_f64);
            let rv = rhs.eval_f64("x", rf, &empty_f64);
            assert!(
                lv.is_finite() && rv.is_finite() && (lv - rv).abs() < 1e-6,
                "plug-back failed on `{eq}` at x={rf}: lhs={lv}, rhs={rv}"
            );
            for &bad in forbidden_extraneous {
                assert!(
                    (rf - bad).abs() > 1e-6,
                    "extraneous root {bad} leaked into solution of `{eq}`!"
                );
            }
        }
    }

    // 2. Periodic trigonometric equations: plug back `x0 + k*T` for k in {-1, 0, 1} in Deg & Rad
    let deg_cases: &[(&str, &str, &str, f64)] = &[
        ("2*sin(x) - 1 = 0", "2*sin(x) - 1", "0", 360.0),
        ("sqrt(2)*cos(2*x) - 1 = 0", "sqrt(2)*cos(2*x) - 1", "0", 180.0),
        ("tan(x) = 1", "tan(x)", "1", 180.0),
        ("2*sin(x) = sqrt(3)", "2*sin(x)", "sqrt(3)", 360.0),
    ];
    with_angle_unit(AngleUnit::Deg, || {
        for &(eq, lhs_s, rhs_s, period) in deg_cases {
            let out = solve_equation_str(eq, &env).unwrap();
            let EquationOutcome::Periodic { principal_roots, .. } = out else {
                panic!("expected Periodic for `{eq}` in Deg mode, got {out:?}");
            };
            assert!(!principal_roots.is_empty());
            let lhs = parse_expr(lhs_s).unwrap();
            let rhs = parse_expr(rhs_s).unwrap();
            for r in &principal_roots {
                let x0 = r.to_f64();
                for k in [-1, 0, 1] {
                    let x = x0 + (k as f64) * period;
                    let lv = lhs.eval_f64("x", x, &empty_f64);
                    let rv = rhs.eval_f64("x", x, &empty_f64);
                    assert!(
                        (lv - rv).abs() < 1e-6,
                        "Deg periodic plug-back failed on `{eq}` at x={x} (k={k}): lhs={lv}, rhs={rv}"
                    );
                }
            }
        }
    });

    let rad_cases: &[(&str, &str, &str, f64)] = &[
        ("2*sin(x) - 1 = 0", "2*sin(x) - 1", "0", 2.0 * std::f64::consts::PI),
        ("sqrt(2)*cos(2*x) - 1 = 0", "sqrt(2)*cos(2*x) - 1", "0", std::f64::consts::PI),
        ("tan(x) = 1", "tan(x)", "1", std::f64::consts::PI),
    ];
    with_angle_unit(AngleUnit::Rad, || {
        for &(eq, lhs_s, rhs_s, period) in rad_cases {
            let out = solve_equation_str(eq, &env).unwrap();
            let EquationOutcome::Periodic { principal_roots, .. } = out else {
                panic!("expected Periodic for `{eq}` in Rad mode, got {out:?}");
            };
            assert!(!principal_roots.is_empty());
            let lhs = parse_expr(lhs_s).unwrap();
            let rhs = parse_expr(rhs_s).unwrap();
            for r in &principal_roots {
                let x0 = r.to_f64();
                for k in [-1, 0, 1] {
                    let x = x0 + (k as f64) * period;
                    let lv = lhs.eval_f64("x", x, &empty_f64);
                    let rv = rhs.eval_f64("x", x, &empty_f64);
                    assert!(
                        (lv - rv).abs() < 1e-6,
                        "Rad periodic plug-back failed on `{eq}` at x={x} (k={k}): lhs={lv}, rhs={rv}"
                    );
                }
            }
        }
    });
}

#[test]
fn oracle_plug_back_indefinite_integrals_by_central_diff() {
    let cases: &[(&str, &[f64])] = &[
        ("3*x^2 + 2*x - 5", &[-2.0, -0.5, 0.7, 1.5, 3.0]),
        ("x * (1 + x^2)^3", &[-1.5, -0.4, 0.3, 1.1, 2.0]),
        ("x * exp(3*x)", &[-1.0, -0.3, 0.2, 0.8, 1.2]),
        ("ln(2*x + 3)", &[-0.5, 0.2, 1.0, 2.5, 4.0]),
        ("1 / (3*x^2 + 2)", &[-2.0, -0.7, 0.0, 0.9, 2.1]),
        ("sin(2*x) + cos(3*x)", &[-1.2, -0.4, 0.5, 1.3, 2.2]),
    ];

    let empty_f64 = BTreeMap::new();
    let h = 1e-6;
    for &(integrand_s, pts) in cases {
        let f = parse_expr(integrand_s).unwrap();
        let big_f = antiderivative_expr(&f, "x")
            .unwrap_or_else(|| panic!("antiderivative failed for `{integrand_s}`"));
        for &x in pts {
            let num_deriv = (big_f.eval_f64("x", x + h, &empty_f64)
                - big_f.eval_f64("x", x - h, &empty_f64))
                / (2.0 * h);
            let expected = f.eval_f64("x", x, &empty_f64);
            let tol = 1e-5 * (1.0 + expected.abs());
            assert!(
                (num_deriv - expected).abs() < tol,
                "FTC plug-back failed for `{integrand_s}` at x={x}: dF/dx={num_deriv}, f(x)={expected}"
            );
        }
    }
}

#[test]
fn oracle_plug_back_matrix_inverse_and_linear_systems() {
    let env = BTreeMap::new();

    // 1. Matrix inverse: A * A^-1 == I
    for mat_str in [
        r"\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix}",
        r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}",
        r"\begin{bmatrix} 3 & -1 \\ 5 & 2 \end{bmatrix}",
    ] {
        let a = eval_str(mat_str).unwrap();
        let a_inv = a.matrix_inverse().unwrap();
        let prod = a.checked_mul(&a_inv).unwrap();
        let ExactValue::Matrix(rows) = prod else {
            panic!("expected matrix product");
        };
        let n = rows.len();
        for (r, row) in rows.iter().enumerate() {
            for (c, cell) in row.iter().enumerate() {
                let target = if r == c { 1.0 } else { 0.0 };
                assert!(
                    (cell.to_f64() - target).abs() < 1e-9,
                    "A * A^-1 != I on `{mat_str}` at ({r},{c}): got {}",
                    cell.to_f64()
                );
            }
        }
        assert!(n >= 2);
    }

    // 2. SPLDV & SPLTV plug-back into every original equation
    let sys_cases: &[(&str, &[(&str, &str)])] = &[
        (
            "2*x + 3*y = 12 ; x - y = 1",
            &[("2*x + 3*y", "12"), ("x - y", "1")],
        ),
        (
            "3*x - 2*y = 5 ; 2*x + 5*y = 16",
            &[("3*x - 2*y", "5"), ("2*x + 5*y", "16")],
        ),
        (
            "x + y + z = 6 ; 2*x - y + z = 3 ; x + 2*y - z = 2",
            &[
                ("x + y + z", "6"),
                ("2*x - y + z", "3"),
                ("x + 2*y - z", "2"),
            ],
        ),
    ];

    for &(sys_str, eqs) in sys_cases {
        let sol = solve_system_str(sys_str, &env).unwrap();
        let SystemSolution::Unique(bindings) = sol else {
            panic!("expected unique solution for `{sys_str}`, got {sol:?}");
        };
        let mut sol_env = BTreeMap::new();
        for (v, val) in bindings {
            sol_env.insert(v, val);
        }
        for &(lhs_s, rhs_s) in eqs {
            let lv = parse_expr(lhs_s).unwrap().eval(&sol_env).unwrap().to_f64();
            let rv = parse_expr(rhs_s).unwrap().eval(&sol_env).unwrap().to_f64();
            assert!(
                (lv - rv).abs() < 1e-9,
                "system plug-back failed for `{sys_str}` on `{lhs_s} = {rhs_s}`: {lv} != {rv}"
            );
        }
    }
}

#[test]
fn oracle_plug_back_inequalities() {
    let env = BTreeMap::new();
    let empty_f64 = BTreeMap::new();
    // (input, lhs - rhs expression, op_holds(f64)->bool, expected_inside_pts, expected_outside_pts)
    let cases: &[(&str, &str, fn(f64) -> bool, &[f64], &[f64])] = &[
        ("2*x - 4 > 6", "2*x - 10", |v| v > 1e-9, &[6.0, 10.0], &[4.0, 5.0, -2.0]),
        ("-3*x + 6 >= 0", "-3*x + 6", |v| v >= -1e-9, &[-5.0, 0.0, 2.0], &[2.5, 10.0]),
        ("x^2 - 5*x + 6 <= 0", "x^2 - 5*x + 6", |v| v <= 1e-9, &[2.0, 2.5, 3.0], &[0.0, 1.5, 4.0]),
        ("x^2 - 4*x + 4 > 0", "x^2 - 4*x + 4", |v| v > 1e-9, &[0.0, 1.0, 3.0, 5.0], &[2.0]),
        ("x^2 + 2*x + 5 > 0", "x^2 + 2*x + 5", |v| v > 1e-9, &[-10.0, -1.0, 0.0, 5.0], &[]),
        // Rational inequalities (denominator pole MUST NEVER be included even for <= / >=!)
        ("(x - 2)/(x + 1) <= 0", "(x - 2)/(x + 1)", |v| v.is_finite() && v <= 1e-9, &[0.0, 1.0, 2.0], &[-3.0, -1.0, 3.0]),
        ("(x + 2)/(x - 1) >= 2", "(x + 2)/(x - 1) - 2", |v| v.is_finite() && v >= -1e-9, &[2.0, 3.0, 4.0], &[-2.0, 0.0, 1.0, 5.0]),
        ("(x^2 - 4)/(x - 1) <= 0", "(x^2 - 4)/(x - 1)", |v| v.is_finite() && v <= 1e-9, &[-5.0, -2.0, 1.5, 2.0], &[-1.0, 0.0, 1.0, 3.0]),
    ];

    for &(input, diff_s, holds, inside_pts, outside_pts) in cases {
        let sol = solve_inequality_str(input, &env)
            .unwrap_or_else(|e| panic!("inequality `{input}` failed: {e}"));
        let diff_ast = parse_expr(diff_s).unwrap();
        let vis = sol
            .visual
            .as_ref()
            .unwrap_or_else(|| panic!("expected visual trace for `{input}`"));
        let pts = &vis.points;
        let regs = &vis.regions;
        assert_eq!(
            regs.len(),
            pts.len() + 1,
            "inequality `{input}` must partition number line into points.len()+1 regions"
        );
        let point_in_solution = |x: f64| -> bool {
            for p in pts {
                if (x - p.value).abs() < 1e-9 {
                    return p.closed;
                }
            }
            // Locate interval index among sorted boundary points
            let mut idx = 0usize;
            while idx < pts.len() && x > pts[idx].value {
                idx += 1;
            }
            regs.get(idx).is_some_and(|r| r.shaded)
        };
        for &x in inside_pts {
            let v = diff_ast.eval_f64("x", x, &empty_f64);
            assert!(holds(v), "test sanity: x={x} should satisfy `{input}`");
            assert!(
                point_in_solution(x),
                "inequality `{input}` missed valid solution point x={x} (visual={:?})",
                sol.visual
            );
        }
        for &x in outside_pts {
            let v = diff_ast.eval_f64("x", x, &empty_f64);
            assert!(!holds(v), "test sanity: x={x} should violate `{input}`");
            assert!(
                !point_in_solution(x),
                "inequality `{input}` falsely included invalid point x={x} (visual={:?})",
                sol.visual
            );
        }
    }

    // Chained inequalities plug-back oracle (including negative coefficient flip)
    let chained_cases: &[(&str, &[f64], &[f64])] = &[
        // 1 < 2x - 3 <= 7  =>  2 < x <= 5
        ("1 < 2*x - 3 <= 7", &[2.5, 3.0, 5.0], &[1.0, 2.0, 5.5, 8.0]),
        // -5 <= -2x + 1 < 9  =>  -4 < x <= 3
        ("-5 <= -2*x + 1 < 9", &[-3.5, 0.0, 3.0], &[-5.0, -4.0, 3.5, 6.0]),
    ];
    for &(input, inside_pts, outside_pts) in chained_cases {
        let sol = solve_inequality_str(input, &env)
            .unwrap_or_else(|e| panic!("chained inequality `{input}` failed: {e}"));
        let vis = sol.visual.as_ref().expect("chained visual trace");
        let pts = &vis.points;
        let regs = &vis.regions;
        let point_in_solution = |x: f64| -> bool {
            for p in pts {
                if (x - p.value).abs() < 1e-9 {
                    return p.closed;
                }
            }
            let mut idx = 0usize;
            while idx < pts.len() && x > pts[idx].value {
                idx += 1;
            }
            regs.get(idx).is_some_and(|r| r.shaded)
        };
        for &x in inside_pts {
            assert!(point_in_solution(x), "chained `{input}` missed valid x={x}");
        }
        for &x in outside_pts {
            assert!(!point_in_solution(x), "chained `{input}` falsely included x={x}");
        }
    }
}

#[test]
fn global_linear_step_invariants_across_all_domains_and_20_practice_topics() {
    let env = BTreeMap::new();

    // 1. Wide solver corpus covering Waves 1-5 & all core domains
    let corpus = [
        "5/6 + 3/4 + 18/24",
        "8^9",
        "18 / 24",
        "2*x + 5 = 5*x - 4",
        "2*x^2 + 5*x + 2 = 0",
        "x^2 - 6*x + 2 = 0",
        "2^(2*x - 1) = 32",
        "4^(x + 1) = 8^(x - 1)",
        "2^(2*x) - 5*2^x + 4 = 0",
        "2^x = -4",
        r"\log_{2}(x - 1) + \log_{2}(x + 1) = 3",
        r"\log_{3}(x + 2) - \log_{3}(x - 2) = 1",
        "sqrt(2*x + 3) = x",
        "sqrt(x + 2) = -3",
        "2*sin(x) - 1 = 0",
        "sqrt(2)*cos(2*x) - 1 = 0",
        "sin(x) = 2",
        "geometri(12, 1/2, inf)",
        "geometri(2, 3, inf)",
        "2*x + 3*y = 12 ; x - y = 1",
        "x + y + z = 6 ; 2*x - y + z = 3 ; x + 2*y - z = 2",
        r"\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix}",
        r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}",
        r"det(\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix})",
        r"\begin{bmatrix} 4 & 2 \\ 1 & 3 \end{bmatrix}",
        r"\begin{bmatrix} 2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2 \end{bmatrix}",
        "x^2 - 5*x + 6 <= 0",
        "2*x - 4 > 6",
        "1 < 2*x - 3 <= 7",
        "-5 <= -2*x + 1 < 9",
        "(x - 2)/(x + 1) <= 0",
        "(x + 2)/(x - 1) >= 2",
        "(x^2 - 4)/(x - 1) <= 0",
        "x^3 - 6*x^2 + 11*x - 6 = 0",
        "2*x^3 - 3*x^2 - 8*x - 3 = 0",
        "x^4 - 5*x^2 + 4 = 0",
        r"\frac{d}{dx}(\frac{x^2 - 4}{x - 2})",
        "x^3 - 3*x^2 + 2",
        r"\int_{0}^{2} x*(1 + x^2)^3 dx",
        r"\int x*exp(3*x) dx",
        r"\int ln(2*x + 3) dx",
        r"\int \frac{6*x}{3*x^2 + 2} dx",
        r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}",
        r"\lim_{x \to \infty} \frac{3*x^2 + 1}{x^2 - 4}",
        "y' = -y",
        "cos(x) = x",
        "egcd(240, 46)",
        "sqrt(72)",
        "2^2 * 2^3",
        "log(4) + log(25)",
        "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
        "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
        "proglin(maks, x + y, x + y >= 6 ; x >= 0 ; y >= 0)",
        "proglin(maks, 3x + 4y, x + y <= 2 ; x + y >= 5)",
        "proglin(maks, 2x + 2y, x + y <= 8 ; x >= 0 ; y >= 0)",
        "komposisi(2*x + 3, x^2 - 1)",
        "invers((2*x + 1)/(x - 3))",
        "kompleks((3 + 4*i)/(1 - 2*i))",
        "binomial(5, 2, 0.4)",
        "bayes(0.02, 0.95, 0.05)",
        // v0.3.0 Tahap 3: Conic sections, partial derivatives, and gradients
        "x^2 + y^2 - 4*x + 6*y - 12 = 0",
        "9*x^2 + 4*y^2 - 36*x + 8*y + 4 = 0",
        "x^2 - y^2 = 4",
        "y^2 - 4*y - 8*x + 12 = 0",
        "x^2 - 6*x - 4*y + 5 = 0",
        "x^2 + y^2 = 0",
        "x^2 + y^2 = -9",
        r"\frac{\partial}{\partial x}(x^2*y + sin(x*y))",
        "partial(x^2*y + y^3, y)",
        r"\nabla(x^2*y + y^3)",
        "grad(x^2 + y^2 + z^2)",
        // v0.3.0 Tahap 4: Partial fractions & one-sided limits
        r"\int \frac{1}{x^2 - 1} dx",
        r"\int \frac{2*x + 3}{x^2 - x - 2} dx",
        r"\int \frac{3*x + 5}{(x + 1)^2} dx",
        r"\int \frac{x^2 + 1}{x^2 - 1} dx",
        r"\int_{2}^{4} \frac{1}{x^2 - 1} dx",
        r"\lim_{x \to 2^{+}} \frac{1}{x - 2}",
        r"\lim_{x \to 2^{-}} \frac{1}{x - 2}",
        r"\lim_{x \to 2^{-}} \frac{1}{(x - 2)^2}",
        r"\lim_{x \to 3^{+}} \frac{|x - 3|}{x - 3}",
        r"\lim_{x \to 3^{-}} \frac{|x - 3|}{x - 3}",
        r"\lim_{x \to 0^{+}} \sqrt{x}",
        r"\lim_{x \to 0^{+}} \ln(x)",
    ];

    let mut checked_methods = 0usize;
    for expr in corpus {
        let methods = available_methods(expr, &env);
        assert!(!methods.is_empty(), "expected >= 1 method for `{expr}`");
        for m in methods {
            let out = generate_steps_by_method(expr, &m.id, &env)
                .unwrap_or_else(|e| panic!("method `{}` failed on `{expr}`: {e}", m.id));
            assert_global_step_invariants(&out, &format!("{expr}::{}", m.id));
            checked_methods += 1;
        }
    }
    assert!(checked_methods >= 50, "expected >= 50 solver invocations, got {checked_methods}");

    // 2. All 20 Sektor Latihan topics x 3 difficulties x 3 deterministic seeds -> board_expression steps
    let topics = list_generator_topics();
    assert_eq!(topics.len(), 20);
    for topic in &topics {
        for diff in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for seed in [101u64, 2026u64, 99991u64] {
                let q = generate_question(
                    &topic.topic_id,
                    diff,
                    QuestionMode::MultipleChoice,
                    seed,
                    4,
                )
                .unwrap_or_else(|e| {
                    panic!("gen {} {:?} seed {seed} failed: {e}", topic.topic_id, diff)
                });
                assert!(!q.prompt_text.trim().is_empty());
                assert!(!q.prompt_latex.trim().is_empty());
                assert_no_bad_tokens(&q.prompt_latex, &topic.topic_id);
                assert_eq!(q.options.len(), 4);
                for opt in &q.options {
                    assert_no_bad_tokens(&opt.display_latex, &topic.topic_id);
                }
                let methods = available_methods(&q.board_expression, &env);
                if let Some(first) = methods.first() {
                    if let Ok(out) = generate_steps_by_method(&q.board_expression, &first.id, &env) {
                        assert_global_step_invariants(
                            &out,
                            &format!("practice::{}::seed={seed}::{}", topic.topic_id, first.id),
                        );
                    }
                }
            }
        }
    }
}

#[test]
fn oracle_conic_sections_geometric_and_algebraic_invariants() {
    let dist = |p: (f64, f64), q: (f64, f64)| -> f64 { (p.0 - q.0).hypot(p.1 - q.1) };
    let eval_gen = |c: [f64; 5], x: f64, y: f64| -> f64 {
        c[0] * x * x + c[1] * y * y + c[2] * x + c[3] * y + c[4]
    };

    // 1. Circle: x^2 + y^2 - 4x + 6y - 12 = 0 -> center (2, -3), r = 5
    let circ = mathra_core::analyze_conic_str("x^2 + y^2 - 4*x + 6*y - 12 = 0").unwrap();
    assert_eq!(circ.kind, mathra_core::ConicKind::Circle);
    let r = circ.radius.unwrap();
    let (h, k) = circ.center;
    for angle in [0.0_f64, 0.7, 1.9, 3.3, 5.1] {
        let px = h + r * angle.cos();
        let py = k + r * angle.sin();
        assert!((dist((px, py), (h, k)) - r).abs() < 1e-6);
        assert!(eval_gen(circ.general_coeffs, px, py).abs() < 1e-6);
    }

    // 2. Ellipse: 9x^2 + 4y^2 - 36x + 8y + 4 = 0 -> center (2, -1), a = 3 (vertical), b = 2
    let ell = mathra_core::analyze_conic_str("9*x^2 + 4*y^2 - 36*x + 8*y + 4 = 0").unwrap();
    assert_eq!(ell.kind, mathra_core::ConicKind::Ellipse);
    let (eh, ek) = ell.center;
    let ea = ell.semi_major.unwrap();
    let eb = ell.semi_minor.unwrap();
    let (f1, f2) = (ell.foci[0], ell.foci[1]);
    for theta in [0.0_f64, 0.5, 1.4, 2.7, 4.2] {
        let (px, py) = if ell.horizontal_axis {
            (eh + ea * theta.cos(), ek + eb * theta.sin())
        } else {
            (eh + eb * theta.cos(), ek + ea * theta.sin())
        };
        assert!(eval_gen(ell.general_coeffs, px, py).abs() < 1e-6);
        let sum_d = dist((px, py), f1) + dist((px, py), f2);
        assert!(
            (sum_d - 2.0 * ea).abs() < 1e-6,
            "ellipse focal sum law failed: {sum_d} != {}",
            2.0 * ea
        );
    }

    // 3. Hyperbola: 4(x - 1)^2 - 9(y + 2)^2 = 36 -> center (1, -2), a = 3, b = 2
    let hyp = mathra_core::analyze_conic_str("4*(x - 1)^2 - 9*(y + 2)^2 = 36").unwrap();
    assert_eq!(hyp.kind, mathra_core::ConicKind::Hyperbola);
    let (hh, hk) = hyp.center;
    let ha = hyp.semi_major.unwrap();
    let hb = hyp.semi_minor.unwrap();
    let (hf1, hf2) = (hyp.foci[0], hyp.foci[1]);
    for &t in &[-1.2_f64, -0.4, 0.0, 0.5, 1.1] {
        for &branch in &[-1.0_f64, 1.0_f64] {
            let px = hh + branch * ha * t.cosh();
            let py = hk + hb * t.sinh();
            assert!(eval_gen(hyp.general_coeffs, px, py).abs() < 1e-6);
            let diff_d = (dist((px, py), hf1) - dist((px, py), hf2)).abs();
            assert!(
                (diff_d - 2.0 * ha).abs() < 1e-6,
                "hyperbola focal diff law failed: {diff_d} != {}",
                2.0 * ha
            );
        }
    }

    // 4. Parabola horizontal & vertical: d(P, Focus) == d(P, Directrix)
    let ph = mathra_core::analyze_conic_str("y^2 - 4*y - 8*x + 12 = 0").unwrap();
    assert_eq!(ph.kind, mathra_core::ConicKind::Parabola);
    let (ph_vx, ph_vy) = ph.center;
    let ph_f = ph.foci[0];
    let ('x', ph_dx) = ph.directrix.unwrap() else {
        panic!("expected x= directrix");
    };
    let ph_p = ph_f.0 - ph_vx;
    for &dy in &[-4.0_f64, -2.0, 0.0, 1.5, 3.0] {
        let py = ph_vy + dy;
        let px = ph_vx + (dy * dy) / (4.0 * ph_p);
        assert!(eval_gen(ph.general_coeffs, px, py).abs() < 1e-6);
        assert!((dist((px, py), ph_f) - (px - ph_dx).abs()).abs() < 1e-6);
    }

    let pv = mathra_core::analyze_conic_str("x^2 - 6*x - 4*y + 5 = 0").unwrap();
    assert_eq!(pv.kind, mathra_core::ConicKind::Parabola);
    let (pv_vx, pv_vy) = pv.center;
    let pv_f = pv.foci[0];
    let ('y', pv_dy) = pv.directrix.unwrap() else {
        panic!("expected y= directrix");
    };
    let pv_p = pv_f.1 - pv_vy;
    for &dx in &[-3.0_f64, -1.0, 0.0, 2.0, 4.0] {
        let px = pv_vx + dx;
        let py = pv_vy + (dx * dx) / (4.0 * pv_p);
        assert!(eval_gen(pv.general_coeffs, px, py).abs() < 1e-6);
        assert!((dist((px, py), pv_f) - (py - pv_dy).abs()).abs() < 1e-6);
    }
}

#[test]
fn oracle_partial_derivatives_and_gradient_2d_3d_central_diff() {
    let h = 1e-6_f64;

    // 1. 2D partial derivatives & gradient
    let cases_2d = [
        "x^2*y + sin(x*y)",
        "x^3*y^2 - 2*x*y + y^4",
        "exp(x*y) + ln(x^2 + y^2 + 1)",
    ];
    for body in cases_2d {
        let (ast, comps) = mathra_core::compute_gradient_components(body).unwrap();
        assert_eq!(comps.len(), 2);
        for &(x0, y0) in &[(1.2_f64, 0.7_f64), (-0.8, 1.5), (2.1, -0.4)] {
            let mut env = BTreeMap::new();
            env.insert("x".into(), x0);
            env.insert("y".into(), y0);

            // Check df/dx
            let sym_dx = comps[0].1.eval_f64("x", x0, &env);
            let num_dx = (ast.eval_f64("x", x0 + h, &env) - ast.eval_f64("x", x0 - h, &env)) / (2.0 * h);
            assert!(
                (sym_dx - num_dx).abs() < 1e-5,
                "df/dx mismatch on `{body}` at ({x0},{y0}): sym={sym_dx}, num={num_dx}"
            );

            // Check df/dy
            let sym_dy = comps[1].1.eval_f64("y", y0, &env);
            let num_dy = (ast.eval_f64("y", y0 + h, &env) - ast.eval_f64("y", y0 - h, &env)) / (2.0 * h);
            assert!(
                (sym_dy - num_dy).abs() < 1e-5,
                "df/dy mismatch on `{body}` at ({x0},{y0}): sym={sym_dy}, num={num_dy}"
            );
        }
    }

    // 2. 3D gradient: grad(x^2*y + y*z^2 + cos(x*z))
    let body_3d = "x^2*y + y*z^2 + cos(x*z)";
    let (ast3, comps3) = mathra_core::compute_gradient_components(body_3d).unwrap();
    assert_eq!(
        comps3.iter().map(|(v, _)| v.as_str()).collect::<Vec<_>>(),
        vec!["x", "y", "z"]
    );
    let mut env3 = BTreeMap::new();
    env3.insert("x".into(), 1.1);
    env3.insert("y".into(), -0.6);
    env3.insert("z".into(), 0.9);
    for (v, d_expr) in &comps3 {
        let v0 = env3[v];
        let sym = d_expr.eval_f64(v, v0, &env3);
        let num = (ast3.eval_f64(v, v0 + h, &env3) - ast3.eval_f64(v, v0 - h, &env3)) / (2.0 * h);
        assert!(
            (sym - num).abs() < 1e-5,
            "3D gradient d/d{v} mismatch: sym={sym}, num={num}"
        );
    }
}

#[test]
fn oracle_partial_fractions_antiderivative_and_definite_gk15() {
    let empty_f64 = BTreeMap::new();
    let empty_exact = BTreeMap::new();
    let h = 1e-6_f64;

    // 1. Indefinite partial fraction cases: distinct linear (2 & 3 factors), non-monic,
    //    repeated linear, and improper rational -> central-diff dF/dx == f(x) (< 1e-5).
    let cases: &[(&str, &[f64])] = &[
        ("1/(x^2 - 1)", &[1.7, 2.5, -2.3]),
        ("(2*x + 3)/(x^2 - x - 2)", &[0.3, 2.7, -1.8]),
        ("(5*x - 1)/((x - 1)*(x + 2))", &[0.2, 1.9, -2.6]),
        ("1/((2*x - 1)*(x + 1))", &[0.1, 1.4, -1.7]),
        ("(3*x + 5)/(x + 1)^2", &[0.5, 2.2, -2.4]),
        ("(x^2 + 1)/(x^2 - 1)", &[1.6, 2.8, -2.1]),
        ("(2*x + 1)/((x - 1)*(x + 1)*(x - 2))", &[0.3, 1.4, 2.7]),
    ];

    for &(integrand_str, xs) in cases {
        let f_ast = parse_expr(integrand_str).expect("parse integrand");
        let anti = mathra_core::antiderivative_expr(&f_ast, "x")
            .unwrap_or_else(|| panic!("partial fractions failed on `{integrand_str}`"));

        for &x0 in xs {
            let fx = f_ast.eval_f64("x", x0, &empty_f64);
            let num_df =
                (anti.eval_f64("x", x0 + h, &empty_f64) - anti.eval_f64("x", x0 - h, &empty_f64))
                    / (2.0 * h);
            assert!(
                (num_df - fx).abs() < 1e-5 * (1.0 + fx.abs()),
                "partial fractions dF/dx mismatch on `{integrand_str}` at x={x0}: num_df={num_df}, fx={fx}"
            );
        }

        // Verify step generation attaches `sub_steps` (`Dari mana?`) for partial fractions.
        let steps_out = mathra_core::generate_indefinite_integral_steps(integrand_str, "x")
            .unwrap_or_else(|e| panic!("indef steps failed on `{integrand_str}`: {e}"));
        assert_global_step_invariants(&steps_out, integrand_str);
    }

    // 2. Definite integral partial fractions must agree with Gauss-Kronrod 15 quadrature (< 1e-6).
    for &(query, body, a, b) in &[
        (r"\int_{2}^{4} \frac{1}{x^2 - 1} dx", "1/(x^2 - 1)", 2.0_f64, 4.0_f64),
        (r"\int_{3}^{5} \frac{2*x + 3}{x^2 - x - 2} dx", "(2*x + 3)/(x^2 - x - 2)", 3.0, 5.0),
        (r"\int_{0}^{2} \frac{3*x + 5}{(x + 1)^2} dx", "(3*x + 5)/(x + 1)^2", 0.0, 2.0),
    ] {
        let exact_res = mathra_core::eval_calculus_str(query, &empty_exact)
            .unwrap_or_else(|e| panic!("definite PF eval failed on `{query}`: {e}"));
        let exact_val: f64 = mathra_core::eval_str(&exact_res.plain_expr)
            .expect("eval definite PF result")
            .to_f64();
        let f_ast = parse_expr(body).unwrap();
        let gk = mathra_core::integrate_gauss_kronrod_f64(&f_ast, "x", a, b, &empty_f64).unwrap();
        assert!(
            (exact_val - gk).abs() < 1e-6,
            "definite PF vs GK15 mismatch on `{query}`: exact={exact_val}, gk={gk}"
        );
    }
}

#[test]
fn oracle_one_sided_limits_numeric_probes_and_domain_guards() {
    let env = BTreeMap::new();
    let empty_f64 = BTreeMap::new();

    // 1. Finite one-sided limits: exact result matches numeric probe at a ± 1e-6.
    for &(query, body, a, side, expected_f64) in &[
        (r"\lim_{x \to 3^{+}} \frac{|x - 3|}{x - 3}", "abs(x - 3)/(x - 3)", 3.0_f64, 1.0_f64, 1.0_f64),
        (r"\lim_{x \to 3^{-}} \frac{|x - 3|}{x - 3}", "abs(x - 3)/(x - 3)", 3.0, -1.0, -1.0),
        ("lim_{x -> 3-} |x - 3|/(x - 3)", "abs(x - 3)/(x - 3)", 3.0, -1.0, -1.0),
        ("limit(|x - 3|/(x - 3), x, 3+)", "abs(x - 3)/(x - 3)", 3.0, 1.0, 1.0),
        (r"\lim_{x \to 0^{+}} \sqrt{x}", "sqrt(x)", 0.0, 1.0, 0.0),
        (r"\lim_{x \to -2} (x^2 + 1)", "x^2 + 1", -2.0, 1.0, 5.0),
    ] {
        let res = mathra_core::eval_calculus_str(query, &env)
            .unwrap_or_else(|e| panic!("limit failed on `{query}`: {e}"));
        let val = mathra_core::eval_str(&res.plain_expr).unwrap().to_f64();
        assert!(
            (val - expected_f64).abs() < 1e-6,
            "limit mismatch on `{query}`: got {val}, expected {expected_f64}"
        );
        let ast = parse_expr(body).unwrap();
        let probe = ast.eval_f64("x", a + side * 1e-6, &empty_f64);
        assert!(
            (probe - expected_f64).abs() < 1e-2,
            "numeric probe mismatch on `{query}`: probe={probe}, expected={expected_f64}"
        );
    }

    // 2. Vertical asymptotes & log domain boundary: exact ±∞ matches sign of numeric probe at a ± 1e-6.
    for &(query, body, a, side, expected_latex, expected_sign) in &[
        (r"\lim_{x \to 2^{+}} \frac{1}{x - 2}", "1/(x - 2)", 2.0_f64, 1.0_f64, r"+\infty", 1.0_f64),
        (r"\lim_{x \to 2^{-}} \frac{1}{x - 2}", "1/(x - 2)", 2.0, -1.0, r"-\infty", -1.0),
        ("lim_{x -> 2+} 1/(x - 2)", "1/(x - 2)", 2.0, 1.0, r"+\infty", 1.0),
        ("limit(1/(x - 2), x, 2-)", "1/(x - 2)", 2.0, -1.0, r"-\infty", -1.0),
        (r"\lim_{x \to 2^{-}} \frac{1}{(x - 2)^2}", "1/(x - 2)^2", 2.0, -1.0, r"+\infty", 1.0),
        (r"\lim_{x \to 0^{+}} \ln(x)", "ln(x)", 0.0, 1.0, r"-\infty", -1.0),
    ] {
        let res = mathra_core::eval_calculus_str(query, &env)
            .unwrap_or_else(|e| panic!("infinite one-sided limit failed on `{query}`: {e}"));
        assert_eq!(res.latex, expected_latex, "wrong infinity sign on `{query}`");
        let ast = parse_expr(body).unwrap();
        let probe = ast.eval_f64("x", a + side * 1e-6, &empty_f64);
        assert!(
            probe.is_finite() && probe * expected_sign > 10.0,
            "probe sign mismatch on `{query}`: probe={probe}"
        );
    }

    // 3. Out-of-real-domain approaches MUST return clean Err (0 panic, 0 NaN).
    assert!(mathra_core::eval_calculus_str(r"\lim_{x \to 0^{-}} \sqrt{x}", &env).is_err());
    assert!(mathra_core::eval_calculus_str(r"\lim_{x \to 0^{-}} \ln(x)", &env).is_err());
    assert!(mathra_core::eval_calculus_str(r"\lim_{x \to +} \frac{1}{x}", &env).is_err());
}

#[test]
fn oracle_conditional_jika_and_ellipsis_series_exact_invariants() {
    let env = BTreeMap::new();

    // 1. Reciprocal identities: Path A fast answer MUST match exact quadratic root substitution!
    for (expr, expected) in [
        ("jika(x + 1/x = 4, x^2 + 1/x^2)", 14i64),
        ("jika(x - 1/x = 3, x^2 + 1/x^2)", 11),
        ("jika(x + 1/x = 5, x^3 + 1/x^3)", 110),
        ("jika(x - 1/x = 2, x^3 - 1/x^3)", 14),
        ("jika(x + 1/x = 3, x^4 + 1/x^4)", 47),
    ] {
        let fast = mathra_core::eval_conditional_with_method(expr, "cond_identity", &env).unwrap();
        let verify = mathra_core::eval_conditional_with_method(expr, "cond_reciprocal_verify", &env).unwrap();
        assert_eq!(fast.answer_values, vec![ExactValue::from_int(expected)], "fast mismatch on `{expr}`");
        assert_eq!(verify.answer_values, fast.answer_values, "root verification disagrees with identity on `{expr}`");
    }

    // 2. Multi-branch chained substitution & domain filter invariants
    let v1 = mathra_core::eval_conditional_str("jika(x^2 + x^2 = 50 ; a^2 * x = 45, x - a)", &env).unwrap();
    let mut v1_nums: Vec<i64> = v1.answer_values.iter().map(|v| v.to_f64().round() as i64).collect();
    v1_nums.sort();
    assert_eq!(v1_nums, vec![2, 8]);

    let v2 = mathra_core::eval_conditional_str("jika(m^2 = 64 ; m + m*n = 64, n^2)", &env).unwrap();
    let mut v2_nums: Vec<i64> = v2.answer_values.iter().map(|v| v.to_f64().round() as i64).collect();
    v2_nums.sort();
    assert_eq!(v2_nums, vec![49, 81]);

    let v2_pos = mathra_core::eval_conditional_str("jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)", &env).unwrap();
    assert_eq!(v2_pos.answer_values, vec![ExactValue::from_int(49)]);

    // 3. Ellipsis series vs brute-force exact summation oracle
    let gauss = mathra_core::eval_ellipsis_series_str("2018 + 2019 + 2020 + ... + 2048", &env).unwrap();
    let brute_gauss: i64 = (2018..=2048).sum();
    assert_eq!(gauss.answer, ExactValue::from_int(brute_gauss));

    let geom = mathra_core::eval_ellipsis_series_str("2 + 4 + 8 + ... + 1024", &env).unwrap();
    let brute_geom: i64 = (1..=10).map(|k| 1i64 << k).sum();
    assert_eq!(geom.answer, ExactValue::from_int(brute_geom));

    let tele = mathra_core::eval_ellipsis_series_str("1/(1*2) + 1/(2*3) + ... + 1/(99*100)", &env).unwrap();
    let mut brute_tele = ExactValue::zero();
    for k in 1i64..=99 {
        let term = ExactValue::from_ratio(1, k * (k + 1)).unwrap();
        brute_tele = brute_tele.checked_add(&term).unwrap();
    }
    assert_eq!(tele.answer, brute_tele);
}

#[test]
fn oracle_shortcuts_match_standard_exact_eval_and_anti_oom() {
    let env = BTreeMap::new();

    // 1. All integer/rational shortcuts must agree bit-for-bit with `eval_str`.
    for expr in [
        "3^8 + 3^8 + 3^8",
        "2^10 + 2^8",
        "15^2 - 14^2",
        "2026^2 - 2025^2",
        "2026 * 2024 - 2025^2",
        "47^2 + 2*47*3 + 3^2",
        "37 * 64 + 37 * 36",
        "68 * 11",
        "35^2",
        "43 * 47",
        "48 * 52",
        "97 * 96",
        "104 * 106",
        "47 * 99",
        "10000 - 3478",
        "84 * 25",
        "360 / 5",
        "37.5% * 64",
        "16% * 25",
        "sqrt(2916)",
        "cbrt(17576)",
    ] {
        let methods = mathra_core::methods::available_methods(expr, &env);
        let first = methods
            .first()
            .unwrap_or_else(|| panic!("no methods for `{expr}`"));
        assert!(
            mathra_core::is_shortcut_method_id(&first.id),
            "expected shortcut first for `{expr}`, got {}",
            first.id
        );
        let out = mathra_core::methods::generate_steps_by_method(expr, &first.id, &env)
            .unwrap_or_else(|e| panic!("shortcut `{}` failed on `{expr}`: {e}", first.id));
        let mathra_core::methods::MethodStepsOutput::StepsList { summary_latex, .. } = out else {
            panic!("expected StepsList for `{expr}`");
        };
        let clean_ans = summary_latex
            .rsplit('=')
            .next()
            .unwrap_or(&summary_latex)
            .trim();
        let sc_val = eval_str(clean_ans)
            .unwrap_or_else(|e| panic!("shortcut summary `{clean_ans}` failed eval on `{expr}`: {e}"));
        let std_val = eval_str(expr).unwrap();
        assert_eq!(sc_val, std_val, "shortcut oracle mismatch on `{expr}`");
    }

    // 2. Huge exponent anti-OOM shortcut (`2^200 + 2^200` -> `2^{201}`).
    let big_methods = mathra_core::methods::available_methods("2^200 + 2^200", &env);
    assert_eq!(big_methods[0].id, "shortcut_exp_same_base");
    let big_out =
        mathra_core::methods::generate_steps_by_method("2^200 + 2^200", "shortcut_exp_same_base", &env)
            .unwrap();
    let mathra_core::methods::MethodStepsOutput::StepsList { summary_latex, .. } = big_out else {
        panic!("expected StepsList for 2^200 + 2^200");
    };
    assert_eq!(summary_latex, "2^{201}");
    assert_eq!(eval_str("2^200 + 2^200").unwrap(), eval_str("2^201").unwrap());

    // 3. Nested double radicals numerically agree with `eval_str` to < 1e-12.
    for expr in [
        "sqrt(7 + 2*sqrt(10))",
        "sqrt(7 - sqrt(40))",
        "sqrt(6 + 2*sqrt(8))",
    ] {
        let methods = mathra_core::methods::available_methods(expr, &env);
        assert_eq!(methods[0].id, "shortcut_nested_radical");
        let out = mathra_core::methods::generate_steps_by_method(
            expr,
            "shortcut_nested_radical",
            &env,
        )
        .unwrap();
        let mathra_core::methods::MethodStepsOutput::StepsList { summary_latex, .. } = out else {
            panic!("expected StepsList for `{expr}`");
        };
        let sc_f = eval_str(&summary_latex).unwrap().to_f64();
        let std_f = eval_str(expr).unwrap().to_f64();
        assert!(
            (sc_f - std_f).abs() < 1e-12,
            "nested radical oracle mismatch on `{expr}`: {sc_f} vs {std_f}"
        );
    }
}

#[test]
fn oracle_v031_hardening_shortcuts_format_guard_approx_branch_and_ellipsis() {
    let env = BTreeMap::new();

    // 1. Every shortcut `summary_latex` MUST be a pure value (never contains `=`) and match exact eval.
    for expr in [
        "3^8 + 3^8 + 3^8",
        "2^10 + 2^8",
        "2^8 - 2^10",
        "14^2 - 15^2",
        "2025^2 - 2026 * 2024",
        "41 * 49",
        "10000 - 3470",
        "10000 - 45",
        "104 * 96",
        "88 * 88",
        "997 * 1004",
        "99 * 11",
        "995 * 11",
        "37.5% * 64",
        "16% * 25",
        "16% * 75",
        "sqrt(2025)",
        "sqrt(1156)",
        "sqrt(1296)",
        "cbrt(-17576)",
    ] {
        let methods = mathra_core::methods::available_methods(expr, &env);
        let shortcut_ids: Vec<&str> = methods
            .iter()
            .filter(|m| mathra_core::is_shortcut_method_id(&m.id))
            .map(|m| m.id.as_str())
            .collect();
        assert!(!shortcut_ids.is_empty(), "expected >= 1 shortcut for `{expr}`");
        let std_val = eval_str(expr).unwrap();
        for sid in shortcut_ids {
            let out = mathra_core::methods::generate_steps_by_method(expr, sid, &env).unwrap();
            let mathra_core::methods::MethodStepsOutput::StepsList { summary_latex, .. } = out else {
                panic!("expected StepsList for `{expr}` ({sid})");
            };
            assert!(
                !summary_latex.contains('='),
                "shortcut `{sid}` on `{expr}` leaked `=` into summary_latex: `{summary_latex}`"
            );
            assert_eq!(
                eval_str(&summary_latex).unwrap(),
                std_val,
                "shortcut `{sid}` oracle mismatch on `{expr}`"
            );
        }
    }

    // 2. Huge mixed exponent (`2^200 + 2^198` -> `5 \cdot 2^{198}`) exact oracle check.
    let huge_out = mathra_core::methods::generate_steps_by_method(
        "2^200 + 2^198",
        "shortcut_exp_same_base",
        &env,
    )
    .unwrap();
    let mathra_core::methods::MethodStepsOutput::StepsList { summary_latex, .. } = huge_out else {
        panic!("expected StepsList for 2^200 + 2^198");
    };
    assert_eq!(summary_latex, r"5 \cdot 2^{198}");
    assert!(!summary_latex.contains('='));
    assert_eq!(eval_str("2^200 + 2^198").unwrap(), eval_str("5 * 2^198").unwrap());

    // 3. Odd/even negative roots & non-square huge guard.
    assert_eq!(eval_str("root(3, -27)").unwrap(), ExactValue::from_int(-3));
    assert!(eval_str("root(4, -16)").is_err());

    // 4. Approx `jika(...)` branch guard: no `664787`, no `Cabang sah =`, uses `\approx`.
    let approx = mathra_core::eval_conditional_str("jika(x^4 = 50 ; a^2 * x = 45, x - a)", &env).unwrap();
    assert!(approx.summary_latex.contains(r"\approx") && !approx.summary_latex.contains('='));
    assert!(!approx.summary_latex.contains("664787"));
    for st in &approx.steps {
        assert!(!st.left_latex.contains("664787") && !st.right_latex.contains("664787"));
        assert!(!(st.left_latex == r"\text{Cabang sah}" && !st.right_latex.is_empty()));
    }

    // 5. Fractional reciprocal & non-real reciprocal guard.
    let frac = mathra_core::eval_conditional_str("jika(x + 1/x = 5/2, x^2 + 1/x^2)", &env).unwrap();
    assert_eq!(frac.answer_values, vec![ExactValue::from_ratio(17, 4).unwrap()]);
    assert!(mathra_core::eval_conditional_with_method(
        "jika(x + 1/x = 1, x^2 + 1/x^2)",
        "cond_reciprocal_verify",
        &env,
    )
    .is_err());

    // 6. Ellipsis series edge cases vs exact brute-force oracle.
    let tele_d2 =
        mathra_core::eval_ellipsis_series_str("1/(1*3) + 1/(3*5) + ... + 1/(99*101)", &env)
            .unwrap();
    assert_eq!(tele_d2.answer, ExactValue::from_ratio(50, 101).unwrap());
    let dec_arith =
        mathra_core::eval_ellipsis_series_str("100 + 98 + 96 + ... + 2", &env).unwrap();
    let brute_dec: i64 = (2..=100).step_by(2).sum();
    assert_eq!(dec_arith.answer, ExactValue::from_int(brute_dec));
    assert!(mathra_core::eval_ellipsis_series_str("2 + 4 + 8 + ... + 100", &env).is_err());
}

#[test]
fn oracle_proglin_exact_and_edge_cases() {
    let env = BTreeMap::new();

    // 1. Maks at axis corner: Z = 40 at (0, 10)
    let (_, _, _, _, sum1, v1, st1) = mathra_core::eval_linear_prog_str(
        "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
    )
    .unwrap();
    assert_eq!(v1.status, "optimal");
    assert_eq!(v1.opt_z_str, "40");
    assert_eq!((v1.opt_x_str.as_str(), v1.opt_y_str.as_str()), ("0", "10"));
    assert_eq!(sum1.matches('=').count(), 1, "no double `=` in summary_latex");
    assert!(st1.iter().any(|s| !s.sub_steps.is_empty()));

    // 2. Maks at interior intersection: Z = 46 at (6, 4)
    let (_, _, _, _, _, v2, _) = mathra_core::eval_linear_prog_str(
        "proglin(maks, 5x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
    )
    .unwrap();
    assert_eq!(v2.status, "optimal");
    assert_eq!(v2.opt_z_str, "46");
    assert_eq!((v2.opt_x_str.as_str(), v2.opt_y_str.as_str()), ("6", "4"));

    // 3. Min on unbounded-above feasible region: finite Z = 16 at (0, 8)
    let (_, _, _, _, _, v3, _) = mathra_core::eval_linear_prog_str(
        "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
    )
    .unwrap();
    assert_eq!(v3.status, "optimal");
    assert_eq!(v3.opt_z_str, "16");
    assert_eq!((v3.opt_x_str.as_str(), v3.opt_y_str.as_str()), ("0", "8"));

    // 4. Maks unbounded: must detect unboundedness honestly (never return fake corner)
    let (_, _, _, disp4, _, v4, _) =
        mathra_core::eval_linear_prog_str("proglin(maks, x + y, x + y >= 6 ; x >= 0 ; y >= 0)")
            .unwrap();
    assert_eq!(v4.status, "unbounded");
    assert!(v4.opt_z_f64.is_none());
    assert!(disp4.to_lowercase().contains("tak terbatas"));

    // 5. Infeasible empty region
    let (_, _, _, disp5, _, v5, _) =
        mathra_core::eval_linear_prog_str("proglin(maks, 3x + 4y, x + y <= 2 ; x + y >= 5)")
            .unwrap();
    assert_eq!(v5.status, "infeasible");
    assert!(v5.corners.is_empty());
    assert!(disp5.to_lowercase().contains("kosong"));

    // 6. Multiple optimal solutions along an entire edge
    let (_, _, _, _, _, v6, _) =
        mathra_core::eval_linear_prog_str("proglin(maks, 2x + 2y, x + y <= 8 ; x >= 0 ; y >= 0)")
            .unwrap();
    assert_eq!(v6.status, "multiple_optimal");
    assert_eq!(v6.opt_z_str, "16");
    assert_eq!(v6.optimal_points.len(), 2);

    // 7. Custom variables (a, b) + exact fractional corners + both methods available
    let q7 = "proglin(maks, 3a + 5b, 2a + b <= 5 ; a + 2b <= 4 ; a >= 0 ; b >= 0)";
    let methods = available_methods(q7, &env);
    assert_eq!(methods.len(), 2);
    assert_eq!(methods[0].id, "sma_linear_prog");
    assert_eq!(methods[1].id, "sma_linear_prog_selidik");
    for m in &methods {
        let out = generate_steps_by_method(q7, &m.id, &env).unwrap();
        assert_global_step_invariants(&out, &format!("proglin_ab::{}", m.id));
    }
    let (_, _, _, _, _, v7, _) = mathra_core::eval_linear_prog_selidik_str(q7).unwrap();
    assert!(v7.search_line_mode);
    assert_eq!((v7.var_x.as_str(), v7.var_y.as_str()), ("a", "b"));
    assert_eq!(v7.opt_z_str, "11");
    assert!(v7.corners.iter().any(|c| c.x_str == "5/2" && c.y_str == "0"));
}

/// Splits a LaTeX string at top-level occurrences of `=` (outside `{...}`, ignoring `<=`, `>=`, `!=`, `==`).
fn split_top_level_equals(s: &str) -> Vec<&str> {
    let bytes = s.as_bytes();
    let mut parts = Vec::new();
    let mut depth = 0i32;
    let mut start = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        match bytes[i] {
            b'{' => depth += 1,
            b'}' => depth = (depth - 1).max(0),
            b'=' if depth == 0 => {
                let prev = if i > 0 { bytes[i - 1] } else { 0 };
                let next = if i + 1 < bytes.len() { bytes[i + 1] } else { 0 };
                let is_compound = matches!(prev, b'<' | b'>' | b'!' | b'=') || next == b'=';
                if !is_compound {
                    parts.push(s[start..i].trim());
                    start = i + 1;
                }
            }
            _ => {}
        }
        i += 1;
    }
    parts.push(s[start..].trim());
    parts
}

/// Splits a LaTeX string into independent clauses at top-level separators (`,`, `;`, `\implies`, `\Rightarrow`, `\iff`, `\\`).
fn split_math_clauses(s: &str) -> Vec<&str> {
    let bytes = s.as_bytes();
    let mut out = Vec::new();
    let mut depth = 0i32;
    let mut env_depth = 0i32;
    let mut start = 0usize;
    let mut i = 0usize;
    while i < bytes.len() {
        match bytes[i] {
            b'{' => depth += 1,
            b'}' => depth = (depth - 1).max(0),
            b',' | b';' if depth == 0 && env_depth == 0 => {
                out.push(s[start..i].trim());
                start = i + 1;
            }
            b'\\' => {
                let rest = &s[i..];
                if rest.starts_with(r"\begin{") {
                    env_depth += 1;
                    i += 7;
                    continue;
                }
                if rest.starts_with(r"\end{") {
                    env_depth = (env_depth - 1).max(0);
                    i += 5;
                    continue;
                }
                if depth == 0 && env_depth == 0 {
                    let sep_len = if rest.starts_with(r"\Leftrightarrow") {
                        15
                    } else if rest.starts_with(r"\Rightarrow") {
                        11
                    } else if rest.starts_with(r"\implies") {
                        8
                    } else if rest.starts_with(r"\iff") {
                        4
                    } else if rest.starts_with(r"\\") {
                        2
                    } else {
                        0
                    };
                    if sep_len > 0 {
                        out.push(s[start..i].trim());
                        i += sep_len;
                        start = i;
                        continue;
                    }
                }
            }
            _ => {}
        }
        i += 1;
    }
    out.push(s[start..].trim());
    out
}

/// Detects whether a trimmed LaTeX segment is a fresh standalone definition LHS
/// such as `g(x)`, `v(x)`, `P(B|A)`, or `\text{...}` (not an algebraic continuation).
fn is_definition_lhs_token(seg: &str) -> bool {
    let t = seg.trim();
    if t.is_empty() {
        return false;
    }
    if t.starts_with(r"\text{") && t.ends_with('}') && !t.contains('+') && !t.contains('-') {
        return true;
    }
    // Function notation like `g(x)`, `v(x)`, `f'(x)`, `P(B|A)`, `P(A')` (excluding nested `f(g(x))`)
    if let Some(open) = t.find('(')
        && t.ends_with(')')
    {
        let head = t[..open].trim();
        let arg = &t[open + 1..t.len() - 1];
        let head_ok = !head.is_empty()
            && head.len() <= 4
            && head.chars().all(|c| c.is_ascii_alphabetic() || c == '\'' || c == '_');
        let nested_call = arg.contains('(');
        if head_ok && !nested_call && !arg.trim().is_empty() {
            return true;
        }
    }
    false
}

/// Returns `Some(reason)` if a single rendered LaTeX line falsely chains two distinct definitions
/// or two independent equations with `=` (e.g. `f(x) = 4x + 5 = g(x) = -2x - 4`).
fn detect_false_definition_chain(latex: &str) -> Option<String> {
    if latex.contains(r"\begin{") {
        return None;
    }
    for clause in split_math_clauses(latex) {
        let segs = split_top_level_equals(clause);
        if segs.len() < 3 {
            continue;
        }
        let first = segs[0];
        for mid in &segs[1..segs.len() - 1] {
            if is_definition_lhs_token(mid) && *mid != first {
                // Allow `(f \circ g)(x) = f(g(x)) = ...` (handled via nested_call above too).
                if !(first.contains(r"\circ") && mid.contains('(')) {
                    return Some(format!(
                        "false definition chain `=` connecting `{first}` and `{mid}` in `{clause}`"
                    ));
                }
            }
        }
        // Reject chaining 3+ `=` across distinct equation-like pairs (e.g. `x - 2 = 0 = x = 2` or `2^x = 2^3 = x = 3`)
        if segs.len() >= 4 {
            let third = segs[2];
            if third.len() <= 8
                && third
                    .chars()
                    .all(|c| c.is_ascii_alphabetic() || c == '_' || c == '\'' || c == '(' || c == ')')
                && third != first
            {
                return Some(format!(
                    "chained equations with `=` instead of `\\implies` or `,\\quad`: `{clause}`"
                ));
            }
        }
    }
    None
}

fn check_latex_no_defects(latex: &str, input_expr: &str, ctx: &str) {
    assert_no_bad_tokens(latex, ctx);
    assert!(
        !latex.contains("= =") && !latex.contains("=="),
        "{ctx}: accidental double `=` in LaTeX `{latex}`"
    );
    assert!(
        !latex.contains("+ -") && !latex.contains("- -"),
        "{ctx}: unsimplified double sign (`+ -` or `- -`) in LaTeX `{latex}`"
    );
    assert!(
        !latex.contains(r"\frac{}{}") && !latex.contains(r"\frac{}"),
        "{ctx}: empty fraction in LaTeX `{latex}`"
    );
    // Reject bare `inf` token in LaTeX (not `\infty`, `\inf`, or inside `\text{...}` words).
    let bytes = latex.as_bytes();
    let mut i = 0usize;
    while i + 3 <= bytes.len() {
        if &bytes[i..i + 3] == b"inf" {
            let prev_is_bs = i > 0 && bytes[i - 1] == b'\\';
            let prev_is_alpha = i > 0 && bytes[i - 1].is_ascii_alphabetic();
            let next_is_alpha = i + 3 < bytes.len() && bytes[i + 3].is_ascii_alphabetic();
            if !prev_is_bs && !prev_is_alpha && !next_is_alpha {
                panic!("{ctx}: bare `inf` token leaked into LaTeX `{latex}`");
            }
        }
        i += 1;
    }

    // Anti-false-precision guard under `\approx`: reject huge rational denominators (> 10^5)
    // or huge radicands (> 10^6) that were not explicitly present in the input expression.
    if latex.contains(r"\approx") {
        let mut rest = latex;
        while let Some(pos) = rest.find(r"\frac{") {
            let after_num = &rest[pos + 6..];
            if let Some(close_num) = after_num.find("}{") {
                let after_den = &after_num[close_num + 2..];
                if let Some(close_den) = after_den.find('}') {
                    let den = after_den[..close_den].trim();
                    if den.chars().all(|c| c.is_ascii_digit()) && !den.is_empty() {
                        if let Ok(n) = den.parse::<u128>() {
                            if n > 100_000 && !input_expr.contains(den) {
                                panic!(
                                    "{ctx}: false-precision denominator `{den}` under \\approx in `{latex}`"
                                );
                            }
                        }
                    }
                    rest = &after_den[close_den + 1..];
                    continue;
                }
            }
            rest = &rest[pos + 6..];
        }
        let mut r2 = latex;
        while let Some(pos) = r2.find(r"\sqrt{") {
            let after_rad = &r2[pos + 6..];
            if let Some(close_rad) = after_rad.find('}') {
                let rad = after_rad[..close_rad].trim();
                if rad.chars().all(|c| c.is_ascii_digit()) && !rad.is_empty() {
                    if let Ok(n) = rad.parse::<u128>() {
                        if n > 1_000_000 && !input_expr.contains(rad) {
                            panic!(
                                "{ctx}: false-precision radicand `{rad}` under \\approx in `{latex}`"
                            );
                        }
                    }
                }
                r2 = &after_rad[close_rad + 1..];
                continue;
            }
            r2 = &r2[pos + 6..];
        }
    }
}

/// Global Universal Output & Anti-False-Precision Linter for every solver method output.
fn assert_clean_pedagogical_output(
    input_expr: &str,
    method_id: &str,
    out: &MethodStepsOutput,
    ctx: &str,
) {
    assert_global_step_invariants(out, ctx);
    let (summary, steps) = extract_steps(out);
    check_latex_no_defects(summary, input_expr, &format!("{ctx}::summary"));
    if mathra_core::is_shortcut_method_id(method_id) {
        assert!(
            !summary.contains('='),
            "{ctx}: shortcut `{method_id}` summary_latex must be pure value without `=`, got `{summary}`"
        );
    }
    for (idx, st) in steps.iter().enumerate() {
        let sctx = format!("{ctx}::step[{idx}]");
        check_latex_no_defects(&st.left_latex, input_expr, &format!("{sctx}::left"));
        check_latex_no_defects(&st.right_latex, input_expr, &format!("{sctx}::right"));
        let rendered = if st.left_latex == st.right_latex {
            st.left_latex.clone()
        } else {
            format!("{} = {}", st.left_latex, st.right_latex)
        };
        if let Some(reason) = detect_false_definition_chain(&rendered) {
            panic!("{sctx}::rendered: {reason} (full=`{rendered}`)");
        }
        for (sidx, sub) in st.sub_steps.iter().enumerate() {
            let subctx = format!("{sctx}::sub[{sidx}]");
            assert!(
                sub.sub_steps.is_empty(),
                "{subctx}: sub_steps must be strictly 1-level flat (no nested sub_steps)"
            );
            check_latex_no_defects(&sub.left_latex, input_expr, &format!("{subctx}::left"));
            check_latex_no_defects(&sub.right_latex, input_expr, &format!("{subctx}::right"));
            let sub_rendered = if sub.left_latex == sub.right_latex {
                sub.left_latex.clone()
            } else {
                format!("{} = {}", sub.left_latex, sub.right_latex)
            };
            if let Some(reason) = detect_false_definition_chain(&sub_rendered) {
                panic!("{subctx}::rendered: {reason} (full=`{sub_rendered}`)");
            }
        }
    }
}

#[test]
fn oracle_komposisi_step1_and_false_chain_linter() {
    let env = BTreeMap::new();
    let expr = "komposisi(4*x + 5, -2*x - 4)";
    let out = generate_steps_by_method(expr, "sma_func_comp_inv", &env).unwrap();
    assert_clean_pedagogical_output(expr, "sma_func_comp_inv", &out, "komposisi_4x5");
    let (summary, steps) = extract_steps(&out);
    assert!(
        summary.starts_with(r"(f \circ g)(x) = ") && !summary.contains(r"\cdot"),
        "komposisi summary must be clean without \\cdot, got `{summary}`"
    );
    assert_eq!(steps[0].left_latex, r"f(x) = 4x + 5,\quad g(x) = -2x - 4");
    assert_eq!(steps[0].right_latex, steps[0].left_latex);
    assert!(
        !steps[0].left_latex.contains(r"\cdot"),
        "komposisi Step 1 must print `-2x - 4` without \\cdot, got `{}`",
        steps[0].left_latex
    );

    // Negative cases: false definition chains MUST be rejected
    for bad in [
        r"f(x) = 4x + 5 = g(x) = -2x - 4",
        r"u(x) = x^2 = v(x) = \sin(x)",
        r"\text{Luas} = 12 = \text{Keliling} = 14",
        r"P(A) = 0.02,\; P(A') = 0.98 = P(B|A) = 0.95",
        r"2^x = 2^3 = x = 3",
        r"x - 2 = 0 = x = 2",
    ] {
        assert!(
            detect_false_definition_chain(bad).is_some(),
            "linter MUST reject false definition chain `{bad}`"
        );
    }

    // Positive cases: valid algebraic equality chains MUST be allowed
    for good in [
        r"2x + 4 = 10",
        r"\int_{0}^{2} 3x^2\,dx = \left[x^3\right]_{0}^{2} = 8",
        r"(f \circ g)(x) = f(g(x)) = -8x - 11",
        r"f(x) = 4x + 5,\quad g(x) = -2x - 4",
        r"P(A \cap B) = 0.02 \cdot 0.95 = 0.019",
        r"2^x = 2^3 \implies x = 3",
    ] {
        assert!(
            detect_false_definition_chain(good).is_none(),
            "linter falsely rejected valid LaTeX `{good}`: {:?}",
            detect_false_definition_chain(good)
        );
    }
}

#[test]
fn oracle_universal_pedagogical_output_linter() {
    let env = BTreeMap::new();
    let corpus = [
        // Senior high & Fungsi Komposisi / Invers / Bayes / Kompleks / Binomial
        "komposisi(4*x + 5, -2*x - 4)",
        "komposisi(2*x + 3, x^2 - 1)",
        "invers((2*x + 1)/(x - 3))",
        "bayes(0.02, 0.95, 0.05)",
        "kompleks((3 + 4*i)/(1 - 2*i))",
        "binomial(5, 2, 0.4)",
        "2^(2*x) - 5*2^x + 4 = 0",
        // Proglin
        "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
        "proglin(maks, x + y, x + y >= 6 ; x >= 0 ; y >= 0)",
        "proglin(maks, 3x + 4y, x + y <= 2 ; x + y >= 5)",
        "proglin(maks, 2x + 2y, x + y <= 8 ; x >= 0 ; y >= 0)",
        // Proof (`buktikan`)
        "buktikan((x + 1)^2 - (x - 1)^2, 4*x)",
        "buktikan(sin(x)/(1 + cos(x)) + (1 + cos(x))/sin(x), 2*csc(x))",
        "buktikan(tan(x) + cot(x), sec(x)*csc(x))",
        "buktikan((x + 2)^2, x^2 + 4)",
        "buktikan(1/(sqrt(x) + 1), (sqrt(x) - 1)/(x - 1))",
        "buktikan(sin(3*x), 3*sin(x) - 4*sin(x)^3)",
        // Piecewise (`piecewise`)
        "piecewise(x^2 | x < 1 ; 2 - x | x >= 1)",
        "piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)",
        "piecewise(x + 1 | x != 1 ; 5 | x = 1, x = 1)",
        "piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1, x = 1)",
        "piecewise(x^2 | x < 0 ; x + 2 | x > 1, x = 0.5)",
        "piecewise(-1 | x < 0 ; x | 0 <= x < 2 ; 4 | lainnya, x = 1)",
        // Conditional `jika(...)` (exact & approx)
        "jika(x + 1/x = 4, x^2 + 1/x^2)",
        "jika(a + b = 7 ; a*b = 10, a^2 + b^2)",
        "jika(x^4 = 50 ; a^2 * x = 45, x - a)",
        "jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)",
        // Shortcuts & Ellipsis series
        "3^8 + 3^8 + 3^8",
        "2^200 + 2^198",
        "2026^2 - 2025^2",
        "37.5% * 64",
        "68 * 11",
        "sqrt(7 + 2*sqrt(10))",
        "sqrt(2916)",
        "cbrt(17576)",
        "2018 + 2019 + 2020 + ... + 2048",
        "1/(1*2) + 1/(2*3) + ... + 1/(99*100)",
        // Core algebra, calculus, inequalities, conics, partial fractions
        r"\frac{5}{6} + \frac{3}{4}",
        "2*x^2 + 5*x + 2 = 0",
        "x^3 - 6*x^2 + 11*x - 6 = 0",
        "2*x + 3*y = 12 ; x - y = 1",
        "1 < 2*x - 3 <= 7",
        r"\frac{x - 2}{x + 1} \le 0",
        r"\int \frac{2*x + 3}{x^2 - x - 2} dx",
        r"\lim_{x \to 2^{+}} \frac{1}{x - 2}",
        "x^2 + y^2 - 4*x + 6*y - 12 = 0",
        r"\frac{\partial}{\partial x}(x^2*y + sin(x*y))",
    ];

    let mut checked_outputs = 0usize;
    for expr in corpus {
        let methods = available_methods(expr, &env);
        assert!(!methods.is_empty(), "universal linter: no methods for `{expr}`");
        for m in &methods {
            if let Ok(out) = generate_steps_by_method(expr, &m.id, &env) {
                assert_clean_pedagogical_output(expr, &m.id, &out, &format!("lint[{expr}::{}]", m.id));
                checked_outputs += 1;
            }
        }
    }
    assert!(
        checked_outputs >= 50,
        "universal linter must verify >= 50 method outputs, got {checked_outputs}"
    );
}

#[test]
fn oracle_proglin_metamorphic_invariants() {
    // 1. Negation duality: proglin(maks, Z, C) == -proglin(min, -Z, C)
    let duality_cases = [
        ("3x + 4y", "-3x - 4y", "x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0"),
        ("5x + 4y", "-5x - 4y", "x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0"),
        ("2x + 7y", "-2x - 7y", "x + 2y <= 12 ; 3x + y <= 15 ; x >= 0 ; y >= 0"),
    ];
    for (z_pos, z_neg, conds) in duality_cases {
        let (_, _, _, _, _, vmaks, _) =
            mathra_core::eval_linear_prog_str(&format!("proglin(maks, {z_pos}, {conds})")).unwrap();
        let (_, _, _, _, _, vmin, _) =
            mathra_core::eval_linear_prog_str(&format!("proglin(min, {z_neg}, {conds})")).unwrap();
        assert_eq!(vmaks.status, "optimal");
        assert_eq!(vmin.status, "optimal");
        let zm = vmaks.opt_z_f64.unwrap();
        let zn = vmin.opt_z_f64.unwrap();
        assert!(
            (zm + zn).abs() < 1e-9,
            "Proglin duality failed for Z={z_pos}: maks={zm}, min(-Z)={zn}"
        );
        assert_eq!((vmaks.opt_x_str, vmaks.opt_y_str), (vmin.opt_x_str, vmin.opt_y_str));
    }

    // 2. Constraint permutation invariance
    let perms = [
        "x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0",
        "y >= 0 ; 2x + y <= 16 ; x >= 0 ; x + y <= 10",
        "2x + y <= 16 ; x >= 0 ; x + y <= 10 ; y >= 0",
    ];
    let mut ref_res: Option<(String, String, String)> = None;
    for perm in perms {
        let (_, _, _, _, _, v, _) =
            mathra_core::eval_linear_prog_str(&format!("proglin(maks, 5x + 4y, {perm})")).unwrap();
        let cur = (v.opt_z_str, v.opt_x_str, v.opt_y_str);
        if let Some(expected) = &ref_res {
            assert_eq!(&cur, expected, "Proglin permutation invariance failed on `{perm}`");
        } else {
            ref_res = Some(cur);
        }
    }

    // 3. Variable swap invariance (`x <-> y`)
    let (_, _, _, _, _, v_xy, _) = mathra_core::eval_linear_prog_str(
        "proglin(maks, 5x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
    )
    .unwrap();
    let (_, _, _, _, _, v_yx, _) = mathra_core::eval_linear_prog_str(
        "proglin(maks, 4x + 5y, y + x <= 10 ; 2y + x <= 16 ; y >= 0 ; x >= 0)",
    )
    .unwrap();
    assert_eq!(v_xy.opt_z_str, v_yx.opt_z_str, "Proglin x<->y swap must preserve opt Z");
    assert_eq!(v_xy.opt_x_str, v_yx.opt_y_str, "Proglin x<->y swap must exchange opt_x -> opt_y");
    assert_eq!(v_xy.opt_y_str, v_yx.opt_x_str, "Proglin x<->y swap must exchange opt_y -> opt_x");
}

#[test]
fn oracle_proof_and_piecewise_invariants() {
    let env = BTreeMap::new();

    // Mandatory 4 `buktikan(...)` cases
    let p1 = mathra_core::eval_proof_str("buktikan((x + 1)^2 - (x - 1)^2, 4*x)", &env).unwrap();
    assert_eq!(p1.status, mathra_core::ProofStatus::ProvenExact);

    let p2 = mathra_core::eval_proof_str(
        "buktikan(sin(x)/(1 + cos(x)) + (1 + cos(x))/sin(x), 2*csc(x))",
        &env,
    )
    .unwrap();
    assert_eq!(p2.status, mathra_core::ProofStatus::ProvenExact);

    let p3 = mathra_core::eval_proof_str("buktikan(tan(x) + cot(x), sec(x)*csc(x))", &env).unwrap();
    assert_eq!(p3.status, mathra_core::ProofStatus::ProvenExact);

    let p4 = mathra_core::eval_proof_str("buktikan((x + 2)^2, x^2 + 4)", &env).unwrap();
    assert_eq!(p4.status, mathra_core::ProofStatus::Disproven);
    assert!(p4.display.contains("9") && p4.display.contains("5"));

    // Mandatory 3 `piecewise(...)` cases: continuous, jump discontinuity, point eval + hole
    let pw_cont =
        mathra_core::eval_piecewise_str("piecewise(x^2 | x < 1 ; 2 - x | x >= 1)", &env).unwrap();
    assert_eq!(
        pw_cont.visual.continuities[0].kind,
        mathra_core::PiecewiseContinuityKind::Continuous
    );

    let pw_jump =
        mathra_core::eval_piecewise_str("piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)", &env).unwrap();
    assert_eq!(
        pw_jump.visual.continuities[0].kind,
        mathra_core::PiecewiseContinuityKind::JumpDiscontinuity
    );
    assert!(pw_jump.visual.markers.iter().any(|m| !m.closed && (m.y - 0.0).abs() < 1e-9));
    assert!(pw_jump.visual.markers.iter().any(|m| m.closed && (m.y - 1.0).abs() < 1e-9));

    let pw_hole =
        mathra_core::eval_piecewise_str("piecewise(x + 1 | x != 1 ; 5 | x = 1, x = 1)", &env)
            .unwrap();
    assert_eq!(
        pw_hole.visual.continuities[0].kind,
        mathra_core::PiecewiseContinuityKind::RemovableHole
    );
    assert!(pw_hole.display.contains("f(1) = 5"));

    // Domain-restricted plotter strictly respects branch interval (0 ghost points outside domain)
    let (ast, domain) = mathra_core::split_domain_restricted_graph_expr("x^2 | x < 0").unwrap();
    let vp = mathra_core::Viewport::new(-6.0, 6.0, -6.0, 6.0, 800.0, 600.0);
    let pts = mathra_core::sample_domain_restricted_curve_f64(
        &ast,
        &domain,
        "x",
        &BTreeMap::new(),
        &vp,
        &mathra_core::SamplingConfig::default(),
    );
    assert!(!pts.is_empty());
    for pair in pts.chunks_exact(2) {
        if pair[0].is_finite() {
            assert!(pair[0] <= 1e-9, "restricted curve `x^2 | x < 0` leaked past x=0: {}", pair[0]);
        }
    }
}

#[test]
fn oracle_tahap2c_linear_pedagogy_ftc_priority_and_audited_substeps() {
    let env = BTreeMap::new();

    // 1. Linear pedagogy: `8665 - 6954 = x` keeps raw Step 1, simplifies with place-value sub_steps,
    //    and swaps symmetrically in <= 4 steps (no artificial `-x = -1711`).
    for method_id in ["linear_balance", "linear_transpose"] {
        let out = generate_steps_by_method("8665 - 6954 = x", method_id, &env).unwrap();
        assert_clean_pedagogical_output("8665 - 6954 = x", method_id, &out, "tahap2c_lin_8665");
        let (summary, steps) = extract_steps(&out);
        assert_eq!(summary, "x = 1711");
        assert!(
            steps.len() <= 4,
            "{method_id}: expected <= 4 concise steps for `8665 - 6954 = x`, got {}",
            steps.len()
        );
        assert!(
            steps[0].left_latex.contains("8665") && steps[0].left_latex.contains("6954"),
            "{method_id}: Step 1 must keep raw `8665 - 6954`, got `{}`",
            steps[0].left_latex
        );
        assert_eq!(steps[0].right_latex, "x");
        assert!(
            steps.len() >= 2 && steps[1].left_latex == "1711" && !steps[1].sub_steps.is_empty(),
            "{method_id}: Step 2 must simplify to `1711` with `Dari mana?` sub_steps, got {:?}",
            steps.get(1)
        );
        let joined_lhs: String = steps.iter().map(|s| s.left_latex.as_str()).collect::<Vec<_>>().join(" | ");
        assert!(
            !joined_lhs.contains("-x"),
            "{method_id}: should use symmetry swap instead of `-x = -1711`, got `{joined_lhs}`"
        );
    }

    // Also verify distributive & non-trivial raw linear equations preserve Step 1 and attach sub_steps.
    for expr in ["2*(x + 3) + 4 = 18", "100 - 25 = 3*x + 15"] {
        let out = generate_steps_by_method(expr, "linear_transpose", &env).unwrap();
        assert_clean_pedagogical_output(expr, "linear_transpose", &out, "tahap2c_lin_raw");
        let (_, steps) = extract_steps(&out);
        assert!(
            steps.len() >= 2 && !steps[1].sub_steps.is_empty(),
            "`{expr}` Step 2 must explain simplification in sub_steps"
        );
    }

    // 2. Definite integral FTC priority #1 (including MathLive unbraced superscripts & `\mathrm{d}x`/`\text{d}x`)
    //    AND honest Gauss-Kronrod 15 `Dari mana?` sub_steps.
    let integral_variants = [
        r"\int_{-2}^{2} (9x^2 - 6x - 2) dx",
        r"\int_{-2}^2\left(9x^2-6x-2\right)\,dx",
        r"\int_{-2}^{2} (9x^2 - 6x - 2)\,\mathrm{d}x",
        r"\int_{-2}^2(9x^2-6x-2)\,\text{d}x",
        r"\int\limits_{-2}^2(9x^2-6x-2)\,dx",
    ];
    for q in integral_variants {
        let methods = available_methods(q, &env);
        assert!(
            methods.len() >= 2,
            "`{q}` must offer both FTC exact and GK15 numeric methods, got {methods:?}"
        );
        assert_eq!(
            methods[0].id, "calc_def_int_exact",
            "`{q}` must prioritize `calc_def_int_exact` (#1), got {:?}",
            methods[0]
        );
        assert!(
            methods.iter().any(|m| m.id == "calc_def_int_num"),
            "`{q}` must keep `calc_def_int_num` as companion method"
        );

        let ftc = generate_steps_by_method(q, "calc_def_int_exact", &env).unwrap();
        assert_clean_pedagogical_output(q, "calc_def_int_exact", &ftc, "tahap2c_ftc");
        let (summary, ftc_steps) = extract_steps(&ftc);
        assert_eq!(summary, "40", "`{q}` exact FTC summary must be `40`");
        assert!(
            ftc_steps.len() >= 3 && !ftc_steps[0].sub_steps.is_empty() && !ftc_steps[1].sub_steps.is_empty(),
            "`{q}` FTC must include term-by-term antiderivative & F(b)/F(a) sub_steps"
        );

        let gk = generate_steps_by_method(q, "calc_def_int_num", &env).unwrap();
        assert_clean_pedagogical_output(q, "calc_def_int_num", &gk, "tahap2c_gk15");
        let (gk_summary, gk_steps) = extract_steps(&gk);
        assert_eq!(gk_summary, "40", "`{q}` GK15 summary must evaluate to `40`");
        assert!(
            gk_steps.iter().any(|s| s.sub_steps.len() >= 2),
            "`{q}` GK15 must include honest quadrature sub_steps"
        );
    }

    // 3. Audited additional multi-step methods now attach flat `sub_steps` cleanly.
    let audited_cases = [
        (r"\frac{d}{dx}(sin(2*x) + x^3)", "calc_diff1"),
        (r"\lim_{x \to \infty} \frac{3*x^2 + 1}{x^2 - 4}", "calc_limit"),
        ("18 / 24", "div_fraction_gcd"),
        (r"\det(\begin{bmatrix} 3 & 5 \\ 2 & 4 \end{bmatrix})", "mat_det_formula"),
    ];
    for (expr, mid) in audited_cases {
        let out = generate_steps_by_method(expr, mid, &env).unwrap();
        assert_clean_pedagogical_output(expr, mid, &out, "tahap2c_audited");
        let (_, steps) = extract_steps(&out);
        assert!(
            steps.iter().any(|s| !s.sub_steps.is_empty()),
            "`{expr}` ({mid}) should now attach `Dari mana?` sub_steps"
        );
    }
}
