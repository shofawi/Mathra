import "katex/dist/katex.min.css";
import "mathlive";
import katex from "katex";
import { MathfieldElement } from "mathlive";

import {
  type AngleUnit,
  type BoardSnapshot,
  type CardTransformKind,
  type EvalDto,
  type MathBlock,
  applyMatrixOp,
  clearBoard,
  computeRegression,
  computeStatistics,
  computeTTest,
  exportMathraJson,
  generateAnswerBlock,
  generateBlockSteps,
  getBoardSnapshot,
  importMathraJson,
  inspectBlockActions,
  isTauriRuntime,
  listBlockMethods,
  mergeBoardBlocks,
  mergeBoardSystem,
  moveBoardBlock,
  redoBoard,
  removeBoardBlock,
  replaceBlockAtom,
  setAngleUnit,
  splitBoardBlock,
  transformBoardBlock,
  undoBoard,
  upsertBoardBlock,
} from "./bridge";
import {
  type BoardBackgroundStyle,
  type CanvasTheme,
  type CurveItem,
  MathraCanvas3Layer,
} from "./canvas3Layer";
import {
  BUILTIN_FORMULAS,
  FORMULA_CATEGORIES,
  type FormulaCategory,
  type FormulaItem,
  loadCustomFormulas,
  saveCustomFormulas,
} from "./formulas";
import {
  columnMulStepCaptions,
  mountTrigUnitCircle,
  porogapitStepCaptions,
  renderAlgebraVisualStage,
  renderBoxPlotSvg,
  renderColumnMulSvg,
  renderHistogramSvg,
  renderInequalityVisualStage,
  renderIntegralVisualStage,
  renderMatrixVisualStage,
  renderPorogapitSvg,
  renderScatterRegressionSvg,
  renderTrigUnitCircleMarkup,
} from "./svgRenderers";
import "./styles.css";

type StepOpenMode = "manual" | "auto" | "all";
type StepSpeedKey = "slow" | "normal" | "fast";

interface MathraSettings {
  stepOpenMode: StepOpenMode;
  stepSpeed: StepSpeedKey;
  autoScrollStep: boolean;
  showHints: boolean;
  autoHideBoardTools: boolean;
}

const DEFAULT_SETTINGS: MathraSettings = {
  stepOpenMode: "manual",
  stepSpeed: "normal",
  autoScrollStep: true,
  showHints: true,
  autoHideBoardTools: false,
};

const STEP_SPEED_MS: Record<StepSpeedKey, number> = {
  slow: 1800,
  normal: 1050,
  fast: 550,
};

const SETTINGS_STORAGE_KEY = "mathra-settings-v1";

function loadMathraSettings(): MathraSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<MathraSettings>;
    return {
      stepOpenMode:
        parsed.stepOpenMode === "auto" ||
        parsed.stepOpenMode === "all" ||
        parsed.stepOpenMode === "manual"
          ? parsed.stepOpenMode
          : DEFAULT_SETTINGS.stepOpenMode,
      stepSpeed:
        parsed.stepSpeed === "slow" ||
        parsed.stepSpeed === "fast" ||
        parsed.stepSpeed === "normal"
          ? parsed.stepSpeed
          : DEFAULT_SETTINGS.stepSpeed,
      autoScrollStep:
        typeof parsed.autoScrollStep === "boolean"
          ? parsed.autoScrollStep
          : DEFAULT_SETTINGS.autoScrollStep,
      showHints:
        typeof parsed.showHints === "boolean"
          ? parsed.showHints
          : DEFAULT_SETTINGS.showHints,
      autoHideBoardTools:
        typeof parsed.autoHideBoardTools === "boolean"
          ? parsed.autoHideBoardTools
          : DEFAULT_SETTINGS.autoHideBoardTools,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

let appSettings: MathraSettings = loadMathraSettings();

function saveMathraSettings(next: MathraSettings): void {
  appSettings = next;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
}

interface FloatingStepCard {
  id: string;
  sourceBlockId?: string;
  title: string;
  x: number;
  y: number;
  bodyHtml: string;
  summaryText: string;
  fullStepsText: string;
  fullscreen?: boolean;
  playerSteps?: number;
  playerCaptions?: string[];
  playerInitialized?: boolean;
  playerStepIdx?: number;
  playerShowAll?: boolean;
}

function stepActionBadgeHtml(kind: string): string {
  switch (kind) {
    case "MoveConstantTerm":
      return '<span class="step-move-badge move-x">⇄ Pindah ruas (tanda berbalik)</span>';
    case "MoveVariableTerm":
      return '<span class="step-move-badge move-x">⇄ Kumpulkan variabel ke kiri</span>';
    case "DivideByCoefficient":
      return '<span class="step-move-badge move-div">↓ Bagi ke bawah garis pecahan</span>';
    default:
      return "";
  }
}

function wrapWithStepPlayer(totalSteps: number, innerHtml: string, hasCaption: boolean): string {
  if (totalSteps <= 1) return innerHtml;
  return `
    <div class="step-player-root" data-player-root="1" data-player-total="${totalSteps}">
      <div class="step-player-bar">
        <div class="step-player-btns">
          <button class="step-player-btn" data-sp-prev type="button" title="Langkah sebelumnya">◀</button>
          <button class="step-player-btn" data-sp-play type="button">Putar</button>
          <button class="step-player-btn" data-sp-next type="button" title="Langkah berikutnya">▶</button>
          <button class="step-player-btn" data-sp-all type="button">Semua</button>
        </div>
        <span class="step-player-counter" data-sp-counter>Langkah 1 / ${totalSteps}</span>
      </div>
      ${hasCaption ? '<div class="step-player-caption" data-sp-caption></div>' : ""}
      ${innerHtml}
    </div>
  `;
}

function mountStepPlayer(cardEl: HTMLElement, st: FloatingStepCard): void {
  const root = cardEl.querySelector<HTMLElement>("[data-player-root]");
  if (!root) return;
  const total = Number(root.dataset.playerTotal ?? "0");
  if (total <= 1) return;

  const prevBtn = root.querySelector<HTMLButtonElement>("[data-sp-prev]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-sp-play]");
  const nextBtn = root.querySelector<HTMLButtonElement>("[data-sp-next]");
  const allBtn = root.querySelector<HTMLButtonElement>("[data-sp-all]");
  const counterEl = root.querySelector<HTMLElement>("[data-sp-counter]");
  const captionEl = root.querySelector<HTMLElement>("[data-sp-caption]");

  const rows = root.querySelectorAll<HTMLElement>(".step-row[data-step-idx]");
  const svgGroups = root.querySelectorAll<SVGGElement>("[data-anim-step]");
  const ivStage = root.querySelector<HTMLElement>("[data-iv-stage]");
  const ivNodes = root.querySelectorAll<Element>("[data-iv-min-step]");
  const ivExactNodes = root.querySelectorAll<Element>("[data-iv-exact-step]");
  const ivActiveStepNodes = root.querySelectorAll<Element>("[data-iv-active-steps]");
  const ivJumpBtns = root.querySelectorAll<HTMLButtonElement>("[data-stage-jump]");
  const rmModeBtns = root.querySelectorAll<HTMLButtonElement>("[data-rm-select]");
  const rmLayers = root.querySelectorAll<Element>("[data-rm-layer]");
  const rmReadoutEl = root.querySelector<HTMLElement>("[data-rm-readout-el]");
  const captions = st.playerCaptions ?? [];

  const applyRiemannMode = (modeKey: string) => {
    if (!rmLayers.length) return;
    if (ivStage) ivStage.dataset.rmActive = modeKey;
    rmLayers.forEach((layer) => {
      const k = layer.getAttribute("data-rm-layer") ?? "";
      layer.classList.toggle("rm-layer-hidden", k !== modeKey);
    });
    rmModeBtns.forEach((btn) => {
      const active = btn.dataset.rmSelect === modeKey;
      btn.classList.toggle("is-on", active);
      if (active && rmReadoutEl && btn.dataset.rmReadout) {
        rmReadoutEl.textContent = btn.dataset.rmReadout;
      }
    });
  };

  const isFirstInit = !st.playerInitialized;
  if (isFirstInit) {
    st.playerInitialized = true;
    if (appSettings.stepOpenMode === "all") {
      st.playerStepIdx = total - 1;
      st.playerShowAll = true;
    } else {
      st.playerStepIdx = 0;
      st.playerShowAll = false;
    }
  }

  let activeIdx = Math.max(0, Math.min(total - 1, st.playerStepIdx ?? 0));
  let showAllMode = Boolean(st.playerShowAll);
  let timer: number | null = null;

  const stopAuto = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    if (playBtn) {
      playBtn.textContent = "Putar";
      playBtn.classList.remove("is-active");
    }
  };

  const applyView = (scrollIntoView = false) => {
    st.playerStepIdx = activeIdx;
    st.playerShowAll = showAllMode;

    let currentRow: HTMLElement | null = null;
    rows.forEach((row) => {
      const idx = Number(row.dataset.stepIdx ?? "0");
      const isCur = !showAllMode && idx === activeIdx;
      row.classList.toggle("is-hidden", !showAllMode && idx > activeIdx);
      row.classList.toggle("is-current", isCur);
      row.classList.toggle("is-done", showAllMode || idx < activeIdx);
      if (isCur) currentRow = row;
    });

    svgGroups.forEach((grp) => {
      const idx = Number(grp.getAttribute("data-anim-step") ?? "0");
      grp.classList.toggle("svg-step-hidden", !showAllMode && idx > activeIdx);
      grp.classList.toggle("svg-step-current", !showAllMode && idx === activeIdx);
    });

    const effectiveStep = showAllMode ? total - 1 : activeIdx;
    if (ivStage) {
      const mergeStep = Number(ivStage.dataset.ivMergeStep ?? String(total - 1));
      ivStage.dataset.ivStep = String(effectiveStep);
      ivStage.classList.toggle("is-merged", effectiveStep >= mergeStep);
    }
    ivNodes.forEach((node) => {
      const minStep = Number(node.getAttribute("data-iv-min-step") ?? "0");
      node.classList.toggle("iv-hidden", effectiveStep < minStep);
      node.classList.toggle("iv-active", !showAllMode && effectiveStep === minStep);
    });
    ivExactNodes.forEach((node) => {
      const exactStep = Number(node.getAttribute("data-iv-exact-step") ?? "0");
      const match = effectiveStep === exactStep;
      node.classList.toggle("iv-hidden", !match);
      node.classList.toggle("iv-active", !showAllMode && match);
    });
    ivActiveStepNodes.forEach((node) => {
      const raw = node.getAttribute("data-iv-active-steps") ?? "";
      const list = raw
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));
      const isActive = !showAllMode && list.includes(effectiveStep);
      const isDone = list.length > 0 && effectiveStep > Math.max(...list);
      node.classList.toggle("is-prio-active", isActive);
      node.classList.toggle("is-prio-done", isDone);
    });
    ivJumpBtns.forEach((btn) => {
      const targetStep = Number(btn.dataset.stageJump ?? "0");
      btn.classList.toggle("is-executed", effectiveStep >= targetStep);
    });
    if (rmLayers.length > 0) {
      const autoMode =
        effectiveStep >= total - 1 ? "smooth" : effectiveStep === 0 ? "4" : "16";
      applyRiemannMode(autoMode);
    }

    if (counterEl) {
      counterEl.textContent = showAllMode
        ? `Semua (${total})`
        : `Langkah ${activeIdx + 1} / ${total}`;
    }
    if (captionEl) {
      if (showAllMode) {
        captionEl.textContent = captions[captions.length - 1] ?? "";
      } else {
        captionEl.textContent = captions[activeIdx] ?? "";
      }
    }
    if (prevBtn) prevBtn.disabled = !showAllMode && activeIdx <= 0;
    if (nextBtn) nextBtn.disabled = !showAllMode && activeIdx >= total - 1;
    if (allBtn) allBtn.classList.toggle("is-active", showAllMode);

    if (
      scrollIntoView &&
      appSettings.autoScrollStep &&
      currentRow &&
      typeof (currentRow as HTMLElement).scrollIntoView === "function"
    ) {
      (currentRow as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  const startAuto = () => {
    stopAuto();
    showAllMode = false;
    if (activeIdx >= total - 1) activeIdx = 0;
    applyView(true);
    if (playBtn) {
      playBtn.textContent = "Jeda";
      playBtn.classList.add("is-active");
    }
    const delayMs = STEP_SPEED_MS[appSettings.stepSpeed] ?? 1050;
    timer = window.setInterval(() => {
      if (!cardEl.isConnected) {
        stopAuto();
        return;
      }
      if (activeIdx < total - 1) {
        activeIdx += 1;
        applyView(true);
      } else {
        stopAuto();
      }
    }, delayMs);
  };

  root.querySelectorAll("button").forEach((b) => {
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
  });

  prevBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = false;
    activeIdx = Math.max(0, activeIdx - 1);
    applyView(true);
  });

  nextBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = false;
    activeIdx = Math.min(total - 1, activeIdx + 1);
    applyView(true);
  });

  allBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = !showAllMode;
    if (!showAllMode) activeIdx = 0;
    applyView(false);
  });

  playBtn?.addEventListener("click", () => {
    if (timer !== null) {
      stopAuto();
    } else {
      startAuto();
    }
  });

  ivJumpBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      stopAuto();
      const targetStep = Math.min(total - 1, Number(btn.dataset.stageJump ?? "0"));
      if (!showAllMode && activeIdx >= targetStep && targetStep > 0) {
        showAllMode = false;
        activeIdx = targetStep - 1;
        applyView(false);
        window.setTimeout(() => {
          if (!cardEl.isConnected) return;
          activeIdx = targetStep;
          applyView(true);
        }, 240);
      } else {
        showAllMode = false;
        activeIdx = targetStep;
        applyView(true);
      }
    });
  });

  rmModeBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      stopAuto();
      const modeKey = btn.dataset.rmSelect ?? "4";
      applyRiemannMode(modeKey);
    });
  });

  // Interactive Derivative Tangent Slider (`calc_diff1` & `calc_diff2`)
  const dtSlider = root.querySelector<HTMLInputElement>("[data-dt-slider]");
  if (dtSlider && ivStage && ivStage.dataset.dtSamples) {
    type DtPacked = {
      x: number;
      y: number;
      m: number;
      s2: number;
      mx: number;
      my: number;
      tx1: number;
      ty1: number;
      tx2: number;
      ty2: number;
    };
    let samples: DtPacked[] = [];
    try {
      samples = JSON.parse(ivStage.dataset.dtSamples) as DtPacked[];
    } catch {
      samples = [];
    }
    const dtVar = ivStage.dataset.dtVar ?? "x";
    const dtOrder = Number(ivStage.dataset.dtOrder ?? "1");
    const dtGrp = root.querySelector<SVGGElement>("[data-dt-grp]");
    const dtDrop = root.querySelector<SVGLineElement>("[data-dt-drop]");
    const dtTan = root.querySelector<SVGLineElement>("[data-dt-tangent]");
    const dtHalo = root.querySelector<SVGCircleElement>("[data-dt-halo]");
    const dtDot = root.querySelector<SVGCircleElement>("[data-dt-dot]");
    const dtReadout = root.querySelector<HTMLElement>("[data-dt-readout]");
    const dtTrend = root.querySelector<HTMLElement>("[data-dt-trend]");
    const dtConc = root.querySelector<HTMLElement>("[data-dt-concavity]");

    const fmtNum = (v: number) => {
      if (Math.abs(v) < 1e-3) return "0";
      return Number(v.toFixed(2)).toString();
    };
    const updateTangentAt = (idx: number) => {
      const s = samples[Math.max(0, Math.min(samples.length - 1, idx))];
      if (!s) return;
      dtDrop?.setAttribute("x1", String(s.mx));
      dtDrop?.setAttribute("y1", String(s.my));
      dtDrop?.setAttribute("x2", String(s.mx));
      dtTan?.setAttribute("x1", String(s.tx1));
      dtTan?.setAttribute("y1", String(s.ty1));
      dtTan?.setAttribute("x2", String(s.tx2));
      dtTan?.setAttribute("y2", String(s.ty2));
      dtHalo?.setAttribute("cx", String(s.mx));
      dtHalo?.setAttribute("cy", String(s.my));
      dtDot?.setAttribute("cx", String(s.mx));
      dtDot?.setAttribute("cy", String(s.my));

      const cls = s.m > 0.04 ? "is-up" : s.m < -0.04 ? "is-down" : "is-flat";
      const txt = s.m > 0.04 ? "↗ Naik" : s.m < -0.04 ? "↘ Turun" : "→ Datar";
      if (dtGrp) {
        dtGrp.classList.remove("is-up", "is-down", "is-flat");
        dtGrp.classList.add(cls);
      }
      if (dtReadout) {
        dtReadout.textContent = `${dtVar} = ${fmtNum(s.x)}  ·  m = ${fmtNum(s.m)}`;
      }
      if (dtTrend) {
        dtTrend.classList.remove("is-up", "is-down", "is-flat");
        dtTrend.classList.add(cls);
        dtTrend.textContent = txt;
      }
      if (dtOrder >= 2 && dtConc) {
        const cCls = s.s2 > 0.04 ? "is-up" : s.s2 < -0.04 ? "is-down" : "is-flat";
        const cTxt =
          s.s2 > 0.04
            ? "∪ Cekung atas (f'' > 0)"
            : s.s2 < -0.04
              ? "∩ Cekung bawah (f'' < 0)"
              : "◆ Titik belok (f'' ≈ 0)";
        dtConc.classList.remove("is-up", "is-down", "is-flat");
        dtConc.classList.add(cCls);
        dtConc.textContent = cTxt;
      }
    };

    dtSlider.addEventListener("pointerdown", (e) => e.stopPropagation());
    dtSlider.addEventListener("input", () => {
      stopAuto();
      updateTangentAt(Number(dtSlider.value));
    });
  }

  if (isFirstInit && appSettings.stepOpenMode === "auto") {
    startAuto();
  } else {
    applyView(false);
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer: number | null = null;
function showToast(msg: string): void {
  document.querySelector(".toast-chip")?.remove();
  if (toastTimer !== null) clearTimeout(toastTimer);
  const el = document.createElement("div");
  el.className = "toast-chip";
  el.textContent = msg;
  document.body.appendChild(el);
  toastTimer = window.setTimeout(() => {
    el.remove();
    toastTimer = null;
  }, 1900);
}

function renderCardStatusFoot(block: MathBlock, ev?: EvalDto): string {
  if (block.is_answer) {
    const pill =
      ev && !ev.exact
        ? '<span class="status-pill ready-decimal">Jawaban desimal</span>'
        : '<span class="status-pill ready-exact">Jawaban eksak</span>';
    const showApprox =
      ev?.ok &&
      ev.approx_f64 !== null &&
      Number.isFinite(ev.approx_f64) &&
      (block.expression.includes("sqrt") ||
        block.expression.includes("/") ||
        block.expression.includes("\\frac"));
    const approxHtml = showApprox
      ? `<span class="foot-hint">≈ ${Number(ev!.approx_f64!.toFixed(4))}</span>`
      : "";
    return `${pill}${approxHtml}`;
  }

  if (!ev) return "";
  switch (ev.status) {
    case "ready_exact":
      return '<span class="status-pill ready-exact">Eksak</span><span class="foot-hint">ketuk ⋮</span>';
    case "ready_decimal":
      return '<span class="status-pill ready-decimal">Desimal</span><span class="foot-hint">ketuk ⋮</span>';
    case "multi_var":
      return '<span class="status-pill ready-decimal">2+ variabel</span><span class="foot-hint">seret ke pers. lain</span>';
    case "function_x":
      return '<span class="status-pill ready-decimal">Fungsi f(x)</span><span class="foot-hint">turunan / grafik</span>';
    case "incomplete":
      return '<span class="status-pill incomplete">Isi kotak □</span><span class="foot-hint">klik 2×</span>';
    case "error": {
      const msg = escapeHtml(ev.error ?? "Rumus belum tepat");
      return `<span class="status-pill invalid">Perlu dicek</span><span class="error-text" title="${msg}">${msg}</span>`;
    }
  }
}

function renderKatexHtml(latex: string, interactive = false): string {
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      displayMode: false,
      ...(interactive
        ? {
            strict: "ignore" as const,
            trust: (ctx: { command: string }) => ctx.command === "\\htmlData",
          }
        : {}),
    });
  } catch {
    return latex;
  }
}

