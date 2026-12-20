//! Path A of `jika(...)`: exact algebraic identities without root-finding.
//!
//! Covers:
//! 1. Reciprocal family (`u ± 1/u = k` -> `u^2 + 1/u^2`, `u^3 ± 1/u^3`, `u^4 + 1/u^4`)
//!    plus optional exact root-substitution verification.
//! 2. Two-variable symmetric identities (`a ± b = s` and `a*b = p`).
//! 3. Linear/polynomial block multiples (`P = c` -> `alpha*P + beta`).
//! 4. Homogeneous ratios (`a/b = r` -> `N(a, b) / D(a, b)` where `b` cancels).

use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::equation::{EquationOutcome, solve_equation_str};
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp, split_top_level_equation};
use crate::steps::LinearStepKind;

use super::{
    ParsedConditional, conditional_expr_to_latex, eval_const_exact, eval_const_rational,
    format_answer_set, make_step, parse_clean, unbound_vars,
};
use crate::conditional::ConditionalEvalResult;

/// Classification of detected Path A identity methods.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum IdentityMethodKind {
    Reciprocal { has_real_roots: bool },
    Symmetric,
    BlockMultiple,
    HomogeneousRatio,
}

#[derive(Debug, Clone)]
struct ReciprocalCond {
    var: String,
    is_plus: bool,
    k: ExactValue,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum ReciprocalTarget {
    SqPlus,
    CubePlus,
    CubeMinus,
    FourthPlus,
}

/// Detects whether `parsed` qualifies for a Path A fast-identity method.
pub(crate) fn detect_identity_kind(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<IdentityMethodKind> {
    if let Some((rc, _)) = match_reciprocal(parsed, env) {
        let has_real_roots = reciprocal_has_real_roots(&rc);
        return Some(IdentityMethodKind::Reciprocal { has_real_roots });
    }
    if try_solve_symmetric(parsed, env).is_some() {
        return Some(IdentityMethodKind::Symmetric);
    }
    if try_solve_block_multiple(parsed, env).is_some() {
        return Some(IdentityMethodKind::BlockMultiple);
    }
    if try_solve_homogeneous_ratio(parsed, env).is_some() {
        return Some(IdentityMethodKind::HomogeneousRatio);
    }
    None
}

/// Attempts all Path A identity solvers in priority order.
pub(crate) fn try_solve_identity(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    if let Some(res) = try_solve_reciprocal(parsed, env) {
        return Some(res);
    }
    if let Some(res) = try_solve_symmetric(parsed, env) {
        return Some(res);
    }
    if let Some(res) = try_solve_block_multiple(parsed, env) {
        return Some(res);
    }
    if let Some(res) = try_solve_homogeneous_ratio(parsed, env) {
        return Some(res);
    }
    None
}

// ---------------------------------------------------------------------------
// 1. Reciprocal family: u ± 1/u = k
// ---------------------------------------------------------------------------

fn parse_var_power_term(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<(String, i32)> {
    match expr {
        Expr::Var(v) if v != "pi" && v != "e" && !env.contains_key(v) => Some((v.clone(), 1)),
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            if let Expr::Var(v) = left.as_ref()
                && v != "pi"
                && v != "e"
                && !env.contains_key(v)
                && let Some(r) = eval_const_rational(right, env)
                && r.denominator().is_one()
                && let Ok(p) = i32::try_from(r.numerator())
                && (-4..=4).contains(&p)
                && p != 0
            {
                return Some((v.clone(), p));
            }
            None
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let num = eval_const_rational(left, env)?;
            if num != RBig::ONE {
                return None;
            }
            let (v, p) = parse_var_power_term(right, env)?;
            Some((v, -p))
        }
        _ => None,
    }
}

fn match_reciprocal_pair(
    expr: &Expr,
    expected_power: i32,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(String, bool)> {
    let Expr::Binary { op, left, right } = expr else {
        return None;
    };
    let is_plus = match op {
        BinaryOp::Add => true,
        BinaryOp::Sub => false,
        _ => return None,
    };
    let (v1, p1) = parse_var_power_term(left, env)?;
    let (v2, p2) = parse_var_power_term(right, env)?;
    if v1 != v2 {
        return None;
    }
    if p1 == expected_power && p2 == -expected_power {
        return Some((v1, is_plus));
    }
    if is_plus && p1 == -expected_power && p2 == expected_power {
        return Some((v1, true));
    }
    None
}

fn match_reciprocal(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(ReciprocalCond, ReciprocalTarget)> {
    if parsed.conditions.len() != 1 {
        return None;
    }
    let cleaned_cond = crate::expr::sanitize_latex_decorations(&parsed.conditions[0]);
    let (lhs_s, rhs_s) = split_top_level_equation(&cleaned_cond)?;
    let lhs = parse_clean(lhs_s).ok()?;
    let rhs = parse_clean(rhs_s).ok()?;

    let cond = if let Some((var, is_plus)) = match_reciprocal_pair(&lhs, 1, env)
        && let Some(k) = eval_const_exact(&rhs, env)
    {
        ReciprocalCond { var, is_plus, k }
    } else if let Some((var, is_plus)) = match_reciprocal_pair(&rhs, 1, env)
        && let Some(k) = eval_const_exact(&lhs, env)
    {
        ReciprocalCond { var, is_plus, k }
    } else {
        return None;
    };

    let target_ast = parse_clean(&parsed.target).ok()?;
    let target = if let Some((tv, true)) = match_reciprocal_pair(&target_ast, 2, env)
        && tv == cond.var
    {
        ReciprocalTarget::SqPlus
    } else if let Some((tv, true)) = match_reciprocal_pair(&target_ast, 3, env)
        && tv == cond.var
        && cond.is_plus
    {
        ReciprocalTarget::CubePlus
    } else if let Some((tv, false)) = match_reciprocal_pair(&target_ast, 3, env)
        && tv == cond.var
        && !cond.is_plus
    {
        ReciprocalTarget::CubeMinus
    } else if let Some((tv, true)) = match_reciprocal_pair(&target_ast, 4, env)
        && tv == cond.var
    {
        ReciprocalTarget::FourthPlus
    } else {
        return None;
    };

    Some((cond, target))
}

/// Returns `true` when `parsed` matches a reciprocal condition (`u + 1/u = k`) with no real roots (`|k| < 2`).
pub(crate) fn is_nonreal_reciprocal(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> bool {
    match_reciprocal(parsed, env).is_some_and(|(rc, _)| !reciprocal_has_real_roots(&rc))
}

fn reciprocal_has_real_roots(rc: &ReciprocalCond) -> bool {
    // u + 1/u = k -> u^2 - ku + 1 = 0 -> D = k^2 - 4 >= 0
    // u - 1/u = k -> u^2 - ku - 1 = 0 -> D = k^2 + 4 > 0 (always real)
    if !rc.is_plus {
        return true;
    }
    let Ok(k_sq) = rc.k.checked_mul(&rc.k) else {
        return false;
    };
    let Ok(disc) = k_sq.checked_sub(&ExactValue::from_int(4)) else {
        return false;
    };
    !disc.is_negative()
}

fn try_solve_reciprocal(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    let (rc, target) = match_reciprocal(parsed, env)?;
    let v = &rc.var;
    let k_tex = rc.k.to_latex();
    let k_needs_paren = rc.k.is_negative()
        || matches!(rc.k, ExactValue::Radical { .. })
        || matches!(&rc.k, ExactValue::Rational(r) if !r.denominator().is_one());
    let k_paren = if k_needs_paren {
        format!(r"\left({k_tex}\right)")
    } else {
        k_tex.clone()
    };
    let has_real_roots = reciprocal_has_real_roots(&rc);
    let sign_sym = if rc.is_plus { "+" } else { "-" };
    let base_lhs = format!(r"{v} {sign_sym} \frac{{1}}{{{v}}}");
    let two = ExactValue::from_int(2);
    let three = ExactValue::from_int(3);
    let k_sq = rc.k.checked_mul(&rc.k).ok()?;

    let mut steps = Vec::new();
    steps.push(make_step(
        LinearStepKind::Initial,
        format!("Tulis syarat yang diketahui dengan variabel ${v}$."),
        base_lhs.clone(),
        k_tex.clone(),
        Vec::new(),
    ));

    let (target_latex, answer) = match target {
        ReciprocalTarget::SqPlus => {
            let t_tex = format!(r"{v}^2 + \frac{{1}}{{{v}^2}}");
            let val = if rc.is_plus {
                k_sq.checked_sub(&two).ok()?
            } else {
                k_sq.checked_add(&two).ok()?
            };
            let cross_sub = if rc.is_plus {
                vec![
                    make_step(
                        LinearStepKind::CombineLikeTerms,
                        format!("Jabarkan bentuk kuadrat $(a + b)^2 = a^2 + 2ab + b^2$ dengan $a = {v}$ dan $b = \\frac{{1}}{{{v}}}$."),
                        format!(r"\left({v} + \frac{{1}}{{{v}}}\right)^2"),
                        format!(r"{v}^2 + 2 \cdot {v} \cdot \frac{{1}}{{{v}}} + \frac{{1}}{{{v}^2}}"),
                        Vec::new(),
                    ),
                    make_step(
                        LinearStepKind::CombineLikeTerms,
                        format!("Suku tengah saling mencoret: $2 \\cdot {v} \\cdot \\frac{{1}}{{{v}}} = 2$, lalu dipindah ke ruas kanan menjadi $-2$."),
                        format!(r"2 \cdot {v} \cdot \frac{{1}}{{{v}}}"),
                        "2".to_string(),
                        Vec::new(),
                    ),
                ]
            } else {
                vec![
                    make_step(
                        LinearStepKind::CombineLikeTerms,
                        format!("Jabarkan bentuk kuadrat $(a - b)^2 = a^2 - 2ab + b^2$ dengan $a = {v}$ dan $b = \\frac{{1}}{{{v}}}$."),
                        format!(r"\left({v} - \frac{{1}}{{{v}}}\right)^2"),
                        format!(r"{v}^2 - 2 \cdot {v} \cdot \frac{{1}}{{{v}}} + \frac{{1}}{{{v}^2}}"),
                        Vec::new(),
                    ),
                    make_step(
                        LinearStepKind::MoveConstantTerm,
                        format!("Perhatikan tandanya: $-2 \\cdot {v} \\cdot \\frac{{1}}{{{v}}} = -2$, sehingga saat pindah ke ruas kanan berubah menjadi $+2$, bukan $-2$."),
                        format!(r"-2 \cdot {v} \cdot \frac{{1}}{{{v}}}"),
                        "-2".to_string(),
                        Vec::new(),
                    ),
                ]
            };

            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Kuadratkan kedua ruas untuk memunculkan ${t_tex}$."),
                format!(r"\left({base_lhs}\right)^2"),
                format!(r"{k_paren}^2"),
                cross_sub,
            ));

            let move_sign = if rc.is_plus { "-" } else { "+" };
            let move_desc = if rc.is_plus {
                "Pindahkan konstanta $2$ ke ruas kanan lalu hitung nilainya.".to_string()
            } else {
                "Pindahkan $-2$ ke ruas kanan menjadi $+2$ lalu hitung nilainya.".to_string()
            };
            steps.push(make_step(
                LinearStepKind::MoveConstantTerm,
                move_desc,
                t_tex.clone(),
                format!(r"{k_paren}^2 {move_sign} 2 = {} {move_sign} 2", k_sq.to_latex()),
                Vec::new(),
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Hasil eksak diperoleh langsung dari identitas kuadrat.".to_string(),
                t_tex.clone(),
                val.to_latex(),
                Vec::new(),
            ));
            (t_tex, val)
        }
        ReciprocalTarget::CubePlus => {
            let t_tex = format!(r"{v}^3 + \frac{{1}}{{{v}^3}}");
            let k_cube = k_sq.checked_mul(&rc.k).ok()?;
            let three_k = three.checked_mul(&rc.k).ok()?;
            let val = k_cube.checked_sub(&three_k).ok()?;

            let sub = vec![
                make_step(
                    LinearStepKind::CombineLikeTerms,
                    "Pakai penjabaran kubik $(a + b)^3 = a^3 + b^3 + 3ab(a + b)$.".to_string(),
                    format!(r"\left({v} + \frac{{1}}{{{v}}}\right)^3"),
                    format!(r"{v}^3 + \frac{{1}}{{{v}^3}} + 3 \cdot {v} \cdot \frac{{1}}{{{v}}}\left({v} + \frac{{1}}{{{v}}}\right)"),
                    Vec::new(),
                ),
                make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Karena ${v} \\cdot \\frac{{1}}{{{v}}} = 1$ dan ${base_lhs} = {k_tex}$, suku tengah menyederhana menjadi $3({k_tex}) = {}$.", three_k.to_latex()),
                    format!(r"3\left({base_lhs}\right)"),
                    three_k.to_latex(),
                    Vec::new(),
                ),
            ];
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Pangkatkan tiga kedua ruas untuk memunculkan ${t_tex}$."),
                format!(r"{t_tex} + 3\left({base_lhs}\right)"),
                format!(r"{k_paren}^3"),
                sub,
            ));
            steps.push(make_step(
                LinearStepKind::MoveConstantTerm,
                format!("Substitusi ${base_lhs} = {k_tex}$ lalu pindahkan ke ruas kanan."),
                t_tex.clone(),
                format!(r"{k_paren}^3 - 3 \cdot {k_paren} = {} - {}", k_cube.to_latex(), three_k.to_latex()),
                Vec::new(),
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Sederhanakan pengurangan untuk mendapat hasil akhir.".to_string(),
                t_tex.clone(),
                val.to_latex(),
                Vec::new(),
            ));
            (t_tex, val)
        }
        ReciprocalTarget::CubeMinus => {
            let t_tex = format!(r"{v}^3 - \frac{{1}}{{{v}^3}}");
            let k_cube = k_sq.checked_mul(&rc.k).ok()?;
            let three_k = three.checked_mul(&rc.k).ok()?;
            let val = k_cube.checked_add(&three_k).ok()?;

            let sub = vec![
                make_step(
                    LinearStepKind::CombineLikeTerms,
                    "Pakai penjabaran kubik $(a - b)^3 = a^3 - b^3 - 3ab(a - b)$.".to_string(),
                    format!(r"\left({v} - \frac{{1}}{{{v}}}\right)^3"),
                    format!(r"{v}^3 - \frac{{1}}{{{v}^3}} - 3 \cdot {v} \cdot \frac{{1}}{{{v}}}\left({v} - \frac{{1}}{{{v}}}\right)"),
                    Vec::new(),
                ),
                make_step(
                    LinearStepKind::MoveConstantTerm,
                    format!("Perhatikan tanda minus: $-3({k_tex})$ pindah ke ruas kanan menjadi $+3({k_tex}) = +{}$.", three_k.to_latex()),
                    format!(r"-3\left({base_lhs}\right)"),
                    format!(r"-{}", three_k.to_latex()),
                    Vec::new(),
                ),
            ];
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Pangkatkan tiga kedua ruas untuk memunculkan ${t_tex}$."),
                format!(r"{t_tex} - 3\left({base_lhs}\right)"),
                format!(r"{k_paren}^3"),
                sub,
            ));
            steps.push(make_step(
                LinearStepKind::MoveConstantTerm,
                format!("Substitusi ${base_lhs} = {k_tex}$ dan pindahkan $-3({k_tex})$ ke ruas kanan menjadi tanda tambah."),
                t_tex.clone(),
                format!(r"{k_paren}^3 + 3 \cdot {k_paren} = {} + {}", k_cube.to_latex(), three_k.to_latex()),
                Vec::new(),
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Jumlahkan hasilnya secara eksak.".to_string(),
                t_tex.clone(),
                val.to_latex(),
                Vec::new(),
            ));
            (t_tex, val)
        }
        ReciprocalTarget::FourthPlus => {
            let sq_tex = format!(r"{v}^2 + \frac{{1}}{{{v}^2}}");
            let t_tex = format!(r"{v}^4 + \frac{{1}}{{{v}^4}}");
            let sq_val = if rc.is_plus {
                k_sq.checked_sub(&two).ok()?
            } else {
                k_sq.checked_add(&two).ok()?
            };
            let sq_sq = sq_val.checked_mul(&sq_val).ok()?;
            let val = sq_sq.checked_sub(&two).ok()?;
            let move_sign = if rc.is_plus { "-" } else { "+" };

            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Cari dulu ${sq_tex}$ dengan mengkuadratkan syarat awal."),
                sq_tex.clone(),
                format!(r"{k_paren}^2 {move_sign} 2 = {}", sq_val.to_latex()),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Suku tengah $\\pm 2 \\cdot {v} \\cdot \\frac{{1}}{{{v}}} = \\pm 2$ dipindah ke ruas kanan menjadi ${move_sign}2$."),
                    format!(r"\left({base_lhs}\right)^2"),
                    format!(r"{sq_tex} {} 2", if rc.is_plus { "+" } else { "-" }),
                    Vec::new(),
                )],
            ));
            let sq_paren = if sq_val.is_negative() || matches!(sq_val, ExactValue::Radical { .. }) {
                format!(r"\left({}\right)", sq_val.to_latex())
            } else {
                sq_val.to_latex()
            };
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Kuadratkan sekali lagi hasil ${sq_tex}$ lalu kurangi $2$."),
                t_tex.clone(),
                format!(r"{sq_paren}^2 - 2 = {} - 2", sq_sq.to_latex()),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Penjabaran $\\left({sq_tex}\\right)^2 = {t_tex} + 2 \\cdot {v}^2 \\cdot \\frac{{1}}{{{v}^2}} = {t_tex} + 2$."),
                    format!(r"\left({sq_tex}\right)^2"),
                    format!(r"{t_tex} + 2"),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Nilai pangkat empat selesai dihitung bertahap tanpa mencari akar.".to_string(),
                t_tex.clone(),
                val.to_latex(),
                Vec::new(),
            ));
            (t_tex, val)
        }
    };

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    if !has_real_roots {
        if let Some(last_step) = steps.last_mut() {
            last_step.description = format!(
                "{} Catatan domain: tidak ada bilangan real ${v}$ dengan $|{v} + \\frac{{1}}{{{v}}}| < 2$, jadi nilai ini berlaku pada domain bilangan kompleks $\\mathbb{{C}}$.",
                last_step.description
            );
            last_step.sub_steps.push(make_step(
                LinearStepKind::MoveConstantTerm,
                format!(
                    "Cek diskriminan persamaan kuadrat ${v}^2 - ({k_tex}){v} + 1 = 0$: $D = ({k_tex})^2 - 4 < 0$, sehingga ${v} \\notin \\mathbb{{R}}$."
                ),
                format!(r"\left|{v} + \frac{{1}}{{{v}}}\right| \ge 2 \;\; ({v} \in \mathbb{{R}})"),
                format!(r"\text{{Domain: }} {v} \in \mathbb{{C}}"),
                Vec::new(),
            ));
        }
    }
    let answers = vec![answer];
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);
    Some(ConditionalEvalResult {
        expr_latex: conditional_expr_to_latex(&raw_expr),
        display,
        summary_latex,
        answer_values: answers,
        method_title: "Identitas Aljabar (Cara Cepat)".to_string(),
        steps,
    })
}

