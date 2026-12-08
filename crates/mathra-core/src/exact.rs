use std::collections::BTreeMap;
use std::fmt;
use std::str::FromStr;

use dashu::base::BitTest;
use dashu::base::{Sign, SquareRootRem, UnsignedAbs};
use dashu::float::round::mode::HalfAway;
use dashu::float::{Context, DBig};
use dashu::integer::{IBig, UBig};
use dashu::rational::RBig;
use serde::{Deserialize, Serialize};

use crate::error::MathError;

/// Default decimal precision (34 significant digits, matching IEEE 754 decimal128)
/// used when falling back from exact algebraic forms to decimal arithmetic.
pub const DECIMAL_PRECISION: usize = 34;

/// Maximum integer exponent magnitude evaluated via exact exponentiation.
const MAX_EXACT_EXPONENT: i64 = 1_024;

/// Maximum exact rational bit-length (~1,230 decimal digits) to prevent OOM/CPU blowup on mobile.
const MAX_EXACT_BITS: usize = 4_096;

/// Maximum distinct square-free radical terms before smoothly falling back to 34-digit decimal.
const MAX_RADICAL_TERMS: usize = 32;

/// Maximum decimal literal exponent allowed for exact rational construction (`10^±1000`).
const MAX_DECIMAL_LITERAL_EXP: i64 = 1_000;

/// Trial-division ceiling for extracting square factors from large integers
/// so interactive mobile sessions never stall on huge semiprimes.
const SQUARE_FACTOR_TRIAL_LIMIT: u64 = 100_000;

/// Exact-first numeric value for `mathra-core`.
///
/// Preserves arbitrary-precision rationals (`dashu::rational::RBig`) and simplified
/// linear combinations of square-free radicals (`a + Σ b_i √d_i`) before falling
/// back to 34-digit arbitrary-precision decimals (`dashu::float::DBig`).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum ExactValue {
    /// Exact rational number `p / q` in lowest terms.
    Rational(RBig),
    /// Canonical radical sum `rational + Σ coeff_i * sqrt(radicand_i)`.
    ///
    /// Invariants:
    /// - `terms` is non-empty.
    /// - Every key `d` in `terms` satisfies `d > 1` and is square-free (up to trial limit).
    /// - Every coefficient in `terms` is non-zero.
    Radical {
        rational: RBig,
        terms: BTreeMap<UBig, RBig>,
    },
    /// High-precision decimal fallback (34 significant digits) for transcendental
    /// or non-rationalizable operations.
    Decimal(DBig),
    /// Exact rectangular matrix of scalar [`ExactValue`] entries (`rows x cols`).
    Matrix(Vec<Vec<ExactValue>>),
}

impl ExactValue {
    /// Returns the exact value `0`.
    #[must_use]
    pub fn zero() -> Self {
        Self::Rational(RBig::ZERO)
    }

    /// Returns the exact value `1`.
    #[must_use]
    pub fn one() -> Self {
        Self::Rational(RBig::ONE)
    }

    /// Creates an exact integer value.
    #[must_use]
    pub fn from_int(value: impl Into<IBig>) -> Self {
        Self::Rational(RBig::from(value.into()))
    }

    /// Creates an exact rational value `numerator / denominator`.
    pub fn from_ratio(
        numerator: impl Into<IBig>,
        denominator: impl Into<IBig>,
    ) -> Result<Self, MathError> {
        let den = denominator.into();
        if den.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        Ok(Self::Rational(RBig::from_parts_signed(
            numerator.into(),
            den,
        )))
    }

    /// Creates a high-precision decimal approximation (`ExactValue::Decimal`) from a finite `f64`.
    pub fn from_f64_decimal(value: f64) -> Result<Self, MathError> {
        if !value.is_finite() {
            return Err(MathError::InvalidNumber(value.to_string()));
        }
        let s = format!("{value:.16e}");
        let d = DBig::from_str(&s)
            .map_err(|_| MathError::InvalidNumber(value.to_string()))?
            .with_precision(DECIMAL_PRECISION)
            .value();
        Ok(Self::Decimal(d))
    }

    /// Parses a high-precision decimal string into `ExactValue::Decimal` (marked inexact).
    pub fn from_inexact_decimal_str(input: &str) -> Result<Self, MathError> {
        let d = DBig::from_str(input.trim())
            .map_err(|_| MathError::InvalidNumber(input.to_string()))?
            .with_precision(DECIMAL_PRECISION)
            .value();
        Ok(Self::Decimal(d))
    }

    /// Parses a decimal or integer literal (e.g. `"0.1"`, `"-42.75"`, `"1e-3"`)
    /// directly into an exact `Rational` without passing through `f64`.
    pub fn from_decimal_str(input: &str) -> Result<Self, MathError> {
        let s = input.trim();
        if s.is_empty() {
            return Err(MathError::InvalidNumber(input.to_string()));
        }

        let (sign, rest) = if let Some(stripped) = s.strip_prefix('-') {
            (Sign::Negative, stripped)
        } else if let Some(stripped) = s.strip_prefix('+') {
            (Sign::Positive, stripped)
        } else {
            (Sign::Positive, s)
        };

        let (mantissa, exp10): (&str, i64) = match rest.find(['e', 'E']) {
            Some(idx) => {
                let exp_str = &rest[idx + 1..];
                let exp = exp_str
                    .parse::<i64>()
                    .map_err(|_| MathError::InvalidNumber(input.to_string()))?;
                (&rest[..idx], exp)
            }
            None => (rest, 0),
        };

        if exp10.abs() > MAX_DECIMAL_LITERAL_EXP {
            // Preserve huge/tiny scientific literals safely as 34-digit DBig without allocating giant UBig powers.
            return Self::from_inexact_decimal_str(s);
        }

        let (int_part, frac_part) = match mantissa.split_once('.') {
            Some((a, b)) => (a, b),
            None => (mantissa, ""),
        };

        if (int_part.is_empty() && frac_part.is_empty())
            || !int_part.chars().all(|c| c.is_ascii_digit())
            || !frac_part.chars().all(|c| c.is_ascii_digit())
        {
            return Err(MathError::InvalidNumber(input.to_string()));
        }

        let digits = format!("{int_part}{frac_part}");
        let raw_num =
            UBig::from_str(&digits).map_err(|_| MathError::InvalidNumber(input.to_string()))?;

        if raw_num.is_zero() {
            return Ok(Self::zero());
        }

        let total_exp = exp10 - (frac_part.len() as i64);
        let ten = UBig::from(10u8);

        let rational = if total_exp >= 0 {
            let scale = ten.pow(total_exp as usize);
            let num = IBig::from_parts(sign, raw_num * scale);
            RBig::from(num)
        } else {
            let scale = ten.pow((-total_exp) as usize);
            let num = IBig::from_parts(sign, raw_num);
            RBig::from_parts(num, scale)
        };

        Ok(Self::Rational(rational))
    }

