import {
  type BoardBackgroundStyle,
  drawBoardBackdrop,
} from "./boardBackdrop";
import { type BoardCanvasPalette } from "./boardTheme";
import {
  type BatchedCurvesBinary,
  type GeometryHudDto,
  type GridAndRootsDto,
  type ImplicitGraphSampleDto,
  analyzePointsAndVectors,
  computeGridAndRoots,
  sampleCurvesBinary,
  sampleImplicitGraphs,
} from "./bridge";
import { classifyGraphExpression, drawImplicitGraphSamples } from "./graph/implicitPlot";

export type { BoardBackgroundStyle };
export type CanvasTheme = "light" | "dark";
export type BoardDrawMode = "off" | "pen" | "highlighter" | "eraser";

export interface BoardStroke {
  id: string;
  tool: "pen" | "highlighter";
  color: string;
  /** Stroke width in world units (scaled proportionally with camera zoom). */
  width: number;
  /** World-space polyline vertices `[wx, wy]`. */
  points: [number, number][];
}

export interface BoardBranchLink {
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

export interface TraceMarker {
  wx: number;
  wy: number;
  kind: "root" | "intersection" | "y_intercept" | "curve";
  label: string;
  color: string;
}

export interface CanvasCallbacks {
  boardOnly?: boolean;
  onGeometryHud?: (hud: GeometryHudDto, a: DragPoint, b: DragPoint) => void;
  onViewportTransform?: (isInteractive?: boolean) => void;
  onStrokesChange?: () => void;
  onImplicitSamples?: (curves: CurveItem[], samples: (ImplicitGraphSampleDto | null)[]) => void;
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
  private params: Record<string, number> = {};
  private showVectors = true;
  private showPointsAB = true;
  private traceMode = false;
  private activeTrace: TraceMarker | null = null;
  private showCartesian = true;
  private boardOnly = false;
  private boardBg: BoardBackgroundStyle = "orbital";
  private boardPalette: BoardCanvasPalette | null = null;
  private theme: CanvasTheme = "light";
  private snapToHalf = true;

  // World-space freehand pen / highlighter state (boardOnly).
  private drawMode: BoardDrawMode = "off";
  private drawColor = "#0284c7";
  private drawWidthPx = 3;
  private strokes: BoardStroke[] = [];
  private activeStroke: BoardStroke | null = null;
  private isErasing = false;
  private lastDrawScreenX = 0;
  private lastDrawScreenY = 0;

  private points: [DragPoint, DragPoint] = [
    { id: "A", x: 1, y: 2, color: "#191944" },
    { id: "B", x: 3, y: 5, color: "#0E9FE0" },
  ];
  private latestHud: GeometryHudDto | null = null;
  private latestGrid: GridAndRootsDto | null = null;
  private latestBatch: BatchedCurvesBinary | null = null;
  private latestImplicitSamples: (ImplicitGraphSampleDto | null)[] = [];
  private implicitSettleTimer: number | null = null;
  private implicitInteractive = false;
  private latestVisibleCurves: CurveItem[] = [];
  private branchLinks: BoardBranchLink[] = [];

  // Multi-touch & pointer drag tracking.
  private activePointers = new Map<number, { x: number; y: number }>();
  private draggingPoint: DragPoint | null = null;
  private wheelRafId: number | null = null;
  private pendingWheelFactor = 1;
  private pendingWheelX = 0;
  private pendingWheelY = 0;
  private layer2DrawnInFrame = false;
  private isTracing = false;
  private isPanning = false;
  private pointerMoved = false;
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

  public setParameters(params: Record<string, number>): void {
    this.params = { ...params };
    this.scheduleViewportSync();
  }

  public setShowVectors(show: boolean): void {
    this.showVectors = show;
    this.scheduleActiveRedraw();
  }

  public setShowPointsAB(show: boolean): void {
    this.showPointsAB = show;
    this.scheduleActiveRedraw();
  }

  public setTraceMode(enabled: boolean): void {
    this.traceMode = enabled;
    if (!enabled) {
      this.activeTrace = null;
    }
    this.scheduleActiveRedraw();
  }

