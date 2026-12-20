// Offscreen LRU Tile Cache (512x512 world-tile) bebas sambungan untuk latar kosmik 60fps.

export const COSMIC_TILE_LOGICAL_SIZE = 512;
export const COSMIC_TILE_DEFAULT_MAX_ENTRIES = 24;
export const BACKDROP_SEED_STORAGE_KEY = "mathra_backdrop_seed";

export interface CosmicTileKeyParts {
  theme: "light" | "dark";
  seed: number;
  chunkX: number;
  chunkY: number;
  tileRes: number;
}

export interface OffscreenTileSurface {
  width: number;
  height: number;
  getContext: (type: "2d") => CanvasRenderingContext2D | null;
}

export type TileCanvasFactory = (pixelSize: number) => OffscreenTileSurface | null;

/** Computes a VRAM-safe raster resolution multiplier for background tiles (`1.0` or `1.5`). */
export function resolveCosmicTileRes(dpr = 1): number {
  if (!Number.isFinite(dpr) || dpr <= 1.05) return 1.0;
  // Cap dense mobile displays (>= 2.5x) at 1.0 to protect Android WebView VRAM.
  if (dpr >= 2.5) return 1.0;
  return 1.5;
}

/** Builds a stable LRU lookup key for `(theme, seed, chunkX, chunkY, tileRes)`. */
export function makeCosmicTileKey(parts: CosmicTileKeyParts): string {
  const resTag = parts.tileRes.toFixed(2);
  return `${parts.theme}|${parts.seed | 0}|${parts.chunkX | 0}|${parts.chunkY | 0}|${resTag}`;
}

function defaultTileCanvasFactory(pixelSize: number): OffscreenTileSurface | null {
  if (typeof document === "undefined" || typeof document.createElement !== "function") {
    return null;
  }
  const canvas = document.createElement("canvas");
  if (!canvas || typeof canvas.getContext !== "function") return null;
  canvas.width = pixelSize;
  canvas.height = pixelSize;
  return canvas as unknown as OffscreenTileSurface;
}

/**
 * Bounded LRU cache of pre-rasterized `512×512` offscreen cosmic tiles.
 * - Safe in non-browser/JSDOM environments (gracefully returns `null` if no 2D context exists).
 * - Automatically evicts the least-recently-used tile once `maxEntries` (default 24) is reached.
 */
export class CosmicTileCache {
  private readonly maxEntries: number;
  private readonly factory: TileCanvasFactory;
  private readonly entries = new Map<string, OffscreenTileSurface>();
  public rasterCount = 0;
  public hitCount = 0;

  constructor(maxEntries = COSMIC_TILE_DEFAULT_MAX_ENTRIES, factory?: TileCanvasFactory) {
    this.maxEntries = Math.max(1, Math.floor(maxEntries));
    this.factory = factory ?? defaultTileCanvasFactory;
  }

  public get size(): number {
    return this.entries.size;
  }

  public has(key: string): boolean {
    return this.entries.has(key);
  }

  public clear(): void {
    this.entries.clear();
  }

  /**
   * Returns an already-cached tile without rasterizing, refreshing LRU recency on hit.
   * Returns `null` on cache miss so callers can apply per-frame rasterization budgets.
   */
  public getCached(parts: CosmicTileKeyParts): OffscreenTileSurface | null {
    const key = makeCosmicTileKey(parts);
    const existing = this.entries.get(key);
    if (!existing) return null;
    this.entries.delete(key);
    this.entries.set(key, existing);
    this.hitCount += 1;
    return existing;
  }

  /**
   * Returns a cached offscreen tile for `parts`, or rasterizes it once via `drawTile(ctx, logicalSize)`
   * and stores it in LRU order. Returns `null` if offscreen 2D canvas is unavailable.
   */
  public getOrRasterize(
    parts: CosmicTileKeyParts,
    drawTile: (ctx: CanvasRenderingContext2D, logicalSize: number) => void,
  ): OffscreenTileSurface | null {
    const existing = this.getCached(parts);
    if (existing) return existing;
    const key = makeCosmicTileKey(parts);

    const tileRes = resolveCosmicTileRes(parts.tileRes);
    const pixelSize = Math.max(64, Math.round(COSMIC_TILE_LOGICAL_SIZE * tileRes));
    const surface = this.factory(pixelSize);
    if (!surface) return null;

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = surface.getContext("2d");
    } catch {
      ctx = null;
    }
    if (!ctx) return null;

    if (typeof ctx.setTransform === "function") {
      ctx.setTransform(tileRes, 0, 0, tileRes, 0, 0);
    }
    if (typeof ctx.clearRect === "function") {
      ctx.clearRect(0, 0, COSMIC_TILE_LOGICAL_SIZE, COSMIC_TILE_LOGICAL_SIZE);
    }
    drawTile(ctx, COSMIC_TILE_LOGICAL_SIZE);
    this.rasterCount += 1;

    if (this.entries.size >= this.maxEntries) {
      const oldestKey = this.entries.keys().next().value;
      if (oldestKey !== undefined) {
        this.entries.delete(oldestKey);
      }
    }
    this.entries.set(key, surface);
    return surface;
  }
}

/** Shared global tile cache instance used by the Board's Orbital cosmic backdrop. */
export const sharedCosmicTileCache = new CosmicTileCache(COSMIC_TILE_DEFAULT_MAX_ENTRIES);

/** Loads persistent backdrop seed from storage (falls back cleanly to `defaultSeed`). */
export function loadBackdropSeed(
  defaultSeed: number,
  storage?: Pick<Storage, "getItem"> | null,
): number {
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    const raw = store?.getItem(BACKDROP_SEED_STORAGE_KEY);
    if (!raw) return defaultSeed;
    const parsed = Number.parseInt(raw, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return parsed & 0x7fffffff;
    }
  } catch {
    // ignore private-mode storage errors
  }
  return defaultSeed;
}

/** Persists a sanitized positive 31-bit backdrop seed into storage. */
export function saveBackdropSeed(
  seed: number,
  storage?: Pick<Storage, "setItem"> | null,
): number {
  const clean = Math.max(1, Math.floor(Math.abs(seed)) & 0x7fffffff);
  try {
    const store = storage ?? (typeof localStorage !== "undefined" ? localStorage : null);
    store?.setItem(BACKDROP_SEED_STORAGE_KEY, String(clean));
  } catch {
    // ignore storage errors
  }
  return clean;
}

/** Generates a fresh random 31-bit backdrop seed guaranteed to differ from `prevSeed`. */
export function generateNextBackdropSeed(prevSeed: number): number {
  let candidate = prevSeed;
  for (let attempt = 0; attempt < 8 && candidate === prevSeed; attempt += 1) {
    if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
      const arr = new Uint32Array(1);
      crypto.getRandomValues(arr);
      candidate = (arr[0] & 0x7fffffff) || 1;
    } else {
      candidate = Math.max(1, Math.floor(Math.random() * 0x7ffffffe) + 1);
    }
  }
  if (candidate === prevSeed) {
    candidate = ((prevSeed + 0x9e3779b) & 0x7fffffff) || 1;
  }
  return candidate;
}
