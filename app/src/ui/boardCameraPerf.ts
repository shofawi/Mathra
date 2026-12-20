// Primitif performa kamera 60fps: koalesensi rAF, manajemen status gerak/idle, Single World Stage, dan cache dimensi kartu nol-reflow.
import { BOARD_BASE_SCALE_PX, BOARD_MAX_ZOOM, BOARD_MIN_ZOOM, type CameraState } from "./boardCamera";

export const CAMERA_IDLE_SETTLE_MS = 120;

/** Clamped board zoom factor matching `BOARD_MIN_ZOOM..BOARD_MAX_ZOOM`. */
export function resolveStageZoom(cam: Pick<CameraState, "scale" | "baseScale">): number {
  const base = cam.baseScale || BOARD_BASE_SCALE_PX;
  const raw = cam.scale / base;
  return Math.max(BOARD_MIN_ZOOM, Math.min(BOARD_MAX_ZOOM, raw));
}

/**
 * Computes the single CSS transform string applied to `#board-world-stage` during pan/zoom.
 * Combined with static card world transforms (`translate3d(wx * 56, -wy * 56, 0)`),
 * screen coordinates match `worldToScreen(wx, wy)` 1:1 with zero per-card DOM writes.
 */
export function computeWorldStageTransform(cam: Pick<CameraState, "originX" | "originY" | "scale" | "baseScale">): string {
  const z = resolveStageZoom(cam);
  return `translate3d(${cam.originX.toFixed(2)}px, ${cam.originY.toFixed(2)}px, 0) scale(${z.toFixed(5)})`;
}

/**
 * Computes the static local pixel transform for a world-anchored card inside `#board-world-stage`.
 * Written only on card creation, drag, or nudge — never during camera pan/zoom.
 */
export function computeCardWorldTransform(worldX: number, worldY: number, baseScale = BOARD_BASE_SCALE_PX): string {
  const lx = worldX * baseScale;
  const ly = -worldY * baseScale;
  return `translate3d(${lx.toFixed(2)}px, ${ly.toFixed(2)}px, 0)`;
}

/**
 * Converts screen pixel coordinates `(sx, sy)` into local pixel coordinates inside `#board-world-stage`.
 */
export function screenToWorldStageLocal(
  cam: Pick<CameraState, "originX" | "originY" | "scale" | "baseScale">,
  sx: number,
  sy: number,
): { x: number; y: number } {
  const z = resolveStageZoom(cam);
  return {
    x: (sx - cam.originX) / z,
    y: (sy - cam.originY) / z,
  };
}

export interface CachedSize {
  w: number;
  h: number;
}

export interface CameraMotionManagerOptions {
  rootEl: Pick<HTMLElement, "classList">;
  idleMs?: number;
  onIdle?: () => void;
  setTimeoutFn?: (cb: () => void, ms: number) => number;
  clearTimeoutFn?: (id: number) => void;
}

/**
 * Tracks active camera pan/zoom motion (`.is-camera-moving`, synced with `.is-viewport-interacting`)
 * and active background drag-pan (`.is-camera-dragging`), settling cleanly after `idleMs` (~120 ms).
 */
export class CameraMotionStateManager {
  private readonly rootEl: Pick<HTMLElement, "classList">;
  private readonly idleMs: number;
  private readonly onIdle?: () => void;
  private readonly setTimeoutFn: (cb: () => void, ms: number) => number;
  private readonly clearTimeoutFn: (id: number) => void;
  private idleTimer: number | null = null;
  private moving = false;
  private dragging = false;

  constructor(opts: CameraMotionManagerOptions) {
    this.rootEl = opts.rootEl;
    this.idleMs = opts.idleMs ?? CAMERA_IDLE_SETTLE_MS;
    this.onIdle = opts.onIdle;
    this.setTimeoutFn =
      opts.setTimeoutFn ?? ((cb, ms) => (typeof window !== "undefined" ? window.setTimeout(cb, ms) : setTimeout(cb, ms) as unknown as number));
    this.clearTimeoutFn =
      opts.clearTimeoutFn ?? ((id) => {
        if (typeof window !== "undefined") window.clearTimeout(id);
        else clearTimeout(id);
      });
  }

  public isMoving(): boolean {
    return this.moving;
  }

  public isDragging(): boolean {
    return this.dragging;
  }

  public markMoving(): void {
    if (!this.moving) {
      this.moving = true;
      this.rootEl.classList.add("is-camera-moving");
      this.rootEl.classList.add("is-viewport-interacting");
    }
    if (this.idleTimer !== null) {
      this.clearTimeoutFn(this.idleTimer);
    }
    this.idleTimer = this.setTimeoutFn(() => {
      this.idleTimer = null;
      this.moving = false;
      this.rootEl.classList.remove("is-camera-moving");
      this.rootEl.classList.remove("is-viewport-interacting");
      this.onIdle?.();
    }, this.idleMs);
  }

  public settleNow(): void {
    if (this.idleTimer !== null) {
      this.clearTimeoutFn(this.idleTimer);
      this.idleTimer = null;
    }
    if (this.moving) {
      this.moving = false;
      this.rootEl.classList.remove("is-camera-moving");
      this.rootEl.classList.remove("is-viewport-interacting");
    }
  }

  public setDragging(active: boolean): void {
    if (this.dragging === active) return;
    this.dragging = active;
    this.rootEl.classList.toggle("is-camera-dragging", active);
  }

  public dispose(): void {
    this.settleNow();
    this.setDragging(false);
  }
}

