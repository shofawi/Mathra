//! Exact conic section solvers (circle, ellipse, hyperbola, parabola).

use dashu::integer::IBig;
use dashu::rational::RBig;

use crate::error::MathError;
use crate::exact::ExactValue;
use crate::steps::{LinearStep, LinearStepKind};

use super::{
    build_completing_square_sub_steps, exact_div_positive_sqrt, exact_sqrt_positive,
    fmt_conic_term, fmt_general_poly_latex, fmt_pm_pair, fmt_quad_group, fmt_shifted_sq,
    fmt_shifted_var, make_step, rbig_abs, rbig_is_neg, rbig_is_pos, rbig_to_f64, rbig_to_latex,
    ConicAnalysis, ConicKind, Poly2D,
};

pub(super) fn solve_circle(
    mut p: Poly2D,
    general_coeffs: [f64; 5],
    mut steps: Vec<LinearStep>,
) -> Result<ConicAnalysis, MathError> {
    let two = RBig::from(IBig::from(2));
    if p.xx != RBig::ONE {
        let div_a = p.xx.clone();
        p = p.scale(&(RBig::ONE / &div_a));
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            format!(
                "Karena koefisien $x^2$ dan $y^2$ sama (${}$), bagi kedua ruas dengan ${}$:",
                rbig_to_latex(&div_a),
                rbig_to_latex(&div_a)
            ),
            fmt_general_poly_latex(&p),
            "0",
            Vec::new(),
        ));
    }

    let h = -&p.x / &two;
    let k = -&p.y / &two;
    let r_sq = &h * &h + &k * &k - &p.c;

    let lhs_group = format!(
        "{} + {}",
        fmt_quad_group(&RBig::ONE, "x", &p.x),
        fmt_quad_group(&RBig::ONE, "y", &p.y)
    );
    steps.push(make_step(
        LinearStepKind::MoveVariableTerm,
        "Kelompokkan suku $x$ dan suku $y$, lalu pindahkan konstanta ke ruas kanan:",
        lhs_group,
        rbig_to_latex(&(-&p.c)),
        Vec::new(),
    ));

    let subs = build_completing_square_sub_steps(&RBig::ONE, &p.x, &RBig::ONE, &p.y, &p.c);
    let lhs_std = format!("{} + {}", fmt_shifted_sq("x", &h), fmt_shifted_sq("y", &k));
    let rhs_std = rbig_to_latex(&r_sq);
    let standard_latex = format!("{lhs_std} = {rhs_std}");

    steps.push(make_step(
        LinearStepKind::CombineLikeTerms,
        "Lengkapi kuadrat sempurna pada kedua variabel untuk mendapatkan bentuk baku lingkaran:",
        lhs_std,
        rhs_std,
        subs,
    ));

    let center = (rbig_to_f64(&h), rbig_to_f64(&k));
    let center_tex = format!(r"\left({}, {}\right)", rbig_to_latex(&h), rbig_to_latex(&k));

    if rbig_is_pos(&r_sq) {
        let r_exact = exact_sqrt_positive(&r_sq);
        let r_f64 = r_exact.to_f64();
        let r_tex = r_exact.to_latex();
        let prop_latex = format!(r"\text{{Pusat }} {center_tex},\; r = {r_tex}");
        steps.push(make_step(
            LinearStepKind::Conclude,
            format!(
                "Ini adalah lingkaran dengan pusat ${center_tex}$ dan jari-jari $r = \\sqrt{{{}}} = {r_tex}$:",
                rbig_to_latex(&r_sq)
            ),
            standard_latex.clone(),
            prop_latex.clone(),
            Vec::new(),
        ));
        Ok(ConicAnalysis {
            kind: ConicKind::Circle,
            method_title: "Analisis Irisan Kerucut (Lingkaran)".into(),
            standard_latex: standard_latex.clone(),
            summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
            display_summary: format!(
                "Lingkaran: pusat ({}, {}), r = {}",
                ExactValue::Rational(h),
                ExactValue::Rational(k),
                r_exact
            ),
            steps,
            general_coeffs,
            center,
            radius: Some(r_f64),
            semi_major: Some(r_f64),
            semi_minor: Some(r_f64),
            focal_dist: Some(0.0),
            vertices: vec![
                (center.0 + r_f64, center.1),
                (center.0 - r_f64, center.1),
                (center.0, center.1 + r_f64),
                (center.0, center.1 - r_f64),
            ],
            foci: vec![center],
            directrix: None,
            asymptote_slope: None,
            horizontal_axis: true,
        })
    } else if r_sq.is_zero() {
        let prop_latex = format!(r"\text{{Titik tunggal }} {center_tex}");
        steps.push(make_step(
            LinearStepKind::Conclude,
            format!(
                "Karena $r^2 = 0$, persamaan ini menyusut menjadi satu titik tunggal di ${center_tex}$:"
            ),
            standard_latex.clone(),
            prop_latex.clone(),
            Vec::new(),
        ));
        Ok(ConicAnalysis {
            kind: ConicKind::DegeneratePoint,
            method_title: "Analisis Irisan Kerucut (Titik Degenerat)".into(),
            standard_latex: standard_latex.clone(),
            summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
            display_summary: format!("Titik tunggal ({}, {})", ExactValue::Rational(h), ExactValue::Rational(k)),
            steps,
            general_coeffs,
            center,
            radius: Some(0.0),
            semi_major: None,
            semi_minor: None,
            focal_dist: None,
            vertices: vec![center],
            foci: vec![],
            directrix: None,
            asymptote_slope: None,
            horizontal_axis: true,
        })
    } else {
        let prop_latex = r"\text{Himpunan kosong di } \mathbb{R}".to_string();
        steps.push(make_step(
            LinearStepKind::Conclude,
            format!(
                "Ruas kanan bernilai negatif ($r^2 = {} < 0$), sehingga tidak ada titik real yang memenuhi persamaan ini:",
                rbig_to_latex(&r_sq)
            ),
            standard_latex.clone(),
            prop_latex.clone(),
            Vec::new(),
        ));
        Ok(ConicAnalysis {
            kind: ConicKind::EmptyReal,
            method_title: "Analisis Irisan Kerucut (Kosong di Real)".into(),
            standard_latex: standard_latex.clone(),
            summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
            display_summary: "Tidak ada kurva real (r^2 < 0)".into(),
            steps,
            general_coeffs,
            center,
            radius: None,
            semi_major: None,
            semi_minor: None,
            focal_dist: None,
            vertices: vec![],
            foci: vec![],
            directrix: None,
            asymptote_slope: None,
            horizontal_axis: true,
        })
    }
}

