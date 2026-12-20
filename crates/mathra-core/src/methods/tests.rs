use std::collections::BTreeMap;

use crate::exact::ExactValue;
use crate::expr::{AngleUnit, parse_expr};
use crate::steps::LinearStepKind;

use super::*;

#[test]
fn detects_and_generates_all_quadratic_methods_accurately() {
    let env = BTreeMap::new();
    // Rational roots -> offers Factoring, Complete Square, AND Rumus ABC.
    let m_rat = available_methods("x^2 - 5x + 6 = 0", &env);
    let ids: Vec<&str> = m_rat.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(ids, vec!["quad_factor", "quad_complete", "quad_abc"]);

    for id in ids {
        let out = generate_steps_by_method("x^2 - 5x + 6 = 0", id, &env).unwrap();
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
            _ => panic!("expected StepsList or AlgebraVisual"),
        };
        assert!(summary_latex.contains("2") && summary_latex.contains("3"));
        assert!(steps.len() >= 3);
    }

    // Verify QuadraticFactor visual trace for monic & non-monic equations (p + q = b, p*q = a*c).
    let qf = generate_steps_by_method("2x^2 - 5x + 2 = 0", "quad_factor", &env).unwrap();
    assert!(matches!(
        qf,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::QuadraticFactor {
                ref b_latex,
                ref ac_latex,
                ref p_latex,
                ref q_latex,
                double_root: false,
                ..
            },
            ..
        } if b_latex == "-5" && ac_latex == "4"
            && ((p_latex == "-1" && q_latex == "-4") || (p_latex == "-4" && q_latex == "-1"))
    ));

    // Verify LinearTranspose visual trace for both 1-sided (with raw LHS simplification at step 1)
    // & 2-sided transposition.
    let lt1 = generate_steps_by_method("20 + x + 10 = 90", "linear_transpose", &env).unwrap();
    assert!(matches!(
        lt1,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::LinearTranspose {
                ref init_lhs_latex,
                move_var_step: None,
                move_const_step: Some(2),
                needs_div: false,
                ..
            },
            ..
        } if init_lhs_latex.contains("20") && init_lhs_latex.contains("10")
    ));
    let lt2 = generate_steps_by_method("5x + 6 = 2x + 18", "linear_transpose", &env).unwrap();
    assert!(matches!(
        lt2,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::LinearTranspose {
                move_var_step: Some(1),
                move_const_step: Some(2),
                needs_div: true,
                div_step: Some(4),
                ref coeff_latex,
                ref rhs_num_latex,
                ..
            },
            ..
        } if coeff_latex == "3" && rhs_num_latex == "12"
    ));

    // Irrational roots -> skips Factoring, offers Complete Square & Rumus ABC!
    let m_irr = available_methods("x^2 - 2 = 0", &env);
    let irr_ids: Vec<&str> = m_irr.iter().map(|m| m.id.as_str()).collect();
    assert_eq!(irr_ids, vec!["quad_complete", "quad_abc"]);
}

