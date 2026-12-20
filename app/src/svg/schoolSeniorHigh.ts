// Renderer visual jenjang SMA dan Kuliah: program linear, komposisi/invers, Argand, Binomial, dan Bayes.
import { esc } from "./shared";
import type { HumanVisualTraceView } from "./humanTypes";

type SeniorHighTrace = Extract<
  HumanVisualTraceView,
  { kind: "linear_prog" | "func_comp_inv" | "complex_argand" | "prob_bayes_binom" }
>;

export function renderSeniorHighVisual(
  visual: SeniorHighTrace,
  tex: (latex: string) => string,
): string {
  if (visual.kind === "linear_prog") {
    const W = 340;
    const H = 248;
    const padL = 38;
    const padB = 32;
    const padT = 22;
    const padR = 26;
    const varX = visual.var_x || "x";
    const varY = visual.var_y || "y";
    const status = visual.status || "optimal";

    const allXs: number[] = [0];
    const allYs: number[] = [0];
    for (const c of visual.corners) {
      if (Number.isFinite(c.x_f64)) allXs.push(c.x_f64);
      if (Number.isFinite(c.y_f64)) allYs.push(c.y_f64);
    }
    for (const [px, py] of visual.polygon) {
      if (Number.isFinite(px)) allXs.push(px);
      if (Number.isFinite(py)) allYs.push(py);
    }
    if (allXs.length === 1 && allYs.length === 1) {
      for (const ln of visual.lines) {
        if (Math.abs(ln.a) > 1e-9) {
          const x0 = ln.c / ln.a;
          if (Number.isFinite(x0) && Math.abs(x0) < 1e4) allXs.push(x0);
        }
        if (Math.abs(ln.b) > 1e-9) {
          const y0 = ln.c / ln.b;
          if (Number.isFinite(y0) && Math.abs(y0) < 1e4) allYs.push(y0);
        }
      }
    }

    const rawMinX = Math.min(...allXs);
    const rawMaxX = Math.max(4, ...allXs);
    const rawMinY = Math.min(...allYs);
    const rawMaxY = Math.max(4, ...allYs);
    const spanX = Math.max(4, rawMaxX - rawMinX);
    const spanY = Math.max(4, rawMaxY - rawMinY);
    const minX = rawMinX < 0 ? rawMinX - spanX * 0.15 : 0;
    const maxX = rawMaxX + spanX * 0.18;
    const minY = rawMinY < 0 ? rawMinY - spanY * 0.15 : 0;
    const maxY = rawMaxY + spanY * 0.18;

    const mapX = (x: number) => padL + ((x - minX) / (maxX - minX)) * (W - padL - padR);
    const mapY = (y: number) => H - padB - ((y - minY) / (maxY - minY)) * (H - padT - padB);
    const axisXScreenY = Math.max(padT, Math.min(H - padB, mapY(0)));
    const axisYScreenX = Math.max(padL, Math.min(W - padR, mapX(0)));

    const clipLineToBox = (
      a: number,
      b: number,
      c: number,
    ): [[number, number], [number, number]] | null => {
      const pts: [number, number][] = [];
      const eps = 1e-9;
      if (Math.abs(b) > eps) {
        for (const x of [minX, maxX]) {
          const y = (c - a * x) / b;
          if (y >= minY - eps && y <= maxY + eps) pts.push([x, Math.max(minY, Math.min(maxY, y))]);
        }
      }
      if (Math.abs(a) > eps) {
        for (const y of [minY, maxY]) {
          const x = (c - b * y) / a;
          if (x >= minX - eps && x <= maxX + eps) pts.push([Math.max(minX, Math.min(maxX, x)), y]);
        }
      }
      const uniq: [number, number][] = [];
      for (const p of pts) {
        if (!uniq.some((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1e-4)) uniq.push(p);
      }
      return uniq.length >= 2 ? [uniq[0], uniq[1]] : null;
    };

    const polyPts = visual.polygon
      .map(([x, y]) => `${mapX(x).toFixed(1)},${mapY(y).toFixed(1)}`)
      .join(" ");

    let linesSvg = "";
    const lineCols = ["#0ea5e9", "#8b5cf6", "#f59e0b", "#ec4899", "#06b6d4", "#14b8a6"];
    visual.lines.forEach((ln, idx) => {
      // Skip pure axis bounds x=0 / y=0 since axes are already drawn
      if ((Math.abs(ln.b) < 1e-9 && Math.abs(ln.c) < 1e-9) || (Math.abs(ln.a) < 1e-9 && Math.abs(ln.c) < 1e-9)) {
        return;
      }
      const seg = clipLineToBox(ln.a, ln.b, ln.c);
      if (seg) {
        const col = lineCols[idx % lineCols.length];
        linesSvg += `<line x1="${mapX(seg[0][0]).toFixed(1)}" y1="${mapY(seg[0][1]).toFixed(1)}" x2="${mapX(seg[1][0]).toFixed(1)}" y2="${mapY(seg[1][1]).toFixed(1)}" stroke="${col}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
      }
    });

    // Optional Garis Selidik iso-profit line through optimal value
    let searchLineSvg = "";
    if (
      visual.search_line_mode &&
      typeof visual.obj_cx === "number" &&
      typeof visual.obj_cy === "number" &&
      typeof visual.opt_z_f64 === "number" &&
      (Math.abs(visual.obj_cx) > 1e-9 || Math.abs(visual.obj_cy) > 1e-9)
    ) {
      const kOpt = visual.opt_z_f64 - (visual.obj_c0 ?? 0);
      const seg = clipLineToBox(visual.obj_cx, visual.obj_cy, kOpt);
      if (seg) {
        searchLineSvg = `<line x1="${mapX(seg[0][0]).toFixed(1)}" y1="${mapY(seg[0][1]).toFixed(1)}" x2="${mapX(seg[1][0]).toFixed(1)}" y2="${mapY(seg[1][1]).toFixed(1)}" stroke="#f43f5e" stroke-width="2.2" stroke-dasharray="6 3"/>`;
      }
    }

    // Highlight optimal edge when multiple optimal corners exist
    let optEdgeSvg = "";
    const optCorners = visual.corners.filter((c) => c.is_optimal);
    if (status === "multiple_optimal" && optCorners.length >= 2) {
      const a = optCorners[0];
      const b = optCorners[optCorners.length - 1];
      optEdgeSvg = `<line x1="${mapX(a.x_f64).toFixed(1)}" y1="${mapY(a.y_f64).toFixed(1)}" x2="${mapX(b.x_f64).toFixed(1)}" y2="${mapY(b.y_f64).toFixed(1)}" stroke="#10b981" stroke-width="3.4" stroke-linecap="round"/>`;
    }

    const dotsSvg = visual.corners
      .map((c) => {
        const px = mapX(c.x_f64);
        const py = mapY(c.y_f64);
        const col = c.is_optimal ? "#10b981" : "#0ea5e9";
        const labelX = px + 7 > W - 64 ? px - 52 : px + 7;
        const labelY = py - 6 < padT + 8 ? py + 14 : py - 6;
        return `
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${c.is_optimal ? "6" : "4.2"}" fill="${col}" stroke="var(--paper)" stroke-width="1.5"/>
          <text x="${labelX.toFixed(1)}" y="${labelY.toFixed(1)}" font-size="10" font-weight="800" font-family="var(--font-mono)" fill="${col}">(${esc(c.x_str)},${esc(c.y_str)})</text>
        `;
      })
      .join("");

    const lpSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${padL}" y1="${axisXScreenY.toFixed(1)}" x2="${W - padR}" y2="${axisXScreenY.toFixed(1)}" stroke="var(--svg-axis)" stroke-width="1.5"/>
      <line x1="${axisYScreenX.toFixed(1)}" y1="${padT}" x2="${axisYScreenX.toFixed(1)}" y2="${H - padB}" stroke="var(--svg-axis)" stroke-width="1.5"/>
      <text x="${W - padR + 8}" y="${(axisXScreenY + 4).toFixed(1)}" font-size="10.5" font-weight="700" fill="var(--ink-muted)">${esc(varX)}</text>
      <text x="${axisYScreenX.toFixed(1)}" y="${padT - 6}" text-anchor="middle" font-size="10.5" font-weight="700" fill="var(--ink-muted)">${esc(varY)}</text>
      ${polyPts ? `<polygon points="${polyPts}" fill="rgba(16,185,129,0.20)" stroke="#10b981" stroke-width="1.8"/>` : ""}
      ${linesSvg}
      ${optEdgeSvg}
      ${searchLineSvg}
      ${dotsSvg}
    </svg>`;

    const bannerRight =
      status === "infeasible"
        ? `Status: <strong>Daerah layak kosong</strong>`
        : status === "unbounded"
          ? `Status: <strong>${visual.maximize ? "Nilai maksimum" : "Nilai minimum"} tak terbatas</strong>`
          : status === "multiple_optimal"
            ? `Optimum (tak tunggal): <strong>Z = ${esc(visual.opt_z_str)}</strong>`
            : status === "open_boundary"
              ? `Batas terbuka: <strong>Z → ${esc(visual.opt_z_str)}</strong> di (${esc(visual.opt_x_str)}, ${esc(visual.opt_y_str)})`
              : `Optimum: <strong>Z = ${esc(visual.opt_z_str)}</strong> di (${esc(visual.opt_x_str)}, ${esc(visual.opt_y_str)})`;

    const graphPayloadJson = JSON.stringify({
      constraints: visual.constraint_exprs ?? visual.lines.map((l) => l.label),
      objectiveLabel: visual.objective_label,
      maximize: visual.maximize,
      status,
      optZStr: visual.opt_z_str,
      optXStr: visual.opt_x_str,
      optYStr: visual.opt_y_str,
      varX,
      varY,
      corners: visual.corners.map((c) => [c.x_f64, c.y_f64]),
      optimalPoints:
        visual.optimal_points && visual.optimal_points.length > 0
          ? visual.optimal_points
          : optCorners.map((c) => [c.x_f64, c.y_f64]),
    }).replace(/"/g, "&quot;");

    const statusNoteHtml = visual.status_note
      ? `<div class="proglin-status-note">${esc(visual.status_note)}</div>`
      : "";

    const tableHtml =
      visual.corners.length > 0
        ? `<div class="horner-table-wrap">
            <table class="truth-table">
              <thead>
                <tr><th>Titik Pojok (${esc(varX)}, ${esc(varY)})</th><th>Nilai Z</th><th class="is-final">Status</th></tr>
              </thead>
              <tbody>
                ${visual.corners
                  .map(
                    (c) => `
                    <tr>
                      <td>(${esc(c.x_str)}, ${esc(c.y_str)})</td>
                      <td><strong>${esc(c.z_str)}</strong></td>
                      <td class="is-final"><span class="truth-pill ${c.is_optimal ? "is-true" : "is-false"}">${
                        c.is_optimal
                          ? status === "open_boundary"
                            ? "Batas terbuka"
                            : visual.maximize
                              ? "Maksimum"
                              : "Minimum"
                          : "Layak"
                      }</span></td>
                    </tr>`,
                  )
                  .join("")}
              </tbody>
            </table>
          </div>`
        : "";

    return `
      <div class="human-visual-stage">
        <div class="horner-banner">
          <span>${esc(visual.objective_label)}</span>
          <span>${bannerRight}</span>
        </div>
        ${statusNoteHtml}
        <div class="human-svg-wrap">${lpSvg}</div>
        <div class="proglin-stage-actions">
          <button
            class="btn-subtle proglin-graph-jump-btn"
            type="button"
            data-proglin-graph-open="1"
            data-proglin-payload="${graphPayloadJson}"
          >Lihat Daerah di Grafik ↗</button>
        </div>
        ${tableHtml}
      </div>
    `;
  }

  // 14. Fungsi Komposisi & Fungsi Invers (SMA)
  if (visual.kind === "func_comp_inv") {
    if (visual.mode === "komposisi") {
      const W = 410;
      const H = 128;
      const sx = visual.sample_x;
      const sm = visual.sample_mid !== null ? Number(visual.sample_mid.toFixed(2)) : "?";
      const so = visual.sample_out !== null ? Number(visual.sample_out.toFixed(2)) : "?";
      const compSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
        <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
        <rect x="16" y="34" width="66" height="52" rx="10" fill="var(--surface)" stroke="var(--line-strong)"/>
        <text x="49" y="54" text-anchor="middle" font-size="10" fill="var(--ink-muted)">Masukan</text>
        <text x="49" y="74" text-anchor="middle" font-size="13" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">x = ${sx}</text>

        <line x1="82" y1="60" x2="112" y2="60" stroke="#0ea5e9" stroke-width="2"/>
        <rect x="112" y="28" width="96" height="64" rx="10" fill="rgba(14,165,233,0.14)" stroke="#0ea5e9" stroke-width="1.6"/>
        <text x="160" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="#0ea5e9">Mesin g(x)</text>
        <text x="160" y="72" text-anchor="middle" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">u = ${sm}</text>

        <line x1="208" y1="60" x2="238" y2="60" stroke="#8b5cf6" stroke-width="2"/>
        <rect x="238" y="28" width="96" height="64" rx="10" fill="rgba(139,92,246,0.14)" stroke="#8b5cf6" stroke-width="1.6"/>
        <text x="286" y="50" text-anchor="middle" font-size="11" font-weight="800" fill="#8b5cf6">Mesin f(u)</text>
        <text x="286" y="72" text-anchor="middle" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">y = ${so}</text>

        <line x1="334" y1="60" x2="352" y2="60" stroke="#10b981" stroke-width="2"/>
        <circle cx="374" cy="60" r="22" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>
        <text x="374" y="64" text-anchor="middle" font-size="11.5" font-weight="900" font-family="var(--font-mono)" fill="#10b981">${so}</text>
      </svg>`;

      return `
        <div class="human-visual-stage">
          <div class="human-svg-wrap">${compSvg}</div>
          <div class="radix-base-grid visual-compare-grid">
            <div class="radix-base-pill visual-math-pill">
              <span class="visual-math-label">${esc(visual.primary_title)}</span>
              <div class="visual-math-slot">${tex(visual.primary_latex)}</div>
            </div>
            <div class="radix-base-pill visual-math-pill">
              <span class="visual-math-label">${esc(visual.secondary_title)}</span>
              <div class="visual-math-slot">${tex(visual.secondary_latex)}</div>
            </div>
          </div>
        </div>
      `;
    }

    // Inverse function y = x reflection plot
    const S = 240;
    const pad = 24;
    const B = 6;
    const mapX = (x: number) => pad + ((x + B) / (2 * B)) * (S - 2 * pad);
    const mapY = (y: number) => S - pad - ((y + B) / (2 * B)) * (S - 2 * pad);
    const buildPath = (pts: [number, number][]) => {
      let d = "";
      let prev: [number, number] | null = null;
      for (const [x, y] of pts) {
        if (Math.abs(x) > B || Math.abs(y) > B) {
          prev = null;
          continue;
        }
        if (!prev || Math.abs(y - prev[1]) > 3.5) {
          d += `M ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)} `;
        } else {
          d += `L ${mapX(x).toFixed(1)} ${mapY(y).toFixed(1)} `;
        }
        prev = [x, y];
      }
      return d.trim();
    };
    const fPath = buildPath(visual.f_samples);
    const iPath = buildPath(visual.inv_samples);
    const invSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${pad}" y1="${mapY(0).toFixed(1)}" x2="${S - pad}" y2="${mapY(0).toFixed(1)}" stroke="var(--svg-axis)" stroke-width="1.2"/>
      <line x1="${mapX(0).toFixed(1)}" y1="${pad}" x2="${mapX(0).toFixed(1)}" y2="${S - pad}" stroke="var(--svg-axis)" stroke-width="1.2"/>
      <line x1="${mapX(-B).toFixed(1)}" y1="${mapY(-B).toFixed(1)}" x2="${mapX(B).toFixed(1)}" y2="${mapY(B).toFixed(1)}" stroke="#f59e0b" stroke-width="1.5" stroke-dasharray="4 3"/>
      ${fPath ? `<path d="${fPath}" fill="none" stroke="#0ea5e9" stroke-width="2.2"/>` : ""}
      ${iPath ? `<path d="${iPath}" fill="none" stroke="#10b981" stroke-width="2.2"/>` : ""}
      <text x="${S - 34}" y="${pad + 12}" font-size="10" font-weight="800" fill="#f59e0b">y=x</text>
      <text x="${pad + 4}" y="${pad + 12}" font-size="10" font-weight="800" fill="#0ea5e9">f(x)</text>
      <text x="${pad + 4}" y="${pad + 25}" font-size="10" font-weight="800" fill="#10b981">f⁻¹(x)</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${invSvg}</div>
        <div class="radix-base-grid visual-compare-grid">
          <div class="radix-base-pill visual-math-pill">
            <span class="visual-math-label">${esc(visual.primary_title)}</span>
            <div class="visual-math-slot">${tex(visual.primary_latex)}</div>
          </div>
          <div class="radix-base-pill visual-math-pill">
            <span class="visual-math-label">${esc(visual.secondary_title)}</span>
            <div class="visual-math-slot">${esc(visual.secondary_latex)}</div>
          </div>
        </div>
      </div>
    `;
  }

  // 15. Bilangan Kompleks & Bidang Argand (SMA/Kuliah)
  if (visual.kind === "complex_argand") {
    const S = 250;
    const pad = 28;
    const bound = Math.max(4, Math.ceil(Math.max(Math.abs(visual.re_f64), Math.abs(visual.im_f64)) + 1.5));
    const mapX = (x: number) => pad + ((x + bound) / (2 * bound)) * (S - 2 * pad);
    const mapY = (y: number) => S - pad - ((y + bound) / (2 * bound)) * (S - 2 * pad);
    const ox = mapX(0);
    const oy = mapY(0);
    const zx = mapX(visual.re_f64);
    const zy = mapY(visual.im_f64);
    const czy = mapY(-visual.im_f64);

    const argSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${S} ${S}" width="${S}" height="${S}">
      <rect x="1" y="1" width="${S - 2}" height="${S - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${pad}" y1="${oy.toFixed(1)}" x2="${S - pad}" y2="${oy.toFixed(1)}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      <line x1="${ox.toFixed(1)}" y1="${pad}" x2="${ox.toFixed(1)}" y2="${S - pad}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      <text x="${S - pad + 4}" y="${(oy + 4).toFixed(1)}" font-size="10" font-weight="800" fill="var(--ink-muted)">Re</text>
      <text x="${(ox + 6).toFixed(1)}" y="${pad - 6}" font-size="10" font-weight="800" fill="var(--ink-muted)">Im</text>
      <line x1="${zx.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${zy.toFixed(1)}" stroke="var(--line-strong)" stroke-width="1.2" stroke-dasharray="3 3"/>
      <line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${czy.toFixed(1)}" stroke="#8b5cf6" stroke-width="1.6" stroke-dasharray="4 3"/>
      <circle cx="${zx.toFixed(1)}" cy="${czy.toFixed(1)}" r="4" fill="#8b5cf6"/>
      <line x1="${ox.toFixed(1)}" y1="${oy.toFixed(1)}" x2="${zx.toFixed(1)}" y2="${zy.toFixed(1)}" stroke="#0ea5e9" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="${zx.toFixed(1)}" cy="${zy.toFixed(1)}" r="5.5" fill="#10b981"/>
      <text x="${(zx + 8).toFixed(1)}" y="${(zy - 6).toFixed(1)}" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">z = ${esc(visual.rect_str)}</text>
      <text x="${(zx + 8).toFixed(1)}" y="${(czy + 13).toFixed(1)}" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#8b5cf6">z̄</text>
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${argSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(2,1fr)">
          <div class="radix-base-pill"><span>KARTESIUS (z)</span><strong>${esc(visual.rect_str)}</strong></div>
          <div class="radix-base-pill"><span>KONJUGAT (z̄)</span><strong>${esc(visual.conj_str)}</strong></div>
          <div class="radix-base-pill"><span>MODULUS |z|</span><strong>${esc(visual.modulus_str)}</strong></div>
          <div class="radix-base-pill"><span>ARGUMEN θ</span><strong>${esc(visual.arg_deg_str)}</strong></div>
        </div>
        <div class="horner-banner" style="margin-top:6px">
          <span>Polar: <strong>${esc(visual.polar_str)}</strong></span>
          <span>Euler: <strong>${esc(visual.euler_str)}</strong></span>
        </div>
      </div>
    `;
  }

  // 16. Peluang Binomial & Pohon Teorema Bayes (SMA/Kuliah)
  if (visual.mode === "binomial") {
    const W = 400;
    const H = 180;
    const padL = 32;
    const padR = 16;
    const padT = 22;
    const padB = 30;
    const nBars = Math.max(1, visual.bars.length);
    const maxP = Math.max(0.05, ...visual.bars.map((b) => b.prob_f64));
    const slotW = (W - padL - padR) / nBars;
    const barW = Math.max(8, slotW * 0.68);
    const baseH = H - padT - padB;

    const barsSvg = visual.bars
      .map((b, idx) => {
        const bh = Math.max(2, (b.prob_f64 / maxP) * baseH);
        const x = padL + idx * slotW + (slotW - barW) / 2;
        const y = H - padB - bh;
        const fill = b.is_target ? "#10b981" : "#0ea5e9";
        return `
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${bh.toFixed(1)}" rx="3" fill="${fill}" opacity="${b.is_target ? "0.95" : "0.62"}"/>
          <text x="${(x + barW / 2).toFixed(1)}" y="${H - 12}" text-anchor="middle" font-size="10" font-weight="${b.is_target ? "900" : "600"}" font-family="var(--font-mono)" fill="${b.is_target ? "#10b981" : "var(--ink-muted)"}">${b.k}</text>
        `;
      })
      .join("");

    const binSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
      <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
      <line x1="${padL}" y1="${H - padB}" x2="${W - padR}" y2="${H - padB}" stroke="var(--svg-axis)" stroke-width="1.3"/>
      ${barsSvg}
    </svg>`;

    return `
      <div class="human-visual-stage">
        <div class="human-svg-wrap">${binSvg}</div>
        <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
          <div class="radix-base-pill"><span>${esc(visual.main_label)}</span><strong>${esc(visual.main_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
          <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
        </div>
      </div>
    `;
  }

  // Bayes 2-level probability tree
  const W = 420;
  const H = 190;
  const bl = visual.bayes_labels;
  const bayesSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="human-svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
    <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="var(--paper)" stroke="var(--line)"/>
    <line x1="58" y1="95" x2="156" y2="52" stroke="#10b981" stroke-width="2.2"/>
    <line x1="58" y1="95" x2="156" y2="138" stroke="var(--line-strong)" stroke-width="1.6"/>
    <line x1="196" y1="52" x2="296" y2="32" stroke="#10b981" stroke-width="2.4"/>
    <line x1="196" y1="52" x2="296" y2="72" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="3 3"/>
    <line x1="196" y1="138" x2="296" y2="118" stroke="#f59e0b" stroke-width="1.8"/>
    <line x1="196" y1="138" x2="296" y2="158" stroke="var(--line-strong)" stroke-width="1.3" stroke-dasharray="3 3"/>

    <rect x="14" y="81" width="44" height="28" rx="8" fill="var(--surface)" stroke="var(--line-strong)"/>
    <text x="36" y="99" text-anchor="middle" font-size="10.5" font-weight="800" fill="var(--ink-text)">Mulai</text>

    <rect x="156" y="38" width="40" height="28" rx="8" fill="rgba(16,185,129,0.16)" stroke="#10b981"/>
    <text x="176" y="56" text-anchor="middle" font-size="11.5" font-weight="800" fill="#10b981">A</text>
    <text x="104" y="64" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${esc(bl[0] ?? "")}</text>

    <rect x="156" y="124" width="40" height="28" rx="8" fill="var(--surface)" stroke="var(--line-strong)"/>
    <text x="176" y="142" text-anchor="middle" font-size="11.5" font-weight="800" fill="var(--ink-text)">A'</text>
    <text x="104" y="132" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-muted)">${esc(bl[1] ?? "")}</text>

    <rect x="296" y="18" width="108" height="28" rx="8" fill="rgba(16,185,129,0.16)" stroke="#10b981"/>
    <text x="350" y="36" text-anchor="middle" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">A∩B: ${esc(bl[4] ?? "")}</text>
    <text x="246" y="34" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${esc(bl[2] ?? "")}</text>

    <rect x="296" y="58" width="108" height="26" rx="8" fill="var(--surface)" stroke="var(--line)"/>
    <text x="350" y="75" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">A∩B'</text>

    <rect x="296" y="104" width="108" height="28" rx="8" fill="rgba(245,158,11,0.14)" stroke="#f59e0b"/>
    <text x="350" y="122" text-anchor="middle" font-size="10.5" font-weight="800" font-family="var(--font-mono)" fill="#f59e0b">A'∩B: ${esc(bl[5] ?? "")}</text>
    <text x="246" y="120" text-anchor="middle" font-size="9.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${esc(bl[3] ?? "")}</text>

    <rect x="296" y="146" width="108" height="26" rx="8" fill="var(--surface)" stroke="var(--line)"/>
    <text x="350" y="163" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">A'∩B'</text>
  </svg>`;

  return `
    <div class="human-visual-stage">
      <div class="human-svg-wrap">${bayesSvg}</div>
      <div class="radix-base-grid" style="grid-template-columns:repeat(3,1fr)">
        <div class="radix-base-pill"><span>${esc(visual.main_label)}</span><strong>${esc(visual.main_value)}</strong></div>
        <div class="radix-base-pill"><span>${esc(visual.secondary_label)}</span><strong>${esc(visual.secondary_value)}</strong></div>
        <div class="radix-base-pill"><span>${esc(visual.extra_label)}</span><strong>${esc(visual.extra_value)}</strong></div>
      </div>
    </div>
  `;
}
