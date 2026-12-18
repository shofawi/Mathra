use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::{eval_str, parse_expr};
use crate::methods::{MethodStepsOutput, available_methods, generate_steps_by_method};

use super::algebraic::{
    ID_ADJ_SUBST, ID_DIFF_SQUARES, ID_DIST_NICE, ID_EXP_SAME_BASE, ID_PERFECT_SQ_NUM,
};
use super::mental_arith::{
    ID_COMP_9_BASE10, ID_COMP_POW2, ID_MIDPOINT_DIFF_SQ, ID_MUL_11, ID_NIKHILAM, ID_PERCENT_TIU,
    ID_SAME_TENS_SUM10,
};
use super::radicals::{ID_NESTED_RADICAL, ID_ROOT_DIGIT_BLOCK};
use super::{available_shortcut_methods, generate_shortcut_steps};

fn empty_env() -> BTreeMap<String, ExactValue> {
    BTreeMap::new()
}

fn unwrap_steps(out: MethodStepsOutput) -> (String, Vec<crate::steps::LinearStep>) {
    match out {
        MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } => (summary_latex, steps),
        other => panic!("expected StepsList, got {other:?}"),
    }
}

fn assert_flat_substeps(steps: &[crate::steps::LinearStep]) {
    for st in steps {
        for sub in &st.sub_steps {
            assert!(
                sub.sub_steps.is_empty(),
                "sub_steps must stay strictly 1-level flat"
            );
        }
    }
}

#[test]
fn cluster_a_exponents_and_algebraic_identities() {
    let env = empty_env();

    // 1. Same base identical powers (`3^8 + 3^8 + 3^8` = 19683)
    let (sum, steps) = unwrap_steps(generate_shortcut_steps("3^8 + 3^8 + 3^8", ID_EXP_SAME_BASE, &env).unwrap());
    assert_eq!(sum, "19683");
    assert!(!steps[0].sub_steps.is_empty());
    assert_flat_substeps(&steps);

    // 1b. Huge exponent anti-OOM (`2^200 + 2^200` -> `2^{201}`)
    let (sum_big, steps_big) = unwrap_steps(generate_shortcut_steps("2^200 + 2^200", ID_EXP_SAME_BASE, &env).unwrap());
    assert_eq!(sum_big, "2^{201}");
    assert_flat_substeps(&steps_big);

    // 1c. Different exponents same base (`2^10 + 2^8` = 1280)
    let (sum_mix, _) = unwrap_steps(generate_shortcut_steps("2^10 + 2^8", ID_EXP_SAME_BASE, &env).unwrap());
    assert_eq!(sum_mix, "1280");

    // 2. Difference of squares (`15^2 - 14^2`, `2026^2 - 2025^2`)
    let (ds1, _) = unwrap_steps(generate_shortcut_steps("15^2 - 14^2", ID_DIFF_SQUARES, &env).unwrap());
    assert_eq!(ds1, "29");
    let (ds2, _) = unwrap_steps(generate_shortcut_steps("2026^2 - 2025^2", ID_DIFF_SQUARES, &env).unwrap());
    assert_eq!(ds2, "4051");

    // 3. Adjacent substitution (`2026 * 2024 - 2025^2` = -1)
    let (adj, _) = unwrap_steps(generate_shortcut_steps("2026 * 2024 - 2025^2", ID_ADJ_SUBST, &env).unwrap());
    assert_eq!(adj, "-1");

    // 4. Perfect square numeric (`47^2 + 2*47*3 + 3^2` = 2500 & pre-multiplied `47^2 + 282 + 3^2`)
    let (ps1, _) = unwrap_steps(generate_shortcut_steps("47^2 + 2*47*3 + 3^2", ID_PERFECT_SQ_NUM, &env).unwrap());
    assert_eq!(ps1, "2500");
    let (ps2, _) = unwrap_steps(generate_shortcut_steps("47^2 + 282 + 3^2", ID_PERFECT_SQ_NUM, &env).unwrap());
    assert_eq!(ps2, "2500");

    // 5. Distributive nice (`37 * 64 + 37 * 36` = 3700)
    let (dist, _) = unwrap_steps(generate_shortcut_steps("37 * 64 + 37 * 36", ID_DIST_NICE, &env).unwrap());
    assert_eq!(dist, "3700");
}

