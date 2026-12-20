import type { MathfieldElement } from "mathlive";
import { type ScreenRect } from "../boardLayout";
import { type SafeViewportInsets } from "../ui/boardCamera";
import { CardDimensionCache, screenToWorldStageLocal } from "../ui/boardCameraPerf";
import { COSMIC_DEFAULT_WORLD_SEED } from "../ui/cosmicBackdrop";
import { loadBackdropSeed } from "../ui/cosmicTileCache";

import type {
  AngleUnit,
  BoardSnapshot,
  MathBlock,
  UnitVisualDto,
} from "../bridge";
import { BOARD_BG_ORDER, type BoardBackgroundStyle } from "../boardBackdrop";
import type { BoardTintPreset, CardVisualShape } from "../boardTheme";
import { computeCardColorStyle, computeMethodCardAccent } from "../boardTheme";
import type {
  BoardDrawMode,
  BoardStroke,
  CanvasTheme,
  CurveItem,
  MathraCanvas3Layer,
} from "../canvas3Layer";
import { getAppSettings } from "../config/settings";
import { clamp } from "../ui/domUtils";
import type { PracticeSectorController } from "../ui/practiceSector";
import { loadStepFontScale, type FloatingStepCard } from "../ui/stepPlayer";
import type { PiecewiseGraphPayload } from "../types/proofPiecewiseTypes";
import type { BoardStatWidget, StatWidgetKind } from "../widgets";

export type { PiecewiseGraphPayload };

export const CURVE_PALETTE = ["#22308C", "#0E9FE0", "#0F8B6D", "#D9483B", "#7C3AED"];
export const WELCOME_DISMISSED_KEY = "mathra-welcome-dismissed-v1";
export const SESSION_STORAGE_KEY = "mathra-session-v1";
export const WORKSPACES_STORAGE_KEY = "mathra-workspaces-v1";

export type MainModeTab = "practice" | "board" | "graph";
export type DrawerKind = "cards" | "catalog" | "stats" | "none";
export type BoardNodeKind = "block" | "step" | "widget";

export interface CustomBoardLink {
  id: string;
  fromKind: BoardNodeKind;
  fromId: string;
  toKind: BoardNodeKind;
  toId: string;
}

export interface SheetTintOverride {
  preset: BoardTintPreset;
  customHex: string;
}

export interface BoardWorkspaceSheet {
  id: string;
  name: string;
  boardJson: string;
  curves: CurveItem[];
  widgets: { id?: string; kind: StatWidgetKind; x: number; y: number; colorTag?: string | null }[];
  strokes: BoardStroke[];
  links?: CustomBoardLink[];
  tintOverride?: SheetTintOverride | null;
}

export interface GraphParamSlider {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
  playing: boolean;
  dir: 1 | -1;
}

export interface AppDomRefs {
  root: HTMLElement;
  mf: MathfieldElement | null;
  shellEl: HTMLElement | null;
  topbarEl: HTMLElement | null;
  topbarRevealZone: HTMLElement | null;
  btnTopbarReveal: HTMLElement | null;
  btnTopbarFold: HTMLElement | null;
  boardSheetBarRef: HTMLElement | null;
  boardHintEl: HTMLElement | null;
  boardToolsDock: HTMLElement | null;
  btnToolsReveal: HTMLElement | null;
  btnToolsFold: HTMLElement | null;
  boardCameraDock: HTMLElement | null;
  btnCameraReveal: HTMLElement | null;
  btnCameraFold: HTMLElement | null;
  keypadSidebar: HTMLElement;
  edgeTab: HTMLElement;
  btnAutoHide: HTMLButtonElement;
  drawerCards: HTMLElement;
  drawerCatalog: HTMLElement;
  drawerStats: HTMLElement;
  btnDrawerCards: HTMLButtonElement;
  btnDrawerCatalog: HTMLButtonElement;
  btnDrawerStats: HTMLButtonElement;
  stage: HTMLElement;
  graphStage: HTMLElement;
  spatialLayer: HTMLElement;
  worldStage: HTMLElement;
  hudEl: HTMLElement;
  btnTheme: HTMLButtonElement;
  btnBoardBg: HTMLButtonElement;
  cardsDrawerList: HTMLElement;
  boardErrEl: HTMLElement;
  btnUndo: HTMLButtonElement;
  btnRedo: HTMLButtonElement;
  sheetBarEl: HTMLElement | null;
}

