use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};

use crate::expr::{AngleUnit, BinaryOp, Expr, UnaryOp, current_angle_unit, parse_expr};

use super::Viewport;

/// Classification of a 2D graph expression entered into Studio Grafik.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GraphExprKind {
    Explicit,
    Implicit,
    Inequality2d,
}

/// Comparison operator for a 2D inequality `LHS - RHS <op> 0`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum InequalityOp {
    Lt,
    Le,
    Gt,
    Ge,
}

impl InequalityOp {
    /// Strict inequalities (`<`, `>`) draw dashed boundary contours.
    #[must_use]
    pub fn is_strict(self) -> bool {
        matches!(self, Self::Lt | Self::Gt)
    }

    /// Evaluates whether `val` satisfies `val <op> 0`.
    #[must_use]
    pub fn satisfies(self, val: f64) -> bool {
        if !val.is_finite() {
            return false;
        }
        match self {
            Self::Lt => val < 0.0,
            Self::Le => val <= 0.0,
            Self::Gt => val > 0.0,
            Self::Ge => val >= 0.0,
        }
    }
}

/// Parsed representation of a Studio Grafik expression.
#[derive(Debug, Clone)]
pub enum ParsedGraphExpr {
    /// Explicit 1D curve `y = rhs(x)` routed to the existing 1D adaptive sampler.
    Explicit { rhs: Expr },
    /// Implicit equation `f_xy(x, y) = 0`.
    Implicit { f_xy: Expr },
    /// 2D inequality `f_xy(x, y) <op> 0`.
    Inequality2d { f_xy: Expr, op: InequalityOp },
}

impl ParsedGraphExpr {
    #[must_use]
    pub fn kind(&self) -> GraphExprKind {
        match self {
            Self::Explicit { .. } => GraphExprKind::Explicit,
            Self::Implicit { .. } => GraphExprKind::Implicit,
            Self::Inequality2d { .. } => GraphExprKind::Inequality2d,
        }
    }
}

/// Configuration for 2D marching squares and inequality shading.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct ImplicitSamplingConfig {
    /// Horizontal grid subdivisions across viewport width (clamped to `[16, 256]`).
    pub resolution: usize,
    /// Upper cap on contour segments `[x1, y1, x2, y2]` (anti-OOM).
    pub max_segments: usize,
    /// Upper cap on merged horizontal shading rects `[x0, x1, y0, y1]` (anti-OOM).
    pub max_fill_rects: usize,
}

impl Default for ImplicitSamplingConfig {
    fn default() -> Self {
        Self {
            resolution: 112,
            max_segments: 16_384,
            max_fill_rects: 16_384,
        }
    }
}

/// Output of sampling an implicit curve or 2D inequality over a viewport.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct ImplicitGraphSample {
    pub kind: GraphExprKind,
    /// `true` for strict inequalities (`<`, `>`) -> dashed contour line.
    pub strict: bool,
    /// Flat contour line segments `[x1, y1, x2, y2, ...]`.
    pub segments: Vec<f32>,
    /// Merged horizontal shading blocks `[x_start, x_end, y_bottom, y_top, ...]`.
    pub fill_rects: Vec<f32>,
    /// Friendly Indonesian error message if expression cannot be parsed.
    pub error: Option<String>,
}