    /// Normalizes a radical combination, collapsing to `Rational` when `terms` is empty.
    fn from_radical_parts(rational: RBig, mut terms: BTreeMap<UBig, RBig>) -> Self {
        terms.retain(|radicand, coeff| !coeff.is_zero() && *radicand > UBig::ONE);
        if terms.is_empty() {
            Self::Rational(rational)
        } else {
            Self::Radical { rational, terms }
        }
    }

    /// Constructs a validated exact rectangular matrix (max 10x10 for mobile safety).
    pub fn from_matrix(rows: Vec<Vec<ExactValue>>) -> Result<Self, MathError> {
        if rows.is_empty() || rows[0].is_empty() {
            return Err(MathError::InvalidStepInput(
                "matriks tidak boleh kosong".to_string(),
            ));
        }
        let cols = rows[0].len();
        if rows.len() > 10 || cols > 10 {
            return Err(MathError::ResourceLimitExceeded(
                "ukuran matriks dibatasi maksimal 10x10".to_string(),
            ));
        }
        for row in &rows {
            if row.len() != cols {
                return Err(MathError::InvalidStepInput(
                    "setiap baris matriks harus memiliki jumlah kolom yang sama".to_string(),
                ));
            }
            for cell in row {
                if matches!(cell, Self::Matrix(_)) {
                    return Err(MathError::InvalidStepInput(
                        "matriks bersarang tidak didukung".to_string(),
                    ));
                }
            }
        }
        Ok(Self::Matrix(rows))
    }

    /// Returns `(rows, cols)` if this value is a matrix.
    #[must_use]
    pub fn matrix_dims(&self) -> Option<(usize, usize)> {
        match self {
            Self::Matrix(m) => Some((m.len(), m.first().map_or(0, Vec::len))),
            _ => None,
        }
    }

    /// Exact matrix transpose.
    pub fn matrix_transpose(&self) -> Result<Self, MathError> {
        let Self::Matrix(m) = self else {
            return Err(MathError::InvalidStepInput(
                "transpose hanya berlaku untuk matriks".to_string(),
            ));
        };
        let rows = m.len();
        let cols = m[0].len();
        let mut out = vec![vec![Self::zero(); rows]; cols];
        for (r, row) in m.iter().enumerate() {
            for (c, val) in row.iter().enumerate() {
                out[c][r] = val.clone();
            }
        }
        Ok(Self::Matrix(out))
    }

    /// Exact matrix determinant via Gauss elimination with exact pivoting.
    pub fn matrix_det(&self) -> Result<Self, MathError> {
        let Self::Matrix(m) = self else {
            return Err(MathError::InvalidStepInput(
                "determinan hanya berlaku untuk matriks persegi".to_string(),
            ));
        };
        let n = m.len();
        if m[0].len() != n {
            return Err(MathError::InvalidStepInput(format!(
                "determinan memerlukan matriks persegi, bukan {n}x{}",
                m[0].len()
            )));
        }
        let mut a = m.clone();
        let mut det = Self::one();
        let mut sign_flip = false;

        for col in 0..n {
            let Some(pivot_row) = (col..n).find(|&r| !a[r][col].is_zero()) else {
                return Ok(Self::zero());
            };
            if pivot_row != col {
                a.swap(col, pivot_row);
                sign_flip = !sign_flip;
            }
            let pivot = a[col][col].clone();
            det = det.checked_mul(&pivot)?;
            for r in (col + 1)..n {
                if a[r][col].is_zero() {
                    continue;
                }
                let factor = a[r][col].checked_div(&pivot)?;
                for c in col..n {
                    let sub = factor.checked_mul(&a[col][c])?;
                    a[r][c] = a[r][c].checked_sub(&sub)?;
                }
            }
        }
        Ok(if sign_flip { det.checked_neg() } else { det })
    }

    /// Exact matrix inverse via Gauss-Jordan elimination over [`ExactValue`].
    pub fn matrix_inverse(&self) -> Result<Self, MathError> {
        let Self::Matrix(m) = self else {
            return Err(MathError::InvalidStepInput(
                "invers hanya berlaku untuk matriks persegi".to_string(),
            ));
        };
        let n = m.len();
        if m[0].len() != n {
            return Err(MathError::InvalidStepInput(format!(
                "invers memerlukan matriks persegi, bukan {n}x{}",
                m[0].len()
            )));
        }
        let mut aug: Vec<Vec<ExactValue>> = m
            .iter()
            .enumerate()
            .map(|(i, row)| {
                let mut r = row.clone();
                for j in 0..n {
                    r.push(if i == j { Self::one() } else { Self::zero() });
                }
                r
            })
            .collect();

        for col in 0..n {
            let Some(pivot_row) = (col..n).find(|&r| !aug[r][col].is_zero()) else {
                return Err(MathError::DivisionByZero);
            };
            if pivot_row != col {
                aug.swap(col, pivot_row);
            }
            let pivot = aug[col][col].clone();
            for cell in &mut aug[col] {
                *cell = cell.checked_div(&pivot)?;
            }
            for r in 0..n {
                if r == col || aug[r][col].is_zero() {
                    continue;
                }
                let factor = aug[r][col].clone();
                let pivot_vals = aug[col].clone();
                for c in 0..(2 * n) {
                    let sub = factor.checked_mul(&pivot_vals[c])?;
                    aug[r][c] = aug[r][c].checked_sub(&sub)?;
                }
            }
        }

        let inv: Vec<Vec<ExactValue>> = aug.into_iter().map(|row| row[n..].to_vec()).collect();
        Ok(Self::Matrix(inv))
    }

