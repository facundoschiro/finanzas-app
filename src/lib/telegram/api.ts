export interface InlineKeyboardButton {
  text: string;
  callback_data: string;
}

export async function sendTelegramMessage(params: {
  chatId: string | number;
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;

  const response = await fetch(
    `https://api.telegram.org/bot${token}/sendMessage`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: params.chatId,
        text: params.text,
        parse_mode: "Markdown",
        reply_markup: params.inlineKeyboard
          ? { inline_keyboard: params.inlineKeyboard }
          : undefined,
      }),
    }
  );

  if (!response.ok) {
    return null;
  }
  return response.json();
}

export async function answerTelegramCallback(params: {
  callbackQueryId: string;
  text: string;
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;

  await fetch(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      callback_query_id: params.callbackQueryId,
      text: params.text,
    }),
  });
}

export async function editTelegramMessageText(params: {
  chatId: string | number;
  messageId: number;
  text: string;
  inlineKeyboard?: InlineKeyboardButton[][];
}) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return;

  await fetch(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: params.chatId,
      message_id: params.messageId,
      text: params.text,
      parse_mode: "Markdown",
      reply_markup: params.inlineKeyboard
        ? { inline_keyboard: params.inlineKeyboard }
        : undefined,
    }),
  });
}

export async function downloadTelegramFileBase64(fileId: string): Promise<{
  base64: string;
  filePath: string;
} | null> {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return null;

  const metaRes = await fetch(
    `https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fileId)}`
  );
  if (!metaRes.ok) return null;

  const metaJson = (await metaRes.json()) as {
    ok: boolean;
    result?: { file_path?: string };
  };
  const filePath = metaJson.result?.file_path;
  if (!filePath) return null;

  const fileRes = await fetch(
    `https://api.telegram.org/file/bot${token}/${filePath}`
  );
  if (!fileRes.ok) return null;

  const arrayBuffer = await fileRes.arrayBuffer();
  return {
    base64: Buffer.from(arrayBuffer).toString("base64"),
    filePath,
  };
}