  public clearTrace(): void {
    if (this.activeTrace) {
      this.activeTrace = null;
      this.scheduleActiveRedraw();
    }
  }

  public setBoardBackground(style: BoardBackgroundStyle): void {
    this.boardBg = style;
    this.drawLayer1Grid();
  }

  public setBoardTint(palette: BoardCanvasPalette | null): void {
    this.boardPalette = palette;
    this.drawLayer1Grid();
  }

  public setBranchLinks(links: BoardBranchLink[]): void {
    this.branchLinks = links;
    if (this.boardOnly) {
      this.drawLayer2Strokes();
      this.layer2DrawnInFrame = true;
    }
  }

  public setDrawMode(mode: BoardDrawMode): void {
    this.drawMode = mode;
    this.activeStroke = null;
    this.isErasing = false;
    this.activeCanvas.style.cursor =
      mode === "off" ? "" : mode === "eraser" ? "cell" : "crosshair";
    this.clearLayer3Active();
  }

  public getDrawMode(): BoardDrawMode {
    return this.drawMode;
  }

  public setDrawStyle(color: string, widthPx?: number): void {
    this.drawColor = color;
    if (typeof widthPx === "number" && widthPx > 0) {
      this.drawWidthPx = widthPx;
    }
  }

  public getStrokes(): BoardStroke[] {
    return this.strokes.map((s) => ({
      ...s,
      points: s.points.map(([x, y]) => [x, y] as [number, number]),
    }));
  }

  public setStrokes(next: BoardStroke[]): void {
    this.strokes = Array.isArray(next)
      ? next
          .filter((s) => s && Array.isArray(s.points) && s.points.length >= 2)
          .map((s) => ({
            id: s.id || `st_${Date.now()}`,
            tool: s.tool === "highlighter" ? "highlighter" : "pen",
            color: s.color || "#0284c7",
            width: Number.isFinite(s.width) && s.width > 0 ? s.width : 0.055,
            points: s.points.map(([x, y]) => [Number(x), Number(y)] as [number, number]),
          }))
      : [];
    this.activeStroke = null;
    this.drawLayer2Strokes();
    this.clearLayer3Active();
  }

  public undoStroke(): boolean {
    if (this.strokes.length === 0) return false;
    this.strokes.pop();
    this.drawLayer2Strokes();
    this.callbacks.onStrokesChange?.();
    return true;
  }

  public clearStrokes(): void {
    if (this.strokes.length === 0) return;
    this.strokes = [];
    this.activeStroke = null;
    this.drawLayer2Strokes();
    this.clearLayer3Active();
    this.callbacks.onStrokesChange?.();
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
    if (this.boardOnly) {
      this.drawLayer2Strokes();
    } else {
      this.drawLayer2Curves(this.curves.filter((c) => c.visible && c.expression.trim().length > 0));
      this.drawLayer3Active();
    }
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
    if (!this.boardOnly && this.showCartesian) {
      this.drawLayer2Curves(this.latestVisibleCurves);
      this.drawLayer3Active();
    }
    this.scheduleViewportSync();
  }

  public zoomBy(
    factor: number,
    cx = this.width * 0.5,
    cy = this.height * 0.5,
    isInteractive = false,
  ): void {
    const worldX = this.screenToWorldX(cx);
    const worldY = this.screenToWorldY(cy);
    this.scale = Math.max(8, Math.min(480, this.scale * factor));
    this.originX = cx - worldX * this.scale;
    this.originY = cy + worldY * this.scale;
    this.layer2DrawnInFrame = false;
    this.callbacks.onViewportTransform?.(isInteractive);
    this.drawLayer1Grid();
    if (this.boardOnly) {
      if (!this.layer2DrawnInFrame) {
        this.drawLayer2Strokes();
      }
      return;
    }
    if (this.showCartesian) {
      this.drawLayer2Curves(this.latestVisibleCurves);
      this.drawLayer3Active();
    }
    this.scheduleViewportSync(isInteractive);
  }

  public getZoomFactor(): number {
    return this.scale / 56;
  }

