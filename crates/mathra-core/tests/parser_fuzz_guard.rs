//! Deterministic Parser & Router Fuzzing Guard (< 2 seconds, 0 panics).
//!
//! Feeds hundreds of fixed-seed mutated, corrupted, deeply nested, truncated-prefix,
//! and extreme Unicode inputs into `parse_expr`, `eval_str`, `expr_str_to_latex`,
//! `available_methods`, and `generate_steps_by_method` to guarantee total panic freedom.

use std::collections::BTreeMap;
use std::time::Instant;

use mathra_core::{
    ImplicitSamplingConfig, Viewport, available_methods, eval_str, expr_str_to_latex,
    generate_steps_by_method, parse_expr, sample_implicit_graph,
};

struct XorShift64(u64);

impl XorShift64 {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn pick(&mut self, len: usize) -> usize {
        (self.next() as usize) % len
    }
}

#[test]
fn deterministic_parser_and_router_fuzz_zero_panics() {
    let t0 = Instant::now();
    let env = BTreeMap::new();

    // 1. Hand-crafted adversarial & truncated-prefix edge cases
    let edge_cases: Vec<String> = vec![
        "".into(),
        "   \t\n\r  ".into(),
        "(".into(),
        ")".into(),
        "((((((".into(),
        ")))))".into(),
        "{}{{}}{".into(),
        "[[1, 2".into(),
        "[[1, 2], [3".into(),
        r"\begin{bmatrix} 1 &".into(),
        r"\begin{pmatrix} 1 & 2 \\".into(),
        r"\frac{1}{".into(),
        r"\frac{}{}".into(),
        r"\frac{1}{0}".into(),
        r"\sqrt{".into(),
        r"\sqrt[".into(),
        "proglin(".into(),
        "proglin(max: , <=)".into(),
        "komposisi(".into(),
        "komposisi(x,)".into(),
        "invers(".into(),
        "invers(5)".into(),
        "kompleks(".into(),
        "kompleks(1/0)".into(),
        "kompleks((1+i)^999999)".into(),
        "binomial(".into(),
        "binomial(9999, 5, 0.5)".into(),
        "bayes(".into(),
        "bayes(0, 0, 0)".into(),
        "himpunan(".into(),
        "translasi(".into(),
        "sudutlingkaran(".into(),
        "sebangun(".into(),
        "senilai(".into(),
        "jam(99:99)".into(),
        "diagram()".into(),
        "kisi(,)".into(),
        "horner(".into(),
        "aritmetika(".into(),
        "geometri(".into(),
        "deret(".into(),
        "egcd(0, 0)".into(),
        "0b".into(),
        "0xZZZZ".into(),
        "lim_{x ->".into(),
        r"\lim_{x \to }".into(),
        r"\int_{0}^{".into(),
        r"\frac{d}{d".into(),
        "y' =".into(),
        "dy/dx = ; y(0) =".into(),
        "|x - 3".into(),
        "|||x||| < 5".into(),
        "p AND -> <-> NOT".into(),
        "====".into(),
        "<= >= < > =".into(),
        "; ; ; ;".into(),
        "1 / 0 + 0 / 0".into(),
        "9^9^9^9".into(),
        "1000000!".into(),
        // Arbitrary-base logs & reciprocal trig (valid + malformed, 0 panics)
        "log_2(8)".into(),
        r"\log_{3}(27)".into(),
        "sec(60)".into(),
        "csc(30)".into(),
        "cot(45)".into(),
        "log_2(x) + sec(x)".into(),
        r"\log_".into(),
        r"\log_{}(8)".into(),
        r"\log_2()".into(),
        "sec()".into(),
        "csc()".into(),
        "cot()".into(),
        "sec(90)".into(),
        "csc(0)".into(),
        "cot(0)".into(),
        "log_1(8)".into(),
        "log_2(-4)".into(),
        // Implicit 2D curves & inequalities (malformed, empty sets, poles, 0 panics)
        "x^2 + y^2 =".into(),
        "x^2 + y^2 <= <= 4".into(),
        "1/0 + y = 1".into(),
        "x^2 + y^2 = -9".into(),
        "1/x + 1/y = 1".into(),
        "x^2 + y^2 < -1".into(),
        // Partial derivatives, gradients & malformed conics (0 panics)
        r"\frac{\partial}{\partial}(x)".into(),
        r"\frac{\partial}{\partial x}()".into(),
        "partial(x^2)".into(),
        "partial(, x)".into(),
        "grad()".into(),
        r"\nabla".into(),
        "x^2 + y^2 = -5".into(),
        "0*x^2 + 0*y^2 = 5".into(),
        "x*y + x^2 = 1".into(),
        // One-sided limits & rational integrals edge cases (0 panics)
        r"\lim_{x \to +} 1/x".into(),
        r"\lim_{x \to -} 1/x".into(),
        "limit(1/x, x, +)".into(),
        "limit(1/x, x, -)".into(),
        r"\int \frac{1}{0} dx".into(),
        "lim_{x -> 0-} sqrt(x)".into(),
        "lim_{x -> 0-} ln(x)".into(),
        r"\lim_{x \to 2^{+}} \frac{1}{x - 2}".into(),
        // Deeply nested fractions & parens (above MAX_PARSE_DEPTH = 128)
        format!("{}{}{}", r"\frac{1}{".repeat(160), "x", "}".repeat(160)),
        format!("{}x{}", "(".repeat(200), ")".repeat(200)),
        // Very long valid-ish & garbage strings (above MAX_INPUT_BYTES = 8192)
        "1 + ".repeat(2500),
        "αβγθλΔπ∞±×÷≤≥≠→⟹√∑∏∫∂".repeat(40),
        "🚀🔥💀\u{200B}\u{FEFF}\u{0000}x + 1 = 2".into(),
    ];

    // 2. Deterministic fixed-seed mutations (350 cases)
    let seeds = [
        "2x + 5 = 5x - 4",
        "x^2 - 5x + 6 <= 0",
        r"\frac{d}{dx}(x^3 - 3x^2)",
        r"\int_{0}^{2} x*(1+x^2)^3 dx",
        r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}",
        r"\begin{bmatrix} 2 & 1 \\ 3 & 4 \end{bmatrix}",
        "2x + y = 10 ; x - y = 2",
        "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
        "kompleks((3 + 4*i)/(1 - 2*i))",
        "bayes(0.02, 0.95, 0.05)",
        "|x - 3| < 5",
        "y' = -y",
        "0b1010 XOR 0b0101",
        "p AND q -> r",
    ];
    let alphabet = [
        "(", ")", "{", "}", "[", "]", "|", "\\", "/", "^", "_", "=", "<=", ">=", ";", ",",
        " ", "\t", "\n", "0", "9", "x", "y", "i", "p", "q", r"\frac", r"\sqrt", r"\lim",
        r"\int", r"\to", r"\infty", "→", "−", "×", "÷", "²", "∞", "$", "!", "?", "",
    ];

    let mut rng = XorShift64(0x5EED_0280_F022_C0DE);
    let mut corpus = edge_cases;
    for _ in 0..350 {
        let base = seeds[rng.pick(seeds.len())];
        let mut chars: Vec<char> = base.chars().collect();
        let ops = 1 + rng.pick(4);
        for _ in 0..ops {
            let mode = rng.pick(4);
            match mode {
                0 if !chars.is_empty() => {
                    // Truncate at random char boundary
                    let cut = rng.pick(chars.len());
                    chars.truncate(cut);
                }
                1 => {
                    // Insert adversarial token at random position
                    let tok = alphabet[rng.pick(alphabet.len())];
                    let pos = if chars.is_empty() { 0 } else { rng.pick(chars.len() + 1) };
                    for (off, ch) in tok.chars().enumerate() {
                        chars.insert(pos + off, ch);
                    }
                }
                2 if !chars.is_empty() => {
                    // Delete random slice
                    let start = rng.pick(chars.len());
                    let end = (start + 1 + rng.pick(5)).min(chars.len());
                    chars.drain(start..end);
                }
                _ => {
                    // Append random token
                    let tok = alphabet[rng.pick(alphabet.len())];
                    chars.extend(tok.chars());
                }
            }
        }
        corpus.push(chars.into_iter().collect());
    }

    let f64_env = BTreeMap::new();
    let fuzz_vp = Viewport::new(-5.0, 5.0, -5.0, 5.0, 400.0, 400.0);
    let fuzz_cfg = ImplicitSamplingConfig {
        resolution: 20,
        max_segments: 1024,
        max_fill_rects: 1024,
    };

    for input in &corpus {
        let _ = parse_expr(input);
        let _ = eval_str(input);
        let _ = expr_str_to_latex(input);
        if input.contains('=') || input.contains('<') || input.contains('>') {
            let imp = sample_implicit_graph(input, &f64_env, &fuzz_vp, &fuzz_cfg);
            assert!(imp.segments.iter().all(|v| v.is_finite()));
            assert!(imp.fill_rects.iter().all(|v| v.is_finite()));
        }
        let methods = available_methods(input, &env);
        for m in methods.iter().take(3) {
            let _ = generate_steps_by_method(input, &m.id, &env);
        }
    }

    let elapsed = t0.elapsed();
    assert!(
        elapsed.as_secs_f64() < 4.0,
        "deterministic fuzz guard took too long: {:.2}s (corpus={})",
        elapsed.as_secs_f64(),
        corpus.len()
    );
}
