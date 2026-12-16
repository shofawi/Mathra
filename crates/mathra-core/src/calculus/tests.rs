use std::collections::BTreeMap;

use crate::expr::parse_expr;
use crate::methods::MethodStepsOutput;
use crate::steps::{LinearStep, LinearStepKind};

use super::integrate_symbolic::{AntiderivPlan, antiderivative_with_plan, verify_antiderivative_ftc};

use super::*;

#[test]
fn symbolic_derivatives_match_exact_rules_and_numerical_central_diff() {
    let env = BTreeMap::new();
    // Polynomial: d/dx(x^3 - 3x^2 + 2x - 7) = 3x^2 - 6x + 2
    let p = parse_expr("x^3 - 3*x^2 + 2*x - 7").unwrap();
    let dp = differentiate_expr(&p, "x").unwrap();
    let sample_xs = [-2.3, -0.7, 0.0, 1.4, 3.1];
    for x in sample_xs {
        let exact_slope = dp.eval_f64("x", x, &env);
        let h = 1e-6;
        let num_slope = (p.eval_f64("x", x + h, &env) - p.eval_f64("x", x - h, &env)) / (2.0 * h);
        assert!((exact_slope - num_slope).abs() < 1e-6, "poly mismatch at x={x}");
    }

    // Chain, product, quotient, trig, log, exp, sqrt!
    let cases = [
        ("sin(2*x)", 0.7),
        ("cos(x^2)", 1.1),
        ("x * exp(x)", 0.5),
        ("(x^2 + 1) / (x + 2)", 1.3),
        ("ln(x^2 + 1)", 2.0),
        ("sqrt(3*x + 1)", 1.5),
        ("tan(x)", 0.4),
        ("atan(2*x)", 0.6),
    ];
    for (src, x) in cases {
        let ast = parse_expr(src).unwrap();
        let d = differentiate_expr(&ast, "x").unwrap();
        let sym_v = d.eval_f64("x", x, &env);
        let h = 1e-6;
        let num_v =
            (ast.eval_f64("x", x + h, &env) - ast.eval_f64("x", x - h, &env)) / (2.0 * h);
        assert!(
            (sym_v - num_v).abs() < 1e-5,
            "derivative mismatch on `{src}` at x={x}: sym={sym_v} vs num={num_v} (d={})",
            d.to_plain_string()
        );
    }
}

