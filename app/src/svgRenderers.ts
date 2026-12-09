import type {
  AlgebraVisualTrace,
  ColumnMulTrace,
  HistogramBin,
  InequalityVisualTrace,
  IntegralVisualTrace,
  MatrixVisualTrace,
  NormalProbResult,
  PorogapitTrace,
  RegressionResult,
  StatsSummary,
  TTestResult,
  UnitVisualDto,
} from "./bridge";

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Generates plain-Indonesian captions for each Porogapit step (shown in the Step Player).
 */
export function porogapitStepCaptions(trace: PorogapitTrace): string[] {
  const div = trace.divisor.replace(/^-/, "");
  return trace.steps.map((st, idx) => {
    const next = trace.steps[idx + 1];
    const base = `Bagi ${st.working_value} dengan ${div} → tulis ${st.quotient_digit} di atas (${st.quotient_digit} × ${div} = ${st.product}), sisa ${st.remainder}`;
    if (next && next.brought_down_digit !== null) {
      return `${base}, lalu turunkan angka ${next.brought_down_digit}`;
    }
    return `${base} (selesai)`;
  });
}

/**
 * Generates plain-Indonesian captions for each Column Multiplication step (shown in the Step Player).
 */
export function columnMulStepCaptions(trace: ColumnMulTrace): string[] {
  const a = trace.multiplicand.replace(/^-/, "");
  const places = ["satuan", "puluhan", "ratusan", "ribuan"];
  const captions = trace.partial_products.map((row) => {
    const place = places[row.shift] ?? `10^${row.shift}`;
    const shiftNote = row.shift > 0 ? ` (geser ${row.shift} kolom ke kiri)` : "";
    return `Kalikan ${a} dengan ${place} ${row.multiplier_digit} → ${row.value}${shiftNote}`;
  });
  if (trace.partial_products.length > 1) {
    captions.push(`Jumlahkan semua baris parsial → hasil akhir ${trace.final_product}`);
  }
  return captions;
}

/**
 * Renders Indonesian long division (Porogapit) as crisp zoom-independent SVG
 * with `data-anim-step` groups and downward drop arrows for step-by-step playback.
 */
export function renderPorogapitSvg(trace: PorogapitTrace, formattedQuotient: string): string {
  const cellW = 24;
  const rowH = 26;
  const absDivisor = trace.divisor.replace(/^-/, "");
  const absDividend = trace.dividend.replace(/^-/, "");

  const leftPad = Math.max(64, absDivisor.length * cellW + 28);
  const topY = 46;
  const maxCol = Math.max(
    absDividend.length,
    ...trace.steps.map((s) => s.digit_column + 1),
  );
  const totalWidth = leftPad + (maxCol + 3) * cellW;
  const totalHeight = topY + (trace.steps.length * 2 + 3) * rowH;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" class="math-svg">`;

  // Quotient digits above the horizontal bracket bar (each tagged with its step index!).
  let qCursorX = leftPad + 8;
  if (trace.is_negative) {
    svg += `<text x="${qCursorX}" y="${topY - 12}" class="svg-quotient">−</text>`;
    qCursorX += 13;
  }
  let decimalDotPlaced = false;
  for (let idx = 0; idx < trace.steps.length; idx++) {
    const st = trace.steps[idx];
    let qPiece = String(st.quotient_digit);
    if (st.is_decimal_step && !decimalDotPlaced) {
      decimalDotPlaced = true;
      qPiece = `,${qPiece}`;
    }
    svg += `<g data-anim-step="${idx}" class="svg-step-grp svg-quot-grp">`;
    svg += `<text x="${qCursorX}" y="${topY - 12}" class="svg-quotient">${esc(qPiece)}</text>`;
    svg += `</g>`;
    qCursorX += qPiece.length * 13;
  }

  // Repeating overline indicator if repeating decimal was detected.
  if (trace.repeating_start !== null) {
    const lastIdx = Math.max(0, trace.steps.length - 1);
    svg += `<g data-anim-step="${lastIdx}" class="svg-step-grp">`;
    svg += `<text x="${qCursorX + 8}" y="${topY - 12}" class="svg-note">desimal berulang (${esc(formattedQuotient)})</text>`;
    svg += `</g>`;
  }

  // Porogapit bracket: curved ")" + top horizontal bar.
  const barEnd = leftPad + Math.max(absDividend.length, maxCol) * cellW + 10;
  svg += `<path d="M ${leftPad - 4} ${topY - 2} Q ${leftPad + 5} ${topY + 13} ${leftPad - 4} ${topY + 28}" fill="none" stroke="var(--svg-axis)" stroke-width="2.2" stroke-linecap="round"/>`;
  svg += `<line x1="${leftPad - 4}" y1="${topY - 2}" x2="${barEnd}" y2="${topY - 2}" stroke="var(--svg-axis)" stroke-width="2.2" stroke-linecap="round"/>`;

  // Divisor on the left of the bracket.
  svg += `<text x="${leftPad - 12}" y="${topY + 20}" text-anchor="end" class="svg-digit svg-divisor">${esc(absDivisor)}</text>`;

  // Dividend digits aligned in fixed-width grid columns.
  for (let i = 0; i < absDividend.length; i++) {
    const cx = leftPad + 12 + i * cellW;
    svg += `<text x="${cx}" y="${topY + 20}" text-anchor="middle" class="svg-digit">${esc(absDividend[i])}</text>`;
  }

  // Step rows: product, minus bar, next working value / remainder + drop arrow.
  let y = topY + rowH + 20;
  for (let idx = 0; idx < trace.steps.length; idx++) {
    const st = trace.steps[idx];
    const rightCol = st.digit_column;

    svg += `<g data-anim-step="${idx}" class="svg-step-grp">`;

    // Product right-aligned to `rightCol`.
    const prodStr = st.product;
    for (let k = 0; k < prodStr.length; k++) {
      const col = rightCol - (prodStr.length - 1 - k);
      const cx = leftPad + 12 + col * cellW;
      svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="svg-digit svg-product">${esc(prodStr[k])}</text>`;
    }

    // Subtraction line & minus sign.
    const lineLeft = leftPad + 12 + (rightCol - Math.max(prodStr.length, st.working_value.length) + 1) * cellW - 10;
    const lineRight = leftPad + 12 + rightCol * cellW + 12;
    svg += `<line x1="${lineLeft}" y1="${y + 6}" x2="${lineRight}" y2="${y + 6}" stroke="var(--svg-axis)" stroke-width="1.6"/>`;
    svg += `<text x="${lineRight + 8}" y="${y + 4}" class="svg-minus">−</text>`;

    // Remainder (or next step's working value with brought-down digit + drop arrow!).
    y += rowH;
    const nextStep = trace.steps[idx + 1];
    if (nextStep) {
      const nextWork = nextStep.working_value;
      const nextRight = nextStep.digit_column;
      for (let k = 0; k < nextWork.length; k++) {
        const col = nextRight - (nextWork.length - 1 - k);
        const cx = leftPad + 12 + col * cellW;
        const isBroughtDown = k === nextWork.length - 1 && nextStep.brought_down_digit !== null;
        if (isBroughtDown) {
          const arrowStartY = topY + 26;
          const arrowEndY = y - 16;
          if (arrowEndY > arrowStartY + 4) {
            svg += `<line x1="${cx}" y1="${arrowStartY}" x2="${cx}" y2="${arrowEndY}" stroke="var(--vector-cyan)" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.65"/>`;
            svg += `<path d="M ${cx - 3} ${arrowEndY - 3} L ${cx} ${arrowEndY + 1} L ${cx + 3} ${arrowEndY - 3}" fill="none" stroke="var(--vector-cyan)" stroke-width="1.3"/>`;
          }
        }
        const cls = isBroughtDown ? "svg-digit svg-brought" : "svg-digit svg-mid-rem";
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="${cls}">${esc(nextWork[k])}</text>`;
      }
    } else {
      const remStr = st.remainder;
      const isZeroRem = trace.remainder === "0";
      const remCls = isZeroRem ? "svg-digit svg-rem" : "svg-digit svg-rem-nonzero";
      for (let k = 0; k < remStr.length; k++) {
        const col = rightCol - (remStr.length - 1 - k);
        const cx = leftPad + 12 + col * cellW;
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="${remCls}">${esc(remStr[k])}</text>`;
      }
      svg += `<text x="${leftPad + 12 + (rightCol + 1) * cellW + 8}" y="${y}" class="${isZeroRem ? "svg-note" : "svg-note svg-rem-note"}">sisa ${esc(trace.remainder)}</text>`;
    }

    svg += `</g>`;
    y += rowH;
  }

  svg += "</svg>";
  return svg;
}

/**
 * Renders column multiplication (Perkalian Bersusun) as crisp SVG
 * with `data-anim-step` groups for each partial product row and final sum.
 */
