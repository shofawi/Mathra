use std::collections::{BTreeMap, BTreeSet};

use dashu::base::{Abs, Gcd, UnsignedAbs};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::calculus::is_calculus_str;
use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{
    BinaryOp, Expr, UnaryOp, has_unfilled_placeholder, parse_expr, sanitize_latex_decorations,
    split_top_level_equation,
};
use crate::methods::{AlgebraVisualTrace, CramerVarFrame, MethodStepsOutput, ObeFrame};
use crate::ode_num::is_ode_str;
use crate::steps::{LinearStep, LinearStepKind};

/// Maximum number of equations / variables supported in exact system solving.
const MAX_SYSTEM_SIZE: usize = 6;

/// Splits a multi-equation system string separated by top-level `;` (ignoring braces).
#[must_use]
pub fn split_system_equations(input: &str) -> Vec<String> {
    let cleaned = sanitize_latex_decorations(input);
    let mut parts = Vec::new();
    let mut depth = 0usize;
    let mut start = 0usize;

    for (idx, ch) in cleaned.char_indices() {
        match ch {
            '{' => depth += 1,
            '}' => depth = depth.saturating_sub(1),
            ';' if depth == 0 => {
                let seg = cleaned[start..idx].trim();
                if !seg.is_empty() {
                    parts.push(seg.to_string());
                }
                start = idx + 1;
            }
            _ => {}
        }
    }
    let tail = cleaned[start..].trim();
    if !tail.is_empty() {
        parts.push(tail.to_string());
    }
    parts
}

/// Returns `true` if `input` contains at least two equations separated by `;`.
#[must_use]
pub fn is_system_str(input: &str) -> bool {
    if crate::conditional::is_conditional_str(input) || crate::proof::is_proof_str(input) || crate::piecewise::is_piecewise_str(input) || is_ode_str(input) || is_calculus_str(input)
    {
        return false;
    }
    let eqs = split_system_equations(input);
    eqs.len() >= 2 && eqs.iter().all(|e| split_top_level_equation(e).is_some())
}

/// Exact linear affine form: `sum(coeffs[v] * v) + constant`.
#[derive(Debug, Clone)]
pub struct AffineLinear {
    pub coeffs: BTreeMap<String, RBig>,
    pub constant: RBig,
}

impl AffineLinear {
    fn constant(c: RBig) -> Self {
        Self {
            coeffs: BTreeMap::new(),
            constant: c,
        }
    }

    fn var(name: &str) -> Self {
        let mut coeffs = BTreeMap::new();
        coeffs.insert(name.to_string(), RBig::ONE);
        Self {
            coeffs,
            constant: RBig::ZERO,
        }
    }

    fn is_pure_constant(&self) -> bool {
        self.coeffs.is_empty()
    }

    fn prune_zeros(&mut self) {
        self.coeffs.retain(|_, c| !c.is_zero());
    }

    fn add(&self, o: &Self) -> Self {
        let mut coeffs = self.coeffs.clone();
        for (k, v) in &o.coeffs {
            let entry = coeffs.entry(k.clone()).or_insert(RBig::ZERO);
            *entry = &*entry + v;
        }
        let mut res = Self {
            coeffs,
            constant: &self.constant + &o.constant,
        };
        res.prune_zeros();
        res
    }

    fn sub(&self, o: &Self) -> Self {
        let mut coeffs = self.coeffs.clone();
        for (k, v) in &o.coeffs {
            let entry = coeffs.entry(k.clone()).or_insert(RBig::ZERO);
            *entry = &*entry - v;
        }
        let mut res = Self {
            coeffs,
            constant: &self.constant - &o.constant,
        };
        res.prune_zeros();
        res
    }

    fn scale(&self, factor: &RBig) -> Self {
        if factor.is_zero() {
            return Self::constant(RBig::ZERO);
        }
        let mut coeffs = BTreeMap::new();
        for (k, v) in &self.coeffs {
            let prod = v * factor;
            if !prod.is_zero() {
                coeffs.insert(k.clone(), prod);
            }
        }
        Self {
            coeffs,
            constant: &self.constant * factor,
        }
    }
}

/// Extracts an exact affine linear combination `sum(c_i * v_i) + c_0` from an expression AST,
/// automatically cancelling zero-coefficient terms like `n - n`.
#[must_use]
pub fn extract_affine_linear(
    expr: &Expr,
    env: &BTreeMap<String, ExactValue>,
) -> Option<AffineLinear> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) => Some(AffineLinear::constant(r.clone())),
        Expr::Literal(_) => None,
        Expr::Var(name) => {
            if let Some(ExactValue::Rational(r)) = env.get(name) {
                Some(AffineLinear::constant(r.clone()))
            } else if env.contains_key(name) || name == "pi" || name == "e" {
                None
            } else {
                Some(AffineLinear::var(name))
            }
        }
        Expr::Unary { op, expr: inner } => {
            let v = extract_affine_linear(inner, env)?;
            match op {
                UnaryOp::Pos => Some(v),
                UnaryOp::Neg => Some(v.scale(&RBig::from(-1))),
            }
        }
        Expr::Binary { op, left, right } => {
            let l = extract_affine_linear(left, env)?;
            let r = extract_affine_linear(right, env)?;
            match op {
                BinaryOp::Add => Some(l.add(&r)),
                BinaryOp::Sub => Some(l.sub(&r)),
                BinaryOp::Mul => {
                    if l.is_pure_constant() {
                        Some(r.scale(&l.constant))
                    } else if r.is_pure_constant() {
                        Some(l.scale(&r.constant))
                    } else {
                        None
                    }
                }
                BinaryOp::Div => {
                    if r.is_pure_constant() && !r.constant.is_zero() {
                        let inv = RBig::ONE / &r.constant;
                        Some(l.scale(&inv))
                    } else {
                        None
                    }
                }
                BinaryOp::Pow => {
                    if l.is_pure_constant() && r.is_pure_constant() {
                        let lv = ExactValue::Rational(l.constant);
                        let rv = ExactValue::Rational(r.constant);
                        if let Ok(ExactValue::Rational(res)) = lv.checked_pow(&rv) {
                            return Some(AffineLinear::constant(res));
                        }
                    }
                    None
                }
            }
        }
        Expr::Call { .. } | Expr::Series { .. } => {
            if let Ok(ExactValue::Rational(r)) = expr.eval(env) {
                return Some(AffineLinear::constant(r));
            }
            None
        }
        Expr::Matrix(_) => None,
    }
}

/// Normalized linear equation `sum(coeffs[v] * v) = rhs`.
#[derive(Debug, Clone)]
pub struct LinearEqRow {
    pub coeffs: BTreeMap<String, RBig>,
    pub rhs: RBig,
}

impl LinearEqRow {
    /// Parses `LHS = RHS` into normalized `sum(c_i * v_i) = rhs`.
    pub fn parse(eq_str: &str, env: &BTreeMap<String, ExactValue>) -> Result<Self, MathError> {
        if has_unfilled_placeholder(eq_str) {
            return Err(MathError::IncompleteExpression);
        }
        let Some((lhs_s, rhs_s)) = split_top_level_equation(eq_str) else {
            return Err(MathError::ParseError {
                position: 0,
                message: "Setiap persamaan harus memiliki satu tanda `=`".to_string(),
            });
        };
        let lhs_ast = parse_expr(lhs_s.trim())?;
        let rhs_ast = parse_expr(rhs_s.trim())?;
        let l = extract_affine_linear(&lhs_ast, env).ok_or_else(|| {
            MathError::InvalidStepInput(
                "Sistem persamaan memerlukan bentuk linear rasional".to_string(),
            )
        })?;
        let r = extract_affine_linear(&rhs_ast, env).ok_or_else(|| {
            MathError::InvalidStepInput(
                "Sistem persamaan memerlukan bentuk linear rasional".to_string(),
            )
        })?;
        let diff = l.sub(&r); // sum(c_i * v_i) + c_0 = 0  =>  sum(c_i * v_i) = -c_0
        Ok(Self {
            coeffs: diff.coeffs,
            rhs: -diff.constant,
        })
    }

    #[must_use]
    pub fn coeff(&self, var: &str) -> RBig {
        self.coeffs.get(var).cloned().unwrap_or(RBig::ZERO)
    }
}

/// Parsed system of `m` linear equations in `n` sorted variables.
#[derive(Debug, Clone)]
pub struct LinearSystem {
    pub vars: Vec<String>,
    pub matrix: Vec<Vec<RBig>>,
    pub rhs: Vec<RBig>,
}

impl LinearSystem {
    /// Parses a `;`-separated linear system string using known variables from `env`.
    pub fn parse(input: &str, env: &BTreeMap<String, ExactValue>) -> Result<Self, MathError> {
        let eqs = split_system_equations(input);
        if eqs.len() < 2 {
            return Err(MathError::InvalidStepInput(
                "Sistem persamaan membutuhkan minimal 2 persamaan (pisahkan dengan `;`)".to_string(),
            ));
        }
        if eqs.len() > MAX_SYSTEM_SIZE {
            return Err(MathError::ResourceLimitExceeded(format!(
                "Maksimal {MAX_SYSTEM_SIZE} persamaan dalam satu sistem"
            )));
        }

        // Prevent board variables (e.g. `x = 3`) from hijacking a square/underdetermined
        // system's own unknowns: if distinct variables <= equation count, solve for all of them.
        let mut all_vars = BTreeSet::new();
        for eq in &eqs {
            if let Some((lhs_s, rhs_s)) = split_top_level_equation(eq)
                && let (Ok(la), Ok(ra)) = (parse_expr(lhs_s.trim()), parse_expr(rhs_s.trim()))
            {
                for v in la.referenced_vars().into_iter().chain(ra.referenced_vars()) {
                    if v != "pi" && v != "e" {
                        all_vars.insert(v);
                    }
                }
            }
        }
        let empty_env = BTreeMap::new();
        let effective_env = if all_vars.len() <= eqs.len() {
            &empty_env
        } else {
            env
        };

        let mut rows = Vec::with_capacity(eqs.len());
        let mut var_set = BTreeSet::new();
        for eq in &eqs {
            let row = LinearEqRow::parse(eq, effective_env)?;
            for v in row.coeffs.keys() {
                var_set.insert(v.clone());
            }
            rows.push(row);
        }

        if var_set.is_empty() {
            return Err(MathError::InvalidStepInput(
                "Sistem tidak memiliki variabel yang dicari".to_string(),
            ));
        }
        if var_set.len() > MAX_SYSTEM_SIZE {
            return Err(MathError::ResourceLimitExceeded(format!(
                "Maksimal {MAX_SYSTEM_SIZE} variabel dalam satu sistem"
            )));
        }

        let vars: Vec<String> = var_set.into_iter().collect();
        let mut matrix = Vec::with_capacity(rows.len());
        let mut rhs = Vec::with_capacity(rows.len());
        for row in rows {
            let mrow: Vec<RBig> = vars.iter().map(|v| row.coeff(v)).collect();
            matrix.push(mrow);
            rhs.push(row.rhs);
        }

        Ok(Self { vars, matrix, rhs })
    }
}

