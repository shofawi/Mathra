use std::collections::BTreeMap;

use nalgebra::{DMatrix, DVector};
use serde::{Deserialize, Serialize};
use statrs::distribution::{Continuous, ContinuousCDF, Normal};
use statrs::statistics::{Data, Max, Min, OrderStatistics};

use crate::error::MathError;

/// Numerically stable Welford running variance summary.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct WelfordStats {
    pub count: usize,
    pub mean: f64,
    pub population_variance: f64,
    pub population_std_dev: f64,
    pub sample_variance: Option<f64>,
    pub sample_std_dev: Option<f64>,
}

/// Computes mean, population variance/std-dev, and sample variance/std-dev using
/// Welford's single-pass algorithm (immune to catastrophic cancellation on large offsets).
pub fn welford_stats(data: &[f64]) -> Result<WelfordStats, MathError> {
    validate_finite_non_empty(data)?;

    let mut count: usize = 0;
    let mut mean: f64 = 0.0;
    let mut m2: f64 = 0.0;

    for &x in data {
        count += 1;
        let delta = x - mean;
        mean += delta / (count as f64);
        let delta2 = x - mean;
        m2 += delta * delta2;
    }

    let pop_var = (m2 / (count as f64)).max(0.0);
    let sample_var = if count > 1 {
        Some((m2 / ((count - 1) as f64)).max(0.0))
    } else {
        None
    };

    Ok(WelfordStats {
        count,
        mean,
        population_variance: pop_var,
        population_std_dev: pop_var.sqrt(),
        sample_variance: sample_var,
        sample_std_dev: sample_var.map(f64::sqrt),
    })
}

/// Quartile convention used for Box Plot calculations.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum QuartileMethod {
    /// Median of lower and upper halves (excluding the median for odd `n`),
    /// matching standard Indonesian SMP–SMA textbook definitions.
    TukeyExclusive,
    /// Continuous median-unbiased quantile estimator (Hyndman–Fan R-8 via `statrs`).
    ContinuousR8,
}

/// Full descriptive statistics summary & Tukey Box Plot metrics for a 1D dataset.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct StatsSummary {
    pub count: usize,
    pub sum: f64,
    pub min: f64,
    pub max: f64,
    pub range: f64,
    pub mean: f64,
    pub median: f64,
    pub modes: Vec<f64>,
    pub q1: f64,
    pub q3: f64,
    pub iqr: f64,
    pub whisker_low: f64,
    pub whisker_high: f64,
    pub outliers: Vec<f64>,
    pub population_variance: f64,
    pub population_std_dev: f64,
    pub sample_variance: Option<f64>,
    pub sample_std_dev: Option<f64>,
}

/// Computes descriptive statistics (mean, median, modes, quartiles/IQR, Welford variance/std-dev,
/// and Tukey box-plot whiskers/outliers) using [`QuartileMethod::TukeyExclusive`].
pub fn summarize(data: &[f64]) -> Result<StatsSummary, MathError> {
    summarize_with_method(data, QuartileMethod::TukeyExclusive)
}

/// Computes descriptive statistics with an explicit [`QuartileMethod`].
pub fn summarize_with_method(
    data: &[f64],
    quartile_method: QuartileMethod,
) -> Result<StatsSummary, MathError> {
    let welford = welford_stats(data)?;
    let sum: f64 = data.iter().copied().sum();

    let mut stat_data = Data::new(data.to_vec());
    let min = stat_data.min();
    let max = stat_data.max();
    let median = stat_data.median();

    let (q1, q3) = match quartile_method {
        QuartileMethod::TukeyExclusive => {
            let mut sorted = data.to_vec();
            sorted.sort_by(f64::total_cmp);
            tukey_exclusive_quartiles(&sorted)
        }
        QuartileMethod::ContinuousR8 => (stat_data.lower_quartile(), stat_data.upper_quartile()),
    };
    let iqr = q3 - q1;

    let lower_fence = q1 - 1.5 * iqr;
    let upper_fence = q3 + 1.5 * iqr;

    let mut whisker_low = max;
    let mut whisker_high = min;
    let mut outliers = Vec::new();

    for &x in data {
        if x < lower_fence || x > upper_fence {
            outliers.push(x);
        } else {
            if x < whisker_low {
                whisker_low = x;
            }
            if x > whisker_high {
                whisker_high = x;
            }
        }
    }
    outliers.sort_by(f64::total_cmp);

    let modes = compute_modes(data);

    Ok(StatsSummary {
        count: welford.count,
        sum,
        min,
        max,
        range: max - min,
        mean: welford.mean,
        median,
        modes,
        q1,
        q3,
        iqr,
        whisker_low,
        whisker_high,
        outliers,
        population_variance: welford.population_variance,
        population_std_dev: welford.population_std_dev,
        sample_variance: welford.sample_variance,
        sample_std_dev: welford.sample_std_dev,
    })
}