    /// Returns `true` if the value is exact zero.
    #[must_use]
    pub fn is_zero(&self) -> bool {
        match self {
            Self::Rational(r) => r.is_zero(),
            Self::Radical { .. } => false, // invariant: non-empty non-zero square-free terms are linearly independent over Q
            Self::Decimal(d) => d.repr().is_zero(),
            Self::Matrix(m) => m.iter().all(|row| row.iter().all(Self::is_zero)),
        }
    }

    /// Returns `true` if this value is represented exactly (rational, radical, or exact matrix).
    #[must_use]
    pub fn is_exact(&self) -> bool {
        match self {
            Self::Decimal(_) => false,
            Self::Matrix(m) => m.iter().all(|row| row.iter().all(Self::is_exact)),
            _ => true,
        }
    }

    /// Converts to a 34-digit `DBig` decimal approximation.
    #[must_use]
    pub fn to_decimal(&self) -> DBig {
        let ctx = decimal_context();
        match self {
            Self::Rational(r) => rbig_to_dbig(r),
            Self::Radical { rational, terms } => {
                let mut acc = rbig_to_dbig(rational);
                for (radicand, coeff) in terms {
                    let rad_dec = ubig_to_dbig(radicand);
                    let root = ctx.sqrt(rad_dec.repr()).value();
                    let term = rbig_to_dbig(coeff) * root;
                    acc += term;
                }
                acc.with_precision(DECIMAL_PRECISION).value()
            }
            Self::Decimal(d) => d.clone().with_precision(DECIMAL_PRECISION).value(),
            Self::Matrix(_) => DBig::ZERO,
        }
    }

    /// Converts to `f64` for final pixel/canvas plotting.
    #[must_use]
    pub fn to_f64(&self) -> f64 {
        match self {
            Self::Rational(r) => r.to_f64().value(),
            Self::Radical { .. } | Self::Decimal(_) => self.to_decimal().to_f64().value(),
            Self::Matrix(_) => f64::NAN,
        }
    }

    /// Negates this value.
    #[must_use]
    pub fn checked_neg(&self) -> Self {
        match self {
            Self::Rational(r) => Self::Rational(-r),
            Self::Radical { rational, terms } => Self::Radical {
                rational: -rational,
                terms: terms.iter().map(|(k, v)| (k.clone(), -v)).collect(),
            },
            Self::Decimal(d) => Self::Decimal(-d),
            Self::Matrix(m) => Self::Matrix(
                m.iter()
                    .map(|row| row.iter().map(Self::checked_neg).collect())
                    .collect(),
            ),
        }
    }

    /// Exact absolute value (or determinant for square matrices).
    #[must_use]
    pub fn abs(&self) -> Self {
        if let Self::Matrix(_) = self {
            return self.matrix_det().unwrap_or_else(|_| self.clone());
        }
        if self.is_negative() {
            self.checked_neg()
        } else {
            self.clone()
        }
    }

    /// Returns `true` if strictly negative.
    #[must_use]
    pub fn is_negative(&self) -> bool {
        match self {
            Self::Rational(r) => *r < RBig::ZERO,
            Self::Radical { .. } => self.to_decimal() < DBig::ZERO,
            Self::Decimal(d) => *d < DBig::ZERO,
            Self::Matrix(_) => false,
        }
    }

    /// Exact addition (scalars or same-dimension matrices).
    pub fn checked_add(&self, rhs: &Self) -> Result<Self, MathError> {
        match (self, rhs) {
            (Self::Matrix(a), Self::Matrix(b)) => {
                if a.len() != b.len() || a[0].len() != b[0].len() {
                    return Err(MathError::InvalidStepInput(format!(
                        "dimensi matriks tidak cocok untuk penjumlahan: {}x{} vs {}x{}",
                        a.len(),
                        a[0].len(),
                        b.len(),
                        b[0].len()
                    )));
                }
                let mut out = Vec::with_capacity(a.len());
                for (ra, rb) in a.iter().zip(b.iter()) {
                    let mut row = Vec::with_capacity(ra.len());
                    for (va, vb) in ra.iter().zip(rb.iter()) {
                        row.push(va.checked_add(vb)?);
                    }
                    out.push(row);
                }
                Ok(Self::Matrix(out))
            }
            (Self::Matrix(_), _) | (_, Self::Matrix(_)) => Err(MathError::InvalidStepInput(
                "tidak bisa menjumlahkan matriks dengan skalar".to_string(),
            )),
            (Self::Rational(a), Self::Rational(b)) => {
                let sum = a + b;
                guard_rbig_bits(&sum)?;
                Ok(Self::Rational(sum))
            }
            (Self::Rational(a), Self::Radical { rational, terms })
            | (Self::Radical { rational, terms }, Self::Rational(a)) => {
                let sum_r = a + rational;
                guard_rbig_bits(&sum_r)?;
                Ok(Self::from_radical_parts(sum_r, terms.clone()))
            }
            (
                Self::Radical {
                    rational: ra,
                    terms: ta,
                },
                Self::Radical {
                    rational: rb,
                    terms: tb,
                },
            ) => {
                let mut merged = ta.clone();
                for (rad, coeff) in tb {
                    let entry = merged.entry(rad.clone()).or_insert(RBig::ZERO);
                    *entry += coeff;
                    guard_rbig_bits(entry)?;
                }
                if merged.len() > MAX_RADICAL_TERMS {
                    let sum = self.to_decimal() + rhs.to_decimal();
                    return Ok(Self::Decimal(sum.with_precision(DECIMAL_PRECISION).value()));
                }
                let sum_r = ra + rb;
                guard_rbig_bits(&sum_r)?;
                Ok(Self::from_radical_parts(sum_r, merged))
            }
            _ => {
                let sum = self.to_decimal() + rhs.to_decimal();
                Ok(Self::Decimal(sum.with_precision(DECIMAL_PRECISION).value()))
            }
        }
    }