export function renderColumnMulSvg(trace: ColumnMulTrace): string {
  const cellW = 24;
  const rowH = 28;
  const absA = trace.multiplicand.replace(/^-/, "");
  const absB = trace.multiplier.replace(/^-/, "");
  const absFinal = trace.final_product.replace(/^-/, "");
  const cols = Math.max(absA.length, absB.length, absFinal.length) + 2;
  const width = cols * cellW + 52;
  const rows = 2 + trace.partial_products.length + (trace.partial_products.length > 1 ? 1 : 0);
  const height = rows * rowH + 44;
  const rightX = width - 44;

  const drawRightAligned = (text: string, y: number, shift: number, cls: string) => {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const offsetFromRight = shift + (text.length - 1 - i);
      const x = rightX - offsetFromRight * cellW;
      out += `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${esc(text[i])}</text>`;
    }
    return out;
  };

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="math-svg">`;
  let y = 32;
  svg += drawRightAligned(absA, y, 0, "svg-digit");
  y += rowH;
  svg += drawRightAligned(absB, y, 0, "svg-digit");
  svg += `<line x1="20" y1="${y + 8}" x2="${rightX + 14}" y2="${y + 8}" stroke="var(--svg-axis)" stroke-width="2"/>`;
  svg += `<text x="${rightX + 24}" y="${y + 5}" class="svg-minus">×</text>`;

  y += rowH + 4;
  trace.partial_products.forEach((row, idx) => {
    svg += `<g data-anim-step="${idx}" class="svg-step-grp">`;
    svg += drawRightAligned(row.value, y, row.shift, "svg-digit svg-product");
    svg += `</g>`;
    y += rowH;
  });

  if (trace.partial_products.length > 1) {
    const sumIdx = trace.partial_products.length;
    svg += `<g data-anim-step="${sumIdx}" class="svg-step-grp">`;
    svg += `<line x1="20" y1="${y - rowH + 8}" x2="${rightX + 14}" y2="${y - rowH + 8}" stroke="var(--svg-axis)" stroke-width="2"/>`;
    svg += `<text x="${rightX + 24}" y="${y - rowH + 5}" class="svg-minus">+</text>`;
    svg += drawRightAligned(trace.final_product, y + 4, 0, "svg-digit svg-quotient");
    svg += `</g>`;
  } else if (trace.is_negative) {
    svg += `<text x="${rightX + 24}" y="${y - rowH}" class="svg-note">tanda (−)</text>`;
  }

  svg += "</svg>";
  return svg;
}

let chartSvgUid = 0;
function nextChartUid(prefix: string): string {
  chartSvgUid += 1;
  return `${prefix}_${chartSvgUid}`;
}

/**
 * Renders a polished Histogram SVG with horizontal gridlines, vertical gradients,
 * interactive active-bar highlight, and a frequency polygon overlay.
 */
export function renderHistogramSvg(
  bins: HistogramBin[],
  activeBinIdx: number | null = null,
): string {
  const w = 440;
  const h = 204;
  const padL = 38;
  const padR = 16;
  const padT = 22;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const barW = plotW / Math.max(1, bins.length);
  const gBar = nextChartUid("hbar");
  const gAct = nextChartUid("hact");

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg">`;
  svg += `<defs>
    <linearGradient id="${gBar}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--vector-cyan)" stop-opacity="0.92"/>
      <stop offset="100%" stop-color="var(--vector-cyan)" stop-opacity="0.32"/>
    </linearGradient>
    <linearGradient id="${gAct}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--amber)" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="var(--amber)" stop-opacity="0.46"/>
    </linearGradient>
  </defs>`;

  // Subtle horizontal gridlines + y-axis labels
  const yTicks = Math.min(4, maxCount);
  for (let t = 1; t <= yTicks; t++) {
    const val = (t / yTicks) * maxCount;
    const gy = padT + plotH - (val / maxCount) * plotH;
    svg += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3" stroke-width="0.9" opacity="0.65"/>`;
    svg += `<text x="${padL - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick" opacity="0.72">${Math.round(val)}</text>`;
  }

  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;

  const polyPts: [number, number][] = [];
  bins.forEach((b, i) => {
    const bh = (b.count / maxCount) * plotH;
    const x = padL + i * barW + 2.5;
    const y = padT + plotH - bh;
    const bw = Math.max(4, barW - 5);
    const midX = x + bw * 0.5;
    polyPts.push([midX, y]);
    const isActive = activeBinIdx === i;
    const dim = activeBinIdx !== null && !isActive ? 0.62 : 1;
    svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(1.5, bh).toFixed(1)}" rx="4" fill="url(#${isActive ? gAct : gBar})" opacity="${dim}" stroke="${isActive ? "var(--amber)" : "var(--vector-cyan-dark)"}" stroke-width="${isActive ? "1.9" : "1"}" data-bin-idx="${i}" class="pie-slice"/>`;
    if (b.count > 0) {
      svg += `<text x="${midX.toFixed(1)}" y="${Math.max(padT + 10, y - 5).toFixed(1)}" text-anchor="middle" class="chart-label" pointer-events="none">${b.count}</text>`;
    }
    svg += `<text x="${midX.toFixed(1)}" y="${h - 14}" text-anchor="middle" class="chart-tick" pointer-events="none">${b.start.toFixed(1)}</text>`;
  });

  // Frequency polygon connecting bar peaks
  if (polyPts.length >= 2) {
    const d = polyPts
      .map(([px, py], i) => `${i === 0 ? "M" : "L"} ${px.toFixed(1)} ${py.toFixed(1)}`)
      .join(" ");
    svg += `<path d="${d}" fill="none" stroke="var(--emerald)" stroke-width="1.8" stroke-dasharray="4 2.5" opacity="0.88" pointer-events="none"/>`;
    for (const [px, py] of polyPts) {
      svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="2.7" fill="var(--emerald)" stroke="var(--surface)" stroke-width="1" pointer-events="none"/>`;
    }
  }

  svg += `<text x="${w - padR}" y="13" text-anchor="end" class="chart-tick" opacity="0.82">Histogram &amp; poligon frekuensi</text>`;
  svg += "</svg>";
  return svg;
}

/**
 * Renders a Tukey Box Plot SVG with subtle blueprint grid, mini legend,
 * gradient IQR box, golden Mean marker (x̄), and collision-free labels.
 */
export function renderBoxPlotSvg(s: StatsSummary): string {
  const w = 440;
  const h = 152;
  const padL = 32;
  const padR = 32;
  const span = Math.max(1e-9, s.max - s.min);
  const mapX = (v: number) => padL + ((v - s.min) / span) * (w - padL - padR);
  const midY = 72;
  const boxH = 36;
  const axisY = 104;
  const gBox = nextChartUid("iqr");

  const xLow = mapX(s.whisker_low);
  const xQ1 = mapX(s.q1);
  const xMed = mapX(s.median);
  const xQ3 = mapX(s.q3);
  const xHigh = mapX(s.whisker_high);
  const xMean = mapX(s.mean);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg">`;
  svg += `<defs>
    <linearGradient id="${gBox}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--vector-cyan)" stop-opacity="0.46"/>
      <stop offset="100%" stop-color="var(--vector-cyan)" stop-opacity="0.14"/>
    </linearGradient>
  </defs>`;

  // Mini legend at top-right
  svg += `<polygon points="246,12 242,5 250,5" fill="var(--amber)"/>`;
  svg += `<text x="254" y="12" class="chart-tick" fill="var(--amber)">x̄ Mean</text>`;
  svg += `<line x1="306" y1="5" x2="306" y2="13" stroke="var(--danger)" stroke-width="2.4"/>`;
  svg += `<text x="311" y="12" class="chart-tick">Median</text>`;
  svg += `<circle cx="362" cy="9" r="3.4" fill="var(--danger)"/>`;
  svg += `<text x="369" y="12" class="chart-tick">Pencilan</text>`;

  // Subtle vertical gridlines & number axis
  for (let i = 0; i <= 4; i++) {
    const gx = padL + (i / 4) * (w - padL - padR);
    svg += `<line x1="${gx.toFixed(1)}" y1="24" x2="${gx.toFixed(1)}" y2="${axisY}" stroke="var(--line)" stroke-dasharray="2 3" stroke-width="0.9" opacity="0.55"/>`;
  }
  svg += `<line x1="${padL}" y1="${axisY}" x2="${w - padR}" y2="${axisY}" stroke="var(--line)" stroke-width="1.2"/>`;

  // Vertical dashed guides from Q1, Median, Q3 down to the number axis
  for (const gx of [xQ1, xMed, xQ3]) {
    svg += `<line x1="${gx.toFixed(1)}" y1="${midY + boxH / 2}" x2="${gx.toFixed(1)}" y2="${axisY}" stroke="var(--line)" stroke-dasharray="2 2" stroke-width="1"/>`;
  }

  // Golden Mean marker above box (moves visibly when outlier shifts!)
  svg += `<line x1="${xMean.toFixed(1)}" y1="${midY - boxH / 2 - 4}" x2="${xMean.toFixed(1)}" y2="${midY + boxH / 2}" stroke="var(--amber)" stroke-dasharray="2 2" stroke-width="1.3" opacity="0.8"/>`;
  svg += `<polygon points="${xMean.toFixed(1)},${midY - boxH / 2 - 4} ${(xMean - 5.5).toFixed(1)},${midY - boxH / 2 - 14} ${(xMean + 5.5).toFixed(1)},${midY - boxH / 2 - 14}" fill="var(--amber)"/>`;
  svg += `<text x="${Math.min(w - 36, Math.max(36, xMean)).toFixed(1)}" y="34" text-anchor="middle" class="chart-label" fill="var(--amber)">x̄ ${s.mean.toFixed(1)}</text>`;

  // Whisker line & end caps.
  svg += `<line x1="${xLow.toFixed(1)}" y1="${midY}" x2="${xHigh.toFixed(1)}" y2="${midY}" stroke="var(--svg-axis)" stroke-width="2"/>`;
  svg += `<line x1="${xLow.toFixed(1)}" y1="${midY - 12}" x2="${xLow.toFixed(1)}" y2="${midY + 12}" stroke="var(--svg-axis)" stroke-width="2.1" stroke-linecap="round"/>`;
  svg += `<line x1="${xHigh.toFixed(1)}" y1="${midY - 12}" x2="${xHigh.toFixed(1)}" y2="${midY + 12}" stroke="var(--svg-axis)" stroke-width="2.1" stroke-linecap="round"/>`;

  // Gradient IQR Box Q1..Q3.
  svg += `<rect x="${xQ1.toFixed(1)}" y="${midY - boxH / 2}" width="${Math.max(3, xQ3 - xQ1).toFixed(1)}" height="${boxH}" rx="5" fill="url(#${gBox})" stroke="var(--vector-cyan-dark)" stroke-width="2"/>`;

  // Median line.
  svg += `<line x1="${xMed.toFixed(1)}" y1="${midY - boxH / 2 + 1}" x2="${xMed.toFixed(1)}" y2="${midY + boxH / 2 - 1}" stroke="var(--danger)" stroke-width="3" stroke-linecap="round"/>`;

  // Outliers with soft halo ring.
  s.outliers.forEach((out, idx) => {
    const ox = mapX(out);
    svg += `<circle cx="${ox.toFixed(1)}" cy="${midY}" r="9" fill="var(--danger)" opacity="0.22"/>`;
    svg += `<circle cx="${ox.toFixed(1)}" cy="${midY}" r="5.2" fill="var(--danger)" stroke="var(--surface)" stroke-width="1.6" data-outlier-idx="${idx}"/>`;
  });

  // Collision-free 2-row labels so Min/Q1/Med/Q3/Max never overlap on skewed data.
  const rawLabels: { txt: string; x: number; row: 0 | 1 }[] = [
    { txt: `Min ${s.min.toFixed(1)}`, x: xLow, row: 0 },
    { txt: `Q1 ${s.q1.toFixed(1)}`, x: xQ1, row: 1 },
    { txt: `Med ${s.median.toFixed(1)}`, x: xMed, row: 0 },
    { txt: `Q3 ${s.q3.toFixed(1)}`, x: xQ3, row: 1 },
    { txt: `Max ${s.max.toFixed(1)}`, x: mapX(s.max), row: 0 },
  ];
  const minGap = 54;
  for (const row of [0, 1] as const) {
    const rowItems = rawLabels.filter((l) => l.row === row);
    for (let i = 0; i < rowItems.length; i++) {
      rowItems[i].x = Math.max(28, Math.min(w - 28, rowItems[i].x));
      if (i > 0 && rowItems[i].x - rowItems[i - 1].x < minGap) {
        rowItems[i].x = Math.min(w - 28, rowItems[i - 1].x + minGap);
      }
    }
  }
  for (const l of rawLabels) {
    const ly = l.row === 0 ? 122 : 140;
    svg += `<text x="${l.x.toFixed(1)}" y="${ly}" text-anchor="middle" class="chart-tick">${esc(l.txt)}</text>`;
  }

  svg += "</svg>";
  return svg;
}

/**
 * Renders an interactive Scatter Plot + fitted QR regression curve + residual lines
 * + optional Least Squares error squares and active drag tooltip.
 */
export function renderScatterRegressionSvg(
  points: [number, number][],
  reg: RegressionResult,
  showResiduals = true,
  showSquares = false,
  activePtIdx: number | null = null,
): string {
  const w = 440;
  const h = 228;
  const padL = 42;
  const padR = 18;
  const padT = 24;
  const padB = 34;

  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  const xPad = Math.max(0.8, (xMax - xMin) * 0.14);
  const yPad = Math.max(0.8, (yMax - yMin) * 0.16);
  const loX = xMin - xPad;
  const hiX = xMax + xPad;
  const loY = yMin - yPad;
  const hiY = yMax + yPad;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const mapX = (x: number) => padL + ((x - loX) / (hiX - loX)) * plotW;
  const mapY = (y: number) => padT + ((hiY - y) / (hiY - loY)) * plotH;

  const evalPoly = (x: number) => {
    let acc = 0;
    for (let i = reg.coefficients.length - 1; i >= 0; i--) {
      acc = acc * x + reg.coefficients[i];
    }
    return acc;
  };

  let path = "";
  const steps = 80;
  for (let i = 0; i <= steps; i++) {
    const x = loX + (i / steps) * (hiX - loX);
    const y = evalPoly(x);
    path += `${i === 0 ? "M" : "L"} ${mapX(x).toFixed(2)} ${mapY(y).toFixed(2)} `;
  }

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg reg-interactive-svg" data-bounds="${loX},${hiX},${loY},${hiY},${padL},${padR},${padT},${padB},${w},${h}">`;

  // Subtle blueprint gridlines + numeric axis ticks
  for (let i = 0; i <= 4; i++) {
    const gx = padL + (i / 4) * plotW;
    const vx = loX + (i / 4) * (hiX - loX);
    svg += `<line x1="${gx.toFixed(1)}" y1="${padT}" x2="${gx.toFixed(1)}" y2="${h - padB}" stroke="var(--line)" stroke-dasharray="2 3" stroke-width="0.9" opacity="0.55"/>`;
    svg += `<text x="${gx.toFixed(1)}" y="${h - 14}" text-anchor="middle" class="chart-tick" opacity="0.78">${fmtStatNum(vx, 1)}</text>`;

    const gy = padT + (i / 4) * plotH;
    const vy = hiY - (i / 4) * (hiY - loY);
    svg += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="var(--line)" stroke-dasharray="2 3" stroke-width="0.9" opacity="0.55"/>`;
    svg += `<text x="${padL - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick" opacity="0.78">${fmtStatNum(vy, 1)}</text>`;
  }

  svg += `<line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;

  // Optional Least-Squares error squares + residual error lines
  if (showResiduals || showSquares) {
    for (const [x, y] of points) {
      const px = mapX(x);
      const py = mapY(y);
      const pyHat = Math.max(padT, Math.min(h - padB, mapY(evalPoly(x))));
      const side = Math.abs(py - pyHat);
      if (showSquares && side >= 2) {
        const topY = Math.min(py, pyHat);
        const sqX = px + side <= w - padR ? px : Math.max(padL, px - side);
        svg += `<rect x="${sqX.toFixed(1)}" y="${topY.toFixed(1)}" width="${side.toFixed(1)}" height="${side.toFixed(1)}" fill="var(--danger)" fill-opacity="0.14" stroke="var(--danger)" stroke-opacity="0.45" stroke-width="1" pointer-events="none"/>`;
      }
      if (showResiduals) {
        svg += `<line x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${px.toFixed(1)}" y2="${pyHat.toFixed(1)}" stroke="var(--danger)" stroke-dasharray="3 3" stroke-width="1.5" opacity="0.82" pointer-events="none"/>`;
      }
    }
  }

  // Soft glow under regression curve + crisp main curve
  svg += `<path d="${path}" fill="none" stroke="var(--vector-cyan)" stroke-width="5" opacity="0.18" pointer-events="none"/>`;
  svg += `<path d="${path}" fill="none" stroke="var(--vector-cyan)" stroke-width="2.5" stroke-linecap="round" pointer-events="none"/>`;

  points.forEach(([x, y], idx) => {
    const px = mapX(x);
    const py = mapY(y);
    const isAct = activePtIdx === idx;
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isAct ? 11 : 8.5}" fill="${isAct ? "var(--amber)" : "var(--vector-cyan)"}" opacity="${isAct ? 0.3 : 0.16}" pointer-events="none"/>`;
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="11" fill="transparent" data-reg-pt="${idx}" style="cursor:grab"/>`;
    svg += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${isAct ? 6 : 5}" fill="${isAct ? "var(--amber)" : "var(--vector-cyan-dark)"}" stroke="var(--surface)" stroke-width="1.8" pointer-events="none"/>`;
    if (isAct) {
      const tipX = Math.max(padL + 34, Math.min(w - padR - 34, px));
      const tipY = Math.max(padT + 14, py - 14);
      svg += `<rect x="${(tipX - 34).toFixed(1)}" y="${(tipY - 11).toFixed(1)}" width="68" height="16" rx="4" fill="var(--surface-elevated)" stroke="var(--amber)" stroke-width="1" pointer-events="none"/>`;
      svg += `<text x="${tipX.toFixed(1)}" y="${(tipY + 0.5).toFixed(1)}" text-anchor="middle" class="chart-tick" fill="var(--amber)" pointer-events="none">(${fmtStatNum(x, 1)}, ${fmtStatNum(y, 1)})</text>`;
    }
  });

  svg += `<text x="${w - padR}" y="15" text-anchor="end" class="chart-label" pointer-events="none">R² = ${reg.r_squared.toFixed(4)} | RMSE = ${reg.rmse.toFixed(3)}</text>`;
  svg += `<text x="${padL + 4}" y="15" text-anchor="start" class="chart-tick" pointer-events="none">Seret titik atau ketuk grafik</text>`;
  svg += "</svg>";
  return svg;
}

export interface CategorySlice {
  label: string;
  value: number;
  color: string;
}

function fmtStatNum(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  return Number.isInteger(v) ? String(v) : Number(v.toFixed(digits)).toString();
}

/**
 * Renders a polished Pie or Donut chart SVG with radial sheen, subtle drop shadow,
 * protractor 0°-360° reference ring, focus dimming, and clickable slice highlighting.
 */
export function renderPieChartSvg(
  slices: CategorySlice[],
  mode: "pie" | "donut",
  activeIdx: number | null,
): string {
  const valid = slices
    .map((s, origIdx) => ({ ...s, origIdx }))
    .filter((s) => Number.isFinite(s.value) && s.value > 0);
  const total = valid.reduce((acc, s) => acc + s.value, 0);
  const w = 360;
  const h = 248;
  const cx = 180;
  const cy = 124;
  const outerR = 88;
  const innerR = mode === "donut" ? 50 : 0;
  const ringR = outerR + 14;
  const gSheen = nextChartUid("psheen");
  const fShadow = nextChartUid("pshd");

  if (valid.length === 0 || total <= 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg"><text x="${cx}" y="${cy}" text-anchor="middle" class="chart-tick">Isi minimal satu kategori bernilai positif</text></svg>`;
  }

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg pie-svg">`;
  svg += `<defs>
    <radialGradient id="${gSheen}" cx="35%" cy="30%" r="72%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.24"/>
      <stop offset="55%" stop-color="#ffffff" stop-opacity="0.03"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.16"/>
    </radialGradient>
    <filter id="${fShadow}" x="-15%" y="-15%" width="130%" height="130%">
      <feDropShadow dx="0" dy="4" stdDeviation="4" flood-color="#000000" flood-opacity="0.22"/>
    </filter>
  </defs>`;

  // Outer protractor degree ring (0°..360° reference ticks)
  svg += `<circle cx="${cx}" cy="${cy}" r="${ringR}" fill="none" stroke="var(--line)" stroke-dasharray="2 3" stroke-width="1" opacity="0.68"/>`;
  for (let deg = 0; deg < 360; deg += 15) {
    const rad = ((deg - 90) * Math.PI) / 180;
    const isMajor = deg % 90 === 0;
    const r0 = ringR - (isMajor ? 4 : 2);
    const r1 = ringR + (isMajor ? 4 : 2);
    svg += `<line x1="${(cx + Math.cos(rad) * r0).toFixed(1)}" y1="${(cy + Math.sin(rad) * r0).toFixed(1)}" x2="${(cx + Math.cos(rad) * r1).toFixed(1)}" y2="${(cy + Math.sin(rad) * r1).toFixed(1)}" stroke="var(--line)" stroke-width="${isMajor ? 1.3 : 0.85}" opacity="${isMajor ? 0.9 : 0.55}"/>`;
    if (isMajor) {
      const lr = ringR + 13;
      const lx = cx + Math.cos(rad) * lr;
      const ly = cy + Math.sin(rad) * lr + 3.5;
      svg += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" class="chart-tick" opacity="0.72">${deg}°</text>`;
    }
  }

  let angle = -Math.PI / 2;
  svg += `<g filter="url(#${fShadow})">`;

  for (const s of valid) {
    const frac = s.value / total;
    const sweep = frac * Math.PI * 2;
    const mid = angle + sweep * 0.5;
    const isActive = activeIdx === s.origIdx;
    const hasActive = activeIdx !== null;
    const dimOpacity = hasActive && !isActive ? 0.68 : 1;
    const pull = isActive ? 7 : 0;
    const ox = cx + Math.cos(mid) * pull;
    const oy = cy + Math.sin(mid) * pull;

    if (valid.length === 1 || frac >= 0.9999) {
      svg += `<circle cx="${ox}" cy="${oy}" r="${outerR}" fill="${s.color}" opacity="${dimOpacity}" data-slice-idx="${s.origIdx}" class="pie-slice ${isActive ? "is-active" : ""}"/>`;
      svg += `<circle cx="${ox}" cy="${oy}" r="${outerR}" fill="url(#${gSheen})" pointer-events="none"/>`;
      if (innerR > 0) {
        svg += `<circle cx="${ox}" cy="${oy}" r="${innerR}" fill="var(--surface)"/>`;
      }
    } else {
      const a0 = angle;
      const a1 = angle + sweep;
      const largeArc = sweep > Math.PI ? 1 : 0;
      const x0 = ox + Math.cos(a0) * outerR;
      const y0 = oy + Math.sin(a0) * outerR;
      const x1 = ox + Math.cos(a1) * outerR;
      const y1 = oy + Math.sin(a1) * outerR;

      let d: string;
      if (innerR > 0) {
        const ix0 = ox + Math.cos(a1) * innerR;
        const iy0 = oy + Math.sin(a1) * innerR;
        const ix1 = ox + Math.cos(a0) * innerR;
        const iy1 = oy + Math.sin(a0) * innerR;
        d = `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} L ${ix0.toFixed(2)} ${iy0.toFixed(2)} A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix1.toFixed(2)} ${iy1.toFixed(2)} Z`;
      } else {
        d = `M ${ox.toFixed(2)} ${oy.toFixed(2)} L ${x0.toFixed(2)} ${y0.toFixed(2)} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x1.toFixed(2)} ${y1.toFixed(2)} Z`;
      }

      svg += `<path d="${d}" fill="${s.color}" opacity="${dimOpacity}" stroke="var(--surface)" stroke-width="${isActive ? 2.6 : 1.5}" data-slice-idx="${s.origIdx}" class="pie-slice ${isActive ? "is-active" : ""}"/>`;
      svg += `<path d="${d}" fill="url(#${gSheen})" opacity="${isActive ? 1 : 0.72}" pointer-events="none"/>`;
    }

    // Inline percentage label when slice is wide enough to read cleanly.
    if (frac >= 0.065) {
      const labelR = innerR > 0 ? (outerR + innerR) * 0.5 : outerR * 0.62;
      const lx = ox + Math.cos(mid) * labelR;
      const ly = oy + Math.sin(mid) * labelR + 4;
      svg += `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" class="pie-pct-text" pointer-events="none">${(frac * 100).toFixed(frac * 100 >= 10 ? 0 : 1)}%</text>`;
    }

    angle += sweep;
  }
  svg += "</g>";

  if (mode === "donut") {
    svg += `<circle cx="${cx}" cy="${cy}" r="${innerR - 4}" fill="none" stroke="var(--line)" stroke-width="1" opacity="0.5"/>`;
    const active = activeIdx !== null ? valid.find((v) => v.origIdx === activeIdx) : undefined;
    if (active) {
      const pct = (active.value / total) * 100;
      const deg = (active.value / total) * 360;
      svg += `<text x="${cx}" y="${cy - 10}" text-anchor="middle" class="pie-center-sub">${esc(active.label.slice(0, 12))}</text>`;
      svg += `<text x="${cx}" y="${cy + 9}" text-anchor="middle" class="pie-center-main" fill="${active.color}">${pct.toFixed(1)}%</text>`;
      svg += `<text x="${cx}" y="${cy + 25}" text-anchor="middle" class="pie-center-sub">${deg.toFixed(1)}° · N=${fmtStatNum(total, 1)}</text>`;
    } else {
      svg += `<text x="${cx}" y="${cy - 4}" text-anchor="middle" class="pie-center-sub">Total</text>`;
      svg += `<text x="${cx}" y="${cy + 15}" text-anchor="middle" class="pie-center-main">${fmtStatNum(total, 2)}</text>`;
    }
  }

  svg += "</svg>";
  return svg;
}

/**
 * Renders a polished categorical vertical Bar Chart SVG with horizontal gridlines
 * and per-bar vertical gradients.
 */
export function renderCategoryBarChartSvg(
  slices: CategorySlice[],
  activeIdx: number | null,
): string {
  const valid = slices
    .map((s, origIdx) => ({ ...s, origIdx }))
    .filter((s) => Number.isFinite(s.value) && s.value > 0);
  const w = 440;
  const h = 218;
  const padL = 40;
  const padR = 16;
  const padT = 26;
  const padB = 38;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const total = valid.reduce((acc, s) => acc + s.value, 0);
  const maxVal = Math.max(1e-9, ...valid.map((s) => s.value));

  if (valid.length === 0 || total <= 0) {
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg"><text x="${w / 2}" y="${h / 2}" text-anchor="middle" class="chart-tick">Isi minimal satu kategori bernilai positif</text></svg>`;
  }

  const gradIds = valid.map(() => nextChartUid("cbar"));
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg"><defs>`;
  valid.forEach((s, i) => {
    svg += `<linearGradient id="${gradIds[i]}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="${s.color}" stop-opacity="0.98"/>
      <stop offset="100%" stop-color="${s.color}" stop-opacity="0.45"/>
    </linearGradient>`;
  });
  svg += "</defs>";

  // Subtle horizontal gridlines
  for (let t = 1; t <= 4; t++) {
    const val = (t / 4) * maxVal;
    const gy = padT + plotH - (t / 4) * plotH;
    svg += `<line x1="${padL}" y1="${gy.toFixed(1)}" x2="${w - padR}" y2="${gy.toFixed(1)}" stroke="var(--line)" stroke-dasharray="3 3" stroke-width="0.9" opacity="0.6"/>`;
    svg += `<text x="${padL - 6}" y="${(gy + 3.5).toFixed(1)}" text-anchor="end" class="chart-tick" opacity="0.72">${fmtStatNum(val, 0)}</text>`;
  }

  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;

  const slot = plotW / valid.length;
  const barW = Math.min(54, Math.max(18, slot * 0.62));

  valid.forEach((s, i) => {
    const bh = (s.value / maxVal) * plotH;
    const x = padL + i * slot + (slot - barW) * 0.5;
    const y = padT + plotH - bh;
    const pct = (s.value / total) * 100;
    const isActive = activeIdx === s.origIdx;
    const dim = activeIdx !== null && !isActive ? 0.65 : 1;

    svg += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.max(2, bh).toFixed(1)}" rx="5" fill="url(#${gradIds[i]})" opacity="${dim}" stroke="${isActive ? "var(--ink-text)" : s.color}" stroke-width="${isActive ? 2 : 1}" data-slice-idx="${s.origIdx}" class="pie-slice"/>`;
    svg += `<text x="${(x + barW * 0.5).toFixed(1)}" y="${Math.max(14, y - 5).toFixed(1)}" text-anchor="middle" class="chart-label">${fmtStatNum(s.value, 1)} (${pct.toFixed(0)}%)</text>`;
    const shortLbl = s.label.length > 9 ? `${s.label.slice(0, 8)}…` : s.label;
    svg += `<text x="${(x + barW * 0.5).toFixed(1)}" y="${h - 14}" text-anchor="middle" class="chart-tick">${esc(shortLbl)}</text>`;
  });

  svg += "</svg>";
  return svg;
}

/**
 * Renders a polished Normal distribution bell curve SVG with vertical fade shading,
 * sigma guides, and directly draggable x1/x2 handle dots.
 */
export function renderNormalDistSvg(res: NormalProbResult): string {
  const w = 440;
  const h = 204;
  const padL = 24;
  const padR = 24;
  const padT = 24;
  const padB = 42;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const baseY = padT + plotH;
  const gShade = nextChartUid("nshd");

  const mu = res.mean;
  const sd = Math.max(1e-9, res.std_dev);
  const zMin = -3.6;
  const zMax = 3.6;
  const mapZ = (z: number) => padL + ((z - zMin) / (zMax - zMin)) * plotW;
  const phi = (z: number) => Math.exp(-0.5 * z * z); // normalized peak = 1
  const mapY = (normPdf: number) => baseY - normPdf * (plotH * 0.9);

  // Full bell curve path
  const steps = 120;
  let curvePath = "";
  for (let i = 0; i <= steps; i++) {
    const z = zMin + (i / steps) * (zMax - zMin);
    const sx = mapZ(z);
    const sy = mapY(phi(z));
    curvePath += `${i === 0 ? "M" : "L"} ${sx.toFixed(2)} ${sy.toFixed(2)} `;
  }

  // Shaded probability region
  let shadeLo = zMin;
  let shadeHi = zMax;
  if (res.mode === "lte") {
    shadeHi = Math.min(zMax, Math.max(zMin, res.z1));
  } else if (res.mode === "gte") {
    shadeLo = Math.min(zMax, Math.max(zMin, res.z1));
  } else {
    shadeLo = Math.min(zMax, Math.max(zMin, res.z1));
    shadeHi = Math.min(zMax, Math.max(zMin, res.z2 ?? res.z1));
  }

  let areaPath = "";
  if (shadeHi > shadeLo) {
    const aSteps = 72;
    areaPath = `M ${mapZ(shadeLo).toFixed(2)} ${baseY.toFixed(2)} `;
    for (let i = 0; i <= aSteps; i++) {
      const z = shadeLo + (i / aSteps) * (shadeHi - shadeLo);
      areaPath += `L ${mapZ(z).toFixed(2)} ${mapY(phi(z)).toFixed(2)} `;
    }
    areaPath += `L ${mapZ(shadeHi).toFixed(2)} ${baseY.toFixed(2)} Z`;
  }

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" class="chart-svg norm-interactive-svg" data-nbounds="${mu},${sd},${zMin},${zMax},${padL},${padR},${w}">`;
  svg += `<defs>
    <linearGradient id="${gShade}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="var(--vector-cyan)" stop-opacity="0.48"/>
      <stop offset="100%" stop-color="var(--vector-cyan)" stop-opacity="0.08"/>
    </linearGradient>
  </defs>`;

  // Subtle vertical guides at -2σ, -1σ, μ, +1σ, +2σ
  for (const k of [-2, -1, 0, 1, 2]) {
    const tx = mapZ(k);
    const ty = mapY(phi(k));
    svg += `<line x1="${tx.toFixed(1)}" y1="${ty.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${baseY}" stroke="var(--line)" stroke-dasharray="${k === 0 ? "4 3" : "2 3"}" stroke-width="${k === 0 ? 1.2 : 0.9}" opacity="${k === 0 ? 0.85 : 0.55}"/>`;
  }

  if (areaPath) {
    svg += `<path d="${areaPath}" fill="url(#${gShade})"/>`;
  }
  svg += `<line x1="${padL}" y1="${baseY}" x2="${w - padR}" y2="${baseY}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<path d="${curvePath}" fill="none" stroke="var(--vector-cyan)" stroke-width="5" opacity="0.16"/>`;
  svg += `<path d="${curvePath}" fill="none" stroke="var(--vector-cyan-dark)" stroke-width="2.4"/>`;

  // Boundary markers + directly draggable handles at baseY for x1 / x2
  const drawBound = (zVal: number, xVal: number, handleKey: "x1" | "x2", accent: string) => {
    const clampedZ = Math.min(zMax, Math.max(zMin, zVal));
    const bx = mapZ(clampedZ);
    const by = mapY(phi(clampedZ));
    svg += `<line x1="${bx.toFixed(1)}" y1="${by.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${baseY}" stroke="${accent}" stroke-width="2"/>`;
    svg += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="3.6" fill="${accent}" pointer-events="none"/>`;
    svg += `<text x="${Math.max(30, Math.min(w - 30, bx)).toFixed(1)}" y="${Math.max(13, by - 8).toFixed(1)}" text-anchor="middle" class="chart-label" fill="${accent}" pointer-events="none">${fmtStatNum(xVal, 2)}</text>`;
    // Draggable glowing handle on axis
    svg += `<circle cx="${bx.toFixed(1)}" cy="${baseY}" r="9.5" fill="${accent}" opacity="0.22" pointer-events="none"/>`;
    svg += `<circle cx="${bx.toFixed(1)}" cy="${baseY}" r="12" fill="transparent" data-norm-handle="${handleKey}" style="cursor:ew-resize"/>`;
    svg += `<circle cx="${bx.toFixed(1)}" cy="${baseY}" r="5.5" fill="${accent}" stroke="var(--surface)" stroke-width="1.8" pointer-events="none"/>`;
  };
  drawBound(res.z1, res.x1, "x1", "var(--emerald)");
  if (res.mode === "between" && res.z2 !== null && res.x2 !== null) {
    drawBound(res.z2, res.x2, "x2", "var(--amber)");
  }

  // Axis ticks at μ - 2σ .. μ + 2σ
  for (const k of [-2, -1, 0, 1, 2]) {
    const tx = mapZ(k);
    const val = mu + k * sd;
    svg += `<line x1="${tx.toFixed(1)}" y1="${baseY}" x2="${tx.toFixed(1)}" y2="${baseY + 4}" stroke="var(--svg-axis)" stroke-width="1.2"/>`;
    svg += `<text x="${tx.toFixed(1)}" y="${baseY + 18}" text-anchor="middle" class="chart-tick">${fmtStatNum(val, 1)}</text>`;
    svg += `<text x="${tx.toFixed(1)}" y="${baseY + 31}" text-anchor="middle" class="chart-tick" opacity="0.72">${k === 0 ? "μ" : `${k > 0 ? "+" : ""}${k}σ`}</text>`;
  }

  svg += `<text x="${padL}" y="15" text-anchor="start" class="chart-tick" opacity="0.8">Seret titik di sumbu untuk geser batas</text>`;
  svg += `<text x="${w - padR}" y="15" text-anchor="end" class="chart-label">P = ${res.probability.toFixed(4)} (${res.percent.toFixed(2)}%)</text>`;
  svg += "</svg>";
  return svg;
}

const EXACT_DEG_LOOKUP: Record<number, { sin: string; cos: string; tan: string }> = {
  0: { sin: "0", cos: "1", tan: "0" },
  30: { sin: "1/2", cos: "√3/2", tan: "√3/3" },
  45: { sin: "√2/2", cos: "√2/2", tan: "1" },
  60: { sin: "√3/2", cos: "1/2", tan: "√3" },
  90: { sin: "1", cos: "0", tan: "tak terdefinisi" },
  120: { sin: "√3/2", cos: "-1/2", tan: "-√3" },
  135: { sin: "√2/2", cos: "-√2/2", tan: "-1" },
  150: { sin: "1/2", cos: "-√3/2", tan: "-√3/3" },
  180: { sin: "0", cos: "-1", tan: "0" },
  210: { sin: "-1/2", cos: "-√3/2", tan: "√3/3" },
  225: { sin: "-√2/2", cos: "-√2/2", tan: "1" },
  240: { sin: "-√3/2", cos: "-1/2", tan: "√3" },
  270: { sin: "-1", cos: "0", tan: "tak terdefinisi" },
  300: { sin: "-√3/2", cos: "1/2", tan: "-√3" },
  315: { sin: "-√2/2", cos: "√2/2", tan: "-1" },
  330: { sin: "-1/2", cos: "√3/2", tan: "-√3/3" },
  360: { sin: "0", cos: "1", tan: "0" },
};

function fmtTrigNum(v: number): string {
  if (Math.abs(v) < 1e-6) return "0";
  if (Math.abs(v - 1) < 1e-6) return "1";
  if (Math.abs(v + 1) < 1e-6) return "-1";
  return v.toFixed(3);
}

/**
 * Renders the static SVG shell + controls for the animated Unit Circle & Right Triangle visualizer.
 * Call `mountTrigUnitCircle(container, targetDeg, funcName)` after inserting into the DOM to start
 * the lightweight 60fps ease-out needle rotation animation and bind the angle slider.
 */
export function renderTrigUnitCircleMarkup(
  targetDeg: number,
  funcName: string,
  explanation: string,
  stepsHtml: string,
): string {
  const cx = 140;
  const cy = 112;
  const r = 80;
  const normInit = Math.round(((targetDeg % 360) + 360) % 360);
  const sinCls = funcName === "sin" ? "trig-pill is-focus sin" : "trig-pill sin";
  const cosCls = funcName === "cos" ? "trig-pill is-focus cos" : "trig-pill cos";
  const tanCls = funcName === "tan" ? "trig-pill is-focus tan" : "trig-pill tan";

  return `
    <div class="trig-vis-root" data-trig-target="${targetDeg}" data-trig-fn="${esc(funcName)}">
      <div class="svg-frame trig-svg-wrap">
        <svg xmlns="http://www.w3.org/2000/svg" width="280" height="224" viewBox="0 0 280 224" class="trig-svg">
          <line x1="${cx - r - 24}" y1="${cy}" x2="${cx + r + 24}" y2="${cy}" stroke="var(--line)" stroke-width="1.2"/>
          <line x1="${cx}" y1="${cy - r - 20}" x2="${cx}" y2="${cy + r + 20}" stroke="var(--line)" stroke-width="1.2"/>
          <circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="var(--line)" stroke-width="1.3" stroke-dasharray="4 3"/>

          <text x="${cx + r + 10}" y="${cy + 14}" class="chart-tick">+1</text>
          <text x="${cx - r - 18}" y="${cy + 14}" class="chart-tick">-1</text>
          <text x="${cx + 6}" y="${cy - r - 6}" class="chart-tick">+1</text>
          <text x="${cx + 6}" y="${cy + r + 14}" class="chart-tick">-1</text>

          <polygon data-trig-tri points="${cx},${cy} ${cx + r},${cy} ${cx + r},${cy}" fill="rgba(29, 168, 235, 0.14)"/>
          <path data-trig-arc d="" fill="rgba(29, 168, 235, 0.22)" stroke="var(--vector-cyan)" stroke-width="1.6"/>
          <path data-trig-right d="" fill="none" stroke="var(--ink-muted)" stroke-width="1.2"/>

          <line data-trig-cos x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="#F59E0B" stroke-width="${funcName === "cos" ? "3.4" : "2.4"}" stroke-linecap="round"/>
          <line data-trig-sin x1="${cx + r}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="#10B981" stroke-width="${funcName === "sin" ? "3.4" : "2.4"}" stroke-linecap="round"/>
          <line data-trig-rad x1="${cx}" y1="${cy}" x2="${cx + r}" y2="${cy}" stroke="var(--vector-cyan)" stroke-width="2.4" stroke-linecap="round"/>

          <circle cx="${cx}" cy="${cy}" r="3" fill="var(--ink-muted)"/>
          <circle data-trig-tip cx="${cx + r}" cy="${cy}" r="4.8" fill="var(--vector-cyan)" stroke="var(--surface)" stroke-width="1.5"/>

          <text data-trig-lbl-r x="${cx + 36}" y="${cy - 8}" class="trig-svg-lbl" fill="var(--vector-cyan)">r = 1</text>
          <text data-trig-lbl-cos x="${cx + 40}" y="${cy + 15}" text-anchor="middle" class="trig-svg-lbl" fill="#F59E0B">cos</text>
          <text data-trig-lbl-sin x="${cx + r + 8}" y="${cy - 8}" class="trig-svg-lbl" fill="#10B981">sin</text>
          <text data-trig-lbl-ang x="${cx + 22}" y="${cy - 6}" class="trig-svg-ang" fill="var(--ink-indigo)">0°</text>
        </svg>
      </div>

      <div class="trig-readout">
        <div class="${sinCls}"><span class="k">sin (tinggi)</span><strong data-trig-val-sin>0</strong></div>
        <div class="${cosCls}"><span class="k">cos (alas)</span><strong data-trig-val-cos>1</strong></div>
        <div class="${tanCls}"><span class="k">tan (miring)</span><strong data-trig-val-tan>0</strong></div>
      </div>

      <div class="trig-controls">
        <button class="btn-primary trig-replay-btn" data-trig-replay type="button">Putar ulang</button>
        <label class="trig-slider-wrap">
          <span data-trig-deg-txt>Sudut: ${normInit}°</span>
          <input data-trig-slider type="range" min="0" max="360" step="1" value="${normInit}" />
        </label>
      </div>

      <div class="trig-presets">
        ${[0, 30, 45, 60, 90, 180].map((d) => `<button class="trig-preset-btn" data-trig-preset="${d}" type="button">${d}°</button>`).join("")}
      </div>

      <div class="trig-explain">${esc(explanation)}</div>
      ${stepsHtml}
    </div>
  `;
}

/**
 * Attaches smooth 60fps needle-rotation animation (0° -> targetDeg) and interactive slider/preset controls
 * to a mounted `.trig-vis-root` container. Stops `requestAnimationFrame` cleanly once settled (0% idle CPU).
 */
export function mountTrigUnitCircle(root: HTMLElement): void {
  const targetDeg = Number(root.dataset.trigTarget ?? "30");
  const cx = 140;
  const cy = 112;
  const r = 80;

  const triEl = root.querySelector<SVGPolygonElement>("[data-trig-tri]");
  const arcEl = root.querySelector<SVGPathElement>("[data-trig-arc]");
  const rightEl = root.querySelector<SVGPathElement>("[data-trig-right]");
  const cosEl = root.querySelector<SVGLineElement>("[data-trig-cos]");
  const sinEl = root.querySelector<SVGLineElement>("[data-trig-sin]");
  const radEl = root.querySelector<SVGLineElement>("[data-trig-rad]");
  const tipEl = root.querySelector<SVGCircleElement>("[data-trig-tip]");
  const lblR = root.querySelector<SVGTextElement>("[data-trig-lbl-r]");
  const lblCos = root.querySelector<SVGTextElement>("[data-trig-lbl-cos]");
  const lblSin = root.querySelector<SVGTextElement>("[data-trig-lbl-sin]");
  const lblAng = root.querySelector<SVGTextElement>("[data-trig-lbl-ang]");

  const valSin = root.querySelector<HTMLElement>("[data-trig-val-sin]");
  const valCos = root.querySelector<HTMLElement>("[data-trig-val-cos]");
  const valTan = root.querySelector<HTMLElement>("[data-trig-val-tan]");
  const degTxt = root.querySelector<HTMLElement>("[data-trig-deg-txt]");
  const slider = root.querySelector<HTMLInputElement>("[data-trig-slider]");
  const replayBtn = root.querySelector<HTMLButtonElement>("[data-trig-replay]");

  let currentDeg = 0;
  let rafId: number | null = null;

  const renderAtDeg = (deg: number) => {
    currentDeg = deg;
    const rad = (deg * Math.PI) / 180;
    const cosV = Math.cos(rad);
    const sinV = Math.sin(rad);
    const px = cx + r * cosV;
    const py = cy - r * sinV;

    triEl?.setAttribute("points", `${cx},${cy} ${px.toFixed(2)},${cy} ${px.toFixed(2)},${py.toFixed(2)}`);
    cosEl?.setAttribute("x2", px.toFixed(2));
    sinEl?.setAttribute("x1", px.toFixed(2));
    sinEl?.setAttribute("x2", px.toFixed(2));
    sinEl?.setAttribute("y2", py.toFixed(2));
    radEl?.setAttribute("x2", px.toFixed(2));
    radEl?.setAttribute("y2", py.toFixed(2));
    tipEl?.setAttribute("cx", px.toFixed(2));
    tipEl?.setAttribute("cy", py.toFixed(2));

    // Angle arc wedge (radius 24px).
    const ar = 24;
    const sweepDeg = Math.max(-359.5, Math.min(359.5, deg % 360 === 0 && Math.abs(deg) >= 360 ? 359.5 * Math.sign(deg) : deg % 360));
    if (Math.abs(sweepDeg) < 0.5) {
      arcEl?.setAttribute("d", "");
    } else {
      const aRad = (sweepDeg * Math.PI) / 180;
      const ax = cx + ar * Math.cos(aRad);
      const ay = cy - ar * Math.sin(aRad);
      const largeArc = Math.abs(sweepDeg) > 180 ? 1 : 0;
      const sweepFlag = sweepDeg >= 0 ? 0 : 1;
      arcEl?.setAttribute(
        "d",
        `M ${cx} ${cy} L ${cx + ar} ${cy} A ${ar} ${ar} 0 ${largeArc} ${sweepFlag} ${ax.toFixed(2)} ${ay.toFixed(2)} Z`,
      );
    }

    // Right-angle square marker at `(px, cy)`.
    if (Math.abs(sinV) > 0.14 && Math.abs(cosV) > 0.14) {
      const sq = 8;
      const sx = cosV >= 0 ? -sq : sq;
      const sy = sinV >= 0 ? -sq : sq;
      rightEl?.setAttribute(
        "d",
        `M ${(px + sx).toFixed(1)} ${cy} L ${(px + sx).toFixed(1)} ${(cy + sy).toFixed(1)} L ${px.toFixed(1)} ${(cy + sy).toFixed(1)}`,
      );
    } else {
      rightEl?.setAttribute("d", "");
    }

    // Smart label placement so labels stay readable in all 4 quadrants.
    const midRad = rad * 0.5;
    lblAng?.setAttribute("x", (cx + 34 * Math.cos(midRad)).toFixed(1));
    lblAng?.setAttribute("y", (cy - 34 * Math.sin(midRad) + 4).toFixed(1));
    if (lblAng) lblAng.textContent = `${Math.round(deg)}°`;

    const midRx = cx + r * 0.52 * cosV;
    const midRy = cy - r * 0.52 * sinV;
    lblR?.setAttribute("x", (midRx - 12 * sinV).toFixed(1));
    lblR?.setAttribute("y", (midRy - 12 * cosV).toFixed(1));

    lblCos?.setAttribute("x", ((cx + px) * 0.5).toFixed(1));
    lblCos?.setAttribute("y", (sinV >= 0 ? cy + 15 : cy - 7).toFixed(1));

    lblSin?.setAttribute("x", (cosV >= 0 ? px + 7 : px - 28).toFixed(1));
    lblSin?.setAttribute("y", ((cy + py) * 0.5 + 4).toFixed(1));

    // Readout values (use exact lookup on integer special angles!).
    const rounded = Math.round(deg);
    const normKey = ((rounded % 360) + 360) % 360;
    const exact = Math.abs(deg - rounded) < 0.05 ? EXACT_DEG_LOOKUP[normKey] : undefined;
    if (valSin) valSin.textContent = exact ? exact.sin : fmtTrigNum(sinV);
    if (valCos) valCos.textContent = exact ? exact.cos : fmtTrigNum(cosV);
    if (valTan) {
      valTan.textContent = exact
        ? exact.tan
        : Math.abs(cosV) < 1e-6
          ? "tak terdefinisi"
          : fmtTrigNum(sinV / cosV);
    }
    if (degTxt) degTxt.textContent = `Sudut: ${Math.round(deg)}°`;
    if (slider) slider.value = String(normKey);
  };

  const animateTo = (fromDeg: number, toDeg: number, durationMs = 850) => {
    if (rafId !== null) cancelAnimationFrame(rafId);
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - t, 3);
      renderAtDeg(fromDeg + (toDeg - fromDeg) * eased);
      if (t < 1) {
        rafId = requestAnimationFrame(step);
      } else {
        rafId = null;
        renderAtDeg(toDeg);
      }
    };
    rafId = requestAnimationFrame(step);
  };

  // Prevent pointer interactions on slider/buttons from dragging the floating step card.
  root.querySelectorAll("input, button").forEach((ctrl) => {
    ctrl.addEventListener("pointerdown", (e) => e.stopPropagation());
  });

  replayBtn?.addEventListener("click", () => {
    animateTo(0, targetDeg, 900);
  });

  slider?.addEventListener("input", () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    renderAtDeg(Number(slider.value));
  });

  root.querySelectorAll<HTMLButtonElement>("[data-trig-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const dest = Number(btn.dataset.trigPreset ?? "0");
      animateTo(currentDeg, dest, 550);
    });
  });

  // Start initial animation from 0° -> targetDeg right when opened!
  animateTo(0, targetDeg, 900);
}

/**
 * Renders the animated visual stage for symbolic integration techniques:
 * - `substitution`: chip highlight, strike-through cancellation, and animated "Kembalikan u -> expr" drop-in.
 * - `tabular_by_parts`: D|I columns, animated diagonal (+ / -) SVG arrows, and "Gabungkan suku sejenis" merge.
 * - `single_by_parts`: 2x2 LIATE (u, dv -> du, v) diagram with u·v − ∫ v du flow.
 */
export function renderIntegralVisualStage(
  visual: IntegralVisualTrace,
  renderKatex: (latex: string) => string,
): string {
  if (visual.technique === "substitution") {
    const v = visual.var;
    const u = visual.sub_var;
    return `
      <div class="iv-stage iv-sub-stage" data-iv-stage="substitution" data-iv-step="0">
        <div class="iv-tray">
          <div class="iv-chip iv-chip-u" data-iv-min-step="1">
            <span class="iv-chip-tag">Misal</span>
            <span class="iv-chip-math">${renderKatex(`${u} = ${visual.u_latex}`)}</span>
          </div>
          <div class="iv-chip iv-chip-dx" data-iv-min-step="2">
            <span class="iv-chip-tag">Turunan</span>
            <span class="iv-chip-math">${renderKatex(`d${v} = ${visual.dx_rhs_latex}`)}</span>
          </div>
        </div>

        <div class="iv-cancel-lane" data-iv-min-step="3">
          <div class="iv-box iv-box-strike">
            <span class="iv-box-label">Substitusi &amp; coret ${esc(v)}</span>
            <div class="iv-box-math">${renderKatex(`\\int ${visual.subbed_integrand_latex} \\cdot ${visual.dx_rhs_latex}`)}</div>
          </div>
          <div class="iv-arrow-h" aria-hidden="true">→</div>
          <div class="iv-box iv-box-u">
            <span class="iv-box-label">Integral dalam ${esc(u)}</span>
            <div class="iv-box-math">${renderKatex(`\\int ${visual.integrand_in_u_latex}\\, d${u}`)}</div>
          </div>
        </div>

        <div class="iv-return-lane" data-iv-min-step="4">
          <div class="iv-box iv-box-mid">
            <span class="iv-box-label">Hasil dalam ${esc(u)}</span>
            <div class="iv-box-math">${renderKatex(visual.antideriv_in_u_latex)}</div>
          </div>
          <div class="iv-return-action">
            <button class="iv-action-pill" type="button" data-stage-jump="5" title="Jalankan substitusi balik">
              ↓ Kembalikan ${esc(u)}
            </button>
            <div class="iv-drop-chip" data-iv-min-step="5">
              ${renderKatex(`${u} \\to ${visual.u_latex}`)}
            </div>
          </div>
          <div class="iv-box iv-box-final" data-iv-min-step="5">
            <span class="iv-box-label">Hasil akhir (terverifikasi)</span>
            <div class="iv-box-math">${renderKatex(visual.final_latex)}</div>
          </div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "tabular_by_parts") {
    const rowCount = Math.min(visual.d_col_latex.length, visual.i_col_latex.length);
    const arrowCount = visual.signs_positive.length;
    const rowH = 40;
    const svgH = Math.max(rowCount * rowH, 100);

    const rowsHtml = Array.from({ length: rowCount }, (_, i) => {
      const dCell = renderKatex(visual.d_col_latex[i] ?? "0");
      const iCell = renderKatex(visual.i_col_latex[i] ?? "");
      const isZero = i === rowCount - 1;
      return `
        <div class="iv-di-row ${isZero ? "is-zero-row" : ""}" style="--row-i:${i}">
          <div class="iv-di-cell iv-di-d">${dCell}</div>
          <div class="iv-di-spacer"></div>
          <div class="iv-di-cell iv-di-i">${iCell}</div>
        </div>
      `;
    }).join("");

    // SVG diagonal arrows connecting D[k] -> I[k+1] with signed + / - badges.
    const arrowsSvg = Array.from({ length: arrowCount }, (_, k) => {
      const pos = visual.signs_positive[k];
      const y1 = k * rowH + rowH * 0.5;
      const y2 = (k + 1) * rowH + rowH * 0.5;
      const midY = (y1 + y2) * 0.5;
      const color = pos ? "var(--emerald)" : "var(--danger)";
      const signTxt = pos ? "+" : "−";
      return `
        <g class="iv-diag-arrow" style="--arrow-i:${k}">
          <line x1="6" y1="${y1.toFixed(1)}" x2="74" y2="${y2.toFixed(1)}"
                stroke="${color}" stroke-width="2" stroke-linecap="round"
                marker-end="url(#${pos ? "iv-arr-pos" : "iv-arr-neg"})" />
          <circle cx="40" cy="${midY.toFixed(1)}" r="9.5" fill="var(--surface)" stroke="${color}" stroke-width="1.6" />
          <text x="40" y="${(midY + 4).toFixed(1)}" text-anchor="middle" fill="${color}" font-size="12" font-weight="800">${signTxt}</text>
        </g>
      `;
    }).join("");

    const termsHtml = visual.diagonal_terms_latex
      .map((termTex, k) => {
        const pos = visual.signs_positive[k] ?? true;
        return `<div class="iv-term-chip ${pos ? "is-pos" : "is-neg"}" style="--chip-i:${k}">${renderKatex(termTex)}</div>`;
      })
      .join("");

    return `
      <div class="iv-stage iv-tabular-stage" data-iv-stage="tabular_by_parts" data-iv-merge-step="3" data-iv-step="0">
        <div class="iv-di-wrap" data-iv-min-step="1">
          <div class="iv-di-head">
            <span>D · Turunkan (${renderKatex("u")})</span>
            <span>Tanda</span>
            <span>I · Integralkan (${renderKatex("dv")})</span>
          </div>
          <div class="iv-di-body">
            <div class="iv-di-rows">${rowsHtml}</div>
            <svg xmlns="http://www.w3.org/2000/svg" class="iv-di-arrows" viewBox="0 0 80 ${svgH}" width="80" height="${svgH}" preserveAspectRatio="none" data-iv-min-step="2">
              <defs>
                <marker id="iv-arr-pos" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--emerald)" />
                </marker>
                <marker id="iv-arr-neg" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--danger)" />
                </marker>
              </defs>
              ${arrowsSvg}
            </svg>
          </div>
        </div>

        <div class="iv-merge-lane" data-iv-min-step="2">
          <div class="iv-terms-strip">${termsHtml}</div>
          <div class="iv-return-action">
            <button class="iv-action-pill" type="button" data-stage-jump="3" title="Gabungkan suku sejenis">
              ↓ Gabungkan suku sejenis
            </button>
          </div>
          <div class="iv-box iv-box-final" data-iv-min-step="3">
            <span class="iv-box-label">Hasil gabungan (terverifikasi)</span>
            <div class="iv-box-math">${renderKatex(visual.final_latex)}</div>
          </div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "definite_riemann") {
    const W = 360;
    const H = 208;
    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);

    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const yZero = Math.max(padT, Math.min(H - padB, mapY(0)));
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const xZero = mapX(0);

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    // Split smooth shaded area cleanly at zero crossings into emerald (+) and red (-) polygons.
    const shadedPolys: string[] = [];
    const pts = visual.shaded_points;
    let runSign = 0; // 1 = pos, -1 = neg
    let runPts: [number, number][] = [];
    const flushRun = () => {
      if (runPts.length < 2 || runSign === 0) {
        runPts = [];
        runSign = 0;
        return;
      }
      const firstX = mapX(runPts[0][0]);
      const lastX = mapX(runPts[runPts.length - 1][0]);
      const segs = runPts.map(([x, y]) => `L ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`).join(" ");
      const d = `M ${firstX.toFixed(1)} ${yZero.toFixed(1)} ${segs} L ${lastX.toFixed(1)} ${yZero.toFixed(1)} Z`;
      shadedPolys.push(`<path class="rm-area ${runSign > 0 ? "is-pos" : "is-neg"}" d="${d}" />`);
      runPts = [];
      runSign = 0;
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const [x1, y1] = pts[i];
      const [x2, y2] = pts[i + 1];
      if ((y1 >= 0 && y2 >= 0) || (y1 <= 0 && y2 <= 0)) {
        const segSign = y1 > 0 || y2 > 0 ? 1 : y1 < 0 || y2 < 0 ? -1 : 0;
        if (segSign !== 0) {
          if (runSign !== 0 && runSign !== segSign) flushRun();
          runSign = segSign;
          if (runPts.length === 0) runPts.push([x1, y1]);
          runPts.push([x2, y2]);
        }
      } else {
        // Exact zero crossing between (x1, y1) and (x2, y2).
        const t = -y1 / (y2 - y1);
        const xz = x1 + t * (x2 - x1);
        const s1 = y1 > 0 ? 1 : -1;
        if (runSign !== 0 && runSign !== s1) flushRun();
        runSign = s1;
        if (runPts.length === 0) runPts.push([x1, y1]);
        runPts.push([xz, 0]);
        flushRun();
        runSign = -s1;
        runPts = [
          [xz, 0],
          [x2, y2],
        ];
      }
    }
    flushRun();

    // Build 3 Riemann "skyline" bar layers (n = 4, 8, 16).
    const riemannLayersSvg = visual.riemann_levels
      .map((lvl) => {
        const rects = lvl.bars
          .map((bar, bi) => {
            const bx0 = mapX(bar.x0);
            const bx1 = mapX(bar.x1);
            const bw = Math.max(1.5, bx1 - bx0);
            const by = mapY(bar.y);
            const topY = Math.min(by, yZero);
            const bh = Math.max(1, Math.abs(yZero - by));
            const isPos = bar.y >= 0;
            const mx = 0.5 * (bx0 + bx1);
            return `
              <rect class="rm-bar ${isPos ? "is-pos" : "is-neg"}" style="--bar-i:${bi}"
                    x="${bx0.toFixed(1)}" y="${topY.toFixed(1)}" width="${bw.toFixed(1)}" height="${bh.toFixed(1)}" rx="1.2" />
              <circle class="rm-mid-dot ${isPos ? "is-pos" : "is-neg"}" cx="${mx.toFixed(1)}" cy="${by.toFixed(1)}" r="2" />`;
          })
          .join("");
        return `<g class="rm-layer" data-rm-layer="${lvl.n}">${rects}</g>`;
      })
      .join("");

    // Curve polyline path.
    const curveD = visual.curve_points
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`)
      .join(" ");

    const xaPx = mapX(visual.lower_val);
    const xbPx = mapX(visual.upper_val);

    const modeBtnsHtml = [
      ...visual.riemann_levels.map(
        (lvl) =>
          `<button class="rm-mode-btn" type="button" data-rm-select="${lvl.n}" data-rm-readout="Jumlah Riemann (n = ${lvl.n}) ≈ ${esc(lvl.sum_label)}">n = ${lvl.n}</button>`,
      ),
      `<button class="rm-mode-btn" type="button" data-rm-select="smooth" data-rm-readout="${visual.is_exact ? "Luas mulus (eksak)" : "Kuadratur Gauss-Kronrod 15"} = ${esc(formatRulerTick(visual.result_f64))}">Luas mulus</button>`,
    ].join("");

    const firstLvl = visual.riemann_levels[0];
    const initReadout = firstLvl
      ? `Jumlah Riemann (n = ${firstLvl.n}) ≈ ${firstLvl.sum_label}`
      : `Luas mulus = ${formatRulerTick(visual.result_f64)}`;

    const legendItems: string[] = [];
    if (visual.has_positive) {
      legendItems.push(`<span class="rm-leg-item"><i class="rm-swatch is-pos"></i>Atas sumbu-X (+)</span>`);
    }
    if (visual.has_negative) {
      legendItems.push(`<span class="rm-leg-item"><i class="rm-swatch is-neg"></i>Bawah sumbu-X (−)</span>`);
    }
    if (visual.reversed) {
      legendItems.push(`<span class="rm-leg-warn">Batas terbalik (a &gt; b): tanda luas dibalik</span>`);
    }

    return `
      <div class="iv-stage rm-stage" data-iv-stage="definite_riemann" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0" data-rm-active="4">
        <div class="rm-mode-bar" role="group" aria-label="Pilih kepadatan kotak Riemann">
          ${modeBtnsHtml}
        </div>

        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visual integral tentu dan Jumlah Riemann">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            <line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}

            <g class="rm-layer" data-rm-layer="smooth">${shadedPolys.join("")}</g>
            ${riemannLayersSvg}

            <line class="rm-bound-line" x1="${xaPx.toFixed(1)}" y1="${padT}" x2="${xaPx.toFixed(1)}" y2="${H - padB}" />
            <line class="rm-bound-line" x1="${xbPx.toFixed(1)}" y1="${padT}" x2="${xbPx.toFixed(1)}" y2="${H - padB}" />
            <text class="rm-bound-lbl" x="${xaPx.toFixed(1)}" y="${padT - 3}" text-anchor="middle">a</text>
            <text class="rm-bound-lbl" x="${xbPx.toFixed(1)}" y="${padT - 3}" text-anchor="middle">b</text>

            <path class="rm-curve" d="${curveD}" />
          </svg>
        </div>

        <div class="rm-readout-row">
          <span class="rm-readout-pill" data-rm-readout-el>${esc(initReadout)}</span>
          <div class="rm-legend">${legendItems.join("")}</div>
        </div>

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Lihat arsiran luas penuh dan hasil akhir">
            ↓ Lihat luas mulus &amp; hasil akhir
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">${visual.is_exact ? "Hasil eksak (Teorema Dasar Kalkulus)" : "Hasil numerik (Gauss-Kronrod 15)"}</span>
          <div class="iv-box-math">${renderKatex(`\\int_{${visual.lower_latex}}^{${visual.upper_latex}} ${visual.integrand_latex}\\, d${visual.var} = ${visual.result_latex}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "stationary_curve") {
    const W = 360;
    const H = 212;
    const padL = 42;
    const padR = 16;
    const padT = 20;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);
    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const hasXAxis = visual.y_min <= 0 && visual.y_max >= 0;
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const yZero = mapY(0);
    const xZero = mapX(0);

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    const curveD = visual.curve_points
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`)
      .join(" ");

    const tangentsSvg = visual.markers
      .map((m) => {
        const mx = mapX(m.x);
        const my = mapY(m.y);
        const cls = m.kind === "max" ? "is-max" : m.kind === "min" ? "is-min" : "is-inf";
        const x1 = Math.max(padL + 2, mx - 28);
        const x2 = Math.min(W - padR - 2, mx + 28);
        const guideBottom = hasXAxis ? yZero : H - padB;
        return `
          <g class="st-tangent-grp" data-iv-min-step="2">
            <line class="st-drop" x1="${mx.toFixed(1)}" y1="${my.toFixed(1)}" x2="${mx.toFixed(1)}" y2="${guideBottom.toFixed(1)}" />
            <line class="st-tangent ${cls}" x1="${x1.toFixed(1)}" y1="${my.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${my.toFixed(1)}" />
          </g>`;
      })
      .join("");

    const markersSvg = visual.markers
      .map((m) => {
        const mx = mapX(m.x);
        const my = mapY(m.y);
        const cls = m.kind === "max" ? "is-max" : m.kind === "min" ? "is-min" : "is-inf";
        const lblY =
          m.kind === "min"
            ? Math.min(H - padB - 6, my + 18)
            : Math.max(padT + 12, my - 11);
        const clampedX = Math.max(padL + 42, Math.min(W - padR - 42, mx));
        return `
          <g class="st-marker ${cls}" data-iv-min-step="${m.step_idx}">
            <circle class="st-halo" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="8.5" />
            <circle class="st-dot" cx="${mx.toFixed(1)}" cy="${my.toFixed(1)}" r="4.2" />
            <text class="st-lbl" x="${clampedX.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle">${esc(m.label)}</text>
          </g>`;
      })
      .join("");

    const markerPills = visual.markers
      .map((m) => {
        const cls = m.kind === "max" ? "is-max" : m.kind === "min" ? "is-min" : "is-inf";
        const icon = m.kind === "max" ? "▲" : m.kind === "min" ? "▼" : "◆";
        return `
          <span class="st-pill ${cls}" data-iv-min-step="${m.step_idx}">
            ${icon} ${esc(m.label)}
          </span>`;
      })
      .join("");

    const sortedMarkers = [...visual.markers].sort((a, b) => a.x - b.x);
    const intervalEdges = [visual.x_min, ...sortedMarkers.map((m) => m.x), visual.x_max];
    const intervalsSvg = intervalEdges
      .slice(0, -1)
      .map((a, idx) => {
        const b = intervalEdges[idx + 1];
        const pxA = mapX(a);
        const pxB = mapX(b);
        if (pxB - pxA < 34) return "";
        const pts = visual.curve_points.filter(([x]) => x >= a && x <= b);
        if (pts.length < 2) return "";
        const dy = pts[pts.length - 1][1] - pts[0][1];
        if (Math.abs(dy) < 1e-9) return "";
        const rising = dy > 0;
        const cx = (pxA + pxB) / 2;
        const by = H - padB - 18;
        const stroke = rising ? "#10b981" : "#f59e0b";
        const fill = rising ? "rgba(16,185,129,0.16)" : "rgba(245,158,11,0.16)";
        const label = rising ? "↗ +" : "↘ −";
        return `
          <g class="st-int-badge" data-iv-min-step="3">
            <rect x="${(cx - 17).toFixed(1)}" y="${by.toFixed(1)}" width="34" height="15" rx="7.5" fill="${fill}" stroke="${stroke}" stroke-width="1"/>
            <text x="${cx.toFixed(1)}" y="${(by + 11).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" fill="${stroke}">${label}</text>
          </g>`;
      })
      .join("");

    return `
      <div class="iv-stage st-stage" data-iv-stage="stationary_curve" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="iv-tray">
          <div class="iv-chip iv-chip-u" data-iv-min-step="0">
            <span class="iv-chip-tag">f'(${esc(visual.var)})</span>
            <span class="iv-chip-math">${renderKatex(visual.d1_latex)}</span>
          </div>
          <div class="iv-chip iv-chip-dx" data-iv-min-step="3">
            <span class="iv-chip-tag">f''(${esc(visual.var)})</span>
            <span class="iv-chip-math">${renderKatex(visual.d2_latex)}</span>
          </div>
        </div>

        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Kurva titik stasioner">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            <path class="rm-curve" d="${curveD}" />
            ${intervalsSvg}
            ${tangentsSvg}
            ${markersSvg}
          </svg>
        </div>

        <div class="st-pills-row">${markerPills}</div>

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="st-swatch is-max"></i>Puncak / ↗ naik (+)</span>
          <span class="rm-leg-item"><i class="st-swatch is-min"></i>Lembah / ↘ turun (−)</span>
          <span class="rm-leg-item"><i class="st-swatch is-tan"></i>Garis singgung f' = 0</span>
        </div>

        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Tampilkan klasifikasi semua titik stasioner">
            ↓ Klasifikasi semua titik
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Titik stasioner (f'(${esc(visual.var)}) = 0)</span>
          <div class="iv-box-math">${renderKatex(visual.summary_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "newton_bounce") {
    const W = 360;
    const H = 212;
    const padL = 42;
    const padR = 16;
    const padT = 18;
    const padB = 32;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);
    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const yZero = Math.max(padT, Math.min(H - padB, mapY(0)));
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const xZero = mapX(0);

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    const curveD = visual.curve_points
      .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`)
      .join(" ");

    const x0Px = mapX(visual.x0);
    const rootPx = mapX(visual.root_x);
    const labeledXs: number[] = [x0Px];

    const bouncesSvg = visual.iterations
      .map((it) => {
        const px = mapX(it.x);
        const py = mapY(it.fx);
        const nx = mapX(it.x_next);
        const canLabel = labeledXs.every((lx) => Math.abs(lx - nx) > 18);
        if (canLabel) labeledXs.push(nx);
        const lblY = py > yZero ? yZero - 8 : yZero + 14;
        // Directional arrowhead at midpoint along tangent bounce
        const dx = nx - px;
        const dy = yZero - py;
        const segLen = Math.hypot(dx, dy);
        let arrowPoly = "";
        if (segLen >= 18) {
          const ux = dx / segLen;
          const uy = dy / segLen;
          const mx = (px + nx) * 0.5;
          const my = (py + yZero) * 0.5;
          const tipX = mx + ux * 4.5;
          const tipY = my + uy * 4.5;
          const bx = mx - ux * 3.5;
          const by = my - uy * 3.5;
          const wx = -uy * 3;
          const wy = ux * 3;
          arrowPoly = `<polygon points="${tipX.toFixed(1)},${tipY.toFixed(1)} ${(bx + wx).toFixed(1)},${(by + wy).toFixed(1)} ${(bx - wx).toFixed(1)},${(by - wy).toFixed(1)}" fill="#f59e0b"/>`;
        }
        return `
          <g class="nr-bounce" data-iv-min-step="${it.step_idx}">
            <line class="nr-vert" x1="${px.toFixed(1)}" y1="${yZero.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" />
            <line class="nr-tangent" x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${nx.toFixed(1)}" y2="${yZero.toFixed(1)}" />
            ${arrowPoly}
            <circle class="nr-curve-dot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" />
            <circle class="nr-axis-dot" cx="${nx.toFixed(1)}" cy="${yZero.toFixed(1)}" r="3.4" />
            ${canLabel ? `<text class="nr-iter-lbl" x="${nx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle">${esc(visual.var)}${it.iter}</text>` : ""}
          </g>`;
      })
      .join("");

    const fmtIterNum = (v: number) => {
      if (!Number.isFinite(v)) return "0";
      const s = v.toFixed(4).replace(/\.?0+$/, "");
      return s === "-0" ? "0" : s;
    };
    const shownIters =
      visual.iterations.length <= 4
        ? visual.iterations
        : [...visual.iterations.slice(0, 3), visual.iterations[visual.iterations.length - 1]];
    const convChipsHtml = [
      `<span class="nr-conv-chip is-init" data-iv-min-step="1">${esc(visual.var)}₀ = ${esc(fmtIterNum(visual.x0))}</span>`,
      ...shownIters.map((it, idx) => {
        const gap = visual.iterations.length > 4 && idx === 3 ? `<span class="nr-conv-sep" data-iv-min-step="${it.step_idx}">…</span>` : "";
        return `${gap}<span class="nr-conv-sep" data-iv-min-step="${it.step_idx}">→</span><span class="nr-conv-chip" data-iv-min-step="${it.step_idx}">${esc(visual.var)}${it.iter} = ${esc(fmtIterNum(it.x_next))}</span>`;
      }),
    ].join("");

    const x0LblY = (visual.iterations[0]?.fx ?? 0) > 0 ? yZero + 14 : yZero - 8;

    return `
      <div class="iv-stage nr-stage" data-iv-stage="newton_bounce" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="iv-tray">
          <div class="iv-chip iv-chip-u" data-iv-min-step="0">
            <span class="iv-chip-tag">f(${esc(visual.var)})</span>
            <span class="iv-chip-math">${renderKatex(visual.f_latex)}</span>
          </div>
          <div class="iv-chip iv-chip-dx" data-iv-min-step="0">
            <span class="iv-chip-tag">f'(${esc(visual.var)})</span>
            <span class="iv-chip-math">${renderKatex(visual.df_latex)}</span>
          </div>
        </div>

        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Animasi garis singgung Newton-Raphson">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            <line class="rm-axis nr-xaxis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            <path class="rm-curve" d="${curveD}" />

            <g class="nr-x0" data-iv-min-step="1">
              <circle class="nr-x0-dot" cx="${x0Px.toFixed(1)}" cy="${yZero.toFixed(1)}" r="4.2" />
              <text class="nr-x0-lbl" x="${x0Px.toFixed(1)}" y="${x0LblY.toFixed(1)}" text-anchor="middle">${esc(visual.var)}₀</text>
            </g>

            ${bouncesSvg}

            <g class="nr-root" data-iv-min-step="${visual.conclude_step}">
              <circle class="nr-root-halo" cx="${rootPx.toFixed(1)}" cy="${yZero.toFixed(1)}" r="8.5" />
              <circle class="nr-root-dot" cx="${rootPx.toFixed(1)}" cy="${yZero.toFixed(1)}" r="4.4" />
            </g>
          </svg>
        </div>

        <div class="nr-conv-row">${convChipsHtml}</div>

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="nr-swatch is-vert"></i>Naik ke kurva</span>
          <span class="rm-leg-item"><i class="nr-swatch is-tan"></i>Garis singgung</span>
          <span class="rm-leg-item"><i class="nr-swatch is-root"></i>Akar f(${esc(visual.var)}) = 0</span>
        </div>

        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Lompat ke akar konvergen">
            ↓ Konvergen ke akar
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Akar konvergen (Newton-Raphson)</span>
          <div class="iv-box-math">${renderKatex(visual.summary_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "derivative_tangent") {
    const W = 360;
    const H = 212;
    const padL = 42;
    const padR = 16;
    const padT = 16;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);
    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const hasXAxis = visual.y_min <= 0 && visual.y_max >= 0;
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const yZero = Math.max(padT, Math.min(H - padB, mapY(0)));
    const xZero = mapX(0);
    const clipId = `dt-clip-${Math.random().toString(36).slice(2, 8)}`;

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    const buildPathD = (pts: [number, number][]) =>
      pts
        .map(([x, y], idx) => `${idx === 0 ? "M" : "L"} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`)
        .join(" ");

    const curveD = buildPathD(visual.curve_points);
    const derivD = visual.deriv_curve_points.length >= 2 ? buildPathD(visual.deriv_curve_points) : "";

    const sxScale = plotW / xSpan;
    const syScale = plotH / ySpan;
    const halfLenPx = 52;
    const packedSamples = visual.samples.map((s) => {
      const mx = mapX(s.x);
      const my = mapY(s.y);
      const vx = sxScale;
      const vy = -s.slope * syScale;
      const mag = Math.hypot(vx, vy) || 1;
      const ux = (vx / mag) * halfLenPx;
      const uy = (vy / mag) * halfLenPx;
      return {
        x: Number(s.x.toFixed(3)),
        y: Number(s.y.toFixed(3)),
        m: Number(s.slope.toFixed(3)),
        s2: Number(s.second.toFixed(3)),
        mx: Number(mx.toFixed(1)),
        my: Number(my.toFixed(1)),
        tx1: Number((mx - ux).toFixed(1)),
        ty1: Number((my - uy).toFixed(1)),
        tx2: Number((mx + ux).toFixed(1)),
        ty2: Number((my + uy).toFixed(1)),
      };
    });

    const defIdx = Math.max(0, Math.min(packedSamples.length - 1, visual.default_sample_idx));
    const init = packedSamples[defIdx] ?? packedSamples[0];
    const initTrendCls = init.m > 0.04 ? "is-up" : init.m < -0.04 ? "is-down" : "is-flat";
    const initTrendTxt = init.m > 0.04 ? "↗ Naik" : init.m < -0.04 ? "↘ Turun" : "→ Datar";
    const initConcCls = init.s2 > 0.04 ? "is-up" : init.s2 < -0.04 ? "is-down" : "is-flat";
    const initConcTxt =
      init.s2 > 0.04
        ? "∪ Cekung atas (f'' > 0)"
        : init.s2 < -0.04
          ? "∩ Cekung bawah (f'' < 0)"
          : "◆ Titik belok (f'' ≈ 0)";
    const overlayLbl = visual.order >= 2 ? `f''(${visual.var})` : `f'(${visual.var})`;
    const derivTag = visual.order >= 2 ? `f''(${visual.var})` : `f'(${visual.var})`;

    return `
      <div class="iv-stage dt-stage"
           data-iv-stage="derivative_tangent"
           data-iv-merge-step="${visual.conclude_step}"
           data-iv-step="0"
           data-dt-var="${esc(visual.var)}"
           data-dt-order="${visual.order}"
           data-dt-yzero="${yZero.toFixed(1)}"
           data-dt-samples="${esc(JSON.stringify(packedSamples))}">
        <div class="dt-head-row">
          <span class="dt-rule-pill">${esc(visual.rule_label)}</span>
        </div>

        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Kurva turunan dan garis singgung interaktif">
            <defs>
              <clipPath id="${clipId}">
                <rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" />
              </clipPath>
            </defs>
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}

            <g clip-path="url(#${clipId})">
              ${derivD ? `<path class="dt-deriv-curve" d="${derivD}" data-iv-min-step="1" />` : ""}
              <path class="rm-curve" d="${curveD}" />

              <g class="dt-tangent-grp ${initTrendCls}" data-iv-min-step="1" data-dt-grp>
                <line class="dt-drop" data-dt-drop x1="${init.mx}" y1="${init.my}" x2="${init.mx}" y2="${yZero.toFixed(1)}" />
                <line class="dt-tangent-line" data-dt-tangent x1="${init.tx1}" y1="${init.ty1}" x2="${init.tx2}" y2="${init.ty2}" />
                <circle class="dt-halo" data-dt-halo cx="${init.mx}" cy="${init.my}" r="8" />
                <circle class="dt-dot" data-dt-dot cx="${init.mx}" cy="${init.my}" r="4.2" />
              </g>
            </g>
          </svg>
        </div>

        <div class="dt-controls" data-iv-min-step="1">
          <label class="dt-slider-row">
            <span>Geser ${esc(visual.var)}:</span>
            <input class="dt-slider" type="range" min="0" max="${Math.max(0, packedSamples.length - 1)}" value="${defIdx}" data-dt-slider />
          </label>
          <div class="dt-readout-bar">
            <span class="dt-readout-num" data-dt-readout>${esc(visual.var)} = ${formatRulerTick(init.x)} &nbsp;·&nbsp; m = ${formatRulerTick(init.m)}</span>
            <span class="dt-trend-pill ${initTrendCls}" data-dt-trend>${initTrendTxt}</span>
          </div>
          ${
            visual.order >= 2
              ? `<div class="dt-concavity-row"><span class="dt-trend-pill ${initConcCls}" data-dt-concavity>${initConcTxt}</span></div>`
              : ""
          }
        </div>

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="nr-swatch is-vert"></i>Kurva f(${esc(visual.var)})</span>
          <span class="rm-leg-item"><i class="dt-swatch is-deriv"></i>Kurva ${esc(overlayLbl)}</span>
          <span class="rm-leg-item"><i class="dt-swatch is-tan"></i>Garis singgung</span>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">${visual.order >= 2 ? "Turunan kedua eksak" : "Turunan pertama eksak"}</span>
          <div class="iv-box-math">${renderKatex(`${derivTag} = ${visual.result_latex}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "limit_approach") {
    const W = 360;
    const H = 208;
    const padL = 42;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);
    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const hasXAxis = visual.y_min <= 0 && visual.y_max >= 0;
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const yZero = mapY(0);
    const xZero = mapX(0);
    const yLim = Math.max(padT + 4, Math.min(H - padB - 4, mapY(visual.result_f64)));

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    const toPath = (pts: [number, number][]) =>
      pts
        .map(([x, y], i) => `${i === 0 ? "M" : "L"} ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)}`)
        .join(" ");

    const leftD = visual.left_curve.length >= 2 ? toPath(visual.left_curve) : "";
    const rightD = visual.right_curve.length >= 2 ? toPath(visual.right_curve) : "";

    let overlaySvg = "";
    if (visual.infinity_dir !== 0) {
      const arrowX = visual.infinity_dir > 0 ? W - padR - 14 : padL + 14;
      const arrowSym = visual.infinity_dir > 0 ? "→ +∞" : "← −∞";
      overlaySvg = `
        <g data-iv-min-step="${Math.min(1, visual.conclude_step)}">
          <line class="lim-asym" x1="${padL}" y1="${yLim.toFixed(1)}" x2="${W - padR}" y2="${yLim.toFixed(1)}" />
          <text class="lim-asym-lbl" x="${arrowX.toFixed(1)}" y="${Math.max(padT + 12, yLim - 6).toFixed(1)}" text-anchor="${visual.infinity_dir > 0 ? "end" : "start"}">L = ${esc(formatRulerTick(visual.result_f64))} (${arrowSym})</text>
        </g>`;
    } else if (visual.target_f64 !== null) {
      const xc = mapX(visual.target_f64);
      const leftArrowX1 = Math.max(padL + 8, xc - 44);
      const leftArrowX2 = Math.max(padL + 16, xc - 11);
      const rightArrowX1 = Math.min(W - padR - 8, xc + 44);
      const rightArrowX2 = Math.min(W - padR - 16, xc + 11);
      const arrY = H - padB - 7;
      const limText = `L = ${formatRulerTick(visual.result_f64)}`;
      const limPillW = Math.max(46, limText.length * 6.8 + 12);
      const limPillX = xc > padL + limPillW + 18 ? padL + 6 : Math.min(W - padR - limPillW - 4, xc + 12);
      const limPillY = Math.max(padT + 4, Math.min(H - padB - 20, yLim - 19));
      overlaySvg = `
        <g data-iv-min-step="0">
          <line class="rm-bound-line" x1="${xc.toFixed(1)}" y1="${padT}" x2="${xc.toFixed(1)}" y2="${H - padB}" />
          <line class="lim-asym" x1="${padL}" y1="${yLim.toFixed(1)}" x2="${xc.toFixed(1)}" y2="${yLim.toFixed(1)}" data-iv-min-step="${visual.conclude_step}" />
          <line class="lim-approach-arr" x1="${leftArrowX1.toFixed(1)}" y1="${arrY.toFixed(1)}" x2="${(leftArrowX2 - 4).toFixed(1)}" y2="${arrY.toFixed(1)}" />
          <polygon points="${leftArrowX2.toFixed(1)},${arrY.toFixed(1)} ${(leftArrowX2 - 6).toFixed(1)},${(arrY - 3.2).toFixed(1)} ${(leftArrowX2 - 6).toFixed(1)},${(arrY + 3.2).toFixed(1)}" fill="#38bdf8"/>
          <line class="lim-approach-arr" x1="${rightArrowX1.toFixed(1)}" y1="${arrY.toFixed(1)}" x2="${(rightArrowX2 + 4).toFixed(1)}" y2="${arrY.toFixed(1)}" />
          <polygon points="${rightArrowX2.toFixed(1)},${arrY.toFixed(1)} ${(rightArrowX2 + 6).toFixed(1)},${(arrY - 3.2).toFixed(1)} ${(rightArrowX2 + 6).toFixed(1)},${(arrY + 3.2).toFixed(1)}" fill="#38bdf8"/>
          <text class="lim-dir-lbl" x="${((leftArrowX1 + leftArrowX2) / 2).toFixed(1)}" y="${(arrY - 6).toFixed(1)}" text-anchor="middle">${esc(visual.var)}⁻</text>
          <text class="lim-dir-lbl" x="${((rightArrowX1 + rightArrowX2) / 2).toFixed(1)}" y="${(arrY - 6).toFixed(1)}" text-anchor="middle">${esc(visual.var)}⁺</text>
        </g>
        <g data-iv-min-step="${visual.conclude_step}">
          <rect x="${limPillX.toFixed(1)}" y="${limPillY.toFixed(1)}" width="${limPillW.toFixed(1)}" height="16" rx="8" fill="rgba(16,185,129,0.18)" stroke="#10b981" stroke-width="1"/>
          <text x="${(limPillX + limPillW / 2).toFixed(1)}" y="${(limPillY + 11.5).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${esc(limText)}</text>
          <circle class="lim-target-halo" cx="${xc.toFixed(1)}" cy="${yLim.toFixed(1)}" r="9" />
          <circle class="lim-target-dot ${visual.is_hole ? "is-hole" : "is-solid"}" cx="${xc.toFixed(1)}" cy="${yLim.toFixed(1)}" r="4.8" />
        </g>`;
    }

    const probesHtml = [
      visual.left_probe_label
        ? `<span class="lim-probe-chip">${esc(visual.left_probe_label)}</span>`
        : "",
      visual.right_probe_label
        ? `<span class="lim-probe-chip">${esc(visual.right_probe_label)}</span>`
        : "",
    ].join("");

    return `
      <div class="iv-stage lim-stage" data-iv-stage="limit_approach" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visual pendekatan limit">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            ${leftD ? `<path class="rm-curve" d="${leftD}" />` : ""}
            ${rightD ? `<path class="rm-curve" d="${rightD}" />` : ""}
            ${overlaySvg}
          </svg>
        </div>

        ${probesHtml ? `<div class="lim-probes-row">${probesHtml}</div>` : ""}

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="nr-swatch is-vert"></i>Kurva f(${esc(visual.var)})</span>
          ${
            visual.infinity_dir !== 0
              ? `<span class="rm-leg-item"><i class="lim-swatch is-asym"></i>Asimtot datar y = L</span>`
              : `<span class="rm-leg-item"><i class="lim-swatch ${visual.is_hole ? "is-hole" : "is-solid"}"></i>${visual.is_hole ? "Titik berlubang (0/0 → nilai limit)" : "Nilai pendekatan limit"}</span>`
          }
        </div>

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Lihat nilai limit akhir">
            ↓ Hasil limit
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Nilai limit</span>
          <div class="iv-box-math">${renderKatex(`\\lim_{${visual.var} \\to ${visual.target_latex}} ${visual.body_latex} = ${visual.result_latex}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.technique === "ode_rk4_field") {
    const W = 360;
    const H = 208;
    const padL = 42;
    const padR = 16;
    const padT = 18;
    const padB = 30;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const xSpan = Math.max(visual.x_max - visual.x_min, 1e-9);
    const ySpan = Math.max(visual.y_max - visual.y_min, 1e-9);
    const mapX = (x: number) => padL + ((x - visual.x_min) / xSpan) * plotW;
    const mapY = (y: number) => padT + ((visual.y_max - y) / ySpan) * plotH;
    const hasXAxis = visual.y_min <= 0 && visual.y_max >= 0;
    const hasYAxis = visual.x_min <= 0 && visual.x_max >= 0;
    const yZero = mapY(0);
    const xZero = mapX(0);

    const gridSvg = [
      ...visual.x_ticks.map((tx) => {
        const px = mapX(tx);
        return `
          <line class="rm-grid" x1="${px.toFixed(1)}" y1="${padT}" x2="${px.toFixed(1)}" y2="${H - padB}" />
          <text class="rm-tick" x="${px.toFixed(1)}" y="${H - padB + 15}" text-anchor="middle">${esc(formatRulerTick(tx))}</text>`;
      }),
      ...visual.y_ticks.map((ty) => {
        const py = mapY(ty);
        return `
          <line class="rm-grid" x1="${padL}" y1="${py.toFixed(1)}" x2="${W - padR}" y2="${py.toFixed(1)}" />
          <text class="rm-tick" x="${padL - 6}" y="${(py + 3.5).toFixed(1)}" text-anchor="end">${esc(formatRulerTick(ty))}</text>`;
      }),
    ].join("");

    const sxScale = plotW / xSpan;
    const syScale = plotH / ySpan;
    const tickHalf = 7.5;
    const slopeFieldSvg = visual.slope_field
      .map((st) => {
        const cx = mapX(st.x);
        const cy = mapY(st.y);
        const vx = sxScale;
        const vy = -st.slope * syScale;
        const mag = Math.hypot(vx, vy) || 1;
        const ux = (vx / mag) * tickHalf;
        const uy = (vy / mag) * tickHalf;
        return `<line class="ode-slope-tick" x1="${(cx - ux).toFixed(1)}" y1="${(cy - uy).toFixed(1)}" x2="${(cx + ux).toFixed(1)}" y2="${(cy + uy).toFixed(1)}" />`;
      })
      .join("");

    const segsSvg = visual.trajectory
      .slice(1)
      .map((pt, i) => {
        const prev = visual.trajectory[i];
        const x1 = mapX(prev.x);
        const y1 = mapY(prev.y);
        const x2 = mapX(pt.x);
        const y2 = mapY(pt.y);
        return `
          <g class="ode-step-seg" data-iv-min-step="${pt.step_idx}">
            <line class="ode-traj-line" x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" />
            <circle class="ode-traj-dot" cx="${x2.toFixed(1)}" cy="${y2.toFixed(1)}" r="3.4" />
          </g>`;
      })
      .join("");

    const startPt = visual.trajectory[0];
    const endPt = visual.trajectory[visual.trajectory.length - 1];
    const midIdx = Math.max(1, Math.floor(visual.trajectory.length / 2));
    const midPrev = visual.trajectory[midIdx - 1];
    const midCur = visual.trajectory[midIdx];
    let midArrowSvg = "";
    if (midPrev && midCur) {
      const mx1 = mapX(midPrev.x);
      const my1 = mapY(midPrev.y);
      const mx2 = mapX(midCur.x);
      const my2 = mapY(midCur.y);
      const mdx = mx2 - mx1;
      const mdy = my2 - my1;
      const mlen = Math.hypot(mdx, mdy);
      if (mlen > 4) {
        const ux = mdx / mlen;
        const uy = mdy / mlen;
        const cx = (mx1 + mx2) * 0.5;
        const cy = (my1 + my2) * 0.5;
        const tx = cx + ux * 5;
        const ty = cy + uy * 5;
        const bx = cx - ux * 4;
        const by = cy - uy * 4;
        const wx = -uy * 3.5;
        const wy = ux * 3.5;
        midArrowSvg = `<polygon points="${tx.toFixed(1)},${ty.toFixed(1)} ${(bx + wx).toFixed(1)},${(by + wy).toFixed(1)} ${(bx - wx).toFixed(1)},${(by - wy).toFixed(1)}" fill="#38bdf8" data-iv-min-step="${midCur.step_idx}"/>`;
      }
    }
    const endBadgeTxt = `y(${formatRulerTick(visual.x_end)}) ≈ ${formatRulerTick(visual.y_end)}`;
    const endBadgeW = Math.max(76, endBadgeTxt.length * 6.2 + 12);

    return `
      <div class="iv-stage ode-stage" data-iv-stage="ode_rk4_field" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="iv-tray">
          <div class="iv-chip iv-chip-u" data-iv-min-step="0">
            <span class="iv-chip-tag">ODE</span>
            <span class="iv-chip-math">${renderKatex(`y' = ${visual.rhs_latex}`)}</span>
          </div>
          <div class="iv-chip iv-chip-dx" data-iv-min-step="0">
            <span class="iv-chip-tag">Awal</span>
            <span class="iv-chip-math">${renderKatex(`y(${formatRulerTick(visual.x0)}) = ${formatRulerTick(visual.y0)}`)}</span>
          </div>
        </div>

        <div class="rm-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Medan arah dan kurva solusi RK4">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            <g class="ode-slope-field">${slopeFieldSvg}</g>
            ${segsSvg}
            ${midArrowSvg}
            <circle class="ode-start-dot" cx="${mapX(startPt.x).toFixed(1)}" cy="${mapY(startPt.y).toFixed(1)}" r="4.4" data-iv-min-step="0" />
            <g data-iv-min-step="${visual.conclude_step}">
              <circle class="nr-root-halo" cx="${mapX(endPt.x).toFixed(1)}" cy="${mapY(endPt.y).toFixed(1)}" r="8.5" />
              <circle class="nr-root-dot" cx="${mapX(endPt.x).toFixed(1)}" cy="${mapY(endPt.y).toFixed(1)}" r="4.4" />
              <rect x="${(W - padR - endBadgeW - 4).toFixed(1)}" y="${(padT + 4).toFixed(1)}" width="${endBadgeW.toFixed(1)}" height="16" rx="8" fill="rgba(16,185,129,0.18)" stroke="#10b981" stroke-width="1"/>
              <text x="${(W - padR - endBadgeW / 2 - 4).toFixed(1)}" y="${(padT + 15).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${esc(endBadgeTxt)}</text>
            </g>
          </svg>
        </div>

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="ode-swatch is-field"></i>Medan arah y'</span>
          <span class="rm-leg-item"><i class="nr-swatch is-vert"></i>Lintasan RK4</span>
          <span class="rm-leg-item"><i class="nr-swatch is-root"></i>Titik akhir y(${esc(formatRulerTick(visual.x_end))})</span>
        </div>

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Lompat ke titik akhir lintasan RK4">
            ↓ Selesaikan lintasan RK4
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Hasil Runge-Kutta Orde 4</span>
          <div class="iv-box-math">${renderKatex(visual.summary_latex)}</div>
        </div>
      </div>
    `;
  }

  // Single-step integration by parts (2x2 grid: u, dv -> du, v -> u·v - ∫ v du -> final)
  const v = visual.var;
  return `
    <div class="iv-stage iv-single-stage" data-iv-stage="single_by_parts" data-iv-step="0">
      <div class="iv-grid-2x2" data-iv-min-step="1">
        <div class="iv-cell-card is-u">
          <span class="iv-box-label">Turunkan (u)</span>
          <div class="iv-box-math">${renderKatex(`u = ${visual.u_latex}`)}</div>
        </div>
        <div class="iv-cell-card is-dv">
          <span class="iv-box-label">Integralkan (dv)</span>
          <div class="iv-box-math">${renderKatex(`dv = ${visual.dv_latex}\\, d${v}`)}</div>
        </div>
        <div class="iv-cell-arrow" data-iv-min-step="2">↓ d/d${esc(v)}</div>
        <div class="iv-cell-arrow" data-iv-min-step="2">↓ ∫</div>
        <div class="iv-cell-card is-du" data-iv-min-step="2">
          <span class="iv-box-label">Turunan (du)</span>
          <div class="iv-box-math">${renderKatex(`du = ${visual.du_latex}\\, d${v}`)}</div>
        </div>
        <div class="iv-cell-card is-v" data-iv-min-step="2">
          <span class="iv-box-label">Antiturunan (v)</span>
          <div class="iv-box-math">${renderKatex(`v = ${visual.v_latex}`)}</div>
        </div>
      </div>

      <div class="iv-merge-lane" data-iv-min-step="3">
        <div class="iv-box iv-box-mid">
          <span class="iv-box-label">Rumus u·v − ∫ v du</span>
          <div class="iv-box-math">${renderKatex(`${visual.uv_latex} - \\int ${visual.v_du_latex}\\, d${v}`)}</div>
        </div>
        <div class="iv-return-action">
          <button class="iv-action-pill" type="button" data-stage-jump="4" title="Selesaikan &amp; gabungkan">
            ↓ Selesaikan integral sisa
          </button>
        </div>
        <div class="iv-box iv-box-final" data-iv-min-step="4">
          <span class="iv-box-label">Hasil akhir (terverifikasi)</span>
          <div class="iv-box-math">${renderKatex(visual.final_latex)}</div>
        </div>
      </div>
    </div>
  `;
}

function niceRulerStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exp);
  const frac = rawStep / base;
  if (frac <= 1.2) return 1 * base;
  if (frac <= 2.4) return 2 * base;
  if (frac <= 5.5) return 5 * base;
  return 10 * base;
}

function formatRulerTick(v: number): string {
  if (Math.abs(v) < 1e-10) return "0";
  const sign = v < 0 ? "−" : "";
  const mag = Math.abs(v);
  const cleanNum = (n: number): string => {
    const r = Math.round(n);
    if (Math.abs(n - r) < 1e-6) return String(r);
    return n.toFixed(2).replace(/\.?0+$/, "");
  };
  if (mag >= 1e9) return `${sign}${mag.toExponential(1)}`;
  if (mag >= 1e6) return `${sign}${cleanNum(mag / 1e6)}jt`;
  if (mag >= 1e4) return `${sign}${cleanNum(mag / 1e3)}rb`;
  return `${sign}${cleanNum(mag)}`;
}

/**
 * Renders an animated number-line ruler (auto-window Heckbert 1-2-5 scale), sign-test (`+ / −`
 * with concrete evaluation results like `x=0 → +4`), and negative-division sign-flip stage.
 */
export function renderInequalityVisualStage(
  visual: InequalityVisualTrace,
  totalSteps: number,
  renderKatex: (latex: string) => string,
): string {
  const shadeStep = Math.max(1, totalSteps - 1);
  const ptCount = visual.points.length;
  const xStart = 22;
  const xEnd = 338;
  const axisY = 64;

  // Compute auto-window `[viewMin, viewMax]` & Heckbert 1-2-5 tick step so the ruler stays
  // clean (5-9 ticks) for small roots, fractional/irrational roots, and huge numbers alike!
  const ptVals = visual.points.map((p, i) =>
    typeof p.value === "number" && Number.isFinite(p.value) ? p.value : i,
  );

  let viewMin = -3.4;
  let viewMax = 3.4;
  let tickStep = 1;

  if (ptCount === 1) {
    const p = ptVals[0];
    const absP = Math.abs(p);
    if (absP < 1e-9) {
      tickStep = 1;
      viewMin = -3.4;
      viewMax = 3.4;
    } else if (absP < 10_000) {
      tickStep = absP < 0.4 ? niceRulerStep(absP / 2) : 1;
      const half = 3.3 * tickStep;
      const center = Math.abs(p - Math.round(p)) < 1e-6 ? p : Math.round(p / tickStep) * tickStep;
      viewMin = center - half;
      viewMax = center + half;
    } else {
      tickStep = niceRulerStep(absP * 0.18);
      const half = 2.6 * tickStep;
      viewMin = p - half;
      viewMax = p + half;
    }
  } else if (ptCount === 2) {
    const p1 = Math.min(ptVals[0], ptVals[1]);
    const p2 = Math.max(ptVals[0], ptVals[1]);
    const diff = Math.max(p2 - p1, 1e-4);
    const pad = Math.max(diff * 0.85, diff >= 0.5 ? 1.25 : diff * 0.9);
    let lo = p1 - pad;
    let hi = p2 + pad;
    // Gently include 0 when it sits near the interval so beginners see the origin on the ruler.
    if (lo > 0 && lo <= diff * 1.1) lo = -0.35 * Math.max(diff, 1);
    if (hi < 0 && -hi <= diff * 1.1) hi = 0.35 * Math.max(diff, 1);
    tickStep = niceRulerStep((hi - lo) / 6.5);
    viewMin = lo;
    viewMax = hi;
  }

  const mapX = (val: number): number => {
    const span = Math.max(viewMax - viewMin, 1e-9);
    const ratio = (val - viewMin) / span;
    const usableStart = xStart + 16;
    const usableEnd = xEnd - 16;
    return usableStart + Math.max(0, Math.min(1, ratio)) * (usableEnd - usableStart);
  };

  // Proportional root positions, ensuring outer regions stay wide enough for badges.
  let ptXs: number[] = ptVals.map((v) => mapX(v));
  if (ptCount === 2 && ptXs[1] - ptXs[0] < 64) {
    const mid = 0.5 * (ptXs[0] + ptXs[1]);
    ptXs = [Math.max(xStart + 58, mid - 32), Math.min(xEnd - 58, mid + 32)];
  } else if (ptCount === 1) {
    ptXs = [Math.max(xStart + 72, Math.min(xEnd - 72, ptXs[0]))];
  }

  // Generate ruler tick marks along `[viewMin, viewMax]` with anti-overlap suppression near root labels.
  const firstTick = Math.ceil(viewMin / tickStep - 1e-9) * tickStep;
  const ticks: number[] = [];
  for (let t = firstTick, guard = 0; t <= viewMax + tickStep * 1e-6 && guard < 18; t += tickStep, guard++) {
    const cleanT = Math.abs(t) < tickStep * 1e-9 ? 0 : t;
    ticks.push(cleanT);
  }

  const rulerTicksMarkup = ticks
    .map((t) => {
      const tx = mapX(t);
      if (tx < xStart + 18 || tx > xEnd - 18) return "";
      const nearRoot = ptXs.some((rx) => Math.abs(rx - tx) < 22);
      const isOrigin = Math.abs(t) < tickStep * 1e-9;
      const tickHalf = isOrigin ? 5.5 : 3.8;
      const labelEl = nearRoot
        ? ""
        : `<text x="${tx.toFixed(1)}" y="${axisY + 20}" text-anchor="middle" class="ineq-tick-lbl ${isOrigin ? "is-origin" : ""}">${esc(formatRulerTick(t))}</text>`;
      return `
        <g class="ineq-tick">
          <line x1="${tx.toFixed(1)}" y1="${(axisY - tickHalf).toFixed(1)}" x2="${tx.toFixed(1)}" y2="${(axisY + tickHalf).toFixed(1)}"
                stroke="var(--line)" stroke-width="${isOrigin ? "1.8" : "1.2"}" />
          ${labelEl}
        </g>
      `;
    })
    .join("");

  // Region boundaries: `[xStart, ...ptXs, xEnd]`
  const bounds = [xStart, ...ptXs, xEnd];

  // 1. Shaded solution bands & thick highlighted segments (appear at final `shadeStep`)
  const shadeMarkup = visual.regions
    .map((reg, idx) => {
      if (!reg.shaded) return "";
      const x1 = bounds[idx] ?? xStart;
      const x2 = bounds[idx + 1] ?? xEnd;
      const isLeftRay = idx === 0;
      const isRightRay = idx === visual.regions.length - 1;
      const segX1 = isLeftRay ? x1 + 6 : x1;
      const segX2 = isRightRay ? x2 - 6 : x2;
      const bandW = Math.max(4, segX2 - segX1);
      const leftArrow = isLeftRay
        ? `<polygon points="${x1 - 2},${axisY} ${x1 + 10},${axisY - 6} ${x1 + 10},${axisY + 6}" fill="var(--emerald)" />`
        : "";
      const rightArrow = isRightRay
        ? `<polygon points="${x2 + 2},${axisY} ${x2 - 10},${axisY - 6} ${x2 - 10},${axisY + 6}" fill="var(--emerald)" />`
        : "";
      return `
        <g class="ineq-shade-band">
          <rect x="${segX1.toFixed(1)}" y="${axisY - 22}" width="${bandW.toFixed(1)}" height="22" rx="4" fill="var(--emerald)" fill-opacity="0.18" />
          <line x1="${segX1.toFixed(1)}" y1="${axisY}" x2="${segX2.toFixed(1)}" y2="${axisY}" stroke="var(--emerald)" stroke-width="5.5" stroke-linecap="round" />
          ${leftArrow}${rightArrow}
        </g>
      `;
    })
    .join("");

  // 2. Sign badges (+ / −) & concrete test evaluations (`x=0 → +4`) for quadratic sign test
  const signStep = visual.kind === "quadratic" ? (ptCount === 0 ? 1 : 2) : shadeStep;
  const signsMarkup = visual.regions
    .map((reg, idx) => {
      if (!reg.sign) return "";
      const x1 = bounds[idx] ?? xStart;
      const x2 = bounds[idx + 1] ?? xEnd;
      const cx = (x1 + x2) * 0.5;
      const isPos = reg.sign === "+";
      const color = isPos ? "var(--emerald)" : "var(--danger)";
      const signDisplay = isPos ? "+" : "−";
      const evalPart = reg.sample_eval_label ? ` → ${reg.sample_eval_label}` : "";
      const sampleTxt = reg.sample_label
        ? `<text x="${cx.toFixed(1)}" y="${axisY + 37}" text-anchor="middle" class="ineq-sample-lbl">${esc(visual.variable)}=${esc(reg.sample_label)}${esc(evalPart)}</text>`
        : "";
      return `
        <g class="ineq-sign-item" style="--sign-i:${idx}">
          <circle cx="${cx.toFixed(1)}" cy="${axisY - 34}" r="11.5" fill="var(--surface)" stroke="${color}" stroke-width="1.8" />
          <text x="${cx.toFixed(1)}" y="${axisY - 29.5}" text-anchor="middle" fill="${color}" font-size="14" font-weight="800">${signDisplay}</text>
          ${sampleTxt}
        </g>
      `;
    })
    .join("");

  // 3. Critical point dots (● filled vs ○ hollow) & highlighted root labels
  const pointStep = visual.kind === "linear" ? shadeStep : 1;
  const pointsMarkup = visual.points
    .map((pt, idx) => {
      const cx = ptXs[idx] ?? 180;
      const dotFill = pt.closed ? "var(--emerald)" : "var(--surface)";
      const guide =
        visual.kind === "quadratic"
          ? `<line x1="${cx.toFixed(1)}" y1="${axisY - 48}" x2="${cx.toFixed(1)}" y2="${axisY - 8}" stroke="var(--line)" stroke-width="1.2" stroke-dasharray="3 3" />`
          : "";
      return `
        <g class="ineq-pt">
          ${guide}
          <circle cx="${cx.toFixed(1)}" cy="${axisY}" r="6.5" fill="${dotFill}" stroke="var(--emerald)" stroke-width="2.4" />
          <text x="${cx.toFixed(1)}" y="${axisY + 21}" text-anchor="middle" class="ineq-pt-lbl">${esc(pt.label)}</text>
        </g>
      `;
    })
    .join("");

  // Optional sign-flip banner for linear inequalities (step >= 2)
  let flipBannerHtml = "";
  if (visual.kind === "linear" && visual.divisor_label) {
    const flipClass = visual.flipped ? "is-flipped" : "is-kept";
    const arrowTxt = visual.flipped ? "⇄" : "→";
    const flipDesc = visual.flipped
      ? `Dibagi ${esc(visual.divisor_label)} (negatif) — tanda berbalik`
      : `Dibagi ${esc(visual.divisor_label)} (positif) — tanda tetap`;
    flipBannerHtml = `
      <div class="ineq-flip-card ${flipClass}" data-iv-min-step="2">
        <span class="ineq-flip-op">${esc(visual.orig_op_symbol)}</span>
        <span class="ineq-flip-arrow">${arrowTxt}</span>
        <span class="ineq-flip-op is-after">${esc(visual.final_op_symbol)}</span>
        <span class="ineq-flip-desc">${flipDesc}</span>
      </div>
    `;
  }

  const lineMinStep = visual.kind === "linear" ? shadeStep : 1;
  const hintHtml = visual.target_hint
    ? `<div class="ineq-hint" data-iv-min-step="${signStep}">${esc(visual.target_hint)}</div>`
    : "";

  const legendHtml =
    ptCount > 0
      ? `<div class="ineq-legend" data-iv-min-step="${pointStep}">
          <span><i class="ineq-dot-legend is-closed"></i> batas ikut (≤, ≥)</span>
          <span><i class="ineq-dot-legend"></i> batas tidak ikut (&lt;, &gt;)</span>
        </div>`
      : "";

  const actionLabel =
    visual.kind === "linear" ? "↓ Gambar garis bilangan" : "↓ Arsir daerah solusi";

  return `
    <div class="iv-stage ineq-stage" data-iv-stage="inequality" data-iv-merge-step="${shadeStep}" data-iv-step="0">
      ${flipBannerHtml}
      <div class="ineq-line-card" data-iv-min-step="${lineMinStep}">
        <svg xmlns="http://www.w3.org/2000/svg" class="ineq-svg" viewBox="0 0 360 116" width="360" height="116" aria-label="Garis bilangan pertidaksamaan">
          <!-- Base number line axis -->
          <line x1="${xStart + 4}" y1="${axisY}" x2="${xEnd - 4}" y2="${axisY}" stroke="var(--line)" stroke-width="2.4" stroke-linecap="round" />
          <polygon points="${xStart - 2},${axisY} ${xStart + 8},${axisY - 5} ${xStart + 8},${axisY + 5}" fill="var(--line)" />
          <polygon points="${xEnd + 2},${axisY} ${xEnd - 8},${axisY - 5} ${xEnd - 8},${axisY + 5}" fill="var(--line)" />
          <text x="${xStart - 2}" y="${axisY + 20}" text-anchor="start" class="ineq-inf-lbl">−∞</text>
          <text x="${xEnd + 2}" y="${axisY + 20}" text-anchor="end" class="ineq-inf-lbl">+∞</text>

          <!-- Auto-window ruler ticks & labels -->
          <g class="ineq-ruler">${rulerTicksMarkup}</g>

          <!-- Shaded solution intervals -->
          <g data-iv-min-step="${shadeStep}">${shadeMarkup}</g>

          <!-- Sign-test badges (+ / −) & plug-in values -->
          <g data-iv-min-step="${signStep}">${signsMarkup}</g>

          <!-- Critical point dots (on top of shaded line so hollow ○ stays clear!) -->
          <g data-iv-min-step="${pointStep}">${pointsMarkup}</g>
        </svg>
        ${legendHtml}
      </div>
      ${hintHtml}
      <div class="iv-return-action">
        <button class="iv-action-pill" type="button" data-stage-jump="${shadeStep}" title="Tampilkan daerah penyelesaian">
          ${actionLabel}
        </button>
      </div>
      <div class="iv-box iv-box-final" data-iv-min-step="${shadeStep}">
        <span class="iv-box-label">Himpunan solusi</span>
        <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
      </div>
    </div>
  `;
}

/**
 * Renders an animated visual stage for 2×2 determinant, 3×3 Sarrus determinant,
 * and 2×2 Adjoin inverse (with explicit singular `det = 0` failsafe).
 */
export function renderMatrixVisualStage(
  visual: MatrixVisualTrace,
  renderKatex: (latex: string) => string,
): string {
  if (visual.mode === "det2x2") {
    const [[a, b], [c, d]] = visual.cells_latex;
    return `
      <div class="iv-stage mat-stage" data-iv-stage="matrix_det2" data-iv-merge-step="2" data-iv-step="0">
        <div class="mat-visual-center">
          <div class="mat-box-wrap is-2x2">
            <div class="mat-grid mat-grid-2">
              <div class="mat-cell is-main">${renderKatex(a)}</div>
              <div class="mat-cell is-anti">${renderKatex(b)}</div>
              <div class="mat-cell is-anti">${renderKatex(c)}</div>
              <div class="mat-cell is-main">${renderKatex(d)}</div>
            </div>
            <svg class="mat-overlay-svg" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <marker id="mat-arr-pos" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--emerald)" />
                </marker>
                <marker id="mat-arr-neg" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--danger)" />
                </marker>
              </defs>
              <g class="mat-diag-line" data-iv-min-step="0">
                <line x1="36" y1="22" x2="164" y2="98" stroke="var(--emerald)" stroke-width="2.6" stroke-opacity="0.78" marker-end="url(#mat-arr-pos)" />
              </g>
              <g class="mat-diag-line" data-iv-min-step="1">
                <line x1="164" y1="22" x2="36" y2="98" stroke="var(--danger)" stroke-width="2.6" stroke-opacity="0.78" marker-end="url(#mat-arr-neg)" />
              </g>
            </svg>
          </div>
        </div>

        <div class="mat-chips-row" data-iv-min-step="1">
          <div class="iv-term-chip is-pos">
            <span class="mat-chip-lbl">+ Utama</span>
            ${renderKatex(visual.ad_latex)}
          </div>
          <div class="iv-term-chip is-neg">
            <span class="mat-chip-lbl">− Samping</span>
            ${renderKatex(visual.bc_latex)}
          </div>
        </div>

        <div class="iv-return-action">
          <button class="iv-action-pill" type="button" data-stage-jump="2" title="Hitung determinan akhir">
            ↓ Hitung ad − bc
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="2">
          <span class="iv-box-label">Determinan eksak</span>
          <div class="iv-box-math">${renderKatex(`\\det(A) = ${visual.det_latex}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "det3x3_sarrus") {
    const m = visual.cells_latex;
    // Build 3×5 Sarrus grid: cols 0,1,2 are the original matrix; cols 3,4 are faint copies of cols 0,1.
    const cellsHtml = m
      .map((row) => {
        const ext = [row[0], row[1], row[2], row[0], row[1]];
        return ext
          .map(
            (tex, colIdx) =>
              `<div class="mat-cell ${colIdx >= 3 ? "is-helper" : ""}">${renderKatex(tex)}</div>`,
          )
          .join("");
      })
      .join("");

    return `
      <div class="iv-stage mat-stage" data-iv-stage="matrix_sarrus" data-iv-merge-step="3" data-iv-step="0">
        <div class="mat-sarrus-scroll">
          <div class="mat-sarrus-wrap">
            <div class="mat-grid mat-grid-5">${cellsHtml}</div>
            <svg class="mat-overlay-svg" viewBox="0 0 500 180" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <marker id="sar-arr-pos" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--emerald)" />
                </marker>
                <marker id="sar-arr-neg" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                  <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--danger)" />
                </marker>
              </defs>
              <!-- 3 green right-down diagonals (+) -->
              <g data-iv-min-step="1">
                <line class="mat-diag-line" x1="42" y1="24" x2="258" y2="156" stroke="var(--emerald)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-pos)" />
                <line class="mat-diag-line" x1="142" y1="24" x2="358" y2="156" stroke="var(--emerald)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-pos)" />
                <line class="mat-diag-line" x1="242" y1="24" x2="458" y2="156" stroke="var(--emerald)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-pos)" />
              </g>
              <!-- 3 red left-down diagonals (-) -->
              <g data-iv-min-step="2">
                <line class="mat-diag-line" x1="258" y1="24" x2="42" y2="156" stroke="var(--danger)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-neg)" />
                <line class="mat-diag-line" x1="358" y1="24" x2="142" y2="156" stroke="var(--danger)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-neg)" />
                <line class="mat-diag-line" x1="458" y1="24" x2="242" y2="156" stroke="var(--danger)" stroke-width="2.4" stroke-opacity="0.72" marker-end="url(#sar-arr-neg)" />
              </g>
            </svg>
          </div>
        </div>

        <div class="mat-sarrus-legend">
          <span>Kolom 4–5 = salinan kolom 1–2</span>
        </div>

        <div class="mat-chips-row">
          <div class="iv-term-chip is-pos" data-iv-min-step="1">
            <span class="mat-chip-lbl">+ Kanan bawah (S₊)</span>
            ${renderKatex(visual.pos_sum_latex)}
          </div>
          <div class="iv-term-chip is-neg" data-iv-min-step="2">
            <span class="mat-chip-lbl">− Kiri bawah (S₋)</span>
            ${renderKatex(visual.neg_sum_latex)}
          </div>
        </div>

        <div class="iv-return-action">
          <button class="iv-action-pill" type="button" data-stage-jump="3" title="Hitung determinan Sarrus">
            ↓ Hitung S₊ − S₋
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="3">
          <span class="iv-box-label">Determinan eksak (Sarrus)</span>
          <div class="iv-box-math">${renderKatex(`\\det(A) = ${visual.det_latex}`)}</div>
        </div>
      </div>
    `;
  }

  // Inv2x2Adjoin mode (including explicit singular det == 0 failsafe!)
  const [[a, b], [c, d]] = visual.orig_latex;
  const [[ad00, ad01], [ad10, ad11]] = visual.adj_latex;

  if (visual.singular) {
    return `
      <div class="iv-stage mat-stage" data-iv-stage="matrix_inv2_singular" data-iv-merge-step="1" data-iv-step="0">
        <div class="mat-visual-center">
          <div class="mat-box-wrap is-2x2">
            <div class="mat-grid mat-grid-2">
              <div class="mat-cell">${renderKatex(a)}</div>
              <div class="mat-cell">${renderKatex(b)}</div>
              <div class="mat-cell">${renderKatex(c)}</div>
              <div class="mat-cell">${renderKatex(d)}</div>
            </div>
          </div>
        </div>
        <div class="mat-singular-alert" data-iv-min-step="1">
          <strong>Matriks singular (det(A) = 0)</strong>
          <span>Karena determinannya nol, pembagian 1 / det(A) tidak terdefinisi sehingga matriks ini tidak punya invers.</span>
        </div>
      </div>
    `;
  }

  const invCells = visual.inv_latex;
  const invMatrixHtml = invCells
    ? `
      <div class="mat-box-wrap is-2x2 is-final-mat">
        <div class="mat-grid mat-grid-2">
          <div class="mat-cell">${renderKatex(invCells[0][0])}</div>
          <div class="mat-cell">${renderKatex(invCells[0][1])}</div>
          <div class="mat-cell">${renderKatex(invCells[1][0])}</div>
          <div class="mat-cell">${renderKatex(invCells[1][1])}</div>
        </div>
      </div>`
    : "";

  return `
    <div class="iv-stage mat-stage" data-iv-stage="matrix_inv2" data-iv-merge-step="3" data-iv-step="0">
      <div class="iv-tray">
        <div class="iv-chip iv-chip-u" data-iv-min-step="0">
          <span class="iv-chip-tag">det(A)</span>
          <span class="iv-chip-math">${renderKatex(visual.det_latex)}</span>
        </div>
        <div class="iv-chip iv-chip-dx" data-iv-min-step="1">
          <span class="iv-chip-tag">Aturan</span>
          <span class="iv-chip-math">a ⇄ d &nbsp;·&nbsp; b, c balik tanda</span>
        </div>
      </div>

      <div class="mat-adjoin-lane" data-iv-min-step="1">
        <div class="mat-adjoin-col">
          <span class="iv-box-label">Matriks asal</span>
          <div class="mat-box-wrap is-2x2">
            <div class="mat-grid mat-grid-2">
              <div class="mat-cell is-swap">${renderKatex(a)}</div>
              <div class="mat-cell is-flip">${renderKatex(b)}</div>
              <div class="mat-cell is-flip">${renderKatex(c)}</div>
              <div class="mat-cell is-swap">${renderKatex(d)}</div>
            </div>
            <svg class="mat-overlay-svg" viewBox="0 0 200 120" preserveAspectRatio="none" aria-hidden="true">
              <line x1="46" y1="30" x2="154" y2="90" stroke="var(--emerald)" stroke-width="2.2" stroke-dasharray="4 3" />
              <circle cx="100" cy="60" r="11" fill="var(--surface)" stroke="var(--emerald)" stroke-width="1.6" />
              <text x="100" y="64.5" text-anchor="middle" fill="var(--emerald)" font-size="13" font-weight="800">⇄</text>
            </svg>
          </div>
        </div>

        <div class="iv-arrow-h" aria-hidden="true">→</div>

        <div class="mat-adjoin-col">
          <span class="iv-box-label">Adjoin adj(A)</span>
          <div class="mat-box-wrap is-2x2 is-adj-mat">
            <div class="mat-grid mat-grid-2">
              <div class="mat-cell is-swap">${renderKatex(ad00)}</div>
              <div class="mat-cell is-flip">${renderKatex(ad01)}</div>
              <div class="mat-cell is-flip">${renderKatex(ad10)}</div>
              <div class="mat-cell is-swap">${renderKatex(ad11)}</div>
            </div>
          </div>
        </div>
      </div>

      <div class="iv-return-action" data-iv-min-step="2">
        <button class="iv-action-pill" type="button" data-stage-jump="3" title="Bagi tiap elemen adjoin dengan determinan">
          ↓ Bagi semua elemen dengan det(A)
        </button>
      </div>

      <div class="iv-box iv-box-final mat-inv-result" data-iv-min-step="3">
        <span class="iv-box-label">Invers eksak A⁻¹</span>
        <div class="mat-visual-center">${invMatrixHtml}</div>
      </div>
    </div>
  `;
}

/**
 * Renders the animated visual stage for SPLDV (Elimination/Mixed & Substitution),
 * Linear Transposition (Pindah Ruas), and Quadratic Factoring.
 */
export function renderAlgebraVisualStage(
  visual: AlgebraVisualTrace,
  renderKatex: (latex: string) => string,
): string {
  if (visual.mode === "spldv_elimination") {
    const needsScale = visual.mult1_latex !== "1" || visual.mult2_latex !== "1";
    const opName = visual.elim_op === "+" ? "Jumlahkan kedua persamaan" : "Kurangkan kedua persamaan";
    return `
      <div class="iv-stage alg-stage" data-iv-stage="spldv_elimination" data-iv-merge-step="4" data-iv-step="0">
        <div class="alg-eq-stack" data-iv-min-step="0">
          <div class="alg-eq-row">
            <span class="alg-eq-num">(1)</span>
            <div class="alg-eq-math">${renderKatex(visual.eq1_latex)}</div>
            <span class="alg-mult-pill" data-iv-min-step="1">× ${renderKatex(visual.mult1_latex)}</span>
          </div>
          <div class="alg-eq-row">
            <span class="alg-eq-num">(2)</span>
            <div class="alg-eq-math">${renderKatex(visual.eq2_latex)}</div>
            <span class="alg-mult-pill" data-iv-min-step="1">× ${renderKatex(visual.mult2_latex)}</span>
          </div>
        </div>

        <div class="alg-elim-box" data-iv-min-step="1">
          <div class="alg-elim-head">
            <span class="iv-box-label">${needsScale ? "Setelah dikalikan · " : ""}${opName}</span>
            <span class="alg-strike-pill">${esc(visual.cancelled_var)} tercoret!</span>
          </div>
          <div class="alg-elim-calc">
            <div class="alg-elim-lines">
              <div class="alg-elim-line">${renderKatex(visual.scaled_eq1_latex)}</div>
              <div class="alg-elim-line">${renderKatex(visual.scaled_eq2_latex)}</div>
            </div>
            <div class="alg-elim-op" aria-hidden="true">${esc(visual.elim_op)}</div>
          </div>
          <div class="alg-elim-bar"></div>
          <div class="alg-elim-reduced">${renderKatex(visual.reduced_u_latex)}</div>
        </div>

        <div class="alg-mid-row" data-iv-min-step="2">
          <div class="iv-chip iv-chip-u">
            <span class="iv-chip-tag">Nilai ${esc(visual.var_u)}</span>
            <span class="iv-chip-math">${renderKatex(`${visual.var_u} = ${visual.u_val_latex}`)}</span>
          </div>
          <button class="iv-action-pill" type="button" data-stage-jump="4" title="Lanjut cari variabel kedua dan simpulkan">
            ↓ Cari nilai ${esc(visual.var_v)} &amp; simpulkan
          </button>
        </div>

        <div class="iv-box alg-second-box" data-iv-min-step="3">
          <span class="iv-box-label">${esc(visual.second_stage_label)}</span>
          <div class="iv-box-math">${renderKatex(visual.second_stage_eq_latex)}</div>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="4">
          <span class="iv-box-label">Solusi sistem (${esc(visual.var_u)}, ${esc(visual.var_v)})</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "spldv_substitution") {
    return `
      <div class="iv-stage alg-stage" data-iv-stage="spldv_substitution" data-iv-merge-step="5" data-iv-step="0">
        <div class="alg-eq-stack" data-iv-min-step="0">
          <div class="alg-eq-row ${visual.src_eq_num === 1 ? "is-src" : "is-dst"}">
            <span class="alg-eq-num">(1)</span>
            <div class="alg-eq-math">${renderKatex(visual.eq1_latex)}</div>
            <span class="alg-role-tag">${visual.src_eq_num === 1 ? "Ubah" : "Tujuan"}</span>
          </div>
          <div class="alg-eq-row ${visual.src_eq_num === 2 ? "is-src" : "is-dst"}">
            <span class="alg-eq-num">(2)</span>
            <div class="alg-eq-math">${renderKatex(visual.eq2_latex)}</div>
            <span class="alg-role-tag">${visual.src_eq_num === 2 ? "Ubah" : "Tujuan"}</span>
          </div>
        </div>

        <div class="alg-sub-flow" data-iv-min-step="1">
          <div class="iv-chip iv-chip-u alg-isolated-chip">
            <span class="iv-chip-tag">Dari pers. (${visual.src_eq_num})</span>
            <span class="iv-chip-math">${renderKatex(`${visual.var_u} = ${visual.isolated_u_latex}`)}</span>
          </div>
          <div class="alg-drop-arrow" data-iv-min-step="2">
            <span>↓ Masukkan ke pers. (${visual.dst_eq_num})</span>
          </div>
          <div class="iv-box alg-subbed-box" data-iv-min-step="2">
            <span class="iv-box-label">Hasil substitusi ${esc(visual.var_u)}</span>
            <div class="iv-box-math">${renderKatex(visual.substituted_eq_latex)}</div>
          </div>
        </div>

        <div class="iv-box alg-reduced-box" data-iv-min-step="3">
          <span class="iv-box-label">Sederhanakan suku ${esc(visual.var_v)}</span>
          <div class="iv-box-math">${renderKatex(visual.reduced_v_latex)}</div>
        </div>

        <div class="alg-mid-row" data-iv-min-step="4">
          <div class="iv-chip iv-chip-dx">
            <span class="iv-chip-tag">Nilai ${esc(visual.var_v)}</span>
            <span class="iv-chip-math">${renderKatex(`${visual.var_v} = ${visual.v_val_latex}`)}</span>
          </div>
          <button class="iv-action-pill" type="button" data-stage-jump="5" title="Substitusi balik untuk mencari variabel pertama">
            ↓ Masukkan balik cari ${esc(visual.var_u)}
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="5">
          <span class="iv-box-label">Solusi sistem (${esc(visual.var_u)}, ${esc(visual.var_v)})</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "linear_transpose") {
    const preConcludeStep = Math.max(0, visual.conclude_step - 1);
    const moveVarHtml =
      visual.move_var_step !== null &&
      visual.moved_var_from_latex !== null &&
      visual.moved_var_to_latex !== null
        ? `
          <div class="alg-bridge is-left" data-iv-min-step="${visual.move_var_step}">
            <span class="alg-bridge-tag">Pindah variabel ke kiri</span>
            <div class="alg-bridge-track">
              <span class="alg-term-pill is-from">${renderKatex(visual.moved_var_from_latex)}</span>
              <span class="alg-flip-badge">⇄ balik tanda</span>
              <span class="alg-term-pill is-to">${renderKatex(visual.moved_var_to_latex)}</span>
            </div>
          </div>`
        : "";

    const moveConstHtml =
      visual.move_const_step !== null &&
      visual.moved_const_from_latex !== null &&
      visual.moved_const_to_latex !== null
        ? `
          <div class="alg-bridge is-right" data-iv-min-step="${visual.move_const_step}">
            <span class="alg-bridge-tag">Pindah konstanta ke kanan</span>
            <div class="alg-bridge-track">
              <span class="alg-term-pill is-from">${renderKatex(visual.moved_const_from_latex)}</span>
              <span class="alg-flip-badge">⇄ balik tanda</span>
              <span class="alg-term-pill is-to">${renderKatex(visual.moved_const_to_latex)}</span>
            </div>
          </div>`
        : "";

    const combinedHtml =
      visual.combine_step > 0
        ? `
          <div class="iv-box alg-combined-box" data-iv-min-step="${visual.combine_step}">
            <span class="iv-box-label">Setelah suku sejenis digabung</span>
            <div class="iv-box-math">${renderKatex(`${visual.combined_lhs_latex} = ${visual.combined_rhs_latex}`)}</div>
          </div>`
        : "";

    const dropDivHtml =
      visual.needs_div && visual.div_step !== null
        ? `
          <div class="alg-drop-div" data-iv-min-step="${visual.div_step}">
            <span class="iv-box-label">Koefisien turun ke bawah garis pecahan</span>
            <div class="alg-drop-div-row">
              <span class="alg-coeff-chip">${renderKatex(visual.coeff_latex)}</span>
              <span class="alg-drop-dir" aria-hidden="true">↘ bagi</span>
              <div class="alg-frac-preview">${renderKatex(`${visual.variable} = \\frac{${visual.rhs_num_latex}}{${visual.coeff_latex}}`)}</div>
            </div>
          </div>`
        : "";

    return `
      <div class="iv-stage alg-stage" data-iv-stage="linear_transpose" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="alg-balance" data-iv-min-step="0">
          <div class="alg-side">
            <span class="iv-box-label">Ruas kiri</span>
            <div class="alg-side-math">${renderKatex(visual.init_lhs_latex)}</div>
          </div>
          <div class="alg-eq-sign" aria-hidden="true">=</div>
          <div class="alg-side">
            <span class="iv-box-label">Ruas kanan</span>
            <div class="alg-side-math">${renderKatex(visual.init_rhs_latex)}</div>
          </div>
        </div>

        ${moveVarHtml}
        ${moveConstHtml}
        ${combinedHtml}
        ${dropDivHtml}

        <div class="iv-return-action" data-iv-min-step="${preConcludeStep}">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Tampilkan hasil akhir">
            ↓ Hasil akhir
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Solusi eksak</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "kabataku") {
    const prioBuckets: { id: string; tag: string; label: string }[] = [
      { id: "paren", tag: "( )", label: "Kurung" },
      { id: "pow", tag: "aⁿ", label: "Pangkat" },
      { id: "mul_div", tag: "× ÷", label: "Kali / Bagi" },
      { id: "add_sub", tag: "+ −", label: "Tambah / Kurang" },
    ];
    const ribbonHtml = prioBuckets
      .map((b) => {
        const stepsForBucket = visual.frames
          .filter((f) => f.priority === b.id)
          .map((f) => f.step_idx);
        const unused = stepsForBucket.length === 0;
        return `
          <div class="kab-prio-pill ${unused ? "is-unused" : ""}" data-iv-active-steps="${stepsForBucket.join(",")}">
            <span class="kab-prio-sym">${b.tag}</span>
            <span class="kab-prio-lbl">${b.label}</span>
          </div>`;
      })
      .join("");

    const framesHtml = visual.frames
      .map((f, idx) => {
        const isLast = idx === visual.frames.length - 1;
        const nextStep = isLast ? visual.conclude_step : visual.frames[idx + 1].step_idx;
        const nextBtnLabel = isLast ? "↓ Hasil akhir" : "↓ Langkah berikutnya";
        return `
          <div class="kab-frame" data-iv-exact-step="${f.step_idx}">
            <div class="kab-frame-head">
              <span class="kab-step-badge">Langkah ${f.step_idx}</span>
              <span class="kab-op-pill">${esc(f.op_label)}</span>
            </div>
            <div class="kab-expr-box">${renderKatex(f.highlighted_expr_latex)}</div>
            <div class="kab-collapse-bar">
              <span class="kab-focus-pill is-before">${renderKatex(f.focus_before_latex)}</span>
              <span class="kab-collapse-arrow" aria-hidden="true">→</span>
              <span class="kab-focus-pill is-after">${renderKatex(f.focus_after_latex)}</span>
            </div>
            <div class="kab-after-row">
              <span class="iv-box-label">Menjadi</span>
              <div class="kab-after-math">${renderKatex(f.after_expr_latex)}</div>
            </div>
            <div class="iv-return-action">
              <button class="iv-action-pill" type="button" data-stage-jump="${nextStep}">${nextBtnLabel}</button>
            </div>
          </div>`;
      })
      .join("");

    const trailChips = [
      `<span class="kab-trail-chip">${renderKatex(visual.initial_expr_latex)}</span>`,
      ...visual.frames.map(
        (f) =>
          `<span class="kab-trail-arr" aria-hidden="true">→</span><span class="kab-trail-chip">${renderKatex(f.after_expr_latex)}</span>`,
      ),
    ].join("");

    const fracMatch = /^\s*(-?)\\frac\{(\d+)\}\{(\d+)\}\s*$/.exec(visual.final_latex);
    let decimalNoteHtml = "";
    if (fracMatch) {
      const sign = fracMatch[1] === "-" ? -1 : 1;
      const num = Number(fracMatch[2]);
      const den = Number(fracMatch[3]);
      if (Number.isFinite(num) && Number.isFinite(den) && den > 1) {
        const val = (sign * num) / den;
        const formatted = Number.isInteger(val)
          ? String(val)
          : val.toFixed(8).replace(/\.?0+$/, "");
        decimalNoteHtml = `<div class="kab-decimal-note">Bentuk desimal: ≈ ${esc(formatted)}</div>`;
      }
    }

    return `
      <div class="iv-stage kab-stage" data-iv-stage="kabataku" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="kab-ribbon">${ribbonHtml}</div>

        <div class="kab-frame kab-init-frame" data-iv-exact-step="0">
          <div class="kab-frame-head">
            <span class="kab-step-badge">Ekspresi awal</span>
            <span class="kab-op-pill is-muted">Urutan prioritas</span>
          </div>
          <div class="kab-expr-box">${renderKatex(visual.initial_expr_latex)}</div>
          <div class="iv-return-action">
            <button class="iv-action-pill" type="button" data-stage-jump="1">↓ Mulai langkah 1</button>
          </div>
        </div>

        ${framesHtml}

        <div class="kab-trail-wrap" data-iv-exact-step="${visual.conclude_step}">
          <span class="iv-box-label">Alur penyederhanaan</span>
          <div class="kab-trail-flow">${trailChips}</div>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">${visual.is_exact === false ? "Hasil pendekatan" : "Hasil akhir eksak"}</span>
          <div class="iv-box-math">${renderKatex(`${visual.initial_expr_latex} ${visual.is_exact === false ? "\\approx" : "="} ${visual.final_latex}`)}</div>
          ${decimalNoteHtml}
        </div>
      </div>
    `;
  }

  if (visual.mode === "factor_tree") {
    if (visual.is_prime) {
      const pillW = Math.max(52, visual.n_str.length * 10 + 22);
      const cx = 130;
      return `
        <div class="iv-stage ft-stage" data-iv-stage="factor_tree" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
          <div class="ft-svg-wrap">
            <svg xmlns="http://www.w3.org/2000/svg" class="ft-svg" viewBox="0 0 260 88" width="260" height="88" role="img" aria-label="Bilangan prima ${esc(visual.n_str)}">
              <g class="ft-node is-prime">
                <rect x="${(cx - pillW / 2).toFixed(1)}" y="18" width="${pillW}" height="34" rx="17" />
                <text x="${cx}" y="40" text-anchor="middle">${esc(visual.n_str)}</text>
              </g>
              <text class="ft-prime-note" x="${cx}" y="72" text-anchor="middle">Bilangan prima · tidak bisa dipecah</text>
            </svg>
          </div>
          <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
            <span class="iv-box-label">Hasil uji keprimaan</span>
            <div class="iv-box-math">${renderKatex(`${visual.n_str}\\ (\\text{bilangan prima})`)}</div>
          </div>
        </div>
      `;
    }

    const k = visual.splits.length;
    const dx = k <= 5 ? 44 : k <= 8 ? 36 : 30;
    const dy = 54;
    const pillW = (txt: string) => Math.max(36, txt.length * 9 + 16);
    const maxRightDigits = visual.splits.reduce(
      (m, s) => Math.max(m, s.quotient.length),
      visual.n_str.length,
    );
    const x0 = dx + Math.max(30, pillW(visual.splits[0]?.prime_leaf ?? "2") / 2 + 12);
    const y0 = 26;
    const svgW = Math.max(240, Math.ceil(x0 + k * dx + maxRightDigits * 5 + 36));
    const svgH = y0 + k * dy + 32;

    const rootW = pillW(visual.n_str);
    const branchesSvg = visual.splits
      .map((sp, i) => {
        const px = x0 + i * dx;
        const py = y0 + i * dy;
        const lx = px - dx;
        const ly = py + dy;
        const rx = px + dx;
        const ry = py + dy;
        const lw = pillW(sp.prime_leaf);
        const rw = pillW(sp.quotient);
        return `
          <g class="ft-branch" data-iv-min-step="${sp.step_idx}">
            <line class="ft-edge is-prime-edge" x1="${(px - 6).toFixed(1)}" y1="${(py + 15).toFixed(1)}" x2="${(lx + 4).toFixed(1)}" y2="${(ly - 16).toFixed(1)}" />
            <line class="ft-edge ${sp.quotient_is_prime ? "is-prime-edge" : ""}" x1="${(px + 6).toFixed(1)}" y1="${(py + 15).toFixed(1)}" x2="${(rx - 4).toFixed(1)}" y2="${(ry - 16).toFixed(1)}" />
            <g class="ft-node is-prime">
              <rect x="${(lx - lw / 2).toFixed(1)}" y="${(ly - 16).toFixed(1)}" width="${lw}" height="32" rx="16" />
              <text x="${lx.toFixed(1)}" y="${(ly + 5).toFixed(1)}" text-anchor="middle">${esc(sp.prime_leaf)}</text>
            </g>
            <g class="ft-node ${sp.quotient_is_prime ? "is-prime" : "is-comp"}">
              <rect x="${(rx - rw / 2).toFixed(1)}" y="${(ry - 16).toFixed(1)}" width="${rw}" height="32" rx="16" />
              <text x="${rx.toFixed(1)}" y="${(ry + 5).toFixed(1)}" text-anchor="middle">${esc(sp.quotient)}</text>
            </g>
          </g>`;
      })
      .join("");

    const groupChips = visual.factor_groups
      .map(([p, exp]) => {
        const tex = exp === 1 ? p : `${p}^{${exp}}`;
        return `<span class="alg-pq-chip">${renderKatex(tex)}</span>`;
      })
      .join("");

    return `
      <div class="iv-stage ft-stage" data-iv-stage="factor_tree" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="ft-svg-wrap">
          <svg xmlns="http://www.w3.org/2000/svg" class="ft-svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Pohon faktor ${esc(visual.n_str)}">
            <g class="ft-node is-root" data-iv-min-step="0">
              <rect x="${(x0 - rootW / 2).toFixed(1)}" y="${(y0 - 16).toFixed(1)}" width="${rootW}" height="32" rx="16" />
              <text x="${x0.toFixed(1)}" y="${(y0 + 5).toFixed(1)}" text-anchor="middle">${esc(visual.n_str)}</text>
            </g>
            ${branchesSvg}
          </svg>
        </div>

        <div class="ft-legend">
          <span class="ft-dot is-prime"></span>
          <span>Lingkaran hijau = faktor prima</span>
        </div>

        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Kumpulkan semua daun prima">
            ↓ Kumpulkan faktor prima
          </button>
        </div>

        <div class="alg-pq-row" data-iv-min-step="${visual.conclude_step}">
          ${groupChips}
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Faktorisasi prima eksak</span>
          <div class="iv-box-math">${renderKatex(visual.factorization_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "area_model_mul") {
    const nCols = visual.col_parts.length;
    const colHeadHtml = visual.col_parts
      .map((c) => `<div class="am-hdr is-col">${esc(c)}</div>`)
      .join("");
    const gridRowsHtml = visual.row_parts
      .map((r, ri) => {
        const rowCells = (visual.cells[ri] ?? [])
          .map(([exprLbl, prodStr], ci) => {
            const tone =
              ri === 0 && ci === 0
                ? "is-main"
                : ri === visual.row_parts.length - 1 && ci === nCols - 1
                  ? "is-corner"
                  : "is-cross";
            return `
              <div class="am-cell ${tone}">
                <span class="am-cell-expr">${esc(exprLbl)}</span>
                <strong class="am-cell-prod" data-iv-min-step="1">${esc(prodStr)}</strong>
              </div>`;
          })
          .join("");
        return `<div class="am-hdr is-row">${esc(r)}</div>${rowCells}`;
      })
      .join("");

    const sumStripHtml = visual.sum_terms
      .map((t, idx) => `${idx > 0 ? '<span class="am-plus">+</span>' : ""}<span class="am-sum-chip">${esc(t)}</span>`)
      .join("");

    return `
      <div class="iv-stage am-stage" data-iv-stage="area_model_mul" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="am-grid" style="--am-cols:${nCols}" data-iv-min-step="0">
          <div class="am-corner-op" aria-hidden="true">×</div>
          ${colHeadHtml}
          ${gridRowsHtml}
        </div>

        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Jumlahkan seluruh luas kotak">
            ↓ Jumlahkan semua kotak
          </button>
        </div>

        <div class="am-sum-row" data-iv-min-step="${visual.conclude_step}">
          ${sumStripHtml}
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Total luas (hasil perkalian)</span>
          <div class="iv-box-math">${renderKatex(`${visual.a_str} \\times ${visual.b_str} = ${visual.total_str}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "completing_square_area") {
    const v = visual.variable;
    const signStr = visual.half_p_negative ? "-" : "+";
    const sideWingTex = `${signStr}${visual.half_p_abs_latex}`;
    const wingAreaTex = `${signStr}${visual.half_p_abs_latex === "1" ? "" : visual.half_p_abs_latex}${v}`;

    const boardHtml = visual.has_wings
      ? `
        <div class="csq-grid">
          <div class="csq-spacer"></div>
          <div class="csq-dim">${renderKatex(v)}</div>
          <div class="csq-dim is-wing">${renderKatex(sideWingTex)}</div>

          <div class="csq-dim">${renderKatex(v)}</div>
          <div class="csq-tile is-x2">${renderKatex(`${v}^2`)}</div>
          <div class="csq-tile is-wing">${renderKatex(wingAreaTex)}</div>

          <div class="csq-dim is-wing">${renderKatex(sideWingTex)}</div>
          <div class="csq-tile is-wing">${renderKatex(wingAreaTex)}</div>
          <div class="csq-corner-slot">
            <div class="csq-tile is-missing" data-iv-exact-step="0">
              <span>?</span>
              <small>sudut hilang</small>
            </div>
            <div class="csq-tile is-filled" data-iv-min-step="1">
              <span>${renderKatex(`+${visual.corner_sq_latex}`)}</span>
              <small>lengkapi!</small>
            </div>
          </div>
        </div>`
      : `
        <div class="csq-pure-wrap">
          <div class="csq-dim">${renderKatex(v)}</div>
          <div class="csq-pure-row">
            <div class="csq-dim">${renderKatex(v)}</div>
            <div class="csq-tile is-x2 is-pure">${renderKatex(`${v}^2`)}</div>
          </div>
        </div>`;

    const conclusionHtml = visual.no_real_roots
      ? `
        <div class="mat-singular-alert" data-iv-min-step="${visual.conclude_step}">
          <strong>Ruas kanan negatif (${renderKatex(visual.rhs_sq_latex)})</strong>
          <span>Luas persegi bilangan real tidak bisa negatif, jadi tidak ada akar real.</span>
        </div>`
      : `
        <div class="iv-box csq-sqrt-box" data-iv-min-step="2">
          <span class="iv-box-label">Panjang sisi persegi (tarik akar)</span>
          <div class="iv-box-math">${renderKatex(
            `${visual.has_wings ? `${v} ${signStr} ${visual.half_p_abs_latex}` : v} = \\pm ${visual.sqrt_rhs_latex ?? "0"}`,
          )}</div>
        </div>
        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Selesaikan akar dari kuadrat sempurna">
            ↓ Selesaikan akar eksak
          </button>
        </div>
        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Akar eksak</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>`;

    return `
      <div class="iv-stage csq-stage" data-iv-stage="completing_square_area" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="csq-arena">
          ${boardHtml}
          <div class="csq-eq-panel">
            <div class="csq-eq-card" data-iv-exact-step="0">
              <span class="iv-box-label">Luas awal</span>
              <div class="csq-eq-math">${renderKatex(`${visual.init_lhs_latex} = ${visual.neg_c_over_a_latex}`)}</div>
            </div>
            <div class="csq-eq-card is-complete" data-iv-min-step="1">
              <span class="iv-box-label">Persegi utuh (+ ${renderKatex(visual.corner_sq_latex)})</span>
              <div class="csq-eq-math">${renderKatex(`${visual.binom_latex} = ${visual.rhs_sq_latex}`)}</div>
            </div>
          </div>
        </div>

        ${conclusionHtml}
      </div>
    `;
  }

  if (visual.mode === "quadratic_abc") {
    const discCls =
      visual.disc_sign > 0 ? "is-pos" : visual.disc_sign === 0 ? "is-zero" : "is-neg";
    const discMsg =
      visual.disc_sign > 0
        ? "D > 0 · 2 akar real berbeda"
        : visual.disc_sign === 0
          ? "D = 0 · 1 akar kembar (menyinggung)"
          : "D < 0 · tidak memotong sumbu-X";

    // Mini parabola SVG showing geometric meaning of D & sign of a
    const axisY = 50;
    let paraPath = "";
    let rootDots = "";
    if (visual.a_positive) {
      if (visual.disc_sign > 0) {
        paraPath = "M 32 10 Q 90 120 148 10";
        rootDots = `<circle class="abc-root-dot is-pos" cx="55" cy="${axisY}" r="4" /><circle class="abc-root-dot is-pos" cx="125" cy="${axisY}" r="4" />`;
      } else if (visual.disc_sign === 0) {
        paraPath = "M 34 10 Q 90 90 146 10";
        rootDots = `<circle class="abc-root-dot is-zero" cx="90" cy="${axisY}" r="4.2" />`;
      } else {
        paraPath = "M 36 8 Q 90 62 144 8";
      }
    } else if (visual.disc_sign > 0) {
      paraPath = "M 32 88 Q 90 -22 148 88";
      rootDots = `<circle class="abc-root-dot is-pos" cx="55" cy="${axisY}" r="4" /><circle class="abc-root-dot is-pos" cx="125" cy="${axisY}" r="4" />`;
    } else if (visual.disc_sign === 0) {
      paraPath = "M 34 88 Q 90 10 146 88";
      rootDots = `<circle class="abc-root-dot is-zero" cx="90" cy="${axisY}" r="4.2" />`;
    } else {
      paraPath = "M 36 90 Q 90 36 144 90";
    }

    return `
      <div class="iv-stage abc-stage" data-iv-stage="quadratic_abc" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="alg-abc-tray" data-iv-min-step="0">
          <span class="alg-abc-pill">${renderKatex(`a = ${visual.a_latex}`)}</span>
          <span class="alg-abc-pill">${renderKatex(`b = ${visual.b_latex}`)}</span>
          <span class="alg-abc-pill">${renderKatex(`c = ${visual.c_latex}`)}</span>
        </div>

        <div class="abc-disc-panel" data-iv-min-step="1">
          <div class="abc-disc-info">
            <span class="iv-box-label">Diskriminan (D = b² − 4ac)</span>
            <div class="abc-disc-val">${renderKatex(`D = ${visual.disc_latex}`)}</div>
            <span class="abc-disc-badge ${discCls}">${discMsg}</span>
          </div>
          <svg xmlns="http://www.w3.org/2000/svg" class="abc-mini-svg" viewBox="0 0 180 96" width="180" height="96" role="img" aria-label="Sketsa parabola diskriminan">
            <line class="rm-axis" x1="12" y1="${axisY}" x2="168" y2="${axisY}" />
            <path class="rm-curve" d="${paraPath}" />
            ${rootDots}
          </svg>
        </div>

        ${
          visual.disc_sign >= 0
            ? `
          <div class="iv-box abc-formula-box" data-iv-min-step="2">
            <span class="iv-box-label">Substitusi ke rumus ABC</span>
            <div class="iv-box-math">${renderKatex(visual.formula_sub_latex)}</div>
          </div>
          <div class="iv-return-action" data-iv-min-step="1">
            <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Hitung hasil akar kuadratik">
              ↓ Hitung akar eksak
            </button>
          </div>`
            : ""
        }

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Solusi persamaan kuadrat</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "linear_balance") {
    const actionsHtml = visual.actions
      .map(
        (act) => `
        <div class="bal-op-card" data-iv-min-step="${act.step_idx}">
          <div class="bal-op-head">
            <span class="bal-op-pill">${renderKatex(act.op_latex)}</span>
            <span class="bal-op-mid">sama di kedua sisi</span>
            <span class="bal-op-pill">${renderKatex(act.op_latex)}</span>
          </div>
          <div class="bal-beam">
            <div class="bal-pan">${renderKatex(act.left_after_latex)}</div>
            <div class="bal-eq">=</div>
            <div class="bal-pan">${renderKatex(act.right_after_latex)}</div>
          </div>
        </div>`,
      )
      .join("");

    return `
      <div class="iv-stage bal-stage" data-iv-stage="linear_balance" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="bal-scale-wrap" data-iv-min-step="0">
          <div class="bal-beam">
            <div class="bal-pan">
              <span class="iv-box-label">Piringan kiri</span>
              <div class="alg-side-math">${renderKatex(visual.init_lhs_latex)}</div>
            </div>
            <div class="bal-eq">=</div>
            <div class="bal-pan">
              <span class="iv-box-label">Piringan kanan</span>
              <div class="alg-side-math">${renderKatex(visual.init_rhs_latex)}</div>
            </div>
          </div>
          <div class="bal-fulcrum" aria-hidden="true">▲</div>
        </div>

        ${actionsHtml}

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Lihat hasil akhir seimbang">
            ↓ Hasil akhir
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Kedua ruas tetap setara</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "fraction_gcd") {
    const renderFracBar = (num: number, den: number, tone: string) => {
      const cells = Array.from({ length: den }, (_, i) => {
        const filled = i < num;
        return `<span class="fgcd-seg ${filled ? `is-filled ${tone}` : ""}"></span>`;
      }).join("");
      return `<div class="fgcd-bar" style="--fgcd-den:${den}">${cells}</div>`;
    };

    const barsHtml =
      visual.orig_bar_parts && visual.red_bar_parts
        ? `
          <div class="fgcd-bars-card" data-iv-min-step="2">
            <span class="iv-box-label">Pecahan senilai (panjang arsiran sama persis)</span>
            <div class="fgcd-bar-row">
              <span class="fgcd-bar-lbl">${esc(visual.orig_num)}/${esc(visual.orig_den)}</span>
              ${renderFracBar(visual.orig_bar_parts[0], visual.orig_bar_parts[1], "is-orig")}
            </div>
            <div class="fgcd-bar-row">
              <span class="fgcd-bar-lbl">${esc(visual.red_num)}/${esc(visual.red_den)}</span>
              ${renderFracBar(visual.red_bar_parts[0], visual.red_bar_parts[1], "is-red")}
            </div>
          </div>`
        : "";

    return `
      <div class="iv-stage fgcd-stage" data-iv-stage="fraction_gcd" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="fgcd-flow">
          <div class="fgcd-card" data-iv-min-step="0">
            <span class="iv-box-label">Pecahan awal</span>
            <div class="fgcd-math">${renderKatex(`\\frac{${visual.orig_num}}{${visual.orig_den}}`)}</div>
          </div>

          <div class="fgcd-mid" data-iv-min-step="1">
            <span class="fgcd-badge">FPB = ${esc(visual.gcd_str)}</span>
            <div class="fgcd-div-box">${renderKatex(`\\frac{${visual.orig_num} \\div ${visual.gcd_str}}{${visual.orig_den} \\div ${visual.gcd_str}}`)}</div>
          </div>

          <div class="fgcd-card is-done" data-iv-min-step="2">
            <span class="iv-box-label">Sederhana</span>
            <div class="fgcd-math">${renderKatex(visual.result_latex)}</div>
          </div>
        </div>

        ${barsHtml}

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Sederhanakan dengan FPB">
            ↓ Bagi dengan FPB (${esc(visual.gcd_str)})
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Bentuk paling sederhana</span>
          <div class="iv-box-math">${renderKatex(`\\frac{${visual.orig_num}}{${visual.orig_den}} = ${visual.result_latex}`)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "cramer_columns") {
    const n = visual.vars.length;
    const renderDetGrid = (cells: string[][], hlCol: number | null) => {
      const flat = cells
        .flatMap((row) =>
          row.map(
            (cell, ci) =>
              `<div class="cr-cell ${hlCol === ci ? "is-hl-col" : ""}">${renderKatex(cell)}</div>`,
          ),
        )
        .join("");
      return `<div class="cr-det-box" style="--cr-n:${n}">${flat}</div>`;
    };

    const rhsHtml = visual.rhs_col
      .map((v) => `<div class="cr-cell is-hl-col">${renderKatex(v)}</div>`)
      .join("");

    if (visual.singular) {
      return `
        <div class="iv-stage cr-stage" data-iv-stage="cramer_columns" data-iv-merge-step="1" data-iv-step="0">
          <div class="cr-top-row" data-iv-min-step="0">
            <div class="cr-mat-col">
              <span class="iv-box-label">Matriks koefisien D</span>
              ${renderDetGrid(visual.coeff_cells, null)}
            </div>
            <div class="cr-mat-col">
              <span class="iv-box-label">Kolom b</span>
              <div class="cr-rhs-box">${rhsHtml}</div>
            </div>
          </div>
          <div class="mat-singular-alert" data-iv-min-step="1">
            <strong>Determinan D = 0</strong>
            <span>Aturan Cramer tidak dapat membagi dengan nol — sistem tidak memiliki solusi tunggal.</span>
          </div>
        </div>
      `;
    }

    const framesHtml = visual.var_frames
      .map(
        (vf) => `
        <div class="cr-var-card" data-iv-min-step="${vf.det_step_idx}">
          <div class="cr-var-head">
            <span class="iv-box-label">Ganti kolom ${esc(vf.var)} dengan b</span>
            <span class="cr-dk-pill">${renderKatex(`D_{${vf.var}} = ${vf.dk_latex}`)}</span>
          </div>
          <div class="cr-var-body">
            ${renderDetGrid(vf.replaced_cells, vf.col_idx)}
            <div class="cr-ratio" data-iv-min-step="${vf.val_step_idx}">
              ${renderKatex(`${vf.var} = \\frac{${vf.dk_latex}}{${visual.d_latex}} = ${vf.val_latex}`)}
            </div>
          </div>
        </div>`,
      )
      .join("");

    return `
      <div class="iv-stage cr-stage" data-iv-stage="cramer_columns" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="cr-top-row" data-iv-min-step="0">
          <div class="cr-mat-col">
            <span class="iv-box-label">Determinan utama</span>
            ${renderDetGrid(visual.coeff_cells, null)}
            <span class="cr-d-pill">${renderKatex(`D = ${visual.d_latex}`)}</span>
          </div>
          <div class="cr-mat-col">
            <span class="iv-box-label">Kolom b (pengganti)</span>
            <div class="cr-rhs-box">${rhsHtml}</div>
          </div>
        </div>

        <div class="cr-frames-list">${framesHtml}</div>

        <div class="iv-return-action" data-iv-min-step="0">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Hitung semua variabel dengan Aturan Cramer">
            ↓ Hitung semua variabel
          </button>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Solusi Aturan Cramer</span>
          <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "obe_pivot") {
    const framesHtml = visual.frames
      .map((fr, fIdx) => {
        const nCols = fr.cells[0]?.length ?? 1;
        const isLast = fIdx === visual.frames.length - 1;
        const nextStep = isLast ? visual.conclude_step : visual.frames[fIdx + 1].step_idx;
        const colHeadHtml =
          visual.is_augmented && visual.vars.length === nCols - 1
            ? `<div class="obe-col-heads" style="--obe-cols:${nCols}">
                ${visual.vars.map((v) => `<span>${esc(v)}</span>`).join("")}
                <span class="is-aug-col">b</span>
              </div>`
            : "";

        const rowsHtml = fr.cells
          .map((row, ri) => {
            const isActiveRow = fr.active_row === ri;
            const isSwapRow = fr.swap_row === ri;
            const cellsHtml = row
              .map((cell, ci) => {
                const isPivot = fr.pivot_cell !== null && fr.pivot_cell[0] === ri && fr.pivot_cell[1] === ci;
                const isAugDiv = visual.is_augmented && ci === nCols - 1;
                const isRrefLead = isLast && cell === "1" && ci === ri && (!visual.is_augmented || ci < nCols - 1);
                return `<div class="obe-cell ${isPivot ? "is-pivot" : ""} ${isRrefLead ? "is-rref-one" : ""} ${isAugDiv ? "is-aug-col" : ""}">${renderKatex(cell)}</div>`;
              })
              .join("");
            return `
              <div class="obe-row ${isActiveRow ? "is-active-row" : ""} ${isSwapRow ? "is-swap-row" : ""}" style="--obe-cols:${nCols}">
                <span class="obe-rtag">B${ri + 1}</span>
                ${cellsHtml}
              </div>`;
          })
          .join("");

        return `
          <div class="obe-frame" data-iv-exact-step="${fr.step_idx}">
            <div class="obe-frame-head">
              <span class="kab-step-badge">${esc(fr.op_label)}</span>
              <span class="obe-op-pill">${renderKatex(fr.op_latex)}</span>
            </div>
            <div class="obe-mat-wrap">
              ${colHeadHtml}
              <div class="obe-rows">${rowsHtml}</div>
            </div>
            ${
              !isLast
                ? `<div class="iv-return-action">
                    <button class="iv-action-pill" type="button" data-stage-jump="${nextStep}">↓ Langkah OBE berikut</button>
                  </div>`
                : ""
            }
          </div>`;
      })
      .join("");

    return `
      <div class="iv-stage obe-stage" data-iv-stage="obe_pivot" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        ${framesHtml}

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="st-swatch is-min"></i>Sel pivot</span>
          <span class="rm-leg-item"><i class="nr-swatch is-vert"></i>Baris diproses</span>
          <span class="rm-leg-item"><i class="st-swatch is-max"></i>Pivot 1 (RREF)</span>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">${visual.is_augmented ? "Solusi akhir (RREF)" : "Bentuk RREF akhir"}</span>
          <div class="iv-box-math">${renderKatex(visual.summary_latex)}</div>
        </div>
      </div>
    `;
  }

  if (visual.mode === "euclid_ladder") {
    const rungsHtml = visual.rungs
      .map((rg, idx) => {
        const indent = Math.min(idx * 10, 44);
        return `
          <div class="euc-rung ${rg.is_zero_rem ? "is-done-rung" : ""}" style="--euc-indent:${indent}px" data-iv-min-step="${rg.step_idx}">
            <span class="euc-divd">${esc(rg.dividend)}</span>
            <span class="euc-eq">=</span>
            <span class="euc-q">${esc(rg.quotient)} ×</span>
            <span class="euc-divs ${rg.is_zero_rem ? "is-gcd" : ""}">${esc(rg.divisor)}</span>
            <span class="euc-plus">+</span>
            <span class="euc-rem ${rg.is_zero_rem ? "is-zero" : ""}">${esc(rg.remainder)}</span>
          </div>`;
      })
      .join("");

    return `
      <div class="iv-stage euc-stage" data-iv-stage="euclid_ladder" data-iv-merge-step="${visual.conclude_step}" data-iv-step="0">
        <div class="iv-tray" data-iv-min-step="0">
          <div class="iv-chip iv-chip-u">
            <span class="iv-chip-tag">a</span>
            <span class="iv-chip-math">${esc(visual.a_str)}</span>
          </div>
          <div class="iv-chip iv-chip-dx">
            <span class="iv-chip-tag">b</span>
            <span class="iv-chip-math">${esc(visual.b_str)}</span>
          </div>
        </div>

        <div class="euc-ladder">
          ${rungsHtml}
        </div>

        <div class="iv-return-action" data-iv-min-step="1">
          <button class="iv-action-pill" type="button" data-stage-jump="${visual.conclude_step}" title="Substitusi balik untuk identitas Bézout">
            ↑ Substitusi balik Bézout
          </button>
        </div>

        <div class="alg-pq-row" data-iv-min-step="${visual.conclude_step}">
          <span class="alg-pq-chip">${renderKatex(`\\text{FPB} = ${visual.gcd_str}`)}</span>
          <span class="alg-abc-pill">${renderKatex(`x = ${visual.x_str}`)}</span>
          <span class="alg-abc-pill">${renderKatex(`y = ${visual.y_str}`)}</span>
        </div>

        <div class="iv-box iv-box-final" data-iv-min-step="${visual.conclude_step}">
          <span class="iv-box-label">Identitas Bézout (ax + by = FPB)</span>
          <div class="iv-box-math">${renderKatex(visual.bezout_latex)}</div>
        </div>
      </div>
    `;
  }

  // QuadraticFactor mode
  const fmtSignedParen = (tex: string) => (tex.startsWith("-") ? `(${tex})` : tex);
  const rootsChips = visual.double_root
    ? `
      <div class="iv-chip iv-chip-u">
        <span class="iv-chip-tag">Akar kembar</span>
        <span class="iv-chip-math">${renderKatex(`${visual.variable} = ${visual.root1_latex}`)}</span>
      </div>`
    : `
      <div class="iv-chip iv-chip-u">
        <span class="iv-chip-tag">Akar 1</span>
        <span class="iv-chip-math">${renderKatex(`${visual.variable}_1 = ${visual.root1_latex}`)}</span>
      </div>
      <div class="iv-chip iv-chip-dx">
        <span class="iv-chip-tag">Akar 2</span>
        <span class="iv-chip-math">${renderKatex(`${visual.variable}_2 = ${visual.root2_latex}`)}</span>
      </div>`;

  return `
    <div class="iv-stage alg-stage" data-iv-stage="quadratic_factor" data-iv-merge-step="3" data-iv-step="0">
      <div class="alg-abc-tray" data-iv-min-step="0">
        <span class="alg-abc-pill">${renderKatex(`a = ${visual.a_latex}`)}</span>
        <span class="alg-abc-pill">${renderKatex(`b = ${visual.b_latex}`)}</span>
        <span class="alg-abc-pill">${renderKatex(`c = ${visual.c_latex}`)}</span>
      </div>

      <div class="alg-puzzle-wrap" data-iv-min-step="1">
        <div class="alg-puzzle-grid">
          <div class="alg-puzzle-card">
            <span class="iv-box-label">Jumlah (p + q = b)</span>
            <div class="alg-puzzle-math">${renderKatex(`${fmtSignedParen(visual.p_latex)} + ${fmtSignedParen(visual.q_latex)} = ${visual.b_latex}`)}</div>
          </div>
          <div class="alg-puzzle-card">
            <span class="iv-box-label">Hasil kali (p × q = a·c)</span>
            <div class="alg-puzzle-math">${renderKatex(`${fmtSignedParen(visual.p_latex)} \\times ${fmtSignedParen(visual.q_latex)} = ${visual.ac_latex}`)}</div>
          </div>
        </div>
        <div class="alg-pq-row">
          <span class="alg-pq-chip">${renderKatex(`p = ${visual.p_latex}`)}</span>
          <span class="alg-pq-chip">${renderKatex(`q = ${visual.q_latex}`)}</span>
        </div>
      </div>

      <div class="iv-box alg-factored-box" data-iv-min-step="2">
        <span class="iv-box-label">Bentuk faktor linear</span>
        <div class="iv-box-math">${renderKatex(`${visual.factored_lhs_latex} = 0`)}</div>
      </div>

      <div class="iv-return-action" data-iv-min-step="2">
        <button class="iv-action-pill" type="button" data-stage-jump="3" title="Setarakan tiap faktor dengan nol">
          ↓ Cari akar
        </button>
      </div>

      <div class="iv-tray alg-roots-tray" data-iv-min-step="3">
        ${rootsChips}
      </div>

      <div class="iv-box iv-box-final" data-iv-min-step="3">
        <span class="iv-box-label">Himpunan akar eksak</span>
        <div class="iv-box-math">${renderKatex(visual.solution_latex)}</div>
      </div>
    </div>
  `;
}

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

// ============================================================================
// Advanced Linear Algebra Visuals: Eigen, LU, SVD, Gram-Schmidt
// ============================================================================

function parseNumericMatrixFromExpr(expr: string): number[][] | null {
  const clean = expr
    .replace(/\\left|\\right/g, "")
    .replace(/\\begin\{[a-zA-Z]*matrix\}/g, "")
    .replace(/\\end\{[a-zA-Z]*matrix\}/g, "")
    .trim();

  // Case 1: LaTeX rows separated by `\\` and columns by `&`
  if (clean.includes("&")) {
    const rawRows = clean.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
    const rows: number[][] = [];
    for (const r of rawRows) {
      const cells = r.split("&").map((c) => evalSimpleNum(c));
      if (cells.some((v) => v === null)) return null;
      rows.push(cells as number[]);
    }
    if (rows.length >= 2 && rows.every((r) => r.length === rows[0].length)) return rows;
  }

  // Case 2: Bracket syntax `[[a, b], [c, d]]`
  const inner = clean.match(/\[\s*\[(.+)\]\s*\]/);
  if (inner) {
    const rawRows = inner[1].split(/\]\s*,\s*\[/);
    const rows: number[][] = [];
    for (const r of rawRows) {
      const cells = r.split(",").map((c) => evalSimpleNum(c));
      if (cells.some((v) => v === null)) return null;
      rows.push(cells as number[]);
    }
    if (rows.length >= 2 && rows.every((r) => r.length === rows[0].length)) return rows;
  }
  return null;
}

function evalSimpleNum(raw: string): number | null {
  const s = raw.trim().replace(/\{|\}/g, "");
  const frac = s.match(/^(-?\d+(?:\.\d+)?)\s*\/\s*(-?\d+(?:\.\d+)?)$/);
  if (frac) {
    const a = Number(frac[1]);
    const b = Number(frac[2]);
    return b !== 0 && Number.isFinite(a / b) ? a / b : null;
  }
  const v = Number(s);
  return Number.isFinite(v) ? v : null;
}

function fmtCell(v: number): string {
  const r = Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(2));
  return String(r);
}

function renderMatrixGridHtml(mat: number[][], label: string, tone: "a" | "l" | "u"): string {
  const cols = mat[0]?.length ?? 2;
  const cells = mat
    .flatMap((row, ri) =>
      row.map((v, ci) => {
        const isDiag = ri === ci;
        const isLower = ri > ci;
        const isUpper = ri < ci;
        const cls =
          tone === "l"
            ? isDiag
              ? "lu-c-diag"
              : isLower
                ? "lu-c-active-l"
                : "lu-c-zero"
            : tone === "u"
              ? isDiag
                ? "lu-c-pivot"
                : isUpper
                  ? "lu-c-active-u"
                  : "lu-c-zero"
              : "";
        return `<span class="lu-cell ${cls}">${esc(fmtCell(v))}</span>`;
      }),
    )
    .join("");
  return `
    <div class="lu-mat-card tone-${tone}">
      <span class="lu-mat-lbl">${esc(label)}</span>
      <div class="lu-mat-grid" style="grid-template-columns:repeat(${cols}, minmax(28px, 1fr))">${cells}</div>
    </div>
  `;
}

function renderEigen2x2Svg(A: number[][]): string {
  const a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1];
  const tr = a + d;
  const det = a * d - b * c;
  const disc = tr * tr - 4 * det;

  // Sample transformed unit circle A * [cos t, sin t]
  const circlePts: [number, number][] = [];
  const imgPts: [number, number][] = [];
  let maxCoord = 1.4;
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const x = Math.cos(t);
    const y = Math.sin(t);
    circlePts.push([x, y]);
    const ix = a * x + b * y;
    const iy = c * x + d * y;
    imgPts.push([ix, iy]);
    maxCoord = Math.max(maxCoord, Math.abs(ix), Math.abs(iy));
  }
  const lim = Math.min(12, Math.max(2, maxCoord * 1.18));
  const W = 360;
  const H = 216;
  const cx = W / 2;
  const cy = H / 2;
  const sc = Math.min((W - 44) / (lim * 2), (H - 36) / (lim * 2));
  const px = (x: number) => cx + x * sc;
  const py = (y: number) => cy - y * sc;
  const toPath = (pts: [number, number][]) =>
    pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${px(x).toFixed(1)},${py(y).toFixed(1)}`).join(" ") + " Z";

  let eigenHtml = "";
  let badge = "";
  if (disc >= -1e-9) {
    const sd = Math.sqrt(Math.max(0, disc));
    const lambdas = [0.5 * (tr + sd), 0.5 * (tr - sd)];
    const colors = ["#0284c7", "#f59e0b"];
    const uniqueL = Math.abs(lambdas[0] - lambdas[1]) < 1e-6 ? [lambdas[0]] : lambdas;
    badge = uniqueL.map((l, i) => `λ${i + 1} = ${fmtCell(l)}`).join("  ·  ");

    uniqueL.forEach((lam, idx) => {
      // Nullspace of (A - lam*I): [a - lam, b; c, d - lam]
      let vx = 1;
      let vy = 0;
      if (Math.hypot(a - lam, b) >= Math.hypot(c, d - lam) && Math.hypot(a - lam, b) > 1e-8) {
        vx = -b;
        vy = a - lam;
      } else if (Math.hypot(c, d - lam) > 1e-8) {
        vx = d - lam;
        vy = -c;
      } else {
        vx = idx === 0 ? 1 : 0;
        vy = idx === 0 ? 0 : 1;
      }
      const norm = Math.hypot(vx, vy) || 1;
      vx /= norm;
      vy /= norm;
      const col = colors[idx % 2];
      const avx = vx * lam;
      const avy = vy * lam;
      // Eigenline + unit eigenvector + scaled image Av = λv
      eigenHtml += `
        <line x1="${px(-vx * lim).toFixed(1)}" y1="${py(-vy * lim).toFixed(1)}"
              x2="${px(vx * lim).toFixed(1)}" y2="${py(vy * lim).toFixed(1)}"
              stroke="${col}" stroke-width="1" stroke-dasharray="3 3" opacity="0.45"/>
        <line x1="${cx}" y1="${cy}" x2="${px(avx).toFixed(1)}" y2="${py(avy).toFixed(1)}"
              stroke="${col}" stroke-width="2.6" marker-end="url(#la-arr-${idx})"/>
        <circle cx="${px(vx).toFixed(1)}" cy="${py(vy).toFixed(1)}" r="3.2" fill="${col}" stroke="#fff" stroke-width="1.2"/>
        <text x="${(px(avx) + (avx >= 0 ? 7 : -7)).toFixed(1)}" y="${(py(avy) - 5).toFixed(1)}"
              text-anchor="${avx >= 0 ? "start" : "end"}" font-size="10" font-weight="700" fill="${col}">Av${idx + 1} (${fmtCell(lam)}v)</text>
      `;
    });
  } else {
    const re = tr * 0.5;
    const im = Math.sqrt(-disc) * 0.5;
    const mag = Math.hypot(re, im);
    const deg = (Math.atan2(im, re) * 180) / Math.PI;
    badge = `Eigen kompleks: ${fmtCell(re)} ± ${fmtCell(im)}i (rotasi ${fmtCell(deg)}°, skala ${fmtCell(mag)}×)`;
    eigenHtml = `
      <path d="M ${(cx + sc * 0.7).toFixed(1)} ${cy} A ${(sc * 0.7).toFixed(1)} ${(sc * 0.7).toFixed(1)} 0 0 0 ${cx} ${(cy - sc * 0.7).toFixed(1)}"
            fill="none" stroke="#a855f7" stroke-width="2.2" marker-end="url(#la-arr-0)"/>
    `;
  }

  return `
    <div class="la-vis-box">
      <div class="la-vis-head">
        <span>Transformasi Geometri A·S¹ &amp; Arah Vektor Eigen</span>
        <span class="la-vis-badge">${esc(badge)}</span>
      </div>
      <svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <defs>
          <marker id="la-arr-0" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0284c7"/></marker>
          <marker id="la-arr-1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#f59e0b"/></marker>
        </defs>
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <line x1="18" y1="${cy}" x2="${W - 18}" y2="${cy}" stroke="var(--line-strong)" stroke-width="1"/>
        <line x1="${cx}" y1="14" x2="${cx}" y2="${H - 14}" stroke="var(--line-strong)" stroke-width="1"/>
        <path d="${toPath(circlePts)}" fill="none" stroke="var(--ink-muted)" stroke-width="1.3" stroke-dasharray="4 3"/>
        <path d="${toPath(imgPts)}" fill="rgba(16, 185, 129, 0.14)" stroke="#10b981" stroke-width="2"/>
        ${eigenHtml}
        <text x="12" y="${H - 9}" font-size="9" fill="var(--ink-muted)">Putus-putus: lingkaran satuan S¹ · Hijau: bayangan A·S¹</text>
      </svg>
    </div>
  `;
}

function renderLuVisualHtml(A: number[][]): string {
  const n = A.length;
  if (n !== A[0].length || n > 4) return "";
  const U = A.map((r) => [...r]);
  const L: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 1 : 0)),
  );
  // Simple Doolittle LU (fall back gracefully if zero pivot)
  for (let k = 0; k < n; k++) {
    if (Math.abs(U[k][k]) < 1e-10) return "";
    for (let i = k + 1; i < n; i++) {
      const m = U[i][k] / U[k][k];
      L[i][k] = m;
      for (let j = k; j < n; j++) {
        U[i][j] -= m * U[k][j];
      }
    }
  }
  return `
    <div class="la-vis-box">
      <div class="la-vis-head">
        <span>Pemecahan Blok Segitiga A = L · U</span>
        <span class="la-vis-badge">Biru: pengali L · Hijau: pivot U</span>
      </div>
      <div class="lu-blocks-row">
        ${renderMatrixGridHtml(A, "A", "a")}
        <span class="dim-op-chip">=</span>
        ${renderMatrixGridHtml(L, "L (bawah)", "l")}
        <span class="dim-op-chip">×</span>
        ${renderMatrixGridHtml(U, "U (atas)", "u")}
      </div>
    </div>
  `;
}

