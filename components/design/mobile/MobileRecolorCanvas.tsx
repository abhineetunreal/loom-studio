"use client";

/**
 * RecolorCanvas
 *
 * Renders the rug design on a <canvas> and handles pixel-level recoloring.
 *
 * Render pipeline:
 *   Step 1 — (await) textureShader.load("422")  — no-op if already cached
 *   Step 2 — textureShader.applyRecolorAndTexture(ssPixels, ...) → ImageData
 *             (single pass: color substitution + wool grain, 2× supersampled)
 *   Step 3 — OffscreenCanvas putImageData + drawImage blit → display canvas
 *             (bilinear downsample acts as box-filter anti-alias)
 *
 * The originalPixels Uint8ClampedArray is stored in a ref and never mutated.
 * Every recolor is a fresh pass over that buffer — no cumulative drift.
 *
 * Two recolor modes:
 *   "global"  — existing behavior; click picks a palette color for global replacement.
 *   "region"  — flood-fill paint-bucket; click runs BFS on originalPixels and stores
 *               per-pixel overrides in overrideLayerRef.  The override layer takes
 *               priority over the global colorMap in the render pipeline.
 *
 * Override layer: Map<pixelIndex, packedRGB>  (lives in a ref, survives re-renders)
 * Region undo:    stack of {pixelIndices, previousColors, newColor}  (max 20 ops)
 */

import { useEffect, useRef, useImperativeHandle, forwardRef, useState } from "react";
import { applyRecolor, buildColorLookup, rgbToHex, hexToRgb, rgbToInt } from "@/lib/recolor";
import { textureShader, computeTileScales, SUPERSAMPLE_FACTOR, applyUnsharpMask } from "@/lib/texture-shader";
import type { PhotoSwatchData, PhotoSwatchEntry } from "@/lib/texture-shader";
import { computePhotoTileSizes } from "@/lib/texture-scale";
import { floodFill } from "@/lib/flood-fill";
import type { PaletteEntry, YarnOption } from "@/types";

// ─── Module-level pixel cache ─────────────────────────────────────────────────
// Persists across component unmounts (page navigations within a session) so
// revisiting a design skips the image decode + pixel extraction entirely.
// Keyed by imageUrl. FIFO eviction at MAX_PIXEL_CACHE entries.

const MAX_PIXEL_CACHE = 10;
const pixelCacheOrder: string[] = [];
const pixelCache = new Map<string, {
  native: Uint8ClampedArray;
  supersampled: Uint8ClampedArray;
}>();

// Photo swatch pixel cache — keyed by textureUrl, survives component unmounts
const swatchCache = new Map<string, PhotoSwatchData>();

function cachePixels(url: string, native: Uint8ClampedArray, supersampled: Uint8ClampedArray) {
  if (pixelCache.has(url)) return; // already cached (concurrent loads)
  if (pixelCache.size >= MAX_PIXEL_CACHE) {
    const evict = pixelCacheOrder.shift()!;
    pixelCache.delete(evict);
  }
  pixelCache.set(url, { native, supersampled });
  pixelCacheOrder.push(url);
}

// ─── Render worker (singleton) ────────────────────────────────────────────────
// Offloads the recolor+texture pixel loop to a Web Worker so it never blocks the
// UI thread.  A single worker persists across design changes so the 16MB detail
// map is fetched once, not per design open.  If anything about the worker fails
// (unsupported, init error, render error), `failed` is set and RecolorCanvas
// silently falls back to the existing synchronous path — no behavior change.
type WorkerResult =
  | { type: "rendered"; reqId: number; buffer: ArrayBuffer; ssW: number; ssH: number }
  | { type: "error"; reqId?: number; message?: string };

const renderWorker = {
  worker: null as Worker | null,
  ready: false,
  failed: false,
  initPromise: null as Promise<boolean> | null,
  // Mounted canvases register here to receive render results. More than one
  // RecolorCanvas can be mounted at once — the mobile and desktop layouts each
  // render one, with CSS hiding the inactive layout — so this must be a SET,
  // not a single slot. With a single slot the last instance to mount silently
  // stole every result, leaving the other canvas painting a stale, off-by-one
  // frame (committed colour appeared only after Undo, etc). Each instance
  // filters by its own monotonic reqId, so delivering every message to every
  // handler is safe: only the instance that posted a given reqId draws it.
  resultHandlers: new Set<(d: WorkerResult) => void>(),

  init(detailMapUrl: string): Promise<boolean> {
    if (this.failed) return Promise.resolve(false);
    if (this.ready) return Promise.resolve(true);
    if (this.initPromise) return this.initPromise;
    this.initPromise = new Promise<boolean>((resolve) => {
      try {
        if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
          this.failed = true; resolve(false); return;
        }
        const w = new Worker(new URL("../render.worker.ts", import.meta.url));
        const timeout = setTimeout(() => {
          if (!this.ready) { this.failed = true; resolve(false); }
        }, 12000);
        w.onmessage = (e: MessageEvent) => {
          const d = e.data;
          if (d?.type === "ready") {
            clearTimeout(timeout);
            this.ready = true;
            resolve(true);
          } else if (d?.type === "rendered" || d?.type === "error") {
            for (const h of this.resultHandlers) h(d as WorkerResult);
          }
        };
        w.onerror = () => { clearTimeout(timeout); this.failed = true; resolve(false); };
        w.postMessage({ type: "init", detailMapUrl });
        this.worker = w;
      } catch {
        this.failed = true; resolve(false);
      }
    });
    return this.initPromise;
  },

  setPixels(ssPixels: Uint8ClampedArray, ssW: number, ssH: number, nativeWidth: number) {
    if (!this.worker || !this.ready) return;
    // Copy so the main thread keeps its own ssPixels for the fallback path.
    const copy = ssPixels.slice();
    this.worker.postMessage(
      { type: "pixels", ssPixels: copy.buffer, ssW, ssH, nativeWidth },
      [copy.buffer],
    );
  },

  render(params: {
    reqId: number;
    lookup: Map<number, { r: number; g: number; b: number }>;
    overrideLayer: Map<number, number> | null;
    tileScaleX: number;
    tileScaleY: number;
    strength: number;
  }) {
    if (!this.worker || !this.ready) return;
    this.worker.postMessage({ type: "render", ...params });
  },
};

// Globally-monotonic render request id so results from a previous canvas
// instance can never be mistaken for the current one's.
let _renderReqCounter = 0;

// ─── Region undo entry + exported delta types ─────────────────────────────────

type RegionUndoEntry = {
  pixelIndices: number[];
  previousColors: Map<number, number>; // pixelIdx → packed RGB that was there before
  previousPhotoUrls: Map<number, string>; // pixelIndex → textureUrl of previous state
  newColor: number;                    // packed RGB that was applied
  originalHex: string;                 // original design palette hex at the fill start
  yarn: YarnOption;                    // yarn used for this fill
  seedX: number;                       // native pixel x coordinate of seed point
  seedY: number;                       // native pixel y coordinate of seed point
};

