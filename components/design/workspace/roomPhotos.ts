"use client";

// Room photos for "In my room": kept on the device (localStorage), never
// uploaded. The current photo lives under cb:roomPhoto (also written by
// Step 1 "Match my room"); up to 9 recent rooms under cb:rooms.

import { extractDominantColors, hexToRgb } from "@/lib/color-match";

export const ROOM_PHOTO_KEY = "cb:roomPhoto";
const ROOMS_KEY = "cb:rooms";
const MAX_ROOMS = 9;

export type SavedRoom = { id: string; thumb: string; full: string };

export type RoomColour = { hex: string; weight: number; x: number; y: number };

export function readCurrentRoom(): string | null {
  try { return localStorage.getItem(ROOM_PHOTO_KEY); } catch { return null; }
}

export function readSavedRooms(): SavedRoom[] {
  try {
    const raw = localStorage.getItem(ROOMS_KEY);
    const arr = raw ? (JSON.parse(raw) as SavedRoom[]) : [];
    return Array.isArray(arr) ? arr.filter((r) => r && r.id && r.full) : [];
  } catch { return []; }
}

function writeRooms(rooms: SavedRoom[]) {
  // Quota is finite: drop the oldest until the write fits.
  const list = [...rooms];
  while (list.length) {
    try { localStorage.setItem(ROOMS_KEY, JSON.stringify(list)); return list; } catch { list.pop(); }
  }
  try { localStorage.removeItem(ROOMS_KEY); } catch { /* ignore */ }
  return list;
}

/** Makes the photo current and adds it to the saved rooms (most recent first). */
export function setCurrentRoom(full: string, thumb: string): SavedRoom[] {
  try { localStorage.setItem(ROOM_PHOTO_KEY, full); } catch { /* quota */ }
  const existing = readSavedRooms().filter((r) => r.full !== full);
  const room: SavedRoom = { id: `${Date.now()}`, thumb, full };
  return writeRooms([room, ...existing].slice(0, MAX_ROOMS));
}

export function removeSavedRoom(id: string): SavedRoom[] {
  return writeRooms(readSavedRooms().filter((r) => r.id !== id));
}

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => {
    const im = new Image();
    im.onload = () => res(im);
    im.onerror = () => rej(new Error("decode"));
    im.src = src;
  });
}

function draw(img: HTMLImageElement, maxEdge: number, quality: number) {
  const s = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", quality);
}

/** Decodes a chosen file into a display copy (≤1400px) and a thumbnail (≤320px). */
export async function prepareRoomFile(f: File): Promise<{ full: string; thumb: string } | null> {
  if (!f.type.startsWith("image/")) return null;
  const url = URL.createObjectURL(f);
  try {
    const img = await loadImage(url);
    return { full: draw(img, 1400, 0.85), thumb: draw(img, 320, 0.75) };
  } catch { return null; } finally { URL.revokeObjectURL(url); }
}

/**
 * The room's dominant colours with a pin position for each: the sample point
 * closest to that colour in a coarse read of the photo. Positions are
 * fractions of the photo's width and height.
 */
export async function sampleRoomColours(src: string, k = 6): Promise<RoomColour[]> {
  try {
    const img = await loadImage(src);
    const w = 96;
    const h = Math.max(1, Math.round((img.height / img.width) * w));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) return [];
    ctx.drawImage(img, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const colours = extractDominantColors(data, k);
    return colours.map((sw) => {
      const [tr, tg, tb] = hexToRgb(sw.hex);
      let best = Infinity, bx = 0.5, by = 0.5;
      for (let y = 2; y < h - 2; y += 2) {
        for (let x = 2; x < w - 2; x += 2) {
          const i = (y * w + x) * 4;
          const d = (data[i] - tr) ** 2 + (data[i + 1] - tg) ** 2 + (data[i + 2] - tb) ** 2;
          if (d < best) { best = d; bx = (x + 0.5) / w; by = (y + 0.5) / h; }
        }
      }
      return { hex: sw.hex, weight: sw.weight, x: bx, y: by };
    });
  } catch { return []; }
}

/** Short, friendly name for a room colour. */
export function roomColourName(hex: string): string {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2 / 255;
  const sat = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1)) / 255;
  if (sat < 0.09) return l > 0.8 ? "Chalk" : l > 0.6 ? "Stone" : l > 0.35 ? "Slate" : "Charcoal";
  let hue = 0;
  if (max === r) hue = ((g - b) / (max - min)) % 6;
  else if (max === g) hue = (b - r) / (max - min) + 2;
  else hue = (r - g) / (max - min) + 4;
  hue = (hue * 60 + 360) % 360;
  if (hue < 15 || hue >= 345) return l < 0.4 ? "Brick" : "Rose";
  if (hue < 40) return l < 0.35 ? "Walnut" : l < 0.6 ? "Terracotta" : "Oak";
  if (hue < 65) return l < 0.5 ? "Olive" : "Sand";
  if (hue < 160) return l < 0.4 ? "Forest" : "Sage";
  if (hue < 200) return "Teal";
  if (hue < 260) return l < 0.4 ? "Navy" : "Sky";
  if (hue < 300) return "Plum";
  return "Mauve";
}