/**
 * Coalesces arbitrary high-frequency pointermove / wheel / pinch camera updates
 * into at most 1 commit per VSync `requestAnimationFrame`.
 */
export class CameraFrameCoalescer {
  private readonly commit: (cam: CameraState, interactive: boolean) => void;
  private readonly rafFn: (cb: FrameRequestCallback) => number;
  private readonly cancelRafFn: (id: number) => void;
  private rafId: number | null = null;
  private pendingCam: CameraState | null = null;
  private pendingInteractive = true;

  constructor(
    commit: (cam: CameraState, interactive: boolean) => void,
    rafFn?: (cb: FrameRequestCallback) => number,
    cancelRafFn?: (id: number) => void,
  ) {
    this.commit = commit;
    this.rafFn =
      rafFn ??
      ((cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : (cb(0), 0)));
    this.cancelRafFn =
      cancelRafFn ??
      ((id) => {
        if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id);
      });
  }

  public hasPending(): boolean {
    return this.pendingCam !== null;
  }

  public enqueue(cam: CameraState, interactive = true): void {
    this.pendingCam = cam;
    this.pendingInteractive = interactive;
    if (this.rafId !== null) return;
    this.rafId = this.rafFn(() => {
      this.rafId = null;
      const next = this.pendingCam;
      const inter = this.pendingInteractive;
      this.pendingCam = null;
      if (next) {
        this.commit(next, inter);
      }
    });
  }

  public flushNow(): void {
    if (this.rafId !== null) {
      this.cancelRafFn(this.rafId);
      this.rafId = null;
    }
    const next = this.pendingCam;
    const inter = this.pendingInteractive;
    this.pendingCam = null;
    if (next) {
      this.commit(next, inter);
    }
  }

  public cancel(): void {
    if (this.rafId !== null) {
      this.cancelRafFn(this.rafId);
      this.rafId = null;
    }
    this.pendingCam = null;
  }
}

/**
 * Zero-reflow card dimension cache backed by `Map<string, { w, h }>` and optional `ResizeObserver`.
 * During interactive pan/zoom (`allowLayoutRead = false`), reads are pure O(1) memory lookups
 * and NEVER touch `offsetWidth`, `offsetHeight`, or `getBoundingClientRect()`.
 */
export class CardDimensionCache {
  private readonly sizes = new Map<string, CachedSize>();
  private readonly elToKey = new WeakMap<Element, string>();
  private readonly observedEls = new Map<string, Element>();
  private readonly observer: ResizeObserver | null;

  constructor(observerFactory?: (cb: ResizeObserverCallback) => ResizeObserver) {
    if (observerFactory) {
      this.observer = observerFactory((entries) => this.handleEntries(entries));
    } else if (typeof ResizeObserver === "function") {
      this.observer = new ResizeObserver((entries) => this.handleEntries(entries));
    } else {
      this.observer = null;
    }
  }

  private handleEntries(entries: ReadonlyArray<ResizeObserverEntry>): void {
    for (const entry of entries) {
      const key = this.elToKey.get(entry.target);
      if (!key) continue;
      const box = entry.borderBoxSize?.[0];
      const w = box ? box.inlineSize : entry.contentRect.width;
      const h = box ? box.blockSize : entry.contentRect.height;
      if (Number.isFinite(w) && w > 0 && Number.isFinite(h) && h > 0) {
        this.sizes.set(key, { w, h });
      }
    }
  }

  public observe(key: string, el: HTMLElement, fallbackW: number, fallbackH: number): void {
    const prev = this.observedEls.get(key);
    if (prev && prev !== el) {
      try {
        this.observer?.unobserve(prev);
      } catch {
        // ignore detached node errors
      }
    }
    this.observedEls.set(key, el);
    this.elToKey.set(el, key);
    if (this.observer) {
      try {
        this.observer.observe(el);
      } catch {
        // ignore environments with partial ResizeObserver mocks
      }
    }
    if (!this.sizes.has(key)) {
      this.measureAndStore(key, el, fallbackW, fallbackH);
    }
  }

  public measureAndStore(key: string, el: HTMLElement, fallbackW: number, fallbackH: number): CachedSize {
    const w = el.offsetWidth || fallbackW;
    const h = el.offsetHeight || fallbackH;
    const sz: CachedSize = { w, h };
    this.sizes.set(key, sz);
    return sz;
  }

  public set(key: string, w: number, h: number): void {
    if (w > 0 && h > 0) {
      this.sizes.set(key, { w, h });
    }
  }

  public get(
    key: string,
    el: HTMLElement | null | undefined,
    fallbackW: number,
    fallbackH: number,
    allowLayoutRead: boolean,
  ): CachedSize {
    const cached = this.sizes.get(key);
    if (!allowLayoutRead) {
      return cached ?? { w: fallbackW, h: fallbackH };
    }
    if (el) {
      return this.measureAndStore(key, el, fallbackW, fallbackH);
    }
    return cached ?? { w: fallbackW, h: fallbackH };
  }

  public delete(key: string): void {
    const prev = this.observedEls.get(key);
    if (prev) {
      try {
        this.observer?.unobserve(prev);
      } catch {
        // ignore
      }
      this.observedEls.delete(key);
    }
    this.sizes.delete(key);
  }

  public pruneKeys(activeKeys: ReadonlySet<string>): void {
    for (const key of [...this.observedEls.keys()]) {
      if (!activeKeys.has(key)) {
        this.delete(key);
      }
    }
  }

  public clear(): void {
    try {
      this.observer?.disconnect();
    } catch {
      // ignore
    }
    this.observedEls.clear();
    this.sizes.clear();
  }
}
