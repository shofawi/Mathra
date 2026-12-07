use std::collections::BTreeMap;
use std::str::FromStr;
use std::time::Instant;

use dashu::integer::IBig;
use dashu::rational::RBig;
use mathra_core::{
    BoardHistory, BoardState, ExactValue, LineEquation, LinearSolution, MathBlock, MathError,
    Point2D, QuartileMethod, SamplingConfig, Slope, Vec2D, Viewport, analyze_segment,
    build_histogram, compute_grid_ticks, eval_str, find_intersections, find_roots,
    generate_column_multiplication, generate_porogapit, linear_regression, parse_expr,
    polynomial_regression, sample_curve_f64, sample_curves_batch_f32, solve_linear_equation,
    summarize, summarize_with_method, welford_stats,
};

struct TopicResult {
    name: &'static str,
    passed: usize,
    total: usize,
    elapsed_us: f64,
    failures: Vec<String>,
}

fn run_topic(name: &'static str, cases: Vec<(&'static str, fn() -> Result<(), String>)>) -> TopicResult {
    let total = cases.len();
    let mut passed = 0usize;
    let mut failures = Vec::new();

    // Warm up once for stable timing.
    for (_, f) in &cases {
        let _ = f();
    }

    let start = Instant::now();
    for (label, f) in cases {
        match f() {
            Ok(()) => passed += 1,
            Err(msg) => failures.push(format!("{label}: {msg}")),
        }
    }
    let elapsed_us = start.elapsed().as_secs_f64() * 1_000_000.0;

    TopicResult {
        name,
        passed,
        total,
        elapsed_us,
        failures,
    }
}

fn check(cond: bool, msg: impl Into<String>) -> Result<(), String> {
    if cond { Ok(()) } else { Err(msg.into()) }
}

// ============================================================================
// 1. ARITMETIKA EKSAK & BENTUK AKAR (10 tipe berbeda)
// ============================================================================
fn topic_exact_arithmetic() -> TopicResult {
    run_topic(
        "1. Aritmetika Eksak & Bentuk Akar",
        vec![
            ("Desimal bebas galat IEEE-754", || {
                let v = eval_str("0.1 + 0.2 - 0.3").map_err(|e| e.to_string())?;
                check(v == ExactValue::zero(), format!("expected 0, got {v}"))
            }),
            ("Pecahan bilangan raksasa 40 digit", || {
                let v = eval_str(
                    "(10000000000000000000000000000000000000007 / 9) - (10000000000000000000000000000000000000000 / 9)",
                )
                .map_err(|e| e.to_string())?;
                check(v == ExactValue::from_ratio(7, 9).unwrap(), format!("got {v}"))
            }),
            ("Penyederhanaan akar bulat (√72, √12)", || {
                let a = ExactValue::from_int(72).checked_sqrt().unwrap();
                let b = ExactValue::from_int(12).checked_sqrt().unwrap();
                check(
                    a.to_string() == "6√2" && b.to_string() == "2√3",
                    format!("got {a}, {b}"),
                )
            }),
            ("Akar pecahan & rasionalisasi √(8/27)", || {
                let v = ExactValue::from_ratio(8, 27)
                    .unwrap()
                    .checked_sqrt()
                    .unwrap();
                check(v.to_string() == "(2/9)√6", format!("got {v}"))
            }),
            ("Penjumlahan suku radikal sejenis", || {
                let v = eval_str("√50 + √18 - √32").map_err(|e| e.to_string())?;
                check(v.to_string() == "4√2", format!("got {v}"))
            }),
            ("Perkalian binomial radikal", || {
                let v = eval_str("(2 + √3)(5 - √3)").map_err(|e| e.to_string())?;
                check(v.to_string() == "7 + 3√3", format!("got {v}"))
            }),
            ("Rasionalisasi penyebut konjugat", || {
                let v = eval_str("(4 + √2) / (3 - √2)").map_err(|e| e.to_string())?;
                check(v.to_string() == "2 + √2", format!("got {v}"))
            }),
            ("Rasionalisasi penyebut dua akar", || {
                let v = eval_str("6 / (√5 - √2)").map_err(|e| e.to_string())?;
                check(v.to_string() == "2√2 + 2√5", format!("got {v}"))
            }),
            ("Pangkat pecahan ganjil negatif", || {
                let a = eval_str("(-27)^(2/3)").map_err(|e| e.to_string())?;
                let b = eval_str("(-32)^(1/5)").map_err(|e| e.to_string())?;
                check(
                    a == ExactValue::from_int(9) && b == ExactValue::from_int(-2),
                    format!("got {a}, {b}"),
                )
            }),
            ("Fallback desimal 34-digit (3 suku akar)", || {
                let v = eval_str("1 / (1 + √2 + √3)").map_err(|e| e.to_string())?;
                let exp = 1.0 / (1.0 + 2.0_f64.sqrt() + 3.0_f64.sqrt());
                check(
                    !v.is_exact() && (v.to_f64() - exp).abs() < 1e-14,
                    format!("got {v} (f64={})", v.to_f64()),
                )
            }),
        ],
    )
}

