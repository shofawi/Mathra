// Renderer SVG porogapit dan perkalian bersusun.
import type { ColumnMulTrace, PorogapitTrace } from "../bridge";
import { esc } from "./shared";

/** Formats decimal quotient consistently using Indonesian decimal comma (e.g. `0.75` -> `0,75`). */
export function formatPorogapitDisplay(formattedQuotient: string): string {
  return formattedQuotient.replace(".", ",");
}

/**
 * Generates natural Indonesian captions for each Porogapit step (shown in the Step Player).
 * When dividend < divisor in decimal mode (e.g. `18 ÷ 24`), prepends step 0 explaining
 * why `0,` is written above the bracket and borrowed `0` turns `18` into `180`.
 */
export function porogapitStepCaptions(trace: PorogapitTrace): string[] {
  const div = trace.divisor.replace(/^-/, "");
  const absDividend = trace.dividend.replace(/^-/, "");
  const startsWithDecimal = trace.steps.length > 0 && trace.steps[0].is_decimal_step;
  const captions: string[] = [];

  if (startsWithDecimal) {
    captions.push(
      `Karena ${absDividend} lebih kecil dari ${div}, tulis 0, di atas lalu tambahkan angka pinjaman 0 sehingga ${absDividend} menjadi ${trace.steps[0].working_value}`,
    );
  }

  for (let idx = 0; idx < trace.steps.length; idx++) {
    const st = trace.steps[idx];
    const next = trace.steps[idx + 1];
    const isFirstDec = st.is_decimal_step && idx > 0 && !trace.steps[idx - 1].is_decimal_step;
    const writeText = isFirstDec ? `tulis koma lalu ${st.quotient_digit}` : `tulis ${st.quotient_digit}`;
    const base = `Bagi ${st.working_value} dengan ${div}: ${writeText} di atas (${st.quotient_digit} × ${div} = ${st.product}), sisa ${st.remainder}`;
    if (next && next.brought_down_digit !== null) {
      if (next.is_decimal_step) {
        captions.push(`${base}, lalu tambahkan 0 pinjaman menjadi ${next.working_value}`);
      } else {
        captions.push(`${base}, lalu turunkan angka ${next.brought_down_digit}`);
      }
    } else {
      captions.push(`${base} (selesai)`);
    }
  }
  return captions;
}

/**
 * Generates plain-Indonesian captions for each Column Multiplication step (shown in the Step Player).
 */
export function columnMulStepCaptions(trace: ColumnMulTrace): string[] {
  const a = trace.multiplicand.replace(/^-/, "");
  const places = ["satuan", "puluhan", "ratusan", "ribuan"];
  const captions = trace.partial_products.map((row) => {
    const place = places[row.shift] ?? `10^${row.shift}`;
    const shiftNote = row.shift > 0 ? ` (geser ${row.shift} kolom ke kiri)` : "";
    return `Kalikan ${a} dengan ${place} ${row.multiplier_digit} → ${row.value}${shiftNote}`;
  });
  if (trace.partial_products.length > 1) {
    captions.push(`Jumlahkan semua baris parsial → hasil akhir ${trace.final_product}`);
  }
  return captions;
}

/**
 * Renders Indonesian long division (Porogapit) as crisp zoom-independent SVG
 * with `data-anim-step` groups and downward drop arrows for step-by-step playback.
 */
