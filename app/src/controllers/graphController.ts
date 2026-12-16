import { isTauriRuntime, listCurveParameters } from "../bridge";
import { MathraCanvas3Layer } from "../canvas3Layer";
import { classifyGraphExpression, getGraphKindBadge } from "../graph/implicitPlot";
import {
  escapeHtml,
  renderKatexHtml,
  showToast,
} from "../ui/domUtils";
import {
  type AppContext,
  type GraphParamSlider,
  CURVE_PALETTE,
} from "./appContext";

export function mountGraphController(ctx: AppContext): void {
  const { graphStage, hudEl } = ctx.dom;
  const { curves } = ctx.state;
  const curveErrorById = new Map<string, string | null>();
  const syncCurveRowErrors = () => {
    curveListEl.querySelectorAll<HTMLElement>(".curve-row[data-curve-id]").forEach((row) => {
      const id = row.dataset.curveId ?? "";
      const errMsg = curveErrorById.get(id) ?? null;
      const errEl = row.querySelector<HTMLElement>(".curve-row-error");
      if (errEl) {
        errEl.textContent = errMsg ?? "";
        errEl.hidden = !errMsg;
      }
    });
  };

  ctx.state.graphCanvas = new MathraCanvas3Layer(graphStage, {
    boardOnly: false,
    onImplicitSamples: (visibleCurves, samples) => {
      curveErrorById.clear();
      visibleCurves.forEach((c, i) => {
        const s = samples[i];
        if (s?.error) curveErrorById.set(c.id, s.error);
      });
      syncCurveRowErrors();
    },
    onGeometryHud: (hud) => {
      hudEl.innerHTML = `
        <div class="hud-metric">
          <span class="hud-label">Jarak |AB|</span>
          <span class="hud-val">${renderKatexHtml(hud.distance_latex)} ≈ ${hud.distance_f64.toFixed(3)}</span>
        </div>
        <div class="hud-metric">
          <span class="hud-label">Gradien m</span>
          <span class="hud-val">${renderKatexHtml(hud.slope_latex)} (${hud.angle_deg.toFixed(1)}°)</span>
        </div>
        <div class="hud-metric">
          <span class="hud-label">Persamaan garis</span>
          <span class="hud-val">${renderKatexHtml(hud.line_latex)}</span>
        </div>
        <div class="hud-metric">
          <span class="hud-label">Resultan &amp; dot</span>
          <span class="hud-val">${renderKatexHtml(hud.resultant_latex)} · ${renderKatexHtml(hud.dot_latex)}</span>
        </div>
      `;
    },
  });

  let showGraphGrid = true;
  let showGraphVectors = true;
  let showGraphAB = true;
  let graphTraceMode = false;
  const graphSidebarEl = document.getElementById("graph-sidebar")!;
  const btnGraphPanelToggle = document.getElementById("btn-graph-panel-toggle") as HTMLButtonElement | null;
  const btnGraphPanelClose = document.getElementById("btn-graph-panel-close") as HTMLButtonElement | null;
  const btnGraphGrid = document.getElementById("btn-graph-grid") as HTMLButtonElement;
  const btnGraphVec = document.getElementById("btn-graph-vec") as HTMLButtonElement;
  const btnGraphAB = document.getElementById("btn-graph-ab") as HTMLButtonElement;
  const btnGraphTrace = document.getElementById("btn-graph-trace") as HTMLButtonElement;

  const setGraphPanelOpen = (open: boolean) => {
    graphSidebarEl.classList.toggle("is-collapsed", !open);
    btnGraphPanelToggle?.classList.toggle("is-hidden", open);
    requestAnimationFrame(() => ctx.state.graphCanvas.resize(false));
  };
  setGraphPanelOpen(window.innerWidth > 780);
  btnGraphPanelToggle?.addEventListener("click", () => setGraphPanelOpen(true));
  btnGraphPanelClose?.addEventListener("click", () => setGraphPanelOpen(false));

  btnGraphTrace.addEventListener("click", () => {
    graphTraceMode = !graphTraceMode;
    ctx.state.graphCanvas.setTraceMode(graphTraceMode);
    btnGraphTrace.classList.toggle("is-on", graphTraceMode);
    showToast(
      graphTraceMode
        ? "Mode Trace aktif. Geser jari di kurva untuk lihat (x, y)."
        : "Mode Trace nonaktif (ketuk kurva tetap menampilkan titik)",
    );
  });

  btnGraphAB.addEventListener("click", () => {
    showGraphAB = !showGraphAB;
    ctx.state.graphCanvas.setShowPointsAB(showGraphAB);
    btnGraphAB.classList.toggle("is-on", showGraphAB);
    hudEl.style.display = showGraphGrid && showGraphAB ? "grid" : "none";
  });

  btnGraphGrid.addEventListener("click", () => {
    showGraphGrid = !showGraphGrid;
    ctx.state.graphCanvas.setShowCartesian(showGraphGrid);
    btnGraphGrid.classList.toggle("is-on", showGraphGrid);
    btnGraphGrid.textContent = showGraphGrid ? "Grid" : "Polos";
    hudEl.style.display = showGraphGrid && showGraphAB ? "grid" : "none";
  });

  btnGraphVec.addEventListener("click", () => {
    showGraphVectors = !showGraphVectors;
    ctx.state.graphCanvas.setShowVectors(showGraphVectors);
    btnGraphVec.classList.toggle("is-on", showGraphVectors);
  });

  document.getElementById("btn-graph-zoom-in")?.addEventListener("click", () => ctx.state.graphCanvas.zoomBy(1.25));
  document.getElementById("btn-graph-zoom-out")?.addEventListener("click", () => ctx.state.graphCanvas.zoomBy(0.8));
  document.getElementById("btn-graph-reset")?.addEventListener("click", () => ctx.state.graphCanvas.resetView());

  // Curves & Custom Interactive Parameters (inside dedicated `Grafik` tab).
  const graphParams: GraphParamSlider[] = [];
  let detectedMissingParams: string[] = [];
  let paramAnimRaf: number | null = null;
  let paramAnimLastTs = 0;

  const curveListEl = document.getElementById("curve-list")!;
  const paramListEl = document.getElementById("param-list")!;
  const paramDetectBarEl = document.getElementById("param-detect-bar")!;
  const paramNameInputEl = document.getElementById("param-name-input") as HTMLInputElement;

  const pushGraphParamsToCanvas = () => {
    const map: Record<string, number> = {};
    for (const p of graphParams) {
      map[p.name] = p.value;
    }
    ctx.state.graphCanvas.setParameters(map);
  };

  const formatParamVal = (v: number) =>
    Number.isInteger(v) ? String(v) : Number(v.toFixed(3)).toString();

  const stopParamAnimIfIdle = () => {
    if (!graphParams.some((p) => p.playing) && paramAnimRaf !== null) {
      cancelAnimationFrame(paramAnimRaf);
      paramAnimRaf = null;
    }
  };

  const stepParamAnim = (ts: number) => {
    const graphActive = document.getElementById("panel-graph")?.classList.contains("active");
    if (!graphActive || !graphParams.some((p) => p.playing)) {
      paramAnimRaf = null;
      return;
    }
    const dt = paramAnimLastTs ? Math.min((ts - paramAnimLastTs) / 1000, 0.05) : 0.016;
    paramAnimLastTs = ts;

    let changed = false;
    for (const p of graphParams) {
      if (!p.playing) continue;
      const span = Math.max(0.1, p.max - p.min);
      let next = p.value + p.dir * span * 0.18 * dt;
      if (next >= p.max) {
        next = p.max;
        p.dir = -1;
      } else if (next <= p.min) {
        next = p.min;
        p.dir = 1;
      }
      p.value = Math.round(next / p.step) * p.step;
      changed = true;
      const sliderEl = paramListEl.querySelector<HTMLInputElement>(
        `.param-range[data-pname="${CSS.escape(p.name)}"]`,
      );
      const valEl = paramListEl.querySelector<HTMLInputElement>(
        `.param-val-input[data-pname="${CSS.escape(p.name)}"]`,
      );
      if (sliderEl) sliderEl.value = String(p.value);
      if (valEl && document.activeElement !== valEl) valEl.value = formatParamVal(p.value);
    }
    if (changed) {
      pushGraphParamsToCanvas();
    }
    paramAnimRaf = requestAnimationFrame(stepParamAnim);
  };

  const ensureParamAnimLoop = () => {
    if (paramAnimRaf === null && graphParams.some((p) => p.playing)) {
      paramAnimLastTs = 0;
      paramAnimRaf = requestAnimationFrame(stepParamAnim);
    }
  };

  const renderParamDetectBar = () => {
    const existing = new Set(graphParams.map((p) => p.name));
    const missing = detectedMissingParams.filter((n) => !existing.has(n));
    if (missing.length === 0) {
      paramDetectBarEl.style.display = "none";
      paramDetectBarEl.innerHTML = "";
      return;
    }
    paramDetectBarEl.style.display = "flex";
    paramDetectBarEl.innerHTML = `
      <span class="param-detect-label">Terdeteksi:</span>
      ${missing
        .map(
          (name) =>
            `<button class="param-detect-chip" data-add-param="${escapeHtml(name)}" type="button">+ ${escapeHtml(name)}</button>`,
        )
        .join("")}
      ${missing.length > 1 ? '<button class="param-detect-chip is-all" data-add-all-params="1" type="button">+ Semua</button>' : ""}
    `;
    paramDetectBarEl.querySelectorAll<HTMLButtonElement>("[data-add-param]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const name = btn.dataset.addParam;
        if (name) addGraphParameter(name);
      });
    });
    paramDetectBarEl.querySelector("[data-add-all-params]")?.addEventListener("click", () => {
      for (const name of missing) {
        addGraphParameter(name, false);
      }
      renderParamsList();
      renderParamDetectBar();
      pushGraphParamsToCanvas();
    });
  };

  const detectCurveParameters = async () => {
    const exprs = curves.map((c) => c.expression).filter((s) => s.trim().length > 0);
    try {
      detectedMissingParams = await listCurveParameters(exprs);
    } catch {
      detectedMissingParams = [];
    }
    renderParamDetectBar();
  };

  const renderParamsList = () => {
    paramListEl.innerHTML = "";
    if (graphParams.length === 0) {
      paramListEl.innerHTML =
        '<div class="formula-note">Ketik parameter bebas di rumus (mis. <code>a*sin(k*x + p)</code>) atau tambah manual di atas.</div>';
      return;
    }
    for (let idx = 0; idx < graphParams.length; idx++) {
      const p = graphParams[idx];
      const item = document.createElement("div");
      item.className = "param-card";
      item.innerHTML = `
        <div class="param-card-top">
          <div class="param-name-val">
            <strong class="param-sym">${escapeHtml(p.name)}</strong>
            <span style="color:var(--ink-muted)">=</span>
            <input class="param-val-input" data-pname="${escapeHtml(p.name)}" type="number" step="any" value="${formatParamVal(p.value)}" />
          </div>
          <div class="param-card-btns">
            <button class="btn-subtle param-play-btn ${p.playing ? "is-on" : ""}" type="button" title="${p.playing ? "Jeda animasi" : "Animasikan parameter"}">${p.playing ? "⏸" : "▶"}</button>
            <button class="card-menu-btn param-del-btn" type="button" title="Hapus parameter">×</button>
          </div>
        </div>
        <input class="param-range" data-pname="${escapeHtml(p.name)}" type="range" min="${p.min}" max="${p.max}" step="${p.step}" value="${p.value}" />
        <div class="param-bounds">
          <label>min <input class="param-bound-inp" data-b="min" type="number" step="any" value="${p.min}" /></label>
          <label>max <input class="param-bound-inp" data-b="max" type="number" step="any" value="${p.max}" /></label>
          <label>step <input class="param-bound-inp" data-b="step" type="number" step="any" value="${p.step}" /></label>
        </div>
      `;

      const rangeEl = item.querySelector<HTMLInputElement>(".param-range")!;
      const valEl = item.querySelector<HTMLInputElement>(".param-val-input")!;

      rangeEl.addEventListener("input", () => {
        const v = Number(rangeEl.value);
        if (!Number.isFinite(v)) return;
        p.value = v;
        valEl.value = formatParamVal(v);
        pushGraphParamsToCanvas();
      });

      valEl.addEventListener("change", () => {
        const v = Number(valEl.value);
        if (!Number.isFinite(v)) {
          valEl.value = formatParamVal(p.value);
          return;
        }
        p.value = v;
        if (v < p.min) {
          p.min = Math.floor(v - 5);
          rangeEl.min = String(p.min);
          item.querySelector<HTMLInputElement>('[data-b="min"]')!.value = String(p.min);
        }
        if (v > p.max) {
          p.max = Math.ceil(v + 5);
          rangeEl.max = String(p.max);
          item.querySelector<HTMLInputElement>('[data-b="max"]')!.value = String(p.max);
        }
        rangeEl.value = String(v);
        pushGraphParamsToCanvas();
      });

      item.querySelectorAll<HTMLInputElement>(".param-bound-inp").forEach((bi) => {
        bi.addEventListener("change", () => {
          const v = Number(bi.value);
          if (!Number.isFinite(v)) return;
          if (bi.dataset.b === "min" && v < p.max) {
            p.min = v;
            rangeEl.min = String(v);
          } else if (bi.dataset.b === "max" && v > p.min) {
            p.max = v;
            rangeEl.max = String(v);
          } else if (bi.dataset.b === "step" && v > 0) {
            p.step = v;
            rangeEl.step = String(v);
          }
        });
      });

      item.querySelector(".param-play-btn")!.addEventListener("click", () => {
        p.playing = !p.playing;
        renderParamsList();
        if (p.playing) {
          ensureParamAnimLoop();
        } else {
          stopParamAnimIfIdle();
        }
      });

      item.querySelector(".param-del-btn")!.addEventListener("click", () => {
        graphParams.splice(idx, 1);
        stopParamAnimIfIdle();
        renderParamsList();
        renderParamDetectBar();
        pushGraphParamsToCanvas();
      });

      paramListEl.appendChild(item);
    }
  };

  const VALID_PARAM_RE = /^[a-zA-Z\u0370-\u03FF][a-zA-Z0-9_\u0370-\u03FF]{0,11}$/;
  const RESERVED_PARAM_NAMES = new Set([
    "x",
    "y",
    "pi",
    "π",
    "e",
    "tau",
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
  ]);

  const addGraphParameter = (rawName: string, refresh = true) => {
    const name = rawName.trim();
    if (!VALID_PARAM_RE.test(name) || RESERVED_PARAM_NAMES.has(name.toLowerCase())) {
      showToast("Nama parameter harus huruf (selain x, y, pi, e, sin, dll.)");
      return;
    }
    if (graphParams.some((p) => p.name === name)) {
      if (refresh) showToast(`Parameter '${name}' sudah ada`);
      return;
    }
    graphParams.push({
      name,
      value: 1,
      min: -10,
      max: 10,
      step: 0.1,
      playing: false,
      dir: 1,
    });
    if (refresh) {
      renderParamsList();
      renderParamDetectBar();
      pushGraphParamsToCanvas();
    }
  };

  document.getElementById("btn-add-param")?.addEventListener("click", () => {
    const val = paramNameInputEl.value.trim();
    if (!val) {
      const pool = ["a", "b", "c", "k", "m", "n", "p", "q", "r", "w"];
      const existing = new Set(graphParams.map((p) => p.name));
      const pick = pool.find((ch) => !existing.has(ch)) ?? `p${graphParams.length + 1}`;
      addGraphParameter(pick);
      return;
    }
    for (const part of val.split(/[,\s;]+/).filter(Boolean)) {
      addGraphParameter(part, false);
    }
    paramNameInputEl.value = "";
    renderParamsList();
    renderParamDetectBar();
    pushGraphParamsToCanvas();
  });

  paramNameInputEl.addEventListener("keydown", (ke) => {
    if (ke.key === "Enter") {
      ke.preventDefault();
      document.getElementById("btn-add-param")?.click();
    }
  });

  let curveInputDebounce: number | null = null;
  const syncCurvesAndDetect = () => {
    ctx.state.graphCanvas.setCurves([...curves]);
    void detectCurveParameters();
    ctx.actions.scheduleSessionSave();
  };

  const renderCurvesList = () => {
    curveListEl.innerHTML = "";
    curves.forEach((curve, idx) => {
      const kind = classifyGraphExpression(curve.expression);
      const badge = getGraphKindBadge(kind);
      const errMsg = curveErrorById.get(curve.id) ?? "";
      const row = document.createElement("div");
      row.className = curve.visible ? "curve-row" : "curve-row is-hidden-curve";
      row.dataset.curveId = curve.id;
      row.innerHTML = `
        <div class="curve-row-main">
          <button class="curve-swatch-btn" type="button" title="${curve.visible ? "Sembunyikan kurva" : "Tampilkan kurva"}" style="background:${curve.visible ? curve.color : "transparent"};border-color:${curve.color}"></button>
          <span class="curve-kind-badge is-${kind}" title="${escapeHtml(badge.title)}">${escapeHtml(badge.label)}</span>
          <input class="curve-input" value="${curve.expression.replace(/"/g, "&quot;")}" aria-label="Rumus kurva atau pertidaksamaan 2D" />
          <button class="btn-subtle curve-del-btn" type="button" style="padding:3px 7px;min-height:26px;min-width:26px">×</button>
        </div>
        <div class="curve-row-error" ${errMsg ? "" : "hidden"}>${escapeHtml(errMsg)}</div>
      `;
      const badgeEl = row.querySelector<HTMLElement>(".curve-kind-badge")!;
      const updateRowBadge = (val: string) => {
        const nextKind = classifyGraphExpression(val);
        const nextBadge = getGraphKindBadge(nextKind);
        badgeEl.className = `curve-kind-badge is-${nextKind}`;
        badgeEl.textContent = nextBadge.label;
        badgeEl.title = nextBadge.title;
      };
      row.querySelector(".curve-swatch-btn")!.addEventListener("click", () => {
        curve.visible = !curve.visible;
        renderCurvesList();
        ctx.state.graphCanvas.setCurves([...curves]);
      });
      const inp = row.querySelector("input")!;
      inp.addEventListener("input", () => {
        curve.expression = inp.value;
        updateRowBadge(inp.value);
        if (curveInputDebounce !== null) clearTimeout(curveInputDebounce);
        curveInputDebounce = window.setTimeout(() => {
          syncCurvesAndDetect();
        }, 120);
      });
      inp.addEventListener("change", () => {
        curve.expression = inp.value;
        updateRowBadge(inp.value);
        syncCurvesAndDetect();
      });
      row.querySelector(".curve-del-btn")!.addEventListener("click", () => {
        curves.splice(idx, 1);
        curveErrorById.delete(curve.id);
        renderCurvesList();
        syncCurvesAndDetect();
      });
      curveListEl.appendChild(row);
    });
  };

  const plotExpressionInGraph = async (expr: string, replaceAll = false) => {
    if (replaceAll) {
      curves.length = 0;
      curveErrorById.clear();
    }
    const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
    curves.push({ id: `c_${Date.now()}`, expression: expr, color, visible: true });
    renderCurvesList();
    ctx.actions.switchModeTab("graph");
    try {
      const found = await listCurveParameters(curves.map((c) => c.expression));
      detectedMissingParams = found;
      for (const pname of found) {
        if (!graphParams.some((p) => p.name === pname)) {
          addGraphParameter(pname, false);
        }
      }
    } catch {
      // ignore detection errors
    }
    renderParamsList();
    renderParamDetectBar();
    pushGraphParamsToCanvas();
    ctx.state.graphCanvas.setCurves([...curves]);
  };

  document.querySelectorAll<HTMLButtonElement>(".graph-preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const expr = chip.dataset.gpreset;
      if (expr) {
        void plotExpressionInGraph(expr, true);
        const kind = classifyGraphExpression(expr);
        showToast(kind === "explicit" ? `Preset dimuat: y = ${expr}` : `Preset dimuat: ${expr}`);
      }
    });
  });

  document.getElementById("btn-add-curve")?.addEventListener("click", () => {
    const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
    curves.push({ id: `c_${Date.now()}`, expression: "a*sin(b*x)", color, visible: true });
    renderCurvesList();
    syncCurvesAndDetect();
  });

  renderCurvesList();
  renderParamsList();

  ctx.actions.pushGraphParamsToCanvas = pushGraphParamsToCanvas;
  ctx.actions.ensureParamAnimLoop = ensureParamAnimLoop;
  ctx.actions.detectCurveParameters = detectCurveParameters;
  ctx.actions.renderCurvesList = renderCurvesList;
  ctx.actions.plotExpressionInGraph = plotExpressionInGraph;

  if (!isTauriRuntime()) {
    const errEl = document.getElementById("board-error");
    if (errEl) {
      errEl.textContent = "Jalankan via `npm run tauri dev` agar mesin Rust mathra-core aktif.";
    }
  }

}
