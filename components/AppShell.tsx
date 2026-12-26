"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
// Removed next/image — plain <img> avoids /_next/image 400s on Vercel cold starts
import LeftPanel from "@/components/catalog/LeftPanel";
import DesignCatalogue from "@/components/landing/DesignCatalogue";
import AiPromptBar from "@/components/ai/AiPromptBar";
import { AiProvider } from "@/components/ai/AiContext";
import { signOutAction } from "@/app/actions/auth";
import SignInLink from "@/components/SignInLink";
import RequestAccessButton from "@/components/RequestAccessButton";
import { useIsEmbedded } from "@/lib/use-embedded";
import { isLimitedTier, type DesignSummary, type TierInfo } from "@/types";

type UserInfo = {
  email: string;
  name?: string;
  avatarUrl?: string;
};

type TenantBranding = {
  displayName: string;
  logoUrl: string | null;
};

type TenantInfo = {
  id: string;
  name: string;
  slug: string;
  domain: string | null;
  designCount: number;
  userCount: number;
};

type Props = {
  designs: DesignSummary[];
  tierInfo: TierInfo;
  canUpload: boolean;
  user: UserInfo | null;
  tenant: TenantBranding | null;
  previewAsEmail: string | null;
  isPlatformUser: boolean;
  /** Rendered inside a host site iframe — hide our header, defer sign-in to the host. */
  embedded?: boolean;
  children: React.ReactNode;
};


export default function AppShell({ designs, tierInfo, canUpload, user, tenant, previewAsEmail, isPlatformUser, embedded = false, children }: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  // Cookie hint from the server, with client-side iframe detection as fallback
  const isEmbedded = useIsEmbedded(embedded);
  const pathname = usePathname();

  // Full-page screens (no header / left panel):
  //   "/"        → landing hero
  //   "/designs" → Step 1 catalogue, rendered here from the same tier-filtered
  //                design list the left panel uses (no duplicate query)
  const isLandingPage = pathname === "/" || pathname === "";
  const isCataloguePage = pathname === "/designs";
  // The recolour viewer (/designs/[id]) owns the whole screen on mobile via the
  // canvas-first MobileStudio, which carries its own top bar — so AppShell's
  // header is hidden below md there (desktop keeps it).
  const isViewerPage = /^\/designs\/[^/]+$/.test(pathname);

  const showBanner = isLimitedTier(tierInfo.tier);
  const canSave = !isLimitedTier(tierInfo.tier);

  const Wrapper = isPlatformUser ? AiProvider : ({ children: c }: { children: React.ReactNode }) => <>{c}</>;

  if (isLandingPage || isCataloguePage) {
    return (
      <Wrapper>
        <main className="flex-1 overflow-y-auto min-w-0">
          {isCataloguePage ? <DesignCatalogue designs={designs} /> : children}
        </main>
      </Wrapper>
    );
  }

  return (
    <Wrapper>
      {/* Admin "View as user" preview banner */}
      {previewAsEmail && (
        <div className="shrink-0 px-4 py-2 text-xs flex items-center justify-center gap-3 bg-violet-50 text-violet-800 border-b border-violet-200">
          <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 010-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
          <span>
            Previewing as <span className="font-semibold">{previewAsEmail}</span>
          </span>
          <form action="/api/admin/preview-as" method="POST">
            <input type="hidden" name="action" value="exit" />
            <button
              type="submit"
              className="font-medium underline underline-offset-2 hover:text-violet-900 transition-colors"
            >
              Exit preview
            </button>
          </form>
        </div>
      )}

      {/* Demo / pending banner */}
      {showBanner && (
        <div
          className={`shrink-0 px-4 py-2 text-xs flex items-center justify-center gap-2 ${
            tierInfo.pendingApproval
              ? "bg-amber-50 text-amber-800 border-b border-amber-200"
              : "bg-stone-100 text-stone-600 border-b border-stone-200"
          }`}
        >
          {tierInfo.pendingApproval ? (
            <RequestAccessButton requested={tierInfo.accessRequested} />
          ) : (
            <>
              <span>You&apos;re trying the sample set.</span>
              <SignInLink
                embedded={isEmbedded}
                className="font-medium underline underline-offset-2 hover:text-stone-900 transition-colors"
              >
                Create a free account to open the full catalogue →
              </SignInLink>
            </>
          )}
        </div>
      )}

      {isEmbedded ? (
        /* Embedded: host page provides branding + sign-in; keep only the mobile catalogue toggle */
        <div className={`lg:hidden border-b border-stone-200 px-2 py-1.5 items-center shrink-0 bg-white z-10 ${isViewerPage ? "hidden md:flex" : "flex"}`}>
          <button
            className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 transition-colors"
            onClick={() => setMobileOpen(true)}
            aria-label="Open design browser"
          >
            <MenuIcon />
          </button>
          <span className="ml-2 text-xs text-stone-500">Designs</span>
        </div>
      ) : (
      <header className={`border-b border-stone-200 px-4 py-3 items-center gap-3 shrink-0 bg-white z-10 ${isViewerPage ? "hidden md:flex" : "flex"}`}>
        <button
          className="lg:hidden p-1.5 rounded-lg hover:bg-stone-100 text-stone-500 transition-colors"
          onClick={() => setMobileOpen(true)}
          aria-label="Open design browser"
        >
          <MenuIcon />
        </button>
        <span className="flex-1 flex items-center min-w-0">
          {tenant?.logoUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={tenant.logoUrl}
              alt={tenant.displayName}
              className="h-10 w-auto object-contain max-w-[180px]"
            />
          ) : (
            <span className="font-semibold tracking-tight text-lg truncate">
              {tenant?.displayName ?? "Loom Studio"}
            </span>
          )}
          {isPlatformUser && <TenantSwitcher />}
        </span>

        {/* User menu / sign-in link */}
        {user ? (
          <UserMenu user={user} isAdmin={tierInfo.tier === "admin"} />
        ) : (
          <Link
            href="/auth/signin"
            className="text-xs text-stone-500 hover:text-stone-900 transition-colors"
          >
            Sign in
          </Link>
        )}
      </header>
      )}

      {/* AI prompt bar — super admin only */}
      {isPlatformUser && <AiPromptBar />}

      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* The catalogue panel is redundant on the mobile studio (the top-bar
            breadcrumb + Open menu replace it) and, while it briefly sits in the
            layout flow on load, it squeezes the canvas area and makes the rug
            render shrunk. Drop it below md on the viewer route; desktop and all
            other routes are untouched (display:contents = no extra wrapper). */}
        <div className={isViewerPage ? "hidden md:contents" : "contents"}>
          <LeftPanel
            designs={designs}
            canUpload={canUpload}
            isSignedIn={!!user && canSave}
            collapsed={collapsed}
            onToggleCollapse={() => setCollapsed((v) => !v)}
            mobileOpen={mobileOpen}
            onMobileClose={() => setMobileOpen(false)}
            previewAsEmail={previewAsEmail}
          />
        </div>
        <main className="flex-1 overflow-y-auto min-w-0">{children}</main>
      </div>
    </Wrapper>
  );
}

