import "katex/dist/katex.min.css";
import "mathlive";
import { MathfieldElement } from "mathlive";

import {
  type AngleUnit,
  type BoardSnapshot,
  type CardTransformKind,
  type MathBlock,
  type UnitVisualDto,
  applyMatrixOp,
  attachBlockUnit,
  clearBoard,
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
  redoBoard,
  removeBoardBlock,
  replaceBlockAtom,
  saveMathraFile,
  setAngleUnit,
  setFullscreenState,
  splitBoardBlock,
  toggleFullscreen,
  transformBoardBlock,
  undoBoard,
  upsertBoardBlock,
} from "./bridge";
import {
  BOARD_BG_LABELS,
  BOARD_BG_ORDER,
  type BoardBackgroundStyle,
} from "./boardBackdrop";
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
  computeBoardPalette,
  computeCardColorStyle,
  computeMethodCardAccent,
} from "./boardTheme";
import {
  type BoardBranchLink,
  type BoardDrawMode,
  type BoardStroke,
  type CanvasTheme,
  type CurveItem,
  MathraCanvas3Layer,
} from "./canvas3Layer";
import { mountFormulaCatalog } from "./ui/formulaCatalog";
import { isRectOutsideViewport } from "./ui/cosmicBackdrop";
import {
  mountPracticeSector,
  type PracticeSectorController,
} from "./ui/practiceSector";
import {
  mountTrigUnitCircle,
  porogapitStepCaptions,
  renderAdvancedLinalgVisual,
  renderAlgebraVisualStage,
  renderCompoundUnitDiagramHtml,
  renderHumanVisualStage,
  renderInequalityVisualStage,
  renderIntegralVisualStage,
  renderMatrixVisualStage,
  renderPorogapitSvg,
  renderRadixVisualStage,
  renderTrigUnitCircleMarkup,
  renderUnitStaircaseSvg,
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
import {
  DEFAULT_SETTINGS,
  type StepOpenMode,
  type StepSpeedKey,
  getAppSettings,
  saveMathraSettings,
} from "./config/settings";
import {
  ICON_FULLSCREEN_ENTER,
  ICON_FULLSCREEN_EXIT,
  ICON_LINK,
  ICON_MOON,
  ICON_PANEL_HIDE,
  ICON_PANEL_PIN,
  ICON_SUN,
  ICON_TOPBAR_HIDE,
  ICON_TOPBAR_PIN,
} from "./ui/icons";
import {
  clamp,
  escapeHtml,
  renderCardStatusFoot,
  renderKatexHtml,
  showToast,
} from "./ui/domUtils";
import {
  type FloatingStepCard,
  mountStepPlayer,
  stepActionBadgeHtml,
  wrapWithStepPlayer,
} from "./ui/stepPlayer";
import { appTemplate } from "./ui/appTemplate";
import {
  WIDGET_TITLES,
  type BoardStatWidget,
  type StatWidgetKind,
  mountBoardWidget,
} from "./widgets";
import {
  type CardCraftPlacement,
  type SkinMotionMode,
  classifyCardSkinKey,
  classifySolverSkinKey,
  getActiveSkinPack,
  loadActiveSkinPack,
  parseSkinPackJson,
  resetToDefaultSkinPack,
  saveCustomSkinPack,
  serializeSkinPackJson,
  syncCardSkinSlots,
  syncSolverSkinSlots,
  syncWidgetSkinSlots,
} from "./skins";
import {
  type AndroidClipboardGlobal,
  copyTextToClipboard,
  exportStepCardSvgToPng,
  isProseOrStepsText,
  readTextFromClipboard,
} from "./io/clipboardAndExport";

const CURVE_PALETTE = ["#22308C", "#0E9FE0", "#0F8B6D", "#D9483B", "#7C3AED"];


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

  const shellEl = document.querySelector<HTMLElement>(".shell");
  const topbarEl = document.querySelector<HTMLElement>(".topbar");
  const topbarRevealZone = document.getElementById("topbar-reveal-zone");
  const btnTopbarReveal = document.getElementById("btn-topbar-reveal");
  const btnTopbarFold = document.getElementById("btn-topbar-fold");
  const boardSheetBarRef = document.getElementById("board-sheet-bar");
  const boardHintEl = document.getElementById("board-hint");
  const boardToolsDock = document.getElementById("board-tools-dock");
  const btnToolsReveal = document.getElementById("btn-tools-reveal");
  const btnToolsFold = document.getElementById("btn-tools-fold");
  const boardCameraDock = document.getElementById("board-camera-dock");
  const btnCameraReveal = document.getElementById("btn-camera-reveal");
  const btnCameraFold = document.getElementById("btn-camera-fold");

  const applyHintSetting = () => {
    if (boardHintEl) {
      boardHintEl.classList.toggle("is-hidden-hint", !getAppSettings().showHints);
    }
    document.documentElement.setAttribute("data-hints", getAppSettings().showHints ? "on" : "off");
  };
  applyHintSetting();

  let applyActiveBoardTint: () => void = () => {};
  let applyBoardBgRef: (bg: BoardBackgroundStyle) => void = () => {};
  let getActiveBoardBg: () => BoardBackgroundStyle = () => "orbital";
  let onTopbarLayoutChanged: () => void = () => {};
  let activeMainTab: "practice" | "board" | "graph" = "board";
  let practiceSectorRef: PracticeSectorController | null = null;
  let practiceSmartPinActive = false;
  const isNarrowScreen = () => window.innerWidth <= 720;

  let topbarHideTimer: number | null = null;
  const clearTopbarHideTimer = () => {
    if (topbarHideTimer !== null) {
      window.clearTimeout(topbarHideTimer);
      topbarHideTimer = null;
    }
  };
  const setTopbarPeek = (open: boolean) => {
    clearTopbarHideTimer();
    const enabled = getAppSettings().autoHideTopbar;
    shellEl?.classList.toggle("is-topbar-peek", enabled && open);
  };
  const scheduleTopbarHide = () => {
    clearTopbarHideTimer();
    if (!getAppSettings().autoHideTopbar) return;
    topbarHideTimer = window.setTimeout(() => {
      topbarHideTimer = null;
      if (activeOverlay || (activeMainTab === "practice" && practiceSmartPinActive)) return;
      shellEl?.classList.remove("is-topbar-peek");
    }, 420);
  };

  const applyTopbarAutoHide = (triggerResize = true) => {
    const enabled = getAppSettings().autoHideTopbar;
    clearTopbarHideTimer();
    shellEl?.classList.toggle("is-topbar-autohide", enabled);
    document.body.classList.toggle("is-topbar-autohide-on", enabled);
    if (!enabled) {
      shellEl?.classList.remove("is-topbar-peek");
    }
    if (btnTopbarFold) {
      btnTopbarFold.classList.toggle("is-on", enabled);
      btnTopbarFold.innerHTML = enabled ? ICON_TOPBAR_PIN : ICON_TOPBAR_HIDE;
      btnTopbarFold.setAttribute(
        "data-tip",
        enabled ? "Tampilkan bilah atas selalu" : "Sembunyikan bilah atas otomatis",
      );
      btnTopbarFold.setAttribute(
        "aria-label",
        enabled ? "Tampilkan bilah atas selalu" : "Sembunyikan bilah atas otomatis",
      );
    }
    if (triggerResize) {
      onTopbarLayoutChanged();
    }
  };
  applyTopbarAutoHide(false);

  topbarRevealZone?.addEventListener("pointerenter", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      setTopbarPeek(true);
    }
  });
  btnTopbarReveal?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!getAppSettings().autoHideTopbar) return;
    const isOpen = shellEl?.classList.contains("is-topbar-peek") ?? false;
    setTopbarPeek(!isOpen);
  });
  topbarEl?.addEventListener("pointerenter", () => clearTopbarHideTimer());
  topbarEl?.addEventListener("pointerleave", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      scheduleTopbarHide();
    }
  });
  boardSheetBarRef?.addEventListener("pointerenter", () => clearTopbarHideTimer());
  boardSheetBarRef?.addEventListener("pointerleave", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      scheduleTopbarHide();
    }
  });
  btnTopbarFold?.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = !getAppSettings().autoHideTopbar;
    saveMathraSettings({ ...getAppSettings(), autoHideTopbar: next });
    applyTopbarAutoHide(true);
    showToast(
      next
        ? "Bilah atas & tab papan disembunyikan. Arahkan ke tepi atas atau ketuk 'Mathra' untuk buka."
        : "Bilah atas & tab papan ditampilkan selalu.",
    );
  });

  const applyBoardToolsAutoHide = () => {
    if (!boardToolsDock) return;
    boardToolsDock.classList.toggle("is-autohide", getAppSettings().autoHideBoardTools || isNarrowScreen());
    boardToolsDock.classList.remove("is-peek");
  };
  applyBoardToolsAutoHide();

  const applyCameraDockAutoHide = () => {
    if (!boardCameraDock) return;
    const hide = getAppSettings().autoHideCameraDock;
    boardCameraDock.classList.toggle("is-autohide", hide);
    boardCameraDock.classList.remove("is-peek");
    btnCameraReveal?.setAttribute("aria-expanded", hide ? "false" : "true");
  };
  applyCameraDockAutoHide();

  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", applyBoardToolsAutoHide);
  }

  btnToolsFold?.addEventListener("click", () => {
    if (isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
      return;
    }
    saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: true });
    applyBoardToolsAutoHide();
    showToast("Alat disembunyikan. Arahkan ke 'Alat' untuk buka.");
  });

  btnToolsReveal?.addEventListener("click", () => {
    if (!boardToolsDock) return;
    if (isNarrowScreen()) {
      boardToolsDock.classList.toggle("is-peek");
      return;
    }
    if (getAppSettings().autoHideBoardTools) {
      saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: false });
      applyBoardToolsAutoHide();
    }
  });

  btnCameraFold?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (boardCameraDock?.classList.contains("is-peek")) {
      boardCameraDock.classList.remove("is-peek");
      btnCameraReveal?.setAttribute("aria-expanded", "false");
      return;
    }
    saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: true });
    applyCameraDockAutoHide();
    showToast("Kontrol kanvas dilipat ke pil zoom di pojok kanan bawah.");
  });

  btnCameraReveal?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!boardCameraDock) return;
    const touchOrNarrow = isNarrowScreen() || window.matchMedia?.("(hover: none)").matches;
    if (touchOrNarrow) {
      const nextOpen = !boardCameraDock.classList.contains("is-peek");
      boardCameraDock.classList.toggle("is-peek", nextOpen);
      btnCameraReveal.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      return;
    }
    if (getAppSettings().autoHideCameraDock) {
      saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: false });
      applyCameraDockAutoHide();
    }
  });

  document.getElementById("btn-close-hint")?.addEventListener("click", () => {
    saveMathraSettings({ ...getAppSettings(), showHints: false });
    applyHintSetting();
  });

  // Topbar Pengaturan popover (controls step playback mode, speed, auto-scroll, auto-hide tools, and hints).
  // Muat paket skin aktif (18 pesawat 2 lapis + 10 tema widget) dan terapkan kelas animasi.
  loadActiveSkinPack();
  const applySkinBodyClasses = () => {
    const s = getAppSettings();
    document.body.classList.toggle("is-lite-mode", s.liteMode);
    document.body.classList.toggle(
      "skin-motion-static",
      s.skinMotion === "static" || (s.liteMode && s.skinMotion === "live"),
    );
    document.body.classList.toggle("skin-motion-off", s.skinMotion === "off");
  };
  applySkinBodyClasses();

  const applySkinSettings = () => {
    applySkinBodyClasses();
    const s = getAppSettings();
    if (latestSnapshot) {
      for (const block of latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = boardCardElMap.get(block.id);
        if (!card) continue;
        const classified = classifyCardSkinKey(block, latestSnapshot.evaluations[block.id]);
        syncCardSkinSlots(card, classified.key, s.skinCardPlacement);
      }
    }
    for (const w of boardWidgets) {
      if (w.el) {
        syncWidgetSkinSlots(w.el, w.kind);
      }
    }
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (el) {
        const cls = classifySolverSkinKey(st.title, st.summaryText);
        syncSolverSkinSlots(el, cls.key);
      }
    }
  };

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
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "manual" ? "is-on" : ""}" data-st-mode="manual">Manual</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "auto" ? "is-on" : ""}" data-st-mode="auto">Otomatis</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "all" ? "is-on" : ""}" data-st-mode="all">Semua</button>
          </div>
          <div class="settings-note">${modeDesc[getAppSettings().stepOpenMode]}</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Kecepatan putar langkah</div>
          <div class="settings-seg" role="group">
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "slow" ? "is-on" : ""}" data-st-speed="slow">Lambat</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "normal" ? "is-on" : ""}" data-st-speed="normal">Normal</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "fast" ? "is-on" : ""}" data-st-speed="fast">Cepat</button>
          </div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Warna papan</div>
          <div class="tint-swatch-row">
            ${BOARD_TINT_PRESETS.map(
              (p) =>
                `<button type="button" class="tint-swatch ${getAppSettings().boardTint === p.id ? "is-on" : ""}" data-st-tint="${p.id}" style="--sw:${p.swatch}" title="${p.label}" aria-label="${p.label}"></button>`,
            ).join("")}
            <label class="tint-custom-wrap ${getAppSettings().boardTint === "custom" ? "is-on" : ""}" title="Pilih warna kustom">
              <input type="color" data-st-custom-color value="${escapeHtml(getAppSettings().boardCustomHex)}" aria-label="Warna kustom papan" />
              <span>+</span>
            </label>
          </div>
          <div class="settings-note">Mengubah rona latar papan saja; tulisan kartu tetap kontras.</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Latar papan</div>
          <div class="seg-group" style="flex-wrap:wrap">
            ${BOARD_BG_ORDER.map(
              (bgId) =>
                `<button type="button" class="seg-btn ${getActiveBoardBg() === bgId ? "is-on" : ""}" data-st-board-bg="${bgId}">${BOARD_BG_LABELS[bgId]}</button>`,
            ).join("")}
          </div>
          <div class="settings-note">Orbital menampilkan bintang warna, nebula, planet bercincin, lubang hitam kecil, dan pulsar.</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Dekorasi kartu, solver &amp; widget (18 pesawat + 16 pabrik + 10 widget)</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "live" ? "is-on" : ""}" data-st-skin-motion="live">Hidup</button>
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "static" ? "is-on" : ""}" data-st-skin-motion="static">Statis</button>
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "off" ? "is-on" : ""}" data-st-skin-motion="off">Polos</button>
          </div>
          <div class="settings-note">Posisi pesawat di luar kartu:</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "top-left" ? "is-on" : ""}" data-st-skin-pos="top-left">Atas</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "left" ? "is-on" : ""}" data-st-skin-pos="left">Kiri</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "right" ? "is-on" : ""}" data-st-skin-pos="right">Kanan</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "bottom" ? "is-on" : ""}" data-st-skin-pos="bottom">Bawah</button>
          </div>
          <div class="settings-skin-io">
            <span class="settings-note" style="flex:1;min-width:110px">Paket: <strong>${escapeHtml(getActiveSkinPack().name)}</strong></span>
            <button type="button" class="btn-subtle" data-st-skin-import style="min-height:26px;padding:3px 8px;font-size:11px">Impor</button>
            <button type="button" class="btn-subtle" data-st-skin-export style="min-height:26px;padding:3px 8px;font-size:11px">Template</button>
            <button type="button" class="btn-subtle" data-st-skin-reset style="min-height:26px;padding:3px 8px;font-size:11px">Reset</button>
            <input type="file" accept=".json,.mathra-skin.json,application/json" data-st-skin-file style="display:none" />
          </div>
        </div>

        <label class="settings-toggle">
          <span>
            <strong>Cahaya halus papan</strong>
            <small>Pendar tipis di latar kanvas</small>
          </span>
          <input type="checkbox" data-st-lighting ${getAppSettings().smoothLighting ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Garis cabang cahaya</strong>
            <small>Sambungkan soal ke kartu metode dengan jalur cahaya</small>
          </span>
          <input type="checkbox" data-st-branches ${getAppSettings().showBranchLinks ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Mode Ringan (Hemat Daya)</strong>
            <small>Matikan animasi kontinu, partikel ledakan, dan transisi kamera agar hemat baterai</small>
          </span>
          <input type="checkbox" data-st-lite-mode ${getAppSettings().liteMode ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Ikuti langkah aktif</strong>
            <small>Gulir otomatis ke langkah yang sedang disorot</small>
          </span>
          <input type="checkbox" data-st-scroll ${getAppSettings().autoScrollStep ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan bilah atas otomatis</strong>
            <small>Sembunyikan bar atas dan tab papan agar kanvas lebih lega</small>
          </span>
          <input type="checkbox" data-st-autohide-topbar ${getAppSettings().autoHideTopbar ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan alat papan otomatis</strong>
            <small>Ciutkan bilah alat ke tombol 'Alat'</small>
          </span>
          <input type="checkbox" data-st-autohide-tools ${getAppSettings().autoHideBoardTools ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan kontrol kanvas otomatis</strong>
            <small>Lipat Pena, Grid, Rapikan, dan zoom ke pil kanan bawah</small>
          </span>
          <input type="checkbox" data-st-autohide-camera ${getAppSettings().autoHideCameraDock ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Petunjuk di papan</strong>
            <small>Tampilkan panduan singkat dan tips kartu</small>
          </span>
          <input type="checkbox" data-st-hints ${getAppSettings().showHints ? "checked" : ""} />
        </label>

        <div class="settings-foot">
          <button type="button" class="btn-subtle" data-st-reset>Kembalikan bawaan</button>
        </div>
      `;

      pop.querySelector("[data-st-close]")?.addEventListener("click", () => closeOverlay());
      pop.querySelectorAll<HTMLButtonElement>("[data-st-mode]").forEach((b) => {
        b.addEventListener("click", () => {
          const mode = b.dataset.stMode as StepOpenMode;
          saveMathraSettings({ ...getAppSettings(), stepOpenMode: mode });
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-speed]").forEach((b) => {
        b.addEventListener("click", () => {
          const speed = b.dataset.stSpeed as StepSpeedKey;
          saveMathraSettings({ ...getAppSettings(), stepSpeed: speed });
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-tint]").forEach((b) => {
        b.addEventListener("click", () => {
          const tint = b.dataset.stTint as BoardTintPreset;
          saveMathraSettings({ ...getAppSettings(), boardTint: tint });
          applyActiveBoardTint();
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-board-bg]").forEach((b) => {
        b.addEventListener("click", () => {
          const bg = b.dataset.stBoardBg as BoardBackgroundStyle;
          applyBoardBgRef(bg);
          renderSettingsBody();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-st-custom-color]")?.addEventListener("input", (ev) => {
        const hex = (ev.target as HTMLInputElement).value;
        saveMathraSettings({ ...getAppSettings(), boardTint: "custom", boardCustomHex: hex });
        applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-lighting]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), smoothLighting: checked });
        applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-branches]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), showBranchLinks: checked });
        syncStepCardThemesAndBranches();
      });
      pop.querySelector<HTMLInputElement>("[data-st-lite-mode]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), liteMode: checked });
        applySkinBodyClasses();
        practiceSectorRef?.onLiteModeChanged();
      });
      pop.querySelector<HTMLInputElement>("[data-st-scroll]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), autoScrollStep: checked });
      });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-topbar]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideTopbar: checked });
          applyTopbarAutoHide(true);
          if (checked) {
            setTopbarPeek(true);
          }
        });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-tools]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: checked });
          applyBoardToolsAutoHide();
        });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-camera]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: checked });
          applyCameraDockAutoHide();
        });
      pop.querySelector<HTMLInputElement>("[data-st-hints]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), showHints: checked });
        applyHintSetting();
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-skin-motion]").forEach((b) => {
        b.addEventListener("click", () => {
          const skinMotion = b.dataset.stSkinMotion as SkinMotionMode;
          saveMathraSettings({ ...getAppSettings(), skinMotion });
          applySkinSettings();
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-skin-pos]").forEach((b) => {
        b.addEventListener("click", () => {
          const skinCardPlacement = b.dataset.stSkinPos as CardCraftPlacement;
          saveMathraSettings({ ...getAppSettings(), skinCardPlacement });
          applySkinSettings();
          renderSettingsBody();
        });
      });
      const skinFileInput = pop.querySelector<HTMLInputElement>("[data-st-skin-file]");
      pop.querySelector("[data-st-skin-import]")?.addEventListener("click", () => {
        skinFileInput?.click();
      });
      skinFileInput?.addEventListener("change", async () => {
        const file = skinFileInput.files?.[0];
        if (!file) return;
        const text = await file.text();
        const res = parseSkinPackJson(text);
        if (!res.ok || !res.pack) {
          showToast(`Skin ditolak: ${res.error ?? "format tidak valid"}`);
          return;
        }
        saveCustomSkinPack(res.pack);
        applySkinSettings();
        renderSettingsBody();
        showToast(
          res.warnings.length
            ? `Skin "${res.pack.name}" dipasang (${res.warnings.length} penyesuaian keamanan)`
            : `Skin "${res.pack.name}" berhasil dipasang`,
        );
      });
      pop.querySelector("[data-st-skin-export]")?.addEventListener("click", () => {
        const json = serializeSkinPackJson(getActiveSkinPack());
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "mathra-orbital-template.mathra-skin.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        showToast("Template .mathra-skin.json diunduh");
      });
      pop.querySelector("[data-st-skin-reset]")?.addEventListener("click", () => {
        resetToDefaultSkinPack();
        applySkinSettings();
        renderSettingsBody();
        showToast("Skin dikembalikan ke Armada Orbital bawaan");
      });
      pop.querySelector("[data-st-reset]")?.addEventListener("click", () => {
        saveMathraSettings({ ...DEFAULT_SETTINGS });
        resetToDefaultSkinPack();
        applyHintSetting();
        applyTopbarAutoHide(true);
        applyBoardToolsAutoHide();
        applyCameraDockAutoHide();
        applyActiveBoardTint();
        applyBoardBgRef("orbital");
        applySkinSettings();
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
                <span class="about-ver-pill">v0.2.5 · Cosmos</span>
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

  // Mode tab switching (`Latihan`, `Papan`, & `Grafik`).
  let graphInitialized = false;
  const switchModeTab = (target: "practice" | "board" | "graph") => {
    const prevTab = activeMainTab;
    activeMainTab = target;
    shellEl?.classList.toggle("is-practice-mode", target === "practice");
    applyTopbarAutoHide(false);
    document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === target);
    });
    document.querySelectorAll(".panel-view").forEach((p) => p.classList.remove("active"));
    document.getElementById(`panel-${target}`)?.classList.add("active");
    if (prevTab === "practice" && target !== "practice") {
      practiceSectorRef?.onDeactivated();
    }
    if (target === "practice") {
      toggleDrawer("none");
      practiceSectorRef?.onActivated();
    } else if (target === "graph") {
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
      const target = btn.dataset.tab as "practice" | "board" | "graph";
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



  const getCardZoom = () => (canvasRef ? clamp(canvasRef.getZoomFactor(), 0.35, 2.2) : 1);

  let viewportSettleTimer: number | null = null;

  // Zoom 2 fase untuk menjaga 60fps tanpa blur pada seluruh kartu, solver, dan widget:
  // - Selama geser/scroll aktif (`useGpuOnly = true`) atau z <= 1: pakai GPU translate3d + scale tanpa reflow.
  // - Setelah berhenti zoom pada z > 1: settle sekali ke CSS zoom agar teks KaTeX dan tombol widget tajam.
  const positionWorldCard = (
    el: HTMLElement,
    sx: number,
    sy: number,
    z: number,
    useGpuOnly = false,
  ) => {
    const rx = Math.round(sx);
    const ry = Math.round(sy);
    const s = el.style as CSSStyleDeclaration & { zoom?: string };
    if (!useGpuOnly && z > 1.001) {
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

  let syncStepCardThemesAndBranches: (
    dragOverride?: {
      kind: "block" | "step" | "widget";
      id: string;
      sx: number;
      sy: number;
    },
    skipThemeApply?: boolean,
  ) => void = () => {};

  const cachedElementSizeMap = new WeakMap<HTMLElement, { w: number; h: number }>();

  const syncWorldAnchoredCards = (isInteractive = false) => {
    if (!canvasRef) return;
    const z = getCardZoom();
    document.body.classList.toggle("skin-lod-far", z < 0.55);

    if (isInteractive) {
      document.body.classList.add("is-viewport-interacting");
      if (viewportSettleTimer !== null) {
        window.clearTimeout(viewportSettleTimer);
      }
      viewportSettleTimer = window.setTimeout(() => {
        viewportSettleTimer = null;
        document.body.classList.remove("is-viewport-interacting");
        syncWorldAnchoredCards(false);
      }, 170);
    } else {
      if (viewportSettleTimer !== null) {
        window.clearTimeout(viewportSettleTimer);
        viewportSettleTimer = null;
      }
      document.body.classList.remove("is-viewport-interacting");
    }

    const pct = Math.round(canvasRef.getZoomFactor() * 100);
    const zoomPctBtn = document.getElementById("btn-reset-view");
    if (zoomPctBtn) {
      zoomPctBtn.textContent = `${pct}%`;
    }
    const cameraRevealPct = document.getElementById("camera-reveal-pct");
    if (cameraRevealPct) {
      cameraRevealPct.textContent = `${pct}%`;
    }

    // Fase 1 (Baca): kumpulkan ukuran viewport dan elemen sekali (hanya saat diam) agar bebas layout thrashing.
    const viewW = stage.clientWidth || window.innerWidth || 1280;
    const viewH = stage.clientHeight || window.innerHeight || 800;
    const activeEl = document.activeElement as Node | null;
    const CULL_BUFFER_PX = 350;

    const getCachedSize = (el: HTMLElement, fallbackW: number, fallbackH: number) => {
      let sz = cachedElementSizeMap.get(el);
      if (!isInteractive || !sz) {
        const mw = el.offsetWidth || fallbackW;
        const mh = el.offsetHeight || fallbackH;
        sz = { w: mw, h: mh };
        cachedElementSizeMap.set(el, sz);
      }
      return sz;
    };

    const stepEls: { st: FloatingStepCard; el: HTMLElement }[] = [];
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (el) stepEls.push({ st, el });
    }

    const isFocusedInside = (el: HTMLElement): boolean =>
      Boolean(activeEl && typeof el.contains === "function" && el.contains(activeEl));

    // Fase 2 (Tulis): geser/skalakan seluruh kartu, langkah, dan widget serta terapkan overscan visibility culling aman.
    if (latestSnapshot) {
      for (const block of latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = boardCardElMap.get(block.id);
        if (!card) continue;
        if (card.classList.contains("dragging")) {
          card.classList.remove("is-offscreen");
          continue;
        }
        const sx = canvasRef.worldToScreenX(block.x);
        const sy = canvasRef.worldToScreenY(block.y);
        positionWorldCard(card, sx, sy, z, isInteractive);
        const sz = getCachedSize(card, 260, 150);
        const offscreen =
          !isFocusedInside(card) &&
          isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
        card.classList.toggle("is-offscreen", offscreen);
      }
    }
    for (const { st, el } of stepEls) {
      if (el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) {
        el.classList.remove("is-offscreen");
        continue;
      }
      const sx = canvasRef.worldToScreenX(st.x);
      const sy = canvasRef.worldToScreenY(st.y);
      positionWorldCard(el, sx, sy, z, isInteractive);
      const sz = getCachedSize(el, 360, 280);
      const offscreen =
        !isFocusedInside(el) &&
        isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
      el.classList.toggle("is-offscreen", offscreen);
    }
    for (const w of boardWidgets) {
      const el = w.el;
      if (!el) continue;
      if (el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) {
        el.classList.remove("is-offscreen");
        w.setOffscreenPaused?.(false);
        continue;
      }
      const sx = canvasRef.worldToScreenX(w.x);
      const sy = canvasRef.worldToScreenY(w.y);
      positionWorldCard(el, sx, sy, z, isInteractive);
      const sz = getCachedSize(el, 360, 320);
      const offscreen =
        !isFocusedInside(el) &&
        isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
      el.classList.toggle("is-offscreen", offscreen);
      w.setOffscreenPaused?.(offscreen);
    }
    syncStepCardThemesAndBranches(undefined, isInteractive);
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
    practiceSectorRef?.redrawBackdrop();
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

  // Pemilih latar papan (Orbital, Blueprint, Sektor, Grid, Polos) dengan simpan otomatis.
  const rawSavedBg = localStorage.getItem("mathra-board-bg") as BoardBackgroundStyle | null;
  let boardBg: BoardBackgroundStyle =
    rawSavedBg && BOARD_BG_ORDER.includes(rawSavedBg) ? rawSavedBg : "orbital";
  const btnBoardBg = document.getElementById("btn-board-bg") as HTMLButtonElement;
  const applyBoardBg = (bg: BoardBackgroundStyle) => {
    boardBg = BOARD_BG_ORDER.includes(bg) ? bg : "orbital";
    localStorage.setItem("mathra-board-bg", boardBg);
    canvas.setBoardBackground(boardBg);
    btnBoardBg.textContent = BOARD_BG_LABELS[boardBg];
    btnBoardBg.classList.toggle("is-on", boardBg !== "dots");
  };
  applyBoardBgRef = applyBoardBg;
  getActiveBoardBg = () => boardBg;
  applyBoardBg(boardBg);
  btnBoardBg.addEventListener("click", () => {
    const idx = BOARD_BG_ORDER.indexOf(boardBg);
    const nextBg = BOARD_BG_ORDER[(idx + 1) % BOARD_BG_ORDER.length];
    applyBoardBg(nextBg);
    showToast(`Latar papan: ${BOARD_BG_LABELS[nextBg]}`);
  });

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

  onTopbarLayoutChanged = () => {
    requestAnimationFrame(() => {
      canvas.resize(false);
      graphCanvas.resize(false);
      syncWorldAnchoredCards();
    });
  };

  // Mode SS bersih (`btn-clean-ss`, `Shift+F`, `Esc` untuk keluar)
  let cleanSsMode = false;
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
      shellEl?.classList.contains("is-topbar-peek") &&
      !topbarEl?.contains(target) &&
      !boardSheetBarRef?.contains(target) &&
      !topbarRevealZone?.contains(target) &&
      !activeOverlay?.contains(target)
    ) {
      setTopbarPeek(false);
    }
    if (
      boardToolsDock?.classList.contains("is-peek") &&
      !boardToolsDock.contains(target)
    ) {
      boardToolsDock.classList.remove("is-peek");
    }
    if (
      boardCameraDock?.classList.contains("is-peek") &&
      !boardCameraDock.contains(target)
    ) {
      boardCameraDock.classList.remove("is-peek");
      btnCameraReveal?.setAttribute("aria-expanded", "false");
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

  syncStepCardThemesAndBranches = (dragOverride, skipThemeApply = false) => {
    const z = getCardZoom();
    const links: BoardBranchLink[] = [];
    const activeCutIds = new Set<string>();
    const cutLayer = getBranchCutLayer();

    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (!el) continue;
      if (!skipThemeApply) {
        applyMethodCardTheme(el, st);
      }

      if (!getAppSettings().showBranchLinks || st.linkDetached || st.fullscreen || !st.sourceBlockId) {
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
    if (getAppSettings().showBranchLinks && latestSnapshot) {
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

    if (getAppSettings().showBranchLinks) {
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
        <div class="step-scroll-body">
          <div class="explain-drawer" data-explain-drawer="1" hidden></div>
          ${st.bodyHtml}
        </div>
      `;
      syncSolverSkinSlots(el, classifySolverSkinKey(st.title, st.summaryText).key);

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
      let dragZ = 1;
      let dragInVectorZoom = false;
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
        dragZ = getCardZoom();
        dragInVectorZoom = el.classList.contains("is-vector-zoom") && dragZ > 1.001;
        moving = true;
        document.body.classList.add("is-card-dragging");
        el.classList.add("dragging");
      });
      headEl.addEventListener("pointermove", (pe) => {
        if (!moving || st.fullscreen) return;
        const dx = pe.clientX - startX;
        const dy = pe.clientY - startY;
        const nsx = origSx + dx;
        const nsy = origSy + dy;
        if (dragInVectorZoom) {
          // Pertahankan CSS zoom saat drag di z > 1 dan geser lewat GPU delta agar tetap tajam tanpa jejak 1 frame.
          el.style.transform = `translate3d(${(dx / dragZ).toFixed(2)}px, ${(dy / dragZ).toFixed(2)}px, 0)`;
        } else {
          positionWorldCard(el, nsx, nsy, dragZ, true);
        }
        st.x = canvas.screenToWorldX(nsx);
        st.y = canvas.screenToWorldY(nsy);
        syncStepCardThemesAndBranches({ kind: "step", id: st.id, sx: nsx, sy: nsy }, true);
      });
      const stopStepDrag = () => {
        if (!moving) return;
        moving = false;
        dragInVectorZoom = false;
        el.classList.remove("dragging");
        document.body.classList.remove("is-card-dragging");
        positionWorldCard(el, canvas.worldToScreenX(st.x), canvas.worldToScreenY(st.y), getCardZoom(), false);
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
    const cs = computeCardColorStyle(colorTag, currentTheme, getAppSettings().smoothLighting);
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
      const classifiedSkin = classifyCardSkinKey(block, ev);
      const shape = classifiedSkin.parentShape;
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
        document.body.classList.add("is-card-dragging");
        positionWorldCard(card, curSx, curSy, z, true);
        syncStepCardThemesAndBranches({ kind: "block", id: block.id, sx: curSx, sy: curSy }, true);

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
        document.body.classList.remove("is-card-dragging");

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

      syncCardSkinSlots(card, classifiedSkin.key, getAppSettings().skinCardPlacement);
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

  // Katalog rumus dan rumus buatan sendiri (filter jenjang SD sampai Kuliah).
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

  mountFormulaCatalog({
    placeFormulaOnBoard,
    getMainMathfield: () => mf,
  });

  practiceSectorRef = mountPracticeSector({
    isDarkTheme: () => currentTheme === "dark",
    isLiteMode: () => getAppSettings().liteMode,
    onSmartPinChange: (pinned) => {
      practiceSmartPinActive = pinned;
      if (pinned) {
        clearTopbarHideTimer();
      }
    },
    onOpenInBoard: async (boardExpr) => {
      switchModeTab("board");
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await placeFormulaOnBoard(boardExpr);
      showToast("Soal dibuka di Papan");
    },
  });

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
    mountBoardWidget(bodyEl, w, {
      dropScalarToBoard,
      isDarkTheme: () => currentTheme === "dark",
    });
    syncWidgetSkinSlots(el, kind);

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

    // Drag lewat header saja agar isi widget tetap responsif untuk sentuhan grafik dan input
    const headEl = el.querySelector<HTMLElement>(".step-float-head")!;
    let startX = 0;
    let startY = 0;
    let origSx = 0;
    let origSy = 0;
    let dragZ = 1;
    let dragInVectorZoom = false;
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
      dragZ = getCardZoom();
      dragInVectorZoom = el.classList.contains("is-vector-zoom") && dragZ > 1.001;
      moving = true;
      document.body.classList.add("is-card-dragging");
      el.classList.add("dragging");
    });
    headEl.addEventListener("pointermove", (pe) => {
      if (!moving || w.fullscreen) return;
      const dx = pe.clientX - startX;
      const dy = pe.clientY - startY;
      const nsx = origSx + dx;
      const nsy = origSy + dy;
      if (dragInVectorZoom) {
        // Pertahankan CSS zoom di z > 1 dan geser lewat GPU delta agar widget tetap tajam dan bebas bayangan 1 frame.
        el.style.transform = `translate3d(${(dx / dragZ).toFixed(2)}px, ${(dy / dragZ).toFixed(2)}px, 0)`;
      } else {
        positionWorldCard(el, nsx, nsy, dragZ, true);
      }
      w.x = canvas.screenToWorldX(nsx);
      w.y = canvas.screenToWorldY(nsy);
      syncStepCardThemesAndBranches({ kind: "widget", id: w.id, sx: nsx, sy: nsy }, true);
    });
    const stopDrag = () => {
      if (moving) {
        moving = false;
        dragInVectorZoom = false;
        el.classList.remove("dragging");
        document.body.classList.remove("is-card-dragging");
        positionWorldCard(el, canvas.worldToScreenX(w.x), canvas.worldToScreenY(w.y), getCardZoom(), false);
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
    const preset = ov ? ov.preset : getAppSettings().boardTint;
    const customHex = ov ? ov.customHex : getAppSettings().boardCustomHex;
    const pal = computeBoardPalette(preset, customHex, currentTheme, getAppSettings().smoothLighting);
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
              <input type="color" data-sh-custom-color value="${escapeHtml(curOv?.customHex ?? getAppSettings().boardCustomHex)}" aria-label="Warna kustom lembar" />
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
          sheet.tintOverride = { preset, customHex: curOv?.customHex ?? getAppSettings().boardCustomHex };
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