    /// Exact subtraction.
    pub fn checked_sub(&self, rhs: &Self) -> Result<Self, MathError> {
        self.checked_add(&rhs.checked_neg())
    }

    /// Exact multiplication (scalars, scalar × matrix, or matrix × matrix).
    pub fn checked_mul(&self, rhs: &Self) -> Result<Self, MathError> {
        match (self, rhs) {
            (Self::Matrix(a), Self::Matrix(b)) => {
                let m = a.len();
                let k = a[0].len();
                let k2 = b.len();
                let n = b[0].len();
                if k != k2 {
                    return Err(MathError::InvalidStepInput(format!(
                        "dimensi matriks tidak cocok untuk perkalian: {m}x{k} × {k2}x{n}"
                    )));
                }
                let mut out = vec![vec![Self::zero(); n]; m];
                for i in 0..m {
                    for j in 0..n {
                        let mut acc = Self::zero();
                        for t in 0..k {
                            let prod = a[i][t].checked_mul(&b[t][j])?;
                            acc = acc.checked_add(&prod)?;
                        }
                        out[i][j] = acc;
                    }
                }
                Ok(Self::Matrix(out))
            }
            (Self::Matrix(m), scalar) | (scalar, Self::Matrix(m)) => {
                let mut out = Vec::with_capacity(m.len());
                for row in m {
                    let mut out_row = Vec::with_capacity(row.len());
                    for cell in row {
                        out_row.push(cell.checked_mul(scalar)?);
                    }
                    out.push(out_row);
                }
                Ok(Self::Matrix(out))
            }
            (Self::Rational(a), Self::Rational(b)) => {
                if rbig_max_bits(a).saturating_add(rbig_max_bits(b)) > MAX_EXACT_BITS * 2 {
                    return Err(MathError::ResourceLimitExceeded(
                        "rational multiplication exceeds exact bit limit".to_string(),
                    ));
                }
                let prod = a * b;
                guard_rbig_bits(&prod)?;
                Ok(Self::Rational(prod))
            }
            (Self::Rational(a), Self::Radical { rational, terms })
            | (Self::Radical { rational, terms }, Self::Rational(a)) => {
                if a.is_zero() {
                    return Ok(Self::zero());
                }
                let mut scaled_terms = BTreeMap::new();
                for (k, v) in terms {
                    let sv = v * a;
                    guard_rbig_bits(&sv)?;
                    scaled_terms.insert(k.clone(), sv);
                }
                let sr = rational * a;
                guard_rbig_bits(&sr)?;
                Ok(Self::from_radical_parts(sr, scaled_terms))
            }
            (
                Self::Radical {
                    rational: ra,
                    terms: ta,
                },
                Self::Radical {
                    rational: rb,
                    terms: tb,
                },
            ) => {
                // Prevent combinatorial radical explosion by falling back to 34-digit decimal.
                if ta.len().saturating_mul(tb.len()) > MAX_RADICAL_TERMS * 2 {
                    let prod = self.to_decimal() * rhs.to_decimal();
                    return Ok(Self::Decimal(
                        prod.with_precision(DECIMAL_PRECISION).value(),
                    ));
                }

                let mut res_rat = ra * rb;
                let mut res_terms: BTreeMap<UBig, RBig> = BTreeMap::new();

                if !ra.is_zero() {
                    for (rad, coeff) in tb {
                        *res_terms.entry(rad.clone()).or_insert(RBig::ZERO) += ra * coeff;
                    }
                }
                if !rb.is_zero() {
                    for (rad, coeff) in ta {
                        *res_terms.entry(rad.clone()).or_insert(RBig::ZERO) += rb * coeff;
                    }
                }

                for (d1, c1) in ta {
                    for (d2, c2) in tb {
                        let prod_coeff = c1 * c2;
                        let prod_rad = d1 * d2;
                        let (outer, sf) = extract_square_factor(&prod_rad);
                        let scaled = prod_coeff * RBig::from(outer);
                        if sf.is_one() {
                            res_rat += scaled;
                        } else {
                            *res_terms.entry(sf).or_insert(RBig::ZERO) += scaled;
                        }
                        if res_terms.len() > MAX_RADICAL_TERMS {
                            let prod = self.to_decimal() * rhs.to_decimal();
                            return Ok(Self::Decimal(
                                prod.with_precision(DECIMAL_PRECISION).value(),
                            ));
                        }
                    }
                }

                guard_rbig_bits(&res_rat)?;
                for coeff in res_terms.values() {
                    guard_rbig_bits(coeff)?;
                }
                Ok(Self::from_radical_parts(res_rat, res_terms))
            }
            _ => {
                let prod = self.to_decimal() * rhs.to_decimal();
                Ok(Self::Decimal(
                    prod.with_precision(DECIMAL_PRECISION).value(),
                ))
            }
        }
    }

