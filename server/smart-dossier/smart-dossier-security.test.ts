import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { EshraghCoreDatabase } from '../database/core';
import { SmartDossierRepository } from './database';
import { createSmartDossierRouter } from './router';
import { createAiActivityRouter } from '../activity/ai-activity-router';
import {
  buildPreReviewEvidenceAndFields,
  constrainRolesAndSkillsToCatalog,
  maskSensitivePii,
  sanitizePolicyForPublic,
} from './pre-review-engine';
import {
  HUMAN_ONLY_DOSSIER_STATUSES,
  MANDATORY_CARD_FIELD_LABELS,
} from '../../src/types/smart-dossier';

function makeTestAuthCookie(coreDb: EshraghCoreDatabase, phone: string): string {
  const token = crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const exp = new Date(now.getTime() + 60 * 60 * 1000);
  coreDb.createAuthSession(hash, phone, now.toISOString(), exp.toISOString());
  return `eshragh_app_session=${token}`;
}

interface TestHarness {
  baseUrl: string;
  coreDb: EshraghCoreDatabase;
  dossierRepo: SmartDossierRepository;
  userCookie: string;
  otherUserCookie: string;
  adminCookie: string;
  cleanup: () => Promise<void>;
}

async function createTestHarness(opts?: { aiRateLimitMax?: number }): Promise<TestHarness> {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-sd-sec-'));
  const coreDbPath = path.join(tmpDir, 'core.sqlite');
  const dossierDbPath = path.join(tmpDir, 'dossier.sqlite');

  const coreDb = new EshraghCoreDatabase(coreDbPath);
  const dossierRepo = new SmartDossierRepository(dossierDbPath);

  const userPhone = '09120001111';
  const otherPhone = '09120002222';
  const adminPhone = '09112713098';

  coreDb.upsertUserEntityRole({
    phone: adminPhone,
    entityRole: 'general_manager',
    fullName: 'کارشناس ارشد تست',
    updatedBy: 'test',
  });

  const userCookie = makeTestAuthCookie(coreDb, userPhone);
  const otherUserCookie = makeTestAuthCookie(coreDb, otherPhone);
  const adminCookie = makeTestAuthCookie(coreDb, adminPhone);

  const app = express();
  app.use(express.json({ limit: '4mb' }));
  app.use(
    '/api/smart-dossier',
    createSmartDossierRouter(coreDb, dossierRepo, {
      aiRateLimitMax: opts?.aiRateLimitMax ?? 50,
    })
  );
  app.use(
    '/api',
    createAiActivityRouter(coreDb, dossierRepo, {
      aiRateLimitMax: opts?.aiRateLimitMax ?? 50,
      crawlerRateLimitMax: opts?.aiRateLimitMax ?? 50,
    })
  );

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address() as { port: number };
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  return {
    baseUrl,
    coreDb,
    dossierRepo,
    userCookie,
    otherUserCookie,
    adminCookie,
    cleanup: async () => {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      try {
        fs.rmSync(tmpDir, { recursive: true, force: true });
      } catch {
        // Windows SQLite handle may still be releasing
      }
    },
  };
}

async function reqJson(
  url: string,
  options: { method?: string; cookie?: string; body?: unknown } = {}
): Promise<{ status: number; headers: Headers; data: Record<string, unknown> }> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (options.cookie) headers.Cookie = options.cookie;
  const res = await fetch(url, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, headers: res.headers, data };
}

