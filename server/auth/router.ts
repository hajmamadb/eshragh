import { Router } from 'express';
import { normalizePhone } from '../../src/lib/validation';
import { toEnglishDigits } from '../../src/lib/normalization';
import {
  getAuthenticatedAppPhone,
  issuePasswordVerifiedSession,
} from '../auth-sessions';
import { getCoreDatabase } from '../database/core';
import type { EshraghCoreDatabase } from '../database/core';
import { sendError, sendInternalError } from '../http/response';

const PASSWORD_LOGIN_LIMIT = 8;
const PASSWORD_LOGIN_WINDOW_MS = 15 * 60_000;

function isSameOriginRequest(req: import('express').Request): boolean {
  const origin = req.get('origin');
  const host = req.get('host');
  if (!origin || !host) return false;
  try {
    const parsedOrigin = new URL(origin);
    const allowedProtocol =
      parsedOrigin.protocol === 'https:' ||
      (process.env.NODE_ENV !== 'production' && parsedOrigin.protocol === 'http:');
    return allowedProtocol && parsedOrigin.host.toLowerCase() === host.toLowerCase();
  } catch {
    return false;
  }
}

export function createPasswordSessionRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): Router {
  const router = Router();
  const failedAttempts = new Map<string, { count: number; resetAt: number }>();

  router.get('/session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const phone = getAuthenticatedAppPhone(req, db);
    if (!phone) {
      return res.json({ ok: true, authenticated: false });
    }
    const profile = db.getProfileByPhone(phone);
    return res.json({ ok: true, authenticated: true, phone, profile });
  });

  router.post('/password-session', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!isSameOriginRequest(req)) {
      return sendError(res, 403, 'FORBIDDEN', 'درخواست ورود معتبر نیست.');
    }

    const phone = normalizePhone(toEnglishDigits(String(req.body?.phone || '')));
    const identifierValue = toEnglishDigits(
      String(req.body?.identifierValue || '')
    ).replace(/\D+/g, '');
    const password =
      typeof req.body?.password === 'string' ? req.body.password : '';
    if (!/^09\d{9}$/.test(phone) || !password || password.length > 128 || identifierValue.length > 32) {
      return sendError(res, 401, 'AUTH_REQUIRED', 'شماره یا گذرواژه درست نیست.');
    }

    const remoteAddress = req.ip || req.socket.remoteAddress || 'unknown';
    const rateLimitKey = `${remoteAddress}:${phone}`;
    const now = Date.now();
    for (const [key, entry] of failedAttempts) {
      if (entry.resetAt <= now) failedAttempts.delete(key);
    }
    if (failedAttempts.size > 10_000) {
      for (const key of failedAttempts.keys()) {
        failedAttempts.delete(key);
        if (failedAttempts.size <= 9_000) break;
      }
    }
    const attempt = failedAttempts.get(rateLimitKey);
    if (attempt && attempt.count >= PASSWORD_LOGIN_LIMIT) {
      return sendError(
        res,
        429,
        'RATE_LIMITED',
        'تعداد تلاش‌های ورود بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.'
      );
    }

    try {
      const verifiedPhone = db.verifyPasswordLogin(phone, identifierValue, password);
      if (!verifiedPhone) {
        failedAttempts.set(rateLimitKey, {
          count: (attempt?.count || 0) + 1,
          resetAt: attempt?.resetAt || now + PASSWORD_LOGIN_WINDOW_MS,
        });
        return sendError(res, 401, 'AUTH_REQUIRED', 'شماره یا گذرواژه درست نیست.');
      }

      failedAttempts.delete(rateLimitKey);
      issuePasswordVerifiedSession(res, verifiedPhone, db);
      const profile = db.getProfileByPhone(verifiedPhone);
      return res.json({ ok: true, profile });
    } catch (err) {
      return sendInternalError(res, err, 'خطا در بررسی ورود با گذرواژه.', 'AUTH_PASSWORD_SESSION');
    }
  });

  return router;
}
