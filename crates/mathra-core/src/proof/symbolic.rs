//! 3-layer anti-hallucination identity prover:
//!   Layer 1: Safe-domain numeric counterexample probe (14 points)
//!   Layer 2: Exact symbolic proof (RBig multivariate rational, sin/cos Pythagorean ring,
//!            simple square-root rationalization, and basic exp/log laws)
//!   Layer 3: Honest numeric-only fallback (never fabricates symbolic steps)

use std::collections::{BTreeMap, BTreeSet};

use dashu::rational::RBig;

use crate::calculus::simplify_expr;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr, UnaryOp};
use crate::steps::{LinearStep, LinearStepKind};

use super::ProofStatus;
use super::poly::{Poly, RatPoly};

/// Candidate numeric probe points: clean integers first for readable counterexamples,
/// followed by non-trivial safe decimals to avoid accidental root coincidences.
const PROBE_POINTS: &[f64] = &[
    1.0, 2.0, 0.5, -1.0, 0.37, 0.71, 1.13, 1.49, 2.07, 2.63, 3.41, -0.43, -0.89, -1.31,
];

const PROBE_POINTS_2ND: &[f64] = &[
    2.0, 1.0, 0.75, 1.5, 0.53, 1.27, 0.83, -0.61, 1.73, -1.19, 2.29, 0.41, -0.77, 1.91,
];

pub(crate) struct CounterexampleHit {
    pub assignments: Vec<(String, f64)>,
    pub lhs_val: f64,
    pub rhs_val: f64,
}

pub(crate) struct NumericProbeReport {
    pub tested_count: usize,
    pub sample_checks: Vec<(Vec<(String, f64)>, f64, f64)>,
    pub counterexample: Option<CounterexampleHit>,
}

pub(crate) struct SymbolicProofHit {
    pub steps: Vec<LinearStep>,
    pub domain_notes: Vec<String>,
}

pub(crate) fn collect_expr_vars(expr: &Expr, out: &mut BTreeSet<String>) {
    match expr {
        Expr::Var(name) => {
            if !matches!(name.as_str(), "pi" | "e" | "tau" | "i") {
                out.insert(name.clone());
            }
        }
        Expr::Unary { expr, .. } => collect_expr_vars(expr, out),
        Expr::Binary { left, right, .. } => {
            collect_expr_vars(left, out);
            collect_expr_vars(right, out);
        }
        Expr::Call { args, .. } => {
            for a in args {
                collect_expr_vars(a, out);
            }
        }
        Expr::Matrix(rows) => {
            for row in rows {
                for cell in row {
                    collect_expr_vars(cell, out);
                }
            }
        }
        Expr::Series {
            start, end, body, ..
        } => {
            collect_expr_vars(start, out);
            collect_expr_vars(end, out);
            collect_expr_vars(body, out);
        }
        Expr::Literal(_) => {}
    }
}

fn eval_expr_f64_map(expr: &Expr, vars: &BTreeMap<String, f64>) -> f64 {
    if let Some((first_var, &first_val)) = vars.iter().next() {
        let mut rest = vars.clone();
        rest.remove(first_var);
        expr.eval_f64(first_var, first_val, &rest)
    } else {
        expr.eval_f64("x", 0.0, vars)
    }
}

pub(crate) fn fmt_clean_f64(v: f64) -> String {
    if !v.is_finite() || v.abs() < 1e-11 {
        return "0".into();
    }
    let rounded = v.round();
    if (v - rounded).abs() < 1e-9 && rounded.abs() < 1e12 {
        return format!("{}", rounded as i64);
    }
    let s = format!("{v:.6}");
    s.trim_end_matches('0').trim_end_matches('.').to_string()
}

