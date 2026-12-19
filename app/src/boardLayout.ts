export interface WorldRectItem {
  id: string;
  /** World-space left coordinate of the card. */
  x: number;
  /** World-space top coordinate of the card (card extends downward to `y - h`). */
  y: number;
  /** Width in world units (> 0). */
  w: number;
  /** Height in world units (> 0). */
  h: number;
}

export interface WorldBounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface TidyBlockInput {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface TidyStepInput {
  id: string;
  sourceBlockId: string;
  w: number;
  h: number;
}

export interface TidyWidgetInput {
  id: string;
  w: number;
  h: number;
}

export interface TidyLayoutResult {
  blocks: Record<string, { x: number; y: number }>;
  steps: Record<string, { x: number; y: number }>;
  widgets: Record<string, { x: number; y: number }>;
}

/** Computes the exact world-space bounding box covering all cards, step cards, and widgets. */
export function computeBoardBounds(items: WorldRectItem[]): WorldBounds | null {
  if (items.length === 0) return null;
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;

  for (const it of items) {
    if (![it.x, it.y, it.w, it.h].every(Number.isFinite)) continue;
    const w = Math.max(0.5, it.w);
    const h = Math.max(0.4, it.h);
    if (it.x < minX) minX = it.x;
    if (it.x + w > maxX) maxX = it.x + w;
    if (it.y - h < minY) minY = it.y - h;
    if (it.y > maxY) maxY = it.y;
  }

  if (!Number.isFinite(minX) || !Number.isFinite(minY)) return null;
  return { minX, minY, maxX, maxY };
}

/**
 * Computes a clean, zero-overlap spatial layout for all board formula cards, floating step cards,
 * and interactive widgets. Cards stay in intuitive top-to-bottom, left-to-right reading order.
 */
export function computeAutoTidyPositions(
  blocks: TidyBlockInput[],
  steps: TidyStepInput[],
  widgets: TidyWidgetInput[],
  maxCols = 3,
): TidyLayoutResult {
  const cols = Math.max(1, Math.min(4, Math.floor(maxCols)));
  const gapX = 0.85;
  const gapY = 0.75;

  // Sort blocks in natural reading order (top rows first: higher world Y first, then left to right).
  const sortedBlocks = [...blocks].sort((a, b) => {
    const rowA = Math.round(-a.y / 1.8);
    const rowB = Math.round(-b.y / 1.8);
    if (rowA !== rowB) return rowA - rowB;
    if (Math.abs(a.x - b.x) > 0.05) return a.x - b.x;
    return a.id.localeCompare(b.id);
  });

  const blockPos: Record<string, { x: number; y: number }> = {};
  const rowCount = Math.ceil(sortedBlocks.length / cols);

  // Measure per-column max width and per-row max height so zero cards can ever overlap.
  const colWidths = new Array<number>(cols).fill(0);
  const rowHeights = new Array<number>(rowCount).fill(0);
  for (let idx = 0; idx < sortedBlocks.length; idx++) {
    const r = Math.floor(idx / cols);
    const c = idx % cols;
    const w = Math.max(1.8, sortedBlocks[idx].w);
    const h = Math.max(0.9, sortedBlocks[idx].h);
    if (w > colWidths[c]) colWidths[c] = w;
    if (h > rowHeights[r]) rowHeights[r] = h;
  }

  const colStartX: number[] = [];
  let cx = 0;
  for (let c = 0; c < cols; c++) {
    colStartX.push(cx);
    if (colWidths[c] > 0) cx += colWidths[c] + gapX;
  }
  const blocksRightEdge = cx > 0 ? cx - gapX : 0;

  let curY = 0;
  for (let r = 0; r < rowCount; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      if (idx >= sortedBlocks.length) break;
      const b = sortedBlocks[idx];
      blockPos[b.id] = {
        x: Math.round(colStartX[c] * 100) / 100,
        y: Math.round(curY * 100) / 100,
      };
    }
    curY -= rowHeights[r] + gapY;
  }
  const blocksBottomY = rowCount > 0 ? curY : 0;

  // Place floating step cards neatly in a right-hand column (or below on 1-column mobile).
  const stepPos: Record<string, { x: number; y: number }> = {};
  if (steps.length > 0) {
    const placeBelow = cols === 1;
    const stepX = placeBelow ? 0 : blocksRightEdge > 0 ? blocksRightEdge + 1.0 : 0;
    let stepY = placeBelow ? blocksBottomY - 0.3 : 0;
    for (const st of steps) {
      stepPos[st.id] = {
        x: Math.round(stepX * 100) / 100,
        y: Math.round(stepY * 100) / 100,
      };
      stepY -= Math.max(2.0, st.h) + gapY;
    }
  }

