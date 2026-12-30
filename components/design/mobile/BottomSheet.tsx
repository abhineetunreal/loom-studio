"use client";

import { useEffect, useRef, useState, useCallback } from "react";

// ─── BottomSheet ──────────────────────────────────────────────────────────────
// Reusable mobile bottom sheet for the canvas-first studio (Option 2).
// Supports three snap heights — "peek", "half", "full" — with drag-to-resize
// and drag-down-to-dismiss. Safe-area aware. The backbone every mobile panel
// (colour picker, History, menus, …) sits inside.

export type SheetSnap = "peek" | "compactOne" | "compact" | "half" | "full";

type Props = {
  open: boolean;
  onClose: () => void;
  /** Allowed snap heights, smallest → largest. Default: ["half", "full"]. */
  snapPoints?: SheetSnap[];
  /** Which snap to open at. Falls back to the first snapPoint. */
  initialSnap?: SheetSnap;
  /** Optional title rendered in a default header row (with a close button). */
  title?: string;
  /** Replaces the default header entirely when provided. */
  header?: React.ReactNode;
  /** Sticky footer, pinned above the safe area (e.g. Cancel / Use this color). */
  footer?: React.ReactNode;
  /** Draw a hairline divider above the footer. Default true. */
  footerBorder?: boolean;
  /** Dim + tap-to-close backdrop. Default true. */
  backdrop?: boolean;
  /** When true the area above the sheet stays interactive (the backdrop no
   *  longer blocks or closes on tap), so the content behind — e.g. the rug —
   *  can still be panned/zoomed while the sheet is open. */
  interactBehind?: boolean;
  children?: React.ReactNode;
  /** Extra classes for the scrollable content region. */
  contentClassName?: string;
};

/** Pixel height for each snap, derived from the viewport height. */
function snapHeight(snap: SheetSnap, vh: number): number {
  switch (snap) {
    case "peek": return Math.min(180, vh * 0.28);
    // One sideways-scrolling row of yarns (short screens) ≈ 274 in the guide.
    case "compactOne": return Math.min(288, vh * 0.5);
    // Content-sized for ~2 swatch rows (matches the Figma "Palette opens" sheet).
    case "compact": return Math.min(340, vh * 0.54);
    case "half": return vh * 0.56;
    case "full": return vh * 0.92;
  }
}

function readViewportHeight(): number {
  if (typeof window === "undefined") return 0;
  return window.visualViewport?.height ?? window.innerHeight;
}

export default function BottomSheet({
  open,
  onClose,
  snapPoints = ["half", "full"],
  initialSnap,
  title,
  header,
  footer,
  backdrop = true,
  interactBehind = false,
  footerBorder = true,
  children,
  contentClassName,
}: Props) {
  const [vh, setVh] = useState(readViewportHeight);
  // Which snap the sheet rests at (changes only on drag-release).
  const [snap, setSnap] = useState<SheetSnap>(initialSnap ?? snapPoints[0] ?? "half");
  // Live pixel height while dragging; null means "use the resting snap".
  const [dragPx, setDragPx] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragRef = useRef<{ startY: number; startH: number } | null>(null);

  // Track viewport height (visualViewport handles mobile browser chrome).
  // Only subscribes to external changes — no state sync inside the effect body.
  useEffect(() => {
    const onResize = () => setVh(readViewportHeight());
    window.visualViewport?.addEventListener("resize", onResize);
    window.addEventListener("resize", onResize);
    return () => {
      window.visualViewport?.removeEventListener("resize", onResize);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  // Sorted snap heights (ascending) for the current viewport.
  const snaps = (snapPoints.length ? snapPoints : (["half"] as SheetSnap[]))
    .map((s) => snapHeight(s, vh))
    .sort((a, b) => a - b);
  const minSnap = snaps[0] ?? 0;
  const maxSnap = snaps[snaps.length - 1] ?? 0;

  const height = dragPx ?? snapHeight(snap, vh);

  const settle = useCallback((h: number) => {
    // Dismiss if dragged well below the smallest snap.
    if (h < minSnap * 0.6) {
      setDragPx(null);
      onClose();
      return;
    }
    // Snap to the nearest allowed height.
    let nearest: SheetSnap = (snapPoints[0] ?? "half");
    let best = Infinity;
    for (const s of (snapPoints.length ? snapPoints : (["half"] as SheetSnap[]))) {
      const d = Math.abs(snapHeight(s, vh) - h);
      if (d < best) { best = d; nearest = s; }
    }
    setSnap(nearest);
    setDragPx(null);
  }, [minSnap, onClose, snapPoints, vh]);

  function onHandleDown(e: React.PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startY: e.clientY, startH: height };
    setDragging(true);
  }
  function onHandleMove(e: React.PointerEvent) {
    if (!dragRef.current) return;
    const dy = e.clientY - dragRef.current.startY;
    const next = Math.max(40, Math.min(maxSnap, dragRef.current.startH - dy));
    setDragPx(next);
  }
  function onHandleUp() {
    if (!dragRef.current) return;
    const finalH = dragPx ?? dragRef.current.startH;
    dragRef.current = null;
    setDragging(false);
    settle(finalH);
  }

  // Lock background scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [open]);

  if (!open) return null;

  return (
    <div className={`fixed inset-0 z-40 lg:hidden ${interactBehind ? "pointer-events-none" : ""}`} aria-modal={!interactBehind} role="dialog">
      {backdrop && (
        <div
          className={`absolute inset-0 bg-cb-primary/25 ${interactBehind ? "pointer-events-none" : ""}`}
          style={{ opacity: Math.min(1, height / Math.max(1, maxSnap)) * (interactBehind ? 0.45 : 0.9) }}
          onClick={interactBehind ? undefined : onClose}
        />
      )}
      <div
        className={`absolute inset-x-0 bottom-0 flex flex-col rounded-t-[20px] bg-cb-surface shadow-[0px_-4px_24px_0px_#301a1f1f] md:inset-x-auto md:left-1/2 md:w-[560px] md:-translate-x-1/2 ${interactBehind ? "pointer-events-auto" : ""}`}
        style={{
          height,
          transition: dragging ? "none" : "height 0.22s cubic-bezier(0.32,0.72,0,1)",
        }}
      >
        {/* Drag handle */}
        <div
          className="shrink-0 flex items-center justify-center pt-2 pb-1 cursor-grab touch-none"
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
        >
          <div className="h-1 w-9 rounded-full bg-cb-border-default" />
        </div>

        {/* Header */}
        {header ?? (title ? (
          <div className="shrink-0 flex items-center justify-between px-5 pb-2">
            <h2 className="text-[15px] font-semibold text-cb-primary">{title}</h2>
            <button
              onClick={onClose}
              aria-label="Close"
              className="flex items-center justify-center size-8 -mr-1 rounded-lg text-cb-secondary hover:bg-cb-page transition-colors"
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} className="size-5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
        ) : null)}

        {/* Scrollable content */}
        <div className={`flex-1 overflow-y-auto overscroll-contain px-5 ${contentClassName ?? ""}`}>
          {children}
        </div>

        {/* Sticky footer (above the safe area) */}
        {footer && (
          <div className={`shrink-0 px-5 pt-2.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] bg-cb-surface ${footerBorder ? "border-t border-cb-border-default/60" : ""}`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
