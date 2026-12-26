"use client";

// Crop handles over the rug (Figma 217:33508). Preview only: the crop
// changes what the customer sees, never what is ordered.

import { useRef } from "react";

export type CropRect = { x: number; y: number; w: number; h: number }; // fractions of the rug

const MIN = 0.12;

export function CropOverlay({ rect, onChange }: { rect: CropRect; onChange: (r: CropRect) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ kind: string; sx: number; sy: number; start: CropRect } | null>(null);

  const begin = (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    drag.current = { kind: el.dataset.k ?? "move", sx: e.clientX, sy: e.clientY, start: rect };
  };
  const move = (e: React.PointerEvent) => {
    const d = drag.current, el = ref.current;
    if (!d || !el) return;
    const b = el.getBoundingClientRect();
    const dx = (e.clientX - d.sx) / b.width, dy = (e.clientY - d.sy) / b.height;
    let { x, y, w, h } = d.start;
    const k = d.kind;
    if (k === "move") { x = Math.min(Math.max(0, x + dx), 1 - w); y = Math.min(Math.max(0, y + dy), 1 - h); }
    else {
      if (k.includes("w")) { const nx = Math.min(Math.max(0, x + dx), x + w - MIN); w += x - nx; x = nx; }
      if (k.includes("e")) { w = Math.min(Math.max(MIN, w + dx), 1 - x); }
      if (k.includes("n")) { const ny = Math.min(Math.max(0, y + dy), y + h - MIN); h += y - ny; y = ny; }
      if (k.includes("s")) { h = Math.min(Math.max(MIN, h + dy), 1 - y); }
    }
    onChange({ x, y, w, h });
  };
  const end = () => { drag.current = null; };

  const pct = (v: number) => `${v * 100}%`;
  const corner = "absolute size-5 border-white border-[3px] pointer-events-auto";
  const edge = "absolute bg-white rounded-sm pointer-events-auto shadow";

  return (
    <div ref={ref} className="absolute inset-0 z-20 select-none touch-none" onPointerMove={move} onPointerUp={end} onPointerCancel={end}>
      {/* dim outside the crop */}
      <div className="absolute left-0 right-0 top-0 bg-cb-primary/45" style={{ height: pct(rect.y) }} />
      <div className="absolute left-0 right-0 bottom-0 bg-cb-primary/45" style={{ height: pct(1 - rect.y - rect.h) }} />
      <div className="absolute left-0 bg-cb-primary/45" style={{ top: pct(rect.y), height: pct(rect.h), width: pct(rect.x) }} />
      <div className="absolute right-0 bg-cb-primary/45" style={{ top: pct(rect.y), height: pct(rect.h), width: pct(1 - rect.x - rect.w) }} />

      {/* the crop */}
      <div
        className="absolute cursor-move border border-dashed border-white/90 [outline:1px_dashed_rgba(48,27,31,.6)] [outline-offset:-2px]"
        style={{ left: pct(rect.x), top: pct(rect.y), width: pct(rect.w), height: pct(rect.h) }}
        data-k="move" onPointerDown={begin}
      >
        <span data-k="nw" onPointerDown={begin} className={`${corner} -left-1 -top-1 border-r-0 border-b-0 cursor-nwse-resize`} />
        <span data-k="ne" onPointerDown={begin} className={`${corner} -right-1 -top-1 border-l-0 border-b-0 cursor-nesw-resize`} />
        <span data-k="sw" onPointerDown={begin} className={`${corner} -left-1 -bottom-1 border-r-0 border-t-0 cursor-nesw-resize`} />
        <span data-k="se" onPointerDown={begin} className={`${corner} -right-1 -bottom-1 border-l-0 border-t-0 cursor-nwse-resize`} />
        <span data-k="n" onPointerDown={begin} className={`${edge} left-1/2 -translate-x-1/2 -top-[3px] w-7 h-1.5 cursor-ns-resize`} />
        <span data-k="s" onPointerDown={begin} className={`${edge} left-1/2 -translate-x-1/2 -bottom-[3px] w-7 h-1.5 cursor-ns-resize`} />
        <span data-k="w" onPointerDown={begin} className={`${edge} top-1/2 -translate-y-1/2 -left-[3px] h-7 w-1.5 cursor-ew-resize`} />
        <span data-k="e" onPointerDown={begin} className={`${edge} top-1/2 -translate-y-1/2 -right-[3px] h-7 w-1.5 cursor-ew-resize`} />
      </div>
    </div>
  );
}
