use super::*;

#[test]
fn solves_user_linear_equations_with_any_variable_name() {
    let empty = BTreeMap::new();

    // Exact case from user's screenshot: 20 + x + 10 = 90 => x = 60
    let r1 = solve_equation_str("20 + x + 10 = 90", &empty).unwrap();
    assert_eq!(r1.display_summary(), "x = 60");
    assert!(r1.steps().unwrap().len() >= 3);

    // User's example: 10 + b + 10 = 30 => b = 10
    let r2 = solve_equation_str("10 + b + 10 = 30", &empty).unwrap();
    assert_eq!(r2.display_summary(), "b = 10");

    // Parentheses distribution: 2(x + 3) = 5x - 6 => x = 4
    let r3 = solve_equation_str("2(x + 3) = 5x - 6", &empty).unwrap();
    assert_eq!(r3.display_summary(), "x = 4");

    // Uses existing board variables reactively: a = 5, a + b + 10 = 30 => b = 15
    let mut env = BTreeMap::new();
    env.insert("a".to_string(), ExactValue::from_int(5));
    let r4 = solve_equation_str("a + b + 10 = 30", &env).unwrap();
    assert_eq!(r4.display_summary(), "b = 15");

    // Regression: `10 + a = 9` solves for `a = -1` even if `env` has `a = 5`!
    let r5 = solve_equation_str("10 + a = 9", &env).unwrap();
    assert_eq!(r5.display_summary(), "a = -1");
    assert!(r5.steps().unwrap().len() >= 2);
}

#[test]
fn solves_quadratic_equations_with_exact_radicals_and_truth_checks() {
    let empty = BTreeMap::new();

    let q1 = solve_equation_str("x^2 - 5x + 6 = 0", &empty).unwrap();
    assert_eq!(q1.display_summary(), "x₁ = 2, x₂ = 3");

    let q2 = solve_equation_str("x^2 - 2 = 0", &empty).unwrap();
    assert_eq!(q2.display_summary(), "x₁ = -√2, x₂ = √2");

    let q3 = solve_equation_str("x^2 + 1 = 0", &empty).unwrap();
    assert_eq!(q3.display_summary(), "Tidak ada akar real");

    let t1 = solve_equation_str("10 + 10 = 20", &empty).unwrap();
    assert!(matches!(t1, EquationOutcome::TruthCheck { is_true: true, .. }));

    let t2 = solve_equation_str("10 + 10 = 25", &empty).unwrap();
    assert!(matches!(t2, EquationOutcome::TruthCheck { is_true: false, .. }));
}

#[test]
fn collects_domain_constraints_and_filters_extraneous_roots() {
    let empty = BTreeMap::new();

    // 1. Logarithmic numerus & variable base constraints
    let log_ast = parse_expr(r"\log_{2}(x - 1)").unwrap();
    let log_cs = collect_domain_constraints(&log_ast, "x");
    assert_eq!(log_cs.len(), 1);
    assert!(matches!(log_cs[0], DomainConstraint::NumerusPositive { .. }));
    assert_eq!(log_cs[0].condition_latex(), "x - 1 > 0");

    let log_res = filter_roots_by_domain(
        &[
            ExactValue::from_int(0),
            ExactValue::from_int(1),
            ExactValue::from_int(3),
        ],
        &log_cs,
        "x",
        &empty,
    );
    assert_eq!(log_res.valid, vec![ExactValue::from_int(3)]);
    assert_eq!(log_res.rejected.len(), 2);
    assert_eq!(log_res.rejected[0].value, ExactValue::from_int(0));
    assert_eq!(log_res.rejected[1].value, ExactValue::from_int(1));
    for rej in &log_res.rejected {
        assert_eq!(rej.reason.matches('$').count() % 2, 0);
        assert!(!rej.condition_latex.contains('≠'));
        assert!(!rej.condition_latex.contains('≥'));
    }

    // Variable base log_x(x + 2) yields both LogBaseValid and NumerusPositive
    let vbase = parse_expr(r"\log_{x}(x + 2)").unwrap();
    let vbase_cs = collect_domain_constraints(&vbase, "x");
    assert!(vbase_cs.iter().any(|c| matches!(c, DomainConstraint::LogBaseValid { .. })));
    assert!(vbase_cs.iter().any(|c| matches!(c, DomainConstraint::NumerusPositive { .. })));
    let vbase_res = filter_roots_by_domain(
        &[ExactValue::from_int(1), ExactValue::from_int(2)],
        &vbase_cs,
        "x",
        &empty,
    );
    assert_eq!(vbase_res.valid, vec![ExactValue::from_int(2)]);
    assert_eq!(vbase_res.rejected.len(), 1);

    // 2. Radical equation `\sqrt{2x + 3} = x`: candidates [3, -1, -2]
    //    -2 fails RadicandNonNegative; -1 passes radicand >= 0 but fails plug-back (1 != -1); 3 is valid!
    let lhs = parse_expr("sqrt(2*x + 3)").unwrap();
    let rhs = parse_expr("x").unwrap();
    let rad_cs = collect_domain_constraints(&lhs, "x");
    assert_eq!(rad_cs.len(), 1);
    assert!(matches!(rad_cs[0], DomainConstraint::RadicandNonNegative { .. }));
    assert_eq!(rad_cs[0].condition_latex(), r"2x + 3 \ge 0");

    let rad_res = filter_roots_with_equation_check(
        &[
            ExactValue::from_int(3),
            ExactValue::from_int(-1),
            ExactValue::from_int(-2),
        ],
        &lhs,
        &rhs,
        &rad_cs,
        "x",
        &empty,
    );
    assert_eq!(rad_res.valid, vec![ExactValue::from_int(3)]);
    assert_eq!(rad_res.rejected.len(), 2);
    assert!(rad_res.rejected.iter().any(|r| r.value == ExactValue::from_int(-2) && r.constraint.is_some()));
    assert!(rad_res.rejected.iter().any(|r| r.value == ExactValue::from_int(-1) && r.constraint.is_none() && r.condition_latex.contains(r"\neq")));

    // 3. Rational denominator constraint
    let rat = parse_expr(r"\frac{x + 1}{x - 2}").unwrap();
    let rat_cs = collect_domain_constraints(&rat, "x");
    assert_eq!(rat_cs.len(), 1);
    assert!(matches!(rat_cs[0], DomainConstraint::DenominatorNonZero { .. }));
    let rat_res = filter_roots_by_domain(
        &[ExactValue::from_int(2), ExactValue::from_int(5)],
        &rat_cs,
        "x",
        &empty,
    );
    assert_eq!(rat_res.valid, vec![ExactValue::from_int(5)]);
    assert_eq!(rat_res.rejected.len(), 1);
}

