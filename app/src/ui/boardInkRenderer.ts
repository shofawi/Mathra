// Renderer vektor murni untuk goresan pena/stabilo dunia papan dan garis konektor antar-kartu.
import { type CameraState, worldToScreen } from "./boardCamera";

export interface BoardInkStroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  width: number;
  points: [number, number][];
}

export interface BoardBranchLinkSpec {
  id: string;
  x1: number;
  y1: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x2: number;
  y2: number;
  color: string;
  glow: string;
}

export function drawBoardStrokeOnCtx(
  ctx: CanvasRenderingContext2D,
  stroke: BoardInkStroke,
  cam: CameraState,
): void {
  const pts = stroke.points;
  if (pts.length < 2) return;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = stroke.color;
  ctx.globalAlpha = stroke.tool === "highlighter" ? 0.28 : 0.94;
  ctx.lineWidth = Math.max(1.5, Math.min(48, stroke.width * cam.scale));
  ctx.beginPath();
  const p0 = worldToScreen(cam, pts[0][0], pts[0][1]);
  ctx.moveTo(p0.x, p0.y);
  if (pts.length === 2) {
    const p1 = worldToScreen(cam, pts[1][0], pts[1][1]);
    ctx.lineTo(p1.x, p1.y);
  } else {
    for (let i = 1; i < pts.length - 1; i++) {
      const c = worldToScreen(cam, pts[i][0], pts[i][1]);
      const n = worldToScreen(cam, pts[i + 1][0], pts[i + 1][1]);
      ctx.quadraticCurveTo(c.x, c.y, (c.x + n.x) * 0.5, (c.y + n.y) * 0.5);
    }
    const last = pts[pts.length - 1];
    const lp = worldToScreen(cam, last[0], last[1]);
    ctx.lineTo(lp.x, lp.y);
  }
  ctx.stroke();
  ctx.restore();
}

export function drawBoardBranchLinkOnCtx(
  ctx: CanvasRenderingContext2D,
  link: BoardBranchLinkSpec,
): void {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  const traceBezier = () => {
    ctx.beginPath();
    ctx.moveTo(link.x1, link.y1);
    ctx.bezierCurveTo(link.cx1, link.cy1, link.cx2, link.cy2, link.x2, link.y2);
  };

  // 1. Soft outer ambient aura
  ctx.strokeStyle = link.glow;
  ctx.lineWidth = 7.5;
  ctx.globalAlpha = 0.65;
  traceBezier();
  ctx.stroke();

  // 2. Mid-halo sheen
  ctx.strokeStyle = link.color;
  ctx.lineWidth = 3.2;
  ctx.globalAlpha = 0.34;
  traceBezier();
  ctx.stroke();

  // 3. Crisp luminous filament core
  ctx.strokeStyle = link.color;
  ctx.lineWidth = 1.65;
  ctx.globalAlpha = 0.92;
  traceBezier();
  ctx.stroke();

  // 4. Subtle anchor nodes at source and destination card ports
  const endpoints: [number, number][] = [
    [link.x1, link.y1],
    [link.x2, link.y2],
  ];
  for (const [px, py] of endpoints) {
    ctx.fillStyle = link.glow;
    ctx.globalAlpha = 0.85;
    ctx.beginPath();
    ctx.arc(px, py, 5.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = link.color;
    ctx.globalAlpha = 0.96;
    ctx.beginPath();
    ctx.arc(px, py, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function filterStrokesNotNearScreen<T extends BoardInkStroke>(
  strokes: readonly T[],
  sx: number,
  sy: number,
  cam: CameraState,
  tolPx = 16,
): T[] {
  const distToSeg = (
    px: number,
    py: number,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
  ) => {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
    const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
    return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
  };

  return strokes.filter((stroke) => {
    for (let i = 0; i < stroke.points.length - 1; i++) {
      const p1 = worldToScreen(cam, stroke.points[i][0], stroke.points[i][1]);
      const p2 = worldToScreen(cam, stroke.points[i + 1][0], stroke.points[i + 1][1]);
      if (distToSeg(sx, sy, p1.x, p1.y, p2.x, p2.y) <= tolPx) {
        return false;
      }
    }
    return true;
  });
}

export function drawCartesianVectorArrow(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string,
  width: number,
): void {
  const angle = Math.atan2(y1 - y0, x1 - x0);
  const len = Math.hypot(x1 - x0, y1 - y0);
  if (len < 3) return;
  const head = Math.min(11, len * 0.35);

  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1 - head * 0.7 * Math.cos(angle), y1 - head * 0.7 * Math.sin(angle));
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x1 - head * Math.cos(angle - Math.PI / 6), y1 - head * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x1 - head * Math.cos(angle + Math.PI / 6), y1 - head * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
}
