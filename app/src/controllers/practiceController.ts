import { mountPracticeSector } from "../ui/practiceSector";
import { getAppSettings } from "../config/settings";
import { showToast } from "../ui/domUtils";
import { type AppContext } from "./appContext";

export function mountPracticeController(ctx: AppContext): void {
  ctx.state.practiceSectorRef = mountPracticeSector({
    isDarkTheme: () => ctx.state.currentTheme === "dark",
    isLiteMode: () => getAppSettings().liteMode,
    onSmartPinChange: (pinned) => {
      ctx.state.practiceSmartPinActive = pinned;
      if (pinned) {
        ctx.actions.clearTopbarHideTimer();
      }
    },
    onOpenInBoard: async (boardExpr) => {
      ctx.actions.switchModeTab("board");
      await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      await ctx.actions.placeFormulaOnBoard(boardExpr);
      showToast("Soal dibuka di Papan");
    },
  });
}
