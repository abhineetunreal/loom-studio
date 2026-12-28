"use client";

// "Contact Us" popover above the Colour Studio's order bar (Figma 326:43978 / frame 26):
// Email · Schedule a call · AI help. Links come from the tenant's website or env.

import { useEffect, useRef } from "react";
import * as I from "./icons";

export const CONTACT_EMAIL_URL = process.env.NEXT_PUBLIC_CB_CONTACT_URL || "";
export const CONTACT_BOOKING_URL = process.env.NEXT_PUBLIC_CB_BOOKING_URL || "";

type Props = {
  websiteUrl?: string | null;
  /** Prefilled subject/body for the email, e.g. the design and colourway link. */
  subject: string;
  body: string;
  onAiHelp: () => void;
  onClose: () => void;
};

export function ContactMenu({ websiteUrl, subject, body, onAiHelp, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const site = (websiteUrl || "").replace(/\/$/, "");
  const emailHref = CONTACT_EMAIL_URL.includes("@")
    ? `mailto:${CONTACT_EMAIL_URL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
    : CONTACT_EMAIL_URL || (site ? `${site}/contact/` : "#");
  const bookingHref = CONTACT_BOOKING_URL || (site ? `${site}/contact/` : "#");

  const item = "flex items-center gap-3 px-4 h-12 text-[15px] text-cb-primary hover:bg-cb-page w-full text-left";
  return (
    <div ref={ref} role="menu" className="absolute left-6 bottom-[88px] z-20 w-[192px] bg-white rounded-xl shadow-2xl border border-cb-border-default py-1.5 overflow-hidden">
      <a href={emailHref} target="_blank" rel="noopener" className={item} role="menuitem" onClick={onClose}><I.Mail width={18} height={18} /> Email</a>
      <a href={bookingHref} target="_blank" rel="noopener" className={item} role="menuitem" onClick={onClose}><I.Calendar width={18} height={18} /> Schedule a call</a>
      <button className={item} role="menuitem" onClick={() => { onClose(); onAiHelp(); }}><I.Sparkles width={18} height={18} /> AI help</button>
    </div>
  );
}
