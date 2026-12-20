// Latar kosmik prosedural bersama untuk Sektor Latihan (Fixed Seed) dan Papan Utama Orbital (Offscreen Tile Cache).
import type { BoardCanvasPalette } from "../boardTheme";
import {
  type CosmicTileCache,
  resolveCosmicTileRes,
  sharedCosmicTileCache,
} from "./cosmicTileCache";

export const COSMIC_CHUNK_SIZE = 512;
export const COSMIC_MAX_NEBULA_RADIUS = 240;
export const COSMIC_MAX_LANDMARK_RADIUS = 120;
export const COSMIC_DEFAULT_WORLD_SEED = 0x4d415448;

export type CosmicLandmarkKind =
  | "mini_black_hole"
  | "pulsar"
  | "ringed_planet"
  | "dwarf_planet";

export interface SuperCellLandmarkSpec {
  kind: CosmicLandmarkKind;
  rx: number; // 0.25..0.75 dalam chunk
  ry: number; // 0.25..0.75 dalam chunk
  radius: number; // <= COSMIC_MAX_LANDMARK_RADIUS (120px)
  tiltRad: number;
}

export interface CosmicClearedPoint {
  xPct: number;
  yPct: number;
}

export interface CosmicInfiniteParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  originX: number;
  originY: number;
  scale: number;
  isDark: boolean;
  palette: BoardCanvasPalette | null;
  worldSeed?: number;
  includeLandmarks?: boolean;
  dpr?: number;
  tileCache?: CosmicTileCache;
  maxNewTilesPerFrame?: number;
}

export interface CosmicInfiniteDrawResult {
  hasPendingTiles: boolean;
  newTilesRasterized: number;
  cachedTilesDrawn: number;
}

interface NebulaPalette {
  dark: [string, string, string];
  light: [string, string, string];
}

// Palet kosmik atmosferik yang lembut agar kartu KaTeX di atasnya tetap kontras dan nyaman dibaca.
const NEBULA_PALETTES: NebulaPalette[] = [
  {
    dark: ["37, 99, 235", "99, 102, 241", "20, 184, 166"],
    light: ["56, 189, 248", "129, 140, 248", "45, 212, 191"],
  },
  {
    dark: ["99, 102, 241", "139, 92, 246", "56, 189, 248"],
    light: ["129, 140, 248", "167, 139, 250", "56, 189, 248"],
  },
  {
    dark: ["14, 116, 144", "59, 130, 246", "124, 58, 237"],
    light: ["34, 211, 238", "96, 165, 250", "167, 139, 250"],
  },
  {
    dark: ["59, 130, 246", "168, 85, 247", "217, 119, 6"],
    light: ["96, 165, 250", "192, 132, 252", "245, 158, 11"],
  },
  {
    dark: ["15, 118, 110", "37, 99, 235", "139, 92, 246"],
    light: ["45, 212, 191", "96, 165, 250", "129, 140, 248"],
  },
];

const DARK_STAR_RGB = [
  "248, 250, 252",
  "186, 230, 253",
  "147, 197, 253",
  "254, 240, 138",
  "253, 186, 116",
  "244, 180, 210",
];

const LIGHT_STAR_RGB = [
  "30, 41, 88",
  "3, 105, 161",
  "67, 56, 202",
  "161, 98, 7",
  "194, 65, 12",
  "157, 23, 77",
];

