import { Router, Request, Response } from 'express';
import { getCoreDatabase } from '../database/core';
import type {
  AminPaymentRecord,
  DistributorEvalConfig,
  DistributorEvaluationInput,
  EvaluationPolicyConfig,
} from '../../src/types/evaluation-policy';

export function createEvaluationPolicyRouter(): Router {
  const router = Router();
  const db = getCoreDatabase();

  // GET /api/evaluation-policy/config — returns both live Super Admin configs
  router.get('/config', (_req: Request, res: Response) => {
    try {
      const aminPolicy = db.getEvaluationPolicyConfig();
      const distributorPolicy = db.getDistributorEvalConfig();
      res.json({ ok: true, aminPolicy, distributorPolicy });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در خواندن تنظیمات ارزیابی',
      });
    }
  });

  // PUT /api/evaluation-policy/config/amin — Super Admin updates Amin 1405 policy
  router.put('/config/amin', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        config?: Partial<EvaluationPolicyConfig>;
        updatedBy?: string;
      };
      const payload = body.config ?? (req.body as Partial<EvaluationPolicyConfig>);
      const updatedBy = String(body.updatedBy || 'سوپرادمین');
      const saved = db.saveEvaluationPolicyConfig(payload, updatedBy);
      res.json({ ok: true, aminPolicy: saved });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات سند امین ۱۴۰۵',
      });
    }
  });

  // PUT /api/evaluation-policy/config/distributor — Super Admin updates Distributor policy
  router.put('/config/distributor', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        config?: Partial<DistributorEvalConfig>;
        updatedBy?: string;
      };
      const payload = body.config ?? (req.body as Partial<DistributorEvalConfig>);
      const updatedBy = String(body.updatedBy || 'سوپرادمین');
      const saved = db.saveDistributorEvalConfig(payload, updatedBy);
      res.json({ ok: true, distributorPolicy: saved });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات ارزیابی توزیع‌گری',
      });
    }
  });

  // POST /api/evaluation-policy/config/reset — Reset both policies to official 1405 defaults
  router.post('/config/reset', (req: Request, res: Response) => {
    try {
      const updatedBy = String(req.body?.updatedBy || 'سوپرادمین');
      const result = db.resetEvaluationPoliciesToDefaults(updatedBy);
      res.json({ ok: true, ...result });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در بازنشانی تنظیمات ارزیابی',
      });
    }
  });

  // GET /api/evaluation-policy/distributor-evaluations — Bank (admin) or History (userView=true)
  router.get('/distributor-evaluations', (req: Request, res: Response) => {
    try {
      const q = req.query;
      const userView = String(q.userView || '').toLowerCase() === 'true';
      const minScore =
        q.minScore !== undefined && String(q.minScore).trim() !== ''
          ? Number(q.minScore)
          : undefined;
      const maxScore =
        q.maxScore !== undefined && String(q.maxScore).trim() !== ''
          ? Number(q.maxScore)
          : undefined;

      const items = db.listDistributorEvaluations(
        {
          userId: q.userId ? String(q.userId).trim() : undefined,
          userPhone: q.userPhone ? String(q.userPhone).trim() : undefined,
          userName: q.userName ? String(q.userName).trim() : undefined,
          nationalCode: q.nationalCode ? String(q.nationalCode).trim() : undefined,
          status:
            q.status === 'latest' || q.status === 'archived' || q.status === 'all'
              ? q.status
              : 'all',
          envType: q.envType ? String(q.envType).trim() : undefined,
          topic: q.topic ? String(q.topic).trim() : undefined,
          envUrl: q.envUrl ? String(q.envUrl).trim() : undefined,
          minScore,
          maxScore,
          fromDate: q.fromDate ? String(q.fromDate).trim() : undefined,
          toDate: q.toDate ? String(q.toDate).trim() : undefined,
        },
        userView
      );
      res.json({ ok: true, items, total: items.length });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در دریافت لیست ارزیابی‌های محیط',
      });
    }
  });

  // POST /api/evaluation-policy/distributor-evaluations — Submit new immutable evaluation
  router.post('/distributor-evaluations', (req: Request, res: Response) => {
    try {
      const input = req.body as DistributorEvaluationInput;
      if (!input || !input.userId || !input.environmentId || !input.environmentTitle) {
        res.status(400).json({
          ok: false,
          error: 'شناسه کاربر، شناسه محیط و عنوان محیط الزامی است.',
        });
        return;
      }
      const record = db.createDistributorEvaluation(input);
      res.status(201).json({ ok: true, item: record });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در ثبت ارزیابی محیط توزیع‌گری',
      });
    }
  });

  // GET /api/evaluation-policy/amin-summary — Live Amin 1405 summary & carry-over report
  router.get('/amin-summary', (req: Request, res: Response) => {
    try {
      const userId = req.query.userId ? String(req.query.userId).trim() : undefined;
      const summary = db.computeAmin1405Summary(userId);
      res.json({ ok: true, ...summary });
    } catch (error) {
      res.status(500).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در محاسبه گزارش امین ۱۴۰۵',
      });
    }
  });

  // PUT /api/evaluation-policy/amin-payment — Upsert Amin payment / return status
  router.put('/amin-payment', (req: Request, res: Response) => {
    try {
      const payload = req.body as Partial<AminPaymentRecord> & { userId?: string };
      if (!payload?.userId) {
        res.status(400).json({ ok: false, error: 'شناسه کاربر الزامی است.' });
        return;
      }
      const saved = db.upsertAminPayment({ ...payload, userId: payload.userId });
      res.json({ ok: true, item: saved });
    } catch (error) {
      res.status(400).json({
        ok: false,
        error: error instanceof Error ? error.message : 'خطا در ثبت وضعیت پرداخت امین',
      });
    }
  });

  return router;
}
