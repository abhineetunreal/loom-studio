"use client";

// Compare — side-by-side rug previews of "Now" and chosen History schemes.
// Picks persist in the workspace so the "Compare (n)" pill shows the count.

import { useEffect } from "react";
import type { YarnOption } from "@/types";
import { renderPreview, type SmallPixels } from "./useDesignPixels";
import * as I from "./icons";

export type CompareItem = {
  id: string;
  label: string;
  map: Record<string, YarnOption | null>;
};

export default function CompareView({
  pixels,
  rows,
  now,
  schemes,
  chosen,
  onToggle,
  onUse,
  onClose,
}: {
  pixels: SmallPixels | null;
  rows: { hex: string }[];
  now: Record<string, YarnOption | null>;
  schemes: CompareItem[];
  chosen: Set<string>;
  onToggle: (id: string) => void;
  onUse: (map: Record<string, YarnOption | null>) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const items: CompareItem[] = [{ id: "now", label: "Now", map: now }, ...schemes.filter((s) => chosen.has(s.id))];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true"
        className="w-full max-w-[1200px] max-h-[92vh] bg-cb-surface rounded-2xl shadow-card flex flex-col overflow-hidden">
        <div className="h-16 shrink-0 border-b border-cb-border-default flex items-center gap-3 px-6">
          <I.Columns />
          <p className="flex-1 text-base font-semibold text-cb-primary">Compare colourways</p>
          <button onClick={onClose} aria-label="Close" className="w-8 h-8 rounded-full hover:bg-cb-page text-cb-secondary text-lg leading-none">×</button>
        </div>

        <div className="flex-1 min-h-0 flex">
          {/* Chooser */}
          <div className="w-[260px] shrink-0 border-r border-cb-border-default p-5 flex flex-col gap-3 overflow-y-auto">
            <p className="text-[13px] font-semibold text-cb-primary">Choose up to 3 to compare with Now</p>
            {schemes.length === 0 && (
              <p className="text-[13px] text-cb-secondary">Nothing saved yet. Apply an Auto option, an Ask Ai scheme or a Reference, or press <span className="font-semibold">Save current</span> under History, and it will appear here.</p>
            )}
            {schemes.map((s) => {
              const on = chosen.has(s.id);
              const full = !on && chosen.size >= 3;
              return (
                <button key={s.id} onClick={() => !full && onToggle(s.id)} disabled={full}
                  className={`flex flex-col gap-1.5 p-2 rounded-xl border text-left ${on ? "border-[1.5px] border-cb-primary bg-white" : "border-cb-border-default hover:bg-white"} ${full ? "opacity-40 cursor-not-allowed" : ""}`}>
                  <span className="flex h-7 rounded-md overflow-hidden">
                    {rows.slice(0, 6).map((r) => <span key={r.hex} className="flex-1" style={{ backgroundColor: s.map[r.hex]?.hex ?? r.hex }} />)}
                  </span>
                  <span className="flex items-center gap-1.5 text-xs font-semibold text-cb-primary">
                    <span className={`size-4 rounded border flex items-center justify-center ${on ? "bg-cb-action border-cb-action text-white" : "border-cb-border-default"}`}>{on && <I.Check width={11} height={11} />}</span>
                    {s.label}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Side by side */}
          <div className="flex-1 min-w-0 p-6 overflow-auto">
            <div className="grid gap-5" style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}>
              {items.map((it) => {
                const src = pixels ? renderPreview(pixels, it.map) : "";
                return (
                  <div key={it.id} className="flex flex-col gap-3">
                    <div className="bg-cb-page rounded-xl p-4 flex items-center justify-center min-h-[320px]">
                      {src ? <img src={src} alt={it.label} className="max-h-[52vh] w-auto max-w-full object-contain shadow-design-card" /> : <span className="text-xs text-cb-secondary">Preview</span>}
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-cb-primary truncate">{it.label}</p>
                        <span className="flex h-3 w-28 rounded overflow-hidden mt-1">
                          {rows.slice(0, 6).map((r) => <span key={r.hex} className="flex-1" style={{ backgroundColor: it.map[r.hex]?.hex ?? r.hex }} />)}
                        </span>
                      </div>
                      {it.id !== "now" && (
                        <button onClick={() => { onUse(it.map); onClose(); }}
                          className="h-9 px-3.5 rounded-md bg-cb-action text-white text-[13px] font-semibold hover:bg-cb-action-hover shrink-0">
                          Use this
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
