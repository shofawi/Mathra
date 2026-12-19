import { generateBlockSteps, isTauriRuntime, listCurveParameters } from "../bridge";
import { MathraCanvas3Layer } from "../canvas3Layer";
import { classifyGraphExpression, getGraphKindBadge } from "../graph/implicitPlot";
import { parseProglinForCard } from "../ui/composerModel";
import { buildFallbackPiecewiseGraphPayload } from "../ui/specialCardRenderers";
import {
  escapeHtml,
  renderKatexHtml,
  showToast,
} from "../ui/domUtils";
import {
  type AppContext,
  type GraphParamSlider,
  type PiecewiseGraphPayload,
  type ProglinGraphPayload,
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

  let activeProglinOverlay: ProglinGraphPayload | null = null;
  let activePiecewiseOverlay: PiecewiseGraphPayload | null = null;
  let proglinOverlayEl = document.getElementById("graph-proglin-overlay");
  if (!proglinOverlayEl) {
    proglinOverlayEl = document.createElement("div");
    proglinOverlayEl.id = "graph-proglin-overlay";
    proglinOverlayEl.className = "graph-proglin-overlay";
    proglinOverlayEl.hidden = true;
    graphStage.appendChild(proglinOverlayEl);
  }
  let piecewiseOverlayEl = document.getElementById("graph-piecewise-overlay");
  if (!piecewiseOverlayEl) {
    piecewiseOverlayEl = document.createElement("div");
    piecewiseOverlayEl.id = "graph-piecewise-overlay";
    piecewiseOverlayEl.className = "graph-piecewise-overlay";
    piecewiseOverlayEl.hidden = true;
    graphStage.appendChild(piecewiseOverlayEl);
  }

  const renderPiecewiseGraphOverlay = () => {
    if (!piecewiseOverlayEl) return;
    if (!activePiecewiseOverlay) {
      piecewiseOverlayEl.hidden = true;
      piecewiseOverlayEl.innerHTML = "";
      return;
    }
    const data = activePiecewiseOverlay;
    piecewiseOverlayEl.hidden = false;
    const markersHtml = (data.markers ?? [])
      .filter((m) => Number.isFinite(m.x) && Number.isFinite(m.y))
      .map((m) => {
        const sx = ctx.state.graphCanvas.worldToScreenX(m.x);
        const sy = ctx.state.graphCanvas.worldToScreenY(m.y);
        const kindCls = m.closed ? "is-closed" : "is-open";
        return `
          <div class="graph-pw-marker ${kindCls}" data-pw-closed="${m.closed ? "1" : "0"}" style="left:${sx.toFixed(1)}px;top:${sy.toFixed(1)}px">
            <span class="graph-pw-dot" aria-hidden="true"></span>
            <span class="graph-pw-label">${escapeHtml(m.label)}</span>
          </div>
        `;
      })
      .join("");

    piecewiseOverlayEl.innerHTML = `
      ${markersHtml}
      <div class="graph-pw-badge" role="status">
        <span>${escapeHtml(data.summaryText)}</span>
        <button class="graph-pw-badge-close" type="button" title="Tutup penanda fungsi sebagian" aria-label="Tutup penanda fungsi sebagian">×</button>
      </div>
    `;
    piecewiseOverlayEl
      .querySelector(".graph-pw-badge-close")
      ?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        activePiecewiseOverlay = null;
        renderPiecewiseGraphOverlay();
      });
  };

  const renderProglinGraphOverlay = () => {
    if (!proglinOverlayEl) return;
    if (!activeProglinOverlay) {
      proglinOverlayEl.hidden = true;
      proglinOverlayEl.innerHTML = "";
      return;
    }
    const data = activeProglinOverlay;
    proglinOverlayEl.hidden = false;
    const pinsHtml = (data.optimalPoints ?? [])
      .filter(([px, py]) => Number.isFinite(px) && Number.isFinite(py))
      .map(([px, py], idx) => {
        const sx = ctx.state.graphCanvas.worldToScreenX(px);
        const sy = ctx.state.graphCanvas.worldToScreenY(py);
        const label =
          idx === 0 && data.optXStr && data.optYStr && data.optXStr !== "-"
            ? `(${data.optXStr}, ${data.optYStr})`
            : `(${Number(px.toFixed(2))}, ${Number(py.toFixed(2))})`;
        return `
          <div class="graph-proglin-pin" style="left:${sx.toFixed(1)}px;top:${sy.toFixed(1)}px">
            <span class="graph-proglin-pin-dot"></span>
            <span class="graph-proglin-pin-label">${escapeHtml(label)}</span>
          </div>
        `;
      })
      .join("");

    const summaryText =
      data.status === "infeasible"
        ? "Daerah layak kosong"
        : data.status === "unbounded"
          ? `${data.maximize ? "Nilai maksimum" : "Nilai minimum"} tak terbatas`
          : data.status === "multiple_optimal"
            ? `${data.maximize ? "Maksimum" : "Minimum"} Z = ${data.optZStr} (tak tunggal)`
            : data.status === "open_boundary"
              ? `Batas terbuka Z → ${data.optZStr} di (${data.optXStr}, ${data.optYStr})`
              : data.optZStr && data.optZStr !== "-"
                ? `${data.maximize ? "Maksimum" : "Minimum"} Z = ${data.optZStr} di (${data.optXStr}, ${data.optYStr})`
                : data.objectiveLabel;

    proglinOverlayEl.innerHTML = `
      ${pinsHtml}
      <div class="graph-proglin-badge" role="status">
        <span>${escapeHtml(summaryText)}</span>
        <button class="graph-proglin-badge-close" type="button" title="Tutup penanda Program Linear" aria-label="Tutup penanda Program Linear">×</button>
      </div>
    `;
    proglinOverlayEl
      .querySelector(".graph-proglin-badge-close")
      ?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        activeProglinOverlay = null;
        renderProglinGraphOverlay();
      });
  };

  ctx.state.graphCanvas = new MathraCanvas3Layer(graphStage, {
    boardOnly: false,
    onViewportTransform: () => {
      if (activeProglinOverlay) renderProglinGraphOverlay();
      if (activePiecewiseOverlay) renderPiecewiseGraphOverlay();
    },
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
      activeProglinOverlay = null;
      renderProglinGraphOverlay();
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

  const normalizeConstraintToXY = (expr: string, varX?: string, varY?: string): string => {
    let out = expr
      .replace(/\\leq|\\le|≤/g, "<=")
      .replace(/\\geq|\\ge|≥/g, ">=")
      .trim();
    if (varX && varX !== "x" && /^[a-zA-Z]$/.test(varX)) {
      out = out.replace(new RegExp(`\\b${varX}\\b`, "g"), "x");
    }
    if (varY && varY !== "y" && /^[a-zA-Z]$/.test(varY)) {
      out = out.replace(new RegExp(`\\b${varY}\\b`, "g"), "y");
    }
    return out;
  };

  const openProglinInGraph = async (
    rawExpr: string,
    providedPayload: ProglinGraphPayload | null = null,
  ) => {
    let payload: ProglinGraphPayload | null = providedPayload;
    if (!payload && rawExpr.trim()) {
      if (isTauriRuntime()) {
        try {
          const out = await generateBlockSteps(rawExpr, "sma_linear_prog");
          if (out.kind === "human_visual" && out.visual?.kind === "linear_prog") {
            const v = out.visual;
            payload = {
              constraints:
                v.constraint_exprs && v.constraint_exprs.length > 0
                  ? v.constraint_exprs
                  : v.lines.map((l) => l.label),
              objectiveLabel: v.objective_label,
              maximize: v.maximize,
              status: v.status ?? "optimal",
              optZStr: v.opt_z_str,
              optXStr: v.opt_x_str,
              optYStr: v.opt_y_str,
              varX: v.var_x ?? "x",
              varY: v.var_y ?? "y",
              corners: v.corners.map((c) => [c.x_f64, c.y_f64]),
              optimalPoints:
                v.optimal_points && v.optimal_points.length > 0
                  ? v.optimal_points
                  : v.corners.filter((c) => c.is_optimal).map((c) => [c.x_f64, c.y_f64]),
            };
          }
        } catch {
          // Fall back to local parser below if backend call fails
        }
      }
      if (!payload) {
        const parsed = parseProglinForCard(rawExpr);
        if (parsed) {
          payload = {
            constraints: parsed.constraints,
            objectiveLabel: `${parsed.goal === "min" ? "Minimum" : "Maksimum"} Z = ${parsed.objective}`,
            maximize: parsed.goal !== "min",
            status: "preview",
            optZStr: "-",
            optXStr: "-",
            optYStr: "-",
            varX: "x",
            varY: "y",
            corners: [],
            optimalPoints: [],
          };
        }
      }
    }

    if (!payload || payload.constraints.length === 0) {
      showToast("Kendala Program Linear belum bisa dimuat ke grafik");
      return;
    }

    curves.length = 0;
    curveErrorById.clear();
    const stamp = Date.now();
    payload.constraints.forEach((cExpr, idx) => {
      const normalized = normalizeConstraintToXY(cExpr, payload?.varX, payload?.varY);
      if (!normalized) return;
      curves.push({
        id: `c_lp_${stamp}_${idx}`,
        expression: normalized,
        color: CURVE_PALETTE[idx % CURVE_PALETTE.length],
        visible: true,
      });
    });

    activePiecewiseOverlay = null;
    renderPiecewiseGraphOverlay();
    activeProglinOverlay = payload;
    renderCurvesList();
    ctx.actions.closeOverlay();
    ctx.actions.switchModeTab("graph");
    renderParamsList();
    renderParamDetectBar();
    pushGraphParamsToCanvas();
    ctx.state.graphCanvas.setCurves([...curves]);

    requestAnimationFrame(() => {
      ctx.state.graphCanvas.resize(false);
      const pts = [
        ...(payload?.corners ?? []),
        ...(payload?.optimalPoints ?? []),
      ].filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
      if (pts.length > 0) {
        let minX = Math.min(0, ...pts.map((p) => p[0]));
        let maxX = Math.max(4, ...pts.map((p) => p[0]));
        let minY = Math.min(0, ...pts.map((p) => p[1]));
        let maxY = Math.max(4, ...pts.map((p) => p[1]));
        const padX = Math.max(1.5, (maxX - minX) * 0.25);
        const padY = Math.max(1.5, (maxY - minY) * 0.25);
        minX -= padX * 0.4;
        minY -= padY * 0.4;
        maxX += padX;
        maxY += padY;
        ctx.state.graphCanvas.fitWorldBounds(minX, minY, maxX, maxY, 52);
      } else {
        ctx.state.graphCanvas.fitWorldBounds(-1, -1, 14, 14, 52);
      }
      renderProglinGraphOverlay();
    });

    showToast(
      payload.varX && payload.varY && (payload.varX !== "x" || payload.varY !== "y")
        ? `Daerah kendala dimuat di Grafik 2D (sumbu x = ${payload.varX}, y = ${payload.varY})`
        : "Daerah kendala dan titik optimum dimuat di Grafik 2D",
    );
  };

  const openPiecewiseInGraph = async (
    rawExpr: string,
    providedPayload: PiecewiseGraphPayload | null = null,
  ) => {
    let payload: PiecewiseGraphPayload | null = providedPayload;
    if (!payload && rawExpr.trim()) {
      if (isTauriRuntime()) {
        try {
          const out = await generateBlockSteps(rawExpr, "piecewise_analysis");
          if (out.kind === "piecewise_visual") {
            const v = out.visual;
            payload = {
              varName: v.var || "x",
              branches: v.branches.map((b) => ({
                expr: b.expr_raw,
                cond: b.cond_raw,
                graphExpr: b.graph_expr,
              })),
              markers: v.markers.map((m) => ({
                x: m.x,
                y: m.y,
                closed: m.closed,
                label: m.label,
              })),
              summaryText:
                v.continuities.length > 0
                  ? v.continuities
                      .map((c) => `${c.status_label} di ${v.var} = ${c.x_latex}`)
                      .join(" · ")
                  : `${v.branches.length} cabang fungsi sebagian`,
            };
          }
        } catch {
          // Fall back to local parser below if backend call fails
        }
      }
      if (!payload) {
        payload = buildFallbackPiecewiseGraphPayload(rawExpr);
      }
    }

    if (!payload || payload.branches.length === 0) {
      showToast("Cabang fungsi sebagian belum bisa dimuat ke grafik");
      return;
    }

    curves.length = 0;
    curveErrorById.clear();
    const stamp = Date.now();
    payload.branches.forEach((b, idx) => {
      const exprText = (b.graphExpr || b.expr).trim();
      if (!exprText) return;
      const normalized =
        payload?.varName && payload.varName !== "x" && /^[a-zA-Z]$/.test(payload.varName)
          ? exprText.replace(new RegExp(`\\b${payload.varName}\\b`, "g"), "x")
          : exprText;
      curves.push({
        id: `c_pw_${stamp}_${idx}`,
        expression: normalized,
        color: CURVE_PALETTE[idx % CURVE_PALETTE.length],
        visible: true,
      });
    });

    activeProglinOverlay = null;
    renderProglinGraphOverlay();
    activePiecewiseOverlay = payload;
    renderCurvesList();
    ctx.actions.closeOverlay();
    ctx.actions.switchModeTab("graph");
    renderParamsList();
    renderParamDetectBar();
    pushGraphParamsToCanvas();
    ctx.state.graphCanvas.setCurves([...curves]);

    requestAnimationFrame(() => {
      ctx.state.graphCanvas.resize(false);
      const pts = (payload?.markers ?? []).filter(
        (m) => Number.isFinite(m.x) && Number.isFinite(m.y),
      );
      if (pts.length > 0) {
        const minX = Math.min(...pts.map((p) => p.x)) - 4;
        const maxX = Math.max(...pts.map((p) => p.x)) + 4;
        const minY = Math.min(0, ...pts.map((p) => p.y)) - 3;
        const maxY = Math.max(0, ...pts.map((p) => p.y)) + 4;
        ctx.state.graphCanvas.fitWorldBounds(minX, minY, maxX, maxY, 52);
      } else {
        ctx.state.graphCanvas.fitWorldBounds(-6, -6, 6, 6, 52);
      }
      renderPiecewiseGraphOverlay();
    });

    showToast("Cabang fungsi sebagian dan titik batas dimuat di Grafik 2D");
  };

  // Delegated click handler for `Lihat di Grafik ↗` buttons on Piecewise cards and step cards.
  document.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>(
      "[data-piecewise-graph-open]",
    );
    if (!btn) return;
    ev.stopPropagation();
    const rawExpr = btn.dataset.piecewiseExpr ?? "";
    let payload: PiecewiseGraphPayload | null = null;
    if (btn.dataset.piecewisePayload) {
      try {
        payload = JSON.parse(btn.dataset.piecewisePayload) as PiecewiseGraphPayload;
      } catch {
        payload = null;
      }
    }
    void openPiecewiseInGraph(rawExpr, payload);
  });

  // Delegated click handler for `Lihat Daerah di Grafik ↗` buttons on Board cards and step cards.
  document.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement | null)?.closest<HTMLButtonElement>(
      "[data-proglin-graph-open]",
    );
    if (!btn) return;
    ev.stopPropagation();
    const rawExpr = btn.dataset.proglinExpr ?? "";
    let payload: ProglinGraphPayload | null = null;
    if (btn.dataset.proglinPayload) {
      try {
        payload = JSON.parse(btn.dataset.proglinPayload) as ProglinGraphPayload;
      } catch {
        payload = null;
      }
    }
    void openProglinInGraph(rawExpr, payload);
  });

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
  ctx.actions.openProglinInGraph = openProglinInGraph;
  ctx.actions.openPiecewiseInGraph = openPiecewiseInGraph;

  if (!isTauriRuntime()) {
    const errEl = document.getElementById("board-error");
    if (errEl) {
      errEl.textContent = "Jalankan via `npm run tauri dev` agar mesin Rust mathra-core aktif.";
    }
  }

}
