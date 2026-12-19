/**
 * 2D Implicit Curves & Inequality Region helpers for Studio Grafik:
 * - Strict expression classification (explicit vs implicit vs inequality_2d)
 * - Free parameter extraction excluding `x`, `y`, and built-in constants
 * - Lightweight synchronous JS marching-squares + shading fallback for web/headless preview
 * - Canvas 2D renderer with solid/dashed boundary and Light/Dark contrast-safe shading
 */

export type GraphExprKind = "explicit" | "implicit" | "inequality_2d";

export interface ImplicitGraphSampleDto {
  kind: GraphExprKind;
  strict: boolean;
  /** Flat contour segments `[x1, y1, x2, y2, ...]` in world coordinates. */
  segments: number[];
  /** Merged horizontal shading blocks `[x0, x1, y0, y1, ...]` in world coordinates. */
  fill_rects: number[];
  error: string | null;
}

type RelOp = "=" | "<" | "<=" | ">" | ">=";

const RESERVED_GRAPH_IDENTIFIERS = new Set([
  "x",
  "y",
  "pi",
  "π",
  "e",
  "tau",
  "inf",
  "infinity",
  "sin",
  "cos",
  "tan",
  "sec",
  "csc",
  "cot",
  "asin",
  "acos",
  "atan",
  "ln",
  "log",
  "log10",
  "exp",
  "sqrt",
  "abs",
  "floor",
  "ceil",
  "left",
  "right",
  "frac",
  "cdot",
  "times",
]);

function normalizeRelationInput(raw: string): string {
  return raw
    .trim()
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/\\leq(?![a-zA-Z])/g, "<=")
    .replace(/\\geq(?![a-zA-Z])/g, ">=")
    .replace(/\\le(?![a-zA-Z])/g, "<=")
    .replace(/\\ge(?![a-zA-Z])/g, ">=")
    .replace(/−/g, "-");
}

function splitTopRelation(raw: string): { lhs: string; op: RelOp; rhs: string } | "multiple" | "empty_side" | null {
  const norm = normalizeRelationInput(raw);
  let depth = 0;
  let found: { start: number; end: number; op: RelOp } | null = null;

  for (let i = 0; i < norm.length; i++) {
    const ch = norm[i];
    if (ch === "(" || ch === "[" || ch === "{") {
      depth++;
    } else if (ch === ")" || ch === "]" || ch === "}") {
      depth = Math.max(0, depth - 1);
    } else if (depth === 0 && (ch === "<" || ch === ">" || ch === "=")) {
      let op: RelOp = "=";
      let len = 1;
      if (ch === "<" && norm[i + 1] === "=") {
        op = "<=";
        len = 2;
      } else if (ch === ">" && norm[i + 1] === "=") {
        op = ">=";
        len = 2;
      } else if (ch === "<") {
        op = "<";
      } else if (ch === ">") {
        op = ">";
      }
      if (found) return "multiple";
      found = { start: i, end: i + len, op };
      i += len - 1;
    }
  }

  if (!found) return null;
  const lhs = norm.slice(0, found.start).trim();
  const rhs = norm.slice(found.end).trim();
  if (!lhs || !rhs) return "empty_side";
  return { lhs, op: found.op, rhs };
}

function stripDomainRestriction(raw: string): string | null {
  const s = raw.trim();
  const barIdx = s.indexOf("|");
  if (barIdx <= 0 || s.indexOf("|", barIdx + 1) !== -1) return null;
  const lhs = s.slice(0, barIdx).trim();
  const rhs = s.slice(barIdx + 1).trim();
  if (!lhs || !rhs) return null;
  if (/^(?:lainnya|else|otherwise|selainnya)$/i.test(rhs) || /(?:<=|>=|!=|≤|≥|≠|\\leq|\\geq|\\le|\\ge|\\neq|\\ne|[<>=])/.test(rhs)) {
    return lhs;
  }
  return null;
}

/** Classifies a Studio Grafik input string into `explicit`, `implicit`, or `inequality_2d`. */
export function classifyGraphExpression(raw: string): GraphExprKind {
  if (stripDomainRestriction(raw) !== null) return "explicit";
  const split = splitTopRelation(raw);
  if (split === null) return "explicit";
  if (split === "multiple" || split === "empty_side") {
    const norm = normalizeRelationInput(raw);
    return norm.includes("<") || norm.includes(">") ? "inequality_2d" : "implicit";
  }
  if (split.op !== "=") return "inequality_2d";
  if (split.lhs === "y" && !/\by\b/.test(split.rhs)) return "explicit";
  return "implicit";
}

