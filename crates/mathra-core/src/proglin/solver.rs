//! Exact `RBig` 2D linear programming geometry engine (zero `f64` in math core).

use std::cmp::Ordering;

use dashu::float::DBig;
use dashu::integer::IBig;
use dashu::rational::RBig;

use super::{
    ConstraintRel, LinearConstraint, LinearObjective, LpStatus, ParsedProglin,
};

#[derive(Debug, Clone)]
pub(crate) struct HalfSpace {
    /// Normalized to `a * u + b * v <= d`
    pub a: RBig,
    pub b: RBig,
    pub d: RBig,
    pub strict: bool,
}

#[derive(Debug, Clone)]
pub(crate) struct ExactCorner {
    pub u: RBig,
    pub v: RBig,
    pub z: RBig,
    pub is_optimal: bool,
    /// Indices into `problem.constraints` whose boundary lines intersected to produce this corner.
    pub from_pair: Option<(usize, usize)>,
}

#[derive(Debug, Clone)]
pub(crate) struct SolvedProglin {
    pub status: LpStatus,
    pub corners: Vec<ExactCorner>,
    pub optimal_indices: Vec<usize>,
    pub opt_z: Option<RBig>,
    /// Representative recession direction `(ru, rv)` when `status == LpStatus::Unbounded`.
    pub unbounded_ray: Option<(RBig, RBig)>,
    /// True if feasible region has at least one valid recession ray (even when optimum is finite).
    pub region_unbounded: bool,
    /// Clipped 2D polygon for SVG preview (includes unbounded regions clipped to display box).
    pub display_polygon: Vec<(f64, f64)>,
}

pub(crate) fn rbig_to_f64(r: &RBig) -> f64 {
    let n: f64 = r.numerator().to_string().parse().unwrap_or(0.0);
    let d: f64 = r.denominator().to_string().parse().unwrap_or(1.0);
    if d == 0.0 || !n.is_finite() || !d.is_finite() {
        // Fallback through arbitrary-precision decimal for very large numerators/denominators
        let dec = DBig::from(r.numerator().clone()).with_precision(20).value()
            / DBig::from(r.denominator().clone()).with_precision(20).value();
        return dec.to_string().parse::<f64>().unwrap_or(0.0);
    }
    n / d
}

pub(crate) fn build_half_spaces(constraints: &[LinearConstraint]) -> Vec<HalfSpace> {
    let mut out = Vec::with_capacity(constraints.len() + 2);
    for c in constraints {
        match c.rel {
            ConstraintRel::Le => out.push(HalfSpace {
                a: c.a.clone(),
                b: c.b.clone(),
                d: c.rhs.clone(),
                strict: false,
            }),
            ConstraintRel::Lt => out.push(HalfSpace {
                a: c.a.clone(),
                b: c.b.clone(),
                d: c.rhs.clone(),
                strict: true,
            }),
            ConstraintRel::Ge => out.push(HalfSpace {
                a: -c.a.clone(),
                b: -c.b.clone(),
                d: -c.rhs.clone(),
                strict: false,
            }),
            ConstraintRel::Gt => out.push(HalfSpace {
                a: -c.a.clone(),
                b: -c.b.clone(),
                d: -c.rhs.clone(),
                strict: true,
            }),
            ConstraintRel::Eq => {
                out.push(HalfSpace {
                    a: c.a.clone(),
                    b: c.b.clone(),
                    d: c.rhs.clone(),
                    strict: false,
                });
                out.push(HalfSpace {
                    a: -c.a.clone(),
                    b: -c.b.clone(),
                    d: -c.rhs.clone(),
                    strict: false,
                });
            }
        }
    }
    out
}

fn eval_hs(hs: &HalfSpace, u: &RBig, v: &RBig) -> RBig {
    &hs.a * u + &hs.b * v
}

