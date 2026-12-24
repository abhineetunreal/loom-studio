import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { answerCallback, editMessage, escapeHtml } from "@/lib/telegram";

/**
 * Telegram webhook — handles the Approve / Dismiss buttons on a full-access
 * request alert. Security: requires the secret header Telegram sends (set via
 * setWebhook secret_token = TELEGRAM_WEBHOOK_SECRET) AND the callback must come
 * from the configured admin chat. No session needed — only the admin group,
 * which only trusted people are in, can act.
 */
export async function POST(req: Request): Promise<Response> {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!secret || req.headers.get("x-telegram-bot-api-secret-token") !== secret) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const update = await req.json().catch(() => null);
  const cq = update?.callback_query;
  if (!cq) return NextResponse.json({ ok: true }); // ignore anything that isn't a button tap

  // Only honour taps from the configured admin chat.
  const adminChat = process.env.TELEGRAM_ADMIN_CHAT_ID;
  const chatId = cq.message?.chat?.id;
  if (adminChat && String(chatId) !== String(adminChat)) {
    await answerCallback(cq.id, "Not authorized");
    return NextResponse.json({ ok: true });
  }

  const [action, tenantUserId] = String(cq.data ?? "").split(":");
  const actor: string = cq.from?.first_name || cq.from?.username || "admin";
  if (!tenantUserId) {
    await answerCallback(cq.id);
    return NextResponse.json({ ok: true });
  }

  const user = await db.tenantUser.findUnique({
    where: { id: tenantUserId },
    select: { id: true, email: true, name: true, role: true },
  });
  if (!user) {
    await answerCallback(cq.id, "User not found");
    return NextResponse.json({ ok: true });
  }

  const who = user.name?.trim() || user.email;
  const messageId = cq.message?.message_id;

  if (action === "a") {
    if (user.role === "PENDING") {
      await db.tenantUser.update({ where: { id: user.id }, data: { role: "APPROVED" } });
    }
    await answerCallback(cq.id, "Approved \u2705");
    if (messageId) {
      await editMessage(
        chatId,
        messageId,
        `\u2705 <b>Full access granted</b>\n${escapeHtml(who)} can now use the whole studio.\nApproved by ${escapeHtml(actor)}.`,
      );
    }
  } else if (action === "d") {
    await db.tenantUser.update({
      where: { id: user.id },
      data: { accessRequested: false },
    });
    await answerCallback(cq.id, "Dismissed");
    if (messageId) {
      await editMessage(
        chatId,
        messageId,
        `\u2715 <b>Dismissed</b>\n${escapeHtml(who)} stays on trial (they can request again).\nDismissed by ${escapeHtml(actor)}.`,
      );
    }
  } else {
    await answerCallback(cq.id);
  }

  return NextResponse.json({ ok: true });
}