/// Secondary method: solves the quadratic `u^2 - ku ± 1 = 0` and substitutes the exact root into the target.
pub(crate) fn try_solve_reciprocal_root_verify(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    let (rc, _target) = match_reciprocal(parsed, env)?;
    if !reciprocal_has_real_roots(&rc) {
        return None;
    }
    let v = &rc.var;
    let c_sign = if rc.is_plus { "+" } else { "-" };
    let quad_str = format!("{v}^2 - ({})*{v} {c_sign} 1 = 0", rc.k);
    let outcome = solve_equation_str(&quad_str, env).ok()?;
    let roots = match outcome {
        EquationOutcome::Quadratic { roots, .. } if !roots.is_empty() => roots,
        _ => return None,
    };

    let target_ast = parse_clean(&parsed.target).ok()?;
    let target_latex = target_ast.to_latex();
    let mut sub_env = env.clone();
    sub_env.insert(v.clone(), roots[0].clone());
    let val = target_ast.eval(&sub_env).ok()?;

    let mut steps = Vec::new();
    let sign_sym = if rc.is_plus { "+" } else { "-" };
    steps.push(make_step(
        LinearStepKind::Initial,
        format!("Kalikan kedua ruas ${v} {sign_sym} \\frac{{1}}{{{v}}} = {}$ dengan ${v}$ (syarat ${v} \\ne 0$).", rc.k.to_latex()),
        format!(r"{v}^2 - ({}){v} {c_sign} 1", rc.k.to_latex()),
        "0".to_string(),
        Vec::new(),
    ));
    let roots_tex = roots
        .iter()
        .map(ExactValue::to_latex)
        .collect::<Vec<_>>()
        .join(r",\;\; ");
    steps.push(make_step(
        LinearStepKind::CombineLikeTerms,
        format!("Selesaikan persamaan kuadrat untuk mendapat akar real ${v}$."),
        v.clone(),
        roots_tex,
        Vec::new(),
    ));
    steps.push(make_step(
        LinearStepKind::DivideByCoefficient,
        format!("Substitusi salah satu akar ${v} = {}$ ke target ${target_latex}$.", roots[0].to_latex()),
        target_latex.clone(),
        val.to_latex(),
        vec![make_step(
            LinearStepKind::CombineLikeTerms,
            "Kedua akar saling berkebalikan (atau negatif berkebalikan), jadi hasil akhirnya identik dengan cara cepat.".to_string(),
            format!(r"\text{{Hasil substitusi}}"),
            val.to_latex(),
            Vec::new(),
        )],
    ));
    steps.push(make_step(
        LinearStepKind::Conclude,
        "Hasil verifikasi substitusi akar cocok persis dengan identitas aljabar.".to_string(),
        target_latex.clone(),
        val.to_latex(),
        Vec::new(),
    ));

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    let answers = vec![val];
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);
    Some(ConditionalEvalResult {
        expr_latex: conditional_expr_to_latex(&raw_expr),
        display,
        summary_latex,
        answer_values: answers,
        method_title: "Verifikasi Substitusi Akar".to_string(),
        steps,
    })
}