/// Exact outcome of solving a linear system.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub enum SystemSolution {
    Unique(BTreeMap<String, ExactValue>),
    NoSolution,
    InfiniteSolutions,
}

impl SystemSolution {
    #[must_use]
    pub fn display_summary(&self) -> String {
        match self {
            Self::Unique(map) => map
                .iter()
                .map(|(k, v)| format!("{k} = {v}"))
                .collect::<Vec<_>>()
                .join(", "),
            Self::NoSolution => "Tidak ada solusi".to_string(),
            Self::InfiniteSolutions => "Solusi tak hingga".to_string(),
        }
    }

    #[must_use]
    pub fn to_latex(&self) -> String {
        match self {
            Self::Unique(map) => map
                .iter()
                .map(|(k, v)| format!("{k} = {}", v.to_latex()))
                .collect::<Vec<_>>()
                .join(r",\ "),
            Self::NoSolution => r"\text{Tidak ada solusi}".to_string(),
            Self::InfiniteSolutions => r"\text{Solusi tak hingga}".to_string(),
        }
    }
}

/// Solves a `;`-separated linear system exactly via Gauss-Jordan elimination.
pub fn solve_system_str(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<SystemSolution, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    Ok(solve_rref_only(&sys))
}

fn solve_rref_only(sys: &LinearSystem) -> SystemSolution {
    let m = sys.matrix.len();
    let n = sys.vars.len();
    let mut aug: Vec<Vec<RBig>> = (0..m)
        .map(|i| {
            let mut r = sys.matrix[i].clone();
            r.push(sys.rhs[i].clone());
            r
        })
        .collect();

    let mut pivot_row = 0usize;
    let mut pivot_cols = Vec::new();
    for col in 0..n {
        if pivot_row >= m {
            break;
        }
        let Some(found) = (pivot_row..m).find(|&r| !aug[r][col].is_zero()) else {
            continue;
        };
        if found != pivot_row {
            aug.swap(found, pivot_row);
        }
        let piv = aug[pivot_row][col].clone();
        for c in col..=n {
            aug[pivot_row][c] = &aug[pivot_row][c] / &piv;
        }
        for r in 0..m {
            if r != pivot_row && !aug[r][col].is_zero() {
                let factor = aug[r][col].clone();
                for c in col..=n {
                    let sub = &factor * &aug[pivot_row][c];
                    aug[r][c] = &aug[r][c] - &sub;
                }
            }
        }
        pivot_cols.push(col);
        pivot_row += 1;
    }

    // Check for inconsistent row [0 ... 0 | non-zero].
    for row in &aug {
        let all_zero = row[..n].iter().all(RBig::is_zero);
        if all_zero && !row[n].is_zero() {
            return SystemSolution::NoSolution;
        }
    }

    if pivot_cols.len() < n {
        return SystemSolution::InfiniteSolutions;
    }

    let mut sol = BTreeMap::new();
    for (r_idx, &col) in pivot_cols.iter().enumerate() {
        sol.insert(
            sys.vars[col].clone(),
            ExactValue::Rational(aug[r_idx][n].clone()),
        );
    }
    SystemSolution::Unique(sol)
}

/// Formats `sum(c_i * v_i)` as clean LaTeX (`2x - y`).
fn fmt_linear_lhs_latex(vars: &[String], coeffs: &[RBig]) -> String {
    let mut out = String::new();
    for (v, c) in vars.iter().zip(coeffs.iter()) {
        if c.is_zero() {
            continue;
        }
        let is_neg = *c < RBig::ZERO;
        let abs_c = c.clone().abs();
        let coeff_tex = if abs_c == RBig::ONE {
            String::new()
        } else {
            ExactValue::Rational(abs_c).to_latex()
        };
        if out.is_empty() {
            if is_neg {
                out.push('-');
            }
            out.push_str(&format!("{coeff_tex}{v}"));
        } else if is_neg {
            out.push_str(&format!(" - {coeff_tex}{v}"));
        } else {
            out.push_str(&format!(" + {coeff_tex}{v}"));
        }
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

fn fmt_rbig(r: &RBig) -> String {
    ExactValue::Rational(r.clone()).to_latex()
}

fn fmt_system_cases_latex(vars: &[String], rows: &[Vec<RBig>], rhs: &[RBig]) -> String {
    let body = rows
        .iter()
        .zip(rhs.iter())
        .map(|(row, b)| format!("{} = {}", fmt_linear_lhs_latex(vars, row), fmt_rbig(b)))
        .collect::<Vec<_>>()
        .join(r" \\ ");
    format!(r"\begin{{cases}} {body} \end{{cases}}")
}

fn fmt_augmented_matrix_latex(aug: &[Vec<RBig>], n_vars: usize) -> String {
    let cols_spec = format!("{}|c", "c".repeat(n_vars));
    let body = aug
        .iter()
        .map(|row| row.iter().map(fmt_rbig).collect::<Vec<_>>().join(" & "))
        .collect::<Vec<_>>()
        .join(r" \\ ");
    format!(r"\left[\begin{{array}}{{{cols_spec}}} {body} \end{{array}}\right]")
}

fn fmt_plain_matrix_latex(mat: &[Vec<RBig>]) -> String {
    let body = mat
        .iter()
        .map(|row| row.iter().map(fmt_rbig).collect::<Vec<_>>().join(" & "))
        .collect::<Vec<_>>()
        .join(r" \\ ");
    format!(r"\begin{{pmatrix}} {body} \end{{pmatrix}}")
}

fn fmt_det_matrix_latex(mat: &[Vec<RBig>]) -> String {
    let body = mat
        .iter()
        .map(|row| row.iter().map(fmt_rbig).collect::<Vec<_>>().join(" & "))
        .collect::<Vec<_>>()
        .join(r" \\ ");
    format!(r"\begin{{vmatrix}} {body} \end{{vmatrix}}")
}

fn exact_det_rbig(mat: &[Vec<RBig>]) -> RBig {
    let n = mat.len();
    if n == 1 {
        return mat[0][0].clone();
    }
    if n == 2 {
        return &mat[0][0] * &mat[1][1] - &mat[0][1] * &mat[1][0];
    }
    if n == 3 {
        let p1 = &mat[0][0] * &mat[1][1] * &mat[2][2];
        let p2 = &mat[0][1] * &mat[1][2] * &mat[2][0];
        let p3 = &mat[0][2] * &mat[1][0] * &mat[2][1];
        let n1 = &mat[0][2] * &mat[1][1] * &mat[2][0];
        let n2 = &mat[0][0] * &mat[1][2] * &mat[2][1];
        let n3 = &mat[0][1] * &mat[1][0] * &mat[2][2];
        return p1 + p2 + p3 - n1 - n2 - n3;
    }
    // General exact Gaussian determinant for n >= 4.
    let mut a = mat.to_vec();
    let mut det = RBig::ONE;
    for col in 0..n {
        let Some(piv_r) = (col..n).find(|&r| !a[r][col].is_zero()) else {
            return RBig::ZERO;
        };
        if piv_r != col {
            a.swap(piv_r, col);
            det = -det;
        }
        let piv = a[col][col].clone();
        det = &det * &piv;
        for r in (col + 1)..n {
            if !a[r][col].is_zero() {
                let factor = &a[r][col] / &piv;
                for c in col..n {
                    let sub = &factor * &a[col][c];
                    a[r][c] = &a[r][c] - &sub;
                }
            }
        }
    }
    det
}

fn choose_elim_multipliers(k1: &RBig, k2: &RBig) -> (RBig, RBig, bool) {
    if k1.is_zero() && k2.is_zero() {
        return (RBig::ONE, RBig::ONE, false);
    }
    if k1.is_zero() {
        return (RBig::ONE, RBig::ZERO, false);
    }
    if k2.is_zero() {
        return (RBig::ZERO, RBig::ONE, true);
    }
    let use_add = (*k1 > RBig::ZERO) != (*k2 > RBig::ZERO);
    let m1 = k2.clone().abs();
    let m2 = k1.clone().abs();
    if m1 == m2 {
        return (RBig::ONE, RBig::ONE, use_add);
    }
    if m1.denominator().is_one() && m2.denominator().is_one() {
        let g = m1
            .numerator()
            .unsigned_abs()
            .gcd(m2.numerator().unsigned_abs());
        let g_rbig = RBig::from(g);
        if g_rbig > RBig::ONE {
            return (&m1 / &g_rbig, &m2 / &g_rbig, use_add);
        }
    }
    (m1, m2, use_add)
}

fn fmt_single_eq_latex(vars: &[String], row: &[RBig], rhs: &RBig) -> String {
    format!("{} = {}", fmt_linear_lhs_latex(vars, row), fmt_rbig(rhs))
}

fn fmt_scaled_single_eq_latex(vars: &[String], row: &[RBig], rhs: &RBig, mult: &RBig) -> String {
    let scaled_row: Vec<RBig> = row.iter().map(|c| c * mult).collect();
    let scaled_rhs = rhs * mult;
    fmt_single_eq_latex(vars, &scaled_row, &scaled_rhs)
}

fn fmt_coeff_var(coeff: &RBig, var: &str) -> String {
    if *coeff == RBig::ONE {
        var.to_string()
    } else if *coeff == -RBig::ONE {
        format!("-{var}")
    } else {
        format!("{} {var}", fmt_rbig(coeff))
    }
}

fn fmt_subst_eq_lhs(a2: &RBig, u_expr_tex: &str, b2: &RBig, v: &str) -> String {
    let mut out = if *a2 == RBig::ONE {
        format!("({u_expr_tex})")
    } else if *a2 == -RBig::ONE {
        format!("-({u_expr_tex})")
    } else if a2.is_zero() {
        String::new()
    } else {
        format!("{}({u_expr_tex})", fmt_rbig(a2))
    };
    if !b2.is_zero() {
        let neg = *b2 < RBig::ZERO;
        let abs_b = b2.clone().abs();
        let term = if abs_b == RBig::ONE {
            v.to_string()
        } else {
            format!("{}{v}", fmt_rbig(&abs_b))
        };
        if out.is_empty() {
            if neg {
                out.push('-');
            }
            out.push_str(&term);
        } else if neg {
            out.push_str(&format!(" - {term}"));
        } else {
            out.push_str(&format!(" + {term}"));
        }
    }
    if out.is_empty() { "0".to_string() } else { out }
}

/// 1. Metode Eliminasi (SPLDV 2×2).
fn fmt_rbig_paren(r: &RBig) -> String {
    let tex = fmt_rbig(r);
    if *r < RBig::ZERO || tex.contains(r"\frac") {
        format!(r"\left({tex}\right)")
    } else {
        tex
    }
}

fn build_elim_sub_steps(
    vars: &[String],
    row1: &[RBig],
    c1: &RBig,
    row2: &[RBig],
    c2: &RBig,
    m1: &RBig,
    m2: &RBig,
    add_op: bool,
    target_idx: usize,
    keep_idx: usize,
    coeff_keep: &RBig,
    rhs_keep: &RBig,
) -> Vec<LinearStep> {
    let target_var = &vars[target_idx];
    let keep_var = &vars[keep_idx];
    let scaled1 = fmt_scaled_single_eq_latex(vars, row1, c1, m1);
    let scaled2 = fmt_scaled_single_eq_latex(vars, row2, c2, m2);

    let s1_k = &row1[keep_idx] * m1;
    let s2_k = &row2[keep_idx] * m2;
    let s1_c = c1 * m1;
    let s2_c = c2 * m2;
    let target_mag = (&row1[target_idx] * m1).abs();

    let (op_sym, op_verb) = if add_op {
        ("+", "Jumlahkan")
    } else {
        ("-", "Kurangkan")
    };

    let mut subs = Vec::with_capacity(4);
    subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        format!(
            "Samakan besar koefisien ${target_var}$ menjadi ${}$: kalikan pers. (1) dengan ${}$",
            fmt_rbig(&target_mag),
            fmt_rbig(m1)
        ),
        scaled1.clone(),
        scaled1,
    ));
    subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        format!("Kalikan pers. (2) dengan ${}$", fmt_rbig(m2)),
        scaled2.clone(),
        scaled2,
    ));
    subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        format!("{op_verb} kedua persamaan agar suku ${target_var}$ saling meniadakan"),
        format!(
            r"\left({} {op_sym} {}\right){keep_var} = {} {op_sym} {}",
            fmt_rbig(&s1_k),
            fmt_rbig_paren(&s2_k),
            fmt_rbig(&s1_c),
            fmt_rbig_paren(&s2_c)
        ),
        format!(
            r"\left({} {op_sym} {}\right){keep_var} = {} {op_sym} {}",
            fmt_rbig(&s1_k),
            fmt_rbig_paren(&s2_k),
            fmt_rbig(&s1_c),
            fmt_rbig_paren(&s2_c)
        ),
    ));
    subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        "Sederhanakan koefisien dan ruas kanan",
        fmt_coeff_var(coeff_keep, keep_var),
        fmt_rbig(rhs_keep),
    ));
    subs
}

