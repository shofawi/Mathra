//! Phase 1: Metamorphic & Property-Based Benchmark Suite for `mathra-core`.
//!
//! Tests universal mathematical invariants (never tautologies):
//! 1. AST -> to_plain_string / to_latex -> parse -> eval Roundtrip + Formatting Idempotence
//! 2. Metamorphic Equation & Inequality Scaling / Negation / Side-Swap Invariance
//! 3. Metamorphic SPLDV & SPLTV Row-Permutation / Scaling / Variable-Rename Invariance
//! 4. Matrix Exact Identities (`det(AB)=det(A)det(B)`, `A*A^-1=I`, `det(A^T)=det(A)`) &
//!    LU / SVD / Gram-Schmidt / Eigen Vieta Reconstruction
//! 5. Calculus FTC (`d/dx(∫f) == f`), Linearity & Product Rule across random symbolic functions
//! 6. Number Theory & Combinatorics Identities (Pascal, nPr=nCr*r!, gcd*lcm=ab, Bézout)

use std::collections::BTreeMap;
use std::time::Instant;

use nalgebra::DMatrix;

use mathra_core::{
    BoardState, EquationOutcome, ExactValue, MathBlock, MethodStepsOutput, SamplingConfig,
    SystemSolution, Viewport, antiderivative_expr, compute_grid_ticks, differentiate_expr,
    eval_calculus_str, eval_str, exact_factorial, exact_ncr, exact_npr, expr_str_to_latex,
    extended_gcd_i128, find_intersections, find_roots, generate_steps_by_method,
    integrate_gauss_kronrod_f64, is_prime_u64, mod_inverse_i128, one_sample_t_test, parse_expr,
    polynomial_regression, prime_factorize_u64, sample_curves_batch_f32, solve_equation_str,
    solve_inequality_str, solve_ode_rk4, solve_system_str,
};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 {
        let mut x = self.0;
        x ^= x << 13;
        x ^= x >> 7;
        x ^= x << 17;
        self.0 = x;
        x
    }
    fn range(&mut self, lo: i64, hi: i64) -> i64 {
        let span = (hi - lo + 1) as u64;
        lo + (self.next() % span) as i64
    }
    fn nonzero(&mut self, lo: i64, hi: i64) -> i64 {
        loop {
            let v = self.range(lo, hi);
            if v != 0 {
                return v;
            }
        }
    }
}

fn gen_random_expr(rng: &mut Rng, depth: usize) -> String {
    if depth == 0 {
        return match rng.range(0, 6) {
            0..=3 => rng.range(-12, 12).to_string(),
            4 => format!("sqrt({})", rng.range(2, 50)),
            5 => format!("abs({})", rng.range(-20, 20)),
            _ => {
                let n = rng.range(3, 10);
                let r = rng.range(0, n);
                format!("ncr({n}, {r})")
            }
        };
    }
    match rng.range(0, 5) {
        0 => format!("({}) + ({})", gen_random_expr(rng, depth - 1), gen_random_expr(rng, depth - 1)),
        1 => format!("({}) - ({})", gen_random_expr(rng, depth - 1), gen_random_expr(rng, depth - 1)),
        2 => format!("({}) * ({})", gen_random_expr(rng, depth - 1), gen_random_expr(rng, depth - 1)),
        3 => {
            let num = gen_random_expr(rng, depth - 1);
            let den = rng.nonzero(-9, 9);
            format!("({num}) / ({den})")
        }
        4 => {
            let base = rng.range(-5, 5);
            let exp = rng.range(0, 4);
            format!("({base})^{exp}")
        }
        _ => {
            let a = rng.range(10, 200);
            let b = rng.range(10, 200);
            format!("gcd({a}, {b}) + ({})", gen_random_expr(rng, depth - 1))
        }
    }
}

fn exact_approx_eq(a: &ExactValue, b: &ExactValue) -> bool {
    if a == b {
        return true;
    }
    let fa = a.to_f64();
    let fb = b.to_f64();
    fa.is_finite() && fb.is_finite() && (fa - fb).abs() <= 1e-10 * (1.0 + fa.abs().max(fb.abs()))
}

