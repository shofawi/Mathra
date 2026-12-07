use std::collections::BTreeMap;
use std::str::FromStr;
use std::time::Instant;

use dashu::integer::IBig;
use mathra_core::{
    BoardState, ExactValue, MathError, SamplingConfig, Viewport, compute_grid_ticks, eval_str,
    find_roots, generate_porogapit, linear_regression, parse_expr, sample_curve_f64, summarize,
};

struct Rng(u64);

impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed)
    }

    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }

    fn pick<'a, T>(&mut self, slice: &'a [T]) -> &'a T {
        &slice[(self.next() as usize) % slice.len()]
    }
}

#[test]
fn adversarial_oom_and_cpu_bombs_blocked_instantly() {
    let start = Instant::now();

    // 1. Nested exponentiation bomb: (((9^9)^9)^9)^9 = 9^6561 (~20,800 bits > 4,096-bit cap)
    let r1 = eval_str("(((9^9)^9)^9)^9");
    assert!(
        matches!(r1, Err(MathError::ResourceLimitExceeded(_)) | Err(MathError::ExponentTooLarge(_))),
        "expected resource guard on (((9^9)^9)^9)^9, got {r1:?}"
    );

    // 2. Power tower bomb: 2^2^2^2^2 = 2^65536
    let r2 = eval_str("2^2^2^2^2");
    assert!(
        matches!(r2, Err(MathError::ExponentTooLarge(_)) | Err(MathError::ResourceLimitExceeded(_))),
        "expected exponent guard on 2^2^2^2^2, got {r2:?}"
    );

    // 3. Scientific exponent gap bomb: 1e9999 + 1e-9999 (must not allocate 10k-digit integer)
    let r3 = eval_str("1e9999 + 1e-9999");
    assert!(r3.is_ok(), "1e9999 + 1e-9999 should evaluate safely as Decimal: {r3:?}");
    assert!(!r3.unwrap().is_exact());

    // 4. Combinatorial radical explosion: (1 + √2 + √3 + √5 + √7 + √11 + √13)^4
    let r4 = eval_str("(1 + √2 + √3 + √5 + √7 + √11 + √13)^4").unwrap();
    assert!(!r4.is_exact(), "combinatorial radical bomb should safely fall back to Decimal");
    let expected = (1.0
        + 2.0_f64.sqrt()
        + 3.0_f64.sqrt()
        + 5.0_f64.sqrt()
        + 7.0_f64.sqrt()
        + 11.0_f64.sqrt()
        + 13.0_f64.sqrt())
    .powi(4);
    assert!((r4.to_f64() - expected).abs() / expected < 1e-12);

    // 5. Oversized expression input (> 8192 bytes)
    let huge_expr = "1+".repeat(5_000) + "1";
    assert!(matches!(
        parse_expr(&huge_expr),
        Err(MathError::ResourceLimitExceeded(_))
    ));

    // 6. Oversized porogapit inputs
    let huge_num = IBig::from_str(&"9".repeat(1_500)).unwrap();
    assert!(matches!(
        generate_porogapit(&huge_num, &IBig::from(7), 0),
        Err(MathError::ResourceLimitExceeded(_))
    ));
    assert!(matches!(
        generate_porogapit(&IBig::from(1), &IBig::from(7), 500),
        Err(MathError::ResourceLimitExceeded(_))
    ));

    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;
    assert!(
        elapsed_ms < 50.0,
        "OOM/CPU bomb guards took too long: {elapsed_ms:.2} ms"
    );
}

#[test]
fn adversarial_5000_mutated_utf8_latex_json_and_subnormal_fuzz() {
    let mut rng = Rng::new(0xDEAD_BEEF_CAFE_BABE);

    // 1. 2,500 mutated math / LaTeX / multi-byte UTF-8 / emoji / RTL / null-byte inputs.
    let fragments = [
        "\\", "\\frac", "\\frac{", "\\sqrt", "\\sqrt[", "\\left|", "\\right|", "\\sin",
        "\\cos", "\\tan", "\\ln", "\\pi", "(", ")", "{", "}", "[", "]", "|", "+", "-",
        "*", "/", "^", "0", "1", "9", ".", "e", "e-", "e+", "x", "y", "√", "×", "÷",
        "−", "π", " ", "\t", "\n", "\0", "🧮", "مرحبا", "中文", "1e999999", "999^999",
    ];

    for _ in 0..2_500 {
        let len = ((rng.next() % 24) + 1) as usize;
        let mut s = String::new();
        for _ in 0..len {
            s.push_str(rng.pick(&fragments));
        }
        if let Ok(expr) = parse_expr(&s) {
            let _ = expr.eval(&BTreeMap::new());
            let _ = expr.eval_f64("x", 0.5, &BTreeMap::new());
        }
    }

    // 2. 1,000 mutated decimal strings.
    let dec_frags = ["", "+", "-", ".", "0", "5", "9", "e", "E", "e-", "e+", "NaN", "inf", "1e99999999", "🦀", "\0"];
    for _ in 0..1_000 {
        let len = ((rng.next() % 10) + 1) as usize;
        let mut s = String::new();
        for _ in 0..len {
            s.push_str(rng.pick(&dec_frags));
        }
        let _ = ExactValue::from_decimal_str(&s);
    }

    // 3. 1,000 mutated .mathra JSON inputs.
    let json_frags = [
        "{", "}", "[", "]", "\"schema_version\":", "1", "0", "-1", "999", "\"blocks\":",
        "\"id\":\"a\"", "\"x\":0", "\"y\":null", "\"expression\":\"1/0\"", ",", ":", "NaN", "💥", "\0",
    ];
    for _ in 0..1_000 {
        let len = ((rng.next() % 18) + 1) as usize;
        let mut s = String::new();
        for _ in 0..len {
            s.push_str(rng.pick(&json_frags));
        }
        if let Ok(board) = BoardState::from_mathra_json(&s) {
            let _ = board.evaluate_all();
        }
    }

    // 4. 500 extreme / subnormal / NaN / Inf plotter & stats inputs.
    let nasty_f64s = [
        0.0,
        -0.0,
        f64::MIN_POSITIVE,
        -f64::MIN_POSITIVE,
        1e-308,
        1e300,
        -1e300,
        f64::MAX,
        f64::MIN,
        f64::NAN,
        f64::INFINITY,
        f64::NEG_INFINITY,
    ];
    let expr = parse_expr("sin(1 / x) + 1 / (x - 1e-9)").unwrap();
    let cfg = SamplingConfig {
        max_points: 2_000,
        ..SamplingConfig::default()
    };

    for _ in 0..500 {
        let a = *rng.pick(&nasty_f64s);
        let b = *rng.pick(&nasty_f64s);
        let c = *rng.pick(&nasty_f64s);
        let d = *rng.pick(&nasty_f64s);

        let _ = compute_grid_ticks(a, b, 8);
        if a.is_finite() && b.is_finite() && c.is_finite() && d.is_finite() && a < b && c < d {
            let vp = Viewport::new(a, b, c, d, 800.0, 600.0);
            let _ = sample_curve_f64(&expr, "x", &BTreeMap::new(), &vp, &cfg);
            let _ = find_roots(&expr, "x", &BTreeMap::new(), a, b, 64);
        }
        let _ = summarize(&[a, b, c, d]);
        let _ = linear_regression(&[(a, b), (c, d), (1.0, 2.0)]);
    }
}
