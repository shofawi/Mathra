// Sektor Latihan: tata letak orbital berbasis massRank, bioma planet prosedural, kamera 2-layer pan/zoom asimetris, probe dinamis, remnant permanen, dan jembatan Papan.
import {
  buildCosmicSvgOverlay,
  drawCosmicCanvasFixed,
  isRectOutsideViewport,
} from "./cosmicBackdrop";
import {
  buildPlanetVisualTraits,
  createSectorBiomeAllocator,
  getRemnantBadgeLabel,
  isStarVisualType,
  renderDestructionBurstMarkup,
  renderOrbitingMoonsHtml,
  renderProceduralCosmicNodeSvg,
  renderRemnantCosmicNodeSvg,
  type CosmicVisualType,
  type PlanetVisualTraits,
} from "./practiceBiomes";
import {
  computeWeakTopics,
  hasRecordedMasteryHistory,
  loadMasteryStore,
  recordTopicOutcome,
  resetMasteryStore,
  saveMasteryStore,
  selectRemedialTopicIds,
  type PracticeMasteryStore,
  type StorageLike,
} from "./practiceMastery";
import {
  MAX_GENERATOR_SAFE_SEED,
  evaluateGeneratedAnswer,
  generateQuestion,
  listGeneratorTopics,
  type AnswerEvaluation,
  type CanonicalAnswer,
  type GeneratedQuestion,
  type GeneratorDifficulty,
  type GeneratorQuestionMode,
  type GeneratorTopicInfo,
} from "../bridge";
import { clamp, escapeHtml, renderKatexHtml, showToast } from "./domUtils";

export type { CosmicVisualType, PlanetVisualTraits } from "./practiceBiomes";

export type NodeStatus = "idle" | "active" | "cleared" | "collapsed";
export type SectorDifficultyFilter = "mixed" | GeneratorDifficulty;
export type SectorNodeCount = 4 | 6 | 8 | 12 | 16;
export type SectorFormation = "orbital" | "circumbinary" | "dual_hub" | "grid";

export interface SectorConfig {
  topicIds: string[]; // kosong berarti campur seluruh topik aktif
  difficulty: SectorDifficultyFilter;
  nodeCount: SectorNodeCount;
  defaultMode: GeneratorQuestionMode;
}

export interface CosmicArchetypeStyle {
  visualType: CosmicVisualType;
  variantLabel: string;
  massRank: number;
  primary: string;
  secondary: string;
  glow: string;
  ringColor: string;
}

export interface CosmicNode {
  id: string;
  topicId: string;
  topicTitle: string;
  shortTitle: string;
  level: string;
  difficulty: GeneratorDifficulty;
  visualType: CosmicVisualType;
  massRank: number;
  ringIndex: number; // 0 = pusat/hub, 1..3 = cincin orbit
  hubIndex: 0 | 1; // 0 = pusat utama / Hub A, 1 = Hub B pada dual_hub
  x: number; // persentase posisi dalam world (14..86 di mode standar)
  y: number; // persentase posisi dalam world (20..78 di mode standar)
  wx: number; // koordinat piksel dalam .sector-world
  wy: number;
  scale: number; // 0.88..1.12
  ringTiltDeg: number; // -25..25
  floatDelaySec: number; // 0..4.2
  nodeSeed: number;
  questionSeed: number; // 1..=900_000_000_000_000
  traits: PlanetVisualTraits;
  shields: number; // 0..3 per planet
  status: NodeStatus;
}

export interface SectorLayoutResult {
  formation: SectorFormation;
  worldW: number;
  worldH: number;
  isPortrait: boolean;
  nodes: CosmicNode[];
  orbitSvg: string;
}

export interface BubblePlacement {
  mode: "floating" | "sheet";
  left: number;
  top: number;
  arrowSide: "left" | "right" | "top" | "bottom" | "none";
  arrowOffset: number;
}

export interface FocusCameraTransform {
  tx: number;
  ty: number;
  scale: number;
  isPortrait: boolean;
}

export interface PracticeSectorCallbacks {
  onOpenInBoard: (boardExpression: string, question: GeneratedQuestion) => Promise<void> | void;
  isDarkTheme: () => boolean;
  isLiteMode?: () => boolean;
  onSmartPinChange?: (pinned: boolean) => void;
}

export interface PracticeSectorController {
  onActivated: () => void;
  onDeactivated: () => void;
  redrawBackdrop: () => void;
  onLiteModeChanged: () => void;
  closeTransientOverlays: () => void;
}

export interface OrbitFailureState {
  brokenHubRings: Array<0 | 1>;
  brokenBridge: boolean;
  brokenBinaryCoupler: boolean;
}

export interface ProbeDockTarget {
  x: number;
  y: number;
  faceAngleDeg: number;
}

export const SAFE_X_MIN = 14;
export const SAFE_X_MAX = 86;
export const SAFE_Y_MIN = 20;
export const SAFE_Y_MAX = 78;
export const MAX_PLANET_SHIELDS = 3;
export const POINTER_DRAG_THRESHOLD = 8;
export const DUAL_HUB_FORBIDDEN_HALF_CONE_DEG = 26;
export const PRACTICE_MATH_SCALE_KEY = "mathra.practice.mathScale.v1";
export const PRACTICE_MATH_SCALE_STEPS = [1, 1.25, 1.45] as const;
export type PracticeMathScale = (typeof PRACTICE_MATH_SCALE_STEPS)[number];

export type PracticeEscapeAction =
  | "close_inspect"
  | "close_config"
  | "close_keypad"
  | "exit_focus"
  | "none";

function getMathScaleStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Abaikan jika storage diblokir.
  }
  return null;
}

export function sanitizePracticeMathScale(raw: unknown): PracticeMathScale {
  const num = typeof raw === "number" ? raw : typeof raw === "string" ? Number(raw.trim()) : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) return 1;
  let closest: PracticeMathScale = PRACTICE_MATH_SCALE_STEPS[0];
  let bestDiff = Math.abs(num - closest);
  for (const step of PRACTICE_MATH_SCALE_STEPS) {
    const diff = Math.abs(num - step);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = step;
    }
  }
  return closest;
}

export function stepPracticeMathScale(
  current: PracticeMathScale,
  direction: -1 | 1,
): PracticeMathScale {
  const idx = PRACTICE_MATH_SCALE_STEPS.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx = clamp(safeIdx + direction, 0, PRACTICE_MATH_SCALE_STEPS.length - 1);
  return PRACTICE_MATH_SCALE_STEPS[nextIdx];
}

export function cyclePracticeMathScale(current: PracticeMathScale): PracticeMathScale {
  const idx = PRACTICE_MATH_SCALE_STEPS.indexOf(current);
  const nextIdx = idx === -1 ? 0 : (idx + 1) % PRACTICE_MATH_SCALE_STEPS.length;
  return PRACTICE_MATH_SCALE_STEPS[nextIdx];
}

export function loadPracticeMathScale(storage: StorageLike | null = getMathScaleStorage()): PracticeMathScale {
  if (!storage) return 1;
  try {
    const raw = storage.getItem(PRACTICE_MATH_SCALE_KEY);
    if (raw === null) return 1;
    return sanitizePracticeMathScale(raw);
  } catch {
    return 1;
  }
}

export function savePracticeMathScale(
  scale: PracticeMathScale,
  storage: StorageLike | null = getMathScaleStorage(),
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PRACTICE_MATH_SCALE_KEY, String(sanitizePracticeMathScale(scale)));
    return true;
  } catch {
    return false;
  }
}

// Urutan prioritas tombol Esc: tutup Quick Inspect dulu sebelum keluar dari Focus Zoom.
export function resolvePracticeEscapeAction(state: {
  isInspectOpen: boolean;
  isConfigOpen: boolean;
  isKeypadOpen: boolean;
  hasActiveNode: boolean;
}): PracticeEscapeAction {
  if (state.isInspectOpen) return "close_inspect";
  if (state.isConfigOpen) return "close_config";
  if (state.isKeypadOpen) return "close_keypad";
  if (state.hasActiveNode) return "exit_focus";
  return "none";
}

export function getDualHubFacingAngleRad(hubIndex: 0 | 1, isPortrait: boolean): number {
  if (isPortrait) {
    return hubIndex === 0 ? Math.PI / 2 : -Math.PI / 2;
  }
  return hubIndex === 0 ? 0 : Math.PI;
}

export function isInsideDualHubForbiddenCone(
  angleRad: number,
  hubIndex: 0 | 1,
  isPortrait: boolean,
  halfConeDeg = 25,
): boolean {
  const facing = getDualHubFacingAngleRad(hubIndex, isPortrait);
  let diff = (angleRad - facing) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return Math.abs(diff) < (halfConeDeg * Math.PI) / 180;
}

export function buildRemedialSectorConfig(
  baseConfig: SectorConfig,
  store: PracticeMasteryStore,
  catalog: GeneratorTopicInfo[] = DEFAULT_GENERATOR_TOPICS,
  priorityTopicIds: string[] = [],
): { config: SectorConfig; topicIds: string[] } | null {
  const allowedIds = catalog.map((t) => t.topic_id);
  const weakTopicIds = selectRemedialTopicIds(store, allowedIds, priorityTopicIds, 4);
  if (weakTopicIds.length === 0) return null;
  return {
    topicIds: weakTopicIds,
    config: {
      ...baseConfig,
      topicIds: weakTopicIds,
    },
  };
}

export const DEFAULT_GENERATOR_TOPICS: GeneratorTopicInfo[] = [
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
  { topic_id: "pertidaksamaan", title: "Pertidaksamaan & Selang", level: "sma" },
  { topic_id: "limit_dasar", title: "Limit Fungsi Dasar", level: "sma" },
  { topic_id: "barisan_deret", title: "Barisan & Deret", level: "sma" },
  { topic_id: "trigonometri_dasar", title: "Trigonometri Dasar", level: "sma" },
  { topic_id: "fungsi_komposisi_invers", title: "Komposisi & Invers Fungsi", level: "sma" },
  { topic_id: "aljabar_hots", title: "Aljabar Bersyarat & HOTS", level: "sma" },
  { topic_id: "hitung_cepat_tiu", title: "Hitung Cepat TIU & UTBK", level: "sma" },
  { topic_id: "matriks_invers_eigen", title: "Invers Matriks & Nilai Eigen", level: "kuliah" },
  { topic_id: "biner_bitwise", title: "Konversi Biner & Bitwise", level: "kuliah" },
];

export const DEFAULT_WAVE1_TOPICS: GeneratorTopicInfo[] = DEFAULT_GENERATOR_TOPICS;

const SHORT_TITLES: Record<string, string> = {
  kabataku: "Kabataku",
  pecahan: "Pecahan",
  linear: "Linear 1 Var",
  kuadrat: "Kuadrat",
  spldv: "SPLDV",
  statistika_dasar: "Statistika",
  eksponen_log: "Eksponen & Log",
  turunan_dasar: "Turunan",
  integral_dasar: "Integral",
  matriks_det: "Matriks Det",
  kombinatorika: "Kombinatorika",
  pertidaksamaan: "Pertidaksamaan",
  limit_dasar: "Limit Dasar",
  barisan_deret: "Barisan & Deret",
  trigonometri_dasar: "Trigonometri",
  fungsi_komposisi_invers: "Komposisi & Invers",
  aljabar_hots: "Aljabar HOTS",
  hitung_cepat_tiu: "Hitung Cepat TIU",
  matriks_invers_eigen: "Invers & Eigen",
  biner_bitwise: "Biner & Bitwise",
};

const ARCHETYPE_BY_TOPIC: Record<string, CosmicArchetypeStyle> = {
  kabataku: {
    visualType: "rocky_planet",
    variantLabel: "Planet Batu",
    massRank: 10,
    primary: "#34d399",
    secondary: "#0f766e",
    glow: "rgba(45, 212, 191, 0.42)",
    ringColor: "#5eead4",
  },
  pecahan: {
    visualType: "rocky_planet",
    variantLabel: "Planet Batu",
    massRank: 10,
    primary: "#60a5fa",
    secondary: "#1e40af",
    glow: "rgba(96, 165, 250, 0.42)",
    ringColor: "#93c5fd",
  },
  linear: {
    visualType: "gas_planet",
    variantLabel: "Planet Gas",
    massRank: 30,
    primary: "#facc15",
    secondary: "#a16207",
    glow: "rgba(250, 204, 21, 0.38)",
    ringColor: "#fde68a",
  },
  kuadrat: {
    visualType: "gas_planet",
    variantLabel: "Planet Gas",
    massRank: 30,
    primary: "#fb923c",
    secondary: "#9a3412",
    glow: "rgba(251, 146, 60, 0.44)",
    ringColor: "#fdba74",
  },
  spldv: {
    visualType: "gas_planet",
    variantLabel: "Planet Gas",
    massRank: 30,
    primary: "#a78bfa",
    secondary: "#4c1d95",
    glow: "rgba(167, 139, 250, 0.42)",
    ringColor: "#ddd6fe",
  },
  eksponen_log: {
    visualType: "black_hole",
    variantLabel: "Black Hole",
    massRank: 100,
    primary: "#c084fc",
    secondary: "#f59e0b",
    glow: "rgba(192, 132, 252, 0.48)",
    ringColor: "#e879f9",
  },
  turunan_dasar: {
    visualType: "black_hole",
    variantLabel: "Black Hole",
    massRank: 100,
    primary: "#fbbf24",
    secondary: "#ea580c",
    glow: "rgba(251, 191, 36, 0.48)",
    ringColor: "#fdba74",
  },
  biner_bitwise: {
    visualType: "ai_planet",
    variantLabel: "Planet AI",
    massRank: 30,
    primary: "#38bdf8",
    secondary: "#0369a1",
    glow: "rgba(56, 189, 248, 0.52)",
    ringColor: "#7dd3fc",
  },
  integral_dasar: {
    visualType: "blue_giant",
    variantLabel: "Bintang Raksasa Biru",
    massRank: 80,
    primary: "#60a5fa",
    secondary: "#2563eb",
    glow: "rgba(96, 165, 250, 0.52)",
    ringColor: "#bae6fd",
  },
  matriks_det: {
    visualType: "yellow_pulsar",
    variantLabel: "Bintang Pulsar",
    massRank: 65,
    primary: "#facc15",
    secondary: "#d97706",
    glow: "rgba(250, 204, 21, 0.5)",
    ringColor: "#fef08a",
  },
  kombinatorika: {
    visualType: "red_dwarf",
    variantLabel: "Bintang Kerdil Merah",
    massRank: 50,
    primary: "#f87171",
    secondary: "#dc2626",
    glow: "rgba(248, 113, 113, 0.46)",
    ringColor: "#fca5a5",
  },
  statistika_dasar: {
    visualType: "asteroid_cluster",
    variantLabel: "Gugus Asteroid",
    massRank: 10,
    primary: "#94a3b8",
    secondary: "#475569",
    glow: "rgba(148, 163, 184, 0.34)",
    ringColor: "#cbd5e1",
  },
  pertidaksamaan: {
    visualType: "gas_planet",
    variantLabel: "Planet Gas",
    massRank: 30,
    primary: "#f472b6",
    secondary: "#9d174d",
    glow: "rgba(244, 114, 182, 0.42)",
    ringColor: "#fbcfe8",
  },
  limit_dasar: {
    visualType: "blue_giant",
    variantLabel: "Bintang Raksasa Biru",
    massRank: 80,
    primary: "#38bdf8",
    secondary: "#0284c7",
    glow: "rgba(56, 189, 248, 0.5)",
    ringColor: "#bae6fd",
  },
  barisan_deret: {
    visualType: "asteroid_cluster",
    variantLabel: "Gugus Asteroid",
    massRank: 10,
    primary: "#f59e0b",
    secondary: "#92400e",
    glow: "rgba(245, 158, 11, 0.36)",
    ringColor: "#fde68a",
  },
  trigonometri_dasar: {
    visualType: "red_dwarf",
    variantLabel: "Bintang Kerdil Merah",
    massRank: 50,
    primary: "#fb7185",
    secondary: "#be123c",
    glow: "rgba(251, 113, 133, 0.46)",
    ringColor: "#fecdd3",
  },
  fungsi_komposisi_invers: {
    visualType: "ai_planet",
    variantLabel: "Planet AI",
    massRank: 30,
    primary: "#2dd4bf",
    secondary: "#0f766e",
    glow: "rgba(45, 212, 191, 0.46)",
    ringColor: "#99f6e4",
  },
  matriks_invers_eigen: {
    visualType: "yellow_pulsar",
    variantLabel: "Bintang Pulsar",
    massRank: 65,
    primary: "#fde047",
    secondary: "#ca8a04",
    glow: "rgba(253, 224, 71, 0.5)",
    ringColor: "#fef9c3",
  },
  aljabar_hots: {
    visualType: "ai_planet",
    variantLabel: "Planet AI",
    massRank: 30,
    primary: "#818cf8",
    secondary: "#3730a3",
    glow: "rgba(129, 140, 248, 0.48)",
    ringColor: "#c7d2fe",
  },
  hitung_cepat_tiu: {
    visualType: "rocky_planet",
    variantLabel: "Planet Batu",
    massRank: 10,
    primary: "#fbbf24",
    secondary: "#b45309",
    glow: "rgba(251, 191, 36, 0.44)",
    ringColor: "#fde68a",
  },
};

