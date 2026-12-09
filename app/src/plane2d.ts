/**
 * Interactive 2D Plane Geometry (Bangun Datar + Pythagoras)
 * and 2D Vector / Coordinate Geometry SVG Engine for Mathra.
 */

import type { SolidLengthUnit } from "./solid3d";

export type Plane2DKind = "pythagoras" | "circle" | "trapezoid" | "parallelogram" | "kite";
export type PythagorasSolveMode = "c" | "a" | "b";

export function getPythagorasParamDefs(mode: PythagorasSolveMode): Plane2DParamDef[] {
  if (mode === "a") {
    return [
      { key: "c", label: "Sisi miring c", min: 1.5, max: 24, step: 0.5, defaultVal: 5 },
      { key: "b", label: "Tinggi b", min: 0.5, max: 20, step: 0.5, defaultVal: 4 },
    ];
  }
  if (mode === "b") {
    return [
      { key: "c", label: "Sisi miring c", min: 1.5, max: 24, step: 0.5, defaultVal: 5 },
      { key: "a", label: "Alas a", min: 0.5, max: 20, step: 0.5, defaultVal: 3 },
    ];
  }
  return PLANE2D_SPECS.pythagoras.params;
}

export interface Plane2DParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
  isAngle?: boolean;
  isRatio?: boolean;
}

export interface Plane2DSpec {
  kind: Plane2DKind;
  name: string;
  params: Plane2DParamDef[];
}

export const PLANE2D_SPECS: Record<Plane2DKind, Plane2DSpec> = {
  pythagoras: {
    kind: "pythagoras",
    name: "Pythagoras",
    params: [
      { key: "a", label: "Alas a", min: 1, max: 16, step: 0.5, defaultVal: 3 },
      { key: "b", label: "Tinggi b", min: 1, max: 16, step: 0.5, defaultVal: 4 },
    ],
  },
  circle: {
    kind: "circle",
    name: "Lingkaran",
    params: [
      { key: "r", label: "Jari-jari r", min: 1, max: 20, step: 0.5, defaultVal: 7 },
      { key: "deg", label: "Sudut θ (°)", min: 5, max: 360, step: 5, defaultVal: 90, isAngle: true },
    ],
  },
  trapezoid: {
    kind: "trapezoid",
    name: "Trapesium",
    params: [
      { key: "a", label: "Sisi atas a", min: 1, max: 20, step: 0.5, defaultVal: 6 },
      { key: "b", label: "Sisi bawah b", min: 1, max: 20, step: 0.5, defaultVal: 10 },
      { key: "t", label: "Tinggi t", min: 1, max: 16, step: 0.5, defaultVal: 4 },
    ],
  },
  parallelogram: {
    kind: "parallelogram",
    name: "Jajar Genjang",
    params: [
      { key: "a", label: "Alas a", min: 1, max: 20, step: 0.5, defaultVal: 8 },
      { key: "t", label: "Tinggi t", min: 1, max: 16, step: 0.5, defaultVal: 5 },
      { key: "shift", label: "Geser s", min: 0.5, max: 12, step: 0.5, defaultVal: 3 },
    ],
  },
  kite: {
    kind: "kite",
    name: "Layang-layang",
    params: [
      { key: "d1", label: "Diagonal d₁", min: 1, max: 20, step: 0.5, defaultVal: 8 },
      { key: "d2", label: "Diagonal d₂", min: 1, max: 20, step: 0.5, defaultVal: 10 },
      { key: "split", label: "Posisi atas", min: 0.2, max: 0.5, step: 0.05, defaultVal: 0.35, isRatio: true },
    ],
  },
};

export function defaultPlane2DParams(kind: Plane2DKind): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of PLANE2D_SPECS[kind].params) {
    out[p.key] = p.defaultVal;
  }
  return out;
}

function fmtNum(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  const r = Number(v.toFixed(digits));
  return String(r);
}

/** Simplifies √n for positive integer n into exact LaTeX (e.g. 25 -> "5", 20 -> "2\\sqrt{5}"). */
function simplifyIntSqrtLatex(n: number): { latex: string; plain: string } {
  if (n <= 0) return { latex: "0", plain: "0" };
  let out = 1;
  let rem = n;
  for (let d = 2; d * d <= rem; d++) {
    while (rem % (d * d) === 0) {
      out *= d;
      rem = Math.floor(rem / (d * d));
    }
  }
  if (rem === 1) return { latex: String(out), plain: String(out) };
  if (out === 1) return { latex: `\\sqrt{${rem}}`, plain: `sqrt(${rem})` };
  return { latex: `${out}\\sqrt{${rem}}`, plain: `${out}*sqrt(${rem})` };
}

function formatExactHypotenuse(a: number, b: number): { latex: string; plain: string; numeric: number } {
  const numeric = Math.hypot(a, b);
  if (Number.isInteger(a) && Number.isInteger(b)) {
    const sq = a * a + b * b;
    const s = simplifyIntSqrtLatex(sq);
    return { latex: s.latex, plain: s.plain, numeric };
  }
  // Support half-integers cleanly (e.g. 1.5, 2 -> scale by 2).
  if (Number.isInteger(a * 2) && Number.isInteger(b * 2)) {
    const sq4 = Math.round(4 * (a * a + b * b));
    const root = Math.round(Math.sqrt(sq4));
    if (root * root === sq4) {
      const val = root / 2;
      return { latex: fmtNum(val, 2), plain: fmtNum(val, 2), numeric };
    }
  }
  return { latex: fmtNum(numeric, 3), plain: `sqrt(${fmtNum(a)}^2 + ${fmtNum(b)}^2)`, numeric };
}

function formatExactDiffSqrt(c: number, leg: number): { latex: string; plain: string; numeric: number } {
  const diff = c * c - leg * leg;
  if (diff <= 0) return { latex: "0", plain: "0", numeric: 0 };
  const numeric = Math.sqrt(diff);
  if (Number.isInteger(c) && Number.isInteger(leg)) {
    const sq = Math.round(diff);
    const s = simplifyIntSqrtLatex(sq);
    return { latex: s.latex, plain: s.plain, numeric };
  }
  if (Number.isInteger(c * 2) && Number.isInteger(leg * 2)) {
    const sq4 = Math.round(4 * diff);
    const root = Math.round(Math.sqrt(sq4));
    if (root * root === sq4) {
      const val = root / 2;
      return { latex: fmtNum(val, 2), plain: fmtNum(val, 2), numeric };
    }
  }
  return { latex: fmtNum(numeric, 3), plain: `sqrt(${fmtNum(c)}^2 - ${fmtNum(leg)}^2)`, numeric };
}

export interface Plane2DMetricCard {
  label: string;
  latex: string;
  sub?: string;
}

export interface Plane2DMetrics {
  valid?: boolean;
  error?: string;
  area: number;
  perimeter: number;
  primaryCardExpr: string;
  primaryCardLabel: string;
  areaCardExpr: string;
  perimeterCardExpr: string;
  cards: Plane2DMetricCard[];
  stepsLatex: { desc: string; latex: string }[];
}

