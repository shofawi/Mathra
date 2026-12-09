//! Strict Property-Based Testing Suite for Mathra Multi-Base (Binary, Octal, Decimal, Hex),
//! Two's Complement, Bitwise (`AND`, `OR`, `XOR`, `NOT`, `<<`, `>>`), and Modulo Engine.

use mathra_core::{available_methods, eval_radix_expr_str, generate_steps_by_method, is_radix_expr_str};
use std::collections::BTreeMap;

struct Rng(u64);
impl Rng {
    fn new(seed: u64) -> Self {
        Self(seed | 1)
    }
    fn next_u64(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x >> 12;
        x ^= x << 25;
        x ^= x >> 27;
        self.0 = x;
        x.wrapping_mul(0x2545_F491_4F6C_DD1D)
    }
    fn i64(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next_u64() % span) as i64
    }
}

#[test]
fn pbt_radix_1_roundtrip_dec_bin_hex_oct_500_cases() {
    let mut rng = Rng::new(0xB1A1_0001);

    for i in 0..500 {
        let n = if i < 20 {
            i as i128
        } else if i < 260 {
            rng.i64(0, 255) as i128
        } else {
            rng.i64(256, 65_535) as i128
        };

        let r_dec = eval_radix_expr_str(&format!("{n} to bin")).expect("dec->bin");
        assert_eq!(r_dec.value, n);

        // Roundtrip through 0b..., 0x..., 0o..., and subscript `_2`, `_16`
        let from_bin = eval_radix_expr_str(&format!("0b{}", r_dec.bin_str)).expect("from bin");
        let from_hex = eval_radix_expr_str(&r_dec.hex_str).expect("from hex");
        let from_oct = eval_radix_expr_str(&r_dec.oct_str).expect("from oct");
        let from_sub2 = eval_radix_expr_str(&format!("{}_2", r_dec.bin_str)).expect("from _2");
        let from_sub16 =
            eval_radix_expr_str(&format!("{}_16", r_dec.hex_str.trim_start_matches("0x")))
                .expect("from _16");

        assert_eq!(from_bin.value, n, "BIN roundtrip failed for {n}");
        assert_eq!(from_hex.value, n, "HEX roundtrip failed for {n}");
        assert_eq!(from_oct.value, n, "OCT roundtrip failed for {n}");
        assert_eq!(from_sub2.value, n, "_2 roundtrip failed for {n}");
        assert_eq!(from_sub16.value, n, "_16 roundtrip failed for {n}");

        // Verify nibbles reconstruct exact hex_str
        let nib_hex: String = r_dec
            .visual
            .nibbles
            .iter()
            .map(|nb| nb.hex_digit.as_str())
            .collect();
        assert_eq!(format!("0x{nib_hex}"), r_dec.hex_str, "Nibble hex mismatch for {n}");
    }
}

