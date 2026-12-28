"use client";

import Link from "next/link";

const STEPS = [
  {
    number: 1,
    title: "Choose a design",
    description: "Start with a pattern you love.",
  },
  {
    number: 2,
    title: "Customise",
    description: "Pick a mood, then change any colour with real wool yarn.",
  },
  {
    number: 3,
    title: "Pick a size",
    description: "Standard sizes with prices, or your own custom size.",
  },
  {
    number: 4,
    title: "Save and checkout",
    description: "Save favourites, then check out — 40 days to hand-knot after you approve the colour.",
  },
];

const YARN_COLORS = [
  ["#9f8871", "#a86f36", "#b27677", "#b27677", "#b27677"],
  ["#566c4b", "#a3a684", "#68768c", "#68768c", "#68768c"],
];

export default function LandingHero() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[calc(100vh-117px)] bg-cb-page px-6 py-10">
      {/* Main card */}
      <div className="bg-cb-surface border border-cb-border-default rounded-xl w-full max-w-[1182px] grid grid-cols-1 lg:grid-cols-[minmax(0,490px)_minmax(0,564px)] gap-x-10 gap-y-6 px-11 pt-[69px] pb-[95px]">
        {/* ── Left column ── */}
        <div className="flex flex-col pt-1">
          {/* Eyebrow */}
          <div className="flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-cb-accent-dot" />
            <span className="text-xs font-semibold uppercase tracking-[1.92px] text-cb-secondary">
              Made to order
            </span>
          </div>

          {/* Heading */}
          <h1 className="mt-2.5 text-[clamp(36px,5vw,51px)] font-semibold leading-[1.02] tracking-[-0.048em] text-cb-primary">
            Design your own{"\u00A0"}
            <br className="hidden sm:block" />
            hand-knotted rug
          </h1>

          {/* Subheading */}
          <p className="mt-3 text-base leading-6 text-cb-secondary max-w-[410px]">
            Pick a pattern, customise colours with{" "}
            <strong className="font-semibold text-cb-primary">
              real wool yarn
            </strong>
            , and choose a size that fits your space.
          </p>
        </div>

        {/* ── Right column: Design Preview ── */}
        <div className="bg-cb-border-default rounded-lg p-3 row-span-2 flex flex-col">
          {/* Label */}
          <div className="flex items-center justify-between px-5 py-4">
            <span className="text-xs font-semibold uppercase tracking-[1.92px] text-cb-secondary">
              Design preview
            </span>
          </div>

          {/* Rug fan */}
          <div className="relative flex-1 min-h-[280px] border border-cb-border-subtle rounded-md overflow-hidden flex items-center justify-center">
            <div className="relative w-[320px] h-[200px] mx-auto">
              {/* Left rug (tilted -10°) */}
              <img
                src="/landing/rug-fan-left.png"
                alt="Rug design variant"
                className="absolute left-0 top-1 w-[120px] h-[184px] object-cover shadow-rug -rotate-[10deg] origin-bottom-center"
              />
              {/* Right rug (tilted +10°) */}
              <img
                src="/landing/rug-fan-right.png"
                alt="Rug design variant"
                className="absolute right-0 top-1 w-[120px] h-[184px] object-cover shadow-rug rotate-[10deg] origin-bottom-center"
              />
              {/* Center rug (on top) */}
              <img
                src="/landing/rug-fan-center.png"
                alt="Rug design — selected"
                className="absolute left-1/2 -translate-x-1/2 top-0 w-[120px] h-[184px] object-cover shadow-rug-ring z-10"
              />
            </div>

            {/* Free Customisation badge */}
            <div className="absolute bottom-4 right-4 bg-cb-action text-white flex items-center gap-2 px-2.5 py-1.5 rounded-md shadow-card text-xs font-medium">
              <img
                src="/icons/check.svg"
                alt=""
                className="w-4 h-4"
              />
              Free Customisation
            </div>
          </div>

          {/* Feature tiles */}
          <div className="grid grid-cols-3 gap-2.5 mt-3">
            {/* Wool swatches tile */}
            <div className="bg-cb-page rounded-md px-2 py-2.5 flex flex-col items-center gap-2">
              <div className="bg-cb-surface rounded-md shadow-tile p-1.5 w-full max-w-[155px]">
                <div className="grid grid-cols-5 gap-1">
                  {YARN_COLORS.flat().map((color, i) => (
                    <div
                      key={i}
                      className={`h-5 rounded-[3px] border ${
                        i === 5
                          ? "border-cb-border-strong"
                          : "border-cb-border-default"
                      }`}
                      style={{ backgroundColor: color }}
                    >
                      {i === 5 && (
                        <img
                          src="/icons/check.svg"
                          alt=""
                          className="w-4 h-4 mx-auto mt-0.5"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
              <span className="text-xs font-semibold text-cb-primary text-center">
                Real Wool swatches
              </span>
            </div>

            {/* Size tile */}
            <div className="bg-cb-page rounded-md px-2 py-2.5 flex flex-col items-center gap-2">
              <div className="flex items-center justify-center gap-2 h-[62px]">
                <div className="w-12 h-[61px] border border-dashed border-cb-secondary relative">
                  <div className="absolute right-0 bottom-0 w-[35px] h-[47px] border-t border-r border-dashed border-cb-secondary" />
                  <img
                    src="/landing/rug-placeholder-1.png"
                    alt=""
                    className="absolute left-0 bottom-0 w-[23px] h-[35px] object-cover shadow-card"
                  />
                </div>
                <div className="bg-cb-surface shadow-card rounded-md p-1.5 flex flex-col gap-1">
                  <div className="bg-cb-surface-tinted border border-cb-border-strong rounded px-2 py-0.5 text-xs font-semibold text-cb-primary text-center">
                    6 × 9
                  </div>
                  <div className="bg-cb-surface-muted border border-cb-border-default rounded flex items-center justify-center h-[18px]">
                    <img
                      src="/icons/plus-alt.svg"
                      alt="Add custom size"
                      className="w-4 h-4"
                    />
                  </div>
                </div>
              </div>
              <span className="text-xs font-semibold text-cb-primary text-center">
                9 sizes + custom
              </span>
            </div>

            {/* Hand-knotted tile */}
            <div className="bg-cb-page rounded-md px-2 py-2.5 flex flex-col items-center gap-2">
              <div className="relative h-[62px] w-full flex items-end justify-center overflow-hidden">
                {/* Loom beam gradient */}
                <div
                  className="absolute top-[3px] left-0 right-0 h-2.5 rounded-full shadow-card"
                  style={{
                    backgroundImage:
                      "linear-gradient(180deg, #8a6148 0%, #7e5841 25%, #734f3b 50%, #674634 75%, #5c3d2e 100%)",
                  }}
                />
                {/* Warp threads between the beam and the woven strip (Figma 97:3154) */}
                <div
                  aria-hidden
                  className="absolute left-2 right-2 top-[13px] h-[25px]"
                  style={{
                    backgroundImage:
                      "repeating-linear-gradient(90deg, #fbf6ec 0 0.6px, transparent 0.6px 1.82px, #cdbfae 1.82px 2.42px, transparent 2.42px 3.64px)",
                  }}
                />
                {/* Rug preview on loom */}
                <div className="relative w-full h-[26px] mt-9 overflow-hidden shadow-card">
                  <img
                    src="/landing/rug-loom-preview.png"
                    alt="Hand-knotted preview"
                    className="absolute left-0 bottom-0 w-full h-[86px] object-cover"
                  />
                </div>
              </div>
              <span className="text-xs font-semibold text-cb-primary text-center">
                Hand-knotted
              </span>
            </div>
          </div>
        </div>

        {/* ── Left column, row 2: What happens next ── */}
        <div className="flex flex-col">
          {/* Steps card */}
          <div className="bg-cb-page border border-cb-border-default rounded-lg px-4 py-3 flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-cb-primary">
                What happens next
              </h2>
              <span className="text-xs font-semibold uppercase tracking-[1.92px] text-cb-secondary">
                4 steps
              </span>
            </div>

            {/* Step list with vertical line */}
            <div className="relative">
              {/* Connecting line */}
              <div className="absolute left-[13px] top-3 bottom-3 w-px bg-cb-border-default z-0" aria-hidden />

              <div className="relative z-10 flex flex-col gap-3">
                {STEPS.map((step) => (
                  <div
                    key={step.number}
                    className="flex items-start gap-2.5"
                  >
                    <div
                      className={`w-7 h-7 rounded-full border border-cb-border-default flex items-center justify-center shrink-0 text-xs font-semibold ${
                        step.number === 1
                          ? "bg-cb-action text-white"
                          : "bg-cb-surface text-cb-secondary"
                      }`}
                    >
                      {step.number}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-cb-primary leading-[18px]">
                        {step.title}
                      </p>
                      <p className="text-sm text-cb-secondary leading-[17px]">
                        {step.description}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* CTA row */}
          <div className="flex items-center gap-4 pt-4">
            <Link
              href="/designs"
              className="bg-cb-action text-white font-semibold text-sm px-5 h-12 rounded-md flex items-center gap-5 hover:bg-cb-action-hover transition-colors"
            >
              Let&apos;s Begin
              <img
                src="/icons/arrow-right.svg"
                alt=""
                className="w-[18px] h-[18px] invert"
              />
            </Link>
            <button
              type="button"
              onClick={() => {
                // Open Tawk.to chat — always postMessage when embedded
                if (window.parent !== window) {
                  window.parent.postMessage(
                    { type: "loom-studio:open-chat" },
                    "*"
                  );
                } else if ("Tawk_API" in window) {
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  (window as any).Tawk_API?.maximize?.();
                }
              }}
              className="bg-cb-surface-raised border border-cb-border-strong text-cb-primary font-semibold text-sm px-3.5 h-12 rounded-md flex items-center gap-2 hover:bg-cb-surface transition-colors"
            >
              <img
                src="/icons/plus.svg"
                alt=""
                className="w-4 h-4"
              />
              Chat with us
            </button>
          </div>

          {/* Free note */}
          <p className="mt-2 text-sm font-semibold text-cb-primary">
            Free to use. Pay only when you order.
          </p>
        </div>
      </div>
    </div>
  );
}
