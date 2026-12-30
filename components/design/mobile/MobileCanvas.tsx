"use client";

import { useRef, useState, useEffect, useCallback } from "react";
import SignInLink from "@/components/SignInLink";
import RecolorCanvas, { type RecolorCanvasHandle, type RegionAnchor, type RegionFillDelta, type RegionUndoDelta, type RegionSelection } from "./MobileRecolorCanvas";
import CropOverlay, { type CropRect } from "../CropOverlay";
import { textureShader } from "@/lib/texture-shader";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import type { PaletteEntry, TierInfo, YarnOption } from "@/types";

type Props = {
  design: { name: string; imageUrl: string; width: number; height: number; palette: PaletteEntry[] };
  colorMap: Record<string, YarnOption | null>;
  selectedHex: string | null;
  onColorPick: (hex: string, clientX: number, clientY: number) => void;
  canvasRef: React.RefObject<RecolorCanvasHandle | null>;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasChanges: boolean;
  /** Opens the save modal when the user clicks "Save colorway" */
  onSave?: () => Promise<void>;
  /** Opens the colorway submission form. Hidden when not provided. */
  onRequestColorway?: () => void;
  /** Tier info — controls which request-colorway CTA is shown */
  tierInfo: TierInfo;
  /** When true the "Save colorway" floating button is shown */
  canSave: boolean;
  /** Called once the first full render is painted — used to gate region-fill replay */
  onRenderComplete?: () => void;
  /** When true, extends the loading overlay over the canvas until the caller clears it.
   *  Used to hide the flash of unregion-filled colors while restoring a saved colorway. */
  colorwayLoading?: boolean;
  textureEnabled: boolean;
  onToggleTexture: () => void;
  /** Current recolor mode — "global" or "region" (flood fill). */
  mode: "global" | "region";
  onToggleMode: () => void;
  /** Yarn selected as the region-fill paint color. */
  selectedFillYarn: YarnOption | null;
  onRegionFillDelta?: (delta: RegionFillDelta) => void;
  onRegionUndoDelta?: (delta: RegionUndoDelta) => void;
  onRegionClear?: () => void;
  /** Original source file URL (BMP/CTF) for admin download. */
  sourceBmpUrl?: string | null;
  /** Download a PDF order sheet of the current design state */
  onDownloadOrderSheet?: () => void;
  /** True while the order sheet PDF is being generated */
  orderSheetBusy?: boolean;
  /** Additional instructions text for the order sheet PDF */
  additionalInstructions?: string;
  /** Callback to update additional instructions */
  onAdditionalInstructionsChange?: (value: string) => void;
  /** Called when admin clicks "Update Catalog" to save current colors as catalog defaults. */
  onUpdateCatalog?: () => void;
  /** True while catalog update is in progress. */
  updateCatalogBusy?: boolean;
  /** Whether the crop tool is currently active. */
  isCropping?: boolean;
  /** Toggle crop mode on/off. */
  onToggleCrop?: () => void;
  /** Current crop selection in native design pixels, or null. */
  cropRect?: CropRect | null;
  /** Called when the crop selection changes. */
  onCropChange?: (rect: CropRect | null) => void;
  /** Called when user clicks "Save Cropped Design". */
  onSaveCropped?: () => void;
  /** Called when admin clicks "Upload Cropped to Catalog". */
  onUploadCropped?: () => void;
  /** True while cropped catalog upload is in progress. */
  uploadCroppedBusy?: boolean;
  /** "desktop" (default) renders the full toolbar + action buttons.
   *  "mobile" renders a chromeless, full-bleed canvas with a compact floating
   *  edit pill — used by the canvas-first MobileStudio. */
  layout?: "desktop" | "mobile";
  /** When true, draws a tappable colour dot on each palette colour and a plain
   *  tap on the rug no longer picks a colour — only the dots open the picker. */
  showColorDots?: boolean;
  /** Called when a colour dot is tapped (hex of that palette colour). */
  onDotTap?: (hex: string) => void;
  /** Mobile Regional Select: called with the tapped region (or null) on a tap. */
  onRegionSelect?: (sel: RegionSelection | null) => void;
  /** Native coords of the selected region's centre, to auto-focus it above the sheet. */
  regionFocusX?: number | null;
  regionFocusY?: number | null;
  /** Hide the mobile floating edit pill (used when the palette covers it on
   *  short screens, per the Phone developer guide). */
  hideEditPill?: boolean;
};

function clampPan(
  panX: number,
  panY: number,
  zoom: number,
  fitW: number,
  fitH: number,
  zoneW: number,
  zoneH: number
): { x: number; y: number } {
  if (zoom <= 1) return { x: 0, y: 0 };
  const scaledW = fitW * zoom;
  const scaledH = fitH * zoom;
  // How far the canvas extends beyond the zone center
  const maxX = Math.max(0, (scaledW - zoneW) / 2);
  const maxY = Math.max(0, (scaledH - zoneH) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, panX)),
    y: Math.max(-maxY, Math.min(maxY, panY)),
  };
}

