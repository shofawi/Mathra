/**
 * Lightweight pure-Canvas2D / SVG 3D Solid Geometry engine for Mathra.
 * Zero WebGL / Three.js dependencies; runs 60fps on desktop and Android WebView.
 */

import {
  type SolidLengthUnit,
  fmtUnitNum,
  formatSolidAreaConversions,
  formatSolidVolumeConversions,
} from "./units";

export type { SolidLengthUnit };

export type SolidKind =
  | "cube"
  | "box"
  | "cylinder"
  | "cone"
  | "sphere"
  | "pyramid"
  | "prism";

export interface SolidParamDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  defaultVal: number;
}

export interface SolidSpec {
  kind: SolidKind;
  name: string;
  shortName: string;
  params: SolidParamDef[];
}

export interface SolidMetrics {
  volume: number;
  surfaceArea: number;
  extraLabel: string;
  extraValue: number;
  volumeLatex: string;
  areaLatex: string;
  extraLatex: string;
  volumeSubNote: string;
  areaSubNote: string;
  volumeLiters: number;
  volumeExprForBoard: string;
  areaExprForBoard: string;
  stepsLatex: { desc: string; latex: string }[];
}

export const SOLID_SPECS: Record<SolidKind, SolidSpec> = {
  cube: {
    kind: "cube",
    name: "Kubus",
    shortName: "Kubus",
    params: [{ key: "s", label: "Rusuk s", min: 1, max: 12, step: 0.5, defaultVal: 4 }],
  },
  box: {
    kind: "box",
    name: "Balok",
    shortName: "Balok",
    params: [
      { key: "p", label: "Panjang p", min: 1, max: 12, step: 0.5, defaultVal: 6 },
      { key: "l", label: "Lebar l", min: 1, max: 12, step: 0.5, defaultVal: 4 },
      { key: "t", label: "Tinggi t", min: 1, max: 12, step: 0.5, defaultVal: 3 },
    ],
  },
  cylinder: {
    kind: "cylinder",
    name: "Tabung",
    shortName: "Tabung",
    params: [
      { key: "r", label: "Jari-jari r", min: 0.5, max: 10, step: 0.5, defaultVal: 3 },
      { key: "t", label: "Tinggi t", min: 1, max: 12, step: 0.5, defaultVal: 6 },
    ],
  },
  cone: {
    kind: "cone",
    name: "Kerucut",
    shortName: "Kerucut",
    params: [
      { key: "r", label: "Jari-jari r", min: 0.5, max: 10, step: 0.5, defaultVal: 3 },
      { key: "t", label: "Tinggi t", min: 1, max: 12, step: 0.5, defaultVal: 4 },
    ],
  },
  sphere: {
    kind: "sphere",
    name: "Bola",
    shortName: "Bola",
    params: [{ key: "r", label: "Jari-jari r", min: 0.5, max: 10, step: 0.5, defaultVal: 3 }],
  },
  pyramid: {
    kind: "pyramid",
    name: "Limas Segiempat",
    shortName: "Limas",
    params: [
      { key: "p", label: "Panjang alas p", min: 1, max: 12, step: 0.5, defaultVal: 6 },
      { key: "l", label: "Lebar alas l", min: 1, max: 12, step: 0.5, defaultVal: 6 },
      { key: "t", label: "Tinggi t", min: 1, max: 12, step: 0.5, defaultVal: 4 },
    ],
  },
  prism: {
    kind: "prism",
    name: "Prisma Segitiga",
    shortName: "Prisma",
    params: [
      { key: "a", label: "Alas segitiga a", min: 1, max: 12, step: 0.5, defaultVal: 6 },
      { key: "ta", label: "Tinggi alas t_a", min: 1, max: 12, step: 0.5, defaultVal: 4 },
      { key: "tp", label: "Tinggi prisma t_p", min: 1, max: 12, step: 0.5, defaultVal: 7 },
    ],
  },
};

function fmt(v: number, digits = 2): string {
  return fmtUnitNum(v, digits);
}

export function defaultSolidParams(kind: SolidKind): Record<string, number> {
  const out: Record<string, number> = {};
  for (const p of SOLID_SPECS[kind].params) {
    out[p.key] = p.defaultVal;
  }
  return out;
}

