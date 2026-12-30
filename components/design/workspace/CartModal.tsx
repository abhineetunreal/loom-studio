"use client";

// "Added to your cart" pop-up (Figma 326:43830 / frame 25a). Mirrors the
// website's cart: lines, quantity, instructions, coupons and the bill summary
// come from WooCommerce through the cart bridge; Checkout opens the website
// checkout. Request Colourway sends the design to the team without payment.

import { useEffect, useState } from "react";
import type { Cart, CartItem } from "@/lib/cart-bridge";
import { formatMoney } from "@/lib/woo-product";
import * as I from "./icons";

type Props = {
  cart: Cart;
  busy: boolean;
  error: string | null;
  /** Preview image and colour dots for lines this studio session added, by cart key. */
  previews: Record<string, { image: string | null; cols: string[] }>;
  onQty: (key: string, qty: number) => void;
  onRemove: (key: string) => void;
  onEdit: (item: CartItem) => void;
  onNote: (key: string, note: string) => void;
  onCoupon: (code: string) => void;
  onRemoveCoupon: (code: string) => void;
  onCheckout: () => void;
  onRequestColourway: () => void;
  onKeepShopping: () => void;
  onClose: () => void;
};

const PAY = ["VISA", "Mastercard", "AmEx", "Discover", "PayPal", "Apple Pay"];

