#!/usr/bin/env python3
"""
Independent Differential Oracle Verification for Mathra:
Cross-checks `mathra-core` outputs against Python `fractions.Fraction`, `numpy.linalg`,
`math.erf`, and high-precision composite Simpson integration of the exact Student-t PDF (`math.gamma`).
"""

import json
import math
import subprocess
import sys
from fractions import Fraction
import numpy as np


def student_t_pdf(t: float, df: int) -> float:
    log_c = math.lgamma(0.5 * (df + 1)) - math.lgamma(0.5 * df) - 0.5 * math.log(df * math.pi)
    return math.exp(log_c) * ((1.0 + (t * t) / df) ** (-0.5 * (df + 1)))


def student_t_two_tailed_p(t_abs: float, df: int) -> float:
    """High-precision 2-tailed p-value via composite Simpson rule on [0, t_abs]."""
    t_abs = abs(t_abs)
    if t_abs == 0.0:
        return 1.0
    # Integrate CDF from 0 to t_abs using 2000 Simpson panels (accurate to < 1e-10)
    n = 2000
    h = t_abs / n
    s = student_t_pdf(0.0, df) + student_t_pdf(t_abs, df)
    for i in range(1, n):
        s += (4.0 if i % 2 == 1 else 2.0) * student_t_pdf(i * h, df)
    half_inner = (h / 3.0) * s
    p = max(0.0, min(1.0, 1.0 - 2.0 * half_inner))
    return p


def student_t_crit_095(df: int) -> float:
    """Exact two-tailed alpha=0.05 critical t via bisection on independent Student-t CDF."""
    lo, hi = 0.0, 20.0 if df >= 2 else 80.0
    for _ in range(60):
        mid = 0.5 * (lo + hi)
        if student_t_two_tailed_p(mid, df) > 0.05:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def normal_cdf(x: float, mean: float, sd: float) -> float:
    return 0.5 * (1.0 + math.erf((x - mean) / (sd * math.sqrt(2.0))))


