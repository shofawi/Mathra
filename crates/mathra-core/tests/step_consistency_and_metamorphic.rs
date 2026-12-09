//! Step-Consistency & Metamorphic / Round-Trip Verification Suite for Mathra.
//!
//! Unlike standard end-result unit tests, this suite verifies:
//!   1. Intermediate-step mathematical consistency (every single line in a derivation
//!      preserves equivalence or exact recurrence invariants, preventing misleading steps).
//!   2. Metamorphic & round-trip laws (d/dx(∫ f dx) == f, ratio/scale inverses,
//!      exhaustive 720-minute analog clock mirror symmetry, pie-chart 100%/360° conservation,
//!      and lattice grid + diagonal carry exactness).

use std::collections::BTreeMap;

use dashu::integer::IBig;
use mathra_core::{
    ExactValue, HumanVisualTrace, MethodStepsOutput, antiderivative_expr, differentiate_expr,
    eval_circle_similarity_str, eval_clock_angle_str, eval_geo_transform_str, eval_horner_str,
    eval_pascal_binomial_str, eval_pie_chart_str, eval_radix_expr_str, eval_ratio_scale_str,
    eval_sequence_gauss_str, eval_venn_str, generate_column_multiplication,
    generate_lattice_mul_trace, generate_porogapit, generate_steps_by_method, parse_expr,
};

struct SplitMix64(u64);
impl SplitMix64 {
    fn next(&mut self) -> u64 {
        self.0 = self.0.wrapping_add(0x9E37_79B9_7F4A_7C15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xBF58_476D_1CE4_E5B9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94D0_49BB_1331_11EB);
        z ^ (z >> 31)
    }
    fn i64(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next() % span) as i64
    }
}

#[test]
fn step_consistency_porogapit_and_column_mul_every_intermediate_row() {
    let mut rng = SplitMix64(0x57E9_C001);

    // 1. Porogapit step-by-step invariant across 120 randomized divisions
    for _ in 0..120 {
        let dividend = rng.i64(10, 99_999);
        let divisor = rng.i64(2, 97);
        let trace = generate_porogapit(&IBig::from(dividend), &IBig::from(divisor), 0).unwrap();

        let mut prev_rem: i64 = 0;
        let mut built_q: i64 = 0;
        for (idx, st) in trace.steps.iter().enumerate() {
            let wv: i64 = st.working_value.parse().unwrap();
            let prod: i64 = st.product.parse().unwrap();
            let rem: i64 = st.remainder.parse().unwrap();
            let qd = st.quotient_digit as i64;

            if idx > 0 {
                let brought = st.brought_down_digit.expect("brought down digit") as i64;
                assert_eq!(
                    wv,
                    prev_rem * 10 + brought,
                    "porogapit working_value mismatch at step {idx} for {dividend}/{divisor}"
                );
            }
            assert_eq!(prod, qd * divisor, "porogapit product mismatch at step {idx}");
            assert_eq!(rem, wv - prod, "porogapit remainder mismatch at step {idx}");
            assert!(rem >= 0 && rem < divisor, "porogapit remainder out of range at step {idx}");

            prev_rem = rem;
            built_q = built_q * 10 + qd;
        }
        let final_q: i64 = trace.integer_quotient.parse().unwrap();
        let final_r: i64 = trace.remainder.parse().unwrap();
        assert_eq!(built_q, final_q);
        assert_eq!(final_q * divisor + final_r, dividend);
    }

    // 2. Column multiplication partial-product step consistency across 120 randomized pairs
    for _ in 0..120 {
        let a = rng.i64(-9_999, 9_999);
        let b = rng.i64(-999, 999);
        let trace = generate_column_multiplication(&IBig::from(a), &IBig::from(b));

        let abs_a = a.unsigned_abs() as i128;
        let mut sum_shifted: i128 = 0;
        for row in &trace.partial_products {
            let rv: i128 = row.value.parse().unwrap();
            assert_eq!(
                rv,
                abs_a * (row.multiplier_digit as i128),
                "column mul partial row mismatch for {a}*{b}"
            );
            sum_shifted += rv * 10i128.pow(row.shift as u32);
        }
        let expected_abs = (a as i128 * b as i128).abs();
        assert_eq!(sum_shifted, expected_abs);
        assert_eq!(trace.final_product, (a as i128 * b as i128).to_string());
    }
}

