// Utilitas papan klip lintas platform (Android, Linux Wayland/X11, browser) dan ekspor SVG ke PNG.
import {
  isTauriRuntime,
  readSystemClipboard,
  savePngFile,
  writeSystemClipboard,
} from "../bridge";
import { showToast } from "../ui/domUtils";

export type AndroidClipboardGlobal = {
  MathraAndroidClipboard?: {
    readText: () => string;
    writeText: (text: string) => boolean;
  };
  MathraAndroidStorage?: {
    savePngBase64: (fileName: string, base64Data: string) => string;
    saveMathraText: (fileName: string, content: string) => string;
  };
};

// Clipboard helper: tries Android native bridge, Linux wl-copy/xclip, then Web Clipboard API.
let internalClipboard = "";

/** Returns true when `raw` is wrapped as a standalone display/inline math block (`$$...$$`, `$...$`, `\[...\]`, `\(...\)`). */
export const isWrappedMathDelimiter = (raw: string): boolean => {
  const s = raw.trim();
  if (s.length < 3) return false;
  if (s.startsWith("$$") && s.endsWith("$$") && s.length > 4) {
    return !s.slice(2, -2).includes("$$");
  }
  if (s.startsWith("\\[") && s.endsWith("\\]") && s.length > 4) {
    return !s.slice(2, -2).includes("\\]");
  }
  if (s.startsWith("\\(") && s.endsWith("\\)") && s.length > 4) {
    return !s.slice(2, -2).includes("\\)");
  }
  if (s.startsWith("$") && s.endsWith("$") && !s.startsWith("$$") && s.length > 2) {
    return !/(?<!\\)\$/.test(s.slice(1, -1));
  }
  return false;
};

/** Checks whether `s` starts with `\mathbf{` and its matching `}` is the very last character. */
const unwrapOuterMathbf = (s: string): string => {
  if (!s.startsWith("\\mathbf{") || !s.endsWith("}")) return s;
  let depth = 0;
  for (let i = 7; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === "\\" && i + 1 < s.length) {
      i += 1;
      continue;
    }
    if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return i === s.length - 1 ? s.slice(8, -1).trim() : s;
      }
    }
  }
  return s;
};

/**
 * Normalizes pasted LaTeX / math expressions from browsers, PDFs, or AI chats for direct board
 * card creation without breaking plain text or unmatched `$`.
 */
export const normalizePastedMathLatex = (raw: string): string => {
  let s = raw.trim();
  if (!s) return "";

  // Peel outer math delimiters safely (up to 3 passes, e.g. `` `$\int x \, dx$` ``).
  for (let pass = 0; pass < 3; pass += 1) {
    const before = s;
    if (s.startsWith("`") && s.endsWith("`") && s.length > 2 && !s.slice(1, -1).includes("`")) {
      s = s.slice(1, -1).trim();
    } else if (s.startsWith("$$") && s.endsWith("$$") && s.length > 4 && !s.slice(2, -2).includes("$$")) {
      s = s.slice(2, -2).trim();
    } else if (
      s.startsWith("$") &&
      s.endsWith("$") &&
      !s.startsWith("$$") &&
      s.length > 2 &&
      !/(?<!\\)\$/.test(s.slice(1, -1))
    ) {
      s = s.slice(1, -1).trim();
    } else if (s.startsWith("\\[") && s.endsWith("\\]") && s.length > 4 && !s.slice(2, -2).includes("\\]")) {
      s = s.slice(2, -2).trim();
    } else if (s.startsWith("\\(") && s.endsWith("\\)") && s.length > 4 && !s.slice(2, -2).includes("\\)")) {
      s = s.slice(2, -2).trim();
    } else {
      const unwrapped = unwrapOuterMathbf(s);
      if (unwrapped !== s) s = unwrapped;
    }
    if (s === before) break;
  }

  return s
    .replace(/\r?\n+/g, " ")
    // Strip LaTeX display/style macros and spacing commands
    .replace(/\\(?:displaystyle|textstyle|scriptstyle|scriptscriptstyle)\b/g, " ")
    .replace(/\\(?:qquad|quad)\b/g, " ")
    .replace(/\\[,;:!]/g, " ")
    // Normalize differential notation: `\mathrm{d}x`, `\text{d}x`, `\mathrm{dx}` -> `dx`
    .replace(/\\(?:mathrm|text|operatorname)\{\s*d\s*\}\s*([A-Za-z])/g, "d$1")
    .replace(/\\(?:mathrm|text)\{\s*d([A-Za-z])\s*\}/g, "d$1")
    // Normalize common Unicode math symbols from browsers/WhatsApp/AI
    .replace(/[×✕⋅·]/g, "*")
    .replace(/[÷∶]/g, "/")
    .replace(/[−–—]/g, "-")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/⁴/g, "^4")
    .replace(/½/g, "(1/2)")
    .replace(/¼/g, "(1/4)")
    .replace(/¾/g, "(3/4)")
    .replace(/π/g, "pi")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√\s*(\d+(?:\.\d+)?)/g, "sqrt($1)")
    .replace(/\s+/g, " ")
    .trim();
};