function renderSvd2x2Visual(A: number[][]): string {
  const a = A[0][0], b = A[0][1], c = A[1][0], d = A[1][1];
  // Eigenvalues of A^T A = [a^2+c^2, ab+cd; ab+cd, b^2+d^2]
  const m11 = a * a + c * c;
  const m12 = a * b + c * d;
  const m22 = b * b + d * d;
  const tr = m11 + m22;
  const det = Math.max(0, m11 * m22 - m12 * m12);
  const disc = Math.sqrt(Math.max(0, tr * tr - 4 * det));
  const s1 = Math.sqrt(Math.max(0, 0.5 * (tr + disc)));
  const s2 = Math.sqrt(Math.max(0, 0.5 * (tr - disc)));
  const rank = (s1 > 1e-8 ? 1 : 0) + (s2 > 1e-8 ? 1 : 0);
  const cond = s2 > 1e-8 ? fmtCell(s1 / s2) : "∞";
  const maxS = Math.max(s1, 1);

  // Ellipse A*S^1
  const pts: [number, number][] = [];
  let maxC = 1.3;
  for (let i = 0; i <= 72; i++) {
    const t = (i / 72) * Math.PI * 2;
    const ix = a * Math.cos(t) + b * Math.sin(t);
    const iy = c * Math.cos(t) + d * Math.sin(t);
    pts.push([ix, iy]);
    maxC = Math.max(maxC, Math.abs(ix), Math.abs(iy));
  }
  const lim = Math.max(2, maxC * 1.15);
  const W = 360;
  const H = 170;
  const sc1 = 44;
  const sc2 = Math.min(54 / lim, 46);
  const c1x = 68, cy = 84;
  const c2x = 180;
  const c3x = 290;
  const ellPath =
    pts.map(([x, y], i) => `${i === 0 ? "M" : "L"}${(c3x + x * sc2).toFixed(1)},${(cy - y * sc2).toFixed(1)}`).join(" ") + " Z";
  const rx = Math.max(6, (s1 / maxS) * 44);
  const ry = Math.max(4, (s2 / maxS) * 44);

  return `
    <div class="la-vis-box">
      <div class="la-vis-head">
        <span>Geometri SVD: A = U · Σ · Vᵀ</span>
        <span class="la-vis-badge">rank = ${rank} · κ = ${esc(cond)}</span>
      </div>
      <svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <!-- Stage 1: Unit circle -->
        <circle cx="${c1x}" cy="${cy}" r="${sc1 * 0.78}" fill="rgba(2,132,199,0.12)" stroke="#0284c7" stroke-width="1.8"/>
        <text x="${c1x}" y="${H - 14}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0284c7">1. Lingkaran S¹</text>
        <text x="124" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-muted)">→ Σ →</text>
        <!-- Stage 2: Stretched axis-aligned ellipse -->
        <ellipse cx="${c2x}" cy="${cy}" rx="${rx.toFixed(1)}" ry="${ry.toFixed(1)}" fill="rgba(245,158,11,0.15)" stroke="#d97706" stroke-width="1.8"/>
        <text x="${c2x}" y="${(cy - ry - 5).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#d97706">σ₁=${fmtCell(s1)}, σ₂=${fmtCell(s2)}</text>
        <text x="${c2x}" y="${H - 14}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#d97706">2. Regangan Σ</text>
        <text x="235" y="${cy + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="var(--ink-muted)">→ U →</text>
        <!-- Stage 3: Rotated ellipse A*S^1 -->
        <path d="${ellPath}" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="2"/>
        <text x="${c3x}" y="${H - 14}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#059669">3. Hasil A·S¹</text>
      </svg>
    </div>
  `;
}