fn satisfies_closure(half_spaces: &[HalfSpace], u: &RBig, v: &RBig) -> bool {
    half_spaces.iter().all(|hs| eval_hs(hs, u, v) <= hs.d)
}

fn satisfies_exact_strictness(half_spaces: &[HalfSpace], u: &RBig, v: &RBig) -> bool {
    half_spaces.iter().all(|hs| {
        let lhs = eval_hs(hs, u, v);
        if hs.strict {
            lhs < hs.d
        } else {
            lhs <= hs.d
        }
    })
}

fn eval_obj(obj: &LinearObjective, u: &RBig, v: &RBig) -> RBig {
    &obj.cu * u + &obj.cv * v + &obj.c0
}

/// Exact 2D cross product `(a - o) x (b - o)` in `RBig`.
fn cross_rbig(o: (&RBig, &RBig), a: (&RBig, &RBig), b: (&RBig, &RBig)) -> RBig {
    (a.0 - o.0) * (b.1 - o.1) - (a.1 - o.1) * (b.0 - o.0)
}

/// Orders feasible vertices into exact counterclockwise convex hull order using Andrew's monotone chain.
fn sort_convex_hull_exact(mut pts: Vec<ExactCorner>) -> Vec<ExactCorner> {
    if pts.len() <= 2 {
        pts.sort_by(|p, q| p.u.cmp(&q.u).then_with(|| p.v.cmp(&q.v)));
        return pts;
    }
    pts.sort_by(|p, q| p.u.cmp(&q.u).then_with(|| p.v.cmp(&q.v)));
    let mut lower: Vec<ExactCorner> = Vec::with_capacity(pts.len());
    for p in &pts {
        while lower.len() >= 2 {
            let n = lower.len();
            let c = cross_rbig(
                (&lower[n - 2].u, &lower[n - 2].v),
                (&lower[n - 1].u, &lower[n - 1].v),
                (&p.u, &p.v),
            );
            if c <= RBig::ZERO {
                lower.pop();
            } else {
                break;
            }
        }
        lower.push(p.clone());
    }
    let mut upper: Vec<ExactCorner> = Vec::with_capacity(pts.len());
    for p in pts.iter().rev() {
        while upper.len() >= 2 {
            let n = upper.len();
            let c = cross_rbig(
                (&upper[n - 2].u, &upper[n - 2].v),
                (&upper[n - 1].u, &upper[n - 1].v),
                (&p.u, &p.v),
            );
            if c <= RBig::ZERO {
                upper.pop();
            } else {
                break;
            }
        }
        upper.push(p.clone());
    }
    lower.pop();
    upper.pop();
    lower.extend(upper);
    if lower.is_empty() {
        // Collinear segment: keep endpoints in order
        let first = pts[0].clone();
        let last = pts[pts.len() - 1].clone();
        if first.u == last.u && first.v == last.v {
            vec![first]
        } else {
            vec![first, last]
        }
    } else {
        lower
    }
}

