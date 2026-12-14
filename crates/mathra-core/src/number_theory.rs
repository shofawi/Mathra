use dashu::integer::IBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::methods::{AlgebraVisualTrace, EuclidRung, FactorTreeSplit, MethodStepsOutput};
use crate::steps::{LinearStep, LinearStepKind};

/// Maximum `n` allowed in factorial / permutation / combination to stay fast on mobile.
const MAX_COMBINATORIC_N: u64 = 500;

/// Deterministic Miller-Rabin primality test exact for all 64-bit unsigned integers.
#[must_use]
pub fn is_prime_u64(n: u64) -> bool {
    if n < 2 {
        return false;
    }
    const SMALL: [u64; 12] = [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37];
    for p in SMALL {
        if n == p {
            return true;
        }
        if n % p == 0 {
            return false;
        }
    }
    let mut d = n - 1;
    let mut s = 0u32;
    while d % 2 == 0 {
        d /= 2;
        s += 1;
    }
    for &a in &SMALL {
        if a >= n {
            continue;
        }
        let mut x = mod_pow_u64(a, d, n);
        if x == 1 || x == n - 1 {
            continue;
        }
        let mut composite = true;
        for _ in 1..s {
            x = ((x as u128 * x as u128) % n as u128) as u64;
            if x == n - 1 {
                composite = false;
                break;
            }
        }
        if composite {
            return false;
        }
    }
    true
}

fn mod_pow_u64(base: u64, mut exp: u64, modulus: u64) -> u64 {
    let mut result = 1u128;
    let mut b = (base % modulus) as u128;
    let m = modulus as u128;
    while exp > 0 {
        if exp & 1 == 1 {
            result = (result * b) % m;
        }
        b = (b * b) % m;
        exp >>= 1;
    }
    result as u64
}

fn gcd_u64(mut a: u64, mut b: u64) -> u64 {
    while b != 0 {
        let t = a % b;
        a = b;
        b = t;
    }
    a
}

fn pollard_rho(n: u64) -> u64 {
    if n % 2 == 0 {
        return 2;
    }
    for c in 1u64..100 {
        let f = |x: u64| (((x as u128 * x as u128) + c as u128) % n as u128) as u64;
        let mut x = 2u64;
        let mut y = 2u64;
        let mut d = 1u64;
        while d == 1 {
            x = f(x);
            y = f(f(y));
            d = gcd_u64(x.abs_diff(y), n);
        }
        if d != n {
            return d;
        }
    }
    n
}

fn factor_recursive(n: u64, out: &mut Vec<u64>) {
    if n <= 1 {
        return;
    }
    if is_prime_u64(n) {
        out.push(n);
        return;
    }
    let d = pollard_rho(n);
    if d == n {
        out.push(n);
        return;
    }
    factor_recursive(d, out);
    factor_recursive(n / d, out);
}

/// Factors `n >= 2` into sorted `(prime, exponent)` pairs using trial division + Pollard's rho.
#[must_use]
pub fn prime_factorize_u64(mut n: u64) -> Vec<(u64, u32)> {
    if n < 2 {
        return Vec::new();
    }
    let mut raw = Vec::new();
    let mut d = 2u64;
    while d * d <= n && d <= 10_000 {
        while n % d == 0 {
            raw.push(d);
            n /= d;
        }
        d += if d == 2 { 1 } else { 2 };
    }
    if n > 1 {
        factor_recursive(n, &mut raw);
    }
    raw.sort_unstable();
    let mut grouped: Vec<(u64, u32)> = Vec::new();
    for p in raw {
        if let Some(last) = grouped.last_mut()
            && last.0 == p
        {
            last.1 += 1;
        } else {
            grouped.push((p, 1));
        }
    }
    grouped
}

/// Extended Euclidean Algorithm: returns `(gcd, x, y)` such that `a*x + b*y = gcd`.
#[must_use]
pub fn extended_gcd_i128(a: i128, b: i128) -> (i128, i128, i128) {
    if b == 0 {
        return (a.abs(), if a < 0 { -1 } else { 1 }, 0);
    }
    let (g, x1, y1) = extended_gcd_i128(b, a % b);
    (g, y1, x1 - (a / b) * y1)
}

/// Computes `a⁻¹ mod m` if `gcd(a, m) == 1`.
pub fn mod_inverse_i128(a: i128, m: i128) -> Result<i128, MathError> {
    if m <= 1 {
        return Err(MathError::InvalidStepInput(
            "Modulus harus bilangan bulat lebih dari 1".into(),
        ));
    }
    let (g, x, _) = extended_gcd_i128(a.rem_euclid(m), m);
    if g != 1 {
        return Err(MathError::InvalidStepInput(format!(
            "Tidak ada invers modulo karena FPB({a}, {m}) = {g} ≠ 1"
        )));
    }
    Ok(x.rem_euclid(m))
}