#[test]
fn exact_ftc_and_gauss_kronrod_definite_integrals_agree_and_limits_apply_lhopital() {
    let env = BTreeMap::new();
    // Exact FTC: int_0^2 (3*x^2 + 2*x) dx = [x^3 + x^2]_0^2 = 8 + 4 = 12.
    let r1 = eval_calculus_str(r"\int_{0}^{2} (3*x^2 + 2*x) dx", &env).unwrap();
    assert!(r1.is_exact);
    assert_eq!(r1.display, "12");

    // Exact trig FTC: int_0^pi sin(x) dx = 2.
    let r2 = eval_calculus_str(r"\int_{0}^{\pi} sin(x) dx", &env).unwrap();
    assert!(r2.is_exact);
    assert_eq!(r2.display, "2");

    // Non-elementary Gauss-Kronrod: int_0^1 exp(-x^2) dx = 0.746824132812427...
    let r3 = eval_calculus_str(r"\int_{0}^{1} exp(-x^2) dx", &env).unwrap();
    let v3: f64 = r3.display.parse().unwrap();
    assert!((v3 - 0.746824132812427).abs() < 1e-9);

    // Fundamental theorem check: d/dx(antideriv(f)) == f!
    let f = parse_expr("4*x^3 - 2*x + cos(2*x)").unwrap();
    let big_f = antiderivative_expr(&f, "x").unwrap();
    let df = differentiate_expr(&big_f, "x").unwrap();
    let fenv = BTreeMap::new();
    for x in [-1.2, 0.3, 2.1] {
        assert!((f.eval_f64("x", x, &fenv) - df.eval_f64("x", x, &fenv)).abs() < 1e-10);
    }

    // L'Hôpital limits!
    let l1 = eval_calculus_str(r"\lim_{x \to 0} \frac{sin(x)}{x}", &env).unwrap();
    assert!(l1.is_exact);
    assert_eq!(l1.display, "1");

    let l2 = eval_calculus_str(r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", &env).unwrap();
    assert!(l2.is_exact);
    assert_eq!(l2.display, "4");

    // 2nd-order L'Hôpital: lim_{x->0} (1 - cos(x)) / x^2 = 1/2!
    let l3 = eval_calculus_str(r"\lim_{x \to 0} \frac{1 - cos(x)}{x^2}", &env).unwrap();
    assert!(l3.is_exact);
    assert_eq!(l3.display, "1/2");
}

#[test]
fn advanced_symbolic_indefinite_integrals_usub_byparts_and_inverse_trig() {
    let env = BTreeMap::new();
    let fenv = BTreeMap::new();

    // Both exact textbook integrals from user test cases + full u-sub / by-parts / inverse-trig suite!
    let cases = [
        r"\int \frac{8x}{\sqrt{x^2 + 5}} dx",
        r"\int (x^2 + 1)e^{2x} dx",
        r"\int (x^2 + 1)\mathrm{e}^{2x}\,\mathrm{d}x",
        r"\int e^x dx",
        r"\int 3x^2 + 2x dx",
        r"\int (x^2 + 1)*exp(2*x) dx",
        r"\int \frac{2x}{x^2 + 1} dx",
        r"\int x*sin(x^2) dx",
        r"\int x*e^{x^2} dx",
        r"\int sin(x)^2 * cos(x) dx",
        r"\int x*(x^2 + 1)^3 dx",
        r"\int \frac{ln(x)}{x} dx",
        r"\int \frac{e^x}{e^x + 1} dx",
        r"\int \frac{2x + 3}{(x^2 + 3x + 1)^2} dx",
        r"\int x*e^{2x} dx",
        r"\int x*sin(x) dx",
        r"\int x^2*cos(x) dx",
        r"\int x*ln(x) dx",
        r"\int ln(3*x + 2) dx",
        r"\int \frac{1}{x^2 + 4} dx",
        r"\int \frac{1}{x^2 + 1} dx",
        r"\int \frac{1}{\sqrt{4 - x^2}} dx",
        r"\int tan(2*x) dx",
    ];

    for query_str in cases {
        let res = eval_calculus_str(query_str, &env)
            .unwrap_or_else(|e| panic!("failed to integrate `{query_str}`: {e}"));
        assert!(res.is_exact, "expected exact result for `{query_str}`");

        // Independent FTC check: d/dx(F) == f across valid domain points!
        let Some(CalculusQuery::IndefiniteIntegral { var, body }) =
            parse_calculus_query(query_str)
        else {
            panic!("failed to parse `{query_str}`");
        };
        let integrand = parse_expr(&body).unwrap();
        let anti = parse_expr(&res.plain_expr).unwrap();
        let df = differentiate_expr(&anti, &var).unwrap();
        let mut valid = 0usize;
        for x in [0.23, 0.57, 0.91, 1.37, 1.83] {
            let fx = integrand.eval_f64(&var, x, &fenv);
            if !fx.is_finite() {
                continue;
            }
            let dfx = df.eval_f64(&var, x, &fenv);
            assert!(
                (fx - dfx).abs() <= 1e-6 * (1.0 + fx.abs()),
                "FTC mismatch on `{query_str}` at x={x}: f={fx} vs F'={dfx} (F={})",
                res.plain_expr
            );
            valid += 1;
        }
        assert!(valid >= 3, "too few valid domain points for `{query_str}`");
    }

    // Verify pedagogical 5-step substitution + IntegralVisual trace & no stray `=` notation bugs!
    let cos_steps = generate_indefinite_integral_steps(r"\int 6x*cos(x^2) dx", "x").unwrap();
    match cos_steps {
        MethodStepsOutput::IntegralVisual {
            method_title,
            visual,
            steps,
            ..
        } => {
            assert!(method_title.contains("Substitusi u"), "title={method_title}");
            assert_eq!(steps.len(), 6, "expected initial + 5 substitution steps");
            assert!(matches!(
                visual,
                IntegralVisualTrace::Substitution { ref sub_var, .. } if sub_var == "u"
            ));
            // Step 1: u = x^2 (single statement: left == right, no stray `=`!)
            assert_eq!(steps[1].left_latex, steps[1].right_latex);
            assert!(steps[1].left_latex.starts_with("u = "));
            // Step 2: du/dx = 2x => dx = du/(2x) (single statement: left == right!)
            assert_eq!(steps[2].left_latex, steps[2].right_latex);
            assert!(steps[2].left_latex.contains(r"\implies dx = "));
            // Step 3: substituted integral -> simplified integral in u
            assert!(steps[3].right_latex.contains("du"));
            // Step 4: antiderivative in u before substituting back
            assert!(
                steps[4].right_latex.contains("sin")
                    && steps[4].right_latex.contains(r"\left(u\right)"),
                "got {}",
                steps[4].right_latex
            );
            // Step 5: final answer substituted back to x^2
            assert!(steps[5].description.contains("Kembalikan"));
        }
        _ => panic!("expected IntegralVisual"),
    }

    // Variable collision guard: `\int 6u cos(u^2) du` must switch substitution var to `w`!
    let u_var_steps =
        generate_indefinite_integral_steps(r"\int 6u*cos(u^2) du", "u").unwrap();
    match u_var_steps {
        MethodStepsOutput::IntegralVisual {
            method_title,
            visual,
            steps,
            ..
        } => {
            assert!(method_title.contains("Substitusi w"), "title={method_title}");
            assert!(steps[1].left_latex.starts_with("w = "), "got {}", steps[1].left_latex);
            assert!(matches!(
                visual,
                IntegralVisualTrace::Substitution { ref sub_var, .. } if sub_var == "w"
            ));
        }
        _ => panic!("expected IntegralVisual"),
    }

    // Clean `dx` reciprocal: `\int ln(x)/x dx` has `du/dx = 1/x`, so `dx = x\, du` (not stacked fraction!).
    let ln_sub_steps =
        generate_indefinite_integral_steps(r"\int \frac{ln(x)}{x} dx", "x").unwrap();
    match ln_sub_steps {
        MethodStepsOutput::IntegralVisual { steps, .. } => {
            assert!(
                steps[2].left_latex.contains(r"dx = x\, du"),
                "expected clean reciprocal dx = x du, got {}",
                steps[2].left_latex
            );
        }
        _ => panic!("expected IntegralVisual"),
    }

    // Tabular DI by-parts for degree >= 2: `\int (x^2 + 1)e^{2x} dx`
    let parts_steps =
        generate_indefinite_integral_steps(r"\int (x^2 + 1)e^{2x} dx", "x").unwrap();
    match parts_steps {
        MethodStepsOutput::IntegralVisual {
            method_title,
            visual,
            steps,
            ..
        } => {
            assert!(method_title.contains("Tabular"), "title={method_title}");
            assert!(matches!(
                visual,
                IntegralVisualTrace::TabularByParts { ref d_col_latex, ref i_col_latex, ref signs_positive, .. }
                    if d_col_latex.len() == 4 && i_col_latex.len() == 4 && signs_positive == &[true, false, true]
            ));
            // Pick u & dv step must have left == right (no stray `u = ... = dv = ...`)!
            assert_eq!(steps[1].left_latex, steps[1].right_latex);
            assert!(steps[1].left_latex.contains(r"\quad dv = "));
            // Diagonal step must also have left == right!
            assert_eq!(steps[2].left_latex, steps[2].right_latex);
        }
        _ => panic!("expected IntegralVisual"),
    }

    // Single-step by-parts for degree 1 & LIATE `ln`: `\int x*ln(x) dx`
    let ln_parts = generate_indefinite_integral_steps(r"\int x*ln(x) dx", "x").unwrap();
    match ln_parts {
        MethodStepsOutput::IntegralVisual {
            method_title,
            visual,
            steps,
            ..
        } => {
            assert!(method_title.contains("Parsial"), "title={method_title}");
            assert!(matches!(visual, IntegralVisualTrace::SingleByParts { .. }));
            assert_eq!(steps[1].left_latex, steps[1].right_latex);
            assert!(
                steps[1].left_latex.starts_with("u = ")
                    && steps[1].left_latex.contains("ln"),
                "got {}",
                steps[1].left_latex
            );
            assert_eq!(steps[2].left_latex, steps[2].right_latex);
            assert!(steps[3].left_latex.contains(r"u \cdot v - \int v\, du"));
        }
        _ => panic!("expected IntegralVisual"),
    }

    // Sum of substitution + constant must NOT emit a false whole-integral `u`-sub step!
    let mixed_steps =
        generate_indefinite_integral_steps(r"\int (6x*cos(x^2) + 5) dx", "x").unwrap();
    match mixed_steps {
        MethodStepsOutput::StepsList { method_title, .. } => {
            assert!(
                !method_title.contains("Substitusi"),
                "mixed sum should not claim whole-expr substitution: {method_title}"
            );
        }
        _ => panic!("expected StepsList"),
    }

    // Definite integral with u-sub: int_0^2 8x / sqrt(x^2 + 5) dx = 8*(3 - sqrt(5)) ≈ 6.11145618
    let def_u = eval_calculus_str(r"\int_{0}^{2} \frac{8x}{\sqrt{x^2 + 5}} dx", &env).unwrap();
    let def_v: f64 = def_u.display.parse().unwrap_or_else(|_| {
        parse_expr(&def_u.plain_expr)
            .unwrap()
            .eval(&env)
            .unwrap()
            .to_f64()
    });
    assert!((def_v - 8.0 * (3.0 - 5.0_f64.sqrt())).abs() < 1e-6);

    // Ensure tabular trig combining never emits ugly `+ -` (e.g. `(x^2 + 2) sin(x)` -> `2x sin(x) - x^2 cos(x)`).
    let trig_tab = eval_calculus_str(r"\int (x^2 + 2)*sin(x) dx", &env).unwrap();
    assert!(
        !trig_tab.latex.contains("+ -") && !trig_tab.plain_expr.contains("+ -"),
        "unexpected `+ -` in {}",
        trig_tab.latex
    );

    // Non-elementary integral MUST still be rejected (Zero False Confidence).
    assert!(eval_calculus_str(r"\int e^{-x^2} dx", &env).is_err());
}

#[test]
fn limits_at_positive_and_negative_infinity() {
    let env = BTreeMap::new();

    // LaTeX formatting for infinity targets.
    let tex = calculus_str_to_latex(r"\lim_{x \to -\infty} \frac{1}{x}").unwrap();
    assert!(tex.contains(r"-\infty"), "tex={tex}");
    let tex_pos = calculus_str_to_latex("lim(1/x, x, inf)").unwrap();
    assert!(tex_pos.contains(r"\infty"), "tex_pos={tex_pos}");

    // Exact rational degree rules.
    let r_eq = eval_calculus_str(r"\lim_{x \to \infty} \frac{3x^2 + 2x - 1}{x^2 - 5}", &env)
        .unwrap();
    assert!(r_eq.is_exact);
    assert_eq!(r_eq.display, "3");

    let r_lt =
        eval_calculus_str(r"\lim_{x \to \infty} \frac{4x + 1}{2x^2 + 3}", &env).unwrap();
    assert!(r_lt.is_exact);
    assert_eq!(r_lt.display, "0");

    let r_neg =
        eval_calculus_str(r"\lim_{x \to -\infty} \frac{5x^3 - x}{2x^3 + 7}", &env).unwrap();
    assert!(r_neg.is_exact);
    assert_eq!(r_neg.display, "5/2");

    // Divergent rational ratios must return honest errors.
    let div_pos = eval_calculus_str(r"\lim_{x \to \infty} \frac{x^3 + 1}{x^2 + 2}", &env);
    assert!(div_pos.is_err());
    let div_neg = eval_calculus_str(r"\lim_{x \to -\infty} \frac{x^3 + 1}{x^2 + 2}", &env);
    assert!(div_neg.is_err());

    // Transcendental & radical limits at ±∞.
    let lim_e =
        eval_calculus_str(r"\lim_{x \to \infty} (1 + \frac{1}{x})^x", &env).unwrap();
    let e_val: f64 = lim_e.display.parse().unwrap();
    assert!(
        (e_val - std::f64::consts::E).abs() < 1e-5,
        "expected e, got {e_val}"
    );

    let lim_rad_pos =
        eval_calculus_str(r"\lim_{x \to \infty} \frac{\sqrt{4x^2 + 1}}{x + 3}", &env).unwrap();
    assert_eq!(lim_rad_pos.display, "2");

    let lim_rad_neg =
        eval_calculus_str(r"\lim_{x \to -\infty} \frac{\sqrt{4x^2 + 1}}{x + 3}", &env)
            .unwrap();
    assert_eq!(lim_rad_neg.display, "-2");

    let lim_exp = eval_calculus_str(r"\lim_{x \to \infty} exp(-x)", &env).unwrap();
    assert_eq!(lim_exp.display, "0");

    let lim_atan = eval_calculus_str(r"\lim_{x \to \infty} atan(x)", &env).unwrap();
    let atan_v: f64 = lim_atan.display.parse().unwrap();
    assert!((atan_v - std::f64::consts::FRAC_PI_2).abs() < 1e-6);

    // Oscillatory & unbounded limits MUST be rejected!
    assert!(eval_calculus_str(r"\lim_{x \to \infty} sin(x)", &env).is_err());
    assert!(eval_calculus_str(r"\lim_{x \to \infty} ln(x)", &env).is_err());
}

#[test]
fn definite_integral_riemann_visual_trace_and_convergence() {
    let env = BTreeMap::new();

    // 1. Exact positive polynomial: int_0^2 (3x^2 + 2x + 1) dx = 14
    let out_pos =
        generate_definite_integral_steps(r"\int_{0}^{2} (3*x^2 + 2*x + 1) dx", &env, false)
            .unwrap();
    let MethodStepsOutput::IntegralVisual {
        summary_latex,
        visual:
            IntegralVisualTrace::DefiniteRiemann {
                is_exact,
                riemann_levels,
                has_positive,
                has_negative,
                result_f64,
                curve_points,
                shaded_points,
                ..
            },
        ..
    } = out_pos
    else {
        panic!("expected DefiniteRiemann visual for exact polynomial");
    };
    assert_eq!(summary_latex, "14");
    assert!(is_exact && has_positive && !has_negative);
    assert_eq!(riemann_levels.len(), 3);
    assert_eq!(riemann_levels[0].n, 4);
    assert_eq!(riemann_levels[2].n, 16);
    assert!((riemann_levels[2].sum - result_f64).abs() < (riemann_levels[0].sum - result_f64).abs());
    assert!(curve_points.len() >= 50 && shaded_points.len() >= 50);

    // 2. Sign-crossing curve: int_{-1}^{3} (x^3 - x) dx = 16 (both + and - regions!)
    let out_cross =
        generate_definite_integral_steps(r"\int_{-1}^{3} (x^3 - x) dx", &env, false).unwrap();
    assert!(matches!(
        out_cross,
        MethodStepsOutput::IntegralVisual {
            ref summary_latex,
            visual: IntegralVisualTrace::DefiniteRiemann {
                has_positive: true,
                has_negative: true,
                ..
            },
            ..
        } if summary_latex == "16"
    ));

    // 3. Non-elementary numerical curve: int_0^1 exp(-x^2) dx
    let out_num =
        generate_definite_integral_steps(r"\int_{0}^{1} exp(-x^2) dx", &env, true).unwrap();
    assert!(matches!(
        out_num,
        MethodStepsOutput::IntegralVisual {
            visual: IntegralVisualTrace::DefiniteRiemann {
                is_exact: false,
                ref riemann_levels,
                ..
            },
            ..
        } if riemann_levels.len() == 3
    ));

    // 4. Interactive Derivative Tangent Slider (1st & 2nd order + positive-only ln(x) domain)
    let d1_vis = generate_derivative_steps("x^3 - 3*x", "x", 1).unwrap();
    assert!(matches!(
        d1_vis,
        MethodStepsOutput::IntegralVisual {
            visual: IntegralVisualTrace::DerivativeTangent {
                order: 1,
                ref samples,
                ..
            },
            ..
        } if samples.len() >= 15
    ));
    let d2_vis = generate_derivative_steps("x^3 - 3*x", "x", 2).unwrap();
    assert!(matches!(
        d2_vis,
        MethodStepsOutput::IntegralVisual {
            visual: IntegralVisualTrace::DerivativeTangent {
                order: 2,
                d2_latex: Some(_),
                ..
            },
            ..
        }
    ));
    let d_ln = generate_derivative_steps("ln(x)", "x", 1).unwrap();
    assert!(matches!(
        d_ln,
        MethodStepsOutput::IntegralVisual {
            visual: IntegralVisualTrace::DerivativeTangent { x_min, .. },
            ..
        } if x_min > 0.0
    ));
}

#[test]
fn positivity_guard_checks_strictly_positive_expressions_and_simplifies_ln_abs() {
    for pos in [
        "5",
        "3*x^2 + 2",
        "x^2 + x + 1",
        "x^4 + 1",
        "exp(x)",
        "e^(2*x) + 1",
        "(x - 1)^2 + 1",
        "(3*x^2 + 2) * (x^2 + 1)",
    ] {
        let ast = parse_expr(pos).unwrap();
        assert!(
            is_strictly_positive_real(&ast, "x"),
            "expected `{pos}` to be strictly positive"
        );
    }

    for non_pos in [
        "0",
        "-3",
        "x",
        "2*x + 1",
        "x^2",
        "x^2 - 1",
        "x^2 + 2*x + 1",
        "x^2 + a",
    ] {
        let ast = parse_expr(non_pos).unwrap();
        assert!(
            !is_strictly_positive_real(&ast, "x"),
            "expected `{non_pos}` NOT to be strictly positive"
        );
    }

    // Positive denominator `3x^2 + 2`: drops `|...|` and emits positivity note.
    let pos_int = generate_indefinite_integral_steps("6*x / (3*x^2 + 2)", "x").unwrap();
    let MethodStepsOutput::IntegralVisual {
        summary_latex,
        steps,
        visual: IntegralVisualTrace::Substitution { final_latex, .. },
        ..
    } = pos_int
    else {
        panic!("expected Substitution visual for 6x/(3x^2+2)");
    };
    assert!(!summary_latex.contains(r"\left|"), "should strip abs: {summary_latex}");
    assert!(!final_latex.contains(r"\left|"), "visual final should strip abs: {final_latex}");
    assert!(
        steps.iter().any(|s| s.description.contains("tanda mutlak dapat dihilangkan")),
        "expected positivity explanation step: {steps:?}"
    );

    // Indefinite-sign denominator `x^2 - 1`: MUST keep `|...|`.
    let mixed_int = generate_indefinite_integral_steps("2*x / (x^2 - 1)", "x").unwrap();
    let MethodStepsOutput::IntegralVisual { summary_latex: mixed_sum, .. } = mixed_int else {
        panic!("expected Substitution visual for 2x/(x^2-1)");
    };
    assert!(
        mixed_sum.contains(r"\left|"),
        "must preserve abs for sign-changing denominator: {mixed_sum}"
    );
}

#[test]
fn routes_ln_linear_to_integration_by_parts_and_passes_ftc() {
    for expr_src in ["ln(2*x)", "ln(2*x + 3)", "4 * ln(2*x + 3)"] {
        let ast = parse_expr(expr_src).unwrap();
        let (anti, plan) = antiderivative_with_plan(&ast, "x")
            .unwrap_or_else(|| panic!("expected antiderivative for `{expr_src}`"));
        assert!(
            matches!(plan, AntiderivPlan::ByParts { .. }),
            "expected ByParts plan for `{expr_src}`, got {plan:?}"
        );
        assert!(
            verify_antiderivative_ftc(&ast, &anti, "x"),
            "FTC verification failed for `{expr_src}` -> `{}`",
            anti.to_latex()
        );

        let out = generate_indefinite_integral_steps(expr_src, "x").unwrap();
        assert!(
            matches!(
                out,
                MethodStepsOutput::IntegralVisual {
                    visual: IntegralVisualTrace::SingleByParts { .. },
                    ..
                }
            ),
            "expected SingleByParts visual for `{expr_src}`, got {out:?}"
        );
    }
}

#[test]
fn definite_integral_substitution_propagates_plan_bounds_and_show_before_eval() {
    let env = BTreeMap::new();
    let out = generate_definite_integral_steps(r"\int_{0}^{2} x * (1 + x^2)^3 dx", &env, false)
        .unwrap();
    let MethodStepsOutput::IntegralVisual {
        summary_latex,
        steps,
        ..
    } = out
    else {
        panic!("expected IntegralVisual for definite integral");
    };
    assert_eq!(summary_latex, "78");
    assert!(
        steps.iter().any(|s| s.left_latex.contains("u = 1") && s.left_latex.contains("u = 5")),
        "expected shifted u bounds 1 and 5 in steps: {steps:?}"
    );
    assert!(
        steps.iter().any(|s| !s.sub_steps.is_empty()),
        "expected sub_steps (`Dari mana?`) on definite substitution: {steps:?}"
    );
    assert!(
        steps.iter().any(|s| s.left_latex.contains("5^{4}") && s.left_latex.contains("1^{4}")),
        "expected Show-Before-Eval raw substitution 5^4 and 1^4: {steps:?}"
    );
}

#[test]
fn by_parts_x_exp_3x_omits_unit_du_simplifies_uv_and_expands_before_factoring() {
    let ast = parse_expr("x * e^(3*x)").unwrap();
    let (anti, plan) = antiderivative_with_plan(&ast, "x").unwrap();
    assert!(matches!(plan, AntiderivPlan::ByParts { .. }));
    assert!(verify_antiderivative_ftc(&ast, &anti, "x"));

    let out = generate_indefinite_integral_steps("x * e^(3*x)", "x").unwrap();
    let MethodStepsOutput::IntegralVisual { steps, .. } = out else {
        panic!("expected IntegralVisual for x*e^(3x)");
    };
    assert!(
        steps.iter().all(|s| !s.left_latex.contains(r"du = 1\, dx") && !s.left_latex.contains("du = 1 dx")),
        "must omit unit coefficient in du = dx: {steps:?}"
    );
    assert!(
        steps.iter().any(|s| s.left_latex.contains("du = dx")),
        "expected clean `du = dx` in steps: {steps:?}"
    );
    assert!(
        steps.iter().all(|s| !s.right_latex.contains(r"x \cdot \frac{1}{3} \cdot e^{3x}")),
        "must canonicalize u*v scalar to front: {steps:?}"
    );
    assert!(
        steps.iter().any(|s| s.right_latex.contains(r"\frac{1}{3}x e^{3x}")),
        "expected canonical `\\frac{{1}}{{3}}x e^{{3x}}`: {steps:?}"
    );
    assert!(
        steps.iter().any(|s| s.right_latex.contains(r"\frac{1}{9}e^{3x}")),
        "expected expanded intermediate term `\\frac{{1}}{{9}}e^{{3x}}`: {steps:?}"
    );
}

#[test]
fn derivative_quotient_rule_attaches_u_v_sub_steps() {
    let out = generate_derivative_steps("(x^2 - 4) / (x - 2)", "x", 1).unwrap();
    let (summary_latex, steps) = match out {
        MethodStepsOutput::IntegralVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } => (summary_latex, steps),
        other => panic!("unexpected derivative output: {other:?}"),
    };
    assert_eq!(summary_latex, "1", "rational quotient (x^2-4)/(x-2) derivative must simplify to 1");
    assert!(
        !steps[1].sub_steps.is_empty(),
        "quotient rule step must expose u/v sub_steps: {steps:?}"
    );
    assert!(
        steps[1].sub_steps.iter().any(|sub| sub.left_latex.contains("u =") && sub.left_latex.contains("u' =")),
        "expected u and u' declaration in sub_steps: {:?}",
        steps[1].sub_steps
    );
    assert!(
        steps[1].sub_steps.iter().any(|sub| sub.left_latex.contains("v =") && sub.left_latex.contains("v' =")),
        "expected v and v' declaration in sub_steps: {:?}",
        steps[1].sub_steps
    );
    assert!(
        steps[1].sub_steps.iter().all(|sub| !sub.left_latex.contains(r"2x \cdot \left(x - 2\right)")),
        "quotient sub_steps must not emit manual cdot before parens: {:?}",
        steps[1].sub_steps
    );
    assert!(
        steps[1].sub_steps.iter().any(|sub| sub.description.contains(r"x - 2 \neq 0")),
        "expected domain cancellation note x - 2 != 0: {:?}",
        steps[1].sub_steps
    );
}

