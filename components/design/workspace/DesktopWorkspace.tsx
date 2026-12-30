"use client";

// ───────────────────────────────────────────────────────────────────────────
// Desktop recolour tool — new design (CarpetsBazaar_Ui · Tool · Manual Mode).
// Isolated from DesignViewer so the mobile rebuild and this desktop rebuild
// never touch the same file. Reuses the proven RecolorCanvas engine; keeps its
// own small recolour reducer for undo/redo.
//
// PR1 scope: Manual Mode — working canvas, Global-select colour list with real
// palette data, manual recolour via yarn picker, texture toggle, full chrome
// (stepper, breadcrumb, view switch, mode pill, edit controls, right panel).
// Regional Select, Auto/Ask-AI, knot-size wiring, reference, history, boards,
// compare and Request Colourway are laid out here and made functional in the
// follow-up PRs.
// ───────────────────────────────────────────────────────────────────────────

import React, { useEffect, useMemo, useReducer, useRef, useState } from "react";
import Link from "next/link";
import RecolorCanvas, {
  type RecolorCanvasHandle,
  type RegionFillDelta,
} from "@/components/design/RecolorCanvas";
import type { PaletteEntry, YarnOption } from "@/types";
import { hexToLab, deltaE } from "@/lib/color-match";
import HighlightOverlay from "./HighlightOverlay";
import ReferenceDialog, { type Reference } from "./ReferenceDialog";
import AutoPanel from "./AutoPanel";
import AskAiPanel from "./AskAiPanel";
import SubmissionForm from "@/components/design/SubmissionForm";
import SaveToBoard, { type SavePayload } from "./SaveToBoard";
import SharePopover from "./SharePopover";
import CompareView from "./CompareView";
import PaletteModal from "./PaletteModal";
import { ThreeDView } from "./RugViews";
import { RoomView, type RugPlacement } from "./RoomView";
import { SwatchRow, RoomColours, YourRugCard, SavedRooms } from "./RoomPanel";
import { RegionalPanel, type PickedRegion } from "./RegionalPanel";
import { MoodPanel, type Mood } from "./MoodPanel";
import { FilterPanel } from "./FilterPanel";
import { applyColourFilter, filterLabel, type FilterChoice } from "@/lib/colour-filters";
import { SizePanel, priceFor, type SizeChoice, type Finish } from "./SizePanel";
import { parseSizeLabel } from "@/lib/rug-sizing";
import { cartCall, cartAvailable, type Cart } from "@/lib/cart-bridge";
import { CartModal, CartToast } from "./CartModal";
import { ContactMenu } from "./ContactMenu";
import { CropOverlay, type CropRect } from "./CropOverlay";
import { roomColourName } from "./roomPhotos";
import type { WooProduct } from "@/lib/woo-product";
import { generateColorways, hashSeed } from "@/lib/workspace-colorways";
import { readCurrentRoom, readSavedRooms, setCurrentRoom, removeSavedRoom, prepareRoomFile, sampleRoomColours, type SavedRoom, type RoomColour } from "./roomPhotos";
import { renderPreview } from "./useDesignPixels";
import { useDesignPixels } from "./useDesignPixels";
import * as I from "./icons";

type ColorMap = Record<string, YarnOption | null>;
type RState = { current: ColorMap; past: ColorMap[]; future: ColorMap[] };
type RAction =
  | { type: "set"; hex: string; yarn: YarnOption | null }
  | { type: "setMany"; entries: Record<string, YarnOption | null> }
  | { type: "undo" }
  | { type: "redo" }
  | { type: "reset" };

function recolorReducer(state: RState, action: RAction): RState {
  switch (action.type) {
    case "set": {
      const next = { ...state.current, [action.hex]: action.yarn };
      return { current: next, past: [...state.past, state.current], future: [] };
    }
    case "setMany": {
      const next = { ...state.current, ...action.entries };
      return { current: next, past: [...state.past, state.current], future: [] };
    }
    case "undo": {
      if (state.past.length === 0) return state;
      const prev = state.past[state.past.length - 1];
      return {
        current: prev,
        past: state.past.slice(0, -1),
        future: [state.current, ...state.future],
      };
    }
    case "redo": {
      if (state.future.length === 0) return state;
      const [next, ...rest] = state.future;
      return { current: next, past: [...state.past, state.current], future: rest };
    }
    case "reset":
      return { current: {}, past: [...state.past, state.current], future: [] };
    default:
      return state;
  }
}

// ── Friendly colour name from a hex (fallback until authored region names exist)
function nameFromHex(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16);
  const g = parseInt(hex.slice(3, 5), 16);
  const b = parseInt(hex.slice(5, 7), 16);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const d = max - min;
  if (d < 18) return l > 0.75 ? "Linen" : l > 0.5 ? "Stone" : l > 0.28 ? "Slate" : "Charcoal";
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h = (h * 60 + 360) % 360;
  if (h < 20 || h >= 345) return l < 0.45 ? "Rust" : "Blush";
  if (h < 45) return l < 0.5 ? "Clay" : "Sand";
  if (h < 70) return "Ochre";
  if (h < 160) return l < 0.45 ? "Fern" : l < 0.6 ? "Sage" : "Moss";
  if (h < 200) return "Teal";
  if (h < 250) return l > 0.6 ? "Sky" : "Mist";
  if (h < 290) return "Iris";
  return "Mauve";
}

type Props = {
  designId: string;
  design: { name: string; width: number; height: number; palette: PaletteEntry[] };
  imageUrl: string;
  yarns: YarnOption[];
  initialColorMap: Record<string, YarnOption | null>;
  /** Region fills from a saved colourway (?colorway=…), replayed once the canvas is ready. */
  savedRegionFills?: { seedX: number; seedY: number; newYarnId: string; newYarnCode?: string; material?: string }[];
  yarnLibraryName: string;
  customerName?: string;
  /** Website product matched by the design's SKU — drives price + Place Order on the mood screen. */
  product?: WooProduct | null;
  websiteUrl?: string;
  /** Open straight in the Colour Studio (full editor) instead of "Pick a mood". */
  startInStudio?: boolean;
};