impl ImplicitGraphSample {
    fn error_sample(kind: GraphExprKind, msg: impl Into<String>) -> Self {
        Self {
            kind,
            strict: false,
            segments: Vec::new(),
            fill_rects: Vec::new(),
            error: Some(msg.into()),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum TopRelation {
    Eq,
    Lt,
    Le,
    Gt,
    Ge,
}

/// Normalizes TeX/Unicode comparison symbols into ASCII operators while preserving `\left` etc.
fn normalize_relation_tokens(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = String::with_capacity(input.len());
    let mut i = 0;
    while i < bytes.len() {
        let rest = &input[i..];
        if rest.starts_with('≤') {
            out.push_str("<=");
            i += '≤'.len_utf8();
        } else if rest.starts_with('≥') {
            out.push_str(">=");
            i += '≥'.len_utf8();
        } else if rest.starts_with(r"\leq")
            && !rest[4..].starts_with(|c: char| c.is_ascii_alphabetic())
        {
            out.push_str("<=");
            i += 4;
        } else if rest.starts_with(r"\geq")
            && !rest[4..].starts_with(|c: char| c.is_ascii_alphabetic())
        {
            out.push_str(">=");
            i += 4;
        } else if rest.starts_with(r"\le")
            && !rest[3..].starts_with(|c: char| c.is_ascii_alphabetic())
        {
            out.push_str("<=");
            i += 3;
        } else if rest.starts_with(r"\ge")
            && !rest[3..].starts_with(|c: char| c.is_ascii_alphabetic())
        {
            out.push_str(">=");
            i += 3;
        } else {
            let ch = rest.chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        }
    }
    out
}

/// Finds a single top-level relation (`<=`, `>=`, `<`, `>`, `=`) at delimiter depth 0.
fn split_top_level_relation(raw: &str) -> Result<Option<(String, TopRelation, String)>, String> {
    let norm = normalize_relation_tokens(raw.trim());
    let bytes = norm.as_bytes();
    let mut depth: i32 = 0;
    let mut found: Option<(usize, usize, TopRelation)> = None;
    let mut i = 0;

    while i < bytes.len() {
        match bytes[i] {
            b'(' | b'[' | b'{' => {
                depth += 1;
                i += 1;
            }
            b')' | b']' | b'}' => {
                depth = (depth - 1).max(0);
                i += 1;
            }
            b'<' | b'>' | b'=' if depth == 0 => {
                let (len, rel) = if bytes[i] == b'<' && i + 1 < bytes.len() && bytes[i + 1] == b'='
                {
                    (2, TopRelation::Le)
                } else if bytes[i] == b'>' && i + 1 < bytes.len() && bytes[i + 1] == b'=' {
                    (2, TopRelation::Ge)
                } else if bytes[i] == b'<' {
                    (1, TopRelation::Lt)
                } else if bytes[i] == b'>' {
                    (1, TopRelation::Gt)
                } else {
                    (1, TopRelation::Eq)
                };
                if found.is_some() {
                    return Err(
                        "Tulis satu tanda pembanding saja (=, <, <=, >, atau >=).".to_string()
                    );
                }
                found = Some((i, i + len, rel));
                i += len;
            }
            _ => i += 1,
        }
    }

    let Some((start, end, rel)) = found else {
        return Ok(None);
    };
    let lhs = norm[..start].trim().to_string();
    let rhs = norm[end..].trim().to_string();
    if lhs.is_empty() || rhs.is_empty() {
        return Err("Lengkapi ruas kiri dan kanan persamaan terlebih dahulu.".to_string());
    }
    Ok(Some((lhs, rel, rhs)))
}

/// Classifies a Studio Grafik expression into Explicit 1D, Implicit Equation, or 2D Inequality.
#[must_use]
pub fn classify_graph_expr(input: &str) -> GraphExprKind {
    match parse_graph_expr_2d(input) {
        Ok(parsed) => parsed.kind(),
        Err(_) => {
            // Best-effort lexical fallback for incomplete user input while typing.
            let norm = normalize_relation_tokens(input.trim());
            if norm.contains("<=")
                || norm.contains(">=")
                || norm.contains('<')
                || norm.contains('>')
            {
                GraphExprKind::Inequality2d
            } else if let Some((lhs, rhs)) = norm.split_once('=') {
                if lhs.trim() == "y" && !rhs.contains('y') {
                    GraphExprKind::Explicit
                } else {
                    GraphExprKind::Implicit
                }
            } else {
                GraphExprKind::Explicit
            }
        }
    }
}

/// Parses a Studio Grafik expression into Explicit 1D, Implicit `F(x, y) = 0`, or 2D Inequality.
pub fn parse_graph_expr_2d(input: &str) -> Result<ParsedGraphExpr, String> {
    let trimmed = input.trim();
    if trimmed.is_empty() {
        return Err("Rumus masih kosong.".to_string());
    }
    if trimmed.len() > 4_096 {
        return Err("Rumus terlalu panjang untuk digambar.".to_string());
    }
    if let Some((rhs, _domain)) = crate::piecewise::split_domain_restricted_graph_expr(trimmed) {
        return Ok(ParsedGraphExpr::Explicit { rhs });
    }

    match split_top_level_relation(trimmed)? {
        None => {
            let rhs = parse_expr(trimmed)
                .map_err(|_| "Rumus belum bisa dibaca. Periksa tanda kurung atau operatornya.".to_string())?;
            Ok(ParsedGraphExpr::Explicit { rhs })
        }
        Some((lhs_str, rel, rhs_str)) => {
            let lhs = parse_expr(&lhs_str)
                .map_err(|_| "Ruas kiri belum bisa dibaca. Periksa penulisannya.".to_string())?;
            let rhs = parse_expr(&rhs_str)
                .map_err(|_| "Ruas kanan belum bisa dibaca. Periksa penulisannya.".to_string())?;

            if rel == TopRelation::Eq {
                let lhs_is_y = matches!(&lhs, Expr::Var(name) if name == "y");
                if lhs_is_y && !rhs.referenced_vars().contains("y") {
                    return Ok(ParsedGraphExpr::Explicit { rhs });
                }
                let f_xy = Expr::Binary {
                    op: BinaryOp::Sub,
                    left: Box::new(lhs),
                    right: Box::new(rhs),
                };
                return Ok(ParsedGraphExpr::Implicit { f_xy });
            }

            let op = match rel {
                TopRelation::Lt => InequalityOp::Lt,
                TopRelation::Le => InequalityOp::Le,
                TopRelation::Gt => InequalityOp::Gt,
                TopRelation::Ge => InequalityOp::Ge,
                TopRelation::Eq => unreachable!(),
            };
            let f_xy = Expr::Binary {
                op: BinaryOp::Sub,
                left: Box::new(lhs),
                right: Box::new(rhs),
            };
            Ok(ParsedGraphExpr::Inequality2d { f_xy, op })
        }
    }
}

/// Extracts all free parameter names across explicit, implicit, and 2D inequality expressions,
/// strictly excluding `x`, `y`, and built-in math constants.
#[must_use]
pub fn extract_graph_parameters(expressions: &[String]) -> Vec<String> {
    let mut vars = BTreeSet::new();
    for src in expressions {
        let Ok(parsed) = parse_graph_expr_2d(src) else {
            continue;
        };
        let ast = match &parsed {
            ParsedGraphExpr::Explicit { rhs } => rhs,
            ParsedGraphExpr::Implicit { f_xy } | ParsedGraphExpr::Inequality2d { f_xy, .. } => f_xy,
        };
        for name in ast.referenced_vars() {
            if !matches!(
                name.as_str(),
                "x" | "y" | "pi" | "π" | "e" | "tau" | "inf" | "infinity"
            ) {
                vars.insert(name);
            }
        }
    }
    vars.into_iter().collect()
}

#[derive(Debug, Clone, Copy)]
enum UnaryFn {
    Sqrt,
    Abs,
    Sin,
    Cos,
    Tan,
    Sec,
    Csc,
    Cot,
    Asin,
    Acos,
    Atan,
    Ln,
    Log10,
    Exp,
    Floor,
    Ceil,
}

#[derive(Debug, Clone, Copy)]
enum Op2D {
    PushConst(f64),
    PushX,
    PushY,
    Neg,
    Add,
    Sub,
    Mul,
    Div,
    Pow,
    Call1(UnaryFn),
    LogBase,
}

enum Evaluator2D<'a> {
    Bytecode { ops: Vec<Op2D>, is_deg: bool },
    Fallback { expr: &'a Expr, env: &'a BTreeMap<String, f64> },
}

impl<'a> Evaluator2D<'a> {
    fn compile(expr: &'a Expr, env: &'a BTreeMap<String, f64>) -> Self {
        let mut ops = Vec::with_capacity(32);
        let is_deg = current_angle_unit() == AngleUnit::Deg;
        if compile_ops(expr, env, &mut ops, 0) {
            Self::Bytecode { ops, is_deg }
        } else {
            Self::Fallback { expr, env }
        }
    }

    #[inline]
    fn eval(&self, x: f64, y: f64) -> f64 {
        match self {
            Self::Bytecode { ops, is_deg } => eval_bytecode(ops, *is_deg, x, y),
            Self::Fallback { expr, env } => {
                let mut local = (*env).clone();
                local.insert("y".to_string(), y);
                expr.eval_f64("x", x, &local)
            }
        }
    }
}

fn compile_ops(
    expr: &Expr,
    env: &BTreeMap<String, f64>,
    ops: &mut Vec<Op2D>,
    depth: usize,
) -> bool {
    if depth > 14 || ops.len() > 256 {
        return false;
    }
    match expr {
        Expr::Literal(v) => {
            ops.push(Op2D::PushConst(v.to_f64()));
            true
        }
        Expr::Var(name) => {
            match name.as_str() {
                "x" => ops.push(Op2D::PushX),
                "y" => ops.push(Op2D::PushY),
                _ => {
                    let val = if let Some(&v) = env.get(name) {
                        v
                    } else {
                        match name.as_str() {
                            "pi" | "π" => std::f64::consts::PI,
                            "e" => std::f64::consts::E,
                            "tau" => std::f64::consts::TAU,
                            _ => f64::NAN,
                        }
                    };
                    ops.push(Op2D::PushConst(val));
                }
            }
            true
        }
        Expr::Unary { op, expr: inner } => {
            if !compile_ops(inner, env, ops, depth + 1) {
                return false;
            }
            if matches!(op, UnaryOp::Neg) {
                ops.push(Op2D::Neg);
            }
            true
        }
        Expr::Binary { op, left, right } => {
            if !compile_ops(left, env, ops, depth + 1) || !compile_ops(right, env, ops, depth + 1) {
                return false;
            }
            ops.push(match op {
                BinaryOp::Add => Op2D::Add,
                BinaryOp::Sub => Op2D::Sub,
                BinaryOp::Mul => Op2D::Mul,
                BinaryOp::Div => Op2D::Div,
                BinaryOp::Pow => Op2D::Pow,
            });
            true
        }
        Expr::Call { name, args } => {
            if name == "log_base" && args.len() == 2 {
                if !compile_ops(&args[0], env, ops, depth + 1)
                    || !compile_ops(&args[1], env, ops, depth + 1)
                {
                    return false;
                }
                ops.push(Op2D::LogBase);
                return true;
            }
            if args.len() != 1 {
                return false;
            }
            let f = match name.as_str() {
                "sqrt" => UnaryFn::Sqrt,
                "abs" => UnaryFn::Abs,
                "sin" => UnaryFn::Sin,
                "cos" => UnaryFn::Cos,
                "tan" => UnaryFn::Tan,
                "sec" => UnaryFn::Sec,
                "csc" => UnaryFn::Csc,
                "cot" => UnaryFn::Cot,
                "asin" => UnaryFn::Asin,
                "acos" => UnaryFn::Acos,
                "atan" => UnaryFn::Atan,
                "ln" => UnaryFn::Ln,
                "log" | "log10" => UnaryFn::Log10,
                "exp" => UnaryFn::Exp,
                "floor" => UnaryFn::Floor,
                "ceil" => UnaryFn::Ceil,
                _ => return false,
            };
            if !compile_ops(&args[0], env, ops, depth + 1) {
                return false;
            }
            ops.push(Op2D::Call1(f));
            true
        }
        Expr::Matrix(_) | Expr::Series { .. } => false,
    }
}

#[inline]
fn eval_bytecode(ops: &[Op2D], is_deg: bool, x: f64, y: f64) -> f64 {
    let mut stack = [0.0_f64; 16];
    let mut sp = 0usize;

    for &op in ops {
        match op {
            Op2D::PushConst(c) => {
                if sp >= stack.len() {
                    return f64::NAN;
                }
                stack[sp] = c;
                sp += 1;
            }
            Op2D::PushX => {
                if sp >= stack.len() {
                    return f64::NAN;
                }
                stack[sp] = x;
                sp += 1;
            }
            Op2D::PushY => {
                if sp >= stack.len() {
                    return f64::NAN;
                }
                stack[sp] = y;
                sp += 1;
            }
            Op2D::Neg => {
                if sp < 1 {
                    return f64::NAN;
                }
                stack[sp - 1] = -stack[sp - 1];
            }
            Op2D::Add => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                stack[sp - 1] += stack[sp];
            }
            Op2D::Sub => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                stack[sp - 1] -= stack[sp];
            }
            Op2D::Mul => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                stack[sp - 1] *= stack[sp];
            }
            Op2D::Div => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                let denom = stack[sp];
                stack[sp - 1] = if denom == 0.0 {
                    f64::NAN
                } else {
                    stack[sp - 1] / denom
                };
            }
            Op2D::Pow => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                let base = stack[sp - 1];
                let exp = stack[sp];
                stack[sp - 1] = if exp == 2.0 {
                    base * base
                } else if exp == 3.0 {
                    base * base * base
                } else {
                    base.powf(exp)
                };
            }
            Op2D::LogBase => {
                if sp < 2 {
                    return f64::NAN;
                }
                sp -= 1;
                let base = stack[sp - 1];
                let arg = stack[sp];
                stack[sp - 1] = if !base.is_finite()
                    || !arg.is_finite()
                    || base <= 0.0
                    || (base - 1.0).abs() < 1e-15
                    || arg <= 0.0
                {
                    f64::NAN
                } else {
                    arg.ln() / base.ln()
                };
            }
            Op2D::Call1(f) => {
                if sp < 1 {
                    return f64::NAN;
                }
                let a = stack[sp - 1];
                stack[sp - 1] = match f {
                    UnaryFn::Sqrt => a.sqrt(),
                    UnaryFn::Abs => a.abs(),
                    UnaryFn::Sin => (if is_deg { a.to_radians() } else { a }).sin(),
                    UnaryFn::Cos => (if is_deg { a.to_radians() } else { a }).cos(),
                    UnaryFn::Tan => (if is_deg { a.to_radians() } else { a }).tan(),
                    UnaryFn::Sec => {
                        let c = (if is_deg { a.to_radians() } else { a }).cos();
                        if c.abs() < 1e-12 { f64::NAN } else { 1.0 / c }
                    }
                    UnaryFn::Csc => {
                        let s = (if is_deg { a.to_radians() } else { a }).sin();
                        if s.abs() < 1e-12 { f64::NAN } else { 1.0 / s }
                    }
                    UnaryFn::Cot => {
                        let rad = if is_deg { a.to_radians() } else { a };
                        let s = rad.sin();
                        if s.abs() < 1e-12 {
                            f64::NAN
                        } else {
                            rad.cos() / s
                        }
                    }
                    UnaryFn::Asin => {
                        let r = a.asin();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    UnaryFn::Acos => {
                        let r = a.acos();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    UnaryFn::Atan => {
                        let r = a.atan();
                        if is_deg { r.to_degrees() } else { r }
                    }
                    UnaryFn::Ln => a.ln(),
                    UnaryFn::Log10 => a.log10(),
                    UnaryFn::Exp => a.exp(),
                    UnaryFn::Floor => a.floor(),
                    UnaryFn::Ceil => a.ceil(),
                };
            }
        }
    }

    if sp == 1 { stack[0] } else { f64::NAN }
}