fn build_det_sub_steps(mat: &[Vec<RBig>], label: &str) -> Vec<LinearStep> {
    let n = mat.len();
    if n == 2 {
        let a = &mat[0][0];
        let b = &mat[0][1];
        let c = &mat[1][0];
        let d = &mat[1][1];
        let ad = a * d;
        let bc = b * c;
        let det = &ad - &bc;
        return vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kalikan diagonal utama lalu kurangi hasil kali diagonal samping ($ad - bc$)",
                format!(
                    r"{label} = \left({} \cdot {}\right) - \left({} \cdot {}\right)",
                    fmt_rbig_paren(a),
                    fmt_rbig_paren(d),
                    fmt_rbig_paren(b),
                    fmt_rbig_paren(c)
                ),
                format!(
                    r"{label} = \left({} \cdot {}\right) - \left({} \cdot {}\right)",
                    fmt_rbig_paren(a),
                    fmt_rbig_paren(d),
                    fmt_rbig_paren(b),
                    fmt_rbig_paren(c)
                ),
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Hitung hasil perkalian lalu kurangkan",
                format!(r"{label} = {} - {} = {}", fmt_rbig(&ad), fmt_rbig_paren(&bc), fmt_rbig(&det)),
                format!(r"{label} = {} - {} = {}", fmt_rbig(&ad), fmt_rbig_paren(&bc), fmt_rbig(&det)),
            ),
        ];
    }
    if n == 3 {
        let p1 = &mat[0][0] * &mat[1][1] * &mat[2][2];
        let p2 = &mat[0][1] * &mat[1][2] * &mat[2][0];
        let p3 = &mat[0][2] * &mat[1][0] * &mat[2][1];
        let pos_sum = &p1 + &p2 + &p3;

        let n1 = &mat[0][2] * &mat[1][1] * &mat[2][0];
        let n2 = &mat[0][0] * &mat[1][2] * &mat[2][1];
        let n3 = &mat[0][1] * &mat[1][0] * &mat[2][2];
        let neg_sum = &n1 + &n2 + &n3;
        let det = &pos_sum - &neg_sum;

        let s_pos_tex = format!(
            r"S_+ = ({}\cdot{}\cdot{}) + ({}\cdot{}\cdot{}) + ({}\cdot{}\cdot{}) = {} + {} + {} = {}",
            fmt_rbig_paren(&mat[0][0]),
            fmt_rbig_paren(&mat[1][1]),
            fmt_rbig_paren(&mat[2][2]),
            fmt_rbig_paren(&mat[0][1]),
            fmt_rbig_paren(&mat[1][2]),
            fmt_rbig_paren(&mat[2][0]),
            fmt_rbig_paren(&mat[0][2]),
            fmt_rbig_paren(&mat[1][0]),
            fmt_rbig_paren(&mat[2][1]),
            fmt_rbig(&p1),
            fmt_rbig_paren(&p2),
            fmt_rbig_paren(&p3),
            fmt_rbig(&pos_sum)
        );
        let s_neg_tex = format!(
            r"S_- = ({}\cdot{}\cdot{}) + ({}\cdot{}\cdot{}) + ({}\cdot{}\cdot{}) = {} + {} + {} = {}",
            fmt_rbig_paren(&mat[0][2]),
            fmt_rbig_paren(&mat[1][1]),
            fmt_rbig_paren(&mat[2][0]),
            fmt_rbig_paren(&mat[0][0]),
            fmt_rbig_paren(&mat[1][2]),
            fmt_rbig_paren(&mat[2][1]),
            fmt_rbig_paren(&mat[0][1]),
            fmt_rbig_paren(&mat[1][0]),
            fmt_rbig_paren(&mat[2][2]),
            fmt_rbig(&n1),
            fmt_rbig_paren(&n2),
            fmt_rbig_paren(&n3),
            fmt_rbig(&neg_sum)
        );
        return vec![
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Jumlahkan 3 diagonal kanan bawah ($S_+$)",
                s_pos_tex.clone(),
                s_pos_tex,
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Jumlahkan 3 diagonal kiri bawah ($S_-$)",
                s_neg_tex.clone(),
                s_neg_tex,
            ),
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Kurangkan $S_+ - S_-$ untuk memperoleh determinan",
                format!(
                    r"{label} = {} - {} = {}",
                    fmt_rbig(&pos_sum),
                    fmt_rbig_paren(&neg_sum),
                    fmt_rbig(&det)
                ),
                format!(
                    r"{label} = {} - {} = {}",
                    fmt_rbig(&pos_sum),
                    fmt_rbig_paren(&neg_sum),
                    fmt_rbig(&det)
                ),
            ),
        ];
    }
    Vec::new()
}

fn build_row_scale_sub_steps(
    row_1based: usize,
    before_row: &[RBig],
    piv: &RBig,
    after_row: &[RBig],
) -> Vec<LinearStep> {
    let inv = RBig::ONE / piv;
    let inv_tex = fmt_rbig(&inv);
    let cols = before_row.len().min(6);
    (0..cols)
        .map(|c| {
            let eq = format!(
                r"{inv_tex} \cdot {} = {}",
                fmt_rbig_paren(&before_row[c]),
                fmt_rbig(&after_row[c])
            );
            LinearStep::new(
                LinearStepKind::DivideByCoefficient,
                format!("Kolom ${}$ pada baris $B_{{{row_1based}}}$", c + 1),
                eq.clone(),
                eq,
            )
        })
        .collect()
}

fn build_row_elim_sub_steps(
    target_1based: usize,
    before_row: &[RBig],
    pivot_row: &[RBig],
    factor: &RBig,
    after_row: &[RBig],
) -> Vec<LinearStep> {
    let cols = before_row.len().min(6);
    let is_neg = *factor < RBig::ZERO;
    let abs_f = factor.clone().abs();
    let f_tex = fmt_rbig(&abs_f);
    (0..cols)
        .map(|c| {
            let sign = if is_neg { "+" } else { "-" };
            let eq = if abs_f == RBig::ONE {
                format!(
                    r"{} {sign} {} = {}",
                    fmt_rbig(&before_row[c]),
                    fmt_rbig_paren(&pivot_row[c]),
                    fmt_rbig(&after_row[c])
                )
            } else {
                format!(
                    r"{} {sign} {f_tex} \cdot {} = {}",
                    fmt_rbig(&before_row[c]),
                    fmt_rbig_paren(&pivot_row[c]),
                    fmt_rbig(&after_row[c])
                )
            };
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Kolom ${}$ pada baris $B_{{{target_1based}}}$", c + 1),
                eq.clone(),
                eq,
            )
        })
        .collect()
}

