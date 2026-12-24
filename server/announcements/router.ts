import express from 'express';
import { getCoreDatabase } from '../database/core';
import type {
  EshraghCoreDatabase,
  SystemAnnouncementAudienceCriteria,
} from '../database/core';
import {
  isAuthorizedForSystemAnnouncements,
  isSystemAdminRegistryConfigured,
} from '../admin/settings-auth';
import { getAuthenticatedAppPhone } from '../auth-sessions';
import { sendError, sendInternalError } from '../http/response';

const USER_ID_MAX_LENGTH = 128;
const ANNOUNCEMENT_ID_MAX_LENGTH = 160;
const AUDIENCE_FIELDS = [
  'roles',
  'specialties',
  'skills',
  'tendencies',
  'provinces',
] as const;

function isSameOriginRequest(req: express.Request): boolean {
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

function parseAudienceCriteria(value: unknown): SystemAnnouncementAudienceCriteria | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const input = value as Record<string, unknown>;
  if (input.mode !== 'all' && input.mode !== 'filtered') return null;
  const criteria: SystemAnnouncementAudienceCriteria = {
    mode: input.mode,
    roles: [],
    specialties: [],
    skills: [],
    tendencies: [],
    provinces: [],
  };
  for (const field of AUDIENCE_FIELDS) {
    const values = input[field] ?? [];
    if (
      !Array.isArray(values) ||
      values.length > 50 ||
      values.some(
        (item) => typeof item !== 'string' || !item.trim() || item.trim().length > 100
      )
    ) {
      return null;
    }
    criteria[field] = Array.from(new Set(values.map((item) => (item as string).trim())));
  }
  return criteria;
}

export function createAnnouncementsRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();

  router.get('/', (req, res) => {
    try {
      const phone = getAuthenticatedAppPhone(req, db);
      const authenticatedUserId = phone ? db.getSystemAnnouncementUserIdByPhone(phone) : null;
      const requestedUserId =
        typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
      const userId = authenticatedUserId || requestedUserId;
      if (!userId || userId.length > USER_ID_MAX_LENGTH) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر معتبر نیست.');
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        announcements: db.listSystemAnnouncementsForUser(userId, Boolean(authenticatedUserId)),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در خواندن اطلاعیه‌های سامانه.', 'ANNOUNCEMENTS_LIST');
    }
  });

  router.post('/:id/read', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return sendError(res, 403, 'FORBIDDEN', 'مبدأ درخواست معتبر نیست.');
    }
    const announcementId = String(req.params.id || '').trim();
    const phone = getAuthenticatedAppPhone(req, db);
    const userId = phone ? db.getSystemAnnouncementUserIdByPhone(phone) : null;
    if (
      !announcementId ||
      announcementId.length > ANNOUNCEMENT_ID_MAX_LENGTH ||
      !userId ||
      userId.length > USER_ID_MAX_LENGTH
    ) {
      return sendError(
        res,
        401,
        'AUTH_REQUIRED',
        'برای ثبت وضعیت خواندن، دوباره وارد سامانه شوید.'
      );
    }
    try {
      if (!db.markSystemAnnouncementRead(announcementId, userId, true)) {
        return sendError(res, 404, 'NOT_FOUND', 'اعلان پیدا نشد.');
      }
      return res.json({ ok: true });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ثبت وضعیت خواندن اعلان.', 'ANNOUNCEMENTS_READ');
    }
  });

  router.post('/:id/dismiss', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return sendError(res, 403, 'FORBIDDEN', 'مبدأ درخواست معتبر نیست.');
    }
    const announcementId = String(req.params.id || '').trim();
    const phone = getAuthenticatedAppPhone(req, db);
    const userId = phone ? db.getSystemAnnouncementUserIdByPhone(phone) : null;
    if (
      !announcementId ||
      announcementId.length > ANNOUNCEMENT_ID_MAX_LENGTH ||
      !userId ||
      userId.length > USER_ID_MAX_LENGTH
    ) {
      return sendError(
        res,
        401,
        'AUTH_REQUIRED',
        'برای حذف اعلان، دوباره وارد سامانه شوید.'
      );
    }
    try {
      if (!db.dismissSystemAnnouncement(announcementId, userId, true)) {
        return sendError(res, 404, 'NOT_FOUND', 'اعلان پیدا نشد.');
      }
      return res.json({ ok: true });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در حذف اعلان.', 'ANNOUNCEMENTS_DISMISS');
    }
  });

  return router;
}

export function createAdminAnnouncementsRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();

  router.use((req, res, next) => {
    if (!isSystemAdminRegistryConfigured(db)) {
      return sendError(
        res,
        503,
        'SERVICE_UNAVAILABLE',
        'مدیر ریشه در پایگاه داده ثبت نشده است؛ SYSTEM_ADMIN_PHONES را در محیط سرور تنظیم و backend را راه‌اندازی مجدد کنید.'
      );
    }
    if (!isAuthorizedForSystemAnnouncements(req, db)) {
      return sendError(
        res,
        401,
        'AUTH_REQUIRED',
        'نشست ورود معتبر مدیر پیدا نشد یا این حساب مجوز انتشار پیام ندارد.'
      );
    }
    return next();
  });

  router.get('/', (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({
        announcements: db.listSystemAnnouncementsForAdmin(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در خواندن فهرست پیام‌های عمومی.', 'ADMIN_ANNOUNCEMENTS_LIST');
    }
  });

  router.get('/audience-options', (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ options: db.getSystemAnnouncementAudienceOptions() });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در خواندن گزینه‌های مخاطبان.', 'ADMIN_ANNOUNCEMENTS_AUDIENCE');
    }
  });

  router.post('/audience-preview', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return sendError(res, 403, 'FORBIDDEN', 'مبدأ درخواست معتبر نیست.');
    }
    const audience = parseAudienceCriteria(req.body?.audience);
    if (!audience) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'فیلترهای مخاطبان معتبر نیستند.');
    }
    try {
      return res.json({
        recipientCount: db.countSystemAnnouncementAudience(audience),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در محاسبه تعداد مخاطبان.', 'ADMIN_ANNOUNCEMENTS_PREVIEW');
    }
  });

  router.post('/', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return sendError(res, 403, 'FORBIDDEN', 'مبدأ درخواست معتبر نیست.');
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const audience = parseAudienceCriteria(req.body?.audience);
    const sendViaBale = req.body?.sendViaBale === true;
    if (!title || title.length > 120 || !body || body.length > 4000) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'عنوان (حداکثر ۱۲۰ نویسه) و متن پیام (حداکثر ۴۰۰۰ نویسه) الزامی است.'
      );
    }
    if (!audience) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'فیلترهای مخاطبان معتبر نیستند.');
    }
    try {
      const announcement = db.createSystemAnnouncement(
        title,
        body,
        audience,
        sendViaBale
      );
      return res.status(201).json({ announcement });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'انتشار پیام عمومی انجام نشد.',
        'ADMIN_ANNOUNCEMENTS_CREATE'
      );
    }
  });

  return router;
}
