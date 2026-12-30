"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CanvasZone from "./MobileCanvas";
import ColorSheet, { colourName } from "./ColorSheet";
import RegionalSheet from "./RegionalSheet";
import { isLimitedTier } from "@/types";
import type { WooProduct } from "@/lib/woo-product";
import type { RegionSelection } from "./MobileRecolorCanvas";
import BottomSheet from "./BottomSheet";
import type { RecolorCanvasHandle, RegionFillDelta, RegionUndoDelta } from "./MobileRecolorCanvas";
import type { CropRect } from "../CropOverlay";
import type { DesignDetail, PaletteEntry, TierInfo, YarnOption } from "@/types";

// ─── MobileStudio ───────────────────────────────────────────────────────────
// Canvas-first mobile layout (Figma "Option 2 · Mobile version"). The rug fills
// the screen; chrome lives in thin bars and on-demand sheets. Rendered by
// DesignViewer behind `lg:hidden` (phones + tablets to 1023, per the dev guide);
// desktop (>=1024) keeps its own three-column layout.
//
// PR1 scope: the shell + Colours flow. Tapping a colour opens the existing
// colour picker; the other rail tools, the top-menu tabs and Compare open
// placeholder sheets (wired up in later PRs).

type Props = {
  design: DesignDetail;
  yarns: YarnOption[];
  colorMap: Record<string, YarnOption | null>;
  effectivePalette: PaletteEntry[];
  selectedHex: string | null;
  onSelectColor: (hex: string) => void;
  onPickerClose: () => void;
  onYarnPick: (yarn: YarnOption) => void;
  lookupRegionYarn: (hex: string) => YarnOption | null;
  canvasRef: React.RefObject<RecolorCanvasHandle | null>;
  onUndo: () => void;
  onRedo: () => void;
  onReset: () => void;
  canUndo: boolean;
  canRedo: boolean;
  hasChanges: boolean;
  canSave: boolean;
  tierInfo: TierInfo;
  yarnLibraryName: string;
  initialLibrary?: string;
  textureEnabled: boolean;
  onToggleTexture: () => void;
  colorwayLoading?: boolean;
  onRenderComplete?: () => void;
  onRegionFillDelta?: (d: RegionFillDelta) => void;
  onRegionUndoDelta?: (d: RegionUndoDelta) => void;
  onRegionClear?: () => void;
  /** Recolour mode owned by DesignViewer: "global" (whole-colour) or "region" (flood-fill). */
  mode: "global" | "region";
  onSetMode: (m: "global" | "region") => void;
  isCropping?: boolean;
  onToggleCrop?: () => void;
  cropRect?: CropRect | null;
  onCropChange?: (r: CropRect | null) => void;
  customerName?: string;
  viewProductUrl?: string;
  onRequestColorway?: () => void;
  product?: WooProduct | null;
  /** Opens the in-studio order flow (Size & finish → Add to Cart). */
  onProceed?: () => void;
};

type ToolId = "colors" | "texture" | "knots" | "guides" | "history" | "askai";
type MenuId = "auto" | "view" | "contact" | "save" | "open";