pub fn generate_elimination_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    if sys.matrix.len() != 2 || sys.vars.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Metode eliminasi langsung digunakan untuk sistem 2 persamaan 2 variabel".to_string(),
        ));
    }
    let u = &sys.vars[0];
    let v = &sys.vars[1];
    let (a1, b1, c1) = (&sys.matrix[0][0], &sys.matrix[0][1], &sys.rhs[0]);
    let (a2, b2, c2) = (&sys.matrix[1][0], &sys.matrix[1][1], &sys.rhs[1]);
    let sol = solve_rref_only(&sys);

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Susun sistem dalam bentuk standar".into(),
        left_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        right_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        sub_steps: Vec::new(),
    }];

    // Eliminate v -> find u
    let (m1_v, m2_v, add_v) = choose_elim_multipliers(b1, b2);
    let coeff_u = if add_v {
        a1 * &m1_v + a2 * &m2_v
    } else {
        a1 * &m1_v - a2 * &m2_v
    };
    let rhs_u = if add_v {
        c1 * &m1_v + c2 * &m2_v
    } else {
        c1 * &m1_v - c2 * &m2_v
    };
    let op_word_v = if add_v { "jumlahkan" } else { "kurangkan" };
    let elim_v_subs = build_elim_sub_steps(
        &sys.vars,
        &sys.matrix[0],
        c1,
        &sys.matrix[1],
        c2,
        &m1_v,
        &m2_v,
        add_v,
        1,
        0,
        &coeff_u,
        &rhs_u,
    );
    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Eliminasi ${v}$: kalikan pers. (1) dengan ${}$ dan pers. (2) dengan ${}$, lalu {op_word_v}",
                fmt_rbig(&m1_v),
                fmt_rbig(&m2_v)
            ),
            fmt_coeff_var(&coeff_u, u),
            fmt_rbig(&rhs_u),
        )
        .with_sub_steps(elim_v_subs),
    );

    if coeff_u.is_zero() {
        let msg = match &sol {
            SystemSolution::NoSolution => "Kedua persamaan sejajar dan saling bertentangan",
            _ => "Kedua persamaan saling berimpit (tak hingga solusi)",
        };
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: msg.into(),
            left_latex: r"\text{Hasil}".into(),
            right_latex: sol.to_latex(),
            sub_steps: Vec::new(),
        });
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Metode Eliminasi".into(),
            summary_latex: sol.to_latex(),
            steps,
        });
    }

    let u_val = &rhs_u / &coeff_u;
    steps.push(LinearStep {
        kind: LinearStepKind::DivideByCoefficient,
        description: format!("Hitung nilai ${u}$"),
        left_latex: u.clone(),
        right_latex: fmt_rbig(&u_val),
        sub_steps: Vec::new(),
    });

    // Eliminate u -> find v
    let (m1_u, m2_u, add_u) = choose_elim_multipliers(a1, a2);
    let coeff_v = if add_u {
        b1 * &m1_u + b2 * &m2_u
    } else {
        b1 * &m1_u - b2 * &m2_u
    };
    let rhs_v = if add_u {
        c1 * &m1_u + c2 * &m2_u
    } else {
        c1 * &m1_u - c2 * &m2_u
    };
    let op_word_u = if add_u { "jumlahkan" } else { "kurangkan" };
    let elim_u_subs = build_elim_sub_steps(
        &sys.vars,
        &sys.matrix[0],
        c1,
        &sys.matrix[1],
        c2,
        &m1_u,
        &m2_u,
        add_u,
        0,
        1,
        &coeff_v,
        &rhs_v,
    );
    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!(
                "Eliminasi ${u}$: kalikan pers. (1) dengan ${}$ dan pers. (2) dengan ${}$, lalu {op_word_u}",
                fmt_rbig(&m1_u),
                fmt_rbig(&m2_u)
            ),
            fmt_coeff_var(&coeff_v, v),
            fmt_rbig(&rhs_v),
        )
        .with_sub_steps(elim_u_subs),
    );

    let v_val = &rhs_v / &coeff_v;
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: format!("Diperoleh nilai ${u}$ dan ${v}$"),
        left_latex: format!("({u}, {v})"),
        right_latex: format!("({}, {})", fmt_rbig(&u_val), fmt_rbig(&v_val)),
        sub_steps: Vec::new(),
    });

    let eq1_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[0], c1);
    let eq2_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[1], c2);
    let scaled_eq1_latex = fmt_scaled_single_eq_latex(&sys.vars, &sys.matrix[0], c1, &m1_v);
    let scaled_eq2_latex = fmt_scaled_single_eq_latex(&sys.vars, &sys.matrix[1], c2, &m2_v);
    let summary_latex = sol.to_latex();

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Metode Eliminasi".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::SpldvElimination {
            var_u: u.clone(),
            var_v: v.clone(),
            eq1_latex,
            eq2_latex,
            mult1_latex: fmt_rbig(&m1_v),
            mult2_latex: fmt_rbig(&m2_v),
            scaled_eq1_latex,
            scaled_eq2_latex,
            elim_op: if add_v { "+".into() } else { "−".into() },
            cancelled_var: v.clone(),
            reduced_u_latex: format!("{} = {}", fmt_coeff_var(&coeff_u, u), fmt_rbig(&rhs_u)),
            u_val_latex: fmt_rbig(&u_val),
            second_stage_label: format!("Eliminasi {u} untuk mencari {v}"),
            second_stage_eq_latex: format!("{} = {}", fmt_coeff_var(&coeff_v, v), fmt_rbig(&rhs_v)),
            v_val_latex: fmt_rbig(&v_val),
            solution_latex: summary_latex,
            is_mixed: false,
        },
        steps,
    })
}

/// 2. Metode Substitusi (SPLDV 2×2).
pub fn generate_substitution_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    if sys.matrix.len() != 2 || sys.vars.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Metode substitusi digunakan untuk sistem 2 persamaan 2 variabel".to_string(),
        ));
    }
    let u = &sys.vars[0];
    let v = &sys.vars[1];
    let sol = solve_rref_only(&sys);

    // Choose which equation (0 or 1) has a cleaner nonzero coefficient for u.
    let (src_idx, dst_idx) = if !sys.matrix[0][0].is_zero()
        && (sys.matrix[0][0].clone().abs() == RBig::ONE || sys.matrix[1][0].is_zero())
    {
        (0, 1)
    } else if !sys.matrix[1][0].is_zero() {
        (1, 0)
    } else {
        (0, 1)
    };

    let (a1, b1, c1) = (
        &sys.matrix[src_idx][0],
        &sys.matrix[src_idx][1],
        &sys.rhs[src_idx],
    );
    let (a2, b2, c2) = (
        &sys.matrix[dst_idx][0],
        &sys.matrix[dst_idx][1],
        &sys.rhs[dst_idx],
    );

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Susun kedua persamaan".into(),
        left_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        right_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        sub_steps: Vec::new(),
    }];

    if a1.is_zero() {
        // Fallback when u does not appear in either equation.
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Hasil penyelesaian sistem".into(),
            left_latex: r"\text{Hasil}".into(),
            right_latex: sol.to_latex(),
            sub_steps: Vec::new(),
        });
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Metode Substitusi".into(),
            summary_latex: sol.to_latex(),
            steps,
        });
    }

    // Isolate u = (c1 - b1*v) / a1 = p + q*v
    let p = c1 / a1;
    let q = -b1 / a1;
    let u_expr_tex = fmt_const_plus_var(&p, &q, v);
    let src_eq_tex = fmt_single_eq_latex(&sys.vars, &sys.matrix[src_idx], &sys.rhs[src_idx]);
    let mut iso_subs = vec![LinearStep::new(
        LinearStepKind::Initial,
        format!("Mulai dari persamaan ({})", src_idx + 1),
        src_eq_tex.clone(),
        src_eq_tex,
    )];
    if !b1.is_zero() {
        let rhs_moved = fmt_const_plus_var(c1, &(-b1), v);
        let moved_eq = format!("{} = {rhs_moved}", fmt_coeff_var(a1, u));
        iso_subs.push(LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!("Pindahkan suku ${v}$ ke ruas kanan"),
            moved_eq.clone(),
            moved_eq,
        ));
    }
    if *a1 != RBig::ONE {
        let div_eq = format!("{u} = {u_expr_tex}");
        iso_subs.push(LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Bagi kedua ruas dengan ${}$", fmt_rbig(a1)),
            div_eq.clone(),
            div_eq,
        ));
    }
    steps.push(
        LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!("Nyatakan ${u}$ dalam ${v}$ dari pers. ({})", src_idx + 1),
            u.clone(),
            u_expr_tex.clone(),
        )
        .with_sub_steps(iso_subs),
    );

    // Substitute into second equation: a2*(p + q*v) + b2*v = c2
    let a2_p = a2 * &p;
    let a2_q = a2 * &q;
    let coeff_v = &a2_q + b2;
    let rhs_v = c2 - &a2_p;
    let subst_lhs = fmt_subst_eq_lhs(a2, &u_expr_tex, b2, v);
    let subst_rhs = fmt_rbig(c2);
    steps.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        format!("Substitusikan ${u}$ ke pers. ({})", dst_idx + 1),
        subst_lhs.clone(),
        subst_rhs.clone(),
    ));

    // Build expansion + combine-like-terms sub_steps for a2*(p + q*v) + b2*v = c2
    let mut expand_subs = Vec::new();
    let append_term = |acc: &mut String, coeff: &RBig, var_opt: Option<&str>| {
        if coeff.is_zero() {
            return;
        }
        let abs_c = coeff.clone().abs();
        let term = match var_opt {
            Some(vr) => fmt_coeff_var(&abs_c, vr),
            None => fmt_rbig(&abs_c),
        };
        if acc.is_empty() {
            if *coeff < RBig::ZERO {
                acc.push_str(&format!("-{term}"));
            } else {
                acc.push_str(&term);
            }
        } else if *coeff < RBig::ZERO {
            acc.push_str(&format!(" - {term}"));
        } else {
            acc.push_str(&format!(" + {term}"));
        }
    };
    let mut expanded_lhs = String::new();
    append_term(&mut expanded_lhs, &a2_p, None);
    append_term(&mut expanded_lhs, &a2_q, Some(v));
    append_term(&mut expanded_lhs, b2, Some(v));
    if expanded_lhs.is_empty() {
        expanded_lhs = "0".to_string();
    }
    let expanded_eq = format!("{expanded_lhs} = {subst_rhs}");
    let dist_desc = if *a2 == RBig::ONE {
        format!("Buka kurung hasil substitusi $({u_expr_tex})$")
    } else {
        format!(
            "Kalikan ${}$ ke setiap suku di dalam $({u_expr_tex})$",
            fmt_rbig(a2)
        )
    };
    expand_subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        dist_desc,
        expanded_eq.clone(),
        expanded_eq,
    ));

    if !a2_q.is_zero() && !b2.is_zero() {
        let sign_b2 = if *b2 < RBig::ZERO { "-" } else { "+" };
        let abs_b2 = b2.clone().abs();
        let comb_eq = format!(
            r"\left({} {sign_b2} {}\right){v} = {}",
            fmt_rbig(&a2_q),
            fmt_rbig(&abs_b2),
            fmt_coeff_var(&coeff_v, v)
        );
        expand_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Gabungkan koefisien suku ${v}$"),
            comb_eq.clone(),
            comb_eq,
        ));
    }

    if !a2_p.is_zero() {
        let (move_op, abs_const) = if a2_p < RBig::ZERO {
            ("+", a2_p.clone().abs())
        } else {
            ("-", a2_p.clone())
        };
        let move_eq = format!(
            "{} = {} {move_op} {} = {}",
            fmt_coeff_var(&coeff_v, v),
            fmt_rbig(c2),
            fmt_rbig(&abs_const),
            fmt_rbig(&rhs_v)
        );
        expand_subs.push(LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!("Pindahkan konstanta ${}$ ke ruas kanan", fmt_rbig(&a2_p)),
            move_eq.clone(),
            move_eq,
        ));
    }

    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Sederhanakan suku sejenis untuk ${v}$"),
            fmt_coeff_var(&coeff_v, v),
            fmt_rbig(&rhs_v),
        )
        .with_sub_steps(expand_subs),
    );

    if coeff_v.is_zero() {
        steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Sistem tidak memiliki solusi tunggal",
            r"\text{Hasil}",
            sol.to_latex(),
        ));
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Metode Substitusi".into(),
            summary_latex: sol.to_latex(),
            steps,
        });
    }

    let v_val = &rhs_v / &coeff_v;
    let u_val = &p + &q * &v_val;
    let v_div_subs = if coeff_v != RBig::ONE {
        let eq = format!(
            r"{v} = \frac{{{}}}{{{}}} = {}",
            fmt_rbig(&rhs_v),
            fmt_rbig(&coeff_v),
            fmt_rbig(&v_val)
        );
        vec![LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Bagi kedua ruas dengan ${}$", fmt_rbig(&coeff_v)),
            eq.clone(),
            eq,
        )]
    } else {
        Vec::new()
    };
    steps.push(
        LinearStep::new(
            LinearStepKind::DivideByCoefficient,
            format!("Didapat nilai ${v}$"),
            v.clone(),
            fmt_rbig(&v_val),
        )
        .with_sub_steps(v_div_subs),
    );

    // Back-substitution sub_steps: u = p + q*v_val
    let mut back_subs = Vec::new();
    if !q.is_zero() {
        let qv = &q * &v_val;
        let v_paren = fmt_rbig_paren(&v_val);
        let raw_sub = if p.is_zero() {
            if q == RBig::ONE {
                format!("{u} = {}", fmt_rbig(&v_val))
            } else if q == -RBig::ONE {
                format!("{u} = -{v_paren}")
            } else {
                format!(r"{u} = {} \cdot {v_paren}", fmt_rbig(&q))
            }
        } else {
            let sign = if q < RBig::ZERO { "-" } else { "+" };
            let abs_q = q.clone().abs();
            if abs_q == RBig::ONE {
                format!("{u} = {} {sign} {v_paren}", fmt_rbig(&p))
            } else {
                format!(r"{u} = {} {sign} {} \cdot {v_paren}", fmt_rbig(&p), fmt_rbig(&abs_q))
            }
        };
        back_subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Ganti ${v} = {}$ ke ${u} = {u_expr_tex}$", fmt_rbig(&v_val)),
            raw_sub.clone(),
            raw_sub,
        ));
        let eval_eq = if p.is_zero() {
            format!("{u} = {}", fmt_rbig(&u_val))
        } else {
            let sign_qv = if qv < RBig::ZERO { "-" } else { "+" };
            let abs_qv = qv.clone().abs();
            format!(
                "{u} = {} {sign_qv} {} = {}",
                fmt_rbig(&p),
                fmt_rbig(&abs_qv),
                fmt_rbig(&u_val)
            )
        };
        back_subs.push(LinearStep::new(
            LinearStepKind::Conclude,
            "Hitung hasil kali lalu jumlahkan",
            eval_eq.clone(),
            eval_eq,
        ));
    }
    steps.push(
        LinearStep::new(
            LinearStepKind::Conclude,
            format!(
                "Substitusi balik ${v} = {}$ untuk mencari ${u}$",
                fmt_rbig(&v_val)
            ),
            u.clone(),
            fmt_rbig(&u_val),
        )
        .with_sub_steps(back_subs),
    );

    let eq1_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[0], &sys.rhs[0]);
    let eq2_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[1], &sys.rhs[1]);
    let summary_latex = sol.to_latex();

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Metode Substitusi".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::SpldvSubstitution {
            var_u: u.clone(),
            var_v: v.clone(),
            eq1_latex,
            eq2_latex,
            src_eq_num: src_idx + 1,
            dst_eq_num: dst_idx + 1,
            isolated_u_latex: u_expr_tex,
            substituted_eq_latex: format!("{subst_lhs} = {subst_rhs}"),
            reduced_v_latex: format!("{} = {}", fmt_coeff_var(&coeff_v, v), fmt_rbig(&rhs_v)),
            v_val_latex: fmt_rbig(&v_val),
            u_val_latex: fmt_rbig(&u_val),
            solution_latex: summary_latex,
        },
        steps,
    })
}