/// Layer 1: Evaluates `LHS - RHS` on 14 safe domain points (skipping poles/NaN).
pub(crate) fn run_counterexample_probe(
    lhs: &Expr,
    rhs: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> NumericProbeReport {
    let mut var_set = BTreeSet::new();
    collect_expr_vars(lhs, &mut var_set);
    collect_expr_vars(rhs, &mut var_set);
    for k in env.keys() {
        var_set.remove(k);
    }
    let vars: Vec<String> = var_set.into_iter().collect();

    let mut base_env: BTreeMap<String, f64> = BTreeMap::new();
    for (k, v) in env {
        let f = v.to_f64();
        if f.is_finite() {
            base_env.insert(k.clone(), f);
        }
    }

    let mut tested_count = 0usize;
    let mut sample_checks = Vec::new();

    if vars.is_empty() {
        let lv = eval_expr_f64_map(lhs, &base_env);
        let rv = eval_expr_f64_map(rhs, &base_env);
        if lv.is_finite() && rv.is_finite() && lv.abs() < 1e12 && rv.abs() < 1e12 {
            tested_count = 1;
            let scale = lv.abs().max(rv.abs()).max(1.0);
            if (lv - rv).abs() > 1e-6 * scale {
                return NumericProbeReport {
                    tested_count,
                    sample_checks,
                    counterexample: Some(CounterexampleHit {
                        assignments: Vec::new(),
                        lhs_val: lv,
                        rhs_val: rv,
                    }),
                };
            }
            sample_checks.push((Vec::new(), lv, rv));
        }
        return NumericProbeReport {
            tested_count,
            sample_checks,
            counterexample: None,
        };
    }

    for idx in 0..PROBE_POINTS.len() {
        let mut map = base_env.clone();
        let mut assigned = Vec::with_capacity(vars.len());
        for (vi, vname) in vars.iter().enumerate() {
            let val = match vi {
                0 => PROBE_POINTS[idx],
                1 => PROBE_POINTS_2ND[idx],
                _ => PROBE_POINTS[(idx + vi * 3) % PROBE_POINTS.len()] + (vi as f64) * 0.23,
            };
            map.insert(vname.clone(), val);
            assigned.push((vname.clone(), val));
        }

        let lv = eval_expr_f64_map(lhs, &map);
        let rv = eval_expr_f64_map(rhs, &map);
        if !lv.is_finite() || !rv.is_finite() || lv.abs() > 1e12 || rv.abs() > 1e12 {
            continue;
        }
        tested_count += 1;
        let scale = lv.abs().max(rv.abs()).max(1.0);
        if (lv - rv).abs() > 1e-6 * scale {
            return NumericProbeReport {
                tested_count,
                sample_checks,
                counterexample: Some(CounterexampleHit {
                    assignments: assigned,
                    lhs_val: lv,
                    rhs_val: rv,
                }),
            };
        }
        if sample_checks.len() < 4 {
            sample_checks.push((assigned, lv, rv));
        }
    }

    NumericProbeReport {
        tested_count,
        sample_checks,
        counterexample: None,
    }
}

fn expr_to_exact_int(expr: &Expr) -> Option<i32> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() => {
            r.numerator().to_string().parse::<i32>().ok()
        }
        Expr::Unary {
            op: UnaryOp::Neg,
            expr: inner,
        } => expr_to_exact_int(inner).map(|v| -v),
        _ => None,
    }
}

fn extract_trig_arg_key(arg: &Expr) -> Option<(String, String, Option<i32>)> {
    let simp = simplify_expr(arg);
    match &simp {
        Expr::Var(v) => Some((v.clone(), simp.to_latex(), Some(1))),
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            if let (Some(k), Expr::Var(v)) = (expr_to_exact_int(left), right.as_ref()) {
                if k == 2 {
                    return Some((v.clone(), v.clone(), Some(2)));
                }
            }
            if let (Expr::Var(v), Some(k)) = (left.as_ref(), expr_to_exact_int(right)) {
                if k == 2 {
                    return Some((v.clone(), v.clone(), Some(2)));
                }
            }
            Some((simp.to_plain_string(), simp.to_latex(), Some(1)))
        }
        _ => Some((simp.to_plain_string(), simp.to_latex(), Some(1))),
    }
}

struct SymbolicConvertCtx {
    pretty_map: BTreeMap<String, String>,
    angles: BTreeMap<String, (String, String, String)>,
    /// Tracks `(rad_var, radicand_poly)` so `rad_var^2 -> radicand_poly` can be reduced exactly.
    radicals: Vec<(String, Poly)>,
    radical_keys: BTreeMap<String, String>,
    used_trig_identities: Vec<String>,
    domain_notes: Vec<String>,
}

impl SymbolicConvertCtx {
    fn new() -> Self {
        Self {
            pretty_map: BTreeMap::new(),
            angles: BTreeMap::new(),
            radicals: Vec::new(),
            radical_keys: BTreeMap::new(),
            used_trig_identities: Vec::new(),
            domain_notes: Vec::new(),
        }
    }

