// Widget satuan metrik/majemuk dan laboratorium sistem bilangan biner/heksa/bitwise 8-bit.
import {
  DIMENSION_LABELS,
  type UnitDimension,
  convertAllInDimension,
  evaluateMixedUnitExpression,
  fmtUnitNum,
  unitsForDimension,
} from "../units";
import { escapeHtml, renderKatexHtml } from "../ui/domUtils";
import { type BoardStatWidget, type WidgetHost } from "./shared";

export function mountUnitsWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let mode: "convert" | "mixed" = "convert";
  let dim: UnitDimension = "length";
  let fromKey = "m";
  let inputVal = 1.5;
  let mixedExpr = "1 km + 250 m - 50 cm";
  let mixedTargetKey = "m";
  let lastDropVal = "1.5";
  let lastDropLbl = "u";

  bodyEl.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap">
      <div class="seg-group">
        <button class="seg-btn is-on" data-um="convert" type="button">Konversi</button>
        <button class="seg-btn" data-um="mixed" type="button">Hitung campur</button>
      </div>
      <div class="seg-group" data-udim-group>
        <button class="seg-btn is-on" data-udim="length" type="button">Panjang</button>
        <button class="seg-btn" data-udim="area" type="button">Luas</button>
        <button class="seg-btn" data-udim="volume" type="button">Volume &amp; Air</button>
      </div>
    </div>

    <div data-upane="convert" style="display:flex;flex-direction:column;gap:7px">
      <div class="widget-num-row">
        <label class="widget-num-field" style="flex:1">Nilai
          <input data-uval type="number" step="any" value="1.5" style="width:100%" />
        </label>
      </div>
      <div class="solid3d-shape-bar" data-ufrom-bar></div>
      <div class="unit-conv-grid" data-ugrid></div>
    </div>

    <div data-upane="mixed" style="display:none;flex-direction:column;gap:7px">
      <div class="graph-presets">
        <button class="graph-preset-chip" data-upreset="1 km + 250 m - 50 cm" type="button">km + m − cm</button>
        <button class="graph-preset-chip" data-upreset="1 m3 - 250 L + 500 mL" type="button">m³ − L + mL</button>
        <button class="graph-preset-chip" data-upreset="2.5 ha - 4500 m2" type="button">ha − m²</button>
      </div>
      <input class="text-input" data-umixed value="${escapeHtml(mixedExpr)}" placeholder="Mis. 1 km + 250 m - 50 cm atau 2 L - 500 mL" style="width:100%" />
      <div class="solid3d-shape-bar" data-utarget-bar></div>
      <div class="error-text" data-uerr></div>
      <div class="stats-steps-box" data-usteps></div>
    </div>

    <div class="widget-footer-actions">
      <span class="formula-note" data-unote>Satuan beda jenis (mis. m + L) ditolak otomatis</span>
      <button class="btn-subtle" data-usend type="button" style="min-height:26px;padding:3px 8px;font-size:11px">→ Taruh hasil</button>
    </div>
  `;

  const dimGroup = bodyEl.querySelector<HTMLElement>("[data-udim-group]")!;
  const valInp = bodyEl.querySelector<HTMLInputElement>("[data-uval]")!;
  const fromBar = bodyEl.querySelector<HTMLElement>("[data-ufrom-bar]")!;
  const gridEl = bodyEl.querySelector<HTMLElement>("[data-ugrid]")!;
  const mixedInp = bodyEl.querySelector<HTMLInputElement>("[data-umixed]")!;
  const targetBar = bodyEl.querySelector<HTMLElement>("[data-utarget-bar]")!;
  const errEl = bodyEl.querySelector<HTMLElement>("[data-uerr]")!;
  const stepsEl = bodyEl.querySelector<HTMLElement>("[data-usteps]")!;
  const noteEl = bodyEl.querySelector<HTMLElement>("[data-unote]")!;

  const defaultUnitForDim = (d: UnitDimension) =>
    d === "length" ? "m" : d === "area" ? "m2" : "L";

  const renderConvert = () => {
    const defs = unitsForDimension(dim);
    if (!defs.some((u) => u.key === fromKey)) {
      fromKey = defaultUnitForDim(dim);
    }
    fromBar.innerHTML = defs
      .map(
        (u) =>
          `<button class="graph-preset-chip ${u.key === fromKey ? "is-on" : ""}" data-uf="${u.key}" type="button">${escapeHtml(u.symbol)}</button>`,
      )
      .join("");
    fromBar.querySelectorAll<HTMLButtonElement>("[data-uf]").forEach((b) => {
      b.addEventListener("click", () => {
        fromKey = b.dataset.uf ?? fromKey;
        renderConvert();
      });
    });

    const rows = convertAllInDimension(inputVal, fromKey);
    lastDropVal = fmtUnitNum(inputVal, 6);
    lastDropLbl = fromKey;
    noteEl.textContent = `${DIMENSION_LABELS[dim]}: ketuk salah satu kotak hasil untuk taruh ke papan`;
    gridEl.innerHTML = rows
      .map(
        (r) => `
        <button class="unit-conv-cell ${r.unit.key === fromKey ? "is-origin" : ""}" data-udrop-val="${escapeHtml(String(Number(r.value.toFixed(6))))}" data-udrop-lbl="${escapeHtml(r.unit.key)}" type="button" title="Ketuk untuk kirim ke papan">
          <span class="unit-conv-sym">${escapeHtml(r.unit.label)}</span>
          <strong class="unit-conv-num">${escapeHtml(r.formatted)} ${escapeHtml(r.unit.symbol)}</strong>
        </button>`,
      )
      .join("");
    gridEl.querySelectorAll<HTMLButtonElement>("[data-udrop-val]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const v = btn.dataset.udropVal ?? "";
        const l = btn.dataset.udropLbl ?? "u";
        if (v) void host.dropScalarToBoard(l, v, w);
      });
    });
  };

  const renderMixed = () => {
    mixedExpr = mixedInp.value;
    const res = evaluateMixedUnitExpression(mixedExpr, mixedTargetKey);
    if (!res.ok) {
      errEl.textContent = res.error;
      stepsEl.style.display = "none";
      targetBar.innerHTML = "";
      noteEl.textContent = "Pengaman dimensi aktif: hanya satuan sejenis yang boleh dijumlahkan";
      return;
    }
    errEl.textContent = "";
    stepsEl.style.display = "flex";
    mixedTargetKey = res.target.key;
    lastDropVal = res.plainNumber;
    lastDropLbl = res.target.key;

    const defs = unitsForDimension(res.dim);
    targetBar.innerHTML =
      `<span class="formula-note" style="align-self:center;margin-right:2px">Hasil dalam:</span>` +
      defs
        .map(
          (u) =>
            `<button class="graph-preset-chip ${u.key === mixedTargetKey ? "is-on" : ""}" data-ut="${u.key}" type="button">${escapeHtml(u.symbol)}</button>`,
        )
        .join("");
    targetBar.querySelectorAll<HTMLButtonElement>("[data-ut]").forEach((b) => {
      b.addEventListener("click", () => {
        mixedTargetKey = b.dataset.ut ?? mixedTargetKey;
        renderMixed();
      });
    });

    stepsEl.innerHTML =
      res.stepsLatex
        .map(
          (st, i) =>
            `<div class="stats-step-item"><div class="step-desc">${i + 1}. ${escapeHtml(st.desc)}</div><div>${renderKatexHtml(st.latex)}</div></div>`,
        )
        .join("") +
      (res.secondaryNotes.length
        ? `<div class="unit-alt-strip">Setara: ${res.secondaryNotes.map((s) => `<span>${escapeHtml(s)}</span>`).join(" · ")}</div>`
        : "");
    noteEl.textContent = `Dimensi terdeteksi: ${DIMENSION_LABELS[res.dim]}`;
  };

  const syncMode = () => {
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-um]").forEach((b) => {
      b.classList.toggle("is-on", b.dataset.um === mode);
    });
    bodyEl.querySelectorAll<HTMLElement>("[data-upane]").forEach((p) => {
      p.style.display = p.dataset.upane === mode ? "flex" : "none";
    });
    dimGroup.style.display = mode === "convert" ? "inline-flex" : "none";
    if (mode === "convert") renderConvert();
    else renderMixed();
  };

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-um]").forEach((b) => {
    b.addEventListener("click", () => {
      mode = (b.dataset.um as "convert" | "mixed") || "convert";
      syncMode();
    });
  });

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-udim]").forEach((b) => {
    b.addEventListener("click", () => {
      dim = (b.dataset.udim as UnitDimension) || "length";
      fromKey = defaultUnitForDim(dim);
      bodyEl.querySelectorAll<HTMLButtonElement>("[data-udim]").forEach((btn) => {
        btn.classList.toggle("is-on", btn.dataset.udim === dim);
      });
      renderConvert();
    });
  });

  valInp.addEventListener("input", () => {
    const v = Number(valInp.value);
    if (Number.isFinite(v)) {
      inputVal = v;
      renderConvert();
    }
  });

  mixedInp.addEventListener("input", () => renderMixed());

  bodyEl.querySelectorAll<HTMLButtonElement>("[data-upreset]").forEach((b) => {
    b.addEventListener("click", () => {
      mixedInp.value = b.dataset.upreset ?? mixedExpr;
      mixedTargetKey = "";
      renderMixed();
    });
  });

  bodyEl.querySelector("[data-usend]")!.addEventListener("click", () => {
    if (lastDropVal) void host.dropScalarToBoard(lastDropLbl, lastDropVal, w);
  });

  syncMode();
}

export function mountRadixWidget(bodyEl: HTMLElement, w: BoardStatWidget, host: WidgetHost): void {
  let mode: "single" | "bitwise" = "single";
  let signed = false;
  let regA = 0b00101010; // 42
  let regB = 0b00001110; // 14
  let op: "AND" | "OR" | "XOR" | "+" | "-" | "<<" | ">>" | "NOT" = "XOR";

  const toByte = (n: number) => ((n % 256) + 256) % 256;
  const toBin8 = (n: number) => toByte(n).toString(2).padStart(8, "0");
  const fmtBin = (b: string) => `${b.slice(0, 4)} ${b.slice(4)}`;
  const fmtHex = (n: number) => `0x${toByte(n).toString(16).toUpperCase().padStart(2, "0")}`;

  const computeRes = () => {
    if (mode === "single") {
      const sVal = regA >= 128 ? regA - 256 : regA;
      return {
        val: regA,
        displayDec: signed ? sVal : regA,
        dropExpr: signed && sVal < 0 ? `twos(${sVal})` : `0b${toBin8(regA)}`,
      };
    }
    let res = regA;
    let expr = `0b${toBin8(regA)}`;
    if (op === "NOT") {
      res = (~regA) & 0xff;
      expr = `NOT 0b${toBin8(regA)}`;
    } else if (op === "AND") {
      res = regA & regB;
      expr = `0b${toBin8(regA)} AND 0b${toBin8(regB)}`;
    } else if (op === "OR") {
      res = regA | regB;
      expr = `0b${toBin8(regA)} OR 0b${toBin8(regB)}`;
    } else if (op === "XOR") {
      res = regA ^ regB;
      expr = `0b${toBin8(regA)} XOR 0b${toBin8(regB)}`;
    } else if (op === "+") {
      res = regA + regB;
      expr = `${fmtHex(regA)} + ${fmtHex(regB)}`;
    } else if (op === "-") {
      res = regA - regB;
      expr = `${fmtHex(regA)} - ${fmtHex(regB)}`;
    } else if (op === "<<") {
      const sh = regB & 7;
      res = (regA << sh) & 0xff;
      expr = `0b${toBin8(regA)} << ${sh}`;
    } else if (op === ">>") {
      const sh = regB & 7;
      res = regA >>> sh;
      expr = `0b${toBin8(regA)} >> ${sh}`;
    }
    const rByte = toByte(res);
    const sVal = rByte >= 128 ? rByte - 256 : rByte;
    return { val: rByte, displayDec: signed ? sVal : res, dropExpr: expr };
  };

  const render = () => {
    const r = computeRes();
    const weights = [128, 64, 32, 16, 8, 4, 2, 1];
    const aBin = toBin8(regA);
    const bBin = toBin8(regB);
    const rBin = toBin8(r.val);

    bodyEl.innerHTML = `
      <div class="solid3d-mode-row">
        <div class="seg-group">
          <button class="seg-btn${mode === "single" ? " is-on" : ""}" data-rx-mode="single" type="button">1 Register</button>
          <button class="seg-btn${mode === "bitwise" ? " is-on" : ""}" data-rx-mode="bitwise" type="button">Bitwise A op B</button>
        </div>
        <button class="seg-btn${signed ? " is-on" : ""}" data-rx-sign="1" type="button" title="Toggle Unsigned 0..255 atau Signed Two's Complement -128..127">${signed ? "Signed (−128..127)" : "Unsigned (0..255)"}</button>
      </div>

      <div class="radix-reg-head">
        <span>Register A (${regA} · ${fmtHex(regA)})</span>
        <button class="btn-subtle" data-rx-zero="A" type="button" style="min-height:22px;padding:2px 6px;font-size:10.5px">Reset A</button>
      </div>
      <div class="radix-bit-grid">
        ${weights
          .map(
            (wt, i) => `
            <button class="radix-bit-btn${aBin[i] === "1" ? " is-on" : ""}" data-rx-flip="A:${7 - i}" type="button">
              <span class="w">${signed && i === 0 ? "−128" : wt}</span>
              <span class="v">${aBin[i]}</span>
            </button>`,
          )
          .join("")}
      </div>

      ${
        mode === "bitwise"
          ? `
          <div class="radix-op-bar">
            ${(["AND", "OR", "XOR", "+", "-", "<<", ">>", "NOT"] as const)
              .map(
                (o) =>
                  `<button class="seg-btn${op === o ? " is-on" : ""}" data-rx-op="${o}" type="button">${o}</button>`,
              )
              .join("")}
          </div>
          ${
            op !== "NOT"
              ? `
              <div class="radix-reg-head">
                <span>Register B (${op === "<<" || op === ">>" ? `geser ${regB & 7} bit` : `${regB} · ${fmtHex(regB)}`})</span>
                <button class="btn-subtle" data-rx-zero="B" type="button" style="min-height:22px;padding:2px 6px;font-size:10.5px">Reset B</button>
              </div>
              <div class="radix-bit-grid">
                ${weights
                  .map(
                    (wt, i) => `
                    <button class="radix-bit-btn${bBin[i] === "1" ? " is-on" : ""}" data-rx-flip="B:${7 - i}" type="button">
                      <span class="w">${wt}</span>
                      <span class="v">${bBin[i]}</span>
                    </button>`,
                  )
                  .join("")}
              </div>`
              : ""
          }`
          : ""
      }

      <div class="radix-base-grid" style="margin-top:8px">
        <div class="radix-base-pill"><span>DEC 10</span><strong>${r.displayDec}</strong></div>
        <div class="radix-base-pill"><span>BIN 2</span><strong>${fmtBin(rBin)}</strong></div>
        <div class="radix-base-pill"><span>OCT 8</span><strong>0o${r.val.toString(8)}</strong></div>
        <div class="radix-base-pill"><span>HEX 16</span><strong>${fmtHex(r.val)}</strong></div>
      </div>

      <div class="widget-footer-actions">
        <span class="formula-note">${escapeHtml(r.dropExpr)}</span>
        <button class="btn-subtle" data-rx-drop="1" type="button" style="min-height:26px;padding:3px 10px;font-size:11px">+ Jatuhkan ke Papan</button>
      </div>
    `;

    bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-mode]").forEach((b) => {
      b.addEventListener("click", () => {
        mode = (b.dataset.rxMode as "single" | "bitwise") ?? "single";
        render();
      });
    });
    bodyEl.querySelector<HTMLButtonElement>("[data-rx-sign]")?.addEventListener("click", () => {
      signed = !signed;
      render();
    });
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-zero]").forEach((b) => {
      b.addEventListener("click", () => {
        if (b.dataset.rxZero === "A") regA = 0;
        else regB = 0;
        render();
      });
    });
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-flip]").forEach((b) => {
      b.addEventListener("click", () => {
        const [reg, bitStr] = (b.dataset.rxFlip ?? "A:0").split(":");
        const mask = 1 << Number(bitStr);
        if (reg === "A") regA ^= mask;
        else regB ^= mask;
        render();
      });
    });
    bodyEl.querySelectorAll<HTMLButtonElement>("[data-rx-op]").forEach((b) => {
      b.addEventListener("click", () => {
        op = (b.dataset.rxOp as typeof op) ?? "XOR";
        render();
      });
    });
    bodyEl.querySelector<HTMLButtonElement>("[data-rx-drop]")?.addEventListener("click", () => {
      void host.dropScalarToBoard("", r.dropExpr, w);
    });
  };

  render();
}