export function computePlane2DMetrics(
  kind: Plane2DKind,
  params: Record<string, number>,
  unit: SolidLengthUnit = "cm",
  opts: { pythMode?: PythagorasSolveMode } = {},
): Plane2DMetrics {
  const u = `\\text{${unit}}`;
  const u2 = `\\text{${unit}}^2`;

  if (kind === "pythagoras") {
    const pythMode: PythagorasSolveMode = opts.pythMode ?? "c";

    if (pythMode === "a" || pythMode === "b") {
      const c = Math.max(0.01, params.c ?? 5);
      const known = Math.max(0.01, pythMode === "a" ? (params.b ?? 4) : (params.a ?? 3));
      const knownName = pythMode === "a" ? "b" : "a";
      const targetName = pythMode;
      const targetTitle = pythMode === "a" ? "Sisi alas (a)" : "Sisi tinggi (b)";

      if (c <= known + 1e-9) {
        return {
          valid: false,
          error: `Sisi miring c (${fmtNum(c)}) harus lebih panjang dari sisi ${knownName} (${fmtNum(known)}).`,
          area: 0,
          perimeter: 0,
          primaryCardExpr: "",
          primaryCardLabel: `→ Sisi ${targetName}`,
          areaCardExpr: "",
          perimeterCardExpr: "",
          cards: [
            { label: targetTitle, latex: "\\text{Tidak valid}", sub: `Syarat: c > ${knownName}` },
            { label: "Luas (L)", latex: "—", sub: `Perbesar c atau kecilkan ${knownName}` },
            { label: "Keliling", latex: "—", sub: "Segitiga tidak terbentuk" },
          ],
          stepsLatex: [
            {
              desc: "Syarat segitiga siku-siku",
              latex: `c > ${knownName}\\;\\text{(saat ini } ${fmtNum(c)} \\le ${fmtNum(known)}\\text{)}`,
            },
          ],
        };
      }

      const leg = formatExactDiffSqrt(c, known);
      const a = pythMode === "a" ? leg.numeric : known;
      const b = pythMode === "b" ? leg.numeric : known;
      const area = 0.5 * a * b;
      const perimeter = a + b + c;
      const alpha = (Math.atan2(b, a) * 180) / Math.PI;
      const beta = 90 - alpha;

      return {
        valid: true,
        area,
        perimeter,
        primaryCardExpr: `sqrt(${fmtNum(c)}^2 - ${fmtNum(known)}^2)`,
        primaryCardLabel: `→ Sisi ${targetName}`,
        areaCardExpr: `1/2 * ${fmtNum(a, 3)} * ${fmtNum(b, 3)}`,
        perimeterCardExpr: `${fmtNum(a, 3)} + ${fmtNum(b, 3)} + ${fmtNum(c)}`,
        cards: [
          {
            label: targetTitle,
            latex: `${leg.latex}\\,${u}`,
            sub: leg.latex.includes("sqrt") ? `≈ ${fmtNum(leg.numeric, 3)} ${unit}` : `Triple eksak`,
          },
          {
            label: "Luas (L)",
            latex: `${fmtNum(area, 2)}\\,${u2}`,
            sub: `½ × ${fmtNum(a, 2)} × ${fmtNum(b, 2)}`,
          },
          {
            label: "Keliling & Sudut",
            latex: `${fmtNum(perimeter, 2)}\\,${u}`,
            sub: `α=${fmtNum(alpha, 1)}°, β=${fmtNum(beta, 1)}°`,
          },
        ],
        stepsLatex: [
          {
            desc: `Balik rumus Pythagoras untuk mencari sisi ${targetName}`,
            latex: `${targetName}^2 = c^2 - ${knownName}^2 = ${fmtNum(c)}^2 - ${fmtNum(known)}^2 = ${fmtNum(c * c)} - ${fmtNum(known * known)} = ${fmtNum(c * c - known * known)}`,
          },
          {
            desc: `Akar kuadrat sisi ${targetName}`,
            latex: `${targetName} = \\sqrt{${fmtNum(c * c - known * known)}} = ${leg.latex}\\,${u} \\approx ${fmtNum(leg.numeric, 3)}\\,${u}`,
          },
          {
            desc: "Luas & Keliling segitiga siku-siku",
            latex: `L = \\frac{1}{2}(${fmtNum(a, 2)})(${fmtNum(b, 2)}) = ${fmtNum(area, 2)}\\,${u2}, \\quad K = ${fmtNum(perimeter, 2)}\\,${u}`,
          },
        ],
      };
    }

    const a = Math.max(0.01, params.a ?? 3);
    const b = Math.max(0.01, params.b ?? 4);
    const hyp = formatExactHypotenuse(a, b);
    const c = hyp.numeric;
    const area = 0.5 * a * b;
    const perimeter = a + b + c;
    const alpha = (Math.atan2(b, a) * 180) / Math.PI;
    const beta = 90 - alpha;

    return {
      valid: true,
      area,
      perimeter,
      primaryCardExpr: `sqrt(${fmtNum(a)}^2 + ${fmtNum(b)}^2)`,
      primaryCardLabel: "→ Sisi c",
      areaCardExpr: `1/2 * ${fmtNum(a)} * ${fmtNum(b)}`,
      perimeterCardExpr: `${fmtNum(a)} + ${fmtNum(b)} + ${hyp.plain}`,
      cards: [
        {
          label: "Sisi miring (c)",
          latex: `${hyp.latex}\\,${u}`,
          sub: hyp.latex.includes("sqrt") ? `≈ ${fmtNum(c, 3)} ${unit}` : `Triple eksak`,
        },
        {
          label: "Luas (L)",
          latex: `${fmtNum(area, 2)}\\,${u2}`,
          sub: `½ × ${fmtNum(a)} × ${fmtNum(b)}`,
        },
        {
          label: "Keliling & Sudut",
          latex: `${fmtNum(perimeter, 2)}\\,${u}`,
          sub: `α=${fmtNum(alpha, 1)}°, β=${fmtNum(beta, 1)}°`,
        },
      ],
      stepsLatex: [
        {
          desc: "Teorema Pythagoras",
          latex: `c^2 = a^2 + b^2 = ${fmtNum(a)}^2 + ${fmtNum(b)}^2 = ${fmtNum(a * a)} + ${fmtNum(b * b)} = ${fmtNum(a * a + b * b)}`,
        },
        {
          desc: "Akar kuadrat sisi miring c",
          latex: `c = \\sqrt{${fmtNum(a * a + b * b)}} = ${hyp.latex}\\,${u} \\approx ${fmtNum(c, 3)}\\,${u}`,
        },
        {
          desc: "Luas & Keliling segitiga siku-siku",
          latex: `L = \\frac{1}{2}(${fmtNum(a)})(${fmtNum(b)}) = ${fmtNum(area, 2)}\\,${u2}, \\quad K = ${fmtNum(perimeter, 2)}\\,${u}`,
        },
      ],
    };
  }

  if (kind === "circle") {
    const r = Math.max(0.01, params.r ?? 7);
    const deg = Math.min(360, Math.max(1, params.deg ?? 90));
    const frac = deg / 360;
    const fullArea = Math.PI * r * r;
    const fullCirc = 2 * Math.PI * r;
    const sectorArea = frac * fullArea;
    const arcLen = frac * fullCirc;
    const sectorAreaPi = frac * r * r;
    const arcPi = frac * 2 * r;

    return {
      area: sectorArea,
      perimeter: arcLen + (deg < 360 ? 2 * r : 0),
      primaryCardExpr: `(${fmtNum(deg)}/360) * 2 * pi * ${fmtNum(r)}`,
      primaryCardLabel: "→ Busur",
      areaCardExpr: `(${fmtNum(deg)}/360) * pi * ${fmtNum(r)}^2`,
      perimeterCardExpr: `2 * pi * ${fmtNum(r)}`,
      cards: [
        {
          label: `Luas Juring (${fmtNum(deg, 0)}°)`,
          latex: `${fmtNum(sectorArea, 2)}\\,${u2}`,
          sub: `${fmtNum(sectorAreaPi, 2)}π ${unit}²`,
        },
        {
          label: "Panjang Busur",
          latex: `${fmtNum(arcLen, 2)}\\,${u}`,
          sub: `${fmtNum(arcPi, 2)}π ${unit}`,
        },
        {
          label: "Lingkaran Penuh",
          latex: `L=${fmtNum(fullArea, 1)}\\,${u2}`,
          sub: `K = ${fmtNum(fullCirc, 2)} ${unit}`,
        },
      ],
      stepsLatex: [
        {
          desc: "Luas juring (proporsi sudut θ/360°)",
          latex: `L_{\\text{juring}} = \\frac{${fmtNum(deg)}^\\circ}{360^\\circ} \\cdot \\pi (${fmtNum(r)})^2 = ${fmtNum(sectorAreaPi, 2)}\\pi \\approx ${fmtNum(sectorArea, 2)}\\,${u2}`,
        },
        {
          desc: "Panjang busur lingkaran",
          latex: `s = \\frac{${fmtNum(deg)}^\\circ}{360^\\circ} \\cdot 2\\pi (${fmtNum(r)}) = ${fmtNum(arcPi, 2)}\\pi \\approx ${fmtNum(arcLen, 2)}\\,${u}`,
        },
      ],
    };
  }

  if (kind === "trapezoid") {
    const a = Math.max(0.01, params.a ?? 6);
    const b = Math.max(0.01, params.b ?? 10);
    const t = Math.max(0.01, params.t ?? 4);
    const dx = Math.abs(b - a) / 2;
    const slant = Math.hypot(dx, t);
    const area = 0.5 * (a + b) * t;
    const perimeter = a + b + 2 * slant;

    return {
      area,
      perimeter,
      primaryCardExpr: `((${fmtNum(a)} + ${fmtNum(b)}) / 2) * ${fmtNum(t)}`,
      primaryCardLabel: "→ Luas",
      areaCardExpr: `((${fmtNum(a)} + ${fmtNum(b)}) / 2) * ${fmtNum(t)}`,
      perimeterCardExpr: `${fmtNum(a)} + ${fmtNum(b)} + 2 * sqrt(${fmtNum(dx)}^2 + ${fmtNum(t)}^2)`,
      cards: [
        {
          label: "Luas (L)",
          latex: `${fmtNum(area, 2)}\\,${u2}`,
          sub: `½(${fmtNum(a)}+${fmtNum(b)})×${fmtNum(t)}`,
        },
        {
          label: "Sisi miring (s)",
          latex: `${fmtNum(slant, 2)}\\,${u}`,
          sub: `√(${fmtNum(dx, 2)}² + ${fmtNum(t)}²)`,
        },
        {
          label: "Keliling (K)",
          latex: `${fmtNum(perimeter, 2)}\\,${u}`,
          sub: `a + b + 2s`,
        },
      ],
      stepsLatex: [
        {
          desc: "Luas trapesium (rata-rata sisi sejajar × tinggi)",
          latex: `L = \\frac{a + b}{2} \\cdot t = \\frac{${fmtNum(a)} + ${fmtNum(b)}}{2} \\cdot ${fmtNum(t)} = ${fmtNum(area, 2)}\\,${u2}`,
        },
        {
          desc: "Sisi miring (sama kaki) & Keliling",
          latex: `s = \\sqrt{\\left(\\frac{|b-a|}{2}\\right)^2 + t^2} \\approx ${fmtNum(slant, 2)}\\,${u}, \\quad K \\approx ${fmtNum(perimeter, 2)}\\,${u}`,
        },
      ],
    };
  }

  if (kind === "parallelogram") {
    const a = Math.max(0.01, params.a ?? 8);
    const t = Math.max(0.01, params.t ?? 5);
    const shift = Math.max(0.01, params.shift ?? 3);
    const slant = Math.hypot(shift, t);
    const area = a * t;
    const perimeter = 2 * (a + slant);

    return {
      area,
      perimeter,
      primaryCardExpr: `${fmtNum(a)} * ${fmtNum(t)}`,
      primaryCardLabel: "→ Luas",
      areaCardExpr: `${fmtNum(a)} * ${fmtNum(t)}`,
      perimeterCardExpr: `2 * (${fmtNum(a)} + sqrt(${fmtNum(shift)}^2 + ${fmtNum(t)}^2))`,
      cards: [
        {
          label: "Luas (L)",
          latex: `${fmtNum(area, 2)}\\,${u2}`,
          sub: `alas × tinggi`,
        },
        {
          label: "Sisi miring (b)",
          latex: `${fmtNum(slant, 2)}\\,${u}`,
          sub: `√(${fmtNum(shift)}² + ${fmtNum(t)}²)`,
        },
        {
          label: "Keliling (K)",
          latex: `${fmtNum(perimeter, 2)}\\,${u}`,
          sub: `2(a + b)`,
        },
      ],
      stepsLatex: [
        {
          desc: "Potong segitiga kiri & geser ke kanan menjadi persegi panjang",
          latex: `L = a \\cdot t = ${fmtNum(a)} \\cdot ${fmtNum(t)} = ${fmtNum(area, 2)}\\,${u2}`,
        },
        {
          desc: "Sisi miring & Keliling",
          latex: `b = \\sqrt{${fmtNum(shift)}^2 + ${fmtNum(t)}^2} \\approx ${fmtNum(slant, 2)}\\,${u}, \\quad K = 2(a+b) \\approx ${fmtNum(perimeter, 2)}\\,${u}`,
        },
      ],
    };
  }

  // Kite / Rhombus
  const d1 = Math.max(0.01, params.d1 ?? 8);
  const d2 = Math.max(0.01, params.d2 ?? 10);
  const split = Math.min(0.5, Math.max(0.15, params.split ?? 0.35));
  const topPart = d2 * split;
  const botPart = d2 * (1 - split);
  const halfD1 = d1 / 2;
  const s1 = Math.hypot(halfD1, topPart);
  const s2 = Math.hypot(halfD1, botPart);
  const area = 0.5 * d1 * d2;
  const perimeter = 2 * (s1 + s2);
  const isRhombus = Math.abs(split - 0.5) < 0.01;

  return {
    area,
    perimeter,
    primaryCardExpr: `1/2 * ${fmtNum(d1)} * ${fmtNum(d2)}`,
    primaryCardLabel: "→ Luas",
    areaCardExpr: `1/2 * ${fmtNum(d1)} * ${fmtNum(d2)}`,
    perimeterCardExpr: `2 * (sqrt(${fmtNum(halfD1)}^2 + ${fmtNum(topPart)}^2) + sqrt(${fmtNum(halfD1)}^2 + ${fmtNum(botPart)}^2))`,
    cards: [
      {
        label: "Luas (L)",
        latex: `${fmtNum(area, 2)}\\,${u2}`,
        sub: isRhombus ? "Belah ketupat (½ d₁·d₂)" : "½ × d₁ × d₂",
      },
      {
        label: "Sisi atas / bawah",
        latex: `${fmtNum(s1, 2)} / ${fmtNum(s2, 2)}`,
        sub: isRhombus ? "4 sisi sama panjang" : `unit: ${unit}`,
      },
      {
        label: "Keliling (K)",
        latex: `${fmtNum(perimeter, 2)}\\,${u}`,
        sub: `2(s₁ + s₂)`,
      },
    ],
    stepsLatex: [
      {
        desc: isRhombus ? "Luas belah ketupat (d₁ ⊥ d₂)" : "Luas layang-layang (d₁ ⊥ d₂)",
        latex: `L = \\frac{1}{2} d_1 \\cdot d_2 = \\frac{1}{2}(${fmtNum(d1)})(${fmtNum(d2)}) = ${fmtNum(area, 2)}\\,${u2}`,
      },
      {
        desc: "Keliling dari 4 segitiga siku-siku di pusat diagonal",
        latex: `K = 2(s_1 + s_2) = 2(${fmtNum(s1, 2)} + ${fmtNum(s2, 2)}) \\approx ${fmtNum(perimeter, 2)}\\,${u}`,
      },
    ],
  };
}

