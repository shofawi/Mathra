// Renderer lingkaran satuan trigonometri, integral, limit, turunan, Newton-Raphson, dan ODE.
import type { IntegralVisualTrace } from "../bridge";
import { renderInlineMathText } from "../ui/domUtils";
import { esc, formatRulerTick } from "./shared";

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
          <span class="dt-rule-pill">${renderInlineMathText(visual.rule_label)}</span>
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
          <div class="iv-box-math">${renderKatex(`dv = ${visual.dv_latex === "1" ? `d${v}` : `${visual.dv_latex}\\, d${v}`}`)}</div>
        </div>
        <div class="iv-cell-arrow" data-iv-min-step="2">↓ d/d${esc(v)}</div>
        <div class="iv-cell-arrow" data-iv-min-step="2">↓ ∫</div>
        <div class="iv-cell-card is-du" data-iv-min-step="2">
          <span class="iv-box-label">Turunan (du)</span>
          <div class="iv-box-math">${renderKatex(`du = ${visual.du_latex === "1" ? `d${v}` : `${visual.du_latex}\\, d${v}`}`)}</div>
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
