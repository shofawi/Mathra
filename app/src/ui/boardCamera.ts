// Mesin matematika kamera Papan Utama: zoom berjangkar 1:1, normalisasi wheel/touchpad,
// scroll-lock cooldown kartu langkah, gestur 2 jari Android anti-teleport, dan auto-pan halus.

export const BOARD_BASE_SCALE_PX = 56;
export const BOARD_MIN_ZOOM = 0.35;
export const BOARD_MAX_ZOOM = 2.2;
export const BOARD_ZOOM_STEP_FACTOR = 1.18;

export const GRAPH_MIN_SCALE_PX = 8;
export const GRAPH_MAX_SCALE_PX = 480;

export const WHEEL_DELTA_CLAMP_PX = 60;
export const WHEEL_ZOOM_SENSITIVITY = 0.008;
export const WHEEL_ZOOM_MAX_EVENT_FACTOR = 1.1;
export const WHEEL_PAN_MAX_STEP_PX = 240;
export const CARD_SCROLL_LOCK_MS = 200;
export const PINCH_MAX_FRAME_FACTOR = 1.15;

export const AUTO_PAN_DURATION_MS = 240;
export const AUTO_ZOOM_LOW_THRESHOLD = 0.65;
export const AUTO_ZOOM_HIGH_THRESHOLD = 1.6;

export interface CameraState {
  originX: number;
  originY: number;
  /** World-unit scale in pixels (`zoomFactor * baseScale`). */
  scale: number;
  baseScale: number;
  minZoom: number;
  maxZoom: number;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ScreenBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SafeViewportInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface WheelInputLike {
  deltaX: number;
  deltaY: number;
  deltaMode?: number;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  pageHeight?: number;
}

export interface ScrollableContext {
  /** True when the wheel event target sits inside a vertically scrollable card body. */
  isScrollableCard: boolean;
  /** True when the card body can still scroll in the requested wheel direction. */
  canScrollInDir: boolean;
  /** True when the card body has reached its top or bottom boundary. */
  atBoundary: boolean;
}

export interface CardScrollLockState {
  lockedUntilMs: number;
}

export type BoardWheelAction =
  | { kind: "card_scroll" }
  | { kind: "cooldown_ignore" }
  | { kind: "zoom"; factor: number }
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "none" };