test('1 & 5 & 6: catalog constraint, AI never approves, only human specialist can approve/reject/refer', async () => {
  const h = await createTestHarness();
  try {
    // 1. Non-catalog role/skill rejected
    const constrained = constrainRolesAndSkillsToCatalog(
      ['آفرینشگر', 'نقش جعلی خارج از کاتالوگ'],
      ['SK-001', 'مهارت ساختگی ۹۹۹'],
      h.dossierRepo.listCatalog()
    );
    assert.deepEqual(constrained.validRoles, ['آفرینشگر']);
    assert.equal(constrained.rejectedRoles.length, 1);
    assert.equal(constrained.validSkills.length, 1);
    assert.equal(constrained.rejectedSkills.length, 1);

    const badSkillRes = await reqJson(`${h.baseUrl}/api/smart-dossier/cases`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { skillId: 'SK-FAKE-999', role: 'آفرینشگر' },
    });
    assert.equal(badSkillRes.status, 400);

    // 5. Client/AI cannot create case with human-only status (approved)
    const forgeApprovedRes = await reqJson(`${h.baseUrl}/api/smart-dossier/cases`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { skillId: 'SK-001', role: 'آفرینشگر', caseStatus: 'approved' },
    });
    assert.equal(forgeApprovedRes.status, 403);

    // Valid case creation starts in pending / ready_for_human_review (never approved)
    const createRes = await reqJson(`${h.baseUrl}/api/smart-dossier/cases`, {
      method: 'POST',
      cookie: h.userCookie,
      body: {
        skillId: 'SK-001',
        role: 'آفرینشگر',
        userPhone: '09120001111',
        userFullName: 'کاربر تست',
        aiConfidence: 0.99,
      },
    });
    assert.equal(createRes.status, 201);
    const createdCase = createRes.data.item as Record<string, unknown>;
    assert.notEqual(createdCase.caseStatus, 'approved');
    assert.ok(Number(createdCase.aiConfidence) < 0.9);

    // 6. Regular user CANNOT submit human specialist review
    const userReviewRes = await reqJson(
      `${h.baseUrl}/api/smart-dossier/cases/${createdCase.id}/human-review`,
      {
        method: 'PATCH',
        cookie: h.userCookie,
        body: { decision: 'approved', reviewerNote: 'تلاش غیرمجاز' },
      }
    );
    assert.equal(userReviewRes.status, 403);

    // Human specialist (admin) CAN approve and record 4-criteria weighted score + audit log
    const adminReviewRes = await reqJson(
      `${h.baseUrl}/api/smart-dossier/cases/${createdCase.id}/human-review`,
      {
        method: 'PATCH',
        cookie: h.adminCookie,
        body: {
          decision: 'approved',
          reviewerName: 'کارشناس رسمی',
          reviewerNote: 'نمونه آثار شعر کلاسیک بررسی و تأیید شد.',
          reviewedFields: [{ fieldKey: 'skills', decision: 'verified', note: 'تطابق کامل' }],
          scores: { content: 80, medium: 70, quality: 85, impact: 75 },
        },
      }
    );
    assert.equal(adminReviewRes.status, 200);
    const reviewed = adminReviewRes.data.item as Record<string, unknown>;
    assert.equal(reviewed.caseStatus, 'approved');
    // SK-001 (شعر کلاسیک) has skill-level weight override (30/15/35/20) from the guide -> 79
    assert.equal(reviewed.finalScore, 79);

    // 14. Audit log contains both case_created and human_review_decision
    const auditRes = await reqJson(
      `${h.baseUrl}/api/smart-dossier/audit-log?caseId=${createdCase.id}`,
      { cookie: h.adminCookie }
    );
    assert.equal(auditRes.status, 200);
    const logs = auditRes.data.items as Array<{ eventType: string }>;
    assert.ok(logs.some((l) => l.eventType === 'case_created'));
    assert.ok(logs.some((l) => l.eventType === 'human_review_decision'));
  } finally {
    await h.cleanup();
  }
});