function renderGramSchmidt2x2Svg(A: number[][]): string {
  // Columns of A: a1 = (A[0][0], A[1][0]), a2 = (A[0][1], A[1][1])
  const a1x = A[0][0], a1y = A[1][0];
  const a2x = A[0][1], a2y = A[1][1];
  const n1 = Math.hypot(a1x, a1y);
  if (n1 < 1e-9) return "";
  const e1x = a1x / n1, e1y = a1y / n1;
  const dot = a2x * e1x + a2y * e1y;
  const pxProj = dot * e1x, pyProj = dot * e1y;
  const u2x = a2x - pxProj, u2y = a2y - pyProj;
  const n2 = Math.hypot(u2x, u2y);
  const e2x = n2 > 1e-9 ? u2x / n2 : -e1y;
  const e2y = n2 > 1e-9 ? u2y / n2 : e1x;

  const lim = Math.max(2, Math.abs(a1x), Math.abs(a1y), Math.abs(a2x), Math.abs(a2y), 1.5) * 1.25;
  const W = 360;
  const H = 216;
  const cx = W / 2;
  const cy = H / 2;
  const sc = Math.min((W - 44) / (lim * 2), (H - 36) / (lim * 2));
  const px = (x: number) => cx + x * sc;
  const py = (y: number) => cy - y * sc;

  return `
    <div class="la-vis-box">
      <div class="la-vis-head">
        <span>Ortonormalisasi Gram-Schmidt (90° pada lingkaran satuan)</span>
        <span class="la-vis-badge">e₁ ⊥ e₂ · ‖e₁‖ = ‖e₂‖ = 1</span>
      </div>
      <svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <defs>
          <marker id="gs-arr-a" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5.5" markerHeight="5.5" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#f59e0b"/></marker>
          <marker id="gs-arr-1" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#0284c7"/></marker>
          <marker id="gs-arr-2" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M 0 1.5 L 8.5 5 L 0 8.5 z" fill="#10b981"/></marker>
        </defs>
        <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
        <line x1="18" y1="${cy}" x2="${W - 18}" y2="${cy}" stroke="var(--line-strong)" stroke-width="1"/>
        <line x1="${cx}" y1="14" x2="${cx}" y2="${H - 14}" stroke="var(--line-strong)" stroke-width="1"/>
        <circle cx="${cx}" cy="${cy}" r="${sc.toFixed(1)}" fill="none" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="3 3"/>
        <!-- Original columns a1, a2 -->
        <line x1="${cx}" y1="${cy}" x2="${px(a1x).toFixed(1)}" y2="${py(a1y).toFixed(1)}" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#gs-arr-a)"/>
        <line x1="${cx}" y1="${cy}" x2="${px(a2x).toFixed(1)}" y2="${py(a2y).toFixed(1)}" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 3" marker-end="url(#gs-arr-a)"/>
        <!-- Orthogonal projection drop line -->
        <line x1="${px(a2x).toFixed(1)}" y1="${py(a2y).toFixed(1)}" x2="${px(pxProj).toFixed(1)}" y2="${py(pyProj).toFixed(1)}" stroke="#ec4899" stroke-width="1.5" stroke-dasharray="3 3"/>
        <!-- Orthonormal basis e1, e2 -->
        <line x1="${cx}" y1="${cy}" x2="${px(e1x).toFixed(1)}" y2="${py(e1y).toFixed(1)}" stroke="#0284c7" stroke-width="2.8" marker-end="url(#gs-arr-1)"/>
        <line x1="${cx}" y1="${cy}" x2="${px(e2x).toFixed(1)}" y2="${py(e2y).toFixed(1)}" stroke="#10b981" stroke-width="2.8" marker-end="url(#gs-arr-2)"/>
        <text x="${(px(e1x) + 7).toFixed(1)}" y="${(py(e1y) - 4).toFixed(1)}" font-size="10.5" font-weight="700" fill="#0284c7">e₁</text>
        <text x="${(px(e2x) + 7).toFixed(1)}" y="${(py(e2y) - 4).toFixed(1)}" font-size="10.5" font-weight="700" fill="#059669">e₂</text>
        <text x="${(px(a2x) + 6).toFixed(1)}" y="${(py(a2y) + 12).toFixed(1)}" font-size="9.5" font-weight="700" fill="#d97706">a₂</text>
        <text x="12" y="${H - 9}" font-size="9" fill="var(--ink-muted)">Kuning: vektor awal a₁,a₂ · Pink: proyeksi · Biru/Hijau: basis ortonormal e₁,e₂</text>
      </svg>
    </div>
  `;
}

