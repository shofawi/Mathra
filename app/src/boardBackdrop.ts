// Penggambar latar papan prosedural pada kanvas Layer 1 (Orbital, Blueprint, Sektor, Grid, Polos).
import type { BoardCanvasPalette } from "./boardTheme";

export type BoardBackgroundStyle = "orbital" | "blueprint" | "sector" | "grid" | "dots";

export const BOARD_BG_ORDER: BoardBackgroundStyle[] = [
  "orbital",
  "blueprint",
  "sector",
  "grid",
  "dots",
];

export const BOARD_BG_LABELS: Record<BoardBackgroundStyle, string> = {
  orbital: "Orbital",
  blueprint: "Blueprint",
  sector: "Sektor",
  grid: "Grid",
  dots: "Polos",
};

export interface BoardBackdropParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  originX: number;
  originY: number;
  scale: number;
  isDark: boolean;
  style: BoardBackgroundStyle;
  palette: BoardCanvasPalette | null;
}

// Hash deterministik cepat agar posisi dan warna bintang tetap stabil saat papan digeser.
function hash2d(ix: number, iy: number, salt: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// Palet spektral bintang (O/B biru, A putih, F/G kuning pucat, K oranye, M merah redup).
const DARK_STAR_COLORS = [
  "248, 250, 252", // putih es
  "125, 211, 252", // biru muda
  "147, 197, 253", // biru langit
  "254, 240, 138", // kuning lembut
  "253, 186, 116", // oranye hangat
  "252, 165, 165", // merah redup
];

const LIGHT_STAR_COLORS = [
  "51, 65, 115",   // tinta astronomi biru tua
  "2, 132, 199",   // biru langit
  "99, 102, 241",  // indigo
  "180, 83, 9",    // kuning tembaga
  "217, 119, 6",   // oranye hangat
  "190, 24, 93",   // merah mawar
];

function drawSpectralStars(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  originX: number,
  originY: number,
  isDark: boolean,
  parallax: number,
  tileSize: number,
  starsPerTile: number,
  isNearLayer: boolean,
): void {
  const palette = isDark ? DARK_STAR_COLORS : LIGHT_STAR_COLORS;
  const shiftX = (originX - width * 0.5) * parallax;
  const shiftY = (originY - height * 0.5) * parallax;

  const minTx = Math.floor(-shiftX / tileSize) - 1;
  const maxTx = Math.floor((width - shiftX) / tileSize) + 1;
  const minTy = Math.floor(-shiftY / tileSize) - 1;
  const maxTy = Math.floor((height - shiftY) / tileSize) + 1;

  for (let ty = minTy; ty <= maxTy; ty++) {
    for (let tx = minTx; tx <= maxTx; tx++) {
      for (let i = 0; i < starsPerTile; i++) {
        const salt = (isNearLayer ? 97 : 31) + i * 17;
        const rx = hash2d(tx, ty, salt);
        const ry = hash2d(tx, ty, salt + 3);
        const sx = (tx + rx) * tileSize + shiftX;
        const sy = (ty + ry) * tileSize + shiftY;
        if (sx < -14 || sx > width + 14 || sy < -14 || sy > height + 14) continue;

        const rCol = hash2d(tx, ty, salt + 7);
        const rSize = hash2d(tx, ty, salt + 11);
        const rAlpha = hash2d(tx, ty, salt + 13);

        // Sebaran warna realistis: mayoritas putih & biru, diselingi kuning, oranye, dan merah.
        const colIdx =
          rCol < 0.34 ? 0 :
          rCol < 0.54 ? 1 :
          rCol < 0.68 ? 2 :
          rCol < 0.80 ? 3 :
          rCol < 0.91 ? 4 : 5;
        const rgb = palette[colIdx];

        const radius = isNearLayer ? 0.95 + rSize * 1.25 : 0.65 + rSize * 0.72;
        const baseAlpha = isDark
          ? isNearLayer
            ? 0.34 + rAlpha * 0.44
            : 0.18 + rAlpha * 0.30
          : isNearLayer
            ? 0.22 + rAlpha * 0.26
            : 0.12 + rAlpha * 0.18;

        // Pendar tipis dan kilau silang 4 ujung untuk sebagian bintang terang di lapis dekat.
        if (isNearLayer && rSize > 0.76) {
          ctx.fillStyle = `rgba(${rgb}, ${(baseAlpha * 0.24).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(sx, sy, radius * 2.9, 0, Math.PI * 2);
          ctx.fill();

          const arm = radius * 3.4;
          ctx.strokeStyle = `rgba(${rgb}, ${(baseAlpha * 0.62).toFixed(3)})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(sx - arm, sy);
          ctx.lineTo(sx + arm, sy);
          ctx.moveTo(sx, sy - arm);
          ctx.lineTo(sx, sy + arm);
          ctx.stroke();
        }

        ctx.fillStyle = `rgba(${rgb}, ${baseAlpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawNebulaClouds(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  originX: number,
  originY: number,
  isDark: boolean,
): void {
  const px = (originX - width * 0.5) * 0.06;
  const py = (originY - height * 0.5) * 0.06;
  const span = Math.max(width, height);

  const clouds = isDark
    ? [
        { x: width * 0.18 + px, y: height * 0.26 + py, r: span * 0.44, c0: "rgba(99, 102, 241, 0.11)", c1: "rgba(168, 85, 247, 0.045)" },
        { x: width * 0.80 + px * 1.15, y: height * 0.68 + py * 1.15, r: span * 0.48, c0: "rgba(14, 165, 233, 0.10)", c1: "rgba(16, 185, 129, 0.035)" },
        { x: width * 0.66 + px * 0.85, y: height * 0.18 + py * 0.85, r: span * 0.34, c0: "rgba(244, 114, 182, 0.075)", c1: "rgba(251, 146, 60, 0.025)" },
      ]
    : [
        { x: width * 0.18 + px, y: height * 0.26 + py, r: span * 0.44, c0: "rgba(99, 102, 241, 0.065)", c1: "rgba(168, 85, 247, 0.02)" },
        { x: width * 0.80 + px * 1.15, y: height * 0.68 + py * 1.15, r: span * 0.48, c0: "rgba(14, 165, 233, 0.06)", c1: "rgba(16, 185, 129, 0.02)" },
        { x: width * 0.66 + px * 0.85, y: height * 0.18 + py * 0.85, r: span * 0.34, c0: "rgba(249, 115, 22, 0.045)", c1: "rgba(244, 114, 182, 0.015)" },
      ];

  for (const cl of clouds) {
    const g = ctx.createRadialGradient(cl.x, cl.y, 0, cl.x, cl.y, cl.r);
    g.addColorStop(0, cl.c0);
    g.addColorStop(0.52, cl.c1);
    g.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
  }
}

function drawRingedPlanet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Busur lintasan orbit jauh di sekitar planet.
  ctx.strokeStyle = isDark ? "rgba(125, 211, 252, 0.10)" : "rgba(30, 58, 138, 0.10)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 6]);
  ctx.beginPath();
  ctx.arc(0, 0, r * 3.1, -Math.PI * 0.72, Math.PI * 0.45);
  ctx.stroke();
  ctx.setLineDash([]);

  // Bulan kecil pada lintasan orbit.
  const moonX = Math.cos(-0.62) * r * 3.1;
  const moonY = Math.sin(-0.62) * r * 3.1;
  ctx.fillStyle = isDark ? "rgba(226, 232, 240, 0.36)" : "rgba(51, 65, 85, 0.28)";
  ctx.beginPath();
  ctx.arc(moonX, moonY, Math.max(2.6, r * 0.11), 0, Math.PI * 2);
  ctx.fill();

  // Pendar atmosfer halus.
  const halo = ctx.createRadialGradient(0, 0, r * 0.75, 0, 0, r * 1.9);
  halo.addColorStop(0, isDark ? "rgba(56, 189, 248, 0.13)" : "rgba(56, 189, 248, 0.08)");
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
  ctx.fill();

  // Separuh belakang cincin planet.
  ctx.save();
  ctx.rotate(-0.36);
  ctx.strokeStyle = isDark ? "rgba(186, 230, 253, 0.22)" : "rgba(30, 64, 175, 0.16)";
  ctx.lineWidth = Math.max(2.2, r * 0.12);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.52, 0, Math.PI, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.16)" : "rgba(180, 83, 9, 0.12)";
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.48, r * 0.62, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Bola planet dengan gradasi sisi terang-gelap.
  const bodyGrad = ctx.createRadialGradient(-r * 0.36, -r * 0.34, r * 0.12, 0, 0, r);
  if (isDark) {
    bodyGrad.addColorStop(0, "rgba(125, 211, 252, 0.34)");
    bodyGrad.addColorStop(0.55, "rgba(67, 56, 202, 0.28)");
    bodyGrad.addColorStop(1, "rgba(15, 23, 42, 0.42)");
  } else {
    bodyGrad.addColorStop(0, "rgba(56, 189, 248, 0.22)");
    bodyGrad.addColorStop(0.58, "rgba(99, 102, 241, 0.18)");
    bodyGrad.addColorStop(1, "rgba(30, 41, 59, 0.16)");
  }
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  // Garis tepi planet halus.
  ctx.strokeStyle = isDark ? "rgba(186, 230, 253, 0.22)" : "rgba(30, 58, 138, 0.16)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // Separuh depan cincin yang melintasi depan planet.
  ctx.save();
  ctx.rotate(-0.36);
  ctx.strokeStyle = isDark ? "rgba(186, 230, 253, 0.30)" : "rgba(30, 64, 175, 0.20)";
  ctx.lineWidth = Math.max(2.4, r * 0.13);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.15, r * 0.52, 0, 0, Math.PI);
  ctx.stroke();

  ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.22)" : "rgba(180, 83, 9, 0.14)";
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.48, r * 0.62, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawMiniBlackHole(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Pendar pelensaan gravitasi oranye-emas.
  const lens = ctx.createRadialGradient(0, 0, r * 0.9, 0, 0, r * 3.4);
  if (isDark) {
    lens.addColorStop(0, "rgba(251, 146, 60, 0.22)");
    lens.addColorStop(0.45, "rgba(234, 88, 12, 0.09)");
    lens.addColorStop(1, "rgba(0, 0, 0, 0)");
  } else {
    lens.addColorStop(0, "rgba(217, 119, 6, 0.14)");
    lens.addColorStop(0.45, "rgba(234, 88, 12, 0.05)");
    lens.addColorStop(1, "rgba(0, 0, 0, 0)");
  }
  ctx.fillStyle = lens;
  ctx.beginPath();
  ctx.arc(0, 0, r * 3.4, 0, Math.PI * 2);
  ctx.fill();

  // Lengkungan cahaya gravitasi atas-bawah.
  ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.28)" : "rgba(180, 83, 9, 0.20)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.42, -Math.PI * 0.88, -Math.PI * 0.12);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.28, Math.PI * 0.16, Math.PI * 0.84);
  ctx.stroke();

  // Piringan akresi belakang.
  ctx.save();
  ctx.rotate(-0.28);
  ctx.strokeStyle = isDark ? "rgba(251, 146, 60, 0.26)" : "rgba(194, 65, 12, 0.18)";
  ctx.lineWidth = Math.max(2.2, r * 0.24);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.65, r * 0.56, 0, Math.PI, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Horizon peristiwa (inti gelap) + cincin foton tipis.
  ctx.fillStyle = isDark ? "rgba(3, 5, 16, 0.88)" : "rgba(15, 23, 42, 0.34)";
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isDark ? "rgba(254, 240, 138, 0.48)" : "rgba(217, 119, 6, 0.34)";
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.04, 0, Math.PI * 2);
  ctx.stroke();

  // Piringan akresi depan yang melintas terang di depan inti.
  ctx.save();
  ctx.rotate(-0.28);
  ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.42)" : "rgba(217, 119, 6, 0.28)";
  ctx.lineWidth = Math.max(2.4, r * 0.25);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 2.65, r * 0.56, 0, 0, Math.PI);
  ctx.stroke();

  ctx.strokeStyle = isDark ? "rgba(254, 249, 195, 0.34)" : "rgba(234, 88, 12, 0.20)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.95, r * 0.38, 0, 0, Math.PI);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function drawMiniPulsar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  size: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(0.58);

  // Dua berkas jet kutub simetris.
  const jetLen = size * 3.8;
  const jetGrad = ctx.createLinearGradient(0, -jetLen, 0, jetLen);
  if (isDark) {
    jetGrad.addColorStop(0, "rgba(56, 189, 248, 0)");
    jetGrad.addColorStop(0.42, "rgba(125, 211, 252, 0.28)");
    jetGrad.addColorStop(0.5, "rgba(224, 242, 254, 0.55)");
    jetGrad.addColorStop(0.58, "rgba(125, 211, 252, 0.28)");
    jetGrad.addColorStop(1, "rgba(56, 189, 248, 0)");
  } else {
    jetGrad.addColorStop(0, "rgba(2, 132, 199, 0)");
    jetGrad.addColorStop(0.44, "rgba(2, 132, 199, 0.18)");
    jetGrad.addColorStop(0.5, "rgba(3, 105, 161, 0.34)");
    jetGrad.addColorStop(0.56, "rgba(2, 132, 199, 0.18)");
    jetGrad.addColorStop(1, "rgba(2, 132, 199, 0)");
  }

  ctx.fillStyle = jetGrad;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size * 0.28, -jetLen);
  ctx.lineTo(size * 0.28, -jetLen);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-size * 0.28, jetLen);
  ctx.lineTo(size * 0.28, jetLen);
  ctx.closePath();
  ctx.fill();

  // Medan magnet dipol samar di kiri dan kanan bintang neutron.
  ctx.strokeStyle = isDark ? "rgba(125, 211, 252, 0.16)" : "rgba(2, 132, 199, 0.13)";
  ctx.lineWidth = 1;
  ctx.setLineDash([2.5, 3]);
  ctx.beginPath();
  ctx.ellipse(-size * 0.9, 0, size * 0.9, size * 0.55, 0, 0, Math.PI * 2);
  ctx.ellipse(size * 0.9, 0, size * 0.9, size * 0.55, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);

  // Inti bintang neutron + aura cyan.
  const coreHalo = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 1.15);
  coreHalo.addColorStop(0, isDark ? "rgba(224, 242, 254, 0.72)" : "rgba(2, 132, 199, 0.44)");
  coreHalo.addColorStop(0.4, isDark ? "rgba(56, 189, 248, 0.24)" : "rgba(14, 165, 233, 0.14)");
  coreHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = coreHalo;
  ctx.beginPath();
  ctx.arc(0, 0, size * 1.15, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = isDark ? "rgba(240, 249, 255, 0.85)" : "rgba(3, 105, 161, 0.62)";
  ctx.beginPath();
  ctx.arc(0, 0, Math.max(2.3, size * 0.19), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

function drawDistantDwarfPlanet(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  isDark: boolean,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  const grad = ctx.createRadialGradient(-r * 0.35, -r * 0.32, r * 0.1, 0, 0, r);
  if (isDark) {
    grad.addColorStop(0, "rgba(253, 186, 116, 0.28)");
    grad.addColorStop(0.6, "rgba(244, 114, 182, 0.20)");
    grad.addColorStop(1, "rgba(30, 27, 75, 0.34)");
  } else {
    grad.addColorStop(0, "rgba(249, 115, 22, 0.18)");
    grad.addColorStop(0.6, "rgba(219, 39, 119, 0.12)");
    grad.addColorStop(1, "rgba(30, 41, 59, 0.12)");
  }
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = isDark ? "rgba(253, 186, 116, 0.16)" : "rgba(180, 83, 9, 0.14)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, r * 1.55, -Math.PI * 0.35, Math.PI * 0.55);
  ctx.stroke();

  ctx.restore();
}

function drawOrbitalBackdrop(p: BoardBackdropParams): void {
  const { ctx, width, height, originX, originY, scale, isDark } = p;
  drawNebulaClouds(ctx, width, height, originX, originY, isDark);

  // 2 lapis bintang spektral berwarna (jauh & dekat).
  drawSpectralStars(ctx, width, height, originX, originY, isDark, 0.12, 240, 6, false);
  drawSpectralStars(ctx, width, height, originX, originY, isDark, 0.26, 330, 4, true);

  // 4 objek kosmik jauh di kuadran berbeda dengan paralaks halus agar selalu enak dilihat tanpa mengganggu kartu.
  const px = (originX - width * 0.5) * 0.16;
  const py = (originY - height * 0.5) * 0.16;
  const zoomRatio = Math.max(0.72, Math.min(1.28, 0.85 + (scale / 56) * 0.15));

  drawMiniPulsar(ctx, width * 0.18 + px, height * 0.22 + py, 16 * zoomRatio, isDark);
  drawRingedPlanet(ctx, width * 0.80 + px * 1.1, height * 0.24 + py * 1.1, 26 * zoomRatio, isDark);
  drawMiniBlackHole(ctx, width * 0.17 + px * 1.05, height * 0.76 + py * 1.05, 13 * zoomRatio, isDark);
  drawDistantDwarfPlanet(ctx, width * 0.84 + px * 0.9, height * 0.79 + py * 0.9, 15 * zoomRatio, isDark);

  // Tanda silang (+) koordinat tipis di latar agar susunan kartu tetap terasa presisi.
  const step = Math.max(24, Math.min(64, scale * 0.5)) * 4;
  const startX = ((originX % step) + step) % step;
  const startY = ((originY % step) + step) % step;
  ctx.strokeStyle = isDark ? "rgba(148, 178, 228, 0.11)" : "rgba(30, 58, 138, 0.11)";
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
}

function drawBlueprintBackdrop(p: BoardBackdropParams): void {
  const { ctx, width, height, originX, originY, scale, isDark, palette } = p;
  const step = Math.max(20, Math.min(60, scale * 0.5));
  const majorStep = step * 4;
  const startX = ((originX % step) + step) % step;
  const startY = ((originY % step) + step) % step;
  const mStartX = ((originX % majorStep) + majorStep) % majorStep;
  const mStartY = ((originY % majorStep) + majorStep) % majorStep;

  // Garis tipis sub-grid teknik.
  ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.08)" : "rgba(14, 116, 144, 0.10)";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = startX; x < width; x += step) {
    const sx = Math.floor(x) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = startY; y < height; y += step) {
    const sy = Math.floor(y) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  // Garis mayor blueprint.
  ctx.strokeStyle = palette
    ? palette.gridMajor
    : isDark
      ? "rgba(56, 189, 248, 0.19)"
      : "rgba(14, 116, 144, 0.22)";
  ctx.beginPath();
  for (let x = mStartX; x < width; x += majorStep) {
    const sx = Math.floor(x) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = mStartY; y < height; y += majorStep) {
    const sy = Math.floor(y) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  // Tanda registrasi (+) di tiap perpotongan mayor.
  ctx.strokeStyle = isDark ? "rgba(125, 211, 252, 0.34)" : "rgba(3, 105, 161, 0.34)";
  ctx.beginPath();
  for (let x = mStartX; x < width; x += majorStep) {
    const sx = Math.floor(x) + 0.5;
    for (let y = mStartY; y < height; y += majorStep) {
      const sy = Math.floor(y) + 0.5;
      ctx.moveTo(sx - 4, sy);
      ctx.lineTo(sx + 4, sy);
      ctx.moveTo(sx, sy - 4);
      ctx.lineTo(sx, sy + 4);
    }
  }
  ctx.stroke();
}

function drawSectorBackdrop(p: BoardBackdropParams): void {
  const { ctx, width, height, originX, originY, scale, isDark, palette } = p;
  const step = Math.max(22, Math.min(64, scale * 0.5));
  const startX = ((originX % step) + step) % step;
  const startY = ((originY % step) + step) % step;

  // Kisi titik rapi.
  ctx.fillStyle = palette
    ? palette.dotColor
    : isDark
      ? "rgba(139, 163, 214, 0.24)"
      : "rgba(25, 34, 78, 0.26)";
  const dotSize = isDark ? 1.5 : 1.8;
  for (let x = startX; x < width; x += step) {
    for (let y = startY; y < height; y += step) {
      ctx.fillRect(x, y, dotSize, dotSize);
    }
  }

  // Lingkaran jarak konsentris & sumbu sudut samar di pusat dunia.
  const ringStep = Math.max(70, Math.min(220, scale * 2.5));
  const maxR = Math.hypot(
    Math.max(originX, width - originX),
    Math.max(originY, height - originY),
  );
  ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.14)" : "rgba(14, 116, 144, 0.14)";
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 5]);
  for (let r = ringStep; r < maxR; r += ringStep) {
    ctx.beginPath();
    ctx.arc(originX, originY, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setLineDash([]);

  // Garis arah mata angin 0/90/180/270 derajat.
  ctx.strokeStyle = isDark ? "rgba(125, 211, 252, 0.16)" : "rgba(3, 105, 161, 0.16)";
  ctx.beginPath();
  ctx.moveTo(0, Math.floor(originY) + 0.5);
  ctx.lineTo(width, Math.floor(originY) + 0.5);
  ctx.moveTo(Math.floor(originX) + 0.5, 0);
  ctx.lineTo(Math.floor(originX) + 0.5, height);
  ctx.stroke();

  // Titik pusat sektor.
  ctx.strokeStyle = isDark ? "rgba(56, 189, 248, 0.34)" : "rgba(2, 132, 199, 0.34)";
  ctx.beginPath();
  ctx.arc(originX, originY, 5, 0, Math.PI * 2);
  ctx.stroke();
}

export function drawBoardBackdrop(p: BoardBackdropParams): void {
  const { ctx, width, height, originX, originY, scale, isDark, style, palette } = p;
  if (style === "orbital") {
    drawOrbitalBackdrop(p);
    return;
  }
  if (style === "blueprint") {
    drawBlueprintBackdrop(p);
    return;
  }
  if (style === "sector") {
    drawSectorBackdrop(p);
    return;
  }

  const step = Math.max(20, Math.min(64, scale * 0.5));
  const startX = ((originX % step) + step) % step;
  const startY = ((originY % step) + step) % step;
  if (style === "dots") {
    ctx.fillStyle = palette
      ? palette.dotColor
      : isDark
        ? "rgba(139, 163, 214, 0.26)"
        : "rgba(25, 34, 78, 0.30)";
    const dotSize = isDark ? 1.7 : 2.0;
    for (let x = startX; x < width; x += step) {
      for (let y = startY; y < height; y += step) {
        ctx.fillRect(x, y, dotSize, dotSize);
      }
    }
    return;
  }

  // Grid kotak buku tulis klasik.
  ctx.strokeStyle = palette ? palette.gridMinor : isDark ? "#1B234A" : "#D4DFEE";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = startX; x < width; x += step) {
    const sx = Math.floor(x) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = startY; y < height; y += step) {
    const sy = Math.floor(y) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();

  const majorStep = step * 4;
  const mStartX = ((originX % majorStep) + majorStep) % majorStep;
  const mStartY = ((originY % majorStep) + majorStep) % majorStep;
  ctx.strokeStyle = palette ? palette.gridMajor : isDark ? "#1e2750" : "#C6D3E6";
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = mStartX; x < width; x += majorStep) {
    const sx = Math.floor(x) + 0.5;
    ctx.moveTo(sx, 0);
    ctx.lineTo(sx, height);
  }
  for (let y = mStartY; y < height; y += majorStep) {
    const sy = Math.floor(y) + 0.5;
    ctx.moveTo(0, sy);
    ctx.lineTo(width, sy);
  }
  ctx.stroke();
}
