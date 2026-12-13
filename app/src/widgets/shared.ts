// Tipe, preset, dan kontrak host bersama untuk 10 widget papan interaktif Mathra.

export type StatWidgetKind =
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

export interface BoardStatWidget {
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
  setOffscreenPaused?: (paused: boolean) => void;
}

export interface WidgetHost {
  dropScalarToBoard: (label: string, valStr: string, originWidget: BoardStatWidget) => Promise<void>;
  isDarkTheme: () => boolean;
}

export const WIDGET_TITLES: Record<StatWidgetKind, string> = {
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

export const PIE_PALETTE = [
  "#1DA8EB",
  "#0F8B6D",
  "#F59E0B",
  "#8B5CF6",
  "#EF4444",
  "#EC4899",
  "#06B6D4",
  "#6366F1",
];
export const PIE_PRESETS: Record<string, { label: string; value: number }[]> = {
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

export const computeAdaptiveSliderRange = (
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
