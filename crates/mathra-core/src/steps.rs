use std::collections::{BTreeMap, HashMap};

use dashu::base::{DivRem, Sign, UnsignedAbs};
use dashu::integer::{IBig, UBig};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::expr::{BinaryOp, Expr};

/// A single structured subtraction step in Indonesian long division (*porogapit*).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PorogapitStep {
    /// Zero-based sequential step number.
    pub index: usize,
    /// Visual column index aligned to the dividend (and decimal extension) digits.
    pub digit_column: usize,
    /// Digit brought down for this step (`None` for the initial prefix chunk).
    pub brought_down_digit: Option<u8>,
    /// `true` once the division has crossed the decimal point.
    pub is_decimal_step: bool,
    /// Current working partial dividend before subtracting `product`.
    pub working_value: String,
    /// Quotient digit produced by this step (`0..=9`).
    pub quotient_digit: u8,
    /// `quotient_digit * divisor`.
    pub product: String,
    /// Remainder after `working_value - product`.
    pub remainder: String,
}

/// Complete structured trace for visual *porogapit* rendering (SVG/grid).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PorogapitTrace {
    pub dividend: String,
    pub divisor: String,
    pub is_negative: bool,
    pub integer_quotient: String,
    pub decimal_digits: String,
    pub remainder: String,
    /// Zero-based index into `decimal_digits` where a repeating decimal cycle starts, if detected.
    pub repeating_start: Option<usize>,
    pub steps: Vec<PorogapitStep>,
}

impl PorogapitTrace {
    /// Formats the final quotient string (e.g. `"-12.5"`, `"0.(3)"`, `"42"`).
    #[must_use]
    pub fn formatted_quotient(&self) -> String {
        let sign = if self.is_negative
            && !(self.integer_quotient == "0" && self.decimal_digits.is_empty())
        {
            "-"
        } else {
            ""
        };
        if self.decimal_digits.is_empty() {
            format!("{sign}{}", self.integer_quotient)
        } else if let Some(rep_idx) = self.repeating_start {
            let (non_rep, rep) = self.decimal_digits.split_at(rep_idx);
            format!("{sign}{}.{non_rep}({rep})", self.integer_quotient)
        } else {
            format!("{sign}{}.{}", self.integer_quotient, self.decimal_digits)
        }
    }
}

/// Maximum decimal digits allowed for visual step-by-step porogapit rendering.
const MAX_POROGAPIT_DIGITS: usize = 1_000;

/// Maximum decimal places allowed for visual porogapit expansion.
const MAX_POROGAPIT_DECIMALS: usize = 200;

