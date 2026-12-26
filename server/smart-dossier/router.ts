import { Router, Request, Response } from 'express';
import { getSmartDossierRepository, SmartDossierRepository } from './database';
import { requireAccess, resolveCallerIdentity } from '../auth/access-matrix';
import { EshraghCoreDatabase, getCoreDatabase } from '../database/core';
import { createSlidingWindowRateLimiter } from '../http/rate-limit';
import { sendError, sendInternalError } from '../http/response';
import {
  readEnum,
  readOptionalString,
  readRequiredString,
  requireJsonObject,
  ValidationError,
} from '../http/validation';
import {
  buildAiSmartSkillOutput,
  getRoleReportTemplate,
  searchSmartSkillCatalog,
} from '../../src/lib/smart-dossier-engine';
import { callActiveAiChatJson } from '../ai-models/client';
import {
  maskSensitivePii,
  sanitizePolicyForPublic,
} from './pre-review-engine';
import {
  HUMAN_ONLY_DOSSIER_STATUSES,
  type DossierCaseStatus,
  type HumanReviewDecisionRecord,
  type HumanReviewFieldDecision,
  type InitialVerificationStatus,
  type SmartDossierPolicyConfig,
  type SmartSkillCatalogEntry,
  type SmartSkillDossierCase,
  type SmartWeightedIndicatorScores,
} from '../../src/types/smart-dossier';

