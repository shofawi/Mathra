// Renderer visual metode hitung intuitif: Horner, Pascal, jarak mutlak, Gauss, dan tabel kebenaran.
import { esc } from "./shared";
import type { HumanVisualTraceView } from "./humanTypes";

type HumanMethodTrace = Extract<
  HumanVisualTraceView,
  { kind: "horner" | "pascal" | "abs_distance" | "sequence_gauss" | "truth_table" }
>;

export function renderHumanMethodVisual(
  visual: HumanMethodTrace,
  tex: (latex: string) => string,
): string {
  if (visual.kind === "horner") {
    const cols = visual.coeffs.length;
    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>Akar pembagi: <strong>${esc(visual.var)} = ${esc(visual.k_str)}</strong></span>
          <span>Alur: <strong>Turun → × ${esc(visual.k_str)} → Tambah (+)</strong></span>
        </div>
        <div class="horner-table-wrap">
          <table class="horner-table">
            <tbody>
              <tr class="horner-row-coeff">
                <td class="horner-k-cell" rowspan="2">k = ${esc(visual.k_str)}</td>
                ${visual.coeffs.map((c) => `<td>${esc(c)}</td>`).join("")}
              </tr>
              <tr class="horner-row-prod">
                ${visual.products
                  .map((p, i) => `<td>${i === 0 ? "↓" : `<span class="horner-mul-tag">↗</span> ${esc(p)}`}</td>`)
                  .join("")}
              </tr>
              <tr class="horner-row-res">
                <td class="horner-plus-cell">+</td>
                ${visual.results
                  .map(
                    (r, i) =>
                      `<td class="${i === cols - 1 ? "horner-rem-cell" : "horner-q-cell"}">${esc(r)}${i === cols - 1 ? '<span class="horner-sub-lbl">Sisa</span>' : ""}</td>`,
                  )
                  .join("")}
              </tr>
            </tbody>
          </table>
        </div>
        <div class="human-summary-row">
          <span>Hasil bagi: ${tex(visual.quotient_latex)}</span>
          <span class="human-pill-ok">Sisa R = ${esc(visual.remainder_str)}</span>
        </div>
      </div>
    `;
  }

  if (visual.kind === "pascal") {
    const W = 380;
    const rowH = 30;
    const H = Math.max(120, 26 + visual.rows.length * rowH + 14);
    const cellGap = Math.min(44, Math.floor((W - 32) / Math.max(1, visual.rows.length)));
    const cx = W / 2;
    const lastIdx = visual.rows.length - 1;
    let linesSvg = "";
    let nodesSvg = "";

    visual.rows.forEach((row, r) => {
      const y = 22 + r * rowH;
      const startX = cx - ((row.length - 1) * cellGap) / 2;
      const isTarget = r === lastIdx;
      row.forEach((val, j) => {
        const x = startX + j * cellGap;
        if (isTarget && r > 0) {
          const prevY = 22 + (r - 1) * rowH;
          const prevStart = cx - ((r - 1) * cellGap) / 2;
          if (j > 0) {
            const px = prevStart + (j - 1) * cellGap;
            linesSvg += `<line x1="${px.toFixed(1)}" y1="${(prevY + 10).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y - 11).toFixed(1)}" stroke="#10b981" stroke-width="1.4" stroke-opacity="0.72"/>`;
          }
          if (j < r) {
            const px = prevStart + j * cellGap;
            linesSvg += `<line x1="${px.toFixed(1)}" y1="${(prevY + 10).toFixed(1)}" x2="${x.toFixed(1)}" y2="${(y - 11).toFixed(1)}" stroke="#10b981" stroke-width="1.4" stroke-opacity="0.72"/>`;
          }
        }
        nodesSvg += `
          <rect x="${(x - 15).toFixed(1)}" y="${(y - 11).toFixed(1)}" width="30" height="22" rx="6"
                fill="${isTarget ? "rgba(16,185,129,0.22)" : "rgba(148,163,184,0.12)"}"
                stroke="${isTarget ? "#10b981" : "var(--line)"}" stroke-width="${isTarget ? "1.6" : "1"}"/>
          <text x="${x.toFixed(1)}" y="${(y + 4).toFixed(1)}" text-anchor="middle"
                font-size="11" font-weight="${isTarget ? "800" : "600"}" font-family="var(--font-mono)"
                fill="${isTarget ? "#059669" : "var(--ink-text)"}">${esc(val)}</text>
        `;
      });
    });

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      ${linesSvg}
      ${nodesSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${svg}</div>
        <div class="pascal-terms-strip">
          ${visual.terms
            .map(
              (t) =>
                `<div class="pascal-term-chip"><span class="pt-c">C=${esc(t.coeff)}</span><div>${tex(t.term_latex)}</div></div>`,
            )
            .join("")}
        </div>
      </div>
    `;
  }

  if (visual.kind === "abs_distance") {
    const W = 380;
    const H = 136;
    const yAxis = 82;
    const xL = 96;
    const xC = 190;
    const xR = 284;

    let shadeSvg = "";
    if (visual.region_mode === "inside") {
      shadeSvg = `<line x1="${xL}" y1="${yAxis}" x2="${xR}" y2="${yAxis}" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>`;
    } else if (visual.region_mode === "outside") {
      shadeSvg = `
        <line x1="22" y1="${yAxis}" x2="${xL}" y2="${yAxis}" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>
        <line x1="${xR}" y1="${yAxis}" x2="${W - 22}" y2="${yAxis}" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>
      `;
    } else if (visual.region_mode === "all") {
      shadeSvg = `<line x1="22" y1="${yAxis}" x2="${W - 22}" y2="${yAxis}" stroke="#10b981" stroke-width="6" stroke-linecap="round"/>`;
    }

    const ptFill = visual.closed ? "#10b981" : "var(--paper)";
    const arcsSvg =
      visual.region_mode === "none" || visual.region_mode === "all"
        ? ""
        : visual.region_mode === "single"
          ? `<circle cx="${xC}" cy="${yAxis}" r="6" fill="#10b981" stroke="#ffffff" stroke-width="1.5"/>`
          : `
            <path d="M ${xC} ${yAxis - 8} Q ${(xC + xL) / 2} 24 ${xL} ${yAxis - 8}" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="4 3"/>
            <path d="M ${xC} ${yAxis - 8} Q ${(xC + xR) / 2} 24 ${xR} ${yAxis - 8}" fill="none" stroke="#0284c7" stroke-width="1.8" stroke-dasharray="4 3"/>
            <text x="${(xC + xL) / 2}" y="30" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#0284c7">−${esc(visual.radius_str)}</text>
            <text x="${(xC + xR) / 2}" y="30" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#0284c7">+${esc(visual.radius_str)}</text>
            <circle cx="${xL}" cy="${yAxis}" r="5.5" fill="${ptFill}" stroke="#10b981" stroke-width="2.2"/>
            <circle cx="${xR}" cy="${yAxis}" r="5.5" fill="${ptFill}" stroke="#10b981" stroke-width="2.2"/>
            <text x="${xL}" y="${yAxis + 22}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(visual.left_str)}</text>
            <text x="${xR}" y="${yAxis + 22}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(visual.right_str)}</text>
          `;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="20" y1="${yAxis}" x2="${W - 20}" y2="${yAxis}" stroke="var(--line-strong)" stroke-width="2"/>
      ${shadeSvg}
      ${arcsSvg}
      <polygon points="${xC},${yAxis - 7} ${xC + 6},${yAxis} ${xC},${yAxis + 7} ${xC - 6},${yAxis}" fill="#f59e0b"/>
      <text x="${xC}" y="${yAxis + 22}" text-anchor="middle" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="#d97706">c=${esc(visual.center_str)}</text>
      <text x="${W / 2}" y="${H - 10}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-muted)">${esc(visual.solution_display)}</text>
    </svg>`;

    return `<div class="human-visual-stage"><div class="human-svg-wrap">${svg}</div></div>`;
  }

  if (visual.kind === "sequence_gauss") {
    const W = 380;
    const H = 152;
    const count = Math.max(1, visual.terms.length);
    const boxW = Math.min(50, Math.floor((W - 36) / count) - 6);
    const gap = Math.max(6, Math.floor((W - 36 - count * boxW) / Math.max(1, count - 1)));
    const startX = (W - (count * boxW + (count - 1) * gap)) / 2;
    const yBox = 56;
    const stepPrefix = visual.seq_kind === "arithmetic" ? "+" : "×";

    let boxesSvg = "";
    let jumpsSvg = "";
    let gaussSvg = "";

    visual.terms.forEach((t, i) => {
      const x = startX + i * (boxW + gap);
      const cx = x + boxW / 2;
      const isDots = t === "...";
      boxesSvg += `
        <rect x="${x.toFixed(1)}" y="${yBox}" width="${boxW}" height="28" rx="7"
              fill="${isDots ? "transparent" : "rgba(56,189,248,0.14)"}"
              stroke="${isDots ? "none" : "#0284c7"}" stroke-width="1.4"/>
        <text x="${cx.toFixed(1)}" y="${yBox + 18}" text-anchor="middle" font-size="11" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(t)}</text>
      `;
      if (i < count - 1 && !isDots && visual.terms[i + 1] !== "...") {
        const nx = startX + (i + 1) * (boxW + gap) + boxW / 2;
        jumpsSvg += `
          <path d="M ${cx.toFixed(1)} ${yBox - 3} Q ${((cx + nx) / 2).toFixed(1)} 20 ${nx.toFixed(1)} ${yBox - 3}" fill="none" stroke="#f59e0b" stroke-width="1.3"/>
          <text x="${((cx + nx) / 2).toFixed(1)}" y="24" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#d97706">${stepPrefix}${esc(visual.step_str)}</text>
        `;
      }
    });

    if (visual.seq_kind === "arithmetic" && visual.pair_sum_str && count >= 2) {
      const pairsToDraw = Math.min(2, Math.floor(count / 2));
      for (let p = 0; p < pairsToDraw; p++) {
        const x1 = startX + p * (boxW + gap) + boxW / 2;
        const x2 = startX + (count - 1 - p) * (boxW + gap) + boxW / 2;
        const depth = yBox + 28 + 24 + p * 18;
        const col = p === 0 ? "#10b981" : "#8b5cf6";
        gaussSvg += `
          <path d="M ${x1.toFixed(1)} ${yBox + 30} Q ${((x1 + x2) / 2).toFixed(1)} ${depth} ${x2.toFixed(1)} ${yBox + 30}" fill="none" stroke="${col}" stroke-width="1.8"/>
          <text x="${((x1 + x2) / 2).toFixed(1)}" y="${depth + 4}" text-anchor="middle" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="${col}">= ${esc(visual.pair_sum_str)}</text>
        `;
      }
    }

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      ${jumpsSvg}
      ${boxesSvg}
      ${gaussSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${svg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(${visual.inf_sum_str ? 3 : 2},1fr)">
          <div class="radix-base-pill"><span>SUKU KE-${visual.n} (Uₙ)</span><strong>${esc(visual.un_str)}</strong></div>
          <div class="radix-base-pill"><span>JUMLAH (Sₙ)</span><strong>${esc(visual.sn_str)}</strong></div>
          ${visual.inf_sum_str ? `<div class="radix-base-pill"><span>TAK HINGGA (S∞)</span><strong>${esc(visual.inf_sum_str)}</strong></div>` : ""}
        </div>
      </div>
    `;
  }

  // 5. Propositional Logic Truth Table
  if (visual.kind === "truth_table") {
    const clsTone =
      visual.classification === "Tautologi"
        ? "is-taut"
        : visual.classification === "Kontradiksi"
          ? "is-contra"
          : "is-cont";

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>Status: <strong class="truth-verdict ${clsTone}">${esc(visual.classification)}</strong></span>
          <span>Benar: <strong>${visual.true_count} / ${visual.total_rows} baris</strong></span>
        </div>
        <div class="horner-table-wrap">
          <table class="truth-table">
            <thead>
              <tr>
                ${visual.headers
                  .map((h, i) => `<th class="${i === visual.headers.length - 1 ? "is-final" : ""}">${esc(h)}</th>`)
                  .join("")}
              </tr>
            </thead>
            <tbody>
              ${visual.rows
                .map(
                  (r) => `
                  <tr>
                    ${r
                      .map(
                        (val, i) =>
                          `<td class="${i === r.length - 1 ? "is-final" : ""}"><span class="truth-pill ${val ? "is-true" : "is-false"}">${val ? "B (1)" : "S (0)"}</span></td>`,
                      )
                      .join("")}
                  </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  return "";
}