/** Returns a short Indonesian badge for Studio Grafik curve rows. */
export function getGraphKindBadge(kind: GraphExprKind): { label: string; title: string } {
  if (kind === "inequality_2d") {
    return { label: "Arsir", title: "Daerah pertidaksamaan 2D" };
  }
  if (kind === "implicit") {
    return { label: "Implisit", title: "Kurva persamaan implisit F(x, y) = 0" };
  }
  return { label: "y=", title: "Fungsi eksplisit y = f(x)" };
}

/** Extracts free parameter names across explicit, implicit, and 2D inequality formulas, excluding `x` and `y`. */
export function extractClientGraphParameters(expressions: string[]): string[] {
  const found = new Set<string>();
  const identRe = /[a-zA-Z\u0370-\u03FF][a-zA-Z0-9_\u0370-\u03FF]*/g;
  for (const raw of expressions) {
    const baseExpr = stripDomainRestriction(raw) ?? raw;
    const cleaned = normalizeRelationInput(baseExpr).replace(/\\[a-zA-Z]+/g, " ");
    let m: RegExpExecArray | null;
    while ((m = identRe.exec(cleaned)) !== null) {
      const name = m[0];
      if (!RESERVED_GRAPH_IDENTIFIERS.has(name.toLowerCase())) {
        found.add(name);
      }
    }
  }
  return Array.from(found).sort();
}

// ---------------------------------------------------------------------------
// Lightweight synchronous JS fallback evaluator & marching squares (web/headless)
// ---------------------------------------------------------------------------