test('2 & 3: cross-user QA session rejected & forged Pass-2 claimAction/non-catalog itemName rejected', async () => {
  const h = await createTestHarness();
  try {
    const sess = h.dossierRepo.createQaSession({
      userPhone: '09120001111',
      questions: [
        {
          id: 'q-1',
          fieldKey: 'skills',
          evidenceGap: 'عدم وجود نمونه اثر',
          expectedEvidenceType: 'media_samples',
          itemType: 'skill',
          itemName: 'کلاسیک',
          options: [
            { id: 'opt-1', label: 'تولید اثر شخصی دارم', claimAction: 'confirm_claim' },
            { id: 'opt-2', label: 'صرفاً بازنشر می‌کنم', claimAction: 'deny_claim' },
          ],
        },
      ],
    });

    // 2. Other user cannot answer user 1's QA session
    const crossUser = h.dossierRepo.validateQaAnswers(sess.sessionId, '09120002222', [
      { questionId: 'q-1', selectedOptionId: 'opt-1', claimAction: 'confirm_claim' },
    ]);
    assert.equal(crossUser.ok, false);

    // 3. Forged claimAction mismatch rejected
    const forgedAction = h.dossierRepo.validateQaAnswers(sess.sessionId, '09120001111', [
      { questionId: 'q-1', selectedOptionId: 'opt-2', claimAction: 'confirm_claim' },
    ]);
    assert.equal(forgedAction.ok, false);

    // 3b. Non-catalog itemName rejected
    const forgedSkill = h.dossierRepo.validateQaAnswers(sess.sessionId, '09120001111', [
      {
        questionId: 'q-1',
        selectedOptionId: 'opt-1',
        itemName: 'مهارت جعلی ناموجود',
        claimAction: 'confirm_claim',
      },
    ]);
    assert.equal(forgedSkill.ok, false);

    // 3c. Unknown questionId rejected via live HTTP Pass-2 endpoint
    const badPass2 = await reqJson(`${h.baseUrl}/api/activity/analyze-links`, {
      method: 'POST',
      cookie: h.userCookie,
      body: {
        links: [],
        description: 'فعالیت شعر کلاسیک و غزل‌سرایی',
        qaSessionId: sess.sessionId,
        clarificationAnswers: [
          { questionId: 'q-forged-99', selectedLabel: 'بله', claimAction: 'confirm_claim' },
        ],
      },
    });
    assert.equal(badPass2.status, 400);
  } finally {
    await h.cleanup();
  }
});

test('4, 11, 12, 13: all 28 fields assessed, no confirmed/90%+ without independent evidence, PII masked, queue priority', () => {
  const pii = maskSensitivePii('شماره من 09121234567 و ایمیل test@example.com است');
  assert.equal(pii.privacyStatus, 'masked');
  assert.ok(!pii.maskedText.includes('09121234567'));
  assert.ok(!pii.maskedText.includes('test@example.com'));

  const result = buildPreReviewEvidenceAndFields({
    title: 'کانال شعر کلاسیک',
    summary: 'تولید غزل و قصیده',
    userDescription: 'غزل می‌نویسم و در کانال منتشر می‌کنم',
    roles: ['آفرینشگر'],
    domain: 'متون ادبی',
    specialty: 'شعر',
    tendency: 'کلاسیک',
    skills: ['کلاسیک'],
    contentTopics: ['شعر'],
    activityCategory: 'art_production',
    audience: 'عموم مردم',
    geographicScope: 'ایران',
    participationType: 'فردی',
    realOutputs: ['غزل'],
    startDate: '۱۴۰۳',
    endDateOrOngoing: 'ادامه‌دار',
    experienceDuration: '۲ سال',
    environments: [{ url: 'https://eitaa.com/testpoem', platform: 'eitaa', crawled: false, ownershipVerified: false }],
    attachments: [],
    rawAiConfidencePercent: 98,
  });

  // 11. All 28 mandatory fields present
  const expectedKeys = Object.keys(MANDATORY_CARD_FIELD_LABELS);
  assert.equal(result.fieldAssessments.length, expectedKeys.length);
  for (const key of expectedKeys) {
    assert.ok(result.fieldAssessments.some((f) => f.fieldKey === key));
  }

  // 4 & 12. Without independent evidence, confidence is strictly < 90% and never verified_by_human or approved
  assert.equal(result.hasIndependentEvidence, false);
  assert.ok(result.scoreBreakdown.aiConfidence < 90);
  assert.equal(HUMAN_ONLY_DOSSIER_STATUSES.has(result.caseStatus), false);
  assert.equal(
    result.fieldAssessments.some((f) => f.status === 'verified_by_human'),
    false
  );

  // 13. Unverified ownership claim routes to ownership_claim priority
  assert.equal(result.queuePriority, 'ownership_claim');
});