function escSvg(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Renders an auto-fitted, blueprint-styled interactive SVG diagram for 2D shapes.
 */
export function renderPlane2DSvg(
  kind: Plane2DKind,
  params: Record<string, number>,
  unit: SolidLengthUnit,
  opts: { showSquares?: boolean; pythMode?: PythagorasSolveMode } = {},
): string {
  const W = 360;
  const H = 250;

  if (kind === "pythagoras") {
    const pythMode: PythagorasSolveMode = opts.pythMode ?? "c";
    let a = Math.max(0.5, params.a ?? 3);
    let b = Math.max(0.5, params.b ?? 4);
    let cNum = Math.hypot(a, b);
    if (pythMode === "a") {
      const cIn = Math.max(0.5, params.c ?? 5);
      b = Math.max(0.5, params.b ?? 4);
      if (cIn <= b + 1e-9) {
        return `<svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/><text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" font-size="13" font-weight="700" fill="#d97706">Sisi miring c harus lebih panjang dari b</text><text x="${W / 2}" y="${H / 2 + 16}" text-anchor="middle" font-size="11.5" font-family="var(--font-mono)" fill="var(--ink-muted)">c = ${escSvg(fmtNum(cIn))} ≤ b = ${escSvg(fmtNum(b))}</text></svg>`;
      }
      cNum = cIn;
      a = Math.sqrt(cIn * cIn - b * b);
    } else if (pythMode === "b") {
      const cIn = Math.max(0.5, params.c ?? 5);
      a = Math.max(0.5, params.a ?? 3);
      if (cIn <= a + 1e-9) {
        return `<svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/><text x="${W / 2}" y="${H / 2 - 6}" text-anchor="middle" font-size="13" font-weight="700" fill="#d97706">Sisi miring c harus lebih panjang dari a</text><text x="${W / 2}" y="${H / 2 + 16}" text-anchor="middle" font-size="11.5" font-family="var(--font-mono)" fill="var(--ink-muted)">c = ${escSvg(fmtNum(cIn))} ≤ a = ${escSvg(fmtNum(a))}</text></svg>`;
      }
      cNum = cIn;
      b = Math.sqrt(cIn * cIn - a * a);
    }
    const showSquares = opts.showSquares ?? true;
    const hyp = { numeric: cNum };

    // Triangle vertices in math coordinates (y-up):
    // Right angle at O(0, 0), A(a, 0), B(0, b)
    // Outward squares:
    //   on a (bottom): (0,0)-(a,0)-(a,-a)-(0,-a)
    //   on b (left):   (0,0)-(0,b)-(-b,b)-(-b,0)
    //   on c (hyp):    from B(0,b) to A(a,0), outward normal = (b, a)
    //     C1 = (a + b, a), C2 = (b, b + a)
    const pts: [number, number][] = [
      [0, 0],
      [a, 0],
      [0, b],
    ];
    if (showSquares) {
      pts.push([0, -a], [a, -a], [-b, 0], [-b, b], [a + b, a], [b, a + b]);
    }
    const minX = Math.min(...pts.map((p) => p[0]));
    const maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1]));
    const maxY = Math.max(...pts.map((p) => p[1]));
    const pad = 26;
    const spanX = Math.max(1e-3, maxX - minX);
    const spanY = Math.max(1e-3, maxY - minY);
    const scale = Math.min((W - pad * 2) / spanX, (H - pad * 2) / spanY);
    const ox = (W - spanX * scale) / 2 - minX * scale;
    const oy = (H + spanY * scale) / 2 + minY * scale;
    const px = (x: number) => ox + x * scale;
    const py = (y: number) => oy - y * scale;

    const polyStr = (arr: [number, number][]) =>
      arr.map(([x, y]) => `${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(" ");

    const squaresHtml = showSquares
      ? `
        <polygon points="${polyStr([[0, 0], [a, 0], [a, -a], [0, -a]])}"
                 fill="rgba(29, 168, 235, 0.16)" stroke="#0284c7" stroke-width="1.4"/>
        <text x="${px(a / 2).toFixed(1)}" y="${(py(-a / 2) + 4).toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" font-family="var(--font-mono)" fill="#0284c7">a² = ${escSvg(fmtNum(a * a))}</text>

        <polygon points="${polyStr([[0, 0], [0, b], [-b, b], [-b, 0]])}"
                 fill="rgba(245, 158, 11, 0.16)" stroke="#d97706" stroke-width="1.4"/>
        <text x="${px(-b / 2).toFixed(1)}" y="${(py(b / 2) - 4).toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" fill="#d97706">b = ${escSvg(fmtNum(b))} ${escSvg(unit)}</text>
        <text x="${px(-b / 2).toFixed(1)}" y="${(py(b / 2) + 11).toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" font-family="var(--font-mono)" fill="#d97706">b² = ${escSvg(fmtNum(b * b))}</text>

        <polygon points="${polyStr([[a, 0], [0, b], [b, a + b], [a + b, a]])}"
                 fill="rgba(16, 185, 129, 0.18)" stroke="#10b981" stroke-width="1.6"/>
        <text x="${px((a + b) / 2 + b * 0.15).toFixed(1)}" y="${(py((a + b) / 2 + a * 0.15) + 4).toFixed(1)}" text-anchor="middle"
              font-size="11.5" font-weight="700" font-family="var(--font-mono)" fill="#059669">c² = ${escSvg(fmtNum(a * a + b * b))}</text>
      `
      : "";

    const ra = Math.min(14, Math.min(a, b) * scale * 0.28);
    const rightAnglePath = `M ${(px(0) + ra).toFixed(1)} ${py(0).toFixed(1)} L ${(px(0) + ra).toFixed(1)} ${(py(0) - ra).toFixed(1)} L ${px(0).toFixed(1)} ${(py(0) - ra).toFixed(1)}`;
    const cLabel = `c = ${fmtNum(hyp.numeric, 2)} ${unit}`;
    const bSideLabelHtml = showSquares
      ? ""
      : `<text x="${(px(0) - 10).toFixed(1)}" y="${(py(b / 2) + 4).toFixed(1)}" text-anchor="end" font-size="11" font-weight="700" fill="#d97706">b = ${escSvg(fmtNum(b))} ${escSvg(unit)}</text>`;

    return `
      <svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        ${squaresHtml}
        <polygon points="${polyStr([[0, 0], [a, 0], [0, b]])}"
                 fill="rgba(99, 102, 241, 0.14)" stroke="var(--ink-indigo)" stroke-width="2.2" stroke-linejoin="round"/>
        <path d="${rightAnglePath}" fill="none" stroke="var(--ink-indigo)" stroke-width="1.5"/>
        <text x="${px(a / 2).toFixed(1)}" y="${(py(0) + (showSquares ? 13 : 16)).toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" fill="#0284c7">a = ${escSvg(fmtNum(a))} ${escSvg(unit)}</text>
        ${bSideLabelHtml}
        <text x="${(px(a / 2) + 10).toFixed(1)}" y="${(py(b / 2) - 5).toFixed(1)}" text-anchor="start"
              font-size="11.5" font-weight="700" fill="#059669">${escSvg(cLabel)}</text>
      </svg>
    `;
  }

  if (kind === "circle") {
    const rVal = Math.max(0.5, params.r ?? 7);
    const deg = Math.min(360, Math.max(1, params.deg ?? 90));
    const cx = W / 2;
    const cy = H / 2 + 4;
    const R = 88;
    const rad = (deg * Math.PI) / 180;
    const ex = cx + R * Math.cos(-rad);
    const ey = cy + R * Math.sin(-rad);
    const largeArc = deg > 180 ? 1 : 0;
    const sectorPath =
      deg >= 359.5
        ? `M ${cx + R} ${cy} A ${R} ${R} 0 1 0 ${cx - R} ${cy} A ${R} ${R} 0 1 0 ${cx + R} ${cy} Z`
        : `M ${cx} ${cy} L ${cx + R} ${cy} A ${R} ${R} 0 ${largeArc} 0 ${ex.toFixed(1)} ${ey.toFixed(1)} Z`;
    const arcPath =
      deg >= 359.5
        ? `M ${cx + R} ${cy} A ${R} ${R} 0 1 0 ${cx - R} ${cy} A ${R} ${R} 0 1 0 ${cx + R} ${cy}`
        : `M ${cx + R} ${cy} A ${R} ${R} 0 ${largeArc} 0 ${ex.toFixed(1)} ${ey.toFixed(1)}`;
    const aR = 24;
    const ax = cx + aR * Math.cos(-rad);
    const ay = cy + aR * Math.sin(-rad);
    const angleArc =
      deg >= 359.5
        ? ""
        : `<path d="M ${cx + aR} ${cy} A ${aR} ${aR} 0 ${largeArc} 0 ${ax.toFixed(1)} ${ay.toFixed(1)}" fill="none" stroke="#f59e0b" stroke-width="2"/>`;
    const midRad = rad / 2;
    const lblX = cx + (aR + 18) * Math.cos(-midRad);
    const lblY = cy + (aR + 18) * Math.sin(-midRad) + 4;

    return `
      <svg class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" data-circle-cx="${cx}" data-circle-cy="${cy}">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="rgba(29, 168, 235, 0.05)" stroke="var(--line-strong)" stroke-width="1.5" stroke-dasharray="4 3"/>
        <path d="${sectorPath}" fill="rgba(16, 185, 129, 0.2)" stroke="#10b981" stroke-width="1.6"/>
        <path d="${arcPath}" fill="none" stroke="#0284c7" stroke-width="3.4" stroke-linecap="round"/>
        ${angleArc}
        <line x1="${cx}" y1="${cy}" x2="${cx + R}" y2="${cy}" stroke="var(--ink-indigo)" stroke-width="1.8"/>
        <line x1="${cx}" y1="${cy}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="var(--ink-indigo)" stroke-width="1.8"/>
        <circle cx="${cx}" cy="${cy}" r="3.5" fill="var(--ink-indigo)"/>
        <text x="${(cx + R / 2).toFixed(1)}" y="${(cy + 16).toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" fill="var(--ink-indigo)">r = ${escSvg(fmtNum(rVal))} ${escSvg(unit)}</text>
        <text x="${lblX.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle"
              font-size="11" font-weight="700" fill="#d97706">${escSvg(fmtNum(deg, 0))}°</text>
        <g class="geo-drag-handle" data-p2d-knob="deg" style="cursor:grab">
          <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="13" fill="rgba(2,132,199,0.18)"/>
          <circle cx="${ex.toFixed(1)}" cy="${ey.toFixed(1)}" r="6" fill="#0284c7" stroke="#ffffff" stroke-width="2"/>
        </g>
        <text x="${W - 12}" y="${H - 10}" text-anchor="end" font-size="9.5" fill="var(--ink-muted)">Seret titik biru untuk ubah sudut θ</text>
      </svg>
    `;
  }

  if (kind === "trapezoid") {
    const a = Math.max(0.5, params.a ?? 6);
    const b = Math.max(0.5, params.b ?? 10);
    const t = Math.max(0.5, params.t ?? 4);
    const maxW = Math.max(a, b);
    const scale = Math.min(250 / maxW, 150 / t);
    const topW = a * scale;
    const botW = b * scale;
    const hPx = t * scale;
    const cx = W / 2;
    const botY = H / 2 + hPx / 2 + 6;
    const topY = botY - hPx;
    const p1 = [cx - botW / 2, botY];
    const p2 = [cx + botW / 2, botY];
    const p3 = [cx + topW / 2, topY];
    const p4 = [cx - topW / 2, topY];
    const altX = p4[0];

    return `
      <svg class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <polygon points="${p1[0].toFixed(1)},${p1[1].toFixed(1)} ${p2[0].toFixed(1)},${p2[1].toFixed(1)} ${p3[0].toFixed(1)},${p3[1].toFixed(1)} ${p4[0].toFixed(1)},${p4[1].toFixed(1)}"
                 fill="rgba(29, 168, 235, 0.16)" stroke="#0284c7" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="${altX.toFixed(1)}" y1="${topY.toFixed(1)}" x2="${altX.toFixed(1)}" y2="${botY.toFixed(1)}"
              stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3"/>
        <path d="M ${(altX + 10).toFixed(1)} ${botY.toFixed(1)} L ${(altX + 10).toFixed(1)} ${(botY - 10).toFixed(1)} L ${altX.toFixed(1)} ${(botY - 10).toFixed(1)}"
              fill="none" stroke="#f59e0b" stroke-width="1.4"/>
        <text x="${cx}" y="${(topY - 8).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="#0284c7">a = ${escSvg(fmtNum(a))} ${escSvg(unit)}</text>
        <text x="${cx}" y="${(botY + 17).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-indigo)">b = ${escSvg(fmtNum(b))} ${escSvg(unit)}</text>
        <text x="${(altX + 6).toFixed(1)}" y="${((topY + botY) / 2 + 4).toFixed(1)}" text-anchor="start" font-size="11" font-weight="700" fill="#d97706">t = ${escSvg(fmtNum(t))}</text>
      </svg>
    `;
  }

  if (kind === "parallelogram") {
    const a = Math.max(0.5, params.a ?? 8);
    const t = Math.max(0.5, params.t ?? 5);
    const shift = Math.max(0.2, params.shift ?? 3);
    const totalW = a + shift;
    const scale = Math.min(260 / totalW, 145 / t);
    const aPx = a * scale;
    const tPx = t * scale;
    const sPx = shift * scale;
    const startX = (W - (aPx + sPx)) / 2;
    const botY = H / 2 + tPx / 2 + 6;
    const topY = botY - tPx;

    return `
      <svg class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <polygon points="${startX.toFixed(1)},${botY.toFixed(1)} ${(startX + sPx).toFixed(1)},${botY.toFixed(1)} ${(startX + sPx).toFixed(1)},${topY.toFixed(1)}"
                 fill="rgba(245, 158, 11, 0.18)" stroke="none"/>
        <polygon points="${startX.toFixed(1)},${botY.toFixed(1)} ${(startX + aPx).toFixed(1)},${botY.toFixed(1)} ${(startX + aPx + sPx).toFixed(1)},${topY.toFixed(1)} ${(startX + sPx).toFixed(1)},${topY.toFixed(1)}"
                 fill="rgba(16, 185, 129, 0.16)" stroke="#10b981" stroke-width="2.2" stroke-linejoin="round"/>
        <line x1="${(startX + sPx).toFixed(1)}" y1="${topY.toFixed(1)}" x2="${(startX + sPx).toFixed(1)}" y2="${botY.toFixed(1)}"
              stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3"/>
        <path d="M ${(startX + sPx + 10).toFixed(1)} ${botY.toFixed(1)} L ${(startX + sPx + 10).toFixed(1)} ${(botY - 10).toFixed(1)} L ${(startX + sPx).toFixed(1)} ${(botY - 10).toFixed(1)}"
              fill="none" stroke="#f59e0b" stroke-width="1.4"/>
        <text x="${(startX + aPx / 2).toFixed(1)}" y="${(botY + 17).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="700" fill="var(--ink-indigo)">a = ${escSvg(fmtNum(a))} ${escSvg(unit)}</text>
        <text x="${(startX + sPx + 6).toFixed(1)}" y="${((topY + botY) / 2 + 4).toFixed(1)}" text-anchor="start" font-size="11" font-weight="700" fill="#d97706">t = ${escSvg(fmtNum(t))}</text>
        <text x="${W - 12}" y="${H - 10}" text-anchor="end" font-size="9.5" fill="var(--ink-muted)">Segitiga kuning dapat dipindah ke kanan → L = a × t</text>
      </svg>
    `;
  }

  // Kite / Rhombus
  const d1 = Math.max(0.5, params.d1 ?? 8);
  const d2 = Math.max(0.5, params.d2 ?? 10);
  const split = Math.min(0.5, Math.max(0.15, params.split ?? 0.35));
  const scale = Math.min(240 / d1, 175 / d2);
  const wPx = d1 * scale;
  const hPx = d2 * scale;
  const cx = W / 2;
  const topY = (H - hPx) / 2;
  const crossY = topY + hPx * split;
  const botY = topY + hPx;

  return `
    <svg class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      <polygon points="${cx},${topY.toFixed(1)} ${(cx + wPx / 2).toFixed(1)},${crossY.toFixed(1)} ${cx},${botY.toFixed(1)} ${(cx - wPx / 2).toFixed(1)},${crossY.toFixed(1)}"
               fill="rgba(168, 85, 247, 0.16)" stroke="#9333ea" stroke-width="2.2" stroke-linejoin="round"/>
      <line x1="${(cx - wPx / 2).toFixed(1)}" y1="${crossY.toFixed(1)}" x2="${(cx + wPx / 2).toFixed(1)}" y2="${crossY.toFixed(1)}"
            stroke="#0284c7" stroke-width="1.8" stroke-dasharray="4 3"/>
      <line x1="${cx}" y1="${topY.toFixed(1)}" x2="${cx}" y2="${botY.toFixed(1)}"
            stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3"/>
      <path d="M ${(cx + 10).toFixed(1)} ${crossY.toFixed(1)} L ${(cx + 10).toFixed(1)} ${(crossY - 10).toFixed(1)} L ${cx} ${(crossY - 10).toFixed(1)}"
            fill="none" stroke="var(--ink-indigo)" stroke-width="1.4"/>
      <text x="${(cx + wPx / 4 + 8).toFixed(1)}" y="${(crossY - 6).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="#0284c7">d₁ = ${escSvg(fmtNum(d1))}</text>
      <text x="${(cx + 8).toFixed(1)}" y="${((crossY + botY) / 2 + 4).toFixed(1)}" text-anchor="start" font-size="11" font-weight="700" fill="#d97706">d₂ = ${escSvg(fmtNum(d2))} ${escSvg(unit)}</text>
    </svg>
  `;
}

// ============================================================================
// Interactive 2D Vector & Coordinate Segment SVG Engine
// ============================================================================

export type Geo2DMode = "vector" | "segment";
export type GeoVecOp = "add" | "sub";

export interface Geo2DViewState {
  mode: Geo2DMode;
  vecOp: GeoVecOp;
  showProj: boolean;
  ax: number;
  ay: number;
  bx: number;
  by: number;
  projX: number | null;
  projY: number | null;
  vecAngleDeg: number | null;
}

export const GEO_SVG_W = 360;
export const GEO_SVG_H = 264;
const GEO_PAD = 22;

export function computeGeoRange(s: Geo2DViewState): number {
  const rx = s.vecOp === "add" ? s.ax + s.bx : s.ax - s.bx;
  const ry = s.vecOp === "add" ? s.ay + s.by : s.ay - s.by;
  const maxCoord = Math.max(
    Math.abs(s.ax),
    Math.abs(s.ay),
    Math.abs(s.bx),
    Math.abs(s.by),
    s.mode === "vector" ? Math.abs(rx) : 0,
    s.mode === "vector" ? Math.abs(ry) : 0,
    5,
  );
  if (maxCoord <= 7) return 8;
  if (maxCoord <= 11) return 12;
  if (maxCoord <= 15) return 16;
  const padded = maxCoord * 1.12;
  const step = niceGeoStep(padded);
  return Math.ceil(padded / step) * step;
}

/** Heckbert 1-2-5 nice grid step guaranteeing <= 8 grid lines per side at any scale! */
export function niceGeoStep(range: number): number {
  if (!Number.isFinite(range) || range <= 8) return 1;
  if (range <= 16) return 2;
  const rough = range / 5;
  const exp = Math.floor(Math.log10(rough));
  const pow10 = 10 ** exp;
  const frac = rough / pow10;
  const niceFrac = frac <= 1.2 ? 1 : frac <= 2.5 ? 2 : frac <= 6 ? 5 : 10;
  return niceFrac * pow10;
}

function fmtGeoTick(v: number): string {
  const abs = Math.abs(v);
  const sign = v < 0 ? "−" : "";
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    return `${sign}${Number.isInteger(m) ? m : m.toFixed(1)}M`;
  }
  if (abs >= 1_000) {
    const k = abs / 1_000;
    return `${sign}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${sign}${abs}`;
}

export function geoWorldToSvg(x: number, y: number, range: number): { sx: number; sy: number } {
  const scale = Math.min((GEO_SVG_W - GEO_PAD * 2) / (range * 2), (GEO_SVG_H - GEO_PAD * 2) / (range * 2));
  const cx = GEO_SVG_W / 2;
  const cy = GEO_SVG_H / 2;
  return { sx: cx + x * scale, sy: cy - y * scale };
}

export function geoSvgToWorld(sx: number, sy: number, range: number, snapStep = 0.5): { x: number; y: number } {
  const scale = Math.min((GEO_SVG_W - GEO_PAD * 2) / (range * 2), (GEO_SVG_H - GEO_PAD * 2) / (range * 2));
  const cx = GEO_SVG_W / 2;
  const cy = GEO_SVG_H / 2;
  const rawX = (sx - cx) / scale;
  const rawY = (cy - sy) / scale;
  const clampLim = range;
  const snappedX = Math.round(rawX / snapStep) * snapStep;
  const snappedY = Math.round(rawY / snapStep) * snapStep;
  return {
    x: Math.max(-clampLim, Math.min(clampLim, Number(snappedX.toFixed(2)))),
    y: Math.max(-clampLim, Math.min(clampLim, Number(snappedY.toFixed(2)))),
  };
}

export function renderGeo2DSvg(state: Geo2DViewState): string {
  const range = computeGeoRange(state);
  const step = niceGeoStep(range);
  const O = geoWorldToSvg(0, 0, range);
  const A = geoWorldToSvg(state.ax, state.ay, range);
  const B = geoWorldToSvg(state.bx, state.by, range);

  // Blueprint grid lines (strictly bounded via Heckbert step <= 16 lines per axis!)
  const gridLines: string[] = [];
  const maxIdx = Math.min(12, Math.floor(range / step));
  const labelStride = maxIdx > 5 ? 2 : 1;
  for (let idx = -maxIdx; idx <= maxIdx; idx++) {
    const g = idx * step;
    const pV = geoWorldToSvg(g, 0, range);
    const pH = geoWorldToSvg(0, g, range);
    const isAxis = idx === 0;
    const stroke = isAxis ? "var(--ink-muted)" : "var(--line)";
    const sw = isAxis ? 1.5 : 0.8;
    gridLines.push(
      `<line x1="${pV.sx.toFixed(1)}" y1="${GEO_PAD}" x2="${pV.sx.toFixed(1)}" y2="${GEO_SVG_H - GEO_PAD}" stroke="${stroke}" stroke-width="${sw}"/>`,
    );
    gridLines.push(
      `<line x1="${GEO_PAD}" y1="${pH.sy.toFixed(1)}" x2="${GEO_SVG_W - GEO_PAD}" y2="${pH.sy.toFixed(1)}" stroke="${stroke}" stroke-width="${sw}"/>`,
    );
    if (!isAxis && idx % labelStride === 0) {
      const tickTxt = fmtGeoTick(g);
      gridLines.push(
        `<text x="${pV.sx.toFixed(1)}" y="${(O.sy + 12).toFixed(1)}" text-anchor="middle" font-size="8.5" fill="var(--ink-muted)">${tickTxt}</text>`,
      );
      gridLines.push(
        `<text x="${(O.sx - 6).toFixed(1)}" y="${(pH.sy + 3).toFixed(1)}" text-anchor="end" font-size="8.5" fill="var(--ink-muted)">${tickTxt}</text>`,
      );
    }
  }

  let bodyHtml = "";
  if (state.mode === "vector") {
    const rx = state.vecOp === "add" ? state.ax + state.bx : state.ax - state.bx;
    const ry = state.vecOp === "add" ? state.ay + state.by : state.ay - state.by;
    const R = geoWorldToSvg(rx, ry, range);
    const rColor = state.vecOp === "add" ? "#10b981" : "#a855f7";
    const rMarker = state.vecOp === "add" ? "url(#geo-arr-r)" : "url(#geo-arr-d)";

    // Parallelogram helper for u + v, or triangle difference helper for u - v
    const helperHtml =
      state.vecOp === "add"
        ? `
          <polygon points="${O.sx.toFixed(1)},${O.sy.toFixed(1)} ${A.sx.toFixed(1)},${A.sy.toFixed(1)} ${R.sx.toFixed(1)},${R.sy.toFixed(1)} ${B.sx.toFixed(1)},${B.sy.toFixed(1)}"
                   fill="rgba(16, 185, 129, 0.09)" stroke="none"/>
          <line x1="${A.sx.toFixed(1)}" y1="${A.sy.toFixed(1)}" x2="${R.sx.toFixed(1)}" y2="${R.sy.toFixed(1)}"
                stroke="#f59e0b" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.75"/>
          <line x1="${B.sx.toFixed(1)}" y1="${B.sy.toFixed(1)}" x2="${R.sx.toFixed(1)}" y2="${R.sy.toFixed(1)}"
                stroke="#0284c7" stroke-width="1.2" stroke-dasharray="4 3" opacity="0.75"/>
        `
        : `
          <line x1="${B.sx.toFixed(1)}" y1="${B.sy.toFixed(1)}" x2="${A.sx.toFixed(1)}" y2="${A.sy.toFixed(1)}"
                stroke="#a855f7" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.75"/>
        `;

    // Angle arc between u and v
    let angleHtml = "";
    const lenA = Math.hypot(state.ax, state.ay);
    const lenB = Math.hypot(state.bx, state.by);
    if (lenA > 1e-4 && lenB > 1e-4 && state.vecAngleDeg !== null && state.vecAngleDeg > 1) {
      const a1 = Math.atan2(-state.ay, state.ax);
      const a2 = Math.atan2(-state.by, state.bx);
      let diff = a2 - a1;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const ar = 22;
      const sx1 = O.sx + ar * Math.cos(a1);
      const sy1 = O.sy + ar * Math.sin(a1);
      const sx2 = O.sx + ar * Math.cos(a1 + diff);
      const sy2 = O.sy + ar * Math.sin(a1 + diff);
      const sweep = diff >= 0 ? 1 : 0;
      const midA = a1 + diff / 2;
      const lx = O.sx + (ar + 14) * Math.cos(midA);
      const ly = O.sy + (ar + 14) * Math.sin(midA) + 3.5;
      angleHtml = `
        <path d="M ${sx1.toFixed(1)} ${sy1.toFixed(1)} A ${ar} ${ar} 0 0 ${sweep} ${sx2.toFixed(1)} ${sy2.toFixed(1)}"
              fill="none" stroke="var(--ink-indigo)" stroke-width="1.5" opacity="0.8"/>
        <text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="var(--ink-indigo)">${state.vecAngleDeg.toFixed(0)}°</text>
      `;
    }

    // Orthogonal projection of u onto v
    let projHtml = "";
    if (state.showProj && state.projX !== null && state.projY !== null) {
      const P = geoWorldToSvg(state.projX, state.projY, range);
      projHtml = `
        <line x1="${A.sx.toFixed(1)}" y1="${A.sy.toFixed(1)}" x2="${P.sx.toFixed(1)}" y2="${P.sy.toFixed(1)}"
              stroke="#ec4899" stroke-width="1.3" stroke-dasharray="3 3"/>
        <line x1="${O.sx.toFixed(1)}" y1="${O.sy.toFixed(1)}" x2="${P.sx.toFixed(1)}" y2="${P.sy.toFixed(1)}"
              stroke="#ec4899" stroke-width="2.6" stroke-linecap="round"/>
        <circle cx="${P.sx.toFixed(1)}" cy="${P.sy.toFixed(1)}" r="3.2" fill="#ec4899"/>
      `;
    }

    const rLabel = state.vecOp === "add" ? `R(${fmtNum(rx, 1)}, ${fmtNum(ry, 1)})` : `u−v(${fmtNum(rx, 1)}, ${fmtNum(ry, 1)})`;

    bodyHtml = `
      ${helperHtml}
      ${angleHtml}
      ${projHtml}
      <line x1="${O.sx.toFixed(1)}" y1="${O.sy.toFixed(1)}" x2="${R.sx.toFixed(1)}" y2="${R.sy.toFixed(1)}"
            stroke="${rColor}" stroke-width="2.6" marker-end="${rMarker}"/>
      <line x1="${O.sx.toFixed(1)}" y1="${O.sy.toFixed(1)}" x2="${A.sx.toFixed(1)}" y2="${A.sy.toFixed(1)}"
            stroke="#0284c7" stroke-width="2.6" marker-end="url(#geo-arr-u)"/>
      <line x1="${O.sx.toFixed(1)}" y1="${O.sy.toFixed(1)}" x2="${B.sx.toFixed(1)}" y2="${B.sy.toFixed(1)}"
            stroke="#f59e0b" stroke-width="2.6" marker-end="url(#geo-arr-v)"/>

      <text x="${(R.sx + 7).toFixed(1)}" y="${(R.sy - 6).toFixed(1)}" font-size="10" font-weight="700" fill="${rColor}">${escSvg(rLabel)}</text>

      <g class="geo-drag-handle" data-geo-handle="a" style="cursor:grab">
        <circle cx="${A.sx.toFixed(1)}" cy="${A.sy.toFixed(1)}" r="13" fill="rgba(2,132,199,0.16)"/>
        <circle cx="${A.sx.toFixed(1)}" cy="${A.sy.toFixed(1)}" r="5.5" fill="#0284c7" stroke="#ffffff" stroke-width="1.8"/>
        <text x="${(A.sx + 8).toFixed(1)}" y="${(A.sy - 7).toFixed(1)}" font-size="10.5" font-weight="700" fill="#0284c7">u(${escSvg(fmtNum(state.ax, 1))}, ${escSvg(fmtNum(state.ay, 1))})</text>
      </g>
      <g class="geo-drag-handle" data-geo-handle="b" style="cursor:grab">
        <circle cx="${B.sx.toFixed(1)}" cy="${B.sy.toFixed(1)}" r="13" fill="rgba(245,158,11,0.16)"/>
        <circle cx="${B.sx.toFixed(1)}" cy="${B.sy.toFixed(1)}" r="5.5" fill="#f59e0b" stroke="#ffffff" stroke-width="1.8"/>
        <text x="${(B.sx + 8).toFixed(1)}" y="${(B.sy + 14).toFixed(1)}" font-size="10.5" font-weight="700" fill="#d97706">v(${escSvg(fmtNum(state.bx, 1))}, ${escSvg(fmtNum(state.by, 1))})</text>
      </g>
    `;
  } else {
    // Coordinate Segment A -> B with Δx/Δy right triangle, midpoint M, and extended line
    const C = geoWorldToSvg(state.bx, state.ay, range);
    const M = geoWorldToSvg((state.ax + state.bx) / 2, (state.ay + state.by) / 2, range);
    const dx = state.bx - state.ax;
    const dy = state.by - state.ay;
    let extLine = "";
    if (Math.hypot(dx, dy) > 1e-4) {
      const ux = dx / Math.hypot(dx, dy);
      const uy = dy / Math.hypot(dx, dy);
      const E1 = geoWorldToSvg(state.ax - ux * range * 2.5, state.ay - uy * range * 2.5, range);
      const E2 = geoWorldToSvg(state.bx + ux * range * 2.5, state.by + uy * range * 2.5, range);
      extLine = `<line x1="${E1.sx.toFixed(1)}" y1="${E1.sy.toFixed(1)}" x2="${E2.sx.toFixed(1)}" y2="${E2.sy.toFixed(1)}" stroke="rgba(16,185,129,0.28)" stroke-width="1.4" stroke-dasharray="5 4"/>`;
    }

    bodyHtml = `
      ${extLine}
      <line x1="${A.sx.toFixed(1)}" y1="${A.sy.toFixed(1)}" x2="${C.sx.toFixed(1)}" y2="${C.sy.toFixed(1)}"
            stroke="#0284c7" stroke-width="1.6" stroke-dasharray="4 3"/>
      <line x1="${C.sx.toFixed(1)}" y1="${C.sy.toFixed(1)}" x2="${B.sx.toFixed(1)}" y2="${B.sy.toFixed(1)}"
            stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3"/>
      <line x1="${A.sx.toFixed(1)}" y1="${A.sy.toFixed(1)}" x2="${B.sx.toFixed(1)}" y2="${B.sy.toFixed(1)}"
            stroke="#10b981" stroke-width="2.8" stroke-linecap="round"/>

      <text x="${((A.sx + C.sx) / 2).toFixed(1)}" y="${(C.sy + (dy >= 0 ? 14 : -6)).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0284c7">Δx = ${escSvg(fmtNum(dx, 1))}</text>
      <text x="${(C.sx + (dx >= 0 ? 6 : -6)).toFixed(1)}" y="${((C.sy + B.sy) / 2 + 3).toFixed(1)}" text-anchor="${dx >= 0 ? "start" : "end"}" font-size="9.5" font-weight="700" fill="#d97706">Δy = ${escSvg(fmtNum(dy, 1))}</text>

      <circle cx="${M.sx.toFixed(1)}" cy="${M.sy.toFixed(1)}" r="4" fill="#10b981" stroke="#ffffff" stroke-width="1.4"/>
      <text x="${(M.sx - 8).toFixed(1)}" y="${(M.sy - 7).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="#059669">M</text>

      <g class="geo-drag-handle" data-geo-handle="a" style="cursor:grab">
        <circle cx="${A.sx.toFixed(1)}" cy="${A.sy.toFixed(1)}" r="13" fill="rgba(2,132,199,0.16)"/>
        <circle cx="${A.sx.toFixed(1)}" cy="${A.sy.toFixed(1)}" r="5.5" fill="#0284c7" stroke="#ffffff" stroke-width="1.8"/>
        <text x="${(A.sx - 8).toFixed(1)}" y="${(A.sy + 14).toFixed(1)}" text-anchor="end" font-size="10.5" font-weight="700" fill="#0284c7">A(${escSvg(fmtNum(state.ax, 1))}, ${escSvg(fmtNum(state.ay, 1))})</text>
      </g>
      <g class="geo-drag-handle" data-geo-handle="b" style="cursor:grab">
        <circle cx="${B.sx.toFixed(1)}" cy="${B.sy.toFixed(1)}" r="13" fill="rgba(245,158,11,0.16)"/>
        <circle cx="${B.sx.toFixed(1)}" cy="${B.sy.toFixed(1)}" r="5.5" fill="#f59e0b" stroke="#ffffff" stroke-width="1.8"/>
        <text x="${(B.sx + 8).toFixed(1)}" y="${(B.sy - 7).toFixed(1)}" font-size="10.5" font-weight="700" fill="#d97706">B(${escSvg(fmtNum(state.bx, 1))}, ${escSvg(fmtNum(state.by, 1))})</text>
      </g>
    `;
  }

  return `
    <svg class="plane2d-svg geo2d-svg" viewBox="0 0 ${GEO_SVG_W} ${GEO_SVG_H}" width="${GEO_SVG_W}" height="${GEO_SVG_H}" data-geo-range="${range}">
      <defs>
        <clipPath id="geo-clip"><rect x="${GEO_PAD}" y="${GEO_PAD}" width="${GEO_SVG_W - GEO_PAD * 2}" height="${GEO_SVG_H - GEO_PAD * 2}" rx="4"/></clipPath>
        <marker id="geo-arr-u" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0284c7"/></marker>
        <marker id="geo-arr-v" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#f59e0b"/></marker>
        <marker id="geo-arr-r" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#10b981"/></marker>
        <marker id="geo-arr-d" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#a855f7"/></marker>
      </defs>
      <rect x="2" y="2" width="${GEO_SVG_W - 4}" height="${GEO_SVG_H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      <g clip-path="url(#geo-clip)">
        ${gridLines.join("")}
        ${bodyHtml}
      </g>
      <text x="${GEO_SVG_W - 14}" y="${(O.sy - 4).toFixed(1)}" text-anchor="end" font-size="9.5" font-weight="700" fill="var(--ink-muted)">x</text>
      <text x="${(O.sx + 7).toFixed(1)}" y="${GEO_PAD + 9}" font-size="9.5" font-weight="700" fill="var(--ink-muted)">y</text>
      <text x="${GEO_SVG_W - 12}" y="${GEO_SVG_H - 7}" text-anchor="end" font-size="9" fill="var(--ink-muted)">Seret ujung titik langsung di bidang</text>
    </svg>
  `;
}
