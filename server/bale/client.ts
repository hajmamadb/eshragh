import { getBaleSettingsRepository } from './settings';

const BALE_API_BASE_URL = 'https://tapi.bale.ai';
const BALE_MESSAGE_MAX_LENGTH = 4096;
const BALE_BOT_TOKEN_PATTERN = /^[A-Za-z0-9:_-]+$/;

interface BaleApiResponse {
  ok: boolean;
}

interface BaleReplyKeyboardMarkup {
  keyboard: Array<Array<{ text: string; request_contact?: boolean }>>;
}

interface BaleInlineKeyboardMarkup {
  inline_keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
}

type BaleReplyMarkup = BaleReplyKeyboardMarkup | BaleInlineKeyboardMarkup;

export class BaleBotError extends Error {
  constructor(message: string, readonly statusCode = 502) {
    super(message);
    this.name = 'BaleBotError';
  }
}

function getBotToken(): string {
  const token = getBaleSettingsRepository().get().botToken;
  if (!token) {
    throw new BaleBotError('سرویس ربات بله پیکربندی نشده است.', 503);
  }
  if (!isValidBaleBotToken(token)) {
    throw new BaleBotError('توکن ربات بله معتبر نیست.', 503);
  }
  return token;
}

export function isValidBaleBotToken(token: string): boolean {
  return BALE_BOT_TOKEN_PATTERN.test(token);
}

function isBaleApiResponse(value: unknown): value is BaleApiResponse {
  return (
    typeof value === 'object' &&
    value !== null &&
    'ok' in value &&
    typeof value.ok === 'boolean'
  );
}

export async function sendBaleMessage(chatId: string, text: string): Promise<void> {
  return sendBaleMessageWithMarkup(chatId, text);
}

export async function sendBaleLoginApprovalMessage(
  chatId: string,
  text: string,
  callbackData: string
): Promise<void> {
  if (!/^otp_approve_[A-Za-z0-9_-]{43}$/.test(callbackData)) {
    throw new BaleBotError('شناسهٔ تأیید ورود بله معتبر نیست.', 400);
  }
  return sendBaleMessageWithMarkup(chatId, text, {
    inline_keyboard: [[{ text: 'تأیید ورود به اشراق', callback_data: callbackData }]],
  });
}

export async function sendBaleInlineCallbackMessage(
  chatId: string,
  text: string,
  buttonText: string,
  callbackData: string
): Promise<void> {
  if (!buttonText.trim() || !/^[A-Za-z0-9_-]{4,120}$/.test(callbackData)) {
    return sendBaleMessageWithMarkup(chatId, text);
  }
  return sendBaleMessageWithMarkup(chatId, text, {
    inline_keyboard: [[{ text: buttonText.trim(), callback_data: callbackData }]],
  });
}

export async function sendBaleInlineUrlMessage(
  chatId: string,
  text: string,
  buttonText: string,
  url: string
): Promise<void> {
  if (!buttonText.trim() || !/^https?:\/\//i.test(url)) {
    return sendBaleMessageWithMarkup(chatId, text);
  }
  return sendBaleMessageWithMarkup(chatId, text, {
    inline_keyboard: [[{ text: buttonText.trim(), url }]],
  });
}

async function sendBaleMessageWithMarkup(
  chatId: string,
  text: string,
  replyMarkup?: BaleReplyMarkup
): Promise<void> {
  if (!/^\d+$/.test(chatId)) {
    throw new BaleBotError('شناسهٔ گفت‌وگوی بله معتبر نیست.', 400);
  }
  if (!text.trim() || Array.from(text).length > BALE_MESSAGE_MAX_LENGTH) {
    throw new BaleBotError('متن پیام بله خالی یا بیش از حد مجاز است.', 400);
  }

  await callBaleApi('sendMessage', {
    chat_id: chatId,
    text,
    ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
  });
}

export async function answerBaleCallbackQuery(
  callbackQueryId: string,
  text: string
): Promise<void> {
  if (!callbackQueryId || callbackQueryId.length > 256 || text.length > 200) {
    throw new BaleBotError('پاسخ تأیید بله معتبر نیست.', 400);
  }
  await callBaleApi('answerCallbackQuery', {
    callback_query_id: callbackQueryId,
    text,
  });
}

async function callBaleApi(
  method: 'sendMessage' | 'answerCallbackQuery',
  body: Record<string, unknown>
): Promise<void> {
  const token = getBotToken();
  let response: Response;
  try {
    response = await fetch(`${BALE_API_BASE_URL}/bot${token}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new BaleBotError('ارتباط با سرویس ربات بله برقرار نشد.');
  }

  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new BaleBotError('پاسخ سرویس ربات بله قابل پردازش نیست.');
  }

  if (!response.ok || !isBaleApiResponse(result) || !result.ok) {
    throw new BaleBotError('سرویس ربات بله ارسال پیام را تأیید نکرد.');
  }
}

export async function sendBaleContactRequest(chatId: string): Promise<void> {
  return sendBaleMessageWithMarkup(
    chatId,
    'برای اتصال ربات و دریافت هم‌زمان کد ورود، شمارهٔ همراه خود را با دکمهٔ زیر ارسال کنید.',
    { keyboard: [[{ text: 'اشتراک‌گذاری شمارهٔ همراه', request_contact: true }]] }
  );
}

export function getBaleBotUrl(): string | null {
  return buildBaleBotUrl(getBaleSettingsRepository().get().botUsername);
}

export function buildBaleBotUrl(username: string): string | null {
  const cleanUsername = username.trim().replace(/^@/, '');
  if (!cleanUsername || !/^[A-Za-z0-9._-]{2,64}$/.test(cleanUsername)) return null;
  return `https://ble.ir/${encodeURIComponent(cleanUsername)}`;
}