export default function CanvasZone({
  design,
  colorMap,
  selectedHex,
  onColorPick,
  showColorDots,
  onDotTap,
  onRegionSelect,
  regionFocusX,
  regionFocusY,
  hideEditPill,
  canvasRef,
  onUndo,
  onRedo,
  onReset,
  canUndo,
  canRedo,
  hasChanges,
  onSave,
  onRequestColorway,
  tierInfo,
  canSave,
  onRenderComplete,
  colorwayLoading,
  textureEnabled,
  onToggleTexture,
  mode,
  onToggleMode,
  selectedFillYarn,
  onRegionFillDelta,
  onRegionUndoDelta,
  onRegionClear,
  sourceBmpUrl,
  onDownloadOrderSheet,
  orderSheetBusy,
  additionalInstructions,
  onAdditionalInstructionsChange,
  onUpdateCatalog,
  updateCatalogBusy,
  isCropping,
  onToggleCrop,
  cropRect,
  onCropChange,
  onSaveCropped,
  onUploadCropped,
  uploadCroppedBusy,
  layout = "desktop",
}: Props) {
  const canvasAreaRef = useRef<HTMLDivElement>(null);
  const [zoneSize, setZoneSize] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  // True from mount until the first full render (recolor + texture) is painted.
  // Drives the loading overlay — hides the blank canvas while pixels are loading.
  const [isLoading, setIsLoading] = useState(true);

  // Texture tuning controls — knot size is inverted (slider right = larger knots = lower multiplier)
  // knotSlider range 0.25–1.0; tileMultiplier = 1.25 - knotSlider → range 0.25×–1.0×; default 0.60 → 0.65×
  const [knotSlider, setKnotSlider] = useState(0.60);
  const [textureStrength, setTextureStrength] = useState(1.5);
  const tileMultiplier = 1.25 - knotSlider;
  // Photo-swatch scale: multiplicative factor on the physically-calculated tile size.
  // Separate from tileMultiplier — only affects photo-type colors.
  const [swatchScale, setSwatchScale] = useState(2.0);
  // Unsharp-mask sharpening strength for photo-swatch pixels (0 = off)
  const [sharpenStrength, setSharpenStrength] = useState(0.6);

  // ── Debounced render inputs ─────────────────────────────────────────────────
  // The sliders above update their live state on every drag tick (so the thumb
  // and number readout stay responsive), but the canvas render is expensive, so
  // it reads debounced copies — a full re-render fires only once the user pauses
  // (~140ms), not dozens of times across a single drag.
  const dTileMultiplier = useDebouncedValue(1.25 - knotSlider, 140);
  const dTextureStrength = useDebouncedValue(textureStrength, 140);
  const dSwatchScale = useDebouncedValue(swatchScale, 140);
  const dSharpenStrength = useDebouncedValue(sharpenStrength, 140);
  // Toast shown after "Save Scale" completes
  const [saveScaleToast, setSaveScaleToast] = useState<string | null>(null);
  // Per-yarn scale overrides set by Save Scale — lets calibrated values take effect
  // immediately in the current session without a page reload.
  const [savedYarnScales, setSavedYarnScales] = useState<Map<string, number>>(new Map());

  // True when any yarn in the current colorMap (or the active fill yarn) is a photo swatch.
  // Controls visibility of the Swatch Scale slider.
  const hasPhotoColors =
    Object.values(colorMap).some((y) => y?.renderType === "photo") ||
    selectedFillYarn?.renderType === "photo";

  // ESC key cancels crop mode
  useEffect(() => {
    if (!isCropping) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onCropChange?.(null);
        onToggleCrop?.();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCropping, onCropChange, onToggleCrop]);

  // Refs to avoid stale closures in event listeners
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0, y: 0 });
  const zoneSizeRef = useRef({ w: 0, h: 0 });
  const focusRafRef = useRef(0); // RAF id for the auto-focus zoom animation

  // Sync state → refs
  useEffect(() => { zoomRef.current = zoom; }, [zoom]);
  useEffect(() => { panRef.current = pan; }, [pan]);
  useEffect(() => { zoneSizeRef.current = zoneSize; }, [zoneSize]);

  // ResizeObserver on the canvas area div
  useEffect(() => {
    const el = canvasAreaRef.current;
    if (!el) return;

    // Apply a measured size, ignoring transient zero/near-zero readings. On
    // mobile the browser's address bar hiding/showing (and ordinary reflows)
    // briefly report a 0×0 content box; letting that through would collapse
    // `zoneW` to 0, unmount the canvas via the `zoneW > 0` guard, and re-run the
    // whole pixel pass on remount. Latch the last good size and only update on a
    // real (≥1px) change to avoid sub-pixel chatter re-rendering.
    const apply = (width: number, height: number) => {
      if (width < 1 || height < 1) return;
      setZoneSize((prev) =>
        Math.abs(prev.w - width) < 1 && Math.abs(prev.h - height) < 1
          ? prev
          : { w: width, h: height }
      );
    };
    const measure = () => {
      const r = el.getBoundingClientRect();
      apply(r.width, r.height);
    };

    const ro = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      apply(entry.contentRect.width, entry.contentRect.height);
    });
    ro.observe(el);

    // Settle passes. When the studio mounts into a still-settling layout —
    // especially on client-side navigation back into it — the first observer
    // callback can fire before the flex column has distributed heights, so the
    // canvas area measures a too-short box and the rug renders shrunk/landscape,
    // and nothing afterwards necessarily corrects it. Re-measure from the live
    // layout across a couple of frames (and once more shortly after) so the
    // true, settled size always wins.
    const raf1 = requestAnimationFrame(() => {
      measure();
      requestAnimationFrame(measure);
    });
    const settleTimer = setTimeout(measure, 160);

    return () => {
      ro.disconnect();
      cancelAnimationFrame(raf1);
      clearTimeout(settleTimer);
    };
  }, []);

  // Compute object-contain fit dimensions
  const aspectRatio = design.width / design.height;
  const { w: zoneW, h: zoneH } = zoneSize;
  let fitW = 0;
  let fitH = 0;
  if (zoneW > 0 && zoneH > 0) {
    if (zoneW / zoneH > aspectRatio) {
      // Height is binding
      fitH = zoneH;
      fitW = zoneH * aspectRatio;
    } else {
      // Width is binding
      fitW = zoneW;
      fitH = zoneW / aspectRatio;
    }
  }

  // Wheel zoom
  useEffect(() => {
    const el = canvasAreaRef.current;
    if (!el) return;

    function handleWheel(e: WheelEvent) {
      e.preventDefault();
      const { w: cZoneW, h: cZoneH } = zoneSizeRef.current;
      const cZoom = zoomRef.current;
      const cPan = panRef.current;

      const cAspect = design.width / design.height;
      let cFitW = 0, cFitH = 0;
      if (cZoneW > 0 && cZoneH > 0) {
        if (cZoneW / cZoneH > cAspect) {
          cFitH = cZoneH; cFitW = cZoneH * cAspect;
        } else {
          cFitW = cZoneW; cFitH = cZoneW / cAspect;
        }
      }

      let zoomFactor: number;
      if (e.ctrlKey) {
        zoomFactor = Math.max(0.5, Math.min(2.0, 1 - e.deltaY * 0.008));
      } else {
        zoomFactor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      }

      const newZoom = Math.max(1, Math.min(4, cZoom * zoomFactor));
      const domEl = canvasAreaRef.current;
      if (!domEl) return;
      const rect = domEl.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;
      const A = mouseX - cZoneW / 2;
      const B = mouseY - cZoneH / 2;
      const r = newZoom / cZoom;
      const rawPanX = A * (1 - r) + cPan.x * r;
      const rawPanY = B * (1 - r) + cPan.y * r;
      const clamped = clampPan(rawPanX, rawPanY, newZoom, cFitW, cFitH, cZoneW, cZoneH);

      zoomRef.current = newZoom;
      panRef.current = clamped;
      setZoom(newZoom);
      setPan(clamped);
    }

    el.addEventListener("wheel", handleWheel, { passive: false });
    return () => el.removeEventListener("wheel", handleWheel);
  }, [design.width, design.height]);

  // Touch pinch zoom
  useEffect(() => {
    const el = canvasAreaRef.current;
    if (!el) return;

    let lastDist = 0;
    let lastCenter = { x: 0, y: 0 };

    function getTouchDist(touches: TouchList) {
      const dx = touches[0].clientX - touches[1].clientX;
      const dy = touches[0].clientY - touches[1].clientY;
      return Math.sqrt(dx * dx + dy * dy);
    }

    function getTouchCenter(touches: TouchList) {
      return {
        x: (touches[0].clientX + touches[1].clientX) / 2,
        y: (touches[0].clientY + touches[1].clientY) / 2,
      };
    }

    function handleTouchMove(e: TouchEvent) {
      if (e.touches.length !== 2) return;
      e.preventDefault();

      const dist = getTouchDist(e.touches);
      const center = getTouchCenter(e.touches);

      if (lastDist === 0) {
        lastDist = dist;
        lastCenter = center;
        return;
      }

      const { w: cZoneW, h: cZoneH } = zoneSizeRef.current;
      const cZoom = zoomRef.current;
      const cPan = panRef.current;

      const cAspect = design.width / design.height;
      let cFitW = 0, cFitH = 0;
      if (cZoneW > 0 && cZoneH > 0) {
        if (cZoneW / cZoneH > cAspect) {
          cFitH = cZoneH; cFitW = cZoneH * cAspect;
        } else {
          cFitW = cZoneW; cFitH = cZoneW / cAspect;
        }
      }

      const zoomFactor = dist / lastDist;
      const newZoom = Math.max(1, Math.min(4, cZoom * zoomFactor));
      const domEl2 = canvasAreaRef.current;
      if (!domEl2) return;
      const rect = domEl2.getBoundingClientRect();
      const mouseX = center.x - rect.left;
      const mouseY = center.y - rect.top;
      const A = mouseX - cZoneW / 2;
      const B = mouseY - cZoneH / 2;
      const r = newZoom / cZoom;
      const rawPanX = A * (1 - r) + cPan.x * r;
      const rawPanY = B * (1 - r) + cPan.y * r;
      const clamped = clampPan(rawPanX, rawPanY, newZoom, cFitW, cFitH, cZoneW, cZoneH);

      lastDist = dist;
      lastCenter = center;
      zoomRef.current = newZoom;
      panRef.current = clamped;
      setZoom(newZoom);
      setPan(clamped);
    }

    function handleTouchEnd() {
      lastDist = 0;
    }

    el.addEventListener("touchmove", handleTouchMove, { passive: false });
    el.addEventListener("touchend", handleTouchEnd);
    return () => {
      el.removeEventListener("touchmove", handleTouchMove);
      el.removeEventListener("touchend", handleTouchEnd);
    };
  }, [design.width, design.height]);

  // Pointer drag state
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const isDraggingRef = useRef(false);

  function handlePointerDown(e: React.PointerEvent<HTMLDivElement>) {
    cancelAnimationFrame(focusRafRef.current); // user interaction overrides auto-focus
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    isDraggingRef.current = false;
  }

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (!pointerStartRef.current) return;
    const dx = e.clientX - pointerStartRef.current.x;
    const dy = e.clientY - pointerStartRef.current.y;
    if (!isDraggingRef.current && Math.sqrt(dx * dx + dy * dy) > 4) {
      isDraggingRef.current = true;
    }
    if (isDraggingRef.current && zoom > 1) {
      const newPan = clampPan(
        pan.x + dx,
        pan.y + dy,
        zoom,
        fitW,
        fitH,
        zoneW,
        zoneH
      );
      // Update start to current so delta is incremental
      pointerStartRef.current = { x: e.clientX, y: e.clientY };
      panRef.current = newPan;
      setPan(newPan);
    }
  }

  function handlePointerUp(e: React.PointerEvent<HTMLDivElement>) {
    if (!isDraggingRef.current) {
      // It's a tap — dispatch to the correct handler based on mode
      if (mode === "region") {
        if (layout === "mobile") {
          // Mobile Regional Select: a tap SELECTS the region (highlight only).
          // Previewing a colour and committing happen from the palette sheet.
          const sel = canvasRef.current?.selectRegionAt(e.clientX, e.clientY) ?? null;
          onRegionSelect?.(sel);
        } else {
          // Desktop keeps paint-bucket fill-on-tap.
          canvasRef.current?.regionFillAt(e.clientX, e.clientY);
        }
      } else if (layout !== "mobile") {
        // Mobile recolours only via the colour dots, so a bare tap on the rug
        // never picks a colour (it still pans when zoomed in). Desktop keeps the
        // tap-to-pick behaviour that drives its popover.
        canvasRef.current?.pickColorAt(e.clientX, e.clientY);
      }
    }
    pointerStartRef.current = null;
    isDraggingRef.current = false;
  }

  const [isDragging, setIsDragging] = useState(false);

  function handlePointerDownWithState(e: React.PointerEvent<HTMLDivElement>) {
    setIsDragging(false);
    handlePointerDown(e);
  }

  function handlePointerMoveWithState(e: React.PointerEvent<HTMLDivElement>) {
    if (pointerStartRef.current) {
      const dx = e.clientX - pointerStartRef.current.x;
      const dy = e.clientY - pointerStartRef.current.y;
      if (!isDraggingRef.current && Math.sqrt(dx * dx + dy * dy) > 4) {
        setIsDragging(true);
      }
    }
    handlePointerMove(e);
  }

  function handlePointerUpWithState(e: React.PointerEvent<HTMLDivElement>) {
    handlePointerUp(e);
    setIsDragging(false);
  }

  // In crop mode the CropOverlay handles its own cursor.
  // In region mode always show crosshair (paint-bucket intent);
  // in global mode show grab when zoomed in for panning affordance.
  const cursor =
    isCropping ? "default" :
    mode === "region" || zoom === 1 ? "crosshair" : isDragging ? "grabbing" : "grab";

  async function handleSaveScale() {
    // Collect unique photo yarns from global colorMap + active region fills
    const photoYarns = new Map<string, YarnOption>(); // id → yarn
    for (const yarn of Object.values(colorMap)) {
      if (yarn?.renderType === "photo" && yarn.swatchImageUrl) {
        photoYarns.set(yarn.id, yarn);
      }
    }
    for (const yarn of canvasRef.current?.getActivePhotoYarns() ?? []) {
      photoYarns.set(yarn.id, yarn);
    }
    if (photoYarns.size === 0) return;

    await Promise.all(
      [...photoYarns.values()].map((yarn) =>
        fetch(`/api/admin/yarns/${yarn.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ swatchScale }),
        })
      )
    );

    // Update in-session overrides so calibrated scale takes effect immediately
    setSavedYarnScales((prev) => {
      const next = new Map(prev);
      for (const yarn of photoYarns.values()) next.set(yarn.id, swatchScale);
      return next;
    });

    const codes = [...photoYarns.values()].map((y) => y.code).join(", ");
    setSaveScaleToast(`Scale saved for: ${codes}`);
    setTimeout(() => setSaveScaleToast(null), 3500);
  }

  function handleZoomSlider(value: number) {
    const newZoom = value;
    const clamped = clampPan(pan.x, pan.y, newZoom, fitW, fitH, zoneW, zoneH);
    zoomRef.current = newZoom;
    panRef.current = clamped;
    setZoom(newZoom);
    setPan(clamped);
  }

  // ── Colour dots (mobile) ──────────────────────────────────────────────────
  // Anchors are computed once from the source pixels after the first render.
  const [dotAnchors, setDotAnchors] = useState<RegionAnchor[]>([]);
  useEffect(() => { setDotAnchors([]); }, [design.imageUrl]); // reset on design change

  // ── Auto-focus the tapped colour (mobile) ─────────────────────────────────
  // When the colour sheet opens, zoom in and lift the rug so the selected dot
  // sits in the band above the sheet; restore to the full view when it closes.
  const dotAnchorsRef = useRef(dotAnchors);
  useEffect(() => { dotAnchorsRef.current = dotAnchors; }, [dotAnchors]);

  function animateViewTo(toZoom: number, toPan: { x: number; y: number }) {
    cancelAnimationFrame(focusRafRef.current);
    const fromZoom = zoomRef.current;
    const fromPan = { ...panRef.current };
    const start = performance.now();
    const dur = 300;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / dur);
      const e = ease(t);
      const z = fromZoom + (toZoom - fromZoom) * e;
      const px = fromPan.x + (toPan.x - fromPan.x) * e;
      const py = fromPan.y + (toPan.y - fromPan.y) * e;
      zoomRef.current = z;
      panRef.current = { x: px, y: py };
      setZoom(z);
      setPan({ x: px, y: py });
      if (t < 1) focusRafRef.current = requestAnimationFrame(step);
    };
    focusRafRef.current = requestAnimationFrame(step);
  }

  function focusSelectedDot(hex: string) {
    const anchor = dotAnchorsRef.current.find((a) => a.hex === hex);
    if (!anchor) return;
    focusNativePoint(anchor.x, anchor.y);
  }

  // Zoom in and lift the rug so a given native-resolution point sits in the band
  // above the open sheet. Shared by the colour-dot focus and the regional
  // region-select focus.
  function focusNativePoint(px: number, py: number) {
    const el = canvasAreaRef.current;
    const { w: zW, h: zH } = zoneSizeRef.current;
    if (!el || zW <= 0 || zH <= 0) return;
    const ar = design.width / design.height;
    let fW: number, fH: number;
    if (zW / zH > ar) { fH = zH; fW = zH * ar; } else { fW = zW; fH = zW / ar; }
    const Z = 2.1; // focus zoom
    const nx = px / design.width;
    const ny = py / design.height;
    // How much of the canvas area the (compact) sheet covers at the bottom.
    const vh = window.visualViewport?.height ?? window.innerHeight;
    const sheetH = Math.min(340, vh * 0.54);
    const rect = el.getBoundingClientRect();
    const overlap = Math.max(0, rect.bottom - (vh - sheetH));
    const coverFrac = Math.min(0.75, overlap / Math.max(1, rect.height));
    // Centre the dot in the visible band above the sheet.
    const offsetY = -(coverFrac / 2) * zH;
    let panX = -(nx - 0.5) * fW * Z;
    let panY = offsetY - (ny - 0.5) * fH * Z;
    const maxX = Math.max(0, (fW * Z - zW) / 2);
    panX = Math.max(-maxX, Math.min(maxX, panX));
    // Band-aware Y clamp: keep the rug covering the visible band (no gaps at the
    // top or at the sheet edge) while letting it lift enough to raise low dots.
    const panYMax = 0.5 * fH * Z - 0.5 * zH;
    const panYMin = (0.5 - coverFrac) * zH - 0.5 * fH * Z;
    if (panYMin <= panYMax) {
      panY = Math.max(panYMin, Math.min(panYMax, panY));
    } else {
      const m = Math.max(0, (fH * Z - zH) / 2);
      panY = Math.max(-m, Math.min(m, panY));
    }
    animateViewTo(Z, { x: panX, y: panY });
  }

  useEffect(() => {
    if (layout !== "mobile" || !showColorDots) return;
    if (selectedHex) focusSelectedDot(selectedHex);
    else animateViewTo(1, { x: 0, y: 0 });
    // focusSelectedDot reads live values via refs; re-run only on selection change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedHex, layout, showColorDots]);

  // ── Regional: auto-focus the selected region above the sheet ──────────────
  // Zoom to the region when it's selected so a low motif isn't hidden by the
  // palette; zoom back out to the full rug when it's deselected (commit/cancel)
  // so the next motif is visible to tap. Mirrors the colour-dot focus.
  useEffect(() => {
    if (layout !== "mobile" || mode !== "region") return;
    if (regionFocusX != null && regionFocusY != null) {
      focusNativePoint(regionFocusX, regionFocusY);
    } else {
      animateViewTo(1, { x: 0, y: 0 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [regionFocusX, regionFocusY, layout, mode]);
  // Significant colours, largest first. A dot is shown only if it clears every
  // already-shown dot by DOT_MIN_GAP on screen; dots hidden by crowding at the
  // current zoom reappear as you zoom in (display gaps grow with zoom).
  const DOT_MIN_GAP = 46; // px between dot centres
  const colorDots = (() => {
    if (!showColorDots) return [] as RegionAnchor[];
    const sorted = [...dotAnchors]
      .filter((a) => a.percentage >= 1)
      .sort((a, b) => b.percentage - a.percentage);
    const dispW = fitW * zoom;
    const dispH = fitH * zoom;
    const shown: RegionAnchor[] = [];
    for (const a of sorted) {
      const ax = (a.x / design.width) * dispW;
      const ay = (a.y / design.height) * dispH;
      const clear = shown.every((s) => {
        const sx = (s.x / design.width) * dispW;
        const sy = (s.y / design.height) * dispH;
        return Math.hypot(ax - sx, ay - sy) >= DOT_MIN_GAP;
      });
      if (clear) shown.push(a);
      if (shown.length >= 8) break;
    }
    return shown;
  })();

  return (
    <div className={`flex flex-col flex-1 min-w-0 min-h-0 overflow-hidden ${layout === "mobile" ? "bg-cb-page" : "bg-[#e8e5dd]"}`}>
      {/* Save Scale toast */}
      {saveScaleToast && (
        <div
          role="status"
          aria-live="polite"
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-50 pointer-events-none"
        >
          <div className="animate-fade-in bg-stone-800 text-white text-xs px-3 py-2 rounded-lg shadow-lg whitespace-nowrap">
            {saveScaleToast}
          </div>
        </div>
      )}

      {/* Canvas area */}
      <div ref={canvasAreaRef} className="flex-1 relative overflow-hidden">
        {zoneW > 0 && (
          <>
            {/* Canvas wrapper: absolutely positioned, centered + panned */}
            <div
              className="absolute pointer-events-none"
              style={{
                left: "50%",
                top: "50%",
                transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
                width: fitW * zoom,
                height: fitH * zoom,
              }}
            >
              <RecolorCanvas
                ref={canvasRef}
                imageUrl={design.imageUrl}
                width={design.width}
                height={design.height}
                palette={design.palette}
                colorMap={colorMap}
                selectedHex={selectedHex}
                onColorPick={onColorPick}
                textureEnabled={textureEnabled}
                designName={design.name}
                tileMultiplier={dTileMultiplier}
                textureStrength={dTextureStrength}
                swatchScale={dSwatchScale}
                yarnScaleOverrides={savedYarnScales}
                sharpenStrength={dSharpenStrength}
                onRenderComplete={() => {
                  setIsLoading(false);
                  // Compute anchors once on mobile (even before the dots are
                  // toggled on) so they're ready the moment Colors is tapped.
                  if (layout === "mobile") {
                    setDotAnchors((prev) => prev.length ? prev : (canvasRef.current?.getRegionAnchors() ?? []));
                  }
                  onRenderComplete?.();
                }}
                mode={mode}
                fillYarn={selectedFillYarn ?? undefined}
                onRegionFillDelta={onRegionFillDelta}
                onRegionUndoDelta={onRegionUndoDelta}
                onRegionClear={onRegionClear}
              />
            </div>

            {/* Pointer overlay for pan/tap detection — disabled in crop mode */}
            {!isCropping && (
              <div
                className="absolute inset-0 z-10"
                style={{ cursor }}
                onPointerDown={handlePointerDownWithState}
                onPointerMove={handlePointerMoveWithState}
                onPointerUp={handlePointerUpWithState}
              />
            )}

            {/* Colour dots — share the canvas wrapper transform so each dot
                tracks its colour through pan/zoom. The container is
                pointer-events-none (so the rug between dots still pans); each dot
                button opts back in and sits above the pan overlay (z-10). */}
            {colorDots.length > 0 && !isLoading && !colorwayLoading && (
              <div
                className="absolute z-20 pointer-events-none"
                style={{
                  left: "50%",
                  top: "50%",
                  transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
                  width: fitW * zoom,
                  height: fitH * zoom,
                }}
              >
                {colorDots.map((d) => {
                  const active = selectedHex === d.hex;
                  return (
                    <button
                      key={d.hex}
                      type="button"
                      onClick={() => onDotTap?.(d.hex)}
                      aria-label={`Recolour this colour (${d.percentage.toFixed(0)}% of the rug)`}
                      className="pointer-events-auto absolute flex items-center justify-center p-2"
                      style={{
                        left: `${(d.x / design.width) * 100}%`,
                        top: `${(d.y / design.height) * 100}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                    >
                      <span
                        className={`block rounded-full border-2 border-white shadow-[0_2px_6px_rgba(48,26,31,0.35)] transition-transform ${
                          active ? "scale-110 ring-2 ring-cb-action ring-offset-2 ring-offset-transparent" : ""
                        }`}
                        style={{ width: 30, height: 30, backgroundColor: d.hex }}
                      />
                    </button>
                  );
                })}
              </div>
            )}

            {/* Crop overlay — anchored to the canvas wrapper so it moves with pan/zoom */}
            {isCropping && onCropChange && (
              <div
                className="absolute"
                style={{
                  left: "50%",
                  top: "50%",
                  transform: `translate(calc(-50% + ${pan.x}px), calc(-50% + ${pan.y}px))`,
                  width: fitW * zoom,
                  height: fitH * zoom,
                }}
              >
                <CropOverlay
                  cropRect={cropRect ?? null}
                  onCropChange={onCropChange}
                  designWidth={design.width}
                  designHeight={design.height}
                  displayWidth={fitW * zoom}
                  displayHeight={fitH * zoom}
                />
              </div>
            )}
          </>
        )}

        {/* Loading overlay — shown during image fetch + pixel loop, and while restoring a saved colorway. */}
        {(isLoading || colorwayLoading) && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-3 bg-[#e8e5dd]">
            <SpinnerIcon className="w-8 h-8 text-stone-400 animate-spin" />
            {colorwayLoading && !isLoading && (
              <p className="text-xs text-stone-500">Loading colorway…</p>
            )}
          </div>
        )}

        {/* Crop action buttons — shown when a valid crop selection exists */}
        {isCropping && cropRect && cropRect.w >= 50 && cropRect.h >= 50 && (
          <div className="absolute bottom-4 right-4 z-30 flex flex-col gap-2 items-end pointer-events-none">
            {canSave && onSaveCropped && (
              <button
                onClick={onSaveCropped}
                className="pointer-events-auto text-xs px-3 py-1.5 rounded-lg border border-stone-800 bg-white/90 text-stone-900 shadow hover:bg-stone-50 transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <CropIcon className="w-3.5 h-3.5" />
                Save Cropped Design
              </button>
            )}
            {onUploadCropped && tierInfo.tier === "admin" && (
              <button
                onClick={onUploadCropped}
                disabled={uploadCroppedBusy}
                className="pointer-events-auto text-xs px-3 py-1.5 rounded-lg border border-amber-500 bg-amber-50/95 text-amber-800 shadow hover:bg-amber-100 disabled:opacity-50 disabled:cursor-wait transition-colors whitespace-nowrap flex items-center gap-1.5"
              >
                <CropIcon className="w-3.5 h-3.5" />
                {uploadCroppedBusy ? "Uploading\u2026" : "Upload Cropped to Catalog"}
              </button>
            )}
          </div>
        )}

        {/* Floating action buttons — desktop only (mobile moves these into menus/sheets) */}
        {layout === "desktop" && !isLoading && !colorwayLoading && !isCropping && (
          <div className="absolute bottom-4 right-4 z-30 flex flex-col gap-2 items-end pointer-events-none">
            {/* Save Scale — admin/owner only, visible when photo swatches are in use */}
            {tierInfo.tier === "admin" && hasPhotoColors && (
              <button
                onClick={handleSaveScale}
                className="pointer-events-auto text-xs px-3 py-1.5 rounded-lg border border-stone-400 bg-white/90 text-stone-700 shadow hover:bg-stone-50 transition-colors whitespace-nowrap"
                title="Save current scale as the calibrated default for these photo yarns"
              >
                Save Scale
              </button>
            )}

            {/* Update Catalog — admin/owner only */}
            {onUpdateCatalog && tierInfo.tier === "admin" && (
              <button
                onClick={onUpdateCatalog}
                disabled={updateCatalogBusy}
                className="pointer-events-auto text-xs px-3 py-1.5 rounded-lg border border-amber-500 bg-amber-50/95 text-amber-800 shadow hover:bg-amber-100 disabled:opacity-50 disabled:cursor-wait transition-colors whitespace-nowrap"
                title="Update catalog default colors for this design"
              >
                {updateCatalogBusy ? "Updating\u2026" : "Update Catalog"}
              </button>
            )}

            {/* Request colorway (primary) — hidden when onRequestColorway is not provided */}
            {onRequestColorway && (
              tierInfo.pendingApproval ? (
                <p className="pointer-events-auto text-xs px-3 py-2 text-amber-800 bg-amber-50/95 rounded-lg border border-amber-200 shadow whitespace-nowrap">
                  Request &amp; save unlock once we&apos;ve approved you
                </p>
              ) : tierInfo.tier === "demo" ? (
                <SignInLink
                  className="pointer-events-auto text-xs px-4 py-2 rounded-lg bg-stone-900 text-white shadow hover:bg-stone-700 transition-colors whitespace-nowrap"
                >
                  Sign in to request this colourway
                </SignInLink>
              ) : (
                <button
                  onClick={onRequestColorway}
                  className="pointer-events-auto text-xs px-4 py-2 rounded-lg bg-stone-900 text-white shadow hover:bg-stone-700 transition-colors whitespace-nowrap"
                >
                  Request colorway
                </button>
              )
            )}

            {/* Save colorway (secondary) — only for approved users */}
            {canSave && onSave && (
              <button
                onClick={onSave}
                className="pointer-events-auto text-xs px-4 py-2 rounded-lg border border-stone-800 bg-white/90 text-stone-900 shadow hover:bg-stone-50 transition-colors whitespace-nowrap"
              >
                Save colorway
              </button>
            )}

            {/* Order sheet: instructions + download */}
            {onDownloadOrderSheet && (
              <div className="pointer-events-auto flex flex-col gap-1.5 items-end">
                {onAdditionalInstructionsChange && (
                  <div className="w-52">
                    <label className="block text-[10px] font-medium text-stone-500 mb-0.5">
                      Additional Instructions (optional)
                    </label>
                    <textarea
                      rows={2}
                      value={additionalInstructions ?? ""}
                      onChange={(e) => onAdditionalInstructionsChange(e.target.value)}
                      placeholder="Fringe, serge edges, dye notes…"
                      className="w-full rounded-md border border-stone-300 bg-white/95 px-2 py-1 text-xs text-stone-800 placeholder:text-stone-400 focus:outline-none focus:ring-1 focus:ring-stone-400 resize-none shadow"
                    />
                  </div>
                )}
                <button
                  onClick={onDownloadOrderSheet}
                  disabled={orderSheetBusy}
                  className="text-xs px-3 py-1.5 rounded-lg border border-stone-400 bg-white/90 text-stone-700 shadow hover:bg-stone-50 disabled:opacity-50 disabled:cursor-wait transition-colors whitespace-nowrap"
                >
                  {orderSheetBusy ? "Generating\u2026" : "Save Order Sheet"}
                </button>
              </div>
            )}

            {/* Admin: download source file */}
            {tierInfo.tier === "admin" && sourceBmpUrl && (() => {
              const fileType = sourceBmpUrl.toLowerCase().endsWith(".ctf") ? "CTF" : "BMP";
              const url = sourceBmpUrl.startsWith("https://")
                ? sourceBmpUrl
                : `https://uwlukzcyobewtvtwahzs.supabase.co/storage/v1/object/public/user-designs/${sourceBmpUrl}`;
              return (
                <a
                  href={url}
                  download
                  title={`Download source ${fileType} file`}
                  className="pointer-events-auto text-xs px-3 py-1.5 rounded-lg border border-stone-400 bg-white/90 text-stone-700 shadow hover:bg-stone-50 transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <DownloadSourceIcon />
                  Download {fileType}
                </a>
              );
            })()}
          </div>
        )}

        {/* Mobile floating edit pill — undo/redo · zoom · crop/reset */}
        {layout === "mobile" && !isLoading && !colorwayLoading && !hideEditPill && (
          <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-30 flex items-center rounded-xl bg-white shadow-[0px_2px_12px_0px_#301a1f14] overflow-hidden">
            <PillButton label="Undo" onClick={onUndo} disabled={!canUndo}><UndoIcon /></PillButton>
            <PillButton label="Redo" onClick={onRedo} disabled={!canRedo}><RedoIcon /></PillButton>
            <PillDivider />
            <PillButton label="Zoom out" onClick={() => handleZoomSlider(Math.max(1, zoom - 0.25))} disabled={zoom <= 1}><ZoomOutIcon /></PillButton>
            <PillButton label="Zoom in" onClick={() => handleZoomSlider(Math.min(4, zoom + 0.25))} disabled={zoom >= 4}><ZoomInIcon /></PillButton>
            <PillDivider />
            {onToggleCrop && (
              <PillButton label="Crop" onClick={onToggleCrop} active={isCropping}><CropIcon className="w-5 h-5" /></PillButton>
            )}
            <PillButton label="Reset" onClick={onReset} disabled={!hasChanges}><ResetIcon /></PillButton>
          </div>
        )}
      </div>

      {/* Bottom toolbar — desktop only */}
      <div className={`h-10 shrink-0 ${layout === "mobile" ? "hidden" : "flex"} items-center gap-1 px-2 bg-white border-t border-stone-200`}>
        {/* Left: Undo/Redo/Reset */}
        <div className="flex items-center gap-1 flex-1">
          <button
            onClick={onUndo}
            disabled={!canUndo}
            title="Undo (Ctrl+Z)"
            className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <UndoIcon /> Undo
          </button>
          <button
            onClick={onRedo}
            disabled={!canRedo}
            title="Redo (Ctrl+Y)"
            className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            <RedoIcon /> Redo
          </button>
          <button
            onClick={onReset}
            disabled={!hasChanges}
            className="flex items-center gap-1 text-xs px-2 py-1 rounded border border-stone-200 hover:bg-stone-100 disabled:opacity-30 disabled:cursor-not-allowed transition-colors"
          >
            Reset
          </button>
          {onToggleCrop && (
            <button
              onClick={onToggleCrop}
              title="Crop tool"
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded border transition-colors ${
                isCropping
                  ? "border-stone-700 bg-stone-800 text-white hover:bg-stone-700"
                  : "border-stone-200 text-stone-600 hover:bg-stone-100"
              }`}
            >
              <CropIcon className="w-3.5 h-3.5" /> Crop
            </button>
          )}
        </div>

        {/* Centre: Flat/Textured toggle + tuning sliders.
            Sliders are always in the DOM so toggling never shifts other toolbar items.
            invisible + pointer-events-none hides them visually while preserving layout. */}
        <TextureToggle
          enabled={textureEnabled}
          onToggle={onToggleTexture}
        />
        <div className={`flex items-center gap-1 shrink-0 pl-1 border-l border-stone-200 ${textureEnabled ? "" : "invisible pointer-events-none"}`}>
          <span className="text-xs text-stone-500 whitespace-nowrap">Knot size</span>
          <input
            type="range"
            min={0.25}
            max={1}
            step={0.05}
            value={knotSlider}
            onChange={(e) => setKnotSlider(parseFloat(e.target.value))}
            className="w-20 accent-stone-700"
            aria-label="Knot size"
          />
          <span className="w-10 text-right text-xs text-stone-500 tabular-nums">
            {tileMultiplier.toFixed(2)}×
          </span>
        </div>
        {hasPhotoColors && (
          <div className="flex items-center gap-1 shrink-0 pl-1 border-l border-stone-200">
            <span className="text-xs text-stone-500 whitespace-nowrap">Swatch Scale</span>
            <input
              type="range"
              min={0.1}
              max={3.0}
              step={0.05}
              value={swatchScale}
              onChange={(e) => setSwatchScale(parseFloat(e.target.value))}
              className="w-20 accent-stone-700"
              aria-label="Swatch scale"
            />
            <input
              type="number"
              min={0.1}
              max={3.0}
              step={0.05}
              value={swatchScale}
              onChange={(e) => setSwatchScale(e.target.value === "" ? swatchScale : parseFloat(e.target.value))}
              onBlur={(e) => {
                const v = parseFloat(e.target.value);
                if (!isNaN(v)) setSwatchScale(Math.min(3.0, Math.max(0.1, v)));
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
              }}
              className="w-14 text-xs text-stone-700 tabular-nums border border-stone-200 rounded px-1 py-0.5 text-right"
              aria-label="Swatch scale value"
            />
          </div>
        )}

        {/* Right: Zoom controls */}
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => handleZoomSlider(Math.max(1, zoom - 0.1))}
            className="text-xs w-5 h-5 flex items-center justify-center rounded hover:bg-stone-100 text-stone-600"
            aria-label="Zoom out"
          >
            −
          </button>
          <input
            type="range"
            min={1}
            max={4}
            step={0.1}
            value={zoom}
            onChange={(e) => handleZoomSlider(parseFloat(e.target.value))}
            className="w-20 accent-stone-700"
            aria-label="Zoom level"
          />
          <button
            onClick={() => handleZoomSlider(Math.min(4, zoom + 0.1))}
            className="text-xs w-5 h-5 flex items-center justify-center rounded hover:bg-stone-100 text-stone-600"
            aria-label="Zoom in"
          >
            +
          </button>
          <span className="w-8 text-right text-xs text-stone-500 tabular-nums">
            {zoom.toFixed(1)}×
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── TextureToggle ────────────────────────────────────────────────────────────

function TextureToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  const [loading, setLoading] = useState(false);

  async function handleClick() {
    if (enabled) {
      // Turning off is instant
      onToggle();
      return;
    }
    // Turning on: preload textures first (no-op if already cached)
    setLoading(true);
    try {
      await textureShader.load("422");
    } finally {
      setLoading(false);
    }
    onToggle();
  }

  return (
    <button
      onClick={handleClick}
      disabled={loading}
      title={enabled ? "Switch to flat rendering" : "Apply wool texture overlay"}
      className={`flex items-center gap-1 text-xs px-2 py-1 rounded border transition-colors disabled:cursor-wait ${
        enabled
          ? "border-stone-700 bg-stone-800 text-white hover:bg-stone-700"
          : "border-stone-200 text-stone-600 hover:bg-stone-100"
      }`}
    >
      {loading && <SpinnerIcon className="w-3 h-3 animate-spin shrink-0" />}
      {enabled ? "Textured" : "Flat"}
    </button>
  );
}

function SpinnerIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" d="M12 3a9 9 0 109 9" />
    </svg>
  );
}

function DownloadSourceIcon() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M7 10l5 5 5-5M12 15V3" />
    </svg>
  );
}

function UndoIcon() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 15L3 9m0 0l6-6M3 9h12a6 6 0 010 12h-3" />
    </svg>
  );
}

function RedoIcon() {
  return (
    <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 15l6-6m0 0l-6-6m6 6H9a6 6 0 000 12h3" />
    </svg>
  );
}

function CropIcon({ className }: { className?: string }) {
  return (
    <svg className={className ?? "w-3.5 h-3.5"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 2v4M6 6H2m4 0h10a2 2 0 012 2v10m0 4v-4m0 0h4m-4 0H8a2 2 0 01-2-2V6" />
    </svg>
  );
}

// ─── Mobile edit pill helpers ────────────────────────────────────────────────

function PillButton({
  label,
  onClick,
  disabled,
  active,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`flex items-center justify-center size-11 transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
        active ? "bg-cb-action text-white" : "text-cb-primary active:bg-cb-page"
      }`}
    >
      {children}
    </button>
  );
}

function PillDivider() {
  return <div className="w-px h-5 bg-cb-border-default shrink-0" />;
}

function ZoomOutIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M8 11h6M21 21l-4.3-4.3" />
    </svg>
  );
}

function ZoomInIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <circle cx="11" cy="11" r="7" />
      <path strokeLinecap="round" d="M11 8v6M8 11h6M21 21l-4.3-4.3" />
    </svg>
  );
}

function ResetIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v5h5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.05 13A9 9 0 106 5.3L3 8" />
    </svg>
  );
}