test('7: verify-environment never returns verified=true without real observation', async () => {
  const h = await createTestHarness();
  try {
    // Forged code not issued by server -> 400
    const forged = await reqJson(`${h.baseUrl}/api/activity/verify-environment`, {
      method: 'POST',
      cookie: h.userCookie,
      body: {
        url: 'https://eitaa.com/mychannel',
        platform: 'eitaa',
        verificationCode: 'ESH-123456',
        method: 'official_bot',
      },
    });
    assert.equal(forged.status, 400);

    // Server-issued challenge for official_bot -> returns verified: false, status: prototype
    const chal = await reqJson(`${h.baseUrl}/api/activity/verify-environment/challenge`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { url: 'https://eitaa.com/mychannel', platform: 'eitaa', method: 'official_bot' },
    });
    assert.equal(chal.status, 201);
    const code = String(chal.data.verificationCode);

    const check = await reqJson(`${h.baseUrl}/api/activity/verify-environment`, {
      method: 'POST',
      cookie: h.userCookie,
      body: {
        url: 'https://eitaa.com/mychannel',
        platform: 'eitaa',
        verificationCode: code,
        method: 'official_bot',
      },
    });
    assert.equal(check.status, 200);
    assert.equal(check.data.verified, false);
    assert.equal(check.data.status, 'prototype');
  } finally {
    await h.cleanup();
  }
});

test('8 & 15: public GET policy hides internal prompts; admin rollback restores policy & prompt version', async () => {
  const h = await createTestHarness();
  try {
    // Save policy v2 with custom prompt
    const saveV2 = await reqJson(`${h.baseUrl}/api/smart-dossier/policy`, {
      method: 'PUT',
      cookie: h.adminCookie,
      body: {
        updatedBy: 'مدیر تست',
        changeReason: 'تست نسخه ۲',
        policy: {
          clarificationPlaybook: {
            ...h.dossierRepo.getPolicy().clarificationPlaybook!,
            systemPromptPass1: 'SECRET_INTERNAL_PROMPT_V2',
            processPromptRules: 'SECRET_PROCESS_RULE_V2',
          },
        },
      },
    });
    assert.equal(saveV2.status, 200);
    const v2 = (saveV2.data.policy as { version: number }).version;

    // 8. Public GET policy MUST NOT leak any internal prompt
    const pubRes = await reqJson(`${h.baseUrl}/api/smart-dossier/policy`);
    assert.equal(pubRes.status, 200);
    const serialized = JSON.stringify(pubRes.data);
    assert.ok(!serialized.includes('SECRET_INTERNAL_PROMPT_V2'));
    assert.ok(!serialized.includes('SECRET_PROCESS_RULE_V2'));
    assert.equal(
      (sanitizePolicyForPublic(h.dossierRepo.getPolicy()).clarificationPlaybook as Record<string, unknown>)?.systemPromptPass1,
      undefined
    );

    // Save policy v3 with different prompt
    const saveV3 = await reqJson(`${h.baseUrl}/api/smart-dossier/policy`, {
      method: 'PUT',
      cookie: h.adminCookie,
      body: {
        updatedBy: 'مدیر تست',
        changeReason: 'تست نسخه ۳',
        policy: {
          clarificationPlaybook: {
            ...h.dossierRepo.getPolicy().clarificationPlaybook!,
            systemPromptPass1: 'SECRET_INTERNAL_PROMPT_V3',
          },
        },
      },
    });
    assert.equal(saveV3.status, 200);

    // 15. Rollback to v2 restores SECRET_INTERNAL_PROMPT_V2
    const rbRes = await reqJson(`${h.baseUrl}/api/smart-dossier/policy/rollback`, {
      method: 'POST',
      cookie: h.adminCookie,
      body: { targetVersion: v2, updatedBy: 'مدیر تست', reason: 'بازگشت آزمایشی' },
    });
    assert.equal(rbRes.status, 200);
    const restored = h.dossierRepo.getPolicy();
    assert.equal(restored.clarificationPlaybook?.systemPromptPass1, 'SECRET_INTERNAL_PROMPT_V2');
  } finally {
    await h.cleanup();
  }
});

