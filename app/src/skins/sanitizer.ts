// Penyaring keamanan SVG ketat agar skin kustom dari pengguna aman dipakai di browser dan WebView.
import { MAX_SLOT_SVG_BYTES } from "./types";

const ALLOWED_TAGS = new Set([
  "svg",
  "g",
  "path",
  "circle",
  "rect",
  "line",
  "polygon",
  "polyline",
  "ellipse",
]);

const ALLOWED_ATTRS = new Set([
  "xmlns",
  "viewbox",
  "width",
  "height",
  "class",
  "d",
  "x",
  "y",
  "x1",
  "y1",
  "x2",
  "y2",
  "cx",
  "cy",
  "r",
  "rx",
  "ry",
  "points",
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-linecap",
  "stroke-linejoin",
  "stroke-dasharray",
  "opacity",
  "transform",
]);

export interface SanitizeSvgResult {
  ok: boolean;
  clean: string;
  blocked: string[];
  error?: string;
}

// Jalur fallback berbasis parser ringan saat berjalan di Node (tes unit tanpa DOMParser).
function sanitizeSvgFallback(raw: string): SanitizeSvgResult {
  const trimmed = raw.trim();
  if (!/^<svg\b[\s\S]*<\/svg>$/i.test(trimmed)) {
    return { ok: false, clean: "", blocked: [], error: "Elemen utama wajib berupa <svg>...</svg>." };
  }

  const blocked: string[] = [];
  // Hapus blok berbahaya beserta isinya lebih dulu.
  let out = trimmed.replace(/<(script|foreignObject|style|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, (_m, tag) => {
    blocked.push(`<${String(tag).toLowerCase()}>`);
    return "";
  });
  out = out.replace(/<!--[\s\S]*?-->/g, "");

  // Periksa setiap tag pembuka dan atributnya.
  out = out.replace(/<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)([^>]*)>/g, (_match, slash: string, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      if (!slash) blocked.push(`<${tag}>`);
      return "";
    }
    if (slash) return `</${tag}>`;

    const selfClose = /\/\s*$/.test(rawAttrs) ? " /" : "";
    const attrSource = rawAttrs.replace(/\/\s*$/, "");
    const keptAttrs: string[] = [];
    const attrRegex = /([a-zA-Z_:][a-zA-Z0-9_.:-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let m: RegExpExecArray | null;
    while ((m = attrRegex.exec(attrSource)) !== null) {
      const name = m[1].toLowerCase();
      const val = m[2] ?? m[3] ?? "";
      const lowVal = val.toLowerCase();
      const unsafe =
        name.startsWith("on") ||
        lowVal.includes("javascript:") ||
        lowVal.includes("data:") ||
        lowVal.includes("http:") ||
        lowVal.includes("https:") ||
        !ALLOWED_ATTRS.has(name);
      if (unsafe) {
        blocked.push(name);
        continue;
      }
      keptAttrs.push(`${m[1]}="${val.replace(/"/g, "&quot;")}"`);
    }
    return keptAttrs.length ? `<${tag} ${keptAttrs.join(" ")}${selfClose}>` : `<${tag}${selfClose}>`;
  });

  if (!/^<svg\b[\s\S]*<\/svg>$/i.test(out.trim())) {
    return { ok: false, clean: "", blocked, error: "Format XML SVG tidak valid." };
  }
  return { ok: true, clean: out.trim(), blocked };
}

export function sanitizeSlotSvg(raw: string): SanitizeSvgResult {
  if (typeof raw !== "string" || !raw.trim()) {
    return { ok: false, clean: "", blocked: [], error: "Isi SVG kosong." };
  }
  if (raw.length > MAX_SLOT_SVG_BYTES) {
    return { ok: false, clean: "", blocked: [], error: "Ukuran SVG melebihi batas 32 KB." };
  }

  if (typeof DOMParser === "undefined" || typeof XMLSerializer === "undefined") {
    return sanitizeSvgFallback(raw);
  }

  const doc = new DOMParser().parseFromString(raw.trim(), "image/svg+xml");
  if (doc.querySelector("parsererror")) {
    return { ok: false, clean: "", blocked: [], error: "Format XML SVG tidak valid." };
  }
  const root = doc.documentElement;
  if (!root || root.tagName.toLowerCase() !== "svg") {
    return { ok: false, clean: "", blocked: [], error: "Elemen utama wajib berupa <svg>." };
  }

  const blocked: string[] = [];
  const walk = (el: Element) => {
    const tag = el.tagName.toLowerCase();
    if (!ALLOWED_TAGS.has(tag)) {
      blocked.push(`<${tag}>`);
      el.remove();
      return;
    }
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const val = attr.value.toLowerCase();
      const unsafe =
        name.startsWith("on") ||
        val.includes("javascript:") ||
        val.includes("data:") ||
        val.includes("http:") ||
        val.includes("https:") ||
        !ALLOWED_ATTRS.has(name);
      if (unsafe) {
        blocked.push(name);
        el.removeAttribute(attr.name);
      }
    }
    for (const child of Array.from(el.children)) {
      walk(child);
    }
  };
  walk(root);

  return {
    ok: true,
    clean: new XMLSerializer().serializeToString(root),
    blocked,
  };
}
