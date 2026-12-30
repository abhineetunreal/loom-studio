"use client";

// "Size & finish" — step 3 of Customise (Figma 323:42282 / frame 3a).
// Standard size tiles with prices, "+ N more sizes", a custom width/length
// entry with the website's limits, the edge finish, the anti-skid add-on,
// and the same summary block as Pick a mood with Add to Cart.

import { useMemo, useState } from "react";
import type { WooProduct } from "@/lib/woo-product";
import { formatMoney } from "@/lib/woo-product";
import {
  ANTI_SKID_PRICE, CUSTOM_MAX_L, CUSTOM_MAX_W, CUSTOM_MIN, CUSTOM_STEP, EDGE_OPTIONS,
  type EdgeFinish, feetLabel, parseSizeLabel, quoteCustom, snapDim,
} from "@/lib/rug-sizing";
import * as I from "./icons";

export type SizeChoice =
  | { kind: "standard"; index: number }
  | { kind: "custom"; w: number; l: number };

export type Finish = { edge: EdgeFinish; edgeNote: string; antiSkid: boolean };

type Props = {
  designName: string;
  moodName: string;
  product: WooProduct;
  choice: SizeChoice;
  onChoice: (c: SizeChoice) => void;
  finish: Finish;
  onFinish: (f: Finish) => void;
  onBack: () => void;
  onSaveForLater: () => void;
  onAddToCart: () => void;
  placing: boolean;
  note: string | null;
  onFeedback: () => void;
};

const SHOWN = 6;

/** Price of the current choice, or null when the custom size is out of range. */
export function priceFor(product: WooProduct, choice: SizeChoice, finish: Finish): number | null {
  const base =
    choice.kind === "standard"
      ? product.sizes[Math.min(choice.index, product.sizes.length - 1)]?.price ?? null
      : quoteCustom(product.sizes, choice.w, choice.l)?.price ?? null;
  if (base == null) return null;
  return base + (finish.antiSkid ? ANTI_SKID_PRICE : 0);
}

