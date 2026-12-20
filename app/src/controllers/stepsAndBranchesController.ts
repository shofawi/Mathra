import {
  type MathBlock,
  type UnitVisualDto,
  evaluateUnitVisual,
  upsertBoardBlock,
} from "../bridge";
import { computeBranchCurve } from "../boardLayout";
import { computeMethodCardAccent } from "../boardTheme";
import { type BoardBranchLink } from "../canvas3Layer";
import {
  mountTrigUnitCircle,
  renderCompoundUnitDiagramHtml,
  renderUnitStaircaseSvg,
  unitKeyDisplayLabel,
} from "../svgRenderers";
import {
  CONCEPT_GRAPH,
  ICON_BACK_SVG,
  ICON_BRANCH_SVG,
  ICON_EXPORT_PNG_SVG,
  ICON_PIN_BOARD_SVG,
  renderDigitCarryBreakdownHtml,
} from "../explainer";
import { getAppSettings } from "../config/settings";
import { ICON_LINK } from "../ui/icons";
import {
  clamp,
  escapeHtml,
  renderInlineMathText,
  renderKatexHtml,
  showToast,
} from "../ui/domUtils";
import {
  type FloatingStepCard,
  STEP_ZOOM_DEFAULT,
  formatStepFontScalePct,
  mountStepPlayer,
  saveStepFontScale,
  stepFontScaleBy,
} from "../ui/stepPlayer";
import { mountStepCopyHandlers } from "../ui/stepCopyUtils";
import { classifySolverSkinKey, syncSolverSkinSlots } from "../skins";
import { copyTextToClipboard, exportStepCardSvgToPng } from "../io/clipboardAndExport";
import { type AppContext, type BoardNodeKind, type DragOverrideInfo } from "./appContext";