// ---------------------------------------------------------------------------
// Exact Multivariate Polynomial Helper (for Symmetric, Block, and Ratio paths)
// ---------------------------------------------------------------------------

/// Multivariate polynomial over `RBig`: maps sorted `Vec<(var, exp)>` (empty vec = constant) -> coeff.
type MultiPoly = BTreeMap<Vec<(String, u32)>, RBig>;

fn poly_zero() -> MultiPoly {
    BTreeMap::new()
}

fn poly_const(c: RBig) -> MultiPoly {
    let mut p = BTreeMap::new();
    if !c.is_zero() {
        p.insert(Vec::new(), c);
    }
    p
}

fn poly_var(name: &str) -> MultiPoly {
    let mut p = BTreeMap::new();
    p.insert(vec![(name.to_string(), 1)], RBig::ONE);
    p
}

fn poly_add(a: &MultiPoly, b: &MultiPoly) -> MultiPoly {
    let mut out = a.clone();
    for (m, c) in b {
        let entry = out.entry(m.clone()).or_insert_with(|| RBig::ZERO);
        *entry = &*entry + c;
        if entry.is_zero() {
            out.remove(m);
        }
    }
    out
}

fn poly_neg(a: &MultiPoly) -> MultiPoly {
    a.iter().map(|(m, c)| (m.clone(), -c)).collect()
}

