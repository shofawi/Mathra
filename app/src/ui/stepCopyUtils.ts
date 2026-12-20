import { copyTextToClipboard } from "../io/clipboardAndExport";

export interface StepCopyInput {
  description?: string;
  left_latex: string;
  right_latex: string;
}

export type StepCopyMode = "readable" | "latex";

const COPY_ICON_SVG =
  '<svg class="step-copy-svg" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<rect x="5.5" y="5.5" width="8" height="8" rx="1.6" stroke="currentColor" stroke-width="1.4"/>' +
  '<path d="M10.5 5.5V3.9A1.4 1.4 0 0 0 9.1 2.5H3.9A1.4 1.4 0 0 0 2.5 3.9v5.2a1.4 1.4 0 0 0 1.4 1.4h1.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' +
  "</svg>";

const CHECK_ICON_SVG =
  '<svg class="step-copy-svg" width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
  '<path d="M3.2 8.4L6.4 11.6L12.8 4.8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>' +
  "</svg>";

const NON_FORMULA_LABEL_RE =
  /^\\text\{\s*(?:hasil(?:\s+akhir)?|pendekatan|jawaban|nilai|solusi|total|pembulatan|kesimpulan|catatan|cabang(?:\s+sah)?)\s*:?\s*\}$/i;

const READABLE_LABEL_PREFIX_RE =
  /^(?:hasil(?:\s+akhir)?|pendekatan|jawaban|nilai|solusi|total|pembulatan|kesimpulan|cabang(?:\s+sah)?)\s*(?:=|:)\s*/i;

export function stepCopyIconSvgHtml(): string {
  return COPY_ICON_SVG;
}

/** Extracts a balanced `{...}` group starting at `startIdx`, returning inner text and next index. */
function readBracedGroup(src: string, startIdx: number): { inner: string; nextIdx: number } | null {
  let i = startIdx;
  while (i < src.length && src[i] === " ") i += 1;
  if (src[i] !== "{") return null;
  let depth = 0;
  for (let j = i; j < src.length; j += 1) {
    if (src[j] === "\\" && j + 1 < src.length) {
      j += 1;
      continue;
    }
    if (src[j] === "{") depth += 1;
    else if (src[j] === "}") {
      depth -= 1;
      if (depth === 0) {
        return { inner: src.slice(i + 1, j), nextIdx: j + 1 };
      }
    }
  }
  return null;
}

function isSimpleAtom(text: string): boolean {
  return /^[A-Za-z0-9.]+$/.test(text.trim());
}

/** Converts `\frac{a}{b}`, `\sqrt{a}`, and font/text wrappers into clean parse-ready notation. */
function expandBalancedMacros(input: string, parseFriendly: boolean): string {
  let out = input;
  for (let pass = 0; pass < 4; pass += 1) {
    let changed = false;
    let res = "";
    let i = 0;
    while (i < out.length) {
      if (out.startsWith("\\frac", i)) {
        const g1 = readBracedGroup(out, i + 5);
        const g2 = g1 ? readBracedGroup(out, g1.nextIdx) : null;
        if (g1 && g2) {
          const num = g1.inner.trim();
          const den = g2.inner.trim();
          const numFmt = isSimpleAtom(num) ? num : `(${num})`;
          const denFmt = isSimpleAtom(den) ? den : `(${den})`;
          res += `${numFmt}/${denFmt}`;
          i = g2.nextIdx;
          changed = true;
          continue;
        }
      }
      if (out.startsWith("\\sqrt", i)) {
        const g1 = readBracedGroup(out, i + 5);
        if (g1) {
          res += parseFriendly ? `sqrt(${g1.inner.trim()})` : `√(${g1.inner.trim()})`;
          i = g1.nextIdx;
          changed = true;
          continue;
        }
      }
      let unwrapped = false;
      for (const cmd of ["\\text", "\\operatorname", "\\mathrm", "\\mathbf", "\\mathit"]) {
        if (out.startsWith(cmd, i)) {
          const g = readBracedGroup(out, i + cmd.length);
          if (g) {
            res += g.inner;
            i = g.nextIdx;
            changed = true;
            unwrapped = true;
            break;
          }
        }
      }
      if (unwrapped) continue;
      res += out[i];
      i += 1;
    }
    out = res;
    if (!changed) break;
  }
  return out;
}