export function mountStepsAndBranchesController(ctx: AppContext): void {
  const { stage, spatialLayer, worldStage, boardErrEl } = ctx.dom;
  const {
    floatingSteps,
    boardWidgets,
    customBoardLinks,
    boardCardElMap,
    cardZMap,
    branchCutBtnMap,
  } = ctx.state;
  const syncStepFullscreenBackdrop = () => {
    const hasFs = floatingSteps.some((s) => s.fullscreen) || boardWidgets.some((w) => w.fullscreen);
    document.body.classList.toggle("has-step-fullscreen", hasFs);
    if (hasFs && !ctx.state.stepFsBackdrop) {
      ctx.state.stepFsBackdrop = document.createElement("div");
      ctx.state.stepFsBackdrop.className = "step-fs-backdrop";
      ctx.state.stepFsBackdrop.addEventListener("click", () => {
        for (const item of floatingSteps) {
          item.fullscreen = false;
        }
        for (const w of boardWidgets) {
          w.fullscreen = false;
        }
        renderFloatingSteps();
        ctx.actions.syncBoardWidgetsDom();
      });
      document.body.appendChild(ctx.state.stepFsBackdrop);
    } else if (!hasFs && ctx.state.stepFsBackdrop) {
      ctx.state.stepFsBackdrop.remove();
      ctx.state.stepFsBackdrop = null;
    }
  };


  const syncAllStepFontScales = () => {
    const pctText = formatStepFontScalePct(ctx.state.stepFontScale);
    document.querySelectorAll<HTMLElement>(".step-float-card").forEach((card) => {
      card.style.setProperty?.("--step-font-scale", String(ctx.state.stepFontScale));
      const pctBtn = card.querySelector<HTMLButtonElement>("[data-step-zoom-reset]");
      if (pctBtn) pctBtn.textContent = pctText;
      const decBtn = card.querySelector<HTMLButtonElement>("[data-step-zoom-dec]");
      const incBtn = card.querySelector<HTMLButtonElement>("[data-step-zoom-inc]");
      if (decBtn) decBtn.disabled = ctx.state.stepFontScale <= 0.901;
      if (incBtn) incBtn.disabled = ctx.state.stepFontScale >= 1.499;
    });
  };

  const applyStepFullscreenState = (el: HTMLElement, st: FloatingStepCard, z: number) => {
    const isFs = Boolean(st.fullscreen);
    el.classList.toggle("is-fullscreen", isFs);
    el.style.setProperty?.("--step-font-scale", String(ctx.state.stepFontScale));
    const zoomGroup = el.querySelector<HTMLElement>("[data-step-zoom-group]");
    if (zoomGroup) {
      zoomGroup.hidden = !isFs;
    }
    const fsBtn = el.querySelector<HTMLButtonElement>("[data-step-fs]");
    if (fsBtn) {
      fsBtn.textContent = isFs ? "⤡ Kecil" : "⤢ Penuh";
      fsBtn.setAttribute("title", isFs ? "Kembalikan ukuran normal" : "Perbesar layar penuh");
    }
    if (isFs) {
      if (el.parentElement !== document.body) {
        document.body.appendChild(el);
      }
      el.classList.remove("is-vector-zoom");
      (el.style as CSSStyleDeclaration & { zoom: string }).zoom = "";
      el.style.transform = "";
      el.style.zIndex = "";
      el.style.left = "";
      el.style.top = "";
    } else {
      if (el.parentElement !== worldStage) {
        worldStage.appendChild(el);
      }
      const savedZ = cardZMap.get(st.id);
      if (savedZ !== undefined) {
        el.style.zIndex = String(savedZ);
      }
      const sx = Math.round(ctx.state.canvas.worldToScreenX(st.x));
      const sy = Math.round(ctx.state.canvas.worldToScreenY(st.y));
      ctx.actions.positionWorldCard(el, sx, sy, z);
    }
  };

  const renderUnitStepRowsHtml = (steps: [string, string][]): string =>
    steps
      .map(
        ([desc, latex]) => `
        <div class="step-row">
          <span class="step-desc">${renderInlineMathText(desc)}</span>
          <div>${renderKatexHtml(latex)}</div>
        </div>`,
      )
      .join("");

  const renderUnitVisualMarkup = (expr: string, uvis: UnitVisualDto): string => {
    const pills = uvis.available_units
      .map(
        (u) =>
          `<button class="unit-target-pill${u === uvis.output_unit_key ? " active" : ""}" data-unit-pick="${escapeHtml(u)}" type="button">${escapeHtml(unitKeyDisplayLabel(u))}</button>`,
      )
      .join("");
    const stairSvg = renderUnitStaircaseSvg(
      uvis.dim_kind,
      uvis.source_units,
      uvis.output_unit_key,
    );
    const dimDiagramHtml = renderCompoundUnitDiagramHtml(uvis);
    return `
      <div class="unit-vis-root" data-unit-expr="${escapeHtml(expr)}" data-unit-target="${escapeHtml(uvis.output_unit_key)}" data-unit-latex="${escapeHtml(uvis.latex)}" data-unit-display="${escapeHtml(uvis.display)}">
        <div class="unit-vis-result-bar">
          <div class="unit-vis-result-val" data-unit-result="1">${renderKatexHtml(uvis.latex)}</div>
          <button class="btn-subtle unit-drop-ans-btn" data-unit-drop-ans="1" type="button" title="Taruh hasil dalam satuan terpilih sebagai kartu jawaban di papan">→ Kartu jawaban</button>
        </div>
        ${
          pills
            ? `<div class="unit-target-bar">
                <span class="unit-target-lbl">Hasil dalam:</span>
                <div class="unit-target-pills">${pills}</div>
              </div>`
            : ""
        }
        ${dimDiagramHtml}
        ${stairSvg ? `<div class="unit-stair-wrap" data-unit-stair="1">${stairSvg}</div>` : ""}
        <div class="steps-list" data-unit-steps-list="1">${renderUnitStepRowsHtml(uvis.steps)}</div>
        <div class="unit-vis-alt"${uvis.alt_note ? "" : " hidden"} data-unit-alt="1">${escapeHtml(uvis.alt_note ?? "")}</div>
      </div>
    `;
  };

  const mountUnitVisualCard = (el: HTMLElement, st: FloatingStepCard) => {
    const root = el.querySelector<HTMLElement>(".unit-vis-root");
    if (!root) return;
    const expr = root.dataset.unitExpr ?? "";
    if (!expr) return;

    const applyTargetUnit = async (unitKey: string) => {
      if (!unitKey) return;
      try {
        const next = await evaluateUnitVisual(expr, unitKey);
        root.dataset.unitTarget = next.output_unit_key;
        root.dataset.unitLatex = next.latex;
        root.dataset.unitDisplay = next.display;

        const resEl = root.querySelector<HTMLElement>("[data-unit-result]");
        if (resEl) resEl.innerHTML = renderKatexHtml(next.latex);

        root.querySelectorAll<HTMLButtonElement>("[data-unit-pick]").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.unitPick === next.output_unit_key);
        });

        const stairEl = root.querySelector<HTMLElement>("[data-unit-stair]");
        if (stairEl) {
          stairEl.innerHTML = renderUnitStaircaseSvg(
            next.dim_kind,
            next.source_units,
            next.output_unit_key,
          );
        }

        const listEl = root.querySelector<HTMLElement>("[data-unit-steps-list]");
        if (listEl) listEl.innerHTML = renderUnitStepRowsHtml(next.steps);

        const altEl = root.querySelector<HTMLElement>("[data-unit-alt]");
        if (altEl) {
          altEl.textContent = next.alt_note ?? "";
          altEl.hidden = !next.alt_note;
        }

        const nextTitle = `Konversi & hitung satuan = ${next.display}`;
        st.title = nextTitle;
        st.summaryText = next.display;
        st.fullStepsText = [
          `${expr} = ${next.display}`,
          ...next.steps.map(([d, l], i) => `${i + 1}. ${d}: ${l}`),
        ].join("\n");
        const titleEl = el.querySelector<HTMLElement>(".step-float-title");
        if (titleEl) titleEl.textContent = nextTitle;
        st.bodyHtml = root.outerHTML;
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    root.addEventListener("click", (ce) => {
      const target = ce.target as HTMLElement | null;
      if (!target) return;
      const pickBtn = target.closest<HTMLButtonElement>("[data-unit-pick]");
      if (pickBtn?.dataset.unitPick) {
        ce.stopPropagation();
        void applyTargetUnit(pickBtn.dataset.unitPick);
        return;
      }
      const stairRung = target.closest<Element>("[data-stair-unit]");
      const stairUnit = stairRung?.getAttribute("data-stair-unit");
      if (stairUnit) {
        ce.stopPropagation();
        void applyTargetUnit(stairUnit);
        return;
      }
      const dropBtn = target.closest<HTMLButtonElement>("[data-unit-drop-ans]");
      if (dropBtn) {
        ce.stopPropagation();
        const ansLatex = (root.dataset.unitLatex ?? "").trim() || st.summaryText;
        const srcBlock = st.sourceBlockId
          ? ctx.state.latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId)
          : undefined;
        const dropX = srcBlock ? srcBlock.x + 0.4 : st.x;
        const dropY = srcBlock ? srcBlock.y - 2.3 : st.y - 2.0;
        const ansId = `ans_${Date.now()}`;
        void upsertBoardBlock({
          id: ansId,
          x: dropX,
          y: dropY,
          label: null,
          expression: ansLatex,
          history_trail: [`satuan: ${root.dataset.unitDisplay ?? st.summaryText}`],
          on_board: true,
          is_answer: true,
          color_tag: srcBlock?.color_tag ?? null,
          source_block_id: srcBlock?.id ?? null,
        }).then((snap) => {
          ctx.actions.renderBoard(snap);
          ctx.actions.bringCardToFront(ansId);
          ctx.state.canvas.scheduleViewportSync();
          showToast(`Hasil (${unitKeyDisplayLabel(root.dataset.unitTarget ?? "")}) ditaruh ke papan`);
        });
      }
    });

    root.addEventListener("keydown", (ke) => {
      if (ke.key !== "Enter" && ke.key !== " ") return;
      const target = ke.target as Element | null;
      const stairUnit = target?.closest("[data-stair-unit]")?.getAttribute("data-stair-unit");
      if (stairUnit) {
        ke.preventDefault();
        void applyTargetUnit(stairUnit);
      }
    });
  };

  const mountStepExplainer = (el: HTMLElement, st: FloatingStepCard) => {
    type DrillEntry =
      | { kind: "concept"; id: string; mulPair?: { a: string; b: string } | null }
      | { kind: "mul_carry"; a: string; b: string };

    const drawer = el.querySelector<HTMLElement>("[data-explain-drawer]");
    if (!drawer) return;

    let stack: DrillEntry[] = [];

    const entryLabel = (entry: DrillEntry): string => {
      if (entry.kind === "mul_carry") return `Rincian ${entry.a} × ${entry.b}`;
      return CONCEPT_GRAPH[entry.id]?.title ?? entry.id;
    };

    const renderDrawer = () => {
      if (stack.length === 0) {
        drawer.hidden = true;
        return;
      }
      drawer.hidden = false;

      const current = stack[stack.length - 1];
      const crumbsHtml = stack
        .map((item, idx) => {
          const isLast = idx === stack.length - 1;
          const sep = idx > 0 ? `<span class="explain-crumb-sep">›</span>` : "";
          return `${sep}<button class="explain-crumb${isLast ? " is-active" : ""}" data-explain-crumb="${idx}" type="button">${escapeHtml(entryLabel(item))}</button>`;
        })
        .join("");

      const backBtnHtml =
        stack.length > 1
          ? `<button class="explain-icon-btn" data-explain-back="1" type="button" title="Kembali ke tingkat sebelumnya">${ICON_BACK_SVG}</button>`
          : "";

      if (current.kind === "mul_carry") {
        const boardExpr = `${current.a} * ${current.b}`;
        drawer.innerHTML = `
          <div class="explain-drawer-head">
            <div class="explain-crumbs">${backBtnHtml}${crumbsHtml}</div>
            <button class="card-menu-btn" data-explain-close="1" type="button" title="Tutup penjelasan">×</button>
          </div>
          <div class="explain-drawer-body">
            <div class="explain-sec-lbl">Rincian perkalian per digit dan simpanan</div>
            ${renderDigitCarryBreakdownHtml(current.a, current.b)}
            <div class="explain-actions-bar">
              <div class="explain-branch-row">
                <button class="explain-branch-btn" data-explain-branch="carry_rule" type="button">${ICON_BRANCH_SVG}<span>Aturan Simpanan (Carry)</span></button>
                <button class="explain-branch-btn" data-explain-branch="place_value" type="button">${ICON_BRANCH_SVG}<span>Nilai Tempat</span></button>
              </div>
              <button class="explain-pin-btn" data-explain-pin="${escapeHtml(boardExpr)}" type="button" title="Taruh perkalian ini sebagai kartu di papan">${ICON_PIN_BOARD_SVG}<span>Taruh ke papan</span></button>
            </div>
          </div>
        `;
        return;
      }

      const node = CONCEPT_GRAPH[current.id] ?? CONCEPT_GRAPH.basic_ops;
      const mulBranchHtml = current.mulPair
        ? `<button class="explain-branch-btn" data-mul-drill-a="${escapeHtml(current.mulPair.a)}" data-mul-drill-b="${escapeHtml(current.mulPair.b)}" type="button">${ICON_BRANCH_SVG}<span>Rincian ${escapeHtml(current.mulPair.a)} × ${escapeHtml(current.mulPair.b)} (simpanan)</span></button>`
        : "";
      const branchesHtml =
        mulBranchHtml +
        node.branches
          .map((bid) => CONCEPT_GRAPH[bid])
          .filter((b): b is NonNullable<typeof b> => Boolean(b))
          .map(
            (b) =>
              `<button class="explain-branch-btn" data-explain-branch="${escapeHtml(b.id)}" type="button">${ICON_BRANCH_SVG}<span>${escapeHtml(b.title)}</span></button>`,
          )
          .join("");

      const pinBtnHtml = node.boardExpr
        ? `<button class="explain-pin-btn" data-explain-pin="${escapeHtml(node.boardExpr)}" type="button" title="Taruh contoh konsep ini sebagai kartu di papan">${ICON_PIN_BOARD_SVG}<span>Taruh ke papan</span></button>`
        : "";

      drawer.innerHTML = `
        <div class="explain-drawer-head">
          <div class="explain-crumbs">${backBtnHtml}${crumbsHtml}</div>
          <button class="card-menu-btn" data-explain-close="1" type="button" title="Tutup penjelasan">×</button>
        </div>
        <div class="explain-drawer-body">
          <div class="explain-qa-grid">
            <div class="explain-qa-box">
              <span class="explain-sec-lbl">Apa ini?</span>
              <p>${escapeHtml(node.what)}</p>
            </div>
            <div class="explain-qa-box">
              <span class="explain-sec-lbl">Kenapa bisa begitu?</span>
              <p>${escapeHtml(node.why)}</p>
            </div>
          </div>
          <div class="explain-example-box">
            <span class="explain-sec-lbl">Contoh ringkas</span>
            <div class="explain-example-math">${renderKatexHtml(node.exampleLatex)}</div>
            <span class="explain-example-note">${escapeHtml(node.exampleNote)}</span>
          </div>
          <div class="explain-actions-bar">
            ${
              branchesHtml
                ? `<div class="explain-branch-group">
                    <span class="explain-sec-lbl">Masih bingung? Pecah lebih dasar:</span>
                    <div class="explain-branch-row">${branchesHtml}</div>
                  </div>`
                : `<span class="explain-leaf-note">Ini sudah konsep paling dasar.</span>`
            }
            ${pinBtnHtml}
          </div>
        </div>
      `;
    };

    el.addEventListener("click", (ce) => {
      const target = ce.target as HTMLElement | null;
      if (!target) return;

      const mulDrill = target.closest<HTMLButtonElement>("[data-mul-drill-a]");
      if (mulDrill?.dataset.mulDrillA && mulDrill.dataset.mulDrillB) {
        ce.stopPropagation();
        stack.push({
          kind: "mul_carry",
          a: mulDrill.dataset.mulDrillA,
          b: mulDrill.dataset.mulDrillB,
        });
        renderDrawer();
        return;
      }

      const mulBtn = target.closest<HTMLButtonElement>("[data-mul-branch-a]");
      if (mulBtn?.dataset.mulBranchA && mulBtn.dataset.mulBranchB) {
        ce.stopPropagation();
        stack = [
          { kind: "mul_carry", a: mulBtn.dataset.mulBranchA, b: mulBtn.dataset.mulBranchB },
        ];
        renderDrawer();
        drawer.scrollIntoView({ block: "nearest", behavior: "smooth" });
        return;
      }

      const branchBtn = target.closest<HTMLButtonElement>("[data-explain-branch]");
      if (branchBtn?.dataset.explainBranch) {
        ce.stopPropagation();
        const nextId = branchBtn.dataset.explainBranch;
        if (CONCEPT_GRAPH[nextId]) {
          stack.push({ kind: "concept", id: nextId });
          renderDrawer();
        }
        return;
      }

      const crumbBtn = target.closest<HTMLButtonElement>("[data-explain-crumb]");
      if (crumbBtn?.dataset.explainCrumb !== undefined) {
        ce.stopPropagation();
        const idx = Number(crumbBtn.dataset.explainCrumb);
        if (Number.isInteger(idx) && idx >= 0 && idx < stack.length) {
          stack = stack.slice(0, idx + 1);
          renderDrawer();
        }
        return;
      }

      if (target.closest("[data-explain-back]")) {
        ce.stopPropagation();
        if (stack.length > 1) {
          stack.pop();
          renderDrawer();
        }
        return;
      }

      if (target.closest("[data-explain-close]")) {
        ce.stopPropagation();
        stack = [];
        renderDrawer();
        return;
      }

      const pinBtn = target.closest<HTMLButtonElement>("[data-explain-pin]");
      if (pinBtn?.dataset.explainPin) {
        ce.stopPropagation();
        const expr = pinBtn.dataset.explainPin;
        const newId = `exp_${Date.now()}`;
        void upsertBoardBlock({
          id: newId,
          x: st.x + 1.2,
          y: st.y - 2.4,
          label: null,
          expression: expr,
          history_trail: ["cabang penjelasan"],
          on_board: true,
          is_answer: false,
        }).then((snap) => {
          ctx.actions.renderBoard(snap);
          ctx.actions.bringCardToFront(newId, true);
          ctx.state.canvas.scheduleViewportSync();
          showToast("Cabang penjelasan ditaruh ke papan");
        });
      }
    });
  };

  const getBranchCutLayer = () => document.getElementById("branch-cut-layer") ?? spatialLayer;

  const cancelConnectMode = () => {
    ctx.state.pendingConnectSource = null;
    spatialLayer.classList.remove("is-connect-picking");
    ctx.state.connectBannerEl?.remove();
    ctx.state.connectBannerEl = null;
  };

  const addCustomBoardLink = (
    fromKind: BoardNodeKind,
    fromId: string,
    toKind: BoardNodeKind,
    toId: string,
    announce = true,
  ) => {
    if (fromKind === toKind && fromId === toId) {
      if (announce) showToast("Pilih kartu atau widget lain sebagai tujuan.");
      return false;
    }
    const exists = customBoardLinks.some(
      (l) =>
        (l.fromKind === fromKind && l.fromId === fromId && l.toKind === toKind && l.toId === toId) ||
        (l.fromKind === toKind && l.fromId === toId && l.toKind === fromKind && l.toId === fromId),
    );
    if (exists) {
      if (announce) showToast("Jalur di antara kedua elemen ini sudah ada.");
      return false;
    }
    customBoardLinks.push({
      id: `lnk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      fromKind,
      fromId,
      toKind,
      toId,
    });
    syncStepCardThemesAndBranches();
    ctx.actions.scheduleSessionSave();
    if (announce) showToast("Jalur cahaya tersambung.");
    return true;
  };

  const startConnectMode = (kind: BoardNodeKind, id: string, label: string) => {
    ctx.actions.closeOverlay();
    cancelConnectMode();
    ctx.state.pendingConnectSource = { kind, id, label };
    spatialLayer.classList.add("is-connect-picking");
    const banner = document.createElement("div");
    banner.id = "connect-mode-banner";
    banner.className = "connect-mode-banner";
    banner.innerHTML = `
      <span class="connect-dot"></span>
      <span>Ketuk kartu atau widget tujuan dari <strong>${escapeHtml(label.slice(0, 26))}</strong></span>
      <button type="button" class="btn-subtle connect-cancel-btn" data-cancel-connect>Batal</button>
    `;
    banner.querySelector("[data-cancel-connect]")?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      cancelConnectMode();
    });
    stage.appendChild(banner);
    ctx.state.connectBannerEl = banner;
  };

  // Capture clicks during connect mode to link cards, step cards, or widgets.
  spatialLayer.addEventListener(
    "pointerdown",
    (pe) => {
      if (!ctx.state.pendingConnectSource) return;
      const t = pe.target as HTMLElement | null;
      if (!t || t.closest(".branch-cut-pill")) return;
      const cardEl = t.closest<HTMLElement>(".board-card[data-id]");
      const stepEl = t.closest<HTMLElement>(".step-float-card[data-step-id]");
      const widEl = t.closest<HTMLElement>(".board-widget-card[data-widget-id]");
      if (cardEl?.dataset.id) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = ctx.state.pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "block", cardEl.dataset.id, true);
      } else if (stepEl?.dataset.stepId) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = ctx.state.pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "step", stepEl.dataset.stepId, true);
      } else if (widEl?.dataset.widgetId) {
        pe.preventDefault();
        pe.stopPropagation();
        const src = ctx.state.pendingConnectSource;
        cancelConnectMode();
        addCustomBoardLink(src.kind, src.id, "widget", widEl.dataset.widgetId, true);
      }
    },
    true,
  );

  document.addEventListener("keydown", (ke) => {
    if (ke.key === "Escape" && ctx.state.pendingConnectSource) {
      cancelConnectMode();
    }
  });

  const openNeonColorPopover = (
    anchorEl: HTMLElement,
    currentTag: string | null | undefined,
    onPick: (tag: string | null) => void,
  ) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "context-menu neon-color-pop";
    const opts: { id: string | null; label: string; sw: string }[] = [
      { id: null, label: "Bawaan", sw: "transparent" },
      { id: "cyan", label: "Biru", sw: "#0284c7" },
      { id: "emerald", label: "Hijau", sw: "#10b981" },
      { id: "amber", label: "Kuning", sw: "#f59e0b" },
      { id: "rose", label: "Pink", sw: "#ec4899" },
      { id: "violet", label: "Ungu", sw: "#8b5cf6" },
    ];
    const isHex = Boolean(currentTag && /^#[0-9a-fA-F]{6}$/.test(currentTag));
    pop.innerHTML = `<div class="ctx-color-row">
      <span class="ctx-color-lbl">Neon</span>
      ${opts
        .map(
          (o) =>
            `<button type="button" class="ctx-color-dot ${(currentTag ?? null) === o.id ? "is-on" : ""} ${o.id === null ? "is-none" : ""}" data-np-color="${o.id ?? ""}" style="--dot:${o.sw}" title="${o.label}" aria-label="Warna ${o.label}"></button>`,
        )
        .join("")}
      <label class="ctx-color-custom ${isHex ? "is-on" : ""}" title="Warna neon kustom"><input type="color" data-np-hex value="${escapeHtml(isHex ? currentTag! : "#38bdf8")}" aria-label="Warna neon kustom" /><span>+</span></label>
    </div>`;
    pop.querySelectorAll<HTMLButtonElement>("[data-np-color]").forEach((b) => {
      b.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const tag = b.dataset.npColor || null;
        ctx.actions.closeOverlay();
        onPick(tag);
      });
    });
    const hexInp = pop.querySelector<HTMLInputElement>("[data-np-hex]");
    hexInp?.addEventListener("click", (ce) => ce.stopPropagation());
    hexInp?.addEventListener("change", (ev) => {
      const hex = (ev.target as HTMLInputElement).value;
      ctx.actions.closeOverlay();
      onPick(hex);
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    document.body.appendChild(pop);
    const r = anchorEl.getBoundingClientRect();
    const pRect = pop.getBoundingClientRect();
    pop.style.left = `${Math.round(clamp(r.left - pRect.width * 0.4, 10, Math.max(10, window.innerWidth - pRect.width - 12)))}px`;
    pop.style.top = `${Math.round(clamp(r.bottom + 6, 56, Math.max(56, window.innerHeight - pRect.height - 12)))}px`;
    ctx.state.activeOverlay = pop;
  };

  const detachAnswerCardLink = async (ansBlock: MathBlock) => {
    try {
      const next = await upsertBoardBlock({
        ...ansBlock,
        source_block_id: null,
        color_tag: null,
      });
      ctx.actions.renderBoard(next);
      showToast("Jalur jawaban diputus. Kartu hasil kini mandiri.");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  const toggleStepCardLink = (st: FloatingStepCard) => {
    const srcExists = Boolean(
      st.sourceBlockId &&
        ctx.state.latestSnapshot?.blocks.some((b) => b.id === st.sourceBlockId && b.on_board),
    );
    if (!st.linkDetached) {
      st.linkDetached = true;
      showToast("Jalur diputus. Kartu metode kini mandiri.");
    } else if (srcExists) {
      st.linkDetached = false;
      showToast("Jalur disambungkan kembali ke soal.");
    } else {
      showToast("Kartu soal asalnya sudah tidak ada di papan.");
      return;
    }
    syncStepCardThemesAndBranches();
  };

  const applyMethodCardTheme = (el: HTMLElement, st: FloatingStepCard) => {
    const srcBlock = st.sourceBlockId
      ? ctx.state.latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId && b.on_board)
      : undefined;
    const isLinked = Boolean(srcBlock && !st.linkDetached);
    const linkBtn = el.querySelector<HTMLButtonElement>("[data-step-link]");
    const colorDot = el.querySelector<HTMLElement>("[data-step-color] .w-color-dot");
    const effectiveTag = st.colorTag ?? (isLinked && srcBlock ? srcBlock.color_tag : null);

    if (isLinked || st.colorTag) {
      const acc = computeMethodCardAccent(effectiveTag, ctx.state.currentTheme);
      el.classList.add("is-linked-source");
      el.classList.toggle("has-source-color", acc.isCustom);
      el.style.setProperty?.("--step-accent-border", acc.border);
      el.style.setProperty?.("--step-accent-shadow", acc.shadow);
      el.style.setProperty?.("--step-header-tint", acc.headerTint);
      el.style.setProperty?.("--step-title-color", acc.titleColor);
      el.style.setProperty?.("--step-beam-color", acc.beamColor);
      if (colorDot) colorDot.style.background = acc.beamColor;
    } else {
      el.classList.remove("is-linked-source", "has-source-color");
      el.style.removeProperty?.("--step-accent-border");
      el.style.removeProperty?.("--step-accent-shadow");
      el.style.removeProperty?.("--step-header-tint");
      el.style.removeProperty?.("--step-title-color");
      el.style.removeProperty?.("--step-beam-color");
      if (colorDot) colorDot.style.background = "";
    }
    if (linkBtn) {
      if (isLinked && srcBlock) {
        linkBtn.hidden = false;
        linkBtn.classList.add("is-linked");
        linkBtn.classList.remove("is-detached");
        linkBtn.textContent = "Terhubung";
        linkBtn.setAttribute("title", "Klik untuk memutus jalur dari soal");
      } else if (srcBlock && st.linkDetached) {
        linkBtn.hidden = false;
        linkBtn.classList.remove("is-linked");
        linkBtn.classList.add("is-detached");
        linkBtn.textContent = "Mandiri";
        linkBtn.setAttribute("title", "Klik untuk menyambung lagi ke soal");
      } else {
        linkBtn.hidden = true;
      }
    }
  };

  const syncStepCardThemesAndBranches = (
    dragOverride?: DragOverrideInfo,
    skipThemeApply = false,
  ) => {
    const z = ctx.actions.getCardZoom();
    const links: BoardBranchLink[] = [];
    const activeCutIds = new Set<string>();
    const cutLayer = getBranchCutLayer();

    const { stepCardElMap, cardDimCache } = ctx.state;
    const allowLayoutRead = !skipThemeApply;

    for (const st of floatingSteps) {
      const el =
        stepCardElMap.get(st.id) ??
        document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(st.id)}"]`);
      if (!el) continue;
      if (!skipThemeApply) {
        applyMethodCardTheme(el, st);
      }

      if (!getAppSettings().showBranchLinks || st.linkDetached || st.fullscreen || !st.sourceBlockId) {
        continue;
      }
      const srcBlock = ctx.state.latestSnapshot?.blocks.find((b) => b.id === st.sourceBlockId && b.on_board);
      const srcEl = srcBlock ? boardCardElMap.get(srcBlock.id) : undefined;
      if (!srcBlock || !srcEl) continue;

      const srcSx =
        dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
          ? dragOverride.sx
          : Math.round(ctx.state.canvas.worldToScreenX(srcBlock.x));
      const srcSy =
        dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
          ? dragOverride.sy
          : Math.round(ctx.state.canvas.worldToScreenY(srcBlock.y));
      const dstSx =
        dragOverride?.kind === "step" && dragOverride.id === st.id
          ? dragOverride.sx
          : Math.round(ctx.state.canvas.worldToScreenX(st.x));
      const dstSy =
        dragOverride?.kind === "step" && dragOverride.id === st.id
          ? dragOverride.sy
          : Math.round(ctx.state.canvas.worldToScreenY(st.y));

      const srcDim = cardDimCache.get(`block:${srcBlock.id}`, srcEl, 178, 82, allowLayoutRead);
      const dstDim = cardDimCache.get(`step:${st.id}`, el, 320, 220, allowLayoutRead);
      const srcW = Math.max(srcDim.w, 118) * z;
      const srcH = Math.max(srcDim.h, 54) * z;
      const dstW = Math.max(dstDim.w, 220) * z;
      const dstH = Math.max(dstDim.h, 110) * z;

      const curve = computeBranchCurve(
        { x: srcSx, y: srcSy, w: srcW, h: srcH },
        { x: dstSx, y: dstSy, w: dstW, h: dstH },
      );
      const acc = computeMethodCardAccent(srcBlock.color_tag, ctx.state.currentTheme);

      links.push({
        id: st.id,
        x1: curve.x1,
        y1: curve.y1,
        cx1: curve.cx1,
        cy1: curve.cy1,
        cx2: curve.cx2,
        cy2: curve.cy2,
        x2: curve.x2,
        y2: curve.y2,
        color: acc.beamColor,
        glow: acc.beamGlow,
      });

      activeCutIds.add(st.id);
      let cutBtn = branchCutBtnMap.get(st.id);
      if (!cutBtn) {
        cutBtn = document.createElement("button");
        cutBtn.type = "button";
        cutBtn.className = "branch-cut-pill";
        cutBtn.dataset.cutStepId = st.id;
        cutBtn.title = "Putus jalur dari soal";
        cutBtn.setAttribute("aria-label", "Putus jalur dari soal");
        cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
        cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        cutBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          const targetStep = floatingSteps.find((item) => item.id === st.id);
          if (targetStep && !targetStep.linkDetached) {
            toggleStepCardLink(targetStep);
          }
        });
        cutLayer.appendChild(cutBtn);
        branchCutBtnMap.set(st.id, cutBtn);
      }
      cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
      cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
    }

    // Also render detachable luminous branches for direct answer cards (`Tampilkan jawaban` / `source_block_id`).
    if (getAppSettings().showBranchLinks && ctx.state.latestSnapshot) {
      for (const ansBlock of ctx.state.latestSnapshot.blocks) {
        if (!ansBlock.on_board || !ansBlock.source_block_id) continue;
        const srcBlock = ctx.state.latestSnapshot.blocks.find(
          (b) => b.id === ansBlock.source_block_id && b.on_board,
        );
        const srcEl = srcBlock ? boardCardElMap.get(srcBlock.id) : undefined;
        const dstEl = boardCardElMap.get(ansBlock.id);
        if (!srcBlock || !srcEl || !dstEl) continue;

        const srcSx =
          dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
            ? dragOverride.sx
            : Math.round(ctx.state.canvas.worldToScreenX(srcBlock.x));
        const srcSy =
          dragOverride?.kind === "block" && dragOverride.id === srcBlock.id
            ? dragOverride.sy
            : Math.round(ctx.state.canvas.worldToScreenY(srcBlock.y));
        const dstSx =
          dragOverride?.kind === "block" && dragOverride.id === ansBlock.id
            ? dragOverride.sx
            : Math.round(ctx.state.canvas.worldToScreenX(ansBlock.x));
        const dstSy =
          dragOverride?.kind === "block" && dragOverride.id === ansBlock.id
            ? dragOverride.sy
            : Math.round(ctx.state.canvas.worldToScreenY(ansBlock.y));

        const srcDim = cardDimCache.get(`block:${srcBlock.id}`, srcEl, 178, 82, allowLayoutRead);
        const dstDim = cardDimCache.get(`block:${ansBlock.id}`, dstEl, 178, 82, allowLayoutRead);
        const srcW = Math.max(srcDim.w, 118) * z;
        const srcH = Math.max(srcDim.h, 54) * z;
        const dstW = Math.max(dstDim.w, 118) * z;
        const dstH = Math.max(dstDim.h, 54) * z;

        const curve = computeBranchCurve(
          { x: srcSx, y: srcSy, w: srcW, h: srcH },
          { x: dstSx, y: dstSy, w: dstW, h: dstH },
        );
        const acc = computeMethodCardAccent(ansBlock.color_tag ?? srcBlock.color_tag, ctx.state.currentTheme);
        const cutKey = `ans:${ansBlock.id}`;

        links.push({
          id: cutKey,
          x1: curve.x1,
          y1: curve.y1,
          cx1: curve.cx1,
          cy1: curve.cy1,
          cx2: curve.cx2,
          cy2: curve.cy2,
          x2: curve.x2,
          y2: curve.y2,
          color: acc.beamColor,
          glow: acc.beamGlow,
        });

        activeCutIds.add(cutKey);
        let cutBtn = branchCutBtnMap.get(cutKey);
        if (!cutBtn) {
          cutBtn = document.createElement("button");
          cutBtn.type = "button";
          cutBtn.className = "branch-cut-pill";
          cutBtn.dataset.cutAnswerId = ansBlock.id;
          cutBtn.title = "Putus jalur jawaban dari soal";
          cutBtn.setAttribute("aria-label", "Putus jalur jawaban dari soal");
          cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
          cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
          cutBtn.addEventListener("click", (ce) => {
            ce.stopPropagation();
            const liveAns = ctx.state.latestSnapshot?.blocks.find((b) => b.id === ansBlock.id);
            if (liveAns && liveAns.source_block_id) {
              void detachAnswerCardLink(liveAns);
            }
          });
          cutLayer.appendChild(cutBtn);
          branchCutBtnMap.set(cutKey, cutBtn);
        }
        cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
        cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
      }
    }

    // Refresh Neon colors on all widgets (skip during interactive pan/zoom) and draw universal custom board links.
    if (!skipThemeApply) {
      for (const w of boardWidgets) {
        if (w.el) ctx.actions.applyWidgetColorVars(w.el, w);
      }
    }

    const resolveNodeVisual = (kind: BoardNodeKind, id: string) => {
      if (kind === "block") {
        const b = ctx.state.latestSnapshot?.blocks.find((x) => x.id === id && x.on_board);
        const el = b ? boardCardElMap.get(b.id) : undefined;
        if (!b || !el) return null;
        const sx =
          dragOverride?.kind === "block" && dragOverride.id === b.id
            ? dragOverride.sx
            : Math.round(ctx.state.canvas.worldToScreenX(b.x));
        const sy =
          dragOverride?.kind === "block" && dragOverride.id === b.id
            ? dragOverride.sy
            : Math.round(ctx.state.canvas.worldToScreenY(b.y));
        const dim = cardDimCache.get(`block:${b.id}`, el, 178, 82, allowLayoutRead);
        return {
          rect: {
            x: sx,
            y: sy,
            w: Math.max(dim.w, 118) * z,
            h: Math.max(dim.h, 54) * z,
          },
          colorTag: b.color_tag ?? null,
        };
      }
      if (kind === "step") {
        const st = floatingSteps.find((x) => x.id === id && !x.fullscreen);
        const el = st
          ? stepCardElMap.get(st.id) ??
            document.querySelector<HTMLElement>(
              `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
            )
          : null;
        if (!st || !el) return null;
        const sx =
          dragOverride?.kind === "step" && dragOverride.id === st.id
            ? dragOverride.sx
            : Math.round(ctx.state.canvas.worldToScreenX(st.x));
        const sy =
          dragOverride?.kind === "step" && dragOverride.id === st.id
            ? dragOverride.sy
            : Math.round(ctx.state.canvas.worldToScreenY(st.y));
        const srcBlk =
          st.sourceBlockId && !st.linkDetached
            ? ctx.state.latestSnapshot?.blocks.find((x) => x.id === st.sourceBlockId && x.on_board)
            : undefined;
        const dim = cardDimCache.get(`step:${st.id}`, el, 320, 220, allowLayoutRead);
        return {
          rect: {
            x: sx,
            y: sy,
            w: Math.max(dim.w, 220) * z,
            h: Math.max(dim.h, 110) * z,
          },
          colorTag: st.colorTag ?? srcBlk?.color_tag ?? null,
        };
      }
      const w = boardWidgets.find((x) => x.id === id && !x.fullscreen);
      if (!w || !w.el) return null;
      const sx =
        dragOverride?.kind === "widget" && dragOverride.id === w.id
          ? dragOverride.sx
          : Math.round(ctx.state.canvas.worldToScreenX(w.x));
      const sy =
        dragOverride?.kind === "widget" && dragOverride.id === w.id
          ? dragOverride.sy
          : Math.round(ctx.state.canvas.worldToScreenY(w.y));
      const dim = cardDimCache.get(`widget:${w.id}`, w.el, 390, 260, allowLayoutRead);
      return {
        rect: {
          x: sx,
          y: sy,
          w: Math.max(dim.w, 260) * z,
          h: Math.max(dim.h, 160) * z,
        },
        colorTag: w.colorTag ?? ctx.actions.defaultWidgetColorTag(w.kind),
      };
    };

    if (getAppSettings().showBranchLinks) {
      for (const lnk of customBoardLinks) {
        const fromInfo = resolveNodeVisual(lnk.fromKind, lnk.fromId);
        const toInfo = resolveNodeVisual(lnk.toKind, lnk.toId);
        if (!fromInfo || !toInfo) continue;

        const curve = computeBranchCurve(fromInfo.rect, toInfo.rect);
        const acc = computeMethodCardAccent(fromInfo.colorTag ?? toInfo.colorTag, ctx.state.currentTheme);
        const cutKey = `custom:${lnk.id}`;

        links.push({
          id: cutKey,
          x1: curve.x1,
          y1: curve.y1,
          cx1: curve.cx1,
          cy1: curve.cy1,
          cx2: curve.cx2,
          cy2: curve.cy2,
          x2: curve.x2,
          y2: curve.y2,
          color: acc.beamColor,
          glow: acc.beamGlow,
        });

        activeCutIds.add(cutKey);
        let cutBtn = branchCutBtnMap.get(cutKey);
        if (!cutBtn) {
          cutBtn = document.createElement("button");
          cutBtn.type = "button";
          cutBtn.className = "branch-cut-pill";
          cutBtn.dataset.cutCustomId = lnk.id;
          cutBtn.title = "Putus jalur cahaya";
          cutBtn.setAttribute("aria-label", "Putus jalur cahaya");
          cutBtn.innerHTML = `<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`;
          cutBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
          cutBtn.addEventListener("click", (ce) => {
            ce.stopPropagation();
            const idx = customBoardLinks.findIndex((item) => item.id === lnk.id);
            if (idx >= 0) {
              customBoardLinks.splice(idx, 1);
              syncStepCardThemesAndBranches();
              ctx.actions.scheduleSessionSave();
              showToast("Jalur cahaya diputus.");
            }
          });
          cutLayer.appendChild(cutBtn);
          branchCutBtnMap.set(cutKey, cutBtn);
        }
        cutBtn.style.setProperty?.("--branch-pill-color", acc.beamColor);
        cutBtn.style.transform = `translate3d(${Math.round(curve.midX)}px, ${Math.round(curve.midY)}px, 0)`;
      }
    }

    for (const [id, btn] of Array.from(branchCutBtnMap.entries())) {
      if (!activeCutIds.has(id)) {
        btn.remove();
        branchCutBtnMap.delete(id);
      }
    }

    ctx.state.canvas.setBranchLinks(links);
  };

  const renderFloatingSteps = () => {
    const activeIds = new Set(floatingSteps.map((s) => s.id));
    document.querySelectorAll<HTMLElement>(".step-float-card[data-step-id]").forEach((el) => {
      const sid = el.dataset.stepId ?? "";
      if (!activeIds.has(sid)) {
        el.remove();
        ctx.state.stepCardElMap.delete(sid);
        ctx.state.cardDimCache.delete(`step:${sid}`);
      }
    });

    const z = ctx.actions.getCardZoom();
    for (const st of floatingSteps) {
      const existing =
        ctx.state.stepCardElMap.get(st.id) ??
        document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(st.id)}"]`);
      if (existing) {
        ctx.state.stepCardElMap.set(st.id, existing);
        applyStepFullscreenState(existing, st, z);
        continue;
      }

      const el = document.createElement("div");
      el.className = "step-float-card";
      el.dataset.stepId = st.id;
      ctx.state.topCardZ += 1;
      cardZMap.set(st.id, ctx.state.topCardZ);
      el.style.zIndex = String(ctx.state.topCardZ);
      const initSx = Math.round(ctx.state.canvas.worldToScreenX(st.x));
      const initSy = Math.round(ctx.state.canvas.worldToScreenY(st.y));
      ctx.actions.positionWorldCard(el, initSx, initSy, z);
      el.innerHTML = `
        <div class="step-float-head">
          <div class="step-float-title-wrap">
            <span class="step-float-title">${st.title}</span>
            <button class="step-link-pill" data-step-link="1" type="button" hidden></button>
          </div>
          <div class="step-float-actions">
            <div class="step-zoom-group" data-step-zoom-group="1" hidden>
              <button class="btn-subtle step-zoom-btn" data-step-zoom-dec="1" type="button" title="Perkecil teks langkah">A−</button>
              <button class="btn-subtle step-zoom-pct" data-step-zoom-reset="1" type="button" title="Kembalikan ukuran standar">${formatStepFontScalePct(ctx.state.stepFontScale)}</button>
              <button class="btn-subtle step-zoom-btn" data-step-zoom-inc="1" type="button" title="Perbesar teks langkah">A+</button>
            </div>
            <button class="btn-subtle w-icon-btn" data-step-color="1" type="button" title="Ganti warna neon"><span class="w-color-dot"></span></button>
            <button class="btn-subtle w-icon-btn" data-step-connect="1" type="button" title="Hubungkan ke kartu atau widget lain">${ICON_LINK}</button>
            ${st.bodyHtml.includes("<svg") ? `<button class="btn-subtle step-png-btn" data-step-png="1" type="button" title="Simpan visual ke gambar PNG">${ICON_EXPORT_PNG_SVG}<span>PNG</span></button>` : ""}
            <button class="btn-subtle step-copy-btn" data-step-copy="1" type="button" title="Salin hasil akhir">Salin</button>
            <button class="btn-subtle step-fs-btn" data-step-fs="1" type="button" title="Perbesar layar penuh">⤢ Penuh</button>
            <button class="card-menu-btn" data-step-close="1" type="button" title="Tutup">×</button>
          </div>
        </div>
        <div class="step-scroll-body">
          <div class="explain-drawer" data-explain-drawer="1" hidden></div>
          ${st.bodyHtml}
        </div>
      `;
      syncSolverSkinSlots(el, classifySolverSkinKey(st.title, st.summaryText).key);

      const stepColorBtn = el.querySelector<HTMLButtonElement>("[data-step-color]");
      if (stepColorBtn) {
        stepColorBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        stepColorBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          openNeonColorPopover(stepColorBtn, st.colorTag, (tag) => {
            st.colorTag = tag;
            syncStepCardThemesAndBranches();
          });
        });
      }

      const stepConnectBtn = el.querySelector<HTMLButtonElement>("[data-step-connect]");
      if (stepConnectBtn) {
        stepConnectBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        stepConnectBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          startConnectMode("step", st.id, st.title);
        });
      }

      const linkBtn = el.querySelector<HTMLButtonElement>("[data-step-link]");
      if (linkBtn) {
        linkBtn.addEventListener("pointerdown", (pe) => pe.stopPropagation());
        linkBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          toggleStepCardLink(st);
        });
      }

      const pngBtn = el.querySelector("[data-step-png]");
      if (pngBtn) {
        pngBtn.addEventListener("click", (ce) => {
          ce.stopPropagation();
          void exportStepCardSvgToPng(el, st.title);
        });
      }

      el.querySelector("[data-step-zoom-dec]")?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        ctx.state.stepFontScale = saveStepFontScale(stepFontScaleBy(ctx.state.stepFontScale, -1));
        syncAllStepFontScales();
      });
      el.querySelector("[data-step-zoom-inc]")?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        ctx.state.stepFontScale = saveStepFontScale(stepFontScaleBy(ctx.state.stepFontScale, 1));
        syncAllStepFontScales();
      });
      el.querySelector("[data-step-zoom-reset]")?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        ctx.state.stepFontScale = saveStepFontScale(STEP_ZOOM_DEFAULT);
        syncAllStepFontScales();
      });

      el.querySelector("[data-step-copy]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        void copyTextToClipboard(st.summaryText, "Hasil langkah disalin");
      });

      el.querySelector("[data-step-fs]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const nextFs = !st.fullscreen;
        if (nextFs) {
          for (const other of floatingSteps) {
            if (other.id !== st.id) other.fullscreen = false;
          }
        }
        st.fullscreen = nextFs;
        renderFloatingSteps();
      });

      el.querySelector("[data-step-close]")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const idx = floatingSteps.findIndex((item) => item.id === st.id);
        if (idx >= 0) floatingSteps.splice(idx, 1);
        renderFloatingSteps();
        ctx.actions.refreshLatestButtonState();
      });

      el.addEventListener("contextmenu", (ce) => {
        ce.preventDefault();
        ce.stopPropagation();
        ctx.actions.closeOverlay();
        const menu = document.createElement("div");
        menu.className = "context-menu";
        menu.style.left = `${clamp(ce.clientX, 10, window.innerWidth - 240)}px`;
        menu.style.top = `${clamp(ce.clientY, 60, window.innerHeight - 160)}px`;
        const addStepItem = (label: string, fn: () => void, danger = false) => {
          const b = document.createElement("button");
          b.type = "button";
          b.className = danger ? "ctx-item danger" : "ctx-item";
          b.textContent = label;
          b.addEventListener("click", () => {
            ctx.actions.closeOverlay();
            fn();
          });
          menu.appendChild(b);
        };
        addStepItem("Salin hasil akhir", () => {
          void copyTextToClipboard(st.summaryText, "Hasil akhir disalin");
        });
        addStepItem("Salin semua langkah", () => {
          void copyTextToClipboard(st.fullStepsText, "Semua langkah disalin");
        });
        if (st.sourceBlockId) {
          addStepItem(st.linkDetached ? "Sambung lagi ke soal" : "Putus jalur dari soal", () => {
            toggleStepCardLink(st);
          });
        }
        addStepItem(
          "Tutup langkah",
          () => {
            const idx = floatingSteps.findIndex((item) => item.id === st.id);
            if (idx >= 0) floatingSteps.splice(idx, 1);
            renderFloatingSteps();
          },
          true,
        );
        document.body.appendChild(menu);
        ctx.state.activeOverlay = menu;
      });

      let startX = 0;
      let startY = 0;
      let origSx = initSx;
      let origSy = initSy;
      let dragZ = 1;
      let moving = false;

      el.addEventListener("pointerdown", () => {
        if (!st.fullscreen) {
          ctx.actions.bringCardToFront(st.id);
        }
      });

      const headEl = el.querySelector<HTMLElement>(".step-float-head") ?? el;
      headEl.addEventListener("pointerdown", (pe) => {
        if (st.fullscreen) return;
        if ((pe.target as HTMLElement).closest("button")) return;
        pe.stopPropagation();
        ctx.actions.bringCardToFront(st.id);
        try {
          headEl.setPointerCapture(pe.pointerId);
        } catch {
          // ignore if capture unsupported
        }
        startX = pe.clientX;
        startY = pe.clientY;
        origSx = Math.round(ctx.state.canvas.worldToScreenX(st.x));
        origSy = Math.round(ctx.state.canvas.worldToScreenY(st.y));
        dragZ = ctx.actions.getCardZoom();
        moving = true;
        document.body.classList.add("is-card-dragging");
        el.classList.add("dragging");
      });
      headEl.addEventListener("pointermove", (pe) => {
        if (!moving || st.fullscreen) return;
        const dx = pe.clientX - startX;
        const dy = pe.clientY - startY;
        const nsx = origSx + dx;
        const nsy = origSy + dy;
        ctx.actions.positionWorldCard(el, nsx, nsy, dragZ, true);
        st.x = ctx.state.canvas.screenToWorldX(nsx);
        st.y = ctx.state.canvas.screenToWorldY(nsy);
        syncStepCardThemesAndBranches({ kind: "step", id: st.id, sx: nsx, sy: nsy }, true);
      });
      const stopStepDrag = () => {
        if (!moving) return;
        moving = false;
        el.classList.remove("dragging");
        document.body.classList.remove("is-card-dragging");
        ctx.actions.positionWorldCard(el, ctx.state.canvas.worldToScreenX(st.x), ctx.state.canvas.worldToScreenY(st.y), ctx.actions.getCardZoom(), false);
        syncStepCardThemesAndBranches();
      };
      headEl.addEventListener("pointerup", stopStepDrag);
      headEl.addEventListener("pointercancel", stopStepDrag);

      worldStage.appendChild(el);
      ctx.state.stepCardElMap.set(st.id, el);
      ctx.state.cardDimCache.observe(`step:${st.id}`, el, 360, 280);
      applyStepFullscreenState(el, st, z);
      syncAllStepFontScales();
      const trigRoot = el.querySelector<HTMLElement>(".trig-vis-root");
      if (trigRoot) {
        mountTrigUnitCircle(trigRoot);
      }
      mountUnitVisualCard(el, st);
      mountStepExplainer(el, st);
      mountStepPlayer(el, st);
      mountStepCopyHandlers(
        el,
        () => st.title,
        () => st.fullStepsText || st.summaryText,
      );
    }
    syncStepFullscreenBackdrop();
    syncStepCardThemesAndBranches();
    requestAnimationFrame(() => syncStepCardThemesAndBranches());
  };


  ctx.actions.syncStepFullscreenBackdrop = syncStepFullscreenBackdrop;
  ctx.actions.renderUnitVisualMarkup = renderUnitVisualMarkup;
  ctx.actions.cancelConnectMode = cancelConnectMode;
  ctx.actions.addCustomBoardLink = addCustomBoardLink;
  ctx.actions.startConnectMode = startConnectMode;
  ctx.actions.openNeonColorPopover = openNeonColorPopover;
  ctx.actions.detachAnswerCardLink = detachAnswerCardLink;
  ctx.actions.syncStepCardThemesAndBranches = syncStepCardThemesAndBranches;
  ctx.actions.renderFloatingSteps = renderFloatingSteps;

}
