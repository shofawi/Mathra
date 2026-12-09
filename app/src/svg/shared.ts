// Helper dasar yang dipakai bersama oleh seluruh renderer SVG Mathra.

export function esc(s: string): string {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

let chartSvgUid = 0;

export function nextChartUid(prefix: string): string {
  chartSvgUid += 1;
  return `${prefix}_${chartSvgUid}`;
}

export function fmtStatNum(v: number, digits = 2): string {
  if (!Number.isFinite(v)) return "0";
  const r = Math.round(v);
  if (Math.abs(v - r) < 1e-9) return String(r);
  return v.toFixed(digits).replace(/\.?0+$/, "");
}

export function niceRulerStep(rawStep: number): number {
  if (!Number.isFinite(rawStep) || rawStep <= 0) return 1;
  const exp = Math.floor(Math.log10(rawStep));
  const base = Math.pow(10, exp);
  const frac = rawStep / base;
  if (frac <= 1.2) return 1 * base;
  if (frac <= 2.4) return 2 * base;
  if (frac <= 5.5) return 5 * base;
  return 10 * base;
}

export function formatRulerTick(v: number): string {
  if (Math.abs(v) < 1e-10) return "0";
  const sign = v < 0 ? "−" : "";
  const mag = Math.abs(v);
  const cleanNum = (n: number): string => {
    const r = Math.round(n);
    if (Math.abs(n - r) < 1e-6) return String(r);
    return n.toFixed(2).replace(/\.?0+$/, "");
  };
  if (mag >= 1e9) return `${sign}${mag.toExponential(1)}`;
  if (mag >= 1e6) return `${sign}${cleanNum(mag / 1e6)}jt`;
  if (mag >= 1e4) return `${sign}${cleanNum(mag / 1e3)}rb`;
  return `${sign}${cleanNum(mag)}`;
}