    fn note_identity(&mut self, msg: &str) {
        if !self.used_trig_identities.iter().any(|s| s == msg) {
            self.used_trig_identities.push(msg.to_string());
        }
    }

    fn note_domain(&mut self, msg: String) {
        let clean = msg
            .replace(r"\operatorname{sin}", r"\sin")
            .replace(r"\operatorname{cos}", r"\cos")
            .replace(r"\operatorname{tan}", r"\tan")
            .replace(r"\operatorname{cot}", r"\cot")
            .replace(r"\operatorname{sec}", r"\sec")
            .replace(r"\operatorname{csc}", r"\csc")
            .replace(r"\left(", "(")
            .replace(r"\right)", ")");
        if !self.domain_notes.iter().any(|s| s == &clean) {
            self.domain_notes.push(clean);
        }
    }

    fn register_angle(&mut self, key: &str, latex: &str) -> (String, String) {
        if let Some((sv, cv, _)) = self.angles.get(key) {
            return (sv.clone(), cv.clone());
        }
        let sv = format!("__sin_{key}");
        let cv = format!("__cos_{key}");
        self.pretty_map.insert(sv.clone(), format!(r"\sin({latex})"));
        self.pretty_map.insert(cv.clone(), format!(r"\cos({latex})"));
        self.angles
            .insert(key.to_string(), (sv.clone(), cv.clone(), latex.to_string()));
        (sv, cv)
    }

    fn register_sqrt(&mut self, inner: &Expr, allow_trig: bool) -> Option<RatPoly> {
        let simp = simplify_expr(inner);
        let key = simp.to_plain_string();
        if let Some(rv) = self.radical_keys.get(&key) {
            return Some(RatPoly::from_poly(Poly::from_var(rv.clone())));
        }
        let inner_rat = self.convert(&simp, allow_trig)?;
        if !inner_rat.is_poly() {
            return None;
        }
        let rv = format!("__sqrt_{}", self.radicals.len());
        let inner_tex = simp.to_latex();
        self.pretty_map
            .insert(rv.clone(), format!(r"\sqrt{{{inner_tex}}}"));
        self.note_domain(format!(r"{inner_tex} \ge 0"));
        self.radical_keys.insert(key, rv.clone());
        self.radicals.push((rv.clone(), inner_rat.num));
        Some(RatPoly::from_poly(Poly::from_var(rv)))
    }

