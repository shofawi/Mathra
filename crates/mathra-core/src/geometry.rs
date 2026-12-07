use nalgebra::Vector2;
use serde::{Deserialize, Serialize};

use crate::error::MathError;
use crate::exact::ExactValue;

/// Exact 2D Cartesian point `(x, y)`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Point2D {
    pub x: ExactValue,
    pub y: ExactValue,
}

impl Point2D {
    #[must_use]
    pub fn new(x: ExactValue, y: ExactValue) -> Self {
        Self { x, y }
    }

    #[must_use]
    pub fn from_ints(x: i64, y: i64) -> Self {
        Self {
            x: ExactValue::from_int(x),
            y: ExactValue::from_int(y),
        }
    }

    #[must_use]
    pub fn to_nalgebra(&self) -> Vector2<f64> {
        Vector2::new(self.x.to_f64(), self.y.to_f64())
    }
}

/// Exact slope of a 2D line segment.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum Slope {
    Finite(ExactValue),
    Vertical,
}

/// Exact equation of the line passing through two distinct points.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum LineEquation {
    SlopeIntercept {
        slope: ExactValue,
        intercept: ExactValue,
    },
    Vertical {
        x: ExactValue,
    },
}

/// Complete live geometric analysis between two points `A` and `B`
/// (drives the Δx/Δy projection triangle, distance, slope, midpoint, and angle HUD).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct SegmentAnalysis {
    pub dx: ExactValue,
    pub dy: ExactValue,
    pub distance_exact: ExactValue,
    pub distance_f64: f64,
    pub slope: Slope,
    pub midpoint: Point2D,
    pub angle_rad: f64,
    pub angle_deg: f64,
    pub line_equation: Option<LineEquation>,
}

/// Computes exact distance, Δx, Δy, slope, midpoint, inclination angle, and line equation
/// between two 2D points `a` and `b`.
pub fn analyze_segment(a: &Point2D, b: &Point2D) -> Result<SegmentAnalysis, MathError> {
    let dx = b.x.checked_sub(&a.x)?;
    let dy = b.y.checked_sub(&a.y)?;

    let dx_sq = dx.checked_mul(&dx)?;
    let dy_sq = dy.checked_mul(&dy)?;
    let dist_sq = dx_sq.checked_add(&dy_sq)?;
    let distance_exact = dist_sq.checked_sqrt()?;
    let distance_f64 = distance_exact.to_f64();

    let two = ExactValue::from_int(2);
    let mid_x = a.x.checked_add(&b.x)?.checked_div(&two)?;
    let mid_y = a.y.checked_add(&b.y)?.checked_div(&two)?;
    let midpoint = Point2D::new(mid_x, mid_y);

    let (slope, line_equation) = if dx.is_zero() {
        if dy.is_zero() {
            (Slope::Vertical, None)
        } else {
            (
                Slope::Vertical,
                Some(LineEquation::Vertical { x: a.x.clone() }),
            )
        }
    } else {
        let m = dy.checked_div(&dx)?;
        let c = a.y.checked_sub(&m.checked_mul(&a.x)?)?;
        (
            Slope::Finite(m.clone()),
            Some(LineEquation::SlopeIntercept {
                slope: m,
                intercept: c,
            }),
        )
    };

    let v = Vector2::new(dx.to_f64(), dy.to_f64());
    let angle_rad = v.y.atan2(v.x);
    let angle_deg = angle_rad.to_degrees();

    Ok(SegmentAnalysis {
        dx,
        dy,
        distance_exact,
        distance_f64,
        slope,
        midpoint,
        angle_rad,
        angle_deg,
        line_equation,
    })
}

/// Exact 2D vector with `nalgebra` interoperability.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Vec2D {
    pub x: ExactValue,
    pub y: ExactValue,
}

impl Vec2D {
    #[must_use]
    pub fn new(x: ExactValue, y: ExactValue) -> Self {
        Self { x, y }
    }

    #[must_use]
    pub fn from_ints(x: i64, y: i64) -> Self {
        Self {
            x: ExactValue::from_int(x),
            y: ExactValue::from_int(y),
        }
    }

    #[must_use]
    pub fn zero() -> Self {
        Self {
            x: ExactValue::zero(),
            y: ExactValue::zero(),
        }
    }

    #[must_use]
    pub fn to_nalgebra(&self) -> Vector2<f64> {
        Vector2::new(self.x.to_f64(), self.y.to_f64())
    }

    pub fn add(&self, other: &Self) -> Result<Self, MathError> {
        Ok(Self {
            x: self.x.checked_add(&other.x)?,
            y: self.y.checked_add(&other.y)?,
        })
    }

    pub fn sub(&self, other: &Self) -> Result<Self, MathError> {
        Ok(Self {
            x: self.x.checked_sub(&other.x)?,
            y: self.y.checked_sub(&other.y)?,
        })
    }

    pub fn scale(&self, k: &ExactValue) -> Result<Self, MathError> {
        Ok(Self {
            x: self.x.checked_mul(k)?,
            y: self.y.checked_mul(k)?,
        })
    }