export function clampNum(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function createBoardCamera(
  width: number,
  height: number,
  isBoardOnly = true,
): CameraState {
  const baseScale = BOARD_BASE_SCALE_PX;
  const initScale = isBoardOnly
    ? Math.min(width, height) < 500
      ? 48
      : baseScale
    : Math.min(width, height) < 500
      ? 42
      : baseScale;
  return {
    originX: width * 0.5,
    originY: height * 0.55,
    scale: initScale,
    baseScale,
    minZoom: isBoardOnly ? BOARD_MIN_ZOOM : GRAPH_MIN_SCALE_PX / baseScale,
    maxZoom: isBoardOnly ? BOARD_MAX_ZOOM : GRAPH_MAX_SCALE_PX / baseScale,
  };
}

export function getCameraZoomFactor(cam: CameraState): number {
  return cam.scale / cam.baseScale;
}

export function clampCameraScale(cam: CameraState, nextScale: number): number {
  const minScale = cam.minZoom * cam.baseScale;
  const maxScale = cam.maxZoom * cam.baseScale;
  return clampNum(nextScale, minScale, maxScale);
}

export function worldToScreen(cam: CameraState, wx: number, wy: number): Point2D {
  return {
    x: cam.originX + wx * cam.scale,
    y: cam.originY - wy * cam.scale,
  };
}

export function screenToWorld(cam: CameraState, sx: number, sy: number): Point2D {
  return {
    x: (sx - cam.originX) / cam.scale,
    y: (cam.originY - sy) / cam.scale,
  };
}

/**
 * Cursor / midpoint anchored zoom: guarantees the world point right beneath `(anchorX, anchorY)`
 * stays at the exact same screen coordinate before and after scaling.
 */
export function zoomCameraAnchored(
  cam: CameraState,
  rawFactor: number,
  anchorX: number,
  anchorY: number,
  maxStepFactor?: number,
): CameraState {
  if (!Number.isFinite(rawFactor) || rawFactor <= 0) return cam;
  const factor =
    typeof maxStepFactor === "number" && maxStepFactor > 1
      ? clampNum(rawFactor, 1 / maxStepFactor, maxStepFactor)
      : rawFactor;
  const world = screenToWorld(cam, anchorX, anchorY);
  const nextScale = clampCameraScale(cam, cam.scale * factor);
  return {
    ...cam,
    scale: nextScale,
    originX: anchorX - world.x * nextScale,
    originY: anchorY + world.y * nextScale,
  };
}

export function setCameraZoomAnchored(
  cam: CameraState,
  targetZoomFactor: number,
  anchorX: number,
  anchorY: number,
): CameraState {
  const targetScale = clampCameraScale(cam, targetZoomFactor * cam.baseScale);
  const world = screenToWorld(cam, anchorX, anchorY);
  return {
    ...cam,
    scale: targetScale,
    originX: anchorX - world.x * targetScale,
    originY: anchorY + world.y * targetScale,
  };
}

export function panCameraBy(cam: CameraState, dx: number, dy: number): CameraState {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return cam;
  return {
    ...cam,
    originX: cam.originX + dx,
    originY: cam.originY + dy,
  };
}

/**
 * Normalizes `WheelEvent` deltas across pixel (`0`), line (`1`), and page (`2`) deltaModes.
 */
export function normalizeWheelDelta(input: WheelInputLike): Point2D {
  const mode = input.deltaMode ?? 0;
  let mul = 1;
  if (mode === 1) mul = 16;
  else if (mode === 2) mul = Math.max(240, input.pageHeight ?? 600);
  const dx = Number.isFinite(input.deltaX) ? input.deltaX * mul : 0;
  const dy = Number.isFinite(input.deltaY) ? input.deltaY * mul : 0;
  return { x: dx, y: dy };
}

/**
 * Computes a bounded, exponential zoom multiplier for a single wheel/pinch tick.
 * Clamps `deltaY` to `[-60, 60]` and bounds the resulting step to ~10% max so extreme
 * spikes (e.g. `deltaY = 2000`) can never jump hundreds of percent.
 */
export function computeNormalizedWheelZoomFactor(
  deltaY: number,
  deltaMode = 0,
  pageHeight = 600,
): number {
  const { y } = normalizeWheelDelta({ deltaX: 0, deltaY, deltaMode, pageHeight });
  const dy = clampNum(y, -WHEEL_DELTA_CLAMP_PX, WHEEL_DELTA_CLAMP_PX);
  const raw = Math.exp(-dy * WHEEL_ZOOM_SENSITIVITY);
  return clampNum(raw, 1 / WHEEL_ZOOM_MAX_EVENT_FACTOR, WHEEL_ZOOM_MAX_EVENT_FACTOR);
}

/**
 * Figma / Excalidraw style board wheel dispatcher:
 * - `Ctrl / Meta + scroll` (or trackpad pinch): anchored zoom with exponential speed cap.
 * - Scroll over a vertically scrollable card body: scrolls card and arms 200ms inertia lock.
 * - Plain scroll / 2-finger trackpad slide on empty board (or `Shift + scroll`): 2D board pan.
 */
export function classifyBoardWheelAction(
  input: WheelInputLike,
  scrollCtx: ScrollableContext,
  lockState: CardScrollLockState,
  nowMs: number,
): BoardWheelAction {
  const isZoomGesture = Boolean(input.ctrlKey || input.metaKey);
  if (isZoomGesture) {
    const factor = computeNormalizedWheelZoomFactor(
      input.deltaY,
      input.deltaMode ?? 0,
      input.pageHeight ?? 600,
    );
    return Math.abs(factor - 1) > 1e-6 ? { kind: "zoom", factor } : { kind: "none" };
  }

  // Respect scrollable card bodies and prevent touchpad inertia from throwing the board.
  if (scrollCtx.isScrollableCard) {
    if (scrollCtx.canScrollInDir) {
      lockState.lockedUntilMs = nowMs + CARD_SCROLL_LOCK_MS;
      return { kind: "card_scroll" };
    }
    if (scrollCtx.atBoundary && nowMs < lockState.lockedUntilMs) {
      return { kind: "cooldown_ignore" };
    }
    if (scrollCtx.atBoundary) {
      lockState.lockedUntilMs = nowMs + CARD_SCROLL_LOCK_MS;
      return { kind: "cooldown_ignore" };
    }
  }

  if (nowMs < lockState.lockedUntilMs) {
    return { kind: "cooldown_ignore" };
  }

  const norm = normalizeWheelDelta(input);
  let dx = -norm.x;
  let dy = -norm.y;
  if (input.shiftKey && Math.abs(norm.x) < 0.01 && Math.abs(norm.y) > 0.01) {
    dx = -norm.y;
    dy = 0;
  }
  dx = clampNum(dx, -WHEEL_PAN_MAX_STEP_PX, WHEEL_PAN_MAX_STEP_PX);
  dy = clampNum(dy, -WHEEL_PAN_MAX_STEP_PX, WHEEL_PAN_MAX_STEP_PX);
  if (Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01) {
    return { kind: "none" };
  }
  return { kind: "pan", dx, dy };
}

/**
 * Multi-touch pointer state machine for 1-finger pan and simultaneous 2-finger pinch + pan
 * with a zero-teleport guarantee when lifting one of two fingers (`2 -> 1`).
 */
export class PinchPanTracker {
  private readonly pointers = new Map<number, Point2D>();
  private mode: "idle" | "pan" | "pinch" = "idle";
  private panStart: Point2D = { x: 0, y: 0 };
  private panOrigin: Point2D = { x: 0, y: 0 };
  private lastPinchDist = 0;
  private lastPinchMid: Point2D = { x: 0, y: 0 };

  public get pointerCount(): number {
    return this.pointers.size;
  }

  public get currentMode(): "idle" | "pan" | "pinch" {
    return this.mode;
  }

  public hasPointer(id: number): boolean {
    return this.pointers.has(id);
  }

  public getPointer(id: number): Point2D | undefined {
    return this.pointers.get(id);
  }

  public reset(): void {
    this.pointers.clear();
    this.mode = "idle";
    this.lastPinchDist = 0;
  }

  public pointerDown(
    id: number,
    x: number,
    y: number,
    cam: CameraState,
    allowSinglePan = true,
  ): "idle" | "pan" | "pinch" {
    this.pointers.set(id, { x, y });
    if (this.pointers.size >= 2) {
      const [p0, p1] = this.firstTwo();
      this.mode = "pinch";
      this.lastPinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      this.lastPinchMid = { x: 0.5 * (p0.x + p1.x), y: 0.5 * (p0.y + p1.y) };
      return this.mode;
    }
    if (allowSinglePan) {
      this.mode = "pan";
      this.panStart = { x, y };
      this.panOrigin = { x: cam.originX, y: cam.originY };
    } else {
      this.mode = "idle";
    }
    return this.mode;
  }

  public pointerMove(
    id: number,
    x: number,
    y: number,
    cam: CameraState,
  ): { cam: CameraState; changed: boolean; mode: "idle" | "pan" | "pinch" } {
    if (!this.pointers.has(id)) {
      return { cam, changed: false, mode: this.mode };
    }
    this.pointers.set(id, { x, y });

    if (this.pointers.size >= 2) {
      const [p0, p1] = this.firstTwo();
      const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      const mid = { x: 0.5 * (p0.x + p1.x), y: 0.5 * (p0.y + p1.y) };
      let nextCam = cam;
      if (this.mode !== "pinch") {
        this.mode = "pinch";
        this.lastPinchDist = dist;
        this.lastPinchMid = mid;
        return { cam: nextCam, changed: false, mode: "pinch" };
      }

      // 1. Simultaneous midpoint pan
      const panDx = mid.x - this.lastPinchMid.x;
      const panDy = mid.y - this.lastPinchMid.y;
      nextCam = panCameraBy(nextCam, panDx, panDy);

      // 2. Bounded midpoint-anchored pinch zoom (max ±15% per frame)
      if (this.lastPinchDist > 8 && dist > 8) {
        const rawRatio = dist / this.lastPinchDist;
        nextCam = zoomCameraAnchored(
          nextCam,
          rawRatio,
          mid.x,
          mid.y,
          PINCH_MAX_FRAME_FACTOR,
        );
      }

      this.lastPinchDist = dist;
      this.lastPinchMid = mid;
      return { cam: nextCam, changed: true, mode: "pinch" };
    }

    if (this.pointers.size === 1 && this.mode === "pan") {
      const nextCam: CameraState = {
        ...cam,
        originX: this.panOrigin.x + (x - this.panStart.x),
        originY: this.panOrigin.y + (y - this.panStart.y),
      };
      return { cam: nextCam, changed: true, mode: "pan" };
    }

    return { cam, changed: false, mode: this.mode };
  }

  /**
   * Anti-teleport transition: when lifting one of two fingers (`2 -> 1`), resets the single-finger
   * pan anchor to the remaining pointer's current position and current camera origin so the camera
   * shifts by exactly 0 px.
   */
  public pointerUp(
    id: number,
    cam: CameraState,
    allowSinglePan = true,
  ): { cam: CameraState; mode: "idle" | "pan" | "pinch" } {
    this.pointers.delete(id);
    if (this.pointers.size >= 2) {
      const [p0, p1] = this.firstTwo();
      this.mode = "pinch";
      this.lastPinchDist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
      this.lastPinchMid = { x: 0.5 * (p0.x + p1.x), y: 0.5 * (p0.y + p1.y) };
      return { cam, mode: "pinch" };
    }
    this.lastPinchDist = 0;
    if (this.pointers.size === 1) {
      const remaining = this.pointers.values().next().value as Point2D;
      if (allowSinglePan) {
        this.mode = "pan";
        this.panStart = { x: remaining.x, y: remaining.y };
        this.panOrigin = { x: cam.originX, y: cam.originY };
      } else {
        this.mode = "idle";
      }
      return { cam, mode: this.mode };
    }
    this.mode = "idle";
    return { cam, mode: "idle" };
  }

  private firstTwo(): [Point2D, Point2D] {
    const it = this.pointers.values();
    const p0 = it.next().value as Point2D;
    const p1 = it.next().value as Point2D;
    return [p0, p1];
  }
}

export function easeOutCubic(t: number): number {
  const c = clampNum(t, 0, 1);
  return 1 - (1 - c) ** 3;
}

export function interpolateCamera(
  from: CameraState,
  to: CameraState,
  progress01: number,
): CameraState {
  const e = easeOutCubic(progress01);
  return {
    ...to,
    originX: from.originX + (to.originX - from.originX) * e,
    originY: from.originY + (to.originY - from.originY) * e,
    scale: from.scale + (to.scale - from.scale) * e,
  };
}

/**
 * Computes the target camera that smoothly brings a world-space card (`x, y, w, h` in world units,
 * where `y` is the top edge extending downward to `y - h`) into the unobstructed safe viewport
 * zone, normalizing extreme zoom (`< 65%` or `> 160%`) gently back to `100%`.
 */
export function computeAutoFocusCamera(
  cam: CameraState,
  cardWorld: { x: number; y: number; w: number; h: number },
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
  forceCenter = false,
): { target: CameraState; needsMove: boolean } {
  const curZoom = getCameraZoomFactor(cam);
  const extremeZoom = curZoom < AUTO_ZOOM_LOW_THRESHOLD || curZoom > AUTO_ZOOM_HIGH_THRESHOLD;
  const targetScale = extremeZoom ? clampCameraScale(cam, cam.baseScale) : cam.scale;

  const safeLeft = Math.max(12, insets.left);
  const safeTop = Math.max(12, insets.top);
  const safeRight = Math.max(safeLeft + 120, viewportW - Math.max(12, insets.right));
  const safeBottom = Math.max(safeTop + 120, viewportH - Math.max(12, insets.bottom));
  const safeW = safeRight - safeLeft;
  const safeH = safeBottom - safeTop;

  const cardWpx = Math.max(40, cardWorld.w * targetScale);
  const cardHpx = Math.max(32, cardWorld.h * targetScale);
  const worldCenterX = cardWorld.x + cardWorld.w * 0.5;
  const worldCenterY = cardWorld.y - cardWorld.h * 0.5;

  if (!extremeZoom && !forceCenter) {
    const sx = cam.originX + cardWorld.x * cam.scale;
    const sy = cam.originY - cardWorld.y * cam.scale;
    const fitsHoriz = sx >= safeLeft && sx + cardWpx <= safeRight;
    const fitsVert = sy >= safeTop && sy + cardHpx <= safeBottom;
    if (fitsHoriz && fitsVert) {
      return { target: cam, needsMove: false };
    }
  }

  let nextOriginX: number;
  let nextOriginY: number;

  if (forceCenter || extremeZoom || cardWpx > safeW || cardHpx > safeH) {
    const targetCx = safeLeft + safeW * 0.5;
    const targetCy = safeTop + safeH * 0.46;
    nextOriginX = targetCx - worldCenterX * targetScale;
    nextOriginY = targetCy + worldCenterY * targetScale;
  } else {
    // Minimal smooth shift so the card enters the safe zone with 24px breathing room.
    const margin = 24;
    const sx = cam.originX + cardWorld.x * targetScale;
    const sy = cam.originY - cardWorld.y * targetScale;
    let shiftX = 0;
    let shiftY = 0;
    if (sx < safeLeft + margin) {
      shiftX = safeLeft + margin - sx;
    } else if (sx + cardWpx > safeRight - margin) {
      shiftX = safeRight - margin - (sx + cardWpx);
    }
    if (sy < safeTop + margin) {
      shiftY = safeTop + margin - sy;
    } else if (sy + cardHpx > safeBottom - margin) {
      shiftY = safeBottom - margin - (sy + cardHpx);
    }
    nextOriginX = cam.originX + shiftX;
    nextOriginY = cam.originY + shiftY;
  }

  const target: CameraState = {
    ...cam,
    scale: targetScale,
    originX: nextOriginX,
    originY: nextOriginY,
  };
  const moved =
    Math.abs(target.originX - cam.originX) > 1.5 ||
    Math.abs(target.originY - cam.originY) > 1.5 ||
    Math.abs(target.scale - cam.scale) > 0.2;
  return { target, needsMove: moved };
}

/**
 * Computes a Fit-All camera framing `bounds` cleanly inside `[insets]` on both Desktop and Mobile.
 */
export function computeFitWorldBoundsCamera(
  cam: CameraState,
  bounds: { minX: number; minY: number; maxX: number; maxY: number },
  viewportW: number,
  viewportH: number,
  insets: SafeViewportInsets,
  maxFitZoom = 1.28,
): CameraState {
  const safeLeft = Math.max(12, insets.left);
  const safeTop = Math.max(12, insets.top);
  const safeRight = Math.max(safeLeft + 120, viewportW - Math.max(12, insets.right));
  const safeBottom = Math.max(safeTop + 120, viewportH - Math.max(12, insets.bottom));
  const usableW = Math.max(120, safeRight - safeLeft);
  const usableH = Math.max(120, safeBottom - safeTop);
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);

  const maxScale = Math.min(cam.maxZoom * cam.baseScale, maxFitZoom * cam.baseScale);
  const minScale = cam.minZoom * cam.baseScale;
  const targetScale = clampNum(Math.min(usableW / worldW, usableH / worldH), minScale, maxScale);
  const cxWorld = (bounds.minX + bounds.maxX) * 0.5;
  const cyWorld = (bounds.minY + bounds.maxY) * 0.5;
  const targetCx = safeLeft + usableW * 0.5;
  const targetCy = safeTop + usableH * 0.5;

  return {
    ...cam,
    scale: targetScale,
    originX: targetCx - cxWorld * targetScale,
    originY: targetCy + cyWorld * targetScale,
  };
}