    /// Exact division with denominator rationalization for quadratic radicals (and matrix / scalar or A * B^-1).
    pub fn checked_div(&self, rhs: &Self) -> Result<Self, MathError> {
        if let Self::Matrix(_) = rhs {
            let inv = rhs.matrix_inverse()?;
            return self.checked_mul(&inv);
        }
        if rhs.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        if let Self::Matrix(m) = self {
            let mut out = Vec::with_capacity(m.len());
            for row in m {
                let mut out_row = Vec::with_capacity(row.len());
                for cell in row {
                    out_row.push(cell.checked_div(rhs)?);
                }
                out.push(out_row);
            }
            return Ok(Self::Matrix(out));
        }

        match rhs {
            Self::Rational(b) => {
                let inv = Self::Rational(RBig::ONE / b);
                self.checked_mul(&inv)
            }
            Self::Radical { rational, terms } => {
                // Case 1: Single radical term `a + b√d` (includes pure `b√d` when `a == 0`).
                if terms.len() == 1 {
                    if let Some((d, b)) = terms.iter().next() {
                        let d_rat = RBig::from(d.clone());
                        let norm = rational * rational - b * b * d_rat;
                        if !norm.is_zero() {
                            let mut conj_terms = BTreeMap::new();
                            conj_terms.insert(d.clone(), -b);
                            let conjugate = Self::from_radical_parts(rational.clone(), conj_terms);
                            let numerator = self.checked_mul(&conjugate)?;
                            let inv_norm = Self::Rational(RBig::ONE / norm);
                            return numerator.checked_mul(&inv_norm);
                        }
                    }
                }

                // Case 2: Sum of two pure radicals `b√d1 + c√d2` (`rational == 0`).
                if rational.is_zero() && terms.len() == 2 {
                    let mut iter = terms.iter();
                    if let (Some((d1, b)), Some((d2, c))) = (iter.next(), iter.next()) {
                        let norm = b * b * RBig::from(d1.clone()) - c * c * RBig::from(d2.clone());
                        if !norm.is_zero() {
                            let mut conj_terms = BTreeMap::new();
                            conj_terms.insert(d1.clone(), b.clone());
                            conj_terms.insert(d2.clone(), -c);
                            let conjugate = Self::from_radical_parts(RBig::ZERO, conj_terms);
                            let numerator = self.checked_mul(&conjugate)?;
                            let inv_norm = Self::Rational(RBig::ONE / norm);
                            return numerator.checked_mul(&inv_norm);
                        }
                    }
                }

                // General radical denominator fallback -> 34-digit decimal.
                let den = rhs.to_decimal();
                if den.repr().is_zero() {
                    return Err(MathError::DivisionByZero);
                }
                let q = self.to_decimal() / den;
                Ok(Self::Decimal(q.with_precision(DECIMAL_PRECISION).value()))
            }
            Self::Decimal(d) => {
                let q = self.to_decimal() / d;
                Ok(Self::Decimal(q.with_precision(DECIMAL_PRECISION).value()))
            }
            Self::Matrix(_) => unreachable!("handled above"),
        }
    }

    /// Exact square root with automatic radical simplification (e.g. `√12 -> 2√3`, `√(8/9) -> (2/3)√2`).
    pub fn checked_sqrt(&self) -> Result<Self, MathError> {
        match self {
            Self::Matrix(_) => Err(MathError::InvalidStepInput(
                "akar kuadrat langsung pada matriks belum didukung".to_string(),
            )),
            Self::Rational(r) => {
                if *r < RBig::ZERO {
                    return Err(MathError::NegativeSqrt);
                }
                if r.is_zero() {
                    return Ok(Self::zero());
                }

                let (num_i, den) = r.clone().into_parts();
                let num = num_i.unsigned_abs();
                // Rationalize denominator: sqrt(num / den) = sqrt(num * den) / den.
                let product = &num * &den;
                let (outer, square_free) = extract_square_factor(&product);
                let coeff = RBig::from_parts(IBig::from(outer), den);

                if square_free.is_one() {
                    Ok(Self::Rational(coeff))
                } else {
                    let mut terms = BTreeMap::new();
                    terms.insert(square_free, coeff);
                    Ok(Self::from_radical_parts(RBig::ZERO, terms))
                }
            }
            Self::Radical { .. } | Self::Decimal(_) => {
                let dec = self.to_decimal();
                if dec < DBig::ZERO {
                    return Err(MathError::NegativeSqrt);
                }
                if dec.repr().is_zero() {
                    return Ok(Self::zero());
                }
                let root = decimal_context().sqrt(dec.repr()).value();
                Ok(Self::Decimal(root))
            }
        }
    }