  // Place widgets cleanly in a horizontal row strictly below BOTH formula cards AND floating step cards!
  const widgetPos: Record<string, { x: number; y: number }> = {};
  if (widgets.length > 0) {
    let wy = blocksBottomY - 0.45;
    if (steps.length > 0) {
      const lowestStep = Math.min(
        ...steps.map((s) => (stepPos[s.id]?.y ?? 0) - Math.max(2.0, s.h)),
      );
      wy = Math.min(wy, lowestStep - gapY);
    }
    let wx = 0;
    const maxRowW = Math.max(blocksRightEdge, cols === 1 ? 6 : 16);
    let rowMaxH = 0;
    for (const w of widgets) {
      const ww = Math.max(3.5, w.w);
      const wh = Math.max(2.5, w.h);
      if (wx > 0 && wx + ww > maxRowW + 2) {
        wx = 0;
        wy -= rowMaxH + gapY;
        rowMaxH = 0;
      }
      widgetPos[w.id] = {
        x: Math.round(wx * 100) / 100,
        y: Math.round(wy * 100) / 100,
      };
      wx += ww + gapX;
      if (wh > rowMaxH) rowMaxH = wh;
    }
  }

  return { blocks: blockPos, steps: stepPos, widgets: widgetPos };
}

export interface ScreenRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface BranchCurveGeometry {
  x1: number;
  y1: number;
  cx1: number;
  cy1: number;
  cx2: number;
  cy2: number;
  x2: number;
  y2: number;
  midX: number;
  midY: number;
  orientation: "horizontal" | "vertical";
}

/**
 * Computes a clean cubic Bezier branch curve between a source problem card and a linked method card.
 * Automatically picks facing card edges (horizontal or vertical) so the beam never loops awkwardly
 * behind either card, and returns the exact midpoint (`t = 0.5`) for the detach pill.
 */
export function computeBranchCurve(src: ScreenRect, dst: ScreenRect): BranchCurveGeometry {
  const srcCx = src.x + src.w * 0.5;
  const srcCy = src.y + src.h * 0.5;
  const dstCx = dst.x + dst.w * 0.5;
  const dstCy = dst.y + dst.h * 0.5;
  const dx = dstCx - srcCx;
  const dy = dstCy - srcCy;

  // Prefer vertical port when destination sits clearly below/above; horizontal when side-by-side.
  const useVertical = Math.abs(dy) >= Math.abs(dx) * 0.85;
  let x1: number;
  let y1: number;
  let x2: number;
  let y2: number;
  let cx1: number;
  let cy1: number;
  let cx2: number;
  let cy2: number;

  if (useVertical) {
    const dir = dy >= 0 ? 1 : -1;
    x1 = srcCx;
    y1 = dir > 0 ? src.y + src.h : src.y;
    x2 = dstCx;
    y2 = dir > 0 ? dst.y : dst.y + dst.h;
    const bend = Math.max(38, Math.min(150, Math.abs(y2 - y1) * 0.52 + 24));
    cx1 = x1;
    cy1 = y1 + dir * bend;
    cx2 = x2;
    cy2 = y2 - dir * bend;
  } else {
    const dir = dx >= 0 ? 1 : -1;
    x1 = dir > 0 ? src.x + src.w : src.x;
    y1 = srcCy;
    x2 = dir > 0 ? dst.x : dst.x + dst.w;
    y2 = dstCy;
    const bend = Math.max(44, Math.min(165, Math.abs(x2 - x1) * 0.5 + 24));
    cx1 = x1 + dir * bend;
    cy1 = y1;
    cx2 = x2 - dir * bend;
    cy2 = y2;
  }

  // Exact cubic Bezier point at t = 0.5.
  const midX = 0.125 * x1 + 0.375 * cx1 + 0.375 * cx2 + 0.125 * x2;
  const midY = 0.125 * y1 + 0.375 * cy1 + 0.375 * cy2 + 0.125 * y2;

  return {
    x1,
    y1,
    cx1,
    cy1,
    cx2,
    cy2,
    x2,
    y2,
    midX,
    midY,
    orientation: useVertical ? "vertical" : "horizontal",
  };
}

export interface FindFreeBoardSlotOptions {
  /** Minimum clearance gap in pixels around every existing card (default `28`). */
  gap?: number;
  /** Placement strategy: `"child_right"` prioritizes right -> bottom-right -> below -> past blockers. */
  mode?: "default" | "child_right";
  /** Parent card rect (in the same coordinate space) when `mode === "child_right"`. */
  parentRect?: ScreenRect | null;
  /** Maximum spiral expansion rings before guaranteed rightmost fallback (default `22`). */
  maxRings?: number;
}

const RECT_EPS = 1e-4;

/** Returns exact intersection area of two rectangles (0 when disjoint or touching). */
export function computeRectOverlapArea(a: ScreenRect, b: ScreenRect): number {
  const ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  if (ox <= RECT_EPS) return 0;
  const oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  if (oy <= RECT_EPS) return 0;
  return ox * oy;
}

/** True when rectangle `a` intrudes within `gap` pixels of rectangle `b`. */
export function rectsOverlapWithGap(a: ScreenRect, b: ScreenRect, gap = 28): boolean {
  const g = Math.max(0, gap);
  return (
    a.x < b.x + b.w + g - RECT_EPS &&
    a.x + a.w + g - RECT_EPS > b.x &&
    a.y < b.y + b.h + g - RECT_EPS &&
    a.y + a.h + g - RECT_EPS > b.y
  );
}

