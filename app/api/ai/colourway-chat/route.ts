// Ask Ai (inside the tool) — chat that proposes a named colour scheme for the
// current design, using only yarns from the tenant's library. Optional photo
// (room / fabric / artwork) is passed to the model as an image.
//
// Public endpoint (the tool is usable before sign-in), so: Haiku, short
// history, capped inputs, per-IP rate limit, and the model can only pick yarn
// codes that exist in the library — anything else is dropped on the way out.

import { NextRequest, NextResponse } from "next/server";
import { getCurrentTenant } from "@/lib/tenant";
import { getTenantYarns } from "@/lib/design-data";
import { anthropic } from "@/lib/ai/client";
import type Anthropic from "@anthropic-ai/sdk";
import { hexToLab, deltaE } from "@/lib/color-match";

export const maxDuration = 45;

const MODEL = "claude-haiku-4-5";
const MAX_TURNS = 8;
const MAX_TEXT = 500;
const MAX_IMAGE_BYTES = 1_800_000; // ~1.3 MB base64 budget
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

type InMsg = { role: "user" | "assistant"; text: string; imageDataUrl?: string };
type Row = { hex: string; name: string; percentage: number; currentCode?: string | null };

function rateLimited(ip: string) {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) { hits.set(ip, arr); return true; }
  arr.push(now); hits.set(ip, arr);
  return false;
}

function parseDataUrl(url: string): { media: "image/jpeg" | "image/png" | "image/webp"; data: string } | null {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(url);
  if (!m || m[2].length > MAX_IMAGE_BYTES) return null;
  return { media: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] };
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? request.headers.get("x-real-ip") ?? "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json({ error: "You've asked a lot in the last hour — try again a little later." }, { status: 429 });
  }

  let body: { designName?: string; rows?: Row[]; locked?: string[]; messages?: InMsg[] };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const rows = (body.rows ?? []).filter((r) => typeof r.hex === "string").slice(0, 24);
  const locked = new Set((body.locked ?? []).filter((x) => typeof x === "string"));
  const msgs = (body.messages ?? []).slice(-MAX_TURNS);
  if (rows.length === 0 || msgs.length === 0 || msgs[msgs.length - 1].role !== "user") {
    return NextResponse.json({ error: "Nothing to answer." }, { status: 400 });
  }

  const tenant = await getCurrentTenant();
  if (!tenant) return NextResponse.json({ error: "Unknown studio." }, { status: 400 });
  const yarns = await getTenantYarns(tenant.id);
  const byCode = new Map(yarns.map((y) => [y.code, y]));
  const yarnLines = yarns.slice(0, 450).map((y) => `${y.code}|${y.name}|${y.hex}`).join("\n");

  const rugLines = rows
    .map((r) => `${r.hex}|${r.name}|${Math.round(r.percentage)}%${r.currentCode ? `|now:${r.currentCode}` : ""}${locked.has(r.hex) ? "|LOCKED" : ""}`)
    .join("\n");

  const system = `You are the colour assistant inside Carpets Bazaar's rug design studio. The shopper is recolouring the hand-knotted design "${body.designName ?? "this rug"}". You can only use yarns from the library below (code|name|hex). The rug's colours are listed as design-hex|name|coverage|current yarn; LOCKED colours must keep their current yarn — never reassign them.

Be warm, brief and concrete, like a good textile designer: name real colours, say where they go (field, border, flowers, outlines). When the shopper describes a mood, a room, a change, or sends a photo, propose ONE complete scheme: an assignment of a library yarn code to EVERY unlocked rug colour. Preserve the design's light/dark structure unless asked otherwise (keep large light areas light, small dark accents dark). If a photo is given, draw its colours from the photo. For a follow-up like "softer border" or "keep the blues", adjust the previous scheme rather than starting over. For "try another", give a clearly different scheme.

Reply ONLY with JSON:
{"reply":"one or two short sentences to the shopper","scheme":{"name":"two-word name","description":"one sentence: what goes where","assignments":[{"hex":"#design hex","code":"YARN CODE copied exactly from the library","want":"#rrggbb the colour you intend for this slot"}]}}
Give an assignment for EVERY unlocked rug colour. Copy codes exactly as written in the library; "want" is a safety net so a slot still gets the right colour if a code is mistyped. If the shopper is just chatting and no scheme is appropriate, omit "scheme".

RUG COLOURS
${rugLines}

YARN LIBRARY
${yarnLines}`;

  const messages: Anthropic.MessageParam[] = msgs.map((m) => {
    const text = (m.text ?? "").slice(0, MAX_TEXT) || "(photo)";
    if (m.role === "user" && m.imageDataUrl) {
      const img = parseDataUrl(m.imageDataUrl);
      if (img) {
        return {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: img.media, data: img.data } },
            { type: "text", text },
          ],
        };
      }
    }
    return { role: m.role, content: text };
  });

  let text = "";
  try {
    const res = await anthropic.messages.create({ model: MODEL, max_tokens: 1600, system, messages });
    text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  } catch (err) {
    console.error("[colourway-chat] model error", err);
    const e = err as { status?: number; message?: string };
    return NextResponse.json(
      { error: "Ask Ai is unavailable right now.", detail: `${e.status ?? ""} ${String(e.message ?? "").slice(0, 160)}`.trim() },
      { status: 502 }
    );
  }

  let reply = "";
  let scheme: { name: string; description: string; assignments: { hex: string; code: string; name: string; yarnHex: string }[] } | null = null;
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    reply = String(json.reply ?? "").slice(0, 400);
    if (json.scheme && Array.isArray(json.scheme.assignments)) {
      const valid = rows.map((r) => r.hex.toLowerCase());
      const norm = (c: string) => c.replace(/\s+/g, "").toLowerCase();
      const byNorm = new Map(yarns.map((y) => [norm(y.code), y]));
      const byName = new Map(yarns.map((y) => [norm(y.name), y]));
      const labs = yarns.map((y) => ({ y, lab: hexToLab(y.hex) }));
      const nearest = (hex: string) => {
        if (!/^#[0-9a-f]{6}$/i.test(hex)) return undefined;
        const t = hexToLab(hex);
        let best: typeof labs[number] | undefined;
        let bd = Infinity;
        for (const c of labs) { const d = deltaE(t, c.lab); if (d < bd) { bd = d; best = c; } }
        return best?.y;
      };
      const seen = new Set<string>();
      const assignments = (json.scheme.assignments as { hex?: string; code?: string; want?: string }[])
        .filter((a) => typeof a.hex === "string")
        .map((a) => {
          const hex = a.hex!.toLowerCase();
          const code = typeof a.code === "string" ? a.code : "";
          const yarn =
            byCode.get(code) ?? byNorm.get(norm(code)) ?? byName.get(norm(code)) ??
            (typeof a.want === "string" ? nearest(a.want) : undefined);
          return { hex, yarn };
        })
        .filter((a) => a.yarn && valid.includes(a.hex) && !locked.has(a.hex) && !seen.has(a.hex) && seen.add(a.hex))
        .map((a) => ({ hex: a.hex, code: a.yarn!.code, name: a.yarn!.name, yarnHex: a.yarn!.hex }));
      if (assignments.length) {
        scheme = {
          name: String(json.scheme.name ?? "Scheme").slice(0, 40),
          description: String(json.scheme.description ?? "").slice(0, 200),
          assignments,
        };
      }
    }
  } catch {
    reply = text.slice(0, 400) || "Sorry — I couldn't put that into a scheme. Try describing the mood or a colour.";
  }

  return NextResponse.json({ reply, scheme });
}