pub(super) fn solve_ellipse(
    p: Poly2D,
    general_coeffs: [f64; 5],
    mut steps: Vec<LinearStep>,
) -> Result<ConicAnalysis, MathError> {
    let two = RBig::from(IBig::from(2));
    let h = -&p.x / (&two * &p.xx);
    let k = -&p.y / (&two * &p.yy);
    let rhs = &p.xx * &h * &h + &p.yy * &k * &k - &p.c;

    let lhs_group = format!(
        "{} + {}",
        fmt_quad_group(&p.xx, "x", &(&p.x / &p.xx)),
        fmt_quad_group(&p.yy, "y", &(&p.y / &p.yy))
    );
    steps.push(make_step(
        LinearStepKind::MoveVariableTerm,
        "Koefisien $x^2$ dan $y^2$ sama tanda namun berbeda nilai, jadi kurva ini berbentuk elips. Kelompokkan suku $x$ dan $y$:",
        lhs_group,
        rbig_to_latex(&(-&p.c)),
        Vec::new(),
    ));

    let subs = build_completing_square_sub_steps(&p.xx, &p.x, &p.yy, &p.y, &p.c);
    let completed_lhs = format!(
        "{}{} + {}{}",
        if p.xx == RBig::ONE { String::new() } else { rbig_to_latex(&p.xx) },
        fmt_shifted_sq("x", &h),
        if p.yy == RBig::ONE { String::new() } else { rbig_to_latex(&p.yy) },
        fmt_shifted_sq("y", &k)
    );
    steps.push(make_step(
        LinearStepKind::CombineLikeTerms,
        "Lengkapi kuadrat sempurna pada suku $x$ dan $y$:",
        completed_lhs.clone(),
        rbig_to_latex(&rhs),
        subs,
    ));

    let center = (rbig_to_f64(&h), rbig_to_f64(&k));
    let center_tex = format!(r"\left({}, {}\right)", rbig_to_latex(&h), rbig_to_latex(&k));

    if !rbig_is_pos(&rhs) {
        let kind = if rhs.is_zero() {
            ConicKind::DegeneratePoint
        } else {
            ConicKind::EmptyReal
        };
        let std_tex = format!("{completed_lhs} = {}", rbig_to_latex(&rhs));
        let desc = if rhs.is_zero() {
            format!("Ruas kanan bernilai $0$, sehingga elips menyusut menjadi titik tunggal ${center_tex}$:")
        } else {
            format!("Ruas kanan bernilai negatif (${}$), sehingga tidak ada kurva elips real:", rbig_to_latex(&rhs))
        };
        steps.push(make_step(
            LinearStepKind::Conclude,
            desc,
            std_tex.clone(),
            if rhs.is_zero() {
                format!(r"\text{{Titik tunggal }} {center_tex}")
            } else {
                r"\text{Himpunan kosong di } \mathbb{R}".into()
            },
            Vec::new(),
        ));
        return Ok(ConicAnalysis {
            kind,
            method_title: format!("Analisis Irisan Kerucut ({})", kind.label_id()),
            standard_latex: std_tex.clone(),
            summary_latex: std_tex,
            display_summary: kind.label_id().into(),
            steps,
            general_coeffs,
            center,
            radius: None,
            semi_major: None,
            semi_minor: None,
            focal_dist: None,
            vertices: if rhs.is_zero() { vec![center] } else { vec![] },
            foci: vec![],
            directrix: None,
            asymptote_slope: None,
            horizontal_axis: true,
        });
    }

    let px = &rhs / &p.xx;
    let py = &rhs / &p.yy;
    let lhs_std = format!(
        "{} + {}",
        fmt_conic_term("x", &h, &px),
        fmt_conic_term("y", &k, &py)
    );
    let standard_latex = format!("{lhs_std} = 1");

    if rhs != RBig::ONE {
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            format!(
                "Bagi kedua ruas dengan ${}$ supaya ruas kanan menjadi $1$:",
                rbig_to_latex(&rhs)
            ),
            lhs_std.clone(),
            "1",
            Vec::new(),
        ));
    }

    let horizontal = px > py;
    let (a_sq, b_sq) = if horizontal { (&px, &py) } else { (&py, &px) };
    let c_sq = a_sq - b_sq;
    let a_val = exact_sqrt_positive(a_sq);
    let b_val = exact_sqrt_positive(b_sq);
    let c_val = exact_sqrt_positive(&c_sq);
    let ecc = exact_div_positive_sqrt(&c_sq, a_sq);

    let a_f = a_val.to_f64();
    let b_f = b_val.to_f64();
    let c_f = c_val.to_f64();

    let vertices = if horizontal {
        vec![(center.0 - a_f, center.1), (center.0 + a_f, center.1)]
    } else {
        vec![(center.0, center.1 - a_f), (center.0, center.1 + a_f)]
    };
    let foci = if horizontal {
        vec![(center.0 - c_f, center.1), (center.0 + c_f, center.1)]
    } else {
        vec![(center.0, center.1 - c_f), (center.0, center.1 + c_f)]
    };

    let v_tex = fmt_pm_pair(&h, &k, &a_val, horizontal);
    let f_tex = fmt_pm_pair(&h, &k, &c_val, horizontal);

    let prop_subs = vec![
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Hitung jarak fokus $c$ dari $c^2 = a^2 - b^2$:",
            format!(r"c = \sqrt{{{} - {}}}", rbig_to_latex(a_sq), rbig_to_latex(b_sq)),
            c_val.to_latex(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Hitung eksentrisitas $e = \\frac{c}{a}$:",
            format!(r"e = \frac{{{}}}{{{}}}", c_val.to_latex(), a_val.to_latex()),
            ecc.to_latex(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Tentukan koordinat titik puncak utama dari pusat sejauh $\\pm a$:",
            r"\text{Puncak}",
            v_tex.clone(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Tentukan koordinat fokus dari pusat sejauh $\\pm c$:",
            r"\text{Fokus}",
            f_tex.clone(),
            Vec::new(),
        ),
    ];

    let axis_note = if horizontal { "horizontal (sejajar sumbu $x$)" } else { "vertikal (sejajar sumbu $y$)" };
    let prop_latex = format!(
        r"\text{{Pusat }} {center_tex},\; a = {},\; b = {},\; c = {},\; e = {}",
        a_val.to_latex(),
        b_val.to_latex(),
        c_val.to_latex(),
        ecc.to_latex()
    );
    steps.push(make_step(
        LinearStepKind::Conclude,
        format!(
            "Elips berpusat di ${center_tex}$ dengan sumbu mayor {axis_note}, titik puncak ${v_tex}$, dan fokus ${f_tex}$:"
        ),
        standard_latex.clone(),
        prop_latex.clone(),
        prop_subs,
    ));

    Ok(ConicAnalysis {
        kind: ConicKind::Ellipse,
        method_title: "Analisis Irisan Kerucut (Elips)".into(),
        standard_latex: standard_latex.clone(),
        summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
        display_summary: format!(
            "Elips: pusat ({}, {}), a = {}, b = {}, c = {}",
            ExactValue::Rational(h),
            ExactValue::Rational(k),
            a_val,
            b_val,
            c_val
        ),
        steps,
        general_coeffs,
        center,
        radius: None,
        semi_major: Some(a_f),
        semi_minor: Some(b_f),
        focal_dist: Some(c_f),
        vertices,
        foci,
        directrix: None,
        asymptote_slope: None,
        horizontal_axis: horizontal,
    })
}

pub(super) fn solve_hyperbola(
    p: Poly2D,
    general_coeffs: [f64; 5],
    mut steps: Vec<LinearStep>,
) -> Result<ConicAnalysis, MathError> {
    let two = RBig::from(IBig::from(2));
    let h = -&p.x / (&two * &p.xx);
    let k = -&p.y / (&two * &p.yy);
    let rhs = &p.xx * &h * &h + &p.yy * &k * &k - &p.c;

    let lhs_group = format!(
        "{} + {}",
        fmt_quad_group(&p.xx, "x", &(&p.x / &p.xx)),
        fmt_quad_group(&p.yy, "y", &(&p.y / &p.yy))
    );
    steps.push(make_step(
        LinearStepKind::MoveVariableTerm,
        "Koefisien $x^2$ dan $y^2$ berlawanan tanda, jadi kurva ini berbentuk hiperbola. Kelompokkan suku $x$ dan $y$:",
        lhs_group,
        rbig_to_latex(&(-&p.c)),
        Vec::new(),
    ));

    let subs = build_completing_square_sub_steps(&p.xx, &p.x, &p.yy, &p.y, &p.c);
    let completed_lhs = format!(
        "{}{} {} {}{}",
        if p.xx == RBig::ONE {
            String::new()
        } else if p.xx == -RBig::ONE {
            "-".to_string()
        } else {
            rbig_to_latex(&p.xx)
        },
        fmt_shifted_sq("x", &h),
        if rbig_is_neg(&p.yy) { "-" } else { "+" },
        {
            let ay = rbig_abs(&p.yy);
            if ay == RBig::ONE { String::new() } else { rbig_to_latex(&ay) }
        },
        fmt_shifted_sq("y", &k)
    );
    steps.push(make_step(
        LinearStepKind::CombineLikeTerms,
        "Lengkapi kuadrat sempurna pada suku $x$ dan $y$:",
        completed_lhs.clone(),
        rbig_to_latex(&rhs),
        subs,
    ));

    let center = (rbig_to_f64(&h), rbig_to_f64(&k));
    let center_tex = format!(r"\left({}, {}\right)", rbig_to_latex(&h), rbig_to_latex(&k));

    if rhs.is_zero() {
        let slope_sq = rbig_abs(&(&p.xx / &p.yy));
        let slope = exact_sqrt_positive(&slope_sq);
        let asym_tex = format!(
            r"{} = \pm {}{}",
            fmt_shifted_var("y", &k, false),
            slope.to_latex(),
            fmt_shifted_var("x", &h, true)
        );
        steps.push(make_step(
            LinearStepKind::Conclude,
            "Karena ruas kanan bernilai $0$, hiperbola ini menjadi sepasang garis lurus yang berpotongan di pusat:",
            format!("{completed_lhs} = 0"),
            asym_tex.clone(),
            Vec::new(),
        ));
        return Ok(ConicAnalysis {
            kind: ConicKind::DegenerateLines,
            method_title: "Analisis Irisan Kerucut (Dua Garis Degenerat)".into(),
            standard_latex: format!("{completed_lhs} = 0"),
            summary_latex: asym_tex,
            display_summary: "Dua garis berpotongan (hiperbola degenerat)".into(),
            steps,
            general_coeffs,
            center,
            radius: None,
            semi_major: None,
            semi_minor: None,
            focal_dist: None,
            vertices: vec![center],
            foci: vec![],
            directrix: None,
            asymptote_slope: Some(slope.to_f64()),
            horizontal_axis: true,
        });
    }

    let ux = &p.xx / &rhs;
    let horizontal = rbig_is_pos(&ux);
    let (a_sq, b_sq, lhs_std) = if horizontal {
        let a2 = &rhs / &p.xx;
        let b2 = -&rhs / &p.yy;
        let lhs = format!(
            "{} - {}",
            fmt_conic_term("x", &h, &a2),
            fmt_conic_term("y", &k, &b2)
        );
        (a2, b2, lhs)
    } else {
        let a2 = &rhs / &p.yy;
        let b2 = -&rhs / &p.xx;
        let lhs = format!(
            "{} - {}",
            fmt_conic_term("y", &k, &a2),
            fmt_conic_term("x", &h, &b2)
        );
        (a2, b2, lhs)
    };
    let standard_latex = format!("{lhs_std} = 1");

    if rhs != RBig::ONE {
        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            format!(
                "Bagi kedua ruas dengan ${}$ agar ruas kanan menjadi $1$:",
                rbig_to_latex(&rhs)
            ),
            lhs_std.clone(),
            "1",
            Vec::new(),
        ));
    }

    let c_sq = &a_sq + &b_sq;
    let a_val = exact_sqrt_positive(&a_sq);
    let b_val = exact_sqrt_positive(&b_sq);
    let c_val = exact_sqrt_positive(&c_sq);
    let ecc = exact_div_positive_sqrt(&c_sq, &a_sq);
    let slope_sq = if horizontal { &b_sq / &a_sq } else { &a_sq / &b_sq };
    let slope_val = exact_sqrt_positive(&slope_sq);

    let a_f = a_val.to_f64();
    let b_f = b_val.to_f64();
    let c_f = c_val.to_f64();

    let vertices = if horizontal {
        vec![(center.0 - a_f, center.1), (center.0 + a_f, center.1)]
    } else {
        vec![(center.0, center.1 - a_f), (center.0, center.1 + a_f)]
    };
    let foci = if horizontal {
        vec![(center.0 - c_f, center.1), (center.0 + c_f, center.1)]
    } else {
        vec![(center.0, center.1 - c_f), (center.0, center.1 + c_f)]
    };

    let v_tex = fmt_pm_pair(&h, &k, &a_val, horizontal);
    let f_tex = fmt_pm_pair(&h, &k, &c_val, horizontal);
    let slope_coeff = if slope_val == ExactValue::from_int(1) {
        String::new()
    } else {
        slope_val.to_latex()
    };
    let asym_tex = format!(
        r"{} = \pm {}{}",
        fmt_shifted_var("y", &k, false),
        slope_coeff,
        fmt_shifted_var("x", &h, !h.is_zero())
    );

    let prop_subs = vec![
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Hitung jarak fokus $c$ dari $c^2 = a^2 + b^2$:",
            format!(r"c = \sqrt{{{} + {}}}", rbig_to_latex(&a_sq), rbig_to_latex(&b_sq)),
            c_val.to_latex(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Hitung eksentrisitas $e = \\frac{c}{a}$:",
            format!(r"e = \frac{{{}}}{{{}}}", c_val.to_latex(), a_val.to_latex()),
            ecc.to_latex(),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Koordinat titik puncak dan fokus dari pusat:",
            r"\text{Puncak / Fokus}",
            format!(r"{v_tex} \;\mid\; {f_tex}"),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Tentukan dua garis asimtot dengan menyamakan ruas kanan ke $0$:",
            r"\text{Asimtot}",
            asym_tex.clone(),
            Vec::new(),
        ),
    ];

    let axis_note = if horizontal { "horizontal (membuka kiri-kanan)" } else { "vertikal (membuka atas-bawah)" };
    let prop_latex = format!(
        r"\text{{Pusat }} {center_tex},\; a = {},\; b = {},\; c = {},\; \text{{asimtot }} {asym_tex}",
        a_val.to_latex(),
        b_val.to_latex(),
        c_val.to_latex()
    );
    steps.push(make_step(
        LinearStepKind::Conclude,
        format!(
            "Hiperbola berpusat di ${center_tex}$ dengan sumbu utama {axis_note}, puncak ${v_tex}$, fokus ${f_tex}$, dan eksentrisitas $e = {}$:",
            ecc.to_latex()
        ),
        standard_latex.clone(),
        prop_latex.clone(),
        prop_subs,
    ));

    Ok(ConicAnalysis {
        kind: ConicKind::Hyperbola,
        method_title: "Analisis Irisan Kerucut (Hiperbola)".into(),
        standard_latex: standard_latex.clone(),
        summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
        display_summary: format!(
            "Hiperbola: pusat ({}, {}), a = {}, b = {}, c = {}",
            ExactValue::Rational(h),
            ExactValue::Rational(k),
            a_val,
            b_val,
            c_val
        ),
        steps,
        general_coeffs,
        center,
        radius: None,
        semi_major: Some(a_f),
        semi_minor: Some(b_f),
        focal_dist: Some(c_f),
        vertices,
        foci,
        directrix: None,
        asymptote_slope: Some(slope_val.to_f64()),
        horizontal_axis: horizontal,
    })
}

