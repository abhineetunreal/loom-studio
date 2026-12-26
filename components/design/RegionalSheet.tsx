"use client";

import { useMemo, useState } from "react";
import { isLimitedTier } from "@/types";
import BottomSheet from "./BottomSheet";
import { colourName, swatchThumbUrl } from "./ColorSheet";
import type { TierInfo, YarnOption } from "@/types";

// ─── RegionalSheet ───────────────────────────────────────────────────────────
// The Regional Select palette (Figma frames 18-22). Region-first flow:
//   1. Tap a region on the rug → it highlights (regionSelected becomes true).
//   2. Pick a yarn here → it previews on that region (triedYarn).
//   3. "Use this color" commits it to that region; "Cancel" reverts it.
// Before a region is picked, choosing a yarn arms it (armedYarn) for the next
// region tap — supporting the frame-18 "pick a region or a color first" path.

type Props = {
  open: boolean;
  yarns: YarnOption[];
  /** Whether a region is currently selected on the rug. */
  regionSelected: boolean;
  /** The yarn previewed on the selected region (uncommitted), if any. */
  triedYarn: YarnOption | null;
  /** A yarn armed before a region was picked, if any. */
  armedYarn: YarnOption | null;
  /** Pick a yarn — previews on the selected region, or arms it. */
  onPickYarn: (yarn: YarnOption) => void;
  /** Commit the previewed colour to the selected region. */
  onUse: () => void;
  /** Revert the preview and deselect (keeps the palette open). */
  onCancel: () => void;
  /** Close the palette (X). */
  onClose: () => void;
  tierInfo: TierInfo;
  yarnLibraryName: string;
  initialLibrary?: string;
  /** Short screens: show yarns as one sideways-scrolling row (per the guide). */
  oneRow?: boolean;
};

export default function RegionalSheet({
  open,
  yarns,
  regionSelected,
  triedYarn,
  armedYarn,
  onPickYarn,
  onUse,
  onCancel,
  onClose,
  tierInfo,
  yarnLibraryName,
  initialLibrary,
  oneRow,
}: Props) {
  const isDemo = isLimitedTier(tierInfo.tier); // demo + trial: yarn codes hidden

  const libraries = useMemo(
    () => [...new Set(yarns.map((y) => y.library ?? "").filter(Boolean))],
    [yarns]
  );
  const [library, setLibrary] = useState<string>(() =>
    initialLibrary && libraries.includes(initialLibrary) ? initialLibrary : libraries[0] ?? yarnLibraryName
  );

  const libraryYarns = useMemo(
    () => yarns.filter((y) => y.library === library),
    [yarns, library]
  );

  // The yarn to show as "picked" in the grid: the preview, else the armed colour.
  const highlightYarn = triedYarn ?? armedYarn;
  const yarnLabel = (y: YarnOption) => (isDemo ? colourName(y.hex) : y.code);

  // Header title/subtitle track the flow state.
  const title = regionSelected ? "Selected region" : "Colour one region at a time";
  const subtitle = triedYarn
    ? `Trying ${yarnLabel(triedYarn)}`
    : regionSelected
      ? "Pick a color below to try it"
      : armedYarn
        ? `Tap a region to try ${yarnLabel(armedYarn)}`
        : "Pick a region or a color first";

  const header = (
    <div className="shrink-0 flex items-center gap-3 px-5 pb-0.5">
      <div className="flex-1 min-w-0">
        <p className="text-[16px] leading-[22px] font-semibold text-cb-primary truncate">{title}</p>
        <p className="text-[13px] leading-[18px] text-cb-secondary truncate">{subtitle}</p>
      </div>
      <button
        onClick={onClose}
        aria-label="Close"
        className="flex items-center justify-center size-11 -mr-1.5 rounded-lg text-cb-secondary"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );

  const footer = (
    <div className="flex items-stretch gap-2.5">
      <button
        onClick={onCancel}
        className="flex-1 h-12 rounded-lg border border-cb-border-strong bg-cb-surface-raised text-[14px] font-semibold text-cb-primary"
      >
        Cancel
      </button>
      <button
        onClick={onUse}
        disabled={!triedYarn}
        className="flex-1 h-12 rounded-lg bg-cb-action text-[14px] font-semibold text-white transition-colors active:bg-cb-action-hover disabled:opacity-40"
      >
        Use this color
      </button>
    </div>
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snapPoints={oneRow ? ["compactOne", "full"] : ["compact", "full"]}
      initialSnap={oneRow ? "compactOne" : "compact"}
      interactBehind
      footerBorder={false}
      header={header}
      footer={footer}
    >
      {/* Yarn source — "Pick a color" + library dropdown (ghost button) */}
      <div className="flex items-center justify-between gap-3 pt-0.5 pb-3">
        <p className="text-[14px] leading-[20px] font-semibold text-cb-primary">Pick a color</p>
        {libraries.length > 1 ? (
          <div className="relative shrink-0">
            {/* Visible tight button */}
            <div className="flex items-center gap-1.5 h-9 px-3.5 rounded-lg text-[13px] font-semibold text-cb-primary">
              <span className="whitespace-nowrap">{library}</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-4 shrink-0">
                <path d="M6 9l6 6 6-6" />
              </svg>
            </div>
            {/* Transparent native select on top drives the actual choice */}
            <select
              value={library}
              onChange={(e) => setLibrary(e.target.value)}
              aria-label="Yarn library"
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
            >
              {libraries.map((lib) => (
                <option key={lib} value={lib}>{lib}</option>
              ))}
            </select>
          </div>
        ) : (
          <span className="shrink-0 text-[13px] font-semibold text-cb-secondary pr-1">{library || yarnLibraryName}</span>
        )}
      </div>

      {/* Yarn tiles — 6-per-row grid, or one sideways-scrolling row on short screens */}
      <div className={oneRow ? "flex gap-2 overflow-x-auto no-scrollbar pb-2" : "grid grid-cols-6 gap-x-2 gap-y-3.5 pb-2"}>
        {libraryYarns.map((yarn) => {
          const isSelected = highlightYarn?.id === yarn.id;
          const isPhoto = yarn.renderType === "photo" && !!yarn.swatchImageUrl;
          return (
            <button
              key={yarn.id}
              onClick={() => onPickYarn(yarn)}
              title={isDemo ? undefined : yarn.name}
              aria-label={yarn.name}
              aria-pressed={isSelected}
              className={`flex flex-col items-center gap-1 ${oneRow ? "w-14 shrink-0" : ""}`}
            >
              <span
                className={`relative w-full h-11 rounded-lg overflow-hidden transition-all ${
                  isSelected ? "border-2 border-cb-border-strong" : "border border-cb-border-default"
                }`}
                style={!isPhoto ? { backgroundColor: yarn.hex } : undefined}
              >
                {isPhoto && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={swatchThumbUrl(yarn.swatchImageUrl!)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="w-full h-full object-cover pointer-events-none"
                  />
                )}
                {isSelected && (
                  <span className="absolute inset-0 flex items-center justify-center">
                    <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" className="size-4 drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
                      <path d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                )}
              </span>
              <span className={`h-3.5 text-[11px] leading-[14px] text-center w-full truncate ${isSelected ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>
                {yarnLabel(yarn)}
              </span>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
