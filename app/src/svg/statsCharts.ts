// Renderer grafik statistika, regresi, distribusi normal, dan uji t.
import type {
  HistogramBin,
  NormalProbResult,
  RegressionResult,
  StatsSummary,
  TTestResult,
} from "../bridge";
import { esc, fmtStatNum, nextChartUid } from "./shared";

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
