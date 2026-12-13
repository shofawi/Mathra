// Pengaturan tampilan, pemutar langkah, dan dekorasi skin Mathra di penyimpanan lokal.
import type { BoardTintPreset } from "../boardTheme";
import type { CardCraftPlacement, SkinMotionMode } from "../skins/types";

export type StepOpenMode = "manual" | "auto" | "all";
export type StepSpeedKey = "slow" | "normal" | "fast";

export interface MathraSettings {
  stepOpenMode: StepOpenMode;
  stepSpeed: StepSpeedKey;
  autoScrollStep: boolean;
  showHints: boolean;
  autoHideBoardTools: boolean;
  autoHideTopbar: boolean;
  autoHideCameraDock: boolean;
  boardTint: BoardTintPreset;
  boardCustomHex: string;
  smoothLighting: boolean;
  showBranchLinks: boolean;
  skinMotion: SkinMotionMode;
  skinCardPlacement: CardCraftPlacement;
  liteMode: boolean;
}

function detectInitialLiteMode(): boolean {
  try {
    return Boolean(
      typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  } catch {
    return false;
  }
}

export const DEFAULT_SETTINGS: MathraSettings = {
  stepOpenMode: "manual",
  stepSpeed: "normal",
  autoScrollStep: true,
  showHints: true,
  autoHideBoardTools: false,
  autoHideTopbar: false,
  autoHideCameraDock: false,
  boardTint: "neutral",
  boardCustomHex: "#f472b6",
  smoothLighting: true,
  showBranchLinks: true,
  skinMotion: "live",
  skinCardPlacement: "top-left",
  liteMode: false,
};

export const STEP_SPEED_MS: Record<StepSpeedKey, number> = {
  slow: 1800,
  normal: 1050,
  fast: 550,
};

const SETTINGS_STORAGE_KEY = "mathra-settings-v1";

export function loadMathraSettings(): MathraSettings {
  const defaultLite = detectInitialLiteMode();
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, liteMode: defaultLite };
    const parsed = JSON.parse(raw) as Partial<MathraSettings>;
    return {
      stepOpenMode:
        parsed.stepOpenMode === "auto" ||
        parsed.stepOpenMode === "all" ||
        parsed.stepOpenMode === "manual"
          ? parsed.stepOpenMode
          : DEFAULT_SETTINGS.stepOpenMode,
      stepSpeed:
        parsed.stepSpeed === "slow" ||
        parsed.stepSpeed === "fast" ||
        parsed.stepSpeed === "normal"
          ? parsed.stepSpeed
          : DEFAULT_SETTINGS.stepSpeed,
      autoScrollStep:
        typeof parsed.autoScrollStep === "boolean"
          ? parsed.autoScrollStep
          : DEFAULT_SETTINGS.autoScrollStep,
      showHints:
        typeof parsed.showHints === "boolean"
          ? parsed.showHints
          : DEFAULT_SETTINGS.showHints,
      autoHideBoardTools:
        typeof parsed.autoHideBoardTools === "boolean"
          ? parsed.autoHideBoardTools
          : DEFAULT_SETTINGS.autoHideBoardTools,
      autoHideTopbar:
        typeof parsed.autoHideTopbar === "boolean"
          ? parsed.autoHideTopbar
          : DEFAULT_SETTINGS.autoHideTopbar,
      autoHideCameraDock:
        typeof parsed.autoHideCameraDock === "boolean"
          ? parsed.autoHideCameraDock
          : DEFAULT_SETTINGS.autoHideCameraDock,
      boardTint:
        parsed.boardTint === "neutral" ||
        parsed.boardTint === "sakura" ||
        parsed.boardTint === "sky" ||
        parsed.boardTint === "sage" ||
        parsed.boardTint === "lavender" ||
        parsed.boardTint === "warm" ||
        parsed.boardTint === "custom"
          ? parsed.boardTint
          : DEFAULT_SETTINGS.boardTint,
      boardCustomHex:
        typeof parsed.boardCustomHex === "string" && /^#[0-9a-fA-F]{6}$/.test(parsed.boardCustomHex)
          ? parsed.boardCustomHex
          : DEFAULT_SETTINGS.boardCustomHex,
      smoothLighting:
        typeof parsed.smoothLighting === "boolean"
          ? parsed.smoothLighting
          : DEFAULT_SETTINGS.smoothLighting,
      showBranchLinks:
        typeof parsed.showBranchLinks === "boolean"
          ? parsed.showBranchLinks
          : DEFAULT_SETTINGS.showBranchLinks,
      skinMotion:
        parsed.skinMotion === "live" ||
        parsed.skinMotion === "static" ||
        parsed.skinMotion === "off"
          ? parsed.skinMotion
          : DEFAULT_SETTINGS.skinMotion,
      skinCardPlacement:
        parsed.skinCardPlacement === "top-left" ||
        parsed.skinCardPlacement === "left" ||
        parsed.skinCardPlacement === "right" ||
        parsed.skinCardPlacement === "bottom"
          ? parsed.skinCardPlacement
          : DEFAULT_SETTINGS.skinCardPlacement,
      liteMode: typeof parsed.liteMode === "boolean" ? parsed.liteMode : defaultLite,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, liteMode: defaultLite };
  }
}

let activeSettings: MathraSettings = loadMathraSettings();

export function getAppSettings(): MathraSettings {
  return activeSettings;
}

export function saveMathraSettings(next: MathraSettings): void {
  activeSettings = next;
  try {
    localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Abaikan jika penyimpanan lokal penuh.
  }
}
