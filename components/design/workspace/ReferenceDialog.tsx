"use client";

// "Reference" — upload a photo (room, fabric, artwork) and pull a colour
// scheme from it. Returns the photo's dominant colours; the workspace maps
// them onto the rug's colours by lightness rank so the design's structure
// (dark field, light border…) is preserved.

import { useRef, useState } from "react";
import { extractDominantColors, type Swatch } from "@/lib/color-match";

export type Reference = { preview: string; swatches: Swatch[] };

export async function readReference(file: File, k: number): Promise<Reference> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = () => rej(new Error("decode"));
      im.src = url;
    });
    const a = document.createElement("canvas");
    const s = Math.min(1, 200 / Math.max(img.width, img.height));
    a.width = Math.max(1, Math.round(img.width * s));
    a.height = Math.max(1, Math.round(img.height * s));
    const ctx = a.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas");
    ctx.drawImage(img, 0, 0, a.width, a.height);
    const swatches = extractDominantColors(ctx.getImageData(0, 0, a.width, a.height).data, k);
    const p = document.createElement("canvas");
    const ps = Math.min(1, 320 / Math.max(img.width, img.height));
    p.width = Math.round(img.width * ps);
    p.height = Math.round(img.height * ps);
    p.getContext("2d")?.drawImage(img, 0, 0, p.width, p.height);
    if (swatches.length === 0) throw new Error("empty");
    return { preview: p.toDataURL("image/jpeg", 0.8), swatches };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function ReferenceDialog({
  colourCount,
  onClose,
  onApply,
}: {
  colourCount: number;
  onClose: () => void;
  onApply: (ref: Reference) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) { setError("Please choose an image."); return; }
    setBusy(true); setError(null);
    try {
      onApply(await readReference(file, Math.min(8, Math.max(3, colourCount))));
    } catch {
      setError("Couldn't read that image. Try a different one.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[360px] bg-cb-surface border border-cb-border-default rounded-2xl shadow-pop p-4 flex flex-col gap-4"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-cb-primary">Match colours to a photo</h2>
            <p className="text-[13px] text-cb-secondary mt-0.5">
              A room, a fabric, a painting — we’ll pull its colours and recolour the rug to
              suit. Locked colours stay as they are. You can undo in one step.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-cb-page text-cb-secondary text-lg leading-none">×</button>
        </div>
        <div
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]); }}
          onClick={() => inputRef.current?.click()}
          className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 flex flex-col items-center gap-2 text-center transition-colors ${
            dragging ? "border-cb-primary bg-white" : "border-cb-border-default hover:bg-white"
          }`}
        >
          <span className="text-sm font-semibold text-cb-primary">
            {busy ? "Reading colours…" : "Drop an image here or click to choose"}
          </span>
          <span className="text-xs text-cb-secondary">Stays on your device — only the colours are read.</span>
          <input ref={inputRef} type="file" accept="image/*" className="hidden"
            onChange={(e) => handleFile(e.target.files?.[0])} />
        </div>
        {error && <p className="text-xs text-red-700">{error}</p>}
      </div>
    </div>
  );
}