#[test]
fn step_consistency_lattice_grid_and_diagonal_carries() {
    let mut rng = SplitMix64(0x1A77_1CE5);
    for _ in 0..200 {
        let a = rng.i64(-99_999, 99_999);
        let b = rng.i64(-9_999, 9_999);
        let (tr, steps) = generate_lattice_mul_trace(&IBig::from(a), &IBig::from(b)).unwrap();
        assert_eq!(steps.len(), 4);

        let rows = tr.right_digits.len();
        let cols = tr.top_digits.len();
        assert_eq!(tr.grid.len(), rows);

        // Verify every single lattice cell (tens*10 + ones == top*right)
        let mut check_diags = vec![0u32; rows + cols];
        for r in 0..rows {
            assert_eq!(tr.grid[r].len(), cols);
            for c in 0..cols {
                let cell = &tr.grid[r][c];
                assert!(cell.tens <= 8 && cell.ones <= 9);
                assert_eq!(
                    cell.tens * 10 + cell.ones,
                    tr.top_digits[c] * tr.right_digits[r],
                    "cell ({r},{c}) mismatch for {a}*{b}"
                );
                let base = (cols - 1 - c) + (rows - 1 - r);
                check_diags[base] += cell.ones as u32;
                check_diags[base + 1] += cell.tens as u32;
            }
        }
        assert_eq!(tr.diag_raw_sums, check_diags);

        // Verify diagonal carry recurrence at EVERY diagonal channel
        let mut expected_carry = 0u32;
        for k in 0..(rows + cols) {
            assert_eq!(tr.diag_carries_in[k], expected_carry);
            let total = tr.diag_raw_sums[k] + expected_carry;
            assert_eq!(tr.diag_digits_out[k], (total % 10) as u8);
            expected_carry = total / 10;
        }
        assert_eq!(expected_carry, 0);
        assert_eq!(tr.final_product, (a as i128 * b as i128).to_string());
    }
}

#[test]
fn step_consistency_linear_equation_every_step_preserves_root() {
    let mut rng = SplitMix64(0xE00A_7104);
    let empty = BTreeMap::new();

    for _ in 0..80 {
        let x_true = rng.i64(-15, 15);
        let a = loop {
            let v = rng.i64(-9, 9);
            if v != 0 {
                break v;
            }
        };
        let c = loop {
            let v = rng.i64(-9, 9);
            if v != a {
                break v;
            }
        };
        let b = rng.i64(-20, 20);
        let d = (a - c) * x_true + b;
        let eq = format!("{a}*x + ({b}) = {c}*x + ({d})");

        let mut env_x = BTreeMap::new();
        env_x.insert("x".to_string(), ExactValue::from_int(x_true));

        for method_id in ["linear_transpose", "linear_balance"] {
            let out = generate_steps_by_method(&eq, method_id, &empty).unwrap();
            let steps = match out {
                MethodStepsOutput::StepsList { steps, .. }
                | MethodStepsOutput::AlgebraVisual { steps, .. } => steps,
                _ => continue,
            };
            assert!(steps.len() >= 2, "expected multiple steps for {eq}");
            for (idx, st) in steps.iter().enumerate() {
                if let (Ok(lhs), Ok(rhs)) = (parse_expr(&st.left_latex), parse_expr(&st.right_latex))
                    && let (Ok(lv), Ok(rv)) = (lhs.eval(&env_x), rhs.eval(&env_x))
                {
                    assert_eq!(
                        lv, rv,
                        "Intermediate step {idx} of `{method_id}` broke equivalence for `{eq}` (x={x_true}): `{}` vs `{}`",
                        st.left_latex, st.right_latex
                    );
                }
            }
        }
    }
}