/// Exact factorial `n!` via `dashu::IBig`.
pub fn exact_factorial(n: u64) -> Result<ExactValue, MathError> {
    if n > MAX_COMBINATORIC_N {
        return Err(MathError::ResourceLimitExceeded(format!(
            "Faktorial dibatasi hingga n ≤ {MAX_COMBINATORIC_N}"
        )));
    }
    let mut acc = IBig::ONE;
    for k in 2..=n {
        acc *= IBig::from(k);
    }
    Ok(ExactValue::from_int(acc))
}

/// Exact permutation `nPr = n! / (n - r)!`.
pub fn exact_npr(n: u64, r: u64) -> Result<ExactValue, MathError> {
    if r > n {
        return Ok(ExactValue::zero());
    }
    if n > MAX_COMBINATORIC_N {
        return Err(MathError::ResourceLimitExceeded(format!(
            "Permutasi dibatasi hingga n ≤ {MAX_COMBINATORIC_N}"
        )));
    }
    let mut acc = IBig::ONE;
    for k in (n - r + 1)..=n {
        acc *= IBig::from(k);
    }
    Ok(ExactValue::from_int(acc))
}

/// Exact combination `nCr = n! / (r! * (n - r)!)`.
pub fn exact_ncr(n: u64, r: u64) -> Result<ExactValue, MathError> {
    if r > n {
        return Ok(ExactValue::zero());
    }
    if n > MAX_COMBINATORIC_N {
        return Err(MathError::ResourceLimitExceeded(format!(
            "Kombinasi dibatasi hingga n ≤ {MAX_COMBINATORIC_N}"
        )));
    }
    let k = r.min(n - r);
    let mut acc = IBig::ONE;
    for i in 1..=k {
        acc = (acc * IBig::from(n - k + i)) / IBig::from(i);
    }
    Ok(ExactValue::from_int(acc))
}

/// Generates step-by-step prime factorization & Miller-Rabin primality proof for integer `n >= 2`,
/// emitting an animated `AlgebraVisualTrace::FactorTree` (Pohon Faktor SVG).
pub fn generate_prime_factor_steps(n: u64) -> Result<MethodStepsOutput, MathError> {
    if n < 2 {
        return Err(MathError::InvalidStepInput(
            "Faktorisasi prima memerlukan bilangan bulat ≥ 2".into(),
        ));
    }
    if is_prime_u64(n) {
        let summary = format!(r"{n}\ (\text{{bilangan prima}})");
        let steps = vec![
            LinearStep {
                kind: LinearStepKind::Initial,
                description: "Uji keprimaan Miller-Rabin deterministik".into(),
                left_latex: n.to_string(),
                right_latex: n.to_string(),
                sub_steps: Vec::new(),
            },
            LinearStep {
                kind: LinearStepKind::Conclude,
                description: format!("{n} hanya habis dibagi 1 dan dirinya sendiri"),
                left_latex: summary.clone(),
                right_latex: summary.clone(),
                sub_steps: Vec::new(),
            },
        ];
        return Ok(MethodStepsOutput::AlgebraVisual {
            method_title: "Faktorisasi Prima & Uji Prima".into(),
            summary_latex: summary,
            visual: AlgebraVisualTrace::FactorTree {
                n_str: n.to_string(),
                is_prime: true,
                splits: Vec::new(),
                factor_groups: vec![(n.to_string(), 1)],
                factorization_latex: n.to_string(),
                conclude_step: 1,
            },
            steps,
        });
    }

    let factors = prime_factorize_u64(n);
    let mut expanded_primes = Vec::new();
    for &(p, exp) in &factors {
        for _ in 0..exp {
            expanded_primes.push(p);
        }
    }

    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: "Pecah bertahap dengan faktor prima terkecil (Pohon Faktor)".into(),
        left_latex: n.to_string(),
        right_latex: n.to_string(),
        sub_steps: Vec::new(),
    }];

    // Classic factor tree stops once the remaining right child is itself prime!
    let mut splits = Vec::new();
    let mut rem = n;
    for (idx, &p) in expanded_primes.iter().enumerate() {
        let next = rem / p;
        let is_last_split = idx + 2 == expanded_primes.len();
        let step_idx = steps.len();
        steps.push(LinearStep {
            kind: LinearStepKind::DivideByCoefficient,
            description: if is_last_split {
                format!("Pecah {rem} = {p} × {next} (keduanya prima)")
            } else {
                format!("Bagi {rem} dengan faktor prima {p}")
            },
            left_latex: format!(r"{rem} \div {p}"),
            right_latex: next.to_string(),
            sub_steps: Vec::new(),
        });
        splits.push(FactorTreeSplit {
            step_idx,
            parent: rem.to_string(),
            prime_leaf: p.to_string(),
            quotient: next.to_string(),
            quotient_is_prime: is_last_split,
        });
        if is_last_split {
            break;
        }
        rem = next;
    }

    let summary = factors
        .iter()
        .map(|&(p, e)| if e == 1 { p.to_string() } else { format!("{p}^{{{e}}}") })
        .collect::<Vec<_>>()
        .join(r" \cdot ");
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Bentuk faktorisasi prima eksak".into(),
        left_latex: n.to_string(),
        right_latex: summary.clone(),
        sub_steps: Vec::new(),
    });

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Faktorisasi Prima (Pohon Faktor)".into(),
        summary_latex: summary.clone(),
        visual: AlgebraVisualTrace::FactorTree {
            n_str: n.to_string(),
            is_prime: false,
            splits,
            factor_groups: factors.into_iter().map(|(p, e)| (p.to_string(), e)).collect(),
            factorization_latex: format!("{n} = {summary}"),
            conclude_step,
        },
        steps,
    })
}

