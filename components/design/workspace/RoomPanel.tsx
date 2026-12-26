"use client";

// Right-panel pieces for "In my room" — Figma 226:35841 (colour swatches +
// colours of the room), 226:35706 (draggable rug card), 226:35473 (saved rooms).

import * as I from "./icons";
import type { RoomColour, SavedRoom } from "./roomPhotos";
import { roomColourName } from "./roomPhotos";
import { RUG_DRAG_TYPE } from "./RoomView";

/* ── Colours in this rug · round swatches in a row ─────────────────────── */

export function SwatchRow({ rows, swatchHex, selected, locked, onSelect }: {
  rows: { hex: string; name: string }[];
  swatchHex: (hex: string) => string;
  selected: string | null;
  locked: Set<string>;
  onSelect: (hex: string) => void;
}) {
  return (
    <div className="flex flex-wrap gap-y-3 justify-between shrink-0">
      {rows.map((r) => {
        const sel = selected === r.hex;
        return (
          <button key={r.hex} onClick={() => onSelect(r.hex)} className="relative w-[54px] flex flex-col items-center gap-1" title={r.name}>
            <span
              className={`size-[38px] rounded-full border ${sel ? "border-2 border-cb-primary" : "border-cb-border-default"} flex items-center justify-center`}
              style={{ backgroundColor: swatchHex(r.hex) }}
            >
              {sel && <I.Check width={14} height={14} className="text-white drop-shadow" />}
            </span>
            <span className={`text-[11px] leading-[14px] text-center w-full truncate ${sel ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>{r.name}</span>
            {locked.has(r.hex) && (
              <span className="absolute left-8 -top-px bg-white border border-cb-border-default rounded-[9px] p-[3px] text-cb-primary"><I.Lock width={10} height={10} /></span>
            )}
          </button>
        );
      })}
    </div>
  );
}

/* ── Colours of the room ──────────────────────────────────────────────── */

export function RoomColours({ pins, targetName, onPick }: {
  pins: RoomColour[];
  targetName: string | null;
  onPick: (hex: string) => void;
}) {
  if (pins.length === 0) return null;
  return (
    <div className="bg-cb-page rounded-xl px-3 pt-3 pb-2.5 flex flex-col gap-3 shrink-0">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between">
          <p className="text-sm font-semibold text-cb-primary">Colours of the room</p>
          <p className="text-xs text-cb-secondary">{pins.length}</p>
        </div>
        <p className="text-[13px] leading-[18px] text-cb-secondary">
          {targetName ? <>From your photo. Tap one to use it in place of {targetName}.</> : "From your photo. Pick a rug colour above, then tap one to swap it in."}
        </p>
      </div>
      <div className="flex justify-between">
        {pins.map((p) => (
          <button key={p.hex} onClick={() => onPick(p.hex)} disabled={!targetName} className="w-[54px] flex flex-col items-center gap-1 disabled:opacity-60" title={p.hex}>
            <span className="size-[38px] rounded-full border border-black/10" style={{ backgroundColor: p.hex }} />
            <span className="text-[11px] leading-[14px] text-cb-secondary text-center w-full truncate">{roomColourName(p.hex)}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

/* ── Your rug · drag it into the room ─────────────────────────────────── */

export function YourRugCard({ designName, preview, colours, onPlace }: {
  designName: string;
  preview: string | null;
  colours: string[];
  onPlace: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 shrink-0">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold text-cb-primary">Your rug</p>
        <p className="text-[13px] leading-[18px] text-cb-secondary">Drag it into the room, or let us place it for you.</p>
      </div>
      <div
        draggable
        onDragStart={(e) => { e.dataTransfer.setData(RUG_DRAG_TYPE, "rug"); e.dataTransfer.effectAllowed = "move"; }}
        className="bg-white border border-cb-primary rounded-xl p-3 flex items-center gap-4 cursor-grab active:cursor-grabbing"
      >
        <div className="w-[88px] h-[135px] shrink-0 shadow-[0_4px_10px_rgba(48,26,31,0.18)] bg-cb-page overflow-hidden">
          {preview && <img src={preview} alt="" className="w-full h-full object-cover" draggable={false} />}
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-3">
          <div>
            <p className="text-sm font-semibold text-cb-primary truncate">{designName}</p>
            <p className="text-xs text-cb-secondary">In the colours you chose</p>
          </div>
          <div className="flex gap-1.5">
            {colours.slice(0, 6).map((c, i) => <span key={i} className="size-[18px] rounded-full border border-black/10" style={{ backgroundColor: c }} />)}
          </div>
          <button onClick={onPlace} className="self-start h-9 px-3.5 rounded-lg bg-white border border-cb-primary text-[13px] font-semibold text-cb-primary flex items-center gap-2 hover:bg-cb-surface">
            <I.Sofa /> Place it for me
          </button>
        </div>
        <GripIcon />
      </div>
    </div>
  );
}

/* ── Saved rooms ──────────────────────────────────────────────────────── */

export function SavedRooms({ rooms, currentFull, onPick, onRemove }: {
  rooms: SavedRoom[];
  currentFull: string | null;
  onPick: (r: SavedRoom) => void;
  onRemove: (id: string) => void;
}) {
  if (rooms.length === 0) return null;
  return (
    <div className="flex flex-col gap-3 shrink-0 pb-4">
      <div className="flex flex-col gap-0.5">
        <p className="text-sm font-semibold text-cb-primary">Upload from saved</p>
        <p className="text-[13px] leading-[18px] text-cb-secondary">Use your previous images. They stay on this device.</p>
      </div>
      <div className="grid grid-cols-3 gap-3">
        {rooms.map((r) => {
          const cur = r.full === currentFull;
          return (
            <div key={r.id} className="group relative aspect-[122/98] rounded-lg overflow-hidden">
              <button onClick={() => onPick(r)} className={`absolute inset-0 rounded-lg overflow-hidden ${cur ? "ring-2 ring-cb-primary ring-offset-1" : ""}`} aria-label="Use this room">
                <img src={r.thumb} alt="" className="w-full h-full object-cover" />
              </button>
              {cur && <span className="absolute right-1.5 top-1.5 size-5 rounded-full bg-cb-action text-white flex items-center justify-center pointer-events-none"><I.Check width={12} height={12} /></span>}
              <button onClick={() => onRemove(r.id)} className="absolute left-1.5 top-1.5 size-5 rounded-full bg-white/90 text-cb-primary hidden group-hover:flex items-center justify-center" aria-label="Remove this room">
                <svg viewBox="0 0 24 24" width={11} height={11} fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

const GripIcon = () => (
  <svg viewBox="0 0 24 24" width={20} height={20} fill="currentColor" className="text-cb-secondary shrink-0" aria-hidden>
    <circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" />
  </svg>
);
