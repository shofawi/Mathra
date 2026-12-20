#!/usr/bin/env node
/**
 * Layer 3: Golden User Journeys (using LIVE Rust solver JSON + real KaTeX)
 * & Multi-Viewport Layout Guard (Desktop 1280x800 & Mobile Android 360x800).
 *
 * - Always runs all 3 Golden User Journeys end-to-end against bundled `src/main.ts`
 *   with live Rust outputs (`katex_ipc_export`) and real `katex` rendering (0 `.katex-error`).
 * - When Chromium/Google Chrome is installed (e.g. GitHub Actions `ubuntu-24.04` or local Chrome),
 *   also boots `app/dist/` over local HTTP + native CDP WebSocket to verify real browser
 *   `scrollWidth <= innerWidth + 1` and `getBoundingClientRect()` across 1280x800 and 360x800.
 *   Set `MATHRA_REQUIRE_BROWSER=1` in CI to fail hard if no Chromium binary is found.
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const repoDir = path.resolve(appDir, "..");

const tStart = performance.now();

// ---------------------------------------------------------------------------
// 1. Load live Rust JSON export (real solver steps + real practice questions)
// ---------------------------------------------------------------------------
function loadRustExport() {
  const raw = execFileSync(
    "cargo",
    [
      "run",
      "--quiet",
      "--offline",
      "--manifest-path",
      path.join(repoDir, "Cargo.toml"),
      "-p",
      "mathra-core",
      "--example",
      "katex_ipc_export",
    ],
    { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
  );
  return JSON.parse(raw);
}

const rustExport = loadRustExport();

// Build lookup map: normalized expr -> list of { method_id, method_title, output }
const sampleMap = new Map();
for (const s of rustExport.solver_samples) {
  const key = s.expr.replace(/\s+/g, " ").trim();
  if (!sampleMap.has(key)) sampleMap.set(key, []);
  sampleMap.get(key).push(s);
}

function findSamplesForExpr(expr) {
  const clean = String(expr || "").replace(/\s+/g, " ").trim();
  if (sampleMap.has(clean)) return sampleMap.get(clean);
  // Match limit variants (plain/LaTeX fraction spacing)
  if (clean.includes("\\lim_") && clean.includes("x^2 - 4")) {
    return sampleMap.get("\\lim_{x \\to 2} \\frac{x^2 - 4}{x - 2}") || [];
  }
  if (clean.includes("5/6") || clean.includes("\\frac{5}{6}")) {
    return sampleMap.get("\\frac{5}{6} + \\frac{3}{4} + \\frac{18}{24}") || [];
  }
  return [];
}

// ---------------------------------------------------------------------------
// 2. Lightweight DOM Harness (runs real bundled `src/main.ts` + real `katex`)
// ---------------------------------------------------------------------------
class MockClassList {
  constructor() {
    this.set = new Set();
  }
  _syncFromAttr(val) {
    this.set = new Set(String(val || "").split(/\s+/).filter(Boolean));
  }
  add(...names) {
    names.forEach((n) => this.set.add(n));
  }
  remove(...names) {
    names.forEach((n) => this.set.delete(n));
  }
  contains(name) {
    return this.set.has(name);
  }
  toggle(name, force) {
    if (force === undefined) {
      if (this.set.has(name)) {
        this.set.delete(name);
        return false;
      }
      this.set.add(name);
      return true;
    }
    if (force) this.set.add(name);
    else this.set.delete(name);
    return !!force;
  }
  toString() {
    return [...this.set].join(" ");
  }
}

class MockEvent {
  constructor(type, init = {}) {
    this.type = type;
    this.bubbles = init.bubbles ?? true;
    this.cancelable = init.cancelable ?? true;
    this.defaultPrevented = false;
    this.propagationStopped = false;
    this.target = null;
    this.currentTarget = null;
    Object.assign(this, init);
  }
  preventDefault() {
    this.defaultPrevented = true;
  }
  stopPropagation() {
    this.propagationStopped = true;
  }
}

function makeCanvasCtx() {
  return {
    save() {}, restore() {}, translate() {}, rotate() {}, scale() {}, setTransform() {},
    clearRect() {}, fillRect() {}, strokeRect() {}, rect() {}, roundRect() {}, clip() {},
    beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {},
    arc() {}, ellipse() {}, closePath() {}, stroke() {}, fill() {}, fillText() {}, strokeText() {},
    setLineDash() {}, createPattern() { return null; },
    createLinearGradient() { return { addColorStop() {} }; },
    createRadialGradient() { return { addColorStop() {} }; },
    measureText(s) { return { width: String(s).length * 7 }; },
    strokeStyle: "", fillStyle: "", lineWidth: 1, font: "", globalAlpha: 1,
    textAlign: "left", textBaseline: "alphabetic", lineJoin: "miter", lineCap: "butt",
  };
}

class MockElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.id = "";
    this.attrs = new Map();
    this.dataset = {};
    this.classList = new MockClassList();
    this.style = {
      setProperty(k, v) { this[k] = String(v); },
      removeProperty(k) { delete this[k]; },
      getPropertyValue(k) { return this[k] || ""; },
    };
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this._textContent = "";
    this._rawHtml = "";
    this.value = "";
    this.hidden = false;
    this.disabled = false;
    this.width = 0;
    this.height = 0;
    this._ctx = this.tagName === "CANVAS" ? makeCanvasCtx() : null;
  }
  get className() {
    return this.classList.toString();
  }
  set className(v) {
    this.classList._syncFromAttr(v);
  }
  get textContent() {
    if (this.children.length === 0) return this._textContent;
    const collect = (node) => {
      if (node.children.length === 0) return node._textContent || "";
      return (node._textContent || "") + node.children.map(collect).join("");
    };
    return collect(this);
  }
  set textContent(v) {
    this._textContent = String(v ?? "");
    this._rawHtml = this._textContent;
    this.children = [];
  }
  set innerHTML(html) {
    this.children = [];
    this._textContent = "";
    this._rawHtml = String(html || "");
    parseHtmlInto(this._rawHtml, this, this.ownerDocument);
  }
  get innerHTML() {
    return this._rawHtml;
  }
  setAttribute(k, v) {
    const val = String(v);
    this.attrs.set(k, val);
    if (k === "id") this.id = val;
    else if (k === "class") this.classList._syncFromAttr(val);
    else if (k === "value") this.value = val;
    else if (k === "hidden") this.hidden = true;
    else if (k === "disabled") this.disabled = true;
    else if (k.startsWith("data-")) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = val;
    }
  }
  removeAttribute(k) {
    this.attrs.delete(k);
    if (k === "hidden") this.hidden = false;
    if (k === "disabled") this.disabled = false;
  }
  getAttribute(k) {
    if (k === "id") return this.id || null;
    if (k === "class") return this.className;
    if (k === "hidden") return this.hidden ? "" : null;
    if (k.startsWith("data-")) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      if (camel in this.dataset) return String(this.dataset[camel]);
    }
    return this.attrs.has(k) ? this.attrs.get(k) : null;
  }
  hasAttribute(k) {
    if (k === "hidden") return !!this.hidden;
    return this.attrs.has(k);
  }
  appendChild(child) {
    if (child.parentNode) child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  remove() {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx >= 0) this.parentNode.children.splice(idx, 1);
    this.parentNode = null;
  }
  contains(node) {
    let cur = node;
    while (cur) {
      if (cur === this) return true;
      cur = cur.parentNode;
    }
    return false;
  }
  addEventListener(type, fn) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(fn);
  }
  removeEventListener(type, fn) {
    const list = this.listeners.get(type);
    if (!list) return;
    const idx = list.indexOf(fn);
    if (idx >= 0) list.splice(idx, 1);
  }
  dispatchEvent(ev) {
    if (!ev.target) ev.target = this;
    let cur = this;
    while (cur) {
      ev.currentTarget = cur;
      const list = cur.listeners.get(ev.type) || [];
      for (const fn of [...list]) fn.call(cur, ev);
      if (ev.propagationStopped || !ev.bubbles) break;
      cur = cur.parentNode;
    }
    if (!ev.propagationStopped && ev.bubbles && this.ownerDocument && cur !== this.ownerDocument) {
      ev.currentTarget = this.ownerDocument;
      for (const fn of [...(this.ownerDocument.listeners.get(ev.type) || [])]) {
        fn.call(this.ownerDocument, ev);
      }
    }
    return !ev.defaultPrevented;
  }
  click() {
    this.dispatchEvent(new MockEvent("click"));
  }
  focus() {
    if (this.ownerDocument) {
      this.ownerDocument.activeElement = this;
    }
    this.dispatchEvent(new MockEvent("focus", { bubbles: false }));
  }
  blur() {
    if (this.ownerDocument && this.ownerDocument.activeElement === this) {
      this.ownerDocument.activeElement = this.ownerDocument.body ?? null;
    }
    this.dispatchEvent(new MockEvent("blur", { bubbles: false }));
  }
  scrollIntoView() {}
  getContext(type) {
    return type === "2d" ? this._ctx : null;
  }
  getBoundingClientRect() {
    const w = globalThis.window?.innerWidth || 1280;
    const h = globalThis.window?.innerHeight || 800;
    return { left: 0, top: 0, right: w, bottom: h, width: w, height: h };
  }
  matches(sel) {
    return sel.split(",").map((s) => s.trim()).some((part) => matchCompoundSelector(this, part));
  }
  closest(sel) {
    let cur = this;
    while (cur && cur.tagName) {
      if (cur.matches(sel)) return cur;
      cur = cur.parentNode;
    }
    return null;
  }
  querySelectorAll(sel) {
    const out = [];
    const parts = sel.split(",").map((s) => s.trim()).filter(Boolean);
    const walk = (node) => {
      for (const ch of node.children) {
        if (parts.some((p) => matchSelectorChain(ch, p, this))) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] || null;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get nextElementSibling() {
    if (!this.parentNode) return null;
    const i = this.parentNode.children.indexOf(this);
    return this.parentNode.children[i + 1] || null;
  }
}

function matchCompoundSelector(el, sel) {
  if (!sel || !el || !el.tagName) return false;
  let rest = sel.trim();
  const tagMatch = rest.match(/^([a-zA-Z0-9_-]+)/);
  if (tagMatch) {
    if (el.tagName !== tagMatch[1].toUpperCase()) return false;
    rest = rest.slice(tagMatch[0].length);
  }
  for (const m of rest.matchAll(/#([a-zA-Z0-9_-]+)/g)) {
    if (el.id !== m[1]) return false;
  }
  for (const m of rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)) {
    if (!el.classList.contains(m[1])) return false;
  }
  for (const m of rest.matchAll(/\[([^\]=]+)(?:="([^"]*)")?\]/g)) {
    const attr = m[1].trim();
    const expected = m[2];
    const actual = el.getAttribute(attr);
    if (expected === undefined) {
      if (actual === null) return false;
    } else if (actual !== expected) {
      return false;
    }
  }
  return true;
}

function matchSelectorChain(el, chain, root) {
  const tokens = chain.trim().split(/\s+/);
  if (tokens.length === 1) return matchCompoundSelector(el, tokens[0]);
  if (!matchCompoundSelector(el, tokens[tokens.length - 1])) return false;
  let idx = tokens.length - 2;
  let cur = el.parentNode;
  while (cur && cur !== root && idx >= 0) {
    if (matchCompoundSelector(cur, tokens[idx])) idx -= 1;
    cur = cur.parentNode;
  }
  return idx < 0;
}

function parseHtmlInto(html, root, doc) {
  const stack = [root];
  const voidTags = new Set(["IMG", "INPUT", "BR", "HR", "PATH", "CIRCLE", "LINE", "RECT", "ELLIPSE", "POLYGON", "POLYLINE", "STOP"]);
  const tagRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9_-]+)>|<([a-zA-Z0-9_-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = tagRe.exec(html)) !== null) {
    if (m[0].startsWith("<!--")) continue;
    if (m[1]) {
      const closeTag = m[1].toUpperCase();
      for (let i = stack.length - 1; i >= 1; i--) {
        if (stack[i].tagName === closeTag) {
          stack.length = i;
          break;
        }
      }
    } else if (m[2]) {
      const el = new MockElement(m[2], doc);
      const attrStr = m[3] || "";
      const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let am;
      const decodeAttr = (s) =>
        String(s)
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&lt;/g, "<")
          .replace(/&gt;/g, ">")
          .replace(/&amp;/g, "&");
      while ((am = attrRe.exec(attrStr)) !== null) {
        const k = am[1];
        const v = decodeAttr(am[2] ?? am[3] ?? am[4] ?? "");
        el.setAttribute(k, v);
      }
      stack[stack.length - 1].appendChild(el);
      if (!m[4] && !voidTags.has(el.tagName)) {
        stack.push(el);
      }
    } else if (m[5]) {
      const txt = m[5];
      if (txt.trim()) {
        const top = stack[stack.length - 1];
        top._textContent += txt;
      }
    }
  }
}

function createMockDocument() {
  const doc = {
    compatMode: "CSS1Compat",
    documentElement: null,
    body: null,
    head: null,
    listeners: new Map(),
    createElement(tag) { return new MockElement(tag, doc); },
    createElementNS(_ns, tag) { return new MockElement(tag, doc); },
    getElementById(id) {
      const walk = (node) => {
        if (node.id === id) return node;
        for (const ch of node.children) {
          const hit = walk(ch);
          if (hit) return hit;
        }
        return null;
      };
      return walk(doc.body);
    },
    querySelector(sel) { return doc.body.querySelector(sel); },
    querySelectorAll(sel) { return doc.body.querySelectorAll(sel); },
    addEventListener(type, fn) {
      if (!doc.listeners.has(type)) doc.listeners.set(type, []);
      doc.listeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = doc.listeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
  };
  doc.documentElement = new MockElement("html", doc);
  doc.head = new MockElement("head", doc);
  doc.body = new MockElement("body", doc);
  doc.documentElement.appendChild(doc.head);
  doc.documentElement.appendChild(doc.body);
  const app = new MockElement("div", doc);
  app.id = "app";
  doc.body.appendChild(app);
  return doc;
}

// ---------------------------------------------------------------------------
// 3. Live Rust-Backed IPC Dispatcher for Golden User Journeys
// ---------------------------------------------------------------------------
const blocks = new Map();
const ipcCalls = [];
let nextId = 1;

function makeSnapshot() {
  const list = [...blocks.values()];
  const evaluations = {};
  for (const b of list) {
    const samples = findSamplesForExpr(b.expression);
    const out = samples[0]?.output;
    const summary = out?.summary_latex || b.expression;
    const isPw = b.expression.trim().toLowerCase().startsWith("piecewise(");
    const isProof = b.expression.trim().toLowerCase().startsWith("buktikan(");
    const exprTex = isPw
      ? (out?.visual?.cases_latex || "")
      : isProof
        ? ""
        : b.expression;
    evaluations[b.id] = {
      ok: true,
      is_exact: true,
      is_equation: b.expression.includes("=") && !b.expression.includes("\\lim_"),
      expr_latex: exprTex,
      interactive_latex: isPw || isProof ? "" : b.expression,
      display: isProof && summary.includes("Terbukti") ? "Terbukti (Eksak)" : summary,
      latex: summary,
      approx_f64: 1,
      error: null,
      subterms: [],
      atoms: {},
    };
  }
  return {
    blocks: list,
    evaluations,
    board_error: null,
    can_undo: false,
    can_redo: false,
    angle_unit: "rad",
  };
}

function makeBinaryCurves(curveCount) {
  const ptsPerCurve = 16;
  const headerBytes = 4 + curveCount * 8;
  const buf = new ArrayBuffer(headerBytes + curveCount * ptsPerCurve * 2 * 4);
  const view = new DataView(buf);
  view.setUint32(0, curveCount, true);
  let off = 0;
  for (let i = 0; i < curveCount; i++) {
    view.setUint32(4 + i * 8, off, true);
    view.setUint32(4 + i * 8 + 4, off + ptsPerCurve * 2, true);
    off += ptsPerCurve * 2;
  }
  return buf;
}

function liveRustMockInvoke(cmd, args = {}) {
  ipcCalls.push({ cmd, args });
  switch (cmd) {
    case "get_board_snapshot":
    case "set_angle_unit":
      return makeSnapshot();
    case "export_mathra_json":
      return JSON.stringify({ schema_version: 2, blocks: [...blocks.values()] });
    case "import_mathra_json":
      return makeSnapshot();
    case "upsert_board_block": {
      const b = args.block ?? args;
      const id = b.id || `b_j_${nextId++}`;
      blocks.set(id, {
        id,
        x: b.x ?? 100,
        y: b.y ?? 100,
        label: b.label ?? null,
        expression: b.expression ?? "",
        history_trail: b.history_trail ?? [],
        on_board: true,
        is_answer: b.is_answer ?? false,
        is_note: b.is_note ?? false,
        color_tag: b.color_tag ?? null,
        title: b.title ?? null,
        source_block_id: b.source_block_id ?? null,
      });
      return makeSnapshot();
    }
    case "list_block_methods": {
      const expr = args.expression ?? blocks.get(args.id)?.expression ?? "";
      const samples = findSamplesForExpr(expr);
      if (samples.length > 0) {
        return samples.map((s) => ({
          id: s.method_id,
          title: s.method_title,
          subtitle: "Solver Rust aktual",
        }));
      }
      return [];
    }
    case "generate_block_steps": {
      const expr = args.expression ?? blocks.get(args.id)?.expression ?? "";
      const samples = findSamplesForExpr(expr);
      const hit = samples.find((s) => s.method_id === args.methodId) || samples[0];
      assert.ok(hit, `Live Rust sample missing for expr (${expr}) method=${args.methodId}`);
      return hit.output;
    }
    case "inspect_block_actions":
      return { can_split: false, is_equation: false, porogapit_pair: null, mul_pair: null, has_x_var: false };
    case "list_generator_topics":
      return rustExport.topics;
    case "generate_question": {
      const q =
        rustExport.practice_questions.find((item) => item.topic_id === args.topicId)
        || rustExport.practice_questions[0];
      return q;
    }
    case "evaluate_generated_answer":
      return rustExport.practice_evaluations[0];
    case "sample_curves_binary":
      return makeBinaryCurves((args.expressions || []).length || 2);
    case "compute_grid_and_roots":
      return {
        x_grid: { major_step: 1, minor_step: 0.2, major_ticks: [-4, -2, 0, 2, 4] },
        y_grid: { major_step: 1, minor_step: 0.2, major_ticks: [-4, -2, 0, 2, 4] },
        roots: [],
        intersections: [],
        y_intercepts: [],
      };
    case "list_curve_parameters":
      return [];
    case "compute_statistics":
      return {
        summary: {
          count: 5, sum: 15, min: 1, max: 5, range: 4, mean: 3, median: 3,
          modes: [], q1: 2, q3: 4, iqr: 2, whisker_low: 1, whisker_high: 5, outliers: [],
          population_variance: 2, population_std_dev: 1.41, sample_variance: 2.5, sample_std_dev: 1.58,
        },
        histogram: [{ start: 1, end: 5, count: 5 }],
      };
    case "compute_regression":
      return { degree: 1, coefficients: [1, 1], r_squared: 1 };
    case "compute_t_test":
      return {
        count: 5, mean: 3, sample_std_dev: 1.58, mu0: 2, t_stat: 1.41, df: 4,
        p_value_two_tailed: 0.23, ci95_low: 1.0, ci95_high: 5.0, significant_005: false,
      };
    case "compute_normal_prob":
      return { mean: 0, std_dev: 1, mode: "between", x1: -1, x2: 1, z1: -1, z2: 1, probability: 0.6827, percent: 68.27, pdf_x1: 0.242 };
    case "analyze_points_and_vectors":
      return {
        dx_latex: "1", dy_latex: "1", distance_latex: "\\sqrt{2}", distance_f64: 1.414,
        slope_latex: "1", midpoint_latex: "(0.5, 0.5)", line_latex: "y = x", angle_deg: 45,
        resultant_x: 1, resultant_y: 1, resultant_latex: "(1, 1)", dot_latex: "1", vec_angle_deg: 0,
      };
    default:
      return makeSnapshot();
  }
}

// Bundle `src/main.ts` with REAL `katex` intact!
const stubPlugin = {
  name: "journey-stubs",
  setup(build) {
    build.onResolve({ filter: /\.css$/ }, () => ({ path: "css-stub", namespace: "stub" }));
    build.onLoad({ filter: /.*/, namespace: "stub" }, () => ({ contents: "" }));
    build.onResolve({ filter: /^mathlive$/ }, () => ({ path: "mathlive-stub", namespace: "ml" }));
    build.onLoad({ filter: /.*/, namespace: "ml" }, () => ({
      contents: `export class MathfieldElement { static fontsDirectory = ""; static soundsDirectory = null; }`,
    }));
    build.onResolve({ filter: /^@tauri-apps\/api\/core$/ }, () => ({ path: "tauri-stub", namespace: "tauri" }));
    build.onLoad({ filter: /.*/, namespace: "tauri" }, () => ({
      contents: `export const invoke = (...a) => globalThis.__MOCK_INVOKE__(...a);`,
    }));
  },
};

