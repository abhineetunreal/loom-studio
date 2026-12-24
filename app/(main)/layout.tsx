// Main app layout — wraps all authenticated routes in AppShell.
// Routes: /, /designs/*, /admin/*, /auth/*, /customize/*

import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { getDefaultTierInfo } from "@/lib/tier";
import { getCurrentTenant } from "@/lib/tenant";
import { getPrivateCollectionAccess } from "@/lib/collections";
import { getUser } from "@/lib/auth";
import AppShell from "@/components/AppShell";
import { resolveDesignImageUrls } from "@/lib/design-urls";
import { EMBED_COOKIE } from "@/lib/embed";
import type { DesignSummary } from "@/types";

export default async function MainLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const [tierInfo, user, tenant] = await Promise.all([
    getDefaultTierInfo(),
    getUser(),
    getCurrentTenant(),
  ]);

  const isDemo = tierInfo.tier === "demo";
  const isAdmin = tierInfo.tier === "admin";

  // Check if user is a PlatformUser (cross-tenant admin)
  let isPlatformUser = false;
  if (user?.email) {
    const pu = await db.platformUser.findUnique({
      where: { email: user.email },
      select: { id: true },
    });
    isPlatformUser = !!pu;
  }

  // canUpload — only relevant for authenticated, non-demo users
  let canUpload = false;
  if (tenant && user) {
    const tenantUser = await db.tenantUser.findFirst({
      where: { tenantId: tenant.id, authUserId: user.id },
      select: { canUpload: true },
    });
    canUpload = tenantUser?.canUpload ?? false;
  }

  // Admin "View as user" preview: read the cookie set from the admin panel.
  // Only admins can use this — verified by checking tier.
  const cookieStore = await cookies();
  // Embed mode: set by /api/auth/sso when the studio is loaded inside a host
  // site's iframe. The host owns sign-in, so we hide our own chrome.
  const embedded = cookieStore.get(EMBED_COOKIE)?.value === "1";
  const previewAsEmail =
    isAdmin && cookieStore.get("previewAsUser")?.value
      ? cookieStore.get("previewAsUser")!.value
      : undefined;

  // Private collection visibility: OWNER/ADMIN see all; regular users see
  // public collections + private ones where they have a CollectionAccess row.
  let privateAccess = { filterPrivate: false, accessiblePrivateIds: [] as string[] };
  if (tenant) {
    privateAccess = await getPrivateCollectionAccess(tenant.id, previewAsEmail);
  }

  // Build collection filter for private visibility
  const collectionWhere = privateAccess.filterPrivate
    ? {
        OR: [
          // Designs in public collections
          { collection: { isPrivate: false } },
          // Designs in private collections the user can access
          ...(privateAccess.accessiblePrivateIds.length > 0
            ? [{ collectionId: { in: privateAccess.accessiblePrivateIds } }]
            : []),
          // Uncategorized designs (no collection)
          { collectionId: null },
        ],
      }
    : undefined;

  const designs = tenant
    ? await db.design.findMany({
        where: {
          tenantId: tenant.id,
          isActive: true,
          uploadedById: null,
          ...(isDemo && !previewAsEmail ? { isDemo: true } : {}),
          ...(!previewAsEmail && isAdmin ? {} : { isHidden: false }),
          ...collectionWhere,
        },
        select: {
          id: true,
          name: true,
          slug: true,
          imageUrl: true,
          uploadedById: true,
          width: true,
          height: true,
          palette: true,
          collection: { select: { id: true, name: true, slug: true, isPrivate: true } },
        },
        orderBy: { createdAt: "desc" },
      })
    : [];

  // Resolve signed URLs for user-uploaded designs (system designs use public URLs)
  // and reduce the full palette to its top entries for the catalogue "ways in"
  // (Inspire me / Match my room / Ask Ai). Keeps the page payload small.
  const resolvedDesigns = (await resolveDesignImageUrls(designs)).map((d) => {
    const { palette, ...rest } = d as typeof d & { palette: unknown };
    const entries = Array.isArray(palette)
      ? (palette as { hex?: unknown; percentage?: unknown }[])
          .filter((e) => typeof e.hex === "string" && typeof e.percentage === "number")
          .map((e) => ({ hex: (e.hex as string).toLowerCase(), percentage: e.percentage as number }))
          .sort((a, b) => b.percentage - a.percentage)
          .slice(0, 8)
      : [];
    return { ...rest, paletteTop: entries };
  });

  const userInfo = user
    ? {
        email: user.email ?? "",
        name: (user.user_metadata?.full_name as string | undefined) ?? undefined,
        avatarUrl: (user.user_metadata?.avatar_url as string | undefined) ?? undefined,
      }
    : null;

  const tenantBranding = tenant
    ? {
        displayName: tenant.displayName ?? tenant.name,
        logoUrl: tenant.logoUrl ?? null,
      }
    : null;

  return (
    <AppShell
      designs={resolvedDesigns as unknown as DesignSummary[]}
      tierInfo={tierInfo}
      canUpload={canUpload}
      user={userInfo}
      tenant={tenantBranding}
      previewAsEmail={previewAsEmail ?? null}
      isPlatformUser={isPlatformUser}
      embedded={embedded}
    >
      {children}
    </AppShell>
  );
}