// Urutan cincin semantik: 1 = Dalam (Bintang), 2 = Tengah (Planet), 3 = Luar (Gugus Asteroid).
export function getOrbitalRingTier(visualType: CosmicVisualType): 1 | 2 | 3 {
  if (isStarVisualType(visualType) || visualType === "black_hole") return 1;
  if (visualType === "asteroid_cluster") return 3;
  return 2;
}

export function getTopicArchetype(topicId: string): CosmicArchetypeStyle {
  return ARCHETYPE_BY_TOPIC[topicId] ?? ARCHETYPE_BY_TOPIC.kabataku;
}

export function getTopicMassRank(topicId: string): number {
  return getTopicArchetype(topicId).massRank;
}

export function difficultyLabelId(diff: GeneratorDifficulty): string {
  switch (diff) {
    case "easy":
      return "Mudah";
    case "medium":
      return "Sedang";
    case "hard":
      return "Sulit";
  }
}

export function levelLabelId(level: string): string {
  switch (level.toLowerCase()) {
    case "sd":
      return "SD";
    case "smp":
      return "SMP";
    case "sma":
      return "SMA";
    case "kuliah":
      return "Kuliah";
    default:
      return level.toUpperCase();
  }
}

export function getExactInputPlaceholder(canonical: CanonicalAnswer): string {
  switch (canonical.kind) {
    case "scalar": {
      if (
        canonical.value &&
        typeof canonical.value === "object" &&
        "Matrix" in (canonical.value as Record<string, unknown>)
      ) {
        return "Contoh: [[1, -2], [0, 1]]";
      }
      return "Contoh: 14 atau 3/4";
    }
    case "sorted_set":
      return "Contoh: {2, 3} atau 2, 3";
    case "tuple":
      return "Contoh: (2, 1)";
    case "symbolic":
      return "Contoh: 6x - 5";
    case "radix_text": {
      const base = canonical.value.base;
      if (base === 2) return "Contoh: 0b1010";
      if (base === 16) return "Contoh: 0x2A";
      if (base === 8) return "Contoh: 0o52";
      return "Contoh: 42";
    }
    case "interval_text":
      return "Contoh: x <= 4 atau -2 < x <= 5";
  }
}

// Selektor formasi otomatis berbasis hierarki massRank (mendukung Black Hole, Bintang, dan Planet sebagai pusat).
export function selectSectorFormation(massRanks: number[], totalCount = massRanks.length): SectorFormation {
  if (massRanks.length < 2 || totalCount < 2) return "grid";
  const sorted = [...massRanks].sort((a, b) => b - a);
  const m1 = sorted[0];
  const m2 = sorted[1];
  const m3 = sorted[2] ?? 0;

  // Pusat tunggal dominan: Black Hole (100), Bintang (80/65/50) terberat tunggal, atau Planet Gas/AI (30) di atas 10.
  if (m1 > m2 && (m1 >= 50 || (m1 === 30 && m2 === 10))) {
    return "orbital";
  }
  // Dua pusat setara (atau dua bintang berat yang jelas lebih masif dari urutan ketiga): Circumbinary / Dual-Hub.
  if (m1 >= 30 && m1 === m2 && (sorted.length === 2 || m2 > m3)) {
    return totalCount >= 9 ? "dual_hub" : "circumbinary";
  }
  return "grid";
}

// Maksimal 2 elemen <path> komposit (stroke-linecap="round", segmen M x,y h 0.01) untuk sabuk asteroid dekoratif.
export function buildCompositeAsteroidBeltPaths(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  pebbleCount = 52,
): [string, string] {
  const rng = createSeededPrng(seed ^ 0x6b2f91d3);
  const smallSegs: string[] = [];
  const medSegs: string[] = [];
  const count = Math.max(24, Math.min(64, pebbleCount));

  for (let i = 0; i < count; i++) {
    const baseAngle = (i / count) * Math.PI * 2;
    const angle = baseAngle + (rng() * 2 - 1) * 0.14;
    const radialJitter = 0.94 + rng() * 0.13;
    const px = (cx + Math.cos(angle) * rx * radialJitter).toFixed(1);
    const py = (cy + Math.sin(angle) * ry * radialJitter).toFixed(1);
    const seg = `M ${px},${py} h 0.01`;
    if (i % 3 === 0) {
      medSegs.push(seg);
    } else {
      smallSegs.push(seg);
    }
  }
  return [smallSegs.join(" "), medSegs.join(" ")];
}

export function computeBoundedPan(
  tx: number,
  ty: number,
  scale: number,
  worldW: number,
  worldH: number,
  viewW: number,
  viewH: number,
  topSafePx = 48,
): { tx: number; ty: number } {
  const scaledW = worldW * scale;
  const scaledH = worldH * scale;
  const padX = 48;
  const padTop = Math.max(16, Math.round(topSafePx));
  const padBottom = 24;
  const availH = Math.max(160, viewH - padTop - padBottom);

  let clampedX: number;
  if (scaledW <= viewW) {
    clampedX = Math.round((viewW - scaledW) * 0.5);
  } else {
    clampedX = clamp(tx, viewW - scaledW - padX, padX);
  }

  let clampedY: number;
  if (scaledH <= availH) {
    clampedY = Math.round(padTop + (availH - scaledH) * 0.5);
  } else {
    clampedY = clamp(ty, viewH - scaledH - padBottom, padTop);
  }

  return { tx: Math.round(clampedX), ty: Math.round(clampedY) };
}

export interface OverviewCameraTransform {
  tx: number;
  ty: number;
  scale: number;
  topSafePx: number;
}

export function computeOverviewCameraTransform(
  worldW: number,
  worldH: number,
  viewW: number,
  viewH: number,
  topSafePx?: number,
): OverviewCameraTransform {
  const isPortrait = viewW < viewH;
  const resolvedTopSafe = Math.max(24, Math.round(topSafePx ?? (isPortrait ? 104 : 64)));
  const bottomSafe = 20;
  const sideSafe = 16;
  const availW = Math.max(220, viewW - sideSafe * 2);
  const availH = Math.max(180, viewH - resolvedTopSafe - bottomSafe);
  const scale = Number(clamp(Math.min(availW / worldW, availH / worldH, 1), 0.26, 1).toFixed(4));
  const centered = computeBoundedPan(
    Math.round((viewW - worldW * scale) * 0.5),
    Math.round(resolvedTopSafe + (availH - worldH * scale) * 0.5),
    scale,
    worldW,
    worldH,
    viewW,
    viewH,
    resolvedTopSafe,
  );
  return {
    tx: centered.tx,
    ty: centered.ty,
    scale,
    topSafePx: resolvedTopSafe,
  };
}

export function computeFocusCameraTransform(
  nodeWx: number,
  nodeWy: number,
  viewW: number,
  viewH: number,
): FocusCameraTransform {
  const isPortrait = viewW < viewH;
  const scale = isPortrait ? 1.42 : viewH < 480 ? 1.32 : 1.62;
  const targetScreenX = isPortrait ? viewW * 0.5 : viewW * 0.32;
  const targetScreenY = isPortrait ? Math.max(122, viewH * 0.24) : viewH * 0.5;
  return {
    tx: Math.round(targetScreenX - nodeWx * scale),
    ty: Math.round(targetScreenY - nodeWy * scale),
    scale,
    isPortrait,
  };
}

// Cari node aktif terdekat (abaikan node yang sudah cleared atau collapsed/remnant).
export function findNearestActiveNode(currentNode: CosmicNode, allNodes: CosmicNode[]): CosmicNode | null {
  let best: CosmicNode | null = null;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const n of allNodes) {
    if (n.id === currentNode.id) continue;
    if (n.status !== "idle" && n.status !== "active") continue;
    const d = Math.hypot(n.wx - currentNode.wx, n.wy - currentNode.wy);
    if (d < bestDist) {
      bestDist = d;
      best = n;
    }
  }
  return best;
}

// Shortest-angle accumulation: mencegah rotasi balik 300 derajat saat melewati batas +-180 derajat.
export function normalizeShortestAngle(currentDeg: number, targetDeg: number): number {
  const delta = ((((targetDeg - currentDeg) % 360) + 540) % 360) - 180;
  return Number((currentDeg + delta).toFixed(2));
}

export function computeProbeFlightAngle(
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): number {
  return (Math.atan2(toY - fromY, toX - fromX) * 180) / Math.PI;
}

// Area bawah node tempat kapsul label .cosmic-node-caption berada (terlarang untuk spawn/docking probe).
export function isProbeInBottomLabelZone(
  probeX: number,
  probeY: number,
  nodeWx: number,
  nodeWy: number,
): boolean {
  return Math.abs(probeX - nodeWx) < 62 && probeY > nodeWy + 8 && probeY < nodeWy + 96;
}

// Parkir probe di kiri-atas (atau kanan-atas bila dekat tepi kiri), selalu di atas garis label bawah node.
export function computeProbeDockPosition(
  nodeWx: number,
  nodeWy: number,
  nodeRadius = 46,
  worldW = 1280,
  worldH = 760,
): ProbeDockTarget {
  const standOff = nodeRadius + 28;
  const sideDx = standOff * 0.88;
  const topDy = standOff * 0.52;
  const minMargin = 42;

  const canLeft = nodeWx - sideDx >= minMargin;
  const canRight = nodeWx + sideDx <= worldW - minMargin;
  const preferLeft = canLeft || !canRight;

  const nearTopEdge = nodeWy - topDy < minMargin;
  const horizDx = nearTopEdge ? standOff * 1.04 : sideDx;
  const rawX = preferLeft ? nodeWx - horizDx : nodeWx + horizDx;
  const maxSafeY = Math.max(minMargin, nodeWy - 10);
  const rawY = nearTopEdge ? Math.min(maxSafeY, Math.max(minMargin, nodeWy - 18)) : nodeWy - topDy;

  const x = Math.round(clamp(rawX, minMargin, Math.max(minMargin, worldW - minMargin)));
  const y = Math.round(clamp(rawY, minMargin, Math.max(minMargin, Math.min(worldH - minMargin, maxSafeY))));
  const faceAngleDeg = (Math.atan2(nodeWy - y, nodeWx - x) * 180) / Math.PI;
  return { x, y, faceAngleDeg };
}

// Titik spawn awal probe di sisi kiri-atas / kanan-atas node pusat, memilih kandidat yang bebas dari zona label seluruh node.
export function computeProbeInitialSpawn(
  sectorNodes: CosmicNode[],
  worldW: number,
  worldH: number,
): ProbeDockTarget {
  const anchor = sectorNodes.find((n) => n.ringIndex === 0) ?? sectorNodes[0] ?? null;
  if (!anchor) {
    const x = Math.round(clamp(worldW * 0.24, 48, Math.max(48, worldW - 48)));
    const y = Math.round(clamp(worldH * 0.28, 48, Math.max(48, worldH - 48)));
    const faceAngleDeg = (Math.atan2(worldH * 0.5 - y, worldW * 0.5 - x) * 180) / Math.PI;
    return { x, y, faceAngleDeg };
  }

  const standOff = 60 + 28;
  const minMargin = 44;
  const maxX = Math.max(minMargin, worldW - minMargin);
  const maxY = Math.max(minMargin, worldH - minMargin);
  const rawCandidates = [
    { x: anchor.wx - standOff * 0.88, y: anchor.wy - standOff * 0.52 },
    { x: anchor.wx + standOff * 0.88, y: anchor.wy - standOff * 0.52 },
    { x: anchor.wx - standOff * 1.25, y: anchor.wy - standOff * 0.36 },
    { x: anchor.wx + standOff * 1.25, y: anchor.wy - standOff * 0.36 },
    { x: minMargin + 16, y: Math.max(minMargin, Math.min(anchor.wy - 24, worldH * 0.22)) },
    { x: maxX - 16, y: Math.max(minMargin, Math.min(anchor.wy - 24, worldH * 0.22)) },
  ].map((c) => ({
    x: Math.round(clamp(c.x, minMargin, maxX)),
    y: Math.round(clamp(c.y, minMargin, maxY)),
  }));

  let best = rawCandidates[0];
  let bestScore = -Number.POSITIVE_INFINITY;
  for (const cand of rawCandidates) {
    const hitsLabel = sectorNodes.some((n) => isProbeInBottomLabelZone(cand.x, cand.y, n.wx, n.wy));
    let minNodeDist = Number.POSITIVE_INFINITY;
    for (const n of sectorNodes) {
      const d = Math.hypot(cand.x - n.wx, cand.y - n.wy);
      if (d < minNodeDist) minNodeDist = d;
    }
    const score = (hitsLabel ? -10000 : 0) + minNodeDist;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }

  const faceAngleDeg = (Math.atan2(anchor.wy - best.y, anchor.wx - best.x) * 180) / Math.PI;
  return { x: best.x, y: best.y, faceAngleDeg };
}

// Vektor mundur sejajar sumbu belakang pesawat (berlawanan arah moncong).
export function computeProbeBackwardOffset(
  facingDeg: number,
  distancePx: number,
): { dx: number; dy: number } {
  const rad = (facingDeg * Math.PI) / 180;
  return {
    dx: Number((-Math.cos(rad) * distancePx).toFixed(2)),
    dy: Number((-Math.sin(rad) * distancePx).toFixed(2)),
  };
}

// Keamanan pusat orbit: hitung cincin & jembatan mana yang berubah putus-putus redup saat hub gagal.
export function computeOrbitFailureState(
  formation: SectorFormation,
  allNodes: CosmicNode[],
): OrbitFailureState {
  const brokenHubRings: Array<0 | 1> = [];
  let brokenBridge = false;
  let brokenBinaryCoupler = false;

  if (formation === "orbital") {
    const center = allNodes.find((n) => n.ringIndex === 0);
    if (center?.status === "collapsed") {
      brokenHubRings.push(0);
    }
  } else if (formation === "dual_hub") {
    const hub0 = allNodes.find((n) => n.ringIndex === 0 && n.hubIndex === 0);
    const hub1 = allNodes.find((n) => n.ringIndex === 0 && n.hubIndex === 1);
    if (hub0?.status === "collapsed") {
      brokenHubRings.push(0);
      brokenBridge = true;
    }
    if (hub1?.status === "collapsed") {
      brokenHubRings.push(1);
      brokenBridge = true;
    }
  } else if (formation === "circumbinary") {
    const hubs = allNodes.filter((n) => n.ringIndex === 0);
    const collapsedCount = hubs.filter((h) => h.status === "collapsed").length;
    if (collapsedCount >= 1) {
      brokenBinaryCoupler = true;
    }
    if (hubs.length > 0 && collapsedCount >= hubs.length) {
      brokenHubRings.push(0);
    }
  }

  return { brokenHubRings, brokenBridge, brokenBinaryCoupler };
}

// PRNG deterministik ringan (Mulberry32)
function createSeededPrng(seed: number): () => number {
  let state = (seed >>> 0) || 0x6d2b79f5;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function nextSafeQuestionSeed(rng: () => number): number {
  const hi = Math.floor(rng() * 209_715_199);
  const lo = Math.floor(rng() * 4_194_304);
  const combined = hi * 4_194_304 + lo;
  return (combined % MAX_GENERATOR_SAFE_SEED) + 1;
}

function shuffleInPlace<T>(arr: T[], rng: () => number): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
}

