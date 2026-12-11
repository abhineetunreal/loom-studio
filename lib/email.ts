// Email notifications via Resend.
// Only called from server actions / API routes — never imported in browser code.

import { Resend } from "resend";
import type { DesignDetail, SubmissionColorMappingInput, YarnOption } from "@/types";

// Construct the Resend client lazily, NOT at module load: `new Resend(undefined)`
// throws "Missing API key", which breaks `next build` page-data collection for
// routes that merely import this module. Deferring to first use means the key is
// only needed when an email is actually sent. The Proxy keeps existing
// `resend.emails.send(...)` call sites unchanged.
let _resend: Resend | null = null;
function getResend(): Resend {
  if (!_resend) _resend = new Resend(process.env.RESEND_API_KEY);
  return _resend;
}
const resend = new Proxy({} as Resend, {
  get(_target, prop, receiver) {
    const client = getResend();
    const value = Reflect.get(client, prop, receiver);
    return typeof value === "function" ? value.bind(client) : value;
  },
});

type NotifyParams = {
  customerName: string;
  customerEmail: string;
  notes?: string;
  design: Pick<DesignDetail, "name">;
  mappings: Array<SubmissionColorMappingInput & { yarn: YarnOption }>;
  snapshotUrl?: string;
};

/**
 * Notify the admin that a new user arrived via SSO and is waiting for approval.
 */
export async function sendNewPendingUserNotification(params: {
  userName: string;
  userEmail: string;
  tenantName: string;
}): Promise<void> {
  const { userName, userEmail, tenantName } = params;

  const to = process.env.NOTIFICATION_EMAIL;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  if (!to) {
    console.warn("NOTIFICATION_EMAIL not set — skipping pending-user notification");
    return;
  }

  const text = [
    `New user awaiting approval`,
    ``,
    `Name:   ${userName}`,
    `Email:  ${userEmail}`,
    `Tenant: ${tenantName}`,
    ``,
    `They signed in via WordPress SSO and currently have PENDING status.`,
    `Approve or reject them in the Loom Studio admin panel:`,
    appUrl ? `${appUrl}/admin` : `(admin panel)`,
  ].join("\n");

  await resend.emails.send({
    from: "Loom Studio <noreply@carpetsbazaar.com>",
    to,
    subject: `New user pending approval — ${userName} (${userEmail})`,
    text,
  });
}

/**
 * Send a branded invite email to a pre-approved user with a one-click sign-in link.
 * The signInUrl points to /auth/sso-callback with a hashed magic-link token.
 */
export async function sendInviteEmail(params: {
  to: string;
  userName: string | null;
  tenantDisplayName: string;
  signInUrl: string;
  logoUrl: string | null;
  websiteUrl: string | null;
}): Promise<void> {
  const { to, userName, tenantDisplayName, signInUrl, logoUrl, websiteUrl } = params;

  const greeting = userName ? `Hi ${userName}` : "Hi there";

  const websiteBlock = websiteUrl
    ? `
      <p style="font-size: 15px; color: #44403c; line-height: 1.6; margin: 24px 0 0;">
        Once signed in, you can always access the Design Studio from our website:
      </p>
      <p style="margin: 8px 0 0;">
        <a href="${websiteUrl}" style="font-size: 14px; color: #1a1612; font-weight: 500; text-decoration: underline;">
          ${websiteUrl.replace(/^https?:\/\//, "")}
        </a>
      </p>`
    : "";

  const websiteTextBlock = websiteUrl
    ? [
        ``,
        `Once signed in, bookmark this link for future visits:`,
        websiteUrl,
      ].join("\n")
    : "";

  const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 480px; margin: 0 auto; padding: 32px 16px;">
      ${logoUrl ? `<img src="${logoUrl}" alt="${tenantDisplayName}" style="max-height: 48px; margin-bottom: 24px;" />` : ""}
      <h2 style="font-size: 20px; font-weight: 600; color: #1a1612; margin: 0 0 16px;">
        You're invited to ${tenantDisplayName}'s Design Studio
      </h2>
      <p style="font-size: 15px; color: #44403c; line-height: 1.6; margin: 0 0 8px;">
        ${greeting},
      </p>
      <p style="font-size: 15px; color: #44403c; line-height: 1.6; margin: 0 0 24px;">
        You've been given access to browse and customize rug designs.
        Click the button below to sign in — no password needed.
      </p>
      <a href="${signInUrl}" style="display: inline-block; background: #1a1612; color: #fff; font-size: 15px; font-weight: 500; padding: 12px 28px; border-radius: 8px; text-decoration: none;">
        Sign in to the Design Studio
      </a>
      ${websiteBlock}
      <p style="font-size: 13px; color: #a8a29e; line-height: 1.5; margin: 24px 0 0;">
        This sign-in link expires in 1 hour. After that, you can always sign in
        using Google or by requesting a new magic link with this email address.
      </p>
    </div>
  `.trim();

  const text = [
    `${greeting},`,
    ``,
    `You've been invited to ${tenantDisplayName}'s Design Studio.`,
    `Click the link below to sign in:`,
    ``,
    signInUrl,
    websiteTextBlock,
    ``,
    `This sign-in link expires in 1 hour. After that, you can sign in`,
    `using Google or by requesting a new magic link with this email address.`,
  ].join("\n");

  await resend.emails.send({
    from: `${tenantDisplayName} <noreply@carpetsbazaar.com>`,
    to,
    subject: `You're invited to ${tenantDisplayName}'s Design Studio`,
    html,
    text,
  });
}

export async function sendColorwayRequestNotification(
  params: NotifyParams
): Promise<void> {
  const { customerName, customerEmail, notes, design, mappings, snapshotUrl } =
    params;

  const to = process.env.NOTIFICATION_EMAIL;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";

  if (!to) throw new Error("NOTIFICATION_EMAIL is not set");

  const mappingLines = mappings
    .map(
      (m) =>
        `  ${m.originalHex}  →  ${m.yarn.code} ${m.yarn.name}  (${m.percentage.toFixed(1)}%)`
    )
    .join("\n");

  const text = [
    `New colorway request for "${design.name}"`,
    ``,
    `Customer: ${customerName} <${customerEmail}>`,
    notes ? `Notes: ${notes}` : null,
    ``,
    `Color mapping:`,
    mappingLines,
    ``,
    snapshotUrl ? `Preview: ${snapshotUrl}` : null,
    appUrl ? `App: ${appUrl}` : null,
  ]
    .filter((line) => line !== null)
    .join("\n");

  await resend.emails.send({
    from: "Carpets Bazaar <noreply@carpetsbazaar.com>",
    to,
    subject: `Colorway request — ${design.name} from ${customerName}`,
    text,
  });
}
