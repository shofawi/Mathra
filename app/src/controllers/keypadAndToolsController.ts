import {
  type CardTransformKind,
  applyMatrixOp,
  attachBlockUnit,
  transformBoardBlock,
  upsertBoardBlock,
} from "../bridge";
import { mountFormulaCatalog } from "../ui/formulaCatalog";
import { ICON_PANEL_HIDE, ICON_PANEL_PIN } from "../ui/icons";
import { escapeHtml, showToast } from "../ui/domUtils";
import { filterKeypadTemplates, type KeypadTemplateLevel } from "../ui/keypadTemplates";
import { type AppContext } from "./appContext";

export function mountKeypadAndToolsController(ctx: AppContext): void {
  const {
    mf,
    keypadSidebar,
    edgeTab,
    btnAutoHide,
    stage,
    spatialLayer,
    boardErrEl,
  } = ctx.dom;
  // Auto-Hide Left Keypad Sidebar (Fullscreen Whiteboard Mode).
  const setPeekOpen = (open: boolean) => {
    keypadSidebar.classList.toggle("peek-open", open);
    if (!open) {
      ctx.actions.hideVirtualKeyboard();
    }
  };

  const applyAutoHide = (enabled: boolean) => {
    ctx.state.isAutoHide = enabled;
    localStorage.setItem("mathra-autohide", enabled ? "1" : "0");
    keypadSidebar.classList.toggle("auto-hide", enabled);
    keypadSidebar.classList.remove("peek-open");
    edgeTab.classList.toggle("visible", enabled);
    btnAutoHide.innerHTML = enabled ? ICON_PANEL_PIN : ICON_PANEL_HIDE;
    btnAutoHide.dataset.tip = enabled ? "Sematkan panel kiri (Ctrl+\\)" : "Sembunyikan panel kiri (Ctrl+\\)";
    btnAutoHide.classList.toggle("is-on", enabled);
  };

  applyAutoHide(ctx.state.isAutoHide);

  // Keypad category tab switching (`123`, `f(x)`, `Matriks`, `Kalkulus`, `Satuan`, `Templat`).
  keypadSidebar.querySelectorAll<HTMLButtonElement>(".keypad-tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      ctx.actions.closeComposerAbcPanel();
      const target = tab.dataset.kpad;
      keypadSidebar.querySelectorAll(".keypad-tab").forEach((t) => t.classList.remove("active"));
      keypadSidebar.querySelectorAll(".keypad-pane").forEach((p) => p.classList.remove("active"));
      tab.classList.add("active");
      keypadSidebar
        .querySelector<HTMLElement>(`.keypad-pane[data-kpane="${target}"]`)
        ?.classList.add("active");
    });
  });

  // Tab `Templat`: searchable & level-filtered quick templates for 15+ custom functions.
  const keypadTplSearch = document.getElementById("keypad-tpl-search") as HTMLInputElement | null;
  const keypadTplLevels = document.getElementById("keypad-tpl-levels");
  const keypadTplList = document.getElementById("keypad-tpl-list");
  let activeKeypadTplLevel: KeypadTemplateLevel | "Semua" = "Semua";

  const renderKeypadTemplatesList = () => {
    if (!keypadTplList) return;
    const query = keypadTplSearch?.value ?? "";
    const items = filterKeypadTemplates(query, activeKeypadTplLevel);
    keypadTplList.innerHTML = "";
    if (items.length === 0) {
      const empty = document.createElement("div");
      empty.className = "keypad-tpl-empty";
      empty.textContent = "Tidak ada templat yang cocok. Coba kata kunci lain.";
      keypadTplList.appendChild(empty);
      return;
    }
    for (const item of items) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "keypad-tpl-card";
      btn.dataset.tplId = item.id;
      btn.dataset.tplPattern = item.pattern;
      btn.setAttribute("role", "listitem");
      btn.title = `Isi kolom dengan pola ${item.title}`;
      btn.innerHTML = `
        <span class="keypad-tpl-head">
          <span class="keypad-tpl-title">${escapeHtml(item.title)}</span>
          <span class="formula-level-badge is-lvl-${item.level.toLowerCase()}">${escapeHtml(item.level)}</span>
        </span>
        <span class="keypad-tpl-hint">${escapeHtml(item.hint)}</span>
        <code class="keypad-tpl-code">${escapeHtml(item.pattern)}</code>
      `;
      btn.addEventListener("click", () => {
        const targetMf = ctx.state.activeInlineMathField ?? ctx.state.activeComposerField ?? mf;
        if (targetMf) {
          targetMf.value = item.pattern;
          targetMf.focus();
          if (window.mathVirtualKeyboard?.visible) window.mathVirtualKeyboard.hide();
          ctx.actions.syncComposerFromFields();
        }
        showToast(`Templat ${item.title} siap diubah`);
      });
      keypadTplList.appendChild(btn);
    }
  };

  keypadTplSearch?.addEventListener("input", () => renderKeypadTemplatesList());
  keypadTplLevels?.querySelectorAll<HTMLButtonElement>("[data-tpl-lvl]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const lvl = (btn.dataset.tplLvl ?? "Semua") as KeypadTemplateLevel | "Semua";
      activeKeypadTplLevel = lvl;
      keypadTplLevels
        .querySelectorAll<HTMLButtonElement>("[data-tpl-lvl]")
        .forEach((b) => b.classList.toggle("active", b === btn));
      renderKeypadTemplatesList();
    });
  });
  renderKeypadTemplatesList();

  btnAutoHide.addEventListener("click", () => applyAutoHide(!ctx.state.isAutoHide));
  edgeTab.addEventListener("click", () => {
    setPeekOpen(!keypadSidebar.classList.contains("peek-open"));
  });
  edgeTab.addEventListener("pointerenter", (e) => {
    if (ctx.state.isAutoHide && e.pointerType === "mouse") setPeekOpen(true);
  });
  keypadSidebar.addEventListener("pointerleave", (e) => {
    if (
      ctx.state.isAutoHide &&
      e.pointerType === "mouse" &&
      !document.querySelector(".drag-ghost") &&
      !keypadSidebar.classList.contains("is-drag-ghosting") &&
      !ctx.state.activeOverlay?.classList.contains("quick-add-pop")
    ) {
      setPeekOpen(false);
    }
  });
  document.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "\\") {
      e.preventDefault();
      applyAutoHide(!ctx.state.isAutoHide);
    }
  });

  // Interactive 5-Tab Draggable Keypad bindings (Tap-to-Type OR Drag-to-Board / Card / Sub-Term!).
  keypadSidebar.querySelectorAll<HTMLButtonElement>(".pad-key").forEach((key) => {
    key.addEventListener("pointerdown", (pe) => {
      if (pe.button === 2) return;
      pe.stopPropagation();
      // Keep inline `Ubah isi` / `Buat kartu` popover open so Keypad taps type straight into it.
      if (!ctx.state.activeInlineMathField) {
        ctx.actions.closeOverlay();
      }

      const action = key.dataset.action;
      if (action) {
        const targetMf = ctx.state.activeInlineMathField ?? ctx.state.activeComposerField ?? mf;
        if (targetMf) {
          if (action === "backspace") {
            if (typeof targetMf.executeCommand === "function") {
              targetMf.executeCommand("deleteBackward");
            } else {
              targetMf.value = (targetMf.value ?? "").slice(0, -1);
            }
          } else if (action === "clear") {
            if (typeof targetMf.setValue === "function") {
              targetMf.setValue("");
            } else {
              targetMf.value = "";
            }
          }
          targetMf.focus();
          if (window.mathVirtualKeyboard?.visible) window.mathVirtualKeyboard.hide();
          ctx.actions.syncComposerFromFields();
        }
        return;
      }

      const seed = key.dataset.seed;
      const tapVal = key.dataset.tap;
      const unitKey = key.dataset.unit;
      const op = key.dataset.op as "add" | "sub" | "mul" | "div" | "pow" | undefined;
      const tf = key.dataset.tf as CardTransformKind | undefined;
      const matop = key.dataset.matop as "det" | "inv" | "transpose" | undefined;
      const sym = key.dataset.sym ?? key.textContent ?? "";
      const startX = pe.clientX;
      const startY = pe.clientY;
      let ghost: HTMLDivElement | null = null;
      let hoverCard: HTMLElement | null = null;
      let hoverSub: { cardId: string; path: string; label: string; el: HTMLElement } | null = null;

      const dragThreshold = pe.pointerType === "touch" ? 14 : 6;
      const onMove = (me: PointerEvent) => {
        if (!ghost && Math.hypot(me.clientX - startX, me.clientY - startY) > dragThreshold) {
          ghost = document.createElement("div");
          ghost.className = "drag-ghost";
          ghost.textContent = tf || matop ? `Terapkan ${sym}` : unitKey ? `Satuan ${sym}` : sym;
          document.body.appendChild(ghost);
          if (tf) {
            spatialLayer.classList.add("dragging-transform");
          }
          // Fade overlay while dragging so drop targets remain visible.
          if (ctx.state.isAutoHide) {
            keypadSidebar.classList.add("is-drag-ghosting");
          }
          if (ctx.state.activeOverlay?.classList.contains("quick-add-pop")) {
            ctx.state.activeOverlay.classList.add("is-drag-ghosting");
          }
        }
        if (!ghost) return;
        ghost.style.left = `${me.clientX}px`;
        ghost.style.top = `${me.clientY}px`;

        if (tf) {
          const subHit = ctx.actions.findOverlappingSubterm(me.clientX, me.clientY);
          if (subHit) {
            hoverSub = subHit;
            hoverCard = null;
            ctx.actions.clearMergeHighlights();
            subHit.el.classList.add("subterm-hot");
            ghost.textContent = `${sym} pada ${subHit.label}`;
            return;
          }
          hoverSub = null;
          ghost.textContent = `Terapkan ${sym}`;
        }

        const hit = ctx.actions.findOverlappingBoardCard(me.clientX, me.clientY, "__pad__");
        if (hit !== hoverCard) {
          hoverCard = hit;
          if (hit) {
            const label =
              tf || matop
                ? `Terapkan ${sym}`
                : unitKey
                  ? `Pasang satuan ${sym}`
                  : op
                    ? `Gabung ${sym}`
                    : `Gabung ${sym}`;
            ctx.actions.setMergeHighlight(hit, label);
          } else {
            ctx.actions.clearMergeHighlights();
          }
        }
      };

      const onUp = async (ue: PointerEvent) => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        window.removeEventListener("pointercancel", onUp);
        spatialLayer.classList.remove("dragging-transform");
        keypadSidebar.classList.remove("is-drag-ghosting");
        ctx.state.activeOverlay?.classList.remove("is-drag-ghosting");
        ctx.actions.clearMergeHighlights();

        const wasDrag = ghost !== null;
        if (ghost) ghost.remove();

        // Tap inserts into active inline editor or active composer row input.
        if (!wasDrag) {
          const targetMf = ctx.state.activeInlineMathField ?? ctx.state.activeComposerField ?? mf;
          if (targetMf) {
            if (tapVal) {
              targetMf.insert(tapVal);
            } else if (seed) {
              targetMf.insert(seed);
            } else if (matop) {
              targetMf.insert(`${matop}(#0)`);
            } else if (op) {
              const map = { add: "+", sub: "-", mul: "\\cdot ", div: "/", pow: "^" };
              targetMf.insert(map[op]);
            } else if (tf === "sqrt") {
              targetMf.insert("\\sqrt{#0}");
            } else if (tf === "square") {
              targetMf.insert("^2");
            } else if (tf === "cube") {
              targetMf.insert("^3");
            } else if (tf === "abs") {
              targetMf.insert("\\left|#0\\right|");
            } else if (tf === "reciprocal") {
              targetMf.insert("\\frac{1}{#0}");
            } else if (tf === "negate") {
              targetMf.insert("-");
            } else if (tf === "percent") {
              targetMf.insert("\\%");
            } else if (tf) {
              targetMf.insert(`${tf}(#0)`);
            }
            targetMf.focus();
            if (window.mathVirtualKeyboard?.visible) window.mathVirtualKeyboard.hide();
            ctx.actions.syncComposerFromFields();
          }
          return;
        }

        const stageRect = stage.getBoundingClientRect();
        const insideStage =
          ue.clientX >= stageRect.left &&
          ue.clientX <= stageRect.right &&
          ue.clientY >= stageRect.top &&
          ue.clientY <= stageRect.bottom;

        // Unit chip dragged onto an existing card or empty board.
        if (unitKey) {
          if (hoverCard?.dataset.id) {
            try {
              ctx.actions.renderBoard(await attachBlockUnit(hoverCard.dataset.id, unitKey));
              ctx.state.canvas.scheduleViewportSync();
              showToast(`Satuan ${sym} dipasang ke kartu`);
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const unitSeedVal =
              unitKey === "km" || unitKey === "m" || unitKey === "L" || unitKey === "m3" || unitKey === "kg"
                ? "1"
                : unitKey === "mL"
                  ? "500"
                  : "10";
            const next = await upsertBoardBlock({
              id: `unit_${Date.now()}`,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left - 70),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top - 32),
              label: null,
              expression: `${unitSeedVal}${tapVal ?? `\\text{${unitKey}}`}`,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(next);
            ctx.state.canvas.scheduleViewportSync();
          }
          return;
        }

        // Matrix operator (`det`, `inv`, `transpose`) dropped on card or empty board.
        if (matop) {
          if (hoverCard?.dataset.id) {
            try {
              ctx.actions.renderBoard(await applyMatrixOp(hoverCard.dataset.id, matop));
              ctx.state.canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const next = await upsertBoardBlock({
              id: `mat_${Date.now()}`,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: `${matop}(\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix})`,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(next);
            ctx.state.canvas.scheduleViewportSync();
          }
          return;
        }

        // Function chip dropped on a sub-term or whole card.
        if (tf) {
          if (hoverSub) {
            try {
              const next = await transformBoardBlock(hoverSub.cardId, tf, hoverSub.path);
              ctx.actions.renderBoard(next);
              ctx.state.canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (hoverCard?.dataset.id) {
            try {
              const next = await transformBoardBlock(hoverCard.dataset.id, tf);
              ctx.actions.renderBoard(next);
              ctx.state.canvas.scheduleViewportSync();
            } catch (err) {
              boardErrEl.textContent = String(err);
            }
            return;
          }
          if (insideStage) {
            const tmplMap: Record<CardTransformKind, string> = {
              sqrt: "sqrt(16)",
              square: "5 ^ 2",
              cube: "2 ^ 3",
              abs: "abs(-5)",
              reciprocal: "1 / 2",
              negate: "-5",
              percent: "25%",
              sin: "sin(x)",
              cos: "cos(x)",
              tan: "tan(x)",
              asin: "asin(0.5)",
              acos: "acos(0.5)",
              atan: "atan(1)",
              ln: "ln(e)",
              log: "log(100)",
              exp: "exp(1)",
            };
            const next = await upsertBoardBlock({
              id: `tf_${Date.now()}`,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: tmplMap[tf],
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(next);
            ctx.state.canvas.scheduleViewportSync();
          }
          return;
        }

        // Binary operator (`+`, `-`, `*`, `/`, `^`) dropped on card or empty board.
        if (op) {
          if (hoverCard?.dataset.id) {
            ctx.actions.openQuickOperandPrompt(hoverCard.dataset.id, op, sym, ue.clientX, ue.clientY);
            return;
          }
          if (insideStage) {
            const tmpl: Record<"add" | "sub" | "mul" | "div" | "pow", string> = {
              add: "5 + 5",
              sub: "10 - 3",
              mul: "4 * 3",
              div: "12 / 4",
              pow: "2 ^ 5",
            };
            const next = await upsertBoardBlock({
              id: `op_${Date.now()}`,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: tmpl[op],
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(next);
            ctx.state.canvas.scheduleViewportSync();
          }
          return;
        }

        // Seed chip dropped on board or card.
        if (seed) {
          if (hoverCard?.dataset.id && !seed.includes("=") && !seed.includes("\\placeholder")) {
            const targetId = hoverCard.dataset.id;
            const newId = `seed_${Date.now()}`;
            const created = await upsertBoardBlock({
              id: newId,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top),
              label: null,
              expression: seed,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(created);
            ctx.actions.showMergeOperatorPicker(newId, targetId, ue.clientX, ue.clientY);
            return;
          }

          if (insideStage) {
            const next = await upsertBoardBlock({
              id: `seed_${Date.now()}`,
              x: ctx.state.canvas.screenToWorldX(ue.clientX - stageRect.left - 80),
              y: ctx.state.canvas.screenToWorldY(ue.clientY - stageRect.top - 36),
              label: null,
              expression: seed,
              history_trail: [],
              on_board: true,
              is_answer: false,
            });
            ctx.actions.renderBoard(next);
            ctx.state.canvas.scheduleViewportSync();
          }
        }
      };

      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
      window.addEventListener("pointercancel", onUp);
    });
  });

  document.getElementById("btn-export")?.addEventListener("click", () => {
    void ctx.actions.openSaveLoadModal();
  });

  // Katalog rumus dan rumus buatan sendiri (filter jenjang SD sampai Kuliah).
  const placeFormulaOnBoard = async (expr: string) => {
    const insets = ctx.actions.getSafeViewportInsets();
    const prefSx = ctx.actions.isNarrowScreen() ? Math.max(16, insets.left) : Math.max(insets.left + 24, 80);
    const prefSy = Math.max(insets.top + 16, 82);
    const slot = ctx.actions.findFreeWorldPos(
      {
        x: ctx.state.canvas.screenToWorldX(prefSx),
        y: ctx.state.canvas.screenToWorldY(prefSy),
        wPx: 256,
        hPx: 124,
      },
      { gapPx: 28 },
    );
    const newCatId = `cat_${Date.now()}`;
    const next = await upsertBoardBlock({
      id: newCatId,
      x: slot.x,
      y: slot.y,
      label: null,
      expression: expr,
      history_trail: [],
      on_board: true,
      is_answer: false,
    });
    ctx.actions.renderBoard(next);
    ctx.actions.markLatestBoardCard("block", newCatId);
    ctx.actions.toggleDrawer("none");
    showToast("Rumus ditaruh di papan");
  };

  mountFormulaCatalog({
    placeFormulaOnBoard,
    getMainMathfield: () => mf,
  });


  ctx.actions.setPeekOpen = setPeekOpen;
  ctx.actions.placeFormulaOnBoard = placeFormulaOnBoard;

}