export interface AppState {
  activeMainTab: MainModeTab;
  practiceSectorRef: PracticeSectorController | null;
  practiceSmartPinActive: boolean;
  isAutoHide: boolean;
  graphInitialized: boolean;
  latestSnapshot: BoardSnapshot | null;
  floatingSteps: FloatingStepCard[];
  boardWidgets: BoardStatWidget[];
  customBoardLinks: CustomBoardLink[];
  boardCardElMap: Map<string, HTMLElement>;
  stepCardElMap: Map<string, HTMLElement>;
  cardDimCache: CardDimensionCache;
  canvas: MathraCanvas3Layer;
  graphCanvas: MathraCanvas3Layer;
  pendingConnectSource: { kind: BoardNodeKind; id: string; label: string } | null;
  connectBannerEl: HTMLElement | null;
  topCardZ: number;
  cardZMap: Map<string, number>;
  currentTheme: CanvasTheme;
  boardBg: BoardBackgroundStyle;
  backdropSeed: number;
  activePenTool: Exclude<BoardDrawMode, "off">;
  activePenColorChoice: string;
  cleanSsMode: boolean;
  appFullscreen: boolean;
  curves: CurveItem[];
  activeOverlay: HTMLElement | null;
  activeInlineMathField: MathfieldElement | null;
  activeComposerField: MathfieldElement | null;
  stepFsBackdrop: HTMLElement | null;
  stepFontScale: number;
  branchCutBtnMap: Map<string, HTMLButtonElement>;
  prevCardShapeMap: Map<string, CardVisualShape>;
  currentAngleUnit: AngleUnit;
  workspaceSheets: BoardWorkspaceSheet[];
  activeSheetId: string;
  sessionSaveTimer: number | null;
  sessionHydrated: boolean;
  sheetSwitchBusy: boolean;
  latestCardId: string | null;
  latestCardKind: "block" | "step" | null;
}

export interface DragOverrideInfo {
  kind: BoardNodeKind;
  id: string;
  sx: number;
  sy: number;
}

export interface ProglinGraphPayload {
  constraints: string[];
  objectiveLabel: string;
  maximize: boolean;
  status: string;
  optZStr: string;
  optXStr: string;
  optYStr: string;
  varX?: string;
  varY?: string;
  corners: [number, number][];
  optimalPoints: [number, number][];
}

