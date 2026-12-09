// Pengarah utama untuk seluruh visualisasi metode hitung dan jenjang SD sampai Kuliah.
import { esc } from "./shared";
import type { HumanVisualTraceView } from "./humanTypes";
import { renderHumanMethodVisual } from "./humanMethods";
import { renderElementaryVisual } from "./schoolElementary";
import { renderJuniorHighVisual } from "./schoolJuniorHigh";
import { renderSeniorHighVisual } from "./schoolSeniorHigh";

export type { HumanVisualTraceView } from "./humanTypes";

export function renderHumanVisualStage(
  visual: HumanVisualTraceView,
  renderKatex?: (latex: string) => string,
): string {
  const tex = (s: string) => (renderKatex ? renderKatex(s) : `<code>${esc(s)}</code>`);

  switch (visual.kind) {
    case "horner":
    case "pascal":
    case "abs_distance":
    case "sequence_gauss":
    case "truth_table":
      return renderHumanMethodVisual(visual, tex);
    case "ratio_scale":
    case "clock_angle":
    case "lattice_mul":
    case "pie_chart":
      return renderElementaryVisual(visual, tex);
    case "venn_diagram":
    case "geo_transform":
    case "circle_similarity":
      return renderJuniorHighVisual(visual, tex);
    case "linear_prog":
    case "func_comp_inv":
    case "complex_argand":
    case "prob_bayes_binom":
      return renderSeniorHighVisual(visual, tex);
  }
}