/// Finds a feasible witness point on boundary lines when there are 0 pairwise line intersections
/// (e.g., a single half-plane or parallel strip). Returns `None` if infeasible.
fn find_boundary_witness(
    constraints: &[LinearConstraint],
    half_spaces: &[HalfSpace],
) -> Option<(RBig, RBig)> {
    for c in constraints {
        if c.a.is_zero() && c.b.is_zero() {
            continue;
        }
        // Pick base point p0 on a*u + b*v = rhs and tangent t = (-b, a)
        let (p0u, p0v) = if !c.a.is_zero() {
            (&c.rhs / &c.a, RBig::ZERO)
        } else {
            (RBig::ZERO, &c.rhs / &c.b)
        };
        let (tu, tv) = (-c.b.clone(), c.a.clone());

        // Project every half-space a_k (p0u + s*tu) + b_k (p0v + s*tv) <= d_k
        // <=> A_k * s <= B_k
        let mut s_min: Option<RBig> = None;
        let mut s_max: Option<RBig> = None;
        let mut ok = true;
        for hs in half_spaces {
            let ak = &hs.a * &tu + &hs.b * &tv;
            let bk = &hs.d - (&hs.a * &p0u + &hs.b * &p0v);
            if ak.is_zero() {
                if bk < RBig::ZERO {
                    ok = false;
                    break;
                }
            } else if ak > RBig::ZERO {
                let bound = bk / ak;
                s_max = Some(match s_max {
                    Some(cur) if cur < bound => cur,
                    _ => bound,
                });
            } else {
                let bound = bk / ak;
                s_min = Some(match s_min {
                    Some(cur) if cur > bound => cur,
                    _ => bound,
                });
            }
        }
        if !ok {
            continue;
        }
        if let (Some(lo), Some(hi)) = (&s_min, &s_max) {
            if lo > hi {
                continue;
            }
        }
        let s_pick = match (&s_min, &s_max) {
            (Some(lo), Some(hi)) => (lo + hi) / RBig::from(2),
            (Some(lo), None) => lo.clone(),
            (None, Some(hi)) => hi.clone(),
            (None, None) => RBig::ZERO,
        };
        let wu = &p0u + &s_pick * &tu;
        let wv = &p0v + &s_pick * &tv;
        if satisfies_closure(half_spaces, &wu, &wv) {
            return Some((wu, wv));
        }
    }
    None
}

/// Collects all valid exact recession rays `r = (ru, rv) != (0, 0)` satisfying
/// `a_j * ru + b_j * rv <= 0` for every half-space `j`.
fn collect_recession_rays(
    half_spaces: &[HalfSpace],
    obj: &LinearObjective,
) -> Vec<(RBig, RBig)> {
    let mut candidates: Vec<(RBig, RBig)> = Vec::new();
    for hs in half_spaces {
        if !(hs.a.is_zero() && hs.b.is_zero()) {
            candidates.push((-hs.b.clone(), hs.a.clone()));
            candidates.push((hs.b.clone(), -hs.a.clone()));
            candidates.push((-hs.a.clone(), -hs.b.clone()));
        }
    }
    if !(obj.cu.is_zero() && obj.cv.is_zero()) {
        candidates.push((obj.cu.clone(), obj.cv.clone()));
        candidates.push((-obj.cu.clone(), -obj.cv.clone()));
    }
    candidates.push((RBig::ONE, RBig::ZERO));
    candidates.push((-RBig::ONE, RBig::ZERO));
    candidates.push((RBig::ZERO, RBig::ONE));
    candidates.push((RBig::ZERO, -RBig::ONE));

    let mut rays = Vec::new();
    for (ru, rv) in candidates {
        if ru.is_zero() && rv.is_zero() {
            continue;
        }
        if half_spaces
            .iter()
            .all(|hs| &hs.a * &ru + &hs.b * &rv <= RBig::ZERO)
        {
            rays.push((ru, rv));
        }
    }
    rays
}

