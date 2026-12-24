"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import ProgressStepper from "./ProgressStepper";
import type { DesignSummary } from "@/types";

const ALL = "All designs";

type Props = {
  designs: DesignSummary[];
};

/**
 * Step 1 — "Choose a design".
 * Desktop (lg+): stepper, title + AI helper chips, filter row, 3-col grid, click → open.
 * Mobile (<lg): compact progress bar, scrolling "ways in" cards, scrolling filters,
 *               2-col grid with select state, sticky bar with Next.
 */
export default function DesignCatalogue({ designs }: Props) {
  const router = useRouter();
  const [activeCategory, setActiveCategory] = useState(ALL);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Categories come from the real collections on the designs
  const categories = useMemo(() => {
    const names = new Set<string>();
    for (const d of designs) if (d.collection?.name) names.add(d.collection.name);
    return [ALL, ...Array.from(names).sort()];
  }, [designs]);

  const visible = useMemo(
    () =>
      activeCategory === ALL
        ? designs
        : designs.filter((d) => d.collection?.name === activeCategory),
    [designs, activeCategory]
  );

  const selected = visible.find((d) => d.id === selectedId) ?? null;

  const openDesign = (id: string) => router.push(`/designs/${id}`);

  const handleCardClick = (id: string) => {
    const isDesktop =
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 1024px)").matches;
    if (isDesktop) {
      openDesign(id);
    } else {
      setSelectedId(id);
    }
  };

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
      <div className="flex flex-col gap-4 lg:gap-7 w-full max-w-[1240px] mx-auto px-4 lg:px-[120px] pt-4 lg:pt-10 pb-28 lg:pb-12">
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
            <HelperChip label="Inspire me" />
            <HelperChip label="Match my room" />
            <button
              type="button"
              className="bg-cb-action border border-cb-action rounded-full px-4 py-2 text-[13px] font-medium text-cb-surface flex items-center gap-1.5 hover:bg-cb-action-hover transition-colors"
            >
              <img src="/icons/ai-sparkle.svg" alt="" className="w-[18px] h-[18px]" />
              Ask Ai
            </button>
          </div>
        </div>

        {/* Mobile "ways in" cards (horizontal scroll) */}
        <div className="lg:hidden -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar">
          <WayInCard title="Inspire me" sub="Trending looks" />
          <WayInCard title="Match my room" sub="Photo, paint, tile" />
          <WayInCard title="Make it meaningful" sub="Colours with a story" />
        </div>

        {/* Filter row */}
        <div className="flex items-center justify-between gap-4">
          <div className="-mx-4 px-4 lg:mx-0 lg:px-0 flex gap-2 overflow-x-auto no-scrollbar lg:flex-wrap lg:overflow-visible">
            {categories.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setActiveCategory(cat)}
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
              <span className="text-[13px] font-medium text-cb-primary-alt">Sort: Newest</span>
              <span className="text-xs text-cb-secondary-alt">▾</span>
            </div>
          </div>
        </div>

        {/* Grid */}
        {visible.length === 0 ? (
          <p className="text-sm text-cb-secondary-alt py-10 text-center">
            No designs in this collection yet.
          </p>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 lg:gap-6 lg:pt-5">
            {visible.map((design) => (
              <DesignCard
                key={design.id}
                design={design}
                selected={design.id === selectedId}
                onClick={() => handleCardClick(design.id)}
              />
            ))}
          </div>
        )}
      </div>

      {/* ── Mobile sticky bar ── */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 bg-white border-t border-cb-border-default px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] flex items-center justify-between gap-3">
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
    </div>
  );
}

/* ── Pieces ─────────────────────────────────────────────── */

function HelperChip({ label }: { label: string }) {
  return (
    <button
      type="button"
      className="border border-cb-border-default rounded-full px-4 py-2 text-[13px] font-medium text-cb-primary-alt hover:bg-cb-surface transition-colors"
    >
      {label}
    </button>
  );
}

function WayInCard({ title, sub }: { title: string; sub: string }) {
  return (
    <button
      type="button"
      className="shrink-0 bg-white border border-cb-border-default rounded-md px-3 py-2.5 text-left"
    >
      <p className="text-[13px] font-semibold text-cb-primary-alt">{title}</p>
      <p className="text-[11px] text-cb-secondary-alt">{sub}</p>
    </button>
  );
}

function DesignCard({
  design,
  selected,
  onClick,
}: {
  design: DesignSummary;
  selected: boolean;
  onClick: () => void;
}) {
  const subtitle = design.collection?.name ?? "";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className="group text-left flex flex-col gap-1.5 lg:gap-0 lg:bg-cb-surface-card lg:border lg:border-cb-border-card lg:rounded-lg lg:overflow-hidden lg:hover:shadow-card transition-shadow"
    >
      {/* Image area */}
      <div
        className={`flex items-center justify-center rounded-md lg:rounded-none h-[200px] lg:h-[252px] px-4 py-3 lg:px-5 lg:py-4 bg-[#e6ded8] lg:bg-cb-surface-warm border-2 lg:border-0 transition-colors ${
          selected ? "border-cb-primary-alt" : "border-transparent"
        }`}
      >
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
        {subtitle && <span className="text-xs text-cb-secondary-alt truncate">{subtitle}</span>}
      </div>

      {/* Desktop info row */}
      <div className="hidden lg:flex items-center justify-between px-4 py-2.5 min-h-[70px] w-full">
        <div className="flex flex-col min-w-0">
          <span className="text-lg font-bold text-cb-text-card truncate">{design.name}</span>
          {subtitle && <span className="text-sm text-cb-tertiary mt-1 truncate">{subtitle}</span>}
        </div>
        <div className="w-9 h-9 rounded-full bg-cb-surface-warm border border-cb-border-card flex items-center justify-center shrink-0 group-hover:bg-cb-border-default transition-colors">
          <img src="/icons/arrow-right.svg" alt="" className="w-4 h-4" />
        </div>
      </div>
    </button>
  );
}