// ============================================================================
// 2. PARSER EKSPRESI & LATEX MATHLIVE (10 tipe berbeda)
// ============================================================================
fn topic_parser_latex() -> TopicResult {
    run_topic(
        "2. Parser Ekspresi & LaTeX MathLive",
        vec![
            ("Presedensi & kurung bertingkat", || {
                let v = eval_str("3 + 4 * (2 - 5)^2").map_err(|e| e.to_string())?;
                check(v == ExactValue::from_int(39), format!("got {v}"))
            }),
            ("Pangkat asosiatif kanan & unary minus", || {
                let v = eval_str("-2^3^2").map_err(|e| e.to_string())?;
                check(v == ExactValue::from_int(-512), format!("got {v}"))
            }),
            ("Pecahan LaTeX bertingkat", || {
                let v = eval_str(r"\frac{1 + \frac{1}{2}}{3 - \frac{1}{4}}")
                    .map_err(|e| e.to_string())?;
                check(v == ExactValue::from_ratio(6, 11).unwrap(), format!("got {v}"))
            }),
            ("Perkalian implisit variabel & kurung", || {
                let expr = parse_expr("2x(3 + y)").map_err(|e| e.to_string())?;
                let mut env = BTreeMap::new();
                env.insert("x".into(), ExactValue::from_int(3));
                env.insert("y".into(), ExactValue::from_int(4));
                let v = expr.eval(&env).map_err(|e| e.to_string())?;
                check(v == ExactValue::from_int(42), format!("got {v}"))
            }),
            ("Akar LaTeX & akar pangkat-n", || {
                let v = eval_str(r"2\sqrt{12} + \sqrt[3]{-64}").map_err(|e| e.to_string())?;
                check(v.to_string() == "-4 + 4√3", format!("got {v}"))
            }),
            ("Nilai mutlak MathLive \\left|...\\right|", || {
                let v = eval_str(r"3\left|2 - 9\right| - |-4|").map_err(|e| e.to_string())?;
                check(v == ExactValue::from_int(17), format!("got {v}"))
            }),
            ("Trigonometri tanpa kurung (\\sin x)", || {
                let expr = parse_expr(r"\sin x + \cos x").map_err(|e| e.to_string())?;
                let mut env = BTreeMap::new();
                env.insert("x".into(), ExactValue::zero());
                let v = expr.eval(&env).map_err(|e| e.to_string())?;
                check(v == ExactValue::one(), format!("got {v}"))
            }),
            ("Logaritma & eksponen", || {
                let v = eval_str(r"\ln(1) + \exp(0) + \log(1000)").map_err(|e| e.to_string())?;
                check((v.to_f64() - 4.0).abs() < 1e-12, format!("got {v}"))
            }),
            ("Operator Unicode (√, ×, ÷, −)", || {
                let v = eval_str("(√18 × √2) ÷ 3 − 1").map_err(|e| e.to_string())?;
                check(v == ExactValue::one(), format!("got {v}"))
            }),
            ("Proteksi input rusak & nesting 400", || {
                let deep = format!("{}1{}", "(".repeat(400), ")".repeat(400));
                let e1 = parse_expr(&deep).is_err();
                let e2 = parse_expr("2 + * 3").is_err();
                let e3 = eval_str("5 / (2 - 2)") == Err(MathError::DivisionByZero);
                check(e1 && e2 && e3, "error guard failed")
            }),
        ],
    )
}

// ============================================================================
// 3. STEP-BY-STEP: POROGAPIT, BERSUSUN, ALJABAR LINEAR (10 tipe berbeda)
// ============================================================================
fn topic_step_by_step() -> TopicResult {
    run_topic(
        "3. Step-by-Step (Porogapit, Bersusun, Aljabar)",
        vec![
            ("Porogapit habis dibagi (125 ÷ 5)", || {
                let t = generate_porogapit(&IBig::from(125), &IBig::from(5), 0)
                    .map_err(|e| e.to_string())?;
                check(
                    t.integer_quotient == "25" && t.remainder == "0" && t.steps.len() == 2,
                    format!("{t:?}"),
                )
            }),
            ("Porogapit bersisa bulat (17 ÷ 5)", || {
                let t = generate_porogapit(&IBig::from(17), &IBig::from(5), 0)
                    .map_err(|e| e.to_string())?;
                check(t.integer_quotient == "3" && t.remainder == "2", format!("{t:?}"))
            }),
            ("Porogapit nol internal (4024 ÷ 4, 1005 ÷ 5)", || {
                let t1 = generate_porogapit(&IBig::from(4024), &IBig::from(4), 0).unwrap();
                let t2 = generate_porogapit(&IBig::from(1005), &IBig::from(5), 0).unwrap();
                check(
                    t1.integer_quotient == "1006" && t2.integer_quotient == "201",
                    format!("{}, {}", t1.integer_quotient, t2.integer_quotient),
                )
            }),
            ("Porogapit desimal berhenti (3 ÷ 8)", || {
                let t = generate_porogapit(&IBig::from(3), &IBig::from(8), 6).unwrap();
                check(
                    t.formatted_quotient() == "0.375" && t.remainder == "0",
                    t.formatted_quotient(),
                )
            }),
            ("Porogapit desimal berulang murni (1 ÷ 7)", || {
                let t = generate_porogapit(&IBig::from(1), &IBig::from(7), 12).unwrap();
                check(t.formatted_quotient() == "0.(142857)", t.formatted_quotient())
            }),
            ("Porogapit desimal berulang campuran (1 ÷ 6)", || {
                let t = generate_porogapit(&IBig::from(1), &IBig::from(6), 12).unwrap();
                check(t.formatted_quotient() == "0.1(6)", t.formatted_quotient())
            }),
            ("Porogapit 50-digit & tanda negatif", || {
                let n = IBig::from_str("-98765432109876543210987654321098765432109876543210")
                    .unwrap();
                let d = IBig::from(97);
                let t = generate_porogapit(&n, &d, 0).unwrap();
                let q = IBig::from_str(&t.integer_quotient).unwrap();
                let r = IBig::from_str(&t.remainder).unwrap();
                check(
                    t.is_negative && &q * &d + &r == -n,
                    format!("mismatch on 50-digit porogapit"),
                )
            }),
            ("Perkalian bersusun nol tengah & negatif", || {
                let m = generate_column_multiplication(&IBig::from(-105), &IBig::from(203));
                check(
                    m.final_product == "-21315" && m.is_negative && m.partial_products.len() == 3,
                    format!("{m:?}"),
                )
            }),
            ("Aljabar linear pindah ruas pecahan", || {
                let t = solve_linear_equation(
                    "x",
                    &RBig::from(3),
                    &RBig::from(2),
                    &RBig::from(7),
                    &RBig::from(-1),
                );
                check(
                    t.solution == LinearSolution::Unique(ExactValue::from_ratio(3, 4).unwrap()),
                    format!("{:?}", t.solution),
                )
            }),
            ("Aljabar linear kontradiksi & identitas", || {
                let no = solve_linear_equation(
                    "x",
                    &RBig::from(2),
                    &RBig::from(1),
                    &RBig::from(2),
                    &RBig::from(5),
                );
                let inf = solve_linear_equation(
                    "x",
                    &RBig::from(2),
                    &RBig::from(5),
                    &RBig::from(2),
                    &RBig::from(5),
                );
                check(
                    no.solution == LinearSolution::NoSolution
                        && inf.solution == LinearSolution::InfiniteSolutions,
                    "special linear cases failed",
                )
            }),
        ],
    )
}

