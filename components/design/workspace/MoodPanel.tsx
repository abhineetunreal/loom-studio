"use client";

// "Pick a mood" — the first screen of Customise (Figma 16:2720 / frame 3).
// Curated colourways (Original + three generated for this design), a
// "Describe a mood" tab that hands over to Ask Ai, and the live summary
// with price, size, Save for Later and Place Order.

import { useMemo, useState } from "react";
import type { YarnOption } from "@/types";
import type { WooProduct } from "@/lib/woo-product";
import { formatMoney } from "@/lib/woo-product";

export type Mood = { id: string; name: string; map: Record<string, YarnOption>; cols: string[] };

type Props = {
  designName: string;
  moods: Mood[];
  selectedId: string;
  onSelect: (m: Mood) => void;
  product: WooProduct | null;
  sizeIndex: number;
  onSizeIndex: (i: number) => void;
  onSaveForLater: () => void;
  onPlaceOrder: () => void;
  placing: boolean;
  note: string | null;
  describe: React.ReactNode; // Ask Ai panel content for the second tab
  onFeedback: () => void;
};

export function MoodPanel({ designName, moods, selectedId, onSelect, product, sizeIndex, onSizeIndex, onSaveForLater, onPlaceOrder, placing, note, describe, onFeedback }: Props) {
  const [tab, setTab] = useState<"curated" | "describe">("curated");
  const selected = moods.find((m) => m.id === selectedId) ?? moods[0];
  const size = product?.sizes[Math.min(sizeIndex, (product?.sizes.length ?? 1) - 1)];
  const unavailable = useMemo(() => !product, [product]);

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain cb-scroll px-8 pt-7 flex flex-col gap-5">
        <p className="text-xs font-semibold tracking-[0.16em] text-[#828282]">STEP 2 OF 4</p>
        <h2 className="text-[26px] leading-8 font-semibold text-cb-primary tracking-[-0.01em]">Pick a mood</h2>
        <p className="text-sm leading-5 text-cb-secondary">Start from a curated colourway. You can change single colours in the Colour Studio.</p>

        {/* Tabs (16:2725) */}
        <div className="bg-cb-page rounded-lg p-1 flex gap-1 shrink-0">
          {(["curated", "describe"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-[9px] px-2 rounded-md text-[13px] ${tab === t ? "bg-white font-semibold text-cb-primary shadow-sm" : "font-medium text-cb-secondary hover:text-cb-primary"}`}
            >
              {t === "curated" ? "Curated colourways" : "Describe a mood"}
            </button>
          ))}
        </div>

        {tab === "curated" ? (
          <div className="flex flex-col gap-2.5 pb-4">
            {moods.map((m) => {
              const on = m.id === selected?.id;
              return (
                <button
                  key={m.id}
                  onClick={() => onSelect(m)}
                  className={`w-full flex items-center gap-4 px-3.5 py-3 rounded-lg border text-left ${on ? "border-[1.5px] border-cb-primary bg-[#e8e1de5c]" : "border-cb-border-default hover:bg-cb-page"}`}
                >
                  <span className="flex shrink-0">
                    {m.cols.slice(0, 5).map((c, i) => (
                      <span key={i} className="size-[26px] rounded-full border-2 border-white -ml-1.5 first:ml-0" style={{ backgroundColor: c }} />
                    ))}
                  </span>
                  <span className="flex-1 text-[15px] font-semibold text-cb-primary truncate">{m.name}</span>
                  <span className={`size-5 rounded-full shrink-0 ${on ? "border-[6px] border-cb-primary" : "border-[1.5px] border-cb-border-default"}`} />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="flex-1 min-h-[320px] flex flex-col -mx-8">{describe}</div>
        )}
      </div>

      {/* Live summary (16:2771) */}
      <div className="shrink-0 border-t border-cb-border-default px-8 pt-5 pb-5 flex flex-col gap-3 bg-cb-surface">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[15px] font-semibold text-cb-primary truncate">{designName} · {selected?.name}</p>
            {product && product.sizes.length > 1 && (
              <label className="text-xs text-cb-secondary flex items-center gap-1.5 mt-0.5">
                Size
                <select
                  value={sizeIndex}
                  onChange={(e) => onSizeIndex(Number(e.target.value))}
                  className="bg-white border border-cb-border-default rounded-md px-2 h-7 text-xs text-cb-primary"
                >
                  {product.sizes.map((s, i) => (
                    <option key={s.variationId} value={i} disabled={!s.inStock}>{s.label}{s.inStock ? "" : " · made to order"}</option>
                  ))}
                </select>
              </label>
            )}
          </div>
          <p className="text-2xl font-semibold text-cb-primary tracking-[-0.01em] shrink-0">
            {size ? formatMoney(size.price, product!.currency.symbol) : <span className="text-sm font-medium text-cb-secondary">Price on request</span>}
          </p>
        </div>
        <div className="flex gap-3">
          <button onClick={onSaveForLater} className="flex-1 h-11 rounded border border-cb-primary text-sm font-semibold text-cb-primary hover:bg-cb-page">Save for Later</button>
          <button
            onClick={onPlaceOrder}
            disabled={placing}
            className="flex-1 h-11 rounded bg-cb-action text-sm font-semibold text-white hover:bg-cb-action-hover disabled:opacity-60"
          >
            {placing ? "Adding…" : unavailable ? "Request a quote" : "Place Order"}
          </button>
        </div>
        {note && <p className="text-xs text-cb-clay">{note}</p>}
        <button onClick={onFeedback} className="self-start text-xs text-cb-secondary hover:text-cb-primary">something not right? send feedback</button>
      </div>
    </div>
  );
}
