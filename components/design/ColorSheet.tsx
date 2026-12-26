"use client";

import { useMemo, useState } from "react";
import { isLimitedTier } from "@/types";
import BottomSheet from "./BottomSheet";
import type { PaletteEntry, TierInfo, YarnOption } from "@/types";

// ─── ColorSheet ───────────────────────────────────────────────────────────────
// Mobile recolour picker (Figma "Option 2" screens 3-5). Opens as a half-height
// bottom sheet so the rug stays visible above it. You select a yarn and commit
// with "Use this color"; Cancel / X / backdrop drop you straight back to the rug
// without changing anything.

/** Append Supabase image-transform params to get a 96×96 thumbnail. */
function swatchThumbUrl(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}width=96&height=96&resize=contain`;
}

type Props = {
  open: boolean;
  yarns: YarnOption[];
  targetEntry: PaletteEntry;
  /** The yarn currently applied to this colour (null if unchanged). */
  currentYarn: YarnOption | null;
  /** Commit a yarn to the selected colour. */
  onApply: (yarn: YarnOption) => void;
  onClose: () => void;
  tierInfo: TierInfo;
  yarnLibraryName: string;
  initialLibrary?: string;
};

export default function ColorSheet({
  open,
  yarns,
  targetEntry,
  currentYarn,
  onApply,
  onClose,
  tierInfo,
  yarnLibraryName,
  initialLibrary,
}: Props) {
  const isDemo = isLimitedTier(tierInfo.tier); // demo + trial: yarn codes hidden

  const libraries = useMemo(
    () => [...new Set(yarns.map((y) => y.library ?? "").filter(Boolean))],
    [yarns]
  );
  const [library, setLibrary] = useState<string>(() =>
    initialLibrary && libraries.includes(initialLibrary) ? initialLibrary : libraries[0] ?? ""
  );
  // The yarn tentatively chosen in the grid — applied only on "Use this color".
  const [selected, setSelected] = useState<YarnOption | null>(currentYarn);

  const libraryYarns = useMemo(
    () => yarns.filter((y) => y.library === library),
    [yarns, library]
  );

  const swatchColor = currentYarn?.hex ?? targetEntry.hex;
  const canApply = !!selected && selected.id !== currentYarn?.id;

  const header = (
    <div className="shrink-0 flex items-center justify-between gap-3 px-5 pb-1">
      <div className="flex items-center gap-3 min-w-0">
        <span
          className="size-9 rounded-full border border-black/10 shadow-sm shrink-0"
          style={{ backgroundColor: swatchColor }}
          aria-hidden
        />
        <div className="min-w-0">
          <p className="text-[15px] font-semibold text-cb-primary truncate">
            {!isDemo && currentYarn ? currentYarn.name : "Pick a colour"}
          </p>
          <p className="text-[12px] text-cb-secondary truncate">
            {targetEntry.percentage.toFixed(0)}% of the rug
          </p>
        </div>
      </div>
      <button
        onClick={onClose}
        aria-label="Close"
        className="flex items-center justify-center size-8 -mr-1 rounded-lg text-cb-secondary hover:bg-cb-page transition-colors shrink-0"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5">
          <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
    </div>
  );

  const footer = (
    <div className="flex items-stretch gap-2.5">
      <button
        onClick={onClose}
        className="flex-1 h-12 rounded-lg border border-cb-border-strong bg-cb-surface-raised text-[14px] font-semibold text-cb-primary"
      >
        Cancel
      </button>
      <button
        onClick={() => { if (selected) { onApply(selected); onClose(); } }}
        disabled={!canApply}
        className="flex-[1.6] h-12 rounded-lg bg-cb-action text-[14px] font-semibold text-white transition-colors active:bg-cb-action-hover disabled:opacity-40"
      >
        Use this color
      </button>
    </div>
  );

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      snapPoints={["peek", "half", "full"]}
      initialSnap="half"
      interactBehind
      header={header}
      footer={footer}
    >
      {/* Pick a new color + library selector */}
      <div className="flex items-center justify-between gap-3 pt-1 pb-3">
        <p className="text-[13px] font-semibold text-cb-primary">Pick a new color</p>
        {!isDemo && libraries.length > 1 ? (
          <div className="relative shrink-0">
            <select
              value={library}
              onChange={(e) => setLibrary(e.target.value)}
              className="appearance-none text-[13px] font-medium text-cb-primary pl-3 pr-7 py-1.5 rounded-lg border border-cb-border-default bg-cb-surface-raised focus:outline-none focus:ring-2 focus:ring-cb-border-strong"
            >
              {libraries.map((lib) => (
                <option key={lib} value={lib}>{lib}</option>
              ))}
            </select>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 size-3.5 text-cb-secondary">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 9l6 6 6-6" />
            </svg>
          </div>
        ) : yarnLibraryName && !isDemo ? (
          <span className="text-[13px] font-medium text-cb-secondary shrink-0">{yarnLibraryName}</span>
        ) : null}
      </div>

      {/* Swatch grid */}
      <div className="grid grid-cols-6 gap-2 pb-4">
        {libraryYarns.map((yarn) => {
          const isSelected = selected?.id === yarn.id;
          const isPhoto = yarn.renderType === "photo" && !!yarn.swatchImageUrl;
          return (
            <button
              key={yarn.id}
              onClick={() => setSelected(yarn)}
              title={isDemo ? undefined : yarn.name}
              aria-label={yarn.name}
              aria-pressed={isSelected}
              className="flex flex-col items-center gap-1"
            >
              <span
                className={`relative w-full aspect-square rounded-[10px] overflow-hidden border transition-all ${
                  isSelected
                    ? "border-cb-action ring-2 ring-cb-action"
                    : "border-black/10"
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
                  <span className="absolute inset-0 flex items-center justify-center bg-black/15">
                    <svg viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth={3} className="size-5 drop-shadow">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                    </svg>
                  </span>
                )}
              </span>
              {!isDemo && (
                <span className="text-[9px] leading-none text-cb-secondary font-mono truncate w-full text-center">
                  {yarn.code}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </BottomSheet>
  );
}