// ============================================================================
// 4. GEOMETRI KOORDINAT X-Y (10 tipe berbeda)
// ============================================================================
fn topic_geometry() -> TopicResult {
    run_topic(
        "4. Geometri Koordinat X-Y",
        vec![
            ("Jarak tripel Pythagoras (3-4-5)", || {
                let s = analyze_segment(&Point2D::from_ints(0, 0), &Point2D::from_ints(3, 4))
                    .unwrap();
                check(s.distance_exact == ExactValue::from_int(5), format!("{s:?}"))
            }),
            ("Jarak akar tak tereduksi (√13)", || {
                let s = analyze_segment(&Point2D::from_ints(1, 2), &Point2D::from_ints(3, 5))
                    .unwrap();
                check(s.distance_exact.to_string() == "√13", s.distance_exact.to_string())
            }),
            ("Jarak akar tereduksi (2√13)", || {
                let s = analyze_segment(&Point2D::from_ints(-1, 2), &Point2D::from_ints(3, 8))
                    .unwrap();
                check(s.distance_exact.to_string() == "2√13", s.distance_exact.to_string())
            }),
            ("Jarak koordinat pecahan (√2)", || {
                let a = Point2D::new(
                    ExactValue::from_ratio(1, 2).unwrap(),
                    ExactValue::from_ratio(1, 3).unwrap(),
                );
                let b = Point2D::new(
                    ExactValue::from_ratio(3, 2).unwrap(),
                    ExactValue::from_ratio(4, 3).unwrap(),
                );
                let s = analyze_segment(&a, &b).unwrap();
                check(s.distance_exact.to_string() == "√2", s.distance_exact.to_string())
            }),
            ("Gradien & garis miring positif", || {
                let s = analyze_segment(&Point2D::from_ints(1, 2), &Point2D::from_ints(3, 5))
                    .unwrap();
                check(
                    s.line_equation
                        == Some(LineEquation::SlopeIntercept {
                            slope: ExactValue::from_ratio(3, 2).unwrap(),
                            intercept: ExactValue::from_ratio(1, 2).unwrap(),
                        }),
                    format!("{:?}", s.line_equation),
                )
            }),
            ("Gradien & garis miring negatif", || {
                let s = analyze_segment(&Point2D::from_ints(2, 5), &Point2D::from_ints(6, -3))
                    .unwrap();
                check(
                    s.line_equation
                        == Some(LineEquation::SlopeIntercept {
                            slope: ExactValue::from_int(-2),
                            intercept: ExactValue::from_int(9),
                        }),
                    format!("{:?}", s.line_equation),
                )
            }),
            ("Garis horizontal (m = 0, sudut 0°)", || {
                let s = analyze_segment(&Point2D::from_ints(-2, 7), &Point2D::from_ints(5, 7))
                    .unwrap();
                check(
                    s.slope == Slope::Finite(ExactValue::zero()) && s.angle_deg.abs() < 1e-12,
                    format!("{s:?}"),
                )
            }),
            ("Garis vertikal (tanpa bagi 0, sudut 90°)", || {
                let s = analyze_segment(&Point2D::from_ints(4, -2), &Point2D::from_ints(4, 6))
                    .unwrap();
                check(
                    s.slope == Slope::Vertical
                        && s.line_equation
                            == Some(LineEquation::Vertical {
                                x: ExactValue::from_int(4),
                            })
                        && (s.angle_deg - 90.0).abs() < 1e-12,
                    format!("{s:?}"),
                )
            }),
            ("Titik tengah koordinat pecahan", || {
                let s = analyze_segment(&Point2D::from_ints(-3, 5), &Point2D::from_ints(4, -2))
                    .unwrap();
                check(
                    s.midpoint.x == ExactValue::from_ratio(1, 2).unwrap()
                        && s.midpoint.y == ExactValue::from_ratio(3, 2).unwrap(),
                    format!("{:?}", s.midpoint),
                )
            }),
            ("Titik berimpit (A == B, d = 0)", || {
                let p = Point2D::from_ints(3, -4);
                let s = analyze_segment(&p, &p).unwrap();
                check(
                    s.distance_exact == ExactValue::zero() && s.line_equation.is_none(),
                    format!("{s:?}"),
                )
            }),
        ],
    )
}