#[test]
fn detects_and_generates_linear_div_mul_matrix_and_kabataku_methods() {
    let env = BTreeMap::new();

    // Linear: both transpose & balance
    let lin = available_methods("20 + x + 10 = 90", &env);
    assert_eq!(lin.len(), 2);
    assert!(generate_steps_by_method("20 + x + 10 = 90", "linear_balance", &env).is_ok());

    // Division: shortcut ÷ 5 coexists alongside porogapit int, porogapit dec, and fraction GCD (visual!)
    let div = available_methods("125 / 5", &env);
    assert_eq!(div.len(), 4);
    assert!(div.iter().any(|m| m.id == "shortcut_comp_pow2"));
    assert!(div.iter().any(|m| m.id == "div_porogapit_int"));
    assert!(div.iter().any(|m| m.id == "div_porogapit_dec"));
    assert!(div.iter().any(|m| m.id == "div_fraction_gcd"));
    let gcd_out = generate_steps_by_method("125 / 5", "div_fraction_gcd", &env).unwrap();
    assert!(matches!(
        gcd_out,
        MethodStepsOutput::AlgebraVisual {
            ref summary_latex,
            visual: AlgebraVisualTrace::FractionGcd { ref gcd_str, .. },
            ..
        } if summary_latex == "25" && gcd_str == "5"
    ));
    let gcd_bar = generate_steps_by_method("12 / 18", "div_fraction_gcd", &env).unwrap();
    assert!(matches!(
        gcd_bar,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::FractionGcd {
                ref gcd_str,
                orig_bar_parts: Some((12, 18)),
                red_bar_parts: Some((2, 3)),
                ..
            },
            ..
        } if gcd_str == "6"
    ));

    // Multiplication: bersusun, lattice (kisi), & distributive (Area Model 2x2!)
    let mul = available_methods("23 * 14", &env);
    assert_eq!(mul.len(), 3);
    let lat = generate_steps_by_method("23 * 14", "mul_lattice", &env).unwrap();
    assert!(matches!(
        lat,
        MethodStepsOutput::HumanVisual {
            ref summary_latex,
            visual: HumanVisualTrace::LatticeMul(ref lv),
            ..
        } if summary_latex == "322" && lv.final_product == "322"
    ));
    let dist = generate_steps_by_method("23 * 14", "mul_distributive", &env).unwrap();
    assert!(matches!(
        dist,
        MethodStepsOutput::AlgebraVisual {
            ref summary_latex,
            visual: AlgebraVisualTrace::AreaModelMul {
                ref row_parts,
                ref col_parts,
                ref sum_terms,
                ..
            },
            ..
        } if summary_latex == "322"
            && row_parts == &["20", "3"]
            && col_parts == &["10", "4"]
            && sum_terms == &["200", "80", "30", "12"]
    ));

    // Completing the square Area Model: x^2 + 6x - 7 = 0 -> (x + 3)^2 = 16
    let comp = generate_steps_by_method("x^2 + 6x - 7 = 0", "quad_complete", &env).unwrap();
    assert!(matches!(
        comp,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::CompletingSquareArea {
                ref half_p_latex,
                ref corner_sq_latex,
                ref rhs_sq_latex,
                has_wings: true,
                no_real_roots: false,
                ..
            },
            ..
        } if half_p_latex == "3" && corner_sq_latex == "9" && rhs_sq_latex == "16"
    ));
    // Negative RHS completing the square failsafe: x^2 + 2x + 5 = 0 -> (x + 1)^2 = -4
    let comp_neg = generate_steps_by_method("x^2 + 2x + 5 = 0", "quad_complete", &env).unwrap();
    assert!(matches!(
        comp_neg,
        MethodStepsOutput::AlgebraVisual {
            visual: AlgebraVisualTrace::CompletingSquareArea {
                no_real_roots: true,
                sqrt_rhs_latex: None,
                ..
            },
            ..
        }
    ));

    // Matrix 2x2: det, adjoin inverse, OBE, Eigen, LU, SVD, Gram-Schmidt
    let mat_expr = r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}";
    let mat_m = available_methods(mat_expr, &env);
    assert_eq!(mat_m.len(), 7);
    let det = generate_steps_by_method(mat_expr, "mat_det_formula", &env).unwrap();
    assert!(matches!(
        det,
        MethodStepsOutput::MatrixVisual {
            ref summary_latex,
            visual: MatrixVisualTrace::Det2x2 { .. },
            ..
        } if summary_latex == "-2"
    ));
    let inv_out = generate_steps_by_method(mat_expr, "mat_inv_adjoin", &env).unwrap();
    assert!(matches!(
        inv_out,
        MethodStepsOutput::MatrixVisual {
            visual: MatrixVisualTrace::Inv2x2Adjoin { singular: false, inv_latex: Some(_), .. },
            ..
        }
    ));

    // Verify A * A^-1 == I exact identity check!
    let mat_val = parse_expr(mat_expr).unwrap().eval(&env).unwrap();
    let inv_val = mat_val.matrix_inverse().unwrap();
    let prod = mat_val.checked_mul(&inv_val).unwrap();
    let eye = ExactValue::Matrix(vec![
        vec![ExactValue::one(), ExactValue::zero()],
        vec![ExactValue::zero(), ExactValue::one()],
    ]);
    assert_eq!(prod, eye);

    // Matrix 3x3 Sarrus visual & anti double-negative (`- (-6)` instead of `- -6`)
    let mat3 = r"\begin{pmatrix}2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2\end{pmatrix}";
    let det3 = generate_steps_by_method(mat3, "mat_det_formula", &env).unwrap();
    assert!(matches!(
        det3,
        MethodStepsOutput::MatrixVisual {
            ref summary_latex,
            visual: MatrixVisualTrace::Det3x3Sarrus { .. },
            ..
        } if summary_latex == "8"
    ));

    // Negative anti-diagonal product must wrap in parens (no `8 - -6`)
    let mat_neg = r"\begin{pmatrix}2 & -3 \\ 2 & 4\end{pmatrix}";
    let det_neg = generate_steps_by_method(mat_neg, "mat_det_formula", &env).unwrap();
    if let MethodStepsOutput::MatrixVisual { steps, .. } = det_neg {
        assert!(!steps[1].right_latex.contains("- -"), "got {}", steps[1].right_latex);
    }

    // Singular 2x2 failsafe on Adjoin inverse: det == 0 returns clear singular visual (never 1/0!)
    let sing_expr = r"\begin{pmatrix}2 & 4 \\ 1 & 2\end{pmatrix}";
    let sing_out = generate_steps_by_method(sing_expr, "mat_inv_adjoin", &env).unwrap();
    assert!(matches!(
        sing_out,
        MethodStepsOutput::MatrixVisual {
            visual: MatrixVisualTrace::Inv2x2Adjoin { singular: true, inv_latex: None, .. },
            ..
        }
    ));

    // 4x4 Sarrus guard: MUST reject Sarrus on 4x4!
    let mat4 = r"\begin{pmatrix}1&0&0&0\\0&1&0&0\\0&0&1&0\\0&0&0&1\end{pmatrix}";
    assert!(generate_steps_by_method(mat4, "mat_det_formula", &env).is_err());

    // KABATAKU compound expression: power -> mul -> add
    let kab = generate_steps_by_method("5 + 3 * 2^2", "expr_kabataku", &env).unwrap();
    assert!(matches!(
        kab,
        MethodStepsOutput::AlgebraVisual {
            ref summary_latex,
            visual: AlgebraVisualTrace::Kabataku { ref frames, .. },
            ref steps,
            ..
        } if summary_latex == "17" && steps.len() >= 4
            && frames.len() == 3
            && frames[0].priority == "pow"
            && frames[1].priority == "mul_div"
            && frames[2].priority == "add_sub"
    ));

    // KABATAKU parentheses MUST run BEFORE outer division!
    let kab_paren =
        generate_steps_by_method(r"\frac{125}{5} \cdot (\frac{2}{3} + \frac{1}{6})", "expr_kabataku", &env)
            .unwrap();
    assert!(matches!(
        kab_paren,
        MethodStepsOutput::AlgebraVisual {
            ref summary_latex,
            visual: AlgebraVisualTrace::Kabataku { ref frames, .. },
            ..
        } if summary_latex == r"\frac{125}{6}"
            && frames.len() == 3
            && frames[0].priority == "paren"
            && frames[0].focus_after_latex == r"\frac{5}{6}"
            && frames[1].priority == "mul_div"
            && frames[1].focus_after_latex == "25"
    ));

    // Trig visual unit circle (both RAD and DEG + undefined tan(90°))
    let trig_rad_m = available_methods(r"sin(\pi / 6)", &env);
    assert!(trig_rad_m.iter().any(|m| m.id == "trig_unit_circle"));
    let tv_rad = generate_steps_by_method(r"sin(\pi / 6)", "trig_unit_circle", &env).unwrap();
    assert!(matches!(tv_rad, MethodStepsOutput::TrigVisual { angle_deg, result_display, .. } if (angle_deg - 30.0).abs() < 1e-6 && result_display == "1/2"));

    crate::expr::with_angle_unit(AngleUnit::Deg, || {
        let tv_deg = generate_steps_by_method("cos(60)", "trig_unit_circle", &env).unwrap();
        assert!(matches!(tv_deg, MethodStepsOutput::TrigVisual { angle_deg, result_display, .. } if (angle_deg - 60.0).abs() < 1e-6 && result_display == "1/2"));
        let tv_tan90 = generate_steps_by_method("tan(90)", "trig_unit_circle", &env).unwrap();
        assert!(matches!(tv_tan90, MethodStepsOutput::TrigVisual { result_display, .. } if result_display == "tak terdefinisi"));
    });

    // Column addition & subtraction (add_bersusun / sub_bersusun)
    let add_m = available_methods("568 + 475", &env);
    assert!(add_m.iter().any(|m| m.id == "add_bersusun"));
    let add_out = generate_steps_by_method("568 + 475", "add_bersusun", &env).unwrap();
    assert!(matches!(add_out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "1043"));

    let sub_m = available_methods("502 - 168", &env);
    assert!(sub_m.iter().any(|m| m.id == "sub_bersusun"));
    let sub_out = generate_steps_by_method("502 - 168", "sub_bersusun", &env).unwrap();
    assert!(matches!(sub_out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "334"));

    let sub_neg = generate_steps_by_method("56 - 93", "sub_bersusun", &env).unwrap();
    assert!(matches!(sub_neg, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == "-37"));

    // Fraction binary operations (`frac_visual_op`) + anti-collision with plain integers!
    assert!(!add_m.iter().any(|m| m.id == "frac_visual_op"));
    for (expr, expected_tex) in [
        ("2/3 + 1/4", r"\frac{11}{12}"),
        ("5/6 - 1/3", r"\frac{1}{2}"),
        ("2/3 * 3/4", r"\frac{1}{2}"),
        (r"\frac{3}{4} \div \frac{2}{5}", r"\frac{15}{8}"),
        (r"\frac96\cdot\frac76", r"\frac{7}{4}"),
        (r"\frac96\cdot\frac66", r"\frac{3}{2}"),
        (r"\frac1{12} + \frac{11}{12}", "1"),
        ("2 + 1/3", r"\frac{7}{3}"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "frac_visual_op"),
            "expected frac_visual_op for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "frac_visual_op", &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected result for `{expr}`: {out:?}"
        );
    }

    // Square root prime-pair simplification (`sqrt_simplify`)
    for (expr, expected_tex) in [
        ("sqrt(72)", r"6\sqrt{2}"),
        (r"\sqrt{144}", "12"),
        ("sqrt(30)", r"\sqrt{30}"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "sqrt_simplify"),
            "expected sqrt_simplify for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "sqrt_simplify", &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected sqrt_simplify result for `{expr}`: {out:?}"
        );
    }

    // Exponent laws (`exp_laws`) + coexistence with KABATAKU + anti-collision with plain `2 * 2`!
    let plain_mul = available_methods("2 * 2", &env);
    assert!(!plain_mul.iter().any(|m| m.id == "exp_laws"));

    for (expr, expected_tex) in [
        ("2^2 * 2^2", "16"),
        (r"2^3 \cdot 2^4", "128"),
        ("2^5 / 2^2", "8"),
        (r"\frac{3^2}{3^5}", r"\frac{1}{27}"),
        ("(2^3)^2", "64"),
        ("4^2 * 2^3", "128"),
        ("2^10 * 2^5 / 2^12", "8"),
        ("2^100 * 2^50 / 2^145", "32"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "exp_laws"),
            "expected exp_laws for `{expr}`"
        );
        assert!(
            ms.iter().any(|m| m.id == "expr_kabataku"),
            "expected expr_kabataku coexistence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "exp_laws", &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected exp_laws result for `{expr}`: {out:?}"
        );
    }

    // KABATAKU upgrades: rad_ops, log_laws, dec_bersusun, dist_factor (each coexisting with KABATAKU!)
    for (expr, method_id, expected_tex) in [
        ("sqrt(12) + sqrt(27)", "rad_ops", r"5\sqrt{3}"),
        (r"\frac{6}{\sqrt3}", "rad_ops", r"2\sqrt{3}"),
        ("sqrt(8) * sqrt(2)", "rad_ops", "4"),
        ("log(4) + log(25)", "log_laws", "2"),
        ("log(200) - log(2)", "log_laws", "2"),
        ("ln(e^5)", "log_laws", "5"),
        ("12.5 + 3.75", "dec_bersusun", r"\frac{65}{4}"),
        ("10.2 - 4.85", "dec_bersusun", r"\frac{107}{20}"),
        ("2.4 * 1.5", "dec_bersusun", r"\frac{18}{5}"),
        ("7 * 18 + 7 * 12", "dist_factor", "210"),
        (r"15 \cdot 43 - 15 \cdot 23", "dist_factor", "300"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == method_id),
            "expected {method_id} for `{expr}`, got {ms:?}"
        );
        assert!(
            ms.iter().any(|m| m.id == "expr_kabataku"),
            "expected KABATAKU coexistence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, method_id, &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected {method_id} result for `{expr}`: {out:?}"
        );
    }
    // Anti-collision: plain fraction `1/2 + 1/4` MUST NOT trigger dec_bersusun!
    assert!(!available_methods("1/2 + 1/4", &env).iter().any(|m| m.id == "dec_bersusun"));

    // Exact log-identity in main evaluator (`log(200) - log(2) = 2` exact!)
    let log_sub = crate::expr::parse_expr("log(200) - log(2)").unwrap().eval(&env).unwrap();
    assert_eq!(log_sub, ExactValue::from_int(2));
    assert!(log_sub.is_exact());
    let log_add = crate::expr::parse_expr("log(4) + log(25)").unwrap().eval(&env).unwrap();
    assert_eq!(log_add, ExactValue::from_int(2));
    assert!(log_add.is_exact());

    // Inexact KABATAKU (`log(4) + log(25)^2`) must format cleanly (<= 6 decimal places, no 32-digit noise!)
    // and label conclusion honestly as `is_exact: false` ("Hasil pendekatan (desimal)").
    let kab_dec = generate_steps_by_method("log(4) + log(25)^2", "expr_kabataku", &env).unwrap();
    assert!(matches!(
        kab_dec,
        MethodStepsOutput::AlgebraVisual {
            ref summary_latex,
            visual: AlgebraVisualTrace::Kabataku { is_exact: false, .. },
            ref steps,
            ..
        } if summary_latex == "2.556296"
            && steps.last().is_some_and(|s| s.description.contains("pendekatan"))
    ));

    // Factorial cancellation & combinatorics (`fact_comb`) + postfix `!` + case-insensitive `nCr`/`nPr`
    for (expr, expected_tex) in [
        ("7! / 5!", "42"),
        (r"\frac{7!}{5!}", "42"),
        ("10! / (3! * 7!)", "120"),
        ("ncr(10, 3)", "120"),
        ("nCr(10, 3)", "120"),
        ("npr(5, 3)", "60"),
        ("nPr(5, 3)", "60"),
        ("5!", "120"),
        ("100! / 98!", "9900"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "fact_comb"),
            "expected fact_comb for `{expr}`, got {ms:?}"
        );
        assert!(
            ms.iter().any(|m| m.id == "expr_kabataku"),
            "expected KABATAKU coexistence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "fact_comb", &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected fact_comb result for `{expr}`: {out:?}"
        );
    }

    // Indonesian Sengkedan Table (`nt_sengkedan`) for `gcd`, `FPB`, `lcm`, `KPK` + huge grouped compression
    for (expr, expected_tex, expect_egcd) in [
        ("gcd(24, 36)", "12", true),
        ("FPB(24, 36)", "12", true),
        ("lcm(12, 18)", "36", false),
        ("KPK(12, 18)", "36", false),
        ("gcd(7, 11)", "1", true),
        ("gcd(12000000, 9000000)", "3000000", true),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "nt_sengkedan"),
            "expected nt_sengkedan for `{expr}`, got {ms:?}"
        );
        assert_eq!(
            ms.iter().any(|m| m.id == "nt_egcd"),
            expect_egcd,
            "unexpected nt_egcd presence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "nt_sengkedan", &env).unwrap();
        let MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } = out
        else {
            panic!("expected StepsList for nt_sengkedan `{expr}`");
        };
        assert_eq!(summary_latex, expected_tex, "wrong summary for `{expr}`");
        // Anti-DOM-flood check: grouped rows for huge `12000000, 9000000` must stay <= 12 rows!
        let row_part = steps[0].left_latex.split('|').nth(6).unwrap_or("");
        let row_count = if row_part.is_empty() {
            0
        } else {
            row_part.split(';').count()
        };
        assert!(
            row_count <= 12,
            "sengkedan exceeded 12 rows ({row_count}) for `{expr}`"
        );
    }

    // Visual percentage & discount/tax (`pct_visual`) + anti-collision against plain `25/100 * 800`
    for (expr, expected_tex) in [
        ("25% * 800", "200"),
        (r"25\% \cdot 800", "200"),
        ("200 * (1 - 15%)", "170"),
        ("200 - 15% * 200", "170"),
        ("150 * (1 + 10%)", "165"),
        ("150 + 10% * 150", "165"),
        ("12.5% * 400", "50"),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "pct_visual"),
            "expected pct_visual for `{expr}`, got {ms:?}"
        );
        assert!(
            !ms.iter().any(|m| m.id == "frac_visual_op"),
            "pct_visual `{expr}` must NOT collide with frac_visual_op!"
        );
        assert!(
            ms.iter().any(|m| m.id == "expr_kabataku"),
            "expected KABATAKU coexistence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "pct_visual", &env).unwrap();
        assert!(
            matches!(out, MethodStepsOutput::StepsList { ref summary_latex, .. } if summary_latex == expected_tex),
            "unexpected pct_visual result for `{expr}`: {out:?}"
        );
    }
    assert!(
        !available_methods("25/100 * 800", &env)
            .iter()
            .any(|m| m.id == "pct_visual")
    );

    // Finite Sigma & Product Series expansion (`series_expand`) + compression for 100 terms
    for (expr, expected_tex, expect_ellipsis) in [
        (r"\sum_{i=1}^{5} i^2", "55", false),
        (r"\prod_{k=1}^{5} k", "120", false),
        (r"\sum_{i=1}^{100} i", "5050", true),
    ] {
        let ms = available_methods(expr, &env);
        assert!(
            ms.iter().any(|m| m.id == "series_expand"),
            "expected series_expand for `{expr}`, got {ms:?}"
        );
        assert!(
            ms.iter().any(|m| m.id == "expr_kabataku"),
            "expected KABATAKU coexistence for `{expr}`"
        );
        let out = generate_steps_by_method(expr, "series_expand", &env).unwrap();
        let MethodStepsOutput::StepsList {
            summary_latex,
            steps,
            ..
        } = out
        else {
            panic!("expected StepsList for series_expand `{expr}`");
        };
        assert_eq!(summary_latex, expected_tex);
        let payload = &steps[0].left_latex;
        assert_eq!(
            payload.contains(";...;"),
            expect_ellipsis,
            "ellipsis compression mismatch for `{expr}`: {payload}"
        );
    }
}