function selectTopicsForSector(
  config: SectorConfig,
  catalog: GeneratorTopicInfo[],
  rng: () => number,
): GeneratorTopicInfo[] {
  const selectedPool =
    config.topicIds.length > 0
      ? catalog.filter((t) => config.topicIds.includes(t.topic_id))
      : catalog;
  const activePool = selectedPool.length > 0 ? selectedPool : catalog;

  const isMixedAll = config.topicIds.length === 0;
  const blackHoleTopics = activePool.filter((t) => getTopicMassRank(t.topic_id) >= 100);
  const starTopics = activePool.filter((t) => {
    const rank = getTopicMassRank(t.topic_id);
    return rank >= 50 && rank < 100;
  });
  const asteroidTopics = activePool.filter(
    (t) => getTopicArchetype(t.topic_id).visualType === "asteroid_cluster",
  );
  const planetTopics = activePool.filter((t) => {
    const arch = getTopicArchetype(t.topic_id);
    return arch.massRank < 50 && arch.visualType !== "asteroid_cluster";
  });

  // Heavy Cap pada sesi besar (>= 9 objek) yang memuat Black Hole + objek non-BH (baik Campur maupun Remedial):
  // jaga proporsi Black Hole (1-2), Bintang (2-3), Planet, dan Gugus Asteroid (1-2) supaya Orbital/Dual-Hub tetap proporsional.
  const nonBhBodies = [...starTopics, ...planetTopics, ...asteroidTopics];
  if (config.nodeCount >= 9 && blackHoleTopics.length > 0 && nonBhBodies.length > 0) {
    const chosen: GeneratorTopicInfo[] = [];
    const shuffledBh = [...blackHoleTopics];
    const shuffledStars = [...starTopics];
    const shuffledPlanets = [...planetTopics];
    const shuffledAsteroids = [...asteroidTopics];
    shuffleInPlace(shuffledBh, rng);
    shuffleInPlace(shuffledStars, rng);
    shuffleInPlace(shuffledPlanets, rng);
    shuffleInPlace(shuffledAsteroids, rng);

    const desiredBh = rng() < 0.5 ? 1 : 2;
    for (let i = 0; i < desiredBh; i++) {
      chosen.push(shuffledBh[i % shuffledBh.length]);
    }

    if (isMixedAll) {
      if (shuffledStars.length > 0) {
        const desiredStars = Math.min(shuffledStars.length, config.nodeCount >= 16 ? 3 : 2);
        for (let i = 0; i < desiredStars && chosen.length < config.nodeCount; i++) {
          chosen.push(shuffledStars[i]);
        }
      }

      if (shuffledAsteroids.length > 0) {
        const desiredAsteroids = config.nodeCount >= 16 ? 2 : 1;
        for (let i = 0; i < desiredAsteroids && chosen.length < config.nodeCount; i++) {
          chosen.push(shuffledAsteroids[i % shuffledAsteroids.length]);
        }
      }
    }

    const fillerPool = isMixedAll && shuffledPlanets.length > 0 ? shuffledPlanets : nonBhBodies;
    const shuffledFiller = [...fillerPool];
    shuffleInPlace(shuffledFiller, rng);
    const remaining = config.nodeCount - chosen.length;
    for (let i = 0; i < remaining; i++) {
      chosen.push(shuffledFiller[i % shuffledFiller.length]);
    }
    return chosen;
  }

  // Heavy Cap untuk filter khusus tanpa Black Hole yang memuat Bintang + Planet/Asteroid pada sesi besar (>= 9):
  // batasi Bintang terberat ke 1 atau 2 agar Bintang tampil sebagai pusat Orbital / Dual-Hub yang bersih.
  const lighterBodies = [...planetTopics, ...asteroidTopics];
  if (
    config.nodeCount >= 9 &&
    blackHoleTopics.length === 0 &&
    starTopics.length > 0 &&
    lighterBodies.length > 0
  ) {
    const chosen: GeneratorTopicInfo[] = [];
    const sortedStars = [...starTopics].sort(
      (a, b) => getTopicMassRank(b.topic_id) - getTopicMassRank(a.topic_id),
    );
    const topRank = getTopicMassRank(sortedStars[0].topic_id);
    const topStars = sortedStars.filter((t) => getTopicMassRank(t.topic_id) === topRank);
    const subStars = sortedStars.filter((t) => getTopicMassRank(t.topic_id) < topRank);
    shuffleInPlace(topStars, rng);
    shuffleInPlace(subStars, rng);
    shuffleInPlace(lighterBodies, rng);

    const desiredTop = rng() < 0.65 ? 1 : 2;
    for (let i = 0; i < desiredTop && chosen.length < config.nodeCount; i++) {
      chosen.push(topStars[i % topStars.length]);
    }
    for (let i = 0; i < Math.min(subStars.length, 2) && chosen.length < config.nodeCount; i++) {
      chosen.push(subStars[i]);
    }
    const remaining = config.nodeCount - chosen.length;
    for (let i = 0; i < remaining; i++) {
      chosen.push(lighterBodies[i % lighterBodies.length]);
    }
    return chosen;
  }

  const shuffledTopics = [...activePool];
  shuffleInPlace(shuffledTopics, rng);
  const chosen: GeneratorTopicInfo[] = [];
  for (let i = 0; i < config.nodeCount; i++) {
    chosen.push(shuffledTopics[i % shuffledTopics.length]);
  }
  return chosen;
}

function renderOrbitTrackSvg(
  formation: SectorFormation,
  worldW: number,
  worldH: number,
  isPortrait: boolean,
  isDark: boolean,
  sectorSeed: number,
  orbitSpecs: Array<{ cx: number; cy: number; rx: number; ry: number; hubIndex: 0 | 1 }>,
  couplers: Array<{ x1: number; y1: number; x2: number; y2: number; kind: "bridge" | "binary" }>,
  beltSpec: { cx: number; cy: number; rx: number; ry: number } | null,
): string {
  if (formation === "grid") {
    return `<svg class="practice-orbit-svg" viewBox="0 0 ${worldW} ${worldH}" width="${worldW}" height="${worldH}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"></svg>`;
  }

  const trackStroke = isDark ? "rgba(148, 178, 228, 0.22)" : "rgba(30, 58, 138, 0.18)";
  const bridgeStroke = isDark ? "rgba(125, 211, 252, 0.28)" : "rgba(3, 105, 161, 0.22)";
  const beltStrokeSmall = isDark ? "rgba(186, 230, 253, 0.22)" : "rgba(30, 58, 138, 0.18)";
  const beltStrokeMed = isDark ? "rgba(148, 178, 228, 0.26)" : "rgba(51, 65, 115, 0.2)";

  const ringsMarkup = orbitSpecs
    .map(
      (o, idx) =>
        `<ellipse class="practice-orbit-ring" data-hub-ring="${o.hubIndex}" data-ring-idx="${idx}" cx="${o.cx.toFixed(1)}" cy="${o.cy.toFixed(1)}" rx="${o.rx.toFixed(1)}" ry="${o.ry.toFixed(1)}" fill="none" stroke="${trackStroke}" stroke-width="1.2" stroke-dasharray="5 6" />`,
    )
    .join("");

  const couplersMarkup = couplers
    .map(
      (c) =>
        `<line class="practice-orbit-coupler is-${c.kind}" x1="${c.x1.toFixed(1)}" y1="${c.y1.toFixed(1)}" x2="${c.x2.toFixed(1)}" y2="${c.y2.toFixed(1)}" stroke="${bridgeStroke}" stroke-width="1.4" stroke-dasharray="6 6" />`,
    )
    .join("");

  let beltMarkup = "";
  if (beltSpec) {
    const [smallD, medD] = buildCompositeAsteroidBeltPaths(
      beltSpec.cx,
      beltSpec.cy,
      beltSpec.rx,
      beltSpec.ry,
      sectorSeed,
      isPortrait ? 44 : 56,
    );
    beltMarkup = `<g class="practice-asteroid-belt">
      <path d="${smallD}" fill="none" stroke="${beltStrokeSmall}" stroke-width="1.6" stroke-linecap="round" />
      <path d="${medD}" fill="none" stroke="${beltStrokeMed}" stroke-width="2.8" stroke-linecap="round" />
    </g>`;
  }

  return `<svg class="practice-orbit-svg" viewBox="0 0 ${worldW} ${worldH}" width="${worldW}" height="${worldH}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    ${beltMarkup}
    ${couplersMarkup}
    ${ringsMarkup}
  </svg>`;
}

export function generateSectorLayout(
  config: SectorConfig,
  sectorSeed: number,
  stageW = 1280,
  stageH = 760,
  availableTopics: GeneratorTopicInfo[] = DEFAULT_WAVE1_TOPICS,
  isDark = true,
): SectorLayoutResult {
  const rng = createSeededPrng(sectorSeed);
  const catalog = availableTopics.length > 0 ? availableTopics : DEFAULT_WAVE1_TOPICS;
  const pickedTopics = selectTopicsForSector(config, catalog, rng);
  const diffPool: GeneratorDifficulty[] = ["easy", "medium", "hard"];
  const nextBiome = createSectorBiomeAllocator(sectorSeed);

  const isPortrait = stageW < stageH;

  // Bangun daftar item dasar dengan massRank & tie-breaker deterministik dari nodeSeed, lalu urutkan SEBELUM alokasi bioma round-robin.
  const rawNodes = pickedTopics.map((topic, idx) => {
    const arch = getTopicArchetype(topic.topic_id);
    const nodeSeed = Math.floor(rng() * 1_000_000_000) + 1;
    const difficulty: GeneratorDifficulty =
      config.difficulty === "mixed"
        ? diffPool[Math.floor(rng() * diffPool.length)]
        : config.difficulty;
    const scale = Number((0.88 + rng() * 0.24).toFixed(3));
    const floatDelaySec = Number((rng() * 4.2).toFixed(2));
    const questionSeed = nextSafeQuestionSeed(rng);
    return {
      id: `sec_${sectorSeed}_n${idx}`,
      topicId: topic.topic_id,
      topicTitle: topic.title,
      shortTitle: SHORT_TITLES[topic.topic_id] ?? topic.title,
      level: topic.level,
      difficulty,
      visualType: arch.visualType,
      massRank: arch.massRank,
      nodeSeed,
      scale,
      floatDelaySec,
      questionSeed,
    };
  });

  // Urutkan berdasarkan massRank tertinggi, lalu tier cincin (Bintang -> Planet -> Asteroid), lalu tie-breaker nodeSeed.
  rawNodes.sort(
    (a, b) =>
      b.massRank - a.massRank ||
      getOrbitalRingTier(a.visualType) - getOrbitalRingTier(b.visualType) ||
      a.nodeSeed - b.nodeSeed,
  );

  // Alokasikan bioma round-robin setelah urutan final agar seluruh palet arketipe terpakai habis sebelum berulang.
  const draftNodes = rawNodes.map((item) => {
    const biomePalette = nextBiome(item.visualType);
    const traits = buildPlanetVisualTraits(item.visualType, item.nodeSeed, biomePalette, item.topicId);
    return {
      ...item,
      ringTiltDeg: clamp(traits.tiltDeg, -25, 25),
      traits,
    };
  });

  const formation = selectSectorFormation(
    draftNodes.map((d) => d.massRank),
    draftNodes.length,
  );

  // Ukuran dunia (.sector-world): sesi kecil pas 1 layar (mendukung landscape pendek di Android), sesi besar/Dual-Hub meluas lega.
  const isLarge = draftNodes.length >= 9 || formation === "dual_hub";
  const worldW = isLarge
    ? isPortrait
      ? Math.max(600, Math.round(stageW * 1.24))
      : Math.max(1620, Math.round(stageW * 1.52))
    : Math.max(320, Math.round(stageW));
  const worldH = isLarge
    ? isPortrait
      ? Math.max(1380, Math.round(stageH * 1.72))
      : Math.max(1020, Math.round(stageH * 1.38))
    : Math.max(300, Math.round(stageH));

  const nodes: CosmicNode[] = [];
  const orbitSpecs: Array<{ cx: number; cy: number; rx: number; ry: number; hubIndex: 0 | 1 }> = [];
  const couplers: Array<{ x1: number; y1: number; x2: number; y2: number; kind: "bridge" | "binary" }> = [];
  let beltSpec: { cx: number; cy: number; rx: number; ry: number } | null = null;

  const pushNode = (
    item: (typeof draftNodes)[number],
    xPct: number,
    yPct: number,
    ringIndex: number,
    hubIndex: 0 | 1,
    clampSafe: boolean,
  ) => {
    const cxPct = clampSafe ? clamp(xPct, SAFE_X_MIN, SAFE_X_MAX) : clamp(xPct, 8.5, 91.5);
    const cyPct = clampSafe ? clamp(yPct, SAFE_Y_MIN, SAFE_Y_MAX) : clamp(yPct, 10, 90);
    const x = Number(cxPct.toFixed(2));
    const y = Number(cyPct.toFixed(2));
    nodes.push({
      id: item.id,
      topicId: item.topicId,
      topicTitle: item.topicTitle,
      shortTitle: item.shortTitle,
      level: item.level,
      difficulty: item.difficulty,
      visualType: item.visualType,
      massRank: item.massRank,
      ringIndex,
      hubIndex,
      x,
      y,
      wx: Math.round((x / 100) * worldW),
      wy: Math.round((y / 100) * worldH),
      scale: item.scale,
      ringTiltDeg: item.ringTiltDeg,
      floatDelaySec: item.floatDelaySec,
      nodeSeed: item.nodeSeed,
      questionSeed: item.questionSeed,
      traits: item.traits,
      shields: MAX_PLANET_SHIELDS,
      status: "idle",
    });
  };

  if (formation === "orbital") {
    const centerX = 50;
    const centerY = 49;
    pushNode(draftNodes[0], centerX, centerY, 0, 0, !isLarge);

    const orbiters = draftNodes.slice(1); // sudah urut massRank tinggi -> rendah & tier Dalam -> Tengah -> Luar
    const starTier = orbiters.filter((o) => getOrbitalRingTier(o.visualType) === 1);
    const planetTier = orbiters.filter((o) => getOrbitalRingTier(o.visualType) === 2);
    const asteroidTier = orbiters.filter((o) => getOrbitalRingTier(o.visualType) === 3);
    const activeTierGroups = [starTier, planetTier, asteroidTier].filter((g) => g.length > 0);

    let perRing: Array<typeof orbiters>;
    if (activeTierGroups.length === 3) {
      // Penuh 3 cincin semantik: Dalam (Bintang) -> Tengah (Planet) -> Luar (Gugus Asteroid).
      perRing = [starTier, planetTier, asteroidTier];
    } else if (activeTierGroups.length === 2) {
      // 2 tier aktif: jika satu tier besar (>= 7 objek), pecah tier besar itu agar jarak antar-node tetap lega, sambil menjaga urutan tier.
      const [firstTier, secondTier] = activeTierGroups;
      if (firstTier.length >= 7) {
        const splitAt = Math.ceil(firstTier.length / 2);
        perRing = [firstTier.slice(0, splitAt), firstTier.slice(splitAt), secondTier];
      } else if (secondTier.length >= 7) {
        const splitAt = Math.ceil(secondTier.length / 2);
        perRing = [firstTier, secondTier.slice(0, splitAt), secondTier.slice(splitAt)];
      } else {
        perRing = [firstTier, secondTier];
      }
    } else {
      const ringCount = orbiters.length <= 5 ? 1 : orbiters.length <= 10 ? 2 : 3;
      perRing = Array.from({ length: ringCount }, () => []);
      let cursor = 0;
      for (let r = 0; r < ringCount; r++) {
        const remainingSlots = ringCount - r;
        const take = Math.ceil((orbiters.length - cursor) / remainingSlots);
        perRing[r] = orbiters.slice(cursor, cursor + take);
        cursor += take;
      }
    }
    const ringCount = perRing.length;

    const rxLadder = isLarge
      ? ringCount === 1
        ? [36]
        : ringCount === 2
          ? isPortrait
            ? [25, 42]
            : [24, 42]
          : isPortrait
            ? [22, 34, 43]
            : [20, 32, 43]
      : ringCount === 1
        ? [30]
        : ringCount === 2
          ? [20, 35]
          : [16.5, 26.5, 36];
    const ryLadder = isLarge
      ? ringCount === 1
        ? [34]
        : ringCount === 2
          ? isPortrait
            ? [23, 41]
            : [24, 42]
          : isPortrait
            ? [20, 32, 42]
            : [21, 33, 43]
      : ringCount === 1
        ? [24]
        : ringCount === 2
          ? [16.5, 28]
          : [14, 21.5, 29];

    const basePhase = rng() * Math.PI * 2;
    for (let r = 0; r < ringCount; r++) {
      const group = perRing[r];
      if (group.length === 0) continue;
      const rxPct = rxLadder[r];
      const ryPct = ryLadder[r];
      orbitSpecs.push({
        cx: (centerX / 100) * worldW,
        cy: (centerY / 100) * worldH,
        rx: (rxPct / 100) * worldW,
        ry: (ryPct / 100) * worldH,
        hubIndex: 0,
      });

      // Pilih fase sudut terbaik (dari 24 kandidat deterministik) yang memaksimalkan jarak minimum terhadap node yang sudah ditempatkan.
      let bestPhase = basePhase + r * (Math.PI / Math.max(1, group.length));
      if (r > 0 && nodes.length > 1) {
        let bestMinDist = -1;
        const stepSpan = (Math.PI * 2) / group.length;
        const candidates = 24;
        for (let c = 0; c < candidates; c++) {
          const candPhase = basePhase + (c / candidates) * stepSpan;
          let minDist = Number.POSITIVE_INFINITY;
          for (let i = 0; i < group.length; i++) {
            const theta = candPhase + i * stepSpan;
            const px = clamp(centerX + Math.cos(theta) * rxPct, isLarge ? 8.5 : SAFE_X_MIN, isLarge ? 91.5 : SAFE_X_MAX);
            const py = clamp(centerY + Math.sin(theta) * ryPct, isLarge ? 10 : SAFE_Y_MIN, isLarge ? 90 : SAFE_Y_MAX);
            for (let j = 0; j < nodes.length; j++) {
              const d = Math.hypot(px - nodes[j].x, py - nodes[j].y);
              if (d < minDist) minDist = d;
            }
          }
          if (minDist > bestMinDist) {
            bestMinDist = minDist;
            bestPhase = candPhase;
          }
        }
      }

      const angleJitter = isLarge ? 0.05 : 0.04;
      for (let i = 0; i < group.length; i++) {
        const theta = bestPhase + (i / group.length) * Math.PI * 2 + (rng() * 2 - 1) * angleJitter;
        const px = centerX + Math.cos(theta) * rxPct;
        const py = centerY + Math.sin(theta) * ryPct;
        pushNode(group[i], px, py, r + 1, 0, !isLarge);
      }
    }

    const outerRx = (rxLadder[ringCount - 1] + (isLarge ? 3.5 : 2.5)) / 100;
    const outerRy = (ryLadder[ringCount - 1] + (isLarge ? 3.5 : 2.5)) / 100;
    beltSpec = {
      cx: (centerX / 100) * worldW,
      cy: (centerY / 100) * worldH,
      rx: outerRx * worldW,
      ry: outerRy * worldH,
    };
  } else if (formation === "circumbinary") {
    const centerX = 50;
    const centerY = 49;
    const offsetX = isPortrait ? 6.5 : 8.5;
    const offsetY = isPortrait ? 7.5 : 3.5;

    const h1x = centerX - offsetX;
    const h1y = centerY - offsetY;
    const h2x = centerX + offsetX;
    const h2y = centerY + offsetY;
    pushNode(draftNodes[0], h1x, h1y, 0, 0, true);
    pushNode(draftNodes[1], h2x, h2y, 0, 1, true);

    couplers.push({
      x1: (h1x / 100) * worldW,
      y1: (h1y / 100) * worldH,
      x2: (h2x / 100) * worldW,
      y2: (h2y / 100) * worldH,
      kind: "binary",
    });

    const orbiters = draftNodes.slice(2);
    const rxPct = isPortrait ? 33 : 33;
    const ryPct = isPortrait ? 27 : 26;
    orbitSpecs.push({
      cx: (centerX / 100) * worldW,
      cy: (centerY / 100) * worldH,
      rx: (rxPct / 100) * worldW,
      ry: (ryPct / 100) * worldH,
      hubIndex: 0,
    });

    const phase = rng() * Math.PI * 2;
    for (let i = 0; i < orbiters.length; i++) {
      const theta = phase + (i / Math.max(1, orbiters.length)) * Math.PI * 2 + (rng() * 2 - 1) * 0.12;
      const px = centerX + Math.cos(theta) * rxPct;
      const py = centerY + Math.sin(theta) * ryPct;
      pushNode(orbiters[i], px, py, 1, 0, true);
    }

    beltSpec = {
      cx: (centerX / 100) * worldW,
      cy: (centerY / 100) * worldH,
      rx: ((rxPct + 3) / 100) * worldW,
      ry: ((ryPct + 2.5) / 100) * worldH,
    };
  } else if (formation === "dual_hub") {
    const hubA = isPortrait ? { x: 50, y: 26 } : { x: 26, y: 50 };
    const hubB = isPortrait ? { x: 50, y: 74 } : { x: 74, y: 50 };

    pushNode(draftNodes[0], hubA.x, hubA.y, 0, 0, false);
    pushNode(draftNodes[1], hubB.x, hubB.y, 0, 1, false);

    couplers.push({
      x1: (hubA.x / 100) * worldW,
      y1: (hubA.y / 100) * worldH,
      x2: (hubB.x / 100) * worldW,
      y2: (hubB.y / 100) * worldH,
      kind: "bridge",
    });

    const orbiters = draftNodes.slice(2);
    const groupA: typeof orbiters = [];
    const groupB: typeof orbiters = [];
    orbiters.forEach((item, idx) => {
      if (idx % 2 === 0) groupA.push(item);
      else groupB.push(item);
    });

    const placeHubOrbiters = (hub: { x: number; y: number }, group: typeof orbiters, hubIndex: 0 | 1) => {
      const facingRad = getDualHubFacingAngleRad(hubIndex, isPortrait);
      const guardRad = ((DUAL_HUB_FORBIDDEN_HALF_CONE_DEG + 3) * Math.PI) / 180; // 29 deg margin di tiap sisi koridor jembatan
      const arcStart = facingRad + guardRad;
      const arcSpan = Math.PI * 2 - 2 * guardRad;

      const placeRingAvoidingBridge = (
        items: typeof orbiters,
        rx: number,
        ry: number,
        ringIdx: number,
        staggerShift: number,
      ) => {
        if (items.length === 0) return;
        orbitSpecs.push({
          cx: (hub.x / 100) * worldW,
          cy: (hub.y / 100) * worldH,
          rx: (rx / 100) * worldW,
          ry: (ry / 100) * worldH,
          hubIndex,
        });
        for (let i = 0; i < items.length; i++) {
          const baseU = items.length === 1 ? 0.5 + staggerShift * 0.18 : (i + 0.5 + staggerShift) / items.length;
          const jitter = (rng() * 2 - 1) * Math.min(0.03, 0.16 / Math.max(1, items.length));
          const u = clamp(baseU + jitter, 0.025, 0.975);
          const theta = arcStart + u * arcSpan;
          const px = hub.x + Math.cos(theta) * rx;
          const py = hub.y + Math.sin(theta) * ry;
          pushNode(items[i], px, py, ringIdx, hubIndex, false);
        }
      };

      const innerTier = group.filter((o) => getOrbitalRingTier(o.visualType) === 1);
      const midTier = group.filter((o) => getOrbitalRingTier(o.visualType) === 2);
      const outerTier = group.filter((o) => getOrbitalRingTier(o.visualType) === 3);
      const useTwoRings =
        group.length >= 5 &&
        ((innerTier.length > 0 && midTier.length + outerTier.length > 0) ||
          (outerTier.length > 0 && innerTier.length + midTier.length > 0));

      if (useTwoRings) {
        // Pisahkan cincin dalam (Bintang / Planet berat) & cincin luar (Planet / Gugus Asteroid) per hub, bebas koridor tengah.
        const innerRing = innerTier.length > 0 ? innerTier : midTier;
        const outerRing = innerTier.length > 0 ? [...midTier, ...outerTier] : outerTier;
        placeRingAvoidingBridge(innerRing, isPortrait ? 22 : 12.2, isPortrait ? 11.2 : 20.5, 1, -0.1);
        placeRingAvoidingBridge(outerRing, isPortrait ? 37 : 20.4, isPortrait ? 18.6 : 34.5, 2, 0.1);
        return;
      }

      placeRingAvoidingBridge(group, isPortrait ? 35 : 18.5, isPortrait ? 17.5 : 31.5, 1, 0);
    };

    placeHubOrbiters(hubA, groupA, 0);
    placeHubOrbiters(hubB, groupB, 1);

    beltSpec = {
      cx: worldW * 0.5,
      cy: worldH * 0.5,
      rx: worldW * (isPortrait ? 0.44 : 0.45),
      ry: worldH * (isPortrait ? 0.43 : 0.42),
    };
  } else {
    // Jittered Grid (Fallback Aman, 2x4 untuk 8 objek portrait tanpa zoom)
    const count = draftNodes.length;
    let cols: number;
    let rows: number;
    if (isPortrait) {
      cols = count <= 4 ? 2 : count <= 8 ? 2 : 3;
      rows = Math.ceil(count / cols);
    } else {
      cols = count <= 4 ? 2 : count <= 6 ? 3 : 4;
      rows = Math.ceil(count / cols);
    }

    const xLo = isLarge ? 9 : SAFE_X_MIN;
    const xHi = isLarge ? 91 : SAFE_X_MAX;
    const yLo = isLarge ? 10.5 : SAFE_Y_MIN;
    const yHi = isLarge ? 89.5 : SAFE_Y_MAX;
    const cellW = (xHi - xLo) / cols;
    const cellH = (yHi - yLo) / rows;

    const cells: Array<{ col: number; row: number }> = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        cells.push({ col: c, row: r });
      }
    }
    shuffleInPlace(cells, rng);

    const jxFactor = isLarge ? 0.1 : 0.14;
    const jyFactor = isLarge ? 0.07 : 0.14;
    for (let i = 0; i < count; i++) {
      const cell = cells[i];
      const centerX = xLo + (cell.col + 0.5) * cellW;
      const centerY = yLo + (cell.row + 0.5) * cellH;
      const jx = (rng() * 2 - 1) * jxFactor * cellW;
      const jy = (rng() * 2 - 1) * jyFactor * cellH;
      pushNode(draftNodes[i], centerX + jx, centerY + jy, 0, 0, !isLarge);
    }
  }

  const orbitSvg = renderOrbitTrackSvg(
    formation,
    worldW,
    worldH,
    isPortrait,
    isDark,
    sectorSeed,
    orbitSpecs,
    couplers,
    beltSpec,
  );

  return {
    formation,
    worldW,
    worldH,
    isPortrait,
    nodes,
    orbitSvg,
  };
}

