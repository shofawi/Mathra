use std::collections::BTreeMap;

use dashu::rational::RBig;

use crate::exact::ExactValue;
use crate::generator::TopicGenerator;
use crate::generator::seed::SeededRng;
use crate::generator::types::{
    CanonicalAnswer, Difficulty, Distractor, DistractorSource, GeneratorError, ProblemBlueprint,
};
use crate::inequality::{IneqOp, solve_inequality_str};

pub struct PertidaksamaanGenerator;

fn sample_nonzero(rng: &mut SeededRng, min: i64, max_incl: i64) -> i64 {
    for _ in 0..32 {
        let v = rng.gen_range_i64(min, max_incl);
        if v != 0 {
            return v;
        }
    }
    1
}

fn param_i64(bp: &ProblemBlueprint, key: &str, default: i64) -> i64 {
    bp.parameters
        .get(key)
        .and_then(|s| s.parse::<i64>().ok())
        .unwrap_or(default)
}

fn op_from_tag(tag: i64) -> IneqOp {
    match tag {
        0 => IneqOp::Lt,
        1 => IneqOp::Le,
        2 => IneqOp::Gt,
        _ => IneqOp::Ge,
    }
}

fn fmt_signed_const(c: i64) -> String {
    if c > 0 {
        format!(" + {c}")
    } else if c < 0 {
        format!(" - {}", c.abs())
    } else {
        String::new()
    }
}

fn fmt_lin_expr(a: i64, b: i64) -> String {
    let ax = if a == 1 {
        "x".to_string()
    } else if a == -1 {
        "-x".to_string()
    } else {
        format!("{a}x")
    };
    format!("{ax}{}", fmt_signed_const(b))
}

fn fmt_quad_monic(r1: i64, r2: i64) -> String {
    let b = -(r1 + r2);
    let c = r1 * r2;
    let mut out = "x^2".to_string();
    if b == 1 {
        out.push_str(" + x");
    } else if b == -1 {
        out.push_str(" - x");
    } else if b > 0 {
        out.push_str(&format!(" + {b}x"));
    } else if b < 0 {
        out.push_str(&format!(" - {}x", b.abs()));
    }
    out.push_str(&fmt_signed_const(c));
    out
}

fn fmt_lin_factor(root: i64) -> String {
    if root == 0 {
        "x".to_string()
    } else if root > 0 {
        format!("x - {root}")
    } else {
        format!("x + {}", root.abs())
    }
}

fn make_interval_distractor(
    latex: String,
    plain: String,
    misconception_id: &str,
    hint: &str,
) -> Result<Distractor, GeneratorError> {
    Ok(Distractor {
        display_latex: latex,
        canonical: CanonicalAnswer::interval_text(&plain),
        misconception_id: misconception_id.to_string(),
        diagnostic_hint: hint.to_string(),
        source: DistractorSource::BuggySolver,
    })
}

fn toggle_strict_op(op: IneqOp) -> IneqOp {
    match op {
        IneqOp::Lt => IneqOp::Le,
        IneqOp::Le => IneqOp::Lt,
        IneqOp::Gt => IneqOp::Ge,
        IneqOp::Ge => IneqOp::Gt,
    }
}

