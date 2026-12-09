// Renderer tangga satuan metrik dan diagram satuan majemuk.
import type { UnitVisualDto } from "../bridge";
import { esc } from "./shared";

export type UnitDimKind = "length" | "area" | "volume" | "mass" | "scalar";

interface StairRungDef {
  key: string;
  label: string;
  sub?: string;
  /** Exact multiplier to SI base unit (`m`, `m^2`, `m^3`, `kg`). */
  toBase: number;
}

const STAIR_RUNGS: Record<Exclude<UnitDimKind, "scalar">, StairRungDef[]> = {
  length: [
    { key: "km", label: "km", toBase: 1e3 },
    { key: "hm", label: "hm", toBase: 1e2 },
    { key: "dam", label: "dam", toBase: 10 },
    { key: "m", label: "m", toBase: 1 },
    { key: "dm", label: "dm", toBase: 1e-1 },
    { key: "cm", label: "cm", toBase: 1e-2 },
    { key: "mm", label: "mm", toBase: 1e-3 },
  ],
  area: [
    { key: "km2", label: "km²", toBase: 1e6 },
    { key: "ha", label: "ha", sub: "hm²", toBase: 1e4 },
    { key: "are", label: "are", sub: "dam²", toBase: 1e2 },
    { key: "m2", label: "m²", toBase: 1 },
    { key: "dm2", label: "dm²", toBase: 1e-2 },
    { key: "cm2", label: "cm²", toBase: 1e-4 },
    { key: "mm2", label: "mm²", toBase: 1e-6 },
  ],
  volume: [
    { key: "m3", label: "m³", toBase: 1 },
    { key: "L", label: "L", sub: "dm³", toBase: 1e-3 },
    { key: "dL", label: "dL", toBase: 1e-4 },
    { key: "cL", label: "cL", toBase: 1e-5 },
    { key: "mL", label: "mL", sub: "cm³", toBase: 1e-6 },
    { key: "mm3", label: "mm³", toBase: 1e-9 },
  ],
  mass: [
    { key: "ton", label: "ton", toBase: 1e3 },
    { key: "kw", label: "kw", sub: "kuintal", toBase: 1e2 },
    { key: "kg", label: "kg", toBase: 1 },
    { key: "hg", label: "hg", sub: "ons", toBase: 1e-1 },
    { key: "dag", label: "dag", toBase: 1e-2 },
    { key: "g", label: "g", toBase: 1e-3 },
    { key: "dg", label: "dg", toBase: 1e-4 },
    { key: "cg", label: "cg", toBase: 1e-5 },
    { key: "mg", label: "mg", toBase: 1e-6 },
  ],
};

function canonicalStairKey(raw: string): string {
  if (raw === "dm3") return "L";
  if (raw === "cm3") return "mL";
  return raw;
}

export function unitKeyDisplayLabel(key: string): string {
  const map: Record<string, string> = {
    km: "km",
    hm: "hm",
    dam: "dam",
    m: "m",
    dm: "dm",
    cm: "cm",
    mm: "mm",
    km2: "km²",
    ha: "ha",
    are: "are",
    m2: "m²",
    dm2: "dm²",
    cm2: "cm²",
    mm2: "mm²",
    m3: "m³",
    L: "L",
    dm3: "dm³",
    dL: "dL",
    cL: "cL",
    mL: "mL",
    cm3: "cm³",
    mm3: "mm³",
    ton: "ton",
    kw: "kw",
    kg: "kg",
    hg: "hg",
    dag: "dag",
    g: "g",
    dg: "dg",
    cg: "cg",
    mg: "mg",
  };
  return map[key] ?? key;
}

function fmtFactorBadge(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio <= 0) return "";
  const rounded = Math.round(ratio);
  if (Math.abs(ratio - rounded) < 1e-6 && rounded >= 1 && rounded <= 1e12) {
    if (rounded >= 1e9) {
      const exp = Math.round(Math.log10(rounded));
      return `10^${exp}`;
    }
    return rounded.toLocaleString("id-ID");
  }
  return ratio.toPrecision(3);
}

/**
 * Interactive Metric Staircase ("Tangga Satuan") SVG with clickable rungs
 * and exact jump arrows from each source unit to the chosen output unit.
 */
