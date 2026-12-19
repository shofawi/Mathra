// Modular card & visual-stage renderers for `buktikan(...)` (Identitas) and `piecewise(...)` (Fungsi Sebagian).
// Kept separate from boardController.ts and cardContextMenuController.ts to enforce strict < 1,500 LOC discipline.

import type { EvalDto } from "../bridge";
import type { PiecewiseGraphPayload, PiecewiseVisualTrace } from "../types/proofPiecewiseTypes";
import { formatCardFragmentLatex, splitTopLevelByChar } from "./composerModel";

export interface ParsedProofCard {
  lhs: string;
  rhs: string;
}

export interface ParsedPiecewiseBranchCard {
  expr: string;
  cond: string;
  graphExpr: string;
}

export interface ParsedPiecewiseCard {
  varName: string;
  fnName: string;
  branches: ParsedPiecewiseBranchCard[];
  evalAt: string | null;
}

export type ProofBadgeKind = "proven" | "disproven" | "numeric" | "pending";

export interface ProofBadgeInfo {
  kind: ProofBadgeKind;
  label: string;
}

export interface SpecialCardRenderResult {
  kind: "proof" | "piecewise";
  badge: string;
  bodyHtml: string;
  actionHtml: string;
}

function escapeAttr(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function stripOuterCall(raw: string, keyword: string): string | null {
  const trimmed = raw.trim();
  const re = new RegExp(`^${keyword}\\s*\\(([\\s\\S]+)\\)$`, "i");
  const m = re.exec(trimmed);
  if (!m) return null;
  const openIdx = trimmed.indexOf("(");
  let depth = 0;
  for (let i = openIdx; i < trimmed.length; i += 1) {
    const ch = trimmed[i];
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0 && i < trimmed.length - 1) return null;
    }
  }
  return depth === 0 ? m[1].trim() : null;
}

/**
 * Extracts `(lhs, rhs)` from canonical `buktikan(a, b)` or plain alias `Buktikan a = b`.
 */
export function parseProofForCard(rawExpr: string): ParsedProofCard | null {
  const trimmed = rawExpr.trim();
  if (!trimmed) return null;

  const callInner = stripOuterCall(trimmed, "buktikan") ?? stripOuterCall(trimmed, "prove");
  if (callInner !== null) {
    const byComma = splitTopLevelByChar(callInner, ",").filter(Boolean);
    if (byComma.length === 2) {
      return { lhs: byComma[0], rhs: byComma[1] };
    }
    const byEq = splitTopLevelByChar(callInner, "=").filter(Boolean);
    if (byEq.length === 2) {
      return { lhs: byEq[0], rhs: byEq[1] };
    }
    return null;
  }

  const plainMatch = /^(?:buktikan|prove)\s*:?\s+([\s\S]+)$/i.exec(trimmed);
  if (plainMatch) {
    const byEq = splitTopLevelByChar(plainMatch[1].trim(), "=").filter(Boolean);
    if (byEq.length === 2) {
      return { lhs: byEq[0], rhs: byEq[1] };
    }
  }
  return null;
}

/**
 * Classifies backend proof status into high-contrast WCAG badge states.
 */
export function classifyProofEvalBadge(ev?: EvalDto): ProofBadgeInfo {
  const disp = (ev?.display ?? "").toLowerCase();
  const tex = (ev?.latex ?? "").toLowerCase();
  if (disp.includes("terbantahkan") || tex.includes("terbantahkan")) {
    return { kind: "disproven", label: "Terbantahkan" };
  }
  if (disp.includes("terbukti") || tex.includes("terbukti")) {
    return { kind: "proven", label: "Terbukti" };
  }
  if (disp.includes("cocok") || tex.includes("cocok")) {
    return { kind: "numeric", label: "Cocok Numerik" };
  }
  return { kind: "pending", label: "Uji Identitas" };
}

/**
 * Extracts structured branches from `piecewise(e1 | c1 ; e2 | c2[, x = val])` or
 * `jika(f(x) = piecewise(...), f(val))`.
 */
