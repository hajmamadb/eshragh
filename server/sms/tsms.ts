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
export type OtpChannelPreference = 'both' | 'sms' | 'bale';

export interface OtpDeliveryResult {
  delivery: SmsDelivery;
  channels: {
    sms: SmsDelivery | 'failed' | 'skipped';
    bale: 'sent' | 'failed' | 'not_linked' | 'skipped';
  };
  botUrl: string | null;
  diagnosticCodes?: { sms?: string; bale?: string };
}

export interface OtpChannelResults {
  sms: SmsDelivery | 'failed' | 'skipped';
  bale: 'sent' | 'failed' | 'not_linked' | 'skipped';
  diagnosticCodes?: { sms?: string; bale?: string };
}

export class SmsServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode = 502,
    readonly diagnosticCode = 'SMS_SERVICE_FAILED'
  ) {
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
      throw new SmsServiceError('سرویس پیامک تنظیم نشده است.', 503, 'TSMS_NOT_CONFIGURED');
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
    throw new SmsServiceError('ارتباط با سرویس پیامک برقرار نشد.', 502, 'TSMS_NETWORK_ERROR');
  }

  if (!response.ok) {
    throw new SmsServiceError(
      'سرویس پیامک پاسخ ناموفق داد.',
      502,
      `TSMS_HTTP_${response.status}`
    );
  }

  const result = (await response.text()).trim();
  // TSMS returns a positive message id for an accepted send and documented
  // negative codes for failures. Do not treat an empty/unknown response as sent.
  const messageIds = result.split(/[\s,;]+/);
  if (!/^-?\d+(?:[\s,;]+-?\d+)*$/.test(result)) {
    throw new SmsServiceError(
      'سرویس پیامک، ارسال را تأیید نکرد.',
      502,
      'TSMS_NON_NUMERIC_RESPONSE'
    );
  }
  const rejectedCode = messageIds.find((id) => Number(id) <= 14);
  if (rejectedCode) {
    throw new SmsServiceError(
      'سرویس پیامک، ارسال را تأیید نکرد.',
      502,
      `TSMS_CODE_${rejectedCode}`
    );
  }
  return 'sent';
}

export async function deliverOtpMessage(
  phone: string,
  message: string,
  chatId: string | null,
  channel: OtpChannelPreference = 'both'
): Promise<OtpChannelResults> {
  if (channel === 'sms') {
    const sms = await sendTextSms(phone, message);
    return { sms, bale: 'skipped' };
  }

  if (channel === 'bale') {
    if (!chatId) {
      throw new SmsServiceError(
        'این شماره همراه هنوز به ربات بله متصل نیست. ابتدا وارد ربات بله شوید، شروع (Start) را بزنید و شمارهٔ خود را به اشتراک بگذارید.',
        400,
        'BALE_CHAT_NOT_LINKED'
      );
    }
    try {
      await sendBaleMessage(chatId, message);
      return { sms: 'skipped', bale: 'sent' };
    } catch (error) {
      throw new SmsServiceError(
        error instanceof BaleBotError
          ? error.message
          : 'ارسال کد ورود از طریق ربات بله انجام نشد.',
        error instanceof BaleBotError ? error.statusCode : 502,
        error instanceof BaleBotError
          ? `BALE_HTTP_${error.statusCode}`
          : 'BALE_SEND_FAILED'
      );
    }
  }

  const [smsResult, baleResult] = await Promise.allSettled([
    sendTextSms(phone, message),
    chatId ? sendBaleMessage(chatId, message) : Promise.resolve(),
  ]);
  const sms: OtpChannelResults['sms'] =
    smsResult.status === 'fulfilled' ? smsResult.value : 'failed';
  const bale: OtpChannelResults['bale'] = !chatId
    ? 'not_linked'
    : baleResult.status === 'fulfilled'
      ? 'sent'
      : 'failed';

  if (sms === 'failed' && bale !== 'sent') {
    const smsError =
      smsResult.status === 'rejected' && smsResult.reason instanceof SmsServiceError
        ? smsResult.reason
          : null;
    const baleError =
      baleResult.status === 'rejected'
        ? baleResult.reason instanceof BaleBotError
          ? `BALE_HTTP_${baleResult.reason.statusCode}`
          : 'BALE_SEND_FAILED'
        : null;
    throw new SmsServiceError(
      chatId
        ? 'ارسال کد از طریق پیامک و ربات بله انجام نشد.'
        : 'ارسال پیامک انجام نشد و ربات بله هنوز به این شماره متصل نیست.',
      smsError?.statusCode || 502,
      [smsError?.diagnosticCode, baleError].filter(Boolean).join('_AND_') ||
        'OTP_ALL_CHANNELS_FAILED'
    );
  }

  const smsDiagnosticCode =
    smsResult.status === 'rejected'
      ? smsResult.reason instanceof SmsServiceError
        ? smsResult.reason.diagnosticCode
        : 'SMS_SEND_FAILED'
      : undefined;
  const baleDiagnosticCode =
    baleResult.status === 'rejected'
      ? baleResult.reason instanceof BaleBotError
        ? `BALE_HTTP_${baleResult.reason.statusCode}`
        : 'BALE_SEND_FAILED'
      : undefined;
  return {
    sms,
    bale,
    ...(smsDiagnosticCode || baleDiagnosticCode
      ? {
          diagnosticCodes: {
            ...(smsDiagnosticCode ? { sms: smsDiagnosticCode } : {}),
            ...(baleDiagnosticCode ? { bale: baleDiagnosticCode } : {}),
          },
        }
      : {}),
  };
}

export async function sendOtp(
  phone: string,
  channel: OtpChannelPreference = 'both'
): Promise<OtpDeliveryResult> {
  const now = Date.now();
  const previous = otpChallenges.get(phone);
  if (previous && previous.nextSendAt > now) {
    throw new SmsServiceError('برای ارسال دوباره کد، کمی صبر کنید.', 429);
  }

  const code = String(randomInt(100_000, 1_000_000));
  const template = getBaleSettingsRepository().get().otpMessageTemplate;
  const message = renderOtpMessage(template, code);
  const chatId = getCoreDatabase().getBaleChatId(phone);
  const channels = await deliverOtpMessage(phone, message, chatId, channel);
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
    ...(channels.diagnosticCodes
      ? { diagnosticCodes: channels.diagnosticCodes }
      : {}),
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