const bundleRes = await esbuild.build({
  entryPoints: [path.join(appDir, "src/main.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  write: false,
  plugins: [stubPlugin],
});

const doc = createMockDocument();
const storage = new Map();
const consoleErrors = [];
const origErr = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(" "));
};

globalThis.__MOCK_INVOKE__ = liveRustMockInvoke;
globalThis.document = doc;
globalThis.CSS = { escape: (s) => String(s).replace(/([^a-zA-Z0-9_-])/g, "\\$1") };
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
};
globalThis.ResizeObserver = class {
  observe() {}
  disconnect() {}
};
globalThis.requestAnimationFrame = (cb) => {
  cb(performance.now());
  return 1;
};
globalThis.window = {
  __TAURI_INTERNALS__: { invoke: liveRustMockInvoke },
  devicePixelRatio: 2,
  innerWidth: 1280,
  innerHeight: 800,
  matchMedia: () => ({ matches: false }),
  addEventListener() {},
  removeEventListener() {},
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
};

await import(`data:text/javascript;base64,${Buffer.from(bundleRes.outputFiles[0].text).toString("base64")}`);
await new Promise((r) => setTimeout(r, 60));

function assertZeroKatexErrors(stageLabel) {
  const errs = doc.querySelectorAll(".katex-error");
  assert.equal(
    errs.length,
    0,
    `[${stageLabel}] Found ${errs.length} .katex-error element(s): ${errs.map((e) => e.textContent).join(" | ")}`,
  );
}

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 1: Plain limit `lim_{x -> 2} (x^2 - 4)/(x - 2)` -> Penuh -> Dari mana?
// ---------------------------------------------------------------------------
const mathInput = doc.getElementById("math-input");
const addBtn = doc.getElementById("btn-add-block");
assert.ok(mathInput && addBtn, "Board composer (#math-input, #btn-add-block) must exist");

mathInput.value = "lim_{x -> 2} (x^2 - 4)/(x - 2)";
addBtn.click();
await new Promise((r) => setTimeout(r, 30));

const lastUpsert1 = [...ipcCalls].reverse().find((c) => c.cmd === "upsert_board_block");
const upsertedExpr1 = lastUpsert1?.args?.block?.expression ?? lastUpsert1?.args?.expression ?? "";
assert.ok(
  upsertedExpr1.includes("\\lim_{x \\to 2}"),
  `Journey 1: plain limit must normalize to \\lim_{x \\to 2}, got: ${upsertedExpr1}`,
);
const limitCard = doc.querySelectorAll(".board-card").find((c) => c.dataset.id === [...blocks.keys()].at(-1));
assert.ok(limitCard, "Journey 1: limit card must render on board");

limitCard.dispatchEvent(new MockEvent("contextmenu", { clientX: 240, clientY: 180 }));
await new Promise((r) => setTimeout(r, 25));
const limitMethodBtn = doc.querySelectorAll(".ctx-method").find((b) => b.dataset.methodId === "calc_limit")
  || doc.querySelector(".ctx-method");
assert.ok(limitMethodBtn, "Journey 1: calc_limit method must appear in card menu");
limitMethodBtn.click();
await new Promise((r) => setTimeout(r, 35));

const limitStepCard = doc.querySelector(".step-float-card");
assert.ok(limitStepCard, "Journey 1: step card must mount");
const fsBtn = limitStepCard.querySelector("[data-step-fs]");
assert.ok(fsBtn, "Journey 1: Penuh fullscreen button must exist");
fsBtn.click();
assert.ok(limitStepCard.classList.contains("is-fullscreen"), "Journey 1: step card must enter Penuh mode");
assert.ok(limitStepCard.querySelector("[data-step-zoom-inc]"), "Journey 1: Penuh mode must show A+ zoom control");

// Switch to Semua so all steps are visible, then open Dari mana?
limitStepCard.querySelector("[data-sp-all]")?.click();
const limitSubToggle = limitStepCard.querySelector("[data-sp-sub-toggle]");
assert.ok(limitSubToggle, "Journey 1: L'Hopital step must expose Dari mana? toggle");
limitSubToggle.click();
const limitSublist = limitStepCard.querySelector("[data-step-sublist]");
assert.ok(limitSublist && !limitSublist.hidden, "Journey 1: Dari mana? sublist must open cleanly");
assert.equal(
  limitSublist.querySelectorAll(".step-sub-item").length,
  3,
  `Journey 1: expected 3 L'Hopital sub-steps, got ${limitSublist.querySelectorAll(".step-sub-item").length}`,
);
assertZeroKatexErrors("Journey 1: Limit L'Hopital Penuh + Dari mana?");
fsBtn.click();
limitStepCard.querySelector("[data-step-close]")?.click();

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 2: KABATAKU fraction `\frac{5}{6} + \frac{3}{4} + \frac{18}{24}` -> Dari mana?
// ---------------------------------------------------------------------------
mathInput.value = "\\frac{5}{6} + \\frac{3}{4} + \\frac{18}{24}";
addBtn.click();
await new Promise((r) => setTimeout(r, 30));

const kabaCard = doc.querySelectorAll(".board-card").find((c) => c.dataset.id === [...blocks.keys()].at(-1));
assert.ok(kabaCard, "Journey 2: KABATAKU fraction card must render on board");
kabaCard.dispatchEvent(new MockEvent("contextmenu", { clientX: 280, clientY: 220 }));
await new Promise((r) => setTimeout(r, 25));
const kabaMethodBtn = doc.querySelectorAll(".ctx-method").find((b) => b.dataset.methodId === "expr_kabataku")
  || doc.querySelector(".ctx-method");
assert.ok(kabaMethodBtn, "Journey 2: expr_kabataku method must appear");
kabaMethodBtn.click();
await new Promise((r) => setTimeout(r, 35));

const kabaStepCard = doc.querySelector(".step-float-card");
assert.ok(kabaStepCard, "Journey 2: KABATAKU step card must mount");
kabaStepCard.querySelector("[data-sp-all]")?.click();
// Uncollapse text details if collapsed in Semua mode
const collapseBtn = kabaStepCard.querySelector(".steps-details-toggle");
if (collapseBtn) collapseBtn.click();

assert.ok(
  kabaStepCard.textContent.includes("Sederhanakan pecahan"),
  "Journey 2: KABATAKU fraction reduction must display label 'Sederhanakan pecahan'",
);
const kabaSubToggles = kabaStepCard.querySelectorAll("[data-sp-sub-toggle]");
assert.ok(kabaSubToggles.length >= 2, `Journey 2: expected >= 2 Dari mana? toggles on fraction KABATAKU, got ${kabaSubToggles.length}`);
kabaSubToggles.forEach((btn) => btn.click());
const openSublists = kabaStepCard.querySelectorAll("[data-step-sublist]").filter((el) => !el.hidden);
assert.ok(openSublists.length >= 2, "Journey 2: clicking Dari mana? toggles must reveal fraction sub-steps");
assertZeroKatexErrors("Journey 2: KABATAKU Fraction Dari mana?");
kabaStepCard.querySelector("[data-step-close]")?.click();

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 3: Sektor Latihan -> pilih planet -> jawab -> Buka di Papan
// ---------------------------------------------------------------------------
doc.querySelector('.mode-tab[data-tab="practice"]').click();
assert.ok(doc.getElementById("panel-practice").classList.contains("active"), "Journey 3: Latihan tab must activate");
const practiceNodes = doc.querySelectorAll("#practice-nodes-layer .cosmic-node");
assert.ok(practiceNodes.length >= 4, "Journey 3: Sektor Latihan must spawn cosmic nodes");

practiceNodes[0].click();
await new Promise((r) => setTimeout(r, 25));
const bubbleHost = doc.getElementById("practice-bubble-host");
assert.equal(bubbleHost.hidden, false, "Journey 3: Callout bubble must open on node click");
assertZeroKatexErrors("Journey 3: Sektor Latihan Callout Bubble");

// Pick the real correct option from the generated question!
const lastGenCall = [...ipcCalls].reverse().find((c) => c.cmd === "generate_question");
const activeQ = rustExport.practice_questions.find((q) => q.topic_id === lastGenCall?.args?.topicId)
  || rustExport.practice_questions[0];
const correctBtn = bubbleHost.querySelector(`[data-opt-idx="${activeQ.correct_index}"]`);
assert.ok(correctBtn, "Journey 3: correct option button must exist");
correctBtn.click();
await new Promise((r) => setTimeout(r, 20));
assert.ok(
  doc.getElementById("practice-progress-label").textContent.includes("1/"),
  `Journey 3: progress must advance after answering, got: ${doc.getElementById("practice-progress-label").textContent}`,
);

const beforeOpenBoard = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
const openBoardBtn = bubbleHost.querySelector("[data-open-board]");
assert.ok(openBoardBtn, "Journey 3: Buka di Papan button must exist");
openBoardBtn.click();
await new Promise((r) => setTimeout(r, 35));
assert.ok(doc.getElementById("panel-board").classList.contains("active"), "Journey 3: must switch back to Papan tab");
const afterOpenBoard = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
assert.equal(afterOpenBoard, beforeOpenBoard + 1, "Journey 3: Buka di Papan must upsert question card onto board");
assertZeroKatexErrors("Journey 3: Return to Board from Sektor Latihan");

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 4: Keypad -> Tab Templat -> cari & klik templat -> isi math-input
// ---------------------------------------------------------------------------
const tplTabBtn = doc.querySelector('.keypad-tab[data-kpad="templates"]');
assert.ok(tplTabBtn, "Journey 4: Keypad Templat tab button must exist");
tplTabBtn.click();
const tplPane = doc.querySelector('.keypad-pane[data-kpane="templates"]');
assert.ok(tplPane?.classList.contains("active"), "Journey 4: Templat pane must activate on tab click");
const allTplCards = doc.querySelectorAll("#keypad-tpl-list .keypad-tpl-card");
assert.ok(allTplCards.length >= 20, `Journey 4: expected >= 20 template cards, got ${allTplCards.length}`);

