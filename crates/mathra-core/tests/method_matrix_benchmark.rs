//! Comprehensive Cross-Method, Permutation, Cross-Topic & Latency Benchmark Suite for `mathra-core`.
//!
//! Run with `-- --nocapture` to print the full scorecard and latency telemetry:
//! `cargo test -p mathra-core --test method_matrix_benchmark -- --nocapture`

use std::collections::BTreeMap;
use std::str::FromStr;
use std::time::Instant;

use dashu::integer::IBig;
use mathra_core::{
    EquationOutcome, ExactValue, MethodStepsOutput, SystemSolution, antiderivative_expr,
    available_methods, differentiate_expr, eval_calculus_str, eval_str,
    expr_str_to_interactive_latex, expr_str_to_latex, extended_gcd_i128, generate_steps_by_method,
    integrate_gauss_kronrod_f64, is_equation_str, is_inequality_str, is_ode_str, is_prime_u64,
    is_system_str, list_editable_atoms, mod_inverse_i128, one_sample_t_test, parse_expr,
    prime_factorize_u64, replace_node_at_path, solve_equation_str, solve_inequality_str,
    solve_ode_rk4, solve_system_str,
};

struct BenchStats {
    name: &'static str,
    cases: usize,
    method_runs: usize,
    durations_us: Vec<u128>,
}

impl BenchStats {
    fn new(name: &'static str) -> Self {
        Self {
            name,
            cases: 0,
            method_runs: 0,
            durations_us: Vec::new(),
        }
    }

    fn record(&mut self, elapsed_us: u128, methods: usize) {
        self.cases += 1;
        self.method_runs += methods;
        self.durations_us.push(elapsed_us);
    }

    fn summary_line(&mut self) -> String {
        self.durations_us.sort_unstable();
        let n = self.durations_us.len().max(1);
        let avg = self.durations_us.iter().sum::<u128>() / (n as u128);
        let p95 = self
            .durations_us
            .get((n * 95 / 100).min(n - 1))
            .copied()
            .unwrap_or(0);
        let max = self.durations_us.last().copied().unwrap_or(0);
        format!(
            "{:<34} | {:>4} soal | {:>4} metode | avg {:>4} µs | p95 {:>4} µs | max {:>5} µs",
            self.name, self.cases, self.method_runs, avg, p95, max
        )
    }
}

/// Verifies every equation in `sys_str` satisfies `LHS == RHS` under `sol_env`.
fn assert_system_back_substitution(sys_str: &str, sol_env: &BTreeMap<String, ExactValue>) {
    for eq in sys_str.split(';') {
        let eq = eq.trim();
        let parts: Vec<&str> = eq.split('=').collect();
        assert_eq!(parts.len(), 2, "invalid eq in system: {eq}");
        let lhs = parse_expr(parts[0].trim()).unwrap().eval(sol_env).unwrap();
        let rhs = parse_expr(parts[1].trim()).unwrap().eval(sol_env).unwrap();
        assert_eq!(
            lhs, rhs,
            "back-substitution failed on `{eq}` with {sol_env:?}: {lhs} != {rhs}"
        );
    }
}

