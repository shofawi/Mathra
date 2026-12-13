// Widget geometri interaktif: bangun ruang 3D, vektor/garis 2D, dan bangun datar 2D & Pythagoras.
import { analyzePointsAndVectors } from "../bridge";
import {
  GEO_SVG_H,
  GEO_SVG_W,
  type Geo2DMode,
  type GeoVecOp,
  PLANE2D_SPECS,
  type Plane2DKind,
  type PythagorasSolveMode,
  computeGeoRange,
  computePlane2DMetrics,
  defaultPlane2DParams,
  geoSvgToWorld,
  getPythagorasParamDefs,
  renderGeo2DSvg,
  renderPlane2DSvg,
} from "../plane2d";
import {
  SOLID_SPECS,
  type SolidKind,
  type SolidLengthUnit,
  computeSolidMetrics,
  defaultSolidParams,
  drawSolid3D,
  renderSolidNetSvg,
} from "../solid3d";
import { fmtUnitNum } from "../units";
import { clamp, escapeHtml, renderKatexHtml } from "../ui/domUtils";
import {
  type BoardStatWidget,
  type WidgetHost,
  computeAdaptiveSliderRange,
} from "./shared";

export function mountSolid3DWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  const ALL_KINDS: SolidKind[] = ["cube", "box", "cylinder", "cone", "sphere", "pyramid", "prism"];
  const ALL_UNITS: SolidLengthUnit[] = ["mm", "cm", "dm", "m", "km"];
  let kind: SolidKind = "cube";
  let unit: SolidLengthUnit = "cm";
  let params: Record<string, number> = defaultSolidParams(kind);
  let yaw = 0.62;
  let pitch = 0.36;
  let showHelpers = true;
  let autoSpin = false;
  let spinRaf: number | null = null;
  let spinLastTs = 0;
  let viewTab: "3d" | "steps" | "net" = "3d";

  bodyEl.innerHTML = `
    <div class="solid3d-shape-bar">
      ${ALL_KINDS.map(
        (k) =>
          `<button class="graph-preset-chip ${k === kind ? "is-on" : ""}" data-s3d-kind="${k}" type="button">${SOLID_SPECS[k].shortName}</button>`,
      ).join("")}
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <div class="seg-group">
        <button class="seg-btn is-on" data-s3d-tab="3d" type="button">3D</button>
        <button class="seg-btn" data-s3d-tab="steps" type="button">Langkah</button>
        <button class="seg-btn" data-s3d-tab="net" type="button">Jaring</button>
      </div>
      <div class="seg-group" title="Pilih satuan ukuran panjang">
        ${ALL_UNITS.map(
          (u) =>
            `<button class="seg-btn ${u === unit ? "is-on" : ""}" data-s3d-unit="${u}" type="button" style="padding:4px 7px">${u}</button>`,
        ).join("")}
      </div>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <span class="formula-note">Ketik angka bebas (mis. 120 × 80 × 70 cm) atau geser slider</span>
      <div style="display:flex;gap:4px">
        <button class="btn-subtle" data-s3d-spin type="button" style="min-height:26px;padding:3px 8px;font-size:11px" title="Putar otomatis 360°">▶ Putar</button>
        <button class="btn-subtle is-on" data-s3d-help type="button" style="min-height:26px;padding:3px 8px;font-size:11px" title="Tampilkan garis bantu r, t, s">Garis</button>
        <button class="btn-subtle" data-s3d-reset type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Reset sudut pandang">↺</button>
      </div>
    </div>
    <div data-s3d-pane="3d" style="display:flex;flex-direction:column;gap:7px">
      <div class="solid3d-stage-wrap">
        <canvas class="solid3d-canvas" data-s3d-canvas></canvas>
        <span class="solid3d-drag-hint">Seret untuk putar 360°</span>
      </div>
    </div>
    <div class="stats-steps-box" data-s3d-pane="steps" style="display:none"></div>
    <div class="svg-frame" data-s3d-pane="net" style="display:none"></div>
    <div class="stats-grid" data-s3d-metrics></div>
    <div class="solid3d-sliders" data-s3d-sliders></div>
    <div class="widget-footer-actions">
      <span class="formula-note" data-s3d-name>Kubus (cm)</span>
      <div style="display:flex;gap:4px;flex-wrap:wrap">
        <button class="btn-subtle" data-s3d-send-l type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Taruh isi dalam Liter ke papan">→ Liter</button>
        <button class="btn-subtle" data-s3d-send-v type="button" style="min-height:26px;padding:3px 7px;font-size:11px">→ Volume</button>
        <button class="btn-subtle" data-s3d-send-a type="button" style="min-height:26px;padding:3px 7px;font-size:11px">→ Luas</button>
      </div>
    </div>
  `;

  const canvasEl = bodyEl.querySelector<HTMLCanvasElement>("[data-s3d-canvas]")!;
  const metricsEl = bodyEl.querySelector<HTMLElement>("[data-s3d-metrics]")!;
  const slidersEl = bodyEl.querySelector<HTMLElement>("[data-s3d-sliders]")!;
  const stepsEl = bodyEl.querySelector<HTMLElement>('[data-s3d-pane="steps"]')!;
  const netEl = bodyEl.querySelector<HTMLElement>('[data-s3d-pane="net"]')!;
  const nameEl = bodyEl.querySelector<HTMLElement>("[data-s3d-name]")!;
  const spinBtn = bodyEl.querySelector<HTMLButtonElement>("[data-s3d-spin]")!;
  const helpBtn = bodyEl.querySelector<HTMLButtonElement>("[data-s3d-help]")!;

  const redrawCanvas = () => {
    if (viewTab !== "3d") return;
    drawSolid3D(canvasEl, {
      kind,
      params,
      yaw,
      pitch,
      showHelpers,
      dark: host.isDarkTheme(),
    });
  };

  let offscreenPaused = false;

  const stopSpin = () => {
    autoSpin = false;
    spinBtn.classList.remove("is-on");
    spinBtn.textContent = "▶ Putar";
    if (spinRaf !== null) {
      cancelAnimationFrame(spinRaf);
      spinRaf = null;
    }
  };

  const stepSpin = (ts: number) => {
    if (!autoSpin || offscreenPaused) {
      spinRaf = null;
      return;
    }
    const dt = spinLastTs ? Math.min((ts - spinLastTs) / 1000, 0.05) : 0.016;
    spinLastTs = ts;
    yaw += dt * 0.72;
    redrawCanvas();
    spinRaf = requestAnimationFrame(stepSpin);
  };

  w.onRedraw = redrawCanvas;
  w.onDestroy = stopSpin;
  w.setOffscreenPaused = (paused: boolean) => {
    if (offscreenPaused === paused) return;
    offscreenPaused = paused;
    if (paused) {
      if (spinRaf !== null) {
        cancelAnimationFrame(spinRaf);
        spinRaf = null;
      }
    } else if (autoSpin && spinRaf === null) {
      spinLastTs = 0;
      spinRaf = requestAnimationFrame(stepSpin);
    }
  };

  const renderMetricsAndPanes = () => {
    const m = computeSolidMetrics(kind, params, unit);
    nameEl.textContent = `${SOLID_SPECS[kind].name} (${unit})`;
    metricsEl.innerHTML = [
      ["Volume (V)", renderKatexHtml(m.volumeLatex), m.volumeSubNote],
      ["Luas (L)", renderKatexHtml(m.areaLatex), m.areaSubNote],
      [m.extraLabel, renderKatexHtml(m.extraLatex), ""],
    ]
      .map(
        ([k, v, sub]) =>
          `<div class="stat-pill"><div class="k">${escapeHtml(k)}</div><div class="v">${v}</div>${sub ? `<div class="stat-pill-sub">${escapeHtml(sub)}</div>` : ""}</div>`,
      )
      .join("");

    stepsEl.innerHTML = m.stepsLatex
      .map(
        (st, i) =>
          `<div class="stats-step-item"><div class="step-desc">${i + 1}. ${escapeHtml(st.desc)}</div><div>${renderKatexHtml(st.latex)}</div></div>`,
      )
      .join("");

    if (viewTab === "net") {
      netEl.innerHTML = renderSolidNetSvg(kind, params);
    }
    redrawCanvas();
  };

  const renderSliders = () => {
    slidersEl.innerHTML = "";
    for (const def of SOLID_SPECS[kind].params) {
      const val = params[def.key] ?? def.defaultVal;
      const initRange = computeAdaptiveSliderRange(val, def.max, def.step);
      const row = document.createElement("div");
      row.className = "widget-slider-row";
      row.innerHTML = `
        <span class="widget-slider-label">${escapeHtml(def.label)}</span>
        <input class="widget-range" type="range" min="${def.min}" max="${initRange.max}" step="${initRange.step}" value="${val}" />
        <input class="solid3d-num-inp" data-s3d-num="${def.key}" type="number" min="0.01" step="any" value="${Number(val.toFixed(3))}" title="Ketik angka bebas" />
        <span class="solid3d-unit-lbl">${unit}</span>
      `;
      const rng = row.querySelector<HTMLInputElement>(".widget-range")!;
      const numInp = row.querySelector<HTMLInputElement>(".solid3d-num-inp")!;
      let lockedMax: number | null = null;

      const refitRange = (currentVal: number) => {
        const next = computeAdaptiveSliderRange(currentVal, def.max, def.step);
        rng.min = String(
          currentVal < def.min ? Math.max(0.01, Number((currentVal * 0.5).toFixed(2))) : def.min,
        );
        rng.max = String(next.max);
        rng.step = String(next.step);
        rng.value = String(currentVal);
      };

      rng.addEventListener("pointerdown", () => {
        lockedMax = Number(rng.max);
      });

      rng.addEventListener("input", () => {
        const nextVal = Number(rng.value);
        if (!Number.isFinite(nextVal) || nextVal <= 0) return;
        params[def.key] = nextVal;
        numInp.value = String(Number(nextVal.toFixed(3)));
        renderMetricsAndPanes();
      });

      // Refit axes on release to match updated points.
      rng.addEventListener("change", () => {
        lockedMax = null;
        refitRange(params[def.key] ?? def.defaultVal);
      });

      numInp.addEventListener("input", () => {
        const nextVal = Number(numInp.value);
        if (!Number.isFinite(nextVal) || nextVal <= 0) return;
        params[def.key] = nextVal;
        if (lockedMax === null && nextVal > Number(rng.max)) {
          refitRange(nextVal);
        } else if (nextVal < Number(rng.min)) {
          rng.min = String(Math.max(0.01, Number((nextVal * 0.5).toFixed(2))));
          rng.value = String(nextVal);
        } else {
          rng.value = String(nextVal);
        }
        renderMetricsAndPanes();
      });

      numInp.addEventListener("change", () => {
        const nextVal = Number(numInp.value);
        if (!Number.isFinite(nextVal) || nextVal <= 0) return;
        params[def.key] = nextVal;
        refitRange(nextVal);
        renderMetricsAndPanes();
      });

      slidersEl.appendChild(row);
    }
  };

  const syncTab = () => {
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-tab]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.s3dTab === viewTab);
    });
    bodyEl.querySelectorAll<HTMLElement>("[data-s3d-pane]").forEach((p) => {
      p.style.display = p.dataset.s3dPane === viewTab ? (p.dataset.s3dPane === "net" ? "block" : "flex") : "none";
    });
    if (viewTab === "net") {
      netEl.innerHTML = renderSolidNetSvg(kind, params);
    } else if (viewTab === "3d") {
      requestAnimationFrame(redrawCanvas);
    }
  };

  // 360-degree pointer drag rotation directly on canvas
  let rotating = false;
  let lastX = 0;
  let lastY = 0;
  canvasEl.addEventListener("pointerdown", (pe) => {
    pe.stopPropagation();
    stopSpin();
    rotating = true;
    lastX = pe.clientX;
    lastY = pe.clientY;
    canvasEl.classList.add("is-grabbing");
    try {
      canvasEl.setPointerCapture(pe.pointerId);
    } catch {
      // ignore
    }
  });
  canvasEl.addEventListener("pointermove", (pe) => {
    if (!rotating) return;
    const dx = pe.clientX - lastX;
    const dy = pe.clientY - lastY;
    lastX = pe.clientX;
    lastY = pe.clientY;
    yaw += dx * 0.012;
    pitch = clamp(pitch + dy * 0.011, -1.25, 1.25);
    redrawCanvas();
  });
  const endRotate = () => {
    rotating = false;
    canvasEl.classList.remove("is-grabbing");
  };
  canvasEl.addEventListener("pointerup", endRotate);
  canvasEl.addEventListener("pointercancel", endRotate);

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-kind]").forEach((b) => {
    b.addEventListener("click", () => {
      const nextKind = b.dataset.s3dKind as SolidKind;
      if (!nextKind || !SOLID_SPECS[nextKind]) return;
      kind = nextKind;
      params = defaultSolidParams(kind);
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-kind]").forEach((btn) => {
        btn.classList.toggle("is-on", btn.dataset.s3dKind === kind);
      });
      renderSliders();
      renderMetricsAndPanes();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-unit]").forEach((b) => {
    b.addEventListener("click", () => {
      const nextUnit = b.dataset.s3dUnit as SolidLengthUnit;
      if (!nextUnit) return;
      unit = nextUnit;
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-unit]").forEach((btn) => {
        btn.classList.toggle("is-on", btn.dataset.s3dUnit === unit);
      });
      slidersEl.querySelectorAll<HTMLElement>(".solid3d-unit-lbl").forEach((lbl) => {
        lbl.textContent = unit;
      });
      renderMetricsAndPanes();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-s3d-tab]").forEach((b) => {
    b.addEventListener("click", () => {
      viewTab = (b.dataset.s3dTab as "3d" | "steps" | "net") || "3d";
      syncTab();
    });
  });

  spinBtn.addEventListener("click", () => {
    if (autoSpin) {
      stopSpin();
      return;
    }
    if (viewTab !== "3d") {
      viewTab = "3d";
      syncTab();
    }
    autoSpin = true;
    spinLastTs = 0;
    spinBtn.classList.add("is-on");
    spinBtn.textContent = "⏸ Jeda";
    spinRaf = requestAnimationFrame(stepSpin);
  });

  helpBtn.addEventListener("click", () => {
    showHelpers = !showHelpers;
    helpBtn.classList.toggle("is-on", showHelpers);
    redrawCanvas();
  });

  bodyEl.querySelector("[data-s3d-reset]")!.addEventListener("click", () => {
    stopSpin();
    yaw = 0.62;
    pitch = 0.36;
    redrawCanvas();
  });

  bodyEl.querySelector("[data-s3d-send-l]")!.addEventListener("click", () => {
    const m = computeSolidMetrics(kind, params, unit);
    void host.dropScalarToBoard("L_air", fmtUnitNum(m.volumeLiters, 4), w);
  });
  bodyEl.querySelector("[data-s3d-send-v]")!.addEventListener("click", () => {
    const m = computeSolidMetrics(kind, params, unit);
    void host.dropScalarToBoard("V", m.volumeExprForBoard, w);
  });
  bodyEl.querySelector("[data-s3d-send-a]")!.addEventListener("click", () => {
    const m = computeSolidMetrics(kind, params, unit);
    void host.dropScalarToBoard("L", m.areaExprForBoard, w);
  });

  renderSliders();
  renderMetricsAndPanes();
  requestAnimationFrame(redrawCanvas);
}