#[test]
fn expands_integer_power_by_squaring_with_strict_bounds() {
    let env = BTreeMap::new();

    // 8^9 -> 8^2 = 64, 8^4 = 4096, 8^8 = 16777216, 8^9 = 8^8 \cdot 8 = 134217728
    let out_8_9 = generate_steps_by_method("8^9", "expr_kabataku", &env).unwrap();
    let MethodStepsOutput::StepsList {
        summary_latex,
        steps,
        ..
    } = out_8_9
    else {
        panic!("expected flat StepsList for 8^9");
    };
    assert_eq!(summary_latex, "134217728");
    assert!(steps.iter().any(|s| s.left_latex == "8^{2}" && s.right_latex == "64"));
    assert!(steps.iter().any(|s| s.left_latex == "8^{4}" && s.right_latex == "4096"));
    assert!(steps.iter().any(|s| s.left_latex == "8^{8}" && s.right_latex == r"16\,777\,216"));
    assert!(
        steps
            .iter()
            .any(|s| s.left_latex == "8^{9}" && s.right_latex == r"8^{8} \cdot 8 = 134\,217\,728")
    );
    // Must not append a duplicate trailing `Hasil akhir eksak` row when the last step already concludes `8^9`.
    assert_eq!(steps.len(), 5, "8^9 should not repeat final conclusion row: {steps:?}");
    assert_eq!(steps.last().unwrap().kind, LinearStepKind::Conclude);

    // Small power 2^3 -> 2 natural computation rows (plus Initial + Conclude)
    let out_2_3 = generate_steps_by_method("2^3", "expr_kabataku", &env).unwrap();
    let MethodStepsOutput::StepsList {
        summary_latex: s23,
        steps: st23,
        ..
    } = out_2_3
    else {
        panic!("expected flat StepsList for 2^3");
    };
    assert_eq!(s23, "8");
    assert_eq!(st23.len(), 4);

    // Guard: 8^50 exceeds n <= 32, must NOT expand into squaring chain, must NOT repeat 46-digit number in description,
    // and must NOT duplicate trailing `Hasil akhir eksak` row.
    let out_8_50 = generate_steps_by_method("8^50", "expr_kabataku", &env).unwrap();
    let steps_50 = match out_8_50 {
        MethodStepsOutput::AlgebraVisual { steps, .. }
        | MethodStepsOutput::StepsList { steps, .. } => steps,
        other => panic!("unexpected output for 8^50: {other:?}"),
    };
    assert_eq!(
        steps_50.len(),
        2,
        "8^50 should have Initial + single exact evaluation step (no duplicate Conclude), got: {steps_50:?}"
    );
    assert!(
        !steps_50.iter().any(|s| s.description.contains("1427247692705959881058285969449495136382746624")),
        "8^50 description must not repeat 46-digit number: {steps_50:?}"
    );
    assert!(
        !steps_50.iter().any(|s| s.description == "Hasil akhir eksak"),
        "8^50 must not duplicate trailing Hasil akhir eksak row: {steps_50:?}"
    );

    // Guard: 100^30 has n <= 32 but 61 digits (> 50), must NOT expand
    let out_100_30 = generate_steps_by_method("100^30", "expr_kabataku", &env).unwrap();
    let step_count_digits = match out_100_30 {
        MethodStepsOutput::AlgebraVisual { steps, .. }
        | MethodStepsOutput::StepsList { steps, .. } => steps.len(),
        other => panic!("unexpected output for 100^30: {other:?}"),
    };
    assert!(
        step_count_digits <= 3,
        "100^30 (> 50 digits) should stay concise, got {step_count_digits} steps"
    );
}