export function renderAdvancedLinalgVisual(methodId: string, expr: string): string {
  const mat = parseNumericMatrixFromExpr(expr);
  if (!mat) return "";
  if (methodId === "mat_eigen" && mat.length === 2 && mat[0].length === 2) {
    return renderEigen2x2Svg(mat);
  }
  if (methodId === "mat_lu" && mat.length === mat[0].length) {
    return renderLuVisualHtml(mat);
  }
  if (methodId === "mat_svd" && mat.length === 2 && mat[0].length === 2) {
    return renderSvd2x2Visual(mat);
  }
  if (methodId === "mat_gram_schmidt" && mat.length === 2 && mat[0].length === 2) {
    return renderGramSchmidt2x2Svg(mat);
  }
  return "";
}

// ============================================================================
// Student-t Distribution Curve SVG for Interactive t-Test Widget
// ============================================================================

/** Accurate two-tailed Student-t critical value for alpha in {0.10, 0.05, 0.01}. */
export function studentTCrit(df: number, alpha: number): number {
  const v = Math.max(1, df);
  // Exact standard normal z_{1 - alpha/2}
  const z = alpha <= 0.011 ? 2.5758293 : alpha <= 0.055 ? 1.959964 : 1.6448536;
  if (v === 1) {
    return alpha <= 0.011 ? 63.657 : alpha <= 0.055 ? 12.706 : 6.314;
  }
  if (v === 2) {
    return alpha <= 0.011 ? 9.925 : alpha <= 0.055 ? 4.303 : 2.92;
  }
  // Cornish-Fisher expansion (accurate to < 0.005 for df >= 3)
  const g1 = (z * z * z + z) / (4 * v);
  const g2 = (5 * Math.pow(z, 5) + 16 * z * z * z + 3 * z) / (96 * v * v);
  const g3 = (3 * Math.pow(z, 7) + 19 * Math.pow(z, 5) + 17 * z * z * z - 15 * z) / (384 * v * v * v);
  return z + g1 + g2 + g3;
}