const tplSearch = doc.getElementById("keypad-tpl-search");
assert.ok(tplSearch, "Journey 4: Templat search input must exist");
tplSearch.value = "proglin";
tplSearch.dispatchEvent(new MockEvent("input"));
const filteredTplCards = doc.querySelectorAll("#keypad-tpl-list .keypad-tpl-card");
assert.equal(filteredTplCards.length, 2, `Journey 4: search 'proglin' should match 2 canonical cards, got ${filteredTplCards.length}`);
filteredTplCards[0].click();
const mathInputEl = doc.getElementById("math-input");
assert.ok(
  String(mathInputEl?.value || "").startsWith("proglin("),
  `Journey 4: clicking proglin template must populate math-input, got: ${mathInputEl?.value}`,
);
tplSearch.value = "";
tplSearch.dispatchEvent(new MockEvent("input"));
assertZeroKatexErrors("Journey 4: Keypad Templat insertion");

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 5: Studio Grafik -> Kurva Implisit & Daerah Arsiran 2D
// ---------------------------------------------------------------------------
const graphPresetBtns = doc.querySelectorAll(".graph-preset-chip");
const circlePresetBtn = graphPresetBtns.find((b) => b.dataset.gpreset === "x^2 + y^2 = 16");
assert.ok(circlePresetBtn, "Journey 5: Lingkaran preset button must exist");
circlePresetBtn.click();
await new Promise((r) => setTimeout(r, 35));
assert.ok(doc.getElementById("panel-graph").classList.contains("active"), "Journey 5: Grafik tab must activate");
assert.ok(
  doc.querySelector("#curve-list .curve-kind-badge.is-implicit"),
  "Journey 5: Lingkaran preset must display Implisit badge",
);
assertZeroKatexErrors("Journey 5: Studio Grafik implicit circle");

const shadePresetBtn = graphPresetBtns.find((b) => b.dataset.gpreset === "x^2 + y^2 <= 9");
assert.ok(shadePresetBtn, "Journey 5: Arsir preset button must exist");
shadePresetBtn.click();
await new Promise((r) => setTimeout(r, 35));
assert.ok(
  doc.querySelector("#curve-list .curve-kind-badge.is-inequality_2d"),
  "Journey 5: Arsir preset must display Arsir badge",
);
assertZeroKatexErrors("Journey 5: Studio Grafik 2D inequality shading");

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 6: Composer Multi-Baris SPLDV (+ Baris) + 6 Target Cari Nilai + Zoom/Fokus/abc
// ---------------------------------------------------------------------------
doc.querySelector('.mode-tab[data-tab="board"]')?.click();
await new Promise((r) => setTimeout(r, 20));
const addPremiseBtn = doc.getElementById("btn-composer-add-premise");
const addTargetBtn = doc.getElementById("btn-composer-add-target");
const intentPillEl = doc.getElementById("composer-intent-pill");
const zoomInBtn = doc.getElementById("btn-composer-zoom-in");
const focusBtn = doc.getElementById("btn-composer-focus");
const kbdAbcBtn = doc.getElementById("btn-kbd");
const abcPaneEl = doc.getElementById("keypad-abc-pane");
const keypadBodyEl = doc.getElementById("keypad-body");
assert.ok(addPremiseBtn && addTargetBtn && intentPillEl && zoomInBtn && focusBtn && kbdAbcBtn, "Journey 6: Composer controls must exist");

// 6A. Physical keyboard regression on Desktop (1280x800):
// Click wrapper -> focus #math-input -> type chars via keydown/input -> + Baris -> auto-focus -> type row 2 -> Enter submit
function typePhysicalKeys(targetDoc, text) {
  const active = targetDoc.activeElement;
  assert.ok(active && active.tagName === "MATH-FIELD", `Expected focused <math-field>, got: ${active?.tagName || "none"}`);
  assert.notEqual(active.readOnly, true, "Focused <math-field> must not be readOnly");
  assert.notEqual(active.disabled, true, "Focused <math-field> must not be disabled");
  assert.notEqual(active.getAttribute("inputmode"), "none", "Desktop <math-field> must not force inputmode=none");
  assert.equal(active.mathVirtualKeyboardPolicy, "manual", "<math-field> must keep mathVirtualKeyboardPolicy='manual'");
  for (const ch of text) {
    const kd = new MockEvent("keydown", { key: ch, bubbles: true, cancelable: true });
    const allowed = active.dispatchEvent(kd);
    assert.equal(allowed, true, `Physical key '${ch}' must not be preventDefault()-blocked in Composer`);
    active.value = `${active.value ?? ""}${ch}`;
    active.dispatchEvent(new MockEvent("input", { bubbles: true }));
  }
}

mathInput.value = "";
doc.getElementById("composer-premise-0")?.click();
assert.equal(doc.activeElement, mathInput, "Journey 6: clicking Composer row wrapper must focus #math-input");
typePhysicalKeys(doc, "2*x + 3*y = 12");
assert.equal(mathInput.value, "2*x + 3*y = 12", "Journey 6: physical typing must populate row 1");

addPremiseBtn.click();
const extraPremises = doc.querySelectorAll("#composer-premises-extra math-field");
assert.equal(extraPremises.length, 1, "Journey 6: + Baris must add second premise field");
assert.equal(doc.activeElement, extraPremises[0], "Journey 6: + Baris must auto-focus the new row for physical typing");
typePhysicalKeys(doc, "x - y = 1");
assert.equal(extraPremises[0].value, "x - y = 1", "Journey 6: physical typing must populate row 2 after + Baris");
assert.equal(intentPillEl.hidden, false, "Journey 6: Live Intent Pill must show for 2-row SPLDV");
assert.ok(intentPillEl.textContent.includes("Sistem Persamaan"), `Journey 6: expected Sistem Persamaan pill, got: ${intentPillEl.textContent}`);