export function computeSolidMetrics(
  kind: SolidKind,
  params: Record<string, number>,
  unit: SolidLengthUnit = "cm",
): SolidMetrics {
  const uTex = `\\text{${unit}}`;
  const u2Tex = `\\text{${unit}}^2`;
  const u3Tex = `\\text{${unit}}^3`;
  const attachUnits = (
    base: Omit<SolidMetrics, "volumeSubNote" | "areaSubNote" | "volumeLiters">,
  ): SolidMetrics => {
    const vConv = formatSolidVolumeConversions(base.volume, unit);
    const aConv = formatSolidAreaConversions(base.surfaceArea, unit);
    return {
      ...base,
      volumeSubNote: vConv.subNote,
      areaSubNote: aConv.subNote,
      volumeLiters: vConv.liters,
    };
  };

  if (kind === "cube") {
    const s = Math.max(0.01, params.s ?? 4);
    const vol = s * s * s;
    const area = 6 * s * s;
    const diag = s * Math.sqrt(3);
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Diagonal ruang",
      extraValue: diag,
      volumeLatex: `${fmt(vol, 3)}\\,${u3Tex}`,
      areaLatex: `${fmt(area, 3)}\\,${u2Tex}`,
      extraLatex: `${fmt(s)}\\sqrt{3} \\approx ${fmt(diag, 2)}\\,${uTex}`,
      volumeExprForBoard: `${fmt(s)}^3`,
      areaExprForBoard: `6 * ${fmt(s)}^2`,
      stepsLatex: [
        { desc: "Volume kubus", latex: `V = s^3 = ${fmt(s)}^3 = ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Luas permukaan", latex: `L = 6s^2 = 6(${fmt(s)}^2) = ${fmt(area, 3)}\\,${u2Tex}` },
        { desc: "Diagonal ruang", latex: `d = s\\sqrt{3} = ${fmt(s)}\\sqrt{3} \\approx ${fmt(diag, 3)}\\,${uTex}` },
      ],
    });
  }

  if (kind === "box") {
    const p = Math.max(0.01, params.p ?? 6);
    const l = Math.max(0.01, params.l ?? 4);
    const t = Math.max(0.01, params.t ?? 3);
    const vol = p * l * t;
    const area = 2 * (p * l + p * t + l * t);
    const diagSq = p * p + l * l + t * t;
    const diag = Math.sqrt(diagSq);
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Diagonal ruang",
      extraValue: diag,
      volumeLatex: `${fmt(vol, 3)}\\,${u3Tex}`,
      areaLatex: `${fmt(area, 3)}\\,${u2Tex}`,
      extraLatex: `\\sqrt{${fmt(diagSq, 2)}} \\approx ${fmt(diag, 2)}\\,${uTex}`,
      volumeExprForBoard: `${fmt(p)} * ${fmt(l)} * ${fmt(t)}`,
      areaExprForBoard: `2 * (${fmt(p)}*${fmt(l)} + ${fmt(p)}*${fmt(t)} + ${fmt(l)}*${fmt(t)})`,
      stepsLatex: [
        { desc: "Volume balok", latex: `V = p \\cdot l \\cdot t = ${fmt(p)} \\cdot ${fmt(l)} \\cdot ${fmt(t)} = ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Luas permukaan", latex: `L = 2(pl + pt + lt) = 2(${fmt(p * l)} + ${fmt(p * t)} + ${fmt(l * t)}) = ${fmt(area, 3)}\\,${u2Tex}` },
        { desc: "Diagonal ruang", latex: `d = \\sqrt{p^2+l^2+t^2} = \\sqrt{${fmt(diagSq, 2)}} \\approx ${fmt(diag, 3)}\\,${uTex}` },
      ],
    });
  }

  if (kind === "cylinder") {
    const r = Math.max(0.01, params.r ?? 3);
    const t = Math.max(0.01, params.t ?? 6);
    const volCoeff = r * r * t;
    const areaCoeff = 2 * r * (r + t);
    const selimutCoeff = 2 * r * t;
    const vol = Math.PI * volCoeff;
    const area = Math.PI * areaCoeff;
    const selimut = Math.PI * selimutCoeff;
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Luas selimut",
      extraValue: selimut,
      volumeLatex: `${fmt(volCoeff)}\\pi \\approx ${fmt(vol, 2)}\\,${u3Tex}`,
      areaLatex: `${fmt(areaCoeff)}\\pi \\approx ${fmt(area, 2)}\\,${u2Tex}`,
      extraLatex: `${fmt(selimutCoeff)}\\pi \\approx ${fmt(selimut, 2)}\\,${u2Tex}`,
      volumeExprForBoard: `pi * ${fmt(r)}^2 * ${fmt(t)}`,
      areaExprForBoard: `2 * pi * ${fmt(r)} * (${fmt(r)} + ${fmt(t)})`,
      stepsLatex: [
        { desc: "Volume tabung", latex: `V = \\pi r^2 t = \\pi(${fmt(r)}^2)(${fmt(t)}) = ${fmt(volCoeff)}\\pi \\approx ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Luas selimut", latex: `L_s = 2\\pi r t = 2\\pi(${fmt(r)})(${fmt(t)}) = ${fmt(selimutCoeff)}\\pi \\approx ${fmt(selimut, 3)}\\,${u2Tex}` },
        { desc: "Luas permukaan total", latex: `L = 2\\pi r(r + t) = ${fmt(areaCoeff)}\\pi \\approx ${fmt(area, 3)}\\,${u2Tex}` },
      ],
    });
  }

  if (kind === "cone") {
    const r = Math.max(0.01, params.r ?? 3);
    const t = Math.max(0.01, params.t ?? 4);
    const sSq = r * r + t * t;
    const s = Math.sqrt(sSq);
    const volCoeff = (r * r * t) / 3;
    const vol = Math.PI * volCoeff;
    const area = Math.PI * r * (r + s);
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Garis pelukis s",
      extraValue: s,
      volumeLatex: `${fmt(volCoeff, 2)}\\pi \\approx ${fmt(vol, 2)}\\,${u3Tex}`,
      areaLatex: `${fmt(r * (r + s), 2)}\\pi \\approx ${fmt(area, 2)}\\,${u2Tex}`,
      extraLatex: `\\sqrt{${fmt(sSq, 2)}} \\approx ${fmt(s, 2)}\\,${uTex}`,
      volumeExprForBoard: `(1/3) * pi * ${fmt(r)}^2 * ${fmt(t)}`,
      areaExprForBoard: `pi * ${fmt(r)} * (${fmt(r)} + sqrt(${fmt(r)}^2 + ${fmt(t)}^2))`,
      stepsLatex: [
        { desc: "Garis pelukis (Pythagoras)", latex: `s = \\sqrt{r^2 + t^2} = \\sqrt{${fmt(r)}^2 + ${fmt(t)}^2} = \\sqrt{${fmt(sSq, 2)}} \\approx ${fmt(s, 3)}\\,${uTex}` },
        { desc: "Volume kerucut", latex: `V = \\frac{1}{3}\\pi r^2 t = \\frac{1}{3}\\pi(${fmt(r)}^2)(${fmt(t)}) \\approx ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Luas permukaan", latex: `L = \\pi r(r + s) \\approx \\pi(${fmt(r)})(${fmt(r)} + ${fmt(s, 2)}) \\approx ${fmt(area, 3)}\\,${u2Tex}` },
      ],
    });
  }

  if (kind === "sphere") {
    const r = Math.max(0.01, params.r ?? 3);
    const volCoeff = (4 * r * r * r) / 3;
    const areaCoeff = 4 * r * r;
    const vol = Math.PI * volCoeff;
    const area = Math.PI * areaCoeff;
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Diameter",
      extraValue: 2 * r,
      volumeLatex: `${fmt(volCoeff, 2)}\\pi \\approx ${fmt(vol, 2)}\\,${u3Tex}`,
      areaLatex: `${fmt(areaCoeff, 2)}\\pi \\approx ${fmt(area, 2)}\\,${u2Tex}`,
      extraLatex: `${fmt(2 * r, 2)}\\,${uTex}`,
      volumeExprForBoard: `(4/3) * pi * ${fmt(r)}^3`,
      areaExprForBoard: `4 * pi * ${fmt(r)}^2`,
      stepsLatex: [
        { desc: "Volume bola", latex: `V = \\frac{4}{3}\\pi r^3 = \\frac{4}{3}\\pi(${fmt(r)}^3) = ${fmt(volCoeff, 2)}\\pi \\approx ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Luas permukaan bola", latex: `L = 4\\pi r^2 = 4\\pi(${fmt(r)}^2) = ${fmt(areaCoeff, 2)}\\pi \\approx ${fmt(area, 3)}\\,${u2Tex}` },
      ],
    });
  }

  if (kind === "pyramid") {
    const p = Math.max(0.01, params.p ?? 6);
    const l = Math.max(0.01, params.l ?? 6);
    const t = Math.max(0.01, params.t ?? 4);
    const vol = (p * l * t) / 3;
    const tp = Math.sqrt(t * t + (l / 2) * (l / 2));
    const tl = Math.sqrt(t * t + (p / 2) * (p / 2));
    const area = p * l + p * tp + l * tl;
    return attachUnits({
      volume: vol,
      surfaceArea: area,
      extraLabel: "Tinggi sisi tegak",
      extraValue: tp,
      volumeLatex: `${fmt(vol, 3)}\\,${u3Tex}`,
      areaLatex: `${fmt(area, 3)}\\,${u2Tex}`,
      extraLatex: `${fmt(tp, 2)}\\,${uTex}`,
      volumeExprForBoard: `(1/3) * ${fmt(p)} * ${fmt(l)} * ${fmt(t)}`,
      areaExprForBoard: `${fmt(p)}*${fmt(l)} + ${fmt(p)}*sqrt(${fmt(t)}^2 + (${fmt(l)}/2)^2) + ${fmt(l)}*sqrt(${fmt(t)}^2 + (${fmt(p)}/2)^2)`,
      stepsLatex: [
        { desc: "Volume limas segiempat", latex: `V = \\frac{1}{3} \\cdot p \\cdot l \\cdot t = \\frac{1}{3}(${fmt(p)})(${fmt(l)})(${fmt(t)}) = ${fmt(vol, 3)}\\,${u3Tex}` },
        { desc: "Tinggi segitiga sisi tegak", latex: `t_s = \\sqrt{t^2 + (l/2)^2} = \\sqrt{${fmt(t)}^2 + ${fmt(l / 2)}^2} \\approx ${fmt(tp, 3)}\\,${uTex}` },
        { desc: "Luas permukaan total", latex: `L = pl + p\\,t_{s1} + l\\,t_{s2} \\approx ${fmt(area, 3)}\\,${u2Tex}` },
      ],
    });
  }

  // prism (isosceles triangular prism)
  const a = Math.max(0.01, params.a ?? 6);
  const ta = Math.max(0.01, params.ta ?? 4);
  const tp = Math.max(0.01, params.tp ?? 7);
  const baseArea = 0.5 * a * ta;
  const side = Math.sqrt((a / 2) * (a / 2) + ta * ta);
  const perim = a + 2 * side;
  const vol = baseArea * tp;
  const area = 2 * baseArea + perim * tp;
  return attachUnits({
    volume: vol,
    surfaceArea: area,
    extraLabel: "Sisi miring alas",
    extraValue: side,
    volumeLatex: `${fmt(vol, 3)}\\,${u3Tex}`,
    areaLatex: `${fmt(area, 3)}\\,${u2Tex}`,
    extraLatex: `${fmt(side, 2)}\\,${uTex}`,
    volumeExprForBoard: `(1/2) * ${fmt(a)} * ${fmt(ta)} * ${fmt(tp)}`,
    areaExprForBoard: `${fmt(a)}*${fmt(ta)} + (${fmt(a)} + 2*sqrt((${fmt(a)}/2)^2 + ${fmt(ta)}^2)) * ${fmt(tp)}`,
    stepsLatex: [
      { desc: "Luas alas segitiga", latex: `L_{\\text{alas}} = \\frac{1}{2} a \\cdot t_a = \\frac{1}{2}(${fmt(a)})(${fmt(ta)}) = ${fmt(baseArea, 3)}\\,${u2Tex}` },
      { desc: "Volume prisma", latex: `V = L_{\\text{alas}} \\cdot t_p = ${fmt(baseArea, 3)} \\cdot ${fmt(tp)} = ${fmt(vol, 3)}\\,${u3Tex}` },
      { desc: "Luas permukaan total", latex: `L = 2L_{\\text{alas}} + K_{\\text{alas}} \\cdot t_p \\approx ${fmt(area, 3)}\\,${u2Tex}` },
    ],
  });
}

// ---------------------------------------------------------------------------
// 3D Projection Renderer on Canvas 2D (60fps, painter's sort, dashed back edges)
// ---------------------------------------------------------------------------

type Vec3 = [number, number, number];

interface FaceDef {
  verts: number[];
  tint?: string;
}

interface HelperLine {
  a: Vec3;
  b: Vec3;
  color: string;
  label: string;
  dashed?: boolean;
}

function rotate3D(v: Vec3, yaw: number, pitch: number): Vec3 {
  const cy = Math.cos(yaw);
  const sy = Math.sin(yaw);
  const cp = Math.cos(pitch);
  const sp = Math.sin(pitch);
  // Rotate around Y (yaw), then X (pitch)
  const x1 = v[0] * cy + v[2] * sy;
  const z1 = -v[0] * sy + v[2] * cy;
  const y2 = v[1] * cp - z1 * sp;
  const z2 = v[1] * sp + z1 * cp;
  return [x1, y2, z2];
}

function project(v: Vec3, cx: number, cy: number, scale: number): { x: number; y: number; z: number } {
  const persp = 1 / (1 - v[2] * 0.085);
  return {
    x: cx + v[0] * scale * persp,
    y: cy - v[1] * scale * persp,
    z: v[2],
  };
}

export interface Draw3DOptions {
  kind: SolidKind;
  params: Record<string, number>;
  yaw: number;
  pitch: number;
  showHelpers: boolean;
  dark: boolean;
}

export function drawSolid3D(canvas: HTMLCanvasElement, opts: Draw3DOptions): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const cssW = canvas.clientWidth || 320;
  const cssH = canvas.clientHeight || 220;
  if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssW, cssH);

  const cx = cssW * 0.5;
  const cy = cssH * 0.49;
  const { kind, params, yaw, pitch, showHelpers, dark } = opts;

  const edgeFront = dark ? "#67DAFF" : "#1D4ED8";
  const edgeBack = dark ? "rgba(148, 178, 228, 0.34)" : "rgba(25, 25, 68, 0.25)";
  const textCol = dark ? "#E6EDF8" : "#111333";

  // Subtle studio radial vignette + soft elliptical ground shadow under the 3D solid
  const drawGroundShadow = (rx: number, ry: number, offsetY: number) => {
    const sy = Math.min(cssH - 12, cy + offsetY);
    const sh = ctx.createRadialGradient(cx, sy, 2, cx, sy, rx);
    sh.addColorStop(0, dark ? "rgba(4, 8, 24, 0.58)" : "rgba(18, 28, 68, 0.17)");
    sh.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.save();
    ctx.translate(cx, sy);
    ctx.scale(1, ry / Math.max(1, rx));
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fillStyle = sh;
    ctx.fill();
    ctx.restore();
  };

  // Lambert shading color from normalized 3D face normal dot light direction
  const lightDir: Vec3 = [0.44, 0.72, 0.54]; // normalized (~1.00)
  const shadedFaceColor = (intensity: number, isFront: boolean): string => {
    const t = Math.max(0, Math.min(1, intensity));
    if (dark) {
      const alpha = isFront ? 0.14 + t * 0.34 : 0.04 + t * 0.07;
      const r = Math.round(28 + t * 72);
      const g = Math.round(135 + t * 92);
      const b = Math.round(215 + t * 40);
      return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
    }
    const alpha = isFront ? 0.15 + t * 0.32 : 0.04 + t * 0.06;
    const r = Math.round(24 + t * 56);
    const g = Math.round(126 + t * 88);
    const b = Math.round(220 + t * 35);
    return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
  };

  // Helper to draw a labeled measurement segment in 3D space
  const drawHelpers = (helpers: HelperLine[], scale: number) => {
    if (!showHelpers) return;
    for (const h of helpers) {
      const pa = project(rotate3D(h.a, yaw, pitch), cx, cy, scale);
      const pb = project(rotate3D(h.b, yaw, pitch), cx, cy, scale);
      ctx.save();
      if (h.dashed) ctx.setLineDash([4, 3]);
      ctx.strokeStyle = h.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      ctx.stroke();
      ctx.restore();

      const mx = (pa.x + pb.x) * 0.5;
      const my = (pa.y + pb.y) * 0.5;
      ctx.font = '700 11px ui-monospace, "JetBrains Mono", monospace';
      ctx.textAlign = "center";
      ctx.fillStyle = dark ? "rgba(15, 19, 43, 0.88)" : "rgba(255, 255, 255, 0.90)";
      const tw = ctx.measureText(h.label).width;
      ctx.fillRect(mx - tw * 0.5 - 4, my - 9, tw + 8, 15);
      ctx.fillStyle = h.color;
      ctx.fillText(h.label, mx, my + 2.5);
    }
  };

  // --- Curved solids: Sphere, Cylinder, Cone ---
  if (kind === "sphere") {
    const r = Math.max(0.5, params.r ?? 3);
    const scale = Math.min(cssW, cssH) * 0.34;
    const radPx = scale;

    drawGroundShadow(radPx * 0.96, radPx * 0.22, radPx * 1.06);

    // Rich 3D spherical lighting gradient + subtle top-left specular gleam
    const grad = ctx.createRadialGradient(
      cx - radPx * 0.34,
      cy - radPx * 0.36,
      radPx * 0.06,
      cx,
      cy,
      radPx,
    );
    grad.addColorStop(0, dark ? "rgba(165, 236, 255, 0.52)" : "rgba(125, 218, 255, 0.54)");
    grad.addColorStop(0.55, dark ? "rgba(42, 168, 235, 0.24)" : "rgba(29, 148, 228, 0.24)");
    grad.addColorStop(1, dark ? "rgba(10, 18, 52, 0.30)" : "rgba(22, 42, 112, 0.18)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radPx, 0, Math.PI * 2);
    ctx.fill();

    // Draw equator + two meridians rotated in 3D with front/back depth split
    const drawGreatCircle = (gen: (a: number) => Vec3) => {
      const N = 64;
      for (let i = 0; i < N; i++) {
        const a0 = (i / N) * Math.PI * 2;
        const a1 = ((i + 1) / N) * Math.PI * 2;
        const r0 = rotate3D(gen(a0), yaw, pitch);
        const r1 = rotate3D(gen(a1), yaw, pitch);
        const p0 = project(r0, cx, cy, scale);
        const p1 = project(r1, cx, cy, scale);
        const isFront = (r0[2] + r1[2]) * 0.5 >= 0;
        ctx.save();
        if (!isFront) ctx.setLineDash([3, 3]);
        ctx.strokeStyle = isFront ? edgeFront : edgeBack;
        ctx.lineWidth = isFront ? 1.5 : 1.05;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
        ctx.restore();
      }
    };
    drawGreatCircle((a) => [Math.cos(a), 0, Math.sin(a)]);
    drawGreatCircle((a) => [Math.cos(a), Math.sin(a), 0]);
    drawGreatCircle((a) => [0, Math.sin(a), Math.cos(a)]);

    // Outer silhouette
    ctx.strokeStyle = edgeFront;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(cx, cy, radPx, 0, Math.PI * 2);
    ctx.stroke();

    // Specular highlight dot
    ctx.fillStyle = dark ? "rgba(255, 255, 255, 0.34)" : "rgba(255, 255, 255, 0.55)";
    ctx.beginPath();
    ctx.arc(cx - radPx * 0.34, cy - radPx * 0.34, radPx * 0.11, 0, Math.PI * 2);
    ctx.fill();

    drawHelpers(
      [{ a: [0, 0, 0], b: [1, 0, 0], color: "#F59E0B", label: `r = ${fmt(r)}` }],
      scale,
    );
    return;
  }

  if (kind === "cylinder" || kind === "cone") {
    const r = Math.max(0.5, params.r ?? 3);
    const t = Math.max(0.5, params.t ?? (kind === "cone" ? 4 : 6));
    const maxDim = Math.max(r * 2, t, 1);
    const nr = (r / maxDim) * 1.45;
    const nh = (t / maxDim) * 1.65;
    const scale = Math.min(cssW, cssH) * 0.37;
    const N = 48;

    drawGroundShadow(nr * scale * 1.05, nr * scale * 0.28, nh * 0.5 * scale + 16);

    const ringPts = (yVal: number) =>
      Array.from({ length: N }, (_, i) => {
        const a = (i / N) * Math.PI * 2;
        const rot = rotate3D([Math.cos(a) * nr, yVal, Math.sin(a) * nr], yaw, pitch);
        return { rot, p: project(rot, cx, cy, scale) };
      });

    const bot = ringPts(-nh * 0.5);
    const top = kind === "cylinder" ? ringPts(nh * 0.5) : null;
    const apexRot = rotate3D([0, nh * 0.5, 0], yaw, pitch);
    const apex = project(apexRot, cx, cy, scale);

    // Silhouette tangents (min/max X on base ring)
    let leftIdx = 0;
    let rightIdx = 0;
    for (let i = 1; i < N; i++) {
      if (bot[i].p.x < bot[leftIdx].p.x) leftIdx = i;
      if (bot[i].p.x > bot[rightIdx].p.x) rightIdx = i;
    }

    // Subtle bottom base fill
    ctx.fillStyle = shadedFaceColor(0.25, false);
    ctx.beginPath();
    bot.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.p.x, pt.p.y) : ctx.lineTo(pt.p.x, pt.p.y)));
    ctx.closePath();
    ctx.fill();

    // Horizontal cylindrical/conical Lambert shading gradient across body
    const bodyGrad = ctx.createLinearGradient(
      bot[leftIdx].p.x,
      cy,
      bot[rightIdx].p.x,
      cy,
    );
    bodyGrad.addColorStop(0, dark ? "rgba(24, 112, 198, 0.16)" : "rgba(24, 108, 210, 0.14)");
    bodyGrad.addColorStop(0.32, dark ? "rgba(110, 224, 255, 0.42)" : "rgba(72, 196, 252, 0.40)");
    bodyGrad.addColorStop(0.75, dark ? "rgba(38, 152, 225, 0.24)" : "rgba(29, 148, 228, 0.22)");
    bodyGrad.addColorStop(1, dark ? "rgba(12, 32, 86, 0.28)" : "rgba(20, 48, 128, 0.18)");
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    if (top) {
      ctx.moveTo(bot[leftIdx].p.x, bot[leftIdx].p.y);
      ctx.lineTo(top[leftIdx].p.x, top[leftIdx].p.y);
      ctx.lineTo(top[rightIdx].p.x, top[rightIdx].p.y);
      ctx.lineTo(bot[rightIdx].p.x, bot[rightIdx].p.y);
    } else {
      ctx.moveTo(bot[leftIdx].p.x, bot[leftIdx].p.y);
      ctx.lineTo(apex.x, apex.y);
      ctx.lineTo(bot[rightIdx].p.x, bot[rightIdx].p.y);
    }
    ctx.closePath();
    ctx.fill();

    // Base ring (front solid, back dashed)
    const drawRing = (ring: { rot: Vec3; p: { x: number; y: number } }[], alwaysFront = false) => {
      for (let i = 0; i < N; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % N];
        const isFront = alwaysFront || (a.rot[2] + b.rot[2]) * 0.5 >= 0;
        ctx.save();
        if (!isFront) ctx.setLineDash([4, 3]);
        ctx.strokeStyle = isFront ? edgeFront : edgeBack;
        ctx.lineWidth = isFront ? 2 : 1.25;
        ctx.beginPath();
        ctx.moveTo(a.p.x, a.p.y);
        ctx.lineTo(b.p.x, b.p.y);
        ctx.stroke();
        ctx.restore();
      }
    };

    drawRing(bot, pitch < -0.15);
    if (top) {
      // Brighter lit top cap ellipse
      ctx.fillStyle = shadedFaceColor(0.88, true);
      ctx.beginPath();
      top.forEach((pt, i) => (i === 0 ? ctx.moveTo(pt.p.x, pt.p.y) : ctx.lineTo(pt.p.x, pt.p.y)));
      ctx.closePath();
      ctx.fill();
      drawRing(top, pitch >= -0.15);
    }

    // Side silhouette edges
    ctx.strokeStyle = edgeFront;
    ctx.lineWidth = 2.15;
    ctx.beginPath();
    if (top) {
      ctx.moveTo(bot[leftIdx].p.x, bot[leftIdx].p.y);
      ctx.lineTo(top[leftIdx].p.x, top[leftIdx].p.y);
      ctx.moveTo(bot[rightIdx].p.x, bot[rightIdx].p.y);
      ctx.lineTo(top[rightIdx].p.x, top[rightIdx].p.y);
    } else {
      ctx.moveTo(bot[leftIdx].p.x, bot[leftIdx].p.y);
      ctx.lineTo(apex.x, apex.y);
      ctx.moveTo(bot[rightIdx].p.x, bot[rightIdx].p.y);
      ctx.lineTo(apex.x, apex.y);
    }
    ctx.stroke();

    if (!top) {
      // Crisp apex dot on Cone
      ctx.fillStyle = edgeFront;
      ctx.beginPath();
      ctx.arc(apex.x, apex.y, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const helpers: HelperLine[] = [
      { a: [0, -nh * 0.5, 0], b: [nr, -nh * 0.5, 0], color: "#F59E0B", label: `r=${fmt(r)}` },
      { a: [0, -nh * 0.5, 0], b: [0, nh * 0.5, 0], color: "#10B981", label: `t=${fmt(t)}`, dashed: true },
    ];
    if (kind === "cone") {
      const s = Math.sqrt(r * r + t * t);
      helpers.push({
        a: [nr, -nh * 0.5, 0],
        b: [0, nh * 0.5, 0],
        color: "#A855F7",
        label: `s≈${fmt(s, 2)}`,
      });
    }
    drawHelpers(helpers, scale);
    return;
  }

  // --- Polyhedra: Cube, Box, Pyramid, Triangular Prism ---
  let verts: Vec3[] = [];
  let faces: FaceDef[] = [];
  let helpers: HelperLine[] = [];
  const scale = Math.min(cssW, cssH) * 0.31;

  if (kind === "cube" || kind === "box") {
    const p = Math.max(0.5, kind === "cube" ? (params.s ?? 4) : (params.p ?? 6));
    const l = Math.max(0.5, kind === "cube" ? (params.s ?? 4) : (params.l ?? 4));
    const t = Math.max(0.5, kind === "cube" ? (params.s ?? 4) : (params.t ?? 3));
    const maxD = Math.max(p, l, t, 1);
    const hx = (p / maxD) * 0.85;
    const hy = (t / maxD) * 0.85;
    const hz = (l / maxD) * 0.85;

    verts = [
      [-hx, -hy, -hz], // 0 back-bottom-left
      [hx, -hy, -hz],  // 1 back-bottom-right
      [hx, -hy, hz],   // 2 front-bottom-right
      [-hx, -hy, hz],  // 3 front-bottom-left
      [-hx, hy, -hz],  // 4 back-top-left
      [hx, hy, -hz],   // 5 back-top-right
      [hx, hy, hz],    // 6 front-top-right
      [-hx, hy, hz],   // 7 front-top-left
    ];
    faces = [
      { verts: [0, 1, 2, 3] }, // bottom
      { verts: [4, 7, 6, 5] }, // top
      { verts: [3, 2, 6, 7] }, // front
      { verts: [1, 0, 4, 5] }, // back
      { verts: [0, 3, 7, 4] }, // left
      { verts: [2, 1, 5, 6] }, // right
    ];
    helpers = [
      { a: [-hx, -hy, hz], b: [hx, -hy, hz], color: "#F59E0B", label: kind === "cube" ? `s=${fmt(p)}` : `p=${fmt(p)}` },
      { a: [hx, -hy, hz], b: [hx, -hy, -hz], color: "#10B981", label: kind === "cube" ? `s=${fmt(l)}` : `l=${fmt(l)}` },
      { a: [hx, -hy, -hz], b: [hx, hy, -hz], color: "#38BDF8", label: kind === "cube" ? `s=${fmt(t)}` : `t=${fmt(t)}` },
      { a: [-hx, -hy, hz], b: [hx, hy, -hz], color: "#A855F7", label: "d", dashed: true },
    ];
  } else if (kind === "pyramid") {
    const p = Math.max(0.5, params.p ?? 6);
    const l = Math.max(0.5, params.l ?? 6);
    const t = Math.max(0.5, params.t ?? 4);
    const maxD = Math.max(p, l, t, 1);
    const hx = (p / maxD) * 0.85;
    const hz = (l / maxD) * 0.85;
    const hh = (t / maxD) * 0.9;
    verts = [
      [-hx, -hh * 0.5, -hz],
      [hx, -hh * 0.5, -hz],
      [hx, -hh * 0.5, hz],
      [-hx, -hh * 0.5, hz],
      [0, hh * 0.95, 0],
    ];
    faces = [
      { verts: [0, 1, 2, 3] },
      { verts: [3, 2, 4] },
      { verts: [2, 1, 4] },
      { verts: [1, 0, 4] },
      { verts: [0, 3, 4] },
    ];
    helpers = [
      { a: [-hx, -hh * 0.5, hz], b: [hx, -hh * 0.5, hz], color: "#F59E0B", label: `p=${fmt(p)}` },
      { a: [hx, -hh * 0.5, hz], b: [hx, -hh * 0.5, -hz], color: "#38BDF8", label: `l=${fmt(l)}` },
      { a: [0, -hh * 0.5, 0], b: [0, hh * 0.95, 0], color: "#10B981", label: `t=${fmt(t)}`, dashed: true },
    ];
  } else {
    // Triangular prism
    const a = Math.max(0.5, params.a ?? 6);
    const ta = Math.max(0.5, params.ta ?? 4);
    const tp = Math.max(0.5, params.tp ?? 7);
    const maxD = Math.max(a, ta, tp, 1);
    const hx = (a / maxD) * 0.85;
    const hy = (ta / maxD) * 0.85;
    const hz = (tp / maxD) * 0.85;
    verts = [
      [-hx, -hy * 0.5, hz],
      [hx, -hy * 0.5, hz],
      [0, hy * 0.85, hz],
      [-hx, -hy * 0.5, -hz],
      [hx, -hy * 0.5, -hz],
      [0, hy * 0.85, -hz],
    ];
    faces = [
      { verts: [0, 1, 2] }, // front triangle
      { verts: [5, 4, 3] }, // back triangle
      { verts: [0, 3, 4, 1] }, // bottom
      { verts: [1, 4, 5, 2] }, // right slope
      { verts: [0, 2, 5, 3] }, // left slope
    ];
    helpers = [
      { a: [-hx, -hy * 0.5, hz], b: [hx, -hy * 0.5, hz], color: "#F59E0B", label: `a=${fmt(a)}` },
      { a: [0, -hy * 0.5, hz], b: [0, hy * 0.85, hz], color: "#10B981", label: `t_a=${fmt(ta)}`, dashed: true },
      { a: [hx, -hy * 0.5, hz], b: [hx, -hy * 0.5, -hz], color: "#38BDF8", label: `t_p=${fmt(tp)}` },
    ];
  }

  const rotated = verts.map((v) => rotate3D(v, yaw, pitch));
  const projected = rotated.map((v) => project(v, cx, cy, scale));

  // Soft studio ground shadow underneath polyhedron
  const maxProjY = Math.max(...projected.map((p) => p.y));
  const minProjX = Math.min(...projected.map((p) => p.x));
  const maxProjX = Math.max(...projected.map((p) => p.x));
  drawGroundShadow(Math.max(36, (maxProjX - minProjX) * 0.56), 14, maxProjY - cy + 12);

  // Compute face orientation (front vs back), Lambert lighting intensity, and depth
  const faceInfo = faces.map((f) => {
    const p0 = projected[f.verts[0]];
    const p1 = projected[f.verts[1]];
    const p2 = projected[f.verts[2]];
    const cross2d = (p1.x - p0.x) * (p2.y - p0.y) - (p1.y - p0.y) * (p2.x - p0.x);
    const front = cross2d < 0;

    // 3D rotated surface normal for Lambert shading
    const a = rotated[f.verts[0]];
    const b = rotated[f.verts[1]];
    const c = rotated[f.verts[2]];
    const ux = b[0] - a[0];
    const uy = b[1] - a[1];
    const uz = b[2] - a[2];
    const vx = c[0] - a[0];
    const vy = c[1] - a[1];
    const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    nx /= nLen;
    ny /= nLen;
    nz /= nLen;
    // Ensure normal faces camera for front faces so dot product is consistent
    if (nz < 0) {
      nx = -nx;
      ny = -ny;
      nz = -nz;
    }
    const lambert = Math.max(0.08, nx * lightDir[0] + ny * lightDir[1] + nz * lightDir[2]);
    const avgZ = f.verts.reduce((acc, idx) => acc + rotated[idx][2], 0) / f.verts.length;
    return { f, avgZ, front, lambert };
  });

  // Track which edges & vertices belong to at least one front-facing face
  const edgeMap = new Map<string, { u: number; v: number; front: boolean }>();
  const frontVerts = new Set<number>();
  for (const fi of faceInfo) {
    const vs = fi.f.verts;
    for (let i = 0; i < vs.length; i++) {
      const u = vs[i];
      const v = vs[(i + 1) % vs.length];
      if (fi.front) frontVerts.add(u);
      const key = u < v ? `${u}-${v}` : `${v}-${u}`;
      const prev = edgeMap.get(key);
      if (prev) {
        prev.front = prev.front || fi.front;
      } else {
        edgeMap.set(key, { u, v, front: fi.front });
      }
    }
  }

  // Draw Lambert-shaded faces back-to-front
  faceInfo.sort((a, b) => a.avgZ - b.avgZ);
  for (const fi of faceInfo) {
    ctx.fillStyle = shadedFaceColor(fi.lambert, fi.front);
    ctx.beginPath();
    fi.f.verts.forEach((idx, i) => {
      const p = projected[idx];
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fill();
  }

  // Draw back edges dashed first, then front edges solid
  for (const e of edgeMap.values()) {
    if (e.front) continue;
    const pa = projected[e.u];
    const pb = projected[e.v];
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = edgeBack;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
    ctx.restore();
  }
  for (const e of edgeMap.values()) {
    if (!e.front) continue;
    const pa = projected[e.u];
    const pb = projected[e.v];
    ctx.strokeStyle = edgeFront;
    ctx.lineWidth = 2.15;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(pa.x, pa.y);
    ctx.lineTo(pb.x, pb.y);
    ctx.stroke();
  }

  // Crisp glowing vertex dots on front corners
  for (const vIdx of frontVerts) {
    const p = projected[vIdx];
    ctx.fillStyle = dark ? "#B8EEFF" : "#1E40AF";
    ctx.beginPath();
    ctx.arc(p.x, p.y, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  drawHelpers(helpers, scale);

  // Keep canvas clean (HTML drag hint pill already sits at bottom-right)
  void textCol;
}

// ---------------------------------------------------------------------------
// 2D Unfolded Net (Jaring-jaring Bangun Ruang) SVG Renderer
// ---------------------------------------------------------------------------

export function renderSolidNetSvg(kind: SolidKind, params: Record<string, number>): string {
  const w = 360;
  const h = 216;
  const fillSide = "rgba(29, 168, 235, 0.20)";
  const fillBase = "rgba(16, 185, 129, 0.22)";
  const strokeSide = "var(--vector-cyan-dark)";
  const strokeBase = "var(--emerald)";
  const foldLine = (x1: number, y1: number, x2: number, y2: number) =>
    `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1.5" opacity="0.88"/>`;
  const netLegend = `<rect x="12" y="8" width="10" height="10" rx="2" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.2"/><text x="26" y="16.5" class="chart-tick">Alas/Tutup</text><rect x="94" y="8" width="10" height="10" rx="2" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.2"/><text x="108" y="16.5" class="chart-tick">Sisi tegak</text><line x1="172" y1="13" x2="188" y2="13" stroke="var(--amber)" stroke-dasharray="4 3" stroke-width="1.5"/><text x="192" y="16.5" class="chart-tick">Lipatan</text>`;

  if (kind === "cube") {
    const s = fmt(params.s ?? 4);
    const cell = 42;
    const ox = 92;
    const oy = 46;
    const rects: [number, number, boolean][] = [
      [1, 0, true], [0, 1, false], [1, 1, false], [2, 1, false], [3, 1, false], [1, 2, true],
    ];
    let body = netLegend;
    for (const [gx, gy, isBase] of rects) {
      const x = ox + gx * cell;
      const y = oy + gy * cell;
      body += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="2" fill="${isBase ? fillBase : fillSide}" stroke="${isBase ? strokeBase : strokeSide}" stroke-width="1.7"/>`;
      body += `<text x="${x + cell / 2}" y="${y + cell / 2 + 4}" text-anchor="middle" class="chart-tick">${s}×${s}</text>`;
    }
    body += foldLine(ox + cell, oy + cell, ox + 2 * cell, oy + cell);
    body += foldLine(ox + cell, oy + 2 * cell, ox + 2 * cell, oy + 2 * cell);
    body += foldLine(ox + cell, oy + cell, ox + cell, oy + 2 * cell);
    body += foldLine(ox + 2 * cell, oy + cell, ox + 2 * cell, oy + 2 * cell);
    body += foldLine(ox + 3 * cell, oy + cell, ox + 3 * cell, oy + 2 * cell);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">${body}<text x="${w / 2}" y="${h - 10}" text-anchor="middle" class="chart-label">Jaring-jaring Kubus (6 persegi ${s} × ${s})</text></svg>`;
  }

  if (kind === "box") {
    const p = Math.max(1, params.p ?? 6);
    const l = Math.max(1, params.l ?? 4);
    const t = Math.max(1, params.t ?? 3);
    const scale = Math.min(280 / (2 * (p + l)), 112 / (t + 2 * l));
    const pw = p * scale;
    const lw = l * scale;
    const th = t * scale;
    const ox = (w - (2 * pw + 2 * lw)) * 0.5;
    const oy = (h - 18 - (th + 2 * lw)) * 0.5 + lw + 6;
    let body = netLegend;
    const strip = [
      { x: ox, w: pw, lbl: `${fmt(p)}×${fmt(t)}` },
      { x: ox + pw, w: lw, lbl: `${fmt(l)}×${fmt(t)}` },
      { x: ox + pw + lw, w: pw, lbl: `${fmt(p)}×${fmt(t)}` },
      { x: ox + 2 * pw + lw, w: lw, lbl: `${fmt(l)}×${fmt(t)}` },
    ];
    for (const st of strip) {
      body += `<rect x="${st.x.toFixed(1)}" y="${oy.toFixed(1)}" width="${st.w.toFixed(1)}" height="${th.toFixed(1)}" rx="2" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>`;
      body += `<text x="${(st.x + st.w / 2).toFixed(1)}" y="${(oy + th / 2 + 4).toFixed(1)}" text-anchor="middle" class="chart-tick">${st.lbl}</text>`;
    }
    body += `<rect x="${ox.toFixed(1)}" y="${(oy - lw).toFixed(1)}" width="${pw.toFixed(1)}" height="${lw.toFixed(1)}" rx="2" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.7"/>`;
    body += `<rect x="${ox.toFixed(1)}" y="${(oy + th).toFixed(1)}" width="${pw.toFixed(1)}" height="${lw.toFixed(1)}" rx="2" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.7"/>`;
    body += foldLine(ox, oy, ox + pw, oy);
    body += foldLine(ox, oy + th, ox + pw, oy + th);
    body += foldLine(ox + pw, oy, ox + pw, oy + th);
    body += foldLine(ox + pw + lw, oy, ox + pw + lw, oy + th);
    body += foldLine(ox + 2 * pw + lw, oy, ox + 2 * pw + lw, oy + th);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">${body}<text x="${w / 2}" y="${h - 10}" text-anchor="middle" class="chart-label">Jaring-jaring Balok (p=${fmt(p)}, l=${fmt(l)}, t=${fmt(t)})</text></svg>`;
  }

  if (kind === "cylinder") {
    const r = params.r ?? 3;
    const t = params.t ?? 6;
    const circ = 2 * Math.PI * r;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">
      ${netLegend}
      <circle cx="180" cy="48" r="24" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      <text x="180" y="52" text-anchor="middle" class="chart-tick">r=${fmt(r)}</text>
      <rect x="70" y="72" width="220" height="66" rx="3" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
      ${foldLine(156, 72, 204, 72)}
      ${foldLine(156, 138, 204, 138)}
      <text x="180" y="102" text-anchor="middle" class="chart-label">Selimut 2πr × t</text>
      <text x="180" y="118" text-anchor="middle" class="chart-tick">${fmt(circ, 1)} × ${fmt(t)}</text>
      <circle cx="180" cy="162" r="24" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      <text x="180" y="166" text-anchor="middle" class="chart-tick">r=${fmt(r)}</text>
    </svg>`;
  }

  if (kind === "cone") {
    const r = params.r ?? 3;
    const t = params.t ?? 4;
    const s = Math.sqrt(r * r + t * t);
    const thetaDeg = Math.min(350, (r / s) * 360);
    const halfRad = ((thetaDeg * Math.PI) / 180) * 0.5;
    const R = 82;
    const cx = 180;
    const cy = 28;
    const x1 = cx - Math.sin(halfRad) * R;
    const y1 = cy + Math.cos(halfRad) * R;
    const x2 = cx + Math.sin(halfRad) * R;
    const y2 = cy + Math.cos(halfRad) * R;
    const large = thetaDeg > 180 ? 1 : 0;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">
      ${netLegend}
      <path d="M ${cx} ${cy} L ${x1.toFixed(1)} ${y1.toFixed(1)} A ${R} ${R} 0 ${large} 0 ${x2.toFixed(1)} ${y2.toFixed(1)} Z" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
      <text x="${cx}" y="${cy + 50}" text-anchor="middle" class="chart-label">Juring s ≈ ${fmt(s, 2)} (${thetaDeg.toFixed(0)}°)</text>
      <circle cx="${cx}" cy="156" r="28" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      <text x="${cx}" y="160" text-anchor="middle" class="chart-tick">Alas r=${fmt(r)}</text>
    </svg>`;
  }

  if (kind === "pyramid") {
    const p = fmt(params.p ?? 6);
    const l = fmt(params.l ?? 6);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">
      ${netLegend}
      <rect x="148" y="76" width="64" height="64" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      <text x="180" y="112" text-anchor="middle" class="chart-tick">${p}×${l}</text>
      <polygon points="148,76 212,76 180,30" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      <polygon points="148,140 212,140 180,186" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      <polygon points="148,76 148,140 98,108" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      <polygon points="212,76 212,140 262,108" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      ${foldLine(148, 76, 212, 76)}
      ${foldLine(148, 140, 212, 140)}
      ${foldLine(148, 76, 148, 140)}
      ${foldLine(212, 76, 212, 140)}
      <text x="180" y="206" text-anchor="middle" class="chart-label">Jaring-jaring Limas (1 alas + 4 segitiga)</text>
    </svg>`;
  }

  if (kind === "prism") {
    const a = fmt(params.a ?? 6);
    const tp = fmt(params.tp ?? 7);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">
      ${netLegend}
      <rect x="78" y="68" width="64" height="70" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      <rect x="142" y="68" width="76" height="70" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
      <rect x="218" y="68" width="64" height="70" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.6"/>
      <polygon points="142,68 218,68 180,28" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      <polygon points="142,138 218,138 180,178" fill="${fillBase}" stroke="${strokeBase}" stroke-width="1.8"/>
      ${foldLine(142, 68, 218, 68)}
      ${foldLine(142, 138, 218, 138)}
      ${foldLine(142, 68, 142, 138)}
      ${foldLine(218, 68, 218, 138)}
      <text x="180" y="107" text-anchor="middle" class="chart-tick">${a}×${tp}</text>
      <text x="180" y="204" text-anchor="middle" class="chart-label">Jaring-jaring Prisma Segitiga (2 segitiga + 3 sisi tegak)</text>
    </svg>`;
  }

  // Sphere has no flat isometric net; show 4-circle surface area visual (L = 4 π r²)
  const r = fmt(params.r ?? 3);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" class="chart-svg">
    <circle cx="72" cy="96" r="34" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
    <circle cx="144" cy="96" r="34" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
    <circle cx="216" cy="96" r="34" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
    <circle cx="288" cy="96" r="34" fill="${fillSide}" stroke="${strokeSide}" stroke-width="1.8"/>
    <text x="72" y="100" text-anchor="middle" class="chart-tick">πr²</text>
    <text x="144" y="100" text-anchor="middle" class="chart-tick">πr²</text>
    <text x="216" y="100" text-anchor="middle" class="chart-tick">πr²</text>
    <text x="288" y="100" text-anchor="middle" class="chart-tick">πr²</text>
    <text x="180" y="168" text-anchor="middle" class="chart-label">Bola tidak bisa dibentangkan rata: Luas = 4 lingkaran (r = ${r})</text>
  </svg>`;
}