export function renderTDistSvg(res: TTestResult, alpha: number): string {
  const W = 360;
  const H = 200;
  const padL = 20;
  const padR = 20;
  const padT = 26;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const baseY = padT + plotH;

  const df = Math.max(1, res.df);
  const tCrit = studentTCrit(df, alpha);
  const tStat = Number.isFinite(res.t_stat) ? res.t_stat : 0;
  const xMax = Math.min(12, Math.max(4, Math.ceil(Math.max(Math.abs(tStat), Math.min(tCrit, 6)) + 1.2)));
  const xMin = -xMax;

  const pdfUnnorm = (t: number) => Math.pow(1 + (t * t) / df, -0.5 * (df + 1));
  const peak = pdfUnnorm(0);
  const sx = (t: number) => padL + ((t - xMin) / (xMax - xMin)) * plotW;
  const sy = (t: number) => baseY - (pdfUnnorm(t) / peak) * (plotH - 8);

  const buildAreaPath = (lo: number, hi: number): string => {
    const a = Math.max(xMin, lo);
    const b = Math.min(xMax, hi);
    if (b <= a) return "";
    const steps = 40;
    let d = `M ${sx(a).toFixed(1)} ${baseY.toFixed(1)}`;
    for (let i = 0; i <= steps; i++) {
      const t = a + ((b - a) * i) / steps;
      d += ` L ${sx(t).toFixed(1)} ${sy(t).toFixed(1)}`;
    }
    d += ` L ${sx(b).toFixed(1)} ${baseY.toFixed(1)} Z`;
    return d;
  };

  let curvePath = "";
  for (let i = 0; i <= 96; i++) {
    const t = xMin + ((xMax - xMin) * i) / 96;
    curvePath += `${i === 0 ? "M" : "L"} ${sx(t).toFixed(1)} ${sy(t).toFixed(1)} `;
  }

  const leftReject = buildAreaPath(xMin, -tCrit);
  const rightReject = buildAreaPath(tCrit, xMax);
  const acceptZone = buildAreaPath(-tCrit, tCrit);

  const clampedT = Math.max(xMin + 0.15, Math.min(xMax - 0.15, tStat));
  const tX = sx(clampedT);
  const tY = sy(clampedT);
  const reject = res.p_value_two_tailed < alpha;
  const decisionColor = reject ? "#ef4444" : "#10b981";
  const decisionText = reject ? `Tolak H₀ (p < ${alpha})` : `Gagal tolak H₀ (p ≥ ${alpha})`;

  return `
    <svg xmlns="http://www.w3.org/2000/svg" class="plane2d-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="2" y="2" width="${W - 4}" height="${H - 4}" rx="10" fill="var(--paper)" stroke="var(--line)"/>
      <text x="12" y="18" font-size="10" font-weight="700" fill="var(--ink-indigo)">Kurva Distribusi-t (df = ${df})</text>
      <text x="${W - 12}" y="18" text-anchor="end" font-size="10" font-weight="700" fill="${decisionColor}">${esc(decisionText)}</text>

      ${acceptZone ? `<path d="${acceptZone}" fill="rgba(16, 185, 129, 0.13)"/>` : ""}
      ${leftReject ? `<path d="${leftReject}" fill="rgba(239, 68, 68, 0.28)"/>` : ""}
      ${rightReject ? `<path d="${rightReject}" fill="rgba(239, 68, 68, 0.28)"/>` : ""}

      <line x1="${padL}" y1="${baseY}" x2="${W - padR}" y2="${baseY}" stroke="var(--line-strong)" stroke-width="1.2"/>
      <line x1="${sx(0).toFixed(1)}" y1="${padT}" x2="${sx(0).toFixed(1)}" y2="${baseY}" stroke="var(--line)" stroke-width="1" stroke-dasharray="3 3"/>

      ${
        tCrit < xMax
          ? `
        <line x1="${sx(-tCrit).toFixed(1)}" y1="${padT + 8}" x2="${sx(-tCrit).toFixed(1)}" y2="${baseY}" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="4 3"/>
        <line x1="${sx(tCrit).toFixed(1)}" y1="${padT + 8}" x2="${sx(tCrit).toFixed(1)}" y2="${baseY}" stroke="#ef4444" stroke-width="1.3" stroke-dasharray="4 3"/>
        <text x="${sx(-tCrit).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#ef4444">−${tCrit.toFixed(2)}</text>
        <text x="${sx(tCrit).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9" font-weight="700" fill="#ef4444">+${tCrit.toFixed(2)}</text>
      `
          : ""
      }

      <path d="${curvePath}" fill="none" stroke="var(--ink-indigo)" stroke-width="2.2"/>

      <line x1="${tX.toFixed(1)}" y1="${(padT + 4).toFixed(1)}" x2="${tX.toFixed(1)}" y2="${baseY}" stroke="#0284c7" stroke-width="2.2"/>
      <circle cx="${tX.toFixed(1)}" cy="${tY.toFixed(1)}" r="4.5" fill="#0284c7" stroke="#ffffff" stroke-width="1.5"/>
      <text x="${tX.toFixed(1)}" y="${(baseY + 25).toFixed(1)}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#0284c7">t = ${tStat.toFixed(2)}</text>
      <text x="${sx(0).toFixed(1)}" y="${(baseY + 13).toFixed(1)}" text-anchor="middle" font-size="9" fill="var(--ink-muted)">0</text>
    </svg>
  `;
}