/// Generates a structured *porogapit* (long division) trace for arbitrary-size integers.
///
/// - `max_decimal_places == 0` performs integer division with remainder.
/// - `max_decimal_places > 0` continues past the decimal point up to the requested limit
///   or until the remainder becomes zero or enters a repeating cycle.
pub fn generate_porogapit(
    dividend: &IBig,
    divisor: &IBig,
    max_decimal_places: usize,
) -> Result<PorogapitTrace, MathError> {
    if divisor.is_zero() {
        return Err(MathError::DivisionByZero);
    }
    if max_decimal_places > MAX_POROGAPIT_DECIMALS {
        return Err(MathError::ResourceLimitExceeded(format!(
            "decimal places exceed maximum ({MAX_POROGAPIT_DECIMALS})"
        )));
    }

    let is_negative = !dividend.is_zero()
        && ((dividend.sign() == Sign::Negative) ^ (divisor.sign() == Sign::Negative));

    let abs_dividend: UBig = dividend.unsigned_abs();
    let abs_divisor: UBig = divisor.unsigned_abs();
    let dividend_str = abs_dividend.to_string();
    if dividend_str.len() > MAX_POROGAPIT_DIGITS {
        return Err(MathError::ResourceLimitExceeded(format!(
            "dividend exceeds maximum porogapit digits ({MAX_POROGAPIT_DIGITS})"
        )));
    }

    if abs_dividend.is_zero() {
        return Ok(PorogapitTrace {
            dividend: dividend.to_string(),
            divisor: divisor.to_string(),
            is_negative: false,
            integer_quotient: "0".to_string(),
            decimal_digits: String::new(),
            remainder: "0".to_string(),
            repeating_start: None,
            steps: vec![PorogapitStep {
                index: 0,
                digit_column: 0,
                brought_down_digit: None,
                is_decimal_step: false,
                working_value: "0".to_string(),
                quotient_digit: 0,
                product: "0".to_string(),
                remainder: "0".to_string(),
            }],
        });
    }

    let digits: Vec<u8> = dividend_str.bytes().map(|b| b - b'0').collect();
    let mut steps = Vec::new();
    let mut int_quotient = String::new();
    let mut current = UBig::ZERO;
    let mut started = false;

    for (col, &digit) in digits.iter().enumerate() {
        current = &current * 10u8 + UBig::from(digit);

        if !started && current < abs_divisor {
            continue;
        }

        let (q_big, rem) = (&current).div_rem(&abs_divisor);
        let q_digit = u8::try_from(&q_big)
            .map_err(|_| MathError::InvalidStepInput("quotient digit out of range".to_string()))?;
        let product = &abs_divisor * UBig::from(q_digit);

        let brought_down = if started { Some(digit) } else { None };
        started = true;

        int_quotient.push((b'0' + q_digit) as char);
        steps.push(PorogapitStep {
            index: steps.len(),
            digit_column: col,
            brought_down_digit: brought_down,
            is_decimal_step: false,
            working_value: current.to_string(),
            quotient_digit: q_digit,
            product: product.to_string(),
            remainder: rem.to_string(),
        });
        current = rem;
    }

    if int_quotient.is_empty() {
        int_quotient.push('0');
        // Record the single integer-part step when dividend < divisor and no decimals requested.
        if max_decimal_places == 0 {
            steps.push(PorogapitStep {
                index: 0,
                digit_column: digits.len().saturating_sub(1),
                brought_down_digit: None,
                is_decimal_step: false,
                working_value: current.to_string(),
                quotient_digit: 0,
                product: "0".to_string(),
                remainder: current.to_string(),
            });
        }
    }

    let mut decimal_digits = String::new();
    let mut repeating_start = None;
    let mut seen_remainders: HashMap<UBig, usize> = HashMap::new();

    if max_decimal_places > 0 && !current.is_zero() {
        for dec_idx in 0..max_decimal_places {
            if current.is_zero() {
                break;
            }
            if let Some(&cycle_pos) = seen_remainders.get(&current) {
                repeating_start = Some(cycle_pos);
                break;
            }
            seen_remainders.insert(current.clone(), dec_idx);

            let working = &current * 10u8;
            let (q_big, rem) = (&working).div_rem(&abs_divisor);
            let q_digit = u8::try_from(&q_big).map_err(|_| {
                MathError::InvalidStepInput("decimal quotient digit out of range".to_string())
            })?;
            let product = &abs_divisor * UBig::from(q_digit);

            decimal_digits.push((b'0' + q_digit) as char);
            steps.push(PorogapitStep {
                index: steps.len(),
                digit_column: digits.len() + dec_idx,
                brought_down_digit: Some(0),
                is_decimal_step: true,
                working_value: working.to_string(),
                quotient_digit: q_digit,
                product: product.to_string(),
                remainder: rem.to_string(),
            });
            current = rem;
        }
    }

    Ok(PorogapitTrace {
        dividend: dividend.to_string(),
        divisor: divisor.to_string(),
        is_negative,
        integer_quotient: int_quotient,
        decimal_digits,
        remainder: current.to_string(),
        repeating_start,
        steps,
    })
}

/// One partial row of column multiplication (*perkalian bersusun*).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PartialProduct {
    /// Multiplier digit from right to left (`0..=9`).
    pub multiplier_digit: u8,
    /// Number of decimal places this row is shifted left.
    pub shift: usize,
    /// Unshifted product `|multiplicand| * multiplier_digit`.
    pub value: String,
    /// Carry digits generated from right to left while multiplying each digit.
    pub carries: Vec<u8>,
}

/// Structured trace for visual *perkalian bersusun* (column multiplication).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ColumnMulTrace {
    pub multiplicand: String,
    pub multiplier: String,
    pub is_negative: bool,
    pub partial_products: Vec<PartialProduct>,
    pub final_product: String,
}

