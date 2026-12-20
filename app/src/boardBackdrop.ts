// Penggambar latar papan prosedural pada kanvas Layer 1 (Orbital, Blueprint, Sektor, Grid, Polos).
import type { BoardCanvasPalette } from "./boardTheme";
import { drawCosmicInfiniteChunks } from "./ui/cosmicBackdrop";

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
  worldSeed?: number;
  dpr?: number;
  maxNewTilesPerFrame?: number;
}

function drawOrbitalBackdrop(p: BoardBackdropParams): boolean {
  return drawCosmicInfiniteChunks({
    ctx: p.ctx,
    width: p.width,
    height: p.height,
    originX: p.originX,
    originY: p.originY,
    scale: p.scale,
    isDark: p.isDark,
    palette: p.palette,
    includeLandmarks: true,
    worldSeed: p.worldSeed,
    dpr: p.dpr,
    maxNewTilesPerFrame: p.maxNewTilesPerFrame,
  }).hasPendingTiles;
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

export function drawBoardBackdrop(p: BoardBackdropParams): boolean {
  const { ctx, width, height, originX, originY, scale, isDark, style, palette } = p;
  if (style === "orbital") {
    return drawOrbitalBackdrop(p);
  }
  if (style === "blueprint") {
    drawBlueprintBackdrop(p);
    return false;
  }
  if (style === "sector") {
    drawSectorBackdrop(p);
    return false;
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
    return false;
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
  return false;
}