/**
 * Deterministic collision-free slot finder in top-down board-pixel space (`x` right, `y` down).
 * Always returns a rectangle of size `(preferredRect.w, preferredRect.h)` with 0 overlap against
 * every rectangle in `existingRects` respecting the requested clearance `gap` (default 28 px).
 */
export function findFreeBoardSlot(
  preferredRect: ScreenRect,
  existingRects: readonly ScreenRect[],
  opts: FindFreeBoardSlotOptions = {},
): ScreenRect {
  const gap = opts.gap ?? 28;
  const w = Math.max(40, preferredRect.w);
  const h = Math.max(32, preferredRect.h);
  const pref: ScreenRect = { x: preferredRect.x, y: preferredRect.y, w, h };

  const validExisting = existingRects.filter(
    (r) =>
      Number.isFinite(r.x) &&
      Number.isFinite(r.y) &&
      Number.isFinite(r.w) &&
      Number.isFinite(r.h) &&
      r.w > 0 &&
      r.h > 0,
  );

  const isFree = (cand: ScreenRect): boolean =>
    !validExisting.some((other) => rectsOverlapWithGap(cand, other, gap));

  if (validExisting.length === 0 || isFree(pref)) {
    return pref;
  }

  // 1. Directional priority candidates
  const priorityCandidates: ScreenRect[] = [];
  const pushCand = (x: number, y: number) => {
    priorityCandidates.push({ x: Math.round(x), y: Math.round(y), w, h });
  };

  if (opts.mode === "child_right" && opts.parentRect) {
    const p = opts.parentRect;
    const rightX = p.x + p.w + gap;
    // (a) Right of parent, top-aligned
    pushCand(rightX, p.y);
    // (b) Bottom-right of parent
    pushCand(rightX, p.y + p.h + gap);
    // (c) Directly below any blocker occupying the right slot
    const rightSlot: ScreenRect = { x: rightX, y: p.y, w, h };
    const rightBlockers = validExisting
      .filter((r) => rectsOverlapWithGap(rightSlot, r, gap))
      .sort((a, b) => a.y + a.h - (b.y + b.h));
    for (const blk of rightBlockers) {
      pushCand(rightX, blk.y + blk.h + gap);
    }
    // (d) Directly below parent
    pushCand(p.x, p.y + p.h + gap);
    // (e) Slide right past any blocking card sharing vertical band with parent
    const horizBlockers = validExisting
      .filter((r) => r.x + r.w > p.x && r.y < p.y + h + gap && r.y + r.h + gap > p.y)
      .sort((a, b) => a.x + a.w - (b.x + b.w));
    for (const blk of horizBlockers) {
      pushCand(blk.x + blk.w + gap, p.y);
    }
    // (f) Above-right and left of parent
    pushCand(rightX, p.y - h - gap);
    pushCand(p.x - w - gap, p.y);
  } else {
    const directBlockers = validExisting.filter((r) => rectsOverlapWithGap(pref, r, gap));
    for (const blk of directBlockers) {
      pushCand(blk.x + blk.w + gap, pref.y);
      pushCand(pref.x, blk.y + blk.h + gap);
      pushCand(blk.x + blk.w + gap, blk.y);
      pushCand(blk.x, blk.y + blk.h + gap);
    }
  }

  for (const cand of priorityCandidates) {
    if (isFree(cand)) {
      return cand;
    }
  }

  // 2. Deterministic expanding rectangular spiral sorted by distance from preferred anchor
  const maxRings = Math.max(6, opts.maxRings ?? 22);
  const stepX = Math.max(56, Math.round(Math.min(w, 240) * 0.5 + gap));
  const stepY = Math.max(48, Math.round(Math.min(h, 180) * 0.5 + gap));

  for (let ring = 1; ring <= maxRings; ring += 1) {
    const ringPts: { x: number; y: number; dist2: number }[] = [];
    for (let gx = -ring; gx <= ring; gx += 1) {
      for (let gy = -ring; gy <= ring; gy += 1) {
        if (Math.abs(gx) !== ring && Math.abs(gy) !== ring) continue;
        const cx = Math.round(pref.x + gx * stepX);
        const cy = Math.round(pref.y + gy * stepY);
        // Gentle bias toward rightward & downward slots so reading order stays natural
        const bias = (gx < 0 ? 18 : 0) + (gy < 0 ? 12 : 0);
        const dx = cx - pref.x;
        const dy = cy - pref.y;
        ringPts.push({ x: cx, y: cy, dist2: dx * dx + dy * dy + bias * bias });
      }
    }
    ringPts.sort((a, b) => a.dist2 - b.dist2 || a.y - b.y || a.x - b.x);
    for (const pt of ringPts) {
      const cand: ScreenRect = { x: pt.x, y: pt.y, w, h };
      if (isFree(cand)) {
        return cand;
      }
    }
  }

  // 3. Guaranteed rightmost zero-overlap fallback
  const maxRight = Math.max(...validExisting.map((r) => r.x + r.w));
  return { x: Math.round(maxRight + gap), y: Math.round(pref.y), w, h };
}