export function mountVector2DWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let mode: Geo2DMode = "vector";
  let vecOp: GeoVecOp = "add";
  let showProj = true;
  let ax = 4;
  let ay = 2;
  let bx = 1;
  let by = 4;
  let projX: number | null = null;
  let projY: number | null = null;
  let vecAngleDeg: number | null = null;
  let lastHud: Awaited<ReturnType<typeof analyzePointsAndVectors>> | null = null;
  let reqSeq = 0;

  bodyEl.innerHTML = `
    <div class="geo2d-toolbar">
      <div class="seg-group">
        <button class="seg-btn is-on" data-g2-mode="vector" type="button">Vektor 2D</button>
        <button class="seg-btn" data-g2-mode="segment" type="button">Ruas Garis</button>
      </div>
      <div class="geo2d-vec-opts" data-g2-vec-opts>
        <div class="seg-group">
          <button class="seg-btn is-on" data-g2-op="add" type="button">u + v</button>
          <button class="seg-btn" data-g2-op="sub" type="button">u − v</button>
        </div>
        <button class="seg-btn is-on" data-g2-proj="1" type="button" title="Tampilkan proyeksi tegak lurus u pada v">Proyeksi</button>
      </div>
    </div>

    <div class="geo2d-svg-wrap" data-g2-svg></div>

    <div class="geo2d-coords">
      <div class="geo2d-coord-group is-a">
        <span class="geo2d-coord-tag" data-g2-lbl-a>u</span>
        <label>x <input class="solid3d-num-inp" data-g2-in="ax" type="number" step="0.5" value="4" /></label>
        <label>y <input class="solid3d-num-inp" data-g2-in="ay" type="number" step="0.5" value="2" /></label>
      </div>
      <div class="geo2d-coord-group is-b">
        <span class="geo2d-coord-tag" data-g2-lbl-b>v</span>
        <label>x <input class="solid3d-num-inp" data-g2-in="bx" type="number" step="0.5" value="1" /></label>
        <label>y <input class="solid3d-num-inp" data-g2-in="by" type="number" step="0.5" value="4" /></label>
      </div>
    </div>

    <div class="solid3d-metrics" data-g2-metrics></div>

    <div class="widget-footer-actions">
      <span class="formula-note" data-g2-note>Mesin eksak Rust · bentuk akar</span>
      <div style="display:flex;gap:4px">
        <button class="btn-subtle" data-g2-drop1="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Panjang |R|</button>
        <button class="btn-subtle" data-g2-drop2="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Dot u·v</button>
      </div>
    </div>
  `;

  const svgWrap = bodyEl.querySelector<HTMLElement>("[data-g2-svg]")!;
  const metricsEl = bodyEl.querySelector<HTMLElement>("[data-g2-metrics]")!;
  const vecOptsEl = bodyEl.querySelector<HTMLElement>("[data-g2-vec-opts]")!;
  const lblA = bodyEl.querySelector<HTMLElement>("[data-g2-lbl-a]")!;
  const lblB = bodyEl.querySelector<HTMLElement>("[data-g2-lbl-b]")!;
  const dropBtn1 = bodyEl.querySelector<HTMLButtonElement>("[data-g2-drop1]")!;
  const dropBtn2 = bodyEl.querySelector<HTMLButtonElement>("[data-g2-drop2]")!;
  const inpAx = bodyEl.querySelector<HTMLInputElement>('[data-g2-in="ax"]')!;
  const inpAy = bodyEl.querySelector<HTMLInputElement>('[data-g2-in="ay"]')!;
  const inpBx = bodyEl.querySelector<HTMLInputElement>('[data-g2-in="bx"]')!;
  const inpBy = bodyEl.querySelector<HTMLInputElement>('[data-g2-in="by"]')!;

  const drawSvg = () => {
    svgWrap.innerHTML = renderGeo2DSvg({
      mode,
      vecOp,
      showProj,
      ax,
      ay,
      bx,
      by,
      projX,
      projY,
      vecAngleDeg,
    });
  };

  const renderMetrics = () => {
    if (!lastHud) return;
    if (mode === "vector") {
      const resVec = vecOp === "add" ? lastHud.resultant_latex : lastHud.diff_latex;
      const resMag = vecOp === "add" ? lastHud.mag_r_latex : lastHud.mag_diff_latex;
      const resTitle = vecOp === "add" ? "Resultan u + v" : "Selisih u − v";
      const angText = lastHud.vec_angle_deg !== null ? `${lastHud.vec_angle_deg.toFixed(1)}°` : "—";
      metricsEl.innerHTML = `
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">${resTitle}</span>
          <div class="solid3d-metric-val">${renderKatexHtml(resVec)}</div>
          <span class="solid3d-metric-sub">${renderKatexHtml(`|R| = ${resMag}`)}</span>
        </div>
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">Dot &amp; Sudut θ</span>
          <div class="solid3d-metric-val">${renderKatexHtml(`u\\cdot v = ${lastHud.dot_latex}`)}</div>
          <span class="solid3d-metric-sub">θ = ${angText} · |u×v| = ${renderKatexHtml(lastHud.cross_z_latex)}</span>
        </div>
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">Proyeksi &amp; Panjang</span>
          <div class="solid3d-metric-val">${renderKatexHtml(lastHud.proj_latex ?? "\\text{—}")}</div>
          <span class="solid3d-metric-sub">${renderKatexHtml(`|u|=${lastHud.mag_a_latex},\\ |v|=${lastHud.mag_b_latex}`)}</span>
        </div>
      `;
    } else {
      metricsEl.innerHTML = `
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">Jarak Eksak (AB)</span>
          <div class="solid3d-metric-val">${renderKatexHtml(`d = ${lastHud.distance_latex}`)}</div>
          <span class="solid3d-metric-sub">≈ ${lastHud.distance_f64.toFixed(3)} · Δx=${lastHud.dx_latex}, Δy=${lastHud.dy_latex}</span>
        </div>
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">Gradien &amp; Tengah</span>
          <div class="solid3d-metric-val">${renderKatexHtml(`m = ${lastHud.slope_latex}`)}</div>
          <span class="solid3d-metric-sub">${renderKatexHtml(`M = ${lastHud.midpoint_latex}`)}</span>
        </div>
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">Persamaan Garis</span>
          <div class="solid3d-metric-val">${renderKatexHtml(lastHud.line_latex)}</div>
          <span class="solid3d-metric-sub">Inklinasi ${lastHud.angle_deg.toFixed(1)}°</span>
        </div>
      `;
    }
  };

  const syncExact = () => {
    drawSvg();
    const mySeq = ++reqSeq;
    void analyzePointsAndVectors(ax, ay, bx, by)
      .then((hud) => {
        if (mySeq !== reqSeq) return;
        lastHud = hud;
        projX = hud.proj_x;
        projY = hud.proj_y;
        vecAngleDeg = hud.vec_angle_deg;
        drawSvg();
        renderMetrics();
      })
      .catch((err) => {
        if (mySeq !== reqSeq) return;
        lastHud = null;
        metricsEl.innerHTML = `<div class="solid3d-metric"><span class="solid3d-metric-lbl">Koordinat tidak valid</span><span class="solid3d-metric-sub">${escapeHtml(String(err))}</span></div>`;
      });
  };

  const syncInputsFromState = () => {
    if (document.activeElement !== inpAx) inpAx.value = String(ax);
    if (document.activeElement !== inpAy) inpAy.value = String(ay);
    if (document.activeElement !== inpBx) inpBx.value = String(bx);
    if (document.activeElement !== inpBy) inpBy.value = String(by);
  };

  const syncModeUi = () => {
    vecOptsEl.style.display = mode === "vector" ? "flex" : "none";
    lblA.textContent = mode === "vector" ? "u" : "A";
    lblB.textContent = mode === "vector" ? "v" : "B";
    dropBtn1.textContent = mode === "vector" ? "→ Panjang |R|" : "→ Jarak d";
    dropBtn2.textContent = mode === "vector" ? "→ Dot u·v" : "→ Persamaan garis";
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-g2-mode]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.g2Mode === mode);
    });
    syncExact();
  };

  // Pointer drag handler for SVG vector handles u/v or A/B.
  let dragHandle: "a" | "b" | null = null;
  let dragRange = 8;
  const updateFromPointer = (pe: PointerEvent) => {
    if (!dragHandle) return;
    const svg = svgWrap.querySelector<SVGSVGElement>("svg");
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const sx = ((pe.clientX - rect.left) / rect.width) * GEO_SVG_W;
    const sy = ((pe.clientY - rect.top) / rect.height) * GEO_SVG_H;
    const snap = dragRange <= 20 ? 0.5 : dragRange <= 100 ? 1 : Math.max(1, Math.round(dragRange / 50));
    const pt = geoSvgToWorld(sx, sy, dragRange, snap);
    if (dragHandle === "a") {
      if (pt.x === ax && pt.y === ay) return;
      ax = pt.x;
      ay = pt.y;
    } else {
      if (pt.x === bx && pt.y === by) return;
      bx = pt.x;
      by = pt.y;
    }
    syncInputsFromState();
    syncExact();
  };

  svgWrap.addEventListener("pointerdown", (pe) => {
    const target = pe.target as Element | null;
    const handleEl = target?.closest("[data-geo-handle]");
    const h = handleEl?.getAttribute("data-geo-handle");
    if (h !== "a" && h !== "b") return;
    pe.stopPropagation();
    pe.preventDefault();
    dragHandle = h;
    dragRange = computeGeoRange({ mode, vecOp, showProj, ax, ay, bx, by, projX, projY, vecAngleDeg });
    try {
      svgWrap.setPointerCapture(pe.pointerId);
    } catch {
      // ignore
    }
    updateFromPointer(pe);
  });
  svgWrap.addEventListener("pointermove", (pe) => {
    if (!dragHandle) return;
    pe.stopPropagation();
    updateFromPointer(pe);
  });
  const endGeoDrag = () => {
    dragHandle = null;
  };
  svgWrap.addEventListener("pointerup", endGeoDrag);
  svgWrap.addEventListener("pointercancel", endGeoDrag);

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-g2-mode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      mode = (btn.dataset.g2Mode as Geo2DMode) ?? "vector";
      syncModeUi();
    });
  });
  bodyEl.querySelectorAll<HTMLButtonElement>("[data-g2-op]").forEach((btn) => {
    btn.addEventListener("click", () => {
      vecOp = (btn.dataset.g2Op as GeoVecOp) ?? "add";
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-g2-op]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.g2Op === vecOp);
      });
      drawSvg();
      renderMetrics();
    });
  });
  const projBtn = bodyEl.querySelector<HTMLButtonElement>("[data-g2-proj]")!;
  projBtn.addEventListener("click", () => {
    showProj = !showProj;
    projBtn.classList.toggle("is-on", showProj);
    drawSvg();
  });

  const bindCoord = (inp: HTMLInputElement, setter: (v: number) => void) => {
    inp.addEventListener("input", () => {
      const v = Number(inp.value);
      if (!Number.isFinite(v)) return;
      setter(v);
      syncExact();
    });
  };
  bindCoord(inpAx, (v) => (ax = v));
  bindCoord(inpAy, (v) => (ay = v));
  bindCoord(inpBx, (v) => (bx = v));
  bindCoord(inpBy, (v) => (by = v));

  dropBtn1.addEventListener("click", () => {
    if (mode === "vector") {
      const rx = vecOp === "add" ? ax + bx : ax - bx;
      const ry = vecOp === "add" ? ay + by : ay - by;
      void host.dropScalarToBoard(
        vecOp === "add" ? "|u+v|" : "|u−v|",
        `sqrt((${rx})^2 + (${ry})^2)`,
        w,
      );
    } else {
      void host.dropScalarToBoard("d", `sqrt((${bx} - ${ax})^2 + (${by} - ${ay})^2)`, w);
    }
  });
  dropBtn2.addEventListener("click", () => {
    if (mode === "vector") {
      void host.dropScalarToBoard("u·v", `(${ax})*(${bx}) + (${ay})*(${by})`, w);
    } else if (lastHud?.line_plain) {
      void host.dropScalarToBoard("garis", lastHud.line_plain, w);
    }
  });

  syncModeUi();
}

