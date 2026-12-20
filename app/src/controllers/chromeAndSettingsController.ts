import {
  getFullscreenState,
  isTauriRuntime,
  setFullscreenState,
  toggleFullscreen,
} from "../bridge";
import {
  BOARD_BG_LABELS,
  BOARD_BG_ORDER,
  type BoardBackgroundStyle,
} from "../boardBackdrop";
import { BOARD_TINT_PRESETS, type BoardTintPreset } from "../boardTheme";
import { type CanvasTheme } from "../canvas3Layer";
import {
  DEFAULT_SETTINGS,
  type StepOpenMode,
  type StepSpeedKey,
  getAppSettings,
  saveMathraSettings,
} from "../config/settings";
import {
  ICON_FULLSCREEN_ENTER,
  ICON_FULLSCREEN_EXIT,
  ICON_MOON,
  ICON_SUN,
  ICON_TOPBAR_HIDE,
  ICON_TOPBAR_PIN,
} from "../ui/icons";
import { escapeHtml, showToast } from "../ui/domUtils";
import { generateNextBackdropSeed, saveBackdropSeed } from "../ui/cosmicTileCache";
import {
  type CardCraftPlacement,
  type SkinMotionMode,
  classifyCardSkinKey,
  classifySolverSkinKey,
  getActiveSkinPack,
  loadActiveSkinPack,
  parseSkinPackJson,
  resetToDefaultSkinPack,
  saveCustomSkinPack,
  serializeSkinPackJson,
  syncCardSkinSlots,
  syncSolverSkinSlots,
  syncWidgetSkinSlots,
} from "../skins";
import { copyTextToClipboard } from "../io/clipboardAndExport";
import { type AppContext, WELCOME_DISMISSED_KEY } from "./appContext";