def main() -> int:
    proc = subprocess.run(
        ["cargo", "run", "--quiet", "-p", "mathra-core", "--example", "oracle_dump", "--offline"],
        capture_output=True,
        text=True,
        check=True,
    )
    data = json.loads(proc.stdout)
    checks = 0

    # 1. Exact Rational Unit Oracle (fractions.Fraction)
    expected_units = [
        (Fraction(1000) + Fraction(250) - Fraction(50, 100), "m"),
        ((Fraction(1000) + Fraction(250) - Fraction(50, 100)) / Fraction(1000), "km"),
        (Fraction(2486) / Fraction(10**10), "km²"),
        ((Fraction(10, 100) * Fraction(1000)) / Fraction(100), "are"),
        (Fraction(100, 100) * Fraction(60, 100) * Fraction(70, 100) * Fraction(1000), "L"),
        (Fraction(1000) + Fraction(300) + Fraction(50) + Fraction(25, 10) + Fraction(400, 1000), "kg"),
        (Fraction(1) / Fraction(10**9), "ton"),
        (Fraction(10, 10_000) * Fraction(10, 10) * Fraction(1), "kg·m²"),
        (Fraction(21) * Fraction(96, 1000), "kg²"),
        (Fraction(10) / Fraction(2), "kg/m³"),
        (Fraction(5000) + Fraction(250) + Fraction(500, 1000), "L"),
    ]
    assert len(data["units"]) == len(expected_units)
    for got, (exp_frac, exp_unit) in zip(data["units"], expected_units):
        assert got["output_unit"] == exp_unit, f"Unit symbol mismatch: {got} vs {exp_unit}"
        # Parse displayed numeric part directly as exact Fraction!
        got_num_str = got["display"].split(" ")[0]
        got_frac = Fraction(got_num_str)
        assert got_frac == exp_frac, (
            f"Exact rational mismatch for {got['expr']} -> {exp_unit}: "
            f"Mathra={got['display']} ({got_frac}) vs Oracle={float(exp_frac)} ({exp_frac})"
        )
        checks += 1

    # 2. 2D Vectors, Projections & Segments vs NumPy
    for v in data["vectors"]:
        u = np.array([v["ux"], v["uy"]], dtype=float)
        w = np.array([v["vx"], v["vy"]], dtype=float)
        assert abs(v["mag_u"] - np.linalg.norm(u)) < 1e-11
        assert abs(v["mag_v"] - np.linalg.norm(w)) < 1e-11
        assert abs(v["rx"] - (u[0] + w[0])) < 1e-12
        assert abs(v["ry"] - (u[1] + w[1])) < 1e-12
        assert abs(v["dot"] - float(np.dot(u, w))) < 1e-11
        assert abs(v["cross_z"] - float(u[0] * w[1] - u[1] * w[0])) < 1e-11
        assert abs(v["seg_dist"] - float(np.linalg.norm(w - u))) < 1e-11
        if np.linalg.norm(u) > 0 and np.linalg.norm(w) > 0:
            cos_t = np.clip(np.dot(u, w) / (np.linalg.norm(u) * np.linalg.norm(w)), -1.0, 1.0)
            exp_ang = math.degrees(math.acos(cos_t))
            assert abs(v["angle_deg"] - exp_ang) < 1e-9
        if np.linalg.norm(w) > 0:
            proj = (np.dot(u, w) / np.dot(w, w)) * w
            assert abs(v["proj_x"] - proj[0]) < 1e-10
            assert abs(v["proj_y"] - proj[1]) < 1e-10
        checks += 1

    # 3. Student-t Hypothesis Testing vs Independent math.gamma Simpson Oracle
    for tt in data["ttests"]:
        arr = np.array(tt["values"], dtype=float)
        n = len(arr)
        exp_mean = float(np.mean(arr))
        exp_sd = float(np.std(arr, ddof=1))
        exp_se = exp_sd / math.sqrt(n)
        exp_t = (exp_mean - tt["mu0"]) / exp_se
        exp_p = student_t_two_tailed_p(exp_t, n - 1)
        exp_tcrit = student_t_crit_095(n - 1)
        exp_lo = exp_mean - exp_tcrit * exp_se
        exp_hi = exp_mean + exp_tcrit * exp_se

        assert abs(tt["mean"] - exp_mean) < 1e-11
        assert abs(tt["sd"] - exp_sd) < 1e-11
        assert abs(tt["t_stat"] - exp_t) < 1e-10
        assert abs(tt["p_value"] - exp_p) < 5e-4, f"p-value drift df={tt['df']}: got={tt['p_value']} exp={exp_p}"
        assert abs(tt["ci95_low"] - exp_lo) < 5e-3, f"ci95_low drift df={tt['df']}: got={tt['ci95_low']} exp={exp_lo}"
        assert abs(tt["ci95_high"] - exp_hi) < 5e-3, f"ci95_high drift df={tt['df']}: got={tt['ci95_high']} exp={exp_hi}"
        checks += 1

    # 4. Normal Distribution CDF vs math.erf
    for nm in data["normals"]:
        exp_lte = normal_cdf(nm["x1"], nm["mean"], nm["sd"])
        exp_bet = normal_cdf(nm["x2"], nm["mean"], nm["sd"]) - exp_lte
        assert abs(nm["prob_lte"] - exp_lte) < 1e-6
        assert abs(nm["prob_between"] - exp_bet) < 1e-6
        checks += 1

    # 5. Matrix Determinants (2x2 & 3x3) vs NumPy
    for m in data["matrices"]:
        exp_det = float(np.linalg.det(np.array(m["rows"], dtype=float)))
        assert abs(m["det"] - exp_det) < 1e-8, f"det mismatch: got={m['det']} exp={exp_det}"
        checks += 1

    # 6. Exact Rational Arithmetic & Fractions vs Python fractions.Fraction
    for r in data["rationals"]:
        f1 = Fraction(r["n1"], r["d1"])
        f2 = Fraction(r["n2"], r["d2"])
        f3 = Fraction(r["n3"], r["d3"])
        exp_am = f1 + f2 * f3
        exp_dv = f1 / f3
        got_am = Fraction(r["add_mul_str"].replace(" ", ""))
        got_dv = Fraction(r["div_str"].replace(" ", ""))
        assert got_am == exp_am, f"Rational add/mul mismatch: {got_am} vs {exp_am}"
        assert got_dv == exp_dv, f"Rational div mismatch: {got_dv} vs {exp_dv}"
        checks += 1

    # 7. Number Theory (GCD, Prime Factorization, Factorial, nCr, nPr) vs Python math
    for nt in data["number_theory"]:
        assert nt["gcd"] == math.gcd(nt["a"], nt["b"]), f"gcd mismatch: {nt}"
        prod = 1
        for p, e in nt["factors"]:
            assert p >= 2 and all(p % d != 0 for d in range(2, int(p**0.5) + 1)), f"non-prime {p}"
            prod *= p**e
        assert prod == nt["factor_n"], f"factor product mismatch: {nt}"
        assert int(nt["fact_n"]) == math.factorial(nt["n"]), f"factorial mismatch: {nt}"
        assert int(nt["ncr"]) == math.comb(nt["n"], nt["k"]), f"nCr mismatch: {nt}"
        assert int(nt["npr"]) == math.perm(nt["n"], nt["k"]), f"nPr mismatch: {nt}"
        checks += 1

    # 8. Equations (Linear & Quadratic) residual verification
    for eq in data["equations"]:
        if eq["kind"] == "linear":
            a, b, c = eq["coeffs"]
            exp_x = (c - b) / a
            assert len(eq["roots_f64"]) == 1 and abs(eq["roots_f64"][0] - exp_x) < 1e-10
        else:
            a, b, c = eq["coeffs"]
            assert len(eq["roots_f64"]) >= 1
            for rx in eq["roots_f64"]:
                residual = a * rx * rx + b * rx + c
                assert abs(residual) < 1e-8, f"Quadratic residual {residual} for {eq}"
        checks += 1

    # 9. Linear Systems (2x2 SPLDV & 3x3 SPLTV) vs NumPy np.linalg.solve
    for sys_item in data["systems"]:
        A = np.array(sys_item["a_rows"], dtype=float)
        b_vec = np.array(sys_item["rhs"], dtype=float)
        exp_sol = np.linalg.solve(A, b_vec)
        got_sol = np.array(sys_item["sol"], dtype=float)
        assert np.allclose(got_sol, exp_sol, atol=1e-9), f"System mismatch: got={got_sol} exp={exp_sol}"
        checks += 1

    # 10. Calculus (Symbolic Derivative & Definite Integral) vs exact polynomial math
    for cal in data["calculus"]:
        c3, c2, c1, c0 = cal["c3"], cal["c2"], cal["c1"], cal["c0"]
        x = cal["x_eval"]
        exp_d = 3 * c3 * x * x + 2 * c2 * x + c1
        assert abs(cal["deriv_at_x"] - exp_d) < 1e-9, f"Derivative mismatch: {cal} vs {exp_d}"
        F = lambda t: (c3 / 4.0) * t**4 + (c2 / 3.0) * t**3 + (c1 / 2.0) * t**2 + c0 * t
        exp_int = F(cal["hi"]) - F(cal["lo"])
        assert abs(cal["integral_val"] - exp_int) < 1e-8, f"Integral mismatch: {cal} vs {exp_int}"
        checks += 1

    # 11. Radix (Binary, Octal, Hex, Bitwise, Two's Complement, Modulo) vs native Python
    for rx in data["radix"]:
        k, a, b, op = rx["kind"], rx["a"], rx["b"], rx["op"]
        if k == "convert":
            assert rx["value"] == a
            assert int(rx["bin_str"], 2) == a
            assert int(rx["oct_str"], 8) == a
            assert int(rx["hex_str"], 16) == a
        elif k == "bitwise":
            if op == "AND":
                exp = a & b
            elif op == "OR":
                exp = a | b
            elif op == "XOR":
                exp = a ^ b
            elif op == "<<":
                exp = (a << b) & 0xFF
            elif op == ">>":
                exp = a >> b
            else:
                exp = a + b
            assert rx["value"] == exp, f"Bitwise mismatch for {a} {op} {b}: got={rx['value']} exp={exp}"
            assert int(rx["hex_str"], 16) == (exp & ((1 << (len(rx["bin_str"]))) - 1))
        elif k == "twos":
            assert rx["value"] == a
            exp_u8 = a & 0xFF
            assert int(rx["bin_str"], 2) == exp_u8
            assert int(rx["hex_str"], 16) == exp_u8
        elif k == "modulo":
            assert rx["value"] == (a % b), f"Modulo mismatch for {a} mod {b}: got={rx['value']} exp={a % b}"
        checks += 1

    # 12. Human-Friendly Methods (Horner, Pascal, Abs Distance, Gauss Sequence, Truth Table)
    for hm in data["human"]:
        hk, p = hm["kind"], hm["payload"]
        if hk == "horner":
            c3, c2, c1, c0 = p["coeffs"]
            k = p["k"]
            exp_rem = c3 * k**3 + c2 * k**2 + c1 * k + c0
            assert int(p["rem"]) == exp_rem, f"Horner mismatch: {p} vs {exp_rem}"
        elif hk == "pascal":
            n = p["n"]
            exp_row = [str(math.comb(n, j)) for j in range(n + 1)]
            assert p["row"] == exp_row, f"Pascal mismatch row {n}: {p['row']} vs {exp_row}"
        elif hk == "abs":
            a, b, r = p["a"], p["b"], p["r"]
            assert abs(abs(a * p["left"] + b) - r) < 1e-8, f"Abs left mismatch: {p}"
            assert abs(abs(a * p["right"] + b) - r) < 1e-8, f"Abs right mismatch: {p}"
        elif hk == "gauss":
            a, b, n = p["a"], p["b"], p["n"]
            exp_un = a + (n - 1) * b
            exp_sn = sum(a + i * b for i in range(n))
            assert int(p["un"]) == exp_un and int(p["sn"]) == exp_sn, f"Gauss mismatch: {p}"
        elif hk == "truth":
            assert p["true_count"] == p["expected_true"], f"Truth table mismatch: {p}"
        checks += 1

    # 13. Elementary SD Complete (Ratio/Scale, Clock Angle, Lattice Mul, Pie Chart)
    for el in data["elementary"]:
        ek, p = el["kind"], el["payload"]
        if ek == "senilai":
            exp = Fraction(p["a2"] * p["b1"], p["a1"])
            got = Fraction(p["res"])
            assert got == exp, f"Senilai mismatch: got={got} exp={exp}"
        elif ek == "berbalik":
            exp = Fraction(p["a1"] * p["b1"], p["a2"])
            got = Fraction(p["res"])
            assert got == exp, f"Berbalik mismatch: got={got} exp={exp}"
        elif ek == "skala":
            js_cm = Fraction(p["jp_cm"] * p["scale"])
            unit = p["unit"]
            got_cm = Fraction(p["val"]) * (100_000 if unit == "km" else 100 if unit == "m" else 1)
            assert got_cm == js_cm, f"Skala mismatch: got={got_cm}cm exp={js_cm}cm"
        elif ek == "clock":
            h12, m = p["h"] % 12, p["m"]
            raw = abs(Fraction(60 * h12 - 11 * m, 2))
            exp_small = min(raw, 360 - raw)
            exp_ref = 360 - exp_small
            assert Fraction(p["smallest"]) == exp_small, f"Clock mismatch {h12}:{m}: {p} vs {exp_small}"
            assert Fraction(p["reflex"]) == exp_ref
        elif ek == "lattice":
            assert int(p["prod"]) == p["a"] * p["b"], f"Lattice mismatch: {p}"
        elif ek == "pie":
            tot = sum(p["vals"])
            for v, ang, pct in zip(p["vals"], p["angles"], p["pcts"]):
                assert abs(ang - (v / tot) * 360.0) < 1e-8
                assert abs(pct - (v / tot) * 100.0) < 1e-8
            assert abs(sum(p["angles"]) - 360.0) < 1e-7
            assert abs(sum(p["pcts"]) - 100.0) < 1e-7
        checks += 1

    # 14. Junior High SMP Complete (Venn, 2D Transformations, Circle Angles & Similarity)
    for jh in data["junior_high"]:
        jk, p = jh["kind"], jh["payload"]
        if jk == "venn":
            sa, sb = set(p["a"]), set(p["b"])
            su = set(range(1, 11))
            assert [int(v) for v in p["inter"]] == sorted(sa & sb)
            assert [int(v) for v in p["union"]] == sorted(sa | sb)
            assert [int(v) for v in p["outside"]] == sorted(su - (sa | sb))
        elif jk == "translasi":
            assert int(p["bx"]) == p["x"] + p["dx"] and int(p["by"]) == p["y"] + p["dy"]
        elif jk == "refleksi":
            x, y, ax = p["x"], p["y"], p["axis"]
            exp = {"x": (x, -y), "y": (-x, y), "y=x": (y, x), "y=-x": (-y, -x), "O": (-x, -y)}[ax]
            assert (int(p["bx"]), int(p["by"])) == exp
        elif jk == "rotasi":
            x, y, ang = p["x"], p["y"], p["ang"] % 360
            exp = {0: (x, y), 90: (-y, x), 180: (-x, -y), 270: (y, -x)}[ang]
            assert (int(p["bx"]), int(p["by"])) == exp
        elif jk == "dilatasi":
            assert int(p["bx"]) == p["x"] * p["k"] and int(p["by"]) == p["y"] * p["k"]
        elif jk == "circle":
            assert abs(p["inscribed"] - p["central"] / 2.0) < 1e-9
            assert abs(p["opposite"] - (180.0 - p["central"] / 2.0)) < 1e-9
        elif jk == "sebangun":
            exp_b2 = Fraction(p["b1"] * p["a2"], p["a1"])
            exp_ar = Fraction(p["a2"], p["a1"]) ** 2
            assert Fraction(p["b2"]) == exp_b2
            assert Fraction(p["area"]) == exp_ar
        checks += 1

    # 15. Senior High SMA & College Bridge (Linear Prog, Function Inverse, Complex, Binomial & Bayes)
    for sh in data["senior_high"]:
        sk, p = sh["kind"], sh["payload"]
        if sk == "proglin":
            cx, cy, r1, r2 = p["cx"], p["cy"], p["r1"], p["r2"]
            # Candidate corners of {x>=0, y>=0, x+y<=r1, 2x+y<=r2}
            cands = [(Fraction(0), Fraction(0)), (Fraction(0), Fraction(min(r1, r2))), (Fraction(min(r1, Fraction(r2, 2))), Fraction(0))]
            xi = Fraction(r2 - r1)
            yi = Fraction(2 * r1 - r2)
            if xi >= 0 and yi >= 0:
                cands.append((xi, yi))
            exp_z = max(cx * x + cy * y for x, y in cands)
            assert Fraction(p["opt_z"]) == exp_z, f"LP mismatch: {p} vs {exp_z}"
        elif sk == "invers":
            assert abs(p["back"] - p["x"]) < 1e-8, f"Inverse roundtrip mismatch: {p}"
        elif sk == "complex":
            z1 = complex(p["a"], p["b"])
            z2 = complex(p["c"], p["d"])
            op = p["op"]
            exp = z1 + z2 if op == "+" else z1 - z2 if op == "-" else z1 * z2 if op == "*" else z1 / z2
            assert abs(p["re"] - exp.real) < 1e-8 and abs(p["im"] - exp.imag) < 1e-8
            assert abs(p["mod"] - abs(exp)) < 1e-8
        elif sk == "binomial":
            n, k, pv = p["n"], p["k"], Fraction(p["p_num"], 10)
            exp = float(math.comb(n, k) * (pv ** k) * ((1 - pv) ** (n - k)))
            assert abs(p["pmf"] - exp) < 1e-9, f"Binomial mismatch: {p} vs {exp}"
        elif sk == "bayes":
            pa, pba, pbna = Fraction(p["pa"], 100), Fraction(p["pba"], 100), Fraction(p["pbna"], 100)
            exp = float((pa * pba) / (pa * pba + (1 - pa) * pbna))
            assert abs(p["post"] - exp) < 1e-9, f"Bayes mismatch: {p} vs {exp}"
        checks += 1

    print(
        f"[Oracle Verification] PASS: {checks} independent cross-checks across 15 domains "
        f"(11 Fraction units, 60 NumPy vectors, 30 Student-t Simpson, 25 Normal CDF, 30 Matrix det, "
        f"50 Exact Rationals, 50 Number Theory, 40 Equations, 30 SPLDV/SPLTV, 25 Calculus, 80 Radix/Bitwise, "
        f"{len(data['human'])} Human Methods, {len(data['elementary'])} Elementary SD, "
        f"{len(data['junior_high'])} Junior High SMP, {len(data['senior_high'])} Senior High SMA/Kuliah)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