/// 3. Metode Campuran: Eliminasi lalu Substitusi Balik (SPLDV 2×2).
pub fn generate_mixed_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    if sys.matrix.len() != 2 || sys.vars.len() != 2 {
        return Err(MathError::InvalidStepInput(
            "Metode campuran digunakan untuk sistem 2 persamaan 2 variabel".to_string(),
        ));
    }
    let u = &sys.vars[0];
    let v = &sys.vars[1];
    let (a1, b1, c1) = (&sys.matrix[0][0], &sys.matrix[0][1], &sys.rhs[0]);
    let (a2, b2, c2) = (&sys.matrix[1][0], &sys.matrix[1][1], &sys.rhs[1]);
    let sol = solve_rref_only(&sys);

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Susun sistem dalam bentuk standar".into(),
        left_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        right_latex: fmt_system_cases_latex(&sys.vars, &sys.matrix, &sys.rhs),
        sub_steps: Vec::new(),
    }];

    let (m1, m2, add_v) = choose_elim_multipliers(b1, b2);
    let coeff_u = if add_v {
        a1 * &m1 + a2 * &m2
    } else {
        a1 * &m1 - a2 * &m2
    };
    let rhs_u = if add_v {
        c1 * &m1 + c2 * &m2
    } else {
        c1 * &m1 - c2 * &m2
    };
    let mixed_elim_subs = build_elim_sub_steps(
        &sys.vars,
        &sys.matrix[0],
        c1,
        &sys.matrix[1],
        c2,
        &m1,
        &m2,
        add_v,
        1,
        0,
        &coeff_u,
        &rhs_u,
    );
    steps.push(
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            format!("Langkah 1 (Eliminasi ${v}$)"),
            fmt_coeff_var(&coeff_u, u),
            fmt_rbig(&rhs_u),
        )
        .with_sub_steps(mixed_elim_subs),
    );

    if coeff_u.is_zero() {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Sistem tidak memiliki solusi tunggal".into(),
            left_latex: r"\text{Hasil}".into(),
            right_latex: sol.to_latex(),
            sub_steps: Vec::new(),
        });
        return Ok(MethodStepsOutput::StepsList {
            method_title: "Metode Campuran (Eliminasi + Substitusi)".into(),
            summary_latex: sol.to_latex(),
            steps,
        });
    }

    let u_val = &rhs_u / &coeff_u;
    steps.push(LinearStep {
        kind: LinearStepKind::DivideByCoefficient,
        description: format!("Diperoleh nilai ${u}$"),
        left_latex: u.clone(),
        right_latex: fmt_rbig(&u_val),
        sub_steps: Vec::new(),
    });

    // Substitute u_val into whichever equation has nonzero b.
    let (use_idx, au, bu, cu) = if !b1.is_zero() {
        (1, a1, b1, c1)
    } else {
        (2, a2, b2, c2)
    };
    let au_u = au * &u_val;
    let rem = cu - &au_u;
    let v_val = &rem / bu;
    let back_sub_steps = vec![
        LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!("Masukkan ${u} = {}$ ke persamaan ({use_idx})", fmt_rbig(&u_val)),
            format!(
                r"{} \cdot {} + {} = {}",
                fmt_rbig(au),
                fmt_rbig_paren(&u_val),
                fmt_coeff_var(bu, v),
                fmt_rbig(cu)
            ),
            format!(
                r"{} \cdot {} + {} = {}",
                fmt_rbig(au),
                fmt_rbig_paren(&u_val),
                fmt_coeff_var(bu, v),
                fmt_rbig(cu)
            ),
        ),
        LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Hitung hasil kali lalu pindahkan ke ruas kanan",
            format!(
                r"{} = {} - {} = {}",
                fmt_coeff_var(bu, v),
                fmt_rbig(cu),
                fmt_rbig_paren(&au_u),
                fmt_rbig(&rem)
            ),
            format!(
                r"{} = {} - {} = {}",
                fmt_coeff_var(bu, v),
                fmt_rbig(cu),
                fmt_rbig_paren(&au_u),
                fmt_rbig(&rem)
            ),
        ),
    ];
    steps.push(
        LinearStep::new(
            LinearStepKind::MoveConstantTerm,
            format!(
                "Langkah 2 (Substitusi ${u} = {}$ ke pers. ({use_idx}))",
                fmt_rbig(&u_val)
            ),
            fmt_coeff_var(bu, v),
            fmt_rbig(&rem),
        )
        .with_sub_steps(back_sub_steps),
    );
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: format!("Diperoleh nilai ${v}$"),
        left_latex: v.clone(),
        right_latex: fmt_rbig(&v_val),
        sub_steps: Vec::new(),
    });

    let eq1_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[0], c1);
    let eq2_latex = fmt_single_eq_latex(&sys.vars, &sys.matrix[1], c2);
    let scaled_eq1_latex = fmt_scaled_single_eq_latex(&sys.vars, &sys.matrix[0], c1, &m1);
    let scaled_eq2_latex = fmt_scaled_single_eq_latex(&sys.vars, &sys.matrix[1], c2, &m2);
    let summary_latex = sol.to_latex();

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Metode Campuran (Eliminasi + Substitusi)".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::SpldvElimination {
            var_u: u.clone(),
            var_v: v.clone(),
            eq1_latex,
            eq2_latex,
            mult1_latex: fmt_rbig(&m1),
            mult2_latex: fmt_rbig(&m2),
            scaled_eq1_latex,
            scaled_eq2_latex,
            elim_op: if add_v { "+".into() } else { "−".into() },
            cancelled_var: v.clone(),
            reduced_u_latex: format!("{} = {}", fmt_coeff_var(&coeff_u, u), fmt_rbig(&rhs_u)),
            u_val_latex: fmt_rbig(&u_val),
            second_stage_label: format!("Substitusi {u} = {} ke pers. ({use_idx})", fmt_rbig(&u_val)),
            second_stage_eq_latex: format!("{} = {}", fmt_coeff_var(bu, v), fmt_rbig(&rem)),
            v_val_latex: fmt_rbig(&v_val),
            solution_latex: summary_latex,
            is_mixed: true,
        },
        steps,
    })
}

fn mat_to_latex_grid(mat: &[Vec<RBig>]) -> Vec<Vec<String>> {
    mat.iter()
        .map(|row| row.iter().map(fmt_rbig).collect())
        .collect()
}

