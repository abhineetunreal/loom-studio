"use client";

// "All colours" modal (Figma 45:2987): hex input, library dropdown,
// "Closest to <colour>" row, full yarn-library grid with codes.

import { useEffect, useMemo, useState } from "react";
import type { YarnOption } from "@/types";
import { hexToLab, deltaE } from "@/lib/color-match";
import * as I from "./icons";

export default function PaletteModal({
  targetName,
  targetHex,
  currentYarnId,
  yarns,
  defaultLibrary,
  onPick,
  onClose,
}: {
  targetName: string;
  targetHex: string;
  currentYarnId: string | null;
  yarns: YarnOption[];
  defaultLibrary: string;
  onPick: (y: YarnOption) => void;
  onClose: () => void;
}) {
  const libraries = useMemo(() => Array.from(new Set(yarns.map((y) => y.library ?? "Default"))).sort(), [yarns]);
  const [library, setLibrary] = useState<string>(libraries.includes(defaultLibrary) ? defaultLibrary : (libraries[0] ?? ""));
  const [hex, setHex] = useState(targetHex);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const libYarns = useMemo(() => yarns.filter((y) => (y.library ?? "Default") === library), [yarns, library]);
  const validHex = /^#[0-9a-f]{6}$/i.test(hex) ? hex : targetHex;
  const closest = useMemo(() => {
    const t = hexToLab(validHex);
    return [...libYarns].map((y) => ({ y, d: deltaE(t, hexToLab(y.hex)) })).sort((a, b) => a.d - b.d).slice(0, 6).map((x) => x.y);
  }, [libYarns, validHex]);

  const Swatch = ({ y }: { y: YarnOption }) => {
    const on = y.id === currentYarnId;
    return (
      <button onClick={() => onPick(y)} title={`${y.name} · ${y.code}`} className="flex flex-col items-center gap-1 min-w-0">
        <span className={`relative w-12 h-9 rounded-md border ${on ? "border-[1.5px] border-cb-primary" : "border-black/10"}`} style={{ backgroundColor: y.hex }}>
          {on && <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow"><I.Check /></span>}
        </span>
        <span className={`text-[10px] truncate w-full text-center ${on ? "font-semibold text-cb-primary" : "text-cb-secondary"}`}>{y.code.split(":").pop()}</span>
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-50" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        className="absolute right-[456px] top-[230px] w-[408px] max-h-[calc(100vh-260px)] bg-cb-surface rounded-2xl shadow-pop border border-cb-border-default p-4 flex flex-col gap-3 overflow-hidden"
      >
        <div className="flex items-center justify-between">
          <p className="text-base font-semibold text-cb-primary">All colours</p>
          <button onClick={onClose} aria-label="Close" className="text-cb-secondary hover:text-cb-primary text-lg leading-none">×</button>
        </div>
        <div className="flex gap-2">
          <input
            value={hex}
            onChange={(e) => setHex(e.target.value.trim())}
            spellCheck={false}
            className="flex-1 min-w-0 h-9 rounded-lg border border-cb-border-default px-3 text-[13px] font-mono text-cb-primary focus:outline-none focus:border-cb-primary"
          />
          <div className="relative w-[120px]">
            <select value={library} onChange={(e) => setLibrary(e.target.value)}
              className="appearance-none w-full h-9 bg-white border border-cb-border-default rounded-lg pl-3 pr-7 text-[13px] text-cb-primary focus:outline-none">
              {libraries.map((l) => <option key={l} value={l}>{l}</option>)}
            </select>
            <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-cb-primary"><I.ChevronDown width={14} height={14} /></span>
          </div>
        </div>

        <p className="text-[13px] font-semibold text-cb-primary">Closest to {targetName}</p>
        <div className="grid grid-cols-6 gap-2">{closest.map((y) => <Swatch key={y.id} y={y} />)}</div>

        <p className="text-[13px] font-semibold text-cb-primary">Yarn library <span className="text-cb-secondary font-normal">· {libYarns.length}</span></p>
        <div className="grid grid-cols-6 gap-2 overflow-y-auto pr-1 -mr-1">{libYarns.map((y) => <Swatch key={y.id} y={y} />)}</div>
      </div>
    </div>
  );
}
