// Colour matching for the Step 1 "ways in" (Inspire me / Match my room).
// Pure functions, safe to import on the client. No dependencies.

export type Swatch = { hex: string; weight: number }; // weight 0..1, sums ~1
export type Lab = { L: number; a: number; b: number };

// ── Conversions ──────────────────────────────────────────────────────────────

export function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
}

export function rgbToLab(r: number, g: number, b: number): Lab {
  const lin = (c: number) => {
    c /= 255;
    return c > 0.04045 ? Math.pow((c + 0.055) / 1.055, 2.4) : c / 12.92;
  };
  const R = lin(r), G = lin(g), B = lin(b);
  let x = (R * 0.4124 + G * 0.3576 + B * 0.1805) / 0.95047;
  let y = (R * 0.2126 + G * 0.7152 + B * 0.0722) / 1.0;
  let z = (R * 0.0193 + G * 0.1192 + B * 0.9505) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  x = f(x); y = f(y); z = f(z);
  return { L: 116 * y - 16, a: 500 * (x - y), b: 200 * (y - z) };
}

export function hexToLab(hex: string): Lab {
  const [r, g, b] = hexToRgb(hex);
  return rgbToLab(r, g, b);
}

export function deltaE(a: Lab, b: Lab): number {
  return Math.sqrt((a.L - b.L) ** 2 + (a.a - b.a) ** 2 + (a.b - b.b) ** 2);
}

function chroma(l: Lab) {
  return Math.sqrt(l.a * l.a + l.b * l.b);
}

function hueDeg(l: Lab) {
  return ((Math.atan2(l.b, l.a) * 180) / Math.PI + 360) % 360;
}

// ── Palette mood (for Inspire me diversity) ──────────────────────────────────

export type Mood = "warm" | "cool" | "neutral";

/** Weighted mood of a palette: warm (reds/oranges/yellows), cool (greens/blues), neutral (low chroma). */
export function paletteMood(palette: { hex: string; percentage: number }[]): Mood {
  let warm = 0, cool = 0, neutral = 0;
  for (const e of palette) {
    const lab = hexToLab(e.hex);
    const c = chroma(lab);
    const w = e.percentage;
    if (c < 12) { neutral += w; continue; }
    const h = hueDeg(lab);
    // Lab hue: ~0-90 red→yellow (warm), 90-270 green→blue (cool), 270-360 purple/magenta (warm-ish)
    if (h < 100 || h > 300) warm += w; else cool += w;
  }
  if (neutral >= warm && neutral >= cool) return "neutral";
  return warm >= cool ? "warm" : "cool";
}

// ── Room photo → dominant colours ────────────────────────────────────────────

/**
 * Extracts up to `k` dominant colours from image pixel data (RGBA).
 * Quantises to a coarse histogram, takes the heaviest bins, merges near-duplicates.
 * Ignores near-white/near-black extremes so a bright window or shadow doesn't dominate.
 */
export function extractDominantColors(data: Uint8ClampedArray, k = 5): Swatch[] {
  const bins = new Map<number, { r: number; g: number; b: number; n: number }>();
  const step = 4 * 2; // sample every 2nd pixel
  for (let i = 0; i < data.length; i += step) {
    const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
    if (a < 200) continue;
    const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    if (lum > 245 || lum < 12) continue; // blown highlights / deep shadow
    const key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const bin = bins.get(key);
    if (bin) { bin.r += r; bin.g += g; bin.b += b; bin.n++; }
    else bins.set(key, { r, g, b, n: 1 });
  }
  const sorted = [...bins.values()].sort((x, y) => y.n - x.n);
  const picked: { lab: Lab; r: number; g: number; b: number; n: number }[] = [];
  for (const bin of sorted) {
    if (picked.length >= k) break;
    const r = bin.r / bin.n, g = bin.g / bin.n, b = bin.b / bin.n;
    const lab = rgbToLab(r, g, b);
    const near = picked.find((p) => deltaE(p.lab, lab) < 14);
    if (near) { near.n += bin.n; continue; }
    picked.push({ lab, r, g, b, n: bin.n });
  }
  const total = picked.reduce((s, p) => s + p.n, 0) || 1;
  return picked.map((p) => ({ hex: rgbToHex(p.r, p.g, p.b), weight: p.n / total }));
}

// ── Design scoring ───────────────────────────────────────────────────────────

export type MatchMode = "blend" | "contrast";

/**
 * Scores a design palette against room swatches. Returns 0..100.
 *   blend    — how closely the rug's main colours sit to the room's colours
 *   contrast — how much the rug stands out (far in hue/lightness) while still
 *              having real colour (grey-on-grey is not "standing out")
 */
export function scoreDesign(
  palette: { hex: string; percentage: number }[],
  room: Swatch[],
  mode: MatchMode
): number {
  if (palette.length === 0 || room.length === 0) return 0;
  const pal = palette.map((e) => ({ lab: hexToLab(e.hex), w: e.percentage }));
  const palTotal = pal.reduce((s, p) => s + p.w, 0) || 1;
  const roomLab = room.map((s) => ({ lab: hexToLab(s.hex), w: s.weight }));

  // For each design colour, distance to the nearest room colour (weighted by rug coverage).
  let dist = 0;
  for (const p of pal) {
    const d = Math.min(...roomLab.map((r) => deltaE(p.lab, r.lab)));
    dist += (d * p.w) / palTotal;
  }
  // And for each room colour, nearest design colour (so the rug "picks up" the room).
  let pickUp = 0;
  for (const r of roomLab) {
    const d = Math.min(...pal.map((p) => deltaE(p.lab, r.lab)));
    pickUp += d * r.w;
  }
  const blendDist = 0.5 * dist + 0.5 * pickUp; // ~0 (identical) .. ~80 (opposite)

  if (mode === "blend") {
    return clamp(100 - blendDist * 1.6);
  }

  // Contrast: reward distance, but require the rug to carry chroma.
  const rugChroma = pal.reduce((s, p) => s + chroma(p.lab) * p.w, 0) / palTotal;
  const chromaBoost = Math.min(1, rugChroma / 30); // 0 for greys, 1 at saturated
  return clamp((blendDist * 3) * (0.4 + 0.6 * chromaBoost));
}

function clamp(v: number) {
  return Math.max(0, Math.min(100, Math.round(v)));
}

/**
 * Picks `n` designs that are as different from each other as possible by mood,
 * with randomness so repeated calls surprise. `exclude` avoids repeats.
 */
export function pickDiverse<T extends { id: string; paletteTop?: { hex: string; percentage: number }[] }>(
  designs: T[],
  n = 3,
  exclude: Set<string> = new Set()
): T[] {
  const pool = designs.filter((d) => !exclude.has(d.id));
  const src = pool.length >= n ? pool : designs;
  const byMood: Record<Mood, T[]> = { warm: [], cool: [], neutral: [] };
  for (const d of src) byMood[paletteMood(d.paletteTop ?? [])].push(d);
  const order: Mood[] = ["warm", "cool", "neutral"].sort(() => Math.random() - 0.5) as Mood[];
  const out: T[] = [];
  const used = new Set<string>();
  // One from each mood first, then fill from whatever's left.
  for (const m of order) {
    const cand = byMood[m].filter((d) => !used.has(d.id));
    if (cand.length && out.length < n) {
      const pick = cand[Math.floor(Math.random() * cand.length)];
      out.push(pick); used.add(pick.id);
    }
  }
  const rest = src.filter((d) => !used.has(d.id)).sort(() => Math.random() - 0.5);
  while (out.length < n && rest.length) { const d = rest.pop()!; out.push(d); }
  return out;
}