/// 4. Aturan Cramer / Determinan (SPLDV 2×2 dan SPLTV 3×3).
pub fn generate_cramer_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    let n = sys.vars.len();
    if sys.matrix.len() != n || !(2..=3).contains(&n) {
        return Err(MathError::InvalidStepInput(
            "Aturan Cramer digunakan untuk sistem persegi 2×2 atau 3×3".to_string(),
        ));
    }
    let sol = solve_rref_only(&sys);
    let d = exact_det_rbig(&sys.matrix);
    let coeff_cells = mat_to_latex_grid(&sys.matrix);
    let rhs_col: Vec<String> = sys.rhs.iter().map(fmt_rbig).collect();
    let d_latex = fmt_rbig(&d);
    let summary_latex = sol.to_latex();

    let d_subs = build_det_sub_steps(&sys.matrix, "D");
    let mut steps = vec![
        LinearStep::new(
            LinearStepKind::Initial,
            "Hitung determinan utama $D$ dari matriks koefisien",
            format!("D = {}", fmt_det_matrix_latex(&sys.matrix)),
            d_latex.clone(),
        )
        .with_sub_steps(d_subs),
    ];

    if d.is_zero() {
        steps.push(LinearStep {
            kind: LinearStepKind::Conclude,
            description: "Determinan $D = 0$, sistem tidak punya solusi tunggal".into(),
            left_latex: r"\text{Hasil}".into(),
            right_latex: summary_latex.clone(),
            sub_steps: Vec::new(),
        });
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Aturan Cramer (Determinan)".into(),
            summary_latex: summary_latex.clone(),
            visual: AlgebraVisualTrace::CramerColumns {
                vars: sys.vars,
                coeff_cells,
                rhs_col,
                d_latex,
                singular: true,
                var_frames: Vec::new(),
                solution_latex: summary_latex,
                conclude_step: 1,
            },
            steps,
        });
    }

    let mut var_frames = Vec::with_capacity(n);
    for (col, var) in sys.vars.iter().enumerate() {
        let mut replaced = sys.matrix.clone();
        for (r, row) in replaced.iter_mut().enumerate() {
            row[col] = sys.rhs[r].clone();
        }
        let dk = exact_det_rbig(&replaced);
        let val = &dk / &d;
        let det_step_idx = steps.len();
        let dk_label = format!("D_{{{var}}}");
        let dk_subs = build_det_sub_steps(&replaced, &dk_label);
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Ganti kolom ${var}$ dengan konstanta untuk menghitung $D_{{{var}}}$"),
                format!("D_{{{var}}} = {}", fmt_det_matrix_latex(&replaced)),
                fmt_rbig(&dk),
            )
            .with_sub_steps(dk_subs),
        );
        let val_step_idx = steps.len();
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: format!("Bagi $D_{{{var}}}$ dengan $D$"),
            left_latex: format!(r"{var} = \frac{{{}}}{{{}}}", fmt_rbig(&dk), fmt_rbig(&d)),
            right_latex: fmt_rbig(&val),
            sub_steps: Vec::new(),
        });
        var_frames.push(CramerVarFrame {
            var: var.clone(),
            col_idx: col,
            det_step_idx,
            val_step_idx,
            replaced_cells: mat_to_latex_grid(&replaced),
            dk_latex: fmt_rbig(&dk),
            val_latex: fmt_rbig(&val),
        });
    }

    let conclude_step = steps.len().saturating_sub(1);
    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Aturan Cramer (Determinan)".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::CramerColumns {
            vars: sys.vars,
            coeff_cells,
            rhs_col,
            d_latex,
            singular: false,
            var_frames,
            solution_latex: summary_latex,
            conclude_step,
        },
        steps,
    })
}

fn fmt_row_scale_op(row_1based: usize, piv: &RBig) -> String {
    let inv = RBig::ONE / piv;
    if inv == -RBig::ONE {
        format!(r"B_{{{row_1based}}} \leftarrow -B_{{{row_1based}}}")
    } else {
        format!(
            r"B_{{{row_1based}}} \leftarrow {} B_{{{row_1based}}}",
            fmt_rbig(&inv)
        )
    }
}

fn fmt_row_elim_op(target_1based: usize, pivot_1based: usize, factor: &RBig) -> String {
    let abs_f = factor.clone().abs();
    let coeff = if abs_f == RBig::ONE {
        String::new()
    } else {
        format!("{} ", fmt_rbig(&abs_f))
    };
    if *factor < RBig::ZERO {
        format!(r"B_{{{target_1based}}} \leftarrow B_{{{target_1based}}} + {coeff}B_{{{pivot_1based}}}")
    } else {
        format!(r"B_{{{target_1based}}} \leftarrow B_{{{target_1based}}} - {coeff}B_{{{pivot_1based}}}")
    }
}

/// 5. Eliminasi Gauss-Jordan / OBE (untuk sistem n×n hingga 6×6).
pub fn generate_gauss_jordan_system_steps(
    input: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let sys = LinearSystem::parse(input, env)?;
    let m = sys.matrix.len();
    let n = sys.vars.len();
    let mut aug: Vec<Vec<RBig>> = (0..m)
        .map(|i| {
            let mut r = sys.matrix[i].clone();
            r.push(sys.rhs[i].clone());
            r
        })
        .collect();

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!(
            "Bentuk matriks diperbesar $[A \\mid b]$ untuk variabel ${}$",
            sys.vars.join(", ")
        ),
        left_latex: fmt_augmented_matrix_latex(&aug, n),
        right_latex: fmt_augmented_matrix_latex(&aug, n),
        sub_steps: Vec::new(),
    }];
    let mut frames = vec![ObeFrame {
        step_idx: 0,
        op_label: "Matriks diperbesar awal $[A \\mid b]$".into(),
        op_latex: r"[A \mid b]".into(),
        cells: mat_to_latex_grid(&aug),
        pivot_cell: None,
        active_row: None,
        swap_row: None,
    }];

    let mut pivot_row = 0usize;
    for col in 0..n {
        if pivot_row >= m {
            break;
        }
        let Some(found) = (pivot_row..m).find(|&r| !aug[r][col].is_zero()) else {
            continue;
        };
        if found != pivot_row {
            aug.swap(found, pivot_row);
            let step_idx = steps.len();
            let op_tex = format!(r"B_{{{}}} \leftrightarrow B_{{{}}}", pivot_row + 1, found + 1);
            let desc = format!(
                "Tukar baris $B_{{{}}}$ dengan $B_{{{}}}$",
                pivot_row + 1,
                found + 1
            );
            let mat_tex = fmt_augmented_matrix_latex(&aug, n);
            let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
            steps.push(LinearStep {
                kind: LinearStepKind::MoveVariableTerm,
                description: desc.clone(),
                left_latex: step_tex.clone(),
                right_latex: step_tex,
                sub_steps: Vec::new(),
            });
            frames.push(ObeFrame {
                step_idx,
                op_label: desc,
                op_latex: op_tex,
                cells: mat_to_latex_grid(&aug),
                pivot_cell: Some((pivot_row, col)),
                active_row: Some(pivot_row),
                swap_row: Some(found),
            });
        }
        let piv = aug[pivot_row][col].clone();
        if piv != RBig::ONE {
            let before_row = aug[pivot_row].clone();
            for c in col..=n {
                aug[pivot_row][c] = &aug[pivot_row][c] / &piv;
            }
            let scale_subs =
                build_row_scale_sub_steps(pivot_row + 1, &before_row, &piv, &aug[pivot_row]);
            let step_idx = steps.len();
            let op_tex = fmt_row_scale_op(pivot_row + 1, &piv);
            let desc = format!(
                "Bagi baris $B_{{{}}}$ dengan ${}$ agar pivot bernilai $1$",
                pivot_row + 1,
                fmt_rbig(&piv)
            );
            let mat_tex = fmt_augmented_matrix_latex(&aug, n);
            let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
            steps.push(
                LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    desc.clone(),
                    step_tex.clone(),
                    step_tex,
                )
                .with_sub_steps(scale_subs),
            );
            frames.push(ObeFrame {
                step_idx,
                op_label: desc,
                op_latex: op_tex,
                cells: mat_to_latex_grid(&aug),
                pivot_cell: Some((pivot_row, col)),
                active_row: Some(pivot_row),
                swap_row: None,
            });
        }
        for r in 0..m {
            if r != pivot_row && !aug[r][col].is_zero() {
                let factor = aug[r][col].clone();
                let before_row = aug[r].clone();
                let piv_row_snapshot = aug[pivot_row].clone();
                for c in col..=n {
                    let sub = &factor * &aug[pivot_row][c];
                    aug[r][c] = &aug[r][c] - &sub;
                }
                let elim_subs = build_row_elim_sub_steps(
                    r + 1,
                    &before_row,
                    &piv_row_snapshot,
                    &factor,
                    &aug[r],
                );
                let op_tex = fmt_row_elim_op(r + 1, pivot_row + 1, &factor);
                let step_idx = steps.len();
                let desc = format!("Nolkan kolom ${}$ pada baris $B_{{{}}}$", col + 1, r + 1);
                let mat_tex = fmt_augmented_matrix_latex(&aug, n);
                let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        desc.clone(),
                        step_tex.clone(),
                        step_tex,
                    )
                    .with_sub_steps(elim_subs),
                );
                frames.push(ObeFrame {
                    step_idx,
                    op_label: desc,
                    op_latex: op_tex,
                    cells: mat_to_latex_grid(&aug),
                    pivot_cell: Some((pivot_row, col)),
                    active_row: Some(r),
                    swap_row: None,
                });
            }
        }
        pivot_row += 1;
    }

    let sol = solve_rref_only(&sys);
    let summary_latex = sol.to_latex();
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Baca hasil akhir dari bentuk eselon baris tereduksi (RREF)".into(),
        left_latex: r"\text{Solusi}".into(),
        right_latex: summary_latex.clone(),
        sub_steps: Vec::new(),
    });
    frames.push(ObeFrame {
        step_idx: conclude_step,
        op_label: "Bentuk eselon baris tereduksi (RREF)".into(),
        op_latex: r"\text{RREF}".into(),
        cells: mat_to_latex_grid(&aug),
        pivot_cell: None,
        active_row: None,
        swap_row: None,
    });

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Eliminasi Gauss-Jordan (OBE)".into(),
        summary_latex: summary_latex.clone(),
        visual: AlgebraVisualTrace::ObePivot {
            is_augmented: true,
            vars: sys.vars,
            frames,
            summary_latex,
            conclude_step,
        },
        steps,
    })
}

