import {
  type BatchedCurvesBinary,
  type GeometryHudDto,
  type GridAndRootsDto,
  analyzePointsAndVectors,
  computeGridAndRoots,
  sampleCurvesBinary,
} from "./bridge";

export type CanvasTheme = "light" | "dark";
export type BoardBackgroundStyle = "dots" | "grid";

export interface CurveItem {
  id: string;
  expression: string;
  color: string;
  visible: boolean;
}

export interface DragPoint {
  id: "A" | "B";
  x: number;
  y: number;
  color: string;
}

export interface CanvasCallbacks {
  boardOnly?: boolean;
  onGeometryHud?: (hud: GeometryHudDto, a: DragPoint, b: DragPoint) => void;
  onViewportTransform?: () => void;
}

/**
 * 3-Layer 60fps Canvas 2D Cartesian Engine:
 * - Layer 1 (gridCanvas): Heckbert 1-2-5 grid & axes, redrawn ONLY on pan/zoom/resize.
 * - Layer 2 (curvesCanvas): Batched raw-binary f32 curves with NaN asymptote breaks,
 *   redrawn ONLY when viewport or curve expressions change.
 * - Layer 3 (activeCanvas): Real-time 60fps draggable points, Δx/Δy projection triangle,
 *   resultant vectors, and Brent root/intersection markers.
 */
export class MathraCanvas3Layer {
  private container: HTMLElement;
  private gridCanvas: HTMLCanvasElement;
  private curvesCanvas: HTMLCanvasElement;
  private activeCanvas: HTMLCanvasElement;

  private gridCtx: CanvasRenderingContext2D;
  private curvesCtx: CanvasRenderingContext2D;
  private activeCtx: CanvasRenderingContext2D;

  private width = 800;
  private height = 600;
  private dpr = 1;

  // World-space origin in CSS pixels and scale in pixels per world unit.
  private originX = 400;
  private originY = 300;
  private scale = 56;

  private curves: CurveItem[] = [];
  private showVectors = true;
  private showCartesian = true;
  private boardOnly = false;
  private boardBg: BoardBackgroundStyle = "grid";
  private theme: CanvasTheme = "light";
  private snapToHalf = true;

  private points: [DragPoint, DragPoint] = [
    { id: "A", x: 1, y: 2, color: "#191944" },
    { id: "B", x: 3, y: 5, color: "#0E9FE0" },
  ];
  private latestHud: GeometryHudDto | null = null;
  private latestGrid: GridAndRootsDto | null = null;
  private latestBatch: BatchedCurvesBinary | null = null;

  // Multi-touch & pointer drag tracking.
  private activePointers = new Map<number, { x: number; y: number }>();
  private draggingPoint: DragPoint | null = null;
  private isPanning = false;
  private panStartX = 0;
  private panStartY = 0;
  private panOriginX = 0;
  private panOriginY = 0;
  private lastPinchDist = 0;

  private rafActivePending = false;
  private viewportFetchPending = false;
  private fetchToken = 0;
  private callbacks: CanvasCallbacks;

  constructor(container: HTMLElement, callbacks: CanvasCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.boardOnly = callbacks.boardOnly ?? false;

    this.gridCanvas = this.makeLayerCanvas("layer-grid");
    this.curvesCanvas = this.makeLayerCanvas("layer-curves");
    this.activeCanvas = this.makeLayerCanvas("layer-active");

    this.gridCtx = this.gridCanvas.getContext("2d")!;
    this.curvesCtx = this.curvesCanvas.getContext("2d")!;
    this.activeCtx = this.activeCanvas.getContext("2d")!;

    this.bindInteractions();
    this.resize(true);

    const ro = new ResizeObserver(() => this.resize(false));
    ro.observe(this.container);
  }