impl TopicGenerator for PertidaksamaanGenerator {
    fn id(&self) -> &'static str {
        "pertidaksamaan"
    }

    fn title(&self) -> &'static str {
        "Pertidaksamaan & Selang"
    }

    fn level(&self) -> &'static str {
        "sma"
    }

    fn sample_blueprint(
        &self,
        difficulty: Difficulty,
        rng: &mut SeededRng,
        seed: u64,
    ) -> ProblemBlueprint {
        let mut parameters = BTreeMap::new();

        match difficulty {
            Difficulty::Easy => {
                // Backward linear inequality with negative coefficient so sign flip is always tested:
                // -a*x + b op c where c = -a*k + b => x op.flip() k
                let a = rng.gen_range_i64(2, 6);
                let neg_a = -a;
                let k = sample_nonzero(rng, -6, 6);
                let b = sample_nonzero(rng, -9, 9);
                let c = neg_a * k + b;
                let op_tag = rng.gen_range_i64(0, 3);
                let op = op_from_tag(op_tag);

                parameters.insert("variant".into(), "0".into());
                parameters.insert("a".into(), neg_a.to_string());
                parameters.insert("b".into(), b.to_string());
                parameters.insert("c".into(), c.to_string());
                parameters.insert("k".into(), k.to_string());
                parameters.insert("op".into(), op_tag.to_string());

                let lhs = fmt_lin_expr(neg_a, b);
                let expr_tex = format!("{lhs} {} {c}", op.to_latex());
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: lhs,
                    board_expression: expr_tex.clone(),
                    prompt_text: "Tentukan himpunan penyelesaian pertidaksamaan berikut.".to_string(),
                    prompt_latex: expr_tex,
                    parameters,
                }
            }
            Difficulty::Medium => {
                // Backward chained linear inequality: L op1 a*x + b op2 R
                let r1 = rng.gen_range_i64(-5, 2);
                let span = rng.gen_range_i64(2, 6);
                let r2 = r1 + span;
                let use_neg = rng.gen_range_i64(0, 1) == 1;
                let mag_a = rng.gen_range_i64(2, 4);
                let a = if use_neg { -mag_a } else { mag_a };
                let b = sample_nonzero(rng, -7, 7);

                let left_closed = rng.gen_range_i64(0, 1) == 1;
                let right_closed = !left_closed;
                let (l_val, r_val, op1_tag, op2_tag) = if use_neg {
                    let op1 = if right_closed { 1 } else { 0 };
                    let op2 = if left_closed { 1 } else { 0 };
                    (a * r2 + b, a * r1 + b, op1, op2)
                } else {
                    let op1 = if left_closed { 1 } else { 0 };
                    let op2 = if right_closed { 1 } else { 0 };
                    (a * r1 + b, a * r2 + b, op1, op2)
                };
                let op1 = op_from_tag(op1_tag);
                let op2 = op_from_tag(op2_tag);

                parameters.insert("variant".into(), "1".into());
                parameters.insert("a".into(), a.to_string());
                parameters.insert("b".into(), b.to_string());
                parameters.insert("r1".into(), r1.to_string());
                parameters.insert("r2".into(), r2.to_string());
                parameters.insert("left_closed".into(), i64::from(left_closed).to_string());
                parameters.insert("right_closed".into(), i64::from(right_closed).to_string());

                let mid = fmt_lin_expr(a, b);
                let expr_tex = format!("{l_val} {} {mid} {} {r_val}", op1.to_latex(), op2.to_latex());
                ProblemBlueprint {
                    topic_id: self.id().to_string(),
                    difficulty,
                    seed,
                    expr_plain: mid,
                    board_expression: expr_tex.clone(),
                    prompt_text: "Tentukan selang nilai x yang memenuhi pertidaksamaan berantai berikut.".to_string(),
                    prompt_latex: expr_tex,
                    parameters,
                }
            }
            Difficulty::Hard => {
                // Alternate between Quadratic (variant 2) and Rational with pole (variant 3).
                let is_rational = rng.gen_range_i64(0, 1) == 1;
                if !is_rational {
                    let r1 = rng.gen_range_i64(-5, 2);
                    let r2 = r1 + rng.gen_range_i64(2, 6);
                    let op_tag = rng.gen_range_i64(0, 3);
                    let op = op_from_tag(op_tag);

                    parameters.insert("variant".into(), "2".into());
                    parameters.insert("r1".into(), r1.to_string());
                    parameters.insert("r2".into(), r2.to_string());
                    parameters.insert("op".into(), op_tag.to_string());

                    let q_str = fmt_quad_monic(r1, r2);
                    let expr_tex = format!("{q_str} {} 0", op.to_latex());
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: q_str,
                        board_expression: expr_tex.clone(),
                        prompt_text: "Tentukan himpunan penyelesaian pertidaksamaan kuadrat berikut.".to_string(),
                        prompt_latex: expr_tex,
                        parameters,
                    }
                } else {
                    // Rational inequality: (x - p)/(x - q) <= 0 or >= 0 (pole at x != q always open!)
                    let p = rng.gen_range_i64(-5, 5);
                    let mut q = rng.gen_range_i64(-5, 5);
                    for _ in 0..32 {
                        if q != p && (q - p).abs() >= 2 {
                            break;
                        }
                        q = rng.gen_range_i64(-5, 5);
                    }
                    if q == p {
                        q = p + 3;
                    }
                    let op_tag = if rng.gen_range_i64(0, 1) == 0 { 1 } else { 3 };
                    let op = op_from_tag(op_tag);

                    parameters.insert("variant".into(), "3".into());
                    parameters.insert("p".into(), p.to_string());
                    parameters.insert("q".into(), q.to_string());
                    parameters.insert("op".into(), op_tag.to_string());

                    let num_s = fmt_lin_factor(p);
                    let den_s = fmt_lin_factor(q);
                    let frac_plain = format!("({num_s}) / ({den_s})");
                    let expr_tex = format!(r"\frac{{{num_s}}}{{{den_s}}} {} 0", op.to_latex());
                    ProblemBlueprint {
                        topic_id: self.id().to_string(),
                        difficulty,
                        seed,
                        expr_plain: frac_plain,
                        board_expression: expr_tex.clone(),
                        prompt_text: "Tentukan himpunan penyelesaian pertidaksamaan rasional berikut.".to_string(),
                        prompt_latex: expr_tex,
                        parameters,
                    }
                }
            }
        }
    }

    fn solve_true(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Result<(CanonicalAnswer, String), GeneratorError> {
        let env = BTreeMap::new();
        let sol = solve_inequality_str(&blueprint.board_expression, &env).map_err(|e| {
            GeneratorError::InvalidBlueprint(format!("Solver pertidaksamaan gagal: {e}"))
        })?;
        let canonical = CanonicalAnswer::interval_text(&sol.display);
        Ok((canonical, sol.latex))
    }

    fn run_buggy_solvers(
        &self,
        blueprint: &ProblemBlueprint,
    ) -> Vec<Result<Distractor, GeneratorError>> {
        let variant = param_i64(blueprint, "variant", 0);
        let mut out = Vec::new();

        match variant {
            0 => {
                let a = param_i64(blueprint, "a", -2);
                let b = param_i64(blueprint, "b", 1);
                let c = param_i64(blueprint, "c", 1);
                let k = param_i64(blueprint, "k", 0);
                let orig_op = op_from_tag(param_i64(blueprint, "op", 1));
                let true_op = orig_op.flip();

                out.push(make_interval_distractor(
                    format!("x {} {k}", orig_op.to_latex()),
                    format!("x {} {k}", orig_op.to_symbol()),
                    "ineq_forgot_sign_flip",
                    "Saat kedua ruas dibagi bilangan negatif, tanda pertidaksamaan harus dibalik.",
                ));

                let wrong_strict = toggle_strict_op(true_op);
                out.push(make_interval_distractor(
                    format!("x {} {k}", wrong_strict.to_latex()),
                    format!("x {} {k}", wrong_strict.to_symbol()),
                    "ineq_wrong_boundary_type",
                    "Periksa lagi apakah tanda soal memakai sama dengan atau tidak. Jenis batas tetap sama saat tanda dibalik.",
                ));

                let wrong_num = c + b;
                let wrong_k = ExactValue::Rational(RBig::from(wrong_num) / RBig::from(a));
                out.push(make_interval_distractor(
                    format!("x {} {}", true_op.to_latex(), wrong_k.to_latex()),
                    format!("x {} {wrong_k}", true_op.to_symbol()),
                    "ineq_wrong_transpose_sign",
                    "Saat konstanta dipindahkan ke ruas kanan, tandanya harus berlawanan sebelum dibagi koefisien x.",
                ));

                let neg_k = -k;
                out.push(make_interval_distractor(
                    format!("x {} {neg_k}", true_op.to_latex()),
                    format!("x {} {neg_k}", true_op.to_symbol()),
                    "ineq_negated_bound",
                    "Periksa kembali tanda positif dan negatif hasil pembagian pada batas akhirnya.",
                ));

                out.push(make_interval_distractor(
                    format!("x {} {}", true_op.to_latex(), k + 1),
                    format!("x {} {}", true_op.to_symbol(), k + 1),
                    "ineq_off_by_one_bound",
                    "Hitung ulang pengurangan konstanta dan pembagian koefisiennya secara teliti.",
                ));
            }
            1 => {
                let r1 = param_i64(blueprint, "r1", -2);
                let r2 = param_i64(blueprint, "r2", 3);
                let lc = param_i64(blueprint, "left_closed", 1) == 1;
                let rc = param_i64(blueprint, "right_closed", 0) == 1;
                let lo_op = if lc { IneqOp::Le } else { IneqOp::Lt };
                let hi_op = if rc { IneqOp::Le } else { IneqOp::Lt };

                let sw_lo = if rc { IneqOp::Le } else { IneqOp::Lt };
                let sw_hi = if lc { IneqOp::Le } else { IneqOp::Lt };
                out.push(make_interval_distractor(
                    format!("{r1} {} x {} {r2}", sw_lo.to_latex(), sw_hi.to_latex()),
                    format!("{r1} {} x {} {r2}", sw_lo.to_symbol(), sw_hi.to_symbol()),
                    "ineq_swapped_chain_brackets",
                    "Perhatikan posisi batas terbuka dan tertutup di tiap ujung. Saat membagi bilangan negatif, kedua ujung ikut bertukar.",
                ));

                let both_op = if lc { IneqOp::Le } else { IneqOp::Lt };
                out.push(make_interval_distractor(
                    format!("{r1} {} x {} {r2}", both_op.to_latex(), both_op.to_latex()),
                    format!("{r1} {} x {} {r2}", both_op.to_symbol(), both_op.to_symbol()),
                    "ineq_uniform_chain_brackets",
                    "Tidak semua batas di soal ini punya tanda sama dengan. Cek masing-masing ujung secara terpisah.",
                ));

                let out_lo = if lc { IneqOp::Le } else { IneqOp::Lt };
                let out_hi = if rc { IneqOp::Ge } else { IneqOp::Gt };
                out.push(make_interval_distractor(
                    format!(
                        r"x {} {r1} \;\text{{atau}}\; x {} {r2}",
                        out_lo.to_latex(),
                        out_hi.to_latex()
                    ),
                    format!("x {} {r1} atau x {} {r2}", out_lo.to_symbol(), out_hi.to_symbol()),
                    "ineq_wrong_outer_region",
                    "Pertidaksamaan berantai menuntut x berada di antara kedua batas sekaligus, bukan di luar batas.",
                ));

                out.push(make_interval_distractor(
                    format!("{} {} x {} {r2}", r1 - 1, lo_op.to_latex(), hi_op.to_latex()),
                    format!("{} {} x {} {r2}", r1 - 1, lo_op.to_symbol(), hi_op.to_symbol()),
                    "ineq_asymmetric_shift",
                    "Operasi tambah, kurang, dan bagi pada pertidaksamaan berantai harus diterapkan ke ketiga ruas sekaligus.",
                ));

                out.push(make_interval_distractor(
                    format!("{} {} x {} {}", -r2, lo_op.to_latex(), hi_op.to_latex(), -r1),
                    format!("{} {} x {} {}", -r2, lo_op.to_symbol(), hi_op.to_symbol(), -r1),
                    "ineq_negated_chain_bounds",
                    "Periksa kembali tanda positif dan negatif setelah membagi ketiga ruas.",
                ));
            }
            2 => {
                let r1 = param_i64(blueprint, "r1", 1);
                let r2 = param_i64(blueprint, "r2", 4);
                let op = op_from_tag(param_i64(blueprint, "op", 1));
                let inclusive = op.holds_for_zero();
                let true_outer = matches!(op, IneqOp::Gt | IneqOp::Ge);

                if true_outer {
                    let b_op = if inclusive { IneqOp::Le } else { IneqOp::Lt };
                    out.push(make_interval_distractor(
                        format!("{r1} {} x {} {r2}", b_op.to_latex(), b_op.to_latex()),
                        format!("{r1} {} x {} {r2}", b_op.to_symbol(), b_op.to_symbol()),
                        "ineq_quad_wrong_region",
                        "Untuk koefisien x^2 positif, tanda + berada di selang luar (kiri dan kanan), sedangkan tanda - di antara dua akar.",
                    ));
                } else {
                    let lo_op = if inclusive { IneqOp::Le } else { IneqOp::Lt };
                    let hi_op = if inclusive { IneqOp::Ge } else { IneqOp::Gt };
                    out.push(make_interval_distractor(
                        format!(
                            r"x {} {r1} \;\text{{atau}}\; x {} {r2}",
                            lo_op.to_latex(),
                            hi_op.to_latex()
                        ),
                        format!("x {} {r1} atau x {} {r2}", lo_op.to_symbol(), hi_op.to_symbol()),
                        "ineq_quad_wrong_region",
                        "Karena soal mencari hasil <= 0 atau < 0 dengan koefisien x^2 positif, daerah yang memenuhi ada di antara dua akar.",
                    ));
                }

                if true_outer {
                    let lo_op = if inclusive { IneqOp::Lt } else { IneqOp::Le };
                    let hi_op = if inclusive { IneqOp::Gt } else { IneqOp::Ge };
                    out.push(make_interval_distractor(
                        format!(
                            r"x {} {r1} \;\text{{atau}}\; x {} {r2}",
                            lo_op.to_latex(),
                            hi_op.to_latex()
                        ),
                        format!("x {} {r1} atau x {} {r2}", lo_op.to_symbol(), hi_op.to_symbol()),
                        "ineq_quad_wrong_boundary",
                        "Perhatikan apakah akar pembuat nol ikut masuk (<= / >=) atau tidak (< / >).",
                    ));
                } else {
                    let b_op = if inclusive { IneqOp::Lt } else { IneqOp::Le };
                    out.push(make_interval_distractor(
                        format!("{r1} {} x {} {r2}", b_op.to_latex(), b_op.to_latex()),
                        format!("{r1} {} x {} {r2}", b_op.to_symbol(), b_op.to_symbol()),
                        "ineq_quad_wrong_boundary",
                        "Perhatikan apakah akar pembuat nol ikut masuk (<= / >=) atau tidak (< / >).",
                    ));
                }

                let (nr1, nr2) = (-r2, -r1);
                if true_outer {
                    let lo_op = if inclusive { IneqOp::Le } else { IneqOp::Lt };
                    let hi_op = if inclusive { IneqOp::Ge } else { IneqOp::Gt };
                    out.push(make_interval_distractor(
                        format!(
                            r"x {} {nr1} \;\text{{atau}}\; x {} {nr2}",
                            lo_op.to_latex(),
                            hi_op.to_latex()
                        ),
                        format!("x {} {nr1} atau x {} {nr2}", lo_op.to_symbol(), hi_op.to_symbol()),
                        "ineq_quad_flipped_root_signs",
                        "Saat menyamakan faktor (x - r) = 0, akarnya adalah x = r, bukan -r.",
                    ));
                } else {
                    let b_op = if inclusive { IneqOp::Le } else { IneqOp::Lt };
                    out.push(make_interval_distractor(
                        format!("{nr1} {} x {} {nr2}", b_op.to_latex(), b_op.to_latex()),
                        format!("{nr1} {} x {} {nr2}", b_op.to_symbol(), b_op.to_symbol()),
                        "ineq_quad_flipped_root_signs",
                        "Saat menyamakan faktor (x - r) = 0, akarnya adalah x = r, bukan -r.",
                    ));
                }

                let b_op = if inclusive { IneqOp::Le } else { IneqOp::Lt };
                out.push(make_interval_distractor(
                    format!("{r1} {} x {} {}", b_op.to_latex(), b_op.to_latex(), r2 + 1),
                    format!("{r1} {} x {} {}", b_op.to_symbol(), b_op.to_symbol(), r2 + 1),
                    "ineq_quad_shifted_root",
                    "Faktorkan ulang bentuk kuadrat dan pastikan hasil kali kedua akar sama dengan konstanta.",
                ));
            }
            _ => {
                let p = param_i64(blueprint, "p", 2);
                let q = param_i64(blueprint, "q", -1);
                let op = op_from_tag(param_i64(blueprint, "op", 1));
                let is_le = matches!(op, IneqOp::Le);
                let (lo, hi) = if p < q { (p, q) } else { (q, p) };

                if is_le {
                    out.push(make_interval_distractor(
                        format!(r"{lo} \le x \le {hi}"),
                        format!("{lo} <= x <= {hi}"),
                        "ineq_rational_closed_pole",
                        "Hati-hati pada syarat penyebut: nilai yang membuat penyebut nol tidak boleh masuk solusi, jadi batasnya harus terbuka (< atau >).",
                    ));
                } else {
                    out.push(make_interval_distractor(
                        format!(r"x \le {lo} \;\text{{atau}}\; x \ge {hi}"),
                        format!("x <= {lo} atau x >= {hi}"),
                        "ineq_rational_closed_pole",
                        "Hati-hati pada syarat penyebut: nilai yang membuat penyebut nol tidak boleh masuk solusi, jadi batasnya harus terbuka (< atau >).",
                    ));
                }

                if is_le {
                    let (lo_t, hi_t, lo_s, hi_s) = if p < q {
                        ("<", r"\le", "<", "<=")
                    } else {
                        (r"\le", "<", "<=", "<")
                    };
                    out.push(make_interval_distractor(
                        format!("{lo} {lo_t} x {hi_t} {hi}"),
                        format!("{lo} {lo_s} x {hi_s} {hi}"),
                        "ineq_rational_swapped_pole",
                        "Pembuat nol pembilang boleh ikut masuk untuk tanda <=, sedangkan pembuat nol penyebut harus tetap terbuka.",
                    ));
                } else {
                    let (lo_t, hi_t, lo_s, hi_s) = if p < q {
                        ("<", r"\ge", "<", ">=")
                    } else {
                        (r"\le", ">", "<=", ">")
                    };
                    out.push(make_interval_distractor(
                        format!(r"x {lo_t} {lo} \;\text{{atau}}\; x {hi_t} {hi}"),
                        format!("x {lo_s} {lo} atau x {hi_s} {hi}"),
                        "ineq_rational_swapped_pole",
                        "Pembuat nol pembilang boleh ikut masuk untuk tanda >=, sedangkan pembuat nol penyebut harus tetap terbuka.",
                    ));
                }

                if is_le {
                    let (lo_t, hi_t, lo_s, hi_s) = if p < q {
                        (r"\le", ">", "<=", ">")
                    } else {
                        ("<", r"\ge", "<", ">=")
                    };
                    out.push(make_interval_distractor(
                        format!(r"x {lo_t} {lo} \;\text{{atau}}\; x {hi_t} {hi}"),
                        format!("x {lo_s} {lo} atau x {hi_s} {hi}"),
                        "ineq_rational_wrong_region",
                        "Uji satu titik di antara kedua titik kritis: hasil bagi pembilang dan penyebut di selang tengah bertanda negatif.",
                    ));
                } else {
                    let (lo_t, hi_t, lo_s, hi_s) = if p < q {
                        (r"\le", "<", "<=", "<")
                    } else {
                        ("<", r"\le", "<", "<=")
                    };
                    out.push(make_interval_distractor(
                        format!("{lo} {lo_t} x {hi_t} {hi}"),
                        format!("{lo} {lo_s} x {hi_s} {hi}"),
                        "ineq_rational_wrong_region",
                        "Uji satu titik di selang kiri dan kanan: tanda positif untuk >= 0 berada di luar kedua titik kritis.",
                    ));
                }

                if is_le {
                    out.push(make_interval_distractor(
                        format!("{lo} < x < {hi}"),
                        format!("{lo} < x < {hi}"),
                        "ineq_rational_both_open",
                        "Pembuat nol pembilang membuat pecahan bernilai 0, sehingga tetap memenuhi tanda <= 0.",
                    ));
                } else {
                    out.push(make_interval_distractor(
                        format!(r"x < {lo} \;\text{{atau}}\; x > {hi}"),
                        format!("x < {lo} atau x > {hi}"),
                        "ineq_rational_both_open",
                        "Pembuat nol pembilang membuat pecahan bernilai 0, sehingga tetap memenuhi tanda >= 0.",
                    ));
                }
            }
        }

        out
    }
}