/// Checks if a non-empty closure still has at least one strictly feasible point when `<` / `>` exist.
fn has_strict_feasible_point(
    half_spaces: &[HalfSpace],
    corners: &[ExactCorner],
    witness: Option<&(RBig, RBig)>,
    rays: &[(RBig, RBig)],
) -> bool {
    if !half_spaces.iter().any(|hs| hs.strict) {
        return true;
    }
    // 1. Try exact centroid of corners (strictly interior for >= 3 non-collinear corners)
    if !corners.is_empty() {
        let n = RBig::from(IBig::from(corners.len()));
        let mut su = RBig::ZERO;
        let mut sv = RBig::ZERO;
        for c in corners {
            su += &c.u;
            sv += &c.v;
        }
        let cu = su / &n;
        let cv = sv / n;
        if satisfies_exact_strictness(half_spaces, &cu, &cv) {
            return true;
        }
        // 2. Try nudging from centroid along sum of valid recession rays (for unbounded regions)
        if !rays.is_empty() {
            let mut rsu = RBig::ZERO;
            let mut rsv = RBig::ZERO;
            for (ru, rv) in rays {
                rsu += ru;
                rsv += rv;
                let tu = &cu + ru;
                let tv = &cv + rv;
                if satisfies_exact_strictness(half_spaces, &tu, &tv) {
                    return true;
                }
            }
            if !(rsu.is_zero() && rsv.is_zero()) {
                let tu = &cu + &rsu;
                let tv = &cv + &rsv;
                if satisfies_exact_strictness(half_spaces, &tu, &tv) {
                    return true;
                }
            }
        }
    }
    if let Some((wu, wv)) = witness {
        if satisfies_exact_strictness(half_spaces, wu, wv) {
            return true;
        }
        for (ru, rv) in rays {
            let tu = wu + ru;
            let tv = wv + rv;
            if satisfies_exact_strictness(half_spaces, &tu, &tv) {
                return true;
            }
        }
    }
    false
}

/// Clips a 2D polygon against half-space `a * x + b * y <= d` (Sutherland-Hodgman, strictly for SVG preview).
fn clip_polygon_half_space(poly: &[(f64, f64)], a: f64, b: f64, d: f64) -> Vec<(f64, f64)> {
    if poly.is_empty() {
        return Vec::new();
    }
    let eps = 1e-9;
    let inside = |p: (f64, f64)| a * p.0 + b * p.1 <= d + eps;
    let intersect = |p1: (f64, f64), p2: (f64, f64)| -> (f64, f64) {
        let v1 = a * p1.0 + b * p1.1 - d;
        let v2 = a * p2.0 + b * p2.1 - d;
        let denom = v1 - v2;
        if denom.abs() < 1e-12 {
            return p1;
        }
        let t = (v1 / denom).clamp(0.0, 1.0);
        (p1.0 + t * (p2.0 - p1.0), p1.1 + t * (p2.1 - p1.1))
    };

    let mut out = Vec::with_capacity(poly.len() + 2);
    let n = poly.len();
    for i in 0..n {
        let curr = poly[i];
        let prev = poly[(i + n - 1) % n];
        let curr_in = inside(curr);
        let prev_in = inside(prev);
        if curr_in {
            if !prev_in {
                out.push(intersect(prev, curr));
            }
            out.push(curr);
        } else if prev_in {
            out.push(intersect(prev, curr));
        }
    }
    out
}

fn build_display_polygon(half_spaces: &[HalfSpace], corners: &[ExactCorner]) -> Vec<(f64, f64)> {
    if half_spaces.is_empty() {
        return Vec::new();
    }
    let mut min_x = 0.0_f64;
    let mut max_x = 6.0_f64;
    let mut min_y = 0.0_f64;
    let mut max_y = 6.0_f64;

    if !corners.is_empty() {
        min_x = corners
            .iter()
            .map(|c| rbig_to_f64(&c.u))
            .fold(0.0_f64, f64::min);
        max_x = corners
            .iter()
            .map(|c| rbig_to_f64(&c.u))
            .fold(4.0_f64, f64::max);
        min_y = corners
            .iter()
            .map(|c| rbig_to_f64(&c.v))
            .fold(0.0_f64, f64::min);
        max_y = corners
            .iter()
            .map(|c| rbig_to_f64(&c.v))
            .fold(4.0_f64, f64::max);
    } else {
        for hs in half_spaces {
            let af = rbig_to_f64(&hs.a);
            let bf = rbig_to_f64(&hs.b);
            let df = rbig_to_f64(&hs.d);
            if af.abs() > 1e-9 {
                let x0 = df / af;
                if x0.is_finite() && x0.abs() < 1e4 {
                    min_x = min_x.min(x0);
                    max_x = max_x.max(x0);
                }
            }
            if bf.abs() > 1e-9 {
                let y0 = df / bf;
                if y0.is_finite() && y0.abs() < 1e4 {
                    min_y = min_y.min(y0);
                    max_y = max_y.max(y0);
                }
            }
        }
    }

    let pad_x = ((max_x - min_x).abs() * 0.35).max(2.0);
    let pad_y = ((max_y - min_y).abs() * 0.35).max(2.0);
    let x_lo = if min_x >= 0.0 { 0.0 } else { min_x - pad_x };
    let y_lo = if min_y >= 0.0 { 0.0 } else { min_y - pad_y };
    let x_hi = max_x + pad_x;
    let y_hi = max_y + pad_y;

    let mut poly = vec![(x_lo, y_lo), (x_hi, y_lo), (x_hi, y_hi), (x_lo, y_hi)];
    for hs in half_spaces {
        let af = rbig_to_f64(&hs.a);
        let bf = rbig_to_f64(&hs.b);
        let df = rbig_to_f64(&hs.d);
        if af.abs() < 1e-12 && bf.abs() < 1e-12 {
            if df < -1e-9 {
                return Vec::new();
            }
            continue;
        }
        poly = clip_polygon_half_space(&poly, af, bf, df);
        if poly.is_empty() {
            break;
        }
    }
    poly
}

