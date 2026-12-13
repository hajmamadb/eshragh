import { PlatformChannelType } from '../types/activity';
import { Nationality } from '../types/user';
import { toEnglishDigits } from './normalization';

export const IRAN_MOBILE_LENGTH = 11;
export const IRAN_NATIONAL_CODE_LENGTH = 10;
export const FOREIGN_UNIQUE_CODE_LENGTH = 12;

/**
 * Accepts Persian/Arabic/English numerals and strips all non-numeric characters immediately.
 */
export function sanitizeDigitsOnly(raw: string, maxLength: number): string {
  return toEnglishDigits(raw).replace(/\D/g, '').slice(0, maxLength);
}

export function normalizePhone(raw: string): string {
  const digits = toEnglishDigits(raw).replace(/\D/g, '');
  return digits.replace(/^(?:0098|98)?(9\d{9})$/, '0$1').slice(0, IRAN_MOBILE_LENGTH);
}

export function validateIranianMobile(phone: string): string | null {
  const rawNormalized = toEnglishDigits(phone).trim();
  if (!rawNormalized) return 'لطفاً شماره تلفن همراه را وارد کنید.';
  if (!/^\d+$/.test(rawNormalized)) {
    return 'شماره همراه باید فقط شامل ارقام عددی باشد.';
  }
  if (rawNormalized.length !== IRAN_MOBILE_LENGTH) {
    return 'شماره همراه باید دقیقاً ۱۱ رقم باشد.';
  }
  if (!/^09\d{9}$/.test(rawNormalized)) {
    return 'شماره همراه باید با ۰۹ شروع شود (مثلاً ۰۹۱۲۳۴۵۶۷۸۹).';
  }
  return null;
}

export function validateIranianNationalCode(code: string): boolean {
  const digits = toEnglishDigits(code).trim();
  if (!/^\d{10}$/.test(digits)) return false;
  if (/^(\d)\1{9}$/.test(digits)) return false;
  let sum = 0;
  for (let i = 0; i < 9; i++) {
    sum += Number(digits[i]) * (10 - i);
  }
  const remainder = sum % 11;
  const control = Number(digits[9]);
  return remainder < 2 ? control === remainder : control === 11 - remainder;
}

export function validateForeignUniqueCode(code: string): string | null {
  const digits = toEnglishDigits(code).trim();
  if (!digits) return 'لطفاً کد یکتای اتباع را وارد کنید.';
  if (!/^\d+$/.test(digits)) {
    return 'کد یکتای اتباع باید فقط شامل ارقام عددی باشد.';
  }
  if (digits.length !== FOREIGN_UNIQUE_CODE_LENGTH) {
    return 'کد یکتای اتباع باید دقیقاً ۱۲ رقم عددی باشد.';
  }
  if (/^(\d)\1{11}$/.test(digits)) {
    return 'کد یکتای واردشده معتبر نیست (ارقام تکراری مجاز نیست).';
  }
  return null;
}

export function validateIdentifier(
  nationality: Nationality,
  value: string
): string | null {
  const cleaned = toEnglishDigits(value).trim();
  if (!cleaned) {
    return nationality === 'iranian'
      ? 'لطفاً کد ملی خود را وارد کنید.'
      : 'لطفاً کد یکتای اتباع را وارد کنید.';
  }

  if (!/^\d+$/.test(cleaned)) {
    return nationality === 'iranian'
      ? 'کد ملی باید فقط شامل ارقام عددی باشد.'
      : 'کد یکتای اتباع باید فقط شامل ارقام عددی باشد.';
  }

  if (nationality === 'iranian') {
    if (cleaned.length !== IRAN_NATIONAL_CODE_LENGTH) {
      return 'کد ملی باید دقیقاً ۱۰ رقم عددی باشد.';
    }
    if (!validateIranianNationalCode(cleaned)) {
      return 'کد ملی واردشده معتبر نیست؛ لطفاً صحت ارقام و رقم کنترلی را بررسی کنید.';
    }
    return null;
  }

  return validateForeignUniqueCode(cleaned);
}