/// Generates a structured *perkalian bersusun* (column multiplication) trace.
#[must_use]
pub fn generate_column_multiplication(multiplicand: &IBig, multiplier: &IBig) -> ColumnMulTrace {
    let abs_a = multiplicand.unsigned_abs();
    let abs_b = multiplier.unsigned_abs();
    let final_prod = multiplicand * multiplier;
    let is_negative = final_prod.sign() == Sign::Negative;

    let a_digits: Vec<u8> = abs_a.to_string().bytes().map(|b| b - b'0').collect();
    let b_digits: Vec<u8> = abs_b.to_string().bytes().map(|b| b - b'0').collect();

    let mut partial_products = Vec::with_capacity(b_digits.len());
    for (shift, &b_digit) in b_digits.iter().rev().enumerate() {
        let mut carries = Vec::with_capacity(a_digits.len());
        let mut carry: u8 = 0;
        for &a_digit in a_digits.iter().rev() {
            let prod = a_digit * b_digit + carry;
            carry = prod / 10;
            carries.push(carry);
        }
        let row_val = &abs_a * UBig::from(b_digit);
        partial_products.push(PartialProduct {
            multiplier_digit: b_digit,
            shift,
            value: row_val.to_string(),
            carries,
        });
    }

    ColumnMulTrace {
        multiplicand: multiplicand.to_string(),
        multiplier: multiplier.to_string(),
        is_negative,
        partial_products,
        final_product: final_prod.to_string(),
    }
}

/// Classification of a single algebraic rewriting step in a linear equation.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum LinearStepKind {
    Initial,
    MoveVariableTerm,
    MoveConstantTerm,
    CombineLikeTerms,
    DivideByCoefficient,
    Conclude,
}

/// One structured step for solving `ax + b = cx + d` (and general step-by-step explanations).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LinearStep {
    pub kind: LinearStepKind,
    pub description: String,
    pub left_latex: String,
    pub right_latex: String,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub sub_steps: Vec<LinearStep>,
}

impl LinearStep {
    #[must_use]
    pub fn new(
        kind: LinearStepKind,
        description: impl Into<String>,
        left_latex: impl Into<String>,
        right_latex: impl Into<String>,
    ) -> Self {
        Self {
            kind,
            description: description.into(),
            left_latex: left_latex.into(),
            right_latex: right_latex.into(),
            sub_steps: Vec::new(),
        }
    }

    #[must_use]
    pub fn with_sub_steps(mut self, sub_steps: Vec<LinearStep>) -> Self {
        self.sub_steps = sub_steps;
        self
    }
}

/// Exact outcome of solving a linear equation `ax + b = cx + d`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum LinearSolution {
    Unique(ExactValue),
    NoSolution,
    InfiniteSolutions,
}

/// Complete step-by-step trace for solving `ax + b = cx + d` via *pindah ruas* (transposition).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LinearEquationTrace {
    pub variable: String,
    pub steps: Vec<LinearStep>,
    pub solution: LinearSolution,
}

/// Solves `a*x + b = c*x + d` using exact `RBig` arithmetic and emits structured *pindah ruas* steps.
#[must_use]
pub fn solve_linear_equation(
    var: &str,
    a: &RBig,
    b: &RBig,
    c: &RBig,
    d: &RBig,
) -> LinearEquationTrace {
    solve_linear_equation_with_raw(var, a, b, c, d, None, None, &BTreeMap::new())
}