/**
 * Inspects whether a wheel event target resides inside a vertically scrollable card body
 * (e.g. `.step-scroll-body` or a tall note card) so card scroll never leaks into board pan/zoom.
 */
export function inspectScrollableCardTarget(
  target: EventTarget | null,
  stopContainer: HTMLElement | null,
  deltaY: number,
): ScrollableContext {
  let cur = target as HTMLElement | null;
  while (cur && cur !== stopContainer) {
    if (cur.tagName) {
      const sh = cur.scrollHeight ?? 0;
      const ch = cur.clientHeight ?? 0;
      if (sh > ch + 2) {
        let allowsScroll =
          cur.classList?.contains("step-scroll-body") ||
          cur.classList?.contains("board-note-body");
        if (!allowsScroll && typeof getComputedStyle === "function") {
          const oy = getComputedStyle(cur).overflowY;
          allowsScroll = oy === "auto" || oy === "scroll" || oy === "overlay";
        }
        if (allowsScroll) {
          const st = cur.scrollTop ?? 0;
          const atTop = st <= 1;
          const atBottom = st + ch >= sh - 1;
          const canScrollInDir = (deltaY < 0 && !atTop) || (deltaY > 0 && !atBottom);
          const atBoundary = (deltaY < 0 && atTop) || (deltaY > 0 && atBottom);
          return { isScrollableCard: true, canScrollInDir, atBoundary };
        }
      }
    }
    cur = cur.parentNode as HTMLElement | null;
  }
  return { isScrollableCard: false, canScrollInDir: false, atBoundary: false };
}

