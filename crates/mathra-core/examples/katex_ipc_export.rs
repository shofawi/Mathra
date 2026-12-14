//! Lightweight JSON exporter of live `mathra-core` solver outputs and Sektor Latihan payloads
//! for strict KaTeX rendering verification and `bridge.ts` IPC contract validation.

use std::collections::BTreeMap;

use mathra_core::{
    Difficulty, QuestionMode, QuestionSource, available_methods, evaluate_generated_answer,
    generate_question, generate_steps_by_method, list_generator_topics,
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
        "sin(30)",
        r"\sum_{i=1}^{5} i^2",
        "ncr(10, 3)",
        // Senior high (SMA)
        "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
        "komposisi(2*x + 3, x^2 - 1)",
        "invers((2*x + 1)/(x - 3))",
        "kompleks((3 + 4*i)/(1 - 2*i))",
        "binomial(5, 2, 0.4)",
        "bayes(0.02, 0.95, 0.05)",
        // Human, SMP, SD & Radix methods
        "horner(x^3 - 2*x^2 + 3*x - 4, 2)",
        "(x + 2)^3",
        "|x - 3| < 5",
        "aritmetika(3, 4, 10)",
        "p AND q -> r",
        "himpunan(A={1,2,3}, B={2,3,4})",
        "translasi((2, 3), (4, -1))",
        "sudutlingkaran(pusat=80)",
        "senilai(3 -> 12000, 5 -> ?)",
        "jam(03:30)",
        "0b1010 + 0b0101",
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
