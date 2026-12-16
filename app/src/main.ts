import "katex/dist/katex.min.css";
import "mathlive";
import { MathfieldElement } from "mathlive";

import "./styles.css";
import { appTemplate } from "./ui/appTemplate";
import { createAppContext, WELCOME_DISMISSED_KEY } from "./controllers/appContext";
import { mountBoardController } from "./controllers/boardController";
import { mountGraphController } from "./controllers/graphController";
import { mountChromeAndSettingsController } from "./controllers/chromeAndSettingsController";
import { mountKeypadAndToolsController } from "./controllers/keypadAndToolsController";
import { mountCardEditorsAndMergeController } from "./controllers/cardEditorsAndMergeController";
import { mountCardContextMenuController } from "./controllers/cardContextMenuController";
import { mountStepsAndBranchesController } from "./controllers/stepsAndBranchesController";
import { mountWidgetsAndSheetsController } from "./controllers/widgetsAndSheetsController";
import { mountPracticeController } from "./controllers/practiceController";

async function bootstrap(): Promise<void> {
  const root = document.getElementById("app");
  if (!root) return;
  root.innerHTML = appTemplate();

  // Configure MathLive offline fonts & Android IME conflict guard.
  MathfieldElement.fontsDirectory = "/mathlive-fonts";
  MathfieldElement.soundsDirectory = null;
  const mf = document.getElementById("math-input") as MathfieldElement | null;
  if (mf) {
    mf.setAttribute("inputmode", "none");
    mf.mathVirtualKeyboardPolicy = "manual";
  }

  document.getElementById("btn-kbd")?.addEventListener("click", () => {
    if (!window.mathVirtualKeyboard) return;
    if (window.mathVirtualKeyboard.visible) {
      window.mathVirtualKeyboard.hide();
    } else {
      mf?.focus();
      window.mathVirtualKeyboard.show();
    }
  });

  const ctx = createAppContext(root);
  ctx.actions.applyHintSetting();

  mountBoardController(ctx);
  mountGraphController(ctx);
  mountChromeAndSettingsController(ctx);
  mountKeypadAndToolsController(ctx);
  mountCardEditorsAndMergeController(ctx);
  mountCardContextMenuController(ctx);
  mountStepsAndBranchesController(ctx);
  mountWidgetsAndSheetsController(ctx);
  mountPracticeController(ctx);

  await ctx.actions.hydrateInitialWorkspace();

  if (localStorage.getItem(WELCOME_DISMISSED_KEY) !== "1") {
    ctx.actions.openAboutModal(true);
  }
}

bootstrap().catch((err) => {
  console.error("Mathra bootstrap failed:", err);
});
