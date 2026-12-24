import { Router, Request, Response } from 'express';
import { getSmartDossierRepository } from './database';
import {
  buildAiSmartSkillOutput,
  getRoleReportTemplate,
  searchSmartSkillCatalog,
} from '../../src/lib/smart-dossier-engine';
import { callActiveAiChatJson } from '../ai-models/client';
import type {
  InitialVerificationStatus,
  SmartDossierPolicyConfig,
  SmartSkillCatalogEntry,
  SmartWeightedIndicatorScores,
} from '../../src/types/smart-dossier';

export function createSmartDossierRouter(): Router {
  const router = Router();
  const repo = getSmartDossierRepository();

  // GET /api/smart-dossier/policy
  router.get('/policy', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, policy: repo.getPolicy() });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در دریافت تنظیمات پرونده هوشمند',
      });
    }
  });

  // PUT /api/smart-dossier/policy
  router.put('/policy', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        policy?: Partial<SmartDossierPolicyConfig>;
        updatedBy?: string;
        changeReason?: string;
      };
      const saved = repo.savePolicy(
        body.policy ?? (req.body as Partial<SmartDossierPolicyConfig>),
        String(body.updatedBy || 'سوپرادمین'),
        body.changeReason
      );
      res.json({ ok: true, policy: saved });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ذخیره تنظیمات پرونده هوشمند',
      });
    }
  });

  // POST /api/smart-dossier/policy/reset
  router.post('/policy/reset', (req: Request, res: Response) => {
    try {
      const saved = repo.resetPolicy(String(req.body?.updatedBy || 'سوپرادمین'));
      res.json({ ok: true, policy: saved });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در بازنشانی تنظیمات پرونده هوشمند',
      });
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
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در خواندن کاتالوگ ۳۰۱ مهارت',
      });
    }
  });

  // POST /api/smart-dossier/catalog
  router.post('/catalog', (req: Request, res: Response) => {
    try {
      const created = repo.createCatalogEntry((req.body || {}) as Partial<SmartSkillCatalogEntry>);
      res.status(201).json({ ok: true, entry: created });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در افزودن مهارت جدید به کاتالوگ',
      });
    }
  });

  // PATCH /api/smart-dossier/catalog/:id
  router.patch('/catalog/:id', (req: Request, res: Response) => {
    try {
      const updated = repo.updateCatalogEntry(
        req.params.id,
        (req.body || {}) as Partial<SmartSkillCatalogEntry>
      );
      if (!updated) {
        res.status(404).json({ ok: false, error: 'مهارت مورد نظر در کاتالوگ یافت نشد.' });
        return;
      }
      res.json({ ok: true, entry: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ویرایش مهارت کاتالوگ',
      });
    }
  });

  // DELETE /api/smart-dossier/catalog/:id
  router.delete('/catalog/:id', (req: Request, res: Response) => {
    try {
      const deleted = repo.deleteCatalogEntry(req.params.id);
      if (!deleted) {
        res.status(404).json({ ok: false, error: 'مهارت مورد نظر یافت نشد.' });
        return;
      }
      res.json({ ok: true, deleted: true });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در حذف مهارت',
      });
    }
  });

  // POST /api/smart-dossier/catalog/reset
  router.post('/catalog/reset', (_req: Request, res: Response) => {
    try {
      const entries = repo.seedCatalogFromJson();
      res.json({ ok: true, entries, total: entries.length });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در بازنشانی کاتالوگ ۳۰۱ مهارت',
      });
    }
  });

  // POST /api/smart-dossier/classify — Constrained 301-skill AI + weighted catalog classifier
  router.post('/classify', async (req: Request, res: Response) => {
    try {
      const { text, useAi } = (req.body || {}) as { text?: string; useAi?: boolean };
      const cleanText = String(text || '').trim();
      if (!cleanText) {
        res.status(400).json({ ok: false, error: 'متن شرح فعالیت الزامی است.' });
        return;
      }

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
                Math.min(0.99, Number(parsed.confidence ?? deterministic?.confidence ?? 0.78))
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
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در تشخیص هوشمند نقش و مهارت',
      });
    }
  });

  // GET /api/smart-dossier/cases
  router.get('/cases', (req: Request, res: Response) => {
    try {
      const items = repo.listCases({
        userPhone: req.query.userPhone ? String(req.query.userPhone) : undefined,
        activityCardId: req.query.activityCardId ? String(req.query.activityCardId) : undefined,
        status: req.query.status ? String(req.query.status) : undefined,
        role: req.query.role ? String(req.query.role) : undefined,
      });
      res.json({ ok: true, items, total: items.length });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در دریافت پرونده‌های هوشمند',
      });
    }
  });

  // POST /api/smart-dossier/cases
  router.post('/cases', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        activityCardId?: string;
        userId?: string;
        userPhone?: string;
        userFullName?: string;
        skillId?: string;
        role?: string;
        domain?: string;
        specialty?: string;
        tendency?: string;
        userLabel?: string;
        aiConfidence?: number;
        aiEvidence?: string[];
        userConfirmed?: boolean;
        userConfirmationNote?: string;
        isPeriodicRenewal?: boolean;
      };
      if (!body.skillId || !body.role) {
        res.status(400).json({ ok: false, error: 'شناسه مهارت (skillId) و نقش (role) الزامی است.' });
        return;
      }
      const created = repo.createCase({
        ...body,
        skillId: body.skillId,
        role: body.role,
      });
      res.status(201).json({ ok: true, item: created });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ثبت پرونده هوشمند مهارت',
      });
    }
  });

  // PATCH /api/smart-dossier/cases/:id/initial-verify
  router.patch('/cases/:id/initial-verify', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        status?: InitialVerificationStatus;
        missingDocumentsNote?: string;
        verifierName?: string;
        correctedSkillId?: string;
        correctionNote?: string;
        inputText?: string;
      };
      if (!body.status) {
        res.status(400).json({ ok: false, error: 'وضعیت احراز اولیه الزامی است.' });
        return;
      }
      const updated = repo.updateInitialVerification(req.params.id, {
        status: body.status,
        missingDocumentsNote: body.missingDocumentsNote,
        verifierName: String(body.verifierName || 'کارشناس احراز'),
        correctedSkillId: body.correctedSkillId,
        correctionNote: body.correctionNote,
        inputText: body.inputText,
      });
      if (!updated) {
        res.status(404).json({ ok: false, error: 'پرونده مورد نظر یافت نشد.' });
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ثبت وضعیت احراز اولیه',
      });
    }
  });

  // PATCH /api/smart-dossier/cases/:id/evaluate
  router.patch('/cases/:id/evaluate', (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as {
        scores?: SmartWeightedIndicatorScores;
        evaluatorName?: string;
        evaluatorNote?: string;
      };
      if (!body.scores) {
        res.status(400).json({ ok: false, error: 'امتیاز چهار شاخص ارزیابی الزامی است.' });
        return;
      }
      const updated = repo.evaluateCase(req.params.id, {
        scores: body.scores,
        evaluatorName: String(body.evaluatorName || 'کارشناس ارزیابی'),
        evaluatorNote: body.evaluatorNote,
      });
      if (!updated) {
        res.status(404).json({ ok: false, error: 'پرونده مورد نظر یافت نشد.' });
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      res.status(400).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در ثبت ارزیابی وزن‌دار پرونده',
      });
    }
  });

  // GET /api/smart-dossier/feedback
  router.get('/feedback', (_req: Request, res: Response) => {
    try {
      res.json({ ok: true, items: repo.listAiFeedback() });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در دریافت بازخوردهای بهبود مدل',
      });
    }
  });

  return router;
}