fn poly_sub(a: &MultiPoly, b: &MultiPoly) -> MultiPoly {
    poly_add(a, &poly_neg(b))
}

fn mul_monomials(a: &[(String, u32)], b: &[(String, u32)]) -> Vec<(String, u32)> {
    let mut map: BTreeMap<String, u32> = BTreeMap::new();
    for (v, e) in a {
        *map.entry(v.clone()).or_insert(0) += *e;
    }
    for (v, e) in b {
        *map.entry(v.clone()).or_insert(0) += *e;
    }
    map.into_iter().filter(|(_, e)| *e > 0).collect()
}

fn poly_mul(a: &MultiPoly, b: &MultiPoly) -> Option<MultiPoly> {
    if a.len().saturating_mul(b.len()) > 256 {
        return None;
    }
    let mut out = poly_zero();
    for (ma, ca) in a {
        for (mb, cb) in b {
            let m = mul_monomials(ma, mb);
            let deg: u32 = m.iter().map(|(_, e)| *e).sum();
            if deg > 8 {
                return None;
            }
            let prod = ca * cb;
            let entry = out.entry(m.clone()).or_insert_with(|| RBig::ZERO);
            *entry = &*entry + &prod;
            if entry.is_zero() {
                out.remove(&m);
            }
        }
    }
    Some(out)
}

fn expr_to_multipoly(expr: &Expr, env: &BTreeMap<String, ExactValue>) -> Option<MultiPoly> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(poly_const(r.clone())),
        Expr::Var(name) => {
            if let Some(val) = env.get(name) {
                if let ExactValue::Rational(r) = val {
                    return Some(poly_const(r.clone()));
                }
                return None;
            }
            if name == "pi" || name == "e" {
                return None;
            }
            Some(poly_var(name))
        }
        Expr::Unary { op, expr: inner } => {
            let p = expr_to_multipoly(inner, env)?;
            Some(match op {
                UnaryOp::Pos => p,
                UnaryOp::Neg => poly_neg(&p),
            })
        }
        Expr::Binary { op, left, right } => match op {
            BinaryOp::Add => Some(poly_add(
                &expr_to_multipoly(left, env)?,
                &expr_to_multipoly(right, env)?,
            )),
            BinaryOp::Sub => Some(poly_sub(
                &expr_to_multipoly(left, env)?,
                &expr_to_multipoly(right, env)?,
            )),
            BinaryOp::Mul => poly_mul(
                &expr_to_multipoly(left, env)?,
                &expr_to_multipoly(right, env)?,
            ),
            BinaryOp::Div => {
                let den = eval_const_rational(right, env)?;
                if den.is_zero() {
                    return None;
                }
                let inv = RBig::ONE / den;
                poly_mul(&expr_to_multipoly(left, env)?, &poly_const(inv))
            }
            BinaryOp::Pow => {
                let exp_r = eval_const_rational(right, env)?;
                if !exp_r.denominator().is_one() {
                    return None;
                }
                let exp = u32::try_from(exp_r.numerator()).ok()?;
                if exp > 6 {
                    return None;
                }
                let base = expr_to_multipoly(left, env)?;
                let mut acc = poly_const(RBig::ONE);
                for _ in 0..exp {
                    acc = poly_mul(&acc, &base)?;
                }
                Some(acc)
            }
        },
        _ => None,
    }
}

