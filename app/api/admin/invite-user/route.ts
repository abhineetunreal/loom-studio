import { NextRequest, NextResponse } from "next/server";
import { headers } from "next/headers";
import { db } from "@/lib/db";
import { getDefaultTierInfo } from "@/lib/tier";
import { getCurrentTenant } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase";
import { sendInviteEmail } from "@/lib/email";
import { revalidatePath } from "next/cache";

export async function POST(request: NextRequest) {
  const { tier } = await getDefaultTierInfo();
  if (tier !== "admin") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  const tenant = await getCurrentTenant();
  if (!tenant) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  const body = await request.json();
  const email: string = (body.email ?? "").trim().toLowerCase();
  const name: string | null = body.name?.trim() || null;

  if (!email) {
    return NextResponse.json({ error: "Email is required" }, { status: 400 });
  }

  const existing = await db.tenantUser.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email } },
    select: { role: true },
  });

  if (existing) {
    return NextResponse.json({ exists: true, role: existing.role }, { status: 409 });
  }

  // ── Create Supabase Auth user (idempotent — may already exist) ──────────

  const supabaseAdmin = createAdminClient();
  let authUserId: string | null = null;

  // Try to create the auth user; if they already exist that's fine
  const { data: createData, error: createError } =
    await supabaseAdmin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: name ?? undefined, invited_by: "admin" },
    });

  if (!createError) {
    authUserId = createData.user?.id ?? null;
  }
  // If user already exists, authUserId stays null here — it'll be set
  // when they actually sign in via the callback flow

  // ── Create TenantUser as APPROVED ───────────────────────────────────────

  await db.tenantUser.create({
    data: {
      tenantId: tenant.id,
      email,
      name,
      role: "APPROVED",
      canUpload: false,
      authUserId,
      provider: "invite",
    },
  });

  // ── Generate magic link and send invite email ───────────────────────────

  let emailSent = false;
  let emailError: string | null = null;

  try {
    const { data: linkData, error: linkError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email,
      });

    if (linkError) {
      console.error("generateLink failed:", linkError.message);
      emailError = `Magic link generation failed: ${linkError.message}`;
    } else if (!linkData?.properties?.hashed_token) {
      console.error("generateLink returned no hashed_token:", linkData);
      emailError = "Magic link generation returned no token";
    } else {
      // Build sign-in URL using the tenant's domain
      const h = await headers();
      const host = h.get("x-tenant-host") ?? h.get("host") ?? "";
      const proto =
        host.startsWith("localhost") || host.startsWith("127.")
          ? "http"
          : "https";

      const callbackUrl = new URL("/auth/sso-callback", `${proto}://${host}`);
      callbackUrl.searchParams.set(
        "token_hash",
        linkData.properties.hashed_token
      );
      callbackUrl.searchParams.set("type", "email");
      callbackUrl.searchParams.set("next", "/");

      const signInUrl = callbackUrl.toString();
      console.log("Invite email sign-in URL generated:", signInUrl.substring(0, 80) + "...");
      console.log("Tenant websiteUrl:", tenant.websiteUrl ?? "(not set)");

      await sendInviteEmail({
        to: email,
        userName: name,
        tenantDisplayName: tenant.displayName ?? tenant.name,
        signInUrl,
        logoUrl: tenant.logoUrl,
        websiteUrl: tenant.websiteUrl,
      });
      emailSent = true;
    }
  } catch (err) {
    // Don't fail the invite if email sending fails —
    // the TenantUser is already APPROVED, they can still sign in manually
    const msg = err instanceof Error ? err.message : String(err);
    console.error("Failed to send invite email:", msg);
    emailError = msg;
  }

  revalidatePath("/admin");
  return NextResponse.json({ ok: true, emailSent, emailError });
}