export function parsePiecewiseForCard(rawExpr: string): ParsedPiecewiseCard | null {
  const trimmed = rawExpr.trim();
  if (!trimmed || !/piecewise/i.test(trimmed)) return null;

  let pwInner: string | null = null;
  let evalAt: string | null = null;
  let fnName = "f";

  const directInner = stripOuterCall(trimmed, "piecewise");
  if (directInner !== null) {
    const commaParts = splitTopLevelByChar(directInner, ",");
    pwInner = commaParts[0]?.trim() ?? "";
    if (commaParts.length === 2 && commaParts[1].trim()) {
      evalAt = commaParts[1].trim();
    }
  } else {
    const jikaInner = stripOuterCall(trimmed, "jika");
    if (jikaInner !== null) {
      const commaParts = splitTopLevelByChar(jikaInner, ",");
      if (commaParts.length === 2) {
        const defPart = commaParts[0].trim();
        evalAt = commaParts[1].trim() || null;
        const eqIdx = defPart.indexOf("=");
        let rhs = defPart;
        if (eqIdx > 0) {
          const lhs = defPart.slice(0, eqIdx).trim();
          const fnMatch = /^([a-zA-Z])\s*\(/.exec(lhs);
          if (fnMatch) fnName = fnMatch[1];
          rhs = defPart.slice(eqIdx + 1).trim();
        }
        pwInner = stripOuterCall(rhs, "piecewise");
      }
    }
  }

  if (!pwInner) return null;
  const segs = splitTopLevelByChar(pwInner, ";").filter(Boolean);
  if (segs.length < 2) return null;

  const branches: ParsedPiecewiseBranchCard[] = [];
  let varName = "x";
  for (const seg of segs) {
    const pair = splitTopLevelByChar(seg, "|");
    if (pair.length !== 2 || !pair[0].trim() || !pair[1].trim()) return null;
    const expr = pair[0].trim();
    const cond = pair[1].trim();
    if (!/^(?:lainnya|else|otherwise)$/i.test(cond)) {
      const vMatch = /\b([a-zA-Z])\b/.exec(cond);
      if (vMatch && vMatch[1] !== "e") varName = vMatch[1];
    }
    const graphExpr = /^(?:lainnya|else|otherwise)$/i.test(cond) ? expr : `${expr} | ${cond}`;
    branches.push({ expr, cond, graphExpr });
  }

  return { varName, fnName, branches, evalAt };
}

function formatCondForCasesLatex(cond: string): string {
  const t = cond.trim();
  if (/^(?:lainnya|else|otherwise|selainnya)$/i.test(t)) {
    return "\\text{lainnya}";
  }
  return formatCardFragmentLatex(t);
}

/**
 * Formats a parsed piecewise function as a crisp `\begin{cases}...\end{cases}` KaTeX string.
 */
export function buildPiecewiseCasesLatex(parsed: ParsedPiecewiseCard): string {
  const rows = parsed.branches.map(
    (b) => `${formatCardFragmentLatex(b.expr)} & \\text{jika } ${formatCondForCasesLatex(b.cond)}`,
  );
  const base = `${parsed.fnName}(${parsed.varName}) = \\begin{cases} ${rows.join(" \\\\ ")} \\end{cases}`;
  if (parsed.evalAt) {
    return `${base},\\; ${formatCardFragmentLatex(parsed.evalAt)}`;
  }
  return base;
}

/**
 * Renders specialized human-readable card body HTML for `buktikan(...)` and `piecewise(...)` cards.
 * Returns `null` for ordinary expressions so the caller keeps default rendering untouched.
 */
export function renderSpecialBoardCardBody(
  rawExpr: string,
  ev: EvalDto | undefined,
  renderTex: (tex: string, interactive?: boolean) => string,
): SpecialCardRenderResult | null {
  const proof = parseProofForCard(rawExpr);
  if (proof) {
    const status = classifyProofEvalBadge(ev);
    const tex =
      ev?.expr_latex?.trim() ||
      `${formatCardFragmentLatex(proof.lhs)} = ${formatCardFragmentLatex(proof.rhs)}`;
    const bodyHtml = `
      <div class="proof-card-block">
        <div class="proof-card-head-row">
          <span class="proof-card-tag">Buktikan</span>
          <span class="proof-status-pill is-${status.kind}">${escapeAttr(status.label)}</span>
        </div>
        <div class="proof-card-formula">${renderTex(tex, false)}</div>
      </div>
    `;
    return {
      kind: "proof",
      badge: "buktikan",
      bodyHtml,
      actionHtml: "",
    };
  }

  const pw = parsePiecewiseForCard(rawExpr);
  if (pw) {
    const casesTex = ev?.expr_latex?.trim() || buildPiecewiseCasesLatex(pw);
    const bodyHtml = `
      <div class="piecewise-card-block">
        <div class="piecewise-card-head-row">
          <span class="piecewise-card-tag">Fungsi Sebagian</span>
          <span class="piecewise-branch-count">${pw.branches.length} cabang</span>
        </div>
        <div class="piecewise-card-cases">${renderTex(casesTex, false)}</div>
      </div>
    `;
    const actionHtml = `
      <div class="piecewise-card-actions">
        <button
          class="btn-subtle piecewise-graph-jump-btn"
          type="button"
          data-piecewise-graph-open="1"
          data-piecewise-expr="${escapeAttr(rawExpr)}"
          title="Buka cabang fungsi sebagian beserta titik penuh dan kosong di Studio Grafik 2D"
        >Lihat di Grafik ↗</button>
      </div>
    `;
    return {
      kind: "piecewise",
      badge: "piecewise",
      bodyHtml,
      actionHtml,
    };
  }

  return null;
}

/**
 * Renders the visual stage inside a step card for `MethodStepsOutput::PiecewiseVisual`.
 */
export function renderPiecewiseVisualStage(
  visual: PiecewiseVisualTrace,
  rawExpr: string,
  renderTex: (tex: string) => string,
): string {
  const payload: PiecewiseGraphPayload = {
    varName: visual.var || "x",
    branches: visual.branches.map((b) => ({
      expr: b.expr_raw,
      cond: b.cond_raw,
      graphExpr: b.graph_expr,
    })),
    markers: visual.markers.map((m) => ({
      x: m.x,
      y: m.y,
      closed: m.closed,
      label: m.label,
    })),
    summaryText:
      visual.continuities.length > 0
        ? visual.continuities
            .map((c) => `${c.status_label} di ${visual.var} = ${c.x_latex}`)
            .join(" · ")
        : `${visual.branches.length} cabang fungsi sebagian`,
  };

  const payloadAttr = escapeAttr(JSON.stringify(payload));
  const warningsHtml =
    visual.domain_warnings.length > 0
      ? `<div class="piecewise-warnings">${visual.domain_warnings
          .map((w) => `<div class="piecewise-warning-item">${escapeAttr(w)}</div>`)
          .join("")}</div>`
      : "";

  const contRows = visual.continuities
    .map((c) => {
      const pillClass =
        c.kind === "continuous"
          ? "is-cont"
          : c.kind === "jump_discontinuity"
            ? "is-jump"
            : "is-hole";
      return `
        <tr>
          <td>${renderTex(`${visual.var} = ${c.x_latex}`)}</td>
          <td>${renderTex(c.left_limit_latex)}</td>
          <td>${renderTex(c.right_limit_latex)}</td>
          <td>${renderTex(c.value_latex)}</td>
          <td><span class="piecewise-cont-pill ${pillClass}">${escapeAttr(c.status_label)}</span></td>
        </tr>
      `;
    })
    .join("");

  const contTableHtml =
    visual.continuities.length > 0
      ? `
        <div class="piecewise-table-wrap">
          <table class="piecewise-cont-table">
            <thead>
              <tr>
                <th>Batas</th>
                <th>Limit kiri</th>
                <th>Limit kanan</th>
                <th>Nilai f(c)</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>${contRows}</tbody>
          </table>
        </div>
      `
      : "";

  return `
    <div class="piecewise-stage">
      <div class="piecewise-stage-cases">${renderTex(visual.cases_latex)}</div>
      ${warningsHtml}
      ${contTableHtml}
      <div class="piecewise-stage-foot">
        <span class="piecewise-marker-legend">● batas termasuk · ○ batas terbuka</span>
        <button
          class="btn-subtle piecewise-graph-jump-btn"
          type="button"
          data-piecewise-graph-open="1"
          data-piecewise-expr="${escapeAttr(rawExpr)}"
          data-piecewise-payload="${payloadAttr}"
        >Lihat di Grafik ↗</button>
      </div>
    </div>
  `;
}

function evalSimpleJsBranch(expr: string, x: number): number | null {
  const cleaned = expr
    .trim()
    .replace(/\^/g, "**")
    .replace(/(\d)([a-zA-Z(])/g, "$1*$2")
    .replace(/([a-zA-Z)])(\()/g, "$1*$2");
  if (!/^[0-9xX+\-*/().\s*]+$/.test(cleaned)) return null;
  try {
    const fn = new Function("x", `"use strict"; return (${cleaned.replace(/X/g, "x")});`) as (
      v: number,
    ) => number;
    const y = fn(x);
    return Number.isFinite(y) ? y : null;
  } catch {
    return null;
  }
}

/**
 * Local JS fallback payload builder for browser preview / non-Tauri environments so
 * `Lihat di Grafik ↗` always renders filled (`●`) and hollow (`○`) markers accurately.
 */
export function buildFallbackPiecewiseGraphPayload(rawExpr: string): PiecewiseGraphPayload | null {
  const parsed = parsePiecewiseForCard(rawExpr);
  if (!parsed) return null;

  const markers: { x: number; y: number; closed: boolean; label: string }[] = [];
  const pushMarker = (x: number, y: number, closed: boolean) => {
    const hit = markers.find((m) => Math.abs(m.x - x) < 1e-9 && Math.abs(m.y - y) < 1e-9);
    if (hit) {
      if (closed) hit.closed = true;
      return;
    }
    const fmt = (n: number) => (Number.isInteger(n) ? String(n) : Number(n.toFixed(2)).toString());
    markers.push({ x, y, closed, label: `(${fmt(x)}, ${fmt(y)})` });
  };

  for (const b of parsed.branches) {
    const c = b.cond.replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/≠/g, "!=").trim();
    const single = /^[a-zA-Z]\s*(<=|>=|<|>|!=|=)\s*(-?\d+(?:\.\d+)?)$/.exec(c);
    if (single) {
      const op = single[1];
      const val = Number(single[2]);
      const y = evalSimpleJsBranch(b.expr, val);
      if (y !== null) {
        const closed = op === "<=" || op === ">=" || op === "=";
        pushMarker(val, y, closed);
      }
      continue;
    }
    const compound =
      /^(-?\d+(?:\.\d+)?)\s*(<=|<)\s*[a-zA-Z]\s*(<=|<)\s*(-?\d+(?:\.\d+)?)$/.exec(c);
    if (compound) {
      const lo = Number(compound[1]);
      const loInc = compound[2] === "<=";
      const hiInc = compound[3] === "<=";
      const hi = Number(compound[4]);
      const yLo = evalSimpleJsBranch(b.expr, lo);
      const yHi = evalSimpleJsBranch(b.expr, hi);
      if (yLo !== null) pushMarker(lo, yLo, loInc);
      if (yHi !== null) pushMarker(hi, yHi, hiInc);
    }
  }

  return {
    varName: parsed.varName,
    branches: parsed.branches,
    markers,
    summaryText: `Fungsi sebagian (${parsed.branches.length} cabang · ● termasuk, ○ terbuka)`,
  };
}