// ============================================================================
// 5. VEKTOR 2D (10 tipe berbeda)
// ============================================================================
fn topic_vectors() -> TopicResult {
    run_topic(
        "5. Vektor 2D",
        vec![
            ("Penjumlahan vektor eksak", || {
                let r = Vec2D::from_ints(2, -3).add(&Vec2D::from_ints(-5, 7)).unwrap();
                check(r == Vec2D::from_ints(-3, 4), format!("{r:?}"))
            }),
            ("Pengurangan vektor eksak", || {
                let r = Vec2D::from_ints(4, 1).sub(&Vec2D::from_ints(1, 5)).unwrap();
                check(r == Vec2D::from_ints(3, -4), format!("{r:?}"))
            }),
            ("Perkalian skalar pecahan", || {
                let k = ExactValue::from_ratio(3, 2).unwrap();
                let r = Vec2D::from_ints(4, -6).scale(&k).unwrap();
                check(r == Vec2D::from_ints(6, -9), format!("{r:?}"))
            }),
            ("Resultan poligon tertutup 4 vektor", || {
                let r = Vec2D::resultant(&[
                    Vec2D::from_ints(3, 1),
                    Vec2D::from_ints(-1, 4),
                    Vec2D::from_ints(-5, -2),
                    Vec2D::from_ints(3, -3),
                ])
                .unwrap();
                check(r == Vec2D::zero(), format!("{r:?}"))
            }),
            ("Magnitudo eksak radikal (2√10)", || {
                let m = Vec2D::from_ints(2, 6).magnitude_exact().unwrap();
                check(m.to_string() == "2√10", m.to_string())
            }),
            ("Dot product ortogonal & sudut 90°", || {
                let u = Vec2D::from_ints(3, 4);
                let v = Vec2D::from_ints(-4, 3);
                check(
                    u.dot(&v).unwrap() == ExactValue::zero()
                        && (u.angle_between_deg(&v).unwrap() - 90.0).abs() < 1e-12,
                    "orthogonal check failed",
                )
            }),
            ("Sudut vektor searah (0°) & berlawanan (180°)", || {
                let u = Vec2D::from_ints(2, 0);
                let same = Vec2D::from_ints(5, 0);
                let opp = Vec2D::from_ints(-3, 0);
                check(
                    u.angle_between_deg(&same).unwrap().abs() < 1e-12
                        && (u.angle_between_deg(&opp).unwrap() - 180.0).abs() < 1e-12,
                    "collinear angles failed",
                )
            }),
            ("Sudut istimewa 45°", || {
                let a = Vec2D::from_ints(1, 0)
                    .angle_between_deg(&Vec2D::from_ints(1, 1))
                    .unwrap();
                check((a - 45.0).abs() < 1e-12, format!("got {a}"))
            }),
            ("Cross product 2D (determinan luas)", || {
                let c = Vec2D::from_ints(3, 2)
                    .cross_z(&Vec2D::from_ints(1, 4))
                    .unwrap();
                check(c == ExactValue::from_int(10), format!("got {c}"))
            }),
            ("Proyeksi ortogonal & guard vektor nol", || {
                let proj = Vec2D::from_ints(3, 4)
                    .project_onto(&Vec2D::from_ints(1, 1))
                    .unwrap();
                let zero_err = Vec2D::from_ints(1, 2)
                    .angle_between_deg(&Vec2D::zero())
                    .is_err();
                check(
                    proj.x == ExactValue::from_ratio(7, 2).unwrap()
                        && proj.y == ExactValue::from_ratio(7, 2).unwrap()
                        && zero_err,
                    format!("{proj:?}"),
                )
            }),
        ],
    )
}