test('9 & 10: unauthenticated AI endpoints return 401 & rate limit returns 429', async () => {
  const h = await createTestHarness({ aiRateLimitMax: 2 });
  try {
    // 9. Unauthenticated requests rejected with 401
    for (const ep of [
      '/api/activity/analyze-links',
      '/api/activity/interactive-qa',
      '/api/activity/detect-metrics',
      '/api/diagnose',
      '/api/activity/verify-environment',
      '/api/smart-dossier/classify',
    ]) {
      const res = await reqJson(`${h.baseUrl}${ep}`, { method: 'POST', body: {} });
      assert.equal(res.status, 401, `Expected 401 for unauthenticated ${ep}`);
    }

    // 10. Rate limit triggers 429 on 3rd request (max=2)
    await reqJson(`${h.baseUrl}/api/smart-dossier/classify`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { text: 'غزل کلاسیک می‌سرایم', useAi: false },
    });
    await reqJson(`${h.baseUrl}/api/smart-dossier/classify`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { text: 'غزل کلاسیک می‌سرایم', useAi: false },
    });
    const third = await reqJson(`${h.baseUrl}/api/smart-dossier/classify`, {
      method: 'POST',
      cookie: h.userCookie,
      body: { text: 'غزل کلاسیک می‌سرایم', useAi: false },
    });
    assert.equal(third.status, 429);
    assert.ok(third.headers.get('retry-after'));
  } finally {
    await h.cleanup();
  }
});

test('16: backward-compatible DB migration preserves legacy smart_skill_cases rows', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-sd-mig-'));
  const dbPath = path.join(tmpDir, 'legacy.sqlite');
  try {
    // Create a legacy smart_skill_cases table without new columns
    const raw = new DatabaseSync(dbPath);
    raw.exec(`
      CREATE TABLE smart_skill_cases (
        id TEXT PRIMARY KEY,
        activity_card_id TEXT NOT NULL DEFAULT '',
        user_id TEXT NOT NULL DEFAULT '',
        user_phone TEXT NOT NULL DEFAULT '',
        user_full_name TEXT NOT NULL DEFAULT '',
        skill_id TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT '',
        domain TEXT NOT NULL DEFAULT '',
        specialty TEXT NOT NULL DEFAULT '',
        tendency TEXT NOT NULL DEFAULT '',
        user_label TEXT NOT NULL DEFAULT '',
        ai_confidence REAL NOT NULL DEFAULT 0,
        ai_evidence_json TEXT NOT NULL DEFAULT '[]',
        user_confirmed INTEGER NOT NULL DEFAULT 0,
        user_confirmation_note TEXT NOT NULL DEFAULT '',
        is_periodic_renewal INTEGER NOT NULL DEFAULT 0,
        skipped_initial_verification INTEGER NOT NULL DEFAULT 0,
        initial_verification_status TEXT NOT NULL DEFAULT 'pending',
        missing_documents_note TEXT NOT NULL DEFAULT '',
        verifier_name TEXT NOT NULL DEFAULT '',
        verified_at TEXT,
        indicator_scores_json TEXT,
        weights_used_json TEXT,
        final_score REAL,
        level_label TEXT,
        grade TEXT,
        evaluator_name TEXT NOT NULL DEFAULT '',
        evaluator_note TEXT NOT NULL DEFAULT '',
        evaluated_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      INSERT INTO smart_skill_cases (id, skill_id, role, user_label, created_at, updated_at)
      VALUES ('CASE-LEGACY-1', 'SK-001', 'آفرینشگر', 'شعر کلاسیک', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    `);
    raw.close();

    // Open with SmartDossierRepository -> migration runs automatically without losing legacy row
    const repo = new SmartDossierRepository(dbPath);
    const legacy = repo.getCase('CASE-LEGACY-1');
    assert.ok(legacy);
    assert.equal(legacy.skillId, 'SK-001');
    assert.equal(legacy.caseStatus, 'ai_pre_reviewed');
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // Windows SQLite handle release
    }
  }
});
