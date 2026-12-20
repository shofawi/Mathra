import {
  type AngleUnit,
  type BoardSnapshot,
  clearBoard,
  exportMathraJson,
  importMathraJson,
  isTauriRuntime,
  listSavedMathraFiles,
  loadStarterExamples,
  moveBoardBlock,
  readSavedMathraFile,
  redoBoard,
  removeBoardBlock,
  saveMathraFile,
  setAngleUnit,
  undoBoard,
} from "../bridge";
import {
  computeAutoTidyPositions,
  computeBoardBounds,
  findFreeBoardSlot,
  rectsOverlapWithGap,
  type ScreenRect,
  type WorldRectItem,
} from "../boardLayout";
import { CARD_SHAPE_LABELS } from "../boardTheme";
import { type BoardDrawMode, MathraCanvas3Layer } from "../canvas3Layer";
import {
  AUTO_PAN_DURATION_MS,
  BOARD_BASE_SCALE_PX,
  BOARD_ZOOM_STEP_FACTOR,
  type SafeViewportInsets,
  computeAutoFocusCamera,
} from "../ui/boardCamera";
import {
  CAMERA_IDLE_SETTLE_MS,
  CameraMotionStateManager,
  computeWorldStageTransform,
} from "../ui/boardCameraPerf";
import { isRectOutsideViewport } from "../ui/cosmicBackdrop";
import {
  formatCardFragmentLatex,
  parseConditionalForCard,
  parseProglinForCard,
} from "../ui/composerModel";
import { renderSpecialBoardCardBody } from "../ui/specialCardRenderers";
import { getAppSettings } from "../config/settings";
import {
  escapeHtml,
  renderCardStatusFoot,
  renderKatexHtml,
  renderNoteMathHtml,
  showToast,
} from "../ui/domUtils";
import { classifyCardSkinKey, syncCardSkinSlots } from "../skins";
import {
  type AndroidClipboardGlobal,
  copyTextToClipboard,
} from "../io/clipboardAndExport";
import { type AppContext } from "./appContext";