/// Generates step-by-step Extended Euclidean Algorithm (`egcd(a, b)` -> `ax + by = gcd`).
pub fn generate_egcd_steps(a: i128, b: i128) -> Result<MethodStepsOutput, MathError> {
    if a == 0 && b == 0 {
        return Err(MathError::InvalidStepInput(
            "FPB(0, 0) tidak terdefinisi".into(),
        ));
    }
    let (g, x, y) = extended_gcd_i128(a, b);
    let mut steps = vec![LinearStep {
        kind: LinearStepKind::Initial,
        description: format!("Cari FPB({a}, {b}) dan koefisien Bézout ax + by = FPB"),
        left_latex: format!(r"\gcd({a}, {b})"),
        right_latex: format!(r"\gcd({a}, {b})"),
        sub_steps: Vec::new(),
    }];

    let mut r0 = a.abs();
    let mut r1 = b.abs();
    let mut rungs = Vec::new();
    while r1 != 0 {
        let q = r0 / r1;
        let rem = r0 % r1;
        let step_idx = steps.len();
        steps.push(LinearStep {
            kind: LinearStepKind::CombineLikeTerms,
            description: format!("Pembagian Euclid: {r0} = {q}·{r1} + {rem}"),
            left_latex: r0.to_string(),
            right_latex: format!(r"{q} \cdot {r1} + {rem}"),
            sub_steps: Vec::new(),
        });
        rungs.push(EuclidRung {
            step_idx,
            dividend: r0.to_string(),
            divisor: r1.to_string(),
            quotient: q.to_string(),
            remainder: rem.to_string(),
            is_zero_rem: rem == 0,
        });
        r0 = r1;
        r1 = rem;
    }

    let summary = format!(r"\gcd = {g},\ ({a})({x}) + ({b})({y}) = {g}");
    let conclude_step = steps.len();
    steps.push(LinearStep {
        kind: LinearStepKind::Conclude,
        description: "Identitas Bézout hasil substitusi balik Euclid".into(),
        left_latex: summary.clone(),
        right_latex: summary.clone(),
        sub_steps: Vec::new(),
    });

    Ok(MethodStepsOutput::AlgebraVisual {
        method_title: "Algoritma Euclid Diperluas (Bézout)".into(),
        summary_latex: summary.clone(),
        visual: AlgebraVisualTrace::EuclidLadder {
            a_str: a.to_string(),
            b_str: b.to_string(),
            gcd_str: g.to_string(),
            x_str: x.to_string(),
            y_str: y.to_string(),
            rungs,
            bezout_latex: format!("({a})({x}) + ({b})({y}) = {g}"),
            conclude_step,
        },
        steps,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn prime_factorization_egcd_modinv_and_combinatorics_are_exact() {
        assert!(is_prime_u64(1_000_000_007));
        assert!(!is_prime_u64(1_000_000_009 * 3));
        assert_eq!(prime_factorize_u64(360), vec![(2, 3), (3, 2), (5, 1)]);
        assert!(matches!(
            generate_prime_factor_steps(360).unwrap(),
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::FactorTree {
                    is_prime: false,
                    ref splits,
                    ..
                },
                ..
            } if splits.len() == 5
                && splits[0].prime_leaf == "2"
                && splits[0].quotient == "180"
                && splits[4].prime_leaf == "3"
                && splits[4].quotient == "5"
                && splits[4].quotient_is_prime
        ));
        assert!(matches!(
            generate_prime_factor_steps(97).unwrap(),
            MethodStepsOutput::AlgebraVisual {
                visual: AlgebraVisualTrace::FactorTree {
                    is_prime: true,
                    ref splits,
                    ..
                },
                ..
            } if splits.is_empty()
        ));

        let (g, x, y) = extended_gcd_i128(240, 46);
        assert_eq!(g, 2);
        assert_eq!(240 * x + 46 * y, 2);

        let inv = mod_inverse_i128(17, 3120).unwrap();
        assert_eq!((17 * inv) % 3120, 1);

        assert_eq!(exact_factorial(10).unwrap(), ExactValue::from_int(3_628_800));
        assert_eq!(exact_ncr(10, 3).unwrap(), ExactValue::from_int(120));
        assert_eq!(exact_npr(10, 3).unwrap(), ExactValue::from_int(720));
    }
}
