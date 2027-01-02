"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ProgressStepper from "./ProgressStepper";
import type { DesignSummary } from "@/types";
import {
  extractDominantColors,
  pickDiverse,
  scoreDesign,
  type MatchMode,
  type Swatch,
} from "@/lib/color-match";

const ALL = "All designs";
const ROOM_PHOTO_KEY = "cb:roomPhoto"; // reused later by the tool's "In my room" view

type Props = {
  designs: DesignSummary[];
};

type AiPick = { id: string; reason: string };

type WayIn =
  | { kind: "inspire"; ids: string[]; seen: string[] }
  | { kind: "room"; swatches: Swatch[]; mode: MatchMode; preview: string }
  | { kind: "ai"; query: string; picks: AiPick[] };

const AI_SUGGESTIONS = [
  "Calm bedroom, warm neutrals",
  "Bold living room with terracotta",
  "Sage and ivory, nothing too busy",
  "Something to lift a grey floor",
];

/**
 * Step 1 — "Choose a design".
 * Desktop (lg+): stepper, title + ways-in (Inspire me / Match my room / Ask Ai),
 *                filter row, 3-col grid, click → open.
 * Mobile (<lg): compact progress bar, scrolling "ways in" cards, scrolling filters,
 *               2-col grid with select state, sticky bar with Next.
 */
