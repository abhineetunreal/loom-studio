"use client";

// Auto Mode panel (Figma 45:426): Style of change → Colours from → Generate four.
// Results appear as four preview cards; clicking one applies it to the rug.

import { useEffect, useMemo, useRef, useState } from "react";
import type { YarnOption } from "@/types";
import { AUTO_STYLES, generateColorways, type AutoStyle } from "@/lib/workspace-colorways";
import { renderPreview, type SmallPixels } from "./useDesignPixels";
import * as I from "./icons";

type Row = { hex: string; percentage: number };

export default function AutoPanel({
  rows,
  colorMap,
  yarns,
  defaultLibrary,
  locked,
  pixels,
  onApply,
}: {
  rows: Row[];
  colorMap: Record<string, YarnOption | null>;
  yarns: YarnOption[];
  defaultLibrary: string;
  locked: Set<string>;
  pixels: SmallPixels | null;
  onApply: (map: Record<string, YarnOption>) => void;
}) {
  const libraries = useMemo(() => Array.from(new Set(yarns.map((y) => y.library ?? "Default"))).sort(), [yarns]);
  const [style, setStyle] = useState<AutoStyle>("full");
  const resultsRef = useRef<HTMLDivElement>(null);
  const [library, setLibrary] = useState<string>(() => (libraries.includes(defaultLibrary) ? defaultLibrary : (libraries[0] ?? "")));
  const [results, setResults] = useState<{ map: Record<string, YarnOption>; preview: string }[]>([]);
  useEffect(() => { if (results.length) resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }); }, [results]);
  const [applied, setApplied] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const libYarns = useMemo(() => yarns.filter((y) => (y.library ?? "Default") === library), [yarns, library]);

  const generate = () => {
    setBusy(true);
    // Let the button repaint before the synchronous work.
    requestAnimationFrame(() => {
      const maps = generateColorways(style, 4, rows, colorMap, libYarns.length ? libYarns : yarns, locked);
      setResults(maps.map((map) => ({ map, preview: pixels ? renderPreview(pixels, map) : "" })));
      setApplied(null);
      setBusy(false);
    });
  };

  const apply = (i: number) => { onApply(results[i].map); setApplied(i); };

  return (
    <>
      <div className="flex flex-col gap-2.5 shrink-0">
        <p className="text-[13px] font-semibold text-cb-primary">Style of change</p>
        {AUTO_STYLES.map((s) => {
          const on = style === s.id;
          return (
            <button
              key={s.id}
              onClick={() => setStyle(s.id)}
              className={`w-full text-left bg-white rounded-[10px] p-3 flex gap-2.5 items-start border transition-colors ${
                on ? "border-[1.5px] border-cb-primary" : "border-cb-border-default hover:border-cb-secondary"
              }`}
            >
              <span className={`mt-px size-[18px] rounded-full border-[1.5px] shrink-0 flex items-center justify-center ${on ? "border-cb-primary" : "border-cb-border-default"}`}>
                {on && <span className="size-2.5 rounded-full bg-cb-primary" />}
              </span>
              <span className="flex flex-col gap-px">
                <span className="text-[13px] font-semibold text-cb-primary">{s.title}</span>
                <span className="text-xs text-cb-secondary">{s.description}</span>
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-2.5 shrink-0">
        <p className="text-[13px] font-semibold text-cb-primary">Colours from</p>
        <div className="relative w-[216px]">
          <select
            value={library}
            onChange={(e) => setLibrary(e.target.value)}
            className="appearance-none w-full h-10 bg-white border border-cb-border-default rounded-lg pl-3 pr-9 text-[13px] font-medium text-cb-primary focus:outline-none focus:border-cb-primary"
          >
            {libraries.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-cb-primary"><I.ChevronDown /></span>
        </div>
      </div>

      <button
        onClick={generate}
        disabled={busy}
        className="shrink-0 h-12 w-full rounded-lg bg-cb-action text-white text-sm font-semibold flex items-center justify-center gap-2 hover:bg-cb-action-hover disabled:opacity-60"
      >
        <I.Wand /> {busy ? "Generating…" : results.length ? "Generate four more" : "Generate four"}
      </button>

      {results.length > 0 && (
        <div ref={resultsRef} className="shrink-0 flex flex-col gap-2.5">
          <p className="text-[13px] font-semibold text-cb-primary">Pick one to try it on the rug</p>
          <div className="grid grid-cols-2 gap-2.5">
            {results.map((r, i) => (
              <button
                key={i}
                onClick={() => apply(i)}
                className={`bg-white rounded-xl p-2 flex flex-col gap-2 text-left border transition-colors ${
                  applied === i ? "border-[1.5px] border-cb-primary" : "border-cb-border-default hover:border-cb-secondary"
                }`}
              >
                {r.preview ? (
                  <img src={r.preview} alt="" className="w-full rounded-md object-contain bg-cb-page" style={{ aspectRatio: pixels ? `${pixels.width} / ${pixels.height}` : "3 / 4" }} />
                ) : (
                  <span className="w-full aspect-[3/4] rounded-md bg-cb-page" />
                )}
                <span className="flex h-5 rounded overflow-hidden">
                  {rows.slice(0, 6).map((row) => (
                    <span key={row.hex} className="flex-1" style={{ backgroundColor: r.map[row.hex]?.hex ?? row.hex }} />
                  ))}
                </span>
                <span className="text-xs font-semibold text-cb-primary flex items-center gap-1">
                  {applied === i ? <><I.Check width={12} height={12} /> On the rug</> : `Option ${i + 1}`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="h-px bg-cb-border-default shrink-0" />
    </>
  );
}
