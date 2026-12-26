import express from 'express';
import {
  AccountConflict,
  AccountStatePatch,
  EshraghCoreDatabase,
  getCoreDatabase,
} from '../database/core';
import { getAuthenticatedAppPhone } from '../auth-sessions';
import {
  requireAccess,
  requireAccountOwnership,
  resolveCallerIdentity,
} from '../auth/access-matrix';
import { sendError, sendInternalError } from '../http/response';
import { isJsonObject } from '../http/validation';

const ALLOWED_GLOBAL_KEYS = new Set<string>(['custom_role_bank']);

export function createStateRouter(db: EshraghCoreDatabase = getCoreDatabase()): express.Router {
  const router = express.Router();

  const resolveEffectiveEvalScopeKey = (req: express.Request, raw?: string): string => {
    const trimmed = String(raw || '').trim();
    const digits = trimmed.replace(/\D/g, '');
    if (digits.length >= 10) return trimmed;
    const caller = resolveCallerIdentity(req, db);
    return caller.phone || trimmed;
  };

  const requireAppSession = requireAccess('authenticated_user', () => db);
  const requireSystemAdmin = requireAccess('admin', () => db);
  const requireOwnerOrAdmin = requireAccountOwnership(() => db);

  router.use('/global', requireAppSession);
  router.use('/global/admin-reviews', requireSystemAdmin);
  router.use('/global/kv', requireSystemAdmin);
  router.use('/account', requireAppSession);
  router.use('/admin', requireSystemAdmin);

  // Global state hydration: registered users directory, admin reviews, skill evaluations, custom role bank
  router.get('/global', (_req, res) => {
    try {
      const registeredUsers = db.listRegisteredUsers();
      const adminReviews = db.getAdminReviews();
      const skillEvaluations = db.getSkillEvaluations();
      const customRoleBank = db.getGlobalStateKey('custom_role_bank');
      res.json({
        registeredUsers,
        adminReviews,
        skillEvaluations,
        customRoleBank,
        syncedAt: new Date().toISOString(),
      });
    } catch (error) {
      sendInternalError(res, error, 'خطا در دریافت داده‌های سراسری از دیتابیس.', 'STATE_API');
    }
  });

  // Upsert registered user directory entries into SQLite
  router.put('/global/registered-users', (req, res) => {
    try {
      const body = (req.body || {}) as {
        users?: Array<{ profile: Record<string, unknown>; passwordMock?: string }>;
      };
      if (!Array.isArray(body.users)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'فهرست کاربران نامعتبر است.');
      }
      const savedCount = db.upsertRegisteredUsers(body.users);
      return res.json({ ok: true, savedCount });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره فهرست کاربران در دیتابیس.', 'STATE_API');
    }
  });

  // Persist admin verification review decisions & audit notes into SQLite
  router.put('/global/admin-reviews', (req, res) => {
    try {
      const body = (req.body || {}) as {
        store?: Record<string, unknown>;
        actor?: string;
      };
      if (!body.store || typeof body.store !== 'object') {
        return sendError(res, 400, 'VALIDATION_ERROR', 'داده‌های بررسی مدیریت نامعتبر است.');
      }
      const savedCount = db.saveAdminReviews(body.store, body.actor);
      return res.json({ ok: true, savedCount });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره وضعیت‌های احراز مدیریت در دیتابیس.', 'STATE_API');
    }
  });

  // Persist allowed global operational key-value settings (e.g., custom_role_bank)
  router.put('/global/kv/:key', (req, res) => {
    try {
      const key = String(req.params.key || '').trim();
      if (!ALLOWED_GLOBAL_KEYS.has(key)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'کلید تنظیمات مجاز نیست.');
      }
      const body = (req.body || {}) as { value?: unknown };
      db.setGlobalStateKey(key, body.value ?? null);
      return res.json({ ok: true, key });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره تنظیمات سراسری در دیتابیس.', 'STATE_API');
    }
  });

  // Full account hydration across devices/browsers (strict ownership or authorized admin)
  router.get('/account/:scopeKey', requireOwnerOrAdmin, (req, res) => {
    try {
      const scopeKey = String(req.params.scopeKey || '').trim();
      const state = db.getAccountState(scopeKey);
      const verifiedPhone = getAuthenticatedAppPhone(req, db);
      if (state && verifiedPhone) {
        db.ensureRecentConfirmedRoleNotifications(scopeKey, verifiedPhone);
      }
      return res.json({
        ok: true,
        found: Boolean(state),
        accountRevision: state?.accountRevision ?? null,
        state,
      });
    } catch (error) {
      return sendInternalError(
        res,
        error,
        'خطا در دریافت اطلاعات حساب کاربری از دیتابیس.',
        'STATE_ACCOUNT_GET'
      );
    }
  });

  // Partial write-through persistence for any user/operational domain (strict ownership + atomic revision)
  router.patch('/account/:scopeKey', requireOwnerOrAdmin, (req, res) => {
    try {
      const scopeKey = String(req.params.scopeKey || '').trim();
      if (!isJsonObject(req.body)) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'بدنه درخواست بروزرسانی حساب باید JSON معتبر باشد.');
      }
      const patch = req.body as AccountStatePatch;
      const updated = db.upsertAccountState(
        scopeKey,
        patch,
        getAuthenticatedAppPhone(req, db) || undefined
      );
      return res.json({
        ok: true,
        accountScopeKey: updated.accountScopeKey,
        accountRevision: updated.accountRevision,
        updatedAt: updated.updatedAt,
      });
    } catch (error) {
      if (error instanceof AccountConflict || (error instanceof Error && error.message.includes('UNIQUE constraint failed'))) {
        return sendError(
          res,
          409,
          'ACCOUNT_VERSION_CONFLICT',
          'نسخه اطلاعات حساب روی سرور تغییر کرده است؛ لطفاً همگام‌سازی مجدد انجام شود.'
        );
      }
      return sendInternalError(
        res,
        error,
        'خطا در ذخیره اطلاعات کاربری و کارکردی در دیتابیس.',
        'STATE_ACCOUNT_PATCH'
      );
    }
  });

  // Admin dashboard real users + activities + saved reviews straight from SQLite
  router.get('/admin/dossiers-data', (_req, res) => {
    try {
      const data = db.listAdminDossiersData();
      return res.json({
        ...data,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت پرونده کاربران از دیتابیس.', 'STATE_API');
    }
  });

  // Admin Users Directory straight from SQLite
  router.get('/admin/users', (_req, res) => {
    try {
      const data = db.listAdminUsersDirectory();
      return res.json({
        ...data,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت لیست کاربران از دیتابیس.', 'STATE_API');
    }
  });

  // Stage 2: Skill Evaluations & Grading (A / B / C / D) straight from SQLite
  router.get('/admin/evaluations', (_req, res) => {
    try {
      const evaluations = db.getSkillEvaluations();
      return res.json({
        evaluations,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت سطح‌بندی مهارت‌ها از دیتابیس.', 'STATE_API');
    }
  });

  router.put('/admin/evaluations/:itemId', (req, res) => {
    try {
      const itemId = decodeURIComponent(req.params.itemId || '').trim();
      const body = (req.body || {}) as {
        cardId?: string;
        userId?: string;
        userPhone?: string;
        skillName?: string;
        activityTitle?: string;
        grade?: string;
        scorePercent?: number | null;
        rubricVersion?: 1 | 2;
        criteriaScores?: Record<string, number>;
        evaluatorNote?: string;
        evaluatedBy?: string;
      };
      if (!itemId || !body.grade) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه مهارت و سطح ارزیابی الزامی است.');
      }
      const evaluation = db.upsertSkillEvaluation(itemId, {
        ...body,
        grade: body.grade,
      });
      return res.json({ ok: true, evaluation });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در ذخیره ارزیابی و سطح‌بندی مهارت در دیتابیس.', 'STATE_API');
    }
  });

  // Admin: trigger pre-expiry renewal reminder across In-App, SMS, and Social Bot channels
  router.post('/admin/evaluations/:itemId/send-reminder', (req, res) => {
    try {
      const itemId = decodeURIComponent(req.params.itemId || '').trim();
      const body = (req.body || {}) as { triggeredBy?: string };
      if (!itemId) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه مهارت الزامی است.');
      }
      const result = db.sendPreExpiryReminder(itemId, body.triggeredBy || 'مدیر سیستم');
      return res.json({ ok: true, ...result });
    } catch (error) {
      return sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ارسال یادآوری استمرار فعالیت.');
    }
  });

  // User: respond with 3-state status (completed / renew / unsure) or legacy yes / no
  router.post('/evaluations/:itemId/respond', (req, res) => {
    try {
      const itemId = decodeURIComponent(req.params.itemId || '').trim();
      const body = (req.body || {}) as {
        response?: 'yes' | 'no' | 'completed' | 'renew' | 'unsure';
        continuationNote?: string;
        continuationLink?: string;
        evidenceLinks?: string[];
        actorName?: string;
      };
      const validResponses = new Set(['yes', 'no', 'completed', 'renew', 'unsure']);
      if (!itemId || !body.response || !validResponses.has(body.response)) {
        return res
          .status(400)
          .json({ error: 'پاسخ معتبر برای تعیین وضعیت فعالیت الزامی است.' });
      }
      const result = db.respondToSkillRenewal(itemId, {
        response: body.response,
        continuationNote: body.continuationNote,
        continuationLink: body.continuationLink,
        evidenceLinks: body.evidenceLinks,
        actorName: body.actorName,
      });
      return res.json({ ok: true, ...result });
    } catch (error) {
      return sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت پاسخ وضعیت فعالیت.');
    }
  });

  // List multi-channel validity & renewal notifications (for user or admin)
  router.get('/notifications', (req, res) => {
    try {
      const userId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
      const phone = typeof req.query.phone === 'string' ? req.query.phone : undefined;
      const itemId = typeof req.query.itemId === 'string' ? req.query.itemId : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : undefined;
      const notifications = db.listRenewalNotifications({ userId, phone, itemId, limit });
      return res.json({ notifications, generatedAt: new Date().toISOString() });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت اعلان‌های اعتبار فعالیت.', 'STATE_API');
    }
  });

  router.post('/notifications/:id/dismiss', (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id || '').trim();
      const ok = db.dismissRenewalNotification(id);
      return res.json({ ok });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در بستن اعلان.', 'STATE_API');
    }
  });

  router.post('/notifications/:id/read', (req, res) => {
    try {
      const id = decodeURIComponent(req.params.id || '').trim();
      const phone = getAuthenticatedAppPhone(req, db);
      if (!phone) {
        return sendError(res, 401, 'AUTH_REQUIRED', 'برای ثبت خواندن اعلان، دوباره وارد شوید.');
      }
      const ok = db.markRenewalNotificationRead(id, phone);
      return res.json({ ok });
    } catch (error) {
      return sendInternalError(res, error, 'ثبت خواندن اعلان انجام نشد.', 'STATE_API');
    }
  });

  // Delete a user account from SQLite (Admin action)
  router.delete('/admin/users/:scopeKey', (req, res) => {
    try {
      const scopeKey = decodeURIComponent(req.params.scopeKey || '').trim();
      if (!scopeKey) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کاربر نامعتبر است.');
      }
      const deleted = db.deleteUserAccountByScope(scopeKey);
      if (!deleted) {
        return sendError(res, 404, 'NOT_FOUND', 'کاربر مورد نظر در دیتابیس یافت نشد.');
      }
      return res.json({ ok: true, scopeKey });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در حذف حساب کاربری از دیتابیس.', 'STATE_API');
    }
  });

  // Lightweight read of official admin verification decisions (Stage 1) so user dashboards stay in sync
  router.get('/admin-reviews', (_req, res) => {
    try {
      return res.json({ adminReviews: db.getAdminReviews(), generatedAt: new Date().toISOString() });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت وضعیت احراز از دیتابیس.', 'STATE_API');
    }
  });

  // Public Explore feed straight from real SQLite users & published activity cards
  router.get('/explore-feed', (_req, res) => {
    try {
      const entries = db.listPublicExploreFeed();
      const profiles = db.listPublicExploreProfiles();
      const savesByCardId = db.getExploreSavesByCardId();
      const rawReviews = db.getAdminReviews() as Record<string, { status?: string }>;
      const reviewStatuses: Record<string, string> = {};
      for (const [k, v] of Object.entries(rawReviews || {})) {
        if (v && typeof v.status === 'string') {
          reviewStatuses[k] = v.status;
        }
      }
      const skillEvaluations = db.getSkillEvaluations();
      const peerEvaluations = db.listExplorePeerEvaluations();
      return res.json({
        entries,
        profiles,
        savesByCardId,
        reviewStatuses,
        skillEvaluations,
        peerEvaluations,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت فید اکسپلور از دیتابیس.', 'STATE_API');
    }
  });

  // List all 4-component peer evaluations submitted by users in Explore (for Admin Evaluation Desk)
  router.get('/explore-evaluations', (_req, res) => {
    try {
      const grouped = db.listExplorePeerEvaluations();
      const evaluations = Object.values(grouped)
        .flat()
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
      return res.json({
        evaluations,
        grouped,
        totalCount: evaluations.length,
        generatedAt: new Date().toISOString(),
      });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت ارزیابی‌های کاربران از دیتابیس.', 'STATE_API');
    }
  });

  // Record a weighted peer/evaluator review for a product, environment, activity, or user
  router.post('/explore-evaluations', (req, res) => {
    try {
      const body = (req.body || {}) as {
        targetType?: string;
        targetId?: string;
        targetTitle?: string;
        activityItemId?: string;
        ownerUsername?: string;
        evaluatorScopeKey?: string;
        evaluatorUserId?: string;
        evaluatorName?: string;
        evaluatorUsername?: string;
        reviewBox?: 'evaluator' | 'public';
        roleTag?: string;
        scores?: {
          quantity?: number;
          quality?: number;
          content?: number;
          environment?: number;
        };
        note?: string;
      };

      if (
        body.targetType !== 'product' &&
        body.targetType !== 'environment' &&
        body.targetType !== 'activity' &&
        body.targetType !== 'user'
      ) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'نوع آیتم ارزیابی (محصول، محیط، فعالیت یا فرد) معتبر نیست.');
      }
      if (!body.targetId || !body.targetTitle) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'شناسه و عنوان آیتم ارزیابی الزامی است.');
      }
      if (!body.evaluatorScopeKey || !body.evaluatorName) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'مشخصات ارزیاب برای ثبت ارزیابی الزامی است.');
      }
      if (!body.scores || typeof body.scores !== 'object') {
        return sendError(res, 400, 'VALIDATION_ERROR', 'امتیاز مولفه‌های چهارگانه الزامی است.');
      }

      const evaluation = db.upsertExplorePeerEvaluation({
        targetType: body.targetType,
        targetId: String(body.targetId),
        targetTitle: String(body.targetTitle),
        activityItemId: body.activityItemId,
        ownerUsername: body.ownerUsername,
        evaluatorScopeKey: resolveEffectiveEvalScopeKey(req, String(body.evaluatorScopeKey)),
        evaluatorUserId: body.evaluatorUserId,
        evaluatorName: String(body.evaluatorName),
        evaluatorUsername: body.evaluatorUsername,
        reviewBox: body.reviewBox === 'evaluator' ? 'evaluator' : 'public',
        roleTag: body.roleTag,
        scores: {
          quantity: Number(body.scores.quantity ?? 0),
          quality: Number(body.scores.quality ?? 0),
          content: Number(body.scores.content ?? 0),
          environment: Number(body.scores.environment ?? 0),
        },
        note: body.note,
      });

      const allGrouped = db.listExplorePeerEvaluations();
      const targetKey = `${evaluation.targetType}:${evaluation.targetId}`;
      return res.json({
        ok: true,
        evaluation,
        evaluationsForTarget: allGrouped[targetKey] || [evaluation],
      });
    } catch (error) {
      return sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت ارزیابی در دیتابیس.');
    }
  });

  // Add a threaded comment under an evaluator's critique
  router.post('/explore-evaluations/:reviewId/comments', (req, res) => {
    try {
      const reviewId = decodeURIComponent(req.params.reviewId || '').trim();
      const body = (req.body || {}) as {
        authorScopeKey?: string;
        authorUserId?: string;
        authorName?: string;
        body?: string;
      };
      if (!reviewId || !body.authorScopeKey || !body.authorName || !body.body?.trim()) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'مشخصات نویسنده و متن دیدگاه الزامی است.');
      }
      const result = db.addPeerReviewComment(reviewId, {
        authorScopeKey: String(body.authorScopeKey),
        authorUserId: body.authorUserId,
        authorName: String(body.authorName),
        body: String(body.body),
      });
      return res.json({ ok: true, ...result });
    } catch (error) {
      return sendError(res, 400, 'VALIDATION_ERROR', error instanceof Error ? error.message : 'خطا در ثبت دیدگاه روی نقد.');
    }
  });

  // Veto / Reject an evaluation (Official Expert/GM/Developer on ANY review; Grade-A activist on public)
  router.post('/explore-evaluations/:reviewId/veto', (req, res) => {
    try {
      const reviewId = decodeURIComponent(req.params.reviewId || '').trim();
      const body = (req.body || {}) as {
        vetoed?: boolean;
        vetoMode?: 'exclude_from_avg' | 'rejected' | 'none';
        actorScopeKey?: string;
        actorUserId?: string;
        actorName?: string;
        reason?: string;
      };
      if (!reviewId || !body.actorScopeKey || !body.actorName) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'مشخصات ارزیاب یا کارشناس برای وتو الزامی است.');
      }
      const resVeto = db.vetoPeerEvaluation(reviewId, {
        vetoed: body.vetoed !== false,
        vetoMode: body.vetoMode,
        actorScopeKey: resolveEffectiveEvalScopeKey(req, String(body.actorScopeKey)),
        actorUserId: body.actorUserId,
        actorName: String(body.actorName),
        reason: body.reason,
      });
      const allGrouped = db.listExplorePeerEvaluations();
      return res.json({
        ok: true,
        targetKey: resVeto.targetKey,
        evaluationsForTarget: allGrouped[resVeto.targetKey] || [],
      });
    } catch (error) {
      return sendError(res, 403, 'FORBIDDEN', error instanceof Error ? error.message : 'خطا در اجرای وتو.');
    }
  });

  // Official Expert / General Manager / Developer: Meta-evaluate (audit) an existing evaluation
  router.post('/explore-evaluations/:reviewId/audit', (req, res) => {
    try {
      const reviewId = decodeURIComponent(req.params.reviewId || '').trim();
      const body = (req.body || {}) as {
        auditorScopeKey?: string;
        auditorUserId?: string;
        auditorName?: string;
        accuracyScore?: number;
        verdict?: 'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected';
        note?: string;
      };
      if (!reviewId || !body.auditorScopeKey || !body.auditorName || !body.verdict) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'مشخصات کارشناس رسمی و نتیجه بررسی الزامی است.');
      }
      const result = db.auditPeerEvaluation(reviewId, {
        auditorScopeKey: resolveEffectiveEvalScopeKey(req, String(body.auditorScopeKey)),
        auditorUserId: body.auditorUserId,
        auditorName: String(body.auditorName),
        accuracyScore: Number(body.accuracyScore ?? 80),
        verdict: body.verdict,
        note: body.note,
      });
      const allGrouped = db.listExplorePeerEvaluations();
      return res.json({
        ok: true,
        audit: result.audit,
        targetKey: result.targetKey,
        evaluationsForTarget: allGrouped[result.targetKey] || [],
      });
    } catch (error) {
      return sendError(res, 403, 'FORBIDDEN', error instanceof Error ? error.message : 'خطا در ثبت ارزیابیِ ارزیابی.');
    }
  });

  // Get a user's evaluator tier, overall level from all cards, point balance & specialist badges
  router.get('/explore-evaluations/standing', (req, res) => {
    try {
      const userKey = typeof req.query.userKey === 'string' ? req.query.userKey : undefined;
      const rawScopeKey = typeof req.query.scopeKey === 'string' ? req.query.scopeKey : undefined;
      const scopeKey = resolveEffectiveEvalScopeKey(req, rawScopeKey) || undefined;
      const userId = typeof req.query.userId === 'string' ? req.query.userId : undefined;
      const standing = db.getUserPeerStanding({ userKey, scopeKey, userId });
      const config = db.getPeerReviewSystemConfig();
      return res.json({ ok: true, standing, config });
    } catch (error) {
      return sendInternalError(res, error, 'خطا در دریافت وضعیت ارزیابی کاربر.', 'STATE_API');
    }
  });

  return router;
}
