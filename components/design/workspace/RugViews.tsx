"use client";

// 3D view. Works from a snapshot of the live canvas (so texture and all
// recolouring are included) and sits on top of it. RoomView lives in RoomView.tsx.

import { useEffect, useRef, useState } from "react";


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