/// Single histogram bin `[start, end)` (the final bin is closed `[start, end]`).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct HistogramBin {
    pub start: f64,
    pub end: f64,
    pub count: usize,
}

/// Builds a structured histogram. If `bin_count` is `None`, uses Sturges' formula `ceil(log2(n) + 1)`.
pub fn build_histogram(
    data: &[f64],
    bin_count: Option<usize>,
) -> Result<Vec<HistogramBin>, MathError> {
    validate_finite_non_empty(data)?;

    let mut min = f64::INFINITY;
    let mut max = f64::NEG_INFINITY;
    for &x in data {
        if x < min {
            min = x;
        }
        if x > max {
            max = x;
        }
    }

    if (max - min).abs() < f64::EPSILON {
        return Ok(vec![HistogramBin {
            start: min - 0.5,
            end: max + 0.5,
            count: data.len(),
        }]);
    }

    let k = bin_count
        .unwrap_or_else(|| ((data.len() as f64).log2().ceil() as usize) + 1)
        .max(1);
    let width = (max - min) / (k as f64);

    let mut counts = vec![0usize; k];
    for &x in data {
        let raw_idx = ((x - min) / width).floor() as isize;
        let idx = raw_idx.clamp(0, (k - 1) as isize) as usize;
        counts[idx] += 1;
    }

    let bins = counts
        .into_iter()
        .enumerate()
        .map(|(i, count)| HistogramBin {
            start: min + (i as f64) * width,
            end: if i + 1 == k {
                max
            } else {
                min + ((i + 1) as f64) * width
            },
            count,
        })
        .collect();

    Ok(bins)
}

/// Result of a linear or polynomial least-squares regression `y = c0 + c1*x + ... + cd*x^d`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RegressionResult {
    pub degree: usize,
    /// Standard-basis coefficients ordered from constant term `c0` up to `x^degree`.
    pub coefficients: Vec<f64>,
    /// Coefficient of determination `R^2` in `(-∞, 1]`.
    pub r_squared: f64,
    /// Root mean squared error.
    pub rmse: f64,
    /// Centering parameters used internally by [`Self::predict`] to avoid catastrophic
    /// cancellation on large-offset `x` datasets.
    x_mean: f64,
    x_scale: f64,
    centered_coefficients: Vec<f64>,
}

impl RegressionResult {
    /// Evaluates the fitted polynomial at `x` using Horner's method in centered coordinates
    /// for full numerical stability even on large-offset datasets.
    #[must_use]
    pub fn predict(&self, x: f64) -> f64 {
        let u = (x - self.x_mean) / self.x_scale;
        let mut acc = 0.0;
        for &c in self.centered_coefficients.iter().rev() {
            acc = acc * u + c;
        }
        acc
    }
}

/// Fits a linear regression `y = c0 + c1 * x` via Householder QR decomposition.
pub fn linear_regression(points: &[(f64, f64)]) -> Result<RegressionResult, MathError> {
    polynomial_regression(points, 1)
}