    /// Exact exponentiation for integer, half-integer, and odd-root rational exponents,
    /// with 34-digit decimal fallback.
    pub fn checked_pow(&self, exp: &Self) -> Result<Self, MathError> {
        if let Self::Rational(exp_r) = exp {
            // Exact integer exponent.
            if let Ok(exp_i64) = i64::try_from(exp_r.clone()) {
                return self.pow_int(exp_i64);
            }

            // Exact half-integer exponent `k / 2` -> `(sqrt(self))^k`.
            let (num_i, den_u) = exp_r.clone().into_parts();
            if den_u == UBig::from(2u8)
                && let Ok(k) = i64::try_from(num_i.clone())
            {
                let root = self.checked_sqrt()?;
                return root.pow_int(k);
            }

            // Odd-denominator rational exponent `p / q` (e.g. `(-8)^(1/3) = -2`, `(-27)^(2/3) = 9`).
            if let Ok(q_usize) = usize::try_from(den_u.clone())
                && q_usize > 2
                && q_usize % 2 == 1
                && q_usize <= 64
                && let Ok(p_i64) = i64::try_from(num_i)
            {
                let is_neg = self.is_negative();
                let abs_val = self.abs();
                if abs_val.is_zero() {
                    return if p_i64 < 0 {
                        Err(MathError::DivisionByZero)
                    } else {
                        Ok(Self::zero())
                    };
                }
                // Check exact rational nth root when base is Rational.
                if let Self::Rational(r) = &abs_val {
                    let (rn_i, rd_u) = r.clone().into_parts();
                    let rn_u = rn_i.unsigned_abs();
                    if let (Some(num_root), Some(den_root)) = (
                        exact_integer_nth_root(&rn_u, q_usize),
                        exact_integer_nth_root(&rd_u, q_usize),
                    ) {
                        let signed_num = if is_neg {
                            -IBig::from(num_root)
                        } else {
                            IBig::from(num_root)
                        };
                        let root = Self::Rational(RBig::from_parts(signed_num, den_root));
                        return root.pow_int(p_i64);
                    }
                }
                let dec_root = abs_val.to_decimal().nth_root(q_usize);
                let signed_root = if is_neg {
                    Self::Decimal(-dec_root)
                } else {
                    Self::Decimal(dec_root)
                };
                return signed_root.pow_int(p_i64);
            }
        }

        // General non-integer exponent -> 34-digit decimal.
        if self.is_negative() {
            return Err(MathError::InvalidPower);
        }
        if self.is_zero() {
            if exp.is_negative() {
                return Err(MathError::DivisionByZero);
            }
            if exp.is_zero() {
                return Ok(Self::one());
            }
            return Ok(Self::zero());
        }

        let base_d = self.to_decimal();
        let exp_d = exp.to_decimal();
        let exp_f = exp_d.to_f64().value();
        if !exp_f.is_finite() || exp_f.abs() > 10_000.0 {
            return Err(MathError::ExponentTooLarge(exp_f.clamp(i64::MIN as f64, i64::MAX as f64) as i64));
        }
        let res = base_d.powf(&exp_d);
        if res.repr().is_infinite() {
            return Err(MathError::ResourceLimitExceeded(
                "decimal exponentiation overflowed".to_string(),
            ));
        }
        Ok(Self::Decimal(res.with_precision(DECIMAL_PRECISION).value()))
    }

    fn pow_int(&self, exp: i64) -> Result<Self, MathError> {
        if let Self::Matrix(m) = self {
            let n = m.len();
            if m[0].len() != n {
                return Err(MathError::InvalidStepInput(
                    "pangkat matriks memerlukan matriks persegi".to_string(),
                ));
            }
            if exp == 0 {
                let mut id = vec![vec![Self::zero(); n]; n];
                for (i, row) in id.iter_mut().enumerate() {
                    row[i] = Self::one();
                }
                return Ok(Self::Matrix(id));
            }
            if exp.unsigned_abs() > 32 {
                return Err(MathError::ExponentTooLarge(exp));
            }
            let base = if exp < 0 {
                self.matrix_inverse()?
            } else {
                self.clone()
            };
            let mut acc = base.clone();
            for _ in 1..exp.unsigned_abs() {
                acc = acc.checked_mul(&base)?;
            }
            return Ok(acc);
        }
        if exp == 0 {
            return Ok(Self::one());
        }
        if exp.unsigned_abs() > MAX_EXACT_EXPONENT as u64 {
            return Err(MathError::ExponentTooLarge(exp));
        }
        if self.is_zero() {
            return if exp < 0 {
                Err(MathError::DivisionByZero)
            } else {
                Ok(Self::zero())
            };
        }

        // Pre-check estimated bit growth before binary exponentiation to prevent OOM bombs like ((9^9)^9)^9.
        if let Self::Rational(r) = self {
            let bits = rbig_max_bits(r);
            if bits > 1 && bits.saturating_mul(exp.unsigned_abs() as usize) > MAX_EXACT_BITS {
                return Err(MathError::ResourceLimitExceeded(
                    "exponentiation exceeds exact bit limit".to_string(),
                ));
            }
        }

        let mut base = self.clone();
        let mut n = exp.unsigned_abs();
        let mut acc = Self::one();

        while n > 0 {
            if n & 1 == 1 {
                acc = acc.checked_mul(&base)?;
            }
            n >>= 1;
            if n > 0 {
                base = base.checked_mul(&base)?;
            }
        }

        if exp < 0 {
            Self::one().checked_div(&acc)
        } else {
            Ok(acc)
        }
    }

    /// Formats this value as a LaTeX string suitable for KaTeX and MathLive.
    #[must_use]
    pub fn to_latex(&self) -> String {
        match self {
            Self::Rational(r) => format_rbig_latex(r),
            Self::Radical { rational, terms } => {
                let mut out = String::new();
                let mut first = true;

                if !rational.is_zero() {
                    out.push_str(&format_rbig_latex(rational));
                    first = false;
                }

                for (rad, coeff) in terms {
                    let is_neg = *coeff < RBig::ZERO;
                    let abs_coeff = if is_neg { -coeff } else { coeff.clone() };
                    let term_str = format_radical_term_latex(&abs_coeff, rad);

                    if first {
                        if is_neg {
                            out.push('-');
                        }
                        out.push_str(&term_str);
                        first = false;
                    } else if is_neg {
                        out.push_str(" - ");
                        out.push_str(&term_str);
                    } else {
                        out.push_str(" + ");
                        out.push_str(&term_str);
                    }
                }

                if out.is_empty() {
                    "0".to_string()
                } else {
                    out
                }
            }
            Self::Decimal(d) => format_dbig_clean(d),
            Self::Matrix(m) => {
                let body = m
                    .iter()
                    .map(|row| {
                        row.iter()
                            .map(Self::to_latex)
                            .collect::<Vec<_>>()
                            .join(" & ")
                    })
                    .collect::<Vec<_>>()
                    .join(r" \\ ");
                format!(r"\begin{{pmatrix}}{body}\end{{pmatrix}}")
            }
        }
    }
}

