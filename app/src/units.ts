/**
 * Dimension-safe Metric Unit Converter & Mixed-Unit Calculator for Mathra.
 * Prevents cross-dimension collisions (e.g. meters + liters) with explicit diagnostics.
 */

export type UnitDimension = "length" | "area" | "volume";

export type SolidLengthUnit = "mm" | "cm" | "dm" | "m" | "km";

export interface UnitDef {
  key: string;
  symbol: string;
  latex: string;
  label: string;
  dim: UnitDimension;
  /** Factor to convert 1 of this unit into the dimension's base unit (m, m^2, or L). */
  toBase: number;
  aliases: string[];
}

export const DIMENSION_LABELS: Record<UnitDimension, string> = {
  length: "Panjang",
  area: "Luas",
  volume: "Volume & Air",
};

export const UNIT_DEFS: UnitDef[] = [
  // Length (base = m)
  { key: "mm", symbol: "mm", latex: "\\text{mm}", label: "Milimeter (mm)", dim: "length", toBase: 1e-3, aliases: ["mm", "milimeter"] },
  { key: "cm", symbol: "cm", latex: "\\text{cm}", label: "Sentimeter (cm)", dim: "length", toBase: 1e-2, aliases: ["cm", "sentimeter"] },
  { key: "dm", symbol: "dm", latex: "\\text{dm}", label: "Desimeter (dm)", dim: "length", toBase: 1e-1, aliases: ["dm", "desimeter"] },
  { key: "m", symbol: "m", latex: "\\text{m}", label: "Meter (m)", dim: "length", toBase: 1, aliases: ["m", "meter"] },
  { key: "dam", symbol: "dam", latex: "\\text{dam}", label: "Dekameter (dam)", dim: "length", toBase: 10, aliases: ["dam"] },
  { key: "hm", symbol: "hm", latex: "\\text{hm}", label: "Hektometer (hm)", dim: "length", toBase: 100, aliases: ["hm"] },
  { key: "km", symbol: "km", latex: "\\text{km}", label: "Kilometer (km)", dim: "length", toBase: 1e3, aliases: ["km", "kilometer"] },

  // Area (base = m^2)
  { key: "mm2", symbol: "mm²", latex: "\\text{mm}^2", label: "mm²", dim: "area", toBase: 1e-6, aliases: ["mm2", "mm²", "mm^2"] },
  { key: "cm2", symbol: "cm²", latex: "\\text{cm}^2", label: "cm²", dim: "area", toBase: 1e-4, aliases: ["cm2", "cm²", "cm^2"] },
  { key: "dm2", symbol: "dm²", latex: "\\text{dm}^2", label: "dm²", dim: "area", toBase: 1e-2, aliases: ["dm2", "dm²", "dm^2"] },
  { key: "m2", symbol: "m²", latex: "\\text{m}^2", label: "m²", dim: "area", toBase: 1, aliases: ["m2", "m²", "m^2"] },
  { key: "are", symbol: "are", latex: "\\text{are}", label: "Are (100 m²)", dim: "area", toBase: 100, aliases: ["are", "dam2", "dam²"] },
  { key: "ha", symbol: "ha", latex: "\\text{ha}", label: "Hektar (ha)", dim: "area", toBase: 1e4, aliases: ["ha", "hektar", "hm2", "hm²"] },
  { key: "km2", symbol: "km²", latex: "\\text{km}^2", label: "km²", dim: "area", toBase: 1e6, aliases: ["km2", "km²", "km^2"] },

  // Volume & Water (base = Liter = 1 dm^3 = 1000 cm^3)
  { key: "mm3", symbol: "mm³", latex: "\\text{mm}^3", label: "mm³", dim: "volume", toBase: 1e-6, aliases: ["mm3", "mm³", "mm^3"] },
  { key: "mL", symbol: "mL", latex: "\\text{mL}", label: "mL (cm³ / cc)", dim: "volume", toBase: 1e-3, aliases: ["ml", "mL", "cc", "cm3", "cm³", "cm^3"] },
  { key: "cL", symbol: "cL", latex: "\\text{cL}", label: "cL", dim: "volume", toBase: 1e-2, aliases: ["cl", "cL"] },
  { key: "dL", symbol: "dL", latex: "\\text{dL}", label: "dL", dim: "volume", toBase: 1e-1, aliases: ["dl", "dL"] },
  { key: "L", symbol: "L", latex: "\\text{L}", label: "Liter (dm³)", dim: "volume", toBase: 1, aliases: ["l", "L", "liter", "dm3", "dm³", "dm^3"] },
  { key: "m3", symbol: "m³", latex: "\\text{m}^3", label: "m³ (1000 L)", dim: "volume", toBase: 1e3, aliases: ["m3", "m³", "m^3", "kl", "kL"] },
];

export const UNIT_MAP = new Map<string, UnitDef>(UNIT_DEFS.map((u) => [u.key, u]));

const ALIAS_MAP = new Map<string, UnitDef>();
for (const u of UNIT_DEFS) {
  ALIAS_MAP.set(u.key.toLowerCase(), u);
  for (const a of u.aliases) {
    ALIAS_MAP.set(a.toLowerCase(), u);
  }
}