  /** Sets the board zoom factor directly (e.g. `1.0` for 100%) anchored around the viewport center. */
  public setZoomFactor(factor: number): void {
    const cx = this.width * 0.5;
    const cy = this.height * 0.5;
    const worldX = this.screenToWorldX(cx);
    const worldY = this.screenToWorldY(cy);
    this.scale = Math.max(8, Math.min(480, factor * 56));
    this.originX = cx - worldX * this.scale;
    this.originY = cy + worldY * this.scale;
    this.callbacks.onViewportTransform?.();
    this.drawLayer1Grid();
    if (!this.boardOnly && this.showCartesian) {
      this.drawLayer2Curves(this.latestVisibleCurves);
      this.drawLayer3Active();
    }
    this.scheduleViewportSync();
  }

  /** Fits the camera smoothly around a world bounding box with comfortable padding on desktop & mobile. */
  public fitWorldBounds(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    padPx = 56,
  ): void {
    const usableW = Math.max(120, this.width - padPx * 2);
    const usableH = Math.max(120, this.height - padPx * 2 - 48);
    const worldW = Math.max(1, maxX - minX);
    const worldH = Math.max(1, maxY - minY);
    const targetScale = Math.max(22, Math.min(72, Math.min(usableW / worldW, usableH / worldH)));
    const cxWorld = (minX + maxX) * 0.5;
    const cyWorld = (minY + maxY) * 0.5;
    this.scale = targetScale;
    this.originX = this.width * 0.5 - cxWorld * this.scale;
    this.originY = this.height * 0.5 + cyWorld * this.scale + 8;
    this.callbacks.onViewportTransform?.();
    this.drawLayer1Grid();
    if (!this.boardOnly && this.showCartesian) {
      this.drawLayer2Curves(this.latestVisibleCurves);
      this.drawLayer3Active();
    }
    this.scheduleViewportSync();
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
      this.drawLayer2Strokes();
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
        this.isTracing = false;
        this.isPanning = false;
        this.activeStroke = null;
        this.isErasing = false;
        this.clearLayer3Active();
        this.lastPinchDist = this.pinchDistance();
        return;
      }

      this.pointerMoved = false;
      this.panStartX = pt.x;
      this.panStartY = pt.y;

