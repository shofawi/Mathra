use std::collections::BTreeMap;

use crate::exact::ExactValue;

use super::{
    available_conditional_methods, eval_conditional_str, eval_conditional_with_method,
    is_conditional_str, parse_conditional,
};

fn assert_flat_substeps(steps: &[crate::steps::LinearStep]) {
    for st in steps {
        for sub in &st.sub_steps {
            assert!(
                sub.sub_steps.is_empty(),
                "sub_steps must remain strictly 1-level flat, found nested sub_steps in: {}",
                sub.description
            );
        }
    }
}

#[test]
fn parses_jika_respecting_nested_commas_and_semicolons() {
    assert!(is_conditional_str("jika(x + 1/x = 4, x^2 + 1/x^2)"));
    assert!(is_conditional_str("JIKA(m^2 = 64 ; m > 0, n^2)"));
    assert!(!is_conditional_str("2*x + 5 = 11"));
    assert!(!is_conditional_str("jika_func(x)"));

    let p = parse_conditional("jika(a = log(2, 8) ; b = 4, a + b)").expect("nested comma");
    assert_eq!(p.conditions, vec!["a = log(2, 8)", "b = 4"]);
    assert_eq!(p.target, "a + b");
}

#[test]
fn path_a_reciprocal_plus_and_minus_powers_2_3_4_and_root_verify() {
    let env = BTreeMap::new();

    // x + 1/x = 4 -> x^2 + 1/x^2 = 14
    let r1 = eval_conditional_str("jika(x + 1/x = 4, x^2 + 1/x^2)", &env).expect("recip + sq");
    assert_eq!(r1.answer_values, vec![ExactValue::from_int(14)]);
    assert_flat_substeps(&r1.steps);

    // x - 1/x = 3 -> x^2 + 1/x^2 = 11 (sign warning +2!)
    let r2 = eval_conditional_str("jika(x - 1/x = 3, x^2 + 1/x^2)", &env).expect("recip - sq");
    assert_eq!(r2.answer_values, vec![ExactValue::from_int(11)]);
    assert!(
        r2.steps
            .iter()
            .flat_map(|s| s.sub_steps.iter())
            .any(|sub| sub.description.contains("+2")),
        "expected sign warning (+2) in Dari mana?"
    );
    assert_flat_substeps(&r2.steps);

    // Reversed order 1/m + m = 5 -> m^3 + 1/m^3 = 125 - 15 = 110
    let r3 = eval_conditional_str("jika(1/m + m = 5, m^3 + 1/m^3)", &env).expect("recip + cube");
    assert_eq!(r3.answer_values, vec![ExactValue::from_int(110)]);

    // a - 1/a = 2 -> a^3 - 1/a^3 = 8 + 6 = 14
    let r4 = eval_conditional_str("jika(a - 1/a = 2, a^3 - 1/a^3)", &env).expect("recip - cube");
    assert_eq!(r4.answer_values, vec![ExactValue::from_int(14)]);

    // x + 1/x = 3 -> x^2 + 1/x^2 = 7 -> x^4 + 1/x^4 = 47
    let r5 = eval_conditional_str("jika(x + 1/x = 3, x^4 + 1/x^4)", &env).expect("recip 4th");
    assert_eq!(r5.answer_values, vec![ExactValue::from_int(47)]);

    // Secondary method: Verifikasi Substitusi Akar must be offered and yield 14 as well
    let methods = available_conditional_methods("jika(x + 1/x = 4, x^2 + 1/x^2)", &env);
    assert!(methods.iter().any(|m| m.id == "cond_identity"));
    assert!(methods.iter().any(|m| m.id == "cond_reciprocal_verify"));
    let v = eval_conditional_with_method(
        "jika(x + 1/x = 4, x^2 + 1/x^2)",
        "cond_reciprocal_verify",
        &env,
    )
    .expect("root verify");
    assert_eq!(v.answer_values, vec![ExactValue::from_int(14)]);
}