export function unitsForDimension(dim: UnitDimension): UnitDef[] {
  return UNIT_DEFS.filter((u) => u.dim === dim);
}

export function resolveUnitAlias(raw: string): UnitDef | null {
  const clean = raw.trim().replace(/\s+/g, "");
  if (!clean) return null;
  // Preserve case-sensitive match first (e.g. mL vs ml), then lowercase fallback
  if (UNIT_MAP.has(clean)) return UNIT_MAP.get(clean)!;
  return ALIAS_MAP.get(clean.toLowerCase()) ?? null;
}

export function fmtUnitNum(v: number, maxDecimals = 4): string {
  if (!Number.isFinite(v)) return "0";
  if (Math.abs(v) < 1e-12) return "0";
  const rounded = Number(v.toPrecision(12));
  if (Math.abs(rounded) >= 1e9 || (Math.abs(rounded) > 0 && Math.abs(rounded) < 1e-5)) {
    return rounded.toExponential(3).replace("e+", "×10^").replace("e", "×10^");
  }
  if (Number.isInteger(rounded)) return String(rounded);
  return Number(rounded.toFixed(maxDecimals)).toString();
}

export function convertUnitValue(val: number, fromKey: string, toKey: string): number {
  const from = UNIT_MAP.get(fromKey);
  const to = UNIT_MAP.get(toKey);
  if (!from || !to) return NaN;
  if (from.dim !== to.dim) return NaN;
  const base = val * from.toBase;
  return Number((base / to.toBase).toPrecision(12));
}

export function convertAllInDimension(
  val: number,
  fromKey: string,
): { unit: UnitDef; value: number; formatted: string }[] {
  const from = UNIT_MAP.get(fromKey);
  if (!from) return [];
  return unitsForDimension(from.dim).map((u) => {
    const out = convertUnitValue(val, from.key, u.key);
    return { unit: u, value: out, formatted: fmtUnitNum(out, 5) };
  });
}

export interface MixedUnitTerm {
  sign: 1 | -1;
  value: number;
  unit: UnitDef;
}

export interface MixedUnitEvalResult {
  ok: true;
  dim: UnitDimension;
  target: UnitDef;
  result: number;
  formatted: string;
  plainNumber: string;
  stepsLatex: { desc: string; latex: string }[];
  secondaryNotes: string[];
}

export interface MixedUnitEvalError {
  ok: false;
  error: string;
}

/**
 * Parses and evaluates mixed-unit expressions such as:
 *   "1 km + 250 m - 50 cm"
 *   "1 m3 - 250 L + 500 mL"
 * Rejects cross-dimension collisions ("5 m + 2 L") with an explicit explanation.
 */
