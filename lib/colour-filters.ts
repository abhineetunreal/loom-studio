// "Filters" on the Customise step (Figma frame 28, 382:49033): four adjustments
// at strength 1–3 that tune whichever colourway is selected. Each rug colour is
// moved in Lab, then snapped to the nearest real yarn in the library, so the
// result is always weavable. Pure functions, safe on the client.

import type { YarnOption } from "@/types";
import { hexToLab, deltaE, type Lab } from "./color-match";

export type FilterKind = "richer" | "warmer" | "sharper" | "deeper";
export type FilterChoice = { kind: FilterKind; level: 1 | 2 | 3 };

export const FILTERS: { kind: FilterKind; title: string; detail: string }[] = [
  { kind: "richer", title: "Richer", detail: "Fuller, more saturated colour" },
  { kind: "warmer", title: "Warmer", detail: "Soft, sunlit tones" },
  { kind: "sharper", title: "Sharper", detail: "Crisper contrast between colours" },
  { kind: "deeper", title: "Deeper", detail: "Darker, moodier shades" },
];

export function filterLabel(f: FilterChoice | null) {
  if (!f) return "Original";
  return `${FILTERS.find((x) => x.kind === f.kind)?.title ?? f.kind} ${f.level}`;
}

/** Move one Lab colour by a filter. `meanL` is the average lightness of the rug (for contrast). */
function adjust(lab: Lab, f: FilterChoice, meanL: number): Lab {
  const k = f.level;
  const chroma = Math.hypot(lab.a, lab.b);
  const scaleC = (s: number) => (chroma < 1e-3 ? { a: lab.a, b: lab.b } : { a: lab.a * s, b: lab.b * s });
  switch (f.kind) {
    case "richer": {
      const c = scaleC(1 + 0.22 * k);
      return { L: lab.L - 1.5 * k, a: c.a, b: c.b };
    }
    case "warmer":
      // Pull towards warm (positive a, positive b) in proportion to strength; lighten a touch.
      return { L: lab.L + 1.5 * k, a: lab.a + 2.5 * k, b: lab.b + 6 * k };
    case "sharper": {
      // Push lightness away from the rug's mean; a little more chroma so edges read crisper.
      const c = scaleC(1 + 0.08 * k);
      return { L: meanL + (lab.L - meanL) * (1 + 0.22 * k), a: c.a, b: c.b };
    }
    case "deeper": {
      const c = scaleC(1 + 0.08 * k);
      return { L: lab.L - 7 * k, a: c.a, b: c.b };
    }
  }
}

/**
 * Apply a filter to a colourway. `base` maps each rug colour (hex) to its yarn
 * (or null for the design's own colour). Returns a full yarn map.
 */
export function applyColourFilter(
  f: FilterChoice,
  rows: { hex: string; percentage: number }[],
  base: Record<string, YarnOption | null>,
  yarns: YarnOption[]
): Record<string, YarnOption> {
  const pool = yarns.map((y) => ({ y, lab: hexToLab(y.hex) }));
  const baseLab = rows.map((r) => ({ r, lab: hexToLab(base[r.hex]?.hex ?? r.hex) }));
  const total = rows.reduce((s, r) => s + r.percentage, 0) || 1;
  const meanL = baseLab.reduce((s, x) => s + x.lab.L * x.r.percentage, 0) / total;
  const out: Record<string, YarnOption> = {};
  for (const { r, lab } of baseLab) {
    const target = adjust(lab, f, meanL);
    let best: { y: YarnOption; d: number } | null = null;
    for (const p of pool) {
      const d = deltaE(target, p.lab);
      if (!best || d < best.d) best = { y: p.y, d };
    }
    if (best) out[r.hex] = best.y;
  }
  return out;
}