export interface RadixVisualTraceView {
  kind: string;
  bit_width: number;
  dec_str: string;
  bin_grouped: string;
  oct_str: string;
  hex_str: string;
  division_rows: {
    dividend: string;
    divisor: number;
    quotient: string;
    remainder: number;
    remainder_digit: string;
  }[];
  power_weights: { weight: number; bit: number }[];
  nibbles: { bits: string; hex_digit: string }[];
  bit_rows: { label: string; bits: string; is_carry: boolean; is_result: boolean }[];
  summary_note: string;
}

/**
 * Renders a crisp high-contrast visual breakdown for Binary, Octal, Hexadecimal,
 * Two's Complement, Bitwise, and Modulo calculation step cards.
 */
export function renderRadixVisualStage(visual: RadixVisualTraceView): string {
  const esc = (s: string) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const baseGrid = `
    <div class="radix-base-grid">
      <div class="radix-base-pill"><span>DEC 10</span><strong>${esc(visual.dec_str)}</strong></div>
      <div class="radix-base-pill"><span>BIN 2</span><strong>${esc(visual.bin_grouped)}</strong></div>
      <div class="radix-base-pill"><span>OCT 8</span><strong>${esc(visual.oct_str)}</strong></div>
      <div class="radix-base-pill"><span>HEX 16</span><strong>${esc(visual.hex_str)}</strong></div>
    </div>
  `;

  const divSection =
    visual.division_rows.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Tabel Pembagian Bersusun (÷ ${visual.division_rows[0].divisor})</div>
          <table class="radix-div-table">
            <thead><tr><th>Bagi</th><th>Hasil</th><th>Sisa (↑)</th></tr></thead>
            <tbody>
              ${visual.division_rows
                .map(
                  (r) => `
                  <tr>
                    <td>${esc(r.dividend)} ÷ ${r.divisor}</td>
                    <td>${esc(r.quotient)}</td>
                    <td><span class="radix-rem-pill${r.remainder > 0 ? " is-on" : ""}">${esc(r.remainder_digit)}</span></td>
                  </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      : "";

  const bitAlignSection =
    visual.bit_rows.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Tabel Kolom ${visual.bit_width}-Bit Sejajar</div>
          <div class="radix-bit-table">
            ${visual.bit_rows
              .map(
                (row) => `
                <div class="radix-bit-row${row.is_result ? " is-result" : ""}${row.is_carry ? " is-carry" : ""}">
                  <span class="radix-bit-lbl">${esc(row.label)}</span>
                  <div class="radix-bit-cells">
                    ${row.bits
                      .split("")
                      .map(
                        (ch) =>
                          `<span class="radix-bit-cell${ch === "1" ? " is-1" : ""}">${row.is_carry && ch === "0" ? "·" : ch}</span>`,
                      )
                      .join("")}
                  </div>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const powSection =
    visual.power_weights.length > 0 && visual.power_weights.length <= 16
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Pita Bobot Pangkat Dua (${visual.bit_width}-Bit)</div>
          <div class="radix-pow-grid" style="grid-template-columns:repeat(${Math.min(8, visual.power_weights.length)},1fr)">
            ${visual.power_weights
              .slice(-8)
              .map(
                (pw) => `
                <div class="radix-pow-cell${pw.bit === 1 ? " is-on" : ""}">
                  <span class="w">${pw.weight}</span>
                  <span class="b">${pw.bit}</span>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const nibbleSection =
    visual.nibbles.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Pengelompokan 4-Bit (Nibble) → Heksadesimal</div>
          <div class="radix-nibble-grid">
            ${visual.nibbles
              .map(
                (n) =>
                  `<div class="radix-nibble-pill"><span>${esc(n.bits)}₂</span><strong>→ ${esc(n.hex_digit)}</strong></div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  return `
    <div class="radix-visual-stage">
      ${baseGrid}
      ${bitAlignSection}
      ${divSection}
      ${powSection}
      ${nibbleSection}
      ${visual.summary_note ? `<div class="radix-summary-note">${esc(visual.summary_note)}</div>` : ""}
    </div>
  `;
}


export type HumanVisualTraceView =
  | {
      kind: "horner";
      var: string;
      k_str: string;
      dividend_latex: string;
      divisor_latex: string;
      coeffs: string[];
      products: string[];
      results: string[];
      quotient_latex: string;
      remainder_str: string;
    }
  | {
      kind: "pascal";
      n: number;
      u_latex: string;
      v_latex: string;
      is_minus: boolean;
      rows: string[][];
      terms: { coeff: string; u_pow: number; v_pow: number; term_latex: string }[];
      expanded_latex: string;
    }
  | {
      kind: "abs_distance";
      var: string;
      op: string;
      center_str: string;
      center_f64: number;
      radius_str: string;
      radius_f64: number;
      left_str: string;
      left_f64: number;
      right_str: string;
      right_f64: number;
      region_mode: string;
      closed: boolean;
      solution_latex: string;
      solution_display: string;
    }
  | {
      kind: "sequence_gauss";
      seq_kind: "arithmetic" | "geometric";
      first_str: string;
      step_str: string;
      n: number;
      terms: string[];
      un_str: string;
      sn_str: string;
      pair_sum_str: string | null;
      gauss_pairs: [string, string][];
      inf_sum_str: string | null;
    }
  | {
      kind: "truth_table";
      vars: string[];
      headers: string[];
      rows: boolean[][];
      classification: string;
      true_count: number;
      total_rows: number;
    }
  | {
      kind: "ratio_scale";
      mode: string;
      label_a1: string;
      label_b1: string;
      label_a2: string;
      label_b2: string;
      val_a1: string;
      val_b1: string;
      val_a2: string;
      val_b2: string;
      result_value: string;
      result_unit: string;
      formula_latex: string;
      ratio_check_str: string;
    }
  | {
      kind: "clock_angle";
      hour_24: number;
      hour_12: number;
      minute: number;
      time_label: string;
      hour_angle_str: string;
      hour_angle_f64: number;
      minute_angle_str: string;
      minute_angle_f64: number;
      raw_diff_str: string;
      smallest_angle_str: string;
      smallest_angle_f64: number;
      reflex_angle_str: string;
      reflex_angle_f64: number;
    }
  | {
      kind: "lattice_mul";
      negative: boolean;
      top_digits: number[];
      right_digits: number[];
      grid: { tens: number; ones: number }[][];
      diag_raw_sums: number[];
      diag_carries_in: number[];
      diag_digits_out: number[];
      final_product: string;
    }
  | {
      kind: "pie_chart";
      total_str: string;
      total_f64: number;
      slices: {
        label: string;
        value_str: string;
        value_f64: number;
        fraction_str: string;
        percent_str: string;
        percent_f64: number;
        angle_deg_str: string;
        angle_deg_f64: number;
        start_deg: number;
        end_deg: number;
      }[];
    }
  | {
      kind: "venn_diagram";
      set_count: number;
      label_a: string;
      label_b: string;
      label_c: string | null;
      has_universe: boolean;
      elements_a: string[];
      elements_b: string[];
      elements_c: string[];
      only_a: string[];
      only_b: string[];
      only_c: string[];
      ab_only: string[];
      ac_only: string[];
      bc_only: string[];
      abc_all: string[];
      outside: string[];
      union_all: string[];
      inter_ab: string[];
      diff_ab: string[];
      diff_ba: string[];
      sym_diff_ab: string[];
      inclusion_exclusion_note: string;
    }
  | {
      kind: "geo_transform";
      transform_kind: string;
      rule_label: string;
      ax_str: string;
      ay_str: string;
      ax_f64: number;
      ay_f64: number;
      bx_str: string;
      by_str: string;
      bx_f64: number;
      by_f64: number;
      center_x: number;
      center_y: number;
      param_label: string;
      mirror_axis: string | null;
      mirror_const: number | null;
      angle_deg: number | null;
      scale_k: number | null;
    }
  | {
      kind: "circle_similarity";
      mode: string;
      primary_label: string;
      primary_value: string;
      secondary_label: string;
      secondary_value: string;
      extra_label: string;
      extra_value: string;
      central_deg: number | null;
      inscribed_deg: number | null;
      opposite_deg: number | null;
      side_a1: number | null;
      side_a2: number | null;
      side_b1: number | null;
      side_b2: number | null;
      scale_str: string | null;
      area_ratio_str: string | null;
    }
  | {
      kind: "linear_prog";
      maximize: boolean;
      objective_label: string;
      lines: { label: string; a: number; b: number; c: number; is_le: boolean }[];
      polygon: [number, number][];
      corners: {
        x_str: string;
        y_str: string;
        x_f64: number;
        y_f64: number;
        z_str: string;
        z_f64: number;
        is_optimal: boolean;
      }[];
      opt_x_str: string;
      opt_y_str: string;
      opt_z_str: string;
    }
  | {
      kind: "func_comp_inv";
      mode: string;
      f_latex: string;
      g_latex: string;
      primary_title: string;
      primary_latex: string;
      secondary_title: string;
      secondary_latex: string;
      sample_x: number;
      sample_mid: number | null;
      sample_out: number | null;
      f_samples: [number, number][];
      inv_samples: [number, number][];
    }
  | {
      kind: "complex_argand";
      expr_label: string;
      re_str: string;
      im_str: string;
      re_f64: number;
      im_f64: number;
      rect_str: string;
      conj_str: string;
      mod_sq_str: string;
      modulus_str: string;
      modulus_f64: number;
      arg_deg_str: string;
      arg_deg_f64: number;
      polar_str: string;
      euler_str: string;
    }
  | {
      kind: "prob_bayes_binom";
      mode: string;
      main_label: string;
      main_value: string;
      secondary_label: string;
      secondary_value: string;
      extra_label: string;
      extra_value: string;
      bars: { k: number; prob_f64: number; prob_str: string; is_target: boolean }[];
      bayes_probs: number[];
      bayes_labels: string[];
    };

/**
 * Renders the 5 human-friendly calculation visualizers:
 * Horner synthetic table, Pascal's Triangle SVG, Absolute-Value distance number line SVG,
 * Gauss pairing rainbow arcs SVG, and Color-coded Propositional Logic Truth Table.
 */
export function renderHumanVisualStage(
  visual: HumanVisualTraceView,
  renderKatex?: (latex: string) => string,
): string {
  const esc = (s: string) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const tex = (s: string) => (renderKatex ? renderKatex(s) : `<code>${esc(s)}</code>`);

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

  // 6. Perbandingan Senilai, Berbalik Nilai & Skala Peta (SD)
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

  // 10. Himpunan & Diagram Venn (2 atau 3 lingkaran SMP)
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

  // 13. Program Linear 2 Variabel (DHP Arsiran & Titik Pojok Optimum)
  if (visual.kind === "linear_prog") {
    const W = 320;
    const H = 240;
    const padL = 36;
    const padB = 30;
    const padT = 22;
    const padR = 24;
    const maxX = Math.max(4, ...visual.corners.map((c) => c.x_f64)) * 1.2;
    const maxY = Math.max(4, ...visual.corners.map((c) => c.y_f64)) * 1.2;
    const mapX = (x: number) => padL + (x / maxX) * (W - padL - padR);
    const mapY = (y: number) => H - padB - (y / maxY) * (H - padT - padB);

    const polyPts = visual.polygon
      .map(([x, y]) => `${mapX(x).toFixed(1)},${mapY(y).toFixed(1)}`)
      .join(" ");

    let linesSvg = "";
    const lineCols = ["#0ea5e9", "#8b5cf6", "#f59e0b", "#ec4899"];
    visual.lines.forEach((ln, idx) => {
      const col = lineCols[idx % lineCols.length];
      let p1: [number, number] | null = null;
      let p2: [number, number] | null = null;
      if (Math.abs(ln.b) > 1e-9 && Math.abs(ln.a) > 1e-9) {
        const yAt0 = ln.c / ln.b;
        const xAt0 = ln.c / ln.a;
        p1 = [0, Math.min(maxY, Math.max(0, yAt0))];
        p2 = [Math.min(maxX, Math.max(0, xAt0)), 0];
      } else if (Math.abs(ln.a) > 1e-9) {
        const x0 = ln.c / ln.a;
        p1 = [x0, 0];
        p2 = [x0, maxY];
      } else if (Math.abs(ln.b) > 1e-9) {
        const y0 = ln.c / ln.b;
        p1 = [0, y0];
        p2 = [maxX, y0];
      }
      if (p1 && p2) {
        linesSvg += `<line x1="${mapX(p1[0]).toFixed(1)}" y1="${mapY(p1[1]).toFixed(1)}" x2="${mapX(p2[0]).toFixed(1)}" y2="${mapY(p2[1]).toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
      }
    });

    const dotsSvg = visual.corners
      .map((c) => {
        const px = mapX(c.x_f64);
        const py = mapY(c.y_f64);
        const col = c.is_optimal ? "#10b981" : "#0ea5e9";
        return `
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${c.is_optimal ? "6" : "4.2"}" fill="${col}" stroke="var(--paper)" stroke-width="1.5"/>
          <text x="${(px + 7).toFixed(1)}" y="${(py - 5).toFixed(1)}" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="${col}">(${esc(c.x_str)},${esc(c.y_str)})</text>
        `;
      })
      .join("");

    const lpSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--svg-axis)" stroke-width="1.5"/>
      <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${H - padB}" stroke="var(--svg-axis)" stroke-width="1.5"/>
      <text x="${W - padR + 8}" y="${H - padB + 4}" font-size="10.5" font-weight="700" fill="var(--ink-muted)">x</text>
      <text x="${padL - 4}" y="${padT - 6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-muted)">y</text>
      ${polyPts ? `<polygon points="${polyPts}" fill="rgba(16,185,129,0.20)" stroke="#10b981" stroke-width="1.8"/>` : ""}
      ${linesSvg}
      ${dotsSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>${esc(visual.objective_label)}</span>
          <span>Optimum: <strong>Z = ${esc(visual.opt_z_str)}</strong> di (${esc(visual.opt_x_str)}, ${esc(visual.opt_y_str)})</span>
        </div>
        <div class="human-svg-wrap">${lpSvg}</div>
        <div class="horner-table-wrap">
          <table class="truth-table">
            <thead>
              <tr><th>Titik Pojok</th><th>Nilai Z</th><th class="is-final">Status</th></tr>
            </thead>
            <tbody>
              ${visual.corners
                .map(
                  (c) => `
                  <tr>
                    <td>(${esc(c.x_str)}, ${esc(c.y_str)})</td>
                    <td><strong>${esc(c.z_str)}</strong></td>
                    <td class="is-final"><span class="truth-pill ${c.is_optimal ? "is-true" : "is-false"}">${c.is_optimal ? (visual.maximize ? "Maksimum" : "Minimum") : "Layak"}</span></td>
                  </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  // 14. Fungsi Komposisi & Fungsi Invers (SMA)
  if (visual.kind === "func_comp_inv") {
    if (visual.mode === "komposisi") {
      const W = 410;
      const H = 128;
      const sx = visual.sample_x;
      const sm = visual.sample_mid !== null ? Number(visual.sample_mid.toFixed(2)) : "?";
      const so = visual.sample_out !== null ? Number(visual.sample_out.toFixed(2)) : "?";
      const compSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
        <rect x="16" y="34" width="66" height="52" rx="10" fill="var(--surface)" stroke="var(--line-strong)"/>
        <text x="49" y="54" text-anchor="middle" font-size="10" fill="var(--ink-muted)">Masukan</text>
        <text x="49" y="74" text-anchor="middle" font-size="13" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">x = ${sx}</text>

        <line x1="82" y1="60" x2="112" y2="60" stroke="#0ea5e9" stroke-width="2"/>
        <rect x="112" y="28" width="96" height="64" rx="10" fill="rgba(14,165,233,0.14)" stroke="#0ea5e9" stroke-width="1.6"/>
        <text x="160" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="#0ea5e9">Mesin g(x)</text>
        <text x="160" y="72" text-anchor="middle" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">u = ${sm}</text>

        <line x1="208" y1="60" x2="238" y2="60" stroke="#8b5cf6" stroke-width="2"/>
        <rect x="238" y="28" width="96" height="64" rx="10" fill="rgba(139,92,246,0.14)" stroke="#8b5cf6" stroke-width="1.6"/>
        <text x="286" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="#8b5cf6">Mesin f(u)</text>
        <text x="286" y="72" text-anchor="middle" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">y = ${so}</text>

        <line x1="334" y1="60" x2="352" y2="60" stroke="#10b981" stroke-width="2"/>
        <circle cx="374" cy="60" r="22" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>
        <text x="374" y="64" text-anchor="middle" font-size="11.5" font-weight="900" font-family="var(--font-mono)" fill="#10b981">${so}</text>
      </svg>`;

      return `
        <div class="human-visual-stage">
          <div class="human-svg-wrap">${compSvg}</div>
          <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
            <div class="radix-base-pill"><span>${esc(visual.primary_title)}</span><strong>${tex(visual.primary_latex)}</strong></div>
            <div class="radix-base-pill"><span>${esc(visual.secondary_title)}</span><strong>${tex(visual.secondary_latex)}</strong></div>
          </div>
        </div>
      `;
    }

    // Inverse function y = x reflection plot
    const S = 240;
    const pad = 24;
    const B = 6;
    const mapX = (x: number) => pad + ((x + B) / (2 * B)) * (S - 2 * pad);
    const mapY = (y: number) => S - pad - ((y + B) / (2 * B)) * (S - 2 * pad);
    const buildPath = (pts: [number, number][]) => {
      let d = "";
      let prev: [number, number] | null = null;
      for (const [x, y] of pts) {
        if (Math.abs(x) > B || Math.abs(y) > B) {
          prev = null;
          continue;
        }
        if (!prev || Math.abs(y - prev[1]) > 3.5) {
          d += `M ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)} `;
        } else {
          d += `L ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)} `;
        }
        prev = [x, y];
      }
      return d.trim();
    };
    const fPath = buildPath(visual.f_samples);
    const iPath = buildPath(visual.inv_samples);
    const invSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${pad}" y1="${mapY(0).toFixed(1)}" x2="${S - pad}" y2="${mapY(0).toFixed(1)}" stroke="var(--svg-axis)" stroke-width="1.2"/>
      <line x1="${mapX(0).toFixed(1)}" y1="${pad}" x2="${mapX(0).toFixed(1)}" y2="${S - pad}" stroke="var(--svg-axis)" stroke-width="1.2"/>
      <line x1="${mapX(-B).toFixed(1)}" y1="${mapY(-B).toFixed(1)}" x2="${mapX(B).toFixed(1)}" y2="${mapY(B).toFixed(1)}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4 3"/>
      ${fPath ? `<path d="${fPath}" fill="none" stroke="#0ea5e9" stroke-width="2.2"/>` : ""}
      ${iPath ? `<path d="${iPath}" fill="none" stroke="#10b981" stroke-width="2.2"/>` : ""}
      <text x="${S - 34}" y="${pad + 12}" font-size="10" font-weight="800" fill="#f59e0b">y=x</text>
      <text x="${pad + 4}" y="${pad + 12}" font-size="10" font-weight="800" fill="#0ea5e9">f(x)</text>
      <text x="${pad + 4}" y="${pad + 25}" font-size="10" font-weight="800" fill="#10b981">f⁻¹(x)</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${invSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>${esc(visual.primary_title)}</span><strong>${tex(visual.primary_latex)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.secondary_title)}</span><strong>${esc(visual.secondary_latex)}</strong></div>
        </div>
      </div>
    `;
  }

  // 15. Bilangan Kompleks & Bidang Argand (SMA/Kuliah)
  if (visual.kind === "complex_argand") {
    const S = 250;
    const pad = 28;
    const bound = Math.max(4, Math.ceil(Math.max(Math.abs(visual.re_f64), Math.abs(visual.im_f64)) + 1.5));
    const mapX = (x: number) => pad + ((x + bound) / (2 * bound)) * (S - 2 * pad);
    const mapY = (y: number) => S - pad - ((y + bound) / (2 * bound)) * (S - 2 * pad);
    const ox = mapX(0);
    const oy = mapY(0);
    const zx = mapX(visual.re_f64);
    const zy = mapY(visual.im_f64);
    const czy = mapY(-visual.im_f64);

    const argSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${pad}" y1="${oy.toFixed(1)}" x2="${S - pad}" y2="${oy.toFixed(1)}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      <line x1="${ox.toFixed(1)}" y1="${pad}" x2="${ox.toFixed(1)}" y2="${S - pad}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      <text x="${S - pad + 4}" y="${(oy + 4).toFixed(1)}" font-size="10" font-weight="800" fill="var(--ink-muted)">Re</text>
      <text x="${(ox + 6).toFixed(1)}" y="${pad - 6}" font-size="10" font-weight="800" fill="var(--ink-muted)">Im</text>
      <line x1="${zx.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${zy.toFixed(1)}" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="3 3"/>
      <line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${czy.toFixed(1)}" stroke="#8b5cf6" stroke-width="1.6" stroke-dasharray="4 3"/>
      <circle cx="${zx.toFixed(1)}" cy="${czy.toFixed(1)}" r="4" fill="#8b5cf6"/>
      <line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${zy.toFixed(1)}" stroke="#0ea5e9" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${zx.toFixed(1)}" cy="${zy.toFixed(1)}" r="5.5" fill="#10b981"/>
      <text x="${(zx + 8).toFixed(1)}" y="${(zy - 6).toFixed(1)}" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">z = ${esc(visual.rect_str)}</text>
      <text x="${(zx + 8).toFixed(1)}" y="${(czy + 13).toFixed(1)}" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#8b5cf6">z̄</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${argSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>KARTESIUS (z)</span><strong>${esc(visual.rect_str)}</strong></div>
          <div class="radix-base-pill"><span>KONJUGAT (z̄)</span><strong>${esc(visual.conj_str)}</strong></div>
          <div class="radix-base-pill"><span>MODULUS |z|</span><strong>${esc(visual.modulus_str)}</strong></div>
          <div class="radix-base-pill"><span>ARGUMEN θ</span><strong>${esc(visual.arg_deg_str)}</strong></div>
        </div>
        <div class="horner-banner" style="margin-top:6px">
          <span>Polar: <strong>${esc(visual.polar_str)}</strong></span>
          <span>Euler: <strong>${esc(visual.euler_str)}</strong></span>
        </div>
      </div>
    `;
  }

  // 16. Peluang Binomial & Pohon Teorema Bayes (SMA/Kuliah)
  if (visual.mode === "binomial") {
    const W = 400;
    const H = 180;
    const padL = 32;
    const padR = 16;
    const padT = 22;
    const padB = 30;
    const nBars = Math.max(1, visual.bars.length);
    const maxP = Math.max(0.05, ...visual.bars.map((b) => b.prob_f64));
    const slotW = (W - padL - padR) / nBars;
    const barW = Math.max(8, slotW * 0.68);
    const baseH = H - padT - padB;

    const barsSvg = visual.bars
      .map((b, idx) => {
        const bh = Math.max(2, (b.prob_f64 / maxP) * baseH);
        const x = padL + idx * slotW + (slotW - barW) / 2;
        const y = H - padB - bh;
        const fill = b.is_target ? "#10b981" : "#0ea5e9";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" opacity="${b.is_target ? "0.95" : "0.62"}"/>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="${b.is_target ? "900" : "600"}" font-family="var(--font-mono)" fill="${b.is_target ? "#10b981" : "var(--ink-muted)"}">${b.k}</text>
        `;
      })
      .join("");

    const binSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      ${barsSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${binSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="radix-base-pill"><span>${esc(visual.main_label)}</span><strong>${esc(visual.main_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
        </div>
      </div>
    `;
  }

  // Bayes 2-level probability tree
  const W = 420;
  const H = 190;
  const bl = visual.bayes_labels;
  const bayesSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
    <line x1="58" y1="95" x2="156" y2="52" stroke="#10b981" stroke-width="2.2"/>
    <line x1="58" y1="95" x2="156" y2="138" stroke="var(--line-strong)" stroke-width="1.6"/>
    <line x1="196" y1="52" x2="296" y2="32" stroke="#10b981" stroke-width="2.4"/>
    <line x1="196" y1="52" x2="296" y2="72" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="3 3"/>
    <line x1="196" y1="138" x2="296" y2="118" stroke="#f59e0b" stroke-width="1.8"/>
    <line x1="196" y1="138" x2="296" y2="158" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="3 3"/>

    <rect x="14" y="81" width="44" height="28" rx="8" fill="var(--surface)" stroke="var(--line-strong)"/>
    <text x="36" y="99" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--ink-text)">Mulai</text>

    <rect x="156" y="38" width="40" height="28" rx="8" fill="rgba(16,185,129,0.16)" stroke="#10b981"/>
    <text x="176" y="56" text-anchor="middle" font-size="11.5" font-weight="800" fill="#10b981">A</text>
    <text x="104" y="64" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${esc(bl[0] ?? "")}</text>

    <rect x="156" y="124" width="40" height="28" rx="8" fill="var(--surface)" stroke="var(--line-strong)"/>
    <text x="176" y="142" text-anchor="middle" font-size="11.5" font-weight="800" fill="var(--ink-text)">A'</text>
    <text x="104" y="132" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-muted)">${esc(bl[1] ?? "")}</text>

    <rect x="296" y="18" width="108" height="28" rx="8" fill="rgba(16,185,129,0.16)" stroke="#10b981"/>
    <text x="350" y="36" text-anchor="middle" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">A∩B: ${esc(bl[4] ?? "")}</text>
    <text x="246" y="34" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${esc(bl[2] ?? "")}</text>

    <rect x="296" y="58" width="108" height="26" rx="8" fill="var(--surface)" stroke="var(--line)"/>
    <text x="350" y="75" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">A∩B'</text>

    <rect x="296" y="104" width="108" height="28" rx="8" fill="rgba(245,158,11,0.14)" stroke="#f59e0b"/>
    <text x="350" y="122" text-anchor="middle" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#f59e0b">A'∩B: ${esc(bl[5] ?? "")}</text>
    <text x="246" y="120" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${esc(bl[3] ?? "")}</text>

    <rect x="296" y="146" width="108" height="26" rx="8" fill="var(--surface)" stroke="var(--line)"/>
    <text x="350" y="163" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">A'∩B'</text>
  </svg>`;

  return `
    <div class="human-visual-stage">
      <div class="human-svg-wrap">${bayesSvg}</div>
      <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
        <div class="radix-base-pill"><span>${esc(visual.main_label)}</span><strong>${esc(visual.main_value)}</strong></div>
        <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
        <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
      </div>
    </div>
  `;
}
