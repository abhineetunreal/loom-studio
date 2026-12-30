"use client";

import { useMemo, useState } from "react";
import { isLimitedTier } from "@/types";
import BottomSheet from "./BottomSheet";
import type { PaletteEntry, TierInfo, YarnOption } from "@/types";

// ─── ColorSheet ───────────────────────────────────────────────────────────────
// Mobile recolour picker — matches the Figma "Option 2 · Palette opens" sheet
// (node 172:26114): a compact bottom sheet showing the current colour, a yarn
// source dropdown, and a grid of yarn tiles. Select a tile and commit with
// "Use this color"; Cancel / X / backdrop return to the rug unchanged.

/** Append Supabase image-transform params to get a small thumbnail. */
export function swatchThumbUrl(url: string): string {
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}width=96&height=96&resize=contain`;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const v = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

// A small set of friendly colour names. Until the design tool stores
// designer-authored region names, the header names the colour by its nearest
// match here — honest (it's the colour's actual name) and close to the Figma's
// "Sage border" / "Sky blue" labels.
const NAMED_COLOURS: Array<[string, string]> = [
  ["Sage", "#8a9a5b"], ["Olive", "#808000"], ["Moss", "#6b7d3a"], ["Fern", "#4f7942"],
  ["Forest", "#2e4d2e"], ["Pistachio", "#a8bf6a"], ["Sky blue", "#8fb3d9"],
  ["Dusty blue", "#6d84a3"], ["Slate", "#5a6b7a"], ["Navy", "#1f2a44"], ["Teal", "#2f6f6f"],
  ["Blush", "#d8a0a6"], ["Rose", "#c06c70"], ["Dusty rose", "#b27677"], ["Maroon", "#7f3350"],
  ["Burgundy", "#6e1f3a"], ["Red", "#a01b2a"], ["Terracotta", "#c06a4a"], ["Mustard", "#c9a62c"],
  ["Gold", "#b4972c"], ["Ochre", "#c08a2a"], ["Camel", "#a86f36"], ["Tan", "#c0975a"],
  ["Beige", "#d8cbb8"], ["Cream", "#efe9e5"], ["Ivory", "#f3efe8"], ["Taupe", "#8a7d6b"],
  ["Brown", "#6b4f36"], ["Grey", "#9a958f"], ["Charcoal", "#3a3632"], ["Mauve", "#8a6d8a"],
  ["Plum", "#5a3a55"], ["Black", "#111111"], ["White", "#fbfbfb"],
];

export function colourName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  let best = "Colour";
  let bestD = Infinity;
  for (const [name, h] of NAMED_COLOURS) {
    const [nr, ng, nb] = hexToRgb(h);
    const d = (r - nr) ** 2 + (g - ng) ** 2 + (b - nb) ** 2;
    if (d < bestD) { bestD = d; best = name; }
  }
  return best;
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
  /** Short screens: show yarns as one sideways-scrolling row (per the guide). */
  oneRow?: boolean;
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
  // Yarn tentatively chosen in the grid — applied only on "Use this color".
  const [selected, setSelected] = useState<YarnOption | null>(currentYarn);
  const [locked, setLocked] = useState(false); // visual only until the Auto/lock feature lands

  const libraryYarns = useMemo(
    () => yarns.filter((y) => y.library === library),
    [yarns, library]
  );

  const swatchColor = currentYarn?.hex ?? targetEntry.hex;
  const canApply = !!selected && selected.id !== currentYarn?.id;

  // ── Header (dot · name · coverage · lock · close) ──────────────────────────
  const header = (
    <div className="shrink-0 flex items-center gap-3 px-5 pb-0.5">
      <span
        className="size-9 rounded-full shrink-0 border border-black/10"
        style={{ backgroundColor: swatchColor }}
        aria-hidden
      />
      <div className="flex-1 min-w-0">
        <p className="text-[16px] leading-[22px] font-semibold text-cb-primary truncate">
          {colourName(swatchColor)}
        </p>
        <p className="text-[13px] leading-[18px] text-cb-secondary truncate">
          {targetEntry.percentage.toFixed(0)}% of the rug
        </p>
      </div>
      <button
        onClick={() => setLocked((v) => !v)}
        aria-label={locked ? "Unlock this colour" : "Lock this colour"}
        aria-pressed={locked}
        className={`flex items-center justify-center size-11 rounded-lg transition-colors ${locked ? "text-cb-primary bg-cb-page" : "text-cb-secondary"}`}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="size-5">
          <rect width="18" height="11" x="3" y="11" rx="2" />
          {locked
            ? <path d="M7 11V7a5 5 0 0 1 10 0v4" />
            : <path d="M7 11V7a5 5 0 0 1 9.9-1" />}
        </svg>
      </button>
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
        onClick={onClose}
        className="flex-1 h-12 rounded-lg border border-cb-border-strong bg-cb-surface-raised text-[14px] font-semibold text-cb-primary"
      >
        Cancel
      </button>
      <button
        onClick={() => { if (selected) { onApply(selected); onClose(); } }}
        disabled={!canApply}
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
      {/* Yarn source — "Pick a new color" + library dropdown (ghost button) */}
      <div className="flex items-center justify-between gap-3 pt-0.5 pb-3">
        <p className="text-[14px] leading-[20px] font-semibold text-cb-primary">Pick a new color</p>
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
          const isSelected = selected?.id === yarn.id;
          const isPhoto = yarn.renderType === "photo" && !!yarn.swatchImageUrl;
          return (
            <button
              key={yarn.id}
              onClick={() => setSelected(yarn)}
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
              {/* Approved users see the yarn code; the sample/demo tier shows a
                  friendly colour name instead (codes are gated until approval).
                  The label is always present so rows keep the Figma's height. */}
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