// Reflow posisi node saat orientasi/ukuran layar berubah (Portrait <-> Landscape) tanpa mereset progres, shield, atau remnant.
export function reflowSectorLayoutPreservingState(
  prevNodes: CosmicNode[],
  config: SectorConfig,
  sectorSeed: number,
  stageW: number,
  stageH: number,
  availableTopics: GeneratorTopicInfo[] = DEFAULT_GENERATOR_TOPICS,
  isDark = true,
): SectorLayoutResult {
  const nextLayout = generateSectorLayout(config, sectorSeed, stageW, stageH, availableTopics, isDark);
  if (prevNodes.length === 0) return nextLayout;

  const prevById = new Map<string, CosmicNode>(prevNodes.map((n) => [n.id, n]));
  const mergedNodes = nextLayout.nodes.map((node, idx) => {
    const prev = prevById.get(node.id) ?? prevNodes[idx];
    if (!prev) return node;
    return {
      ...node,
      shields: prev.shields,
      status: prev.status,
    };
  });

  return {
    ...nextLayout,
    nodes: mergedNodes,
  };
}

// Wrapper kompatibel untuk pengujian cepat array node pada viewport desktop standar.
export function generateSectorNodes(
  config: SectorConfig,
  sectorSeed: number,
  availableTopics: GeneratorTopicInfo[] = DEFAULT_WAVE1_TOPICS,
): CosmicNode[] {
  return generateSectorLayout(config, sectorSeed, 1280, 760, availableTopics, true).nodes;
}

export function computeBubblePlacement(
  nodeXPercent: number,
  nodeYPercent: number,
  stageWidth: number,
  stageHeight: number,
  bubbleW = 436,
  bubbleH = 340,
): BubblePlacement {
  if (stageWidth <= 720 || stageHeight <= 520 || stageWidth < stageHeight) {
    return {
      mode: "sheet",
      left: 0,
      top: 0,
      arrowSide: "none",
      arrowOffset: 0,
    };
  }
  const px = (nodeXPercent / 100) * stageWidth;
  const py = (nodeYPercent / 100) * stageHeight;
  const margin = 16;
  const hudTopClearance = 74;
  const gap = 74;
  const fitsRight = px + gap + bubbleW <= stageWidth - margin;
  const fitsLeft = px - gap - bubbleW >= margin;
  const preferRight = nodeXPercent <= 52;

  let left: number;
  let top: number;
  let arrowSide: BubblePlacement["arrowSide"] = "left";

  if ((preferRight && fitsRight) || (!fitsLeft && fitsRight)) {
    left = px + gap;
    top = clamp(py - bubbleH * 0.44, hudTopClearance, Math.max(hudTopClearance, stageHeight - bubbleH - margin));
    arrowSide = "left";
  } else if (fitsLeft) {
    left = px - gap - bubbleW;
    top = clamp(py - bubbleH * 0.44, hudTopClearance, Math.max(hudTopClearance, stageHeight - bubbleH - margin));
    arrowSide = "right";
  } else {
    left = clamp(px - bubbleW * 0.5, margin, Math.max(margin, stageWidth - bubbleW - margin));
    top = Math.max(hudTopClearance, py - gap - bubbleH);
    arrowSide = "bottom";
  }

  return {
    mode: "floating",
    left: Math.round(left),
    top: Math.round(top),
    arrowSide,
    arrowOffset: clamp(Math.round(py - top), 34, Math.max(34, bubbleH - 34)),
  };
}

export function renderCosmicNodeSvg(node: CosmicNode, isDark = true): string {
  if (node.status === "collapsed") {
    return renderRemnantCosmicNodeSvg(node.id, node.visualType, node.traits, isDark);
  }
  return renderProceduralCosmicNodeSvg(node.id, node.visualType, node.traits, isDark);
}

// Sleek Sci-Fi Recon Ship / Interceptor (viewBox 0 0 64 40, menghadap kanan murni +X = 0deg, tanpa filter berat).
export function renderProbeSvg(isDark = true): string {
  const edgeStroke = isDark ? "#cbd5e1" : "#1e293b";
  const accentCyan = isDark ? "#38bdf8" : "#0284c7";
  const panelLine = isDark ? "#475569" : "#334155";
  return `<svg class="practice-probe-svg" viewBox="0 0 64 40" width="64" height="40" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="probe-hull-grad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#f1f5f9" />
        <stop offset="52%" stop-color="#94a3b8" />
        <stop offset="100%" stop-color="#334155" />
      </linearGradient>
      <linearGradient id="probe-wing-grad" x1="0%" y1="0%" x2="100%" y2="50%">
        <stop offset="0%" stop-color="#64748b" />
        <stop offset="100%" stop-color="#1e293b" />
      </linearGradient>
      <linearGradient id="probe-cockpit-grad" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#0f172a" />
        <stop offset="65%" stop-color="#1e3a8a" />
        <stop offset="100%" stop-color="#38bdf8" />
      </linearGradient>
      <linearGradient id="probe-ion-grad" x1="100%" y1="50%" x2="0%" y2="50%">
        <stop offset="0%" stop-color="#e0f2fe" stop-opacity="0.98" />
        <stop offset="42%" stop-color="#38bdf8" stop-opacity="0.88" />
        <stop offset="100%" stop-color="#0284c7" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="probe-scan-grad" x1="0%" y1="50%" x2="100%" y2="50%">
        <stop offset="0%" stop-color="${accentCyan}" stop-opacity="0.28" />
        <stop offset="100%" stop-color="${accentCyan}" stop-opacity="0" />
      </linearGradient>
    </defs>
    <!-- Kerucut pemindai tipis saat Focus Zoom aktif (mati otomatis di Mode Ringan) -->
    <polygon class="probe-scanner-cone" points="60,20 104,5 104,35" fill="url(#probe-scan-grad)" />
    <!-- Twin ion thrusters di ekor (kiri, memanjang saat .is-flying) -->
    <g class="probe-ion-plume">
      <polygon points="15,15.5 2,13.8 6,16.5 2,18.2 15,17.8" fill="url(#probe-ion-grad)" />
      <polygon points="15,22.2 2,21.8 6,23.5 2,26.2 15,24.5" fill="url(#probe-ion-grad)" />
    </g>
    <!-- Sayap swept-back delta wings tajam -->
    <polygon points="14,15 24,5 40,15" fill="url(#probe-wing-grad)" stroke="${edgeStroke}" stroke-width="0.9" stroke-linejoin="round" />
    <polygon points="14,25 24,35 40,25" fill="url(#probe-wing-grad)" stroke="${edgeStroke}" stroke-width="0.9" stroke-linejoin="round" />
    <line x1="17" y1="13" x2="25" y2="7.2" stroke="${accentCyan}" stroke-width="1.15" stroke-linecap="round" />
    <line x1="17" y1="27" x2="25" y2="32.8" stroke="${accentCyan}" stroke-width="1.15" stroke-linecap="round" />
    <!-- Nozzle pendorong kembar -->
    <rect x="13" y="14.6" width="5" height="3.8" rx="1" fill="#1e293b" stroke="${edgeStroke}" stroke-width="0.7" />
    <rect x="13" y="21.6" width="5" height="3.8" rx="1" fill="#1e293b" stroke="${edgeStroke}" stroke-width="0.7" />
    <!-- Fuselage ramping meruncing menghadap kanan (+X) -->
    <path d="M 16 14.5 L 41 15.2 L 60 20 L 41 24.8 L 16 25.5 L 19 20 Z" fill="url(#probe-hull-grad)" stroke="${edgeStroke}" stroke-width="1" stroke-linejoin="round" />
    <line x1="22" y1="20" x2="54" y2="20" stroke="${panelLine}" stroke-opacity="0.55" stroke-width="0.75" />
    <line x1="30" y1="15.8" x2="30" y2="24.2" stroke="${panelLine}" stroke-opacity="0.45" stroke-width="0.75" />
    <!-- Kokpit kaca gelap memanjang + kilau kecil -->
    <path d="M 33 17.5 Q 44 17.2 50 20 Q 44 22.8 33 22.5 Z" fill="url(#probe-cockpit-grad)" stroke="${accentCyan}" stroke-opacity="0.7" stroke-width="0.7" />
    <path d="M 36 18.8 Q 42 18.4 46 19.6" fill="none" stroke="#e0f2fe" stroke-opacity="0.85" stroke-width="0.95" stroke-linecap="round" />
  </svg>`;
}

function renderDifficultyPipsHtml(diff: GeneratorDifficulty): string {
  const count = diff === "easy" ? 1 : diff === "medium" ? 2 : 3;
  let dots = "";
  for (let i = 0; i < 3; i++) {
    dots += `<span class="cosmic-diff-pip ${i < count ? "is-on" : ""}"></span>`;
  }
  return `<span class="cosmic-diff-pips diff-${diff}" aria-hidden="true">${dots}</span>`;
}

function renderShieldIconsHtml(shields: number, justLostSlot: number | null = null): string {
  let out = "";
  for (let i = 0; i < MAX_PLANET_SHIELDS; i++) {
    const intact = i < shields;
    const isHit = !intact && justLostSlot === i;
    out += `<span class="practice-shield-icon ${intact ? "is-intact" : "is-lost"}${isHit ? " is-just-broken" : ""}" aria-hidden="true">
      ${isHit ? '<span class="practice-shield-wave"></span>' : ""}
      <svg viewBox="0 0 20 22" width="15" height="16" xmlns="http://www.w3.org/2000/svg">
        <path d="M10 1.5 L17.5 4.5 V10.5 C17.5 15.2 14.3 18.8 10 20.5 C5.7 18.8 2.5 15.2 2.5 10.5 V4.5 Z" fill="currentColor" fill-opacity="${intact ? "0.28" : "0.08"}" stroke="currentColor" stroke-width="1.6" />
        ${intact ? "" : '<path d="M7 7 L12.5 12.5 M12.5 8 L8 13.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" />'}
      </svg>
    </span>`;
  }
  return out;
}

function renderCrackOverlaySvg(animate = false): string {
  return `<svg class="practice-crack-svg${animate ? " is-animating" : ""}" viewBox="0 0 92 48" preserveAspectRatio="none" aria-hidden="true">
    <path class="practice-crack-main" d="M88 3 L66 15 L73 24 L46 31 L56 46" fill="none" stroke="#f472b6" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" pathLength="100" />
    <path class="practice-crack-branch" d="M66 15 L52 10 M73 24 L89 27" fill="none" stroke="#fb923c" stroke-width="1.5" stroke-linecap="round" pathLength="100" />
  </svg>`;
}