/// Samples an implicit equation `F(x, y) = 0` or 2D inequality `F(x, y) <op> 0`
/// using marching squares with edge secant/bisection refinement, saddle disambiguation,
/// asymptote/pole guards, and merged scanline shading blocks.
#[must_use]
pub fn sample_implicit_graph(
    input: &str,
    env: &BTreeMap<String, f64>,
    viewport: &Viewport,
    config: &ImplicitSamplingConfig,
) -> ImplicitGraphSample {
    let parsed = match parse_graph_expr_2d(input) {
        Ok(p) => p,
        Err(msg) => {
            return ImplicitGraphSample::error_sample(classify_graph_expr(input), msg);
        }
    };

    let (kind, f_xy, ineq_op) = match parsed {
        ParsedGraphExpr::Explicit { .. } => {
            return ImplicitGraphSample {
                kind: GraphExprKind::Explicit,
                strict: false,
                segments: Vec::new(),
                fill_rects: Vec::new(),
                error: None,
            };
        }
        ParsedGraphExpr::Implicit { f_xy } => (GraphExprKind::Implicit, f_xy, None),
        ParsedGraphExpr::Inequality2d { f_xy, op } => (GraphExprKind::Inequality2d, f_xy, Some(op)),
    };

    if !viewport.x_min.is_finite()
        || !viewport.x_max.is_finite()
        || !viewport.y_min.is_finite()
        || !viewport.y_max.is_finite()
        || viewport.x_max <= viewport.x_min
        || viewport.y_max <= viewport.y_min
    {
        return ImplicitGraphSample {
            kind,
            strict: ineq_op.is_some_and(InequalityOp::is_strict),
            segments: Vec::new(),
            fill_rects: Vec::new(),
            error: None,
        };
    }

    let nx = config.resolution.clamp(16, 256);
    let aspect = (viewport.height_px / viewport.width_px).clamp(0.35, 2.5);
    let ny = ((nx as f64) * aspect).round().clamp(16.0, 256.0) as usize;
    let dx = (viewport.x_max - viewport.x_min) / (nx as f64);
    let dy = (viewport.y_max - viewport.y_min) / (ny as f64);

    let eval = Evaluator2D::compile(&f_xy, env);

    // Evaluate grid nodes once into a flat row-major matrix `(ny + 1) x (nx + 1)`.
    let stride = nx + 1;
    let mut grid = vec![f64::NAN; (ny + 1) * stride];
    for iy in 0..=ny {
        let y = if iy == ny {
            viewport.y_max
        } else {
            viewport.y_min + (iy as f64) * dy
        };
        let row_off = iy * stride;
        for ix in 0..=nx {
            let x = if ix == nx {
                viewport.x_max
            } else {
                viewport.x_min + (ix as f64) * dx
            };
            grid[row_off + ix] = eval.eval(x, y);
        }
    }

    let mut segments = Vec::with_capacity(nx * 8);
    let max_seg_floats = config.max_segments.saturating_mul(4);

    let mut fill_rects = Vec::with_capacity(if ineq_op.is_some() { ny * 8 } else { 0 });
    let max_fill_floats = config.max_fill_rects.saturating_mul(4);

    for iy in 0..ny {
        let y0 = viewport.y_min + (iy as f64) * dy;
        let y1 = if iy + 1 == ny {
            viewport.y_max
        } else {
            viewport.y_min + ((iy + 1) as f64) * dy
        };
        let yc = 0.5 * (y0 + y1);
        let row0 = iy * stride;
        let row1 = (iy + 1) * stride;

        // Track contiguous horizontal shading runs for 2D inequalities.
        let mut run_start_x: Option<f64> = None;

        for ix in 0..nx {
            let x0 = viewport.x_min + (ix as f64) * dx;
            let x1 = if ix + 1 == nx {
                viewport.x_max
            } else {
                viewport.x_min + ((ix + 1) as f64) * dx
            };

            let v0 = grid[row0 + ix]; // BL
            let v1 = grid[row0 + ix + 1]; // BR
            let v2 = grid[row1 + ix + 1]; // TR
            let v3 = grid[row1 + ix]; // TL

            // 1. Inequality shading (merged horizontal scanline rects).
            if let Some(op) = ineq_op {
                let all_finite =
                    v0.is_finite() && v1.is_finite() && v2.is_finite() && v3.is_finite();
                let cell_in = if all_finite {
                    let s0 = op.satisfies(v0);
                    let s1 = op.satisfies(v1);
                    let s2 = op.satisfies(v2);
                    let s3 = op.satisfies(v3);
                    if s0 == s1 && s1 == s2 && s2 == s3 {
                        s0
                    } else {
                        let xc = 0.5 * (x0 + x1);
                        let vc = eval.eval(xc, yc);
                        vc.is_finite() && op.satisfies(vc)
                    }
                } else {
                    let xc = 0.5 * (x0 + x1);
                    let vc = eval.eval(xc, yc);
                    vc.is_finite() && op.satisfies(vc)
                };
                if cell_in {
                    if run_start_x.is_none() {
                        run_start_x = Some(x0);
                    }
                } else if let Some(rs) = run_start_x.take() {
                    push_verified_fill_rect(
                        &eval,
                        op,
                        rs,
                        x0,
                        y0,
                        y1,
                        yc,
                        max_fill_floats,
                        &mut fill_rects,
                    );
                }
            }

            // 2. Marching squares contour extraction.
            if segments.len() >= max_seg_floats {
                continue;
            }
            if !v0.is_finite() || !v1.is_finite() || !v2.is_finite() || !v3.is_finite() {
                continue;
            }
            const MAX_CORNER_MAG: f64 = 1e6;
            if v0.abs() > MAX_CORNER_MAG
                || v1.abs() > MAX_CORNER_MAG
                || v2.abs() > MAX_CORNER_MAG
                || v3.abs() > MAX_CORNER_MAG
            {
                continue;
            }

            let mask = (usize::from(v0 >= 0.0))
                | (usize::from(v1 >= 0.0) << 1)
                | (usize::from(v2 >= 0.0) << 2)
                | (usize::from(v3 >= 0.0) << 3);

            if mask == 0 || mask == 15 {
                continue;
            }

            let cell_max_mag = v0.abs().max(v1.abs()).max(v2.abs()).max(v3.abs());
            let mut edge_pts: [Option<(f64, f64)>; 4] = [None; 4];

            let mut get_edge = |edge: usize| -> Option<(f64, f64)> {
                if let Some(p) = edge_pts[edge] {
                    return Some(p);
                }
                let p = match edge {
                    0 => solve_edge_crossing(&eval, x0, y0, v0, x1, y0, v1),
                    1 => solve_edge_crossing(&eval, x1, y0, v1, x1, y1, v2),
                    2 => solve_edge_crossing(&eval, x0, y1, v3, x1, y1, v2),
                    3 => solve_edge_crossing(&eval, x0, y0, v0, x0, y1, v3),
                    _ => None,
                };
                edge_pts[edge] = p;
                p
            };

            let mut emit_pair = |e1: usize, e2: usize| {
                if segments.len() >= max_seg_floats {
                    return;
                }
                let (Some((ax, ay)), Some((bx, by))) = (get_edge(e1), get_edge(e2)) else {
                    return;
                };
                if !ax.is_finite() || !ay.is_finite() || !bx.is_finite() || !by.is_finite() {
                    return;
                }
                // Guard against asymptote jump inside the cell using segment midpoint check.
                let mx = 0.5 * (ax + bx);
                let my = 0.5 * (ay + by);
                let vm = eval.eval(mx, my);
                if !vm.is_finite() || vm.abs() > 2.5 * cell_max_mag.max(1.0) {
                    return;
                }
                segments.push(ax as f32);
                segments.push(ay as f32);
                segments.push(bx as f32);
                segments.push(by as f32);
            };

            match mask {
                1 | 14 => emit_pair(3, 0),
                2 | 13 => emit_pair(0, 1),
                3 | 12 => emit_pair(3, 1),
                4 | 11 => emit_pair(1, 2),
                6 | 9 => emit_pair(0, 2),
                7 | 8 => emit_pair(3, 2),
                5 => {
                    let vm = eval.eval(0.5 * (x0 + x1), yc);
                    if !vm.is_finite() {
                        continue;
                    }
                    if vm >= 0.0 {
                        emit_pair(0, 1);
                        emit_pair(3, 2);
                    } else {
                        emit_pair(3, 0);
                        emit_pair(1, 2);
                    }
                }
                10 => {
                    let vm = eval.eval(0.5 * (x0 + x1), yc);
                    if !vm.is_finite() {
                        continue;
                    }
                    if vm >= 0.0 {
                        emit_pair(3, 0);
                        emit_pair(1, 2);
                    } else {
                        emit_pair(0, 1);
                        emit_pair(3, 2);
                    }
                }
                _ => {}
            }
        }

        if let (Some(op), Some(rs)) = (ineq_op, run_start_x) {
            push_verified_fill_rect(
                &eval,
                op,
                rs,
                viewport.x_max,
                y0,
                y1,
                yc,
                max_fill_floats,
                &mut fill_rects,
            );
        }
    }

    ImplicitGraphSample {
        kind,
        strict: ineq_op.is_some_and(InequalityOp::is_strict),
        segments,
        fill_rects,
        error: None,
    }
}

