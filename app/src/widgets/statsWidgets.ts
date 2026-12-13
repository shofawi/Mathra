// Widget statistika interaktif: diagram lingkaran/batang, ringkasan data, distribusi normal, regresi, dan uji t.
import {
  computeNormalProb,
  computeRegression,
  computeStatistics,
  computeTTest,
} from "../bridge";
import {
  type CategorySlice,
  renderBoxPlotSvg,
  renderCategoryBarChartSvg,
  renderHistogramSvg,
  renderNormalDistSvg,
  renderPieChartSvg,
  renderScatterRegressionSvg,
  renderTDistSvg,
  studentTCrit,
} from "../svgRenderers";
import { clamp, escapeHtml, renderKatexHtml } from "../ui/domUtils";
import {
  type BoardStatWidget,
  PIE_PALETTE,
  PIE_PRESETS,
  type WidgetHost,
  computeAdaptiveSliderRange,
} from "./shared";

export function mountPieWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let pieMode: "pie" | "donut" | "bar" = "pie";
  let pieActiveIdx: number | null = 0;
  let sliderMaxLock: number | null = null;
  let pieData: CategorySlice[] = PIE_PRESETS.mapel.map((item, i) => ({
    ...item,
    color: PIE_PALETTE[i % PIE_PALETTE.length],
  }));

  bodyEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <div class="seg-group">
        <button class="seg-btn is-on" data-pm="pie" type="button">Lingkaran</button>
        <button class="seg-btn" data-pm="donut" type="button">Donat</button>
        <button class="seg-btn" data-pm="bar" type="button">Batang</button>
      </div>
      <span class="formula-note" data-ptotal></span>
    </div>
    <div class="svg-frame pie-chart-frame" data-psvg></div>
    <div class="pie-detail-box" data-pdetail></div>
    <div class="widget-slider-row" data-pslider-wrap>
      <span class="widget-slider-label" data-pslider-lbl>Nilai</span>
      <input class="widget-range" data-pslider type="range" min="0" max="100" step="1" value="40" />
      <input class="solid3d-num-inp" data-pslider-val type="number" min="0" step="any" value="40" title="Ketik angka bebas" />
    </div>
    <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
      <div class="graph-presets">
        <button class="graph-preset-chip" data-ppreset="mapel" type="button">Nilai Mapel</button>
        <button class="graph-preset-chip" data-ppreset="budget" type="button">Pengeluaran</button>
        <button class="graph-preset-chip" data-ppreset="hobi" type="button">Hobi Kelas</button>
      </div>
      <div class="pie-rows" data-prows></div>
      <button class="btn-subtle" data-padd type="button" style="align-self:flex-start">+ Kategori</button>
    </div>
    <div class="widget-footer-actions">
      <span class="formula-note">Ketuk irisan lalu geser slider nilainya langsung</span>
      <button class="btn-subtle" data-psend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu total</button>
    </div>
  `;

  const svgEl = bodyEl.querySelector<HTMLElement>("[data-psvg]")!;
  const detailEl = bodyEl.querySelector<HTMLElement>("[data-pdetail]")!;
  const sliderWrap = bodyEl.querySelector<HTMLElement>("[data-pslider-wrap]")!;
  const sliderLbl = bodyEl.querySelector<HTMLElement>("[data-pslider-lbl]")!;
  const sliderEl = bodyEl.querySelector<HTMLInputElement>("[data-pslider]")!;
  const sliderVal = bodyEl.querySelector<HTMLInputElement>("[data-pslider-val]")!;
  const rowsEl = bodyEl.querySelector<HTMLElement>("[data-prows]")!;
  const totalEl = bodyEl.querySelector<HTMLElement>("[data-ptotal]")!;

  const renderVisualsOnly = () => {
    const total = pieData.reduce(
      (acc, s) => acc + (Number.isFinite(s.value) && s.value > 0 ? s.value : 0),
      0,
    );
    if (pieActiveIdx !== null && (pieActiveIdx < 0 || pieActiveIdx >= pieData.length)) {
      pieActiveIdx = pieData.length > 0 ? 0 : null;
    }
    svgEl.innerHTML =
      pieMode === "bar"
        ? renderCategoryBarChartSvg(pieData, pieActiveIdx)
        : renderPieChartSvg(pieData, pieMode, pieActiveIdx);

    svgEl.querySelectorAll<SVGElement>("[data-slice-idx]").forEach((sEl) => {
      sEl.addEventListener("click", () => {
        const idx = Number(sEl.dataset.sliceIdx);
        if (Number.isFinite(idx)) {
          pieActiveIdx = pieActiveIdx === idx ? null : idx;
          sliderMaxLock = null;
          render();
        }
      });
    });

    const active = pieActiveIdx !== null ? pieData[pieActiveIdx] : undefined;
    if (active && total > 0 && active.value > 0) {
      const pct = (active.value / total) * 100;
      const deg = (active.value / total) * 360;
      detailEl.innerHTML = `
        <div class="pie-detail-top">
          <span class="pie-dot" style="background:${active.color}"></span>
          <strong>${escapeHtml(active.label)}</strong>
          <span>${Number(active.value.toFixed(2))}/${Number(total.toFixed(2))}</span>
          <span class="pie-detail-badges">${pct.toFixed(1)}% · ${deg.toFixed(1)}°</span>
        </div>
        <div class="pie-detail-formula">
          ${renderKatexHtml(`\\frac{${Number(active.value.toFixed(2))}}{${Number(total.toFixed(2))}}\\times 100\\%=${pct.toFixed(1)}\\% \\quad|\\quad \\times 360^\\circ=${deg.toFixed(1)}^\\circ`)}
        </div>
      `;
    } else if (active) {
      detailEl.innerHTML = `
        <div class="pie-detail-top">
          <span class="pie-dot" style="background:${active.color}"></span>
          <strong>${escapeHtml(active.label)}</strong>
          <span class="pie-detail-badges">0% · 0°</span>
        </div>
      `;
    } else {
      detailEl.innerHTML =
        '<span class="formula-note">Ketuk irisan diagram untuk lihat hitungan persen dan sudut.</span>';
    }

    if (active) {
      sliderWrap.style.display = "flex";
      const adaptive = computeAdaptiveSliderRange(active.value, 100, 1);
      const dynMax = sliderMaxLock ?? adaptive.max;
      sliderEl.max = String(dynMax);
      sliderEl.step = String(sliderMaxLock !== null ? (dynMax <= 200 ? 1 : dynMax <= 1000 ? 5 : 10) : adaptive.step);
      sliderEl.value = String(active.value);
      sliderLbl.textContent = active.label.slice(0, 12) || "Nilai";
      if (document.activeElement !== sliderVal) {
        sliderVal.value = String(Number(active.value.toFixed(2)));
      }
    } else {
      sliderWrap.style.display = "none";
    }

    totalEl.textContent = `N = ${Number(total.toFixed(2))}`;
    return total;
  };

  const render = () => {
    const total = renderVisualsOnly();
    rowsEl.innerHTML = "";
    pieData.forEach((slice, idx) => {
      const pct = total > 0 && slice.value > 0 ? (slice.value / total) * 100 : 0;
      const deg = total > 0 && slice.value > 0 ? (slice.value / total) * 360 : 0;
      const row = document.createElement("div");
      row.className = pieActiveIdx === idx ? "pie-row is-active" : "pie-row";
      row.innerHTML = `
        <span class="pie-dot" style="background:${slice.color}"></span>
        <input class="pie-lbl-inp" value="${escapeHtml(slice.label)}" placeholder="Label" />
        <input class="pie-val-inp" type="number" step="any" min="0" value="${slice.value}" />
        <span class="pie-meta">${pct.toFixed(0)}% · ${deg.toFixed(0)}°</span>
        <button class="card-menu-btn" data-pdel type="button">×</button>
      `;
      row.querySelector<HTMLInputElement>(".pie-lbl-inp")!.addEventListener("input", (ev) => {
        slice.label = (ev.currentTarget as HTMLInputElement).value;
        pieActiveIdx = idx;
        renderVisualsOnly();
      });
      row.querySelector<HTMLInputElement>(".pie-val-inp")!.addEventListener("change", (ev) => {
        const v = Number((ev.currentTarget as HTMLInputElement).value);
        slice.value = Number.isFinite(v) && v >= 0 ? v : 0;
        pieActiveIdx = idx;
        sliderMaxLock = null;
        render();
      });
      row.querySelector("[data-pdel]")!.addEventListener("click", () => {
        pieData.splice(idx, 1);
        sliderMaxLock = null;
        render();
      });
      rowsEl.appendChild(row);
    });
  };

  sliderEl.addEventListener("pointerdown", () => {
    const active = pieActiveIdx !== null ? pieData[pieActiveIdx] : undefined;
    if (active) {
      sliderMaxLock = computeAdaptiveSliderRange(active.value, 100, 1).max;
    }
  });
  sliderEl.addEventListener("input", () => {
    if (pieActiveIdx === null || !pieData[pieActiveIdx]) return;
    const v = Number(sliderEl.value);
    if (!Number.isFinite(v) || v < 0) return;
    pieData[pieActiveIdx].value = v;
    renderVisualsOnly();
    const activeRowInp = rowsEl.querySelectorAll<HTMLInputElement>(".pie-val-inp")[pieActiveIdx];
    if (activeRowInp) activeRowInp.value = String(v);
  });
  sliderEl.addEventListener("change", () => {
    sliderMaxLock = null;
    render();
  });
  sliderVal.addEventListener("input", () => {
    if (pieActiveIdx === null || !pieData[pieActiveIdx]) return;
    const v = Number(sliderVal.value);
    if (!Number.isFinite(v) || v < 0) return;
    pieData[pieActiveIdx].value = v;
    sliderMaxLock = null;
    renderVisualsOnly();
    const activeRowInp = rowsEl.querySelectorAll<HTMLInputElement>(".pie-val-inp")[pieActiveIdx];
    if (activeRowInp) activeRowInp.value = String(v);
  });
  sliderVal.addEventListener("change", () => {
    sliderMaxLock = null;
    render();
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-pm]").forEach((btn) => {
    btn.addEventListener("click", () => {
      pieMode = (btn.dataset.pm as "pie" | "donut" | "bar") || "pie";
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-pm]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.pm === pieMode);
      });
      render();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-ppreset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const preset = PIE_PRESETS[btn.dataset.ppreset ?? "mapel"];
      if (!preset) return;
      pieData = preset.map((it, i) => ({ ...it, color: PIE_PALETTE[i % PIE_PALETTE.length] }));
      pieActiveIdx = 0;
      sliderMaxLock = null;
      render();
    });
  });

  bodyEl.querySelector("[data-padd]")!.addEventListener("click", () => {
    const idx = pieData.length;
    pieData.push({ label: `Kategori ${idx + 1}`, value: 10, color: PIE_PALETTE[idx % PIE_PALETTE.length] });
    pieActiveIdx = idx;
    sliderMaxLock = null;
    render();
  });

  bodyEl.querySelector("[data-psend]")!.addEventListener("click", () => {
    const total = pieData.reduce((acc, s) => acc + (s.value > 0 ? s.value : 0), 0);
    if (total > 0) void host.dropScalarToBoard("total", String(Number(total.toFixed(4))), w);
  });

  render();
}

export function mountSummaryWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let rawData = "2, 4, 4, 4, 5, 5, 7, 9, 30";
  let mu0 = 5;
  let binCount = 5;
  let activeBinIdx: number | null = null;
  let viewTab: "charts" | "steps" | "ttest" = "charts";
  let lastMean = 7.778;
  let currentVals: number[] = [2, 4, 4, 4, 5, 5, 7, 9, 30];
  let trackedMaxIdx = 8;
  let outlierSliderLocked = false;
  let lastBins: { start: number; end: number; count: number }[] = [];
  let runningSummary = false;
  let pendingSummary = false;

  bodyEl.innerHTML = `
    <div class="seg-group">
      <button class="seg-btn is-on" data-sv="charts" type="button">Grafik</button>
      <button class="seg-btn" data-sv="steps" type="button">Langkah</button>
      <button class="seg-btn" data-sv="ttest" type="button">Uji-t</button>
    </div>
    <div class="stats-grid" data-ssum></div>
    <div data-spane="charts" style="display:flex;flex-direction:column;gap:6px">
      <div class="svg-frame" data-sbox></div>
      <div class="widget-slider-row" data-sout-wrap title="Geser nilai terbesar untuk lihat Mean x̄ bergerak sedangkan Median tetap">
        <span class="widget-slider-label">Nilai maks</span>
        <input class="widget-range" data-sout-slider type="range" min="2" max="50" step="0.5" value="30" />
        <span class="widget-slider-val" data-sout-val>30</span>
      </div>
      <div class="svg-frame" data-shist></div>
      <div class="widget-slider-row">
        <span class="widget-slider-label">Batang</span>
        <input class="widget-range" data-sbin-slider type="range" min="3" max="12" step="1" value="5" />
        <span class="widget-slider-val" data-sbin-val>5</span>
      </div>
      <div class="hist-info-pill" data-sbin-info style="display:none"></div>
    </div>
    <div class="stats-steps-box" data-spane="steps" style="display:none"></div>
    <div data-spane="ttest" style="display:none;flex-direction:column;gap:7px">
      <div class="widget-num-row">
        <label class="widget-num-field">μ₀ <input data-smu0 type="number" step="any" value="5" /></label>
        <button class="btn-primary" data-srun-t type="button" style="min-height:28px;padding:4px 10px">Uji-t</button>
      </div>
      <div class="stats-grid" data-stres></div>
    </div>
    <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
      <div class="graph-presets">
        <button class="graph-preset-chip" data-spreset="2, 4, 4, 4, 5, 5, 7, 9, 30" type="button">Data Pencilan</button>
        <button class="graph-preset-chip" data-spreset="70, 75, 80, 80, 85, 90, 95" type="button">Nilai Ujian</button>
        <button class="graph-preset-chip" data-spreset="158, 160, 162, 165, 165, 168, 170, 174" type="button">Tinggi Badan</button>
      </div>
      <textarea class="text-area" data-sinput>${rawData}</textarea>
      <div class="inline-form">
        <button class="btn-primary" data-srun type="button" style="min-height:28px;padding:4px 10px">Hitung</button>
        <span class="error-text" data-serr></span>
      </div>
    </div>
    <div class="widget-footer-actions">
      <span class="formula-note">Geser Nilai maks: lihat x̄ (kuning) vs Median (merah)</span>
      <button class="btn-subtle" data-ssend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu Mean</button>
    </div>
  `;

  const inputEl = bodyEl.querySelector<HTMLTextAreaElement>("[data-sinput]")!;
  const mu0El = bodyEl.querySelector<HTMLInputElement>("[data-smu0]")!;
  const errEl = bodyEl.querySelector<HTMLElement>("[data-serr]")!;
  const sumEl = bodyEl.querySelector<HTMLElement>("[data-ssum]")!;
  const boxEl = bodyEl.querySelector<HTMLElement>("[data-sbox]")!;
  const histEl = bodyEl.querySelector<HTMLElement>("[data-shist]")!;
  const outWrap = bodyEl.querySelector<HTMLElement>("[data-sout-wrap]")!;
  const outSlider = bodyEl.querySelector<HTMLInputElement>("[data-sout-slider]")!;
  const outVal = bodyEl.querySelector<HTMLElement>("[data-sout-val]")!;
  const binSlider = bodyEl.querySelector<HTMLInputElement>("[data-sbin-slider]")!;
  const binVal = bodyEl.querySelector<HTMLElement>("[data-sbin-val]")!;
  const binInfoEl = bodyEl.querySelector<HTMLElement>("[data-sbin-info]")!;
  const stepsEl = bodyEl.querySelector<HTMLElement>('[data-spane="steps"]')!;
  const tresEl = bodyEl.querySelector<HTMLElement>("[data-stres]")!;

  const syncView = () => {
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-sv]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.sv === viewTab);
    });
    bodyEl.querySelectorAll<HTMLElement>("[data-spane]").forEach((p) => {
      p.style.display = p.dataset.spane === viewTab ? "flex" : "none";
    });
  };

  const renderHistAndBind = (totalCount: number) => {
    if (activeBinIdx !== null && (activeBinIdx < 0 || activeBinIdx >= lastBins.length)) {
      activeBinIdx = null;
    }
    histEl.innerHTML = renderHistogramSvg(lastBins, activeBinIdx);
    histEl.querySelectorAll<SVGElement>("[data-bin-idx]").forEach((bar) => {
      bar.addEventListener("click", () => {
        const idx = Number(bar.dataset.binIdx);
        if (!Number.isFinite(idx)) return;
        activeBinIdx = activeBinIdx === idx ? null : idx;
        renderHistAndBind(totalCount);
      });
    });
    if (activeBinIdx !== null && lastBins[activeBinIdx]) {
      const b = lastBins[activeBinIdx];
      const pct = totalCount > 0 ? ((b.count / totalCount) * 100).toFixed(1) : "0";
      binInfoEl.style.display = "block";
      binInfoEl.textContent = `Batang #${activeBinIdx + 1}: [${b.start.toFixed(1)}, ${b.end.toFixed(1)}] · ${b.count} data (${pct}%)`;
    } else {
      binInfoEl.style.display = "none";
    }
  };

  const syncOutlierSliderBounds = (vals: number[]) => {
    if (vals.length < 2) {
      outWrap.style.display = "none";
      return;
    }
    outWrap.style.display = "flex";
    let maxIdx = 0;
    let minV = vals[0];
    let maxV = vals[0];
    for (let i = 1; i < vals.length; i++) {
      if (vals[i] > maxV) {
        maxV = vals[i];
        maxIdx = i;
      }
      if (vals[i] < minV) minV = vals[i];
    }
    if (!outlierSliderLocked) {
      trackedMaxIdx = maxIdx;
      const span = Math.max(10, maxV - minV);
      const lo = Math.floor(minV);
      const hi = Math.ceil(maxV + span * 0.85);
      outSlider.min = String(lo);
      outSlider.max = String(hi);
      outSlider.step = span > 60 ? "1" : "0.5";
    }
    const cur = vals[trackedMaxIdx] ?? maxV;
    outSlider.value = String(cur);
    outVal.textContent = Number.isInteger(cur) ? String(cur) : cur.toFixed(1);
  };

  const run = async (fromSlider = false) => {
    if (runningSummary) {
      pendingSummary = true;
      return;
    }
    runningSummary = true;
    try {
      if (!fromSlider) {
        rawData = inputEl.value;
        currentVals = rawData
          .split(/[\s,;]+/)
          .map((s) => Number(s.trim()))
          .filter((n) => Number.isFinite(n));
      }
      const vals = currentVals;
      try {
        const res = await computeStatistics(vals, binCount);
        errEl.textContent = "";
        const s = res.summary;
        lastMean = s.mean;
        lastBins = res.histogram;
        sumEl.innerHTML = [
          ["Mean (x̄)", s.mean.toFixed(3)],
          ["Median", s.median.toFixed(3)],
          ["Std Dev (s)", s.sample_std_dev !== null ? s.sample_std_dev.toFixed(3) : "-"],
        ]
          .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
          .join("");
        boxEl.innerHTML = renderBoxPlotSvg(s);
        renderHistAndBind(s.count);
        syncOutlierSliderBounds(vals);

        const sorted = [...vals].sort((a, b) => a - b);
        const sortedText = sorted.slice(0, 14).join(", ") + (sorted.length > 14 ? ", ..." : "");
        const varSample = s.sample_variance !== null ? s.sample_variance.toFixed(3) : "-";
        const sdSample = s.sample_std_dev !== null ? s.sample_std_dev.toFixed(3) : "-";
        stepsEl.innerHTML = `
          <div class="stats-step-item"><div class="step-desc">1. Data terurut (n = ${s.count})</div><div style="font:600 11.5px var(--font-mono)">${escapeHtml(sortedText)}</div></div>
          <div class="stats-step-item"><div class="step-desc">2. Mean</div><div>${renderKatexHtml(`\\bar{x}=\\frac{${Number(s.sum.toFixed(4))}}{${s.count}}=${s.mean.toFixed(4)}`)}</div></div>
          <div class="stats-step-item"><div class="step-desc">3. Kuartil &amp; Median</div><div>${renderKatexHtml(`Q_1=${s.q1.toFixed(2)},\\;\\text{Med}=${s.median.toFixed(2)},\\;Q_3=${s.q3.toFixed(2)}`)}</div></div>
          <div class="stats-step-item"><div class="step-desc">4. Varians &amp; SD</div><div>${renderKatexHtml(`s^2=${varSample},\\quad s=${sdSample}`)}</div></div>
        `;
      } catch (e) {
        errEl.textContent = String(e);
      }

      if (!fromSlider || viewTab === "ttest") {
        try {
          mu0 = Number(mu0El.value);
          const t = await computeTTest(vals, mu0);
          tresEl.innerHTML = [
            ["Statistik t", t.t_stat.toFixed(4)],
            ["df", String(Math.round(t.df))],
            ["Nilai p", t.p_value_two_tailed < 0.0001 ? t.p_value_two_tailed.toExponential(2) : t.p_value_two_tailed.toFixed(4)],
            ["Selang 95%", `[${t.ci95_low.toFixed(2)}, ${t.ci95_high.toFixed(2)}]`],
            ["α = 0,05", t.significant_005 ? "Signifikan" : "Belum signifikan"],
          ]
            .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
            .join("");
        } catch {
          tresEl.innerHTML = "";
        }
      }
    } finally {
      runningSummary = false;
      if (pendingSummary) {
        pendingSummary = false;
        void run(true);
      }
    }
  };

  outSlider.addEventListener("pointerdown", () => {
    outlierSliderLocked = true;
  });
  outSlider.addEventListener("input", () => {
    const v = Number(outSlider.value);
    if (!Number.isFinite(v) || trackedMaxIdx < 0 || trackedMaxIdx >= currentVals.length) return;
    currentVals[trackedMaxIdx] = v;
    outVal.textContent = Number.isInteger(v) ? String(v) : v.toFixed(1);
    inputEl.value = currentVals.map((n) => (Number.isInteger(n) ? String(n) : n.toFixed(1))).join(", ");
    void run(true);
  });
  outSlider.addEventListener("change", () => {
    outlierSliderLocked = false;
    void run(false);
  });

  binSlider.addEventListener("input", () => {
    binCount = Math.max(3, Math.min(12, Math.round(Number(binSlider.value) || 5)));
    binVal.textContent = String(binCount);
    activeBinIdx = null;
    void run(true);
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-sv]").forEach((b) => {
    b.addEventListener("click", () => {
      viewTab = (b.dataset.sv as "charts" | "steps" | "ttest") || "charts";
      syncView();
      if (viewTab === "ttest") void run(false);
    });
  });
  bodyEl.querySelectorAll<HTMLButtonElement>("[data-spreset]").forEach((b) => {
    b.addEventListener("click", () => {
      inputEl.value = b.dataset.spreset ?? rawData;
      outlierSliderLocked = false;
      activeBinIdx = null;
      void run(false);
    });
  });
  bodyEl.querySelector("[data-srun]")!.addEventListener("click", () => {
    outlierSliderLocked = false;
    void run(false);
  });
  bodyEl.querySelector("[data-srun-t]")!.addEventListener("click", () => void run(false));
  bodyEl.querySelector("[data-ssend]")!.addEventListener("click", () => {
    void host.dropScalarToBoard("mean", Number(lastMean.toFixed(4)).toString(), w);
  });

  syncView();
  void run(false);
}