      // Board freehand pen / highlighter / eraser mode (left mouse / 1-finger touch; middle click still pans).
      if (this.boardOnly && this.drawMode !== "off" && e.button !== 1) {
        this.isPanning = false;
        if (this.drawMode === "eraser") {
          this.isErasing = true;
          this.eraseStrokesNearScreen(pt.x, pt.y);
          return;
        }
        const wx = this.screenToWorldX(pt.x);
        const wy = this.screenToWorldY(pt.y);
        const basePx = this.drawMode === "highlighter" ? 16 : this.drawWidthPx;
        this.activeStroke = {
          id: `stk_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          tool: this.drawMode,
          color: this.drawColor,
          width: basePx / Math.max(16, this.scale),
          points: [
            [wx, wy],
            [wx + 0.001, wy],
          ],
        };
        this.lastDrawScreenX = pt.x;
        this.lastDrawScreenY = pt.y;
        this.drawLayer3ActiveStroke();
        return;
      }

      // In Trace mode, single-finger drag smoothly traces curves & key points!
      if (!this.boardOnly && this.showCartesian && this.traceMode) {
        this.draggingPoint = null;
        this.isPanning = false;
        this.isTracing = true;
        this.updateTraceAtScreen(pt.x, pt.y, true);
        return;
      }

      // Check 26px touch-friendly hit radius around draggable points A and B (only on Grafik tab).
      const hit =
        !this.boardOnly && this.showCartesian && this.showPointsAB
          ? this.hitTestPoint(pt.x, pt.y)
          : null;
      if (hit) {
        this.draggingPoint = hit;
        this.isTracing = false;
        this.isPanning = false;
      } else {
        this.draggingPoint = null;
        this.isTracing = false;
        this.isPanning = true;
        this.panOriginX = this.originX;
        this.panOriginY = this.originY;
      }
    });

    el.addEventListener("pointermove", (e) => {
      if (!this.activePointers.has(e.pointerId)) return;
      const pt = this.localPoint(e);
      this.activePointers.set(e.pointerId, pt);

      if (Math.hypot(pt.x - this.panStartX, pt.y - this.panStartY) > 5) {
        this.pointerMoved = true;
      }

      if (this.activePointers.size === 2) {
        const dist = this.pinchDistance();
        if (this.lastPinchDist > 10 && dist > 10) {
          const mid = this.pinchMidpoint();
          this.zoomBy(dist / this.lastPinchDist, mid.x, mid.y);
        }
        this.lastPinchDist = dist;
        return;
      }

      if (this.boardOnly && this.isErasing) {
        this.eraseStrokesNearScreen(pt.x, pt.y);
        return;
      }

      if (this.boardOnly && this.activeStroke) {
        if (Math.hypot(pt.x - this.lastDrawScreenX, pt.y - this.lastDrawScreenY) >= 2.8) {
          this.activeStroke.points.push([this.screenToWorldX(pt.x), this.screenToWorldY(pt.y)]);
          this.lastDrawScreenX = pt.x;
          this.lastDrawScreenY = pt.y;
          this.drawLayer3ActiveStroke();
        }
        return;
      }

      if (this.isTracing) {
        this.updateTraceAtScreen(pt.x, pt.y, true);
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
        // Jaga posisi kartu dan grid tetap sinkron tanpa menggambar ulang Layer 2 dua kali.
        this.layer2DrawnInFrame = false;
        this.callbacks.onViewportTransform?.(true);
        this.drawLayer1Grid();
        if (this.boardOnly) {
          if (!this.layer2DrawnInFrame) {
            this.drawLayer2Strokes();
          }
        } else if (this.showCartesian) {
          this.drawLayer2Curves(this.latestVisibleCurves);
          this.drawLayer3Active();
          this.scheduleViewportSync(true);
        }
      }
    });

    const endPointer = (e: PointerEvent) => {
      const wasTap =
        e.type === "pointerup" &&
        !this.pointerMoved &&
        !this.draggingPoint &&
        !this.isTracing &&
        this.activePointers.size === 1;
      const tapPt = this.activePointers.get(e.pointerId);

      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.lastPinchDist = 0;
      }
      if (this.activePointers.size === 0) {
        if (this.boardOnly && this.activeStroke) {
          if (this.activeStroke.points.length >= 2) {
            this.strokes.push(this.activeStroke);
            this.drawLayer2Strokes();
            this.callbacks.onStrokesChange?.();
          }
          this.activeStroke = null;
          this.clearLayer3Active();
        }
        this.isErasing = false;
        this.draggingPoint = null;
        this.isTracing = false;
        this.isPanning = false;
      }

      // Quick tap on a curve or key point shows its coordinates even when Trace mode is off!
      if (wasTap && tapPt && !this.boardOnly && this.showCartesian) {
        this.updateTraceAtScreen(tapPt.x, tapPt.y, false);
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
        this.pendingWheelFactor *= factor;
        this.pendingWheelX = pt.x;
        this.pendingWheelY = pt.y;
        if (this.wheelRafId === null) {
          this.wheelRafId = requestAnimationFrame(() => {
            this.wheelRafId = null;
            const f = this.pendingWheelFactor;
            const cx = this.pendingWheelX;
            const cy = this.pendingWheelY;
            this.pendingWheelFactor = 1;
            if (Math.abs(f - 1) > 1e-6) {
              this.zoomBy(f, cx, cy, true);
            }
          });
        }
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

  /** Syncs Layer 1 (Grid) + Layer 2 (Binary + Implicit Curves) + Layer 3 (Active) after viewport/curve change. */
  public scheduleViewportSync(isInteractive = false): void {
    if (this.boardOnly) {
      this.drawLayer1Grid();
      this.drawLayer2Strokes();
      return;
    }
    if (isInteractive) {
      this.implicitInteractive = true;
      if (this.implicitSettleTimer !== null) window.clearTimeout(this.implicitSettleTimer);
      this.implicitSettleTimer = window.setTimeout(() => {
        this.implicitSettleTimer = null;
        this.implicitInteractive = false;
        this.scheduleViewportSync(false);
      }, 140);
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
    const hasImplicit = exprs.some((e) => classifyGraphExpression(e) !== "explicit");
    const implicitRes = this.implicitInteractive ? 56 : 112;

    try {
      const [gridRes, batchRes, implicitSamples] = await Promise.all([
        computeGridAndRoots(exprs, xMin, xMax, yMin, yMax, this.params).catch(() => null),
        sampleCurvesBinary(exprs, xMin, xMax, yMin, yMax, this.width, this.height, this.params).catch(() => null),
        hasImplicit
          ? sampleImplicitGraphs(exprs, xMin, xMax, yMin, yMax, this.width, this.height, implicitRes, this.params).catch(() => [])
          : Promise.resolve([]),
      ]);
      if (token !== this.fetchToken) return;
      if (gridRes && gridRes.x_grid && gridRes.y_grid) this.latestGrid = gridRes;
      if (batchRes) this.latestBatch = batchRes;
      this.latestImplicitSamples = hasImplicit ? implicitSamples : [];
      this.latestVisibleCurves = visibleCurves;
      this.callbacks.onImplicitSamples?.(visibleCurves, this.latestImplicitSamples);
      this.drawLayer1Grid();
      this.drawLayer2Curves(visibleCurves);
      this.drawLayer3Active();
    } catch {
      // Prevent unhandled promise rejections on transient viewport/canvas sync errors.
    }
  }

  private updateTraceAtScreen(sx: number, sy: number, broadSearch: boolean): void {
    const keySnapRadius = 22;
    let best: TraceMarker | null = null;
    let bestDist = Infinity;

    // 1. Prioritize exact mathematical key points (Intersections, Roots, Y-intercepts).
    if (this.latestGrid) {
      for (const [ix, iy] of this.latestGrid.intersections) {
        const d = Math.hypot(sx - this.worldToScreenX(ix), sy - this.worldToScreenY(iy));
        if (d <= keySnapRadius && d < bestDist) {
          bestDist = d;
          best = { wx: ix, wy: iy, kind: "intersection", label: "Potong", color: "#22C58B" };
        }
      }
      for (const [rx, ry] of this.latestGrid.roots) {
        const d = Math.hypot(sx - this.worldToScreenX(rx), sy - this.worldToScreenY(ry));
        if (d <= keySnapRadius && d < bestDist) {
          bestDist = d;
          best = { wx: rx, wy: ry, kind: "root", label: "Akar", color: "#F06055" };
        }
      }
      for (const [yx, yy] of this.latestGrid.y_intercepts ?? []) {
        const d = Math.hypot(sx - this.worldToScreenX(yx), sy - this.worldToScreenY(yy));
        if (d <= keySnapRadius && d < bestDist) {
          bestDist = d;
          best = { wx: yx, wy: yy, kind: "y_intercept", label: "Potong Y", color: "#8B5CF6" };
        }
      }
    }

    // 2. Otherwise snap to nearest sampled point across visible curves (instant, 0ms IPC).
    if (!best && this.latestBatch) {
      const pts = this.latestBatch.points;
      const maxCurveDist = broadSearch ? 96 : 28;
      for (let cIdx = 0; cIdx < this.latestVisibleCurves.length; cIdx++) {
        const range = this.latestBatch.ranges[cIdx];
        if (!range) continue;
        const [start, end] = range;
        const curve = this.latestVisibleCurves[cIdx];
        for (let i = start; i + 1 < end; i += 2) {
          const wx = pts[i];
          const wy = pts[i + 1];
          if (Number.isNaN(wx) || Number.isNaN(wy)) continue;
          const px = this.worldToScreenX(wx);
          const py = this.worldToScreenY(wy);
          const d = broadSearch
            ? Math.abs(sx - px) + Math.abs(sy - py) * 0.25
            : Math.hypot(sx - px, sy - py);
          if (d < bestDist && Math.hypot(sx - px, sy - py) <= maxCurveDist) {
            bestDist = d;
            best = {
              wx,
              wy,
              kind: "curve",
              label: `y = ${curve.expression}`,
              color: this.theme === "dark" && curve.color === "#22308C" ? "#7EA0FF" : curve.color,
            };
          }
        }
      }
    }

    this.activeTrace = best;
    this.scheduleActiveRedraw();
  }

  public async refreshGeometryHud(): Promise<void> {
    if (this.boardOnly) return;
    const [a, b] = this.points;
    try {
      const hud = await analyzePointsAndVectors(a.x, a.y, b.x, b.y);
      if (!hud || !Number.isFinite(hud.distance_f64) || !Number.isFinite(hud.resultant_x)) return;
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
    const pal = this.boardPalette;

    // Soft Drafting Paper (low-glare), Midnight Blueprint, or WCAG-safe custom tint background.
    ctx.fillStyle = pal ? pal.canvasBg : isDark ? "#0F132B" : "#EBF0F7";
    ctx.fillRect(0, 0, this.width, this.height);

    // Optional Smooth Ambient Lighting radial glow on Layer 1 (zero 60fps overhead!).
    if (this.boardOnly && pal && pal.glowPrimary !== "transparent") {
      const r1 = Math.max(this.width, this.height) * 0.72;
      const g1 = ctx.createRadialGradient(
        this.width * 0.16,
        this.height * 0.12,
        0,
        this.width * 0.16,
        this.height * 0.12,
        r1,
      );
      g1.addColorStop(0, pal.glowPrimary);
      g1.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g1;
      ctx.fillRect(0, 0, this.width, this.height);

      if (pal.glowSecondary !== "transparent") {
        const r2 = Math.max(this.width, this.height) * 0.65;
        const g2 = ctx.createRadialGradient(
          this.width * 0.86,
          this.height * 0.84,
          0,
          this.width * 0.86,
          this.height * 0.84,
          r2,
        );
        g2.addColorStop(0, pal.glowSecondary);
        g2.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = g2;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    if (this.boardOnly) {
      drawBoardBackdrop({
        ctx,
        width: this.width,
        height: this.height,
        originX: this.originX,
        originY: this.originY,
        scale: this.scale,
        isDark,
        style: this.boardBg,
        palette: pal,
      });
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
    const isDark = this.theme === "dark";
    if (this.latestImplicitSamples.length > 0) {
      drawImplicitGraphSamples(
        ctx,
        this.latestImplicitSamples,
        visibleCurves.map((c) => c.color),
        isDark,
        (wx) => this.worldToScreenX(wx),
        (wy) => this.worldToScreenY(wy),
      );
    }

    const batch = this.latestBatch;
    if (!batch) return;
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

    // 1. Roots, Y-Intercepts & Intersections from Brent solver.
    if (this.latestGrid) {
      for (const [yx, yy] of this.latestGrid.y_intercepts ?? []) {
        const sx = this.worldToScreenX(yx);
        const sy = this.worldToScreenY(yy);
        ctx.fillStyle = isDark ? "#0F132B" : "#FFFFFF";
        ctx.strokeStyle = "#8B5CF6";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(sx, sy, 4.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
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

    if (this.showPointsAB) {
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

    // 5. Interactive Curve / Key-Point Trace Crosshair & Coordinate Pill.
    if (this.activeTrace) {
      const tr = this.activeTrace;
      const tx = this.worldToScreenX(tr.wx);
      const ty = this.worldToScreenY(tr.wy);
      const axX = this.worldToScreenX(0);
      const axY = this.worldToScreenY(0);

      // Dashed drop lines to X and Y axes
      ctx.save();
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = isDark ? "rgba(148, 178, 228, 0.55)" : "rgba(25, 25, 68, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(tx, axY);
      ctx.moveTo(tx, ty);
      ctx.lineTo(axX, ty);
      ctx.stroke();
      ctx.restore();

      // Halo + dot
      ctx.fillStyle = isDark ? "rgba(51, 195, 255, 0.24)" : "rgba(14, 159, 224, 0.22)";
      ctx.beginPath();
      ctx.arc(tx, ty, 13, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = tr.color;
      ctx.strokeStyle = isDark ? "#0F132B" : "#FFFFFF";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(tx, ty, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Coordinate pill (clamped inside canvas bounds)
      const coordText = `(${formatTick(tr.wx)}, ${formatTick(tr.wy)})`;
      const tagText = tr.kind === "curve" ? tr.label.slice(0, 22) : tr.label;
      const fullText = `${tagText}  ${coordText}`;
      ctx.font = '700 11.5px ui-monospace, "JetBrains Mono", monospace';
      const tw = ctx.measureText(fullText).width;
      const padX = 9;
      const boxW = tw + padX * 2;
      const boxH = 26;
      const bx = Math.min(Math.max(tx + 12, 8), Math.max(8, this.width - boxW - 8));
      const by = ty - boxH - 12 >= 8 ? ty - boxH - 12 : Math.min(this.height - boxH - 8, ty + 14);

      ctx.fillStyle = isDark ? "rgba(18, 24, 52, 0.94)" : "rgba(255, 255, 255, 0.95)";
      ctx.strokeStyle = tr.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 7);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isDark ? "#F1F5F9" : "#111827";
      ctx.textAlign = "left";
      ctx.fillText(fullText, bx + padX, by + 17);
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

  private drawStrokeOnCtx(ctx: CanvasRenderingContext2D, stroke: BoardStroke): void {
    const pts = stroke.points;
    if (pts.length < 2) return;
    ctx.save();
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = stroke.color;
    ctx.globalAlpha = stroke.tool === "highlighter" ? 0.28 : 0.94;
    ctx.lineWidth = Math.max(1.5, Math.min(48, stroke.width * this.scale));
    ctx.beginPath();
    const x0 = this.worldToScreenX(pts[0][0]);
    const y0 = this.worldToScreenY(pts[0][1]);
    ctx.moveTo(x0, y0);
    if (pts.length === 2) {
      ctx.lineTo(this.worldToScreenX(pts[1][0]), this.worldToScreenY(pts[1][1]));
    } else {
      for (let i = 1; i < pts.length - 1; i++) {
        const cx = this.worldToScreenX(pts[i][0]);
        const cy = this.worldToScreenY(pts[i][1]);
        const nx = this.worldToScreenX(pts[i + 1][0]);
        const ny = this.worldToScreenY(pts[i + 1][1]);
        ctx.quadraticCurveTo(cx, cy, (cx + nx) * 0.5, (cy + ny) * 0.5);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(this.worldToScreenX(last[0]), this.worldToScreenY(last[1]));
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawBranchLinkOnCtx(ctx: CanvasRenderingContext2D, link: BoardBranchLink): void {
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

  private drawLayer2Strokes(): void {
    if (!this.boardOnly) return;
    const ctx = this.curvesCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    for (const link of this.branchLinks) {
      this.drawBranchLinkOnCtx(ctx, link);
    }
    for (const s of this.strokes) {
      this.drawStrokeOnCtx(ctx, s);
    }
  }

  private drawLayer3ActiveStroke(): void {
    if (!this.boardOnly) return;
    const ctx = this.activeCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
    if (this.activeStroke) {
      this.drawStrokeOnCtx(ctx, this.activeStroke);
    }
  }

  private clearLayer3Active(): void {
    if (!this.boardOnly) return;
    const ctx = this.activeCtx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);
  }

  private eraseStrokesNearScreen(sx: number, sy: number): void {
    const tol = 16;
    const distToSeg = (px: number, py: number, x1: number, y1: number, x2: number, y2: number) => {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const l2 = dx * dx + dy * dy;
      if (l2 < 1e-6) return Math.hypot(px - x1, py - y1);
      const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l2));
      return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    };
    const before = this.strokes.length;
    this.strokes = this.strokes.filter((stroke) => {
      for (let i = 0; i < stroke.points.length - 1; i++) {
        const x1 = this.worldToScreenX(stroke.points[i][0]);
        const y1 = this.worldToScreenY(stroke.points[i][1]);
        const x2 = this.worldToScreenX(stroke.points[i + 1][0]);
        const y2 = this.worldToScreenY(stroke.points[i + 1][1]);
        if (distToSeg(sx, sy, x1, y1, x2, y2) <= tol) {
          return false;
        }
      }
      return true;
    });
    if (this.strokes.length !== before) {
      this.drawLayer2Strokes();
      this.callbacks.onStrokesChange?.();
    }
  }
}

function formatTick(v: number): string {
  if (Math.abs(v) < 1e-10) return "0";
  if (Math.abs(v) >= 1e5 || Math.abs(v) < 1e-3) return v.toExponential(1);
  return Number(v.toFixed(4)).toString();
}