const MAX_REGION_UNDO = 20;

/** Passed to onRegionFillDelta after each successful region fill. */
export type RegionFillDelta = {
  originalHex: string;
  pixelCount: number;
  previousColors: Map<number, number>; // pixelIdx → packed RGB previously there (region overrides only)
  newRgb: number;
  yarn: YarnOption;
  /** Native-resolution pixel coordinates of the flood-fill seed point. */
  seedX: number;
  seedY: number;
};

/** Passed to onRegionUndoDelta after each region fill undo. */
export type RegionUndoDelta = {
  originalHex: string;
  pixelCount: number;
  previousColors: Map<number, number>; // the state restored to (same map as in fill delta)
  removedRgb: number;
};

/** A representative on-colour point for one palette hex, used to place the
 *  mobile colour dots. Coordinates are in native (source-image) pixels. */
export type RegionAnchor = {
  hex: string;
  x: number;
  y: number;
  percentage: number;
};

/** Returned by selectRegionAt — the region the user tapped, without filling it. */
export type RegionSelection = {
  /** Native-resolution seed pixel (for replayRegionFill preview/commit). */
  seedX: number;
  seedY: number;
  /** Original palette hex at the seed. */
  originalHex: string;
  /** Number of pixels in the connected region. */
  pixelCount: number;
  /** Native-resolution bounding box of the region (for auto-focus centring). */
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
};

// ─── Component ────────────────────────────────────────────────────────────────

export type RecolorCanvasHandle = {
  /** Returns a data URL of the current recolored image, scaled to maxWidth. */
  getSnapshot: (maxWidth?: number, format?: "png" | "jpeg", quality?: number) => string | null;
  /** Pick the palette color at the given viewport coordinates (forwarded from CanvasZone). */
  pickColorAt: (clientX: number, clientY: number) => void;
  /**
   * Returns the unique photo-swatch yarns that are currently active in the region
   * override layer.  Used by the "Save Scale" button to determine which yarns to update.
   */
  getActivePhotoYarns: () => YarnOption[];
  /**
   * Region-fill mode: run a flood fill at the given viewport coordinates and
   * paint the connected region with `fillYarnRgb`.  No-op if no fill yarn is set
   * or if the clicked pixel is outside the design bounds / transparent.
   */
  regionFillAt: (clientX: number, clientY: number) => void;
  /**
   * Region-select mode (mobile Regional Select): identify the connected region
   * at the given viewport coordinates and highlight it, WITHOUT changing any
   * colours. Returns the region's seed + metadata (null if the pixel is
   * transparent / out of bounds). Pair with replayRegionFill(seed, yarn) to
   * preview a colour on it and undoRegionFill() to revert.
   */
  selectRegionAt: (clientX: number, clientY: number) => RegionSelection | null;
  /** Clear the current region-selection highlight. */
  clearRegionSelection: () => void;
  /**
   * Replay a saved region fill using native pixel coordinates and a specific yarn.
   * Used when restoring a saved colorway.  Adds to the undo stack.
   */
  replayRegionFill: (seedX: number, seedY: number, yarn: YarnOption) => void;
  /**
   * Undo the last region-fill operation.
   * Returns true if an operation was undone, false if the stack was empty.
   */
  undoRegionFill: () => boolean;
  /** Clear all region-fill overrides and the undo stack. */
  clearRegionFills: () => void;
  /** Add a hex value to the valid click-pick set (called when region fills introduce new colors). */
  addToPaletteHexSet: (hex: string) => void;
  /**
   * Returns one representative on-colour anchor per palette hex (centroid snapped
   * to the nearest actual pixel of that colour). Used to place the mobile colour
   * dots. Empty until the source pixels have loaded.
   */
  getRegionAnchors: () => RegionAnchor[];
  /**
   * Returns a data URL of the cropped region from the current rendered canvas
   * (with all recoloring and texture applied).
   */
  getCroppedSnapshot: (
    cropRect: { x: number; y: number; w: number; h: number },
    maxWidth?: number,
    format?: string,
    quality?: number,
  ) => string | null;
  /**
   * Extracts the crop region from originalPixels (the unmodified source image
   * at native resolution). Returns raw ImageData for the admin catalog upload path.
   */
  getCroppedOriginal: (
    cropRect: { x: number; y: number; w: number; h: number },
  ) => ImageData | null;
};

type Props = {
  imageUrl: string;
  width: number;
  height: number;
  palette: PaletteEntry[];
  colorMap: Record<string, YarnOption | null>;
  selectedHex: string | null;
  onColorPick: (hex: string, clientX: number, clientY: number) => void;
  textureEnabled?: boolean;
  designName?: string;
  tileMultiplier?: number;
  textureStrength?: number;
  /** Multiplicative scale on the physically-calculated photo tile size. Default 1.0. */
  swatchScale?: number;
  /**
   * Per-yarn scale overrides set by the admin after "Save Scale".
   * Keys are yarn IDs; values override yarn.swatchScale for the current session
   * without requiring a page reload.
   */
  yarnScaleOverrides?: Map<string, number>;
  /** Unsharp-mask sharpening strength applied to photo-swatch pixels only. 0 = off, default 0.6. */
  sharpenStrength?: number;
  /** Called once the first full render (recolor + texture) is painted to the canvas. */
  onRenderComplete?: () => void;
  /** Current interaction mode. */
  mode: "global" | "region";
  /**
   * Yarn to use for region fills.  Only relevant in "region" mode.
   * Packed RGB is derived internally so the caller doesn't need to convert.
   */
  fillYarn?: YarnOption;
  /** Called after each region fill with pixel-level delta information. */
  onRegionFillDelta?: (delta: RegionFillDelta) => void;
  /** Called after each region fill undo with pixel-level delta information. */
  onRegionUndoDelta?: (delta: RegionUndoDelta) => void;
  /** Called when all region fills are cleared (reset). */
  onRegionClear?: () => void;
};