export function renderPorogapitSvg(trace: PorogapitTrace, formattedQuotient: string): string {
  const cellW = 24;
  const rowH = 26;
  const absDivisor = trace.divisor.replace(/^-/, "");
  const absDividend = trace.dividend.replace(/^-/, "");
  const startsWithDecimal = trace.steps.length > 0 && trace.steps[0].is_decimal_step;
  const stepOffset = startsWithDecimal ? 1 : 0;
  const displayQuotient = formatPorogapitDisplay(formattedQuotient);

  const leftPad = Math.max(64, absDivisor.length * cellW + 28);
  const topY = 46;
  const maxCol = Math.max(
    absDividend.length + (startsWithDecimal ? 1 : 0),
    ...trace.steps.map((s) => s.digit_column + 1),
  );
  const totalWidth = leftPad + (maxCol + 3) * cellW;
  const totalHeight = topY + (trace.steps.length * 2 + 3) * rowH;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" class="math-svg porogapit-svg">`;

  // Quotient digits above the horizontal bracket bar (each tagged with its step index!).
  let qCursorX = leftPad + 8;
  if (trace.is_negative) {
    svg += `<text x="${qCursorX}" y="${topY - 12}" class="svg-quotient">−</text>`;
    qCursorX += 13;
  }
  let decimalDotPlaced = false;
  if (startsWithDecimal) {
    decimalDotPlaced = true;
    svg += `<g data-anim-step="0" class="svg-step-grp svg-quot-grp">`;
    svg += `<text x="${qCursorX}" y="${topY - 12}" class="svg-quotient">0,</text>`;
    svg += `</g>`;
    qCursorX += 26;
  }
  for (let idx = 0; idx < trace.steps.length; idx++) {
    const st = trace.steps[idx];
    const animIdx = idx + stepOffset;
    let qPiece = String(st.quotient_digit);
    if (st.is_decimal_step && !decimalDotPlaced) {
      decimalDotPlaced = true;
      qPiece = `,${qPiece}`;
    }
    svg += `<g data-anim-step="${animIdx}" class="svg-step-grp svg-quot-grp">`;
    svg += `<text x="${qCursorX}" y="${topY - 12}" class="svg-quotient">${esc(qPiece)}</text>`;
    svg += `</g>`;
    qCursorX += qPiece.length * 13;
  }

  // Repeating overline indicator if repeating decimal was detected.
  if (trace.repeating_start !== null) {
    const lastIdx = Math.max(0, trace.steps.length - 1 + stepOffset);
    svg += `<g data-anim-step="${lastIdx}" class="svg-step-grp">`;
    svg += `<text x="${qCursorX + 8}" y="${topY - 12}" class="svg-note">desimal berulang (${esc(displayQuotient)})</text>`;
    svg += `</g>`;
  }

  // Porogapit bracket: curved ")" + top horizontal bar.
  const barEnd = leftPad + Math.max(absDividend.length, maxCol) * cellW + 10;
  svg += `<path d="M ${leftPad - 4} ${topY - 2} Q ${leftPad + 5} ${topY + 13} ${leftPad - 4} ${topY + 28}" fill="none" stroke="var(--svg-axis)" stroke-width="2.2" stroke-linecap="round"/>`;
  svg += `<line x1="${leftPad - 4}" y1="${topY - 2}" x2="${barEnd}" y2="${topY - 2}" stroke="var(--svg-axis)" stroke-width="2.2" stroke-linecap="round"/>`;

  // Divisor on the left of the bracket.
  svg += `<text x="${leftPad - 12}" y="${topY + 20}" text-anchor="end" class="svg-digit svg-divisor">${esc(absDivisor)}</text>`;

  // Dividend digits aligned in fixed-width grid columns.
  for (let i = 0; i < absDividend.length; i++) {
    const cx = leftPad + 12 + i * cellW;
    svg += `<text x="${cx}" y="${topY + 20}" text-anchor="middle" class="svg-digit">${esc(absDividend[i])}</text>`;
  }

  // When dividend < divisor in decimal mode (e.g. 18 ÷ 24), render the borrowed `0` next to `18`
  // at step 0 with a subtle distinct style so `180` aligns cleanly above `168`!
  if (startsWithDecimal) {
    const borrowCx = leftPad + 12 + absDividend.length * cellW;
    svg += `<g data-anim-step="0" class="svg-step-grp svg-borrow-grp">`;
    svg += `<text x="${borrowCx}" y="${topY + 20}" text-anchor="middle" class="svg-digit svg-borrowed-zero">0</text>`;
    svg += `<line x1="${borrowCx - 7}" y1="${topY + 24}" x2="${borrowCx + 7}" y2="${topY + 24}" stroke="var(--amber)" stroke-width="1.4" stroke-dasharray="2.5 2"/>`;
    svg += `</g>`;
  }

  // Step rows: product, minus bar, next working value / remainder + drop arrow.
  let y = topY + rowH + 20;
  for (let idx = 0; idx < trace.steps.length; idx++) {
    const st = trace.steps[idx];
    const animIdx = idx + stepOffset;
    const rightCol = st.digit_column;

    svg += `<g data-anim-step="${animIdx}" class="svg-step-grp">`;

    // Product right-aligned to `rightCol`.
    const prodStr = st.product;
    for (let k = 0; k < prodStr.length; k++) {
      const col = rightCol - (prodStr.length - 1 - k);
      const cx = leftPad + 12 + col * cellW;
      svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="svg-digit svg-product">${esc(prodStr[k])}</text>`;
    }

    // Subtraction line & minus sign.
    const lineLeft = leftPad + 12 + (rightCol - Math.max(prodStr.length, st.working_value.length) + 1) * cellW - 10;
    const lineRight = leftPad + 12 + rightCol * cellW + 12;
    svg += `<line x1="${lineLeft}" y1="${y + 6}" x2="${lineRight}" y2="${y + 6}" stroke="var(--svg-axis)" stroke-width="1.6"/>`;
    svg += `<text x="${lineRight + 8}" y="${y + 4}" class="svg-minus">−</text>`;

    // Remainder (or next step's working value with brought-down digit + drop arrow!).
    y += rowH;
    const nextStep = trace.steps[idx + 1];
    if (nextStep) {
      const nextWork = nextStep.working_value;
      const nextRight = nextStep.digit_column;
      for (let k = 0; k < nextWork.length; k++) {
        const col = nextRight - (nextWork.length - 1 - k);
        const cx = leftPad + 12 + col * cellW;
        const isBroughtDown = k === nextWork.length - 1 && nextStep.brought_down_digit !== null;
        if (isBroughtDown) {
          const arrowStartY = topY + 26;
          const arrowEndY = y - 16;
          if (arrowEndY > arrowStartY + 4) {
            svg += `<line x1="${cx}" y1="${arrowStartY}" x2="${cx}" y2="${arrowEndY}" stroke="var(--vector-cyan)" stroke-width="1.2" stroke-dasharray="3 2" opacity="0.65"/>`;
            svg += `<path d="M ${cx - 3} ${arrowEndY - 3} L ${cx} ${arrowEndY + 1} L ${cx + 3} ${arrowEndY - 3}" fill="none" stroke="var(--vector-cyan)" stroke-width="1.3"/>`;
          }
        }
        const cls = isBroughtDown ? "svg-digit svg-brought" : "svg-digit svg-mid-rem";
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="${cls}">${esc(nextWork[k])}</text>`;
      }
    } else {
      const remStr = st.remainder;
      const isZeroRem = trace.remainder === "0";
      const remCls = isZeroRem ? "svg-digit svg-rem" : "svg-digit svg-rem-nonzero";
      for (let k = 0; k < remStr.length; k++) {
        const col = rightCol - (remStr.length - 1 - k);
        const cx = leftPad + 12 + col * cellW;
        svg += `<text x="${cx}" y="${y}" text-anchor="middle" class="${remCls}">${esc(remStr[k])}</text>`;
      }
      svg += `<text x="${leftPad + 12 + (rightCol + 1) * cellW + 8}" y="${y}" class="${isZeroRem ? "svg-note" : "svg-note svg-rem-note"}">sisa ${esc(trace.remainder)}</text>`;
    }

    svg += `</g>`;
    y += rowH;
  }

  svg += "</svg>";
  return svg;
}