/// Solves a linear equation while preserving the user's raw LHS/RHS on Step 1, inserting an
/// explicit simplification step with `Dari mana?` (`sub_steps`) when needed, and applying the
/// symmetry shortcut when the variable is isolated on the right side (`const = ax + d`, `a > 0`).
#[must_use]
#[allow(clippy::too_many_arguments)]
pub fn solve_linear_equation_with_raw(
    var: &str,
    a: &RBig,
    b: &RBig,
    c: &RBig,
    d: &RBig,
    raw_lhs: Option<&Expr>,
    raw_rhs: Option<&Expr>,
    env: &BTreeMap<String, ExactValue>,
) -> LinearEquationTrace {
    let mut steps = Vec::new();
    let canon_lhs = format_linear_side(a, b, var);
    let canon_rhs = format_linear_side(c, d, var);
    let init_lhs = raw_lhs
        .map(Expr::to_latex)
        .unwrap_or_else(|| canon_lhs.clone());
    let init_rhs = raw_rhs
        .map(Expr::to_latex)
        .unwrap_or_else(|| canon_rhs.clone());

    steps.push(LinearStep {
        kind: LinearStepKind::Initial,
        description: "Persamaan awal".to_string(),
        left_latex: init_lhs.clone(),
        right_latex: init_rhs.clone(),
        sub_steps: Vec::new(),
    });

    let strip_ws = |s: &str| s.chars().filter(|ch| !ch.is_whitespace()).collect::<String>();
    let lhs_changed = raw_lhs.is_some() && strip_ws(&init_lhs) != strip_ws(&canon_lhs);
    let rhs_changed = raw_rhs.is_some() && strip_ws(&init_rhs) != strip_ws(&canon_rhs);
    if lhs_changed || rhs_changed {
        let mut simp_subs = Vec::new();
        if lhs_changed && let Some(expr) = raw_lhs {
            simp_subs.extend(build_side_simplify_substeps(
                expr,
                "ruas kiri",
                var,
                &canon_lhs,
                env,
            ));
        }
        if rhs_changed && let Some(expr) = raw_rhs {
            simp_subs.extend(build_side_simplify_substeps(
                expr,
                "ruas kanan",
                var,
                &canon_rhs,
                env,
            ));
        }
        let desc = match (lhs_changed, rhs_changed) {
            (true, true) => "Sederhanakan ruas kiri dan ruas kanan terlebih dulu",
            (true, false) => "Sederhanakan ruas kiri terlebih dulu",
            (false, true) => "Sederhanakan ruas kanan terlebih dulu",
            (false, false) => unreachable!(),
        };
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                desc,
                canon_lhs.clone(),
                canon_rhs.clone(),
            )
            .with_sub_steps(simp_subs),
        );
    }

    // Symmetry shortcut when LHS has no variable and RHS has positive variable coefficient
    // (e.g. `1711 = x` -> `x = 1711`, `12 = 3x` -> `3x = 12`, `75 = 3x + 15` -> `3x + 15 = 75`).
    let (eff_a, eff_b, eff_c, eff_d) = if a.is_zero() && *c > RBig::ZERO {
        if *c == RBig::ONE && d.is_zero() {
            let x_val = ExactValue::Rational(b.clone());
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Tukar ruas kiri dan kanan (sifat simetri)".to_string(),
                left_latex: var.to_string(),
                right_latex: x_val.to_latex(),
                sub_steps: Vec::new(),
            });
            return LinearEquationTrace {
                variable: var.to_string(),
                steps,
                solution: LinearSolution::Unique(x_val),
            };
        }
        steps.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Tukar ruas kiri dan kanan (sifat simetri)",
            canon_rhs,
            canon_lhs,
        ));
        (c.clone(), d.clone(), RBig::ZERO, b.clone())
    } else {
        (a.clone(), b.clone(), c.clone(), d.clone())
    };

    // Move variable term `eff_c * x` from RHS to LHS (if `eff_c != 0`).
    if !eff_c.is_zero() {
        let lhs = format_linear_with_extra_var(&eff_a, &(-eff_c.clone()), &eff_b, var);
        let rhs = ExactValue::Rational(eff_d.clone()).to_latex();
        steps.push(LinearStep {
            kind: LinearStepKind::MoveVariableTerm,
            description: format!("Pindah ruas suku variabel ${var}$ ke sisi kiri"),
            left_latex: lhs,
            right_latex: rhs,
            sub_steps: Vec::new(),
        });
    }

    let coeff = &eff_a - &eff_c;

    // Move constant term `eff_b` from LHS to RHS (if `eff_b != 0`).
    if !eff_b.is_zero() {
        let lhs = format_var_term(&coeff, var);
        let rhs = format_const_sum(&eff_d, &(-eff_b.clone()));
        steps.push(LinearStep {
            kind: LinearStepKind::MoveConstantTerm,
            description: "Pindah ruas konstanta ke sisi kanan".to_string(),
            left_latex: lhs,
            right_latex: rhs,
            sub_steps: Vec::new(),
        });
    }

    let rhs_val = &eff_d - &eff_b;

    if !eff_c.is_zero() || !eff_b.is_zero() {
        let mut combine_subs = Vec::new();
        if !eff_c.is_zero() {
            let var_lhs = format_linear_with_extra_var(&eff_a, &(-eff_c.clone()), &RBig::ZERO, var);
            combine_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                format!("Gabungkan koefisien suku ${var}$ di ruas kiri"),
                var_lhs,
                format_var_term(&coeff, var),
            ));
        }
        if !eff_b.is_zero() {
            let const_expr = format_const_sum(&eff_d, &(-eff_b.clone()));
            combine_subs.push(LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Hitung konstanta di ruas kanan",
                const_expr,
                ExactValue::Rational(rhs_val.clone()).to_latex(),
            ));
        }
        steps.push(
            LinearStep::new(
                LinearStepKind::CombineLikeTerms,
                "Sederhanakan suku-suku sejenis",
                format_var_term(&coeff, var),
                ExactValue::Rational(rhs_val.clone()).to_latex(),
            )
            .with_sub_steps(combine_subs),
        );
    }

    if coeff.is_zero() {
        let solution = if rhs_val.is_zero() {
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kedua ruas selalu sama (identitas): solusi tak hingga".to_string(),
                left_latex: "0".to_string(),
                right_latex: "0".to_string(),
                sub_steps: Vec::new(),
            });
            LinearSolution::InfiniteSolutions
        } else {
            steps.push(LinearStep {
                kind: LinearStepKind::Conclude,
                description: "Kontradiksi: tidak ada solusi real".to_string(),
                left_latex: "0".to_string(),
                right_latex: ExactValue::Rational(rhs_val).to_latex(),
                sub_steps: Vec::new(),
            });
            LinearSolution::NoSolution
        };
        return LinearEquationTrace {
            variable: var.to_string(),
            steps,
            solution,
        };
    }

    let x_val = ExactValue::Rational(&rhs_val / &coeff);
    if coeff != RBig::ONE {
        let coeff_latex = ExactValue::Rational(coeff.clone()).to_latex();
        let rhs_latex = ExactValue::Rational(rhs_val.clone()).to_latex();
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: format!("Bagi kedua ruas dengan ${coeff_latex}$"),
            left_latex: var.to_string(),
            right_latex: format!("\\frac{{{rhs_latex}}}{{{coeff_latex}}}"),
            sub_steps: Vec::new(),
        });
    }

    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Hasil akhir eksak".to_string(),
        left_latex: var.to_string(),
        right_latex: x_val.to_latex(),
        sub_steps: Vec::new(),
    });

    LinearEquationTrace {
        variable: var.to_string(),
        steps,
        solution: LinearSolution::Unique(x_val),
    }
}