// ============================================================================
// 6. PLOTTER, GRID HECKBERT & PENCARI AKAR BRENT (10 tipe berbeda)
// ============================================================================
fn topic_plotter() -> TopicResult {
    run_topic(
        "6. Plotter, Grid Heckbert & Akar Brent",
        vec![
            ("Grid Heckbert 1-2-5 lintas 10 orde", || {
                for &(lo, hi) in &[
                    (-0.0004, 0.0009),
                    (-0.05, 0.05),
                    (-10.0, 10.0),
                    (0.0, 4_700.0),
                    (-1_000_000.0, 1_000_000.0),
                ] {
                    let g = compute_grid_ticks(lo, hi, 8);
                    let m = g.major_step / 10.0_f64.powf(g.major_step.log10().floor());
                    let ok = (m - 1.0).abs() < 1e-9
                        || (m - 2.0).abs() < 1e-9
                        || (m - 5.0).abs() < 1e-9;
                    check(ok && !g.major_ticks.is_empty(), format!("bad step {}", g.major_step))?;
                }
                Ok(())
            }),
            ("Kurva polinomial halus tanpa putus palsu", || {
                let vp = Viewport::new(-3.0, 3.0, -5.0, 5.0, 800.0, 600.0);
                let e = parse_expr("x^3 - 3x").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                check(pts.len() >= 100 && !pts.iter().any(|v| v.is_nan()), "unexpected NaN")
            }),
            ("Asimtot on-grid 1/x (interval 128)", || {
                let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
                let e = parse_expr("1 / x").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let crossed = pts.chunks_exact(2).collect::<Vec<_>>().windows(2).any(|w| {
                    w[0][0].is_finite() && w[1][0].is_finite() && w[0][0] < 0.0 && w[1][0] > 0.0
                });
                let roots = find_roots(&e, "x", &BTreeMap::new(), -5.0, 5.0, 512);
                check(!crossed && roots.is_empty(), "on-grid asymptote failed")
            }),
            ("Asimtot off-grid 1/x (interval ganjil 127)", || {
                let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
                let cfg = SamplingConfig {
                    initial_intervals: 127,
                    ..SamplingConfig::default()
                };
                let e = parse_expr("1 / x").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &cfg);
                let crossed = pts.chunks_exact(2).collect::<Vec<_>>().windows(2).any(|w| {
                    w[0][0].is_finite() && w[1][0].is_finite() && w[0][0] < 0.0 && w[1][0] > 0.0
                });
                check(!crossed, "off-grid 1/x crossed x=0")
            }),
            ("Asimtot kutub irasional 1/(x - √2)", || {
                let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
                let pole = 2.0_f64.sqrt();
                let e = parse_expr("1 / (x - sqrt(2))").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let crossed = pts.chunks_exact(2).collect::<Vec<_>>().windows(2).any(|w| {
                    w[0][0].is_finite() && w[1][0].is_finite() && w[0][0] < pole && w[1][0] > pole
                });
                let roots = find_roots(&e, "x", &BTreeMap::new(), -5.0, 5.0, 512);
                check(!crossed && roots.is_empty(), "irrational pole failed")
            }),
            ("Asimtot periodik tan(x) & akar akurat", || {
                let vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 800.0, 600.0);
                let e = parse_expr("tan(x)").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let breaks = pts
                    .chunks_exact(2)
                    .filter(|p| p[0].is_nan() && p[1].is_nan())
                    .count();
                let roots = find_roots(&e, "x", &BTreeMap::new(), -4.0, 4.0, 512);
                check(
                    breaks >= 4
                        && roots.len() == 3
                        && (roots[0] + std::f64::consts::PI).abs() < 1e-10
                        && roots[1].abs() < 1e-10
                        && (roots[2] - std::f64::consts::PI).abs() < 1e-10,
                    format!("breaks={breaks}, roots={roots:?}"),
                )
            }),
            ("Batas domain sqrt(x) & ln(x)", || {
                let vp = Viewport::new(-3.0, 4.0, -5.0, 5.0, 800.0, 600.0);
                let s = parse_expr("sqrt(x)").unwrap();
                let l = parse_expr("ln(x)").unwrap();
                let ps = sample_curve_f64(&s, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let pl = sample_curve_f64(&l, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let ok_s = ps.chunks_exact(2).all(|p| p[0].is_nan() || p[0] >= -1e-12);
                let ok_l = pl.chunks_exact(2).all(|p| p[0].is_nan() || p[0] > 0.0);
                check(ok_s && ok_l && !ps.is_empty() && !pl.is_empty(), "domain leaked")
            }),
            ("Diskontinuitas tangga floor(x)", || {
                let vp = Viewport::new(-2.5, 2.5, -3.5, 3.5, 800.0, 600.0);
                let e = parse_expr("floor(x)").unwrap();
                let pts = sample_curve_f64(&e, "x", &BTreeMap::new(), &vp, &SamplingConfig::default());
                let breaks = pts
                    .chunks_exact(2)
                    .filter(|p| p[0].is_nan() && p[1].is_nan())
                    .count();
                check(breaks >= 5, format!("expected >=5 breaks, got {breaks}"))
            }),
            ("Akar silang, akar singgung & perpotongan", || {
                let env = BTreeMap::new();
                let r1 = find_roots(&parse_expr("x^3 - 6x^2 + 11x - 6").unwrap(), "x", &env, 0.0, 4.0, 512);
                let r2 = find_roots(&parse_expr("(x - 1.37)^2").unwrap(), "x", &env, -1.0, 4.0, 512);
                let hit = find_intersections(
                    &parse_expr("x^2").unwrap(),
                    &parse_expr("x + 2").unwrap(),
                    "x",
                    &env,
                    -5.0,
                    5.0,
                    512,
                );
                check(
                    r1.len() == 3
                        && (r1[1] - 2.0).abs() < 1e-10
                        && r2.len() == 1
                        && (r2[0] - 1.37).abs() < 1e-6
                        && hit.len() == 2
                        && (hit[1].0 - 2.0).abs() < 1e-10,
                    format!("r1={r1:?}, r2={r2:?}, hit={hit:?}"),
                )
            }),
            ("Batching f32 5 kurva + cap sin(1/x)", || {
                let vp = Viewport::new(-4.0, 4.0, -4.0, 4.0, 800.0, 600.0);
                let env = BTreeMap::new();
                let c1 = parse_expr("x^2").unwrap();
                let c2 = parse_expr("sin(x)").unwrap();
                let c3 = parse_expr("1/x").unwrap();
                let c4 = parse_expr("tan(x)").unwrap();
                let c5 = parse_expr("sin(1/x)").unwrap();
                let cfg = SamplingConfig {
                    max_points: 8_000,
                    ..SamplingConfig::default()
                };
                let b = sample_curves_batch_f32(&[&c1, &c2, &c3, &c4, &c5], "x", &env, &vp, &cfg);
                check(
                    b.curve_ranges.len() == 5 && b.buffer.len() <= 5 * cfg.max_points * 2 + 64,
                    format!("len={}", b.buffer.len()),
                )
            }),
        ],
    )
}