#[test]
fn benchmark_all_methods_cross_equivalence_and_permutations() {
    let empty = BTreeMap::new();
    let mut reports = Vec::new();

    // =========================================================================
    // 1. SPLDV (2×2): 5-Method Equivalence + Permutations + Zero Coeffs + Singular
    // =========================================================================
    let mut s_spldv = BenchStats::new("1. SPLDV 2x2 (5 metode + acak)");
    let spldv_base: &[(&str, &str)] = &[
        // Standard integer solutions
        ("2x + y = 10", "x - y = 2"),
        ("3x + 2y = 12", "x - y = -1"),
        // Negative & fractional solutions
        ("4x - 3y = 5", "2x + 5y = -1"),
        ("5x + 7y = 1", "3x - 2y = 4"),
        // Fractional coefficients
        (r"\frac{1}{2}x + \frac{1}{3}y = 2", r"x - \frac{1}{2}y = 1"),
        // ZERO coefficient in one variable (classic edge case for elimination/substitution!)
        ("x = 5", "2x + 3y = 16"),
        ("2x + 3y = 16", "x = 5"),
        ("y = -2", "3x - y = 8"),
        ("3x - y = 8", "y = -2"),
        // Different variable names (b, n) and (p, q)
        ("2b + 3n = 13", "b - n = -1"),
        ("4p - q = 7", "2p + 3q = 14"),
        // Unnormalized forms: variables on BOTH sides & parentheses
        ("2(x + 1) = y + 6", "3y - x = 7"),
        // Zero-solution (x=0, y=0)
        ("2x + 5y = 0", "3x - 4y = 0"),
        // Singular: NoSolution (parallel)
        ("x + y = 2", "2x + 2y = 7"),
        // Singular: InfiniteSolutions (coincident)
        ("x + 2y = 4", "3x + 6y = 12"),
    ];

    for &(e1, e2) in spldv_base {
        // Test BOTH orders (e1;e2 and e2;e1) AND flipped sides!
        let flip = |eq: &str| {
            let p: Vec<&str> = eq.split('=').collect();
            format!("{} = {}", p[1].trim(), p[0].trim())
        };
        let variants = vec![
            format!("{e1} ; {e2}"),
            format!("{e2} ; {e1}"),
            format!("{} ; {}", flip(e1), e2),
            format!("{} ; {}", e1, flip(e2)),
        ];

        let expected = solve_system_str(&variants[0], &empty)
            .unwrap_or_else(|err| panic!("SPLDV base `{}` failed: {err}", variants[0]));

        for variant in variants {
            let t0 = Instant::now();
            assert!(is_system_str(&variant), "expected system: `{variant}`");
            let sol = solve_system_str(&variant, &empty).unwrap();
            assert_eq!(
                sol, expected,
                "permutation changed SPLDV solution for `{variant}`"
            );

            if let SystemSolution::Unique(ref map) = sol {
                assert_system_back_substitution(&variant, map);
            }

            let methods = available_methods(&variant, &empty);
            let ids: Vec<&str> = methods.iter().map(|m| m.id.as_str()).collect();
            assert_eq!(
                ids,
                vec![
                    "sys_elimination",
                    "sys_substitution",
                    "sys_mixed",
                    "sys_cramer",
                    "sys_gauss_jordan"
                ],
                "SPLDV `{variant}` missing expected 5 methods: {ids:?}"
            );

            for m in &methods {
                let out = generate_steps_by_method(&variant, &m.id, &empty).unwrap_or_else(|e| {
                    panic!("method `{}` failed on SPLDV `{variant}`: {e}", m.id)
                });
                let (summary_latex, steps) = match out {
                    MethodStepsOutput::StepsList {
                        summary_latex,
                        steps,
                        ..
                    }
                    | MethodStepsOutput::AlgebraVisual {
                        summary_latex,
                        steps,
                        ..
                    } => (summary_latex, steps),
                    _ => panic!("expected StepsList or AlgebraVisual for {}", m.id),
                };
                assert_eq!(
                    summary_latex,
                    sol.to_latex(),
                    "method `{}` disagreed with solver on `{variant}`: `{summary_latex}` != `{}`",
                    m.id,
                    sol.to_latex()
                );
                assert!(!steps.is_empty(), "empty steps for `{}` on `{variant}`", m.id);
            }
            s_spldv.record(t0.elapsed().as_micros(), methods.len());
        }
    }
    reports.push(s_spldv.summary_line());

    // =========================================================================
    // 2. SPLTV (3×3) & 4×4: Cramer == Gauss-Jordan + Pivot-0 Swap + Singular
    // =========================================================================
    let mut s_spltv = BenchStats::new("2. SPLTV 3x3 & 4x4 (Cramer + OBE)");
    let spltv_cases = [
        // Standard 3x3
        "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2",
        // Permuted order
        "x + 2y - z = 2 ; x + y + z = 6 ; 2x - y + z = 3",
        // Zero diagonal forcing row swaps! (0x + y + z = 5; x + 0y + z = 4; x + y + 0z = 3)
        "y + z = 5 ; x + z = 4 ; x + y = 3",
        // Fractional solution
        "2x + y - z = 1 ; x - y + 2z = 3 ; 3x + 2y + z = 4",
        // Negative & parentheses
        "2(x + y) - z = 5 ; x - 2y + 3z = -2 ; 3x + y + z = 10",
        // Singular 3x3: NoSolution
        "x + y + z = 1 ; x + y + z = 2 ; 2x - y + z = 3",
        // Singular 3x3: InfiniteSolutions
        "x + y + z = 3 ; 2x + 2y + 2z = 6 ; x - y + z = 1",
        // 4x4 system (Gauss-Jordan OBE)
        "a + b + c + d = 10 ; a - b + c - d = -2 ; 2a + b - c + d = 5 ; a + 2b + c - 2d = 0",
    ];

    for src in spltv_cases {
        let t0 = Instant::now();
        let sol = solve_system_str(src, &empty).unwrap_or_else(|e| panic!("SPLTV `{src}`: {e}"));
        if let SystemSolution::Unique(ref map) = sol {
            assert_system_back_substitution(src, map);
        }
        let methods = available_methods(src, &empty);
        assert!(!methods.is_empty(), "no methods for `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(src, &m.id, &empty)
                .unwrap_or_else(|e| panic!("method `{}` failed on `{src}`: {e}", m.id));
            let (summary_latex, steps) = match out {
                MethodStepsOutput::StepsList {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::MatrixVisual {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::AlgebraVisual {
                    summary_latex,
                    steps,
                    ..
                } => (summary_latex, steps),
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(
                summary_latex,
                sol.to_latex(),
                "method `{}` disagreed on `{src}`",
                m.id
            );
            assert!(steps.len() >= 2);
        }
        s_spltv.record(t0.elapsed().as_micros(), methods.len());
    }
    reports.push(s_spltv.summary_line());

    // =========================================================================
    // 3. Quadratic Equations: Factor == Complete Square == ABC + Back-Sub
    // =========================================================================
    let mut s_quad = BenchStats::new("3. Kuadrat (Faktor/KuadSemp/ABC)");
    let quad_cases = [
        "x^2 - 5x + 6 = 0",
        "x^2 + 6 = 5x",                 // swapped terms across =
        "0 = x^2 - 5x + 6",             // flipped LHS/RHS
        "6x^2 - x - 2 = 0",             // fractional roots: -1/2, 2/3
        "-2x^2 + 10x - 12 = 0",         // negative leading coeff
        "x^2 - 6x + 9 = 0",             // double root D = 0
        "4x^2 + 12x + 9 = 0",           // fractional double root -3/2
        "x^2 - 2 = 0",                  // irrational ±√2
        "x^2 - 4x + 1 = 0",             // irrational 2 ± √3
        "3x^2 - 2x - 2 = 0",            // rational-coeff irrational roots
        "x^2 + 1 = 0",                  // D < 0 no real roots
        "2t^2 - 8 = 0",                 // non-x variable
        r"\textcolor{#ffffff}{x^2 - 5x + 6 = 0}", // Dark Mode decorated
    ];

    for src in quad_cases {
        let t0 = Instant::now();
        let outcome = solve_equation_str(src, &empty).unwrap();
        let EquationOutcome::Quadratic {
            ref variable,
            ref a,
            ref b,
            ref c,
            ref roots,
            ..
        } = outcome
        else {
            panic!("expected Quadratic for `{src}`, got {outcome:?}");
        };

        // Exact algebraic back-substitution: a*r^2 + b*r + c == 0 for EVERY root!
        for r in roots {
            let r2 = r.checked_mul(r).unwrap();
            let val = a
                .checked_mul(&r2)
                .unwrap()
                .checked_add(&b.checked_mul(r).unwrap())
                .unwrap()
                .checked_add(c)
                .unwrap();
            assert!(
                val.is_zero(),
                "root {variable} = {r} failed exact back-sub on `{src}`: residual = {val}"
            );
        }

        let methods = available_methods(src, &empty);
        assert!(methods.len() >= 2, "expected >=2 quad methods on `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(src, &m.id, &empty)
                .unwrap_or_else(|e| panic!("quad `{}` failed on `{src}`: {e}", m.id));
            let (summary_latex, steps) = match out {
                MethodStepsOutput::StepsList {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::MatrixVisual {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::AlgebraVisual {
                    summary_latex,
                    steps,
                    ..
                } => (summary_latex, steps),
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(
                summary_latex,
                outcome.to_latex(),
                "quad method `{}` disagreed on `{src}`",
                m.id
            );
            assert!(steps.len() >= 2);
        }
        s_quad.record(t0.elapsed().as_micros(), methods.len());
    }
    reports.push(s_quad.summary_line());

    // =========================================================================
    // 4. Linear 1-Var, Env-Conflict, Zero-Cancel & 2-Var Relations
    // =========================================================================
    let mut s_lin = BenchStats::new("4. Linear 1-Var, 2-Var & Env");
    let mut polluted_env = BTreeMap::new();
    polluted_env.insert("a".to_string(), ExactValue::from_int(10));
    polluted_env.insert("b".to_string(), ExactValue::from_int(10));

    let linear_cases: &[(&str, &BTreeMap<String, ExactValue>, &str)] = &[
        ("10 + a = 9", &polluted_env, "a = -1"),
        ("10 - a = 9", &polluted_env, "a = 1"),
        ("9 = 10 + a", &polluted_env, "a = -1"),
        ("20 + x + 10 = 90", &empty, "x = 60"),
        ("90 = 10 + x + 20", &empty, "x = 60"),
        ("2(x + 3) = 5x - 6", &empty, "x = 4"),
        (r"\frac{x}{3} + \frac{1}{2} = \frac{5}{6}", &empty, "x = 1"),
        ("2x + y - y = 10", &empty, "x = 5"), // zero-coefficient cancellation!
        ("5n - 5n + 3b = 12", &empty, "b = 4"),
        ("2x + 3 = 2x + 5", &empty, "Tidak ada solusi"),
        ("2(x + 1) = 2x + 2", &empty, "Solusi tak hingga"),
    ];

    for &(src, env, expected_summary) in linear_cases {
        let t0 = Instant::now();
        let outcome = solve_equation_str(src, env).unwrap();
        assert_eq!(
            outcome.display_summary(),
            expected_summary,
            "linear `{src}` wrong summary"
        );
        let methods = available_methods(src, env);
        assert_eq!(methods.len(), 2, "expected 2 linear methods for `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(src, &m.id, env).unwrap();
            let (summary_latex, steps) = match out {
                MethodStepsOutput::StepsList {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::MatrixVisual {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::AlgebraVisual {
                    summary_latex,
                    steps,
                    ..
                } => (summary_latex, steps),
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(summary_latex, outcome.to_latex());
            assert!(steps.len() >= 2);
        }
        s_lin.record(t0.elapsed().as_micros(), methods.len());
    }

    // 2-variable single equations (including exact case from user's screenshot!)
    let rel_cases = [
        "2*3*9*3*n = 90 + n - n + 29 + 900 + b",
        "2x + 3y = 12",
        "290 - b - a + 900 = 8000 + a",
    ];
    for src in rel_cases {
        let t0 = Instant::now();
        let outcome = solve_equation_str(src, &empty).unwrap();
        assert!(
            matches!(outcome, EquationOutcome::LinearRelation { ref vars, .. } if vars.len() == 2),
            "expected LinearRelation on `{src}`, got {outcome:?}"
        );
        let methods = available_methods(src, &empty);
        assert_eq!(methods.len(), 2, "expected 2 isolation methods on `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(src, &m.id, &empty).unwrap();
            assert!(matches!(out, MethodStepsOutput::StepsList { steps, .. } if steps.len() >= 2));
        }
        s_lin.record(t0.elapsed().as_micros(), methods.len());
    }
    reports.push(s_lin.summary_line());

    // =========================================================================
    // 5. Arithmetic (Porogapit / FPB / Bersusun / Distributif / KABATAKU)
    // =========================================================================
    let mut s_arith = BenchStats::new("5. Aritmetika (Poro/FPB/Bersusun)");
    let div_pairs = [
        (125i64, 5i64),
        (100, 3),
        (22, 7),
        (1, 7),
        (9876, 12),
        (-125, 5),
        (7, 12),
        (10000, 25),
    ];
    for (a, b) in div_pairs {
        let src = format!("{a} / {b}");
        let t0 = Instant::now();
        let methods = available_methods(&src, &empty);
        assert!(
            methods.len() >= 3
                && methods.iter().any(|m| m.id == "div_porogapit_int")
                && methods.iter().any(|m| m.id == "div_porogapit_dec")
                && methods.iter().any(|m| m.id == "div_fraction_gcd"),
            "expected >= 3 div methods (all standard div methods present) on `{src}`"
        );
        let exact_ref = ExactValue::from_ratio(a, b).unwrap();
        for m in &methods {
            let out = generate_steps_by_method(&src, &m.id, &empty).unwrap();
            match out {
                MethodStepsOutput::Porogapit { trace, .. } => {
                    if m.id == "div_porogapit_int" {
                        let q = IBig::from_str(&trace.integer_quotient).unwrap();
                        let r = IBig::from_str(&trace.remainder).unwrap();
                        let abs_a = IBig::from(a.unsigned_abs());
                        let abs_b = IBig::from(b.unsigned_abs());
                        assert_eq!(&q * &abs_b + &r, abs_a, "porogapit Euclidean identity failed on {src}");
                    }
                }
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => {
                    assert_eq!(summary_latex, exact_ref.to_latex());
                }
                _ => panic!("unexpected output for div"),
            }
        }
        s_arith.record(t0.elapsed().as_micros(), methods.len());
    }

    let mul_pairs = [(23i64, 14i64), (105, 203), (999, 1001), (-37, 29), (1234, 56)];
    for (a, b) in mul_pairs {
        let src = format!("{a} * {b}");
        let t0 = Instant::now();
        let methods = available_methods(&src, &empty);
        assert!(
            methods.len() >= 3
                && methods.iter().any(|m| m.id == "mul_bersusun")
                && methods.iter().any(|m| m.id == "mul_lattice")
                && methods.iter().any(|m| m.id == "mul_distributive"),
            "expected >= 3 mul methods (all standard mul methods present) on `{src}`"
        );
        let expected_str = (a * b).to_string();
        for m in &methods {
            let out = generate_steps_by_method(&src, &m.id, &empty).unwrap();
            match out {
                MethodStepsOutput::ColumnMul { trace, .. } => {
                    assert_eq!(trace.final_product, expected_str);
                }
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. }
                | MethodStepsOutput::HumanVisual { summary_latex, .. } => {
                    assert_eq!(summary_latex, expected_str);
                }
                _ => panic!("unexpected output for mul"),
            }
        }
        s_arith.record(t0.elapsed().as_micros(), methods.len());
    }
    reports.push(s_arith.summary_line());

    // =========================================================================
    // 6. All 16 Special Trig Angles, Exact Logs & Cross-Topic Fusion
    // =========================================================================
    let mut s_trig = BenchStats::new("6. Trig Eksak, Log & Lintas-Topik");
    let special_k: &[i64] = &[0, 2, 3, 4, 6, 8, 9, 10, 12, 14, 15, 16, 18, 20, 21, 22, -2, -3, 26];
    for &k in special_k {
        let t0 = Instant::now();
        let angle = format!(r"\frac{{{k}\pi}}{{12}}");
        let id_expr = format!("sin({angle})^2 + cos({angle})^2");
        let val = eval_str(&id_expr).unwrap_or_else(|e| panic!("trig id failed k={k}: {e}"));
        assert_eq!(val, ExactValue::one(), "Pythagorean trig failed at k={k}: got {val}");
        assert!(val.is_exact(), "trig identity must be exact at k={k}");

        // Verify KABATAKU steps also conclude exact `1` (never 0.9999999...)
        let kab = generate_steps_by_method(&id_expr, "expr_kabataku", &empty).unwrap();
        let summary_latex = match kab {
            MethodStepsOutput::StepsList { summary_latex, .. }
            | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => summary_latex,
            _ => panic!("expected StepsList or AlgebraVisual"),
        };
        assert_eq!(summary_latex, "1", "KABATAKU trig summary drift at k={k}");

        // Verify tan(theta) == sin(theta) / cos(theta) or DivisionByZero at pi/2, 3pi/2
        let cos_v = eval_str(&format!("cos({angle})")).unwrap();
        let tan_res = eval_str(&format!("tan({angle})"));
        if cos_v.is_zero() {
            assert!(tan_res.is_err(), "tan must be undefined when cos=0 (k={k})");
        } else {
            let sin_v = eval_str(&format!("sin({angle})")).unwrap();
            assert_eq!(tan_res.unwrap(), sin_v.checked_div(&cos_v).unwrap());
        }
        s_trig.record(t0.elapsed().as_micros(), 1);
    }

    // Cross-topic fusion: Series inside equations, Trig inside Matrices, Atom replacement inside Systems!
    let fusion_checks: &[(&str, &str)] = &[
        (r"x + 5 = \sum_{i=1}^{5} i", "x = 10"),
        (r"2x = \prod_{k=1}^{4} k", "x = 12"),
        (r"\ln(e^5) + \log(1000) - \sqrt{64}", "0"),
    ];
    for &(src, expected_str) in fusion_checks {
        let t0 = Instant::now();
        if is_equation_str(src) {
            let out = solve_equation_str(src, &empty)
                .unwrap_or_else(|e| panic!("fusion equation `{src}` failed: {e}"));
            assert_eq!(out.display_summary(), expected_str);
        } else {
            let v = eval_str(src).unwrap_or_else(|e| panic!("fusion expr `{src}` failed: {e}"));
            assert_eq!(v.to_string(), expected_str);
            assert!(v.is_exact());
        }
        s_trig.record(t0.elapsed().as_micros(), 1);
    }

    // Precision atom replacement inside a braced SPLDV system (`Q0E0LL`, `Q1E1`)!
    {
        let t0 = Instant::now();
        let sys = "2x + y = 10 ; x - y = 2";
        let inter = expr_str_to_interactive_latex(sys);
        assert!(inter.contains(r"\begin{cases}"));
        assert!(inter.contains(r"\htmlData{path=Q1E1}{2}"));
        let atoms = list_editable_atoms(sys);
        assert_eq!(atoms.get("Q1E1").map(String::as_str), Some("2"));
        let edited = replace_node_at_path(sys, "Q1E1", "5").unwrap();
        let sol = solve_system_str(&edited, &empty).unwrap();
        // 2x + y = 10 ; x - y = 5 => 3x = 15 => x = 5, y = 0
        assert_eq!(sol.display_summary(), "x = 5, y = 0");
        s_trig.record(t0.elapsed().as_micros(), 1);
    }
    reports.push(s_trig.summary_line());

    // =========================================================================
    // 7. Matrix 2×2, 3×3, Trig-Entry Matrix & Rectangular OBE RREF
    // =========================================================================
    let mut s_mat = BenchStats::new("7. Matriks (Det/Sarrus/Inv/OBE)");
    let mat_cases = [
        (r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}", Some("-2")),
        (
            r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}",
            Some("8"),
        ),
        // Singular 2x2 (det = 0 -> must NOT offer mat_inv_adjoin, still offers det & OBE!)
        (r"\begin{pmatrix}2 & 4 \\ 1 & 2\end{pmatrix}", Some("0")),
        // Rectangular 2x3 matrix (only offers OBE RREF!)
        (r"\begin{pmatrix}1 & 2 & 3 \\ 4 & 5 & 6\end{pmatrix}", None),
        // Matrix with exact special trig entries: rotation matrix by pi/3 -> det == 1!
        (
            r"\begin{pmatrix}\cos(\pi/3) & -\sin(\pi/3) \\ \sin(\pi/3) & \cos(\pi/3)\end{pmatrix}",
            Some("1"),
        ),
        // Dark mode decorated matrix
        (
            r"\textcolor{#ffffff}{\begin{pmatrix}5 & 2 \\ 3 & 2\end{pmatrix}}",
            Some("4"),
        ),
    ];

    for (src, expected_det) in mat_cases {
        let t0 = Instant::now();
        let val = eval_str(src).unwrap_or_else(|e| panic!("matrix `{src}` failed: {e}"));
        let latex = expr_str_to_latex(src);
        assert!(latex.contains(r"\begin{pmatrix}"));

        if let Some(det_s) = expected_det {
            let det = val.matrix_det().unwrap();
            assert_eq!(det.to_string(), det_s, "det mismatch on `{src}`");
        }

        let methods = available_methods(src, &empty);
        assert!(!methods.is_empty(), "no methods for matrix `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(src, &m.id, &empty)
                .unwrap_or_else(|e| panic!("matrix method `{}` failed on `{src}`: {e}", m.id));
            let (summary_latex, steps) = match out {
                MethodStepsOutput::StepsList {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::MatrixVisual {
                    summary_latex,
                    steps,
                    ..
                }
                | MethodStepsOutput::AlgebraVisual {
                    summary_latex,
                    steps,
                    ..
                } => (summary_latex, steps),
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            if m.id == "mat_det_formula"
                && let Some(det_s) = expected_det
            {
                assert_eq!(summary_latex, det_s);
            }
            assert!(!steps.is_empty());
        }
        s_mat.record(t0.elapsed().as_micros(), methods.len());
    }
    reports.push(s_mat.summary_line());

    println!("\n=== MATHRA CROSS-METHOD & PERMUTATION BENCHMARK SCORECARD ===");
    for line in &reports {
        println!("{line}");
    }
    println!("=============================================================");
}

/// Deterministic xorshift64 PRNG so randomized stress tests are 100% reproducible.
struct Rng64(u64);
impl Rng64 {
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next_u64() % span) as i64
    }
    fn nonzero(&mut self, lo: i64, hi: i64) -> i64 {
        loop {
            let v = self.range(lo, hi);
            if v != 0 {
                return v;
            }
        }
    }
}

#[test]
fn benchmark_300_randomized_cross_method_specimens() {
    let mut rng = Rng64(0x5EED_2026_1206_CAFE);
    let empty = BTreeMap::new();

    // 120 randomized SPLDV 2x2 (every single one tested across ALL 5 methods + back-sub!)
    let mut t_spldv = BenchStats::new("Rand SPLDV 2x2 (120 x 5 met)");
    for _ in 0..120 {
        let a1 = rng.range(-7, 7);
        let b1 = rng.range(-7, 7);
        let a2 = rng.range(-7, 7);
        let b2 = rng.range(-7, 7);
        if (a1 == 0 && b1 == 0) || (a2 == 0 && b2 == 0) || (a1 == 0 && a2 == 0) || (b1 == 0 && b2 == 0) {
            continue;
        }
        let c1 = rng.range(-15, 15);
        let c2 = rng.range(-15, 15);
        let src = format!("{a1}*x + ({b1})*y = {c1} ; {a2}*x + ({b2})*y = {c2}");
        let t0 = Instant::now();
        let sol = solve_system_str(&src, &empty).unwrap();
        if let SystemSolution::Unique(ref map) = sol {
            assert_system_back_substitution(&src, map);
        }
        let methods = available_methods(&src, &empty);
        assert_eq!(methods.len(), 5, "expected 5 SPLDV methods on `{src}`");
        for m in &methods {
            let out = generate_steps_by_method(&src, &m.id, &empty)
                .unwrap_or_else(|e| panic!("rand SPLDV `{}` failed on `{src}`: {e}", m.id));
            let summary_latex = match out {
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::MatrixVisual { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => summary_latex,
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(
                summary_latex,
                sol.to_latex(),
                "rand SPLDV `{}` mismatch on `{src}`",
                m.id
            );
        }
        t_spldv.record(t0.elapsed().as_micros(), methods.len());
    }

    // 60 randomized SPLTV 3x3 (Cramer == Gauss-Jordan OBE + back-sub!)
    let mut t_spltv = BenchStats::new("Rand SPLTV 3x3 (60 x 2 met)");
    for _ in 0..60 {
        let m: [[i64; 3]; 3] = [
            [rng.range(-4, 4), rng.range(-4, 4), rng.range(-4, 4)],
            [rng.range(-4, 4), rng.range(-4, 4), rng.range(-4, 4)],
            [rng.range(-4, 4), rng.range(-4, 4), rng.range(-4, 4)],
        ];
        // Ensure all 3 variables appear somewhere.
        if (0..3).any(|c| m[0][c] == 0 && m[1][c] == 0 && m[2][c] == 0) {
            continue;
        }
        let rhs = [rng.range(-10, 10), rng.range(-10, 10), rng.range(-10, 10)];
        let src = format!(
            "{}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {}",
            m[0][0], m[0][1], m[0][2], rhs[0],
            m[1][0], m[1][1], m[1][2], rhs[1],
            m[2][0], m[2][1], m[2][2], rhs[2],
        );
        let t0 = Instant::now();
        let sol = solve_system_str(&src, &empty).unwrap();
        if let SystemSolution::Unique(ref map) = sol {
            assert_system_back_substitution(&src, map);
        }
        let methods = available_methods(&src, &empty);
        assert_eq!(methods.len(), 2, "expected Cramer+OBE on `{src}`");
        for mth in &methods {
            let out = generate_steps_by_method(&src, &mth.id, &empty)
                .unwrap_or_else(|e| panic!("rand SPLTV `{}` failed on `{src}`: {e}", mth.id));
            let summary_latex = match out {
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::MatrixVisual { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => summary_latex,
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(summary_latex, sol.to_latex(), "rand SPLTV `{}` mismatch", mth.id);
        }
        t_spltv.record(t0.elapsed().as_micros(), methods.len());
    }

    // 60 randomized Quadratics (Factor / Complete / ABC + exact root substitution!)
    let mut t_quad = BenchStats::new("Rand Kuadrat (60 x 2-3 met)");
    for _ in 0..60 {
        let a = rng.nonzero(-5, 5);
        let b = rng.range(-12, 12);
        let c = rng.range(-12, 12);
        let src = format!("{a}*x^2 + ({b})*x + ({c}) = 0");
        let t0 = Instant::now();
        let outcome = solve_equation_str(&src, &empty).unwrap();
        let EquationOutcome::Quadratic {
            a: ref ea,
            b: ref eb,
            c: ref ec,
            ref roots,
            ..
        } = outcome
        else {
            panic!("expected Quadratic on `{src}`");
        };
        for r in roots {
            let r2 = r.checked_mul(r).unwrap();
            let res = ea
                .checked_mul(&r2)
                .unwrap()
                .checked_add(&eb.checked_mul(r).unwrap())
                .unwrap()
                .checked_add(ec)
                .unwrap();
            assert!(res.is_zero(), "rand quad root failed on `{src}`: residual={res}");
        }
        let methods = available_methods(&src, &empty);
        for mth in &methods {
            let out = generate_steps_by_method(&src, &mth.id, &empty)
                .unwrap_or_else(|e| panic!("rand quad `{}` failed on `{src}`: {e}", mth.id));
            let summary_latex = match out {
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::MatrixVisual { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => summary_latex,
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            assert_eq!(summary_latex, outcome.to_latex(), "rand quad `{}` mismatch on `{src}`", mth.id);
        }
        t_quad.record(t0.elapsed().as_micros(), methods.len());
    }

    // 60 randomized 2x2 & 3x3 Matrices (Det == matrix_det, Inv * A == I, OBE RREF!)
    let mut t_mat = BenchStats::new("Rand Matriks 2x2 & 3x3 (60)");
    for i in 0..60 {
        let src = if i % 2 == 0 {
            format!(
                r"\begin{{pmatrix}}{} & {} \\ {} & {}\end{{pmatrix}}",
                rng.range(-8, 8),
                rng.range(-8, 8),
                rng.range(-8, 8),
                rng.range(-8, 8)
            )
        } else {
            format!(
                r"\begin{{pmatrix}}{} & {} & {} \\ {} & {} & {} \\ {} & {} & {}\end{{pmatrix}}",
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5),
                rng.range(-5, 5)
            )
        };
        let t0 = Instant::now();
        let mat_val = eval_str(&src).unwrap();
        let det_ref = mat_val.matrix_det().unwrap();
        if !det_ref.is_zero() {
            let inv = mat_val.matrix_inverse().unwrap();
            let prod = mat_val.checked_mul(&inv).unwrap();
            let (n, _) = mat_val.matrix_dims().unwrap();
            let eye_rows: Vec<Vec<ExactValue>> = (0..n)
                .map(|r| {
                    (0..n)
                        .map(|c| if r == c { ExactValue::one() } else { ExactValue::zero() })
                        .collect()
                })
                .collect();
            assert_eq!(prod, ExactValue::from_matrix(eye_rows).unwrap());
        }
        let methods = available_methods(&src, &empty);
        for mth in &methods {
            let out = generate_steps_by_method(&src, &mth.id, &empty)
                .unwrap_or_else(|e| panic!("rand mat `{}` failed on `{src}`: {e}", mth.id));
            let summary_latex = match out {
                MethodStepsOutput::StepsList { summary_latex, .. }
                | MethodStepsOutput::MatrixVisual { summary_latex, .. }
                | MethodStepsOutput::AlgebraVisual { summary_latex, .. } => summary_latex,
                _ => panic!("expected StepsList, MatrixVisual, or AlgebraVisual"),
            };
            if mth.id == "mat_det_formula" {
                assert_eq!(summary_latex, det_ref.to_latex());
            }
        }
        t_mat.record(t0.elapsed().as_micros(), methods.len());
    }

    println!("\n=== RANDOMIZED 300-SPECIMEN STRESS BENCHMARK ===");
    println!("{}", t_spldv.summary_line());
    println!("{}", t_spltv.summary_line());
    println!("{}", t_quad.summary_line());
    println!("{}", t_mat.summary_line());
    println!("================================================");
}

#[test]
fn differential_verify_against_external_python_oracle_if_present() {
    let Ok(path) = std::env::var("MATHRA_ORACLE_JSON") else {
        return;
    };
    let raw = std::fs::read_to_string(&path).expect("failed to read MATHRA_ORACLE_JSON");
    let cases: Vec<serde_json::Value> = serde_json::from_str(&raw).expect("invalid oracle JSON");
    let empty = BTreeMap::new();
    let mut verified = 0usize;

    for case in &cases {
        let kind = case["kind"].as_str().unwrap();
        let expr = case["expr"].as_str().unwrap();
        let expected = case["expected"].as_str().unwrap();

        match kind {
            "system" => {
                let sol = solve_system_str(expr, &empty)
                    .unwrap_or_else(|e| panic!("oracle system `{expr}` err: {e}"));
                assert_eq!(
                    sol.display_summary(),
                    expected,
                    "Python oracle mismatch on system `{expr}`"
                );
                // Also verify every available method agrees with the solution!
                for m in available_methods(expr, &empty) {
                    let out = generate_steps_by_method(expr, &m.id, &empty).unwrap();
                    let MethodStepsOutput::StepsList { summary_latex, .. } = out else {
                        panic!("expected StepsList");
                    };
                    assert_eq!(summary_latex, sol.to_latex());
                }
            }
            "matrix_det" => {
                let val = eval_str(expr).unwrap();
                let det = val.matrix_det().unwrap();
                assert_eq!(
                    det.to_string(),
                    expected,
                    "Python oracle mismatch on det `{expr}`"
                );
            }
            "series" => {
                let val = eval_str(expr).unwrap();
                assert_eq!(
                    val.to_string(),
                    expected,
                    "Python oracle mismatch on series `{expr}`"
                );
            }
            other => panic!("unknown oracle kind: {other}"),
        }
        verified += 1;
    }
    println!("External Python exact Fraction oracle verified: {verified}/{verified} (100.0%)");
}

#[test]
fn benchmark_tahap_b_calculus_and_inequalities() {
    let empty = BTreeMap::new();
    let fenv = BTreeMap::new();
    let mut s_diff = BenchStats::new("8. Turunan Simbolik (vs Numerik)");
    let mut s_int = BenchStats::new("9. Integral (FTC == GK15)");
    let mut s_lim = BenchStats::new("10. Limit & L'Hopital");
    let mut s_ineq = BenchStats::new("11. Pertidaksamaan Lin & Kuad");

    // 8. Symbolic Differentiation cross-checked against central finite differences!
    let diff_cases: &[(&str, &[f64])] = &[
        ("x^4 - 3*x^3 + 2*x^2 - 5*x + 7", &[-2.1, -0.5, 0.0, 1.3, 2.7]),
        ("sin(3*x) + cos(2*x)", &[-1.2, 0.2, 0.9, 2.1]),
        ("x^2 * exp(x)", &[-1.0, 0.0, 0.7, 1.5]),
        ("(x^3 + 1) / (x^2 + 2)", &[-1.8, 0.4, 1.9]),
        ("ln(2*x^2 + 3)", &[-1.4, 0.5, 2.2]),
        ("sqrt(4*x^2 + 1)", &[-1.3, 0.0, 1.7]),
        ("sin(x^2 + 1) * cos(x)", &[-0.8, 0.3, 1.1]),
        ("atan(x^2)", &[-1.1, 0.6, 1.5]),
        ("exp(sin(x))", &[-0.9, 0.4, 1.2]),
        ("2^x + x^3", &[-0.7, 0.5, 1.6]),
    ];

    for &(src, xs) in diff_cases {
        let t0 = Instant::now();
        let ast = parse_expr(src).unwrap();
        let d1 = differentiate_expr(&ast, "x").unwrap();
        let d2 = differentiate_expr(&d1, "x").unwrap();
        for &x in xs {
            let h = 1e-6;
            let num1 = (ast.eval_f64("x", x + h, &fenv) - ast.eval_f64("x", x - h, &fenv)) / (2.0 * h);
            let sym1 = d1.eval_f64("x", x, &fenv);
            assert!(
                (sym1 - num1).abs() < 1e-4 * (1.0 + num1.abs()),
                "d1 mismatch on `{src}` at x={x}: sym={sym1} num={num1}"
            );
            let num2 = (d1.eval_f64("x", x + h, &fenv) - d1.eval_f64("x", x - h, &fenv)) / (2.0 * h);
            let sym2 = d2.eval_f64("x", x, &fenv);
            assert!(
                (sym2 - num2).abs() < 1e-4 * (1.0 + num2.abs()),
                "d2 mismatch on `{src}` at x={x}: sym={sym2} num={num2}"
            );
        }
        // Also verify UI methods (`calc_diff1`, `calc_diff2`) succeed cleanly on every function!
        let methods = available_methods(src, &empty);
        assert!(methods.iter().any(|m| m.id == "calc_diff1"));
        assert!(methods.iter().any(|m| m.id == "calc_diff2"));
        generate_steps_by_method(src, "calc_diff1", &empty).unwrap();
        generate_steps_by_method(src, "calc_diff2", &empty).unwrap();
        s_diff.record(t0.elapsed().as_micros(), 2);
    }

    // Stationary points & 2nd derivative classification on cubic `x^3 - 3x^2 + 2` (max at 0, min at 2)!
    let st = generate_steps_by_method("x^3 - 3*x^2 + 2", "calc_stationary", &empty).unwrap();
    assert!(matches!(
        st,
        MethodStepsOutput::IntegralVisual {
            visual: mathra_core::IntegralVisualTrace::StationaryCurve { ref markers, .. },
            ref steps,
            ..
        } if steps.len() >= 5 && markers.len() == 2
            && markers.iter().any(|m| m.kind == "max")
            && markers.iter().any(|m| m.kind == "min")
    ));

    // 9. Definite Integrals: Exact FTC MUST match 15-point Gauss-Kronrod within 1e-10!
    let int_cases: &[(&str, f64, f64, &str)] = &[
        ("3*x^2 + 2*x + 1", 0.0, 2.0, "14"),
        ("x^3 - x", -1.0, 3.0, "16"),
        ("sin(x)", 0.0, std::f64::consts::PI, "2"),
        ("cos(2*x)", 0.0, std::f64::consts::FRAC_PI_4, "1/2"),
        ("1 / x", 1.0, std::f64::consts::E, "1"),
        ("exp(x)", 0.0, 1.0, "1.7182818285"),
    ];

    for &(body, a, b, _label) in int_cases {
        let t0 = Instant::now();
        let ast = parse_expr(body).unwrap();
        let anti = antiderivative_expr(&ast, "x").unwrap();
        // FTC check 1: d/dx(F(x)) == f(x)
        let d_anti = differentiate_expr(&anti, "x").unwrap();
        let mid = 0.5 * (a + b);
        assert!((d_anti.eval_f64("x", mid, &fenv) - ast.eval_f64("x", mid, &fenv)).abs() < 1e-10);
        // FTC check 2: F(b) - F(a) == Gauss-Kronrod 15-point!
        let ftc = anti.eval_f64("x", b, &fenv) - anti.eval_f64("x", a, &fenv);
        let gk = integrate_gauss_kronrod_f64(&ast, "x", a, b, &fenv).unwrap();
        assert!(
            (ftc - gk).abs() < 1e-10,
            "FTC vs GK15 mismatch on `{body}` [{a},{b}]: ftc={ftc} gk={gk}"
        );
        s_int.record(t0.elapsed().as_micros(), 2);
    }

    // Non-elementary integral + UI methods
    let gauss_q = r"\int_{0}^{1} exp(-x^2) dx";
    let g_methods = available_methods(gauss_q, &empty);
    assert_eq!(g_methods.len(), 1);
    assert_eq!(g_methods[0].id, "calc_def_int_num");
    generate_steps_by_method(gauss_q, "calc_def_int_num", &empty).unwrap();

    // 10. Limits & L'Hopital (order 1 & order 2)!
    let lim_cases = [
        (r"\lim_{x \to 0} \frac{sin(x)}{x}", "1"),
        (r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", "4"),
        (r"\lim_{x \to 0} \frac{1 - cos(x)}{x^2}", "1/2"),
        (r"\lim_{x \to 0} \frac{exp(x) - 1}{x}", "1"),
        (r"\lim_{x \to 3} (2*x^2 - 5*x + 1)", "4"),
    ];
    for (src, expected) in lim_cases {
        let t0 = Instant::now();
        let res = eval_calculus_str(src, &empty).unwrap();
        assert_eq!(res.display, expected, "limit mismatch on `{src}`");
        generate_steps_by_method(src, "calc_limit", &empty).unwrap();
        s_lim.record(t0.elapsed().as_micros(), 1);
    }

    // 11. Linear & Quadratic Inequalities (all 4 operators + sign-flip + interval sampling)!
    let ineq_cases = [
        ("2*x + 3 < 9", "x < 3"),
        ("-3*x + 6 >= 0", "x ≤ 2"),
        ("5 - 2*x > 1", "x < 2"),
        (r"x^2 - 5*x + 6 \le 0", "2 ≤ x ≤ 3"),
        ("x^2 - 5*x + 6 > 0", "x < 2 atau x > 3"),
        ("-x^2 + 4 >= 0", "-2 ≤ x ≤ 2"),
        ("x^2 - 6*x + 9 <= 0", "x = 3"),
        ("x^2 - 6*x + 9 > 0", "x ≠ 3"),
        ("x^2 + 4 > 0", "Semua bilangan real (x ∈ ℝ)"),
        ("x^2 + 4 < 0", "Tidak ada solusi real"),
    ];
    for (src, expected) in ineq_cases {
        let t0 = Instant::now();
        assert!(is_inequality_str(src));
        let sol = solve_inequality_str(src, &empty).unwrap();
        assert_eq!(sol.display, expected, "inequality mismatch on `{src}`");
        let methods = available_methods(src, &empty);
        assert_eq!(methods.len(), 1);
        generate_steps_by_method(src, "ineq_solve", &empty).unwrap();
        s_ineq.record(t0.elapsed().as_micros(), 1);
    }

    println!("\n=== TAHAP B: KALKULUS & PERTIDAKSAMAAN BENCHMARK ===");
    println!("{}", s_diff.summary_line());
    println!("{}", s_int.summary_line());
    println!("{}", s_lim.summary_line());
    println!("{}", s_ineq.summary_line());
    println!("====================================================");
}

#[test]
fn benchmark_tahap_c_university_and_research() {
    let empty = BTreeMap::new();
    let mut s_linalg = BenchStats::new("12. Linalg (Eigen/LU/SVD/GS)");
    let mut s_nt = BenchStats::new("13. Teori Bil & Kombinatorika");
    let mut s_ode_nr = BenchStats::new("14. ODE RK4 & Newton-Raphson");
    let mut s_ttest = BenchStats::new("15. Uji-t 1 Sampel (statrs)");

    // 12. Advanced Linear Algebra across 2x2, 3x3, and rectangular 3x2 matrices.
    let matrices = [
        (r"\begin{pmatrix}2 & 1 \\ 1 & 2\end{pmatrix}", true),
        (r"\begin{pmatrix}0 & -1 \\ 1 & 0\end{pmatrix}", true), // complex eigenvalues ±i
        (r"\begin{pmatrix}4 & 2 \\ 1 & 3\end{pmatrix}", true),
        (r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}", true),
        (r"\begin{pmatrix}1 & 2 & 3 \\ 0 & 1 & 4 \\ 5 & 6 & 0\end{pmatrix}", true),
        (r"\begin{pmatrix}1 & 0 \\ 1 & 1 \\ 0 & 1\end{pmatrix}", false), // rectangular 3x2
    ];
    for (mat_str, is_square) in matrices {
        let t0 = Instant::now();
        let methods = available_methods(mat_str, &empty);
        let ids: Vec<&str> = methods.iter().map(|m| m.id.as_str()).collect();
        assert!(ids.contains(&"mat_svd") && ids.contains(&"mat_gram_schmidt"));
        if is_square {
            assert!(ids.contains(&"mat_eigen") && ids.contains(&"mat_lu"));
        }
        let mut runs = 0usize;
        for id in ["mat_eigen", "mat_lu", "mat_svd", "mat_gram_schmidt"] {
            if ids.contains(&id) {
                let out = generate_steps_by_method(mat_str, id, &empty)
                    .unwrap_or_else(|e| panic!("linalg `{id}` failed on `{mat_str}`: {e}"));
                assert!(matches!(out, MethodStepsOutput::StepsList { steps, .. } if steps.len() >= 3));
                runs += 1;
            }
        }
        s_linalg.record(t0.elapsed().as_micros(), runs);
    }

    // 13. Number Theory (Miller-Rabin, Pollard's Rho, Extended GCD, ModInv, Combinatorics).
    let prime_cases: &[(u64, bool)] = &[
        (2, true),
        (97, true),
        (561, false), // Carmichael number!
        (997, true),
        (360, false),
        (1_000_000_007, true),
        (1_000_000_009 * 3, false),
        (1_000_003 * 1_000_033, false), // semiprime > 10^12 for Pollard's rho!
    ];
    for &(n, expected_prime) in prime_cases {
        let t0 = Instant::now();
        assert_eq!(is_prime_u64(n), expected_prime, "primality mismatch on {n}");
        let factors = prime_factorize_u64(n);
        let recomposed: u64 = factors.iter().map(|&(p, e)| p.pow(e)).product();
        assert_eq!(recomposed, n, "factorization product mismatch on {n}");
        for &(p, _) in &factors {
            assert!(is_prime_u64(p), "factor {p} of {n} is not prime");
        }
        let n_str = n.to_string();
        assert!(available_methods(&n_str, &empty).iter().any(|m| m.id == "nt_prime_factor"));
        generate_steps_by_method(&n_str, "nt_prime_factor", &empty).unwrap();
        s_nt.record(t0.elapsed().as_micros(), 1);
    }

    // Extended GCD, Modular Inverse, and Combinatorics through `eval_str` + `nt_egcd`.
    let nt_exprs = [
        ("fact(10)", "3628800"),
        ("fact(20)", "2432902008176640000"),
        ("ncr(10, 3)", "120"),
        ("ncr(30, 15)", "155117520"),
        ("npr(10, 3)", "720"),
        ("gcd(240, 46)", "2"),
        ("lcm(21, 6)", "42"),
        ("modinv(17, 3120)", "2753"),
    ];
    for (src, expected) in nt_exprs {
        let t0 = Instant::now();
        let val = eval_str(src).unwrap();
        assert_eq!(val.to_string(), expected, "NT eval mismatch on `{src}`");
        let mut runs = 1;
        if src.starts_with("gcd(") {
            assert!(available_methods(src, &empty).iter().any(|m| m.id == "nt_egcd"));
            generate_steps_by_method(src, "nt_egcd", &empty).unwrap();
            runs += 1;
        }
        s_nt.record(t0.elapsed().as_micros(), runs);
    }
    let (g, x, y) = extended_gcd_i128(1071, 462);
    assert_eq!(g, 21);
    assert_eq!(1071 * x + 462 * y, 21);
    assert_eq!((17 * mod_inverse_i128(17, 3120).unwrap()) % 3120, 1);

    // 14. ODE RK4 against closed-form analytical solutions + Newton-Raphson root finding!
    let ode_cases: &[(&str, f64)] = &[
        ("y' = -y", (-1.0_f64).exp()),
        ("y' = x + y ; y(0) = 1", 2.0 * std::f64::consts::E - 2.0),
        ("y' = y * (1 - y) ; y(0) = 0.5", 1.0 / (1.0 + (-1.0_f64).exp())),
    ];
    for &(ode_str, exact_y1) in ode_cases {
        let t0 = Instant::now();
        assert!(is_ode_str(ode_str));
        assert!(!is_equation_str(ode_str));
        let res = solve_ode_rk4(ode_str, &empty).unwrap();
        assert!(
            (res.y_end - exact_y1).abs() < 1e-7,
            "RK4 accuracy mismatch on `{ode_str}`: got {} exact {exact_y1}",
            res.y_end
        );
        let methods = available_methods(ode_str, &empty);
        assert_eq!(methods.len(), 1);
        assert_eq!(methods[0].id, "ode_rk4");
        generate_steps_by_method(ode_str, "ode_rk4", &empty).unwrap();
        s_ode_nr.record(t0.elapsed().as_micros(), 1);
    }

    let nr_cases: &[(&str, &str)] = &[
        ("cos(x) = x", "0.73908513"),
        ("x^3 - x - 2 = 0", "1.5213797"),
    ];
    for &(eq_str, expected_prefix) in nr_cases {
        let t0 = Instant::now();
        let methods = available_methods(eq_str, &empty);
        assert!(methods.iter().any(|m| m.id == "eq_newton_raphson"));
        let out = generate_steps_by_method(eq_str, "eq_newton_raphson", &empty).unwrap();
        let summary_latex = match out {
            MethodStepsOutput::StepsList { summary_latex, .. }
            | MethodStepsOutput::IntegralVisual { summary_latex, .. } => summary_latex,
            _ => panic!("expected StepsList or IntegralVisual"),
        };
        assert!(
            summary_latex.contains(expected_prefix),
            "Newton-Raphson mismatch on `{eq_str}`: got `{summary_latex}`"
        );
        s_ode_nr.record(t0.elapsed().as_micros(), 1);
    }

    // 15. 1-Sample Student's t-Test verified against exact textbook values.
    let t0 = Instant::now();
    let tt = one_sample_t_test(&[10.0, 12.0, 11.0, 13.0, 14.0], 10.0).unwrap();
    assert!((tt.t_stat - 2.8284271247).abs() < 1e-6);
    assert!((tt.df - 4.0).abs() < 1e-12);
    assert!((tt.p_value_two_tailed - 0.047420655).abs() < 1e-5);
    assert!(tt.significant_005);
    let tt_ns = one_sample_t_test(&[10.0, 12.0, 11.0, 13.0, 14.0], 12.0).unwrap();
    assert!(tt_ns.t_stat.abs() < 1e-12);
    assert!((tt_ns.p_value_two_tailed - 1.0).abs() < 1e-9);
    assert!(!tt_ns.significant_005);
    s_ttest.record(t0.elapsed().as_micros(), 2);

    println!("\n=== TAHAP C: UNIVERSITAS & RISET RINGAN BENCHMARK ===");
    println!("{}", s_linalg.summary_line());
    println!("{}", s_nt.summary_line());
    println!("{}", s_ode_nr.summary_line());
    println!("{}", s_ttest.summary_line());
    println!("=====================================================");
}
