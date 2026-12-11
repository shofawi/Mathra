// Kontrak tipe untuk sistem skin slot luar 2 lapis (10 widget + 18 pesawat kartu + 16 pabrik solver).
import type { CardVisualShape } from "../boardTheme";
import type { StatWidgetKind } from "../widgets/shared";

export type SkinMotionMode = "live" | "static" | "off";

export type WidgetSlotPosition = "top" | "right" | "bottom" | "left";
export type CardCraftPlacement = "top-left" | "left" | "right" | "bottom";

// 10 spesialisasi bab (Lapis 2) yang otomatis jatuh ke kelas induk (Lapis 1) bila tidak diisi di skin kustom.
export type CardTopicShape =
  | "fraction"
  | "ratio"
  | "quadratic"
  | "geometry"
  | "venn"
  | "proglin"
  | "trig"
  | "calculus"
  | "probability"
  | "radix";

export type CardSkinKey = CardVisualShape | CardTopicShape;

export const CARD_TOPIC_PARENT: Record<CardTopicShape, CardVisualShape> = {
  fraction: "op",
  ratio: "op",
  quadratic: "equation",
  geometry: "op",
  venn: "system",
  proglin: "system",
  trig: "function",
  calculus: "function",
  probability: "op",
  radix: "op",
};

// 6 pabrik dasar solver (Lapis 1) dan 10 pabrik spesialis (Lapis 2) dengan fallback otomatis.
export type SolverBaseKey =
  | "assembly"
  | "balance"
  | "gridcore"
  | "turbine"
  | "server"
  | "radar";

export type SolverTopicKey =
  | "foundry"
  | "quarry"
  | "forge"
  | "reactor"
  | "hydro"
  | "conveyor"
  | "probability"
  | "vennlab"
  | "optics"
  | "chronometer";

export type SolverSkinKey = SolverBaseKey | SolverTopicKey;

export const SOLVER_TOPIC_PARENT: Record<SolverTopicKey, SolverBaseKey> = {
  foundry: "assembly",
  quarry: "assembly",
  forge: "balance",
  reactor: "gridcore",
  hydro: "turbine",
  conveyor: "turbine",
  probability: "server",
  vennlab: "balance",
  optics: "radar",
  chronometer: "radar",
};

export interface SvgSlotAsset {
  type: "svg";
  content: string;
}

export interface SpriteSlotAsset {
  type: "sprite";
  sheet: string;
  uv: [number, number, number, number];
}

export type SlotAsset = SvgSlotAsset | SpriteSlotAsset;

export type WidgetSlotSet = Partial<Record<WidgetSlotPosition, SlotAsset>>;

// Setiap kelas kartu membawa satu pesawat/ikon utuh yang mengambang di luar tepi kartu.
export interface CardCraftSkin {
  badge?: string;
  placement?: CardCraftPlacement;
  craft?: SlotAsset;
}

export interface SkinThemeMeta {
  title: string;
  badge?: string;
  layer?: 1 | 2;
  parent?: CardVisualShape | SolverBaseKey;
  summary: string;
}

export interface MathraSkinPack {
  schema_version: 1;
  id: string;
  name: string;
  author: string;
  version: string;
  description?: string;
  defaultCardPlacement?: CardCraftPlacement;
  widgets: Partial<Record<StatWidgetKind, WidgetSlotSet>>;
  cards: Partial<Record<CardSkinKey, CardCraftSkin>>;
  solvers?: Partial<Record<SolverSkinKey, WidgetSlotSet>>;
}

export const MAX_SKIN_PACK_BYTES = 512 * 1024;
export const MAX_SLOT_SVG_BYTES = 32 * 1024;

export const CARD_BASE_KEYS: CardVisualShape[] = [
  "atom",
  "op",
  "equation",
  "system",
  "function",
  "matrix",
  "answer",
  "note",
];

export const CARD_TOPIC_KEYS: CardTopicShape[] = [
  "fraction",
  "ratio",
  "quadratic",
  "geometry",
  "venn",
  "proglin",
  "trig",
  "calculus",
  "probability",
  "radix",
];

export const CARD_SKIN_KEYS: CardSkinKey[] = [...CARD_BASE_KEYS, ...CARD_TOPIC_KEYS];

export const WIDGET_KIND_ORDER: StatWidgetKind[] = [
  "solid3d",
  "vector2d",
  "plane2d",
  "units",
  "radix",
  "pie",
  "summary",
  "normal",
  "ttest",
  "regression",
];

export const SOLVER_BASE_KEYS: SolverBaseKey[] = [
  "assembly",
  "balance",
  "gridcore",
  "turbine",
  "server",
  "radar",
];

export const SOLVER_TOPIC_KEYS: SolverTopicKey[] = [
  "foundry",
  "quarry",
  "forge",
  "reactor",
  "hydro",
  "conveyor",
  "probability",
  "vennlab",
  "optics",
  "chronometer",
];

export const SOLVER_SKIN_KEYS: SolverSkinKey[] = [...SOLVER_BASE_KEYS, ...SOLVER_TOPIC_KEYS];