fn poly_const_term(p: &MultiPoly) -> RBig {
    p.get(&Vec::new()).cloned().unwrap_or(RBig::ZERO)
}

fn poly_non_const(p: &MultiPoly) -> MultiPoly {
    p.iter()
        .filter(|(m, _)| !m.is_empty())
        .map(|(m, c)| (m.clone(), c.clone()))
        .collect()
}

fn poly_coeff_mono(p: &MultiPoly, mono: &[(&str, u32)]) -> RBig {
    let mut key: Vec<(String, u32)> = mono
        .iter()
        .filter(|(_, e)| *e > 0)
        .map(|(v, e)| ((*v).to_string(), *e))
        .collect();
    key.sort_by(|x, y| x.0.cmp(&y.0));
    p.get(&key).cloned().unwrap_or(RBig::ZERO)
}

// ---------------------------------------------------------------------------
// 2. Two-Variable Symmetric Identities (a ± b = s, ab = p)
// ---------------------------------------------------------------------------

struct SymPairCond {
    a: String,
    b: String,
    is_plus: bool,
    s: RBig,
    p: RBig,
}

fn extract_sym_pair(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<SymPairCond> {
    if parsed.conditions.len() != 2 {
        return None;
    }
    let mut sum_diff: Option<(String, String, bool, RBig)> = None;
    let mut prod: Option<(String, String, RBig)> = None;

    for raw in &parsed.conditions {
        let cleaned = crate::expr::sanitize_latex_decorations(raw);
        let (ls, rs) = split_top_level_equation(&cleaned)?;
        let diff_p = poly_sub(
            &expr_to_multipoly(&parse_clean(ls).ok()?, env)?,
            &expr_to_multipoly(&parse_clean(rs).ok()?, env)?,
        );
        let var_part = poly_non_const(&diff_p);
        let rhs_c = -poly_const_term(&diff_p);

        // Check `a*b = p`: single monomial `[(v1,1),(v2,1)]` with coeff k
        if var_part.len() == 1 {
            let (mono, coeff) = var_part.iter().next()?;
            if mono.len() == 2 && mono[0].1 == 1 && mono[1].1 == 1 && !coeff.is_zero() {
                prod = Some((mono[0].0.clone(), mono[1].0.clone(), rhs_c / coeff));
                continue;
            }
        }

        // Check `a ± b = s`: two degree-1 monomials with equal magnitude coeffs
        if var_part.len() == 2 {
            let mut it = var_part.iter();
            let (m1, c1) = it.next()?;
            let (m2, c2) = it.next()?;
            if m1.len() == 1 && m1[0].1 == 1 && m2.len() == 1 && m2[0].1 == 1 {
                if c1 == c2 && !c1.is_zero() {
                    sum_diff = Some((m1[0].0.clone(), m2[0].0.clone(), true, rhs_c / c1));
                    continue;
                }
                if c1 == &-c2 && !c1.is_zero() {
                    // Preserve sign order: if c1 > 0 -> m1 - m2 = rhs/c1; else m2 - m1 = rhs/c2
                    if c1 > &RBig::ZERO {
                        sum_diff = Some((m1[0].0.clone(), m2[0].0.clone(), false, rhs_c / c1));
                    } else {
                        sum_diff = Some((m2[0].0.clone(), m1[0].0.clone(), false, rhs_c / c2));
                    }
                    continue;
                }
            }
        }
    }

    let (sa, sb, is_plus, s) = sum_diff?;
    let (pa, pb, p) = prod?;
    let same_pair = (sa == pa && sb == pb) || (sa == pb && sb == pa);
    if !same_pair {
        return None;
    }
    Some(SymPairCond {
        a: sa,
        b: sb,
        is_plus,
        s,
        p,
    })
}

fn try_solve_symmetric(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    let sp = extract_sym_pair(parsed, env)?;
    let target_ast = parse_clean(&parsed.target).ok()?;
    let target_latex = target_ast.to_latex();
    let a = &sp.a;
    let b = &sp.b;
    let s_ev = ExactValue::Rational(sp.s.clone());
    let p_ev = ExactValue::Rational(sp.p.clone());
    let s_tex = s_ev.to_latex();
    let p_tex = p_ev.to_latex();
    let s_paren = if sp.s < RBig::ZERO {
        format!(r"\left({s_tex}\right)")
    } else {
        s_tex.clone()
    };
    let sign_sym = if sp.is_plus { "+" } else { "-" };

    let sym_given = crate::senior_high::join_math_clauses(&[
        format!(r"{a} {sign_sym} {b} = {s_tex}"),
        format!(r"{a}{b} = {p_tex}"),
    ]);
    let mut steps = vec![make_step(
        LinearStepKind::Initial,
        "Catat syarat jumlah/selisih dan hasil kali yang diketahui.".to_string(),
        sym_given.clone(),
        sym_given,
        Vec::new(),
    )];

    // Check fractional targets first: `1/a + 1/b` and `a/b + b/a`
    let answer_opt: Option<ExactValue> = if let Expr::Binary {
        op: BinaryOp::Add,
        left,
        right,
    } = &target_ast
    {
        if is_unit_reciprocal_of(left, a, env) && is_unit_reciprocal_of(right, b, env)
            || is_unit_reciprocal_of(left, b, env) && is_unit_reciprocal_of(right, a, env)
        {
            if !sp.is_plus || sp.p.is_zero() {
                None
            } else {
                let ans = ExactValue::Rational(&sp.s / &sp.p);
                steps.push(make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Samakan penyebut pecahan menjadi ${a}{b}$."),
                    format!(r"\frac{{1}}{{{a}}} + \frac{{1}}{{{b}}}"),
                    format!(r"\frac{{{a} + {b}}}{{{a}{b}}}"),
                    Vec::new(),
                ));
                steps.push(make_step(
                    LinearStepKind::Conclude,
                    format!("Substitusi ${a} + {b} = {s_tex}$ dan ${a}{b} = {p_tex}$."),
                    target_latex.clone(),
                    format!(r"\frac{{{s_tex}}}{{{p_tex}}} = {}", ans.to_latex()),
                    Vec::new(),
                ));
                Some(ans)
            }
        } else if is_var_ratio(left, a, b) && is_var_ratio(right, b, a)
            || is_var_ratio(left, b, a) && is_var_ratio(right, a, b)
        {
            if sp.p.is_zero() {
                None
            } else {
                let s_sq = &sp.s * &sp.s;
                let two_p = RBig::from(2) * &sp.p;
                let sq_sum = if sp.is_plus {
                    &s_sq - &two_p
                } else {
                    &s_sq + &two_p
                };
                let ans = ExactValue::Rational(&sq_sum / &sp.p);
                let op_txt = if sp.is_plus { "-" } else { "+" };
                steps.push(make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Samakan penyebut menjadi ${a}{b}$ lalu ubah pembilang ${a}^2 + {b}^2$."),
                    format!(r"\frac{{{a}}}{{{b}}} + \frac{{{b}}}{{{a}}}"),
                    format!(r"\frac{{{a}^2 + {b}^2}}{{{a}{b}}} = \frac{{\left({a} {sign_sym} {b}\right)^2 {op_txt} 2{a}{b}}}{{{a}{b}}}"),
                    vec![make_step(
                        LinearStepKind::CombineLikeTerms,
                        format!("Hitung ${a}^2 + {b}^2 = {s_paren}^2 {op_txt} 2({p_tex}) = {}$.", ExactValue::Rational(sq_sum.clone()).to_latex()),
                        format!(r"{a}^2 + {b}^2"),
                        ExactValue::Rational(sq_sum.clone()).to_latex(),
                        Vec::new(),
                    )],
                ));
                steps.push(make_step(
                    LinearStepKind::Conclude,
                    "Bagi hasil pembilang dengan penyebut secara eksak.".to_string(),
                    target_latex.clone(),
                    format!(r"\frac{{{}}}{{{p_tex}}} = {}", ExactValue::Rational(sq_sum).to_latex(), ans.to_latex()),
                    Vec::new(),
                ));
                Some(ans)
            }
        } else {
            None
        }
    } else {
        None
    };

    let answer = if let Some(v) = answer_opt {
        v
    } else {
        // Polynomial symmetric targets in (a, b)
        let tp = expr_to_multipoly(&target_ast, env)?;
        let c_a2 = poly_coeff_mono(&tp, &[(a, 2)]);
        let c_b2 = poly_coeff_mono(&tp, &[(b, 2)]);
        let c_ab = poly_coeff_mono(&tp, &[(a, 1), (b, 1)]);
        let c_a3 = poly_coeff_mono(&tp, &[(a, 3)]);
        let c_b3 = poly_coeff_mono(&tp, &[(b, 3)]);

        if tp.len() == 2 && c_a2 == RBig::ONE && c_b2 == RBig::ONE {
            // a^2 + b^2
            let s_sq = &sp.s * &sp.s;
            let two_p = RBig::from(2) * &sp.p;
            let val_r = if sp.is_plus { &s_sq - &two_p } else { &s_sq + &two_p };
            let op_txt = if sp.is_plus { "-" } else { "+" };
            let ans = ExactValue::Rational(val_r);
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Gunakan identitas ${a}^2 + {b}^2 = ({a} {sign_sym} {b})^2 {op_txt} 2{a}{b}$."),
                format!(r"{a}^2 + {b}^2"),
                format!(r"\left({a} {sign_sym} {b}\right)^2 {op_txt} 2{a}{b}"),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Substitusi ${a} {sign_sym} {b} = {s_tex}$ dan ${a}{b} = {p_tex}$."),
                    format!(r"{s_paren}^2 {op_txt} 2({p_tex})"),
                    format!(r"{} {op_txt} {}", ExactValue::Rational(s_sq).to_latex(), ExactValue::Rational(two_p).to_latex()),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Hitung hasil akhirnya secara eksak.".to_string(),
                target_latex.clone(),
                ans.to_latex(),
                Vec::new(),
            ));
            ans
        } else if tp.len() == 3 && c_a2 == RBig::ONE && c_b2 == RBig::ONE && c_ab == RBig::from(-2) && sp.is_plus {
            // (a - b)^2 = (a + b)^2 - 4ab
            let s_sq = &sp.s * &sp.s;
            let four_p = RBig::from(4) * &sp.p;
            let ans = ExactValue::Rational(&s_sq - &four_p);
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Ubah $({a} - {b})^2$ menjadi $({a} + {b})^2 - 4{a}{b}$."),
                format!(r"\left({a} - {b}\right)^2"),
                format!(r"\left({a} + {b}\right)^2 - 4{a}{b}"),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Karena $({a}+{b})^2 = {a}^2 + 2{a}{b} + {b}^2$, mengurangi $4{a}{b}$ menghasilkan ${a}^2 - 2{a}{b} + {b}^2$."),
                    format!(r"{s_paren}^2 - 4({p_tex})"),
                    format!(r"{} - {}", ExactValue::Rational(s_sq).to_latex(), ExactValue::Rational(four_p).to_latex()),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Sederhanakan pengurangannya.".to_string(),
                target_latex.clone(),
                ans.to_latex(),
                Vec::new(),
            ));
            ans
        } else if tp.len() == 3 && c_a2 == RBig::ONE && c_b2 == RBig::ONE && c_ab == RBig::from(2) && !sp.is_plus {
            // (a + b)^2 = (a - b)^2 + 4ab
            let s_sq = &sp.s * &sp.s;
            let four_p = RBig::from(4) * &sp.p;
            let ans = ExactValue::Rational(&s_sq + &four_p);
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Ubah $({a} + {b})^2$ menjadi $({a} - {b})^2 + 4{a}{b}$."),
                format!(r"\left({a} + {b}\right)^2"),
                format!(r"\left({a} - {b}\right)^2 + 4{a}{b}"),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Substitusi ${a} - {b} = {s_tex}$ dan ${a}{b} = {p_tex}$."),
                    format!(r"{s_paren}^2 + 4({p_tex})"),
                    format!(r"{} + {}", ExactValue::Rational(s_sq).to_latex(), ExactValue::Rational(four_p).to_latex()),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Jumlahkan hasilnya.".to_string(),
                target_latex.clone(),
                ans.to_latex(),
                Vec::new(),
            ));
            ans
        } else if tp.len() == 2 && c_a3 == RBig::ONE && c_b3 == RBig::ONE && sp.is_plus {
            // a^3 + b^3 = (a + b)^3 - 3ab(a + b)
            let s_cube = &sp.s * &sp.s * &sp.s;
            let three_ps = RBig::from(3) * &sp.p * &sp.s;
            let ans = ExactValue::Rational(&s_cube - &three_ps);
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Gunakan identitas kubik ${a}^3 + {b}^3 = ({a} + {b})^3 - 3{a}{b}({a} + {b})$."),
                format!(r"{a}^3 + {b}^3"),
                format!(r"\left({a} + {b}\right)^3 - 3{a}{b}\left({a} + {b}\right)"),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Masukkan ${a} + {b} = {s_tex}$ dan ${a}{b} = {p_tex}$."),
                    format!(r"{s_paren}^3 - 3({p_tex})({s_tex})"),
                    format!(r"{} - {}", ExactValue::Rational(s_cube).to_latex(), ExactValue::Rational(three_ps).to_latex()),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Hitung hasil eksaknya.".to_string(),
                target_latex.clone(),
                ans.to_latex(),
                Vec::new(),
            ));
            ans
        } else if tp.len() == 2 && c_a3 == RBig::ONE && c_b3 == RBig::from(-1) && !sp.is_plus {
            // a^3 - b^3 = (a - b)^3 + 3ab(a - b)
            let s_cube = &sp.s * &sp.s * &sp.s;
            let three_ps = RBig::from(3) * &sp.p * &sp.s;
            let ans = ExactValue::Rational(&s_cube + &three_ps);
            steps.push(make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Gunakan identitas kubik ${a}^3 - {b}^3 = ({a} - {b})^3 + 3{a}{b}({a} - {b})$."),
                format!(r"{a}^3 - {b}^3"),
                format!(r"\left({a} - {b}\right)^3 + 3{a}{b}\left({a} - {b}\right)"),
                vec![make_step(
                    LinearStepKind::CombineLikeTerms,
                    format!("Masukkan ${a} - {b} = {s_tex}$ dan ${a}{b} = {p_tex}$."),
                    format!(r"{s_paren}^3 + 3({p_tex})({s_tex})"),
                    format!(r"{} + {}", ExactValue::Rational(s_cube).to_latex(), ExactValue::Rational(three_ps).to_latex()),
                    Vec::new(),
                )],
            ));
            steps.push(make_step(
                LinearStepKind::Conclude,
                "Jumlahkan hasilnya.".to_string(),
                target_latex.clone(),
                ans.to_latex(),
                Vec::new(),
            ));
            ans
        } else {
            return None;
        }
    };

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    let answers = vec![answer];
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);
    Some(ConditionalEvalResult {
        expr_latex: conditional_expr_to_latex(&raw_expr),
        display,
        summary_latex,
        answer_values: answers,
        method_title: "Identitas Simetris (Cara Cepat)".to_string(),
        steps,
    })
}