export function createSmartDossierRouter(
  db: EshraghCoreDatabase = getCoreDatabase(),
  customRepo?: SmartDossierRepository,
  options?: { aiRateLimitMax?: number; aiRateLimitWindowMs?: number }
): Router {
  const router = Router();
  const repo = customRepo || getSmartDossierRepository();
  const requireUser = requireAccess('authenticated_user', () => db);
  const requireAdmin = requireAccess('admin', () => db);
  const aiRateLimit = createSlidingWindowRateLimiter({
    bucketName: 'smart-dossier-ai',
    windowMs: options?.aiRateLimitWindowMs ?? 5 * 60 * 1000,
    maxRequests: options?.aiRateLimitMax ?? 30,
    messageFa: 'تعداد درخواست‌های تحلیل هوشمند پرونده بیش از حد مجاز است. لطفاً کمی صبر کنید.',
  });

  // GET /api/smart-dossier/policy — Public sanitized policy (NEVER leaks internal prompts)
  router.get('/policy', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, policy: sanitizePolicyForPublic(repo.getPolicy()) });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت تنظیمات پرونده هوشمند', 'SMART_DOSSIER');
    }
  });

  // GET /api/smart-dossier/policy/admin — Full policy including internal prompts (Admin only)
  router.get('/policy/admin', requireAdmin, (_req: Request, res: Response) => {
    try {
      res.json({
        ok: true,
        policy: repo.getPolicy(),
        versions: repo.listPolicyVersions(20),
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت تنظیمات کامل مدیریت', 'SMART_DOSSIER');
    }
  });

  // GET /api/smart-dossier/policy/versions — Admin only version history
  router.get('/policy/versions', requireAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, versions: repo.listPolicyVersions(50) });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت تاریخچه نسخه‌های سیاست', 'SMART_DOSSIER');
    }
  });

  // POST /api/smart-dossier/policy/rollback — Admin only rollback to prior version
  router.post('/policy/rollback', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'بازگشت نسخه سیاست');
      const targetVersion = Number(body.targetVersion);
      if (!Number.isInteger(targetVersion) || targetVersion < 1) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شماره نسخه مقصد برای بازگشت معتبر نیست.');
        return;
      }
      const caller = resolveCallerIdentity(req, db);
      const actor = readOptionalString(body, 'updatedBy') || caller.phone || 'مدیر سامانه';
      const reason = readOptionalString(body, 'reason');
      const restored = repo.rollbackPolicyToVersion(targetVersion, actor, reason);
      res.json({ ok: true, policy: restored, versions: repo.listPolicyVersions(20) });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'ROLLBACK_ERROR', err instanceof Error ? err.message : 'بازگشت به نسخه قبلی ناموفق بود.');
    }
  });

  // GET /api/smart-dossier/audit-log — Admin only audit log
  router.get('/audit-log', requireAdmin, (req: Request, res: Response) => {
    try {
      const caseId = req.query.caseId ? String(req.query.caseId) : undefined;
      const limit = req.query.limit ? Number(req.query.limit) : 80;
      res.json({ ok: true, items: repo.listAuditLogs({ caseId, limit }) });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت لاگ ممیزی پرونده هوشمند', 'SMART_DOSSIER');
    }
  });

  // PUT /api/smart-dossier/policy
  router.put('/policy', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'تنظیمات پرونده هوشمند');
      const saved = repo.savePolicy(
        (body.policy ?? body) as Partial<SmartDossierPolicyConfig>,
        readOptionalString(body, 'updatedBy') || 'سوپرادمین',
        readOptionalString(body, 'changeReason')
      );
      res.json({ ok: true, policy: saved });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات پرونده هوشمند');
    }
  });

  // POST /api/smart-dossier/policy/reset
  router.post('/policy/reset', requireAdmin, (req: Request, res: Response) => {
    try {
      const updatedBy =
        req.body && typeof req.body === 'object' && typeof req.body.updatedBy === 'string'
          ? req.body.updatedBy
          : 'سوپرادمین';
      const saved = repo.resetPolicy(updatedBy);
      res.json({ ok: true, policy: saved });
    } catch (err) {
      sendInternalError(res, err, 'خطا در بازنشانی تنظیمات پرونده هوشمند', 'SMART_DOSSIER');
    }
  });

  // GET /api/smart-dossier/catalog
  router.get('/catalog', (req: Request, res: Response) => {
    try {
      const entries = repo.listCatalog({
        role: req.query.role ? String(req.query.role) : undefined,
        q: req.query.q ? String(req.query.q) : undefined,
      });
      res.json({ ok: true, entries, total: entries.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در خواندن کاتالوگ ۳۰۱ مهارت', 'SMART_DOSSIER_CATALOG');
    }
  });

  // POST /api/smart-dossier/catalog
  router.post('/catalog', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'مهارت کاتالوگ');
      const created = repo.createCatalogEntry(body as Partial<SmartSkillCatalogEntry>);
      res.status(201).json({ ok: true, entry: created });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در افزودن مهارت جدید به کاتالوگ');
    }
  });

  // PATCH /api/smart-dossier/catalog/:id
  router.patch('/catalog/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'ویرایش مهارت کاتالوگ');
      const updated = repo.updateCatalogEntry(
        req.params.id,
        body as Partial<SmartSkillCatalogEntry>
      );
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'مهارت مورد نظر در کاتالوگ یافت نشد.');
        return;
      }
      res.json({ ok: true, entry: updated });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ویرایش مهارت کاتالوگ');
    }
  });

  // DELETE /api/smart-dossier/catalog/:id
  router.delete('/catalog/:id', requireAdmin, (req: Request, res: Response) => {
    try {
      const deleted = repo.deleteCatalogEntry(req.params.id);
      if (!deleted) {
        sendError(res, 404, 'NOT_FOUND', 'مهارت مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, deleted: true });
    } catch (err) {
      sendInternalError(res, err, 'خطا در حذف مهارت', 'SMART_DOSSIER');
    }
  });

  // POST /api/smart-dossier/catalog/reset
  router.post('/catalog/reset', requireAdmin, (_req: Request, res: Response) => {
    try {
      const entries = repo.seedCatalogFromJson();
      res.json({ ok: true, entries, total: entries.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در بازنشانی کاتالوگ ۳۰۱ مهارت', 'SMART_DOSSIER');
    }
  });

  // POST /api/smart-dossier/classify — Constrained 301-skill AI + weighted catalog classifier
  router.post('/classify', requireUser, aiRateLimit, async (req: Request, res: Response) => {
    try {
      const { text, useAi } = (req.body || {}) as { text?: string; useAi?: boolean };
      const rawText = String(text || '').trim();
      if (!rawText) {
        sendError(res, 400, 'VALIDATION_ERROR', 'متن شرح فعالیت الزامی است.');
        return;
      }
      const { maskedText: cleanText } = maskSensitivePii(rawText);

      const policy = repo.getPolicy();
      const catalog = repo.listCatalog();
      const deterministic = buildAiSmartSkillOutput(cleanText, catalog, policy);

      // Build shortlist of top 10 catalog candidates for AI reranking (strictly constrained)
      const candidates = searchSmartSkillCatalog(cleanText, catalog, policy, 10);
      let finalOutput = deterministic;
      let engineUsed: 'ai_constrained' | 'catalog_weighted' = 'catalog_weighted';

      if (useAi !== false && candidates.length > 0) {
        try {
          const candidateLines = candidates
            .map(
              (c) =>
                `- ${c.entry.id} | نقش: ${c.entry.role} | حوزه: ${c.entry.domain} | تخصص: ${c.entry.specialty} | گرایش: ${c.entry.tendency} | نام کاربر: ${c.entry.userLabel}`
            )
            .join('\n');

          const aiResp = await callActiveAiChatJson({
            systemInstruction: `تو موتور تشخیص مهارت سامانه اشراق هستی. فقط و فقط از بین شناسه‌های فهرست کاتالوگ زیر انتخاب کن و هرگز مهارت جدید نساز.
خروجی را دقیقاً به صورت JSON با کلیدهای skillId, confidence (بین 0 تا 1), evidence (آرایه‌ای از شواهد متن کاربر), follow_up_question (رشته یا null در صورت اطمینان بالا) برگردان.`,
            userPrompt: `شرح فعالیت کاربر:\n${cleanText}\n\nگزینه‌های مجاز کاتالوگ:\n${candidateLines}`,
            maxTokens: 600,
            timeoutMs: 12000,
          });

          const parsed = aiResp?.parsed as {
            skillId?: string;
            confidence?: number;
            evidence?: string[];
            follow_up_question?: string | null;
          } | undefined;
          if (parsed?.skillId) {
            const matched = catalog.find((c) => c.id === parsed.skillId);
            if (matched) {
              const template = getRoleReportTemplate(policy, matched.role);
              const conf = Math.max(
                0.1,
                Math.min(0.89, Number(parsed.confidence ?? deterministic?.confidence ?? 0.78))
              );
              const needFollowUp =
                conf < policy.aiMatching.minConfidence
                  ? parsed.follow_up_question ||
                    matched.followUpQuestion ||
                    `آیا منظور شما مهارت «${matched.userLabel}» است؟`
                  : parsed.follow_up_question || null;

              finalOutput = {
                skillId: matched.id,
                role: matched.role,
                domain: matched.domain,
                specialty: matched.specialty,
                tendency: matched.tendency,
                label: matched.userLabel || matched.officialTitle,
                confidence: Number(conf.toFixed(2)),
                evidence:
                  Array.isArray(parsed.evidence) && parsed.evidence.length > 0
                    ? parsed.evidence.map(String).slice(0, 6)
                    : deterministic?.evidence || [],
                required_report: [
                  ...template.requiredDocuments,
                  ...(matched.requiredPortfolio
                    ? [`نمونه‌کار پیشنهادی: ${matched.requiredPortfolio}`]
                    : []),
                ],
                follow_up_question: needFollowUp,
                user_confirmation: 'در انتظار تأیید کاربر',
                review_status: 'ارسال پس از تأیید کاربر',
                alternatives: deterministic?.alternatives || [],
              };
              engineUsed = 'ai_constrained';
            }
          }
        } catch {
          // Graceful fallback to deterministic catalog matcher
        }
      }

      const roleTemplate = finalOutput
        ? getRoleReportTemplate(policy, finalOutput.role)
        : policy.roleReportTemplates[0];

      res.json({
        ok: true,
        engineUsed,
        result: finalOutput,
        roleTemplate,
        privacyNoticeText: policy.privacyNoticeText,
        generalEvidenceRules: policy.generalEvidenceRules,
      });
    } catch (err) {
      sendInternalError(res, err, 'خطا در تشخیص هوشمند نقش و مهارت', 'SMART_DOSSIER_CLASSIFY');
    }
  });

  // GET /api/smart-dossier/cases
  router.get('/cases', requireUser, (req: Request, res: Response) => {
    try {
      const items = repo.listCases({
        userPhone: req.query.userPhone ? String(req.query.userPhone) : undefined,
        activityCardId: req.query.activityCardId ? String(req.query.activityCardId) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        role: req.query.role ? String(req.query.role) : undefined,
      });
      res.json({ ok: true, items, total: items.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت پرونده‌های هوشمند', 'SMART_DOSSIER');
    }
  });

  // POST /api/smart-dossier/cases
  router.post('/cases', requireUser, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'پرونده هوشمند مهارت');
      const skillId = readRequiredString(body, 'skillId', { label: 'شناسه مهارت' });
      const role = readRequiredString(body, 'role', { label: 'نقش' });
      const requestedCaseStatus = readOptionalString(body, 'caseStatus') as DossierCaseStatus | undefined;
      if (requestedCaseStatus && HUMAN_ONLY_DOSSIER_STATUSES.has(requestedCaseStatus)) {
        sendError(
          res,
          403,
          'HUMAN_REVIEW_REQUIRED',
          'تأیید نهایی، رد یا ارجاع تخصصی پرونده فقط توسط کارشناس انسانی مجاز است.'
        );
        return;
      }
      const created = repo.createCase({
        activityCardId: readOptionalString(body, 'activityCardId'),
        userId: readOptionalString(body, 'userId'),
        userPhone: readOptionalString(body, 'userPhone'),
        userFullName: readOptionalString(body, 'userFullName'),
        skillId,
        role,
        domain: readOptionalString(body, 'domain'),
        specialty: readOptionalString(body, 'specialty'),
        tendency: readOptionalString(body, 'tendency'),
        userLabel: readOptionalString(body, 'userLabel'),
        aiConfidence: typeof body.aiConfidence === 'number' ? body.aiConfidence : 0,
        aiEvidence: Array.isArray(body.aiEvidence) ? body.aiEvidence.map(String) : [],
        userConfirmed: Boolean(body.userConfirmed),
        userConfirmationNote: readOptionalString(body, 'userConfirmationNote'),
        isPeriodicRenewal: Boolean(body.isPeriodicRenewal),
        caseStatus: requestedCaseStatus,
        queuePriority: readOptionalString(body, 'queuePriority') as SmartSkillDossierCase['queuePriority'],
        fieldAssessments: Array.isArray(body.fieldAssessments) ? body.fieldAssessments : undefined,
        evidenceRecords: Array.isArray(body.evidenceRecords) ? body.evidenceRecords : undefined,
        scoreBreakdown: body.scoreBreakdown && typeof body.scoreBreakdown === 'object' ? (body.scoreBreakdown as SmartSkillDossierCase['scoreBreakdown']) : undefined,
        antiFraudFlags: Array.isArray(body.antiFraudFlags) ? body.antiFraudFlags.map(String) : undefined,
        specialistSummary: readOptionalString(body, 'specialistSummary'),
      });
      res.status(201).json({ ok: true, item: created });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت پرونده هوشمند مهارت');
    }
  });

  // PATCH /api/smart-dossier/cases/:id/initial-verify
  router.patch('/cases/:id/initial-verify', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'احراز اولیه پرونده');
      const status = readEnum<InitialVerificationStatus>(
        body,
        'status',
        ['pending', 'approved', 'rejected', 'referred', 'needs_revision'] as const,
        { required: true, label: 'وضعیت احراز اولیه' }
      )!;
      const updated = repo.updateInitialVerification(req.params.id, {
        status,
        missingDocumentsNote: readOptionalString(body, 'missingDocumentsNote'),
        verifierName: readOptionalString(body, 'verifierName') || 'کارشناس احراز',
        correctedSkillId: readOptionalString(body, 'correctedSkillId'),
        correctionNote: readOptionalString(body, 'correctionNote'),
        inputText: readOptionalString(body, 'inputText'),
      });
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'پرونده مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت وضعیت احراز اولیه');
    }
  });

  // PATCH /api/smart-dossier/cases/:id/evaluate
  router.patch('/cases/:id/evaluate', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'ارزیابی عملکرد پرونده');
      const rawScores = requireJsonObject(body.scores, 'امتیاز چهار شاخص ارزیابی');
      const scores: SmartWeightedIndicatorScores = {
        content: Number(rawScores.content ?? 0),
        medium: Number(rawScores.medium ?? 0),
        quality: Number(rawScores.quality ?? 0),
        impact: Number(rawScores.impact ?? 0),
      };
      const updated = repo.evaluateCase(req.params.id, {
        scores,
        evaluatorName: readOptionalString(body, 'evaluatorName') || 'کارشناس ارزیابی',
        evaluatorNote: readOptionalString(body, 'evaluatorNote'),
      });
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'پرونده مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت ارزیابی وزن‌دار پرونده');
    }
  });

  // PATCH /api/smart-dossier/cases/:id/human-review — Specialist-only final decision & per-field review
  router.patch('/cases/:id/human-review', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'تصمیم کارشناس انسانی');
      const decision = readEnum<HumanReviewDecisionRecord['decision']>(
        body,
        'decision',
        [
          'approved',
          'approved_with_conditions',
          'rejected',
          'referred_for_specialist_review',
          'needs_user_revision',
          'needs_more_documents',
        ] as const,
        { required: true, label: 'تصمیم کارشناس' }
      )!;
      const caller = resolveCallerIdentity(req, db);
      const reviewerId = readOptionalString(body, 'reviewerId') || caller.phone || 'specialist';
      const reviewerName = readOptionalString(body, 'reviewerName') || 'کارشناس احراز';
      const reviewerNote = readOptionalString(body, 'reviewerNote') || '';
      const reviewedFields = Array.isArray(body.reviewedFields)
        ? (body.reviewedFields as HumanReviewFieldDecision[])
        : [];
      const rawScores =
        body.scores && typeof body.scores === 'object'
          ? (body.scores as Record<string, unknown>)
          : null;
      const scores: SmartWeightedIndicatorScores | undefined = rawScores
        ? {
            content: Number(rawScores.content ?? 0),
            medium: Number(rawScores.medium ?? 0),
            quality: Number(rawScores.quality ?? 0),
            impact: Number(rawScores.impact ?? 0),
          }
        : undefined;

      const updated = repo.submitHumanReview(req.params.id, {
        reviewerId,
        reviewerName,
        decision,
        reviewedFields,
        reviewerNote,
        scores,
      });
      if (!updated) {
        sendError(res, 404, 'NOT_FOUND', 'پرونده مورد نظر یافت نشد.');
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت تصمیم کارشناس');
    }
  });

  // GET /api/smart-dossier/feedback
  router.get('/feedback', requireAdmin, (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, items: repo.listAiFeedback() });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت بازخوردهای بهبود مدل', 'SMART_DOSSIER');
    }
  });

  return router;
}
