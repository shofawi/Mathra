//! Lightweight JSON specimen dumper used by `scripts/verify_differential_oracle.py`
//! to cross-verify `mathra-core` against independent Python (`numpy`, `fractions`, `math.gamma`) oracles.

use std::collections::BTreeMap;

use mathra_core::{
    ExactValue, Point2D, Vec2D, analyze_segment, eval_unit_expr_with_target, one_sample_t_test,
    parse_expr, stats::compute_normal_probability,
};
use serde::Serialize;

#[derive(Serialize)]
struct UnitSpecimen {
    expr: String,
    target: Option<String>,
    display: String,
    approx_f64: f64,
    dim_kind: String,
    output_unit: String,
}

#[derive(Serialize)]
struct VecSpecimen {
    ux: i64,
    uy: i64,
    vx: i64,
    vy: i64,
    mag_u: f64,
    mag_v: f64,
    rx: f64,
    ry: f64,
    dot: f64,
    cross_z: f64,
    angle_deg: Option<f64>,
    proj_x: Option<f64>,
    proj_y: Option<f64>,
    seg_dist: f64,
}

#[derive(Serialize)]
struct TTestSpecimen {
    values: Vec<f64>,
    mu0: f64,
    mean: f64,
    sd: f64,
    t_stat: f64,
    df: f64,
    p_value: f64,
    ci95_low: f64,
    ci95_high: f64,
}

#[derive(Serialize)]
struct NormalSpecimen {
    mean: f64,
    sd: f64,
    x1: f64,
    x2: f64,
    prob_between: f64,
    prob_lte: f64,
}

#[derive(Serialize)]
struct MatrixSpecimen {
    rows: Vec<Vec<i64>>,
    det: f64,
}

#[derive(Serialize)]
struct OracleDump {
    units: Vec<UnitSpecimen>,
    vectors: Vec<VecSpecimen>,
    ttests: Vec<TTestSpecimen>,
    normals: Vec<NormalSpecimen>,
    matrices: Vec<MatrixSpecimen>,
}

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        self.0 ^= self.0 >> 12;
        self.0 ^= self.0 << 25;
        self.0 ^= self.0 >> 27;
        self.0.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn i64(&mut self, lo: i64, hi: i64) -> i64 {
        lo + (self.next() % ((hi - lo + 1) as u64)) as i64
    }
}

