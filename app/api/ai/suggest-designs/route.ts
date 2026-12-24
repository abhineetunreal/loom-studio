// Ask Ai (Step 1) — ranks the catalogue for a free-text brief.
//
// Public endpoint (customers use it before signing in), so it is deliberately
// narrow: it only ranks among the design IDs the client is already allowed to
// see (those come from the tier/private-filtered catalogue), runs on Haiku,
// caps input length, and rate-limits per IP.

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getCurrentTenant } from "@/lib/tenant";
import { anthropic } from "@/lib/ai/client";

export const maxDuration = 30;

const MODEL = "claude-haiku-4-5";
const MAX_QUERY_CHARS = 300;
const MAX_IDS = 400;
const MAX_PICKS = 8;

// Per-instance in-memory limiter. Serverless instances don't share it, so this
// is a soft cap — enough to stop a runaway client, not a security boundary.
const RATE_LIMIT = 10; // queries
const RATE_WINDOW_MS = 60 * 60 * 1000;
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (arr.length >= RATE_LIMIT) { hits.set(ip, arr); return true; }
  arr.push(now); hits.set(ip, arr);
  return false;
}

type Pick = { id: string; reason: string };

export async function POST(request: NextRequest) {
  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ?? "unknown";
  if (rateLimited(ip)) {
    return NextResponse.json(
      { error: "You've asked a lot in the last hour — try again a little later." },
      { status: 429 }
    );
  }

  let body: { query?: string; designIds?: string[] };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const query = (body.query ?? "").trim().slice(0, MAX_QUERY_CHARS);
  const ids = Array.isArray(body.designIds)
    ? body.designIds.filter((x): x is string => typeof x === "string").slice(0, MAX_IDS)
    : [];
  if (!query) return NextResponse.json({ error: "Tell us what you're looking for." }, { status: 400 });
  if (ids.length === 0) return NextResponse.json({ picks: [] });

  const tenant = await getCurrentTenant();
  const designs = await db.design.findMany({
    where: { id: { in: ids }, isActive: true, ...(tenant ? { tenantId: tenant.id } : {}) },
    select: { id: true, name: true, palette: true, collection: { select: { name: true } } },
  });
  if (designs.length === 0) return NextResponse.json({ picks: [] });

  // Compact one-line-per-design catalogue for the model.
  const lines = designs.map((d, i) => {
    const pal = (Array.isArray(d.palette) ? d.palette : []) as { hex?: string; percentage?: number }[];
    const top = pal
      .filter((e) => typeof e.hex === "string" && typeof e.percentage === "number")
      .sort((a, b) => (b.percentage ?? 0) - (a.percentage ?? 0))
      .slice(0, 6)
      .map((e) => `${e.hex}@${Math.round(e.percentage ?? 0)}%`)
      .join(" ");
    return `${i}|${d.name}|${d.collection?.name ?? ""}|${top}`;
  });

  const system = `You help a shopper choose a hand-knotted rug design from a catalogue. Each catalogue line is "index|name|collection|hex@coverage ..." where the colours are the rug's actual palette with coverage percentages (largest first). Every design can be recoloured later, so weight pattern/collection hints and overall colour mood, not exact shades.
Pick the ${MAX_PICKS} best matches for the shopper's brief. Order best-first. For each give a reason of at most 12 words, written to the shopper, naming the colours or qualities that fit (e.g. "clay and sand tones, calm and low-contrast"). Never mention hex codes or indexes in reasons.
Reply with JSON only: {"picks":[{"index":0,"reason":"..."}]}`;

  let text = "";
  try {
    const res = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 800,
      system,
      messages: [
        { role: "user", content: `Shopper's brief: ${query}\n\nCatalogue:\n${lines.join("\n")}` },
      ],
    });
    text = res.content.map((c) => (c.type === "text" ? c.text : "")).join("");
  } catch (err) {
    console.error("[suggest-designs] model error", err);
    // Sanitised detail so the failure is diagnosable without Vercel log access.
    // Never includes the key; messages from the SDK describe status/model only.
    const e = err as { status?: number; name?: string; message?: string };
    const detail = `${e.name ?? "Error"}${e.status ? ` ${e.status}` : ""}: ${String(e.message ?? "").slice(0, 160)}`;
    return NextResponse.json(
      { error: "Ask Ai is unavailable right now.", detail },
      { status: 502 }
    );
  }

  const picks: Pick[] = [];
  try {
    const json = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    for (const p of (json.picks ?? []) as { index?: number; reason?: string }[]) {
      const d = typeof p.index === "number" ? designs[p.index] : undefined;
      if (d && !picks.some((x) => x.id === d.id)) {
        picks.push({ id: d.id, reason: String(p.reason ?? "").slice(0, 120) });
      }
      if (picks.length >= MAX_PICKS) break;
    }
  } catch {
    console.error("[suggest-designs] could not parse", text.slice(0, 200));
  }

  return NextResponse.json({ picks });
}
