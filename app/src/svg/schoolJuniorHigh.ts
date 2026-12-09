// Renderer visual jenjang SMP: diagram Venn, transformasi 2D, sudut lingkaran, dan kesebangunan.
import { esc } from "./shared";
import type { HumanVisualTraceView } from "./humanTypes";

type JuniorHighTrace = Extract<
  HumanVisualTraceView,
  { kind: "venn_diagram" | "geo_transform" | "circle_similarity" }
>;

export function renderJuniorHighVisual(
  visual: JuniorHighTrace,
  _tex: (latex: string) => string,
): string {
  if (visual.kind === "venn_diagram") {
    const fmtList = (arr: string[], max = 6) => {
      if (arr.length === 0) return "∅";
      if (arr.length <= max) return arr.join(", ");
      return `${arr.slice(0, max).join(", ")} (+${arr.length - max})`;
    };
    const W = 400;
    const H = visual.set_count === 3 ? 250 : 210;
    let bodySvg = "";
    if (visual.set_count === 2) {
      bodySvg = `
        <circle cx="152" cy="112" r="74" fill="rgba(14,165,233,0.16)" stroke="#0ea5e9" stroke-width="2"/>
        <circle cx="248" cy="112" r="74" fill="rgba(139,92,246,0.16)" stroke="#8b5cf6" stroke-width="2"/>
        <text x="116" y="30" text-anchor="middle" font-size="13" font-weight="800" fill="#0ea5e9">${esc(visual.label_a)}</text>
        <text x="284" y="30" text-anchor="middle" font-size="13" font-weight="800" fill="#8b5cf6">${esc(visual.label_b)}</text>
        <text x="122" y="116" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.only_a, 5))}</text>
        <text x="200" y="116" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${esc(fmtList(visual.ab_only, 4))}</text>
        <text x="278" y="116" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.only_b, 5))}</text>
      `;
    } else {
      const lc = visual.label_c ?? "C";
      bodySvg = `
        <circle cx="162" cy="100" r="64" fill="rgba(14,165,233,0.15)" stroke="#0ea5e9" stroke-width="1.8"/>
        <circle cx="238" cy="100" r="64" fill="rgba(139,92,246,0.15)" stroke="#8b5cf6" stroke-width="1.8"/>
        <circle cx="200" cy="160" r="64" fill="rgba(16,185,129,0.15)" stroke="#10b981" stroke-width="1.8"/>
        <text x="120" y="30" text-anchor="middle" font-size="12.5" font-weight="800" fill="#0ea5e9">${esc(visual.label_a)}</text>
        <text x="280" y="30" text-anchor="middle" font-size="12.5" font-weight="800" fill="#8b5cf6">${esc(visual.label_b)}</text>
        <text x="284" y="218" text-anchor="middle" font-size="12.5" font-weight="800" fill="#10b981">${esc(lc)}</text>
        <text x="132" y="96" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.only_a, 3))}</text>
        <text x="268" y="96" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.only_b, 3))}</text>
        <text x="200" y="196" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.only_c, 3))}</text>
        <text x="200" y="84" text-anchor="middle" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.ab_only, 3))}</text>
        <text x="164" y="144" text-anchor="middle" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.ac_only, 3))}</text>
        <text x="236" y="144" text-anchor="middle" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(fmtList(visual.bc_only, 3))}</text>
        <text x="200" y="124" text-anchor="middle" font-size="10.5" font-weight="900" font-family="var(--font-mono)" fill="#f59e0b">${esc(fmtList(visual.abc_all, 3))}</text>
      `;
    }
    const outsideTag = visual.has_universe
      ? `<text x="18" y="24" font-size="11" font-weight="800" fill="var(--ink-muted)">S</text>
         <text x="18" y="${H - 12}" font-size="10.5" font-family="var(--font-mono)" fill="var(--ink-muted)">Luar: ${esc(fmtList(visual.outside, 6))}</text>`
      : "";

    const vennSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="4" y="4" width="${W - 8}" height="${H - 8}" rx="12" fill="var(--paper)" stroke="var(--line-strong)" stroke-width="1.4"/>
      ${outsideTag}
      ${bodySvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>${esc(visual.inclusion_exclusion_note)}</span>
        </div>
        <div class="human-svg-wrap">${vennSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>IRISAN (${esc(visual.label_a)} ∩ ${esc(visual.label_b)})</span><strong>${esc(fmtList(visual.inter_ab, 8))}</strong></div>
          <div class="radix-base-pill"><span>GABUNGAN</span><strong>${esc(fmtList(visual.union_all, 8))}</strong></div>
          <div class="radix-base-pill"><span>SELISIH (${esc(visual.label_a)} − ${esc(visual.label_b)})</span><strong>${esc(fmtList(visual.diff_ab, 8))}</strong></div>
          <div class="radix-base-pill"><span>SELISIH (${esc(visual.label_b)} − ${esc(visual.label_a)})</span><strong>${esc(fmtList(visual.diff_ba, 8))}</strong></div>
        </div>
      </div>
    `;
  }

  // 11. Transformasi Geometri 2D (Kartesius SMP)
  if (visual.kind === "geo_transform") {
    const S = 260;
    const pad = 28;
    const ptsX = [0, visual.ax_f64, visual.bx_f64, visual.center_x];
    const ptsY = [0, visual.ay_f64, visual.by_f64, visual.center_y];
    if (visual.mirror_axis === "x=h" && visual.mirror_const !== null) ptsX.push(visual.mirror_const);
    if (visual.mirror_axis === "y=k" && visual.mirror_const !== null) ptsY.push(visual.mirror_const);

    const maxAbs = Math.max(
      4,
      ...ptsX.map((v) => Math.abs(v)),
      ...ptsY.map((v) => Math.abs(v)),
    );
    const bound = Math.ceil(maxAbs + 1.5);
    const mapX = (x: number) => pad + ((x + bound) / (2 * bound)) * (S - 2 * pad);
    const mapY = (y: number) => S - pad - ((y + bound) / (2 * bound)) * (S - 2 * pad);

    const ox = mapX(0);
    const oy = mapY(0);
    const axp = mapX(visual.ax_f64);
    const ayp = mapY(visual.ay_f64);
    const bxp = mapX(visual.bx_f64);
    const byp = mapY(visual.by_f64);
    const cxp = mapX(visual.center_x);
    const cyp = mapY(visual.center_y);

    let extraSvg = "";
    if (visual.transform_kind === "translasi") {
      extraSvg = `<line x1="${axp.toFixed(1)}" y1="${ayp.toFixed(1)}" x2="${bxp.toFixed(1)}" y2="${byp.toFixed(1)}" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 3"/>`;
    } else if (visual.transform_kind === "refleksi") {
      const m = visual.mirror_axis;
      if (m === "x") {
        extraSvg = `<line x1="${pad}" y1="${oy.toFixed(1)}" x2="${S - pad}" y2="${oy.toFixed(1)}" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 3"/>`;
      } else if (m === "y") {
        extraSvg = `<line x1="${ox.toFixed(1)}" y1="${pad}" x2="${ox.toFixed(1)}" y2="${S - pad}" stroke="#f59e0b" stroke-width="2.2" stroke-dasharray="5 3"/>`;
      } else if (m === "y=x") {
        extraSvg = `<line x1="${mapX(-bound).toFixed(1)}" y1="${mapY(-bound).toFixed(1)}" x2="${mapX(bound).toFixed(1)}" y2="${mapY(bound).toFixed(1)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`;
      } else if (m === "y=-x") {
        extraSvg = `<line x1="${mapX(-bound).toFixed(1)}" y1="${mapY(bound).toFixed(1)}" x2="${mapX(bound).toFixed(1)}" y2="${mapY(-bound).toFixed(1)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`;
      } else if (m === "x=h" && visual.mirror_const !== null) {
        const hx = mapX(visual.mirror_const);
        extraSvg = `<line x1="${hx.toFixed(1)}" y1="${pad}" x2="${hx.toFixed(1)}" y2="${S - pad}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`;
      } else if (m === "y=k" && visual.mirror_const !== null) {
        const ky = mapY(visual.mirror_const);
        extraSvg = `<line x1="${pad}" y1="${ky.toFixed(1)}" x2="${S - pad}" y2="${ky.toFixed(1)}" stroke="#f59e0b" stroke-width="2" stroke-dasharray="5 3"/>`;
      }
      extraSvg += `<line x1="${axp.toFixed(1)}" y1="${ayp.toFixed(1)}" x2="${bxp.toFixed(1)}" y2="${byp.toFixed(1)}" stroke="var(--ink-muted)" stroke-width="1.3" stroke-dasharray="3 3"/>`;
    } else if (visual.transform_kind === "rotasi") {
      const rPx = Math.hypot(axp - cxp, ayp - cyp);
      extraSvg = `
        <circle cx="${cxp.toFixed(1)}" cy="${cyp.toFixed(1)}" r="${rPx.toFixed(1)}" fill="none" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="4 3"/>
        <line x1="${cxp.toFixed(1)}" y1="${cyp.toFixed(1)}" x2="${axp.toFixed(1)}" y2="${ayp.toFixed(1)}" stroke="#0ea5e9" stroke-width="1.4" opacity="0.6"/>
        <line x1="${cxp.toFixed(1)}" y1="${cyp.toFixed(1)}" x2="${bxp.toFixed(1)}" y2="${byp.toFixed(1)}" stroke="#10b981" stroke-width="1.4" opacity="0.6"/>
        <circle cx="${cxp.toFixed(1)}" cy="${cyp.toFixed(1)}" r="3.5" fill="#f59e0b"/>
      `;
    } else {
      extraSvg = `
        <line x1="${cxp.toFixed(1)}" y1="${cyp.toFixed(1)}" x2="${axp.toFixed(1)}" y2="${ayp.toFixed(1)}" stroke="#0ea5e9" stroke-width="1.5" stroke-dasharray="3 3"/>
        <line x1="${cxp.toFixed(1)}" y1="${cyp.toFixed(1)}" x2="${bxp.toFixed(1)}" y2="${byp.toFixed(1)}" stroke="#10b981" stroke-width="1.8" stroke-dasharray="4 2"/>
        <circle cx="${cxp.toFixed(1)}" cy="${cyp.toFixed(1)}" r="3.5" fill="#f59e0b"/>
      `;
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${pad}" y1="${oy.toFixed(1)}" x2="${S - pad}" y2="${oy.toFixed(1)}" stroke="var(--line-strong)" stroke-width="1.2"/>
      <line x1="${ox.toFixed(1)}" y1="${pad}" x2="${ox.toFixed(1)}" y2="${S - pad}" stroke="var(--line-strong)" stroke-width="1.2"/>
      <text x="${S - pad + 8}" y="${(oy + 4).toFixed(1)}" font-size="10" font-weight="700" fill="var(--ink-muted)">x</text>
      <text x="${(ox + 5).toFixed(1)}" y="${pad - 6}" font-size="10" font-weight="700" fill="var(--ink-muted)">y</text>
      ${extraSvg}
      <circle cx="${axp.toFixed(1)}" cy="${ayp.toFixed(1)}" r="5.5" fill="#0ea5e9"/>
      <text x="${(axp + 8).toFixed(1)}" y="${(ayp - 6).toFixed(1)}" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#0ea5e9">A(${esc(visual.ax_str)},${esc(visual.ay_str)})</text>
      <circle cx="${bxp.toFixed(1)}" cy="${byp.toFixed(1)}" r="5.5" fill="#10b981"/>
      <text x="${(bxp + 8).toFixed(1)}" y="${(byp + 14).toFixed(1)}" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">A'(${esc(visual.bx_str)},${esc(visual.by_str)})</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>${esc(visual.param_label)}</span>
          <span>Aturan: <strong>${esc(visual.rule_label)}</strong></span>
        </div>
        <div class="human-svg-wrap">${svg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>TITIK ASAL (A)</span><strong>(${esc(visual.ax_str)}, ${esc(visual.ay_str)})</strong></div>
          <div class="radix-base-pill"><span>BAYANGAN (A')</span><strong>(${esc(visual.bx_str)}, ${esc(visual.by_str)})</strong></div>
        </div>
      </div>
    `;
  }

  // 12. Sudut Lingkaran & Kesebangunan Segitiga (SMP)
  if (visual.kind === "circle_similarity") {
    if (visual.mode === "circle_angle") {
      const S = 240;
      const cx = S / 2;
      const cy = S / 2;
      const R = 86;
      const cDeg = Math.max(10, Math.min(340, visual.central_deg ?? 80));
      const half = cDeg / 2;
      const toRad = (deg: number) => (deg * Math.PI) / 180;
      const angA = 90 + half;
      const angB = 90 - half;
      const pA = { x: cx + R * Math.cos(toRad(angA)), y: cy + R * Math.sin(toRad(angA)) };
      const pB = { x: cx + R * Math.cos(toRad(angB)), y: cy + R * Math.sin(toRad(angB)) };
      const pC = { x: cx, y: cy - R };
      const largeArc = cDeg > 180 ? 1 : 0;

      const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
        <circle cx="${cx}" cy="${cy}" r="${R}" fill="var(--paper)" stroke="var(--line-strong)" stroke-width="2"/>
        <path d="M ${cx} ${cy} L ${pB.x.toFixed(1)} ${pB.y.toFixed(1)} A ${R} ${R} 0 ${largeArc} 1 ${pA.x.toFixed(1)} ${pA.y.toFixed(1)} Z" fill="rgba(139,92,246,0.18)" stroke="#8b5cf6" stroke-width="1.8"/>
        <polygon points="${pC.x.toFixed(1)},${pC.y.toFixed(1)} ${pA.x.toFixed(1)},${pA.y.toFixed(1)} ${pB.x.toFixed(1)},${pB.y.toFixed(1)}" fill="rgba(14,165,233,0.12)" stroke="#0ea5e9" stroke-width="1.8"/>
        <circle cx="${cx}" cy="${cy}" r="4" fill="#8b5cf6"/>
        <circle cx="${pA.x.toFixed(1)}" cy="${pA.y.toFixed(1)}" r="4" fill="var(--ink-text)"/>
        <circle cx="${pB.x.toFixed(1)}" cy="${pB.y.toFixed(1)}" r="4" fill="var(--ink-text)"/>
        <circle cx="${pC.x.toFixed(1)}" cy="${pC.y.toFixed(1)}" r="4" fill="#0ea5e9"/>
        <text x="${cx + 10}" y="${cy - 6}" font-size="11" font-weight="800" fill="#8b5cf6">O (${esc(visual.primary_value)})</text>
        <text x="${pC.x}" y="${pC.y - 10}" text-anchor="middle" font-size="11" font-weight="800" fill="#0ea5e9">C (${esc(visual.secondary_value)})</text>
        <text x="${(pA.x - 12).toFixed(1)}" y="${(pA.y + 14).toFixed(1)}" font-size="11" font-weight="800" fill="var(--ink-text)">A</text>
        <text x="${(pB.x + 8).toFixed(1)}" y="${(pB.y + 14).toFixed(1)}" font-size="11" font-weight="800" fill="var(--ink-text)">B</text>
      </svg>`;

      return `
        <div class="human-visual-stage">
          <div class="human-svg-wrap">${svg}</div>
          <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
            <div class="radix-base-pill"><span>${esc(visual.primary_label)}</span><strong>${esc(visual.primary_value)}</strong></div>
            <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
            <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
          </div>
        </div>
      `;
    }

    const W = 400;
    const H = 180;
    const a1 = visual.side_a1 ?? 6;
    const a2 = visual.side_a2 ?? 9;
    const b1 = visual.side_b1 ?? 4;
    const ratioVis = Math.max(0.55, Math.min(1.55, a2 / Math.max(0.001, a1)));
    const base1 = 76;
    const h1 = 68;
    const base2 = Math.min(130, Math.max(54, base1 * ratioVis));
    const h2 = Math.min(115, Math.max(48, h1 * ratioVis));

    const t1x = 36;
    const t1y = 148;
    const t2x = 220;
    const t2y = 148;

    const simSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <polygon points="${t1x},${t1y} ${t1x + base1},${t1y} ${t1x + base1 * 0.25},${t1y - h1}" fill="rgba(14,165,233,0.14)" stroke="#0ea5e9" stroke-width="2"/>
      <text x="${t1x + base1 / 2}" y="${t1y + 16}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#0ea5e9">${esc(String(a1))}</text>
      <text x="${t1x - 10}" y="${t1y - h1 / 2}" text-anchor="end" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#8b5cf6">${esc(String(b1))}</text>
      <text x="${t1x + base1 / 2}" y="${t1y - h1 - 8}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-muted)">△ABC</text>

      <text x="176" y="108" text-anchor="middle" font-size="22" font-weight="800" fill="#f59e0b">~</text>
      <text x="176" y="126" text-anchor="middle" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#f59e0b">× ${esc(visual.scale_str ?? "")}</text>

      <polygon points="${t2x},${t2y} ${(t2x + base2).toFixed(1)},${t2y} ${(t2x + base2 * 0.25).toFixed(1)},${(t2y - h2).toFixed(1)}" fill="rgba(16,185,129,0.14)" stroke="#10b981" stroke-width="2"/>
      <text x="${(t2x + base2 / 2).toFixed(1)}" y="${t2y + 16}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#0ea5e9">${esc(String(a2))}</text>
      <text x="${t2x - 8}" y="${(t2y - h2 / 2).toFixed(1)}" text-anchor="end" font-size="12" font-weight="900" font-family="var(--font-mono)" fill="#10b981">x=${esc(visual.primary_value)}</text>
      <text x="${(t2x + base2 / 2).toFixed(1)}" y="${(t2y - h2 - 8).toFixed(1)}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-muted)">△DEF</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${simSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="radix-base-pill"><span>${esc(visual.primary_label)}</span><strong>${esc(visual.primary_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
        </div>
      </div>
    `;
  }

  return "";
}