fn nonneg_small_int(expr: &Expr) -> Option<i64> {
    match expr {
        Expr::Literal(ExactValue::Rational(r)) if r.denominator().is_one() && *r >= RBig::ZERO => {
            r.numerator().to_string().parse::<i64>().ok()
        }
        _ => None,
    }
}

fn place_value_label(place: i64) -> &'static str {
    match place {
        1 => "satuan",
        10 => "puluhan",
        100 => "ratusan",
        1_000 => "ribuan",
        10_000 => "puluh ribuan",
        100_000 => "ratus ribuan",
        _ => "nilai tempat",
    }
}

fn decompose_place_values(mut n: i64) -> Vec<(i64, i64)> {
    let mut parts = Vec::new();
    let mut place = 1i64;
    while n > 0 && place <= 1_000_000 {
        let digit = n % 10;
        if digit > 0 {
            parts.push((digit * place, place));
        }
        n /= 10;
        place = place.saturating_mul(10);
    }
    parts.reverse();
    parts
}

fn build_side_simplify_substeps(
    raw_expr: &Expr,
    side_label: &str,
    var: &str,
    canon_latex: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Vec<LinearStep> {
    let mut subs = Vec::new();

    // 1. Place-value breakdown for direct multi-digit integer subtraction/addition (e.g. `8665 - 6954`).
    if let Expr::Binary {
        op: BinaryOp::Sub | BinaryOp::Add,
        left,
        right,
    } = raw_expr
        && let (Some(lv), Some(rv)) = (nonneg_small_int(left), nonneg_small_int(right))
        && (10..=999_999).contains(&rv)
        && lv <= 9_999_999
    {
        let is_sub = matches!(raw_expr, Expr::Binary { op: BinaryOp::Sub, .. });
        if !is_sub || lv >= rv {
            let chunks = decompose_place_values(rv);
            if chunks.len() >= 2 && chunks.len() <= 6 {
                let mut cur = lv;
                for (chunk, place) in chunks {
                    let next = if is_sub { cur - chunk } else { cur + chunk };
                    let verb = if is_sub { "Kurangi" } else { "Tambahkan" };
                    let op_sym = if is_sub { "-" } else { "+" };
                    subs.push(LinearStep::new(
                        LinearStepKind::CombineLikeTerms,
                        format!("{verb} {} (${chunk}$)", place_value_label(place)),
                        format!("{cur} {op_sym} {chunk}"),
                        next.to_string(),
                    ));
                    cur = next;
                }
                return subs;
            }
        }
    }

    // 2. If side contains a distributive product `k * (inner)` with `var`, expand it explicitly first.
    let mut expanded_hints = Vec::new();
    collect_distributive_hints(raw_expr, var, env, &mut expanded_hints);
    for (orig_tex, exp_tex) in expanded_hints.into_iter().take(2) {
        subs.push(LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Buka tanda kurung dengan mengalikan ke dalam",
            orig_tex,
            exp_tex,
        ));
    }

    // 3. Summary simplification line for this side.
    let raw_tex = raw_expr.to_latex();
    let desc = if raw_expr.referenced_vars().contains(var) {
        format!("Gabungkan suku sejenis di {side_label}")
    } else {
        format!("Hitung operasi bilangan di {side_label}")
    };
    subs.push(LinearStep::new(
        LinearStepKind::CombineLikeTerms,
        desc,
        raw_tex,
        canon_latex.to_string(),
    ));
    subs
}

