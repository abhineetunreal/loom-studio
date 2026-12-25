"use client";

// 3D view and In-my-room view. Both work from a snapshot of the live canvas
// (so texture and all recolouring are included) and sit on top of it.

import { useEffect, useRef, useState } from "react";
import * as I from "./icons";

const ROOM_PHOTO_KEY = "cb:roomPhoto"; // written by Step 1 "Match my room"

export function ThreeDView({ snapshot, aspect }: { snapshot: string | null; aspect: number }) {
  const [rotZ, setRotZ] = useState(-18);
  const [tilt, setTilt] = useState(58);
  const drag = useRef<{ x: number; y: number; rz: number; tl: number } | null>(null);

  return (
    <div
      className="absolute inset-0 rounded-xl overflow-hidden select-none cursor-grab active:cursor-grabbing"
      style={{ background: "radial-gradient(ellipse at 50% 35%, #f6f2ee 0%, #e4dcd5 60%, #d6cdc4 100%)" }}
      onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, rz: rotZ, tl: tilt }; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
      onPointerMove={(e) => {
        if (!drag.current) return;
        setRotZ(drag.current.rz + (e.clientX - drag.current.x) * 0.3);
        setTilt(Math.max(20, Math.min(80, drag.current.tl - (e.clientY - drag.current.y) * 0.2)));
      }}
      onPointerUp={() => { drag.current = null; }}
    >
      <div className="absolute inset-0 flex items-center justify-center" style={{ perspective: "1500px" }}>
        <div
          className="relative"
          style={{
            width: aspect >= 1 ? "70%" : `${70 * aspect}%`,
            aspectRatio: `${aspect}`,
            transform: `rotateX(${tilt}deg) rotateZ(${rotZ}deg)`,
            transformStyle: "preserve-3d",
            boxShadow: "0 40px 60px -20px rgba(48,27,31,0.45)",
          }}
        >
          {snapshot ? (
            <img src={snapshot} alt="" className="w-full h-full object-fill rounded-[2px]" draggable={false} />
          ) : (
            <div className="w-full h-full bg-cb-page" />
          )}
          {/* pile edge */}
          <div className="absolute inset-x-0 -bottom-[6px] h-[6px] bg-black/25 rounded-b-[2px]" style={{ transform: "rotateX(-90deg)", transformOrigin: "top" }} />
        </div>
      </div>
      <p className="absolute bottom-3 inset-x-0 text-center text-xs text-cb-secondary pointer-events-none">Drag to turn and tilt</p>
    </div>
  );
}

export function RoomView({ snapshot, aspect }: { snapshot: string | null; aspect: number }) {
  const [photo, setPhoto] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0.5, y: 0.72 }); // centre, as fraction of the stage
  const [scale, setScale] = useState(0.42);
  const [tilt, setTilt] = useState(55);
  const [rot, setRot] = useState(0);
  const stageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const t = setTimeout(() => { try { setPhoto(localStorage.getItem(ROOM_PHOTO_KEY)); } catch { /* ignore */ } }, 0);
    return () => clearTimeout(t);
  }, []);

  const choose = async (f: File | undefined) => {
    if (!f || !f.type.startsWith("image/")) return;
    const url = URL.createObjectURL(f);
    try {
      const img = await new Promise<HTMLImageElement>((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("decode")); im.src = url; });
      const s = Math.min(1, 1400 / Math.max(img.width, img.height));
      const c = document.createElement("canvas"); c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL("image/jpeg", 0.85);
      setPhoto(data);
      try { localStorage.setItem(ROOM_PHOTO_KEY, data); } catch { /* quota */ }
    } catch { /* ignore */ } finally { URL.revokeObjectURL(url); }
  };

  if (!photo) {
    return (
      <div className="absolute inset-0 rounded-xl bg-cb-surface border border-cb-border-default flex flex-col items-center justify-center gap-3 text-center px-10">
        <p className="text-base font-semibold text-cb-primary">See this rug in your room</p>
        <p className="text-[13px] text-cb-secondary max-w-md">Add a photo of your room. The rug is placed on it so you can drag it into position and set its size and angle. The photo stays on your device.</p>
        <button onClick={() => fileRef.current?.click()} className="h-10 px-4 rounded-lg bg-cb-action text-white text-[13px] font-semibold flex items-center gap-2 hover:bg-cb-action-hover">
          <I.ImageUp /> Add room photo
        </button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
    );
  }

  return (
    <div className="absolute inset-0 rounded-xl overflow-hidden bg-cb-page">
      <div
        ref={stageRef}
        className="absolute inset-0 select-none"
        style={{ backgroundImage: `url(${photo})`, backgroundSize: "cover", backgroundPosition: "center" }}
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const st = stageRef.current; if (!drag.current || !st) return;
          const r = st.getBoundingClientRect();
          setPos({ x: Math.max(0.05, Math.min(0.95, drag.current.px + (e.clientX - drag.current.x) / r.width)), y: Math.max(0.05, Math.min(0.98, drag.current.py + (e.clientY - drag.current.y) / r.height)) });
        }}
        onPointerUp={() => { drag.current = null; }}
      >
        <div className="absolute" style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, transform: "translate(-50%, -50%)", perspective: "1200px" }}>
          <div
            className="cursor-grab active:cursor-grabbing"
            style={{
              width: `${scale * 900}px`,
              aspectRatio: `${aspect}`,
              transform: `rotateX(${tilt}deg) rotateZ(${rot}deg)`,
              boxShadow: "0 30px 40px -20px rgba(0,0,0,0.5)",
            }}
          >
            {snapshot ? <img src={snapshot} alt="" className="w-full h-full object-fill" draggable={false} /> : <div className="w-full h-full bg-cb-page" />}
          </div>
        </div>
      </div>

      {/* controls */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 bg-white/95 shadow-card rounded-xl px-4 py-2.5 flex items-center gap-4 text-xs text-cb-primary">
        <label className="flex items-center gap-2">Size<input type="range" min={0.15} max={0.9} step={0.01} value={scale} onChange={(e) => setScale(+e.target.value)} /></label>
        <label className="flex items-center gap-2">Angle<input type="range" min={0} max={75} step={1} value={tilt} onChange={(e) => setTilt(+e.target.value)} /></label>
        <label className="flex items-center gap-2">Turn<input type="range" min={-45} max={45} step={1} value={rot} onChange={(e) => setRot(+e.target.value)} /></label>
        <button onClick={() => fileRef.current?.click()} className="font-semibold hover:underline">Change photo</button>
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => choose(e.target.files?.[0])} />
      </div>
    </div>
  );
}
