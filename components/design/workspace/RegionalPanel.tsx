"use client";

// Regional Select panel — Figma 199:31174. Pick a region or a colour first;
// only that spot on the rug changes.

import { useMemo, useState } from "react";
import * as I from "./icons";
import type { YarnOption } from "@/types";

export type PickedRegion = { hex: string; name: string; thumb: string | null };

type Props = {
  rows: { hex: string; name: string; current: string }[]; // design hex, name, hex shown now
  yarns: YarnOption[];
  fillYarn: YarnOption | null;
  onFillYarn: (y: YarnOption | null) => void;
  region: PickedRegion | null;
  onClearRegion: () => void;
  yarnForRow: (hex: string) => YarnOption | null;
  note: string | null;
  fillsCount: number;
  onUndoLast: () => void;
  onClearAll: () => void;
};

export function RegionalPanel({ rows, yarns, fillYarn, onFillYarn, region, onClearRegion, yarnForRow, note, fillsCount, onUndoLast, onClearAll }: Props) {
  const libraries = useMemo(() => Array.from(new Set(yarns.map((y) => y.library ?? "Other"))), [yarns]);
  const [library, setLibrary] = useState<string>(() => (fillYarn?.library ?? libraries[0]) ?? "Other");
  const [libOpen, setLibOpen] = useState(false);
  const list = useMemo(() => yarns.filter((y) => (y.library ?? "Other") === library), [yarns, library]);

  return (
    <div className="flex flex-col gap-3.5 pt-1 flex-1 min-h-0">
      <div className="flex flex-col gap-0.5 shrink-0">
        <p className="text-base leading-[22px] font-semibold text-cb-primary">Colour one region at a time</p>
        <p className="text-[13px] leading-[18px] text-cb-secondary">Pick a region or a colour first. Only that spot on the rug changes.</p>
      </div>

      {/* Current pick · two slots (199:31178) */}
      <div className="flex gap-3 shrink-0">
        <Slot picked={!!region} onClear={onClearRegion} title={region?.name ?? "No region yet"} sub={region ? "Region" : "Click the rug"}>
          {region?.thumb ? (
            <img src={region.thumb} alt="" className="size-9 rounded-lg border border-cb-border-default object-cover" />
          ) : (
            <span className="size-9 rounded-lg border border-cb-border-default" style={region ? { backgroundColor: region.hex } : { backgroundImage: "repeating-linear-gradient(45deg,#ddd4cf 0 3px,transparent 3px 8px)" }} />
          )}
        </Slot>
        <Slot picked={!!fillYarn} onClear={() => onFillYarn(null)} title={fillYarn?.name ?? "No colour yet"} sub={fillYarn ? fillYarn.hex.toUpperCase() : "Pick a yarn below"}>
          <span className="size-9 rounded-lg border border-cb-border-default" style={fillYarn ? { backgroundColor: fillYarn.hex } : { backgroundImage: "repeating-linear-gradient(45deg,#ddd4cf 0 3px,transparent 3px 8px)" }} />
        </Slot>
      </div>

      {note && <p className="text-xs text-cb-clay flex items-center gap-1.5 shrink-0"><I.Lock width={12} height={12} /> {note}</p>}

      {/* Colours on this rug (199:31194) */}
      <div className="flex flex-col gap-2 shrink-0">
        <p className="text-[13px] font-semibold text-cb-primary">Colours on this rug</p>
        <div className="grid grid-cols-5 min-[1280px]:grid-cols-6 gap-y-2 justify-between">
          {rows.map((r) => {
            const y = yarnForRow(r.hex);
            const sel = !!y && fillYarn?.id === y.id;
            return <Tile key={r.hex} hex={r.current} label={r.name} selected={sel} onClick={() => y && onFillYarn(y)} />;
          })}
        </div>
      </div>

      {/* Library dropdown (45:242) */}
      <div className="relative shrink-0">
        <button onClick={() => setLibOpen((v) => !v)} aria-expanded={libOpen} className="w-full h-10 px-3 rounded-lg bg-white border border-cb-border-default flex items-center gap-2 text-[13px] font-medium text-cb-primary">
          <span className="flex-1 text-left truncate">{library} colours</span>
          <I.ChevronDown />
        </button>
        {libOpen && (
          <div className="absolute z-20 left-0 right-0 top-11 bg-white border border-cb-border-default rounded-lg shadow-card py-1">
            {libraries.map((l) => (
              <button key={l} onClick={() => { setLibrary(l); setLibOpen(false); }} className={`w-full text-left px-3 h-9 text-[13px] hover:bg-cb-page ${l === library ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>
                {l} colours
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Yarn library (199:31203) */}
      <div className="flex flex-col gap-2.5 flex-1 min-h-0">
        <div className="flex items-center justify-between">
          <p className="text-[13px] font-semibold text-cb-primary">Yarn library</p>
          {fillsCount > 0 && (
            <span className="flex gap-3 text-xs">
              <button onClick={onUndoLast} className="font-semibold text-cb-primary hover:underline">Undo last</button>
              <button onClick={onClearAll} className="text-cb-secondary hover:text-cb-primary">Clear {fillsCount} {fillsCount === 1 ? "area" : "areas"}</button>
            </span>
          )}
        </div>
        <div className="grid grid-cols-5 min-[1280px]:grid-cols-6 gap-y-2.5 justify-between pb-4">
          {list.map((y) => (
            <Tile key={y.id} hex={y.hex} label={y.name} selected={fillYarn?.id === y.id} onClick={() => onFillYarn(y)} title={y.name} />
          ))}
        </div>
      </div>
    </div>
  );
}

function Slot({ picked, onClear, title, sub, children }: { picked: boolean; onClear: () => void; title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className={`flex-1 min-w-0 h-14 pl-2.5 pr-2 rounded-[10px] bg-white border flex items-center gap-2.5 ${picked ? "border-cb-primary" : "border-dashed border-cb-border-default"}`}>
      {children}
      <div className="flex-1 min-w-0">
        <p className={`text-[13px] leading-[18px] font-semibold truncate ${picked ? "text-cb-primary" : "text-cb-secondary"}`}>{title}</p>
        <p className="text-xs leading-4 text-cb-secondary truncate">{sub}</p>
      </div>
      {picked && (
        <button onClick={onClear} aria-label="Clear" className="size-6 rounded-md flex items-center justify-center text-cb-secondary hover:text-cb-primary hover:bg-cb-page">
          <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
        </button>
      )}
    </div>
  );
}

function Tile({ hex, label, selected, onClick, title }: { hex: string; label: string; selected: boolean; onClick: () => void; title?: string }) {
  return (
    <button onClick={onClick} title={title ?? label} className="w-14 flex flex-col items-center gap-1">
      <span className={`relative w-14 h-11 rounded-lg border ${selected ? "border-2 border-cb-primary" : "border-cb-border-default"}`} style={{ backgroundColor: hex }}>
        {selected && <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow"><I.Check /></span>}
      </span>
      <span className={`text-[11px] leading-[14px] text-center w-full truncate ${selected ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>{label}</span>
    </button>
  );
}
