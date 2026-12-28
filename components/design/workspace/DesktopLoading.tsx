// Skeleton shown while /designs/[id] loads on desktop (≥1024px). Covers the
// app shell exactly like DesktopWorkspace does (fixed, z-40), so the classic
// left panel / header never flash between Step 1 and the tool.
// Below 1024px the classic viewer's own skeleton is used instead.

export default function DesktopLoading() {
  return (
    <div className="hidden lg:flex fixed inset-0 z-40 bg-cb-page flex-col overflow-hidden font-sans text-cb-primary" aria-busy="true" aria-label="Loading design…">
      {/* Stepper */}
      <div className="shrink-0 h-16 [@media(max-height:859px)]:h-12 bg-cb-surface border-b border-cb-border-default flex items-center gap-4 px-12 min-[1440px]:px-[120px]">
        <Step n="✓" label="Choose a design" done />
        <span className="flex-1 h-px min-w-2 bg-cb-primary" />
        <Step n="2" label="Customise" current />
        <span className="flex-1 h-px min-w-2 bg-cb-border-default" />
        <Step n="3" label="Pick a size" />
        <span className="flex-1 h-px min-w-2 bg-cb-border-default" />
        <Step n="4" label="Save and checkout" />
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* Canvas column */}
        <div className="flex-1 min-w-0 flex flex-col p-4 min-[1024px]:p-6 [@media(max-height:859px)]:p-4 gap-4 [@media(max-height:859px)]:gap-3">
          <div className="relative flex items-center h-10 shrink-0">
            <div className="h-3.5 w-40 rounded bg-cb-border-default/60 animate-pulse" />
            <div className="absolute left-1/2 -translate-x-1/2 h-10 w-[320px] rounded-full bg-white shadow-card animate-pulse" />
            <div className="ml-auto h-10 w-[210px] rounded-full bg-white shadow-card animate-pulse" />
          </div>
          <div className="flex-1 min-h-0 flex items-center justify-center">
            <div className="relative h-full aspect-[3/4] max-w-full rounded-sm bg-cb-surface-selected/70 flex items-center justify-center">
              <Spinner />
            </div>
          </div>
          <div className="shrink-0 self-center h-12 w-[380px] rounded-lg bg-white shadow-card animate-pulse" />
        </div>

        {/* Side panel */}
        <div className="w-[360px] min-[1280px]:w-[400px] min-[1440px]:w-[440px] shrink-0 bg-cb-surface border-l border-cb-border-default flex flex-col">
          <div className="px-8 pt-7 flex flex-col gap-5">
            <div className="h-3 w-24 rounded bg-cb-border-default/60 animate-pulse" />
            <div className="h-7 w-44 rounded bg-cb-border-default/60 animate-pulse" />
            <div className="h-10 rounded-lg bg-cb-surface-selected/70 animate-pulse" />
            <div className="flex flex-col gap-3">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-[52px] rounded-xl bg-white border border-cb-border-default animate-pulse" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Step({ n, label, done, current }: { n: string; label: string; done?: boolean; current?: boolean }) {
  return (
    <div className="flex items-center gap-2.5 shrink-0">
      <div className={`size-7 rounded-full flex items-center justify-center text-[13px] font-semibold ${done || current ? "bg-cb-action text-white" : "border border-cb-border-default text-cb-secondary"}`}>{n}</div>
      <span className={`text-sm ${current ? "font-semibold text-cb-primary" : done ? "font-medium text-cb-primary" : "text-cb-secondary"}`}>{label}</span>
    </div>
  );
}

function Spinner() {
  return (
    <svg className="w-7 h-7 text-cb-secondary animate-spin" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" d="M12 3a9 9 0 109 9" />
    </svg>
  );
}
