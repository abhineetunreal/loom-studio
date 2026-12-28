// Size & finish rules shared by the studio's Size panel and the website hand-off.
// Mirrors the website product page (theme product-page.js / inc/custom-size.php):
// custom sizes are priced from the rug's own standard sizes — per-sq-ft rate of
// the nearest standard size by area, plus the oversize uplift. The server
// recomputes on add-to-cart, so this only has to agree with it.

import type { WooSize } from "./woo-product";

export const CUSTOM_MIN = 2;
export const CUSTOM_MAX_W = 16;
export const CUSTOM_MAX_L = 25;
export const CUSTOM_STEP = 0.5;
export const ANTI_SKID_PRICE = 30;

export const EDGE_OPTIONS = ["with fringe", "without fringe", "custom edge"] as const;
export type EdgeFinish = (typeof EDGE_OPTIONS)[number];

/** "8'x10'", "8′x10′", "8 x 10 ft" → { w: 8, l: 10 } */
export function parseSizeLabel(label: string): { w: number; l: number } | null {
  const m = label.match(/(\d+(?:\.\d+)?)\D+(\d+(?:\.\d+)?)/);
  return m ? { w: parseFloat(m[1]), l: parseFloat(m[2]) } : null;
}

export function customInRange(w: number, l: number) {
  return w >= CUSTOM_MIN && l >= CUSTOM_MIN && w <= CUSTOM_MAX_W && l <= CUSTOM_MAX_L;
}

export function oversizeUplift(w: number, l: number) {
  if (w >= 14 && l >= 20) return 0.2;
  if (w >= 14 || l >= 18) return 0.15;
  if (w >= 12.5 || l >= 16.5) return 0.1;
  return 0;
}

export type CustomQuote = { price: number; variationId: number; rate: number; uplift: number };

export function quoteCustom(sizes: WooSize[], w: number, l: number): CustomQuote | null {
  if (!customInRange(w, l)) return null;
  const area = w * l;
  let best: { diff: number; rate: number; variationId: number } | null = null;
  for (const s of sizes) {
    const d = parseSizeLabel(s.label);
    if (!d || !(s.price > 0)) continue;
    const va = d.w * d.l;
    const diff = Math.abs(va - area);
    if (!best || diff < best.diff) best = { diff, rate: s.price / va, variationId: s.variationId };
  }
  if (!best) return null;
  const uplift = oversizeUplift(w, l);
  return { price: Math.round(best.rate * area * (1 + uplift)), variationId: best.variationId, rate: best.rate, uplift };
}

/** 8.5 → "8 ft 6 in" */
export function feetLabel(n: number) {
  const ft = Math.floor(n);
  const inches = Math.round((n - ft) * 12);
  return `${ft} ft ${inches} in`;
}

/** Snap to the half-foot grid and clamp to the allowed range. */
export function snapDim(n: number, max: number) {
  const v = Math.round(n / CUSTOM_STEP) * CUSTOM_STEP;
  return Math.min(max, Math.max(CUSTOM_MIN, v));
}