// Plain Enter on active row submits SPLDV cleanly
extraPremises[0].dispatchEvent(new MockEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
await new Promise((r) => setTimeout(r, 35));
const lastUpsertSpldv = [...ipcCalls].reverse().find((c) => c.cmd === "upsert_board_block");
const spldvExpr = lastUpsertSpldv?.args?.block?.expression ?? "";
assert.equal(spldvExpr, "2*x + 3*y = 12 ; x - y = 1", `Journey 6: SPLDV must compile cleanly with ' ; ', got: ${spldvExpr}`);
const spldvCard = doc.querySelectorAll(".board-card").find((c) => c.dataset.id === [...blocks.keys()].at(-1));
assert.ok(spldvCard, "Journey 6: SPLDV card must mount on board");
spldvCard.dispatchEvent(new MockEvent("contextmenu", { clientX: 220, clientY: 160 }));
await new Promise((r) => setTimeout(r, 25));
const spldvMethod = doc.querySelector(".ctx-method");
assert.ok(spldvMethod, "Journey 6: SPLDV solver method must appear");
spldvMethod.click();
await new Promise((r) => setTimeout(r, 35));
assertZeroKatexErrors("Journey 6: SPLDV via multi-line Composer");

// 6B. Add 6 Cari nilai rows, test Zoom A+, Focus mode, and abc panel (no MathLive virtual keyboard popup)
mathInput.value = "x + y = 5";
mathInput.dispatchEvent(new MockEvent("input"));
for (let i = 0; i < 6; i += 1) {
  addTargetBtn.click();
}
const targetFields = doc.querySelectorAll("#composer-targets-list math-field");
assert.equal(targetFields.length, 6, "Journey 6: + Cari nilai must support 6 target rows");
assert.ok(intentPillEl.textContent.includes("Cari nilai"), `Journey 6: expected Cari nilai pill, got: ${intentPillEl.textContent}`);
zoomInBtn.click();
assert.ok(Number(doc.getElementById("composer-shell")?.style.getPropertyValue("--composer-zoom")) > 1.0, "Journey 6: A+ must raise --composer-zoom");
focusBtn.click();
assert.equal(keypadBodyEl.hidden, true, "Journey 6: Focus mode must collapse keypad body");
focusBtn.click();
assert.equal(keypadBodyEl.hidden, false, "Journey 6: Exiting Focus mode must restore keypad body");
kbdAbcBtn.click();
assert.equal(abcPaneEl.hidden, false, "Journey 6: ⌨ abc must open built-in Alpha & Greek pane");
assert.equal(Boolean(globalThis.window.mathVirtualKeyboard?.visible), false, "Journey 6: MathLive virtual keyboard must stay closed");
kbdAbcBtn.click();
assert.equal(abcPaneEl.hidden, true, "Journey 6: toggling ⌨ abc again closes Alpha pane");

// 6C. End-to-end Diketahui -> Cari nilai submit (multi-target) -> Jika/Cari cards on Board -> Solve!
const upsertsBeforeCond = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
mathInput.value = "x + 1/x = 4";
mathInput.dispatchEvent(new MockEvent("input"));
targetFields[0].value = "x^2 + 1/x^2";
targetFields[1].value = "x^4 + 1/x^4";
addBtn.click();
await new Promise((r) => setTimeout(r, 45));
const upsertsAfterCond = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
assert.equal(
  upsertsAfterCond - upsertsBeforeCond,
  2,
  `Journey 6: submitting 2 filled Cari nilai targets must create 2 conditional cards, created ${upsertsAfterCond - upsertsBeforeCond}`,
);
const condCard = doc
  .querySelectorAll(".board-card")
  .find((c) => blocks.get(c.dataset.id)?.expression === "jika(x + 1/x = 4, x^2 + 1/x^2)")
  || doc.querySelectorAll(".board-card").find((c) => c.querySelector(".cond-card-block"));
assert.ok(condCard, "Journey 6: conditional card must render structured Jika/Cari block on Board");
assert.ok(
  condCard.textContent.includes("Jika") && condCard.textContent.includes("Cari"),
  "Journey 6: conditional card must show human-readable Jika and Cari labels",
);
// Open context menu on conditional card and run Rust-exported conditional solver steps!
condCard.dispatchEvent(new MockEvent("contextmenu", { clientX: 250, clientY: 180 }));
await new Promise((r) => setTimeout(r, 50));
const condMethod = doc.querySelector(".ctx-method");
assert.ok(condMethod, "Journey 6: conditional solver method must appear in card menu");
condMethod.click();
await new Promise((r) => setTimeout(r, 35));
assertZeroKatexErrors("Journey 6: end-to-end Diketahui -> Cari nilai multi-target + Jika/Cari cards");

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 7: Program Linear End-to-End (Composer + Maks/Min -> Kartu Papan -> Grafik 2D)
// ---------------------------------------------------------------------------
doc.querySelector('.mode-tab[data-tab="board"]')?.click();
await new Promise((r) => setTimeout(r, 20));
mathInput.value = "x + y <= 10";
mathInput.dispatchEvent(new MockEvent("input", { bubbles: true }));
addPremiseBtn.click();
const lpExtra1 = doc.querySelectorAll("#composer-premises-extra math-field");
lpExtra1[0].value = "2x + y <= 16";
lpExtra1[0].dispatchEvent(new MockEvent("input", { bubbles: true }));
addPremiseBtn.click();
const lpExtra2 = doc.querySelectorAll("#composer-premises-extra math-field");
lpExtra2[1].value = "x >= 0";
lpExtra2[1].dispatchEvent(new MockEvent("input", { bubbles: true }));
addPremiseBtn.click();
const lpExtra3 = doc.querySelectorAll("#composer-premises-extra math-field");
lpExtra3[2].value = "y >= 0";
lpExtra3[2].dispatchEvent(new MockEvent("input", { bubbles: true }));
addTargetBtn.click();
const lpTargetFields = doc.querySelectorAll("#composer-targets-list math-field");
lpTargetFields[0].value = "3x + 4y";
lpTargetFields[0].dispatchEvent(new MockEvent("input", { bubbles: true }));

const lpGoalGroup = doc.getElementById("composer-proglin-goal");
const lpMaksBtn = doc.getElementById("btn-proglin-maks");
const lpMinBtn = doc.getElementById("btn-proglin-min");
assert.ok(lpGoalGroup && lpMaksBtn && lpMinBtn, "Journey 7: Proglin Maks/Min toggle must exist");
assert.equal(lpGoalGroup.hidden, false, "Journey 7: Proglin Maks/Min toggle must become visible");
assert.ok(
  intentPillEl.textContent.includes("Program Linear"),
  `Journey 7: expected Program Linear intent pill, got: ${intentPillEl.textContent}`,
);
// Test toggling Min -> Maks cleanly
lpMinBtn.click();
assert.equal(lpMinBtn.getAttribute("aria-pressed"), "true");
lpMaksBtn.click();
assert.equal(lpMaksBtn.getAttribute("aria-pressed"), "true");

const upsertsBeforeLp = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
doc.getElementById("btn-add-block")?.click();
await new Promise((r) => setTimeout(r, 35));
const upsertsAfterLp = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
assert.equal(upsertsAfterLp - upsertsBeforeLp, 1, "Journey 7: submitting Proglin must create 1 card");

const proglinCard = doc.querySelectorAll(".board-card").find((c) => c.querySelector(".proglin-card-block"));
assert.ok(proglinCard, "Journey 7: Proglin card must render structured Kendala/Maksimalkan block on Board");
assert.ok(
  proglinCard.textContent.includes("Kendala") && proglinCard.textContent.includes("Maksimalkan"),
  "Journey 7: Proglin card must display human-readable Kendala and Maksimalkan labels",
);
const jumpGraphBtn = proglinCard.querySelector(".proglin-graph-jump-btn");
assert.ok(jumpGraphBtn, "Journey 7: Proglin card must show 'Lihat Daerah di Grafik ↗' button");
jumpGraphBtn.click();
await new Promise((r) => setTimeout(r, 45));
assert.ok(doc.getElementById("panel-graph").classList.contains("active"), "Journey 7: clicking 'Lihat Daerah di Grafik ↗' must switch to Grafik tab");
const lpCurveRows = doc.querySelectorAll("#curve-list .curve-row");
assert.equal(lpCurveRows.length, 4, `Journey 7: all 4 Proglin constraints must load into Grafik curve list, got ${lpCurveRows.length}`);
assertZeroKatexErrors("Journey 7: Proglin Composer -> Board Card -> 2D Graph bridge");

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 8: Kamera Presisi (Wheel Pan + Ctrl+Wheel Cap), Anti-Overlap Cara Hitung, & Lencana Baru/Terbaru
// ---------------------------------------------------------------------------
doc.querySelector('.mode-tab[data-tab="board"]')?.click();
await new Promise((r) => setTimeout(r, 20));
const boardStageEl = doc.getElementById("canvas-stage");
const btnZoomOutJ8 = doc.getElementById("btn-zoom-out");
const btnZoomInJ8 = doc.getElementById("btn-zoom-in");
const btnResetJ8 = doc.getElementById("btn-reset-view");
const btnFitJ8 = doc.getElementById("btn-board-fit");
const btnLatestJ8 = doc.getElementById("btn-board-latest");
assert.ok(boardStageEl && btnZoomOutJ8 && btnZoomInJ8 && btnResetJ8 && btnFitJ8 && btnLatestJ8, "Journey 8: camera bar buttons must exist");
assert.equal(btnFitJ8.textContent.trim(), "Fit", "Journey 8: Fit button label should be 'Fit'");
assert.equal(btnLatestJ8.textContent.trim(), "Terbaru", "Journey 8: Latest button label should be 'Terbaru'");
assert.equal(btnLatestJ8.disabled, false, "Journey 8: Terbaru button must be active after creating cards");

// Reset zoom to 100%, then verify plain wheel pans without changing zoom
btnResetJ8.click();
assert.equal(btnResetJ8.textContent.trim(), "100%", "Journey 8: reset view must set 100%");
boardStageEl.dispatchEvent(new MockEvent("wheel", { deltaX: 0, deltaY: 120, ctrlKey: false, clientX: 400, clientY: 300 }));
await new Promise((r) => setTimeout(r, 30));
assert.equal(btnResetJ8.textContent.trim(), "100%", "Journey 8: plain wheel must pan board, NOT zoom");

// Extreme Ctrl + wheel deltaY=-2000 must zoom smoothly <= 112% (never jump to 220%+)
boardStageEl.dispatchEvent(new MockEvent("wheel", { deltaX: 0, deltaY: -2000, ctrlKey: true, clientX: 400, clientY: 300 }));
await new Promise((r) => setTimeout(r, 30));
const pctAfterCtrlWheel = Number.parseInt(btnResetJ8.textContent.replace("%", ""), 10);
assert.ok(
  pctAfterCtrlWheel > 100 && pctAfterCtrlWheel <= 112,
  `Journey 8: extreme Ctrl+wheel must cap zoom step <= 112%, got ${pctAfterCtrlWheel}%`,
);

// Camera bar step buttons -, +, 100%, Fit, Terbaru
btnZoomInJ8.click();
btnZoomOutJ8.click();
btnResetJ8.click();
assert.equal(btnResetJ8.textContent.trim(), "100%");
btnFitJ8.click();
btnLatestJ8.click();
await new Promise((r) => setTimeout(r, 30));

// Latest card created in Journey 7 must carry the "Baru" badge
assert.ok(
  doc.querySelector(".card-new-badge")?.textContent.trim() === "Baru",
  "Journey 8: latest created card must show 'Baru' badge",
);

// === Golden Journey 9: Mode Buktikan Identitas & Fungsi Sebagian (Piecewise) -> Lihat di Grafik 2D ===
{
  const mfJ9 = doc.getElementById("math-input");
  const intentPillJ9 = doc.getElementById("composer-intent-pill");
  const btnAddPremiseJ9 = doc.getElementById("btn-composer-add-premise");
  const btnTaruhJ9 = doc.getElementById("btn-add-block");
  assert.ok(mfJ9 && intentPillJ9 && btnAddPremiseJ9 && btnTaruhJ9, "Journey 9: composer controls must exist");

  // 9A. Put a Buktikan card via Live Intent Pill toggle on a single equation
  mfJ9.value = "(x + 1)^2 - (x - 1)^2 = 4*x";
  mfJ9.dispatchEvent(new MockEvent("input", { bubbles: true }));
  assert.equal(intentPillJ9.hidden, false, "Journey 9: single equation must reveal Live Intent Pill");
  intentPillJ9.click();
  assert.equal(intentPillJ9.dataset.intentKind, "proof", "Journey 9: clicking pill on single equation must switch to proof mode");
  btnTaruhJ9.click();
  await new Promise((r) => setTimeout(r, 40));

  const proofBlock = [...blocks.values()].find((b) => b.expression.startsWith("buktikan("));
  assert.ok(proofBlock, "Journey 9: Buktikan mode must compile to canonical buktikan(lhs, rhs)");
  assert.ok(doc.querySelector(".proof-card-tag")?.textContent?.includes("Buktikan"), "Journey 9: proof card must render Buktikan badge");
  assert.ok(doc.querySelector(".proof-status-pill.is-proven"), "Journey 9: proven identity must render Terbukti WCAG pill");

  // 9B. Put a Piecewise card using 2 stacked `<expr> | <cond>` rows -> auto-detects Fungsi Sebagian
  mfJ9.value = "x^2 | x < 0";
  mfJ9.dispatchEvent(new MockEvent("input", { bubbles: true }));
  btnAddPremiseJ9.click();
  const extraPwMfs = doc.querySelectorAll("#composer-premises-extra math-field");
  assert.ok(extraPwMfs.length >= 1, "Journey 9: extra piecewise premise row must exist");
  extraPwMfs[0].value = "2x + 1 | x >= 0";
  extraPwMfs[0].dispatchEvent(new MockEvent("input", { bubbles: true }));
  assert.equal(intentPillJ9.dataset.intentKind, "piecewise", "Journey 9: 2 branch rows must auto-detect piecewise mode");
  btnTaruhJ9.click();
  await new Promise((r) => setTimeout(r, 40));

  const pwBlock = [...blocks.values()].find((b) => b.expression.startsWith("piecewise("));
  assert.ok(pwBlock, "Journey 9: Piecewise mode must compile to canonical piecewise(...)");
  assert.ok(doc.querySelector(".piecewise-card-cases"), "Journey 9: Piecewise card must render cases block");
  const pwGraphBtn = doc.querySelector("[data-piecewise-graph-open]");
  assert.ok(pwGraphBtn, "Journey 9: Piecewise card must expose Lihat di Grafik ↗ button");
  pwGraphBtn.click();
  await new Promise((r) => setTimeout(r, 60));

  const pwOverlay = doc.getElementById("graph-piecewise-overlay");
  assert.ok(pwOverlay && !pwOverlay.hidden, "Journey 9: Clicking Lihat di Grafik ↗ must mount #graph-piecewise-overlay");
  assert.ok(pwOverlay.querySelector(".graph-pw-marker.is-closed"), "Journey 9: Piecewise graph overlay must show filled ● marker");
  assert.ok(pwOverlay.querySelector(".graph-pw-marker.is-open"), "Journey 9: Piecewise graph overlay must show hollow ○ marker");
}

// ---------------------------------------------------------------------------
// GOLDEN JOURNEY 10: Tahap 2C Linear Pedagogy (`8665 - 6954 = x`) + Dari mana? + Salin Langkah
// ---------------------------------------------------------------------------
{
  doc.querySelector('.mode-tab[data-tab="board"]')?.click();
  await new Promise((r) => setTimeout(r, 20));
  mathInput.value = "8665 - 6954 = x";
  mathInput.dispatchEvent(new MockEvent("input", { bubbles: true }));
  addBtn.click();
  await new Promise((r) => setTimeout(r, 35));

  const linCard = doc
    .querySelectorAll(".board-card")
    .find((c) => blocks.get(c.dataset.id)?.expression === "8665 - 6954 = x");
  assert.ok(linCard, "Journey 10: 8665 - 6954 = x card must render on board");
  linCard.dispatchEvent(new MockEvent("contextmenu", { clientX: 260, clientY: 200 }));
  await new Promise((r) => setTimeout(r, 30));
  const linMethod =
    doc.querySelectorAll(".ctx-method").find((b) => b.dataset.methodId === "linear_balance") ||
    doc.querySelector(".ctx-method");
  assert.ok(linMethod, "Journey 10: linear_balance method must appear for 8665 - 6954 = x");
  linMethod.click();
  await new Promise((r) => setTimeout(r, 40));

  const linStepCard = doc.querySelectorAll(".step-float-card").at(-1);
  assert.ok(linStepCard, "Journey 10: linear step card must mount");
  linStepCard.querySelector("[data-sp-all]")?.click();
  const txtToggle = linStepCard.querySelector("[data-sp-text-toggle]");
  if (txtToggle && !txtToggle.classList.contains("is-hidden")) txtToggle.click();

  const step0 = linStepCard.querySelector('.step-row[data-step-idx="0"]');
  assert.ok(
    step0 && step0.textContent.includes("8665") && step0.textContent.includes("6954"),
    "Journey 10: Step 1 must preserve raw 8665 - 6954",
  );
  const subToggle = linStepCard.querySelector("[data-sp-sub-toggle]");
  assert.ok(subToggle, "Journey 10: Step 2 must expose Dari mana? toggle");
  subToggle.click();
  const subList = linStepCard.querySelector("[data-step-sublist]");
  assert.ok(subList && !subList.hidden, "Journey 10: Dari mana? sub-steps must expand");

  const itemCopyBtns = linStepCard.querySelectorAll("[data-step-item-copy]");
  assert.ok(itemCopyBtns.length >= 2, "Journey 10: per-step copy buttons must render inside .step-row");
  let capturedClip = "";
  const prevNav = globalThis.navigator;
  try {
    Object.defineProperty(globalThis, "navigator", {
      value: {
        ...(prevNav || {}),
        clipboard: {
          writeText: async (t) => {
            capturedClip = String(t);
          },
        },
      },
      configurable: true,
    });
  } catch {
    // fallback if navigator is non-configurable
  }
  const step2CopyBtn = itemCopyBtns[1];
  step2CopyBtn.click();
  await new Promise((r) => setTimeout(r, 15));
  assert.equal(step2CopyBtn.dataset.copied, "1", "Journey 10: per-step copy click must set copied feedback");
  const lastClipIpc = [...ipcCalls].reverse().find((c) => c.cmd === "write_system_clipboard");
  const copiedText = String(lastClipIpc?.args?.text ?? capturedClip ?? "");
  assert.equal(
    copiedText,
    "1711 = x",
    `Journey 10: copying Step 2 must yield pure formula '1711 = x' without prose or ':', got '${copiedText}'`,
  );

  // Paste copied pure formula directly onto Board -> must create a valid card with 0 parse error!
  const beforePasteCount = blocks.size;
  mathInput.value = copiedText;
  mathInput.dispatchEvent(new MockEvent("input", { bubbles: true }));
  addBtn.click();
  await new Promise((r) => setTimeout(r, 35));
  assert.equal(blocks.size, beforePasteCount + 1, "Journey 10: pasting copied single-step formula must add card to board");
  const pastedCard = doc
    .querySelectorAll(".board-card")
    .find((c) => blocks.get(c.dataset.id)?.expression === "1711 = x");
  assert.ok(pastedCard, "Journey 10: pasted card '1711 = x' must mount on board");
  assert.ok(
    !pastedCard.textContent.includes("Perlu dicek") && !pastedCard.textContent.includes("parse error"),
    `Journey 10: pasted single-step formula must evaluate cleanly without parse error, got: ${pastedCard.textContent}`,
  );

  const copyAllBtn = linStepCard.querySelector("[data-sp-copy-all]");
  assert.ok(copyAllBtn, "Journey 10: Salin semua button must render in .step-player-bar");
  copyAllBtn.click();
  assert.equal(copyAllBtn.dataset.copied, "1", "Journey 10: Salin semua click must set copied feedback");

  // Acak Latar button inside Alat bar regenerates & persists mathra_backdrop_seed
  const shuffleBgBtn = doc.getElementById("btn-shuffle-bg");
  assert.ok(shuffleBgBtn, "Journey 10: Acak Latar button must exist in Alat bar");
  shuffleBgBtn.click();
  const s1 = storage.get("mathra_backdrop_seed");
  assert.ok(s1 && Number(s1) > 0, `Journey 10: Acak Latar must save mathra_backdrop_seed, got: ${s1}`);
  shuffleBgBtn.click();
  const s2 = storage.get("mathra_backdrop_seed");
  assert.notEqual(s2, s1, "Journey 10: clicking Acak Latar again must pick a new backdrop seed");
  assertZeroKatexErrors("Journey 10: Linear pedagogy + Dari mana? + Step Copy + Acak Latar");
}

assert.equal(consoleErrors.length, 0, `Console errors during Golden Journeys: ${consoleErrors.join(" | ")}`);

// ---------------------------------------------------------------------------
// 4. Multi-Viewport Layout Guard (1280x800 Desktop & 360x800 Mobile Android)
// ---------------------------------------------------------------------------
function readCssWithImports(entryPath, seen = new Set()) {
  const abs = path.resolve(entryPath);
  if (seen.has(abs)) return "";
  seen.add(abs);
  const raw = fs.readFileSync(abs, "utf8");
  const dir = path.dirname(abs);
  return raw.replace(/@import\s+["']([^"']+)["']\s*;/g, (_m, rel) =>
    readCssWithImports(path.resolve(dir, rel), seen),
  );
}

// 4A. Offline Responsive CSS & Geometry Guard (always runs)
const cssText = readCssWithImports(path.join(appDir, "src/styles.css"));
assert.ok(/@media\s*\(\s*max-width:\s*(?:768|640|600|520|480)px\s*\)/.test(cssText), "Mobile responsive media queries must exist in styles.css");
assert.ok(/env\(safe-area-inset-bottom/.test(cssText), "Mobile safe-area-inset-bottom padding must exist in styles.css");
assert.ok(/\.step-float-card\.is-fullscreen/.test(cssText), "Fullscreen Penuh modal layout rules must exist in styles.css");
assert.ok(/\.practice-callout-overlay/.test(cssText), "Practice callout responsive overlay rules must exist in styles.css");
assert.ok(/\.keypad-pane-templates/.test(cssText), "Keypad Templat pane responsive styles must exist in styles.css");
assert.ok(/\.keypad-tpl-list/.test(cssText), "Keypad Templat scrollable list styles must exist in styles.css");
assert.ok(/\.step-row-copy-btn/.test(cssText), "Per-step copy button styles must exist in styles.css");
assert.ok(/\.step-player-btn\.is-copy-all/.test(cssText), "Copy-all step player button styles must exist in styles.css");
assert.ok(/body\.is-camera-moving/.test(cssText), "Camera performance mode (.is-camera-moving) styles must exist in styles.css");
assert.ok(/body\.is-camera-dragging/.test(cssText), "Camera drag hit-test guard (.is-camera-dragging) styles must exist in styles.css");

// Verify practiceSector framing at both 1280x800 and 360x800 without clipping or overflow
const { generateSectorLayout, computeOverviewCameraTransform } = await (async () => {
  const psRes = await esbuild.build({
    entryPoints: [path.join(appDir, "src/ui/practiceSector.ts")],
    bundle: true,
    format: "esm",
    platform: "neutral",
    write: false,
    plugins: [stubPlugin],
  });
  return import(`data:text/javascript;base64,${Buffer.from(psRes.outputFiles[0].text).toString("base64")}`);
})();

for (const vp of [
  { name: "Desktop 1280x800", width: 1280, height: 800 },
  { name: "Mobile 360x800", width: 360, height: 800 },
]) {
  const cfg = {
    topicIds: rustExport.topics.map((t) => t.topic_id),
    difficulty: "medium",
    nodeCount: 6,
    defaultMode: "multiple_choice",
  };
  const layout = generateSectorLayout(cfg, 2026, vp.width, vp.height, rustExport.topics, true);
  assert.equal(layout.nodes.length, 6, `${vp.name}: expected 6 sector nodes`);
  const cam = computeOverviewCameraTransform(layout.worldW, layout.worldH, vp.width, vp.height);
  assert.ok(Number.isFinite(cam.scale) && cam.scale > 0.25 && cam.scale <= 1.25, `${vp.name}: invalid overview scale ${cam.scale}`);
  for (const n of layout.nodes) {
    assert.ok(Number.isFinite(n.x) && n.x >= 4 && n.x <= 96, `${vp.name}: node x% out of safe bounds (${n.x})`);
    assert.ok(Number.isFinite(n.y) && n.y >= 8 && n.y <= 94, `${vp.name}: node y% out of safe bounds (${n.y})`);
    const sx = cam.tx + n.wx * cam.scale;
    const sy = cam.ty + n.wy * cam.scale;
    assert.ok(sx >= 0 && sx <= vp.width, `${vp.name}: node screen X=${sx.toFixed(1)} outside [0..${vp.width}]`);
    assert.ok(sy >= 0 && sy <= vp.height, `${vp.name}: node screen Y=${sy.toFixed(1)} outside [0..${vp.height}]`);
  }
}

// 4B. Real Headless Chromium CDP Multi-Viewport Layout Check (auto-runs when Chrome/Chromium is present)
function findChromiumBinary() {
  const candidates = [
    process.env.MATHRA_CHROME_BIN,
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function reserveFreeLocalPort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const port = typeof addr === "object" && addr ? addr.port : 0;
      srv.close((err) => {
        if (err) reject(err);
        else resolve(port);
      });
    });
  });
}

