"use client";

import { useReducer, useState, useRef, useCallback, useEffect } from "react";
import { isLimitedTier } from "@/types";
import type { RecolorCanvasHandle } from "./MobileRecolorCanvas";
import { type RegionFillDelta, type RegionUndoDelta } from "./MobileRecolorCanvas";
import CanvasZone from "./MobileCanvas";
import type { CropRect } from "../CropOverlay";
import CompactPalette from "../CompactPalette";
import InlineYarnPicker from "../InlineYarnPicker";
import AutoColorwayPanel from "../AutoColorwayPanel";
import ColorPopover from "../ColorPopover";
import MobileStudio from "./MobileStudio";
import SubmissionForm from "../SubmissionForm";
import SaveModal from "../SaveModal";
import type { DesignDetail, PaletteEntry, TierInfo, YarnOption } from "@/types";
import { useAiDesignBridge } from "@/hooks/useAiDesignBridge";
import { SizePanel, type SizeChoice, type Finish, priceFor } from "../workspace/SizePanel";
import BottomSheet from "./BottomSheet";
import { cartCall, cartAvailable, type Cart } from "@/lib/cart-bridge";
import type { WooProduct } from "@/lib/woo-product";

// ─── Operations JSON types ────────────────────────────────────────────────────

export type RegionFillOperation = {
  seedX: number;
  seedY: number;
  originalColor: string;
  newHex: string;
  newYarnCode: string;
  newYarnId: string;
  // Added for correct library+photo restoration (backward-compatible: may be absent in old saves)
  material?: string;
  renderType?: "shader" | "photo";
  swatchImageUrl?: string | null;
};

export type ColorwayOperations = {
  globalMap: Record<string, {
    hex: string;
    yarnCode: string;
    yarnId: string;
    // Added for correct library restoration (backward-compatible: may be absent in old saves)
    material?: string;
    renderType?: "shader" | "photo";
    swatchImageUrl?: string | null;
  }>;
  regionFills: RegionFillOperation[];
};

// ─── Preset types ────────────────────────────────────────────────────────────

export type ResolvedPreset = {
  colorMap: Record<string, YarnOption>;
  totalPairs: number;
  appliedCount: number;
  failedCount: number;
  failures?: { originalCode: string; replacementCode: string; reason: string }[];
};

// ─── Recolor state + reducer ──────────────────────────────────────────────────

type ColorMap = Record<string, YarnOption | null>;

type RecolorState = {
  current: ColorMap;
  past: ColorMap[];    // previous states, most recent last — for undo
  future: ColorMap[];  // states after current, most recent first — for redo
};

type RecolorAction =
  | { type: "ASSIGN"; hex: string; yarn: YarnOption }
  | { type: "REVERT"; hex: string; yarn: YarnOption | null } // yarn=null → remove assignment
  | { type: "SET_ALL"; map: ColorMap } // replace the whole map in one step (one undo entry)
  | { type: "UNDO" }
  | { type: "REDO" }
  | { type: "RESET" };

function recolorReducer(state: RecolorState, action: RecolorAction): RecolorState {
  switch (action.type) {
    case "ASSIGN":
      return {
        current: { ...state.current, [action.hex]: action.yarn },
        past: [...state.past.slice(-49), state.current],
        future: [],
      };
    case "UNDO":
      if (!state.past.length) return state;
      return {
        current: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [state.current, ...state.future],
      };
    case "REDO":
      if (!state.future.length) return state;
      return {
        current: state.future[0],
        past: [...state.past, state.current],
        future: state.future.slice(1),
      };
    case "REVERT": {
      const next = { ...state.current };
      if (action.yarn !== null) {
        next[action.hex] = action.yarn;
      } else {
        delete next[action.hex];
      }
      return {
        current: next,
        past: [...state.past.slice(-49), state.current],
        future: [],
      };
    }
    case "SET_ALL":
      return {
        current: action.map,
        past: [...state.past.slice(-49), state.current],
        future: [],
      };
    case "RESET":
      if (!Object.keys(state.current).length) return state;
      return {
        current: {},
        past: [...state.past.slice(-49), state.current],
        future: [],
      };
  }
}

const initialRecolorState: RecolorState = { current: {}, past: [], future: [] };

// ─── Component ────────────────────────────────────────────────────────────────

type Props = {
  design: DesignDetail;
  yarns: YarnOption[];
  /** Pre-matched yarns from the rendered-color lookup; pre-populates the color map on load. */
  initialColorMap?: Record<string, YarnOption>;
  /**
   * Previously saved colorway for this user+design, restored from SavedColorway.
   * When provided it is used as the initial recolor state (takes precedence over
   * initialColorMap) and a brief "Restored your saved colorway" toast is shown.
   */
  savedColorMap?: Record<string, YarnOption>;
  /**
   * Full operations from a specific saved colorway (globalMap + regionFills).
   * When provided, region fills are replayed onto the canvas after it first renders.
   */
  savedOperations?: ColorwayOperations;
  /** Resolved preset from ?preset= URL parameter — applies yarn swaps on load. */
  initialPreset?: ResolvedPreset;
  /** True when this design was uploaded by a user (not seeded from catalog). */
  isUserUpload: boolean;
  tierInfo: TierInfo;
  /** Display name for the yarn library — derived from the tenant's displayName/name. */
  yarnLibraryName: string;
  initialLibrary?: string;
  /** Brand logo URL for PDF order sheets. */
  brandLogoUrl?: string;
  /** Full URL to the product page on the brand's website, if available. */
  viewProductUrl?: string;
  /** Signed-in user's display name or email, for the PDF order sheet. */
  customerName?: string;
  /** Resolved website product (price + sizes) for the design, when its SKU maps. */
  product?: WooProduct | null;
};

// State for the floating popover shown on canvas click (before the full picker opens)
type CanvasPickState = {
  hex: string;
  clientX: number;
  clientY: number;
} | null;