export function mountNormalWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let mode: "lte" | "between" | "gte" = "between";
  let lastPct = 68.27;
  let playing = false;
  let playRaf: number | null = null;
  let playDir: 1 | -1 = 1;
  let playLastTs = 0;
  let runningNorm = false;
  let pendingNorm = false;

  bodyEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <div class="seg-group">
        <button class="seg-btn" data-nm="lte" type="button">X ≤ x₁</button>
        <button class="seg-btn is-on" data-nm="between" type="button">x₁ ≤ X ≤ x₂</button>
        <button class="seg-btn" data-nm="gte" type="button">X ≥ x₁</button>
      </div>
      <button class="btn-subtle" data-nplay type="button" style="min-height:26px;padding:3px 9px;font-size:11px">▶ Putar</button>
    </div>
    <div class="stats-grid" data-nres></div>
    <div class="svg-frame" data-nsvg></div>
    <div class="graph-presets">
      <button class="graph-preset-chip" data-nemp="1" type="button">±1σ (68%)</button>
      <button class="graph-preset-chip" data-nemp="2" type="button">±2σ (95%)</button>
      <button class="graph-preset-chip" data-nemp="3" type="button">±3σ (99.7%)</button>
    </div>
    <div class="widget-slider-row">
      <span class="widget-slider-label">Batas x₁</span>
      <input class="widget-range" data-nx1-rng type="range" min="-3.5" max="3.5" step="0.05" value="-1" />
      <span class="widget-slider-val" data-nx1-val>-1</span>
    </div>
    <div class="widget-slider-row" data-nx2-rng-wrap>
      <span class="widget-slider-label">Batas x₂</span>
      <input class="widget-range" data-nx2-rng type="range" min="-3.5" max="3.5" step="0.05" value="1" />
      <span class="widget-slider-val" data-nx2-val>1</span>
    </div>
    <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
      <div class="graph-presets">
        <button class="graph-preset-chip" data-np="std" type="button">Standar Z</button>
        <button class="graph-preset-chip" data-np="sigma1" type="button">Rentang ±1σ</button>
        <button class="graph-preset-chip" data-np="iq" type="button">Skor IQ</button>
      </div>
      <div class="widget-num-row">
        <label class="widget-num-field">μ <input data-nmu type="number" step="any" value="0" /></label>
        <label class="widget-num-field">σ <input data-nsd type="number" step="any" value="1" /></label>
        <label class="widget-num-field">x₁ <input data-nx1 type="number" step="any" value="-1" /></label>
        <label class="widget-num-field" data-nx2w>x₂ <input data-nx2 type="number" step="any" value="1" /></label>
      </div>
      <div class="inline-form">
        <button class="btn-primary" data-nrun type="button" style="min-height:28px;padding:4px 10px">Hitung</button>
        <span class="error-text" data-nerr></span>
      </div>
    </div>
    <div class="widget-footer-actions">
      <span class="formula-note">Geser x₁ / x₂ atau tekan ▶ Putar</span>
      <button class="btn-subtle" data-nsend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu %</button>
    </div>
  `;

  const muEl = bodyEl.querySelector<HTMLInputElement>("[data-nmu]")!;
  const sdEl = bodyEl.querySelector<HTMLInputElement>("[data-nsd]")!;
  const x1El = bodyEl.querySelector<HTMLInputElement>("[data-nx1]")!;
  const x2El = bodyEl.querySelector<HTMLInputElement>("[data-nx2]")!;
  const x2Wrap = bodyEl.querySelector<HTMLElement>("[data-nx2w]")!;
  const x1Rng = bodyEl.querySelector<HTMLInputElement>("[data-nx1-rng]")!;
  const x2Rng = bodyEl.querySelector<HTMLInputElement>("[data-nx2-rng]")!;
  const x1ValEl = bodyEl.querySelector<HTMLElement>("[data-nx1-val]")!;
  const x2ValEl = bodyEl.querySelector<HTMLElement>("[data-nx2-val]")!;
  const x2RngWrap = bodyEl.querySelector<HTMLElement>("[data-nx2-rng-wrap]")!;
  const playBtn = bodyEl.querySelector<HTMLButtonElement>("[data-nplay]")!;
  const resEl = bodyEl.querySelector<HTMLElement>("[data-nres]")!;
  const svgEl = bodyEl.querySelector<HTMLElement>("[data-nsvg]")!;
  const errEl = bodyEl.querySelector<HTMLElement>("[data-nerr]")!;

  const stopPlay = () => {
    playing = false;
    playBtn.classList.remove("is-on");
    playBtn.textContent = "▶ Putar";
    if (playRaf !== null) {
      cancelAnimationFrame(playRaf);
      playRaf = null;
    }
  };
  w.onDestroy = stopPlay;

  const syncSliders = () => {
    const mu = Number(muEl.value) || 0;
    const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
    const lo = mu - 3.5 * sd;
    const hi = mu + 3.5 * sd;
    const step = Math.max(0.01, Number((sd * 0.05).toFixed(3)));
    for (const rng of [x1Rng, x2Rng]) {
      rng.min = String(lo);
      rng.max = String(hi);
      rng.step = String(step);
    }
    const v1 = Number(x1El.value);
    const v2 = Number(x2El.value);
    x1Rng.value = String(Number.isFinite(v1) ? clamp(v1, lo, hi) : mu - sd);
    x2Rng.value = String(Number.isFinite(v2) ? clamp(v2, lo, hi) : mu + sd);
    x1ValEl.textContent = Number.isFinite(v1) ? Number(v1.toFixed(2)).toString() : "-";
    x2ValEl.textContent = Number.isFinite(v2) ? Number(v2.toFixed(2)).toString() : "-";
  };

  const syncMode = () => {
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-nm]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.nm === mode);
    });
    x2Wrap.style.display = mode === "between" ? "inline-flex" : "none";
    x2RngWrap.style.display = mode === "between" ? "flex" : "none";
    syncSliders();
  };

  const run = async () => {
    if (runningNorm) {
      pendingNorm = true;
      return;
    }
    runningNorm = true;
    try {
      const mu = Number(muEl.value);
      const sd = Number(sdEl.value);
      const x1 = Number(x1El.value);
      const x2 = mode === "between" ? Number(x2El.value) : null;
      try {
        const r = await computeNormalProb(mu, sd, mode, x1, x2);
        errEl.textContent = "";
        lastPct = r.percent;
        const zLbl =
          r.mode === "between" && r.z2 !== null ? `${r.z1.toFixed(2)}..${r.z2.toFixed(2)}` : r.z1.toFixed(3);
        resEl.innerHTML = [
          ["Peluang", r.probability.toFixed(4)],
          ["Persen", `${r.percent.toFixed(2)}%`],
          ["Skor z", zLbl],
        ]
          .map(([k, v]) => `<div class="stat-pill"><div class="k">${k}</div><div class="v">${v}</div></div>`)
          .join("");
        svgEl.innerHTML = renderNormalDistSvg(r);
      } catch (e) {
        errEl.textContent = String(e);
      }
    } finally {
      runningNorm = false;
      if (pendingNorm) {
        pendingNorm = false;
        void run();
      }
    }
  };

  let offscreenPaused = false;

  const stepPlay = (ts: number) => {
    if (!playing || offscreenPaused) {
      playRaf = null;
      return;
    }
    const dt = playLastTs ? Math.min((ts - playLastTs) / 1000, 0.05) : 0.016;
    playLastTs = ts;
    const mu = Number(muEl.value) || 0;
    const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
    const lo = mu - 3 * sd;
    const hi = mu + 3 * sd;
    let next = (Number(x1El.value) || lo) + playDir * sd * 1.15 * dt;
    if (next >= hi) {
      next = hi;
      playDir = -1;
    } else if (next <= lo) {
      next = lo;
      playDir = 1;
    }
    const rounded = Number(next.toFixed(2));
    x1El.value = String(rounded);
    x1Rng.value = String(rounded);
    x1ValEl.textContent = String(rounded);
    void run();
    playRaf = requestAnimationFrame(stepPlay);
  };

  w.setOffscreenPaused = (paused: boolean) => {
    if (offscreenPaused === paused) return;
    offscreenPaused = paused;
    if (paused) {
      if (playRaf !== null) {
        cancelAnimationFrame(playRaf);
        playRaf = null;
      }
    } else if (playing && playRaf === null) {
      playLastTs = 0;
      playRaf = requestAnimationFrame(stepPlay);
    }
  };

  playBtn.addEventListener("click", () => {
    if (playing) {
      stopPlay();
      return;
    }
    if (mode === "between") {
      mode = "lte";
      syncMode();
    }
    playing = true;
    playLastTs = 0;
    playBtn.classList.add("is-on");
    playBtn.textContent = "⏸ Jeda";
    playRaf = requestAnimationFrame(stepPlay);
  });

  x1Rng.addEventListener("input", () => {
    stopPlay();
    const v = Number(Number(x1Rng.value).toFixed(2));
    x1El.value = String(v);
    x1ValEl.textContent = String(v);
    void run();
  });

  x2Rng.addEventListener("input", () => {
    stopPlay();
    const v = Number(Number(x2Rng.value).toFixed(2));
    x2El.value = String(v);
    x2ValEl.textContent = String(v);
    void run();
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-nemp]").forEach((b) => {
    b.addEventListener("click", () => {
      stopPlay();
      const k = Number(b.dataset.nemp) || 1;
      const mu = Number(muEl.value) || 0;
      const sd = Math.max(0.01, Math.abs(Number(sdEl.value)) || 1);
      mode = "between";
      x1El.value = String(Number((mu - k * sd).toFixed(2)));
      x2El.value = String(Number((mu + k * sd).toFixed(2)));
      syncMode();
      void run();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-nm]").forEach((b) => {
    b.addEventListener("click", () => {
      stopPlay();
      mode = (b.dataset.nm as "lte" | "between" | "gte") || "between";
      syncMode();
      void run();
    });
  });
  bodyEl.querySelectorAll<HTMLButtonElement>("[data-np]").forEach((b) => {
    b.addEventListener("click", () => {
      stopPlay();
      const p = b.dataset.np;
      if (p === "std") {
        muEl.value = "0"; sdEl.value = "1"; mode = "lte"; x1El.value = "1.96";
      } else if (p === "sigma1") {
        muEl.value = "0"; sdEl.value = "1"; mode = "between"; x1El.value = "-1"; x2El.value = "1";
      } else if (p === "iq") {
        muEl.value = "100"; sdEl.value = "15"; mode = "gte"; x1El.value = "130";
      }
      syncMode();
      void run();
    });
  });
  bodyEl.querySelector("[data-nrun]")!.addEventListener("click", () => {
    stopPlay();
    syncSliders();
    void run();
  });
  bodyEl.querySelector("[data-nsend]")!.addEventListener("click", () => {
    void host.dropScalarToBoard("p", `${lastPct.toFixed(2)}%`, w);
  });

  // Drag handler for Normal distribution x1/x2 markers.
  let dragNormHandle: "x1" | "x2" | null = null;
  const applyNormPointerX = (clientX: number) => {
    if (!dragNormHandle) return;
    const svg = svgEl.querySelector<SVGSVGElement>("svg.norm-interactive-svg");
    if (!svg) return;
    const nb = (svg.dataset.nbounds ?? "").split(",").map(Number);
    if (nb.length !== 7 || nb.some((n) => !Number.isFinite(n))) return;
    const [mu, sd, zMin, zMax, padL, padR, vbW] = nb;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0) return;
    const vx = ((clientX - rect.left) / rect.width) * vbW;
    const plotW = vbW - padL - padR;
    const z = clamp(zMin + ((vx - padL) / plotW) * (zMax - zMin), -3.5, 3.5);
    const xVal = Number((mu + z * sd).toFixed(2));
    if (dragNormHandle === "x1") {
      x1El.value = String(xVal);
      x1Rng.value = String(xVal);
      x1ValEl.textContent = String(xVal);
    } else {
      x2El.value = String(xVal);
      x2Rng.value = String(xVal);
      x2ValEl.textContent = String(xVal);
    }
    void run();
  };
  svgEl.addEventListener("pointerdown", (pe) => {
    const hEl = (pe.target as Element | null)?.closest<SVGElement>("[data-norm-handle]");
    if (!hEl) return;
    const key = hEl.dataset.normHandle as "x1" | "x2" | undefined;
    if (key !== "x1" && key !== "x2") return;
    pe.stopPropagation();
    stopPlay();
    dragNormHandle = key;
    try {
      svgEl.setPointerCapture(pe.pointerId);
    } catch {
      // ignore
    }
    applyNormPointerX(pe.clientX);
  });
  svgEl.addEventListener("pointermove", (pe) => {
    if (!dragNormHandle) return;
    applyNormPointerX(pe.clientX);
  });
  const endNormDrag = () => {
    dragNormHandle = null;
  };
  svgEl.addEventListener("pointerup", endNormDrag);
  svgEl.addEventListener("pointercancel", endNormDrag);

  syncMode();
  void run();
}

export function mountRegressionWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  const DEFAULT_PTS: [number, number][] = [
    [1, 3.1],
    [2, 4.9],
    [3, 7.2],
    [4, 8.8],
    [5, 11.1],
  ];
  let degree = 1;
  let showResiduals = true;
  let showSquares = false;
  let lastR2 = 0.99;
  let points: [number, number][] = DEFAULT_PTS.map(([x, y]) => [x, y]);
  let runningReg = false;
  let pendingReg = false;
  let dragPtIdx: number | null = null;
  let dragBounds: number[] | null = null;

  const formatPts = (pts: [number, number][]) =>
    pts.map(([x, y]) => `${Number(x.toFixed(2))}, ${Number(y.toFixed(2))}`).join("\n");

  bodyEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <div class="seg-group">
        <button class="seg-btn is-on" data-rd="1" type="button">Linear</button>
        <button class="seg-btn" data-rd="2" type="button">Kuadrat</button>
        <button class="seg-btn" data-rd="3" type="button">Kubik</button>
      </div>
      <div style="display:flex;gap:4px">
        <button class="btn-subtle is-on" data-rres type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Tampilkan garis galat (residual)">Galat</button>
        <button class="btn-subtle" data-rsq type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Tampilkan kotak kuadrat terkecil (Least Squares)">Kotak²</button>
        <button class="btn-subtle" data-rreset type="button" style="min-height:26px;padding:3px 7px;font-size:11px" title="Kembalikan titik awal">Reset</button>
      </div>
    </div>
    <div data-req style="overflow-x:auto"></div>
    <div class="svg-frame" data-rsvg></div>
    <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
      <textarea class="text-area" data-rinput>${formatPts(points)}</textarea>
      <div class="inline-form">
        <button class="btn-primary" data-rrun type="button" style="min-height:28px;padding:4px 10px">Hitung Regresi</button>
        <span class="error-text" data-rerr></span>
      </div>
    </div>
    <div class="widget-footer-actions">
      <span class="formula-note">Seret titik, ketuk ruang kosong (+titik), klik 2× hapus</span>
      <button class="btn-subtle" data-rsend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu R²</button>
    </div>
  `;

  const inpEl = bodyEl.querySelector<HTMLTextAreaElement>("[data-rinput]")!;
  const eqEl = bodyEl.querySelector<HTMLElement>("[data-req]")!;
  const svgEl = bodyEl.querySelector<HTMLElement>("[data-rsvg]")!;
  const errEl = bodyEl.querySelector<HTMLElement>("[data-rerr]")!;
  const resBtn = bodyEl.querySelector<HTMLButtonElement>("[data-rres]")!;
  const sqBtn = bodyEl.querySelector<HTMLButtonElement>("[data-rsq]")!;

  const clientToData = (
    svg: SVGSVGElement,
    bounds: number[],
    clientX: number,
    clientY: number,
  ): [number, number] | null => {
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const [loX, hiX, loY, hiY, padL, padR, padT, padB, vbW = 440, vbH = 228] = bounds;
    const vx = ((clientX - rect.left) / rect.width) * vbW;
    const vy = ((clientY - rect.top) / rect.height) * vbH;
    const plotW = vbW - padL - padR;
    const plotH = vbH - padT - padB;
    if (vx < padL - 8 || vx > vbW - padR + 8 || vy < padT - 8 || vy > vbH - padB + 8) {
      return null;
    }
    const x = loX + ((vx - padL) / plotW) * (hiX - loX);
    const y = hiY - ((vy - padT) / plotH) * (hiY - loY);
    return [Number(x.toFixed(2)), Number(y.toFixed(2))];
  };

  const run = async (fromTextarea = false) => {
    if (runningReg) {
      pendingReg = true;
      return;
    }
    runningReg = true;
    try {
      if (fromTextarea) {
        points = inpEl.value
          .split(/\n+/)
          .map((line) => line.split(/[\s,;]+/).map(Number))
          .filter((pair) => pair.length >= 2 && Number.isFinite(pair[0]) && Number.isFinite(pair[1]))
          .map((pair) => [pair[0], pair[1]]);
      }
      try {
        const reg = await computeRegression(points, degree);
        errEl.textContent = "";
        lastR2 = reg.r_squared;
        const terms = reg.coefficients
          .map((c, i) =>
            i === 0 ? c.toFixed(3) : `${c >= 0 ? "+" : ""}${c.toFixed(3)}x${i > 1 ? `^${i}` : ""}`,
          )
          .join(" ");
        eqEl.innerHTML = renderKatexHtml(`y = ${terms} \\quad (R^2 = ${reg.r_squared.toFixed(4)})`);
        svgEl.innerHTML = renderScatterRegressionSvg(points, reg, showResiduals, showSquares, dragPtIdx);
      } catch (e) {
        errEl.textContent = String(e);
      }
    } finally {
      runningReg = false;
      if (pendingReg) {
        pendingReg = false;
        void run(false);
      }
    }
  };

  svgEl.addEventListener("pointerdown", (pe) => {
    const svg = svgEl.querySelector<SVGSVGElement>("svg.reg-interactive-svg");
    if (!svg) return;
    const bounds = (svg.dataset.bounds ?? "").split(",").map(Number);
    if (bounds.length < 8 || bounds.some((n) => !Number.isFinite(n))) return;

    const hitPt = (pe.target as Element | null)?.closest<SVGElement>("[data-reg-pt]");
    if (hitPt) {
      const idx = Number(hitPt.dataset.regPt);
      if (Number.isFinite(idx) && idx >= 0 && idx < points.length) {
        pe.stopPropagation();
        dragPtIdx = idx;
        dragBounds = bounds;
        try {
          svgEl.setPointerCapture(pe.pointerId);
        } catch {
          // ignore
        }
        void run(false);
      }
      return;
    }

    // Clicking empty plot area adds a new data point.
    const mapped = clientToData(svg, bounds, pe.clientX, pe.clientY);
    if (mapped) {
      pe.stopPropagation();
      points.push(mapped);
      inpEl.value = formatPts(points);
      void run(false);
    }
  });

  svgEl.addEventListener("pointermove", (pe) => {
    if (dragPtIdx === null || !dragBounds) return;
    const svg = svgEl.querySelector<SVGSVGElement>("svg.reg-interactive-svg");
    if (!svg) return;
    const mapped = clientToData(svg, dragBounds, pe.clientX, pe.clientY);
    if (!mapped) return;
    points[dragPtIdx] = mapped;
    inpEl.value = formatPts(points);
    void run(false);
  });

  const stopPtDrag = () => {
    if (dragPtIdx !== null) {
      dragPtIdx = null;
      dragBounds = null;
      void run(false);
    }
  };
  svgEl.addEventListener("pointerup", stopPtDrag);
  svgEl.addEventListener("pointercancel", stopPtDrag);

  svgEl.addEventListener("dblclick", (de) => {
    const hitPt = (de.target as Element | null)?.closest<SVGElement>("[data-reg-pt]");
    if (!hitPt) return;
    const idx = Number(hitPt.dataset.regPt);
    if (Number.isFinite(idx) && points.length > degree + 1) {
      de.stopPropagation();
      points.splice(idx, 1);
      inpEl.value = formatPts(points);
      void run(false);
    }
  });

  resBtn.addEventListener("click", () => {
    showResiduals = !showResiduals;
    resBtn.classList.toggle("is-on", showResiduals);
    void run(false);
  });

  sqBtn.addEventListener("click", () => {
    showSquares = !showSquares;
    sqBtn.classList.toggle("is-on", showSquares);
    void run(false);
  });

  bodyEl.querySelector("[data-rreset]")!.addEventListener("click", () => {
    points = DEFAULT_PTS.map(([x, y]) => [x, y]);
    inpEl.value = formatPts(points);
    void run(false);
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-rd]").forEach((b) => {
    b.addEventListener("click", () => {
      degree = Number(b.dataset.rd) || 1;
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-rd]").forEach((btn) => {
        btn.classList.toggle("is-on", Number(btn.dataset.rd) === degree);
      });
      void run(false);
    });
  });
  bodyEl.querySelector("[data-rrun]")!.addEventListener("click", () => void run(true));
  bodyEl.querySelector("[data-rsend]")!.addEventListener("click", () => {
    void host.dropScalarToBoard("R2", Number(lastR2.toFixed(4)).toString(), w);
  });
  void run(false);
}