/**
 * Converts a LaTeX math expression into clean, parse-ready math text (for single-step copy)
 * or readable prose-friendly math text (when `parseFriendly = false`).
 */
export function latexToReadableStepText(raw: string, parseFriendly = true): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";

  let s = expandBalancedMacros(trimmed, parseFriendly);
  s = s
    .replace(/\\left\s*([()[\]|.])/g, (_m, ch: string) => (ch === "." ? "" : ch))
    .replace(/\\right\s*([()[\]|.])/g, (_m, ch: string) => (ch === "." ? "" : ch))
    .replace(/\\(?:left|right|displaystyle|textstyle|scriptstyle)\b/g, "")
    .replace(/\\(?:quad|qquad|;|,|:|!)/g, " ")
    .replace(/\\cdot/g, parseFriendly ? " * " : " · ")
    .replace(/\\times/g, parseFriendly ? " * " : " × ")
    .replace(/\\div/g, parseFriendly ? " / " : " ÷ ")
    .replace(/\\pm/g, " ± ")
    .replace(/\\approx/g, parseFriendly ? " = " : " ≈ ")
    .replace(/\\neq/g, " ≠ ")
    .replace(/\\(?:leq|le)\b/g, parseFriendly ? " <= " : " ≤ ")
    .replace(/\\(?:geq|ge)\b/g, parseFriendly ? " >= " : " ≥ ")
    .replace(/\\implies/g, " ⇒ ")
    .replace(/\\(?:rightarrow|to)\b/g, " → ")
    .replace(/\\infty/g, parseFriendly ? "inf" : "∞")
    .replace(/\\pi\b/g, parseFriendly ? "pi" : "π")
    .replace(/\\theta\b/g, parseFriendly ? "theta" : "θ")
    .replace(/\\emptyset/g, "∅")
    .replace(/\\int\b/g, "∫")
    .replace(/\\lim\b/g, "lim")
    .replace(/\\(?:sin|cos|tan|cot|sec|csc|ln|log|det|deg|exp)\b/g, (m) => m.slice(1))
    .replace(/\^\{([^{}]+)\}/g, (_m, inner: string) =>
      isSimpleAtom(inner) ? `^${inner.trim()}` : `^(${inner.trim()})`,
    )
    .replace(/_\{([^{}]+)\}/g, "_$1")
    .replace(/[{}]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return s;
}

/** Strips non-formula prose label prefixes (`\text{Hasil} = 40` -> `40`) for clean board pasting. */
function stripNonFormulaLabelPrefix(raw: string): string {
  const s = raw.trim();
  const stripped = s.replace(READABLE_LABEL_PREFIX_RE, "").trim();
  return stripped || s;
}

/** Converts inline `$...$` fragments inside a step description into readable text (used for Copy All). */
function cleanDescriptionReadable(desc: string | undefined): string {
  if (!desc) return "";
  const cleaned = desc.replace(/\$([^$]+)\$/g, (_, inner: string) =>
    latexToReadableStepText(inner, false),
  );
  return cleaned.replace(/\s+/g, " ").trim();
}

/**
 * Combines `left_latex` and `right_latex` without duplicating identical sides,
 * stripping non-formula prose labels like `\text{Hasil}` or `\text{Pendekatan}`.
 */
export function buildStepEquationLatex(
  step: Pick<StepCopyInput, "left_latex" | "right_latex">,
): string {
  const left = (step.left_latex ?? "").trim();
  const right = (step.right_latex ?? "").trim();
  if (!left) return right;
  if (!right || left === right) {
    // Strip `\text{Hasil} = ...` when embedded in a single-side string
    const eqIdx = left.indexOf("=");
    if (eqIdx > 0 && NON_FORMULA_LABEL_RE.test(left.slice(0, eqIdx).trim())) {
      return left.slice(eqIdx + 1).trim();
    }
    return left;
  }
  if (NON_FORMULA_LABEL_RE.test(left)) {
    return right;
  }
  return `${left} = ${right}`;
}

/**
 * Formats a single step as PURE formula only (never includes `description`),
 * either parse-ready text (`readable`) or raw LaTeX (`latex`).
 */
export function formatSingleStepForCopy(
  step: StepCopyInput,
  mode: StepCopyMode = "readable",
): string {
  const eqLatex = buildStepEquationLatex(step);
  if (mode === "latex") {
    return eqLatex;
  }
  const readable = latexToReadableStepText(eqLatex, true);
  return stripNonFormulaLabelPrefix(readable);
}

