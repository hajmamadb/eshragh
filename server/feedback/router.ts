import express from 'express';
import {
  FeedbackCreatePayload,
  FeedbackReportPriority,
  FeedbackReportStatus,
} from '../../src/types/feedback';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { requireAccess, resolveCallerIdentity } from '../auth/access-matrix';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';

export function createFeedbackRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): express.Router {
  const router = express.Router();
  const requireUser = requireAccess('authenticated_user', () => db);
  const requireAdmin = requireAccess('admin', () => db);

  router.get('/mine', requireUser, (req, res) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const callerPhoneDigits = String(caller.phone || '').replace(/\D/g, '');
      const all = db.listFeedbackReports({}).reports;
      const mine = all.filter((report) => {
        const rp = String(report.reporterPhone || '').replace(/\D/g, '');
        return Boolean(callerPhoneDigits && rp && rp === callerPhoneDigits);
      });
      res.json({ ok: true, reports: mine });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت تیکت‌ها و پیام‌های پشتیبانی شما.', 'FEEDBACK_MINE');
    }
  });

  router.get('/overview', requireAdmin, (_req, res) => {
    try {
      res.json({
        ok: true,
        overview: db.getUnifiedDatabaseOverview(),
        pagesRegistry: db.listPagesRegistry(),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در خواندن وضعیت دیتابیس.', 'FEEDBACK_OVERVIEW');
    }
  });

  router.get('/', requireAdmin, (req, res) => {
    try {
      const { type, status, pageKey, q } = req.query as {
        type?: string;
        status?: string;
        pageKey?: string;
        q?: string;
      };
      const result = db.listFeedbackReports({ type, status, pageKey, q });
      res.json({
        ok: true,
        reports: result.reports,
        stats: result.stats,
        pagesRegistry: db.listPagesRegistry(),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت لیست گزارش‌ها.', 'FEEDBACK_LIST');
    }
  });

  router.post('/', (req, res) => {
    try {
      if (!isJsonObject(req.body) || typeof req.body.description !== 'string') {
        sendError(res, 400, 'VALIDATION_ERROR', 'متن توضیح گزارش الزامی است.');
        return;
      }
      const payload = req.body as unknown as FeedbackCreatePayload;
      const created = db.createFeedbackReport({
        ...payload,
        userAgent: payload.userAgent || req.get('user-agent') || '',
      });
      res.status(201).json({
        ok: true,
        report: created,
      });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت گزارش در دیتابیس.');
    }
  });

  router.post('/sync-user', (req, res) => {
    try {
      if (!isJsonObject(req.body)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست معتبر نیست.');
        return;
      }
      const body = req.body as {
        userId?: string;
        profile?: Record<string, unknown>;
      };
      if (!body.userId) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر (userId) الزامی است.');
        return;
      }
      const profile = body.profile;
      if (!profile || profile.id !== body.userId) {
        sendError(res, 400, 'VALIDATION_ERROR', 'پروفایل معتبر لازم است.');
        return;
      }
      db.upsertRegisteredUsers([{ profile }]);
      res.json({ ok: true });
    } catch (err) {
      sendInternalError(res, err, 'خطا در همگام‌سازی اطلاعات کاربر.', 'FEEDBACK_SYNC_USER');
    }
  });

  router.get('/:id/screenshot', requireAdmin, (req, res) => {
    try {
      const file = db.getScreenshotFileForReport(req.params.id);
      if (!file) {
        sendError(res, 404, 'NOT_FOUND', 'اسکرین‌شات برای این گزارش یافت نشد.');
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'private, no-store');
      res.sendFile(file.filePath);
    } catch (err) {
      sendInternalError(res, err, 'خطا در بارگذاری تصویر گزارش.', 'FEEDBACK_SCREENSHOT');
    }
  });

  router.get('/:id', requireAdmin, (req, res) => {
    try {
      const detail = db.getFeedbackReportById(req.params.id);
      if (!detail) {
        sendError(res, 404, 'NOT_FOUND', 'گزارش مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, report: detail });
    } catch (err) {
      sendInternalError(res, err, 'خطا در خواندن جزئیات گزارش.', 'FEEDBACK_DETAIL');
    }
  });

  router.patch('/:id', requireAdmin, (req, res) => {
    try {
      if (!isJsonObject(req.body)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست بروزرسانی گزارش معتبر نیست.');
        return;
      }
      const body = req.body as {
        status?: FeedbackReportStatus;
        priority?: FeedbackReportPriority;
        adminNote?: string;
        changedBy?: string;
      };
      const updated = db.updateFeedbackReport(req.params.id, body);
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'گزارش مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, report: updated });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در بروزرسانی وضعیت گزارش.');
    }
  });

  router.delete('/:id', requireAdmin, (req, res) => {
    try {
      const ok = db.deleteFeedbackReport(req.params.id);
      if (!ok) {
        sendError(res, 404, 'NOT_FOUND', 'گزارش مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, deleted: true });
    } catch (err) {
      sendInternalError(res, err, 'خطا در حذف گزارش.', 'FEEDBACK_DELETE');
    }
  });

  return router;
}