export interface AppActions {
  hideVirtualKeyboard: () => void;
  isNarrowScreen: () => boolean;
  applyHintSetting: () => void;
  clearTopbarHideTimer: () => void;
  setTopbarPeek: (open: boolean) => void;
  applyTopbarAutoHide: (triggerResize?: boolean) => void;
  applyActiveBoardTint: () => void;
  onTopbarLayoutChanged: () => void;
  applyTheme: (theme: CanvasTheme) => void;
  applyBoardBg: (bg: BoardBackgroundStyle) => void;
  openAboutModal: (isFirstLaunch?: boolean) => void;
  setPeekOpen: (open: boolean) => void;
  switchModeTab: (target: MainModeTab) => void;
  toggleDrawer: (which: DrawerKind) => void;
  defaultWidgetColorTag: (kind: StatWidgetKind) => string;
  applyWidgetColorVars: (el: HTMLElement, w: BoardStatWidget) => void;
  bringCardToFront: (cardId: string, spotlight?: boolean) => void;
  getCardZoom: () => number;
  positionWorldCard: (el: HTMLElement, sx: number, sy: number, z: number, useGpuOnly?: boolean) => void;
  syncStepCardThemesAndBranches: (dragOverride?: DragOverrideInfo, skipThemeApply?: boolean) => void;
  syncWorldAnchoredCards: (isInteractive?: boolean) => void;
  resolvePenColor: (choice: string) => string;
  setPenUiMode: (mode: BoardDrawMode) => void;
  fitAllToBoard: (announce?: boolean) => void;
  tidyBoardLayout: () => Promise<void>;
  getSafeViewportInsets: () => SafeViewportInsets;
  findFreeWorldPos: (
    preferred: { x: number; y: number; wPx?: number; hPx?: number },
    opts?: {
      mode?: "default" | "child_right";
      parentId?: string;
      excludeId?: string;
      extraOccupiedPx?: ScreenRect[];
      gapPx?: number;
    },
  ) => { x: number; y: number; rectPx: ScreenRect };
  markLatestBoardCard: (
    kind: "block" | "step",
    id: string,
    opts?: { autoPan?: boolean; forceCenter?: boolean },
  ) => void;
  focusLatestBoardCard: (announce?: boolean) => void;
  nudgeStepCardPostLayout: (stepId: string) => void;
  refreshLatestButtonState: () => void;
  pushGraphParamsToCanvas: () => void;
  ensureParamAnimLoop: () => void;
  detectCurveParameters: () => Promise<void>;
  renderCurvesList: () => void;
  plotExpressionInGraph: (expr: string, replaceAll?: boolean) => Promise<void>;
  openProglinInGraph: (rawExpr: string, payload?: ProglinGraphPayload | null) => Promise<void>;
  openPiecewiseInGraph: (rawExpr: string, payload?: PiecewiseGraphPayload | null) => Promise<void>;
  closeOverlay: () => void;
  findOverlappingBoardCard: (
    clientX: number,
    clientY: number,
    excludeId: string,
    draggedRect?: { left: number; top: number; right: number; bottom: number },
  ) => HTMLElement | null;
  findOverlappingSubterm: (
    clientX: number,
    clientY: number,
  ) => { cardId: string; path: string; label: string; el: HTMLElement } | null;
  clearMergeHighlights: () => void;
  setMergeHighlight: (card: HTMLElement | null, badgeText?: string) => void;
  openInlineCardTitleEditor: (block: MathBlock, anchorRect: DOMRect) => void;
  openInlineNoteEditor: (existing: MathBlock | null, worldX: number, worldY: number, anchorRect?: DOMRect) => void;
  openInlineCardEditor: (block: MathBlock, anchorRect: DOMRect) => void;
  openInlineAtomEditor: (block: MathBlock, atomPath: string, currentPlain: string, anchorRect: DOMRect) => void;
  openQuickOperandPrompt: (
    targetBlockId: string,
    op: "add" | "sub" | "mul" | "div" | "pow",
    sym: string,
    clientX: number,
    clientY: number,
  ) => void;
  isEquationLikeBlock: (blockId: string) => boolean;
  showMergeOperatorPicker: (sourceId: string, targetId: string, clientX: number, clientY: number) => void;
  openCardContextMenu: (block: MathBlock, clientX: number, clientY: number) => Promise<void>;
  performClearAllBoard: () => Promise<void>;
  syncStepFullscreenBackdrop: () => void;
  renderUnitVisualMarkup: (expr: string, uvis: UnitVisualDto) => string;
  cancelConnectMode: () => void;
  addCustomBoardLink: (
    fromKind: BoardNodeKind,
    fromId: string,
    toKind: BoardNodeKind,
    toId: string,
    announce?: boolean,
  ) => boolean;
  startConnectMode: (kind: BoardNodeKind, id: string, label: string) => void;
  openNeonColorPopover: (
    anchorEl: HTMLElement,
    currentTag: string | null | undefined,
    onPick: (tag: string | null) => void,
  ) => void;
  detachAnswerCardLink: (ansBlock: MathBlock) => Promise<void>;
  renderFloatingSteps: () => void;
  applyCardCustomColorVars: (card: HTMLElement, colorTag?: string | null) => void;
  renderBoard: (snap: BoardSnapshot) => void;
  openSaveLoadModal: () => Promise<void>;
  placeFormulaOnBoard: (expr: string) => Promise<void>;
  openQuickPastePopover: (dropWorldX?: number, dropWorldY?: number) => void;
  syncComposerFromFields: () => void;
  loadBlockIntoComposerForEdit: (block: MathBlock) => void;
  loadPastedDraftIntoComposer: (raw: string) => boolean;
  closeComposerAbcPanel: () => void;
  syncBoardWidgetsDom: () => void;
  spawnStatWidget: (
    kind: StatWidgetKind,
    worldX?: number,
    worldY?: number,
    silent?: boolean,
    savedMeta?: { id?: string; colorTag?: string | null },
  ) => void;
  scheduleSessionSave: () => void;
  renderSheetBar: () => void;
  hydrateInitialWorkspace: () => Promise<void>;
}