export interface BoardGestureHost {
  container: HTMLElement;
  activeCanvas: HTMLCanvasElement;
  boardOnly: boolean;
  getCamera: () => CameraState;
  setCamera: (next: CameraState, isInteractive: boolean) => void;
  cancelAnimation: () => void;
  onUserZoom: (factor: number, cx: number, cy: number, isInteractive: boolean) => void;
  onUserPan: (dx: number, dy: number, isInteractive: boolean) => void;
  onPinchStart?: () => void;
  getCanvasRect?: () => { left: number; top: number; height?: number };
}

/**
 * Binds Figma-style board wheel/touchpad gestures (plain scroll = 2D pan, Ctrl/Meta+scroll =
 * anchored zoom with exponential speed cap, scrollable-card cooldown) and Android 2-finger
 * board-wide pinch+pan capture so pinching works even when fingers touch cards.
 */
export function bindBoardWheelAndPinchBridge(host: BoardGestureHost): void {
  const scrollLock: CardScrollLockState = { lockedUntilMs: 0 };
  let wheelScheduled = false;
  let pendingZoomFactor = 1;
  let pendingZoomX = 0;
  let pendingZoomY = 0;
  let pendingPanX = 0;
  let pendingPanY = 0;

  const localPoint = (clientX: number, clientY: number): Point2D => {
    const r = host.getCanvasRect ? host.getCanvasRect() : host.activeCanvas.getBoundingClientRect();
    return { x: clientX - r.left, y: clientY - r.top };
  };

  const flushWheel = () => {
    wheelScheduled = false;
    const zf = pendingZoomFactor;
    const zx = pendingZoomX;
    const zy = pendingZoomY;
    const px = pendingPanX;
    const py = pendingPanY;
    pendingZoomFactor = 1;
    pendingPanX = 0;
    pendingPanY = 0;

    if (Math.abs(px) > 0.01 || Math.abs(py) > 0.01) {
      host.onUserPan(px, py, true);
    }
    if (Math.abs(zf - 1) > 1e-6) {
      host.onUserZoom(zf, zx, zy, true);
    }
  };

  const scheduleWheelFlush = () => {
    if (!wheelScheduled) {
      wheelScheduled = true;
      if (typeof requestAnimationFrame === "function") {
        requestAnimationFrame(flushWheel);
      } else {
        flushWheel();
      }
    }
  };

  if (host.boardOnly) {
    host.container.addEventListener(
      "wheel",
      (e: WheelEvent) => {
        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl?.closest?.(
            ".toolbar-drawer, #board-camera-dock, #pen-toolbar, .board-sheet-bar, .board-ctx-menu, .step-float-card.is-fullscreen, .quick-add-pop, .about-modal-backdrop",
          )
        ) {
          return;
        }
        const scrollCtx = inspectScrollableCardTarget(e.target, host.container, e.deltaY);
        const nowMs = typeof performance !== "undefined" ? performance.now() : Date.now();
        const action = classifyBoardWheelAction(
          {
            deltaX: e.deltaX,
            deltaY: e.deltaY,
            deltaMode: e.deltaMode,
            ctrlKey: e.ctrlKey,
            metaKey: e.metaKey,
            shiftKey: e.shiftKey,
            pageHeight: host.getCanvasRect?.().height || host.container.clientHeight || 600,
          },
          scrollCtx,
          scrollLock,
          nowMs,
        );

        if (action.kind === "card_scroll") {
          return;
        }
        if (action.kind === "cooldown_ignore") {
          e.preventDefault();
          return;
        }
        if (action.kind === "zoom") {
          e.preventDefault();
          host.cancelAnimation();
          const pt = localPoint(e.clientX, e.clientY);
          pendingZoomFactor = clampNum(
            pendingZoomFactor * action.factor,
            1 / WHEEL_ZOOM_MAX_EVENT_FACTOR,
            WHEEL_ZOOM_MAX_EVENT_FACTOR,
          );
          pendingZoomX = pt.x;
          pendingZoomY = pt.y;
          scheduleWheelFlush();
          return;
        }
        if (action.kind === "pan") {
          e.preventDefault();
          host.cancelAnimation();
          pendingPanX = clampNum(
            pendingPanX + action.dx,
            -WHEEL_PAN_MAX_STEP_PX,
            WHEEL_PAN_MAX_STEP_PX,
          );
          pendingPanY = clampNum(
            pendingPanY + action.dy,
            -WHEEL_PAN_MAX_STEP_PX,
            WHEEL_PAN_MAX_STEP_PX,
          );
          scheduleWheelFlush();
        }
      },
      { passive: false },
    );

    // Capture-phase multi-touch pinch anywhere on the board (even over cards), coalesced to 1x rAF.
    const touchTracker = new PinchPanTracker();
    let capturingPinch = false;
    let pinchRafScheduled = false;
    let pendingPinchCam: CameraState | null = null;

    const flushPinch = () => {
      pinchRafScheduled = false;
      const next = pendingPinchCam;
      pendingPinchCam = null;
      if (next) {
        host.setCamera(next, true);
      }
    };

    host.container.addEventListener(
      "pointerdown",
      (e: PointerEvent) => {
        if (e.pointerType !== "touch") return;
        const targetEl = e.target as HTMLElement | null;
        if (
          targetEl?.closest?.(
            ".toolbar-drawer, #board-camera-dock, #pen-toolbar, .board-sheet-bar, .board-ctx-menu, .step-float-card.is-fullscreen",
          )
        ) {
          return;
        }
        const pt = localPoint(e.clientX, e.clientY);
        const mode = touchTracker.pointerDown(e.pointerId, pt.x, pt.y, pendingPinchCam ?? host.getCamera(), true);
        if (mode === "pinch") {
          capturingPinch = true;
          host.cancelAnimation();
          host.onPinchStart?.();
          e.stopPropagation();
        }
      },
      true,
    );

    host.container.addEventListener(
      "pointermove",
      (e: PointerEvent) => {
        if (e.pointerType !== "touch" || !touchTracker.hasPointer(e.pointerId)) return;
        const pt = localPoint(e.clientX, e.clientY);
        if (capturingPinch || touchTracker.pointerCount >= 2) {
          const baseCam = pendingPinchCam ?? host.getCamera();
          const res = touchTracker.pointerMove(e.pointerId, pt.x, pt.y, baseCam);
          if (res.changed) {
            pendingPinchCam = res.cam;
            if (!pinchRafScheduled) {
              pinchRafScheduled = true;
              if (typeof requestAnimationFrame === "function") {
                requestAnimationFrame(flushPinch);
              } else {
                flushPinch();
              }
            }
          }
          e.stopPropagation();
        } else {
          // Keep single-finger coordinate fresh in case a 2nd finger lands.
          touchTracker.pointerDown(e.pointerId, pt.x, pt.y, pendingPinchCam ?? host.getCamera(), true);
        }
      },
      true,
    );

    const endTouch = (e: PointerEvent) => {
      if (e.pointerType !== "touch" || !touchTracker.hasPointer(e.pointerId)) return;
      if (pendingPinchCam) flushPinch();
      const wasCapturing = capturingPinch;
      const res = touchTracker.pointerUp(e.pointerId, host.getCamera(), true);
      if (res.mode === "idle") {
        capturingPinch = false;
      }
      if (wasCapturing) {
        e.stopPropagation();
      }
    };
    host.container.addEventListener("pointerup", endTouch, true);
    host.container.addEventListener("pointercancel", endTouch, true);
  } else {
    // Studio Grafik wheel zoom (smoothly normalized, cursor-anchored).
    host.activeCanvas.addEventListener(
      "wheel",
      (e: WheelEvent) => {
        e.preventDefault();
        host.cancelAnimation();
        const pt = localPoint(e.clientX, e.clientY);
        const factor = computeNormalizedWheelZoomFactor(
          e.deltaY,
          e.deltaMode,
          host.container.clientHeight || 600,
        );
        pendingZoomFactor = clampNum(
          pendingZoomFactor * factor,
          1 / WHEEL_ZOOM_MAX_EVENT_FACTOR,
          WHEEL_ZOOM_MAX_EVENT_FACTOR,
        );
        pendingZoomX = pt.x;
        pendingZoomY = pt.y;
        scheduleWheelFlush();
      },
      { passive: false },
    );
  }
}

