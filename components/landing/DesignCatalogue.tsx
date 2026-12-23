"use client";

import { useState } from "react";
import ProgressStepper from "./ProgressStepper";
import type { DesignSummary } from "@/types";

const CATEGORIES = [
  "All designs",
  "Trending",
  "Traditional",
  "Oushak",
  "Modern",
  "Moroccan",
  "Kids & nursery",
];

type Props = {
  designs: DesignSummary[];
  onSelectDesign?: (designId: string) => void;
};

export default function DesignCatalogue({ designs, onSelectDesign }: Props) {
  const [activeCategory, setActiveCategory] = useState("All designs");

  return (
    <div className="bg-cb-surface-step1 flex flex-col items-center min-h-screen w-full">
      {/* Progress stepper */}
      <ProgressStepper currentStep={1} />

      {/* Content area */}
      <div className="flex flex-col gap-7 w-full max-w-[1200px] px-6 lg:px-[120px] pt-10 pb-12">
        {/* Title row */}
        <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="text-[30px] font-semibold tracking-[-0.01em] text-cb-primary-alt">
              Choose a design to start
            </h1>
            <p className="text-[15px] text-cb-secondary-alt">
              Pick the pattern you love first. Every design can be recoloured in
              the next step.
            </p>
          </div>

          {/* AI helper chips */}
          <div className="flex items-center gap-2.5 shrink-0">
            <span className="text-sm text-cb-secondary-alt hidden lg:block">
              Not sure where to start?
            </span>
            <button className="border border-cb-border-default rounded-full px-4 py-2 text-[13px] font-medium text-cb-primary-alt hover:bg-cb-surface transition-colors">
              Inspire me
            </button>
            <button className="border border-cb-border-default rounded-full px-4 py-2 text-[13px] font-medium text-cb-primary-alt hover:bg-cb-surface transition-colors">
              Match my room
            </button>
            <button className="bg-cb-action border border-cb-action rounded-full px-4 py-2 text-[13px] font-medium text-cb-surface flex items-center gap-1.5 hover:bg-cb-action-hover transition-colors">
              <img
                src="/icons/ai-sparkle.svg"
                alt=""
                className="w-[18px] h-[18px]"
              />
              Ask Ai
            </button>
          </div>
        </div>

        {/* Filter row */}
        <div className="flex items-center justify-between gap-4">
          {/* Category chips */}
          <div className="flex gap-2 flex-wrap">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                onClick={() => setActiveCategory(cat)}
                className={`rounded-full px-4 py-2 text-[13px] transition-colors ${
                  activeCategory === cat
                    ? "bg-cb-primary-alt text-white font-semibold"
                    : "border border-cb-border-default text-cb-primary-alt font-medium hover:bg-cb-surface"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {/* Count + sort */}
          <div className="flex items-center gap-4 shrink-0">
            <span className="text-[13px] text-cb-secondary-alt">
              {designs.length} designs
            </span>
            <div className="border border-cb-border-default rounded px-3 py-2 flex items-center gap-2">
              <span className="text-[13px] font-medium text-cb-primary-alt">
                Sort: Most loved
              </span>
              <span className="text-xs text-cb-secondary-alt">▾</span>
            </div>
          </div>
        </div>

        {/* Design grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 pt-5">
          {designs.map((design) => (
            <DesignCard
              key={design.id}
              design={design}
              onClick={() => onSelectDesign?.(design.id)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function DesignCard({
  design,
  onClick,
}: {
  design: DesignSummary;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="bg-cb-surface-card border border-cb-border-card rounded-lg overflow-hidden flex flex-col text-left hover:shadow-card transition-shadow group"
    >
      {/* Image area */}
      <div className="bg-cb-surface-warm h-[252px] flex items-center justify-center px-5 py-4">
        <img
          src={design.imageUrl || "/landing/design-card-1.png"}
          alt={design.name}
          className="max-h-[220px] w-auto object-contain shadow-design-card"
        />
      </div>

      {/* Info row */}
      <div className="flex items-center justify-between px-4 py-2.5 min-h-[70px]">
        <div className="flex flex-col">
          <span className="text-lg font-bold text-cb-text-card">
            {design.name}
          </span>
          <span className="text-sm text-cb-tertiary mt-1">
            {design.collection?.name || "Heritage floral"}
          </span>
        </div>

        {/* Arrow button */}
        <div className="w-9 h-9 rounded-full bg-cb-surface-warm border border-cb-border-card flex items-center justify-center shrink-0 group-hover:bg-cb-border-default transition-colors">
          <img
            src="/icons/arrow-right.svg"
            alt="Open design"
            className="w-4 h-4"
          />
        </div>
      </div>
    </button>
  );
}