/// 6. Eliminasi Gauss-Jordan (OBE / RREF) untuk matriks tunggal (misal 2×2, 2×3, 3×3).
pub fn generate_matrix_rref_steps(val: &ExactValue) -> Result<MethodStepsOutput, MathError> {
    let ExactValue::Matrix(rows) = val else {
        return Err(MathError::InvalidStepInput(
            "Input bukan matriks".to_string(),
        ));
    };
    let m = rows.len();
    let n = rows[0].len();
    let mut mat: Vec<Vec<RBig>> = Vec::with_capacity(m);
    for row in rows {
        let mut rvec = Vec::with_capacity(n);
        for cell in row {
            match cell {
                ExactValue::Rational(r) => rvec.push(r.clone()),
                _ => {
                    return Err(MathError::InvalidStepInput(
                        "OBE eksak memerlukan elemen matriks berupa bilangan rasional".to_string(),
                    ));
                }
            }
        }
        mat.push(rvec);
    }

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Matriks awal".into(),
        left_latex: fmt_plain_matrix_latex(&mat),
        right_latex: fmt_plain_matrix_latex(&mat),
        sub_steps: Vec::new(),
    }];
    let mut frames = vec![ObeFrame {
        step_idx: 0,
        op_label: "Matriks awal".into(),
        op_latex: "A".into(),
        cells: mat_to_latex_grid(&mat),
        pivot_cell: None,
        active_row: None,
        swap_row: None,
    }];

    let mut pivot_row = 0usize;
    for col in 0..n {
        if pivot_row >= m {
            break;
        }
        let Some(found) = (pivot_row..m).find(|&r| !mat[r][col].is_zero()) else {
            continue;
        };
        if found != pivot_row {
            mat.swap(found, pivot_row);
            let step_idx = steps.len();
            let op_tex = format!(r"B_{{{}}} \leftrightarrow B_{{{}}}", pivot_row + 1, found + 1);
            let desc = format!(
                "Tukar baris $B_{{{}}}$ dengan $B_{{{}}}$",
                pivot_row + 1,
                found + 1
            );
            let mat_tex = fmt_plain_matrix_latex(&mat);
            let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
            steps.push(LinearStep {
                kind: LinearStepKind::MoveVariableTerm,
                description: desc.clone(),
                left_latex: step_tex.clone(),
                right_latex: step_tex,
                sub_steps: Vec::new(),
            });
            frames.push(ObeFrame {
                step_idx,
                op_label: desc,
                op_latex: op_tex,
                cells: mat_to_latex_grid(&mat),
                pivot_cell: Some((pivot_row, col)),
                active_row: Some(pivot_row),
                swap_row: Some(found),
            });
        }
        let piv = mat[pivot_row][col].clone();
        if piv != RBig::ONE {
            let before_row = mat[pivot_row].clone();
            for c in col..n {
                mat[pivot_row][c] = &mat[pivot_row][c] / &piv;
            }
            let scale_subs =
                build_row_scale_sub_steps(pivot_row + 1, &before_row, &piv, &mat[pivot_row]);
            let step_idx = steps.len();
            let op_tex = fmt_row_scale_op(pivot_row + 1, &piv);
            let desc = format!(
                "Bagi baris $B_{{{}}}$ dengan ${}$ agar pivot bernilai $1$",
                pivot_row + 1,
                fmt_rbig(&piv)
            );
            let mat_tex = fmt_plain_matrix_latex(&mat);
            let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
            steps.push(
                LinearStep::new(
                    LinearStepKind::DivideByCoefficient,
                    desc.clone(),
                    step_tex.clone(),
                    step_tex,
                )
                .with_sub_steps(scale_subs),
            );
            frames.push(ObeFrame {
                step_idx,
                op_label: desc,
                op_latex: op_tex,
                cells: mat_to_latex_grid(&mat),
                pivot_cell: Some((pivot_row, col)),
                active_row: Some(pivot_row),
                swap_row: None,
            });
        }
        for r in 0..m {
            if r != pivot_row && !mat[r][col].is_zero() {
                let factor = mat[r][col].clone();
                let before_row = mat[r].clone();
                let piv_row_snapshot = mat[pivot_row].clone();
                for c in col..n {
                    let sub = &factor * &mat[pivot_row][c];
                    mat[r][c] = &mat[r][c] - &sub;
                }
                let elim_subs = build_row_elim_sub_steps(
                    r + 1,
                    &before_row,
                    &piv_row_snapshot,
                    &factor,
                    &mat[r],
                );
                let op_tex = fmt_row_elim_op(r + 1, pivot_row + 1, &factor);
                let step_idx = steps.len();
                let desc = format!("Nolkan kolom ${}$ pada baris $B_{{{}}}$", col + 1, r + 1);
                let mat_tex = fmt_plain_matrix_latex(&mat);
                let step_tex = format!(r"{op_tex} \;\Longrightarrow\; {mat_tex}");
                steps.push(
                    LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        desc.clone(),
                        step_tex.clone(),
                        step_tex,
                    )
                    .with_sub_steps(elim_subs),
                );
                frames.push(ObeFrame {
                    step_idx,
                    op_label: desc,
                    op_latex: op_tex,
                    cells: mat_to_latex_grid(&mat),
                    pivot_cell: Some((pivot_row, col)),
                    active_row: Some(r),
                    swap_row: None,
                });
            }
        }
        pivot_row += 1;
    }

    let final_tex = fmt_plain_matrix_latex(&mat);
    let conclude_step = steps.len().saturating_sub(1);
    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Eliminasi Gauss-Jordan (RREF)".into(),
        summary_latex: final_tex.clone(),
        visual: AlgebraVisualTrace::ObePivot {
            is_augmented: false,
            vars: Vec::new(),
            frames,
            summary_latex: final_tex,
            conclude_step,
        },
        steps,
    })
}

/// 7. Isolates one target variable in a single 2-variable linear equation (e.g. `b` in terms of `n`).
pub fn generate_isolate_var_steps(
    eq_str: &str,
    target_var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Result<MethodStepsOutput, MathError> {
    let row = LinearEqRow::parse(eq_str, env)?;
    let target_coeff = row.coeff(target_var);
    if target_coeff.is_zero() {
        return Err(MathError::InvalidStepInput(format!(
            "Variabel `{target_var}` tidak ada dalam persamaan ini"
        )));
    }
    let vars: Vec<String> = row.coeffs.keys().cloned().collect();
    let coeffs_vec: Vec<RBig> = vars.iter().map(|v| row.coeff(v)).collect();

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Sederhanakan dan kumpulkan suku sejenis".into(),
        left_latex: fmt_linear_lhs_latex(&vars, &coeffs_vec),
        right_latex: fmt_rbig(&row.rhs),
        sub_steps: Vec::new(),
    }];

    // Move all other variables to RHS: target_coeff * target_var = rhs - sum(other_c * other_v)
    let mut other_vars = Vec::new();
    let mut other_rhs_coeffs = Vec::new();
    for (v, c) in &row.coeffs {
        if v != target_var {
            other_vars.push(v.clone());
            other_rhs_coeffs.push(-c.clone());
        }
    }

    let rhs_expr_tex = fmt_const_plus_linear(&row.rhs, &other_vars, &other_rhs_coeffs);
    steps.push(LinearStep {
        kind: LinearStepKind::MoveVariableTerm,
        description: format!("Pindahkan suku selain ${target_var}$ ke ruas kanan"),
        left_latex: fmt_linear_lhs_latex(&[target_var.to_string()], std::slice::from_ref(&target_coeff)),
        right_latex: rhs_expr_tex,
        sub_steps: Vec::new(),
    });

    let final_const = &row.rhs / &target_coeff;
    let final_coeffs: Vec<RBig> = other_rhs_coeffs.iter().map(|c| c / &target_coeff).collect();
    let final_rhs = fmt_const_plus_linear(&final_const, &other_vars, &final_coeffs);
    let summary = format!("{target_var} = {final_rhs}");

    if target_coeff != RBig::ONE {
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: format!("Bagi kedua ruas dengan ${}$", fmt_rbig(&target_coeff)),
            left_latex: target_var.to_string(),
            right_latex: final_rhs,
            sub_steps: Vec::new(),
        });
    }

    Ok(MethodStepsOutput::StepsList {
        method_title: format!("Nyatakan {target_var}"),
        summary_latex: summary,
        steps,
    })
}

fn fmt_const_plus_var(c: &RBig, coeff: &RBig, var: &str) -> String {
    fmt_const_plus_linear(c, &[var.to_string()], std::slice::from_ref(coeff))
}

