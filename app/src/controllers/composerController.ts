// Controller Composer multi-baris: Diketahui/Cari nilai, Live Intent Pill, zoom rumus, mode fokus, dan papan huruf anti-keyboard-dobel.
import type { MathfieldElement } from "mathlive";

import { type MathBlock, upsertBoardBlock } from "../bridge";
import { type ScreenRect } from "../boardLayout";
import { normalizeBoardExpressionInput } from "../io/clipboardAndExport";
import {
  COMPOSER_MAX_PREMISES,
  COMPOSER_MAX_TARGETS,
  type ComposerDraft,
  type ComposerZoomLevel,
  PREMISE_CIRCLED_NUMS,
  TARGET_LETTERS,
  compileComposerToCanonical,
  createEmptyComposerDraft,
  cycleIntentOverride,
  detectComposerIntent,
  detectTopLevelRelation,
  loadComposerZoom,
  normalizeComposerDraft,
  parseCanonicalToComposer,
  parsePastedMultiLineInput,
  saveComposerZoom,
  stepComposerZoom,
} from "../ui/composerModel";
import { showToast } from "../ui/domUtils";
import { type AppContext } from "./appContext";

function safeStorage(): Storage | null {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function mountComposerController(ctx: AppContext): void {
  const { mf, keypadSidebar, boardErrEl } = ctx.dom;
  const composerShell = document.getElementById("composer-shell");
  const intentPill = document.getElementById("composer-intent-pill") as HTMLButtonElement | null;
  const btnZoomOut = document.getElementById("btn-composer-zoom-out") as HTMLButtonElement | null;
  const btnZoomPct = document.getElementById("btn-composer-zoom-pct") as HTMLButtonElement | null;
  const btnZoomIn = document.getElementById("btn-composer-zoom-in") as HTMLButtonElement | null;
  const btnFocus = document.getElementById("btn-composer-focus") as HTMLButtonElement | null;
  const editBanner = document.getElementById("composer-edit-banner");
  const btnEditCancel = document.getElementById("btn-composer-edit-cancel") as HTMLButtonElement | null;
  const rowsScroll = document.getElementById("composer-rows-scroll");
  const premisesLabel = document.getElementById("composer-premises-label");
  const premise0Row = document.getElementById("composer-premise-0");
  const premisesExtraEl = document.getElementById("composer-premises-extra");
  const targetsSection = document.getElementById("composer-targets-section");
  const targetsLabel = document.getElementById("composer-targets-label");
  const proglinGoalToggle = document.getElementById("composer-proglin-goal");
  const btnProglinMaks = document.getElementById("btn-proglin-maks") as HTMLButtonElement | null;
  const btnProglinMin = document.getElementById("btn-proglin-min") as HTMLButtonElement | null;
  const targetsListEl = document.getElementById("composer-targets-list");
  const btnAddPremise = document.getElementById("btn-composer-add-premise") as HTMLButtonElement | null;
  const btnAddTarget = document.getElementById("btn-composer-add-target") as HTMLButtonElement | null;
  const btnKbd = document.getElementById("btn-kbd") as HTMLButtonElement | null;
  const btnAddBlock = document.getElementById("btn-add-block") as HTMLButtonElement | null;
  const labelInput = document.getElementById("block-label") as HTMLInputElement | null;
  const keypadBody = document.getElementById("keypad-body");
  const abcPane = document.getElementById("keypad-abc-pane");
  const btnAbcCase = document.getElementById("btn-abc-case") as HTMLButtonElement | null;
  const btnAbcClose = document.getElementById("btn-abc-close") as HTMLButtonElement | null;

  const defaultZoom: ComposerZoomLevel = window.innerWidth <= 780 ? 1.2 : 1.0;
  let draft: ComposerDraft = createEmptyComposerDraft(loadComposerZoom(safeStorage(), defaultZoom));
  let focusMode = false;
  let abcOpen = false;
  let abcUpper = false;
  let editingBlock: MathBlock | null = null;
  let activeKind: "premise" | "target" = "premise";
  let activeIdx = 0;

  const extraPremiseFields: MathfieldElement[] = [];
  const targetFields: MathfieldElement[] = [];

  const getFieldAt = (kind: "premise" | "target", idx: number): MathfieldElement | null => {
    if (kind === "premise") {
      return idx === 0 ? mf : (extraPremiseFields[idx - 1] ?? null);
    }
    return targetFields[idx] ?? null;
  };

  const isCoarseTouchDevice = (): boolean =>
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches;

  const syncMathFieldInputMode = (field: MathfieldElement | null) => {
    if (!field) return;
    const coarse = isCoarseTouchDevice();
    const sink = field.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink") ?? null;
    if (coarse) {
      field.setAttribute("inputmode", "none");
      sink?.setAttribute("inputmode", "none");
    } else {
      field.removeAttribute?.("inputmode");
      sink?.removeAttribute?.("inputmode");
    }
  };

  const configureComposerMathField = (field: MathfieldElement | null) => {
    if (!field) return;
    field.readOnly = false;
    field.disabled = false;
    field.removeAttribute?.("readonly");
    field.removeAttribute?.("read-only");
    field.removeAttribute?.("disabled");
    if (field.getAttribute?.("contenteditable") === "false") {
      field.setAttribute("contenteditable", "true");
    }
    if (typeof field.hasAttribute === "function" && !field.hasAttribute("tabindex")) {
      field.setAttribute("tabindex", "0");
    }
    field.mathVirtualKeyboardPolicy = "manual";
    syncMathFieldInputMode(field);
  };

  // Hide only MathLive's floating popup without blurring the focused <math-field>.
  const suppressMathLivePopupOnly = () => {
    if (window.mathVirtualKeyboard?.visible) {
      window.mathVirtualKeyboard.hide();
    }
  };

  const focusComposerField = (targetField: MathfieldElement | null) => {
    if (!targetField) return;
    configureComposerMathField(targetField);
    targetField.focus();
    const sink = targetField.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink") ?? null;
    if (sink && targetField.shadowRoot?.activeElement !== sink) {
      sink.focus({ preventScroll: true });
    }
    suppressMathLivePopupOnly();
    requestAnimationFrame(() => {
      if (ctx.state.activeComposerField !== targetField) return;
      syncMathFieldInputMode(targetField);
      const liveSink =
        targetField.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink") ?? null;
      const sinkFocused = liveSink
        ? targetField.shadowRoot?.activeElement === liveSink
        : document.activeElement === targetField;
      if (!sinkFocused) {
        targetField.focus();
        if (liveSink && targetField.shadowRoot?.activeElement !== liveSink) {
          liveSink.focus({ preventScroll: true });
        }
        suppressMathLivePopupOnly();
      }
    });
  };

  const setActiveRow = (kind: "premise" | "target", idx: number, shouldFocus = false) => {
    activeKind = kind;
    activeIdx = idx;
    const targetField = getFieldAt(kind, idx) ?? mf;
    ctx.state.activeComposerField = targetField;
    ctx.state.activeInlineMathField = null;

    composerShell?.querySelectorAll<HTMLElement>(".composer-line").forEach((line) => {
      const match =
        line.dataset.composerKind === kind && Number(line.dataset.composerIdx) === idx;
      line.classList.toggle("is-active", match);
    });

    if (shouldFocus && targetField) {
      focusComposerField(targetField);
    }
  };

  const readLiveValuesIntoDraft = () => {
    if (mf) {
      draft.premises[0] = mf.value ?? "";
    }
    for (let i = 0; i < extraPremiseFields.length; i += 1) {
      if (i + 1 < draft.premises.length) {
        draft.premises[i + 1] = extraPremiseFields[i].value ?? "";
      }
    }
    for (let i = 0; i < targetFields.length; i += 1) {
      if (i < draft.targets.length) {
        draft.targets[i] = targetFields[i].value ?? "";
      }
    }
  };

  const applyZoomUi = () => {
    const scale = draft.zoomScale;
    if (composerShell?.style) {
      if (typeof composerShell.style.setProperty === "function") {
        composerShell.style.setProperty("--composer-zoom", String(scale));
      } else {
        (composerShell.style as unknown as Record<string, string>)["--composer-zoom"] = String(scale);
      }
    }
    if (btnZoomPct) {
      btnZoomPct.textContent = `${Math.round(scale * 100)}%`;
    }
    if (btnZoomOut) btnZoomOut.disabled = scale <= 1.0;
    if (btnZoomIn) btnZoomIn.disabled = scale >= 1.6;
  };

  const setZoomScale = (next: ComposerZoomLevel, persist = true) => {
    draft.zoomScale = next;
    applyZoomUi();
    if (persist) {
      saveComposerZoom(next, safeStorage());
    }
  };

  const applyFocusUi = () => {
    keypadSidebar.classList.toggle("is-composer-focus", focusMode);
    if (keypadBody) {
      keypadBody.hidden = focusMode;
    }
    if (btnFocus) {
      btnFocus.classList.toggle("is-on", focusMode);
      btnFocus.setAttribute("aria-pressed", focusMode ? "true" : "false");
      btnFocus.textContent = focusMode ? "⤡" : "⤢";
      btnFocus.title = focusMode
        ? "Tampilkan kembali keypad di bawah"
        : "Perluas kotak soal dan lipat keypad sementara";
    }
  };

  const applyAbcUi = () => {
    if (abcOpen && focusMode) {
      focusMode = false;
      applyFocusUi();
    }
    keypadSidebar.classList.toggle("is-abc-open", abcOpen);
    if (abcPane) {
      abcPane.hidden = !abcOpen;
    }
    if (btnKbd) {
      btnKbd.classList.toggle("is-on", abcOpen);
      btnKbd.setAttribute("aria-pressed", abcOpen ? "true" : "false");
    }
    if (abcOpen) {
      suppressMathLivePopupOnly();
    }
  };

  const closeComposerAbcPanel = () => {
    if (!abcOpen) return;
    abcOpen = false;
    applyAbcUi();
  };

  const updateIntentAndLayoutUi = () => {
    readLiveValuesIntoDraft();
    const info = detectComposerIntent(draft);
    const isMulti = draft.premises.length > 1 || draft.targets.length > 0;

    if (composerShell) {
      composerShell.dataset.composerIntent = info.intent;
      composerShell.classList.toggle("is-multiline", isMulti);
    }
    const isProglin = info.intent === "proglin";
    const isPiecewise = info.intent === "piecewise";
    const isProof = info.intent === "proof";
    if (premisesLabel) {
      premisesLabel.hidden = !isMulti && !isProof;
      premisesLabel.textContent = isProglin
        ? "Kendala"
        : isPiecewise
          ? "Cabang fungsi"
          : isProof
            ? "Identitas"
            : "Diketahui";
    }
    if (targetsSection) {
      targetsSection.hidden = draft.targets.length === 0;
    }
    if (targetsLabel) {
      targetsLabel.textContent = isProglin
        ? "Fungsi tujuan"
        : isPiecewise
          ? "Evaluasi titik"
          : "Cari nilai";
    }
    if (proglinGoalToggle) {
      proglinGoalToggle.hidden = !isProglin;
    }
    const isMinGoal = draft.optimizeGoal === "min";
    if (btnProglinMaks) {
      btnProglinMaks.classList.toggle("is-active", !isMinGoal);
      btnProglinMaks.setAttribute("aria-pressed", !isMinGoal ? "true" : "false");
    }
    if (btnProglinMin) {
      btnProglinMin.classList.toggle("is-active", isMinGoal);
      btnProglinMin.setAttribute("aria-pressed", isMinGoal ? "true" : "false");
    }
    if (intentPill) {
      intentPill.hidden = !info.showPill;
      if (info.showPill) {
        intentPill.textContent = info.label;
        intentPill.title = `${info.hint} Ketuk untuk ganti mode.`;
        intentPill.dataset.intentKind = info.intent;
        intentPill.classList.toggle("is-overridden", info.isOverridden);
      }
    }
    if (btnAddPremise) {
      btnAddPremise.disabled = draft.premises.length >= COMPOSER_MAX_PREMISES;
    }
    if (btnAddTarget) {
      btnAddTarget.disabled = draft.targets.length >= COMPOSER_MAX_TARGETS;
    }
    if (editBanner) {
      editBanner.hidden = editingBlock === null;
    }
    if (btnAddBlock) {
      btnAddBlock.textContent = editingBlock ? "Simpan" : "Taruh";
    }
  };

  const bindFieldInteractions = (
    field: MathfieldElement,
    kind: "premise" | "target",
    idx: number,
  ) => {
    configureComposerMathField(field);
    field.addEventListener("mount", () => {
      configureComposerMathField(field);
    });
    field.addEventListener("focus", () => {
      syncMathFieldInputMode(field);
      setActiveRow(kind, idx, false);
      suppressMathLivePopupOnly();
    });
    field.addEventListener("pointerdown", () => {
      setActiveRow(kind, idx, false);
      suppressMathLivePopupOnly();
    });
    field.addEventListener("input", () => {
      if (kind === "premise" && idx < draft.premises.length) {
        draft.premises[idx] = field.value ?? "";
      } else if (kind === "target" && idx < draft.targets.length) {
        draft.targets[idx] = field.value ?? "";
      }
      if (boardErrEl.textContent) boardErrEl.textContent = "";
      updateIntentAndLayoutUi();
    });
    field.addEventListener("keydown", (ke) => {
      if (ke.key === "Enter" && ke.shiftKey) {
        ke.preventDefault();
        if (kind === "target") addTargetRow();
        else addPremiseRow();
      } else if (ke.key === "Enter" && (ke.ctrlKey || ke.metaKey)) {
        ke.preventDefault();
        void submitComposer();
      } else if (
        ke.key === "Enter" &&
        !ke.altKey &&
        !ke.defaultPrevented &&
        field.mode !== "latex" &&
        !document.querySelector("#mathlive-suggestion-popover.is-visible")
      ) {
        ke.preventDefault();
        void submitComposer();
      }
    });
    field.addEventListener("paste", (pe: Event) => {
      const ce = pe as ClipboardEvent;
      const raw = ce.clipboardData?.getData("text/plain") ?? "";
      if (
        !raw ||
        (!raw.includes("\n") &&
          !/^(?:jika|diketahui|misal|maksimalkan|minimalkan|kendala|buktikan|prove)/i.test(raw.trim()))
      ) {
        return;
      }
      const parsed = parsePastedMultiLineInput(raw, draft.zoomScale);
      if (parsed.kind === "draft" && parsed.draft) {
        pe.preventDefault();
        applyDraftToUi(parsed.draft, "premise", 0);
        showToast("Baris soal otomatis disusun di kotak soal");
      }
    });
  };

  const bindRowWrapperClick = (
    row: HTMLElement | null,
    kind: "premise" | "target",
    idx: number,
  ) => {
    if (!row) return;
    row.addEventListener("click", (ce) => {
      const target = ce.target as HTMLElement | null;
      if (target?.closest(".composer-row-del")) return;
      const targetField = getFieldAt(kind, idx);
      const sink = targetField?.shadowRoot?.querySelector<HTMLElement>(".ML__keyboard-sink") ?? null;
      const sinkFocused = sink
        ? targetField?.shadowRoot?.activeElement === sink
        : document.activeElement === targetField;
      setActiveRow(kind, idx, !sinkFocused);
    });
  };

  const buildRowElement = (
    kind: "premise" | "target",
    idx: number,
  ): { row: HTMLDivElement; field: MathfieldElement } => {
    const row = document.createElement("div");
    row.className = `composer-line${kind === "target" ? " is-target-line" : ""}`;
    row.dataset.composerKind = kind;
    row.dataset.composerIdx = String(idx);

    const badge = document.createElement("span");
    badge.className = `composer-line-badge${kind === "target" ? " is-target-badge" : ""}`;
    badge.setAttribute("aria-hidden", "true");
    badge.textContent =
      kind === "premise"
        ? (PREMISE_CIRCLED_NUMS[idx] ?? `${idx + 1}.`)
        : (TARGET_LETTERS[idx] ?? `${idx + 1}.`);

    const wrap = document.createElement("div");
    wrap.className = "math-input-wrap composer-mf-wrap";

    const field = document.createElement("math-field") as MathfieldElement;
    field.className = `composer-mf${kind === "target" ? " is-target-mf" : ""}`;
    if (isCoarseTouchDevice()) {
      field.setAttribute("inputmode", "none");
    }
    field.setAttribute(
      "placeholder",
      kind === "premise"
        ? "\\text{Persamaan berikutnya, mis. } x - y = 2"
        : "\\text{Nilai yang dicari, mis. } 3x + y",
    );
    wrap.appendChild(field);

    const removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "composer-row-del";
    removeBtn.textContent = "×";
    removeBtn.title = kind === "premise" ? "Hapus baris ini" : "Hapus target ini";
    removeBtn.setAttribute(
      "aria-label",
      kind === "premise" ? `Hapus baris diketahui ${idx + 1}` : `Hapus baris cari nilai ${idx + 1}`,
    );
    removeBtn.addEventListener("click", (ce) => {
      ce.stopPropagation();
      readLiveValuesIntoDraft();
      if (kind === "premise") {
        draft.premises.splice(idx, 1);
        if (draft.premises.length === 0) draft.premises.push("");
        renderDynamicRows();
        setActiveRow("premise", Math.min(idx - 1, draft.premises.length - 1), true);
      } else {
        draft.targets.splice(idx, 1);
        renderDynamicRows();
        if (draft.targets.length > 0) {
          setActiveRow("target", Math.min(idx, draft.targets.length - 1), true);
        } else {
          setActiveRow("premise", draft.premises.length - 1, true);
        }
      }
      updateIntentAndLayoutUi();
    });

    row.appendChild(badge);
    row.appendChild(wrap);
    row.appendChild(removeBtn);

    return { row, field };
  };

  const renderDynamicRows = () => {
    if (mf) {
      mf.value = draft.premises[0] ?? "";
    }
    if (premisesExtraEl) {
      premisesExtraEl.innerHTML = "";
      extraPremiseFields.length = 0;
      for (let i = 1; i < draft.premises.length; i += 1) {
        const { row, field } = buildRowElement("premise", i);
        // Append to DOM first so MathLive connectedCallback initializes cleanly before property mutations.
        premisesExtraEl.appendChild(row);
        extraPremiseFields.push(field);
        bindFieldInteractions(field, "premise", i);
        bindRowWrapperClick(row, "premise", i);
        field.value = draft.premises[i] ?? "";
      }
    }
    if (targetsListEl) {
      targetsListEl.innerHTML = "";
      targetFields.length = 0;
      for (let i = 0; i < draft.targets.length; i += 1) {
        const { row, field } = buildRowElement("target", i);
        targetsListEl.appendChild(row);
        targetFields.push(field);
        bindFieldInteractions(field, "target", i);
        bindRowWrapperClick(row, "target", i);
        field.value = draft.targets[i] ?? "";
      }
    }
  };

  const scrollComposerToBottom = () => {
    if (!rowsScroll) return;
    requestAnimationFrame(() => {
      rowsScroll.scrollTop = rowsScroll.scrollHeight;
    });
  };

  const addPremiseRow = () => {
    readLiveValuesIntoDraft();
    if (draft.premises.length >= COMPOSER_MAX_PREMISES) {
      showToast(`Maksimal ${COMPOSER_MAX_PREMISES} baris Diketahui`);
      return;
    }
    draft.premises.push("");
    renderDynamicRows();
    updateIntentAndLayoutUi();
    setActiveRow("premise", draft.premises.length - 1, true);
    scrollComposerToBottom();
  };

  const addTargetRow = () => {
    readLiveValuesIntoDraft();
    if (draft.targets.length >= COMPOSER_MAX_TARGETS) {
      showToast(`Maksimal ${COMPOSER_MAX_TARGETS} baris Cari nilai`);
      return;
    }
    draft.targets.push("");
    renderDynamicRows();
    updateIntentAndLayoutUi();
    setActiveRow("target", draft.targets.length - 1, true);
    scrollComposerToBottom();
  };

  const applyDraftToUi = (
    nextDraft: ComposerDraft,
    focusKind: "premise" | "target" = "premise",
    focusIndex = 0,
  ) => {
    const safe = normalizeComposerDraft({ ...nextDraft, zoomScale: draft.zoomScale });
    draft = safe;
    renderDynamicRows();
    updateIntentAndLayoutUi();
    setActiveRow(focusKind, focusIndex, false);
  };

  const resetComposer = () => {
    editingBlock = null;
    draft = createEmptyComposerDraft(draft.zoomScale);
    if (labelInput) labelInput.value = "";
    boardErrEl.textContent = "";
    renderDynamicRows();
    updateIntentAndLayoutUi();
    setActiveRow("premise", 0, false);
  };

  const submitComposer = async () => {
    readLiveValuesIntoDraft();
    const compiled = compileComposerToCanonical(draft, normalizeBoardExpressionInput);

    if (compiled.isProglin) {
      if (compiled.missingPremises) {
        boardErrEl.textContent = "Tulis minimal dua kendala pertidaksamaan dulu.";
        showToast("Lengkapi baris Kendala dulu");
        return;
      }
      if (compiled.expressions.length === 0) {
        boardErrEl.textContent = "Tulis fungsi tujuan yang ingin dihitung nilai optimumnya.";
        showToast("Isi baris Fungsi tujuan dulu");
        return;
      }
    }

    if (compiled.isConditional) {
      if (compiled.missingPremises) {
        boardErrEl.textContent = "Tulis minimal satu syarat di bagian Diketahui dulu.";
        showToast("Lengkapi baris Diketahui dulu");
        return;
      }
      if (compiled.expressions.length === 0) {
        boardErrEl.textContent = "Tulis rumus yang ingin dicari di bagian Cari nilai.";
        showToast("Isi baris Cari nilai dulu");
        return;
      }
    }

    if (compiled.expressions.length === 0) return;
    boardErrEl.textContent = "";

    if (editingBlock) {
      const targetBlock = editingBlock;
      const nextLabel = labelInput?.value.trim() || null;
      const firstExpr = compiled.expressions[0];
      const extraExprs = compiled.expressions.slice(1);
      try {
        let next = await upsertBoardBlock({
          ...targetBlock,
          label: nextLabel,
          expression: firstExpr,
          history_trail: [...(targetBlock.history_trail ?? []), `ubah: ${targetBlock.expression}`],
        });
        const stamp = Date.now();
        const extraOccupied: ScreenRect[] = [];
        for (let i = 0; i < extraExprs.length; i += 1) {
          const extraId = `blk_${stamp}_${i + 1}`;
          const prefSlot = ctx.actions.findFreeWorldPos(
            {
              x: targetBlock.x + 4.8,
              y: targetBlock.y - i * 2.4,
              wPx: 260,
              hPx: 132,
            },
            { extraOccupiedPx: extraOccupied, gapPx: 28 },
          );
          extraOccupied.push(prefSlot.rectPx);
          next = await upsertBoardBlock({
            id: extraId,
            x: prefSlot.x,
            y: prefSlot.y,
            label: null,
            expression: extraExprs[i],
            history_trail: [],
            on_board: true,
            is_answer: false,
          });
        }
        resetComposer();
        ctx.actions.hideVirtualKeyboard();
        ctx.actions.renderBoard(next);
        ctx.state.canvas.scheduleViewportSync();
        ctx.actions.markLatestBoardCard(
          "block",
          extraExprs.length > 0 ? `blk_${stamp}_${extraExprs.length}` : targetBlock.id,
        );
        showToast(
          extraExprs.length > 0
            ? `Kartu diperbarui dan ${extraExprs.length} target tambahan ditaruh di papan`
            : "Perubahan kartu disimpan",
        );
        if (ctx.state.isAutoHide) ctx.actions.setPeekOpen(false);
      } catch (err) {
        boardErrEl.textContent = String(err);
      }
      return;
    }

    const label = labelInput?.value.trim() || null;
    const isNarrow = ctx.actions.isNarrowScreen();
    const stamp = Date.now();
    const createdIds: string[] = [];
    const batchOccupied: ScreenRect[] = [];
    const insets = ctx.actions.getSafeViewportInsets();
    const vp = ctx.state.canvas.getViewportSize();
    const anchorScreenX = isNarrow
      ? Math.max(16, insets.left)
      : Math.max(insets.left + 24, Math.min(vp.width * 0.16, 120));
    const anchorScreenY = Math.max(insets.top + 16, 82);
    const estW = compiled.isProglin || compiled.isPiecewise ? 310 : compiled.isConditional || compiled.isProof ? 280 : 250;
    const estH = compiled.isProglin || compiled.isPiecewise ? 185 : compiled.isConditional ? 148 : 118;
    const cols = isNarrow ? 1 : 2;
    try {
      let latestSnap = ctx.state.latestSnapshot;
      for (let i = 0; i < compiled.expressions.length; i += 1) {
        const prefSx = anchorScreenX + (i % cols) * (estW + 28);
        const prefSy = anchorScreenY + Math.floor(i / cols) * (estH + 28);
        const freeSlot = ctx.actions.findFreeWorldPos(
          {
            x: ctx.state.canvas.screenToWorldX(prefSx),
            y: ctx.state.canvas.screenToWorldY(prefSy),
            wPx: estW,
            hPx: estH,
          },
          { extraOccupiedPx: batchOccupied, gapPx: 28 },
        );
        batchOccupied.push(freeSlot.rectPx);
        const newId = i === 0 ? `blk_${stamp}` : `blk_${stamp}_${i}`;
        createdIds.push(newId);
        latestSnap = await upsertBoardBlock({
          id: newId,
          x: freeSlot.x,
          y: freeSlot.y,
          label: i === 0 ? label : null,
          expression: compiled.expressions[i],
          history_trail: [],
          on_board: true,
          is_answer: false,
        });
      }
      resetComposer();
      ctx.actions.hideVirtualKeyboard();
      if (latestSnap) {
        ctx.actions.renderBoard(latestSnap);
      }
      for (const id of createdIds) {
        ctx.actions.bringCardToFront(id);
      }
      ctx.state.canvas.scheduleViewportSync();
      if (createdIds.length > 0) {
        ctx.actions.markLatestBoardCard("block", createdIds[createdIds.length - 1]);
      }
      if (compiled.expressions.length > 1) {
        showToast(`${compiled.expressions.length} kartu target ditaruh berurutan di papan`);
      }
      if (ctx.state.isAutoHide) ctx.actions.setPeekOpen(false);
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  // Bind primary row #math-input
  if (mf) {
    bindFieldInteractions(mf, "premise", 0);
  }
  bindRowWrapperClick(premise0Row, "premise", 0);

  // Composer top controls
  intentPill?.addEventListener("click", () => {
    readLiveValuesIntoDraft();
    const nonEmpty = draft.premises.map((p) => p.trim()).filter(Boolean);
    const isSingleEq =
      nonEmpty.length === 1 &&
      draft.targets.length === 0 &&
      detectTopLevelRelation(nonEmpty[0]) === "eq";
    if (isSingleEq) {
      draft.intentOverride = draft.intentOverride === "proof" ? "auto" : "proof";
    } else {
      draft.intentOverride = cycleIntentOverride(draft.intentOverride);
    }
    updateIntentAndLayoutUi();
    const info = detectComposerIntent(draft);
    showToast(info.label ? `Mode baca: ${info.label}` : "Mode baca: Otomatis");
  });

  btnZoomOut?.addEventListener("click", () => {
    setZoomScale(stepComposerZoom(draft.zoomScale, -1));
  });
  btnZoomIn?.addEventListener("click", () => {
    setZoomScale(stepComposerZoom(draft.zoomScale, 1));
  });
  btnZoomPct?.addEventListener("click", () => {
    setZoomScale(defaultZoom);
  });
  btnFocus?.addEventListener("click", () => {
    focusMode = !focusMode;
    if (focusMode && abcOpen) {
      abcOpen = false;
      applyAbcUi();
    }
    applyFocusUi();
  });
  btnEditCancel?.addEventListener("click", () => {
    resetComposer();
    showToast("Ubah kartu dibatalkan");
  });

  // Action bar buttons
  btnAddPremise?.addEventListener("click", () => addPremiseRow());
  btnAddTarget?.addEventListener("click", () => addTargetRow());
  btnProglinMaks?.addEventListener("click", () => {
    draft.optimizeGoal = "maks";
    updateIntentAndLayoutUi();
  });
  btnProglinMin?.addEventListener("click", () => {
    draft.optimizeGoal = "min";
    updateIntentAndLayoutUi();
  });
  btnAddBlock?.addEventListener("click", () => void submitComposer());

  // Built-in Alpha & Greek pane (replaces Keypad panes cleanly, never stacks MathLive numpad)
  btnKbd?.addEventListener("click", () => {
    abcOpen = !abcOpen;
    applyAbcUi();
  });
  btnAbcClose?.addEventListener("click", () => closeComposerAbcPanel());
  btnAbcCase?.addEventListener("click", () => {
    abcUpper = !abcUpper;
    if (btnAbcCase) {
      btnAbcCase.textContent = abcUpper ? "abc" : "ABC";
      btnAbcCase.classList.toggle("is-on", abcUpper);
    }
    abcPane?.querySelectorAll<HTMLButtonElement>("[data-abc-letter]").forEach((btn) => {
      const base = btn.dataset.abcLetter ?? "";
      btn.textContent = abcUpper ? base.toUpperCase() : base.toLowerCase();
    });
  });

  abcPane?.querySelectorAll<HTMLButtonElement>(".abc-key").forEach((keyBtn) => {
    keyBtn.addEventListener("click", (ce) => {
      ce.stopPropagation();
      const targetMf = ctx.state.activeInlineMathField ?? ctx.state.activeComposerField ?? mf;
      if (!targetMf) return;
      const action = keyBtn.dataset.abcAction;
      if (action === "backspace") {
        if (typeof targetMf.executeCommand === "function") {
          targetMf.executeCommand("deleteBackward");
        } else {
          targetMf.value = (targetMf.value ?? "").slice(0, -1);
        }
      } else {
        const letter = keyBtn.dataset.abcLetter;
        const val = letter
          ? abcUpper
            ? letter.toUpperCase()
            : letter.toLowerCase()
          : (keyBtn.dataset.abcVal ?? "");
        if (val) {
          if (typeof targetMf.insert === "function") {
            targetMf.insert(val);
          } else {
            targetMf.value = `${targetMf.value ?? ""}${val}`;
          }
        }
      }
      focusComposerField(targetMf);
      updateIntentAndLayoutUi();
    });
  });

  // Expose integration hooks on ctx.actions
  ctx.actions.syncComposerFromFields = () => {
    updateIntentAndLayoutUi();
  };

  ctx.actions.loadBlockIntoComposerForEdit = (block: MathBlock) => {
    editingBlock = block;
    if (labelInput) labelInput.value = block.label ?? "";
    const parsed = parseCanonicalToComposer(block.expression, draft.zoomScale);
    applyDraftToUi(parsed, "premise", 0);
    if (ctx.state.isAutoHide) {
      ctx.actions.setPeekOpen(true);
    }
    setActiveRow("premise", 0, true);
    showToast("Baris soal dibuka di Composer untuk diubah");
  };

  ctx.actions.loadPastedDraftIntoComposer = (raw: string): boolean => {
    const parsed = parsePastedMultiLineInput(raw, draft.zoomScale);
    if (parsed.kind !== "draft" || !parsed.draft) return false;
    applyDraftToUi(parsed.draft, "premise", 0);
    if (ctx.state.isAutoHide) {
      ctx.actions.setPeekOpen(true);
    }
    const info = detectComposerIntent(draft);
    showToast(
      info.intent === "proglin"
        ? "Soal Program Linear sudah disusun di kotak soal. Ketuk Taruh untuk menghitung."
        : info.intent === "proof"
          ? "Soal pembuktian identitas sudah disusun di kotak soal. Ketuk Taruh untuk menguji."
          : info.intent === "piecewise"
            ? "Cabang fungsi sebagian sudah disusun di kotak soal. Ketuk Taruh untuk analisis."
            : info.intent === "conditional"
              ? "Soal Diketahui → Cari nilai sudah disusun di kotak soal"
              : "Beberapa baris soal sudah disusun di kotak soal. Ketuk Taruh untuk menaruhnya.",
    );
    return true;
  };

  ctx.actions.closeComposerAbcPanel = closeComposerAbcPanel;

  // Initial sync
  applyZoomUi();
  applyFocusUi();
  applyAbcUi();
  updateIntentAndLayoutUi();
  setActiveRow(activeKind, activeIdx, false);
}
