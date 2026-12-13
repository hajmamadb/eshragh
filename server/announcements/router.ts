import express from 'express';
import { getCoreDatabase } from '../database/core';
import { isAuthorizedForSystemAnnouncements } from '../admin/settings-auth';

const USER_ID_MAX_LENGTH = 128;
const ANNOUNCEMENT_ID_MAX_LENGTH = 160;

export function createAnnouncementsRouter(): express.Router {
  const router = express.Router();
  const db = getCoreDatabase();

  router.get('/', (req, res) => {
    const userId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    if (!userId || userId.length > USER_ID_MAX_LENGTH) {
      return res.status(400).json({ message: 'شناسه کاربر معتبر نیست.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      announcements: db.listSystemAnnouncementsForUser(userId),
    });
  });

  router.post('/:id/read', (req, res) => {
    const announcementId = String(req.params.id || '').trim();
    const userId =
      typeof req.body?.userId === 'string' ? req.body.userId.trim() : '';
    if (
      !announcementId ||
      announcementId.length > ANNOUNCEMENT_ID_MAX_LENGTH ||
      !userId ||
      userId.length > USER_ID_MAX_LENGTH
    ) {
      return res.status(400).json({ message: 'شناسه اعلان یا کاربر معتبر نیست.' });
    }
    if (!db.markSystemAnnouncementRead(announcementId, userId)) {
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
    if (!isAuthorizedForSystemAnnouncements(req)) {
      return res.status(401).json({
        message: 'توکن مدیریت معتبر نیست یا TSMS_ADMIN_TOKEN روی سرور تنظیم نشده است.',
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

  router.post('/', (req, res) => {
    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    if (!title || title.length > 120 || !body || body.length > 4000) {
      return res.status(400).json({
        message: 'عنوان (حداکثر ۱۲۰ نویسه) و متن پیام (حداکثر ۴۰۰۰ نویسه) الزامی است.',
      });
    }
    try {
      const announcement = db.createSystemAnnouncement(title, body);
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
