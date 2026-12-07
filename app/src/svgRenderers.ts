import type {
  AlgebraVisualTrace,
  ColumnMulTrace,
  HistogramBin,
  InequalityVisualTrace,
  IntegralVisualTrace,
  MatrixVisualTrace,
  PorogapitTrace,
  RegressionResult,
  StatsSummary,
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

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalWidth} ${totalHeight}" class="math-svg">`;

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
    svg += `<g data-anim-step="${idx}" class="svg-step-grp">`;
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
        const cls = isBroughtDown ? "svg-digit svg-brought" : "svg-digit";
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="${cls}">${esc(nextWork[k])}</text>`;
      }
    } else {
      const remStr = st.remainder;
      for (let k = 0; k < remStr.length; k++) {
        const col = rightCol - (remStr.length - 1 - k);
        const cx = leftPad + 12 + col * cellW;
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="svg-digit svg-rem">${esc(remStr[k])}</text>`;
      }
      svg += `<text x="${leftPad + 12 + (rightCol + 1) * cellW + 8}" y="${y}" class="svg-note">sisa ${esc(trace.remainder)}</text>`;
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

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" class="math-svg">`;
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

/**
 * Renders a Histogram SVG with crisp bars and numeric bin boundaries.
 */
export function renderHistogramSvg(bins: HistogramBin[]): string {
  const w = 440;
  const h = 210;
  const padL = 36;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const maxCount = Math.max(1, ...bins.map((b) => b.count));
  const barW = plotW / Math.max(1, bins.length);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">`;
  svg += `<line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;

  bins.forEach((b, i) => {
    const bh = (b.count / maxCount) * plotH;
    const x = padL + i * barW + 2;
    const y = padT + plotH - bh;
    const bw = Math.max(4, barW - 4);
    svg += `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="2" fill="var(--vector-cyan)" fill-opacity="0.82" stroke="var(--svg-axis)" stroke-width="1"/>`;
    if (b.count > 0) {
      svg += `<text x="${x + bw * 0.5}" y="${Math.max(padT + 10, y - 4)}" text-anchor="middle" class="chart-label">${b.count}</text>`;
    }
    svg += `<text x="${x + bw * 0.5}" y="${h - 14}" text-anchor="middle" class="chart-tick">${b.start.toFixed(1)}</text>`;
  });

  svg += "</svg>";
  return svg;
}

/**
 * Renders a Tukey Box Plot SVG (whiskers, Q1-Median-Q3 box, and outlier circles).
 */
export function renderBoxPlotSvg(s: StatsSummary): string {
  const w = 440;
  const h = 128;
  const padL = 28;
  const padR = 28;
  const span = Math.max(1e-9, s.max - s.min);
  const mapX = (v: number) => padL + ((v - s.min) / span) * (w - padL - padR);
  const midY = 54;
  const boxH = 34;

  const xLow = mapX(s.whisker_low);
  const xQ1 = mapX(s.q1);
  const xMed = mapX(s.median);
  const xQ3 = mapX(s.q3);
  const xHigh = mapX(s.whisker_high);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">`;
  // Whisker line & end caps.
  svg += `<line x1="${xLow}" y1="${midY}" x2="${xHigh}" y2="${midY}" stroke="var(--svg-axis)" stroke-width="2"/>`;
  svg += `<line x1="${xLow}" y1="${midY - 11}" x2="${xLow}" y2="${midY + 11}" stroke="var(--svg-axis)" stroke-width="2"/>`;
  svg += `<line x1="${xHigh}" y1="${midY - 11}" x2="${xHigh}" y2="${midY + 11}" stroke="var(--svg-axis)" stroke-width="2"/>`;

  // IQR Box Q1..Q3.
  svg += `<rect x="${xQ1}" y="${midY - boxH / 2}" width="${Math.max(2, xQ3 - xQ1)}" height="${boxH}" rx="3" fill="var(--vector-cyan)" fill-opacity="0.28" stroke="var(--svg-axis)" stroke-width="2"/>`;

  // Median line.
  svg += `<line x1="${xMed}" y1="${midY - boxH / 2}" x2="${xMed}" y2="${midY + boxH / 2}" stroke="var(--danger)" stroke-width="2.6"/>`;

  // Outliers.
  for (const out of s.outliers) {
    const ox = mapX(out);
    svg += `<circle cx="${ox}" cy="${midY}" r="4.5" fill="var(--danger)" stroke="var(--surface)" stroke-width="1.2"/>`;
  }

  // Labels.
  const labels: [string, number][] = [
    [`Min ${s.min.toFixed(1)}`, xLow],
    [`Q1 ${s.q1.toFixed(1)}`, xQ1],
    [`Med ${s.median.toFixed(1)}`, xMed],
    [`Q3 ${s.q3.toFixed(1)}`, xQ3],
    [`Max ${s.max.toFixed(1)}`, mapX(s.max)],
  ];
  labels.forEach(([txt, x], idx) => {
    const ly = idx % 2 === 0 ? 100 : 116;
    svg += `<text x="${x}" y="${ly}" text-anchor="middle" class="chart-tick">${esc(txt)}</text>`;
  });

  svg += "</svg>";
  return svg;
}

