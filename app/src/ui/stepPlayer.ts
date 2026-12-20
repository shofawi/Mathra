// Pemutar langkah bertahap untuk kartu penjelasan dan visualisasi interaktif.
import type { LinearStep } from "../bridge";
import { STEP_SPEED_MS, getAppSettings } from "../config/settings";
import {
  escapeHtml,
  renderInlineMathText,
  renderKatexHtml,
  renderStepMathHtml,
} from "./domUtils";
import { stepCopyIconSvgHtml } from "./stepCopyUtils";

export const STEP_ZOOM_STORAGE_KEY = "mathra_step_font_scale_v1";
export const STEP_ZOOM_PRESETS = [0.9, 1.0, 1.15, 1.3, 1.5] as const;
export const STEP_ZOOM_DEFAULT = 1.0;

export function sanitizeStepFontScale(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return STEP_ZOOM_DEFAULT;
  let best: number = STEP_ZOOM_DEFAULT;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const p of STEP_ZOOM_PRESETS) {
    const d = Math.abs(p - n);
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export function loadStepFontScale(storage?: Pick<Storage, "getItem"> | null): number {
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    if (!store) return STEP_ZOOM_DEFAULT;
    const raw = store.getItem(STEP_ZOOM_STORAGE_KEY);
    if (raw === null) return STEP_ZOOM_DEFAULT;
    return sanitizeStepFontScale(raw);
  } catch {
    return STEP_ZOOM_DEFAULT;
  }
}

export function saveStepFontScale(scale: number, storage?: Pick<Storage, "setItem"> | null): number {
  const clean = sanitizeStepFontScale(scale);
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    store?.setItem(STEP_ZOOM_STORAGE_KEY, String(clean));
  } catch {
    // ignore storage quota/privacy mode failures
  }
  return clean;
}

export function stepFontScaleBy(current: number, dir: -1 | 1): number {
  const clean = sanitizeStepFontScale(current);
  const idx = STEP_ZOOM_PRESETS.indexOf(clean as (typeof STEP_ZOOM_PRESETS)[number]);
  const nextIdx = Math.max(0, Math.min(STEP_ZOOM_PRESETS.length - 1, idx + dir));
  return STEP_ZOOM_PRESETS[nextIdx];
}

export function formatStepFontScalePct(scale: number): string {
  return `${Math.round(sanitizeStepFontScale(scale) * 100)}%`;
}
import {
  type AddSubOp,
  type FracOp,
  parseDecOpPayload,
  parseDistFactorPayload,
  parseExpLawPayload,
  parseFactCombPayload,
  parseLogLawPayload,
  parsePercentPayload,
  parseRadOpPayload,
  parseSengkedanPayload,
  parseSeriesPayload,
  renderAddSubSpotlightHtml,
  renderColumnMulSpotlightHtml,
  renderDecOpSpotlightHtml,
  renderDistFactorSpotlightHtml,
  renderExpLawsSpotlightHtml,
  renderFactCombSpotlightHtml,
  renderFractionSpotlightHtml,
  renderLogLawSpotlightHtml,
  renderPercentSpotlightHtml,
  renderPrimeTreeSpotlightHtml,
  renderRadOpSpotlightHtml,
  renderSengkedanSpotlightHtml,
  renderSeriesSpotlightHtml,
  renderSqrtSpotlightHtml,
} from "../explainer";

export interface FloatingStepCard {
  id: string;
  sourceBlockId?: string;
  linkDetached?: boolean;
  colorTag?: string | null;
  title: string;
  x: number;
  y: number;
  bodyHtml: string;
  summaryText: string;
  fullStepsText: string;
  fullscreen?: boolean;
  playerSteps?: number;
  playerCaptions?: string[];
  playerInitialized?: boolean;
  playerStepIdx?: number;
  playerShowAll?: boolean;
  playerTextExpanded?: boolean;
}

export interface RenderStepRowsOptions {
  indexed?: boolean;
  fallbackSummaryLatex?: string;
  renderMath?: (latex: string) => string;
}

export interface RenderStepsSectionOptions extends RenderStepRowsOptions {
  collapseInAllMode?: boolean;
}

/**
 * Self-contained visual stages that already display the complete algebraic trace can collapse
 * `.steps-list` behind a single toggle when `Semua` mode is active. Graph-based stages keep
 * `.steps-list` visible below the chart.
 */
