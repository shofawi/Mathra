// Renderer visual jenjang SD: perbandingan/skala, jam analog, perkalian kisi, dan diagram 360 derajat.
import { esc } from "./shared";
import type { HumanVisualTraceView } from "./humanTypes";

type ElementaryTrace = Extract<
  HumanVisualTraceView,
  { kind: "ratio_scale" | "clock_angle" | "lattice_mul" | "pie_chart" }
>;

export function renderElementaryVisual(
  visual: ElementaryTrace,
  _tex: (latex: string) => string,
): string {
  if (visual.kind === "ratio_scale") {
    const W = 420;
    const H = 166;
    const isCross = visual.mode === "senilai";
    const isInverse = visual.mode === "berbalik";
    const modeLabel = isCross
      ? "KALI SILANG (SENILAI)"
      : isInverse
        ? "KALI SEJAJAR (BERBALIK NILAI)"
        : "SEGITIGA SKALA PETA (JP · S · JS)";

    const arrowsSvg = isCross
      ? `
        <line x1="156" y1="62" x2="264" y2="118" stroke="#0ea5e9" stroke-width="2.2" stroke-dasharray="5 3"/>
        <line x1="156" y1="118" x2="264" y2="62" stroke="#8b5cf6" stroke-width="2.2" stroke-dasharray="5 3"/>
        <circle cx="210" cy="90" r="13" fill="var(--paper)" stroke="#0ea5e9" stroke-width="1.5"/>
        <text x="210" y="94" text-anchor="middle" font-size="13" font-weight="800" fill="#0ea5e9">×</text>
      `
      : isInverse
        ? `
        <line x1="156" y1="58" x2="264" y2="58" stroke="#10b981" stroke-width="2.4"/>
        <line x1="156" y1="122" x2="264" y2="122" stroke="#f59e0b" stroke-width="2.4"/>
        <text x="210" y="52" text-anchor="middle" font-size="11" font-weight="800" fill="#10b981">× sejajar</text>
        <text x="210" y="116" text-anchor="middle" font-size="11" font-weight="800" fill="#f59e0b">× sejajar</text>
      `
        : `
        <line x1="156" y1="58" x2="264" y2="58" stroke="#0ea5e9" stroke-width="2" stroke-dasharray="4 3"/>
        <line x1="156" y1="122" x2="264" y2="122" stroke="#10b981" stroke-width="2.4"/>
        <text x="210" y="52" text-anchor="middle" font-size="10.5" font-weight="700" fill="#0ea5e9">skala peta</text>
        <text x="210" y="116" text-anchor="middle" font-size="10.5" font-weight="800" fill="#10b981">sebanding</text>
      `;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <text x="${W / 2}" y="22" text-anchor="middle" font-size="10.5" font-weight="800" letter-spacing="0.06em" fill="var(--ink-muted)">${esc(modeLabel)}</text>
      ${arrowsSvg}
      <rect x="20" y="36" width="136" height="44" rx="9" fill="var(--surface)" stroke="var(--line)"/>
      <text x="88" y="51" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${esc(visual.label_a1)}</text>
      <text x="88" y="70" text-anchor="middle" font-size="13.5" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(visual.val_a1)}</text>

      <rect x="264" y="36" width="136" height="44" rx="9" fill="var(--surface)" stroke="var(--line)"/>
      <text x="332" y="51" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${esc(visual.label_b1)}</text>
      <text x="332" y="70" text-anchor="middle" font-size="13.5" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(visual.val_b1)}</text>

      <rect x="20" y="100" width="136" height="44" rx="9" fill="var(--surface)" stroke="var(--line)"/>
      <text x="88" y="115" text-anchor="middle" font-size="9.5" fill="var(--ink-muted)">${esc(visual.label_a2)}</text>
      <text x="88" y="134" text-anchor="middle" font-size="13.5" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${esc(visual.val_a2)}</text>

      <rect x="264" y="100" width="136" height="44" rx="9" fill="rgba(16,185,129,0.12)" stroke="#10b981" stroke-width="1.8"/>
      <text x="332" y="115" text-anchor="middle" font-size="9.5" font-weight="700" fill="#10b981">${esc(visual.label_b2)}</text>
      <text x="332" y="134" text-anchor="middle" font-size="14" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${esc(visual.val_b2)}</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${svg}</div>
        <div class="horner-banner">
          <span>Hasil: <strong>${esc(visual.result_value)}${visual.result_unit ? " " + esc(visual.result_unit) : ""}</strong></span>
          <span>Cek: <strong>${esc(visual.ratio_check_str)}</strong></span>
        </div>
      </div>
    `;
  }

  // 7. Sudut Jam Analog (SD)
  if (visual.kind === "clock_angle") {
    const S = 240;
    const cx = S / 2;
    const cy = S / 2;
    const R = 98;

    const degToRad = (deg: number) => ((deg - 90) * Math.PI) / 180;
    const polar = (deg: number, radius: number) => ({
      x: cx + Math.cos(degToRad(deg)) * radius,
      y: cy + Math.sin(degToRad(deg)) * radius,
    });

    // Determine shortest sweep arc from startDeg to endDeg
    const hDeg = ((visual.hour_angle_f64 % 360) + 360) % 360;
    const mDeg = ((visual.minute_angle_f64 % 360) + 360) % 360;
    const cwDiff = (mDeg - hDeg + 360) % 360;
    const startDeg = cwDiff <= 180 ? hDeg : mDeg;
    const sweepDeg = cwDiff <= 180 ? cwDiff : 360 - cwDiff;
    const endDeg = (startDeg + sweepDeg) % 360;

    let wedgeSvg = "";
    if (sweepDeg > 0.1 && sweepDeg < 359.9) {
      const arcR = 46;
      const p1 = polar(startDeg, arcR);
      const p2 = polar(endDeg, arcR);
      const largeArc = sweepDeg > 180 ? 1 : 0;
      wedgeSvg = `<path d="M ${cx} ${cy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${arcR} ${arcR} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z" fill="rgba(14,165,233,0.22)" stroke="#0ea5e9" stroke-width="1.6"/>`;
    }

    let ticksSvg = "";
    for (let i = 0; i < 60; i++) {
      const isHour = i % 5 === 0;
      const ang = i * 6;
      const pOut = polar(ang, R - 4);
      const pIn = polar(ang, isHour ? R - 13 : R - 8);
      ticksSvg += `<line x1="${pIn.x.toFixed(1)}" y1="${pIn.y.toFixed(1)}" x2="${pOut.x.toFixed(1)}" y2="${pOut.y.toFixed(1)}" stroke="${isHour ? "var(--ink-text)" : "var(--line-strong)"}" stroke-width="${isHour ? "2" : "1"}"/>`;
    }
    let numsSvg = "";
    for (let h = 1; h <= 12; h++) {
      const p = polar(h * 30, R - 24);
      numsSvg += `<text x="${p.x.toFixed(1)}" y="${(p.y + 4).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${h}</text>`;
    }

    const pHour = polar(hDeg, R * 0.52);
    const pMin = polar(mDeg, R * 0.78);

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <circle cx="${cx}" cy="${cy}" r="${R + 6}" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="2"/>
      <circle cx="${cx}" cy="${cy}" r="${R}" fill="var(--paper)" stroke="var(--line)" stroke-width="1.2"/>
      ${wedgeSvg}
      ${ticksSvg}
      ${numsSvg}
      <line x1="${cx}" y1="${cy}" x2="${pHour.x.toFixed(2)}" y2="${pHour.y.toFixed(2)}" stroke="#8b5cf6" stroke-width="4.5" stroke-linecap="round"/>
      <line x1="${cx}" y1="${cy}" x2="${pMin.x.toFixed(2)}" y2="${pMin.y.toFixed(2)}" stroke="#10b981" stroke-width="3" stroke-linecap="round"/>
      <circle cx="${cx}" cy="${cy}" r="5.5" fill="var(--ink-text)"/>
      <circle cx="${cx}" cy="${cy}" r="2.2" fill="var(--paper)"/>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${svg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>SUDUT TERKECIL (${esc(visual.time_label)})</span><strong>${esc(visual.smallest_angle_str)}°</strong></div>
          <div class="radix-base-pill"><span>SUDUT REFLEKS</span><strong>${esc(visual.reflex_angle_str)}°</strong></div>
          <div class="radix-base-pill"><span>JARUM JAM (UNGU)</span><strong>${esc(visual.hour_angle_str)}°</strong></div>
          <div class="radix-base-pill"><span>JARUM MENIT (HIJAU)</span><strong>${esc(visual.minute_angle_str)}°</strong></div>
        </div>
      </div>
    `;
  }

  // 8. Perkalian Kotak / Metode Kisi (Lattice Multiplication SVG)
  if (visual.kind === "lattice_mul") {
    const cols = visual.top_digits.length;
    const rows = visual.right_digits.length;
    const cell = 56;
    const padL = 56;
    const padT = 42;
    const padR = 48;
    const padB = 56;
    const W = padL + cols * cell + padR;
    const H = padT + rows * cell + padB;

    const laneColors = [
      "rgba(14,165,233,0.10)",
      "rgba(139,92,246,0.10)",
      "rgba(16,185,129,0.10)",
      "rgba(245,158,11,0.10)",
    ];

    let cellsSvg = "";
    // Top digits
    for (let c = 0; c < cols; c++) {
      const tx = padL + c * cell + cell / 2;
      cellsSvg += `<text x="${tx}" y="${padT - 12}" text-anchor="middle" font-size="16" font-weight="800" font-family="var(--font-mono)" fill="#0ea5e9">${visual.top_digits[c]}</text>`;
    }
    // Right digits
    for (let r = 0; r < rows; r++) {
      const ry = padT + r * cell + cell / 2 + 6;
      cellsSvg += `<text x="${padL + cols * cell + 18}" y="${ry}" text-anchor="middle" font-size="16" font-weight="800" font-family="var(--font-mono)" fill="#8b5cf6">${visual.right_digits[r]}</text>`;
    }
    // Grid boxes with tinted diagonal lanes
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = padL + c * cell;
        const y = padT + r * cell;
        const item = visual.grid[r][c];
        const baseDiag = (cols - 1 - c) + (rows - 1 - r);
        const onesFill = laneColors[baseDiag % laneColors.length];
        const tensFill = laneColors[(baseDiag + 1) % laneColors.length];
        cellsSvg += `
          <polygon points="${x},${y} ${x + cell},${y} ${x},${y + cell}" fill="${tensFill}"/>
          <polygon points="${x + cell},${y} ${x + cell},${y + cell} ${x},${y + cell}" fill="${onesFill}"/>
          <rect x="${x}" y="${y}" width="${cell}" height="${cell}" fill="none" stroke="var(--line-strong)" stroke-width="1.5"/>
          <line x1="${x}" y1="${y + cell}" x2="${x + cell}" y2="${y}" stroke="var(--line-strong)" stroke-width="1.3"/>
          <text x="${x + 15}" y="${y + 21}" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-muted)">${item.tens}</text>
          <text x="${x + cell - 15}" y="${y + cell - 11}" text-anchor="middle" font-size="14" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${item.ones}</text>
        `;
      }
    }
    for (let r = 0; r < rows; r++) {
      const y = padT + r * cell + cell;
      cellsSvg += `<line x1="${padL}" y1="${y}" x2="${padL - 16}" y2="${y + 16}" stroke="var(--line-strong)" stroke-width="1.1" stroke-dasharray="3 2"/>`;
    }
    for (let c = 1; c < cols; c++) {
      const x = padL + c * cell;
      const y = padT + rows * cell;
      cellsSvg += `<line x1="${x}" y1="${y}" x2="${x - 14}" y2="${y + 14}" stroke="var(--line-strong)" stroke-width="1.1" stroke-dasharray="3 2"/>`;
    }
    // Diagonal output digits along bottom (k = 0..cols-1) and left side (k = cols..cols+rows-1)
    let outSvg = "";
    for (let k = 0; k < cols; k++) {
      const c = cols - 1 - k;
      const x = padL + c * cell + cell / 2;
      const y = padT + rows * cell + 26;
      const carry = visual.diag_carries_in[k];
      outSvg += `<text x="${x}" y="${y}" text-anchor="middle" font-size="16" font-weight="900" font-family="var(--font-mono)" fill="#10b981">${visual.diag_digits_out[k]}</text>`;
      if (carry > 0) {
        outSvg += `<text x="${x + 16}" y="${y - 12}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#f59e0b">+${carry}</text>`;
      }
    }
    for (let j = 0; j < rows; j++) {
      const k = cols + j;
      const r = rows - 1 - j;
      const x = padL - 20;
      const y = padT + r * cell + cell / 2 + 6;
      const carry = visual.diag_carries_in[k];
      outSvg += `<text x="${x}" y="${y}" text-anchor="middle" font-size="16" font-weight="900" font-family="var(--font-mono)" fill="#10b981">${visual.diag_digits_out[k]}</text>`;
      if (carry > 0) {
        outSvg += `<text x="${x}" y="${y - 14}" text-anchor="middle" font-size="9.5" font-weight="800" fill="#f59e0b">+${carry}</text>`;
      }
    }

    const gx = padL - 40;
    const gy1 = padT + 14;
    const gy2 = padT + rows * cell + 42;
    const gx2 = padL + cols * cell - 10;
    outSvg += `
      <path d="M ${gx} ${gy1} L ${gx} ${gy2} L ${gx2} ${gy2}" fill="none" stroke="#10b981" stroke-width="1.6" stroke-dasharray="4 3" opacity="0.75"/>
      <polygon points="${gx2 + 6},${gy2} ${gx2 - 2},${gy2 - 4} ${gx2 - 2},${gy2 + 4}" fill="#10b981" opacity="0.85"/>
    `;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--surface)" stroke="var(--line)"/>
      ${cellsSvg}
      ${outSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>Metode Kisi (Lattice)${visual.negative ? " · hasil negatif" : ""}</span>
          <span>Hasil: <strong>${esc(visual.final_product)}</strong></span>
        </div>
        <div class="human-svg-wrap">${svg}</div>
        <div class="formula-note" style="text-align:center;margin-top:4px">
          Kiri atas kotak = puluhan, kanan bawah = satuan. Jumlahkan warna lorong yang sama dari kanan bawah, lalu baca angka hijau mengikuti panah.
        </div>
      </div>
    `;
  }

  // 9. Diagram Lingkaran SD (Pie Chart SVG + Persen 100% & Derajat 360°)
  if (visual.kind === "pie_chart") {
    const PALETTE = [
      "#0ea5e9",
      "#10b981",
      "#8b5cf6",
      "#f59e0b",
      "#ef4444",
      "#ec4899",
      "#14b8a6",
      "#6366f1",
      "#84cc16",
      "#f97316",
      "#06b6d4",
      "#a855f7",
    ];
    const S = 230;
    const cx = S / 2;
    const cy = S / 2;
    const R = 92;
    const toXY = (deg: number, rad: number) => {
      const a = ((deg - 90) * Math.PI) / 180;
      return { x: cx + Math.cos(a) * rad, y: cy + Math.sin(a) * rad };
    };

    let pieSlicesSvg = "";
    visual.slices.forEach((sl, idx) => {
      const col = PALETTE[idx % PALETTE.length];
      const sweep = sl.end_deg - sl.start_deg;
      if (sweep >= 359.99) {
        pieSlicesSvg += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="${col}" stroke="var(--paper)" stroke-width="2"/>`;
      } else if (sweep > 0.05) {
        const p1 = toXY(sl.start_deg, R);
        const p2 = toXY(sl.end_deg, R);
        const large = sweep > 180 ? 1 : 0;
        pieSlicesSvg += `<path d="M ${cx} ${cy} L ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${R} ${R} 0 ${large} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)} Z" fill="${col}" stroke="var(--paper)" stroke-width="2"/>`;
      }
      if (sweep >= 22) {
        const mid = toXY((sl.start_deg + sl.end_deg) / 2, R * 0.62);
        pieSlicesSvg += `<text x="${mid.x.toFixed(1)}" y="${(mid.y + 4).toFixed(1)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#ffffff">${esc(sl.percent_str)}</text>`;
      }
    });

    const pieSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      ${pieSlicesSvg}
      <circle cx="${cx}" cy="${cy}" r="22" fill="var(--paper)" stroke="var(--line)" stroke-width="1.5"/>
      <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">360°</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>Total Data: <strong>${esc(visual.total_str)}</strong></span>
          <span>Jumlah Juring: <strong>${visual.slices.length} · 100% · 360°</strong></span>
        </div>
        <div class="human-svg-wrap">${pieSvg}</div>
        <div class="horner-table-wrap">
          <table class="truth-table">
            <thead>
              <tr>
                <th>Kategori</th>
                <th>Nilai</th>
                <th>Pecahan</th>
                <th>Persen</th>
                <th class="is-final">Sudut</th>
              </tr>
            </thead>
            <tbody>
              ${visual.slices
                .map((sl, idx) => {
                  const col = PALETTE[idx % PALETTE.length];
                  return `
                    <tr>
                      <td style="text-align:left"><span class="pie-dot" style="background:${col}"></span>${esc(sl.label)}</td>
                      <td>${esc(sl.value_str)}</td>
                      <td>${esc(sl.fraction_str)}</td>
                      <td><strong>${esc(sl.percent_str)}</strong></td>
                      <td class="is-final"><strong>${esc(sl.angle_deg_str)}</strong></td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  return "";
}