#[test]
fn routes_det_of_matrix_to_determinant_and_matrix_methods() {
    let env = BTreeMap::new();
    let expr = r"det(\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix})";
    let ms = available_methods(expr, &env);
    assert!(
        ms.iter().any(|m| m.id == "mat_det_formula"),
        "det(3x3) must offer mat_det_formula (Sarrus), got: {ms:?}"
    );
    assert!(
        ms.iter().any(|m| m.id == "mat_rref"),
        "det(3x3) must offer mat_rref (Gauss-Jordan), got: {ms:?}"
    );
    assert_eq!(
        ms[0].id, "mat_det_formula",
        "mat_det_formula should be primary method for det(Matrix)"
    );

    let out = generate_steps_by_method(expr, "mat_det_formula", &env).unwrap();
    let MethodStepsOutput::MatrixVisual { summary_latex, .. } = out else {
        panic!("expected MatrixVisual for det(3x3)");
    };
    assert_eq!(summary_latex, "25");

    // RREF and LU should also resolve inner matrix cleanly
    assert!(generate_steps_by_method(expr, "mat_rref", &env).is_ok());
    assert!(generate_steps_by_method(expr, "mat_lu", &env).is_ok());
}

#[test]
fn wave2_quadratic_sub_steps_cover_factoring_completing_and_abc_radical() {
    let env = BTreeMap::new();
    let assert_clean_sub_steps = |steps: &[LinearStep], ctx: &str| {
        for st in steps {
            assert!(
                st.sub_steps.len() <= 8,
                "{ctx}: sub_steps must stay <= 8, got {}",
                st.sub_steps.len()
            );
            for sub in &st.sub_steps {
                assert!(
                    sub.sub_steps.is_empty(),
                    "{ctx}: sub_steps must stay strictly 1-level flat"
                );
                // Balanced `$` inline math delimiters in descriptions
                assert_eq!(
                    sub.description.matches('$').count() % 2,
                    0,
                    "{ctx}: unbalanced $ in sub description: {}",
                    sub.description
                );
            }
            assert_eq!(
                st.description.matches('$').count() % 2,
                0,
                "{ctx}: unbalanced $ in step description: {}",
                st.description
            );
        }
    };

    // 1. Pemfaktoran with a != 1: 2x^2 + 5x + 2 = 0 -> middle-term split & grouping
    let out_fac = generate_steps_by_method("2x^2 + 5x + 2 = 0", "quad_factor", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual { steps: fac_steps, .. } = out_fac else {
        panic!("expected AlgebraVisual for quad_factor");
    };
    assert_clean_sub_steps(&fac_steps, "quad_factor");
    assert!(
        fac_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("a \\cdot c")),
        "quad_factor must verify ac product in sub_steps: {:?}",
        fac_steps[1].sub_steps
    );
    assert!(
        fac_steps[2]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains("2x^2") && s.left_latex.contains("4x")),
        "quad_factor a != 1 must show middle-term splitting in sub_steps: {:?}",
        fac_steps[2].sub_steps
    );
    assert!(
        fac_steps[2]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"\left(2x + 1\right)\left(x + 2\right)")),
        "quad_factor a != 1 must show grouped factors (2x+1)(x+2): {:?}",
        fac_steps[2].sub_steps
    );

    // 2. Melengkapkan kuadrat: x^2 + 6x + 5 = 0
    let out_cs = generate_steps_by_method("x^2 + 6x + 5 = 0", "quad_complete", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual { steps: cs_steps, .. } = out_cs else {
        panic!("expected AlgebraVisual for quad_complete");
    };
    assert_clean_sub_steps(&cs_steps, "quad_complete");
    assert!(
        cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains(r"\frac{b}{2a}")),
        "quad_complete must show b/(2a) in sub_steps: {:?}",
        cs_steps[1].sub_steps
    );
    assert!(
        cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("= 9")),
        "quad_complete must show (b/2a)^2 = 9 in sub_steps: {:?}",
        cs_steps[1].sub_steps
    );
    assert!(
        cs_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("-5 + 9 = 4")),
        "quad_complete must show RHS addition -5 + 9 = 4: {:?}",
        cs_steps[1].sub_steps
    );

    // 3. Rumus ABC with non-square radical discriminant: x^2 - 4x - 8 = 0 => D = 16 - 4(1)(-8) = 48, sqrt(48) = 4*sqrt(3)
    let out_abc = generate_steps_by_method("x^2 - 4x - 8 = 0", "quad_abc", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual { steps: abc_steps, .. } = out_abc else {
        panic!("expected AlgebraVisual for quad_abc");
    };
    assert_clean_sub_steps(&abc_steps, "quad_abc");
    assert!(
        abc_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("4 \\cdot 1 \\cdot \\left(-8\\right)")),
        "quad_abc discriminant must show Show-Before-Eval substitution: {:?}",
        abc_steps[1].sub_steps
    );
    assert!(
        abc_steps[2].sub_steps.iter().any(|s| s.left_latex.contains(r"\sqrt{48} = 4\sqrt{3}")),
        "quad_abc must simplify sqrt(48) = 4*sqrt(3) in sub_steps: {:?}",
        abc_steps[2].sub_steps
    );
    assert!(
        abc_steps[3].sub_steps.len() == 2
            && abc_steps[3].sub_steps.iter().any(|s| s.left_latex.contains("x_1"))
            && abc_steps[3].sub_steps.iter().any(|s| s.left_latex.contains("x_2")),
        "quad_abc conclude step must separate x_1 and x_2 in sub_steps: {:?}",
        abc_steps[3].sub_steps
    );

    // Guard: simple linear equation `2x = 6` must NOT attach unnecessary sub_steps
    let out_lin = generate_steps_by_method("2x = 6", "linear_balance", &env).unwrap();
    let lin_steps = match out_lin {
        MethodStepsOutput::AlgebraVisual { steps, .. }
        | MethodStepsOutput::StepsList { steps, .. } => steps,
        other => panic!("unexpected linear output: {other:?}"),
    };
    assert!(
        lin_steps.iter().all(|s| s.sub_steps.is_empty()),
        "trivial linear equation must keep sub_steps empty: {lin_steps:?}"
    );
}