export function mountBoardController(ctx: AppContext): void {
  const {
    btnDrawerCards,
    stage,
    spatialLayer,
    worldStage,
    btnTheme,
    cardsDrawerList,
    boardErrEl,
    btnUndo,
    btnRedo,
  } = ctx.dom;
  const {
    floatingSteps,
    boardWidgets,
    boardCardElMap,
    stepCardElMap,
    cardDimCache,
    cardZMap,
    prevCardShapeMap,
    curves,
  } = ctx.state;
  const cameraMotion = new CameraMotionStateManager({
    rootEl: document.body,
    idleMs: CAMERA_IDLE_SETTLE_MS,
    onIdle: () => {
      syncWorldAnchoredCards(false);
    },
  });

  const syncWorldAnchoredCards = (isInteractive = false) => {
    if (!ctx.state.canvas) return;
    const z = ctx.actions.getCardZoom();
    document.body.classList.toggle("skin-lod-far", z < 0.55);

    if (isInteractive) {
      cameraMotion.markMoving();
    } else {
      cameraMotion.settleNow();
    }

    const pct = Math.round(ctx.state.canvas.getZoomFactor() * 100);
    const zoomPctBtn = document.getElementById("btn-reset-view");
    if (zoomPctBtn) {
      zoomPctBtn.textContent = `${pct}%`;
    }
    const cameraRevealPct = document.getElementById("camera-reveal-pct");
    if (cameraRevealPct) {
      cameraRevealPct.textContent = `${pct}%`;
    }

    // Fase 1 (Nol Reflow saat pan/zoom): ambil ukuran viewport dari state kanvas & dimensi kartu dari ResizeObserver cache.
    const vp = ctx.state.canvas.getViewportSize();
    const viewW = vp.width || window.innerWidth || 1280;
    const viewH = vp.height || window.innerHeight || 800;
    const activeEl = document.activeElement as Node | null;
    const CULL_BUFFER_PX = 350;
    const allowLayoutRead = !isInteractive;

    const isFocusedInside = (el: HTMLElement): boolean =>
      Boolean(activeEl && typeof el.contains === "function" && el.contains(activeEl));

    // Fase 2 (Single World Transform Stage): perbarui 1 transformasi CSS di `#board-world-stage`
    // untuk seluruh kartu/langkah/widget sekaligus (0 mutasi transform per-kartu saat pan/zoom!).
    if (worldStage !== spatialLayer) {
      worldStage.style.transform = computeWorldStageTransform(ctx.state.canvas.getCameraState());
    }

    // Fase 3 (Overscan Culling ringan tanpa reflow): hanya toggle `.is-offscreen` memakai CardDimensionCache.
    if (ctx.state.latestSnapshot) {
      for (const block of ctx.state.latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = boardCardElMap.get(block.id);
        if (!card) continue;
        if (card.classList.contains("dragging")) {
          card.classList.remove("is-offscreen");
          continue;
        }
        const sx = ctx.state.canvas.worldToScreenX(block.x);
        const sy = ctx.state.canvas.worldToScreenY(block.y);
        if (worldStage === spatialLayer) {
          ctx.actions.positionWorldCard(card, sx, sy, z, isInteractive);
        }
        const sz = cardDimCache.get(`block:${block.id}`, card, 260, 150, allowLayoutRead);
        const offscreen =
          !isFocusedInside(card) &&
          isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
        card.classList.toggle("is-offscreen", offscreen);
      }
    }
    for (const st of floatingSteps) {
      const el =
        stepCardElMap.get(st.id) ??
        document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(st.id)}"]`);
      if (!el) continue;
      if (el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) {
        el.classList.remove("is-offscreen");
        continue;
      }
      const sx = ctx.state.canvas.worldToScreenX(st.x);
      const sy = ctx.state.canvas.worldToScreenY(st.y);
      if (worldStage === spatialLayer) {
        ctx.actions.positionWorldCard(el, sx, sy, z, isInteractive);
      }
      const sz = cardDimCache.get(`step:${st.id}`, el, 360, 280, allowLayoutRead);
      const offscreen =
        !isFocusedInside(el) &&
        isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
      el.classList.toggle("is-offscreen", offscreen);
    }
    for (const w of boardWidgets) {
      const el = w.el;
      if (!el) continue;
      if (el.classList.contains("dragging") || el.classList.contains("is-fullscreen")) {
        el.classList.remove("is-offscreen");
        w.setOffscreenPaused?.(false);
        continue;
      }
      const sx = ctx.state.canvas.worldToScreenX(w.x);
      const sy = ctx.state.canvas.worldToScreenY(w.y);
      if (worldStage === spatialLayer) {
        ctx.actions.positionWorldCard(el, sx, sy, z, isInteractive);
      }
      const sz = cardDimCache.get(`widget:${w.id}`, el, 360, 320, allowLayoutRead);
      const offscreen =
        !isFocusedInside(el) &&
        isRectOutsideViewport(sx, sy, sz.w * z, sz.h * z, viewW, viewH, CULL_BUFFER_PX);
      el.classList.toggle("is-offscreen", offscreen);
      w.setOffscreenPaused?.(offscreen);
    }
    ctx.actions.syncStepCardThemesAndBranches(undefined, isInteractive);
  };

  ctx.state.canvas = new MathraCanvas3Layer(stage, {
    boardOnly: true,
    onViewportTransform: syncWorldAnchoredCards,
    onPanDragStateChange: (active) => cameraMotion.setDragging(active),
    onStrokesChange: () => ctx.actions.scheduleSessionSave(),
  });
  if (worldStage !== spatialLayer) {
    worldStage.style.transform = computeWorldStageTransform(ctx.state.canvas.getCameraState());
  }

  const penToolbar = document.getElementById("pen-toolbar") as HTMLElement | null;
  const btnPenToggle = document.getElementById("btn-pen-toggle") as HTMLButtonElement | null;
  const resolvePenColor = (choice: string) =>
    choice === "auto" ? (ctx.state.currentTheme === "dark" ? "#f8fafc" : "#0f172a") : choice;

  const setPenUiMode = (mode: BoardDrawMode) => {
    ctx.state.canvas.setDrawStyle(resolvePenColor(ctx.state.activePenColorChoice), 3);
    ctx.state.canvas.setDrawMode(mode);
    const on = mode !== "off";
    btnPenToggle?.classList.toggle("is-on", on);
    if (penToolbar) penToolbar.style.display = on ? "inline-flex" : "none";
    spatialLayer.classList.toggle("is-pen-active", on);
    if (on) {
      ctx.state.activePenTool = mode;
      penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-tool]").forEach((b) => {
        b.classList.toggle("is-on", b.dataset.penTool === mode);
      });
    }
  };

  btnPenToggle?.addEventListener("click", () => {
    setPenUiMode(ctx.state.canvas.getDrawMode() === "off" ? ctx.state.activePenTool : "off");
  });
  document.getElementById("btn-pen-done")?.addEventListener("click", () => setPenUiMode("off"));
  document.getElementById("btn-pen-undo")?.addEventListener("click", () => {
    if (!ctx.state.canvas.undoStroke()) showToast("Tidak ada goresan untuk dibatalkan");
  });
  document.getElementById("btn-pen-clear")?.addEventListener("click", () => {
    ctx.state.canvas.clearStrokes();
    showToast("Semua coretan dihapus");
  });
  penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-tool]").forEach((b) => {
    b.addEventListener("click", () => {
      const t = b.dataset.penTool as Exclude<BoardDrawMode, "off">;
      if (t) setPenUiMode(t);
    });
  });
  penToolbar?.querySelectorAll<HTMLButtonElement>("[data-pen-color]").forEach((b) => {
    b.addEventListener("click", () => {
      ctx.state.activePenColorChoice = b.dataset.penColor || "auto";
      penToolbar.querySelectorAll<HTMLButtonElement>("[data-pen-color]").forEach((el) => {
        el.classList.toggle("is-on", el === b);
      });
      ctx.state.canvas.setDrawStyle(resolvePenColor(ctx.state.activePenColorChoice), 3);
      if (ctx.state.canvas.getDrawMode() === "eraser") setPenUiMode("pen");
    });
  });

  btnTheme.addEventListener("click", () => {
    ctx.actions.applyTheme(ctx.state.currentTheme === "dark" ? "light" : "dark");
  });

  // Pemilih latar papan (Orbital, Blueprint, Sektor, Grid, Polos) dengan simpan otomatis.
  const getSafeViewportInsets = (): SafeViewportInsets => {
    const narrow = window.innerWidth <= 720;
    const topbarEl = document.querySelector<HTMLElement>(".topbar");
    const topHidden = document.body.classList.contains("is-topbar-autohide-on") &&
      !document.body.classList.contains("is-topbar-peek");
    const topH = topHidden ? 16 : Math.max(52, topbarEl?.offsetHeight || 52) + 12;
    const bottomH = narrow ? 78 : 66;
    const keypad = ctx.dom.keypadSidebar;
    const keypadDockedOpen =
      !narrow &&
      keypad &&
      !keypad.classList.contains("auto-hide") &&
      (keypad.offsetWidth || 0) > 0;
    const leftPad = keypadDockedOpen ? 24 : narrow ? 14 : 28;
    const rightPad = narrow ? 14 : 28;
    return { top: topH, right: rightPad, bottom: bottomH, left: leftPad };
  };

  const getBoardCardRectPx = (id: string, kind: "block" | "step"): ScreenRect | null => {
    if (kind === "block") {
      const b = ctx.state.latestSnapshot?.blocks.find((item) => item.id === id && item.on_board);
      if (!b) return null;
      const el = boardCardElMap.get(b.id);
      const w = Math.max(el?.offsetWidth || 220, 140);
      const h = Math.max(el?.offsetHeight || 110, 64);
      return {
        x: b.x * BOARD_BASE_SCALE_PX,
        y: -b.y * BOARD_BASE_SCALE_PX,
        w,
        h,
      };
    }
    const st = floatingSteps.find((item) => item.id === id);
    if (!st) return null;
    const el = document.querySelector<HTMLElement>(
      `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
    );
    const w = Math.max(el?.offsetWidth || 440, 280);
    const h = Math.max(el?.offsetHeight || 340, 180);
    return {
      x: st.x * BOARD_BASE_SCALE_PX,
      y: -st.y * BOARD_BASE_SCALE_PX,
      w,
      h,
    };
  };

  const collectOccupiedBoardRectsPx = (excludeId?: string): ScreenRect[] => {
    const rects: ScreenRect[] = [];
    if (ctx.state.latestSnapshot) {
      for (const b of ctx.state.latestSnapshot.blocks) {
        if (!b.on_board || b.id === excludeId) continue;
        const r = getBoardCardRectPx(b.id, "block");
        if (r) rects.push(r);
      }
    }
    for (const st of floatingSteps) {
      if (st.id === excludeId || st.fullscreen) continue;
      const r = getBoardCardRectPx(st.id, "step");
      if (r) rects.push(r);
    }
    for (const w of boardWidgets) {
      if (w.id === excludeId) continue;
      const ww = Math.max(w.el?.offsetWidth || 320, 240);
      const wh = Math.max(w.el?.offsetHeight || 240, 160);
      rects.push({
        x: w.x * BOARD_BASE_SCALE_PX,
        y: -w.y * BOARD_BASE_SCALE_PX,
        w: ww,
        h: wh,
      });
    }
    return rects;
  };

  const findFreeWorldPos = (
    preferred: { x: number; y: number; wPx?: number; hPx?: number },
    opts?: {
      mode?: "default" | "child_right";
      parentId?: string;
      excludeId?: string;
      extraOccupiedPx?: ScreenRect[];
      gapPx?: number;
    },
  ): { x: number; y: number; rectPx: ScreenRect } => {
    const wPx = preferred.wPx ?? 240;
    const hPx = preferred.hPx ?? 120;
    const prefRect: ScreenRect = {
      x: preferred.x * BOARD_BASE_SCALE_PX,
      y: -preferred.y * BOARD_BASE_SCALE_PX,
      w: wPx,
      h: hPx,
    };
    const occupied = collectOccupiedBoardRectsPx(opts?.excludeId);
    if (opts?.extraOccupiedPx?.length) {
      occupied.push(...opts.extraOccupiedPx);
    }
    const parentRect = opts?.parentId ? getBoardCardRectPx(opts.parentId, "block") : null;
    const chosen = findFreeBoardSlot(prefRect, occupied, {
      gap: opts?.gapPx ?? 28,
      mode: opts?.mode ?? "default",
      parentRect,
    });
    return {
      x: chosen.x / BOARD_BASE_SCALE_PX,
      y: -chosen.y / BOARD_BASE_SCALE_PX,
      rectPx: chosen,
    };
  };

  let latestPulseTimer: number | null = null;

  const resolveLatestCardWorld = (): {
    kind: "block" | "step";
    id: string;
    x: number;
    y: number;
    w: number;
    h: number;
    el: HTMLElement | null;
  } | null => {
    const id = ctx.state.latestCardId;
    const kind = ctx.state.latestCardKind;
    if (!id || !kind) return null;
    const rectPx = getBoardCardRectPx(id, kind);
    if (!rectPx) return null;
    const el =
      kind === "block"
        ? (boardCardElMap.get(id) ?? null)
        : document.querySelector<HTMLElement>(`.step-float-card[data-step-id="${CSS.escape(id)}"]`);
    return {
      kind,
      id,
      x: rectPx.x / BOARD_BASE_SCALE_PX,
      y: -rectPx.y / BOARD_BASE_SCALE_PX,
      w: rectPx.w / BOARD_BASE_SCALE_PX,
      h: rectPx.h / BOARD_BASE_SCALE_PX,
      el,
    };
  };

  const refreshLatestButtonState = () => {
    const btnLatest = document.getElementById("btn-board-latest") as HTMLButtonElement | null;
    const live = resolveLatestCardWorld();
    if (!live && ctx.state.latestCardId) {
      ctx.state.latestCardId = null;
      ctx.state.latestCardKind = null;
    }
    if (btnLatest) {
      btnLatest.disabled = !live;
      btnLatest.classList.toggle("is-disabled", !live);
      btnLatest.title = live
        ? "Lompat ke kartu terbaru"
        : "Belum ada kartu baru di papan";
    }
  };

  const applyLatestBadgeToDom = (pulse = false) => {
    spatialLayer.querySelectorAll<HTMLElement>(".is-latest-card").forEach((el) => {
      el.classList.remove("is-latest-card", "is-just-created");
    });
    spatialLayer.querySelectorAll<HTMLElement>(".card-new-badge").forEach((b) => b.remove());

    const live = resolveLatestCardWorld();
    refreshLatestButtonState();
    if (!live?.el) return;

    live.el.classList.add("is-latest-card");
    const badge = document.createElement("span");
    badge.className = "card-new-badge";
    badge.textContent = "Baru";
    badge.setAttribute("aria-label", "Kartu terbaru");

    if (live.kind === "block") {
      const head = live.el.querySelector(".board-card-head");
      const menuBtn = head?.querySelector(".card-menu-btn");
      if (head && menuBtn && typeof head.insertBefore === "function") {
        head.insertBefore(badge, menuBtn);
      } else if (head) {
        head.appendChild(badge);
      } else {
        live.el.appendChild(badge);
      }
    } else {
      const titleWrap = live.el.querySelector(".step-float-title-wrap");
      if (titleWrap) {
        titleWrap.appendChild(badge);
      } else {
        live.el.appendChild(badge);
      }
    }

    if (pulse) {
      live.el.classList.add("is-just-created");
      if (latestPulseTimer !== null) window.clearTimeout(latestPulseTimer);
      latestPulseTimer = window.setTimeout(() => {
        latestPulseTimer = null;
        live.el?.classList.remove("is-just-created");
      }, 2500);
    }
  };

  const focusLatestBoardCard = (announce = false) => {
    const live = resolveLatestCardWorld();
    if (!live) {
      if (announce) showToast("Belum ada kartu baru");
      return;
    }
    ctx.actions.bringCardToFront(live.id, true);
    const vp = ctx.state.canvas.getViewportSize();
    const { target, needsMove } = computeAutoFocusCamera(
      ctx.state.canvas.getCameraState(),
      { x: live.x, y: live.y, w: live.w, h: live.h },
      vp.width,
      vp.height,
      getSafeViewportInsets(),
      true,
    );
    if (needsMove) {
      ctx.state.canvas.animateCameraTo(target, AUTO_PAN_DURATION_MS);
    }
    if (announce) showToast("Fokus ke kartu terbaru");
  };

  const markLatestBoardCard = (
    kind: "block" | "step",
    id: string,
    opts?: { autoPan?: boolean; forceCenter?: boolean },
  ) => {
    ctx.state.latestCardId = id;
    ctx.state.latestCardKind = kind;
    ctx.actions.bringCardToFront(id, false);
    applyLatestBadgeToDom(true);
    if (opts?.autoPan === false) return;
    const live = resolveLatestCardWorld();
    if (!live) return;
    const vp = ctx.state.canvas.getViewportSize();
    const { target, needsMove } = computeAutoFocusCamera(
      ctx.state.canvas.getCameraState(),
      { x: live.x, y: live.y, w: live.w, h: live.h },
      vp.width,
      vp.height,
      getSafeViewportInsets(),
      Boolean(opts?.forceCenter),
    );
    if (needsMove) {
      ctx.state.canvas.animateCameraTo(target, AUTO_PAN_DURATION_MS);
    }
  };

  const nudgeStepCardPostLayout = (stepId: string) => {
    const st = floatingSteps.find((item) => item.id === stepId);
    if (!st || st.fullscreen) return;
    const el = document.querySelector<HTMLElement>(
      `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
    );
    if (!el) return;
    const actualW = Math.max(el.offsetWidth || 440, 280);
    const actualH = Math.max(el.offsetHeight || 340, 180);
    const curRect: ScreenRect = {
      x: st.x * BOARD_BASE_SCALE_PX,
      y: -st.y * BOARD_BASE_SCALE_PX,
      w: actualW,
      h: actualH,
    };
    const others = collectOccupiedBoardRectsPx(stepId);
    if (!others.some((o) => rectsOverlapWithGap(curRect, o, 24))) {
      return;
    }
    const parentRect = st.sourceBlockId ? getBoardCardRectPx(st.sourceBlockId, "block") : null;
    const nextSlot = findFreeBoardSlot(curRect, others, {
      gap: 28,
      mode: parentRect ? "child_right" : "default",
      parentRect,
    });
    st.x = nextSlot.x / BOARD_BASE_SCALE_PX;
    st.y = -nextSlot.y / BOARD_BASE_SCALE_PX;
    const sx = ctx.state.canvas.worldToScreenX(st.x);
    const sy = ctx.state.canvas.worldToScreenY(st.y);
    ctx.actions.positionWorldCard(el, sx, sy, ctx.actions.getCardZoom(), false);
    ctx.actions.syncStepCardThemesAndBranches();
    if (ctx.state.latestCardId === stepId) {
      const vp = ctx.state.canvas.getViewportSize();
      const { target, needsMove } = computeAutoFocusCamera(
        ctx.state.canvas.getCameraState(),
        {
          x: st.x,
          y: st.y,
          w: actualW / BOARD_BASE_SCALE_PX,
          h: actualH / BOARD_BASE_SCALE_PX,
        },
        vp.width,
        vp.height,
        getSafeViewportInsets(),
        false,
      );
      if (needsMove) {
        ctx.state.canvas.animateCameraTo(target, AUTO_PAN_DURATION_MS);
      }
    }
  };

  const collectWorldCardRects = (): WorldRectItem[] => {
    const scalePx = BOARD_BASE_SCALE_PX;
    const items: WorldRectItem[] = [];
    if (ctx.state.latestSnapshot) {
      for (const b of ctx.state.latestSnapshot.blocks) {
        if (!b.on_board) continue;
        const el = boardCardElMap.get(b.id);
        const wPx = el ? Math.max(el.offsetWidth, 120) : 180;
        const hPx = el ? Math.max(el.offsetHeight, 56) : 84;
        items.push({ id: b.id, x: b.x, y: b.y, w: wPx / scalePx, h: hPx / scalePx });
      }
    }
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      const wPx = el ? Math.max(el.offsetWidth, 280) : 360;
      const hPx = el ? Math.max(el.offsetHeight, 180) : 280;
      items.push({ id: st.id, x: st.x, y: st.y, w: wPx / scalePx, h: hPx / scalePx });
    }
    for (const w of boardWidgets) {
      const wPx = w.el ? Math.max(w.el.offsetWidth, 260) : 320;
      const hPx = w.el ? Math.max(w.el.offsetHeight, 180) : 240;
      items.push({ id: w.id, x: w.x, y: w.y, w: wPx / scalePx, h: hPx / scalePx });
    }
    return items;
  };

  const fitAllToBoard = (announce = false) => {
    const items = collectWorldCardRects();
    const bounds = computeBoardBounds(items);
    if (!bounds) {
      ctx.state.canvas.resetView();
      if (announce) showToast("Papan kosong, kembali ke tengah");
      return;
    }
    const insets = getSafeViewportInsets();
    ctx.state.canvas.fitWorldBounds(bounds.minX, bounds.minY, bounds.maxX, bounds.maxY, insets);
    if (announce) showToast("Semua kartu dipaskan ke layar");
  };

  const tidyBoardLayout = async () => {
    const onBoardBlocks = (ctx.state.latestSnapshot?.blocks ?? []).filter((b) => b.on_board);
    if (onBoardBlocks.length === 0 && floatingSteps.length === 0 && boardWidgets.length === 0) {
      ctx.state.canvas.resetView();
      showToast("Belum ada kartu untuk dirapikan");
      return;
    }
    const scalePx = Math.max(12, ctx.state.canvas.getZoomFactor() * 56);
    const z = ctx.actions.getCardZoom();
    const blockInputs = onBoardBlocks.map((b) => {
      const el = boardCardElMap.get(b.id);
      const wPx = el ? Math.max(el.offsetWidth * z, 120) : 170;
      const hPx = el ? Math.max(el.offsetHeight * z, 56) : 76;
      return { id: b.id, x: b.x, y: b.y, w: wPx / scalePx, h: hPx / scalePx };
    });
    const stepInputs = floatingSteps.map((st) => {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      const wPx = el ? Math.max(el.offsetWidth * z, 290) : 340;
      const hPx = el ? Math.max(el.offsetHeight * z, 180) : 260;
      return { id: st.id, sourceBlockId: st.sourceBlockId ?? "", w: wPx / scalePx, h: hPx / scalePx };
    });
    const widgetInputs = boardWidgets.map((w) => {
      const wPx = w.el ? Math.max(w.el.offsetWidth * z, 280) : 320;
      const hPx = w.el ? Math.max(w.el.offsetHeight * z, 180) : 240;
      return { id: w.id, w: wPx / scalePx, h: hPx / scalePx };
    });
    const maxCols = window.innerWidth <= 560 ? 1 : window.innerWidth <= 960 ? 2 : 3;
    const layout = computeAutoTidyPositions(blockInputs, stepInputs, widgetInputs, maxCols);

    let lastSnap: BoardSnapshot | null = ctx.state.latestSnapshot;
    for (const b of onBoardBlocks) {
      const target = layout.blocks[b.id];
      if (!target) continue;
      if (Math.abs(b.x - target.x) > 0.02 || Math.abs(b.y - target.y) > 0.02) {
        lastSnap = await moveBoardBlock(b.id, target.x, target.y, true);
      }
    }
    for (const st of floatingSteps) {
      const target = layout.steps[st.id];
      if (target) {
        st.x = target.x;
        st.y = target.y;
      }
    }
    for (const w of boardWidgets) {
      const target = layout.widgets[w.id];
      if (target) {
        w.x = target.x;
        w.y = target.y;
      }
    }
    if (lastSnap) {
      renderBoard(lastSnap);
    }
    ctx.actions.renderFloatingSteps();
    syncWorldAnchoredCards();
    fitAllToBoard(false);
    showToast("Susunan kartu dirapikan");
  };

  document.getElementById("btn-zoom-in")?.addEventListener("click", () =>
    ctx.state.canvas.zoomBy(BOARD_ZOOM_STEP_FACTOR),
  );
  document.getElementById("btn-zoom-out")?.addEventListener("click", () =>
    ctx.state.canvas.zoomBy(1 / BOARD_ZOOM_STEP_FACTOR),
  );
  document.getElementById("btn-reset-view")?.addEventListener("click", () => {
    ctx.state.canvas.setZoomFactor(1);
    const items = collectWorldCardRects();
    if (items.length === 0) return;
    const vp = ctx.state.canvas.getViewportSize();
    const z = ctx.actions.getCardZoom();
    const anyVisible = items.some((it) => {
      const sx = ctx.state.canvas.worldToScreenX(it.x);
      const sy = ctx.state.canvas.worldToScreenY(it.y);
      const w = it.w * BOARD_BASE_SCALE_PX * z;
      const h = it.h * BOARD_BASE_SCALE_PX * z;
      return sx + w > 16 && sx < vp.width - 16 && sy + h > 16 && sy < vp.height - 16;
    });
    if (!anyVisible) {
      const live = resolveLatestCardWorld();
      if (live) {
        ctx.state.canvas.centerOnWorld(live.x + live.w * 0.5, live.y - live.h * 0.5);
      } else {
        const first = items[0];
        ctx.state.canvas.centerOnWorld(first.x + first.w * 0.5, first.y - first.h * 0.5);
      }
    }
  });
  document.getElementById("btn-board-fit")?.addEventListener("click", () => fitAllToBoard(true));
  document.getElementById("btn-board-latest")?.addEventListener("click", () => focusLatestBoardCard(true));
  document.getElementById("btn-board-tidy")?.addEventListener("click", () => {
    void tidyBoardLayout();
  });

  ctx.actions.onTopbarLayoutChanged = () => {
    requestAnimationFrame(() => {
      ctx.state.canvas.resize(false);
      ctx.state.graphCanvas.resize(false);
      syncWorldAnchoredCards();
    });
  };

  // Mode SS bersih (`btn-clean-ss`, `Shift+F`, `Esc` untuk keluar)
  const performClearAllBoard = async () => {
    try {
      floatingSteps.length = 0;
      for (const w of boardWidgets) w.onDestroy?.();
      boardWidgets.length = 0;
      ctx.state.latestCardId = null;
      ctx.state.latestCardKind = null;
      refreshLatestButtonState();
      ctx.actions.renderFloatingSteps();
      ctx.actions.syncBoardWidgetsDom();
      const next = await clearBoard();
      renderBoard(next);
      ctx.state.canvas.scheduleViewportSync();
      showToast("Papan dibersihkan. Klik Undo untuk kembalikan.");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  };

  // Wire bulk actions inside the Kartu drawer (`Muat contoh`, `Tutup langkah`, & 2-click `Bersihkan`).
  document.getElementById("btn-load-examples")?.addEventListener("click", async () => {
    try {
      renderBoard(await loadStarterExamples());
      ctx.state.canvas.scheduleViewportSync();
      ctx.actions.toggleDrawer("none");
      showToast("4 kartu contoh dimuat ke papan");
    } catch (err) {
      boardErrEl.textContent = String(err);
    }
  });

  document.getElementById("btn-close-all-steps")?.addEventListener("click", () => {
    if (floatingSteps.length === 0) {
      showToast("Tidak ada jendela langkah yang terbuka");
      return;
    }
    floatingSteps.length = 0;
    ctx.actions.renderFloatingSteps();
    showToast("Semua jendela langkah ditutup");
  });

  const btnClearAllDrawer = document.getElementById("btn-clear-all-cards") as HTMLButtonElement | null;
  let drawerClearArmed = false;
  let drawerClearTimer: number | null = null;
  btnClearAllDrawer?.addEventListener("click", async () => {
    if (!drawerClearArmed) {
      drawerClearArmed = true;
      btnClearAllDrawer.textContent = "Yakin hapus semua?";
      btnClearAllDrawer.classList.add("is-armed");
      if (drawerClearTimer !== null) window.clearTimeout(drawerClearTimer);
      drawerClearTimer = window.setTimeout(() => {
        drawerClearArmed = false;
        btnClearAllDrawer.textContent = "Bersihkan papan";
        btnClearAllDrawer.classList.remove("is-armed");
      }, 3200);
      return;
    }
    drawerClearArmed = false;
    if (drawerClearTimer !== null) {
      window.clearTimeout(drawerClearTimer);
      drawerClearTimer = null;
    }
    btnClearAllDrawer.textContent = "Bersihkan papan";
    btnClearAllDrawer.classList.remove("is-armed");
    ctx.actions.toggleDrawer("none");
    await performClearAllBoard();
  });

  const renderSpatialCards = (snap: BoardSnapshot) => {
    spatialLayer.querySelectorAll(".board-card").forEach((el) => el.remove());
    boardCardElMap.clear();
    const seenIds = new Set<string>();

    for (const block of snap.blocks) {
      if (!block.on_board) continue;
      seenIds.add(block.id);
      const ev = snap.evaluations[block.id];
      const classifiedSkin = classifyCardSkinKey(block, ev);
      const shape = classifiedSkin.parentShape;
      const prevShape = prevCardShapeMap.get(block.id);
      const didEvolve = prevShape !== undefined && prevShape !== shape;
      prevCardShapeMap.set(block.id, shape);

      const card = document.createElement("div");
      card.className = [
        "board-card",
        `shape-${shape}`,
        block.is_note ? "is-note" : "",
        block.is_answer ? "is-answer" : "",
        didEvolve ? "is-evolving" : "",
      ]
        .filter(Boolean)
        .join(" ");
      card.dataset.shape = shape;
      if (block.color_tag) {
        card.dataset.colorTag = block.color_tag;
      }
      ctx.actions.applyCardCustomColorVars(card, block.color_tag);
      card.dataset.id = block.id;
      boardCardElMap.set(block.id, card);
      const savedCardZ = cardZMap.get(block.id);
      if (savedCardZ !== undefined) {
        card.style.zIndex = String(savedCardZ);
      }
      const initSx = Math.round(ctx.state.canvas.worldToScreenX(block.x));
      const initSy = Math.round(ctx.state.canvas.worldToScreenY(block.y));
      ctx.actions.positionWorldCard(card, initSx, initSy, ctx.actions.getCardZoom());

      if (didEvolve) {
        showToast(`Kartu berevolusi: ${CARD_SHAPE_LABELS[prevShape]} → ${CARD_SHAPE_LABELS[shape]}`);
        window.setTimeout(() => card.classList.remove("is-evolving"), 520);
      }

      if (block.is_note) {
        const noteHeadTitle = block.title?.trim() || "catatan";
        card.innerHTML = `
          <div class="board-card-head">
            <span class="board-card-meta ${block.title ? "is-custom-title" : ""}" title="Klik 2× untuk ganti judul">${escapeHtml(noteHeadTitle)}</span>
            <button class="card-menu-btn" type="button" title="Menu catatan">⋮</button>
          </div>
          <div class="board-note-body" title="Klik 2× untuk ubah catatan">${renderNoteMathHtml(block.expression)}</div>
        `;
        card.querySelector(".board-card-meta")!.addEventListener("dblclick", (de) => {
          de.stopPropagation();
          ctx.actions.openInlineCardTitleEditor(block, card.getBoundingClientRect());
        });
        card.querySelector(".card-menu-btn")!.addEventListener("click", (ce) => {
          ce.stopPropagation();
          const r = (ce.currentTarget as HTMLElement).getBoundingClientRect();
          void ctx.actions.openCardContextMenu(block, r.left, r.bottom + 4);
        });
        card.addEventListener("contextmenu", (ce) => {
          ce.preventDefault();
          ce.stopPropagation();
          void ctx.actions.openCardContextMenu(block, ce.clientX, ce.clientY);
        });
        card.querySelector(".board-note-body")!.addEventListener("dblclick", (de) => {
          de.stopPropagation();
          ctx.actions.openInlineNoteEditor(block, block.x, block.y, card.getBoundingClientRect());
        });
      } else {
      const trail = block.history_trail ?? [];
      const trailHtml =
        trail.length > 0
          ? `<div class="board-card-trail" title="${escapeHtml(trail.join(" → "))}">↳ ${escapeHtml(trail[trail.length - 1])}</div>`
          : "";

      const condParts = !block.is_answer ? parseConditionalForCard(block.expression) : null;
      const proglinParts =
        !block.is_answer && !condParts ? parseProglinForCard(block.expression) : null;
      const specialCard =
        !block.is_answer && !condParts && !proglinParts
          ? renderSpecialBoardCardBody(block.expression, ev, renderKatexHtml)
          : null;
      const isEllipsisSeries =
        !block.is_answer &&
        !condParts &&
        !proglinParts &&
        !specialCard &&
        /(?:\.\.\.|…|\\dots|\\cdots|\\ldots)/.test(block.expression);
      const exprLatex = !block.is_answer && ev?.interactive_latex ? ev.interactive_latex : ev?.expr_latex || block.expression;
      const useInteractive = !block.is_answer && !condParts && !proglinParts && !specialCard && Boolean(ev?.interactive_latex);
      const exprBodyHtml = condParts
        ? `<div class="cond-card-block">
            <div class="cond-card-row">
              <span class="cond-card-tag is-if">Jika</span>
              <div class="cond-card-lines">${condParts.premises
                .map((p) => `<div class="cond-card-math">${renderKatexHtml(formatCardFragmentLatex(p), false)}</div>`)
                .join("")}</div>
            </div>
            <div class="cond-card-row">
              <span class="cond-card-tag is-find">Cari</span>
              <div class="cond-card-lines"><div class="cond-card-math">${renderKatexHtml(formatCardFragmentLatex(condParts.target), false)}</div></div>
            </div>
          </div>`
        : proglinParts
          ? `<div class="cond-card-block proglin-card-block">
              <div class="cond-card-row">
                <span class="cond-card-tag is-proglin-goal">${proglinParts.goal === "min" ? "Minimalkan" : "Maksimalkan"}</span>
                <div class="cond-card-lines"><div class="cond-card-math">${renderKatexHtml(formatCardFragmentLatex(proglinParts.objective), false)}</div></div>
              </div>
              <div class="cond-card-row">
                <span class="cond-card-tag is-if">Kendala</span>
                <div class="cond-card-lines">${proglinParts.constraints
                  .map((c) => `<div class="cond-card-math">${renderKatexHtml(formatCardFragmentLatex(c), false)}</div>`)
                  .join("")}</div>
              </div>
            </div>`
          : specialCard
            ? specialCard.bodyHtml
            : renderKatexHtml(exprLatex, useInteractive);
      const proglinActionHtml = proglinParts
        ? `<div class="proglin-card-actions">
            <button
              class="btn-subtle proglin-graph-jump-btn"
              type="button"
              data-proglin-graph-open="1"
              data-proglin-expr="${escapeHtml(block.expression)}"
              title="Buka daerah kendala dan titik optimum di Studio Grafik 2D"
            >Lihat Daerah di Grafik ↗</button>
          </div>`
        : specialCard?.actionHtml ?? "";
      const subterms = ev?.subterms ?? [];
      const subtermHtml = subterms.length
        ? `<div class="subterm-strip has-subterms">${subterms
            .map(
              (st) =>
                `<span class="subterm-pill" data-path="${st.path}" data-plain="${st.plain.replace(/"/g, "&quot;")}">${renderKatexHtml(st.latex)}</span>`,
            )
            .join("")}</div>`
        : "";

      const resHtml = renderCardStatusFoot(block, ev);

      const defaultBadge = block.is_answer
        ? "hasil"
        : block.label
          ? `var ${block.label}`
          : condParts
            ? "bersyarat"
            : proglinParts
              ? "proglin"
              : specialCard
                ? specialCard.badge
                : isEllipsisSeries
                ? "deret"
                : CARD_SHAPE_LABELS[shape];
      const displayMeta = block.title?.trim() || defaultBadge;
      const varSubBadge =
        block.title?.trim() && block.label
          ? `<span class="card-var-chip">${escapeHtml(block.label)}</span>`
          : "";
      const shapeAccentSvg =
        shape === "function"
          ? `<svg class="card-shape-watermark" xmlns="http://www.w3.org/2000/svg" width="54" height="24" viewBox="0 0 54 24" aria-hidden="true"><path d="M2 18 C 12 2, 22 22, 34 8 S 46 2, 52 10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`
          : "";

      card.innerHTML = `
        ${shapeAccentSvg}
        <div class="board-card-head">
          <span class="board-card-meta ${block.title ? "is-custom-title" : ""}" title="Klik 2× untuk ganti judul">${escapeHtml(displayMeta)}${varSubBadge}</span>
          <button class="card-menu-btn" type="button" title="Menu kartu">⋮</button>
        </div>
        ${trailHtml}
        <div class="board-card-expr" title="${
          condParts
            ? "Klik 2× untuk ubah syarat dan target di Composer"
            : proglinParts
              ? "Klik 2× untuk ubah kendala dan tujuan di Composer"
              : "Klik 2× pada angka untuk ganti nilai"
        }">${exprBodyHtml}</div>
        ${proglinActionHtml}
        ${subtermHtml}
        <div class="board-card-foot">${resHtml}</div>
      `;

      card.querySelector(".board-card-meta")!.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        ctx.actions.openInlineCardTitleEditor(block, card.getBoundingClientRect());
      });

      card.querySelector(".card-menu-btn")!.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const r = (ce.currentTarget as HTMLElement).getBoundingClientRect();
        void ctx.actions.openCardContextMenu(block, r.left, r.bottom + 4);
      });

      card.addEventListener("contextmenu", (ce) => {
        ce.preventDefault();
        ce.stopPropagation();
        void ctx.actions.openCardContextMenu(block, ce.clientX, ce.clientY);
      });

      card.querySelector(".board-card-expr")!.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        const atomEl = (de.target as HTMLElement | null)?.closest<HTMLElement>("[data-path]");
        if (!block.is_answer && atomEl?.dataset.path && ev?.atoms) {
          const path = atomEl.dataset.path;
          const currentVal = ev.atoms[path] ?? "";
          ctx.actions.openInlineAtomEditor(block, path, currentVal, atomEl.getBoundingClientRect());
          return;
        }
        ctx.actions.openInlineCardEditor(block, card.getBoundingClientRect());
      });
      }

      // Drag card in world space + Merge on overlap + Touch long-press.
      // Defer setPointerCapture until pointer moves >5px so dblclick still fires.
      let downX = 0;
      let downY = 0;
      let origSx = initSx;
      let origSy = initSy;
      let curSx = initSx;
      let curSy = initSy;
      let isDragging = false;
      let activeDrag = false;
      let activePointerId: number | null = null;
      let longPressTimer: number | null = null;
      let currentTarget: HTMLElement | null = null;

      card.addEventListener("pointerdown", (pe) => {
        if (pe.button === 2) return;
        if ((pe.target as HTMLElement).closest("button")) return;
        pe.stopPropagation();
        ctx.actions.closeOverlay();
        ctx.actions.bringCardToFront(block.id);

        downX = pe.clientX;
        downY = pe.clientY;
        origSx = Math.round(ctx.state.canvas.worldToScreenX(block.x));
        origSy = Math.round(ctx.state.canvas.worldToScreenY(block.y));
        curSx = origSx;
        curSy = origSy;
        isDragging = false;
        activeDrag = true;
        activePointerId = pe.pointerId;

        if (pe.pointerType === "touch") {
          try {
            card.setPointerCapture(pe.pointerId);
          } catch {
            // Ignore if pointer capture unsupported.
          }
          longPressTimer = window.setTimeout(() => {
            if (!isDragging && activeDrag) {
              activeDrag = false;
              ctx.actions.bringCardToFront(block.id, true);
              void ctx.actions.openCardContextMenu(block, pe.clientX, pe.clientY);
            }
          }, 450);
        }
      });

      card.addEventListener("pointermove", (pe) => {
        if (!activeDrag) return;
        const dx = pe.clientX - downX;
        const dy = pe.clientY - downY;
        if (!isDragging && Math.hypot(dx, dy) > 5) {
          isDragging = true;
          if (activePointerId !== null) {
            try {
              card.setPointerCapture(activePointerId);
            } catch {
              // Ignore if pointer already released.
            }
          }
          if (longPressTimer !== null) {
            clearTimeout(longPressTimer);
            longPressTimer = null;
          }
          card.classList.add("dragging");
        }
        if (!isDragging) return;

        curSx = origSx + dx;
        curSy = origSy + dy;
        const z = ctx.actions.getCardZoom();
        document.body.classList.add("is-card-dragging");
        ctx.actions.positionWorldCard(card, curSx, curSy, z, true);
        ctx.actions.syncStepCardThemesAndBranches({ kind: "block", id: block.id, sx: curSx, sy: curSy }, true);

        const stageRect = stage.getBoundingClientRect();
        const draggedBox = {
          left: stageRect.left + curSx,
          top: stageRect.top + curSy,
          right: stageRect.left + curSx + Math.max(card.offsetWidth || 160, 120) * z,
          bottom: stageRect.top + curSy + Math.max(card.offsetHeight || 72, 56) * z,
        };
        const hit = ctx.actions.findOverlappingBoardCard(pe.clientX, pe.clientY, block.id, draggedBox);
        if (hit !== currentTarget) {
          currentTarget = hit;
          const badge =
            hit?.dataset.id && ctx.actions.isEquationLikeBlock(block.id) && ctx.actions.isEquationLikeBlock(hit.dataset.id)
              ? "Lepas → gabung sistem"
              : "Lepas → gabung kartu";
          ctx.actions.setMergeHighlight(hit, badge);
        }
      });

      const finishCardDrag = async (pe: PointerEvent) => {
        if (!activeDrag) return;
        activeDrag = false;
        if (longPressTimer !== null) {
          clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        card.classList.remove("dragging");
        document.body.classList.remove("is-card-dragging");

        const targetCard = currentTarget;
        currentTarget = null;
        ctx.actions.clearMergeHighlights();

        if (!isDragging) return;

        if (targetCard?.dataset.id) {
          // Restore card cleanly via positionWorldCard
          ctx.actions.positionWorldCard(card, origSx, origSy, ctx.actions.getCardZoom());
          ctx.actions.syncStepCardThemesAndBranches();
          ctx.actions.showMergeOperatorPicker(block.id, targetCard.dataset.id, pe.clientX, pe.clientY);
          return;
        }

        const worldX = ctx.state.canvas.screenToWorldX(curSx);
        const worldY = ctx.state.canvas.screenToWorldY(curSy);
        const next = await moveBoardBlock(block.id, worldX, worldY, true);
        renderBoard(next);
      };

      card.addEventListener("pointerup", (pe) => void finishCardDrag(pe));
      card.addEventListener("pointercancel", (pe) => void finishCardDrag(pe));

      syncCardSkinSlots(card, classifiedSkin.key, getAppSettings().skinCardPlacement);
      worldStage.appendChild(card);
      cardDimCache.observe(`block:${block.id}`, card, 260, 150);
    }
    for (const id of Array.from(prevCardShapeMap.keys())) {
      if (!seenIds.has(id)) prevCardShapeMap.delete(id);
    }
    applyLatestBadgeToDom(false);
    ctx.actions.syncStepCardThemesAndBranches();
    requestAnimationFrame(() => ctx.actions.syncStepCardThemesAndBranches());
  };

  const angleBtn = document.getElementById("btn-angle") as HTMLButtonElement;
  const syncAngleButton = (unit: AngleUnit) => {
    ctx.state.currentAngleUnit = unit;
    const isDeg = unit === "deg";
    angleBtn.textContent = isDeg ? "DEG" : "RAD";
    angleBtn.classList.toggle("is-on", isDeg);
    angleBtn.setAttribute(
      "title",
      isDeg
        ? "Mode sudut: Derajat (klik untuk ubah ke Radian)"
        : "Mode sudut: Radian (klik untuk ubah ke Derajat)",
    );
  };
  syncAngleButton(ctx.state.currentAngleUnit);

  angleBtn.addEventListener("click", async () => {
    const nextUnit: AngleUnit = ctx.state.currentAngleUnit === "rad" ? "deg" : "rad";
    localStorage.setItem("mathra-angle-unit", nextUnit);
    syncAngleButton(nextUnit);
    renderBoard(await setAngleUnit(nextUnit));
    ctx.state.graphCanvas.setCurves([...curves]);
    showToast(nextUnit === "deg" ? "Mode sudut: Derajat (DEG)" : "Mode sudut: Radian (RAD)");
  });

  // Render floating `Kartu` drawer + Spatial Board cards.
  const renderBoard = (snap: BoardSnapshot) => {
    ctx.state.latestSnapshot = snap;
    if (snap.angle_unit) {
      syncAngleButton(snap.angle_unit);
    }
    btnUndo.disabled = !snap.can_undo;
    btnRedo.disabled = !snap.can_redo;
    boardErrEl.textContent = snap.board_error ?? "";
    btnDrawerCards.textContent = `Kartu (${snap.blocks.length})`;

    cardsDrawerList.innerHTML = "";
    for (const b of snap.blocks) {
      const ev = snap.evaluations[b.id];
      const item = document.createElement("div");
      item.className = "drawer-item";
      const exprLatex = ev?.expr_latex || b.expression;
      const valHtml = renderCardStatusFoot(b, ev);
      item.innerHTML = `
        <div class="drawer-item-top">
          <div style="overflow-x:auto">${b.label ? `<strong style="color:var(--vector-cyan-dark);font-family:var(--font-mono)">${b.label} = </strong>` : ""}${renderKatexHtml(exprLatex)}</div>
          <div style="display:flex;gap:3px">
            <button class="card-menu-btn" data-pin="1" type="button" title="${b.on_board ? "Fokus ke kartu" : "Taruh di papan"}">${b.on_board ? "🎯" : "📌"}</button>
            <button class="card-menu-btn" data-del="1" type="button" title="Hapus">×</button>
          </div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;font-size:13px">${valHtml}</div>
      `;

      const focusOrPlace = async () => {
        if (!b.on_board) {
          const wx = ctx.state.canvas.screenToWorldX(stage.clientWidth * 0.4);
          const wy = ctx.state.canvas.screenToWorldY(stage.clientHeight * 0.35);
          renderBoard(await moveBoardBlock(b.id, wx, wy, true));
        } else {
          ctx.state.canvas.centerOnWorld(b.x, b.y);
        }
        ctx.actions.bringCardToFront(b.id, true);
        ctx.actions.toggleDrawer("none");
      };

      item.addEventListener("click", (ce) => {
        if ((ce.target as HTMLElement).closest("[data-del]")) return;
        void focusOrPlace();
      });

      item.querySelector("[data-del]")!.addEventListener("click", async (ce) => {
        ce.stopPropagation();
        renderBoard(await removeBoardBlock(b.id));
        ctx.state.canvas.scheduleViewportSync();
      });

      cardsDrawerList.appendChild(item);
    }

    renderSpatialCards(snap);
    ctx.actions.scheduleSessionSave();
  };

  btnUndo.addEventListener("click", async () => {
    renderBoard(await undoBoard());
    ctx.state.canvas.scheduleViewportSync();
  });

  btnRedo.addEventListener("click", async () => {
    renderBoard(await redoBoard());
    ctx.state.canvas.scheduleViewportSync();
  });

  const openSaveLoadModal = async () => {
    const json = await exportMathraJson();
    const activeSheetName =
      ctx.state.workspaceSheets
        .find((s) => s.id === ctx.state.activeSheetId)
        ?.name.toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "papan";
    const dateStamp = new Date().toISOString().slice(0, 10);
    const defaultFileName = `mathra-${activeSheetName}-${dateStamp}.mathra`;

    let savedFiles: string[] = [];
    if (isTauriRuntime()) {
      try {
        savedFiles = await listSavedMathraFiles();
      } catch {
        savedFiles = [];
      }
    }

    const overlay = document.createElement("div");
    overlay.className = "about-modal-backdrop";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.innerHTML = `
      <div class="about-modal-card save-modal-card">
        <div class="about-modal-head">
          <div class="about-title-block">
            <h2 class="about-title">Simpan &amp; Muat Dokumen (.mathra)</h2>
            <p class="about-subtitle">Simpan papan ke penyimpanan perangkat atau muat kembali file .mathra</p>
          </div>
          <button type="button" class="about-close-btn" data-save-close aria-label="Tutup">×</button>
        </div>

        <div class="save-modal-body">
          <div class="save-sec">
            <label class="save-label" for="save-fn-inp">Nama File</label>
            <div class="save-row">
              <input id="save-fn-inp" class="save-input" type="text" value="${escapeHtml(defaultFileName)}" />
              <button type="button" class="btn-primary" data-save-disk>Simpan File</button>
            </div>
            <div class="save-status" data-save-status>File disimpan ke <code>Unduhan/Mathra</code> (Linux) atau <code>Download/Mathra</code> (Android).</div>
          </div>

          <div class="save-sec">
            <div class="save-label">Muat dari Perangkat</div>
            <div class="save-row">
              <label class="btn-subtle save-file-btn">
                Pilih File .mathra / .json
                <input type="file" accept=".mathra,.json,application/json,text/plain" data-load-file style="display:none" />
              </label>
              <button type="button" class="btn-subtle" data-copy-json>Salin Teks JSON</button>
            </div>
            ${
              savedFiles.length > 0
                ? `<div class="save-recent-list">
                    <div class="save-label" style="margin-top:6px">File Tersimpan di Mathra/</div>
                    ${savedFiles
                      .slice(0, 8)
                      .map(
                        (f) =>
                          `<button type="button" class="save-recent-item" data-load-saved="${escapeHtml(f)}">${escapeHtml(f)}</button>`,
                      )
                      .join("")}
                  </div>`
                : ""
            }
          </div>

          <details class="save-json-details">
            <summary>Tempel / lihat JSON mentah (opsional)</summary>
            <textarea class="save-textarea" data-json-box spellcheck="false">${escapeHtml(json)}</textarea>
            <div style="display:flex;justify-content:flex-end;margin-top:6px">
              <button type="button" class="btn-subtle" data-import-text>Muat dari Teks JSON</button>
            </div>
          </details>
        </div>
      </div>
    `;

    const close = () => overlay.remove();
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    overlay.querySelector("[data-save-close]")?.addEventListener("click", close);

    const fnInput = overlay.querySelector<HTMLInputElement>("#save-fn-inp")!;
    const statusEl = overlay.querySelector<HTMLElement>("[data-save-status]")!;
    const jsonBox = overlay.querySelector<HTMLTextAreaElement>("[data-json-box]")!;

    overlay.querySelector("[data-save-disk]")?.addEventListener("click", async () => {
      const targetName = fnInput.value.trim() || defaultFileName;
      // 1. Android native MediaStore Download/Mathra
      const androidStorage = (window as unknown as AndroidClipboardGlobal).MathraAndroidStorage;
      if (androidStorage && typeof androidStorage.saveMathraText === "function") {
        const res = androidStorage.saveMathraText(targetName, json);
        if (res.startsWith("OK:")) {
          const p = res.slice(3);
          statusEl.textContent = `Tersimpan di: ${p}`;
          statusEl.classList.add("is-ok");
          showToast(`Dokumen tersimpan di ${p}`);
          return;
        }
        statusEl.textContent = `Gagal menyimpan: ${res.replace(/^ERR:/, "")}`;
        return;
      }

      // 2. Linux / Desktop native Rust filesystem save
      if (isTauriRuntime()) {
        try {
          const savedPath = await saveMathraFile(targetName, json);
          statusEl.textContent = `Tersimpan di: ${savedPath}`;
          statusEl.classList.add("is-ok");
          showToast(`Dokumen tersimpan di ${savedPath}`);
          return;
        } catch (err) {
          statusEl.textContent = `Gagal menyimpan: ${String(err)}`;
          return;
        }
      }

      // 3. Browser fallback
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = targetName.endsWith(".mathra") ? targetName : `${targetName}.mathra`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      statusEl.textContent = `Diunduh via browser: ${a.download}`;
      statusEl.classList.add("is-ok");
      showToast(`Dokumen diunduh (${a.download})`);
    });

    const applyLoadedJson = async (rawText: string, label: string) => {
      try {
        renderBoard(await importMathraJson(rawText));
        ctx.state.canvas.scheduleViewportSync();
        showToast(`Dokumen dimuat (${label})`);
        close();
      } catch (err) {
        statusEl.textContent = `Gagal memuat file: ${String(err)}`;
        statusEl.classList.remove("is-ok");
      }
    };

    overlay.querySelector<HTMLInputElement>("[data-load-file]")?.addEventListener("change", async (e) => {
      const f = (e.target as HTMLInputElement).files?.[0];
      if (!f) return;
      const text = await f.text();
      await applyLoadedJson(text, f.name);
    });

    overlay.querySelectorAll<HTMLButtonElement>("[data-load-saved]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const name = btn.dataset.loadSaved ?? "";
        if (!name) return;
        try {
          const text = await readSavedMathraFile(name);
          await applyLoadedJson(text, name);
        } catch (err) {
          statusEl.textContent = `Gagal membaca ${name}: ${String(err)}`;
        }
      });
    });

    overlay.querySelector("[data-copy-json]")?.addEventListener("click", () => {
      void copyTextToClipboard(json, "JSON .mathra disalin ke clipboard");
    });

    overlay.querySelector("[data-import-text]")?.addEventListener("click", async () => {
      const raw = jsonBox.value.trim();
      if (!raw) return;
      await applyLoadedJson(raw, "Teks JSON");
    });

    document.body.appendChild(overlay);
  };


  ctx.actions.syncWorldAnchoredCards = syncWorldAnchoredCards;
  ctx.actions.resolvePenColor = resolvePenColor;
  ctx.actions.setPenUiMode = setPenUiMode;
  ctx.actions.fitAllToBoard = fitAllToBoard;
  ctx.actions.tidyBoardLayout = tidyBoardLayout;
  ctx.actions.getSafeViewportInsets = getSafeViewportInsets;
  ctx.actions.findFreeWorldPos = findFreeWorldPos;
  ctx.actions.markLatestBoardCard = markLatestBoardCard;
  ctx.actions.focusLatestBoardCard = focusLatestBoardCard;
  ctx.actions.nudgeStepCardPostLayout = nudgeStepCardPostLayout;
  ctx.actions.refreshLatestButtonState = refreshLatestButtonState;
  ctx.actions.performClearAllBoard = performClearAllBoard;
  ctx.actions.renderBoard = renderBoard;
  ctx.actions.openSaveLoadModal = openSaveLoadModal;
  refreshLatestButtonState();

}