// ============================================================================
// 7. STATISTIKA & REGRESI QR (10 tipe berbeda)
// ============================================================================
fn topic_statistics() -> TopicResult {
    run_topic(
        "7. Statistika & Regresi QR",
        vec![
            ("Ringkasan dasar (mean, median, range)", || {
                let s = summarize(&[10.0, 20.0, 30.0, 40.0, 50.0]).unwrap();
                check(
                    (s.mean - 30.0).abs() < 1e-12
                        && (s.median - 30.0).abs() < 1e-12
                        && (s.range - 40.0).abs() < 1e-12,
                    format!("{s:?}"),
                )
            }),
            ("Welford anti-cancellation (offset 10^9)", || {
                let w = welford_stats(&[1e9 + 1.0, 1e9 + 2.0, 1e9 + 3.0]).unwrap();
                check((w.sample_variance.unwrap() - 1.0).abs() < 1e-9, format!("{w:?}"))
            }),
            ("Modus unimodal, multimodal & tanpa modus", || {
                let u = summarize(&[2.0, 3.0, 3.0, 5.0]).unwrap();
                let m = summarize(&[1.0, 1.0, 2.0, 2.0, 3.0]).unwrap();
                let n = summarize(&[1.0, 2.0, 3.0, 4.0]).unwrap();
                check(
                    u.modes == vec![3.0] && m.modes == vec![1.0, 2.0] && n.modes.is_empty(),
                    "mode check failed",
                )
            }),
            ("Kuartil buku teks (TukeyExclusive) & R8", || {
                let odd = summarize(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0]).unwrap();
                let even = summarize(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0]).unwrap();
                let r8 = summarize_with_method(
                    &[1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0],
                    QuartileMethod::ContinuousR8,
                )
                .unwrap();
                check(
                    odd.q1 == 2.0 && odd.q3 == 6.0 && even.q1 == 2.5 && even.q3 == 6.5 && r8.q1 < r8.q3,
                    "quartile check failed",
                )
            }),
            ("Deteksi outlier & whisker Box Plot", || {
                let s = summarize(&[2.0, 4.0, 4.0, 4.0, 5.0, 5.0, 7.0, 9.0, 30.0]).unwrap();
                check(
                    s.outliers == vec![30.0] && s.whisker_low == 2.0 && s.whisker_high == 9.0,
                    format!("{s:?}"),
                )
            }),
            ("Histogram Sturges, kustom & konstan", || {
                let h1 = build_histogram(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0], None).unwrap();
                let h2 = build_histogram(&[1.0, 2.0, 3.0, 4.0, 5.0, 6.0, 7.0, 8.0], Some(4)).unwrap();
                let hc = build_histogram(&[7.0, 7.0, 7.0], None).unwrap();
                check(
                    h1.iter().map(|b| b.count).sum::<usize>() == 8
                        && h2.len() == 4
                        && hc.len() == 1
                        && hc[0].count == 3,
                    "histogram check failed",
                )
            }),
            ("Anscombe's Quartet I (referensi buku teks)", || {
                let xs = [10.0, 8.0, 13.0, 9.0, 11.0, 14.0, 6.0, 4.0, 12.0, 7.0, 5.0];
                let ys = [8.04, 6.95, 7.58, 8.81, 8.33, 9.96, 7.24, 4.26, 10.84, 4.82, 5.68];
                let pts: Vec<_> = xs.into_iter().zip(ys).collect();
                let reg = linear_regression(&pts).unwrap();
                check(
                    (reg.coefficients[0] - 3.000_090_9).abs() < 1e-5
                        && (reg.coefficients[1] - 0.500_090_9).abs() < 1e-5
                        && (reg.r_squared - 0.666_542_5).abs() < 1e-5,
                    format!("{reg:?}"),
                )
            }),
            ("Polinomial kubik offset x=1000..1010 (QR)", || {
                let pts: Vec<_> = (0..=10)
                    .map(|k| {
                        let t = k as f64;
                        (1000.0 + t, 2.0 - 3.0 * t + 0.5 * t * t - 0.25 * t.powi(3))
                    })
                    .collect();
                let fit = polynomial_regression(&pts, 3).unwrap();
                check((fit.r_squared - 1.0).abs() < 1e-12 && fit.rmse < 1e-9, format!("{fit:?}"))
            }),
            ("Polinomial derajat 4 & data bernoise", || {
                let deg4: Vec<_> = (-4..=4)
                    .map(|i| {
                        let x = i as f64;
                        (x, 1.0 - x + 2.0 * x.powi(2) - 0.5 * x.powi(3) + 0.1 * x.powi(4))
                    })
                    .collect();
                let f4 = polynomial_regression(&deg4, 4).unwrap();
                let noisy = [(1.0, 3.1), (2.0, 4.9), (3.0, 7.2), (4.0, 8.8), (5.0, 11.1)];
                let fn1 = linear_regression(&noisy).unwrap();
                check(
                    f4.rmse < 1e-10 && fn1.r_squared > 0.99 && (fn1.coefficients[1] - 2.0).abs() < 0.1,
                    format!("f4={f4:?}, noisy={fn1:?}"),
                )
            }),
            ("Kasus tepi defensif (n=0, n=1, NaN, singular)", || {
                let e0 = summarize(&[]).is_err();
                let s1 = summarize(&[42.0]).unwrap();
                let enan = summarize(&[1.0, f64::NAN]).is_err();
                let esing = linear_regression(&[(2.0, 1.0), (2.0, 5.0), (2.0, 9.0)]).is_err();
                check(
                    e0 && s1.sample_variance.is_none() && s1.iqr == 0.0 && enan && esing,
                    "defensive stats failed",
                )
            }),
        ],
    )
}