export function SizePanel({ designName, moodName, product, choice, onChoice, finish, onFinish, onBack, onSaveForLater, onAddToCart, placing, note, onFeedback }: Props) {
  const [showAll, setShowAll] = useState(false);
  const sym = product.currency.symbol;

  // Tiles in size order (by area), not price order.
  const tiles = useMemo(
    () =>
      product.sizes
        .map((s, index) => ({ s, index, area: (() => { const d = parseSizeLabel(s.label); return d ? d.w * d.l : 0; })() }))
        .sort((a, b) => a.area - b.area),
    [product.sizes]
  );
  const visible = showAll ? tiles : tiles.slice(0, SHOWN);
  const hidden = tiles.length - SHOWN;

  const custom = choice.kind === "custom" ? choice : null;
  const [cw, setCw] = useState(custom?.w ?? 8);
  const [cl, setCl] = useState(custom?.l ?? 10);
  const customQuote = quoteCustom(product.sizes, cw, cl);
  const customBad = !customQuote;
  const price = priceFor(product, choice, finish);

  const setCustom = (w: number, l: number) => { setCw(w); setCl(l); onChoice({ kind: "custom", w, l }); };
  const bump = (which: "w" | "l", dir: 1 | -1) => {
    const max = which === "w" ? CUSTOM_MAX_W : CUSTOM_MAX_L;
    const next = snapDim((which === "w" ? cw : cl) + dir * CUSTOM_STEP, max);
    setCustom(which === "w" ? next : cw, which === "l" ? next : cl);
  };
  const typed = (which: "w" | "l", raw: string) => {
    const n = parseFloat(raw);
    if (!Number.isFinite(n)) return;
    // Keep what they typed (so the limit message can show); snap on blur.
    setCustom(which === "w" ? n : cw, which === "l" ? n : cl);
  };

  const field = "h-11 rounded-lg border border-cb-border-default bg-white flex items-center overflow-hidden";
  const stepBtn = "size-9 m-1 rounded-md bg-cb-page text-cb-primary flex items-center justify-center hover:bg-cb-surface-selected";

  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain cb-scroll px-8 pt-7 flex flex-col gap-4">
        <button onClick={onBack} className="self-start flex items-center gap-1 text-[13px] text-cb-secondary hover:text-cb-primary -ml-1">
          <I.ChevronLeft width={14} height={14} /> Back to colourways
        </button>
        <p className="text-xs font-semibold tracking-[0.16em] text-cb-secondary">STEP 3 OF 4</p>
        <h2 className="text-[26px] leading-8 font-semibold text-cb-primary tracking-[-0.01em]">Size &amp; finish</h2>

        {/* Standard sizes */}
        <div className="grid grid-cols-3 gap-2">
          {visible.map(({ s, index }) => {
            const on = choice.kind === "standard" && choice.index === index;
            return (
              <button
                key={s.variationId}
                onClick={() => onChoice({ kind: "standard", index })}
                className={`text-left rounded-[9px] border h-16 px-3.5 flex flex-col justify-center ${on ? "border-[1.5px] border-cb-primary bg-cb-surface-selected" : "border-cb-border-default hover:bg-cb-surface-muted"}`}
              >
                <span className="block text-[18px] leading-6 font-semibold text-cb-primary">{s.label.replace(/[′']/g, "").replace(/x/i, "×")} ft</span>
                <span className="block text-[16px] leading-5 text-cb-secondary">{formatMoney(s.price, sym)}</span>
              </button>
            );
          })}
        </div>
        {hidden > 0 && (
          <button onClick={() => setShowAll((v) => !v)} className="self-start text-[13px] font-medium text-cb-primary hover:underline">
            {showAll ? "Show fewer sizes" : `+ ${hidden} more size${hidden > 1 ? "s" : ""}`}
          </button>
        )}

        {/* Custom size */}
        <div className="grid grid-cols-2 gap-3">
          {(["w", "l"] as const).map((which) => {
            const val = which === "w" ? cw : cl;
            return (
              <label key={which} className="flex flex-col gap-1.5">
                <span className="text-[13px] text-cb-secondary">{which === "w" ? "Custom width" : "Custom length"}</span>
                <span className={`${field} ${custom && customBad ? "border-cb-clay" : custom ? "border-cb-primary" : ""}`}>
                  <button type="button" onClick={() => bump(which, -1)} className={stepBtn} aria-label="Smaller"><I.Minus width={14} height={14} /></button>
                  <input
                    type="number"
                    step={CUSTOM_STEP}
                    min={CUSTOM_MIN}
                    max={which === "w" ? CUSTOM_MAX_W : CUSTOM_MAX_L}
                    value={val}
                    onChange={(e) => typed(which, e.target.value)}
                    onBlur={() => setCustom(snapDim(cw, CUSTOM_MAX_W), snapDim(cl, CUSTOM_MAX_L))}
                    onFocus={() => { if (!custom) onChoice({ kind: "custom", w: cw, l: cl }); }}
                    className="flex-1 min-w-0 text-center text-[15px] font-medium text-cb-primary bg-transparent outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
                    aria-label={which === "w" ? "Custom width in feet" : "Custom length in feet"}
                  />
                  <button type="button" onClick={() => bump(which, 1)} className={stepBtn} aria-label="Larger"><I.Plus width={14} height={14} /></button>
                </span>
                <span className="text-[11px] text-cb-secondary">{feetLabel(snapDim(val, which === "w" ? CUSTOM_MAX_W : CUSTOM_MAX_L))}</span>
              </label>
            );
          })}
        </div>
        <p className={`text-xs -mt-2 ${custom && customBad ? "text-cb-clay" : "text-cb-secondary"}`}>
          {custom && customBad
            ? `Please keep it between ${CUSTOM_MIN} × ${CUSTOM_MIN} and ${CUSTOM_MAX_W} × ${CUSTOM_MAX_L} ft (min ${CUSTOM_MIN} ft, max ${CUSTOM_MAX_W} ft wide and ${CUSTOM_MAX_L} ft long).`
            : custom && customQuote
              ? `Your size ${cw} × ${cl} ft · ${formatMoney(customQuote.price, sym)}`
              : `Any size from ${CUSTOM_MIN} × ${CUSTOM_MIN} to ${CUSTOM_MAX_W} × ${CUSTOM_MAX_L} ft, in half-foot steps.`}
        </p>

        {/* Edge finish */}
        <label className="flex flex-col gap-1.5">
          <span className="text-[11px] text-cb-secondary">Edge Finish</span>
          <span className={`${field} relative`}>
            <select
              value={finish.edge}
              onChange={(e) => onFinish({ ...finish, edge: e.target.value as EdgeFinish })}
              className="flex-1 h-full px-3.5 bg-transparent text-[15px] text-cb-primary outline-none appearance-none pr-12"
            >
              {EDGE_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            <span className="absolute right-1 size-9 rounded-md bg-cb-page flex items-center justify-center pointer-events-none text-cb-primary"><I.ChevronDown width={14} height={14} /></span>
          </span>
        </label>
        {finish.edge === "custom edge" && (
          <div className="flex flex-col gap-1 -mt-2">
            <textarea
              value={finish.edgeNote}
              onChange={(e) => onFinish({ ...finish, edgeNote: e.target.value })}
              placeholder="e.g. leather-bound short edges, contrast binding in charcoal…"
              rows={2}
              className="rounded-lg border border-cb-border-default bg-white px-3.5 py-2.5 text-sm text-cb-primary outline-none focus:border-cb-primary resize-none"
            />
            <span className="text-[11px] text-cb-secondary">Custom edges are quoted with your strike-off.</span>
          </div>
        )}

        {/* Add-on */}
        <label className="flex items-center justify-between gap-3 rounded-lg border border-cb-border-default bg-white px-3.5 py-2.5 cursor-pointer mb-4">
          <span className="flex items-center gap-2.5">
            <input type="checkbox" checked={finish.antiSkid} onChange={(e) => onFinish({ ...finish, antiSkid: e.target.checked })} className="size-4 accent-cb-primary" />
            <span className="text-sm text-cb-primary"><b className="font-semibold">Anti-skid mat</b> <span className="text-cb-secondary">· add-on</span></span>
          </span>
          <span className="text-sm text-cb-secondary">+{formatMoney(ANTI_SKID_PRICE, sym)}</span>
        </label>
      </div>

      {/* Summary (shared shape with Pick a mood) */}
      <div className="shrink-0 border-t border-cb-border-default px-8 pt-5 pb-5 flex flex-col gap-3 bg-cb-surface">
        <div className="flex items-center justify-between gap-3">
          <p className="text-[15px] font-semibold text-cb-primary truncate">{designName} · {moodName}</p>
          <p className="text-2xl font-semibold text-cb-primary tracking-[-0.01em] shrink-0">
            {price != null ? formatMoney(price, sym) : <span className="text-sm font-medium text-cb-secondary">—</span>}
          </p>
        </div>
        <div className="flex gap-3">
          <button onClick={onSaveForLater} className="flex-1 h-11 rounded border border-cb-primary text-sm font-semibold text-cb-primary hover:bg-cb-page">Save for Later</button>
          <button
            onClick={onAddToCart}
            disabled={placing || price == null}
            className="flex-1 h-11 rounded bg-cb-action text-sm font-semibold text-white hover:bg-cb-action-hover disabled:opacity-60"
          >
            {placing ? "Adding…" : "Add to Cart"}
          </button>
        </div>
        {note && <p className="text-xs text-cb-clay">{note}</p>}
        <button onClick={onFeedback} className="self-start text-xs text-cb-secondary hover:text-cb-primary">something not right? send feedback</button>
      </div>
    </div>
  );
}
