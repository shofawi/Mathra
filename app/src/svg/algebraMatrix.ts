// Renderer pertidaksamaan, matriks, SPLDV/SPLTV, kuadrat, pohon faktor, eigen, LU, SVD, dan Gram-Schmidt.
import type {
  AlgebraVisualTrace,
  InequalityVisualTrace,
  MatrixVisualTrace,
} from "../bridge";
import { esc, formatRulerTick, niceRulerStep } from "./shared";
import { renderInlineMathText } from "../ui/domUtils";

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
  } else if (ptCount >= 2) {
    const p1 = Math.min(...ptVals);
    const p2 = Math.max(...ptVals);
    const diff = Math.max(p2 - p1, 1e-4);
    const pad = Math.max(diff * 0.65, diff >= 0.5 ? 1.15 : diff * 0.8);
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

  // Proportional root positions, ensuring regions stay wide enough for badges & labels.
  let ptXs: number[] = ptVals.map((v) => mapX(v));
  if (ptCount === 2 && ptXs[1] - ptXs[0] < 64) {
    const mid = 0.5 * (ptXs[0] + ptXs[1]);
    ptXs = [Math.max(xStart + 58, mid - 32), Math.min(xEnd - 58, mid + 32)];
  } else if (ptCount >= 3) {
    const minGap = Math.min(54, Math.floor((xEnd - xStart - 72) / ptCount));
    const margin = 38;
    for (let i = 0; i < ptXs.length; i += 1) {
      ptXs[i] = Math.max(xStart + margin + i * minGap, Math.min(xEnd - margin - (ptXs.length - 1 - i) * minGap, ptXs[i]));
    }
    for (let i = 1; i < ptXs.length; i += 1) {
      if (ptXs[i] - ptXs[i - 1] < minGap) {
        ptXs[i] = Math.min(xEnd - margin - (ptXs.length - 1 - i) * minGap, ptXs[i - 1] + minGap);
      }
    }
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

  // 2. Sign badges (+ / −) & concrete test evaluations (`x=0 → +4`) for quadratic/rational sign test
  const signStep =
    visual.kind === "quadratic" || visual.kind === "rational"
      ? ptCount === 0
        ? 1
        : 2
      : shadeStep;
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

    const origLblLatex = `\\tfrac{${visual.orig_num}}{${visual.orig_den}}`;
    const redLblLatex =
      visual.red_den === "1"
        ? visual.red_num
        : `\\tfrac{${visual.red_num}}{${visual.red_den}}`;
    const barsHtml =
      visual.orig_bar_parts && visual.red_bar_parts
        ? `
          <div class="fgcd-bars-card" data-iv-min-step="2">
            <span class="iv-box-label">Pecahan senilai (panjang arsiran sama persis)</span>
            <div class="fgcd-bar-row">
              <span class="fgcd-bar-lbl">${renderKatex(origLblLatex)}</span>
              ${renderFracBar(visual.orig_bar_parts[0], visual.orig_bar_parts[1], "is-orig")}
            </div>
            <div class="fgcd-bar-row">
              <span class="fgcd-bar-lbl">${renderKatex(redLblLatex)}</span>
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
              <span class="kab-step-badge">${renderInlineMathText(fr.op_label, renderKatex)}</span>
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
