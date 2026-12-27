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
  buildPreReviewEvidenceAndFields,
  maskSensitivePii,
  sanitizePolicyForPublic,
} from './pre-review-engine';
import { isOfficialFieldKey } from './amin-and-points';
import {
  HUMAN_ONLY_DOSSIER_STATUSES,
  type ActivityCardFieldKey,
  type DossierCaseStatus,
  type HumanReviewDecisionRecord,
  type HumanReviewFieldDecision,
  type InitialVerificationStatus,
  type SmartDossierPolicyConfig,
  type SmartSkillCatalogEntry,
  type SmartSkillDossierCase,
  type SmartWeightedIndicatorScores,
  type VerificationFieldDecision,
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

  // GET /api/smart-dossier/cases — Non-admin users can ONLY read their own cases
  router.get('/cases', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const requestedPhone = req.query.userPhone ? String(req.query.userPhone).trim() : undefined;
      if (!caller.isAdmin && requestedPhone && requestedPhone !== caller.phone) {
        sendError(res, 403, 'FORBIDDEN', 'شما مجاز به مشاهده پرونده‌های کاربران دیگر نیستید.');
        return;
      }
      const effectivePhone = caller.isAdmin ? requestedPhone : caller.phone || '__none__';
      const items = repo.listCases({
        userPhone: effectivePhone,
        activityCardId: req.query.activityCardId ? String(req.query.activityCardId) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        role: req.query.role ? String(req.query.role) : undefined,
      });
      res.json({ ok: true, items, total: items.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت پرونده‌های هوشمند', 'SMART_DOSSIER');
    }
  });

  // GET /api/smart-dossier/cases/:id — Owner or Admin only
  router.get('/cases/:id', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const item = repo.getCase(req.params.id);
      if (!item) {
        sendError(res, 404, 'NOT_FOUND', 'پرونده مورد نظر یافت نشد.');
        return;
      }
      if (!caller.isAdmin && item.userPhone !== caller.phone) {
        sendError(res, 403, 'FORBIDDEN', 'دسترسی به پرونده کاربر دیگر مجاز نیست.');
        return;
      }
      const queueItems = repo.listVerificationQueueItems({ caseId: item.id });
      const evidenceRecords = repo.listEvidenceForCase(item.id);
      res.json({ ok: true, item, queueItems, evidenceRecords });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت جزئیات پرونده هوشمند', 'SMART_DOSSIER');
    }
  });

  // POST /api/smart-dossier/cases — Strictly session-bound identity & server-generated field assessments
  router.post('/cases', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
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

      // Security: non-admin users CANNOT spoof userPhone or userId for another person
      const bodyPhone = readOptionalString(body, 'userPhone');
      const bodyUserId = readOptionalString(body, 'userId');
      if (!caller.isAdmin && bodyPhone && caller.phone && bodyPhone !== caller.phone) {
        sendError(res, 403, 'FORBIDDEN', 'کاربر نمی‌تواند برای شخص دیگری پرونده احراز ایجاد کند.');
        return;
      }
      const trustedPhone = caller.isAdmin ? bodyPhone || caller.phone || '' : caller.phone || '';
      const trustedUserId = caller.isAdmin
        ? bodyUserId || (trustedPhone ? `usr_${trustedPhone}` : '')
        : trustedPhone
        ? `usr_${trustedPhone}`
        : '';

      // Server-side generation of all 28 field assessments & evidence records (never trust forged client fieldAssessments)
      const catalogEntry = repo.getCatalogEntry(skillId);
      if (!catalogEntry) {
        sendError(res, 400, 'VALIDATION_ERROR', `شناسه مهارت «${skillId}» در کاتالوگ رسمی ۳۰۱ مهارت وجود ندارد.`);
        return;
      }

      const rawEnvs = Array.isArray(body.environments)
        ? (body.environments as Array<Record<string, unknown>>).map((e) => ({
            url: String(e.url || ''),
            platform: String(e.platform || 'other'),
            title: typeof e.title === 'string' ? e.title : undefined,
            membersCount: typeof e.membersCount === 'string' ? e.membersCount : undefined,
            avgViews: typeof e.avgViews === 'string' ? e.avgViews : undefined,
            avgPostsLastWeek: typeof e.avgPostsLastWeek === 'string' ? e.avgPostsLastWeek : undefined,
            engagementRate: typeof e.engagementRate === 'string' ? e.engagementRate : undefined,
            ownershipVerified: false,
            crawled: Boolean(e.crawled),
          }))
        : [];
      const rawAtts = Array.isArray(body.attachments)
        ? (body.attachments as Array<Record<string, unknown>>).map((a) => ({
            id: typeof a.id === 'string' ? a.id : undefined,
            name: String(a.name || 'پیوست'),
            category: (['image', 'video', 'audio', 'document', 'other'].includes(String(a.category))
              ? String(a.category)
              : 'other') as 'image' | 'video' | 'audio' | 'document' | 'other',
            mimeType: typeof a.mimeType === 'string' ? a.mimeType : undefined,
            textExcerpt: typeof a.textExcerpt === 'string' ? a.textExcerpt : undefined,
            hasOriginalityProof: false,
          }))
        : [];

      const serverPreReview = buildPreReviewEvidenceAndFields({
        title: readOptionalString(body, 'activityTitle') || readOptionalString(body, 'userLabel') || catalogEntry.userLabel,
        summary: readOptionalString(body, 'summary') || readOptionalString(body, 'userConfirmationNote') || '',
        userDescription: readOptionalString(body, 'description') || readOptionalString(body, 'summary') || '',
        roles: [catalogEntry.role],
        domain: catalogEntry.domain,
        specialty: catalogEntry.specialty,
        tendency: catalogEntry.tendency,
        skills: [catalogEntry.userLabel || catalogEntry.officialTitle],
        contentTopics: Array.isArray(body.contentTopics) ? body.contentTopics.map(String) : [],
        activityCategory: readOptionalString(body, 'activityCategory') || 'media_content',
        audience: readOptionalString(body, 'audience') || 'general_public',
        geographicScope: readOptionalString(body, 'geographicScope') || 'iran',
        participationType: readOptionalString(body, 'participationType') || 'individual',
        realOutputs: Array.isArray(body.outputs) ? body.outputs.map(String) : [],
        startDate: readOptionalString(body, 'startDate') || '',
        endDateOrOngoing: readOptionalString(body, 'endDate') || 'ادامه‌دار',
        experienceDuration: readOptionalString(body, 'experience') || '',
        environments: rawEnvs,
        attachments: rawAtts,
        rawAiConfidencePercent:
          typeof body.aiConfidence === 'number'
            ? body.aiConfidence <= 1
              ? Math.round(body.aiConfidence * 100)
              : Math.round(body.aiConfidence)
            : 70,
      });

      const created = repo.createCase({
        activityCardId: readOptionalString(body, 'activityCardId'),
        userId: trustedUserId,
        userPhone: trustedPhone,
        userFullName: readOptionalString(body, 'userFullName'),
        skillId: catalogEntry.id,
        role: catalogEntry.role,
        domain: catalogEntry.domain,
        specialty: catalogEntry.specialty,
        tendency: catalogEntry.tendency,
        userLabel: readOptionalString(body, 'userLabel') || catalogEntry.userLabel,
        aiConfidence: serverPreReview.scoreBreakdown.aiConfidence / 100,
        aiEvidence: Array.isArray(body.aiEvidence) ? body.aiEvidence.map(String) : [],
        userConfirmed: Boolean(body.userConfirmed),
        userConfirmationNote: readOptionalString(body, 'userConfirmationNote'),
        isPeriodicRenewal: Boolean(body.isPeriodicRenewal),
        caseStatus: requestedCaseStatus || serverPreReview.caseStatus,
        queuePriority: serverPreReview.queuePriority,
        fieldAssessments: serverPreReview.fieldAssessments,
        evidenceRecords: serverPreReview.evidenceRecords,
        scoreBreakdown: serverPreReview.scoreBreakdown,
        specialistSummary: serverPreReview.specialistSummary,
      });
      const queueItems = repo.listVerificationQueueItems({ caseId: created.id });
      res.status(201).json({ ok: true, item: created, queueItems });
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
      // Security: reviewerId is ALWAYS extracted from authenticated session, NEVER from client body
      const reviewerId = caller.phone || 'specialist';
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

  // GET /api/smart-dossier/queue — Admin specialist queue with full filters
  router.get('/queue', requireAdmin, (req: Request, res: Response) => {
    try {
      const items = repo.listVerificationQueueItems({
        caseId: req.query.caseId ? String(req.query.caseId) : undefined,
        activityCardId: req.query.activityCardId ? String(req.query.activityCardId) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        role: req.query.role ? String(req.query.role) : undefined,
        skillId: req.query.skillId ? String(req.query.skillId) : undefined,
        fieldKey: req.query.fieldKey ? String(req.query.fieldKey) : undefined,
        queuePriority: req.query.queuePriority ? String(req.query.queuePriority) : undefined,
        hasContradiction: req.query.hasContradiction === '1' || req.query.hasContradiction === 'true',
        specialistType: req.query.specialistType ? String(req.query.specialistType) : undefined,
        fromDate: req.query.fromDate ? String(req.query.fromDate) : undefined,
        toDate: req.query.toDate ? String(req.query.toDate) : undefined,
      });
      res.json({ ok: true, items, total: items.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت صف بررسی کارشناس', 'SMART_DOSSIER_QUEUE');
    }
  });

  // PATCH /api/smart-dossier/queue/:fieldItemId/review — Specialist independent per-field decision
  router.patch('/queue/:fieldItemId/review', requireAdmin, (req: Request, res: Response) => {
    try {
      const body = requireJsonObject(req.body, 'تصمیم کارشناس برای مؤلفه');
      const decision = readEnum<VerificationFieldDecision>(
        body,
        'decision',
        [
          'verified',
          'rejected',
          'needs_document',
          'needs_revision',
          'referred_to_specialist',
          'closed_by_user',
        ] as const,
        { required: true, label: 'تصمیم کارشناس' }
      )!;
      const caller = resolveCallerIdentity(req, db);
      // Security: reviewerId strictly from session
      const reviewerId = caller.phone || 'specialist';
      const result = repo.reviewFieldItem(req.params.fieldItemId, {
        reviewerId,
        reviewerName: readOptionalString(body, 'reviewerName') || 'کارشناس احراز',
        decision,
        reviewerNote: readOptionalString(body, 'reviewerNote'),
        requiredDocuments: Array.isArray(body.requiredDocuments)
          ? body.requiredDocuments.map(String)
          : undefined,
        specialistType: readOptionalString(body, 'specialistType'),
        referralReason: readOptionalString(body, 'referralReason'),
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      if (err instanceof ValidationError) {
        sendError(res, 400, err.code, err.message, { details: err.details });
        return;
      }
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'خطا در ثبت تصمیم کارشناس برای مؤلفه');
    }
  });

  // POST /api/smart-dossier/cases/:id/fields/:fieldKey/document — User uploads missing doc & re-queues item
  router.post('/cases/:id/fields/:fieldKey/document', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const fieldKey = String(req.params.fieldKey || '').trim();
      if (!isOfficialFieldKey(fieldKey)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'فیلد مورد نظر در فهرست رسمی نیست.');
        return;
      }
      const body = requireJsonObject(req.body, 'ارسال مدرک تکمیلی');
      const attachmentRef = readRequiredString(body, 'attachmentRef', { label: 'فایل یا لینک مدرک' });
      const updated = repo.submitFieldDocumentByUser({
        caseId: req.params.id,
        fieldKey: fieldKey as ActivityCardFieldKey,
        userPhone: caller.phone || '',
        attachmentRef,
        note: readOptionalString(body, 'note'),
      });
      res.json({ ok: true, item: updated });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'ارسال مدرک ناموفق بود.');
    }
  });

  // POST /api/smart-dossier/cases/:id/fields/:fieldKey/revision — User submits field revision & re-queues item
  router.post('/cases/:id/fields/:fieldKey/revision', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const fieldKey = String(req.params.fieldKey || '').trim();
      if (!isOfficialFieldKey(fieldKey)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'فیلد مورد نظر در فهرست رسمی نیست.');
        return;
      }
      const body = requireJsonObject(req.body, 'اصلاح اطلاعات فیلد');
      const newValue = readRequiredString(body, 'newValue', { label: 'مقدار جدید' });
      const updated = repo.submitFieldRevisionByUser({
        caseId: req.params.id,
        fieldKey: fieldKey as ActivityCardFieldKey,
        userPhone: caller.phone || '',
        newValue,
        note: readOptionalString(body, 'note'),
      });
      res.json({ ok: true, item: updated });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'ثبت اصلاح فیلد ناموفق بود.');
    }
  });

  // POST /api/smart-dossier/cases/:id/fields/:fieldKey/close-by-user — «تمایلی به تکمیل این احراز ندارم»
  router.post('/cases/:id/fields/:fieldKey/close-by-user', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const fieldKey = String(req.params.fieldKey || '').trim();
      if (!isOfficialFieldKey(fieldKey)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'فیلد مورد نظر در فهرست رسمی نیست.');
        return;
      }
      const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
      const updated = repo.closeFieldByUser({
        caseId: req.params.id,
        fieldKey: fieldKey as ActivityCardFieldKey,
        userPhone: caller.phone || '',
        reason: typeof body.reason === 'string' ? body.reason : undefined,
      });
      res.json({ ok: true, item: updated });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'مختومه‌کردن آیتم ناموفق بود.');
    }
  });

  // POST /api/smart-dossier/cases/:id/fields/:fieldKey/reopen — User reopens previously closed field
  router.post('/cases/:id/fields/:fieldKey/reopen', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const fieldKey = String(req.params.fieldKey || '').trim();
      if (!isOfficialFieldKey(fieldKey)) {
        sendError(res, 400, 'VALIDATION_ERROR', 'فیلد مورد نظر در فهرست رسمی نیست.');
        return;
      }
      const updated = repo.reopenFieldByUser({
        caseId: req.params.id,
        fieldKey: fieldKey as ActivityCardFieldKey,
        userPhone: caller.phone || '',
      });
      res.json({ ok: true, item: updated });
    } catch (err) {
      sendError(res, 400, 'VALIDATION_ERROR', err instanceof Error ? err.message : 'بازگشایی آیتم ناموفق بود.');
    }
  });

  // GET /api/smart-dossier/notifications — Current user's dossier notifications
  router.get('/notifications', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const items = repo.listDossierNotifications(caller.phone || '');
      res.json({ ok: true, items, total: items.length });
    } catch (err) {
      sendInternalError(res, err, 'خطا در دریافت اعلان‌های پرونده احراز', 'SMART_DOSSIER_NOTIF');
    }
  });

  router.post('/notifications/:id/read', requireUser, (req: Request, res: Response) => {
    const caller = resolveCallerIdentity(req, db);
    const ok = repo.markDossierNotificationRead(req.params.id, caller.phone || '');
    res.json({ ok });
  });

  router.post('/notifications/:id/dismiss', requireUser, (req: Request, res: Response) => {
    const caller = resolveCallerIdentity(req, db);
    const ok = repo.dismissDossierNotification(req.params.id, caller.phone || '');
    res.json({ ok });
  });

  // DELETE /api/smart-dossier/cards/:cardId — Delete dossier cases, queue items, field points & notifications for a deleted card
  router.delete('/cards/:cardId', requireUser, (req: Request, res: Response) => {
    try {
      const caller = resolveCallerIdentity(req, db);
      const cardId = String(req.params.cardId || '').trim();
      if (!cardId) {
        sendError(res, 400, 'VALIDATION_ERROR', 'شناسه کارت فعالیت الزامی است.');
        return;
      }
      const result = repo.deleteCardDossierArtifacts({
        activityCardId: cardId,
        userPhone: caller.phone || '',
        isAdmin: caller.isAdmin,
      });
      res.json({ ok: true, ...result });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'خطا در پاکسازی پرونده کارت فعالیت.';
      const status = msg.includes('مجوز') ? 403 : 400;
      sendError(res, status, status === 403 ? 'FORBIDDEN' : 'VALIDATION_ERROR', msg);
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
