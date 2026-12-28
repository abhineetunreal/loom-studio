"use client";

// Chooses which viewer a visitor gets.
//   ?v=1 → the classic viewer     ?v=2 → the new desktop tool
//   no flag → new tool on desktop (≥1024px), classic viewer on narrower
//   screens until the mobile rebuild lands.
// Both subtrees arrive as props; only the chosen one is mounted.

import { useEffect, useState } from "react";
import DesktopLoading from "./workspace/DesktopLoading";

export default function ViewerSwitch({
  forced,
  desktop,
  mobile,
}: {
  forced?: "1" | "2";
  desktop: React.ReactNode;
  mobile: React.ReactNode;
}) {
  const [choice, setChoice] = useState<"desktop" | "mobile" | null>(
    forced === "2" ? "desktop" : forced === "1" ? "mobile" : null
  );

  useEffect(() => {
    if (choice) return;
    const mq = window.matchMedia("(min-width: 1024px)");
    const t = setTimeout(() => setChoice(mq.matches ? "desktop" : "mobile"), 0);
    return () => clearTimeout(t);
  }, [choice]);

  if (!choice) {
    return (
      <>
        <DesktopLoading />
        <div className="h-full w-full flex items-center justify-center text-sm text-cb-secondary lg:hidden">
          Loading your design…
        </div>
      </>
    );
  }
  return <>{choice === "desktop" ? desktop : mobile}</>;
}