#[test]
fn step_consistency_horner_pascal_gauss_and_radix() {
    let mut rng = SplitMix64(0x9090_1234);

    // 1. Horner column-by-column recurrence check
    for _ in 0..60 {
        let c3 = loop { let v = rng.i64(-5, 5); if v != 0 { break v; } };
        let c2 = rng.i64(-8, 8);
        let c1 = rng.i64(-8, 8);
        let c0 = rng.i64(-10, 10);
        let k = rng.i64(-6, 6);
        let out = eval_horner_str(&format!(
            "horner(({c3})*x^3 + ({c2})*x^2 + ({c1})*x + ({c0}), {k})"
        ))
        .unwrap();
        let HumanVisualTrace::Horner(hv) = out.visual else { panic!("expected Horner") };
        let coeffs: Vec<i64> = hv.coeffs.iter().map(|s| s.parse().unwrap()).collect();
        let results: Vec<i64> = hv.results.iter().map(|s| s.parse().unwrap()).collect();
        assert_eq!(results[0], coeffs[0]);
        for i in 1..coeffs.len() {
            let prod_i: i64 = hv.products[i].parse().unwrap();
            assert_eq!(prod_i, results[i - 1] * k);
            assert_eq!(results[i], coeffs[i] + prod_i);
        }
        let expected_pk = c3 * k.pow(3) + c2 * k.pow(2) + c1 * k + c0;
        assert_eq!(*results.last().unwrap(), expected_pk);
    }

    // 2. Pascal triangle recurrence & row sum = 2^r
    for n in 2..=8 {
        let out = eval_pascal_binomial_str(&format!("(x + 3)^{n}")).unwrap();
        let HumanVisualTrace::Pascal(pv) = out.visual else { panic!("expected Pascal") };
        assert_eq!(pv.rows.len(), (n + 1) as usize);
        for r in 0..=n as usize {
            let row: Vec<u64> = pv.rows[r].iter().map(|s| s.parse().unwrap()).collect();
            assert_eq!(row.iter().sum::<u64>(), 1u64 << r);
            if r > 0 {
                let prev: Vec<u64> = pv.rows[r - 1].iter().map(|s| s.parse().unwrap()).collect();
                for j in 1..r {
                    assert_eq!(row[j], prev[j - 1] + prev[j]);
                }
            }
        }
    }

    // 3. Gauss pairing consistency: every pair sums to a1 + an
    for _ in 0..40 {
        let a = rng.i64(-20, 20);
        let b = rng.i64(-10, 10);
        let n = rng.i64(2, 24);
        let out = eval_sequence_gauss_str(&format!("aritmetika({a}, {b}, {n})")).unwrap();
        let HumanVisualTrace::SequenceGauss(sv) = out.visual else { panic!("expected Seq") };
        let pair_sum: i64 = sv.pair_sum_str.as_ref().unwrap().parse().unwrap();
        for (l, r) in &sv.gauss_pairs {
            let lv: i64 = l.parse().unwrap();
            let rv: i64 = r.parse().unwrap();
            assert_eq!(lv + rv, pair_sum);
        }
        let un: i64 = sv.un_str.parse().unwrap();
        let sn: i64 = sv.sn_str.parse().unwrap();
        assert_eq!(un, a + (n - 1) * b);
        assert_eq!(sn * 2, n * (a + un));
    }

    // 4. Radix repeated-division step reconstruction
    for _ in 0..50 {
        let v = rng.i64(1, 50_000);
        let res = eval_radix_expr_str(&format!("{v} to bin")).unwrap();
        assert!(!res.visual.division_rows.is_empty());
        let mut reconstructed: i128 = 0;
        for (bit_pos, row) in res.visual.division_rows.iter().enumerate() {
            let divd: i128 = row.dividend.parse().unwrap();
            let quot: i128 = row.quotient.parse().unwrap();
            let divr = row.divisor as i128;
            assert_eq!(quot * divr + row.remainder as i128, divd);
            reconstructed += (row.remainder as i128) << bit_pos;
        }
        assert_eq!(reconstructed, v as i128);
    }
}

