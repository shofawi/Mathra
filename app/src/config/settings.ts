// Pengaturan tampilan dan pemutar langkah Mathra yang disimpan di penyimpanan lokal.
import type { BoardTintPreset } from "../boardTheme";

export type StepOpenMode = "manual" | "auto" | "all";
export type StepSpeedKey = "slow" | "normal" | "fast";

export interface MathraSettings {
  stepOpenMode: StepOpenMode;
  stepSpeed: StepSpeedKey;
  autoScrollStep: boolean;
  showHints: boolean;
  autoHideBoardTools: boolean;
  boardTint: BoardTintPreset;
  boardCustomHex: string;
  smoothLighting: boolean;
  showBranchLinks: boolean;
}

export const DEFAULT_SETTINGS: MathraSettings = {
  stepOpenMode: "manual",
  stepSpeed: "normal",
  autoScrollStep: true,
  showHints: true,
  autoHideBoardTools: false,
  boardTint: "neutral",
  boardCustomHex: "#f472b6",
  smoothLighting: true,
  showBranchLinks: true,
};

export const STEP_SPEED_MS: Record<StepSpeedKey, number> = {
  slow: 1800,
  normal: 1050,
  fast: 550,
};

const SETTINGS_STORAGE_KEY = "mathra-settings-v1";

export function loadMathraSettings(): MathraSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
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
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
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