#[test]
fn wave2_limit_lhopital_attaches_zero_over_zero_and_derivative_sub_steps() {
    let env = BTreeMap::new();
    let out = generate_limit_steps(r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}", &env).unwrap();
    let (summary_latex, steps) = match out {
        MethodStepsOutput::IntegralVisual {
            summary_latex,
            steps,
            ..
        }
        | MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } => (summary_latex, steps),
        other => panic!("unexpected limit output: {other:?}"),
    };
    assert_eq!(summary_latex, "4");
    let lhop_step = steps
        .iter()
        .find(|s| s.description.contains("L'Hôpital"))
        .expect("expected L'Hôpital step");
    assert!(
        lhop_step.description.contains(r"$\frac{0}{0}$"),
        "L'Hôpital description must wrap 0/0 in inline math: {}",
        lhop_step.description
    );
    assert_eq!(lhop_step.sub_steps.len(), 3);
    assert!(
        lhop_step.sub_steps[0].left_latex.contains(r"= \frac{0}{0}"),
        "first sub_step must prove 0/0 via substitution: {:?}",
        lhop_step.sub_steps[0]
    );
    assert!(
        lhop_step.sub_steps[1].left_latex.contains("= 2x"),
        "second sub_step must show numerator derivative = 2x: {:?}",
        lhop_step.sub_steps[1]
    );
    assert!(
        lhop_step.sub_steps[2].left_latex.contains("= 1"),
        "third sub_step must show denominator derivative = 1: {:?}",
        lhop_step.sub_steps[2]
    );
    assert!(lhop_step.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()));
}