/** Formats an entire step list as numbered readable steps with descriptions for notes/documents. */
export function formatAllStepsForCopy(
  methodTitle: string,
  steps: ReadonlyArray<StepCopyInput>,
): string {
  const title = cleanDescriptionReadable(methodTitle);
  const lines: string[] = [];
  if (title) lines.push(title);
  let num = 1;
  for (const st of steps) {
    const desc = cleanDescriptionReadable(st.description);
    const eqReadable = stripNonFormulaLabelPrefix(
      latexToReadableStepText(buildStepEquationLatex(st), false),
    );
    const formatted = desc && eqReadable ? `${desc}: ${eqReadable}` : desc || eqReadable;
    if (!formatted) continue;
    lines.push(`${num}. ${formatted}`);
    num += 1;
  }
  return lines.join("\n");
}

const wiredCopyContainers = new WeakSet<HTMLElement>();

function flashCopiedButton(btn: HTMLButtonElement, isCopyAll: boolean): void {
  const prevTimer = Number(btn.dataset.copyTimer ?? "0");
  if (prevTimer) window.clearTimeout(prevTimer);

  btn.classList.add("is-copied");
  btn.dataset.copied = "1";
  if (isCopyAll) {
    if (!btn.dataset.origLabel) {
      btn.dataset.origLabel = btn.textContent || "Salin";
    }
    btn.textContent = "✓ Tersalin";
  } else {
    btn.innerHTML = CHECK_ICON_SVG;
  }

  const timer = window.setTimeout(() => {
    btn.classList.remove("is-copied");
    delete btn.dataset.copied;
    delete btn.dataset.copyTimer;
    if (isCopyAll) {
      btn.textContent = btn.dataset.origLabel || "Salin";
    } else {
      btn.innerHTML = COPY_ICON_SVG;
    }
  }, 1200);
  btn.dataset.copyTimer = String(timer);
}

/** Wires delegated per-step copy (`[data-step-item-copy]`) and copy-all (`[data-sp-copy-all]`) handlers. */
export function mountStepCopyHandlers(
  container: HTMLElement,
  getMethodTitle: () => string,
  getFallbackAllText: () => string,
): void {
  if (wiredCopyContainers.has(container)) return;
  wiredCopyContainers.add(container);

  container.addEventListener("pointerdown", (e) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest?.("[data-step-item-copy], [data-sp-copy-all]")) {
      e.stopPropagation();
    }
  });

  container.addEventListener("click", (e) => {
    const target = e.target as HTMLElement | null;
    const itemBtn = target?.closest?.<HTMLButtonElement>("[data-step-item-copy]");
    if (itemBtn) {
      e.stopPropagation();
      e.preventDefault();
      const stepNum = itemBtn.dataset.stepNum || "";
      const mode: StepCopyMode = (e as MouseEvent).shiftKey ? "latex" : "readable";
      const text = formatSingleStepForCopy(
        {
          description: itemBtn.dataset.stepDesc || "",
          left_latex: itemBtn.dataset.stepLeft || "",
          right_latex: itemBtn.dataset.stepRight || "",
        },
        mode,
      );
      if (!text) return;
      const toast =
        mode === "latex"
          ? stepNum
            ? `LaTeX langkah ${stepNum} disalin`
            : "LaTeX langkah disalin"
          : stepNum
            ? `Rumus langkah ${stepNum} disalin`
            : "Rumus langkah disalin";
      void copyTextToClipboard(text, toast);
      flashCopiedButton(itemBtn, false);
      return;
    }

    const allBtn = target?.closest?.<HTMLButtonElement>("[data-sp-copy-all]");
    if (allBtn) {
      e.stopPropagation();
      e.preventDefault();
      const rowBtns = Array.from(
        container.querySelectorAll<HTMLButtonElement>("[data-step-item-copy]"),
      );
      const formattedFromRows =
        rowBtns.length > 0
          ? formatAllStepsForCopy(
              getMethodTitle(),
              rowBtns.map((b) => ({
                description: b.dataset.stepDesc || "",
                left_latex: b.dataset.stepLeft || "",
                right_latex: b.dataset.stepRight || "",
              })),
            )
          : "";
      const text = formattedFromRows.trim() || getFallbackAllText().trim();
      if (!text) return;
      void copyTextToClipboard(text, "Semua langkah disalin");
      flashCopiedButton(allBtn, true);
    }
  });
}