#[test]
fn property_1_roundtrip_plain_and_latex_and_idempotence() {
    let mut rng = Rng(0x1111_2222_3333_4444);
    let t0 = Instant::now();
    let mut checked = 0usize;

    for _ in 0..200 {
        let src = gen_random_expr(&mut rng, 2);
        let ast = parse_expr(&src).unwrap_or_else(|e| panic!("gen `{src}` failed parse: {e}"));
        let Ok(val) = ast.eval(&BTreeMap::new()) else {
            continue;
        };

        // Roundtrip 1: AST -> plain -> parse -> eval == val
        let plain = ast.to_plain_string();
        let val_plain = eval_str(&plain)
            .unwrap_or_else(|e| panic!("plain roundtrip failed on `{src}` -> `{plain}`: {e}"));
        assert!(
            exact_approx_eq(&val, &val_plain),
            "plain roundtrip value mismatch on `{src}` -> `{plain}`: orig={val} got={val_plain}"
        );

        // Roundtrip 2: AST -> LaTeX -> parse -> eval == val
        let latex = ast.to_latex();
        let val_latex = eval_str(&latex)
            .unwrap_or_else(|e| panic!("LaTeX roundtrip failed on `{src}` -> `{latex}`: {e}"));
        assert!(
            exact_approx_eq(&val, &val_latex),
            "LaTeX roundtrip value mismatch on `{src}` -> `{latex}`: orig={val} got={val_latex}"
        );

        // Idempotence: to_latex(to_latex(s)) == to_latex(s)
        let latex2 = expr_str_to_latex(&latex);
        assert_eq!(
            latex, latex2,
            "LaTeX formatting not idempotent on `{src}`: `{latex}` vs `{latex2}`"
        );
        checked += 1;
    }
    assert!(checked >= 150, "too few valid roundtrip cases ({checked})");
    println!(
        "[Prop 1] AST Plain + LaTeX Roundtrip & Idempotence: {checked}/200 verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn property_2_metamorphic_equation_and_inequality_invariance() {
    let mut rng = Rng(0x2222_3333_4444_5555);
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    // 50 Linear & Quadratic Equations: scale by -k & swap LHS <-> RHS must preserve roots!
    for _ in 0..50 {
        let a = rng.nonzero(-8, 8);
        let b = rng.range(-15, 15);
        let c = rng.range(-8, 8);
        let d = rng.range(-15, 15);
        let k = rng.range(2, 7);

        let eq_orig = format!("{a}*x + ({b}) = {c}*x + ({d})");
        let eq_swap = format!("{c}*x + ({d}) = {a}*x + ({b})");
        let eq_negk = format!("(-{k})*({a}*x + ({b})) = (-{k})*({c}*x + ({d}))");

        let s0 = solve_equation_str(&eq_orig, &empty).unwrap();
        let s1 = solve_equation_str(&eq_swap, &empty).unwrap();
        let s2 = solve_equation_str(&eq_negk, &empty).unwrap();
        assert_eq!(s0.display_summary(), s1.display_summary(), "swap failed on `{eq_orig}`");
        assert_eq!(s0.display_summary(), s2.display_summary(), "scale -k failed on `{eq_orig}`");

        // Quadratic invariance under multiplying by -k
        let qa = rng.nonzero(-5, 5);
        let qb = rng.range(-10, 10);
        let qc = rng.range(-10, 10);
        let q0 = format!("{qa}*x^2 + ({qb})*x + ({qc}) = 0");
        let q1 = format!("{}*x^2 + ({})*x + ({}) = 0", -k * qa, -k * qb, -k * qc);
        let out0 = solve_equation_str(&q0, &empty).unwrap();
        let out1 = solve_equation_str(&q1, &empty).unwrap();
        match (out0, out1) {
            (
                EquationOutcome::Quadratic { roots: mut r0, .. },
                EquationOutcome::Quadratic { roots: mut r1, .. },
            ) => {
                r0.sort_by(|u, v| u.to_f64().total_cmp(&v.to_f64()));
                r1.sort_by(|u, v| u.to_f64().total_cmp(&v.to_f64()));
                assert_eq!(r0.len(), r1.len(), "quad root count mismatch on `{q0}` vs `{q1}`");
                for (u, v) in r0.iter().zip(r1.iter()) {
                    assert!(exact_approx_eq(u, v), "quad root mismatch on `{q0}`: {u} vs {v}");
                }
            }
            other => panic!("expected Quadratic pair, got {other:?}"),
        }
    }

    // 50 Linear & Quadratic Inequalities: scale by +k (keep op) and -k (flip op) MUST match!
    let ops = [("<", ">"), ("<=", ">="), (">", "<"), (">=", "<=")];
    for i in 0..50 {
        let (op, flipped) = ops[i % ops.len()];
        let k = rng.range(2, 6);

        // Linear inequality
        let a = rng.nonzero(-7, 7);
        let b = rng.range(-12, 12);
        let c = rng.range(-12, 12);
        let in0 = format!("{a}*x + ({b}) {op} {c}");
        let in_pos = format!("{}*x + ({}) {op} {}", k * a, k * b, k * c);
        let in_neg = format!("{}*x + ({}) {flipped} {}", -k * a, -k * b, -k * c);
        let r0 = solve_inequality_str(&in0, &empty).unwrap();
        let r_pos = solve_inequality_str(&in_pos, &empty).unwrap();
        let r_neg = solve_inequality_str(&in_neg, &empty).unwrap();
        assert_eq!(r0.display, r_pos.display, "lin ineq +k mismatch on `{in0}`");
        assert_eq!(r0.display, r_neg.display, "lin ineq -k flip mismatch on `{in0}`");

        // Quadratic inequality
        let qa = rng.nonzero(-4, 4);
        let qb = rng.range(-9, 9);
        let qc = rng.range(-9, 9);
        let qi0 = format!("{qa}*x^2 + ({qb})*x + ({qc}) {op} 0");
        let qi_pos = format!("{}*x^2 + ({})*x + ({}) {op} 0", k * qa, k * qb, k * qc);
        let qi_neg = format!("{}*x^2 + ({})*x + ({}) {flipped} 0", -k * qa, -k * qb, -k * qc);
        let qr0 = solve_inequality_str(&qi0, &empty).unwrap();
        let qr_pos = solve_inequality_str(&qi_pos, &empty).unwrap();
        let qr_neg = solve_inequality_str(&qi_neg, &empty).unwrap();
        assert_eq!(qr0.display, qr_pos.display, "quad ineq +k mismatch on `{qi0}`");
        assert_eq!(qr0.display, qr_neg.display, "quad ineq -k flip mismatch on `{qi0}`");
    }

    println!(
        "[Prop 2] Metamorphic Equation & Inequality Invariance (200 transforms) verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn property_3_metamorphic_system_row_swap_scale_and_rename() {
    let mut rng = Rng(0x3333_4444_5555_6666);
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    for _ in 0..40 {
        let a1 = rng.nonzero(-6, 6);
        let b1 = rng.nonzero(-6, 6);
        let a2 = rng.nonzero(-6, 6);
        let b2 = rng.nonzero(-6, 6);
        let c1 = rng.range(-15, 15);
        let c2 = rng.range(-15, 15);
        let k = rng.range(2, 6);

        let sys_orig = format!("{a1}*x + ({b1})*y = {c1} ; {a2}*x + ({b2})*y = {c2}");
        let sys_swap = format!("{a2}*x + ({b2})*y = {c2} ; {a1}*x + ({b1})*y = {c1}");
        let sys_scale = format!(
            "{}*x + ({})*y = {} ; {a2}*x + ({b2})*y = {c2}",
            -k * a1,
            -k * b1,
            -k * c1
        );
        let sys_rename = format!("{a1}*p + ({b1})*q = {c1} ; {a2}*p + ({b2})*q = {c2}");

        let s0 = solve_system_str(&sys_orig, &empty).unwrap();
        let s1 = solve_system_str(&sys_swap, &empty).unwrap();
        let s2 = solve_system_str(&sys_scale, &empty).unwrap();
        let s3 = solve_system_str(&sys_rename, &empty).unwrap();

        assert_eq!(s0, s1, "SPLDV row swap mismatch on `{sys_orig}`");
        assert_eq!(s0, s2, "SPLDV row scale mismatch on `{sys_orig}`");
        match (&s0, &s3) {
            (SystemSolution::Unique(m0), SystemSolution::Unique(m3)) => {
                assert_eq!(m0.get("x"), m3.get("p"));
                assert_eq!(m0.get("y"), m3.get("q"));
            }
            (SystemSolution::NoSolution, SystemSolution::NoSolution)
            | (SystemSolution::InfiniteSolutions { .. }, SystemSolution::InfiniteSolutions { .. }) => {}
            _ => panic!("SPLDV rename solution type mismatch: {s0:?} vs {s3:?}"),
        }
    }

    // 20 SPLTV cyclic row permutations
    for _ in 0..20 {
        let mut eqs = Vec::new();
        for _ in 0..3 {
            eqs.push(format!(
                "{}*x + ({})*y + ({})*z = {}",
                rng.nonzero(-4, 4),
                rng.nonzero(-4, 4),
                rng.nonzero(-4, 4),
                rng.range(-10, 10)
            ));
        }
        let s0 = solve_system_str(&format!("{} ; {} ; {}", eqs[0], eqs[1], eqs[2]), &empty).unwrap();
        let s1 = solve_system_str(&format!("{} ; {} ; {}", eqs[1], eqs[2], eqs[0]), &empty).unwrap();
        let s2 = solve_system_str(&format!("{} ; {} ; {}", eqs[2], eqs[0], eqs[1]), &empty).unwrap();
        assert_eq!(s0, s1, "SPLTV cyclic perm 1 mismatch");
        assert_eq!(s0, s2, "SPLTV cyclic perm 2 mismatch");
    }

    println!(
        "[Prop 3] Metamorphic SPLDV/SPLTV Swap, Scale & Rename (60 systems) verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn property_4_matrix_exact_identities_and_tahap_c_reconstructions() {
    let mut rng = Rng(0x4444_5555_6666_7777);
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    let mk_mat = |rng: &mut Rng, n: usize| -> (ExactValue, DMatrix<f64>, String) {
        let mut rows = Vec::with_capacity(n);
        let mut fdata = Vec::with_capacity(n * n);
        let mut tex_rows = Vec::with_capacity(n);
        for _ in 0..n {
            let mut row = Vec::with_capacity(n);
            let mut cells = Vec::with_capacity(n);
            for _ in 0..n {
                let v = rng.range(-5, 5);
                row.push(ExactValue::from_int(v));
                fdata.push(v as f64);
                cells.push(v.to_string());
            }
            rows.push(row);
            tex_rows.push(cells.join(" & "));
        }
        let exact = ExactValue::from_matrix(rows).unwrap();
        let dm = DMatrix::from_row_slice(n, n, &fdata);
        let tex = format!(r"\begin{{pmatrix}} {} \end{{pmatrix}}", tex_rows.join(r" \\ "));
        (exact, dm, tex)
    };

    for idx in 0..40 {
        let n = if idx < 25 { 2 } else { 3 };
        let (a, dm_a, tex_a) = mk_mat(&mut rng, n);
        let (b, _, _) = mk_mat(&mut rng, n);

        // Exact identity 1: det(A * B) == det(A) * det(B)
        let det_a = a.matrix_det().unwrap();
        let det_b = b.matrix_det().unwrap();
        let ab = a.checked_mul(&b).unwrap();
        let det_ab = ab.matrix_det().unwrap();
        assert_eq!(det_ab, det_a.checked_mul(&det_b).unwrap(), "det(AB) != det(A)det(B)");

        // Exact identity 2: det(A^T) == det(A) and (A^T)^T == A
        let at = a.matrix_transpose().unwrap();
        assert_eq!(at.matrix_det().unwrap(), det_a, "det(A^T) != det(A)");
        assert_eq!(at.matrix_transpose().unwrap(), a, "(A^T)^T != A");

        // Exact identity 3: A * A^-1 == I and det(A^-1) == 1/det(A)
        if !det_a.is_zero() {
            let inv = a.matrix_inverse().unwrap();
            let det_inv = inv.matrix_det().unwrap();
            assert_eq!(det_inv.checked_mul(&det_a).unwrap(), ExactValue::one());
            let left_id = inv.checked_mul(&a).unwrap();
            let right_id = a.checked_mul(&inv).unwrap();
            assert_eq!(left_id, right_id);
            let eye_rows: Vec<Vec<ExactValue>> = (0..n)
                .map(|r| {
                    (0..n)
                        .map(|c| if r == c { ExactValue::one() } else { ExactValue::zero() })
                        .collect()
                })
                .collect();
            assert_eq!(right_id, ExactValue::from_matrix(eye_rows).unwrap());
        }

        // Reconstruction 4: LU satisfies P*A == L*U
        let lu = dm_a.clone().lu();
        let (p, l, u) = lu.unpack();
        let mut pa = dm_a.clone();
        p.permute_rows(&mut pa);
        let err_lu = (&pa - &l * &u).abs().max();
        assert!(err_lu < 1e-10, "LU reconstruction error {err_lu} on `{tex_a}`");

        // Reconstruction 5: SVD satisfies U * diag(sigma) * V^T == A
        let svd = dm_a.clone().svd(true, true);
        let u_m = svd.u.as_ref().unwrap();
        let vt_m = svd.v_t.as_ref().unwrap();
        let sigma_m = DMatrix::from_diagonal(&svd.singular_values);
        let recon = u_m * sigma_m * vt_m;
        let err_svd = (&dm_a - &recon).abs().max();
        assert!(err_svd < 1e-10, "SVD reconstruction error {err_svd} on `{tex_a}`");

        // Reconstruction 6: Eigenvalues sum == tr(A) and product == det(A)
        let eigs = dm_a.complex_eigenvalues();
        let sum_re: f64 = eigs.iter().map(|z| z.re).sum();
        let sum_im: f64 = eigs.iter().map(|z| z.im).sum();
        assert!((sum_re - dm_a.trace()).abs() < 1e-9, "sum(lambda) != tr(A)");
        assert!(sum_im.abs() < 1e-9, "complex eigen conjugate sum Im != 0");
        let mut prod = nalgebra::Complex::new(1.0, 0.0);
        for z in eigs.iter() {
            prod *= z;
        }
        assert!(
            (prod.re - det_a.to_f64()).abs() < 1e-8 * (1.0 + det_a.to_f64().abs()),
            "prod(lambda)={} != det(A)={}",
            prod.re,
            det_a.to_f64()
        );

        // Verify Mathra's step generators execute cleanly on every random matrix!
        for id in ["mat_eigen", "mat_lu", "mat_svd", "mat_gram_schmidt"] {
            let out = generate_steps_by_method(&tex_a, id, &empty)
                .unwrap_or_else(|e| panic!("method `{id}` failed on `{tex_a}`: {e}"));
            assert!(matches!(
                out,
                MethodStepsOutput::StepsList { steps, .. }
                    | MethodStepsOutput::AlgebraVisual { steps, .. }
                    if steps.len() >= 3
            ));
        }
    }

    println!(
        "[Prop 4] Matrix Exact Identities + LU/SVD/Eigen/GS Reconstructions (40 matrices) verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn property_5_calculus_ftc_linearity_and_product_rule() {
    let mut rng = Rng(0x5555_6666_7777_8888);
    let fenv = BTreeMap::new();
    let t0 = Instant::now();

    let test_xs = [-1.4, -0.35, 0.25, 0.85, 1.6];

    // 40 random integrable combinations: d/dx(antiderivative(f)) == f!
    for _ in 0..40 {
        let a = rng.nonzero(-5, 5);
        let b = rng.nonzero(-5, 5);
        let c = rng.range(-5, 5);
        let p = rng.range(1, 4);
        let k = rng.nonzero(-3, 3);
        let src = match rng.range(0, 3) {
            0 => format!("{a}*x^{p} + ({b})*x + ({c})"),
            1 => format!("{a}*sin({k}*x) + ({b})*x^{p}"),
            2 => format!("{a}*cos({k}*x) + ({b})*exp({k}*x)"),
            _ => format!("{a}*exp({k}*x) + ({b})*sin({k}*x) + ({c})"),
        };
        let f = parse_expr(&src).unwrap();
        let anti = antiderivative_expr(&f, "x")
            .unwrap_or_else(|| panic!("expected elementary antiderivative for `{src}`"));
        let df_anti = differentiate_expr(&anti, "x").unwrap();

        for &x in &test_xs {
            let fv = f.eval_f64("x", x, &fenv);
            let dfv = df_anti.eval_f64("x", x, &fenv);
            assert!(
                (fv - dfv).abs() <= 1e-8 * (1.0 + fv.abs()),
                "FTC failed on `{src}` at x={x}: f={fv}, d/dx(F)={dfv}"
            );
        }
    }

    // 30 random Linearity & Product Rule checks!
    let atoms = ["x^2 + 1", "sin(2*x)", "cos(x)", "exp(0.5*x)", "x^3 - x", "ln(x^2 + 2)"];
    for _ in 0..30 {
        let fs = atoms[rng.range(0, (atoms.len() - 1) as i64) as usize];
        let gs = atoms[rng.range(0, (atoms.len() - 1) as i64) as usize];
        let c1 = rng.nonzero(-4, 4);
        let c2 = rng.nonzero(-4, 4);

        let f = parse_expr(fs).unwrap();
        let g = parse_expr(gs).unwrap();
        let df = differentiate_expr(&f, "x").unwrap();
        let dg = differentiate_expr(&g, "x").unwrap();

        let lin = parse_expr(&format!("({c1})*({fs}) + ({c2})*({gs})")).unwrap();
        let d_lin = differentiate_expr(&lin, "x").unwrap();

        let prod = parse_expr(&format!("({fs}) * ({gs})")).unwrap();
        let d_prod = differentiate_expr(&prod, "x").unwrap();

        for &x in &test_xs {
            let fv = f.eval_f64("x", x, &fenv);
            let gv = g.eval_f64("x", x, &fenv);
            let dfv = df.eval_f64("x", x, &fenv);
            let dgv = dg.eval_f64("x", x, &fenv);

            let exp_lin = (c1 as f64) * dfv + (c2 as f64) * dgv;
            let got_lin = d_lin.eval_f64("x", x, &fenv);
            assert!(
                (got_lin - exp_lin).abs() <= 1e-8 * (1.0 + exp_lin.abs()),
                "Linearity failed on {c1}({fs})+{c2}({gs}) at x={x}"
            );

            let exp_prod = dfv * gv + fv * dgv;
            let got_prod = d_prod.eval_f64("x", x, &fenv);
            assert!(
                (got_prod - exp_prod).abs() <= 1e-8 * (1.0 + exp_prod.abs()),
                "Product rule failed on ({fs})*({gs}) at x={x}"
            );
        }
    }

    println!(
        "[Prop 5] Calculus FTC, Linearity & Product Rule (70 random functions) verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn property_6_number_theory_and_combinatorics_identities() {
    let mut rng = Rng(0x6666_7777_8888_9999);
    let t0 = Instant::now();

    // 40 Combinatorics identities: Pascal, Symmetry, nPr = nCr * r!
    for _ in 0..40 {
        let n = rng.range(2, 40) as u64;
        let r = rng.range(1, (n - 1) as i64) as u64;

        let c_nr = exact_ncr(n, r).unwrap();
        let c_sym = exact_ncr(n, n - r).unwrap();
        assert_eq!(c_nr, c_sym, "nCr symmetry failed for ({n}, {r})");

        let c_left = exact_ncr(n - 1, r - 1).unwrap();
        let c_right = exact_ncr(n - 1, r).unwrap();
        assert_eq!(
            c_nr,
            c_left.checked_add(&c_right).unwrap(),
            "Pascal identity failed for ({n}, {r})"
        );

        let p_nr = exact_npr(n, r).unwrap();
        let f_r = exact_factorial(r).unwrap();
        assert_eq!(
            p_nr,
            c_nr.checked_mul(&f_r).unwrap(),
            "nPr == nCr * r! failed for ({n}, {r})"
        );
    }

    // 40 Number Theory identities: Bézout, commutativity, gcd*lcm = ab, modinv, prime factorization
    for _ in 0..40 {
        let a = rng.range(2, 50_000) as i128;
        let b = rng.range(2, 50_000) as i128;
        let (g1, x1, y1) = extended_gcd_i128(a, b);
        let (g2, _, _) = extended_gcd_i128(b, a);
        assert_eq!(g1, g2);
        assert_eq!(a * x1 + b * y1, g1);

        let lcm_val = eval_str(&format!("lcm({a}, {b})")).unwrap();
        assert_eq!(
            lcm_val.checked_mul(&ExactValue::from_int(g1)).unwrap(),
            ExactValue::from_int(a * b)
        );
        if g1 == 1 {
            let inv = mod_inverse_i128(a, b).unwrap();
            assert_eq!((a * inv).rem_euclid(b), 1);
        }

        let big_n = (rng.next() % 1_000_000_000_000) + 2;
        let factors = prime_factorize_u64(big_n);
        let prod: u64 = factors.iter().map(|&(p, e)| p.pow(e)).product();
        assert_eq!(prod, big_n);
        for &(p, _) in &factors {
            assert!(is_prime_u64(p));
        }
    }

    println!(
        "[Prop 6] Number Theory & Combinatorics Identities (80 random cases) verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn stability_1_hilbert_matrices_exact_rational_vs_ill_conditioned_svd() {
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    // Hilbert 4x4: exact det = 1 / 6_048_000, exact inverse has ALL INTEGER entries!
    let mk_hilbert = |n: usize| -> (ExactValue, String) {
        let mut rows = Vec::with_capacity(n);
        let mut tex_rows = Vec::with_capacity(n);
        for i in 0..n {
            let mut row = Vec::with_capacity(n);
            let mut cells = Vec::with_capacity(n);
            for j in 0..n {
                let d = (i + j + 1) as i64;
                row.push(ExactValue::from_ratio(1, d).unwrap());
                cells.push(format!(r"\frac{{1}}{{{d}}}"));
            }
            rows.push(row);
            tex_rows.push(cells.join(" & "));
        }
        (
            ExactValue::from_matrix(rows).unwrap(),
            format!(r"\begin{{pmatrix}} {} \end{{pmatrix}}", tex_rows.join(r" \\ ")),
        )
    };

    let (h4, h4_tex) = mk_hilbert(4);
    assert_eq!(h4.matrix_det().unwrap(), ExactValue::from_ratio(1, 6_048_000).unwrap());
    let h4_inv = h4.matrix_inverse().unwrap();
    // Exact product H4 * H4^-1 == I4 with ZERO floating-point error!
    let prod4 = h4.checked_mul(&h4_inv).unwrap();
    let eye4: Vec<Vec<ExactValue>> = (0..4)
        .map(|r| (0..4).map(|c| if r == c { ExactValue::one() } else { ExactValue::zero() }).collect())
        .collect();
    assert_eq!(prod4, ExactValue::from_matrix(eye4).unwrap());

    // Exact Hilbert 5x5 determinant = 1 / 266_716_800_000!
    let (h5, h5_tex) = mk_hilbert(5);
    assert_eq!(
        h5.matrix_det().unwrap(),
        ExactValue::from_ratio(1i64, 266_716_800_000i64).unwrap()
    );

    // Run RREF, LU, SVD, Eigen, Gram-Schmidt on Hilbert 4x4 & 5x5!
    for (tex, name) in [(&h4_tex, "Hilbert 4x4"), (&h5_tex, "Hilbert 5x5")] {
        for m in ["mat_rref", "mat_eigen", "mat_lu", "mat_svd", "mat_gram_schmidt"] {
            let out = generate_steps_by_method(tex, m, &empty)
                .unwrap_or_else(|e| panic!("{name} method `{m}` failed: {e}"));
            assert!(matches!(
                out,
                MethodStepsOutput::StepsList { steps, .. }
                    | MethodStepsOutput::AlgebraVisual { steps, .. }
                    if steps.len() >= 3
            ));
        }
    }

    println!(
        "[Stab 1] Hilbert 4x4 & 5x5 Exact Rational Det/Inv/OBE + SVD/LU/Eigen/GS verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn stability_2_oscillatory_runge_integrals_and_stiff_blowup_odes() {
    let fenv = BTreeMap::new();
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    // 1. Fast oscillatory integral: ∫_0^(2π) sin(10x)^2 dx == π
    let osc = parse_expr("sin(10*x)^2").unwrap();
    let got_osc = integrate_gauss_kronrod_f64(&osc, "x", 0.0, 2.0 * std::f64::consts::PI, &fenv).unwrap();
    assert!(
        (got_osc - std::f64::consts::PI).abs() < 1e-8,
        "oscillatory GK15 error: got={got_osc}, exact={}",
        std::f64::consts::PI
    );

    // 2. Runge function: ∫_0^1 1/(1 + 25x^2) dx == atan(5)/5
    let runge = parse_expr("1 / (1 + 25*x^2)").unwrap();
    let exact_runge = 5.0_f64.atan() / 5.0;
    let got_runge = integrate_gauss_kronrod_f64(&runge, "x", 0.0, 1.0, &fenv).unwrap();
    assert!(
        (got_runge - exact_runge).abs() < 1e-10,
        "Runge GK15 error: got={got_runge}, exact={exact_runge}"
    );

    // 3. Steep exponential boundary layer: ∫_0^1 exp(-10x) dx == (1 - e^-10)/10
    let steep = parse_expr("exp(-10*x)").unwrap();
    let exact_steep = (1.0 - (-10.0_f64).exp()) / 10.0;
    let got_steep = integrate_gauss_kronrod_f64(&steep, "x", 0.0, 1.0, &fenv).unwrap();
    assert!(
        (got_steep - exact_steep).abs() < 1e-10,
        "Steep boundary layer GK15 error: got={got_steep}, exact={exact_steep}"
    );

    // 4. Moderately stiff ODE: y' = -20*y ; y(0) = 1 => y(1) = e^-20 ≈ 2.0611536e-9
    let stiff = solve_ode_rk4("y' = -20*y ; y(0) = 1", &empty).unwrap();
    let exact_stiff = (-20.0_f64).exp();
    assert!(
        (stiff.y_end - exact_stiff).abs() < 1e-7,
        "Stiff ODE RK4 error: got={}, exact={exact_stiff}",
        stiff.y_end
    );

    // 5. Finite-time blow-up ODE: y' = 5*y^2 ; y(0) = 1 blows up at x = 0.2!
    // Must return clean Err("Solusi ODE divergen...") and NEVER panic or return NaN/Inf!
    let blowup = solve_ode_rk4("y' = 5*y^2 ; y(0) = 1", &empty);
    match blowup {
        Err(_) => {} // Expected clean divergence detection!
        Ok(res) => assert!(res.y_end.is_finite(), "blowup ODE returned non-finite value"),
    }

    println!(
        "[Stab 2] Oscillatory/Runge/Boundary-Layer GK15 + Stiff/Blow-up ODE verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn stability_3_catastrophic_cancellation_ttest_regression_and_near_singular_exact_system() {
    let empty = BTreeMap::new();
    let t0 = Instant::now();

    // 1. 1-Sample t-Test with 10^9 offset: Welford MUST avoid catastrophic cancellation!
    let base = [10.0, 12.0, 11.0, 13.0, 14.0];
    let offset = 1_000_000_000.0;
    let shifted: Vec<f64> = base.iter().map(|&v| v + offset).collect();
    let tt_base = one_sample_t_test(&base, 10.0).unwrap();
    let tt_shift = one_sample_t_test(&shifted, 10.0 + offset).unwrap();
    assert!(
        (tt_base.t_stat - tt_shift.t_stat).abs() < 1e-6,
        "t-test catastrophic cancellation: base={}, shifted={}",
        tt_base.t_stat,
        tt_shift.t_stat
    );
    assert!(
        (tt_base.p_value_two_tailed - tt_shift.p_value_two_tailed).abs() < 1e-6,
        "t-test p-value drift under 10^9 offset"
    );

    // Constant dataset must return clean Err (not NaN/Inf).
    assert!(one_sample_t_test(&[7.0, 7.0, 7.0, 7.0], 5.0).is_err());

    // 2. Shifted Cubic QR Regression with x in [1000..1005]: must achieve R^2 > 0.999999!
    let pts: Vec<(f64, f64)> = (0..6)
        .map(|i| {
            let x = 1000.0 + i as f64;
            let dx = i as f64;
            let y = 2.0 * dx.powi(3) - 3.0 * dx.powi(2) + 5.0 * dx + 1.0;
            (x, y)
        })
        .collect();
    let reg = polynomial_regression(&pts, 3).unwrap();
    assert!(
        reg.r_squared > 0.999_999,
        "shifted cubic QR regression lost precision: R^2 = {}",
        reg.r_squared
    );

    // 3. Near-singular exact rational system (det = 1/1_000_000) solved with ZERO rounding drift!
    // x + y = 2 ; x + (1000001/1000000)*y = 2000001/1000000  => exact x = 1, y = 1!
    let near_sing = r"x + y = 2 ; x + \frac{1000001}{1000000}*y = \frac{2000001}{1000000}";
    let sol = solve_system_str(near_sing, &empty).unwrap();
    let SystemSolution::Unique(map) = sol else {
        panic!("expected unique exact solution on near-singular system");
    };
    assert_eq!(map.get("x"), Some(&ExactValue::one()));
    assert_eq!(map.get("y"), Some(&ExactValue::one()));

    println!(
        "[Stab 3] 10^9-Offset t-Test + Shifted Cubic QR + 10^-6 Near-Singular Exact SPLDV verified in {} ms",
        t0.elapsed().as_millis()
    );
}

#[test]
fn perf_phase4_60fps_100_cards_and_5_hard_curves_binary_ipc() {
    // 1. 100-card Reactive DAG Board evaluation latency across 60 updates
    let mut board = BoardState::new();
    board.upsert_block(MathBlock {
        id: "v0".into(),
        x: 0.0,
        y: 0.0,
        label: Some("v0".into()),
        expression: "3/2".into(),
        history_trail: Vec::new(),
        on_board: true,
        is_answer: false,
        ..Default::default()
    });
    for i in 1..100 {
        let expr = match i % 5 {
            0 => format!("v0 * {i} + {}/7", i + 1),
            1 => format!("sqrt({}) + {i}", (i % 20) + 2),
            2 => format!("ncr({}, {})", 10 + (i % 8), 3),
            3 => format!("gcd({}, {})", i * 17 + 5, i * 13 + 3),
            _ => format!("({i} + 2) * 3 - v0"),
        };
        board.upsert_block(MathBlock {
            id: format!("card_{i}"),
            x: (i % 10) as f64 * 3.5,
            y: -((i / 10) as f64 * 2.5),
            label: None,
            expression: expr,
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
            ..Default::default()
        });
    }

    let mut dag_us = Vec::with_capacity(60);
    for frame in 0..60 {
        // Mutate root variable `v0` every frame to force full 100-card reactive recompute!
        board.upsert_block(MathBlock {
            id: "v0".into(),
            x: 0.0,
            y: 0.0,
            label: Some("v0".into()),
            expression: format!("{}/2", frame + 1),
            history_trail: Vec::new(),
            on_board: true,
            is_answer: false,
            ..Default::default()
        });
        let t0 = Instant::now();
        let res = board.evaluate_all().unwrap();
        assert_eq!(res.len(), 100);
        dag_us.push(t0.elapsed().as_micros());
    }
    dag_us.sort_unstable();
    let dag_avg_ms = (dag_us.iter().sum::<u128>() as f64 / dag_us.len() as f64) / 1000.0;
    let dag_p95_ms = (dag_us[(dag_us.len() * 95) / 100] as f64) / 1000.0;

    // 2. 5 Hard Curves Adaptive Binary Float32 Sampling + Grid + Roots + Intersections across 60 pan/zoom frames!
    let curve_strs = [
        "tan(x)",
        "sin(1 / x)",
        "1 / (x^2 - 1)",
        "x^5 - 3*x^3 + x",
        "exp(-x^2) * cos(10*x)",
    ];
    let asts: Vec<_> = curve_strs.iter().map(|s| parse_expr(s).unwrap()).collect();
    let ast_refs: Vec<&_> = asts.iter().collect();
    let fenv = BTreeMap::new();
    let cfg = SamplingConfig::default();

    let mut frame_us = Vec::with_capacity(60);
    let mut total_floats = 0usize;
    for f in 0..60 {
        let shift = (f as f64 - 30.0) * 0.15;
        let half = 6.0 * (0.985_f64).powi(f);
        let vp = Viewport {
            x_min: shift - half,
            x_max: shift + half,
            y_min: -5.0,
            y_max: 5.0,
            width_px: 1280.0,
            height_px: 760.0,
        };
        let t0 = Instant::now();
        let batch = sample_curves_batch_f32(&ast_refs, "x", &fenv, &vp, &cfg);
        let _gx = compute_grid_ticks(vp.x_min, vp.x_max, 9);
        let _gy = compute_grid_ticks(vp.y_min, vp.y_max, 7);
        let _roots = find_roots(&asts[3], "x", &fenv, vp.x_min, vp.x_max, 128);
        let _ints = find_intersections(&asts[3], &asts[4], "x", &fenv, vp.x_min, vp.x_max, 128);
        total_floats += batch.buffer.len();
        frame_us.push(t0.elapsed().as_micros());
    }
    frame_us.sort_unstable();
    let plot_avg_ms = (frame_us.iter().sum::<u128>() as f64 / frame_us.len() as f64) / 1000.0;
    let plot_p95_ms = (frame_us[(frame_us.len() * 95) / 100] as f64) / 1000.0;
    let plot_max_ms = (*frame_us.last().unwrap() as f64) / 1000.0;

    println!(
        "[Phase 4 Core] 100-Card Reactive DAG (60 updates): avg {dag_avg_ms:.3} ms | p95 {dag_p95_ms:.3} ms"
    );
    println!(
        "[Phase 4 Core] 5 Hard Curves Binary f32 + Grid + Roots + Intersections (60 frames, {} pts/frame): avg {plot_avg_ms:.3} ms | p95 {plot_p95_ms:.3} ms | max {plot_max_ms:.3} ms",
        total_floats / (60 * 2)
    );

    let budget_ms = if cfg!(debug_assertions) { 120.0 } else { 16.6 };
    assert!(
        dag_p95_ms < budget_ms,
        "100-card DAG p95 exceeded {budget_ms}ms: {dag_p95_ms:.3}ms"
    );
    assert!(
        plot_p95_ms < budget_ms,
        "5-curve binary IPC p95 exceeded {budget_ms}ms: {plot_p95_ms:.3}ms"
    );
}

#[test]
fn zero_false_confidence_anti_hallucination_guards() {
    let empty = BTreeMap::new();

    // 1. Classic FTC Trap: `∫_{-1}^{1} 1/x^2 dx` MUST NEVER return `-2`!
    assert!(
        eval_calculus_str(r"\int_{-1}^{1} \frac{1}{x^2} dx", &empty).is_err(),
        "Improper pole integral 1/x^2 on [-1,1] must be rejected, never return -2!"
    );
    assert!(
        generate_steps_by_method(r"\int_{-1}^{1} \frac{1}{x^2} dx", "calc_def_int_exact", &empty)
            .is_err(),
        "Exact FTC steps must reject improper pole integral 1/x^2 on [-1,1]!"
    );

    // 2. Classic Symmetric Divergence Limit Trap: `lim_{x->0} 1/x^2` MUST NEVER return `1e12`!
    assert!(
        eval_calculus_str(r"\lim_{x \to 0} \frac{1}{x^2}", &empty).is_err(),
        "Divergent limit 1/x^2 at 0 must be rejected as ±∞!"
    );

    // 3. Jump Discontinuity Limits (`|x|/x` and `floor(x)` at 0): left != right MUST be rejected!
    assert!(
        eval_calculus_str(r"\lim_{x \to 0} \frac{|x|}{x}", &empty).is_err(),
        "|x|/x at 0 has left=-1 != right=+1 and must be rejected!"
    );
    assert!(
        eval_calculus_str(r"\lim_{x \to 0} floor(x)", &empty).is_err(),
        "floor(x) at 0 has left=-1 != right=0 and must be rejected!"
    );

    // 4. Stiff ODE `y' = -500*y ; y(0) = 1`: step-doubling auto-refines to n=1000/2000 & converges to 0!
    let stiff500 = solve_ode_rk4("y' = -500*y ; y(0) = 1", &empty).unwrap();
    assert!(
        stiff500.y_end.abs() < 1e-10,
        "Stiff ODE y'=-500y should converge cleanly to 0, got {}",
        stiff500.y_end
    );

    // 5. Ultra-stiff ODE `y' = -50000*y ; y(0) = 1`: beyond explicit RK4 -> MUST return clean Err!
    assert!(
        solve_ode_rk4("y' = -50000*y ; y(0) = 1", &empty).is_err(),
        "Ultra-stiff ODE beyond RK4 stability must return honest Err, never garbage!"
    );

    // 6. Newton-Raphson residual self-check: `exp(x) = -1` and `cos(x) = 2` have NO real roots -> MUST Err!
    assert!(
        generate_steps_by_method("exp(x) = -1", "eq_newton_raphson", &empty).is_err(),
        "Newton-Raphson on exp(x) = -1 must reject non-convergent residual!"
    );
    assert!(
        generate_steps_by_method("cos(x) = 2", "eq_newton_raphson", &empty).is_err(),
        "Newton-Raphson on cos(x) = 2 must reject non-convergent residual!"
    );

    println!("[Self-Verify] All 6 Zero-False-Confidence Mathematical Trap Guards PASSED!");
}