#[allow(clippy::too_many_arguments)]
fn push_verified_fill_rect(
    eval: &Evaluator2D<'_>,
    op: InequalityOp,
    x_start: f64,
    x_end: f64,
    y0: f64,
    y1: f64,
    yc: f64,
    max_fill_floats: usize,
    fill_rects: &mut Vec<f32>,
) {
    if fill_rects.len() >= max_fill_floats || x_end <= x_start {
        return;
    }
    let xm = 0.5 * (x_start + x_end);
    let vm = eval.eval(xm, yc);
    if vm.is_finite() && op.satisfies(vm) {
        fill_rects.push(x_start as f32);
        fill_rects.push(x_end as f32);
        fill_rects.push(y0 as f32);
        fill_rects.push(y1 as f32);
    }
}

/// Refines a zero crossing along cell edge `(ax, ay) -> (bx, by)` using linear interpolation
/// plus 2-step secant/bisection refinement, rejecting vertical poles and jump discontinuities.
fn solve_edge_crossing(
    eval: &Evaluator2D<'_>,
    ax: f64,
    ay: f64,
    va: f64,
    bx: f64,
    by: f64,
    vb: f64,
) -> Option<(f64, f64)> {
    if !va.is_finite() || !vb.is_finite() {
        return None;
    }
    if va == 0.0 {
        return Some((ax, ay));
    }
    if vb == 0.0 {
        return Some((bx, by));
    }
    if va * vb > 0.0 {
        return None;
    }

    let edge_jump = (va - vb).abs();
    let max_end = va.abs().max(vb.abs()).max(1.0);

    let mut lo_t = 0.0_f64;
    let mut hi_t = 1.0_f64;
    let mut lo_v = va;
    let mut hi_v = vb;

    let mut t = (va / (va - vb)).clamp(0.0, 1.0);
    let mut best_t = t;
    let mut best_v = f64::INFINITY;

    for _ in 0..2 {
        let px = ax + t * (bx - ax);
        let py = ay + t * (by - ay);
        let vt = eval.eval(px, py);
        if !vt.is_finite() || vt.abs() > 2.5 * max_end {
            return None;
        }
        if vt.abs() < best_v.abs() {
            best_t = t;
            best_v = vt;
        }
        if vt.abs() < 1e-7 {
            break;
        }
        if (lo_v < 0.0 && vt < 0.0) || (lo_v > 0.0 && vt > 0.0) {
            lo_t = t;
            lo_v = vt;
        } else {
            hi_t = t;
            hi_v = vt;
        }
        let denom = lo_v - hi_v;
        let secant = if denom.abs() > 1e-15 {
            lo_t + (hi_t - lo_t) * (lo_v / denom)
        } else {
            0.5 * (lo_t + hi_t)
        };
        t = if secant > lo_t && secant < hi_t {
            secant
        } else {
            0.5 * (lo_t + hi_t)
        };
    }

    let px = ax + best_t * (bx - ax);
    let py = ay + best_t * (by - ay);
    let vp = best_v;
    if !vp.is_finite() {
        return None;
    }
    // Reject jump/pole crossings where refined residual stays large relative to edge jump.
    if vp.abs() > 0.25 * edge_jump.max(1e-6) && vp.abs() > 0.05 {
        return None;
    }

    // Extra pole guard when magnitudes or jump are steep enough to indicate a vertical/horizontal pole.
    if edge_jump > 6.0 || max_end > 10.0 {
        let tl = (best_t - 1e-3).max(0.0);
        let tr = (best_t + 1e-3).min(1.0);
        let vl = eval.eval(ax + tl * (bx - ax), ay + tl * (by - ay));
        let vr = eval.eval(ax + tr * (bx - ax), ay + tr * (by - ay));
        if !vl.is_finite() || !vr.is_finite() || (vl - vr).abs() > 25.0 * edge_jump.max(1.0) {
            return None;
        }
    }

    Some((px, py))
}