    fn convert(&mut self, expr: &Expr, allow_trig: bool) -> Option<RatPoly> {
        match expr {
            Expr::Literal(ExactValue::Rational(r)) => {
                Some(RatPoly::from_poly(Poly::from_const(r.clone())))
            }
            Expr::Var(v) => Some(RatPoly::from_poly(Poly::from_var(v.clone()))),
            Expr::Unary {
                op: UnaryOp::Pos,
                expr: inner,
            } => self.convert(inner, allow_trig),
            Expr::Unary {
                op: UnaryOp::Neg,
                expr: inner,
            } => Some(self.convert(inner, allow_trig)?.neg()),
            Expr::Binary {
                op: BinaryOp::Add,
                left,
                right,
            } => self
                .convert(left, allow_trig)?
                .add(&self.convert(right, allow_trig)?),
            Expr::Binary {
                op: BinaryOp::Sub,
                left,
                right,
            } => self
                .convert(left, allow_trig)?
                .sub(&self.convert(right, allow_trig)?),
            Expr::Binary {
                op: BinaryOp::Mul,
                left,
                right,
            } => self
                .convert(left, allow_trig)?
                .mul(&self.convert(right, allow_trig)?),
            Expr::Binary {
                op: BinaryOp::Div,
                left,
                right,
            } => {
                let r = self.convert(right, allow_trig)?;
                if !r.num.is_zero() && !r.num.terms.keys().all(Vec::is_empty) {
                    self.note_domain(format!(r"{} \ne 0", right.to_latex()));
                }
                self.convert(left, allow_trig)?.div(&r)
            }
            Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } => {
                let exp = expr_to_exact_int(right)?;
                if exp.abs() > 10 {
                    return None;
                }
                self.convert(left, allow_trig)?.pow(exp)
            }
            Expr::Call { name, args } if name == "sqrt" && args.len() == 1 => {
                self.register_sqrt(&args[0], allow_trig)
            }
            Expr::Call { name, args } if allow_trig && args.len() == 1 => {
                let (key, latex, mult) = extract_trig_arg_key(&args[0])?;
                let (sv, cv) = self.register_angle(&key, &latex);
                let sin_p = RatPoly::from_poly(Poly::from_var(sv));
                let cos_p = RatPoly::from_poly(Poly::from_var(cv));
                let two = RatPoly::from_poly(Poly::from_const(RBig::from(2)));
                let one = RatPoly::from_poly(Poly::from_const(RBig::ONE));

                let (s_eff, c_eff) = if mult == Some(2) {
                    self.note_identity(
                        r"Pakai sudut rangkap $\sin(2x) = 2\sin(x)\cos(x)$ dan $\cos(2x) = \cos^2(x) - \sin^2(x)$",
                    );
                    let s2 = two.mul(&sin_p)?.mul(&cos_p)?;
                    let c2 = cos_p.pow(2)?.sub(&sin_p.pow(2)?)?;
                    (s2, c2)
                } else {
                    (sin_p, cos_p)
                };

                match name.as_str() {
                    "sin" => Some(s_eff),
                    "cos" => Some(c_eff),
                    "tan" => {
                        self.note_identity(r"Ubah $\tan(x) = \frac{\sin(x)}{\cos(x)}$");
                        self.note_domain(format!(r"\cos({latex}) \ne 0"));
                        s_eff.div(&c_eff)
                    }
                    "cot" => {
                        self.note_identity(r"Ubah $\cot(x) = \frac{\cos(x)}{\sin(x)}$");
                        self.note_domain(format!(r"\sin({latex}) \ne 0"));
                        c_eff.div(&s_eff)
                    }
                    "sec" => {
                        self.note_identity(r"Ubah $\sec(x) = \frac{1}{\cos(x)}$");
                        self.note_domain(format!(r"\cos({latex}) \ne 0"));
                        one.div(&c_eff)
                    }
                    "csc" => {
                        self.note_identity(r"Ubah $\csc(x) = \frac{1}{\sin(x)}$");
                        self.note_domain(format!(r"\sin({latex}) \ne 0"));
                        one.div(&s_eff)
                    }
                    _ => None,
                }
            }
            _ => None,
        }
    }
}

fn has_trig_call(expr: &Expr) -> bool {
    match expr {
        Expr::Call { name, args } => {
            matches!(name.as_str(), "sin" | "cos" | "tan" | "cot" | "sec" | "csc")
                || args.iter().any(has_trig_call)
        }
        Expr::Unary { expr, .. } => has_trig_call(expr),
        Expr::Binary { left, right, .. } => has_trig_call(left) || has_trig_call(right),
        _ => false,
    }
}