/**
 * Renders a Scatter Plot + fitted QR regression curve as crisp SVG.
 */
export function renderScatterRegressionSvg(
  points: [number, number][],
  reg: RegressionResult,
): string {
  const w = 440;
  const h = 220;
  const padL = 42;
  const padR = 18;
  const padT = 18;
  const padB = 32;

  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const xMin = Math.min(...xs);
  const xMax = Math.max(...xs);
  const yMin = Math.min(...ys);
  const yMax = Math.max(...ys);

  const xPad = Math.max(0.5, (xMax - xMin) * 0.1);
  const yPad = Math.max(0.5, (yMax - yMin) * 0.12);
  const loX = xMin - xPad;
  const hiX = xMax + xPad;
  const loY = yMin - yPad;
  const hiY = yMax + yPad;

  const mapX = (x: number) => padL + ((x - loX) / (hiX - loX)) * (w - padL - padR);
  const mapY = (y: number) => padT + ((hiY - y) / (hiY - loY)) * (h - padT - padB);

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

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">`;
  svg += `<line x1="${padL}" y1="${h - padB}" x2="${w - padR}" y2="${h - padB}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<line x1="${padL}" y1="${padT}" x2="${padL}" y2="${h - padB}" stroke="var(--svg-axis)" stroke-width="1.4"/>`;
  svg += `<path d="${path}" fill="none" stroke="var(--vector-cyan)" stroke-width="2.4"/>`;

  for (const [x, y] of points) {
    svg += `<circle cx="${mapX(x).toFixed(2)}" cy="${mapY(y).toFixed(2)}" r="4.2" fill="var(--svg-axis)" stroke="var(--surface)" stroke-width="1.3"/>`;
  }

  svg += `<text x="${w - padR}" y="${padT + 12}" text-anchor="end" class="chart-label">R² = ${reg.r_squared.toFixed(4)} | RMSE = ${reg.rmse.toFixed(3)}</text>`;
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
        <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 280 224" class="trig-svg">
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
            <svg class="iv-di-arrows" viewBox="0 0 80 ${svgH}" width="80" height="${svgH}" preserveAspectRatio="none" data-iv-min-step="2">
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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visual integral tentu dan Jumlah Riemann">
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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Kurva titik stasioner">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            <path class="rm-curve" d="${curveD}" />
            ${tangentsSvg}
            ${markersSvg}
          </svg>
        </div>

        <div class="st-pills-row">${markerPills}</div>

        <div class="rm-legend">
          <span class="rm-leg-item"><i class="st-swatch is-max"></i>Puncak (maks)</span>
          <span class="rm-leg-item"><i class="st-swatch is-min"></i>Lembah (min)</span>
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
        return `
          <g class="nr-bounce" data-iv-min-step="${it.step_idx}">
            <line class="nr-vert" x1="${px.toFixed(1)}" y1="${yZero.toFixed(1)}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" />
            <line class="nr-tangent" x1="${px.toFixed(1)}" y1="${py.toFixed(1)}" x2="${nx.toFixed(1)}" y2="${yZero.toFixed(1)}" />
            <circle class="nr-curve-dot" cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="3.4" />
            <circle class="nr-axis-dot" cx="${nx.toFixed(1)}" cy="${yZero.toFixed(1)}" r="3.4" />
            ${canLabel ? `<text class="nr-iter-lbl" x="${nx.toFixed(1)}" y="${lblY.toFixed(1)}" text-anchor="middle">${esc(visual.var)}${it.iter}</text>` : ""}
          </g>`;
      })
      .join("");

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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Animasi garis singgung Newton-Raphson">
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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Kurva turunan dan garis singgung interaktif">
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
      const leftArrowX1 = Math.max(padL + 8, xc - 42);
      const leftArrowX2 = Math.max(padL + 14, xc - 11);
      const rightArrowX1 = Math.min(W - padR - 8, xc + 42);
      const rightArrowX2 = Math.min(W - padR - 14, xc + 11);
      overlaySvg = `
        <g data-iv-min-step="0">
          <line class="rm-bound-line" x1="${xc.toFixed(1)}" y1="${padT}" x2="${xc.toFixed(1)}" y2="${H - padB}" />
          <line class="lim-asym" x1="${padL}" y1="${yLim.toFixed(1)}" x2="${xc.toFixed(1)}" y2="${yLim.toFixed(1)}" data-iv-min-step="${visual.conclude_step}" />
          <line class="lim-approach-arr" x1="${leftArrowX1.toFixed(1)}" y1="${(H - padB - 6).toFixed(1)}" x2="${leftArrowX2.toFixed(1)}" y2="${(H - padB - 6).toFixed(1)}" />
          <line class="lim-approach-arr" x1="${rightArrowX1.toFixed(1)}" y1="${(H - padB - 6).toFixed(1)}" x2="${rightArrowX2.toFixed(1)}" y2="${(H - padB - 6).toFixed(1)}" />
          <text class="lim-dir-lbl" x="${((leftArrowX1 + leftArrowX2) / 2).toFixed(1)}" y="${(H - padB - 11).toFixed(1)}" text-anchor="middle">→</text>
          <text class="lim-dir-lbl" x="${((rightArrowX1 + rightArrowX2) / 2).toFixed(1)}" y="${(H - padB - 11).toFixed(1)}" text-anchor="middle">←</text>
        </g>
        <g data-iv-min-step="${visual.conclude_step}">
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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Visual pendekatan limit">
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
          <svg class="rm-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Medan arah dan kurva solusi RK4">
            <rect class="rm-plot-bg" x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" rx="4" />
            ${gridSvg}
            ${hasXAxis ? `<line class="rm-axis" x1="${padL}" y1="${yZero.toFixed(1)}" x2="${W - padR}" y2="${yZero.toFixed(1)}" />` : ""}
            ${hasYAxis ? `<line class="rm-axis" x1="${xZero.toFixed(1)}" y1="${padT}" x2="${xZero.toFixed(1)}" y2="${H - padB}" />` : ""}
            <g class="ode-slope-field">${slopeFieldSvg}</g>
            ${segsSvg}
            <circle class="ode-start-dot" cx="${mapX(startPt.x).toFixed(1)}" cy="${mapY(startPt.y).toFixed(1)}" r="4.4" data-iv-min-step="0" />
            <g data-iv-min-step="${visual.conclude_step}">
              <circle class="nr-root-halo" cx="${mapX(endPt.x).toFixed(1)}" cy="${mapY(endPt.y).toFixed(1)}" r="8.5" />
              <circle class="nr-root-dot" cx="${mapX(endPt.x).toFixed(1)}" cy="${mapY(endPt.y).toFixed(1)}" r="4.4" />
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
        <svg class="ineq-svg" viewBox="0 0 360 116" width="100%" height="116" aria-label="Garis bilangan pertidaksamaan">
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
          <span class="iv-box-label">Hasil akhir eksak</span>
          <div class="iv-box-math">${renderKatex(`${visual.initial_expr_latex} = ${visual.final_latex}`)}</div>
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
            <svg class="ft-svg" viewBox="0 0 260 88" width="260" height="88" role="img" aria-label="Bilangan prima ${esc(visual.n_str)}">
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
          <svg class="ft-svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" role="img" aria-label="Pohon faktor ${esc(visual.n_str)}">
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
          <svg class="abc-mini-svg" viewBox="0 0 180 96" width="180" height="96" role="img" aria-label="Sketsa parabola diskriminan">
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
