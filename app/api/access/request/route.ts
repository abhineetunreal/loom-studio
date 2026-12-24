import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { getSession } from "@/lib/auth";
import { getCurrentTenant } from "@/lib/tenant";
import { sendAccessRequestNotification } from "@/lib/email";
import { sendTelegramMessage, escapeHtml } from "@/lib/telegram";

/**
 * A trial (PENDING) user explicitly asks for full studio access.
 * Flags their TenantUser as requested (so they stand out in the admin list)
 * and emails the brand's notify list. Idempotent — requesting twice does not
 * send a second email.
 */
export async function POST() {
  const session = await getSession();
  if (!session?.user.email) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const tenant = await getCurrentTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const email = session.user.email.toLowerCase();

  const tenantUser = await db.tenantUser.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email } },
    select: { id: true, role: true, name: true, accessRequested: true },
  });

  if (!tenantUser) {
    return NextResponse.json({ error: "No account for this tenant" }, { status: 404 });
  }

  // Already approved (or admin) — nothing to request.
  if (tenantUser.role !== "PENDING") {
    return NextResponse.json({ ok: true, alreadyHasAccess: true });
  }

  // Already requested — stay idempotent, don't re-notify.
  if (tenantUser.accessRequested) {
    return NextResponse.json({ ok: true, alreadyRequested: true });
  }

  await db.tenantUser.update({
    where: { id: tenantUser.id },
    data: { accessRequested: true, accessRequestedAt: new Date() },
  });

  // Build the per-brand recipient list (falls back to adminEmail).
  const recipients = [
    ...(tenant.notifyEmails?.split(",") ?? []),
    tenant.adminEmail,
  ].filter(Boolean);

  const origin = tenant.domain
    ? `https://${tenant.domain}`
    : (process.env.NEXT_PUBLIC_APP_URL ?? "");

  // Fire-and-forget — the request is already recorded; email must not block it.
  sendAccessRequestNotification({
    userName: tenantUser.name ?? "",
    userEmail: email,
    tenantName: tenant.name,
    tenantDisplayName: tenant.displayName ?? tenant.name,
    recipients,
    adminUrl: origin ? `${origin}/admin` : "(admin panel)",
  }).catch((err) => console.error("Failed to send access-request notification:", err));

  // Telegram alert to the brand's admin chat — fire-and-forget, never blocks the request.
  const who = (tenantUser.name?.trim() || email);
  sendTelegramMessage({
    text:
      `\uD83C\uDFA8 <b>Full-access request</b> \u2014 ${escapeHtml(tenant.displayName ?? tenant.name)}\n` +
      `${escapeHtml(who)} (${escapeHtml(email)}) has asked for full access to the design studio.\n` +
      (origin ? `Review in admin: ${origin}/admin` : ``),
    buttons: [[
      { text: "\u2705 Approve", callback_data: `a:${tenantUser.id}` },
      { text: "\u2715 Dismiss", callback_data: `d:${tenantUser.id}` },
    ]],
  }).catch((err) => console.error("Failed to send Telegram access-request alert:", err));

  return NextResponse.json({ ok: true });
}