pub(crate) fn solve_proglin_exact(problem: &ParsedProglin) -> SolvedProglin {
    let half_spaces = build_half_spaces(&problem.constraints);

    // 1. Check degenerate 0*u + 0*v <= d constraints immediately
    for hs in &half_spaces {
        if hs.a.is_zero() && hs.b.is_zero() {
            let violated = if hs.strict {
                RBig::ZERO >= hs.d
            } else {
                RBig::ZERO > hs.d
            };
            if violated {
                return SolvedProglin {
                    status: LpStatus::Infeasible,
                    corners: Vec::new(),
                    optimal_indices: Vec::new(),
                    opt_z: None,
                    unbounded_ray: None,
                    region_unbounded: false,
                    display_polygon: Vec::new(),
                };
            }
        }
    }

    // 2. Exact pairwise intersections via Cramer's rule
    let mut raw_corners: Vec<ExactCorner> = Vec::new();
    let n_c = problem.constraints.len();
    for i in 0..n_c {
        let c1 = &problem.constraints[i];
        if c1.a.is_zero() && c1.b.is_zero() {
            continue;
        }
        for j in (i + 1)..n_c {
            let c2 = &problem.constraints[j];
            if c2.a.is_zero() && c2.b.is_zero() {
                continue;
            }
            let det = &c1.a * &c2.b - &c2.a * &c1.b;
            if det.is_zero() {
                continue;
            }
            let u = (&c1.rhs * &c2.b - &c2.rhs * &c1.b) / &det;
            let v = (&c1.a * &c2.rhs - &c2.a * &c1.rhs) / &det;

            if !satisfies_closure(&half_spaces, &u, &v) {
                continue;
            }
            if raw_corners.iter().any(|p| p.u == u && p.v == v) {
                continue;
            }
            let z = eval_obj(&problem.objective, &u, &v);
            raw_corners.push(ExactCorner {
                u,
                v,
                z,
                is_optimal: false,
                from_pair: Some((i, j)),
            });
        }
    }

    let witness = if raw_corners.is_empty() {
        find_boundary_witness(&problem.constraints, &half_spaces)
    } else {
        None
    };

    if raw_corners.is_empty() && witness.is_none() {
        return SolvedProglin {
            status: LpStatus::Infeasible,
            corners: Vec::new(),
            optimal_indices: Vec::new(),
            opt_z: None,
            unbounded_ray: None,
            region_unbounded: false,
            display_polygon: Vec::new(),
        };
    }

    let rays = collect_recession_rays(&half_spaces, &problem.objective);
    let region_unbounded = !rays.is_empty();

    // Check strict interior feasibility if any constraint is `<` or `>`
    if !has_strict_feasible_point(&half_spaces, &raw_corners, witness.as_ref(), &rays) {
        return SolvedProglin {
            status: LpStatus::Infeasible,
            corners: Vec::new(),
            optimal_indices: Vec::new(),
            opt_z: None,
            unbounded_ray: None,
            region_unbounded: false,
            display_polygon: Vec::new(),
        };
    }

    // Order corners counterclockwise using exact RBig convex hull
    let mut corners = sort_convex_hull_exact(raw_corners);
    let display_polygon = build_display_polygon(&half_spaces, &corners);

    // 3. Exact recession-cone unboundedness test
    for (ru, rv) in &rays {
        let dz = &problem.objective.cu * ru + &problem.objective.cv * rv;
        let improves = if problem.maximize {
            dz > RBig::ZERO
        } else {
            dz < RBig::ZERO
        };
        if improves {
            return SolvedProglin {
                status: LpStatus::Unbounded,
                corners,
                optimal_indices: Vec::new(),
                opt_z: None,
                unbounded_ray: Some((ru.clone(), rv.clone())),
                region_unbounded: true,
                display_polygon,
            };
        }
    }

    // 4. Special case: 0 corners, bounded objective along a single half-plane / strip line
    if corners.is_empty() {
        if let Some((wu, wv)) = witness {
            let z = eval_obj(&problem.objective, &wu, &wv);
            let on_strict = half_spaces
                .iter()
                .any(|hs| hs.strict && eval_hs(hs, &wu, &wv) == hs.d);
            corners.push(ExactCorner {
                u: wu,
                v: wv,
                z: z.clone(),
                is_optimal: true,
                from_pair: None,
            });
            let status = if on_strict {
                LpStatus::OpenBoundary
            } else {
                LpStatus::MultipleOptimal
            };
            return SolvedProglin {
                status,
                corners,
                optimal_indices: vec![0],
                opt_z: Some(z),
                unbounded_ray: None,
                region_unbounded,
                display_polygon,
            };
        }
    }

    // 5. Evaluate exact optimum across all feasible corners
    let mut best_z = corners[0].z.clone();
    for c in corners.iter().skip(1) {
        let better = if problem.maximize {
            c.z.cmp(&best_z) == Ordering::Greater
        } else {
            c.z.cmp(&best_z) == Ordering::Less
        };
        if better {
            best_z = c.z.clone();
        }
    }

    let mut optimal_indices = Vec::new();
    for (idx, c) in corners.iter_mut().enumerate() {
        if c.z == best_z {
            c.is_optimal = true;
            optimal_indices.push(idx);
        }
    }

    // Check if every optimal corner violates a strict boundary (`<` or `>`)
    let all_opt_on_strict = !optimal_indices.is_empty()
        && optimal_indices.iter().all(|&idx| {
            let c = &corners[idx];
            half_spaces
                .iter()
                .any(|hs| hs.strict && eval_hs(hs, &c.u, &c.v) == hs.d)
        });

    let status = if all_opt_on_strict {
        LpStatus::OpenBoundary
    } else if optimal_indices.len() >= 2 {
        LpStatus::MultipleOptimal
    } else {
        // Check if an optimal corner has a recession ray with ΔZ == 0 (unbounded optimal ray)
        let has_zero_opt_ray = rays
            .iter()
            .any(|(ru, rv)| (&problem.objective.cu * ru + &problem.objective.cv * rv).is_zero());
        if has_zero_opt_ray && corners.len() == 1 {
            LpStatus::MultipleOptimal
        } else {
            LpStatus::Optimal
        }
    };

    SolvedProglin {
        status,
        corners,
        optimal_indices,
        opt_z: Some(best_z),
        unbounded_ray: None,
        region_unbounded,
        display_polygon,
    }
}