export function shouldCollapseStepsInAllMode(
  outputKind: string,
  visualSubKind?: string,
): boolean {
  if (outputKind === "algebra_visual") {
    return visualSubKind === "kabataku" || visualSubKind === "spldv_elimination";
  }
  if (outputKind === "matrix_visual") {
    return visualSubKind === "det2x2" || visualSubKind === "det3x3_sarrus";
  }
  if (outputKind === "integral_visual") {
    return visualSubKind === "substitution";
  }
  return false;
}

export function renderStepRowsHtml(
  steps: ReadonlyArray<
    Pick<LinearStep, "kind" | "description" | "left_latex" | "right_latex" | "sub_steps">
  >,
  options: RenderStepRowsOptions = {},
): string {
  const indexed = options.indexed !== false;
  const renderFormula = options.renderMath ?? renderStepMathHtml;
  const renderInline = options.renderMath ?? ((latex: string) => renderKatexHtml(latex, false));

  const renderSubStepsBlock = (subSteps?: ReadonlyArray<LinearStep>): string => {
    if (!subSteps || subSteps.length === 0) return "";
    // Strict 1-level flat disclosure (max 8 rows), never tagged with `data-step-idx`.
    const flatSubs = subSteps.slice(0, 8);
    const subItems = flatSubs
      .map((sub) => {
        const subExpr =
          sub.left_latex === sub.right_latex
            ? sub.left_latex
            : `${sub.left_latex} = ${sub.right_latex}`;
        return `
          <div class="step-sub-item">
            <span class="step-sub-desc">${renderInlineMathText(sub.description, renderInline)}</span>
            <div class="step-sub-math">${renderFormula(subExpr)}</div>
          </div>`;
      })
      .join("");
    return `
      <div class="step-sub-wrap" data-step-sub-wrap="1">
        <button
          class="step-sub-toggle step-sublist-toggle"
          type="button"
          data-sp-sub-toggle="1"
          data-closed-label="Dari mana? ▾"
          data-open-label="Tutup rincian ▴"
          aria-expanded="false"
        >Dari mana? ▾</button>
        <div class="step-sublist is-collapsed" data-step-sublist="1" hidden>${subItems}</div>
      </div>`;
  };

  const copyIcon = stepCopyIconSvgHtml();
  const rows = steps
    .map((st, idx) => {
      const attrs = indexed
        ? ` data-step-idx="${idx}" data-step-kind="${escapeHtml(st.kind)}"`
        : "";
      const badge = indexed ? stepActionBadgeHtml(st.kind) : "";
      const exprLatex =
        st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`;
      const stepNum = idx + 1;
      const copyBtn = `<button class="step-row-copy-btn" type="button" data-step-item-copy="1" data-step-num="${stepNum}" data-step-desc="${escapeHtml(st.description)}" data-step-left="${escapeHtml(st.left_latex)}" data-step-right="${escapeHtml(st.right_latex)}" aria-label="Salin langkah ${stepNum}" title="Salin rumus langkah ini (Shift+Klik untuk LaTeX)">${copyIcon}</button>`;
      return `
        <div class="step-row"${attrs}>
          ${badge}
          <header class="step-row-head">
            <span class="step-desc">${renderInlineMathText(st.description, renderInline)}</span>
            ${copyBtn}
          </header>
          <div class="step-math-main">${renderFormula(exprLatex)}</div>
          ${renderSubStepsBlock(st.sub_steps)}
        </div>`;
    })
    .join("");

  if (options.fallbackSummaryLatex) {
    const attrs = indexed ? ` data-step-idx="${steps.length}" data-step-kind="Conclude"` : "";
    const stepNum = steps.length + 1;
    const copyBtn = `<button class="step-row-copy-btn" type="button" data-step-item-copy="1" data-step-num="${stepNum}" data-step-desc="Hasil akhir" data-step-left="${escapeHtml(options.fallbackSummaryLatex)}" data-step-right="${escapeHtml(options.fallbackSummaryLatex)}" aria-label="Salin langkah ${stepNum}" title="Salin rumus langkah ini (Shift+Klik untuk LaTeX)">${copyIcon}</button>`;
    return `${rows}
        <div class="step-row"${attrs}>
          <header class="step-row-head">
            <span class="step-desc">Hasil akhir</span>
            ${copyBtn}
          </header>
          <div class="step-math-main">${renderFormula(options.fallbackSummaryLatex)}</div>
        </div>`;
  }
  return rows;
}

export function renderStepsListSectionHtml(
  steps: ReadonlyArray<
    Pick<LinearStep, "kind" | "description" | "left_latex" | "right_latex" | "sub_steps">
  >,
  options: RenderStepsSectionOptions = {},
): string {
  const rowsHtml = renderStepRowsHtml(steps, options);
  const totalCount = steps.length + (options.fallbackSummaryLatex ? 1 : 0);
  if (options.collapseInAllMode && totalCount > 0) {
    return `
      <div class="steps-text-section" data-steps-collapsible="1">
        <button
          class="step-text-toggle is-hidden"
          type="button"
          data-sp-text-toggle="1"
          data-steps-count="${totalCount}"
          aria-expanded="false"
        >Rincian teks (${totalCount} langkah) ▾</button>
        <div class="steps-list" data-collapse-steps-in-all="1">${rowsHtml}</div>
      </div>`;
  }
  return `<div class="steps-list">${rowsHtml}</div>`;
}

export function stepActionBadgeHtml(kind: string): string {
  switch (kind) {
    case "MoveConstantTerm":
      return '<span class="step-move-badge move-x">⇄ Pindah ruas (tanda berbalik)</span>';
    case "MoveVariableTerm":
      return '<span class="step-move-badge move-x">⇄ Kumpulkan variabel ke kiri</span>';
    case "DivideByCoefficient":
      return '<span class="step-move-badge move-div">↓ Bagi ke bawah garis pecahan</span>';
    default:
      return "";
  }
}

export function wrapWithStepPlayer(totalSteps: number, innerHtml: string, hasCaption: boolean): string {
  if (totalSteps <= 1) return innerHtml;
  return `
    <div class="step-player-root" data-player-root="1" data-player-total="${totalSteps}">
      <div class="step-player-bar">
        <div class="step-player-btns">
          <button class="step-player-btn" data-sp-prev type="button" title="Langkah sebelumnya">◀</button>
          <button class="step-player-btn" data-sp-play type="button">Putar</button>
          <button class="step-player-btn" data-sp-next type="button" title="Langkah berikutnya">▶</button>
          <button class="step-player-btn" data-sp-all type="button">Semua</button>
          <button class="step-player-btn is-copy-all" data-sp-copy-all="1" type="button" title="Salin semua langkah">Salin</button>
        </div>
        <span class="step-player-counter" data-sp-counter>Langkah 1 / ${totalSteps}</span>
      </div>
      ${hasCaption ? '<div class="step-player-caption" data-sp-caption></div>' : ""}
      ${innerHtml}
    </div>
  `;
}

const wiredSubToggleContainers = new WeakSet<HTMLElement>();

function toggleSubListForButton(btn: HTMLButtonElement, container: HTMLElement): void {
  const wrap = btn.closest<HTMLElement>("[data-step-sub-wrap]");
  const list = wrap?.querySelector<HTMLElement>("[data-step-sublist]");
  if (!list) return;

  const scroller =
    (container.classList?.contains?.("is-fullscreen") ? container : null) ??
    container.querySelector?.<HTMLElement>(".step-scroll-body") ??
    container;
  const prevScrollTop = typeof scroller.scrollTop === "number" ? scroller.scrollTop : 0;

  const isNowOpen = Boolean(list.hidden) || list.classList.contains("is-collapsed");
  list.hidden = !isNowOpen;
  list.classList.toggle("is-collapsed", !isNowOpen);
  btn.setAttribute("aria-expanded", String(isNowOpen));
  const openLabel = btn.dataset?.openLabel || "Tutup rincian ▴";
  const closedLabel = btn.dataset?.closedLabel || "Dari mana? ▾";
  btn.textContent = isNowOpen ? openLabel : closedLabel;

  if (
    typeof scroller.scrollTop === "number" &&
    typeof scroller.scrollHeight === "number" &&
    typeof scroller.clientHeight === "number"
  ) {
    const maxTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(prevScrollTop, maxTop);
  }
}

export function mountSubStepToggles(container: HTMLElement): void {
  if (wiredSubToggleContainers.has(container)) return;
  wiredSubToggleContainers.add(container);

  if (typeof container.addEventListener === "function") {
    container.addEventListener("pointerdown", (e) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-sp-sub-toggle]")) {
        e.stopPropagation();
      }
    });

    container.addEventListener("click", (e) => {
      const target = e.target as HTMLElement | null;
      const btn = target?.closest?.<HTMLButtonElement>("[data-sp-sub-toggle]");
      if (!btn) return;
      e.stopPropagation();
      e.preventDefault();
      toggleSubListForButton(btn, container);
    });
    return;
  }

  const scope = container.querySelector?.<HTMLElement>("[data-player-root]") ?? container;
  scope.querySelectorAll?.<HTMLButtonElement>("[data-sp-sub-toggle]").forEach((btn) => {
    btn.addEventListener("pointerdown", (e) => e.stopPropagation());
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      e.preventDefault?.();
      toggleSubListForButton(btn, container);
    });
  });
}

export function mountStepPlayer(cardEl: HTMLElement, st: FloatingStepCard): void {
  mountSubStepToggles(cardEl);
  const root = cardEl.querySelector<HTMLElement>("[data-player-root]");
  if (!root) return;
  const total = Number(root.dataset.playerTotal ?? "0");
  if (total <= 1) return;

  const prevBtn = root.querySelector<HTMLButtonElement>("[data-sp-prev]");
  const playBtn = root.querySelector<HTMLButtonElement>("[data-sp-play]");
  const nextBtn = root.querySelector<HTMLButtonElement>("[data-sp-next]");
  const allBtn = root.querySelector<HTMLButtonElement>("[data-sp-all]");
  const counterEl = root.querySelector<HTMLElement>("[data-sp-counter]");
  const captionEl = root.querySelector<HTMLElement>("[data-sp-caption]");

  const rows = root.querySelectorAll<HTMLElement>(".step-row[data-step-idx]");
  const textToggleBtn = root.querySelector<HTMLButtonElement>("[data-sp-text-toggle]");
  const collapsibleList = root.querySelector<HTMLElement>("[data-collapse-steps-in-all]");
  const svgGroups = root.querySelectorAll<SVGGElement>("[data-anim-step]");
  const ivStage = root.querySelector<HTMLElement>("[data-iv-stage]");
  const ivNodes = root.querySelectorAll<Element>("[data-iv-min-step]");
  const ivExactNodes = root.querySelectorAll<Element>("[data-iv-exact-step]");
  const ivActiveStepNodes = root.querySelectorAll<Element>("[data-iv-active-steps]");
  const ivJumpBtns = root.querySelectorAll<HTMLButtonElement>("[data-stage-jump]");
  const rmModeBtns = root.querySelectorAll<HTMLButtonElement>("[data-rm-select]");
  const rmLayers = root.querySelectorAll<Element>("[data-rm-layer]");
  const rmReadoutEl = root.querySelector<HTMLElement>("[data-rm-readout-el]");
  const captions = st.playerCaptions ?? [];

  const applyRiemannMode = (modeKey: string) => {
    if (!rmLayers.length) return;
    if (ivStage) ivStage.dataset.rmActive = modeKey;
    rmLayers.forEach((layer) => {
      const k = layer.getAttribute("data-rm-layer") ?? "";
      layer.classList.toggle("rm-layer-hidden", k !== modeKey);
    });
    rmModeBtns.forEach((btn) => {
      const active = btn.dataset.rmSelect === modeKey;
      btn.classList.toggle("is-on", active);
      if (active && rmReadoutEl && btn.dataset.rmReadout) {
        rmReadoutEl.textContent = btn.dataset.rmReadout;
      }
    });
  };

  const isFirstInit = !st.playerInitialized;
  if (isFirstInit) {
    st.playerInitialized = true;
    if (getAppSettings().stepOpenMode === "all") {
      st.playerStepIdx = total - 1;
      st.playerShowAll = true;
    } else {
      st.playerStepIdx = 0;
      st.playerShowAll = false;
    }
  }

  let activeIdx = Math.max(0, Math.min(total - 1, st.playerStepIdx ?? 0));
  let showAllMode = Boolean(st.playerShowAll);
  let textExpandedInAll = Boolean(st.playerTextExpanded);
  let timer: number | null = null;

  const syncCollapsibleText = () => {
    st.playerTextExpanded = textExpandedInAll;
    if (!textToggleBtn || !collapsibleList) return;
    const count = Number(textToggleBtn.dataset.stepsCount ?? String(rows.length));
    if (showAllMode) {
      textToggleBtn.classList.remove("is-hidden");
      collapsibleList.classList.toggle("is-collapsed-in-all", !textExpandedInAll);
      textToggleBtn.setAttribute("aria-expanded", String(textExpandedInAll));
      textToggleBtn.textContent = textExpandedInAll
        ? `Sembunyikan rincian teks (${count} langkah) ▴`
        : `Rincian teks (${count} langkah) ▾`;
    } else {
      textToggleBtn.classList.add("is-hidden");
      collapsibleList.classList.remove("is-collapsed-in-all");
      textToggleBtn.setAttribute("aria-expanded", "true");
    }
  };

  const stopAuto = () => {
    if (timer !== null) {
      window.clearInterval(timer);
      timer = null;
    }
    if (playBtn) {
      playBtn.textContent = "Putar";
      playBtn.classList.remove("is-active");
    }
  };

  const applyView = (scrollIntoView = false) => {
    st.playerStepIdx = activeIdx;
    st.playerShowAll = showAllMode;
    syncCollapsibleText();

    let currentRow: HTMLElement | null = null;
    rows.forEach((row) => {
      const idx = Number(row.dataset.stepIdx ?? "0");
      const isCur = !showAllMode && idx === activeIdx;
      row.classList.toggle("is-hidden", !showAllMode && idx > activeIdx);
      row.classList.toggle("is-current", isCur);
      row.classList.toggle("is-done", showAllMode || idx < activeIdx);
      if (isCur) currentRow = row;
    });

    svgGroups.forEach((grp) => {
      const idx = Number(grp.getAttribute("data-anim-step") ?? "0");
      grp.classList.toggle("svg-step-hidden", !showAllMode && idx > activeIdx);
      grp.classList.toggle("svg-step-current", !showAllMode && idx === activeIdx);
      grp.classList.toggle("svg-step-done", !showAllMode && idx < activeIdx);
    });

    const carrySpotlightHost = root.querySelector<HTMLElement>("[data-carry-spotlight]");
    if (carrySpotlightHost?.dataset.carryA && carrySpotlightHost.dataset.carryB) {
      carrySpotlightHost.innerHTML = renderColumnMulSpotlightHtml(
        carrySpotlightHost.dataset.carryA,
        carrySpotlightHost.dataset.carryB,
        activeIdx,
        showAllMode,
      );
    }

    const addSubSpotlightHost = root.querySelector<HTMLElement>("[data-addsub-spotlight]");
    if (
      addSubSpotlightHost?.dataset.asA &&
      addSubSpotlightHost.dataset.asB &&
      addSubSpotlightHost.dataset.asOp
    ) {
      addSubSpotlightHost.innerHTML = renderAddSubSpotlightHtml(
        addSubSpotlightHost.dataset.asA,
        addSubSpotlightHost.dataset.asB,
        addSubSpotlightHost.dataset.asOp as AddSubOp,
        activeIdx,
        showAllMode,
      );
    }

    const primeSpotlightHost = root.querySelector<HTMLElement>("[data-prime-spotlight]");
    if (primeSpotlightHost?.dataset.primeN) {
      primeSpotlightHost.innerHTML = renderPrimeTreeSpotlightHtml(
        Number(primeSpotlightHost.dataset.primeN),
        activeIdx,
        showAllMode,
      );
    }

    const fracSpotlightHost = root.querySelector<HTMLElement>("[data-frac-spotlight]");
    if (
      fracSpotlightHost?.dataset.fn1 &&
      fracSpotlightHost.dataset.fd1 &&
      fracSpotlightHost.dataset.fop &&
      fracSpotlightHost.dataset.fn2 &&
      fracSpotlightHost.dataset.fd2
    ) {
      fracSpotlightHost.innerHTML = renderFractionSpotlightHtml(
        Number(fracSpotlightHost.dataset.fn1),
        Number(fracSpotlightHost.dataset.fd1),
        fracSpotlightHost.dataset.fop as FracOp,
        Number(fracSpotlightHost.dataset.fn2),
        Number(fracSpotlightHost.dataset.fd2),
        activeIdx,
        showAllMode,
      );
    }

    const sqrtSpotlightHost = root.querySelector<HTMLElement>("[data-sqrt-spotlight]");
    if (sqrtSpotlightHost?.dataset.sqrtN) {
      sqrtSpotlightHost.innerHTML = renderSqrtSpotlightHtml(
        Number(sqrtSpotlightHost.dataset.sqrtN),
        activeIdx,
        showAllMode,
      );
    }

    const expLawSpotlightHost = root.querySelector<HTMLElement>("[data-explaw-spotlight]");
    if (expLawSpotlightHost?.dataset.explawPayload) {
      const spec = parseExpLawPayload(expLawSpotlightHost.dataset.explawPayload);
      if (spec) {
        expLawSpotlightHost.innerHTML = renderExpLawsSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const radSpotlightHost = root.querySelector<HTMLElement>("[data-rad-spotlight]");
    if (radSpotlightHost?.dataset.radPayload) {
      const spec = parseRadOpPayload(radSpotlightHost.dataset.radPayload);
      if (spec) {
        radSpotlightHost.innerHTML = renderRadOpSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const logSpotlightHost = root.querySelector<HTMLElement>("[data-log-spotlight]");
    if (logSpotlightHost?.dataset.logPayload) {
      const spec = parseLogLawPayload(logSpotlightHost.dataset.logPayload);
      if (spec) {
        logSpotlightHost.innerHTML = renderLogLawSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const decSpotlightHost = root.querySelector<HTMLElement>("[data-dec-spotlight]");
    if (decSpotlightHost?.dataset.decPayload) {
      const spec = parseDecOpPayload(decSpotlightHost.dataset.decPayload);
      if (spec) {
        decSpotlightHost.innerHTML = renderDecOpSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const distSpotlightHost = root.querySelector<HTMLElement>("[data-dist-spotlight]");
    if (distSpotlightHost?.dataset.distPayload) {
      const spec = parseDistFactorPayload(distSpotlightHost.dataset.distPayload);
      if (spec) {
        distSpotlightHost.innerHTML = renderDistFactorSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const factSpotlightHost = root.querySelector<HTMLElement>("[data-fact-spotlight]");
    if (factSpotlightHost?.dataset.factPayload) {
      const spec = parseFactCombPayload(factSpotlightHost.dataset.factPayload);
      if (spec) {
        factSpotlightHost.innerHTML = renderFactCombSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const sengSpotlightHost = root.querySelector<HTMLElement>("[data-sengkedan-spotlight]");
    if (sengSpotlightHost?.dataset.sengkedanPayload) {
      const spec = parseSengkedanPayload(sengSpotlightHost.dataset.sengkedanPayload);
      if (spec) {
        sengSpotlightHost.innerHTML = renderSengkedanSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const pctSpotlightHost = root.querySelector<HTMLElement>("[data-pct-spotlight]");
    if (pctSpotlightHost?.dataset.pctPayload) {
      const spec = parsePercentPayload(pctSpotlightHost.dataset.pctPayload);
      if (spec) {
        pctSpotlightHost.innerHTML = renderPercentSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const seriesSpotlightHost = root.querySelector<HTMLElement>("[data-series-spotlight]");
    if (seriesSpotlightHost?.dataset.seriesPayload) {
      const spec = parseSeriesPayload(seriesSpotlightHost.dataset.seriesPayload);
      if (spec) {
        seriesSpotlightHost.innerHTML = renderSeriesSpotlightHtml(spec, activeIdx, showAllMode);
      }
    }

    const effectiveStep = showAllMode ? total - 1 : activeIdx;
    if (ivStage) {
      const mergeStep = Number(ivStage.dataset.ivMergeStep ?? String(total - 1));
      ivStage.dataset.ivStep = String(effectiveStep);
      ivStage.classList.toggle("is-merged", effectiveStep >= mergeStep);
    }
    ivNodes.forEach((node) => {
      const minStep = Number(node.getAttribute("data-iv-min-step") ?? "0");
      node.classList.toggle("iv-hidden", effectiveStep < minStep);
      node.classList.toggle("iv-active", !showAllMode && effectiveStep === minStep);
    });
    ivExactNodes.forEach((node) => {
      const exactStep = Number(node.getAttribute("data-iv-exact-step") ?? "0");
      const match = effectiveStep === exactStep;
      node.classList.toggle("iv-hidden", !match);
      node.classList.toggle("iv-active", !showAllMode && match);
    });
    ivActiveStepNodes.forEach((node) => {
      const raw = node.getAttribute("data-iv-active-steps") ?? "";
      const list = raw
        .split(",")
        .map((s) => Number(s.trim()))
        .filter((n) => !Number.isNaN(n));
      const isActive = !showAllMode && list.includes(effectiveStep);
      const isDone = list.length > 0 && effectiveStep > Math.max(...list);
      node.classList.toggle("is-prio-active", isActive);
      node.classList.toggle("is-prio-done", isDone);
    });
    ivJumpBtns.forEach((btn) => {
      const targetStep = Number(btn.dataset.stageJump ?? "0");
      btn.classList.toggle("is-executed", effectiveStep >= targetStep);
    });
    if (rmLayers.length > 0) {
      const autoMode =
        effectiveStep >= total - 1 ? "smooth" : effectiveStep === 0 ? "4" : "16";
      applyRiemannMode(autoMode);
    }

    if (counterEl) {
      counterEl.textContent = showAllMode
        ? `Semua (${total})`
        : `Langkah ${activeIdx + 1} / ${total}`;
    }
    if (captionEl) {
      const rawCap = showAllMode ? (captions[captions.length - 1] ?? "") : (captions[activeIdx] ?? "");
      captionEl.innerHTML = renderInlineMathText(rawCap);
    }
    if (prevBtn) prevBtn.disabled = !showAllMode && activeIdx <= 0;
    if (nextBtn) nextBtn.disabled = !showAllMode && activeIdx >= total - 1;
    if (allBtn) allBtn.classList.toggle("is-active", showAllMode);

    if (
      scrollIntoView &&
      getAppSettings().autoScrollStep &&
      currentRow &&
      typeof (currentRow as HTMLElement).scrollIntoView === "function"
    ) {
      (currentRow as HTMLElement).scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  };

  const startAuto = () => {
    stopAuto();
    showAllMode = false;
    if (activeIdx >= total - 1) activeIdx = 0;
    applyView(true);
    if (playBtn) {
      playBtn.textContent = "Jeda";
      playBtn.classList.add("is-active");
    }
    const delayMs = STEP_SPEED_MS[getAppSettings().stepSpeed] ?? 1050;
    timer = window.setInterval(() => {
      if (!cardEl.isConnected) {
        stopAuto();
        return;
      }
      if (activeIdx < total - 1) {
        activeIdx += 1;
        applyView(true);
      } else {
        stopAuto();
      }
    }, delayMs);
  };

  root.querySelectorAll("button").forEach((b) => {
    b.addEventListener("pointerdown", (e) => e.stopPropagation());
  });

  prevBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = false;
    activeIdx = Math.max(0, activeIdx - 1);
    applyView(true);
  });

  nextBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = false;
    activeIdx = Math.min(total - 1, activeIdx + 1);
    applyView(true);
  });

  allBtn?.addEventListener("click", () => {
    stopAuto();
    showAllMode = !showAllMode;
    if (showAllMode) {
      textExpandedInAll = false;
    } else {
      activeIdx = 0;
    }
    applyView(false);
  });

  textToggleBtn?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!showAllMode) return;
    textExpandedInAll = !textExpandedInAll;
    syncCollapsibleText();
  });

  playBtn?.addEventListener("click", () => {
    if (timer !== null) {
      stopAuto();
    } else {
      startAuto();
    }
  });

  ivJumpBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      stopAuto();
      const targetStep = Math.min(total - 1, Number(btn.dataset.stageJump ?? "0"));
      if (!showAllMode && activeIdx >= targetStep && targetStep > 0) {
        showAllMode = false;
        activeIdx = targetStep - 1;
        applyView(false);
        window.setTimeout(() => {
          if (!cardEl.isConnected) return;
          activeIdx = targetStep;
          applyView(true);
        }, 240);
      } else {
        showAllMode = false;
        activeIdx = targetStep;
        applyView(true);
      }
    });
  });

  rmModeBtns.forEach((btn) => {
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      stopAuto();
      const modeKey = btn.dataset.rmSelect ?? "4";
      applyRiemannMode(modeKey);
    });
  });

  // Interactive Derivative Tangent Slider (`calc_diff1` & `calc_diff2`)
  const dtSlider = root.querySelector<HTMLInputElement>("[data-dt-slider]");
  if (dtSlider && ivStage && ivStage.dataset.dtSamples) {
    type DtPacked = {
      x: number;
      y: number;
      m: number;
      s2: number;
      mx: number;
      my: number;
      tx1: number;
      ty1: number;
      tx2: number;
      ty2: number;
    };
    let samples: DtPacked[] = [];
    try {
      samples = JSON.parse(ivStage.dataset.dtSamples) as DtPacked[];
    } catch {
      samples = [];
    }
    const dtVar = ivStage.dataset.dtVar ?? "x";
    const dtOrder = Number(ivStage.dataset.dtOrder ?? "1");
    const dtGrp = root.querySelector<SVGGElement>("[data-dt-grp]");
    const dtDrop = root.querySelector<SVGLineElement>("[data-dt-drop]");
    const dtTan = root.querySelector<SVGLineElement>("[data-dt-tangent]");
    const dtHalo = root.querySelector<SVGCircleElement>("[data-dt-halo]");
    const dtDot = root.querySelector<SVGCircleElement>("[data-dt-dot]");
    const dtReadout = root.querySelector<HTMLElement>("[data-dt-readout]");
    const dtTrend = root.querySelector<HTMLElement>("[data-dt-trend]");
    const dtConc = root.querySelector<HTMLElement>("[data-dt-concavity]");

    const fmtNum = (v: number) => {
      if (Math.abs(v) < 1e-3) return "0";
      return Number(v.toFixed(2)).toString();
    };
    const updateTangentAt = (idx: number) => {
      const s = samples[Math.max(0, Math.min(samples.length - 1, idx))];
      if (!s) return;
      dtDrop?.setAttribute("x1", String(s.mx));
      dtDrop?.setAttribute("y1", String(s.my));
      dtDrop?.setAttribute("x2", String(s.mx));
      dtTan?.setAttribute("x1", String(s.tx1));
      dtTan?.setAttribute("y1", String(s.ty1));
      dtTan?.setAttribute("x2", String(s.tx2));
      dtTan?.setAttribute("y2", String(s.ty2));
      dtHalo?.setAttribute("cx", String(s.mx));
      dtHalo?.setAttribute("cy", String(s.my));
      dtDot?.setAttribute("cx", String(s.mx));
      dtDot?.setAttribute("cy", String(s.my));

      const cls = s.m > 0.04 ? "is-up" : s.m < -0.04 ? "is-down" : "is-flat";
      const txt = s.m > 0.04 ? "↗ Naik" : s.m < -0.04 ? "↘ Turun" : "→ Datar";
      if (dtGrp) {
        dtGrp.classList.remove("is-up", "is-down", "is-flat");
        dtGrp.classList.add(cls);
      }
      if (dtReadout) {
        dtReadout.textContent = `${dtVar} = ${fmtNum(s.x)}  ·  m = ${fmtNum(s.m)}`;
      }
      if (dtTrend) {
        dtTrend.classList.remove("is-up", "is-down", "is-flat");
        dtTrend.classList.add(cls);
        dtTrend.textContent = txt;
      }
      if (dtOrder >= 2 && dtConc) {
        const cCls = s.s2 > 0.04 ? "is-up" : s.s2 < -0.04 ? "is-down" : "is-flat";
        const cTxt =
          s.s2 > 0.04
            ? "∪ Cekung atas (f'' > 0)"
            : s.s2 < -0.04
              ? "∩ Cekung bawah (f'' < 0)"
              : "◆ Titik belok (f'' ≈ 0)";
        dtConc.classList.remove("is-up", "is-down", "is-flat");
        dtConc.classList.add(cCls);
        dtConc.textContent = cTxt;
      }
    };

    dtSlider.addEventListener("pointerdown", (e) => e.stopPropagation());
    dtSlider.addEventListener("input", () => {
      stopAuto();
      updateTangentAt(Number(dtSlider.value));
    });
  }

  if (isFirstInit && getAppSettings().stepOpenMode === "auto") {
    startAuto();
  } else {
    applyView(false);
  }
}