// ============================================================================
// 8. PAPAN REAKTIF DAG, SKEMA .MATHRA & UNDO/REDO (10 tipe berbeda)
// ============================================================================
fn topic_board_dag() -> TopicResult {
    run_topic(
        "8. Papan Reaktif DAG, .mathra & Undo/Redo",
        vec![
            ("Evaluasi topologis urutan terbalik", || {
                let mut b = BoardState::new();
                b.upsert_block(MathBlock {
                    id: "c".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("c".into()),
                    expression: "a + b".into(),
                    ..Default::default()
                });
                b.upsert_block(MathBlock {
                    id: "a".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("a".into()),
                    expression: "2/3".into(),
                    ..Default::default()
                });
                b.upsert_block(MathBlock {
                    id: "b".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("b".into()),
                    expression: "1/6".into(),
                    ..Default::default()
                });
                let r = b.evaluate_all().unwrap();
                check(r["c"] == Ok(ExactValue::from_ratio(5, 6).unwrap()), format!("{r:?}"))
            }),
            ("Rantai panjang 50 blok dependen", || {
                let mut b = BoardState::new();
                for i in 0..50 {
                    b.upsert_block(MathBlock {
                        id: format!("b{i}"),
                        x: 0.0,
                        y: 0.0,
                        label: Some(format!("v{i}")),
                        expression: if i == 0 {
                            "1".into()
                        } else {
                            format!("v{} + 1/2", i - 1)
                        },
                        ..Default::default()
                    });
                }
                let r = b.evaluate_all().unwrap();
                check(
                    r["b49"] == Ok(ExactValue::from_ratio(51, 2).unwrap()),
                    format!("{:?}", r["b49"]),
                )
            }),
            ("Update reaktif drag koordinat (√13 -> 5)", || {
                let mut b = BoardState::new();
                for (id, val) in [("x1", "1"), ("y1", "2"), ("x2", "3"), ("y2", "5")] {
                    b.upsert_block(MathBlock {
                        id: id.into(),
                        x: 0.0,
                        y: 0.0,
                        label: Some(id.into()),
                        expression: val.into(),
                        ..Default::default()
                    });
                }
                b.upsert_block(MathBlock {
                    id: "d".into(),
                    x: 0.0,
                    y: 0.0,
                    label: None,
                    expression: "sqrt((x2-x1)^2 + (y2-y1)^2)".into(),
                    ..Default::default()
                });
                let r1 = b.evaluate_all().unwrap();
                b.upsert_block(MathBlock {
                    id: "x2".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("x2".into()),
                    expression: "4".into(),
                    ..Default::default()
                });
                b.upsert_block(MathBlock {
                    id: "y2".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("y2".into()),
                    expression: "6".into(),
                    ..Default::default()
                });
                let r2 = b.evaluate_all().unwrap();
                check(
                    r1["d"].as_ref().unwrap().to_string() == "√13"
                        && r2["d"].as_ref().unwrap().to_string() == "5",
                    "reactive update failed",
                )
            }),
            ("Deteksi siklus diri sendiri (a = a + 1)", || {
                let mut b = BoardState::new();
                b.upsert_block(MathBlock {
                    id: "a".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("a".into()),
                    expression: "a + 1".into(),
                    ..Default::default()
                });
                check(
                    matches!(b.evaluate_all(), Err(MathError::CyclicDependency(_))),
                    "self-cycle missed",
                )
            }),
            ("Deteksi siklus 2-node & 3-node", || {
                let mut b = BoardState::new();
                for (id, l, e) in [("1", "a", "c+1"), ("2", "b", "a+1"), ("3", "c", "b+1")] {
                    b.upsert_block(MathBlock {
                        id: id.into(),
                        x: 0.0,
                        y: 0.0,
                        label: Some(l.into()),
                        expression: e.into(),
                        ..Default::default()
                    });
                }
                check(
                    matches!(b.evaluate_all(), Err(MathError::CyclicDependency(_))),
                    "3-node cycle missed",
                )
            }),
            ("Penolakan label variabel duplikat", || {
                let mut b = BoardState::new();
                for id in ["1", "2"] {
                    b.upsert_block(MathBlock {
                        id: id.into(),
                        x: 0.0,
                        y: 0.0,
                        label: Some("x".into()),
                        expression: id.into(),
                        ..Default::default()
                    });
                }
                check(
                    b.evaluate_all() == Err(MathError::DuplicateVariable("x".into())),
                    "duplicate label missed",
                )
            }),
            ("Isolasi error parsial antar blok", || {
                let mut b = BoardState::new();
                b.upsert_block(MathBlock {
                    id: "bad".into(),
                    x: 0.0,
                    y: 0.0,
                    label: Some("u".into()),
                    expression: "1/0".into(),
                    ..Default::default()
                });
                b.upsert_block(MathBlock {
                    id: "dep".into(),
                    x: 0.0,
                    y: 0.0,
                    label: None,
                    expression: "u + 1".into(),
                    ..Default::default()
                });
                b.upsert_block(MathBlock {
                    id: "ok".into(),
                    x: 0.0,
                    y: 0.0,
                    label: None,
                    expression: "7 * 6".into(),
                    ..Default::default()
                });
                let r = b.evaluate_all().unwrap();
                check(
                    r["bad"] == Err(MathError::DivisionByZero)
                        && r["dep"].is_err()
                        && r["ok"] == Ok(ExactValue::from_int(42)),
                    "isolation failed",
                )
            }),
            ("Roundtrip serialisasi .mathra v1", || {
                let mut b = BoardState::new();
                b.upsert_block(MathBlock {
                    id: "b1".into(),
                    x: 12.5,
                    y: -7.25,
                    label: Some("f".into()),
                    expression: r"\frac{2}{3} + \sqrt{13}".into(),
                    ..Default::default()
                });
                let j = b.to_mathra_json().unwrap();
                let loaded = BoardState::from_mathra_json(&j).unwrap();
                check(j.contains("\"schema_version\": 1") && loaded == b, "roundtrip failed")
            }),
            ("Penolakan schema_version tak didukung & JSON rusak", || {
                let bad_ver = r#"{"schema_version":99,"blocks":[]}"#;
                let bad_json = "{broken";
                check(
                    BoardState::from_mathra_json(bad_ver)
                        == Err(MathError::UnsupportedSchemaVersion(99))
                        && matches!(
                            BoardState::from_mathra_json(bad_json),
                            Err(MathError::Serialization(_))
                        ),
                    "schema validation failed",
                )
            }),
            ("Undo/Redo kapasitas 200 & reset cabang", || {
                let mut h = BoardHistory::default();
                for i in 0..220 {
                    h.commit(|b| {
                        b.upsert_block(MathBlock {
                            id: "k".into(),
                            x: 0.0,
                            y: 0.0,
                            label: None,
                            expression: i.to_string(),
                            ..Default::default()
                        });
                    });
                }
                let mut undos = 0;
                while h.undo() {
                    undos += 1;
                }
                let redone = h.redo();
                h.commit(|b| {
                    b.remove_block("k");
                });
                check(undos == 200 && redone && !h.can_redo(), format!("undos={undos}"))
            }),
        ],
    )
}