// ─── UserMenu ─────────────────────────────────────────────────────────────────

function UserMenu({ user, isAdmin }: { user: UserInfo; isAdmin: boolean }) {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on outside click
  useEffect(() => {
    function handler(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const initials = (user.name ?? user.email)
    .split(/[\s@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0].toUpperCase())
    .join("");

  return (
    <div ref={menuRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 rounded-lg px-2 py-1 hover:bg-stone-100 transition-colors"
        aria-label="User menu"
        aria-expanded={open}
      >
        {/* Avatar */}
        <span className="w-7 h-7 rounded-full bg-stone-200 flex items-center justify-center overflow-hidden shrink-0">
          {user.avatarUrl ? (
            /* eslint-disable-next-line @next/next/no-img-element */
            <img
              src={user.avatarUrl}
              alt={user.name ?? user.email}
              className="object-cover w-full h-full"
            />
          ) : (
            <span className="text-[10px] font-semibold text-stone-600 select-none">
              {initials}
            </span>
          )}
        </span>
        {/* Email — hidden on small screens */}
        <span className="hidden sm:block text-xs text-stone-600 max-w-[160px] truncate">
          {user.email}
        </span>
        <ChevronDownIcon />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute right-0 top-full mt-1 w-48 rounded-lg border border-stone-200 bg-white shadow-lg z-50 overflow-hidden">
          {/* Email header */}
          <div className="px-3 py-2 border-b border-stone-100">
            <p className="text-xs text-stone-500 truncate">{user.email}</p>
          </div>

          {isAdmin && (
            <Link
              href="/admin"
              onClick={() => setOpen(false)}
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 transition-colors"
            >
              <AdminIcon />
              Admin panel
            </Link>
          )}

          <Link
            href="/auth/set-password"
            onClick={() => setOpen(false)}
            className="flex items-center gap-2 w-full px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 transition-colors"
          >
            <KeyIcon />
            Set password
          </Link>

          <form action={signOutAction}>
            <button
              type="submit"
              className="flex items-center gap-2 w-full px-3 py-2 text-sm text-stone-700 hover:bg-stone-50 transition-colors"
            >
              <SignOutIcon />
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

// ─── TenantSwitcher (PlatformUser only) ──────────────────────────────────────

function TenantSwitcher() {
  const [open, setOpen] = useState(false);
  const [tenants, setTenants] = useState<TenantInfo[]>([]);
  const [loading, setLoading] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handler(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    if (open) document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && tenants.length === 0) {
      setLoading(true);
      fetch("/api/platform/tenants")
        .then((r) => r.json())
        .then((data) => setTenants(data.tenants ?? []))
        .finally(() => setLoading(false));
    }
  }

  function tenantUrl(t: TenantInfo) {
    if (t.domain) return `${window.location.protocol}//${t.domain}`;
    return `${window.location.protocol}//${t.slug}.${window.location.host.split(".").slice(-2).join(".")}`;
  }

  return (
    <div ref={ref} className="relative ml-2">
      <button
        onClick={toggle}
        className="p-1.5 rounded-lg hover:bg-stone-100 text-stone-400 hover:text-stone-600 transition-colors"
        aria-label="Switch tenant"
        aria-expanded={open}
        title="Switch tenant"
      >
        <GridIcon />
      </button>

      {open && (
        <div className="absolute left-0 top-full mt-1 w-72 rounded-lg border border-stone-200 bg-white shadow-lg z-50 overflow-hidden">
          <div className="px-3 py-2 border-b border-stone-100">
            <p className="text-xs font-medium text-stone-500">All tenants</p>
          </div>
          {loading ? (
            <div className="px-3 py-4 text-xs text-stone-400 text-center">Loading…</div>
          ) : tenants.length === 0 ? (
            <div className="px-3 py-4 text-xs text-stone-400 text-center">No tenants found</div>
          ) : (
            <div className="max-h-80 overflow-y-auto">
              {tenants.map((t) => (
                <a
                  key={t.id}
                  href={tenantUrl(t)}
                  onClick={() => setOpen(false)}
                  className="flex items-center gap-3 px-3 py-2.5 hover:bg-stone-50 transition-colors"
                >
                  <span className="w-8 h-8 rounded-lg bg-stone-100 flex items-center justify-center shrink-0 text-xs font-semibold text-stone-500">
                    {t.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-stone-800 truncate">{t.name}</span>
                    <span className="block text-[11px] text-stone-400">
                      {t.domain ?? `${t.slug}`}
                      <span className="mx-1">·</span>
                      {t.designCount} designs
                      <span className="mx-1">·</span>
                      {t.userCount} users
                    </span>
                  </span>
                </a>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Icons ────────────────────────────────────────────────────────────────────

function GridIcon() {
  return (
    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <rect x="3" y="3" width="7" height="7" rx="1" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14" y="3" width="7" height="7" rx="1" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="3" y="14" width="7" height="7" rx="1" strokeLinecap="round" strokeLinejoin="round" />
      <rect x="14" y="14" width="7" height="7" rx="1" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

function ChevronDownIcon() {
  return (
    <svg className="w-3 h-3 text-stone-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
    </svg>
  );
}

function AdminIcon() {
  return (
    <svg className="w-4 h-4 text-stone-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg className="w-4 h-4 text-stone-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 5.25a3 3 0 013 3m3 0a6 6 0 01-7.029 5.912c-.563-.097-1.159.026-1.563.43L10.5 17.25H8.25v2.25H6v2.25H2.25v-2.818c0-.597.237-1.17.659-1.591l6.499-6.499c.404-.404.527-1 .43-1.563A6 6 0 1121.75 8.25z" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg className="w-4 h-4 text-stone-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15M12 9l-3 3m0 0l3 3m-3-3h12.75" />
    </svg>
  );
}
