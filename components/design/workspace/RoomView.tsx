"use client";

// "In my room" — Figma 226:35354 (upload), 226:35488 (rug placed),
// 226:35622 (drag the rug in from the panel), 226:35764 (room colours).
// The rug is a snapshot of the live canvas, laid on the photo in
// perspective; drag it to move, pull a corner to resize.

import { useEffect, useRef, useState } from "react";
import * as I from "./icons";
import type { RoomColour } from "./roomPhotos";

export const RUG_DRAG_TYPE = "application/x-cb-rug";

export type RugPlacement = { x: number; y: number; w: number }; // fractions of the photo box

const TILT = 70; // flat on the floor, as in 226:35798
const PERSPECTIVE = 1200;

type Props = {
  snapshot: string | null;
  aspect: number;
  photo: string | null;
  placement: RugPlacement | null;
  onPlacement: (p: RugPlacement | null) => void;
  pins: RoomColour[];
  onChooseFile: (f: File | undefined) => void;
  hasSavedRooms?: boolean;
};

export function RoomView({ snapshot, aspect, photo, placement, onPlacement, pins, onChooseFile, hasSavedRooms }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<"file" | "rug" | null>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, [photo]);

  const dragKind = (e: React.DragEvent) =>
    e.dataTransfer.types.includes(RUG_DRAG_TYPE) ? "rug" : e.dataTransfer.types.includes("Files") ? "file" : null;

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const kind = dragKind(e);
    setOver(null);
    if (kind === "file") { onChooseFile(e.dataTransfer.files?.[0]); return; }
    if (kind === "rug" && boxRef.current) {
      const r = boxRef.current.getBoundingClientRect();
      onPlacement({ x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height, w: 0.72 });
    }
  };

  const input = (
    <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { onChooseFile(e.target.files?.[0]); e.target.value = ""; }} />
  );

  // ── Upload box (226:35387) ──────────────────────────────────────────────
  if (!photo) {
    return (
      <div
        className={`absolute inset-0 rounded-xl bg-cb-surface border-[1.5px] border-dashed flex items-center justify-center ${over ? "border-cb-primary bg-cb-page" : "border-[#c98f73]"}`}
        onDragOver={(e) => { if (dragKind(e) === "file") { e.preventDefault(); setOver("file"); } }}
        onDragLeave={() => setOver(null)}
        onDrop={onDrop}
      >
        <div className="flex flex-col items-center gap-6 text-center">
          <div className="bg-cb-page p-5 rounded-[36px] text-cb-primary"><I.ImagePlus width={28} height={28} strokeWidth={1.75} /></div>
          <div className="flex flex-col gap-1.5">
            <p className="text-[20px] leading-[26px] font-semibold text-cb-primary">Drop a photo of your room here</p>
            <p className="text-sm leading-5 text-cb-secondary">Stand back so the floor is in view. JPG or PNG.</p>
          </div>
          <button onClick={() => fileRef.current?.click()} className="h-12 px-5 rounded-lg bg-cb-action text-white text-sm font-semibold flex items-center gap-2 hover:bg-cb-action-hover">
            <I.ImageUp /> Choose a photo
          </button>
          {hasSavedRooms && <p className="text-[13px] leading-[18px] text-cb-secondary">Or pick one of your saved rooms</p>}
        </div>
        {input}
      </div>
    );
  }

  // ── Room photo with the rug (226:35797) ────────────────────────────────
  return (
    <div
      ref={boxRef}
      className="absolute inset-0 rounded-xl overflow-hidden bg-cb-page select-none"
      onDragOver={(e) => { const k = dragKind(e); if (k) { e.preventDefault(); setOver(k); } }}
      onDragLeave={(e) => { if (!boxRef.current?.contains(e.relatedTarget as Node)) setOver(null); }}
      onDrop={onDrop}
    >
      <img src={photo} alt="" className="absolute inset-0 w-full h-full object-cover pointer-events-none" draggable={false} />

      {placement && box.w > 0 && (
        <RugLayer snapshot={snapshot} aspect={aspect} box={box} placement={placement} onChange={onPlacement} />
      )}

      {/* Drop target while the rug is dragged in from the panel (226:35622) */}
      {!placement && (
        <button
          type="button"
          onClick={() => onPlacement({ x: 0.5, y: 0.76, w: 0.78 })}
          className={`absolute left-[8%] right-[8%] bottom-[14%] h-[26%] rounded-sm border-2 border-dashed flex items-center justify-center transition-colors cursor-pointer ${over === "rug" ? "border-white bg-white/70" : "border-white/70 bg-white/35 hover:bg-white/55"}`}
        >
          <span className="bg-cb-action text-white text-[13px] font-semibold px-3.5 py-2 rounded-full">Place your rug here</span>
        </button>
      )}

      {/* Room colour pins (226:35799…) */}
      {pins.map((p) => (
        <span
          key={p.hex}
          title={p.hex}
          className="absolute size-7 -ml-3.5 -mt-3.5 rounded-full border-[3px] border-white shadow-[0_2px_6px_rgba(0,0,0,0.35)] pointer-events-none"
          style={{ left: `${p.x * 100}%`, top: `${p.y * 100}%`, backgroundColor: `${p.hex}66` }}
        />
      ))}
      {pins.length > 0 && (
        <div className="absolute left-4 top-4 bg-cb-action text-white text-[13px] leading-[18px] font-medium pl-3 pr-3.5 py-[9px] rounded-[20px] flex items-center gap-2">
          <PaletteIcon /> {pins.length} colours found in your room
        </div>
      )}

      <button
        onClick={() => fileRef.current?.click()}
        className="absolute left-1/2 -translate-x-1/2 bottom-5 h-9 px-3.5 rounded-lg bg-white border border-cb-primary text-[13px] font-semibold text-cb-primary flex items-center gap-2 hover:bg-cb-surface"
      >
        <I.ImageUp /> Change photo
      </button>
      {input}
    </div>
  );
}