interface WrongAttemptRecord {
  displayLatex: string | null;
  rawText: string;
  hint: string;
}

interface NodeInteractionState {
  question: GeneratedQuestion | null;
  loading: boolean;
  error: string | null;
  inputMode: GeneratorQuestionMode;
  triedWrongIndices: number[];
  wrongHistory: WrongAttemptRecord[];
  lastCrackedIdx: number | null;
  lastLostShieldSlot: number | null;
  selectedCorrectIndex: number | null;
  exactDraft: string;
  exactSubmitting: boolean;
  exactCrackedPulse: boolean;
  feedbackKind: "none" | "hint" | "invalid" | "correct" | "collapsed";
  feedbackText: string;
  feedbackUserLatex: string | null;
}

function defaultNodeInteraction(mode: GeneratorQuestionMode): NodeInteractionState {
  return {
    question: null,
    loading: false,
    error: null,
    inputMode: mode,
    triedWrongIndices: [],
    wrongHistory: [],
    lastCrackedIdx: null,
    lastLostShieldSlot: null,
    selectedCorrectIndex: null,
    exactDraft: "",
    exactSubmitting: false,
    exactCrackedPulse: false,
    feedbackKind: "none",
    feedbackText: "",
    feedbackUserLatex: null,
  };
}

const PRACTICE_KEYPAD_KEYS: Array<{ label: string; insert?: string; action?: "backspace" | "clear"; cls?: string }> = [
  { label: "7", insert: "7" },
  { label: "8", insert: "8" },
  { label: "9", insert: "9" },
  { label: "/", insert: "/", cls: "op" },
  { label: "⌫", action: "backspace", cls: "act" },
  { label: "4", insert: "4" },
  { label: "5", insert: "5" },
  { label: "6", insert: "6" },
  { label: "*", insert: "*", cls: "op" },
  { label: "AC", action: "clear", cls: "act" },
  { label: "1", insert: "1" },
  { label: "2", insert: "2" },
  { label: "3", insert: "3" },
  { label: "-", insert: "-", cls: "op" },
  { label: "^", insert: "^", cls: "op" },
  { label: "0", insert: "0" },
  { label: ".", insert: "." },
  { label: ",", insert: ", " },
  { label: "+", insert: "+", cls: "op" },
  { label: "x", insert: "x", cls: "var" },
  { label: "(", insert: "(" },
  { label: ")", insert: ")" },
  { label: "{", insert: "{" },
  { label: "}", insert: "}" },
  { label: "0b", insert: "0b", cls: "radix" },
  { label: "0x", insert: "0x", cls: "radix" },
];

