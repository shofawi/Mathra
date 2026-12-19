import { MathfieldElement } from "mathlive";
import {
  type MathBlock,
  mergeBoardBlocks,
  mergeBoardSystem,
  replaceBlockAtom,
  upsertBoardBlock,
} from "../bridge";
import {
  clamp,
  escapeHtml,
  renderKatexHtml,
  showToast,
} from "../ui/domUtils";
import { parseCanonicalToComposer } from "../ui/composerModel";
import {
  classifyBoardPasteText,
  normalizeBoardExpressionInput,
  normalizePastedMathLatex,
  readTextFromClipboard,
} from "../io/clipboardAndExport";
import { type AppContext } from "./appContext";

export function mountCardEditorsAndMergeController(ctx: AppContext): void {
  const {
    mf,
    shellEl,
    topbarEl,
    topbarRevealZone,
    boardSheetBarRef,
    boardToolsDock,
    boardCameraDock,
    btnCameraReveal,
    keypadSidebar,
    edgeTab,
    stage,
    spatialLayer,
    boardErrEl,
  } = ctx.dom;
  const { floatingSteps, boardWidgets } = ctx.state;
  // Overlay popovers management (ignores MathLive virtual keyboard and Keypad when editing inline!).
  document.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement | null;
    if (
      shellEl?.classList.contains("is-topbar-peek") &&
      !topbarEl?.contains(target) &&
      !boardSheetBarRef?.contains(target) &&
      !topbarRevealZone?.contains(target) &&
      !ctx.state.activeOverlay?.contains(target)
    ) {
      ctx.actions.setTopbarPeek(false);
    }
    if (
      boardToolsDock?.classList.contains("is-peek") &&
      !boardToolsDock.contains(target)
    ) {
      boardToolsDock.classList.remove("is-peek");
    }
    if (
      boardCameraDock?.classList.contains("is-peek") &&
      !boardCameraDock.contains(target)
    ) {
      boardCameraDock.classList.remove("is-peek");
      btnCameraReveal?.setAttribute("aria-expanded", "false");
    }
    if (
      window.mathVirtualKeyboard?.visible &&
      !target?.closest(".ML__keyboard, .ML__popover, .ML__virtual-keyboard-toggle, math-field, #btn-kbd")
    ) {
      ctx.actions.hideVirtualKeyboard();
    }
    if (ctx.state.isAutoHide && keypadSidebar.classList.contains("peek-open")) {
      if (
        !keypadSidebar.contains(target) &&
        !edgeTab.contains(target) &&
        !target?.closest(".ML__keyboard, .ML__popover, .quick-add-pop")
      ) {
        ctx.actions.setPeekOpen(false);
      }
    }
    if (!ctx.state.activeOverlay) return;
    if (ctx.state.activeOverlay.contains(target)) return;
    if (target?.closest(".ML__keyboard, .ML__popover, .ML__virtual-keyboard-toggle, math-field")) {
      return;
    }
    // Keep card editors open when tapping keypad tabs or keys.
    if (
      ctx.state.activeOverlay.classList.contains("quick-add-pop") &&
      target?.closest("#keypad-sidebar, #edge-reveal-tab")
    ) {
      return;
    }
    ctx.actions.closeOverlay();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      ctx.actions.closeOverlay();
      ctx.actions.toggleDrawer("none");
      if (floatingSteps.some((s) => s.fullscreen)) {
        for (const s of floatingSteps) s.fullscreen = false;
        ctx.actions.renderFloatingSteps();
      }
      if (boardWidgets.some((w) => w.fullscreen)) {
        for (const w of boardWidgets) w.fullscreen = false;
        ctx.actions.syncBoardWidgetsDom();
      }
    }
  });

  // Prevent native WebView "Inspect Element / Reload" context menu everywhere outside text inputs.
  document.addEventListener("contextmenu", (e) => {
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) {
      return;
    }
    e.preventDefault();
  });


  const getCardScreenRect = (cardEl: HTMLElement): { left: number; top: number; right: number; bottom: number } | null => {
    const id = cardEl.dataset.id;
    const z = ctx.actions.getCardZoom();
    const stageRect = stage.getBoundingClientRect();
    const b = id ? ctx.state.latestSnapshot?.blocks.find((item) => item.id === id) : undefined;
    if (b && !cardEl.classList.contains("dragging")) {
      const left = stageRect.left + ctx.state.canvas.worldToScreenX(b.x);
      const top = stageRect.top + ctx.state.canvas.worldToScreenY(b.y);
      const w = Math.max(cardEl.offsetWidth || 160, 120) * z;
      const h = Math.max(cardEl.offsetHeight || 72, 56) * z;
      return { left, top, right: left + w, bottom: top + h };
    }
    const r = cardEl.getBoundingClientRect();
    return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
  };

  const findOverlappingBoardCard = (
    clientX: number,
    clientY: number,
    excludeId: string,
    draggedRect?: { left: number; top: number; right: number; bottom: number },
  ): HTMLElement | null => {
    const cards = spatialLayer.querySelectorAll<HTMLElement>(".board-card");
    let bestCard: HTMLElement | null = null;
    let bestScore = 0;

    for (const card of cards) {
      if (card.dataset.id === excludeId) continue;
      const r = getCardScreenRect(card);
      if (!r) continue;

      // 1. Direct cursor hit inside target card (works for both keypad drags & card drags).
      const cursorHit =
        clientX >= r.left - 10 &&
        clientX <= r.right + 10 &&
        clientY >= r.top - 10 &&
        clientY <= r.bottom + 10;

      // 2. Card-to-card bounding-box overlap (magnetic feel even when dragging by card corner!).
      let overlapArea = 0;
      if (draggedRect) {
        const ox = Math.max(0, Math.min(draggedRect.right, r.right) - Math.max(draggedRect.left, r.left));
        const oy = Math.max(0, Math.min(draggedRect.bottom, r.bottom) - Math.max(draggedRect.top, r.top));
        overlapArea = ox * oy;
      }

      if (cursorHit || overlapArea > 320) {
        const score = overlapArea + (cursorHit ? 100_000 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestCard = card;
        }
      }
    }
    return bestCard;
  };

  const findOverlappingSubterm = (
    clientX: number,
    clientY: number,
  ): { cardId: string; path: string; label: string; el: HTMLElement } | null => {
    const pills = spatialLayer.querySelectorAll<HTMLElement>(".subterm-pill");
    for (const pill of pills) {
      const r = pill.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) {
        const card = pill.closest<HTMLElement>(".board-card");
        if (card?.dataset.id && pill.dataset.path !== undefined) {
          return {
            cardId: card.dataset.id,
            path: pill.dataset.path,
            label: pill.dataset.plain ?? "",
            el: pill,
          };
        }
      }
    }
    return null;
  };

  const clearMergeHighlights = () => {
    spatialLayer.querySelectorAll<HTMLElement>(".board-card.merge-target").forEach((el) => {
      el.classList.remove("merge-target");
      el.querySelector(".merge-badge")?.remove();
    });
    spatialLayer
      .querySelectorAll<HTMLElement>(".subterm-pill.subterm-hot")
      .forEach((el) => el.classList.remove("subterm-hot"));
  };

  const setMergeHighlight = (card: HTMLElement | null, badgeText = "Lepas untuk gabung") => {
    clearMergeHighlights();
    if (!card) return;
    card.classList.add("merge-target");
    const badge = document.createElement("div");
    badge.className = "merge-badge";
    badge.textContent = badgeText;
    card.appendChild(badge);
  };

  // Inline card title editor (`block.title`, separate from math variable `label`).
  const openInlineCardTitleEditor = (block: MathBlock, anchorRect: DOMRect) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left, 12, Math.max(12, window.innerWidth - 330))}px`;
    pop.style.top = `${clamp(anchorRect.top, 64, Math.max(64, window.innerHeight - 96))}px`;
    pop.innerHTML = `
      <input class="text-input" data-title-inp="1" style="width:185px" maxlength="36" placeholder="Mis. No 1, Soal Budi..." value="${escapeHtml(block.title ?? "")}" />
      <button class="btn-primary" data-tsave="1" type="button">Simpan</button>
      ${block.title ? `<button class="btn-subtle" data-tclear="1" type="button" title="Hapus judul khusus">Reset</button>` : ""}
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;

    const inp = pop.querySelector<HTMLInputElement>("[data-title-inp]")!;
    const commit = async (val: string | null) => {
      ctx.actions.closeOverlay();
      try {
        const next = await upsertBoardBlock({
          ...block,
          title: val && val.trim() ? val.trim() : null,
        });
        ctx.actions.renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-tsave]")?.addEventListener("click", () => void commit(inp.value));
    pop.querySelector("[data-tclear]")?.addEventListener("click", () => void commit(null));
    inp.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit(inp.value);
      } else if (ke.key === "Escape") {
        ctx.actions.closeOverlay();
      }
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => {
      inp.focus();
      inp.select();
    });
  };

  // Fixed inline note editor (`is_note` sticky text cards, skipped by math DAG).
  const openInlineNoteEditor = (
    existing: MathBlock | null,
    worldX: number,
    worldY: number,
    anchorRect?: DOMRect,
  ) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop note-editor-pop";
    const left = anchorRect
      ? clamp(anchorRect.left, 12, Math.max(12, window.innerWidth - 330))
      : clamp(Math.round(window.innerWidth * 0.5 - 160), 12, Math.max(12, window.innerWidth - 330));
    const top = anchorRect
      ? clamp(anchorRect.top, 64, Math.max(64, window.innerHeight - 170))
      : clamp(Math.round(window.innerHeight * 0.34), 64, Math.max(64, window.innerHeight - 170));
    pop.style.left = `${left}px`;
    pop.style.top = `${top}px`;
    pop.innerHTML = `
      <textarea class="text-input note-textarea" rows="3" placeholder="Tulis catatan, judul soal, atau rumus ($x^2$, $$\\frac{a}{b}$$) ...">${escapeHtml(existing?.expression ?? "")}</textarea>
      <div class="note-editor-foot">
        <span class="note-editor-hint">Shift+Enter baris baru · Enter simpan</span>
        <div style="display:flex;gap:6px">
          <button class="btn-subtle" data-ncancel="1" type="button">Batal</button>
          <button class="btn-primary" data-nsave="1" type="button">Simpan</button>
        </div>
      </div>
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;

    const ta = pop.querySelector<HTMLTextAreaElement>("textarea")!;
    const save = async () => {
      const txt = ta.value.trim();
      ctx.actions.closeOverlay();
      if (!txt) return;
      try {
        const noteId = existing?.id ?? `note_${Date.now()}`;
        const pos = existing
          ? { x: existing.x, y: existing.y }
          : ctx.actions.findFreeWorldPos({ x: worldX, y: worldY, wPx: 250, hPx: 120 }, { gapPx: 28 });
        const next = await upsertBoardBlock({
          id: noteId,
          x: pos.x,
          y: pos.y,
          label: null,
          expression: txt,
          history_trail: [],
          on_board: true,
          is_answer: false,
          is_note: true,
          color_tag: existing?.color_tag ?? "amber",
        });
        ctx.actions.renderBoard(next);
        ctx.state.canvas.scheduleViewportSync();
        if (!existing) {
          ctx.actions.markLatestBoardCard("block", noteId);
        }
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ncancel]")?.addEventListener("click", () => ctx.actions.closeOverlay());
    pop.querySelector("[data-nsave]")?.addEventListener("click", () => void save());
    ta.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter" && !ke.shiftKey) {
        ke.preventDefault();
        void save();
      } else if (ke.key === "Escape") {
        ctx.actions.closeOverlay();
      }
    });
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => ta.focus());
  };

  document.getElementById("btn-add-card-quick")?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    ctx.actions.closeOverlay();
    if (ctx.actions.isNarrowScreen()) boardToolsDock?.classList.remove("is-peek");
    const r = stage.getBoundingClientRect();
    const wx = ctx.state.canvas.screenToWorldX(r.width * 0.5 - 90);
    const wy = ctx.state.canvas.screenToWorldY(r.height * 0.34);

    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(Math.round(r.left + r.width * 0.5 - 165), 12, window.innerWidth - 340)}px`;
    pop.style.top = `${clamp(Math.round(r.top + 68), 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <div class="math-input-wrap" style="width:205px">
        <math-field inputmode="none" placeholder="2x + 5 = 15"></math-field>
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
      const rawExpr = (qmf.value ?? "").trim();
      ctx.actions.closeOverlay();
      if (!rawExpr) return;
      const expr = normalizeBoardExpressionInput(rawExpr);
      const newId = `blk_${Date.now()}`;
      const slot = ctx.actions.findFreeWorldPos({ x: wx, y: wy, wPx: 245, hPx: 118 }, { gapPx: 28 });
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
      ctx.state.canvas.scheduleViewportSync();
      ctx.actions.markLatestBoardCard("block", newId);
    };
    pop.querySelector("[data-qkbd]")!.addEventListener("click", (ke) => {
      ke.stopPropagation();
      qmf.focus();
      window.mathVirtualKeyboard?.show();
    });
    pop.querySelector("[data-qadd]")!.addEventListener("click", () => void submit());
    qmf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void submit();
      } else if (ke.key === "Escape") {
        ctx.actions.closeOverlay();
      }
    });
    pop.addEventListener("click", (pe) => pe.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    requestAnimationFrame(() => qmf.focus());
  });

  document.getElementById("btn-add-note")?.addEventListener("click", () => {
    const r = stage.getBoundingClientRect();
    const wx = ctx.state.canvas.screenToWorldX(r.width * 0.5 - 100);
    const wy = ctx.state.canvas.screenToWorldY(r.height * 0.36);
    if (ctx.actions.isNarrowScreen()) boardToolsDock?.classList.remove("is-peek");
    openInlineNoteEditor(null, wx, wy);
  });

  // Append inline editor to DOM before setting MathfieldElement value.
  // Multi-line systems (`eq1 ; eq2`) or `jika(...)` open cleanly as stacked rows in Composer.
  const openInlineCardEditor = (block: MathBlock, anchorRect: DOMRect) => {
    const parsedComposer = parseCanonicalToComposer(block.expression);
    if (
      parsedComposer.premises.length >= 2 ||
      parsedComposer.targets.length > 0 ||
      parsedComposer.intentOverride === "proof"
    ) {
      ctx.actions.closeOverlay();
      ctx.actions.loadBlockIntoComposerForEdit(block);
      return;
    }
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left, 12, window.innerWidth - 360)}px`;
    pop.style.top = `${clamp(anchorRect.top, 62, window.innerHeight - 90)}px`;
    pop.innerHTML = `
      <div class="math-input-wrap" style="width:220px">
        <math-field inputmode="none"></math-field>
      </div>
      <button class="btn-subtle" data-ekbd="1" type="button" title="Buka simbol">∑</button>
      <button class="btn-primary" data-esave="1" type="button">Simpan</button>
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;

    const emf = pop.querySelector("math-field") as MathfieldElement;
    emf.mathVirtualKeyboardPolicy = "manual";
    emf.value = block.expression;
    ctx.state.activeInlineMathField = emf;

    const save = async () => {
      const rawNextExpr = (emf.value ?? "").trim();
      ctx.actions.closeOverlay();
      if (!rawNextExpr) return;
      const nextExpr = normalizeBoardExpressionInput(rawNextExpr);
      if (nextExpr === block.expression) return;
      try {
        const next = await upsertBoardBlock({
          ...block,
          expression: nextExpr,
          history_trail: [...(block.history_trail ?? []), `ubah: ${block.expression}`],
        });
        ctx.actions.renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ekbd]")!.addEventListener("click", () => {
      emf.focus();
      window.mathVirtualKeyboard?.show();
    });
    pop.querySelector("[data-esave]")!.addEventListener("click", () => void save());
    emf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void save();
      }
    });
    requestAnimationFrame(() => emf.focus());
  };

  // Inline double-click editor for a single number or atom inside a card.
  const openInlineAtomEditor = (
    block: MathBlock,
    path: string,
    currentVal: string,
    anchorRect: DOMRect,
  ) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(anchorRect.left - 24, 12, window.innerWidth - 230)}px`;
    pop.style.top = `${clamp(anchorRect.top - 10, 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <input class="text-input" data-atom-inp="1" style="width:110px" value="${escapeHtml(currentVal)}" />
      <button class="btn-primary" data-asave="1" type="button">Ganti</button>
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;

    const inp = pop.querySelector<HTMLInputElement>("[data-atom-inp]")!;
    const commit = async () => {
      const nextVal = inp.value.trim();
      ctx.actions.closeOverlay();
      if (!nextVal || nextVal === currentVal) return;
      try {
        const next = await replaceBlockAtom(block.id, path, nextVal);
        ctx.actions.renderBoard(next);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-asave]")!.addEventListener("click", () => void commit());
    inp.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit();
      }
    });
    requestAnimationFrame(() => {
      inp.focus();
      inp.select();
    });
  };

  const openQuickOperandPrompt = (
    targetBlockId: string,
    op: "add" | "sub" | "mul" | "div" | "pow",
    sym: string,
    clientX: number,
    clientY: number,
  ) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop";
    pop.style.left = `${clamp(clientX - 110, 12, window.innerWidth - 310)}px`;
    pop.style.top = `${clamp(clientY - 24, 62, window.innerHeight - 86)}px`;
    pop.innerHTML = `
      <span style="font:700 15px var(--font-mono);color:var(--vector-cyan-dark)">${sym}</span>
      <div class="math-input-wrap" style="width:150px">
        <math-field inputmode="none" placeholder="5"></math-field>
      </div>
      <button class="btn-primary" data-ok="1" type="button">Gabung</button>
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;

    const qmf = pop.querySelector("math-field") as MathfieldElement;
    qmf.mathVirtualKeyboardPolicy = "manual";
    ctx.state.activeInlineMathField = qmf;

    const commit = async () => {
      const val = (qmf.value ?? "").trim();
      ctx.actions.closeOverlay();
      if (!val) return;
      const tempId = `tmp_${Date.now()}`;
      await upsertBoardBlock({
        id: tempId,
        x: 0,
        y: 0,
        label: null,
        expression: val,
        history_trail: [],
        on_board: false,
        is_answer: false,
      });
      try {
        const merged = await mergeBoardBlocks(tempId, targetBlockId, op);
        ctx.actions.renderBoard(merged);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
    };

    pop.querySelector("[data-ok]")!.addEventListener("click", () => void commit());
    qmf.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter") {
        ke.preventDefault();
        void commit();
      }
    });
    requestAnimationFrame(() => qmf.focus());
  };

  const isEquationLikeBlock = (blockId: string): boolean => {
    const b = ctx.state.latestSnapshot?.blocks.find((item) => item.id === blockId);
    if (!b) return false;
    const ev = ctx.state.latestSnapshot?.evaluations[blockId];
    return Boolean(ev?.is_system || (b.expression.includes("=") && !b.expression.includes("\\sum") && !b.expression.includes("\\prod")));
  };

  const flashMergedCard = (targetId: string) => {
    const mergedEl = spatialLayer.querySelector<HTMLElement>(
      `.board-card[data-id="${CSS.escape(targetId)}"]`,
    );
    if (!mergedEl) return;
    mergedEl.classList.remove("is-just-merged");
    void mergedEl.offsetWidth;
    mergedEl.classList.add("is-just-merged");
    window.setTimeout(() => mergedEl.classList.remove("is-just-merged"), 550);
  };

  const showMergeOperatorPicker = (
    sourceId: string,
    targetId: string,
    clientX: number,
    clientY: number,
  ) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "merge-popover";
    pop.style.left = `${clamp(clientX - 140, 12, Math.max(12, window.innerWidth - 310))}px`;
    pop.style.top = `${clamp(clientY - 50, 62, Math.max(62, window.innerHeight - 230))}px`;

    const canSystem = isEquationLikeBlock(sourceId) && isEquationLikeBlock(targetId);
    const srcEv = ctx.state.latestSnapshot?.evaluations[sourceId];
    const tgtEv = ctx.state.latestSnapshot?.evaluations[targetId];
    const bothMatrix = Boolean(srcEv?.is_matrix && tgtEv?.is_matrix);

    const getLatexFor = (id: string) => {
      const ev = ctx.state.latestSnapshot?.evaluations[id];
      const blk = ctx.state.latestSnapshot?.blocks.find((b) => b.id === id);
      return ev?.expr_latex || blk?.expression || "";
    };

    // Order state: `swapped = false` means `target ○ source` (merged onto targetId);
    // `swapped = true` means `source ○ target` (swaps left & right operands!).
    let swapped = false;
    type MergeOpKey = "add" | "sub" | "mul" | "div" | "pow" | "eq";
    let previewOp: MergeOpKey = "add";

    const allOps: { op: MergeOpKey; sym: string; label: string }[] = bothMatrix
      ? [
          { op: "add", sym: "+", label: "Tambah matriks" },
          { op: "sub", sym: "−", label: "Kurang matriks" },
          { op: "mul", sym: "×", label: "Kali matriks" },
        ]
      : [
          { op: "add", sym: "+", label: "Tambah" },
          { op: "sub", sym: "−", label: "Kurang" },
          { op: "mul", sym: "×", label: "Kali" },
          { op: "div", sym: "÷", label: "Bagi" },
          { op: "pow", sym: "^", label: "Pangkat" },
          { op: "eq", sym: "=", label: "Jadikan persamaan" },
        ];

    const buildPreviewLatex = (op: MergeOpKey): string => {
      const leftTex = getLatexFor(swapped ? sourceId : targetId);
      const rightTex = getLatexFor(swapped ? targetId : sourceId);
      switch (op) {
        case "add":
          return `${leftTex} + ${rightTex}`;
        case "sub":
          return `${leftTex} - ${rightTex}`;
        case "mul":
          return `\\left(${leftTex}\\right) \\cdot \\left(${rightTex}\\right)`;
        case "div":
          return `\\frac{${leftTex}}{${rightTex}}`;
        case "pow":
          return `\\left(${leftTex}\\right)^{${rightTex}}`;
        case "eq":
          return `${leftTex} = ${rightTex}`;
      }
    };

    if (canSystem) {
      const sysTex = `\\begin{cases} ${getLatexFor(targetId)} \\\\ ${getLatexFor(sourceId)} \\end{cases}`;
      pop.innerHTML = `
        <div class="merge-popover-title">Gabung dua persamaan</div>
        <div class="merge-preview-box">${renderKatexHtml(sysTex)}</div>
        <button class="btn-primary" data-sys="1" type="button" style="width:100%">Gabung jadi sistem (SPLDV / SPLTV)</button>
        <button class="btn-subtle" data-cancel="1" type="button" style="width:100%">Batal</button>
      `;
    } else {
      pop.innerHTML = `
        <div class="merge-popover-head">
          <span class="merge-popover-title">${bothMatrix ? "Gabung dua matriks" : "Gabungkan kartu"}</span>
          <button class="merge-swap-btn" data-swap="1" type="button" title="Tukar urutan kiri dan kanan">⇄ Tukar</button>
        </div>
        <div class="merge-preview-box" data-merge-preview>${renderKatexHtml(buildPreviewLatex(previewOp))}</div>
        <div class="merge-op-row">
          ${allOps
            .map(
              (o) =>
                `<button class="merge-op-btn ${o.op === "eq" ? "is-eq" : ""} ${o.op === previewOp ? "is-preview" : ""}" data-op="${o.op}" data-tip="${o.label}" aria-label="${o.label}" type="button">${o.sym}</button>`,
            )
            .join("")}
        </div>
        <button class="btn-subtle" data-cancel="1" type="button" style="width:100%">Batal</button>
      `;
    }

    const previewEl = pop.querySelector<HTMLElement>("[data-merge-preview]");
    const updatePreview = (op: MergeOpKey) => {
      previewOp = op;
      if (previewEl) {
        previewEl.innerHTML = renderKatexHtml(buildPreviewLatex(op));
      }
      pop.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((b) => {
        b.classList.toggle("is-preview", b.dataset.op === op);
      });
    };

    pop.querySelector("[data-swap]")?.addEventListener("click", (se) => {
      se.stopPropagation();
      swapped = !swapped;
      updatePreview(previewOp);
    });

    pop.querySelector("[data-sys]")?.addEventListener("click", async () => {
      ctx.actions.closeOverlay();
      try {
        ctx.actions.renderBoard(await mergeBoardSystem(sourceId, targetId));
        flashMergedCard(targetId);
        showToast("Sistem persamaan digabung");
      } catch (err) {
        const msg = String(err);
        boardErrEl.textContent = msg;
        showToast(msg);
      }
    });

    pop.querySelectorAll<HTMLButtonElement>("[data-op]").forEach((btn) => {
      const op = btn.dataset.op as MergeOpKey;
      btn.addEventListener("pointerenter", () => updatePreview(op));
      btn.addEventListener("focus", () => updatePreview(op));
      btn.addEventListener("click", async () => {
        ctx.actions.closeOverlay();
        const effSource = swapped ? targetId : sourceId;
        const effTarget = swapped ? sourceId : targetId;
        try {
          const next = await mergeBoardBlocks(effSource, effTarget, op);
          ctx.actions.renderBoard(next);
          ctx.state.canvas.scheduleViewportSync();
          flashMergedCard(effTarget);
          showToast(op === "eq" ? "Digabung jadi persamaan" : "Kartu digabung");
        } catch (err) {
          const msg = String(err);
          boardErrEl.textContent = msg;
          showToast(msg);
        }
      });
    });

    pop.querySelector("[data-cancel]")?.addEventListener("click", ctx.actions.closeOverlay);
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    document.body.appendChild(pop);
    // Clamp popover position using rendered dimensions so it stays inside the viewport.
    const pRect = pop.getBoundingClientRect();
    pop.style.left = `${Math.round(clamp(clientX - pRect.width * 0.5, 12, Math.max(12, window.innerWidth - pRect.width - 12)))}px`;
    pop.style.top = `${Math.round(clamp(clientY - 30, 58, Math.max(58, window.innerHeight - pRect.height - 12)))}px`;
    ctx.state.activeOverlay = pop;
  };

  // Fallback native-textarea paste popover (always allows Android long-press Paste even if OS clipboard is empty).
  const openQuickPastePopover = (dropWorldX?: number, dropWorldY?: number) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "quick-add-pop quick-paste-pop";
    pop.style.left = `${Math.round(clamp(window.innerWidth * 0.5 - 160, 12, Math.max(12, window.innerWidth - 332)))}px`;
    pop.style.top = `${Math.round(clamp(96, 62, Math.max(62, window.innerHeight - 170)))}px`;
    pop.innerHTML = `
      <div style="display:flex;flex-direction:column;gap:7px;width:296px;max-width:calc(100vw - 44px)">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <strong style="font-size:12.5px;color:var(--ink-indigo)">Tempel teks / rumus dari luar</strong>
          <button class="card-menu-btn" data-qp-close type="button">×</button>
        </div>
        <textarea class="text-area" data-qp-txt rows="2" placeholder="Tahan lama lalu pilih Tempel (mis. 2 × 15 + 3² = ...)"></textarea>
        <div style="display:flex;gap:6px;justify-content:flex-end">
          <button class="btn-subtle" data-qp-to-input type="button" style="min-height:28px;padding:4px 9px">Ke input</button>
          <button class="btn-primary" data-qp-go type="button" style="min-height:28px;padding:4px 10px">Taruh kartu</button>
        </div>
      </div>
    `;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;
    const ta = pop.querySelector<HTMLTextAreaElement>("[data-qp-txt]")!;

    const placeNoteOnBoard = async (
      noteText: string,
      noteTitle: string,
      worldX?: number,
      worldY?: number,
    ) => {
      let wx = worldX;
      let wy = worldY;
      if (wx === undefined || wy === undefined) {
        const stageEl = document.getElementById("canvas-stage");
        const r = stageEl ? stageEl.getBoundingClientRect() : { width: 960, height: 640 };
        wx = Math.round(ctx.state.canvas.screenToWorldX(r.width * 0.5 - 110));
        wy = Math.round(ctx.state.canvas.screenToWorldY(r.height * 0.36));
      }
      const noteId = `note_${Date.now()}`;
      const slot = ctx.actions.findFreeWorldPos({ x: wx, y: wy, wPx: 250, hPx: 120 }, { gapPx: 28 });
      const next = await upsertBoardBlock({
        id: noteId,
        x: slot.x,
        y: slot.y,
        label: null,
        expression: noteText,
        history_trail: [],
        on_board: true,
        is_answer: false,
        is_note: true,
        title: noteTitle,
      });
      ctx.actions.renderBoard(next);
      ctx.state.canvas.scheduleViewportSync();
      ctx.actions.markLatestBoardCard("block", noteId);
    };

    const commitToBoard = async () => {
      const decision = classifyBoardPasteText(ta.value);
      ctx.actions.closeOverlay();
      if (decision.kind === "ignore") return;
      if (decision.kind === "note") {
        await placeNoteOnBoard(decision.text, "Catatan", dropWorldX, dropWorldY);
        showToast("Ditempel sebagai kartu catatan");
        return;
      }
      const cleaned = decision.text;
      if (dropWorldX !== undefined && dropWorldY !== undefined) {
        const pstId = `pst_${Date.now()}`;
        const slot = ctx.actions.findFreeWorldPos(
          { x: dropWorldX, y: dropWorldY, wPx: 245, hPx: 118 },
          { gapPx: 28 },
        );
        const next = await upsertBoardBlock({
          id: pstId,
          x: slot.x,
          y: slot.y,
          label: null,
          expression: cleaned,
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
        ctx.actions.renderBoard(next);
        ctx.state.canvas.scheduleViewportSync();
        ctx.actions.markLatestBoardCard("block", pstId);
        showToast("Ditempel di papan");
      } else {
        await ctx.actions.placeFormulaOnBoard(cleaned);
      }
    };

    pop.querySelector("[data-qp-close]")!.addEventListener("click", ctx.actions.closeOverlay);
    pop.querySelector("[data-qp-to-input]")!.addEventListener("click", () => {
      const cleaned = normalizePastedMathLatex(ta.value);
      ctx.actions.closeOverlay();
      if (cleaned && mf) {
        mf.value = cleaned;
        mf.focus();
      }
    });
    pop.querySelector("[data-qp-go]")!.addEventListener("click", () => void commitToBoard());
    ta.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter" && !ke.shiftKey) {
        ke.preventDefault();
        void commitToBoard();
      }
    });
    requestAnimationFrame(() => ta.focus());
  };

  const createPastedNoteCard = async (noteText: string, noteTitle = "Catatan") => {
    const stageEl = document.getElementById("canvas-stage");
    const r = stageEl ? stageEl.getBoundingClientRect() : { width: 960, height: 640 };
    const wx = Math.round(ctx.state.canvas.screenToWorldX(r.width * 0.5 - 110));
    const wy = Math.round(ctx.state.canvas.screenToWorldY(r.height * 0.36));
    const noteId = `note_${Date.now()}`;
    const slot = ctx.actions.findFreeWorldPos({ x: wx, y: wy, wPx: 250, hPx: 120 }, { gapPx: 28 });
    const next = await upsertBoardBlock({
      id: noteId,
      x: slot.x,
      y: slot.y,
      label: null,
      expression: noteText,
      history_trail: [],
      on_board: true,
      is_answer: false,
      is_note: true,
      title: noteTitle,
    });
    ctx.actions.renderBoard(next);
    ctx.state.canvas.scheduleViewportSync();
    ctx.actions.markLatestBoardCard("block", noteId);
  };

  document.getElementById("btn-paste-quick")?.addEventListener("click", () => {
    void (async () => {
      const raw = await readTextFromClipboard();
      if (raw && ctx.actions.loadPastedDraftIntoComposer(raw)) {
        return;
      }
      const decision = classifyBoardPasteText(raw);
      if (decision.kind === "note") {
        await createPastedNoteCard(decision.text, "Catatan");
        showToast("Ditempel sebagai kartu catatan");
        if (ctx.state.isAutoHide) ctx.actions.setPeekOpen(false);
        return;
      }
      if (decision.kind === "formula" && decision.text.length <= 500) {
        if (mf) {
          mf.value = decision.text;
        }
        await ctx.actions.placeFormulaOnBoard(decision.text);
        showToast("Ditempel dari clipboard ke papan");
        if (ctx.state.isAutoHide) ctx.actions.setPeekOpen(false);
        return;
      }
      openQuickPastePopover();
    })();
  });

  // Paste formula (or JSON/prose note) onto the board with Ctrl+V when no text field is focused.
  document.addEventListener("paste", (pe) => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (
      activeEl &&
      (activeEl.tagName === "INPUT" ||
        activeEl.tagName === "TEXTAREA" ||
        activeEl.tagName === "MATH-FIELD" ||
        activeEl.isContentEditable)
    ) {
      return;
    }
    const boardActive = document.getElementById("panel-board")?.classList.contains("active");
    if (!boardActive) return;
    // Do not intercept pasted images/files.
    if (pe.clipboardData?.files && pe.clipboardData.files.length > 0) return;
    const rawText = pe.clipboardData?.getData("text/plain")?.trim();
    if (!rawText || rawText.length > 2000) return;
    const decision = classifyBoardPasteText(rawText);
    if (decision.kind === "ignore") return;
    pe.preventDefault();
    if (decision.kind === "note") {
      void createPastedNoteCard(decision.text, "Catatan").then(() => {
        showToast("Ditempel sebagai kartu catatan");
      });
      return;
    }
    if (decision.text.length > 500) return;
    void ctx.actions.placeFormulaOnBoard(decision.text);
  });


  ctx.actions.findOverlappingBoardCard = findOverlappingBoardCard;
  ctx.actions.findOverlappingSubterm = findOverlappingSubterm;
  ctx.actions.clearMergeHighlights = clearMergeHighlights;
  ctx.actions.setMergeHighlight = setMergeHighlight;
  ctx.actions.openInlineCardTitleEditor = openInlineCardTitleEditor;
  ctx.actions.openInlineNoteEditor = openInlineNoteEditor;
  ctx.actions.openInlineCardEditor = openInlineCardEditor;
  ctx.actions.openInlineAtomEditor = openInlineAtomEditor;
  ctx.actions.openQuickOperandPrompt = openQuickOperandPrompt;
  ctx.actions.isEquationLikeBlock = isEquationLikeBlock;
  ctx.actions.showMergeOperatorPicker = showMergeOperatorPicker;
  ctx.actions.openQuickPastePopover = openQuickPastePopover;

}