const ICON_UNDO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>`;
const ICON_REDO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/></svg>`;
const ICON_SUN = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>`;
const ICON_MOON = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/></svg>`;
const ICON_SAVE = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>`;
const ICON_GEAR = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h.01a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.01a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>`;

function appTemplate(): string {
  return `
  <div class="shell">
    <header class="topbar">
      <div class="brand">
        <img src="/mathra-icon.jpg" alt="Mathra" />
        <span>Mathra</span>
      </div>
      <nav class="mode-tabs" role="tablist">
        <button class="mode-tab active" data-tab="board">Papan</button>
        <button class="mode-tab" data-tab="graph">Grafik</button>
        <button class="mode-tab" data-tab="stats">Statistik</button>
      </nav>
      <div class="top-actions">
        <button id="btn-angle" class="icon-btn" data-tip="Mode sudut: Radian / Derajat" aria-label="Mode sudut">RAD</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-undo" class="icon-btn is-icon-only" data-tip="Batalkan (Ctrl+Z)" aria-label="Batalkan" disabled>${ICON_UNDO}</button>
        <button id="btn-redo" class="icon-btn is-icon-only" data-tip="Ulangi (Ctrl+Y)" aria-label="Ulangi" disabled>${ICON_REDO}</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-theme" class="icon-btn is-icon-only" data-tip="Ganti tema terang / gelap" aria-label="Ganti tema">${ICON_MOON}</button>
        <button id="btn-export" class="icon-btn is-icon-only" data-tip="Simpan / muat (.mathra)" aria-label="Simpan atau muat">${ICON_SAVE}</button>
        <button id="btn-settings" class="icon-btn is-icon-only" data-tip="Pengaturan" data-tip-align="right" aria-label="Pengaturan">${ICON_GEAR}</button>
      </div>
    </header>

    <main class="workspace">
      <!-- MODE 1: WHITEBOARD PAPAN + AUTO-HIDE 4-TAB KEYPAD + FORMULA CATALOG -->
      <section id="panel-board" class="panel-view active">
        <button id="edge-reveal-tab" class="edge-reveal-tab" type="button" title="Buka keypad">Keypad</button>

        <aside id="keypad-sidebar" class="keypad-sidebar">
          <div class="section-head">
            <span class="section-title">Keypad</span>
            <div style="display:flex;gap:4px">
              <button id="btn-kbd" class="btn-subtle" type="button" title="Buka simbol tambahan">Lainnya</button>
              <button id="btn-autohide" class="btn-subtle" type="button" title="Sembunyikan panel kiri (Ctrl+\\)">Sembunyi</button>
            </div>
          </div>

          <div class="composer-row">
            <input id="block-label" class="input-label" placeholder="var" maxlength="10" />
            <div class="math-input-wrap">
              <math-field id="math-input" inputmode="none" placeholder="20 + x = 90"></math-field>
            </div>
            <button id="btn-add-block" class="btn-primary" type="button">Taruh</button>
          </div>
          <div id="board-error" class="error-text"></div>

          <div class="keypad-tabs" role="tablist">
            <button class="keypad-tab active" data-kpad="basic" type="button">123</button>
            <button class="keypad-tab" data-kpad="func" type="button">f(x)</button>
            <button class="keypad-tab" data-kpad="matrix" type="button">Matriks</button>
            <button class="keypad-tab" data-kpad="series" type="button">Kalkulus</button>
          </div>

          <!-- TAB 1: DASAR -->
          <div class="keypad-pane active" data-kpane="basic">
            <div>
              <div class="keypad-sublabel">Angka &amp; hitung</div>
              <div class="keypad-grid">
                <button class="pad-key act act-clear" data-action="clear" type="button" title="Bersihkan seluruh input">AC</button>
                <button class="pad-key" data-tap="\\left(#0\\right)" data-sym="( )" type="button" title="Tanda kurung">( )</button>
                <button class="pad-key eq-key" data-tap="=" data-sym="=" type="button" title="Tanda sama dengan">=</button>
                <button class="pad-key act act-del" data-action="backspace" type="button" title="Hapus satu karakter (Backspace)">⌫</button>

                <button class="pad-key" data-seed="7" data-sym="7" type="button">7</button>
                <button class="pad-key" data-seed="8" data-sym="8" type="button">8</button>
                <button class="pad-key" data-seed="9" data-sym="9" type="button">9</button>
                <button class="pad-key op" data-op="div" data-sym="÷" type="button">÷</button>

                <button class="pad-key" data-seed="4" data-sym="4" type="button">4</button>
                <button class="pad-key" data-seed="5" data-sym="5" type="button">5</button>
                <button class="pad-key" data-seed="6" data-sym="6" type="button">6</button>
                <button class="pad-key op" data-op="mul" data-sym="×" type="button">×</button>

                <button class="pad-key" data-seed="1" data-sym="1" type="button">1</button>
                <button class="pad-key" data-seed="2" data-sym="2" type="button">2</button>
                <button class="pad-key" data-seed="3" data-sym="3" type="button">3</button>
                <button class="pad-key op" data-op="sub" data-sym="−" type="button">−</button>

                <button class="pad-key" data-seed="0" data-sym="0" type="button">0</button>
                <button class="pad-key" data-tap="." data-sym="." type="button" title="Koma desimal">.</button>
                <button class="pad-key" data-seed="x" data-sym="x" type="button">x</button>
                <button class="pad-key op" data-op="add" data-sym="+" type="button">+</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Ubah nilai</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-tf="sqrt" data-sym="√" type="button" title="Akar kuadrat">√</button>
                <button class="pad-key tf" data-tf="square" data-sym="x²" type="button" title="Kuadrat">x²</button>
                <button class="pad-key tf" data-tf="cube" data-sym="x³" type="button" title="Pangkat tiga">x³</button>
                <button class="pad-key tf" data-tf="abs" data-sym="|x|" type="button" title="Nilai mutlak">|x|</button>
                <button class="pad-key tf" data-tf="reciprocal" data-sym="1/x" type="button" title="Kebalikan">1/x</button>
                <button class="pad-key tf" data-tf="negate" data-sym="±" type="button" title="Balik tanda">±</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Templat cepat</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="y" data-sym="y" type="button" title="Variabel y">y</button>
                <button class="pad-key mat" data-tap=" ; " data-sym=";" type="button" title="Pemisah sistem persamaan (SPLDV)">;</button>
                <button class="pad-key mat" data-seed="\\frac{1}{2}" data-tap="\\frac{#0}{#?}" data-sym="a/b" type="button" title="Pecahan">a/b</button>
                <button class="pad-key mat" data-seed="\\pi" data-sym="π" type="button" title="Konstanta pi">π</button>
              </div>
            </div>
          </div>

          <!-- TAB 2: FUNGSI & ALJABAR -->
          <div class="keypad-pane" data-kpane="func">
            <div>
              <div class="keypad-sublabel">Trigonometri</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-tf="sin" data-sym="sin" type="button">sin</button>
                <button class="pad-key tf" data-tf="cos" data-sym="cos" type="button">cos</button>
                <button class="pad-key tf" data-tf="tan" data-sym="tan" type="button">tan</button>
                <button class="pad-key tf" data-tf="asin" data-sym="asin" type="button">asin</button>
                <button class="pad-key tf" data-tf="acos" data-sym="acos" type="button">acos</button>
                <button class="pad-key tf" data-tf="atan" data-sym="atan" type="button">atan</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Pangkat &amp; logaritma</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-tf="ln" data-sym="ln" type="button">ln</button>
                <button class="pad-key tf" data-tf="log" data-sym="log" type="button">log</button>
                <button class="pad-key tf" data-tf="exp" data-sym="eˣ" type="button">eˣ</button>
                <button class="pad-key op" data-op="pow" data-sym="^" type="button">xⁿ</button>
                <button class="pad-key mat" data-seed="\\sqrt[3]{8}" data-sym="ⁿ√x" type="button">ⁿ√x</button>
                <button class="pad-key tf" data-tf="abs" data-sym="|x|" type="button">|x|</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Persamaan &amp; konstanta</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="x^2 - 5x + 6 = 0" data-sym="Kuadrat" type="button">Kuadrat</button>
                <button class="pad-key mat" data-seed="\\pi" data-sym="π" type="button">π</button>
                <button class="pad-key mat" data-seed="e" data-sym="e" type="button">e</button>
              </div>
            </div>
          </div>

          <!-- TAB 3: MATRIKS & VEKTOR -->
          <div class="keypad-pane" data-kpane="matrix">
            <div>
              <div class="keypad-sublabel">Ukuran matriks</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}" data-sym="2×2" type="button">2×2</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1\\end{pmatrix}" data-sym="3×3" type="button">3×3</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 & 3 \\\\ 4 & 5 & 6\\end{pmatrix}" data-sym="2×3" type="button">2×3</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 \\\\ 3 & 4 \\\\ 5 & 6\\end{pmatrix}" data-sym="3×2" type="button">3×2</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}" data-sym="I₂" type="button">I₂</button>
                <button class="pad-key mat" data-seed="\\begin{vmatrix}1 & 2 \\\\ 3 & 4\\end{vmatrix}" data-sym="|A|" type="button">|A|</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Operasi matriks</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-matop="det" data-sym="det" type="button" title="Seret ke kartu matriks">det(A)</button>
                <button class="pad-key tf" data-matop="inv" data-sym="A⁻¹" type="button" title="Seret ke kartu matriks">A⁻¹</button>
                <button class="pad-key tf" data-matop="transpose" data-sym="Aᵀ" type="button" title="Seret ke kartu matriks">Aᵀ</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Variabel &amp; jarak</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key" data-seed="a" data-sym="a" type="button">a</button>
                <button class="pad-key" data-seed="b" data-sym="b" type="button">b</button>
                <button class="pad-key mat" data-seed="\\sqrt{a^2 + b^2}" data-sym="Jarak" type="button">√(a²+b²)</button>
              </div>
            </div>
          </div>

          <!-- TAB 4: KALKULUS, DERET & PERTIDAKSAMAAN -->
          <div class="keypad-pane" data-kpane="series">
            <div>
              <div class="keypad-sublabel">Kalkulus &amp; deret</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="\\frac{d}{dx}(x^3 - 3x^2)" data-tap="\\frac{d}{dx}(#0)" data-sym="d/dx" type="button" title="Turunan">d/dx</button>
                <button class="pad-key mat" data-seed="\\int_{0}^{2} (3x^2 + 2x) dx" data-tap="\\int_{#0}^{#?}#?\\,dx" data-sym="∫ dx" type="button" title="Integral tentu">∫ dx</button>
                <button class="pad-key mat" data-seed="\\lim_{x \\to 0} \\frac{sin(x)}{x}" data-tap="\\lim_{x \\to #0}#?" data-sym="lim" type="button" title="Limit">lim</button>
                <button class="pad-key mat" data-seed="\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}" data-tap="\\sum_{#0}^{#?}#?" data-sym="∑ □" type="button" title="Sigma kosong">∑ □</button>
                <button class="pad-key mat" data-seed="\\sum_{i=1}^{5} i^2" data-sym="∑ i²" type="button" title="Contoh sigma">∑ i²</button>
                <button class="pad-key mat" data-seed="\\prod_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}" data-tap="\\prod_{#0}^{#?}#?" data-sym="∏ □" type="button" title="Produk kosong">∏ □</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Pertidaksamaan &amp; simbol</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="<" data-sym="<" type="button">&lt;</button>
                <button class="pad-key" data-seed=">" data-sym=">" type="button">&gt;</button>
                <button class="pad-key" data-seed="\\le " data-sym="≤" type="button">≤</button>
                <button class="pad-key" data-seed="\\ge " data-sym="≥" type="button">≥</button>

                <button class="pad-key" data-seed="i" data-sym="i" type="button">i</button>
                <button class="pad-key" data-seed="k" data-sym="k" type="button">k</button>
                <button class="pad-key" data-seed="n" data-sym="n" type="button">n</button>
                <button class="pad-key" data-seed="\\pi" data-sym="π" type="button">π</button>

                <button class="pad-key" data-seed="\\alpha" data-sym="α" type="button">α</button>
                <button class="pad-key" data-seed="\\beta" data-sym="β" type="button">β</button>
                <button class="pad-key" data-seed="\\theta" data-sym="θ" type="button">θ</button>
                <button class="pad-key" data-seed="=" data-sym="=" type="button">=</button>
              </div>
            </div>
          </div>
        </aside>

        <div id="canvas-stage" class="canvas-stage">
          <div id="board-hint" class="board-hint">
            <span>Klik 2× tepat pada angka di kartu untuk mengubah nilainya, atau seret tombol dari kiri ke papan.</span>
            <button id="btn-close-hint" type="button" title="Tutup">×</button>
          </div>

          <div id="board-tools-dock" class="canvas-controls-dock">
            <button id="btn-tools-reveal" class="tools-reveal-pill" type="button" data-tip="Tampilkan alat papan" data-tip-align="right">Alat ▾</button>
            <div class="canvas-controls">
              <button id="btn-drawer-cards" class="btn-subtle" type="button" data-tip="Daftar kartu di papan">Kartu (0)</button>
              <button id="btn-drawer-catalog" class="btn-subtle" type="button" data-tip="Katalog rumus siap pakai">Rumus</button>
              <span class="tools-sep" aria-hidden="true"></span>
              <button id="btn-board-bg" class="btn-subtle is-on" type="button" data-tip="Ganti latar grid atau polos">Grid</button>
              <button id="btn-zoom-out" class="btn-subtle" type="button" data-tip="Perkecil">−</button>
              <button id="btn-zoom-in" class="btn-subtle" type="button" data-tip="Perbesar">+</button>
              <button id="btn-reset-view" class="btn-subtle" type="button" data-tip="Kembali ke tengah">Reset</button>
              <button id="btn-tools-fold" class="btn-subtle tools-fold-btn" type="button" data-tip="Sembunyikan bar alat" data-tip-align="right" aria-label="Sembunyikan bar alat">›</button>
            </div>
          </div>

          <!-- Floating Toggle Drawers for Kartu & Katalog Rumus -->
          <div id="drawer-cards" class="toolbar-drawer">
            <div class="section-head">
              <span class="section-title">Daftar kartu</span>
              <button id="btn-close-cards" class="card-menu-btn" type="button">×</button>
            </div>
            <div class="drawer-bulk-actions">
              <button id="btn-close-all-steps" class="btn-subtle" type="button">Tutup semua langkah</button>
              <button id="btn-clear-all-cards" class="btn-subtle is-danger-btn" type="button">Bersihkan papan</button>
            </div>
            <div id="cards-drawer-list" style="display:flex;flex-direction:column;gap:6px"></div>
          </div>

          <div id="drawer-catalog" class="toolbar-drawer catalog-drawer">
            <div class="section-head">
              <span class="section-title">Katalog rumus</span>
              <div style="display:flex;gap:4px">
                <button id="btn-toggle-custom-form" class="btn-primary" type="button" style="min-height:26px;padding:4px 8px">+ Buat</button>
                <button id="btn-close-catalog" class="card-menu-btn" type="button">×</button>
              </div>
            </div>
            <input id="catalog-search" class="text-input" placeholder="Cari rumus..." style="width:100%" />
            <div id="catalog-tabs" class="catalog-tabs"></div>
            <div id="custom-formula-form" class="custom-formula-form" style="display:none">
              <input id="cf-title" class="text-input" placeholder="Nama rumus (mis. Luas segitiga)" />
              <div class="math-input-wrap">
                <math-field id="cf-expr" inputmode="none" placeholder="\\frac{1}{2} * a * t"></math-field>
              </div>
              <div style="display:flex;gap:6px;justify-content:flex-end">
                <button id="cf-cancel" class="btn-subtle" type="button">Batal</button>
                <button id="cf-save" class="btn-primary" type="button">Simpan rumus</button>
              </div>
            </div>
            <div id="catalog-list" class="formula-list"></div>
          </div>

          <div id="spatial-board-layer" class="spatial-board-layer"></div>
        </div>
      </section>

      <!-- MODE 2: STUDIO GRAFIK X-Y & VEKTOR -->
      <section id="panel-graph" class="panel-view">
        <aside class="graph-sidebar">
          <div class="section-head">
            <span class="section-title">Kurva y = f(x)</span>
            <button id="btn-add-curve" class="btn-primary" type="button" style="min-height:28px;padding:5px 9px">+ Kurva</button>
          </div>
          <div id="curve-list" style="display:flex;flex-direction:column;gap:6px"></div>
          <div class="formula-note" style="margin-top:4px">
            Seret titik A dan B di bidang grafik untuk melihat jarak, gradien, dan vektor secara langsung.
          </div>
        </aside>

        <div id="graph-stage" class="canvas-stage">
          <div class="canvas-controls">
            <button id="btn-graph-grid" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan grid">Grid</button>
            <button id="btn-graph-vec" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan vektor">Vektor</button>
            <button id="btn-graph-zoom-in" class="btn-subtle" type="button" title="Perbesar">+</button>
            <button id="btn-graph-zoom-out" class="btn-subtle" type="button" title="Perkecil">−</button>
            <button id="btn-graph-reset" class="btn-subtle" type="button" title="Kembali ke tengah">Reset</button>
          </div>
          <div id="geo-hud" class="hud-card"></div>
        </div>
      </section>

      <!-- MODE 3: STATISTIKA & REGRESI -->
      <section id="panel-stats" class="panel-view">
        <div class="studio-scroll">
          <article class="studio-card">
            <h2>Ringkasan data &amp; grafik</h2>
            <textarea id="stats-input" class="text-area">2, 4, 4, 4, 5, 5, 7, 9, 30</textarea>
            <div class="inline-form">
              <button id="btn-stats" class="btn-primary" type="button">Hitung</button>
              <span id="stats-err" class="error-text"></span>
            </div>
            <div id="stats-summary" class="stats-grid"></div>
            <div id="boxplot-svg" class="svg-frame"></div>
            <div id="hist-svg" class="svg-frame"></div>
          </article>

          <article class="studio-card">
            <h2>Regresi polinomial</h2>
            <textarea id="reg-input" class="text-area">1, 3.1
2, 4.9
3, 7.2
4, 8.8
5, 11.1</textarea>
            <div class="inline-form">
              <label style="font-size:12px">Derajat:
                <select id="reg-deg" class="text-input">
                  <option value="1" selected>Linear (1)</option>
                  <option value="2">Kuadratik (2)</option>
                  <option value="3">Kubik (3)</option>
                </select>
              </label>
              <button id="btn-reg" class="btn-primary" type="button">Hitung Regresi</button>
              <span id="reg-err" class="error-text"></span>
            </div>
            <div id="reg-eq" style="font-family:var(--font-mono);font-size:13px;font-weight:600"></div>
            <div id="reg-svg" class="svg-frame"></div>
          </article>

          <article class="studio-card">
            <h2>Uji-t satu sampel</h2>
            <div class="inline-form">
              <label style="font-size:12px">Rata-rata hipotesis (μ₀):
                <input id="ttest-mu0" class="text-input" type="number" step="any" value="5" style="width:92px" />
              </label>
              <button id="btn-ttest" class="btn-primary" type="button">Hitung uji-t</button>
              <span id="ttest-err" class="error-text"></span>
            </div>
            <div id="ttest-res" class="stats-grid"></div>
          </article>
        </div>
      </section>
    </main>
  </div>`;
}