function compileFallbackEvaluator2D(
  exprSrc: string,
  params: Record<string, number>,
): ((x: number, y: number) => number) | null {
  // Basic safe tokenizer + recursive descent for common 2D expressions in browser preview mode.
  const src = normalizeRelationInput(exprSrc)
    .replace(/\\cdot/g, "*")
    .replace(/×/g, "*")
    .replace(/÷/g, "/");

  type Tok =
    | { k: "num"; v: number }
    | { k: "id"; v: string }
    | { k: "op"; v: string }
    | { k: "lp" }
    | { k: "rp" }
    | { k: "comma" };

  const rawToks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      const num = Number(src.slice(i, j));
      if (!Number.isFinite(num)) return null;
      rawToks.push({ k: "num", v: num });
      i = j;
      continue;
    }
    if (/[a-zA-Z\u0370-\u03FF]/.test(ch)) {
      let j = i;
      while (j < src.length && /[a-zA-Z0-9_\u0370-\u03FF]/.test(src[j])) j++;
      rawToks.push({ k: "id", v: src.slice(i, j) });
      i = j;
      continue;
    }
    if ("+-*/^".includes(ch)) {
      rawToks.push({ k: "op", v: ch });
      i++;
      continue;
    }
    if (ch === "(") {
      rawToks.push({ k: "lp" });
      i++;
      continue;
    }
    if (ch === ")") {
      rawToks.push({ k: "rp" });
      i++;
      continue;
    }
    if (ch === ",") {
      rawToks.push({ k: "comma" });
      i++;
      continue;
    }
    return null;
  }

  const FN_NAMES = new Set([
    "sin", "cos", "tan", "sec", "csc", "cot", "asin", "acos", "atan",
    "sqrt", "abs", "ln", "log", "log10", "exp", "floor", "ceil",
  ]);

  // Insert implicit multiplication (`2x`, `2(x+1)`, `(x)(y)`, `xy` for single-letter id before `(`).
  const toks: Tok[] = [];
  for (let idx = 0; idx < rawToks.length; idx++) {
    const cur = rawToks[idx];
    if (toks.length > 0) {
      const prev = toks[toks.length - 1];
      const prevIsVal = prev.k === "num" || prev.k === "rp" || (prev.k === "id" && !FN_NAMES.has(prev.v.toLowerCase()));
      const curStartsVal = cur.k === "num" || cur.k === "id" || cur.k === "lp";
      if (prevIsVal && curStartsVal) {
        toks.push({ k: "op", v: "*" });
      }
    }
    toks.push(cur);
  }

  type EvalFn = (x: number, y: number) => number;
  let pos = 0;

  const parseAdd = (): EvalFn | null => {
    let left: EvalFn | null = parseMul();
    if (!left) return null;
    while (pos < toks.length && toks[pos].k === "op" && (toks[pos] as { k: "op"; v: string }).v.match(/^[+-]$/)) {
      const op = (toks[pos++] as { k: "op"; v: string }).v;
      const right = parseMul();
      if (!right) return null;
      const l: EvalFn = left;
      const r: EvalFn = right;
      left = op === "+" ? (x, y) => l(x, y) + r(x, y) : (x, y) => l(x, y) - r(x, y);
    }
    return left;
  };

  const parseMul = (): EvalFn | null => {
    let left: EvalFn | null = parseUnary();
    if (!left) return null;
    while (pos < toks.length && toks[pos].k === "op" && (toks[pos] as { k: "op"; v: string }).v.match(/^[*/]$/)) {
      const op = (toks[pos++] as { k: "op"; v: string }).v;
      const right = parseUnary();
      if (!right) return null;
      const l: EvalFn = left;
      const r: EvalFn = right;
      left = op === "*" ? (x, y) => l(x, y) * r(x, y) : (x, y) => {
        const d = r(x, y);
        return d === 0 ? Number.NaN : l(x, y) / d;
      };
    }
    return left;
  };

  const parseUnary = (): EvalFn | null => {
    if (pos < toks.length && toks[pos].k === "op") {
      const op = (toks[pos] as { k: "op"; v: string }).v;
      if (op === "+" || op === "-") {
        pos++;
        const inner = parseUnary();
        if (!inner) return null;
        return op === "-" ? (x, y) => -inner(x, y) : inner;
      }
    }
    return parsePow();
  };

  const parsePow = (): EvalFn | null => {
    const base = parsePrimary();
    if (!base) return null;
    if (pos < toks.length && toks[pos].k === "op" && (toks[pos] as { k: "op"; v: string }).v === "^") {
      pos++;
      const exp = parseUnary();
      if (!exp) return null;
      return (x, y) => Math.pow(base(x, y), exp(x, y));
    }
    return base;
  };

  const parsePrimary = (): EvalFn | null => {
    if (pos >= toks.length) return null;
    const t = toks[pos++];
    if (t.k === "num") {
      const c = t.v;
      return () => c;
    }
    if (t.k === "lp") {
      const inner = parseAdd();
      if (!inner || pos >= toks.length || toks[pos].k !== "rp") return null;
      pos++;
      return inner;
    }
    if (t.k === "id") {
      const name = t.v;
      const low = name.toLowerCase();
      if (FN_NAMES.has(low) && pos < toks.length && toks[pos].k === "lp") {
        pos++;
        const arg = parseAdd();
        if (!arg || pos >= toks.length || toks[pos].k !== "rp") return null;
        pos++;
        switch (low) {
          case "sin": return (x, y) => Math.sin(arg(x, y));
          case "cos": return (x, y) => Math.cos(arg(x, y));
          case "tan": return (x, y) => Math.tan(arg(x, y));
          case "sec": return (x, y) => 1 / Math.cos(arg(x, y));
          case "csc": return (x, y) => 1 / Math.sin(arg(x, y));
          case "cot": return (x, y) => 1 / Math.tan(arg(x, y));
          case "asin": return (x, y) => Math.asin(arg(x, y));
          case "acos": return (x, y) => Math.acos(arg(x, y));
          case "atan": return (x, y) => Math.atan(arg(x, y));
          case "sqrt": return (x, y) => Math.sqrt(arg(x, y));
          case "abs": return (x, y) => Math.abs(arg(x, y));
          case "ln": return (x, y) => Math.log(arg(x, y));
          case "log":
          case "log10": return (x, y) => Math.log10(arg(x, y));
          case "exp": return (x, y) => Math.exp(arg(x, y));
          case "floor": return (x, y) => Math.floor(arg(x, y));
          case "ceil": return (x, y) => Math.ceil(arg(x, y));
          default: return null;
        }
      }
      if (name === "x") return (x) => x;
      if (name === "y") return (_x, y) => y;
      if (low === "pi" || name === "π") return () => Math.PI;
      if (low === "e") return () => Math.E;
      if (low === "tau") return () => Math.PI * 2;
      if (Object.prototype.hasOwnProperty.call(params, name)) {
        const v = params[name];
        return () => v;
      }
      return () => Number.NaN;
    }
    return null;
  };

  const fn = parseAdd();
  if (!fn || pos !== toks.length) return null;
  return fn;
}

