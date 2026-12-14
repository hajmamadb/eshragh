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
    const phone = getAuthenticatedAppPhone(req, db);
    const authenticatedUserId = phone ? db.getSystemAnnouncementUserIdByPhone(phone) : null;
    const requestedUserId =
      typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const userId = authenticatedUserId || requestedUserId;
    if (!userId || userId.length > USER_ID_MAX_LENGTH) {
      return res.status(400).json({ message: 'شناسه کاربر معتبر نیست.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      announcements: db.listSystemAnnouncementsForUser(userId, Boolean(authenticatedUserId)),
    });
  });

  router.post('/:id/read', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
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
      return res.status(401).json({ message: 'برای ثبت وضعیت خواندن، دوباره وارد سامانه شوید.' });
    }
    if (!db.markSystemAnnouncementRead(announcementId, userId, true)) {
      return res.status(404).json({ message: 'اعلان پیدا نشد.' });
    }
    return res.json({ ok: true });
  });

  router.post('/:id/dismiss', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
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
      return res.status(401).json({ message: 'برای حذف اعلان، دوباره وارد سامانه شوید.' });
    }
    if (!db.dismissSystemAnnouncement(announcementId, userId, true)) {
      return res.status(404).json({ message: 'اعلان پیدا نشد.' });
    }
    return res.json({ ok: true });
  });

  return router;
}

export function createAdminAnnouncementsRouter(): express.Router {
  const router = express.Router();
  const db = getCoreDatabase();

  router.use((req, res, next) => {
    if (!isSystemAdminRegistryConfigured(db)) {
      return res.status(503).json({
        message: 'مدیر ریشه در پایگاه داده ثبت نشده است؛ SYSTEM_ADMIN_PHONES را در محیط سرور تنظیم و backend را راه‌اندازی مجدد کنید.',
      });
    }
    if (!isAuthorizedForSystemAnnouncements(req, db)) {
      return res.status(401).json({
        message: 'نشست ورود معتبر مدیر پیدا نشد یا این حساب مجوز انتشار پیام ندارد.',
      });
    }
    return next();
  });

  router.get('/', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      announcements: db.listSystemAnnouncementsForAdmin(),
    });
  });

  router.get('/audience-options', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ options: db.getSystemAnnouncementAudienceOptions() });
  });

  router.post('/audience-preview', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
    }
    const audience = parseAudienceCriteria(req.body?.audience);
    if (!audience) {
      return res.status(400).json({ message: 'فیلترهای مخاطبان معتبر نیستند.' });
    }
    return res.json({
      recipientCount: db.countSystemAnnouncementAudience(audience),
    });
  });

  router.post('/', (req, res) => {
    if (!isSameOriginRequest(req)) {
      return res.status(403).json({ message: 'مبدأ درخواست معتبر نیست.' });
    }
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const audience = parseAudienceCriteria(req.body?.audience);
    const sendViaBale = req.body?.sendViaBale === true;
    if (!title || title.length > 120 || !body || body.length > 4000) {
      return res.status(400).json({
        message: 'عنوان (حداکثر ۱۲۰ نویسه) و متن پیام (حداکثر ۴۰۰۰ نویسه) الزامی است.',
      });
    }
    if (!audience) {
      return res.status(400).json({ message: 'فیلترهای مخاطبان معتبر نیستند.' });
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
      console.error(
        'Could not publish system announcement.',
        error instanceof Error ? error.message : 'Unknown error'
      );
      return res.status(500).json({ message: 'انتشار پیام عمومی انجام نشد.' });
    }
  });

  return router;
}