/// Fits a degree-`degree` polynomial regression via Householder QR decomposition (`nalgebra`),
/// avoiding the squared condition number of normal equations.
pub fn polynomial_regression(
    points: &[(f64, f64)],
    degree: usize,
) -> Result<RegressionResult, MathError> {
    let n = points.len();
    let cols = degree + 1;
    if n < cols {
        return Err(MathError::InvalidStepInput(format!(
            "need at least {cols} points for degree-{degree} regression, got {n}"
        )));
    }
    for &(x, y) in points {
        if !x.is_finite() || !y.is_finite() {
            return Err(MathError::InvalidNumber(format!("({x}, {y})")));
        }
    }

    // Center & scale x for superior conditioning on large-offset x values, then transform back,
    // OR solve directly via QR on centered coordinates and expand polynomial back to original x.
    // Direct QR on Vandermonde works accurately for school/college ranges; centering further improves stability.
    let x_mean = points.iter().map(|&(x, _)| x).sum::<f64>() / (n as f64);
    let x_scale = points
        .iter()
        .map(|&(x, _)| (x - x_mean).abs())
        .fold(0.0_f64, f64::max);
    let scale = if x_scale > 1e-12 { x_scale } else { 1.0 };

    let mut vandermonde = DMatrix::<f64>::zeros(n, cols);
    let mut y_vec = DVector::<f64>::zeros(n);
    for (row, &(x, y)) in points.iter().enumerate() {
        let u = (x - x_mean) / scale;
        let mut power = 1.0;
        for col in 0..cols {
            vandermonde[(row, col)] = power;
            power *= u;
        }
        y_vec[row] = y;
    }

    let qr = vandermonde.qr();
    let q = qr.q();
    let r_full = qr.r();
    let r = r_full.view((0, 0), (cols, cols));
    let qty = q.transpose() * &y_vec;
    let rhs = qty.rows(0, cols);

    // Solve upper-triangular R * c_u = Q^T * y by back substitution.
    let mut c_u = vec![0.0_f64; cols];
    for i in (0..cols).rev() {
        let diag = r[(i, i)];
        if diag.abs() < 1e-12 {
            return Err(MathError::InvalidStepInput(
                "regression matrix is singular (collinear or duplicate x values)".to_string(),
            ));
        }
        let mut sum = rhs[i];
        for j in (i + 1)..cols {
            sum -= r[(i, j)] * c_u[j];
        }
        c_u[i] = sum / diag;
    }

    // Convert polynomial in `u = (x - x_mean) / scale` back into standard basis `c0 + c1*x + ...`.
    let coefficients = unscale_polynomial(&c_u, x_mean, scale);

    let y_mean = y_vec.iter().copied().sum::<f64>() / (n as f64);
    let mut ss_res = 0.0;
    let mut ss_tot = 0.0;

    let temp = RegressionResult {
        degree,
        coefficients: coefficients.clone(),
        r_squared: 0.0,
        rmse: 0.0,
        x_mean,
        x_scale: scale,
        centered_coefficients: c_u.clone(),
    };

    for &(x, y) in points {
        let pred = temp.predict(x);
        ss_res += (y - pred).powi(2);
        ss_tot += (y - y_mean).powi(2);
    }

    let r_squared = if ss_tot < 1e-18 {
        if ss_res < 1e-18 { 1.0 } else { 0.0 }
    } else {
        1.0 - (ss_res / ss_tot)
    };
    let rmse = (ss_res / (n as f64)).sqrt();

    Ok(RegressionResult {
        degree,
        coefficients,
        r_squared,
        rmse,
        x_mean,
        x_scale: scale,
        centered_coefficients: c_u,
    })
}

/// Converts `Σ c_k * ((x - mu) / s)^k` into standard polynomial coefficients `Σ a_j * x^j`.
fn unscale_polynomial(c_u: &[f64], mu: f64, scale: f64) -> Vec<f64> {
    let deg = c_u.len() - 1;
    let mut acc = vec![0.0_f64; deg + 1];
    // Basis polynomial `p_k(x) = ((x - mu) / scale)^k`.
    let mut basis = vec![0.0_f64; deg + 1];
    basis[0] = 1.0;

    for (k, &ck) in c_u.iter().enumerate() {
        for j in 0..=k {
            acc[j] += ck * basis[j];
        }
        if k < deg {
            // Multiply `basis` by `(x - mu) / scale`.
            let mut next = vec![0.0_f64; deg + 1];
            for j in 0..=k {
                next[j] -= basis[j] * mu / scale;
                next[j + 1] += basis[j] / scale;
            }
            basis = next;
        }
    }

    acc
}