impl fmt::Display for ExactValue {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Rational(r) => write!(f, "{}", format_rbig_plain(r)),
            Self::Radical { rational, terms } => {
                let mut first = true;
                if !rational.is_zero() {
                    write!(f, "{}", format_rbig_plain(rational))?;
                    first = false;
                }
                for (rad, coeff) in terms {
                    let is_neg = *coeff < RBig::ZERO;
                    let abs_coeff = if is_neg { -coeff } else { coeff.clone() };
                    let term_str = format_radical_term_plain(&abs_coeff, rad);

                    if first {
                        if is_neg {
                            write!(f, "-")?;
                        }
                        write!(f, "{term_str}")?;
                        first = false;
                    } else if is_neg {
                        write!(f, " - {term_str}")?;
                    } else {
                        write!(f, " + {term_str}")?;
                    }
                }
                if first {
                    write!(f, "0")?;
                }
                Ok(())
            }
            Self::Decimal(d) => write!(f, "{}", format_dbig_clean(d)),
            Self::Matrix(m) => write!(f, "{}", Self::Matrix(m.clone()).to_latex()),
        }
    }
}

/// Returns `Some(r)` if `r^n == x` for `n >= 2`, or `None` otherwise (via binary search).
fn exact_integer_nth_root(x: &UBig, n: usize) -> Option<UBig> {
    if x.is_zero() || x.is_one() {
        return Some(x.clone());
    }
    if n < 2 {
        return Some(x.clone());
    }
    let bits = x.bit_len();
    let max_root_bits = bits.div_ceil(n);
    let mut lo = UBig::ONE;
    let mut hi = UBig::ONE << max_root_bits;

    while lo <= hi {
        let mid = (&lo + &hi) >> 1;
        let p = mid.pow(n);
        match p.cmp(x) {
            std::cmp::Ordering::Equal => return Some(mid),
            std::cmp::Ordering::Less => lo = mid + UBig::ONE,
            std::cmp::Ordering::Greater => {
                if mid.is_zero() {
                    return None;
                }
                hi = mid - UBig::ONE;
            }
        }
    }
    None
}

/// Decomposes a positive integer `n` into `(outer, square_free)` where `n = outer^2 * square_free`.
pub fn extract_square_factor(n: &UBig) -> (UBig, UBig) {
    if n.is_zero() || n.is_one() {
        return (n.clone(), UBig::ONE);
    }

    // Fast path: exact perfect square.
    let (root, rem) = n.sqrt_rem();
    if rem.is_zero() {
        return (root, UBig::ONE);
    }

    let mut outer = UBig::ONE;
    let mut rest = n.clone();

    // Extract factor 2 using bit shifts.
    if let Some(tz) = rest.trailing_zeros()
        && tz >= 2
    {
        let pairs = tz / 2;
        outer <<= pairs;
        rest >>= pairs * 2;
    }

    // Re-check if remainder became a perfect square.
    let (root, rem) = rest.sqrt_rem();
    if rem.is_zero() {
        return (outer * root, UBig::ONE);
    }

    // Trial division for odd factors `3, 5, 7, ...`.
    let mut d: u64 = 3;
    while d <= SQUARE_FACTOR_TRIAL_LIMIT {
        let d_big = UBig::from(d);
        let sq = &d_big * &d_big;
        if sq > rest {
            break;
        }
        if (&rest % &sq).is_zero() {
            while (&rest % &sq).is_zero() {
                rest /= &sq;
                outer *= &d_big;
            }
            let (root, rem) = rest.sqrt_rem();
            if rem.is_zero() {
                return (outer * root, UBig::ONE);
            }
        }
        d += 2;
    }

    (outer, rest)
}

fn rbig_max_bits(r: &RBig) -> usize {
    r.numerator().bit_len().max(r.denominator().bit_len())
}

fn guard_rbig_bits(r: &RBig) -> Result<(), MathError> {
    if rbig_max_bits(r) > MAX_EXACT_BITS {
        return Err(MathError::ResourceLimitExceeded(format!(
            "exact rational exceeded {MAX_EXACT_BITS}-bit mobile safety cap"
        )));
    }
    Ok(())
}

fn decimal_context() -> Context<HalfAway> {
    Context::<HalfAway>::new(DECIMAL_PRECISION)
}

fn rbig_to_dbig(r: &RBig) -> DBig {
    let ctx = decimal_context();
    let (num, den) = r.clone().into_parts();
    let num_d = DBig::from(num).with_precision(DECIMAL_PRECISION).value();
    let den_d = DBig::from(den).with_precision(DECIMAL_PRECISION).value();
    ctx.div(num_d.repr(), den_d.repr()).value()
}

fn ubig_to_dbig(u: &UBig) -> DBig {
    DBig::from(u.clone())
        .with_precision(DECIMAL_PRECISION)
        .value()
}

fn format_rbig_plain(r: &RBig) -> String {
    let (num, den) = r.clone().into_parts();
    if den.is_one() {
        num.to_string()
    } else {
        format!("{num}/{den}")
    }
}

fn format_rbig_latex(r: &RBig) -> String {
    let (num, den) = r.clone().into_parts();
    if den.is_one() {
        num.to_string()
    } else if num < IBig::ZERO {
        format!("-\\frac{{{}}}{{{den}}}", num.unsigned_abs())
    } else {
        format!("\\frac{{{num}}}{{{den}}}")
    }
}

fn format_radical_term_plain(abs_coeff: &RBig, rad: &UBig) -> String {
    let (num, den) = abs_coeff.clone().into_parts();
    if den.is_one() {
        if num == IBig::ONE {
            format!("√{rad}")
        } else {
            format!("{num}√{rad}")
        }
    } else if num == IBig::ONE {
        format!("√{rad}/{den}")
    } else {
        format!("({num}/{den})√{rad}")
    }
}