#[test]
fn wave4_stationary_points_attach_solve_and_show_before_eval_sub_steps() {
    let env = BTreeMap::new();
    // f(x) = x^3 - 3x^2 + 2 -> f'(x) = 3x^2 - 6x = 0 -> x = 0 (max, y=2), x = 2 (min, y=-2)
    let out = generate_stationary_points_steps("x^3 - 3*x^2 + 2", "x", &env).unwrap();
    let steps = match out {
        MethodStepsOutput::IntegralVisual { steps, .. }
        | MethodStepsOutput::StepsList { steps, .. } => steps,
        other => panic!("unexpected stationary output: {other:?}"),
    };
    assert!(steps.len() >= 6);
    for st in &steps {
        assert_eq!(st.description.matches('$').count() % 2, 0, "unbalanced `$` in {}", st.description);
        assert!(
            !st.description.contains('→'),
            "ASCII arrow leaked into description: {}",
            st.description
        );
        assert!(st.sub_steps.len() <= 8, "sub_steps exceed cap: {}", st.sub_steps.len());
        for sub in &st.sub_steps {
            assert!(sub.sub_steps.is_empty(), "sub_steps must stay 1-level flat");
            assert_eq!(sub.description.matches('$').count() % 2, 0);
        }
    }
    // Step 2 solves f'(x) = 0 with quadratic sub_steps (a,b,c + D + ABC + roots)
    assert!(
        steps[2].sub_steps.len() >= 3,
        "f'(x)=0 step must expose solving sub_steps: {:?}",
        steps[2].sub_steps
    );
    assert!(
        steps[2].sub_steps.iter().any(|s| s.left_latex.contains("D =")),
        "expected discriminant sub_step in f'(x)=0: {:?}",
        steps[2].sub_steps
    );
    // Critical point steps expose Show-Before-Eval f(x0) and f''(x0)
    let crit_steps: Vec<&LinearStep> = steps
        .iter()
        .filter(|s| s.kind == LinearStepKind::Conclude)
        .collect();
    assert_eq!(crit_steps.len(), 2);
    for cs in crit_steps {
        assert_eq!(cs.sub_steps.len(), 3);
        assert!(
            cs.sub_steps[0].left_latex.contains(r"f\left("),
            "expected Show-Before-Eval f(x0): {:?}",
            cs.sub_steps[0]
        );
        assert!(
            cs.sub_steps[1].left_latex.contains(r"f''\left("),
            "expected Show-Before-Eval f''(x0): {:?}",
            cs.sub_steps[1]
        );
    }

    // Also test linear f'(x) = 0 case: f(x) = x^2 - 4x + 5 -> f'(x) = 2x - 4 = 0 -> x = 2
    let out_lin = generate_stationary_points_steps("x^2 - 4*x + 5", "x", &env).unwrap();
    let lin_steps = match out_lin {
        MethodStepsOutput::IntegralVisual { steps, .. }
        | MethodStepsOutput::StepsList { steps, .. } => steps,
        other => panic!("unexpected stationary output: {other:?}"),
    };
    assert!(!lin_steps[2].sub_steps.is_empty(), "linear f'(x)=0 must expose isolation sub_steps");
}

#[test]
fn differentiates_log_base_and_reciprocal_trig_accurately() {
    let empty_f64 = BTreeMap::new();
    let cases = [
        ("log_2(x)", 2.5_f64),
        ("log_2(3*x + 1)", 1.5_f64),
        ("sec(x)", 0.7_f64),
        ("csc(x)", 0.9_f64),
        ("cot(x)", 0.8_f64),
        ("sec(2*x)", 0.4_f64),
    ];
    let h = 1e-6;
    for (src, x0) in cases {
        let f = parse_expr(src).unwrap();
        let df = differentiate_expr(&f, "x")
            .unwrap_or_else(|e| panic!("differentiate `{src}` failed: {e}"));
        let analytic = df.eval_f64("x", x0, &empty_f64);
        let numeric = (f.eval_f64("x", x0 + h, &empty_f64) - f.eval_f64("x", x0 - h, &empty_f64))
            / (2.0 * h);
        assert!(
            (analytic - numeric).abs() < 1e-5,
            "derivative mismatch for `{src}` (df = `{}`): analytic={analytic}, numeric={numeric}",
            df.to_latex()
        );
    }
}