#[test]
fn wave2_kabataku_fraction_sub_steps_and_plain_integer_guard() {
    let env = BTreeMap::new();
    let out = generate_steps_by_method("5/6 + 3/4 + 18/24", "expr_kabataku", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual {
        summary_latex,
        steps,
        visual: AlgebraVisualTrace::Kabataku { frames, .. },
        ..
    } = out
    else {
        panic!("expected AlgebraVisual Kabataku for 5/6 + 3/4 + 18/24");
    };
    assert_eq!(summary_latex, r"\frac{7}{3}");

    // 1. `18/24 -> 3/4` uses `"Sederhanakan pecahan"` label & FPB(18, 24) = 6 sub_steps
    let simp_frame = frames
        .iter()
        .find(|f| f.op_label.contains("Sederhanakan pecahan"))
        .expect("expected Sederhanakan pecahan frame for 18/24");
    let simp_step = &steps[simp_frame.step_idx];
    assert!(simp_step.description.starts_with("Sederhanakan pecahan"));
    assert!(
        simp_step
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"\operatorname{FPB}(18, 24) = 6")),
        "expected FPB(18, 24) = 6 in sub_steps: {:?}",
        simp_step.sub_steps
    );
    assert!(
        simp_step
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"\frac{18 \div 6}{24 \div 6} = \frac{3}{4}")),
        "expected 18÷6 / 24÷6 = 3/4 in sub_steps: {:?}",
        simp_step.sub_steps
    );

    // 2. `19/12 + 3/4 -> 7/3` exposes raw unreduced `28/12` before FPB(28, 12) = 4 -> `7/3`
    let final_add_step = steps
        .iter()
        .find(|s| s.sub_steps.iter().any(|sub| sub.left_latex.contains(r"\frac{28}{12}")))
        .expect("expected raw unreduced 28/12 in sub_steps");
    assert!(
        final_add_step
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"\frac{28 \div 4}{12 \div 4} = \frac{7}{3}")),
        "expected FPB reduction 28/12 -> 7/3 in sub_steps: {:?}",
        final_add_step.sub_steps
    );

    // 3. Fraction division inside KABATAKU (`(1/2) / (3/4) + 1/3`) shows flip-and-multiply
    let out_div =
        generate_steps_by_method("(1/2) / (3/4) + 1/3", "expr_kabataku", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual {
        steps: div_steps, ..
    } = out_div
    else {
        panic!("expected AlgebraVisual for fraction division KABATAKU");
    };
    assert!(
        div_steps
            .iter()
            .any(|s| s.sub_steps.iter().any(|sub| sub.left_latex.contains(r"\div") && sub.left_latex.contains(r"\frac{4}{3}"))),
        "expected flip-and-multiply sub_step for (1/2)/(3/4): {div_steps:?}"
    );

    // 4. All sub_steps are 1-level flat and <= 8 rows
    for st in steps.iter().chain(div_steps.iter()) {
        assert!(st.sub_steps.len() <= 8);
        assert!(st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()));
    }

    // 5. Guard: plain integer arithmetic (`2 + 3 * 4`) must NOT emit sub_steps
    let out_int = generate_steps_by_method("2 + 3 * 4", "expr_kabataku", &env).unwrap();
    let MethodStepsOutput::AlgebraVisual {
        steps: int_steps, ..
    } = out_int
    else {
        panic!("expected AlgebraVisual for 2 + 3 * 4");
    };
    assert!(
        int_steps.iter().all(|s| s.sub_steps.is_empty()),
        "plain integer KABATAKU must keep sub_steps empty: {int_steps:?}"
    );
}

