"use client";

import { useMemo, useState } from "react";
import { isLimitedTier } from "@/types";
import BottomSheet from "./BottomSheet";
import { colourName, swatchThumbUrl } from "./ColorSheet";
import type { TierInfo, YarnOption } from "@/types";

// ─── RegionalSheet ───────────────────────────────────────────────────────────
// The persistent fill-colour picker for Regional Select (Figma frames 18-22).
// Unlike ColorSheet (which targets one palette colour and defers "Use this
// color"), this sheet just sets the active fill yarn: pick a colour here, then
// tap a region on the rug to paint it. The sheet stays open so the user can
// paint several regions. Region-by-region select → preview → confirm lands in a
// later increment.

type Props = {
  open: boolean;
  yarns: YarnOption[];
  /** The yarn currently armed as the fill colour (highlighted in the grid). */
  selectedFillYarn: YarnOption | null;
  /** Arm a yarn as the active fill colour. */
  onSelectFill: (yarn: YarnOption) => void;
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
  selectedFillYarn,
  onSelectFill,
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

  const armed = !!selectedFillYarn;

  // ── Header (title · subtitle · close) ──────────────────────────────────────
  const header = (
    <div className="shrink-0 flex items-center gap-3 px-5 pb-0.5">
      <div className="flex-1 min-w-0">
        <p className="text-[16px] leading-[22px] font-semibold text-cb-primary truncate">
          {armed ? `Painting with ${isDemo ? colourName(selectedFillYarn!.hex) : selectedFillYarn!.code}` : "Colour one region at a time"}
        </p>
        <p className="text-[13px] leading-[18px] text-cb-secondary truncate">
          {armed ? "Tap any region on the rug to paint it" : "Only the spot you tap will change"}
        </p>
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

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snapPoints={oneRow ? ["compactOne", "full"] : ["compact", "full"]}
      initialSnap={oneRow ? "compactOne" : "compact"}
      interactBehind
      footerBorder={false}
      header={header}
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
          const isSelected = selectedFillYarn?.id === yarn.id;
          const isPhoto = yarn.renderType === "photo" && !!yarn.swatchImageUrl;
          return (
            <button
              key={yarn.id}
              onClick={() => onSelectFill(yarn)}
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
                {isDemo ? colourName(yarn.hex) : yarn.code}
              </span>
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
