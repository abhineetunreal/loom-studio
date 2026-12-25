"use client";

// Ask Ai panel (Figma 45:547): chat header, conversation with scheme cards,
// suggestion chips, composer with photo upload and send.

import { useEffect, useRef, useState } from "react";
import type { YarnOption } from "@/types";
import { renderPreview, type SmallPixels } from "./useDesignPixels";
import * as I from "./icons";

type Row = { hex: string; name: string; percentage: number };
type Scheme = {
  name: string;
  description: string;
  assignments: { hex: string; code: string; name: string; yarnHex: string }[];
};
type Msg = {
  role: "user" | "assistant";
  text: string;
  imageDataUrl?: string;
  scheme?: Scheme | null;
  preview?: string;
};

const SUGGESTIONS = ["Softer border", "More contrast", "Keep the blues", "Warmer and calmer"];

async function fileToDataUrl(file: File, maxW = 900): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("decode")); im.src = url;
    });
    const s = Math.min(1, maxW / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
    c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally { URL.revokeObjectURL(url); }
}

export default function AskAiPanel({
  designName,
  rows,
  colorMap,
  yarns,
  locked,
  pixels,
  onApply,
}: {
  designName: string;
  rows: Row[];
  colorMap: Record<string, YarnOption | null>;
  yarns: YarnOption[];
  locked: Set<string>;
  pixels: SmallPixels | null;
  onApply: (map: Record<string, YarnOption>) => void;
}) {
  const [messages, setMessages] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const byCode = new Map(yarns.map((y) => [y.code, y]));

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, busy]);

  const schemeToMap = (s: Scheme) => {
    const map: Record<string, YarnOption> = {};
    for (const a of s.assignments) {
      const y = byCode.get(a.code);
      if (y && !locked.has(a.hex)) map[a.hex] = y;
    }
    return map;
  };

  const send = async (text: string, imageDataUrl?: string | null) => {
    const t = text.trim();
    if ((!t && !imageDataUrl) || busy) return;
    const userMsg: Msg = { role: "user", text: t || "Can you match my rug to this photo?", imageDataUrl: imageDataUrl ?? undefined };
    const history = [...messages, userMsg];
    setMessages(history);
    setInput(""); setPhoto(null); setError(null); setBusy(true);
    try {
      const res = await fetch("/api/ai/colourway-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          designName,
          rows: rows.map((r) => ({ ...r, currentCode: colorMap[r.hex]?.code ?? null })),
          locked: [...locked],
          messages: history.map((m) => ({ role: m.role, text: m.text, imageDataUrl: m.imageDataUrl })),
        }),
      });
      const data = (await res.json()) as { reply?: string; scheme?: Scheme | null; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      const scheme = data.scheme ?? null;
      const preview = scheme && pixels ? renderPreview(pixels, schemeToMap(scheme)) : undefined;
      setMessages((m) => [...m, { role: "assistant", text: data.reply ?? "", scheme, preview }]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setMessages((m) => m.slice(0, -1));
      setInput(t);
    } finally { setBusy(false); }
  };

  const addPhoto = async (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    try { setPhoto(await fileToDataUrl(f)); } catch { setError("Couldn't read that photo."); }
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Chat header */}
      <div className="h-14 shrink-0 border-b border-cb-border-default flex items-center gap-2 pl-6 pr-4">
        <I.Sparkles />
        <p className="flex-1 text-sm font-semibold text-cb-primary">Ask AI</p>
        <button
          onClick={() => { setMessages([]); setInput(""); setPhoto(null); setError(null); }}
          className="h-9 px-3.5 rounded-lg text-[13px] font-semibold text-cb-primary flex items-center gap-2 hover:bg-cb-page"
        >
          <I.Plus /> New chat
        </button>
      </div>

      {/* Conversation */}
      <div className="flex-1 min-h-0 overflow-y-auto px-6 py-5 flex flex-col gap-6">
        {messages.length === 0 && (
          <div className="text-[13px] text-cb-secondary leading-relaxed">
            <p className="text-cb-primary font-semibold mb-1">Tell me what you’re after.</p>
            <p>A mood (“calm and earthy”), a room (“north-facing bedroom, oak floor”), a change (“softer border”), or add a photo and I’ll pull its colours onto {designName}.</p>
          </div>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <div key={i} className="flex flex-col gap-2 items-end">
              {m.imageDataUrl && <img src={m.imageDataUrl} alt="" className="w-60 max-h-40 object-cover rounded-xl" />}
              <div className="bg-cb-action text-white text-[13px] px-3.5 py-2.5 rounded-[14px] rounded-br-[4px] max-w-[85%]">{m.text}</div>
            </div>
          ) : (
            <div key={i} className="flex flex-col gap-3">
              <p className="text-[13px] text-cb-primary">{m.text}</p>
              {m.scheme && (
                <div className="bg-white border border-cb-border-default rounded-[14px] p-4 flex flex-col gap-4">
                  <div className="flex gap-4 items-center">
                    {m.preview ? (
                      <img src={m.preview} alt="" className="w-[88px] rounded-md object-contain bg-cb-page shrink-0" style={{ aspectRatio: pixels ? `${pixels.width} / ${pixels.height}` : "2 / 3" }} />
                    ) : (
                      <span className="w-[88px] h-[135px] rounded-md bg-cb-page shrink-0" />
                    )}
                    <div className="flex-1 min-w-0 flex flex-col gap-1">
                      <p className="text-base font-semibold text-cb-primary">{m.scheme.name}</p>
                      <p className="text-[13px] text-cb-secondary">{m.scheme.description}</p>
                    </div>
                  </div>
                  <div className="flex">
                    {m.scheme.assignments.slice(0, 6).map((a) => (
                      <div key={a.hex} className="flex-1 min-w-0 flex flex-col items-center gap-1">
                        <span className="size-[38px] rounded-full border border-black/10" style={{ backgroundColor: a.yarnHex }} />
                        <span className="text-[11px] text-cb-secondary text-center truncate w-full" title={`${a.name} · ${a.code}`}>{a.name}</span>
                      </div>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <button
                      onClick={() => send("Try another option, clearly different from the last one.")}
                      className="flex-1 h-9 rounded-lg border border-cb-primary bg-white text-[13px] font-semibold text-cb-primary flex items-center justify-center gap-2 hover:bg-cb-page"
                    >
                      <I.RotateCcw /> Try another
                    </button>
                    <button
                      onClick={() => onApply(schemeToMap(m.scheme!))}
                      className="flex-1 h-9 rounded-lg bg-cb-action text-white text-[13px] font-semibold flex items-center justify-center gap-2 hover:bg-cb-action-hover"
                    >
                      <I.Check /> Apply to rug
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        )}
        {busy && <p className="text-[13px] text-cb-secondary animate-pulse">Thinking about colours…</p>}
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div ref={endRef} />
      </div>

      {/* Composer */}
      <div className="shrink-0 px-6 pb-6 flex flex-col gap-3">
        <div className="flex gap-2 overflow-x-auto no-scrollbar">
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => send(s)} disabled={busy}
              className="shrink-0 h-8 px-3 rounded-full border border-cb-border-default bg-cb-surface text-xs font-medium text-cb-primary hover:bg-white disabled:opacity-50">
              {s}
            </button>
          ))}
        </div>
        <form
          onSubmit={(e) => { e.preventDefault(); send(input, photo); }}
          className="bg-white border-[1.5px] border-cb-primary rounded-2xl pt-3.5 pb-2.5 pl-4 pr-2.5 flex flex-col gap-3"
        >
          {photo && (
            <div className="relative w-fit">
              <img src={photo} alt="" className="h-16 rounded-lg object-cover" />
              <button type="button" onClick={() => setPhoto(null)} aria-label="Remove photo"
                className="absolute -top-2 -right-2 size-5 rounded-full bg-cb-action text-white text-xs leading-none">×</button>
            </div>
          )}
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input, photo); } }}
            rows={1}
            maxLength={500}
            placeholder="Describe a mood, a room or a change"
            className="w-full resize-none bg-transparent text-sm text-cb-primary placeholder:text-cb-secondary focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => fileRef.current?.click()}
              className="h-9 pl-3 pr-3.5 rounded-full bg-cb-page text-[13px] font-medium text-cb-primary flex items-center gap-2 hover:bg-cb-surface-selected">
              <I.ImagePlus /> Add photo
            </button>
            <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => addPhoto(e.target.files?.[0])} />
            <span className="flex-1" />
            <button type="button" disabled title="Voice input coming soon"
              className="size-9 rounded-full bg-cb-page text-cb-secondary flex items-center justify-center opacity-50 cursor-not-allowed">
              <I.Mic />
            </button>
            <button type="submit" disabled={busy || (!input.trim() && !photo)} aria-label="Send"
              className="size-9 rounded-full bg-cb-action text-white flex items-center justify-center hover:bg-cb-action-hover disabled:opacity-40">
              <I.ArrowUp />
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
