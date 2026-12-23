// Designs index — shown in the center when no specific design is selected.
// The design browser is in the left panel (populated by layout.tsx).
// User arrives here from the landing hero's "Let's Begin" button.

export default function DesignsIndexPage() {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-[60vh] text-center px-6">
      <div className="max-w-xs">
        <div className="w-14 h-14 rounded-2xl bg-cb-page flex items-center justify-center mx-auto mb-5">
          <svg
            className="w-7 h-7 text-cb-secondary"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.5}
          >
            <rect x="3" y="3" width="18" height="18" rx="2" strokeLinecap="round" strokeLinejoin="round" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 9h18M3 15h18M9 3v18M15 3v18" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-cb-primary mb-2">
          Choose a design
        </h1>
        <p className="text-sm text-cb-secondary leading-relaxed">
          Select a design from the panel on the left to start customising
          colours and sizes.
        </p>
      </div>
    </div>
  );
}