fn format_radical_term_latex(abs_coeff: &RBig, rad: &UBig) -> String {
    let (num, den) = abs_coeff.clone().into_parts();
    if den.is_one() {
        if num == IBig::ONE {
            format!("\\sqrt{{{rad}}}")
        } else {
            format!("{num}\\sqrt{{{rad}}}")
        }
    } else if num == IBig::ONE {
        format!("\\frac{{\\sqrt{{{rad}}}}}{{{den}}}")
    } else {
        format!("\\frac{{{num}\\sqrt{{{rad}}}}}{{{den}}}")
    }
}

fn format_dbig_clean(d: &DBig) -> String {
    let f = d.to_f64().value();
    if f.is_finite() {
        if f.abs() < 1e-13 {
            return "0".to_string();
        }
        if f.abs() < 1e12 {
            let rounded_int = f.round();
            if (f - rounded_int).abs() <= 1e-11 * rounded_int.abs().max(1.0) {
                return format!("{}", rounded_int as i64);
            }
            if f.abs() >= 1e-4 {
                let s = format!("{f:.6}");
                let trimmed = s.trim_end_matches('0').trim_end_matches('.');
                return if trimmed == "-0" || trimmed.is_empty() {
                    "0".to_string()
                } else {
                    trimmed.to_string()
                };
            }
        }
        // Very small or very large finite decimals: compact scientific notation (6 sig figs).
        let sci = format!("{f:.5e}");
        if let Some((mant, exp)) = sci.split_once('e') {
            let m = mant.trim_end_matches('0').trim_end_matches('.');
            return format!("{m}e{exp}");
        }
        return sci;
    }
    let s = d.to_string();
    if s.contains('.') && !s.contains(['e', 'E']) {
        let trimmed = s.trim_end_matches('0').trim_end_matches('.');
        if trimmed == "-0" || trimmed.is_empty() {
            "0".to_string()
        } else {
            trimmed.to_string()
        }
    } else {
        s
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exact_decimal_avoids_floating_point_error() {
        let a = ExactValue::from_decimal_str("0.1").unwrap();
        let b = ExactValue::from_decimal_str("0.2").unwrap();
        let sum = a.checked_add(&b).unwrap();
        assert_eq!(sum, ExactValue::from_ratio(3, 10).unwrap());
        assert_eq!(sum.to_string(), "3/10");
        assert_eq!(sum.to_latex(), "\\frac{3}{10}");
    }

    #[test]
    fn simplifies_radicals_and_preserves_square_free_roots() {
        let sqrt12 = ExactValue::from_int(12).checked_sqrt().unwrap();
        assert_eq!(sqrt12.to_string(), "2√3");
        assert_eq!(sqrt12.to_latex(), "2\\sqrt{3}");

        let sqrt13 = ExactValue::from_int(13).checked_sqrt().unwrap();
        assert_eq!(sqrt13.to_string(), "√13");
        assert_eq!(sqrt13.to_latex(), "\\sqrt{13}");

        let sqrt8_over_9 = ExactValue::from_ratio(8, 9)
            .unwrap()
            .checked_sqrt()
            .unwrap();
        assert_eq!(sqrt8_over_9.to_string(), "(2/3)√2");
        assert_eq!(sqrt8_over_9.to_latex(), "\\frac{2\\sqrt{2}}{3}");

        let sqrt2_over_3 = ExactValue::from_ratio(2, 3)
            .unwrap()
            .checked_sqrt()
            .unwrap();
        assert_eq!(sqrt2_over_3.to_string(), "√6/3");
        assert_eq!(sqrt2_over_3.to_latex(), "\\frac{\\sqrt{6}}{3}");

        let sqrt9 = ExactValue::from_int(9).checked_sqrt().unwrap();
        assert_eq!(sqrt9, ExactValue::from_int(3));
    }

    #[test]
    fn combines_and_rationalizes_radicals_exactly() {
        let s12 = ExactValue::from_int(12).checked_sqrt().unwrap();
        let s27 = ExactValue::from_int(27).checked_sqrt().unwrap();
        assert_eq!(s12.checked_add(&s27).unwrap().to_string(), "5√3");

        let s8 = ExactValue::from_int(8).checked_sqrt().unwrap();
        let two_s2 = ExactValue::from_int(2)
            .checked_mul(&ExactValue::from_int(2).checked_sqrt().unwrap())
            .unwrap();
        assert_eq!(s8.checked_sub(&two_s2).unwrap(), ExactValue::zero());

        // Rationalize 1 / (3 + √2) = (3 - √2) / 7 = 3/7 - √2/7
        let denom = ExactValue::from_int(3)
            .checked_add(&ExactValue::from_int(2).checked_sqrt().unwrap())
            .unwrap();
        let inv = ExactValue::one().checked_div(&denom).unwrap();
        assert_eq!(inv.to_string(), "3/7 - √2/7");
    }

    #[test]
    fn handles_errors_without_panicking() {
        assert_eq!(
            ExactValue::from_int(5).checked_div(&ExactValue::zero()),
            Err(MathError::DivisionByZero)
        );
        assert_eq!(
            ExactValue::from_int(-4).checked_sqrt(),
            Err(MathError::NegativeSqrt)
        );
        assert_eq!(
            ExactValue::from_int(-2).checked_pow(&ExactValue::from_ratio(1, 4).unwrap()),
            Err(MathError::InvalidPower)
        );
        assert_eq!(
            ExactValue::from_int(-8).checked_pow(&ExactValue::from_ratio(1, 3).unwrap()),
            Ok(ExactValue::from_int(-2))
        );
    }

    #[test]
    fn supports_large_exact_integers_and_powers() {
        let big = ExactValue::from_decimal_str("100000000000000000000").unwrap();
        let root = big.checked_sqrt().unwrap();
        assert_eq!(root.to_string(), "10000000000");

        let half = ExactValue::from_ratio(1, 2).unwrap();
        let eight_pow_half = ExactValue::from_int(8).checked_pow(&half).unwrap();
        assert_eq!(eight_pow_half.to_string(), "2√2");
    }
}
