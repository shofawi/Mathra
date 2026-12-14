// Helper DOM, notifikasi singkat, status kartu, dan render KaTeX.
import katex from "katex";
import type { EvalDto, MathBlock } from "../bridge";

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let toastTimer: number | null = null;
export function showToast(msg: string): void {
  document.querySelector(".toast-chip")?.remove();
  if (toastTimer !== null) clearTimeout(toastTimer);
  const el = document.createElement("div");
  el.className = "toast-chip";
  el.textContent = msg;
  document.body.appendChild(el);
  toastTimer = window.setTimeout(() => {
    el.remove();
    toastTimer = null;
  }, 1900);
}

export function renderCardStatusFoot(block: MathBlock, ev?: EvalDto): string {
  if (block.is_answer) {
    const pill =
      ev && !ev.exact
        ? '<span class="status-pill ready-decimal">Jawaban desimal</span>'
        : '<span class="status-pill ready-exact">Jawaban eksak</span>';
    const showApprox =
      ev?.ok &&
      ev.approx_f64 !== null &&
      Number.isFinite(ev.approx_f64) &&
      (block.expression.includes("sqrt") ||
        block.expression.includes("/") ||
        block.expression.includes("\\frac"));
    const approxHtml = showApprox
      ? `<span class="foot-hint">≈ ${Number(ev!.approx_f64!.toFixed(4))}</span>`
      : "";
    return `${pill}${approxHtml}`;
  }

  if (!ev) return "";
  switch (ev.status) {
    case "ready_exact":
      return '<span class="status-pill ready-exact">Eksak</span><span class="foot-hint">ketuk ⋮</span>';
    case "ready_decimal":
      return '<span class="status-pill ready-decimal">Desimal</span><span class="foot-hint">ketuk ⋮</span>';
    case "multi_var":
      return '<span class="status-pill ready-decimal">2+ variabel</span><span class="foot-hint">seret ke pers. lain</span>';
    case "function_x":
      return '<span class="status-pill ready-decimal">Fungsi f(x)</span><span class="foot-hint">turunan / grafik</span>';
    case "note":
      return "";
    case "incomplete":
      return '<span class="status-pill incomplete">Isi kotak □</span><span class="foot-hint">klik 2×</span>';
    case "error": {
      const msg = escapeHtml(ev.error ?? "Rumus belum tepat");
      return `<span class="status-pill invalid">Perlu dicek</span><span class="error-text" title="${msg}">${msg}</span>`;
    }
  }
}

export function renderKatexHtml(
  latex: string,
  interactive = false,
  displayMode = false,
): string {
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      displayMode,
      ...(interactive
        ? {
            strict: "ignore" as const,
            trust: (ctx: { command: string }) => ctx.command === "\\htmlData",
          }
        : {}),
    });
  } catch {
    return escapeHtml(latex);
  }
}

/**
 * Renders main step/stage expressions in textbook `\displaystyle` sizing (full-size fractions,
 * integral limits, and exponents) while keeping left-aligned flow inside flex/scroll boxes.
 */
export function renderStepMathHtml(latex: string): string {
  const trimmed = latex.trim();
  if (!trimmed) return "";
  const tex = trimmed.startsWith("\\displaystyle") ? trimmed : `\\displaystyle ${trimmed}`;
  return renderKatexHtml(tex, false, false);
}

/**
 * Renders plain text containing optional inline LaTeX spans delimited by `$...$`.
 * Plain text segments are HTML-escaped, unmatched single `$` or empty `$$` stay literal,
 * and escaped `\$` renders as a plain `$`.
 */
export function renderInlineMathText(
  text: string,
  renderMath: (latex: string) => string = (latex) => renderKatexHtml(latex, false),
): string {
  if (!text) return "";
  if (!text.includes("$")) return escapeHtml(text);

  let out = "";
  let i = 0;
  let plainStart = 0;
  const len = text.length;

  while (i < len) {
    if (text[i] === "\\" && i + 1 < len && text[i + 1] === "$") {
      if (i > plainStart) out += escapeHtml(text.slice(plainStart, i));
      out += "$";
      i += 2;
      plainStart = i;
      continue;
    }

    if (text[i] === "$") {
      let j = i + 1;
      let closeIdx = -1;
      while (j < len) {
        if (text[j] === "\n") break;
        if (text[j] === "\\" && j + 1 < len && text[j + 1] === "$") {
          j += 2;
          continue;
        }
        if (text[j] === "$") {
          closeIdx = j;
          break;
        }
        j += 1;
      }

      if (closeIdx > i + 1) {
        const inner = text.slice(i + 1, closeIdx);
        if (inner.trim().length > 0) {
          if (i > plainStart) out += escapeHtml(text.slice(plainStart, i));
          out += `<span class="inline-math">${renderMath(inner)}</span>`;
          i = closeIdx + 1;
          plainStart = i;
          continue;
        }
      }
    }

    i += 1;
  }

  if (plainStart < len) {
    out += escapeHtml(text.slice(plainStart));
  }
  return out;
}