#[test]
fn path_a_symmetric_block_and_homogeneous_ratio() {
    let env = BTreeMap::new();

    // Symmetric: a + b = 7 ; a*b = 10 -> a^2 + b^2 = 29, (a-b)^2 = 9, a^3 + b^3 = 133, 1/a + 1/b = 7/10, a/b + b/a = 29/10
    assert_eq!(
        eval_conditional_str("jika(a + b = 7 ; a*b = 10, a^2 + b^2)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_int(29)]
    );
    assert_eq!(
        eval_conditional_str("jika(a + b = 7 ; a*b = 10, (a - b)^2)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_int(9)]
    );
    assert_eq!(
        eval_conditional_str("jika(a + b = 7 ; a*b = 10, a^3 + b^3)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_int(133)]
    );
    assert_eq!(
        eval_conditional_str("jika(a + b = 7 ; a*b = 10, 1/a + 1/b)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_ratio(7, 10).unwrap()]
    );
    assert_eq!(
        eval_conditional_str("jika(a + b = 7 ; a*b = 10, a/b + b/a)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_ratio(29, 10).unwrap()]
    );
    assert_eq!(
        eval_conditional_str("jika(a - b = 3 ; a*b = 4, a^3 - b^3)", &env)
            .unwrap()
            .answer_values,
        vec![ExactValue::from_int(63)]
    );

    // Block multiple: x^2 + 3x = 5 -> 2x^2 + 6x - 1 = 9
    let blk = eval_conditional_str("jika(x^2 + 3*x = 5, 2*x^2 + 6*x - 1)", &env).unwrap();
    assert_eq!(blk.answer_values, vec![ExactValue::from_int(9)]);
    assert_eq!(blk.method_title, "Substitusi Blok Langsung");

    // Homogeneous ratio: a/b = 2/3 -> (2a + b)/(a - b) = (4/3 + 1)/(2/3 - 1) = (7/3)/(-1/3) = -7
    let rat = eval_conditional_str("jika(a/b = 2/3, (2*a + b)/(a - b))", &env).unwrap();
    assert_eq!(rat.answer_values, vec![ExactValue::from_int(-7)]);
    assert_eq!(rat.method_title, "Substitusi Rasio Homogen");
}

#[test]
fn path_b_video1_video2_domain_filter_and_spldv() {
    let env = BTreeMap::new();

    // Video 1: x^2 + x^2 = 50 ; a^2 * x = 45 -> x - a = 2 atau 8 (x = -5 pruned as non-real)
    let v1 = eval_conditional_str("jika(x^2 + x^2 = 50 ; a^2 * x = 45, x - a)", &env)
        .expect("video 1");
    let mut vals1: Vec<i64> = v1.answer_values.iter().map(|v| v.to_f64().round() as i64).collect();
    vals1.sort();
    assert_eq!(vals1, vec![2, 8]);
    assert!(
        v1.steps.iter().any(|s| s.description.contains("gugur")),
        "expected pruned non-real branch note in Video 1 steps"
    );
    assert_flat_substeps(&v1.steps);

    // Video 2: m^2 = 64 ; m + m*n = 64 -> n^2 = 49 atau 81
    let v2 = eval_conditional_str("jika(m^2 = 64 ; m + m*n = 64, n^2)", &env).expect("video 2");
    let mut vals2: Vec<i64> = v2.answer_values.iter().map(|v| v.to_f64().round() as i64).collect();
    vals2.sort();
    assert_eq!(vals2, vec![49, 81]);
    assert_flat_substeps(&v2.steps);

    // Video 2 with domain filter m > 0 -> only 49
    let v2f = eval_conditional_str("jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)", &env)
        .expect("video 2 filtered");
    assert_eq!(v2f.answer_values, vec![ExactValue::from_int(49)]);
    assert!(
        v2f.steps.iter().any(|s| s.description.contains("gugur")),
        "expected domain filter pruning reason for m = -8"
    );

    // SPLDV + target: 2x + 3y = 12 ; x - y = 1 -> 3x + y = 11
    let sys = eval_conditional_str("jika(2*x + 3*y = 12 ; x - y = 1, 3*x + y)", &env)
        .expect("spldv target");
    assert_eq!(sys.answer_values, vec![ExactValue::from_int(11)]);
}

#[test]
fn path_c_single_equation_fallback_and_branch_cap_guard() {
    let env = BTreeMap::new();

    // Path C: 2x - 1 = 5 -> 3x^2 + 2x = 33
    let r = eval_conditional_str("jika(2*x - 1 = 5, 3*x^2 + 2*x)", &env).expect("path c");
    assert_eq!(r.answer_values, vec![ExactValue::from_int(33)]);
    assert_flat_substeps(&r.steps);

    // Anti-OOM branch cap: 5 independent quadratic splits = 2^5 = 32 > 16 must fail cleanly
    let oom = eval_conditional_str(
        "jika(a^2 = 1 ; b^2 = 1 ; c^2 = 1 ; d^2 = 1 ; f^2 = 1, a + b + c + d + f)",
        &env,
    );
    assert!(oom.is_err(), "branch explosion beyond 16 active branches must be rejected");
}

#[test]
fn hardening_approx_branch_no_false_precision_no_double_equals_and_nonreal_reciprocal() {
    let env = BTreeMap::new();

    // 1. Numeric fallback branch (`x^4 = 50 ; a^2 * x = 45, x - a`):
    //    MUST use `\approx`, MUST NOT produce fake huge rational denominators like `664787` / `3323935`,
    //    and MUST NOT emit `Cabang sah =` double equals.
    let approx = eval_conditional_str("jika(x^4 = 50 ; a^2 * x = 45, x - a)", &env)
        .expect("numeric branch solve");
    assert_eq!(approx.answer_values.len(), 2);
    assert!(
        approx.summary_latex.contains(r"\approx") && !approx.summary_latex.contains('='),
        "approx summary must use \\approx without =: {}",
        approx.summary_latex
    );
    for st in &approx.steps {
        let joined = format!("{} {} {}", st.description, st.left_latex, st.right_latex);
        assert!(
            !joined.contains("664787") && !joined.contains("3323935") && !joined.contains(r"\frac"),
            "false precision fraction leaked into approx branch step: {joined}"
        );
        assert!(
            !(st.left_latex == r"\text{Cabang sah}" && !st.right_latex.is_empty()),
            "Cabang sah must not split into left/right causing double `=`: {st:?}"
        );
        assert!(
            !(st.left_latex == r"\text{Cabang gugur}" && !st.right_latex.is_empty()),
            "Cabang gugur must not split into left/right causing double `=`: {st:?}"
        );
    }
    // Check numeric accuracy against exact real roots x = 50^(1/4), a = ±sqrt(45 / 50^(1/4)).
    let x_true = 50.0_f64.powf(0.25);
    let a_true = (45.0 / x_true).sqrt();
    let mut got: Vec<f64> = approx.answer_values.iter().map(ExactValue::to_f64).collect();
    got.sort_by(|a, b| a.total_cmp(b));
    let mut want = vec![x_true - a_true, x_true + a_true];
    want.sort_by(|a, b| a.total_cmp(b));
    assert!((got[0] - want[0]).abs() < 1e-6, "approx root 0 mismatch: {got:?} vs {want:?}");
    assert!((got[1] - want[1]).abs() < 1e-6, "approx root 1 mismatch: {got:?} vs {want:?}");

    // 2. Pure exact multi-branch (`x^2 + x^2 = 50 ; a^2 * x = 45, x - a`) stays exact with `=`
    //    and uses `\text{Cabang sah: }` (no double `=`).
    let exact = eval_conditional_str("jika(x^2 + x^2 = 50 ; a^2 * x = 45, x - a)", &env).unwrap();
    assert!(exact.summary_latex.contains('=') && !exact.summary_latex.contains(r"\approx"));
    assert!(
        exact
            .steps
            .iter()
            .any(|s| s.left_latex.starts_with(r"\text{Cabang sah: }") && s.right_latex.is_empty()),
        "expected clean `Cabang sah: ...` single-side label"
    );

    // 3. Non-real reciprocal `jika(x + 1/x = 1, x^2 + 1/x^2)`:
    //    `cond_identity` includes complex-domain note; `cond_reciprocal_verify` fails cleanly without panic.
    let nr = eval_conditional_with_method("jika(x + 1/x = 1, x^2 + 1/x^2)", "cond_identity", &env)
        .expect("cond_identity complex domain");
    assert_eq!(nr.answer_values, vec![ExactValue::from_int(-1)]);
    assert!(
        nr.steps
            .last()
            .unwrap()
            .description
            .contains("kompleks"),
        "expected complex-domain note on x + 1/x = 1"
    );
    assert!(
        eval_conditional_with_method("jika(x + 1/x = 1, x^2 + 1/x^2)", "cond_reciprocal_verify", &env)
            .is_err(),
        "cond_reciprocal_verify must cleanly reject non-real reciprocal"
    );

    // 4. Fractional reciprocal `jika(x + 1/x = 5/2, x^2 + 1/x^2)` stays exact 17/4 with clean parens.
    let frac = eval_conditional_str("jika(x + 1/x = 5/2, x^2 + 1/x^2)", &env).unwrap();
    assert_eq!(frac.answer_values, vec![ExactValue::from_ratio(17, 4).unwrap()]);
    assert!(frac.summary_latex.contains(r"\frac{17}{4}"));
    assert!(
        frac.steps
            .iter()
            .any(|s| s.right_latex.contains(r"\left(\frac{5}{2}\right)^2")),
        "fractional k must be parenthesized before squaring"
    );
}