export const isProseOrStepsText = (raw: string): boolean => {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (isWrappedMathDelimiter(trimmed)) return false;
  if (trimmed.includes("\n")) return true;
  if (/^\d+\.\s+[A-Za-z]/.test(trimmed)) return true;
  const words = trimmed.split(/\s+/).filter((w) => /^[A-Za-z]{3,}$/.test(w));
  return words.length >= 6;
};

export const copyTextToClipboard = async (text: string, toastMsg: string) => {
  const clean = text.trim();
  if (!clean) return;
  internalClipboard = clean;
  let wroteNative = false;
  try {
    const androidBridge = (window as unknown as AndroidClipboardGlobal).MathraAndroidClipboard;
    if (androidBridge?.writeText(clean)) {
      wroteNative = true;
    }
  } catch {
    // ignore outside Android WebView
  }
  if (!wroteNative && isTauriRuntime()) {
    try {
      await writeSystemClipboard(clean);
      wroteNative = true;
    } catch {
      // fall through to Web Clipboard API on Windows/macOS
    }
  }
  if (!wroteNative) {
    try {
      await navigator.clipboard.writeText(clean);
    } catch {
      // Keep internalClipboard available for in-app paste.
    }
  }
  showToast(toastMsg);
};

export const exportStepCardSvgToPng = async (cardEl: HTMLElement, rawTitle: string) => {
  const svgEl = cardEl.querySelector<SVGSVGElement>(
    ".svg-frame svg, .iv-stage svg, .human-svg-wrap svg, svg.human-svg, svg.math-svg",
  );
  if (!svgEl) {
    showToast("Tidak ada diagram SVG di kartu ini");
    return;
  }
  try {
    const rootStyle = getComputedStyle(document.documentElement);
    const getVar = (name: string, fallback: string) =>
      rootStyle.getPropertyValue(name).trim() || fallback;
    const bgHex = getVar("--surface-card", "#111827");
    const textHex = getVar("--ink-text", "#f8fafc");
    const indigoHex = getVar("--ink-indigo", textHex);
    const mutedHex = getVar("--ink-muted", "#94a3b8");
    const lineHex = getVar("--line", "#334155");
    const lineStrong = getVar("--line-strong", "#334155");
    const cyanHex = getVar("--vector-cyan", "#38bdf8");
    const cyanDark = getVar("--vector-cyan-dark", "#0284c7");
    const surfaceHex = getVar("--surface", "#1e293b");
    const paperHex = getVar("--paper", "#0f172a");
    // Replace double quotes with single quotes so SVG font-family attributes stay valid XML.
    const fontMono = getVar("--font-mono", "ui-monospace, monospace").replace(/"/g, "'");
    const fontSans = getVar("--font-sans", "system-ui, sans-serif").replace(/"/g, "'");

    const vb = svgEl.viewBox.baseVal;
    const rect = svgEl.getBoundingClientRect();
    const svgW = Math.max(240, Math.round(vb && vb.width > 0 ? vb.width : rect.width || 360));
    const svgH = Math.max(120, Math.round(vb && vb.height > 0 ? vb.height : rect.height || 200));

    const clone = svgEl.cloneNode(true) as SVGSVGElement;
    clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    clone.setAttribute("width", String(svgW));
    clone.setAttribute("height", String(svgH));
    const styleNode = document.createElementNS("http://www.w3.org/2000/svg", "style");
    styleNode.textContent = `
      text { font-family: ${fontMono}; }
      .svg-digit { fill: ${textHex}; font: 700 18px ${fontMono}; }
      .svg-digit-hl { fill: ${cyanHex}; font: 700 18px ${fontMono}; }
      .svg-op { fill: ${textHex}; font: 700 16px ${fontMono}; }
      .svg-rule { stroke: ${textHex}; stroke-width: 1.8; }
      .svg-quotient { fill: #10b981; font: 700 18px ${fontMono}; }
      .svg-minus { fill: #ef4444; font: 700 18px ${fontMono}; }
      .svg-rem-active { fill: #f59e0b; font: 700 18px ${fontMono}; }
      .svg-dimmed { opacity: 0.28; }
      .svg-step-hidden { opacity: 0; }
      .svg-step-done { opacity: 0.35; }
    `;
    clone.insertBefore(styleNode, clone.firstChild);

    let xml = new XMLSerializer().serializeToString(clone);
    xml = xml
      .replace(/var\(--ink-text\)/g, textHex)
      .replace(/var\(--ink-indigo\)/g, indigoHex)
      .replace(/var\(--ink-muted\)/g, mutedHex)
      .replace(/var\(--ink\)/g, textHex)
      .replace(/var\(--surface-elevated\)/g, bgHex)
      .replace(/var\(--surface-card\)/g, bgHex)
      .replace(/var\(--surface\)/g, surfaceHex)
      .replace(/var\(--paper\)/g, paperHex)
      .replace(/var\(--line-strong\)/g, lineStrong)
      .replace(/var\(--line\)/g, lineHex)
      .replace(/var\(--vector-cyan-dark\)/g, cyanDark)
      .replace(/var\(--vector-cyan\)/g, cyanHex)
      .replace(/var\(--font-mono\)/g, fontMono)
      .replace(/var\(--font-sans\)/g, fontSans);

    const loadSvgImage = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image();
        im.onload = () => resolve(im);
        im.onerror = () => reject(new Error("Gagal memuat SVG"));
        im.src = src;
      });

    const blob = new Blob([xml], { type: "image/svg+xml;charset=utf-8" });
    const blobUrlSvg = URL.createObjectURL(blob);
    let img: HTMLImageElement;
    try {
      img = await loadSvgImage(blobUrlSvg);
    } catch {
      img = await loadSvgImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`);
    } finally {
      URL.revokeObjectURL(blobUrlSvg);
    }

    const scale = 2;
    const pad = 24;
    const headerH = 38;
    const outW = Math.max(420, svgW + pad * 2);
    const outH = headerH + svgH + pad * 2;
    const c = document.createElement("canvas");
    c.width = outW * scale;
    c.height = outH * scale;
    const ctx = c.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);
    ctx.fillStyle = bgHex;
    ctx.fillRect(0, 0, outW, outH);
    ctx.fillStyle = textHex;
    ctx.font = `700 14px ${fontSans}`;
    ctx.fillText(rawTitle.slice(0, 64), pad, pad + 12);
    ctx.fillStyle = mutedHex;
    ctx.font = `600 11px ${fontSans}`;
    ctx.textAlign = "right";
    ctx.fillText("Mathra", outW - pad, pad + 12);
    ctx.textAlign = "left";
    const drawX = Math.round((outW - svgW) / 2);
    ctx.drawImage(img, drawX, headerH + pad, svgW, svgH);

    const slug = rawTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 36) || "visual";
    const fileName = `mathra-${slug}.png`;

    const dataUrl = c.toDataURL("image/png");

    // 1. Android native MediaStore Pictures/Mathra (appears directly in Gallery!)
    const androidStorage = (window as unknown as AndroidClipboardGlobal).MathraAndroidStorage;
    if (androidStorage && typeof androidStorage.savePngBase64 === "function") {
      const res = androidStorage.savePngBase64(fileName, dataUrl);
      if (res.startsWith("OK:")) {
        const savedPath = res.slice(3);
        showToast(`PNG tersimpan di ${savedPath}`);
        return;
      }
      if (res.startsWith("ERR:")) {
        showToast(`Gagal simpan PNG: ${res.slice(4)}`);
        return;
      }
    }

    // 2. Desktop Linux / Tauri native filesystem save (~/Gambar/Mathra or ~/Pictures/Mathra)
    if (isTauriRuntime()) {
      try {
        const savedPath = await savePngFile(fileName, dataUrl);
        if (savedPath) {
          showToast(`PNG tersimpan di ${savedPath}`);
          return;
        }
      } catch (err) {
        showToast(`Gagal simpan PNG: ${String(err)}`);
        return;
      }
    }

    // 3. Browser fallback (only when running in standalone web browser)
    const pngBlob = await new Promise<Blob | null>((resolve) => c.toBlob(resolve, "image/png"));
    if (pngBlob) {
      const blobUrl = URL.createObjectURL(pngBlob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 4000);
      showToast(`Gambar diunduh (${fileName})`);
      return;
    }

    const a = document.createElement("a");
    a.href = dataUrl;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    showToast(`Gambar diunduh (${fileName})`);
  } catch {
    showToast("Gagal mengekspor gambar PNG");
  }
};

export const readTextFromClipboard = async (): Promise<string> => {
  try {
    const androidText = (
      window as unknown as AndroidClipboardGlobal
    ).MathraAndroidClipboard?.readText()?.trim();
    if (androidText) {
      internalClipboard = androidText;
      return androidText;
    }
  } catch {
    // ignore
  }
  try {
    const sysText = (await readSystemClipboard()).trim();
    if (sysText) {
      internalClipboard = sysText;
      return sysText;
    }
  } catch {
    // ignore
  }
  try {
    const osText = (await navigator.clipboard.readText()).trim();
    if (osText) {
      internalClipboard = osText;
      return osText;
    }
  } catch {
    // WebView may restrict clipboard.readText(); fall back to internal Mathra clipboard.
  }
  return internalClipboard;
};