export function mountPracticeSector(callbacks: PracticeSectorCallbacks): PracticeSectorController {
  const stageEl = document.getElementById("practice-stage") as HTMLElement | null;
  const hudEl = stageEl?.querySelector<HTMLElement>(".practice-hud") ?? null;
  const bgCanvas = document.getElementById("practice-bg-canvas") as HTMLCanvasElement | null;
  const cosmicSvgHost = document.getElementById("practice-cosmic-svg") as HTMLElement | null;
  const worldEl = document.getElementById("practice-sector-world") as HTMLElement | null;
  const orbitLayer = document.getElementById("practice-orbit-layer") as HTMLElement | null;
  const nodesLayer = document.getElementById("practice-nodes-layer") as HTMLElement | null;
  const probeTrailEl = document.getElementById("practice-probe-trail") as HTMLElement | null;
  const probeEl = document.getElementById("practice-probe") as HTMLElement | null;
  const bubbleScrim = document.getElementById("practice-bubble-scrim") as HTMLElement | null;
  const bubbleHost = document.getElementById("practice-bubble-host") as HTMLElement | null;
  const completeBanner = document.getElementById("practice-complete-banner") as HTMLElement | null;
  const inspectOverlay = document.getElementById("practice-inspect-overlay") as HTMLElement | null;
  const btnConfig = document.getElementById("btn-practice-config") as HTMLButtonElement | null;
  const configPopover = document.getElementById("practice-config-popover") as HTMLElement | null;
  const btnScan = document.getElementById("btn-practice-scan") as HTMLButtonElement | null;
  const btnOverview = document.getElementById("btn-practice-overview") as HTMLButtonElement | null;
  const remedialBadge = document.getElementById("practice-remedial-badge") as HTMLElement | null;
  const progressPill = document.getElementById("practice-sector-progress") as HTMLElement | null;
  const progressLabel = document.getElementById("practice-progress-label") as HTMLElement | null;
  const keypadToggle = document.getElementById("practice-keypad-toggle") as HTMLButtonElement | null;
  const keypadDrawer = document.getElementById("practice-keypad-drawer") as HTMLElement | null;

  if (!stageEl || !bgCanvas || !worldEl || !nodesLayer || !probeEl || !bubbleHost) {
    return {
      onActivated: () => {},
      onDeactivated: () => {},
      redrawBackdrop: () => {},
      onLiteModeChanged: () => {},
      closeTransientOverlays: () => {},
    };
  }

  const isLiteMode = () =>
    callbacks.isLiteMode ? callbacks.isLiteMode() : document.body.classList.contains("is-lite-mode");

  let availableTopics: GeneratorTopicInfo[] = [...DEFAULT_WAVE1_TOPICS];
  let topicsLoadedFromBackend = false;
  let config: SectorConfig = {
    topicIds: [],
    difficulty: "mixed",
    nodeCount: 4,
    defaultMode: "multiple_choice",
  };
  let draftConfig: SectorConfig = { ...config, topicIds: [...config.topicIds] };
  let sectorSeed = (Date.now() ^ 0x5f3759df) >>> 0;
  let layout: SectorLayoutResult | null = null;
  let nodes: CosmicNode[] = [];
  const nodeStates = new Map<string, NodeInteractionState>();

  let activeNodeId: string | null = null;
  let cameraMode: "overview" | "focus" = "overview";
  let camTx = 0;
  let camTy = 0;
  let camScale = 1;
  let overviewHomeTx = 0;
  let overviewHomeTy = 0;
  let overviewHasPanned = false;
  let lastStageW = 0;
  let lastStageH = 0;
  let resizeRafId: number | null = null;
  let glideFallbackTimer: number | null = null;

  let isConfigOpen = false;
  let isKeypadOpen = false;
  let isInspectOpen = false;
  let isActiveTab = false;
  let isRemedialMode = false;
  let remedialTopicIds: string[] = [];
  let pendingResetConfirm = false;
  let masteryStore: PracticeMasteryStore = loadMasteryStore();
  let mathScale: PracticeMathScale = loadPracticeMathScale();
  let probePositioned = false;
  let probePos: { x: number; y: number } | null = null;
  let probeAngleDeg = 0;
  let probeFaceAngleDeg = 0;
  let probeTrailTimer: number | null = null;
  let probeArriveTimer: number | null = null;
  let probeRecoilTimer: number | null = null;

  // State drag manual 1:1 (threshold 8px)
  let dragPointerId: number | null = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartTx = 0;
  let dragStartTy = 0;
  let isDraggingPan = false;
  let suppressClickUntil = 0;

  probeEl.innerHTML = renderProbeSvg(callbacks.isDarkTheme());

  if (keypadDrawer) {
    keypadDrawer.innerHTML = `
      <div class="practice-keypad-head">
        <span>Keypad isian</span>
        <button type="button" class="card-menu-btn" data-pk-close aria-label="Tutup keypad">×</button>
      </div>
      <div class="practice-keypad-grid">
        ${PRACTICE_KEYPAD_KEYS.map(
          (k) =>
            `<button type="button" class="pad-key practice-pk-btn ${k.cls ?? ""}" ${
              k.action ? `data-pk-action="${k.action}"` : `data-pk-insert="${escapeHtml(k.insert ?? "")}"`
            }>${escapeHtml(k.label)}</button>`,
        ).join("")}
      </div>
    `;
  }

  const getStageSize = () => {
    const rect = stageEl.getBoundingClientRect();
    return {
      width: Math.max(320, Math.round(rect.width || window.innerWidth || 1280)),
      height: Math.max(260, Math.round(rect.height || window.innerHeight || 760)),
    };
  };

  const getOverviewTopSafePx = (viewW: number, viewH: number): number => {
    const isPortrait = viewW < viewH;
    const fallback = isPortrait ? 104 : 64;
    if (!hudEl) return fallback;
    const stageRect = stageEl.getBoundingClientRect();
    const hudRect = hudEl.getBoundingClientRect();
    if (hudRect.height > 0 && hudRect.bottom > stageRect.top) {
      return Math.max(fallback, Math.round(hudRect.bottom - stageRect.top + 14));
    }
    return fallback;
  };

  const syncSmartPin = () => {
    const allFinished =
      nodes.length > 0 &&
      nodes.every((n) => n.status === "cleared" || n.status === "collapsed");
    callbacks.onSmartPinChange?.(isConfigOpen || allFinished);
  };

  const syncOverviewButton = () => {
    if (!btnOverview) return;
    btnOverview.hidden = !(cameraMode === "focus" || overviewHasPanned);
  };

  const clearGlideFallback = () => {
    if (glideFallbackTimer !== null) {
      window.clearTimeout(glideFallbackTimer);
      glideFallbackTimer = null;
    }
  };

  const finishCameraGlide = () => {
    clearGlideFallback();
    worldEl.classList.remove("is-camera-gliding");
  };

  const cancelCameraGlide = () => {
    clearGlideFallback();
    worldEl.classList.remove("is-camera-gliding");
  };

  const applyWorldTransform = (tx: number, ty: number, scale: number, glide: boolean) => {
    camTx = Math.round(tx);
    camTy = Math.round(ty);
    camScale = scale;
    clearGlideFallback();
    const shouldGlide = glide && !isLiteMode();
    if (shouldGlide) {
      worldEl.classList.add("is-camera-gliding");
      glideFallbackTimer = window.setTimeout(() => {
        glideFallbackTimer = null;
        worldEl.classList.remove("is-camera-gliding");
      }, 400);
    } else {
      worldEl.classList.remove("is-camera-gliding");
    }
    worldEl.style.transform = `translate3d(${camTx}px, ${camTy}px, 0) scale(${camScale})`;
  };

  const syncFocusOffscreenCulling = () => {
    const { width, height } = getStageSize();
    const nodeEls = nodesLayer.querySelectorAll<HTMLElement>("[data-node-id]");
    nodeEls.forEach((el) => {
      const nid = el.dataset.nodeId;
      if (cameraMode !== "focus" || !nid || nid === activeNodeId) {
        el.classList.remove("is-offscreen");
        return;
      }
      const node = nodes.find((n) => n.id === nid);
      if (!node) return;
      const sx = node.wx * camScale + camTx - 90 * camScale;
      const sy = node.wy * camScale + camTy - 90 * camScale;
      const offscreen = isRectOutsideViewport(
        sx,
        sy,
        180 * camScale,
        180 * camScale,
        width,
        height,
        120,
      );
      el.classList.toggle("is-offscreen", offscreen);
    });
  };

  const syncOrbitFailureVisuals = () => {
    if (!layout || !orbitLayer) return;
    const state = computeOrbitFailureState(layout.formation, nodes);
    orbitLayer.querySelectorAll<SVGElement>("[data-hub-ring]").forEach((el) => {
      const hubIdx = Number(el.getAttribute("data-hub-ring")) as 0 | 1;
      el.classList.toggle("is-orbit-broken", state.brokenHubRings.includes(hubIdx));
    });
    orbitLayer.querySelectorAll<SVGElement>(".practice-orbit-coupler.is-bridge").forEach((el) => {
      el.classList.toggle("is-orbit-broken", state.brokenBridge);
    });
    orbitLayer.querySelectorAll<SVGElement>(".practice-orbit-coupler.is-binary").forEach((el) => {
      el.classList.toggle("is-orbit-broken", state.brokenBinaryCoupler);
    });
  };

  worldEl.addEventListener("transitionend", (e) => {
    if (e.target === worldEl && e.propertyName === "transform") {
      finishCameraGlide();
    }
  });

  const centerOverviewCamera = (glide: boolean) => {
    if (!layout) return;
    const { width, height } = getStageSize();
    const topSafePx = getOverviewTopSafePx(width, height);
    const overview = computeOverviewCameraTransform(
      layout.worldW,
      layout.worldH,
      width,
      height,
      topSafePx,
    );
    cameraMode = "overview";
    overviewHomeTx = overview.tx;
    overviewHomeTy = overview.ty;
    overviewHasPanned = false;
    stageEl.classList.remove("is-focus-mode");
    probeEl.classList.remove("is-scanning");
    applyWorldTransform(overview.tx, overview.ty, overview.scale, glide);
    syncFocusOffscreenCulling();
    syncOverviewButton();
  };

  const focusCameraOnNode = (node: CosmicNode, glide: boolean) => {
    const { width, height } = getStageSize();
    const focus = computeFocusCameraTransform(node.wx, node.wy, width, height);
    cameraMode = "focus";
    stageEl.classList.add("is-focus-mode");
    applyWorldTransform(focus.tx, focus.ty, focus.scale, glide);
    syncFocusOffscreenCulling();
    syncOverviewButton();
  };

  const renderCosmicSvgLayer = () => {
    if (!cosmicSvgHost) return;
    if (isLiteMode()) {
      cosmicSvgHost.innerHTML = "";
      return;
    }
    const { width, height } = getStageSize();
    const clearedPts = nodes
      .filter((n) => n.status === "cleared")
      .map((n) => ({ xPct: n.x, yPct: n.y }));
    cosmicSvgHost.innerHTML = buildCosmicSvgOverlay(
      sectorSeed,
      width,
      height,
      callbacks.isDarkTheme(),
      clearedPts,
    );
  };

  const redrawBackdrop = () => {
    const rect = stageEl.getBoundingClientRect();
    const width = Math.max(1, Math.round(rect.width || 960));
    const height = Math.max(1, Math.round(rect.height || 640));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (bgCanvas.width !== Math.round(width * dpr) || bgCanvas.height !== Math.round(height * dpr)) {
      bgCanvas.width = Math.round(width * dpr);
      bgCanvas.height = Math.round(height * dpr);
    }
    const ctx = bgCanvas.getContext("2d");
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawCosmicCanvasFixed(ctx, width, height, sectorSeed, callbacks.isDarkTheme(), isLiteMode());
    }
    renderCosmicSvgLayer();
    probeEl.innerHTML = renderProbeSvg(callbacks.isDarkTheme());
    // Segarkan orbit & SVG node saat tema gelap/terang berganti menggunakan dimensi viewport terakhir (tanpa mengubah progres).
    if (layout && orbitLayer) {
      const refW = lastStageW || width;
      const refH = lastStageH || height;
      const rebuilt = generateSectorLayout(
        config,
        sectorSeed,
        refW,
        refH,
        availableTopics,
        callbacks.isDarkTheme(),
      );
      orbitLayer.innerHTML = rebuilt.orbitSvg;
      syncOrbitFailureVisuals();
      renderNodes();
      syncFocusOffscreenCulling();
    }
  };

  const syncKeypadVisibility = () => {
    const activeNode = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
    const st = activeNode ? nodeStates.get(activeNode.id) : null;
    const showExactKeypad = Boolean(
      isActiveTab &&
        activeNode &&
        st &&
        st.question &&
        st.inputMode === "exact_input" &&
        activeNode.status !== "cleared" &&
        activeNode.status !== "collapsed",
    );
    if (keypadToggle) {
      keypadToggle.hidden = !showExactKeypad;
    }
    if (!showExactKeypad) {
      isKeypadOpen = false;
    }
    if (keypadDrawer) {
      keypadDrawer.hidden = !(showExactKeypad && isKeypadOpen);
    }
  };

  const syncRemedialHud = () => {
    if (!remedialBadge) return;
    remedialBadge.hidden = !isRemedialMode;
    if (isRemedialMode) {
      const names = remedialTopicIds
        .map((id) => SHORT_TITLES[id] ?? id)
        .join(", ");
      remedialBadge.title = names
        ? `Mode Remedial: fokus pada ${names}`
        : "Mode Remedial aktif";
    }
  };

  const persistNodeOutcome = (node: CosmicNode, st: NodeInteractionState, outcome: "cleared" | "collapsed") => {
    masteryStore = recordTopicOutcome(masteryStore, {
      topicId: node.topicId,
      outcome,
      shieldsLost: MAX_PLANET_SHIELDS - node.shields,
      mistakeHints: st.wrongHistory.map((item) => item.hint),
      nowMs: Date.now(),
    });
    saveMasteryStore(masteryStore);
  };

  const launchRemedialSector = (priorityTopics: string[] = []) => {
    const built = buildRemedialSectorConfig(config, masteryStore, availableTopics, priorityTopics);
    if (!built) {
      showToast("Belum ada catatan salah. Selesaikan satu sektor dulu.");
      return false;
    }
    isRemedialMode = true;
    remedialTopicIds = built.topicIds;
    config = built.config;
    draftConfig = { ...config, topicIds: [...config.topicIds] };
    syncRemedialHud();
    scanNewSector();
    const labelList = built.topicIds.map((id) => SHORT_TITLES[id] ?? id).join(", ");
    showToast(`Mode Remedial: ${labelList}`);
    return true;
  };

  const updateProgressHud = () => {
    const cleared = nodes.filter((n) => n.status === "cleared").length;
    const collapsed = nodes.filter((n) => n.status === "collapsed").length;
    const total = nodes.length;
    const isFinished = total > 0 && cleared + collapsed === total;
    const isPerfect = total > 0 && cleared === total;

    syncRemedialHud();

    if (progressLabel) {
      if (collapsed === 0) {
        progressLabel.textContent = `Sektor: ${cleared}/${total}`;
      } else if (isFinished) {
        progressLabel.textContent = `Tuntas: ${cleared}/${total} · ${collapsed} Hancur`;
      } else {
        progressLabel.textContent = `Sektor: ${cleared}/${total} · ${collapsed} Hancur`;
      }
    }
    if (progressPill) {
      progressPill.classList.toggle("is-complete", isPerfect);
      progressPill.classList.toggle("is-finished-mixed", isFinished && !isPerfect);
    }
    if (completeBanner) {
      completeBanner.hidden = !isFinished;
      if (isFinished) {
        if (collapsed === 0) {
          completeBanner.innerHTML = `
            <div class="practice-victory-copy">
              <span class="practice-victory-title">${isRemedialMode ? "Sektor remedial selesai!" : "Sektor selesai!"}</span>
              <span class="practice-victory-sub">Semua ${total} objek selamat (${cleared}/${total}).</span>
            </div>
            <div class="practice-victory-actions">
              <button type="button" class="btn-primary practice-next-sector-btn" data-scan-next>Pindai Sektor Berikutnya</button>
            </div>
          `;
        } else {
          completeBanner.innerHTML = `
            <div class="practice-victory-copy">
              <span class="practice-victory-title is-mixed">Sektor Tuntas · ${cleared} Selamat, ${collapsed} Hancur</span>
              <span class="practice-victory-sub">Remnant tetap bisa diklik kapan saja untuk evaluasi.</span>
            </div>
            <div class="practice-victory-actions">
              <button type="button" class="btn-primary practice-remedial-cta" data-scan-remedial>Latih Titik Lemah</button>
              <button type="button" class="btn-subtle practice-next-sector-btn" data-scan-next>Pindai Sektor Baru</button>
            </div>
          `;
        }
      }
    }
    syncSmartPin();
  };

  const clearProbeTimers = () => {
    if (probeArriveTimer !== null) {
      window.clearTimeout(probeArriveTimer);
      probeArriveTimer = null;
    }
    if (probeRecoilTimer !== null) {
      window.clearTimeout(probeRecoilTimer);
      probeRecoilTimer = null;
    }
  };

  const setProbeTransform = (x: number, y: number, angleDeg: number) => {
    probeEl.style.transform = `translate3d(${Math.round(x)}px, ${Math.round(y)}px, 0) rotate(${angleDeg.toFixed(2)}deg)`;
  };

  const emitProbeExhaustTrail = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    if (!probeTrailEl || isLiteMode()) return;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 24) return;

    const angleDeg = (Math.atan2(dy, dx) * 180) / Math.PI;
    probeTrailEl.style.left = `${Math.round(from.x)}px`;
    probeTrailEl.style.top = `${Math.round(from.y)}px`;
    probeTrailEl.style.width = `${Math.round(dist)}px`;
    probeTrailEl.style.transform = `rotate(${angleDeg.toFixed(1)}deg)`;
    probeTrailEl.classList.remove("is-firing");
    void probeTrailEl.offsetWidth;
    probeTrailEl.classList.add("is-firing");

    if (probeTrailTimer !== null) {
      window.clearTimeout(probeTrailTimer);
    }
    probeTrailTimer = window.setTimeout(() => {
      probeTrailTimer = null;
      probeTrailEl.classList.remove("is-firing");
    }, 460);
  };

  const triggerProbeRecoil = () => {
    if (!probePos || isLiteMode()) return;
    if (probeRecoilTimer !== null) {
      window.clearTimeout(probeRecoilTimer);
      probeRecoilTimer = null;
    }
    const { dx, dy } = computeProbeBackwardOffset(probeFaceAngleDeg, 7);
    const basePos = { ...probePos };
    probeEl.classList.add("is-recoiling");
    setProbeTransform(basePos.x + dx, basePos.y + dy, probeAngleDeg);
    probeRecoilTimer = window.setTimeout(() => {
      probeRecoilTimer = null;
      probeEl.classList.remove("is-recoiling");
      if (probePos) {
        setProbeTransform(probePos.x, probePos.y, probeAngleDeg);
      }
    }, 180);
  };

  const triggerProbeEvasivePullback = () => {
    if (!probePos || !layout) return;
    clearProbeTimers();
    probeEl.classList.remove("is-flying", "is-recoiling");
    if (isLiteMode()) return;
    const { dx, dy } = computeProbeBackwardOffset(probeFaceAngleDeg, 28);
    const nextX = Math.round(clamp(probePos.x + dx, 36, Math.max(36, layout.worldW - 36)));
    const nextY = Math.round(clamp(probePos.y + dy, 36, Math.max(36, layout.worldH - 36)));
    probePos = { x: nextX, y: nextY };
    probeEl.classList.add("is-evading");
    setProbeTransform(nextX, nextY, probeAngleDeg);
    probeRecoilTimer = window.setTimeout(() => {
      probeRecoilTimer = null;
      probeEl.classList.remove("is-evading");
    }, 440);
  };

  const triggerNodeDestructionBurst = (node: CosmicNode) => {
    if (isLiteMode()) return;
    const burstEl = document.createElement("div");
    burstEl.className = `practice-burst-fx is-${node.visualType}`;
    burstEl.style.left = `${node.wx}px`;
    burstEl.style.top = `${node.wy}px`;
    burstEl.innerHTML = renderDestructionBurstMarkup(node.visualType, node.traits.palette.accent);
    worldEl.appendChild(burstEl);
    window.setTimeout(() => {
      burstEl.remove();
    }, 520);
  };

  const positionProbeNearNode = (node: CosmicNode | null) => {
    if (!layout) return;
    clearProbeTimers();
    probeEl.classList.remove("is-recoiling", "is-evading");
    if (!node) {
      probeEl.classList.remove("is-flying", "is-scanning", "is-docked");
      if (!probePositioned) {
        const spawn = computeProbeInitialSpawn(nodes, layout.worldW, layout.worldH);
        probeAngleDeg = spawn.faceAngleDeg;
        probeFaceAngleDeg = spawn.faceAngleDeg;
        setProbeTransform(spawn.x, spawn.y, probeAngleDeg);
        probePos = { x: spawn.x, y: spawn.y };
        probePositioned = true;
      }
      return;
    }

    const dock = computeProbeDockPosition(node.wx, node.wy, 46, layout.worldW, layout.worldH);
    probeFaceAngleDeg = dock.faceAngleDeg;

    if (isLiteMode() || !probePos) {
      probeAngleDeg = normalizeShortestAngle(probeAngleDeg, dock.faceAngleDeg);
      probePos = { x: dock.x, y: dock.y };
      probeEl.classList.remove("is-flying", "is-scanning");
      probeEl.classList.add("is-docked");
      setProbeTransform(dock.x, dock.y, probeAngleDeg);
      probePositioned = true;
      return;
    }

    const dist = Math.hypot(dock.x - probePos.x, dock.y - probePos.y);
    if (dist < 14) {
      probeAngleDeg = normalizeShortestAngle(probeAngleDeg, dock.faceAngleDeg);
      probePos = { x: dock.x, y: dock.y };
      probeEl.classList.remove("is-flying");
      probeEl.classList.add("is-docked", "is-scanning");
      setProbeTransform(dock.x, dock.y, probeAngleDeg);
      return;
    }

    // Tahap 1 terbang: arahkan hidung ke vektor tujuan + nyalakan twin ion thrusters
    const flightAngle = computeProbeFlightAngle(probePos.x, probePos.y, dock.x, dock.y);
    probeAngleDeg = normalizeShortestAngle(probeAngleDeg, flightAngle);
    emitProbeExhaustTrail(probePos, { x: dock.x, y: dock.y });
    probeEl.classList.remove("is-scanning");
    probeEl.classList.add("is-flying", "is-docked");
    setProbeTransform(dock.x, dock.y, probeAngleDeg);
    probePos = { x: dock.x, y: dock.y };
    probePositioned = true;

    // Tahap 2 parkir: putar halus menghadap pusat objek target + nyalakan scanner cone tipis
    probeArriveTimer = window.setTimeout(() => {
      probeArriveTimer = null;
      probeAngleDeg = normalizeShortestAngle(probeAngleDeg, dock.faceAngleDeg);
      probeEl.classList.remove("is-flying");
      if (cameraMode === "focus") {
        probeEl.classList.add("is-scanning");
      }
      if (probePos) {
        setProbeTransform(probePos.x, probePos.y, probeAngleDeg);
      }
    }, 340);
  };

  const renderNodes = () => {
    const isDark = callbacks.isDarkTheme();
    const isCompactLabels = nodes.length >= 10;
    const isFocus = activeNodeId !== null;

    nodesLayer.innerHTML = nodes
      .map((node) => {
        const isSelected = node.id === activeNodeId;
        const isDimmed = isFocus && !isSelected;
        const statusCls = `is-${node.status}${isSelected ? " is-selected is-focused" : ""}${isDimmed ? " is-dimmed" : ""}`;
        const diffCls = `diff-${node.difficulty}`;
        const labelCls = isCompactLabels ? "cosmic-node-caption is-compact" : "cosmic-node-caption";
        const displayTitle = isCompactLabels ? node.shortTitle : node.topicTitle;
        const statusTag =
          node.status === "cleared"
            ? '<span class="cosmic-node-badge is-cleared">Selesai</span>'
            : node.status === "collapsed"
              ? `<span class="cosmic-node-badge is-collapsed">${escapeHtml(getRemnantBadgeLabel(node.visualType))}</span>`
              : "";
        const moonsHtml = node.status === "collapsed" ? "" : renderOrbitingMoonsHtml(node.traits);
        return `
          <button
            type="button"
            class="cosmic-node ${statusCls} ${diffCls}"
            data-node-id="${escapeHtml(node.id)}"
            title="${escapeHtml(node.topicTitle)} (${escapeHtml(difficultyLabelId(node.difficulty))})${node.status === "collapsed" ? " · Kotak Hitam Evaluasi" : ""}"
            style="left:${node.wx}px;top:${node.wy}px;--node-scale:${node.scale};--float-delay:-${node.floatDelaySec}s"
            aria-label="${escapeHtml(node.topicTitle)} tingkat ${escapeHtml(difficultyLabelId(node.difficulty))}"
          >
            <span class="cosmic-node-body">
              ${renderCosmicNodeSvg(node, isDark)}
              ${moonsHtml}
            </span>
            <span class="${labelCls}">
              <span class="cosmic-node-title">${escapeHtml(displayTitle)}</span>
              <span class="cosmic-node-meta-row">
                ${renderDifficultyPipsHtml(node.difficulty)}
                <span class="cosmic-node-meta">${escapeHtml(difficultyLabelId(node.difficulty))}</span>
              </span>
            </span>
            ${statusTag}
          </button>
        `;
      })
      .join("");
  };

  const syncOverlayMode = () => {
    const { width, height } = getStageSize();
    const isSheet = width < height;
    bubbleHost.classList.toggle("is-sheet", isSheet);
    bubbleHost.classList.toggle("is-side-panel", !isSheet);
    if (bubbleScrim) {
      bubbleScrim.hidden = true;
    }
  };

  const closeInspectOverlay = () => {
    isInspectOpen = false;
    if (inspectOverlay) {
      inspectOverlay.hidden = true;
      inspectOverlay.innerHTML = "";
    }
  };

  const openInspectOverlay = () => {
    if (!inspectOverlay || !activeNodeId) return;
    const node = nodes.find((n) => n.id === activeNodeId);
    const st = node ? nodeStates.get(node.id) : null;
    if (!node || !st?.question) return;
    const q = st.question;
    isInspectOpen = true;
    inspectOverlay.innerHTML = `
      <div class="practice-inspect-card" role="dialog" aria-modal="true" aria-label="Perbesar rumus soal">
        <div class="practice-inspect-head">
          <span class="practice-topic-badge diff-${node.difficulty}">${escapeHtml(node.topicTitle)} · ${escapeHtml(difficultyLabelId(node.difficulty))}</span>
          <button type="button" class="card-menu-btn practice-inspect-close" data-close-inspect aria-label="Tutup tampilan perbesar">×</button>
        </div>
        <p class="practice-inspect-prompt">${escapeHtml(q.prompt_text)}</p>
        <div class="practice-inspect-math">${renderKatexHtml(q.prompt_latex)}</div>
        <div class="practice-inspect-foot">Ketuk di luar kartu atau tekan Esc untuk kembali ke soal.</div>
      </div>
    `;
    inspectOverlay.hidden = false;
  };

  const applyMathScale = (next: PracticeMathScale) => {
    const clean = sanitizePracticeMathScale(next);
    if (clean === mathScale) return;
    mathScale = clean;
    savePracticeMathScale(mathScale);
    renderBubble();
  };

  const renderBubble = () => {
    const node = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
    if (!node) {
      bubbleHost.hidden = true;
      if (bubbleScrim) bubbleScrim.hidden = true;
      bubbleHost.innerHTML = "";
      syncKeypadVisibility();
      return;
    }

    const st = nodeStates.get(node.id) ?? defaultNodeInteraction(config.defaultMode);
    nodeStates.set(node.id, st);

    const badgeText =
      node.status === "collapsed"
        ? `Mode Evaluasi · ${node.topicTitle}`
        : `${node.topicTitle} · ${difficultyLabelId(node.difficulty)}`;
    const isFinished = node.status === "cleared" || node.status === "collapsed";
    const nearestNext = isFinished ? findNearestActiveNode(node, nodes) : null;

    let bodyHtml = "";
    if (st.loading) {
      bodyHtml = `<div class="practice-bubble-loading">Menyiapkan soal...</div>`;
    } else if (st.error) {
      bodyHtml = `
        <div class="practice-feedback is-invalid">
          <span>${escapeHtml(st.error)}</span>
        </div>
        <div class="practice-retry-row">
          <button type="button" class="btn-subtle" data-retry-load>Coba muat lagi</button>
        </div>
      `;
    } else if (st.question) {
      const q = st.question;
      const promptLatexHtml = renderKatexHtml(q.prompt_latex);
      const longOption = q.options.some((o) => o.display_latex.length > 26);

      let answerAreaHtml = "";
      if (st.inputMode === "multiple_choice") {
        answerAreaHtml = `
          <div class="practice-options-grid ${longOption ? "is-stacked" : ""}">
            ${q.options
              .map((opt, idx) => {
                const isCracked = st.triedWrongIndices.includes(idx);
                const isPickedCorrect = st.selectedCorrectIndex === idx;
                const isRevealedAnswer = node.status === "collapsed" && idx === q.correct_index;
                const disabled = isFinished || isCracked;
                const cls = [
                  "practice-opt-btn",
                  isCracked ? "is-cracked" : "",
                  isPickedCorrect ? "is-correct" : "",
                  isRevealedAnswer ? "is-revealed" : "",
                ]
                  .filter(Boolean)
                  .join(" ");
                return `
                  <button type="button" class="${cls}" data-opt-idx="${idx}" ${disabled ? "disabled" : ""}>
                    <span class="practice-opt-label">${escapeHtml(opt.label)}.</span>
                    <span class="practice-opt-math">${renderKatexHtml(opt.display_latex)}</span>
                    ${isCracked ? renderCrackOverlaySvg(st.lastCrackedIdx === idx) : ""}
                  </button>
                `;
              })
              .join("")}
          </div>
        `;
      } else {
        const placeholder = getExactInputPlaceholder(q.correct_canonical);
        answerAreaHtml = `
          <form class="practice-exact-form ${st.exactCrackedPulse ? "is-cracked-input" : ""}" data-exact-form>
            <input
              id="practice-exact-input"
              class="practice-exact-input"
              type="text"
              autocomplete="off"
              autocapitalize="off"
              spellcheck="false"
              value="${escapeHtml(st.exactDraft)}"
              placeholder="${escapeHtml(placeholder)}"
              ${isFinished || st.exactSubmitting ? "disabled" : ""}
            />
            <button type="submit" class="btn-primary practice-exact-submit" ${isFinished || st.exactSubmitting ? "disabled" : ""}>
              ${st.exactSubmitting ? "Cek..." : "Cek"}
            </button>
          </form>
          ${
            node.status === "collapsed"
              ? `<div class="practice-revealed-box"><span>Kunci jawaban:</span> <span class="practice-revealed-math">${renderKatexHtml(q.correct_latex)}</span></div>`
              : ""
          }
        `;
      }

      let feedbackHtml = "";
      if (st.feedbackKind !== "none" && st.feedbackText) {
        const icon =
          st.feedbackKind === "correct"
            ? "✓"
            : st.feedbackKind === "invalid"
              ? "!"
              : "💡";
        const extraUserMath =
          st.feedbackUserLatex && st.feedbackKind === "hint"
            ? `<div class="practice-feedback-sub">Jawaban terbaca: ${renderKatexHtml(st.feedbackUserLatex)}</div>`
            : "";
        const intactBadge =
          st.feedbackKind === "invalid"
            ? `<div class="practice-feedback-sub">Perisai planet tidak berkurang.</div>`
            : "";
        feedbackHtml = `
          <div class="practice-feedback is-${st.feedbackKind}">
            <span class="practice-feedback-ico" aria-hidden="true">${icon}</span>
            <div class="practice-feedback-body">
              <div>${escapeHtml(st.feedbackText)}</div>
              ${extraUserMath}
              ${intactBadge}
            </div>
          </div>
        `;
      }

      const wrongHistoryHtml =
        node.status === "collapsed" && st.wrongHistory.length > 0
          ? `<div class="practice-eval-history">
              <div class="practice-eval-history-title">Kotak Hitam Evaluasi (${st.wrongHistory.length} percobaan)</div>
              ${st.wrongHistory
                .map(
                  (rec, i) => `
                  <div class="practice-eval-item">
                    <div class="practice-eval-ans">#${i + 1}: ${rec.displayLatex ? renderKatexHtml(rec.displayLatex) : escapeHtml(rec.rawText)}</div>
                    <div class="practice-eval-hint">${escapeHtml(rec.hint)}</div>
                  </div>`,
                )
                .join("")}
            </div>`
          : "";

      const nextPlanetRow = nearestNext
        ? `<div class="practice-next-row">
            <button type="button" class="btn-primary practice-next-planet-btn" data-next-nearest>
              <span>Lanjut ke Planet Terdekat</span>
              <span aria-hidden="true">→</span>
            </button>
          </div>`
        : "";

      bodyHtml = `
        <div class="practice-bubble-scroll">
          <div class="practice-prompt">
            <p class="practice-prompt-text">${escapeHtml(q.prompt_text)}</p>
            <div class="practice-prompt-math-wrap">
              <div
                class="practice-prompt-math"
                data-open-inspect
                role="button"
                tabindex="0"
                title="Ketuk untuk perbesar rumus soal"
              >${promptLatexHtml}</div>
              <button
                type="button"
                class="practice-inspect-btn"
                data-open-inspect
                aria-label="Perbesar rumus soal"
                title="Perbesar rumus soal (Quick Inspect)"
              >⤢</button>
            </div>
          </div>
          ${answerAreaHtml}
          ${feedbackHtml}
          ${wrongHistoryHtml}
        </div>
        <div class="practice-bubble-actions">
          ${nextPlanetRow}
          <div class="practice-bubble-foot">
            <label class="practice-mode-switch ${isFinished ? "is-disabled" : ""}">
              <input type="checkbox" data-toggle-exact ${st.inputMode === "exact_input" ? "checked" : ""} ${isFinished ? "disabled" : ""} />
              <span class="practice-switch-track" aria-hidden="true"></span>
              <span>Mode Isian</span>
            </label>
            <button
              type="button"
              class="practice-board-btn ${node.status === "collapsed" ? "is-highlighted" : ""}"
              data-open-board
            >
              <span>Buka di Papan</span>
              <span aria-hidden="true">↗</span>
            </button>
          </div>
        </div>
      `;
    }

    const isMinScale = mathScale <= PRACTICE_MATH_SCALE_STEPS[0];
    const isMaxScale = mathScale >= PRACTICE_MATH_SCALE_STEPS[PRACTICE_MATH_SCALE_STEPS.length - 1];
    const scaleLabel = `${mathScale}×`;

    bubbleHost.innerHTML = `
      <div class="practice-bubble" role="dialog" aria-label="${escapeHtml(badgeText)}" style="--practice-math-scale:${mathScale}">
        <div class="practice-bubble-head">
          <span class="practice-topic-badge diff-${node.difficulty}">${escapeHtml(badgeText)}</span>
          <div class="practice-head-right">
            <div class="practice-math-zoom-ctrl" role="group" aria-label="Ukuran rumus soal">
              <button type="button" class="practice-mz-btn" data-math-zoom="-1" ${isMinScale ? "disabled" : ""} aria-label="Perkecil rumus soal" title="Perkecil rumus">A−</button>
              <button type="button" class="practice-mz-readout" data-math-zoom-cycle aria-label="Ubah skala rumus (${scaleLabel})" title="Ganti skala rumus (1× / 1.25× / 1.45×)">${scaleLabel}</button>
              <button type="button" class="practice-mz-btn" data-math-zoom="1" ${isMaxScale ? "disabled" : ""} aria-label="Perbesar rumus soal" title="Perbesar rumus">A+</button>
            </div>
            <div class="practice-planet-shield ${node.shields === 0 ? "is-empty" : ""}${st.lastLostShieldSlot !== null ? " is-hit" : ""}" title="Perisai planet ini">
              <span class="practice-shield-text">Shield ${node.shields}/${MAX_PLANET_SHIELDS}</span>
              <span class="practice-shield-icons">${renderShieldIconsHtml(node.shields, st.lastLostShieldSlot)}</span>
            </div>
            <button type="button" class="card-menu-btn practice-bubble-close" data-close-bubble aria-label="Kembali ke Peta Orbit">×</button>
          </div>
        </div>
        ${bodyHtml}
      </div>
    `;

    syncOverlayMode();
    bubbleHost.hidden = false;
    syncKeypadVisibility();
  };

  const renderConfigPopover = () => {
    if (!configPopover) return;
    const isMixedTopics = draftConfig.topicIds.length === 0;
    const allowedIds = availableTopics.map((t) => t.topic_id);
    const weakEntries = computeWeakTopics(masteryStore, allowedIds);
    const weakByTopic = new Map(weakEntries.map((w) => [w.topicId, w]));
    const hasWeak = weakEntries.length > 0;
    const hasHistory = hasRecordedMasteryHistory(masteryStore);
    const remedialHint = hasWeak
      ? `Prioritas: ${weakEntries
          .slice(0, 4)
          .map((w) => SHORT_TITLES[w.topicId] ?? w.topicId)
          .join(", ")}`
      : "Belum ada catatan salah. Selesaikan satu sektor dulu.";

    configPopover.innerHTML = `
      <div class="practice-pop-head">
        <span>Konfigurasi Sektor${isRemedialMode ? ' <em class="practice-pop-remedial-tag">Remedial</em>' : ""}</span>
        <button type="button" class="card-menu-btn" data-pop-close aria-label="Tutup pengaturan sektor">×</button>
      </div>

      <div class="practice-remedial-strip">
        <button
          type="button"
          class="practice-remedial-btn ${hasWeak ? "is-ready" : ""}"
          data-pop-remedial
          ${hasWeak ? "" : "disabled"}
          title="${escapeHtml(remedialHint)}"
        >
          <span>Pindai Titik Lemah${hasWeak ? ` (${Math.min(4, weakEntries.length)})` : ""}</span>
        </button>
        <div class="practice-remedial-note">${escapeHtml(remedialHint)}</div>
      </div>

      <div class="practice-pop-section">
        <div class="practice-pop-label">
          <span>Topik latihan (${availableTopics.length} topik)</span>
          <button type="button" class="practice-link-btn ${isMixedTopics ? "is-on" : ""}" data-pop-mix-all>Campur semua</button>
        </div>
        <div class="practice-chip-grid">
          ${availableTopics
            .map((t) => {
              const active = !isMixedTopics && draftConfig.topicIds.includes(t.topic_id);
              const weakInfo = weakByTopic.get(t.topic_id);
              const weakTitle = weakInfo
                ? `Perlu latihan: ${weakInfo.collapsedCount} hancur, ${weakInfo.totalShieldLost} perisai hilang`
                : t.title;
              return `
                <button
                  type="button"
                  class="practice-topic-chip ${active ? "is-active" : ""}${weakInfo ? " is-weak-topic" : ""}"
                  data-pop-topic="${escapeHtml(t.topic_id)}"
                  title="${escapeHtml(weakTitle)}"
                >
                  <span>${weakInfo ? '<span class="practice-weak-dot" aria-hidden="true"></span>' : ""}${escapeHtml(t.title)}</span>
                  <span class="practice-level-tag">${escapeHtml(levelLabelId(t.level))}</span>
                </button>
              `;
            })
            .join("")}
        </div>
      </div>

      <div class="practice-pop-section">
        <div class="practice-pop-label"><span>Tingkat kesulitan</span></div>
        <div class="practice-seg-row">
          ${(
            [
              ["mixed", "Campur"],
              ["easy", "Mudah"],
              ["medium", "Sedang"],
              ["hard", "Sulit"],
            ] as Array<[SectorDifficultyFilter, string]>
          )
            .map(
              ([val, lbl]) =>
                `<button type="button" class="practice-seg-btn ${draftConfig.difficulty === val ? "is-active" : ""}" data-pop-diff="${val}">${lbl}</button>`,
            )
            .join("")}
        </div>
      </div>

      <div class="practice-pop-section">
        <div class="practice-pop-label"><span>Jumlah objek</span></div>
        <div class="practice-seg-row">
          ${([4, 6, 8, 12, 16] as SectorNodeCount[])
            .map(
              (n) =>
                `<button type="button" class="practice-seg-btn ${draftConfig.nodeCount === n ? "is-active" : ""}" data-pop-count="${n}">${n}</button>`,
            )
            .join("")}
        </div>
      </div>

      <div class="practice-pop-section">
        <div class="practice-pop-label"><span>Mode jawab bawaan</span></div>
        <div class="practice-seg-row">
          <button type="button" class="practice-seg-btn ${draftConfig.defaultMode === "multiple_choice" ? "is-active" : ""}" data-pop-mode="multiple_choice">Pilihan Ganda</button>
          <button type="button" class="practice-seg-btn ${draftConfig.defaultMode === "exact_input" ? "is-active" : ""}" data-pop-mode="exact_input">Isian Eksak</button>
        </div>
      </div>

      <div class="practice-pop-foot">
        <button type="button" class="btn-primary practice-apply-btn" data-pop-apply>Terapkan &amp; Pindai Sektor</button>
        <button
          type="button"
          class="practice-pop-reset-btn ${pendingResetConfirm ? "is-confirm" : ""}"
          data-pop-reset-mastery
          ${hasHistory ? "" : "disabled"}
        >
          ${pendingResetConfirm ? "Klik lagi untuk hapus riwayat latihan" : "Reset Riwayat Latihan"}
        </button>
      </div>
    `;
  };

  const setConfigOpen = (open: boolean) => {
    isConfigOpen = open;
    pendingResetConfirm = false;
    if (btnConfig) {
      btnConfig.setAttribute("aria-expanded", String(open));
      btnConfig.classList.toggle("is-active", open);
    }
    if (configPopover) {
      if (open) {
        draftConfig = { ...config, topicIds: [...config.topicIds] };
        renderConfigPopover();
      }
      configPopover.hidden = !open;
    }
    syncSmartPin();
  };

  const exitFocusToOverview = (glide = true) => {
    closeInspectOverlay();
    if (activeNodeId) {
      const prev = nodes.find((n) => n.id === activeNodeId);
      if (prev && prev.status === "active") {
        prev.status = "idle";
      }
    }
    activeNodeId = null;
    isKeypadOpen = false;
    renderNodes();
    renderBubble();
    centerOverviewCamera(glide);
  };

  const scanNewSector = (customSeed?: number) => {
    closeInspectOverlay();
    sectorSeed = customSeed ?? (((sectorSeed + 0x9e3779b9) ^ Date.now()) >>> 0);
    if (sectorSeed === 0) sectorSeed = 1337;
    activeNodeId = null;
    isKeypadOpen = false;
    probePositioned = false;
    probePos = null;
    nodeStates.clear();

    const { width, height } = getStageSize();
    lastStageW = width;
    lastStageH = height;
    layout = generateSectorLayout(
      config,
      sectorSeed,
      width,
      height,
      availableTopics,
      callbacks.isDarkTheme(),
    );
    nodes = layout.nodes;

    worldEl.style.width = `${layout.worldW}px`;
    worldEl.style.height = `${layout.worldH}px`;
    if (orbitLayer) {
      orbitLayer.innerHTML = layout.orbitSvg;
    }

    setConfigOpen(false);
    renderNodes();
    renderBubble();
    updateProgressHud();
    centerOverviewCamera(false);
    if (isActiveTab) {
      redrawBackdrop();
    }
    requestAnimationFrame(() => positionProbeNearNode(null));
  };

  const loadQuestionForNode = async (node: CosmicNode) => {
    let st = nodeStates.get(node.id);
    if (!st) {
      st = defaultNodeInteraction(config.defaultMode);
      nodeStates.set(node.id, st);
    }
    if (st.question || st.loading) {
      renderBubble();
      return;
    }

    st.loading = true;
    st.error = null;
    renderBubble();

    try {
      const q = await generateQuestion({
        topicId: node.topicId,
        difficulty: node.difficulty,
        mode: st.inputMode,
        seed: node.questionSeed,
        optionCount: 4,
      });
      st.question = q;
      st.loading = false;
      st.error = null;
    } catch (err) {
      st.loading = false;
      const rawMsg = err instanceof Error ? err.message : String(err);
      st.error = rawMsg.includes("__TAURI") || rawMsg.includes("invoke")
        ? "Mode Latihan membutuhkan mesin Mathra (Tauri) agar soal eksak bisa dibuat."
        : `Gagal memuat soal: ${rawMsg}`;
    }

    if (activeNodeId === node.id) {
      renderBubble();
    }
  };

  const activateNode = (nodeId: string) => {
    const target = nodes.find((n) => n.id === nodeId);
    if (!target) return;
    setConfigOpen(false);

    if (activeNodeId && activeNodeId !== nodeId) {
      const prev = nodes.find((n) => n.id === activeNodeId);
      if (prev && prev.status === "active") {
        prev.status = "idle";
      }
    }

    activeNodeId = nodeId;
    if (target.status === "idle") {
      target.status = "active";
    }
    renderNodes();
    focusCameraOnNode(target, true);
    positionProbeNearNode(target);
    void loadQuestionForNode(target);
  };

  const handleMultipleChoiceClick = (idx: number) => {
    const node = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
    if (!node || node.status === "cleared" || node.status === "collapsed") return;
    const st = nodeStates.get(node.id);
    if (!st || !st.question) return;
    if (st.triedWrongIndices.includes(idx)) return;

    const q = st.question;
    if (idx === q.correct_index) {
      st.selectedCorrectIndex = idx;
      st.lastCrackedIdx = null;
      st.lastLostShieldSlot = null;
      st.feedbackKind = "correct";
      st.feedbackText = "Jawaban kamu tepat. Objek di sektor ini sudah beres.";
      st.feedbackUserLatex = null;
      node.status = "cleared";
      persistNodeOutcome(node, st, "cleared");
      renderNodes();
      renderCosmicSvgLayer();
      renderBubble();
      updateProgressHud();
      return;
    }

    st.triedWrongIndices.push(idx);
    st.lastCrackedIdx = idx;
    node.shields = Math.max(0, node.shields - 1);
    st.lastLostShieldSlot = node.shields;
    const chosen = q.options[idx];
    const hint =
      chosen?.diagnostic_hint ??
      "Hasilnya belum cocok. Periksa lagi langkah hitungmu lalu coba opsi lain.";
    st.wrongHistory.push({
      displayLatex: chosen?.display_latex ?? null,
      rawText: chosen?.label ?? String(idx),
      hint,
    });

    if (node.shields === 0) {
      node.status = "collapsed";
      persistNodeOutcome(node, st, "collapsed");
      st.feedbackKind = "collapsed";
      st.feedbackText = `${hint} Perisai planet habis, kunci jawaban sudah dibuka. Kamu bisa bedah langkahnya di Papan.`;
      st.feedbackUserLatex = null;
      triggerNodeDestructionBurst(node);
      triggerProbeEvasivePullback();
      syncOrbitFailureVisuals();
    } else {
      st.feedbackKind = "hint";
      st.feedbackText = hint;
      st.feedbackUserLatex = null;
      triggerProbeRecoil();
    }

    renderNodes();
    syncFocusOffscreenCulling();
    renderBubble();
    updateProgressHud();
  };

  const handleExactSubmit = async (rawInput: string) => {
    const node = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
    if (!node || node.status === "cleared" || node.status === "collapsed") return;
    const st = nodeStates.get(node.id);
    if (!st || !st.question || st.exactSubmitting) return;

    const trimmed = rawInput.trim();
    st.exactDraft = rawInput;
    if (!trimmed) {
      st.feedbackKind = "invalid";
      st.feedbackText = "Isi jawaban dulu sebelum mengecek.";
      st.feedbackUserLatex = null;
      renderBubble();
      return;
    }

    st.exactSubmitting = true;
    st.exactCrackedPulse = false;
    renderBubble();

    let ev: AnswerEvaluation;
    try {
      ev = await evaluateGeneratedAnswer(
        {
          mode: "procedural",
          topic_id: st.question.topic_id,
          difficulty: st.question.difficulty,
          seed: st.question.seed,
        },
        trimmed,
      );
    } catch (err) {
      st.exactSubmitting = false;
      st.feedbackKind = "invalid";
      st.feedbackText = `Gagal memeriksa jawaban: ${err instanceof Error ? err.message : String(err)}`;
      st.feedbackUserLatex = null;
      renderBubble();
      return;
    }

    st.exactSubmitting = false;

    if (ev.status === "invalid_input") {
      st.lastLostShieldSlot = null;
      st.feedbackKind = "invalid";
      st.feedbackText =
        ev.diagnostic_hint ?? "Format jawaban belum terbaca. Ikuti contoh di kolom input.";
      st.feedbackUserLatex = null;
      renderBubble();
      return;
    }

    if (ev.status === "correct") {
      node.status = "cleared";
      persistNodeOutcome(node, st, "cleared");
      st.lastLostShieldSlot = null;
      st.feedbackKind = "correct";
      st.feedbackText = "Tepat, jawaban eksak kamu cocok.";
      st.feedbackUserLatex = ev.normalized_user_latex;
      renderNodes();
      renderCosmicSvgLayer();
      renderBubble();
      updateProgressHud();
      return;
    }

    node.shields = Math.max(0, node.shields - 1);
    st.lastLostShieldSlot = node.shields;
    st.exactCrackedPulse = true;
    const hint =
      ev.diagnostic_hint ??
      "Hasilnya belum cocok dengan kunci jawaban. Coba periksa lagi langkah hitungnya.";
    st.wrongHistory.push({
      displayLatex: ev.normalized_user_latex,
      rawText: trimmed,
      hint,
    });

    if (node.shields === 0) {
      node.status = "collapsed";
      persistNodeOutcome(node, st, "collapsed");
      st.feedbackKind = "collapsed";
      st.feedbackText = `${hint} Perisai planet habis, kunci jawaban sudah dibuka. Kamu bisa bedah langkahnya di Papan.`;
      st.feedbackUserLatex = ev.normalized_user_latex;
      triggerNodeDestructionBurst(node);
      triggerProbeEvasivePullback();
      syncOrbitFailureVisuals();
    } else {
      st.feedbackKind = "hint";
      st.feedbackText = hint;
      st.feedbackUserLatex = ev.normalized_user_latex;
      triggerProbeRecoil();
    }

    renderNodes();
    syncFocusOffscreenCulling();
    renderBubble();
    updateProgressHud();
  };

  // Bounded Pan 1 jari / mouse pada Mode Overview (drag threshold 8px, tanpa pinch-zoom bebas)
  stageEl.addEventListener("pointerdown", (e) => {
    if (cameraMode !== "overview" || !layout) return;
    if (e.button !== 0 && e.pointerType === "mouse") return;
    const target = e.target as HTMLElement;
    if (
      target.closest(".practice-hud") ||
      target.closest("#practice-bubble-host") ||
      target.closest("#practice-keypad-toggle") ||
      target.closest("#practice-keypad-drawer") ||
      target.closest("#practice-complete-banner") ||
      target.closest("#practice-inspect-overlay")
    ) {
      return;
    }
    dragPointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragStartTx = camTx;
    dragStartTy = camTy;
    isDraggingPan = false;
  });

  stageEl.addEventListener("pointermove", (e) => {
    if (dragPointerId !== e.pointerId || cameraMode !== "overview" || !layout) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    if (!isDraggingPan) {
      if (Math.hypot(dx, dy) < POINTER_DRAG_THRESHOLD) return;
      isDraggingPan = true;
      cancelCameraGlide();
      stageEl.classList.add("is-panning");
    }
    const { width, height } = getStageSize();
    const topSafePx = getOverviewTopSafePx(width, height);
    const bounded = computeBoundedPan(
      dragStartTx + dx,
      dragStartTy + dy,
      camScale,
      layout.worldW,
      layout.worldH,
      width,
      height,
      topSafePx,
    );
    overviewHasPanned = Math.hypot(bounded.tx - overviewHomeTx, bounded.ty - overviewHomeTy) > 24;
    applyWorldTransform(bounded.tx, bounded.ty, camScale, false);
    syncOverviewButton();
  });

  const endPointerPan = (e: PointerEvent) => {
    if (dragPointerId !== e.pointerId) return;
    dragPointerId = null;
    if (isDraggingPan) {
      isDraggingPan = false;
      stageEl.classList.remove("is-panning");
      suppressClickUntil = Date.now() + 140;
    }
  };
  stageEl.addEventListener("pointerup", endPointerPan);
  stageEl.addEventListener("pointercancel", endPointerPan);

  nodesLayer.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) return;
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>("[data-node-id]");
    if (!btn || btn.classList.contains("is-dimmed")) return;
    e.stopPropagation();
    const id = btn.dataset.nodeId;
    if (id) activateNode(id);
  });

  btnConfig?.addEventListener("click", (e) => {
    e.stopPropagation();
    setConfigOpen(!isConfigOpen);
  });

  btnScan?.addEventListener("click", (e) => {
    e.stopPropagation();
    scanNewSector();
    showToast("Sektor baru dipindai");
  });

  btnOverview?.addEventListener("click", (e) => {
    e.stopPropagation();
    exitFocusToOverview(true);
  });

  configPopover?.addEventListener("click", (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest("[data-pop-close]")) {
      setConfigOpen(false);
      return;
    }
    if (target.closest("[data-pop-remedial]")) {
      config = { ...draftConfig, topicIds: [...draftConfig.topicIds] };
      launchRemedialSector();
      return;
    }
    if (target.closest("[data-pop-reset-mastery]")) {
      if (!pendingResetConfirm) {
        pendingResetConfirm = true;
        renderConfigPopover();
        return;
      }
      pendingResetConfirm = false;
      masteryStore = resetMasteryStore();
      if (isRemedialMode) {
        isRemedialMode = false;
        remedialTopicIds = [];
        syncRemedialHud();
      }
      renderConfigPopover();
      showToast("Riwayat latihan berhasil direset");
      return;
    }
    pendingResetConfirm = false;
    if (target.closest("[data-pop-mix-all]")) {
      draftConfig.topicIds = [];
      renderConfigPopover();
      return;
    }
    const topicBtn = target.closest<HTMLButtonElement>("[data-pop-topic]");
    if (topicBtn?.dataset.popTopic) {
      const tid = topicBtn.dataset.popTopic;
      if (draftConfig.topicIds.includes(tid)) {
        draftConfig.topicIds = draftConfig.topicIds.filter((id) => id !== tid);
      } else {
        draftConfig.topicIds = [...draftConfig.topicIds, tid];
      }
      renderConfigPopover();
      return;
    }
    const diffBtn = target.closest<HTMLButtonElement>("[data-pop-diff]");
    if (diffBtn?.dataset.popDiff) {
      draftConfig.difficulty = diffBtn.dataset.popDiff as SectorDifficultyFilter;
      renderConfigPopover();
      return;
    }
    const countBtn = target.closest<HTMLButtonElement>("[data-pop-count]");
    if (countBtn?.dataset.popCount) {
      draftConfig.nodeCount = Number(countBtn.dataset.popCount) as SectorNodeCount;
      renderConfigPopover();
      return;
    }
    const modeBtn = target.closest<HTMLButtonElement>("[data-pop-mode]");
    if (modeBtn?.dataset.popMode) {
      draftConfig.defaultMode = modeBtn.dataset.popMode as GeneratorQuestionMode;
      renderConfigPopover();
      return;
    }
    if (target.closest("[data-pop-apply]")) {
      isRemedialMode = false;
      remedialTopicIds = [];
      config = { ...draftConfig, topicIds: [...draftConfig.topicIds] };
      syncRemedialHud();
      scanNewSector();
      showToast("Pengaturan sektor diterapkan");
    }
  });

  bubbleScrim?.addEventListener("click", () => {
    exitFocusToOverview(true);
  });

  bubbleHost.addEventListener("click", (e) => {
    // Hentikan bubbling agar re-render innerHTML di dalam panel tidak memicu klik kosong pada stageEl (mencegah kedip ke Overview).
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest("[data-close-bubble]")) {
      exitFocusToOverview(true);
      return;
    }
    const mzStepBtn = target.closest<HTMLButtonElement>("[data-math-zoom]");
    if (mzStepBtn && !mzStepBtn.disabled) {
      const dir = Number(mzStepBtn.dataset.mathZoom) < 0 ? -1 : 1;
      applyMathScale(stepPracticeMathScale(mathScale, dir));
      return;
    }
    if (target.closest("[data-math-zoom-cycle]")) {
      applyMathScale(cyclePracticeMathScale(mathScale));
      return;
    }
    if (target.closest("[data-open-inspect]")) {
      const selected = typeof window !== "undefined" && typeof window.getSelection === "function"
        ? window.getSelection()?.toString() ?? ""
        : "";
      if (!selected) {
        openInspectOverlay();
      }
      return;
    }
    if (target.closest("[data-next-nearest]")) {
      const curr = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
      const next = curr ? findNearestActiveNode(curr, nodes) : null;
      if (next) {
        activateNode(next.id);
      } else {
        exitFocusToOverview(true);
      }
      return;
    }
    if (target.closest("[data-retry-load]")) {
      const node = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
      if (node) void loadQuestionForNode(node);
      return;
    }
    const optBtn = target.closest<HTMLButtonElement>("[data-opt-idx]");
    if (optBtn && !optBtn.disabled) {
      handleMultipleChoiceClick(Number(optBtn.dataset.optIdx));
      return;
    }
    if (target.closest("[data-open-board]")) {
      const node = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
      const st = node ? nodeStates.get(node.id) : null;
      if (st?.question) {
        void callbacks.onOpenInBoard(st.question.board_expression, st.question);
      }
    }
  });

  bubbleHost.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const target = e.target as HTMLElement;
    if (target.classList.contains("practice-prompt-math") && target.hasAttribute("data-open-inspect")) {
      e.preventDefault();
      e.stopPropagation();
      openInspectOverlay();
    }
  });

  inspectOverlay?.addEventListener("click", (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target === inspectOverlay || target.closest("[data-close-inspect]")) {
      closeInspectOverlay();
    }
  });

  bubbleHost.addEventListener("change", (e) => {
    const toggle = (e.target as HTMLElement).closest<HTMLInputElement>("[data-toggle-exact]");
    if (!toggle || !activeNodeId) return;
    const st = nodeStates.get(activeNodeId);
    if (!st) return;
    st.inputMode = toggle.checked ? "exact_input" : "multiple_choice";
    st.exactCrackedPulse = false;
    st.lastCrackedIdx = null;
    st.lastLostShieldSlot = null;
    renderBubble();
    if (toggle.checked) {
      requestAnimationFrame(() => {
        const input = document.getElementById("practice-exact-input") as HTMLInputElement | null;
        input?.focus();
      });
    }
  });

  bubbleHost.addEventListener("input", (e) => {
    const input = (e.target as HTMLElement).closest<HTMLInputElement>("#practice-exact-input");
    if (!input || !activeNodeId) return;
    const st = nodeStates.get(activeNodeId);
    if (st) {
      st.exactDraft = input.value;
      st.exactCrackedPulse = false;
    }
  });

  bubbleHost.addEventListener("submit", (e) => {
    const form = (e.target as HTMLElement).closest<HTMLFormElement>("[data-exact-form]");
    if (!form) return;
    e.preventDefault();
    const input = form.querySelector<HTMLInputElement>("#practice-exact-input");
    void handleExactSubmit(input?.value ?? "");
  });

  completeBanner?.addEventListener("click", (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest("[data-scan-remedial]")) {
      const collapsedTopicIds = nodes
        .filter((n) => n.status === "collapsed")
        .map((n) => n.topicId);
      launchRemedialSector(collapsedTopicIds);
      return;
    }
    if (target.closest("[data-scan-next]")) {
      scanNewSector();
      showToast("Berpindah ke sektor berikutnya");
    }
  });

  keypadToggle?.addEventListener("click", (e) => {
    e.stopPropagation();
    isKeypadOpen = !isKeypadOpen;
    syncKeypadVisibility();
  });

  keypadDrawer?.addEventListener("click", (e) => {
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.closest("[data-pk-close]")) {
      isKeypadOpen = false;
      syncKeypadVisibility();
      return;
    }
    const btn = target.closest<HTMLButtonElement>(".practice-pk-btn");
    if (!btn) return;
    const input = document.getElementById("practice-exact-input") as HTMLInputElement | null;
    if (!input || input.disabled) return;

    const start = input.selectionStart ?? input.value.length;
    const end = input.selectionEnd ?? input.value.length;
    let nextVal = input.value;
    let nextCursor = start;

    if (btn.dataset.pkAction === "clear") {
      nextVal = "";
      nextCursor = 0;
    } else if (btn.dataset.pkAction === "backspace") {
      if (start !== end) {
        nextVal = nextVal.slice(0, start) + nextVal.slice(end);
        nextCursor = start;
      } else if (start > 0) {
        nextVal = nextVal.slice(0, start - 1) + nextVal.slice(end);
        nextCursor = start - 1;
      }
    } else if (btn.dataset.pkInsert !== undefined) {
      const ins = btn.dataset.pkInsert;
      nextVal = nextVal.slice(0, start) + ins + nextVal.slice(end);
      nextCursor = start + ins.length;
    }

    input.value = nextVal;
    if (activeNodeId) {
      const st = nodeStates.get(activeNodeId);
      if (st) st.exactDraft = nextVal;
    }
    input.focus();
    input.setSelectionRange(nextCursor, nextCursor);
  });

  stageEl.addEventListener("click", (e) => {
    if (Date.now() < suppressClickUntil) return;
    const target = e.target as HTMLElement;
    // Pengaman ekstra: elemen yang baru dilepas oleh innerHTML re-render tidak boleh menutup Focus Zoom.
    if (!target || target.isConnected === false) return;
    if (isConfigOpen && !target.closest(".practice-config-anchor")) {
      setConfigOpen(false);
    }
    if (
      activeNodeId &&
      !isInspectOpen &&
      !target.closest(".cosmic-node.is-focused") &&
      !target.closest("#practice-bubble-host") &&
      !target.closest("#practice-keypad-toggle") &&
      !target.closest("#practice-keypad-drawer") &&
      !target.closest("#practice-inspect-overlay") &&
      !target.closest(".practice-hud")
    ) {
      exitFocusToOverview(true);
    }
  });

  document.addEventListener("keydown", (e) => {
    if (!isActiveTab) return;
    if (e.key === "Escape") {
      const action = resolvePracticeEscapeAction({
        isInspectOpen,
        isConfigOpen,
        isKeypadOpen,
        hasActiveNode: activeNodeId !== null,
      });
      if (action === "close_inspect") {
        closeInspectOverlay();
      } else if (action === "close_config") {
        setConfigOpen(false);
      } else if (action === "close_keypad") {
        isKeypadOpen = false;
        syncKeypadVisibility();
      } else if (action === "exit_focus") {
        exitFocusToOverview(true);
      }
    }
  });

  const reflowForViewport = () => {
    if (!isActiveTab) return;
    const { width, height } = getStageSize();
    if (!layout || nodes.length === 0) {
      redrawBackdrop();
      return;
    }

    const nextIsPortrait = width < height;
    const prevAspect = lastStageH > 0 ? lastStageW / lastStageH : 1;
    const nextAspect = height > 0 ? width / height : 1;
    const sizeChanged = Math.abs(width - lastStageW) >= 12 || Math.abs(height - lastStageH) >= 12;
    const needsReflow =
      nextIsPortrait !== layout.isPortrait ||
      Math.abs(nextAspect - prevAspect) > 0.14 ||
      sizeChanged;

    if (needsReflow) {
      lastStageW = width;
      lastStageH = height;
      layout = reflowSectorLayoutPreservingState(
        nodes,
        config,
        sectorSeed,
        width,
        height,
        availableTopics,
        callbacks.isDarkTheme(),
      );
      nodes = layout.nodes;
      worldEl.style.width = `${layout.worldW}px`;
      worldEl.style.height = `${layout.worldH}px`;
      if (orbitLayer) {
        orbitLayer.innerHTML = layout.orbitSvg;
      }
      syncOrbitFailureVisuals();
      renderNodes();
      probePositioned = false;
      probePos = null;
    }

    redrawBackdrop();
    const activeNode = activeNodeId ? nodes.find((n) => n.id === activeNodeId) : null;
    if (activeNode) {
      focusCameraOnNode(activeNode, false);
      positionProbeNearNode(activeNode);
      syncOverlayMode();
    } else {
      centerOverviewCamera(false);
      positionProbeNearNode(null);
    }
  };

  const scheduleViewportReflow = () => {
    if (!isActiveTab) return;
    if (resizeRafId !== null) return;
    resizeRafId = requestAnimationFrame(() => {
      resizeRafId = null;
      reflowForViewport();
    });
  };

  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", scheduleViewportReflow);
  }
  if (typeof ResizeObserver !== "undefined") {
    const stageResizeObserver = new ResizeObserver(() => {
      scheduleViewportReflow();
    });
    stageResizeObserver.observe(stageEl);
  }

  const ensureTopicsLoaded = async () => {
    if (topicsLoadedFromBackend) return;
    topicsLoadedFromBackend = true;
    try {
      const fetched = await listGeneratorTopics();
      if (fetched.length > 0) {
        availableTopics = fetched;
        if (isConfigOpen) renderConfigPopover();
      }
    } catch {
      // Tetap gunakan daftar 8 topik bawaan di pratinjau browser non-Tauri.
    }
  };

  return {
    onActivated: () => {
      isActiveTab = true;
      void ensureTopicsLoaded();
      if (nodes.length === 0) {
        scanNewSector(sectorSeed);
      }
      requestAnimationFrame(() => {
        reflowForViewport();
        syncKeypadVisibility();
        syncSmartPin();
      });
    },
    onDeactivated: () => {
      isActiveTab = false;
      closeInspectOverlay();
      cancelCameraGlide();
      setConfigOpen(false);
      isKeypadOpen = false;
      callbacks.onSmartPinChange?.(false);
      syncKeypadVisibility();
    },
    redrawBackdrop: () => {
      if (isActiveTab) redrawBackdrop();
    },
    onLiteModeChanged: () => {
      clearProbeTimers();
      cancelCameraGlide();
      if (isLiteMode()) {
        probeEl.classList.remove("is-flying", "is-scanning", "is-recoiling", "is-evading");
      }
      if (isActiveTab) {
        redrawBackdrop();
      }
    },
    closeTransientOverlays: () => {
      closeInspectOverlay();
      setConfigOpen(false);
      isKeypadOpen = false;
      syncKeypadVisibility();
    },
  };
}
