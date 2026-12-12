import { randomInt } from 'crypto';
import { getCoreDatabase } from '../database/core';
import { BaleBotError, getBaleBotUrl, sendBaleMessage } from '../bale/client';
import { getBaleSettingsRepository, renderOtpMessage } from '../bale/settings';
import { getTsmsSettingsRepository, TsmsSettings } from './settings';

const TSMS_SEND_URL = 'http://tsms.ir/url/tsmshttp.php';
const OTP_LIFETIME_MS = 2 * 60 * 1000;
const OTP_RESEND_DELAY_MS = 60 * 1000;
const otpChallenges = new Map<string, { code: string; expiresAt: number; nextSendAt: number }>();

export type SmsDelivery = 'sent' | 'simulated';

export interface OtpDeliveryResult {
  delivery: SmsDelivery;
  channels: {
    sms: SmsDelivery | 'failed';
    bale: 'sent' | 'failed' | 'not_linked';
  };
  botUrl: string | null;
}

export interface OtpChannelResults {
  sms: SmsDelivery | 'failed';
  bale: 'sent' | 'failed' | 'not_linked';
}

export class SmsServiceError extends Error {
  constructor(message: string, readonly statusCode = 502) {
    super(message);
    this.name = 'SmsServiceError';
  }
}

function credentials() {
  const { username, password, sender } = getTsmsSettingsRepository().get();
  if (!username || !password || !sender) return null;
  return { username, password, sender };
}

export function getTsmsPublicSettings() {
  const current = credentials();
  const otpMessageTemplate = getBaleSettingsRepository().get().otpMessageTemplate;
  return {
    configured: Boolean(current),
    username: current?.username || '',
    sender: current?.sender || '',
    hasPassword: Boolean(current?.password),
    otpMessageTemplate,
  };
}

export function updateTsmsSettings(
  patch: Partial<TsmsSettings> & { otpMessageTemplate?: string }
) {
  const { otpMessageTemplate, ...tsmsPatch } = patch;
  const saved = getTsmsSettingsRepository().save(tsmsPatch);
  const baleSaved =
    otpMessageTemplate !== undefined
      ? getBaleSettingsRepository().save({ otpMessageTemplate })
      : getBaleSettingsRepository().get();
  return {
    configured: Boolean(saved.username && saved.password && saved.sender),
    username: saved.username,
    sender: saved.sender,
    hasPassword: Boolean(saved.password),
    otpMessageTemplate: baleSaved.otpMessageTemplate,
  };
}

async function sendTextSms(phone: string, message: string): Promise<SmsDelivery> {
  const account = credentials();
  if (!account) {
    if (process.env.NODE_ENV === 'production') {
      throw new SmsServiceError('سرویس پیامک تنظیم نشده است.', 503);
    }
    return 'simulated';
  }

  const url = new URL(TSMS_SEND_URL);
  url.searchParams.set('from', account.sender);
  url.searchParams.set('to', phone);
  url.searchParams.set('username', account.username);
  url.searchParams.set('password', account.password);
  url.searchParams.set('message', message);

  let response: Response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new SmsServiceError('ارتباط با سرویس پیامک برقرار نشد.');
  }

  if (!response.ok) throw new SmsServiceError('سرویس پیامک پاسخ ناموفق داد.');

  const result = (await response.text()).trim();
  // TSMS returns a positive message id for an accepted send and documented
  // negative codes for failures. Do not treat an empty/unknown response as sent.
  const messageIds = result.split(/[\s,;]+/);
  if (!/^\d+(?:[\s,;]+\d+)*$/.test(result) || messageIds.some((id) => Number(id) <= 14)) {
    throw new SmsServiceError('سرویس پیامک، ارسال را تأیید نکرد.');
  }
  return 'sent';
}

export async function deliverOtpMessage(
  phone: string,
  message: string,
  chatId: string | null
): Promise<OtpChannelResults> {
  const [smsResult, baleResult] = await Promise.allSettled([
    sendTextSms(phone, message),
    chatId ? sendBaleMessage(chatId, message) : Promise.resolve(),
  ]);
  const sms: SmsDelivery | 'failed' =
    smsResult.status === 'fulfilled' ? smsResult.value : 'failed';
  const bale: OtpDeliveryResult['channels']['bale'] = !chatId
    ? 'not_linked'
    : baleResult.status === 'fulfilled'
      ? 'sent'
      : 'failed';

  if (sms === 'failed' && bale !== 'sent') {
    const error =
      smsResult.status === 'rejected' && smsResult.reason instanceof SmsServiceError
        ? smsResult.reason
        : baleResult.status === 'rejected' && baleResult.reason instanceof BaleBotError
          ? baleResult.reason
          : null;
    throw new SmsServiceError(
      chatId
        ? 'ارسال کد از طریق پیامک و ربات بله انجام نشد.'
        : 'ارسال پیامک انجام نشد و ربات بله هنوز به این شماره متصل نیست.',
      error?.statusCode || 502
    );
  }

  return { sms, bale };
}

export async function sendOtp(phone: string): Promise<OtpDeliveryResult> {
  const now = Date.now();
  const previous = otpChallenges.get(phone);
  if (previous && previous.nextSendAt > now) {
    throw new SmsServiceError('برای ارسال دوباره کد، کمی صبر کنید.', 429);
  }

  const code = String(randomInt(100_000, 1_000_000));
  const template = getBaleSettingsRepository().get().otpMessageTemplate;
  const message = renderOtpMessage(template, code);
  const chatId = getCoreDatabase().getBaleChatId(phone);
  const channels = await deliverOtpMessage(phone, message, chatId);
  const delivery: SmsDelivery =
    channels.sms === 'sent' || channels.bale === 'sent' ? 'sent' : 'simulated';
  otpChallenges.set(phone, {
    code,
    expiresAt: now + OTP_LIFETIME_MS,
    nextSendAt: now + OTP_RESEND_DELAY_MS,
  });
  return {
    delivery,
    channels,
    botUrl: getBaleBotUrl(),
  };
}

export function verifyOtp(phone: string, code: string): boolean {
  const challenge = otpChallenges.get(phone);
  if (!challenge || challenge.expiresAt <= Date.now()) {
    otpChallenges.delete(phone);
    return false;
  }
  if (challenge.code !== code) return false;
  otpChallenges.delete(phone);
  return true;
}