export function validateUrlOrHandle(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('@') && trimmed.length >= 3) return true;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(withProtocol);
    return Boolean(u.hostname && u.hostname.includes('.'));
  } catch {
    return false;
  }
}

const PRIVATE_OR_LOCAL_HOST_REGEX =
  /^(localhost|127\.|10\.|192\.168\.|169\.254\.|0\.0\.0\.0|::1|\[::1\]|172\.(1[6-9]|2\d|3[0-1])\.)/i;

/**
 * Validates and normalizes user-entered URLs strictly to http/https public hosts.
 * Blocks javascript:, data:, file:, loopback, private IPs, and malformed hosts.
 */
export function normalizeSafeHttpUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  if (/^(javascript|data|vbscript|file|ftp):/i.test(trimmed)) return null;

  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(withProtocol);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (!host || !host.includes('.') || host.endsWith('.local') || host.endsWith('.internal')) {
      return null;
    }
    if (PRIVATE_OR_LOCAL_HOST_REGEX.test(host) || /^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function detectPlatformFromUrl(rawUrl: string): {
  platform: PlatformChannelType;
  platformLabel: string;
  handleOrDomain: string;
} {
  const safe = normalizeSafeHttpUrl(rawUrl);
  if (!safe) {
    return {
      platform: 'other',
      platformLabel: 'لینک فعالیت',
      handleOrDomain: rawUrl.trim(),
    };
  }

  const parsed = new URL(safe);
  const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
  const pathParts = parsed.pathname.split('/').filter(Boolean);
  const firstSegment = pathParts[0] ? `@${pathParts[0].replace(/^@/, '')}` : host;

  if (host === 'eitaa.com' || host.endsWith('.eitaa.com') || host === 'eitaa.ir') {
    return { platform: 'eitaa', platformLabel: 'پیام‌رسان ایتا', handleOrDomain: firstSegment };
  }
  if (host === 'ble.ir' || host.endsWith('.ble.ir') || host === 'bale.ai') {
    return { platform: 'bale', platformLabel: 'پیام‌رسان بله', handleOrDomain: firstSegment };
  }
  if (host === 'rubika.ir' || host.endsWith('.rubika.ir')) {
    return { platform: 'rubika', platformLabel: 'روبیکا', handleOrDomain: firstSegment };
  }
  if (host === 'splus.ir' || host.endsWith('.splus.ir')) {
    return { platform: 'soroush', platformLabel: 'سروش‌پلاس', handleOrDomain: firstSegment };
  }
  if (host === 't.me' || host === 'telegram.me' || host.endsWith('.t.me')) {
    return { platform: 'telegram', platformLabel: 'تلگرام', handleOrDomain: firstSegment };
  }
  if (host === 'instagram.com' || host.endsWith('.instagram.com')) {
    return { platform: 'instagram', platformLabel: 'اینستاگرام', handleOrDomain: firstSegment };
  }
  if (host === 'aparat.com' || host.endsWith('.aparat.com')) {
    return { platform: 'aparat', platformLabel: 'آپارات', handleOrDomain: firstSegment };
  }
  if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtu.be') {
    return { platform: 'youtube', platformLabel: 'یوتیوب', handleOrDomain: firstSegment };
  }
  if (host === 'virgool.io' || host.endsWith('.virgool.io')) {
    return { platform: 'virgool', platformLabel: 'ویرگول', handleOrDomain: firstSegment };
  }
  if (host === 'x.com' || host === 'twitter.com') {
    return { platform: 'x_twitter', platformLabel: 'شبکه ایکس (X)', handleOrDomain: firstSegment };
  }
  if (host === 'linkedin.com' || host.endsWith('.linkedin.com')) {
    return { platform: 'linkedin', platformLabel: 'لینکدین', handleOrDomain: host };
  }

  return {
    platform: 'website',
    platformLabel: 'وب‌سایت',
    handleOrDomain: host,
  };
}
