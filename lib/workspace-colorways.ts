// Auto Mode colourway generation for the desktop tool.
// Five styles from the design's "Style of change" cards. Pure, client-safe.
// Locked colours always keep their current yarn. Colours with no yarn yet are
// seeded from the nearest yarn in the library so every style works from a
// fresh design.

import type { YarnOption } from "@/types";
import { hexToLab, deltaE, type Lab } from "./color-match";

export type AutoStyle = "full" | "slight" | "tone" | "shuffle" | "random";

export const AUTO_STYLES: { id: AutoStyle; title: string; description: string }[] = [
  { id: "full", title: "Full variation", description: "Bold, all-new palette" },
  { id: "slight", title: "Slight variation", description: "Keeps it recognisable" },
  { id: "tone", title: "Tone on tone", description: "One colour family" },
  { id: "shuffle", title: "Shuffle", description: "Same colours, new places" },
  { id: "random", title: "Randomise", description: "Random selection of colours" },
];

type Row = { hex: string; percentage: number };
type YL = YarnOption & { lab: Lab; hue: number; chroma: number };

function withLab(yarns: YarnOption[]): YL[] {
  return yarns.map((y) => {
    const lab = hexToLab(y.hex);
    const chroma = Math.hypot(lab.a, lab.b);
    const hue = ((Math.atan2(lab.b, lab.a) * 180) / Math.PI + 360) % 360;
    return { ...y, lab, hue, chroma };
  });
}

const hueDiff = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};
const rnd = (n: number) => Math.floor(Math.random() * n);
const pick = <T,>(arr: T[]) => arr[rnd(arr.length)];

function nearest(target: Lab, pool: YL[], exclude: Set<string>, n = 1): YL[] {
  return pool
    .filter((y) => !exclude.has(y.id))
    .map((y) => ({ y, d: deltaE(target, y.lab) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, n)
    .map((x) => x.y);
}

export function generateColorways(
  style: AutoStyle,
  count: number,
  rows: Row[],
  currentMap: Record<string, YarnOption | null>,
  yarns: YarnOption[],
  locked: Set<string>
): Record<string, YarnOption>[] {
  const pool = withLab(yarns);
  if (pool.length === 0 || rows.length === 0) return [];
  const byId = new Map(pool.map((y) => [y.id, y]));

  // Seed: current yarn, or nearest library yarn to the design colour.
  const seed = new Map<string, YL>();
  for (const r of rows) {
    const cur = currentMap[r.hex];
    const y = cur ? byId.get(cur.id) ?? { ...cur, ...withLab([cur])[0] } : nearest(hexToLab(r.hex), pool, new Set())[0];
    if (y) seed.set(r.hex, y);
  }
  const free = rows.filter((r) => !locked.has(r.hex) && seed.has(r.hex));
  const lockedEntries: Record<string, YarnOption> = {};
  for (const r of rows) if (locked.has(r.hex) && seed.has(r.hex)) lockedEntries[r.hex] = seed.get(r.hex)!;

  const one = (): Record<string, YarnOption> => {
    const out: Record<string, YarnOption> = { ...lockedEntries };
    const used = new Set(Object.values(lockedEntries).map((y) => y.id));

    if (style === "shuffle") {
      const ys = free.map((r) => seed.get(r.hex)!);
      const sh = [...ys];
      for (let i = sh.length - 1; i > 0; i--) { const j = rnd(i + 1); [sh[i], sh[j]] = [sh[j], sh[i]]; }
      if (sh.length > 1 && sh.every((y, i) => y.id === ys[i].id)) sh.push(sh.shift()!);
      free.forEach((r, i) => { out[r.hex] = sh[i]; });
      return out;
    }

    // Tone on tone: anchor on one hue; neutrals are always allowed.
    let tonePool: YL[] = pool;
    if (style === "tone") {
      const chromatic = pool.filter((y) => y.chroma > 14);
      const anchor = chromatic.length ? pick(chromatic).hue : 0;
      tonePool = pool.filter((y) => y.chroma <= 10 || hueDiff(y.hue, anchor) <= 28);
      if (tonePool.length < free.length) tonePool = pool;
    }

    for (const r of free) {
      const s = seed.get(r.hex)!;
      let choice: YL | undefined;
      if (style === "slight") {
        const cands = nearest(s.lab, pool, used, 7).filter((y) => y.id !== s.id);
        choice = cands.length ? pick(cands.slice(0, 4)) : s;
      } else if (style === "tone") {
        // Keep the row's lightness; choose among the closest-in-lightness yarns of the family.
        const cands = tonePool
          .filter((y) => !used.has(y.id))
          .sort((a, b) => Math.abs(a.lab.L - s.lab.L) - Math.abs(b.lab.L - s.lab.L))
          .slice(0, 4);
        choice = cands.length ? pick(cands) : s;
      } else if (style === "full") {
        // New colours, same value structure: any yarn within ±14 L of the seed.
        const cands = pool.filter((y) => !used.has(y.id) && Math.abs(y.lab.L - s.lab.L) <= 14);
        choice = cands.length ? pick(cands) : pick(pool);
      } else {
        const cands = pool.filter((y) => !used.has(y.id));
        choice = cands.length ? pick(cands) : pick(pool);
      }
      out[r.hex] = choice;
      used.add(choice.id);
    }
    return out;
  };

  const results: Record<string, YarnOption>[] = [];
  const seen = new Set<string>();
  for (let attempt = 0; attempt < count * 4 && results.length < count; attempt++) {
    const m = one();
    const key = rows.map((r) => m[r.hex]?.id ?? "-").join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    results.push(m);
  }
  return results;
}