export default function DesignCatalogue({ designs }: Props) {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [way, setWay] = useState<WayIn | null>(null);
  const [dialog, setDialog] = useState<"room" | "ai" | null>(null);
  const gridTopRef = useRef<HTMLDivElement>(null);

  // Categories come from the real collections on the designs
  const categories = useMemo(() => {
    const names = new Set<string>();
    for (const d of designs) if (d.collection?.name) names.add(d.collection.name);
    return [ALL, ...Array.from(names).sort()];
  }, [designs]);

  const inCategory = useMemo(
    () =>
      activeCategory === ALL
        ? designs
        : designs.filter((d) => d.collection?.name === activeCategory),
    [designs, activeCategory]
  );

  // What the grid shows, in order, with optional badge / note per card.
  const visible = useMemo<{ design: DesignSummary; badge?: string; note?: string }[]>(() => {
    if (!way) return inCategory.map((design) => ({ design }));
    if (way.kind === "inspire") {
      return way.ids
        .map((id) => designs.find((d) => d.id === id))
        .filter((d): d is DesignSummary => !!d)
        .map((design) => ({ design, badge: "Surprise pick" }));
    }
    if (way.kind === "room") {
      return inCategory
        .map((design) => ({
          design,
          score: scoreDesign(design.paletteTop ?? [], way.swatches, way.mode),
        }))
        .sort((a, b) => b.score - a.score)
        .map(({ design, score }) => ({
          design,
          badge: `${score}% ${way.mode === "blend" ? "match" : "contrast"}`,
        }));
    }
    return way.picks
      .map((p) => ({ design: designs.find((d) => d.id === p.id), note: p.reason }))
      .filter((x): x is { design: DesignSummary; note: string } => !!x.design)
      .map((x) => ({ ...x, badge: "Ai pick" }));
  }, [way, inCategory, designs]);

  const selected = visible.find((v) => v.design.id === selectedId)?.design ?? null;

  const openDesign = (id: string) => router.push(`/designs/${id}`);

  const handleCardClick = (id: string) => {
    const isDesktop =
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) openDesign(id);
    else setSelectedId(id);
  };

  const scrollToGrid = () =>
    requestAnimationFrame(() =>
      gridTopRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })
    );

  // ── Ways in ──────────────────────────────────────────────────────────────
  const inspire = () => {
    const seen = way?.kind === "inspire" ? way.seen : [];
    const picks = pickDiverse(designs, 3, new Set(seen));
    const ids = picks.map((p) => p.id);
    setActiveCategory(ALL);
    setWay({ kind: "inspire", ids, seen: [...seen, ...ids].slice(-24) });
    scrollToGrid();
  };

  const applyRoom = (swatches: Swatch[], preview: string) => {
    setActiveCategory(ALL);
    setWay({ kind: "room", swatches, mode: "blend", preview });
    setDialog(null);
    scrollToGrid();
  };

  const applyAi = (query: string, picks: AiPick[]) => {
    setActiveCategory(ALL);
    setWay({ kind: "ai", query, picks });
    setDialog(null);
    scrollToGrid();
  };

  const clearWay = () => setWay(null);

  return (
    <div className="bg-cb-surface-step1 min-h-full w-full flex flex-col">
      {/* ── Desktop stepper ── */}
      <div className="hidden lg:block px-6 lg:px-[120px] pt-6">
        <ProgressStepper currentStep={1} />
      </div>

      {/* ── Mobile progress header ── */}
      <div className="lg:hidden bg-cb-surface border-b border-cb-border-default px-4 py-3 flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-semibold text-cb-primary-alt">
            Step 1 of 4 · Choose a design
          </span>
          <span className="text-xs text-cb-secondary-alt">help</span>
        </div>
        <div className="flex gap-1">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className={`flex-1 h-[3px] rounded-[2px] ${
                i === 0 ? "bg-cb-primary-alt" : "bg-cb-border-default"
              }`}
            />
          ))}
        </div>
      </div>

      {/* ── Content ── */}
      <div className="flex flex-col gap-4 lg:gap-7 w-full max-w-[1440px] mx-auto px-4 lg:px-[120px] pt-4 lg:pt-10 pb-28 lg:pb-12">
        {/* Title row */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 lg:gap-4">
          <div className="flex flex-col gap-1 lg:gap-1.5">
            <h1 className="text-[22px] lg:text-[30px] font-semibold tracking-[-0.01em] text-cb-primary-alt">
              <span className="lg:hidden">Choose a design</span>
              <span className="hidden lg:inline">Choose a design to start</span>
            </h1>
            <p className="text-[13px] lg:text-[15px] text-cb-secondary-alt">
              <span className="lg:hidden">Pick the pattern first. Colours come next.</span>
              <span className="hidden lg:inline">
                Pick the pattern you love first. Every design can be recoloured in
                the next step.
              </span>
            </p>
          </div>

          {/* Desktop helper chips */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <span className="text-sm text-cb-secondary-alt">Not sure where to start?</span>
            <HelperChip label="Inspire me" active={way?.kind === "inspire"} onClick={inspire} />
            <HelperChip
              label="Match my room"
              active={way?.kind === "room"}
              onClick={() => setDialog("room")}
            />
            <button
              type="button"
              onClick={() => setDialog("ai")}
              className="bg-cb-action border border-cb-action rounded-full px-4 py-2 text-[13px] font-medium text-cb-surface flex items-center gap-1.5 hover:bg-cb-action-hover transition-colors"
            >
              <img src="/icons/ai-sparkle.svg" alt="" className="w-[18px] h-[18px]" />
              Ask Ai
            </button>
          </div>
        </div>

        {/* Mobile "ways in" cards (horizontal scroll) */}
        <div className="lg:hidden -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
          <WayInCard title="Inspire me" sub="Three surprise picks" onClick={inspire} />
          <WayInCard title="Match my room" sub="Photo, paint, tile" onClick={() => setDialog("room")} />
          <WayInCard title="Ask Ai" sub="Describe the look" onClick={() => setDialog("ai")} />
        </div>

        {/* Active way-in banner */}
        {way && (
          <div className="bg-white border border-cb-border-default rounded-xl px-4 py-3 lg:px-5 lg:py-4 flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="flex-1 min-w-0 flex items-center gap-3">
              {way.kind === "room" && (
                <img
                  src={way.preview}
                  alt=""
                  className="w-12 h-12 rounded-lg object-cover border border-cb-border-default shrink-0"
                />
              )}
              <div className="min-w-0">
                <p className="text-sm font-semibold text-cb-primary-alt truncate">
                  {way.kind === "inspire" && "Three picks, deliberately different"}
                  {way.kind === "room" &&
                    (way.mode === "blend" ? "Rugs that blend into your room" : "Rugs that stand out in your room")}
                  {way.kind === "ai" && `Ai picks for “${way.query}”`}
                </p>
                <div className="text-xs text-cb-secondary-alt flex items-center gap-2 mt-0.5">
                  {way.kind === "inspire" && "A warm one, a cool one, a quiet one. Not feeling it? Reshuffle."}
                  {way.kind === "room" && (
                    <>
                      <span>Your room’s colours:</span>
                      <span className="flex gap-1">
                        {way.swatches.map((s) => (
                          <span
                            key={s.hex}
                            title={s.hex}
                            className="w-4 h-4 rounded-full border border-black/10"
                            style={{ backgroundColor: s.hex }}
                          />
                        ))}
                      </span>
                    </>
                  )}
                  {way.kind === "ai" &&
                    (way.picks.length
                      ? "Ranked best-first, with why each one fits."
                      : "Nothing matched that closely — try different words.")}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {way.kind === "inspire" && (
                <SmallBtn onClick={inspire}>Show 3 more</SmallBtn>
              )}
              {way.kind === "room" && (
                <div className="bg-cb-surface-step1 rounded-full p-0.5 flex">
                  {(["blend", "contrast"] as MatchMode[]).map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setWay({ ...way, mode: m })}
                      className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
                        way.mode === m
                          ? "bg-cb-primary-alt text-white"
                          : "text-cb-primary-alt hover:bg-white"
                      }`}
                    >
                      {m === "blend" ? "Blend in" : "Stand out"}
                    </button>
                  ))}
                </div>
              )}
              {way.kind === "ai" && (
                <SmallBtn onClick={() => setDialog("ai")}>Ask something else</SmallBtn>
              )}
              <SmallBtn onClick={clearWay} muted>
                Clear
              </SmallBtn>
            </div>
          </div>
        )}

        {/* Filter row */}
        <div ref={gridTopRef} className="flex items-center justify-between gap-4 scroll-mt-4">
          <div className="-mx-4 px-4 lg:mx-0 lg:px-0 flex gap-2 overflow-x-auto no-scrollbar lg:flex-wrap lg:overflow-visible">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat);
                    // Category filtering doesn't apply to a fixed pick list.
                    if (way && way.kind !== "room") setWay(null);
                  }}
                  className={`shrink-0 rounded-full px-3.5 py-[7px] lg:px-4 lg:py-2 text-[13px] transition-colors ${
                    active
                      ? "bg-cb-primary-alt text-white font-semibold"
                      : "border border-cb-border-default text-cb-primary-alt font-medium hover:bg-cb-surface"
                  }`}
                >
                  {cat === ALL ? (
                    <>
                      <span className="lg:hidden">All</span>
                      <span className="hidden lg:inline">{ALL}</span>
                    </>
                  ) : (
                    cat
                  )}
                </button>
              );
            })}
          </div>

          <div className="hidden lg:flex items-center gap-4 shrink-0">
            <span className="text-[13px] text-cb-secondary-alt">
              {visible.length} {visible.length === 1 ? "design" : "designs"}
            </span>
            <div className="border border-cb-border-default rounded px-3 py-2 flex items-center gap-2">
              <span className="text-[13px] font-medium text-cb-primary-alt">
                {way?.kind === "room" ? "Sort: Best match" : way?.kind === "ai" ? "Sort: Ai rank" : "Sort: Newest"}
              </span>
              <span className="text-xs text-cb-secondary-alt">▾</span>
            </div>
          </div>
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <p className="text-sm text-cb-secondary-alt py-10 text-center">
            {way ? "No designs to show for this." : "No designs in this collection yet."}
          </p>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6 lg:pt-5">
            {visible.map(({ design, badge, note }) => (
              <DesignCard
                key={design.id}
                design={design}
                badge={badge}
                note={note}
                selected={design.id === selectedId}
                onClick={() => handleCardClick(design.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Mobile sticky bar ──
         z-[9999] puts the "Next: customise" CTA above the global "Report a
         problem" pill (BugReporter, fixed bottom-right z-[9998]); without it
         the pill overlaps and swallows taps on the Next button, so selecting a
         design never advances on mobile. */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-[9999] bg-white border-t border-cb-border-default px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-lg font-semibold text-cb-primary-alt truncate">
            {selected ? selected.name : "Pick a design"}
          </p>
          <p className="text-xs text-cb-secondary-alt truncate">
            {selected
              ? `Selected${selected.collection?.name ? ` · ${selected.collection.name}` : ""}`
              : "Tap a card to select it"}
          </p>
        </div>
        <button
          type="button"
          disabled={!selected}
          onClick={() => selected && openDesign(selected.id)}
          className="shrink-0 bg-cb-action text-white text-sm font-semibold px-[18px] py-3 rounded disabled:opacity-40 hover:bg-cb-action-hover transition-colors"
        >
          Next: customise →
        </button>
      </div>

      {dialog === "room" && <RoomMatchDialog onClose={() => setDialog(null)} onApply={applyRoom} />}
      {dialog === "ai" && (
        <AskAiDialog
          designIds={designs.map((d) => d.id)}
          initialQuery={way?.kind === "ai" ? way.query : ""}
          onClose={() => setDialog(null)}
          onApply={applyAi}
        />
      )}
    </div>
  );
}

/* ── Dialogs ────────────────────────────────────────────── */

function Dialog({
  title,
  sub,
  onClose,
  children,
}: {
  title: string;
  sub: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-end lg:items-center justify-center p-0 lg:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
        className="w-full lg:max-w-[560px] bg-cb-surface rounded-t-2xl lg:rounded-2xl shadow-card p-5 lg:p-6 flex flex-col gap-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-cb-primary-alt">{title}</h2>
            <p className="text-[13px] text-cb-secondary-alt mt-0.5">{sub}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-8 h-8 rounded-full hover:bg-cb-surface-step1 text-cb-secondary-alt text-lg leading-none"
          >
            ×
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

function RoomMatchDialog({
  onClose,
  onApply,
}: {
  onClose: () => void;
  onApply: (swatches: Swatch[], preview: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Please choose a photo (JPG, PNG or HEIC).");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const url = URL.createObjectURL(file);
      const img = await new Promise<HTMLImageElement>((res, rej) => {
        const im = new Image();
        im.onload = () => res(im);
        im.onerror = () => rej(new Error("decode"));
        im.src = url;
      });
      // Small canvas for colour analysis.
      const analyse = document.createElement("canvas");
      const scale = Math.min(1, 160 / Math.max(img.width, img.height));
      analyse.width = Math.max(1, Math.round(img.width * scale));
      analyse.height = Math.max(1, Math.round(img.height * scale));
      const ctx = analyse.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new Error("canvas");
      ctx.drawImage(img, 0, 0, analyse.width, analyse.height);
      const swatches = extractDominantColors(
        ctx.getImageData(0, 0, analyse.width, analyse.height).data,
        5
      );
      // Larger copy kept for the tool's "In my room" view later.
      const keep = document.createElement("canvas");
      const ks = Math.min(1, 1200 / Math.max(img.width, img.height));
      keep.width = Math.round(img.width * ks);
      keep.height = Math.round(img.height * ks);
      keep.getContext("2d")?.drawImage(img, 0, 0, keep.width, keep.height);
      const preview = keep.toDataURL("image/jpeg", 0.82);
      try { localStorage.setItem(ROOM_PHOTO_KEY, preview); } catch { /* quota — fine */ }
      URL.revokeObjectURL(url);
      if (swatches.length === 0) throw new Error("empty");
      onApply(swatches, preview);
    } catch {
      setError("Couldn't read that photo. Try a different one.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Match my room"
      sub="Upload a photo of your room, a paint chip or a tile. We’ll rank every design by how its colours sit with yours."
      onClose={onClose}
    >
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]); }}
        onClick={() => inputRef.current?.click()}
        className={`cursor-pointer rounded-xl border-2 border-dashed px-6 py-10 flex flex-col items-center gap-2 text-center transition-colors ${
          dragging ? "border-cb-primary-alt bg-white" : "border-cb-border-default hover:bg-white"
        }`}
      >
        <span className="text-sm font-semibold text-cb-primary-alt">
          {busy ? "Reading your colours…" : "Drop a photo here or tap to choose"}
        </span>
        <span className="text-xs text-cb-secondary-alt">
          Stays on your device — we only read the colours.
        </span>
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      {error && <p className="text-xs text-red-700">{error}</p>}
    </Dialog>
  );
}

function AskAiDialog({
  designIds,
  initialQuery,
  onClose,
  onApply,
}: {
  designIds: string[];
  initialQuery: string;
  onClose: () => void;
  onApply: (query: string, picks: AiPick[]) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/suggest-designs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: trimmed, designIds }),
      });
      const data = (await res.json()) as { picks?: AiPick[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      onApply(trimmed, data.picks ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Ask Ai"
      sub="Describe the room, the mood, or the colours you have in mind. Ai picks the best-fitting designs and tells you why."
      onClose={onClose}
    >
      <form
        onSubmit={(e) => { e.preventDefault(); submit(query); }}
        className="flex flex-col gap-3"
      >
        <textarea
          autoFocus
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          maxLength={300}
          rows={3}
          placeholder="e.g. A calm bedroom with oak floors, warm neutrals, nothing too busy"
          className="w-full rounded-lg border border-cb-border-default bg-white px-3.5 py-3 text-sm text-cb-primary-alt placeholder:text-cb-secondary-alt/70 focus:outline-none focus:border-cb-primary-alt resize-none"
        />
        <div className="flex flex-wrap gap-2">
          {AI_SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => { setQuery(s); submit(s); }}
              className="rounded-full border border-cb-border-default bg-white px-3 py-1.5 text-xs text-cb-primary-alt hover:bg-cb-surface-step1"
            >
              {s}
            </button>
          ))}
        </div>
        {error && <p className="text-xs text-red-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-4 py-2 text-[13px] font-medium text-cb-primary-alt hover:bg-cb-surface-step1"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={busy || !query.trim()}
            className="bg-cb-action text-white rounded-full px-5 py-2 text-[13px] font-semibold disabled:opacity-40 hover:bg-cb-action-hover transition-colors flex items-center gap-1.5"
          >
            <img src="/icons/ai-sparkle.svg" alt="" className="w-4 h-4" />
            {busy ? "Thinking…" : "Find designs"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/* ── Pieces ─────────────────────────────────────────────── */

function HelperChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-4 py-2 text-[13px] font-medium transition-colors border ${
        active
          ? "bg-cb-primary-alt border-cb-primary-alt text-white"
          : "border-cb-border-default text-cb-primary-alt hover:bg-cb-surface"
      }`}
    >
      {label}
    </button>
  );
}

function SmallBtn({
  children,
  onClick,
  muted,
}: {
  children: React.ReactNode;
  onClick: () => void;
  muted?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
        muted
          ? "text-cb-secondary-alt hover:bg-cb-surface-step1"
          : "border border-cb-border-default text-cb-primary-alt hover:bg-cb-surface-step1"
      }`}
    >
      {children}
    </button>
  );
}

function WayInCard({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="shrink-0 bg-white border border-cb-border-default rounded-md px-3 py-2.5 text-left active:bg-cb-surface-step1"
    >
      <p className="text-[13px] font-semibold text-cb-primary-alt">{title}</p>
      <p className="text-[11px] text-cb-secondary-alt">{sub}</p>
    </button>
  );
}

function DesignCard({
  design,
  selected,
  badge,
  note,
  onClick,
}: {
  design: DesignSummary;
  selected: boolean;
  badge?: string;
  note?: string;
  onClick: () => void;
}) {
  const subtitle = note ?? design.collection?.name ?? "";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="group text-left flex flex-col gap-1.5 lg:gap-0 lg:bg-cb-surface-card lg:border lg:border-cb-border-card lg:rounded-lg lg:overflow-hidden lg:hover:shadow-card transition-shadow"
    >
      {/* Image area */}
      <div
        className={`relative flex items-center justify-center rounded-md lg:rounded-none h-[200px] lg:h-[252px] px-4 py-3 lg:px-5 lg:py-4 bg-[#e6ded8] lg:bg-cb-surface-warm border-2 lg:border-0 transition-colors ${
          selected ? "border-cb-primary-alt" : "border-transparent"
        }`}
      >
        {badge && (
          <span className="absolute top-2.5 left-2.5 rounded-full bg-cb-primary-alt/90 text-white text-[11px] font-semibold px-2.5 py-1">
            {badge}
          </span>
        )}
        <img
          src={design.imageUrl}
          alt={design.name}
          loading="lazy"
          className="max-h-[144px] lg:max-h-[220px] w-auto max-w-full object-contain shadow-design-card"
        />
      </div>

      {/* Mobile caption */}
      <div className="lg:hidden flex flex-col gap-px px-0.5">
        <span className="text-sm font-semibold text-cb-primary-alt truncate">{design.name}</span>
        {subtitle && <span className="text-xs text-cb-secondary-alt line-clamp-2">{subtitle}</span>}
      </div>

      {/* Desktop info row */}
      <div className="hidden lg:flex items-center justify-between px-4 py-2.5 min-h-[70px] w-full">
        <div className="flex flex-col min-w-0">
          <span className="text-lg font-bold text-cb-text-card truncate">{design.name}</span>
          {subtitle && (
            <span className={`text-sm text-cb-tertiary mt-1 ${note ? "line-clamp-2" : "truncate"}`}>
              {subtitle}
            </span>
          )}
        </div>
        <div className="w-9 h-9 rounded-full bg-cb-surface-warm border border-cb-border-card flex items-center justify-center shrink-0 group-hover:bg-cb-border-default transition-colors">
          <img src="/icons/arrow-right.svg" alt="" className="w-4 h-4" />
        </div>
      </div>
    </button>
  );
}