/** Synchronous JS fallback sampler for browser preview / smoke / journeys when Tauri IPC is unavailable. */
export function sampleImplicitGraphFallback(
  raw: string,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  widthPx: number,
  heightPx: number,
  resolution = 80,
  params: Record<string, number> = {},
): ImplicitGraphSampleDto {
  const split = splitTopRelation(raw);
  if (split === null) {
    return { kind: "explicit", strict: false, segments: [], fill_rects: [], error: null };
  }
  if (split === "multiple") {
    return {
      kind: classifyGraphExpression(raw),
      strict: false,
      segments: [],
      fill_rects: [],
      error: "Tulis satu tanda pembanding saja (=, <, <=, >, atau >=).",
    };
  }
  if (split === "empty_side") {
    return {
      kind: classifyGraphExpression(raw),
      strict: false,
      segments: [],
      fill_rects: [],
      error: "Lengkapi ruas kiri dan kanan persamaan terlebih dahulu.",
    };
  }
  if (split.op === "=" && split.lhs === "y" && !/\by\b/.test(split.rhs)) {
    return { kind: "explicit", strict: false, segments: [], fill_rects: [], error: null };
  }

  const kind: GraphExprKind = split.op === "=" ? "implicit" : "inequality_2d";
  const strict = split.op === "<" || split.op === ">";
  const fLhs = compileFallbackEvaluator2D(split.lhs, params);
  const fRhs = compileFallbackEvaluator2D(split.rhs, params);
  if (!fLhs || !fRhs) {
    return {
      kind,
      strict,
      segments: [],
      fill_rects: [],
      error: "Rumus belum bisa dibaca. Periksa tanda kurung atau operatornya.",
    };
  }

  const evalF = (x: number, y: number) => fLhs(x, y) - fRhs(x, y);
  const satisfies = (v: number) => {
    if (!Number.isFinite(v)) return false;
    if (split.op === "<") return v < 0;
    if (split.op === "<=") return v <= 0;
    if (split.op === ">") return v > 0;
    if (split.op === ">=") return v >= 0;
    return false;
  };

  const nx = Math.max(16, Math.min(160, Math.round(resolution)));
  const aspect = Math.max(0.35, Math.min(2.5, heightPx / Math.max(1, widthPx)));
  const ny = Math.max(16, Math.min(160, Math.round(nx * aspect)));
  const dx = (xMax - xMin) / nx;
  const dy = (yMax - yMin) / ny;
  const stride = nx + 1;
  const grid = new Float64Array((ny + 1) * stride);

  for (let iy = 0; iy <= ny; iy++) {
    const y = iy === ny ? yMax : yMin + iy * dy;
    const off = iy * stride;
    for (let ix = 0; ix <= nx; ix++) {
      const x = ix === nx ? xMax : xMin + ix * dx;
      grid[off + ix] = evalF(x, y);
    }
  }

  const segments: number[] = [];
  const fill_rects: number[] = [];

  const interpEdge = (ax: number, ay: number, va: number, bx: number, by: number, vb: number): [number, number] | null => {
    if (!Number.isFinite(va) || !Number.isFinite(vb) || va * vb > 0) return null;
    if (va === 0) return [ax, ay];
    if (vb === 0) return [bx, by];
    const t = Math.max(0, Math.min(1, va / (va - vb)));
    const px = ax + t * (bx - ax);
    const py = ay + t * (by - ay);
    const vp = evalF(px, py);
    if (!Number.isFinite(vp) || (Math.abs(vp) > 0.35 * Math.abs(va - vb) && Math.abs(vp) > 0.1)) {
      return null;
    }
    return [px, py];
  };

  for (let iy = 0; iy < ny; iy++) {
    const y0 = yMin + iy * dy;
    const y1 = iy + 1 === ny ? yMax : yMin + (iy + 1) * dy;
    const yc = 0.5 * (y0 + y1);
    const r0 = iy * stride;
    const r1 = (iy + 1) * stride;
    let runStart: number | null = null;

    for (let ix = 0; ix < nx; ix++) {
      const x0 = xMin + ix * dx;
      const x1 = ix + 1 === nx ? xMax : xMin + (ix + 1) * dx;
      const v0 = grid[r0 + ix];
      const v1 = grid[r0 + ix + 1];
      const v2 = grid[r1 + ix + 1];
      const v3 = grid[r1 + ix];

      if (kind === "inequality_2d") {
        const vc = evalF(0.5 * (x0 + x1), yc);
        if (satisfies(vc)) {
          if (runStart === null) runStart = x0;
        } else if (runStart !== null) {
          fill_rects.push(runStart, x0, y0, y1);
          runStart = null;
        }
      }

      if (!Number.isFinite(v0) || !Number.isFinite(v1) || !Number.isFinite(v2) || !Number.isFinite(v3)) {
        continue;
      }
      const mask = (v0 >= 0 ? 1 : 0) | (v1 >= 0 ? 2 : 0) | (v2 >= 0 ? 4 : 0) | (v3 >= 0 ? 8 : 0);
      if (mask === 0 || mask === 15) continue;

      const edgePt = (e: number): [number, number] | null => {
        if (e === 0) return interpEdge(x0, y0, v0, x1, y0, v1);
        if (e === 1) return interpEdge(x1, y0, v1, x1, y1, v2);
        if (e === 2) return interpEdge(x0, y1, v3, x1, y1, v2);
        return interpEdge(x0, y0, v0, x0, y1, v3);
      };
      const emit = (e1: number, e2: number) => {
        const p1 = edgePt(e1);
        const p2 = edgePt(e2);
        if (p1 && p2) segments.push(p1[0], p1[1], p2[0], p2[1]);
      };

      if (mask === 1 || mask === 14) emit(3, 0);
      else if (mask === 2 || mask === 13) emit(0, 1);
      else if (mask === 3 || mask === 12) emit(3, 1);
      else if (mask === 4 || mask === 11) emit(1, 2);
      else if (mask === 6 || mask === 9) emit(0, 2);
      else if (mask === 7 || mask === 8) emit(3, 2);
      else if (mask === 5) {
        const vm = evalF(0.5 * (x0 + x1), yc);
        if (vm >= 0) { emit(0, 1); emit(3, 2); } else { emit(3, 0); emit(1, 2); }
      } else if (mask === 10) {
        const vm = evalF(0.5 * (x0 + x1), yc);
        if (vm >= 0) { emit(3, 0); emit(1, 2); } else { emit(0, 1); emit(3, 2); }
      }
    }

    if (kind === "inequality_2d" && runStart !== null) {
      fill_rects.push(runStart, xMax, y0, y1);
    }
  }

  return { kind, strict, segments, fill_rects, error: null };
}