fn is_unit_reciprocal_of(expr: &Expr, var: &str, env: &BTreeMap<String, ExactValue>) -> bool {
    matches!(parse_var_power_term(expr, env), Some((v, -1)) if v == var)
}

fn is_var_ratio(expr: &Expr, num_var: &str, den_var: &str) -> bool {
    matches!(
        expr,
        Expr::Binary { op: BinaryOp::Div, left, right }
            if matches!(left.as_ref(), Expr::Var(l) if l == num_var)
                && matches!(right.as_ref(), Expr::Var(r) if r == den_var)
    )
}

// ---------------------------------------------------------------------------
// 3. Block Multiple Substitution: P = c -> alpha * P + beta
// ---------------------------------------------------------------------------

fn try_solve_block_multiple(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    if parsed.conditions.len() != 1 {
        return None;
    }
    let cleaned_cond = crate::expr::sanitize_latex_decorations(&parsed.conditions[0]);
    let (ls, rs) = split_top_level_equation(&cleaned_cond)?;
    let lhs_ast = parse_clean(ls).ok()?;
    let rhs_ast = parse_clean(rs).ok()?;
    let target_ast = parse_clean(&parsed.target).ok()?;

    let cond_p = poly_sub(
        &expr_to_multipoly(&lhs_ast, env)?,
        &expr_to_multipoly(&rhs_ast, env)?,
    );
    let cond_var = poly_non_const(&cond_p);
    let cond_val = -poly_const_term(&cond_p);

    // Require at least 2 variable terms or degree >= 2 so trivial single-variable linear
    // equations like `2x - 1 = 5` stay on Path C (solve x then substitute).
    let max_deg: u32 = cond_var
        .keys()
        .map(|m| m.iter().map(|(_, e)| *e).sum::<u32>())
        .max()
        .unwrap_or(0);
    if cond_var.is_empty() || (cond_var.len() == 1 && max_deg <= 1) {
        return None;
    }

    let targ_p = expr_to_multipoly(&target_ast, env)?;
    let targ_var = poly_non_const(&targ_p);
    let targ_const = poly_const_term(&targ_p);

    if targ_var.len() != cond_var.len() {
        return None;
    }
    let mut ratio: Option<RBig> = None;
    for (mono, c_cond) in &cond_var {
        let c_targ = targ_var.get(mono)?;
        let r = c_targ / c_cond;
        if let Some(prev) = &ratio {
            if prev != &r {
                return None;
            }
        } else {
            ratio = Some(r);
        }
    }
    let alpha = ratio?;
    if alpha.is_zero() {
        return None;
    }

    let scaled = &alpha * &cond_val;
    let final_r = &scaled + &targ_const;
    let ans = ExactValue::Rational(final_r);
    let target_latex = target_ast.to_latex();
    let block_latex = lhs_ast.to_latex();
    let cond_val_tex = ExactValue::Rational(cond_val.clone()).to_latex();
    let alpha_tex = ExactValue::Rational(alpha.clone()).to_latex();

    let shift_tex = if targ_const.is_zero() {
        String::new()
    } else if targ_const > RBig::ZERO {
        format!(r" + {}", ExactValue::Rational(targ_const.clone()).to_latex())
    } else {
        format!(r" - {}", ExactValue::Rational(-&targ_const).to_latex())
    };

    let factor_expr = if alpha == RBig::ONE {
        format!(r"\left({block_latex}\right){shift_tex}")
    } else if alpha == RBig::from(-1) {
        format!(r"-\left({block_latex}\right){shift_tex}")
    } else {
        format!(r"{alpha_tex}\left({block_latex}\right){shift_tex}")
    };

    let steps = vec![
        make_step(
            LinearStepKind::Initial,
            "Kenali satu blok utuh dari syarat yang diketahui.".to_string(),
            lhs_ast.to_latex(),
            rhs_ast.to_latex(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Tarik faktor ${alpha_tex}$ dari bagian variabel target agar blok yang sama muncul."),
            target_latex.clone(),
            factor_expr,
            vec![make_step(
                LinearStepKind::CombineLikeTerms,
                format!("Setiap suku variabel target adalah ${alpha_tex}$ kali suku padanannya pada syarat."),
                format!(r"{alpha_tex} \cdot \left({cond_val_tex}\right){shift_tex}"),
                format!(r"{}{shift_tex}", ExactValue::Rational(scaled).to_latex()),
                Vec::new(),
            )],
        ),
        make_step(
            LinearStepKind::Conclude,
            "Substitusi nilai blok secara langsung tanpa perlu memecah akar.".to_string(),
            target_latex.clone(),
            ans.to_latex(),
            Vec::new(),
        ),
    ];

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    let answers = vec![ans];
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);
    Some(ConditionalEvalResult {
        expr_latex: conditional_expr_to_latex(&raw_expr),
        display,
        summary_latex,
        answer_values: answers,
        method_title: "Substitusi Blok Langsung".to_string(),
        steps,
    })
}

