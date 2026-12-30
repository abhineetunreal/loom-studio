"use client";

// "Save to a board" popover (Figma 45:1365 / 45:1686) and "Create a board"
// (45:2044). Boards are ColorwayFolders; a save is a SavedColorway — both via
// the existing /api/colorways endpoints, so saves show up where they do today.

import { useEffect, useRef, useState } from "react";
import * as I from "./icons";

type Board = { id: string; name: string; isPrivate: boolean; _count?: { colorways: number } };

export type SavePayload = { folderId: string | null; name: string };

export default function SaveToBoard({
  designName,
  preview,
  onSave,
  onClose,
}: {
  designName: string;
  preview: string | null;
  /** Performs the save; resolves on success, throws with a message on failure. */
  onSave: (p: SavePayload) => Promise<void>;
  onClose: () => void;
}) {
  const [boards, setBoards] = useState<Board[] | null>(null);
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"list" | "create">("list");
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null); // folderId being saved to
  const [error, setError] = useState<string | null>(null);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPrivate, setNewPrivate] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/colorways/folders")
      .then(async (r) => {
        if (r.status === 401) { if (!cancelled) setNeedsSignIn(true); return; }
        const d = (await r.json()) as { folders?: Board[] };
        if (!cancelled) setBoards(d.folders ?? []);
      })
      .catch(() => { if (!cancelled) setBoards([]); });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose(); };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); window.removeEventListener("keydown", onKey); };
  }, [onClose]);

  const save = async (folderId: string | null) => {
    setBusy(folderId ?? "none"); setError(null);
    try {
      await onSave({ folderId, name: designName });
      onClose();
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Couldn't save.";
      if (/sign in|401|unauthori/i.test(msg)) setNeedsSignIn(true); else setError(msg);
    } finally { setBusy(null); }
  };

  const createAndSave = async () => {
    const name = newName.trim();
    if (!name) return;
    setBusy("create"); setError(null);
    try {
      const r = await fetch("/api/colorways/folders", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, isPrivate: newPrivate }),
      });
      if (r.status === 401) { setNeedsSignIn(true); return; }
      const d = (await r.json()) as { folder?: Board; error?: string };
      if (!r.ok || !d.folder) throw new Error(d.error ?? "Couldn't create the board.");
      await onSave({ folderId: d.folder.id, name: designName });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create the board.");
    } finally { setBusy(null); }
  };

  const filtered = (boards ?? []).filter((b) => b.name.toLowerCase().includes(query.toLowerCase()));

  return (
    <div ref={ref} className="absolute right-0 top-[52px] z-50 w-[336px] bg-cb-surface rounded-2xl shadow-pop border border-cb-border-default p-4 flex flex-col gap-3">
      {needsSignIn ? (
        <>
          <div className="flex items-start justify-between">
            <p className="text-base font-semibold text-cb-primary">Save to a board</p>
            <button onClick={onClose} aria-label="Close" className="text-cb-secondary hover:text-cb-primary">×</button>
          </div>
          <p className="text-[13px] text-cb-secondary">Sign in to keep your colourways on boards and come back to them later.</p>
          <a href="/auth/signin" className="h-9 rounded-lg bg-cb-action text-white text-[13px] font-semibold flex items-center justify-center hover:bg-cb-action-hover">Sign in</a>
        </>
      ) : view === "list" ? (
        <>
          <div className="flex items-start justify-between">
            <p className="text-base font-semibold text-cb-primary">Save to a board</p>
            <button onClick={onClose} aria-label="Close" className="text-cb-secondary hover:text-cb-primary">×</button>
          </div>
          <div className="h-9 rounded-lg border border-cb-border-default bg-white flex items-center gap-2 px-3">
            <span className="text-cb-secondary text-sm">⌕</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your boards"
              className="flex-1 text-[13px] text-cb-primary placeholder:text-cb-secondary bg-transparent focus:outline-none" />
          </div>
          <div className="flex flex-col gap-0.5 max-h-56 overflow-y-auto -mx-1">
            {boards === null && <p className="text-[13px] text-cb-secondary px-1 py-2">Loading boards…</p>}
            {boards !== null && filtered.length === 0 && (
              <p className="text-[13px] text-cb-secondary px-1 py-2">{query ? "No boards match." : "No boards yet — create your first one below."}</p>
            )}
            {filtered.map((b) => {
              const sel = selected === b.id;
              return (
                <div key={b.id} onClick={() => setSelected(b.id)}
                  className={`group flex items-center gap-2.5 h-14 px-1.5 rounded-[10px] cursor-pointer ${sel ? "bg-cb-page" : "hover:bg-cb-page"}`}>
                  <span className="size-11 rounded-lg bg-cb-page border border-cb-border-default flex items-center justify-center text-cb-secondary text-xs shrink-0 overflow-hidden">
                    {b.isPrivate ? <I.Lock width={14} height={14} /> : <I.LayoutGrid width={14} height={14} />}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-[14px] leading-5 font-semibold text-cb-primary truncate">{b.name}</span>
                    <span className="block text-xs text-cb-secondary">{b._count?.colorways ?? 0} designs</span>
                  </span>
                  {sel && (
                    <button onClick={(e) => { e.stopPropagation(); save(b.id); }} disabled={busy !== null}
                      className="h-8 px-3.5 rounded-md bg-cb-action text-white text-[13px] font-semibold hover:bg-cb-action-hover disabled:opacity-60">
                      {busy === b.id ? "Saving…" : "Save"}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
          <div className="h-px bg-cb-border-default" />
          <button onClick={() => setView("create")} className="flex items-center gap-2.5 h-14 px-1.5 rounded-[10px] hover:bg-cb-page text-left">
            <span className="size-11 rounded-lg bg-cb-page border border-cb-border-default flex items-center justify-center text-cb-primary"><I.Plus /></span>
            <span className="text-[14px] leading-5 font-semibold text-cb-primary">Create new board</span>
          </button>
          <button onClick={() => save(null)} disabled={busy !== null} className="text-xs text-cb-secondary hover:text-cb-primary text-left">
            {busy === "none" ? "Saving…" : "Save without a board"}
          </button>
          {error && <p className="text-xs text-red-700">{error}</p>}
        </>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <button onClick={() => setView("list")} aria-label="Back" className="text-cb-primary"><I.ChevronLeft /></button>
            <p className="flex-1 text-base font-semibold text-cb-primary">Create a board</p>
            <button onClick={onClose} aria-label="Close" className="text-cb-secondary hover:text-cb-primary">×</button>
          </div>
          <div className="h-28 rounded-lg bg-cb-page flex items-center justify-center overflow-hidden">
            {preview ? <img src={preview} alt="" className="h-24 object-contain shadow-design-card" /> : <span className="text-xs text-cb-secondary">Preview</span>}
          </div>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-cb-primary">Board name</span>
            <input autoFocus value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Guest bedroom" maxLength={60}
              onKeyDown={(e) => e.key === "Enter" && createAndSave()}
              className="h-10 rounded-lg border-[1.5px] border-cb-primary bg-white px-3 text-[13px] text-cb-primary focus:outline-none" />
          </label>
          <div className="flex items-center gap-3">
            <span className="flex-1">
              <span className="block text-xs font-medium text-cb-primary">Keep this board private</span>
              <span className="block text-[11px] text-cb-secondary">Only you can see it</span>
            </span>
            <button role="switch" aria-checked={newPrivate} onClick={() => setNewPrivate((v) => !v)}
              className={`w-10 h-6 rounded-full p-0.5 transition-colors ${newPrivate ? "bg-cb-action" : "bg-cb-border-default"}`}>
              <span className={`block size-5 rounded-full bg-white transition-transform ${newPrivate ? "translate-x-4" : ""}`} />
            </button>
          </div>
          {error && <p className="text-xs text-red-700">{error}</p>}
          <div className="flex gap-2 pt-1">
            <button onClick={() => setView("list")} className="flex-1 h-9 rounded-md border border-cb-primary bg-white text-[13px] font-semibold text-cb-primary">Cancel</button>
            <button onClick={createAndSave} disabled={!newName.trim() || busy !== null}
              className="flex-1 h-9 rounded-md bg-cb-action text-white text-[13px] font-semibold hover:bg-cb-action-hover disabled:opacity-50">
              {busy === "create" ? "Saving…" : "Create and save"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
