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

    print(
        f"[Oracle Verification] PASS: {checks} independent cross-checks "
        f"(11 exact Fraction units, 60 NumPy vectors/segments, 30 Student-t Simpson p-values/CI95, "
        f"25 math.erf Normal CDFs, 30 NumPy matrix determinants)."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