#[test]
fn formats_periodic_equation_outcome_katex_strict() {
    let deg_out = EquationOutcome::Periodic {
        variable: "x".to_string(),
        principal_roots: vec![ExactValue::from_int(30), ExactValue::from_int(150)],
        principal_latex: Vec::new(),
        period_latex: r"360^\circ".to_string(),
        angle_unit: AngleUnit::Deg,
        steps: Vec::new(),
    };
    let deg_tex = deg_out.to_latex();
    assert_eq!(
        deg_tex,
        r"x = 30^\circ + k \cdot 360^\circ \;\text{atau}\; x = 150^\circ + k \cdot 360^\circ,\; k \in \mathbb{Z}"
    );
    assert!(deg_out.is_exact());
    assert!(deg_out.steps().is_some());
    for forbidden in ['°', 'π', '∈', 'ℤ', '·', '×'] {
        assert!(!deg_tex.contains(forbidden), "raw unicode `{forbidden}` in `{deg_tex}`");
    }

    let rad_out = EquationOutcome::Periodic {
        variable: "x".to_string(),
        principal_roots: Vec::new(),
        principal_latex: vec![r"\frac{\pi}{6}".to_string(), r"\frac{5\pi}{6}".to_string()],
        period_latex: r"2\pi".to_string(),
        angle_unit: AngleUnit::Rad,
        steps: Vec::new(),
    };
    let rad_tex = rad_out.to_latex();
    assert_eq!(
        rad_tex,
        r"x = \frac{\pi}{6} + k \cdot 2\pi \;\text{atau}\; x = \frac{5\pi}{6} + k \cdot 2\pi,\; k \in \mathbb{Z}"
    );
    for forbidden in ['°', 'π', '∈', 'ℤ', '·', '×'] {
        assert!(!rad_tex.contains(forbidden), "raw unicode `{forbidden}` in `{rad_tex}`");
    }

    let empty_out = EquationOutcome::Periodic {
        variable: "x".to_string(),
        principal_roots: Vec::new(),
        principal_latex: Vec::new(),
        period_latex: r"2\pi".to_string(),
        angle_unit: AngleUnit::Rad,
        steps: Vec::new(),
    };
    assert_eq!(empty_out.to_latex(), r"\text{Tidak ada solusi real}");
}