const RecolorCanvas = forwardRef<RecolorCanvasHandle, Props>(function RecolorCanvas(
  {
    imageUrl, width, height, palette, colorMap, selectedHex, onColorPick,
    textureEnabled, designName, tileMultiplier = 0.65, textureStrength = 1.5, swatchScale = 1.0,
    yarnScaleOverrides,
    sharpenStrength = 0.6,
    onRenderComplete, mode, fillYarn,
    onRegionFillDelta, onRegionUndoDelta, onRegionClear,
  },
  ref
) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // Overlay canvas for the region-select highlight (sits above the main canvas).
  const selectionCanvasRef = useRef<HTMLCanvasElement>(null);
  // Immutable source-of-truth pixel data at native resolution, for click-picking
  const originalPixels = useRef<Uint8ClampedArray | null>(null);
  // Same image upscaled to SUPERSAMPLE_FACTOR × native size, for the render pass
  const supersampledPixels = useRef<Uint8ClampedArray | null>(null);
  // Reused across renders — avoids GC pressure from allocating a new OffscreenCanvas each time
  const offscreenRef = useRef<OffscreenCanvas | null>(null);
  // Bumped when the image finishes loading so the render effect re-fires with real pixels.
  const [pixelsVersion, setPixelsVersion] = useState(0);
  // Set of valid palette hex values for fast lookup on click.
  // Initialized from original palette; updated via addToPaletteHexSet() after region fills.
  const paletteHexSet = useRef<Set<string>>(new Set(palette.map((e) => e.hex)));
  // Guard: only call onRenderComplete once per design load
  const renderCompleteFired = useRef(false);

  // ── Render-worker instance state ─────────────────────────────────────────────
  // True once this instance has handed its pixels to the worker and can route
  // renders through it. Falls back to the sync path when false/broken.
  const workerUsable = useRef(false);
  // The most recent render request id posted to the worker — stale results
  // (lower id) are ignored when drawing.
  const latestReqId = useRef(0);
  // Set true if the worker errors mid-session so we stop routing to it.
  const workerBroken = useRef(false);

  // ── Region-fill state (internal — not exposed via props) ─────────────────────
  // Override layer: per-pixel color overrides that take priority over colorMap.
  // Map<pixelIndex, packedRGB>.  Stored as a ref so mutations don't cause
  // React re-renders — instead we bump overrideVersion to trigger the effect.
  const overrideLayerRef = useRef<Map<number, number>>(new Map());
  // Maps pixelIndex → textureUrl for photo-type region fills
  const photoUrlOverrideLayerRef = useRef<Map<number, string>>(new Map());
  // Maps swatchImageUrl → YarnOption — populated on every photo region fill so we can
  // look up yarn metadata (including swatchScale) from an active photo URL.
  const photoUrlToYarnRef = useRef<Map<string, YarnOption>>(new Map());
  // Region fill undo stack — capped at MAX_REGION_UNDO entries
  const regionUndoStackRef = useRef<RegionUndoEntry[]>([]);
  // Bumped after each region fill / undo to trigger a re-render
  const [overrideVersion, setOverrideVersion] = useState(0);
  // Region-select highlight (mobile Regional Select): the pixel indices of the
  // currently-selected region, drawn as a translucent overlay. No colour change.
  const selectedRegionRef = useRef<Set<number> | null>(null);
  const [selectionVersion, setSelectionVersion] = useState(0);
  const [swatchVersion, setSwatchVersion] = useState(0);
  // Bumped when the canvas's displayed (CSS) size changes — e.g. the user zooms
  // in, which grows the wrapper and so the canvas box, or the window/layout
  // reflows. The render effect owns DPR-aware buffer sizing from the live rect,
  // so it must re-run on these changes; otherwise the buffer stays sized for the
  // old (smaller) box and the browser upscales it to fill the larger box, which
  // reads as blur at zoom levels above the device pixel ratio.
  const [displayVersion, setDisplayVersion] = useState(0);

  // ── Expose handle methods to parent ─────────────────────────────────────────
  useImperativeHandle(ref, () => ({
    getSnapshot(maxWidth = 300, format: "png" | "jpeg" = "png", quality = 0.8) {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const scale = Math.min(1, maxWidth / Math.max(canvas.width, canvas.height));
      const w = Math.round(canvas.width * scale);
      const h = Math.round(canvas.height * scale);
      const offscreen = document.createElement("canvas");
      offscreen.width = w;
      offscreen.height = h;
      try {
        offscreen.getContext("2d")!.drawImage(canvas, 0, 0, w, h);
        const mime = format === "jpeg" ? "image/jpeg" : "image/png";
        return offscreen.toDataURL(mime, quality);
      } catch {
        // Canvas tainted by CORS — snapshot unavailable
        return null;
      }
    },
    getActivePhotoYarns(): YarnOption[] {
      // Collect unique swatchImageUrls that are active in the region override layer
      const activeUrls = new Set(photoUrlOverrideLayerRef.current.values());
      const seen = new Set<string>();
      const result: YarnOption[] = [];
      for (const url of activeUrls) {
        if (!seen.has(url)) {
          seen.add(url);
          const yarn = photoUrlToYarnRef.current.get(url);
          if (yarn) result.push(yarn);
        }
      }
      return result;
    },
    pickColorAt(clientX: number, clientY: number) {
      pickColorAt(clientX, clientY);
    },
    regionFillAt(clientX: number, clientY: number) {
      doRegionFill(clientX, clientY);
    },
    selectRegionAt(clientX: number, clientY: number): RegionSelection | null {
      const canvas = canvasRef.current;
      const pixels = originalPixels.current;
      if (!canvas || !pixels) return null;
      const rect = canvas.getBoundingClientRect();
      const x = Math.floor((clientX - rect.left) * (width / rect.width));
      const y = Math.floor((clientY - rect.top) * (height / rect.height));
      if (x < 0 || y < 0 || x >= width || y >= height) return null;
      const si = (y * width + x) * 4;
      if (pixels[si + 3] === 0) return null; // transparent — ignore
      const originalHex = rgbToHex(pixels[si], pixels[si + 1], pixels[si + 2]);
      const indices = floodFill(pixels, x, y, width, height);
      if (indices.length === 0) return null;
      selectedRegionRef.current = new Set(indices);
      setSelectionVersion((v) => v + 1);
      let minX = width, minY = height, maxX = 0, maxY = 0;
      for (const idx of indices) {
        const ix = idx % width;
        const iy = (idx / width) | 0;
        if (ix < minX) minX = ix;
        if (ix > maxX) maxX = ix;
        if (iy < minY) minY = iy;
        if (iy > maxY) maxY = iy;
      }
      return { seedX: x, seedY: y, originalHex, pixelCount: indices.length, minX, minY, maxX, maxY };
    },
    clearRegionSelection() {
      if (!selectedRegionRef.current) return;
      selectedRegionRef.current = null;
      setSelectionVersion((v) => v + 1);
    },
    replayRegionFill(seedX: number, seedY: number, yarn: YarnOption) {
      doRegionFillNative(seedX, seedY, yarn);
    },
    undoRegionFill(): boolean {
      const stack = regionUndoStackRef.current;
      if (stack.length === 0) return false;
      const entry = stack.pop()!;
      const layer = overrideLayerRef.current;
      // Restore previous state for each affected pixel
      for (const idx of entry.pixelIndices) {
        // Restore shader override layer
        const prev = entry.previousColors.get(idx);
        if (prev !== undefined) {
          layer.set(idx, prev);
        } else {
          layer.delete(idx);
        }
        // Restore photo URL override layer
        const prevPhoto = entry.previousPhotoUrls.get(idx);
        if (prevPhoto !== undefined) {
          photoUrlOverrideLayerRef.current.set(idx, prevPhoto);
        } else {
          photoUrlOverrideLayerRef.current.delete(idx);
        }
      }
      onRegionUndoDelta?.({
        originalHex: entry.originalHex,
        pixelCount: entry.pixelIndices.length,
        previousColors: entry.previousColors,
        removedRgb: entry.newColor,
      });
      setOverrideVersion((v) => v + 1);
      return true;
    },
    clearRegionFills() {
      overrideLayerRef.current.clear();
      photoUrlOverrideLayerRef.current.clear();
      regionUndoStackRef.current = [];
      onRegionClear?.();
      setOverrideVersion((v) => v + 1);
    },
    addToPaletteHexSet(hex: string) {
      paletteHexSet.current.add(hex);
    },
    getRegionAnchors(): RegionAnchor[] {
      const pixels = originalPixels.current;
      if (!pixels) return [];
      const n = width * height;
      // packed RGB int → palette meta (ignore pixels that aren't a palette colour)
      const paletteInts = new Map<number, { hex: string; percentage: number }>();
      for (const e of palette) {
        const { r, g, b } = hexToRgb(e.hex);
        paletteInts.set((r << 16) | (g << 8) | b, { hex: e.hex, percentage: e.percentage });
      }
      const keyAt = (idx: number): number => {
        const p = idx * 4;
        if (pixels[p + 3] === 0) return -1;
        return (pixels[p] << 16) | (pixels[p + 1] << 8) | pixels[p + 2];
      };
      // Pass 1 — label 4-connected components; keep each colour's LARGEST blob's
      // centroid. This spreads the anchors to where each colour actually
      // dominates (a border colour lands on the border, a motif colour on its
      // biggest motif) instead of every anchor collapsing onto the rug's centre.
      const visited = new Uint8Array(n);
      const stack = new Int32Array(n);
      const best = new Map<number, { cx: number; cy: number; size: number }>();
      for (let start = 0; start < n; start++) {
        if (visited[start]) continue;
        visited[start] = 1;
        const key = keyAt(start);
        if (key === -1 || !paletteInts.has(key)) continue;
        let sp = 0;
        stack[sp++] = start;
        let size = 0, sx = 0, sy = 0;
        while (sp > 0) {
          const idx = stack[--sp];
          const x = idx % width;
          const y = (idx / width) | 0;
          size++; sx += x; sy += y;
          if (x > 0) { const ni = idx - 1; if (!visited[ni] && keyAt(ni) === key) { visited[ni] = 1; stack[sp++] = ni; } }
          if (x < width - 1) { const ni = idx + 1; if (!visited[ni] && keyAt(ni) === key) { visited[ni] = 1; stack[sp++] = ni; } }
          if (y > 0) { const ni = idx - width; if (!visited[ni] && keyAt(ni) === key) { visited[ni] = 1; stack[sp++] = ni; } }
          if (y < height - 1) { const ni = idx + width; if (!visited[ni] && keyAt(ni) === key) { visited[ni] = 1; stack[sp++] = ni; } }
        }
        const cur = best.get(key);
        if (!cur || size > cur.size) best.set(key, { cx: sx / size, cy: sy / size, size });
      }
      // Pass 2 — snap each chosen centroid to the nearest actual pixel of that
      // colour, so a dot never lands in a hole (e.g. a ring-shaped border whose
      // centroid sits mid-rug).
      const snapped = new Map<number, { bx: number; by: number; bd: number }>();
      for (const [key, b] of best) snapped.set(key, { bx: Math.round(b.cx), by: Math.round(b.cy), bd: Infinity });
      for (let idx = 0, p = 0; idx < n; idx++, p += 4) {
        if (pixels[p + 3] === 0) continue;
        const key = (pixels[p] << 16) | (pixels[p + 1] << 8) | pixels[p + 2];
        const s = snapped.get(key);
        if (!s) continue;
        const b = best.get(key)!;
        const x = idx % width;
        const y = (idx / width) | 0;
        const d = (x - b.cx) * (x - b.cx) + (y - b.cy) * (y - b.cy);
        if (d < s.bd) { s.bd = d; s.bx = x; s.by = y; }
      }
      const out: RegionAnchor[] = [];
      for (const [key, s] of snapped) {
        const meta = paletteInts.get(key)!;
        out.push({ hex: meta.hex, x: s.bx, y: s.by, percentage: meta.percentage });
      }
      return out;
    },
    getCroppedSnapshot(
      cropRect: { x: number; y: number; w: number; h: number },
      maxWidth?: number,
      format: string = "png",
      quality: number = 0.9,
    ): string | null {
      const canvas = canvasRef.current;
      if (!canvas) return null;

      // Map native design coords → canvas buffer coords (DPR-scaled)
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const rect = canvas.getBoundingClientRect();
      const bufScaleX = canvas.width / (rect.width > 0 ? rect.width : width);
      const bufScaleY = canvas.height / (rect.height > 0 ? rect.height : height);
      const cssScaleX = (rect.width > 0 ? rect.width : width) / width;
      const cssScaleY = (rect.height > 0 ? rect.height : height) / height;

      const sx = Math.round(cropRect.x * cssScaleX * bufScaleX);
      const sy = Math.round(cropRect.y * cssScaleY * bufScaleY);
      const sw = Math.round(cropRect.w * cssScaleX * bufScaleX);
      const sh = Math.round(cropRect.h * cssScaleY * bufScaleY);

      // Output size
      let outW = cropRect.w;
      let outH = cropRect.h;
      if (maxWidth && outW > maxWidth) {
        const scale = maxWidth / outW;
        outW = maxWidth;
        outH = Math.round(outH * scale);
      }

      try {
        const tmp = document.createElement("canvas");
        tmp.width = outW;
        tmp.height = outH;
        const ctx = tmp.getContext("2d")!;
        ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, outW, outH);
        const mime = format === "jpeg" ? "image/jpeg" : "image/png";
        return tmp.toDataURL(mime, quality);
      } catch {
        return null;
      }
    },
    getCroppedOriginal(
      cropRect: { x: number; y: number; w: number; h: number },
    ): ImageData | null {
      const pixels = originalPixels.current;
      if (!pixels) return null;

      const { x: cx, y: cy, w: cw, h: ch } = cropRect;
      // Bounds check
      if (cx < 0 || cy < 0 || cx + cw > width || cy + ch > height) return null;

      const data = new Uint8ClampedArray(cw * ch * 4);
      for (let row = 0; row < ch; row++) {
        const srcOffset = ((cy + row) * width + cx) * 4;
        const dstOffset = row * cw * 4;
        data.set(pixels.subarray(srcOffset, srcOffset + cw * 4), dstOffset);
      }
      return new ImageData(data, cw, ch);
    },
  }));

  // ── Worker: init + hand over this design's supersampled pixels ───────────────
  // Called whenever pixels become available (fresh load or cache hit). Inits the
  // singleton worker (once), then pushes pixels so renders can be routed to it.
  const pushPixelsToWorker = (ssPixels: Uint8ClampedArray) => {
    if (workerBroken.current) return;
    const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!base) return; // no texture host → stay on sync path
    const detailMapUrl = `${base}/storage/v1/object/public/textures/422/wool_28kpsi_detail1.png`;
    const ssW = width * SUPERSAMPLE_FACTOR;
    const ssH = height * SUPERSAMPLE_FACTOR;

    // Warm path: the worker is already up (e.g. switching between designs) —
    // hand over pixels synchronously so the very first render of this design
    // routes to the worker instead of blocking the main thread once.
    if (renderWorker.ready) {
      renderWorker.setPixels(ssPixels, ssW, ssH, width);
      workerUsable.current = true;
      return;
    }

    // Cold path: first use this session — init, then push pixels and re-render.
    workerUsable.current = false;
    renderWorker.init(detailMapUrl).then((ok) => {
      if (!ok) return; // worker unavailable → sync path handles everything
      renderWorker.setPixels(ssPixels, ssW, ssH, width);
      workerUsable.current = true;
      setPixelsVersion((v) => v + 1);
    });
  };

  // ── Load image → extract pixels (cache-first) ────────────────────────────────
  useEffect(() => {
    renderCompleteFired.current = false;

    // Check module-level cache first — avoids full image decode on revisit
    const cached = pixelCache.get(imageUrl);
    if (cached) {
      console.log("[Canvas] pixel cache HIT for", imageUrl.substring(0, 60));
      originalPixels.current = cached.native;
      supersampledPixels.current = cached.supersampled;
      pushPixelsToWorker(cached.supersampled);
      setPixelsVersion((v) => v + 1);
      return;
    }
    console.log("[Canvas] pixel cache MISS — loading image:", imageUrl.substring(0, 60));
    // Clear stale pixel data so the render effect can't use old pixels
    // for a different design while the new image is in flight.
    originalPixels.current = null;
    supersampledPixels.current = null;

    const canvas = canvasRef.current;
    if (!canvas) return;
    // Ensure the canvas buffer is large enough for pixel extraction.
    // (JSX no longer sets width/height — the render effect owns DPR sizing,
    // but the image onload needs at least native dimensions for getImageData.)
    if (canvas.width < width) canvas.width = width;
    if (canvas.height < height) canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const img = new Image();
    img.crossOrigin = "anonymous";

    img.onload = () => {

      ctx.drawImage(img, 0, 0, width, height);
      try {
        const imageData = ctx.getImageData(0, 0, width, height);
        // Slice makes an independent copy — the Uint8ClampedArray is immutable
        const native = imageData.data.slice();

        // Extract 2× supersampled pixels via programmatic nearest-neighbor upscale
        // from the native pixel data.  This guarantees identical RGB values between
        // native and SS arrays — using canvas drawImage for the upscale can introduce
        // color-space rounding differences that break the integer-keyed color lookup
        // in the texture shader (Phase 2), causing preset swaps to silently revert.
        const ss = SUPERSAMPLE_FACTOR;
        const ssW = width * ss;
        const ssH = height * ss;
        const supersampled = new Uint8ClampedArray(ssW * ssH * 4);
        for (let ny = 0; ny < height; ny++) {
          for (let nx = 0; nx < width; nx++) {
            const si = (ny * width + nx) * 4;
            const r = native[si], g = native[si + 1], b = native[si + 2], a = native[si + 3];
            // Write the 2×2 block
            for (let dy = 0; dy < ss; dy++) {
              for (let dx = 0; dx < ss; dx++) {
                const di = ((ny * ss + dy) * ssW + (nx * ss + dx)) * 4;
                supersampled[di] = r;
                supersampled[di + 1] = g;
                supersampled[di + 2] = b;
                supersampled[di + 3] = a;
              }
            }
          }
        }

        cachePixels(imageUrl, native, supersampled);
        originalPixels.current = native;
        supersampledPixels.current = supersampled;
        console.log("[Canvas] image loaded OK — pixels extracted:", native.length, "bytes");
        pushPixelsToWorker(supersampled);
        // Bump version — triggers the render effect with real pixels
        setPixelsVersion((v) => v + 1);
      } catch (corsErr) {
        // Canvas tainted by CORS — display still works, pixel ops won't.
        // The raw drawImage above already shows the design; signal completion.
        console.warn("[Canvas] Canvas tainted: pixel operations disabled (CORS)", corsErr);
        if (!renderCompleteFired.current) {
          renderCompleteFired.current = true;
          onRenderComplete?.();
        }
      }
    };

    img.onerror = () => {
      console.error("[Canvas] Failed to load design image:", imageUrl);
      // Unblock the loading spinner even on error
      if (!renderCompleteFired.current) {
        renderCompleteFired.current = true;
        onRenderComplete?.();
      }
    };

    img.src = imageUrl;
  }, [imageUrl, width, height]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Lazy-load photo swatch images ────────────────────────────────────────────
  // Watches BOTH colorMap (global assigns) AND fillYarn (region-fill mode).
  //
  // Critical: region fills do NOT change colorMap — they write to photoUrlOverrideLayerRef
  // directly.  Without fillYarn in the deps, a photo fill yarn's swatch would never
  // be loaded, leaving the cache empty and the render permanently on the shader path.
  //
  // By watching fillYarn, the swatch pre-loads the moment the user picks a photo
  // fill yarn — before they even click — so the first fill render shows the photo.
  useEffect(() => {
    const toLoad: string[] = [];

    // Swatches for colors already assigned in the global map
    for (const yarn of Object.values(colorMap)) {
      if (yarn?.renderType === "photo" && yarn.swatchImageUrl && !swatchCache.has(yarn.swatchImageUrl)) {
        toLoad.push(yarn.swatchImageUrl);
      }
    }

    // Pre-load the active region-fill yarn's swatch so it's ready before the user clicks
    if (fillYarn?.renderType === "photo" && fillYarn.swatchImageUrl && !swatchCache.has(fillYarn.swatchImageUrl)) {
      if (!toLoad.includes(fillYarn.swatchImageUrl)) {
        toLoad.push(fillYarn.swatchImageUrl);
      }
    }

    if (toLoad.length === 0) return;
    let cancelled = false;
    (async () => {
      await Promise.all(toLoad.map(async (url) => {
        if (swatchCache.has(url)) return;
        try {
          const img = new Image();
          img.crossOrigin = "anonymous";
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(new Error(`Failed to load swatch: ${url}`));
            img.src = url;
          });
          if (cancelled) return;
          const w = img.naturalWidth || 256;
          const h = img.naturalHeight || 256;
          const oc = new OffscreenCanvas(w, h);
          const ctx = oc.getContext("2d")!;
          ctx.drawImage(img, 0, 0);
          const d = ctx.getImageData(0, 0, w, h);
          swatchCache.set(url, { data: d.data.slice() as Uint8ClampedArray, w, h });

        } catch (err) {
          console.warn("[Canvas] Failed to load swatch:", err);
        }
      }));
      // Bump swatchVersion even if some loads failed — re-render will pick up
      // whatever did load.  Failed swatches fall back to flat yarn.hex color.
      if (!cancelled) setSwatchVersion((v) => v + 1);
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMap, fillYarn]); // fillYarn dep is critical for region-fill photo swatches

  // ── Re-render when colorMap, override layer, or texture toggle changes ───────
  //
  // Two-phase render for instant perceived feedback:
  //
  //   Phase 1 — flat recolor at native resolution (~5–15 ms).
  //             Only painted when no texture pass will follow (flat-only mode).
  //             When textures are active, Phase 1 computes the lookup data but
  //             does NOT paint to the visible canvas — avoids a misleading flash
  //             of flat hex colors before the final textured result.
  //
  //   Phase 2 — textured render at 2× supersampled resolution.
  //             Paints the final result (shader grain or photo swatch) directly.
  //
  // ── Draw render-worker results ───────────────────────────────────────────────
  // The worker posts back a finished supersampled ImageData buffer; we scale it
  // onto the DPR-sized visible canvas. Stale results (from an earlier request)
  // are ignored via the monotonic reqId. A worker error disables the worker and
  // re-triggers a synchronous render so the user never sees a blank canvas.
  useEffect(() => {
    const draw = (d: WorkerResult) => {
      if (d.type === "error") {
        workerBroken.current = true;
        workerUsable.current = false;
        setPixelsVersion((v) => v + 1); // fall back to sync render
        return;
      }
      if (d.type !== "rendered" || d.reqId !== latestReqId.current) return; // stale
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const rect = canvas.getBoundingClientRect();
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const canvasW = rect.width > 0 ? Math.round(rect.width * dpr) : width;
      const canvasH = rect.height > 0 ? Math.round(rect.height * dpr) : height;
      if (canvas.width !== canvasW) canvas.width = canvasW;
      if (canvas.height !== canvasH) canvas.height = canvasH;
      const img = new ImageData(new Uint8ClampedArray(d.buffer), d.ssW, d.ssH);
      if (!offscreenRef.current || offscreenRef.current.width !== d.ssW || offscreenRef.current.height !== d.ssH) {
        offscreenRef.current = new OffscreenCanvas(d.ssW, d.ssH);
      }
      const offCtx = offscreenRef.current.getContext("2d")!;
      offCtx.putImageData(img, 0, 0);
      ctx.drawImage(offscreenRef.current, 0, 0, canvasW, canvasH);
      if (!renderCompleteFired.current) {
        renderCompleteFired.current = true;
        onRenderComplete?.();
      }
    };
    renderWorker.resultHandlers.add(draw);
    return () => {
      renderWorker.resultHandlers.delete(draw);
    };
  }, [width, height, onRenderComplete]);

  // ── Re-render when the canvas's displayed size changes (zoom, reflow) ────────
  // The render effect sizes the pixel buffer to (CSS size × devicePixelRatio)
  // from the live getBoundingClientRect(). That read only happens when the effect
  // runs, and zoom is driven by the parent growing the canvas wrapper — it does
  // not change any render-effect dependency. Without this observer the buffer
  // would stay at its pre-zoom size and the browser would stretch it to fill the
  // zoomed box, blurring the result until some unrelated change forced a redraw.
  //
  // We bump displayVersion only when the DPR-scaled target width/height actually
  // changes, so ordinary ResizeObserver chatter doesn't trigger needless renders.
  // Resizing the buffer never alters the canvas's CSS box (it is sized by the
  // parent via width/height styles), so this cannot feed back into a loop.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;

    const targetBufferSize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      return {
        w: rect.width > 0 ? Math.round(rect.width * dpr) : width,
        h: rect.height > 0 ? Math.round(rect.height * dpr) : height,
      };
    };

    let last = targetBufferSize();
    let frame = 0;
    const ro = new ResizeObserver(() => {
      // Coalesce bursts (e.g. a continuous pinch/wheel zoom) into one bump.
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const next = targetBufferSize();
        if (next.w !== last.w || next.h !== last.h) {
          last = next;
          setDisplayVersion((v) => v + 1);
        }
      });
    });
    ro.observe(canvas);
    return () => {
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
    };
  }, [width, height]);

  // Performance notes:
  //   • lookup uses integer keys (r<<16|g<<8|b) — no per-pixel string allocation
  //   • OffscreenCanvas is reused across renders (offscreenRef)
  //   • Row offsets pre-computed; bitwise ops replace Math.floor / %
  //   • overrideVersion dep ensures region fills re-render without stale closure
  useEffect(() => {
    let cancelled = false;

    async function render() {
      const canvas = canvasRef.current;
      const pixels = originalPixels.current;
      const ssPixels = supersampledPixels.current;
      if (!canvas || !pixels) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // ── DPR-aware canvas sizing ───────────────────────────────────────────────
      // Set the canvas pixel buffer to match its CSS display size × devicePixelRatio.
      // This eliminates the browser's bilinear upscale of the canvas element, which
      // was the primary cause of perceived blurriness in photo-swatch areas.
      const rect = canvas.getBoundingClientRect();
      const dpr = (typeof window !== "undefined" && window.devicePixelRatio) || 1;
      const canvasW = rect.width > 0 ? Math.round(rect.width * dpr) : width;
      const canvasH = rect.height > 0 ? Math.round(rect.height * dpr) : height;
      // NOTE: do NOT resize the canvas buffer here. Resizing clears it, and the
      // worker (fast) path draws asynchronously — clearing now would leave the
      // canvas blank until the worker result lands, and blank *indefinitely* if a
      // rapid resize (a phone's address bar on scroll) supersedes that result.
      // The worker result handler resizes + blits atomically; the synchronous
      // paths below size the buffer right before they draw into it.

      const lookup = buildColorLookup(colorMap);
      const overrideLayer = overrideLayerRef.current;
      const hasOverrides = overrideLayer.size > 0;

      // Quick check for photo colors without building the full maps yet
      const hasPhotoColors =
        Object.values(colorMap).some((y) => y?.renderType === "photo" && y?.swatchImageUrl) ||
        photoUrlOverrideLayerRef.current.size > 0;

      // ── Fast path: off-main-thread render via the worker ────────────────────
      // Handles shader + flat (non-photo) renders. The worker holds this design's
      // supersampled pixels and the detail map; we post only the small lookup +
      // params and draw the result when it comes back (see the result handler
      // effect). Photo-swatch renders fall through to the synchronous path below.
      if (workerUsable.current && !workerBroken.current && !hasPhotoColors && ssPixels) {
        const ss = SUPERSAMPLE_FACTOR;
        const ssW = width * ss;
        const ssH = height * ss;
        const { tileScaleX, tileScaleY } = computeTileScales(ssW, ssH, designName ?? "", tileMultiplier);
        const reqId = ++_renderReqCounter;
        latestReqId.current = reqId;
        renderWorker.render({
          reqId,
          lookup,
          overrideLayer: hasOverrides ? overrideLayer : null,
          tileScaleX,
          tileScaleY,
          strength: textureEnabled ? textureStrength : 0,
        });
        return; // result is drawn by the worker result-handler effect
      }

      // Synchronous paths below draw straight to the visible canvas, so size the
      // buffer now. This clears it, but we repaint in the same tick — no blank.
      if (canvas.width !== canvasW) canvas.width = canvasW;
      if (canvas.height !== canvasH) canvas.height = canvasH;

      // ── Phase 1: flat recolor at native resolution ─────────────────────────
      const flatData = applyRecolor(
        pixels, width, height, lookup,
        hasOverrides ? overrideLayer : undefined,
      );

      // If no texture pass will run, the flat recolor IS the final result — paint it.
      const willRunPhase2 = (textureEnabled || hasPhotoColors) && !!ssPixels;
      if (!willRunPhase2) {
        const flatOffscreen = new OffscreenCanvas(width, height);
        flatOffscreen.getContext("2d")!.putImageData(flatData, 0, 0);
        ctx.drawImage(flatOffscreen, 0, 0, canvasW, canvasH);
        if (!cancelled && !renderCompleteFired.current) {
          renderCompleteFired.current = true;
          console.log("[Canvas] onRenderComplete (flat path)");
          onRenderComplete?.();
        }
        return;
      }

      if (cancelled) return;

      // ── Phase 2: textured render at supersampled resolution ─────────────────
      const ss = SUPERSAMPLE_FACTOR;
      const ssW = width * ss;
      const ssH = height * ss;

      await textureShader.load("422");
      if (cancelled) return;

      const { tileScaleX, tileScaleY } = computeTileScales(ssW, ssH, designName ?? "", tileMultiplier);

      // knotSizeMultiplier (tileMultiplier) excluded — it affects only the shader detail map.
      // Photo tile size = physical size × per-yarn calibrated scale (or global slider if uncalibrated).
      const { tileSizeX: basePhotoTileX, tileSizeY: basePhotoTileY } = computePhotoTileSizes(
        width, height, designName ?? "", 1.0
      );

      // ── Build photo lookup from color map — per-yarn calibrated tile sizes ──
      const photoLookup = new Map<number, PhotoSwatchEntry>();
      for (const [hex, yarn] of Object.entries(colorMap)) {
        if (yarn?.renderType === "photo" && yarn.swatchImageUrl) {
          const swatch = swatchCache.get(yarn.swatchImageUrl);
          if (swatch) {
            // Use in-session override (set by Save Scale), then yarn's stored swatchScale, then global slider
            const storedScale = yarnScaleOverrides?.get(yarn.id) ?? yarn.swatchScale;
            const effectiveScale = storedScale !== 1.0 ? storedScale : swatchScale;
            const { r, g, b } = hexToRgb(hex);
            photoLookup.set(rgbToInt(r, g, b), {
              ...swatch,
              tileSizeX: basePhotoTileX * effectiveScale * SUPERSAMPLE_FACTOR,
              tileSizeY: basePhotoTileY * effectiveScale * SUPERSAMPLE_FACTOR,
            });
          }
        }
      }

      // ── Build photo override layer — per-yarn calibrated tile sizes ─────────
      const photoSwatchLayer = new Map<number, PhotoSwatchEntry>();
      for (const [idx, url] of photoUrlOverrideLayerRef.current) {
        const swatch = swatchCache.get(url);
        if (swatch) {
          const yarn = photoUrlToYarnRef.current.get(url);
          const storedScale = yarn ? (yarnScaleOverrides?.get(yarn.id) ?? yarn.swatchScale) : 1.0;
          const effectiveScale = storedScale !== 1.0 ? storedScale : swatchScale;
          photoSwatchLayer.set(Number(idx), {
            ...swatch,
            tileSizeX: basePhotoTileX * effectiveScale * SUPERSAMPLE_FACTOR,
            tileSizeY: basePhotoTileY * effectiveScale * SUPERSAMPLE_FACTOR,
          });
        }
      }

      const hasPhotoInMaps = photoLookup.size > 0 || photoSwatchLayer.size > 0;
      // Allocate mask only when there are photo pixels to sharpen
      const photoMask = (hasPhotoInMaps && sharpenStrength > 0)
        ? new Uint8Array(ssW * ssH)
        : undefined;

      const texturedData = textureShader.applyRecolorAndTexture(
        ssPixels, ssW, ssH, lookup, tileScaleX, tileScaleY,
        textureEnabled ? textureStrength : 0, // strength=0 → flat shader colors in photo-only mode
        hasOverrides ? overrideLayer : undefined,
        width, // native width (nativeWidth param)
        photoLookup.size > 0 ? photoLookup : undefined,
        photoSwatchLayer.size > 0 ? photoSwatchLayer : undefined,
        photoMask,
      );
      if (cancelled) return;

      // ── Phase 2b: unsharp-mask sharpening on photo-swatch pixels ─────────────
      if (photoMask && sharpenStrength > 0) {
        applyUnsharpMask(texturedData.data, ssW, ssH, photoMask, sharpenStrength);
      }


      // Reuse OffscreenCanvas — allocate only when SS size changes
      if (!offscreenRef.current || offscreenRef.current.width !== ssW || offscreenRef.current.height !== ssH) {
        offscreenRef.current = new OffscreenCanvas(ssW, ssH);
      }
      const offCtx = offscreenRef.current.getContext("2d")!;
      offCtx.putImageData(texturedData, 0, 0);
      // Draw SS render to DPR canvas — browser scales from SS to DPR dimensions in one pass,
      // avoiding the previous double-scaling (SS→native→display) that blurred photo areas.
      ctx.drawImage(offscreenRef.current, 0, 0, canvasW, canvasH);

      if (!cancelled && !renderCompleteFired.current) {
        renderCompleteFired.current = true;
        console.log("[Canvas] onRenderComplete (textured path)");
        onRenderComplete?.();
      }
    }

    render();
    return () => { cancelled = true; };
  // pixelsVersion triggers this effect after image load; overrideVersion after region fills; swatchVersion after photo swatch loads.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colorMap, width, height, textureEnabled, designName, tileMultiplier, textureStrength, swatchScale, yarnScaleOverrides, sharpenStrength, pixelsVersion, overrideVersion, swatchVersion, displayVersion]);

  // ── Click/touch: pick color from pixel data (override-aware) ───────────────
  function pickColorAt(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    const pixels = originalPixels.current;
    if (!canvas || !pixels) return;

    // Map CSS coordinates → native design pixel coordinates.
    // Use design dimensions (not canvas.width) since the canvas buffer is now DPR-sized.
    const rect = canvas.getBoundingClientRect();
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX);
    const y = Math.floor((clientY - rect.top) * scaleY);

    if (x < 0 || y < 0 || x >= width || y >= height) return;

    const pixelIdx = y * width + x;
    const i = pixelIdx * 4;
    const a = pixels[i + 3];
    if (a === 0) return; // transparent pixel — ignore

    // Check override layer first: if this pixel was region-filled, use the
    // override color instead of the original palette color.
    const overrideRgb = overrideLayerRef.current.get(pixelIdx);
    let hex: string;
    if (overrideRgb !== undefined) {
      const or = (overrideRgb >> 16) & 0xFF;
      const og = (overrideRgb >> 8) & 0xFF;
      const ob = overrideRgb & 0xFF;
      hex = rgbToHex(or, og, ob);
    } else {
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2];
      hex = rgbToHex(r, g, b);
    }

    // Only pick colors that are in the design palette — ignore click misses
    if (paletteHexSet.current.has(hex)) {
      onColorPick(hex, clientX, clientY);
    }
  }

  // ── Region fill ──────────────────────────────────────────────────────────────

  /** Core flood-fill logic operating on native pixel coordinates. */
  function doRegionFillNative(x: number, y: number, yarn: YarnOption) {
    const pixels = originalPixels.current;
    if (!pixels) {
      console.warn("[Canvas] doRegionFillNative: originalPixels is null — fill skipped", { x, y, yarnCode: yarn.code });
      return;
    }

    if (x < 0 || y < 0 || x >= width || y >= height) return;

    // Derive packed RGB from the fill yarn's hex color
    const { r: fr, g: fg, b: fb } = hexToRgb(yarn.hex);
    const fillYarnRgb = rgbToInt(fr, fg, fb);

    // Capture the original palette hex at the start pixel
    const si = (y * width + x) * 4;
    if (pixels[si + 3] === 0) return; // transparent — ignore
    const originalHex = rgbToHex(pixels[si], pixels[si + 1], pixels[si + 2]);

    const indices = floodFill(pixels, x, y, width, height);
    if (indices.length === 0) return;

    const isPhotoFill = yarn.renderType === "photo" && !!yarn.swatchImageUrl;

    // Capture current state of affected pixels for undo
    const layer = overrideLayerRef.current;
    const photoLayer = photoUrlOverrideLayerRef.current;
    const previousColors = new Map<number, number>();
    const previousPhotoUrls = new Map<number, string>();
    for (const idx of indices) {
      const prev = layer.get(idx);
      if (prev !== undefined) previousColors.set(idx, prev);
      const prevPhoto = photoLayer.get(idx);
      if (prevPhoto !== undefined) previousPhotoUrls.set(idx, prevPhoto);
    }

    // Apply override
    for (const idx of indices) {
      layer.set(idx, fillYarnRgb);
      if (isPhotoFill) {
        photoLayer.set(idx, yarn.swatchImageUrl!);
      } else {
        // Shader fill clears any previous photo override for these pixels
        photoLayer.delete(idx);
      }
    }

    // Track URL → yarn so getActivePhotoYarns() can return full yarn objects
    if (isPhotoFill) {
      photoUrlToYarnRef.current.set(yarn.swatchImageUrl!, yarn);
    }

    // Push to undo stack (FIFO eviction at max size)
    const stack = regionUndoStackRef.current;
    stack.push({ pixelIndices: indices, previousColors, previousPhotoUrls, newColor: fillYarnRgb, originalHex, yarn, seedX: x, seedY: y });
    if (stack.length > MAX_REGION_UNDO) stack.shift();

    onRegionFillDelta?.({
      originalHex,
      pixelCount: indices.length,
      previousColors,
      newRgb: fillYarnRgb,
      yarn,
      seedX: x,
      seedY: y,
    });

    setOverrideVersion((v) => v + 1);
  }

  function doRegionFill(clientX: number, clientY: number) {
    const canvas = canvasRef.current;
    if (!canvas || !fillYarn) return;

    // Map CSS coordinates → native pixel coordinates
    const rect = canvas.getBoundingClientRect();
    const scaleX = width / rect.width;
    const scaleY = height / rect.height;
    const x = Math.floor((clientX - rect.left) * scaleX);
    const y = Math.floor((clientY - rect.top) * scaleY);

    doRegionFillNative(x, y, fillYarn);
  }

  function handleClick(e: React.MouseEvent<HTMLCanvasElement>) {
    // Handled by CanvasZone pointer overlay; this fires only when the canvas
    // itself receives a click (e.g. from a direct programmatic dispatch).
    if (mode === "region") {
      doRegionFill(e.clientX, e.clientY);
    } else {
      pickColorAt(e.clientX, e.clientY);
    }
  }

  function handleTouchEnd(e: React.TouchEvent<HTMLCanvasElement>) {
    const touch = e.changedTouches[0];
    if (!touch) return;
    if (mode === "region") {
      doRegionFill(touch.clientX, touch.clientY);
    } else {
      pickColorAt(touch.clientX, touch.clientY);
    }
  }

  // ── Region-select highlight ────────────────────────────────────────────────
  // Draws the selected region as a translucent tint plus a darker edge onto an
  // overlay canvas (native resolution, CSS-stretched to the display box so it
  // tracks the rug under CanvasZone's pan/zoom transform). Pure highlight — it
  // never changes the rug's colours; previewing a colour goes through
  // replayRegionFill instead.
  useEffect(() => {
    const oc = selectionCanvasRef.current;
    if (!oc) return;
    const octx = oc.getContext("2d");
    if (!octx) return;
    octx.clearRect(0, 0, width, height);
    const set = selectedRegionRef.current;
    if (!set || set.size === 0) return;

    const img = octx.createImageData(width, height);
    const d = img.data;
    // Outline only (no interior tint) — so when a colour is previewed on the
    // region, the colour shows cleanly with a crisp edge around it, matching the
    // Figma frames. A thick dark edge survives the downscale to the display size.
    const stamp = (ix: number, iy: number) => {
      if (ix < 0 || iy < 0 || ix >= width || iy >= height) return;
      const p = (iy * width + ix) * 4;
      d[p] = 48; d[p + 1] = 27; d[p + 2] = 31; d[p + 3] = 255;
    };
    for (const idx of set) {
      const x = idx % width;
      const y = (idx / width) | 0;
      const l = x > 0 && set.has(idx - 1);
      const r = x < width - 1 && set.has(idx + 1);
      const u = y > 0 && set.has(idx - width);
      const dn = y < height - 1 && set.has(idx + width);
      if (!(l && r && u && dn)) {
        // 3×3 stamp for a ~2px line that stays visible when scaled down.
        for (let ddy = -1; ddy <= 1; ddy++) {
          for (let ddx = -1; ddx <= 1; ddx++) stamp(x + ddx, y + ddy);
        }
      }
    }
    octx.putImageData(img, 0, 0);
  }, [selectionVersion, width, height]);

  return (
    // w-full h-full is load-bearing: the parent (CanvasZone's canvas wrapper) is
    // sized explicitly to the object-contain fit (fitW×fitH). Without an explicit
    // height here, the canvas's `h-full` resolves against this div's auto height,
    // which collapses to the canvas's own intrinsic (buffer) height — so a single
    // short transient buffer read on a slow load locks the canvas into a shrunk,
    // self-reinforcing size. Filling the parent pins the display box to the fit.
    <div className="relative w-full h-full">
      <canvas
        ref={canvasRef}
        onClick={handleClick}
        onTouchEnd={handleTouchEnd}
        className="w-full h-full rounded-xl border border-stone-200 cursor-crosshair touch-none"
        aria-label="Rug design — click a color region to select it"
      />
      <canvas
        ref={selectionCanvasRef}
        width={width}
        height={height}
        aria-hidden
        className="pointer-events-none absolute inset-0 w-full h-full rounded-xl"
      />
    </div>
  );
});

export default RecolorCanvas;