#[test]
fn wave3_sarrus_3x3_and_adjoin_2x2_attach_flat_sub_steps() {
    let env = BTreeMap::new();

    // 1. Determinan 3x3 Sarrus: [[2, 1, 3], [4, 2, 1], [1, 3, 2]] -> S_+ and S_- expose 3 diagonal products each
    let expr3 = r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}";
    let out_sarrus = generate_steps_by_method(expr3, "mat_det_formula", &env).unwrap();
    let MethodStepsOutput::MatrixVisual {
        summary_latex,
        steps: sarrus_steps,
        ..
    } = out_sarrus
    else {
        panic!("expected MatrixVisual for Sarrus 3x3");
    };
    assert_eq!(summary_latex, "25");
    assert_eq!(sarrus_steps[1].sub_steps.len(), 3, "S_+ must expose 3 main diagonal products");
    assert_eq!(sarrus_steps[2].sub_steps.len(), 3, "S_- must expose 3 secondary diagonal products");
    assert!(
        sarrus_steps[1]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"2 \cdot 2 \cdot 2 = 8")),
        "S_+ must show 2 * 2 * 2 = 8: {:?}",
        sarrus_steps[1].sub_steps
    );
    assert!(
        sarrus_steps[1]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"3 \cdot 4 \cdot 3 = 36")),
        "S_+ must show 3 * 4 * 3 = 36: {:?}",
        sarrus_steps[1].sub_steps
    );
    assert!(
        sarrus_steps
            .iter()
            .all(|st| st.sub_steps.len() <= 8 && st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()))
    );

    // 2. Invers Adjoin 2x2: [[4, 7], [2, 6]] -> det = 24 - 14 = 10, 4 element scaling sub_steps
    let expr2 = r"\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix}";
    let out_inv = generate_steps_by_method(expr2, "mat_inv_adjoin", &env).unwrap();
    let MethodStepsOutput::MatrixVisual {
        steps: inv_steps, ..
    } = out_inv
    else {
        panic!("expected MatrixVisual for Inv Adjoin 2x2");
    };
    assert_eq!(inv_steps[0].sub_steps.len(), 2, "det(A) step must show ad, bc, and ad - bc");
    assert!(
        inv_steps[0]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"4 \cdot 6 = 24") && s.left_latex.contains(r"7 \cdot 2 = 14")),
        "det(A) sub_steps must show Show-Before-Eval ad and bc: {:?}",
        inv_steps[0].sub_steps
    );
    assert_eq!(inv_steps[2].sub_steps.len(), 4, "scalar multiply step must show all 4 elements");
    assert!(
        inv_steps[2]
            .sub_steps
            .iter()
            .any(|s| s.left_latex.contains(r"\frac{1}{10} \cdot 6 = \frac{3}{5}")),
        "expected element (1,1) scaling 1/10 * 6 = 3/5: {:?}",
        inv_steps[2].sub_steps
    );
    assert!(
        inv_steps
            .iter()
            .all(|st| st.sub_steps.len() <= 8 && st.sub_steps.iter().all(|sub| sub.sub_steps.is_empty()))
    );
}

