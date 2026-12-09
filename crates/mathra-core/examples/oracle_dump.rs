//! Lightweight JSON specimen dumper used by `scripts/verify_differential_oracle.py`
//! to cross-verify `mathra-core` against independent Python (`numpy`, `fractions`, `math.gamma`) oracles.

use std::collections::BTreeMap;

use dashu::integer::IBig;
use mathra_core::{
    EquationOutcome, ExactValue, HumanVisualTrace, LinearSolution, Point2D, SystemSolution, Vec2D,
    analyze_segment, differentiate_expr, eval_abs_relation_str, eval_circle_similarity_str,
    eval_clock_angle_str, eval_complex_str, eval_func_comp_inv_str, eval_geo_transform_str,
    eval_horner_str, eval_linear_prog_str, eval_pascal_binomial_str, eval_pie_chart_str,
    eval_prob_bayes_binom_str, eval_radix_expr_str, eval_ratio_scale_str, eval_sequence_gauss_str,
    eval_str, eval_truth_table_str, eval_unit_expr_with_target, eval_venn_str, exact_factorial,
    exact_ncr, exact_npr, extended_gcd_i128, generate_lattice_mul_trace,
    integrate_gauss_kronrod_f64, one_sample_t_test, parse_expr, prime_factorize_u64,
    solve_equation_str, solve_system_str, stats::compute_normal_probability,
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
struct RationalSpecimen {
    n1: i64,
    d1: i64,
    n2: i64,
    d2: i64,
    n3: i64,
    d3: i64,
    add_mul_str: String,
    div_str: String,
}

#[derive(Serialize)]
struct NumberTheorySpecimen {
    a: i64,
    b: i64,
    gcd: i128,
    factor_n: u64,
    factors: Vec<(u64, u32)>,
    n: u64,
    k: u64,
    fact_n: String,
    ncr: String,
    npr: String,
}

#[derive(Serialize)]
struct EquationSpecimen {
    kind: String,
    coeffs: Vec<i64>,
    roots_f64: Vec<f64>,
}

#[derive(Serialize)]
struct SystemSpecimen {
    a_rows: Vec<Vec<i64>>,
    rhs: Vec<i64>,
    sol: Vec<f64>,
}

#[derive(Serialize)]
struct CalculusSpecimen {
    c3: i64,
    c2: i64,
    c1: i64,
    c0: i64,
    x_eval: f64,
    deriv_at_x: f64,
    lo: f64,
    hi: f64,
    integral_val: f64,
}

#[derive(Serialize)]
struct RadixSpecimen {
    kind: String,
    a: i64,
    b: i64,
    op: String,
    value: i128,
    bin_str: String,
    oct_str: String,
    hex_str: String,
}

#[derive(Serialize)]
struct HumanSpecimen {
    kind: String,
    payload: serde_json::Value,
}

#[derive(Serialize)]
struct OracleDump {
    units: Vec<UnitSpecimen>,
    vectors: Vec<VecSpecimen>,
    ttests: Vec<TTestSpecimen>,
    normals: Vec<NormalSpecimen>,
    matrices: Vec<MatrixSpecimen>,
    rationals: Vec<RationalSpecimen>,
    number_theory: Vec<NumberTheorySpecimen>,
    equations: Vec<EquationSpecimen>,
    systems: Vec<SystemSpecimen>,
    calculus: Vec<CalculusSpecimen>,
    radix: Vec<RadixSpecimen>,
    human: Vec<HumanSpecimen>,
    elementary: Vec<HumanSpecimen>,
    junior_high: Vec<HumanSpecimen>,
    senior_high: Vec<HumanSpecimen>,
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

    // 6. 50 randomized exact rational arithmetic specimens
    let mut rationals = Vec::new();
    for _ in 0..50 {
        let n1 = rng.i64(-30, 30);
        let d1 = rng.i64(1, 15);
        let n2 = rng.i64(-30, 30);
        let d2 = rng.i64(1, 15);
        let n3 = loop {
            let v = rng.i64(-20, 20);
            if v != 0 {
                break v;
            }
        };
        let d3 = rng.i64(1, 12);
        let add_mul = eval_str(&format!("({n1}/{d1}) + ({n2}/{d2}) * ({n3}/{d3})")).unwrap();
        let div_val = eval_str(&format!("({n1}/{d1}) / ({n3}/{d3})")).unwrap();
        rationals.push(RationalSpecimen {
            n1,
            d1,
            n2,
            d2,
            n3,
            d3,
            add_mul_str: add_mul.to_string(),
            div_str: div_val.to_string(),
        });
    }

    // 7. 50 randomized Number Theory specimens (GCD, Prime Factorization, Factorial, nCr, nPr)
    let mut number_theory = Vec::new();
    for _ in 0..50 {
        let a = rng.i64(1, 50_000);
        let b = rng.i64(1, 50_000);
        let (g, _, _) = extended_gcd_i128(a as i128, b as i128);
        let factor_n = rng.i64(2, 100_000) as u64;
        let factors = prime_factorize_u64(factor_n);
        let n = rng.i64(1, 18) as u64;
        let k = rng.i64(0, n as i64) as u64;
        number_theory.push(NumberTheorySpecimen {
            a,
            b,
            gcd: g,
            factor_n,
            factors,
            n,
            k,
            fact_n: exact_factorial(n).unwrap().to_string(),
            ncr: exact_ncr(n, k).unwrap().to_string(),
            npr: exact_npr(n, k).unwrap().to_string(),
        });
    }

    // 8. 40 randomized Equations (20 linear + 20 quadratic with real roots)
    let mut equations = Vec::new();
    for _ in 0..20 {
        let a = loop {
            let v = rng.i64(-12, 12);
            if v != 0 {
                break v;
            }
        };
        let b = rng.i64(-25, 25);
        let c = rng.i64(-25, 25);
        let eq = format!("{a}*x + ({b}) = {c}");
        if let EquationOutcome::Linear { trace } = solve_equation_str(&eq, &empty).unwrap() {
            if let LinearSolution::Unique(root) = trace.solution {
                equations.push(EquationSpecimen {
                    kind: "linear".into(),
                    coeffs: vec![a, b, c],
                    roots_f64: vec![root.to_f64()],
                });
            }
        }
    }
    for _ in 0..20 {
        let a = loop {
            let v = rng.i64(-5, 5);
            if v != 0 {
                break v;
            }
        };
        let r1 = rng.i64(-9, 9);
        let r2 = rng.i64(-9, 9);
        let b = -a * (r1 + r2);
        let c = a * r1 * r2;
        let eq = format!("{a}*x^2 + ({b})*x + ({c}) = 0");
        if let EquationOutcome::Quadratic { roots, .. } = solve_equation_str(&eq, &empty).unwrap() {
            equations.push(EquationSpecimen {
                kind: "quadratic".into(),
                coeffs: vec![a, b, c],
                roots_f64: roots.iter().map(ExactValue::to_f64).collect(),
            });
        }
    }

    // 9. 30 randomized Linear Systems (15 2x2 SPLDV + 15 3x3 SPLTV)
    let mut systems = Vec::new();
    while systems.len() < 15 {
        let a1 = rng.i64(-7, 7);
        let b1 = rng.i64(-7, 7);
        let a2 = rng.i64(-7, 7);
        let b2 = rng.i64(-7, 7);
        if a1 * b2 - a2 * b1 == 0 {
            continue;
        }
        let c1 = rng.i64(-20, 20);
        let c2 = rng.i64(-20, 20);
        let sys = format!("{a1}*x + ({b1})*y = {c1} ; {a2}*x + ({b2})*y = {c2}");
        if let SystemSolution::Unique(map) = solve_system_str(&sys, &empty).unwrap() {
            systems.push(SystemSpecimen {
                a_rows: vec![vec![a1, b1], vec![a2, b2]],
                rhs: vec![c1, c2],
                sol: vec![map["x"].to_f64(), map["y"].to_f64()],
            });
        }
    }
    while systems.len() < 30 {
        let m: Vec<Vec<i64>> = (0..3)
            .map(|_| (0..3).map(|_| rng.i64(-4, 4)).collect())
            .collect();
        let det = m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1])
            - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0])
            + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]);
        if det == 0 {
            continue;
        }
        let rhs: Vec<i64> = (0..3).map(|_| rng.i64(-15, 15)).collect();
        let sys = format!(
            "{}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {} ; {}*x + ({})*y + ({})*z = {}",
            m[0][0], m[0][1], m[0][2], rhs[0],
            m[1][0], m[1][1], m[1][2], rhs[1],
            m[2][0], m[2][1], m[2][2], rhs[2],
        );
        if let SystemSolution::Unique(map) = solve_system_str(&sys, &empty).unwrap() {
            systems.push(SystemSpecimen {
                a_rows: m,
                rhs,
                sol: vec![map["x"].to_f64(), map["y"].to_f64(), map["z"].to_f64()],
            });
        }
    }

    // 10. 25 randomized Polynomial Calculus specimens (symbolic derivative + definite integral)
    let mut calculus = Vec::new();
    for _ in 0..25 {
        let c3 = rng.i64(-4, 4);
        let c2 = rng.i64(-6, 6);
        let c1 = rng.i64(-8, 8);
        let c0 = rng.i64(-10, 10);
        let poly_str = format!("({c3})*x^3 + ({c2})*x^2 + ({c1})*x + ({c0})");
        let ast = parse_expr(&poly_str).unwrap();
        let d_ast = differentiate_expr(&ast, "x").unwrap();
        let x_eval = (rng.i64(-5, 5) as f64) * 0.5;
        let mut x_env = BTreeMap::new();
        x_env.insert("x".to_string(), ExactValue::from_ratio((x_eval * 2.0) as i64, 2).unwrap());
        let deriv_at_x = d_ast.eval(&x_env).unwrap().to_f64();
        let lo = rng.i64(-3, 1) as f64;
        let hi = lo + rng.i64(1, 4) as f64;
        let empty_f64: BTreeMap<String, f64> = BTreeMap::new();
        let integral_val = integrate_gauss_kronrod_f64(&ast, "x", lo, hi, &empty_f64).unwrap();
        calculus.push(CalculusSpecimen {
            c3,
            c2,
            c1,
            c0,
            x_eval,
            deriv_at_x,
            lo,
            hi,
            integral_val,
        });
    }

    // 11. 80 randomized Radix, Bitwise, Two's Complement, and Modulo specimens
    let mut radix = Vec::new();
    // 25 conversions (0..65535)
    for _ in 0..25 {
        let a = rng.i64(0, 65_535);
        let r = eval_radix_expr_str(&format!("{a} to bin")).unwrap();
        radix.push(RadixSpecimen {
            kind: "convert".into(),
            a,
            b: 0,
            op: "BIN".into(),
            value: r.value,
            bin_str: r.bin_str,
            oct_str: r.oct_str,
            hex_str: r.hex_str,
        });
    }
    // 30 bitwise ops (AND, OR, XOR, <<, >>, +)
    let ops = ["AND", "OR", "XOR", "<<", ">>", "+"];
    for i in 0..30 {
        let a = rng.i64(0, 255);
        let op = ops[i % ops.len()];
        let b = if op == "<<" || op == ">>" { rng.i64(0, 5) } else { rng.i64(0, 255) };
        let r = eval_radix_expr_str(&format!("0x{a:02X} {op} {b}")).unwrap();
        radix.push(RadixSpecimen {
            kind: "bitwise".into(),
            a,
            b,
            op: op.into(),
            value: r.value,
            bin_str: r.bin_str,
            oct_str: r.oct_str,
            hex_str: r.hex_str,
        });
    }
    // 15 Two's complement (-128..-1) + 10 Euclidean modulo
    for _ in 0..15 {
        let a = -rng.i64(1, 128);
        let r = eval_radix_expr_str(&format!("twos({a})")).unwrap();
        radix.push(RadixSpecimen {
            kind: "twos".into(),
            a,
            b: 0,
            op: "TWOS".into(),
            value: r.value,
            bin_str: r.bin_str,
            oct_str: r.oct_str,
            hex_str: r.hex_str,
        });
    }
    for _ in 0..10 {
        let a = rng.i64(-5000, 5000);
        let b = rng.i64(2, 200);
        let r = eval_radix_expr_str(&format!("{a} mod {b}")).unwrap();
        radix.push(RadixSpecimen {
            kind: "modulo".into(),
            a,
            b,
            op: "MOD".into(),
            value: r.value,
            bin_str: r.bin_str,
            oct_str: r.oct_str,
            hex_str: r.hex_str,
        });
    }

    // 12. 100 Human-Friendly Method specimens (20 Horner, 20 Pascal, 20 Abs, 20 Gauss Seq, 20 Truth Tables)
    let mut human = Vec::new();
    for _ in 0..20 {
        let c3 = loop { let v = rng.i64(-4, 4); if v != 0 { break v; } };
        let c2 = rng.i64(-6, 6);
        let c1 = rng.i64(-6, 6);
        let c0 = rng.i64(-8, 8);
        let k = rng.i64(-5, 5);
        let out = eval_horner_str(&format!("horner(({c3})*x^3 + ({c2})*x^2 + ({c1})*x + ({c0}), {k})")).unwrap();
        let HumanVisualTrace::Horner(hv) = out.visual else { unreachable!() };
        human.push(HumanSpecimen {
            kind: "horner".into(),
            payload: serde_json::json!({ "coeffs": [c3, c2, c1, c0], "k": k, "rem": hv.remainder_str }),
        });
    }
    for n in 2..=8 {
        let out = eval_pascal_binomial_str(&format!("(x + 2)^{n}")).unwrap();
        let HumanVisualTrace::Pascal(pv) = out.visual else { unreachable!() };
        human.push(HumanSpecimen {
            kind: "pascal".into(),
            payload: serde_json::json!({ "n": n, "row": pv.rows[n as usize] }),
        });
    }
    for _ in 0..20 {
        let a = loop { let v = rng.i64(-5, 5); if v != 0 { break v; } };
        let b = rng.i64(-12, 12);
        let r = rng.i64(0, 15);
        let out = eval_abs_relation_str(&format!("|{a}*x + ({b})| = {r}")).unwrap();
        let HumanVisualTrace::AbsDistance(av) = out.visual else { unreachable!() };
        human.push(HumanSpecimen {
            kind: "abs".into(),
            payload: serde_json::json!({ "a": a, "b": b, "r": r, "left": av.left_f64, "right": av.right_f64 }),
        });
    }
    for _ in 0..20 {
        let a = rng.i64(-15, 15);
        let b = rng.i64(-8, 8);
        let n = rng.i64(2, 30);
        let out = eval_sequence_gauss_str(&format!("aritmetika({a}, {b}, {n})")).unwrap();
        let HumanVisualTrace::SequenceGauss(sv) = out.visual else { unreachable!() };
        human.push(HumanSpecimen {
            kind: "gauss".into(),
            payload: serde_json::json!({ "a": a, "b": b, "n": n, "un": sv.un_str, "sn": sv.sn_str }),
        });
    }
    for (f, exp_t) in [
        ("p AND q", 1), ("p OR q", 3), ("p -> q", 3), ("p <-> q", 2),
        ("p XOR q", 2), ("NOT p", 1), ("p OR NOT p", 2), ("p AND NOT p", 0),
        ("NOT(p AND q) <-> (NOT p OR NOT q)", 4),
        ("(p -> q) <-> (NOT q -> NOT p)", 4),
    ] {
        let out = eval_truth_table_str(f).unwrap();
        let HumanVisualTrace::TruthTable(tv) = out.visual else { unreachable!() };
        human.push(HumanSpecimen {
            kind: "truth".into(),
            payload: serde_json::json!({ "formula": f, "true_count": tv.true_count, "expected_true": exp_t, "total": tv.total_rows }),
        });
    }

    // 13. 75 Elementary SD Complete specimens (20 Ratio/Scale, 20 Clock Angle, 20 Lattice Mul, 15 Pie Chart)
    let mut elementary = Vec::new();
    for i in 0..20 {
        if i % 3 == 0 {
            let a1 = rng.i64(1, 20);
            let b1 = rng.i64(2, 200);
            let a2 = rng.i64(1, 25);
            let (_, _, _, _, _, tr, _) = eval_ratio_scale_str(&format!("senilai({a1}->{b1}, {a2}->?)")).unwrap();
            elementary.push(HumanSpecimen {
                kind: "senilai".into(),
                payload: serde_json::json!({ "a1": a1, "b1": b1, "a2": a2, "res": tr.result_value }),
            });
        } else if i % 3 == 1 {
            let a1 = rng.i64(2, 20);
            let b1 = rng.i64(2, 30);
            let a2 = rng.i64(2, 20);
            let (_, _, _, _, _, tr, _) = eval_ratio_scale_str(&format!("berbalik({a1}->{b1}, {a2}->?)")).unwrap();
            elementary.push(HumanSpecimen {
                kind: "berbalik".into(),
                payload: serde_json::json!({ "a1": a1, "b1": b1, "a2": a2, "res": tr.result_value }),
            });
        } else {
            let s = [100_000, 250_000, 500_000, 1_000_000][(i as usize) % 4];
            let jp = rng.i64(2, 15);
            let (_, _, _, _, _, tr, _) = eval_ratio_scale_str(&format!("skala(1:{s}, {jp}cm)")).unwrap();
            elementary.push(HumanSpecimen {
                kind: "skala".into(),
                payload: serde_json::json!({ "scale": s, "jp_cm": jp, "val": tr.result_value, "unit": tr.result_unit }),
            });
        }
    }
    for _ in 0..20 {
        let h = rng.i64(0, 23) as u32;
        let m = rng.i64(0, 59) as u32;
        let (_, _, _, _, _, tr, _) = eval_clock_angle_str(&format!("jam({h:02}:{m:02})")).unwrap();
        elementary.push(HumanSpecimen {
            kind: "clock".into(),
            payload: serde_json::json!({
                "h": h, "m": m,
                "smallest": tr.smallest_angle_str,
                "reflex": tr.reflex_angle_str,
            }),
        });
    }
    for _ in 0..20 {
        let a = rng.i64(-9999, 9999);
        let b = rng.i64(-999, 999);
        let (tr, _) = generate_lattice_mul_trace(&IBig::from(a), &IBig::from(b)).unwrap();
        elementary.push(HumanSpecimen {
            kind: "lattice".into(),
            payload: serde_json::json!({ "a": a, "b": b, "prod": tr.final_product }),
        });
    }
    for _ in 0..15 {
        let vals: Vec<i64> = (0..4).map(|_| rng.i64(2, 40)).collect();
        let q = format!(
            "diagram(A:{}, B:{}, C:{}, D:{})",
            vals[0], vals[1], vals[2], vals[3]
        );
        let (_, _, _, _, _, tr, _) = eval_pie_chart_str(&q).unwrap();
        let angles: Vec<f64> = tr.slices.iter().map(|s| s.angle_deg_f64).collect();
        let pcts: Vec<f64> = tr.slices.iter().map(|s| s.percent_f64).collect();
        elementary.push(HumanSpecimen {
            kind: "pie".into(),
            payload: serde_json::json!({ "vals": vals, "angles": angles, "pcts": pcts }),
        });
    }

    // 14. 70 Junior High SMP Complete specimens (20 Venn, 30 Geo Transform, 20 Circle/Similarity)
    let mut junior_high = Vec::new();
    for _ in 0..20 {
        let a: Vec<i64> = (1..=10).filter(|_| rng.next() % 2 == 0).collect();
        let b: Vec<i64> = (1..=10).filter(|_| rng.next() % 2 == 0).collect();
        let a = if a.is_empty() { vec![1] } else { a };
        let b = if b.is_empty() { vec![2] } else { b };
        let a_s = a.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(",");
        let b_s = b.iter().map(|v| v.to_string()).collect::<Vec<_>>().join(",");
        let (_, _, _, _, _, tr, _) = eval_venn_str(&format!("venn(S={{1,2,3,4,5,6,7,8,9,10}}, A={{{a_s}}}, B={{{b_s}}})")).unwrap();
        junior_high.push(HumanSpecimen {
            kind: "venn".into(),
            payload: serde_json::json!({
                "a": a, "b": b,
                "inter": tr.inter_ab, "union": tr.union_all, "outside": tr.outside,
            }),
        });
    }
    for i in 0..30 {
        let x = rng.i64(-12, 12);
        let y = rng.i64(-12, 12);
        match i % 4 {
            0 => {
                let dx = rng.i64(-9, 9);
                let dy = rng.i64(-9, 9);
                let (_, _, _, _, _, tr, _) = eval_geo_transform_str(&format!("translasi(({x},{y}),({dx},{dy}))")).unwrap();
                junior_high.push(HumanSpecimen {
                    kind: "translasi".into(),
                    payload: serde_json::json!({ "x": x, "y": y, "dx": dx, "dy": dy, "bx": tr.bx_str, "by": tr.by_str }),
                });
            }
            1 => {
                let axes = ["x", "y", "y=x", "y=-x", "O"];
                let ax = axes[(i as usize) % axes.len()];
                let (_, _, _, _, _, tr, _) = eval_geo_transform_str(&format!("refleksi(({x},{y}), {ax})")).unwrap();
                junior_high.push(HumanSpecimen {
                    kind: "refleksi".into(),
                    payload: serde_json::json!({ "x": x, "y": y, "axis": ax, "bx": tr.bx_str, "by": tr.by_str }),
                });
            }
            2 => {
                let ang = [90, 180, 270, -90][(i as usize) % 4];
                let (_, _, _, _, _, tr, _) = eval_geo_transform_str(&format!("rotasi(({x},{y}), {ang})")).unwrap();
                junior_high.push(HumanSpecimen {
                    kind: "rotasi".into(),
                    payload: serde_json::json!({ "x": x, "y": y, "ang": ang, "bx": tr.bx_str, "by": tr.by_str }),
                });
            }
            _ => {
                let k = rng.i64(-4, 5);
                let k = if k == 0 { 2 } else { k };
                let (_, _, _, _, _, tr, _) = eval_geo_transform_str(&format!("dilatasi(({x},{y}), {k})")).unwrap();
                junior_high.push(HumanSpecimen {
                    kind: "dilatasi".into(),
                    payload: serde_json::json!({ "x": x, "y": y, "k": k, "bx": tr.bx_str, "by": tr.by_str }),
                });
            }
        }
    }
    for i in 0..20 {
        if i % 2 == 0 {
            let deg = rng.i64(20, 320);
            let (_, _, _, _, _, tr, _) = eval_circle_similarity_str(&format!("sudutlingkaran(pusat={deg})")).unwrap();
            junior_high.push(HumanSpecimen {
                kind: "circle".into(),
                payload: serde_json::json!({
                    "central": deg,
                    "inscribed": tr.inscribed_deg.unwrap(),
                    "opposite": tr.opposite_deg.unwrap(),
                }),
            });
        } else {
            let a1 = rng.i64(2, 20);
            let a2 = rng.i64(2, 30);
            let b1 = rng.i64(2, 20);
            let (_, _, _, _, _, tr, _) = eval_circle_similarity_str(&format!("sebangun({a1}, {a2}, {b1}, ?)")).unwrap();
            junior_high.push(HumanSpecimen {
                kind: "sebangun".into(),
                payload: serde_json::json!({ "a1": a1, "a2": a2, "b1": b1, "b2": tr.primary_value, "area": tr.area_ratio_str.unwrap() }),
            });
        }
    }

    // 15. 80 Senior High SMA & College Bridge specimens (15 LP, 15 Comp/Inv, 25 Complex, 25 Binom/Bayes)
    let mut senior_high = Vec::new();
    for _ in 0..15 {
        let cx = rng.i64(1, 9);
        let cy = rng.i64(1, 9);
        let r1 = rng.i64(4, 10);
        let r2 = rng.i64(6, 14);
        let (_, _, _, _, _, lp, _) =
            eval_linear_prog_str(&format!("proglin(max: {cx}*x + {cy}*y, x + y <= {r1}, 2*x + y <= {r2})")).unwrap();
        senior_high.push(HumanSpecimen {
            kind: "proglin".into(),
            payload: serde_json::json!({ "cx": cx, "cy": cy, "r1": r1, "r2": r2, "opt_z": lp.opt_z_str }),
        });
    }
    for _ in 0..15 {
        let a = loop { let v = rng.i64(-5, 5); if v != 0 { break v; } };
        let b = rng.i64(-8, 8);
        let (_, _, _, disp, _, _, _) = eval_func_comp_inv_str(&format!("invers({a}*x + ({b}))")).unwrap();
        let rhs = disp.split_once('=').unwrap().1.trim();
        let inv_ast = parse_expr(rhs).unwrap();
        let empty_f = BTreeMap::new();
        let y_val = (a as f64) * 3.0 + (b as f64);
        let back = inv_ast.eval_f64("x", y_val, &empty_f);
        senior_high.push(HumanSpecimen {
            kind: "invers".into(),
            payload: serde_json::json!({ "a": a, "b": b, "x": 3.0, "back": back }),
        });
    }
    for i in 0..25 {
        let a = rng.i64(-6, 6);
        let b = rng.i64(-6, 6);
        let c = loop { let v = rng.i64(-5, 5); if v != 0 { break v; } };
        let d = rng.i64(-5, 5);
        let op = ["+", "-", "*", "/"][(i as usize) % 4];
        let (_, _, _, _, _, tr, _) =
            eval_complex_str(&format!("kompleks(({a} + ({b})*i) {op} ({c} + ({d})*i))")).unwrap();
        senior_high.push(HumanSpecimen {
            kind: "complex".into(),
            payload: serde_json::json!({
                "a": a, "b": b, "c": c, "d": d, "op": op,
                "re": tr.re_f64, "im": tr.im_f64, "mod": tr.modulus_f64,
            }),
        });
    }
    for i in 0..25 {
        if i < 15 {
            let n = rng.i64(3, 12) as u32;
            let k = rng.i64(0, n as i64) as u32;
            let p_num = rng.i64(1, 9);
            let (_, _, _, _, _, tr, _) =
                eval_prob_bayes_binom_str(&format!("binomial({n}, {k}, {p_num}/10)")).unwrap();
            senior_high.push(HumanSpecimen {
                kind: "binomial".into(),
                payload: serde_json::json!({ "n": n, "k": k, "p_num": p_num, "pmf": tr.bars[k as usize].prob_f64 }),
            });
        } else {
            let pa = rng.i64(1, 50);
            let pba = rng.i64(50, 99);
            let pbna = rng.i64(1, 40);
            let (_, _, _, _, _, tr, _) =
                eval_prob_bayes_binom_str(&format!("bayes({pa}/100, {pba}/100, {pbna}/100)")).unwrap();
            senior_high.push(HumanSpecimen {
                kind: "bayes".into(),
                payload: serde_json::json!({ "pa": pa, "pba": pba, "pbna": pbna, "post": tr.bayes_probs[7] }),
            });
        }
    }

    let dump = OracleDump {
        units,
        vectors,
        ttests,
        normals,
        matrices,
        rationals,
        number_theory,
        equations,
        systems,
        calculus,
        radix,
        human,
        elementary,
        junior_high,
        senior_high,
    };
    println!("{}", serde_json::to_string(&dump).unwrap());
}