fn try_prove_algebraic_or_trig(lhs: &Expr, rhs: &Expr) -> Option<SymbolicProofHit> {
    let is_trig = has_trig_call(lhs) || has_trig_call(rhs);
    let mut ctx = SymbolicConvertCtx::new();
    let rl = ctx.convert(lhs, is_trig)?;
    let rr = ctx.convert(rhs, is_trig)?;

    // Exact cross-multiplied difference: N_L * D_R - N_R * D_L
    let mut diff = rl.num.mul(&rr.den)?.sub(&rr.num.mul(&rl.den)?);
    let mut rl_num_red = rl.num.clone();
    let mut rr_num_red = rr.num.clone();
    let mut used_pyth = false;
    let mut used_rad = false;

    for (rv, rad_poly) in &ctx.radicals {
        let before = diff.clone();
        diff = diff.reduce_square_relation(rv, rad_poly)?;
        if diff != before {
            used_rad = true;
        }
        rl_num_red = rl_num_red.reduce_square_relation(rv, rad_poly)?;
        rr_num_red = rr_num_red.reduce_square_relation(rv, rad_poly)?;
    }

    if is_trig {
        for (sv, cv, _) in ctx.angles.values() {
            let before = diff.clone();
            diff = diff.reduce_pythagorean(sv, cv)?;
            if diff != before {
                used_pyth = true;
            }
            rl_num_red = rl_num_red.reduce_pythagorean(sv, cv)?;
            rr_num_red = rr_num_red.reduce_pythagorean(sv, cv)?;
        }
    }

    if !diff.is_zero() {
        return None;
    }

    let lhs_tex = lhs.to_latex();
    let rhs_tex = rhs.to_latex();
    let mut steps = Vec::new();
    steps.push(LinearStep::new(
        LinearStepKind::Initial,
        format!("Tunjukkan bahwa ${lhs_tex}$ sama dengan ${rhs_tex}$ untuk semua nilai dalam domainnya"),
        lhs_tex.clone(),
        rhs_tex.clone(),
    ));

    if is_trig {
        let mut subs = Vec::new();
        for note in &ctx.used_trig_identities {
            subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                note.clone(),
                lhs_tex.clone(),
                rl.to_latex(&ctx.pretty_map),
            ));
        }

        let rl_combined = rl.to_latex(&ctx.pretty_map);
        let rr_combined = rr.to_latex(&ctx.pretty_map);
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Ubah semua fungsi trigonometri ke $\sin$ dan $\cos$, lalu samakan penyebutnya",
                lhs_tex.clone(),
                rl_combined.clone(),
            )
            .with_sub_steps(subs),
        );

        let rl_red_rat = RatPoly {
            num: rl_num_red,
            den: rl.den.clone(),
        };
        let rr_red_rat = RatPoly {
            num: rr_num_red,
            den: rr.den.clone(),
        };
        if used_pyth {
            let pyth_subs = vec![
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    r"Substitusi identitas Pythagoras $\sin^2(x) + \cos^2(x) = 1$ (atau $\sin^2(x) = 1 - \cos^2(x)$) pada pembilang ruas kiri",
                    rl_combined,
                    rl_red_rat.to_latex(&ctx.pretty_map),
                ),
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    r"Bentuk setara ruas kanan dalam $\sin$ dan $\cos$",
                    rhs_tex.clone(),
                    rr_combined,
                ),
            ];
            steps.push(
                LinearStep::new(
                    LinearStepKind::CombineLikeTerms,
                    "Pakai identitas Pythagoras lalu coret faktor sekutu antara pembilang dan penyebut",
                    rl_red_rat.to_latex(&ctx.pretty_map),
                    rr_red_rat.to_latex(&ctx.pretty_map),
                )
                .with_sub_steps(pyth_subs),
            );
        } else {
            steps.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Bandingkan bentuk kanonis ruas kiri dan ruas kanan setelah disederhanakan",
                rl_combined,
                rr_combined,
            ));
        }
    } else if used_rad {
        let lhs_rat = RatPoly {
            num: rl_num_red,
            den: rl.den,
        }
        .to_latex(&ctx.pretty_map);
        let rhs_rat = RatPoly {
            num: rr_num_red,
            den: rr.den,
        }
        .to_latex(&ctx.pretty_map);
        let rad_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                r"Gunakan sifat $\left(\sqrt{u}\right)^2 = u$ saat merasionalkan atau menjabarkan perkalian akar",
                lhs_tex.clone(),
                lhs_rat.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Selisih kali silang kedua ruas tepat nol pada domain akarnya",
                rhs_tex.clone(),
                rhs_rat.clone(),
            ),
        ];
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Rasionalkan bentuk akar dan samakan penyebutnya lalu periksa kesamaan kedua ruas",
                lhs_rat,
                rhs_rat,
            )
            .with_sub_steps(rad_subs),
        );
    } else if rl.is_poly() && rr.is_poly() {
        let expanded_tex = rl.num.to_latex(&ctx.pretty_map);
        let expand_subs = vec![LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Penjabaran polinomial eksak ruas kiri menghasilkan ${expanded_tex}$"),
            lhs_tex.clone(),
            expanded_tex.clone(),
        )];
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Jabarkan semua suku aljabar lalu gabungkan suku sejenisnya",
                lhs_tex.clone(),
                expanded_tex,
            )
            .with_sub_steps(expand_subs),
        );
    } else {
        let lhs_rat = rl.to_latex(&ctx.pretty_map);
        let rhs_rat = rr.to_latex(&ctx.pretty_map);
        let rat_subs = vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Samakan penyebut ruas kiri secara eksak",
                lhs_tex.clone(),
                lhs_rat.clone(),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Samakan penyebut ruas kanan lalu pastikan hasil kali silangnya identik",
                rhs_tex.clone(),
                rhs_rat.clone(),
            ),
        ];
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Samakan penyebut pecahan aljabar lalu sederhanakan faktor sekutunya",
                lhs_rat,
                rhs_rat,
            )
            .with_sub_steps(rat_subs),
        );
    }

    let domain_suffix = if ctx.domain_notes.is_empty() {
        String::new()
    } else {
        format!(
            " (berlaku pada domain ${}$)",
            ctx.domain_notes.join(r",\;")
        )
    };
    steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        format!("Ruas kiri sama persis dengan ruas kanan{domain_suffix}. Identitas ini terbukti secara eksak."),
        lhs_tex,
        rhs_tex,
    ));

    Some(SymbolicProofHit {
        steps,
        domain_notes: ctx.domain_notes,
    })
}