// ---------------------------------------------------------------------------
// Canvas 2D Renderer for Implicit Contours & 2D Inequality Regions
// ---------------------------------------------------------------------------

function colorWithAlpha(hex: string, alpha: number): string {
  const clean = hex.replace("#", "").trim();
  if (clean.length === 6) {
    const r = Number.parseInt(clean.slice(0, 2), 16);
    const g = Number.parseInt(clean.slice(2, 4), 16);
    const b = Number.parseInt(clean.slice(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      return `rgba(${r}, ${g}, ${b}, ${alpha})`;
    }
  }
  return `rgba(14, 159, 224, ${alpha})`;
}

export function drawImplicitGraphSamples(
  ctx: CanvasRenderingContext2D,
  samples: (ImplicitGraphSampleDto | null)[],
  colors: string[],
  isDark: boolean,
  worldToScreenX: (wx: number) => number,
  worldToScreenY: (wy: number) => number,
): void {
  // Pass 1: shaded inequality regions underneath contours so contour lines stay crisp.
  for (let idx = 0; idx < samples.length; idx++) {
    const sample = samples[idx];
    if (!sample || sample.kind !== "inequality_2d" || sample.fill_rects.length < 4) continue;
    const baseColor = colors[idx] || "#0E9FE0";
    const strokeHex = isDark && baseColor === "#22308C" ? "#7EA0FF" : baseColor;
    ctx.fillStyle = colorWithAlpha(strokeHex, isDark ? 0.22 : 0.16);

    const rects = sample.fill_rects;
    for (let i = 0; i + 3 < rects.length; i += 4) {
      const sx0 = worldToScreenX(rects[i]);
      const sx1 = worldToScreenX(rects[i + 1]);
      const syBottom = worldToScreenY(rects[i + 2]);
      const syTop = worldToScreenY(rects[i + 3]);
      const x = Math.min(sx0, sx1);
      const y = Math.min(syTop, syBottom);
      const w = Math.abs(sx1 - sx0) + 0.6;
      const h = Math.abs(syBottom - syTop) + 0.6;
      ctx.fillRect(x, y, w, h);
    }
  }

  // Pass 2: contour segments (solid for `=`, `<=`, `>=`; dashed for strict `<`, `>`).
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (let idx = 0; idx < samples.length; idx++) {
    const sample = samples[idx];
    if (!sample || sample.kind === "explicit" || sample.segments.length < 4) continue;
    const baseColor = colors[idx] || "#0E9FE0";
    ctx.strokeStyle = isDark && baseColor === "#22308C" ? "#7EA0FF" : baseColor;
    ctx.lineWidth = 2.4;
    ctx.setLineDash(sample.strict ? [6, 5] : []);

    ctx.beginPath();
    const segs = sample.segments;
    for (let i = 0; i + 3 < segs.length; i += 4) {
      ctx.moveTo(worldToScreenX(segs[i]), worldToScreenY(segs[i + 1]));
      ctx.lineTo(worldToScreenX(segs[i + 2]), worldToScreenY(segs[i + 3]));
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
}