export function CartModal({ cart, busy, error, previews, onQty, onRemove, onEdit, onNote, onCoupon, onRemoveCoupon, onCheckout, onRequestColourway, onKeepShopping, onClose }: Props) {
  const sym = cart.currency.symbol;
  const [code, setCode] = useState("");
  const [notes, setNotes] = useState<Record<string, string>>({});
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const n = cart.count;
  return (
    <div className="fixed inset-0 z-[70] bg-black/40 flex items-center justify-center p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Added to your cart"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[960px] max-h-[calc(100vh-48px)] bg-white rounded-xl shadow-pop overflow-hidden flex flex-col font-sans text-cb-primary"
      >
        {/* Header */}
        <div className="h-16 shrink-0 px-7 flex items-center gap-3 border-b border-cb-border-default">
          <span className="size-7 rounded-full bg-cb-action text-white flex items-center justify-center"><I.Check width={14} height={14} /></span>
          <h2 className="text-xl font-semibold">Added to your cart</h2>
          <span className="text-sm text-cb-secondary">{n} rug{n === 1 ? "" : "s"}</span>
          <button onClick={onClose} aria-label="Close" className="ml-auto size-9 rounded-full flex items-center justify-center text-cb-secondary hover:bg-cb-page hover:text-cb-primary text-xl leading-none">×</button>
        </div>

        <div className="flex-1 min-h-0 flex max-[900px]:flex-col overflow-y-auto">
          {/* Lines + instructions + coupons */}
          <div className="flex-1 min-w-0 px-7 py-6 flex flex-col gap-5">
            {cart.items.map((it) => {
              const pv = previews[it.key];
              return (
                <div key={it.key} className="flex gap-5 pb-5 border-b border-cb-border-default">
                  <div className="w-[110px] h-[146px] shrink-0 rounded-md bg-cb-surface-selected overflow-hidden flex items-center justify-center">
                    {pv?.image || it.image ? <img src={pv?.image ?? it.image} alt="" className="max-w-full max-h-full object-contain" /> : null}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-col gap-2">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[17px] font-semibold truncate">{it.colourway_name ? it.colourway_name.split(" · ")[0] : it.name}</p>
                        <p className="text-sm text-cb-secondary">{it.size}{it.colourway_name ? ` · ${it.colourway_name.split(" · ")[1] || "Your own colourway"}` : ""}{it.edge ? ` · ${it.edge}` : ""}{it.addon === "antiskid" ? " · anti-skid mat" : ""}</p>
                      </div>
                      <p className="text-xl font-semibold shrink-0">{formatMoney(it.line_total, sym)}</p>
                    </div>
                    {pv?.cols?.length ? (
                      <span className="flex gap-1.5">{pv.cols.slice(0, 5).map((c, i) => <span key={i} className="size-5 rounded-full border border-black/10" style={{ backgroundColor: c }} />)}</span>
                    ) : null}
                    <div className="mt-auto flex items-center justify-between gap-3">
                      <span className="h-9 rounded-md border border-cb-border-default flex items-center">
                        <button disabled={busy || it.qty <= 1} onClick={() => onQty(it.key, it.qty - 1)} className="size-9 flex items-center justify-center text-cb-primary disabled:opacity-40" aria-label="Fewer"><I.Minus width={14} height={14} /></button>
                        <span className="w-8 text-center text-sm font-medium">{it.qty}</span>
                        <button disabled={busy} onClick={() => onQty(it.key, it.qty + 1)} className="size-9 flex items-center justify-center text-cb-primary disabled:opacity-40" aria-label="More"><I.Plus width={14} height={14} /></button>
                      </span>
                      <span className="flex items-center gap-4 text-sm">
                        <button onClick={() => onEdit(it)} className="flex items-center gap-1.5 font-medium hover:underline"><I.Pencil width={14} height={14} /> Edit</button>
                        <button disabled={busy} onClick={() => onRemove(it.key)} className="font-medium text-cb-secondary hover:text-cb-primary hover:underline">Remove</button>
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            {cart.items.length === 0 && <p className="text-sm text-cb-secondary">Your cart is empty.</p>}

            {cart.items.length > 0 && (
              <label className="flex flex-col gap-2">
                <span className="text-sm font-semibold">Additional instructions <span className="font-normal text-cb-secondary">Optional</span></span>
                <textarea
                  rows={2}
                  value={notes[cart.items[0].key] ?? cart.items[0].note}
                  onChange={(e) => setNotes((m) => ({ ...m, [cart.items[0].key]: e.target.value }))}
                  onBlur={(e) => { if (e.target.value !== cart.items[0].note) onNote(cart.items[0].key, e.target.value); }}
                  placeholder="For example, make the border one shade lighter"
                  className="rounded-lg border border-cb-border-default px-3.5 py-2.5 text-sm outline-none focus:border-cb-primary resize-none"
                />
              </label>
            )}

            <div className="flex flex-col gap-2">
              <span className="text-sm font-semibold">Coupons</span>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (code.trim()) { onCoupon(code.trim()); setCode(""); } }}>
                <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Enter coupon code" className="flex-1 h-11 rounded-lg border border-cb-border-default px-3.5 text-sm outline-none focus:border-cb-primary" />
                <button type="submit" disabled={busy || !code.trim()} className="h-11 px-5 rounded-lg border border-cb-primary text-sm font-semibold hover:bg-cb-page disabled:opacity-50">Apply</button>
              </form>
              {cart.coupons.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {cart.coupons.map((c) => (
                    <span key={c.code} className="flex items-center gap-2 rounded-lg border border-cb-border-default px-3 py-1.5 text-sm">
                      <b className="font-semibold uppercase">{c.code}</b> <span className="text-cb-secondary">−{formatMoney(c.amount, sym)}</span>
                      <button onClick={() => onRemoveCoupon(c.code)} aria-label={`Remove ${c.code}`} className="text-cb-secondary hover:text-cb-primary">×</button>
                    </span>
                  ))}
                </div>
              )}
              {error && <p className="text-xs text-cb-clay">{error}</p>}
            </div>
          </div>

          {/* Bill summary */}
          <div className="w-[352px] max-[900px]:w-full shrink-0 bg-cb-surface px-7 py-6 flex flex-col gap-3 border-l border-cb-border-default">
            <h3 className="text-[15px] font-semibold">Bill summary</h3>
            {cart.items.map((it) => (
              <div key={it.key} className="flex justify-between text-sm"><span className="text-cb-secondary truncate pr-3">Rug, {it.size}{it.qty > 1 ? ` × ${it.qty}` : ""}</span><span>{formatMoney(it.line_total, sym)}</span></div>
            ))}
            {cart.discount > 0 && <div className="flex justify-between text-sm"><span className="text-cb-secondary">Discount</span><span>−{formatMoney(cart.discount, sym)}</span></div>}
            <div className="flex justify-between text-sm"><span className="text-cb-secondary">Shipping</span><span>At checkout</span></div>
            <div className="flex justify-between text-sm"><span className="text-cb-secondary">Tax</span><span>At checkout</span></div>
            <div className="flex justify-between items-baseline border-t border-cb-border-default pt-3"><span className="font-semibold">Estimated total</span><span className="text-2xl font-semibold">{formatMoney(cart.total, sym)}</span></div>
            <button onClick={onCheckout} disabled={busy || cart.items.length === 0} className="h-12 rounded bg-cb-action text-white text-sm font-semibold hover:bg-cb-action-hover disabled:opacity-60 flex items-center justify-center gap-2 mt-1"><I.Lock width={14} height={14} /> Checkout</button>
            <button onClick={onRequestColourway} className="h-12 rounded border border-cb-primary text-sm font-semibold hover:bg-cb-page">Request Colourway</button>
            <p className="text-xs text-cb-secondary text-center -mt-1">Sends your colours and instructions to our team. No payment now.</p>
            <button onClick={onKeepShopping} className="text-sm font-medium hover:underline">Keep shopping</button>
            <div className="mt-auto pt-3">
              <p className="text-xs text-cb-secondary mb-2">We accept</p>
              <div className="flex flex-wrap gap-1.5">{PAY.map((p) => <span key={p} className="text-[10px] font-semibold tracking-wide px-2 py-1 rounded border border-cb-border-default bg-white">{p}</span>)}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** "Added to your cart · View cart" toast (frame 25b), shown after leaving the pop-up. */
export function CartToast({ line, onView, onClose }: { line: string; onView: () => void; onClose: () => void }) {
  useEffect(() => {
    const t = setTimeout(onClose, 4000);
    return () => clearTimeout(t);
  }, [onClose]);
  return (
    <div className="absolute top-[72px] left-1/2 -translate-x-1/2 z-30 bg-white rounded-xl shadow-pop px-4 py-3 flex items-center gap-4 min-w-[360px]">
      <span className="size-11 rounded-full bg-cb-success-bg text-cb-success flex items-center justify-center"><I.Check width={20} height={20} /></span>
      <div className="min-w-0">
        <p className="text-[16px] leading-[22px] font-semibold text-cb-primary">Added to your cart</p>
        <p className="text-[13px] leading-[18px] text-cb-secondary truncate">{line}</p>
      </div>
      <button onClick={onView} className="ml-auto text-sm font-semibold text-cb-primary hover:underline whitespace-nowrap">View cart</button>
      <button onClick={onClose} aria-label="Dismiss" className="text-cb-secondary hover:text-cb-primary text-lg leading-none">×</button>
    </div>
  );
}