export function mountPlane2DWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let kind: Plane2DKind = "pythagoras";
  let pythMode: PythagorasSolveMode = "c";
  let unit: SolidLengthUnit = "cm";
  let showSquares = true;
  let params: Record<string, number> = defaultPlane2DParams(kind);
  let viewTab: "visual" | "steps" = "visual";

  bodyEl.innerHTML = `
    <div class="solid3d-shape-bar">
      ${(Object.keys(PLANE2D_SPECS) as Plane2DKind[])
        .map(
          (k) =>
            `<button class="seg-btn${k === kind ? " is-on" : ""}" data-p2d-kind="${k}" type="button">${PLANE2D_SPECS[k].name}</button>`,
        )
        .join("")}
    </div>

    <div class="solid3d-mode-row" data-p2d-pyth-row>
      <div class="seg-group" role="group" aria-label="Pilih sisi Pythagoras yang dicari">
        <button class="seg-btn is-on" data-p2d-pmode="c" type="button">Cari Miring (c)</button>
        <button class="seg-btn" data-p2d-pmode="a" type="button">Cari Alas (a)</button>
        <button class="seg-btn" data-p2d-pmode="b" type="button">Cari Tinggi (b)</button>
      </div>
    </div>

    <div class="solid3d-mode-row">
      <div class="seg-group">
        <button class="seg-btn is-on" data-p2d-tab="visual" type="button">Visual 2D</button>
        <button class="seg-btn" data-p2d-tab="steps" type="button">Langkah</button>
      </div>
      <div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap">
        <button class="seg-btn is-on" data-p2d-sq="1" type="button" title="Tampilkan 3 kotak luas a² + b² = c²">Kotak a²+b²=c²</button>
        <div class="solid3d-unit-bar" role="group" aria-label="Satuan panjang">
          ${(["mm", "cm", "dm", "m", "km"] as SolidLengthUnit[])
            .map(
              (u) =>
                `<button class="solid3d-unit-btn${u === unit ? " is-on" : ""}" data-p2d-unit="${u}" type="button">${u}</button>`,
            )
            .join("")}
        </div>
      </div>
    </div>

    <div class="solid3d-stage-wrap" data-p2d-pane="visual">
      <div class="geo2d-svg-wrap" data-p2d-svg></div>
    </div>
    <div class="solid3d-steps-pane" data-p2d-pane="steps" style="display:none" data-p2d-steps></div>

    <div class="solid3d-metrics" data-p2d-metrics></div>
    <div class="solid3d-sliders" data-p2d-sliders></div>

    <div class="widget-footer-actions">
      <span class="formula-note" data-p2d-title>${PLANE2D_SPECS[kind].name} (${unit})</span>
      <div style="display:flex;gap:4px">
        <button class="btn-subtle" data-p2d-drop-prim="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Sisi c</button>
        <button class="btn-subtle" data-p2d-drop-area="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Luas</button>
        <button class="btn-subtle" data-p2d-drop-perim="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Keliling</button>
      </div>
    </div>
  `;

  const svgEl = bodyEl.querySelector<HTMLElement>("[data-p2d-svg]")!;
  const stepsEl = bodyEl.querySelector<HTMLElement>("[data-p2d-steps]")!;
  const metricsEl = bodyEl.querySelector<HTMLElement>("[data-p2d-metrics]")!;
  const slidersEl = bodyEl.querySelector<HTMLElement>("[data-p2d-sliders]")!;
  const titleNoteEl = bodyEl.querySelector<HTMLElement>("[data-p2d-title]")!;
  const pythRowEl = bodyEl.querySelector<HTMLElement>("[data-p2d-pyth-row]")!;
  const sqBtn = bodyEl.querySelector<HTMLButtonElement>("[data-p2d-sq]")!;
  const dropPrimBtn = bodyEl.querySelector<HTMLButtonElement>("[data-p2d-drop-prim]")!;

  const renderVisualAndMetrics = () => {
    const m = computePlane2DMetrics(kind, params, unit, { pythMode });
    svgEl.innerHTML = renderPlane2DSvg(kind, params, unit, { showSquares, pythMode });
    titleNoteEl.textContent = `${PLANE2D_SPECS[kind].name} (${unit})`;
    pythRowEl.style.display = kind === "pythagoras" ? "" : "none";
    sqBtn.style.display = kind === "pythagoras" ? "" : "none";
    dropPrimBtn.textContent = m.primaryCardLabel;
    dropPrimBtn.style.display = m.primaryCardLabel === "→ Luas" || m.valid === false ? "none" : "";

    metricsEl.innerHTML = m.cards
      .map(
        (c) => `
        <div class="solid3d-metric">
          <span class="solid3d-metric-lbl">${escapeHtml(c.label)}</span>
          <div class="solid3d-metric-val">${renderKatexHtml(c.latex)}</div>
          ${c.sub ? `<span class="solid3d-metric-sub">${escapeHtml(c.sub)}</span>` : ""}
        </div>`,
      )
      .join("");

    stepsEl.innerHTML = m.stepsLatex
      .map(
        (st, i) =>
          `<div class="stats-step-item"><div class="step-desc">${i + 1}. ${escapeHtml(st.desc)}</div><div>${renderKatexHtml(st.latex)}</div></div>`,
      )
      .join("");
  };

  const renderSliders = () => {
    slidersEl.innerHTML = "";
    const paramDefs = kind === "pythagoras" ? getPythagorasParamDefs(pythMode) : PLANE2D_SPECS[kind].params;
    for (const def of paramDefs) {
      const val = params[def.key] ?? def.defaultVal;
      const initRange =
        def.isAngle || def.isRatio
          ? { max: def.max, step: def.step }
          : computeAdaptiveSliderRange(val, def.max, def.step);
      const suffix = def.isAngle ? "°" : def.isRatio ? "" : unit;
      const row = document.createElement("div");
      row.className = "widget-slider-row";
      row.innerHTML = `
        <span class="widget-slider-label">${escapeHtml(def.label)}</span>
        <input class="widget-range" data-p2d-rng="${def.key}" type="range" min="${def.min}" max="${initRange.max}" step="${initRange.step}" value="${val}" />
        <input class="solid3d-num-inp" data-p2d-num="${def.key}" type="number" min="${def.min}" step="any" value="${Number(val.toFixed(2))}" title="Ketik angka bebas" />
        <span class="solid3d-unit-lbl">${suffix}</span>
      `;
      const rng = row.querySelector<HTMLInputElement>(".widget-range")!;
      const numInp = row.querySelector<HTMLInputElement>(".solid3d-num-inp")!;
      let locked = false;

      const refit = (cur: number) => {
        if (def.isAngle || def.isRatio) {
          rng.value = String(cur);
          return;
        }
        const next = computeAdaptiveSliderRange(cur, def.max, def.step);
        rng.max = String(next.max);
        rng.step = String(next.step);
        rng.value = String(cur);
      };

      rng.addEventListener("pointerdown", () => {
        locked = true;
      });
      rng.addEventListener("input", () => {
        const v = Number(rng.value);
        if (!Number.isFinite(v) || v <= 0) return;
        params[def.key] = v;
        numInp.value = String(Number(v.toFixed(2)));
        renderVisualAndMetrics();
      });
      rng.addEventListener("change", () => {
        locked = false;
        refit(params[def.key] ?? def.defaultVal);
      });
      numInp.addEventListener("input", () => {
        let v = Number(numInp.value);
        if (!Number.isFinite(v) || v <= 0) return;
        if (def.isAngle) v = Math.min(360, Math.max(1, v));
        if (def.isRatio) v = Math.min(0.5, Math.max(0.15, v));
        params[def.key] = v;
        if (!locked && !def.isAngle && !def.isRatio && v > Number(rng.max)) {
          refit(v);
        } else {
          rng.value = String(v);
        }
        renderVisualAndMetrics();
      });
      numInp.addEventListener("change", () => {
        refit(params[def.key] ?? def.defaultVal);
        renderVisualAndMetrics();
      });
      slidersEl.appendChild(row);
    }
  };

  // Angle handle drag for circle sector widget.
  let draggingAngle = false;
  const updateCircleAngle = (pe: PointerEvent) => {
    if (!draggingAngle || kind !== "circle") return;
    const svg = svgEl.querySelector<SVGSVGElement>("svg");
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = Number(svg.dataset.circleCx ?? 180);
    const cy = Number(svg.dataset.circleCy ?? 129);
    const sx = ((pe.clientX - rect.left) / rect.width) * 360;
    const sy = ((pe.clientY - rect.top) / rect.height) * 250;
    let deg = (-Math.atan2(sy - cy, sx - cx) * 180) / Math.PI;
    if (deg <= 0) deg += 360;
    deg = Math.max(5, Math.min(360, Math.round(deg / 5) * 5));
    params.deg = deg;
    const rng = slidersEl.querySelector<HTMLInputElement>('[data-p2d-rng="deg"]');
    const num = slidersEl.querySelector<HTMLInputElement>('[data-p2d-num="deg"]');
    if (rng) rng.value = String(deg);
    if (num && document.activeElement !== num) num.value = String(deg);
    renderVisualAndMetrics();
  };
  svgEl.addEventListener("pointerdown", (pe) => {
    const t = pe.target as Element | null;
    if (!t?.closest('[data-p2d-knob="deg"]')) return;
    pe.stopPropagation();
    pe.preventDefault();
    draggingAngle = true;
    try {
      svgEl.setPointerCapture(pe.pointerId);
    } catch {
      // ignore
    }
    updateCircleAngle(pe);
  });
  svgEl.addEventListener("pointermove", (pe) => {
    if (!draggingAngle) return;
    pe.stopPropagation();
    updateCircleAngle(pe);
  });
  svgEl.addEventListener("pointerup", () => {
    draggingAngle = false;
  });
  svgEl.addEventListener("pointercancel", () => {
    draggingAngle = false;
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-kind]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextKind = btn.dataset.p2dKind as Plane2DKind;
      if (!nextKind || nextKind === kind) return;
      kind = nextKind;
      params = defaultPlane2DParams(kind);
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-kind]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.p2dKind === kind);
      });
      renderSliders();
      renderVisualAndMetrics();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      viewTab = (btn.dataset.p2dTab as "visual" | "steps") ?? "visual";
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-tab]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.p2dTab === viewTab);
      });
      bodyEl.querySelectorAll<HTMLElement>("[data-p2d-pane]").forEach((p) => {
        p.style.display = p.dataset.p2dPane === viewTab ? (viewTab === "visual" ? "flex" : "flex") : "none";
      });
    });
  });

  sqBtn.addEventListener("click", () => {
    showSquares = !showSquares;
    sqBtn.classList.toggle("is-on", showSquares);
    renderVisualAndMetrics();
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-unit]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextU = btn.dataset.p2dUnit as SolidLengthUnit;
      if (!nextU || nextU === unit) return;
      unit = nextU;
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-unit]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.p2dUnit === unit);
      });
      renderSliders();
      renderVisualAndMetrics();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-pmode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nextMode = (btn.dataset.p2dPmode as PythagorasSolveMode) ?? "c";
      if (nextMode === pythMode) return;
      pythMode = nextMode;
      params =
        pythMode === "c"
          ? { a: 3, b: 4 }
          : pythMode === "a"
            ? { c: 5, b: 4 }
            : { c: 5, a: 3 };
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-p2d-pmode]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.p2dPmode === pythMode);
      });
      renderSliders();
      renderVisualAndMetrics();
    });
  });

  dropPrimBtn.addEventListener("click", () => {
    const m = computePlane2DMetrics(kind, params, unit, { pythMode });
    if (m.valid === false || !m.primaryCardExpr) return;
    void host.dropScalarToBoard(kind === "pythagoras" ? pythMode : "busur", m.primaryCardExpr, w);
  });
  bodyEl.querySelector("[data-p2d-drop-area]")!.addEventListener("click", () => {
    const m = computePlane2DMetrics(kind, params, unit, { pythMode });
    if (m.valid === false || !m.areaCardExpr) return;
    void host.dropScalarToBoard("L", m.areaCardExpr, w);
  });
  bodyEl.querySelector("[data-p2d-drop-perim]")!.addEventListener("click", () => {
    const m = computePlane2DMetrics(kind, params, unit, { pythMode });
    if (m.valid === false || !m.perimeterCardExpr) return;
    void host.dropScalarToBoard("K", m.perimeterCardExpr, w);
  });

  renderSliders();
  renderVisualAndMetrics();
}
