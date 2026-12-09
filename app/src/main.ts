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
  type UnitVisualDto,
  analyzePointsAndVectors,
  applyMatrixOp,
  attachBlockUnit,
  clearBoard,
  computeNormalProb,
  computeRegression,
  computeStatistics,
  computeTTest,
  evaluateUnitVisual,
  exportMathraJson,
  generateAnswerBlock,
  generateBlockSteps,
  getBoardSnapshot,
  getFullscreenState,
  importMathraJson,
  inspectBlockActions,
  isTauriRuntime,
  listBlockMethods,
  listCurveParameters,
  listSavedMathraFiles,
  loadStarterExamples,
  mergeBoardBlocks,
  mergeBoardSystem,
  moveBoardBlock,
  readSavedMathraFile,
  readSystemClipboard,
  redoBoard,
  removeBoardBlock,
  replaceBlockAtom,
  saveMathraFile,
  savePngFile,
  setAngleUnit,
  setFullscreenState,
  splitBoardBlock,
  toggleFullscreen,
  transformBoardBlock,
  undoBoard,
  upsertBoardBlock,
  writeSystemClipboard,
} from "./bridge";
import {
  computeAutoTidyPositions,
  computeBoardBounds,
  computeBranchCurve,
  type WorldRectItem,
} from "./boardLayout";
import {
  BOARD_TINT_PRESETS,
  type BoardTintPreset,
  CARD_SHAPE_LABELS,
  type CardVisualShape,
  classifyCardShape,
  computeBoardPalette,
  computeCardColorStyle,
  computeMethodCardAccent,
} from "./boardTheme";
import {
  type BoardBackgroundStyle,
  type BoardBranchLink,
  type BoardDrawMode,
  type BoardStroke,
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
  SOLID_SPECS,
  type SolidKind,
  type SolidLengthUnit,
  computeSolidMetrics,
  defaultSolidParams,
  drawSolid3D,
  renderSolidNetSvg,
} from "./solid3d";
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
} from "./plane2d";
import {
  DIMENSION_LABELS,
  type UnitDimension,
  convertAllInDimension,
  evaluateMixedUnitExpression,
  fmtUnitNum,
  unitsForDimension,
} from "./units";
import {
  type CategorySlice,
  mountTrigUnitCircle,
  porogapitStepCaptions,
  renderAdvancedLinalgVisual,
  renderAlgebraVisualStage,
  renderBoxPlotSvg,
  renderCategoryBarChartSvg,
  renderCompoundUnitDiagramHtml,
  renderHistogramSvg,
  renderHumanVisualStage,
  renderInequalityVisualStage,
  renderIntegralVisualStage,
  renderMatrixVisualStage,
  renderNormalDistSvg,
  renderPieChartSvg,
  renderPorogapitSvg,
  renderRadixVisualStage,
  renderScatterRegressionSvg,
  renderTDistSvg,
  renderTrigUnitCircleMarkup,
  renderUnitStaircaseSvg,
  studentTCrit,
  unitKeyDisplayLabel,
} from "./svgRenderers";
import {
  type AddSubOp,
  CONCEPT_GRAPH,
  type FracOp,
  ICON_BACK_SVG,
  ICON_BRANCH_SVG,
  ICON_EXPORT_PNG_SVG,
  ICON_PIN_BOARD_SVG,
  buildColumnMulSpotlightSteps,
  buildPrimeFactorTree,
  computeDecOp,
  computeDigitAddSub,
  computeDistFactor,
  computeExpLaws,
  computeFactComb,
  computeFractionOp,
  computeLogLaw,
  computePercentOp,
  computeRadOp,
  computeSengkedan,
  computeSeriesExpand,
  computeSqrtSimplify,
  parseDecOpPayload,
  parseDistFactorPayload,
  parseExpLawPayload,
  parseFactCombPayload,
  parseLogLawPayload,
  parsePercentPayload,
  parseRadOpPayload,
  parseSengkedanPayload,
  parseSeriesPayload,
  renderAddSubSpotlightHtml,
  renderColumnMulSpotlightHtml,
  renderDecOpSpotlightHtml,
  renderDigitCarryBreakdownHtml,
  renderDistFactorSpotlightHtml,
  renderExpLawsSpotlightHtml,
  renderFactCombSpotlightHtml,
  renderFractionSpotlightHtml,
  renderLogLawSpotlightHtml,
  renderPercentSpotlightHtml,
  renderPrimeTreeSpotlightHtml,
  renderRadOpSpotlightHtml,
  renderSengkedanSpotlightHtml,
  renderSeriesSpotlightHtml,
  renderSqrtSpotlightHtml,
} from "./explainer";
import "./styles.css";

type StepOpenMode = "manual" | "auto" | "all";
type StepSpeedKey = "slow" | "normal" | "fast";

interface MathraSettings {
  stepOpenMode: StepOpenMode;
  stepSpeed: StepSpeedKey;
  autoScrollStep: boolean;
  showHints: boolean;
  autoHideBoardTools: boolean;
  boardTint: BoardTintPreset;
  boardCustomHex: string;
  smoothLighting: boolean;
  showBranchLinks: boolean;
}

