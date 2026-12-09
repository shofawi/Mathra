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

export function renderKatexHtml(latex: string, interactive = false): string {
  try {
    return katex.renderToString(latex, {
      throwOnError: false,
      displayMode: false,
      ...(interactive
        ? {
            strict: "ignore" as const,
            trust: (ctx: { command: string }) => ctx.command === "\\htmlData",
          }
        : {}),
    });
  } catch {
    return latex;
  }
}