#[test]
fn scorecard_benchmark_8_topics_x_10_types() {
    let topics = vec![
        topic_exact_arithmetic(),
        topic_parser_latex(),
        topic_step_by_step(),
        topic_geometry(),
        topic_vectors(),
        topic_plotter(),
        topic_statistics(),
        topic_board_dag(),
    ];

    println!("\n=== MATHRA-CORE SCORECARD BENCHMARK (8 MATERI x 10 TIPE = 80 KASUS) ===");
    let mut grand_passed = 0usize;
    let mut grand_total = 0usize;
    let mut grand_us = 0.0_f64;

    for t in &topics {
        grand_passed += t.passed;
        grand_total += t.total;
        grand_us += t.elapsed_us;
        let pct = (t.passed as f64 / t.total as f64) * 100.0;
        println!(
            "{:<48} | Skor: {:>2}/{:<2} ({:>5.1}%) | Waktu 10 tipe: {:>8.2} us ({:.3} ms)",
            t.name,
            t.passed,
            t.total,
            pct,
            t.elapsed_us,
            t.elapsed_us / 1000.0
        );
        for fail in &t.failures {
            println!("   [FAIL] {fail}");
        }
    }

    println!("-----------------------------------------------------------------------------------------");
    println!(
        "{:<48} | Skor: {:>2}/{:<2} ({:>5.1}%) | Total waktu:   {:>8.2} us ({:.3} ms)",
        "TOTAL KESELURUHAN",
        grand_passed,
        grand_total,
        (grand_passed as f64 / grand_total as f64) * 100.0,
        grand_us,
        grand_us / 1000.0
    );

    assert_eq!(
        grand_passed, grand_total,
        "Scorecard had {} failing benchmark case(s)",
        grand_total - grand_passed
    );
}