const DEFAULT_SETTINGS: MathraSettings = {
  stepOpenMode: "manual",
  stepSpeed: "normal",
  autoScrollStep: true,
  showHints: true,
  autoHideBoardTools: false,
  boardTint: "neutral",
  boardCustomHex: "#f472b6",
  smoothLighting: true,
  showBranchLinks: true,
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
      boardTint:
        parsed.boardTint === "neutral" ||
        parsed.boardTint === "sakura" ||
        parsed.boardTint === "sky" ||
        parsed.boardTint === "sage" ||
        parsed.boardTint === "lavender" ||
        parsed.boardTint === "warm" ||
        parsed.boardTint === "custom"
          ? parsed.boardTint
          : DEFAULT_SETTINGS.boardTint,
      boardCustomHex:
        typeof parsed.boardCustomHex === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.boardCustomHex)
          ? parsed.boardCustomHex
          : DEFAULT_SETTINGS.boardCustomHex,
      smoothLighting:
        typeof parsed.smoothLighting === "boolean"
          ? parsed.smoothLighting
          : DEFAULT_SETTINGS.smoothLighting,
      showBranchLinks:
        typeof parsed.showBranchLinks === "boolean"
          ? parsed.showBranchLinks
          : DEFAULT_SETTINGS.showBranchLinks,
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
  linkDetached?: boolean;
  colorTag?: string | null;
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
      grp.classList.toggle("svg-step-done", !showAllMode && idx < activeIdx);
    });

    const carrySpotlightHost = root.querySelector<HTMLElement>("[data-carry-spotlight]");
    if (carrySpotlightHost?.dataset.carryA && carrySpotlightHost.dataset.carryB) {
      carrySpotlightHost.innerHTML = renderColumnMulSpotlightHtml(
        carrySpotlightHost.dataset.carryA,
        carrySpotlightHost.dataset.carryB,
        activeIdx,
        showAllMode,
      );
    }

    const addSubSpotlightHost = root.querySelector<HTMLElement>("[data-addsub-spotlight]");
    if (
      addSubSpotlightHost?.dataset.asA &&
      addSubSpotlightHost.dataset.asB &&
      addSubSpotlightHost.dataset.asOp
    ) {
      addSubSpotlightHost.innerHTML = renderAddSubSpotlightHtml(
        addSubSpotlightHost.dataset.asA,
        addSubSpotlightHost.dataset.asB,
        addSubSpotlightHost.dataset.asOp as AddSubOp,
        activeIdx,
        showAllMode,
      );
    }

    const primeSpotlightHost = root.querySelector<HTMLElement>("[data-prime-spotlight]");
    if (primeSpotlightHost?.dataset.primeN) {
      primeSpotlightHost.innerHTML = renderPrimeTreeSpotlightHtml(
        Number(primeSpotlightHost.dataset.primeN),
        activeIdx,
        showAllMode,
      );
    }

    const fracSpotlightHost = root.querySelector<HTMLElement>("[data-frac-spotlight]");
    if (
      fracSpotlightHost?.dataset.fn1 &&
      fracSpotlightHost.dataset.fd1 &&
      fracSpotlightHost.dataset.fop &&
      fracSpotlightHost.dataset.fn2 &&
      fracSpotlightHost.dataset.fd2
    ) {
      fracSpotlightHost.innerHTML = renderFractionSpotlightHtml(
        Number(fracSpotlightHost.dataset.fn1),
        Number(fracSpotlightHost.dataset.fd1),
        fracSpotlightHost.dataset.fop as FracOp,
        Number(fracSpotlightHost.dataset.fn2),
        Number(fracSpotlightHost.dataset.fd2),
        activeIdx,
        showAllMode,
      );
    }

    const sqrtSpotlightHost = root.querySelector<HTMLElement>("[data-sqrt-spotlight]");
    if (sqrtSpotlightHost?.dataset.sqrtN) {
      sqrtSpotlightHost.innerHTML = renderSqrtSpotlightHtml(
        Number(sqrtSpotlightHost.dataset.sqrtN),
        activeIdx,
        showAllMode,
      );
    }

    const expLawSpotlightHost = root.querySelector<HTMLElement>("[data-explaw-spotlight]");
    if (expLawSpotlightHost?.dataset.explawPayload) {
      const spec = parseExpLawPayload(expLawSpotlightHost.dataset.explawPayload);
      if (spec) {
        expLawSpotlightHost.innerHTML = renderExpLawsSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const radSpotlightHost = root.querySelector<HTMLElement>("[data-rad-spotlight]");
    if (radSpotlightHost?.dataset.radPayload) {
      const spec = parseRadOpPayload(radSpotlightHost.dataset.radPayload);
      if (spec) {
        radSpotlightHost.innerHTML = renderRadOpSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const logSpotlightHost = root.querySelector<HTMLElement>("[data-log-spotlight]");
    if (logSpotlightHost?.dataset.logPayload) {
      const spec = parseLogLawPayload(logSpotlightHost.dataset.logPayload);
      if (spec) {
        logSpotlightHost.innerHTML = renderLogLawSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const decSpotlightHost = root.querySelector<HTMLElement>("[data-dec-spotlight]");
    if (decSpotlightHost?.dataset.decPayload) {
      const spec = parseDecOpPayload(decSpotlightHost.dataset.decPayload);
      if (spec) {
        decSpotlightHost.innerHTML = renderDecOpSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const distSpotlightHost = root.querySelector<HTMLElement>("[data-dist-spotlight]");
    if (distSpotlightHost?.dataset.distPayload) {
      const spec = parseDistFactorPayload(distSpotlightHost.dataset.distPayload);
      if (spec) {
        distSpotlightHost.innerHTML = renderDistFactorSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const factSpotlightHost = root.querySelector<HTMLElement>("[data-fact-spotlight]");
    if (factSpotlightHost?.dataset.factPayload) {
      const spec = parseFactCombPayload(factSpotlightHost.dataset.factPayload);
      if (spec) {
        factSpotlightHost.innerHTML = renderFactCombSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const sengSpotlightHost = root.querySelector<HTMLElement>("[data-sengkedan-spotlight]");
    if (sengSpotlightHost?.dataset.sengkedanPayload) {
      const spec = parseSengkedanPayload(sengSpotlightHost.dataset.sengkedanPayload);
      if (spec) {
        sengSpotlightHost.innerHTML = renderSengkedanSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const pctSpotlightHost = root.querySelector<HTMLElement>("[data-pct-spotlight]");
    if (pctSpotlightHost?.dataset.pctPayload) {
      const spec = parsePercentPayload(pctSpotlightHost.dataset.pctPayload);
      if (spec) {
        pctSpotlightHost.innerHTML = renderPercentSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const seriesSpotlightHost = root.querySelector<HTMLElement>("[data-series-spotlight]");
    if (seriesSpotlightHost?.dataset.seriesPayload) {
      const spec = parseSeriesPayload(seriesSpotlightHost.dataset.seriesPayload);
      if (spec) {
        seriesSpotlightHost.innerHTML = renderSeriesSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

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
    case "note":
      return "";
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
const ICON_INFO = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`;
const ICON_CAMERA = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>`;
const ICON_LINK = `<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;
const ICON_PASTE = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/></svg>`;
const ICON_PANEL_HIDE = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m11 17-5-5 5-5"/><path d="m18 17-5-5 5-5"/></svg>`;
const ICON_PANEL_PIN = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m13 17 5-5-5-5"/><path d="m6 17 5-5-5-5"/></svg>`;
const ICON_FULLSCREEN_ENTER = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;
const ICON_FULLSCREEN_EXIT = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="4 14 10 14 10 20"/><polyline points="20 10 14 10 14 4"/><line x1="14" y1="10" x2="21" y2="3"/><line x1="3" y1="21" x2="10" y2="14"/></svg>`;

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
      </nav>
      <div class="top-actions">
        <button id="btn-undo" class="icon-btn is-icon-only" data-tip="Batalkan (Ctrl+Z)" aria-label="Batalkan" disabled>${ICON_UNDO}</button>
        <button id="btn-redo" class="icon-btn is-icon-only" data-tip="Ulangi (Ctrl+Y)" aria-label="Ulangi" disabled>${ICON_REDO}</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-angle" class="icon-btn" data-tip="Mode sudut: Radian / Derajat" aria-label="Mode sudut">RAD</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-clean-ss" class="icon-btn is-icon-only" data-tip="Mode SS bersih (Shift+F)" aria-label="Mode SS bersih">${ICON_CAMERA}</button>
        <button id="btn-fullscreen" class="icon-btn is-icon-only desktop-only-btn" data-tip="Layar penuh (F11)" aria-label="Layar penuh">${ICON_FULLSCREEN_ENTER}</button>
        <button id="btn-theme" class="icon-btn is-icon-only" data-tip="Ganti tema terang / gelap" aria-label="Ganti tema">${ICON_MOON}</button>
        <button id="btn-export" class="icon-btn is-icon-only" data-tip="Simpan / muat (.mathra)" aria-label="Simpan atau muat">${ICON_SAVE}</button>
        <button id="btn-settings" class="icon-btn is-icon-only" data-tip="Pengaturan" aria-label="Pengaturan">${ICON_GEAR}</button>
        <button id="btn-about" class="icon-btn is-icon-only" data-tip="Tentang Mathra" data-tip-align="right" aria-label="Tentang Mathra">${ICON_INFO}</button>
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
              <button id="btn-paste-quick" class="btn-subtle kpad-head-btn" type="button" data-tip="Tempel rumus dari clipboard" aria-label="Tempel">${ICON_PASTE}<span>Tempel</span></button>
              <button id="btn-kbd" class="btn-subtle kpad-head-btn" type="button" data-tip="Buka simbol tambahan" aria-label="Simbol tambahan">∑</button>
              <button id="btn-autohide" class="btn-subtle kpad-head-btn" type="button" data-tip="Sembunyikan panel (Ctrl+\\)" aria-label="Sembunyikan panel">${ICON_PANEL_HIDE}</button>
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
            <button class="keypad-tab" data-kpad="units" type="button">Satuan</button>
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
              <div class="keypad-grid">
                <button class="pad-key tf" data-tf="sqrt" data-sym="√" type="button" title="Akar kuadrat">√</button>
                <button class="pad-key tf" data-tf="square" data-sym="x²" type="button" title="Kuadrat">x²</button>
                <button class="pad-key tf" data-tf="cube" data-sym="x³" type="button" title="Pangkat tiga">x³</button>
                <button class="pad-key tf" data-tf="percent" data-sym="%" type="button" title="Persen (bagi 100)">%</button>
                <button class="pad-key tf" data-tf="abs" data-sym="|x|" type="button" title="Nilai mutlak">|x|</button>
                <button class="pad-key tf" data-tf="reciprocal" data-sym="1/x" type="button" title="Kebalikan">1/x</button>
                <button class="pad-key tf" data-tf="negate" data-sym="±" type="button" title="Balik tanda">±</button>
                <button class="pad-key mat" data-seed="\\frac{1}{2}" data-tap="\\frac{#0}{#?}" data-sym="a/b" type="button" title="Pecahan">a/b</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Templat cepat</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="y" data-sym="y" type="button" title="Variabel y">y</button>
                <button class="pad-key mat" data-tap=" ; " data-sym=";" type="button" title="Pemisah sistem persamaan (SPLDV)">;</button>
                <button class="pad-key mat" data-seed="\\pi" data-sym="π" type="button" title="Konstanta pi">π</button>
                <button class="pad-key mat" data-seed="e" data-sym="e" type="button" title="Konstanta Euler e">e</button>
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

          <!-- TAB 5: SATUAN UKURAN (TAG EKSPLISIT ANTI-BENTROK mm vs m×m) -->
          <div class="keypad-pane" data-kpane="units">
            <div>
              <div class="keypad-sublabel">Panjang (ketuk / seret ke kartu)</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="mm" data-tap="\\text{mm}" data-sym="mm" type="button" title="Milimeter (tidak bentrok dengan m×m)">mm</button>
                <button class="pad-key unit-key" data-unit="cm" data-tap="\\text{cm}" data-sym="cm" type="button" title="Sentimeter">cm</button>
                <button class="pad-key unit-key" data-unit="dm" data-tap="\\text{dm}" data-sym="dm" type="button" title="Desimeter">dm</button>
                <button class="pad-key unit-key" data-unit="m" data-tap="\\text{m}" data-sym="m" type="button" title="Meter (aman dari variabel m)">m</button>
                <button class="pad-key unit-key" data-unit="dam" data-tap="\\text{dam}" data-sym="dam" type="button">dam</button>
                <button class="pad-key unit-key" data-unit="hm" data-tap="\\text{hm}" data-sym="hm" type="button">hm</button>
                <button class="pad-key unit-key" data-unit="km" data-tap="\\text{km}" data-sym="km" type="button" title="Kilometer">km</button>
                <button class="pad-key op" data-op="add" data-sym="+" type="button">+</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Volume &amp; air</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key unit-key" data-unit="mm3" data-tap="\\text{mm}^3" data-sym="mm³" type="button">mm³</button>
                <button class="pad-key unit-key" data-unit="mL" data-tap="\\text{mL}" data-sym="mL" type="button" title="Mililiter (1 mL = 1 cm³)">mL</button>
                <button class="pad-key unit-key" data-unit="cL" data-tap="\\text{cL}" data-sym="cL" type="button">cL</button>
                <button class="pad-key unit-key" data-unit="dL" data-tap="\\text{dL}" data-sym="dL" type="button">dL</button>
                <button class="pad-key unit-key" data-unit="L" data-tap="\\text{L}" data-sym="L" type="button" title="Liter (1 L = 1 dm³ = 1000 mL)">L</button>
                <button class="pad-key unit-key" data-unit="m3" data-tap="\\text{m}^3" data-sym="m³" type="button" title="Meter kubik (1 m³ = 1000 L)">m³</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Luas</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="cm2" data-tap="\\text{cm}^2" data-sym="cm²" type="button">cm²</button>
                <button class="pad-key unit-key" data-unit="m2" data-tap="\\text{m}^2" data-sym="m²" type="button">m²</button>
                <button class="pad-key unit-key" data-unit="ha" data-tap="\\text{ha}" data-sym="ha" type="button" title="Hektar (10.000 m²)">ha</button>
                <button class="pad-key unit-key" data-unit="km2" data-tap="\\text{km}^2" data-sym="km²" type="button">km²</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Massa (tangga lengkap)</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="mg" data-tap="\\text{mg}" data-sym="mg" type="button">mg</button>
                <button class="pad-key unit-key" data-unit="cg" data-tap="\\text{cg}" data-sym="cg" type="button">cg</button>
                <button class="pad-key unit-key" data-unit="dg" data-tap="\\text{dg}" data-sym="dg" type="button">dg</button>
                <button class="pad-key unit-key" data-unit="g" data-tap="\\text{g}" data-sym="g" type="button">g</button>
                <button class="pad-key unit-key" data-unit="dag" data-tap="\\text{dag}" data-sym="dag" type="button">dag</button>
                <button class="pad-key unit-key" data-unit="hg" data-tap="\\text{hg}" data-sym="hg" type="button" title="Hektogram / ons (100 g)">hg</button>
                <button class="pad-key unit-key" data-unit="kg" data-tap="\\text{kg}" data-sym="kg" type="button">kg</button>
                <button class="pad-key unit-key" data-unit="ton" data-tap="\\text{ton}" data-sym="ton" type="button" title="Ton (1.000 kg)">ton</button>
              </div>
            </div>
          </div>
        </aside>

        <div id="canvas-stage" class="canvas-stage">
          <div id="board-hint" class="board-hint">
            <span>Ketuk 2× angka di kartu untuk ubah nilai, atau seret simbol dari Keypad.</span>
            <button id="btn-close-hint" type="button" title="Tutup">×</button>
          </div>

          <div id="board-sheet-bar" class="board-sheet-bar" aria-label="Lembar papan"></div>

          <div id="board-tools-dock" class="canvas-controls-dock">
            <button id="btn-tools-reveal" class="tools-reveal-pill" type="button" data-tip="Tampilkan alat papan" data-tip-align="right">Alat ▾</button>
            <div class="canvas-controls">
              <button id="btn-add-card-quick" class="btn-primary tools-add-btn" type="button" data-tip="Tulis soal atau rumus baru">+ Soal</button>
              <button id="btn-drawer-cards" class="btn-subtle" type="button" data-tip="Daftar kartu di papan">Kartu (0)</button>
              <button id="btn-drawer-catalog" class="btn-subtle" type="button" data-tip="Katalog rumus siap pakai">Rumus</button>
              <button id="btn-add-note" class="btn-subtle" type="button" data-tip="Tambah kartu catatan teks">+ Catatan</button>
              <button id="btn-drawer-stats" class="btn-subtle" type="button" data-tip="Tambah Bangun 3D, 2D, Satuan, dan Statistika">+ Widget</button>
              <button id="btn-tools-fold" class="btn-subtle tools-fold-btn" type="button" data-tip="Sembunyikan bar alat" data-tip-align="right" aria-label="Sembunyikan bar alat">›</button>
            </div>
          </div>

          <div id="pen-toolbar" class="pen-toolbar" style="display:none" role="toolbar" aria-label="Alat pena coret">
            <button class="btn-subtle pen-tool-btn is-on" data-pen-tool="pen" type="button">Pena</button>
            <button class="btn-subtle pen-tool-btn" data-pen-tool="highlighter" type="button">Stabilo</button>
            <button class="btn-subtle pen-tool-btn" data-pen-tool="eraser" type="button">Hapus</button>
            <span class="pen-sep" aria-hidden="true"></span>
            <button class="pen-swatch is-on" data-pen-color="auto" type="button" title="Tinta otomatis" aria-label="Tinta otomatis"></button>
            <button class="pen-swatch" data-pen-color="#0284c7" style="background:#0284c7" type="button" title="Biru" aria-label="Biru"></button>
            <button class="pen-swatch" data-pen-color="#10b981" style="background:#10b981" type="button" title="Hijau" aria-label="Hijau"></button>
            <button class="pen-swatch" data-pen-color="#ec4899" style="background:#ec4899" type="button" title="Pink / Merah" aria-label="Pink"></button>
            <button class="pen-swatch" data-pen-color="#f59e0b" style="background:#f59e0b" type="button" title="Kuning / Oranye" aria-label="Kuning"></button>
            <span class="pen-sep" aria-hidden="true"></span>
            <button id="btn-pen-undo" class="btn-subtle" type="button" title="Batalkan goresan terakhir">Undo</button>
            <button id="btn-pen-clear" class="btn-subtle is-danger-btn" type="button" title="Hapus semua coretan">Bersih</button>
            <button id="btn-pen-done" class="btn-primary" type="button" style="min-height:26px;padding:3px 9px;font-size:11.5px">Selesai</button>
          </div>

          <div id="board-camera-dock" class="board-camera-dock">
            <button id="btn-pen-toggle" class="btn-subtle" type="button" data-tip="Coret bebas / stabilo di papan">Pena</button>
            <button id="btn-board-bg" class="btn-subtle is-on" type="button" data-tip="Ganti latar grid atau polos">Grid</button>
            <button id="btn-board-tidy" class="btn-subtle" type="button" data-tip="Rapikan susunan kartu (Shift+R)">Rapikan</button>
            <button id="btn-board-fit" class="btn-subtle" type="button" data-tip="Pas-kan semua kartu ke layar (Shift+1)">Pas-kan</button>
            <div class="zoom-stepper" role="group" aria-label="Kontrol zoom">
              <button id="btn-zoom-out" class="btn-subtle zoom-step-btn" type="button" data-tip="Perkecil">−</button>
              <button id="btn-reset-view" class="btn-subtle zoom-pct-btn" type="button" data-tip="Klik untuk 100% / tengah (Shift+0)" data-tip-align="right">100%</button>
              <button id="btn-zoom-in" class="btn-subtle zoom-step-btn" type="button" data-tip="Perbesar">+</button>
            </div>
          </div>

          <!-- Floating Toggle Drawers for Kartu & Katalog Rumus -->
          <div id="drawer-cards" class="toolbar-drawer">
            <div class="section-head">
              <span class="section-title">Daftar kartu</span>
              <button id="btn-close-cards" class="card-menu-btn" type="button">×</button>
            </div>
            <div class="drawer-bulk-actions">
              <button id="btn-load-examples" class="btn-subtle" type="button">Muat contoh</button>
              <button id="btn-close-all-steps" class="btn-subtle" type="button">Tutup langkah</button>
              <button id="btn-clear-all-cards" class="btn-subtle is-danger-btn" type="button">Bersihkan</button>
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

          <div id="drawer-stats" class="toolbar-drawer">
            <div class="section-head">
              <span class="section-title">Tambah widget</span>
              <button id="btn-close-stats" class="card-menu-btn" type="button">×</button>
            </div>
            <div class="formula-note">Taruh kartu interaktif langsung di papan. Seret dari judul atas atau perbesar penuh.</div>
            <div class="widget-cat-tabs" id="widget-cat-tabs" role="tablist">
              <button class="widget-cat-tab is-active" data-wtab="all" type="button">Semua (10)</button>
              <button class="widget-cat-tab" data-wtab="geometri" type="button">Geometri (3)</button>
              <button class="widget-cat-tab" data-wtab="bilangan" type="button">Satuan &amp; Bit (2)</button>
              <button class="widget-cat-tab" data-wtab="statistika" type="button">Statistika (5)</button>
            </div>
            <div id="widget-picker-list" style="display:flex;flex-direction:column;gap:7px">
              <div class="widget-section-label" data-wsec="geometri">Geometri</div>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="vector2d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Vektor &amp; geometri 2D</span>
                  <span class="widget-kind-tag">Resultan · Dot · Garis</span>
                </div>
                <span class="widget-picker-desc">Seret ujung vektor u, v atau titik A, B di bidang Kartesius untuk resultan, proyeksi, jarak akar eksak, dan gradien.</span>
              </button>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="plane2d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Bangun datar 2D &amp; Pythagoras</span>
                  <span class="widget-kind-tag">5 Bangun · a²+b²=c²</span>
                </div>
                <span class="widget-picker-desc">Visual bukti kotak Pythagoras, juring lingkaran seret sudut, trapesium, jajar genjang, dan layang-layang.</span>
              </button>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="solid3d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Bangun ruang 3D interaktif</span>
                  <span class="widget-kind-tag">7 Bangun · Liter</span>
                </div>
                <span class="widget-picker-desc">Putar kubus, balok, tabung, kerucut, bola, limas, dan prisma 360° dengan ukuran bebas dan satuan mm sampai km.</span>
              </button>
              <div class="widget-section-label" data-wsec="bilangan">Satuan &amp; Sistem Bilangan</div>
              <button class="widget-picker-card" data-wcat="bilangan" data-spawn-widget="units" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Konverter &amp; hitung satuan</span>
                  <span class="widget-kind-tag">mm..km · L · m²</span>
                </div>
                <span class="widget-picker-desc">Ubah atau jumlahkan satuan panjang, luas, dan volume air dengan pengaman bentrok dimensi.</span>
              </button>
              <button class="widget-picker-card" data-wcat="bilangan" data-spawn-widget="radix" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Lab Biner, Hexa &amp; Bitwise 8-Bit</span>
                  <span class="widget-kind-tag">BIN · OCT · HEX · XOR</span>
                </div>
                <span class="widget-picker-desc">Sakelar bit 0/1 interaktif, operasi AND, OR, XOR, Shift, Two's Complement, dan kirim hasil langsung ke papan.</span>
              </button>

              <div class="widget-section-label" data-wsec="statistika">Statistika &amp; Data</div>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="pie" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Diagram lingkaran &amp; batang</span>
                  <span class="widget-kind-tag">% &amp; 360°</span>
                </div>
                <span class="widget-picker-desc">Lingkaran, donat, atau batang dengan hitungan persen dan sudut derajat.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="summary" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Ringkasan data, Box Plot &amp; Uji-t</span>
                  <span class="widget-kind-tag">Mean · SD</span>
                </div>
                <span class="widget-picker-desc">Mean, median, kuartil, langkah hitung KaTeX, Box Plot, histogram, dan uji-t.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="normal" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Distribusi normal (z-score)</span>
                  <span class="widget-kind-tag">Kurva N(μ,σ)</span>
                </div>
                <span class="widget-picker-desc">Kurva lonceng berarsir dengan peluang dan skor z untuk rentang atau ekor.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="ttest" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Uji hipotesis t-Test (Student-t)</span>
                  <span class="widget-kind-tag">Kurva t · p-value</span>
                </div>
                <span class="widget-picker-desc">Kurva distribusi-t dengan daerah kritis α, nilai t-hitung, interval 95%, dan keputusan H₀.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="regression" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Regresi polinomial</span>
                  <span class="widget-kind-tag">Linear · Kubik</span>
                </div>
                <span class="widget-picker-desc">Cocokkan garis linear, kuadrat, atau kubik beserta nilai R² pada data (x, y).</span>
              </button>
            </div>
          </div>

          <div id="spatial-board-layer" class="spatial-board-layer">
            <div id="branch-cut-layer" class="branch-cut-layer"></div>
          </div>
          <button id="btn-exit-clean-ss" class="exit-clean-ss-pill" type="button" title="Keluar mode SS bersih (Esc)">Keluar SS (Esc)</button>
        </div>
      </section>

      <!-- MODE 2: STUDIO GRAFIK X-Y & VEKTOR -->
      <section id="panel-graph" class="panel-view">
        <aside id="graph-sidebar" class="graph-sidebar">
          <div class="section-head">
            <span class="section-title">Kurva y = f(x)</span>
            <div style="display:flex;gap:4px">
              <button id="btn-add-curve" class="btn-primary" type="button" style="min-height:28px;padding:5px 9px">+ Kurva</button>
              <button id="btn-graph-panel-close" class="card-menu-btn graph-panel-close-btn" type="button" title="Lipat panel">×</button>
            </div>
          </div>

          <div class="graph-presets">
            <button class="graph-preset-chip" data-gpreset="a*sin(b*x + c)" type="button">Gelombang</button>
            <button class="graph-preset-chip" data-gpreset="a*x^2 + b*x + c" type="button">Parabola</button>
            <button class="graph-preset-chip" data-gpreset="k*exp(r*x)" type="button">Eksponen</button>
          </div>

          <div id="curve-list" style="display:flex;flex-direction:column;gap:6px"></div>

          <div class="graph-param-section">
            <div class="section-head">
              <span class="section-title">Parameter bebas</span>
            </div>
            <div class="param-add-row">
              <input id="param-name-input" class="param-name-input" placeholder="a, k, w, v0..." maxlength="12" />
              <button id="btn-add-param" class="btn-subtle" type="button" style="min-height:30px;padding:4px 9px">+ Param</button>
            </div>
            <div id="param-detect-bar" class="param-detect-bar" style="display:none"></div>
            <div id="param-list" class="param-list"></div>
          </div>

          <div class="formula-note" style="margin-top:4px">
            Ketuk kurva atau titik merah/hijau/ungu untuk melihat koordinat (x, y). Aktifkan <strong>Trace</strong> untuk menggeser sepanjang kurva.
          </div>
        </aside>

        <div id="graph-stage" class="canvas-stage">
          <button id="btn-graph-panel-toggle" class="graph-panel-pill" type="button" title="Buka/tutup daftar kurva &amp; parameter">Kurva &amp; Param ▾</button>
          <div class="canvas-controls graph-controls-bar">
            <button id="btn-graph-trace" class="btn-subtle" type="button" title="Mode telusur koordinat di sepanjang kurva">Trace</button>
            <button id="btn-graph-ab" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan titik A &amp; B">A·B</button>
            <button id="btn-graph-vec" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan vektor">Vektor</button>
            <button id="btn-graph-grid" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan grid">Grid</button>
            <button id="btn-graph-zoom-in" class="btn-subtle" type="button" title="Perbesar">+</button>
            <button id="btn-graph-zoom-out" class="btn-subtle" type="button" title="Perkecil">−</button>
            <button id="btn-graph-reset" class="btn-subtle" type="button" title="Kembali ke tengah">Reset</button>
          </div>
          <div id="geo-hud" class="hud-card"></div>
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

  let applyActiveBoardTint: () => void = () => {};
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
    showToast("Alat disembunyikan. Arahkan ke 'Alat' untuk buka.");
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

        <div class="settings-group">
          <div class="settings-label">Warna papan</div>
          <div class="tint-swatch-row">
            ${BOARD_TINT_PRESETS.map(
              (p) =>
                `<button type="button" class="tint-swatch ${appSettings.boardTint === p.id ? "is-on" : ""}" data-st-tint="${p.id}" style="--sw:${p.swatch}" title="${p.label}" aria-label="${p.label}"></button>`,
            ).join("")}
            <label class="tint-custom-wrap ${appSettings.boardTint === "custom" ? "is-on" : ""}" title="Pilih warna kustom">
              <input type="color" data-st-custom-color value="${escapeHtml(appSettings.boardCustomHex)}" aria-label="Warna kustom papan" />
              <span>+</span>
            </label>
          </div>
          <div class="settings-note">Mengubah rona latar papan saja; tulisan kartu tetap kontras.</div>
        </div>

        <label class="settings-toggle">
          <span>
            <strong>Cahaya halus papan</strong>
            <small>Pendar tipis di latar kanvas</small>
          </span>
          <input type="checkbox" data-st-lighting ${appSettings.smoothLighting ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Garis cabang cahaya</strong>
            <small>Sambungkan soal ke kartu metode dengan jalur cahaya</small>
          </span>
          <input type="checkbox" data-st-branches ${appSettings.showBranchLinks ? "checked" : ""} />
        </label>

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
            <small>Ciutkan bilah alat ke tombol 'Alat'</small>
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
      pop.querySelectorAll<HTMLButtonElement>("[data-st-tint]").forEach((b) => {
        b.addEventListener("click", () => {
          const tint = b.dataset.stTint as BoardTintPreset;
          saveMathraSettings({ ...appSettings, boardTint: tint });
          applyActiveBoardTint();
          renderSettingsBody();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-st-custom-color]")?.addEventListener("input", (ev) => {
        const hex = (ev.target as HTMLInputElement).value;
        saveMathraSettings({ ...appSettings, boardTint: "custom", boardCustomHex: hex });
        applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-lighting]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...appSettings, smoothLighting: checked });
        applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-branches]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...appSettings, showBranchLinks: checked });
        syncStepCardThemesAndBranches();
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
        applyActiveBoardTint();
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

  // Tentang Mathra modal dialog (`ⓘ` in top bar + automatic first-launch welcome)
  const WELCOME_DISMISSED_KEY = "mathra-welcome-dismissed-v1";
  const btnAbout = document.getElementById("btn-about");
  const openAboutModal = (isFirstLaunch = false) => {
    const alreadyOpen = activeOverlay?.classList.contains("about-modal-backdrop");
    closeOverlay();
    if (alreadyOpen) return;

    const alreadyDismissed = localStorage.getItem(WELCOME_DISMISSED_KEY) === "1";
    const defaultHideChecked = isFirstLaunch ? true : alreadyDismissed;

    const backdrop = document.createElement("div");
    backdrop.className = "about-modal-backdrop";
    backdrop.innerHTML = `
      <div class="about-modal-card" role="dialog" aria-modal="true" aria-label="Tentang Mathra">
        <div class="about-modal-head">
          <div class="about-brand-wrap">
            <img src="/mathra-icon.jpg" alt="Mathra" class="about-logo" />
            <div>
              <div class="about-title-row">
                <h2 class="about-title">Mathra</h2>
                <span class="about-ver-pill">v0.1.0 · Neon</span>
              </div>
              <div class="about-tags">Gratis · Tanpa Iklan · Offline · Cepat</div>
            </div>
          </div>
          <button type="button" class="card-menu-btn" data-about-close title="Tutup">×</button>
        </div>

        <div class="about-modal-body">
          <p>Mathra lahir dari keresahan saya sendiri saat belajar matematika. Sering kali belajar terasa kaku dan cepat membosankan kalau kita hanya berhadapan dengan barisan angka yang diam di kertas atau kalkulator yang langsung memunculkan hasil akhir tanpa memperlihatkan prosesnya. Dari sana saya ingin membuat sebuah ruang belajar interaktif tempat kita bisa berinteraksi langsung dengan angka, menggeser dan mengutak-atik soal, serta membayangkan visualisasinya secara nyata. Harapannya, saat kita melihat langsung bagaimana sebuah hitungan bekerja, dari cara bersusun dan pecahan sampai grafik dan bangun ruang, belajar dalam waktu lama pun tetap terasa menarik dan tidak mudah membuat jenuh.</p>
          <p>Seluruh bagian aplikasi ini saya kerjakan seorang diri dari awal melalui proses yang cukup panjang. Tahap pertama dimulai dari menyusun alur logika perhitungan dan cara kerja papan agar setiap kartu bisa saling berhubungan dan diolah dengan rapi. Setelah fondasinya terbentuk, saya masuk ke tahap pengujian ketat dan penguatan logika mesin hitungnya, mulai dari menjaga hasil perhitungan tetap eksak tanpa kesalahan pembulatan, menangani berbagai bentuk input dan kasus batas, sampai menyelaraskan setiap langkah penyelesaian agar selalu patuh pada hukum dan kaidah matematika yang berlaku.</p>
          <p>Setelah sisi perhitungannya matang, proses berlanjut ke perancangan tampilan dan kenyamanan pakai (UI/UX). Di tahap ini saya memikirkan bagaimana agar papan tetap enak dilihat dalam waktu lama, mudah dipahami tanpa perlu banyak penjelasan, nyaman dipakai di layar komputer maupun ponsel, serta tetap mulus saat digeser dan diperbesar. Hampir semua detail harus dipikirkan matang-matang, diuji berulang kali, lalu dibenahi sedikit demi sedikit setiap kali ada hal yang terasa kurang pas.</p>
          <p>Motivasi di balik semua proses itu sebenarnya sederhana. Saya ingin siapa pun dapat belajar matematika dengan baik, merasa nyaman, lebih menyenangkan, dan bisa saling berinteraksi saat mengeksplorasi soal. Saya juga berharap Mathra bisa pelan-pelan mengubah sudut pandang terhadap matematika, dari yang tadinya terasa membosankan, susah, dan kurang asyik menjadi lebih seru, tidak cepat membuat bosan, dan membantu kita membayangkan bahwa matematika benar-benar berguna bagi kita semua. Karena itulah Mathra saya buat sepenuhnya gratis, tanpa iklan sama sekali, bisa digunakan secara offline tanpa koneksi internet, dan dioptimalkan supaya berjalan cepat di perangkat.</p>
          <p>Sebagai karya yang dibangun sendiri, saya menyadari Mathra masih bisa memiliki kekurangan. Saya memohon maaf apabila suatu saat aplikasi ini tidak berjalan sebagaimana mestinya, baik karena muncul error, cacat logika pada soal tertentu, kendala tampilan, maupun hal lainnya. Jika kamu punya kritik, saran, atau menemukan bug agar Mathra bisa berjalan lebih baik lagi ke depannya, kamu bisa menghubungi saya lewat DM Instagram di <strong>@ahmad_shoft</strong>. Untuk melihat perkembangan dan mengecek versi pembaruan terbaru, silakan kunjungi halaman GitHub saya di <strong>github.com/shofawi/Mathra</strong>.</p>
        </div>

        <div class="about-links-row">
          <button type="button" class="about-link-btn" data-about-copy="https://instagram.com/ahmad_shoft" data-about-url="https://instagram.com/ahmad_shoft">
            <span class="about-link-k">Instagram</span>
            <span class="about-link-v">@ahmad_shoft</span>
          </button>
          <button type="button" class="about-link-btn" data-about-copy="https://github.com/shofawi/Mathra" data-about-url="https://github.com/shofawi/Mathra">
            <span class="about-link-k">GitHub</span>
            <span class="about-link-v">github.com/shofawi/Mathra</span>
          </button>
        </div>

        <div class="about-modal-actions">
          <label class="about-hide-chk">
            <input type="checkbox" data-about-dont-show ${defaultHideChecked ? "checked" : ""} />
            <span>Jangan tampilkan lagi</span>
          </label>
          <button type="button" class="btn-primary about-ok-btn" data-about-ok>OK</button>
        </div>

        <div class="about-modal-foot">
          <span>Pintasan: <code>Shift+R</code> Rapikan · <code>Shift+1</code> Pas-kan · <code>Shift+0</code> 100% · <code>Shift+F</code> SS Bersih · <code>Ctrl+Z</code> Undo</span>
          <span>Lisensi GPL-3.0</span>
        </div>
      </div>
    `;
    const card = backdrop.querySelector<HTMLElement>(".about-modal-card")!;
    const dontShowChk = backdrop.querySelector<HTMLInputElement>("[data-about-dont-show]");
    if (dontShowChk) dontShowChk.checked = defaultHideChecked;
    const dismissAbout = () => {
      try {
        localStorage.setItem(WELCOME_DISMISSED_KEY, dontShowChk?.checked ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      closeOverlay();
    };
    card.addEventListener("click", (ce) => ce.stopPropagation());
    card.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    backdrop.addEventListener("click", dismissAbout);
    backdrop.querySelector("[data-about-close]")?.addEventListener("click", dismissAbout);
    backdrop.querySelector("[data-about-ok]")?.addEventListener("click", dismissAbout);
    backdrop.querySelectorAll<HTMLButtonElement>("[data-about-url]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.dataset.aboutUrl ?? "";
        if (!url) return;
        try {
          window.open(url, "_blank", "noopener,noreferrer");
        } catch {
          // ignore if WebView blocks window.open
        }
        void copyTextToClipboard(url, `Tautan disalin: ${url.replace(/^https?:\/\//, "")}`);
      });
    });
    document.body.appendChild(backdrop);
    activeOverlay = backdrop;
  };
  btnAbout?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    openAboutModal(false);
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
    btnAutoHide.innerHTML = enabled ? ICON_PANEL_PIN : ICON_PANEL_HIDE;
    btnAutoHide.dataset.tip = enabled ? "Sematkan panel kiri (Ctrl+\\)" : "Sembunyikan panel kiri (Ctrl+\\)";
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
    if (
      isAutoHide &&
      e.pointerType === "mouse" &&
      !document.querySelector(".drag-ghost") &&
      !keypadSidebar.classList.contains("is-drag-ghosting") &&
      !activeOverlay?.classList.contains("quick-add-pop")
    ) {
      setPeekOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
      e.preventDefault();
      applyAutoHide(!isAutoHide);
    }
  });

  // Mode tab switching (`Papan` & `Grafik`).
  let graphInitialized = false;
  const switchModeTab = (target: "board" | "graph") => {
    document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === target);
    });
    document.querySelectorAll(".panel-view").forEach((p) => p.classList.remove("active"));
    document.getElementById(`panel-${target}`)?.classList.add("active");
    if (target === "graph") {
      requestAnimationFrame(() => {
        graphCanvas.resize(!graphInitialized);
        graphInitialized = true;
        pushGraphParamsToCanvas();
        graphCanvas.setCurves([...curves]);
        void graphCanvas.refreshGeometryHud();
        void detectCurveParameters();
        ensureParamAnimLoop();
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
      const target = btn.dataset.tab as "board" | "graph";
      switchModeTab(target);
    });
  });

  // Toolbar Drawers on Papan (`Kartu`, `Rumus`, & `Statistik`).
  const drawerCards = document.getElementById("drawer-cards")!;
  const drawerCatalog = document.getElementById("drawer-catalog")!;
  const drawerStats = document.getElementById("drawer-stats")!;
  const btnDrawerCards = document.getElementById("btn-drawer-cards") as HTMLButtonElement;
  const btnDrawerCatalog = document.getElementById("btn-drawer-catalog") as HTMLButtonElement;
  const btnDrawerStats = document.getElementById("btn-drawer-stats") as HTMLButtonElement;

  const toggleDrawer = (which: "cards" | "catalog" | "stats" | "none") => {
    if (which !== "none" && isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    drawerCards.classList.toggle("open", which === "cards" && !drawerCards.classList.contains("open"));
    drawerCatalog.classList.toggle(
      "open",
      which === "catalog" && !drawerCatalog.classList.contains("open"),
    );
    drawerStats.classList.toggle(
      "open",
      which === "stats" && !drawerStats.classList.contains("open"),
    );
    btnDrawerCards.classList.toggle("is-on", drawerCards.classList.contains("open"));
    btnDrawerCatalog.classList.toggle("is-on", drawerCatalog.classList.contains("open"));
    btnDrawerStats.classList.toggle("is-on", drawerStats.classList.contains("open"));
  };

  btnDrawerCards.addEventListener("click", () => toggleDrawer("cards"));
  btnDrawerCatalog.addEventListener("click", () => toggleDrawer("catalog"));
  btnDrawerStats.addEventListener("click", () => toggleDrawer("stats"));
  document.getElementById("btn-close-cards")?.addEventListener("click", () => toggleDrawer("none"));
  document.getElementById("btn-close-catalog")?.addEventListener("click", () => toggleDrawer("none"));
  document.getElementById("btn-close-stats")?.addEventListener("click", () => toggleDrawer("none"));

  // Initialize Whiteboard Canvas (`Papan`) and dedicated Cartesian X-Y Studio Canvas (`Grafik`).
  const stage = document.getElementById("canvas-stage")!;
  const graphStage = document.getElementById("graph-stage")!;
  const spatialLayer = document.getElementById("spatial-board-layer")!;
  const hudEl = document.getElementById("geo-hud")!;

  let latestSnapshot: BoardSnapshot | null = null;
  const floatingSteps: FloatingStepCard[] = [];
  type StatWidgetKind =
    | "pie"
    | "summary"
    | "normal"
    | "ttest"
    | "regression"
    | "solid3d"
    | "units"
    | "vector2d"
    | "plane2d"
    | "radix";
  interface BoardStatWidget {
    id: string;
    kind: StatWidgetKind;
    title: string;
    x: number;
    y: number;
    colorTag?: string | null;
    fullscreen?: boolean;
    editing?: boolean;
    el?: HTMLElement;
    onRedraw?: () => void;
    onDestroy?: () => void;
  }
  type BoardNodeKind = "block" | "step" | "widget";
  interface CustomBoardLink {
    id: string;
    fromKind: BoardNodeKind;
    fromId: string;
    toKind: BoardNodeKind;
    toId: string;
  }
  const boardWidgets: BoardStatWidget[] = [];
  const customBoardLinks: CustomBoardLink[] = [];
  const boardCardElMap = new Map<string, HTMLElement>();
  let canvasRef: MathraCanvas3Layer | null = null;
  let pendingConnectSource: { kind: BoardNodeKind; id: string; label: string } | null = null;
  let connectBannerEl: HTMLElement | null = null;

  const defaultWidgetColorTag = (kind: StatWidgetKind): string => {
    if (kind === "plane2d" || kind === "radix") return "emerald";
    if (kind === "units") return "amber";
    if (kind === "solid3d" || kind === "vector2d") return "cyan";
    return "violet";
  };

  const applyWidgetColorVars = (el: HTMLElement, w: BoardStatWidget) => {
    const tag = w.colorTag ?? defaultWidgetColorTag(w.kind);
    const acc = computeMethodCardAccent(tag, currentTheme);
    el.style.setProperty?.("--widget-neon-border", acc.border);
    el.style.setProperty?.("--widget-neon-glow", acc.shadow);
    el.style.setProperty?.("--widget-neon-head", acc.headerTint);
    el.style.setProperty?.("--widget-neon-title", acc.titleColor);
    const dot = el.querySelector<HTMLElement>("[data-w-color] .w-color-dot");
    if (dot) dot.style.background = acc.beamColor;
  };

  // Z-index stacking manager inside `.spatial-board-layer` so tapped, long-pressed,
  // dragged, newly-placed, or Daftar-Kartu-selected cards always rise to the top.
  let topCardZ = 20;
  const cardZMap = new Map<string, number>();

  const bringCardToFront = (cardId: string, spotlight = false) => {
    topCardZ += 1;
    cardZMap.set(cardId, topCardZ);
    const el =
      spatialLayer.querySelector<HTMLElement>(`.board-card[data-id="${CSS.escape(cardId)}"]`) ??
      document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(cardId)}"]`) ??
      document.querySelector<HTMLElement>(`.board-widget-card[data-widget-id="${CSS.escape(cardId)}"]`);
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

  // Clean pasted math text from browsers/WhatsApp (Unicode operators, fractions, superscripts).
  const normalizePastedMathText = (raw: string): string =>
    raw
      .trim()
      .replace(/\r?\n+/g, " ")
      .replace(/[×✕⋅·]/g, "*")
      .replace(/[÷∶]/g, "/")
      .replace(/[−–—]/g, "-")
      .replace(/²/g, "^2")
      .replace(/³/g, "^3")
      .replace(/⁴/g, "^4")
      .replace(/½/g, "(1/2)")
      .replace(/¼/g, "(1/4)")
      .replace(/¾/g, "(3/4)")
      .replace(/π/g, "pi")
      .replace(/√\s*\(/g, "sqrt(")
      .replace(/√\s*(\d+(?:\.\d+)?)/g, "sqrt($1)")
      .replace(/\s+/g, " ")
      .trim();

  type AndroidClipboardGlobal = {
    MathraAndroidClipboard?: {
      readText: () => string;
      writeText: (text: string) => boolean;
    };
    MathraAndroidStorage?: {
      savePngBase64: (fileName: string, base64Data: string) => string;
      saveMathraText: (fileName: string, content: string) => string;
    };
  };

  // Clipboard helper: tries Android native bridge, Linux wl-copy/xclip, then Web Clipboard API.
  let internalClipboard = "";
  const isProseOrStepsText = (raw: string): boolean => {
    const trimmed = raw.trim();
    if (!trimmed) return false;
    if (trimmed.includes("\n")) return true;
    if (/^\d+\.\s+[A-Za-z]/.test(trimmed)) return true;
    const words = trimmed.split(/\s+/).filter((w) => /^[A-Za-z]{3,}$/.test(w));
    return words.length >= 6;
  };

  const copyTextToClipboard = async (text: string, toastMsg: string) => {
    const clean = text.trim();
    if (!clean) return;
    internalClipboard = clean;
    let wroteNative = false;
    try {
      const androidBridge = (window as unknown as AndroidClipboardGlobal).MathraAndroidClipboard;
      if (androidBridge?.writeText(clean)) {
        wroteNative = true;
      }
    } catch {
      // ignore outside Android WebView
    }
    if (!wroteNative && isTauriRuntime()) {
      try {
        await writeSystemClipboard(clean);
        wroteNative = true;
      } catch {
        // fall through to Web Clipboard API on Windows/macOS
      }
    }
    if (!wroteNative) {
      try {
        await navigator.clipboard.writeText(clean);
      } catch {
        // Keep internalClipboard available for in-app paste.
      }
    }
    showToast(toastMsg);
  };

  const exportStepCardSvgToPng = async (cardEl: HTMLElement, rawTitle: string) => {
    const svgEl = cardEl.querySelector<SVGSVGElement>(
      ".svg-frame svg, .iv-stage svg, .human-svg-wrap svg, svg.human-svg, svg.math-svg",
    );
    if (!svgEl) {
      showToast("Tidak ada diagram SVG di kartu ini");
      return;
    }
    try {
      const rootStyle = getComputedStyle(document.documentElement);
      const getVar = (name: string, fallback: string) =>
        rootStyle.getPropertyValue(name).trim() || fallback;
      const bgHex = getVar("--surface-card", "#111827");
      const textHex = getVar("--ink-text", "#f8fafc");
      const indigoHex = getVar("--ink-indigo", textHex);
      const mutedHex = getVar("--ink-muted", "#94a3b8");
      const lineHex = getVar("--line", "#334155");
      const lineStrong = getVar("--line-strong", "#334155");
      const cyanHex = getVar("--vector-cyan", "#38bdf8");
      const cyanDark = getVar("--vector-cyan-dark", "#0284c7");
      const surfaceHex = getVar("--surface", "#1e293b");
      const paperHex = getVar("--paper", "#0f172a");
      // Replace double quotes with single quotes so SVG font-family attributes stay valid XML.
      const fontMono = getVar("--font-mono", "ui-monospace, monospace").replace(/"/g, "'");
      const fontSans = getVar("--font-sans", "system-ui, sans-serif").replace(/"/g, "'");

      const vb = svgEl.viewBox.baseVal;
      const rect = svgEl.getBoundingClientRect();
      const svgW = Math.max(240, Math.round(vb && vb.width > 0 ? vb.width : rect.width || 360));
      const svgH = Math.max(120, Math.round(vb && vb.height > 0 ? vb.height : rect.height || 200));

      const clone = svgEl.cloneNode(true) as SVGSVGElement;
      clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
      clone.setAttribute("width", String(svgW));
      clone.setAttribute("height", String(svgH));
      const styleNode = document.createElementNS("http://www.w3.org/2000/svg", "style");
      styleNode.textContent = `
        text { font-family: ${fontMono}; }
        .svg-digit { fill: ${textHex}; font: 700 18px ${fontMono}; }
        .svg-digit-hl { fill: ${cyanHex}; font: 700 18px ${fontMono}; }
        .svg-op { fill: ${textHex}; font: 700 16px ${fontMono}; }
        .svg-rule { stroke: ${textHex}; stroke-width: 1.8; }
        .svg-quotient { fill: #10b981; font: 700 18px ${fontMono}; }
        .svg-minus { fill: #ef4444; font: 700 18px ${fontMono}; }
        .svg-rem-active { fill: #f59e0b; font: 700 18px ${fontMono}; }
        .svg-dimmed { opacity: 0.28; }
        .svg-step-hidden { opacity: 0; }
        .svg-step-done { opacity: 0.35; }
      `;
      clone.insertBefore(styleNode, clone.firstChild);

      let xml = new XMLSerializer().serializeToString(clone);
      xml = xml
        .replace(/var\(--ink-text\)/g, textHex)
        .replace(/var\(--ink-indigo\)/g, indigoHex)
        .replace(/var\(--ink-muted\)/g, mutedHex)
        .replace(/var\(--ink\)/g, textHex)
        .replace(/var\(--surface-elevated\)/g, bgHex)
        .replace(/var\(--surface-card\)/g, bgHex)
        .replace(/var\(--surface\)/g, surfaceHex)
        .replace(/var\(--paper\)/g, paperHex)
        .replace(/var\(--line-strong\)/g, lineStrong)
        .replace(/var\(--line\)/g, lineHex)
        .replace(/var\(--vector-cyan-dark\)/g, cyanDark)
        .replace(/var\(--vector-cyan\)/g, cyanHex)
        .replace(/var\(--font-mono\)/g, fontMono)
        .replace(/var\(--font-sans\)/g, fontSans);

      const loadSvgImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = () => reject(new Error("Gagal memuat SVG"));
          im.src = src;
        });

      const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
      const blobUrlSvg = URL.createObjectURL(blob);
      let img: HTMLImageElement;
      try {
        img = await loadSvgImage(blobUrlSvg);
      } catch {
        img = await loadSvgImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
      } finally {
        URL.revokeObjectURL(blobUrlSvg);
      }

      const scale = 2;
      const pad = 24;
      const headerH = 38;
      const outW = Math.max(420, svgW + pad * 2);
      const outH = headerH + svgH + pad * 2;
      const c = document.createElement("canvas");
      c.width = outW * scale;
      c.height = outH * scale;
      const ctx = c.getContext("2d");
      if (!ctx) return;
      ctx.scale(scale, scale);
      ctx.fillStyle = bgHex;
      ctx.fillRect(0, 0, outW, outH);
      ctx.fillStyle = textHex;
      ctx.font = `700 14px ${fontSans}`;
      ctx.fillText(rawTitle.slice(0, 64), pad, pad + 12);
      ctx.fillStyle = mutedHex;
      ctx.font = `600 11px ${fontSans}`;
      ctx.textAlign = "right";
      ctx.fillText("Mathra", outW - pad, pad + 12);
      ctx.textAlign = "left";
      const drawX = Math.round((outW - svgW) / 2);
      ctx.drawImage(img, drawX, headerH + pad, svgW, svgH);

      const slug = rawTitle
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 36) || "visual";
      const fileName = `mathra-${slug}.png`;

      const dataUrl = c.toDataURL("image/png");

      // 1. Android native MediaStore Pictures/Mathra (appears directly in Gallery!)
      const androidStorage = (window as unknown as AndroidClipboardGlobal).MathraAndroidStorage;
      if (androidStorage && typeof androidStorage.savePngBase64 === "function") {
        const res = androidStorage.savePngBase64(fileName, dataUrl);
        if (res.startsWith("OK:")) {
          const savedPath = res.slice(3);
          showToast(`PNG tersimpan di ${savedPath}`);
          return;
        }
        if (res.startsWith("ERR:")) {
          showToast(`Gagal simpan PNG: ${res.slice(4)}`);
          return;
        }
      }

      // 2. Desktop Linux / Tauri native filesystem save (~/Gambar/Mathra or ~/Pictures/Mathra)
      if (isTauriRuntime()) {
        try {
          const savedPath = await savePngFile(fileName, dataUrl);
          if (savedPath) {
            showToast(`PNG tersimpan di ${savedPath}`);
            return;
          }
        } catch (err) {
          showToast(`Gagal simpan PNG: ${String(err)}`);
          return;
        }
      }

      // 3. Browser fallback (only when running in standalone web browser)
      const pngBlob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
      if (pngBlob) {
        const blobUrl = URL.createObjectURL(pngBlob);
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
        showToast(`Gambar diunduh (${fileName})`);
        return;
      }

      const a = document.createElement("a");
      a.href = dataUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      showToast(`Gambar diunduh (${fileName})`);
    } catch {
      showToast("Gagal mengekspor gambar PNG");
    }
  };

  const readTextFromClipboard = async (): Promise<string> => {
    try {
      const androidText = (
        window as unknown as AndroidClipboardGlobal
      ).MathraAndroidClipboard?.readText()?.trim();
      if (androidText) {
        internalClipboard = androidText;
        return androidText;
      }
    } catch {
      // ignore
    }
    try {
      const sysText = (await readSystemClipboard()).trim();
      if (sysText) {
        internalClipboard = sysText;
        return sysText;
      }
    } catch {
      // ignore
    }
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

  // Hybrid zoom:
  // - `z <= 1`: transform scale avoids WebKitGTK partial-tile clipping when zooming out.
  // - `z > 1`: CSS zoom keeps KaTeX text clear up to 220% without bitmap blur.
  const positionWorldCard = (el: HTMLElement, sx: number, sy: number, z: number) => {
    const rx = Math.round(sx);
    const ry = Math.round(sy);
    const s = el.style as CSSStyleDeclaration & { zoom?: string };
    if (z > 1.001) {
      el.classList.add("is-vector-zoom");
      el.style.transform = "";
      s.zoom = z.toFixed(4);
      el.style.left = `${(rx / z).toFixed(2)}px`;
      el.style.top = `${(ry / z).toFixed(2)}px`;
    } else {
      el.classList.remove("is-vector-zoom");
      if (s.zoom) s.zoom = "";
      el.style.left = "0px";
      el.style.top = "0px";
      el.style.transform = `translate3d(${rx}px, ${ry}px, 0) scale(${z.toFixed(4)})`;
    }
  };

  let syncStepCardThemesAndBranches: (dragOverride?: {
    kind: "block" | "step" | "widget";
    id: string;
    sx: number;
    sy: number;
  }) => void = () => {};

  const syncWorldAnchoredCards = () => {
    if (!canvasRef) return;
    const z = getCardZoom();
    const zoomPctBtn = document.getElementById("btn-reset-view");
    if (zoomPctBtn) {
      const pct = Math.round(canvasRef.getZoomFactor() * 100);
      zoomPctBtn.textContent = `${pct}%`;
    }
    if (latestSnapshot) {
      for (const block of latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = boardCardElMap.get(block.id);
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
    for (const w of boardWidgets) {
      const el = w.el;
      if (!el || el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) continue;
      positionWorldCard(el, canvasRef.worldToScreenX(w.x), canvasRef.worldToScreenY(w.y), z);
    }
    syncStepCardThemesAndBranches();
  };

  const canvas = new MathraCanvas3Layer(stage, {
    boardOnly: true,
    onViewportTransform: syncWorldAnchoredCards,
    onStrokesChange: () => scheduleSessionSave(),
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
    applyActiveBoardTint();
    for (const w of boardWidgets) {
      w.onRedraw?.();
    }
  };
  applyTheme(currentTheme);

  // Freehand Pen & Highlighter toolbar controls.
  const penToolbar = document.getElementById("pen-toolbar") as HTMLElement | null;
  const btnPenToggle = document.getElementById("btn-pen-toggle") as HTMLButtonElement | null;
  let activePenTool: Exclude<BoardDrawMode, "off"> = "pen";
  let activePenColorChoice = "auto";
  const resolvePenColor = (choice: string) =>
    choice === "auto" ? (currentTheme === "dark" ? "#f8fafc" : "#0f172a") : choice;

  const setPenUiMode = (mode: BoardDrawMode) => {
    canvas.setDrawStyle(resolvePenColor(activePenColorChoice), 3);
    canvas.setDrawMode(mode);
    const on = mode !== "off";
    btnPenToggle?.classList.toggle("is-on", on);
    if (penToolbar) penToolbar.style.display = on ? "inline-flex" : "none";
    spatialLayer.classList.toggle("is-pen-active", on);
    if (on) {
      activePenTool = mode;
      penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-tool]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.penTool === mode);
      });
    }
  };

  btnPenToggle?.addEventListener("click", () => {
    setPenUiMode(canvas.getDrawMode() === "off" ? activePenTool : "off");
  });
  document.getElementById("btn-pen-done")?.addEventListener("click", () => setPenUiMode("off"));
  document.getElementById("btn-pen-undo")?.addEventListener("click", () => {
    if (!canvas.undoStroke()) showToast("Tidak ada goresan untuk dibatalkan");
  });
  document.getElementById("btn-pen-clear")?.addEventListener("click", () => {
    canvas.clearStrokes();
    showToast("Semua coretan dihapus");
  });
  penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-tool]").forEach((b) => {
    b.addEventListener("click", () => {
      const t = b.dataset.penTool as Exclude<BoardDrawMode, "off">;
      if (t) setPenUiMode(t);
    });
  });
  penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-color]").forEach((b) => {
    b.addEventListener("click", () => {
      activePenColorChoice = b.dataset.penColor || "auto";
      penToolbar.querySelectorAll<HTMLButtonElement>("[data-pen-color]").forEach((el) => {
        el.classList.toggle("is-on", el === b);
      });
      canvas.setDrawStyle(resolvePenColor(activePenColorChoice), 3);
      if (canvas.getDrawMode() === "eraser") setPenUiMode("pen");
    });
  });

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

  const collectWorldCardRects = (): WorldRectItem[] => {
    const scalePx = Math.max(12, canvas.getZoomFactor() * 56);
    const z = getCardZoom();
    const items: WorldRectItem[] = [];
    if (latestSnapshot) {
      for (const b of latestSnapshot.blocks) {
        if (!b.on_board) continue;
        const el = boardCardElMap.get(b.id);
        const wPx = el ? Math.max(el.offsetWidth * z, 110) : 160;
        const hPx = el ? Math.max(el.offsetHeight * z, 54) : 72;
        items.push({ id: b.id, x: b.x, y: b.y, w: wPx / scalePx, h: hPx / scalePx });
      }
    }
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      const wPx = el ? Math.max(el.offsetWidth * z, 280) : 340;
      const hPx = el ? Math.max(el.offsetHeight * z, 180) : 260;
      items.push({ id: st.id, x: st.x, y: st.y, w: wPx / scalePx, h: hPx / scalePx });
    }
    for (const w of boardWidgets) {
      const wPx = w.el ? Math.max(w.el.offsetWidth * z, 260) : 320;
      const hPx = w.el ? Math.max(w.el.offsetHeight * z, 180) : 240;
      items.push({ id: w.id, x: w.x, y: w.y, w: wPx / scalePx, h: hPx / scalePx });
    }
    return items;
  };

  const fitAllToBoard = (announce = false) => {
    const items = collectWorldCardRects();
    const bounds = computeBoardBounds(items);
    if (!bounds) {
      canvas.resetView();
      if (announce) showToast("Papan kosong, kembali ke tengah");
      return;
    }
    const pad = window.innerWidth <= 720 ? 24 : 56;
    canvas.fitWorldBounds(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, pad);
    if (announce) showToast("Semua kartu dipaskan ke layar");
  };

  const tidyBoardLayout = async () => {
    const onBoardBlocks = (latestSnapshot?.blocks ?? []).filter((b) => b.on_board);
    if (onBoardBlocks.length === 0 && floatingSteps.length === 0 && boardWidgets.length === 0) {
      canvas.resetView();
      showToast("Belum ada kartu untuk dirapikan");
      return;
    }
    const scalePx = Math.max(12, canvas.getZoomFactor() * 56);
    const z = getCardZoom();
    const blockInputs = onBoardBlocks.map((b) => {
      const el = boardCardElMap.get(b.id);
      const wPx = el ? Math.max(el.offsetWidth * z, 120) : 170;
      const hPx = el ? Math.max(el.offsetHeight * z, 56) : 76;
      return { id: b.id, x: b.x, y: b.y, w: wPx / scalePx, h: hPx / scalePx };
    });
    const stepInputs = floatingSteps.map((st) => {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      const wPx = el ? Math.max(el.offsetWidth * z, 290) : 340;
      const hPx = el ? Math.max(el.offsetHeight * z, 180) : 260;
      return { id: st.id, sourceBlockId: st.sourceBlockId ?? "", w: wPx / scalePx, h: hPx / scalePx };
    });
    const widgetInputs = boardWidgets.map((w) => {
      const wPx = w.el ? Math.max(w.el.offsetWidth * z, 280) : 320;
      const hPx = w.el ? Math.max(w.el.offsetHeight * z, 180) : 240;
      return { id: w.id, w: wPx / scalePx, h: hPx / scalePx };
    });
    const maxCols = window.innerWidth <= 560 ? 1 : window.innerWidth <= 960 ? 2 : 3;
    const layout = computeAutoTidyPositions(blockInputs, stepInputs, widgetInputs, maxCols);

    let lastSnap: BoardSnapshot | null = latestSnapshot;
    for (const b of onBoardBlocks) {
      const target = layout.blocks[b.id];
      if (!target) continue;
      if (Math.abs(b.x - target.x) > 0.02 || Math.abs(b.y - target.y) > 0.02) {
        lastSnap = await moveBoardBlock(b.id, target.x, target.y, true);
      }
    }
    for (const st of floatingSteps) {
      const target = layout.steps[st.id];
      if (target) {
        st.x = target.x;
        st.y = target.y;
      }
    }
    for (const w of boardWidgets) {
      const target = layout.widgets[w.id];
      if (target) {
        w.x = target.x;
        w.y = target.y;
      }
    }
    if (lastSnap) {
      renderBoard(lastSnap);
    }
    renderFloatingSteps();
    syncWorldAnchoredCards();
    fitAllToBoard(false);
    showToast("Susunan kartu dirapikan");
  };

  document.getElementById("btn-zoom-in")?.addEventListener("click", () => canvas.zoomBy(1.25));
  document.getElementById("btn-zoom-out")?.addEventListener("click", () => canvas.zoomBy(0.8));
  document.getElementById("btn-reset-view")?.addEventListener("click", () => {
    const pct = Math.round(canvas.getZoomFactor() * 100);
    if (Math.abs(pct - 100) <= 2) {
      canvas.resetView();
    } else {
      canvas.setZoomFactor(1);
    }
  });
  document.getElementById("btn-board-fit")?.addEventListener("click", () => fitAllToBoard(true));
  document.getElementById("btn-board-tidy")?.addEventListener("click", () => {
    void tidyBoardLayout();
  });

  // Clean Screenshot / Zen Focus Mode (`btn-clean-ss`, `Shift+F`, `Esc` to exit)
  let cleanSsMode = false;
  const shellEl = document.querySelector<HTMLElement>(".shell");
  const btnCleanSs = document.getElementById("btn-clean-ss");
  const btnExitCleanSs = document.getElementById("btn-exit-clean-ss");

  const setCleanSsMode = (enabled: boolean) => {
    if (cleanSsMode === enabled) return;
    cleanSsMode = enabled;
    if (enabled) {
      closeOverlay();
      toggleDrawer("none");
      cancelConnectMode();
      setPenUiMode("off");
    }
    shellEl?.classList.toggle("is-clean-ss", enabled);
    document.documentElement.classList.toggle("is-clean-ss", enabled);
    btnCleanSs?.classList.toggle("is-on", enabled);
    requestAnimationFrame(() => {
      canvas.resize(false);
      graphCanvas.resize(false);
      syncWorldAnchoredCards();
    });
  };

  btnCleanSs?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    setCleanSsMode(!cleanSsMode);
  });
  btnExitCleanSs?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    setCleanSsMode(false);
  });

  // Native Desktop Fullscreen Mode (Windows & Linux via Tauri IPC + browser fallback, F11 shortcut)
  let appFullscreen = false;
  const btnFullscreen = document.getElementById("btn-fullscreen") as HTMLButtonElement | null;
  const syncFullscreenUi = (active: boolean) => {
    appFullscreen = active;
    if (!btnFullscreen) return;
    btnFullscreen.classList.toggle("is-on", active);
    btnFullscreen.innerHTML = active ? ICON_FULLSCREEN_EXIT : ICON_FULLSCREEN_ENTER;
    btnFullscreen.setAttribute(
      "data-tip",
      active ? "Keluar layar penuh (F11)" : "Layar penuh (F11)",
    );
    btnFullscreen.setAttribute(
      "aria-label",
      active ? "Keluar layar penuh" : "Layar penuh",
    );
    requestAnimationFrame(() => {
      canvas.resize(false);
      graphCanvas.resize(false);
      syncWorldAnchoredCards();
    });
  };

  const applyAppFullscreen = async (next: boolean | "toggle") => {
    try {
      if (isTauriRuntime()) {
        const res =
          next === "toggle"
            ? await toggleFullscreen()
            : await setFullscreenState(next);
        syncFullscreenUi(res);
      } else {
        const want = next === "toggle" ? !document.fullscreenElement : next;
        if (want && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          syncFullscreenUi(true);
        } else if (!want && document.fullscreenElement) {
          await document.exitFullscreen();
          syncFullscreenUi(false);
        }
      }
    } catch {
      // ignore unsupported fullscreen requests (e.g. Android WebView)
    }
  };

  if (btnFullscreen) {
    if (isTauriRuntime()) {
      void getFullscreenState()
        .then((fs) => syncFullscreenUi(fs))
        .catch(() => {});
    }
    btnFullscreen.addEventListener("click", (ce) => {
      ce.stopPropagation();
      void applyAppFullscreen("toggle");
    });
  }
  document.addEventListener("fullscreenchange", () => {
    if (!isTauriRuntime()) {
      syncFullscreenUi(Boolean(document.fullscreenElement));
    }
  });

  // Board ergonomics shortcuts (F11 Fullscreen, Shift+1 Fit All, Shift+0 100%, Shift+R Auto-Tidy, Shift+F Clean SS, Esc Exit)
  document.addEventListener("keydown", (ke) => {
    if (ke.key === "F11") {
      ke.preventDefault();
      void applyAppFullscreen("toggle");
      return;
    }
    if (ke.key === "Escape" && cleanSsMode) {
      ke.preventDefault();
      setCleanSsMode(false);
      return;
    }
    if (ke.key === "Escape" && appFullscreen) {
      const tag = (ke.target as HTMLElement | null)?.tagName?.toLowerCase() ?? "";
      const hasOpenModal = Boolean(
        document.querySelector(".settings-backdrop:not(.hidden), .about-backdrop:not(.hidden), .save-modal-backdrop"),
      );
      if (!hasOpenModal && tag !== "input" && tag !== "textarea" && tag !== "math-field") {
        ke.preventDefault();
        void applyAppFullscreen(false);
        return;
      }
    }
    if (!ke.shiftKey || ke.ctrlKey || ke.metaKey || ke.altKey) return;
    const tag = (ke.target as HTMLElement | null)?.tagName?.toLowerCase() ?? "";
    if (tag === "input" || tag === "textarea" || tag === "math-field") return;
    if (ke.code === "KeyF") {
      ke.preventDefault();
      setCleanSsMode(!cleanSsMode);
      return;
    }
    if (!document.getElementById("panel-board")?.classList.contains("active")) return;
    if (ke.code === "Digit1") {
      ke.preventDefault();
      fitAllToBoard(true);
    } else if (ke.code === "Digit0") {
      ke.preventDefault();
      canvas.setZoomFactor(1);
    } else if (ke.code === "KeyR") {
      ke.preventDefault();
      void tidyBoardLayout();
    }
  });

  // Grafik studio controls.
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
    requestAnimationFrame(() => graphCanvas.resize(false));
  };
  setGraphPanelOpen(window.innerWidth > 780);
  btnGraphPanelToggle?.addEventListener("click", () => setGraphPanelOpen(true));
  btnGraphPanelClose?.addEventListener("click", () => setGraphPanelOpen(false));

  btnGraphTrace.addEventListener("click", () => {
    graphTraceMode = !graphTraceMode;
    graphCanvas.setTraceMode(graphTraceMode);
    btnGraphTrace.classList.toggle("is-on", graphTraceMode);
    showToast(
      graphTraceMode
        ? "Mode Trace aktif. Geser jari di kurva untuk lihat (x, y)."
        : "Mode Trace nonaktif (ketuk kurva tetap menampilkan titik)",
    );
  });

  btnGraphAB.addEventListener("click", () => {
    showGraphAB = !showGraphAB;
    graphCanvas.setShowPointsAB(showGraphAB);
    btnGraphAB.classList.toggle("is-on", showGraphAB);
    hudEl.style.display = showGraphGrid && showGraphAB ? "grid" : "none";
  });

  btnGraphGrid.addEventListener("click", () => {
    showGraphGrid = !showGraphGrid;
    graphCanvas.setShowCartesian(showGraphGrid);
    btnGraphGrid.classList.toggle("is-on", showGraphGrid);
    btnGraphGrid.textContent = showGraphGrid ? "Grid" : "Polos";
    hudEl.style.display = showGraphGrid && showGraphAB ? "grid" : "none";
  });

  btnGraphVec.addEventListener("click", () => {
    showGraphVectors = !showGraphVectors;
    graphCanvas.setShowVectors(showGraphVectors);
    btnGraphVec.classList.toggle("is-on", showGraphVectors);
  });

  document.getElementById("btn-graph-zoom-in")?.addEventListener("click", () => graphCanvas.zoomBy(1.25));
  document.getElementById("btn-graph-zoom-out")?.addEventListener("click", () => graphCanvas.zoomBy(0.8));
  document.getElementById("btn-graph-reset")?.addEventListener("click", () => graphCanvas.resetView());

  // Curves & Custom Interactive Parameters (inside dedicated `Grafik` tab).
  interface GraphParamSlider {
    name: string;
    value: number;
    min: number;
    max: number;
    step: number;
    playing: boolean;
    dir: 1 | -1;
  }

  const curves: CurveItem[] = [
    { id: "c1", expression: "x^2 - 2", color: CURVE_PALETTE[0], visible: true },
    { id: "c2", expression: "1 / x", color: CURVE_PALETTE[1], visible: true },
  ];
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
    graphCanvas.setParameters(map);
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
    if (!isTauriRuntime()) return;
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
    "pi",
    "π",
    "e",
    "tau",
    "sin",
    "cos",
    "tan",
    "asin",
    "acos",
    "atan",
    "ln",
    "log",
    "exp",
    "sqrt",
    "abs",
  ]);

  const addGraphParameter = (rawName: string, refresh = true) => {
    const name = rawName.trim();
    if (!VALID_PARAM_RE.test(name) || RESERVED_PARAM_NAMES.has(name.toLowerCase())) {
      showToast("Nama parameter harus huruf (selain x, pi, e, sin, dll.)");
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
    graphCanvas.setCurves([...curves]);
    void detectCurveParameters();
    scheduleSessionSave();
  };

  const renderCurvesList = () => {
    curveListEl.innerHTML = "";
    curves.forEach((curve, idx) => {
      const row = document.createElement("div");
      row.className = curve.visible ? "curve-row" : "curve-row is-hidden-curve";
      row.innerHTML = `
        <button class="curve-swatch-btn" type="button" title="${curve.visible ? "Sembunyikan kurva" : "Tampilkan kurva"}" style="background:${curve.visible ? curve.color : "transparent"};border-color:${curve.color}"></button>
        <span style="font:600 12px var(--font-mono);color:var(--ink-muted)">y=</span>
        <input class="curve-input" value="${curve.expression.replace(/"/g, "&quot;")}" />
        <button class="btn-subtle curve-del-btn" type="button" style="padding:3px 7px;min-height:26px;min-width:26px">×</button>
      `;
      row.querySelector(".curve-swatch-btn")!.addEventListener("click", () => {
        curve.visible = !curve.visible;
        renderCurvesList();
        graphCanvas.setCurves([...curves]);
      });
      const inp = row.querySelector("input")!;
      inp.addEventListener("input", () => {
        curve.expression = inp.value;
        if (curveInputDebounce !== null) clearTimeout(curveInputDebounce);
        curveInputDebounce = window.setTimeout(() => {
          syncCurvesAndDetect();
        }, 120);
      });
      inp.addEventListener("change", () => {
        curve.expression = inp.value;
        syncCurvesAndDetect();
      });
      row.querySelector(".curve-del-btn")!.addEventListener("click", () => {
        curves.splice(idx, 1);
        renderCurvesList();
        syncCurvesAndDetect();
      });
      curveListEl.appendChild(row);
    });
  };

  const plotExpressionInGraph = async (expr: string, replaceAll = false) => {
    if (replaceAll) {
      curves.length = 0;
    }
    const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
    curves.push({ id: `c_${Date.now()}`, expression: expr, color, visible: true });
    renderCurvesList();
    switchModeTab("graph");
    if (isTauriRuntime()) {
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
    }
    renderParamsList();
    renderParamDetectBar();
    pushGraphParamsToCanvas();
    graphCanvas.setCurves([...curves]);
  };

  document.querySelectorAll<HTMLButtonElement>(".graph-preset-chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      const expr = chip.dataset.gpreset;
      if (expr) {
        void plotExpressionInGraph(expr, true);
        showToast(`Preset dimuat: y = ${expr}`);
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

  if (!isTauriRuntime()) {
    const errEl = document.getElementById("board-error");
    if (errEl) {
      errEl.textContent = "Jalankan via `npm run tauri dev` agar mesin Rust mathra-core aktif.";
    }
    return;
  }

  // Overlay popovers management (ignores MathLive virtual keyboard and Keypad when editing inline!).
  let activeOverlay: HTMLElement | null = null;
  let activeInlineMathField: MathfieldElement | null = null;
  const closeOverlay = () => {
    if (activeOverlay) {
      activeOverlay.remove();
      activeOverlay = null;
    }
    activeInlineMathField = null;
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
        !target?.closest(".ML__keyboard, .ML__popover, .quick-add-pop")
      ) {
        setPeekOpen(false);
      }
    }
    if (!activeOverlay) return;
    if (activeOverlay.contains(target)) return;
    if (target?.closest(".ML__keyboard, .ML__popover, .ML__virtual-keyboard-toggle, math-field")) {
      return;
    }
    // Keep card editors open when tapping keypad tabs or keys.
    if (
      activeOverlay.classList.contains("quick-add-pop") &&
      target?.closest("#keypad-sidebar, #edge-reveal-tab")
    ) {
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
      if (boardWidgets.some((w) => w.fullscreen)) {
        for (const w of boardWidgets) w.fullscreen = false;
        syncBoardWidgetsDom();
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

  // Inline card title editor (`block.title`, separate from math variable `label`).
  const openInlineCardTitleEditor = (block: MathBlock, anchorRect: DOMRect) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left, 12, Math.max(12, window.innerWidth - 330))}px`;
    pop.style.top = `${clamp(anchorRect.top, 64, Math.max(64, window.innerHeight - 96))}px`;
    pop.innerHTML = `
      <input class="text-input" data-title-inp="1" style="width:185px" maxlength="36" placeholder="Mis. No 1, Soal Budi..." value="${escapeHtml(block.title ?? "")}" />
      <button class="btn-primary" data-tsave="1" type="button">Simpan</button>
      ${block.title ? `<button class="btn-subtle" data-tclear="1" type="button" title="Hapus judul khusus">Reset</button>` : ""}
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const inp = pop.querySelector<HTMLInputElement>("[data-title-inp]")!;
    const commit = async (val: string | null) => {
      closeOverlay();
      try {
        const next = await upsertBoardBlock({
          ...block,
          title: val && val.trim() ? val.trim() : null,
        });
        renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-tsave]")?.addEventListener("click", () => void commit(inp.value));
    pop.querySelector("[data-tclear]")?.addEventListener("click", () => void commit(null));
    inp.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit(inp.value);
      } else if (ke.key === "Escape") {
        closeOverlay();
      }
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => {
      inp.focus();
      inp.select();
    });
  };

  // Fixed inline note editor (`is_note` sticky text cards, skipped by math DAG).
  const openInlineNoteEditor = (
    existing: MathBlock | null,
    worldX: number,
    worldY: number,
    anchorRect?: DOMRect,
  ) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop note-editor-pop";
    const left = anchorRect
      ? clamp(anchorRect.left, 12, Math.max(12, window.innerWidth - 330))
      : clamp(Math.round(window.innerWidth * 0.5 - 160), 12, Math.max(12, window.innerWidth - 330));
    const top = anchorRect
      ? clamp(anchorRect.top, 64, Math.max(64, window.innerHeight - 170))
      : clamp(Math.round(window.innerHeight * 0.34), 64, Math.max(64, window.innerHeight - 170));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.innerHTML = `
      <textarea class="text-input note-textarea" rows="3" placeholder="Tulis catatan, judul soal, atau keterangan...">${escapeHtml(existing?.expression ?? "")}</textarea>
      <div class="note-editor-foot">
        <span class="note-editor-hint">Shift+Enter baris baru · Enter simpan</span>
        <div style="display:flex;gap:6px">
          <button class="btn-subtle" data-ncancel="1" type="button">Batal</button>
          <button class="btn-primary" data-nsave="1" type="button">Simpan</button>
        </div>
      </div>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const ta = pop.querySelector<HTMLTextAreaElement>("textarea")!;
    const save = async () => {
      const txt = ta.value.trim();
      closeOverlay();
      if (!txt) return;
      try {
        const next = await upsertBoardBlock({
          id: existing?.id ?? `note_${Date.now()}`,
          x: existing?.x ?? worldX,
          y: existing?.y ?? worldY,
          label: null,
          expression: txt,
          history_trail: [],
          on_board: true,
          is_answer: false,
          is_note: true,
          color_tag: existing?.color_tag ?? "amber",
        });
        renderBoard(next);
        canvas.scheduleViewportSync();
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ncancel]")?.addEventListener("click", () => closeOverlay());
    pop.querySelector("[data-nsave]")?.addEventListener("click", () => void save());
    ta.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter" && !ke.shiftKey) {
        ke.preventDefault();
        void save();
      } else if (ke.key === "Escape") {
        closeOverlay();
      }
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => ta.focus());
  };

  document.getElementById("btn-add-card-quick")?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    closeOverlay();
    if (isNarrowScreen()) boardToolsDock?.classList.remove("is-peek");
    const r = stage.getBoundingClientRect();
    const wx = canvas.screenToWorldX(r.width * 0.5 - 90);
    const wy = canvas.screenToWorldY(r.height * 0.34);

    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(Math.round(r.left + r.width * 0.5 - 165), 12, window.innerWidth - 340)}px`;
    pop.style.top = `${clamp(Math.round(r.top + 68), 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <div class="math-input-wrap" style="width:205px">
        <math-field inputmode="none" placeholder="2x + 5 = 15"></math-field>
      </div>
      <button class="btn-subtle" data-qkbd="1" type="button" title="Buka simbol">∑</button>
      <button class="btn-primary" data-qadd="1" type="button">Taruh</button>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;

    const qmf = pop.querySelector("math-field") as MathfieldElement;
    qmf.mathVirtualKeyboardPolicy = "manual";
    activeInlineMathField = qmf;

    const submit = async () => {
      const expr = (qmf.value ?? "").trim();
      closeOverlay();
      if (!expr) return;
      const next = await upsertBoardBlock({
        id: `blk_${Date.now()}`,
        x: wx,
        y: wy,
        label: null,
        expression: expr,
        history_trail: [],
        on_board: true,
        is_answer: false,
      });
      renderBoard(next);
      canvas.scheduleViewportSync();
    };
    pop.querySelector("[data-qkbd]")!.addEventListener("click", (ke) => {
      ke.stopPropagation();
      qmf.focus();
      window.mathVirtualKeyboard?.show();
    });
    pop.querySelector("[data-qadd]")!.addEventListener("click", () => void submit());
    qmf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void submit();
      } else if (ke.key === "Escape") {
        closeOverlay();
      }
    });
    pop.addEventListener("click", (pe) => pe.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => qmf.focus());
  });

  document.getElementById("btn-add-note")?.addEventListener("click", () => {
    const r = stage.getBoundingClientRect();
    const wx = canvas.screenToWorldX(r.width * 0.5 - 100);
    const wy = canvas.screenToWorldY(r.height * 0.36);
    if (isNarrowScreen()) boardToolsDock?.classList.remove("is-peek");
    openInlineNoteEditor(null, wx, wy);
  });

  // Append inline editor to DOM before setting MathfieldElement value.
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
    activeInlineMathField = emf;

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

  // Inline double-click editor for a single number or atom inside a card.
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
    activeInlineMathField = qmf;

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
    // Clamp popover position using rendered dimensions so it stays inside the viewport.
    const pRect = pop.getBoundingClientRect();
    pop.style.left = `${Math.round(clamp(clientX - pRect.width * 0.5, 12, Math.max(12, window.innerWidth - pRect.width - 12)))}px`;
    pop.style.top = `${Math.round(clamp(clientY - 30, 58, Math.max(58, window.innerHeight - pRect.height - 12)))}px`;
    activeOverlay = pop;
  };

  // Interactive 5-Tab Draggable Keypad bindings (Tap-to-Type OR Drag-to-Board / Card / Sub-Term!).
  keypadSidebar.querySelectorAll<HTMLButtonElement>(".pad-key").forEach((key) => {
    key.addEventListener("pointerdown", (pe) => {
      if (pe.button === 2) return;
      pe.stopPropagation();
      // Keep inline `Ubah isi` / `Buat kartu` popover open so Keypad taps type straight into it.
      if (!activeInlineMathField) {
        closeOverlay();
      }

      const action = key.dataset.action;
      if (action) {
        const targetMf = activeInlineMathField ?? mf;
        if (targetMf) {
          if (action === "backspace") {
            targetMf.executeCommand("deleteBackward");
          } else if (action === "clear") {
            targetMf.setValue("");
          }
          targetMf.focus();
        }
        return;
      }

      const seed = key.dataset.seed;
      const tapVal = key.dataset.tap;
      const unitKey = key.dataset.unit;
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
          ghost.textContent = tf || matop ? `Terapkan ${sym}` : unitKey ? `Satuan ${sym}` : sym;
          document.body.appendChild(ghost);
          if (tf) {
            spatialLayer.classList.add("dragging-transform");
          }
          // Fade overlay while dragging so drop targets remain visible.
          if (isAutoHide) {
            keypadSidebar.classList.add("is-drag-ghosting");
          }
          if (activeOverlay?.classList.contains("quick-add-pop")) {
            activeOverlay.classList.add("is-drag-ghosting");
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
                : unitKey
                  ? `Pasang satuan ${sym}`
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
        keypadSidebar.classList.remove("is-drag-ghosting");
        activeOverlay?.classList.remove("is-drag-ghosting");
        clearMergeHighlights();

        const wasDrag = ghost !== null;
        if (ghost) ghost.remove();

        // Tap inserts into active inline editor or main composer input.
        if (!wasDrag) {
          const targetMf = activeInlineMathField ?? mf;
          if (targetMf) {
            if (tapVal) {
              targetMf.insert(tapVal);
            } else if (seed) {
              targetMf.insert(seed);
            } else if (matop) {
              targetMf.insert(`${matop}(#0)`);
            } else if (op) {
              const map = { add: "+", sub: "-", mul: "\\cdot ", div: "/", pow: "^" };
              targetMf.insert(map[op]);
            } else if (tf === "sqrt") {
              targetMf.insert("\\sqrt{#0}");
            } else if (tf === "square") {
              targetMf.insert("^2");
            } else if (tf === "cube") {
              targetMf.insert("^3");
            } else if (tf === "abs") {
              targetMf.insert("\\left|#0\\right|");
            } else if (tf === "reciprocal") {
              targetMf.insert("\\frac{1}{#0}");
            } else if (tf === "negate") {
              targetMf.insert("-");
            } else if (tf === "percent") {
              targetMf.insert("\\%");
            } else if (tf) {
              targetMf.insert(`${tf}(#0)`);
            }
            targetMf.focus();
          }
          return;
        }

        const stageRect = stage.getBoundingClientRect();
        const insideStage =
          ue.clientX >= stageRect.left &&
          ue.clientX <= stageRect.right &&
          ue.clientY >= stageRect.top &&
          ue.clientY <= stageRect.bottom;

        // Unit chip dragged onto an existing card or empty board.
        if (unitKey) {
          if (hoverCard?.dataset.id) {
            try {
              renderBoard(await attachBlockUnit(hoverCard.dataset.id, unitKey));
              canvas.scheduleViewportSync();
              showToast(`Satuan ${sym} dipasang ke kartu`);
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const unitSeedVal =
              unitKey === "km" || unitKey === "m" || unitKey === "L" || unitKey === "m3" || unitKey === "kg"
                ? "1"
                : unitKey === "mL"
                  ? "500"
                  : "10";
            const next = await upsertBoardBlock({
              id: `unit_${Date.now()}`,
              x: canvas.screenToWorldX(ue.clientX - stageRect.left - 70),
              y: canvas.screenToWorldY(ue.clientY - stageRect.top - 32),
              label: null,
              expression: `${unitSeedVal}${tapVal ?? `\\text{${unitKey}}`}`,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            renderBoard(next);
            canvas.scheduleViewportSync();
          }
          return;
        }

        // Matrix operator (`det`, `inv`, `transpose`) dropped on card or empty board.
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

        // Function chip dropped on a sub-term or whole card.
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
              percent: "25%",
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

        // Binary operator (`+`, `-`, `*`, `/`, `^`) dropped on card or empty board.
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

        // Seed chip dropped on board or card.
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

    const isMobileSheet = window.innerWidth <= 720;
    const menu = document.createElement("div");
    menu.className = isMobileSheet
      ? "context-menu ctx-cascading is-bottom-sheet"
      : "context-menu ctx-cascading";
    const sheetHeadPreview = block.title?.trim() || block.label?.trim() || block.expression.slice(0, 42);
    if (!isMobileSheet) {
      menu.style.left = `${clamp(clientX, 10, Math.max(10, window.innerWidth - 260))}px`;
      menu.style.top = `${clamp(clientY, 58, Math.max(58, window.innerHeight - 240))}px`;
    } else {
      const sheetHead = document.createElement("div");
      sheetHead.className = "mobile-sheet-head";
      sheetHead.innerHTML = `
        <div class="mobile-sheet-handle" aria-hidden="true"></div>
        <div class="mobile-sheet-title-row">
          <span class="mobile-sheet-title">${escapeHtml(sheetHeadPreview)}</span>
          <button class="card-menu-btn" type="button" aria-label="Tutup menu">×</button>
        </div>
      `;
      sheetHead.querySelector("button")?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        closeOverlay();
      });
      menu.appendChild(sheetHead);
    }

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
        if (isMobileSheet || window.innerWidth <= 640) {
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
        // Shift submenu upward when near the bottom edge of the screen.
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
        if (!isMobileSheet && pe.pointerType !== "touch" && window.innerWidth > 640) {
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

    // 0. Compact Card Color Picker (5 presets + Netral + Custom Color Picker with smooth lighting!)
    const colorRow = document.createElement("div");
    colorRow.className = "ctx-color-row";
    const cardColorOpts: { id: string | null; label: string; sw: string }[] = [
      { id: null, label: "Netral", sw: "transparent" },
      { id: "cyan", label: "Biru", sw: "#0284c7" },
      { id: "emerald", label: "Hijau", sw: "#10b981" },
      { id: "amber", label: "Kuning", sw: "#f59e0b" },
      { id: "rose", label: "Pink", sw: "#ec4899" },
      { id: "violet", label: "Ungu", sw: "#8b5cf6" },
    ];
    const isCustomCardHex = Boolean(block.color_tag && /^#[0-9a-fA-F]{6}$/.test(block.color_tag));
    colorRow.innerHTML =
      `<span class="ctx-color-lbl">Warna</span>` +
      cardColorOpts
        .map(
          (o) =>
            `<button type="button" class="ctx-color-dot ${(block.color_tag ?? null) === o.id ? "is-on" : ""} ${o.id === null ? "is-none" : ""}" data-card-color="${o.id ?? ""}" style="--dot:${o.sw}" title="${o.label}" aria-label="Warna ${o.label}"></button>`,
        )
        .join("") +
      `<label class="ctx-color-custom ${isCustomCardHex ? "is-on" : ""}" title="Pilih warna kartu kustom"><input type="color" data-card-custom-hex value="${escapeHtml(isCustomCardHex ? block.color_tag! : "#f472b6")}" aria-label="Warna kartu kustom" /><span>+</span></label>`;

    const applyBlockColorAndLinkedAnswers = async (nextTag: string | null) => {
      let snap = await upsertBoardBlock({ ...block, color_tag: nextTag });
      const linkedAnswers = snap.blocks.filter(
        (b) => b.on_board && b.is_answer && b.source_block_id === block.id,
      );
      for (const ans of linkedAnswers) {
        snap = await upsertBoardBlock({ ...ans, color_tag: nextTag });
      }
      renderBoard(snap);
    };

    colorRow.querySelectorAll<HTMLButtonElement>("[data-card-color]").forEach((dotBtn) => {
      dotBtn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        const tag = dotBtn.dataset.cardColor || null;
        closeOverlay();
        try {
          await applyBlockColorAndLinkedAnswers(tag);
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    });
    const customHexInp = colorRow.querySelector<HTMLInputElement>("[data-card-custom-hex]");
    customHexInp?.addEventListener("click", (ce) => ce.stopPropagation());
    customHexInp?.addEventListener("change", async (ev) => {
      const hex = (ev.target as HTMLInputElement).value;
      closeOverlay();
      try {
        await applyBlockColorAndLinkedAnswers(hex);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    });
    menu.appendChild(colorRow);
    addSep();

    if (block.is_note) {
      addAction("Ganti judul", () => {
        const cardEl = spatialLayer.querySelector<HTMLElement>(
          `.board-card[data-id="${CSS.escape(block.id)}"]`,
        );
        const rect = cardEl
          ? cardEl.getBoundingClientRect()
          : new DOMRect(clientX, clientY, 220, 90);
        openInlineCardTitleEditor(block, rect);
      });
      addAction("Ubah catatan", () => {
        const cardEl = spatialLayer.querySelector<HTMLElement>(
          `.board-card[data-id="${CSS.escape(block.id)}"]`,
        );
        const rect = cardEl
          ? cardEl.getBoundingClientRect()
          : new DOMRect(clientX, clientY, 220, 90);
        openInlineNoteEditor(block, block.x, block.y, rect);
      });
      addAction("Duplikat catatan", async () => {
        try {
          const next = await upsertBoardBlock({
            ...block,
            id: `note_${Date.now()}`,
            x: block.x + 1.0,
            y: block.y - 0.8,
          });
          renderBoard(next);
          canvas.scheduleViewportSync();
          showToast("Catatan diduplikat");
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addAction("Hubungkan ke...", () => {
        startConnectMode("block", block.id, block.title?.trim() || "Catatan");
      });
      addAction("Salin teks catatan", () =>
        copyTextToClipboard(block.expression, "Teks catatan disalin"),
      );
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
      if (isMobileSheet) {
        const backdrop = document.createElement("div");
        backdrop.className = "mobile-sheet-backdrop";
        backdrop.addEventListener("click", () => closeOverlay());
        backdrop.appendChild(menu);
        document.body.appendChild(backdrop);
        activeOverlay = backdrop;
      } else {
        document.body.appendChild(menu);
        const mRect = menu.getBoundingClientRect();
        menu.style.left = `${Math.round(clamp(clientX, 10, Math.max(10, window.innerWidth - mRect.width - 12)))}px`;
        menu.style.top = `${Math.round(clamp(clientY, 58, Math.max(58, window.innerHeight - mRect.height - 12)))}px`;
        activeOverlay = menu;
      }
      return;
    }

    // 1. Primary quick actions (stay right at the top level)
    addAction("Ganti judul", () => {
      const cardEl = spatialLayer.querySelector<HTMLElement>(
        `.board-card[data-id="${CSS.escape(block.id)}"]`,
      );
      const rect = cardEl
        ? cardEl.getBoundingClientRect()
        : new DOMRect(clientX, clientY, 200, 80);
      openInlineCardTitleEditor(block, rect);
    });

    addAction("Ubah isi", () => {
      const cardEl = spatialLayer.querySelector<HTMLElement>(
        `.board-card[data-id="${CSS.escape(block.id)}"]`,
      );
      const rect = cardEl
        ? cardEl.getBoundingClientRect()
        : new DOMRect(clientX, clientY, 200, 80);
      openInlineCardEditor(block, rect);
    });

    addAction("Duplikat kartu", async () => {
      try {
        const next = await upsertBoardBlock({
          id: `dup_${Date.now()}`,
          x: block.x + 1.1,
          y: block.y - 0.9,
          label: null,
          title: block.title ?? null,
          color_tag: block.color_tag ?? null,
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

    addAction("Hubungkan ke...", () => {
      startConnectMode(
        "block",
        block.id,
        block.title?.trim() || (block.is_answer ? "Kartu hasil" : "Kartu soal"),
      );
    });

    if (!block.is_answer && (ev?.status === "function_x" || /\bx\b/.test(block.expression))) {
      addAction("Plot di Grafik", () => {
        void plotExpressionInGraph(block.expression, false);
        showToast("Kurva dikirim ke tab Grafik");
      });
    }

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

    if (block.source_block_id) {
      addAction("Putus jalur dari soal", () => {
        void detachAnswerCardLink(block);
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
            const sameSourceCount = floatingSteps.filter(
              (s) => s.sourceBlockId === block.id,
            ).length;
            let bodyHtml = "";
            let title = m.title;
            let summaryText = "";
            let fullStepsText = "";
            let playerSteps = 0;
            let playerCaptions: string[] | undefined;

            if (m.id === "unit_steps") {
              const uvis = await evaluateUnitVisual(block.expression, null);
              title = `Konversi & hitung satuan = ${uvis.display}`;
              summaryText = uvis.display;
              bodyHtml = renderUnitVisualMarkup(block.expression, uvis);
              fullStepsText = [
                `${block.expression} = ${uvis.display}`,
                ...uvis.steps.map(([d, l], i) => `${i + 1}. ${d}: ${l}`),
              ].join("\n");
            } else {
            const out = await generateBlockSteps(block.expression, m.id);
            title = out.method_title;

            if (out.kind === "porogapit") {
              title = `${out.method_title} = ${out.formatted_quotient}`;
              summaryText = out.formatted_quotient;
              fullStepsText = `${block.expression} = ${out.formatted_quotient}`;
              playerCaptions = porogapitStepCaptions(out.trace);
              playerSteps = playerCaptions.length;
              const absDiv = out.trace.divisor.replace(/^-/, "");
              const seenMul = new Set<string>();
              const mulBranchBtns: string[] = [];
              for (const s of out.trace.steps) {
                const d = s.quotient_digit;
                if (d <= 0) continue;
                const key = `${absDiv}x${d}`;
                if (seenMul.has(key)) continue;
                seenMul.add(key);
                if (absDiv.length >= 2 || Number(s.product) >= 10) {
                  mulBranchBtns.push(
                    `<button class="explain-branch-btn" data-mul-branch-a="${escapeHtml(absDiv)}" data-mul-branch-b="${d}" type="button" title="Lihat rincian simpanan per digit untuk ${d} × ${escapeHtml(absDiv)}">${ICON_BRANCH_SVG}<span>Rincian ${d} × ${escapeHtml(absDiv)} = ${escapeHtml(s.product)}</span></button>`,
                  );
                }
              }
              const mulStrip =
                mulBranchBtns.length > 0
                  ? `<div class="poro-mul-branches"><span class="poro-mul-lbl">Pecah perkalian per digit:</span><div class="explain-branch-row">${mulBranchBtns.join("")}</div></div>`
                  : "";
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame">${renderPorogapitSvg(out.trace, out.formatted_quotient)}</div>${mulStrip}`,
                true,
              );
            } else if (out.kind === "column_mul") {
              title = `${out.method_title} = ${out.trace.final_product}`;
              summaryText = out.trace.final_product;
              fullStepsText = `${block.expression} = ${out.trace.final_product}`;
              const spSteps = buildColumnMulSpotlightSteps(
                out.trace.multiplicand,
                out.trace.multiplier,
              );
              playerCaptions = spSteps.map((s) => s.caption);
              playerSteps = playerCaptions.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame" data-carry-spotlight="1" data-carry-a="${escapeHtml(out.trace.multiplicand)}" data-carry-b="${escapeHtml(out.trace.multiplier)}">${renderColumnMulSpotlightHtml(out.trace.multiplicand, out.trace.multiplier, 0, false)}</div>`,
                true,
              );
            } else if (
              out.kind === "steps_list" &&
              (m.id === "add_bersusun" || m.id === "sub_bersusun")
            ) {
              const opKind: AddSubOp = m.id === "add_bersusun" ? "add" : "sub";
              const rawPair = (out.steps[0]?.left_latex || block.expression).trim();
              const pairMatch = rawPair.match(/^(\d+)\s*[+\-−]\s*(\d+)$/);
              if (pairMatch) {
                const aS = pairMatch[1];
                const bS = pairMatch[2];
                const asRes = computeDigitAddSub(aS, bS, opKind);
                title = `${out.method_title} = ${asRes.finalResult}`;
                summaryText = asRes.finalResult;
                fullStepsText = [
                  `${aS} ${opKind === "add" ? "+" : "-"} ${bS} = ${asRes.finalResult}`,
                  ...asRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = asRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-addsub-spotlight="1" data-as-a="${escapeHtml(aS)}" data-as-b="${escapeHtml(bS)}" data-as-op="${opKind}">${renderAddSubSpotlightHtml(aS, bS, opKind, 0, false)}</div>`,
                  true,
                );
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
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, `<div class="steps-list">${rows}</div>`, false);
                summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (
              m.id === "nt_prime_factor" &&
              (out.kind === "algebra_visual" || out.kind === "steps_list")
            ) {
              const rawNum = (ev?.ok && ev.display ? ev.display : block.expression).trim();
              const parsedN = /^\d+$/.test(rawNum) ? Number(rawNum) : NaN;
              if (Number.isInteger(parsedN) && parsedN >= 2 && parsedN <= 1_000_000_000) {
                const tree = buildPrimeFactorTree(parsedN);
                title = `Pohon Faktor Prima = ${tree.formattedPow}`;
                summaryText = tree.formattedPow;
                fullStepsText = [
                  `${tree.n} = ${tree.formattedPow}`,
                  ...tree.captions.map((c, i) => `${i + 1}. ${c}`),
                ].join("\n");
                playerCaptions = tree.captions;
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-prime-spotlight="1" data-prime-n="${tree.n}">${renderPrimeTreeSpotlightHtml(tree.n, 0, false)}</div>`,
                  true,
                );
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
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, `<div class="steps-list">${rows}</div>`, false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "frac_visual_op") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const fm = rawEnc.match(/^(-?\d+)\/(\d+)\s+([+\-*/])\s+(-?\d+)\/(\d+)$/);
              if (fm) {
                const n1 = Number(fm[1]);
                const d1 = Number(fm[2]);
                const fop: FracOp =
                  fm[3] === "+" ? "add" : fm[3] === "-" ? "sub" : fm[3] === "*" ? "mul" : "div";
                const n2 = Number(fm[4]);
                const d2 = Number(fm[5]);
                const fRes = computeFractionOp(n1, d1, fop, n2, d2);
                title = `Operasi Pecahan = ${fRes.finalDisplay}`;
                summaryText = fRes.finalDisplay;
                fullStepsText = [
                  `${block.expression} = ${fRes.finalDisplay}`,
                  ...fRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = fRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-frac-spotlight="1" data-fn1="${n1}" data-fd1="${d1}" data-fop="${fop}" data-fn2="${n2}" data-fd2="${d2}">${renderFractionSpotlightHtml(n1, d1, fop, n2, d2, 0, false)}</div>`,
                  true,
                );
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
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, `<div class="steps-list">${rows}</div>`, false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "sqrt_simplify") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const sm = rawEnc.match(/^sqrt\((\d+)\)$/);
              const parsedN = sm ? Number(sm[1]) : NaN;
              if (Number.isInteger(parsedN) && parsedN >= 2 && parsedN <= 1_000_000_000) {
                const sRes = computeSqrtSimplify(parsedN);
                title = `Sederhanakan √${sRes.n} = ${sRes.display}`;
                summaryText = sRes.display;
                fullStepsText = [
                  `√${sRes.n} = ${sRes.display}`,
                  ...sRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = sRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-sqrt-spotlight="1" data-sqrt-n="${sRes.n}">${renderSqrtSpotlightHtml(sRes.n, 0, false)}</div>`,
                  true,
                );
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
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, `<div class="steps-list">${rows}</div>`, false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "exp_laws") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseExpLawPayload(rawEnc);
              if (spec) {
                const eRes = computeExpLaws(spec);
                title = `Sifat Pangkat = ${eRes.exactDisplay}`;
                summaryText = eRes.exactDisplay;
                fullStepsText = [
                  `${eRes.origExprText} = ${eRes.combinedExprText} = ${eRes.exactDisplay}`,
                  ...eRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = eRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-explaw-spotlight="1" data-explaw-payload="${escapeHtml(rawEnc)}">${renderExpLawsSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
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
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, `<div class="steps-list">${rows}</div>`, false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "rad_ops") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseRadOpPayload(rawEnc);
              if (spec) {
                const c = computeRadOp(spec);
                title = `Operasi Akar = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-rad-spotlight="1" data-rad-payload="${escapeHtml(rawEnc)}">${renderRadOpSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "log_laws") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseLogLawPayload(rawEnc);
              if (spec) {
                const c = computeLogLaw(spec);
                title = `Sifat Logaritma = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-log-spotlight="1" data-log-payload="${escapeHtml(rawEnc)}">${renderLogLawSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "dec_bersusun") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseDecOpPayload(rawEnc);
              if (spec) {
                const c = computeDecOp(spec);
                title = `Desimal Bersusun = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-dec-spotlight="1" data-dec-payload="${escapeHtml(rawEnc)}">${renderDecOpSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "dist_factor") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseDistFactorPayload(rawEnc);
              if (spec) {
                const c = computeDistFactor(spec);
                title = `Faktor Persekutuan = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-dist-spotlight="1" data-dist-payload="${escapeHtml(rawEnc)}">${renderDistFactorSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "fact_comb") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseFactCombPayload(rawEnc);
              if (spec) {
                const c = computeFactComb(spec);
                title = `Coret Faktorial = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-fact-spotlight="1" data-fact-payload="${escapeHtml(rawEnc)}">${renderFactCombSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "nt_sengkedan") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseSengkedanPayload(rawEnc);
              if (spec) {
                const c = computeSengkedan(spec);
                title = `Tabel Sengkedan: ${c.origText} = ${c.targetDisplay}`;
                summaryText = c.targetDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.targetDisplay} (FPB = ${spec.fpb}, KPK = ${spec.kpk})`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-sengkedan-spotlight="1" data-sengkedan-payload="${escapeHtml(rawEnc)}">${renderSengkedanSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "pct_visual") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parsePercentPayload(rawEnc);
              if (spec) {
                const c = computePercentOp(spec);
                title = `Persentase Visual = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-pct-spotlight="1" data-pct-payload="${escapeHtml(rawEnc)}">${renderPercentSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "series_expand") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseSeriesPayload(rawEnc);
              if (spec) {
                const c = computeSeriesExpand(spec);
                title = `${spec.kind === "prod" ? "Uraian Produk" : "Uraian Sigma"} = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-series-spotlight="1" data-series-payload="${escapeHtml(rawEnc)}">${renderSeriesSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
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
            } else if (out.kind === "human_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderHumanVisualStage(out.visual, renderKatexHtml);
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
            } else if (out.kind === "radix_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderRadixVisualStage(out.visual);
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
              const linalgVisualHtml = renderAdvancedLinalgVisual(m.id, block.expression);
              playerSteps = out.steps.length + (hasConclude ? 0 : 1);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${linalgVisualHtml}<div class="steps-list">${rows}${footerRow}</div>`,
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
    if (isMobileSheet) {
      // Auto-expand the primary method branch on narrow screens.
      if (allBranches.length > 0 && methods.length > 0 && !block.is_answer) {
        allBranches[0].classList.add("is-open");
      }
      const backdrop = document.createElement("div");
      backdrop.className = "mobile-sheet-backdrop";
      backdrop.addEventListener("click", () => closeOverlay());
      backdrop.appendChild(menu);
      document.body.appendChild(backdrop);
      activeOverlay = backdrop;
    } else {
      document.body.appendChild(menu);
      // Clamp menu coordinates to viewport bounds.
      const mRect = menu.getBoundingClientRect();
      const safeX = clamp(clientX, 10, Math.max(10, window.innerWidth - mRect.width - 12));
      const safeY = clamp(clientY, 58, Math.max(58, window.innerHeight - mRect.height - 12));
      menu.style.left = `${Math.round(safeX)}px`;
      menu.style.top = `${Math.round(safeY)}px`;
      activeOverlay = menu;
    }
  };

  // Right-click on empty board background opens the quick-add menu at cursor.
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
      activeInlineMathField = qmf;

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

    addItem("Buat catatan di sini", () => {
      openInlineNoteEditor(
        null,
        dropWorldX,
        dropWorldY,
        new DOMRect(e.clientX - 130, e.clientY - 24, 280, 120),
      );
    });

    addItem("Tempel di sini", () => {
      void (async () => {
        const raw = await readTextFromClipboard();
        const trimmed = raw.trim();
        if (!trimmed) {
          openQuickPastePopover(dropWorldX, dropWorldY);
          return;
        }
        if (isProseOrStepsText(trimmed)) {
          const noteText = trimmed.length > 2000 ? `${trimmed.slice(0, 1997)}...` : trimmed;
          const next = await upsertBoardBlock({
            id: `note_${Date.now()}`,
            x: dropWorldX,
            y: dropWorldY,
            label: null,
            expression: noteText,
            history_trail: [],
            on_board: true,
            is_answer: false,
            is_note: true,
            title: "Catatan langkah",
          });
          renderBoard(next);
          canvas.scheduleViewportSync();
          showToast("Langkah ditempel sebagai kartu catatan");
          return;
        }
        const text = normalizePastedMathText(trimmed);
        if (!text) {
          openQuickPastePopover(dropWorldX, dropWorldY);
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

    // Cascading submenus for empty-board context menu.
    menu.classList.add("ctx-cascading");
    const bgBranches: HTMLElement[] = [];
    const addSubItem = (sub: HTMLElement, label: string, fn: () => void) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ctx-item";
      btn.textContent = label;
      btn.addEventListener("click", (ce) => {
        ce.stopPropagation();
        closeOverlay();
        fn();
      });
      sub.appendChild(btn);
    };
    const createBgBranch = (label: string, badge?: string, extraSubClass?: string) => {
      const branch = document.createElement("div");
      branch.className = "ctx-branch";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "ctx-item ctx-branch-trigger";
      trigger.innerHTML = `<span class="ctx-branch-label">${escapeHtml(label)}${badge ? ` <em class="ctx-branch-count">${escapeHtml(badge)}</em>` : ""}</span><span class="ctx-branch-caret">▸</span>`;
      const sub = document.createElement("div");
      sub.className = extraSubClass ? `ctx-submenu ${extraSubClass}` : "ctx-submenu";
      const openBranch = () => {
        for (const other of bgBranches) {
          if (other !== branch) other.classList.remove("is-open");
        }
        branch.classList.add("is-open");
        if (window.innerWidth > 640) {
          sub.style.top = "-4px";
          const mRect = menu.getBoundingClientRect();
          const subW = sub.offsetWidth || 260;
          const fitsRight = mRect.right + subW + 14 <= window.innerWidth;
          sub.classList.toggle("flip-left", !fitsRight);
          // Clamp vertical position so tall submenus never clip off the bottom of the screen.
          const sRect = sub.getBoundingClientRect();
          const bottomOverflow = sRect.bottom - (window.innerHeight - 12);
          if (bottomOverflow > 0) {
            const bRect = branch.getBoundingClientRect();
            const minTop = 58 - bRect.top;
            const shifted = Math.max(minTop, -4 - bottomOverflow);
            sub.style.top = `${Math.round(shifted)}px`;
          }
        }
      };
      branch.addEventListener("pointerenter", (pe) => {
        if (pe.pointerType !== "touch" && window.innerWidth > 640) openBranch();
      });
      trigger.addEventListener("click", (ce) => {
        ce.stopPropagation();
        if (branch.classList.contains("is-open")) branch.classList.remove("is-open");
        else openBranch();
      });
      branch.appendChild(trigger);
      branch.appendChild(sub);
      menu.appendChild(branch);
      bgBranches.push(branch);
      return sub;
    };

    const widgetSub = createBgBranch("Tambah widget", "10", "ctx-submenu-widgets");
    const addWidgetGroup = (
      title: string,
      items: [string, StatWidgetKind][],
    ) => {
      const col = document.createElement("div");
      col.className = "ctx-widget-group";
      const hdr = document.createElement("div");
      hdr.className = "ctx-widget-group-title";
      hdr.textContent = title;
      col.appendChild(hdr);
      for (const [label, kind] of items) {
        addSubItem(col, label, () => spawnStatWidget(kind, dropWorldX, dropWorldY));
      }
      widgetSub.appendChild(col);
    };
    addWidgetGroup("Geometri", [
      ["Vektor & Geometri 2D", "vector2d"],
      ["Bangun Datar 2D & Pythagoras", "plane2d"],
      ["Bangun Ruang 3D", "solid3d"],
    ]);
    addWidgetGroup("Satuan & Sistem Bilangan", [
      ["Konverter & Hitung Satuan", "units"],
      ["Lab Biner, Hexa & Bitwise", "radix"],
    ]);
    addWidgetGroup("Statistika & Data", [
      ["Diagram Lingkaran & Batang", "pie"],
      ["Ringkasan Data & Box Plot", "summary"],
      ["Distribusi Normal (z-score)", "normal"],
      ["Uji Hipotesis t-Test", "ttest"],
      ["Regresi Polinomial", "regression"],
    ]);

    const boardSub = createBgBranch("Tampilan & papan");
    addSubItem(boardSub, boardBg === "grid" ? "Latar polos" : "Latar grid", () => btnBoardBg.click());
    addSubItem(boardSub, "Rapikan semua kartu", () => void tidyBoardLayout());
    addSubItem(boardSub, "Pas-kan semua ke layar", () => fitAllToBoard(true));
    addSubItem(boardSub, "Kembali ke tengah (100%)", () => canvas.resetView());
    addSubItem(boardSub, "Muat contoh soal", () => {
      void (async () => {
        renderBoard(await loadStarterExamples());
        canvas.scheduleViewportSync();
        showToast("4 kartu contoh dimuat ke papan");
      })();
    });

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

    if ((latestSnapshot?.blocks.length ?? 0) > 0 || floatingSteps.length > 0 || boardWidgets.length > 0) {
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
      for (const w of boardWidgets) w.onDestroy?.();
      boardWidgets.length = 0;
      renderFloatingSteps();
      syncBoardWidgetsDom();
      const next = await clearBoard();
      renderBoard(next);
      canvas.scheduleViewportSync();
      showToast("Papan dibersihkan. Klik Undo untuk kembalikan.");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  // Wire bulk actions inside the Kartu drawer (`Muat contoh`, `Tutup langkah`, & 2-click `Bersihkan`).
  document.getElementById("btn-load-examples")?.addEventListener("click", async () => {
    try {
      renderBoard(await loadStarterExamples());
      canvas.scheduleViewportSync();
      toggleDrawer("none");
      showToast("4 kartu contoh dimuat ke papan");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  });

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
    const hasFs = floatingSteps.some((s) => s.fullscreen) || boardWidgets.some((w) => w.fullscreen);
    if (hasFs && !stepFsBackdrop) {
      stepFsBackdrop = document.createElement("div");
      stepFsBackdrop.className = "step-fs-backdrop";
      stepFsBackdrop.addEventListener("click", () => {
        for (const item of floatingSteps) {
          item.fullscreen = false;
        }
        for (const w of boardWidgets) {
          w.fullscreen = false;
        }
        renderFloatingSteps();
        syncBoardWidgetsDom();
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
      el.classList.remove("is-vector-zoom");
      (el.style as CSSStyleDeclaration & { zoom: string }).zoom = "";
      el.style.transform = "";
      el.style.zIndex = "";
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

  const renderUnitStepRowsHtml = (steps: [string, string][]): string =>
    steps
      .map(
        ([desc, latex]) => `
        <div class="step-row">
          <span class="step-desc">${escapeHtml(desc)}</span>
          <div>${renderKatexHtml(latex)}</div>
        </div>`,
      )
      .join("");

  const renderUnitVisualMarkup = (expr: string, uvis: UnitVisualDto): string => {
    const pills = uvis.available_units
      .map(
        (u) =>
          `<button class="unit-target-pill${u === uvis.output_unit_key ? " active" : ""}" data-unit-pick="${escapeHtml(u)}" type="button">${escapeHtml(unitKeyDisplayLabel(u))}</button>`,
      )
      .join("");
    const stairSvg = renderUnitStaircaseSvg(
      uvis.dim_kind,
      uvis.source_units,
      uvis.output_unit_key,
    );
    const dimDiagramHtml = renderCompoundUnitDiagramHtml(uvis);
    return `
      <div class="unit-vis-root" data-unit-expr="${escapeHtml(expr)}" data-unit-target="${escapeHtml(uvis.output_unit_key)}" data-unit-latex="${escapeHtml(uvis.latex)}" data-unit-display="${escapeHtml(uvis.display)}">
        <div class="unit-vis-result-bar">
          <div class="unit-vis-result-val" data-unit-result="1">${renderKatexHtml(uvis.latex)}</div>
          <button class="btn-subtle unit-drop-ans-btn" data-unit-drop-ans="1" type="button" title="Taruh hasil dalam satuan terpilih sebagai kartu jawaban di papan">→ Kartu jawaban</button>
        </div>
        ${
          pills
            ? `<div class="unit-target-bar">
                <span class="unit-target-lbl">Hasil dalam:</span>
                <div class="unit-target-pills">${pills}</div>
              </div>`
            : ""
        }
        ${dimDiagramHtml}
        ${stairSvg ? `<div class="unit-stair-wrap" data-unit-stair="1">${stairSvg}</div>` : ""}
        <div class="steps-list" data-unit-steps-list="1">${renderUnitStepRowsHtml(uvis.steps)}</div>
        <div class="unit-vis-alt"${uvis.alt_note ? "" : " hidden"} data-unit-alt="1">${escapeHtml(uvis.alt_note ?? "")}</div>
      </div>
    `;
  };

  const mountUnitVisualCard = (el: HTMLElement, st: FloatingStepCard) => {
    const root = el.querySelector<HTMLElement>(".unit-vis-root");
    if (!root) return;
    const expr = root.dataset.unitExpr ?? "";
    if (!expr) return;

    const applyTargetUnit = async (unitKey: string) => {
      if (!unitKey) return;
      try {
        const next = await evaluateUnitVisual(expr, unitKey);
        root.dataset.unitTarget = next.output_unit_key;
        root.dataset.unitLatex = next.latex;
        root.dataset.unitDisplay = next.display;

        const resEl = root.querySelector<HTMLElement>("[data-unit-result]");
        if (resEl) resEl.innerHTML = renderKatexHtml(next.latex);

        root.querySelectorAll<HTMLButtonElement>("[data-unit-pick]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.unitPick === next.output_unit_key);
        });

        const stairEl = root.querySelector<HTMLElement>("[data-unit-stair]");
        if (stairEl) {
          stairEl.innerHTML = renderUnitStaircaseSvg(
            next.dim_kind,
            next.source_units,
            next.output_unit_key,
          );
        }

        const listEl = root.querySelector<HTMLElement>("[data-unit-steps-list]");
        if (listEl) listEl.innerHTML = renderUnitStepRowsHtml(next.steps);

        const altEl = root.querySelector<HTMLElement>("[data-unit-alt]");
        if (altEl) {
          altEl.textContent = next.alt_note ?? "";
          altEl.hidden = !next.alt_note;
        }

        const nextTitle = `Konversi & hitung satuan = ${next.display}`;
        st.title = nextTitle;
        st.summaryText = next.display;
        st.fullStepsText = [
          `${expr} = ${next.display}`,
          ...next.steps.map(([d, l], i) => `${i + 1}. ${d}: ${l}`),
        ].join("\n");
        const titleEl = el.querySelector<HTMLElement>(".step-float-title");
        if (titleEl) titleEl.textContent = nextTitle;
        st.bodyHtml = root.outerHTML;
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    root.addEventListener("click", (ce) => {
      const target = ce.target as HTMLElement | null;
      if (!target) return;
      const pickBtn = target.closest<HTMLButtonElement>("[data-unit-pick]");
      if (pickBtn?.dataset.unitPick) {
        ce.stopPropagation();
        void applyTargetUnit(pickBtn.dataset.unitPick);
        return;
      }
      const stairRung = target.closest<Element>("[data-stair-unit]");
      const stairUnit = stairRung?.getAttribute("data-stair-unit");
      if (stairUnit) {
        ce.stopPropagation();
        void applyTargetUnit(stairUnit);
        return;
      }
      const dropBtn = target.closest<HTMLButtonElement>("[data-unit-drop-ans]");
      if (dropBtn) {
        ce.stopPropagation();
        const ansLatex = (root.dataset.unitLatex ?? "").trim() || st.summaryText;
        const srcBlock = st.sourceBlockId
          ? latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId)
          : undefined;
        const dropX = srcBlock ? srcBlock.x + 0.4 : st.x;
        const dropY = srcBlock ? srcBlock.y - 2.3 : st.y - 2.0;
        const ansId = `ans_${Date.now()}`;
        void upsertBoardBlock({
          id: ansId,
          x: dropX,
          y: dropY,
          label: null,
          expression: ansLatex,
          history_trail: [`satuan: ${root.dataset.unitDisplay ?? st.summaryText}`],
          on_board: true,
          is_answer: true,
          color_tag: srcBlock?.color_tag ?? null,
          source_block_id: srcBlock?.id ?? null,
        }).then((snap) => {
          renderBoard(snap);
          bringCardToFront(ansId);
          canvas.scheduleViewportSync();
          showToast(`Hasil (${unitKeyDisplayLabel(root.dataset.unitTarget ?? "")}) ditaruh ke papan`);
        });
      }
    });

    root.addEventListener("keydown", (ke) => {
      if (ke.key !== "Enter" && ke.key !== " ") return;
      const target = ke.target as Element | null;
      const stairUnit = target?.closest("[data-stair-unit]")?.getAttribute("data-stair-unit");
      if (stairUnit) {
        ke.preventDefault();
        void applyTargetUnit(stairUnit);
      }
    });
  };

  const mountStepExplainer = (el: HTMLElement, st: FloatingStepCard) => {
    type DrillEntry =
      | { kind: "concept"; id: string; mulPair?: { a: string; b: string } | null }
      | { kind: "mul_carry"; a: string; b: string };

    const drawer = el.querySelector<HTMLElement>("[data-explain-drawer]");
    if (!drawer) return;

    let stack: DrillEntry[] = [];

    const entryLabel = (entry: DrillEntry): string => {
      if (entry.kind === "mul_carry") return `Rincian ${entry.a} × ${entry.b}`;
      return CONCEPT_GRAPH[entry.id]?.title ?? entry.id;
    };

    const renderDrawer = () => {
      if (stack.length === 0) {
        drawer.hidden = true;
        return;
      }
      drawer.hidden = false;

      const current = stack[stack.length - 1];
      const crumbsHtml = stack
        .map((item, idx) => {
          const isLast = idx === stack.length - 1;
          const sep = idx > 0 ? `<span class="explain-crumb-sep">›</span>` : "";
          return `${sep}<button class="explain-crumb${isLast ? " is-active" : ""}" data-explain-crumb="${idx}" type="button">${escapeHtml(entryLabel(item))}</button>`;
        })
        .join("");

      const backBtnHtml =
        stack.length > 1
          ? `<button class="explain-icon-btn" data-explain-back="1" type="button" title="Kembali ke tingkat sebelumnya">${ICON_BACK_SVG}</button>`
          : "";

      if (current.kind === "mul_carry") {
        const boardExpr = `${current.a} * ${current.b}`;
        drawer.innerHTML = `
          <div class="explain-drawer-head">
            <div class="explain-crumbs">${backBtnHtml}${crumbsHtml}</div>
            <button class="card-menu-btn" data-explain-close="1" type="button" title="Tutup penjelasan">×</button>
          </div>
          <div class="explain-drawer-body">
            <div class="explain-sec-lbl">Rincian perkalian per digit dan simpanan</div>
            ${renderDigitCarryBreakdownHtml(current.a, current.b)}
            <div class="explain-actions-bar">
              <div class="explain-branch-row">
                <button class="explain-branch-btn" data-explain-branch="carry_rule" type="button">${ICON_BRANCH_SVG}<span>Aturan Simpanan (Carry)</span></button>
                <button class="explain-branch-btn" data-explain-branch="place_value" type="button">${ICON_BRANCH_SVG}<span>Nilai Tempat</span></button>
              </div>
              <button class="explain-pin-btn" data-explain-pin="${escapeHtml(boardExpr)}" type="button" title="Taruh perkalian ini sebagai kartu di papan">${ICON_PIN_BOARD_SVG}<span>Taruh ke papan</span></button>
            </div>
          </div>
        `;
        return;
      }

      const node = CONCEPT_GRAPH[current.id] ?? CONCEPT_GRAPH.basic_ops;
      const mulBranchHtml = current.mulPair
        ? `<button class="explain-branch-btn" data-mul-drill-a="${escapeHtml(current.mulPair.a)}" data-mul-drill-b="${escapeHtml(current.mulPair.b)}" type="button">${ICON_BRANCH_SVG}<span>Rincian ${escapeHtml(current.mulPair.a)} × ${escapeHtml(current.mulPair.b)} (simpanan)</span></button>`
        : "";
      const branchesHtml =
        mulBranchHtml +
        node.branches
          .map((bid) => CONCEPT_GRAPH[bid])
          .filter((b): b is NonNullable<typeof b> => Boolean(b))
          .map(
            (b) =>
              `<button class="explain-branch-btn" data-explain-branch="${escapeHtml(b.id)}" type="button">${ICON_BRANCH_SVG}<span>${escapeHtml(b.title)}</span></button>`,
          )
          .join("");

      const pinBtnHtml = node.boardExpr
        ? `<button class="explain-pin-btn" data-explain-pin="${escapeHtml(node.boardExpr)}" type="button" title="Taruh contoh konsep ini sebagai kartu di papan">${ICON_PIN_BOARD_SVG}<span>Taruh ke papan</span></button>`
        : "";

      drawer.innerHTML = `
        <div class="explain-drawer-head">
          <div class="explain-crumbs">${backBtnHtml}${crumbsHtml}</div>
          <button class="card-menu-btn" data-explain-close="1" type="button" title="Tutup penjelasan">×</button>
        </div>
        <div class="explain-drawer-body">
          <div class="explain-qa-grid">
            <div class="explain-qa-box">
              <span class="explain-sec-lbl">Apa ini?</span>
              <p>${escapeHtml(node.what)}</p>
            </div>
            <div class="explain-qa-box">
              <span class="explain-sec-lbl">Kenapa bisa begitu?</span>
              <p>${escapeHtml(node.why)}</p>
            </div>
          </div>
          <div class="explain-example-box">
            <span class="explain-sec-lbl">Contoh ringkas</span>
            <div class="explain-example-math">${renderKatexHtml(node.exampleLatex)}</div>
            <span class="explain-example-note">${escapeHtml(node.exampleNote)}</span>
          </div>
          <div class="explain-actions-bar">
            ${
              branchesHtml
                ? `<div class="explain-branch-group">
                    <span class="explain-sec-lbl">Masih bingung? Pecah lebih dasar:</span>
                    <div class="explain-branch-row">${branchesHtml}</div>
                  </div>`
                : `<span class="explain-leaf-note">Ini sudah konsep paling dasar.</span>`
            }
            ${pinBtnHtml}
          </div>
        </div>
      `;
    };

    el.addEventListener("click", (ce) => {
      const target = ce.target as HTMLElement | null;
      if (!target) return;

      const mulDrill = target.closest<HTMLButtonElement>("[data-mul-drill-a]");
      if (mulDrill?.dataset.mulDrillA && mulDrill.dataset.mulDrillB) {
        ce.stopPropagation();
        stack.push({
          kind: "mul_carry",
          a: mulDrill.dataset.mulDrillA,
          b: mulDrill.dataset.mulDrillB,
        });
        renderDrawer();
        return;
      }

      const mulBtn = target.closest<HTMLButtonElement>("[data-mul-branch-a]");
      if (mulBtn?.dataset.mulBranchA && mulBtn.dataset.mulBranchB) {
        ce.stopPropagation();
        stack = [
          { kind: "mul_carry", a: mulBtn.dataset.mulBranchA, b: mulBtn.dataset.mulBranchB },
        ];
        renderDrawer();
        drawer.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
      }

      const branchBtn = target.closest<HTMLButtonElement>("[data-explain-branch]");
      if (branchBtn?.dataset.explainBranch) {
        ce.stopPropagation();
        const nextId = branchBtn.dataset.explainBranch;
        if (CONCEPT_GRAPH[nextId]) {
          stack.push({ kind: "concept", id: nextId });
          renderDrawer();
        }
        return;
      }

      const crumbBtn = target.closest<HTMLButtonElement>("[data-explain-crumb]");
      if (crumbBtn?.dataset.explainCrumb !== undefined) {
        ce.stopPropagation();
        const idx = Number(crumbBtn.dataset.explainCrumb);
        if (Number.isInteger(idx) && idx >= 0 && idx < stack.length) {
          stack = stack.slice(0, idx + 1);
          renderDrawer();
        }
        return;
      }

      if (target.closest("[data-explain-back]")) {
        ce.stopPropagation();
        if (stack.length > 1) {
          stack.pop();
          renderDrawer();
        }
        return;
      }

      if (target.closest("[data-explain-close]")) {
        ce.stopPropagation();
        stack = [];
        renderDrawer();
        return;
      }

      const pinBtn = target.closest<HTMLButtonElement>("[data-explain-pin]");
      if (pinBtn?.dataset.explainPin) {
        ce.stopPropagation();
        const expr = pinBtn.dataset.explainPin;
        const newId = `exp_${Date.now()}`;
        void upsertBoardBlock({
          id: newId,
          x: st.x + 1.2,
          y: st.y - 2.4,
          label: null,
          expression: expr,
          history_trail: ["cabang penjelasan"],
          on_board: true,
          is_answer: false,
        }).then((snap) => {
          renderBoard(snap);
          bringCardToFront(newId, true);
          canvas.scheduleViewportSync();
          showToast("Cabang penjelasan ditaruh ke papan");
        });
      }
    });
  };

  const branchCutBtnMap = new Map<string, HTMLButtonElement>();
  const getBranchCutLayer = () => document.getElementById("branch-cut-layer") ?? spatialLayer;

  const cancelConnectMode = () => {
    pendingConnectSource = null;
    spatialLayer.classList.remove("is-connect-picking");
    connectBannerEl?.remove();
    connectBannerEl = null;
  };

  const addCustomBoardLink = (
    fromKind: BoardNodeKind,
    fromId: string,
    toKind: BoardNodeKind,
    toId: string,
    announce = true,
  ) => {
    if (fromKind === toKind && fromId === toId) {
      if (announce) showToast("Pilih kartu atau widget lain sebagai tujuan.");
      return false;
    }
    const exists = customBoardLinks.some(
      (l) =>
        (l.fromKind === fromKind && l.fromId === fromId && l.toKind === toKind && l.toId === toId) ||
        (l.fromKind === toKind && l.fromId === toId && l.toKind === fromKind && l.toId === fromId),
    );
    if (exists) {
      if (announce) showToast("Jalur di antara kedua elemen ini sudah ada.");
      return false;
    }
    customBoardLinks.push({
      id: `lnk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      fromKind,
      fromId,
      toKind,
      toId,
    });
    syncStepCardThemesAndBranches();
    scheduleSessionSave();
    if (announce) showToast("Jalur cahaya tersambung.");
    return true;
  };

  const startConnectMode = (kind: BoardNodeKind, id: string, label: string) => {
    closeOverlay();
    cancelConnectMode();
    pendingConnectSource = { kind, id, label };
    spatialLayer.classList.add("is-connect-picking");
    const banner = document.createElement("div");
    banner.id = "connect-mode-banner";
    banner.className = "connect-mode-banner";
    banner.innerHTML = `
      <span class="connect-dot"></span>
      <span>Ketuk kartu atau widget tujuan dari <strong>${escapeHtml(label.slice(0, 26))}</strong></span>
      <button type="button" class="btn-subtle connect-cancel-btn" data-cancel-connect>Batal</button>
    `;
    banner.querySelector("[data-cancel-connect]")?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      cancelConnectMode();
    });
    stage.appendChild(banner);
    connectBannerEl = banner;
  };

  // Capture clicks during connect mode to link cards, step cards, or widgets.
  spatialLayer.addEventListener(
    "pointerdown",
    (pe) => {
      if (!pendingConnectSource) return;
      const t = pe.target as HTMLElement | null;
      if (!t || t.closest(".branch-cut-pill")) return;
      const cardEl = t.closest<HTMLElement>(".board-card[data-id]");
      const stepEl = t.closest<HTMLElement>(".step-float-card[data-step-id]");
      const widEl = t.closest<HTMLElement>(".board-widget-card[data-widget-id]");
      if (cardEl?.dataset.id) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "block", cardEl.dataset.id, true);
      } else if (stepEl?.dataset.stepId) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "step", stepEl.dataset.stepId, true);
      } else if (widEl?.dataset.widgetId) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "widget", widEl.dataset.widgetId, true);
      }
    },
    true,
  );

  document.addEventListener("keydown", (ke) => {
    if (ke.key === "Escape" && pendingConnectSource) {
      cancelConnectMode();
    }
  });

  const openNeonColorPopover = (
    anchorEl: HTMLElement,
    currentTag: string | null | undefined,
    onPick: (tag: string | null) => void,
  ) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "context-menu neon-color-pop";
    const opts: { id: string | null; label: string; sw: string }[] = [
      { id: null, label: "Bawaan", sw: "transparent" },
      { id: "cyan", label: "Biru", sw: "#0284c7" },
      { id: "emerald", label: "Hijau", sw: "#10b981" },
      { id: "amber", label: "Kuning", sw: "#f59e0b" },
      { id: "rose", label: "Pink", sw: "#ec4899" },
      { id: "violet", label: "Ungu", sw: "#8b5cf6" },
    ];
    const isHex = Boolean(currentTag && /^#[0-9a-fA-F]{6}$/.test(currentTag));
    pop.innerHTML = `<div class="ctx-color-row">
      <span class="ctx-color-lbl">Neon</span>
      ${opts
        .map(
          (o) =>
            `<button type="button" class="ctx-color-dot ${(currentTag ?? null) === o.id ? "is-on" : ""} ${o.id === null ? "is-none" : ""}" data-np-color="${o.id ?? ""}" style="--dot:${o.sw}" title="${o.label}" aria-label="Warna ${o.label}"></button>`,
        )
        .join("")}
      <label class="ctx-color-custom ${isHex ? "is-on" : ""}" title="Warna neon kustom"><input type="color" data-np-hex value="${escapeHtml(isHex ? currentTag! : "#38bdf8")}" aria-label="Warna neon kustom" /><span>+</span></label>
    </div>`;
    pop.querySelectorAll<HTMLButtonElement>("[data-np-color]").forEach((b) => {
      b.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const tag = b.dataset.npColor || null;
        closeOverlay();
        onPick(tag);
      });
    });
    const hexInp = pop.querySelector<HTMLInputElement>("[data-np-hex]");
    hexInp?.addEventListener("click", (ce) => ce.stopPropagation());
    hexInp?.addEventListener("change", (ev) => {
      const hex = (ev.target as HTMLInputElement).value;
      closeOverlay();
      onPick(hex);
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    document.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const pRect = pop.getBoundingClientRect();
    pop.style.left = `${Math.round(clamp(r.left - pRect.width * 0.4, 10, Math.max(10, window.innerWidth - pRect.width - 12)))}px`;
    pop.style.top = `${Math.round(clamp(r.bottom + 6, 56, Math.max(56, window.innerHeight - pRect.height - 12)))}px`;
    activeOverlay = pop;
  };

  const detachAnswerCardLink = async (ansBlock: MathBlock) => {
    try {
      const next = await upsertBoardBlock({
        ...ansBlock,
        source_block_id: null,
        color_tag: null,
      });
      renderBoard(next);
      showToast("Jalur jawaban diputus. Kartu hasil kini mandiri.");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  const toggleStepCardLink = (st: FloatingStepCard) => {
    const srcExists = Boolean(
      st.sourceBlockId &&
        latestSnapshot?.blocks.some((b) => b.id === st.sourceBlockId && b.on_board),
    );
    if (!st.linkDetached) {
      st.linkDetached = true;
      showToast("Jalur diputus. Kartu metode kini mandiri.");
    } else if (srcExists) {
      st.linkDetached = false;
      showToast("Jalur disambungkan kembali ke soal.");
    } else {
      showToast("Kartu soal asalnya sudah tidak ada di papan.");
      return;
    }
    syncStepCardThemesAndBranches();
  };

  const applyMethodCardTheme = (el: HTMLElement, st: FloatingStepCard) => {
    const srcBlock = st.sourceBlockId
      ? latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId && b.on_board)
      : undefined;
    const isLinked = Boolean(srcBlock && !st.linkDetached);
    const linkBtn = el.querySelector<HTMLButtonElement>("[data-step-link]");
    const colorDot = el.querySelector<HTMLElement>("[data-step-color] .w-color-dot");
    const effectiveTag = st.colorTag ?? (isLinked && srcBlock ? srcBlock.color_tag : null);

    if (isLinked || st.colorTag) {
      const acc = computeMethodCardAccent(effectiveTag, currentTheme);
      el.classList.add("is-linked-source");
      el.classList.toggle("has-source-color", acc.isCustom);
      el.style.setProperty?.("--step-accent-border", acc.border);
      el.style.setProperty?.("--step-accent-shadow", acc.shadow);
      el.style.setProperty?.("--step-header-tint", acc.headerTint);
      el.style.setProperty?.("--step-title-color", acc.titleColor);
      el.style.setProperty?.("--step-beam-color", acc.beamColor);
      if (colorDot) colorDot.style.background = acc.beamColor;
    } else {
      el.classList.remove("is-linked-source", "has-source-color");
      el.style.removeProperty?.("--step-accent-border");
      el.style.removeProperty?.("--step-accent-shadow");
      el.style.removeProperty?.("--step-header-tint");
      el.style.removeProperty?.("--step-title-color");
      el.style.removeProperty?.("--step-beam-color");
      if (colorDot) colorDot.style.background = "";
    }
    if (linkBtn) {
      if (isLinked && srcBlock) {
        linkBtn.hidden = false;
        linkBtn.classList.add("is-linked");
        linkBtn.classList.remove("is-detached");
        linkBtn.textContent = "Terhubung";
        linkBtn.setAttribute("title", "Klik untuk memutus jalur dari soal");
      } else if (srcBlock && st.linkDetached) {
        linkBtn.hidden = false;
        linkBtn.classList.remove("is-linked");
        linkBtn.classList.add("is-detached");
        linkBtn.textContent = "Mandiri";
        linkBtn.setAttribute("title", "Klik untuk menyambung lagi ke soal");
      } else {
        linkBtn.hidden = true;
      }
    }
  };

  syncStepCardThemesAndBranches = (dragOverride) => {
    const z = getCardZoom();
    const links: BoardBranchLink[] = [];
    const activeCutIds = new Set<string>();
    const cutLayer = getBranchCutLayer();

    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (!el) continue;
      applyMethodCardTheme(el, st);

      if (!appSettings.showBranchLinks || st.linkDetached || st.fullscreen || !st.sourceBlockId) {
        continue;
      }
      const srcBlock = latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId && b.on_board);
      const srcEl = srcBlock ? boardCardElMap.get(srcBlock.id) : undefined;
      if (!srcBlock || !srcEl) continue;

      const srcSx =
        dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
          ? dragOverride.sx
          : Math.round(canvas.worldToScreenX(srcBlock.x));
      const srcSy =
        dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
          ? dragOverride.sy
          : Math.round(canvas.worldToScreenY(srcBlock.y));
      const dstSx =
        dragOverride?.kind === "step" && dragOverride.id === st.id
          ? dragOverride.sx
          : Math.round(canvas.worldToScreenX(st.x));
      const dstSy =
        dragOverride?.kind === "step" && dragOverride.id === st.id
          ? dragOverride.sy
          : Math.round(canvas.worldToScreenY(st.y));

      const srcW = Math.max(srcEl.offsetWidth || 178, 118) * z;
      const srcH = Math.max(srcEl.offsetHeight || 82, 54) * z;
      const dstW = Math.max(el.offsetWidth || 320, 220) * z;
      const dstH = Math.max(el.offsetHeight || 220, 110) * z;

      const curve = computeBranchCurve(
        { x: srcSx, y: srcSy, w: srcW, h: srcH },
        { x: dstSx, y: dstSy, w: dstW, h: dstH },
      );
      const acc = computeMethodCardAccent(srcBlock.color_tag, currentTheme);

      links.push({
        id: st.id,
        x1: curve.x1,
        y1: curve.y1,
        cx1: curve.cx1,
        cy1: curve.cy1,
        cx2: curve.cx2,
        cy2: curve.cy2,
        x2: curve.x2,
        y2: curve.y2,
        color: acc.beamColor,
        glow: acc.beamGlow,
      });

      activeCutIds.add(st.id);
      let cutBtn = branchCutBtnMap.get(st.id);
      if (!cutBtn) {
        cutBtn = document.createElement("button");
        cutBtn.type = "button";
        cutBtn.className = "branch-cut-pill";
        cutBtn.dataset.cutStepId = st.id;
        cutBtn.title = "Putus jalur dari soal";
        cutBtn.setAttribute("aria-label", "Putus jalur dari soal");
        cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
        cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        cutBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          const targetStep = floatingSteps.find((item) => item.id === st.id);
          if (targetStep && !targetStep.linkDetached) {
            toggleStepCardLink(targetStep);
          }
        });
        cutLayer.appendChild(cutBtn);
        branchCutBtnMap.set(st.id, cutBtn);
      }
      cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
      cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
    }

    // Also render detachable luminous branches for direct answer cards (`Tampilkan jawaban` / `source_block_id`).
    if (appSettings.showBranchLinks && latestSnapshot) {
      for (const ansBlock of latestSnapshot.blocks) {
        if (!ansBlock.on_board || !ansBlock.source_block_id) continue;
        const srcBlock = latestSnapshot.blocks.find(
          (b) => b.id === ansBlock.source_block_id && b.on_board,
        );
        const srcEl = srcBlock ? boardCardElMap.get(srcBlock.id) : undefined;
        const dstEl = boardCardElMap.get(ansBlock.id);
        if (!srcBlock || !srcEl || !dstEl) continue;

        const srcSx =
          dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
            ? dragOverride.sx
            : Math.round(canvas.worldToScreenX(srcBlock.x));
        const srcSy =
          dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
            ? dragOverride.sy
            : Math.round(canvas.worldToScreenY(srcBlock.y));
        const dstSx =
          dragOverride?.kind === "block" && dragOverride.id === ansBlock.id
            ? dragOverride.sx
            : Math.round(canvas.worldToScreenX(ansBlock.x));
        const dstSy =
          dragOverride?.kind === "block" && dragOverride.id === ansBlock.id
            ? dragOverride.sy
            : Math.round(canvas.worldToScreenY(ansBlock.y));

        const srcW = Math.max(srcEl.offsetWidth || 178, 118) * z;
        const srcH = Math.max(srcEl.offsetHeight || 82, 54) * z;
        const dstW = Math.max(dstEl.offsetWidth || 178, 118) * z;
        const dstH = Math.max(dstEl.offsetHeight || 82, 54) * z;

        const curve = computeBranchCurve(
          { x: srcSx, y: srcSy, w: srcW, h: srcH },
          { x: dstSx, y: dstSy, w: dstW, h: dstH },
        );
        const acc = computeMethodCardAccent(ansBlock.color_tag ?? srcBlock.color_tag, currentTheme);
        const cutKey = `ans:${ansBlock.id}`;

        links.push({
          id: cutKey,
          x1: curve.x1,
          y1: curve.y1,
          cx1: curve.cx1,
          cy1: curve.cy1,
          cx2: curve.cx2,
          cy2: curve.cy2,
          x2: curve.x2,
          y2: curve.y2,
          color: acc.beamColor,
          glow: acc.beamGlow,
        });

        activeCutIds.add(cutKey);
        let cutBtn = branchCutBtnMap.get(cutKey);
        if (!cutBtn) {
          cutBtn = document.createElement("button");
          cutBtn.type = "button";
          cutBtn.className = "branch-cut-pill";
          cutBtn.dataset.cutAnswerId = ansBlock.id;
          cutBtn.title = "Putus jalur jawaban dari soal";
          cutBtn.setAttribute("aria-label", "Putus jalur jawaban dari soal");
          cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
          cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
          cutBtn.addEventListener("click", (ce) => {
            ce.stopPropagation();
            const liveAns = latestSnapshot?.blocks.find((b) => b.id === ansBlock.id);
            if (liveAns && liveAns.source_block_id) {
              void detachAnswerCardLink(liveAns);
            }
          });
          cutLayer.appendChild(cutBtn);
          branchCutBtnMap.set(cutKey, cutBtn);
        }
        cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
        cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
      }
    }

    // Refresh Neon colors on all widgets and draw universal custom board links (card/answer/note/method/widget <-> anything!).
    for (const w of boardWidgets) {
      if (w.el) applyWidgetColorVars(w.el, w);
    }

    const resolveNodeVisual = (kind: BoardNodeKind, id: string) => {
      if (kind === "block") {
        const b = latestSnapshot?.blocks.find((x) => x.id === id && x.on_board);
        const el = b ? boardCardElMap.get(b.id) : undefined;
        if (!b || !el) return null;
        const sx =
          dragOverride?.kind === "block" && dragOverride.id === b.id
            ? dragOverride.sx
            : Math.round(canvas.worldToScreenX(b.x));
        const sy =
          dragOverride?.kind === "block" && dragOverride.id === b.id
            ? dragOverride.sy
            : Math.round(canvas.worldToScreenY(b.y));
        return {
          rect: {
            x: sx,
            y: sy,
            w: Math.max(el.offsetWidth || 178, 118) * z,
            h: Math.max(el.offsetHeight || 82, 54) * z,
          },
          colorTag: b.color_tag ?? null,
        };
      }
      if (kind === "step") {
        const st = floatingSteps.find((x) => x.id === id && !x.fullscreen);
        const el = st
          ? document.querySelector<HTMLElement>(
              `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
            )
          : null;
        if (!st || !el) return null;
        const sx =
          dragOverride?.kind === "step" && dragOverride.id === st.id
            ? dragOverride.sx
            : Math.round(canvas.worldToScreenX(st.x));
        const sy =
          dragOverride?.kind === "step" && dragOverride.id === st.id
            ? dragOverride.sy
            : Math.round(canvas.worldToScreenY(st.y));
        const srcBlk =
          st.sourceBlockId && !st.linkDetached
            ? latestSnapshot?.blocks.find((x) => x.id === st.sourceBlockId && x.on_board)
            : undefined;
        return {
          rect: {
            x: sx,
            y: sy,
            w: Math.max(el.offsetWidth || 320, 220) * z,
            h: Math.max(el.offsetHeight || 220, 110) * z,
          },
          colorTag: st.colorTag ?? srcBlk?.color_tag ?? null,
        };
      }
      const w = boardWidgets.find((x) => x.id === id && !x.fullscreen);
      if (!w || !w.el) return null;
      const sx =
        dragOverride?.kind === "widget" && dragOverride.id === w.id
          ? dragOverride.sx
          : Math.round(canvas.worldToScreenX(w.x));
      const sy =
        dragOverride?.kind === "widget" && dragOverride.id === w.id
          ? dragOverride.sy
          : Math.round(canvas.worldToScreenY(w.y));
      return {
        rect: {
          x: sx,
          y: sy,
          w: Math.max(w.el.offsetWidth || 390, 260) * z,
          h: Math.max(w.el.offsetHeight || 260, 160) * z,
        },
        colorTag: w.colorTag ?? defaultWidgetColorTag(w.kind),
      };
    };

    if (appSettings.showBranchLinks) {
      for (const lnk of customBoardLinks) {
        const fromInfo = resolveNodeVisual(lnk.fromKind, lnk.fromId);
        const toInfo = resolveNodeVisual(lnk.toKind, lnk.toId);
        if (!fromInfo || !toInfo) continue;

        const curve = computeBranchCurve(fromInfo.rect, toInfo.rect);
        const acc = computeMethodCardAccent(fromInfo.colorTag ?? toInfo.colorTag, currentTheme);
        const cutKey = `custom:${lnk.id}`;

        links.push({
          id: cutKey,
          x1: curve.x1,
          y1: curve.y1,
          cx1: curve.cx1,
          cy1: curve.cy1,
          cx2: curve.cx2,
          cy2: curve.cy2,
          x2: curve.x2,
          y2: curve.y2,
          color: acc.beamColor,
          glow: acc.beamGlow,
        });

        activeCutIds.add(cutKey);
        let cutBtn = branchCutBtnMap.get(cutKey);
        if (!cutBtn) {
          cutBtn = document.createElement("button");
          cutBtn.type = "button";
          cutBtn.className = "branch-cut-pill";
          cutBtn.dataset.cutCustomId = lnk.id;
          cutBtn.title = "Putus jalur cahaya";
          cutBtn.setAttribute("aria-label", "Putus jalur cahaya");
          cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
          cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
          cutBtn.addEventListener("click", (ce) => {
            ce.stopPropagation();
            const idx = customBoardLinks.findIndex((item) => item.id === lnk.id);
            if (idx >= 0) {
              customBoardLinks.splice(idx, 1);
              syncStepCardThemesAndBranches();
              scheduleSessionSave();
              showToast("Jalur cahaya diputus.");
            }
          });
          cutLayer.appendChild(cutBtn);
          branchCutBtnMap.set(cutKey, cutBtn);
        }
        cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
        cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
      }
    }

    for (const [id, btn] of Array.from(branchCutBtnMap.entries())) {
      if (!activeCutIds.has(id)) {
        btn.remove();
        branchCutBtnMap.delete(id);
      }
    }

    canvas.setBranchLinks(links);
  };

  const renderFloatingSteps = () => {
    const activeIds = new Set(floatingSteps.map((s) => s.id));
    document.querySelectorAll<HTMLElement>(".step-float-card[data-step-id]").forEach((el) => {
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
          <div class="step-float-title-wrap">
            <span class="step-float-title">${st.title}</span>
            <button class="step-link-pill" data-step-link="1" type="button" hidden></button>
          </div>
          <div class="step-float-actions">
            <button class="btn-subtle w-icon-btn" data-step-color="1" type="button" title="Ganti warna neon"><span class="w-color-dot"></span></button>
            <button class="btn-subtle w-icon-btn" data-step-connect="1" type="button" title="Hubungkan ke kartu atau widget lain">${ICON_LINK}</button>
            ${st.bodyHtml.includes("<svg") ? `<button class="btn-subtle step-png-btn" data-step-png="1" type="button" title="Simpan visual ke gambar PNG">${ICON_EXPORT_PNG_SVG}<span>PNG</span></button>` : ""}
            <button class="btn-subtle step-copy-btn" data-step-copy="1" type="button" title="Salin hasil akhir">Salin</button>
            <button class="btn-subtle step-fs-btn" data-step-fs="1" type="button" title="Perbesar layar penuh">⤢ Penuh</button>
            <button class="card-menu-btn" data-step-close="1" type="button" title="Tutup">×</button>
          </div>
        </div>
        <div class="explain-drawer" data-explain-drawer="1" hidden></div>
        ${st.bodyHtml}
      `;

      const stepColorBtn = el.querySelector<HTMLButtonElement>("[data-step-color]");
      if (stepColorBtn) {
        stepColorBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        stepColorBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          openNeonColorPopover(stepColorBtn, st.colorTag, (tag) => {
            st.colorTag = tag;
            syncStepCardThemesAndBranches();
          });
        });
      }

      const stepConnectBtn = el.querySelector<HTMLButtonElement>("[data-step-connect]");
      if (stepConnectBtn) {
        stepConnectBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        stepConnectBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          startConnectMode("step", st.id, st.title);
        });
      }

      const linkBtn = el.querySelector<HTMLButtonElement>("[data-step-link]");
      if (linkBtn) {
        linkBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        linkBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          toggleStepCardLink(st);
        });
      }

      const pngBtn = el.querySelector("[data-step-png]");
      if (pngBtn) {
        pngBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          void exportStepCardSvgToPng(el, st.title);
        });
      }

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
        if (st.sourceBlockId) {
          addStepItem(st.linkDetached ? "Sambung lagi ke soal" : "Putus jalur dari soal", () => {
            toggleStepCardLink(st);
          });
        }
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
        syncStepCardThemesAndBranches({ kind: "step", id: st.id, sx: nsx, sy: nsy });
      });
      const stopStepDrag = () => {
        moving = false;
        el.classList.remove("dragging");
        syncStepCardThemesAndBranches();
      };
      headEl.addEventListener("pointerup", stopStepDrag);
      headEl.addEventListener("pointercancel", stopStepDrag);

      spatialLayer.appendChild(el);
      applyStepFullscreenState(el, st, z);
      const trigRoot = el.querySelector<HTMLElement>(".trig-vis-root");
      if (trigRoot) {
        mountTrigUnitCircle(trigRoot);
      }
      mountUnitVisualCard(el, st);
      mountStepExplainer(el, st);
      mountStepPlayer(el, st);
    }
    syncStepFullscreenBackdrop();
    syncStepCardThemesAndBranches();
    requestAnimationFrame(() => syncStepCardThemesAndBranches());
  };

  const prevCardShapeMap = new Map<string, CardVisualShape>();

  const applyCardCustomColorVars = (card: HTMLElement, colorTag?: string | null) => {
    const cs = computeCardColorStyle(colorTag, currentTheme, appSettings.smoothLighting);
    if (cs) {
      card.classList.add("has-custom-color");
      card.style.setProperty?.("--card-custom-bg", cs.background);
      card.style.setProperty?.("--card-custom-border", cs.border);
      card.style.setProperty?.("--card-custom-shadow", cs.shadow);
      card.style.setProperty?.("--card-custom-meta", cs.metaColor);
      card.style.setProperty?.("--card-custom-accent", cs.accentHex);
    } else {
      card.classList.remove("has-custom-color");
      card.style.removeProperty?.("--card-custom-bg");
      card.style.removeProperty?.("--card-custom-border");
      card.style.removeProperty?.("--card-custom-shadow");
      card.style.removeProperty?.("--card-custom-meta");
      card.style.removeProperty?.("--card-custom-accent");
    }
  };

  const renderSpatialCards = (snap: BoardSnapshot) => {
    spatialLayer.querySelectorAll(".board-card").forEach((el) => el.remove());
    boardCardElMap.clear();
    const seenIds = new Set<string>();

    for (const block of snap.blocks) {
      if (!block.on_board) continue;
      seenIds.add(block.id);
      const ev = snap.evaluations[block.id];
      const shape = classifyCardShape(block, ev);
      const prevShape = prevCardShapeMap.get(block.id);
      const didEvolve = prevShape !== undefined && prevShape !== shape;
      prevCardShapeMap.set(block.id, shape);

      const card = document.createElement("div");
      card.className = [
        "board-card",
        `shape-${shape}`,
        block.is_note ? "is-note" : "",
        block.is_answer ? "is-answer" : "",
        didEvolve ? "is-evolving" : "",
      ]
        .filter(Boolean)
        .join(" ");
      card.dataset.shape = shape;
      if (block.color_tag) {
        card.dataset.colorTag = block.color_tag;
      }
      applyCardCustomColorVars(card, block.color_tag);
      card.dataset.id = block.id;
      boardCardElMap.set(block.id, card);
      const savedCardZ = cardZMap.get(block.id);
      if (savedCardZ !== undefined) {
        card.style.zIndex = String(savedCardZ);
      }
      const initSx = Math.round(canvas.worldToScreenX(block.x));
      const initSy = Math.round(canvas.worldToScreenY(block.y));
      positionWorldCard(card, initSx, initSy, getCardZoom());

      if (didEvolve) {
        showToast(`Kartu berevolusi: ${CARD_SHAPE_LABELS[prevShape]} → ${CARD_SHAPE_LABELS[shape]}`);
        window.setTimeout(() => card.classList.remove("is-evolving"), 520);
      }

      if (block.is_note) {
        const noteHeadTitle = block.title?.trim() || "catatan";
        card.innerHTML = `
          <div class="board-card-head">
            <span class="board-card-meta ${block.title ? "is-custom-title" : ""}" title="Klik 2× untuk ganti judul">${escapeHtml(noteHeadTitle)}</span>
            <button class="card-menu-btn" type="button" title="Menu catatan">⋮</button>
          </div>
          <div class="board-note-body" title="Klik 2× untuk ubah catatan">${escapeHtml(block.expression)}</div>
        `;
        card.querySelector(".board-card-meta")!.addEventListener("dblclick", (de) => {
          de.stopPropagation();
          openInlineCardTitleEditor(block, card.getBoundingClientRect());
        });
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
        card.querySelector(".board-note-body")!.addEventListener("dblclick", (de) => {
          de.stopPropagation();
          openInlineNoteEditor(block, block.x, block.y, card.getBoundingClientRect());
        });
      } else {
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

      const defaultBadge = block.is_answer
        ? "hasil"
        : block.label
          ? `var ${block.label}`
          : CARD_SHAPE_LABELS[shape];
      const displayMeta = block.title?.trim() || defaultBadge;
      const varSubBadge =
        block.title?.trim() && block.label
          ? `<span class="card-var-chip">${escapeHtml(block.label)}</span>`
          : "";
      const shapeAccentSvg =
        shape === "function"
          ? `<svg class="card-shape-watermark" xmlns="http://www.w3.org/2000/svg" width="54" height="24" viewBox="0 0 54 24" aria-hidden="true"><path d="M2 18 C 12 2, 22 22, 34 8 S 46 2, 52 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
          : "";

      card.innerHTML = `
        ${shapeAccentSvg}
        <div class="board-card-head">
          <span class="board-card-meta ${block.title ? "is-custom-title" : ""}" title="Klik 2× untuk ganti judul">${escapeHtml(displayMeta)}${varSubBadge}</span>
          <button class="card-menu-btn" type="button" title="Menu kartu">⋮</button>
        </div>
        ${trailHtml}
        <div class="board-card-expr" title="Klik 2× pada angka untuk ganti nilai">${renderKatexHtml(exprLatex, useInteractive)}</div>
        ${subtermHtml}
        <div class="board-card-foot">${resHtml}</div>
      `;

      card.querySelector(".board-card-meta")!.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        openInlineCardTitleEditor(block, card.getBoundingClientRect());
      });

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
      }

      // Drag card in world space + Merge on overlap + Touch long-press.
      // Defer setPointerCapture until pointer moves >5px so dblclick still fires.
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
        syncStepCardThemesAndBranches({ kind: "block", id: block.id, sx: curSx, sy: curSy });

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
          // Restore card cleanly via positionWorldCard
          positionWorldCard(card, origSx, origSy, getCardZoom());
          syncStepCardThemesAndBranches();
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
    for (const id of Array.from(prevCardShapeMap.keys())) {
      if (!seenIds.has(id)) prevCardShapeMap.delete(id);
    }
    syncStepCardThemesAndBranches();
    requestAnimationFrame(() => syncStepCardThemesAndBranches());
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
    scheduleSessionSave();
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

  const openSaveLoadModal = async () => {
    const json = await exportMathraJson();
    const activeSheetName =
      workspaceSheets
        .find((s) => s.id === activeSheetId)
        ?.name.toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "papan";
    const dateStamp = new Date().toISOString().slice(0, 10);
    const defaultFileName = `mathra-${activeSheetName}-${dateStamp}.mathra`;

    let savedFiles: string[] = [];
    if (isTauriRuntime()) {
      try {
        savedFiles = await listSavedMathraFiles();
      } catch {
        savedFiles = [];
      }
    }

    const overlay = document.createElement("div");
    overlay.className = "about-modal-backdrop";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <div class="about-modal-card save-modal-card">
        <div class="about-modal-head">
          <div class="about-title-block">
            <h2 class="about-title">Simpan &amp; Muat Dokumen (.mathra)</h2>
            <p class="about-subtitle">Simpan papan ke penyimpanan perangkat atau muat kembali file .mathra</p>
          </div>
          <button type="button" class="about-close-btn" data-save-close aria-label="Tutup">×</button>
        </div>

        <div class="save-modal-body">
          <div class="save-sec">
            <label class="save-label" for="save-fn-inp">Nama File</label>
            <div class="save-row">
              <input id="save-fn-inp" class="save-input" type="text" value="${escapeHtml(defaultFileName)}" />
              <button type="button" class="btn-primary" data-save-disk>Simpan File</button>
            </div>
            <div class="save-status" data-save-status>File disimpan ke <code>Unduhan/Mathra</code> (Linux) atau <code>Download/Mathra</code> (Android).</div>
          </div>

          <div class="save-sec">
            <div class="save-label">Muat dari Perangkat</div>
            <div class="save-row">
              <label class="btn-subtle save-file-btn">
                Pilih File .mathra / .json
                <input type="file" accept=".mathra,.json,application/json,text/plain" data-load-file style="display:none" />
              </label>
              <button type="button" class="btn-subtle" data-copy-json>Salin Teks JSON</button>
            </div>
            ${
              savedFiles.length > 0
                ? `<div class="save-recent-list">
                    <div class="save-label" style="margin-top:6px">File Tersimpan di Mathra/</div>
                    ${savedFiles
                      .slice(0, 8)
                      .map(
                        (f) =>
                          `<button type="button" class="save-recent-item" data-load-saved="${escapeHtml(f)}">${escapeHtml(f)}</button>`,
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          <details class="save-json-details">
            <summary>Tempel / lihat JSON mentah (opsional)</summary>
            <textarea class="save-textarea" data-json-box spellcheck="false">${escapeHtml(json)}</textarea>
            <div style="display:flex;justify-content:flex-end;margin-top:6px">
              <button type="button" class="btn-subtle" data-import-text>Muat dari Teks JSON</button>
            </div>
          </details>
        </div>
      </div>
    `;

    const close = () => overlay.remove();
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("[data-save-close]")?.addEventListener("click", close);

    const fnInput = overlay.querySelector<HTMLInputElement>("#save-fn-inp")!;
    const statusEl = overlay.querySelector<HTMLElement>("[data-save-status]")!;
    const jsonBox = overlay.querySelector<HTMLTextAreaElement>("[data-json-box]")!;

    overlay.querySelector("[data-save-disk]")?.addEventListener("click", async () => {
      const targetName = fnInput.value.trim() || defaultFileName;
      // 1. Android native MediaStore Download/Mathra
      const androidStorage = (window as unknown as AndroidClipboardGlobal).MathraAndroidStorage;
      if (androidStorage && typeof androidStorage.saveMathraText === "function") {
        const res = androidStorage.saveMathraText(targetName, json);
        if (res.startsWith("OK:")) {
          const p = res.slice(3);
          statusEl.textContent = `Tersimpan di: ${p}`;
          statusEl.classList.add("is-ok");
          showToast(`Dokumen tersimpan di ${p}`);
          return;
        }
        statusEl.textContent = `Gagal menyimpan: ${res.replace(/^ERR:/, "")}`;
        return;
      }

      // 2. Linux / Desktop native Rust filesystem save
      if (isTauriRuntime()) {
        try {
          const savedPath = await saveMathraFile(targetName, json);
          statusEl.textContent = `Tersimpan di: ${savedPath}`;
          statusEl.classList.add("is-ok");
          showToast(`Dokumen tersimpan di ${savedPath}`);
          return;
        } catch (err) {
          statusEl.textContent = `Gagal menyimpan: ${String(err)}`;
          return;
        }
      }

      // 3. Browser fallback
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = targetName.endsWith(".mathra") ? targetName : `${targetName}.mathra`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      statusEl.textContent = `Diunduh via browser: ${a.download}`;
      statusEl.classList.add("is-ok");
      showToast(`Dokumen diunduh (${a.download})`);
    });

    const applyLoadedJson = async (rawText: string, label: string) => {
      try {
        renderBoard(await importMathraJson(rawText));
        canvas.scheduleViewportSync();
        showToast(`Dokumen dimuat (${label})`);
        close();
      } catch (err) {
        statusEl.textContent = `Gagal memuat file: ${String(err)}`;
        statusEl.classList.remove("is-ok");
      }
    };

    overlay.querySelector<HTMLInputElement>("[data-load-file]")?.addEventListener("change", async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const text = await f.text();
      await applyLoadedJson(text, f.name);
    });

    overlay.querySelectorAll<HTMLButtonElement>("[data-load-saved]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const name = btn.dataset.loadSaved ?? "";
        if (!name) return;
        try {
          const text = await readSavedMathraFile(name);
          await applyLoadedJson(text, name);
        } catch (err) {
          statusEl.textContent = `Gagal membaca ${name}: ${String(err)}`;
        }
      });
    });

    overlay.querySelector("[data-copy-json]")?.addEventListener("click", () => {
      void copyTextToClipboard(json, "JSON .mathra disalin ke clipboard");
    });

    overlay.querySelector("[data-import-text]")?.addEventListener("click", async () => {
      const raw = jsonBox.value.trim();
      if (!raw) return;
      await applyLoadedJson(raw, "Teks JSON");
    });

    document.body.appendChild(overlay);
  };

  document.getElementById("btn-export")?.addEventListener("click", () => {
    void openSaveLoadModal();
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

  // Fallback native-textarea paste popover (always allows Android long-press Paste even if OS clipboard is empty).
  const openQuickPastePopover = (dropWorldX?: number, dropWorldY?: number) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop quick-paste-pop";
    pop.style.left = `${Math.round(clamp(window.innerWidth * 0.5 - 160, 12, Math.max(12, window.innerWidth - 332)))}px`;
    pop.style.top = `${Math.round(clamp(96, 62, Math.max(62, window.innerHeight - 170)))}px`;
    pop.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:7px;width:296px;max-width:calc(100vw - 44px)">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <strong style="font-size:12.5px;color:var(--ink-indigo)">Tempel teks / rumus dari luar</strong>
          <button class="card-menu-btn" data-qp-close type="button">×</button>
        </div>
        <textarea class="text-area" data-qp-txt rows="2" placeholder="Tahan lama lalu pilih Tempel (mis. 2 × 15 + 3² = ...)"></textarea>
        <div style="display:flex;gap:6px;justify-content:flex-end">
          <button class="btn-subtle" data-qp-to-input type="button" style="min-height:28px;padding:4px 9px">Ke input</button>
          <button class="btn-primary" data-qp-go type="button" style="min-height:28px;padding:4px 10px">Taruh kartu</button>
        </div>
      </div>
    `;
    document.body.appendChild(pop);
    activeOverlay = pop;
    const ta = pop.querySelector<HTMLTextAreaElement>("[data-qp-txt]")!;

    const commitToBoard = async () => {
      const cleaned = normalizePastedMathText(ta.value);
      closeOverlay();
      if (!cleaned) return;
      if (dropWorldX !== undefined && dropWorldY !== undefined) {
        const next = await upsertBoardBlock({
          id: `pst_${Date.now()}`,
          x: dropWorldX,
          y: dropWorldY,
          label: null,
          expression: cleaned,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        renderBoard(next);
        canvas.scheduleViewportSync();
        showToast("Ditempel di papan");
      } else {
        await placeFormulaOnBoard(cleaned);
      }
    };

    pop.querySelector("[data-qp-close]")!.addEventListener("click", closeOverlay);
    pop.querySelector("[data-qp-to-input]")!.addEventListener("click", () => {
      const cleaned = normalizePastedMathText(ta.value);
      closeOverlay();
      if (cleaned && mf) {
        mf.value = cleaned;
        mf.focus();
      }
    });
    pop.querySelector("[data-qp-go]")!.addEventListener("click", () => void commitToBoard());
    ta.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter" && !ke.shiftKey) {
        ke.preventDefault();
        void commitToBoard();
      }
    });
    requestAnimationFrame(() => ta.focus());
  };

  document.getElementById("btn-paste-quick")?.addEventListener("click", () => {
    void (async () => {
      const raw = await readTextFromClipboard();
      const trimmed = raw.trim();
      if (trimmed && isProseOrStepsText(trimmed)) {
        const noteText = trimmed.length > 2000 ? `${trimmed.slice(0, 1997)}...` : trimmed;
        const stageEl = document.getElementById("canvas-stage");
        const r = stageEl ? stageEl.getBoundingClientRect() : { width: 960, height: 640 };
        const wx = Math.round(canvas.screenToWorldX(r.width * 0.5 - 110));
        const wy = Math.round(canvas.screenToWorldY(r.height * 0.36));
        const next = await upsertBoardBlock({
          id: `note_${Date.now()}`,
          x: wx,
          y: wy,
          label: null,
          expression: noteText,
          history_trail: [],
          on_board: true,
          is_answer: false,
          is_note: true,
          title: "Catatan langkah",
        });
        renderBoard(next);
        canvas.scheduleViewportSync();
        showToast("Langkah ditempel sebagai kartu catatan");
        if (isAutoHide) setPeekOpen(false);
        return;
      }
      const cleaned = normalizePastedMathText(trimmed);
      if (cleaned && cleaned.length <= 500) {
        if (mf) {
          mf.value = cleaned;
        }
        await placeFormulaOnBoard(cleaned);
        showToast("Ditempel dari clipboard ke papan");
        if (isAutoHide) setPeekOpen(false);
        return;
      }
      openQuickPastePopover();
    })();
  });

  // Paste formula onto the board with Ctrl+V when no text field is focused.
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
    const rawText = pe.clipboardData?.getData("text/plain")?.trim();
    if (!rawText || rawText.length > 500) return;
    const text = normalizePastedMathText(rawText);
    if (!text) return;
    pe.preventDefault();
    void placeFormulaOnBoard(text);
  });

  // Interactive Statistik Widget Cards pinned directly on Papan (replacing legacy Statistik page).
  const PIE_PALETTE = [
    "#1DA8EB",
    "#0F8B6D",
    "#F59E0B",
    "#8B5CF6",
    "#EF4444",
    "#EC4899",
    "#06B6D4",
    "#6366F1",
  ];
  const PIE_PRESETS: Record<string, { label: string; value: number }[]> = {
    mapel: [
      { label: "Matematika", value: 40 },
      { label: "Fisika", value: 25 },
      { label: "Kimia", value: 20 },
      { label: "Biologi", value: 15 },
    ],
    budget: [
      { label: "Makan", value: 45 },
      { label: "Transport", value: 20 },
      { label: "Tabungan", value: 25 },
      { label: "Lainnya", value: 10 },
    ],
    hobi: [
      { label: "Olahraga", value: 14 },
      { label: "Membaca", value: 9 },
      { label: "Musik", value: 11 },
      { label: "Menggambar", value: 6 },
    ],
  };

  const applyWidgetFullscreenState = (el: HTMLElement, w: BoardStatWidget, z: number) => {
    const isFs = Boolean(w.fullscreen);
    el.classList.toggle("is-fullscreen", isFs);
    const fsBtn = el.querySelector<HTMLButtonElement>("[data-w-fs]");
    if (fsBtn) {
      fsBtn.textContent = isFs ? "⤡ Kecil" : "⤢ Penuh";
    }
    if (isFs) {
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
      el.classList.remove("is-vector-zoom");
      (el.style as CSSStyleDeclaration & { zoom: string }).zoom = "";
      el.style.transform = "";
      el.style.zIndex = "";
      el.style.left = "";
      el.style.top = "";
    } else {
      if (el.parentElement !== spatialLayer) {
        spatialLayer.appendChild(el);
      }
      const savedZ = cardZMap.get(w.id);
      if (savedZ !== undefined) {
        el.style.zIndex = String(savedZ);
      }
      positionWorldCard(el, canvas.worldToScreenX(w.x), canvas.worldToScreenY(w.y), z);
    }
    if (w.onRedraw) {
      requestAnimationFrame(() => w.onRedraw?.());
    }
  };

  const syncBoardWidgetsDom = () => {
    const activeIds = new Set(boardWidgets.map((w) => w.id));
    document.querySelectorAll<HTMLElement>(".board-widget-card[data-widget-id]").forEach((el) => {
      if (!activeIds.has(el.dataset.widgetId ?? "")) {
        el.remove();
      }
    });
    const z = getCardZoom();
    for (const w of boardWidgets) {
      const existing = document.querySelector<HTMLElement>(
        `.board-widget-card[data-widget-id="${CSS.escape(w.id)}"]`,
      );
      if (existing) {
        applyWidgetFullscreenState(existing, w, z);
      }
    }
    syncStepFullscreenBackdrop();
  };

  const dropScalarToBoard = async (label: string, valStr: string, originWidget: BoardStatWidget) => {
    const newId = `stat_${Date.now()}`;
    const inheritedTag = originWidget.colorTag ?? defaultWidgetColorTag(originWidget.kind);
    const next = await upsertBoardBlock({
      id: newId,
      x: originWidget.x + 1.2,
      y: originWidget.y - 3.0,
      label,
      expression: valStr,
      history_trail: [],
      on_board: true,
      is_answer: false,
      color_tag: inheritedTag,
    });
    renderBoard(next);
    addCustomBoardLink("widget", originWidget.id, "block", newId, false);
    bringCardToFront(newId, true);
    showToast(`Kartu ${label} = ${valStr} ditaruh & disambungkan`);
  };

  const computeAdaptiveSliderRange = (
    val: number,
    baseMax: number,
    baseStep: number,
  ): { max: number; step: number } => {
    const rawTarget = Math.max(baseMax, Math.ceil(Math.max(val, 1) * 1.6));
    let max = rawTarget;
    if (rawTarget <= 30) {
      max = Math.ceil(rawTarget / 2) * 2;
    } else if (rawTarget <= 100) {
      max = Math.ceil(rawTarget / 10) * 10;
    } else if (rawTarget <= 500) {
      max = Math.ceil(rawTarget / 25) * 25;
    } else if (rawTarget <= 2000) {
      max = Math.ceil(rawTarget / 100) * 100;
    } else {
      max = Math.ceil(rawTarget / 500) * 500;
    }
    const step = max <= 25 ? baseStep : max <= 200 ? 1 : max <= 1000 ? 5 : 10;
    return { max, step };
  };

  const mountPieWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let pieMode: "pie" | "donut" | "bar" = "pie";
    let pieActiveIdx: number | null = 0;
    let sliderMaxLock: number | null = null;
    let pieData: CategorySlice[] = PIE_PRESETS.mapel.map((item, i) => ({
      ...item,
      color: PIE_PALETTE[i % PIE_PALETTE.length],
    }));

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
        <div class="seg-group">
          <button class="seg-btn is-on" data-pm="pie" type="button">Lingkaran</button>
          <button class="seg-btn" data-pm="donut" type="button">Donat</button>
          <button class="seg-btn" data-pm="bar" type="button">Batang</button>
        </div>
        <span class="formula-note" data-ptotal></span>
      </div>
      <div class="svg-frame pie-chart-frame" data-psvg></div>
      <div class="pie-detail-box" data-pdetail></div>
      <div class="widget-slider-row" data-pslider-wrap>
        <span class="widget-slider-label" data-pslider-lbl>Nilai</span>
        <input class="widget-range" data-pslider type="range" min="0" max="100" step="1" value="40" />
        <input class="solid3d-num-inp" data-pslider-val type="number" min="0" step="any" value="40" title="Ketik angka bebas" />
      </div>
      <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
        <div class="graph-presets">
          <button class="graph-preset-chip" data-ppreset="mapel" type="button">Nilai Mapel</button>
          <button class="graph-preset-chip" data-ppreset="budget" type="button">Pengeluaran</button>
          <button class="graph-preset-chip" data-ppreset="hobi" type="button">Hobi Kelas</button>
        </div>
        <div class="pie-rows" data-prows></div>
        <button class="btn-subtle" data-padd type="button" style="align-self:flex-start">+ Kategori</button>
      </div>
      <div class="widget-footer-actions">
        <span class="formula-note">Ketuk irisan lalu geser slider nilainya langsung</span>
        <button class="btn-subtle" data-psend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu total</button>
      </div>
    `;

    const svgEl = bodyEl.querySelector<HTMLElement>("[data-psvg]")!;
    const detailEl = bodyEl.querySelector<HTMLElement>("[data-pdetail]")!;
    const sliderWrap = bodyEl.querySelector<HTMLElement>("[data-pslider-wrap]")!;
    const sliderLbl = bodyEl.querySelector<HTMLElement>("[data-pslider-lbl]")!;
    const sliderEl = bodyEl.querySelector<HTMLInputElement>("[data-pslider]")!;
    const sliderVal = bodyEl.querySelector<HTMLInputElement>("[data-pslider-val]")!;
    const rowsEl = bodyEl.querySelector<HTMLElement>("[data-prows]")!;
    const totalEl = bodyEl.querySelector<HTMLElement>("[data-ptotal]")!;

    const renderVisualsOnly = () => {
      const total = pieData.reduce(
        (acc, s) => acc + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0),
        0,
      );
      if (pieActiveIdx !== null && (pieActiveIdx < 0 || pieActiveIdx >= pieData.length)) {
        pieActiveIdx = pieData.length > 0 ? 0 : null;
      }
      svgEl.innerHTML =
        pieMode === "bar"
          ? renderCategoryBarChartSvg(pieData, pieActiveIdx)
          : renderPieChartSvg(pieData, pieMode, pieActiveIdx);

      svgEl.querySelectorAll<SVGElement>("[data-slice-idx]").forEach((sEl) => {
        sEl.addEventListener("click", () => {
          const idx = Number(sEl.dataset.sliceIdx);
          if (Number.isFinite(idx)) {
            pieActiveIdx = pieActiveIdx === idx ? null : idx;
            sliderMaxLock = null;
            render();
          }
        });
      });

      const active = pieActiveIdx !== null ? pieData[pieActiveIdx] : undefined;
      if (active && total > 0 && active.value > 0) {
        const pct = (active.value / total) * 100;
        const deg = (active.value / total) * 360;
        detailEl.innerHTML = `
          <div class="pie-detail-top">
            <span class="pie-dot" style="background:${active.color}"></span>
            <strong>${escapeHtml(active.label)}</strong>
            <span>${Number(active.value.toFixed(2))}/${Number(total.toFixed(2))}</span>
            <span class="pie-detail-badges">${pct.toFixed(1)}% · ${deg.toFixed(1)}°</span>
          </div>
          <div class="pie-detail-formula">
            ${renderKatexHtml(`\\frac{${Number(active.value.toFixed(2))}}{${Number(total.toFixed(2))}}\\times 100\\%=${pct.toFixed(1)}\\% \\quad|\\quad \\times 360^\\circ=${deg.toFixed(1)}^\\circ`)}
          </div>
        `;
      } else if (active) {
        detailEl.innerHTML = `
          <div class="pie-detail-top">
            <span class="pie-dot" style="background:${active.color}"></span>
            <strong>${escapeHtml(active.label)}</strong>
            <span class="pie-detail-badges">0% · 0°</span>
          </div>
        `;
      } else {
        detailEl.innerHTML =
          '<span class="formula-note">Ketuk irisan diagram untuk lihat hitungan persen dan sudut.</span>';
      }

      if (active) {
        sliderWrap.style.display = "flex";
        const adaptive = computeAdaptiveSliderRange(active.value, 100, 1);
        const dynMax = sliderMaxLock ?? adaptive.max;
        sliderEl.max = String(dynMax);
        sliderEl.step = String(sliderMaxLock !== null ? (dynMax <= 200 ? 1 : dynMax <= 1000 ? 5 : 10) : adaptive.step);
        sliderEl.value = String(active.value);
        sliderLbl.textContent = active.label.slice(0, 12) || "Nilai";
        if (document.activeElement !== sliderVal) {
          sliderVal.value = String(Number(active.value.toFixed(2)));
        }
      } else {
        sliderWrap.style.display = "none";
      }

      totalEl.textContent = `N = ${Number(total.toFixed(2))}`;
      return total;
    };

    const render = () => {
      const total = renderVisualsOnly();
      rowsEl.innerHTML = "";
      pieData.forEach((slice, idx) => {
        const pct = total > 0 && slice.value > 0 ? (slice.value / total) * 100 : 0;
        const deg = total > 0 && slice.value > 0 ? (slice.value / total) * 360 : 0;
        const row = document.createElement("div");
        row.className = pieActiveIdx === idx ? "pie-row is-active" : "pie-row";
        row.innerHTML = `
          <span class="pie-dot" style="background:${slice.color}"></span>
          <input class="pie-lbl-inp" value="${escapeHtml(slice.label)}" placeholder="Label" />
          <input class="pie-val-inp" type="number" step="any" min="0" value="${slice.value}" />
          <span class="pie-meta">${pct.toFixed(0)}% · ${deg.toFixed(0)}°</span>
          <button class="card-menu-btn" data-pdel type="button">×</button>
        `;
        row.querySelector<HTMLInputElement>(".pie-lbl-inp")!.addEventListener("input", (ev) => {
          slice.label = (ev.currentTarget as HTMLInputElement).value;
          pieActiveIdx = idx;
          renderVisualsOnly();
        });
        row.querySelector<HTMLInputElement>(".pie-val-inp")!.addEventListener("change", (ev) => {
          const v = Number((ev.currentTarget as HTMLInputElement).value);
          slice.value = Number.isFinite(v) && v >= 0 ? v : 0;
          pieActiveIdx = idx;
          sliderMaxLock = null;
          render();
        });
        row.querySelector("[data-pdel]")!.addEventListener("click", () => {
          pieData.splice(idx, 1);
          sliderMaxLock = null;
          render();
        });
        rowsEl.appendChild(row);
      });
    };

    sliderEl.addEventListener("pointerdown", () => {
      const active = pieActiveIdx !== null ? pieData[pieActiveIdx] : undefined;
      if (active) {
        sliderMaxLock = computeAdaptiveSliderRange(active.value, 100, 1).max;
      }
    });
    sliderEl.addEventListener("input", () => {
      if (pieActiveIdx === null || !pieData[pieActiveIdx]) return;
      const v = Number(sliderEl.value);
      if (!Number.isFinite(v) || v < 0) return;
      pieData[pieActiveIdx].value = v;
      renderVisualsOnly();
      const activeRowInp = rowsEl.querySelectorAll<HTMLInputElement>(".pie-val-inp")[pieActiveIdx];
      if (activeRowInp) activeRowInp.value = String(v);
    });
    sliderEl.addEventListener("change", () => {
      sliderMaxLock = null;
      render();
    });
    sliderVal.addEventListener("input", () => {
      if (pieActiveIdx === null || !pieData[pieActiveIdx]) return;
      const v = Number(sliderVal.value);
      if (!Number.isFinite(v) || v < 0) return;
      pieData[pieActiveIdx].value = v;
      sliderMaxLock = null;
      renderVisualsOnly();
      const activeRowInp = rowsEl.querySelectorAll<HTMLInputElement>(".pie-val-inp")[pieActiveIdx];
      if (activeRowInp) activeRowInp.value = String(v);
    });
    sliderVal.addEventListener("change", () => {
      sliderMaxLock = null;
      render();
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-pm]").forEach((btn) => {
      btn.addEventListener("click", () => {
        pieMode = (btn.dataset.pm as "pie" | "donut" | "bar") || "pie";
        bodyEl.querySelectorAll<HTMLButtonElement>("[data-pm]").forEach((b) => {
          b.classList.toggle("is-on", b.dataset.pm === pieMode);
        });
        render();
      });
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-ppreset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const preset = PIE_PRESETS[btn.dataset.ppreset ?? "mapel"];
        if (!preset) return;
        pieData = preset.map((it, i) => ({ ...it, color: PIE_PALETTE[i % PIE_PALETTE.length] }));
        pieActiveIdx = 0;
        sliderMaxLock = null;
        render();
      });
    });

    bodyEl.querySelector("[data-padd]")!.addEventListener("click", () => {
      const idx = pieData.length;
      pieData.push({ label: `Kategori ${idx + 1}`, value: 10, color: PIE_PALETTE[idx % PIE_PALETTE.length] });
      pieActiveIdx = idx;
      sliderMaxLock = null;
      render();
    });

    bodyEl.querySelector("[data-psend]")!.addEventListener("click", () => {
      const total = pieData.reduce((acc, s) => acc + (s.value > 0 ? s.value : 0), 0);
      if (total > 0) void dropScalarToBoard("total", String(Number(total.toFixed(4))), w);
    });

    render();
  };

  const mountSummaryWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let rawData = "2, 4, 4, 4, 5, 5, 7, 9, 30";
    let mu0 = 5;
    let binCount = 5;
    let activeBinIdx: number | null = null;
    let viewTab: "charts" | "steps" | "ttest" = "charts";
    let lastMean = 7.778;
    let currentVals: number[] = [2, 4, 4, 4, 5, 5, 7, 9, 30];
    let trackedMaxIdx = 8;
    let outlierSliderLocked = false;
    let lastBins: { start: number; end: number; count: number }[] = [];
    let runningSummary = false;
    let pendingSummary = false;

    bodyEl.innerHTML = `
      <div class="seg-group">
        <button class="seg-btn is-on" data-sv="charts" type="button">Grafik</button>
        <button class="seg-btn" data-sv="steps" type="button">Langkah</button>
        <button class="seg-btn" data-sv="ttest" type="button">Uji-t</button>
      </div>
      <div class="stats-grid" data-ssum></div>
      <div data-spane="charts" style="display:flex;flex-direction:column;gap:6px">
        <div class="svg-frame" data-sbox></div>
        <div class="widget-slider-row" data-sout-wrap title="Geser nilai terbesar untuk lihat Mean x̄ bergerak sedangkan Median tetap">
          <span class="widget-slider-label">Nilai maks</span>
          <input class="widget-range" data-sout-slider type="range" min="2" max="50" step="0.5" value="30" />
          <span class="widget-slider-val" data-sout-val>30</span>
        </div>
        <div class="svg-frame" data-shist></div>
        <div class="widget-slider-row">
          <span class="widget-slider-label">Batang</span>
          <input class="widget-range" data-sbin-slider type="range" min="3" max="12" step="1" value="5" />
          <span class="widget-slider-val" data-sbin-val>5</span>
        </div>
        <div class="hist-info-pill" data-sbin-info style="display:none"></div>
      </div>
      <div class="stats-steps-box" data-spane="steps" style="display:none"></div>
      <div data-spane="ttest" style="display:none;flex-direction:column;gap:7px">
        <div class="widget-num-row">
          <label class="widget-num-field">μ₀ <input data-smu0 type="number" step="any" value="5" /></label>
          <button class="btn-primary" data-srun-t type="button" style="min-height:28px;padding:4px 10px">Uji-t</button>
        </div>
        <div class="stats-grid" data-stres></div>
      </div>
      <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
        <div class="graph-presets">
          <button class="graph-preset-chip" data-spreset="2, 4, 4, 4, 5, 5, 7, 9, 30" type="button">Data Pencilan</button>
          <button class="graph-preset-chip" data-spreset="70, 75, 80, 80, 85, 90, 95" type="button">Nilai Ujian</button>
          <button class="graph-preset-chip" data-spreset="158, 160, 162, 165, 165, 168, 170, 174" type="button">Tinggi Badan</button>
        </div>
        <textarea class="text-area" data-sinput>${rawData}</textarea>
        <div class="inline-form">
          <button class="btn-primary" data-srun type="button" style="min-height:28px;padding:4px 10px">Hitung</button>
          <span class="error-text" data-serr></span>
        </div>
      </div>
      <div class="widget-footer-actions">
        <span class="formula-note">Geser Nilai maks: lihat x̄ (kuning) vs Median (merah)</span>
        <button class="btn-subtle" data-ssend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu Mean</button>
      </div>
    `;

    const inputEl = bodyEl.querySelector<HTMLTextAreaElement>("[data-sinput]")!;
    const mu0El = bodyEl.querySelector<HTMLInputElement>("[data-smu0]")!;
    const errEl = bodyEl.querySelector<HTMLElement>("[data-serr]")!;
    const sumEl = bodyEl.querySelector<HTMLElement>("[data-ssum]")!;
    const boxEl = bodyEl.querySelector<HTMLElement>("[data-sbox]")!;
    const histEl = bodyEl.querySelector<HTMLElement>("[data-shist]")!;
    const outWrap = bodyEl.querySelector<HTMLElement>("[data-sout-wrap]")!;
    const outSlider = bodyEl.querySelector<HTMLInputElement>("[data-sout-slider]")!;
    const outVal = bodyEl.querySelector<HTMLElement>("[data-sout-val]")!;
    const binSlider = bodyEl.querySelector<HTMLInputElement>("[data-sbin-slider]")!;
    const binVal = bodyEl.querySelector<HTMLElement>("[data-sbin-val]")!;
    const binInfoEl = bodyEl.querySelector<HTMLElement>("[data-sbin-info]")!;
    const stepsEl = bodyEl.querySelector<HTMLElement>('[data-spane="steps"]')!;
    const tresEl = bodyEl.querySelector<HTMLElement>("[data-stres]")!;

    const syncView = () => {
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-sv]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.sv === viewTab);
      });
      bodyEl.querySelectorAll<HTMLElement>("[data-spane]").forEach((p) => {
        p.style.display = p.dataset.spane === viewTab ? "flex" : "none";
      });
    };

    const renderHistAndBind = (totalCount: number) => {
      if (activeBinIdx !== null && (activeBinIdx < 0 || activeBinIdx >= lastBins.length)) {
        activeBinIdx = null;
      }
      histEl.innerHTML = renderHistogramSvg(lastBins, activeBinIdx);
      histEl.querySelectorAll<SVGElement>("[data-bin-idx]").forEach((bar) => {
        bar.addEventListener("click", () => {
          const idx = Number(bar.dataset.binIdx);
          if (!Number.isFinite(idx)) return;
          activeBinIdx = activeBinIdx === idx ? null : idx;
          renderHistAndBind(totalCount);
        });
      });
      if (activeBinIdx !== null && lastBins[activeBinIdx]) {
        const b = lastBins[activeBinIdx];
        const pct = totalCount > 0 ? ((b.count / totalCount) * 100).toFixed(1) : "0";
        binInfoEl.style.display = "block";
        binInfoEl.textContent = `Batang #${activeBinIdx + 1}: [${b.start.toFixed(1)}, ${b.end.toFixed(1)}] · ${b.count} data (${pct}%)`;
      } else {
        binInfoEl.style.display = "none";
      }
    };

    const syncOutlierSliderBounds = (vals: number[]) => {
      if (vals.length < 2) {
        outWrap.style.display = "none";
        return;
      }
      outWrap.style.display = "flex";
      let maxIdx = 0;
      let minV = vals[0];
      let maxV = vals[0];
      for (let i = 1; i < vals.length; i++) {
        if (vals[i] > maxV) {
          maxV = vals[i];
          maxIdx = i;
        }
        if (vals[i] < minV) minV = vals[i];
      }
      if (!outlierSliderLocked) {
        trackedMaxIdx = maxIdx;
        const span = Math.max(10, maxV - minV);
        const lo = Math.floor(minV);
        const hi = Math.ceil(maxV + span * 0.85);
        outSlider.min = String(lo);
        outSlider.max = String(hi);
        outSlider.step = span > 60 ? "1" : "0.5";
      }
      const cur = vals[trackedMaxIdx] ?? maxV;
      outSlider.value = String(cur);
      outVal.textContent = Number.isInteger(cur) ? String(cur) : cur.toFixed(1);
    };

    const run = async (fromSlider = false) => {
      if (runningSummary) {
        pendingSummary = true;
        return;
      }
      runningSummary = true;
      try {
        if (!fromSlider) {
          rawData = inputEl.value;
          currentVals = rawData
            .split(/[\s,;]+/)
            .map((s) => Number(s.trim()))
            .filter((n) => Number.isFinite(n));
        }
        const vals = currentVals;
        try {
          const res = await computeStatistics(vals, binCount);
          errEl.textContent = "";
          const s = res.summary;
          lastMean = s.mean;
          lastBins = res.histogram;
          sumEl.innerHTML = [
            ["Mean (x̄)", s.mean.toFixed(3)],
            ["Median", s.median.toFixed(3)],
            ["Std Dev (s)", s.sample_std_dev !== null ? s.sample_std_dev.toFixed(3) : "-"],
          ]
            .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
            .join("");
          boxEl.innerHTML = renderBoxPlotSvg(s);
          renderHistAndBind(s.count);
          syncOutlierSliderBounds(vals);

          const sorted = [...vals].sort((a, b) => a - b);
          const sortedText = sorted.slice(0, 14).join(", ") + (sorted.length > 14 ? ", ..." : "");
          const varSample = s.sample_variance !== null ? s.sample_variance.toFixed(3) : "-";
          const sdSample = s.sample_std_dev !== null ? s.sample_std_dev.toFixed(3) : "-";
          stepsEl.innerHTML = `
            <div class="stats-step-item"><div class="step-desc">1. Data terurut (n = ${s.count})</div><div style="font:600 11.5px var(--font-mono)">${escapeHtml(sortedText)}</div></div>
            <div class="stats-step-item"><div class="step-desc">2. Mean</div><div>${renderKatexHtml(`\\bar{x}=\\frac{${Number(s.sum.toFixed(4))}}{${s.count}}=${s.mean.toFixed(4)}`)}</div></div>
            <div class="stats-step-item"><div class="step-desc">3. Kuartil &amp; Median</div><div>${renderKatexHtml(`Q_1=${s.q1.toFixed(2)},\\;\\text{Med}=${s.median.toFixed(2)},\\;Q_3=${s.q3.toFixed(2)}`)}</div></div>
            <div class="stats-step-item"><div class="step-desc">4. Varians &amp; SD</div><div>${renderKatexHtml(`s^2=${varSample},\\quad s=${sdSample}`)}</div></div>
          `;
        } catch (e) {
          errEl.textContent = String(e);
        }

        if (!fromSlider || viewTab === "ttest") {
          try {
            mu0 = Number(mu0El.value);
            const t = await computeTTest(vals, mu0);
            tresEl.innerHTML = [
              ["Statistik t", t.t_stat.toFixed(4)],
              ["df", String(Math.round(t.df))],
              ["Nilai p", t.p_value_two_tailed < 0.0001 ? t.p_value_two_tailed.toExponential(2) : t.p_value_two_tailed.toFixed(4)],
              ["Selang 95%", `[${t.ci95_low.toFixed(2)}, ${t.ci95_high.toFixed(2)}]`],
              ["α = 0,05", t.significant_005 ? "Signifikan" : "Belum signifikan"],
            ]
              .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
              .join("");
          } catch {
            tresEl.innerHTML = "";
          }
        }
      } finally {
        runningSummary = false;
        if (pendingSummary) {
          pendingSummary = false;
          void run(true);
        }
      }
    };

    outSlider.addEventListener("pointerdown", () => {
      outlierSliderLocked = true;
    });
    outSlider.addEventListener("input", () => {
      const v = Number(outSlider.value);
      if (!Number.isFinite(v) || trackedMaxIdx < 0 || trackedMaxIdx >= currentVals.length) return;
      currentVals[trackedMaxIdx] = v;
      outVal.textContent = Number.isInteger(v) ? String(v) : v.toFixed(1);
      inputEl.value = currentVals.map((n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))).join(", ");
      void run(true);
    });
    outSlider.addEventListener("change", () => {
      outlierSliderLocked = false;
      void run(false);
    });

    binSlider.addEventListener("input", () => {
      binCount = Math.max(3, Math.min(12, Math.round(Number(binSlider.value) || 5)));
      binVal.textContent = String(binCount);
      activeBinIdx = null;
      void run(true);
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-sv]").forEach((b) => {
      b.addEventListener("click", () => {
        viewTab = (b.dataset.sv as "charts" | "steps" | "ttest") || "charts";
        syncView();
        if (viewTab === "ttest") void run(false);
      });
    });
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-spreset]").forEach((b) => {
      b.addEventListener("click", () => {
        inputEl.value = b.dataset.spreset ?? rawData;
        outlierSliderLocked = false;
        activeBinIdx = null;
        void run(false);
      });
    });
    bodyEl.querySelector("[data-srun]")!.addEventListener("click", () => {
      outlierSliderLocked = false;
      void run(false);
    });
    bodyEl.querySelector("[data-srun-t]")!.addEventListener("click", () => void run(false));
    bodyEl.querySelector("[data-ssend]")!.addEventListener("click", () => {
      void dropScalarToBoard("mean", Number(lastMean.toFixed(4)).toString(), w);
    });

    syncView();
    void run(false);
  };

  const mountNormalWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let mode: "lte" | "between" | "gte" = "between";
    let lastPct = 68.27;
    let playing = false;
    let playRaf: number | null = null;
    let playDir: 1 | -1 = 1;
    let playLastTs = 0;
    let runningNorm = false;
    let pendingNorm = false;

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
        <div class="seg-group">
          <button class="seg-btn" data-nm="lte" type="button">X ≤ x₁</button>
          <button class="seg-btn is-on" data-nm="between" type="button">x₁ ≤ X ≤ x₂</button>
          <button class="seg-btn" data-nm="gte" type="button">X ≥ x₁</button>
        </div>
        <button class="btn-subtle" data-nplay type="button" style="min-height:26px;padding:3px 9px;font-size:11px">▶ Putar</button>
      </div>
      <div class="stats-grid" data-nres></div>
      <div class="svg-frame" data-nsvg></div>
      <div class="graph-presets">
        <button class="graph-preset-chip" data-nemp="1" type="button">±1σ (68%)</button>
        <button class="graph-preset-chip" data-nemp="2" type="button">±2σ (95%)</button>
        <button class="graph-preset-chip" data-nemp="3" type="button">±3σ (99.7%)</button>
      </div>
      <div class="widget-slider-row">
        <span class="widget-slider-label">Batas x₁</span>
        <input class="widget-range" data-nx1-rng type="range" min="-3.5" max="3.5" step="0.05" value="-1" />
        <span class="widget-slider-val" data-nx1-val>-1</span>
      </div>
      <div class="widget-slider-row" data-nx2-rng-wrap>
        <span class="widget-slider-label">Batas x₂</span>
        <input class="widget-range" data-nx2-rng type="range" min="-3.5" max="3.5" step="0.05" value="1" />
        <span class="widget-slider-val" data-nx2-val>1</span>
      </div>
      <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
        <div class="graph-presets">
          <button class="graph-preset-chip" data-np="std" type="button">Standar Z</button>
          <button class="graph-preset-chip" data-np="sigma1" type="button">Rentang ±1σ</button>
          <button class="graph-preset-chip" data-np="iq" type="button">Skor IQ</button>
        </div>
        <div class="widget-num-row">
          <label class="widget-num-field">μ <input data-nmu type="number" step="any" value="0" /></label>
          <label class="widget-num-field">σ <input data-nsd type="number" step="any" value="1" /></label>
          <label class="widget-num-field">x₁ <input data-nx1 type="number" step="any" value="-1" /></label>
          <label class="widget-num-field" data-nx2w>x₂ <input data-nx2 type="number" step="any" value="1" /></label>
        </div>
        <div class="inline-form">
          <button class="btn-primary" data-nrun type="button" style="min-height:28px;padding:4px 10px">Hitung</button>
          <span class="error-text" data-nerr></span>
        </div>
      </div>
      <div class="widget-footer-actions">
        <span class="formula-note">Geser x₁ / x₂ atau tekan ▶ Putar</span>
        <button class="btn-subtle" data-nsend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu %</button>
      </div>
    `;

    const muEl = bodyEl.querySelector<HTMLInputElement>("[data-nmu]")!;
    const sdEl = bodyEl.querySelector<HTMLInputElement>("[data-nsd]")!;
    const x1El = bodyEl.querySelector<HTMLInputElement>("[data-nx1]")!;
    const x2El = bodyEl.querySelector<HTMLInputElement>("[data-nx2]")!;
    const x2Wrap = bodyEl.querySelector<HTMLElement>("[data-nx2w]")!;
    const x1Rng = bodyEl.querySelector<HTMLInputElement>("[data-nx1-rng]")!;
    const x2Rng = bodyEl.querySelector<HTMLInputElement>("[data-nx2-rng]")!;
    const x1ValEl = bodyEl.querySelector<HTMLElement>("[data-nx1-val]")!;
    const x2ValEl = bodyEl.querySelector<HTMLElement>("[data-nx2-val]")!;
    const x2RngWrap = bodyEl.querySelector<HTMLElement>("[data-nx2-rng-wrap]")!;
    const playBtn = bodyEl.querySelector<HTMLButtonElement>("[data-nplay]")!;
    const resEl = bodyEl.querySelector<HTMLElement>("[data-nres]")!;
    const svgEl = bodyEl.querySelector<HTMLElement>("[data-nsvg]")!;
    const errEl = bodyEl.querySelector<HTMLElement>("[data-nerr]")!;

    const stopPlay = () => {
      playing = false;
      playBtn.classList.remove("is-on");
      playBtn.textContent = "▶ Putar";
      if (playRaf !== null) {
        cancelAnimationFrame(playRaf);
        playRaf = null;
      }
    };
    w.onDestroy = stopPlay;

    const syncSliders = () => {
      const mu = Number(muEl.value) || 0;
      const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
      const lo = mu - 3.5 * sd;
      const hi = mu + 3.5 * sd;
      const step = Math.max(0.01, Number((sd * 0.05).toFixed(3)));
      for (const rng of [x1Rng, x2Rng]) {
        rng.min = String(lo);
        rng.max = String(hi);
        rng.step = String(step);
      }
      const v1 = Number(x1El.value);
      const v2 = Number(x2El.value);
      x1Rng.value = String(Number.isFinite(v1) ? clamp(v1, lo, hi) : mu - sd);
      x2Rng.value = String(Number.isFinite(v2) ? clamp(v2, lo, hi) : mu + sd);
      x1ValEl.textContent = Number.isFinite(v1) ? Number(v1.toFixed(2)).toString() : "-";
      x2ValEl.textContent = Number.isFinite(v2) ? Number(v2.toFixed(2)).toString() : "-";
    };

    const syncMode = () => {
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-nm]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.nm === mode);
      });
      x2Wrap.style.display = mode === "between" ? "inline-flex" : "none";
      x2RngWrap.style.display = mode === "between" ? "flex" : "none";
      syncSliders();
    };

    const run = async () => {
      if (runningNorm) {
        pendingNorm = true;
        return;
      }
      runningNorm = true;
      try {
        const mu = Number(muEl.value);
        const sd = Number(sdEl.value);
        const x1 = Number(x1El.value);
        const x2 = mode === "between" ? Number(x2El.value) : null;
        try {
          const r = await computeNormalProb(mu, sd, mode, x1, x2);
          errEl.textContent = "";
          lastPct = r.percent;
          const zLbl =
            r.mode === "between" && r.z2 !== null ? `${r.z1.toFixed(2)}..${r.z2.toFixed(2)}` : r.z1.toFixed(3);
          resEl.innerHTML = [
            ["Peluang", r.probability.toFixed(4)],
            ["Persen", `${r.percent.toFixed(2)}%`],
            ["Skor z", zLbl],
          ]
            .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
            .join("");
          svgEl.innerHTML = renderNormalDistSvg(r);
        } catch (e) {
          errEl.textContent = String(e);
        }
      } finally {
        runningNorm = false;
        if (pendingNorm) {
          pendingNorm = false;
          void run();
        }
      }
    };

    const stepPlay = (ts: number) => {
      if (!playing) return;
      const dt = playLastTs ? Math.min((ts - playLastTs) / 1000, 0.05) : 0.016;
      playLastTs = ts;
      const mu = Number(muEl.value) || 0;
      const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
      const lo = mu - 3 * sd;
      const hi = mu + 3 * sd;
      let next = (Number(x1El.value) || lo) + playDir * sd * 1.15 * dt;
      if (next >= hi) {
        next = hi;
        playDir = -1;
      } else if (next <= lo) {
        next = lo;
        playDir = 1;
      }
      const rounded = Number(next.toFixed(2));
      x1El.value = String(rounded);
      x1Rng.value = String(rounded);
      x1ValEl.textContent = String(rounded);
      void run();
      playRaf = requestAnimationFrame(stepPlay);
    };

    playBtn.addEventListener("click", () => {
      if (playing) {
        stopPlay();
        return;
      }
      if (mode === "between") {
        mode = "lte";
        syncMode();
      }
      playing = true;
      playLastTs = 0;
      playBtn.classList.add("is-on");
      playBtn.textContent = "⏸ Jeda";
      playRaf = requestAnimationFrame(stepPlay);
    });

    x1Rng.addEventListener("input", () => {
      stopPlay();
      const v = Number(Number(x1Rng.value).toFixed(2));
      x1El.value = String(v);
      x1ValEl.textContent = String(v);
      void run();
    });

    x2Rng.addEventListener("input", () => {
      stopPlay();
      const v = Number(Number(x2Rng.value).toFixed(2));
      x2El.value = String(v);
      x2ValEl.textContent = String(v);
      void run();
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-nemp]").forEach((b) => {
      b.addEventListener("click", () => {
        stopPlay();
        const k = Number(b.dataset.nemp) || 1;
        const mu = Number(muEl.value) || 0;
        const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
        mode = "between";
        x1El.value = String(Number((mu - k * sd).toFixed(2)));
        x2El.value = String(Number((mu + k * sd).toFixed(2)));
        syncMode();
        void run();
      });
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-nm]").forEach((b) => {
      b.addEventListener("click", () => {
        stopPlay();
        mode = (b.dataset.nm as "lte" | "between" | "gte") || "between";
        syncMode();
        void run();
      });
    });
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-np]").forEach((b) => {
      b.addEventListener("click", () => {
        stopPlay();
        const p = b.dataset.np;
        if (p === "std") {
          muEl.value = "0"; sdEl.value = "1"; mode = "lte"; x1El.value = "1.96";
        } else if (p === "sigma1") {
          muEl.value = "0"; sdEl.value = "1"; mode = "between"; x1El.value = "-1"; x2El.value = "1";
        } else if (p === "iq") {
          muEl.value = "100"; sdEl.value = "15"; mode = "gte"; x1El.value = "130";
        }
        syncMode();
        void run();
      });
    });
    bodyEl.querySelector("[data-nrun]")!.addEventListener("click", () => {
      stopPlay();
      syncSliders();
      void run();
    });
    bodyEl.querySelector("[data-nsend]")!.addEventListener("click", () => {
      void dropScalarToBoard("p", `${lastPct.toFixed(2)}%`, w);
    });

    // Drag handler for Normal distribution x1/x2 markers.
    let dragNormHandle: "x1" | "x2" | null = null;
    const applyNormPointerX = (clientX: number) => {
      if (!dragNormHandle) return;
      const svg = svgEl.querySelector<SVGSVGElement>("svg.norm-interactive-svg");
      if (!svg) return;
      const nb = (svg.dataset.nbounds ?? "").split(",").map(Number);
      if (nb.length !== 7 || nb.some((n) => !Number.isFinite(n))) return;
      const [mu, sd, zMin, zMax, padL, padR, vbW] = nb;
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0) return;
      const vx = ((clientX - rect.left) / rect.width) * vbW;
      const plotW = vbW - padL - padR;
      const z = clamp(zMin + ((vx - padL) / plotW) * (zMax - zMin), -3.5, 3.5);
      const xVal = Number((mu + z * sd).toFixed(2));
      if (dragNormHandle === "x1") {
        x1El.value = String(xVal);
        x1Rng.value = String(xVal);
        x1ValEl.textContent = String(xVal);
      } else {
        x2El.value = String(xVal);
        x2Rng.value = String(xVal);
        x2ValEl.textContent = String(xVal);
      }
      void run();
    };
    svgEl.addEventListener("pointerdown", (pe) => {
      const hEl = (pe.target as Element | null)?.closest<SVGElement>("[data-norm-handle]");
      if (!hEl) return;
      const key = hEl.dataset.normHandle as "x1" | "x2" | undefined;
      if (key !== "x1" && key !== "x2") return;
      pe.stopPropagation();
      stopPlay();
      dragNormHandle = key;
      try {
        svgEl.setPointerCapture(pe.pointerId);
      } catch {
        // ignore
      }
      applyNormPointerX(pe.clientX);
    });
    svgEl.addEventListener("pointermove", (pe) => {
      if (!dragNormHandle) return;
      applyNormPointerX(pe.clientX);
    });
    const endNormDrag = () => {
      dragNormHandle = null;
    };
    svgEl.addEventListener("pointerup", endNormDrag);
    svgEl.addEventListener("pointercancel", endNormDrag);

    syncMode();
    void run();
  };

  const mountRegressionWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    const DEFAULT_PTS: [number, number][] = [
      [1, 3.1],
      [2, 4.9],
      [3, 7.2],
      [4, 8.8],
      [5, 11.1],
    ];
    let degree = 1;
    let showResiduals = true;
    let showSquares = false;
    let lastR2 = 0.99;
    let points: [number, number][] = DEFAULT_PTS.map(([x, y]) => [x, y]);
    let runningReg = false;
    let pendingReg = false;
    let dragPtIdx: number | null = null;
    let dragBounds: number[] | null = null;

    const formatPts = (pts: [number, number][]) =>
      pts.map(([x, y]) => `${Number(x.toFixed(2))}, ${Number(y.toFixed(2))}`).join("\n");

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
        <div class="seg-group">
          <button class="seg-btn is-on" data-rd="1" type="button">Linear</button>
          <button class="seg-btn" data-rd="2" type="button">Kuadrat</button>
          <button class="seg-btn" data-rd="3" type="button">Kubik</button>
        </div>
        <div style="display:flex;gap:4px">
          <button class="btn-subtle is-on" data-rres type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Tampilkan garis galat (residual)">Galat</button>
          <button class="btn-subtle" data-rsq type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Tampilkan kotak kuadrat terkecil (Least Squares)">Kotak²</button>
          <button class="btn-subtle" data-rreset type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Kembalikan titik awal">Reset</button>
        </div>
      </div>
      <div data-req style="overflow-x:auto"></div>
      <div class="svg-frame" data-rsvg></div>
      <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
        <textarea class="text-area" data-rinput>${formatPts(points)}</textarea>
        <div class="inline-form">
          <button class="btn-primary" data-rrun type="button" style="min-height:28px;padding:4px 10px">Hitung Regresi</button>
          <span class="error-text" data-rerr></span>
        </div>
      </div>
      <div class="widget-footer-actions">
        <span class="formula-note">Seret titik, ketuk ruang kosong (+titik), klik 2× hapus</span>
        <button class="btn-subtle" data-rsend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu R²</button>
      </div>
    `;

    const inpEl = bodyEl.querySelector<HTMLTextAreaElement>("[data-rinput]")!;
    const eqEl = bodyEl.querySelector<HTMLElement>("[data-req]")!;
    const svgEl = bodyEl.querySelector<HTMLElement>("[data-rsvg]")!;
    const errEl = bodyEl.querySelector<HTMLElement>("[data-rerr]")!;
    const resBtn = bodyEl.querySelector<HTMLButtonElement>("[data-rres]")!;
    const sqBtn = bodyEl.querySelector<HTMLButtonElement>("[data-rsq]")!;

    const clientToData = (
      svg: SVGSVGElement,
      bounds: number[],
      clientX: number,
      clientY: number,
    ): [number, number] | null => {
      const rect = svg.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const [loX, hiX, loY, hiY, padL, padR, padT, padB, vbW = 440, vbH = 228] = bounds;
      const vx = ((clientX - rect.left) / rect.width) * vbW;
      const vy = ((clientY - rect.top) / rect.height) * vbH;
      const plotW = vbW - padL - padR;
      const plotH = vbH - padT - padB;
      if (vx < padL - 8 || vx > vbW - padR + 8 || vy < padT - 8 || vy > vbH - padB + 8) {
        return null;
      }
      const x = loX + ((vx - padL) / plotW) * (hiX - loX);
      const y = hiY - ((vy - padT) / plotH) * (hiY - loY);
      return [Number(x.toFixed(2)), Number(y.toFixed(2))];
    };

    const run = async (fromTextarea = false) => {
      if (runningReg) {
        pendingReg = true;
        return;
      }
      runningReg = true;
      try {
        if (fromTextarea) {
          points = inpEl.value
            .split(/\n+/)
            .map((line) => line.split(/[\s,;]+/).map(Number))
            .filter((pair) => pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
            .map((pair) => [pair[0], pair[1]]);
        }
        try {
          const reg = await computeRegression(points, degree);
          errEl.textContent = "";
          lastR2 = reg.r_squared;
          const terms = reg.coefficients
            .map((c, i) =>
              i === 0 ? c.toFixed(3) : `${c >= 0 ? "+" : ""}${c.toFixed(3)}x${i > 1 ? `^${i}` : ""}`,
            )
            .join(" ");
          eqEl.innerHTML = renderKatexHtml(`y = ${terms} \\quad (R^2 = ${reg.r_squared.toFixed(4)})`);
          svgEl.innerHTML = renderScatterRegressionSvg(points, reg, showResiduals, showSquares, dragPtIdx);
        } catch (e) {
          errEl.textContent = String(e);
        }
      } finally {
        runningReg = false;
        if (pendingReg) {
          pendingReg = false;
          void run(false);
        }
      }
    };

    svgEl.addEventListener("pointerdown", (pe) => {
      const svg = svgEl.querySelector<SVGSVGElement>("svg.reg-interactive-svg");
      if (!svg) return;
      const bounds = (svg.dataset.bounds ?? "").split(",").map(Number);
      if (bounds.length < 8 || bounds.some((n) => !Number.isFinite(n))) return;

      const hitPt = (pe.target as Element | null)?.closest<SVGElement>("[data-reg-pt]");
      if (hitPt) {
        const idx = Number(hitPt.dataset.regPt);
        if (Number.isFinite(idx) && idx >= 0 && idx < points.length) {
          pe.stopPropagation();
          dragPtIdx = idx;
          dragBounds = bounds;
          try {
            svgEl.setPointerCapture(pe.pointerId);
          } catch {
            // ignore
          }
          void run(false);
        }
        return;
      }

      // Clicking empty plot area adds a new data point.
      const mapped = clientToData(svg, bounds, pe.clientX, pe.clientY);
      if (mapped) {
        pe.stopPropagation();
        points.push(mapped);
        inpEl.value = formatPts(points);
        void run(false);
      }
    });

    svgEl.addEventListener("pointermove", (pe) => {
      if (dragPtIdx === null || !dragBounds) return;
      const svg = svgEl.querySelector<SVGSVGElement>("svg.reg-interactive-svg");
      if (!svg) return;
      const mapped = clientToData(svg, dragBounds, pe.clientX, pe.clientY);
      if (!mapped) return;
      points[dragPtIdx] = mapped;
      inpEl.value = formatPts(points);
      void run(false);
    });

    const stopPtDrag = () => {
      if (dragPtIdx !== null) {
        dragPtIdx = null;
        dragBounds = null;
        void run(false);
      }
    };
    svgEl.addEventListener("pointerup", stopPtDrag);
    svgEl.addEventListener("pointercancel", stopPtDrag);

    svgEl.addEventListener("dblclick", (de) => {
      const hitPt = (de.target as Element | null)?.closest<SVGElement>("[data-reg-pt]");
      if (!hitPt) return;
      const idx = Number(hitPt.dataset.regPt);
      if (Number.isFinite(idx) && points.length > degree + 1) {
        de.stopPropagation();
        points.splice(idx, 1);
        inpEl.value = formatPts(points);
        void run(false);
      }
    });

    resBtn.addEventListener("click", () => {
      showResiduals = !showResiduals;
      resBtn.classList.toggle("is-on", showResiduals);
      void run(false);
    });

    sqBtn.addEventListener("click", () => {
      showSquares = !showSquares;
      sqBtn.classList.toggle("is-on", showSquares);
      void run(false);
    });

    bodyEl.querySelector("[data-rreset]")!.addEventListener("click", () => {
      points = DEFAULT_PTS.map(([x, y]) => [x, y]);
      inpEl.value = formatPts(points);
      void run(false);
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-rd]").forEach((b) => {
      b.addEventListener("click", () => {
        degree = Number(b.dataset.rd) || 1;
        bodyEl.querySelectorAll<HTMLButtonElement>("[data-rd]").forEach((btn) => {
          btn.classList.toggle("is-on", Number(btn.dataset.rd) === degree);
        });
        void run(false);
      });
    });
    bodyEl.querySelector("[data-rrun]")!.addEventListener("click", () => void run(true));
    bodyEl.querySelector("[data-rsend]")!.addEventListener("click", () => {
      void dropScalarToBoard("R2", Number(lastR2.toFixed(4)).toString(), w);
    });
    void run(false);
  };

  const mountSolid3DWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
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
        dark: currentTheme === "dark",
      });
    };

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
      if (!autoSpin) return;
      const dt = spinLastTs ? Math.min((ts - spinLastTs) / 1000, 0.05) : 0.016;
      spinLastTs = ts;
      yaw += dt * 0.72;
      redrawCanvas();
      spinRaf = requestAnimationFrame(stepSpin);
    };

    w.onRedraw = redrawCanvas;
    w.onDestroy = stopSpin;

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
      void dropScalarToBoard("L_air", fmtUnitNum(m.volumeLiters, 4), w);
    });
    bodyEl.querySelector("[data-s3d-send-v]")!.addEventListener("click", () => {
      const m = computeSolidMetrics(kind, params, unit);
      void dropScalarToBoard("V", m.volumeExprForBoard, w);
    });
    bodyEl.querySelector("[data-s3d-send-a]")!.addEventListener("click", () => {
      const m = computeSolidMetrics(kind, params, unit);
      void dropScalarToBoard("L", m.areaExprForBoard, w);
    });

    renderSliders();
    renderMetricsAndPanes();
    requestAnimationFrame(redrawCanvas);
  };

  const mountUnitsWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let mode: "convert" | "mixed" = "convert";
    let dim: UnitDimension = "length";
    let fromKey = "m";
    let inputVal = 1.5;
    let mixedExpr = "1 km + 250 m - 50 cm";
    let mixedTargetKey = "m";
    let lastDropVal = "1.5";
    let lastDropLbl = "u";

    bodyEl.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
        <div class="seg-group">
          <button class="seg-btn is-on" data-um="convert" type="button">Konversi</button>
          <button class="seg-btn" data-um="mixed" type="button">Hitung campur</button>
        </div>
        <div class="seg-group" data-udim-group>
          <button class="seg-btn is-on" data-udim="length" type="button">Panjang</button>
          <button class="seg-btn" data-udim="area" type="button">Luas</button>
          <button class="seg-btn" data-udim="volume" type="button">Volume &amp; Air</button>
        </div>
      </div>

      <div data-upane="convert" style="display:flex;flex-direction:column;gap:7px">
        <div class="widget-num-row">
          <label class="widget-num-field" style="flex:1">Nilai
            <input data-uval type="number" step="any" value="1.5" style="width:100%" />
          </label>
        </div>
        <div class="solid3d-shape-bar" data-ufrom-bar></div>
        <div class="unit-conv-grid" data-ugrid></div>
      </div>

      <div data-upane="mixed" style="display:none;flex-direction:column;gap:7px">
        <div class="graph-presets">
          <button class="graph-preset-chip" data-upreset="1 km + 250 m - 50 cm" type="button">km + m − cm</button>
          <button class="graph-preset-chip" data-upreset="1 m3 - 250 L + 500 mL" type="button">m³ − L + mL</button>
          <button class="graph-preset-chip" data-upreset="2.5 ha - 4500 m2" type="button">ha − m²</button>
        </div>
        <input class="text-input" data-umixed value="${escapeHtml(mixedExpr)}" placeholder="Mis. 1 km + 250 m - 50 cm atau 2 L - 500 mL" style="width:100%" />
        <div class="solid3d-shape-bar" data-utarget-bar></div>
        <div class="error-text" data-uerr></div>
        <div class="stats-steps-box" data-usteps></div>
      </div>

      <div class="widget-footer-actions">
        <span class="formula-note" data-unote>Satuan beda jenis (mis. m + L) ditolak otomatis</span>
        <button class="btn-subtle" data-usend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Taruh hasil</button>
      </div>
    `;

    const dimGroup = bodyEl.querySelector<HTMLElement>("[data-udim-group]")!;
    const valInp = bodyEl.querySelector<HTMLInputElement>("[data-uval]")!;
    const fromBar = bodyEl.querySelector<HTMLElement>("[data-ufrom-bar]")!;
    const gridEl = bodyEl.querySelector<HTMLElement>("[data-ugrid]")!;
    const mixedInp = bodyEl.querySelector<HTMLInputElement>("[data-umixed]")!;
    const targetBar = bodyEl.querySelector<HTMLElement>("[data-utarget-bar]")!;
    const errEl = bodyEl.querySelector<HTMLElement>("[data-uerr]")!;
    const stepsEl = bodyEl.querySelector<HTMLElement>("[data-usteps]")!;
    const noteEl = bodyEl.querySelector<HTMLElement>("[data-unote]")!;

    const defaultUnitForDim = (d: UnitDimension) =>
      d === "length" ? "m" : d === "area" ? "m2" : "L";

    const renderConvert = () => {
      const defs = unitsForDimension(dim);
      if (!defs.some((u) => u.key === fromKey)) {
        fromKey = defaultUnitForDim(dim);
      }
      fromBar.innerHTML = defs
        .map(
          (u) =>
            `<button class="graph-preset-chip ${u.key === fromKey ? "is-on" : ""}" data-uf="${u.key}" type="button">${escapeHtml(u.symbol)}</button>`,
        )
        .join("");
      fromBar.querySelectorAll<HTMLButtonElement>("[data-uf]").forEach((b) => {
        b.addEventListener("click", () => {
          fromKey = b.dataset.uf ?? fromKey;
          renderConvert();
        });
      });

      const rows = convertAllInDimension(inputVal, fromKey);
      lastDropVal = fmtUnitNum(inputVal, 6);
      lastDropLbl = fromKey;
      noteEl.textContent = `${DIMENSION_LABELS[dim]}: ketuk salah satu kotak hasil untuk taruh ke papan`;
      gridEl.innerHTML = rows
        .map(
          (r) => `
          <button class="unit-conv-cell ${r.unit.key === fromKey ? "is-origin" : ""}" data-udrop-val="${escapeHtml(String(Number(r.value.toFixed(6))))}" data-udrop-lbl="${escapeHtml(r.unit.key)}" type="button" title="Ketuk untuk kirim ke papan">
            <span class="unit-conv-sym">${escapeHtml(r.unit.label)}</span>
            <strong class="unit-conv-num">${escapeHtml(r.formatted)} ${escapeHtml(r.unit.symbol)}</strong>
          </button>`,
        )
        .join("");
      gridEl.querySelectorAll<HTMLButtonElement>("[data-udrop-val]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const v = btn.dataset.udropVal ?? "";
          const l = btn.dataset.udropLbl ?? "u";
          if (v) void dropScalarToBoard(l, v, w);
        });
      });
    };

    const renderMixed = () => {
      mixedExpr = mixedInp.value;
      const res = evaluateMixedUnitExpression(mixedExpr, mixedTargetKey);
      if (!res.ok) {
        errEl.textContent = res.error;
        stepsEl.style.display = "none";
        targetBar.innerHTML = "";
        noteEl.textContent = "Pengaman dimensi aktif: hanya satuan sejenis yang boleh dijumlahkan";
        return;
      }
      errEl.textContent = "";
      stepsEl.style.display = "flex";
      mixedTargetKey = res.target.key;
      lastDropVal = res.plainNumber;
      lastDropLbl = res.target.key;

      const defs = unitsForDimension(res.dim);
      targetBar.innerHTML =
        `<span class="formula-note" style="align-self:center;margin-right:2px">Hasil dalam:</span>` +
        defs
          .map(
            (u) =>
              `<button class="graph-preset-chip ${u.key === mixedTargetKey ? "is-on" : ""}" data-ut="${u.key}" type="button">${escapeHtml(u.symbol)}</button>`,
          )
          .join("");
      targetBar.querySelectorAll<HTMLButtonElement>("[data-ut]").forEach((b) => {
        b.addEventListener("click", () => {
          mixedTargetKey = b.dataset.ut ?? mixedTargetKey;
          renderMixed();
        });
      });

      stepsEl.innerHTML =
        res.stepsLatex
          .map(
            (st, i) =>
              `<div class="stats-step-item"><div class="step-desc">${i + 1}. ${escapeHtml(st.desc)}</div><div>${renderKatexHtml(st.latex)}</div></div>`,
          )
          .join("") +
        (res.secondaryNotes.length
          ? `<div class="unit-alt-strip">Setara: ${res.secondaryNotes.map((s) => `<span>${escapeHtml(s)}</span>`).join(" · ")}</div>`
          : "");
      noteEl.textContent = `Dimensi terdeteksi: ${DIMENSION_LABELS[res.dim]}`;
    };

    const syncMode = () => {
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-um]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.um === mode);
      });
      bodyEl.querySelectorAll<HTMLElement>("[data-upane]").forEach((p) => {
        p.style.display = p.dataset.upane === mode ? "flex" : "none";
      });
      dimGroup.style.display = mode === "convert" ? "inline-flex" : "none";
      if (mode === "convert") renderConvert();
      else renderMixed();
    };

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-um]").forEach((b) => {
      b.addEventListener("click", () => {
        mode = (b.dataset.um as "convert" | "mixed") || "convert";
        syncMode();
      });
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-udim]").forEach((b) => {
      b.addEventListener("click", () => {
        dim = (b.dataset.udim as UnitDimension) || "length";
        fromKey = defaultUnitForDim(dim);
        bodyEl.querySelectorAll<HTMLButtonElement>("[data-udim]").forEach((btn) => {
          btn.classList.toggle("is-on", btn.dataset.udim === dim);
        });
        renderConvert();
      });
    });

    valInp.addEventListener("input", () => {
      const v = Number(valInp.value);
      if (Number.isFinite(v)) {
        inputVal = v;
        renderConvert();
      }
    });

    mixedInp.addEventListener("input", () => renderMixed());

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-upreset]").forEach((b) => {
      b.addEventListener("click", () => {
        mixedInp.value = b.dataset.upreset ?? mixedExpr;
        mixedTargetKey = "";
        renderMixed();
      });
    });

    bodyEl.querySelector("[data-usend]")!.addEventListener("click", () => {
      if (lastDropVal) void dropScalarToBoard(lastDropLbl, lastDropVal, w);
    });

    syncMode();
  };

  const mountVector2DWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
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
        void dropScalarToBoard(
          vecOp === "add" ? "|u+v|" : "|u−v|",
          `sqrt((${rx})^2 + (${ry})^2)`,
          w,
        );
      } else {
        void dropScalarToBoard("d", `sqrt((${bx} - ${ax})^2 + (${by} - ${ay})^2)`, w);
      }
    });
    dropBtn2.addEventListener("click", () => {
      if (mode === "vector") {
        void dropScalarToBoard("u·v", `(${ax})*(${bx}) + (${ay})*(${by})`, w);
      } else if (lastHud?.line_plain) {
        void dropScalarToBoard("garis", lastHud.line_plain, w);
      }
    });

    syncModeUi();
  };

  const mountPlane2DWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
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
      void dropScalarToBoard(kind === "pythagoras" ? pythMode : "busur", m.primaryCardExpr, w);
    });
    bodyEl.querySelector("[data-p2d-drop-area]")!.addEventListener("click", () => {
      const m = computePlane2DMetrics(kind, params, unit, { pythMode });
      if (m.valid === false || !m.areaCardExpr) return;
      void dropScalarToBoard("L", m.areaCardExpr, w);
    });
    bodyEl.querySelector("[data-p2d-drop-perim]")!.addEventListener("click", () => {
      const m = computePlane2DMetrics(kind, params, unit, { pythMode });
      if (m.valid === false || !m.perimeterCardExpr) return;
      void dropScalarToBoard("K", m.perimeterCardExpr, w);
    });

    renderSliders();
    renderVisualAndMetrics();
  };

  const mountTTestWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let rawData = "78, 82, 85, 79, 88, 91, 84, 86, 80, 87";
    let mu0 = 80;
    let alpha = 0.05;
    let lastRes: Awaited<ReturnType<typeof computeTTest>> | null = null;
    let reqSeq = 0;

    bodyEl.innerHTML = `
      <div class="geo2d-toolbar">
        <div class="seg-group" role="group" aria-label="Taraf signifikansi alpha">
          <button class="seg-btn" data-tt-alpha="0.1" type="button">α = 0.10</button>
          <button class="seg-btn is-on" data-tt-alpha="0.05" type="button">α = 0.05</button>
          <button class="seg-btn" data-tt-alpha="0.01" type="button">α = 0.01</button>
        </div>
        <div class="graph-presets">
          <button class="graph-preset-chip" data-tt-preset="nilai" type="button">Nilai Kelas</button>
          <button class="graph-preset-chip" data-tt-preset="berat" type="button">Berat Kemasan</button>
        </div>
      </div>

      <div class="geo2d-svg-wrap" data-tt-svg></div>

      <div class="widget-slider-row">
        <span class="widget-slider-label">Hipotesis μ₀</span>
        <input class="widget-range" data-tt-mu-rng type="range" min="0" max="140" step="0.5" value="80" />
        <input class="solid3d-num-inp" data-tt-mu-num type="number" step="any" value="80" title="Ketik nilai μ₀" />
      </div>

      <div class="solid3d-metrics" data-tt-metrics></div>

      <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
        <div class="formula-note">Data sampel (pisahkan dengan koma atau spasi):</div>
        <textarea class="text-input" data-tt-data rows="2" style="width:100%;font-family:var(--font-mono);font-size:12px">${rawData}</textarea>
      </div>

      <div class="widget-footer-actions">
        <span class="formula-note" data-tt-ci>Uji-t 1 sampel dua arah</span>
        <button class="btn-subtle" data-tt-drop="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu t-hitung</button>
      </div>
    `;

    const svgEl = bodyEl.querySelector<HTMLElement>("[data-tt-svg]")!;
    const metricsEl = bodyEl.querySelector<HTMLElement>("[data-tt-metrics]")!;
    const ciEl = bodyEl.querySelector<HTMLElement>("[data-tt-ci]")!;
    const muRng = bodyEl.querySelector<HTMLInputElement>("[data-tt-mu-rng]")!;
    const muNum = bodyEl.querySelector<HTMLInputElement>("[data-tt-mu-num]")!;
    const dataTa = bodyEl.querySelector<HTMLTextAreaElement>("[data-tt-data]")!;

    const parseNums = (s: string): number[] =>
      s
        .split(/[\s,;]+/)
        .map((x) => Number(x.replace(",", ".")))
        .filter((v) => Number.isFinite(v));

    const refresh = () => {
      const vals = parseNums(rawData);
      if (vals.length < 2) {
        svgEl.innerHTML = `<div class="formula-note" style="padding:16px">Masukkan minimal 2 angka sampel untuk uji-t.</div>`;
        return;
      }
      const mySeq = ++reqSeq;
      void computeTTest(vals, mu0)
        .then((res) => {
          if (mySeq !== reqSeq) return;
          lastRes = res;
          const tCrit = studentTCrit(res.df, alpha);
          svgEl.innerHTML = renderTDistSvg(res, alpha);
          const reject = res.p_value_two_tailed < alpha;
          metricsEl.innerHTML = `
            <div class="solid3d-metric">
              <span class="solid3d-metric-lbl">Statistik t &amp; Kritis</span>
              <div class="solid3d-metric-val">${renderKatexHtml(`t = ${res.t_stat.toFixed(3)}`)}</div>
              <span class="solid3d-metric-sub">±t_kritis = ±${tCrit.toFixed(2)} (df=${res.df})</span>
            </div>
            <div class="solid3d-metric">
              <span class="solid3d-metric-lbl">p-value (2 arah)</span>
              <div class="solid3d-metric-val">${renderKatexHtml(`p = ${res.p_value_two_tailed < 0.0001 ? "< 0.0001" : res.p_value_two_tailed.toFixed(4)}`)}</div>
              <span class="solid3d-metric-sub">${reject ? "Signifikan (Tolak H₀)" : "Tidak signifikan"}</span>
            </div>
            <div class="solid3d-metric">
              <span class="solid3d-metric-lbl">Mean &amp; SD Sampel</span>
              <div class="solid3d-metric-val">${renderKatexHtml(`\\bar{x} = ${res.mean.toFixed(2)}`)}</div>
              <span class="solid3d-metric-sub">s = ${res.sample_std_dev.toFixed(2)} · n = ${res.count}</span>
            </div>
          `;
          ciEl.textContent = `IK 95%: [${res.ci95_low.toFixed(2)}, ${res.ci95_high.toFixed(2)}]`;
        })
        .catch((err) => {
          svgEl.innerHTML = `<div class="formula-note" style="padding:12px">${escapeHtml(String(err))}</div>`;
        });
    };

    const refitMu = (val: number) => {
      const r = computeAdaptiveSliderRange(Math.max(Math.abs(val), 20), 120, 0.5);
      muRng.min = String(val < 0 ? -r.max : 0);
      muRng.max = String(r.max);
      muRng.step = String(r.step);
      muRng.value = String(val);
    };

    muRng.addEventListener("input", () => {
      mu0 = Number(muRng.value);
      muNum.value = String(mu0);
      refresh();
    });
    muRng.addEventListener("change", () => refitMu(mu0));
    muNum.addEventListener("input", () => {
      const v = Number(muNum.value);
      if (!Number.isFinite(v)) return;
      mu0 = v;
      muRng.value = String(v);
      refresh();
    });
    muNum.addEventListener("change", () => refitMu(mu0));

    dataTa.addEventListener("input", () => {
      rawData = dataTa.value;
      refresh();
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-alpha]").forEach((btn) => {
      btn.addEventListener("click", () => {
        alpha = Number(btn.dataset.ttAlpha ?? 0.05);
        bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-alpha]").forEach((b) => {
          b.classList.toggle("is-on", Number(b.dataset.ttAlpha) === alpha);
        });
        refresh();
      });
    });

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-preset]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.dataset.ttPreset === "berat") {
          rawData = "498, 502, 495, 504, 501, 497, 503, 499";
          mu0 = 500;
        } else {
          rawData = "78, 82, 85, 79, 88, 91, 84, 86, 80, 87";
          mu0 = 80;
        }
        dataTa.value = rawData;
        muNum.value = String(mu0);
        refitMu(mu0);
        refresh();
      });
    });

    bodyEl.querySelector("[data-tt-drop]")!.addEventListener("click", () => {
      if (!lastRes) return;
      void dropScalarToBoard(
        "t",
        `(${lastRes.mean.toFixed(3)} - ${mu0}) / (${lastRes.sample_std_dev.toFixed(3)} / sqrt(${lastRes.count}))`,
        w,
      );
    });

    refitMu(mu0);
    refresh();
  };

  const mountRadixWidget = (bodyEl: HTMLElement, w: BoardStatWidget) => {
    let mode: "single" | "bitwise" = "single";
    let signed = false;
    let regA = 0b00101010; // 42
    let regB = 0b00001110; // 14
    let op: "AND" | "OR" | "XOR" | "+" | "-" | "<<" | ">>" | "NOT" = "XOR";

    const toByte = (n: number) => ((n % 256) + 256) % 256;
    const toBin8 = (n: number) => toByte(n).toString(2).padStart(8, "0");
    const fmtBin = (b: string) => `${b.slice(0, 4)} ${b.slice(4)}`;
    const fmtHex = (n: number) => `0x${toByte(n).toString(16).toUpperCase().padStart(2, "0")}`;

    const computeRes = () => {
      if (mode === "single") {
        const sVal = regA >= 128 ? regA - 256 : regA;
        return {
          val: regA,
          displayDec: signed ? sVal : regA,
          dropExpr: signed && sVal < 0 ? `twos(${sVal})` : `0b${toBin8(regA)}`,
        };
      }
      let res = regA;
      let expr = `0b${toBin8(regA)}`;
      if (op === "NOT") {
        res = (~regA) & 0xff;
        expr = `NOT 0b${toBin8(regA)}`;
      } else if (op === "AND") {
        res = regA & regB;
        expr = `0b${toBin8(regA)} AND 0b${toBin8(regB)}`;
      } else if (op === "OR") {
        res = regA | regB;
        expr = `0b${toBin8(regA)} OR 0b${toBin8(regB)}`;
      } else if (op === "XOR") {
        res = regA ^ regB;
        expr = `0b${toBin8(regA)} XOR 0b${toBin8(regB)}`;
      } else if (op === "+") {
        res = regA + regB;
        expr = `${fmtHex(regA)} + ${fmtHex(regB)}`;
      } else if (op === "-") {
        res = regA - regB;
        expr = `${fmtHex(regA)} - ${fmtHex(regB)}`;
      } else if (op === "<<") {
        const sh = regB & 7;
        res = (regA << sh) & 0xff;
        expr = `0b${toBin8(regA)} << ${sh}`;
      } else if (op === ">>") {
        const sh = regB & 7;
        res = regA >>> sh;
        expr = `0b${toBin8(regA)} >> ${sh}`;
      }
      const rByte = toByte(res);
      const sVal = rByte >= 128 ? rByte - 256 : rByte;
      return { val: rByte, displayDec: signed ? sVal : res, dropExpr: expr };
    };

    const render = () => {
      const r = computeRes();
      const weights = [128, 64, 32, 16, 8, 4, 2, 1];
      const aBin = toBin8(regA);
      const bBin = toBin8(regB);
      const rBin = toBin8(r.val);

      bodyEl.innerHTML = `
        <div class="solid3d-mode-row">
          <div class="seg-group">
            <button class="seg-btn${mode === "single" ? " is-on" : ""}" data-rx-mode="single" type="button">1 Register</button>
            <button class="seg-btn${mode === "bitwise" ? " is-on" : ""}" data-rx-mode="bitwise" type="button">Bitwise A op B</button>
          </div>
          <button class="seg-btn${signed ? " is-on" : ""}" data-rx-sign="1" type="button" title="Toggle Unsigned 0..255 atau Signed Two's Complement -128..127">${signed ? "Signed (−128..127)" : "Unsigned (0..255)"}</button>
        </div>

        <div class="radix-reg-head">
          <span>Register A (${regA} · ${fmtHex(regA)})</span>
          <button class="btn-subtle" data-rx-zero="A" type="button" style="min-height:22px;padding:2px 6px;font-size:10.5px">Reset A</button>
        </div>
        <div class="radix-bit-grid">
          ${weights
            .map(
              (wt, i) => `
              <button class="radix-bit-btn${aBin[i] === "1" ? " is-on" : ""}" data-rx-flip="A:${7 - i}" type="button">
                <span class="w">${signed && i === 0 ? "−128" : wt}</span>
                <span class="v">${aBin[i]}</span>
              </button>`,
            )
            .join("")}
        </div>

        ${
          mode === "bitwise"
            ? `
            <div class="radix-op-bar">
              ${(["AND", "OR", "XOR", "+", "-", "<<", ">>", "NOT"] as const)
                .map(
                  (o) =>
                    `<button class="seg-btn${op === o ? " is-on" : ""}" data-rx-op="${o}" type="button">${o}</button>`,
                )
                .join("")}
            </div>
            ${
              op !== "NOT"
                ? `
                <div class="radix-reg-head">
                  <span>Register B (${op === "<<" || op === ">>" ? `geser ${regB & 7} bit` : `${regB} · ${fmtHex(regB)}`})</span>
                  <button class="btn-subtle" data-rx-zero="B" type="button" style="min-height:22px;padding:2px 6px;font-size:10.5px">Reset B</button>
                </div>
                <div class="radix-bit-grid">
                  ${weights
                    .map(
                      (wt, i) => `
                      <button class="radix-bit-btn${bBin[i] === "1" ? " is-on" : ""}" data-rx-flip="B:${7 - i}" type="button">
                        <span class="w">${wt}</span>
                        <span class="v">${bBin[i]}</span>
                      </button>`,
                    )
                    .join("")}
                </div>`
                : ""
            }`
            : ""
        }

        <div class="radix-base-grid" style="margin-top:8px">
          <div class="radix-base-pill"><span>DEC 10</span><strong>${r.displayDec}</strong></div>
          <div class="radix-base-pill"><span>BIN 2</span><strong>${fmtBin(rBin)}</strong></div>
          <div class="radix-base-pill"><span>OCT 8</span><strong>0o${r.val.toString(8)}</strong></div>
          <div class="radix-base-pill"><span>HEX 16</span><strong>${fmtHex(r.val)}</strong></div>
        </div>

        <div class="widget-footer-actions">
          <span class="formula-note">${escapeHtml(r.dropExpr)}</span>
          <button class="btn-subtle" data-rx-drop="1" type="button" style="min-height:26px;padding:3px 10px;font-size:11px">+ Jatuhkan ke Papan</button>
        </div>
      `;

      bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-mode]").forEach((b) => {
        b.addEventListener("click", () => {
          mode = (b.dataset.rxMode as "single" | "bitwise") ?? "single";
          render();
        });
      });
      bodyEl.querySelector<HTMLButtonElement>("[data-rx-sign]")?.addEventListener("click", () => {
        signed = !signed;
        render();
      });
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-zero]").forEach((b) => {
        b.addEventListener("click", () => {
          if (b.dataset.rxZero === "A") regA = 0;
          else regB = 0;
          render();
        });
      });
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-flip]").forEach((b) => {
        b.addEventListener("click", () => {
          const [reg, bitStr] = (b.dataset.rxFlip ?? "A:0").split(":");
          const mask = 1 << Number(bitStr);
          if (reg === "A") regA ^= mask;
          else regB ^= mask;
          render();
        });
      });
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-op]").forEach((b) => {
        b.addEventListener("click", () => {
          op = (b.dataset.rxOp as typeof op) ?? "XOR";
          render();
        });
      });
      bodyEl.querySelector<HTMLButtonElement>("[data-rx-drop]")?.addEventListener("click", () => {
        void dropScalarToBoard("", r.dropExpr, w);
      });
    };

    render();
  };

  const WIDGET_TITLES: Record<StatWidgetKind, string> = {
    pie: "Diagram Lingkaran & Batang",
    summary: "Ringkasan Data & Box Plot",
    normal: "Distribusi Normal (z-score)",
    ttest: "Uji Hipotesis t-Test",
    regression: "Regresi Polinomial",
    solid3d: "Bangun Ruang 3D",
    units: "Konverter & Hitung Satuan",
    vector2d: "Vektor & Geometri 2D",
    plane2d: "Bangun Datar 2D & Pythagoras",
    radix: "Lab Biner, Hexa & Bitwise 8-Bit",
  };

  const spawnStatWidget = (
    kind: StatWidgetKind,
    worldX?: number,
    worldY?: number,
    silent = false,
    savedMeta?: { id?: string; colorTag?: string | null },
  ) => {
    const narrow = isNarrowScreen();
    const offset = boardWidgets.length;
    const stageW = Math.max(stage.clientWidth || window.innerWidth || 1024, 360);
    const stageH = Math.max(stage.clientHeight || window.innerHeight || 680, 420);
    const estWidgetW = narrow ? Math.min(stageW - 20, 350) : 440;
    const defaultScreenX = narrow
      ? 10
      : Math.max(24, Math.min(stageW - estWidgetW - 24, Math.round((stageW - estWidgetW) * 0.5) + (offset % 4) * 26));
    const defaultScreenY = narrow ? 58 + (offset % 3) * 20 : 80 + (offset % 4) * 24;
    const clampedScreenX =
      worldX !== undefined
        ? clamp(Math.round(canvas.worldToScreenX(worldX)), 16, Math.max(16, stageW - estWidgetW - 18))
        : defaultScreenX;
    const clampedScreenY =
      worldY !== undefined
        ? clamp(Math.round(canvas.worldToScreenY(worldY)), 64, Math.max(64, stageH - 260))
        : defaultScreenY;
    const x = silent && worldX !== undefined ? worldX : canvas.screenToWorldX(clampedScreenX);
    const y = silent && worldY !== undefined ? worldY : canvas.screenToWorldY(clampedScreenY);

    const w: BoardStatWidget = {
      id: savedMeta?.id || `wid_${kind}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind,
      title: WIDGET_TITLES[kind],
      x,
      y,
      colorTag: savedMeta?.colorTag ?? null,
      editing: false,
      fullscreen: false,
    };
    boardWidgets.push(w);

    const el = document.createElement("div");
    el.className = "step-float-card board-widget-card";
    el.dataset.widgetId = w.id;
    el.dataset.widgetKind = w.kind;
    w.el = el;
    topCardZ += 1;
    cardZMap.set(w.id, topCardZ);
    el.style.zIndex = String(topCardZ);
    positionWorldCard(el, canvas.worldToScreenX(w.x), canvas.worldToScreenY(w.y), getCardZoom());

    const noEditDrawer =
      kind === "solid3d" ||
      kind === "units" ||
      kind === "vector2d" ||
      kind === "plane2d" ||
      kind === "radix";
    const kindBadge =
      kind === "solid3d"
        ? "3D"
        : kind === "units"
          ? "Satuan"
          : kind === "vector2d"
            ? "Vektor"
            : kind === "plane2d"
              ? "2D"
              : kind === "radix"
                ? "Biner"
                : "Statistik";
    el.innerHTML = `
      <div class="step-float-head">
        <div style="display:flex;align-items:center;gap:6px;min-width:0">
          <span class="widget-kind-tag">${kindBadge}</span>
          <span class="step-float-title">${escapeHtml(w.title)}</span>
        </div>
        <div class="step-float-actions">
          <button class="btn-subtle w-icon-btn" data-w-color="1" type="button" title="Ganti warna neon widget"><span class="w-color-dot"></span></button>
          <button class="btn-subtle w-icon-btn" data-w-link="1" type="button" title="Hubungkan ke kartu atau widget lain">${ICON_LINK}</button>
          ${noEditDrawer ? "" : '<button class="btn-subtle" data-w-edit="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">Ubah</button>'}
          <button class="btn-subtle step-fs-btn" data-w-fs="1" type="button">⤢ Penuh</button>
          <button class="card-menu-btn" data-w-close="1" type="button" title="Tutup">×</button>
        </div>
      </div>
      <div class="widget-body"></div>
    `;

    applyWidgetColorVars(el, w);

    const wColorBtn = el.querySelector<HTMLButtonElement>("[data-w-color]");
    wColorBtn?.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    wColorBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      openNeonColorPopover(wColorBtn, w.colorTag, (tag) => {
        w.colorTag = tag;
        applyWidgetColorVars(el, w);
        syncStepCardThemesAndBranches();
        scheduleSessionSave();
      });
    });

    const wLinkBtn = el.querySelector<HTMLButtonElement>("[data-w-link]");
    wLinkBtn?.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    wLinkBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      startConnectMode("widget", w.id, w.title);
    });

    const bodyEl = el.querySelector<HTMLElement>(".widget-body")!;
    if (kind === "pie") mountPieWidget(bodyEl, w);
    else if (kind === "summary") mountSummaryWidget(bodyEl, w);
    else if (kind === "normal") mountNormalWidget(bodyEl, w);
    else if (kind === "ttest") mountTTestWidget(bodyEl, w);
    else if (kind === "solid3d") mountSolid3DWidget(bodyEl, w);
    else if (kind === "units") mountUnitsWidget(bodyEl, w);
    else if (kind === "vector2d") mountVector2DWidget(bodyEl, w);
    else if (kind === "plane2d") mountPlane2DWidget(bodyEl, w);
    else if (kind === "radix") mountRadixWidget(bodyEl, w);
    else mountRegressionWidget(bodyEl, w);

    el.addEventListener("pointerdown", () => {
      if (!w.fullscreen) bringCardToFront(w.id);
    });

    const editBtn = el.querySelector<HTMLButtonElement>("[data-w-edit]");
    editBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      w.editing = !w.editing;
      editBtn.classList.toggle("is-on", Boolean(w.editing));
      el.querySelector("[data-w-editor]")?.classList.toggle("is-closed", !w.editing);
    });

    el.querySelector("[data-w-fs]")!.addEventListener("click", (ce) => {
      ce.stopPropagation();
      const nextFs = !w.fullscreen;
      if (nextFs) {
        for (const st of floatingSteps) st.fullscreen = false;
        for (const other of boardWidgets) {
          if (other.id !== w.id) other.fullscreen = false;
        }
        renderFloatingSteps();
      }
      w.fullscreen = nextFs;
      syncBoardWidgetsDom();
    });

    el.querySelector("[data-w-close]")!.addEventListener("click", (ce) => {
      ce.stopPropagation();
      w.onDestroy?.();
      const idx = boardWidgets.findIndex((item) => item.id === w.id);
      if (idx >= 0) boardWidgets.splice(idx, 1);
      for (let i = customBoardLinks.length - 1; i >= 0; i--) {
        if (
          (customBoardLinks[i].fromKind === "widget" && customBoardLinks[i].fromId === w.id) ||
          (customBoardLinks[i].toKind === "widget" && customBoardLinks[i].toId === w.id)
        ) {
          customBoardLinks.splice(i, 1);
        }
      }
      syncBoardWidgetsDom();
      syncStepCardThemesAndBranches();
      scheduleSessionSave();
    });

    // Smooth drag strictly via header bar (body stays free for interactive chart taps & inputs)
    const headEl = el.querySelector<HTMLElement>(".step-float-head")!;
    let startX = 0;
    let startY = 0;
    let origSx = 0;
    let origSy = 0;
    let moving = false;

    headEl.addEventListener("pointerdown", (pe) => {
      if (w.fullscreen) return;
      if ((pe.target as HTMLElement).closest("button")) return;
      pe.stopPropagation();
      bringCardToFront(w.id);
      try {
        headEl.setPointerCapture(pe.pointerId);
      } catch {
        // ignore
      }
      startX = pe.clientX;
      startY = pe.clientY;
      origSx = Math.round(canvas.worldToScreenX(w.x));
      origSy = Math.round(canvas.worldToScreenY(w.y));
      moving = true;
      el.classList.add("dragging");
    });
    headEl.addEventListener("pointermove", (pe) => {
      if (!moving || w.fullscreen) return;
      const nsx = origSx + (pe.clientX - startX);
      const nsy = origSy + (pe.clientY - startY);
      positionWorldCard(el, nsx, nsy, getCardZoom());
      w.x = canvas.screenToWorldX(nsx);
      w.y = canvas.screenToWorldY(nsy);
      syncStepCardThemesAndBranches({ kind: "widget", id: w.id, sx: nsx, sy: nsy });
    });
    const stopDrag = () => {
      if (moving) {
        moving = false;
        el.classList.remove("dragging");
        syncStepCardThemesAndBranches();
        scheduleSessionSave();
      }
    };
    headEl.addEventListener("pointerup", stopDrag);
    headEl.addEventListener("pointercancel", stopDrag);

    spatialLayer.appendChild(el);
    if (!silent) {
      toggleDrawer("none");
      showToast(`${w.title} ditaruh di papan`);
      scheduleSessionSave();
    }
  };

  document.getElementById("btn-spawn-solid3d")?.addEventListener("click", () => {
    if (isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    spawnStatWidget("solid3d");
  });

  document.getElementById("btn-spawn-units")?.addEventListener("click", () => {
    if (isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    spawnStatWidget("units");
  });

  document.querySelectorAll<HTMLButtonElement>("[data-spawn-widget]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.spawnWidget as StatWidgetKind;
      if (kind) spawnStatWidget(kind);
    });
  });

  const widgetCatTabs = document.getElementById("widget-cat-tabs");
  const widgetPickerList = document.getElementById("widget-picker-list");
  if (widgetCatTabs && widgetPickerList) {
    widgetCatTabs.querySelectorAll<HTMLButtonElement>("[data-wtab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const cat = tab.dataset.wtab ?? "all";
        widgetCatTabs.querySelectorAll("[data-wtab]").forEach((t) => t.classList.toggle("is-active", t === tab));
        widgetPickerList.querySelectorAll<HTMLElement>("[data-wcat]").forEach((card) => {
          card.style.display = cat === "all" || card.dataset.wcat === cat ? "" : "none";
        });
        widgetPickerList.querySelectorAll<HTMLElement>("[data-wsec]").forEach((sec) => {
          sec.style.display = cat === "all" || sec.dataset.wsec === cat ? "" : "none";
        });
      });
    });
  }

  // Multi-Sheet Local Workspaces (custom board names like "No 1", "Soal Budi", per-sheet color tint,
  // per-sheet blocks/widgets/curves/freehand strokes) with automatic migration from legacy `mathra-session-v1`.
  const SESSION_STORAGE_KEY = "mathra-session-v1";
  const WORKSPACES_STORAGE_KEY = "mathra-workspaces-v1";
  const EMPTY_BOARD_JSON = JSON.stringify({
    schema_version: 1,
    blocks: [],
    angle_unit: currentAngleUnit,
  });

  interface SheetTintOverride {
    preset: BoardTintPreset;
    customHex: string;
  }

  interface BoardWorkspaceSheet {
    id: string;
    name: string;
    boardJson: string;
    curves: CurveItem[];
    widgets: { id?: string; kind: StatWidgetKind; x: number; y: number; colorTag?: string | null }[];
    strokes: BoardStroke[];
    links?: CustomBoardLink[];
    tintOverride?: SheetTintOverride | null;
  }

  let workspaceSheets: BoardWorkspaceSheet[] = [];
  let activeSheetId = "";
  let sessionSaveTimer: number | null = null;
  let sessionHydrated = false;
  let sheetSwitchBusy = false;

  const getActiveSheet = () =>
    workspaceSheets.find((s) => s.id === activeSheetId) ?? workspaceSheets[0];

  applyActiveBoardTint = () => {
    const active = getActiveSheet();
    const ov = active?.tintOverride ?? null;
    const preset = ov ? ov.preset : appSettings.boardTint;
    const customHex = ov ? ov.customHex : appSettings.boardCustomHex;
    const pal = computeBoardPalette(preset, customHex, currentTheme, appSettings.smoothLighting);
    canvas.setBoardTint(pal);
    const panelBoard = document.getElementById("panel-board");
    if (panelBoard?.style) {
      if (pal.cardBorderTint) {
        panelBoard.style.setProperty?.("--board-tint-border", pal.cardBorderTint);
        panelBoard.style.setProperty?.("--board-tint-accent", pal.accentHex);
      } else {
        panelBoard.style.removeProperty?.("--board-tint-border");
        panelBoard.style.removeProperty?.("--board-tint-accent");
      }
    }
    canvas.setDrawStyle(resolvePenColor(activePenColorChoice), 3);
    if (latestSnapshot) {
      for (const b of latestSnapshot.blocks) {
        const el = boardCardElMap.get(b.id);
        if (el) applyCardCustomColorVars(el, b.color_tag);
      }
    }
    syncStepCardThemesAndBranches();
  };

  const persistWorkspacesNow = () => {
    try {
      localStorage.setItem(
        WORKSPACES_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          activeSheetId,
          sheets: workspaceSheets,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const captureActiveSheetState = async () => {
    const active = getActiveSheet();
    if (!active) return;
    try {
      active.boardJson = await exportMathraJson();
    } catch {
      // keep previous boardJson if transient error
    }
    active.curves = curves.map((c) => ({ ...c }));
    active.widgets = boardWidgets.map((w) => ({
      id: w.id,
      kind: w.kind,
      x: w.x,
      y: w.y,
      colorTag: w.colorTag ?? null,
    }));
    active.strokes = canvas.getStrokes();
    active.links = customBoardLinks.map((l) => ({ ...l }));
  };

  const scheduleSessionSave = () => {
    if (!sessionHydrated) return;
    if (sessionSaveTimer !== null) clearTimeout(sessionSaveTimer);
    sessionSaveTimer = window.setTimeout(() => {
      sessionSaveTimer = null;
      void (async () => {
        await captureActiveSheetState();
        persistWorkspacesNow();
      })();
    }, 260);
  };

  const sheetBarEl = document.getElementById("board-sheet-bar");

  const openSheetOptionsPopover = (sheet: BoardWorkspaceSheet, anchorEl: HTMLElement) => {
    closeOverlay();
    const pop = document.createElement("div");
    pop.className = "settings-popover sheet-opt-pop";
    const ov = sheet.tintOverride ?? null;
    const renderPop = () => {
      const curOv = sheet.tintOverride ?? null;
      pop.innerHTML = `
        <div class="settings-head">
          <span>Atur lembar papan</span>
          <button class="card-menu-btn" data-sh-close type="button" title="Tutup">×</button>
        </div>
        <div class="settings-group">
          <div class="settings-label">Nama lembar (mis. No 1, Soal Budi)</div>
          <div style="display:flex;gap:6px">
            <input class="text-input" data-sh-name value="${escapeHtml(sheet.name)}" maxlength="32" style="flex:1;min-width:0" />
            <button class="btn-primary" data-sh-save-name type="button" style="min-height:30px;padding:4px 10px">Simpan</button>
          </div>
        </div>
        <div class="settings-group">
          <div class="settings-label">Warna papan lembar ini</div>
          <div class="tint-swatch-row">
            <button type="button" class="btn-subtle sheet-follow-btn ${!curOv ? "is-on" : ""}" data-sh-tint-follow>Ikuti pengaturan</button>
          </div>
          <div class="tint-swatch-row" style="margin-top:6px">
            ${BOARD_TINT_PRESETS.map(
              (p) =>
                `<button type="button" class="tint-swatch ${curOv?.preset === p.id ? "is-on" : ""}" data-sh-tint="${p.id}" style="--sw:${p.swatch}" title="${p.label}" aria-label="${p.label}"></button>`,
            ).join("")}
            <label class="tint-custom-wrap ${curOv?.preset === "custom" ? "is-on" : ""}" title="Warna kustom lembar ini">
              <input type="color" data-sh-custom-color value="${escapeHtml(curOv?.customHex ?? appSettings.boardCustomHex)}" aria-label="Warna kustom lembar" />
              <span>+</span>
            </label>
          </div>
        </div>
        <div class="settings-foot" style="display:flex;gap:6px;justify-content:space-between">
          <button type="button" class="btn-subtle" data-sh-dup>Duplikat lembar</button>
          ${workspaceSheets.length > 1 ? `<button type="button" class="btn-subtle is-danger-btn" data-sh-del>Hapus lembar</button>` : ""}
        </div>
      `;

      const nameInp = pop.querySelector<HTMLInputElement>("[data-sh-name]")!;
      const commitName = () => {
        const nextName = nameInp.value.trim();
        if (nextName) {
          sheet.name = nextName;
          renderSheetBar();
          persistWorkspacesNow();
          showToast(`Nama papan: ${nextName}`);
        }
        closeOverlay();
      };
      pop.querySelector("[data-sh-close]")?.addEventListener("click", () => closeOverlay());
      pop.querySelector("[data-sh-save-name]")?.addEventListener("click", commitName);
      nameInp.addEventListener("keydown", (ke) => {
        if (ke.key === "Enter") {
          ke.preventDefault();
          commitName();
        }
      });
      pop.querySelector("[data-sh-tint-follow]")?.addEventListener("click", () => {
        sheet.tintOverride = null;
        applyActiveBoardTint();
        renderSheetBar();
        persistWorkspacesNow();
        renderPop();
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-sh-tint]").forEach((b) => {
        b.addEventListener("click", () => {
          const preset = b.dataset.shTint as BoardTintPreset;
          sheet.tintOverride = { preset, customHex: curOv?.customHex ?? appSettings.boardCustomHex };
          applyActiveBoardTint();
          renderSheetBar();
          persistWorkspacesNow();
          renderPop();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-sh-custom-color]")?.addEventListener("input", (ev) => {
        const hex = (ev.target as HTMLInputElement).value;
        sheet.tintOverride = { preset: "custom", customHex: hex };
        applyActiveBoardTint();
        renderSheetBar();
        persistWorkspacesNow();
      });
      pop.querySelector("[data-sh-dup]")?.addEventListener("click", () => {
        closeOverlay();
        void (async () => {
          await captureActiveSheetState();
          const copy: BoardWorkspaceSheet = {
            id: `sheet_${Date.now()}`,
            name: `${sheet.name} (salinan)`.slice(0, 32),
            boardJson: sheet.boardJson,
            curves: sheet.curves.map((c) => ({ ...c })),
            widgets: sheet.widgets.map((w) => ({ ...w })),
            strokes: sheet.strokes.map((s) => ({
              ...s,
              points: s.points.map(([x, y]) => [x, y] as [number, number]),
            })),
            tintOverride: sheet.tintOverride ? { ...sheet.tintOverride } : null,
          };
          workspaceSheets.push(copy);
          await switchToSheet(copy.id);
          showToast(`Lembar "${copy.name}" dibuat`);
        })();
      });
      pop.querySelector("[data-sh-del]")?.addEventListener("click", () => {
        if (workspaceSheets.length <= 1) return;
        closeOverlay();
        const idx = workspaceSheets.findIndex((s) => s.id === sheet.id);
        workspaceSheets = workspaceSheets.filter((s) => s.id !== sheet.id);
        const fallback = workspaceSheets[Math.max(0, idx - 1)] ?? workspaceSheets[0];
        void switchToSheet(fallback.id, false);
        showToast(`Lembar "${sheet.name}" dihapus`);
      });
    };

    renderPop();
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    const r = anchorEl.getBoundingClientRect();
    pop.style.top = `${Math.round(r.bottom + 6)}px`;
    pop.style.left = `${clamp(Math.round(r.left), 10, Math.max(10, window.innerWidth - 312))}px`;
    pop.style.right = "auto";
    document.body.appendChild(pop);
    activeOverlay = pop;
    if (ov) {
      // keep unused lint happy
    }
    requestAnimationFrame(() => pop.querySelector<HTMLInputElement>("[data-sh-name]")?.select());
  };

  const clearTransientBoardItems = () => {
    cancelConnectMode();
    floatingSteps.length = 0;
    customBoardLinks.length = 0;
    renderFloatingSteps();
    for (const w of boardWidgets) {
      w.el?.remove();
    }
    boardWidgets.length = 0;
  };

  const switchToSheet = async (targetId: string, saveCurrentFirst = true) => {
    if (sheetSwitchBusy) return;
    const target = workspaceSheets.find((s) => s.id === targetId);
    if (!target) return;
    sheetSwitchBusy = true;
    try {
      closeOverlay();
      if (saveCurrentFirst && activeSheetId && activeSheetId !== targetId) {
        await captureActiveSheetState();
      }
      activeSheetId = target.id;
      clearTransientBoardItems();
      let snap: BoardSnapshot;
      try {
        snap = await importMathraJson(target.boardJson || EMPTY_BOARD_JSON);
      } catch {
        snap = await clearBoard();
      }
      curves.length = 0;
      for (const c of target.curves ?? []) {
        if (c && typeof c.expression === "string") curves.push({ ...c });
      }
      renderCurvesList();
      graphCanvas.setCurves([...curves]);
      for (const sw of target.widgets ?? []) {
        if (sw && sw.kind && WIDGET_TITLES[sw.kind]) {
          spawnStatWidget(sw.kind, sw.x, sw.y, true, { id: sw.id, colorTag: sw.colorTag ?? null });
        }
      }
      for (const lnk of target.links ?? []) {
        if (lnk && lnk.fromId && lnk.toId) customBoardLinks.push({ ...lnk });
      }
      canvas.setStrokes(target.strokes ?? []);
      renderBoard(snap);
      applyActiveBoardTint();
      renderSheetBar();
      persistWorkspacesNow();
    } finally {
      sheetSwitchBusy = false;
    }
  };

  const renderSheetBar = () => {
    if (!sheetBarEl) return;
    const pills = workspaceSheets
      .map((s) => {
        const isOn = s.id === activeSheetId;
        const dotColor = s.tintOverride
          ? computeBoardPalette(s.tintOverride.preset, s.tintOverride.customHex, currentTheme, false)
              .accentHex
          : "";
        return `
          <div class="sheet-pill-wrap ${isOn ? "is-on" : ""}" data-sheet-id="${escapeHtml(s.id)}">
            <button type="button" class="sheet-pill-btn" data-sheet-select="${escapeHtml(s.id)}" title="Klik untuk buka · Klik 2× untuk ganti nama">
              ${dotColor ? `<span class="sheet-color-dot" style="background:${dotColor}"></span>` : ""}
              <span>${escapeHtml(s.name)}</span>
            </button>
            ${isOn ? `<button type="button" class="sheet-opt-btn" data-sheet-opt="${escapeHtml(s.id)}" title="Ganti nama / warna papan" aria-label="Atur lembar">⋯</button>` : ""}
          </div>
        `;
      })
      .join("");
    sheetBarEl.innerHTML = `${pills}<button type="button" class="sheet-add-btn" id="btn-add-sheet" title="Buat lembar papan baru">+</button>`;

    sheetBarEl.querySelectorAll<HTMLButtonElement>("[data-sheet-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.sheetSelect;
        if (id && id !== activeSheetId) {
          void switchToSheet(id);
        }
      });
      btn.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        const id = btn.dataset.sheetSelect;
        const sh = workspaceSheets.find((x) => x.id === id);
        if (sh) openSheetOptionsPopover(sh, btn);
      });
    });
    sheetBarEl.querySelectorAll<HTMLButtonElement>("[data-sheet-opt]").forEach((btn) => {
      btn.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const id = btn.dataset.sheetOpt;
        const sh = workspaceSheets.find((x) => x.id === id);
        if (sh) openSheetOptionsPopover(sh, btn);
      });
    });
    sheetBarEl.querySelector("#btn-add-sheet")?.addEventListener("click", () => {
      void (async () => {
        await captureActiveSheetState();
        const nextIdx = workspaceSheets.length + 1;
        const created: BoardWorkspaceSheet = {
          id: `sheet_${Date.now()}`,
          name: `Papan ${nextIdx}`,
          boardJson: EMPTY_BOARD_JSON,
          curves: [],
          widgets: [],
          strokes: [],
          tintOverride: null,
        };
        workspaceSheets.push(created);
        await switchToSheet(created.id, false);
        showToast(`Lembar "${created.name}" dibuat`);
      })();
    });
  };

  // Load saved multi-sheet workspaces or migrate legacy `mathra-session-v1`.
  let initialSnap =
    currentAngleUnit === "deg" ? await setAngleUnit("deg") : await getBoardSnapshot();
  try {
    const rawWs = localStorage.getItem(WORKSPACES_STORAGE_KEY);
    if (rawWs) {
      const parsed = JSON.parse(rawWs) as {
        activeSheetId?: string;
        sheets?: BoardWorkspaceSheet[];
      };
      if (Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
        workspaceSheets = parsed.sheets;
        activeSheetId =
          parsed.activeSheetId && workspaceSheets.some((s) => s.id === parsed.activeSheetId)
            ? parsed.activeSheetId
            : workspaceSheets[0].id;
      }
    }
    if (workspaceSheets.length === 0) {
      const rawLegacy = localStorage.getItem(SESSION_STORAGE_KEY);
      if (rawLegacy) {
        const legacy = JSON.parse(rawLegacy) as {
          boardJson?: string;
          curves?: CurveItem[];
          widgets?: { kind: StatWidgetKind; x: number; y: number }[];
        };
        workspaceSheets = [
          {
            id: "sheet_1",
            name: "Papan 1",
            boardJson: legacy.boardJson || (await exportMathraJson()),
            curves: Array.isArray(legacy.curves) ? legacy.curves : [],
            widgets: Array.isArray(legacy.widgets) ? legacy.widgets : [],
            strokes: [],
            tintOverride: null,
          },
        ];
        activeSheetId = "sheet_1";
      } else {
        workspaceSheets = [
          {
            id: "sheet_1",
            name: "Papan 1",
            boardJson: await exportMathraJson(),
            curves: curves.map((c) => ({ ...c })),
            widgets: [],
            strokes: [],
            tintOverride: null,
          },
        ];
        activeSheetId = "sheet_1";
      }
    }

    const active = getActiveSheet();
    if (active) {
      if (active.boardJson) {
        initialSnap = await importMathraJson(active.boardJson);
      }
      if (Array.isArray(active.curves) && active.curves.length > 0) {
        curves.length = 0;
        for (const c of active.curves) {
          if (c && typeof c.expression === "string") curves.push({ ...c });
        }
        renderCurvesList();
      }
      if (Array.isArray(active.widgets)) {
        for (const sw of active.widgets) {
          if (sw && sw.kind && WIDGET_TITLES[sw.kind]) {
            spawnStatWidget(sw.kind, sw.x, sw.y, true, { id: sw.id, colorTag: sw.colorTag ?? null });
          }
        }
      }
      if (Array.isArray(active.links)) {
        for (const lnk of active.links) {
          if (lnk && lnk.fromId && lnk.toId) customBoardLinks.push({ ...lnk });
        }
      }
      canvas.setStrokes(active.strokes ?? []);
    }
  } catch {
    workspaceSheets = [
      {
        id: "sheet_1",
        name: "Papan 1",
        boardJson: EMPTY_BOARD_JSON,
        curves: [],
        widgets: [],
        strokes: [],
        tintOverride: null,
      },
    ];
    activeSheetId = "sheet_1";
  }

  renderBoard(initialSnap);
  graphCanvas.setCurves([...curves]);
  applyActiveBoardTint();
  renderSheetBar();
  sessionHydrated = true;

  if (localStorage.getItem(WELCOME_DISMISSED_KEY) !== "1") {
    openAboutModal(true);
  }
}

bootstrap().catch((err) => {
  console.error("Mathra bootstrap failed:", err);
});