export function evaluateMixedUnitExpression(
  rawExpr: string,
  preferredTargetKey?: string,
): MixedUnitEvalResult | MixedUnitEvalError {
  const cleaned = rawExpr
    .replace(/,/g, ".")
    .replace(/[−–—]/g, "-")
    .trim();
  if (!cleaned) {
    return { ok: false, error: "Masukkan angka dan satuan (mis. 1 km + 250 m - 50 cm)." };
  }

  const tokenRe = /([+-])?\s*(\d+(?:\.\d+)?)\s*([a-zA-Zµ²³^0-9]+)/g;
  const terms: MixedUnitTerm[] = [];
  let match: RegExpExecArray | null;
  let matchedChars = 0;

  while ((match = tokenRe.exec(cleaned)) !== null) {
    const sign: 1 | -1 = match[1] === "-" ? -1 : 1;
    const val = Number(match[2]);
    const rawUnit = match[3];
    const u = resolveUnitAlias(rawUnit);
    if (!Number.isFinite(val)) {
      return { ok: false, error: `Angka '${match[2]}' tidak valid.` };
    }
    if (!u) {
      return {
        ok: false,
        error: `Satuan '${rawUnit}' belum dikenali. Gunakan mm, cm, dm, m, km, m², ha, mL, L, atau m³.`,
      };
    }
    terms.push({ sign, value: val, unit: u });
    matchedChars += match[0].length;
  }

  if (terms.length === 0 || cleaned.replace(/\s+/g, "").length > matchedChars + 4) {
    return {
      ok: false,
      error: "Format belum dikenali. Contoh valid: 1 km + 250 m - 50 cm atau 2 L - 500 mL.",
    };
  }

  const dim = terms[0].unit.dim;
  for (let i = 1; i < terms.length; i++) {
    if (terms[i].unit.dim !== dim) {
      return {
        ok: false,
        error: `Satuan tidak sejenis: ${DIMENSION_LABELS[dim]} (${terms[0].unit.symbol}) tidak bisa dijumlahkan/dikurangkan dengan ${DIMENSION_LABELS[terms[i].unit.dim]} (${terms[i].unit.symbol}).`,
      };
    }
  }

  const pref = preferredTargetKey ? UNIT_MAP.get(preferredTargetKey) : undefined;
  const target = pref && pref.dim === dim ? pref : terms[0].unit;

  let totalInTarget = 0;
  const convertedParts: string[] = [];
  const origParts: string[] = [];

  terms.forEach((t, idx) => {
    const conv = convertUnitValue(t.value, t.unit.key, target.key);
    totalInTarget += t.sign * conv;
    const prefix = idx === 0 ? (t.sign < 0 ? "-" : "") : t.sign < 0 ? " - " : " + ";
    origParts.push(`${prefix}${fmtUnitNum(t.value, 4)}\\,${t.unit.latex}`);
    convertedParts.push(`${prefix}${fmtUnitNum(conv, 5)}\\,${target.latex}`);
  });

  totalInTarget = Number(totalInTarget.toPrecision(12));
  const formatted = `${fmtUnitNum(totalInTarget, 5)} ${target.symbol}`;

  const secondaryNotes: string[] = [];
  if (dim === "length") {
    const inM = convertUnitValue(totalInTarget, target.key, "m");
    const inKm = convertUnitValue(totalInTarget, target.key, "km");
    const inCm = convertUnitValue(totalInTarget, target.key, "cm");
    if (target.key !== "m") secondaryNotes.push(`${fmtUnitNum(inM, 4)} m`);
    if (target.key !== "cm" && Math.abs(inCm) <= 1e7) secondaryNotes.push(`${fmtUnitNum(inCm, 2)} cm`);
    if (target.key !== "km" && Math.abs(inM) >= 10) secondaryNotes.push(`${fmtUnitNum(inKm, 5)} km`);
  } else if (dim === "area") {
    const inM2 = convertUnitValue(totalInTarget, target.key, "m2");
    const inCm2 = convertUnitValue(totalInTarget, target.key, "cm2");
    if (target.key !== "m2") secondaryNotes.push(`${fmtUnitNum(inM2, 5)} m²`);
    if (target.key !== "cm2" && Math.abs(inCm2) <= 1e8) secondaryNotes.push(`${fmtUnitNum(inCm2, 2)} cm²`);
  } else if (dim === "volume") {
    const inL = convertUnitValue(totalInTarget, target.key, "L");
    const inMl = convertUnitValue(totalInTarget, target.key, "mL");
    const inM3 = convertUnitValue(totalInTarget, target.key, "m3");
    if (target.key !== "L") secondaryNotes.push(`${fmtUnitNum(inL, 4)} L`);
    if (target.key !== "mL" && Math.abs(inMl) <= 1e8) secondaryNotes.push(`${fmtUnitNum(inMl, 2)} mL`);
    if (target.key !== "m3") secondaryNotes.push(`${fmtUnitNum(inM3, 5)} m³`);
  }

  return {
    ok: true,
    dim,
    target,
    result: totalInTarget,
    formatted,
    plainNumber: String(Number(totalInTarget.toFixed(6))),
    stepsLatex: [
      { desc: "Ekspresi awal", latex: origParts.join("") },
      { desc: `Samakan semua ke ${target.symbol}`, latex: convertedParts.join("") },
      { desc: "Hasil akhir", latex: `${fmtUnitNum(totalInTarget, 5)}\\,${target.latex}` },
    ],
    secondaryNotes,
  };
}

/** Converts a 3D solid's raw volume (in unit^3) into practical Liters / mL / m^3 readout. */
export function formatSolidVolumeConversions(
  volInUnit3: number,
  unit: SolidLengthUnit,
): { primaryUnit: string; liters: number; subNote: string } {
  const mPerUnit = UNIT_MAP.get(unit)?.toBase ?? 0.01;
  const volM3 = volInUnit3 * mPerUnit * mPerUnit * mPerUnit;
  const liters = volM3 * 1000;
  const ml = liters * 1000;

  let subNote = "";
  if (liters >= 1000) {
    subNote = `= ${fmtUnitNum(liters, 2)} L (${fmtUnitNum(volM3, 3)} m³)`;
  } else if (liters >= 1) {
    subNote = `= ${fmtUnitNum(liters, 3)} L (${fmtUnitNum(ml, 1)} mL)`;
  } else {
    subNote = `= ${fmtUnitNum(ml, 2)} mL (${fmtUnitNum(liters, 4)} L)`;
  }
  return {
    primaryUnit: `${unit}³`,
    liters,
    subNote,
  };
}

/** Converts a 3D solid's raw surface area (in unit^2) into m^2 or cm^2 practical readout. */
export function formatSolidAreaConversions(
  areaInUnit2: number,
  unit: SolidLengthUnit,
): { primaryUnit: string; m2: number; subNote: string } {
  const mPerUnit = UNIT_MAP.get(unit)?.toBase ?? 0.01;
  const m2 = areaInUnit2 * mPerUnit * mPerUnit;
  const subNote =
    unit === "m"
      ? `= ${fmtUnitNum(m2 * 1e4, 1)} cm²`
      : `= ${fmtUnitNum(m2, 4)} m²`;
  return {
    primaryUnit: `${unit}²`,
    m2,
    subNote,
  };
}
