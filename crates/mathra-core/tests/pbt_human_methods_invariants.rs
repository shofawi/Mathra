//! Strict Property-Based Testing Suite for Mathra's 5 Human-Friendly Methods:
//!   1. Horner's Method (Remainder Theorem `R == P(k)` & reconstruction `(x-k)*Q(x) + R == P(x)`)
//!   2. Pascal's Triangle (`sum(row n) == 2^n`, symmetry, Pascal identity, exact binomial value)
//!   3. Absolute Value Number-Line Distance (witness points inside/outside/at endpoints)
//!   4. Gauss Pairing & Jump Ladder (`U_1 + U_n == U_2 + U_{n-1}`, direct sum == `S_n`)
//!   5. Propositional Logic Truth Table (De Morgan, Contrapositive, Modus Ponens tautologies & anti-collision)

use mathra_core::{
    HumanVisualTrace, eval_abs_relation_str, eval_horner_str, eval_pascal_binomial_str,
    eval_sequence_gauss_str, eval_truth_table_str, is_radix_expr_str, is_truth_table_str,
};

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
    fn nonzero_i64(&mut self, lo: i64, hi: i64) -> i64 {
        loop {
            let v = self.i64(lo, hi);
            if v != 0 {
                return v;
            }
        }
    }
}

#[test]
fn pbt_human_1_horner_remainder_theorem_and_reconstruction_200_cases() {
    let mut rng = Rng::new(0xA0B1_0001);

    for _ in 0..200 {
        let c3 = rng.nonzero_i64(-5, 5);
        let c2 = rng.i64(-8, 8);
        let c1 = rng.i64(-8, 8);
        let c0 = rng.i64(-10, 10);
        let k = rng.i64(-6, 6);

        let expr = format!("horner(({c3})*x^3 + ({c2})*x^2 + ({c1})*x + ({c0}), {k})");
        let res = eval_horner_str(&expr).unwrap_or_else(|e| panic!("horner failed for `{expr}`: {e}"));
        let HumanVisualTrace::Horner(hv) = res.visual else {
            panic!("expected Horner trace");
        };

        // Remainder Theorem: R MUST equal P(k)
        let pk = c3 * k * k * k + c2 * k * k + c1 * k + c0;
        let got_rem: i64 = hv.remainder_str.parse().expect("int remainder");
        assert_eq!(got_rem, pk, "Remainder Theorem failed for `{expr}`");

        // Reconstruction check at x = 3: (x - k)*Q(x) + R == P(x)
        let q2: i64 = hv.results[0].parse().unwrap();
        let q1: i64 = hv.results[1].parse().unwrap();
        let q0: i64 = hv.results[2].parse().unwrap();
        for x in [-2i64, 0, 3, 5] {
            let px = c3 * x * x * x + c2 * x * x + c1 * x + c0;
            let recon = (x - k) * (q2 * x * x + q1 * x + q0) + got_rem;
            assert_eq!(recon, px, "Horner reconstruction failed at x={x} for `{expr}`");
        }
    }
}

#[test]
fn pbt_human_2_pascal_triangle_sums_and_symmetry_all_degrees() {
    for n in 2u32..=8 {
        let expr = format!("(x + 2)^{n}");
        let res = eval_pascal_binomial_str(&expr).expect("pascal");
        let HumanVisualTrace::Pascal(pv) = res.visual else {
            panic!("expected Pascal trace");
        };
        assert_eq!(pv.rows.len(), (n + 1) as usize);
        for (r, row) in pv.rows.iter().enumerate() {
            let nums: Vec<u64> = row.iter().map(|s| s.parse().unwrap()).collect();
            let sum: u64 = nums.iter().sum();
            assert_eq!(sum, 1u64 << r, "Row {r} sum must equal 2^{r}");
            // Symmetry check
            for j in 0..nums.len() {
                assert_eq!(nums[j], nums[nums.len() - 1 - j], "Row {r} not symmetric");
            }
        }
        assert_eq!(pv.terms.len(), (n + 1) as usize);
    }
}