#[test]
fn metamorphic_calculus_roundtrip_and_sd_complete_laws() {
    // 1. Metamorphic Calculus FTC round-trip: d/dx (∫ f(x) dx) == f(x)
    let integrands = [
        "3*x^2 - 4*x + 5",
        "x^4 + 2*x^3 - x",
        "sin(2*x) + cos(x)",
        "exp(3*x)",
        "1/x + 2*x",
    ];
    let sample_xs = [0.5_f64, 1.2, 2.3, 3.1, 4.0];
    let empty_f64 = BTreeMap::new();
    for src in integrands {
        let f = parse_expr(src).unwrap();
        let anti = antiderivative_expr(&f, "x").expect("antiderivative");
        let back = differentiate_expr(&anti, "x").expect("differentiate antiderivative");
        for &x in &sample_xs {
            let fv = f.eval_f64("x", x, &empty_f64);
            let bv = back.eval_f64("x", x, &empty_f64);
            assert!(
                (fv - bv).abs() < 1e-7,
                "FTC round-trip failed on `{src}` at x={x}: f={fv}, d/dx(∫f)={bv}"
            );
        }
    }

    // 2. Metamorphic Ratio & Scale round-trips
    let mut rng = SplitMix64(0x5D_0001);
    for _ in 0..40 {
        let a1 = rng.i64(1, 25);
        let rate = rng.i64(1, 50);
        let b1 = a1 * rate;
        let a2 = rng.i64(1, 25);
        let (_, _, _, _, _, v1, _) = eval_ratio_scale_str(&format!("senilai({a1}->{b1}, {a2}->?)")).unwrap();
        let b2: i64 = v1.result_value.parse().unwrap();
        assert_eq!(b2, a2 * rate);
        // Inverse round-trip: swap (a1, b1) <-> (a2, b2)
        let (_, _, _, _, _, v_back, _) = eval_ratio_scale_str(&format!("senilai({a2}->{b2}, {a1}->?)")).unwrap();
        assert_eq!(v_back.result_value, b1.to_string());

        // Inverse proportion round-trip: berbalik
        let w = a1 * a2;
        let (_, _, _, _, _, vb1, _) = eval_ratio_scale_str(&format!("berbalik({a1}->{a2}, {a2}->?)")).unwrap();
        assert_eq!(vb1.result_value, a1.to_string());
        let (_, _, _, _, _, vb2, _) = eval_ratio_scale_str(&format!("berbalik(1->{w}, {a1}->?)")).unwrap();
        assert_eq!(vb2.result_value, a2.to_string());
    }

    // Scale triangle 3-way round-trip: JP -> JS -> JP -> Scale
    for (scale_n, jp_cm) in [(100_000, 5), (250_000, 6), (500_000, 4), (1_000_000, 12)] {
        let (_, _, _, _, _, js_tr, _) =
            eval_ratio_scale_str(&format!("skala(1:{scale_n}, {jp_cm}cm)")).unwrap();
        let js_full = format!("{}{}", js_tr.result_value, js_tr.result_unit);
        let (_, _, _, _, _, jp_back, _) =
            eval_ratio_scale_str(&format!("skala(1:{scale_n}, ?, {js_full})")).unwrap();
        assert_eq!(jp_back.result_value, jp_cm.to_string());
        let (_, _, _, _, _, sc_back, _) =
            eval_ratio_scale_str(&format!("skala({jp_cm}cm, {js_full})")).unwrap();
        assert_eq!(sc_back.result_value, format!("1 : {scale_n}"));
    }

    // 3. Exhaustive 720-minute Analog Clock metamorphic symmetry & conservation
    for h in 0..12u32 {
        for m in 0..60u32 {
            let (_, _, _, _, _, c1, _) = eval_clock_angle_str(&format!("jam({h:02}:{m:02})")).unwrap();
            assert!(c1.smallest_angle_f64 >= 0.0 && c1.smallest_angle_f64 <= 180.0);
            assert!((c1.smallest_angle_f64 + c1.reflex_angle_f64 - 360.0).abs() < 1e-9);

            // 24-hour invariance: (h + 12, m) must match (h, m)
            let (_, _, _, _, _, c24, _) = eval_clock_angle_str(&format!("jam({:02}:{m:02})", h + 12)).unwrap();
            assert_eq!(c1.smallest_angle_str, c24.smallest_angle_str);

            // Mirror symmetry across vertical 12-6 axis: (12 - h - (m>0), (60 - m) % 60)
            let (mh, mm) = if m == 0 {
                ((12 - h) % 12, 0)
            } else {
                ((11 - h) % 12, 60 - m)
            };
            let (_, _, _, _, _, cm, _) = eval_clock_angle_str(&format!("jam({mh:02}:{mm:02})")).unwrap();
            assert_eq!(
                c1.smallest_angle_str, cm.smallest_angle_str,
                "Clock mirror symmetry failed for {h:02}:{m:02} vs {mh:02}:{mm:02}"
            );
        }
    }

    // 4. Pie Chart exact conservation (100% & 360°) across 50 randomized multi-slice datasets
    for _ in 0..50 {
        let k = rng.i64(2, 8) as usize;
        let items: Vec<String> = (0..k)
            .map(|i| format!("Cat{}:{}", i + 1, rng.i64(1, 50)))
            .collect();
        let query = format!("diagram({})", items.join(", "));
        let (_, _, _, _, _, pv, _) = eval_pie_chart_str(&query).unwrap();
        assert_eq!(pv.slices.len(), k);
        let pct_sum: f64 = pv.slices.iter().map(|s| s.percent_f64).sum();
        let deg_sum: f64 = pv.slices.iter().map(|s| s.angle_deg_f64).sum();
        assert!((pct_sum - 100.0).abs() < 1e-9, "pie percent sum != 100: {pct_sum}");
        assert!((deg_sum - 360.0).abs() < 1e-9, "pie deg sum != 360: {deg_sum}");
        assert!((pv.slices.last().unwrap().end_deg - 360.0).abs() < 1e-6);
    }
}

