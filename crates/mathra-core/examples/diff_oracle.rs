use std::collections::BTreeMap;
use std::io::{self, BufRead, Write};
use std::str::FromStr;

use dashu::integer::IBig;
use mathra_core::{
    ExactValue, Point2D, Slope, analyze_segment, eval_str, find_roots,
    generate_column_multiplication, generate_porogapit, parse_expr, polynomial_regression,
    summarize,
};
use serde::Deserialize;
use serde_json::{Value, json};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "snake_case")]
enum Request {
    Eval {
        expr: String,
    },
    Porogapit {
        dividend: String,
        divisor: String,
        decimals: usize,
    },
    Mul {
        a: String,
        b: String,
    },
    Segment {
        x1: String,
        y1: String,
        x2: String,
        y2: String,
    },
    Stats {
        data: Vec<f64>,
    },
    Polyfit {
        points: Vec<(f64, f64)>,
        degree: usize,
    },
    Roots {
        expr: String,
        x_min: f64,
        x_max: f64,
    },
}

fn handle(req: Request) -> Value {
    match req {
        Request::Eval { expr } => match eval_str(&expr) {
            Ok(v) => json!({
                "ok": true,
                "exact": v.is_exact(),
                "display": v.to_string(),
                "decimal": v.to_decimal().to_string(),
                "f64": v.to_f64(),
            }),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
        Request::Porogapit {
            dividend,
            divisor,
            decimals,
        } => {
            let Ok(a) = IBig::from_str(&dividend) else {
                return json!({ "ok": false, "error": "invalid dividend" });
            };
            let Ok(b) = IBig::from_str(&divisor) else {
                return json!({ "ok": false, "error": "invalid divisor" });
            };
            match generate_porogapit(&a, &b, decimals) {
                Ok(t) => json!({
                    "ok": true,
                    "is_negative": t.is_negative,
                    "integer_quotient": t.integer_quotient,
                    "decimal_digits": t.decimal_digits,
                    "repeating_start": t.repeating_start,
                    "remainder": t.remainder,
                    "formatted": t.formatted_quotient(),
                }),
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        Request::Mul { a, b } => {
            let (Ok(ia), Ok(ib)) = (IBig::from_str(&a), IBig::from_str(&b)) else {
                return json!({ "ok": false, "error": "invalid int" });
            };
            let t = generate_column_multiplication(&ia, &ib);
            json!({
                "ok": true,
                "final_product": t.final_product,
                "is_negative": t.is_negative,
            })
        }
        Request::Segment { x1, y1, x2, y2 } => {
            let p1 = (
                ExactValue::from_decimal_str(&x1),
                ExactValue::from_decimal_str(&y1),
                ExactValue::from_decimal_str(&x2),
                ExactValue::from_decimal_str(&y2),
            );
            let (Ok(x1), Ok(y1), Ok(x2), Ok(y2)) = p1 else {
                return json!({ "ok": false, "error": "invalid coord" });
            };
            match analyze_segment(&Point2D::new(x1, y1), &Point2D::new(x2, y2)) {
                Ok(s) => {
                    let slope_str = match s.slope {
                        Slope::Finite(m) => Some(m.to_string()),
                        Slope::Vertical => None,
                    };
                    json!({
                        "ok": true,
                        "dx": s.dx.to_string(),
                        "dy": s.dy.to_string(),
                        "distance_f64": s.distance_f64,
                        "distance_decimal": s.distance_exact.to_decimal().to_string(),
                        "slope": slope_str,
                        "mid_x": s.midpoint.x.to_string(),
                        "mid_y": s.midpoint.y.to_string(),
                        "angle_deg": s.angle_deg,
                    })
                }
                Err(e) => json!({ "ok": false, "error": e.to_string() }),
            }
        }
        Request::Stats { data } => match summarize(&data) {
            Ok(s) => json!({
                "ok": true,
                "mean": s.mean,
                "median": s.median,
                "q1": s.q1,
                "q3": s.q3,
                "iqr": s.iqr,
                "pop_var": s.population_variance,
                "sample_var": s.sample_variance,
            }),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
        Request::Polyfit { points, degree } => match polynomial_regression(&points, degree) {
            Ok(r) => json!({
                "ok": true,
                "coefficients": r.coefficients,
                "r_squared": r.r_squared,
                "rmse": r.rmse,
            }),
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
        Request::Roots { expr, x_min, x_max } => match parse_expr(&expr) {
            Ok(ast) => {
                let roots = find_roots(&ast, "x", &BTreeMap::new(), x_min, x_max, 512);
                json!({ "ok": true, "roots": roots })
            }
            Err(e) => json!({ "ok": false, "error": e.to_string() }),
        },
    }
}

fn main() {
    let stdin = io::stdin();
    let stdout = io::stdout();
    let mut out = io::BufWriter::new(stdout.lock());

    for line in stdin.lock().lines() {
        let Ok(line) = line else { break };
        if line.trim().is_empty() {
            continue;
        }
        let resp = match serde_json::from_str::<Request>(&line) {
            Ok(req) => handle(req),
            Err(e) => json!({ "ok": false, "error": format!("bad json: {e}") }),
        };
        let _ = writeln!(out, "{resp}");
    }
    let _ = out.flush();
}
