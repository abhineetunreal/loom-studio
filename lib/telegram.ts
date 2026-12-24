// Telegram admin alerts + inline-button callbacks (full-access approvals).
// Configured via env vars TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID.
// Cleanly no-ops if the token is missing, so it can never break the caller.

const API = (method: string) =>
  `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`;

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export type InlineButton = { text: string; callback_data: string };

type SendArgs = {
  text: string;                 // HTML (parse_mode=HTML); escape dynamic parts with escapeHtml()
  chatId?: string;              // overrides TELEGRAM_ADMIN_CHAT_ID
  buttons?: InlineButton[][];   // optional inline keyboard
};

export async function sendTelegramMessage({ text, chatId, buttons }: SendArgs): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const target = chatId ?? process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !target) {
    console.warn("[telegram] TELEGRAM_BOT_TOKEN / TELEGRAM_ADMIN_CHAT_ID not set — skipping message");
    return;
  }
  const res = await fetch(API("sendMessage"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: target,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      ...(buttons ? { reply_markup: { inline_keyboard: buttons } } : {}),
    }),
  });
  if (!res.ok) {
    throw new Error(`Telegram sendMessage failed: ${res.status} ${await res.text().catch(() => "")}`);
  }
}

/** Dismiss the little loading spinner on a tapped inline button (optional toast). */
export async function answerCallback(callbackQueryId: string, text?: string): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return;
  await fetch(API("answerCallbackQuery"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: callbackQueryId, text: text ?? "" }),
  }).catch(() => {});
}

/** Replace a message's text and drop its buttons (used after an approve/dismiss). */
export async function editMessage(
  chatId: string | number,
  messageId: number,
  text: string,
): Promise<void> {
  if (!process.env.TELEGRAM_BOT_TOKEN) return;
  await fetch(API("editMessageText"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  }).catch(() => {});
}