export default function MobileStudio({
  design,
  yarns,
  colorMap,
  effectivePalette,
  selectedHex,
  onSelectColor,
  onPickerClose,
  onYarnPick,
  lookupRegionYarn,
  canvasRef,
  onUndo,
  onRedo,
  onReset,
  canUndo,
  canRedo,
  hasChanges,
  canSave,
  tierInfo,
  yarnLibraryName,
  initialLibrary,
  textureEnabled,
  onToggleTexture,
  colorwayLoading,
  onRenderComplete,
  onRegionFillDelta,
  onRegionUndoDelta,
  onRegionClear,
  mode,
  onSetMode,
  isCropping,
  onToggleCrop,
  cropRect,
  onCropChange,
  customerName,
  viewProductUrl,
  onRequestColorway,
  onProceed,
}: Props) {
  const [activeTool, setActiveTool] = useState<ToolId>("colors");
  // Scope follows the recolour mode owned by DesignViewer so the tabs and the
  // engine never disagree: "global" = whole-colour dots, "regional" = flood-fill.
  const scope: "global" | "regional" = mode === "region" ? "regional" : "global";
  // The colour dots are off until the user taps Colors; tapping it again hides
  // them (and closes any open picker).
  const [showDots, setShowDots] = useState(false);
  // Regional: whether the colour sheet is showing.
  const [regionalOpen, setRegionalOpen] = useState(false);
  // Regional flow — two modes:
  //  SELECT (bucketYarn === null): tap a motif → it highlights + the palette
  //    opens; picking a colour previews it live on that motif; "Use this color"
  //    commits it and loads the paint bucket.
  //  BUCKET (bucketYarn !== null): the palette is replaced by a paint-bucket pill
  //    showing the loaded colour; tapping any motif highlights + fills it with
  //    that colour. Tap the pill to switch colours.
  const [selMotif, setSelMotif] = useState<RegionSelection | null>(null);   // highlighted motif
  const [previewYarn, setPreviewYarn] = useState<YarnOption | null>(null);  // live preview on selMotif
  const [bucketYarn, setBucketYarn] = useState<YarnOption | null>(null);    // loaded bucket colour
  const inBucket = bucketYarn !== null;
  // A single "coming soon" sheet stands in for not-yet-built panels (PR2+).
  const [stub, setStub] = useState<{ title: string; note: string } | null>(null);

  // ── Responsive behaviour (per the Figma "Phone · Developer guide") ─────────
  // Phones vary far more in height than width, and the browser bars eat into it,
  // so the adaptations below key off the visible window height. Each shorter band
  // adds to the ones above it.
  const vh = useViewportHeight();
  const paletteOpen = !!selectedHex || (scope === "regional" && regionalOpen);
  const compactRail = vh < 660;                     // side bar shows icons only
  const hideHint = vh < 660;                         // hint is hidden
  const hideChromeWithPalette = paletteOpen && vh < 900; // side bar + edit controls hide while the palette is open
  const hideTabsWithPalette = paletteOpen && vh < 660;   // tabs also hide while the palette is open
  const oneRowYarns = vh < 760;                      // yarns collapse to one sideways-scrolling row

  const firstName = (customerName ?? "").trim().split(/[\s@]+/)[0] || "";
  const initial = (firstName || customerName || "?").charAt(0).toUpperCase();

  function openStub(title: string, note: string) {
    setStub({ title, note });
  }

  // Full exit from regional: revert any uncommitted preview, drop the highlight
  // and unload the bucket. Committed fills stay (they're in the undo stack).
  function resetRegional() {
    if (previewYarn) canvasRef.current?.undoRegionFill();
    canvasRef.current?.clearRegionSelection();
    setSelMotif(null);
    setPreviewYarn(null);
    setBucketYarn(null);
    setRegionalOpen(false);
  }

  function toggleColors() {
    setActiveTool("colors");
    if (scope === "regional") {
      if (inBucket) {
        // Bucket mode: Colors opens the palette to switch the loaded colour.
        setRegionalOpen((v) => !v);
        return;
      }
      // Select mode: toggle the palette; closing it abandons an uncommitted preview.
      setRegionalOpen((v) => {
        if (v) {
          if (previewYarn) canvasRef.current?.undoRegionFill();
          canvasRef.current?.clearRegionSelection();
          setSelMotif(null);
          setPreviewYarn(null);
        }
        return !v;
      });
      return;
    }
    setShowDots((v) => {
      const next = !v;
      if (!next) onPickerClose(); // hiding the palette also closes any open picker
      return next;
    });
  }

  // ── Regional flow ─────────────────────────────────────────────────────────
  function handleRegionSelect(sel: RegionSelection | null) {
    if (!sel) return; // tapped a transparent / empty spot — ignore
    if (inBucket) {
      // BUCKET mode: paint the tapped motif with the loaded colour (committed)
      // and keep it highlighted.
      canvasRef.current?.replayRegionFill(sel.seedX, sel.seedY, bucketYarn!);
      setSelMotif(sel);
      setPreviewYarn(null);
    } else {
      // SELECT mode: highlight this motif and open the palette to preview a colour.
      if (previewYarn) canvasRef.current?.undoRegionFill(); // revert previous motif's preview
      setSelMotif(sel);
      setPreviewYarn(null);
      setRegionalOpen(true);
    }
  }

  function handleRegionPickYarn(yarn: YarnOption) {
    if (inBucket) {
      // Switching the bucket colour; next taps use it.
      setBucketYarn(yarn);
      setRegionalOpen(false);
      return;
    }
    // SELECT mode: live-preview the colour on the highlighted motif.
    if (!selMotif) return; // tap a motif first
    if (previewYarn) canvasRef.current?.undoRegionFill(); // swap preview colour
    canvasRef.current?.replayRegionFill(selMotif.seedX, selMotif.seedY, yarn);
    setPreviewYarn(yarn);
  }

  function handleUseColor() {
    // Commit the previewed fill (already in the undo stack) and load the bucket.
    setBucketYarn(previewYarn);
    canvasRef.current?.clearRegionSelection();
    setSelMotif(null);
    setPreviewYarn(null);
    setRegionalOpen(false);
  }

  function handleCancelRegion() {
    // Back out of the current motif (revert its preview) and close the palette.
    if (previewYarn) canvasRef.current?.undoRegionFill();
    canvasRef.current?.clearRegionSelection();
    setSelMotif(null);
    setPreviewYarn(null);
    setRegionalOpen(false);
  }

  function exitBucket() {
    // Leave paint-bucket mode (keep the fills), back to "tap a motif".
    canvasRef.current?.clearRegionSelection();
    setSelMotif(null);
    setBucketYarn(null);
    setRegionalOpen(false);
  }

  function handleToolTap(tool: ToolId) {
    setActiveTool(tool);
    if (tool === "colors") return; // handled by toggleColors
    if (tool === "texture") openStub("Texture", "Wool texture controls are coming to mobile soon.");
    if (tool === "knots") openStub("Knots", "Knot-level detail view is coming to mobile soon.");
    if (tool === "guides") openStub("Guides", "Region outlines are coming to mobile soon — for now, tap anywhere on the rug and that region recolours.");
    if (tool === "history") openStub("History", "Version history is coming to mobile soon.");
    if (tool === "askai") openStub("Ask AI", "AI assistance works best on desktop — open the studio there to chat about colours and share a room photo.");
  }

  // ── Global ⇄ Regional tabs ───────────────────────────────────────────────
  function selectGlobal() {
    setActiveTool("colors");
    resetRegional();       // revert any uncommitted preview before leaving regional
    setRegionalOpen(false);
    onSetMode("global");
  }
  function selectRegional() {
    setActiveTool("colors");
    setShowDots(false);
    onPickerClose();     // drop any open global picker / selected colour
    onSetMode("region");
    // Land idle: no motif selected, palette closed — the hint invites a tap.
    setSelMotif(null);
    setPreviewYarn(null);
    setBucketYarn(null);
    setRegionalOpen(false);
  }

  function handleProceedToBuy() {
    if (onProceed) { onProceed(); return; }
    // Fallback (should not happen in the mounted mobile tool).
    if (viewProductUrl) {
      window.open(viewProductUrl, "_blank", "noopener,noreferrer");
    } else {
      onRequestColorway?.();
    }
  }

  const pickerEntry = selectedHex
    ? (effectivePalette.find((e) => e.hex === selectedHex) ??
       design.palette.find((e) => e.hex === selectedHex) ?? null)
    : null;

  const hint =
    scope === "regional"
      ? inBucket
        ? "Tap any motif to paint it"
        : previewYarn
          ? "Trying a colour — Use it, or pick another"
          : selMotif
            ? "Region selected — pick a colour to try it"
            : "Tap a motif to start"
      : !showDots
        ? "Tap Colors to see this rug's colours"
        : hasChanges
          ? "Tap a dot to change that colour everywhere on the rug"
          : "Tap a dot to recolour that colour";

  return (
    <div className="flex flex-col h-full w-full bg-cb-page overflow-hidden">
      {/* ── Top bar ─────────────────────────────────────────────── */}
      <div className="shrink-0 bg-cb-surface">
        {/* Breadcrumb + account */}
        <div className="flex items-center justify-between px-4 pt-3">
          <Link
            href="/designs"
            className="flex items-center gap-1.5 min-w-0 text-[13px]"
          >
            <ChevronLeftIcon />
            <span className="text-cb-secondary">All designs</span>
            <span className="text-cb-secondary">/</span>
            <span className="font-semibold text-cb-primary truncate max-w-[40vw]">{design.name}</span>
          </Link>
          <button
            className="flex items-center gap-2 shrink-0"
            onClick={() => openStub("Account", "Account options are coming to mobile soon.")}
            aria-label="Account"
          >
            <span className="flex items-center justify-center size-7 rounded-full bg-[#9a5b43] text-white text-[13px] font-semibold">
              {initial}
            </span>
            {firstName && <span className="text-[14px] text-cb-primary">{firstName}</span>}
            <ChevronDownIcon className="size-4 text-cb-secondary" />
          </button>
        </div>

        {/* Top menu — horizontally scrollable */}
        <div className="mt-1 overflow-x-auto no-scrollbar">
          <div className="flex items-center gap-1 px-3 pb-1">
            <MenuTab id="auto" label="Auto" icon={<WandIcon />} onTap={() => openStub("Auto", "Automatic colour variations are coming to mobile soon.")} />
            <MenuTab id="view" label="View" icon={<EyeIcon />} onTap={() => openStub("View", "Top / 3D / In-my-room views are coming to mobile soon.")} />
            <MenuTab id="contact" label="Contact Us" icon={<ChatIcon />} onTap={() => openStub("Contact Us", "Chat, call and email options are coming to mobile soon.")} />
            <MenuTab id="save" label="Save" icon={<BookmarkIcon />} onTap={() => openStub("Save", "Saving to boards is coming to mobile soon.")} />
            <MenuTab id="open" label="Open" icon={<FolderIcon />} onTap={() => openStub("Open", "Opening designs and boards is coming to mobile soon.")} />
          </div>
        </div>
      </div>

      {/* ── Global / Regional tabs (hidden while the palette is open on short screens) ── */}
      {!hideTabsWithPalette && (
      <div className="shrink-0 px-3 pt-2 pb-1">
        <div className="flex items-center gap-1 h-11 p-1 rounded-[10px] bg-cb-page">
          <button
            onClick={selectGlobal}
            className={`flex-1 h-full rounded-[7px] text-[13px] transition-colors ${
              scope === "global"
                ? "bg-cb-surface-raised font-semibold text-cb-primary shadow-[0px_1px_1px_#301a1f14]"
                : "font-medium text-cb-secondary"
            }`}
          >
            Global Select
          </button>
          <button
            onClick={selectRegional}
            className={`flex-1 h-full rounded-[7px] text-[13px] transition-colors ${
              scope === "regional"
                ? "bg-cb-surface-raised font-semibold text-cb-primary shadow-[0px_1px_1px_#301a1f14]"
                : "font-medium text-cb-secondary"
            }`}
          >
            Regional Select
          </button>
        </div>
      </div>
      )}

      {/* ── Canvas region ───────────────────────────────────────── */}
      <div className="relative flex-1 min-h-0">
        {/* Hint (hidden on short screens, per the guide) */}
        {!colorwayLoading && !hideHint && (
          <p className="pointer-events-none absolute top-2 left-1/2 -translate-x-1/2 z-20 w-[min(88%,328px)] text-center text-[13px] font-medium text-cb-secondary">
            {hint}
          </p>
        )}

        {/* Full-bleed rug canvas (reuses the shared engine + pan/zoom/tap) */}
        <div className="absolute inset-0 flex flex-col">
          <CanvasZone
            layout="mobile"
            design={design}
            colorMap={colorMap}
            selectedHex={selectedHex}
            onColorPick={(hex) => onSelectColor(hex)}
            showColorDots={scope === "global" && showDots}
            onDotTap={(hex) => onSelectColor(hex)}
            onRegionSelect={handleRegionSelect}
            regionFocusX={!inBucket && selMotif ? (selMotif.minX + selMotif.maxX) / 2 : null}
            regionFocusY={!inBucket && selMotif ? (selMotif.minY + selMotif.maxY) / 2 : null}
            hideEditPill={hideChromeWithPalette}
            canvasRef={canvasRef}
            onUndo={onUndo}
            onRedo={onRedo}
            onReset={onReset}
            canUndo={canUndo}
            canRedo={canRedo}
            hasChanges={hasChanges}
            tierInfo={tierInfo}
            canSave={canSave}
            colorwayLoading={colorwayLoading}
            onRenderComplete={onRenderComplete}
            textureEnabled={textureEnabled}
            onToggleTexture={onToggleTexture}
            mode={mode}
            onToggleMode={() => {}}
            selectedFillYarn={null}
            onRegionFillDelta={onRegionFillDelta}
            onRegionUndoDelta={onRegionUndoDelta}
            onRegionClear={onRegionClear}
            isCropping={isCropping}
            onToggleCrop={onToggleCrop}
            cropRect={cropRect}
            onCropChange={onCropChange}
          />
        </div>

        {/* Right tool rail (overlay). Hidden while the palette is open on short
            screens; shows icons only on very short screens. */}
        {!hideChromeWithPalette && (
        <div className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 flex flex-col items-center gap-0.5 p-1 rounded-[14px] bg-cb-surface-raised shadow-[0px_2px_12px_0px_#301a1f14]">
          <RailItem label="Colors" active={scope === "regional" ? regionalOpen : showDots} onTap={toggleColors} icon={<PaletteIcon />} compact={compactRail} />
          {scope === "regional" ? (
            <RailItem label="Guides" active={activeTool === "guides"} onTap={() => handleToolTap("guides")} icon={<GuidesIcon />} compact={compactRail} />
          ) : (
            <>
              <RailItem label="Texture" active={activeTool === "texture"} onTap={() => handleToolTap("texture")} icon={<TextureIcon />} compact={compactRail} />
              <RailItem label="Knots" active={activeTool === "knots"} onTap={() => handleToolTap("knots")} icon={<KnotsIcon />} compact={compactRail} />
            </>
          )}
          <RailItem label="History" active={activeTool === "history"} onTap={() => handleToolTap("history")} icon={<HistoryIcon />} compact={compactRail} />
          <div className="h-px w-8 my-0.5 bg-cb-border-default" />
          <RailItem label="Ask AI" active={activeTool === "askai"} onTap={() => handleToolTap("askai")} icon={<SparkleIcon />} compact={compactRail} />
        </div>
        )}

        {/* Paint-bucket pill (bucket mode). Shows the loaded colour; tap to paint
            motifs, tap the pill to switch colour, × to stop. */}
        {scope === "regional" && inBucket && !regionalOpen && bucketYarn && (
          <div className="absolute bottom-[72px] left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 p-1 rounded-full bg-cb-surface-raised shadow-[0px_2px_12px_0px_#301a1f29]">
            <button
              onClick={() => setRegionalOpen(true)}
              className="flex items-center gap-2 h-10 pl-3 pr-3.5 rounded-full active:bg-cb-page transition-colors"
            >
              <BucketIcon />
              <span className="size-5 rounded-full border border-black/15 shrink-0" style={{ backgroundColor: bucketYarn.hex }} />
              <span className="text-[13px] font-semibold text-cb-primary whitespace-nowrap">
                {isLimitedTier(tierInfo.tier) ? colourName(bucketYarn.hex) : bucketYarn.code}
              </span>
              <span className="text-[12px] font-medium text-cb-secondary">Change</span>
            </button>
            <button
              onClick={exitBucket}
              aria-label="Stop painting"
              className="flex items-center justify-center size-9 rounded-full text-cb-secondary active:bg-cb-page transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4">
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        )}
      </div>

      {/* ── Bottom action bar ───────────────────────────────────── */}
      <div className="shrink-0 flex items-stretch gap-2.5 px-4 pt-3 pb-[max(1.75rem,env(safe-area-inset-bottom))] bg-cb-surface">
        <button
          onClick={() => openStub("Compare", "Side-by-side compare is coming to mobile soon.")}
          className="flex items-center justify-center gap-2 h-12 px-5 rounded-lg border border-cb-border-strong bg-cb-surface-raised text-[14px] font-semibold text-cb-primary"
        >
          <CompareIcon />
          Compare
        </button>
        <button
          onClick={handleProceedToBuy}
          className="flex-1 h-12 rounded-lg bg-cb-action text-[14px] font-semibold text-white active:bg-cb-action-hover transition-colors"
        >
          Proceed to Buy
        </button>
      </div>

      {/* ── Colour picker — half-height sheet, rug stays visible above ── */}
      {selectedHex && pickerEntry && (
        <ColorSheet
          key={selectedHex}
          open
          yarns={yarns}
          targetEntry={pickerEntry}
          currentYarn={colorMap[selectedHex] ?? lookupRegionYarn(selectedHex) ?? null}
          onApply={onYarnPick}
          onClose={onPickerClose}
          tierInfo={tierInfo}
          yarnLibraryName={yarnLibraryName}
          initialLibrary={initialLibrary}
          oneRow={oneRowYarns}
        />
      )}

      {/* ── Regional colour sheet — SELECT preview, or BUCKET colour-switch ── */}
      {scope === "regional" && regionalOpen && (
        <RegionalSheet
          open
          yarns={yarns}
          changing={inBucket}
          regionSelected={!!selMotif}
          previewYarn={previewYarn}
          bucketYarn={bucketYarn}
          onPickYarn={handleRegionPickYarn}
          onUse={handleUseColor}
          onCancel={handleCancelRegion}
          onClose={inBucket ? () => setRegionalOpen(false) : handleCancelRegion}
          tierInfo={tierInfo}
          yarnLibraryName={yarnLibraryName}
          initialLibrary={initialLibrary}
          oneRow={oneRowYarns}
        />
      )}

      {/* ── Placeholder sheet for not-yet-built panels ──────────── */}
      <BottomSheet
        open={!!stub}
        onClose={() => setStub(null)}
        snapPoints={["half"]}
        initialSnap="half"
        title={stub?.title}
      >
        <p className="py-6 text-[14px] leading-relaxed text-cb-secondary">{stub?.note}</p>
      </BottomSheet>
    </div>
  );
}

// ─── Sub-components ──────────────────────────────────────────────────────────

function MenuTab({ id, label, icon, onTap }: { id: MenuId; label: string; icon: React.ReactNode; onTap: () => void }) {
  return (
    <button
      key={id}
      onClick={onTap}
      className="flex items-center gap-1.5 h-11 pl-3 pr-2.5 rounded-[10px] text-cb-primary shrink-0 active:bg-cb-page transition-colors"
    >
      <span className="size-[18px] text-cb-primary">{icon}</span>
      <span className="text-[14px] font-medium whitespace-nowrap">{label}</span>
      <ChevronDownIcon className="size-3.5 text-cb-secondary" />
    </button>
  );
}

function RailItem({ label, icon, active, onTap, compact }: { label: string; icon: React.ReactNode; active: boolean; onTap: () => void; compact?: boolean }) {
  return (
    <button
      onClick={onTap}
      aria-label={label}
      className={`flex flex-col items-center justify-center gap-1 rounded-[10px] transition-colors ${
        compact ? "w-11 h-11" : "w-14 h-[60px]"
      } ${active ? "bg-cb-action text-white" : "text-cb-primary active:bg-cb-page"}`}
    >
      <span className="size-[22px]">{icon}</span>
      {!compact && <span className="text-[11px] font-medium leading-none">{label}</span>}
    </button>
  );
}

// Tracks the visible window height (visualViewport when available) so the layout
// can adapt to short phones, as the Phone developer guide requires.
function useViewportHeight() {
  const [h, setH] = useState<number>(() =>
    typeof window !== "undefined" ? (window.visualViewport?.height ?? window.innerHeight) : 800
  );
  useEffect(() => {
    const update = () => setH(window.visualViewport?.height ?? window.innerHeight);
    update();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", update);
    window.addEventListener("resize", update);
    window.addEventListener("orientationchange", update);
    return () => {
      vv?.removeEventListener("resize", update);
      window.removeEventListener("resize", update);
      window.removeEventListener("orientationchange", update);
    };
  }, []);
  return h;
}

// ─── Icons (Lucide-style inline SVG, matching the repo's icon convention) ─────

function ChevronLeftIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4 text-cb-secondary shrink-0">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 18l-6-6 6-6" />
    </svg>
  );
}
function ChevronDownIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className={className ?? "size-4"}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
    </svg>
  );
}
function WandIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M15 4V2m0 20v-2M8.5 8.5 7 7m10 10 1.5 1.5M4 15H2m5-8L5.5 5.5M20 9l-9 9-3-3 9-9 3 3z" />
    </svg>
  );
}
function EyeIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
function ChatIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.5 8.5 0 0 1-.9-3.8 8.38 8.38 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z" />
    </svg>
  );
}
function BookmarkIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function FolderIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
    </svg>
  );
}
function PaletteIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.52-.2-1-.54-1.36-.33-.36-.53-.84-.53-1.36 0-1.1.9-2 2-2h2.37A4.73 4.73 0 0 0 22 10.5C22 5.81 17.52 2 12 2z" />
      <circle cx="7.5" cy="10.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="12" cy="7.5" r="1.1" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="10.5" r="1.1" fill="currentColor" stroke="none" />
    </svg>
  );
}
function TextureIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M2 7c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6-1M2 12c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6-1M2 17c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6-1" />
    </svg>
  );
}
function GuidesIcon() {
  // Dashed region outline — matches the Figma "Guides" (region outlines) tool.
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 2.5" className="size-full">
      <rect x="3.5" y="3.5" width="17" height="17" rx="2" />
    </svg>
  );
}
function BucketIcon() {
  // Paint-bucket glyph for the regional "painting with" pill.
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="size-[18px] text-cb-primary">
      <path d="M19 11L11 3 3.5 10.5a1.5 1.5 0 0 0 0 2.1l5.9 5.9a1.5 1.5 0 0 0 2.1 0z" />
      <path d="M8 6l8 8" />
      <path d="M20.5 15.5s1.5 1.8 1.5 3a1.5 1.5 0 0 1-3 0c0-1.2 1.5-3 1.5-3z" fill="currentColor" stroke="none" />
    </svg>
  );
}
function KnotsIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-full">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <path strokeLinecap="round" d="M9 3v18M15 3v18M3 9h18M3 15h18" />
    </svg>
  );
}
function HistoryIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3 3v5h5" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.05 13A9 9 0 1 0 6 5.3L3 8" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 7v5l3 2" />
    </svg>
  );
}
function SparkleIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} className="size-full">
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 3l1.9 4.6L18.5 9.5 13.9 11.4 12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 15l.8 1.9 1.9.8-1.9.8-.8 1.9-.8-1.9-1.9-.8 1.9-.8z" />
    </svg>
  );
}
function CompareIcon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-4">
      <rect x="3" y="4" width="7" height="16" rx="1" />
      <rect x="14" y="4" width="7" height="16" rx="1" />
    </svg>
  );
}