export function renderUnitStaircaseSvg(
  dimKind: UnitDimKind,
  sourceUnits: string[],
  targetUnit: string,
): string {
  if (dimKind === "scalar") {
    return "";
  }
  const rungs = STAIR_RUNGS[dimKind];
  if (!rungs || rungs.length === 0) return "";

  const canonTarget = canonicalStairKey(targetUnit);
  const canonSources = Array.from(
    new Set(sourceUnits.map(canonicalStairKey).filter((k) => rungs.some((r) => r.key === k))),
  );
  const targetIdx = rungs.findIndex((r) => r.key === canonTarget);

  const n = rungs.length;
  const W = 440;
  const H = n > 7 ? 276 : 236;
  const padL = 16;
  const padR = 16;
  const padT = 34;
  const padB = 34;
  const rungW = n > 7 ? 45 : n <= 4 ? 76 : 56;
  const rungH = 24;
  const spanX = W - padL - padR - rungW;
  const spanY = H - padT - padB - rungH;
  const stepX = n > 1 ? spanX / (n - 1) : 0;
  const stepY = n > 1 ? spanY / (n - 1) : 0;

  const coords = rungs.map((_, i) => ({
    x: padL + i * stepX,
    y: padT + i * stepY,
    cx: padL + i * stepX + rungW / 2,
    cy: padT + i * stepY + rungH / 2,
  }));

  // Continuous stepped staircase silhouette underneath the rung cards.
  let stairPath = `M ${coords[0].x.toFixed(1)} ${(coords[0].y + rungH).toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const c = coords[i];
    stairPath += ` L ${(c.x + rungW).toFixed(1)} ${(c.y + rungH).toFixed(1)}`;
    if (i < n - 1) {
      const next = coords[i + 1];
      stairPath += ` L ${(c.x + rungW).toFixed(1)} ${(next.y + rungH).toFixed(1)}`;
    }
  }

  // Curved jump arrows from each source unit (different from target) to target unit.
  const jumpPaths: string[] = [];
  let downLane = 0;
  let upLane = 0;
  if (targetIdx >= 0) {
    for (const srcKey of canonSources) {
      const srcIdx = rungs.findIndex((r) => r.key === srcKey);
      if (srcIdx < 0 || srcIdx === targetIdx) continue;
      const from = coords[srcIdx];
      const to = coords[targetIdx];
      const ratioRaw = rungs[srcIdx].toBase / rungs[targetIdx].toBase;
      const goingDown = srcIdx < targetIdx;

      if (goingDown) {
        // Curve gracefully along upper-right above the stairs.
        const sx = from.x + rungW - 6;
        const sy = from.y;
        const ex = to.cx + 4;
        const ey = to.y - 2;
        const lift = 28 + downLane * 24;
        const ctrlX = Math.min(W - 18, Math.max(sx, ex) + 12 + downLane * 14);
        const ctrlY = Math.max(14, (sy + ey) / 2 - lift);
        const lx = 0.25 * sx + 0.5 * ctrlX + 0.25 * ex;
        const ly = 0.25 * sy + 0.5 * ctrlY + 0.25 * ey;
        const badge = `× ${fmtFactorBadge(ratioRaw)}`;
        const bw = Math.max(46, badge.length * 6.8 + 14);
        downLane++;
        jumpPaths.push(`
          <path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"
                fill="none" stroke="#0284c7" stroke-width="2" stroke-dasharray="4 2.5" marker-end="url(#unit-arrow-down)"/>
          <rect x="${(lx - bw / 2).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="${bw.toFixed(1)}" height="19" rx="9.5"
                fill="#0284c7" stroke="var(--surface, #ffffff)" stroke-width="1.5"/>
          <text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="middle"
                font-size="10.5" font-weight="700" font-family="var(--font-mono, monospace)" fill="#ffffff">${esc(badge)}</text>
        `);
      } else {
        // Curve gracefully along lower-left below the stairs.
        const sx = from.x + 8;
        const sy = from.y + rungH + 2;
        const ex = to.cx - 4;
        const ey = to.y + rungH + 4;
        const drop = 28 + upLane * 24;
        const ctrlX = Math.max(20, Math.min(sx, ex) - 16 - upLane * 14);
        const ctrlY = Math.min(H - 18, (sy + ey) / 2 + drop);
        const lx = 0.25 * sx + 0.5 * ctrlX + 0.25 * ex;
        const ly = 0.25 * sy + 0.5 * ctrlY + 0.25 * ey;
        const invRatio = rungs[targetIdx].toBase / rungs[srcIdx].toBase;
        const badge = `÷ ${fmtFactorBadge(invRatio)}`;
        const bw = Math.max(46, badge.length * 6.8 + 14);
        upLane++;
        jumpPaths.push(`
          <path d="M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}"
                fill="none" stroke="#d97706" stroke-width="2" stroke-dasharray="4 2.5" marker-end="url(#unit-arrow-up)"/>
          <rect x="${(lx - bw / 2).toFixed(1)}" y="${(ly - 10).toFixed(1)}" width="${bw.toFixed(1)}" height="19" rx="9.5"
                fill="#d97706" stroke="var(--surface, #ffffff)" stroke-width="1.5"/>
          <text x="${lx.toFixed(1)}" y="${(ly + 3.5).toFixed(1)}" text-anchor="middle"
                font-size="10.5" font-weight="700" font-family="var(--font-mono, monospace)" fill="#ffffff">${esc(badge)}</text>
        `);
      }
    }
  }

  const rungEls = rungs
    .map((r, i) => {
      const c = coords[i];
      const isTarget = r.key === canonTarget;
      const isSource = canonSources.includes(r.key);
      const fill = isTarget
        ? "rgba(16, 185, 129, 0.22)"
        : isSource
          ? "rgba(0, 180, 216, 0.18)"
          : "var(--surface, #ffffff)";
      const stroke = isTarget ? "var(--emerald)" : isSource ? "var(--accent)" : "var(--line-strong)";
      const sw = isTarget ? 2.2 : isSource ? 1.8 : 1.1;
      const textColor = isTarget ? "var(--emerald)" : isSource ? "var(--accent)" : "var(--ink-text)";

      const subHtml = r.sub
        ? `<text x="${c.cx.toFixed(1)}" y="${(c.y + rungH - 3.2).toFixed(1)}" text-anchor="middle" font-size="8.2" font-weight="600" fill="var(--ink-muted, #64748b)">${esc(r.sub)}</text>`
        : "";
      const labelY = r.sub ? c.y + 12.2 : c.y + 16;

      const dotHtml = isTarget
        ? `<circle cx="${(c.x + rungW - 7).toFixed(1)}" cy="${(c.y + 7).toFixed(1)}" r="3.4" fill="#10b981"/>`
        : isSource
          ? `<circle cx="${(c.x + 7).toFixed(1)}" cy="${(c.y + 7).toFixed(1)}" r="3.2" fill="#0284c7"/>`
          : "";

      return `
        <g class="unit-stair-rung${isTarget ? " is-target" : ""}${isSource ? " is-source" : ""}" data-stair-unit="${esc(r.key)}" role="button" tabindex="0">
          <title>Ubah satuan hasil ke ${esc(r.label)}</title>
          <rect x="${c.x.toFixed(1)}" y="${c.y.toFixed(1)}" width="${rungW}" height="${rungH}" rx="6"
                fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>
          <text x="${c.cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle"
                font-size="11.5" font-weight="700" font-family="var(--font-mono, monospace)" fill="${textColor}">${esc(r.label)}</text>
          ${subHtml}
          ${dotHtml}
        </g>
      `;
    })
    .join("");

  const stepRuleHint =
    dimKind === "length"
      ? "1 tangga = ×10 / ÷10"
      : dimKind === "area"
        ? "1 tangga = ×100 / ÷100"
        : dimKind === "mass"
          ? "1 tangga kg..mg = ×10 (1 kw = 100 kg)"
          : "1 L = 1 dm³, 1 mL = 1 cm³";

  return `
    <svg xmlns="http://www.w3.org/2000/svg" class="unit-stair-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-label="Tangga satuan interaktif">
      <defs>
        <marker id="unit-arrow-down" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0284c7"/>
        </marker>
        <marker id="unit-arrow-up" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#d97706"/>
        </marker>
      </defs>
      <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper, #f8fafc)" stroke="var(--line, #e2e8f0)"/>
      <text x="14" y="20" font-size="10.5" font-weight="700" fill="var(--ink-indigo, #1e293b)">Tangga Satuan</text>
      <text x="${W - 14}" y="20" text-anchor="end" font-size="10" font-weight="600" fill="var(--ink-muted, #64748b)">${esc(stepRuleHint)}</text>
      <path d="${stairPath}" fill="none" stroke="var(--line-strong, #cbd5e1)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      ${jumpPaths.join("")}
      ${rungEls}
      <g transform="translate(14, ${H - 12})">
        <circle cx="5" cy="-3.5" r="3.5" fill="#0284c7"/>
        <text x="13" y="0" font-size="9.5" font-weight="600" fill="var(--ink-muted, #64748b)">Asal</text>
        <circle cx="50" cy="-3.5" r="3.5" fill="#10b981"/>
        <text x="58" y="0" font-size="9.5" font-weight="600" fill="var(--ink-muted, #64748b)">Satuan hasil</text>
        <text x="${W - 28}" y="0" text-anchor="end" font-size="9.2" font-weight="600" fill="var(--ink-muted, #64748b)">Ketuk anak tangga untuk ubah satuan</text>
      </g>
    </svg>
  `;
}

// ============================================================================
// Compound Unit Dimensional Analysis Diagram (Factor Cards + Merge Lanes)
// ============================================================================

function dimToneClass(dimLabel: string): string {
  if (dimLabel === "Panjang") return "tone-len";
  if (dimLabel === "Massa") return "tone-mass";
  if (dimLabel === "Volume") return "tone-vol";
  if (dimLabel === "Luas") return "tone-area";
  return "tone-len";
}

export function renderCompoundUnitDiagramHtml(uvis: UnitVisualDto): string {
  const terms = uvis.term_factors ?? [];
  if (terms.length === 0) return "";

  const isCompound = uvis.dim_kind === "scalar" && Boolean(uvis.output_unit_symbol);
  const hasCrossProduct =
    !isCompound &&
    (uvis.dim_kind === "area" || uvis.dim_kind === "volume") &&
    terms.some((t) => t.op === "×" || t.op === "÷");

  if (!isCompound && !hasCrossProduct) return "";

  const cardsHtml = terms
    .map((t, idx) => {
      const opChip = idx > 0 && t.op ? `<span class="dim-op-chip">${esc(t.op)}</span>` : "";
      return `
        ${opChip}
        <div class="dim-factor-card ${dimToneClass(t.dim_label)}">
          <span class="dim-factor-tag">${esc(t.dim_label)}</span>
          <div class="dim-factor-raw">${esc(t.raw_val)} ${esc(t.unit_symbol)}</div>
          <div class="dim-factor-arrow">↓ <span>${esc(t.factor_label)}</span></div>
          <div class="dim-factor-si">${esc(t.si_val)} ${esc(t.si_unit)}</div>
        </div>
      `;
    })
    .join("");

  const numTrack = terms
    .map((t, idx) => `${idx > 0 && t.op ? ` ${t.op} ` : ""}${t.si_val}`)
    .join("");
  const unitTrack = terms
    .map((t, idx) => `${idx > 0 && t.op ? ` ${t.op} ` : ""}${t.si_unit}`)
    .join("");
  const qtyBadge = uvis.quantity_label
    ? `<span class="dim-qty-badge">${esc(uvis.quantity_label)}</span>`
    : "";

  const headerTitle = isCompound
    ? "Diagram analisis dimensi (konversi ke SI lalu gabung)"
    : "Asal dimensi dari perkalian faktor";

  const lanesHtml = isCompound
    ? `
      <div class="dim-merge-lanes">
        <div class="dim-lane">
          <span class="dim-lane-lbl">Jalur angka</span>
          <span class="dim-lane-val">${esc(numTrack)} = <strong>${esc(uvis.display.split(" ")[0] ?? "")}</strong></span>
        </div>
        <div class="dim-lane">
          <span class="dim-lane-lbl">Jalur satuan</span>
          <span class="dim-lane-val">${esc(unitTrack)} = <strong>${esc(uvis.output_unit_symbol)}</strong></span>
        </div>
      </div>
    `
    : "";

  return `
    <div class="dim-diagram-box">
      <div class="dim-diagram-head">
        <span>${esc(headerTitle)}</span>
        ${qtyBadge}
      </div>
      <div class="dim-factor-row">${cardsHtml}</div>
      ${lanesHtml}
    </div>
  `;
}