#[test]
fn solves_exponential_logarithmic_irrational_and_periodic_trig_equations() {
    use crate::expr::with_angle_unit;
    let empty = BTreeMap::new();

    // 1. Exponential equations
    let e1 = solve_equation_str("2^(2*x - 1) = 32", &empty).unwrap();
    assert!(matches!(&e1, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots == &vec![ExactValue::from_int(3)]));

    let e2 = solve_equation_str("4^(x + 1) = 8^(x - 1)", &empty).unwrap();
    assert!(matches!(&e2, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots == &vec![ExactValue::from_int(5)]));

    let e3 = solve_equation_str("3^(x^2 - 4) = 1", &empty).unwrap();
    assert!(matches!(&e3, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots == &vec![ExactValue::from_int(-2), ExactValue::from_int(2)]));

    let e4 = solve_equation_str("2^x = 5", &empty).unwrap();
    assert!(matches!(&e4, EquationOutcome::ExactRoots { family, symbolic_latex: Some(tex), roots, .. } if family == "exp" && tex.contains(r"\log_{2}") && roots.len() == 1));

    let e5 = solve_equation_str("2^x = -4", &empty).unwrap();
    assert!(matches!(&e5, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots.is_empty()));

    let e6 = solve_equation_str("2^(2*x) - 5*2^x + 4 = 0", &empty).unwrap();
    assert!(matches!(&e6, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots == &vec![ExactValue::zero(), ExactValue::from_int(2)]));

    let e7 = solve_equation_str("2^(2*x) - 2^x - 6 = 0", &empty).unwrap();
    // u = 3 (accepted), u = -2 (rejected) -> 1 valid root x = log_2(3)
    assert!(matches!(&e7, EquationOutcome::ExactRoots { family, roots, .. } if family == "exp" && roots.len() == 1));

    // 2. Logarithmic equations (including extraneous-root filtering!)
    let l1 = solve_equation_str(r"\log_{2}(x - 1) = 3", &empty).unwrap();
    assert!(matches!(&l1, EquationOutcome::ExactRoots { family, roots, .. } if family == "log" && roots == &vec![ExactValue::from_int(9)]));

    let l2 = solve_equation_str(r"\log_{2}(x + 3) = \log_{2}(2*x - 1)", &empty).unwrap();
    assert!(matches!(&l2, EquationOutcome::ExactRoots { family, roots, .. } if family == "log" && roots == &vec![ExactValue::from_int(4)]));

    let l3 = solve_equation_str(r"\log_{2}(x - 1) + \log_{2}(x + 1) = 3", &empty).unwrap();
    // x^2 - 1 = 8 -> x = 3 or x = -3; x = -3 MUST be rejected as extraneous!
    assert!(matches!(&l3, EquationOutcome::ExactRoots { family, roots, .. } if family == "log" && roots == &vec![ExactValue::from_int(3)]));

    let l4 = solve_equation_str(r"\log_{3}(x + 2) - \log_{3}(x - 2) = 1", &empty).unwrap();
    // (x + 2)/(x - 2) = 3 -> x + 2 = 3x - 6 -> x = 4
    assert!(matches!(&l4, EquationOutcome::ExactRoots { family, roots, .. } if family == "log" && roots == &vec![ExactValue::from_int(4)]));

    // 3. Irrational (square root) equations (including extraneous-root plug-back!)
    let r1 = solve_equation_str("sqrt(2*x + 3) = x", &empty).unwrap();
    // x = 3 valid, x = -1 MUST be rejected!
    assert!(matches!(&r1, EquationOutcome::ExactRoots { family, roots, .. } if family == "radical" && roots == &vec![ExactValue::from_int(3)]));

    let r2 = solve_equation_str("sqrt(x + 2) = -3", &empty).unwrap();
    assert!(matches!(&r2, EquationOutcome::ExactRoots { family, roots, .. } if family == "radical" && roots.is_empty()));

    let r3 = solve_equation_str("sqrt(2*x + 1) = sqrt(x + 4)", &empty).unwrap();
    assert!(matches!(&r3, EquationOutcome::ExactRoots { family, roots, .. } if family == "radical" && roots == &vec![ExactValue::from_int(3)]));

    // 4. Periodic Trigonometric equations (Deg & Rad + out-of-range guard)
    with_angle_unit(AngleUnit::Deg, || {
        let t1 = solve_equation_str("2*sin(x) - 1 = 0", &empty).unwrap();
        assert!(matches!(
            &t1,
            EquationOutcome::Periodic { principal_roots, period_latex, .. }
            if principal_roots == &vec![ExactValue::from_int(30), ExactValue::from_int(150)]
                && period_latex == r"360^\circ"
        ));

        let t2 = solve_equation_str("sqrt(2)*cos(2*x) - 1 = 0", &empty).unwrap();
        assert!(matches!(
            &t2,
            EquationOutcome::Periodic { period_latex, principal_roots, .. }
            if period_latex == r"180^\circ" && principal_roots.len() == 2
        ));

        let t3 = solve_equation_str("sin(x) = 2", &empty).unwrap();
        assert!(matches!(&t3, EquationOutcome::ExactRoots { family, roots, .. } if family == "trig" && roots.is_empty()));
    });

    with_angle_unit(AngleUnit::Rad, || {
        let t_rad = solve_equation_str("2*sin(x) - 1 = 0", &empty).unwrap();
        assert!(matches!(
            &t_rad,
            EquationOutcome::Periodic { principal_latex, period_latex, .. }
            if principal_latex == &vec![r"\frac{\pi}{6}".to_string(), r"\frac{5\pi}{6}".to_string()]
                && period_latex == r"2\pi"
        ));
    });
}