/**
 * Renders multi-line sticky note text (`DATA SLATE`) with safe LaTeX support:
 * - Display math: `$$...$$` and `\[...\]` (`displayMode: true`, internal thin horizontal scroll)
 * - Inline math: `$...$` and `\(...\)` (`displayMode: false`)
 * - Preserves prose newlines/spaces, HTML-escapes all non-math text, keeps unmatched `$` and `\$`
 *   literal, and falls back to escaped text if KaTeX throws on a fragment.
 */
export function renderNoteMathHtml(
  raw: string,
  renderMath: (latex: string, displayMode: boolean) => string = (latex, displayMode) =>
    renderKatexHtml(latex, false, displayMode),
): string {
  if (!raw) return "";
  if (!raw.includes("$") && !raw.includes("\\(") && !raw.includes("\\[")) {
    return escapeHtml(raw);
  }

  const safeRender = (latex: string, displayMode: boolean): string => {
    try {
      return renderMath(latex, displayMode);
    } catch {
      return escapeHtml(latex);
    }
  };

  const findClosing = (from: number, closeToken: string, allowNewline: boolean): number => {
    let j = from;
    const n = raw.length;
    while (j < n) {
      if (!allowNewline && raw[j] === "\n") return -1;
      if (raw[j] === "\\" && j + 1 < n) {
        if (closeToken.startsWith("\\") && raw.startsWith(closeToken, j)) {
          return j;
        }
        j += 2;
        continue;
      }
      if (raw.startsWith(closeToken, j)) {
        return j;
      }
      j += 1;
    }
    return -1;
  };

  let out = "";
  let i = 0;
  let plainStart = 0;
  const len = raw.length;

  const flushPlain = (endIdx: number, trimTrailingNewline = false) => {
    if (endIdx <= plainStart) return;
    let chunk = raw.slice(plainStart, endIdx);
    if (trimTrailingNewline) {
      chunk = chunk.replace(/\r?\n$/, "");
    }
    if (chunk.length > 0) {
      out += escapeHtml(chunk);
    }
  };

  while (i < len) {
    // Escaped `\$` renders as literal `$`
    if (raw[i] === "\\" && i + 1 < len && raw[i + 1] === "$") {
      flushPlain(i);
      out += "$";
      i += 2;
      plainStart = i;
      continue;
    }

    // Display math: `$$...$$`
    if (raw[i] === "$" && i + 1 < len && raw[i + 1] === "$") {
      const closeIdx = findClosing(i + 2, "$$", true);
      if (closeIdx > i + 2) {
        const inner = raw.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain(i, true);
          out += `<div class="note-math-display">${safeRender(inner.trim(), true)}</div>`;
          i = closeIdx + 2;
          if (raw[i] === "\r" && raw[i + 1] === "\n") i += 2;
          else if (raw[i] === "\n") i += 1;
          plainStart = i;
          continue;
        }
      }
      i += 2;
      continue;
    }

    // Display math: `\[...\]`
    if (raw[i] === "\\" && i + 1 < len && raw[i + 1] === "[") {
      const closeIdx = findClosing(i + 2, "\\]", true);
      if (closeIdx > i + 2) {
        const inner = raw.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain(i, true);
          out += `<div class="note-math-display">${safeRender(inner.trim(), true)}</div>`;
          i = closeIdx + 2;
          if (raw[i] === "\r" && raw[i + 1] === "\n") i += 2;
          else if (raw[i] === "\n") i += 1;
          plainStart = i;
          continue;
        }
      }
      i += 2;
      continue;
    }

    // Inline math: `\(...\)`
    if (raw[i] === "\\" && i + 1 < len && raw[i + 1] === "(") {
      const closeIdx = findClosing(i + 2, "\\)", false);
      if (closeIdx > i + 2) {
        const inner = raw.slice(i + 2, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain(i);
          out += `<span class="inline-math">${safeRender(inner, false)}</span>`;
          i = closeIdx + 2;
          plainStart = i;
          continue;
        }
      }
      i += 2;
      continue;
    }

    // Inline math: `$...$` (same line only so currency like `$10` never spans across lines)
    if (raw[i] === "$") {
      const closeIdx = findClosing(i + 1, "$", false);
      if (closeIdx > i + 1) {
        const inner = raw.slice(i + 1, closeIdx);
        if (inner.trim().length > 0) {
          flushPlain(i);
          out += `<span class="inline-math">${safeRender(inner, false)}</span>`;
          i = closeIdx + 1;
          plainStart = i;
          continue;
        }
      }
    }

    i += 1;
  }

  flushPlain(len);
  return out;
}
