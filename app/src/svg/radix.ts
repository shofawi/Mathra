// Renderer sistem bilangan (biner, oktal, desimal, heksa) dan operasi bitwise.

export interface RadixVisualTraceView {
  kind: string;
  bit_width: number;
  dec_str: string;
  bin_grouped: string;
  oct_str: string;
  hex_str: string;
  division_rows: {
    dividend: string;
    divisor: number;
    quotient: string;
    remainder: number;
    remainder_digit: string;
  }[];
  power_weights: { weight: number; bit: number }[];
  nibbles: { bits: string; hex_digit: string }[];
  bit_rows: { label: string; bits: string; is_carry: boolean; is_result: boolean }[];
  summary_note: string;
}

/**
 * Renders a crisp high-contrast visual breakdown for Binary, Octal, Hexadecimal,
 * Two's Complement, Bitwise, and Modulo calculation step cards.
 */
export function renderRadixVisualStage(visual: RadixVisualTraceView): string {
  const esc = (s: string) =>
    String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

  const baseGrid = `
    <div class="radix-base-grid">
      <div class="radix-base-pill"><span>DEC 10</span><strong>${esc(visual.dec_str)}</strong></div>
      <div class="radix-base-pill"><span>BIN 2</span><strong>${esc(visual.bin_grouped)}</strong></div>
      <div class="radix-base-pill"><span>OCT 8</span><strong>${esc(visual.oct_str)}</strong></div>
      <div class="radix-base-pill"><span>HEX 16</span><strong>${esc(visual.hex_str)}</strong></div>
    </div>
  `;

  const divSection =
    visual.division_rows.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Tabel Pembagian Bersusun (÷ ${visual.division_rows[0].divisor})</div>
          <table class="radix-div-table">
            <thead><tr><th>Bagi</th><th>Hasil</th><th>Sisa (↑)</th></tr></thead>
            <tbody>
              ${visual.division_rows
                .map(
                  (r) => `
                  <tr>
                    <td>${esc(r.dividend)} ÷ ${r.divisor}</td>
                    <td>${esc(r.quotient)}</td>
                    <td><span class="radix-rem-pill${r.remainder > 0 ? " is-on" : ""}">${esc(r.remainder_digit)}</span></td>
                  </tr>`,
                )
                .join("")}
            </tbody>
          </table>
        </div>
      `
      : "";

  const bitAlignSection =
    visual.bit_rows.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Tabel Kolom ${visual.bit_width}-Bit Sejajar</div>
          <div class="radix-bit-table">
            ${visual.bit_rows
              .map(
                (row) => `
                <div class="radix-bit-row${row.is_result ? " is-result" : ""}${row.is_carry ? " is-carry" : ""}">
                  <span class="radix-bit-lbl">${esc(row.label)}</span>
                  <div class="radix-bit-cells">
                    ${row.bits
                      .split("")
                      .map(
                        (ch) =>
                          `<span class="radix-bit-cell${ch === "1" ? " is-1" : ""}">${row.is_carry && ch === "0" ? "·" : ch}</span>`,
                      )
                      .join("")}
                  </div>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const powSection =
    visual.power_weights.length > 0 && visual.power_weights.length <= 16
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Pita Bobot Pangkat Dua (${visual.bit_width}-Bit)</div>
          <div class="radix-pow-grid" style="grid-template-columns:repeat(${Math.min(8, visual.power_weights.length)},1fr)">
            ${visual.power_weights
              .slice(-8)
              .map(
                (pw) => `
                <div class="radix-pow-cell${pw.bit === 1 ? " is-on" : ""}">
                  <span class="w">${pw.weight}</span>
                  <span class="b">${pw.bit}</span>
                </div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  const nibbleSection =
    visual.nibbles.length > 0
      ? `
        <div class="radix-sec">
          <div class="radix-sec-title">Pengelompokan 4-Bit (Nibble) → Heksadesimal</div>
          <div class="radix-nibble-grid">
            ${visual.nibbles
              .map(
                (n) =>
                  `<div class="radix-nibble-pill"><span>${esc(n.bits)}₂</span><strong>→ ${esc(n.hex_digit)}</strong></div>`,
              )
              .join("")}
          </div>
        </div>
      `
      : "";

  return `
    <div class="radix-visual-stage">
      ${baseGrid}
      ${bitAlignSection}
      ${divSection}
      ${powSection}
      ${nibbleSection}
      ${visual.summary_note ? `<div class="radix-summary-note">${esc(visual.summary_note)}</div>` : ""}
    </div>
  `;
}
