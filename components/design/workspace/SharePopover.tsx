"use client";

// Share — Copy link (saves the current look and links straight to it) and
// Download image. Signed-out visitors can still download, and get a plain
// design link.

import { useEffect, useRef, useState } from "react";
import * as I from "./icons";

export default function SharePopover({
  designName,
  getSnapshot,
  createLink,
  onClose,
}: {
  designName: string;
  getSnapshot: () => string | null;
  /** Saves the current look and returns a URL to it; throws "Sign in" when signed out. */
  createLink: () => Promise<string>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const copy = async (url: string) => {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { setNote("Couldn't copy — select the link below and copy it."); }
  };

  const makeLink = async () => {
    setBusy(true); setNote(null);
    try {
      const url = await createLink();
      setLink(url);
      await copy(url);
    } catch (e) {
      const msg = e instanceof Error ? e.message : "";
      if (/sign in/i.test(msg)) {
        const plain = `${location.origin}/designs/${location.pathname.split("/").pop()}`;
        setLink(plain);
        setNote("Sign in to share your exact colours. This link opens the design in its original colours.");
        await copy(plain);
      } else setNote(msg || "Couldn't create a link.");
    } finally { setBusy(false); }
  };

  const download = () => {
    const url = getSnapshot();
    if (!url) { setNote("The rug is still rendering — try again in a moment."); return; }
    const a = document.createElement("a");
    a.href = url;
    a.download = `${designName.replace(/[^\w\- ]+/g, "").trim() || "rug"} colourway.jpg`;
    a.click();
  };

  const nativeShare = async () => {
    if (!("share" in navigator)) return makeLink();
    try {
      const url = link ?? (await createLink());
      await (navigator as Navigator & { share: (d: { title: string; url: string }) => Promise<void> }).share({ title: `${designName} — my colourway`, url });
    } catch { /* cancelled or signed out — fall back */ makeLink(); }
  };

  return (
    <div ref={ref} className="absolute right-0 top-[52px] z-50 w-[300px] bg-cb-surface rounded-xl shadow-pop border border-cb-border-default p-3 flex flex-col gap-3">
      <div className="flex items-start justify-between">
        <p className="text-base font-semibold text-cb-primary">Share this colourway</p>
        <button onClick={onClose} aria-label="Close" className="text-cb-secondary hover:text-cb-primary">×</button>
      </div>
      <button onClick={makeLink} disabled={busy}
        className="h-10 rounded-lg bg-cb-action text-white text-[13px] font-semibold flex items-center justify-center gap-2 hover:bg-cb-action-hover disabled:opacity-60">
        {copied ? <><I.Check /> Link copied</> : busy ? "Creating link…" : <><I.Share /> Copy link</>}
      </button>
      {link && (
        <input readOnly value={link} onFocus={(e) => e.currentTarget.select()}
          className="h-9 rounded-lg border border-cb-border-default px-3 text-xs text-cb-secondary bg-cb-page focus:outline-none" />
      )}
      <div className="flex gap-2">
        <button onClick={download} className="flex-1 h-9 rounded-lg border border-cb-border-default bg-white text-[13px] font-semibold text-cb-primary hover:bg-cb-page flex items-center justify-center gap-2">
          <I.ImageUp /> Download image
        </button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button onClick={nativeShare} className="h-9 px-3 rounded-lg border border-cb-border-default bg-white text-[13px] font-semibold text-cb-primary hover:bg-cb-page">
            More…
          </button>
        )}
      </div>
      {note && <p className="text-xs text-cb-secondary">{note}</p>}
      <p className="text-[11px] text-cb-secondary">Anyone with the link sees this design with your colours and can keep editing from there.</p>
    </div>
  );
}
