import { MathfieldElement } from "mathlive";
import {
  type MathBlock,
  applyMatrixOp,
  evaluateUnitVisual,
  generateAnswerBlock,
  generateBlockSteps,
  inspectBlockActions,
  listBlockMethods,
  loadStarterExamples,
  moveBoardBlock,
  removeBoardBlock,
  splitBoardBlock,
  upsertBoardBlock,
} from "../bridge";
import {
  formatPorogapitDisplay,
  porogapitStepCaptions,
  renderAdvancedLinalgVisual,
  renderAlgebraVisualStage,
  renderHumanVisualStage,
  renderInequalityVisualStage,
  renderIntegralVisualStage,
  renderMatrixVisualStage,
  renderPorogapitSvg,
  renderRadixVisualStage,
  renderTrigUnitCircleMarkup,
} from "../svgRenderers";
import { parsePiecewiseForCard, renderPiecewiseVisualStage } from "../ui/specialCardRenderers";
import {
  type AddSubOp,
  type FracOp,
  ICON_BRANCH_SVG,
  buildColumnMulSpotlightSteps,
  buildPrimeFactorTree,
  computeDecOp,
  computeDigitAddSub,
  computeDistFactor,
  computeExpLaws,
  computeFactComb,
  computeFractionOp,
  computeLogLaw,
  computePercentOp,
  computeRadOp,
  computeSengkedan,
  computeSeriesExpand,
  computeSqrtSimplify,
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
import {
  clamp,
  escapeHtml,
  renderStepMathHtml,
  showToast,
} from "../ui/domUtils";
import {
  renderStepRowsHtml,
  renderStepsListSectionHtml,
  shouldCollapseStepsInAllMode,
  wrapWithStepPlayer,
} from "../ui/stepPlayer";
import { type StatWidgetKind } from "../widgets";
import {
  classifyBoardPasteText,
  copyTextToClipboard,
  readTextFromClipboard,
} from "../io/clipboardAndExport";
import { type AppContext, CURVE_PALETTE } from "./appContext";

export function mountCardContextMenuController(ctx: AppContext): void {
  const { stage, spatialLayer, btnBoardBg, boardErrEl } = ctx.dom;
  const { floatingSteps, boardWidgets, curves } = ctx.state;
  const openCardContextMenu = async (block: MathBlock, clientX: number, clientY: number) => {
    ctx.actions.closeOverlay();
    const [actions, methods] = await Promise.all([
      inspectBlockActions(block.expression),
      listBlockMethods(block.expression).catch(() => []),
    ]);
    const ev = ctx.state.latestSnapshot?.evaluations[block.id];

    const isMobileSheet = window.innerWidth <= 720;
    const menu = document.createElement("div");
    menu.className = isMobileSheet
      ? "context-menu ctx-cascading is-bottom-sheet"
      : "context-menu ctx-cascading";
    const sheetHeadPreview = block.title?.trim() || block.label?.trim() || block.expression.slice(0, 42);
    if (!isMobileSheet) {
      menu.style.left = `${clamp(clientX, 10, Math.max(10, window.innerWidth - 260))}px`;
      menu.style.top = `${clamp(clientY, 58, Math.max(58, window.innerHeight - 240))}px`;
    } else {
      const sheetHead = document.createElement("div");
      sheetHead.className = "mobile-sheet-head";
      sheetHead.innerHTML = `
        <div class="mobile-sheet-handle" aria-hidden="true"></div>
        <div class="mobile-sheet-title-row">
          <span class="mobile-sheet-title">${escapeHtml(sheetHeadPreview)}</span>
          <button class="card-menu-btn" type="button" aria-label="Tutup menu">×</button>
        </div>
      `;
      sheetHead.querySelector("button")?.addEventListener("click", (ce) => {
        ce.stopPropagation();
        ctx.actions.closeOverlay();
      });
      menu.appendChild(sheetHead);
    }

    const addActionTo = (
      container: HTMLElement,
      label: string,
      onClick: () => Promise<void> | void,
      danger = false,
    ) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = danger ? "ctx-item danger" : "ctx-item";
      btn.textContent = label;
      btn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        ctx.actions.closeOverlay();
        await onClick();
      });
      container.appendChild(btn);
    };

    const addAction = (
      label: string,
      onClick: () => Promise<void> | void,
      danger = false,
    ) => addActionTo(menu, label, onClick, danger);

    const addSep = () => {
      const sep = document.createElement("div");
      sep.className = "ctx-sep";
      menu.appendChild(sep);
    };

    const allBranches: HTMLElement[] = [];
    const createBranch = (label: string, badge?: string) => {
      const branch = document.createElement("div");
      branch.className = "ctx-branch";

      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "ctx-item ctx-branch-trigger";
      trigger.innerHTML = `<span class="ctx-branch-label">${escapeHtml(label)}${badge ? ` <em class="ctx-branch-count">${escapeHtml(badge)}</em>` : ""}</span><span class="ctx-branch-caret">▸</span>`;

      const sub = document.createElement("div");
      sub.className = "ctx-submenu";

      const positionSubmenu = () => {
        if (isMobileSheet || window.innerWidth <= 640) {
          sub.classList.remove("flip-left");
          sub.style.top = "";
          return;
        }
        const mRect = menu.getBoundingClientRect();
        const tRect = trigger.getBoundingClientRect();
        const sRect = sub.getBoundingClientRect();
        const subW = Math.max(sRect.width || sub.offsetWidth || 260, 220);
        const fitsRight = mRect.right + subW + 12 <= window.innerWidth;
        sub.classList.toggle("flip-left", !fitsRight);

        // `.ctx-submenu` is positioned relative to `.ctx-branch` (whose top is `tRect.top`):
        // Shift submenu upward when near the bottom edge of the screen.
        const subH = Math.min(sRect.height || sub.scrollHeight || 220, window.innerHeight - 76);
        const minTop = 58 - tRect.top;
        const maxTop = window.innerHeight - tRect.top - subH - 12;
        const idealTop = maxTop < -4 ? Math.max(minTop, maxTop) : -4;
        sub.style.top = `${Math.round(idealTop)}px`;
      };

      const openThisBranch = () => {
        for (const other of allBranches) {
          if (other !== branch) other.classList.remove("is-open");
        }
        branch.classList.add("is-open");
        positionSubmenu();
      };

      branch.addEventListener("pointerenter", (pe) => {
        if (!isMobileSheet && pe.pointerType !== "touch" && window.innerWidth > 640) {
          openThisBranch();
        }
      });
      trigger.addEventListener("click", (ce) => {
        ce.stopPropagation();
        if (branch.classList.contains("is-open")) {
          branch.classList.remove("is-open");
        } else {
          openThisBranch();
        }
      });

      branch.appendChild(trigger);
      branch.appendChild(sub);
      menu.appendChild(branch);
      allBranches.push(branch);
      return sub;
    };

    // 0. Compact Card Color Picker (5 presets + Netral + Custom Color Picker with smooth lighting!)
    const colorRow = document.createElement("div");
    colorRow.className = "ctx-color-row";
    const cardColorOpts: { id: string | null; label: string; sw: string }[] = [
      { id: null, label: "Netral", sw: "transparent" },
      { id: "cyan", label: "Biru", sw: "#0284c7" },
      { id: "emerald", label: "Hijau", sw: "#10b981" },
      { id: "amber", label: "Kuning", sw: "#f59e0b" },
      { id: "rose", label: "Pink", sw: "#ec4899" },
      { id: "violet", label: "Ungu", sw: "#8b5cf6" },
    ];
    const isCustomCardHex = Boolean(block.color_tag && /^#[0-9a-fA-F]{6}$/.test(block.color_tag));
    colorRow.innerHTML =
      `<span class="ctx-color-lbl">Warna</span>` +
      cardColorOpts
        .map(
          (o) =>
            `<button type="button" class="ctx-color-dot ${(block.color_tag ?? null) === o.id ? "is-on" : ""} ${o.id === null ? "is-none" : ""}" data-card-color="${o.id ?? ""}" style="--dot:${o.sw}" title="${o.label}" aria-label="Warna ${o.label}"></button>`,
        )
        .join("") +
      `<label class="ctx-color-custom ${isCustomCardHex ? "is-on" : ""}" title="Pilih warna kartu kustom"><input type="color" data-card-custom-hex value="${escapeHtml(isCustomCardHex ? block.color_tag! : "#f472b6")}" aria-label="Warna kartu kustom" /><span>+</span></label>`;

    const applyBlockColorAndLinkedAnswers = async (nextTag: string | null) => {
      let snap = await upsertBoardBlock({ ...block, color_tag: nextTag });
      const linkedAnswers = snap.blocks.filter(
        (b) => b.on_board && b.is_answer && b.source_block_id === block.id,
      );
      for (const ans of linkedAnswers) {
        snap = await upsertBoardBlock({ ...ans, color_tag: nextTag });
      }
      ctx.actions.renderBoard(snap);
    };

    colorRow.querySelectorAll<HTMLButtonElement>("[data-card-color]").forEach((dotBtn) => {
      dotBtn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        const tag = dotBtn.dataset.cardColor || null;
        ctx.actions.closeOverlay();
        try {
          await applyBlockColorAndLinkedAnswers(tag);
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    });
    const customHexInp = colorRow.querySelector<HTMLInputElement>("[data-card-custom-hex]");
    customHexInp?.addEventListener("click", (ce) => ce.stopPropagation());
    customHexInp?.addEventListener("change", async (ev) => {
      const hex = (ev.target as HTMLInputElement).value;
      ctx.actions.closeOverlay();
      try {
        await applyBlockColorAndLinkedAnswers(hex);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    });
    menu.appendChild(colorRow);
    addSep();

    if (block.is_note) {
      addAction("Ganti judul", () => {
        const cardEl = spatialLayer.querySelector<HTMLElement>(
          `.board-card[data-id="${CSS.escape(block.id)}"]`,
        );
        const rect = cardEl
          ? cardEl.getBoundingClientRect()
          : new DOMRect(clientX, clientY, 220, 90);
        ctx.actions.openInlineCardTitleEditor(block, rect);
      });
      addAction("Ubah catatan", () => {
        const cardEl = spatialLayer.querySelector<HTMLElement>(
          `.board-card[data-id="${CSS.escape(block.id)}"]`,
        );
        const rect = cardEl
          ? cardEl.getBoundingClientRect()
          : new DOMRect(clientX, clientY, 220, 90);
        ctx.actions.openInlineNoteEditor(block, block.x, block.y, rect);
      });
      addAction("Duplikat catatan", async () => {
        try {
          const dupId = `note_${Date.now()}`;
          const slot = ctx.actions.findFreeWorldPos(
            { x: block.x + 1.0, y: block.y - 0.8, wPx: 250, hPx: 120 },
            { parentId: block.id, mode: "child_right", gapPx: 28 },
          );
          const next = await upsertBoardBlock({
            ...block,
            id: dupId,
            x: slot.x,
            y: slot.y,
          });
          ctx.actions.renderBoard(next);
          ctx.state.canvas.scheduleViewportSync();
          ctx.actions.markLatestBoardCard("block", dupId);
          showToast("Catatan diduplikat");
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addAction("Hubungkan ke...", () => {
        ctx.actions.startConnectMode("block", block.id, block.title?.trim() || "Catatan");
      });
      addAction("Salin teks catatan", () =>
        copyTextToClipboard(block.expression, "Teks catatan disalin"),
      );
      addSep();
      addAction(
        "Hapus",
        async () => {
          ctx.actions.renderBoard(await removeBoardBlock(block.id));
          ctx.state.canvas.scheduleViewportSync();
        },
        true,
      );
      menu.addEventListener("click", (ce) => ce.stopPropagation());
      if (isMobileSheet) {
        const backdrop = document.createElement("div");
        backdrop.className = "mobile-sheet-backdrop";
        backdrop.addEventListener("click", () => ctx.actions.closeOverlay());
        backdrop.appendChild(menu);
        document.body.appendChild(backdrop);
        ctx.state.activeOverlay = backdrop;
      } else {
        document.body.appendChild(menu);
        const mRect = menu.getBoundingClientRect();
        menu.style.left = `${Math.round(clamp(clientX, 10, Math.max(10, window.innerWidth - mRect.width - 12)))}px`;
        menu.style.top = `${Math.round(clamp(clientY, 58, Math.max(58, window.innerHeight - mRect.height - 12)))}px`;
        ctx.state.activeOverlay = menu;
      }
      return;
    }

    // 1. Primary quick actions (stay right at the top level)
    addAction("Ganti judul", () => {
      const cardEl = spatialLayer.querySelector<HTMLElement>(
        `.board-card[data-id="${CSS.escape(block.id)}"]`,
      );
      const rect = cardEl
        ? cardEl.getBoundingClientRect()
        : new DOMRect(clientX, clientY, 200, 80);
      ctx.actions.openInlineCardTitleEditor(block, rect);
    });

    addAction("Ubah isi", () => {
      const cardEl = spatialLayer.querySelector<HTMLElement>(
        `.board-card[data-id="${CSS.escape(block.id)}"]`,
      );
      const rect = cardEl
        ? cardEl.getBoundingClientRect()
        : new DOMRect(clientX, clientY, 200, 80);
      ctx.actions.openInlineCardEditor(block, rect);
    });

    addAction("Duplikat kartu", async () => {
      try {
        const dupId = `dup_${Date.now()}`;
        const slot = ctx.actions.findFreeWorldPos(
          { x: block.x + 4.4, y: block.y, wPx: 250, hPx: 120 },
          { parentId: block.id, mode: "child_right", gapPx: 28 },
        );
        const next = await upsertBoardBlock({
          id: dupId,
          x: slot.x,
          y: slot.y,
          label: null,
          title: block.title ?? null,
          color_tag: block.color_tag ?? null,
          expression: block.expression,
          history_trail: [],
          on_board: true,
          is_answer: block.is_answer ?? false,
        });
        ctx.actions.renderBoard(next);
        ctx.state.canvas.scheduleViewportSync();
        ctx.actions.markLatestBoardCard("block", dupId);
        showToast("Kartu diduplikat");
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    });

    addAction("Hubungkan ke...", () => {
      ctx.actions.startConnectMode(
        "block",
        block.id,
        block.title?.trim() || (block.is_answer ? "Kartu hasil" : "Kartu soal"),
      );
    });

    if (!block.is_answer && (ev?.status === "function_x" || /\b[xy]\b/.test(block.expression))) {
      addAction("Plot di Grafik", () => {
        void ctx.actions.plotExpressionInGraph(block.expression, false);
        showToast("Kurva dikirim ke tab Grafik");
      });
    }

    if (!block.is_answer && ev?.ok && ev.status !== "multi_var" && ev.status !== "function_x") {
      addAction("Tampilkan jawaban", async () => {
        try {
          const ansId = `ans_${Date.now()}`;
          let next = await generateAnswerBlock(block.id, ansId);
          const created = next.blocks.find((b) => b.id === ansId);
          if (created) {
            const slot = ctx.actions.findFreeWorldPos(
              { x: created.x, y: created.y, wPx: 230, hPx: 108 },
              { excludeId: ansId, parentId: block.id, mode: "child_right", gapPx: 28 },
            );
            if (Math.abs(slot.x - created.x) > 0.02 || Math.abs(slot.y - created.y) > 0.02) {
              next = await moveBoardBlock(ansId, slot.x, slot.y, true);
            }
          }
          ctx.actions.renderBoard(next);
          ctx.state.canvas.scheduleViewportSync();
          ctx.actions.markLatestBoardCard("block", ansId);
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    if (block.source_block_id) {
      addAction("Putus jalur dari soal", () => {
        void ctx.actions.detachAnswerCardLink(block);
      });
    }

    // 2. Cascading branch: Pilih cara hitung (methods)
    if (methods.length > 0 && !block.is_answer) {
      const methodsSub = createBranch("Cara hitung", `${methods.length}`);
      for (const m of methods) {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "ctx-item ctx-method";
        btn.innerHTML = `<span>${escapeHtml(m.title)}</span><span class="ctx-sub">${escapeHtml(m.subtitle)}</span>`;
        btn.addEventListener("click", async (ce) => {
          ce.stopPropagation();
          ctx.actions.closeOverlay();
          try {
            const sameSourceCount = floatingSteps.filter(
              (s) => s.sourceBlockId === block.id,
            ).length;
            let bodyHtml = "";
            let title = m.title;
            let summaryText = "";
            let fullStepsText = "";
            let playerSteps = 0;
            let playerCaptions: string[] | undefined;

            if (m.id === "unit_steps") {
              const uvis = await evaluateUnitVisual(block.expression, null);
              title = `Konversi & hitung satuan = ${uvis.display}`;
              summaryText = uvis.display;
              bodyHtml = ctx.actions.renderUnitVisualMarkup(block.expression, uvis);
              fullStepsText = [
                `${block.expression} = ${uvis.display}`,
                ...uvis.steps.map(([d, l], i) => `${i + 1}. ${d}: ${l}`),
              ].join("\n");
            } else {
            const out = await generateBlockSteps(block.expression, m.id);
            title = out.method_title;

            if (out.kind === "porogapit") {
              const displayQuot = formatPorogapitDisplay(out.formatted_quotient);
              title = `${out.method_title} = ${displayQuot}`;
              summaryText = out.formatted_quotient;
              fullStepsText = `${block.expression} = ${displayQuot}`;
              playerCaptions = porogapitStepCaptions(out.trace);
              playerSteps = playerCaptions.length;
              const absDiv = out.trace.divisor.replace(/^-/, "");
              const seenMul = new Set<string>();
              const mulBranchBtns: string[] = [];
              for (const s of out.trace.steps) {
                const d = s.quotient_digit;
                if (d <= 0) continue;
                const key = `${absDiv}x${d}`;
                if (seenMul.has(key)) continue;
                seenMul.add(key);
                if (absDiv.length >= 2 || Number(s.product) >= 10) {
                  mulBranchBtns.push(
                    `<button class="explain-branch-btn" data-mul-branch-a="${escapeHtml(absDiv)}" data-mul-branch-b="${d}" type="button" title="Lihat rincian simpanan per digit untuk ${d} × ${escapeHtml(absDiv)}">${ICON_BRANCH_SVG}<span>Rincian ${d} × ${escapeHtml(absDiv)} = ${escapeHtml(s.product)}</span></button>`,
                  );
                }
              }
              const mulStrip =
                mulBranchBtns.length > 0
                  ? `<div class="poro-mul-branches"><span class="poro-mul-lbl">Pecah perkalian per digit:</span><div class="explain-branch-row">${mulBranchBtns.join("")}</div></div>`
                  : "";
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame">${renderPorogapitSvg(out.trace, out.formatted_quotient)}</div>${mulStrip}`,
                true,
              );
            } else if (out.kind === "column_mul") {
              title = `${out.method_title} = ${out.trace.final_product}`;
              summaryText = out.trace.final_product;
              fullStepsText = `${block.expression} = ${out.trace.final_product}`;
              const spSteps = buildColumnMulSpotlightSteps(
                out.trace.multiplicand,
                out.trace.multiplier,
              );
              playerCaptions = spSteps.map((s) => s.caption);
              playerSteps = playerCaptions.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `<div class="svg-frame" data-carry-spotlight="1" data-carry-a="${escapeHtml(out.trace.multiplicand)}" data-carry-b="${escapeHtml(out.trace.multiplier)}">${renderColumnMulSpotlightHtml(out.trace.multiplicand, out.trace.multiplier, 0, false)}</div>`,
                true,
              );
            } else if (
              out.kind === "steps_list" &&
              (m.id === "add_bersusun" || m.id === "sub_bersusun")
            ) {
              const opKind: AddSubOp = m.id === "add_bersusun" ? "add" : "sub";
              const rawPair = (out.steps[0]?.left_latex || block.expression).trim();
              const pairMatch = rawPair.match(/^(\d+)\s*[+\-−]\s*(\d+)$/);
              if (pairMatch) {
                const aS = pairMatch[1];
                const bS = pairMatch[2];
                const asRes = computeDigitAddSub(aS, bS, opKind);
                title = `${out.method_title} = ${asRes.finalResult}`;
                summaryText = asRes.finalResult;
                fullStepsText = [
                  `${aS} ${opKind === "add" ? "+" : "-"} ${bS} = ${asRes.finalResult}`,
                  ...asRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = asRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-addsub-spotlight="1" data-as-a="${escapeHtml(aS)}" data-as-b="${escapeHtml(bS)}" data-as-op="${opKind}">${renderAddSubSpotlightHtml(aS, bS, opKind, 0, false)}</div>`,
                  true,
                );
              } else {
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, renderStepsListSectionHtml(out.steps), false);
                summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (
              m.id === "nt_prime_factor" &&
              (out.kind === "algebra_visual" || out.kind === "steps_list")
            ) {
              const rawNum = (ev?.ok && ev.display ? ev.display : block.expression).trim();
              const parsedN = /^\d+$/.test(rawNum) ? Number(rawNum) : NaN;
              if (Number.isInteger(parsedN) && parsedN >= 2 && parsedN <= 1_000_000_000) {
                const tree = buildPrimeFactorTree(parsedN);
                title = `Pohon Faktor Prima = ${tree.formattedPow}`;
                summaryText = tree.formattedPow;
                fullStepsText = [
                  `${tree.n} = ${tree.formattedPow}`,
                  ...tree.captions.map((c, i) => `${i + 1}. ${c}`),
                ].join("\n");
                playerCaptions = tree.captions;
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-prime-spotlight="1" data-prime-n="${tree.n}">${renderPrimeTreeSpotlightHtml(tree.n, 0, false)}</div>`,
                  true,
                );
              } else {
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, renderStepsListSectionHtml(out.steps), false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "frac_visual_op") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const fm = rawEnc.match(/^(-?\d+)\/(\d+)\s+([+\-*/])\s+(-?\d+)\/(\d+)$/);
              if (fm) {
                const n1 = Number(fm[1]);
                const d1 = Number(fm[2]);
                const fop: FracOp =
                  fm[3] === "+" ? "add" : fm[3] === "-" ? "sub" : fm[3] === "*" ? "mul" : "div";
                const n2 = Number(fm[4]);
                const d2 = Number(fm[5]);
                const fRes = computeFractionOp(n1, d1, fop, n2, d2);
                title = "Operasi Pecahan";
                summaryText = fRes.finalDisplay;
                fullStepsText = [
                  `${block.expression} = ${fRes.finalDisplay}`,
                  ...fRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = fRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-frac-spotlight="1" data-fn1="${n1}" data-fd1="${d1}" data-fop="${fop}" data-fn2="${n2}" data-fd2="${d2}">${renderFractionSpotlightHtml(n1, d1, fop, n2, d2, 0, false)}</div>`,
                  true,
                );
              } else {
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, renderStepsListSectionHtml(out.steps), false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "sqrt_simplify") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const sm = rawEnc.match(/^sqrt\((\d+)\)$/);
              const parsedN = sm ? Number(sm[1]) : NaN;
              if (Number.isInteger(parsedN) && parsedN >= 2 && parsedN <= 1_000_000_000) {
                const sRes = computeSqrtSimplify(parsedN);
                title = `Sederhanakan √${sRes.n} = ${sRes.display}`;
                summaryText = sRes.display;
                fullStepsText = [
                  `√${sRes.n} = ${sRes.display}`,
                  ...sRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = sRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-sqrt-spotlight="1" data-sqrt-n="${sRes.n}">${renderSqrtSpotlightHtml(sRes.n, 0, false)}</div>`,
                  true,
                );
              } else {
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, renderStepsListSectionHtml(out.steps), false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "exp_laws") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseExpLawPayload(rawEnc);
              if (spec) {
                const eRes = computeExpLaws(spec);
                title = `Sifat Pangkat = ${eRes.exactDisplay}`;
                summaryText = eRes.exactDisplay;
                fullStepsText = [
                  `${eRes.origExprText} = ${eRes.combinedExprText} = ${eRes.exactDisplay}`,
                  ...eRes.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = eRes.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-explaw-spotlight="1" data-explaw-payload="${escapeHtml(rawEnc)}">${renderExpLawsSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              } else {
                playerSteps = out.steps.length;
                bodyHtml = wrapWithStepPlayer(playerSteps, renderStepsListSectionHtml(out.steps), false);
                summaryText = out.summary_latex;
                fullStepsText = `${out.method_title} (${block.expression})`;
              }
            } else if (out.kind === "steps_list" && m.id === "rad_ops") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseRadOpPayload(rawEnc);
              if (spec) {
                const c = computeRadOp(spec);
                title = `Operasi Akar = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-rad-spotlight="1" data-rad-payload="${escapeHtml(rawEnc)}">${renderRadOpSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "log_laws") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseLogLawPayload(rawEnc);
              if (spec) {
                const c = computeLogLaw(spec);
                title = `Sifat Logaritma = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-log-spotlight="1" data-log-payload="${escapeHtml(rawEnc)}">${renderLogLawSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "dec_bersusun") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseDecOpPayload(rawEnc);
              if (spec) {
                const c = computeDecOp(spec);
                title = `Desimal Bersusun = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-dec-spotlight="1" data-dec-payload="${escapeHtml(rawEnc)}">${renderDecOpSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "dist_factor") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseDistFactorPayload(rawEnc);
              if (spec) {
                const c = computeDistFactor(spec);
                title = `Faktor Persekutuan = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-dist-spotlight="1" data-dist-payload="${escapeHtml(rawEnc)}">${renderDistFactorSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "fact_comb") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseFactCombPayload(rawEnc);
              if (spec) {
                const c = computeFactComb(spec);
                title = `Coret Faktorial = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-fact-spotlight="1" data-fact-payload="${escapeHtml(rawEnc)}">${renderFactCombSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "nt_sengkedan") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseSengkedanPayload(rawEnc);
              if (spec) {
                const c = computeSengkedan(spec);
                title = `Tabel Sengkedan: ${c.origText} = ${c.targetDisplay}`;
                summaryText = c.targetDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.targetDisplay} (FPB = ${spec.fpb}, KPK = ${spec.kpk})`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-sengkedan-spotlight="1" data-sengkedan-payload="${escapeHtml(rawEnc)}">${renderSengkedanSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "pct_visual") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parsePercentPayload(rawEnc);
              if (spec) {
                const c = computePercentOp(spec);
                title = `Persentase Visual = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-pct-spotlight="1" data-pct-payload="${escapeHtml(rawEnc)}">${renderPercentSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "steps_list" && m.id === "series_expand") {
              const rawEnc = (out.steps[0]?.left_latex || "").trim();
              const spec = parseSeriesPayload(rawEnc);
              if (spec) {
                const c = computeSeriesExpand(spec);
                title = `${spec.kind === "prod" ? "Uraian Produk" : "Uraian Sigma"} = ${c.exactDisplay}`;
                summaryText = c.exactDisplay;
                fullStepsText = [
                  `${c.origText} = ${c.exactDisplay}`,
                  ...c.steps.map((s, i) => `${i + 1}. ${s.caption}`),
                ].join("\n");
                playerCaptions = c.steps.map((s) => s.caption);
                playerSteps = playerCaptions.length;
                bodyHtml = wrapWithStepPlayer(
                  playerSteps,
                  `<div class="svg-frame" data-series-spotlight="1" data-series-payload="${escapeHtml(rawEnc)}">${renderSeriesSpotlightHtml(spec, 0, false)}</div>`,
                  true,
                );
              }
            } else if (out.kind === "trig_visual") {
              title = out.method_title;
              summaryText = out.result_display;
              const stepsHtml = `<div class="steps-list">${renderStepRowsHtml(out.steps, { indexed: false })}</div>`;
              bodyHtml = renderTrigUnitCircleMarkup(
                out.angle_deg,
                out.func_name,
                out.explanation,
                stepsHtml,
              );
              fullStepsText = [
                `${out.method_title} = ${out.result_display}`,
                out.explanation,
                ...out.steps.map((st, i) => `${i + 1}. ${st.description}`),
              ].join("\n");
            } else if (out.kind === "integral_visual") {
              const stageHtml = renderIntegralVisualStage(out.visual, renderStepMathHtml);
              const collapseInAllMode = shouldCollapseStepsInAllMode(
                out.kind,
                out.visual.technique,
              );
              const stepsSectionHtml = renderStepsListSectionHtml(out.steps, {
                collapseInAllMode,
              });
              playerSteps = out.steps.length;
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${stepsSectionHtml}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "inequality_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderInequalityVisualStage(
                out.visual,
                playerSteps,
                renderStepMathHtml,
              );
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps)}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "matrix_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderMatrixVisualStage(out.visual, renderStepMathHtml);
              const collapseInAllMode = shouldCollapseStepsInAllMode(out.kind, out.visual.mode);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps, { collapseInAllMode })}`,
                false,
              );
              summaryText = out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "piecewise_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderPiecewiseVisualStage(out.visual, block.expression, renderStepMathHtml);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps)}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "human_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderHumanVisualStage(out.visual, renderStepMathHtml);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps)}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "radix_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderRadixVisualStage(out.visual);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps)}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else if (out.kind === "algebra_visual") {
              playerSteps = out.steps.length;
              const stageHtml = renderAlgebraVisualStage(out.visual, renderStepMathHtml);
              const collapseInAllMode = shouldCollapseStepsInAllMode(out.kind, out.visual.mode);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${stageHtml}${renderStepsListSectionHtml(out.steps, { collapseInAllMode })}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            } else {
              const hasConclude =
                out.steps.length > 0 && out.steps[out.steps.length - 1].kind === "Conclude";
              const linalgVisualHtml = renderAdvancedLinalgVisual(m.id, block.expression);
              playerSteps = out.steps.length + (hasConclude ? 0 : 1);
              bodyHtml = wrapWithStepPlayer(
                playerSteps,
                `${linalgVisualHtml}${renderStepsListSectionHtml(out.steps, {
                  fallbackSummaryLatex: hasConclude ? undefined : out.summary_latex,
                })}`,
                false,
              );
              summaryText = ev?.ok && ev.display ? ev.display : out.summary_latex;
              fullStepsText = [
                `${out.method_title} (${block.expression})`,
                ...out.steps.map(
                  (st, i) =>
                    `${i + 1}. ${st.description}: ${st.left_latex === st.right_latex ? st.left_latex : `${st.left_latex} = ${st.right_latex}`}`,
                ),
              ].join("\n");
            }
            }

            const narrowMobile = window.innerWidth <= 720;
            const estW = narrowMobile ? Math.min(340, Math.max(280, window.innerWidth - 28)) : 450;
            const estH = 360;
            const prefX = narrowMobile
              ? block.x
              : block.x + 5.2 + sameSourceCount * 0.4;
            const prefY = narrowMobile
              ? block.y - 2.6 - sameSourceCount * 0.5
              : block.y - sameSourceCount * 0.8;
            const freeSlot = ctx.actions.findFreeWorldPos(
              { x: prefX, y: prefY, wPx: estW, hPx: estH },
              {
                mode: "child_right",
                parentId: block.id,
                gapPx: 28,
              },
            );
            const newStepId = `step_${Date.now()}`;

            floatingSteps.push({
              id: newStepId,
              sourceBlockId: block.id,
              title,
              x: freeSlot.x,
              y: freeSlot.y,
              bodyHtml,
              summaryText,
              fullStepsText,
              playerSteps,
              playerCaptions,
            });
            ctx.actions.renderFloatingSteps();
            ctx.actions.markLatestBoardCard("step", newStepId);
            requestAnimationFrame(() => ctx.actions.nudgeStepCardPostLayout(newStepId));
          } catch (err) {
            boardErrEl.textContent = String(err);
          }
        });
        methodsSub.appendChild(btn);
      }
    }

    // 3. Cascading branch: Operasi matriks langsung (if matrix card)
    if (ev?.is_matrix) {
      const matSub = createBranch("Operasi matriks");
      addActionTo(matSub, "Determinan", async () => {
        try {
          ctx.actions.renderBoard(await applyMatrixOp(block.id, "det"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addActionTo(matSub, "Transpose", async () => {
        try {
          ctx.actions.renderBoard(await applyMatrixOp(block.id, "transpose"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
      addActionTo(matSub, "Invers matriks", async () => {
        try {
          ctx.actions.renderBoard(await applyMatrixOp(block.id, "inv"));
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    // 4. Cascading branch: Salin & kelola
    const copySub = createBranch("Salin & kelola");
    addActionTo(copySub, "Salin isi kartu", () =>
      copyTextToClipboard(block.expression, "Isi kartu disalin"),
    );
    if (!block.is_answer && ev?.ok && ev.display) {
      addActionTo(copySub, "Salin jawaban", () =>
        copyTextToClipboard(ev.display, "Jawaban disalin"),
      );
    }
    if (actions.can_split) {
      addActionTo(copySub, "Pecah kartu", async () => {
        try {
          const splId = `spl_${Date.now()}`;
          let next = await splitBoardBlock(block.id, splId);
          const created = next.blocks.find((b) => b.id === splId);
          if (created) {
            const slot = ctx.actions.findFreeWorldPos(
              { x: created.x, y: created.y, wPx: 230, hPx: 108 },
              { excludeId: splId, parentId: block.id, mode: "child_right", gapPx: 28 },
            );
            if (Math.abs(slot.x - created.x) > 0.02 || Math.abs(slot.y - created.y) > 0.02) {
              next = await moveBoardBlock(splId, slot.x, slot.y, true);
            }
          }
          ctx.actions.renderBoard(next);
          ctx.state.canvas.scheduleViewportSync();
          ctx.actions.markLatestBoardCard("block", splId);
        } catch (err) {
          boardErrEl.textContent = String(err);
        }
      });
    }

    if (/^(?:proglin|linearprog)\s*\(/i.test(block.expression.trim())) {
      addAction("Lihat Daerah di Grafik ↗", () => {
        void ctx.actions.openProglinInGraph(block.expression);
      });
    } else if (parsePiecewiseForCard(block.expression)) {
      addAction("Lihat di Grafik ↗", () => {
        void ctx.actions.openPiecewiseInGraph(block.expression);
      });
    } else if (actions.has_x_var) {
      addAction("Gambar di grafik", () => {
        const color = CURVE_PALETTE[curves.length % CURVE_PALETTE.length];
        curves.push({
          id: `c_${Date.now()}`,
          expression: block.expression,
          color,
          visible: true,
        });
        ctx.actions.renderCurvesList();
        ctx.actions.switchModeTab("graph");
      });
    }

    addSep();
    addAction(
      "Hapus",
      async () => {
        ctx.actions.renderBoard(await removeBoardBlock(block.id));
        ctx.state.canvas.scheduleViewportSync();
      },
      true,
    );

    menu.addEventListener("click", (ce) => ce.stopPropagation());
    if (isMobileSheet) {
      // Auto-expand the primary method branch on narrow screens.
      if (allBranches.length > 0 && methods.length > 0 && !block.is_answer) {
        allBranches[0].classList.add("is-open");
      }
      const backdrop = document.createElement("div");
      backdrop.className = "mobile-sheet-backdrop";
      backdrop.addEventListener("click", () => ctx.actions.closeOverlay());
      backdrop.appendChild(menu);
      document.body.appendChild(backdrop);
      ctx.state.activeOverlay = backdrop;
    } else {
      document.body.appendChild(menu);
      // Clamp menu coordinates to viewport bounds.
      const mRect = menu.getBoundingClientRect();
      const safeX = clamp(clientX, 10, Math.max(10, window.innerWidth - mRect.width - 12));
      const safeY = clamp(clientY, 58, Math.max(58, window.innerHeight - mRect.height - 12));
      menu.style.left = `${Math.round(safeX)}px`;
      menu.style.top = `${Math.round(safeY)}px`;
      ctx.state.activeOverlay = menu;
    }
  };

  // Right-click on empty board background opens the quick-add menu at cursor.
  stage.addEventListener("contextmenu", (e) => {
    const target = e.target as HTMLElement;
    if (
      target.closest(".board-card") ||
      target.closest(".step-float-card") ||
      target.closest(".toolbar-drawer")
    ) {
      return;
    }
    e.preventDefault();
    ctx.actions.closeOverlay();

    const stageRect = stage.getBoundingClientRect();
    const dropWorldX = ctx.state.canvas.screenToWorldX(e.clientX - stageRect.left - 80);
    const dropWorldY = ctx.state.canvas.screenToWorldY(e.clientY - stageRect.top - 30);

    const menu = document.createElement("div");
    menu.className = "context-menu";
    menu.style.left = `${clamp(e.clientX, 10, window.innerWidth - 240)}px`;
    menu.style.top = `${clamp(e.clientY, 60, window.innerHeight - 180)}px`;

    const addItem = (label: string, fn: () => void) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ctx-item";
      b.textContent = label;
      b.addEventListener("click", () => {
        ctx.actions.closeOverlay();
        fn();
      });
      menu.appendChild(b);
    };

    addItem("Buat kartu di sini", () => {
      const pop = document.createElement("div");
      pop.className = "quick-add-pop";
      pop.style.left = `${clamp(e.clientX - 130, 12, window.innerWidth - 340)}px`;
      pop.style.top = `${clamp(e.clientY - 24, 62, window.innerHeight - 86)}px`;
      pop.innerHTML = `
        <div class="math-input-wrap" style="width:200px">
          <math-field inputmode="none" placeholder="10 + b = 30"></math-field>
        </div>
        <button class="btn-subtle" data-qkbd="1" type="button" title="Buka simbol">∑</button>
        <button class="btn-primary" data-qadd="1" type="button">Taruh</button>
      `;
      document.body.appendChild(pop);
      ctx.state.activeOverlay = pop;

      const qmf = pop.querySelector("math-field") as MathfieldElement;
      qmf.mathVirtualKeyboardPolicy = "manual";
      ctx.state.activeInlineMathField = qmf;

      const submit = async () => {
        const expr = (qmf.value ?? "").trim();
        ctx.actions.closeOverlay();
        if (!expr) return;
        const newId = `blk_${Date.now()}`;
        const slot = ctx.actions.findFreeWorldPos(
          { x: dropWorldX, y: dropWorldY, wPx: 240, hPx: 115 },
          { gapPx: 28 },
        );
        const next = await upsertBoardBlock({
          id: newId,
          x: slot.x,
          y: slot.y,
          label: null,
          expression: expr,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        ctx.actions.renderBoard(next);
        ctx.actions.markLatestBoardCard("block", newId);
      };

      pop.querySelector("[data-qkbd]")!.addEventListener("click", () => {
        qmf.focus();
        window.mathVirtualKeyboard?.show();
      });
      pop.querySelector("[data-qadd]")!.addEventListener("click", () => void submit());
      qmf.addEventListener("keydown", (ke) => {
        if (ke.key === "Enter") {
          ke.preventDefault();
          void submit();
        }
      });
      requestAnimationFrame(() => qmf.focus());
    });

    addItem("Buat catatan di sini", () => {
      ctx.actions.openInlineNoteEditor(
        null,
        dropWorldX,
        dropWorldY,
        new DOMRect(e.clientX - 130, e.clientY - 24, 280, 120),
      );
    });

    addItem("Tempel di sini", () => {
      void (async () => {
        const raw = await readTextFromClipboard();
        const decision = classifyBoardPasteText(raw);
        if (decision.kind === "ignore") {
          ctx.actions.openQuickPastePopover(dropWorldX, dropWorldY);
          return;
        }
        if (decision.kind === "note") {
          const newNoteId = `note_${Date.now()}`;
          const slot = ctx.actions.findFreeWorldPos(
            { x: dropWorldX, y: dropWorldY, wPx: 250, hPx: 120 },
            { gapPx: 28 },
          );
          const next = await upsertBoardBlock({
            id: newNoteId,
            x: slot.x,
            y: slot.y,
            label: null,
            expression: decision.text,
            history_trail: [],
            on_board: true,
            is_answer: false,
            is_note: true,
            title: "Catatan",
          });
          ctx.actions.renderBoard(next);
          ctx.state.canvas.scheduleViewportSync();
          ctx.actions.markLatestBoardCard("block", newNoteId);
          showToast("Ditempel sebagai kartu catatan");
          return;
        }
        const text = decision.text;
        if (text.length > 500) {
          showToast("Teks terlalu panjang untuk satu kartu");
          return;
        }
        const newPstId = `pst_${Date.now()}`;
        const slot = ctx.actions.findFreeWorldPos(
          { x: dropWorldX, y: dropWorldY, wPx: 245, hPx: 118 },
          { gapPx: 28 },
        );
        const next = await upsertBoardBlock({
          id: newPstId,
          x: slot.x,
          y: slot.y,
          label: null,
          expression: text,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        ctx.actions.renderBoard(next);
        ctx.state.canvas.scheduleViewportSync();
        ctx.actions.markLatestBoardCard("block", newPstId);
        showToast("Ditempel di papan");
      })();
    });

    // Cascading submenus for empty-board context menu.
    menu.classList.add("ctx-cascading");
    const bgBranches: HTMLElement[] = [];
    const addSubItem = (sub: HTMLElement, label: string, fn: () => void) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "ctx-item";
      btn.textContent = label;
      btn.addEventListener("click", (ce) => {
        ce.stopPropagation();
        ctx.actions.closeOverlay();
        fn();
      });
      sub.appendChild(btn);
    };
    const createBgBranch = (label: string, badge?: string, extraSubClass?: string) => {
      const branch = document.createElement("div");
      branch.className = "ctx-branch";
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "ctx-item ctx-branch-trigger";
      trigger.innerHTML = `<span class="ctx-branch-label">${escapeHtml(label)}${badge ? ` <em class="ctx-branch-count">${escapeHtml(badge)}</em>` : ""}</span><span class="ctx-branch-caret">▸</span>`;
      const sub = document.createElement("div");
      sub.className = extraSubClass ? `ctx-submenu ${extraSubClass}` : "ctx-submenu";
      const openBranch = () => {
        for (const other of bgBranches) {
          if (other !== branch) other.classList.remove("is-open");
        }
        branch.classList.add("is-open");
        if (window.innerWidth > 640) {
          sub.style.top = "-4px";
          const mRect = menu.getBoundingClientRect();
          const subW = sub.offsetWidth || 260;
          const fitsRight = mRect.right + subW + 14 <= window.innerWidth;
          sub.classList.toggle("flip-left", !fitsRight);
          // Clamp vertical position so tall submenus never clip off the bottom of the screen.
          const sRect = sub.getBoundingClientRect();
          const bottomOverflow = sRect.bottom - (window.innerHeight - 12);
          if (bottomOverflow > 0) {
            const bRect = branch.getBoundingClientRect();
            const minTop = 58 - bRect.top;
            const shifted = Math.max(minTop, -4 - bottomOverflow);
            sub.style.top = `${Math.round(shifted)}px`;
          }
        }
      };
      branch.addEventListener("pointerenter", (pe) => {
        if (pe.pointerType !== "touch" && window.innerWidth > 640) openBranch();
      });
      trigger.addEventListener("click", (ce) => {
        ce.stopPropagation();
        if (branch.classList.contains("is-open")) branch.classList.remove("is-open");
        else openBranch();
      });
      branch.appendChild(trigger);
      branch.appendChild(sub);
      menu.appendChild(branch);
      bgBranches.push(branch);
      return sub;
    };

    const widgetSub = createBgBranch("Tambah widget", "10", "ctx-submenu-widgets");
    const addWidgetGroup = (
      title: string,
      items: [string, StatWidgetKind][],
    ) => {
      const col = document.createElement("div");
      col.className = "ctx-widget-group";
      const hdr = document.createElement("div");
      hdr.className = "ctx-widget-group-title";
      hdr.textContent = title;
      col.appendChild(hdr);
      for (const [label, kind] of items) {
        addSubItem(col, label, () => ctx.actions.spawnStatWidget(kind, dropWorldX, dropWorldY));
      }
      widgetSub.appendChild(col);
    };
    addWidgetGroup("Geometri", [
      ["Vektor & Geometri 2D", "vector2d"],
      ["Bangun Datar 2D & Pythagoras", "plane2d"],
      ["Bangun Ruang 3D", "solid3d"],
    ]);
    addWidgetGroup("Satuan & Sistem Bilangan", [
      ["Konverter & Hitung Satuan", "units"],
      ["Lab Biner, Hexa & Bitwise", "radix"],
    ]);
    addWidgetGroup("Statistika & Data", [
      ["Diagram Lingkaran & Batang", "pie"],
      ["Ringkasan Data & Box Plot", "summary"],
      ["Distribusi Normal (z-score)", "normal"],
      ["Uji Hipotesis t-Test", "ttest"],
      ["Regresi Polinomial", "regression"],
    ]);

    const boardSub = createBgBranch("Tampilan & papan");
    addSubItem(boardSub, ctx.state.boardBg === "grid" ? "Latar polos" : "Latar grid", () => btnBoardBg.click());
    addSubItem(boardSub, "Rapikan semua kartu", () => void ctx.actions.tidyBoardLayout());
    addSubItem(boardSub, "Pas-kan semua ke layar", () => ctx.actions.fitAllToBoard(true));
    addSubItem(boardSub, "Kembali ke tengah (100%)", () => ctx.state.canvas.resetView());
    addSubItem(boardSub, "Muat contoh soal", () => {
      void (async () => {
        ctx.actions.renderBoard(await loadStarterExamples());
        ctx.state.canvas.scheduleViewportSync();
        showToast("4 kartu contoh dimuat ke papan");
      })();
    });

    if (floatingSteps.length > 0) {
      const sep1 = document.createElement("div");
      sep1.className = "ctx-sep";
      menu.appendChild(sep1);
      addItem(`Tutup semua langkah (${floatingSteps.length})`, () => {
        floatingSteps.length = 0;
        ctx.actions.renderFloatingSteps();
        showToast("Semua jendela langkah ditutup");
      });
    }

    if ((ctx.state.latestSnapshot?.blocks.length ?? 0) > 0 || floatingSteps.length > 0 || boardWidgets.length > 0) {
      const sep2 = document.createElement("div");
      sep2.className = "ctx-sep";
      menu.appendChild(sep2);

      const clearBtn = document.createElement("button");
      clearBtn.type = "button";
      clearBtn.className = "ctx-item danger";
      clearBtn.textContent = "Bersihkan papan";
      let armed = false;
      clearBtn.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        if (!armed) {
          armed = true;
          clearBtn.textContent = "Yakin hapus semua?";
          clearBtn.classList.add("is-armed");
          return;
        }
        ctx.actions.closeOverlay();
        await ctx.actions.performClearAllBoard();
      });
      menu.appendChild(clearBtn);
    }

    menu.addEventListener("click", (ce) => ce.stopPropagation());
    document.body.appendChild(menu);
    const bgRect = menu.getBoundingClientRect();
    menu.style.left = `${Math.round(clamp(e.clientX, 10, Math.max(10, window.innerWidth - bgRect.width - 12)))}px`;
    menu.style.top = `${Math.round(clamp(e.clientY, 58, Math.max(58, window.innerHeight - bgRect.height - 12)))}px`;
    ctx.state.activeOverlay = menu;
  });


  ctx.actions.openCardContextMenu = openCardContextMenu;

}