// Hash deterministik cepat untuk koordinat chunk 2D -> [0, 1).
export function hashChunk2D(cx: number, cy: number, worldSeed: number, salt: number): number {
  let n =
    Math.imul(cx | 0, 374761393) +
    Math.imul(cy | 0, 668265263) +
    Math.imul(worldSeed | 0, 2246822519) +
    Math.imul(salt | 0, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Kunci skala zoom latar kosmik pada rentang lembut [0.85, 1.15] agar jumlah chunk per frame selalu konstan.
export function clampCosmicZoom(scale: number, baseScale = 56): number {
  const safeBase = baseScale > 0 ? baseScale : 56;
  const raw = 0.85 + (scale / safeBase) * 0.15;
  return Math.max(0.85, Math.min(1.15, raw));
}

// Uji culling overscan berbasis bounding rect layar + buffer piksel.
export function isRectOutsideViewport(
  screenX: number,
  screenY: number,
  width: number,
  height: number,
  viewportW: number,
  viewportH: number,
  buffer = 350,
): boolean {
  const right = screenX + Math.max(0, width);
  const bottom = screenY + Math.max(0, height);
  return (
    right < -buffer ||
    screenX > viewportW + buffer ||
    bottom < -buffer ||
    screenY > viewportH + buffer
  );
}

function createMulberry32(seed: number): () => number {
  let state = (seed >>> 0) || 0x9e3779b9;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleGaussian(rng: () => number): number {
  const u1 = Math.max(1e-6, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

interface CachedSpaceGrad {
  width: number;
  height: number;
  isDark: boolean;
  grad: CanvasGradient;
}

const spaceGradientCache = new WeakMap<CanvasRenderingContext2D, CachedSpaceGrad>();

function drawSpaceGradient(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  isDark: boolean,
): void {
  let cached = spaceGradientCache.get(ctx);
  if (!cached || cached.width !== width || cached.height !== height || cached.isDark !== isDark) {
    const grad = ctx.createLinearGradient(0, 0, width * 0.35, height);
    if (isDark) {
      grad.addColorStop(0, "#090b1c");
      grad.addColorStop(0.55, "#070a18");
      grad.addColorStop(1, "#04060f");
    } else {
      grad.addColorStop(0, "#e6ebf1");
      grad.addColorStop(0.55, "#e2e8ef");
      grad.addColorStop(1, "#dde4ec");
    }
    cached = { width, height, isDark, grad };
    spaceGradientCache.set(ctx, cached);
  }
  ctx.fillStyle = cached.grad;
  ctx.fillRect(0, 0, width, height);
}

function drawVectorStarCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  rgb: string,
  alpha: number,
  eightPoint: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);

  // Halo tipis di pusat bintang
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, radius * 1.9);
  halo.addColorStop(0, `rgba(${rgb}, ${(alpha * 0.55).toFixed(3)})`);
  halo.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 1.9, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = `rgba(${rgb}, ${alpha.toFixed(3)})`;
  ctx.lineWidth = Math.max(0.8, radius * 0.16);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(-radius, 0);
  ctx.lineTo(radius, 0);
  ctx.moveTo(0, -radius);
  ctx.lineTo(0, radius);
  if (eightPoint) {
    const diag = radius * 0.62;
    ctx.moveTo(-diag, -diag);
    ctx.lineTo(diag, diag);
    ctx.moveTo(-diag, diag);
    ctx.lineTo(diag, -diag);
  }
  ctx.stroke();

  ctx.fillStyle = `rgba(${rgb}, ${Math.min(1, alpha + 0.18).toFixed(3)})`;
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(1.1, radius * 0.22), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// ============================================================================
// MODE A: FIXED SEED (SEKTOR LATIHAN)
// Lapis 0..2 pada Canvas 2D statis + Lapis 3..4 pada SVG interaktif.
// ============================================================================

export function drawCosmicCanvasFixed(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  seed: number,
  isDark: boolean,
  liteMode = false,
): void {
  const rng = createMulberry32(seed ^ 0x51a7c3d1);

  // Lapis 0: Gradasi ruang dasar
  drawSpaceGradient(ctx, width, height, isDark);

  const starPalette = isDark ? DARK_STAR_RGB : LIGHT_STAR_RGB;

  // Mode Ringan: gradasi ruang tenang + bintang statis minimalis tanpa awan nebula berat.
  if (liteMode) {
    const liteCount = 110;
    for (let i = 0; i < liteCount; i++) {
      const x = rng() * width;
      const y = rng() * height;
      const r = 0.6 + rng() * 0.9;
      const col = starPalette[Math.floor(rng() * starPalette.length)];
      const alpha = isDark ? 0.22 + rng() * 0.4 : 0.16 + rng() * 0.24;
      ctx.fillStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    return;
  }

  // Lapis 1: 3 sampai 5 awan nebula prosedural (tanpa planet atau lubang hitam palsu)
  const paletteIdx = Math.floor(rng() * NEBULA_PALETTES.length);
  const pal = NEBULA_PALETTES[paletteIdx];
  const nebulaColors = isDark ? pal.dark : pal.light;
  const cloudCount = 3 + Math.floor(rng() * 3);
  const minDim = Math.min(width, height);

  ctx.save();
  if (isDark) {
    ctx.globalCompositeOperation = "screen";
  }
  for (let i = 0; i < cloudCount; i++) {
    const cx = (0.1 + rng() * 0.8) * width;
    const cy = (0.12 + rng() * 0.76) * height;
    const radius = Math.min(340, Math.max(150, minDim * (0.28 + rng() * 0.22)));
    const rgb = nebulaColors[i % nebulaColors.length];
    const peakAlpha = isDark ? 0.15 + rng() * 0.08 : 0.1 + rng() * 0.05;
    const midAlpha = peakAlpha * 0.42;

    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    grad.addColorStop(0, `rgba(${rgb}, ${peakAlpha.toFixed(3)})`);
    grad.addColorStop(0.5, `rgba(${rgb}, ${midAlpha.toFixed(3)})`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Lapis 2A: Micro-starfield merata (320 sampai 420 bintang mikro)
  const microCount = 320 + Math.floor(rng() * 101);
  for (let i = 0; i < microCount; i++) {
    const x = rng() * width;
    const y = rng() * height;
    const r = 0.5 + rng() * 1.0;
    const col = starPalette[Math.floor(rng() * starPalette.length)];
    const alpha = isDark ? 0.24 + rng() * 0.56 : 0.18 + rng() * 0.34;
    ctx.fillStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lapis 2B: 2 sampai 3 gugus bintang sebaran Gaussian
  const clusterCount = 2 + Math.floor(rng() * 2);
  for (let c = 0; c < clusterCount; c++) {
    const cx = (0.14 + rng() * 0.72) * width;
    const cy = (0.16 + rng() * 0.68) * height;
    const spread = Math.max(44, minDim * (0.075 + rng() * 0.045));
    const starsInCluster = 24 + Math.floor(rng() * 18);
    const tint = starPalette[c % 3];

    for (let s = 0; s < starsInCluster; s++) {
      const sx = cx + sampleGaussian(rng) * spread;
      const sy = cy + sampleGaussian(rng) * spread;
      if (sx < -4 || sx > width + 4 || sy < -4 || sy > height + 4) continue;
      const r = 0.55 + rng() * 0.85;
      const alpha = isDark ? 0.3 + rng() * 0.5 : 0.2 + rng() * 0.32;
      ctx.fillStyle = `rgba(${tint}, ${alpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(sx, sy, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Tanda silang koordinat sangat tipis sebagai bingkai ruang instrumen
  const step = 112;
  ctx.strokeStyle = isDark ? "rgba(148, 178, 228, 0.08)" : "rgba(30, 58, 138, 0.09)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = step * 0.5; x < width; x += step) {
    const sx = Math.floor(x) + 0.5;
    for (let y = step * 0.5; y < height; y += step) {
      const sy = Math.floor(y) + 0.5;
      ctx.moveTo(sx - 2.5, sy);
      ctx.lineTo(sx + 2.5, sy);
      ctx.moveTo(sx, sy - 2.5);
      ctx.lineTo(sx, sy + 2.5);
    }
  }
  ctx.stroke();
}

export function buildCosmicSvgOverlay(
  seed: number,
  width: number,
  height: number,
  isDark: boolean,
  clearedPoints: CosmicClearedPoint[] = [],
): string {
  const w = Math.max(320, Math.round(width));
  const h = Math.max(240, Math.round(height));
  const rng = createMulberry32(seed ^ 0x2c1b3c6d);

  const starStroke = isDark ? "#e0f2fe" : "#1e3a8a";
  const novaAccent = isDark ? "#fde68a" : "#b45309";
  const orbitStroke = isDark ? "rgba(148, 178, 228, 0.12)" : "rgba(30, 58, 138, 0.12)";

  // Lapis 4A: 2 jejak orbit elips samar
  const orbitParts: string[] = [];
  for (let i = 0; i < 2; i++) {
    const cx = Math.round((0.2 + rng() * 0.6) * w);
    const cy = Math.round((0.22 + rng() * 0.56) * h);
    const rx = Math.round(w * (0.24 + rng() * 0.18));
    const ry = Math.round(h * (0.14 + rng() * 0.14));
    const rot = Math.round(-22 + rng() * 44);
    orbitParts.push(
      `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${orbitStroke}" stroke-width="1" stroke-dasharray="4 7" />`,
    );
  }

  // Lapis 3: 18 bintang vektor tajam (4-titik Diamond & 8-titik Nova)
  const stars: Array<{ x: number; y: number; xPct: number; yPct: number; size: number; isNova: boolean; delay: number; dur: number }> = [];
  const starCount = 18;
  for (let i = 0; i < starCount; i++) {
    const xPct = 6 + rng() * 88;
    const yPct = 10 + rng() * 80;
    const x = Number(((xPct / 100) * w).toFixed(1));
    const y = Number(((yPct / 100) * h).toFixed(1));
    const isNova = i % 4 === 0;
    const size = Number((isNova ? 7.5 + rng() * 4.5 : 4.5 + rng() * 3.5).toFixed(1));
    const delay = Number((rng() * 5.2).toFixed(2));
    const dur = Number((2.8 + rng() * 3.0).toFixed(2));
    stars.push({ x, y, xPct, yPct, size, isNova, delay, dur });
  }

  // Lapis 4B: Rasi bintang putus-putus tipis (menghubungkan bintang yang berdekatan)
  const lineParts: string[] = [];
  const usedPairs = new Set<string>();
  const maxConstellationDist = Math.min(w, h) * 0.28;
  for (let i = 0; i < stars.length; i++) {
    let bestJ = -1;
    let bestD = maxConstellationDist;
    for (let j = i + 1; j < stars.length; j++) {
      const d = Math.hypot(stars[i].x - stars[j].x, stars[i].y - stars[j].y);
      if (d > 48 && d < bestD) {
        bestD = d;
        bestJ = j;
      }
    }
    if (bestJ === -1) continue;
    const key = `${i}_${bestJ}`;
    if (usedPairs.has(key)) continue;
    usedPairs.add(key);

    const s1 = stars[i];
    const s2 = stars[bestJ];
    const midXPct = (s1.xPct + s2.xPct) * 0.5;
    const midYPct = (s1.yPct + s2.yPct) * 0.5;
    const isLit = clearedPoints.some((pt) => Math.hypot(pt.xPct - midXPct, pt.yPct - midYPct) <= 24);

    lineParts.push(
      `<line class="cosmic-constellation-line${isLit ? " is-lit" : ""}" x1="${s1.x}" y1="${s1.y}" x2="${s2.x}" y2="${s2.y}" />`,
    );
  }

  const starParts = stars.map((s) => {
    const color = s.isNova ? novaAccent : starStroke;
    const r = s.size;
    const ir = Number((r * 0.24).toFixed(1));
    const diamondPath = `M ${s.x} ${(s.y - r).toFixed(1)} L ${(s.x + ir).toFixed(1)} ${(s.y - ir).toFixed(1)} L ${(s.x + r).toFixed(1)} ${s.y} L ${(s.x + ir).toFixed(1)} ${(s.y + ir).toFixed(1)} L ${s.x} ${(s.y + r).toFixed(1)} L ${(s.x - ir).toFixed(1)} ${(s.y + ir).toFixed(1)} L ${(s.x - r).toFixed(1)} ${s.y} L ${(s.x - ir).toFixed(1)} ${(s.y - ir).toFixed(1)} Z`;
    const diag = Number((r * 0.62).toFixed(1));
    const rays = s.isNova
      ? `<line x1="${(s.x - diag).toFixed(1)}" y1="${(s.y - diag).toFixed(1)}" x2="${(s.x + diag).toFixed(1)}" y2="${(s.y + diag).toFixed(1)}" stroke="${color}" stroke-width="1" stroke-opacity="0.72" stroke-linecap="round" /><line x1="${(s.x - diag).toFixed(1)}" y1="${(s.y + diag).toFixed(1)}" x2="${(s.x + diag).toFixed(1)}" y2="${(s.y - diag).toFixed(1)}" stroke="${color}" stroke-width="1" stroke-opacity="0.72" stroke-linecap="round" />`
      : "";
    const cls = s.isNova ? "cosmic-vstar is-nova" : "cosmic-vstar is-diamond";
    return `<g class="${cls}" style="animation-delay:-${s.delay}s;animation-duration:${s.dur}s">${rays}<path d="${diamondPath}" fill="${color}" /></g>`;
  });

  return `<svg class="cosmic-overlay-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <g class="cosmic-orbits">${orbitParts.join("")}</g>
    <g class="cosmic-constellations">${lineParts.join("")}</g>
    <g class="cosmic-vstars">${starParts.join("")}</g>
  </svg>`;
}

// ============================================================================
// MODE B: INFINITE CHUNK + PARALLAX (PAPAN UTAMA GAYA ORBITAL)
// Seluruh 5 lapis digambar langsung pada Canvas 2D Layer 1 tanpa churn DOM.
// ============================================================================

// Super-Cell Gating (2x2 chunk = 1024x1024 px): maksimal 1 landmark langka per super-cell agar tidak pernah berdempetan.
export function pickSuperCellLandmark(
  cx: number,
  cy: number,
  worldSeed = COSMIC_DEFAULT_WORLD_SEED,
): SuperCellLandmarkSpec | null {
  const sx = Math.floor(cx / 2);
  const sy = Math.floor(cy / 2);
  const spawnRoll = hashChunk2D(sx, sy, worldSeed, 701);
  if (spawnRoll > 0.45) return null;

  const subCell = Math.floor(hashChunk2D(sx, sy, worldSeed, 709) * 4);
  const targetCx = sx * 2 + (subCell & 1);
  const targetCy = sy * 2 + ((subCell >> 1) & 1);
  if (cx !== targetCx || cy !== targetCy) return null;

  const kinds: CosmicLandmarkKind[] = [
    "mini_black_hole",
    "pulsar",
    "ringed_planet",
    "dwarf_planet",
  ];
  const kind = kinds[Math.floor(hashChunk2D(sx, sy, worldSeed, 719) * kinds.length)];
  const rx = 0.25 + hashChunk2D(sx, sy, worldSeed, 727) * 0.5;
  const ry = 0.25 + hashChunk2D(sx, sy, worldSeed, 733) * 0.5;
  const radius = Math.min(
    COSMIC_MAX_LANDMARK_RADIUS,
    Math.round(42 + hashChunk2D(sx, sy, worldSeed, 739) * 58),
  );
  const tiltRad = (-0.42 + hashChunk2D(sx, sy, worldSeed, 743) * 0.84);

  return { kind, rx, ry, radius, tiltRad };
}

function drawCosmicLandmarkCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  spec: SuperCellLandmarkSpec,
  zoom: number,
  isDark: boolean,
): void {
  const r = Math.min(COSMIC_MAX_LANDMARK_RADIUS, spec.radius * zoom);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spec.tiltRad);

  if (spec.kind === "mini_black_hole") {
    const glow = ctx.createRadialGradient(0, 0, r * 0.16, 0, 0, r);
    if (isDark) {
      glow.addColorStop(0, "rgba(251, 191, 36, 0.26)");
      glow.addColorStop(0.55, "rgba(234, 88, 12, 0.12)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    } else {
      glow.addColorStop(0, "rgba(180, 83, 9, 0.16)");
      glow.addColorStop(0.6, "rgba(30, 58, 138, 0.08)");
      glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    }
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.34)" : "rgba(180, 83, 9, 0.24)";
    ctx.lineWidth = Math.max(1.4, r * 0.055);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.82, r * 0.24, 0, 0, Math.PI * 2);
    ctx.stroke();

    // Tinta astronomi navy lembut di tema terang (hindari bercak hitam pekat).
    ctx.fillStyle = isDark ? "rgba(5, 7, 18, 0.78)" : "rgba(25, 34, 78, 0.24)";
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.kind === "pulsar") {
    const beam = ctx.createLinearGradient(-r, 0, r, 0);
    const beamRgb = isDark ? "125, 211, 252" : "3, 105, 161";
    beam.addColorStop(0, `rgba(${beamRgb}, 0)`);
    beam.addColorStop(0.5, `rgba(${beamRgb}, ${isDark ? "0.32" : "0.22"})`);
    beam.addColorStop(1, `rgba(${beamRgb}, 0)`);
    ctx.strokeStyle = beam;
    ctx.lineWidth = Math.max(1.8, r * 0.08);
    ctx.beginPath();
    ctx.moveTo(-r, 0);
    ctx.lineTo(r, 0);
    ctx.stroke();

    ctx.strokeStyle = isDark ? "rgba(186, 230, 253, 0.22)" : "rgba(30, 58, 138, 0.18)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.42, r * 0.16, Math.PI * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = isDark ? "rgba(224, 242, 254, 0.58)" : "rgba(3, 105, 161, 0.36)";
    ctx.beginPath();
    ctx.arc(0, 0, Math.max(2.6, r * 0.1), 0, Math.PI * 2);
    ctx.fill();
  } else if (spec.kind === "ringed_planet") {
    const bodyR = r * 0.36;
    ctx.strokeStyle = isDark ? "rgba(147, 197, 253, 0.26)" : "rgba(30, 58, 138, 0.2)";
    ctx.lineWidth = Math.max(1.5, r * 0.05);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.78, r * 0.22, 0, 0, Math.PI * 2);
    ctx.stroke();

    const bodyGrad = ctx.createRadialGradient(-bodyR * 0.3, -bodyR * 0.3, bodyR * 0.1, 0, 0, bodyR);
    if (isDark) {
      bodyGrad.addColorStop(0, "rgba(147, 197, 253, 0.34)");
      bodyGrad.addColorStop(1, "rgba(30, 41, 88, 0.42)");
    } else {
      bodyGrad.addColorStop(0, "rgba(59, 130, 246, 0.2)");
      bodyGrad.addColorStop(1, "rgba(30, 58, 138, 0.24)");
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
    ctx.fill();
  } else {
    const bodyR = r * 0.28;
    const bodyGrad = ctx.createRadialGradient(-bodyR * 0.3, -bodyR * 0.3, bodyR * 0.1, 0, 0, bodyR);
    if (isDark) {
      bodyGrad.addColorStop(0, "rgba(253, 186, 116, 0.28)");
      bodyGrad.addColorStop(1, "rgba(67, 56, 202, 0.32)");
    } else {
      bodyGrad.addColorStop(0, "rgba(217, 119, 6, 0.18)");
      bodyGrad.addColorStop(1, "rgba(67, 56, 202, 0.16)");
    }
    ctx.fillStyle = bodyGrad;
    ctx.beginPath();
    ctx.arc(0, 0, bodyR, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.18)" : "rgba(180, 83, 9, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, bodyR * 1.65, -0.5, 1.3);
    ctx.stroke();
  }

  ctx.restore();
}

/** Clears the shared offscreen cosmic tile cache (called on theme switch or Acak Latar). */
export function clearCosmicTileCache(): void {
  sharedCosmicTileCache.clear();
}

/** Draws a soft atmospheric nebula cloud that fades smoothly to alpha 0 (band-free in Light Mode). */
function drawSoftAtmosphericNebula(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  radius: number,
  rgbOuter: string,
  rgbInner: string,
  peakAlpha: number,
  wispDx: number,
  wispDy: number,
  isDark: boolean,
): void {
  if (!isDark) {
    // Light Mode anti-banding: single wide, ultra-gentle 3-stop wash avoids 8-bit concentric rings on #e6ebf1.
    const wideR = radius * 1.2;
    const washGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, wideR);
    washGrad.addColorStop(0, `rgba(${rgbOuter}, ${peakAlpha.toFixed(4)})`);
    washGrad.addColorStop(0.55, `rgba(${rgbInner}, ${(peakAlpha * 0.36).toFixed(4)})`);
    washGrad.addColorStop(1, `rgba(${rgbInner}, 0)`);
    ctx.fillStyle = washGrad;
    ctx.beginPath();
    ctx.arc(sx, sy, wideR, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Dark Mode: 5-stop wide outer atmospheric veil + soft offset inner cosmic wisp.
  const outerGrad = ctx.createRadialGradient(sx, sy, 0, sx, sy, radius);
  outerGrad.addColorStop(0, `rgba(${rgbOuter}, ${peakAlpha.toFixed(4)})`);
  outerGrad.addColorStop(0.26, `rgba(${rgbOuter}, ${(peakAlpha * 0.68).toFixed(4)})`);
  outerGrad.addColorStop(0.52, `rgba(${rgbOuter}, ${(peakAlpha * 0.34).toFixed(4)})`);
  outerGrad.addColorStop(0.78, `rgba(${rgbOuter}, ${(peakAlpha * 0.1).toFixed(4)})`);
  outerGrad.addColorStop(1, `rgba(${rgbOuter}, 0)`);
  ctx.fillStyle = outerGrad;
  ctx.beginPath();
  ctx.arc(sx, sy, radius, 0, Math.PI * 2);
  ctx.fill();

  const innerR = radius * 0.62;
  const innerPeak = peakAlpha * 0.62;
  const ix = sx + wispDx;
  const iy = sy + wispDy;
  const innerGrad = ctx.createRadialGradient(ix, iy, 0, ix, iy, innerR);
  innerGrad.addColorStop(0, `rgba(${rgbInner}, ${innerPeak.toFixed(4)})`);
  innerGrad.addColorStop(0.38, `rgba(${rgbInner}, ${(innerPeak * 0.45).toFixed(4)})`);
  innerGrad.addColorStop(0.75, `rgba(${rgbInner}, ${(innerPeak * 0.12).toFixed(4)})`);
  innerGrad.addColorStop(1, `rgba(${rgbInner}, 0)`);
  ctx.fillStyle = innerGrad;
  ctx.beginPath();
  ctx.arc(ix, iy, innerR, 0, Math.PI * 2);
  ctx.fill();
}

/**
 * Deterministically rasterizes one `512×512` cosmic tile `(cx, cy)` with 3×3 neighbor sampling
 * for nebulae and rare planets so clouds and rings never clip at tile boundaries.
 */
export function rasterizeCosmicTile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  worldSeed: number,
  isDark: boolean,
  includeLandmarks: boolean,
): void {
  const S = COSMIC_CHUNK_SIZE;
  const starPalette = isDark ? DARK_STAR_RGB : LIGHT_STAR_RGB;
  const seedPalOffset = Math.abs(worldSeed | 0) % NEBULA_PALETTES.length;

  // Lapis 1: Nebula atmosferik lembut dengan 3x3 neighbor sampling (0 garis sambungan)
  ctx.save();
  if (isDark) {
    ctx.globalCompositeOperation = "screen";
  }
  for (let ny = cy - 1; ny <= cy + 1; ny++) {
    for (let nx = cx - 1; nx <= cx + 1; nx++) {
      const chance = hashChunk2D(nx, ny, worldSeed, 11);
      if (chance > 0.62) continue;

      const palIdx =
        (Math.floor(hashChunk2D(nx, ny, worldSeed, 17) * NEBULA_PALETTES.length) + seedPalOffset) %
        NEBULA_PALETTES.length;
      const colors = isDark ? NEBULA_PALETTES[palIdx].dark : NEBULA_PALETTES[palIdx].light;
      const puffCount = chance < 0.24 ? 2 : 1;
      const ox = (nx - cx) * S;
      const oy = (ny - cy) * S;

      for (let p = 0; p < puffCount; p++) {
        const salt = 31 + p * 19;
        const rx = hashChunk2D(nx, ny, worldSeed, salt);
        const ry = hashChunk2D(nx, ny, worldSeed, salt + 3);
        const rFrac = hashChunk2D(nx, ny, worldSeed, salt + 7);
        const colIdx = Math.floor(hashChunk2D(nx, ny, worldSeed, salt + 11) * colors.length);
        const colIdx2 = (colIdx + 1) % colors.length;

        const sx = ox + rx * S;
        const sy = oy + ry * S;
        const radius = Math.min(228, 128 + rFrac * 100);
        if (sx + radius < 0 || sx - radius > S || sy + radius < 0 || sy - radius > S) {
          continue;
        }

        const peakAlpha = isDark ? 0.058 + rFrac * 0.032 : 0.015 + rFrac * 0.011;
        const wispAngle = hashChunk2D(nx, ny, worldSeed, salt + 13) * Math.PI * 2;
        const wispDist = radius * 0.22;
        drawSoftAtmosphericNebula(
          ctx,
          sx,
          sy,
          radius,
          colors[colIdx],
          colors[colIdx2],
          peakAlpha,
          Math.cos(wispAngle) * wispDist,
          Math.sin(wispAngle) * wispDist,
          isDark,
        );
      }
    }
  }
  ctx.restore();

  // Lapis 1B: Landmark kosmik langka (planet bercincin, pulsar, lubang hitam mikro) dengan 3x3 neighbor sampling
  if (includeLandmarks) {
    for (let ny = cy - 1; ny <= cy + 1; ny++) {
      for (let nx = cx - 1; nx <= cx + 1; nx++) {
        const spec = pickSuperCellLandmark(nx, ny, worldSeed);
        if (!spec) continue;
        const sx = (nx - cx + spec.rx) * S;
        const sy = (ny - cy + spec.ry) * S;
        const pad = COSMIC_MAX_LANDMARK_RADIUS + 14;
        if (sx < -pad || sx > S + pad || sy < -pad || sy > S + pad) continue;
        drawCosmicLandmarkCanvas(ctx, sx, sy, spec, 1.0, isDark);
      }
    }
  }

  // Lapis 2: Bintang mikro organik (16 per petak, lembut & proporsional)
  for (let i = 0; i < 16; i++) {
    const salt = 101 + i * 13;
    const rx = 0.03 + hashChunk2D(cx, cy, worldSeed, salt) * 0.94;
    const ry = 0.03 + hashChunk2D(cx, cy, worldSeed, salt + 3) * 0.94;
    const sx = rx * S;
    const sy = ry * S;

    const rSize = hashChunk2D(cx, cy, worldSeed, salt + 5);
    const rCol = hashChunk2D(cx, cy, worldSeed, salt + 7);
    const col = starPalette[Math.floor(rCol * starPalette.length)];
    const radius = 0.55 + rSize * 0.9;
    const alpha = isDark ? 0.18 + rSize * 0.38 : 0.14 + rSize * 0.22;

    ctx.fillStyle = `rgba(${col}, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(sx, sy, radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // Lapis 3: 2 sampai 3 bintang vektor halus + garis rasi tipis dalam petak
  const vStars: Array<{ x: number; y: number; r: number; rgb: string; eight: boolean }> = [];
  const vCount = hashChunk2D(cx, cy, worldSeed, 401) < 0.42 ? 3 : 2;
  for (let v = 0; v < vCount; v++) {
    const salt = 421 + v * 23;
    const rx = 0.12 + hashChunk2D(cx, cy, worldSeed, salt) * 0.76;
    const ry = 0.12 + hashChunk2D(cx, cy, worldSeed, salt + 5) * 0.76;
    const sx = rx * S;
    const sy = ry * S;
    const r = 3.1 + hashChunk2D(cx, cy, worldSeed, salt + 9) * 3.1;
    const colIdx = Math.floor(hashChunk2D(cx, cy, worldSeed, salt + 13) * starPalette.length);
    const eight = v === 0 && hashChunk2D(cx, cy, worldSeed, salt + 17) < 0.38;
    vStars.push({ x: sx, y: sy, r, rgb: starPalette[colIdx], eight });
  }

  if (vStars.length >= 2 && hashChunk2D(cx, cy, worldSeed, 509) < 0.62) {
    ctx.save();
    ctx.strokeStyle = isDark ? "rgba(148, 178, 228, 0.10)" : "rgba(30, 58, 138, 0.10)";
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 6]);
    ctx.beginPath();
    for (let k = 0; k < vStars.length - 1; k++) {
      ctx.moveTo(vStars[k].x, vStars[k].y);
      ctx.lineTo(vStars[k + 1].x, vStars[k + 1].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  for (const st of vStars) {
    drawVectorStarCanvas(ctx, st.x, st.y, st.r, st.rgb, isDark ? 0.48 : 0.32, st.eight);
  }
}

/** Deterministic feature summary for a chunk & seed (used in unit tests to verify seed variation). */
export function describeCosmicTileSignature(cx: number, cy: number, worldSeed: number): string {
  const c = hashChunk2D(cx, cy, worldSeed, 11).toFixed(5);
  const p = hashChunk2D(cx, cy, worldSeed, 17).toFixed(5);
  const s = hashChunk2D(cx, cy, worldSeed, 101).toFixed(5);
  const l = pickSuperCellLandmark(cx, cy, worldSeed)?.kind ?? "none";
  return `${c}|${p}|${s}|${l}`;
}

export function drawCosmicInfiniteChunks(params: CosmicInfiniteParams): CosmicInfiniteDrawResult {
  const {
    ctx,
    width,
    height,
    originX,
    originY,
    scale,
    isDark,
    palette,
    worldSeed = COSMIC_DEFAULT_WORLD_SEED,
    includeLandmarks = false,
    dpr = 1,
    tileCache = sharedCosmicTileCache,
    maxNewTilesPerFrame,
  } = params;

  // Lapis 0: Gradasi dasar ruang ter-cache saat tidak memakai Board Tint kustom (`palette === null`).
  if (palette === null) {
    drawSpaceGradient(ctx, width, height, isDark);
  }

  const zoom = clampCosmicZoom(scale);
  const chunkPx = COSMIC_CHUNK_SIZE * zoom;
  const shiftX = (originX - width * 0.5) * 0.32;
  const shiftY = (originY - height * 0.5) * 0.32;
  const minCx = Math.floor(-shiftX / chunkPx);
  const maxCx = Math.floor((width - shiftX) / chunkPx);
  const minCy = Math.floor(-shiftY / chunkPx);
  const maxCy = Math.floor((height - shiftY) / chunkPx);
  const themeKey: "dark" | "light" = isDark ? "dark" : "light";
  const tileRes = resolveCosmicTileRes(dpr);
  const canDrawImage = typeof ctx.drawImage === "function";
  const tileBudget =
    typeof maxNewTilesPerFrame === "number" && Number.isFinite(maxNewTilesPerFrame)
      ? Math.max(0, Math.floor(maxNewTilesPerFrame))
      : Number.POSITIVE_INFINITY;
  let newTilesRasterized = 0;
  let cachedTilesDrawn = 0;
  let hasPendingTiles = false;

  // Lapis 1..3: Tempel petak offscreen ter-cache dengan anggaran rasterisasi per-frame (0 spike saat pan/zoom!)
  for (let cy = minCy; cy <= maxCy; cy++) {
    const y0 = Math.floor(cy * chunkPx + shiftY);
    const y1 = Math.floor((cy + 1) * chunkPx + shiftY);
    const dh = y1 - y0;
    if (dh <= 0) continue;

    for (let cx = minCx; cx <= maxCx; cx++) {
      const x0 = Math.floor(cx * chunkPx + shiftX);
      const x1 = Math.floor((cx + 1) * chunkPx + shiftX);
      const dw = x1 - x0;
      if (dw <= 0) continue;

      if (canDrawImage) {
        const parts = { theme: themeKey, seed: worldSeed, chunkX: cx, chunkY: cy, tileRes };
        let tile = tileCache.getCached(parts);
        if (tile) {
          cachedTilesDrawn += 1;
        } else if (newTilesRasterized < tileBudget) {
          tile = tileCache.getOrRasterize(parts, (tileCtx) =>
            rasterizeCosmicTile(tileCtx, cx, cy, worldSeed, isDark, includeLandmarks),
          );
          if (tile) {
            newTilesRasterized += 1;
          }
        } else {
          hasPendingTiles = true;
          continue;
        }

        if (tile) {
          ctx.drawImage(tile as unknown as CanvasImageSource, x0, y0, dw, dh);
          continue;
        }
      }

      // Fallback aman untuk lingkungan non-browser / JSDOM tanpa kanvas offscreen 2D.
      ctx.save();
      ctx.translate(x0, y0);
      ctx.scale(dw / COSMIC_CHUNK_SIZE, dh / COSMIC_CHUNK_SIZE);
      rasterizeCosmicTile(ctx, cx, cy, worldSeed, isDark, includeLandmarks);
      ctx.restore();
    }
  }

  // Tanda silang (+) koordinat tipis untuk menjaga kesan instrumen presisi saat menata kartu
  const step = Math.max(24, Math.min(64, scale * 0.5)) * 4;
  const startX = ((originX % step) + step) % step;
  const startY = ((originY % step) + step) % step;
  ctx.strokeStyle = isDark ? "rgba(148, 178, 228, 0.10)" : "rgba(71, 85, 105, 0.11)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = startX; x < width; x += step) {
    const sx = Math.floor(x) + 0.5;
    for (let y = startY; y < height; y += step) {
      const sy = Math.floor(y) + 0.5;
      ctx.moveTo(sx - 3, sy);
      ctx.lineTo(sx + 3, sy);
      ctx.moveTo(sx, sy - 3);
      ctx.lineTo(sx, sy + 3);
    }
  }
  ctx.stroke();

  return { hasPendingTiles, newTilesRasterized, cachedTilesDrawn };
}