#[test]
fn wave5_sqrt_exp_and_log_laws_preserve_payloads_and_attach_sub_steps() {
    let env = BTreeMap::new();

    // 1. sqrt(72) = sqrt(36 * 2) = 6*sqrt(2), payload `sqrt(72)` stays intact
    let MethodStepsOutput::StepsList {
        summary_latex: s72,
        steps: st72,
        ..
    } = generate_steps_by_method("sqrt(72)", "sqrt_simplify", &env).unwrap()
    else {
        panic!("expected StepsList for sqrt(72)");
    };
    assert_eq!(st72[0].left_latex, "sqrt(72)");
    assert!(s72.contains("6") && s72.contains(r"\sqrt{2}"));
    assert_eq!(st72[0].sub_steps.len(), 2);
    assert!(st72[0].sub_steps[0].left_latex.contains(r"\sqrt{36 \cdot 2}"));

    // Square-free sqrt(10) has empty sub_steps (no jump)
    let MethodStepsOutput::StepsList { steps: st10, .. } =
        generate_steps_by_method("sqrt(10)", "sqrt_simplify", &env).unwrap()
    else {
        panic!("expected StepsList for sqrt(10)");
    };
    assert!(st10[0].sub_steps.is_empty());

    // 2. exp_laws: 2^2 * 2^3 -> chain payload stays intact + sub_steps
    let MethodStepsOutput::StepsList { steps: exp_st, .. } =
        generate_steps_by_method("2^2 * 2^3", "exp_laws", &env).unwrap()
    else {
        panic!("expected StepsList for exp_laws");
    };
    assert!(exp_st[0].left_latex.starts_with("chain|2|"));
    assert!(!exp_st[0].sub_steps.is_empty());

    // 3. log_laws: log(4) + log(25) -> combine payload stays intact + sub_steps
    let MethodStepsOutput::StepsList { steps: log_st, .. } =
        generate_steps_by_method("log(4) + log(25)", "log_laws", &env).unwrap()
    else {
        panic!("expected StepsList for log_laws");
    };
    assert!(log_st[0].left_latex.starts_with("combine|log|+|4|25|"));
    assert_eq!(log_st[0].sub_steps.len(), 2);

    for all in [st72, st10, exp_st, log_st] {
        for st in &all {
            assert_eq!(st.description.matches('$').count() % 2, 0);
            assert!(st.sub_steps.len() <= 8);
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty());
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
    }
}