export interface AppContext {
  dom: AppDomRefs;
  state: AppState;
  actions: AppActions;
}

export function createAppContext(root: HTMLElement): AppContext {
  const mf = document.getElementById("math-input") as MathfieldElement | null;
  const dom: AppDomRefs = {
    root,
    mf,
    shellEl: document.querySelector<HTMLElement>(".shell"),
    topbarEl: document.querySelector<HTMLElement>(".topbar"),
    topbarRevealZone: document.getElementById("topbar-reveal-zone"),
    btnTopbarReveal: document.getElementById("btn-topbar-reveal"),
    btnTopbarFold: document.getElementById("btn-topbar-fold"),
    boardSheetBarRef: document.getElementById("board-sheet-bar"),
    boardHintEl: document.getElementById("board-hint"),
    boardToolsDock: document.getElementById("board-tools-dock"),
    btnToolsReveal: document.getElementById("btn-tools-reveal"),
    btnToolsFold: document.getElementById("btn-tools-fold"),
    boardCameraDock: document.getElementById("board-camera-dock"),
    btnCameraReveal: document.getElementById("btn-camera-reveal"),
    btnCameraFold: document.getElementById("btn-camera-fold"),
    keypadSidebar: document.getElementById("keypad-sidebar")!,
    edgeTab: document.getElementById("edge-reveal-tab")!,
    btnAutoHide: document.getElementById("btn-autohide") as HTMLButtonElement,
    drawerCards: document.getElementById("drawer-cards")!,
    drawerCatalog: document.getElementById("drawer-catalog")!,
    drawerStats: document.getElementById("drawer-stats")!,
    btnDrawerCards: document.getElementById("btn-drawer-cards") as HTMLButtonElement,
    btnDrawerCatalog: document.getElementById("btn-drawer-catalog") as HTMLButtonElement,
    btnDrawerStats: document.getElementById("btn-drawer-stats") as HTMLButtonElement,
    stage: document.getElementById("canvas-stage")!,
    graphStage: document.getElementById("graph-stage")!,
    spatialLayer: document.getElementById("spatial-board-layer")!,
    worldStage:
      document.getElementById("board-world-stage") ??
      document.getElementById("spatial-board-layer")!,
    hudEl: document.getElementById("geo-hud")!,
    btnTheme: document.getElementById("btn-theme") as HTMLButtonElement,
    btnBoardBg: document.getElementById("btn-board-bg") as HTMLButtonElement,
    cardsDrawerList: document.getElementById("cards-drawer-list")!,
    boardErrEl: document.getElementById("board-error")!,
    btnUndo: document.getElementById("btn-undo") as HTMLButtonElement,
    btnRedo: document.getElementById("btn-redo") as HTMLButtonElement,
    sheetBarEl: document.getElementById("board-sheet-bar"),
  };

  const savedTheme = localStorage.getItem("mathra-theme") as CanvasTheme | null;
  const prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
  const initialTheme: CanvasTheme = savedTheme ?? (prefersDark ? "dark" : "light");

  const rawSavedBg = localStorage.getItem("mathra-board-bg") as BoardBackgroundStyle | null;
  const initialBg: BoardBackgroundStyle =
    rawSavedBg && BOARD_BG_ORDER.includes(rawSavedBg)
      ? rawSavedBg
      : "orbital";

  const initialAutoHide =
    localStorage.getItem("mathra-autohide") !== null
      ? localStorage.getItem("mathra-autohide") === "1"
      : true;

  const initialAngle: AngleUnit =
    localStorage.getItem("mathra-angle-unit") === "deg" ? "deg" : "rad";

  const state: AppState = {
    activeMainTab: "board",
    practiceSectorRef: null,
    practiceSmartPinActive: false,
    isAutoHide: initialAutoHide,
    graphInitialized: false,
    latestSnapshot: null,
    floatingSteps: [],
    boardWidgets: [],
    customBoardLinks: [],
    boardCardElMap: new Map<string, HTMLElement>(),
    stepCardElMap: new Map<string, HTMLElement>(),
    cardDimCache: new CardDimensionCache(),
    canvas: undefined as unknown as MathraCanvas3Layer,
    graphCanvas: undefined as unknown as MathraCanvas3Layer,
    pendingConnectSource: null,
    connectBannerEl: null,
    topCardZ: 20,
    cardZMap: new Map<string, number>(),
    currentTheme: initialTheme,
    boardBg: initialBg,
    backdropSeed: loadBackdropSeed(COSMIC_DEFAULT_WORLD_SEED),
    activePenTool: "pen",
    activePenColorChoice: "auto",
    cleanSsMode: false,
    appFullscreen: false,
    curves: [
      { id: "c1", expression: "x^2 - 2", color: CURVE_PALETTE[0], visible: true },
      { id: "c2", expression: "1 / x", color: CURVE_PALETTE[1], visible: true },
    ],
    activeOverlay: null,
    activeInlineMathField: null,
    activeComposerField: mf,
    stepFsBackdrop: null,
    stepFontScale: loadStepFontScale(),
    branchCutBtnMap: new Map<string, HTMLButtonElement>(),
    prevCardShapeMap: new Map<string, CardVisualShape>(),
    currentAngleUnit: initialAngle,
    workspaceSheets: [],
    activeSheetId: "",
    sessionSaveTimer: null,
    sessionHydrated: false,
    sheetSwitchBusy: false,
    latestCardId: null,
    latestCardKind: null,
  };

  const hideVirtualKeyboard = () => {
    if (window.mathVirtualKeyboard?.visible) {
      window.mathVirtualKeyboard.hide();
    }
    const active = document.activeElement as HTMLElement | null;
    if (active && (active.tagName === "MATH-FIELD" || active.tagName === "INPUT" || active.tagName === "TEXTAREA")) {
      active.blur?.();
    }
  };

  const isNarrowScreen = () => window.innerWidth <= 720;

  const applyHintSetting = () => {
    if (dom.boardHintEl) {
      dom.boardHintEl.classList.toggle("is-hidden-hint", !getAppSettings().showHints);
    }
    document.documentElement.setAttribute("data-hints", getAppSettings().showHints ? "on" : "off");
  };

  const defaultWidgetColorTag = (kind: StatWidgetKind): string => {
    if (kind === "plane2d" || kind === "radix") return "emerald";
    if (kind === "units") return "amber";
    if (kind === "solid3d" || kind === "vector2d") return "cyan";
    return "violet";
  };

  const applyWidgetColorVars = (el: HTMLElement, w: BoardStatWidget) => {
    const tag = w.colorTag ?? defaultWidgetColorTag(w.kind);
    const acc = computeMethodCardAccent(tag, state.currentTheme);
    el.style.setProperty?.("--widget-neon-border", acc.border);
    el.style.setProperty?.("--widget-neon-glow", acc.shadow);
    el.style.setProperty?.("--widget-neon-head", acc.headerTint);
    el.style.setProperty?.("--widget-neon-title", acc.titleColor);
    const dot = el.querySelector<HTMLElement>("[data-w-color] .w-color-dot");
    if (dot) dot.style.background = acc.beamColor;
  };

  const bringCardToFront = (cardId: string, spotlight = false) => {
    state.topCardZ += 1;
    state.cardZMap.set(cardId, state.topCardZ);
    const el =
      dom.spatialLayer.querySelector<HTMLElement>(`.board-card[data-id="${CSS.escape(cardId)}"]`) ??
      document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(cardId)}"]`) ??
      document.querySelector<HTMLElement>(`.board-widget-card[data-widget-id="${CSS.escape(cardId)}"]`);
    if (el && !el.classList.contains("is-fullscreen")) {
      el.style.zIndex = String(state.topCardZ);
      if (spotlight) {
        el.classList.remove("card-spotlight");
        void el.offsetWidth;
        el.classList.add("card-spotlight");
        window.setTimeout(() => el.classList.remove("card-spotlight"), 900);
      }
    }
  };

  const getCardZoom = () => (state.canvas ? clamp(state.canvas.getZoomFactor(), 0.35, 2.2) : 1);

  const positionWorldCard = (
    el: HTMLElement,
    sx: number,
    sy: number,
    z: number,
    _useGpuOnly = false,
  ) => {
    const s = el.style as CSSStyleDeclaration & { zoom?: string };
    if (el.classList.contains("is-vector-zoom")) {
      el.classList.remove("is-vector-zoom");
    }
    if (s.zoom) s.zoom = "";
    if (el.style.left !== "0px") el.style.left = "0px";
    if (el.style.top !== "0px") el.style.top = "0px";
    if (dom.worldStage !== dom.spatialLayer && state.canvas) {
      const local = screenToWorldStageLocal(state.canvas.getCameraState(), sx, sy);
      el.style.transform = `translate3d(${local.x.toFixed(2)}px, ${local.y.toFixed(2)}px, 0)`;
      return;
    }
    el.style.transform = `translate3d(${Math.round(sx)}px, ${Math.round(sy)}px, 0) scale(${z.toFixed(4)})`;
  };

  const applyCardCustomColorVars = (card: HTMLElement, colorTag?: string | null) => {
    const cs = computeCardColorStyle(colorTag, state.currentTheme, getAppSettings().smoothLighting);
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

  const closeOverlay = () => {
    if (state.activeOverlay) {
      state.activeOverlay.remove();
      state.activeOverlay = null;
    }
    state.activeInlineMathField = null;
  };

  const noop = () => {};
  const noopAsync = async () => {};

  const actions: AppActions = {
    hideVirtualKeyboard,
    isNarrowScreen,
    applyHintSetting,
    clearTopbarHideTimer: noop,
    setTopbarPeek: noop,
    applyTopbarAutoHide: noop,
    applyActiveBoardTint: noop,
    onTopbarLayoutChanged: noop,
    applyTheme: noop,
    applyBoardBg: noop,
    openAboutModal: noop,
    setPeekOpen: noop,
    switchModeTab: noop,
    toggleDrawer: noop,
    defaultWidgetColorTag,
    applyWidgetColorVars,
    bringCardToFront,
    getCardZoom,
    positionWorldCard,
    syncStepCardThemesAndBranches: noop,
    syncWorldAnchoredCards: noop,
    resolvePenColor: () => "#0284c7",
    setPenUiMode: noop,
    fitAllToBoard: noop,
    tidyBoardLayout: noopAsync,
    getSafeViewportInsets: () => ({ top: 64, right: 24, bottom: 72, left: 24 }),
    findFreeWorldPos: (preferred) => ({
      x: preferred.x,
      y: preferred.y,
      rectPx: { x: preferred.x * 56, y: -preferred.y * 56, w: preferred.wPx ?? 240, h: preferred.hPx ?? 120 },
    }),
    markLatestBoardCard: noop,
    focusLatestBoardCard: noop,
    nudgeStepCardPostLayout: noop,
    refreshLatestButtonState: noop,
    pushGraphParamsToCanvas: noop,
    ensureParamAnimLoop: noop,
    detectCurveParameters: noopAsync,
    renderCurvesList: noop,
    plotExpressionInGraph: noopAsync,
    openProglinInGraph: noopAsync,
    openPiecewiseInGraph: noopAsync,
    closeOverlay,
    findOverlappingBoardCard: () => null,
    findOverlappingSubterm: () => null,
    clearMergeHighlights: noop,
    setMergeHighlight: noop,
    openInlineCardTitleEditor: noop,
    openInlineNoteEditor: noop,
    openInlineCardEditor: noop,
    openInlineAtomEditor: noop,
    openQuickOperandPrompt: noop,
    isEquationLikeBlock: () => false,
    showMergeOperatorPicker: noop,
    openCardContextMenu: noopAsync,
    performClearAllBoard: noopAsync,
    syncStepFullscreenBackdrop: noop,
    renderUnitVisualMarkup: () => "",
    cancelConnectMode: noop,
    addCustomBoardLink: () => false,
    startConnectMode: noop,
    openNeonColorPopover: noop,
    detachAnswerCardLink: noopAsync,
    renderFloatingSteps: noop,
    applyCardCustomColorVars,
    renderBoard: noop,
    openSaveLoadModal: noopAsync,
    placeFormulaOnBoard: noopAsync,
    openQuickPastePopover: noop,
    syncComposerFromFields: noop,
    loadBlockIntoComposerForEdit: noop,
    loadPastedDraftIntoComposer: () => false,
    closeComposerAbcPanel: noop,
    syncBoardWidgetsDom: noop,
    spawnStatWidget: noop,
    scheduleSessionSave: noop,
    renderSheetBar: noop,
    hydrateInitialWorkspace: noopAsync,
  };

  return { dom, state, actions };
}