fn fmt_const_plus_linear(c: &RBig, vars: &[String], coeffs: &[RBig]) -> String {
    let mut out = String::new();
    for (v, k) in vars.iter().zip(coeffs.iter()) {
        if k.is_zero() {
            continue;
        }
        let is_neg = *k < RBig::ZERO;
        let abs_k = k.clone().abs();
        let kt = if abs_k == RBig::ONE {
            String::new()
        } else {
            fmt_rbig(&abs_k)
        };
        if out.is_empty() {
            if is_neg {
                out.push('-');
            }
            out.push_str(&format!("{kt}{v}"));
        } else if is_neg {
            out.push_str(&format!(" - {kt}{v}"));
        } else {
            out.push_str(&format!(" + {kt}{v}"));
        }
    }
    if !c.is_zero() {
        let is_neg = *c < RBig::ZERO;
        let abs_c = fmt_rbig(&c.clone().abs());
        if out.is_empty() {
            if is_neg {
                out.push('-');
            }
            out.push_str(&abs_c);
        } else if is_neg {
            out.push_str(&format!(" - {abs_c}"));
        } else {
            out.push_str(&format!(" + {abs_c}"));
        }
    }
    if out.is_empty() {
        "0".to_string()
    } else {
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solves_spldv_with_elimination_substitution_mixed_cramer_and_gauss_jordan() {
        let env = BTreeMap::new();
        let src = "2x + y = 10 ; x - y = 2";
        assert!(is_system_str(src));

        let sol = solve_system_str(src, &env).unwrap();
        let SystemSolution::Unique(map) = sol else {
            panic!("expected unique SPLDV solution");
        };
        assert_eq!(map["x"], ExactValue::from_int(4));
        assert_eq!(map["y"], ExactValue::from_int(2));

        // All 5 methods must succeed and return exact summary `x = 4,\ y = 2`.
        for res in [
            generate_elimination_steps(src, &env).unwrap(),
            generate_substitution_steps(src, &env).unwrap(),
            generate_mixed_steps(src, &env).unwrap(),
            generate_cramer_steps(src, &env).unwrap(),
            generate_gauss_jordan_system_steps(src, &env).unwrap(),
        ] {
            let (summary_latex, steps) = match res {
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
            assert_eq!(summary_latex, r"x = 4,\ y = 2");
            assert!(steps.len() >= 3);
        }

        // Verify animated AlgebraVisualTrace variants for elimination, mixed, and substitution.
        assert!(matches!(
            generate_elimination_steps(src, &env).unwrap(),
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::SpldvElimination {
                    ref elim_op,
                    ref mult1_latex,
                    ref mult2_latex,
                    is_mixed: false,
                    ..
                },
                ..
            } if elim_op == "+" && mult1_latex == "1" && mult2_latex == "1"
        ));
        assert!(matches!(
            generate_mixed_steps("3x + 2y = 12 ; x + 4y = 14", &env).unwrap(),
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::SpldvElimination {
                    ref mult1_latex,
                    ref mult2_latex,
                    is_mixed: true,
                    ..
                },
                ..
            } if mult1_latex == "2" && mult2_latex == "1"
        ));
        assert!(matches!(
            generate_substitution_steps(src, &env).unwrap(),
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::SpldvSubstitution {
                    ref u_val_latex,
                    ref v_val_latex,
                    ..
                },
                ..
            } if u_val_latex == "4" && v_val_latex == "2"
        ));
    }

    #[test]
    fn solves_spltv_3x3_and_handles_singular_systems_cleanly() {
        let env = BTreeMap::new();
        // x + y + z = 6; 2x - y + z = 3; x + 2y - z = 2  =>  x = 1, y = 2, z = 3
        let src = "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2";
        let sol = solve_system_str(src, &env).unwrap();
        let SystemSolution::Unique(map) = sol else {
            panic!("expected unique SPLTV solution");
        };
        assert_eq!(map["x"], ExactValue::from_int(1));
        assert_eq!(map["y"], ExactValue::from_int(2));
        assert_eq!(map["z"], ExactValue::from_int(3));

        assert!(generate_cramer_steps(src, &env).is_ok());
        assert!(generate_gauss_jordan_system_steps(src, &env).is_ok());

        // Parallel / inconsistent system.
        assert_eq!(
            solve_system_str("x + y = 2 ; x + y = 5", &env).unwrap(),
            SystemSolution::NoSolution
        );
        // Dependent / infinite solutions system.
        assert_eq!(
            solve_system_str("x + y = 2 ; 2x + 2y = 4", &env).unwrap(),
            SystemSolution::InfiniteSolutions
        );
    }

    #[test]
    fn cancels_zero_coeff_vars_and_isolates_two_var_relation() {
        let env = BTreeMap::new();
        // From user's screenshot: 2*3*9*3*n = 90 + n - n + 29 + 900 + b  =>  162n - b = 1019  =>  b = 162n - 1019
        let eq = "2*3*9*3*n = 90 + n - n + 29 + 900 + b";
        let out = generate_isolate_var_steps(eq, "b", &env).unwrap();
        let MethodStepsOutput::StepsList { summary_latex, .. } = out else {
            panic!("expected StepsList");
        };
        assert_eq!(summary_latex, "b = 162n - 1019");
    }

    #[test]
    fn gauss_jordan_wraps_inline_latex_simplifies_reciprocal_and_uses_transform_arrow() {
        let env = BTreeMap::new();
        // [[2, 1, 3], [4, 2, 1], [1, 3, 2]] produces a 5/2 pivot on row 2 after swap/elimination
        let mat_val = parse_expr(r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}")
            .unwrap()
            .eval(&env)
            .unwrap();
        let out = generate_matrix_rref_steps(&mat_val).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps, .. } = out else {
            panic!("expected AlgebraVisual for RREF");
        };

        // 1. Every `\frac` in description must sit inside `$...$` (never leaked raw LaTeX)
        for st in &steps {
            if st.description.contains(r"\frac") {
                let mut inside_math = false;
                let bytes = st.description.as_bytes();
                let mut i = 0;
                while i < bytes.len() {
                    if bytes[i] == b'$' {
                        inside_math = !inside_math;
                    } else if st.description[i..].starts_with(r"\frac") {
                        assert!(
                            inside_math,
                            "raw \\frac outside $...$ in description: {}",
                            st.description
                        );
                    }
                    i += 1;
                }
            }
            // 2. Never produce nested reciprocal `\frac{1}{\frac{...}}`
            assert!(
                !st.left_latex.contains(r"\frac{1}{\frac"),
                "nested reciprocal fraction in step: {}",
                st.left_latex
            );
            // 3. Row operations must use `\Longrightarrow` instead of `left_latex != right_latex` (`=`)
            if st.left_latex.contains(r"\leftrightarrow") || st.left_latex.contains(r"\leftarrow") {
                assert_eq!(
                    st.left_latex, st.right_latex,
                    "row-op step must not join op and matrix with `=`: {st:?}"
                );
                assert!(
                    st.left_latex.contains(r"\Longrightarrow"),
                    "row-op step must use \\Longrightarrow: {}",
                    st.left_latex
                );
            }
        }

        // Verify a 5/2 pivot specifically produces `\frac{2}{5} B_{...}`
        assert!(
            steps.iter().any(|s| s.left_latex.contains(r"\frac{2}{5} B_")),
            "expected exact reciprocal \\frac{{2}}{{5}} B_i in RREF steps: {steps:?}"
        );
    }

    #[test]
    fn wave2_system_sub_steps_cover_elimination_cramer_and_obe_column_cap() {
        let env = BTreeMap::new();
        let assert_flat_bounded = |steps: &[LinearStep], max_sub: usize, ctx: &str| {
            for st in steps {
                assert!(
                    st.sub_steps.len() <= max_sub,
                    "{ctx}: expected <= {max_sub} sub_steps, got {}",
                    st.sub_steps.len()
                );
                for sub in &st.sub_steps {
                    assert!(sub.sub_steps.is_empty(), "{ctx}: sub_steps must be 1-level flat");
                    assert_eq!(
                        sub.description.matches('$').count() % 2,
                        0,
                        "{ctx}: unbalanced $ in sub desc: {}",
                        sub.description
                    );
                }
            }
        };

        // 1. SPLDV Elimination
        let out_elim = generate_elimination_steps("2x + 3y = 13 ; x - y = 1", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: elim_steps, .. } = out_elim else {
            panic!("expected AlgebraVisual for elimination");
        };
        assert_flat_bounded(&elim_steps, 8, "elimination");
        assert!(
            !elim_steps[1].sub_steps.is_empty() && !elim_steps[3].sub_steps.is_empty(),
            "both elimination steps must expose scaled-equation sub_steps: {elim_steps:?}"
        );
        assert!(
            elim_steps[1].sub_steps.iter().any(|s| s.left_latex.contains("3x - 3y = 3")),
            "expected scaled eq2 `3x - 3y = 3` in elimination sub_steps: {:?}",
            elim_steps[1].sub_steps
        );

        // 2. SPLDV/SPLTV Cramer (both 2x2 ad-bc and 3x3 Sarrus)
        let out_cram2 = generate_cramer_steps("2x + y = 10 ; x - y = 2", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: c2_steps, .. } = out_cram2 else {
            panic!("expected AlgebraVisual for Cramer 2x2");
        };
        assert_flat_bounded(&c2_steps, 8, "cramer2");
        assert!(
            c2_steps[0].sub_steps.iter().any(|s| s.left_latex.contains(r"\cdot")),
            "Cramer 2x2 D step must show ad - bc sub_steps: {:?}",
            c2_steps[0].sub_steps
        );

        let out_cram3 =
            generate_cramer_steps("x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: c3_steps, .. } = out_cram3 else {
            panic!("expected AlgebraVisual for Cramer 3x3");
        };
        assert_flat_bounded(&c3_steps, 8, "cramer3");
        assert!(
            c3_steps[0].sub_steps.iter().any(|s| s.left_latex.contains("S_+"))
                && c3_steps[0].sub_steps.iter().any(|s| s.left_latex.contains("S_-")),
            "Cramer 3x3 D step must show S_+ and S_- in sub_steps: {:?}",
            c3_steps[0].sub_steps
        );

        // 3. Gauss-Jordan OBE column-by-column sub_steps capped at <= 6 columns
        let mat_val = parse_expr(r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}")
            .unwrap()
            .eval(&env)
            .unwrap();
        let out_obe = generate_matrix_rref_steps(&mat_val).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: obe_steps, .. } = out_obe else {
            panic!("expected AlgebraVisual for RREF");
        };
        assert_flat_bounded(&obe_steps, 6, "rref_obe");
        assert!(
            obe_steps.iter().any(|s| s.sub_steps.len() == 3),
            "3-column RREF row operations must expose 3 per-column sub_steps: {obe_steps:?}"
        );

        // Verify 6x6 augmented system (7 columns total) still caps OBE sub_steps at <= 6
        let sys6 = "p + q = 3 ; q + r = 5 ; r + s = 7 ; s + t = 9 ; t + u = 11 ; 2p + u = 8";
        let out_obe6 = generate_gauss_jordan_system_steps(sys6, &env).unwrap();
        let MethodStepsOutput::AlgebraVisual { steps: obe6_steps, .. } = out_obe6 else {
            panic!("expected AlgebraVisual for 6x6 OBE");
        };
        assert_flat_bounded(&obe6_steps, 6, "obe_6x6_cap");
        assert!(obe6_steps.iter().any(|s| !s.sub_steps.is_empty()));
    }

    #[test]
    fn wave4_spldv_substitution_attaches_isolation_expansion_and_backsub_sub_steps() {
        let env = BTreeMap::new();
        let out = generate_substitution_steps("2x + 3y = 12 ; x - y = 1", &env).unwrap();
        let MethodStepsOutput::AlgebraVisual {
            summary_latex,
            steps,
            ..
        } = out
        else {
            panic!("expected AlgebraVisual for SPLDV substitution");
        };
        assert!(summary_latex.contains("3") && summary_latex.contains("2"));
        for st in &steps {
            assert_eq!(st.description.matches('$').count() % 2, 0, "unbalanced `$`: {}", st.description);
            assert!(st.sub_steps.len() <= 8, "sub_steps exceed cap: {}", st.sub_steps.len());
            for sub in &st.sub_steps {
                assert!(sub.sub_steps.is_empty(), "sub_steps must stay 1-level flat");
                assert_eq!(sub.description.matches('$').count() % 2, 0);
            }
        }
        // Step 1: isolation x = 1 + y has sub_steps
        assert!(steps[1].sub_steps.len() >= 2, "isolation step needs sub_steps: {:?}", steps[1].sub_steps);
        // Step 3: simplify like terms for y has distribution + combine + move constant sub_steps
        assert!(
            steps[3].sub_steps.len() >= 2,
            "expansion/combine step needs sub_steps: {:?}",
            steps[3].sub_steps
        );
        // Step 5: back-substitution for x has raw substitution + eval sub_steps
        assert_eq!(
            steps[5].sub_steps.len(),
            2,
            "back-substitution step needs 2 sub_steps: {:?}",
            steps[5].sub_steps
        );
    }
}