    /// Computes the resultant (vector sum) of a slice of 2D vectors.
    pub fn resultant(vectors: &[Self]) -> Result<Self, MathError> {
        let mut acc = Self::zero();
        for v in vectors {
            acc = acc.add(v)?;
        }
        Ok(acc)
    }

    /// Exact Euclidean magnitude `||v|| = √(x^2 + y^2)`.
    pub fn magnitude_exact(&self) -> Result<ExactValue, MathError> {
        let sq = self
            .x
            .checked_mul(&self.x)?
            .checked_add(&self.y.checked_mul(&self.y)?)?;
        sq.checked_sqrt()
    }

    /// Floating-point magnitude computed via `nalgebra::Vector2::norm`.
    #[must_use]
    pub fn magnitude_f64(&self) -> f64 {
        self.to_nalgebra().norm()
    }

    /// Exact dot product `u · v = u_x * v_x + u_y * v_y`.
    pub fn dot(&self, other: &Self) -> Result<ExactValue, MathError> {
        let px = self.x.checked_mul(&other.x)?;
        let py = self.y.checked_mul(&other.y)?;
        px.checked_add(&py)
    }

    /// Exact 2D scalar cross product (determinant) `u_x * v_y - u_y * v_x`.
    pub fn cross_z(&self, other: &Self) -> Result<ExactValue, MathError> {
        let a = self.x.checked_mul(&other.y)?;
        let b = self.y.checked_mul(&other.x)?;
        a.checked_sub(&b)
    }

    /// Angle between two non-zero vectors in degrees `[0, 180]` via `nalgebra`.
    pub fn angle_between_deg(&self, other: &Self) -> Result<f64, MathError> {
        let a = self.to_nalgebra();
        let b = other.to_nalgebra();
        if a.norm() == 0.0 || b.norm() == 0.0 {
            return Err(MathError::DivisionByZero);
        }
        Ok(a.angle(&b).to_degrees())
    }

    /// Exact orthogonal projection of `self` onto non-zero vector `onto`.
    pub fn project_onto(&self, onto: &Self) -> Result<Self, MathError> {
        let denom = onto.dot(onto)?;
        if denom.is_zero() {
            return Err(MathError::DivisionByZero);
        }
        let coeff = self.dot(onto)?.checked_div(&denom)?;
        onto.scale(&coeff)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn segment_analysis_produces_exact_radical_distance_and_slope() {
        let a = Point2D::from_ints(1, 2);
        let b = Point2D::from_ints(3, 5);
        let seg = analyze_segment(&a, &b).unwrap();

        assert_eq!(seg.dx, ExactValue::from_int(2));
        assert_eq!(seg.dy, ExactValue::from_int(3));
        assert_eq!(seg.distance_exact.to_string(), "√13");
        assert!((seg.distance_f64 - 13.0_f64.sqrt()).abs() < 1e-12);
        assert_eq!(seg.slope, Slope::Finite(ExactValue::from_ratio(3, 2).unwrap()));
        assert_eq!(seg.midpoint.x, ExactValue::from_int(2));
        assert_eq!(seg.midpoint.y, ExactValue::from_ratio(7, 2).unwrap());
        assert_eq!(
            seg.line_equation,
            Some(LineEquation::SlopeIntercept {
                slope: ExactValue::from_ratio(3, 2).unwrap(),
                intercept: ExactValue::from_ratio(1, 2).unwrap(),
            })
        );
    }

    #[test]
    fn vertical_segment_reports_vertical_slope_without_div_zero() {
        let a = Point2D::from_ints(4, -2);
        let b = Point2D::from_ints(4, 6);
        let seg = analyze_segment(&a, &b).unwrap();

        assert_eq!(seg.slope, Slope::Vertical);
        assert_eq!(seg.distance_exact, ExactValue::from_int(8));
        assert_eq!(
            seg.line_equation,
            Some(LineEquation::Vertical {
                x: ExactValue::from_int(4)
            })
        );
        assert!((seg.angle_deg - 90.0).abs() < 1e-12);
    }

    #[test]
    fn vectors_compute_exact_resultant_dot_projection_and_angle() {
        let u = Vec2D::from_ints(3, 0);
        let v = Vec2D::from_ints(0, 4);
        let r = Vec2D::resultant(&[u.clone(), v.clone()]).unwrap();

        assert_eq!(r, Vec2D::from_ints(3, 4));
        assert_eq!(r.magnitude_exact().unwrap(), ExactValue::from_int(5));
        assert_eq!(u.dot(&v).unwrap(), ExactValue::zero());
        assert_eq!(u.cross_z(&v).unwrap(), ExactValue::from_int(12));
        assert!((u.angle_between_deg(&v).unwrap() - 90.0).abs() < 1e-12);

        // Projection of (3, 4) onto (1, 1) is (7/2, 7/2).
        let diag = Vec2D::from_ints(1, 1);
        let proj = r.project_onto(&diag).unwrap();
        assert_eq!(proj.x, ExactValue::from_ratio(7, 2).unwrap());
        assert_eq!(proj.y, ExactValue::from_ratio(7, 2).unwrap());
    }
}