fn main() {
    let mut rng = Rng(0x51A7_09A1);
    let empty = BTreeMap::new();

    // 1. Unit specimens (length, area, volume, mass, and compound SI)
    let unit_cases: Vec<(String, Option<&str>)> = vec![
        (r"1\text{km} + 250\text{m} - 50\text{cm}".into(), Some("m")),
        (r"1\text{km} + 250\text{m} - 50\text{cm}".into(), Some("km")),
        (r"2486\text{cm}^2".into(), Some("km2")),
        (r"10\text{cm} * 1\text{km}".into(), Some("are")),
        (r"100\text{cm} * 60\text{cm} * 70\text{cm}".into(), Some("L")),
        (r"1\text{ton} + 3\text{kw} + 50\text{kg} + 25\text{hg} + 400\text{g}".into(), Some("kg")),
        (r"1\text{mg}".into(), Some("ton")),
        (r"10\text{dg} * 10\text{dm} * 1\text{m}".into(), None),
        (r"21\text{kg} * 96\text{g}".into(), None),
        (r"10\text{kg} / 2\text{m}^3".into(), None),
        (r"5\text{m}^3 + 250\text{L} + 500\text{mL}".into(), Some("L")),
    ];
    let mut units = Vec::new();
    for (expr, target) in unit_cases {
        let out = eval_unit_expr_with_target(&expr, &empty, target).expect("unit specimen");
        units.push(UnitSpecimen {
            expr,
            target: target.map(str::to_string),
            display: out.display,
            approx_f64: out.approx_f64,
            dim_kind: out.dim_kind,
            output_unit: out.output_unit_symbol,
        });
    }

    // 2. 60 randomized 2D vector & segment specimens
    let mut vectors = Vec::new();
    for _ in 0..60 {
        let ux = rng.i64(-15, 15);
        let uy = rng.i64(-15, 15);
        let vx = rng.i64(-15, 15);
        let vy = rng.i64(-15, 15);
        let u = Vec2D::from_ints(ux, uy);
        let v = Vec2D::from_ints(vx, vy);
        let r = u.add(&v).unwrap();
        let seg = analyze_segment(&Point2D::from_ints(ux, uy), &Point2D::from_ints(vx, vy)).unwrap();
        let proj = u.project_onto(&v).ok();
        vectors.push(VecSpecimen {
            ux,
            uy,
            vx,
            vy,
            mag_u: u.magnitude_exact().unwrap().to_f64(),
            mag_v: v.magnitude_exact().unwrap().to_f64(),
            rx: r.x.to_f64(),
            ry: r.y.to_f64(),
            dot: u.dot(&v).unwrap().to_f64(),
            cross_z: u.cross_z(&v).unwrap().to_f64(),
            angle_deg: u.angle_between_deg(&v).ok(),
            proj_x: proj.as_ref().map(|p| p.x.to_f64()),
            proj_y: proj.as_ref().map(|p| p.y.to_f64()),
            seg_dist: seg.distance_f64,
        });
    }

    // 3. 30 randomized Student-t specimens across df = 2..25
    let mut ttests = Vec::new();
    for _ in 0..30 {
        let n = rng.i64(3, 26) as usize;
        let base = rng.i64(-30, 80) as f64;
        let mut vals: Vec<f64> = (0..n).map(|_| base + (rng.i64(-20, 20) as f64) * 0.5).collect();
        vals[0] += 2.0;
        vals[1] -= 2.0;
        let mu0 = base + (rng.i64(-12, 12) as f64) * 0.5;
        let tt = one_sample_t_test(&vals, mu0).unwrap();
        ttests.push(TTestSpecimen {
            values: vals,
            mu0,
            mean: tt.mean,
            sd: tt.sample_std_dev,
            t_stat: tt.t_stat,
            df: tt.df,
            p_value: tt.p_value_two_tailed,
            ci95_low: tt.ci95_low,
            ci95_high: tt.ci95_high,
        });
    }

    // 4. 25 randomized Normal CDF specimens
    let mut normals = Vec::new();
    for _ in 0..25 {
        let mean = rng.i64(-20, 100) as f64;
        let sd = rng.i64(1, 25) as f64;
        let a = mean + (rng.i64(-30, 10) as f64) * 0.1 * sd;
        let b = a + (rng.i64(2, 30) as f64) * 0.1 * sd;
        let pb = compute_normal_probability(mean, sd, "between", a, Some(b)).unwrap();
        let pl = compute_normal_probability(mean, sd, "lte", a, None).unwrap();
        normals.push(NormalSpecimen {
            mean,
            sd,
            x1: a,
            x2: b,
            prob_between: pb.probability,
            prob_lte: pl.probability,
        });
    }

    // 5. 30 randomized 2x2 & 3x3 integer matrix determinants
    let mut matrices = Vec::new();
    for i in 0..30 {
        let dim = if i < 15 { 2 } else { 3 };
        let rows: Vec<Vec<i64>> = (0..dim)
            .map(|_| (0..dim).map(|_| rng.i64(-9, 9)).collect())
            .collect();
        let mat_str = format!(
            "det(\\begin{{pmatrix}}{}\\end{{pmatrix}})",
            rows.iter()
                .map(|r| r.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(" & "))
                .collect::<Vec<_>>()
                .join(r" \\ ")
        );
        let ast = parse_expr(&mat_str).unwrap();
        let val: ExactValue = ast.eval(&empty).unwrap();
        matrices.push(MatrixSpecimen {
            rows,
            det: val.to_f64(),
        });
    }

    let dump = OracleDump {
        units,
        vectors,
        ttests,
        normals,
        matrices,
    };
    println!("{}", serde_json::to_string(&dump).unwrap());
}
