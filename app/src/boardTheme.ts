export type BoardTintPreset =
  | "neutral"
  | "sakura"
  | "sky"
  | "sage"
  | "lavender"
  | "warm"
  | "custom";

export interface BoardTintPresetInfo {
  id: Exclude<BoardTintPreset, "custom">;
  label: string;
  swatch: string;
  hue: number | null;
}

export const BOARD_TINT_PRESETS: BoardTintPresetInfo[] = [
  { id: "neutral", label: "Netral", swatch: "#64748b", hue: null },
  { id: "sakura", label: "Pink Sakura", swatch: "#f472b6", hue: 338 },
  { id: "sky", label: "Biru Langit", swatch: "#38bdf8", hue: 204 },
  { id: "sage", label: "Hijau Sage", swatch: "#34d399", hue: 152 },
  { id: "lavender", label: "Lavender", swatch: "#a78bfa", hue: 268 },
  { id: "warm", label: "Krem Kertas", swatch: "#fbbf24", hue: 38 },
];

export interface BoardCanvasPalette {
  canvasBg: string;
  gridMinor: string;
  gridMajor: string;
  dotColor: string;
  glowPrimary: string;
  glowSecondary: string;
  accentHex: string;
  cardBorderTint: string;
}

/** Extracts normalized hue `[0, 360)` from `#rgb` or `#rrggbb` hex strings. */
export function hexToHue(hex: string): number {
  const clean = hex.trim().replace(/^#/, "");
  let r = 0;
  let g = 0;
  let b = 0;
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    r = parseInt(clean[0] + clean[0], 16) / 255;
    g = parseInt(clean[1] + clean[1], 16) / 255;
    b = parseInt(clean[2] + clean[2], 16) / 255;
  } else if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    r = parseInt(clean.slice(0, 2), 16) / 255;
    g = parseInt(clean.slice(2, 4), 16) / 255;
    b = parseInt(clean.slice(4, 6), 16) / 255;
  } else {
    return 338;
  }
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  if (d < 1e-6) return 215;
  let h = 0;
  if (max === r) h = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) h = ((b - r) / d + 2) * 60;
  else h = ((r - g) / d + 4) * 60;
  return ((h % 360) + 360) % 360;
}