/// Canonicalizes basic exponent and logarithm identities (`a^m * a^n = a^(m+n)`, `ln(e^x) = x`, etc.).
fn canonicalize_exp_log(expr: &Expr) -> Expr {
    let s = simplify_expr(expr);
    match s {
        Expr::Call { ref name, ref args } if (name == "ln" || name == "log") && args.len() == 1 => {
            let inner = canonicalize_exp_log(&args[0]);
            if name == "ln" {
                if let Expr::Binary {
                    op: BinaryOp::Pow,
                    left,
                    right,
                } = &inner
                {
                    if matches!(left.as_ref(), Expr::Var(v) if v == "e") {
                        return (*right.clone()).clone();
                    }
                }
                if let Expr::Call {
                    name: ref cname,
                    args: ref cargs,
                } = inner
                {
                    if cname == "exp" && cargs.len() == 1 {
                        return cargs[0].clone();
                    }
                }
            }
            if let Expr::Binary {
                op: BinaryOp::Pow,
                left,
                right,
            } = inner
            {
                return simplify_expr(&Expr::Binary {
                    op: BinaryOp::Mul,
                    left: right,
                    right: Box::new(Expr::Call {
                        name: name.clone(),
                        args: vec![*left],
                    }),
                });
            }
            if let Expr::Binary {
                op: BinaryOp::Mul,
                left,
                right,
            } = inner
            {
                return simplify_expr(&Expr::Binary {
                    op: BinaryOp::Add,
                    left: Box::new(canonicalize_exp_log(&Expr::Call {
                        name: name.clone(),
                        args: vec![*left],
                    })),
                    right: Box::new(canonicalize_exp_log(&Expr::Call {
                        name: name.clone(),
                        args: vec![*right],
                    })),
                });
            }
            if let Expr::Binary {
                op: BinaryOp::Div,
                left,
                right,
            } = inner
            {
                return simplify_expr(&Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(canonicalize_exp_log(&Expr::Call {
                        name: name.clone(),
                        args: vec![*left],
                    })),
                    right: Box::new(canonicalize_exp_log(&Expr::Call {
                        name: name.clone(),
                        args: vec![*right],
                    })),
                });
            }
            Expr::Call {
                name: name.clone(),
                args: vec![inner],
            }
        }
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let l = canonicalize_exp_log(&left);
            let r = canonicalize_exp_log(&right);
            if let (
                Expr::Binary {
                    op: BinaryOp::Pow,
                    left: b1,
                    right: e1,
                },
                Expr::Binary {
                    op: BinaryOp::Pow,
                    left: b2,
                    right: e2,
                },
            ) = (&l, &r)
            {
                if b1 == b2 {
                    return simplify_expr(&Expr::Binary {
                        op: BinaryOp::Pow,
                        left: b1.clone(),
                        right: Box::new(simplify_expr(&Expr::Binary {
                            op: BinaryOp::Add,
                            left: e1.clone(),
                            right: e2.clone(),
                        })),
                    });
                }
            }
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Mul,
                left: Box::new(l),
                right: Box::new(r),
            })
        }
        Expr::Binary {
            op: BinaryOp::Div,
            left,
            right,
        } => {
            let l = canonicalize_exp_log(&left);
            let r = canonicalize_exp_log(&right);
            if let (
                Expr::Binary {
                    op: BinaryOp::Pow,
                    left: b1,
                    right: e1,
                },
                Expr::Binary {
                    op: BinaryOp::Pow,
                    left: b2,
                    right: e2,
                },
            ) = (&l, &r)
            {
                if b1 == b2 {
                    return simplify_expr(&Expr::Binary {
                        op: BinaryOp::Pow,
                        left: b1.clone(),
                        right: Box::new(simplify_expr(&Expr::Binary {
                            op: BinaryOp::Sub,
                            left: e1.clone(),
                            right: e2.clone(),
                        })),
                    });
                }
            }
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Div,
                left: Box::new(l),
                right: Box::new(r),
            })
        }
        Expr::Binary {
            op: BinaryOp::Pow,
            left,
            right,
        } => {
            let l = canonicalize_exp_log(&left);
            let r = canonicalize_exp_log(&right);
            // e^(ln(u)) -> u
            if matches!(l, Expr::Var(ref v) if v == "e") {
                if let Expr::Call {
                    name: ref cname,
                    args: ref cargs,
                } = r
                {
                    if cname == "ln" && cargs.len() == 1 {
                        return cargs[0].clone();
                    }
                }
            }
            if let Expr::Binary {
                op: BinaryOp::Pow,
                left: base,
                right: inner_e,
            } = l
            {
                return simplify_expr(&Expr::Binary {
                    op: BinaryOp::Pow,
                    left: base,
                    right: Box::new(simplify_expr(&Expr::Binary {
                        op: BinaryOp::Mul,
                        left: inner_e,
                        right: Box::new(r),
                    })),
                });
            }
            simplify_expr(&Expr::Binary {
                op: BinaryOp::Pow,
                left: Box::new(l),
                right: Box::new(r),
            })
        }
        Expr::Binary { op, left, right } => simplify_expr(&Expr::Binary {
            op,
            left: Box::new(canonicalize_exp_log(&left)),
            right: Box::new(canonicalize_exp_log(&right)),
        }),
        Expr::Unary { op, expr } => simplify_expr(&Expr::Unary {
            op,
            expr: Box::new(canonicalize_exp_log(&expr)),
        }),
        other => other,
    }
}

