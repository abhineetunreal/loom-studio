import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase";
import { createAuthClient } from "@/lib/supabase-server";
import { verifySSOToken } from "@/lib/sso";
import { sendNewPendingUserNotification } from "@/lib/email";
import { EMBED_COOKIE, embedCookieOptions } from "@/lib/embed";

export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const token = searchParams.get("token");
  const tenantSlug = searchParams.get("tenant");
  const rawNext = searchParams.get("next");

  // Only allow relative URLs for `next` to prevent open redirect attacks
  const next = rawNext && rawNext.startsWith("/") ? rawNext : null;

  // Every visit to this endpoint comes from a host-site iframe (WordPress
  // shortcode). Mark the browser as "embedded" so the app hides its own
  // header / sign-in UI and defers login to the host page.
  const go = (path: string) => {
    const res = NextResponse.redirect(new URL(path, origin));
    res.cookies.set(EMBED_COOKIE, "1", embedCookieOptions);
    return res;
  };

  // ── Session check: skip SSO flow if already logged in ─────────────────────
  const supabase = await createAuthClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (user) {
    return go(next ?? "/");
  }

  // Logged-out host visitor: no token. Show the demo catalogue in embed mode
  // (the host page's own sign-in button is the way in).
  if (!token || !tenantSlug) {
    return go(next ?? "/");
  }

  // Look up tenant by slug
  const tenant = await db.tenant.findUnique({
    where: { slug: tenantSlug },
    select: { id: true, name: true, ssoSecret: true },
  });

  if (!tenant || !tenant.ssoSecret) {
    return go("/?error=sso_not_configured");
  }

  // Verify token signature and expiry
  let payload: { email: string; name: string; tenant: string };
  try {
    payload = verifySSOToken(token, tenant.ssoSecret);
  } catch {
    return go("/?error=sso_invalid_token");
  }

  const { email, name } = payload;

  // Ensure the Supabase auth user exists
  const supabaseAdmin = createAdminClient();
  try {
    await supabaseAdmin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name: name, sso_source: "wordpress" },
    });
  } catch {
    // User already exists — that's fine, continue
  }

  // Generate a one-time magic link token
  const { data: linkData, error: linkError } =
    await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email,
    });

  if (linkError || !linkData?.properties?.hashed_token) {
    console.error("SSO generateLink failed:", linkError?.message ?? "no hashed_token");
    return go("/?error=sso_link_failed");
  }

  const hashedToken = linkData.properties.hashed_token;

  // Ensure TenantUser exists for this email + tenant
  const existing = await db.tenantUser.findUnique({
    where: { tenantId_email: { tenantId: tenant.id, email } },
    select: { id: true, role: true },
  });

  if (!existing) {
    await db.tenantUser.create({
      data: {
        tenantId: tenant.id,
        email,
        name: name ?? null,
        role: "PENDING",
        provider: "sso",
      },
    });

    // Notify admin about the new pending user (fire-and-forget)
    sendNewPendingUserNotification({
      userName: name ?? email,
      userEmail: email,
      tenantName: tenant.name,
    }).catch((err) => console.error("Failed to send pending-user notification:", err));
  }

  // ── Exchange the token for a session SERVER-SIDE ─────────────────────────
  // This sets cookies via Set-Cookie HTTP headers, which Chrome allows in
  // iframes (unlike client-side document.cookie which is blocked as 3rd-party).
  const { error: otpError } = await supabase.auth.verifyOtp({
    token_hash: hashedToken,
    type: "email",
  });

  if (otpError) {
    console.error("SSO verifyOtp failed:", otpError.message);
    return go("/?error=sso_session_failed");
  }

  // Session cookies are now set on the response — redirect to home
  return go(next ?? "/");
}