export default function DesktopWorkspace({
  designId,
  design,
  imageUrl,
  yarns,
  initialColorMap,
  savedRegionFills = [],
  yarnLibraryName,
  customerName,
  product = null,
  websiteUrl,
  startInStudio = false,
}: Props) {
  const canvasRef = useRef<RecolorCanvasHandle>(null);

  const [state, dispatch] = useReducer(
    recolorReducer,
    initialColorMap,
    (init): RState => ({ current: { ...init }, past: [], future: [] })
  );
  const colorMap = state.current;

  const [selectedHex, setSelectedHex] = useState<string | null>(null);
  const [textureOn, setTextureOn] = useState(true);
  const [knotSize, setKnotSize] = useState(0.65);
  const [mode, setMode] = useState<"manual" | "auto" | "ask">("manual");
  const [locked, setLocked] = useState<Set<string>>(new Set());
  const [highlightHex, setHighlightHex] = useState<string | null>(null);
  const [reference, setReference] = useState<Reference | null>(null);
  const [refDialog, setRefDialog] = useState(false);
  const [ready, setReady] = useState(false);
  const [requestOpen, setRequestOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [compareOpen, setCompareOpen] = useState(false);
  const [compareChosen, setCompareChosen] = useState<Set<string>>(new Set());
  const [view, setView] = useState<"top" | "3d" | "room">("top");
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  // While the tool covers the page, the app's floating "Report a problem" pill hides
  // (it would sit on the panel's buttons); our help buttons bottom-left call it instead.
  useEffect(() => {
    document.body.dataset.desktopTool = "1";
    return () => { delete document.body.dataset.desktopTool; };
  }, []);

  // Steps bar slides away once the person starts working; the top edge or
  // the small step chip brings it back.
  const [stepsHidden, setStepsHidden] = useState(false);

  // Customise has three screens: "Pick a mood" (frame 3) first, "Size & finish" (frame 3a)
  // after Select Size, and the Colour Studio (frames 4–17) from the banner.
  const [screen, setScreen] = useState<"mood" | "size" | "studio">(startInStudio ? "studio" : "mood");
  const [moodId, setMoodId] = useState("original");
  // Filters (frame 28): one adjustment at a time, applied on top of the selected colourway.
  const [filter, setFilter] = useState<FilterChoice | null>(null);
  // Default size: 8×10 when the product has it, else the first size.
  const defaultSizeIndex = useMemo(() => {
    const i = product?.sizes.findIndex((s) => { const d = parseSizeLabel(s.label); return d?.w === 8 && d?.l === 10; }) ?? -1;
    return i >= 0 ? i : 0;
  }, [product]);
  const [sizeChoice, setSizeChoice] = useState<SizeChoice>({ kind: "standard", index: defaultSizeIndex });
  const [finish, setFinish] = useState<Finish>({ edge: "with fringe", edgeNote: "", antiSkid: false });
  // The website cart, through the embed bridge (cb-studio-cart-bridge.php).
  const [cart, setCart] = useState<Cart | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartBusy, setCartBusy] = useState(false);
  const [cartError, setCartError] = useState<string | null>(null);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const [contactOpen, setContactOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const openCart = async () => {
    const c = cart ?? (await cartDo("get", {}));
    if (c) setCartOpen(true);
  };
  const [cartPreviews, setCartPreviews] = useState<Record<string, { image: string | null; cols: string[] }>>({});
  const bridgeRef = useRef<boolean | null>(null);
  const cartDo = async (action: Parameters<typeof cartCall>[0], payload: Record<string, unknown>) => {
    setCartBusy(true); setCartError(null);
    try { const c = await cartCall(action, payload); setCart(c); return c; }
    catch (e) { const msg = e instanceof Error ? e.message : "Cart error"; setCartError(msg); if (action === "add") setOrderNote(msg); return null; }
    finally { setCartBusy(false); }
  };
  const goTop = (url: string) => {
    if (window.top && window.top !== window) { try { window.top.location.href = url; } catch { window.open(url, "_blank", "noopener"); } }
    else window.location.href = url;
  };
  const [placing, setPlacing] = useState(false);
  const [orderNote, setOrderNote] = useState<string | null>(null);

  // Crop / zoom: a viewport over the rug, preview only (frame 13).
  const [viewport, setViewport] = useState<CropRect | null>(null);
  const [cropDraft, setCropDraft] = useState<CropRect | null>(null);

  // Rug box: measured from the stage and given explicit pixels, so it always
  // fills the available height and the engine redraws once per resize burst
  // (browser zoom fires many resize events in quick succession).
  const stageRef = useRef<HTMLDivElement>(null);
  const [rugBox, setRugBox] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    let t: ReturnType<typeof setTimeout> | null = null;
    const fit = () => {
      const cs = getComputedStyle(el);
      const w = el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      const h = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (w <= 0 || h <= 0) return;
      const vp = viewport;
      const aspect = (design.width * (vp?.w ?? 1)) / (design.height * (vp?.h ?? 1));
      let bw = h * aspect, bh = h;
      if (bw > w) { bw = w; bh = w / aspect; }
      setRugBox((prev) => (prev && Math.abs(prev.w - bw) < 1 && Math.abs(prev.h - bh) < 1 ? prev : { w: Math.floor(bw), h: Math.floor(bh) }));
    };
    const ro = new ResizeObserver(() => {
      if (t) clearTimeout(t);
      t = setTimeout(fit, 150);
    });
    ro.observe(el);
    fit();
    return () => { ro.disconnect(); if (t) clearTimeout(t); };
  }, [design.width, design.height, stepsHidden, viewport, screen]);
  const stepsTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideStepsSoon = (ms: number) => {
    if (stepsTimer.current) clearTimeout(stepsTimer.current);
    stepsTimer.current = setTimeout(() => setStepsHidden(true), ms);
  };
  const showSteps = () => {
    if (stepsTimer.current) clearTimeout(stepsTimer.current);
    setStepsHidden(false);
  };

  // History: schemes applied in this session, kept per design in localStorage.
  type Scheme = { id: string; label: string; yarnIds: Record<string, string>; source: string };
  const historyKey = `cb:schemes:${designId}`;
  const [schemes, setSchemes] = useState<Scheme[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);

  // Regional Select: fill one connected area at a time with a chosen yarn.
  const [panelTab, setPanelTab] = useState<"global" | "regional">("global");
  const [fillYarn, setFillYarn] = useState<YarnOption | null>(null);
  const [fills, setFills] = useState<RegionFillDelta[]>([]);
  const [regionNote, setRegionNote] = useState<string | null>(null);
  // Region picked before a colour (Figma 199:31573): seed point kept until a yarn is chosen.
  const [pickedRegion, setPickedRegion] = useState<(PickedRegion & { x: number; y: number }) | null>(null);
  const [hoverRegion, setHoverRegion] = useState<{ hex: string; x: number; y: number } | null>(null);
  const [fillToast, setFillToast] = useState<string | null>(null);

  // In my room: photo kept on the device, rug placement, colours found in the photo.
  const [roomPhoto, setRoomPhoto] = useState<string | null>(null);
  const [savedRooms, setSavedRooms] = useState<SavedRoom[]>([]);
  const [placement, setPlacement] = useState<RugPlacement | null>(null);
  const [roomPins, setRoomPins] = useState<RoomColour[]>([]);

  useEffect(() => {
    const t = setTimeout(() => {
      const cur = readCurrentRoom();
      setRoomPhoto(cur);
      setSavedRooms(readSavedRooms());
      if (cur) sampleRoomColours(cur).then(setRoomPins);
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const applyRoom = (full: string, thumb: string) => {
    setSavedRooms(setCurrentRoom(full, thumb));
    setRoomPhoto(full);
    setPlacement(null);
    setRoomPins([]);
    sampleRoomColours(full).then(setRoomPins);
  };
  const chooseRoomFile = async (f: File | undefined) => {
    if (!f) return;
    const prepared = await prepareRoomFile(f);
    if (prepared) applyRoom(prepared.full, prepared.thumb);
  };

  // Palette rows: real colours, sorted by coverage (biggest area first).
  const rows = useMemo(
    () =>
      [...design.palette]
        .filter((e) => e.percentage >= 0.5)
        .sort((a, b) => b.percentage - a.percentage),
    [design.palette]
  );

  const swatchHex = (hex: string) => colorMap[hex]?.hex ?? hex;

  // Human names for the rug's colours: hue family + lightness qualifier,
  // numbered only if two colours would still share a name.
  const rowNames = useMemo(() => {
    const names = new Map<string, string>();
    const counts = new Map<string, number>();
    const base = rows.map((r) => {
      const n = nameFromHex(r.hex);
      const L = hexToLab(r.hex).L;
      const q = L > 78 ? "Pale " : L < 38 ? "Deep " : "";
      const full = `${q}${n}`;
      counts.set(full, (counts.get(full) ?? 0) + 1);
      return { hex: r.hex, full };
    });
    const seen = new Map<string, number>();
    for (const b of base) {
      if ((counts.get(b.full) ?? 0) > 1) {
        const i = (seen.get(b.full) ?? 0) + 1;
        seen.set(b.full, i);
        names.set(b.hex, `${b.full} ${i}`);
      } else names.set(b.hex, b.full);
    }
    return names;
  }, [rows]);
  const rowName = (hex: string) => rowNames.get(hex) ?? nameFromHex(hex);

  const libraryYarns = useMemo(() => {
    const inLib = yarns.filter((y) => y.library === yarnLibraryName);
    return inLib.length > 0 ? inLib : yarns;
  }, [yarns, yarnLibraryName]);

  const nearestYarn = (hex: string): YarnOption | null => {
    const t = hexToLab(hex);
    let best: YarnOption | null = null, bestD = Infinity;
    for (const y of libraryYarns) { const d = deltaE(t, hexToLab(y.hex)); if (d < bestD) { bestD = d; best = y; } }
    return best;
  };

  const applyYarn = (hex: string, yarn: YarnOption) => {
    if (locked.has(hex)) return;
    dispatch({ type: "set", hex, yarn });
  };

  const toggleLock = (hex: string) => {
    const next = new Set(locked);
    if (next.has(hex)) next.delete(hex);
    else next.add(hex);
    setLocked(next);
  };

  const selectRow = (hex: string) => {
    const next = selectedHex === hex ? null : hex;
    setSelectedHex(next);
    setHighlightHex(next);
  };

  // Reference photo → recolour. Pair rug colours and photo colours by
  // lightness rank so the design's value structure survives, then snap each
  // photo colour to the nearest yarn in the library. One undo step.
  const applyReference = (ref: Reference) => {
    setReference(ref);
    setRefDialog(false);
    const L = (hex: string) => hexToLab(hex).L;
    const rug = rows.map((r) => r.hex).filter((h) => !locked.has(h)).sort((a, b) => L(a) - L(b));
    const photo = [...ref.swatches].sort((a, b) => L(a.hex) - L(b.hex));
    if (rug.length === 0 || photo.length === 0) return;
    const entries: Record<string, YarnOption | null> = {};
    rug.forEach((hex, i) => {
      const target = photo[Math.round((i / Math.max(1, rug.length - 1)) * (photo.length - 1))];
      const tLab = hexToLab(target.hex);
      let best: YarnOption | null = null;
      let bestD = Infinity;
      for (const y of libraryYarns) {
        const d = deltaE(tLab, hexToLab(y.hex));
        if (d < bestD) { bestD = d; best = y; }
      }
      if (best) entries[hex] = best;
    });
    dispatch({ type: "setMany", entries });
    recordScheme({ ...colorMap, ...entries }, "reference");
  };

  const clearReference = () => setReference(null);

  const switchTab = (tab: "global" | "regional") => {
    setPanelTab(tab);
    setSelectedHex(null);
    setHighlightHex(null);
    setRegionNote(null);
    setPickedRegion(null);
    setHoverRegion(null);
  };

  /** Design-pixel coordinates + the colour under a pointer event on the rug box. */
  const rugPoint = (e: React.PointerEvent | React.MouseEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    let fx = (e.clientX - r.left) / r.width, fy = (e.clientY - r.top) / r.height;
    if (viewport) { fx = viewport.x + fx * viewport.w; fy = viewport.y + fy * viewport.h; }
    const pxs = nativePixels ?? smallPixels;
    if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1 || !pxs) return null;
    const sx = Math.floor(fx * pxs.width), sy = Math.floor(fy * pxs.height);
    const i = (sy * pxs.width + sx) * 4;
    if (pxs.data[i + 3] < 200) return null;
    const hex = "#" + [0, 1, 2].map((k) => pxs.data[i + k].toString(16).padStart(2, "0")).join("");
    if (!rows.some((row) => row.hex === hex)) return null;
    return { hex, x: Math.floor(fx * design.width), y: Math.floor(fy * design.height), cx: e.clientX - r.left, cy: e.clientY - r.top, sx, sy };
  };

  /** 36px crop of the design around a point, for the region slot. */
  const regionThumb = (sx: number, sy: number) => {
    const pxs = nativePixels ?? smallPixels;
    if (!pxs) return null;
    const size = Math.max(18, Math.round(pxs.width / 12)), c = document.createElement("canvas"); c.width = c.height = 72;
    const ctx = c.getContext("2d"); if (!ctx) return null;
    const src = document.createElement("canvas"); src.width = pxs.width; src.height = pxs.height;
    src.getContext("2d")?.putImageData(new ImageData(new Uint8ClampedArray(pxs.data), pxs.width, pxs.height), 0, 0);
    ctx.drawImage(src, sx - size / 2, sy - size / 2, size, size, 0, 0, 72, 72);
    return c.toDataURL();
  };

  const onRugClickCapture = (e: React.MouseEvent) => {
    if (pan.current?.moved) { e.stopPropagation(); e.preventDefault(); pan.current = null; return; }
    if (panelTab !== "regional" || view !== "top" || fillYarn) return;
    const p = rugPoint(e);
    if (!p) return;
    if (locked.has(p.hex)) { setRegionNote(`${rowName(p.hex)} is locked — unlock it to fill that area.`); return; }
    setRegionNote(null);
    setPickedRegion({ hex: p.hex, name: `${rowName(p.hex)} area`, thumb: regionThumb(p.sx, p.sy), x: p.x, y: p.y });
  };

  const pickFillYarn = (y: YarnOption | null) => {
    setFillYarn(y);
    if (y && pickedRegion) {
      canvasRef.current?.replayRegionFill(pickedRegion.x, pickedRegion.y, y);
      setPickedRegion(null);
    }
  };

  const onRegionFill = (d: RegionFillDelta) => {
    if (locked.has(d.originalHex)) {
      // Locked colour: revert immediately and explain.
      canvasRef.current?.undoRegionFill();
      setRegionNote(`${rowName(d.originalHex)} is locked — unlock it to fill that area.`);
      return;
    }
    setRegionNote(null);
    setFills((f) => [...f, d]);
    if (!replaying.current) setRedoFills([]);
    setFillToast(`${rowName(d.originalHex)} area is now ${d.yarn.name}`);
  };

  useEffect(() => {
    if (!fillToast) return;
    const t = setTimeout(() => setFillToast(null), 4000);
    return () => clearTimeout(t);
  }, [fillToast]);

  // Area fills undone with the Undo button are kept here so Redo can replay them.
  const [redoFills, setRedoFills] = useState<RegionFillDelta[]>([]);
  const replaying = useRef(false);
  const undoLastFill = () => {
    const last = fills[fills.length - 1];
    if (canvasRef.current?.undoRegionFill()) {
      setFills((f) => f.slice(0, -1));
      if (last) setRedoFills((r) => [...r, last]);
    }
  };
  const redoLastFill = () => {
    const last = redoFills[redoFills.length - 1];
    if (!last) return;
    setRedoFills((r) => r.slice(0, -1));
    replaying.current = true;
    canvasRef.current?.replayRegionFill(last.seedX, last.seedY, last.yarn);
    replaying.current = false;
  };

  const clearFills = () => {
    canvasRef.current?.clearRegionFills();
    setFills([]);
    setRedoFills([]);
  };

  const canUndo = state.past.length > 0 || fills.length > 0;
  const canRedo = state.future.length > 0 || redoFills.length > 0;
  const handleUndo = () => (fills.length ? undoLastFill() : dispatch({ type: "undo" }));
  const handleRedo = () => (redoFills.length ? redoLastFill() : dispatch({ type: "redo" }));
  const [resetAsk, setResetAsk] = useState(false);
  const handleReset = () => {
    setViewport(null); setCropDraft(null); dispatch({ type: "reset" }); clearFills(); };
  const resetIsNoop = state.past.length === 0 && fills.length === 0 && !viewport;

  // Keyboard: Ctrl/⌘+Z undo · Ctrl/⌘+Shift+Z or Ctrl+Y redo (not while typing).
  const keyHandlers = useRef({ undo: handleUndo, redo: handleRedo });
  useEffect(() => { keyHandlers.current = { undo: handleUndo, redo: handleRedo }; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) { e.preventDefault(); keyHandlers.current.undo(); }
      else if ((k === "z" && e.shiftKey) || k === "y") { e.preventDefault(); keyHandlers.current.redo(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const smallPixels = useDesignPixels(imageUrl, design.width, design.height);
  // Full-resolution copy for naming the area under the pointer (the fill runs at native resolution).
  const nativePixels = useDesignPixels(imageUrl, design.width, design.height, design.width);

  // A highlight belongs to Manual · Global · Top view; clear it when leaving.
  const changeMode = (m: typeof mode) => { setMode(m); setHighlightHex(null); };
  const changeView = (v: typeof view) => { setView(v); setHighlightHex(null); if (v === "room" && panelTab === "regional") switchTab("global"); };

  const yarnById = useMemo(() => new Map(yarns.map((y) => [y.id, y])), [yarns]);

  // ── Draft autosave: everything in progress is kept per design in this browser and
  // restored after a refresh or an iframe reload. Explicit Save (boards) is separate.
  type Draft = {
    v: 1; at: number; moodId: string; filter?: FilterChoice | null; mode: typeof mode; panelTab: typeof panelTab; screen: typeof screen;
    yarnIds: Record<string, string | null>;
    fills: { seedX: number; seedY: number; yarnId: string; code: string; library?: string }[];
    locked: string[]; knotSize: number; textureOn: boolean; sizeChoice: SizeChoice; finish: Finish;
  };
  const draftKey = `cb:draft:${designId}`;
  const DRAFT_TTL = 30 * 24 * 3600 * 1000;
  const draftRestored = useRef(false);
  const [resumeBar, setResumeBar] = useState(false);
  const readDraft = (): Draft | null => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return null;
      const d = JSON.parse(raw) as Draft;
      if (d.v !== 1 || Date.now() - d.at > DRAFT_TTL) { localStorage.removeItem(draftKey); return null; }
      return d;
    } catch { return null; }
  };
  // Restore once the canvas is ready (region fills need it). A saved-colourway link wins over a draft.
  useEffect(() => {
    if (!ready || draftRestored.current) return;
    draftRestored.current = true;
    if (savedRegionFills.length > 0 || Object.keys(initialColorMap).length > 0) return;
    const d = readDraft();
    if (!d) return;
    // Applied on the next tick so the restore doesn't cascade inside the ready effect.
    const t0 = setTimeout(() => {
    const entries: Record<string, YarnOption | null> = {};
    for (const [hex, id] of Object.entries(d.yarnIds)) entries[hex] = id ? (yarnById.get(id) ?? null) : null;
    if (Object.keys(entries).length) dispatch({ type: "setMany", entries });
    setMoodId(d.moodId);
    setFilter(d.filter ?? null);
    setLocked(new Set(d.locked));
    setKnotSize(d.knotSize);
    setTextureOn(d.textureOn);
    setSizeChoice(d.sizeChoice);
    setFinish(d.finish);
    setMode(d.mode);
    setPanelTab(d.panelTab);
    setScreen(d.screen);
    for (const f of d.fills) {
      const y = yarnById.get(f.yarnId) ?? yarns.find((x) => x.code === f.code && (!f.library || x.library === f.library));
      if (y) canvasRef.current?.replayRegionFill(f.seedX, f.seedY, y);
    }
    setResumeBar(true);
    setTimeout(() => setResumeBar(false), 10000);
    }, 0);
    return () => clearTimeout(t0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  // Save (debounced) whenever the work changes; a pristine state clears the draft.
  useEffect(() => {
    if (!ready || !draftRestored.current) return;
    const t = setTimeout(() => {
      const yarnIds: Record<string, string | null> = {};
      let changed = false;
      for (const [hex, y] of Object.entries(colorMap)) { yarnIds[hex] = y?.id ?? null; if (y) changed = true; }
      const pristine = !changed && fills.length === 0 && locked.size === 0 && moodId === "original" && !filter && knotSize === 0.65 && textureOn
        && sizeChoice.kind === "standard" && sizeChoice.index === defaultSizeIndex && finish.edge === "with fringe" && !finish.edgeNote && !finish.antiSkid;
      try {
        if (pristine) { localStorage.removeItem(draftKey); return; }
        const d: Draft = {
          v: 1, at: Date.now(), moodId, filter, mode, panelTab, screen, yarnIds,
          fills: fills.map((f) => ({ seedX: f.seedX, seedY: f.seedY, yarnId: f.yarn.id, code: f.yarn.code, library: f.yarn.library ?? undefined })),
          locked: [...locked], knotSize, textureOn, sizeChoice, finish,
        };
        localStorage.setItem(draftKey, JSON.stringify(d));
      } catch { /* storage unavailable: nothing to do */ }
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, colorMap, fills, locked, moodId, filter, knotSize, textureOn, sizeChoice, finish, mode, panelTab, screen]);
  const startFresh = () => {
    try { localStorage.removeItem(draftKey); } catch {}
    setResumeBar(false);
    handleReset();
    setLocked(new Set()); setMoodId("original"); setFilter(null); setKnotSize(0.65); setTextureOn(true);
    setSizeChoice({ kind: "standard", index: defaultSizeIndex });
    setFinish({ edge: "with fringe", edgeNote: "", antiSkid: false });
  };

  useEffect(() => {
    // Deferred so the read happens after mount, not during render.
    const t = setTimeout(() => {
      try {
        const raw = localStorage.getItem(historyKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Scheme[];
          if (Array.isArray(parsed)) setSchemes(parsed.slice(0, 6));
        }
      } catch { /* ignore */ }
      setHistoryLoaded(true);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [historyKey]);

  useEffect(() => {
    if (!historyLoaded) return;
    try { localStorage.setItem(historyKey, JSON.stringify(schemes)); } catch { /* quota */ }
  }, [schemes, historyKey, historyLoaded]);

  const recordScheme = (map: Record<string, YarnOption | null>, source: string) => {
    const yarnIds: Record<string, string> = {};
    for (const r of rows) { const y = map[r.hex]; if (y) yarnIds[r.hex] = y.id; }
    const key = JSON.stringify(yarnIds);
    setSchemes((prev) => {
      if (prev[0] && JSON.stringify(prev[0].yarnIds) === key) return prev;
      const n = prev.length + 1;
      return [{ id: `${Date.now()}`, label: `Scheme ${n}`, yarnIds, source }, ...prev].slice(0, 6);
    });
  };

  const schemeMap = (sc: Scheme): Record<string, YarnOption | null> => {
    const m: Record<string, YarnOption | null> = {};
    for (const r of rows) {
      const y = sc.yarnIds[r.hex] ? yarnById.get(sc.yarnIds[r.hex]) : undefined;
      m[r.hex] = locked.has(r.hex) ? colorMap[r.hex] ?? null : y ?? null;
    }
    return m;
  };

  const restoreScheme = (sc: Scheme) => dispatch({ type: "setMany", entries: schemeMap(sc) });
  const restoreOriginal = () => {
    const entries: Record<string, YarnOption | null> = {};
    for (const r of rows) entries[r.hex] = locked.has(r.hex) ? colorMap[r.hex] ?? null : initialColorMap[r.hex] ?? null;
    dispatch({ type: "setMany", entries });
  };

  const nowKey = JSON.stringify(Object.fromEntries(rows.filter((r) => colorMap[r.hex]).map((r) => [r.hex, colorMap[r.hex]!.id])));
  const originalKey = JSON.stringify(Object.fromEntries(rows.filter((r) => initialColorMap[r.hex]).map((r) => [r.hex, initialColorMap[r.hex]!.id])));
  const nowIsSaved = schemes.some((sc) => JSON.stringify(sc.yarnIds) === nowKey) || nowKey === originalKey;

  // Save the current look as a SavedColorway (same format the live viewer writes).
  const saveColorway = async ({ folderId, name }: SavePayload) => {
    const globalMap: Record<string, { hex: string; yarnCode: string; yarnId: string; material?: string; renderType?: "shader" | "photo"; swatchImageUrl?: string | null }> = {};
    for (const [hex, y] of Object.entries(colorMap)) {
      if (!y) continue;
      globalMap[hex] = { hex: y.hex, yarnCode: y.code, yarnId: y.id, material: y.library ?? undefined, renderType: y.renderType, swatchImageUrl: y.swatchImageUrl };
    }
    const regionFills = fills.map((f) => ({
      seedX: f.seedX, seedY: f.seedY, originalColor: f.originalHex,
      newHex: f.yarn.hex, newYarnCode: f.yarn.code, newYarnId: f.yarn.id,
      material: f.yarn.library ?? undefined, renderType: f.yarn.renderType, swatchImageUrl: f.yarn.swatchImageUrl,
    }));
    const stamp = new Date().toLocaleDateString(undefined, { day: "numeric", month: "short" });
    const res = await fetch("/api/colorways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        designId,
        name: `${name} · ${stamp}`,
        operations: { globalMap, regionFills },
        folderId,
        snapshotDataUrl: canvasRef.current?.getSnapshot(1200, "jpeg", 0.85) ?? null,
      }),
    });
    if (res.status === 401) throw new Error("Sign in to save");
    if (!res.ok) {
      const d = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(d.error ?? "Save failed");
    }
    setSavedToast(folderId ? "Saved to your board" : "Saved");
    setTimeout(() => setSavedToast(null), 2500);
  };

  // Replay region fills from a saved colourway once the canvas is ready.
  const replayed = useRef(false);
  useEffect(() => {
    if (!ready || replayed.current || savedRegionFills.length === 0) return;
    replayed.current = true;
    for (const f of savedRegionFills) {
      const y = yarnById.get(f.newYarnId) ?? yarns.find((x) => x.code === f.newYarnCode && (!f.material || x.library === f.material));
      if (y) canvasRef.current?.replayRegionFill(f.seedX, f.seedY, y);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Share: save the current look (name "Shared") and link straight to it.
  const createShareLink = async () => {
    const globalMap: Record<string, unknown> = {};
    for (const [hex, y] of Object.entries(colorMap)) {
      if (!y) continue;
      globalMap[hex] = { hex: y.hex, yarnCode: y.code, yarnId: y.id, material: y.library ?? undefined, renderType: y.renderType, swatchImageUrl: y.swatchImageUrl };
    }
    const regionFills = fills.map((f) => ({
      seedX: f.seedX, seedY: f.seedY, originalColor: f.originalHex,
      newHex: f.yarn.hex, newYarnCode: f.yarn.code, newYarnId: f.yarn.id,
      material: f.yarn.library ?? undefined, renderType: f.yarn.renderType, swatchImageUrl: f.yarn.swatchImageUrl,
    }));
    const res = await fetch("/api/colorways", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        designId,
        name: `${design.name} · shared`,
        operations: { globalMap, regionFills },
        folderId: null,
        snapshotDataUrl: canvasRef.current?.getSnapshot(1200, "jpeg", 0.85) ?? null,
      }),
    });
    if (res.status === 401) throw new Error("Sign in to share your colours");
    const d = (await res.json().catch(() => ({}))) as { colorway?: { id: string }; id?: string; error?: string };
    const id = d.colorway?.id ?? d.id;
    if (!res.ok || !id) throw new Error(d.error ?? "Couldn't create a link");
    return `${location.origin}/designs/${designId}?colorway=${id}&v=2`;
  };

  // Curated colourways for "Pick a mood": Original + three generated for this
  // design, seeded by its id so they are the same on every visit.
  const moods: Mood[] = useMemo(() => {
    if (rows.length === 0 || libraryYarns.length === 0) return [];
    const colsOf = (m: Record<string, YarnOption | null>) => rows.slice(0, 5).map((r) => m[r.hex]?.hex ?? r.hex);
    const out: Mood[] = [{ id: "original", name: "Original", map: Object.fromEntries(Object.entries(initialColorMap).filter(([, y]) => y)) as Record<string, YarnOption>, cols: colsOf(initialColorMap) }];
    const plan: { style: "slight" | "tone" | "full"; adj: string }[] = [
      { style: "slight", adj: "Sun-faded" }, { style: "tone", adj: "Coastal" }, { style: "full", adj: "Bold" },
    ];
    const seen = new Set<string>(["Original"]);
    plan.forEach((p, i) => {
      const [m] = generateColorways(p.style, 1, rows, initialColorMap, libraryYarns, new Set(), hashSeed(`${designId}:${p.style}:${i}`));
      if (!m) return;
      const dominant = m[rows[0].hex]?.hex ?? rows[0].hex;
      let name = `${p.adj} ${roomColourName(dominant)}`;
      if (seen.has(name)) name = `${name} ${i + 1}`;
      seen.add(name);
      out.push({ id: p.style, name, map: m, cols: colsOf(m) });
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows.length, libraryYarns.length, designId]);

  const selectMood = (m: Mood) => {
    setMoodId(m.id);
    applyScheme(filter ? applyColourFilter(filter, rows, m.map, libraryYarns) : m.map, "mood");
  };
  const moodName = moods.find((m) => m.id === moodId)?.name ?? "Original";
  const selectFilter = (f: FilterChoice | null) => {
    setFilter(f);
    const base = moods.find((m) => m.id === moodId)?.map ?? {};
    applyScheme(f ? applyColourFilter(f, rows, base, libraryYarns) : base, f ? "filter" : "mood");
  };
  const filterCols = useMemo(() => {
    const base = moods.find((m) => m.id === moodId)?.map ?? {};
    const after = filter ? applyColourFilter(filter, rows, base, libraryYarns) : base;
    const cols = (m: Record<string, YarnOption | null>) => rows.slice(0, 6).map((r) => m[r.hex]?.hex ?? r.hex);
    return { before: cols(base), after: cols(after) };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moods, moodId, filter, rows.length, libraryYarns.length]);
  const cartLine = () => {
    const last = cart?.items[cart.items.length - 1];
    return last ? `${last.colourway_name?.split(" · ")[0] || last.name}, ${last.size}` : design.name;
  };

  const addToCart = async () => {
    setOrderNote(null);
    if (!product) { setRequestOpen(true); return; }
    if (!customerName) { setOrderNote("Sign in to add to cart — your colourway is kept with it."); return; }
    setPlacing(true);
    try {
      const link = await createShareLink();
      const size = sizeChoice.kind === "standard" ? product.sizes[Math.min(sizeChoice.index, product.sizes.length - 1)] : null;
      const colourwayName = `${design.name} · ${moodName}${filter ? ` · ${filterLabel(filter)}` : ""}`;

      // Preferred: add to the website's cart in place through the embed bridge.
      if (bridgeRef.current == null) bridgeRef.current = await cartAvailable();
      if (bridgeRef.current) {
        const before = new Set((cart?.items ?? []).map((i) => i.key));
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
        const c = await cartDo("add", payload);
        if (!c) return; // the note carries the cart's reason
        const added = c.items.find((i) => !before.has(i.key)) ?? c.items[c.items.length - 1];
        if (added) {
          const image = canvasRef.current?.getSnapshot(600, "jpeg", 0.8) ?? null;
          setCartPreviews((m) => ({ ...m, [added.key]: { image, cols: moods.find((m2) => m2.id === moodId)?.cols ?? [] } }));
        }
        setCartOpen(true);
        return;
      }

      // Fallback (studio opened outside the website): hand over to the product page,
      // where size, finish and add-on are preselected and the colourway is remembered.
      const params = new URLSearchParams({ cb_colourway: link, cb_colourway_name: colourwayName });
      if (sizeChoice.kind === "custom") {
        params.set("cb_custom_w", String(sizeChoice.w));
        params.set("cb_custom_l", String(sizeChoice.l));
      } else if (size?.label && size.label !== "Standard") params.set("attribute_size", size.label);
      params.set("cb_edge", finish.edge);
      if (finish.edge === "custom edge" && finish.edgeNote.trim()) params.set("cb_edge_note", finish.edgeNote.trim());
      if (finish.antiSkid) params.set("cb_addon", "antiskid");
      goTop(`${product.permalink}${product.permalink.includes("?") ? "&" : "?"}${params.toString()}`);
    } catch (e) {
      setOrderNote(e instanceof Error ? e.message : "Couldn't start the order");
    } finally {
      setPlacing(false);
    }
  };

  // Crop / zoom helpers
  const zoomPct = viewport ? Math.round(100 / Math.max(viewport.w, viewport.h)) : 100;
  /** Zoom to pct, keeping the rug point `anchor` (0–1 fractions) under the same screen spot; defaults to the centre. */
  const setZoom = (pct: number, anchor?: { fx: number; fy: number }) => {
    const z = Math.min(400, Math.max(100, pct));
    if (z === 100) { setViewport(null); return; }
    const w = 1 / (z / 100);
    const cur = viewport ?? { x: 0, y: 0, w: 1, h: 1 };
    // anchor: fraction of the visible box (fx, fy) → fraction of the rug (rx, ry); keep it fixed on screen.
    const fx = anchor?.fx ?? 0.5, fy = anchor?.fy ?? 0.5;
    const rx = cur.x + fx * cur.w, ry = cur.y + fy * cur.h;
    const x = Math.min(Math.max(0, rx - fx * w), 1 - w), y = Math.min(Math.max(0, ry - fy * w), 1 - w);
    setViewport({ x, y, w, h: w });
  };
  /** Move the zoomed window by a screen delta (px) on the rug box. */
  const panBy = (dx: number, dy: number, box: DOMRect) => {
    setViewport((v) => {
      if (!v) return v;
      const x = Math.min(Math.max(0, v.x - (dx / box.width) * v.w), 1 - v.w);
      const y = Math.min(Math.max(0, v.y - (dy / box.height) * v.h), 1 - v.h);
      return { ...v, x, y };
    });
  };
  // Drag-to-pan while zoomed; a drag longer than 4px swallows the click so regions aren't picked by accident.
  const pan = useRef<{ x: number; y: number; moved: boolean; box: DOMRect } | null>(null);
  const [panning, setPanning] = useState(false);
  // Ctrl/⌘ + wheel (and trackpad pinch) zooms at the pointer. Native listener: React's onWheel is passive, so it can't stop the page scrolling.
  const rugBoxRef = useRef<HTMLDivElement>(null);
  const wheelState = useRef({ view, zoomPct, setZoom });
  useEffect(() => { wheelState.current = { view, zoomPct, setZoom }; });
  useEffect(() => {
    const el = rugBoxRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      const { view, zoomPct, setZoom } = wheelState.current;
      if (view !== "top" || !(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      setZoom(zoomPct + (e.deltaY < 0 ? 25 : -25), { fx: (e.clientX - r.left) / r.width, fy: (e.clientY - r.top) / r.height });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [screen, view]);
  const toggleCrop = () => {
    if (cropDraft) {
      // Apply: compose the draft with whatever is already shown.
      const v = viewport ?? { x: 0, y: 0, w: 1, h: 1 };
      const next = { x: v.x + cropDraft.x * v.w, y: v.y + cropDraft.y * v.h, w: cropDraft.w * v.w, h: cropDraft.h * v.h };
      setViewport(next.w > 0.999 && next.h > 0.999 ? null : next);
      setCropDraft(null);
    } else {
      setCropDraft({ x: 0.08, y: 0.08, w: 0.84, h: 0.84 });
    }
  };
  useEffect(() => {
    if (!cropDraft) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setCropDraft(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cropDraft]);

  // Snapshot of the live canvas for the 3D / room views; refreshed on changes.
  useEffect(() => {
    if (view === "top" || !ready) return;
    const t = setTimeout(() => setSnapshot(canvasRef.current?.getSnapshot(1400, "jpeg", 0.9) ?? null), 150);
    return () => clearTimeout(t);
  }, [view, ready, colorMap, textureOn, knotSize, fills.length]);

  // Suggested colours for the selected row: nearest library yarns.
  const suggested = useMemo(() => {
    if (!selectedHex) return [];
    const cur = colorMap[selectedHex];
    const t = hexToLab(cur?.hex ?? selectedHex);
    return libraryYarns
      .filter((y) => y.id !== cur?.id)
      .map((y) => ({ y, d: deltaE(t, hexToLab(y.hex)) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 14)
      .map((x) => x.y);
  }, [selectedHex, colorMap, libraryYarns]);

  const toggleCompare = (id: string) => {
    setCompareChosen((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id); else if (n.size < 3) n.add(id);
      return n;
    });
  };

  // Auto / Ask Ai hand back a full colour map; one undo step, and it joins History.
  const applyScheme = (map: Record<string, YarnOption>, source = "auto") => {
    const entries: Record<string, YarnOption | null> = {};
    for (const [hex, y] of Object.entries(map)) if (!locked.has(hex)) entries[hex] = y;
    dispatch({ type: "setMany", entries });
    recordScheme({ ...colorMap, ...entries }, source);
  };

  // Selected colour: suggested yarns + browse all (Figma 45:2445 / 45:2987),
  // rendered directly under the selected row.
  const suggestedPanel = (hex: string) =>
    selectedHex === hex && mode === "manual" && (
              <div className="shrink-0 flex flex-col gap-1.5">
                <div className="flex items-center justify-between pl-3 pr-1">
                  <p className="text-xs text-cb-secondary">Suggested Colours for <span className="text-cb-primary font-semibold">{colorMap[selectedHex]?.name ?? rowName(selectedHex)}</span></p>
                  <button className="text-xs text-cb-secondary hover:text-cb-primary" onClick={() => { setSelectedHex(null); setHighlightHex(null); }}>Done</button>
                </div>
                {locked.has(selectedHex) && (
                  <p className="text-xs text-cb-secondary mb-2 flex items-center gap-1.5">
                    <I.Lock width={12} height={12} /> This colour is locked. Unlock it in the list to change it.
                  </p>
                )}
                <div className={`grid grid-cols-7 gap-x-1 gap-y-2 ${locked.has(selectedHex) ? "opacity-40 pointer-events-none" : ""}`}>
                  {suggested.map((y) => {
                    const chosen = colorMap[selectedHex]?.id === y.id;
                    return (
                      <button key={y.id} title={`${y.name} · ${y.code}`} onClick={() => applyYarn(selectedHex, y)} className="flex flex-col items-center gap-1 min-w-0">
                        <span className={`relative size-9 rounded-full border ${chosen ? "border-2 border-cb-primary" : "border-black/10"}`} style={{ backgroundColor: y.hex }}>
                          {chosen && <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow"><I.Check width={14} height={14} /></span>}
                        </span>
                        <span className="text-[10px] text-cb-secondary truncate w-full text-center">{y.name}</span>
                      </button>
                    );
                  })}
                </div>
                <button
                  onClick={() => setPaletteOpen(true)}
                  disabled={locked.has(selectedHex)}
                  className={`mt-1.5 w-full h-9 rounded-lg text-[13px] font-semibold text-cb-primary flex items-center justify-center gap-2 disabled:opacity-40 ${paletteOpen ? "bg-cb-browse-open" : "bg-cb-browse hover:bg-cb-browse-open"}`}
                >
                  <I.LayoutGrid /> Browse all colours
                </button>
              </div>
            );

  const initial = (customerName || "You").trim().charAt(0).toUpperCase();

  return (
    <div className="fixed inset-0 z-40 bg-cb-page flex flex-col overflow-hidden font-sans text-cb-primary">
      {cartOpen && cart && (
        <CartModal
          cart={cart}
          busy={cartBusy}
          error={cartError}
          previews={cartPreviews}
          onQty={(key, qty) => void cartDo("qty", { key, quantity: qty })}
          onRemove={(key) => void cartDo("remove", { key })}
          onEdit={() => { setCartOpen(false); setScreen("size"); }}
          onNote={(key, note) => void cartDo("note", { key, note })}
          onCoupon={(code) => void cartDo("coupon", { code })}
          onRemoveCoupon={(code) => void cartDo("uncoupon", { code })}
          onCheckout={() => goTop(cart.checkout_url)}
          onRequestColourway={() => { setCartOpen(false); setRequestOpen(true); }}
          onKeepShopping={() => { setCartOpen(false); setCartToast(cartLine()); }}
          onClose={() => { setCartOpen(false); setCartToast(cartLine()); }}
        />
      )}
      {/* ── Progress stepper: 64 high (48 on short windows), side padding 120 ≥1440 / 48 below.
             Auto-hides while working; the top edge or the step chip brings it back. ── */}
      <div
        className={`shrink-0 bg-cb-surface border-b border-cb-border-default flex items-center gap-4 px-12 min-[1440px]:px-[120px] overflow-hidden transition-[height,opacity] duration-[450ms] ease-[cubic-bezier(.4,0,.2,1)] ${
          stepsHidden ? "h-0 opacity-0 border-b-0" : "h-16 [@media(max-height:859px)]:h-12 opacity-100"
        }`}
        onMouseLeave={() => hideStepsSoon(1200)}
      >
        <Step n={1} label="Choose a design" state="done" />
        <Line strong />
        <Step n={2} label="Customise" state={screen === "size" ? "done" : "current"} />
        <Line strong={screen === "size"} />
        <Step n={3} label="Pick a size" state={screen === "size" ? "current" : "upcoming"} />
        <Line />
        <Step n={4} label="Save and checkout" state="upcoming" />
        <button
          onClick={() => setHelpOpen((v) => !v)}
          onMouseDown={(e) => e.stopPropagation()}
          aria-label="Help"
          aria-expanded={helpOpen}
          className="ml-auto -mr-6 min-[1440px]:-mr-24 shrink-0 size-9 rounded-full bg-cb-help text-white text-[15px] font-semibold flex items-center justify-center hover:brightness-95"
        >
          ?
        </button>
      </div>
      {helpOpen && !stepsHidden && (
        <div className="absolute right-6 top-[60px] z-30">
          <ContactMenu
            placement="below-right"
            websiteUrl={websiteUrl}
            subject={`About ${design.name} · ${moodName}`}
            body={`Hi, I'm designing ${design.name} (${moodName}) in your Design Studio and have a question.\n\n`}
            onAiHelp={() => { if (screen === "studio") changeMode("ask"); else setScreen("studio"); }}
            onClose={() => setHelpOpen(false)}
          />
        </div>
      )}
      {stepsHidden && (
        <>
          <div className="absolute top-0 inset-x-0 h-2.5 z-50" onMouseEnter={showSteps} />
        </>
      )}

      {/* ── Workspace: canvas takes what the panel leaves; only the panel content scrolls ── */}
      <div className="flex-1 min-h-0 flex" onPointerDown={() => { if (!stepsHidden) hideStepsSoon(500); }}>
        {/* Canvas · padding 24 (16 narrow/short) · gaps 16 (12 short) */}
        <div className="flex-1 min-w-0 flex flex-col bg-cb-page relative p-4 min-[1024px]:p-6 [@media(max-height:859px)]:p-4 gap-4 [@media(max-height:859px)]:gap-3">
          {/* Toolbar · 40 high: breadcrumb left, views centred, Compare right */}
          <div className="relative flex items-center gap-3 h-10 shrink-0">
            {stepsHidden && (
              <button
                onClick={showSteps}
                className="shrink-0 bg-white shadow-card rounded-full pl-1.5 pr-2.5 h-8 text-xs font-semibold flex items-center gap-1.5 hover:bg-cb-page"
                title="Show steps"
              >
                <span className="size-5 rounded-full bg-cb-action text-white text-[11px] flex items-center justify-center">2</span>
                <span className="max-[1279px]:hidden">Customise</span>
                <I.ChevronDown width={12} height={12} />
              </button>
            )}
            <Link
              href="/designs"
              className="flex items-center gap-1.5 text-[13px] text-cb-secondary hover:text-cb-primary min-w-0 max-w-[28%]"
            >
              <I.ChevronLeft />
              <span className="font-medium max-[1279px]:hidden">All designs</span>
              <span className="text-cb-secondary max-[1279px]:hidden">/</span>
              <span className="font-semibold text-cb-primary truncate">{design.name}</span>
            </Link>
            <div className="absolute left-1/2 -translate-x-1/2 bg-cb-surface flex gap-0.5 items-center p-1 rounded-[20px]">
              <ViewTab active={view === "top"} icon={<I.LayoutGrid />} label="Top view" onClick={() => changeView("top")} />
              <ViewTab active={view === "3d"} icon={<I.Box />} label="3D view" onClick={() => changeView("3d")} disabled={!ready} />
              <ViewTab active={view === "room"} icon={<I.Sofa />} label="In my room" onClick={() => changeView("room")} disabled={!ready} />
            </div>
            <div className="ml-auto flex items-center gap-2 relative">
              {screen !== "studio" && (
                <button
                  onClick={() => setSaveOpen((v) => !v)}
                  className="bg-cb-surface flex gap-2 h-10 items-center px-4 rounded-[20px] text-[13px] font-medium text-cb-primary hover:bg-cb-surface-muted"
                >
                  <I.Heart /> Save
                </button>
              )}
              <div className={`flex h-10 items-center rounded-[20px] text-[13px] ${compareChosen.size ? "bg-cb-action text-white font-semibold" : "bg-cb-surface text-cb-primary font-medium"}`}>
                <button onClick={() => setCompareOpen(true)} className={`flex gap-2 h-full items-center pl-4 ${compareChosen.size ? "pr-2" : "pr-4 rounded-[20px] hover:bg-cb-surface-muted"}`}>
                  <I.Columns />
                  Compare ({compareChosen.size})
                </button>
                {compareChosen.size > 0 && (
                  <button onClick={() => setCompareChosen(new Set())} aria-label="Clear compare" className="h-full pl-1 pr-3.5 text-white/80 hover:text-white"><span className="text-base leading-none">×</span></button>
                )}
              </div>
              {screen !== "studio" && saveOpen && (
                <SaveToBoard
                  designName={design.name}
                  preview={smallPixels ? renderPreview(smallPixels, colorMap) : null}
                  onSave={saveColorway}
                  onClose={() => setSaveOpen(false)}
                />
              )}
            </div>
          </div>

          {/* Hint · 18 high */}
          <p className="text-center text-[13px] leading-[18px] text-cb-secondary shrink-0 h-[18px] truncate">
            {cropDraft
              ? "Drag the corners to crop what you see — press Crop again to apply, Esc to cancel"
              : screen === "size" && view === "top"
              ? "Pick a size — the price updates as you go"
              : screen === "mood" && view === "top"
              ? "Click on a colourway to preview it on the rug"
              : view === "top" && viewport && screen === "studio"
              ? "Drag to move around the rug · Ctrl + scroll to zoom where the pointer is"
              : view === "3d"
              ? "A perspective view of your rug as it is right now — drag to turn it"
              : view === "room"
              ? !roomPhoto
                ? "Upload a picture of your space to visualise."
                : !placement
                ? "Click the floor to place your rug, then drag it to move or pull a corner to resize."
                : roomPins.length
                ? "Your rug is in place. Pick a colour from your room to try it on the rug."
                : "Your rug is in the room. Drag it to move it, or pull a corner to resize."
              : mode === "auto"
              ? "Generate colour combinations for your carpet"
              : mode === "ask"
              ? "Describe a mood, a room or a photo — Ask Ai proposes a scheme you can apply"
              : panelTab === "regional"
              ? fillYarn
                ? <>Your brush is loaded with <span className="font-semibold text-cb-primary">{fillYarn.name}</span>. Click a region to fill it.</>
                : pickedRegion
                ? <>Now pick a colour for the <span className="font-semibold text-cb-primary">{pickedRegion.name}</span>.</>
                : "Click a region on the rug, or pick a colour first."
              : highlightHex
              ? "The white border defines the selected area"
              : "Pick a colour to change it wherever it appears across the whole carpet"}
          </p>

          {/* Rug stage · takes the height left over; rug centred, scales to fit, never cropped */}
          <div ref={stageRef} className="flex-1 min-h-0 relative flex items-center justify-center">
            <div
              className="relative overflow-hidden"
              ref={rugBoxRef}
              onClickCapture={onRugClickCapture}
              onPointerDown={(e) => {
                if (!viewport || view !== "top" || cropDraft || e.button !== 0) return;
                pan.current = { x: e.clientX, y: e.clientY, moved: false, box: e.currentTarget.getBoundingClientRect() };
              }}
              onPointerMove={(e) => {
                const d = pan.current;
                if (d && e.buttons === 1) {
                  const dx = e.clientX - d.x, dy = e.clientY - d.y;
                  if (!d.moved && Math.hypot(dx, dy) > 4) { d.moved = true; setPanning(true); e.currentTarget.setPointerCapture(e.pointerId); }
                  if (d.moved) { panBy(dx, dy, d.box); d.x = e.clientX; d.y = e.clientY; return; }
                }
                if (panelTab === "regional" && view === "top") { const p = rugPoint(e); setHoverRegion(p ? { hex: p.hex, x: p.cx, y: p.cy } : null); }
              }}
              onPointerUp={(e) => { if (pan.current?.moved) { setPanning(false); try { e.currentTarget.releasePointerCapture(e.pointerId); } catch {} } else pan.current = null; }}
              onPointerLeave={() => setHoverRegion(null)}
              style={{ ...(view === "room" ? { width: "100%", height: "100%" } : rugBox ? { width: rugBox.w, height: rugBox.h } : { height: "100%", aspectRatio: `${design.width} / ${design.height}`, maxWidth: "100%" }), cursor: viewport && view === "top" && !cropDraft ? (panning ? "grabbing" : "grab") : undefined }}
            >
            {cropDraft && view === "top" && <CropOverlay rect={cropDraft} onChange={setCropDraft} />}
            <div
              className={`absolute [&>div:first-child]:absolute [&>div:first-child]:inset-0 ${panning ? "" : "transition-[left,top,width,height] duration-300 ease-out"}`}
              style={{
                ...(viewport && view === "top"
                  ? { left: `${(-viewport.x / viewport.w) * 100}%`, top: `${(-viewport.y / viewport.h) * 100}%`, width: `${100 / viewport.w}%`, height: `${100 / viewport.h}%` }
                  : { inset: 0 }),
                ...(panelTab === "regional" && view === "top" && fillYarn ? { "--brush-cursor": brushCursor(fillYarn.hex) } : {}),
              } as React.CSSProperties}
              data-cursor={panelTab === "regional" && view === "top" ? "brush" : undefined}
            >
              <RecolorCanvas
                ref={canvasRef}
                imageUrl={imageUrl}
                width={design.width}
                height={design.height}
                palette={design.palette}
                colorMap={colorMap}
                selectedHex={selectedHex}
                onColorPick={(hex) => { setSelectedHex(hex); setHighlightHex(hex); }}
                textureEnabled={textureOn}
                designName={design.name}
                tileMultiplier={knotSize}
                mode={panelTab === "regional" ? "region" : "global"}
                fillYarn={fillYarn ?? undefined}
                onRegionFillDelta={onRegionFill}
                onRenderComplete={() => setReady(true)}
              />
              <HighlightOverlay
                imageUrl={imageUrl}
                width={design.width}
                height={design.height}
                hex={ready ? highlightHex : null}
              />
              {view === "3d" && <ThreeDView snapshot={snapshot} aspect={design.width / design.height} />}
              {view === "room" && (
                <RoomView
                  snapshot={snapshot}
                  aspect={design.width / design.height}
                  photo={roomPhoto}
                  placement={placement}
                  onPlacement={setPlacement}
                  pins={placement ? roomPins : []}
                  onChooseFile={chooseRoomFile}
                  hasSavedRooms={savedRooms.length > 0}
                />
              )}
              {!ready && (
                <div className="absolute inset-0 flex items-center justify-center text-cb-secondary text-sm">
                  Loading…
                </div>
              )}
            </div>
              {/* Region tooltip (199:31572) */}
              {panelTab === "regional" && view === "top" && hoverRegion && (
                <div
                  className="absolute z-20 pointer-events-none bg-cb-action text-white rounded-lg px-3 py-2 whitespace-nowrap"
                  style={{ left: hoverRegion.x + 18, top: hoverRegion.y + 18 }}
                >
                  <p className="text-[13px] leading-[18px] font-semibold">{rowName(hoverRegion.hex)} area</p>
                  <p className="text-xs leading-4">
                    {locked.has(hoverRegion.hex) ? "Locked" : fillYarn ? `Click to fill with ${fillYarn.name}` : "Click to select, or pick a colour"}
                  </p>
                </div>
              )}
            </div>
            {/* Fill toast (199:31589) */}
            {fillToast && (
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-20 bg-cb-action text-white rounded-xl h-12 pl-4 pr-3 flex items-center gap-3 shadow-pop">
                <span className="text-[13px] font-medium">{fillToast}</span>
                <button onClick={() => { undoLastFill(); setFillToast(null); }} className="text-[13px] font-semibold text-cb-undo hover:underline">Undo</button>
              </div>
            )}
          </div>

          {/* Controls · 48 each · mode switcher above the edit controls, 12 apart (Figma 107:4044) */}
          <div className="shrink-0 self-center flex flex-col items-center gap-3">
            {screen === "studio" && (
            <div className="bg-white shadow-bar flex gap-3 items-center h-[54px] px-[15px] rounded-lg">
              <ModeBtn active={mode === "manual"} icon={<I.Pencil />} label="Manual" onClick={() => changeMode("manual")} />
              <ModeBtn active={mode === "auto"} icon={<I.Wand />} label="Auto" onClick={() => changeMode("auto")} />
              <ModeBtn active={mode === "ask"} icon={<I.Sparkles />} label="Ask Ai" onClick={() => changeMode("ask")} />
            </div>
            )}
            <div className="bg-white shadow-bar flex gap-0.5 h-11 items-center px-1.5 rounded-lg">
              <IconBtn disabled={!canUndo} onClick={handleUndo} title="Undo (Ctrl+Z)"><I.Undo /></IconBtn>
              <IconBtn disabled={!canRedo} onClick={handleRedo} title="Redo (Ctrl+Shift+Z)"><I.Redo /></IconBtn>
              <span className="w-px h-5 bg-cb-border-default mx-0.5" />
              <TextBtn onClick={() => (resetIsNoop ? handleReset() : setResetAsk(true))}><I.RotateCcw /> Reset</TextBtn>
              <TextBtn onClick={toggleCrop} disabled={view !== "top"} active={!!cropDraft}><I.Crop /> Crop</TextBtn>
              <span className="w-px h-5 bg-cb-border-default mx-0.5" />
              <div className="flex gap-0.5 h-11 items-center">
                <IconBtn disabled={zoomPct <= 100 || view !== "top"} onClick={() => setZoom(zoomPct - 25)}><I.Minus /></IconBtn>
                <span className="text-[16px] leading-[18px] font-medium w-14 text-center">{zoomPct}%</span>
                <IconBtn disabled={zoomPct >= 400 || view !== "top"} onClick={() => setZoom(zoomPct + 25)}><I.Plus /></IconBtn>
              </div>
            </div>
          </div>

          {resumeBar && (
            <div className="absolute top-[72px] left-1/2 -translate-x-1/2 z-30 bg-cb-action text-white text-[13px] font-medium h-12 px-4 rounded-xl shadow-pop flex items-center gap-3 whitespace-nowrap">
              <I.Check />
              <span className="font-semibold">Picked up where you left off</span>
              <button onClick={startFresh} className="underline hover:no-underline">Start fresh</button>
              <button onClick={() => setResumeBar(false)} aria-label="Dismiss" className="text-white/70 hover:text-white text-base leading-none">×</button>
            </div>
          )}
          {resetAsk && (
            <div className="absolute inset-0 z-40 flex items-center justify-center bg-cb-action/50" onClick={() => setResetAsk(false)}>
              <div role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()} className="w-[300px] bg-cb-surface border border-cb-border-default rounded-2xl shadow-pop p-4 flex flex-col gap-3">
                <p className="text-[16px] font-semibold text-cb-primary">Start over?</p>
                <p className="text-[13px] leading-[18px] text-cb-secondary">This puts every colour back to the original {design.name}. Your saved designs stay on their boards.</p>
                <div className="flex gap-2 justify-end pt-1">
                  <button onClick={() => setResetAsk(false)} className="h-9 px-3.5 rounded-lg bg-white border border-cb-primary text-[13px] font-semibold text-cb-primary hover:bg-cb-page">Keep editing</button>
                  <button onClick={() => { setResetAsk(false); handleReset(); }} className="h-9 px-3.5 rounded-lg bg-cb-action text-white text-[13px] font-semibold hover:bg-cb-action-hover">Reset</button>
                </div>
              </div>
            </div>
          )}
          {cartToast && cart && <CartToast line={cartToast} onView={() => goTop(cart.cart_url)} onClose={() => setCartToast(null)} />}

          {/* Help buttons · 44px, 16 from the left and bottom of the canvas, 8 apart (screensize guide) */}
          <div className={`absolute left-4 z-10 flex flex-col gap-2 ${screen === "studio" ? "bottom-4" : "bottom-[97px]"}`}>
            <button onClick={() => window.dispatchEvent(new CustomEvent("cb:report-problem"))} title="Report a problem" aria-label="Report a problem" className="size-11 rounded-full bg-cb-action text-white flex items-center justify-center shadow-card hover:bg-cb-action-hover"><I.Bug width={18} height={18} /></button>
          </div>

          {/* Design Studio banner (16:2715) · mood and size screens */}
          {screen !== "studio" && (
            <div className="shrink-0 bg-cb-action rounded-lg px-8 h-[65px] flex items-center justify-between gap-6">
              <p className="text-white text-xl font-semibold truncate">Have something more specific in mind?</p>
              <button onClick={() => setScreen("studio")} className="shrink-0 h-[33px] w-[161px] rounded bg-white text-cb-primary text-sm font-semibold hover:bg-cb-page">Colour Studio</button>
            </div>
          )}
        </div>

        {/* Right panel */}
        <div className="w-[360px] min-[1280px]:w-[400px] min-[1440px]:w-[440px] shrink-0 bg-cb-surface border-l border-cb-border-default flex flex-col h-full">
          {/* Account bar */}
          {screen === "studio" && (
          <div className="relative h-16 shrink-0 border-b border-cb-border-default flex items-center gap-2 px-6">
            <div className="flex-1 flex items-center gap-2 min-w-0">
              <div className="size-7 rounded-full bg-cb-clay text-white flex items-center justify-center text-[13px] font-semibold shrink-0">
                {initial}
              </div>
              <span className="text-sm font-medium text-cb-primary truncate">
                {customerName || "Your design"}
              </span>
            </div>
            <button
              onClick={() => setSaveOpen((v) => !v)}
              aria-expanded={saveOpen}
              className="h-9 px-3.5 rounded-md border border-cb-primary bg-white text-[13px] font-semibold flex items-center gap-2 hover:bg-cb-surface"
            >
              Save <I.ChevronDown width={14} height={14} />
            </button>
            {saveOpen && (
              <SaveToBoard
                designName={design.name}
                preview={smallPixels ? renderPreview(smallPixels, colorMap) : null}
                onSave={saveColorway}
                onClose={() => setSaveOpen(false)}
              />
            )}
            {savedToast && (
              <div className="absolute right-6 top-[52px] z-40 bg-cb-action text-white text-[13px] font-medium h-12 px-4 rounded-xl shadow-pop flex items-center gap-2 min-w-[280px]">
                <I.Check /> {savedToast}
              </div>
            )}

            <button
              onClick={() => { setShareOpen((v) => !v); setSaveOpen(false); }}
              aria-expanded={shareOpen}
              className="h-9 px-3.5 rounded-md bg-cb-action text-white text-[13px] font-semibold flex items-center gap-2 hover:bg-cb-action-hover"
            >
              <I.Share /> Share
            </button>
            {shareOpen && (
              <SharePopover
                designName={design.name}
                getSnapshot={() => canvasRef.current?.getSnapshot(1600, "jpeg", 0.92) ?? null}
                createLink={createShareLink}
                onClose={() => setShareOpen(false)}
              />
            )}
          </div>

          )}

          {/* Panel content */}
          {screen === "size" && product ? (
            <SizePanel
              designName={design.name}
              moodName={moodName}
              product={product}
              choice={sizeChoice}
              onChoice={setSizeChoice}
              finish={finish}
              onFinish={setFinish}
              onBack={() => setScreen("mood")}
              onSaveForLater={() => setSaveOpen(true)}
              onAddToCart={addToCart}
              placing={placing}
              note={orderNote}
              onFeedback={() => setRequestOpen(true)}
            />
          ) : screen === "mood" ? (
            <MoodPanel
              designName={design.name}
              moods={moods}
              selectedId={moodId}
              onSelect={selectMood}
              product={product}
              price={product ? priceFor(product, sizeChoice, finish) : null}
              onSaveForLater={() => setSaveOpen(true)}
              onSelectSize={() => (product ? setScreen("size") : setRequestOpen(true))}
              placing={placing}
              note={orderNote}
              onFeedback={() => setRequestOpen(true)}
              filterName={filter ? filterLabel(filter) : null}
              filters={<FilterPanel value={filter} onChange={selectFilter} beforeCols={filterCols.before} afterCols={filterCols.after} moodName={moodName} />}
              describe={
                <AskAiPanel
                  designName={design.name}
                  rows={rows.map((r) => ({ hex: r.hex, name: rowName(r.hex), percentage: r.percentage }))}
                  colorMap={colorMap}
                  yarns={yarns}
                  locked={locked}
                  pixels={smallPixels}
                  onApply={(m) => { applyScheme(m, "ask-ai"); setMoodId("custom"); }}
                />
              }
            />
          ) : mode === "ask" ? (
            <AskAiPanel
              designName={design.name}
              rows={rows.map((r) => ({ hex: r.hex, name: rowName(r.hex), percentage: r.percentage }))}
              colorMap={colorMap}
              yarns={yarns}
              locked={locked}
              pixels={smallPixels}
              onApply={(m) => applyScheme(m, "ask-ai")}
            />
          ) : (
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain cb-scroll flex flex-col gap-3 pt-4 px-6">
            {mode === "auto" && (
              <AutoPanel
                rows={rows}
                colorMap={colorMap}
                yarns={yarns}
                defaultLibrary={libraryYarns[0]?.library ?? "Default"}
                locked={locked}
                pixels={smallPixels}
                onApply={applyScheme}
              />
            )}
            {mode === "manual" && (<>
            {/* Global / Regional tabs */}
            <div className="bg-cb-page flex gap-1 h-11 items-center p-1 rounded-[10px] shrink-0">
              {(["global", "regional"] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => switchTab(t)}
                  className={`flex-1 h-full flex items-center justify-center rounded-[7px] text-[13px] transition-colors ${
                    panelTab === t
                      ? "bg-white shadow-bar font-semibold text-cb-primary"
                      : "font-medium text-cb-secondary hover:text-cb-primary"
                  }`}
                >
                  {t === "global" ? "Global Select" : "Regional Select"}
                </button>
              ))}
            </div>

            {panelTab === "regional" && (
              <RegionalPanel
                rows={rows.map((r) => ({ hex: r.hex, name: rowName(r.hex), current: swatchHex(r.hex) }))}
                yarns={yarns}
                fillYarn={fillYarn}
                onFillYarn={pickFillYarn}
                region={pickedRegion}
                onClearRegion={() => setPickedRegion(null)}
                yarnForRow={(hex) => colorMap[hex] ?? nearestYarn(hex)}
                note={regionNote}
                fillsCount={fills.length}
                onUndoLast={undoLastFill}
                onClearAll={clearFills}
              />
            )}

            {panelTab === "global" && view === "room" && (<>
            {roomPhoto && !placement ? (
              <YourRugCard
                designName={design.name}
                preview={smallPixels ? renderPreview(smallPixels, colorMap) : null}
                colours={rows.slice(0, 6).map((r) => swatchHex(r.hex))}
                onPlace={() => setPlacement({ x: 0.5, y: 0.76, w: 0.78 })}
              />
            ) : (<>
              <div className="flex flex-col gap-0.5 shrink-0">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-semibold text-cb-primary">Colours in this rug</p>
                  <p className="text-xs text-cb-secondary">{rows.length}</p>
                </div>
                <p className="text-[13px] text-cb-secondary">Tap a colour to find it on the rug. Lock any you want to keep.</p>
              </div>
              <SwatchRow
                rows={rows.map((r) => ({ hex: r.hex, name: colorMap[r.hex]?.name ?? rowName(r.hex) }))}
                swatchHex={swatchHex}
                selected={selectedHex}
                locked={locked}
                onSelect={selectRow}
              />
              {placement && (
                <RoomColours
                  pins={roomPins}
                  targetName={selectedHex && !locked.has(selectedHex) ? (colorMap[selectedHex]?.name ?? rowName(selectedHex)) : null}
                  onPick={(hex) => { if (!selectedHex) return; const y = nearestYarn(hex); if (y) applyYarn(selectedHex, y); }}
                />
              )}
            </>)}
            </>)}

            {panelTab === "global" && view !== "room" && (<>

            {/* Colours in this rug */}
            <div className="flex flex-col gap-0.5 shrink-0">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-cb-primary">Colours in this rug</p>
                <p className="text-xs text-cb-secondary">{rows.length}</p>
              </div>
              <p className="text-[13px] text-cb-secondary">
                Tap a colour to find it on the rug. Lock any you want to keep.
              </p>
            </div>

            {/* Colour list */}
            <div className="flex flex-col gap-0.5 shrink-0">
              {rows.map((entry) => {
                const sel = selectedHex === entry.hex;
                const isLocked = locked.has(entry.hex);
                const isShown = highlightHex === entry.hex;
                const expanded = sel && mode === "manual";
                return (
                  <div
                    key={entry.hex}
                    className={expanded ? "rounded-[10px] bg-cb-page border-[1.5px] border-cb-row-border pl-3 pr-2 py-2.5 flex flex-col gap-3 shrink-0" : "contents"}
                  >
                  <div
                    className={`group flex gap-3 items-center cursor-pointer ${
                      expanded ? "h-9 px-0" : `h-12 pl-2.5 pr-2 rounded-[10px] ${sel ? "bg-cb-surface-selected" : "hover:bg-cb-surface-muted"}`
                    }`}
                    onClick={() => selectRow(entry.hex)}
                  >
                    <span
                      className="size-7 rounded-full border border-cb-border-default shrink-0"
                      style={{ backgroundColor: swatchHex(entry.hex) }}
                    />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-cb-primary truncate">
                        {colorMap[entry.hex]?.name ?? rowName(entry.hex)}
                      </p>
                      <p className="text-xs text-cb-secondary truncate">
                        {colorMap[entry.hex] ? `${colorMap[entry.hex]!.code} · ` : ""}
                        {entry.percentage.toFixed(1)}%
                      </p>
                    </div>
                    <div className="flex gap-0.5 items-center shrink-0">
                      <button
                        className={`size-8 rounded-lg flex items-center justify-center hover:bg-cb-surface-muted ${
                          isShown ? "bg-cb-surface-selected text-cb-primary" : "text-cb-secondary"
                        }`}
                        onClick={(e) => { e.stopPropagation(); setHighlightHex(isShown ? null : entry.hex); }}
                        aria-label={isShown ? "Stop highlighting" : "Show on rug"}
                        aria-pressed={isShown}
                        title={isShown ? "Stop highlighting" : "Show where this colour is"}
                      >
                        <I.Eye />
                      </button>
                      <button
                        className={`size-8 rounded-lg flex items-center justify-center hover:bg-cb-surface-muted ${
                          isLocked ? "bg-cb-surface-selected text-cb-primary" : "text-cb-secondary"
                        }`}
                        onClick={(e) => { e.stopPropagation(); toggleLock(entry.hex); }}
                        aria-label={isLocked ? "Unlock colour" : "Lock colour"}
                        aria-pressed={isLocked}
                        title={isLocked ? "Unlock — allow changes" : "Lock — keep this colour"}
                      >
                        {isLocked ? <I.Lock /> : <I.LockOpen />}
                      </button>
                    </div>
                  </div>
                  {suggestedPanel(entry.hex)}
                  </div>
                );
              })}
            </div>

            </>)}

            <div className="h-px bg-cb-border-default shrink-0" />
            </>)}

            {/* Rug settings · not shown in Regional Select (199:31174 fills the panel) */}
            {!(mode === "manual" && panelTab === "regional") && (<>
            <SettingRow title="Texture" sub="Show the woven yarn">
              <Switch on={textureOn} onToggle={() => setTextureOn((v) => !v)} />
            </SettingRow>
            <div className="h-px bg-cb-border-default shrink-0" />
            <SettingRow title="Knot size" sub="Finer knots give sharper detail">
              <div className="bg-white border border-cb-border-default flex h-9 items-center p-0.5 rounded-lg">
                <IconBtn onClick={() => setKnotSize((v) => Math.max(0.3, +(v - 0.05).toFixed(2)))}><I.Minus /></IconBtn>
                <span className="text-[13px] font-medium w-[76px] text-center">{knotSize.toFixed(2)}</span>
                <IconBtn onClick={() => setKnotSize((v) => Math.min(1.5, +(v + 0.05).toFixed(2)))}><I.Plus /></IconBtn>
              </div>
            </SettingRow>
            <div className="h-px bg-cb-border-default shrink-0" />
            <SettingRow title="Reference" sub={reference ? "Colours applied from your photo" : "Match colours to a photo"}>
              {reference ? (
                <div className="flex items-center gap-2">
                  <img src={reference.preview} alt="" className="size-9 rounded-lg object-cover border border-cb-border-default" />
                  <div className="flex gap-0.5">
                    {reference.swatches.slice(0, 5).map((s) => (
                      <span key={s.hex} className="size-3.5 rounded-full border border-black/10" style={{ backgroundColor: s.hex }} />
                    ))}
                  </div>
                  <button onClick={() => setRefDialog(true)} className="text-xs font-semibold text-cb-primary hover:underline">Change</button>
                  <button onClick={clearReference} className="text-xs text-cb-secondary hover:text-cb-primary">Clear</button>
                </div>
              ) : (
                <button
                  onClick={() => setRefDialog(true)}
                  className="bg-white border border-cb-border-default h-9 px-3.5 rounded-lg text-[13px] font-semibold flex items-center gap-2 hover:bg-cb-page"
                >
                  <I.ImageUp /> Upload
                </button>
              )}
            </SettingRow>
            <div className="h-px bg-cb-border-default shrink-0" />

            {/* History */}
            <div className="shrink-0 pb-4">
              <div className="flex items-center justify-between mb-2.5">
                <p className="text-[13px] font-semibold">History</p>
                {!nowIsSaved && (
                  <button onClick={() => recordScheme(colorMap, "manual")} className="text-xs font-semibold text-cb-primary hover:underline">
                    Save current
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <HistoryStrip label="Now" current cols={rows.slice(0, 6).map((r) => swatchHex(r.hex))} />
                {schemes.map((sc) => {
                  const m = schemeMap(sc);
                  return (
                    <HistoryStrip
                      key={sc.id}
                      label={sc.label}
                      cols={rows.slice(0, 6).map((r) => m[r.hex]?.hex ?? r.hex)}
                      onClick={() => restoreScheme(sc)}
                    />
                  );
                })}
                <HistoryStrip
                  label="Original"
                  cols={rows.slice(0, 6).map((r) => initialColorMap[r.hex]?.hex ?? r.hex)}
                  onClick={restoreOriginal}
                />
              </div>
            </div>

            </>)}

            {view === "room" && panelTab === "global" && (
              <SavedRooms
                rooms={savedRooms}
                currentFull={roomPhoto}
                onPick={(r) => applyRoom(r.full, r.thumb)}
                onRemove={(id) => setSavedRooms(removeSavedRoom(id))}
              />
            )}
          </div>
          )}

          {paletteOpen && selectedHex && (
            <PaletteModal
              targetName={rowName(selectedHex)}
              targetHex={colorMap[selectedHex]?.hex ?? selectedHex}
              currentYarnId={colorMap[selectedHex]?.id ?? null}
              yarns={yarns}
              defaultLibrary={libraryYarns[0]?.library ?? "Default"}
              onPick={(y) => applyYarn(selectedHex, y)}
              onClose={() => setPaletteOpen(false)}
            />
          )}

          {compareOpen && (
            <CompareView
              pixels={smallPixels}
              rows={rows}
              now={colorMap}
              schemes={schemes.map((sc) => ({ id: sc.id, label: sc.label, map: schemeMap(sc) }))}
              chosen={compareChosen}
              onToggle={toggleCompare}
              onUse={(m) => dispatch({ type: "setMany", entries: m })}
              onClose={() => setCompareOpen(false)}
            />
          )}

          {requestOpen && (
            <SubmissionForm
              designId={designId}
              designName={design.name}
              palette={design.palette}
              colorMap={colorMap}
              getSnapshot={() => canvasRef.current?.getSnapshot(1200, "jpeg", 0.85) ?? null}
              onClose={() => setRequestOpen(false)}
            />
          )}

          {refDialog && (
            <ReferenceDialog
              colourCount={rows.length}
              onClose={() => setRefDialog(false)}
              onApply={applyReference}
            />
          )}

          {/* Order bar (frame 25): Contact Us + Add to Cart, or View cart (n) once something is in it */}
          {screen === "studio" && mode !== "ask" && (
            <div className="relative h-20 shrink-0 border-t border-cb-border-default flex items-center gap-3 px-6">
              {contactOpen && (
                <ContactMenu
                  websiteUrl={websiteUrl}
                  subject={`About ${design.name} · ${moodName}`}
                  body={`Hi, I'm designing ${design.name} (${moodName}) in your Design Studio and have a question.\n\n`}
                  onAiHelp={() => changeMode("ask")}
                  onClose={() => setContactOpen(false)}
                />
              )}
              <button
                onClick={() => setContactOpen((v) => !v)}
                aria-expanded={contactOpen}
                className={`flex-1 h-12 rounded-lg border border-cb-primary text-sm font-semibold text-cb-primary hover:bg-cb-page ${contactOpen ? "bg-cb-surface-selected" : ""}`}
              >
                Contact Us
              </button>
              {cart && cart.count > 0 ? (
                <button onClick={() => void openCart()} className="flex-1 h-12 rounded-lg bg-cb-action text-white text-sm font-semibold hover:bg-cb-action-hover">
                  View cart ({cart.count})
                </button>
              ) : (
                <button
                  onClick={() => (product ? setScreen("size") : setRequestOpen(true))}
                  className="flex-1 h-12 rounded-lg bg-cb-action text-white text-sm font-semibold hover:bg-cb-action-hover"
                >
                  {product ? "Add to Cart" : "Request quote"}
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Brush cursor with the bristles in the picked yarn colour (Figma 199:31118). Hotspot at the tip. */
function brushCursor(hex: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 44 44"><path d="M32.5 4.4a3.5 3.5 0 0 1 5 5l-6.7 6.7a1 1 0 0 0 0 1.2l1.6 1.6a4 4 0 0 1 0 5.7l-1.6 1.6a1 1 0 0 1-1.2 0L15.8 12.2a1 1 0 0 1 0-1.2l1.6-1.6a4 4 0 0 1 5.7 0l1.6 1.6a1 1 0 0 0 1.2 0z" fill="#fff" stroke="#301B1F" stroke-width="2.3" stroke-linejoin="round"/><path d="M16.8 13.3c-3 4.5-6.6 5.8-11.5 7.3-1.2.4-1.6 1.8-.8 2.7l10.6 10.6c.9.9 2.4.5 2.8-.7 1.5-4.9 2.8-8.5 7.3-11.5z" fill="${hex}" stroke="#301B1F" stroke-width="2.3" stroke-linejoin="round"/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}") 3 29, crosshair`;
}

/* ── small presentational pieces ─────────────────────────────────────────── */

function Step({ n, label, state }: { n: number; label: string; state: "done" | "current" | "upcoming" }) {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div
        className={`size-7 rounded-full flex items-center justify-center text-[13px] leading-[18px] font-semibold ${
          state === "upcoming" ? "border border-cb-border-default text-cb-secondary" : "bg-cb-action text-white"
        }`}
      >
        {state === "done" ? <I.Check /> : n}
      </div>
      <span
        className={`text-sm leading-5 ${
          state === "current" ? "font-semibold text-cb-primary" : state === "done" ? "font-medium text-cb-primary" : "text-cb-secondary"
        }`}
      >
        {label}
      </span>
    </div>
  );
}

function Line({ strong }: { strong?: boolean }) {
  return <span className={`flex-1 h-px min-w-2 ${strong ? "bg-cb-primary" : "bg-cb-border-default"}`} />;
}


function ViewTab({ active, icon, label, disabled, onClick }: { active?: boolean; icon: React.ReactNode; label: string; disabled?: boolean; onClick?: () => void }) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`flex gap-1.5 h-8 items-center px-3.5 rounded-2xl text-[13px] whitespace-nowrap ${
        active ? "bg-cb-action text-white font-semibold" : "text-cb-primary font-medium hover:bg-cb-page"
      } ${disabled ? "opacity-45 cursor-not-allowed" : ""}`}
      title={disabled ? "Loading…" : undefined}
    >
      {icon}
      {label}
    </button>
  );
}

function ModeBtn({ active, icon, label, onClick }: { active?: boolean; icon: React.ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`flex gap-2 items-center h-[30px] px-3 rounded text-[16px] leading-[18px] font-medium ${
        active ? "bg-cb-page text-cb-primary" : "text-cb-primary hover:bg-cb-surface-muted"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}



function IconBtn({ children, onClick, disabled, title }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; title?: string }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`size-8 rounded-lg flex items-center justify-center text-cb-primary hover:bg-cb-page ${
        disabled ? "opacity-35 cursor-not-allowed hover:bg-transparent" : ""
      }`}
    >
      {children}
    </button>
  );
}

function TextBtn({ children, onClick, disabled, active }: { children: React.ReactNode; onClick?: () => void; disabled?: boolean; active?: boolean }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`h-9 px-3.5 rounded-lg flex items-center gap-2 text-[16px] leading-[18px] font-semibold text-cb-primary hover:bg-cb-page ${active ? "bg-cb-surface-selected" : ""} ${
        disabled ? "opacity-35 cursor-not-allowed hover:bg-transparent" : ""
      }`}
    >
      {children}
    </button>
  );
}

function SettingRow({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3 items-center shrink-0 min-h-[46px]">
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-semibold text-cb-primary">{title}</p>
        <p className="text-xs text-cb-secondary">{sub}</p>
      </div>
      {children}
    </div>
  );
}

function HistoryStrip({
  label,
  cols,
  current,
  onClick,
}: {
  label: string;
  cols: string[];
  current?: boolean;
  onClick?: () => void;
}) {
  const strip = (
    <div className={`h-9 flex rounded-lg overflow-hidden ${current ? "border-2 border-cb-primary" : "border border-cb-border-default"}`}>
      {cols.map((c, i) => <span key={i} className="flex-1" style={{ backgroundColor: c }} />)}
    </div>
  );
  const text = <span className={`text-xs ${current ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>{label}</span>;
  return onClick ? (
    <button onClick={onClick} className="flex flex-col gap-1 text-left group" title={`Go back to ${label}`}>
      <span className="block rounded-lg group-hover:ring-2 group-hover:ring-cb-primary/40">{strip}</span>
      {text}
    </button>
  ) : (
    <div className="flex flex-col gap-1">{strip}{text}</div>
  );
}

function Switch({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      role="switch"
      aria-checked={on}
      className={`w-10 h-6 rounded-full p-[3px] transition-colors ${on ? "bg-cb-action" : "bg-cb-toggle-off"}`}
    >
      <span className={`block size-[18px] rounded-full bg-white transition-transform ${on ? "translate-x-4" : ""}`} />
    </button>
  );
}
