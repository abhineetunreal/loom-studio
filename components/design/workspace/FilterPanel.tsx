"use client";

// "Filters" tab on the Customise step (Figma frame 28, 382:49033): four
// adjustments at strength 1–3 that tune the selected colourway, with a
// before/after strip. One filter at a time; clicking the active level clears it.
// Spec: Developer guide → Interaction states → Filter card.

import { FILTERS, filterLabel, type FilterChoice } from "@/lib/colour-filters";

type Props = {
  value: FilterChoice | null;
  onChange: (f: FilterChoice | null) => void;
  /** Swatches of the selected colourway (before) and of the filtered result (now). */
  beforeCols: string[];
  afterCols: string[];
  moodName: string;
};

export function FilterPanel({ value, onChange, beforeCols, afterCols, moodName }: Props) {
  return (
    <div className="flex flex-col gap-4 pb-4">
      <p className="text-[13px] leading-[18px] text-cb-secondary -mt-1">Set each filter from 1 (subtle) to 3 (strong). It tunes <span className="font-semibold text-cb-primary">{moodName}</span>.</p>
      <div className="flex flex-col gap-2.5">
        {FILTERS.map((f) => {
          const on = value?.kind === f.kind;
          return (
            <div
              key={f.kind}
              className={`flex items-center gap-2.5 px-3.5 py-[15px] rounded-lg border ${on ? "border-[1.5px] border-cb-primary bg-[#e8e1de5c]" : "border-cb-border-default"}`}
            >
              <div className="flex-1 min-w-0">
                <p className="text-[15px] font-semibold text-cb-primary">{f.title}</p>
                <p className="text-[13px] leading-[18px] text-cb-secondary">{f.detail}</p>
              </div>
              <div className="flex gap-2.5 shrink-0" role="radiogroup" aria-label={`${f.title} strength`}>
                {([1, 2, 3] as const).map((level) => {
                  const active = on && value?.level === level;
                  return (
                    <button
                      key={level}
                      role="radio"
                      aria-checked={active}
                      onClick={() => onChange(active ? null : { kind: f.kind, level })}
                      className={`size-8 rounded-full border-[1.5px] text-[14px] flex items-center justify-center ${
                        active ? "bg-cb-action border-cb-action text-white" : "border-cb-border-default text-cb-primary hover:bg-cb-page"
                      }`}
                    >
                      {level}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Before and after (382:49146) */}
      <div className="flex flex-col gap-2.5">
        <p className="text-[14px] font-semibold text-cb-primary">Before and after</p>
        <div className="flex gap-3">
          <Strip cols={beforeCols} label={moodName} />
          <Strip cols={afterCols} label={`Now: ${filterLabel(value)}`} strong={!!value} />
        </div>
      </div>
    </div>
  );
}

function Strip({ cols, label, strong }: { cols: string[]; label: string; strong?: boolean }) {
  return (
    <div className="flex-1 min-w-0 flex flex-col gap-1">
      <div className={`h-8 flex rounded-md overflow-hidden ${strong ? "border-2 border-cb-primary" : "border border-cb-border-default"}`}>
        {cols.map((c, i) => <span key={i} className="flex-1" style={{ backgroundColor: c }} />)}
      </div>
      <p className={`text-xs truncate ${strong ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>{label}</p>
    </div>
  );
}