/// Normal distribution z-score and tail/interval probability result.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct NormalProbResult {
    pub mean: f64,
    pub std_dev: f64,
    pub mode: String,
    pub x1: f64,
    pub x2: Option<f64>,
    pub z1: f64,
    pub z2: Option<f64>,
    pub probability: f64,
    pub percent: f64,
    pub pdf_x1: f64,
}

/// Computes exact Normal CDF probability (`lte`, `gte`, or `between`) and z-scores via `statrs`.
pub fn compute_normal_probability(
    mean: f64,
    std_dev: f64,
    mode: &str,
    x1: f64,
    x2: Option<f64>,
) -> Result<NormalProbResult, MathError> {
    if !mean.is_finite() || !std_dev.is_finite() || !x1.is_finite() {
        return Err(MathError::InvalidNumber("nilai distribusi harus berhingga".to_string()));
    }
    if std_dev <= 0.0 {
        return Err(MathError::InvalidStepInput(
            "simpangan baku (σ) harus lebih besar dari 0".to_string(),
        ));
    }
    let dist = Normal::new(mean, std_dev)
        .map_err(|e| MathError::InvalidStepInput(format!("parameter normal tidak valid: {e}")))?;

    let (eff_mode, lo, hi, prob) = match mode {
        "gte" => ("gte".to_string(), x1, None, 1.0 - dist.cdf(x1)),
        "between" => {
            let b = x2.ok_or_else(|| {
                MathError::InvalidStepInput("batas kedua x2 wajib diisi untuk rentang".to_string())
            })?;
            if !b.is_finite() {
                return Err(MathError::InvalidNumber(b.to_string()));
            }
            let (a, b_hi) = if x1 <= b { (x1, b) } else { (b, x1) };
            (
                "between".to_string(),
                a,
                Some(b_hi),
                (dist.cdf(b_hi) - dist.cdf(a)).clamp(0.0, 1.0),
            )
        }
        _ => ("lte".to_string(), x1, None, dist.cdf(x1)),
    };

    let z1 = (lo - mean) / std_dev;
    let z2 = hi.map(|v| (v - mean) / std_dev);
    let probability = prob.clamp(0.0, 1.0);

    Ok(NormalProbResult {
        mean,
        std_dev,
        mode: eff_mode,
        x1: lo,
        x2: hi,
        z1,
        z2,
        probability,
        percent: probability * 100.0,
        pdf_x1: dist.pdf(lo),
    })
}

fn sorted_median(sorted: &[f64]) -> f64 {
    let n = sorted.len();
    if n == 0 {
        return f64::NAN;
    }
    if n % 2 == 1 {
        sorted[n / 2]
    } else {
        0.5 * (sorted[n / 2 - 1] + sorted[n / 2])
    }
}

fn tukey_exclusive_quartiles(sorted: &[f64]) -> (f64, f64) {
    let n = sorted.len();
    if n <= 1 {
        let v = sorted.first().copied().unwrap_or(f64::NAN);
        return (v, v);
    }
    let mid = n / 2;
    let lower = &sorted[..mid];
    let upper = if n % 2 == 1 {
        &sorted[mid + 1..]
    } else {
        &sorted[mid..]
    };
    (sorted_median(lower), sorted_median(upper))
}

fn validate_finite_non_empty(data: &[f64]) -> Result<(), MathError> {
    if data.is_empty() {
        return Err(MathError::InvalidStepInput(
            "dataset must not be empty".to_string(),
        ));
    }
    for &x in data {
        if !x.is_finite() {
            return Err(MathError::InvalidNumber(x.to_string()));
        }
    }
    Ok(())
}

