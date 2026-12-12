import { randomBytes } from 'crypto';
import express from 'express';
import { isAuthorizedForServiceSettings } from '../admin/settings-auth';
import { buildBaleBotUrl, isValidBaleBotToken } from './client';
import { BaleSettings, BaleSettingsRepository, getBaleSettingsRepository } from './settings';

type JsonRecord = Record<string, unknown>;

const WEBHOOK_SECRET_PATTERN = /^[A-Za-z0-9_-]{32,}$/;

function asRecord(value: unknown): JsonRecord | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? (value as JsonRecord)
    : null;
}

function publicSettings(repository: BaleSettingsRepository) {
  const settings = repository.get();
  const validWebhookSecret = WEBHOOK_SECRET_PATTERN.test(settings.webhookSecret);
  return {
    configured:
      Boolean(settings.botToken) &&
      Boolean(buildBaleBotUrl(settings.botUsername)) &&
      validWebhookSecret,
    botUsername: settings.botUsername,
    botUrl: buildBaleBotUrl(settings.botUsername),
    hasBotToken: Boolean(settings.botToken),
    hasWebhookSecret: validWebhookSecret,
    webhookPath: validWebhookSecret
      ? `/api/bale/webhook/${settings.webhookSecret}`
      : null,
    otpMessageTemplate: settings.otpMessageTemplate,
  };
}

function validateSettingsBody(body: JsonRecord): string | null {
  if (
    body.botUsername !== undefined &&
    (typeof body.botUsername !== 'string' ||
      (body.botUsername.trim() !== '' &&
        !/^[A-Za-z0-9._-]{2,64}$/.test(body.botUsername.trim().replace(/^@/, ''))))
  ) {
    return 'نام کاربری ربات بله معتبر نیست.';
  }
  if (
    body.botToken !== undefined &&
    (typeof body.botToken !== 'string' ||
      body.botToken.length > 512 ||
      (body.botToken.trim() !== '' && !isValidBaleBotToken(body.botToken.trim())))
  ) {
    return 'توکن ربات بله معتبر نیست.';
  }
  if (
    body.webhookSecret !== undefined &&
    (typeof body.webhookSecret !== 'string' ||
      body.webhookSecret.length > 256 ||
      (body.webhookSecret.trim() !== '' &&
        !WEBHOOK_SECRET_PATTERN.test(body.webhookSecret.trim())))
  ) {
    return 'کلید وب‌هوک باید حداقل ۳۲ نویسه و URL-safe باشد.';
  }
  if (
    (body.clearBotToken !== undefined && typeof body.clearBotToken !== 'boolean') ||
    (body.clearWebhookSecret !== undefined &&
      typeof body.clearWebhookSecret !== 'boolean')
  ) {
    return 'درخواست پاک‌کردن تنظیمات معتبر نیست.';
  }
  if (
    body.otpMessageTemplate !== undefined &&
    (typeof body.otpMessageTemplate !== 'string' ||
      body.otpMessageTemplate.length > 500 ||
      (body.otpMessageTemplate.trim() !== '' &&
        !/\{otp\}/i.test(body.otpMessageTemplate)))
  ) {
    return 'متن پیام کد ورود باید حداکثر ۵۰۰ نویسه و شامل عبارت {otp} باشد.';
  }
  return null;
}

function settingsPatch(body: JsonRecord): Partial<BaleSettings> {
  const patch: Partial<BaleSettings> = {};
  if (typeof body.botUsername === 'string') {
    patch.botUsername = body.botUsername.trim().replace(/^@/, '');
  }
  if (body.clearBotToken === true) patch.botToken = '';
  else if (typeof body.botToken === 'string' && body.botToken.trim()) {
    patch.botToken = body.botToken.trim();
  }
  if (body.clearWebhookSecret === true) patch.webhookSecret = '';
  else if (typeof body.webhookSecret === 'string' && body.webhookSecret.trim()) {
    patch.webhookSecret = body.webhookSecret.trim();
  }
  if (typeof body.otpMessageTemplate === 'string') {
    patch.otpMessageTemplate = body.otpMessageTemplate.trim();
  }
  return patch;
}

export function createBaleAdminRouter(
  repository = getBaleSettingsRepository()
): express.Router {
  const router = express.Router();
  router.use((req, res, next) => {
    if (!isAuthorizedForServiceSettings(req)) {
      res.status(401).json({ message: 'توکن مدیریت تنظیمات سرویس‌ها معتبر نیست یا روی سرور تنظیم نشده است.' });
      return;
    }
    next();
  });

  router.get('/', (_req, res) => res.json(publicSettings(repository)));

  router.put('/', (req, res) => {
    const body = asRecord(req.body);
    if (!body) {
      res.status(400).json({ message: 'بدنهٔ درخواست تنظیمات معتبر نیست.' });
      return;
    }
    const validationMessage = validateSettingsBody(body);
    if (validationMessage) {
      res.status(400).json({ message: validationMessage });
      return;
    }
    try {
      repository.save(settingsPatch(body));
      res.json(publicSettings(repository));
    } catch (error) {
      console.error(
        'Failed to save Bale bot settings:',
        error instanceof Error ? error.message : 'Unknown error'
      );
      res.status(500).json({ message: 'ذخیرهٔ تنظیمات ربات بله انجام نشد.' });
    }
  });

  router.post('/webhook-secret/rotate', (_req, res) => {
    try {
      repository.save({ webhookSecret: randomBytes(32).toString('hex') });
      res.json(publicSettings(repository));
    } catch (error) {
      console.error(
        'Failed to rotate Bale webhook secret:',
        error instanceof Error ? error.message : 'Unknown error'
      );
      res.status(500).json({ message: 'ساخت کلید وب‌هوک جدید انجام نشد.' });
    }
  });

  return router;
}
