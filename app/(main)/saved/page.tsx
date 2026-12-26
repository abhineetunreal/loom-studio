import { redirect } from "next/navigation";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getCurrentTenant } from "@/lib/tenant";

/**
 * /saved — deep link used by the host site's account menu ("Saved designs").
 * The Saved tab lives in the design-page left panel, so send the customer to
 * the design of their most recent saved colorway (or the first design they
 * can open) with that tab preselected. The left panel reads ?tab=favorites.
 */
export const dynamic = "force-dynamic";

export default async function SavedRedirectPage() {
  const [session, tenant] = await Promise.all([getSession(), getCurrentTenant()]);

  let designId: string | null = null;

  if (session?.user && tenant) {
    const tu = await db.tenantUser.findFirst({
      where: { tenantId: tenant.id, OR: [{ authUserId: session.user.id }, { email: session.user.email ?? "" }] },
      select: { id: true },
    });
    if (tu) {
      const last = await db.savedColorway.findFirst({
        where: { userId: tu.id, tenantId: tenant.id },
        orderBy: { updatedAt: "desc" },
        select: { designId: true },
      });
      designId = last?.designId ?? null;
    }
  }

  if (!designId) {
    const first = await db.design.findFirst({
      where: { isActive: true, ...(tenant ? { OR: [{ tenantId: tenant.id }, { tenantId: null }] } : {}) },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    designId = first?.id ?? null;
  }

  redirect(designId ? `/designs/${designId}?tab=favorites` : "/designs");
}