export function mountTTestWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let rawData = "78, 82, 85, 79, 88, 91, 84, 86, 80, 87";
  let mu0 = 80;
  let alpha = 0.05;
  let lastRes: Awaited<ReturnType<typeof computeTTest>> | null = null;
  let reqSeq = 0;

  bodyEl.innerHTML = `
    <div class="geo2d-toolbar">
      <div class="seg-group" role="group" aria-label="Taraf signifikansi alpha">
        <button class="seg-btn" data-tt-alpha="0.1" type="button">α = 0.10</button>
        <button class="seg-btn is-on" data-tt-alpha="0.05" type="button">α = 0.05</button>
        <button class="seg-btn" data-tt-alpha="0.01" type="button">α = 0.01</button>
      </div>
      <div class="graph-presets">
        <button class="graph-preset-chip" data-tt-preset="nilai" type="button">Nilai Kelas</button>
        <button class="graph-preset-chip" data-tt-preset="berat" type="button">Berat Kemasan</button>
      </div>
    </div>

    <div class="geo2d-svg-wrap" data-tt-svg></div>

    <div class="widget-slider-row">
      <span class="widget-slider-label">Hipotesis μ₀</span>
      <input class="widget-range" data-tt-mu-rng type="range" min="0" max="140" step="0.5" value="80" />
      <input class="solid3d-num-inp" data-tt-mu-num type="number" step="any" value="80" title="Ketik nilai μ₀" />
    </div>

    <div class="solid3d-metrics" data-tt-metrics></div>

    <div class="widget-editor ${w.editing ? "" : "is-closed"}" data-w-editor>
      <div class="formula-note">Data sampel (pisahkan dengan koma atau spasi):</div>
      <textarea class="text-input" data-tt-data rows="2" style="width:100%;font-family:var(--font-mono);font-size:12px">${rawData}</textarea>
    </div>

    <div class="widget-footer-actions">
      <span class="formula-note" data-tt-ci>Uji-t 1 sampel dua arah</span>
      <button class="btn-subtle" data-tt-drop="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Kartu t-hitung</button>
    </div>
  `;

  const svgEl = bodyEl.querySelector<HTMLElement>("[data-tt-svg]")!;
  const metricsEl = bodyEl.querySelector<HTMLElement>("[data-tt-metrics]")!;
  const ciEl = bodyEl.querySelector<HTMLElement>("[data-tt-ci]")!;
  const muRng = bodyEl.querySelector<HTMLInputElement>("[data-tt-mu-rng]")!;
  const muNum = bodyEl.querySelector<HTMLInputElement>("[data-tt-mu-num]")!;
  const dataTa = bodyEl.querySelector<HTMLTextAreaElement>("[data-tt-data]")!;

  const parseNums = (s: string): number[] =>
    s
      .split(/[\s,;]+/)
      .map((x) => Number(x.replace(",", ".")))
      .filter((v) => Number.isFinite(v));

  const refresh = () => {
    const vals = parseNums(rawData);
    if (vals.length < 2) {
      svgEl.innerHTML = `<div class="formula-note" style="padding:16px">Masukkan minimal 2 angka sampel untuk uji-t.</div>`;
      return;
    }
    const mySeq = ++reqSeq;
    void computeTTest(vals, mu0)
      .then((res) => {
        if (mySeq !== reqSeq) return;
        lastRes = res;
        const tCrit = studentTCrit(res.df, alpha);
        svgEl.innerHTML = renderTDistSvg(res, alpha);
        const reject = res.p_value_two_tailed < alpha;
        metricsEl.innerHTML = `
          <div class="solid3d-metric">
            <span class="solid3d-metric-lbl">Statistik t &amp; Kritis</span>
            <div class="solid3d-metric-val">${renderKatexHtml(`t = ${res.t_stat.toFixed(3)}`)}</div>
            <span class="solid3d-metric-sub">±t_kritis = ±${tCrit.toFixed(2)} (df=${res.df})</span>
          </div>
          <div class="solid3d-metric">
            <span class="solid3d-metric-lbl">p-value (2 arah)</span>
            <div class="solid3d-metric-val">${renderKatexHtml(`p = ${res.p_value_two_tailed < 0.0001 ? "< 0.0001" : res.p_value_two_tailed.toFixed(4)}`)}</div>
            <span class="solid3d-metric-sub">${reject ? "Signifikan (Tolak H₀)" : "Tidak signifikan"}</span>
          </div>
          <div class="solid3d-metric">
            <span class="solid3d-metric-lbl">Mean &amp; SD Sampel</span>
            <div class="solid3d-metric-val">${renderKatexHtml(`\\bar{x} = ${res.mean.toFixed(2)}`)}</div>
            <span class="solid3d-metric-sub">s = ${res.sample_std_dev.toFixed(2)} · n = ${res.count}</span>
          </div>
        `;
        ciEl.textContent = `IK 95%: [${res.ci95_low.toFixed(2)}, ${res.ci95_high.toFixed(2)}]`;
      })
      .catch((err) => {
        svgEl.innerHTML = `<div class="formula-note" style="padding:12px">${escapeHtml(String(err))}</div>`;
      });
  };

  const refitMu = (val: number) => {
    const r = computeAdaptiveSliderRange(Math.max(Math.abs(val), 20), 120, 0.5);
    muRng.min = String(val < 0 ? -r.max : 0);
    muRng.max = String(r.max);
    muRng.step = String(r.step);
    muRng.value = String(val);
  };

  muRng.addEventListener("input", () => {
    mu0 = Number(muRng.value);
    muNum.value = String(mu0);
    refresh();
  });
  muRng.addEventListener("change", () => refitMu(mu0));
  muNum.addEventListener("input", () => {
    const v = Number(muNum.value);
    if (!Number.isFinite(v)) return;
    mu0 = v;
    muRng.value = String(v);
    refresh();
  });
  muNum.addEventListener("change", () => refitMu(mu0));

  dataTa.addEventListener("input", () => {
    rawData = dataTa.value;
    refresh();
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-alpha]").forEach((btn) => {
    btn.addEventListener("click", () => {
      alpha = Number(btn.dataset.ttAlpha ?? 0.05);
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-alpha]").forEach((b) => {
        b.classList.toggle("is-on", Number(b.dataset.ttAlpha) === alpha);
      });
      refresh();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-tt-preset]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (btn.dataset.ttPreset === "berat") {
        rawData = "498, 502, 495, 504, 501, 497, 503, 499";
        mu0 = 500;
      } else {
        rawData = "78, 82, 85, 79, 88, 91, 84, 86, 80, 87";
        mu0 = 80;
      }
      dataTa.value = rawData;
      muNum.value = String(mu0);
      refitMu(mu0);
      refresh();
    });
  });

  bodyEl.querySelector("[data-tt-drop]")!.addEventListener("click", () => {
    if (!lastRes) return;
    void host.dropScalarToBoard(
      "t",
      `(${lastRes.mean.toFixed(3)} - ${mu0}) / (${lastRes.sample_std_dev.toFixed(3)} / sqrt(${lastRes.count}))`,
      w,
    );
  });

  refitMu(mu0);
  refresh();
}