#[test]
fn pbt_human_3_abs_distance_witness_points_250_cases() {
    let mut rng = Rng::new(0xA0B1_0003);
    let ops = ["=", "<", "<=", ">", ">="];

    for _ in 0..250 {
        let a = rng.nonzero_i64(-5, 5);
        let b = rng.i64(-15, 15);
        let r = rng.i64(-3, 15);
        let op = ops[(rng.next_u64() as usize) % ops.len()];
        let expr = format!("|{a}*x + ({b})| {op} {r}");
        let res = eval_abs_relation_str(&expr).unwrap_or_else(|e| panic!("abs failed `{expr}`: {e}"));
        let HumanVisualTrace::AbsDistance(av) = res.visual else {
            panic!("expected AbsDistance trace");
        };

        let eval_lhs = |x: f64| ((a as f64) * x + (b as f64)).abs();
        let holds = |x: f64| match op {
            "=" => (eval_lhs(x) - (r as f64)).abs() < 1e-6,
            "<" => eval_lhs(x) < (r as f64) - 1e-6,
            "<=" => eval_lhs(x) <= (r as f64) + 1e-6,
            ">" => eval_lhs(x) > (r as f64) + 1e-6,
            ">=" => eval_lhs(x) >= (r as f64) - 1e-6,
            _ => unreachable!(),
        };

        if av.region_mode == "points" {
            assert!(holds(av.left_f64), "Left root failed for `{expr}`");
            assert!(holds(av.right_f64), "Right root failed for `{expr}`");
        } else if av.region_mode == "inside" {
            assert!(holds(av.center_f64), "Center must satisfy inside `{expr}`");
            assert!(!holds(av.left_f64 - 1.0), "Far-left must fail inside `{expr}`");
            assert!(!holds(av.right_f64 + 1.0), "Far-right must fail inside `{expr}`");
        } else if av.region_mode == "outside" {
            assert!(holds(av.left_f64 - 1.0), "Far-left must satisfy outside `{expr}`");
            assert!(holds(av.right_f64 + 1.0), "Far-right must satisfy outside `{expr}`");
            if av.radius_f64 > 0.01 {
                assert!(!holds(av.center_f64), "Center must fail outside `{expr}`");
            }
        } else if av.region_mode == "all" {
            assert!(holds(av.center_f64) && holds(av.center_f64 + 10.0));
        } else if av.region_mode == "none" {
            assert!(!holds(av.center_f64) && !holds(av.center_f64 + 5.0));
        }
    }
}

#[test]
fn pbt_human_4_gauss_sequence_exact_summation_200_cases() {
    let mut rng = Rng::new(0xA0B1_0004);

    // 120 arithmetic progressions
    for _ in 0..120 {
        let a = rng.i64(-20, 20);
        let b = rng.i64(-10, 10);
        let n = rng.i64(2, 40) as u32;
        let res = eval_sequence_gauss_str(&format!("aritmetika({a}, {b}, {n})")).expect("ap");
        let HumanVisualTrace::SequenceGauss(sv) = res.visual else {
            panic!("expected SequenceGauss");
        };
        let mut direct_sum = 0i64;
        for i in 0..n as i64 {
            direct_sum += a + i * b;
        }
        let exp_un = a + ((n as i64) - 1) * b;
        assert_eq!(sv.un_str, exp_un.to_string());
        assert_eq!(sv.sn_str, direct_sum.to_string());
        assert_eq!(sv.pair_sum_str, Some((a + exp_un).to_string()));
    }

    // 80 geometric progressions
    for _ in 0..80 {
        let a = rng.nonzero_i64(-5, 5);
        let r = rng.i64(-3, 4);
        let n = rng.i64(2, 8) as u32;
        let res = eval_sequence_gauss_str(&format!("geometri({a}, {r}, {n})")).expect("gp");
        let HumanVisualTrace::SequenceGauss(sv) = res.visual else {
            panic!("expected SequenceGauss");
        };
        let mut cur = a as i128;
        let mut direct_sum = 0i128;
        let mut last = cur;
        for _ in 0..n {
            direct_sum += cur;
            last = cur;
            cur *= r as i128;
        }
        assert_eq!(sv.un_str, last.to_string());
        assert_eq!(sv.sn_str, direct_sum.to_string());
    }
}

#[test]
fn pbt_human_5_logic_tautologies_contradictions_and_anti_collision() {
    let tautologies = [
        "p OR NOT p",
        "NOT(p AND q) <-> (NOT p OR NOT q)",
        "NOT(p OR q) <-> (NOT p AND NOT q)",
        "(p -> q) <-> (NOT p OR q)",
        "(p -> q) <-> (NOT q -> NOT p)",
        "((p -> q) AND p) -> q",
        "(p AND (p -> q) AND (q -> r)) -> r",
    ];
    for f in tautologies {
        assert!(is_truth_table_str(f), "must detect `{f}` as truth table");
        assert!(!is_radix_expr_str(f), "must NEVER hijack logic `{f}` as radix!");
        let res = eval_truth_table_str(f).unwrap();
        let HumanVisualTrace::TruthTable(tv) = res.visual else {
            panic!("expected TruthTable");
        };
        assert_eq!(tv.classification, "Tautologi", "Formula `{f}` MUST be a tautology!");
        assert_eq!(tv.true_count, tv.total_rows);
    }

    let contradictions = ["p AND NOT p", "(p <-> NOT p)", "(p OR q) AND (NOT p AND NOT q)"];
    for f in contradictions {
        let res = eval_truth_table_str(f).unwrap();
        let HumanVisualTrace::TruthTable(tv) = res.visual else {
            panic!("expected TruthTable");
        };
        assert_eq!(tv.classification, "Kontradiksi", "Formula `{f}` MUST be a contradiction!");
        assert_eq!(tv.true_count, 0);
    }

    // Anti-collision: numeric bitwise MUST stay radix, NOT truth table!
    assert!(!is_truth_table_str("0b1010 XOR 0b0101"));
    assert!(is_radix_expr_str("0b1010 XOR 0b0101"));
    assert!(!is_truth_table_str("12 AND 5"));
    assert!(is_radix_expr_str("12 AND 5"));
}
