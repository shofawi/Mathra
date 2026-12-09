// Pintu pengarah utama untuk memasang 10 widget interaktif pada papan Mathra.
import { mountPlane2DWidget, mountSolid3DWidget, mountVector2DWidget } from "./geometryWidgets";
import type { BoardStatWidget, WidgetHost } from "./shared";
import {
  mountNormalWidget,
  mountPieWidget,
  mountRegressionWidget,
  mountSummaryWidget,
  mountTTestWidget,
} from "./statsWidgets";
import { mountRadixWidget, mountUnitsWidget } from "./toolWidgets";

export {
  WIDGET_TITLES,
  type BoardStatWidget,
  type StatWidgetKind,
  type WidgetHost,
} from "./shared";

export function mountBoardWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  switch (w.kind) {
    case "pie":
      mountPieWidget(bodyEl, w, host);
      break;
    case "summary":
      mountSummaryWidget(bodyEl, w, host);
      break;
    case "normal":
      mountNormalWidget(bodyEl, w, host);
      break;
    case "ttest":
      mountTTestWidget(bodyEl, w, host);
      break;
    case "solid3d":
      mountSolid3DWidget(bodyEl, w, host);
      break;
    case "units":
      mountUnitsWidget(bodyEl, w, host);
      break;
    case "vector2d":
      mountVector2DWidget(bodyEl, w, host);
      break;
    case "plane2d":
      mountPlane2DWidget(bodyEl, w, host);
      break;
    case "radix":
      mountRadixWidget(bodyEl, w, host);
      break;
    case "regression":
      mountRegressionWidget(bodyEl, w, host);
      break;
  }
}