export function mountChromeAndSettingsController(ctx: AppContext): void {
  const {
    shellEl,
    topbarEl,
    topbarRevealZone,
    btnTopbarReveal,
    btnTopbarFold,
    boardSheetBarRef,
    boardToolsDock,
    btnToolsReveal,
    btnToolsFold,
    boardCameraDock,
    btnCameraReveal,
    btnCameraFold,
    drawerCards,
    drawerCatalog,
    drawerStats,
    btnDrawerCards,
    btnDrawerCatalog,
    btnDrawerStats,
    btnTheme,
    btnBoardBg,
  } = ctx.dom;
  const { floatingSteps, boardWidgets, boardCardElMap, curves } = ctx.state;
  let topbarHideTimer: number | null = null;
  const clearTopbarHideTimer = () => {
    if (topbarHideTimer !== null) {
      window.clearTimeout(topbarHideTimer);
      topbarHideTimer = null;
    }
  };
  const setTopbarPeek = (open: boolean) => {
    clearTopbarHideTimer();
    const enabled = getAppSettings().autoHideTopbar;
    shellEl?.classList.toggle("is-topbar-peek", enabled && open);
  };
  const scheduleTopbarHide = () => {
    clearTopbarHideTimer();
    if (!getAppSettings().autoHideTopbar) return;
    topbarHideTimer = window.setTimeout(() => {
      topbarHideTimer = null;
      if (ctx.state.activeOverlay || (ctx.state.activeMainTab === "practice" && ctx.state.practiceSmartPinActive)) return;
      shellEl?.classList.remove("is-topbar-peek");
    }, 420);
  };

  const applyTopbarAutoHide = (triggerResize = true) => {
    const enabled = getAppSettings().autoHideTopbar;
    clearTopbarHideTimer();
    shellEl?.classList.toggle("is-topbar-autohide", enabled);
    document.body.classList.toggle("is-topbar-autohide-on", enabled);
    if (!enabled) {
      shellEl?.classList.remove("is-topbar-peek");
    }
    if (btnTopbarFold) {
      btnTopbarFold.classList.toggle("is-on", enabled);
      btnTopbarFold.innerHTML = enabled ? ICON_TOPBAR_PIN : ICON_TOPBAR_HIDE;
      btnTopbarFold.setAttribute(
        "data-tip",
        enabled ? "Tampilkan bilah atas selalu" : "Sembunyikan bilah atas otomatis",
      );
      btnTopbarFold.setAttribute(
        "aria-label",
        enabled ? "Tampilkan bilah atas selalu" : "Sembunyikan bilah atas otomatis",
      );
    }
    if (triggerResize) {
      ctx.actions.onTopbarLayoutChanged();
    }
  };
  applyTopbarAutoHide(false);

  topbarRevealZone?.addEventListener("pointerenter", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      setTopbarPeek(true);
    }
  });
  btnTopbarReveal?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!getAppSettings().autoHideTopbar) return;
    const isOpen = shellEl?.classList.contains("is-topbar-peek") ?? false;
    setTopbarPeek(!isOpen);
  });
  topbarEl?.addEventListener("pointerenter", () => clearTopbarHideTimer());
  topbarEl?.addEventListener("pointerleave", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      scheduleTopbarHide();
    }
  });
  boardSheetBarRef?.addEventListener("pointerenter", () => clearTopbarHideTimer());
  boardSheetBarRef?.addEventListener("pointerleave", (pe) => {
    if (pe.pointerType !== "touch" && getAppSettings().autoHideTopbar) {
      scheduleTopbarHide();
    }
  });
  btnTopbarFold?.addEventListener("click", (e) => {
    e.stopPropagation();
    const next = !getAppSettings().autoHideTopbar;
    saveMathraSettings({ ...getAppSettings(), autoHideTopbar: next });
    applyTopbarAutoHide(true);
    showToast(
      next
        ? "Bilah atas & tab papan disembunyikan. Arahkan ke tepi atas atau ketuk 'Mathra' untuk buka."
        : "Bilah atas & tab papan ditampilkan selalu.",
    );
  });

  const applyBoardToolsAutoHide = () => {
    if (!boardToolsDock) return;
    boardToolsDock.classList.toggle("is-autohide", getAppSettings().autoHideBoardTools || ctx.actions.isNarrowScreen());
    boardToolsDock.classList.remove("is-peek");
  };
  applyBoardToolsAutoHide();

  const applyCameraDockAutoHide = () => {
    if (!boardCameraDock) return;
    const hide = getAppSettings().autoHideCameraDock;
    boardCameraDock.classList.toggle("is-autohide", hide);
    boardCameraDock.classList.remove("is-peek");
    btnCameraReveal?.setAttribute("aria-expanded", hide ? "false" : "true");
  };
  applyCameraDockAutoHide();

  if (typeof window.addEventListener === "function") {
    window.addEventListener("resize", applyBoardToolsAutoHide);
  }

  btnToolsFold?.addEventListener("click", () => {
    if (ctx.actions.isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
      return;
    }
    saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: true });
    applyBoardToolsAutoHide();
    showToast("Alat disembunyikan. Arahkan ke 'Alat' untuk buka.");
  });

  btnToolsReveal?.addEventListener("click", () => {
    if (!boardToolsDock) return;
    if (ctx.actions.isNarrowScreen()) {
      boardToolsDock.classList.toggle("is-peek");
      return;
    }
    if (getAppSettings().autoHideBoardTools) {
      saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: false });
      applyBoardToolsAutoHide();
    }
  });

  btnCameraFold?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (boardCameraDock?.classList.contains("is-peek")) {
      boardCameraDock.classList.remove("is-peek");
      btnCameraReveal?.setAttribute("aria-expanded", "false");
      return;
    }
    saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: true });
    applyCameraDockAutoHide();
    showToast("Kontrol kanvas dilipat ke pil zoom di pojok kanan bawah.");
  });

  btnCameraReveal?.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!boardCameraDock) return;
    const touchOrNarrow = ctx.actions.isNarrowScreen() || window.matchMedia?.("(hover: none)").matches;
    if (touchOrNarrow) {
      const nextOpen = !boardCameraDock.classList.contains("is-peek");
      boardCameraDock.classList.toggle("is-peek", nextOpen);
      btnCameraReveal.setAttribute("aria-expanded", nextOpen ? "true" : "false");
      return;
    }
    if (getAppSettings().autoHideCameraDock) {
      saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: false });
      applyCameraDockAutoHide();
    }
  });

  document.getElementById("btn-close-hint")?.addEventListener("click", () => {
    saveMathraSettings({ ...getAppSettings(), showHints: false });
    ctx.actions.applyHintSetting();
  });

  // Topbar Pengaturan popover (controls step playback mode, speed, auto-scroll, auto-hide tools, and hints).
  // Muat paket skin aktif (18 pesawat 2 lapis + 10 tema widget) dan terapkan kelas animasi.
  loadActiveSkinPack();
  const applySkinBodyClasses = () => {
    const s = getAppSettings();
    document.body.classList.toggle("is-lite-mode", s.liteMode);
    document.body.classList.toggle(
      "skin-motion-static",
      s.skinMotion === "static" || (s.liteMode && s.skinMotion === "live"),
    );
    document.body.classList.toggle("skin-motion-off", s.skinMotion === "off");
  };
  applySkinBodyClasses();

  const applySkinSettings = () => {
    applySkinBodyClasses();
    const s = getAppSettings();
    if (ctx.state.latestSnapshot) {
      for (const block of ctx.state.latestSnapshot.blocks) {
        if (!block.on_board) continue;
        const card = boardCardElMap.get(block.id);
        if (!card) continue;
        const classified = classifyCardSkinKey(block, ctx.state.latestSnapshot.evaluations[block.id]);
        syncCardSkinSlots(card, classified.key, s.skinCardPlacement);
      }
    }
    for (const w of boardWidgets) {
      if (w.el) {
        syncWidgetSkinSlots(w.el, w.kind);
      }
    }
    for (const st of floatingSteps) {
      const el = document.querySelector<HTMLElement>(
        `.step-float-card[data-step-id="${CSS.escape(st.id)}"]`,
      );
      if (el) {
        const cls = classifySolverSkinKey(st.title, st.summaryText);
        syncSolverSkinSlots(el, cls.key);
      }
    }
  };

  const btnSettings = document.getElementById("btn-settings") as HTMLButtonElement;
  btnSettings.addEventListener("click", (e) => {
    e.stopPropagation();
    const alreadyOpen = ctx.state.activeOverlay?.classList.contains("settings-popover");
    ctx.actions.closeOverlay();
    if (alreadyOpen) return;

    const pop = document.createElement("div");
    pop.className = "settings-popover";
    const renderSettingsBody = () => {
      const modeDesc: Record<StepOpenMode, string> = {
        manual: "Mulai dari Langkah 1. Jalan saat kamu klik Putar atau ▶.",
        auto: "Langkah langsung berjalan satu per satu begitu kartu dibuka.",
        all: "Langsung buka semua langkah sekaligus tanpa animasi.",
      };
      pop.innerHTML = `
        <div class="settings-head">
          <span>Pengaturan</span>
          <button class="card-menu-btn" data-st-close type="button" title="Tutup">×</button>
        </div>

        <div class="settings-group">
          <div class="settings-label">Saat kartu langkah dibuka</div>
          <div class="settings-seg" role="group">
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "manual" ? "is-on" : ""}" data-st-mode="manual">Manual</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "auto" ? "is-on" : ""}" data-st-mode="auto">Otomatis</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepOpenMode === "all" ? "is-on" : ""}" data-st-mode="all">Semua</button>
          </div>
          <div class="settings-note">${modeDesc[getAppSettings().stepOpenMode]}</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Kecepatan putar langkah</div>
          <div class="settings-seg" role="group">
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "slow" ? "is-on" : ""}" data-st-speed="slow">Lambat</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "normal" ? "is-on" : ""}" data-st-speed="normal">Normal</button>
            <button type="button" class="settings-seg-btn ${getAppSettings().stepSpeed === "fast" ? "is-on" : ""}" data-st-speed="fast">Cepat</button>
          </div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Warna papan</div>
          <div class="tint-swatch-row">
            ${BOARD_TINT_PRESETS.map(
              (p) =>
                `<button type="button" class="tint-swatch ${getAppSettings().boardTint === p.id ? "is-on" : ""}" data-st-tint="${p.id}" style="--sw:${p.swatch}" title="${p.label}" aria-label="${p.label}"></button>`,
            ).join("")}
            <label class="tint-custom-wrap ${getAppSettings().boardTint === "custom" ? "is-on" : ""}" title="Pilih warna kustom">
              <input type="color" data-st-custom-color value="${escapeHtml(getAppSettings().boardCustomHex)}" aria-label="Warna kustom papan" />
              <span>+</span>
            </label>
          </div>
          <div class="settings-note">Mengubah rona latar papan saja; tulisan kartu tetap kontras.</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Latar papan</div>
          <div class="seg-group" style="flex-wrap:wrap">
            ${BOARD_BG_ORDER.map(
              (bgId) =>
                `<button type="button" class="seg-btn ${ctx.state.boardBg === bgId ? "is-on" : ""}" data-st-board-bg="${bgId}">${BOARD_BG_LABELS[bgId]}</button>`,
            ).join("")}
          </div>
          <div class="settings-note">Orbital menampilkan bintang warna, nebula, planet bercincin, lubang hitam kecil, dan pulsar.</div>
        </div>

        <div class="settings-group">
          <div class="settings-label">Dekorasi kartu, solver &amp; widget (18 pesawat + 16 pabrik + 10 widget)</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "live" ? "is-on" : ""}" data-st-skin-motion="live">Hidup</button>
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "static" ? "is-on" : ""}" data-st-skin-motion="static">Statis</button>
            <button type="button" class="seg-btn ${getAppSettings().skinMotion === "off" ? "is-on" : ""}" data-st-skin-motion="off">Polos</button>
          </div>
          <div class="settings-note">Posisi pesawat di luar kartu:</div>
          <div class="seg-group">
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "top-left" ? "is-on" : ""}" data-st-skin-pos="top-left">Atas</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "left" ? "is-on" : ""}" data-st-skin-pos="left">Kiri</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "right" ? "is-on" : ""}" data-st-skin-pos="right">Kanan</button>
            <button type="button" class="seg-btn ${getAppSettings().skinCardPlacement === "bottom" ? "is-on" : ""}" data-st-skin-pos="bottom">Bawah</button>
          </div>
          <div class="settings-skin-io">
            <span class="settings-note" style="flex:1;min-width:110px">Paket: <strong>${escapeHtml(getActiveSkinPack().name)}</strong></span>
            <button type="button" class="btn-subtle" data-st-skin-import style="min-height:26px;padding:3px 8px;font-size:11px">Impor</button>
            <button type="button" class="btn-subtle" data-st-skin-export style="min-height:26px;padding:3px 8px;font-size:11px">Template</button>
            <button type="button" class="btn-subtle" data-st-skin-reset style="min-height:26px;padding:3px 8px;font-size:11px">Reset</button>
            <input type="file" accept=".json,.mathra-skin.json,application/json" data-st-skin-file style="display:none" />
          </div>
        </div>

        <label class="settings-toggle">
          <span>
            <strong>Cahaya halus papan</strong>
            <small>Pendar tipis di latar kanvas</small>
          </span>
          <input type="checkbox" data-st-lighting ${getAppSettings().smoothLighting ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Garis cabang cahaya</strong>
            <small>Sambungkan soal ke kartu metode dengan jalur cahaya</small>
          </span>
          <input type="checkbox" data-st-branches ${getAppSettings().showBranchLinks ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Mode Ringan (Hemat Daya)</strong>
            <small>Matikan animasi kontinu, partikel ledakan, dan transisi kamera agar hemat baterai</small>
          </span>
          <input type="checkbox" data-st-lite-mode ${getAppSettings().liteMode ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Ikuti langkah aktif</strong>
            <small>Gulir otomatis ke langkah yang sedang disorot</small>
          </span>
          <input type="checkbox" data-st-scroll ${getAppSettings().autoScrollStep ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan bilah atas otomatis</strong>
            <small>Sembunyikan bar atas dan tab papan agar kanvas lebih lega</small>
          </span>
          <input type="checkbox" data-st-autohide-topbar ${getAppSettings().autoHideTopbar ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan alat papan otomatis</strong>
            <small>Ciutkan bilah alat ke tombol 'Alat'</small>
          </span>
          <input type="checkbox" data-st-autohide-tools ${getAppSettings().autoHideBoardTools ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Sembunyikan kontrol kanvas otomatis</strong>
            <small>Lipat Pena, Grid, Rapikan, dan zoom ke pil kanan bawah</small>
          </span>
          <input type="checkbox" data-st-autohide-camera ${getAppSettings().autoHideCameraDock ? "checked" : ""} />
        </label>

        <label class="settings-toggle">
          <span>
            <strong>Petunjuk di papan</strong>
            <small>Tampilkan panduan singkat dan tips kartu</small>
          </span>
          <input type="checkbox" data-st-hints ${getAppSettings().showHints ? "checked" : ""} />
        </label>

        <div class="settings-foot">
          <button type="button" class="btn-subtle" data-st-reset>Kembalikan bawaan</button>
        </div>
      `;

      pop.querySelector("[data-st-close]")?.addEventListener("click", () => ctx.actions.closeOverlay());
      pop.querySelectorAll<HTMLButtonElement>("[data-st-mode]").forEach((b) => {
        b.addEventListener("click", () => {
          const mode = b.dataset.stMode as StepOpenMode;
          saveMathraSettings({ ...getAppSettings(), stepOpenMode: mode });
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-speed]").forEach((b) => {
        b.addEventListener("click", () => {
          const speed = b.dataset.stSpeed as StepSpeedKey;
          saveMathraSettings({ ...getAppSettings(), stepSpeed: speed });
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-tint]").forEach((b) => {
        b.addEventListener("click", () => {
          const tint = b.dataset.stTint as BoardTintPreset;
          saveMathraSettings({ ...getAppSettings(), boardTint: tint });
          ctx.actions.applyActiveBoardTint();
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-board-bg]").forEach((b) => {
        b.addEventListener("click", () => {
          const bg = b.dataset.stBoardBg as BoardBackgroundStyle;
          applyBoardBg(bg);
          renderSettingsBody();
        });
      });
      pop.querySelector<HTMLInputElement>("[data-st-custom-color]")?.addEventListener("input", (ev) => {
        const hex = (ev.target as HTMLInputElement).value;
        saveMathraSettings({ ...getAppSettings(), boardTint: "custom", boardCustomHex: hex });
        ctx.actions.applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-lighting]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), smoothLighting: checked });
        ctx.actions.applyActiveBoardTint();
      });
      pop.querySelector<HTMLInputElement>("[data-st-branches]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), showBranchLinks: checked });
        ctx.actions.syncStepCardThemesAndBranches();
      });
      pop.querySelector<HTMLInputElement>("[data-st-lite-mode]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), liteMode: checked });
        applySkinBodyClasses();
        ctx.state.practiceSectorRef?.onLiteModeChanged();
      });
      pop.querySelector<HTMLInputElement>("[data-st-scroll]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), autoScrollStep: checked });
      });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-topbar]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideTopbar: checked });
          applyTopbarAutoHide(true);
          if (checked) {
            setTopbarPeek(true);
          }
        });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-tools]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideBoardTools: checked });
          applyBoardToolsAutoHide();
        });
      pop
        .querySelector<HTMLInputElement>("[data-st-autohide-camera]")
        ?.addEventListener("change", (ev) => {
          const checked = (ev.target as HTMLInputElement).checked;
          saveMathraSettings({ ...getAppSettings(), autoHideCameraDock: checked });
          applyCameraDockAutoHide();
        });
      pop.querySelector<HTMLInputElement>("[data-st-hints]")?.addEventListener("change", (ev) => {
        const checked = (ev.target as HTMLInputElement).checked;
        saveMathraSettings({ ...getAppSettings(), showHints: checked });
        ctx.actions.applyHintSetting();
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-skin-motion]").forEach((b) => {
        b.addEventListener("click", () => {
          const skinMotion = b.dataset.stSkinMotion as SkinMotionMode;
          saveMathraSettings({ ...getAppSettings(), skinMotion });
          applySkinSettings();
          renderSettingsBody();
        });
      });
      pop.querySelectorAll<HTMLButtonElement>("[data-st-skin-pos]").forEach((b) => {
        b.addEventListener("click", () => {
          const skinCardPlacement = b.dataset.stSkinPos as CardCraftPlacement;
          saveMathraSettings({ ...getAppSettings(), skinCardPlacement });
          applySkinSettings();
          renderSettingsBody();
        });
      });
      const skinFileInput = pop.querySelector<HTMLInputElement>("[data-st-skin-file]");
      pop.querySelector("[data-st-skin-import]")?.addEventListener("click", () => {
        skinFileInput?.click();
      });
      skinFileInput?.addEventListener("change", async () => {
        const file = skinFileInput.files?.[0];
        if (!file) return;
        const text = await file.text();
        const res = parseSkinPackJson(text);
        if (!res.ok || !res.pack) {
          showToast(`Skin ditolak: ${res.error ?? "format tidak valid"}`);
          return;
        }
        saveCustomSkinPack(res.pack);
        applySkinSettings();
        renderSettingsBody();
        showToast(
          res.warnings.length
            ? `Skin "${res.pack.name}" dipasang (${res.warnings.length} penyesuaian keamanan)`
            : `Skin "${res.pack.name}" berhasil dipasang`,
        );
      });
      pop.querySelector("[data-st-skin-export]")?.addEventListener("click", () => {
        const json = serializeSkinPackJson(getActiveSkinPack());
        const blob = new Blob([json], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = "mathra-orbital-template.mathra-skin.json";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 3000);
        showToast("Template .mathra-skin.json diunduh");
      });
      pop.querySelector("[data-st-skin-reset]")?.addEventListener("click", () => {
        resetToDefaultSkinPack();
        applySkinSettings();
        renderSettingsBody();
        showToast("Skin dikembalikan ke Armada Orbital bawaan");
      });
      pop.querySelector("[data-st-reset]")?.addEventListener("click", () => {
        saveMathraSettings({ ...DEFAULT_SETTINGS });
        resetToDefaultSkinPack();
        ctx.actions.applyHintSetting();
        applyTopbarAutoHide(true);
        applyBoardToolsAutoHide();
        applyCameraDockAutoHide();
        ctx.actions.applyActiveBoardTint();
        applyBoardBg("orbital");
        applySkinSettings();
        renderSettingsBody();
      });
    };

    renderSettingsBody();
    pop.addEventListener("click", (pe) => pe.stopPropagation());
    pop.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    const rect = btnSettings.getBoundingClientRect();
    pop.style.top = `${Math.round(rect.bottom + 8)}px`;
    pop.style.right = `${Math.max(10, Math.round(window.innerWidth - rect.right))}px`;
    document.body.appendChild(pop);
    ctx.state.activeOverlay = pop;
  });

  // Tentang Mathra modal dialog (`ⓘ` in top bar + automatic first-launch welcome)
  const btnAbout = document.getElementById("btn-about");
  const openAboutModal = (isFirstLaunch = false) => {
    const alreadyOpen = ctx.state.activeOverlay?.classList.contains("about-modal-backdrop");
    ctx.actions.closeOverlay();
    if (alreadyOpen) return;

    const alreadyDismissed = localStorage.getItem(WELCOME_DISMISSED_KEY) === "1";
    const defaultHideChecked = isFirstLaunch ? true : alreadyDismissed;

    const backdrop = document.createElement("div");
    backdrop.className = "about-modal-backdrop";
    backdrop.innerHTML = `
      <div class="about-modal-card" role="dialog" aria-modal="true" aria-label="Tentang Mathra">
        <div class="about-modal-head">
          <div class="about-brand-wrap">
            <img src="/mathra-icon.jpg" alt="Mathra" class="about-logo" />
            <div>
              <div class="about-title-row">
                <h2 class="about-title">Mathra</h2>
                <span class="about-ver-pill">v0.3.1 · Cosmos Trickster</span>
              </div>
              <div class="about-tags">Gratis · Tanpa Iklan · Offline · Cepat</div>
            </div>
          </div>
          <button type="button" class="card-menu-btn" data-about-close title="Tutup">×</button>
        </div>

        <div class="about-modal-body">
          <p>Mathra lahir dari keresahan saya sendiri saat belajar matematika. Sering kali belajar terasa kaku dan cepat membosankan kalau kita hanya berhadapan dengan barisan angka yang diam di kertas atau kalkulator yang langsung memunculkan hasil akhir tanpa memperlihatkan prosesnya. Dari sana saya ingin membuat sebuah ruang belajar interaktif tempat kita bisa berinteraksi langsung dengan angka, menggeser dan mengutak-atik soal, serta membayangkan visualisasinya secara nyata. Harapannya, saat kita melihat langsung bagaimana sebuah hitungan bekerja, dari cara bersusun dan pecahan sampai grafik dan bangun ruang, belajar dalam waktu lama pun tetap terasa menarik dan tidak mudah membuat jenuh.</p>
          <p>Seluruh bagian aplikasi ini saya kerjakan seorang diri dari awal melalui proses yang cukup panjang. Tahap pertama dimulai dari menyusun alur logika perhitungan dan cara kerja papan agar setiap kartu bisa saling berhubungan dan diolah dengan rapi. Setelah fondasinya terbentuk, saya masuk ke tahap pengujian ketat dan penguatan logika mesin hitungnya, mulai dari menjaga hasil perhitungan tetap eksak tanpa kesalahan pembulatan, menangani berbagai bentuk input dan kasus batas, sampai menyelaraskan setiap langkah penyelesaian agar selalu patuh pada hukum dan kaidah matematika yang berlaku.</p>
          <p>Setelah sisi perhitungannya matang, proses berlanjut ke perancangan tampilan dan kenyamanan pakai (UI/UX). Di tahap ini saya memikirkan bagaimana agar papan tetap enak dilihat dalam waktu lama, mudah dipahami tanpa perlu banyak penjelasan, nyaman dipakai di layar komputer maupun ponsel, serta tetap mulus saat digeser dan diperbesar. Hampir semua detail harus dipikirkan matang-matang, diuji berulang kali, lalu dibenahi sedikit demi sedikit setiap kali ada hal yang terasa kurang pas.</p>
          <p>Motivasi di balik semua proses itu sebenarnya sederhana. Saya ingin siapa pun dapat belajar matematika dengan baik, merasa nyaman, lebih menyenangkan, dan bisa saling berinteraksi saat mengeksplorasi soal. Saya juga berharap Mathra bisa pelan-pelan mengubah sudut pandang terhadap matematika, dari yang tadinya terasa membosankan, susah, dan kurang asyik menjadi lebih seru, tidak cepat membuat bosan, dan membantu kita membayangkan bahwa matematika benar-benar berguna bagi kita semua. Karena itulah Mathra saya buat sepenuhnya gratis, tanpa iklan sama sekali, bisa digunakan secara offline tanpa koneksi internet, dan dioptimalkan supaya berjalan cepat di perangkat.</p>
          <p>Sebagai karya yang dibangun sendiri, saya menyadari Mathra masih bisa memiliki kekurangan. Saya memohon maaf apabila suatu saat aplikasi ini tidak berjalan sebagaimana mestinya, baik karena muncul error, cacat logika pada soal tertentu, kendala tampilan, maupun hal lainnya. Jika kamu punya kritik, saran, atau menemukan bug agar Mathra bisa berjalan lebih baik lagi ke depannya, kamu bisa menghubungi saya lewat DM Instagram di <strong>@ahmad_shoft</strong>. Untuk melihat perkembangan dan mengecek versi pembaruan terbaru, silakan kunjungi halaman GitHub saya di <strong>github.com/shofawi/Mathra</strong>.</p>
        </div>

        <div class="about-links-row">
          <button type="button" class="about-link-btn" data-about-copy="https://instagram.com/ahmad_shoft" data-about-url="https://instagram.com/ahmad_shoft">
            <span class="about-link-k">Instagram</span>
            <span class="about-link-v">@ahmad_shoft</span>
          </button>
          <button type="button" class="about-link-btn" data-about-copy="https://github.com/shofawi/Mathra" data-about-url="https://github.com/shofawi/Mathra">
            <span class="about-link-k">GitHub</span>
            <span class="about-link-v">github.com/shofawi/Mathra</span>
          </button>
        </div>

        <div class="about-modal-actions">
          <label class="about-hide-chk">
            <input type="checkbox" data-about-dont-show ${defaultHideChecked ? "checked" : ""} />
            <span>Jangan tampilkan lagi</span>
          </label>
          <button type="button" class="btn-primary about-ok-btn" data-about-ok>OK</button>
        </div>

        <div class="about-modal-foot">
          <span>Pintasan: <code>Shift+R</code> Rapikan · <code>Shift+1</code> Pas-kan · <code>Shift+0</code> 100% · <code>Shift+F</code> SS Bersih · <code>Ctrl+Z</code> Undo</span>
          <span>Lisensi GPL-3.0</span>
        </div>
      </div>
    `;
    const card = backdrop.querySelector<HTMLElement>(".about-modal-card")!;
    const dontShowChk = backdrop.querySelector<HTMLInputElement>("[data-about-dont-show]");
    if (dontShowChk) dontShowChk.checked = defaultHideChecked;
    const dismissAbout = () => {
      try {
        localStorage.setItem(WELCOME_DISMISSED_KEY, dontShowChk?.checked ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      ctx.actions.closeOverlay();
    };
    card.addEventListener("click", (ce) => ce.stopPropagation());
    card.addEventListener("pointerdown", (pe) => pe.stopPropagation());
    backdrop.addEventListener("click", dismissAbout);
    backdrop.querySelector("[data-about-close]")?.addEventListener("click", dismissAbout);
    backdrop.querySelector("[data-about-ok]")?.addEventListener("click", dismissAbout);
    backdrop.querySelectorAll<HTMLButtonElement>("[data-about-url]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const url = btn.dataset.aboutUrl ?? "";
        if (!url) return;
        try {
          window.open(url, "_blank", "noopener,noreferrer");
        } catch {
          // ignore if WebView blocks window.open
        }
        void copyTextToClipboard(url, `Tautan disalin: ${url.replace(/^https?:\/\//, "")}`);
      });
    });
    document.body.appendChild(backdrop);
    ctx.state.activeOverlay = backdrop;
  };
  btnAbout?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    openAboutModal(false);
  });

  // Mode tab switching (`Latihan`, `Papan`, & `Grafik`).
  const switchModeTab = (target: "practice" | "board" | "graph") => {
    const prevTab = ctx.state.activeMainTab;
    ctx.state.activeMainTab = target;
    shellEl?.classList.toggle("is-practice-mode", target === "practice");
    applyTopbarAutoHide(false);
    document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((b) => {
      b.classList.toggle("active", b.dataset.tab === target);
    });
    document.querySelectorAll(".panel-view").forEach((p) => p.classList.remove("active"));
    document.getElementById(`panel-${target}`)?.classList.add("active");
    if (prevTab === "practice" && target !== "practice") {
      ctx.state.practiceSectorRef?.onDeactivated();
    }
    if (target === "practice") {
      toggleDrawer("none");
      ctx.state.practiceSectorRef?.onActivated();
    } else if (target === "graph") {
      requestAnimationFrame(() => {
        ctx.state.graphCanvas.resize(!ctx.state.graphInitialized);
        ctx.state.graphInitialized = true;
        ctx.actions.pushGraphParamsToCanvas();
        ctx.state.graphCanvas.setCurves([...curves]);
        void ctx.state.graphCanvas.refreshGeometryHud();
        void ctx.actions.detectCurveParameters();
        ctx.actions.ensureParamAnimLoop();
      });
    } else if (target === "board") {
      requestAnimationFrame(() => {
        ctx.state.canvas.resize(false);
        ctx.actions.syncWorldAnchoredCards();
      });
    }
  };

  document.querySelectorAll<HTMLButtonElement>(".mode-tab").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.tab as "practice" | "board" | "graph";
      switchModeTab(target);
    });
  });

  // Toolbar Drawers on Papan (`Kartu`, `Rumus`, & `Statistik`).
  const toggleDrawer = (which: "cards" | "catalog" | "stats" | "none") => {
    if (which !== "none" && ctx.actions.isNarrowScreen()) {
      boardToolsDock?.classList.remove("is-peek");
    }
    drawerCards.classList.toggle("open", which === "cards" && !drawerCards.classList.contains("open"));
    drawerCatalog.classList.toggle(
      "open",
      which === "catalog" && !drawerCatalog.classList.contains("open"),
    );
    drawerStats.classList.toggle(
      "open",
      which === "stats" && !drawerStats.classList.contains("open"),
    );
    btnDrawerCards.classList.toggle("is-on", drawerCards.classList.contains("open"));
    btnDrawerCatalog.classList.toggle("is-on", drawerCatalog.classList.contains("open"));
    btnDrawerStats.classList.toggle("is-on", drawerStats.classList.contains("open"));
  };

  btnDrawerCards.addEventListener("click", () => toggleDrawer("cards"));
  btnDrawerCatalog.addEventListener("click", () => toggleDrawer("catalog"));
  btnDrawerStats.addEventListener("click", () => toggleDrawer("stats"));
  document.getElementById("btn-close-cards")?.addEventListener("click", () => toggleDrawer("none"));
  document.getElementById("btn-close-catalog")?.addEventListener("click", () => toggleDrawer("none"));
  document.getElementById("btn-close-stats")?.addEventListener("click", () => toggleDrawer("none"));

  // Theme management (Light Drafting Paper <-> Dark Midnight Blueprint).
  const applyTheme = (theme: CanvasTheme) => {
    ctx.state.currentTheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("mathra-theme", theme);
    btnTheme.innerHTML = theme === "dark" ? ICON_SUN : ICON_MOON;
    btnTheme.dataset.tip = theme === "dark" ? "Ganti ke tema terang" : "Ganti ke tema gelap";
    ctx.state.canvas.setTheme(theme);
    ctx.state.graphCanvas.setTheme(theme);
    ctx.actions.applyActiveBoardTint();
    for (const w of boardWidgets) {
      w.onRedraw?.();
    }
    ctx.state.practiceSectorRef?.redrawBackdrop();
  };
  applyTheme(ctx.state.currentTheme);

  // Freehand Pen & Highlighter toolbar controls.
  const applyBoardBg = (bg: BoardBackgroundStyle) => {
    ctx.state.boardBg = BOARD_BG_ORDER.includes(bg) ? bg : "orbital";
    localStorage.setItem("mathra-board-bg", ctx.state.boardBg);
    ctx.state.canvas.setBoardBackground(ctx.state.boardBg);
    btnBoardBg.textContent = BOARD_BG_LABELS[ctx.state.boardBg];
    btnBoardBg.classList.toggle("is-on", ctx.state.boardBg !== "dots");
  };
  applyBoardBg(ctx.state.boardBg);
  ctx.state.canvas.setBackdropSeed(ctx.state.backdropSeed);
  btnBoardBg.addEventListener("click", () => {
    const idx = BOARD_BG_ORDER.indexOf(ctx.state.boardBg);
    const nextBg = BOARD_BG_ORDER[(idx + 1) % BOARD_BG_ORDER.length];
    applyBoardBg(nextBg);
    showToast(`Latar papan: ${BOARD_BG_LABELS[nextBg]}`);
  });

  const btnShuffleBg = document.getElementById("btn-shuffle-bg");
  btnShuffleBg?.addEventListener("click", () => {
    const nextSeed = saveBackdropSeed(generateNextBackdropSeed(ctx.state.backdropSeed));
    ctx.state.backdropSeed = nextSeed;
    if (ctx.state.boardBg !== "orbital") {
      applyBoardBg("orbital");
    }
    ctx.state.canvas.setBackdropSeed(nextSeed);
    showToast("Latar semesta diperbarui");
  });

  const btnCleanSs = document.getElementById("btn-clean-ss");
  const btnExitCleanSs = document.getElementById("btn-exit-clean-ss");

  const setCleanSsMode = (enabled: boolean) => {
    if (ctx.state.cleanSsMode === enabled) return;
    ctx.state.cleanSsMode = enabled;
    if (enabled) {
      ctx.actions.closeOverlay();
      toggleDrawer("none");
      ctx.actions.cancelConnectMode();
      ctx.actions.setPenUiMode("off");
    }
    shellEl?.classList.toggle("is-clean-ss", enabled);
    document.documentElement.classList.toggle("is-clean-ss", enabled);
    btnCleanSs?.classList.toggle("is-on", enabled);
    requestAnimationFrame(() => {
      ctx.state.canvas.resize(false);
      ctx.state.graphCanvas.resize(false);
      ctx.actions.syncWorldAnchoredCards();
    });
  };

  btnCleanSs?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    setCleanSsMode(!ctx.state.cleanSsMode);
  });
  btnExitCleanSs?.addEventListener("click", (ce) => {
    ce.stopPropagation();
    setCleanSsMode(false);
  });

  // Native Desktop Fullscreen Mode (Windows & Linux via Tauri IPC + browser fallback, F11 shortcut)
  const btnFullscreen = document.getElementById("btn-fullscreen") as HTMLButtonElement | null;
  const syncFullscreenUi = (active: boolean) => {
    ctx.state.appFullscreen = active;
    if (!btnFullscreen) return;
    btnFullscreen.classList.toggle("is-on", active);
    btnFullscreen.innerHTML = active ? ICON_FULLSCREEN_EXIT : ICON_FULLSCREEN_ENTER;
    btnFullscreen.setAttribute(
      "data-tip",
      active ? "Keluar layar penuh (F11)" : "Layar penuh (F11)",
    );
    btnFullscreen.setAttribute(
      "aria-label",
      active ? "Keluar layar penuh" : "Layar penuh",
    );
    requestAnimationFrame(() => {
      ctx.state.canvas.resize(false);
      ctx.state.graphCanvas.resize(false);
      ctx.actions.syncWorldAnchoredCards();
    });
  };

  const applyAppFullscreen = async (next: boolean | "toggle") => {
    try {
      if (isTauriRuntime()) {
        const res =
          next === "toggle"
            ? await toggleFullscreen()
            : await setFullscreenState(next);
        syncFullscreenUi(res);
      } else {
        const want = next === "toggle" ? !document.fullscreenElement : next;
        if (want && !document.fullscreenElement) {
          await document.documentElement.requestFullscreen();
          syncFullscreenUi(true);
        } else if (!want && document.fullscreenElement) {
          await document.exitFullscreen();
          syncFullscreenUi(false);
        }
      }
    } catch {
      // ignore unsupported fullscreen requests (e.g. Android WebView)
    }
  };

  if (btnFullscreen) {
    if (isTauriRuntime()) {
      void getFullscreenState()
        .then((fs) => syncFullscreenUi(fs))
        .catch(() => {});
    }
    btnFullscreen.addEventListener("click", (ce) => {
      ce.stopPropagation();
      void applyAppFullscreen("toggle");
    });
  }
  document.addEventListener("fullscreenchange", () => {
    if (!isTauriRuntime()) {
      syncFullscreenUi(Boolean(document.fullscreenElement));
    }
  });

  // Board ergonomics shortcuts (F11 Fullscreen, Shift+1 Fit All, Shift+0 100%, Shift+R Auto-Tidy, Shift+F Clean SS, Esc Exit)
  document.addEventListener("keydown", (ke) => {
    if (ke.key === "F11") {
      ke.preventDefault();
      void applyAppFullscreen("toggle");
      return;
    }
    if (ke.key === "Escape" && ctx.state.cleanSsMode) {
      ke.preventDefault();
      setCleanSsMode(false);
      return;
    }
    if (ke.key === "Escape" && ctx.state.appFullscreen) {
      const tag = (ke.target as HTMLElement | null)?.tagName?.toLowerCase() ?? "";
      const hasOpenModal = Boolean(
        document.querySelector(".settings-backdrop:not(.hidden), .about-backdrop:not(.hidden), .save-modal-backdrop"),
      );
      if (!hasOpenModal && tag !== "input" && tag !== "textarea" && tag !== "math-field") {
        ke.preventDefault();
        void applyAppFullscreen(false);
        return;
      }
    }
    if (!ke.shiftKey || ke.ctrlKey || ke.metaKey || ke.altKey) return;
    const tag = (ke.target as HTMLElement | null)?.tagName?.toLowerCase() ?? "";
    if (tag === "input" || tag === "textarea" || tag === "math-field") return;
    if (ke.code === "KeyF") {
      ke.preventDefault();
      setCleanSsMode(!ctx.state.cleanSsMode);
      return;
    }
    if (!document.getElementById("panel-board")?.classList.contains("active")) return;
    if (ke.code === "Digit1") {
      ke.preventDefault();
      ctx.actions.fitAllToBoard(true);
    } else if (ke.code === "Digit0") {
      ke.preventDefault();
      ctx.state.canvas.setZoomFactor(1);
    } else if (ke.code === "KeyR") {
      ke.preventDefault();
      void ctx.actions.tidyBoardLayout();
    }
  });

  // Grafik studio controls.

  ctx.actions.clearTopbarHideTimer = clearTopbarHideTimer;
  ctx.actions.setTopbarPeek = setTopbarPeek;
  ctx.actions.applyTopbarAutoHide = applyTopbarAutoHide;
  ctx.actions.openAboutModal = openAboutModal;
  ctx.actions.switchModeTab = switchModeTab;
  ctx.actions.toggleDrawer = toggleDrawer;
  ctx.actions.applyTheme = applyTheme;
  ctx.actions.applyBoardBg = applyBoardBg;

}