fn collect_distributive_hints(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
    out: &mut Vec<(String, String)>,
) {
    match expr {
        Expr::Binary {
            op: BinaryOp::Mul,
            left,
            right,
        } => {
            let is_add_sub = |e: &Expr| {
                matches!(
                    e,
                    Expr::Binary {
                        op: BinaryOp::Add | BinaryOp::Sub,
                        ..
                    }
                )
            };
            if !left.referenced_vars().contains(var) && is_add_sub(right) {
                if let Some((a, b)) = eval_affine_pair(expr, var, env) {
                    let orig = expr.to_latex();
                    let exp = format_linear_side(&a, &b, var);
                    if orig != exp {
                        out.push((orig, exp));
                    }
                    return;
                }
            }
            if !right.referenced_vars().contains(var) && is_add_sub(left) {
                if let Some((a, b)) = eval_affine_pair(expr, var, env) {
                    let orig = expr.to_latex();
                    let exp = format_linear_side(&a, &b, var);
                    if orig != exp {
                        out.push((orig, exp));
                    }
                    return;
                }
            }
            collect_distributive_hints(left, var, env, out);
            collect_distributive_hints(right, var, env, out);
        }
        Expr::Binary { left, right, .. } => {
            collect_distributive_hints(left, var, env, out);
            collect_distributive_hints(right, var, env, out);
        }
        Expr::Unary { expr: inner, .. } => collect_distributive_hints(inner, var, env, out),
        _ => {}
    }
}

