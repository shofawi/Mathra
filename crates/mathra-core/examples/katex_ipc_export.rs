//! Lightweight JSON exporter of live `mathra-core` solver outputs and Sektor Latihan payloads
//! for strict KaTeX rendering verification and `bridge.ts` IPC contract validation.

use std::collections::BTreeMap;

use mathra_core::{
    AngleUnit, Difficulty, EquationOutcome, ExactValue, LinearStep, LinearStepKind,
    MethodStepsOutput, QuestionMode, QuestionSource, available_methods, collect_domain_constraints,
    eval_str, evaluate_generated_answer, expr_str_to_latex, filter_roots_by_domain,
    generate_question, generate_steps_by_method, list_generator_topics, parse_expr,
    with_angle_unit,
};
use serde::Serialize;

#[derive(Serialize)]
struct SolverSample {
    expr: String,
    method_id: String,
    method_title: String,
    output: serde_json::Value,
}

#[derive(Serialize)]
struct ExportPayload {
    solver_samples: Vec<SolverSample>,
    topics: serde_json::Value,
    practice_questions: Vec<serde_json::Value>,
    practice_evaluations: Vec<serde_json::Value>,
}

fn main() {
    let env = BTreeMap::new();
    let corpus = [
        // Arithmetic, fractions, powers, Porogapit
        r"\frac{5}{6} + \frac{3}{4} + \frac{18}{24}",
        r"\frac{5}{6} + \frac{3}{4}",
        "8^9",
        "8^50",
        "18 / 24",
        "125 / 5",
        "23 * 14",
        // Linear, quadratic & degree 3-4 polynomial equations
        "2*x + 5 = 5*x - 4",
        "2*x^2 + 5*x + 2 = 0",
        "x^2 - 6*x + 2 = 0",
        "x^2 - 4*x + 4 = 0",
        "x^3 - 6*x^2 + 11*x - 6 = 0",
        "2*x^3 - 3*x^2 - 8*x - 3 = 0",
        "x^4 - 5*x^2 + 4 = 0",
        // Exponential, logarithmic, irrational & trigonometric periodic equations
        "2^(2*x - 1) = 32",
        "4^(x + 1) = 8^(x - 1)",
        "2^x = 5",
        "2^x = -4",
        "2^(2*x) - 5*2^x + 4 = 0",
        r"\log_{2}(x - 1) = 3",
        r"\log_{2}(x - 1) + \log_{2}(x + 1) = 3",
        r"\log_{3}(x + 2) - \log_{3}(x - 2) = 1",
        "sqrt(2*x + 3) = x",
        "sqrt(x + 2) = -3",
        "2*sin(x) - 1 = 0",
        "sqrt(2)*cos(2*x) - 1 = 0",
        "sin(x) = 2",
        // Systems (SPLDV & SPLTV)
        "2*x + 3*y = 12 ; x - y = 1",
        "x + y + z = 6 ; 2*x - y + z = 3 ; x + 2*y - z = 2",
        // Matrices & Linear Algebra (2x2, 3x3, det(), Eigen, LU, SVD, Gram-Schmidt)
        r"\begin{bmatrix} 4 & 7 \\ 2 & 6 \end{bmatrix}",
        r"\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix}",
        r"det(\begin{bmatrix} 2 & 1 & 3 \\ 4 & 2 & 1 \\ 1 & 3 & 2 \end{bmatrix})",
        r"\begin{bmatrix} 4 & 2 \\ 1 & 3 \end{bmatrix}",
        r"\begin{bmatrix} 0 & -1 \\ 1 & 0 \end{bmatrix}",
        r"\begin{bmatrix} 2 & 1 & 0 \\ 1 & 3 & 1 \\ 0 & 1 & 2 \end{bmatrix}",
        // Inequalities (linear, chained, quadratic, rational)
        "x^2 - 5*x + 6 <= 0",
        "x^2 - 4*x + 4 > 0",
        "x^2 + 2*x + 5 > 0",
        "2*x - 4 > 6",
        "1 < 2*x - 3 <= 7",
        "-5 <= -2*x + 1 < 9",
        r"\frac{x - 2}{x + 1} \le 0",
        r"\frac{x + 2}{x - 1} \ge 2",
        r"\frac{x^2 - 4}{x - 1} \le 0",
        // Calculus (Diff, Quotient, Stationary, Indef/Def/Sub/ByParts, Limits & Inf)
        r"\frac{d}{dx}(\frac{x^2 - 4}{x - 2})",
        r"\frac{d}{dx}(sin(2*x) + x^3)",
        "x^3 - 3*x^2 + 2",
        r"\int_{0}^{2} x*(1 + x^2)^3 dx",
        r"\int x*exp(3*x) dx",
        r"\int ln(2*x + 3) dx",
        r"\int \frac{6*x}{3*x^2 + 2} dx",
        r"\lim_{x \to 2} \frac{x^2 - 4}{x - 2}",
        r"\lim_{x \to \infty} \frac{3*x^2 + 1}{x^2 - 4}",
        // Numerical methods
        "y' = -y",
        "cos(x) = x",
        // Number theory, roots, exp/log laws, trig
        "egcd(240, 46)",
        "360",
        "sqrt(72)",
        "2^2 * 2^3",
        "log(4) + log(25)",
        "log_2(8)",
        r"\log_{3}(27)",
        "sin(30)",
        "sec(60)",
        "csc(30)",
        "cot(45)",
        r"\frac{d}{dx}(\log_{2}(3*x + 1))",
        r"\frac{d}{dx}(sec(2*x))",
        r"\frac{d}{dx}(csc(x))",
        r"\frac{d}{dx}(cot(x))",
        r"\sum_{i=1}^{5} i^2",
        "ncr(10, 3)",
        // Senior high (SMA)
        "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
        "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        "proglin(maks, 5x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
        "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
        "proglin(maks, x + y, x + y >= 6 ; x >= 0 ; y >= 0)",
        "proglin(maks, 3x + 4y, x + y <= 2 ; x + y >= 5)",
        "proglin(maks, 2x + 2y, x + y <= 8 ; x >= 0 ; y >= 0)",
        "proglin(maks, 3a + 5b, 2a + b <= 5 ; a + 2b <= 4 ; a >= 0 ; b >= 0)",
        "komposisi(2*x + 3, x^2 - 1)",
        "komposisi(4*x + 5, -2*x - 4)",
        "invers((2*x + 1)/(x - 3))",
        "kompleks((3 + 4*i)/(1 - 2*i))",
        "binomial(5, 2, 0.4)",
        "bayes(0.02, 0.95, 0.05)",
        // Human, SMP, SD & Radix methods
        "horner(x^3 - 2*x^2 + 3*x - 4, 2)",
        "(x + 2)^3",
        "|x - 3| < 5",
        "aritmetika(3, 4, 10)",
        "geometri(12, 1/2, inf)",
        "geometri(2, 3, inf)",
        "p AND q -> r",
        "himpunan(A={1,2,3}, B={2,3,4})",
        "translasi((2, 3), (4, -1))",
        "sudutlingkaran(pusat=80)",
        "senilai(3 -> 12000, 5 -> ?)",
        "jam(03:30)",
        "0b1010 + 0b0101",
        // v0.3.0 Tahap 3: Conic sections, partial derivatives & gradients
        "x^2 + y^2 - 4*x + 6*y - 12 = 0",
        "x^2 + y^2 = 0",
        "x^2 + y^2 = -9",
        "9*x^2 + 4*y^2 - 36*x + 8*y + 4 = 0",
        "x^2/9 + y^2/4 = 1",
        "x^2 - y^2 = 4",
        "4*(x - 1)^2 - 9*(y + 2)^2 = 36",
        "y^2 - 4*y - 8*x + 12 = 0",
        "x^2 - 6*x - 4*y + 5 = 0",
        r"\frac{\partial}{\partial x}(x^2*y + sin(x*y))",
        r"\frac{\partial}{\partial y}(x^2*y + y^3)",
        "partial(x^2*y + sin(x*y), x)",
        r"\nabla(x^2*y + y^3)",
        "grad(x^2 + y^2 + z^2)",
        // v0.3.0 Tahap 4: Partial fractions (distinct, repeated, improper, definite) & one-sided limits
        r"\int \frac{1}{x^2 - 1} dx",
        r"\int \frac{2*x + 3}{x^2 - x - 2} dx",
        r"\int \frac{3*x + 5}{(x + 1)^2} dx",
        r"\int \frac{x^2 + 1}{x^2 - 1} dx",
        r"\int_{2}^{4} \frac{1}{x^2 - 1} dx",
        r"\lim_{x \to 2^{+}} \frac{1}{x - 2}",
        r"\lim_{x \to 2^{-}} \frac{1}{x - 2}",
        r"\lim_{x \to 2^{-}} \frac{1}{(x - 2)^2}",
        r"\lim_{x \to 3^{+}} \frac{|x - 3|}{x - 3}",
        r"\lim_{x \to 3^{-}} \frac{|x - 3|}{x - 3}",
        r"\lim_{x \to 0^{+}} \sqrt{x}",
        r"\lim_{x \to 0^{+}} \ln(x)",
        // v0.3.1 Tahap 2A: Conditional `jika(...)` multi-branch & ellipsis series (`...`)
        "jika(x + 1/x = 4, x^2 + 1/x^2)",
        "jika(x - 1/x = 3, x^2 + 1/x^2)",
        "jika(x + 1/x = 3, x^4 + 1/x^4)",
        "jika(a + b = 7 ; a*b = 10, a^2 + b^2)",
        "jika(x^2 + 3*x = 5, 2*x^2 + 6*x - 1)",
        "jika(a/b = 2/3, (2*a + b)/(a - b))",
        "jika(x^2 + x^2 = 50 ; a^2 * x = 45, x - a)",
        "jika(m^2 = 64 ; m + m*n = 64, n^2)",
        "jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)",
        "jika(2*x - 1 = 5, 3*x^2 + 2*x)",
        "2018 + 2019 + 2020 + ... + 2048",
        "2 + 4 + 8 + ... + 1024",
        "1/(1*2) + 1/(2*3) + ... + 1/(99*100)",
        // v0.3.1 Tahap 2B: TIU/UTBK mental-math, algebraic & radical shortcuts
        "3^8 + 3^8 + 3^8",
        "2^200 + 2^200",
        "2^10 + 2^8",
        "15^2 - 14^2",
        "2026^2 - 2025^2",
        "2026 * 2024 - 2025^2",
        "47^2 + 2*47*3 + 3^2",
        "37 * 64 + 37 * 36",
        "68 * 11",
        "35^2",
        "43 * 47",
        "48 * 52",
        "97 * 96",
        "104 * 106",
        "47 * 99",
        "10000 - 3478",
        "84 * 25",
        "360 / 5",
        "37.5% * 64",
        "16% * 25",
        "sqrt(7 + 2*sqrt(10))",
        "sqrt(7 - sqrt(40))",
        "sqrt(6 + 2*sqrt(8))",
        "sqrt(2916)",
        "cbrt(17576)",
        // v0.3.2 Tahap 2: Proof identities (`buktikan(...)`) & Piecewise functions (`piecewise(...)`)
        "buktikan((x + 1)^2 - (x - 1)^2, 4*x)",
        "buktikan(sin(x)/(1 + cos(x)) + (1 + cos(x))/sin(x), 2*csc(x))",
        "buktikan(tan(x) + cot(x), sec(x)*csc(x))",
        "buktikan((x + 2)^2, x^2 + 4)",
        "buktikan(1/(sqrt(x) + 1), (sqrt(x) - 1)/(x - 1))",
        "buktikan(sin(3*x), 3*sin(x) - 4*sin(x)^3)",
        "piecewise(x^2 | x < 1 ; 2 - x | x >= 1)",
        "piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)",
        "piecewise(x + 1 | x != 1 ; 5 | x = 1, x = 1)",
        "piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1, x = 1)",
        "piecewise(x^2 | x < 0 ; x + 2 | x > 1, x = 0.5)",
        "piecewise(-1 | x < 0 ; x | 0 <= x < 2 ; 4 | lainnya, x = 1)",
        "root(3, 17576)",
        // v0.3.1 Hardening specimens (approx branch, non-real/frac reciprocal, edge shortcuts, ellipsis d=2 & decreasing)
        "jika(x^4 = 50 ; a^2 * x = 45, x - a)",
        "jika(x + 1/x = 1, x^2 + 1/x^2)",
        "jika(x + 1/x = 5/2, x^2 + 1/x^2)",
        "41 * 49",
        "10000 - 3470",
        // v0.3.2 Tahap 2C: Linear pedagogy & FTC priority + Gauss-Kronrod / audited sub-steps
        "8665 - 6954 = x",
        "2*(x + 3) + 4 = 18",
        "100 - 25 = 3*x + 15",
        r"\int_{-2}^{2} (9x^2 - 6x - 2) dx",
        r"\int_{-2}^2\left(9x^2-6x-2\right)\,dx",
        "10000 - 45",
        "104 * 96",
        "88 * 88",
        "997 * 1004",
        "99 * 11",
        "995 * 11",
        "14^2 - 15^2",
        "2025^2 - 2026 * 2024",
        "2^8 - 2^10",
        "2^200 + 2^198",
        "sqrt(2025)",
        "sqrt(1156)",
        "sqrt(1296)",
        "cbrt(-17576)",
        "1/(1*3) + 1/(3*5) + ... + 1/(99*101)",
        "100 + 98 + 96 + ... + 2",
    ];

    let mut solver_samples = Vec::new();
    for expr in corpus {
        let methods = available_methods(expr, &env);
        for m in methods {
            match generate_steps_by_method(expr, &m.id, &env) {
                Ok(out) => {
                    solver_samples.push(SolverSample {
                        expr: expr.to_string(),
                        method_id: m.id,
                        method_title: m.title,
                        output: serde_json::to_value(&out).expect("serialize MethodStepsOutput"),
                    });
                }
                Err(err) => {
                    eprintln!("WARN: method `{}` failed on `{expr}`: {err}", m.id);
                }
            }
        }
    }

    // Validate KaTeX strict rendering of v0.2.10 Tahap 2 primitives:
    // arbitrary-base logarithms, sec/csc/cot, DomainConstraint, and EquationOutcome::Periodic.
    let mut enabler_steps = Vec::new();
    for expr in [r"\log_{2}(8)", r"\log_{4}(8)", r"\log_{2}(\frac{1}{8})"] {
        let lhs_tex = expr_str_to_latex(expr);
        let rhs_tex = eval_str(expr).expect("eval log_base").to_latex();
        enabler_steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            format!("Evaluasi eksak ${lhs_tex} = {rhs_tex}$"),
            lhs_tex,
            rhs_tex,
        ));
    }
    with_angle_unit(AngleUnit::Deg, || {
        for expr in ["sec(60)", "sec(30)", "csc(30)", "cot(45)"] {
            let lhs_tex = expr_str_to_latex(expr);
            let rhs_tex = eval_str(expr).expect("eval trig").to_latex();
            enabler_steps.push(LinearStep::new(
                LinearStepKind::Conclude,
                format!("Evaluasi eksak sudut istimewa ${lhs_tex} = {rhs_tex}$"),
                lhs_tex,
                rhs_tex,
            ));
        }
    });
    let log_dom_ast = parse_expr(r"\log_{2}(x - 1)").expect("parse log domain");
    let log_dom_cs = collect_domain_constraints(&log_dom_ast, "x");
    let log_dom_res = filter_roots_by_domain(
        &[ExactValue::from_int(0), ExactValue::from_int(3)],
        &log_dom_cs,
        "x",
        &env,
    );
    for rej in &log_dom_res.rejected {
        enabler_steps.push(LinearStep::new(
            LinearStepKind::Conclude,
            rej.reason.clone(),
            rej.condition_latex.clone(),
            rej.condition_latex.clone(),
        ));
    }
    let periodic_deg = EquationOutcome::Periodic {
        variable: "x".into(),
        principal_roots: vec![ExactValue::from_int(30), ExactValue::from_int(150)],
        principal_latex: Vec::new(),
        period_latex: r"360^\circ".into(),
        angle_unit: AngleUnit::Deg,
        steps: Vec::new(),
    };
    let periodic_rad = EquationOutcome::Periodic {
        variable: "x".into(),
        principal_roots: Vec::new(),
        principal_latex: vec![r"\frac{\pi}{6}".into(), r"\frac{5\pi}{6}".into()],
        period_latex: r"2\pi".into(),
        angle_unit: AngleUnit::Rad,
        steps: Vec::new(),
    };
    enabler_steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Bentuk himpunan solusi periodik derajat",
        periodic_deg.to_latex(),
        periodic_deg.to_latex(),
    ));
    enabler_steps.push(LinearStep::new(
        LinearStepKind::Conclude,
        "Bentuk himpunan solusi periodik radian",
        periodic_rad.to_latex(),
        periodic_rad.to_latex(),
    ));
    solver_samples.push(SolverSample {
        expr: "v0.2.10-enablers".into(),
        method_id: "enabler_katex_check".into(),
        method_title: "v0.2.10 AST, DomainConstraint, Periodic".into(),
        output: serde_json::to_value(MethodStepsOutput::StepsList {
            method_title: "v0.2.10 Enablers".into(),
            summary_latex: periodic_deg.to_latex(),
            steps: enabler_steps,
        })
        .expect("serialize enabler check"),
    });

    let topics = list_generator_topics();
    let mut practice_questions = Vec::new();
    for topic in &topics {
        for diff in [Difficulty::Easy, Difficulty::Medium, Difficulty::Hard] {
            for seed in [42u64, 1337u64] {
                let q = generate_question(
                    &topic.topic_id,
                    diff,
                    QuestionMode::MultipleChoice,
                    seed,
                    4,
                )
                .unwrap_or_else(|e| panic!("generate {} failed: {e}", topic.topic_id));
                practice_questions.push(serde_json::to_value(&q).expect("serialize question"));
            }
        }
    }

    // Exercise all 4 AnswerStatus variants via evaluate_generated_answer
    let q_lin = generate_question("linear", Difficulty::Easy, QuestionMode::ExactInput, 42, 4)
        .expect("generate linear question");
    let src = QuestionSource::Procedural {
        topic_id: "linear".into(),
        difficulty: Difficulty::Easy,
        seed: q_lin.resolved_seed,
    };
    let correct_ans = q_lin.options[q_lin.correct_index].display_latex.clone();
    let distractor_ans = q_lin
        .options
        .iter()
        .enumerate()
        .find(|(i, _)| *i != q_lin.correct_index)
        .map(|(_, o)| o.display_latex.clone())
        .unwrap_or_else(|| "99999".into());

    let mut practice_evaluations = Vec::new();
    for input in [correct_ans, distractor_ans, "9876543".into(), "???bad".into()] {
        let ev = evaluate_generated_answer(&src, &input).expect("evaluate answer");
        practice_evaluations.push(serde_json::to_value(&ev).expect("serialize evaluation"));
    }

    let payload = ExportPayload {
        solver_samples,
        topics: serde_json::to_value(&topics).expect("serialize topics"),
        practice_questions,
        practice_evaluations,
    };
    println!("{}", serde_json::to_string(&payload).expect("json print"));
}