/* ── the rug on the floor ─────────────────────────────────────────────────── */

function corners(W: number, H: number) {
  const t = (TILT * Math.PI) / 180;
  const pt = (sx: number, sy: number) => {
    const z = sy * Math.sin(t);
    const s = PERSPECTIVE / (PERSPECTIVE - z);
    return { x: sx * s, y: sy * Math.cos(t) * s, s };
  };
  return {
    tl: pt(-W / 2, -H / 2), tr: pt(W / 2, -H / 2),
    bl: pt(-W / 2, H / 2), br: pt(W / 2, H / 2),
  };
}

function RugLayer({ snapshot, aspect, box, placement, onChange }: {
  snapshot: string | null; aspect: number; box: { w: number; h: number };
  placement: RugPlacement; onChange: (p: RugPlacement) => void;
}) {
  const move = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const W = placement.w * box.w;
  const H = W / aspect;
  const c = corners(W, H);
  const cx = placement.x * box.w, cy = placement.y * box.h;

  const startResize = (corner: "tl" | "tr" | "bl" | "br") => (e: React.PointerEvent) => {
    e.stopPropagation();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    const scale = c[corner].s;
    const onMove = (ev: PointerEvent) => {
      const r = el.parentElement!.getBoundingClientRect();
      const dx = Math.abs(ev.clientX - r.left - cx) / scale;
      onChange({ ...placement, w: Math.max(0.15, Math.min(0.98, (dx * 2) / box.w)) });
    };
    const onUp = () => { el.removeEventListener("pointermove", onMove); el.removeEventListener("pointerup", onUp); };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
  };

  return (
    <>
      <div
        className="absolute cursor-grab active:cursor-grabbing"
        style={{ left: cx, top: cy, width: 0, height: 0, perspective: `${PERSPECTIVE}px` }}
        onPointerDown={(e) => { move.current = { x: e.clientX, y: e.clientY, px: placement.x, py: placement.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          if (!move.current) return;
          onChange({
            ...placement,
            x: Math.max(0.05, Math.min(0.95, move.current.px + (e.clientX - move.current.x) / box.w)),
            y: Math.max(0.05, Math.min(0.98, move.current.py + (e.clientY - move.current.y) / box.h)),
          });
        }}
        onPointerUp={() => { move.current = null; }}
      >
        <div
          style={{
            width: W, height: H, marginLeft: -W / 2, marginTop: -H / 2,
            transform: `rotateX(${TILT}deg)`,
            boxShadow: "0 30px 40px -20px rgba(0,0,0,0.5)",
          }}
        >
          {snapshot ? <img src={snapshot} alt="" className="w-full h-full object-fill" draggable={false} /> : <div className="w-full h-full bg-cb-page" />}
        </div>
      </div>
      {(["tl", "tr", "bl", "br"] as const).map((k) => (
        <span
          key={k}
          onPointerDown={startResize(k)}
          className="absolute size-3 -ml-1.5 -mt-1.5 rounded-full bg-white border border-cb-primary shadow-[0_1px_3px_rgba(0,0,0,0.4)] cursor-nwse-resize"
          style={{ left: cx + c[k].x, top: cy + c[k].y }}
        />
      ))}
    </>
  );
}

const PaletteIcon = () => (
  <svg viewBox="0 0 24 24" width={16} height={16} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="13.5" cy="6.5" r=".5" fill="currentColor" /><circle cx="17.5" cy="10.5" r=".5" fill="currentColor" />
    <circle cx="8.5" cy="7.5" r=".5" fill="currentColor" /><circle cx="6.5" cy="12.5" r=".5" fill="currentColor" />
    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.9 0 1.7-.7 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.7-1.7 1.7-1.7H16c3.3 0 6-2.7 6-6 0-4.9-4.5-8.4-10-8.4Z" />
  </svg>
);