/** Converts HSL (`h` in 0..360, `s` and `l` in 0..100) to `#rrggbb`. */
export function hslToHex(h: number, s: number, l: number): string {
  const hn = ((h % 360) + 360) % 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;
  const c = (1 - Math.abs(2 * ln - 1)) * sn;
  const x = c * (1 - Math.abs(((hn / 60) % 2) - 1));
  const m = ln - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;
  if (hn < 60) [r, g, b] = [c, x, 0];
  else if (hn < 120) [r, g, b] = [x, c, 0];
  else if (hn < 180) [r, g, b] = [0, c, x];
  else if (hn < 240) [r, g, b] = [0, x, c];
  else if (hn < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const toHex = (v: number) =>
    Math.round(Math.max(0, Math.min(255, (v + m) * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Computes WCAG 2.1 contrast ratio between two `#rrggbb` colors. */
export function wcagContrastRatio(hexA: string, hexB: string): number {
  const lum = (hex: string) => {
    const c = hex.replace(/^#/, "");
    const rgb = [
      parseInt(c.slice(0, 2), 16) / 255,
      parseInt(c.slice(2, 4), 16) / 255,
      parseInt(c.slice(4, 6), 16) / 255,
    ].map((v) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)));
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const l1 = lum(hexA);
  const l2 = lum(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Derives a guaranteed-readable board canvas & ambient lighting palette from any preset or custom color.
 * Only the hue is taken from `customHex`, while saturation and lightness are clamped to WCAG-safe zones
 * so math cards, KaTeX, and SVG text never clash or wash out in Light or Dark mode.
 */
export function computeBoardPalette(
  preset: BoardTintPreset,
  customHex: string,
  mode: "light" | "dark",
  smoothLighting: boolean,
): BoardCanvasPalette {
  const isDark = mode === "dark";
  if (preset === "neutral") {
    return isDark
      ? {
          canvasBg: "#0F132B",
          gridMinor: "#1B234A",
          gridMajor: "#1E2750",
          dotColor: "rgba(139, 163, 214, 0.26)",
          glowPrimary: smoothLighting ? "rgba(56, 189, 248, 0.11)" : "transparent",
          glowSecondary: smoothLighting ? "rgba(129, 140, 248, 0.08)" : "transparent",
          accentHex: "#38bdf8",
          cardBorderTint: "",
        }
      : {
          canvasBg: "#EBF0F7",
          gridMinor: "#D4DFEE",
          gridMajor: "#C6D3E6",
          dotColor: "rgba(25, 34, 78, 0.30)",
          glowPrimary: smoothLighting ? "rgba(56, 189, 248, 0.12)" : "transparent",
          glowSecondary: smoothLighting ? "rgba(99, 102, 241, 0.08)" : "transparent",
          accentHex: "#0284c7",
          cardBorderTint: "",
        };
  }

  const presetInfo = BOARD_TINT_PRESETS.find((p) => p.id === preset);
  const h = preset === "custom" ? hexToHue(customHex) : (presetInfo?.hue ?? 338);
  const h2 = (h + 26) % 360;

  if (isDark) {
    return {
      canvasBg: hslToHex(h, 28, 10.5),
      gridMinor: hslToHex(h, 24, 16.2),
      gridMajor: hslToHex(h, 24, 20.5),
      dotColor: `hsla(${Math.round(h)}, 44%, 74%, 0.25)`,
      glowPrimary: smoothLighting ? `hsla(${Math.round(h)}, 78%, 58%, 0.16)` : "transparent",
      glowSecondary: smoothLighting ? `hsla(${Math.round(h2)}, 68%, 52%, 0.10)` : "transparent",
      accentHex: hslToHex(h, 78, 68),
      cardBorderTint: `hsla(${Math.round(h)}, 64%, 64%, 0.36)`,
    };
  }

  return {
    canvasBg: hslToHex(h, 48, 95.5),
    gridMinor: hslToHex(h, 34, 88.5),
    gridMajor: hslToHex(h, 32, 83.2),
    dotColor: `hsla(${Math.round(h)}, 32%, 34%, 0.26)`,
    glowPrimary: smoothLighting ? `hsla(${Math.round(h)}, 84%, 72%, 0.22)` : "transparent",
    glowSecondary: smoothLighting ? `hsla(${Math.round(h2)}, 74%, 76%, 0.15)` : "transparent",
    accentHex: hslToHex(h, 72, 46),
    cardBorderTint: `hsla(${Math.round(h)}, 58%, 54%, 0.34)`,
  };
}

export interface CardColorStyle {
  /** Base solid hex used for WCAG contrast checks & fallback background. */
  baseHex: string;
  /** Full CSS background (smooth radial ambient sheen + clamped base). */
  background: string;
  /** Luminous matching border color. */
  border: string;
  /** Soft outer ambient card shadow. */
  shadow: string;
  /** High-contrast header/title text color. */
  metaColor: string;
  /** Accent bar color (used on note left edge / top highlight). */
  accentHex: string;
}

const CARD_COLOR_HUES: Record<string, number> = {
  cyan: 200,
  emerald: 155,
  amber: 38,
  rose: 338,
  violet: 268,
};

/**
 * Generates a smooth-lit, high-contrast card surface palette from a preset name (`"rose"`, `"emerald"`, ...)
 * or ANY custom `#rrggbb` hex color (e.g. `#f472b6` pink). Saturation and lightness are clamped so
 * math formulas, KaTeX, and note text stay crisp and legible in both Light and Dark mode.
 */
export function computeCardColorStyle(
  colorTag: string | null | undefined,
  mode: "light" | "dark",
  smoothLighting: boolean,
): CardColorStyle | null {
  if (!colorTag || !colorTag.trim()) return null;
  const tag = colorTag.trim();
  const h =
    tag in CARD_COLOR_HUES
      ? CARD_COLOR_HUES[tag]
      : /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(tag)
        ? hexToHue(tag)
        : null;
  if (h === null) return null;

  const hInt = Math.round(h);
  const h2 = Math.round((h + 22) % 360);

  if (mode === "dark") {
    const baseHex = hslToHex(h, 30, 15.5);
    const background = smoothLighting
      ? `radial-gradient(125% 95% at 10% 0%, hsla(${hInt}, 82%, 56%, 0.24) 0%, hsla(${h2}, 68%, 48%, 0.08) 48%, transparent 82%), ${baseHex}`
      : baseHex;
    return {
      baseHex,
      background,
      border: `hsla(${hInt}, 72%, 62%, 0.62)`,
      shadow: `0 10px 26px -8px hsla(${hInt}, 76%, 44%, 0.34), inset 0 1px 0 hsla(${hInt}, 85%, 78%, 0.22)`,
      metaColor: hslToHex(h, 86, 76),
      accentHex: hslToHex(h, 80, 64),
    };
  }

  const baseHex = hslToHex(h, 52, 95.8);
  const background = smoothLighting
    ? `radial-gradient(125% 95% at 10% 0%, hsla(${hInt}, 86%, 72%, 0.28) 0%, hsla(${h2}, 74%, 76%, 0.10) 50%, transparent 84%), ${baseHex}`
    : baseHex;
  return {
    baseHex,
    background,
    border: `hsla(${hInt}, 64%, 48%, 0.50)`,
    shadow: `0 8px 22px -8px hsla(${hInt}, 68%, 45%, 0.24), inset 0 1px 0 rgba(255,255,255,0.75)`,
    metaColor: hslToHex(h, 76, 34),
    accentHex: hslToHex(h, 74, 46),
  };
}

export interface MethodCardAccent {
  /** Subtle matching outer frame border color. */
  border: string;
  /** Gentle outer glow around the floating step card. */
  shadow: string;
  /** Soft translucent wash applied ONLY to the top title bar (keeps inner SVG/KaTeX neutral). */
  headerTint: string;
  /** High-contrast title text color. */
  titleColor: string;
  /** Crisp core laser filament color for the branch wire. */
  beamColor: string;
  /** Soft outer halo glow for the branch wire. */
  beamGlow: string;
  /** True when derived from an explicit custom card color tag. */
  isCustom: boolean;
}

/**
 * Derives subtle outer-frame & branch-beam accents for a linked calculation-method card.
 * Keeps the inner SVG stage and KaTeX rows on their neutral high-contrast background so
 * mathematical highlights inside SVGs never clash with pink, green, or amber card themes.
 */
export function computeMethodCardAccent(
  colorTag: string | null | undefined,
  mode: "light" | "dark",
): MethodCardAccent {
  const tag = (colorTag ?? "").trim();
  const explicitHue =
    tag in CARD_COLOR_HUES
      ? CARD_COLOR_HUES[tag]
      : /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(tag)
        ? hexToHue(tag)
        : null;

  const isCustom = explicitHue !== null;
  const h = explicitHue ?? 200;
  const hInt = Math.round(h);

  if (mode === "dark") {
    return {
      border: `hsla(${hInt}, 76%, 64%, ${isCustom ? "0.62" : "0.42"})`,
      shadow: `0 12px 30px -10px hsla(${hInt}, 82%, 48%, ${isCustom ? "0.38" : "0.24"}), inset 0 1px 0 hsla(${hInt}, 90%, 78%, 0.24)`,
      headerTint: `linear-gradient(90deg, hsla(${hInt}, 82%, 56%, ${isCustom ? "0.22" : "0.13"}) 0%, hsla(${hInt}, 72%, 50%, 0.04) 72%, transparent 100%)`,
      titleColor: hslToHex(h, 88, 78),
      beamColor: hslToHex(h, 92, 68),
      beamGlow: `hsla(${hInt}, 92%, 62%, 0.28)`,
      isCustom,
    };
  }

  return {
    border: `hsla(${hInt}, 68%, 46%, ${isCustom ? "0.52" : "0.34"})`,
    shadow: `0 10px 24px -10px hsla(${hInt}, 72%, 44%, ${isCustom ? "0.24" : "0.16"}), inset 0 1px 0 rgba(255,255,255,0.85)`,
    headerTint: `linear-gradient(90deg, hsla(${hInt}, 84%, 64%, ${isCustom ? "0.18" : "0.10"}) 0%, hsla(${hInt}, 76%, 72%, 0.03) 72%, transparent 100%)`,
    titleColor: hslToHex(h, 76, 25),
    beamColor: hslToHex(h, 80, 44),
    beamGlow: `hsla(${hInt}, 84%, 52%, 0.22)`,
    isCustom,
  };
}

export type CardVisualShape =
  | "atom"
  | "op"
  | "equation"
  | "system"
  | "function"
  | "matrix"
  | "answer"
  | "note";

export const CARD_SHAPE_LABELS: Record<CardVisualShape, string> = {
  atom: "bilangan",
  op: "operasi",
  equation: "persamaan",
  system: "sistem",
  function: "fungsi",
  matrix: "matriks",
  answer: "hasil",
  note: "catatan",
};

/**
 * Classifies a board card's visual silhouette so cards smoothly morph shape as they evolve
 * (e.g. a single number capsule `360` evolving into a KABATAKU expression `360 + 2 * 5`, equation,
 * function curve card, matrix bracket card, or sticky note).
 */
export function classifyCardShape(
  block: { expression: string; is_note?: boolean; is_answer?: boolean },
  ev?: { is_matrix?: boolean; is_system?: boolean; status?: string } | null,
): CardVisualShape {
  if (block.is_note) return "note";
  if (block.is_answer) return "answer";
  const expr = (block.expression || "").trim();
  if (ev?.is_matrix || /\\begin\{[pbvBV]?matrix\}/.test(expr)) return "matrix";
  if (ev?.is_system || (expr.includes(";") && expr.includes("="))) return "system";
  if (
    ev?.status === "function_x" ||
    /^\s*(y'|dy\/dx|\\frac\{dy\}\{dx\})\s*=/.test(expr) ||
    /\\(int|lim|frac\{d\}\{d[a-zA-Z]\})/.test(expr)
  ) {
    return "function";
  }
  if (
    (expr.includes("=") && !expr.includes("\\sum") && !expr.includes("\\prod")) ||
    /[<>]|\\le\b|\\ge\b|\\leq\b|\\geq\b/.test(expr)
  ) {
    return "equation";
  }
  if (/^\s*-?\d+(?:\.\d+)?\s*$/.test(expr)) {
    return "atom";
  }
  return "op";
}