async function terminateChromeProcess(proc) {
  if (!proc || proc.exitCode !== null || proc.signalCode !== null) return;
  await new Promise((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(killTimer);
      clearTimeout(giveUpTimer);
      resolve();
    };
    proc.once("exit", finish);
    try {
      proc.kill("SIGTERM");
    } catch {
      finish();
      return;
    }
    const killTimer = setTimeout(() => {
      if (proc.exitCode === null && proc.signalCode === null) {
        try {
          proc.kill("SIGKILL");
        } catch {
          // ignore if already dead
        }
      }
    }, 2000);
    const giveUpTimer = setTimeout(finish, 3500);
  });
}

function cleanupTempDir(dirPath) {
  if (!dirPath) return;
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch {
    // best-effort temp dir cleanup
  }
}

async function launchChromiumCdpOnce(chromeBin, attempt) {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), `mathra-cdp-a${attempt}-`));
  const cdpPort = await reserveFreeLocalPort();
  const proc = spawn(
    chromeBin,
    [
      "--headless=new",
      "--no-sandbox",
      "--disable-setuid-sandbox",
      "--disable-dev-shm-usage",
      "--disable-gpu",
      "--disable-crash-reporter",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${userDataDir}`,
      "--remote-debugging-address=127.0.0.1",
      `--remote-debugging-port=${cdpPort}`,
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  let stderrBuf = "";
  const formatStderrTail = () => {
    const trimmed = stderrBuf.trim();
    if (!trimmed) return "(no stderr output)";
    return trimmed.length > 1200 ? `...${trimmed.slice(-1200)}` : trimmed;
  };

  try {
    const wsUrl = await new Promise((resolve, reject) => {
      let done = false;
      let pollInFlight = false;

      const finish = (err, url) => {
        if (done) return;
        done = true;
        clearTimeout(timeoutTimer);
        clearInterval(pollTimer);
        if (err) reject(err);
        else resolve(url);
      };

      const timeoutTimer = setTimeout(() => {
        finish(
          new Error(
            `Timed out waiting for Chromium CDP endpoint after 30000ms (attempt ${attempt}, port ${cdpPort}). Chrome stderr: ${formatStderrTail()}`,
          ),
        );
      }, 30000);

      proc.stderr.on("data", (chunk) => {
        stderrBuf += chunk.toString();
        const m = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (m) {
          finish(null, m[1]);
        }
      });

      proc.on("error", (err) => {
        finish(new Error(`Failed to spawn Chromium (attempt ${attempt}): ${err.message}. Chrome stderr: ${formatStderrTail()}`));
      });

      proc.on("exit", (code, signal) => {
        finish(
          new Error(
            `Chromium exited prematurely (attempt ${attempt}, code=${code}, signal=${signal}): ${formatStderrTail()}`,
          ),
        );
      });

      const pollTimer = setInterval(async () => {
        if (done || pollInFlight) return;
        pollInFlight = true;
        try {
          const res = await fetch(`http://127.0.0.1:${cdpPort}/json/version`, {
            signal: AbortSignal.timeout(1000),
          });
          if (res.ok) {
            const info = await res.json();
            if (info?.webSocketDebuggerUrl) {
              finish(null, info.webSocketDebuggerUrl);
            }
          }
        } catch {
          // Endpoint not ready yet; keep polling until timeout or stderr match.
        } finally {
          pollInFlight = false;
        }
      }, 250);
    });

    return { proc, wsUrl, cdpPort, userDataDir };
  } catch (err) {
    await terminateChromeProcess(proc);
    cleanupTempDir(userDataDir);
    throw err;
  }
}

async function launchChromiumCdpWithRetry(chromeBin) {
  try {
    return await launchChromiumCdpOnce(chromeBin, 1);
  } catch (firstErr) {
    try {
      return await launchChromiumCdpOnce(chromeBin, 2);
    } catch (secondErr) {
      throw new Error(`${firstErr.message}\nRetry failed: ${secondErr.message}`);
    }
  }
}