fn compute_modes(data: &[f64]) -> Vec<f64> {
    let mut counts: BTreeMap<u64, (f64, usize)> = BTreeMap::new();
    for &raw in data {
        let normalized = if raw == 0.0 { 0.0 } else { raw };
        let key = normalized.to_bits();
        counts
            .entry(key)
            .and_modify(|(_, c)| *c += 1)
            .or_insert((normalized, 1));
    }

    let max_freq = counts.values().map(|&(_, c)| c).max().unwrap_or(0);
    if max_freq <= 1 && data.len() > 1 {
        return Vec::new();
    }

    let mut modes: Vec<f64> = counts
        .values()
        .filter(|&&(_, c)| c == max_freq)
        .map(|&(v, _)| v)
        .collect();
    modes.sort_by(f64::total_cmp);
    modes
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn welford_survives_catastrophic_cancellation_on_huge_offset() {
        let base = 1e9_f64;
        let data = [base + 1.0, base + 2.0, base + 3.0];
        let w = welford_stats(&data).unwrap();

        assert!((w.mean - (base + 2.0)).abs() < 1e-6);
        assert!(
            (w.sample_variance.unwrap() - 1.0).abs() < 1e-9,
            "expected sample variance 1.0, got {:?}",
            w.sample_variance
        );
        assert!((w.population_variance - (2.0 / 3.0)).abs() < 1e-9);
    }

    #[test]
    fn summary_statistics_and_box_plot_outliers_are_accurate() {
        let data = [2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0, 30.0];
        let s = summarize(&data).unwrap();

        assert_eq!(s.count, 9);
        assert_eq!(s.min, 2.0);
        assert_eq!(s.max, 30.0);
        assert_eq!(s.median, 5.0);
        assert_eq!(s.modes, vec![4.0]);
        assert_eq!(s.outliers, vec![30.0]);
        assert_eq!(s.whisker_low, 2.0);
        assert_eq!(s.whisker_high, 9.0);
    }

    #[test]
    fn qr_linear_and_polynomial_regression_fit_accurately() {
        // Exact line: y = 3 + 2x
        let line_pts = [(1.0, 5.0), (2.0, 7.0), (3.0, 9.0), (4.0, 11.0)];
        let lin = linear_regression(&line_pts).unwrap();
        assert!((lin.coefficients[0] - 3.0).abs() < 1e-10);
        assert!((lin.coefficients[1] - 2.0).abs() < 1e-10);
        assert!((lin.r_squared - 1.0).abs() < 1e-12);
        assert!(lin.rmse < 1e-12);

        // Exact parabola: y = 1 - 2x + 3x^2
        let quad_pts: Vec<(f64, f64)> = (-3..=4)
            .map(|i| {
                let x = i as f64;
                (x, 1.0 - 2.0 * x + 3.0 * x * x)
            })
            .collect();
        let quad = polynomial_regression(&quad_pts, 2).unwrap();
        assert!((quad.coefficients[0] - 1.0).abs() < 1e-10);
        assert!((quad.coefficients[1] + 2.0).abs() < 1e-10);
        assert!((quad.coefficients[2] - 3.0).abs() < 1e-10);
        assert!((quad.r_squared - 1.0).abs() < 1e-12);
    }

    #[test]
    fn histogram_preserves_total_count_and_handles_constant_data() {
        let data = [1.0, 2.0, 2.5, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0, 10.0];
        let bins = build_histogram(&data, Some(5)).unwrap();
        assert_eq!(bins.len(), 5);
        assert_eq!(bins.iter().map(|b| b.count).sum::<usize>(), data.len());

        let const_bins = build_histogram(&[5.0, 5.0, 5.0], None).unwrap();
        assert_eq!(const_bins.len(), 1);
        assert_eq!(const_bins[0].count, 3);
    }

    #[test]
    fn normal_distribution_probability_matches_empirical_rule() {
        let mid = compute_normal_probability(0.0, 1.0, "lte", 0.0, None).unwrap();
        assert!((mid.probability - 0.5).abs() < 1e-10);
        assert!((mid.z1 - 0.0).abs() < 1e-10);

        let one_sigma = compute_normal_probability(100.0, 15.0, "between", 85.0, Some(115.0)).unwrap();
        assert!((one_sigma.percent - 68.268949).abs() < 1e-3);
        assert!((one_sigma.z1 + 1.0).abs() < 1e-10);
        assert!((one_sigma.z2.unwrap() - 1.0).abs() < 1e-10);

        let tail = compute_normal_probability(0.0, 1.0, "gte", 1.96, None).unwrap();
        assert!((tail.probability - 0.025).abs() < 1e-3);

        assert!(compute_normal_probability(0.0, 0.0, "lte", 1.0, None).is_err());
    }
}
