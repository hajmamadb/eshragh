import express from 'express';
import {
  FeedbackCreatePayload,
  FeedbackReportPriority,
  FeedbackReportStatus,
} from '../../src/types/feedback';
import { getCoreDatabase } from '../database/core';

export function createFeedbackRouter(): express.Router {
  const router = express.Router();
  const db = getCoreDatabase();

  router.get('/overview', (_req, res) => {
    try {
      res.json({
        overview: db.getUnifiedDatabaseOverview(),
        pagesRegistry: db.listPagesRegistry(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در خواندن وضعیت دیتابیس.',
      });
    }
  });

  router.get('/', (req, res) => {
    try {
      const { type, status, pageKey, q } = req.query as {
        type?: string;
        status?: string;
        pageKey?: string;
        q?: string;
      };
      const result = db.listFeedbackReports({ type, status, pageKey, q });
      res.json({
        reports: result.reports,
        stats: result.stats,
        pagesRegistry: db.listPagesRegistry(),
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در دریافت لیست گزارش‌ها.',
      });
    }
  });

  router.post('/', (req, res) => {
    try {
      const payload = (req.body || {}) as FeedbackCreatePayload;
      const created = db.createFeedbackReport({
        ...payload,
        userAgent: payload.userAgent || req.get('user-agent') || '',
      });
      res.status(201).json({
        report: created,
      });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در ثبت گزارش در دیتابیس.',
      });
    }
  });

  router.post('/sync-user', (req, res) => {
    try {
      const body = (req.body || {}) as {
        userId?: string;
        phone?: string;
        fullName?: string;
        role?: string;
        province?: string;
        shahkarVerified?: boolean;
        profile?: Record<string, unknown>;
        activity?: Record<string, unknown>;
      };
      if (!body.userId) {
        res.status(400).json({ error: 'userId الزامی است.' });
        return;
      }
      db.syncUserAndActivity({
        userId: body.userId,
        phone: body.phone,
        fullName: body.fullName,
        role: body.role,
        province: body.province,
        shahkarVerified: body.shahkarVerified,
        profile: body.profile,
        activity: body.activity,
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در همگام‌سازی اطلاعات کاربر.',
      });
    }
  });

  router.get('/:id/screenshot', (req, res) => {
    try {
      const file = db.getScreenshotFileForReport(req.params.id);
      if (!file) {
        res.status(404).json({ error: 'اسکرین‌شات برای این گزارش یافت نشد.' });
        return;
      }
      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.sendFile(file.filePath);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در بارگذاری تصویر گزارش.',
      });
    }
  });

  router.get('/:id', (req, res) => {
    try {
      const detail = db.getFeedbackReportById(req.params.id);
      if (!detail) {
        res.status(404).json({ error: 'گزارش مورد نظر یافت نشد.' });
        return;
      }
      res.json({ report: detail });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'خطا در خواندن جزئیات گزارش.',
      });
    }
  });

  router.patch('/:id', (req, res) => {
    try {
      const body = (req.body || {}) as {
        status?: FeedbackReportStatus;
        priority?: FeedbackReportPriority;
        adminNote?: string;
        changedBy?: string;
      };
      const updated = db.updateFeedbackReport(req.params.id, body);
      if (!updated) {
        res.status(404).json({ error: 'گزارش مورد نظر یافت نشد.' });
        return;
      }
      res.json({ report: updated });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در بروزرسانی وضعیت گزارش.',
      });
    }
  });

  router.delete('/:id', (req, res) => {
    try {
      const ok = db.deleteFeedbackReport(req.params.id);
      if (!ok) {
        res.status(404).json({ error: 'گزارش مورد نظر یافت نشد.' });
        return;
      }
      res.json({ deleted: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'خطا در حذف گزارش.',
      });
    }
  });

  return router;
}