fn eval_affine_pair(
    expr: &Expr,
    var: &str,
    env: &BTreeMap<String, ExactValue>,
) -> Option<(RBig, RBig)> {
    let mut e0 = env.clone();
    e0.insert(var.to_string(), ExactValue::zero());
    let mut e1 = env.clone();
    e1.insert(var.to_string(), ExactValue::one());
    let (ExactValue::Rational(y0), ExactValue::Rational(y1)) =
        (expr.eval(&e0).ok()?, expr.eval(&e1).ok()?)
    else {
        return None;
    };
    let slope = &y1 - &y0;
    let mut e2 = env.clone();
    e2.insert(var.to_string(), ExactValue::from_int(2));
    let ExactValue::Rational(y2) = expr.eval(&e2).ok()? else {
        return None;
    };
    if &y2 - &y1 == slope {
        Some((slope, y0))
    } else {
        None
    }
}

fn format_var_term(coeff: &RBig, var: &str) -> String {
    if coeff.is_zero() {
        "0".to_string()
    } else if *coeff == RBig::ONE {
        var.to_string()
    } else if *coeff == RBig::NEG_ONE {
        format!("-{var}")
    } else {
        format!("{}{var}", ExactValue::Rational(coeff.clone()).to_latex())
    }
}

fn format_linear_side(coeff: &RBig, constant: &RBig, var: &str) -> String {
    if coeff.is_zero() {
        return ExactValue::Rational(constant.clone()).to_latex();
    }
    let v_part = format_var_term(coeff, var);
    if constant.is_zero() {
        v_part
    } else if *constant < RBig::ZERO {
        format!("{v_part} - {}", ExactValue::Rational(-constant).to_latex())
    } else {
        format!(
            "{v_part} + {}",
            ExactValue::Rational(constant.clone()).to_latex()
        )
    }
}

fn format_linear_with_extra_var(a: &RBig, neg_c: &RBig, b: &RBig, var: &str) -> String {
    let mut out = format_var_term(a, var);
    if *neg_c < RBig::ZERO {
        out.push_str(&format!(" - {}", format_var_term(&(-neg_c), var)));
    } else {
        out.push_str(&format!(" + {}", format_var_term(neg_c, var)));
    }
    if !b.is_zero() {
        if *b < RBig::ZERO {
            out.push_str(&format!(" - {}", ExactValue::Rational(-b).to_latex()));
        } else {
            out.push_str(&format!(" + {}", ExactValue::Rational(b.clone()).to_latex()));
        }
    }
    out
}

