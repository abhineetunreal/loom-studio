"use client";

// Small-resolution copy of the design's pixels, used for cheap thumbnail
// previews of candidate colourways (Auto Mode cards, Ask Ai scheme cards).
// Nearest-neighbour downsample keeps palette-exact colours.

import { useEffect, useState } from "react";
import type { YarnOption } from "@/types";

export type SmallPixels = { data: Uint8ClampedArray; width: number; height: number };

export function useDesignPixels(imageUrl: string, width: number, height: number, maxW = 220) {
  const [px, setPx] = useState<(SmallPixels & { url: string }) | null>(null);
  useEffect(() => {
    let cancelled = false;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => {
      if (cancelled) return;
      const s = Math.min(1, maxW / width);
      const w = Math.max(1, Math.round(width * s));
      const h = Math.max(1, Math.round(height * s));
      const c = document.createElement("canvas");
      c.width = w; c.height = h;
      const ctx = c.getContext("2d", { willReadFrequently: true });
      if (!ctx) return;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, w, h);
      try { setPx({ data: ctx.getImageData(0, 0, w, h).data, width: w, height: h, url: imageUrl }); } catch { /* tainted */ }
    };
    img.src = imageUrl;
    return () => { cancelled = true; };
  }, [imageUrl, width, height, maxW]);
  return px && px.url === imageUrl ? px : null;
}

const hexToRgb = (hex: string) => [
  parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16),
];

/** Recolours the small pixels with `map` (design hex → yarn) and returns a data URL. */
export function renderPreview(px: SmallPixels, map: Record<string, YarnOption | null | undefined>): string {
  const lut = new Map<number, [number, number, number]>();
  for (const [hex, yarn] of Object.entries(map)) {
    if (!yarn) continue;
    const [r, g, b] = hexToRgb(hex);
    lut.set((r << 16) | (g << 8) | b, hexToRgb(yarn.hex) as [number, number, number]);
  }
  const out = new Uint8ClampedArray(px.data);
  for (let i = 0; i < out.length; i += 4) {
    const key = (out[i] << 16) | (out[i + 1] << 8) | out[i + 2];
    const to = lut.get(key);
    if (to) { out[i] = to[0]; out[i + 1] = to[1]; out[i + 2] = to[2]; }
  }
  const c = document.createElement("canvas");
  c.width = px.width; c.height = px.height;
  const ctx = c.getContext("2d");
  if (!ctx) return "";
  ctx.putImageData(new ImageData(out, px.width, px.height), 0, 0);
  return c.toDataURL("image/png");
}