export default function MobileWorkspace({
  design,
  yarns,
  initialColorMap,
  savedColorMap,
  savedOperations,
  initialPreset,
  isUserUpload,
  tierInfo,
  yarnLibraryName,
  initialLibrary,
  brandLogoUrl,
  viewProductUrl,
  customerName,
  product,
}: Props) {

  // Priority: saved colorway > preset > initial color map (from rendered-color lookup)
  const startingColorMap = savedColorMap
    ?? (initialPreset ? { ...initialColorMap, ...initialPreset.colorMap } : null)
    ?? initialColorMap
    ?? {};

  const [recolor, dispatch] = useReducer(
    recolorReducer,
    startingColorMap,
    (initial): RecolorState => ({ current: initial as ColorMap, past: [], future: [] })
  );
  // Set when YarnPicker should be open (from palette row click OR popover "choose yarn")
  const [selectedHex, setSelectedHex] = useState<string | null>(null);
  // Set when the floating popover should be shown (canvas click, before picker opens)
  const [canvasPick, setCanvasPick] = useState<CanvasPickState>(null);
  const [showSubmissionForm, setShowSubmissionForm] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [textureEnabled, setTextureEnabled] = useState(true);
  // Toast: shown briefly when a saved colorway was restored on page load
  const [showRestoredToast, setShowRestoredToast] = useState(false);
  // Toast: shown briefly after a successful save
  const [showSavedToast, setShowSavedToast] = useState(false);
  // Toast: shown when a ?preset= URL was applied (warning style if partial failures)
  const [presetToast, setPresetToast] = useState<string | null>(null);
  // True once the canvas has rendered for the first time — gates region-fill replay
  const [canvasReady, setCanvasReady] = useState(false);
  // True while a saved colorway with region fills is being restored — keeps canvas covered
  // until all fills have been applied so the user never sees the intermediate state.
  const [colorwayLoading, setColorwayLoading] = useState(
    !!(savedOperations?.regionFills.length)
  );
  const canvasRef = useRef<RecolorCanvasHandle | null>(null);

  // ── Recolor mode ─────────────────────────────────────────────────────────────
  // "global"  — existing behavior: yarn assignment replaces a color everywhere.
  // "region"  — flood-fill paint bucket: yarn pick sets the fill color,
  //             canvas click paints the connected region only.
  const [recolorMode, setRecolorMode] = useState<"global" | "region">("global");
  // Yarn selected as the active region-fill color (region mode only)
  const [selectedFillYarn, setSelectedFillYarn] = useState<YarnOption | null>(null);

  // ── Auto colorway panel ─────────────────────────────────────────────────────
  const [showAutoColorways, setShowAutoColorways] = useState(false);

  // ── Crop tool ────────────────────────────────────────────────────────────────
  const [isCropping, setIsCropping] = useState(false);
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [uploadCroppedBusy, setUploadCroppedBusy] = useState(false);

  // ── AI design bridge (registers design + handles AI actions) ─────────────────
  useAiDesignBridge(design.id, {
    onRecolorPreview: (presetUrl) => {
      // Navigate to the AI-proposed preset URL to render the recolor
      window.location.href = presetUrl;
    },
    onNavigateDesign: (navDesignId) => {
      window.location.href = `/designs/${navDesignId}`;
    },
    onColorwaySaved: () => {
      // Reload to show the newly saved colorway
      window.location.reload();
    },
  });

  // Palette sorted by coverage — used to derive 1-based rank for the popover
  const sortedPalette = [...design.palette].sort((a, b) => b.percentage - a.percentage);

  // ── Region-fill palette sync ─────────────────────────────────────────────────
  // Running counts that let us rebuild the effective palette incrementally
  // without scanning all pixels.  Updated by delta callbacks from RecolorCanvas.
  //
  //   overrideOriginalCount: originalHex → # of those pixels currently overridden
  //   overrideDisplayCount:  packedRgb   → net # of pixels currently showing that color via override
  //   overrideYarnByRgb:     packedRgb   → YarnOption used (for code display)
  const overrideOriginalCountRef = useRef<Map<string, number>>(new Map());
  const overrideDisplayCountRef  = useRef<Map<number, number>>(new Map());
  const overrideYarnByRgbRef     = useRef<Map<number, YarnOption>>(new Map());

  // ── Region-fill history for operations JSON ──────────────────────────────────
  // Ordered list of region fill operations applied so far.  Mirrors the undo stack
  // in RecolorCanvas (push on fill, pop on undo, clear on reset).
  const regionFillHistoryRef = useRef<RegionFillOperation[]>([]);

  // The palette list shown in CompactPalette — rebuilt after every region fill delta
  const [effectivePalette, setEffectivePalette] = useState(design.palette);

  const totalPixels = design.palette.reduce((s, e) => s + e.pixelCount, 0);

  /** Look up the yarn used for a region-fill color by its hex. */
  function lookupRegionYarn(hex: string): YarnOption | null {
    const { r, g, b } = hexToRgbLocal(hex);
    const packed = (r << 16) | (g << 8) | b;
    return overrideYarnByRgbRef.current.get(packed) ?? null;
  }

  /** Convert a packed 24-bit RGB int to "#rrggbb". */
  function packedToHex(packed: number): string {
    const r = (packed >> 16) & 0xFF;
    const g = (packed >> 8)  & 0xFF;
    const b =  packed        & 0xFF;
    return "#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("");
  }

  /** Rebuild effectivePalette from current recolor.current + override refs. */
  function rebuildEffectivePalette() {
    const overrideOriginalCount = overrideOriginalCountRef.current;
    const overrideDisplayCount  = overrideDisplayCountRef.current;
    const overrideYarnByRgb     = overrideYarnByRgbRef.current;

    const entries: PaletteEntry[] = [];

    // 1. Original palette entries — adjusted for region overrides
    for (const entry of design.palette) {
      const overridden = overrideOriginalCount.get(entry.hex) ?? 0;
      const visible = Math.max(0, entry.pixelCount - overridden);
      if (visible === 0) continue;
      entries.push({
        ...entry,
        pixelCount: visible,
        percentage: totalPixels > 0 ? (visible / totalPixels) * 100 : 0,
      });
    }

    // 2. Region-fill-only colors (not present in original design palette)
    const originalHexSet = new Set(design.palette.map((e) => e.hex));
    for (const [packedRgb, count] of overrideDisplayCount) {
      if (count <= 0) continue;
      const displayHex = packedToHex(packedRgb);
      if (originalHexSet.has(displayHex)) continue; // merged into original entry via adjusted count
      const yarn = overrideYarnByRgb.get(packedRgb);
      entries.push({
        index: -1,
        hex: displayHex,
        pixelCount: count,
        percentage: totalPixels > 0 ? (count / totalPixels) * 100 : 0,
        matchedYarnCode: yarn?.code,
      });
    }

    entries.sort((a, b) => b.percentage - a.percentage);
    setEffectivePalette(entries);
  }

  /** Handle a region fill delta: update running counts and rebuild palette. */
  const handleRegionFillDelta = useCallback((delta: RegionFillDelta) => {
    const overrideOriginalCount = overrideOriginalCountRef.current;
    const overrideDisplayCount  = overrideDisplayCountRef.current;
    const overrideYarnByRgbMap  = overrideYarnByRgbRef.current;

    // Pixels newly taken from the original (not previously overridden)
    const newlyOverridden = delta.pixelCount - delta.previousColors.size;
    overrideOriginalCount.set(
      delta.originalHex,
      (overrideOriginalCount.get(delta.originalHex) ?? 0) + newlyOverridden
    );

    // Previous overrides being replaced: subtract their old display contribution
    for (const prevRgb of delta.previousColors.values()) {
      overrideDisplayCount.set(prevRgb, (overrideDisplayCount.get(prevRgb) ?? 0) - 1);
    }

    // All affected pixels now display newRgb
    overrideDisplayCount.set(delta.newRgb, (overrideDisplayCount.get(delta.newRgb) ?? 0) + delta.pixelCount);
    overrideYarnByRgbMap.set(delta.newRgb, delta.yarn);

    // Ensure the new color's hex is in the canvas click-pick set so clicking
    // on region-filled pixels is recognized (not silently ignored).
    const newHex = packedToHex(delta.newRgb);
    canvasRef.current?.addToPaletteHexSet(newHex);

    // Track operation for operations JSON
    regionFillHistoryRef.current.push({
      seedX: delta.seedX,
      seedY: delta.seedY,
      originalColor: delta.originalHex,
      newHex: delta.yarn.hex,
      newYarnCode: delta.yarn.code,
      newYarnId: delta.yarn.id,
      material: delta.yarn.library ?? undefined,
      renderType: delta.yarn.renderType,
      swatchImageUrl: delta.yarn.swatchImageUrl,
    });

    rebuildEffectivePalette();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Handle a region fill undo delta: reverse the running counts and rebuild. */
  const handleRegionUndoDelta = useCallback((delta: RegionUndoDelta) => {
    const overrideOriginalCount = overrideOriginalCountRef.current;
    const overrideDisplayCount  = overrideDisplayCountRef.current;

    // Remove the undone color's contribution
    overrideDisplayCount.set(delta.removedRgb, (overrideDisplayCount.get(delta.removedRgb) ?? 0) - delta.pixelCount);

    // Pixels restored to original (those not in previousColors)
    const restoredToOriginal = delta.pixelCount - delta.previousColors.size;
    overrideOriginalCount.set(
      delta.originalHex,
      Math.max(0, (overrideOriginalCount.get(delta.originalHex) ?? 0) - restoredToOriginal)
    );

    // Pixels restored to their previous override color
    for (const prevRgb of delta.previousColors.values()) {
      overrideDisplayCount.set(prevRgb, (overrideDisplayCount.get(prevRgb) ?? 0) + 1);
    }

    // Pop the last operation from history
    regionFillHistoryRef.current.pop();

    rebuildEffectivePalette();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Clear all override tracking and reset effective palette to design.palette. */
  const handleRegionClear = useCallback(() => {
    overrideOriginalCountRef.current.clear();
    overrideDisplayCountRef.current.clear();
    overrideYarnByRgbRef.current.clear();
    regionFillHistoryRef.current = [];
    setEffectivePalette(design.palette);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [design.palette]);

  // ── Keyboard shortcuts ───────────────────────────────────────────────────────
  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      const mod = e.ctrlKey || e.metaKey;
      if (!mod) return;
      if (e.key === "z" && !e.shiftKey) {
        e.preventDefault();
        // Try region-fill undo first; fall back to global colorMap undo if the
        // region stack is empty (most-recently-applied operation undoes first).
        if (!canvasRef.current?.undoRegionFill()) {
          dispatch({ type: "UNDO" });
        }
      }
      if (e.key === "y" || (e.key === "z" && e.shiftKey)) {
        e.preventDefault();
        dispatch({ type: "REDO" });
      }
    }
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, []);

  // ── Restored-colorway toast ──────────────────────────────────────────────────
  // Shown once on mount if a previously saved colorway was found and applied.
  const hasSavedState = !!(
    (savedColorMap && Object.keys(savedColorMap).length > 0) ||
    (savedOperations && (
      Object.keys(savedOperations.globalMap).length > 0 ||
      savedOperations.regionFills.length > 0
    ))
  );
  useEffect(() => {
    if (!hasSavedState) return;
    setShowRestoredToast(true);
    const t = setTimeout(() => setShowRestoredToast(false), 3500);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally only on mount

  // ── Preset toast ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!initialPreset) return;
    let msg: string;
    if (initialPreset.appliedCount === 0) {
      msg = "Colors couldn\u2019t be applied \u2014 the design is shown in its original colors";
    } else if (initialPreset.failedCount > 0) {
      msg = `${initialPreset.failedCount} of ${initialPreset.totalPairs} colors couldn\u2019t be applied \u2014 tap the highlighted regions to pick replacements`;
    } else {
      msg = `Preset applied \u2014 ${initialPreset.appliedCount} color${initialPreset.appliedCount !== 1 ? "s" : ""} swapped`;
    }
    setPresetToast(msg);
    const t = setTimeout(() => setPresetToast(null), 6000);
    return () => clearTimeout(t);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // intentionally only on mount

  // ── Replay saved region fills after canvas first renders ─────────────────────
  // Region fills need the pixel data to be loaded before they can be applied.
  // We wait for `canvasReady` (set by the onRenderComplete callback) then replay.
  // colorwayLoading keeps the canvas covered until this effect completes.
  useEffect(() => {
    console.log("[DesignViewer] canvasReady effect:", { canvasReady, hasOps: !!savedOperations, fillCount: savedOperations?.regionFills.length ?? 0, colorwayLoading });
    if (!canvasReady) return;
    if (savedOperations?.regionFills.length) {
      const yarnById = new Map(yarns.map((y) => [y.id, y]));
      for (const fill of savedOperations.regionFills) {
        const yarn = yarnById.get(fill.newYarnId);
        console.log("[DesignViewer] replaying fill:", { seedX: fill.seedX, seedY: fill.seedY, yarnId: fill.newYarnId, resolved: !!yarn });
        if (yarn) canvasRef.current?.replayRegionFill(fill.seedX, fill.seedY, yarn);
      }
    }
    // Reveal the canvas only after all fills are applied
    setColorwayLoading(false);
    console.log("[DesignViewer] colorwayLoading → false");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canvasReady]); // only fires once when canvas becomes ready


  // ── Build current operations JSON ─────────────────────────────────────────────
  const buildOperations = useCallback((): ColorwayOperations => {
    const globalMap: ColorwayOperations["globalMap"] = {};
    for (const [hex, yarn] of Object.entries(recolor.current)) {
      if (!yarn) continue;
      globalMap[hex] = {
        hex: yarn.hex,
        yarnCode: yarn.code,
        yarnId: yarn.id,
        material: yarn.library ?? undefined,
        renderType: yarn.renderType,
        swatchImageUrl: yarn.swatchImageUrl,
      };
    }
    return { globalMap, regionFills: [...regionFillHistoryRef.current] };
  }, [recolor]);

  // ── Order flow (essential path): Size & finish → Add to Cart ──────────────────
  const [showSizeSheet, setShowSizeSheet] = useState(false);
  const [sizeChoice, setSizeChoice] = useState<SizeChoice>({ kind: "standard", index: 0 });
  const [finish, setFinish] = useState<Finish>({ edge: "with fringe", edgeNote: "", antiSkid: false });
  const [placing, setPlacing] = useState(false);
  const [orderNote, setOrderNote] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart | null>(null);
  const [addedLine, setAddedLine] = useState<string | null>(null); // non-null → show the added-to-cart confirm
  const bridgeRef = useRef<boolean | null>(null);

  const goTop = (url: string) => {
    try { (window.top ?? window).location.assign(url); } catch { window.location.assign(url); }
  };

  const createShareLink = useCallback(async (): Promise<string> => {
    const res = await fetch("/api/colorways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        designId: design.id,
        name: `${design.name} · shared`,
        operations: buildOperations(),
        folderId: null,
        snapshotDataUrl: canvasRef.current?.getSnapshot(1200, "jpeg", 0.85) ?? null,
      }),
    });
    if (res.status === 401) throw new Error("Sign in to save your colours");
    const d = (await res.json().catch(() => ({}))) as { colorway?: { id: string }; id?: string; error?: string };
    const id = d.colorway?.id ?? d.id;
    if (!res.ok || !id) throw new Error(d.error ?? "Couldn't create a link");
    return `${location.origin}/designs/${design.id}?colorway=${id}&v=3`;
  }, [design.id, design.name, buildOperations]);

  // Proceed to Buy: priced design → Size & finish sheet; unpriced → request a quote.
  const handleProceed = useCallback(() => {
    setOrderNote(null);
    if (!product) { setShowSubmissionForm(true); return; }
    setShowSizeSheet(true);
  }, [product]);

  const handleAddToCart = useCallback(async () => {
    if (!product) { setShowSubmissionForm(true); return; }
    setOrderNote(null);
    if (!customerName) { setOrderNote("Sign in to add to cart — your colours are kept with it."); return; }
    setPlacing(true);
    try {
      const link = await createShareLink();
      const size = sizeChoice.kind === "standard" ? product.sizes[Math.min(sizeChoice.index, product.sizes.length - 1)] : null;
      const colourwayName = `${design.name} · Custom`;

      if (bridgeRef.current == null) bridgeRef.current = await cartAvailable();
      if (bridgeRef.current) {
        // Add to the website's cart in place through the embed bridge.
        const payload: Record<string, unknown> = {
          product_id: product.productId,
          quantity: 1,
          cb_edge: finish.edge,
          cb_colourway: link,
          cb_colourway_name: colourwayName,
        };
        if (sizeChoice.kind === "custom") { payload.cb_custom_w = sizeChoice.w; payload.cb_custom_l = sizeChoice.l; payload.variation_id = product.sizes[0]?.variationId; }
        else if (size?.variationId) payload.variation_id = size.variationId;
        if (finish.edge === "custom edge" && finish.edgeNote.trim()) payload.cb_edge_note = finish.edgeNote.trim();
        if (finish.antiSkid) payload.cb_addon = "antiskid";
        const c = await cartCall("add", payload);
        setCart(c);
        const last = c.items[c.items.length - 1];
        setShowSizeSheet(false);
        setAddedLine(last ? `${(last.colourway_name?.split(" · ")[0]) || last.name}, ${last.size}` : design.name);
        return;
      }

      // Not embedded (studio opened standalone) → hand over to the product page,
      // where size, finish and colourway are preselected/remembered.
      const params = new URLSearchParams({ cb_colourway: link, cb_colourway_name: colourwayName });
      if (sizeChoice.kind === "custom") { params.set("cb_custom_w", String(sizeChoice.w)); params.set("cb_custom_l", String(sizeChoice.l)); }
      else if (size?.label && size.label !== "Standard") params.set("attribute_size", size.label);
      params.set("cb_edge", finish.edge);
      if (finish.edge === "custom edge" && finish.edgeNote.trim()) params.set("cb_edge_note", finish.edgeNote.trim());
      if (finish.antiSkid) params.set("cb_addon", "antiskid");
      goTop(`${product.permalink}${product.permalink.includes("?") ? "&" : "?"}${params.toString()}`);
    } catch (e) {
      setOrderNote(e instanceof Error ? e.message : "Couldn't start the order");
    } finally {
      setPlacing(false);
    }
  }, [product, customerName, createShareLink, sizeChoice, finish, design.name]);

  // ── Load a saved colorway ─────────────────────────────────────────────────────
  // Apply globalMap to recolor state and replay region fills on the canvas.
  const loadColorway = useCallback(async (ops: ColorwayOperations, yarns: YarnOption[]) => {
    const yarnById = new Map(yarns.map((y) => [y.id, y]));
    const yarnByMaterialCode = new Map(
      yarns.map((y) => [`${y.library ?? ""}:${y.code}`, y])
    );

    /** Resolve yarn preferring material+code for disambiguation. */
    function resolve(entry: { yarnId: string; yarnCode?: string; material?: string }): YarnOption | undefined {
      if (entry.material && entry.yarnCode) {
        const byMC = yarnByMaterialCode.get(`${entry.material}:${entry.yarnCode}`);
        if (byMC) return byMC;
      }
      return yarnById.get(entry.yarnId);
    }

    // Apply global map
    const newColorMap: Record<string, YarnOption | null> = {};
    for (const [hex, entry] of Object.entries(ops.globalMap)) {
      const yarn = resolve(entry);
      if (yarn) newColorMap[hex] = yarn;
    }
    // Reset to the loaded global map via RESET then individual ASSIGNs
    dispatch({ type: "RESET" });
    for (const [hex, yarn] of Object.entries(newColorMap)) {
      if (yarn) dispatch({ type: "ASSIGN", hex, yarn });
    }

    // Clear existing region fills then replay
    canvasRef.current?.clearRegionFills();
    for (const fill of ops.regionFills) {
      const yarn = resolve({ yarnId: fill.newYarnId, yarnCode: fill.newYarnCode, material: fill.material });
      if (!yarn) continue;
      canvasRef.current?.replayRegionFill(fill.seedX, fill.seedY, yarn);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Save handler (called from SaveModal) ──────────────────────────────────────
  // Captures snapshot from the CURRENT recolored canvas, POSTs to the API.
  // On success: closes the modal and shows a brief "Saved" toast.
  // Does NOT reset recolor state or navigate — the user continues editing.
  const handleSaveSubmit = useCallback(async (name: string, folderId: string | null) => {
    // If crop is active, capture cropped snapshot; otherwise full canvas
    const snapshot = (isCropping && cropRect)
      ? canvasRef.current?.getCroppedSnapshot(cropRect) ?? null
      : canvasRef.current?.getSnapshot() ?? null;

    const operations = buildOperations();
    // Include crop bounds in operations if cropping
    const body: Record<string, unknown> = {
      designId: design.id,
      name,
      operations: isCropping && cropRect
        ? { ...operations, cropRect }
        : operations,
      folderId,
      snapshotDataUrl: snapshot,
    };

    const res = await fetch("/api/colorways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { error?: string }).error ?? "Save failed");
    }
    // Show success toast — modal will close itself after this resolves
    setShowSavedToast(true);
    setTimeout(() => setShowSavedToast(false), 2500);
    // Exit crop mode after successful save
    if (isCropping) {
      setIsCropping(false);
      setCropRect(null);
    }
  }, [design.id, buildOperations, isCropping, cropRect]);

  // ── Update Catalog (admin only) ──────────────────────────────────────────────
  const [updateCatalogBusy, setUpdateCatalogBusy] = useState(false);
  const [showUpdateCatalogConfirm, setShowUpdateCatalogConfirm] = useState(false);

  const handleUpdateCatalog = useCallback(async () => {
    setShowUpdateCatalogConfirm(false);
    setUpdateCatalogBusy(true);
    try {
      // Build updated palette: merge original palette with current color assignments
      const updatedPalette = effectivePalette.map((entry) => {
        const assignedYarn = recolor.current[entry.hex];
        if (!assignedYarn) return entry;
        return {
          ...entry,
          hex: assignedYarn.hex,
          matchedYarnCode: assignedYarn.code,
        };
      });

      // Capture the current canvas as the new thumbnail
      const snapshot = canvasRef.current?.getSnapshot(1200, "png") ?? null;
      if (!snapshot) throw new Error("Failed to capture canvas snapshot");

      const res = await fetch(`/api/admin/designs/${design.id}/update-catalog`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          palette: updatedPalette,
          snapshotDataUrl: snapshot,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Update failed");
      }

      // Refresh the page to show updated defaults and clear any colorway param
      const url = new URL(window.location.href);
      url.searchParams.delete("colorway");
      window.location.href = url.toString();
    } catch (err) {
      console.error("[UpdateCatalog] Failed:", err);
      alert(`Failed to update catalog: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setUpdateCatalogBusy(false);
    }
  }, [design.id, effectivePalette, recolor, canvasRef]);

  // ── Crop → Save as colorway ─────────────────────────────────────────────────
  const handleSaveCroppedColorway = useCallback(() => {
    if (!cropRect) return;
    // Store the crop rect so the save modal flow captures the cropped snapshot
    setShowSaveModal(true);
  }, [cropRect]);

  // ── Crop → Upload to catalog (admin only) ──────────────────────────────────
  const [showCropUploadDialog, setShowCropUploadDialog] = useState(false);
  const [cropUploadName, setCropUploadName] = useState("");

  const handleUploadCroppedCatalog = useCallback(() => {
    if (!cropRect) return;
    setCropUploadName(`${design.name}_cropped`);
    setShowCropUploadDialog(true);
  }, [cropRect, design.name]);

  const handleCropUploadConfirm = useCallback(async () => {
    if (!cropRect) return;
    setShowCropUploadDialog(false);
    setUploadCroppedBusy(true);
    try {
      const res = await fetch("/api/admin/designs/crop", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceDesignId: design.id,
          cropRect,
          name: cropUploadName || `${design.name}_cropped`,
          collectionId: design.collection?.id ?? null,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error ?? "Upload failed");
      }
      const data = await res.json() as { design: { id: string } };
      // Exit crop mode and notify
      setIsCropping(false);
      setCropRect(null);
      alert(`Cropped design created successfully! ID: ${data.design.id}`);
    } catch (err) {
      console.error("[CropUpload] Failed:", err);
      alert(`Failed to upload cropped design: ${err instanceof Error ? err.message : "Unknown error"}`);
    } finally {
      setUploadCroppedBusy(false);
    }
  }, [design.id, design.name, design.collection?.id, cropRect, cropUploadName]);

  // ── Order sheet download (client-side PDF) ──────────────────────────────────
  const [orderSheetBusy, setOrderSheetBusy] = useState(false);
  const [additionalInstructions, setAdditionalInstructions] = useState("");

  const handleDownloadOrderSheet = useCallback(async () => {
    setOrderSheetBusy(true);
    await new Promise((r) => setTimeout(r, 50));

    try {
      const { default: jsPDF } = await import("jspdf");

      const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
      const pw = doc.internal.pageSize.getWidth();   // 210
      const ph = doc.internal.pageSize.getHeight();   // 297

      // ── Layout constants ──
      const sidebarW = 55;
      const rightW = 52;
      const rightX = pw - rightW - 5; // ~153mm
      const pad = 7;

      // ── Parse real dimensions from design name ──
      const sizeStr = parseRugSize(design.name, design.width, design.height);

      // ── Left sidebar background ──
      doc.setFillColor(237, 233, 228); // warm stone
      doc.rect(0, 0, sidebarW, ph, "F");

      // ── Left sidebar content ──
      let sy = pad + 5;

      // Design name
      doc.setFontSize(13);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(28, 25, 23);
      const nameLines = doc.splitTextToSize(design.name, sidebarW - pad * 2);
      doc.text(nameLines, pad, sy);
      sy += nameLines.length * 5.5 + 8;

      // SIZE — real rug dimensions
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(120, 113, 108);
      doc.text("SIZE", pad, sy);
      sy += 4;
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(28, 25, 23);
      const sizeLines = doc.splitTextToSize(sizeStr, sidebarW - pad * 2);
      doc.text(sizeLines, pad, sy);
      sy += sizeLines.length * 4.5 + 10;

      // CUSTOMER NAME
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(120, 113, 108);
      doc.text("CUSTOMER NAME", pad, sy);
      sy += 4;
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(28, 25, 23);
      const custName = customerName || "\u2014";
      const custLines = doc.splitTextToSize(custName, sidebarW - pad * 2);
      doc.text(custLines, pad, sy);
      sy += custLines.length * 5 + 10;

      // ADDITIONAL INSTRUCTIONS
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(120, 113, 108);
      doc.text("ADDITIONAL INSTRUCTIONS", pad, sy);
      sy += 5;
      if (additionalInstructions.trim()) {
        doc.setFontSize(8);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(28, 25, 23);
        const instrLines = doc.splitTextToSize(additionalInstructions.trim(), sidebarW - pad * 2);
        doc.text(instrLines, pad, sy);
        sy += instrLines.length * 3.5 + 8;
      } else {
        doc.setDrawColor(200, 200, 200);
        doc.setLineWidth(0.2);
        for (let i = 0; i < 5; i++) {
          const lineY = sy + i * 6;
          doc.line(pad, lineY, sidebarW - pad, lineY);
        }
        sy += 35;
      }

      // ORDER DATE
      doc.setFontSize(7);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(120, 113, 108);
      doc.text("ORDER DATE", pad, sy);
      sy += 4;
      doc.setFontSize(10);
      doc.setFont("helvetica", "normal");
      doc.setTextColor(28, 25, 23);
      const dateStr = new Date().toLocaleDateString("en-US", {
        year: "numeric", month: "long", day: "numeric",
      });
      doc.text(dateStr, pad, sy);

      // Disclaimer at bottom of sidebar
      doc.setFontSize(5.5);
      doc.setFont("helvetica", "italic");
      doc.setTextColor(168, 162, 158);
      const disclaimerText = "Please note that the colors on display or print may vary than the actual rug color due to viewing conditions.";
      const disclaimerLines = doc.splitTextToSize(disclaimerText, sidebarW - pad * 2);
      doc.text(disclaimerLines, pad, ph - 8 - disclaimerLines.length * 2.5);

      // ── Center: LARGE rug image — visual centerpiece filling the page ──
      const jpegSnapshot = canvasRef.current?.getSnapshot(2400, "jpeg", 0.8) ?? null;
      if (jpegSnapshot) {
        const centerX = sidebarW;
        const centerW = rightX - sidebarW; // center column width
        const imgAspect = design.width / design.height;
        const maxImgW = centerW - 2;  // 1mm padding each side — maximize width
        const maxImgH = ph - 10;      // 5mm top/bottom margin — fill nearly full page height
        let imgW = maxImgW;
        let imgH = imgW / imgAspect;
        if (imgH > maxImgH) {
          imgH = maxImgH;
          imgW = imgH * imgAspect;
        }
        const imgX = centerX + (centerW - imgW) / 2;
        const imgY = (ph - imgH) / 2; // vertically centered
        doc.addImage(jpegSnapshot, "JPEG", imgX, imgY, imgW, imgH);
      }

      // ── Right column: numbered yarn legend ──
      let ry = pad + 5;

      doc.setFontSize(8);
      doc.setFont("helvetica", "bold");
      doc.setTextColor(28, 25, 23);
      doc.text("YARN LEGEND", rightX, ry);
      ry += 6;

      doc.setDrawColor(214, 211, 209);
      doc.setLineWidth(0.3);
      doc.line(rightX, ry, rightX + rightW, ry);
      ry += 4;

      const rows = effectivePalette
        .filter((e) => e.percentage >= 0.05)
        .sort((a, b) => b.percentage - a.percentage);

      for (let i = 0; i < rows.length; i++) {
        if (ry + 12 > ph - 25) {
          doc.addPage();
          doc.setFillColor(237, 233, 228);
          doc.rect(0, 0, sidebarW, ph, "F");
          ry = pad + 5;
        }

        const entry = rows[i];
        const yarn = recolor.current[entry.hex] ?? null;
        const hex = yarn?.hex ?? entry.hex;

        // Determine yarn label: use yarn code, fall back to matchedYarnCode,
        // and if still just a hex code, mark it as unresolved.
        let yarnLabel: string;
        let isUnresolved = false;
        if (yarn?.code) {
          yarnLabel = yarn.code;
        } else if (entry.matchedYarnCode) {
          yarnLabel = entry.matchedYarnCode;
        } else {
          yarnLabel = entry.hex.toUpperCase() + " (Unresolved)";
          isUnresolved = true;
        }

        // Material: always "Wool" — never show internal library names like "OneLoom"
        const material = "Wool";

        // Numbered color swatch
        const { r, g, b } = hexToRgbLocal(hex);
        doc.setFillColor(r, g, b);
        doc.roundedRect(rightX, ry, 5, 5, 0.5, 0.5, "F");
        doc.setDrawColor(200, 200, 200);
        doc.roundedRect(rightX, ry, 5, 5, 0.5, 0.5, "S");

        // Number inside swatch
        doc.setFontSize(6);
        doc.setFont("helvetica", "bold");
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        doc.setTextColor(lum > 128 ? 0 : 255, lum > 128 ? 0 : 255, lum > 128 ? 0 : 255);
        doc.text(String(i + 1), rightX + 2.5, ry + 3.5, { align: "center" });

        // Yarn code/label
        doc.setFontSize(7);
        doc.setFont("helvetica", "bold");
        doc.setTextColor(isUnresolved ? 180 : 28, isUnresolved ? 80 : 25, isUnresolved ? 80 : 23);
        const yarnLabelTrunc = yarnLabel.length > 22 ? yarnLabel.substring(0, 21) + "\u2026" : yarnLabel;
        doc.text(yarnLabelTrunc, rightX + 7, ry + 2.5);

        // Material line
        doc.setFontSize(6);
        doc.setFont("helvetica", "normal");
        doc.setTextColor(120, 113, 108);
        doc.text(material, rightX + 7, ry + 5);

        ry += 8;
      }

      // ── Bottom-right: brand logo ──
      if (brandLogoUrl) {
        try {
          const logoImg = await loadImageAsDataUrl(brandLogoUrl);
          if (logoImg) {
            doc.addImage(logoImg, "JPEG", pw - 22, ph - 22, 17, 17);
          }
        } catch { /* skip logo */ }
      }

      const safeName = design.name.replace(/[^a-zA-Z0-9_\-. ]/g, "").replace(/\s+/g, "_");
      const dateTag = new Date().toISOString().split("T")[0];
      doc.save(`${safeName}_OrderSheet_${dateTag}.pdf`);
    } finally {
      setOrderSheetBusy(false);
    }
  }, [design, effectivePalette, recolor, canvasRef, yarnLibraryName, brandLogoUrl, customerName, additionalInstructions]);

  // ── Rebuild effective palette when global colorMap changes ───────────────────
  // This covers: initial load (savedColorMap / initialColorMap), every ASSIGN/UNDO/REDO/RESET.
  // Region-fill-driven rebuilds happen via the delta callbacks, not here.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { rebuildEffectivePalette(); }, [recolor.current]);

  // ── Color pick handlers ──────────────────────────────────────────────────────

  // Canvas click → show the floating popover; deselects any active picker selection
  const handleCanvasColorPick = useCallback(
    (hex: string, clientX: number, clientY: number) => {
      setCanvasPick({ hex, clientX, clientY });
      setSelectedHex(null);
    },
    []
  );

  // Palette row click → open YarnPicker directly; dismiss any canvas popover
  const handlePaletteColorPick = useCallback((hex: string) => {
    setSelectedHex(hex);
    setCanvasPick(null);
  }, []);

  // Popover "choose yarn / change yarn" → open picker; keep popover visible
  function handlePopoverOpenPicker() {
    if (!canvasPick) return;
    setSelectedHex(canvasPick.hex);
    // intentionally NOT clearing canvasPick — popover stays visible
  }

  function handleYarnPick(yarn: YarnOption) {
    if (recolorMode === "region") {
      // In region mode, picking a yarn sets it as the active fill color.
      // Canvas clicks will then flood-fill the clicked region with this yarn.
      setSelectedFillYarn(yarn);
      return;
    }
    if (!selectedHex) return;
    dispatch({ type: "ASSIGN", hex: selectedHex, yarn });
    // Keep selectedHex — picker stays "hot" so user can swap yarns without re-selecting
  }

  function handlePickerClose() {
    setSelectedHex(null);
    setCanvasPick(null); // picker closed → dismiss the popover too
  }

  // Revert a single color back to its initial (pre-matched) state, or unassigned
  function handleRevert(hex: string) {
    dispatch({ type: "REVERT", hex, yarn: initialColorMap?.[hex] ?? null });
  }

  // ── Apply auto-generated colorway ──────────────────────────────────────────
  const handleApplyAutoColorway = useCallback((colorMap: Record<string, YarnOption>) => {
    // Replace the entire map in a single dispatch → one render, one undo entry.
    dispatch({ type: "SET_ALL", map: colorMap });
    // Panel stays open so user can click through variations
  }, []);

  // ── Snapshot for submission ──────────────────────────────────────────────────
  const getSnapshot = useCallback(() => {
    return canvasRef.current?.getSnapshot() ?? null;
  }, []);

  const hasChanges =
    Object.keys(recolor.current).length > 0 ||
    regionFillHistoryRef.current.length > 0;

  // Show save button for any signed-in non-demo user (catalog or upload)
  const canSave = !isLimitedTier(tierInfo.tier);

  return (
    <div className="relative h-full overflow-hidden">
      {/* Restored-colorway toast */}
      {showRestoredToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 py-1.5 rounded-full bg-stone-800/90 text-white text-xs font-medium shadow-lg whitespace-nowrap animate-fade-in"
        >
          Restored your saved colorway
        </div>
      )}

      {/* Saved toast — shown after a successful save */}
      {showSavedToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-3 py-1.5 rounded-full bg-green-700/90 text-white text-xs font-medium shadow-lg whitespace-nowrap animate-fade-in"
        >
          Colorway saved
        </div>
      )}

      {/* Preset toast — shown when ?preset= URL param was processed */}
      {presetToast && (
        <div
          role="status"
          aria-live="polite"
          className={`absolute bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none px-4 py-2 rounded-full text-white text-xs font-medium shadow-lg max-w-sm text-center animate-fade-in ${
            initialPreset && initialPreset.appliedCount > 0 && initialPreset.failedCount === 0
              ? "bg-stone-800/90"
              : "bg-amber-600/90"
          }`}
        >
          {presetToast}
        </div>
      )}

      {/* ── Mobile: canvas-first studio (Option 2 · Mobile version) ── */}
      <MobileStudio
        design={design}
        yarns={yarns}
        colorMap={recolor.current}
        effectivePalette={effectivePalette}
        selectedHex={selectedHex}
        onSelectColor={handlePaletteColorPick}
        onPickerClose={handlePickerClose}
        onYarnPick={handleYarnPick}
        lookupRegionYarn={lookupRegionYarn}
        canvasRef={canvasRef}
        onUndo={() => { if (!canvasRef.current?.undoRegionFill()) dispatch({ type: "UNDO" }); }}
        onRedo={() => dispatch({ type: "REDO" })}
        onReset={() => {
          regionFillHistoryRef.current = [];
          overrideOriginalCountRef.current = new Map();
          overrideDisplayCountRef.current = new Map();
          overrideYarnByRgbRef.current = new Map();
          dispatch({ type: "RESET" });
          canvasRef.current?.clearRegionFills();
          setEffectivePalette(design.palette);
        }}
        canUndo={!!recolor.past.length || regionFillHistoryRef.current.length > 0}
        canRedo={!!recolor.future.length}
        hasChanges={hasChanges}
        canSave={canSave}
        tierInfo={tierInfo}
        yarnLibraryName={yarnLibraryName}
        initialLibrary={initialLibrary}
        textureEnabled={textureEnabled}
        onToggleTexture={() => setTextureEnabled((v) => !v)}
        colorwayLoading={colorwayLoading}
        onRenderComplete={() => setCanvasReady(true)}
        onRegionFillDelta={handleRegionFillDelta}
        onRegionUndoDelta={handleRegionUndoDelta}
        onRegionClear={handleRegionClear}
        mode={recolorMode}
        onSetMode={(m) => setRecolorMode(m)}
        isCropping={isCropping}
        onToggleCrop={() => { setIsCropping((v) => !v); if (isCropping) setCropRect(null); }}
        cropRect={cropRect}
        onCropChange={setCropRect}
        customerName={customerName}
        viewProductUrl={viewProductUrl}
        onRequestColorway={() => setShowSubmissionForm(true)}
        product={product}
        onProceed={handleProceed}
      />



















      {/* ColorPopover */}
      {canvasPick && (() => {
        // Search effectivePalette (includes region-fill entries) instead of
        // design.palette so that clicking a region-filled area finds the entry.
        const entry = effectivePalette.find((e) => e.hex === canvasPick.hex)
          ?? design.palette.find((e) => e.hex === canvasPick.hex);
        if (!entry) return null;

        const isRegionFillEntry = entry.index === -1;

        // For region-fill entries, resolve the yarn from the override tracking ref
        // instead of the global colorMap (which has no entry for region-fill colors).
        let assignedYarn: YarnOption | null = null;
        if (isRegionFillEntry) {
          const { r, g, b } = hexToRgbLocal(canvasPick.hex);
          const packed = (r << 16) | (g << 8) | b;
          assignedYarn = overrideYarnByRgbRef.current.get(packed) ?? null;
        } else {
          assignedYarn = recolor.current[canvasPick.hex] ?? null;
        }

        return (
          <ColorPopover
            entry={entry}
            paletteRank={isRegionFillEntry
              ? 0 // region-fill entries have no rank in the original palette
              : sortedPalette.findIndex((e) => e.hex === canvasPick.hex) + 1
            }
            assignedYarn={assignedYarn}
            initialYarn={isRegionFillEntry ? null : (initialColorMap?.[canvasPick.hex] ?? null)}
            clientX={canvasPick.clientX}
            clientY={canvasPick.clientY}
            onOpenPicker={handlePopoverOpenPicker}
            onDismiss={() => setCanvasPick(null)}
            tierInfo={tierInfo}
            yarnLibraryName={yarnLibraryName}
          />
        );
      })()}

      {/* Size & finish → Add to Cart (essential order path). SizePanel brings its
          own heading + sticky summary footer, so the sheet has no title of its own. */}
      {product && (
        <BottomSheet
          open={showSizeSheet}
          onClose={() => setShowSizeSheet(false)}
          snapPoints={["full"]}
        >
          <div className="flex-1 min-h-0 flex flex-col">
            <SizePanel
              designName={design.name}
              moodName="Custom"
              product={product}
              choice={sizeChoice}
              onChoice={setSizeChoice}
              finish={finish}
              onFinish={setFinish}
              onBack={() => setShowSizeSheet(false)}
              onSaveForLater={() => { setShowSizeSheet(false); setShowSaveModal(true); }}
              onAddToCart={handleAddToCart}
              placing={placing}
              note={orderNote}
              onFeedback={() => {}}
            />
          </div>
        </BottomSheet>
      )}

      {/* Added-to-cart confirmation */}
      <BottomSheet
        open={!!addedLine}
        onClose={() => setAddedLine(null)}
        snapPoints={["half"]}
        title="Added to cart"
      >
        <div className="px-6 pb-8 pt-1 flex flex-col gap-4">
          <p className="text-[15px] text-cb-primary">{addedLine}</p>
          <div className="flex gap-3">
            <button
              onClick={() => setAddedLine(null)}
              className="flex-1 h-11 rounded border border-cb-primary text-sm font-semibold text-cb-primary"
            >
              Keep designing
            </button>
            <button
              onClick={() => { if (cart?.cart_url) goTop(cart.cart_url); }}
              className="flex-1 h-11 rounded bg-cb-action text-sm font-semibold text-white"
            >
              View cart{cart?.count ? ` (${cart.count})` : ""}
            </button>
          </div>
        </div>
      </BottomSheet>

      {/* Submission form */}
      {showSubmissionForm && (
        <SubmissionForm
          designId={design.id}
          designName={design.name}
          palette={design.palette}
          colorMap={recolor.current}
          getSnapshot={getSnapshot}
          onClose={() => setShowSubmissionForm(false)}
        />
      )}

      {/* Save modal */}
      {showSaveModal && (
        <SaveModal
          onSave={handleSaveSubmit}
          onClose={() => setShowSaveModal(false)}
        />
      )}

      {/* Update Catalog confirmation dialog */}
      {showUpdateCatalogConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full mx-4 p-6">
            <h3 className="text-sm font-semibold text-stone-900 mb-2">
              Update Catalog Colors
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed mb-5">
              This will update the default colors for <span className="font-medium">{design.name}</span> in the catalog. All users will see these colors when they open this design. Continue?
            </p>
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowUpdateCatalogConfirm(false)}
                className="text-xs px-4 py-2 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleUpdateCatalog}
                className="text-xs px-4 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700 transition-colors"
              >
                Update Catalog
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Crop → Upload to Catalog dialog (admin only) */}
      {showCropUploadDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl max-w-sm w-full mx-4 p-6">
            <h3 className="text-sm font-semibold text-stone-900 mb-2">
              Upload Cropped Design to Catalog
            </h3>
            <p className="text-xs text-stone-600 leading-relaxed mb-3">
              This will create a new catalog design from the cropped region
              ({cropRect?.w} &times; {cropRect?.h} px).
            </p>
            <label className="block text-xs font-medium text-stone-700 mb-1">
              Design Name
            </label>
            <input
              type="text"
              value={cropUploadName}
              onChange={(e) => setCropUploadName(e.target.value)}
              className="w-full rounded-md border border-stone-300 px-3 py-1.5 text-sm text-stone-800 focus:outline-none focus:ring-1 focus:ring-stone-400 mb-4"
            />
            <div className="flex gap-2 justify-end">
              <button
                onClick={() => setShowCropUploadDialog(false)}
                className="text-xs px-4 py-2 rounded-lg border border-stone-300 text-stone-700 hover:bg-stone-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleCropUploadConfirm}
                disabled={!cropUploadName.trim()}
                className="text-xs px-4 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 transition-colors"
              >
                Upload to Catalog
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

// ─── PDF helpers ──────────────────────────────────────────────────────────────

/**
 * Parse real rug dimensions from the design name.
 * Patterns handled:
 *   "244x 305cm" or "244x305 cm" or "244 x 305cm" → "244 x 305 cm"
 *   "8x10" or "8 x 10" (feet) → "8' x 10'"
 *   "8'x10'" → "8' x 10'"
 *   "2.44x3.05m" → "244 x 305 cm"
 * Falls back to stored pixel dimensions if nothing parseable.
 */
function parseRugSize(name: string, widthPx: number, heightPx: number): string {
  // Try cm pattern: "244x305cm" or "244x 305 cm" or "244 x 305cm"
  const cmMatch = name.match(/(\d{2,4})\s*[x×]\s*(\d{2,4})\s*cm/i);
  if (cmMatch) {
    const w = parseInt(cmMatch[1], 10);
    const h = parseInt(cmMatch[2], 10);
    // Also show feet conversion
    const wFt = (w / 30.48).toFixed(1);
    const hFt = (h / 30.48).toFixed(1);
    return `${w} \u00d7 ${h} cm (${wFt}' \u00d7 ${hFt}')`;
  }

  // Try meters: "2.44x3.05m"
  const mMatch = name.match(/(\d+\.?\d*)\s*[x×]\s*(\d+\.?\d*)\s*m\b/i);
  if (mMatch) {
    const w = Math.round(parseFloat(mMatch[1]) * 100);
    const h = Math.round(parseFloat(mMatch[2]) * 100);
    return `${w} \u00d7 ${h} cm`;
  }

  // Try feet with apostrophe: "8'x10'" or "8' x 10'"
  const ftApostrophe = name.match(/(\d+)['\u2019]\s*[x×]\s*(\d+)['\u2019]/);
  if (ftApostrophe) {
    return `${ftApostrophe[1]}' \u00d7 ${ftApostrophe[2]}'`;
  }

  // Try simple feet-like numbers: "8x10" — only match if digits are small (< 30 suggests feet)
  const ftMatch = name.match(/\b(\d{1,2})\s*[x×]\s*(\d{1,2})\b/);
  if (ftMatch) {
    const w = parseInt(ftMatch[1], 10);
    const h = parseInt(ftMatch[2], 10);
    if (w <= 25 && h <= 25) {
      return `${w}' \u00d7 ${h}'`;
    }
  }

  // Fallback: show stored pixel dimensions with note
  return `${widthPx} \u00d7 ${heightPx} px`;
}

function hexToRgbLocal(hex: string): { r: number; g: number; b: number } {
  const h = hex.replace("#", "");
  return {
    r: parseInt(h.substring(0, 2), 16) || 0,
    g: parseInt(h.substring(2, 4), 16) || 0,
    b: parseInt(h.substring(4, 6), 16) || 0,
  };
}

function loadImageAsDataUrl(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      canvas.getContext("2d")!.drawImage(img, 0, 0);
      try {
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