#[test]
fn metamorphic_smp_venn_transforms_and_circle_similarity() {
    let mut rng = SplitMix64(0x5A9_2026);

    // 1. Venn 2-set & 3-set partition conservation, inclusion-exclusion, and De Morgan
    for i in 0..40 {
        let mut a = Vec::new();
        let mut b = Vec::new();
        let mut c = Vec::new();
        for x in 1..=12 {
            if rng.next() % 2 == 0 { a.push(x.to_string()); }
            if rng.next() % 2 == 0 { b.push(x.to_string()); }
            if rng.next() % 3 == 0 { c.push(x.to_string()); }
        }
        if a.is_empty() { a.push("1".into()); }
        if b.is_empty() { b.push("2".into()); }
        if c.is_empty() { c.push("3".into()); }

        if i % 2 == 0 {
            let s_str = "1,2,3,4,5,6,7,8,9,10,11,12";
            let q = format!("venn(S={{{s_str}}}, A={{{}}}, B={{{}}})", a.join(","), b.join(","));
            let (_, _, _, _, _, v, _) = eval_venn_str(&q).unwrap();
            assert_eq!(v.set_count, 2);
            // Disjoint partition sum must equal |S| = 12
            let part_sum = v.only_a.len() + v.only_b.len() + v.ab_only.len() + v.outside.len();
            assert_eq!(part_sum, 12);
            // Inclusion-Exclusion: |A u B| = |A| + |B| - |A n B|
            assert_eq!(
                v.union_all.len(),
                v.elements_a.len() + v.elements_b.len() - v.inter_ab.len()
            );
            // Commutativity check
            let q_swap = format!("venn(S={{{s_str}}}, B={{{}}}, A={{{}}})", b.join(","), a.join(","));
            let (_, _, _, _, _, vs, _) = eval_venn_str(&q_swap).unwrap();
            assert_eq!(v.union_all, vs.union_all);
            assert_eq!(v.inter_ab, vs.inter_ab);
        } else {
            let q = format!(
                "himpunan(A={{{}}}, B={{{}}}, C={{{}}})",
                a.join(","),
                b.join(","),
                c.join(",")
            );
            let (_, _, _, _, _, v, _) = eval_venn_str(&q).unwrap();
            assert_eq!(v.set_count, 3);
            let part_sum = v.only_a.len()
                + v.only_b.len()
                + v.only_c.len()
                + v.ab_only.len()
                + v.ac_only.len()
                + v.bc_only.len()
                + v.abc_all.len();
            assert_eq!(part_sum, v.union_all.len());
        }
    }

    // 2. 2D Geometric Transformations: inverse, involution, isometry, and scaling laws
    for _ in 0..40 {
        let x = rng.i64(-15, 15);
        let y = rng.i64(-15, 15);
        let dx = rng.i64(-10, 10);
        let dy = rng.i64(-10, 10);

        // Translation round-trip: T(dx, dy) then T(-dx, -dy) == (x, y)
        let (_, _, _, _, _, t1, _) = eval_geo_transform_str(&format!("translasi(({x},{y}),({dx},{dy}))")).unwrap();
        let (_, _, _, _, _, t2, _) = eval_geo_transform_str(&format!("translasi(({},{}),({},{}))", t1.bx_str, t1.by_str, -dx, -dy)).unwrap();
        assert_eq!((t2.bx_str, t2.by_str), (x.to_string(), y.to_string()));

        // Reflection involution across all 7 mirror types: R(R(P)) == P
        let h = rng.i64(-8, 8);
        let axes = [
            "x".to_string(),
            "y".to_string(),
            "y=x".to_string(),
            "y=-x".to_string(),
            "O".to_string(),
            format!("x={h}"),
            format!("y={h}"),
        ];
        for ax in axes {
            let (_, _, _, _, _, r1, _) = eval_geo_transform_str(&format!("refleksi(({x},{y}), {ax})")).unwrap();
            let (_, _, _, _, _, r2, _) = eval_geo_transform_str(&format!("refleksi(({},{}), {ax})", r1.bx_str, r1.by_str)).unwrap();
            assert_eq!(
                (r2.bx_str, r2.by_str),
                (x.to_string(), y.to_string()),
                "Reflection involution failed on axis `{ax}` for ({x},{y})"
            );
        }

        // Rotation group law around custom center (cx, cy): 4 x 90 deg == identity, preserves radius
        let cx = rng.i64(-6, 6);
        let cy = rng.i64(-6, 6);
        let mut cur_x = x.to_string();
        let mut cur_y = y.to_string();
        let r0_sq = ((x - cx).pow(2) + (y - cy).pow(2)) as f64;
        for _ in 0..4 {
            let (_, _, _, _, _, rot, _) = eval_geo_transform_str(&format!("rotasi(({cur_x},{cur_y}), 90, ({cx},{cy}))")).unwrap();
            let rk_sq = (rot.bx_f64 - cx as f64).powi(2) + (rot.by_f64 - cy as f64).powi(2);
            assert!((rk_sq - r0_sq).abs() < 1e-9);
            cur_x = rot.bx_str;
            cur_y = rot.by_str;
        }
        assert_eq!((cur_x, cur_y), (x.to_string(), y.to_string()));

        // Dilation inverse: D(k) then D(1/k) == identity
        let k = loop { let v = rng.i64(-5, 5); if v != 0 { break v; } };
        let (_, _, _, _, _, d1, _) = eval_geo_transform_str(&format!("dilatasi(({x},{y}), {k}, ({cx},{cy}))")).unwrap();
        let (_, _, _, _, _, d2, _) = eval_geo_transform_str(&format!("dilatasi(({},{}), 1/{k}, ({cx},{cy}))", d1.bx_str, d1.by_str)).unwrap();
        assert_eq!((d2.bx_str, d2.by_str), (x.to_string(), y.to_string()));
    }

    // 3. Circle angles & triangle similarity round-trips
    for deg in (10..=340).step_by(15) {
        let (_, _, _, _, _, c1, _) = eval_circle_similarity_str(&format!("sudutlingkaran(pusat={deg})")).unwrap();
        let ins = c1.inscribed_deg.unwrap();
        let opp = c1.opposite_deg.unwrap();
        assert!((ins * 2.0 - deg as f64).abs() < 1e-9);
        assert!((ins + opp - 180.0).abs() < 1e-9);
        let ins_clean = c1.secondary_value.trim_end_matches('°');
        let (_, _, _, _, _, c2, _) = eval_circle_similarity_str(&format!("sudutlingkaran(keliling={ins_clean})")).unwrap();
        assert!((c2.central_deg.unwrap() - deg as f64).abs() < 1e-9);
    }

    for _ in 0..30 {
        let a1 = rng.i64(2, 20);
        let a2 = rng.i64(2, 30);
        let b1 = rng.i64(2, 20);
        let (_, _, _, _, _, s1, _) = eval_circle_similarity_str(&format!("sebangun({a1}, {a2}, {b1}, ?)")).unwrap();
        let b2_s = s1.primary_value.clone();
        let (_, _, _, _, _, s2, _) = eval_circle_similarity_str(&format!("sebangun({a2}, {a1}, {b2_s}, ?)")).unwrap();
        assert_eq!(s2.primary_value, b1.to_string());
    }
}