const CURVE_PALETTE = ["#22308C", "#0E9FE0", "#0F8B6D", "#D9483B", "#7C3AED"];

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

async function bootstrap(): Promise<void> {
  const root = document.getElementById("app");
  if (!root) return;
  root.innerHTML = appTemplate();

  // Configure MathLive offline fonts & Android IME conflict guard.
  MathfieldElement.fontsDirectory = "/mathlive-fonts";
  MathfieldElement.soundsDirectory = null;
  const mf = document.getElementById("math-input") as MathfieldElement | null;
  if (mf) {
    mf.setAttribute("inputmode", "none");
    mf.mathVirtualKeyboardPolicy = "manual";
  }

  const hideVirtualKeyboard = () => {
    if (window.mathVirtualKeyboard?.visible) {
      window.mathVirtualKeyboard.hide();
    }
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === "MATH-FIELD" || active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
      active.blur?.();
    }
  };

  document.getElementById("btn-kbd")?.addEventListener("click", () => {
    if (!window.mathVirtualKeyboard) return;
    if (window.mathVirtualKeyboard.visible) {
      window.mathVirtualKeyboard.hide();
    } else {
      mf?.focus();
      window.mathVirtualKeyboard.show();
    }
  });

  const boardHintEl = document.getElementById("board-hint");
  const boardToolsDock = document.getElementById("board-tools-dock");
  const btnToolsReveal = document.getElementById("btn-tools-reveal");
  const btnToolsFold = document.getElementById("btn-tools-fold");

  const applyHintSetting = () => {
    if (boardHintEl) {
      boardHintEl.classList.toggle("is-hidden-hint", !appSettings.showHints);
    }
    document.documentElement.setAttribute("data-hints", appSettings.showHints ? "on" : "off");
  };
  applyHintSetting();

  const isNarrowScreen = () => window.innerWidth <= 720;

  const applyBoardToolsAutoHide = () => {
    if (!boardToolsDock) return;
    boardToolsDock.classList.toggle("is-autohide", appSettings.autoHideBoardTools || isNarrowScreen());
    boardToolsDock.classList.remove("is-peek");
  };
  applyBoardToolsAutoHide();
  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", applyBoardToolsAutoHide);
  }

  btnToolsFold?.addEventListener("click", () => {
    if (isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
      return;
    }
    saveMathraSettings({ ...appSettings, autoHideBoardTools: true });
    applyBoardToolsAutoHide();
    showToast("Alat papan disembunyikan — arahkan ke 'Alat' untuk buka");
  });

  btnToolsReveal?.addEventListener("click", () => {
    if (!boardToolsDock) return;
    if (isNarrowScreen()) {
      boardToolsDock.classList.toggle("is-peek");
      return;
    }
    if (appSettings.autoHideBoardTools) {
      saveMathraSettings({ ...appSettings, autoHideBoardTools: false });
      applyBoardToolsAutoHide();
    }
  });

  document.getElementById("btn-close-hint")?.addEventListener("click", () => {
    saveMathraSettings({ ...appSettings, showHints: false });
    applyHintSetting();
  });

  // Topbar Pengaturan popover (controls step playback mode, speed, auto-scroll, auto-hide tools, and hints).
  const btnSettings = document.getElementById("btn-settings") as HTMLButtonElement;
  btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    const alreadyOpen = activeOverlay?.classList.contains("settings-popover");
    closeOverlay();
    if (alreadyOpen) return;

    const pop = document.createElement("div");
    pop.className = "settings-popover";
    const renderSettingsBody = () => {
      const modeDesc: Record<StepOpenMode, string> = {
        manual: "Mulai dari Langkah 1. Jalan saat kamu klik Putar atau ▶.",
        auto: "Langkah langsung berjalan satu per satu begitu kartu dibuka.",
        all: "Langsung buka semua langkah sekaligus tanpa animasi.",
      };
      pop.innerHTML = `
        <div class="settings-head">
          <span>Pengaturan</span>
          <button class="card-menu-btn" data-st-close type="button" title="Tutup">×</button>
        </div>

        <div class="settings-group">
          <div class="settings-label">Saat kartu langkah dibuka</div>
          <div class="settings-seg" role="group">
            <button type="button" class="settings-seg-btn ${appSettings.stepOpenMode === "manual" ? "is-on" : ""}" data-st-mode="manual">Manual</button>
            <button type="button" class="settings-seg-btn ${appSettings.stepOpenMode === "auto" ? "is-on" : ""}" data-st-mode="auto">Otomatis</button>
            <button type="button" class="settings-seg-btn ${appSettings.stepOpenMode === "all" ? "is-on" : ""}" data-st-mode="all">Semua</button>
          </div>
          <div class="settings-note">${modeDesc[appSettings.stepOpenMode]}</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Kecepatan putar langkah</div>
          <div class="settings-seg" role="group">
            <button type="button" class="settings-seg-btn ${appSettings.stepSpeed === "slow" ? "is-on" : ""}" data-st-speed="slow">Lambat</button>
            <button type="button" class="settings-seg-btn ${appSettings.stepSpeed === "normal" ? "is-on" : ""}" data-st-speed="normal">Normal</button>
            <button type="button" class="settings-seg-btn ${appSettings.stepSpeed === "fast" ? "is-on" : ""}" data-st-speed="fast">Cepat</button>
          </div>
        </div>

        <label class="settings-toggle">
          <span>
            <strong>Ikuti langkah aktif</strong>
            <small>Gulir otomatis ke langkah yang sedang disorot</small>
          </span>
          <input type="checkbox" data-st-scroll ${appSettings.autoScrollStep ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan alat papan otomatis</strong>
            <small>Ciutkan Kartu, Rumus, Grid, dan Zoom jadi tombol 'Alat'</small>
          </span>
          <input type="checkbox" data-st-autohide-tools ${appSettings.autoHideBoardTools ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Petunjuk di papan</strong>
            <small>Tampilkan panduan singkat dan tips kartu</small>
          </span>
          <input type="checkbox" data-st-hints ${appSettings.showHints ? "checked" : ""} />
        </label>

        <div class="settings-foot">
          <button type="button" class="btn-subtle" data-st-reset>Kembalikan bawaan</button>
        </div>
      `;

      pop.querySelector("[data-st-close]")?.addEventListener("click", () => closeOverlay());
      pop.querySelectorAll<HTMLButtonElement>("[data-st-mode]").forEach((b) => {
        b.addEventListener("click", () => {
          const mode = b.dataset.stMode as StepOpenMode;
          saveMathraSettings({ ...appSettings, stepOpenMode: mode });
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-speed]").forEach((b) => {
        b.addEventListener("click", () => {
          const speed = b.dataset.stSpeed as StepSpeedKey;
          saveMathraSettings({ ...appSettings, stepSpeed: speed });
          renderSettingsBody();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-st-scroll]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...appSettings, autoScrollStep: checked });
      });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-tools]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...appSettings, autoHideBoardTools: checked });
          applyBoardToolsAutoHide();
        });
      pop.querySelector<HTMLInputElement>("[data-st-hints]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...appSettings, showHints: checked });
        applyHintSetting();
      });
      pop.querySelector("[data-st-reset]")?.addEventListener("click", () => {
        saveMathraSettings({ ...DEFAULT_SETTINGS });
        applyHintSetting();
        applyBoardToolsAutoHide();
        renderSettingsBody();
      });
    };

    renderSettingsBody();
    pop.addEventListener("click", (pe) => pe.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    const rect = btnSettings.getBoundingClientRect();
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
    pop.style.right = `${Math.max(10, Math.round(window.innerWidth - rect.right))}px`;
    document.body.appendChild(pop);
    activeOverlay = pop;
  });

  // Auto-Hide Left Keypad Sidebar (Fullscreen Whiteboard Mode).
  const keypadSidebar = document.getElementById("keypad-sidebar")!;
  const edgeTab = document.getElementById("edge-reveal-tab")!;
  const btnAutoHide = document.getElementById("btn-autohide") as HTMLButtonElement;
  let isAutoHide =
    localStorage.getItem("mathra-autohide") === "1" || window.innerWidth < 780;

  const setPeekOpen = (open: boolean) => {
    keypadSidebar.classList.toggle("peek-open", open);
    if (!open) {
      hideVirtualKeyboard();
    }
  };

  const applyAutoHide = (enabled: boolean) => {
    isAutoHide = enabled;
    localStorage.setItem("mathra-autohide", enabled ? "1" : "0");
    keypadSidebar.classList.toggle("auto-hide", enabled);
    keypadSidebar.classList.remove("peek-open");
    edgeTab.classList.toggle("visible", enabled);
    btnAutoHide.textContent = enabled ? "Semat" : "Sembunyi";
    btnAutoHide.classList.toggle("is-on", enabled);
  };

  applyAutoHide(isAutoHide);

  // Keypad category tab switching (`123`, `f(x)`, `Matriks`, `Deret`).
  keypadSidebar.querySelectorAll<HTMLButtonElement>(".keypad-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      const target = tab.dataset.kpad;
      keypadSidebar.querySelectorAll(".keypad-tab").forEach((t) => t.classList.remove("active"));
      keypadSidebar.querySelectorAll(".keypad-pane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      keypadSidebar
        .querySelector<HTMLElement>(`.keypad-pane[data-kpane="${target}"]`)
        ?.classList.add("active");
    });
  });

  btnAutoHide.addEventListener("click", () => applyAutoHide(!isAutoHide));
  edgeTab.addEventListener("click", () => {
    setPeekOpen(!keypadSidebar.classList.contains("peek-open"));
  });
  edgeTab.addEventListener("pointerenter", (e) => {
    if (isAutoHide && e.pointerType === "mouse") setPeekOpen(true);
  });
  keypadSidebar.addEventListener("pointerleave", (e) => {
    if (isAutoHide && e.pointerType === "mouse" && !document.querySelector(".drag-ghost")) {
      setPeekOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
      e.preventDefault();
      applyAutoHide(!isAutoHide);
    }
  });

  // Mode tab switching (`Papan`, `Grafik`, `Statistik`).
  let graphInitialized = false;
  const switchModeTab = (target: "board" | "graph" | "stats") => {
    document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === target);
    });
    document.querySelectorAll(".panel-view").forEach((p) => p.classList.remove("active"));
    document.getElementById(`panel-${target}`)?.classList.add("active");
    if (target === "graph") {
      requestAnimationFrame(() => {
        graphCanvas.resize(!graphInitialized);
        graphInitialized = true;
        graphCanvas.setCurves([...curves]);
        void graphCanvas.refreshGeometryHud();
      });
    } else if (target === "board") {
      requestAnimationFrame(() => {
        canvas.resize(false);
        syncWorldAnchoredCards();
      });
    }
  };

  document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab as "board" | "graph" | "stats";
      switchModeTab(target);
    });
  });

  // Toolbar Drawers on Papan (`Kartu` & `Rumus`).
  const drawerCards = document.getElementById("drawer-cards")!;
  const drawerCatalog = document.getElementById("drawer-catalog")!;
  const btnDrawerCards = document.getElementById("btn-drawer-cards") as HTMLButtonElement;
  const btnDrawerCatalog = document.getElementById("btn-drawer-catalog") as HTMLButtonElement;

  const toggleDrawer = (which: "cards" | "catalog" | "none") => {
    if (which !== "none" && isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    drawerCards.classList.toggle("open", which === "cards" && !drawerCards.classList.contains("open"));
    drawerCatalog.classList.toggle(
      "open",
      which === "catalog" && !drawerCatalog.classList.contains("open"),
    );
    btnDrawerCards.classList.toggle("is-on", drawerCards.classList.contains("open"));
    btnDrawerCatalog.classList.toggle("is-on", drawerCatalog.classList.contains("open"));
  };

  btnDrawerCards.addEventListener("click", () => toggleDrawer("cards"));
  btnDrawerCatalog.addEventListener("click", () => toggleDrawer("catalog"));
  document.getElementById("btn-close-cards")?.addEventListener("click", () => toggleDrawer("none"));
  document.getElementById("btn-close-catalog")?.addEventListener("click", () => toggleDrawer("none"));

  // Initialize Whiteboard Canvas (`Papan`) and dedicated Cartesian X-Y Studio Canvas (`Grafik`).
  const stage = document.getElementById("canvas-stage")!;
  const graphStage = document.getElementById("graph-stage")!;
  const spatialLayer = document.getElementById("spatial-board-layer")!;
  const hudEl = document.getElementById("geo-hud")!;

  let latestSnapshot: BoardSnapshot | null = null;
  const floatingSteps: FloatingStepCard[] = [];
  let canvasRef: MathraCanvas3Layer | null = null;

  // Z-index stacking manager inside `.spatial-board-layer` so tapped, long-pressed,
  // dragged, newly-placed, or Daftar-Kartu-selected cards always rise to the top.
  let topCardZ = 20;
  const cardZMap = new Map<string, number>();

  const bringCardToFront = (cardId: string, spotlight = false) => {
    topCardZ += 1;
    cardZMap.set(cardId, topCardZ);
    const el =
      spatialLayer.querySelector<HTMLElement>(`.board-card[data-id="${CSS.escape(cardId)}"]`) ??
      document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(cardId)}"]`);
    if (el && !el.classList.contains("is-fullscreen")) {
      el.style.zIndex = String(topCardZ);
      if (spotlight) {
        el.classList.remove("card-spotlight");
        void el.offsetWidth;
        el.classList.add("card-spotlight");
        window.setTimeout(() => el.classList.remove("card-spotlight"), 900);
      }
    }
  };

  // Unified clipboard helper with in-app fallback (reliable on Linux WebKitGTK & Android WebView).
  let internalClipboard = "";
  const copyTextToClipboard = async (text: string, toastMsg: string) => {
    const clean = text.trim();
    if (!clean) return;
    internalClipboard = clean;
    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      // Fallback: keep `internalClipboard` active for in-app "Tempel di sini".
    }
    showToast(toastMsg);
  };

  const readTextFromClipboard = async (): Promise<string> => {
    try {
      const osText = (await navigator.clipboard.readText()).trim();
      if (osText) {
        internalClipboard = osText;
        return osText;
      }
    } catch {
      // WebView may restrict clipboard.readText(); fall back to internal Mathra clipboard.
    }
    return internalClipboard;
  };

  const getCardZoom = () => (canvasRef ? clamp(canvasRef.getZoomFactor(), 0.35, 2.2) : 1);

  // Position & scale cards via CSS `zoom` + integer-snapped `left`/`top` (zero `translate3d` / `scale()`
  // GPU bitmap caching) so WebKitGTK and Chromium re-rasterize KaTeX glyphs as crisp vectors at every zoom!
  const positionWorldCard = (el: HTMLElement, sx: number, sy: number, z: number) => {
    const rx = Math.round(sx);
    const ry = Math.round(sy);
    (el.style as CSSStyleDeclaration & { zoom: string }).zoom = z.toFixed(4);
    el.style.left = `${(rx / z).toFixed(2)}px`;
    el.style.top = `${(ry / z).toFixed(2)}px`;
  };

  const syncWorldAnchoredCards = () => {
    if (!canvasRef) return;
    const z = getCardZoom();
    if (latestSnapshot) {
      for (const block of latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = spatialLayer.querySelector<HTMLElement>(
          `.board-card[data-id="${CSS.escape(block.id)}"]`,
        );
        if (!card || card.classList.contains("dragging")) continue;
        positionWorldCard(card, canvasRef.worldToScreenX(block.x), canvasRef.worldToScreenY(block.y), z);
      }
    }
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (!el || el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) continue;
      positionWorldCard(el, canvasRef.worldToScreenX(st.x), canvasRef.worldToScreenY(st.y), z);
    }
  };

  const canvas = new MathraCanvas3Layer(stage, {
    boardOnly: true,
    onViewportTransform: syncWorldAnchoredCards,
  });
  canvasRef = canvas;

  const graphCanvas = new MathraCanvas3Layer(graphStage, {
    boardOnly: false,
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

  // Theme management (Light Drafting Paper <-> Dark Midnight Blueprint).
  const savedTheme = localStorage.getItem("mathra-theme") as CanvasTheme | null;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  let currentTheme: CanvasTheme = savedTheme ?? (prefersDark ? "dark" : "light");
  const btnTheme = document.getElementById("btn-theme") as HTMLButtonElement;

  const applyTheme = (theme: CanvasTheme) => {
    currentTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("mathra-theme", theme);
    btnTheme.innerHTML = theme === "dark" ? ICON_SUN : ICON_MOON;
    btnTheme.dataset.tip = theme === "dark" ? "Ganti ke tema terang" : "Ganti ke tema gelap";
    canvas.setTheme(theme);
    graphCanvas.setTheme(theme);
  };
  applyTheme(currentTheme);

  btnTheme.addEventListener("click", () => {
    applyTheme(currentTheme === "dark" ? "light" : "dark");
  });

  // Papan whiteboard background toggle (`Grid` <-> `Polos`).
  let boardBg: BoardBackgroundStyle =
    (localStorage.getItem("mathra-board-bg") as BoardBackgroundStyle | null) ?? "grid";
  const btnBoardBg = document.getElementById("btn-board-bg") as HTMLButtonElement;
  const applyBoardBg = (bg: BoardBackgroundStyle) => {
    boardBg = bg;
    localStorage.setItem("mathra-board-bg", bg);
    canvas.setBoardBackground(bg);
    btnBoardBg.textContent = bg === "grid" ? "Grid" : "Polos";
    btnBoardBg.classList.toggle("is-on", bg === "grid");
  };
  applyBoardBg(boardBg);
  btnBoardBg.addEventListener("click", () => applyBoardBg(boardBg === "grid" ? "dots" : "grid"));

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => canvas.zoomBy(1.25));
  document.getElementById("btn-zoom-out")?.addEventListener("click", () => canvas.zoomBy(0.8));
  document.getElementById("btn-reset-view")?.addEventListener("click", () => canvas.resetView());

  // Grafik studio controls.
  let showGraphGrid = true;
  let showGraphVectors = true;
  const btnGraphGrid = document.getElementById("btn-graph-grid") as HTMLButtonElement;
  const btnGraphVec = document.getElementById("btn-graph-vec") as HTMLButtonElement;

  btnGraphGrid.addEventListener("click", () => {
    showGraphGrid = !showGraphGrid;
    graphCanvas.setShowCartesian(showGraphGrid);
    btnGraphGrid.classList.toggle("is-on", showGraphGrid);
    btnGraphGrid.textContent = showGraphGrid ? "Grid" : "Polos";
    hudEl.style.display = showGraphGrid ? "grid" : "none";
  });

  btnGraphVec.addEventListener("click", () => {
    showGraphVectors = !showGraphVectors;
    graphCanvas.setShowVectors(showGraphVectors);
    btnGraphVec.classList.toggle("is-on", showGraphVectors);
  });

  document.getElementById("btn-graph-zoom-in")?.addEventListener("click", () => graphCanvas.zoomBy(1.25));
  document.getElementById("btn-graph-zoom-out")?.addEventListener("click", () => graphCanvas.zoomBy(0.8));
  document.getElementById("btn-graph-reset")?.addEventListener("click", () => graphCanvas.resetView());

  // Curves list (inside dedicated `Grafik` tab).
  const curves: CurveItem[] = [
    { id: "c1", expression: "x^2 - 2", color: CURVE_PALETTE[0], visible: true },
    { id: "c2", expression: "1 / x", color: CURVE_PALETTE[1], visible: true },
  ];

  const curveListEl = document.getElementById("curve-list")!;
  const renderCurvesList = () => {
    curveListEl.innerHTML = "";
    curves.forEach((curve, idx) => {
      const row = document.createElement("div");
      row.className = "curve-row";
      row.innerHTML = `
        <span class="curve-swatch" style="background:${curve.color}"></span>
        <span style="font:600 12px var(--font-mono);color:var(--ink-muted)">y=</span>
        <input class="curve-input" value="${curve.expression.replace(/"/g, "&quot;")}" />
        <button class="btn-subtle" type="button" style="padding:3px 7px;min-height:26px;min-width:26px">×</button>
      `;
      const inp = row.querySelector("input")!;
      inp.addEventListener("change", () => {
        curve.expression = inp.value;
        graphCanvas.setCurves([...curves]);
      });
      row.querySelector("button")!.addEventListener("click", () => {
        curves.splice(idx, 1);
        renderCurvesList();
        graphCanvas.setCurves([...curves]);
      });
      curveListEl.appendChild(row);
    });
  };

  document.getElementById("btn-add-curve")?.addEventListener("click", () => {
    const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
    curves.push({ id: `c_${Date.now()}`, expression: "sin(x)", color, visible: true });
    renderCurvesList();
    graphCanvas.setCurves([...curves]);
  });

  renderCurvesList();

  if (!isTauriRuntime()) {
    const errEl = document.getElementById("board-error");
    if (errEl) {
      errEl.textContent = "Jalankan via `npm run tauri dev` agar mesin Rust mathra-core aktif.";
    }
    return;
  }

  // Overlay popovers management (ignores MathLive virtual keyboard so tapping ^2, √ never closes!).
  let activeOverlay: HTMLElement | null = null;
  const closeOverlay = () => {
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
  };
  document.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement | null;
    if (
      boardToolsDock?.classList.contains("is-peek") &&
      !boardToolsDock.contains(target)
    ) {
      boardToolsDock.classList.remove("is-peek");
    }
    if (
      window.mathVirtualKeyboard?.visible &&
      !target?.closest(".ML__keyboard, .ML__popover, .ML__virtual-keyboard-toggle, math-field, #btn-kbd")
    ) {
      hideVirtualKeyboard();
    }
    if (isAutoHide && keypadSidebar.classList.contains("peek-open")) {
      if (
        !keypadSidebar.contains(target) &&
        !edgeTab.contains(target) &&
        !target?.closest(".ML__keyboard, .ML__popover")
      ) {
        setPeekOpen(false);
      }
    }
    if (!activeOverlay) return;
    if (activeOverlay.contains(target)) return;
    if (target?.closest(".ML__keyboard, .ML__popover, .ML__virtual-keyboard-toggle, math-field")) {
      return;
    }
    closeOverlay();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      closeOverlay();
      toggleDrawer("none");
      if (floatingSteps.some((s) => s.fullscreen)) {
        for (const s of floatingSteps) s.fullscreen = false;
        renderFloatingSteps();
      }
    }
  });

  // Prevent native WebView "Inspect Element / Reload" context menu everywhere outside text inputs.
  document.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
      return;
    }
    e.preventDefault();
  });

  const cardsDrawerList = document.getElementById("cards-drawer-list")!;
  const boardErrEl = document.getElementById("board-error")!;
  const btnUndo = document.getElementById("btn-undo") as HTMLButtonElement;
  const btnRedo = document.getElementById("btn-redo") as HTMLButtonElement;

  const getCardScreenRect = (cardEl: HTMLElement): { left: number; top: number; right: number; bottom: number } | null => {
    const id = cardEl.dataset.id;
    const z = getCardZoom();
    const stageRect = stage.getBoundingClientRect();
    const b = id ? latestSnapshot?.blocks.find((item) => item.id === id) : undefined;
    if (b && !cardEl.classList.contains("dragging")) {
      const left = stageRect.left + canvas.worldToScreenX(b.x);
      const top = stageRect.top + canvas.worldToScreenY(b.y);
      const w = Math.max(cardEl.offsetWidth || 160, 120) * z;
      const h = Math.max(cardEl.offsetHeight || 72, 56) * z;
      return { left, top, right: left + w, bottom: top + h };
    }
    const r = cardEl.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };

  const findOverlappingBoardCard = (
    clientX: number,
    clientY: number,
    excludeId: string,
    draggedRect?: { left: number; top: number; right: number; bottom: number },
  ): HTMLElement | null => {
    const cards = spatialLayer.querySelectorAll<HTMLElement>(".board-card");
    let bestCard: HTMLElement | null = null;
    let bestScore = 0;

    for (const card of cards) {
      if (card.dataset.id === excludeId) continue;
      const r = getCardScreenRect(card);
      if (!r) continue;

      // 1. Direct cursor hit inside target card (works for both keypad drags & card drags).
      const cursorHit =
        clientX >= r.left - 10 &&
        clientX <= r.right + 10 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10;

      // 2. Card-to-card bounding-box overlap (magnetic feel even when dragging by card corner!).
      let overlapArea = 0;
      if (draggedRect) {
        const ox = Math.max(0, Math.min(draggedRect.right, r.right) - Math.max(draggedRect.left, r.left));
        const oy = Math.max(0, Math.min(draggedRect.bottom, r.bottom) - Math.max(draggedRect.top, r.top));
        overlapArea = ox * oy;
      }

      if (cursorHit || overlapArea > 320) {
        const score = overlapArea + (cursorHit ? 100_000 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestCard = card;
        }
      }
    }
    return bestCard;
  };

  const findOverlappingSubterm = (
    clientX: number,
    clientY: number,
  ): { cardId: string; path: string; label: string; el: HTMLElement } | null => {
    const pills = spatialLayer.querySelectorAll<HTMLElement>(".subterm-pill");
    for (const pill of pills) {
      const r = pill.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const card = pill.closest<HTMLElement>(".board-card");
        if (card?.dataset.id && pill.dataset.path !== undefined) {
          return {
            cardId: card.dataset.id,
            path: pill.dataset.path,
            label: pill.dataset.plain ?? "",
            el: pill,
          };
        }
      }
    }
    return null;
  };

  const clearMergeHighlights = () => {
    spatialLayer.querySelectorAll<HTMLElement>(".board-card.merge-target").forEach((el) => {
      el.classList.remove("merge-target");
      el.querySelector(".merge-badge")?.remove();
    });
    spatialLayer
      .querySelectorAll<HTMLElement>(".subterm-pill.subterm-hot")
      .forEach((el) => el.classList.remove("subterm-hot"));
  };

  const setMergeHighlight = (card: HTMLElement | null, badgeText = "Lepas untuk gabung") => {
    clearMergeHighlights();
    if (!card) return;
    card.classList.add("merge-target");
    const badge = document.createElement("div");
    badge.className = "merge-badge";
    badge.textContent = badgeText;
    card.appendChild(badge);
  };

  // Fixed inline full-card editor: append to DOM FIRST before reading/setting MathfieldElement!
  const openInlineCardEditor = (block: MathBlock, anchorRect: DOMRect) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left, 12, window.innerWidth - 360)}px`;
    pop.style.top = `${clamp(anchorRect.top, 62, window.innerHeight - 90)}px`;
    pop.innerHTML = `
      <div class="math-input-wrap" style="width:220px">
        <math-field inputmode="none"></math-field>
      </div>
      <button class="btn-subtle" data-ekbd="1" type="button" title="Buka simbol">∑</button>
      <button class="btn-primary" data-esave="1" type="button">Simpan</button>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const emf = pop.querySelector("math-field") as MathfieldElement;
    emf.mathVirtualKeyboardPolicy = "manual";
    emf.value = block.expression;

    const save = async () => {
      const nextExpr = (emf.value ?? "").trim();
      closeOverlay();
      if (!nextExpr || nextExpr === block.expression) return;
      try {
        const next = await upsertBoardBlock({
          ...block,
          expression: nextExpr,
          history_trail: [...(block.history_trail ?? []), `ubah: ${block.expression}`],
        });
        renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ekbd]")!.addEventListener("click", () => {
      emf.focus();
      window.mathVirtualKeyboard?.show();
    });
    pop.querySelector("[data-esave]")!.addEventListener("click", () => void save());
    emf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void save();
      }
    });
    requestAnimationFrame(() => emf.focus());
  };

  // Precision double-click editor for ONE specific number/atom inside a card!
  const openInlineAtomEditor = (
    block: MathBlock,
    path: string,
    currentVal: string,
    anchorRect: DOMRect,
  ) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left - 24, 12, window.innerWidth - 230)}px`;
    pop.style.top = `${clamp(anchorRect.top - 10, 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <input class="text-input" data-atom-inp="1" style="width:110px" value="${escapeHtml(currentVal)}" />
      <button class="btn-primary" data-asave="1" type="button">Ganti</button>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const inp = pop.querySelector<HTMLInputElement>("[data-atom-inp]")!;
    const commit = async () => {
      const nextVal = inp.value.trim();
      closeOverlay();
      if (!nextVal || nextVal === currentVal) return;
      try {
        const next = await replaceBlockAtom(block.id, path, nextVal);
        renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-asave]")!.addEventListener("click", () => void commit());
    inp.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit();
      }
    });
    requestAnimationFrame(() => {
      inp.focus();
      inp.select();
    });
  };

  const openQuickOperandPrompt = (
    targetBlockId: string,
    op: "add" | "sub" | "mul" | "div" | "pow",
    sym: string,
    clientX: number,
    clientY: number,
  ) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(clientX - 110, 12, window.innerWidth - 310)}px`;
    pop.style.top = `${clamp(clientY - 24, 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <span style="font:700 15px var(--font-mono);color:var(--vector-cyan-dark)">${sym}</span>
      <div class="math-input-wrap" style="width:150px">
        <math-field inputmode="none" placeholder="5"></math-field>
      </div>
      <button class="btn-primary" data-ok="1" type="button">Gabung</button>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const qmf = pop.querySelector("math-field") as MathfieldElement;
    qmf.mathVirtualKeyboardPolicy = "manual";

    const commit = async () => {
      const val = (qmf.value ?? "").trim();
      closeOverlay();
      if (!val) return;
      const tempId = `tmp_${Date.now()}`;
      await upsertBoardBlock({
        id: tempId,
        x: 0,
        y: 0,
        label: null,
        expression: val,
        history_trail: [],
        on_board: false,
        is_answer: false,
      });
      try {
        const merged = await mergeBoardBlocks(tempId, targetBlockId, op);
        renderBoard(merged);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ok]")!.addEventListener("click", () => void commit());
    qmf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit();
      }
    });
    requestAnimationFrame(() => qmf.focus());
  };

  const isEquationLikeBlock = (blockId: string): boolean => {
    const b = latestSnapshot?.blocks.find((item) => item.id === blockId);
    if (!b) return false;
    const ev = latestSnapshot?.evaluations[blockId];
    return Boolean(ev?.is_system || (b.expression.includes("=") && !b.expression.includes("\\sum") && !b.expression.includes("\\prod")));
  };

  const flashMergedCard = (targetId: string) => {
    const mergedEl = spatialLayer.querySelector<HTMLElement>(
      `.board-card[data-id="${CSS.escape(targetId)}"]`,
    );
    if (!mergedEl) return;
    mergedEl.classList.remove("is-just-merged");
    void mergedEl.offsetWidth;
    mergedEl.classList.add("is-just-merged");
    window.setTimeout(() => mergedEl.classList.remove("is-just-merged"), 550);
  };

  const showMergeOperatorPicker = (
    sourceId: string,
    targetId: string,
    clientX: number,
    clientY: number,
  ) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "merge-popover";
    pop.style.left = `${clamp(clientX - 140, 12, Math.max(12, window.innerWidth - 310))}px`;
    pop.style.top = `${clamp(clientY - 50, 62, Math.max(62, window.innerHeight - 230))}px`;

    const canSystem = isEquationLikeBlock(sourceId) && isEquationLikeBlock(targetId);
    const srcEv = latestSnapshot?.evaluations[sourceId];
    const tgtEv = latestSnapshot?.evaluations[targetId];
    const bothMatrix = Boolean(srcEv?.is_matrix && tgtEv?.is_matrix);

    const getLatexFor = (id: string) => {
      const ev = latestSnapshot?.evaluations[id];
      const blk = latestSnapshot?.blocks.find((b) => b.id === id);
      return ev?.expr_latex || blk?.expression || "";
    };

    // Order state: `swapped = false` means `target ○ source` (merged onto targetId);
    // `swapped = true` means `source ○ target` (swaps left & right operands!).
    let swapped = false;
    type MergeOpKey = "add" | "sub" | "mul" | "div" | "pow" | "eq";
    let previewOp: MergeOpKey = "add";

    const allOps: { op: MergeOpKey; sym: string; label: string }[] = bothMatrix
      ? [
          { op: "add", sym: "+", label: "Tambah matriks" },
          { op: "sub", sym: "−", label: "Kurang matriks" },
          { op: "mul", sym: "×", label: "Kali matriks" },
        ]
      : [
          { op: "add", sym: "+", label: "Tambah" },
          { op: "sub", sym: "−", label: "Kurang" },
          { op: "mul", sym: "×", label: "Kali" },
          { op: "div", sym: "÷", label: "Bagi" },
          { op: "pow", sym: "^", label: "Pangkat" },
          { op: "eq", sym: "=", label: "Jadikan persamaan" },
        ];

    const buildPreviewLatex = (op: MergeOpKey): string => {
      const leftTex = getLatexFor(swapped ? sourceId : targetId);
      const rightTex = getLatexFor(swapped ? targetId : sourceId);
      switch (op) {
        case "add":
          return `${leftTex} + ${rightTex}`;
        case "sub":
          return `${leftTex} - ${rightTex}`;
        case "mul":
          return `\\left(${leftTex}\\right) \\cdot \\left(${rightTex}\\right)`;
        case "div":
          return `\\frac{${leftTex}}{${rightTex}}`;
        case "pow":
          return `\\left(${leftTex}\\right)^{${rightTex}}`;
        case "eq":
          return `${leftTex} = ${rightTex}`;
      }
    };

    if (canSystem) {
      const sysTex = `\\begin{cases} ${getLatexFor(targetId)} \\\\ ${getLatexFor(sourceId)} \\end{cases}`;
      pop.innerHTML = `
        <div class="merge-popover-title">Gabung dua persamaan</div>
        <div class="merge-preview-box">${renderKatexHtml(sysTex)}</div>
        <button class="btn-primary" data-sys="1" type="button" style="width:100%">Gabung jadi sistem (SPLDV / SPLTV)</button>
        <button class="btn-subtle" data-cancel="1" type="button" style="width:100%">Batal</button>
      `;
    } else {
      pop.innerHTML = `
        <div class="merge-popover-head">
          <span class="merge-popover-title">${bothMatrix ? "Gabung dua matriks" : "Gabungkan kartu"}</span>
          <button class="merge-swap-btn" data-swap="1" type="button" title="Tukar urutan kiri dan kanan">⇄ Tukar</button>
        </div>
        <div class="merge-preview-box" data-merge-preview>${renderKatexHtml(buildPreviewLatex(previewOp))}</div>
        <div class="merge-op-row">
          ${allOps
            .map(
              (o) =>
                `<button class="merge-op-btn ${o.op === "eq" ? "is-eq" : ""} ${o.op === previewOp ? "is-preview" : ""}" data-op="${o.op}" data-tip="${o.label}" aria-label="${o.label}" type="button">${o.sym}</button>`,
            )
            .join("")}
        </div>
        <button class="btn-subtle" data-cancel="1" type="button" style="width:100%">Batal</button>
      `;
    }

    const previewEl = pop.querySelector<HTMLElement>("[data-merge-preview]");
    const updatePreview = (op: MergeOpKey) => {
      previewOp = op;
      if (previewEl) {
        previewEl.innerHTML = renderKatexHtml(buildPreviewLatex(op));
      }
      pop.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((b) => {
        b.classList.toggle("is-preview", b.dataset.op === op);
      });
    };

    pop.querySelector("[data-swap]")?.addEventListener("click", (se) => {
      se.stopPropagation();
      swapped = !swapped;
      updatePreview(previewOp);
    });

    pop.querySelector("[data-sys]")?.addEventListener("click", async () => {
      closeOverlay();
      try {
        renderBoard(await mergeBoardSystem(sourceId, targetId));
        flashMergedCard(targetId);
        showToast("Sistem persamaan digabung");
      } catch (err) {
        const msg = String(err);
        boardErrEl.textContent = msg;
        showToast(msg);
      }
    });

    pop.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((btn) => {
      const op = btn.dataset.op as MergeOpKey;
      btn.addEventListener("pointerenter", () => updatePreview(op));
      btn.addEventListener("focus", () => updatePreview(op));
      btn.addEventListener("click", async () => {
        closeOverlay();
        const effSource = swapped ? targetId : sourceId;
        const effTarget = swapped ? sourceId : targetId;
        try {
          const next = await mergeBoardBlocks(effSource, effTarget, op);
          renderBoard(next);
          canvas.scheduleViewportSync();
          flashMergedCard(effTarget);
          showToast(op === "eq" ? "Digabung jadi persamaan" : "Kartu digabung");
        } catch (err) {
          const msg = String(err);
          boardErrEl.textContent = msg;
          showToast(msg);
        }
      });
    });

    pop.querySelector("[data-cancel]")?.addEventListener("click", closeOverlay);
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    document.body.appendChild(pop);
    // Clamp using actual rendered dimensions so merge popover never clips off-screen!
    const pRect = pop.getBoundingClientRect();
    pop.style.left = `${Math.round(clamp(clientX - pRect.width * 0.5, 12, Math.max(12, window.innerWidth - pRect.width - 12)))}px`;
    pop.style.top = `${Math.round(clamp(clientY - 30, 58, Math.max(58, window.innerHeight - pRect.height - 12)))}px`;
    activeOverlay = pop;
  };

  // Interactive 4-Tab Draggable Keypad bindings (Tap-to-Type OR Drag-to-Board / Card / Sub-Term!).
  keypadSidebar.querySelectorAll<HTMLButtonElement>(".pad-key").forEach((key) => {
    key.addEventListener("pointerdown", (pe) => {
      if (pe.button === 2) return;
      pe.stopPropagation();
      closeOverlay();

      const action = key.dataset.action;
      if (action) {
        if (mf) {
          if (action === "backspace") {
            mf.executeCommand("deleteBackward");
          } else if (action === "clear") {
            mf.setValue("");
          }
          mf.focus();
        }
        return;
      }

      const seed = key.dataset.seed;
      const tapVal = key.dataset.tap;
      const op = key.dataset.op as "add" | "sub" | "mul" | "div" | "pow" | undefined;
      const tf = key.dataset.tf as CardTransformKind | undefined;
      const matop = key.dataset.matop as "det" | "inv" | "transpose" | undefined;
      const sym = key.dataset.sym ?? key.textContent ?? "";
      const startX = pe.clientX;
      const startY = pe.clientY;
      let ghost: HTMLDivElement | null = null;
      let hoverCard: HTMLElement | null = null;
      let hoverSub: { cardId: string; path: string; label: string; el: HTMLElement } | null = null;

      const dragThreshold = pe.pointerType === "touch" ? 14 : 6;
      const onMove = (me: PointerEvent) => {
        if (!ghost && Math.hypot(me.clientX - startX, me.clientY - startY) > dragThreshold) {
          ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.textContent = tf || matop ? `Terapkan ${sym}` : sym;
          document.body.appendChild(ghost);
          if (tf) {
            spatialLayer.classList.add("dragging-transform");
          }
          if (isAutoHide) {
            setPeekOpen(false);
          }
        }
        if (!ghost) return;
        ghost.style.left = `${me.clientX}px`;
        ghost.style.top = `${me.clientY}px`;

        if (tf) {
          const subHit = findOverlappingSubterm(me.clientX, me.clientY);
          if (subHit) {
            hoverSub = subHit;
            hoverCard = null;
            clearMergeHighlights();
            subHit.el.classList.add("subterm-hot");
            ghost.textContent = `${sym} pada ${subHit.label}`;
            return;
          }
          hoverSub = null;
          ghost.textContent = `Terapkan ${sym}`;
        }

        const hit = findOverlappingBoardCard(me.clientX, me.clientY, "__pad__");
        if (hit !== hoverCard) {
          hoverCard = hit;
          if (hit) {
            const label =
              tf || matop
                ? `Terapkan ${sym}`
                : op
                  ? `Gabung ${sym}`
                  : `Gabung ${sym}`;
            setMergeHighlight(hit, label);
          } else {
            clearMergeHighlights();
          }
        }
      };

      const onUp = async (ue: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        spatialLayer.classList.remove("dragging-transform");
        clearMergeHighlights();

        const wasDrag = ghost !== null;
        if (ghost) ghost.remove();

        // Tap (no drag): insert cleanly into the composer input!
        if (!wasDrag) {
          if (mf) {
            if (tapVal) {
              mf.insert(tapVal);
            } else if (seed) {
              mf.insert(seed);
            } else if (matop) {
              mf.insert(`${matop}(#0)`);
            } else if (op) {
              const map = { add: "+", sub: "-", mul: "\\cdot ", div: "/", pow: "^" };
              mf.insert(map[op]);
            } else if (tf === "sqrt") {
              mf.insert("\\sqrt{#0}");
            } else if (tf === "square") {
              mf.insert("^2");
            } else if (tf === "cube") {
              mf.insert("^3");
            } else if (tf === "abs") {
              mf.insert("\\left|#0\\right|");
            } else if (tf === "reciprocal") {
              mf.insert("\\frac{1}{#0}");
            } else if (tf === "negate") {
              mf.insert("-");
            } else if (tf) {
              mf.insert(`${tf}(#0)`);
            }
            mf.focus();
          }
          return;
        }

        const stageRect = stage.getBoundingClientRect();
        const insideStage =
          ue.clientX >= stageRect.left &&
          ue.clientX <= stageRect.right &&
          ue.clientY >= stageRect.top &&
          ue.clientY <= stageRect.bottom;

        // 0. Matrix op (`det`, `inv`, `transpose`) dragged onto card or empty board!
        if (matop) {
          if (hoverCard?.dataset.id) {
            try {
              renderBoard(await applyMatrixOp(hoverCard.dataset.id, matop));
              canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const next = await upsertBoardBlock({
              id: `mat_${Date.now()}`,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: `${matop}(\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix})`,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(next);
            canvas.scheduleViewportSync();
          }
          return;
        }

        // 1. Transform / function chip dropped on a specific SUB-TERM or whole card!
        if (tf) {
          if (hoverSub) {
            try {
              const next = await transformBoardBlock(hoverSub.cardId, tf, hoverSub.path);
              renderBoard(next);
              canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (hoverCard?.dataset.id) {
            try {
              const next = await transformBoardBlock(hoverCard.dataset.id, tf);
              renderBoard(next);
              canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const tmplMap: Record<CardTransformKind, string> = {
              sqrt: "sqrt(16)",
              square: "5 ^ 2",
              cube: "2 ^ 3",
              abs: "abs(-5)",
              reciprocal: "1 / 2",
              negate: "-5",
              sin: "sin(x)",
              cos: "cos(x)",
              tan: "tan(x)",
              asin: "asin(0.5)",
              acos: "acos(0.5)",
              atan: "atan(1)",
              ln: "ln(e)",
              log: "log(100)",
              exp: "exp(1)",
            };
            const next = await upsertBoardBlock({
              id: `tf_${Date.now()}`,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: tmplMap[tf],
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(next);
            canvas.scheduleViewportSync();
          }
          return;
        }

        // 2. Binary operator (`+`, `−`, `×`, `÷`, `^`) dragged onto card OR empty board!
        if (op) {
          if (hoverCard?.dataset.id) {
            openQuickOperandPrompt(hoverCard.dataset.id, op, sym, ue.clientX, ue.clientY);
            return;
          }
          if (insideStage) {
            const tmpl: Record<"add" | "sub" | "mul" | "div" | "pow", string> = {
              add: "5 + 5",
              sub: "10 - 3",
              mul: "4 * 3",
              div: "12 / 4",
              pow: "2 ^ 5",
            };
            const next = await upsertBoardBlock({
              id: `op_${Date.now()}`,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: tmpl[op],
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(next);
            canvas.scheduleViewportSync();
          }
          return;
        }

        // 3. Seed chip dragged onto board or card!
        if (seed) {
          if (hoverCard?.dataset.id && !seed.includes("=") && !seed.includes("\\placeholder")) {
            const targetId = hoverCard.dataset.id;
            const newId = `seed_${Date.now()}`;
            const created = await upsertBoardBlock({
              id: newId,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top),
              label: null,
              expression: seed,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(created);
            showMergeOperatorPicker(newId, targetId, ue.clientX, ue.clientY);
            return;
          }

          if (insideStage) {
            const next = await upsertBoardBlock({
              id: `seed_${Date.now()}`,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: seed,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(next);
            canvas.scheduleViewportSync();
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  });

  const openCardContextMenu = async (block: MathBlock, clientX: number, clientY: number) => {
    closeOverlay();
    const [actions, methods] = await Promise.all([
      inspectBlockActions(block.expression),
      listBlockMethods(block.expression).catch(() => []),
    ]);
    const ev = latestSnapshot?.evaluations[block.id];

    const menu = document.createElement("div");
    menu.className = "context-menu ctx-cascading";
    menu.style.left = `${clamp(clientX, 10, Math.max(10, window.innerWidth - 260))}px`;
    menu.style.top = `${clamp(clientY, 58, Math.max(58, window.innerHeight - 240))}px`;

    const addActionTo = (
      container: HTMLElement,
      label: string,
      onClick: () => Promise<void> | void,
      danger = false,
    ) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = danger ? "ctx-item danger" : "ctx-item";
      btn.textContent = label;
      btn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        closeOverlay();
        await onClick();
      });
      container.appendChild(btn);
    };

    const addAction = (
      label: string,
      onClick: () => Promise<void> | void,
      danger = false,
    ) => addActionTo(menu, label, onClick, danger);

    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menu.appendChild(sep);
    };

    const allBranches: HTMLElement[] = [];
    const createBranch = (label: string, badge?: string) => {
      const branch = document.createElement("div");
      branch.className = "ctx-branch";

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "ctx-item ctx-branch-trigger";
      trigger.innerHTML = `<span class="ctx-branch-label">${escapeHtml(label)}${badge ? ` <em class="ctx-branch-count">${escapeHtml(badge)}</em>` : ""}</span><span class="ctx-branch-caret">▸</span>`;

      const sub = document.createElement("div");
      sub.className = "ctx-submenu";

      const positionSubmenu = () => {
        if (window.innerWidth <= 640) {
          sub.classList.remove("flip-left");
          sub.style.top = "";
          return;
        }
        const mRect = menu.getBoundingClientRect();
        const tRect = trigger.getBoundingClientRect();
        const sRect = sub.getBoundingClientRect();
        const subW = Math.max(sRect.width || sub.offsetWidth || 260, 220);
        const fitsRight = mRect.right + subW + 12 <= window.innerWidth;
        sub.classList.toggle("flip-left", !fitsRight);

        // `.ctx-submenu` is positioned relative to `.ctx-branch` (whose top is `tRect.top`):
        // align flush at `-4px`, shifting upward when near the bottom of the screen!
        const subH = Math.min(sRect.height || sub.scrollHeight || 220, window.innerHeight - 76);
        const minTop = 58 - tRect.top;
        const maxTop = window.innerHeight - tRect.top - subH - 12;
        const idealTop = maxTop < -4 ? Math.max(minTop, maxTop) : -4;
        sub.style.top = `${Math.round(idealTop)}px`;
      };

      const openThisBranch = () => {
        for (const other of allBranches) {
          if (other !== branch) other.classList.remove("is-open");
        }
        branch.classList.add("is-open");
        positionSubmenu();
      };

      branch.addEventListener("pointerenter", (pe) => {
        if (pe.pointerType !== "touch" && window.innerWidth > 640) {
          openThisBranch();
        }
      });
      trigger.addEventListener("click", (ce) => {
        ce.stopPropagation();
        if (branch.classList.contains("is-open")) {
          branch.classList.remove("is-open");
        } else {
          openThisBranch();
        }
      });

      branch.appendChild(trigger);
      branch.appendChild(sub);
      menu.appendChild(branch);
      allBranches.push(branch);
      return sub;
    };

    // 1. Primary quick actions (stay right at the top level)
    addAction("Ubah isi", () => {
      const cardEl = spatialLayer.querySelector<HTMLElement>(
        `.board-card[data-id="${CSS.escape(block.id)}"]`,
      );
      const rect = cardEl
        ? cardEl.getBoundingClientRect()
        : new DOMRect(clientX, clientY, 200, 80);
      openInlineCardEditor(block, rect);
    });

    if (!block.is_answer && ev?.ok && ev.status !== "multi_var" && ev.status !== "function_x") {
      addAction("Tampilkan jawaban", async () => {
        try {
          const next = await generateAnswerBlock(block.id, `ans_${Date.now()}`);
          renderBoard(next);
          canvas.scheduleViewportSync();
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    // 2. Cascading branch: Pilih cara hitung (methods)
    if (methods.length > 0 && !block.is_answer) {
      const methodsSub = createBranch("Cara hitung", `${methods.length}`);
      for (const m of methods) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctx-item ctx-method";
        btn.innerHTML = `<span>${escapeHtml(m.title)}</span><span class="ctx-sub">${escapeHtml(m.subtitle)}</span>`;
        btn.addEventListener("click", async (ce) => {
          ce.stopPropagation();
          closeOverlay();
          try {
            const out = await generateBlockSteps(block.expression, m.id);
            const sameSourceCount = floatingSteps.filter(
              (s) => s.sourceBlockId === block.id,
            ).length;
            let bodyHtml = "";
            let title = out.method_title;
            let summaryText = "";
            let fullStepsText = "";
            let playerSteps = 0;
            let playerCaptions: string[] | undefined;

            if (out.kind === "porogapit") {
              title = `${out.method_title} = ${out.formatted_quotient}`;
              summaryText = out.formatted_quotient;
              fullStepsText = `${block.expression} = ${out.formatted_quotient}`;
              playerCaptions = porogapitStepCaptions(out.trace);
              playerSteps = playerCaptions.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame">${renderPorogapitSvg(out.trace, out.formatted_quotient)}</div>`,
                true,
              );
            } else if (out.kind === "column_mul") {
              title = `${out.method_title} = ${out.trace.final_product}`;
              summaryText = out.trace.final_product;
              fullStepsText = `${block.expression} = ${out.trace.final_product}`;
              playerCaptions = columnMulStepCaptions(out.trace);
              playerSteps = playerCaptions.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame">${renderColumnMulSvg(out.trace)}</div>`,
                true,
              );
            } else if (out.kind === "trig_visual") {
              title = out.method_title;
              summaryText = out.result_display;
              const rows = out.steps
                .map(
                  (st) => `
                  <div class="step-row">
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              const stepsHtml = `<div class="steps-list">${rows}</div>`;
              bodyHtml = renderTrigUnitCircleMarkup(
                out.angle_deg,
                out.func_name,
                out.explanation,
                stepsHtml,
              );
              fullStepsText = [
                `${out.method_title} = ${out.result_display}`,
                out.explanation,
                ...out.steps.map((st, i) => `${i + 1}. ${st.description}`),
              ].join("\n");
            } else if (out.kind === "integral_visual") {
              const stageHtml = renderIntegralVisualStage(out.visual, renderKatexHtml);
              const rows = out.steps
                .map(
                  (st, idx) => `
                  <div class="step-row" data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}">
                    ${stepActionBadgeHtml(st.kind)}
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              playerSteps = out.steps.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}<div class="steps-list">${rows}</div>`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "inequality_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderInequalityVisualStage(
                out.visual,
                playerSteps,
                renderKatexHtml,
              );
              const rows = out.steps
                .map(
                  (st, idx) => `
                  <div class="step-row" data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}">
                    ${stepActionBadgeHtml(st.kind)}
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}<div class="steps-list">${rows}</div>`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "matrix_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderMatrixVisualStage(out.visual, renderKatexHtml);
              const rows = out.steps
                .map(
                  (st, idx) => `
                  <div class="step-row" data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}">
                    ${stepActionBadgeHtml(st.kind)}
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}<div class="steps-list">${rows}</div>`,
                false,
              );
              summaryText = out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "algebra_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderAlgebraVisualStage(out.visual, renderKatexHtml);
              const rows = out.steps
                .map(
                  (st, idx) => `
                  <div class="step-row" data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}">
                    ${stepActionBadgeHtml(st.kind)}
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}<div class="steps-list">${rows}</div>`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else {
              const rows = out.steps
                .map(
                  (st, idx) => `
                  <div class="step-row" data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}">
                    ${stepActionBadgeHtml(st.kind)}
                    <span class="step-desc">${escapeHtml(st.description)}</span>
                    <div>${renderKatexHtml(st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`)}</div>
                  </div>`,
                )
                .join("");
              const hasConclude =
                out.steps.length > 0 && out.steps[out.steps.length - 1].kind === "Conclude";
              const footerRow = hasConclude
                ? ""
                : `<div class="step-row" data-step-idx="${out.steps.length}" data-step-kind="Conclude"><span class="step-desc">Hasil akhir</span><div>${renderKatexHtml(out.summary_latex)}</div></div>`;
              playerSteps = out.steps.length + (hasConclude ? 0 : 1);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="steps-list">${rows}${footerRow}</div>`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            }

            const narrowMobile = window.innerWidth <= 720;
            const stepX = narrowMobile
              ? canvas.screenToWorldX(10)
              : block.x + 4.4 + sameSourceCount * 0.6;
            const stepY = narrowMobile
              ? canvas.screenToWorldY(56 + sameSourceCount * 24)
              : block.y - sameSourceCount * 1.1;

            floatingSteps.push({
              id: `step_${Date.now()}`,
              sourceBlockId: block.id,
              title,
              x: stepX,
              y: stepY,
              bodyHtml,
              summaryText,
              fullStepsText,
              playerSteps,
              playerCaptions,
            });
            renderFloatingSteps();
          } catch (err) {
            boardErrEl.textContent = String(err);
          }
        });
        methodsSub.appendChild(btn);
      }
    }

    // 3. Cascading branch: Operasi matriks langsung (if matrix card)
    if (ev?.is_matrix) {
      const matSub = createBranch("Operasi matriks");
      addActionTo(matSub, "Determinan", async () => {
        try {
          renderBoard(await applyMatrixOp(block.id, "det"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addActionTo(matSub, "Transpose", async () => {
        try {
          renderBoard(await applyMatrixOp(block.id, "transpose"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addActionTo(matSub, "Invers matriks", async () => {
        try {
          renderBoard(await applyMatrixOp(block.id, "inv"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    // 4. Cascading branch: Salin & kelola
    const copySub = createBranch("Salin & kelola");
    addActionTo(copySub, "Salin isi kartu", () =>
      copyTextToClipboard(block.expression, "Isi kartu disalin"),
    );
    if (!block.is_answer && ev?.ok && ev.display) {
      addActionTo(copySub, "Salin jawaban", () =>
        copyTextToClipboard(ev.display, "Jawaban disalin"),
      );
    }
    addActionTo(copySub, "Duplikat kartu", async () => {
      try {
        const next = await upsertBoardBlock({
          id: `dup_${Date.now()}`,
          x: block.x + 1.1,
          y: block.y - 0.9,
          label: null,
          expression: block.expression,
          history_trail: [],
          on_board: true,
          is_answer: block.is_answer ?? false,
        });
        renderBoard(next);
        canvas.scheduleViewportSync();
        showToast("Kartu diduplikat");
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    });
    if (actions.can_split) {
      addActionTo(copySub, "Pecah kartu", async () => {
        try {
          const next = await splitBoardBlock(block.id, `spl_${Date.now()}`);
          renderBoard(next);
          canvas.scheduleViewportSync();
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    if (actions.has_x_var) {
      addAction("Gambar di grafik", () => {
        const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
        curves.push({
          id: `c_${Date.now()}`,
          expression: block.expression,
          color,
          visible: true,
        });
        renderCurvesList();
        switchModeTab("graph");
      });
    }

    addSep();
    addAction(
      "Hapus",
      async () => {
        renderBoard(await removeBoardBlock(block.id));
        canvas.scheduleViewportSync();
      },
      true,
    );

    menu.addEventListener("click", (ce) => ce.stopPropagation());
    document.body.appendChild(menu);
    // Measure actual rendered height/width so the menu NEVER clips off the bottom or right edge!
    const mRect = menu.getBoundingClientRect();
    const safeX = clamp(clientX, 10, Math.max(10, window.innerWidth - mRect.width - 12));
    const safeY = clamp(clientY, 58, Math.max(58, window.innerHeight - mRect.height - 12));
    menu.style.left = `${Math.round(safeX)}px`;
    menu.style.top = `${Math.round(safeY)}px`;
    activeOverlay = menu;
  };

  // Right-click on empty board background -> Quick Add card right at cursor!
  stage.addEventListener("contextmenu", (e) => {
    const target = e.target as HTMLElement;
    if (
      target.closest(".board-card") ||
      target.closest(".step-float-card") ||
      target.closest(".toolbar-drawer")
    ) {
      return;
    }
    e.preventDefault();
    closeOverlay();

    const stageRect = stage.getBoundingClientRect();
    const dropWorldX = canvas.screenToWorldX(e.clientX - stageRect.left - 80);
    const dropWorldY = canvas.screenToWorldY(e.clientY - stageRect.top - 30);

    const menu = document.createElement("div");
    menu.className = "context-menu";
    menu.style.left = `${clamp(e.clientX, 10, window.innerWidth - 240)}px`;
    menu.style.top = `${clamp(e.clientY, 60, window.innerHeight - 180)}px`;

    const addItem = (label: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ctx-item";
      b.textContent = label;
      b.addEventListener("click", () => {
        closeOverlay();
        fn();
      });
      menu.appendChild(b);
    };

    addItem("Buat kartu di sini", () => {
      const pop = document.createElement("div");
      pop.className = "quick-add-pop";
      pop.style.left = `${clamp(e.clientX - 130, 12, window.innerWidth - 340)}px`;
      pop.style.top = `${clamp(e.clientY - 24, 62, window.innerHeight - 86)}px`;
      pop.innerHTML = `
        <div class="math-input-wrap" style="width:200px">
          <math-field inputmode="none" placeholder="10 + b = 30"></math-field>
        </div>
        <button class="btn-subtle" data-qkbd="1" type="button" title="Buka simbol">∑</button>
        <button class="btn-primary" data-qadd="1" type="button">Taruh</button>
      `;
      document.body.appendChild(pop);
      activeOverlay = pop;

      const qmf = pop.querySelector("math-field") as MathfieldElement;
      qmf.mathVirtualKeyboardPolicy = "manual";

      const submit = async () => {
        const expr = (qmf.value ?? "").trim();
        closeOverlay();
        if (!expr) return;
        const next = await upsertBoardBlock({
          id: `blk_${Date.now()}`,
          x: dropWorldX,
          y: dropWorldY,
          label: null,
          expression: expr,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        renderBoard(next);
      };

      pop.querySelector("[data-qkbd]")!.addEventListener("click", () => {
        qmf.focus();
        window.mathVirtualKeyboard?.show();
      });
      pop.querySelector("[data-qadd]")!.addEventListener("click", () => void submit());
      qmf.addEventListener("keydown", (ke) => {
        if (ke.key === "Enter") {
          ke.preventDefault();
          void submit();
        }
      });
      requestAnimationFrame(() => qmf.focus());
    });

    addItem("Tempel di sini", () => {
      void (async () => {
        const text = await readTextFromClipboard();
        if (!text) {
          showToast("Clipboard kosong (atau gunakan Ctrl+V)");
          return;
        }
        if (text.length > 500) {
          showToast("Teks terlalu panjang untuk satu kartu");
          return;
        }
        const next = await upsertBoardBlock({
          id: `pst_${Date.now()}`,
          x: dropWorldX,
          y: dropWorldY,
          label: null,
          expression: text,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        renderBoard(next);
        canvas.scheduleViewportSync();
        showToast("Ditempel di papan");
      })();
    });

    addItem(boardBg === "grid" ? "Latar polos" : "Latar grid", () => {
      btnBoardBg.click();
    });
    addItem("Kembali ke tengah", () => canvas.resetView());

    if (floatingSteps.length > 0) {
      const sep1 = document.createElement("div");
      sep1.className = "ctx-sep";
      menu.appendChild(sep1);
      addItem(`Tutup semua langkah (${floatingSteps.length})`, () => {
        floatingSteps.length = 0;
        renderFloatingSteps();
        showToast("Semua jendela langkah ditutup");
      });
    }

    if ((latestSnapshot?.blocks.length ?? 0) > 0 || floatingSteps.length > 0) {
      const sep2 = document.createElement("div");
      sep2.className = "ctx-sep";
      menu.appendChild(sep2);

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "ctx-item danger";
      clearBtn.textContent = "Bersihkan papan";
      let armed = false;
      clearBtn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        if (!armed) {
          armed = true;
          clearBtn.textContent = "Yakin hapus semua?";
          clearBtn.classList.add("is-armed");
          return;
        }
        closeOverlay();
        await performClearAllBoard();
      });
      menu.appendChild(clearBtn);
    }

    menu.addEventListener("click", (ce) => ce.stopPropagation());
    document.body.appendChild(menu);
    const bgRect = menu.getBoundingClientRect();
    menu.style.left = `${Math.round(clamp(e.clientX, 10, Math.max(10, window.innerWidth - bgRect.width - 12)))}px`;
    menu.style.top = `${Math.round(clamp(e.clientY, 58, Math.max(58, window.innerHeight - bgRect.height - 12)))}px`;
    activeOverlay = menu;
  });

  const performClearAllBoard = async () => {
    try {
      floatingSteps.length = 0;
      renderFloatingSteps();
      const next = await clearBoard();
      renderBoard(next);
      canvas.scheduleViewportSync();
      showToast("Papan dibersihkan — klik Undo jika ingin kembalikan");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  // Wire bulk actions inside the Kartu drawer (`Tutup semua langkah` + 2-click `Bersihkan papan`).
  document.getElementById("btn-close-all-steps")?.addEventListener("click", () => {
    if (floatingSteps.length === 0) {
      showToast("Tidak ada jendela langkah yang terbuka");
      return;
    }
    floatingSteps.length = 0;
    renderFloatingSteps();
    showToast("Semua jendela langkah ditutup");
  });

  const btnClearAllDrawer = document.getElementById("btn-clear-all-cards") as HTMLButtonElement | null;
  let drawerClearArmed = false;
  let drawerClearTimer: number | null = null;
  btnClearAllDrawer?.addEventListener("click", async () => {
    if (!drawerClearArmed) {
      drawerClearArmed = true;
      btnClearAllDrawer.textContent = "Yakin hapus semua?";
      btnClearAllDrawer.classList.add("is-armed");
      if (drawerClearTimer !== null) window.clearTimeout(drawerClearTimer);
      drawerClearTimer = window.setTimeout(() => {
        drawerClearArmed = false;
        btnClearAllDrawer.textContent = "Bersihkan papan";
        btnClearAllDrawer.classList.remove("is-armed");
      }, 3200);
      return;
    }
    drawerClearArmed = false;
    if (drawerClearTimer !== null) {
      window.clearTimeout(drawerClearTimer);
      drawerClearTimer = null;
    }
    btnClearAllDrawer.textContent = "Bersihkan papan";
    btnClearAllDrawer.classList.remove("is-armed");
    toggleDrawer("none");
    await performClearAllBoard();
  });

  let stepFsBackdrop: HTMLElement | null = null;
  const syncStepFullscreenBackdrop = () => {
    const hasFs = floatingSteps.some((s) => s.fullscreen);
    if (hasFs && !stepFsBackdrop) {
      stepFsBackdrop = document.createElement("div");
      stepFsBackdrop.className = "step-fs-backdrop";
      stepFsBackdrop.addEventListener("click", () => {
        for (const item of floatingSteps) {
          item.fullscreen = false;
        }
        renderFloatingSteps();
      });
      document.body.appendChild(stepFsBackdrop);
    } else if (!hasFs && stepFsBackdrop) {
      stepFsBackdrop.remove();
      stepFsBackdrop = null;
    }
  };

  const applyStepFullscreenState = (el: HTMLElement, st: FloatingStepCard, z: number) => {
    const isFs = Boolean(st.fullscreen);
    el.classList.toggle("is-fullscreen", isFs);
    const fsBtn = el.querySelector<HTMLButtonElement>("[data-step-fs]");
    if (fsBtn) {
      fsBtn.textContent = isFs ? "⤡ Kecil" : "⤢ Penuh";
      fsBtn.setAttribute("title", isFs ? "Kembalikan ukuran normal" : "Perbesar layar penuh");
    }
    if (isFs) {
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
      (el.style as CSSStyleDeclaration & { zoom: string }).zoom = "1";
      el.style.left = "";
      el.style.top = "";
    } else {
      if (el.parentElement !== spatialLayer) {
        spatialLayer.appendChild(el);
      }
      const savedZ = cardZMap.get(st.id);
      if (savedZ !== undefined) {
        el.style.zIndex = String(savedZ);
      }
      const sx = Math.round(canvas.worldToScreenX(st.x));
      const sy = Math.round(canvas.worldToScreenY(st.y));
      positionWorldCard(el, sx, sy, z);
    }
  };

  const renderFloatingSteps = () => {
    const activeIds = new Set(floatingSteps.map((s) => s.id));
    document.querySelectorAll<HTMLElement>(".step-float-card").forEach((el) => {
      if (!activeIds.has(el.dataset.stepId ?? "")) {
        el.remove();
      }
    });

    const z = getCardZoom();
    for (const st of floatingSteps) {
      const existing = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (existing) {
        applyStepFullscreenState(existing, st, z);
        continue;
      }

      const el = document.createElement("div");
      el.className = "step-float-card";
      el.dataset.stepId = st.id;
      topCardZ += 1;
      cardZMap.set(st.id, topCardZ);
      el.style.zIndex = String(topCardZ);
      const initSx = Math.round(canvas.worldToScreenX(st.x));
      const initSy = Math.round(canvas.worldToScreenY(st.y));
      positionWorldCard(el, initSx, initSy, z);
      el.innerHTML = `
        <div class="step-float-head">
          <span class="step-float-title">${st.title}</span>
          <div class="step-float-actions">
            <button class="btn-subtle step-copy-btn" data-step-copy="1" type="button" title="Salin hasil akhir">Salin</button>
            <button class="btn-subtle step-fs-btn" data-step-fs="1" type="button" title="Perbesar layar penuh">⤢ Penuh</button>
            <button class="card-menu-btn" data-step-close="1" type="button" title="Tutup">×</button>
          </div>
        </div>
        ${st.bodyHtml}
      `;

      el.querySelector("[data-step-copy]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        void copyTextToClipboard(st.summaryText, "Hasil langkah disalin");
      });

      el.querySelector("[data-step-fs]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const nextFs = !st.fullscreen;
        if (nextFs) {
          for (const other of floatingSteps) {
            if (other.id !== st.id) other.fullscreen = false;
          }
        }
        st.fullscreen = nextFs;
        renderFloatingSteps();
      });

      el.querySelector("[data-step-close]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const idx = floatingSteps.findIndex((item) => item.id === st.id);
        if (idx >= 0) floatingSteps.splice(idx, 1);
        renderFloatingSteps();
      });

      el.addEventListener("contextmenu", (ce) => {
        ce.preventDefault();
        ce.stopPropagation();
        closeOverlay();
        const menu = document.createElement("div");
        menu.className = "context-menu";
        menu.style.left = `${clamp(ce.clientX, 10, window.innerWidth - 240)}px`;
        menu.style.top = `${clamp(ce.clientY, 60, window.innerHeight - 160)}px`;
        const addStepItem = (label: string, fn: () => void, danger = false) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = danger ? "ctx-item danger" : "ctx-item";
          b.textContent = label;
          b.addEventListener("click", () => {
            closeOverlay();
            fn();
          });
          menu.appendChild(b);
        };
        addStepItem("Salin hasil akhir", () => {
          void copyTextToClipboard(st.summaryText, "Hasil akhir disalin");
        });
        addStepItem("Salin semua langkah", () => {
          void copyTextToClipboard(st.fullStepsText, "Semua langkah disalin");
        });
        addStepItem(
          "Tutup langkah",
          () => {
            const idx = floatingSteps.findIndex((item) => item.id === st.id);
            if (idx >= 0) floatingSteps.splice(idx, 1);
            renderFloatingSteps();
          },
          true,
        );
        document.body.appendChild(menu);
        activeOverlay = menu;
      });

      let startX = 0;
      let startY = 0;
      let origSx = initSx;
      let origSy = initSy;
      let moving = false;

      el.addEventListener("pointerdown", () => {
        if (!st.fullscreen) {
          bringCardToFront(st.id);
        }
      });

      const headEl = el.querySelector<HTMLElement>(".step-float-head") ?? el;
      headEl.addEventListener("pointerdown", (pe) => {
        if (st.fullscreen) return;
        if ((pe.target as HTMLElement).closest("button")) return;
        pe.stopPropagation();
        bringCardToFront(st.id);
        try {
          headEl.setPointerCapture(pe.pointerId);
        } catch {
          // ignore if capture unsupported
        }
        startX = pe.clientX;
        startY = pe.clientY;
        origSx = Math.round(canvas.worldToScreenX(st.x));
        origSy = Math.round(canvas.worldToScreenY(st.y));
        moving = true;
        el.classList.add("dragging");
      });
      headEl.addEventListener("pointermove", (pe) => {
        if (!moving || st.fullscreen) return;
        const nsx = origSx + (pe.clientX - startX);
        const nsy = origSy + (pe.clientY - startY);
        positionWorldCard(el, nsx, nsy, getCardZoom());
        st.x = canvas.screenToWorldX(nsx);
        st.y = canvas.screenToWorldY(nsy);
      });
      const stopStepDrag = () => {
        moving = false;
        el.classList.remove("dragging");
      };
      headEl.addEventListener("pointerup", stopStepDrag);
      headEl.addEventListener("pointercancel", stopStepDrag);

      spatialLayer.appendChild(el);
      applyStepFullscreenState(el, st, z);
      const trigRoot = el.querySelector<HTMLElement>(".trig-vis-root");
      if (trigRoot) {
        mountTrigUnitCircle(trigRoot);
      }
      mountStepPlayer(el, st);
    }
    syncStepFullscreenBackdrop();
  };

  const renderSpatialCards = (snap: BoardSnapshot) => {
    spatialLayer.querySelectorAll(".board-card").forEach((el) => el.remove());

    for (const block of snap.blocks) {
      if (!block.on_board) continue;
      const ev = snap.evaluations[block.id];
      const card = document.createElement("div");
      card.className = block.is_answer ? "board-card is-answer" : "board-card";
      card.dataset.id = block.id;
      const savedCardZ = cardZMap.get(block.id);
      if (savedCardZ !== undefined) {
        card.style.zIndex = String(savedCardZ);
      }
      const initSx = Math.round(canvas.worldToScreenX(block.x));
      const initSy = Math.round(canvas.worldToScreenY(block.y));
      positionWorldCard(card, initSx, initSy, getCardZoom());

      const trail = block.history_trail ?? [];
      const trailHtml =
        trail.length > 0
          ? `<div class="board-card-trail" title="${escapeHtml(trail.join(" → "))}">↳ ${escapeHtml(trail[trail.length - 1])}</div>`
          : "";

      const exprLatex = !block.is_answer && ev?.interactive_latex ? ev.interactive_latex : ev?.expr_latex || block.expression;
      const useInteractive = !block.is_answer && Boolean(ev?.interactive_latex);
      const subterms = ev?.subterms ?? [];
      const subtermHtml = subterms.length
        ? `<div class="subterm-strip has-subterms">${subterms
            .map(
              (st) =>
                `<span class="subterm-pill" data-path="${st.path}" data-plain="${st.plain.replace(/"/g, "&quot;")}">${renderKatexHtml(st.latex)}</span>`,
            )
            .join("")}</div>`
        : "";

      const resHtml = renderCardStatusFoot(block, ev);

      const badgeLabel = block.is_answer
        ? "hasil"
        : block.label
          ? `var ${block.label}`
          : ev?.is_system
            ? "sistem"
            : ev?.is_matrix
              ? "matriks"
              : ev?.status === "function_x"
                ? "fungsi"
                : /^\s*(y'|dy\/dx|\\frac\{dy\}\{dx\})\s*=/.test(block.expression)
                  ? "ODE"
                  : block.expression.includes("=") && !block.expression.includes("\\sum") && !block.expression.includes("\\prod")
                    ? "persamaan"
                    : "kartu";

      card.innerHTML = `
        <div class="board-card-head">
          <span class="board-card-meta">${badgeLabel}</span>
          <button class="card-menu-btn" type="button" title="Menu kartu">⋮</button>
        </div>
        ${trailHtml}
        <div class="board-card-expr" title="Klik 2× pada angka untuk ganti nilai">${renderKatexHtml(exprLatex, useInteractive)}</div>
        ${subtermHtml}
        <div class="board-card-foot">${resHtml}</div>
      `;

      card.querySelector(".card-menu-btn")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const r = (ce.currentTarget as HTMLElement).getBoundingClientRect();
        void openCardContextMenu(block, r.left, r.bottom + 4);
      });

      card.addEventListener("contextmenu", (ce) => {
        ce.preventDefault();
        ce.stopPropagation();
        void openCardContextMenu(block, ce.clientX, ce.clientY);
      });

      card.querySelector(".board-card-expr")!.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        const atomEl = (de.target as HTMLElement | null)?.closest<HTMLElement>("[data-path]");
        if (!block.is_answer && atomEl?.dataset.path && ev?.atoms) {
          const path = atomEl.dataset.path;
          const currentVal = ev.atoms[path] ?? "";
          openInlineAtomEditor(block, path, currentVal, atomEl.getBoundingClientRect());
          return;
        }
        openInlineCardEditor(block, card.getBoundingClientRect());
      });

      // Drag card in world space + Merge on overlap + Touch long-press.
      // Defer setPointerCapture until actual drag (>5px) so dblclick on [data-path] always fires cleanly!
      let downX = 0;
      let downY = 0;
      let origSx = initSx;
      let origSy = initSy;
      let curSx = initSx;
      let curSy = initSy;
      let isDragging = false;
      let activeDrag = false;
      let activePointerId: number | null = null;
      let longPressTimer: number | null = null;
      let currentTarget: HTMLElement | null = null;

      card.addEventListener("pointerdown", (pe) => {
        if (pe.button === 2) return;
        if ((pe.target as HTMLElement).closest("button")) return;
        pe.stopPropagation();
        closeOverlay();
        bringCardToFront(block.id);

        downX = pe.clientX;
        downY = pe.clientY;
        origSx = Math.round(canvas.worldToScreenX(block.x));
        origSy = Math.round(canvas.worldToScreenY(block.y));
        curSx = origSx;
        curSy = origSy;
        isDragging = false;
        activeDrag = true;
        activePointerId = pe.pointerId;

        if (pe.pointerType === "touch") {
          try {
            card.setPointerCapture(pe.pointerId);
          } catch {
            // Ignore if pointer capture unsupported.
          }
          longPressTimer = window.setTimeout(() => {
            if (!isDragging && activeDrag) {
              activeDrag = false;
              bringCardToFront(block.id, true);
              void openCardContextMenu(block, pe.clientX, pe.clientY);
            }
          }, 450);
        }
      });

      card.addEventListener("pointermove", (pe) => {
        if (!activeDrag) return;
        const dx = pe.clientX - downX;
        const dy = pe.clientY - downY;
        if (!isDragging && Math.hypot(dx, dy) > 5) {
          isDragging = true;
          if (activePointerId !== null) {
            try {
              card.setPointerCapture(activePointerId);
            } catch {
              // Ignore if pointer already released.
            }
          }
          if (longPressTimer !== null) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
          }
          card.classList.add("dragging");
        }
        if (!isDragging) return;

        curSx = origSx + dx;
        curSy = origSy + dy;
        const z = getCardZoom();
        positionWorldCard(card, curSx, curSy, z);

        const stageRect = stage.getBoundingClientRect();
        const draggedBox = {
          left: stageRect.left + curSx,
          top: stageRect.top + curSy,
          right: stageRect.left + curSx + Math.max(card.offsetWidth || 160, 120) * z,
          bottom: stageRect.top + curSy + Math.max(card.offsetHeight || 72, 56) * z,
        };
        const hit = findOverlappingBoardCard(pe.clientX, pe.clientY, block.id, draggedBox);
        if (hit !== currentTarget) {
          currentTarget = hit;
          const badge =
            hit?.dataset.id && isEquationLikeBlock(block.id) && isEquationLikeBlock(hit.dataset.id)
              ? "Lepas → gabung sistem"
              : "Lepas → gabung kartu";
          setMergeHighlight(hit, badge);
        }
      });

      const finishCardDrag = async (pe: PointerEvent) => {
        if (!activeDrag) return;
        activeDrag = false;
        if (longPressTimer !== null) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        card.classList.remove("dragging");

        const targetCard = currentTarget;
        currentTarget = null;
        clearMergeHighlights();

        if (!isDragging) return;

        if (targetCard?.dataset.id) {
          // Restore card cleanly via positionWorldCard (NEVER legacy `translate3d`!)
          positionWorldCard(card, origSx, origSy, getCardZoom());
          showMergeOperatorPicker(block.id, targetCard.dataset.id, pe.clientX, pe.clientY);
          return;
        }

        const worldX = canvas.screenToWorldX(curSx);
        const worldY = canvas.screenToWorldY(curSy);
        const next = await moveBoardBlock(block.id, worldX, worldY, true);
        renderBoard(next);
      };

      card.addEventListener("pointerup", (pe) => void finishCardDrag(pe));
      card.addEventListener("pointercancel", (pe) => void finishCardDrag(pe));

      spatialLayer.appendChild(card);
    }
  };

  const angleBtn = document.getElementById("btn-angle") as HTMLButtonElement;
  let currentAngleUnit: AngleUnit =
    localStorage.getItem("mathra-angle-unit") === "deg" ? "deg" : "rad";

  const syncAngleButton = (unit: AngleUnit) => {
    currentAngleUnit = unit;
    const isDeg = unit === "deg";
    angleBtn.textContent = isDeg ? "DEG" : "RAD";
    angleBtn.classList.toggle("is-on", isDeg);
    angleBtn.setAttribute(
      "title",
      isDeg
        ? "Mode sudut: Derajat (klik untuk ubah ke Radian)"
        : "Mode sudut: Radian (klik untuk ubah ke Derajat)",
    );
  };
  syncAngleButton(currentAngleUnit);

  angleBtn.addEventListener("click", async () => {
    const nextUnit: AngleUnit = currentAngleUnit === "rad" ? "deg" : "rad";
    localStorage.setItem("mathra-angle-unit", nextUnit);
    syncAngleButton(nextUnit);
    renderBoard(await setAngleUnit(nextUnit));
    graphCanvas.setCurves([...curves]);
    showToast(nextUnit === "deg" ? "Mode sudut: Derajat (DEG)" : "Mode sudut: Radian (RAD)");
  });

  // Render floating `Kartu` drawer + Spatial Board cards.
  const renderBoard = (snap: BoardSnapshot) => {
    latestSnapshot = snap;
    if (snap.angle_unit) {
      syncAngleButton(snap.angle_unit);
    }
    btnUndo.disabled = !snap.can_undo;
    btnRedo.disabled = !snap.can_redo;
    boardErrEl.textContent = snap.board_error ?? "";
    btnDrawerCards.textContent = `Kartu (${snap.blocks.length})`;

    cardsDrawerList.innerHTML = "";
    for (const b of snap.blocks) {
      const ev = snap.evaluations[b.id];
      const item = document.createElement("div");
      item.className = "drawer-item";
      const exprLatex = ev?.expr_latex || b.expression;
      const valHtml = renderCardStatusFoot(b, ev);
      item.innerHTML = `
        <div class="drawer-item-top">
          <div style="overflow-x:auto">${b.label ? `<strong style="color:var(--vector-cyan-dark);font-family:var(--font-mono)">${b.label} = </strong>` : ""}${renderKatexHtml(exprLatex)}</div>
          <div style="display:flex;gap:3px">
            <button class="card-menu-btn" data-pin="1" type="button" title="${b.on_board ? "Fokus ke kartu" : "Taruh di papan"}">${b.on_board ? "🎯" : "📌"}</button>
            <button class="card-menu-btn" data-del="1" type="button" title="Hapus">×</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px">${valHtml}</div>
      `;

      const focusOrPlace = async () => {
        if (!b.on_board) {
          const wx = canvas.screenToWorldX(stage.clientWidth * 0.4);
          const wy = canvas.screenToWorldY(stage.clientHeight * 0.35);
          renderBoard(await moveBoardBlock(b.id, wx, wy, true));
        } else {
          canvas.centerOnWorld(b.x, b.y);
        }
        bringCardToFront(b.id, true);
        toggleDrawer("none");
      };

      item.addEventListener("click", (ce) => {
        if ((ce.target as HTMLElement).closest("[data-del]")) return;
        void focusOrPlace();
      });

      item.querySelector("[data-del]")!.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        renderBoard(await removeBoardBlock(b.id));
        canvas.scheduleViewportSync();
      });

      cardsDrawerList.appendChild(item);
    }

    renderSpatialCards(snap);
  };

  document.getElementById("btn-add-block")?.addEventListener("click", async () => {
    const labelInput = document.getElementById("block-label") as HTMLInputElement;
    const expr = (mf?.value ?? "").trim();
    if (!expr) return;
    const label = labelInput.value.trim() || null;
    const countOnBoard = latestSnapshot?.blocks.filter((b) => b.on_board).length ?? 0;
    const baseScreenX = isNarrowScreen()
      ? 18 + (countOnBoard % 2) * 28
      : 56 + (countOnBoard % 3) * 210;
    const baseScreenY = isNarrowScreen()
      ? 68 + (countOnBoard % 5) * 68
      : 76 + Math.floor(countOnBoard / 3) * 130;
    const newId = `blk_${Date.now()}`;
    const next = await upsertBoardBlock({
      id: newId,
      x: canvas.screenToWorldX(baseScreenX),
      y: canvas.screenToWorldY(baseScreenY),
      label,
      expression: expr,
      history_trail: [],
      on_board: true,
      is_answer: false,
    });
    labelInput.value = "";
    if (mf) mf.value = "";
    hideVirtualKeyboard();
    renderBoard(next);
    bringCardToFront(newId);
    canvas.scheduleViewportSync();
    if (isAutoHide) setPeekOpen(false);
  });

  btnUndo.addEventListener("click", async () => {
    renderBoard(await undoBoard());
    canvas.scheduleViewportSync();
  });

  btnRedo.addEventListener("click", async () => {
    renderBoard(await redoBoard());
    canvas.scheduleViewportSync();
  });

  document.getElementById("btn-export")?.addEventListener("click", async () => {
    const json = await exportMathraJson();
    const pasted = window.prompt(
      "Dokumen .mathra (salin untuk simpan, atau tempel JSON untuk muat):",
      json,
    );
    if (pasted && pasted !== json) {
      try {
        renderBoard(await importMathraJson(pasted));
        canvas.scheduleViewportSync();
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    }
  });

  // Formula Catalog + Custom Formulas (offline localStorage + copy/paste to Papan).
  let customFormulas: FormulaItem[] = loadCustomFormulas();
  let activeCatalogCat: FormulaCategory = "dasar";
  let catalogQuery = "";

  const catalogTabsEl = document.getElementById("catalog-tabs")!;
  const catalogListEl = document.getElementById("catalog-list")!;
  const catalogSearchEl = document.getElementById("catalog-search") as HTMLInputElement;
  const customFormEl = document.getElementById("custom-formula-form")!;
  const cfTitleEl = document.getElementById("cf-title") as HTMLInputElement;
  const cfExprEl = document.getElementById("cf-expr") as MathfieldElement;
  cfExprEl.mathVirtualKeyboardPolicy = "manual";

  const placeFormulaOnBoard = async (expr: string) => {
    const countOnBoard = latestSnapshot?.blocks.filter((b) => b.on_board).length ?? 0;
    const baseScreenX = isNarrowScreen()
      ? 18 + (countOnBoard % 2) * 28
      : 64 + (countOnBoard % 3) * 200;
    const baseScreenY = isNarrowScreen()
      ? 68 + (countOnBoard % 5) * 68
      : 82 + Math.floor(countOnBoard / 3) * 126;
    const newCatId = `cat_${Date.now()}`;
    const next = await upsertBoardBlock({
      id: newCatId,
      x: canvas.screenToWorldX(baseScreenX),
      y: canvas.screenToWorldY(baseScreenY),
      label: null,
      expression: expr,
      history_trail: [],
      on_board: true,
      is_answer: false,
    });
    renderBoard(next);
    bringCardToFront(newCatId);
    toggleDrawer("none");
    showToast("Rumus ditaruh di papan");
  };

  const renderCatalog = () => {
    catalogTabsEl.innerHTML = FORMULA_CATEGORIES.map(
      (cat) =>
        `<button class="catalog-tab ${cat.id === activeCatalogCat ? "active" : ""}" data-cat="${cat.id}" type="button">${cat.label}${cat.id === "custom" && customFormulas.length ? ` (${customFormulas.length})` : ""}</button>`,
    ).join("");

    catalogTabsEl.querySelectorAll<HTMLButtonElement>("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        activeCatalogCat = btn.dataset.cat as FormulaCategory;
        renderCatalog();
      });
    });

    const allItems = [...BUILTIN_FORMULAS, ...customFormulas];
    const q = catalogQuery.trim().toLowerCase();
    const filtered = q
      ? allItems.filter(
          (f) =>
            f.title.toLowerCase().includes(q) ||
            f.expression.toLowerCase().includes(q) ||
            (f.note?.toLowerCase().includes(q) ?? false),
        )
      : allItems.filter((f) => f.category === activeCatalogCat);

    catalogListEl.innerHTML = "";
    if (filtered.length === 0) {
      catalogListEl.innerHTML = `<div class="formula-note" style="padding:8px 2px">${activeCatalogCat === "custom" ? "Belum ada rumus buatan sendiri. Klik + Buat untuk menambahkan." : "Rumus tidak ditemukan."}</div>`;
      return;
    }

    for (const item of filtered) {
      const card = document.createElement("div");
      card.className = "formula-item";
      card.innerHTML = `
        <div class="formula-item-head">
          <span class="formula-title">${escapeHtml(item.title)}</span>
          ${item.isCustom ? '<button class="card-menu-btn" data-fdel="1" type="button" title="Hapus">×</button>' : ""}
        </div>
        ${item.note ? `<div class="formula-note">${escapeHtml(item.note)}</div>` : ""}
        <div class="formula-preview">${renderKatexHtml(item.expression)}</div>
        <div class="formula-actions">
          <button class="btn-subtle" data-fcopy="1" type="button" style="min-height:28px;padding:4px 9px">Salin</button>
          <button class="btn-primary" data-fput="1" type="button" style="min-height:28px;padding:4px 10px">Taruh</button>
        </div>
      `;

      card.querySelector("[data-fcopy]")!.addEventListener("click", async () => {
        if (mf) {
          mf.value = item.expression;
        }
        await copyTextToClipboard(
          item.expression,
          "Rumus disalin (klik kanan papan → Tempel di sini)",
        );
      });

      card.querySelector("[data-fput]")!.addEventListener("click", () => {
        void placeFormulaOnBoard(item.expression);
      });

      card.querySelector("[data-fdel]")?.addEventListener("click", () => {
        customFormulas = customFormulas.filter((f) => f.id !== item.id);
        saveCustomFormulas(customFormulas);
        renderCatalog();
      });

      catalogListEl.appendChild(card);
    }
  };

  catalogSearchEl.addEventListener("input", () => {
    catalogQuery = catalogSearchEl.value;
    renderCatalog();
  });

  document.getElementById("btn-toggle-custom-form")?.addEventListener("click", () => {
    const isHidden = customFormEl.style.display === "none";
    customFormEl.style.display = isHidden ? "flex" : "none";
    if (isHidden) {
      cfTitleEl.focus();
    }
  });

  document.getElementById("cf-cancel")?.addEventListener("click", () => {
    customFormEl.style.display = "none";
  });

  document.getElementById("cf-save")?.addEventListener("click", () => {
    const title = cfTitleEl.value.trim();
    const expr = (cfExprEl.value ?? "").trim();
    if (!title || !expr) {
      showToast("Isi nama dan rumus terlebih dahulu");
      return;
    }
    customFormulas.unshift({
      id: `cf_${Date.now()}`,
      title,
      category: "custom",
      expression: expr,
      isCustom: true,
    });
    saveCustomFormulas(customFormulas);
    cfTitleEl.value = "";
    cfExprEl.value = "";
    customFormEl.style.display = "none";
    activeCatalogCat = "custom";
    renderCatalog();
    showToast("Rumus disimpan ke Rumus saya");
  });

  renderCatalog();

  // Paste formula directly onto the board with Ctrl+V when not editing an input!
  document.addEventListener("paste", (pe) => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "MATH-FIELD" ||
        activeEl.isContentEditable)
    ) {
      return;
    }
    const boardActive = document.getElementById("panel-board")?.classList.contains("active");
    if (!boardActive) return;
    const text = pe.clipboardData?.getData("text/plain")?.trim();
    if (!text || text.length > 500) return;
    pe.preventDefault();
    void placeFormulaOnBoard(text);
  });

  // Statistics & Regression handlers.
  const runStats = async () => {
    const raw = (document.getElementById("stats-input") as HTMLTextAreaElement).value;
    const vals = raw
      .split(/[\s,;]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    const errEl = document.getElementById("stats-err")!;
    try {
      const res = await computeStatistics(vals, null);
      errEl.textContent = "";
      const s = res.summary;
      document.getElementById("stats-summary")!.innerHTML = [
        ["Mean", s.mean.toFixed(3)],
        ["Median", s.median.toFixed(3)],
        ["Modus", s.modes.length ? s.modes.join(", ") : "—"],
        ["Q1 / Q3", `${s.q1.toFixed(2)} / ${s.q3.toFixed(2)}`],
        ["IQR", s.iqr.toFixed(2)],
        ["Std Dev (s)", s.sample_std_dev !== null ? s.sample_std_dev.toFixed(3) : "—"],
      ]
        .map(
          ([k, v]) =>
            `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`,
        )
        .join("");
      document.getElementById("boxplot-svg")!.innerHTML = renderBoxPlotSvg(s);
      document.getElementById("hist-svg")!.innerHTML = renderHistogramSvg(res.histogram);
    } catch (e) {
      errEl.textContent = String(e);
    }
  };
  document.getElementById("btn-stats")?.addEventListener("click", () => {
    void runStats();
    void runTTest();
  });

  const runReg = async () => {
    const raw = (document.getElementById("reg-input") as HTMLTextAreaElement).value;
    const deg = Number((document.getElementById("reg-deg") as HTMLSelectElement).value) || 1;
    const pts: [number, number][] = raw
      .split(/\n+/)
      .map((line) => line.split(/[\s,;]+/).map(Number))
      .filter((pair) => pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
      .map((pair) => [pair[0], pair[1]]);
    const errEl = document.getElementById("reg-err")!;
    try {
      const reg = await computeRegression(pts, deg);
      errEl.textContent = "";
      const terms = reg.coefficients
        .map((c, i) =>
          i === 0
            ? c.toFixed(3)
            : `${c >= 0 ? "+" : ""}${c.toFixed(3)}x${i > 1 ? `^${i}` : ""}`,
        )
        .join(" ");
      document.getElementById("reg-eq")!.textContent =
        `y = ${terms}   (R² = ${reg.r_squared.toFixed(4)})`;
      document.getElementById("reg-svg")!.innerHTML = renderScatterRegressionSvg(pts, reg);
    } catch (e) {
      errEl.textContent = String(e);
    }
  };
  document.getElementById("btn-reg")?.addEventListener("click", runReg);

  const runTTest = async () => {
    const raw = (document.getElementById("stats-input") as HTMLTextAreaElement).value;
    const vals = raw
      .split(/[\s,;]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n));
    const mu0 = Number((document.getElementById("ttest-mu0") as HTMLInputElement).value);
    const errEl = document.getElementById("ttest-err")!;
    const outEl = document.getElementById("ttest-res")!;
    try {
      const r = await computeTTest(vals, mu0);
      errEl.textContent = "";
      outEl.innerHTML = [
        ["Statistik t", r.t_stat.toFixed(4)],
        ["Derajat bebas (df)", String(Math.round(r.df))],
        ["Nilai p (2 arah)", r.p_value_two_tailed < 0.0001 ? r.p_value_two_tailed.toExponential(2) : r.p_value_two_tailed.toFixed(4)],
        ["Selang 95%", `[${r.ci95_low.toFixed(2)}, ${r.ci95_high.toFixed(2)}]`],
        ["Keputusan (α=0,05)", r.significant_005 ? "Signifikan" : "Belum signifikan"],
      ]
        .map(
          ([k, v]) =>
            `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`,
        )
        .join("");
    } catch (e) {
      errEl.textContent = String(e);
      outEl.innerHTML = "";
    }
  };
  document.getElementById("btn-ttest")?.addEventListener("click", runTTest);

  // Initial hydration from Rust core (restoring saved DEG/RAD preference).
  const initialSnap =
    currentAngleUnit === "deg" ? await setAngleUnit("deg") : await getBoardSnapshot();
  renderBoard(initialSnap);
  graphCanvas.setCurves([...curves]);
  await Promise.all([runStats(), runReg(), runTTest()]);
}

bootstrap().catch((err) => {
  console.error("Mathra bootstrap failed:", err);
});
