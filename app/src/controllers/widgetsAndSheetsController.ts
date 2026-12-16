import {
  type BoardSnapshot,
  clearBoard,
  exportMathraJson,
  getBoardSnapshot,
  importMathraJson,
  setAngleUnit,
  upsertBoardBlock,
} from "../bridge";
import {
  BOARD_TINT_PRESETS,
  type BoardTintPreset,
  computeBoardPalette,
} from "../boardTheme";
import { type CurveItem } from "../canvas3Layer";
import { getAppSettings } from "../config/settings";
import { ICON_LINK } from "../ui/icons";
import {
  clamp,
  escapeHtml,
  showToast,
} from "../ui/domUtils";
import {
  WIDGET_TITLES,
  type BoardStatWidget,
  type StatWidgetKind,
  mountBoardWidget,
} from "../widgets";
import { syncWidgetSkinSlots } from "../skins";
import {
  type AppContext,
  type BoardWorkspaceSheet,
  SESSION_STORAGE_KEY,
  WORKSPACES_STORAGE_KEY,
} from "./appContext";

export function mountWidgetsAndSheetsController(ctx: AppContext): void {
  const { boardToolsDock, stage, spatialLayer, sheetBarEl } = ctx.dom;
  const {
    floatingSteps,
    boardWidgets,
    customBoardLinks,
    boardCardElMap,
    cardZMap,
    curves,
  } = ctx.state;
  // Interactive Statistik Widget Cards pinned directly on Papan (replacing legacy Statistik page).

  const applyWidgetFullscreenState = (el: HTMLElement, w: BoardStatWidget, z: number) => {
    const isFs = Boolean(w.fullscreen);
    el.classList.toggle("is-fullscreen", isFs);
    const fsBtn = el.querySelector<HTMLButtonElement>("[data-w-fs]");
    if (fsBtn) {
      fsBtn.textContent = isFs ? "⤡ Kecil" : "⤢ Penuh";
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
      if (el.parentElement !== spatialLayer) {
        spatialLayer.appendChild(el);
      }
      const savedZ = cardZMap.get(w.id);
      if (savedZ !== undefined) {
        el.style.zIndex = String(savedZ);
      }
      ctx.actions.positionWorldCard(el, ctx.state.canvas.worldToScreenX(w.x), ctx.state.canvas.worldToScreenY(w.y), z);
    }
    if (w.onRedraw) {
      requestAnimationFrame(() => w.onRedraw?.());
    }
  };

  const syncBoardWidgetsDom = () => {
    const activeIds = new Set(boardWidgets.map((w) => w.id));
    document.querySelectorAll<HTMLElement>(".board-widget-card[data-widget-id]").forEach((el) => {
      if (!activeIds.has(el.dataset.widgetId ?? "")) {
        el.remove();
      }
    });
    const z = ctx.actions.getCardZoom();
    for (const w of boardWidgets) {
      const existing = document.querySelector<HTMLElement>(
        `.board-widget-card[data-widget-id="${CSS.escape(w.id)}"]`,
      );
      if (existing) {
        applyWidgetFullscreenState(existing, w, z);
      }
    }
    ctx.actions.syncStepFullscreenBackdrop();
  };

  const dropScalarToBoard = async (label: string, valStr: string, originWidget: BoardStatWidget) => {
    const newId = `stat_${Date.now()}`;
    const inheritedTag = originWidget.colorTag ?? ctx.actions.defaultWidgetColorTag(originWidget.kind);
    const next = await upsertBoardBlock({
      id: newId,
      x: originWidget.x + 1.2,
      y: originWidget.y - 3.0,
      label,
      expression: valStr,
      history_trail: [],
      on_board: true,
      is_answer: false,
      color_tag: inheritedTag,
    });
    ctx.actions.renderBoard(next);
    ctx.actions.addCustomBoardLink("widget", originWidget.id, "block", newId, false);
    ctx.actions.bringCardToFront(newId, true);
    showToast(`Kartu ${label} = ${valStr} ditaruh & disambungkan`);
  };


  const spawnStatWidget = (
    kind: StatWidgetKind,
    worldX?: number,
    worldY?: number,
    silent = false,
    savedMeta?: { id?: string; colorTag?: string | null },
  ) => {
    const narrow = ctx.actions.isNarrowScreen();
    const offset = boardWidgets.length;
    const stageW = Math.max(stage.clientWidth || window.innerWidth || 1024, 360);
    const stageH = Math.max(stage.clientHeight || window.innerHeight || 680, 420);
    const estWidgetW = narrow ? Math.min(stageW - 20, 350) : 440;
    const defaultScreenX = narrow
      ? 10
      : Math.max(24, Math.min(stageW - estWidgetW - 24, Math.round((stageW - estWidgetW) * 0.5) + (offset % 4) * 26));
    const defaultScreenY = narrow ? 58 + (offset % 3) * 20 : 80 + (offset % 4) * 24;
    const clampedScreenX =
      worldX !== undefined
        ? clamp(Math.round(ctx.state.canvas.worldToScreenX(worldX)), 16, Math.max(16, stageW - estWidgetW - 18))
        : defaultScreenX;
    const clampedScreenY =
      worldY !== undefined
        ? clamp(Math.round(ctx.state.canvas.worldToScreenY(worldY)), 64, Math.max(64, stageH - 260))
        : defaultScreenY;
    const x = silent && worldX !== undefined ? worldX : ctx.state.canvas.screenToWorldX(clampedScreenX);
    const y = silent && worldY !== undefined ? worldY : ctx.state.canvas.screenToWorldY(clampedScreenY);

    const w: BoardStatWidget = {
      id: savedMeta?.id || `wid_${kind}_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      kind,
      title: WIDGET_TITLES[kind],
      x,
      y,
      colorTag: savedMeta?.colorTag ?? null,
      editing: false,
      fullscreen: false,
    };
    boardWidgets.push(w);

    const el = document.createElement("div");
    el.className = "step-float-card board-widget-card";
    el.dataset.widgetId = w.id;
    el.dataset.widgetKind = w.kind;
    w.el = el;
    ctx.state.topCardZ += 1;
    cardZMap.set(w.id, ctx.state.topCardZ);
    el.style.zIndex = String(ctx.state.topCardZ);
    ctx.actions.positionWorldCard(el, ctx.state.canvas.worldToScreenX(w.x), ctx.state.canvas.worldToScreenY(w.y), ctx.actions.getCardZoom());

    const noEditDrawer =
      kind === "solid3d" ||
      kind === "units" ||
      kind === "vector2d" ||
      kind === "plane2d" ||
      kind === "radix";
    const kindBadge =
      kind === "solid3d"
        ? "3D"
        : kind === "units"
          ? "Satuan"
          : kind === "vector2d"
            ? "Vektor"
            : kind === "plane2d"
              ? "2D"
              : kind === "radix"
                ? "Biner"
                : "Statistik";
    el.innerHTML = `
      <div class="step-float-head">
        <div style="display:flex;align-items:center;gap:6px;min-width:0">
          <span class="widget-kind-tag">${kindBadge}</span>
          <span class="step-float-title">${escapeHtml(w.title)}</span>
        </div>
        <div class="step-float-actions">
          <button class="btn-subtle w-icon-btn" data-w-color="1" type="button" title="Ganti warna neon widget"><span class="w-color-dot"></span></button>
          <button class="btn-subtle w-icon-btn" data-w-link="1" type="button" title="Hubungkan ke kartu atau widget lain">${ICON_LINK}</button>
          ${noEditDrawer ? "" : '<button class="btn-subtle" data-w-edit="1" type="button" style="min-height:26px;padding:3px 8px;font-size:11px">Ubah</button>'}
          <button class="btn-subtle step-fs-btn" data-w-fs="1" type="button">⤢ Penuh</button>
          <button class="card-menu-btn" data-w-close="1" type="button" title="Tutup">×</button>
        </div>
      </div>
      <div class="widget-body"></div>
    `;

    ctx.actions.applyWidgetColorVars(el, w);

    const wColorBtn = el.querySelector<HTMLButtonElement>("[data-w-color]");
    wColorBtn?.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    wColorBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      ctx.actions.openNeonColorPopover(wColorBtn, w.colorTag, (tag) => {
        w.colorTag = tag;
        ctx.actions.applyWidgetColorVars(el, w);
        ctx.actions.syncStepCardThemesAndBranches();
        scheduleSessionSave();
      });
    });

    const wLinkBtn = el.querySelector<HTMLButtonElement>("[data-w-link]");
    wLinkBtn?.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    wLinkBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      ctx.actions.startConnectMode("widget", w.id, w.title);
    });

    const bodyEl = el.querySelector<HTMLElement>(".widget-body")!;
    mountBoardWidget(bodyEl, w, {
      dropScalarToBoard,
      isDarkTheme: () => ctx.state.currentTheme === "dark",
    });
    syncWidgetSkinSlots(el, kind);

    el.addEventListener("pointerdown", () => {
      if (!w.fullscreen) ctx.actions.bringCardToFront(w.id);
    });

    const editBtn = el.querySelector<HTMLButtonElement>("[data-w-edit]");
    editBtn?.addEventListener("click", (ce) => {
      ce.stopPropagation();
      w.editing = !w.editing;
      editBtn.classList.toggle("is-on", Boolean(w.editing));
      el.querySelector("[data-w-editor]")?.classList.toggle("is-closed", !w.editing);
    });

    el.querySelector("[data-w-fs]")!.addEventListener("click", (ce) => {
      ce.stopPropagation();
      const nextFs = !w.fullscreen;
      if (nextFs) {
        for (const st of floatingSteps) st.fullscreen = false;
        for (const other of boardWidgets) {
          if (other.id !== w.id) other.fullscreen = false;
        }
        ctx.actions.renderFloatingSteps();
      }
      w.fullscreen = nextFs;
      syncBoardWidgetsDom();
    });

    el.querySelector("[data-w-close]")!.addEventListener("click", (ce) => {
      ce.stopPropagation();
      w.onDestroy?.();
      const idx = boardWidgets.findIndex((item) => item.id === w.id);
      if (idx >= 0) boardWidgets.splice(idx, 1);
      for (let i = customBoardLinks.length - 1; i >= 0; i--) {
        if (
          (customBoardLinks[i].fromKind === "widget" && customBoardLinks[i].fromId === w.id) ||
          (customBoardLinks[i].toKind === "widget" && customBoardLinks[i].toId === w.id)
        ) {
          customBoardLinks.splice(i, 1);
        }
      }
      syncBoardWidgetsDom();
      ctx.actions.syncStepCardThemesAndBranches();
      scheduleSessionSave();
    });

    // Drag lewat header saja agar isi widget tetap responsif untuk sentuhan grafik dan input
    const headEl = el.querySelector<HTMLElement>(".step-float-head")!;
    let startX = 0;
    let startY = 0;
    let origSx = 0;
    let origSy = 0;
    let dragZ = 1;
    let dragInVectorZoom = false;
    let moving = false;

    headEl.addEventListener("pointerdown", (pe) => {
      if (w.fullscreen) return;
      if ((pe.target as HTMLElement).closest("button")) return;
      pe.stopPropagation();
      ctx.actions.bringCardToFront(w.id);
      try {
        headEl.setPointerCapture(pe.pointerId);
      } catch {
        // ignore
      }
      startX = pe.clientX;
      startY = pe.clientY;
      origSx = Math.round(ctx.state.canvas.worldToScreenX(w.x));
      origSy = Math.round(ctx.state.canvas.worldToScreenY(w.y));
      dragZ = ctx.actions.getCardZoom();
      dragInVectorZoom = el.classList.contains("is-vector-zoom") && dragZ > 1.001;
      moving = true;
      document.body.classList.add("is-card-dragging");
      el.classList.add("dragging");
    });
    headEl.addEventListener("pointermove", (pe) => {
      if (!moving || w.fullscreen) return;
      const dx = pe.clientX - startX;
      const dy = pe.clientY - startY;
      const nsx = origSx + dx;
      const nsy = origSy + dy;
      if (dragInVectorZoom) {
        // Pertahankan CSS zoom di z > 1 dan geser lewat GPU delta agar widget tetap tajam dan bebas bayangan 1 frame.
        el.style.transform = `translate3d(${(dx / dragZ).toFixed(2)}px, ${(dy / dragZ).toFixed(2)}px, 0)`;
      } else {
        ctx.actions.positionWorldCard(el, nsx, nsy, dragZ, true);
      }
      w.x = ctx.state.canvas.screenToWorldX(nsx);
      w.y = ctx.state.canvas.screenToWorldY(nsy);
      ctx.actions.syncStepCardThemesAndBranches({ kind: "widget", id: w.id, sx: nsx, sy: nsy }, true);
    });
    const stopDrag = () => {
      if (moving) {
        moving = false;
        dragInVectorZoom = false;
        el.classList.remove("dragging");
        document.body.classList.remove("is-card-dragging");
        ctx.actions.positionWorldCard(el, ctx.state.canvas.worldToScreenX(w.x), ctx.state.canvas.worldToScreenY(w.y), ctx.actions.getCardZoom(), false);
        ctx.actions.syncStepCardThemesAndBranches();
        scheduleSessionSave();
      }
    };
    headEl.addEventListener("pointerup", stopDrag);
    headEl.addEventListener("pointercancel", stopDrag);

    spatialLayer.appendChild(el);
    if (!silent) {
      ctx.actions.toggleDrawer("none");
      showToast(`${w.title} ditaruh di papan`);
      scheduleSessionSave();
    }
  };

  document.getElementById("btn-spawn-solid3d")?.addEventListener("click", () => {
    if (ctx.actions.isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    spawnStatWidget("solid3d");
  });

  document.getElementById("btn-spawn-units")?.addEventListener("click", () => {
    if (ctx.actions.isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    spawnStatWidget("units");
  });

  document.querySelectorAll<HTMLButtonElement>("[data-spawn-widget]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const kind = btn.dataset.spawnWidget as StatWidgetKind;
      if (kind) spawnStatWidget(kind);
    });
  });

  const widgetCatTabs = document.getElementById("widget-cat-tabs");
  const widgetPickerList = document.getElementById("widget-picker-list");
  if (widgetCatTabs && widgetPickerList) {
    widgetCatTabs.querySelectorAll<HTMLButtonElement>("[data-wtab]").forEach((tab) => {
      tab.addEventListener("click", () => {
        const cat = tab.dataset.wtab ?? "all";
        widgetCatTabs.querySelectorAll("[data-wtab]").forEach((t) => t.classList.toggle("is-active", t === tab));
        widgetPickerList.querySelectorAll<HTMLElement>("[data-wcat]").forEach((card) => {
          card.style.display = cat === "all" || card.dataset.wcat === cat ? "" : "none";
        });
        widgetPickerList.querySelectorAll<HTMLElement>("[data-wsec]").forEach((sec) => {
          sec.style.display = cat === "all" || sec.dataset.wsec === cat ? "" : "none";
        });
      });
    });
  }

  // Multi-Sheet Local Workspaces (custom board names like "No 1", "Soal Budi", per-sheet color tint,
  // per-sheet blocks/widgets/curves/freehand strokes) with automatic migration from legacy `mathra-session-v1`.
  const EMPTY_BOARD_JSON = JSON.stringify({
    schema_version: 1,
    blocks: [],
    angle_unit: ctx.state.currentAngleUnit,
  });


  const getActiveSheet = () =>
    ctx.state.workspaceSheets.find((s) => s.id === ctx.state.activeSheetId) ?? ctx.state.workspaceSheets[0];

  const applyActiveBoardTint = () => {
    const active = getActiveSheet();
    const ov = active?.tintOverride ?? null;
    const preset = ov ? ov.preset : getAppSettings().boardTint;
    const customHex = ov ? ov.customHex : getAppSettings().boardCustomHex;
    const pal = computeBoardPalette(preset, customHex, ctx.state.currentTheme, getAppSettings().smoothLighting);
    ctx.state.canvas.setBoardTint(pal);
    const panelBoard = document.getElementById("panel-board");
    if (panelBoard?.style) {
      if (pal.cardBorderTint) {
        panelBoard.style.setProperty?.("--board-tint-border", pal.cardBorderTint);
        panelBoard.style.setProperty?.("--board-tint-accent", pal.accentHex);
      } else {
        panelBoard.style.removeProperty?.("--board-tint-border");
        panelBoard.style.removeProperty?.("--board-tint-accent");
      }
    }
    ctx.state.canvas.setDrawStyle(ctx.actions.resolvePenColor(ctx.state.activePenColorChoice), 3);
    if (ctx.state.latestSnapshot) {
      for (const b of ctx.state.latestSnapshot.blocks) {
        const el = boardCardElMap.get(b.id);
        if (el) ctx.actions.applyCardCustomColorVars(el, b.color_tag);
      }
    }
    ctx.actions.syncStepCardThemesAndBranches();
  };

  const persistWorkspacesNow = () => {
    try {
      localStorage.setItem(
        WORKSPACES_STORAGE_KEY,
        JSON.stringify({
          version: 1,
          activeSheetId: ctx.state.activeSheetId,
          sheets: ctx.state.workspaceSheets,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  };

  const captureActiveSheetState = async () => {
    const active = getActiveSheet();
    if (!active) return;
    try {
      active.boardJson = await exportMathraJson();
    } catch {
      // keep previous boardJson if transient error
    }
    active.curves = curves.map((c) => ({ ...c }));
    active.widgets = boardWidgets.map((w) => ({
      id: w.id,
      kind: w.kind,
      x: w.x,
      y: w.y,
      colorTag: w.colorTag ?? null,
    }));
    active.strokes = ctx.state.canvas.getStrokes();
    active.links = customBoardLinks.map((l) => ({ ...l }));
  };

  const scheduleSessionSave = () => {
    if (!ctx.state.sessionHydrated) return;
    if (ctx.state.sessionSaveTimer !== null) clearTimeout(ctx.state.sessionSaveTimer);
    ctx.state.sessionSaveTimer = window.setTimeout(() => {
      ctx.state.sessionSaveTimer = null;
      void (async () => {
        await captureActiveSheetState();
        persistWorkspacesNow();
      })();
    }, 260);
  };


  const openSheetOptionsPopover = (sheet: BoardWorkspaceSheet, anchorEl: HTMLElement) => {
    ctx.actions.closeOverlay();
    const pop = document.createElement("div");
    pop.className = "settings-popover sheet-opt-pop";
    const ov = sheet.tintOverride ?? null;
    const renderPop = () => {
      const curOv = sheet.tintOverride ?? null;
      pop.innerHTML = `
        <div class="settings-head">
          <span>Atur lembar papan</span>
          <button class="card-menu-btn" data-sh-close type="button" title="Tutup">×</button>
        </div>
        <div class="settings-group">
          <div class="settings-label">Nama lembar (mis. No 1, Soal Budi)</div>
          <div style="display:flex;gap:6px">
            <input class="text-input" data-sh-name value="${escapeHtml(sheet.name)}" maxlength="32" style="flex:1;min-width:0" />
            <button class="btn-primary" data-sh-save-name type="button" style="min-height:30px;padding:4px 10px">Simpan</button>
          </div>
        </div>
        <div class="settings-group">
          <div class="settings-label">Warna papan lembar ini</div>
          <div class="tint-swatch-row">
            <button type="button" class="btn-subtle sheet-follow-btn ${!curOv ? "is-on" : ""}" data-sh-tint-follow>Ikuti pengaturan</button>
          </div>
          <div class="tint-swatch-row" style="margin-top:6px">
            ${BOARD_TINT_PRESETS.map(
              (p) =>
                `<button type="button" class="tint-swatch ${curOv?.preset === p.id ? "is-on" : ""}" data-sh-tint="${p.id}" style="--sw:${p.swatch}" title="${p.label}" aria-label="${p.label}"></button>`,
            ).join("")}
            <label class="tint-custom-wrap ${curOv?.preset === "custom" ? "is-on" : ""}" title="Warna kustom lembar ini">
              <input type="color" data-sh-custom-color value="${escapeHtml(curOv?.customHex ?? getAppSettings().boardCustomHex)}" aria-label="Warna kustom lembar" />
              <span>+</span>
            </label>
          </div>
        </div>
        <div class="settings-foot" style="display:flex;gap:6px;justify-content:space-between">
          <button type="button" class="btn-subtle" data-sh-dup>Duplikat lembar</button>
          ${ctx.state.workspaceSheets.length > 1 ? `<button type="button" class="btn-subtle is-danger-btn" data-sh-del>Hapus lembar</button>` : ""}
        </div>
      `;

      const nameInp = pop.querySelector<HTMLInputElement>("[data-sh-name]")!;
      const commitName = () => {
        const nextName = nameInp.value.trim();
        if (nextName) {
          sheet.name = nextName;
          renderSheetBar();
          persistWorkspacesNow();
          showToast(`Nama papan: ${nextName}`);
        }
        ctx.actions.closeOverlay();
      };
      pop.querySelector("[data-sh-close]")?.addEventListener("click", () => ctx.actions.closeOverlay());
      pop.querySelector("[data-sh-save-name]")?.addEventListener("click", commitName);
      nameInp.addEventListener("keydown", (ke) => {
        if (ke.key === "Enter") {
          ke.preventDefault();
          commitName();
        }
      });
      pop.querySelector("[data-sh-tint-follow]")?.addEventListener("click", () => {
        sheet.tintOverride = null;
        applyActiveBoardTint();
        renderSheetBar();
        persistWorkspacesNow();
        renderPop();
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-sh-tint]").forEach((b) => {
        b.addEventListener("click", () => {
          const preset = b.dataset.shTint as BoardTintPreset;
          sheet.tintOverride = { preset, customHex: curOv?.customHex ?? getAppSettings().boardCustomHex };
          applyActiveBoardTint();
          renderSheetBar();
          persistWorkspacesNow();
          renderPop();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-sh-custom-color]")?.addEventListener("input", (ev) => {
        const hex = (ev.target as HTMLInputElement).value;
        sheet.tintOverride = { preset: "custom", customHex: hex };
        applyActiveBoardTint();
        renderSheetBar();
        persistWorkspacesNow();
      });
      pop.querySelector("[data-sh-dup]")?.addEventListener("click", () => {
        ctx.actions.closeOverlay();
        void (async () => {
          await captureActiveSheetState();
          const copy: BoardWorkspaceSheet = {
            id: `sheet_${Date.now()}`,
            name: `${sheet.name} (salinan)`.slice(0, 32),
            boardJson: sheet.boardJson,
            curves: sheet.curves.map((c) => ({ ...c })),
            widgets: sheet.widgets.map((w) => ({ ...w })),
            strokes: sheet.strokes.map((s) => ({
              ...s,
              points: s.points.map(([x, y]) => [x, y] as [number, number]),
            })),
            tintOverride: sheet.tintOverride ? { ...sheet.tintOverride } : null,
          };
          ctx.state.workspaceSheets.push(copy);
          await switchToSheet(copy.id);
          showToast(`Lembar "${copy.name}" dibuat`);
        })();
      });
      pop.querySelector("[data-sh-del]")?.addEventListener("click", () => {
        if (ctx.state.workspaceSheets.length <= 1) return;
        ctx.actions.closeOverlay();
        const idx = ctx.state.workspaceSheets.findIndex((s) => s.id === sheet.id);
        ctx.state.workspaceSheets = ctx.state.workspaceSheets.filter((s) => s.id !== sheet.id);
        const fallback = ctx.state.workspaceSheets[Math.max(0, idx - 1)] ?? ctx.state.workspaceSheets[0];
        void switchToSheet(fallback.id, false);
        showToast(`Lembar "${sheet.name}" dihapus`);
      });
    };

    renderPop();
    pop.addEventListener("click", (ce) => ce.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    const r = anchorEl.getBoundingClientRect();
    pop.style.top = `${Math.round(r.bottom + 6)}px`;
    pop.style.left = `${clamp(Math.round(r.left), 10, Math.max(10, window.innerWidth - 312))}px`;
    pop.style.right = "auto";
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;
    if (ov) {
      // keep unused lint happy
    }
    requestAnimationFrame(() => pop.querySelector<HTMLInputElement>("[data-sh-name]")?.select());
  };

  const clearTransientBoardItems = () => {
    ctx.actions.cancelConnectMode();
    floatingSteps.length = 0;
    customBoardLinks.length = 0;
    ctx.actions.renderFloatingSteps();
    for (const w of boardWidgets) {
      w.el?.remove();
    }
    boardWidgets.length = 0;
  };

  const switchToSheet = async (targetId: string, saveCurrentFirst = true) => {
    if (ctx.state.sheetSwitchBusy) return;
    const target = ctx.state.workspaceSheets.find((s) => s.id === targetId);
    if (!target) return;
    ctx.state.sheetSwitchBusy = true;
    try {
      ctx.actions.closeOverlay();
      if (saveCurrentFirst && ctx.state.activeSheetId && ctx.state.activeSheetId !== targetId) {
        await captureActiveSheetState();
      }
      ctx.state.activeSheetId = target.id;
      clearTransientBoardItems();
      let snap: BoardSnapshot;
      try {
        snap = await importMathraJson(target.boardJson || EMPTY_BOARD_JSON);
      } catch {
        snap = await clearBoard();
      }
      curves.length = 0;
      for (const c of target.curves ?? []) {
        if (c && typeof c.expression === "string") curves.push({ ...c });
      }
      ctx.actions.renderCurvesList();
      ctx.state.graphCanvas.setCurves([...curves]);
      for (const sw of target.widgets ?? []) {
        if (sw && sw.kind && WIDGET_TITLES[sw.kind]) {
          spawnStatWidget(sw.kind, sw.x, sw.y, true, { id: sw.id, colorTag: sw.colorTag ?? null });
        }
      }
      for (const lnk of target.links ?? []) {
        if (lnk && lnk.fromId && lnk.toId) customBoardLinks.push({ ...lnk });
      }
      ctx.state.canvas.setStrokes(target.strokes ?? []);
      ctx.actions.renderBoard(snap);
      applyActiveBoardTint();
      renderSheetBar();
      persistWorkspacesNow();
    } finally {
      ctx.state.sheetSwitchBusy = false;
    }
  };

  const renderSheetBar = () => {
    if (!sheetBarEl) return;
    const pills = ctx.state.workspaceSheets
      .map((s) => {
        const isOn = s.id === ctx.state.activeSheetId;
        const dotColor = s.tintOverride
          ? computeBoardPalette(s.tintOverride.preset, s.tintOverride.customHex, ctx.state.currentTheme, false)
              .accentHex
          : "";
        return `
          <div class="sheet-pill-wrap ${isOn ? "is-on" : ""}" data-sheet-id="${escapeHtml(s.id)}">
            <button type="button" class="sheet-pill-btn" data-sheet-select="${escapeHtml(s.id)}" title="Klik untuk buka · Klik 2× untuk ganti nama">
              ${dotColor ? `<span class="sheet-color-dot" style="background:${dotColor}"></span>` : ""}
              <span>${escapeHtml(s.name)}</span>
            </button>
            ${isOn ? `<button type="button" class="sheet-opt-btn" data-sheet-opt="${escapeHtml(s.id)}" title="Ganti nama / warna papan" aria-label="Atur lembar">⋯</button>` : ""}
          </div>
        `;
      })
      .join("");
    sheetBarEl.innerHTML = `${pills}<button type="button" class="sheet-add-btn" id="btn-add-sheet" title="Buat lembar papan baru">+</button>`;

    sheetBarEl.querySelectorAll<HTMLButtonElement>("[data-sheet-select]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.dataset.sheetSelect;
        if (id && id !== ctx.state.activeSheetId) {
          void switchToSheet(id);
        }
      });
      btn.addEventListener("dblclick", (de) => {
        de.stopPropagation();
        const id = btn.dataset.sheetSelect;
        const sh = ctx.state.workspaceSheets.find((x) => x.id === id);
        if (sh) openSheetOptionsPopover(sh, btn);
      });
    });
    sheetBarEl.querySelectorAll<HTMLButtonElement>("[data-sheet-opt]").forEach((btn) => {
      btn.addEventListener("click", (ce) => {
        ce.stopPropagation();
        const id = btn.dataset.sheetOpt;
        const sh = ctx.state.workspaceSheets.find((x) => x.id === id);
        if (sh) openSheetOptionsPopover(sh, btn);
      });
    });
    sheetBarEl.querySelector("#btn-add-sheet")?.addEventListener("click", () => {
      void (async () => {
        await captureActiveSheetState();
        const nextIdx = ctx.state.workspaceSheets.length + 1;
        const created: BoardWorkspaceSheet = {
          id: `sheet_${Date.now()}`,
          name: `Papan ${nextIdx}`,
          boardJson: EMPTY_BOARD_JSON,
          curves: [],
          widgets: [],
          strokes: [],
          tintOverride: null,
        };
        ctx.state.workspaceSheets.push(created);
        await switchToSheet(created.id, false);
        showToast(`Lembar "${created.name}" dibuat`);
      })();
    });
  };


  ctx.actions.applyActiveBoardTint = applyActiveBoardTint;
  ctx.actions.syncBoardWidgetsDom = syncBoardWidgetsDom;
  ctx.actions.spawnStatWidget = spawnStatWidget;
  ctx.actions.scheduleSessionSave = scheduleSessionSave;
  ctx.actions.renderSheetBar = renderSheetBar;

  const hydrateInitialWorkspace = async () => {
    let initialSnap =
      ctx.state.currentAngleUnit === "deg" ? await setAngleUnit("deg") : await getBoardSnapshot();
    try {
      const rawWs = localStorage.getItem(WORKSPACES_STORAGE_KEY);
      if (rawWs) {
        const parsed = JSON.parse(rawWs) as {
          activeSheetId?: string;
          sheets?: BoardWorkspaceSheet[];
        };
        if (Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
          ctx.state.workspaceSheets = parsed.sheets;
          ctx.state.activeSheetId =
            parsed.activeSheetId &&
            ctx.state.workspaceSheets.some((s) => s.id === parsed.activeSheetId)
              ? parsed.activeSheetId
              : ctx.state.workspaceSheets[0].id;
        }
      }
      if (ctx.state.workspaceSheets.length === 0) {
        const rawLegacy = localStorage.getItem(SESSION_STORAGE_KEY);
        if (rawLegacy) {
          const legacy = JSON.parse(rawLegacy) as {
            boardJson?: string;
            curves?: CurveItem[];
            widgets?: { kind: StatWidgetKind; x: number; y: number }[];
          };
          ctx.state.workspaceSheets = [
            {
              id: "sheet_1",
              name: "Papan 1",
              boardJson: legacy.boardJson || (await exportMathraJson()),
              curves: Array.isArray(legacy.curves) ? legacy.curves : [],
              widgets: Array.isArray(legacy.widgets) ? legacy.widgets : [],
              strokes: [],
              tintOverride: null,
            },
          ];
          ctx.state.activeSheetId = "sheet_1";
        } else {
          ctx.state.workspaceSheets = [
            {
              id: "sheet_1",
              name: "Papan 1",
              boardJson: await exportMathraJson(),
              curves: curves.map((c) => ({ ...c })),
              widgets: [],
              strokes: [],
              tintOverride: null,
            },
          ];
          ctx.state.activeSheetId = "sheet_1";
        }
      }

      const active = getActiveSheet();
      if (active) {
        if (active.boardJson) {
          initialSnap = await importMathraJson(active.boardJson);
        }
        if (Array.isArray(active.curves) && active.curves.length > 0) {
          curves.length = 0;
          for (const c of active.curves) {
            if (c && typeof c.expression === "string") curves.push({ ...c });
          }
          ctx.actions.renderCurvesList();
        }
        if (Array.isArray(active.widgets)) {
          for (const sw of active.widgets) {
            if (sw && sw.kind && WIDGET_TITLES[sw.kind]) {
              spawnStatWidget(sw.kind, sw.x, sw.y, true, {
                id: sw.id,
                colorTag: sw.colorTag ?? null,
              });
            }
          }
        }
        if (Array.isArray(active.links)) {
          for (const lnk of active.links) {
            if (lnk && lnk.fromId && lnk.toId) customBoardLinks.push({ ...lnk });
          }
        }
        ctx.state.canvas.setStrokes(active.strokes ?? []);
      }
    } catch {
      ctx.state.workspaceSheets = [
        {
          id: "sheet_1",
          name: "Papan 1",
          boardJson: EMPTY_BOARD_JSON,
          curves: [],
          widgets: [],
          strokes: [],
          tintOverride: null,
        },
      ];
      ctx.state.activeSheetId = "sheet_1";
    }

    ctx.actions.renderBoard(initialSnap);
    ctx.state.graphCanvas.setCurves([...curves]);
    applyActiveBoardTint();
    renderSheetBar();
    ctx.state.sessionHydrated = true;
  };
  ctx.actions.hydrateInitialWorkspace = hydrateInitialWorkspace;

}
