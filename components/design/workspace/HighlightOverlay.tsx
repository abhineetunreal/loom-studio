"use client";

// Draws a white border around every area of one palette colour, so a colour
// in the side panel can be "found" on the canvas (Figma 45:2445: "The white
// border defines the selected area"). The rest of the rug is left as is. Independent of the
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
    const n = width * height;
    const mask = new Uint8Array(n);
    for (let i = 0, p = 0; p < n; i += 4, p++) {
      if (px[i] === r && px[i + 1] === g && px[i + 2] === b && px[i + 3] !== 0) mask[p] = 1;
    }
    // Border = non-selected pixel within `rad` px of a selected pixel (separable dilation).
    const rad = Math.max(2, Math.round(Math.max(width, height) / 600));
    const h = new Uint8Array(n);
    for (let y = 0; y < height; y++) {
      const row = y * width;
      let run = 0; // distance since the last selected pixel to the left
      for (let x = 0; x < width; x++) { run = mask[row + x] ? 0 : run + 1; if (run <= rad) h[row + x] = 1; }
      run = rad + 1;
      for (let x = width - 1; x >= 0; x--) { run = mask[row + x] ? 0 : run + 1; if (run <= rad) h[row + x] = 1; }
    }
    const out = ctx.createImageData(width, height);
    const o = out.data;
    const col = new Int32Array(width).fill(rad + 1); // distance since last h pixel above
    const mark = (p: number) => { const i = p * 4; o[i] = 255; o[i + 1] = 255; o[i + 2] = 255; o[i + 3] = 235; };
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        col[x] = h[p] ? 0 : col[x] + 1;
        if (col[x] <= rad && !mask[p]) mark(p);
      }
    }
    col.fill(rad + 1);
    for (let y = height - 1; y >= 0; y--) {
      for (let x = 0; x < width; x++) {
        const p = y * width + x;
        col[x] = h[p] ? 0 : col[x] + 1;
        if (col[x] <= rad && !mask[p]) mark(p);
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