async function runRealChromiumLayoutGuard(chromeBin) {
  const distDir = path.join(appDir, "dist");
  assert.ok(fs.existsSync(path.join(distDir, "index.html")), "app/dist/index.html must exist before browser layout guard (run npm run build)");

  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "application/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".woff": "font/woff",
    ".woff2": "font/woff2",
    ".ttf": "font/ttf",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".json": "application/json",
  };
  const server = http.createServer((req, res) => {
    const reqPath = (req.url || "/").split("?")[0];
    const rel = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
    const abs = path.join(distDir, rel);
    if (!abs.startsWith(distDir) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404);
      res.end("Not Found");
      return;
    }
    res.writeHead(200, { "Content-Type": mime[path.extname(abs)] || "application/octet-stream" });
    fs.createReadStream(abs).pipe(res);
  });

  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}/`;

  let proc = null;
  let userDataDir = "";
  let ws = null;

  try {
    const launched = await launchChromiumCdpWithRetry(chromeBin);
    proc = launched.proc;
    userDataDir = launched.userDataDir;

    // Get first page target WebSocket (poll briefly for initial headless page target registration)
    const parsedWs = new URL(launched.wsUrl);
    const targetsPort = parsedWs.port || String(launched.cdpPort);
    let pageTarget = null;
    for (let attempt = 0; attempt < 25; attempt += 1) {
      const targetsRes = await fetch(`http://127.0.0.1:${targetsPort}/json/list`, {
        signal: AbortSignal.timeout(5000),
      });
      const targets = await targetsRes.json();
      pageTarget = targets.find((t) => t.type === "page") || targets[0] || null;
      if (pageTarget?.webSocketDebuggerUrl) break;
      if (attempt === 10) {
        try {
          const created = await fetch(`http://127.0.0.1:${targetsPort}/json/new?about:blank`, {
            method: "PUT",
            signal: AbortSignal.timeout(5000),
          });
          if (created.ok) {
            const t = await created.json();
            if (t?.webSocketDebuggerUrl) {
              pageTarget = t;
              break;
            }
          }
        } catch {
          // continue polling /json/list
        }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
    assert.ok(pageTarget?.webSocketDebuggerUrl, "No CDP page target found");

    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });

    let cdpId = 1;
    const pending = new Map();
    const pageErrors = [];
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method === "Runtime.exceptionThrown") {
        const det = msg.params?.exceptionDetails || {};
        const ex = det.exception || {};
        const desc =
          ex.description ||
          (ex.value !== undefined ? String(ex.value) : "") ||
          det.text ||
          "Runtime exception";
        const loc = det.url
          ? ` (${det.url}:${(det.lineNumber ?? 0) + 1}:${(det.columnNumber ?? 0) + 1})`
          : "";
        const prefix = det.text && !desc.includes(det.text) ? `${det.text}: ` : "";
        pageErrors.push(`${prefix}${desc}${loc}`);
      } else if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
        const rendered = (msg.params.args || [])
          .map((a) => a.description ?? (a.value !== undefined ? String(a.value) : a.type ?? ""))
          .join(" ");
        pageErrors.push(`console.error: ${rendered}`);
      }
    });

    const cdp = (method, params = {}) =>
      new Promise((resolve, reject) => {
        const id = cdpId++;
        pending.set(id, { resolve, reject });
        ws.send(JSON.stringify({ id, method, params }));
      });

    const evalJs = async (expression) => {
      const res = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
      if (res.exceptionDetails) {
        const det = res.exceptionDetails;
        throw new Error(`Browser eval failed: ${det.exception?.description || det.text}`);
      }
      return res.result?.value;
    };

    await cdp("Page.enable");
    await cdp("Runtime.enable");
    await cdp("Page.bringToFront");
    try {
      await cdp("Emulation.setFocusEmulationEnabled", { enabled: true });
    } catch {
      // Older Chromium builds may not expose setFocusEmulationEnabled; Page.bringToFront still applies.
    }
    // Build live Rust visual sweep outputs for all 6 required visual families (Layar Penuh 150% geometry sweep)
    const visualSweepOutputs = {
      sweep_func_comp: findSamplesForExpr("komposisi(4*x + 5, -2*x - 4)")[0]?.output || null,
      sweep_proglin:
        findSamplesForExpr("proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)")[0]?.output ||
        null,
      sweep_piecewise:
        findSamplesForExpr("piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)")[0]?.output || null,
      sweep_proof:
        findSamplesForExpr("buktikan((x + 1)^2 - (x - 1)^2, 4*x)")[0]?.output || null,
      sweep_matrix_det:
        findSamplesForExpr("det(\\begin{bmatrix} 2 & 1 & 3 \\\\ 4 & 2 & 1 \\\\ 1 & 3 & 2 \\end{bmatrix})")
          .find((s) => s.method_id.includes("det"))?.output ||
        findSamplesForExpr("\\begin{bmatrix} 2 & 1 & 3 \\\\ 4 & 2 & 1 \\\\ 1 & 3 & 2 \\end{bmatrix}")
          .find((s) => s.method_id.includes("det"))?.output ||
        null,
      sweep_calc_integral:
        findSamplesForExpr("\\int_{-2}^{2} (9x^2 - 6x - 2) dx")[0]?.output || null,
    };
    for (const [k, v] of Object.entries(visualSweepOutputs)) {
      assert.ok(v, `Missing Rust export output for Chromium visual sweep specimen: ${k}`);
    }

    // Inject Tauri IPC bridge backed by live Rust export before page scripts execute
    const bootstrapScript = `
      window.__MATHRA_RUST_EXPORT__ = ${JSON.stringify({
        topics: rustExport.topics,
        sampleQ: rustExport.practice_questions[0],
        limitOut:
          findSamplesForExpr("\\lim_{x \\to 2} \\frac{x^2 - 4}{x - 2}")[0]?.output ||
          rustExport.solver_samples[0]?.output ||
          null,
        linear8665Out:
          findSamplesForExpr("8665 - 6954 = x").find((s) => s.method_id === "linear_balance")?.output ||
          findSamplesForExpr("8665 - 6954 = x")[0]?.output ||
          null,
        piecewiseOut:
          findSamplesForExpr("piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)")[0]?.output || null,
        visualSweepOutputs,
      })};
      window.__MATHRA_MOCK_BLOCKS__ = [
        { id: "cr_left", x: -4.5, y: 2.0, label: null, expression: "8665 - 6954 = x", history_trail: [], on_board: true, is_answer: false, is_note: false, color_tag: null, title: null, source_block_id: null },
        { id: "cr_right", x: -0.2, y: 2.0, label: null, expression: "x + y = 7", history_trail: [], on_board: true, is_answer: false, is_note: false, color_tag: null, title: null, source_block_id: null },
        { id: "cr_proof", x: -4.5, y: -1.4, label: null, expression: "buktikan((x + 1)^2 - (x - 1)^2, 4*x)", history_trail: [], on_board: true, is_answer: false, is_note: false, color_tag: null, title: null, source_block_id: null },
        { id: "cr_pw", x: 0.4, y: -1.4, label: null, expression: "piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)", history_trail: [], on_board: true, is_answer: false, is_note: false, color_tag: null, title: null, source_block_id: null },
      ];
      window.__TAURI_INTERNALS__ = {
        invoke: async (cmd, args = {}) => {
          const ex = window.__MATHRA_RUST_EXPORT__;
          const makeSnap = () => {
            const evals = {};
            for (const b of window.__MATHRA_MOCK_BLOCKS__) {
              if (b.expression.startsWith("buktikan(")) {
                evals[b.id] = { ok: true, exact: true, expr_latex: "(x+1)^2 - (x-1)^2 = 4x", interactive_latex: "", display: "Terbukti (Eksak)", latex: "\\\\text{Terbukti (Eksak)}", status: "ready_exact", atoms: {}, subterms: [], is_matrix: false };
              } else if (b.expression.startsWith("piecewise(")) {
                evals[b.id] = { ok: true, exact: true, expr_latex: ex.piecewiseOut?.visual?.cases_latex || "", interactive_latex: "", display: "Diskontinu lompat di x = 0", latex: "\\\\text{Diskontinu lompat}", status: "ready_exact", atoms: {}, subterms: [], is_matrix: false };
              } else {
                evals[b.id] = { ok: true, expr_latex: b.expression, interactive_latex: b.expression, display: b.expression, status: "ok", atoms: {}, subterms: [], is_matrix: false };
              }
            }
            return { blocks: [...window.__MATHRA_MOCK_BLOCKS__], evaluations: evals, board_error: null, can_undo: false, can_redo: false, angle_unit: "rad" };
          };
          if (cmd === "list_generator_topics") return ex.topics;
          if (cmd === "generate_question") return ex.sampleQ;
          if (cmd === "list_block_methods") {
            if (args.expression === "8665 - 6954 = x") {
              return [{ id: "linear_balance", title: "Kesetaraan Kedua Ruas", subtitle: "Langkah persamaan linear" }];
            }
            if (args.expression === "x + y = 7") {
              return [
                { id: "sweep_func_comp", title: "[Sweep] FuncComposite", subtitle: "Komposisi" },
                { id: "sweep_proglin", title: "[Sweep] LinearProg", subtitle: "Proglin" },
                { id: "sweep_piecewise", title: "[Sweep] Piecewise", subtitle: "Sebagian" },
                { id: "sweep_proof", title: "[Sweep] Proof", subtitle: "Buktikan" },
                { id: "sweep_matrix_det", title: "[Sweep] MatrixDet", subtitle: "Determinan" },
                { id: "sweep_calc_integral", title: "[Sweep] CalcIntegral", subtitle: "Integral" },
              ];
            }
            return [{ id: "calc_limit", title: "Limit & Aturan L'Hopital", subtitle: "Langkah kalkulus" }];
          }
          if (cmd === "inspect_block_actions") return { can_split: false, is_equation: true, porogapit_pair: null, mul_pair: null, has_x_var: true };
          if (cmd === "generate_block_steps") {
            if (ex.visualSweepOutputs && ex.visualSweepOutputs[args.methodId]) return ex.visualSweepOutputs[args.methodId];
            if (args.methodId === "piecewise_analysis" && ex.piecewiseOut) return ex.piecewiseOut;
            if (args.methodId === "linear_balance" && ex.linear8665Out) return ex.linear8665Out;
            return ex.limitOut;
          }
          if (cmd === "upsert_board_block") {
            const blk = args.block || args;
            if (blk && blk.id) {
              const idx = window.__MATHRA_MOCK_BLOCKS__.findIndex((x) => x.id === blk.id);
              if (idx >= 0) window.__MATHRA_MOCK_BLOCKS__[idx] = blk;
              else window.__MATHRA_MOCK_BLOCKS__.push(blk);
            }
            return makeSnap();
          }
          if (cmd === "get_board_snapshot" || cmd === "import_mathra_json" || cmd === "load_starter_examples") {
            return makeSnap();
          }
          if (cmd === "export_mathra_json") {
            return JSON.stringify({ schema_version: 2, blocks: window.__MATHRA_MOCK_BLOCKS__ });
          }
          return {};
        }
      };
    `;
    await cdp("Page.addScriptToEvaluateOnNewDocument", { source: bootstrapScript });

    for (const vp of [
      { name: "Desktop 1280x800", width: 1280, height: 800, mobile: false },
      { name: "Mobile 360x800", width: 360, height: 800, mobile: true },
    ]) {
      await cdp("Emulation.setDeviceMetricsOverride", {
        width: vp.width,
        height: vp.height,
        deviceScaleFactor: 2,
        mobile: vp.mobile,
      });
      await cdp("Page.navigate", { url: baseUrl });
      // Wait for Vite bundle, appTemplate mount, and MathLive custom element shadow DOM to be ready.
      const waitDeadline = Date.now() + 8000;
      let pageReady = false;
      while (Date.now() < waitDeadline) {
        pageReady = await evalJs(`Boolean(
          document.getElementById("composer-premise-0") &&
          document.getElementById("math-input")?.shadowRoot?.querySelector(".ML__keyboard-sink")
        )`);
        if (pageReady) break;
        await new Promise((r) => setTimeout(r, 80));
      }
      assert.ok(pageReady, `[${vp.name}] Timed out waiting for #math-input shadow DOM to mount`);
      // Wait briefly for deferred first-launch welcome modal (if any), then dismiss it via its real OK button.
      await new Promise((r) => setTimeout(r, 150));
      await evalJs(`(async () => {
        const okBtn = document.querySelector(".about-modal-backdrop [data-about-ok]");
        if (okBtn) {
          okBtn.click();
          await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        }
      })()`);

      const metrics = await evalJs(`(async () => {
        const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const waitForTransformTransition = (el, fallbackMs = 320) =>
          new Promise((resolve) => {
            if (!el) { resolve(); return; }
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              el.removeEventListener("transitionend", onEnd);
              clearTimeout(timer);
              resolve();
            };
            const onEnd = (ev) => {
              if (ev.target === el && ev.propertyName === "transform") finish();
            };
            el.addEventListener("transitionend", onEnd);
            const timer = setTimeout(finish, fallbackMs);
          });
        const checkVisibleRects = (selectors) => {
          const issues = [];
          for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (!el) { issues.push(sel + ": missing"); continue; }
            const cs = getComputedStyle(el);
            if (cs.display === "none" || cs.visibility === "hidden" || el.hidden) continue;
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) issues.push(sel + ": collapsed (" + r.width + "x" + r.height + ")");
            if (r.right > window.innerWidth + 2 || r.left < -2) {
              issues.push(sel + ": clipped horizontally [" + Math.round(r.left) + ".." + Math.round(r.right) + "] vs " + window.innerWidth);
            }
          }
          return issues;
        };
        const boardOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const boardIssues = checkVisibleRects([".topbar", ".mode-tabs", "#board-tools-dock"]);
        // Open Keypad via real toggle (if auto-hidden) and wait until slide transform fully settles at x >= 0
        const keypadSidebar = document.getElementById("keypad-sidebar");
        if (keypadSidebar && keypadSidebar.classList.contains("auto-hide") && !keypadSidebar.classList.contains("peek-open")) {
          const waitOpen = waitForTransformTransition(keypadSidebar, 600);
          document.getElementById("edge-reveal-tab")?.click();
          await waitOpen;
          const settleDeadline = Date.now() + 800;
          while (Date.now() < settleDeadline && keypadSidebar.getBoundingClientRect().left < -1) {
            await nextFrame();
          }
          await nextFrame();
        }
        document.querySelector('.keypad-tab[data-kpad="templates"]')?.click();
        await nextFrame();
        const keypadOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const keypadIssues = checkVisibleRects(["#keypad-sidebar", ".keypad-tabs", "#keypad-tpl-search", "#keypad-tpl-list"]);
        document.querySelectorAll(".keypad-tab").forEach((tabEl, idx) => {
          const r = tabEl.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) {
            keypadIssues.push("keypad-tab[" + idx + "]: collapsed");
          } else if (r.right > window.innerWidth + 2 || r.left < -2) {
            keypadIssues.push("keypad-tab[" + idx + "]: clipped [" + Math.round(r.left) + ".." + Math.round(r.right) + "] vs " + window.innerWidth);
          }
        });
        const tplListEl = document.getElementById("keypad-tpl-list");
        const tplListOverflow = tplListEl ? tplListEl.scrollWidth - tplListEl.clientWidth : 0;
        const firstTplCard = document.querySelector("#keypad-tpl-list .keypad-tpl-card");
        firstTplCard?.click();
        const insertedTplVal = document.getElementById("math-input")?.value || "";
        return {
          boardOverflow,
          boardIssues,
          keypadOverflow,
          keypadIssues,
          tplListOverflow,
          insertedTplVal,
        };
      })()`);

      // Desktop physical keyboard typing regression via real CDP Input.dispatchKeyEvent
      if (!vp.mobile) {
        const dispatchPhysicalString = async (str) => {
          for (const ch of str) {
            await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch, unmodifiedText: ch });
            await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: ch });
          }
        };
        const boxInfo = await evalJs(`(() => {
          const mf = document.getElementById("math-input");
          if (mf) mf.value = "";
          const wrap = document.querySelector("#composer-premise-0 .composer-mf-wrap");
          const r = wrap ? wrap.getBoundingClientRect() : null;
          if (!r) return null;
          const x = Math.round(r.left + 16);
          const y = Math.round(r.top + 10);
          const hit = document.elementFromPoint(x, y);
          return {
            x,
            y,
            hitDesc: hit ? (hit.tagName + (hit.id ? "#" + hit.id : "") + (hit.className ? "." + String(hit.className).trim().replace(/\\s+/g, ".") : "")) : "null",
            hitInsideRow: Boolean(hit && document.getElementById("composer-premise-0")?.contains(hit)),
          };
        })()`);
        assert.ok(boxInfo, `[${vp.name}] Composer primary box rect must exist`);
        assert.ok(
          boxInfo.hitInsideRow,
          `[${vp.name}] Composer primary box at (${boxInfo.x},${boxInfo.y}) was occluded by ${boxInfo.hitDesc}`,
        );
        // Click inside top padding of the 76px box to ensure wrapper click focuses <math-field>
        await cdp("Input.dispatchMouseEvent", { type: "mousePressed", x: boxInfo.x, y: boxInfo.y, button: "left", clickCount: 1 });
        await cdp("Input.dispatchMouseEvent", { type: "mouseReleased", x: boxInfo.x, y: boxInfo.y, button: "left", clickCount: 1 });
        await new Promise((r) => setTimeout(r, 60));
        await dispatchPhysicalString("2x+5=11");
        await new Promise((r) => setTimeout(r, 60));

        const row1Kbd = await evalJs(`(() => {
          const mf = document.getElementById("math-input");
          const sink = mf?.shadowRoot?.querySelector(".ML__keyboard-sink");
          const active = document.activeElement;
          return {
            val: (mf?.value || "").replace(/\\s+/g, ""),
            readOnly: Boolean(mf?.readOnly),
            hostInputMode: mf?.getAttribute("inputmode"),
            sinkInputMode: sink?.getAttribute("inputmode") ?? null,
            hasFocus: document.hasFocus(),
            activeEl: active ? (active.tagName + (active.id ? "#" + active.id : "")) : "null",
            shadowActive: mf?.shadowRoot?.activeElement?.className || null,
            ksClasses: document.getElementById("keypad-sidebar")?.className || "",
          };
        })()`);
        assert.equal(row1Kbd.readOnly, false, `[${vp.name}] #math-input must not be readOnly`);
        assert.notEqual(row1Kbd.hostInputMode, "none", `[${vp.name}] Desktop #math-input must not set inputmode=none`);
        assert.notEqual(row1Kbd.sinkInputMode, "none", `[${vp.name}] Desktop ML__keyboard-sink must not keep inputmode=none`);
        assert.ok(
          row1Kbd.val.includes("2x+5=11"),
          `[${vp.name}] Physical keyboard typing into #math-input failed; got: "${row1Kbd.val}" (hasFocus=${row1Kbd.hasFocus}, activeEl=${row1Kbd.activeEl}, shadowActive=${row1Kbd.shadowActive}, ksClasses="${row1Kbd.ksClasses}")`,
        );

        // Click + Baris and type directly into row 2 without clicking again
        await evalJs(`document.getElementById("btn-composer-add-premise")?.click()`);
        await new Promise((r) => setTimeout(r, 80));
        await dispatchPhysicalString("x-y=1");
        await new Promise((r) => setTimeout(r, 60));
        const row2Kbd = await evalJs(`(() => {
          const extra = document.querySelector("#composer-premises-extra math-field");
          const active = document.activeElement;
          return {
            val: (extra?.value || "").replace(/\\s+/g, ""),
            hasFocus: document.hasFocus(),
            activeEl: active ? (active.tagName + (active.id ? "#" + active.id : "")) : "null",
            shadowActive: extra?.shadowRoot?.activeElement?.className || null,
          };
        })()`);
        assert.ok(
          row2Kbd.val.includes("x-y=1"),
          `[${vp.name}] Physical keyboard typing into + Baris row failed; got: "${row2Kbd.val}" (hasFocus=${row2Kbd.hasFocus}, activeEl=${row2Kbd.activeEl}, shadowActive=${row2Kbd.shadowActive})`,
        );
      }

      const metrics2 = await evalJs(`(async () => {
        const nextFrame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const waitForTransformTransition = (el, fallbackMs = 320) =>
          new Promise((resolve) => {
            if (!el) { resolve(); return; }
            let done = false;
            const finish = () => {
              if (done) return;
              done = true;
              el.removeEventListener("transitionend", onEnd);
              clearTimeout(timer);
              resolve();
            };
            const onEnd = (ev) => {
              if (ev.target === el && ev.propertyName === "transform") finish();
            };
            el.addEventListener("transitionend", onEnd);
            const timer = setTimeout(finish, fallbackMs);
          });
        const checkVisibleRects = (selectors) => {
          const issues = [];
          for (const sel of selectors) {
            const el = document.querySelector(sel);
            if (!el) { issues.push(sel + ": missing"); continue; }
            const cs = getComputedStyle(el);
            if (cs.display === "none" || cs.visibility === "hidden" || el.hidden) continue;
            const r = el.getBoundingClientRect();
            if (r.width <= 0 || r.height <= 0) issues.push(sel + ": collapsed (" + r.width + "x" + r.height + ")");
            if (r.right > window.innerWidth + 2 || r.left < -2) {
              issues.push(sel + ": clipped horizontally [" + Math.round(r.left) + ".." + Math.round(r.right) + "] vs " + window.innerWidth);
            }
          }
          return issues;
        };
        const keypadSidebar = document.getElementById("keypad-sidebar");

        // Verify Proglin Maks|Min toggle visibility & zero horizontal clipping on Desktop & Mobile 360x800
        if (document.querySelectorAll("#composer-premises-extra math-field").length === 0) {
          document.getElementById("btn-composer-add-premise")?.click();
        }
        const mf0 = document.getElementById("math-input");
        const mf1 = document.querySelector("#composer-premises-extra math-field");
        if (mf0) { mf0.value = "x + y <= 10"; mf0.dispatchEvent(new Event("input", { bubbles: true })); }
        if (mf1) { mf1.value = "2x + y <= 16"; mf1.dispatchEvent(new Event("input", { bubbles: true })); }
        document.getElementById("btn-composer-add-target")?.click();
        const tf0 = document.querySelector("#composer-targets-list math-field");
        if (tf0) { tf0.value = "3x + 4y"; tf0.dispatchEvent(new Event("input", { bubbles: true })); }
        await nextFrame();
        const proglinToggleVisible = !document.getElementById("composer-proglin-goal")?.hidden;
        const proglinToggleIssues = checkVisibleRects([
          "#composer-proglin-goal",
          "#btn-proglin-maks",
          "#btn-proglin-min",
          "#composer-intent-pill",
        ]);

        // Verify Composer multi-line (5+ Cari nilai rows), Zoom A+, Focus mode, and ⌨ abc without MathLive double keyboard
        for (let i = 0; i < 4; i += 1) {
          document.getElementById("btn-composer-add-target")?.click();
        }
        document.getElementById("btn-composer-zoom-in")?.click();
        await nextFrame();
        const composerMultiOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const composerIssues = checkVisibleRects([
          "#composer-shell",
          ".composer-top-bar",
          "#composer-intent-pill",
          ".composer-action-bar",
          ".composer-tools-row",
          "#btn-add-block",
        ]);
        document.getElementById("btn-composer-focus")?.click();
        await nextFrame();
        const focusHiddenKeypad = Boolean(document.getElementById("keypad-body")?.hidden);
        document.getElementById("btn-composer-focus")?.click();
        await nextFrame();
        document.getElementById("btn-kbd")?.click();
        await nextFrame();
        const abcVisible = !document.getElementById("keypad-abc-pane")?.hidden;
        const mathliveDoubleKbdOpen = Boolean(window.mathVirtualKeyboard?.visible);
        const abcIssues = checkVisibleRects(["#keypad-abc-pane"]);
        document.getElementById("btn-kbd")?.click();
        await nextFrame();

        // Close peek keypad via real toggle before testing Board camera bar, wheel, and anti-overlap
        if (keypadSidebar && keypadSidebar.classList.contains("auto-hide") && keypadSidebar.classList.contains("peek-open")) {
          const waitClose = waitForTransformTransition(keypadSidebar, 360);
          document.getElementById("edge-reveal-tab")?.click();
          await waitClose;
        }

        // Verify Board camera dock controls (-, 100%, +, Fit, Terbaru), wheel pan vs Ctrl+wheel zoom cap, & anti-overlap
        const camDock = document.getElementById("board-camera-dock");
        if (camDock && camDock.classList.contains("is-autohide") && !camDock.classList.contains("is-peek")) {
          document.getElementById("btn-camera-reveal")?.click();
          await nextFrame();
        }
        const btnZoomOutEl = document.getElementById("btn-zoom-out");
        const btnResetEl = document.getElementById("btn-reset-view");
        const btnZoomInEl = document.getElementById("btn-zoom-in");
        const btnFitEl = document.getElementById("btn-board-fit");
        const btnLatestEl = document.getElementById("btn-board-latest");
        const canvasStage = document.getElementById("canvas-stage");

        btnResetEl?.click();
        await nextFrame();
        const zoomBeforePlainWheel = btnResetEl?.textContent?.trim() || "";
        let cameraMovingDuringPan = false;
        const camMo = new MutationObserver(() => {
          if (document.body.classList.contains("is-camera-moving")) cameraMovingDuringPan = true;
        });
        camMo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
        canvasStage?.dispatchEvent(new WheelEvent("wheel", { deltaY: 160, deltaX: 0, ctrlKey: false, clientX: 200, clientY: 260, bubbles: true, cancelable: true }));
        await nextFrame();
        if (document.body.classList.contains("is-camera-moving")) cameraMovingDuringPan = true;
        camMo.disconnect();
        const zoomAfterPlainWheel = btnResetEl?.textContent?.trim() || "";
        await new Promise((r) => setTimeout(r, 175));
        const cameraSettledAfterIdle = !document.body.classList.contains("is-camera-moving");

        canvasStage?.dispatchEvent(new WheelEvent("wheel", { deltaY: -2000, deltaX: 0, ctrlKey: true, clientX: 200, clientY: 260, bubbles: true, cancelable: true }));
        await nextFrame();
        const zoomAfterExtremeCtrlWheel = Number.parseInt((btnResetEl?.textContent || "100").replace("%", ""), 10);

        btnZoomOutEl?.click();
        btnZoomInEl?.click();
        btnResetEl?.click();
        btnFitEl?.click();
        await nextFrame();

        // Check anti-overlap on 2 adjacent board cards when opening Cara hitung on the left card ('8665 - 6954 = x')
        // plus Journey 10 (Tahap 2C): raw Step 1, 'Dari mana?' toggle, per-step copy, and 'Salin semua'.
        const boardCardsLive = Array.from(document.querySelectorAll(".board-card"));
        let stepOverlapArea = -1;
        let stepHasNewBadge = false;
        let stepCreated = false;
        let stepRawFirstPreserved = false;
        let stepSubOpened = false;
        let stepRowVerticalOverlapCount = 0;
        let stepItemCopied = false;
        let stepAllCopied = false;
        let stepPlayerBarOverflow = 0;
        let worldStageActive = false;
        let lightTopbarIsSoftDaylight = false;
        const wsEl = document.getElementById("board-world-stage");
        worldStageActive = Boolean(wsEl && wsEl.style.transform.includes("translate3d(") && wsEl.querySelector(".board-card"));
        {
          const prevTheme = document.documentElement.getAttribute("data-theme");
          document.documentElement.setAttribute("data-theme", "light");
          await nextFrame();
          const topbarEl = document.querySelector(".topbar");
          const bg = topbarEl ? getComputedStyle(topbarEl).backgroundColor : "";
          const nums = bg.match(/[0-9]+/g);
          if (nums && nums.length >= 3) {
            const avg = (Number(nums[0]) + Number(nums[1]) + Number(nums[2])) / 3;
            lightTopbarIsSoftDaylight = avg >= 225;
          }
          if (prevTheme) document.documentElement.setAttribute("data-theme", prevTheme);
          else document.documentElement.removeAttribute("data-theme");
          await nextFrame();
        }
        if (boardCardsLive.length >= 2) {
          boardCardsLive[0].dispatchEvent(new MouseEvent("contextmenu", { clientX: 220, clientY: 200, bubbles: true, cancelable: true }));
          await new Promise((r) => setTimeout(r, 90));
          const firstMethodBtn = document.querySelector(".ctx-method");
          if (firstMethodBtn) {
            firstMethodBtn.click();
            await new Promise((r) => setTimeout(r, 150));
            await nextFrame();
            await nextFrame();
            const stepCard = document.querySelector(".step-float-card:not(.board-widget-card)");
            if (stepCard) {
              stepCreated = true;
              stepOverlapArea = 0;
              stepHasNewBadge = stepCard.querySelector(".card-new-badge")?.textContent?.trim() === "Baru";
              const sr = stepCard.getBoundingClientRect();
              for (const bc of document.querySelectorAll(".board-card")) {
                const br = bc.getBoundingClientRect();
                const ox = Math.max(0, Math.min(sr.right, br.right) - Math.max(sr.left, br.left));
                const oy = Math.max(0, Math.min(sr.bottom, br.bottom) - Math.max(sr.top, br.top));
                stepOverlapArea += ox * oy;
              }
              // Show all steps so Step 1 raw equation, Step 2 'Dari mana?', and copy controls are active
              stepCard.querySelector("[data-sp-all]")?.click();
              await nextFrame();
              const textToggle = stepCard.querySelector("[data-sp-text-toggle]");
              if (textToggle && !textToggle.classList.contains("is-hidden") && textToggle.getAttribute("aria-expanded") !== "true") {
                textToggle.click();
                await nextFrame();
              }
              const row0 = stepCard.querySelector('.step-row[data-step-idx="0"]');
              const row0Text = row0?.textContent || "";
              stepRawFirstPreserved = row0Text.includes("8665") && row0Text.includes("6954");

              const subToggle = stepCard.querySelector("[data-sp-sub-toggle]");
              const subList = subToggle?.closest("[data-step-sub-wrap]")?.querySelector("[data-step-sublist]");
              if (subToggle && subList) {
                subToggle.click();
                await nextFrame();
                stepSubOpened = !subList.hidden && !subList.classList.contains("is-collapsed");
                // Anti-overlap vertical check across all visible .step-row elements while Dari mana? is expanded
                const visibleRows = [...stepCard.querySelectorAll(".step-row")].filter((r) => {
                  const rect = r.getBoundingClientRect();
                  return rect.width > 0 && rect.height > 0;
                });
                for (let ri = 0; ri + 1 < visibleRows.length; ri += 1) {
                  const rA = visibleRows[ri].getBoundingClientRect();
                  const rB = visibleRows[ri + 1].getBoundingClientRect();
                  if (rA.bottom > rB.top + 1.5) {
                    stepRowVerticalOverlapCount += 1;
                  }
                }
                subToggle.click();
                await nextFrame();
              }

              const itemCopyBtn = stepCard.querySelector("[data-step-item-copy]");
              if (itemCopyBtn) {
                itemCopyBtn.click();
                await nextFrame();
                stepItemCopied = itemCopyBtn.classList.contains("is-copied") && itemCopyBtn.dataset.copied === "1";
              }

              const copyAllBtn = stepCard.querySelector("[data-sp-copy-all]");
              if (copyAllBtn) {
                copyAllBtn.click();
                await nextFrame();
                stepAllCopied = copyAllBtn.classList.contains("is-copied") && copyAllBtn.dataset.copied === "1";
              }

              const playerBar = stepCard.querySelector(".step-player-bar");
              if (playerBar) {
                stepPlayerBarOverflow = playerBar.scrollWidth - playerBar.clientWidth;
              }
            }
          }
        }
        const latestEnabledAfterStep = Boolean(btnLatestEl && !btnLatestEl.disabled);
        if (btnLatestEl && !btnLatestEl.disabled) {
          btnLatestEl.click();
          await nextFrame();
        }
        const cameraBarOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const cameraBarIssues = checkVisibleRects([
          "#board-camera-dock",
          ".camera-dock-controls",
          "#btn-zoom-out",
          "#btn-reset-view",
          "#btn-zoom-in",
          "#btn-board-fit",
          "#btn-board-latest",
        ]);

        // Acak Latar button inside Alat bar: reveal Alat if auto-hidden, click twice, verify persistent seed changes & 0 overflow
        const toolsDock = document.getElementById("board-tools-dock");
        if (toolsDock && toolsDock.classList.contains("is-autohide") && !toolsDock.classList.contains("is-peek")) {
          document.getElementById("btn-tools-reveal")?.click();
          await nextFrame();
        }
        const shuffleBtnLive = document.getElementById("btn-shuffle-bg");
        shuffleBtnLive?.click();
        await nextFrame();
        const shuffleSeed1 = localStorage.getItem("mathra_backdrop_seed") || "";
        shuffleBtnLive?.click();
        await nextFrame();
        const shuffleSeed2 = localStorage.getItem("mathra_backdrop_seed") || "";
        const shuffleSeedChanged = Boolean(shuffleSeed1 && shuffleSeed2 && shuffleSeed1 !== shuffleSeed2);
        const shuffleOverflow = document.documentElement.scrollWidth - window.innerWidth;

        // Switch to Latihan tab and check overflow & HUD rects
        document.querySelector('.mode-tab[data-tab="practice"]')?.click();
        await nextFrame();
        const practiceOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const practiceIssues = checkVisibleRects([".topbar", ".practice-hud", "#practice-sector-progress"]);

        // Switch to Grafik tab and verify implicit circle + 2D shaded inequality presets
        document.querySelector('.mode-tab[data-tab="graph"]')?.click();
        await nextFrame();
        const graphSidebar = document.getElementById("graph-sidebar");
        if (graphSidebar && graphSidebar.classList.contains("is-collapsed")) {
          document.getElementById("btn-graph-panel-toggle")?.click();
          await nextFrame();
        }
        document.querySelector('.graph-preset-chip[data-gpreset="x^2 + y^2 = 16"]')?.click();
        await nextFrame();
        const hasImplicitBadge = Boolean(document.querySelector("#curve-list .curve-kind-badge.is-implicit"));
        document.querySelector('.graph-preset-chip[data-gpreset="x^2 + y^2 <= 9"]')?.click();
        await nextFrame();
        const hasIneqBadge = Boolean(document.querySelector("#curve-list .curve-kind-badge.is-inequality_2d"));
        const graphOverflow = document.documentElement.scrollWidth - window.innerWidth;
        const graphIssues = checkVisibleRects([".topbar", "#graph-sidebar", ".graph-presets", "#curve-list"]);

        // Journey 9 in Chromium: verify Buktikan card + Piecewise card -> Lihat di Grafik ↗ with ● and ○ markers
        document.querySelector('.mode-tab[data-tab="board"]')?.click();
        await nextFrame();
        const hasProofCard = Boolean(document.querySelector(".proof-card-tag") && document.querySelector(".proof-status-pill.is-proven"));
        const hasPiecewiseCard = Boolean(document.querySelector(".piecewise-card-cases") && document.querySelector("[data-piecewise-graph-open]"));
        document.querySelector("[data-piecewise-graph-open]")?.click();
        await new Promise((r) => setTimeout(r, 120));
        await nextFrame();
        await nextFrame();
        const pwOverlayEl = document.getElementById("graph-piecewise-overlay");
        const pwGraphOpened = Boolean(pwOverlayEl && !pwOverlayEl.hidden);
        const pwHasClosedMarker = Boolean(pwOverlayEl?.querySelector(".graph-pw-marker.is-closed"));
        const pwHasOpenMarker = Boolean(pwOverlayEl?.querySelector(".graph-pw-marker.is-open"));
        const pwGraphOverflow = document.documentElement.scrollWidth - window.innerWidth;

        // Visual Widget Geometry Sweep (Fullscreen 150% across 6 visual types) + Card Retention Guard
        document.querySelector('.mode-tab[data-tab="board"]')?.click();
        await nextFrame();
        document.getElementById("btn-board-fit")?.click();
        await new Promise((r) => setTimeout(r, 80));
        await nextFrame();

        const sweepTargets = [
          { id: "FuncComposite", label: "[Sweep] FuncComposite" },
          { id: "LinearProg", label: "[Sweep] LinearProg" },
          { id: "Piecewise", label: "[Sweep] Piecewise" },
          { id: "Proof", label: "[Sweep] Proof" },
          { id: "MatrixDet", label: "[Sweep] MatrixDet" },
          { id: "CalcIntegral", label: "[Sweep] CalcIntegral" },
        ];
        const sweepChecked = [];
        const sweepIssues = [];
        const worldStageNode = document.getElementById("board-world-stage");
        const boardCardsBeforeCount = worldStageNode ? worldStageNode.querySelectorAll(".board-card").length : 0;

        const checkCardRetention = (phaseLabel) => {
          const ws = document.getElementById("board-world-stage");
          if (!ws) {
            sweepIssues.push(phaseLabel + ": #board-world-stage missing");
            return;
          }
          const cardsNow = [...ws.querySelectorAll(".board-card")];
          if (cardsNow.length !== boardCardsBeforeCount) {
            sweepIssues.push(phaseLabel + ": card count drifted " + boardCardsBeforeCount + " -> " + cardsNow.length);
            return;
          }
          for (const c of cardsNow) {
            const r = c.getBoundingClientRect();
            const cs = getComputedStyle(c);
            if (cs.display === "none" || r.width < 40 || r.height < 20) {
              sweepIssues.push(phaseLabel + ": card " + (c.dataset.id || "?") + " collapsed/hidden (" + Math.round(r.width) + "x" + Math.round(r.height) + ")");
            }
            if (r.right < -400 || r.left > window.innerWidth + 400 || r.bottom < -400 || r.top > window.innerHeight + 400) {
              sweepIssues.push(phaseLabel + ": card " + (c.dataset.id || "?") + " flung far offscreen (" + Math.round(r.left) + "," + Math.round(r.top) + ")");
            }
          }
        };

        const sweepAnchorCard = document.querySelector('.board-card[data-id="cr_right"]');
        if (sweepAnchorCard) {
          for (const target of sweepTargets) {
            const beforeStepCount = document.querySelectorAll(".step-float-card:not(.board-widget-card)").length;
            sweepAnchorCard.dispatchEvent(new MouseEvent("contextmenu", { clientX: 220, clientY: 200, bubbles: true, cancelable: true }));
            await new Promise((r) => setTimeout(r, 90));
            const btn = [...document.querySelectorAll(".ctx-method")].find((el) => (el.textContent || "").includes(target.label));
            if (!btn) {
              sweepIssues.push(target.id + ": context menu button not found");
              continue;
            }
            btn.click();
            await new Promise((r) => setTimeout(r, 150));
            await nextFrame();
            await nextFrame();
            const allSteps = [...document.querySelectorAll(".step-float-card:not(.board-widget-card)")];
            const card = allSteps.length > beforeStepCount ? allSteps[allSteps.length - 1] : null;
            if (!card) {
              sweepIssues.push(target.id + ": step card did not mount");
              continue;
            }
            // Enter Fullscreen & zoom to 150%
            card.querySelector("[data-step-fs]")?.click();
            await nextFrame();
            for (let zi = 0; zi < 6; zi += 1) {
              const incBtn = card.querySelector("[data-step-zoom-inc]");
              const curScale = parseFloat(getComputedStyle(card).getPropertyValue("--step-font-scale") || "1");
              if (!incBtn || incBtn.disabled || curScale >= 1.49) break;
              incBtn.click();
            }
            card.querySelector("[data-sp-all]")?.click();
            const txtTog = card.querySelector("[data-sp-text-toggle]");
            if (txtTog && !txtTog.classList.contains("is-hidden") && txtTog.getAttribute("aria-expanded") !== "true") {
              txtTog.click();
            }
            for (const subBtn of card.querySelectorAll("[data-sp-sub-toggle]")) {
              if (subBtn.getAttribute("aria-expanded") !== "true") subBtn.click();
            }
            await nextFrame();
            await nextFrame();

            const finalScale = parseFloat(getComputedStyle(card).getPropertyValue("--step-font-scale") || "1");
            if (!card.classList.contains("is-fullscreen") || finalScale < 1.45) {
              sweepIssues.push(target.id + ": failed to reach Fullscreen 150% (fs=" + card.classList.contains("is-fullscreen") + ", scale=" + finalScale + ")");
            }

            // (a) Anti-Vertical-Collapse ("Menara 1-Huruf") on non-matrix / non-cases KaTeX formulas inside visual stage & slots
            const formulaNodes = [...card.querySelectorAll(".human-visual-stage .katex, .visual-math-slot .katex")];
            for (const kEl of formulaNodes) {
              if (kEl.querySelector(".mtable, .arraycolsep")) continue;
              const r = kEl.getBoundingClientRect();
              if (r.width === 0 && r.height === 0) continue;
              const htmlEl = kEl.querySelector(".katex-html");
              const rawTxt = (htmlEl?.textContent || "").replace(/\s+/g, "");
              if (rawTxt.length >= 4 && rawTxt.length < 45) {
                const minW = rawTxt.length >= 6 ? 48 : 22;
                const aspect = r.height / Math.max(r.width, 1);
                const fsPx = parseFloat(getComputedStyle(kEl).fontSize || "16") || 16;
                if (r.width < minW) {
                  sweepIssues.push(target.id + ": narrow collapsed formula '" + rawTxt.slice(0, 24) + "' width=" + r.width.toFixed(1) + "px");
                }
                if (aspect > 1.85) {
                  sweepIssues.push(target.id + ": vertical tower collapse '" + rawTxt.slice(0, 24) + "' (" + r.width.toFixed(1) + "x" + r.height.toFixed(1) + ", ratio=" + aspect.toFixed(2) + ")");
                }
                if (r.height > fsPx * 5.2) {
                  sweepIssues.push(target.id + ": formula wrapped >5 lines '" + rawTxt.slice(0, 24) + "' h=" + r.height.toFixed(1) + "px");
                }
              }
            }

            // (b) Anti-Overlap Intra-Panel across sibling groups
            const checkSiblingGroup = (nodes, groupName) => {
              const vis = [...nodes].filter((n) => {
                const r = n.getBoundingClientRect();
                const cs = getComputedStyle(n);
                return cs.display !== "none" && cs.visibility !== "hidden" && r.width > 1 && r.height > 1;
              });
              for (let i = 0; i < vis.length; i += 1) {
                const a = vis[i].getBoundingClientRect();
                const areaA = a.width * a.height;
                for (let j = i + 1; j < vis.length; j += 1) {
                  const b = vis[j].getBoundingClientRect();
                  const areaB = b.width * b.height;
                  const ox = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
                  const oy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
                  const ov = ox * oy;
                  const ratio = ov / Math.max(1, Math.min(areaA, areaB));
                  if (ratio > 0.15) {
                    sweepIssues.push(target.id + ": intra-panel overlap in " + groupName + " (ratio=" + ratio.toFixed(2) + ")");
                  }
                }
              }
            };
            for (const grid of card.querySelectorAll(".visual-compare-grid, .radix-base-grid")) {
              checkSiblingGroup(grid.children, "compare-grid");
            }
            for (const pill of card.querySelectorAll(".visual-math-pill, .radix-base-pill")) {
              checkSiblingGroup(pill.children, "math-pill");
            }
            for (const sl of card.querySelectorAll(".steps-list")) {
              checkSiblingGroup(sl.querySelectorAll(":scope > .step-row"), "steps-list");
            }

            sweepChecked.push(target.id);

            // Exit Fullscreen -> verify Card Retention -> close sweep card
            card.querySelector("[data-step-fs]")?.click();
            await nextFrame();
            await nextFrame();
            checkCardRetention("after-close-fs-" + target.id);
            card.querySelector("[data-step-close]")?.click();
            await nextFrame();
          }
        }

        // Guard Retensi Kartu across Dark <-> Light theme toggles
        document.getElementById("btn-theme")?.click();
        await nextFrame();
        checkCardRetention("after-theme-toggle-1");
        document.getElementById("btn-theme")?.click();
        await nextFrame();
        checkCardRetention("after-theme-toggle-2");

        const katexErrs = document.querySelectorAll(".katex-error").length;
        return {
          sweepChecked,
          sweepIssues,
          proglinToggleVisible,
          proglinToggleIssues,
          composerMultiOverflow,
          composerIssues,
          focusHiddenKeypad,
          abcVisible,
          mathliveDoubleKbdOpen,
          abcIssues,
          practiceOverflow,
          practiceIssues,
          graphOverflow,
          graphIssues,
          hasImplicitBadge,
          hasIneqBadge,
          hasProofCard,
          hasPiecewiseCard,
          pwGraphOpened,
          pwHasClosedMarker,
          pwHasOpenMarker,
          pwGraphOverflow,
          zoomBeforePlainWheel,
          zoomAfterPlainWheel,
          cameraMovingDuringPan,
          cameraSettledAfterIdle,
          zoomAfterExtremeCtrlWheel,
          stepCreated,
          stepOverlapArea,
          stepHasNewBadge,
          stepRawFirstPreserved,
          stepSubOpened,
          stepRowVerticalOverlapCount,
          worldStageActive,
          lightTopbarIsSoftDaylight,
          stepItemCopied,
          stepAllCopied,
          stepPlayerBarOverflow,
          latestEnabledAfterStep,
          cameraBarOverflow,
          cameraBarIssues,
          shuffleSeedChanged,
          shuffleOverflow,
          katexErrs,
        };
      })()`);
      Object.assign(metrics, metrics2);

      assert.ok(metrics.boardOverflow <= 1, `[${vp.name}] Board horizontal overflow: +${metrics.boardOverflow}px`);
      assert.deepEqual(metrics.boardIssues, [], `[${vp.name}] Board layout issues: ${metrics.boardIssues.join("; ")}`);
      assert.ok(metrics.keypadOverflow <= 1, `[${vp.name}] Keypad Templat horizontal overflow: +${metrics.keypadOverflow}px`);
      assert.deepEqual(metrics.keypadIssues, [], `[${vp.name}] Keypad Templat layout issues: ${metrics.keypadIssues.join("; ")}`);
      assert.ok(metrics.tplListOverflow <= 1, `[${vp.name}] Keypad Templat list internal overflow: +${metrics.tplListOverflow}px`);
      assert.ok(metrics.insertedTplVal.length > 0, `[${vp.name}] Clicking a Keypad Templat card must fill math-input`);
      assert.equal(
        metrics.proglinToggleVisible,
        true,
        `[${vp.name}] Proglin Maks|Min toggle must be visible for 2 inequalities + 1 target`,
      );
      assert.deepEqual(
        metrics.proglinToggleIssues,
        [],
        `[${vp.name}] Proglin toggle layout issues: ${metrics.proglinToggleIssues.join("; ")}`,
      );
      assert.ok(metrics.composerMultiOverflow <= 1, `[${vp.name}] Composer multi-line horizontal overflow: +${metrics.composerMultiOverflow}px`);
      assert.deepEqual(metrics.composerIssues, [], `[${vp.name}] Composer layout issues: ${metrics.composerIssues.join("; ")}`);
      assert.equal(metrics.focusHiddenKeypad, true, `[${vp.name}] Composer Focus mode must fold keypad body`);
      assert.equal(metrics.abcVisible, true, `[${vp.name}] ⌨ abc button must open built-in Alpha & Greek pane`);
      assert.equal(metrics.mathliveDoubleKbdOpen, false, `[${vp.name}] MathLive virtual keyboard must stay closed (no double keyboard)`);
      assert.deepEqual(metrics.abcIssues, [], `[${vp.name}] Alpha keyboard layout issues: ${metrics.abcIssues.join("; ")}`);
      assert.ok(metrics.practiceOverflow <= 1, `[${vp.name}] Practice horizontal overflow: +${metrics.practiceOverflow}px`);
      assert.deepEqual(metrics.practiceIssues, [], `[${vp.name}] Practice layout issues: ${metrics.practiceIssues.join("; ")}`);
      assert.ok(metrics.hasImplicitBadge, `[${vp.name}] Studio Grafik must show Implisit badge for x^2 + y^2 = 16`);
      assert.ok(metrics.hasIneqBadge, `[${vp.name}] Studio Grafik must show Arsir badge for x^2 + y^2 <= 9`);
      assert.ok(metrics.graphOverflow <= 1, `[${vp.name}] Studio Grafik horizontal overflow: +${metrics.graphOverflow}px`);
      assert.deepEqual(metrics.graphIssues, [], `[${vp.name}] Studio Grafik layout issues: ${metrics.graphIssues.join("; ")}`);
      assert.equal(
        metrics.zoomAfterPlainWheel,
        metrics.zoomBeforePlainWheel,
        `[${vp.name}] Plain wheel must pan board without changing zoom (${metrics.zoomBeforePlainWheel} -> ${metrics.zoomAfterPlainWheel})`,
      );
      assert.equal(
        metrics.cameraMovingDuringPan,
        true,
        `[${vp.name}] Plain wheel pan must activate body.is-camera-moving`,
      );
      assert.equal(
        metrics.cameraSettledAfterIdle,
        true,
        `[${vp.name}] body.is-camera-moving must clear after ~120ms idle settle`,
      );
      assert.ok(
        metrics.zoomAfterExtremeCtrlWheel > 100 && metrics.zoomAfterExtremeCtrlWheel <= 112,
        `[${vp.name}] Extreme Ctrl+wheel deltaY=-2000 must zoom smoothly <= 112%, got ${metrics.zoomAfterExtremeCtrlWheel}%`,
      );
      assert.equal(
        metrics.stepCreated,
        true,
        `[${vp.name}] Cara hitung card must be created in Chromium test`,
      );
      assert.equal(
        Math.round(metrics.stepOverlapArea),
        0,
        `[${vp.name}] Cara hitung card must not overlap adjacent board cards (overlapArea=${metrics.stepOverlapArea})`,
      );
      assert.equal(
        metrics.stepHasNewBadge,
        true,
        `[${vp.name}] Newly opened Cara hitung card must carry 'Baru' badge`,
      );
      assert.equal(
        metrics.stepRawFirstPreserved,
        true,
        `[${vp.name}] Tahap 2C: Step 1 of 8665 - 6954 = x must render raw 8665 - 6954`,
      );
      assert.equal(
        metrics.stepSubOpened,
        true,
        `[${vp.name}] Tahap 2C: Dari mana? sub-steps toggle must expand cleanly`,
      );
      assert.equal(
        metrics.stepRowVerticalOverlapCount,
        0,
        `[${vp.name}] Step rows must never vertically overlap when Dari mana? is expanded (overlaps=${metrics.stepRowVerticalOverlapCount})`,
      );
      assert.equal(
        metrics.worldStageActive,
        true,
        `[${vp.name}] Single World Stage (#board-world-stage) must host world cards with stage transform`,
      );
      assert.equal(
        metrics.lightTopbarIsSoftDaylight,
        true,
        `[${vp.name}] Light Mode topbar must use Soft Daylight light surface instead of dark #171740`,
      );
      assert.equal(
        metrics.stepItemCopied,
        true,
        `[${vp.name}] Tahap 2C: Clicking per-step copy button must activate copied feedback`,
      );
      assert.equal(
        metrics.stepAllCopied,
        true,
        `[${vp.name}] Tahap 2C: Clicking Salin semua button must activate copied feedback`,
      );
      assert.ok(
        metrics.stepPlayerBarOverflow <= 2,
        `[${vp.name}] Tahap 2C: Step player bar with Salin button overflowed by +${metrics.stepPlayerBarOverflow}px`,
      );
      assert.equal(
        metrics.latestEnabledAfterStep,
        true,
        `[${vp.name}] Terbaru button must become enabled after opening Cara hitung card`,
      );
      assert.ok(
        metrics.cameraBarOverflow <= 1,
        `[${vp.name}] Camera control bar horizontal overflow: +${metrics.cameraBarOverflow}px`,
      );
      assert.deepEqual(
        metrics.cameraBarIssues,
        [],
        `[${vp.name}] Camera control bar layout issues: ${metrics.cameraBarIssues.join("; ")}`,
      );
      assert.equal(
        metrics.shuffleSeedChanged,
        true,
        `[${vp.name}] Acak Latar button must update and persist mathra_backdrop_seed across clicks`,
      );
      assert.ok(
        metrics.shuffleOverflow <= 1,
        `[${vp.name}] Acak Latar toolbar horizontal overflow: +${metrics.shuffleOverflow}px`,
      );
      assert.equal(metrics.hasProofCard, true, `[${vp.name}] Journey 9: Buktikan card with Terbukti pill must render on Board`);
      assert.equal(metrics.hasPiecewiseCard, true, `[${vp.name}] Journey 9: Piecewise card with Lihat di Grafik button must render on Board`);
      assert.equal(metrics.pwGraphOpened, true, `[${vp.name}] Journey 9: Clicking Lihat di Grafik must display #graph-piecewise-overlay`);
      assert.equal(metrics.pwHasClosedMarker, true, `[${vp.name}] Journey 9: Piecewise graph must render filled ● marker`);
      assert.equal(metrics.pwHasOpenMarker, true, `[${vp.name}] Journey 9: Piecewise graph must render hollow ○ marker`);
      assert.ok(metrics.pwGraphOverflow <= 1, `[${vp.name}] Journey 9: Piecewise graph horizontal overflow: +${metrics.pwGraphOverflow}px`);
      assert.equal(
        metrics.sweepChecked.length,
        6,
        `[${vp.name}] Visual Widget Geometry Sweep must inspect all 6 visual types at Fullscreen 150%, got ${metrics.sweepChecked.join(", ")}`,
      );
      assert.deepEqual(
        metrics.sweepIssues,
        [],
        `[${vp.name}] Visual Widget Geometry Sweep / Card Retention issues:\n${metrics.sweepIssues.join("\n")}`,
      );
      assert.equal(metrics.katexErrs, 0, `[${vp.name}] Found ${metrics.katexErrs} .katex-error elements`);
    }
    assert.equal(pageErrors.length, 0, `Browser page/console errors: ${pageErrors.join(" | ")}`);
  } finally {
    try {
      ws?.close();
    } catch {
      // ignore close errors
    }
    await terminateChromeProcess(proc);
    cleanupTempDir(userDataDir);
    server.close();
  }
}

const chromeBin = findChromiumBinary();
let browserMode = "offline-css-geometry-guard (no Chromium binary on PATH)";
if (chromeBin) {
  await runRealChromiumLayoutGuard(chromeBin);
  browserMode = `real-chromium-cdp (${path.basename(chromeBin)})`;
} else if (process.env.MATHRA_REQUIRE_BROWSER === "1") {
  throw new Error("MATHRA_REQUIRE_BROWSER=1 set, but no Chromium/Chrome binary was found.");
}

console.error = origErr;
const elapsedMs = (performance.now() - tStart).toFixed(0);
console.log(
  `[Layer 3] Golden User Journeys (10/10) & Multi-Viewport Layout Guard (1280x800 + 360x800): PASS (0 console errors, 0 .katex-error, mode=${browserMode}, ${elapsedMs} ms)`,
);
