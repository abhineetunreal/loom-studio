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
  /** Where the menu sits relative to its parent: above the order bar (default) or under the ? button. */
  placement?: "above-left" | "below-right";
};

export function ContactMenu({ websiteUrl, subject, body, onAiHelp, onClose, placement = "above-left" }: Props) {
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

  const item = "flex items-center gap-3 px-3 h-12 rounded-lg text-[14px] leading-5 font-medium text-cb-primary hover:bg-cb-page w-full text-left";
  return (
    <div ref={ref} role="menu" className={`absolute z-30 w-[200px] bg-white rounded-[14px] shadow-menu p-1.5 overflow-hidden ${placement === "below-right" ? "right-0 top-0" : "left-6 bottom-[88px]"}`}>
      <a href={emailHref} target="_blank" rel="noopener" className={item} role="menuitem" onClick={onClose}><I.Mail width={20} height={20} /> Email</a>
      <a href={bookingHref} target="_blank" rel="noopener" className={item} role="menuitem" onClick={onClose}><I.Calendar width={20} height={20} /> Schedule a call</a>
      <button className={item} role="menuitem" onClick={() => { onClose(); onAiHelp(); }}><I.Sparkles width={20} height={20} /> AI help</button>
    </div>
  );
}