fn format_const_sum(d: &RBig, neg_b: &RBig) -> String {
    let d_str = ExactValue::Rational(d.clone()).to_latex();
    if *neg_b < RBig::ZERO {
        format!("{d_str} - {}", ExactValue::Rational(-neg_b).to_latex())
    } else {
        format!(
            "{d_str} + {}",
            ExactValue::Rational(neg_b.clone()).to_latex()
        )
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn porogapit_exact_division() {
        let trace = generate_porogapit(&IBig::from(125), &IBig::from(5), 0).unwrap();
        assert_eq!(trace.integer_quotient, "25");
        assert_eq!(trace.remainder, "0");
        assert_eq!(trace.steps.len(), 2);
        assert_eq!(trace.steps[0].working_value, "12");
        assert_eq!(trace.steps[0].quotient_digit, 2);
        assert_eq!(trace.steps[0].product, "10");
        assert_eq!(trace.steps[0].remainder, "2");
        assert_eq!(trace.steps[1].working_value, "25");
        assert_eq!(trace.steps[1].brought_down_digit, Some(5));
        assert_eq!(trace.steps[1].quotient_digit, 5);
        assert_eq!(trace.steps[1].remainder, "0");
    }

    #[test]
    fn porogapit_handles_remainder_and_repeating_decimals() {
        // Integer mode with remainder: 17 / 5 = 3 rem 2
        let int_trace = generate_porogapit(&IBig::from(17), &IBig::from(5), 0).unwrap();
        assert_eq!(int_trace.integer_quotient, "3");
        assert_eq!(int_trace.remainder, "2");

        // Decimal mode terminating: 3 / 8 = 0.375
        let dec_trace = generate_porogapit(&IBig::from(3), &IBig::from(8), 6).unwrap();
        assert_eq!(dec_trace.formatted_quotient(), "0.375");
        assert_eq!(dec_trace.remainder, "0");
        assert_eq!(dec_trace.repeating_start, None);

        // Decimal mode repeating: 1 / 6 = 0.1(6)
        let rep_trace = generate_porogapit(&IBig::from(1), &IBig::from(6), 10).unwrap();
        assert_eq!(rep_trace.formatted_quotient(), "0.1(6)");
        assert_eq!(rep_trace.repeating_start, Some(1));

        // Decimal mode with dividend < divisor: 18 / 24 = 0.75 (borrowed 18 -> 180 -> 168, 120 -> 120)
        let dec_small = generate_porogapit(&IBig::from(18), &IBig::from(24), 6).unwrap();
        assert_eq!(dec_small.integer_quotient, "0");
        assert_eq!(dec_small.decimal_digits, "75");
        assert_eq!(dec_small.formatted_quotient(), "0.75");
        assert_eq!(dec_small.remainder, "0");
        assert_eq!(dec_small.steps.len(), 2);
        assert!(dec_small.steps[0].is_decimal_step);
        assert_eq!(dec_small.steps[0].working_value, "180");
        assert_eq!(dec_small.steps[0].product, "168");
        assert_eq!(dec_small.steps[0].digit_column, 2);
        assert_eq!(dec_small.steps[1].working_value, "120");
        assert_eq!(dec_small.steps[1].product, "120");
    }

    #[test]
    fn porogapit_handles_negatives_zero_and_div_by_zero() {
        assert_eq!(
            generate_porogapit(&IBig::from(10), &IBig::ZERO, 2),
            Err(MathError::DivisionByZero)
        );

        let zero_trace = generate_porogapit(&IBig::ZERO, &IBig::from(7), 2).unwrap();
        assert_eq!(zero_trace.formatted_quotient(), "0");
        assert_eq!(zero_trace.remainder, "0");

        let neg_trace = generate_porogapit(&IBig::from(-15), &IBig::from(4), 4).unwrap();
        assert!(neg_trace.is_negative);
        assert_eq!(neg_trace.formatted_quotient(), "-3.75");

        let both_neg = generate_porogapit(&IBig::from(-15), &IBig::from(-4), 4).unwrap();
        assert!(!both_neg.is_negative);
        assert_eq!(both_neg.formatted_quotient(), "3.75");
    }

    #[test]
    fn column_multiplication_produces_structured_rows() {
        let trace = generate_column_multiplication(&IBig::from(23), &IBig::from(14));
        assert_eq!(trace.final_product, "322");
        assert_eq!(trace.partial_products.len(), 2);
        assert_eq!(trace.partial_products[0].multiplier_digit, 4);
        assert_eq!(trace.partial_products[0].shift, 0);
        assert_eq!(trace.partial_products[0].value, "92");
        assert_eq!(trace.partial_products[1].multiplier_digit, 1);
        assert_eq!(trace.partial_products[1].shift, 1);
        assert_eq!(trace.partial_products[1].value, "23");
    }

    #[test]
    fn linear_step_serde_roundtrip_omits_empty_and_preserves_sub_steps() {
        let plain = LinearStep::new(
            LinearStepKind::Initial,
            "Langkah awal",
            "x",
            "x",
        );
        let json_plain = serde_json::to_string(&plain).unwrap();
        assert!(
            !json_plain.contains("sub_steps"),
            "empty sub_steps must be omitted from JSON: {json_plain}"
        );
        let back_plain: LinearStep = serde_json::from_str(&json_plain).unwrap();
        assert_eq!(back_plain, plain);

        let with_subs = LinearStep::new(
            LinearStepKind::CombineLikeTerms,
            "Uraikan aturan pembagian",
            r"\frac{u' v - u v'}{v^{2}}",
            "1",
        )
        .with_sub_steps(vec![
            LinearStep::new(LinearStepKind::Initial, "Pembilang $u$", "u = x^{2} - 4", "u' = 2x"),
            LinearStep::new(LinearStepKind::Initial, "Penyebut $v$", "v = x - 2", "v' = 1"),
        ]);
        let json_subs = serde_json::to_string(&with_subs).unwrap();
        assert!(json_subs.contains("sub_steps"));
        let back_subs: LinearStep = serde_json::from_str(&json_subs).unwrap();
        assert_eq!(back_subs, with_subs);
        assert_eq!(back_subs.sub_steps.len(), 2);
    }
}