  private makeLayerCanvas(className: string): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.className = `canvas-layer ${className}`;
    this.container.appendChild(c);
    return c;
  }

  public setCurves(curves: CurveItem[]): void {
    this.curves = curves;
    this.scheduleViewportSync();
  }

  public setShowVectors(show: boolean): void {
    this.showVectors = show;
    this.scheduleActiveRedraw();
  }

  public setBoardBackground(style: BoardBackgroundStyle): void {
    this.boardBg = style;
    this.drawLayer1Grid();
  }

  public setShowCartesian(show: boolean): void {
    this.showCartesian = show;
    this.drawLayer1Grid();
    this.drawLayer2Curves(this.curves.filter((c) => c.visible && c.expression.trim().length > 0));
    this.drawLayer3Active();
  }

  public setTheme(theme: CanvasTheme): void {
    this.theme = theme;
    this.drawLayer1Grid();
    this.drawLayer2Curves(this.curves.filter((c) => c.visible && c.expression.trim().length > 0));
    this.drawLayer3Active();
  }

  public setSnapToHalf(snap: boolean): void {
    this.snapToHalf = snap;
  }

  public getPoints(): [DragPoint, DragPoint] {
    return this.points;
  }

  public resetView(): void {
    this.originX = this.width * 0.5;
    this.originY = this.height * 0.55;
    this.scale = Math.min(this.width, this.height) < 500 ? 42 : 56;
    this.callbacks.onViewportTransform?.();
    this.scheduleViewportSync();
  }

  /** Centers the board camera onto a world coordinate `(wx, wy)` (used by Kartu jump-to-card). */
  public centerOnWorld(wx: number, wy: number): void {
    this.originX = this.width * 0.42 - wx * this.scale;
    this.originY = this.height * 0.42 + wy * this.scale;
    this.callbacks.onViewportTransform?.();
    this.drawLayer1Grid();
    this.scheduleViewportSync();
  }

  public zoomBy(factor: number, cx = this.width * 0.5, cy = this.height * 0.5): void {
    const worldX = this.screenToWorldX(cx);
    const worldY = this.screenToWorldY(cy);
    this.scale = Math.max(8, Math.min(480, this.scale * factor));
    this.originX = cx - worldX * this.scale;
    this.originY = cy + worldY * this.scale;
    this.callbacks.onViewportTransform?.();
    this.drawLayer1Grid();
    this.scheduleViewportSync();
  }

  public getZoomFactor(): number {
    return this.scale / 56;
  }

  public worldToScreenX(wx: number): number {
    return this.originX + wx * this.scale;
  }

  /** Screen Y is inverted from Cartesian Y: yScreen = originY - (yWorld * scale). */
  public worldToScreenY(wy: number): number {
    return this.originY - wy * this.scale;
  }

  public screenToWorldX(sx: number): number {
    return (sx - this.originX) / this.scale;
  }

  public screenToWorldY(sy: number): number {
    return (this.originY - sy) / this.scale;
  }

  public resize(centerOrigin: boolean): void {
    const rect = this.container.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return;
    const w = Math.max(200, Math.floor(rect.width));
    const h = Math.max(200, Math.floor(rect.height));
    const dpr = Math.min(window.devicePixelRatio || 1, 3);

    const prevW = this.width;
    const prevH = this.height;
    this.width = w;
    this.height = h;
    this.dpr = dpr;

    for (const c of [this.gridCanvas, this.curvesCanvas, this.activeCanvas]) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
      c.style.width = `${w}px`;
      c.style.height = `${h}px`;
    }

    if (centerOrigin) {
      this.originX = w * 0.5;
      this.originY = h * 0.55;
      this.scale = Math.min(w, h) < 500 ? 42 : 56;
    } else {
      this.originX += (w - prevW) * 0.5;
      this.originY += (h - prevH) * 0.5;
    }

    this.callbacks.onViewportTransform?.();
    if (this.boardOnly) {
      this.drawLayer1Grid();
    } else {
      this.scheduleViewportSync();
      void this.refreshGeometryHud();
    }
  }

  private bindInteractions(): void {
    const el = this.activeCanvas;

    el.addEventListener("pointerdown", (e) => {
      el.setPointerCapture(e.pointerId);
      const pt = this.localPoint(e);
      this.activePointers.set(e.pointerId, pt);

      if (this.activePointers.size === 2) {
        this.draggingPoint = null;
        this.isPanning = false;
        this.lastPinchDist = this.pinchDistance();
        return;
      }

      // Check 26px touch-friendly hit radius around draggable points A and B (only on Grafik tab).
      const hit = !this.boardOnly && this.showCartesian ? this.hitTestPoint(pt.x, pt.y) : null;
      if (hit) {
        this.draggingPoint = hit;
        this.isPanning = false;
      } else {
        this.draggingPoint = null;
        this.isPanning = true;
        this.panStartX = pt.x;
        this.panStartY = pt.y;
        this.panOriginX = this.originX;
        this.panOriginY = this.originY;
      }
    });

    el.addEventListener("pointermove", (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const pt = this.localPoint(e);
      this.activePointers.set(e.pointerId, pt);

      if (this.activePointers.size === 2) {
        const dist = this.pinchDistance();
        if (this.lastPinchDist > 10 && dist > 10) {
          const mid = this.pinchMidpoint();
          this.zoomBy(dist / this.lastPinchDist, mid.x, mid.y);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.draggingPoint) {
        let wx = this.screenToWorldX(pt.x);
        let wy = this.screenToWorldY(pt.y);
        if (this.snapToHalf) {
          wx = Math.round(wx * 2) / 2;
          wy = Math.round(wy * 2) / 2;
        } else {
          wx = Math.round(wx * 10) / 10;
          wy = Math.round(wy * 10) / 10;
        }
        if (wx !== this.draggingPoint.x || wy !== this.draggingPoint.y) {
          this.draggingPoint.x = wx;
          this.draggingPoint.y = wy;
          // ONLY Layer 3 redraws during point drag (Layers 1 & 2 stay untouched!).
          this.scheduleActiveRedraw();
          void this.refreshGeometryHud();
        }
      } else if (this.isPanning) {
        this.originX = this.panOriginX + (pt.x - this.panStartX);
        this.originY = this.panOriginY + (pt.y - this.panStartY);
        // Immediately keep world-anchored cards & dot-grid in locked 60fps phase!
        this.callbacks.onViewportTransform?.();
        this.drawLayer1Grid();
        if (!this.boardOnly && this.showCartesian) {
          this.drawLayer3Active();
          this.scheduleViewportSync();
        }
      }
    });

    const endPointer = (e: PointerEvent) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
      }
      if (this.activePointers.size === 0) {
        this.draggingPoint = null;
        this.isPanning = false;
      }
    };

    el.addEventListener("pointerup", endPointer);
    el.addEventListener("pointercancel", endPointer);

    el.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        const pt = this.localPoint(e);
        const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoomBy(factor, pt.x, pt.y);
      },
      { passive: false },
    );
  }

  private localPoint(e: MouseEvent | PointerEvent): { x: number; y: number } {
    const r = this.activeCanvas.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private hitTestPoint(sx: number, sy: number): DragPoint | null {
    for (const p of this.points) {
      const px = this.worldToScreenX(p.x);
      const py = this.worldToScreenY(p.y);
      if (Math.hypot(sx - px, sy - py) <= 26) {
        return p;
      }
    }
    return null;
  }

  private pinchDistance(): number {
    const pts = Array.from(this.activePointers.values());
    if (pts.length < 2) return 0;
    return Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  }

  private pinchMidpoint(): { x: number; y: number } {
    const pts = Array.from(this.activePointers.values());
    return {
      x: 0.5 * (pts[0].x + pts[1].x),
      y: 0.5 * (pts[0].y + pts[1].y),
    };
  }

  /** Syncs Layer 1 (Grid) + Layer 2 (Binary Curves) + Layer 3 (Active) after viewport/curve change. */
  public scheduleViewportSync(): void {
    if (this.boardOnly) {
      this.drawLayer1Grid();
      return;
    }
    if (this.viewportFetchPending) return;
    this.viewportFetchPending = true;
    requestAnimationFrame(() => {
      this.viewportFetchPending = false;
      void this.syncViewportWithCore();
    });
  }

  private async syncViewportWithCore(): Promise<void> {
    const token = ++this.fetchToken;
    const xMin = this.screenToWorldX(0);
    const xMax = this.screenToWorldX(this.width);
    const yMin = this.screenToWorldY(this.height);
    const yMax = this.screenToWorldY(0);

    const visibleCurves = this.curves.filter((c) => c.visible && c.expression.trim().length > 0);
    const exprs = visibleCurves.map((c) => c.expression);

    try {
      const [gridRes, batchRes] = await Promise.all([
        computeGridAndRoots(exprs, xMin, xMax, yMin, yMax),
        sampleCurvesBinary(exprs, xMin, xMax, yMin, yMax, this.width, this.height),
      ]);

      if (token !== this.fetchToken) return;
      this.latestGrid = gridRes;
      this.latestBatch = batchRes;

      this.drawLayer1Grid();
      this.drawLayer2Curves(visibleCurves);
      this.drawLayer3Active();
    } catch {
      // Keep previous frame intact if transient IPC call fails.
    }
  }

  public async refreshGeometryHud(): Promise<void> {
    if (this.boardOnly) return;
    const [a, b] = this.points;
    try {
      const hud = await analyzePointsAndVectors(a.x, a.y, b.x, b.y);
      this.latestHud = hud;
      this.callbacks.onGeometryHud?.(hud, a, b);
      this.scheduleActiveRedraw();
    } catch {
      // Ignore transient errors while dragging.
    }
  }

  private scheduleActiveRedraw(): void {
    if (this.rafActivePending) return;
    this.rafActivePending = true;
    requestAnimationFrame(() => {
      this.rafActivePending = false;
      this.drawLayer3Active();
    });
  }

  /** LAYER 1: Heckbert 1-2-5 Grid & Axes (pixel-snapped 0.5px for crisp HiDPI lines). */
  private drawLayer1Grid(): void {
    const ctx = this.gridCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    const isDark = this.theme === "dark";

    // Soft Drafting Paper (low-glare) or Midnight Blueprint background.
    ctx.fillStyle = isDark ? "#0F132B" : "#EBF0F7";
    ctx.fillRect(0, 0, this.width, this.height);

    if (this.boardOnly) {
      const step = Math.max(20, Math.min(64, this.scale * 0.5));
      const startX = ((this.originX % step) + step) % step;
      const startY = ((this.originY % step) + step) % step;
      if (this.boardBg === "dots") {
        ctx.fillStyle = isDark ? "rgba(139, 163, 214, 0.26)" : "rgba(25, 34, 78, 0.30)";
        const dotSize = isDark ? 1.7 : 2.0;
        for (let x = startX; x < this.width; x += step) {
          for (let y = startY; y < this.height; y += step) {
            ctx.fillRect(x, y, dotSize, dotSize);
          }
        }
      } else {
        // Crisp notebook square grid locked to world space (no X-Y axis clutter).
        ctx.strokeStyle = isDark ? "#1B234A" : "#D4DFEE";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = startX; x < this.width; x += step) {
          const sx = Math.floor(x) + 0.5;
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, this.height);
        }
        for (let y = startY; y < this.height; y += step) {
          const sy = Math.floor(y) + 0.5;
          ctx.moveTo(0, sy);
          ctx.lineTo(this.width, sy);
        }
        ctx.stroke();

        // Subtle major grid line every 4 cells for spatial orientation.
        const majorStep = step * 4;
        const mStartX = ((this.originX % majorStep) + majorStep) % majorStep;
        const mStartY = ((this.originY % majorStep) + majorStep) % majorStep;
        ctx.strokeStyle = isDark ? "#1e2750" : "#C6D3E6";
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let x = mStartX; x < this.width; x += majorStep) {
          const sx = Math.floor(x) + 0.5;
          ctx.moveTo(sx, 0);
          ctx.lineTo(sx, this.height);
        }
        for (let y = mStartY; y < this.height; y += majorStep) {
          const sy = Math.floor(y) + 0.5;
          ctx.moveTo(0, sy);
          ctx.lineTo(this.width, sy);
        }
        ctx.stroke();
      }
      return;
    }

    if (!this.showCartesian) {
      // Infinite panning dot-grid whiteboard locked to (originX, originY).
      const step = Math.max(16, Math.min(56, this.scale * 0.5));
      const startX = ((this.originX % step) + step) % step;
      const startY = ((this.originY % step) + step) % step;
      ctx.fillStyle = isDark ? "rgba(139, 163, 214, 0.24)" : "rgba(25, 34, 78, 0.28)";
      const dotSize = isDark ? 1.6 : 1.9;
      for (let x = startX; x < this.width; x += step) {
        for (let y = startY; y < this.height; y += step) {
          ctx.fillRect(x, y, dotSize, dotSize);
        }
      }
      return;
    }

    const grid = this.latestGrid;
    if (!grid) return;

    const xMin = this.screenToWorldX(0);
    const xMax = this.screenToWorldX(this.width);
    const yMin = this.screenToWorldY(this.height);
    const yMax = this.screenToWorldY(0);

    // Minor grid lines.
    ctx.strokeStyle = isDark ? "#151b3a" : "#DCE5F2";
    ctx.lineWidth = 1;
    ctx.beginPath();
    const xMinor = grid.x_grid.minor_step;
    if (xMinor > 0 && xMinor * this.scale >= 6) {
      const start = Math.ceil(xMin / xMinor) * xMinor;
      for (let x = start; x <= xMax; x += xMinor) {
        const sx = Math.floor(this.worldToScreenX(x)) + 0.5;
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx, this.height);
      }
    }
    const yMinor = grid.y_grid.minor_step;
    if (yMinor > 0 && yMinor * this.scale >= 6) {
      const start = Math.ceil(yMin / yMinor) * yMinor;
      for (let y = start; y <= yMax; y += yMinor) {
        const sy = Math.floor(this.worldToScreenY(y)) + 0.5;
        ctx.moveTo(0, sy);
        ctx.lineTo(this.width, sy);
      }
    }
    ctx.stroke();

    // Major 1-2-5 grid lines.
    ctx.strokeStyle = isDark ? "#212b57" : "#BCCCE0";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const tx of grid.x_grid.major_ticks) {
      const sx = Math.floor(this.worldToScreenX(tx)) + 0.5;
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, this.height);
    }
    for (const ty of grid.y_grid.major_ticks) {
      const sy = Math.floor(this.worldToScreenY(ty)) + 0.5;
      ctx.moveTo(0, sy);
      ctx.lineTo(this.width, sy);
    }
    ctx.stroke();

    // Primary X & Y Cartesian axes.
    const axY = Math.floor(this.originY) + 0.5;
    const axX = Math.floor(this.originX) + 0.5;
    ctx.strokeStyle = isDark ? "#7E94C9" : "#1B2452";
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    if (axY >= 0 && axY <= this.height) {
      ctx.moveTo(0, axY);
      ctx.lineTo(this.width, axY);
    }
    if (axX >= 0 && axX <= this.width) {
      ctx.moveTo(axX, 0);
      ctx.lineTo(axX, this.height);
    }
    ctx.stroke();

    // Crisp numeric tick labels.
    ctx.fillStyle = isDark ? "#8EA2CF" : "#334166";
    ctx.font = '500 11px ui-monospace, "JetBrains Mono", monospace';
    const labelY = Math.min(Math.max(axY + 14, 14), this.height - 6);
    ctx.textAlign = "center";
    for (const tx of grid.x_grid.major_ticks) {
      if (Math.abs(tx) < 1e-12) continue;
      const sx = this.worldToScreenX(tx);
      if (sx > 18 && sx < this.width - 18) {
        ctx.fillText(formatTick(tx), sx, labelY);
      }
    }

    const labelX = Math.min(Math.max(axX - 6, 36), this.width - 6);
    ctx.textAlign = "right";
    for (const ty of grid.y_grid.major_ticks) {
      if (Math.abs(ty) < 1e-12) continue;
      const sy = this.worldToScreenY(ty);
      if (sy > 12 && sy < this.height - 12) {
        ctx.fillText(formatTick(ty), labelX, sy + 4);
      }
    }
  }

  /** LAYER 2: Batched Binary Curves with NaN Asymptote Breaks. */
  private drawLayer2Curves(visibleCurves: CurveItem[]): void {
    const ctx = this.curvesCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (this.boardOnly || !this.showCartesian) return;
    const batch = this.latestBatch;
    if (!batch) return;

    const isDark = this.theme === "dark";
    const pts = batch.points;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";

    for (let cIdx = 0; cIdx < visibleCurves.length; cIdx++) {
      const range = batch.ranges[cIdx];
      if (!range) continue;
      const [start, end] = range;
      if (end <= start) continue;

      const baseColor = visibleCurves[cIdx].color;
      ctx.strokeStyle = isDark && baseColor === "#22308C" ? "#7EA0FF" : baseColor;
      ctx.lineWidth = 2.4;
      ctx.beginPath();

      let penDown = false;
      for (let i = start; i + 1 < end; i += 2) {
        const wx = pts[i];
        const wy = pts[i + 1];
        if (Number.isNaN(wx) || Number.isNaN(wy)) {
          penDown = false;
          continue;
        }
        const sx = this.worldToScreenX(wx);
        const sy = this.worldToScreenY(wy);
        if (!penDown) {
          ctx.moveTo(sx, sy);
          penDown = true;
        } else {
          ctx.lineTo(sx, sy);
        }
      }
      ctx.stroke();
    }
  }

  /** LAYER 3: 60fps Draggable Points A/B, Δx/Δy Triangle, Vectors & Roots. */
  private drawLayer3Active(): void {
    const ctx = this.activeCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (this.boardOnly || !this.showCartesian) return;
    const isDark = this.theme === "dark";

    // 1. Roots & Intersections from Brent solver.
    if (this.latestGrid) {
      for (const [rx, ry] of this.latestGrid.roots) {
        const sx = this.worldToScreenX(rx);
        const sy = this.worldToScreenY(ry);
        ctx.fillStyle = isDark ? "#0F132B" : "#FFFFFF";
        ctx.strokeStyle = "#F06055";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      for (const [ix, iy] of this.latestGrid.intersections) {
        const sx = this.worldToScreenX(ix);
        const sy = this.worldToScreenY(iy);
        ctx.fillStyle = "#22C58B";
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    const [a, b] = this.points;
    const ax = this.worldToScreenX(a.x);
    const ay = this.worldToScreenY(a.y);
    const bx = this.worldToScreenX(b.x);
    const by = this.worldToScreenY(b.y);

    // 2. Right-triangle Δx / Δy projection between A and B.
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = isDark ? "#7E94C9" : "#64748B";
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.restore();

    // Segment AB.
    ctx.strokeStyle = isDark ? "#E8EEF8" : "#191944";
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();

    // Δx and Δy crisp inline labels.
    ctx.font = '600 11px ui-monospace, "JetBrains Mono", monospace';
    ctx.fillStyle = isDark ? "#CBD5E1" : "#334155";
    ctx.textAlign = "center";
    ctx.fillText(`Δx=${formatTick(b.x - a.x)}`, (ax + bx) * 0.5, ay + (b.y >= a.y ? 15 : -8));
    ctx.textAlign = "left";
    ctx.fillText(`Δy=${formatTick(b.y - a.y)}`, bx + 7, (ay + by) * 0.5 + 4);

    // 3. Optional 2D Vector Overlay from Origin (vA, vB, and Cyan Resultant vA + vB).
    if (this.showVectors && this.latestHud) {
      const ox = this.worldToScreenX(0);
      const oy = this.worldToScreenY(0);
      const rx = this.worldToScreenX(this.latestHud.resultant_x);
      const ry = this.worldToScreenY(this.latestHud.resultant_y);

      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? "rgba(51, 195, 255, 0.45)" : "rgba(14, 159, 224, 0.45)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(rx, ry);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.restore();

      this.drawVectorArrow(
        ctx,
        ox,
        oy,
        ax,
        ay,
        isDark ? "rgba(226, 232, 240, 0.78)" : "rgba(25, 25, 68, 0.72)",
        2,
      );
      this.drawVectorArrow(
        ctx,
        ox,
        oy,
        bx,
        by,
        isDark ? "rgba(51, 195, 255, 0.85)" : "rgba(14, 159, 224, 0.85)",
        2,
      );
      this.drawVectorArrow(ctx, ox, oy, rx, ry, isDark ? "#33C3FF" : "#0E9FE0", 2.8);

      ctx.fillStyle = isDark ? "#53D0FF" : "#0A7BB2";
      ctx.font = '700 11px ui-monospace, "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText("R = u + v", rx + 8, ry - 6);
    }

    // 4. Draggable Handles A & B.
    for (const p of this.points) {
      const px = this.worldToScreenX(p.x);
      const py = this.worldToScreenY(p.y);
      const isDragging = this.draggingPoint === p;
      const strokeColor = isDark && p.id === "A" ? "#A5B4FC" : p.color;

      ctx.fillStyle = isDragging
        ? "rgba(51, 195, 255, 0.28)"
        : isDark
          ? "rgba(165, 180, 252, 0.16)"
          : "rgba(25, 25, 68, 0.10)";
      ctx.beginPath();
      ctx.arc(px, py, isDragging ? 18 : 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = isDark ? "#0F132B" : "#FFFFFF";
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 7, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? "#F1F5F9" : "#0F172A";
      ctx.font = '700 12px ui-monospace, "JetBrains Mono", monospace';
      ctx.textAlign = "left";
      ctx.fillText(`${p.id}(${formatTick(p.x)}, ${formatTick(p.y)})`, px + 11, py - 10);
    }
  }

  private drawVectorArrow(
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
}

function formatTick(v: number): string {
  if (Math.abs(v) < 1e-10) return "0";
  if (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) return v.toExponential(1);
  return Number(v.toFixed(4)).toString();
}
