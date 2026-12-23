// Telegram admin alerts (e.g. full-access requests from trial users).
// Configured via env vars TELEGRAM_BOT_TOKEN and TELEGRAM_ADMIN_CHAT_ID.
// Cleanly no-ops if either is missing, so it can never break the flow that calls it.

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

type SendArgs = {
  text: string;        // HTML (Telegram parse_mode=HTML); escape dynamic parts with escapeHtml()
  chatId?: string;     // overrides TELEGRAM_ADMIN_CHAT_ID when set (e.g. a per-tenant chat)
};

export async function sendTelegramMessage({ text, chatId }: SendArgs): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const target = chatId ?? process.env.TELEGRAM_ADMIN_CHAT_ID;
  if (!token || !target) {
    console.warn("[telegram] TELEGRAM_BOT_TOKEN / TELEGRAM_ADMIN_CHAT_ID not set — skipping message");
    return;
  }
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: target,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
  });
  if (!res.ok) {
    throw new Error(`Telegram sendMessage failed: ${res.status} ${await res.text().catch(() => "")}`);
  }
}