pub(super) fn solve_parabola(
    p: Poly2D,
    general_coeffs: [f64; 5],
    mut steps: Vec<LinearStep>,
) -> Result<ConicAnalysis, MathError> {
    let two = RBig::from(IBig::from(2));
    let four = RBig::from(IBig::from(4));

    // Horizontal parabola: C y^2 + D x + E y + F = 0 -> (y - k)^2 = 4p(x - h)
    if p.xx.is_zero() {
        let c = p.yy.clone();
        let d = p.x.clone();
        let e = p.y.clone();
        let f = p.c.clone();

        let e1 = &e / &c;
        let rhs_x = -&d / &c;
        let rhs_c = -&f / &c;

        let k = -&e1 / &two;
        let four_p = rhs_x.clone();
        let p_val = &four_p / &four;
        let rhs_after_sq = &rhs_c + &k * &k;
        let h = -&rhs_after_sq / &four_p;

        let subs = build_completing_square_sub_steps(&RBig::ZERO, &RBig::ZERO, &RBig::ONE, &e1, &RBig::ZERO);
        let lhs_std = fmt_shifted_sq("y", &k);
        let rhs_std = if four_p == RBig::ONE {
            fmt_shifted_var("x", &h, false)
        } else if four_p == -RBig::ONE {
            format!("-{}", fmt_shifted_var("x", &h, !h.is_zero()))
        } else {
            format!("{}{}", rbig_to_latex(&four_p), fmt_shifted_var("x", &h, !h.is_zero()))
        };
        let standard_latex = format!("{lhs_std} = {rhs_std}");

        steps.push(make_step(
            LinearStepKind::MoveVariableTerm,
            "Hanya variabel $y$ yang berpangkat dua, jadi ini adalah parabola bersumbu horizontal. Pisahkan suku $y$ di ruas kiri dan $x$ di ruas kanan:",
            fmt_quad_group(&RBig::ONE, "y", &e1),
            format!(
                "{}x{}",
                if rhs_x == RBig::ONE {
                    String::new()
                } else if rhs_x == -RBig::ONE {
                    "-".to_string()
                } else {
                    rbig_to_latex(&rhs_x)
                },
                if rhs_c.is_zero() {
                    String::new()
                } else if rbig_is_neg(&rhs_c) {
                    format!(" - {}", rbig_to_latex(&(-&rhs_c)))
                } else {
                    format!(" + {}", rbig_to_latex(&rhs_c))
                }
            ),
            Vec::new(),
        ));

        steps.push(make_step(
            LinearStepKind::CombineLikeTerms,
            "Lengkapi kuadrat sempurna pada $y$ lalu faktorkan ruas kanan ke bentuk $(y - k)^2 = 4p(x - h)$:",
            lhs_std.clone(),
            rhs_std.clone(),
            subs,
        ));

        let focus_x = &h + &p_val;
        let dir_x = &h - &p_val;
        let vertex = (rbig_to_f64(&h), rbig_to_f64(&k));
        let focus = (rbig_to_f64(&focus_x), rbig_to_f64(&k));

        let prop_subs = vec![
            make_step(
                LinearStepKind::CombineLikeTerms,
                "Dari $4p = \\text{koefisien ruas kanan}$, hitung nilai $p$:",
                format!(r"p = \frac{{{}}}{{4}}", rbig_to_latex(&four_p)),
                rbig_to_latex(&p_val),
                Vec::new(),
            ),
            make_step(
                LinearStepKind::CombineLikeTerms,
                "Koordinat fokus $(h + p, k)$:",
                format!(r"\left({} + {}, {}\right)", rbig_to_latex(&h), rbig_to_latex(&p_val), rbig_to_latex(&k)),
                format!(r"\left({}, {}\right)", rbig_to_latex(&focus_x), rbig_to_latex(&k)),
                Vec::new(),
            ),
            make_step(
                LinearStepKind::CombineLikeTerms,
                "Persamaan garis direktriks $x = h - p$:",
                format!(r"x = {} - {}", rbig_to_latex(&h), rbig_to_latex(&p_val)),
                format!("x = {}", rbig_to_latex(&dir_x)),
                Vec::new(),
            ),
        ];

        let open_dir = if rbig_is_pos(&p_val) { "ke kanan" } else { "ke kiri" };
        let prop_latex = format!(
            r"\text{{Puncak }} \left({}, {}\right),\; F\left({}, {}\right),\; \text{{direktriks }} x = {}",
            rbig_to_latex(&h),
            rbig_to_latex(&k),
            rbig_to_latex(&focus_x),
            rbig_to_latex(&k),
            rbig_to_latex(&dir_x)
        );
        steps.push(make_step(
            LinearStepKind::Conclude,
            format!(
                "Parabola membuka {open_dir} dengan puncak $\\left({}, {}\\right)$, $p = {}$, sumbu simetri $y = {}$:",
                rbig_to_latex(&h),
                rbig_to_latex(&k),
                rbig_to_latex(&p_val),
                rbig_to_latex(&k)
            ),
            standard_latex.clone(),
            prop_latex.clone(),
            prop_subs,
        ));

        return Ok(ConicAnalysis {
            kind: ConicKind::Parabola,
            method_title: "Analisis Irisan Kerucut (Parabola)".into(),
            standard_latex: standard_latex.clone(),
            summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
            display_summary: format!(
                "Parabola: puncak ({}, {}), fokus ({}, {}), direktriks x = {}",
                ExactValue::Rational(h),
                ExactValue::Rational(k.clone()),
                ExactValue::Rational(focus_x),
                ExactValue::Rational(k),
                ExactValue::Rational(dir_x.clone())
            ),
            steps,
            general_coeffs,
            center: vertex,
            radius: None,
            semi_major: None,
            semi_minor: None,
            focal_dist: Some(rbig_to_f64(&p_val).abs()),
            vertices: vec![vertex],
            foci: vec![focus],
            directrix: Some(('x', rbig_to_f64(&dir_x))),
            asymptote_slope: None,
            horizontal_axis: true,
        });
    }

    // Vertical parabola: A x^2 + D x + E y + F = 0 -> (x - h)^2 = 4p(y - k)
    let a = p.xx.clone();
    let d = p.x.clone();
    let e = p.y.clone();
    let f = p.c.clone();

    let d1 = &d / &a;
    let rhs_y = -&e / &a;
    let rhs_c = -&f / &a;

    let h = -&d1 / &two;
    let four_p = rhs_y.clone();
    let p_val = &four_p / &four;
    let rhs_after_sq = &rhs_c + &h * &h;
    let k = -&rhs_after_sq / &four_p;

    let subs = build_completing_square_sub_steps(&RBig::ONE, &d1, &RBig::ZERO, &RBig::ZERO, &RBig::ZERO);
    let lhs_std = fmt_shifted_sq("x", &h);
    let rhs_std = if four_p == RBig::ONE {
        fmt_shifted_var("y", &k, false)
    } else if four_p == -RBig::ONE {
        format!("-{}", fmt_shifted_var("y", &k, !k.is_zero()))
    } else {
        format!("{}{}", rbig_to_latex(&four_p), fmt_shifted_var("y", &k, !k.is_zero()))
    };
    let standard_latex = format!("{lhs_std} = {rhs_std}");

    steps.push(make_step(
        LinearStepKind::MoveVariableTerm,
        "Hanya variabel $x$ yang berpangkat dua, jadi ini adalah parabola bersumbu vertikal. Pisahkan suku $x$ di ruas kiri dan $y$ di ruas kanan:",
        fmt_quad_group(&RBig::ONE, "x", &d1),
        format!(
            "{}y{}",
            if rhs_y == RBig::ONE {
                String::new()
            } else if rhs_y == -RBig::ONE {
                "-".to_string()
            } else {
                rbig_to_latex(&rhs_y)
            },
            if rhs_c.is_zero() {
                String::new()
            } else if rbig_is_neg(&rhs_c) {
                format!(" - {}", rbig_to_latex(&(-&rhs_c)))
            } else {
                format!(" + {}", rbig_to_latex(&rhs_c))
            }
        ),
        Vec::new(),
    ));

    steps.push(make_step(
        LinearStepKind::CombineLikeTerms,
        "Lengkapi kuadrat sempurna pada $x$ lalu faktorkan ruas kanan ke bentuk $(x - h)^2 = 4p(y - k)$:",
        lhs_std.clone(),
        rhs_std.clone(),
        subs,
    ));

    let focus_y = &k + &p_val;
    let dir_y = &k - &p_val;
    let vertex = (rbig_to_f64(&h), rbig_to_f64(&k));
    let focus = (rbig_to_f64(&h), rbig_to_f64(&focus_y));

    let prop_subs = vec![
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Dari $4p = \\text{koefisien ruas kanan}$, hitung nilai $p$:",
            format!(r"p = \frac{{{}}}{{4}}", rbig_to_latex(&four_p)),
            rbig_to_latex(&p_val),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Koordinat fokus $(h, k + p)$:",
            format!(r"\left({}, {} + {}\right)", rbig_to_latex(&h), rbig_to_latex(&k), rbig_to_latex(&p_val)),
            format!(r"\left({}, {}\right)", rbig_to_latex(&h), rbig_to_latex(&focus_y)),
            Vec::new(),
        ),
        make_step(
            LinearStepKind::CombineLikeTerms,
            "Persamaan garis direktriks $y = k - p$:",
            format!(r"y = {} - {}", rbig_to_latex(&k), rbig_to_latex(&p_val)),
            format!("y = {}", rbig_to_latex(&dir_y)),
            Vec::new(),
        ),
    ];

    let open_dir = if rbig_is_pos(&p_val) { "ke atas" } else { "ke bawah" };
    let prop_latex = format!(
        r"\text{{Puncak }} \left({}, {}\right),\; F\left({}, {}\right),\; \text{{direktriks }} y = {}",
        rbig_to_latex(&h),
        rbig_to_latex(&k),
        rbig_to_latex(&h),
        rbig_to_latex(&focus_y),
        rbig_to_latex(&dir_y)
    );
    steps.push(make_step(
        LinearStepKind::Conclude,
        format!(
            "Parabola membuka {open_dir} dengan puncak $\\left({}, {}\\right)$, $p = {}$, sumbu simetri $x = {}$:",
            rbig_to_latex(&h),
            rbig_to_latex(&k),
            rbig_to_latex(&p_val),
            rbig_to_latex(&h)
        ),
        standard_latex.clone(),
        prop_latex.clone(),
        prop_subs,
    ));

    Ok(ConicAnalysis {
        kind: ConicKind::Parabola,
        method_title: "Analisis Irisan Kerucut (Parabola)".into(),
        standard_latex: standard_latex.clone(),
        summary_latex: format!(r"{standard_latex}\;\; ({prop_latex})"),
        display_summary: format!(
            "Parabola: puncak ({}, {}), fokus ({}, {}), direktriks y = {}",
            ExactValue::Rational(h.clone()),
            ExactValue::Rational(k),
            ExactValue::Rational(h),
            ExactValue::Rational(focus_y),
            ExactValue::Rational(dir_y.clone())
        ),
        steps,
        general_coeffs,
        center: vertex,
        radius: None,
        semi_major: None,
        semi_minor: None,
        focal_dist: Some(rbig_to_f64(&p_val).abs()),
        vertices: vec![vertex],
        foci: vec![focus],
        directrix: Some(('y', rbig_to_f64(&dir_y))),
        asymptote_slope: None,
        horizontal_axis: false,
    })
}