#[test]
fn pbt_radix_2_bitwise_algebra_demorgan_and_twos_500_cases() {
    let mut rng = Rng::new(0xB1A1_0002);

    for _ in 0..500 {
        let a = rng.i64(0, 255);
        let b = rng.i64(0, 255);

        // Commutativity of AND, OR, XOR
        for op in ["AND", "OR", "XOR"] {
            let ab = eval_radix_expr_str(&format!("0x{a:02X} {op} 0x{b:02X}")).unwrap();
            let ba = eval_radix_expr_str(&format!("0x{b:02X} {op} 0x{a:02X}")).unwrap();
            assert_eq!(ab.value, ba.value, "{op} not commutative for {a}, {b}");
        }

        // Self-inverse XOR: (A XOR B) XOR B == A, and A XOR A == 0
        let axb = eval_radix_expr_str(&format!("{a} XOR {b}")).unwrap().value;
        let back = eval_radix_expr_str(&format!("{axb} XOR {b}")).unwrap().value;
        assert_eq!(back, a as i128, "XOR self-inverse failed");
        assert_eq!(eval_radix_expr_str(&format!("{a} XOR {a}")).unwrap().value, 0);

        // De Morgan's Laws (8-bit): NOT(A AND B) == (NOT A) OR (NOT B)
        let a_and_b = eval_radix_expr_str(&format!("{a} AND {b}")).unwrap().value;
        let not_and = eval_radix_expr_str(&format!("NOT {a_and_b}")).unwrap().value;
        let not_a = eval_radix_expr_str(&format!("NOT {a}")).unwrap().value;
        let not_b = eval_radix_expr_str(&format!("NOT {b}")).unwrap().value;
        let or_nots = eval_radix_expr_str(&format!("{not_a} OR {not_b}")).unwrap().value;
        assert_eq!(not_and, or_nots, "De Morgan 1 failed for ({a}, {b})");

        // De Morgan 2: NOT(A OR B) == (NOT A) AND (NOT B)
        let a_or_b = eval_radix_expr_str(&format!("{a} OR {b}")).unwrap().value;
        let not_or = eval_radix_expr_str(&format!("NOT {a_or_b}")).unwrap().value;
        let and_nots = eval_radix_expr_str(&format!("{not_a} AND {not_b}")).unwrap().value;
        assert_eq!(not_or, and_nots, "De Morgan 2 failed for ({a}, {b})");

        // Shift-left by k in 0..=3 matches (a * 2^k) mod 256
        let k = rng.i64(0, 3);
        let shl = eval_radix_expr_str(&format!("0x{a:02X} << {k}")).unwrap().value;
        assert_eq!(shl, ((a << k) & 0xff) as i128, "SHL mismatch for {a} << {k}");

        // Two's Complement additive inverse: u8(twos(-x)) + x == 0 (mod 256)
        let x = rng.i64(1, 128);
        let tw = eval_radix_expr_str(&format!("twos(-{x})")).unwrap();
        let tw_u8 = i64::from_str_radix(&tw.bin_str, 2).unwrap();
        assert_eq!((tw_u8 + x) % 256, 0, "Two's complement inverse failed for -{x}");
    }
}

#[test]
fn pbt_radix_3_modulo_euclidean_invariants_300_cases() {
    let mut rng = Rng::new(0xB1A1_0003);

    for _ in 0..300 {
        let a = rng.i64(-50_000, 50_000);
        let m = rng.i64(1, 2000);
        let res = eval_radix_expr_str(&format!("{a} mod {m}")).expect("mod");
        assert!(
            res.value >= 0 && res.value < m as i128,
            "Euclidean remainder out of bounds: {a} mod {m} = {}",
            res.value
        );
        assert_eq!(
            ((a as i128) - res.value) % (m as i128),
            0,
            "Divisibility invariant failed for {a} mod {m}"
        );
    }
}

#[test]
fn pbt_radix_4_adversarial_inputs_methods_and_anti_collision() {
    let empty = BTreeMap::new();

    // Invalid digits & dangerous ops MUST return Err cleanly (never panic)
    let invalid_cases = [
        "0b102",
        "0b",
        "0o89",
        "0o",
        "0xGG",
        "0x",
        "102_2",
        "17 mod 0",
        "0b1010 << 64",
        "0b1010 >> 99",
        "0b1010 << -1",
        "NOT",
        "AND 0x0F",
    ];
    for bad in invalid_cases {
        assert!(
            eval_radix_expr_str(bad).is_err(),
            "Invalid radix expression `{bad}` MUST fail cleanly"
        );
    }

    // Standard math, equations, inequalities, units, calculus MUST NOT be hijacked by radix detector
    let non_radix_cases = [
        "360",
        "12 + 3 * 4",
        "3/4 + 2/5",
        "2x + 5 = 15",
        "x^2 - 5x + 6 = 0",
        "-2x < 6",
        "3x >= 9",
        "x + y = 5 ; x - y = 1",
        r"1\text{km} + 250\text{m}",
        r"\int 3x^2 dx",
        r"\lim_{x \to 0} \frac{\sin(x)}{x}",
        r"\begin{pmatrix}1 & 2 \\ 3 & 4\end{pmatrix}",
    ];
    for expr in non_radix_cases {
        assert!(
            !is_radix_expr_str(expr),
            "Anti-collision violated: `{expr}` was misclassified as radix!"
        );
    }

    // Verify method router works on both explicit radix expressions and standalone integers
    let m_rad = available_methods("0x2A + 0x0E", &empty);
    assert_eq!(m_rad.len(), 1);
    assert_eq!(m_rad[0].id, "radix_steps");
    assert!(generate_steps_by_method("0x2A + 0x0E", "radix_steps", &empty).is_ok());

    let m_int = available_methods("42", &empty);
    assert!(m_int.iter().any(|m| m.id == "radix_convert"));
    assert!(generate_steps_by_method("42", "radix_convert", &empty).is_ok());
}
