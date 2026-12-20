#!/usr/bin/env node
/**
 * Phase 3 & 4: Automated Headless Frontend UI Smoke, Interaction & 60fps Stress Benchmark.
 *
 * Bundles and executes the real `src/main.ts` against a lightweight DOM + Canvas 2D +
 * Tauri IPC harness so runtime crashes (e.g. TDZ ReferenceError), theme/ghost-triangle
 * regressions, zoom-scaling regressions, contextmenu guards, and 60fps pan/zoom budgets
 * are caught automatically before shipping.
 */
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import * as esbuild from "esbuild";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");

// ---------------------------------------------------------------------------
// 1. Lightweight DOM + Canvas 2D Mock (supports querySelector, events, style)
// ---------------------------------------------------------------------------
class MockClassList {
  constructor(el) {
    this.el = el;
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

function makeCanvasCtx(logOps) {
  return {
    save() {},
    restore() {},
    translate() {},
    rotate() {},
    scale() {},
    setTransform() {},
    clearRect() {
      logOps.clears++;
    },
    fillRect() {
      logOps.fills++;
    },
    beginPath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc() {},
    ellipse() {},
    closePath() {},
    stroke() {
      logOps.strokes++;
    },
    fill() {
      logOps.fills++;
    },
    fillText() {
      logOps.texts++;
    },
    setLineDash() {},
    createLinearGradient() {
      return { addColorStop() {} };
    },
    createRadialGradient() {
      return { addColorStop() {} };
    },
    measureText(s) {
      return { width: String(s).length * 7 };
    },
    strokeStyle: "",
    fillStyle: "",
    lineWidth: 1,
    font: "",
    textAlign: "left",
    textBaseline: "alphabetic",
    lineJoin: "miter",
    lineCap: "butt",
  };
}

class MockElement {
  constructor(tagName, ownerDocument) {
    this.tagName = tagName.toUpperCase();
    this.ownerDocument = ownerDocument;
    this.id = "";
    this.attrs = new Map();
    this.dataset = {};
    this.classList = new MockClassList(this);
    this.style = {};
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this._textContent = "";
    this.value = "";
    this.width = 0;
    this.height = 0;
    this.drawStats = { clears: 0, strokes: 0, fills: 0, texts: 0 };
    this._ctx = this.tagName === "CANVAS" ? makeCanvasCtx(this.drawStats) : null;
  }
  get className() {
    return this.classList.toString();
  }
  set className(v) {
    this.classList._syncFromAttr(v);
  }
  get textContent() {
    return this._textContent;
  }
  set textContent(v) {
    this._textContent = String(v ?? "");
    this.children = [];
  }
  set innerHTML(html) {
    this.children = [];
    this._textContent = "";
    parseHtmlInto(String(html || ""), this, this.ownerDocument);
  }
  get innerHTML() {
    return this._textContent;
  }
  setAttribute(k, v) {
    const val = String(v);
    this.attrs.set(k, val);
    if (k === "id") this.id = val;
    else if (k === "class") this.classList._syncFromAttr(val);
    else if (k === "value") this.value = val;
    else if (k.startsWith("data-")) {
      const camel = k
        .slice(5)
        .replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      this.dataset[camel] = val;
    }
  }
  getAttribute(k) {
    if (k === "id") return this.id || null;
    if (k === "class") return this.className;
    if (k.startsWith("data-")) {
      const camel = k.slice(5).replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      if (camel in this.dataset) return String(this.dataset[camel]);
    }
    return this.attrs.has(k) ? this.attrs.get(k) : null;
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
  focus() {}
  getContext(type) {
    return type === "2d" ? this._ctx : null;
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, right: 1200, bottom: 760, width: 1200, height: 760 };
  }
  matches(sel) {
    return sel
      .split(",")
      .map((s) => s.trim())
      .some((part) => matchSimpleSelector(this, part));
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
    const walk = (node) => {
      for (const ch of node.children) {
        if (ch.matches(sel)) out.push(ch);
        walk(ch);
      }
    };
    walk(this);
    return out;
  }
  querySelector(sel) {
    return this.querySelectorAll(sel)[0] ?? null;
  }
}

function matchSimpleSelector(el, sel) {
  if (!sel) return false;
  // Handle simple descendant chain `a b`
  const parts = sel.trim().split(/\s+/);
  if (parts.length > 1) {
    const last = parts[parts.length - 1];
    if (!matchSimpleSelector(el, last)) return false;
    let anc = el.parentNode;
    const prefix = parts.slice(0, -1).join(" ");
    while (anc && anc.tagName) {
      if (matchSimpleSelector(anc, prefix)) return true;
      anc = anc.parentNode;
    }
    return false;
  }
  let rest = parts[0];
  // Extract attribute selectors [k="v"] or [k]
  const attrMatches = [...rest.matchAll(/\[([^=\]]+)(?:="([^"]*)")?\]/g)];
  rest = rest.replace(/\[[^\]]+\]/g, "");
  for (const [, k, v] of attrMatches) {
    const got = el.getAttribute(k);
    if (v === undefined) {
      if (got === null) return false;
    } else if (got !== v) {
      return false;
    }
  }
  // Extract #id and .classes and optional tag
  const idMatch = rest.match(/#([A-Za-z0-9_-]+)/);
  if (idMatch) {
    if (el.id !== idMatch[1]) return false;
    rest = rest.replace(idMatch[0], "");
  }
  const classes = [...rest.matchAll(/\.([A-Za-z0-9_-]+)/g)].map((m) => m[1]);
  rest = rest.replace(/\.[A-Za-z0-9_-]+/g, "");
  for (const c of classes) {
    if (!el.classList.contains(c)) return false;
  }
  if (rest && rest !== "*") {
    if (el.tagName !== rest.toUpperCase()) return false;
  }
  return true;
}

const VOID_TAGS = new Set(["INPUT", "BR", "HR", "IMG", "META", "LINK"]);

function parseHtmlInto(html, root, doc) {
  const stack = [root];
  const tokenRe = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9-]+)\s*>|<([a-zA-Z0-9-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = tokenRe.exec(html)) !== null) {
    if (m[0].startsWith("<!--")) continue;
    if (m[1]) {
      const closeTag = m[1].toUpperCase();
      for (let i = stack.length - 1; i > 0; i--) {
        if (stack[i].tagName === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }
    if (m[2]) {
      const tag = m[2];
      const attrStr = m[3] || "";
      const selfClose = Boolean(m[4]) || VOID_TAGS.has(tag.toUpperCase());
      const el = new MockElement(tag, doc);
      const attrRe = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let am;
      while ((am = attrRe.exec(attrStr)) !== null) {
        const k = am[1];
        const v = am[2] ?? am[3] ?? am[4] ?? "";
        el.setAttribute(k, v);
      }
      stack[stack.length - 1].appendChild(el);
      if (!selfClose) stack.push(el);
      continue;
    }
    if (m[5]) {
      const parent = stack[stack.length - 1];
      parent._textContent += m[5];
      if (parent.tagName === "TEXTAREA") parent.value += m[5];
    }
  }
}

function createMockDocument() {
  const doc = {
    compatMode: "CSS1Compat",
    listeners: new Map(),
    documentElement: null,
    body: null,
    activeElement: null,
    createElement(tag) {
      return new MockElement(tag, doc);
    },
    getElementById(id) {
      const find = (node) => {
        if (node.id === id) return node;
        for (const ch of node.children) {
          const hit = find(ch);
          if (hit) return hit;
        }
        return null;
      };
      return find(doc.body);
    },
    querySelector(sel) {
      return doc.body.querySelector(sel);
    },
    querySelectorAll(sel) {
      return doc.body.querySelectorAll(sel);
    },
    addEventListener(type, fn) {
      if (!doc.listeners.has(type)) doc.listeners.set(type, []);
      doc.listeners.get(type).push(fn);
    },
  };
  doc.documentElement = new MockElement("html", doc);
  doc.body = new MockElement("body", doc);
  doc.documentElement.appendChild(doc.body);
  const app = new MockElement("div", doc);
  app.id = "app";
  doc.body.appendChild(app);
  return doc;
}

// ---------------------------------------------------------------------------
// 2. Mock Tauri IPC Backend (tracks calls + serves realistic snapshots)
// ---------------------------------------------------------------------------
const ipcCalls = [];
const starterBlocks = [
  { id: "b_eq", x: -5.2, y: 2.2, label: null, expression: "20 + x + 10 = 90", history_trail: [], on_board: true, is_answer: false },
  { id: "b_div", x: -0.6, y: 2.2, label: null, expression: "125 / 5", history_trail: [], on_board: true, is_answer: false },
  { id: "b_quad", x: -5.2, y: -0.6, label: null, expression: "x^2 - 5x + 6 = 0", history_trail: [], on_board: true, is_answer: false },
  { id: "b_frac", x: -0.6, y: -0.6, label: null, expression: "\\frac{2}{3} + \\frac{1}{6}", history_trail: [], on_board: true, is_answer: false },
];

let mockAngleUnit = "rad";
function makeSnapshot(blocks = starterBlocks) {
  const evaluations = {};
  for (const b of blocks) {
    evaluations[b.id] = {
      ok: true,
      exact: true,
      status: "ready_exact",
      is_matrix: false,
      is_system: false,
      expr_latex: b.expression,
      interactive_latex: b.expression,
      display: "ok",
      latex: "ok",
      approx_f64: 1,
      error: null,
      subterms: [],
      atoms: {},
    };
  }
  return { blocks: [...blocks], evaluations, board_error: null, can_undo: true, can_redo: false, angle_unit: mockAngleUnit };
}

function makeBinaryCurves(curveCount) {
  const ptsPerCurve = 256;
  const headerBytes = 4 + curveCount * 8;
  const buf = new ArrayBuffer(headerBytes + curveCount * ptsPerCurve * 2 * 4);
  const view = new DataView(buf);
  view.setUint32(0, curveCount, true);
  let floatOffset = 0;
  for (let i = 0; i < curveCount; i++) {
    view.setUint32(4 + i * 8, floatOffset, true);
    view.setUint32(4 + i * 8 + 4, floatOffset + ptsPerCurve * 2, true);
    floatOffset += ptsPerCurve * 2;
  }
  const f32 = new Float32Array(buf, headerBytes);
  for (let c = 0; c < curveCount; c++) {
    const base = c * ptsPerCurve * 2;
    for (let k = 0; k < ptsPerCurve; k++) {
      const x = -10 + (20 * k) / (ptsPerCurve - 1);
      f32[base + k * 2] = x;
      f32[base + k * 2 + 1] = Math.sin(x + c);
    }
  }
  return buf;
}

async function mockInvoke(cmd, args = {}) {
  ipcCalls.push({ cmd, args });
  switch (cmd) {
    case "get_board_snapshot":
      return makeSnapshot();
    case "set_angle_unit":
      mockAngleUnit = args.unit === "deg" ? "deg" : "rad";
      return makeSnapshot();
    case "upsert_board_block": {
      const b = args.block ?? args;
      starterBlocks.push({ ...b, on_board: true });
      return makeSnapshot();
    }
    case "sample_curves_binary":
      return makeBinaryCurves((args.expressions || []).length || 2);
    case "compute_grid_and_roots":
      return {
        x_grid: { major_step: 1, minor_step: 0.2, major_ticks: [-4, -3, -2, -1, 0, 1, 2, 3, 4] },
        y_grid: { major_step: 1, minor_step: 0.2, major_ticks: [-4, -3, -2, -1, 0, 1, 2, 3, 4] },
        roots: [[1.4142, 0], [-1.4142, 0]],
        intersections: [],
        y_intercepts: [[0, -2]],
      };
    case "list_curve_parameters":
      return [];
    case "analyze_points_and_vectors":
      return {
        dx_latex: "2",
        dy_latex: "3",
        distance_latex: "\\sqrt{13}",
        distance_f64: Math.sqrt(13),
        slope_latex: "\\frac{3}{2}",
        midpoint_latex: "(2, 3.5)",
        line_latex: "y = 1.5x + 0.5",
        angle_deg: 56.3,
        resultant_x: 4,
        resultant_y: 7,
        resultant_latex: "(4, 7)",
        dot_latex: "13",
        vec_angle_deg: 11.3,
      };
    case "compute_statistics":
      return {
        summary: {
          count: 9, sum: 70, min: 2, max: 30, range: 28, mean: 7.778, median: 5,
          modes: [4], q1: 4, q3: 7, iqr: 3, whisker_low: 2, whisker_high: 9, outliers: [30],
          population_variance: 65.5, population_std_dev: 8.09, sample_variance: 73.69, sample_std_dev: 8.58,
        },
        histogram: [{ start: 2, end: 11, count: 8 }, { start: 21, end: 30, count: 1 }],
      };
    case "compute_regression":
      return { degree: 1, coefficients: [1.0, 2.0], r_squared: 0.998 };
    case "compute_t_test":
      return {
        count: 9, mean: 7.778, sample_std_dev: 8.58, mu0: args.mu0 ?? 5,
        t_stat: 0.971, df: 8, p_value_two_tailed: 0.360, ci95_low: 1.18, ci95_high: 14.37,
        significant_005: false,
      };
    case "compute_normal_prob":
      return {
        mean: args.mean ?? 0, std_dev: args.stdDev ?? 1, mode: args.mode ?? "between",
        x1: args.x1 ?? -1, x2: args.x2 ?? 1, z1: -1, z2: 1,
        probability: 0.6827, percent: 68.27, pdf_x1: 0.242,
      };
    case "inspect_block_actions":
      return { can_split: true, is_equation: false, porogapit_pair: null, mul_pair: null, has_x_var: false };
    case "list_block_methods":
      return [{ id: "linear_transpose", title: "Metode Pindah Ruas", subtitle: "Selesaikan" }];
    case "generate_block_steps":
      return {
        kind: "steps_list",
        method_title: "Metode Pindah Ruas",
        summary_latex: "x = 60",
        steps: [
          { kind: "Initial", description: "Persamaan awal", left_latex: "x + 30", right_latex: "90" },
          { kind: "MoveConstantTerm", description: "Pindahkan 30 ke kanan", left_latex: "x", right_latex: "90 - 30" },
          { kind: "Conclude", description: "Hasil akhir", left_latex: "x", right_latex: "60" },
        ],
      };
    case "list_generator_topics":
      return [
        { topic_id: "kabataku", title: "Urutan Operasi (Kabataku)", level: "sd" },
        { topic_id: "pecahan", title: "Operasi Pecahan", level: "sd" },
        { topic_id: "linear", title: "Persamaan Linear 1 Variabel", level: "smp" },
        { topic_id: "kuadrat", title: "Persamaan Kuadrat", level: "smp" },
        { topic_id: "spldv", title: "Sistem Persamaan Linear 2 Variabel", level: "smp" },
        { topic_id: "statistika_dasar", title: "Statistika Deskriptif (Mean)", level: "smp" },
        { topic_id: "eksponen_log", title: "Eksponen & Logaritma", level: "sma" },
        { topic_id: "turunan_dasar", title: "Turunan Dasar", level: "sma" },
        { topic_id: "integral_dasar", title: "Integral Dasar", level: "sma" },
        { topic_id: "matriks_det", title: "Determinan Matriks", level: "sma" },
        { topic_id: "kombinatorika", title: "Kombinatorika & Faktorial", level: "sma" },
        { topic_id: "biner_bitwise", title: "Konversi Biner & Bitwise", level: "kuliah" },
      ];
    case "generate_question":
      return {
        question_id: `${args.topicId}:${args.difficulty}:${args.seed ?? 42}`,
        topic_id: args.topicId ?? "kuadrat",
        difficulty: args.difficulty ?? "medium",
        mode: args.mode ?? "multiple_choice",
        seed: args.seed ?? 42,
        resolved_seed: args.seed ?? 42,
        prompt_text: "Tentukan himpunan penyelesaian dari persamaan berikut.",
        prompt_latex: "x^2 - 5x + 6 = 0",
        board_expression: "x^2 - 5*x + 6 = 0",
        options: [
          { label: "A", display_latex: "\\{2, 3\\}", misconception_id: null, diagnostic_hint: null, source: null },
          { label: "B", display_latex: "\\{-2, -3\\}", misconception_id: "quad_sign_flip", diagnostic_hint: "Tanda akar terbalik saat memfaktorkan.", source: "buggy_solver" },
          { label: "C", display_latex: "\\{1, 6\\}", misconception_id: "quad_factor_pair", diagnostic_hint: "Cek jumlah dua faktor agar cocok dengan koefisien tengah.", source: "buggy_solver" },
          { label: "D", display_latex: "\\{2, -3\\}", misconception_id: "quad_half_sign", diagnostic_hint: "Salah satu tanda akar masih terbalik.", source: "buggy_solver" },
        ],
        correct_index: 0,
        correct_latex: "\\{2, 3\\}",
        correct_canonical: { kind: "sorted_set", value: [2, 3] },
        distractor_diagnostics: [],
      };
    case "evaluate_generated_answer":
      if ((args.userInputRaw ?? "").includes("?")) {
        return {
          status: "invalid_input",
          misconception_id: null,
          diagnostic_hint: "Format himpunan belum terbaca.",
          normalized_user_latex: null,
          expected_latex: "\\{2, 3\\}",
        };
      }
      return {
        status: "correct",
        misconception_id: null,
        diagnostic_hint: "Jawaban kamu tepat.",
        normalized_user_latex: "\\{2, 3\\}",
        expected_latex: "\\{2, 3\\}",
      };
    default:
      return makeSnapshot();
  }
}

// ---------------------------------------------------------------------------
// 3. Bundle `src/main.ts` with esbuild (stubbing CSS & heavy MathLive webcomponent)
// ---------------------------------------------------------------------------
const stubPlugin = {
  name: "smoke-stubs",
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

const result = await esbuild.build({
  entryPoints: [path.join(appDir, "src/main.ts")],
  bundle: true,
  format: "esm",
  platform: "neutral",
  write: false,
  plugins: [stubPlugin],
});
const code = result.outputFiles[0].text;

// Install Browser Globals
const doc = createMockDocument();
const storage = new Map();
const consoleErrors = [];
const origConsoleError = console.error;
console.error = (...args) => {
  consoleErrors.push(args.map(String).join(" "));
};

globalThis.__MOCK_INVOKE__ = mockInvoke;
globalThis.document = doc;
globalThis.CSS = { escape: (s) => String(s).replace(/([^a-zA-Z0-9_-])/g, "\\$1") };
globalThis.localStorage = {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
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
  __TAURI_INTERNALS__: { invoke: mockInvoke },
  devicePixelRatio: 2,
  innerWidth: 1280,
  innerHeight: 760,
  matchMedia: () => ({ matches: false }),
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
};

// Execute the real bundled `main.ts`!
const dataUrl = `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`;
await import(dataUrl);
// Wait a tick for async `bootstrap()` promises (`getBoardSnapshot`, `runStats`, `runReg`, `runTTest`)
await new Promise((r) => setTimeout(r, 60));

console.error = origConsoleError;

// ---------------------------------------------------------------------------
// 4. Phase 3 Assertions: Zero Crash, Cards Rendered, Theme Guard, Zoom Scale,
//    Context Menu Guard, Catalog Lanjutan, Statistik t-Test!
// ---------------------------------------------------------------------------
assert.equal(consoleErrors.length, 0, `Unexpected console.error during bootstrap: ${consoleErrors.join(" | ")}`);

const cards = doc.querySelectorAll(".board-card");
assert.equal(cards.length, 4, `Expected 4 starter cards rendered on Papan, got ${cards.length}`);

// Check Grafik sidebar curves rendered!
const curveInputs = doc.querySelectorAll(".curve-input");
assert.equal(curveInputs.length, 2, `Expected 2 starter curves on Grafik, got ${curveInputs.length}`);

// Check RAD <-> DEG toggle button invokes set_angle_unit and flips label cleanly!
const angleBtn = doc.getElementById("btn-angle");
assert.equal(angleBtn.textContent, "RAD");
angleBtn.click();
await new Promise((r) => setTimeout(r, 20));
assert.equal(angleBtn.textContent, "DEG");
assert.ok(angleBtn.classList.contains("is-on"), "DEG mode should highlight btn-angle");
assert.ok(ipcCalls.some((c) => c.cmd === "set_angle_unit" && c.args.unit === "deg"));
angleBtn.click();
await new Promise((r) => setTimeout(r, 20));
assert.equal(angleBtn.textContent, "RAD");

// Check Theme toggle on Papan NEVER draws Layer 3 active triangle (`boardOnly: true`)!
const papanStage = doc.getElementById("canvas-stage");
const papanActiveLayer = papanStage.querySelector(".layer-active");
const strokesBefore = papanActiveLayer.drawStats.strokes;
doc.getElementById("btn-theme").click(); // Light -> Dark
doc.getElementById("btn-theme").click(); // Dark -> Light
assert.equal(
  papanActiveLayer.drawStats.strokes,
  strokesBefore,
  "Ghost triangle regression: Papan layer-active drew strokes on theme toggle!"
);
assert.equal(papanActiveLayer.drawStats.strokes, 0, "Papan layer-active should have 0 strokes!");

// Check Single World Transform Stage Zoom:
// - `#board-world-stage` holds the 1 single GPU `translate3d(...) scale(...)` transform across all zoom levels.
// - Individual `.board-card` elements keep static world-pixel `translate3d(wx*56, -wy*56, 0)` with 0 per-card mutations!
const worldStageEl = doc.getElementById("board-world-stage");
assert.ok(worldStageEl, "Single World Stage (#board-world-stage) must exist inside #spatial-board-layer");
const parseStageScale = (el) => {
  const m = String(el?.style?.transform ?? "").match(/scale\(([0-9.]+)\)/);
  return m ? Number(m[1]) : NaN;
};
const liveCards = doc.querySelectorAll(".board-card");
const initialCardTransform = liveCards[0].style.transform;
doc.getElementById("btn-zoom-out").click();
doc.getElementById("btn-zoom-out").click();
doc.getElementById("btn-zoom-out").click();
const zoomedOut = parseStageScale(worldStageEl);
assert.ok(Number.isFinite(zoomedOut) && zoomedOut < 0.7, `World stage did not scale down on zoom-out: transform=${worldStageEl.style.transform}`);
assert.equal(liveCards[0].style.transform, initialCardTransform, "Zoom-out must not mutate individual card transforms");
assert.ok(!liveCards[0].style.zoom, `Card must not use legacy CSS zoom: ${liveCards[0].style.zoom}`);

doc.getElementById("btn-reset-view").click();
doc.getElementById("btn-zoom-in").click();
doc.getElementById("btn-zoom-in").click();
const zoomedIn = parseStageScale(worldStageEl);
assert.ok(Number.isFinite(zoomedIn) && zoomedIn > 1.2, `World stage did not scale up on zoom-in: transform=${worldStageEl.style.transform}`);
assert.equal(liveCards[0].style.transform, initialCardTransform, "Zoom-in must not mutate individual card transforms");

doc.getElementById("btn-reset-view").click();
const resetZoom = parseStageScale(worldStageEl);
assert.ok(Number.isFinite(resetZoom) && Math.abs(resetZoom - 1) < 0.05, `Reset view scale not ~1: ${worldStageEl.style.transform}`);
assert.equal(doc.getElementById("btn-reset-view").textContent, "100%", "Live zoom badge should show 100% after reset");

// Check Fit All (`Pas-kan`) and Auto-Tidy (`Rapikan`) ergonomics buttons!
doc.getElementById("btn-board-fit").click();
const fitZoom = parseStageScale(worldStageEl);
assert.ok(Number.isFinite(fitZoom) && fitZoom >= 0.35 && fitZoom <= 2.2, `Fit All produced invalid scale: ${fitZoom}`);
doc.getElementById("btn-board-tidy").click();
await new Promise((r) => setTimeout(r, 25));

// Check Batch 2: Multi-sheet bar rendered, first-launch About modal + OK dismiss, and Clean SS mode!
const sheetBar = doc.getElementById("board-sheet-bar");
assert.ok(sheetBar && sheetBar.querySelector("#btn-add-sheet"), "Multi-sheet bar and + button must render");
const firstLaunchAbout = doc.querySelector(".about-modal-backdrop");
assert.ok(firstLaunchAbout && firstLaunchAbout.querySelector("[data-about-ok]"), "First-launch About modal must appear automatically with OK button");
firstLaunchAbout.querySelector("[data-about-ok]").click();
assert.equal(doc.querySelector(".about-modal-backdrop"), null, "First-launch About modal must close when OK is clicked");
assert.equal(globalThis.localStorage.getItem("mathra-welcome-dismissed-v1"), "1", "Clicking OK with default checkbox must persist dont-show-again");

const aboutBtn = doc.getElementById("btn-about");
assert.ok(aboutBtn, "About button (#btn-about) must exist in top bar");
aboutBtn.click();
const aboutModal = doc.querySelector(".about-modal-backdrop");
assert.ok(aboutModal && aboutModal.querySelectorAll("[data-about-url]").length === 2, "About modal must render Instagram & GitHub contact links");
aboutModal.querySelector("[data-about-close]").click();
assert.equal(doc.querySelector(".about-modal-backdrop"), null, "About modal must close cleanly");

const cleanSsBtn = doc.getElementById("btn-clean-ss");
const exitSsBtn = doc.getElementById("btn-exit-clean-ss");
const shellEl = doc.querySelector(".shell");
assert.ok(cleanSsBtn && exitSsBtn && shellEl, "Clean SS buttons and shell must exist");
cleanSsBtn.click();
assert.equal(shellEl.classList.contains("is-clean-ss"), true, "Clean SS button must enable .is-clean-ss mode");
exitSsBtn.click();
assert.equal(shellEl.classList.contains("is-clean-ss"), false, "Exit Clean SS pill must restore normal UI");
const penBtn = doc.getElementById("btn-pen-toggle");
const penBar = doc.getElementById("pen-toolbar");
assert.ok(penBtn && penBar, "Pen toggle and toolbar must exist");
penBtn.click();
assert.equal(penBar.style.display, "inline-flex", "Pen toolbar must open when Pena is clicked");
doc.getElementById("btn-pen-done").click();
assert.equal(penBar.style.display, "none", "Pen toolbar must close when Selesai is clicked");
assert.ok(doc.getElementById("btn-add-note"), "+ Catatan button must exist");

// Check global contextmenu guard (prevents WebView "Periksa Elemen" outside inputs!)
const bodyCtxEv = new MockEvent("contextmenu");
doc.body.dispatchEvent(bodyCtxEv);
assert.equal(bodyCtxEv.defaultPrevented, true, "contextmenu on body must be prevented");

const inputEl = doc.createElement("input");
doc.body.appendChild(inputEl);
const inputCtxEv = new MockEvent("contextmenu");
inputEl.dispatchEvent(inputCtxEv);
assert.equal(inputCtxEv.defaultPrevented, false, "contextmenu inside <input> should remain allowed");

// Check Right-Click Copy & Paste workflow (card -> "Salin isi kartu" -> canvas -> "Tempel di sini")!
cards[0].dispatchEvent(new MockEvent("contextmenu", { clientX: 220, clientY: 180 }));
await new Promise((r) => setTimeout(r, 20));
const copyCardBtn = doc.querySelectorAll(".ctx-item").find((b) => b.textContent === "Salin isi kartu");
const copyAnsBtn = doc.querySelectorAll(".ctx-item").find((b) => b.textContent === "Salin jawaban");
const dupCardBtn = doc.querySelectorAll(".ctx-item").find((b) => b.textContent === "Duplikat kartu");
const titleCardBtn = doc.querySelectorAll(".ctx-item").find((b) => b.textContent === "Ganti judul");
const customCardColor = doc.querySelector("[data-card-custom-hex]");
assert.ok(copyCardBtn && copyAnsBtn && dupCardBtn && titleCardBtn && customCardColor, "Card context menu must show Ganti judul, custom color picker, Salin, and Duplikat");
copyCardBtn.click();
await new Promise((r) => setTimeout(r, 15));

const beforePasteCount = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
papanStage.dispatchEvent(new MockEvent("contextmenu", { clientX: 480, clientY: 320 }));
const pasteHereBtn = doc.querySelectorAll(".ctx-item").find((b) => b.textContent === "Tempel di sini");
assert.ok(pasteHereBtn, "Empty canvas context menu must show Tempel di sini");
pasteHereBtn.click();
await new Promise((r) => setTimeout(r, 20));
const afterPasteCount = ipcCalls.filter((c) => c.cmd === "upsert_board_block").length;
assert.equal(afterPasteCount, beforePasteCount + 1, "Clicking Tempel di sini should upsert pasted card onto board");

// Check Step Player (◀ ▶ Putar Semua) + Pindah Ruas badge on floating step card!
const liveForSteps = doc.querySelectorAll(".board-card");
liveForSteps[0].dispatchEvent(new MockEvent("contextmenu", { clientX: 220, clientY: 180 }));
await new Promise((r) => setTimeout(r, 20));
const methodBtn = doc.querySelector(".ctx-method");
assert.ok(methodBtn, "Card context menu must render solving method button");
methodBtn.click();
await new Promise((r) => setTimeout(r, 25));
const playerRoot = doc.querySelector("[data-player-root]");
assert.ok(playerRoot, "Multi-step card must mount Step Player controls");
const spNext = playerRoot.querySelector("[data-sp-next]");
const spAll = playerRoot.querySelector("[data-sp-all]");
const spCounter = playerRoot.querySelector("[data-sp-counter]");
spNext.click();
assert.equal(spCounter.textContent, "Langkah 2 / 3", "Clicking ▶ should advance step counter");
spAll.click();
assert.equal(spCounter.textContent, "Semua (3)", "Clicking Semua should reveal all steps");
doc.querySelector("[data-step-close]")?.click();

// Check Catalog drawer -> SD..Kuliah level filter + "Lanjutan" tab -> Taruh formula triggers Tauri upsert!
doc.getElementById("btn-drawer-catalog").click();
const sdLevelBtn = doc.querySelector('.catalog-level-pill[data-level="sd"]');
assert.ok(sdLevelBtn, "Catalog must include SD level filter pill");
sdLevelBtn.click();
const sdCards = doc.querySelectorAll('.formula-item[data-formula-level="sd"]');
assert.ok(sdCards.length >= 10, `Expected >=10 SD formulas when SD level filter is active, got ${sdCards.length}`);
const allLevelBtn = doc.querySelector('.catalog-level-pill[data-level="all"]');
allLevelBtn?.click();
const lanjutanTab = doc.querySelector('.catalog-tab[data-cat="lanjutan"]');
assert.ok(lanjutanTab, "Catalog must include Lanjutan category button");
lanjutanTab.click();
const putBtns = doc.querySelectorAll("[data-fput]");
assert.ok(putBtns.length >= 7, `Expected >=7 Tahap C formulas in Lanjutan catalog, got ${putBtns.length}`);
putBtns[0].click();
await new Promise((r) => setTimeout(r, 20));
assert.ok(
  ipcCalls.some((c) => c.cmd === "upsert_board_block"),
  "Clicking Taruh in Lanjutan catalog should invoke upsert_board_block"
);

// Check Statistik interactive widget cards spawn cleanly on Papan (including t-Test)!
const btnStatsDrawer = doc.getElementById("btn-drawer-stats");
assert.ok(btnStatsDrawer, "Statistik drawer button should exist in Papan toolbar");
btnStatsDrawer.click();
const spawnSummaryBtn = doc.querySelector('[data-spawn-widget="summary"]');
assert.ok(spawnSummaryBtn, "Summary Statistik widget picker button should exist");
spawnSummaryBtn.click();
await new Promise((r) => setTimeout(r, 30));
const summaryWidget = doc.querySelector('.board-widget-card[data-widget-kind="summary"]');
assert.ok(summaryWidget, "Spawning Statistik summary should mount a board widget card on Papan");
const ttestRes = summaryWidget.querySelector("[data-stres]");
assert.ok(ttestRes && ttestRes.querySelectorAll(".stat-pill").length === 5, "Statistik widget t-Test pane should render 5 result pills");

// Check Pie, Normal, Regression, and 3D Solid interactive widgets spawn & switch cleanly!
for (const wk of ["pie", "normal", "regression"]) {
  const picker = doc.querySelector(`[data-spawn-widget="${wk}"]`);
  assert.ok(picker, `Widget picker for ${wk} should exist`);
  picker.click();
}
await new Promise((r) => setTimeout(r, 30));
assert.ok(doc.querySelector('.board-widget-card[data-widget-kind="pie"] [data-pslider]'), "Pie widget should expose live slice slider");
assert.ok(doc.querySelector('.board-widget-card[data-widget-kind="normal"] [data-nx1-rng]'), "Normal widget should expose live x1 slider");
assert.ok(doc.querySelector('.board-widget-card[data-widget-kind="regression"] [data-rres]'), "Regression widget should expose residual toggle");

const solidPicker = doc.querySelector('[data-spawn-widget="solid3d"]');
assert.ok(solidPicker, "Bangun 3D picker should exist in + Widget drawer");
solidPicker.click();
const solidWidget = doc.querySelector('.board-widget-card[data-widget-kind="solid3d"]');
assert.ok(solidWidget, "Spawning Bangun 3D should mount solid3d widget on Papan");
const solidCanvas = solidWidget.querySelector("[data-s3d-canvas]");
assert.ok(solidCanvas && solidCanvas.drawStats.strokes > 0, "Solid 3D canvas should draw 3D edges immediately");
for (const shapeBtn of solidWidget.querySelectorAll("[data-s3d-kind]")) {
  shapeBtn.click();
}
solidWidget.querySelector('[data-s3d-tab="net"]').click();
assert.ok(solidWidget.querySelector('[data-s3d-pane="net"] svg'), "Solid 3D Jaring tab should render unfolded net SVG");
solidWidget.querySelector('[data-s3d-tab="steps"]').click();
assert.ok(solidWidget.querySelectorAll('[data-s3d-pane="steps"] .stats-step-item').length >= 2, "Solid 3D Langkah tab should render formula steps");
// Verify Bangun 3D free numeric input (> 12) + Liter conversion (bathtub test!)
const boxBtn = solidWidget.querySelector('[data-s3d-kind="box"]');
boxBtn.click();
const numP = solidWidget.querySelector('[data-s3d-num="p"]');
assert.ok(numP, "Bangun 3D should expose free numeric input for dimensions");
numP.value = "120";
numP.dispatchEvent(new MockEvent("input"));
assert.ok(solidWidget.querySelector(".stat-pill-sub"), "Bangun 3D should show automatic Liter/m² unit conversion");

// Verify Satuan (Unit Converter & Mixed-Unit Calculator + cross-dimension collision guard + Sat Keypad tab!)
assert.ok(doc.querySelector('[data-kpad="units"]'), "Keypad should include Sat (units) tab");
const unitsPicker = doc.querySelector('[data-spawn-widget="units"]');
assert.ok(unitsPicker, "Satuan picker should exist in + Widget drawer");
unitsPicker.click();
const unitsWidget = doc.querySelector('.board-widget-card[data-widget-kind="units"]');
assert.ok(unitsWidget, "Spawning Satuan should mount units widget on Papan");
assert.ok(unitsWidget.querySelectorAll(".unit-conv-cell").length >= 6, "Units converter should render dimension table");
unitsWidget.querySelector('[data-um="mixed"]').click();
const mixedInp = unitsWidget.querySelector("[data-umixed]");
mixedInp.value = "5 m + 2 L";
mixedInp.dispatchEvent(new MockEvent("input"));
assert.ok(
  unitsWidget.querySelector("[data-uerr]").textContent.includes("tidak sejenis"),
  "Mixed-unit calculator must reject cross-dimension collision (m + L) cleanly",
);
mixedInp.value = "1 km + 250 m - 50 cm";
mixedInp.dispatchEvent(new MockEvent("input"));
assert.equal(unitsWidget.querySelector("[data-uerr]").textContent, "", "Valid mixed-unit expression should have no error");

// Fullscreen regression guard: inline zIndex must clear so fullscreen card stays ABOVE .step-fs-backdrop (z-index: 115)!
solidWidget.querySelector("[data-w-fs]").click();
assert.ok(solidWidget.classList.contains("is-fullscreen"), "Solid 3D widget should enter fullscreen");
assert.equal(solidWidget.style.zIndex, "", "Fullscreen widget must clear inline zIndex so it is never trapped behind .step-fs-backdrop");
solidWidget.querySelector("[data-w-fs]").click();
for (const closeBtn of doc.querySelectorAll("[data-w-close]")) {
  closeBtn.click();
}

// Check Mode tabs switch cleanly (`Latihan` -> `Grafik` -> `Papan`) + Sektor Latihan interaction
doc.querySelector('.mode-tab[data-tab="practice"]').click();
assert.ok(doc.getElementById("panel-practice").classList.contains("active"), "Tab practice failed to activate");
assert.ok(doc.querySelector(".shell").classList.contains("is-practice-mode"), "Shell must set is-practice-mode on Latihan tab");
assert.equal(doc.querySelectorAll("#practice-nodes-layer .cosmic-node").length, 4, "Sektor Latihan must spawn 4 default cosmic nodes");
// Activate first cosmic node -> lazy generate -> verify Focus Zoom dimming + Peta Orbit -> wrong MC (Shield 3->2 + Retakan) -> correct MC (cleared + Sektor: 1/4) -> Lanjut ke Planet Terdekat
doc.querySelectorAll("#practice-nodes-layer .cosmic-node")[0].click();
await new Promise((r) => setTimeout(r, 15));
assert.equal(doc.getElementById("practice-bubble-host").hidden, false, "Callout overlay must open after clicking a node");
assert.ok(doc.getElementById("practice-stage").classList.contains("is-focus-mode"), "Stage must enter is-focus-mode on node click");
assert.equal(doc.querySelectorAll("#practice-nodes-layer .cosmic-node.is-dimmed").length, 3, "Other 3 planets must be dimmed during Focus Zoom");
assert.equal(doc.getElementById("btn-practice-overview").hidden, false, "Peta Orbit button must appear during Focus Zoom");
assert.equal(doc.getElementById("practice-keypad-toggle").hidden, true, "Keypad toggle must stay hidden in Pilihan Ganda mode");
const focusTransformBeforeAnswer = doc.getElementById("practice-sector-world").style.transform;
doc.querySelector('#practice-bubble-host [data-opt-idx="1"]').click();
assert.ok(doc.getElementById("practice-stage").classList.contains("is-focus-mode"), "Clicking wrong option must NOT exit Focus Zoom");
assert.equal(doc.getElementById("practice-sector-world").style.transform, focusTransformBeforeAnswer, "Clicking wrong option must NOT reset .sector-world transform");
assert.ok(doc.querySelector('#practice-bubble-host [data-opt-idx="1"]').classList.contains("is-cracked"), "Wrong option must trigger Retakan Dimensi");
assert.ok(doc.querySelector("#practice-bubble-host .practice-shield-text").textContent.includes("2/3"), "Planet shield must decrease from 3/3 to 2/3");
// Trigger 2 more wrong options -> Shield 0/3 -> permanent Remnant SVG swap + Kotak Hitam Evaluasi
doc.querySelector('#practice-bubble-host [data-opt-idx="2"]').click();
doc.querySelector('#practice-bubble-host [data-opt-idx="3"]').click();
assert.ok(doc.getElementById("practice-stage").classList.contains("is-focus-mode"), "Reaching Shield 0/3 must stay in Focus Zoom");
assert.ok(doc.querySelector("#practice-nodes-layer .cosmic-node.is-focused .is-remnant-svg"), "Shield 0/3 must swap planet SVG to Remnant SVG");
assert.ok(doc.querySelector("#practice-bubble-host .practice-eval-history"), "Remnant node must display Kotak Hitam Evaluasi history");
// Click Lanjut ke Planet Terdekat -> answer remaining 3 active nodes correctly -> verify "Sektor Tuntas" mixed banner!
doc.querySelector("#practice-bubble-host [data-next-nearest]").click();
await new Promise((r) => setTimeout(r, 15));
doc.querySelector('#practice-bubble-host [data-opt-idx="0"]').click();
assert.equal(doc.getElementById("practice-progress-label").textContent, "Sektor: 1/4 · 1 Hancur", "HUD must show cleared and remnant count");
assert.ok(doc.querySelector("#practice-bubble-host .practice-bubble-scroll") && doc.querySelector("#practice-bubble-host .practice-bubble-actions"), "Panel must split scrollable body from pinned action footer");
assert.ok(doc.querySelector("#practice-bubble-host [data-next-nearest]"), "Lanjut ke Planet Terdekat button must appear after clearing node");
// Clear last 2 nodes to finish the 4-node sector (3 Selamat, 1 Hancur)
for (let step = 0; step < 2; step++) {
  doc.querySelector("#practice-bubble-host [data-next-nearest]").click();
  await new Promise((r) => setTimeout(r, 15));
  doc.querySelector('#practice-bubble-host [data-opt-idx="0"]').click();
}
assert.equal(doc.getElementById("practice-progress-label").textContent, "Tuntas: 3/4 · 1 Hancur", "HUD must show Tuntas when cleared + remnant === total");
assert.equal(doc.getElementById("practice-complete-banner").hidden, false, "Sektor Tuntas banner must appear when cleared + remnant === total");
assert.ok(doc.querySelector("#practice-complete-banner .practice-victory-title").textContent.includes("3 Selamat, 1 Hancur"), "Banner must summarize selamat and hancur counts");
// Test Buka di Papan bridge
doc.querySelector("#practice-bubble-host [data-open-board]").click();
await new Promise((r) => setTimeout(r, 25));
assert.ok(doc.getElementById("panel-board").classList.contains("active"), "Buka di Papan must switch back to board tab");

for (const tab of ["graph", "board"]) {
  doc.querySelector(`.mode-tab[data-tab="${tab}"]`).click();
  assert.ok(doc.getElementById(`panel-${tab}`).classList.contains("active"), `Tab ${tab} failed to activate`);
}

// ---------------------------------------------------------------------------
// 5. Phase 4 Benchmark: 80-Card Board 60-Frame Zoom/Pan UI Sync Budget (<16.6ms)
// ---------------------------------------------------------------------------
const spatialLayer = doc.getElementById("spatial-board-layer");
for (let i = 0; i < 80; i++) {
  const c = doc.createElement("div");
  c.className = "board-card";
  c.setAttribute("data-id", `stress_${i}`);
  spatialLayer.appendChild(c);
}

const frameDurationsMs = [];
for (let f = 0; f < 60; f++) {
  const t0 = performance.now();
  doc.getElementById(f % 2 === 0 ? "btn-zoom-in" : "btn-zoom-out").click();
  frameDurationsMs.push(performance.now() - t0);
}
frameDurationsMs.sort((a, b) => a - b);
const avgMs = frameDurationsMs.reduce((a, b) => a + b, 0) / frameDurationsMs.length;
const p95Ms = frameDurationsMs[Math.floor(frameDurationsMs.length * 0.95)];
const maxMs = frameDurationsMs[frameDurationsMs.length - 1];
assert.ok(p95Ms < 16.6, `UI 80-card frame p95 exceeded 60fps budget: ${p95Ms.toFixed(2)} ms`);

// Verify .is-camera-moving activates on interactive wheel pan and clears cleanly after ~120ms idle settle
const stageEl = doc.getElementById("canvas-stage");
const wheelPanEv = new MockEvent("wheel", { bubbles: true, cancelable: true });
wheelPanEv.deltaX = 0;
wheelPanEv.deltaY = 120;
wheelPanEv.deltaMode = 0;
wheelPanEv.ctrlKey = false;
wheelPanEv.metaKey = false;
wheelPanEv.shiftKey = false;
stageEl.dispatchEvent(wheelPanEv);
assert.equal(doc.body.classList.contains("is-camera-moving"), true, "Interactive wheel pan must activate .is-camera-moving");
await new Promise((r) => setTimeout(r, 175));
assert.equal(doc.body.classList.contains("is-camera-moving"), false, ".is-camera-moving must clear automatically after 120ms idle settle");

// Verify Acak Latar button updates and persists mathra_backdrop_seed cleanly
const shuffleBgBtn = doc.getElementById("btn-shuffle-bg");
assert.ok(shuffleBgBtn, "Acak Latar button (#btn-shuffle-bg) must exist in Alat toolbar");
shuffleBgBtn.click();
const seed1 = globalThis.localStorage.getItem("mathra_backdrop_seed");
assert.ok(seed1 && Number(seed1) > 0, `Acak Latar must persist positive mathra_backdrop_seed, got: ${seed1}`);
shuffleBgBtn.click();
const seed2 = globalThis.localStorage.getItem("mathra_backdrop_seed");
assert.notEqual(seed2, seed1, "Second Acak Latar click must generate a different backdrop seed");
assert.equal(consoleErrors.length, 0, `Console errors during smoke & camera idle check: ${consoleErrors.join(" | ")}`);

console.log(
  `[Phase 3] Frontend UI Smoke & Interaction: PASS (0 console errors, 4 starter cards, 0 ghost-triangle strokes, zoom-scale OK, contextmenu guard OK, Lanjutan catalog OK, t-Test OK)`
);
console.log(
  `[Phase 4] Frontend 80-Card 60fps Zoom/Redraw Sync (60 frames): avg ${avgMs.toFixed(3)} ms | p95 ${p95Ms.toFixed(3)} ms | max ${maxMs.toFixed(3)} ms (budget 16.6 ms)`
);