#[test]
fn cluster_b_mental_arith_and_tiu_percents() {
    let env = empty_env();

    let cases = [
        ("68 * 11", ID_MUL_11, "748"),
        ("35^2", ID_SAME_TENS_SUM10, "1225"),
        ("43 * 47", ID_SAME_TENS_SUM10, "2021"),
        ("48 * 52", ID_MIDPOINT_DIFF_SQ, "2496"),
        ("97 * 96", ID_NIKHILAM, "9312"),
        ("104 * 106", ID_NIKHILAM, "11024"),
        ("47 * 99", ID_COMP_9_BASE10, "4653"),
        ("10000 - 3478", ID_COMP_9_BASE10, "6522"),
        ("84 * 25", ID_COMP_POW2, "2100"),
        ("360 / 5", ID_COMP_POW2, "72"),
        ("37.5% * 64", ID_PERCENT_TIU, "24"),
        ("16% * 25", ID_PERCENT_TIU, "4"),
    ];

    for (expr, id, expected) in cases {
        let (last, steps) = unwrap_steps(
            generate_shortcut_steps(expr, id, &env)
                .unwrap_or_else(|e| panic!("failed {expr} ({id}): {e}")),
        );
        assert!(
            last == expected || last.ends_with(&format!("= {expected}")),
            "unexpected result for {expr} ({id}): got {last}, expected {expected}"
        );
        assert_flat_substeps(&steps);
        // Cross-check against standard exact evaluator.
        let std_val = eval_str(expr).unwrap();
        assert_eq!(std_val.to_latex(), expected, "oracle mismatch on {expr}");
    }
}

#[test]
fn cluster_c_nested_radicals_and_digit_block_roots() {
    let env = empty_env();

    let (r1, _) = unwrap_steps(generate_shortcut_steps("sqrt(7 + 2*sqrt(10))", ID_NESTED_RADICAL, &env).unwrap());
    assert_eq!(r1, r"\sqrt{5} + \sqrt{2}");

    let (r2, _) = unwrap_steps(generate_shortcut_steps("sqrt(7 - sqrt(40))", ID_NESTED_RADICAL, &env).unwrap());
    assert_eq!(r2, r"\sqrt{5} - \sqrt{2}");

    let (r3, _) = unwrap_steps(generate_shortcut_steps("sqrt(6 + 2*sqrt(8))", ID_NESTED_RADICAL, &env).unwrap());
    assert_eq!(r3, r"2 + \sqrt{2}");

    let (sq, _) = unwrap_steps(generate_shortcut_steps("sqrt(2916)", ID_ROOT_DIGIT_BLOCK, &env).unwrap());
    assert_eq!(sq, "54");

    for cube_expr in ["cbrt(17576)", "root(3, 17576)", r"\sqrt[3]{17576}"] {
        let (cb, _) = unwrap_steps(
            generate_shortcut_steps(cube_expr, ID_ROOT_DIGIT_BLOCK, &env)
                .unwrap_or_else(|e| panic!("cube root failed for {cube_expr}: {e}")),
        );
        assert_eq!(cb, "26");
        assert_eq!(eval_str(cube_expr).unwrap(), ExactValue::from_int(26));
    }
}

#[test]
fn shortcuts_coexist_with_standard_methods_and_never_hijack_variables() {
    let env = empty_env();

    // Shortcut appears first while KABATAKU or standard method stays available alongside.
    let m1 = available_methods("15^2 - 14^2", &env);
    assert_eq!(m1[0].id, ID_DIFF_SQUARES);
    assert!(m1.iter().any(|m| m.id == "expr_kabataku"));

    let m2 = available_methods("sqrt(2916)", &env);
    assert_eq!(m2[0].id, ID_ROOT_DIGIT_BLOCK);
    assert!(m2.iter().any(|m| m.id == "sqrt_simplify"));

    let m3 = available_methods("68 * 11", &env);
    assert_eq!(m3[0].id, ID_MUL_11);
    assert!(m3.iter().any(|m| m.id == "mul_bersusun"));

    // Unbound variables must never trigger numeric shortcuts.
    let var_ast = parse_expr("x^2 - 4").unwrap();
    assert!(available_shortcut_methods("x^2 - 4", &var_ast, &env).is_empty());

    // Router dispatch works seamlessly.
    let (big_sum, _) = unwrap_steps(generate_steps_by_method("2^200 + 2^200", ID_EXP_SAME_BASE, &env).unwrap());
    assert_eq!(big_sum, "2^{201}");
}

