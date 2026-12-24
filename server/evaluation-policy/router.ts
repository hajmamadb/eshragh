import { Router, Request, Response } from 'express';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { openDatabase } from '../database/unified';
import { requireAccess } from '../auth/access-matrix';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';
import { runExpiryReminderScan } from './expiry-dispatcher';
import type {
  AminPaymentRecord,
  DistributorEvalConfig,
  DistributorEvaluationInput,
  EvaluationPolicyConfig,
  ExpiryNotificationSettings,
  PeerReviewSystemConfig,
  RoleManagementMatrixConfig,
  UiContentConfig,
  UserEntityRole,
} from '../../src/types/evaluation-policy';

export function createEvaluationPolicyRouter(
  db: EshraghCoreDatabase = getCoreDatabase()
): Router {
  const router = Router();
  const requireAdmin = requireAccess('admin', () => db);

  // Protect all administrative evaluation & policy routes via central access matrix
  router.use('/config', requireAdmin);
  router.use('/amin-summary', requireAdmin);
  router.use('/amin-payment', requireAdmin);
  router.use('/expiry-settings', requireAdmin);
  router.use('/expiry-reminders', requireAdmin);
  router.use('/renewal-submissions', requireAdmin);
  router.post('/distributor-evaluations', requireAdmin);
  router.put('/peer-review-config', requireAdmin);
  router.put('/ui-content', requireAdmin);
  router.put('/entity-roles', requireAdmin);
  router.delete('/entity-roles/:phone', requireAdmin);
  router.put('/role-matrix', requireAdmin);

  // GET /api/evaluation-policy/config — returns both live Super Admin configs
  router.get('/config', (_req: Request, res: Response) => {
    try {
      const aminPolicy = db.getEvaluationPolicyConfig();
      const distributorPolicy = db.getDistributorEvalConfig();
      res.json({ ok: true, aminPolicy, distributorPolicy });
    } catch (error) {
      sendInternalError(res, error, 'خطا در خواندن تنظیمات ارزیابی', 'EVAL_POLICY');
    }
  });

  // PUT /api/evaluation-policy/config/amin — Super Admin updates Amin 1405 policy
  router.put('/config/amin', (req: Request, res: Response) => {
    try {
      if (!isJsonObject(req.body)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست تنظیمات امین باید JSON معتبر باشد.');
        return;
      }
      const body = req.body as {
        config?: Partial<EvaluationPolicyConfig>;
        updatedBy?: string;
      };
      const payload = body.config ?? (req.body as Partial<EvaluationPolicyConfig>);
      const updatedBy = String(body.updatedBy || 'سوپرادمین');
      const saved = db.saveEvaluationPolicyConfig(payload, updatedBy);
      res.json({ ok: true, aminPolicy: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات سند امین ۱۴۰۵');
    }
  });

  // PUT /api/evaluation-policy/config/distributor — Super Admin updates Distributor policy
  router.put('/config/distributor', (req: Request, res: Response) => {
    try {
      if (!isJsonObject(req.body)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست تنظیمات توزیع‌گری باید JSON معتبر باشد.');
        return;
      }
      const body = req.body as {
        config?: Partial<DistributorEvalConfig>;
        updatedBy?: string;
      };
      const payload = body.config ?? (req.body as Partial<DistributorEvalConfig>);
      const updatedBy = String(body.updatedBy || 'سوپرادمین');
      const saved = db.saveDistributorEvalConfig(payload, updatedBy);
      res.json({ ok: true, distributorPolicy: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات ارزیابی توزیع‌گری');
    }
  });

  // POST /api/evaluation-policy/config/reset — Reset both policies to official 1405 defaults
  router.post('/config/reset', (req: Request, res: Response) => {
    try {
      const updatedBy = String(req.body?.updatedBy || 'سوپرادمین');
      const result = db.resetEvaluationPoliciesToDefaults(updatedBy);
      res.json({ ok: true, ...result });
    } catch (error) {
      sendInternalError(res, error, 'خطا در بازنشانی تنظیمات ارزیابی', 'EVAL_POLICY_API');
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
      sendInternalError(res, error, 'خطا در دریافت لیست ارزیابی‌های محیط', 'EVAL_POLICY_API');
    }
  });

  // POST /api/evaluation-policy/distributor-evaluations — Submit new immutable evaluation
  router.post('/distributor-evaluations', (req: Request, res: Response) => {
    try {
      const input = req.body as DistributorEvaluationInput;
      if (!input || !input.userId || !input.environmentId || !input.environmentTitle) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر، شناسه محیط و عنوان محیط الزامی است.');
        return;
      }
      const record = db.createDistributorEvaluation(input);
      res.status(201).json({ ok: true, item: record });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت ارزیابی محیط توزیع‌گری');
    }
  });

  // GET /api/evaluation-policy/amin-summary — Live Amin 1405 summary & carry-over report
  router.get('/amin-summary', (req: Request, res: Response) => {
    try {
      const userId = req.query.userId ? String(req.query.userId).trim() : undefined;
      const summary = db.computeAmin1405Summary(userId);
      res.json({ ok: true, ...summary });
    } catch (error) {
      sendInternalError(res, error, 'خطا در محاسبه گزارش امین ۱۴۰۵', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/amin-payment — Upsert Amin payment / return status
  router.put('/amin-payment', (req: Request, res: Response) => {
    try {
      const payload = req.body as Partial<AminPaymentRecord> & { userId?: string };
      if (!payload?.userId) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر الزامی است.');
        return;
      }
      const saved = db.upsertAminPayment({ ...payload, userId: payload.userId });
      res.json({ ok: true, item: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت وضعیت پرداخت امین');
    }
  });

  // GET /api/evaluation-policy/expiry-settings — Super Admin expiry reminder config
  router.get('/expiry-settings', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, settings: db.getExpiryNotificationSettings() });
    } catch (error) {
      sendInternalError(res, error, 'خطا در خواندن تنظیمات اطلاع‌رسانی انقضا', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/expiry-settings — Super Admin updates channels & milestones
  router.put('/expiry-settings', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        settings?: Partial<ExpiryNotificationSettings>;
        updatedBy?: string;
      };
      const payload = body.settings ?? (req.body as Partial<ExpiryNotificationSettings>);
      const saved = db.saveExpiryNotificationSettings(payload, String(body.updatedBy || 'سوپرادمین'));
      res.json({ ok: true, settings: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات اطلاع‌رسانی انقضا');
    }
  });

  // POST /api/evaluation-policy/expiry-reminders/run-now — Trigger multi-stage scan now
  router.post('/expiry-reminders/run-now', async (req: Request, res: Response) => {
    try {
      const forceItemId = req.body?.forceItemId ? String(req.body.forceItemId).trim() : undefined;
      const summary = await runExpiryReminderScan({ forceItemId });
      res.json({ ok: true, ...summary });
    } catch (error) {
      sendInternalError(res, error, 'خطا در اجرای ارسال یادآوری‌های انقضا', 'EVAL_POLICY_API');
    }
  });

  // GET /api/evaluation-policy/renewal-submissions — List user status declarations
  router.get('/renewal-submissions', (req: Request, res: Response) => {
    try {
      const reviewStatus = req.query.reviewStatus ? String(req.query.reviewStatus) : undefined;
      const items = db.listRenewalSubmissions(reviewStatus);
      res.json({ ok: true, items, total: items.length });
    } catch (error) {
      sendInternalError(res, error, 'خطا در دریافت درخواست‌های تمدید', 'EVAL_POLICY_API');
    }
  });

  // POST /api/evaluation-policy/renewal-submissions/:id/review — Admin approves/rejects renewal
  router.post('/renewal-submissions/:id/review', (req: Request, res: Response) => {
    try {
      const id = decodeURIComponent(req.params.id || '').trim();
      const body = (req.body || {}) as {
        decision?: 'approved' | 'rejected';
        newValidityDays?: number;
        adminNote?: string;
        reviewerName?: string;
      };
      if (!id || (body.decision !== 'approved' && body.decision !== 'rejected')) {
        sendError(res, 400, 'VALIDATION_ERROR', 'تصمیم معتبر (تأیید یا رد) الزامی است.');
        return;
      }
      const result = db.reviewRenewalSubmission(id, {
        decision: body.decision,
        newValidityDays: body.newValidityDays,
        adminNote: body.adminNote,
        reviewerName: body.reviewerName,
      });
      res.json({ ok: true, ...result });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در بررسی درخواست تمدید');
    }
  });

  // GET /api/evaluation-policy/peer-review-config — Super Admin weighted review & points config
  router.get('/peer-review-config', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, config: db.getPeerReviewSystemConfig() });
    } catch (error) {
      sendInternalError(res, error, 'خطا در خواندن تنظیمات ضرایب ارزیابان', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/peer-review-config — Super Admin updates weights, caps & thresholds
  router.put('/peer-review-config', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        config?: Partial<PeerReviewSystemConfig>;
        updatedBy?: string;
      };
      const payload = body.config ?? (req.body as Partial<PeerReviewSystemConfig>);
      const saved = db.savePeerReviewSystemConfig(payload, String(body.updatedBy || 'سوپرادمین'));
      res.json({ ok: true, config: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره تنظیمات ضرایب ارزیابان');
    }
  });

  // GET /api/evaluation-policy/ui-content — Dynamic UI texts, button labels, logos & charter
  router.get('/ui-content', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, content: db.getUiContentConfig() });
    } catch (error) {
      sendInternalError(res, error, 'خطا در خواندن متون و تنظیمات رابط کاربری', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/ui-content — Developer/Super Admin updates any UI text or label
  router.put('/ui-content', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        content?: Partial<UiContentConfig>;
        updatedBy?: string;
      };
      const payload = body.content ?? (req.body as Partial<UiContentConfig>);
      const saved = db.saveUiContentConfig(payload, String(body.updatedBy || 'دولوپر'));
      res.json({ ok: true, content: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره متون رابط کاربری');
    }
  });

  // GET /api/evaluation-policy/entity-roles — List Developer, General Managers, Official Experts
  router.get('/entity-roles', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, items: db.listUserEntityRoles() });
    } catch (error) {
      sendInternalError(res, error, 'خطا در دریافت موجودیت‌های کاربری', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/entity-roles — Assign Developer / General Manager / Official Expert / Activist
  router.put('/entity-roles', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        phone?: string;
        fullName?: string;
        entityRole?: UserEntityRole;
        note?: string;
        updatedBy?: string;
      };
      if (!body.phone || !body.entityRole) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شماره موبایل و نوع موجودیت کاربری الزامی است.');
        return;
      }
      const item = db.upsertUserEntityRole({
        phone: String(body.phone),
        fullName: body.fullName,
        entityRole: body.entityRole,
        note: body.note,
        updatedBy: body.updatedBy,
      });
      res.json({ ok: true, item });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت موجودیت کاربری');
    }
  });

  // DELETE /api/evaluation-policy/entity-roles/:phone — Reset user back to Activist
  router.delete('/entity-roles/:phone', (req: Request, res: Response) => {
    try {
      const phone = decodeURIComponent(req.params.phone || '').trim();
      const ok = db.deleteUserEntityRole(phone);
      res.json({ ok });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در حذف نقش موجودیت کاربری');
    }
  });

  // GET /api/evaluation-policy/role-matrix — Role Management Permission Matrix
  router.get('/role-matrix', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, matrix: db.getRoleManagementMatrix() });
    } catch (error) {
      sendInternalError(res, error, 'خطا در خواندن ماتریس مجوزهای نقش‌ها', 'EVAL_POLICY_API');
    }
  });

  // PUT /api/evaluation-policy/role-matrix — Developer / GM updates granular permissions
  router.put('/role-matrix', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        matrix?: Partial<RoleManagementMatrixConfig>;
        updatedBy?: string;
      };
      const payload = body.matrix ?? (req.body as Partial<RoleManagementMatrixConfig>);
      const saved = db.saveRoleManagementMatrix(payload, String(body.updatedBy || 'توسعه‌دهنده'));
      res.json({ ok: true, matrix: saved });
    } catch (error) {
      sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ذخیره ماتریس مجوزهای نقش‌ها');
    }
  });

  // GET /api/evaluation-policy/verification-queue-status — Live queue position & estimated wait days
  router.get('/verification-queue-status', (_req: Request, res: Response) => {
    try {
      const uiContent = db.getUiContentConfig();
      const minutesPerReview = Math.max(1, Number(uiContent.queueMinutesPerReview ?? 20));
      const workHoursPerDay = Math.max(1, Number(uiContent.queueWorkHoursPerDay ?? 5));
      const verifiersCount = Math.max(1, Number(uiContent.queueVerifiersCount ?? 2));

      const sqlite = openDatabase();
      const accountRows = sqlite
        .prepare('SELECT activity_json FROM user_accounts_state')
        .all() as Array<{ activity_json?: string }>;

      let totalActivities = 0;
      for (const r of accountRows) {
        try {
          const parsed = JSON.parse(r.activity_json || '{}') as { profileCards?: unknown[] };
          if (Array.isArray(parsed.profileCards)) {
            totalActivities += parsed.profileCards.length;
          }
        } catch {
          // ignore malformed row
        }
      }

      const pendingRow = sqlite
        .prepare("SELECT COUNT(*) as cnt FROM admin_reviews_store WHERE status IN ('pending', 'needs_info')")
        .get() as { cnt?: number } | undefined;
      const pendingItems = Number(pendingRow?.cnt || 0);

      // Ensure realistic >= 1 values when user has just submitted their card
      const safeTotal = Math.max(1, totalActivities);
      const queuePosition = Math.max(1, Math.min(safeTotal, pendingItems > 0 ? pendingItems : safeTotal));
      const dailyCapacityMinutes = workHoursPerDay * 60 * verifiersCount;
      const estimatedDays = Math.max(
        1,
        Math.ceil((queuePosition * minutesPerReview) / Math.max(1, dailyCapacityMinutes))
      );

      res.json({
        ok: true,
        queuePosition,
        totalActivities: safeTotal,
        estimatedDays,
        minutesPerReview,
        workHoursPerDay,
        verifiersCount,
      });
    } catch (error) {
      sendInternalError(res, error, 'خطا در محاسبه نوبت صف بررسی و احراز', 'EVAL_POLICY_API');
    }
  });

  return router;
}