// ---------------------------------------------------------------------------
// 4. Homogeneous Ratio Substitution: a/b = r -> N(a, b) / D(a, b)
// ---------------------------------------------------------------------------

fn extract_ratio_cond(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(String, String, RBig)> {
    if parsed.conditions.len() != 1 {
        return None;
    }
    let cleaned = crate::expr::sanitize_latex_decorations(&parsed.conditions[0]);
    let (ls, rs) = split_top_level_equation(&cleaned)?;
    let lhs = parse_clean(ls).ok()?;
    let rhs = parse_clean(rs).ok()?;

    // Case 1: `a / b = r` or `r = a / b`
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &lhs
        && let (Expr::Var(a), Expr::Var(b)) = (left.as_ref(), right.as_ref())
        && a != b
        && !env.contains_key(a)
        && !env.contains_key(b)
        && let Some(r) = eval_const_rational(&rhs, env)
    {
        return Some((a.clone(), b.clone(), r));
    }
    if let Expr::Binary {
        op: BinaryOp::Div,
        left,
        right,
    } = &rhs
        && let (Expr::Var(a), Expr::Var(b)) = (left.as_ref(), right.as_ref())
        && a != b
        && !env.contains_key(a)
        && !env.contains_key(b)
        && let Some(r) = eval_const_rational(&lhs, env)
    {
        return Some((a.clone(), b.clone(), r));
    }

    // Case 2: `k1*a = k2*b` -> `a = (k2/k1)*b`
    let diff = poly_sub(
        &expr_to_multipoly(&lhs, env)?,
        &expr_to_multipoly(&rhs, env)?,
    );
    if poly_const_term(&diff).is_zero() && diff.len() == 2 {
        let mut it = diff.iter();
        let (m1, c1) = it.next()?;
        let (m2, c2) = it.next()?;
        if m1.len() == 1 && m1[0].1 == 1 && m2.len() == 1 && m2[0].1 == 1 && !c1.is_zero() {
            let r = (-c2) / c1;
            return Some((m1[0].0.clone(), m2[0].0.clone(), r));
        }
    }
    None
}

fn poly_substitute_var_linear(p: &MultiPoly, var: &str, coeff: &RBig, other: &str) -> Option<BTreeMap<u32, RBig>> {
    // Replaces `var` with `coeff * other` and checks that only `other` remains.
    let mut uni: BTreeMap<u32, RBig> = BTreeMap::new();
    for (mono, c) in p {
        let mut total_deg = 0u32;
        let mut factor = c.clone();
        for (v, e) in mono {
            if v == var {
                for _ in 0..*e {
                    factor = &factor * coeff;
                }
                total_deg += *e;
            } else if v == other {
                total_deg += *e;
            } else {
                return None;
            }
        }
        let entry = uni.entry(total_deg).or_insert_with(|| RBig::ZERO);
        *entry = &*entry + &factor;
        if entry.is_zero() {
            uni.remove(&total_deg);
        }
    }
    Some(uni)
}

fn try_solve_homogeneous_ratio(
    parsed: &ParsedConditional,
    env: &BTreeMap<String, ExactValue>,
) -> Option<ConditionalEvalResult> {
    let (a, b, r) = extract_ratio_cond(parsed, env)?;
    let target_ast = parse_clean(&parsed.target).ok()?;
    let target_vars = unbound_vars(&target_ast, env);
    if !target_vars.iter().all(|v| v == &a || v == &b) {
        return None;
    }

    let Expr::Binary {
        op: BinaryOp::Div,
        left: num_ast,
        right: den_ast,
    } = &target_ast
    else {
        return None;
    };
    let num_p = expr_to_multipoly(num_ast, env)?;
    let den_p = expr_to_multipoly(den_ast, env)?;
    let num_sub = poly_substitute_var_linear(&num_p, &a, &r, &b)?;
    let den_sub = poly_substitute_var_linear(&den_p, &a, &r, &b)?;

    // Homogeneous iff numerator & denominator collapse to a single degree `d` (or numerator is 0).
    if den_sub.len() != 1 {
        return None;
    }
    let (&den_deg, den_coeff) = den_sub.iter().next()?;
    if den_coeff.is_zero() {
        return None;
    }
    let num_coeff = if num_sub.is_empty() {
        RBig::ZERO
    } else if num_sub.len() == 1 {
        let (&num_deg, nc) = num_sub.iter().next()?;
        if num_deg != den_deg {
            return None;
        }
        nc.clone()
    } else {
        return None;
    };

    let ans = ExactValue::Rational(&num_coeff / den_coeff);
    let r_tex = ExactValue::Rational(r).to_latex();
    let nc_tex = ExactValue::Rational(num_coeff).to_latex();
    let dc_tex = ExactValue::Rational(den_coeff.clone()).to_latex();
    let target_latex = target_ast.to_latex();
    let b_pow = if den_deg == 0 {
        String::new()
    } else if den_deg == 1 {
        b.clone()
    } else {
        format!("{b}^{{{den_deg}}}")
    };

    let steps = vec![
        make_step(
            LinearStepKind::Initial,
            format!("Nyatakan ${a}$ dalam bentuk ${b}$ dari rasio yang diketahui (dengan syarat ${b} \\ne 0$)."),
            a.clone(),
            format!(r"{r_tex}{b}"),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            format!("Substitusi ${a} = {r_tex}{b}$ ke pembilang dan penyebut."),
            target_latex.clone(),
            format!(r"\frac{{{nc_tex}{b_pow}}}{{{dc_tex}{b_pow}}}"),
            vec![make_step(
                LinearStepKind::DivideByCoefficient,
                format!("Karena pembilang dan penyebut berderajat sama, faktor ${b_pow}$ saling mencoret (syarat ${b} \\ne 0$)."),
                format!(r"\frac{{{nc_tex}}}{{{dc_tex}}}"),
                ans.to_latex(),
                Vec::new(),
            )],
        ),
        make_step(
            LinearStepKind::Conclude,
            "Sederhanakan pecahan untuk mendapat hasil eksak.".to_string(),
            target_latex.clone(),
            ans.to_latex(),
            Vec::new(),
        ),
    ];

    let raw_expr = format!("jika({}, {})", parsed.conditions.join(" ; "), parsed.target);
    let answers = vec![ans];
    let (display, summary_latex) = format_answer_set(&target_latex, &answers);
    Some(ConditionalEvalResult {
        expr_latex: conditional_expr_to_latex(&raw_expr),
        display,
        summary_latex,
        answer_values: answers,
        method_title: "Substitusi Rasio Homogen".to_string(),
        steps,
    })
}