#[test]
fn hardening_edge_cases_and_no_equals_in_shortcut_summaries() {
    let env = empty_env();

    // 1. Mental arithmetic edge cases (zero-padding, trailing zeros, shorter subtrahend, mixed-sign Nikhilam, carry chains)
    let edge_cases = [
        ("41 * 49", ID_SAME_TENS_SUM10, "2009"),
        ("10000 - 3470", ID_COMP_9_BASE10, "6530"),
        ("10000 - 45", ID_COMP_9_BASE10, "9955"),
        ("104 * 96", ID_NIKHILAM, "9984"),
        ("88 * 88", ID_NIKHILAM, "7744"),
        ("997 * 1004", ID_NIKHILAM, "1000988"),
        ("99 * 11", ID_MUL_11, "1089"),
        ("995 * 11", ID_MUL_11, "10945"),
        // Reversed / negative algebraic identities
        ("14^2 - 15^2", ID_DIFF_SQUARES, "-29"),
        ("2025^2 - 2026 * 2024", ID_ADJ_SUBST, "1"),
        ("2^8 - 2^10", ID_EXP_SAME_BASE, "-768"),
        // Exact percent summaries (must NEVER contain `=`)
        ("37.5% * 64", ID_PERCENT_TIU, "24"),
        ("16% * 25", ID_PERCENT_TIU, "4"),
        ("16% * 75", ID_PERCENT_TIU, "12"),
        // Digit-block boundary ties & negative cube root
        ("sqrt(2025)", ID_ROOT_DIGIT_BLOCK, "45"),
        ("sqrt(1156)", ID_ROOT_DIGIT_BLOCK, "34"),
        ("sqrt(1296)", ID_ROOT_DIGIT_BLOCK, "36"),
        ("cbrt(-17576)", ID_ROOT_DIGIT_BLOCK, "-26"),
    ];

    for (expr, id, expected) in edge_cases {
        let (summary, steps) = unwrap_steps(
            generate_shortcut_steps(expr, id, &env)
                .unwrap_or_else(|e| panic!("edge case failed for `{expr}` ({id}): {e}")),
        );
        assert_eq!(summary, expected, "wrong summary for `{expr}` ({id})");
        assert!(
            !summary.contains('='),
            "shortcut summary_latex must never contain `=`: `{expr}` -> `{summary}`"
        );
        for st in &steps {
            assert!(
                !st.left_latex.contains("+ -") && !st.right_latex.contains("+ -"),
                "found ugly `+ -` in step for `{expr}`: {st:?}"
            );
        }
        assert_flat_substeps(&steps);
        assert_eq!(
            eval_str(expr).unwrap().to_latex(),
            expected,
            "oracle mismatch on `{expr}`"
        );
    }

    // 2. Huge mixed exponent (`2^200 + 2^198` -> `5 \cdot 2^{198}`) without overflow or f64
    let (huge_mix, huge_steps) =
        unwrap_steps(generate_shortcut_steps("2^200 + 2^198", ID_EXP_SAME_BASE, &env).unwrap());
    assert_eq!(huge_mix, r"5 \cdot 2^{198}");
    assert!(!huge_mix.contains('='));
    assert_flat_substeps(&huge_steps);

    // 3. Nested radical non-negativity (`sqrt(7 - 2*sqrt(10))` -> `\sqrt{5} - \sqrt{2}`)
    let (nr_neg, _) =
        unwrap_steps(generate_shortcut_steps("sqrt(7 - 2*sqrt(10))", ID_NESTED_RADICAL, &env).unwrap());
    assert_eq!(nr_neg, r"\sqrt{5} - \sqrt{2}");
    assert!(!nr_neg.contains('='));

    // 4. Non-square huge integer must NOT trigger digit-block shortcut
    let big_non_sq = parse_expr("sqrt(10000000000000003)").unwrap();
    assert!(available_shortcut_methods("sqrt(10000000000000003)", &big_non_sq, &env).is_empty());

    // 5. Odd negative roots exact, even negative roots return clean domain Err (never NaN)
    assert_eq!(eval_str("cbrt(-17576)").unwrap(), ExactValue::from_int(-26));
    assert_eq!(eval_str("root(3, -27)").unwrap(), ExactValue::from_int(-3));
    assert!(eval_str("root(4, -16)").is_err());
}