fn try_prove_exp_log_or_simplify(lhs: &Expr, rhs: &Expr) -> Option<SymbolicProofHit> {
    let cl = canonicalize_exp_log(lhs);
    let cr = canonicalize_exp_log(rhs);
    if cl != cr {
        let diff = simplify_expr(&Expr::Binary {
            op: BinaryOp::Sub,
            left: Box::new(cl.clone()),
            right: Box::new(cr.clone()),
        });
        let is_zero = matches!(diff, Expr::Literal(ExactValue::Rational(ref r)) if r.is_zero());
        if !is_zero {
            return None;
        }
    }
    let lhs_tex = lhs.to_latex();
    let rhs_tex = rhs.to_latex();
    let can_tex = cl.to_latex();
    let steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            format!("Buktikan kesamaan ${lhs_tex}$ dan ${rhs_tex}$ memakai aturan pangkat atau logaritma"),
            lhs_tex.clone(),
            rhs_tex.clone(),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Sederhanakan kedua ruas dengan aturan pangkat dan logaritma hingga mencapai bentuk setara",
            lhs_tex.clone(),
            can_tex.clone(),
        )
        .with_sub_steps(vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Bentuk kanonis ruas kiri",
                lhs_tex.clone(),
                can_tex,
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Bentuk kanonis ruas kanan",
                rhs_tex.clone(),
                cr.to_latex(),
            ),
        ]),
        LinearStep::new(
            LinearStepKind::Conclude,
            "Kedua ruas menghasilkan bentuk simbolik yang sama persis. Identitas ini terbukti secara eksak.",
            lhs_tex,
            rhs_tex,
        ),
    ];
    Some(SymbolicProofHit {
        steps,
        domain_notes: Vec::new(),
    })
}

pub(crate) fn run_symbolic_proof(lhs: &Expr, rhs: &Expr) -> (ProofStatus, Option<SymbolicProofHit>) {
    if let Some(hit) = try_prove_algebraic_or_trig(lhs, rhs) {
        return (ProofStatus::ProvenExact, Some(hit));
    }
    if let Some(hit) = try_prove_exp_log_or_simplify(lhs, rhs) {
        return (ProofStatus::ProvenExact, Some(hit));
    }
    (ProofStatus::NumericallyConsistent, None)
}
