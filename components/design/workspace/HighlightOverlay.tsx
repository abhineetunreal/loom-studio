"use client";

// Dims everything on the rug except the pixels of one palette colour, so a
// colour in the side panel can be "found" on the canvas. Independent of the
// recolour engine: it reads the original design PNG itself and paints a mask
// on a transparent canvas layered above RecolorCanvas.

import { useEffect, useRef } from "react";

type Props = {
  imageUrl: string;
  width: number;
  height: number;
  /** Palette hex to keep visible; null = overlay hidden. */
  hex: string | null;
};

export default function HighlightOverlay({ imageUrl, width, height, hex }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pixelsRef = useRef<Uint8ClampedArray | null>(null);
  const loadedUrl = useRef<string | null>(null);

  function draw(target: string | null) {
    const canvas = canvasRef.current;
    const px = pixelsRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width; canvas.height = height;
    }
    ctx.clearRect(0, 0, width, height);
    if (!target || !px) return;
    const r = parseInt(target.slice(1, 3), 16);
    const g = parseInt(target.slice(3, 5), 16);
    const b = parseInt(target.slice(5, 7), 16);
    const out = ctx.createImageData(width, height);
    const o = out.data;
    for (let i = 0; i < px.length; i += 4) {
      const keep = px[i] === r && px[i + 1] === g && px[i + 2] === b;
      if (!keep && px[i + 3] !== 0) {
        o[i] = 251; o[i + 1] = 250; o[i + 2] = 248; o[i + 3] = 190; // page-tint veil
      }
    }
    ctx.putImageData(out, 0, 0);
  }

  // Load the design pixels once per imageUrl.
  useEffect(() => {
    let cancelled = false;
    pixelsRef.current = null;
    loadedUrl.current = null;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const c = document.createElement("canvas");
      c.width = width; c.height = height;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, width, height);
      try {
        pixelsRef.current = ctx.getImageData(0, 0, width, height).data;
        loadedUrl.current = imageUrl;
        draw(hex);
      } catch { /* tainted canvas — overlay simply stays off */ }
    };
    img.src = imageUrl;
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imageUrl, width, height]);

  useEffect(() => { draw(hex); }, [hex]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      className={`absolute inset-0 w-full h-full rounded-xl pointer-events-none transition-opacity duration-200 ${
        hex ? "opacity-100" : "opacity-0"
      }`}
    />
  );
}