/**
 * Renders column multiplication (Perkalian Bersusun) as crisp SVG
 * with `data-anim-step` groups for each partial product row and final sum.
 */
export function renderColumnMulSvg(trace: ColumnMulTrace): string {
  const cellW = 24;
  const rowH = 28;
  const absA = trace.multiplicand.replace(/^-/, "");
  const absB = trace.multiplier.replace(/^-/, "");
  const absFinal = trace.final_product.replace(/^-/, "");
  const cols = Math.max(absA.length, absB.length, absFinal.length) + 2;
  const width = cols * cellW + 52;
  const rows = 2 + trace.partial_products.length + (trace.partial_products.length > 1 ? 1 : 0);
  const height = rows * rowH + 44;
  const rightX = width - 44;

  const drawRightAligned = (text: string, y: number, shift: number, cls: string) => {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const offsetFromRight = shift + (text.length - 1 - i);
      const x = rightX - offsetFromRight * cellW;
      out += `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${esc(text[i])}</text>`;
    }
    return out;
  };

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="math-svg">`;
  let y = 32;
  svg += drawRightAligned(absA, y, 0, "svg-digit");
  y += rowH;
  svg += drawRightAligned(absB, y, 0, "svg-digit");
  svg += `<line x1="20" y1="${y + 8}" x2="${rightX + 14}" y2="${y + 8}" stroke="var(--svg-axis)" stroke-width="2"/>`;
  svg += `<text x="${rightX + 24}" y="${y + 5}" class="svg-minus">×</text>`;

  y += rowH + 4;
  trace.partial_products.forEach((row, idx) => {
    svg += `<g data-anim-step="${idx}" class="svg-step-grp">`;
    svg += drawRightAligned(row.value, y, row.shift, "svg-digit svg-product");
    svg += `</g>`;
    y += rowH;
  });

  if (trace.partial_products.length > 1) {
    const sumIdx = trace.partial_products.length;
    svg += `<g data-anim-step="${sumIdx}" class="svg-step-grp">`;
    svg += `<line x1="20" y1="${y - rowH + 8}" x2="${rightX + 14}" y2="${y - rowH + 8}" stroke="var(--svg-axis)" stroke-width="2"/>`;
    svg += `<text x="${rightX + 24}" y="${y - rowH + 5}" class="svg-minus">+</text>`;
    svg += drawRightAligned(trace.final_product, y + 4, 0, "svg-digit svg-quotient");
    svg += `</g>`;
  } else if (trace.is_negative) {
    svg += `<text x="${rightX + 24}" y="${y - rowH}" class="svg-note">tanda (−)</text>`;
  }

  svg += "</svg>";
  return svg;
}
