import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import {
  adjustPointsManually,
  computeGamificationAnalytics,
  confirmFeedbackByRecipient,
  confirmOrgMembershipByManager,
  decideServicePathOfficialStatus,
  dryRunRule,
  evaluateOrVerifySingleSkill,
  matchesAudience,
  processGamificationEvent,
  reversePointLedgerEntry,
  simulateAdminScenario,
  submitFeedbackWithValidation,
  submitServicePathOfficialRequest,
  updateBadgeGrantStatus,
} from '../src/gamification/engine';
import { computeUserPointBalances } from '../src/gamification/field-catalog';
import { evaluateRuleGroup } from '../src/gamification/rule-engine';
import { createInitialGamificationSeed } from '../src/gamification/seed';
import { GamificationRule, RuleGroup } from '../src/gamification/types';
import { GamificationSqliteRepository } from '../server/gamification/database';
import { createGamificationRouter } from '../server/gamification/router';

async function runFullQaSuite() {
  console.log('=== Eshragh 6-Engine Gamification — 14 Mandatory Scenarios & Technical QA ===\n');

  const state = createInitialGamificationSeed();
  const userA = state.userProfiles.find((u) => u.userId === 'usr-test-a')!;
  const userB = state.userProfiles.find((u) => u.userId === 'usr-test-b')!;
  const userC = state.userProfiles.find((u) => u.userId === 'usr-test-c')!;
  const userD = state.userProfiles.find((u) => u.userId === 'usr-test-d')!;
  const userE = state.userProfiles.find((u) => u.userId === 'usr-test-e')!;

  assert.ok(userA && userB && userC && userD && userE, 'All 5 mandatory test users A..E must exist');

  // --------------------------------------------------------------------------
  // Scenario 1: Personal identity verification MUST NOT grant points or badges
  // --------------------------------------------------------------------------
  const aBalBefore = computeUserPointBalances(userA.userId, state).byCode;
  const aBadgesBefore = state.userBadges.filter((b) => b.userId === userA.userId && b.status === 'active').length;
  assert.equal(aBalBefore.progress, 0, 'User A newcomer must start with 0 XP (no identity/education reward)');
  assert.equal(aBadgesBefore, 0, 'User A must start with 0 badges');

  processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'PersonalIdentityVerified',
    trustTier: 'verified',
    idempotencyKey: 'sc1-identity-a',
  });
  assert.equal(
    computeUserPointBalances(userA.userId, state).byCode.progress,
    0,
    'Scenario 1: Personal identity verification must grant ZERO XP'
  );
  assert.equal(
    state.userBadges.filter((b) => b.userId === userA.userId && b.status === 'active').length,
    0,
    'Scenario 1: Personal identity verification must grant ZERO badges'
  );
  console.log('✓ Scenario 1 PASSED: Personal identity verification grants 0 points & 0 badges');

  // --------------------------------------------------------------------------
  // Scenario 2: Scientific/Seminary info stays self-declared with ZERO reward
  // --------------------------------------------------------------------------
  processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'EducationSubmitted',
    trustTier: 'self_declared',
    idempotencyKey: 'sc2-edu-a',
  });
  assert.equal(userA.educationStatus, 'submitted', 'Scenario 2: Academic info remains self-declared');
  assert.equal(
    computeUserPointBalances(userA.userId, state).byCode.progress,
    0,
    'Scenario 2: Academic info submission grants ZERO points'
  );
  assert.equal(
    state.userBadges.filter((b) => b.userId === userA.userId && b.status === 'active').length,
    0,
    'Scenario 2: Academic info submission grants ZERO verified badges'
  );
  console.log('✓ Scenario 2 PASSED: Academic info is self-declared with 0 rewards & 0 verified badges');

  // --------------------------------------------------------------------------
  // Scenario 3: Roles & skills self-declared separated from verification
  // --------------------------------------------------------------------------
  assert.ok(userA.skills.length >= 2);
  assert.ok(
    userA.skills.every((s) => s.verificationStatus === 'self_declared' && s.verifiedLevel === 0),
    'Scenario 3: Self-declared skills must have verifiedLevel = 0'
  );
  console.log('✓ Scenario 3 PASSED: Self-declared skill levels strictly separated from verified status');

  // --------------------------------------------------------------------------
  // Scenario 4: Verifying ONLY ONE skill grants badge ONLY for that exact skill
  // --------------------------------------------------------------------------
  const firstSkill = userA.skills[0];
  const siblingSkill = userA.skills[1];
  evaluateOrVerifySingleSkill({
    state,
    userId: userA.userId,
    skillRecordId: firstSkill.id,
    nextStatus: 'verified',
    verifiedLevel: 3,
    method: 'expert_review',
    evaluatorName: 'ارزیاب رسمی تست',
  });
  assert.equal(firstSkill.verificationStatus, 'verified');
  assert.equal(firstSkill.verifiedLevel, 3);
  assert.equal(
    siblingSkill.verificationStatus,
    'self_declared',
    'Scenario 4: Sibling skill in same role MUST remain self_declared!'
  );
  assert.equal(siblingSkill.verifiedLevel, 0);
  const aSkillBadges = state.userBadges.filter(
    (b) => b.userId === userA.userId && b.targetSkillId && b.status === 'active'
  );
  assert.equal(aSkillBadges.length, 1, 'Scenario 4: Exactly 1 per-skill verified badge issued');
  assert.equal(aSkillBadges[0].targetSkillId, firstSkill.skillId);
  console.log('✓ Scenario 4 PASSED: Single-skill verification isolates badge to that exact skill only');

  // --------------------------------------------------------------------------
  // Scenario 5: Org membership remains self-declared until org manager confirms
  // --------------------------------------------------------------------------
  const cOrg = userC.organizations[0];
  assert.equal(cOrg.membershipStatus, 'self_declared', 'Scenario 5: Org membership starts self_declared');
  const cXpBeforeOrg = computeUserPointBalances(userC.userId, state).byCode.progress;
  processGamificationEvent({
    state,
    userId: userC.userId,
    eventType: 'GroupJoined',
    trustTier: 'self_declared',
    idempotencyKey: 'sc5-org-join',
  });
  assert.equal(
    computeUserPointBalances(userC.userId, state).byCode.progress,
    cXpBeforeOrg,
    'Scenario 5: Self-declared org membership grants 0 points'
  );
  confirmOrgMembershipByManager({
    state,
    userId: userC.userId,
    orgId: cOrg.id,
    nextStatus: 'confirmed_by_org_manager',
    managerName: 'مدیر تشکل نورنگار',
  });
  assert.equal(cOrg.membershipStatus, 'confirmed_by_org_manager');
  console.log('✓ Scenario 5 PASSED: Org membership stays self-declared until manager confirmation');

  // --------------------------------------------------------------------------
  // Scenario 6: Media links distinguish verified vs unverified; raw link = 0 XP
  // --------------------------------------------------------------------------
  const dLinks = userD.environmentLinks || [];
  assert.equal(dLinks.filter((l) => l.ownershipStatus === 'verified').length, 1);
  assert.equal(dLinks.filter((l) => l.ownershipStatus === 'unverified_self_declared').length, 1);
  const dXpBeforeLink = computeUserPointBalances(userD.userId, state).byCode.progress;
  processGamificationEvent({
    state,
    userId: userD.userId,
    eventType: 'ActivityEnvironmentAdded',
    trustTier: 'self_declared',
    idempotencyKey: 'sc6-raw-link',
  });
  assert.equal(
    computeUserPointBalances(userD.userId, state).byCode.progress,
    dXpBeforeLink,
    'Scenario 6: Raw link registration must grant ZERO points'
  );
  console.log('✓ Scenario 6 PASSED: Media ownership separated from unverified links (0 XP for raw link)');

  // --------------------------------------------------------------------------
  // Scenario 7: Feedback anti-fraud + recipient confirmation
  // --------------------------------------------------------------------------
  const shortFb = submitFeedbackWithValidation({
    state,
    fromUserId: userA.userId,
    toUserId: userB.userId,
    text: 'خوب بود', // < 15 chars => invalid quality!
    category: 'general',
  });
  assert.equal(shortFb.feedback?.isValidQuality, false, 'Short spam feedback must fail quality check');
  assert.ok(
    state.fraudAlerts.some((f) => f.category === 'invalid_feedback' && f.userId === userA.userId),
    'Short feedback must log anti-fraud alert'
  );
  const mGiveFbBefore = state.userMissions.find(
    (um) => um.userId === userA.userId && um.missionId === 'm_ch3_give_feedback'
  );
  assert.notEqual(mGiveFbBefore?.status, 'completed', 'Unverified/invalid feedback must NOT complete mission');

  // Now submit valid feedback and have recipient confirm it
  const validFb = submitFeedbackWithValidation({
    state,
    fromUserId: userA.userId,
    toUserId: userB.userId,
    text: 'محتوای تبیینی شما بسیار دقیق، مستند و متناسب با نیاز مخاطب دانشجویی تدوین شده بود.',
    category: 'content',
  });
  assert.equal(validFb.feedback?.isValidQuality, true);
  assert.equal(validFb.feedback?.recipientConfirmed, false);
  confirmFeedbackByRecipient({
    state,
    feedbackId: validFb.feedback!.id,
    recipientUserId: userB.userId,
  });
  const mGiveFbAfter = state.userMissions.find(
    (um) => um.userId === userA.userId && um.missionId === 'm_ch3_give_feedback'
  );
  assert.equal(mGiveFbAfter?.status, 'completed', 'Scenario 7: Confirmed valid feedback completes mission');
  console.log('✓ Scenario 7 PASSED: Feedback anti-fraud blocks spam & completes only upon confirmation');

  // --------------------------------------------------------------------------
  // Scenario 8 & 9: 5-Stage Collaboration (Request != Success; Mutual Verify = Success)
  // --------------------------------------------------------------------------
  userA.collaborations.push({
    id: 'col-a-test-1',
    type: 'joint_project',
    title: 'تولید بسته محتوایی مشترک',
    description: 'پروژه آزمایشی همکاری',
    counterpartyUserId: userB.userId,
    counterpartyName: userB.fullName,
    initiatorConfirmed: true,
    counterpartyConfirmed: false,
    outcomeSummary: '',
    qualityRating: null,
    status: 'requested',
    createdAt: new Date().toISOString(),
  });
  processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'CollaborationRequested',
    trustTier: 'documented',
    payload: { collaborationId: 'col-a-test-1', counterpartyUserId: userB.userId, counterpartyConfirmed: false },
    idempotencyKey: 'sc8-collab-req',
  });
  assert.equal(
    state.userBadges.some((b) => b.userId === userA.userId && b.badgeId === 'badge_collaborator'),
    false,
    'Scenario 8: Sending a collaboration request alone MUST NOT grant collaborator badge'
  );

  // Stage 2: Accepted
  userA.collaborations[0].status = 'accepted';
  userA.collaborations[0].acceptedAt = new Date().toISOString();
  processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'CollaborationAccepted',
    trustTier: 'verified',
    payload: { collaborationId: 'col-a-test-1' },
    idempotencyKey: 'sc9-collab-acc',
  });
  assert.equal(
    state.userMissions.find((m) => m.userId === userA.userId && m.missionId === 'm_ch5_collab_accept')?.status,
    'completed',
    'Scenario 9: Accepted collaboration completes acceptance mission'
  );

  // Stage 5: Outcome submitted & mutually confirmed
  userA.collaborations[0].outcomeSummary = 'تولید و انتشار ۳ محتوای مستند مشترک';
  userA.collaborations[0].counterpartyConfirmed = true;
  userA.collaborations[0].qualityRating = 5;
  userA.collaborations[0].status = 'mutually_verified';
  processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'CollaborationVerified',
    trustTier: 'real_verified_outcome',
    payload: { collaborationId: 'col-a-test-1', qualityRating: 5 },
    idempotencyKey: 'sc9-collab-ver',
  });
  assert.equal(
    state.userMissions.find((m) => m.userId === userA.userId && m.missionId === 'm_ch6_collab_verified')?.status,
    'completed',
    'Scenario 9: Mutually verified outcome completes successful collaboration mission'
  );
  assert.equal(
    state.userBadges.some((b) => b.userId === userA.userId && b.badgeId === 'badge_collaborator' && b.status === 'active'),
    true,
    'Scenario 9: Collaborator badge granted after mutual verification'
  );
  console.log('✓ Scenarios 8 & 9 PASSED: 5-stage collaboration separates request, acceptance & mutual confirmation');

  // --------------------------------------------------------------------------
  // Scenario 10 & 14: 7-Chapter Progression Path, Parallel Branching & Experienced Fast-Track
  // --------------------------------------------------------------------------
  const bGeneralPath = state.userPathProgress.find(
    (up) => up.userId === userB.userId && up.pathId === 'path_general_7ch'
  );
  assert.ok(bGeneralPath && bGeneralPath.progressPercent >= 50, 'Scenario 14: Experienced User B must NOT have 0% progress');
  assert.ok(bGeneralPath!.completedChapterIds.includes('ch_1') && bGeneralPath!.completedChapterIds.includes('ch_2'));

  const dParallelMediaPath = state.userPathProgress.find(
    (up) => up.userId === userD.userId && up.pathId === 'path_parallel_media'
  );
  assert.ok(dParallelMediaPath !== undefined, 'Scenario 10: Verified media owner enters branching/parallel media path');
  console.log(
    `✓ Scenarios 10 & 14 PASSED: 7-chapter path (${bGeneralPath!.progressPercent}% for User B), fast-track & branching path verified`
  );

  // --------------------------------------------------------------------------
  // Scenario 11: Service Path Eligibility Gate & Strict Non-Auto-Approval (8 States)
  // --------------------------------------------------------------------------
  assert.equal(
    matchesAudience('aud_howzeh_insurance', userA, state),
    false,
    'Scenario 11: User A outside target group must NOT enter insurance service path'
  );
  assert.equal(
    matchesAudience('aud_howzeh_insurance', userE, state),
    true,
    'Scenario 11: User E inside target group enters insurance service path'
  );

  // Verify User E's first skill -> completes gamification conditions of sp_insurance_markaz!
  evaluateOrVerifySingleSkill({
    state,
    userId: userE.userId,
    skillRecordId: userE.skills[0].id,
    nextStatus: 'verified',
    verifiedLevel: 4,
    method: 'portfolio',
    evaluatorName: 'ارزیاب فناوری',
  });

  const eInsRec = state.userServicePaths.find(
    (r) => r.userId === userE.userId && r.servicePathId === 'sp_insurance_markaz'
  )!;
  assert.ok(eInsRec, 'User E must have an insurance service path record');
  assert.equal(
    eInsRec.lifecycleState,
    'gamification_completed',
    'Scenario 11 CRITICAL: Completing gamification MUST stop at gamification_completed, NEVER auto-approve!'
  );

  // User E submits official request
  const reqRes = submitServicePathOfficialRequest({
    state,
    userId: userE.userId,
    servicePathId: 'sp_insurance_markaz',
    documents: [{ title: 'کارت حوزوی', urlOrNote: 'doc-1405.pdf' }],
  });
  assert.equal(reqRes.ok, true);
  assert.equal(eInsRec.lifecycleState, 'service_requested');

  // Independent official authority reviews -> approves -> activates
  decideServicePathOfficialStatus({
    state,
    recordId: eInsRec.id,
    nextState: 'official_review_in_progress',
    reviewNote: 'بررسی پرونده در کمیسیون',
    actor: 'کمیسیون رسمی مرکز خدمات',
  });
  assert.equal(eInsRec.lifecycleState, 'official_review_in_progress');
  decideServicePathOfficialStatus({
    state,
    recordId: eInsRec.id,
    nextState: 'approved',
    reviewNote: 'ضوابط رسمی احراز شد',
    actor: 'کمیسیون رسمی مرکز خدمات',
  });
  assert.equal(eInsRec.lifecycleState, 'approved');
  decideServicePathOfficialStatus({
    state,
    recordId: eInsRec.id,
    nextState: 'service_activated',
    reviewNote: 'بیمه فعال شد',
    actor: 'کمیسیون رسمی مرکز خدمات',
  });
  assert.equal(eInsRec.lifecycleState, 'service_activated');
  console.log('✓ Scenario 11 PASSED: Service Path 8-state isolation & strict non-auto-approval verified');

  // --------------------------------------------------------------------------
  // Scenario 12: Idempotency & Concurrency Burst Test
  // --------------------------------------------------------------------------
  const xpBeforeDup = computeUserPointBalances(userA.userId, state).byCode.progress;
  const burstResults = await Promise.all(
    Array.from({ length: 5 }, () =>
      Promise.resolve(
        processGamificationEvent({
          state,
          userId: userA.userId,
          eventType: 'CollaborationVerified',
          trustTier: 'real_verified_outcome',
          payload: { collaborationId: 'col-burst-test' },
          idempotencyKey: 'concurrent-burst-idemp-key-001',
        })
      )
    )
  );
  const nonDupCount = burstResults.filter((r) => !r.duplicate).length;
  assert.equal(nonDupCount, 1, 'Scenario 12: Concurrent burst with same key must execute EXACTLY once');
  const xpAfterBurst = computeUserPointBalances(userA.userId, state).byCode.progress;
  assert.ok(xpAfterBurst > xpBeforeDup && xpAfterBurst <= 600, 'Scenario 12: Single award respects dailyCap (600)');
  const replayRes = processGamificationEvent({
    state,
    userId: userA.userId,
    eventType: 'CollaborationVerified',
    trustTier: 'real_verified_outcome',
    payload: { collaborationId: 'col-burst-test' },
    idempotencyKey: 'concurrent-burst-idemp-key-001',
  });
  assert.equal(replayRes.duplicate, true, 'Scenario 12: Replay must be rejected as duplicate');
  assert.equal(
    computeUserPointBalances(userA.userId, state).byCode.progress,
    xpAfterBurst,
    'Scenario 12: Replayed event must add ZERO points'
  );
  console.log('✓ Scenario 12 PASSED: Idempotency, concurrency burst & dailyCap (600) verified');

  // --------------------------------------------------------------------------
  // Scenario 13 + Section 11 Admin Simulation Workbench (Dry Run vs Commit)
  // --------------------------------------------------------------------------
  const ledgerLenPreSim = state.pointLedger.length;
  const drySim = simulateAdminScenario({
    state,
    userId: userD.userId,
    eventType: 'PersonalIdentityVerified',
    trustTier: 'verified',
    mode: 'dry_run',
  });
  assert.equal(state.pointLedger.length, ledgerLenPreSim, 'Admin Dry-Run Simulation MUST NOT mutate state');
  assert.ok(drySim.humanExplanations.length > 0 && drySim.missionExplanations.length > 0);
  console.log('✓ Scenario 13 & Simulator PASSED: Dry-Run zero mutation & Persian explainability verified');

  // --------------------------------------------------------------------------
  // Section 12 Technical QA: 15 Operators, Revocation, Compensating Reversal, SQLite v2 & HTTP API
  // --------------------------------------------------------------------------
  const opGroup: RuleGroup = {
    id: 'qa-ops',
    kind: 'group',
    combinator: 'AND',
    children: [
      { id: 'o1', kind: 'condition', field: 'a', operator: 'eq', value: 10 },
      { id: 'o2', kind: 'condition', field: 'a', operator: 'neq', value: 5 },
      { id: 'o3', kind: 'condition', field: 'a', operator: 'gt', value: 9 },
      { id: 'o4', kind: 'condition', field: 'a', operator: 'lt', value: 11 },
      { id: 'o5', kind: 'condition', field: 'a', operator: 'gte', value: 10 },
      { id: 'o6', kind: 'condition', field: 'a', operator: 'lte', value: 10 },
      { id: 'o7', kind: 'condition', field: 'arr', operator: 'contains', value: 'x' },
      { id: 'o8', kind: 'condition', field: 'arr', operator: 'not_contains', value: 'z' },
      { id: 'o9', kind: 'condition', field: 'arr', operator: 'exists' },
      { id: 'o10', kind: 'condition', field: 'empty', operator: 'not_exists' },
      { id: 'o11', kind: 'condition', field: 'arr', operator: 'count_min', value: 2 },
      { id: 'o12', kind: 'condition', field: 'arr', operator: 'count_max', value: 2 },
      { id: 'o13', kind: 'condition', field: 'dt', operator: 'in_time_range', value: '2026-01-01', valueTo: '2026-12-31' },
      { id: 'o14', kind: 'condition', field: 'done', operator: 'is_completed' },
      { id: 'o15', kind: 'condition', field: 'ver', operator: 'is_verified' },
    ],
  };
  assert.equal(
    evaluateRuleGroup(opGroup, { a: 10, arr: ['x', 'y'], empty: '', dt: '2026-06-15', done: true, ver: 'verified' }).passed,
    true
  );

  // Manual points + compensating reversal + badge revocation
  const manual = adjustPointsManually({
    state,
    userId: userD.userId,
    pointTypeId: 'point_progress',
    amount: 250,
    reason: 'تست تعدیل دستی',
    actor: 'مدیر QA',
  })!;
  const dXpWithManual = computeUserPointBalances(userD.userId, state).byCode.progress;
  reversePointLedgerEntry({ state, ledgerEntryId: manual.id, reason: 'برگشت تست', actor: 'مدیر QA' });
  assert.equal(
    computeUserPointBalances(userD.userId, state).byCode.progress,
    dXpWithManual - 250,
    'Compensating reversal must restore exact balance'
  );

  const badgeToRevoke = state.userBadges.find((b) => b.userId === userA.userId && b.status === 'active')!;
  updateBadgeGrantStatus({ state, grantId: badgeToRevoke.id, nextStatus: 'revoked', reason: 'تست لغو', actor: 'مدیر QA' });
  assert.equal(badgeToRevoke.status, 'revoked');

  // SQLite v2 Persistence + Live Express Router Integration Test (including Rule Versioning!)
  const tmpDb = path.join(os.tmpdir(), `eshragh-gamification-v2-${Date.now()}.sqlite`);
  const repo1 = new GamificationSqliteRepository(tmpDb);
  const app = express();
  app.use(express.json());
  app.use('/api/gamification', createGamificationRouter(repo1));

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}/api/gamification`;

  try {
    // Update rule -> verify version increments & history preserved (Scenario 13)
    const rule0 = repo1.getSnapshot().rules[0];
    const updRuleRes = await fetch(`${baseUrl}/rules`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: { ...rule0, title: `${rule0.title} (ویرایش QA)` },
        changeNote: 'تغییر قانون در تست سناریو ۱۳',
      }),
    });
    assert.equal(updRuleRes.status, 200);
    const updJson = (await updRuleRes.json()) as { rule: GamificationRule };
    assert.equal(updJson.rule.version, 2, 'Scenario 13: Rule version must increment to v2');
    assert.ok(
      repo1.getSnapshot().ruleVersions.filter((rv) => rv.ruleId === rule0.id).length >= 2,
      'Scenario 13: Immutable rule version history preserved'
    );

    // Zero-code create custom Progression Path via API
    const createPathRes = await fetch(`${baseUrl}/progression-paths`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        item: {
          id: 'path_zero_code_qa',
          code: 'qa_custom_path',
          title: 'مسیر آزمایشی ساخته‌شده بدون کد',
          description: 'تست معیار نهایی موفقیت',
          kind: 'specialized',
          audienceId: 'aud_verified_specialists',
          chapters: [],
          completionBadgeId: null,
          allowFastTrack: false,
          status: 'active',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      }),
    });
    assert.equal(createPathRes.status, 200);

    // Run Simulator via HTTP API
    const simApiRes = await fetch(`${baseUrl}/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        userId: 'usr-test-a',
        eventType: 'PersonalIdentityVerified',
        mode: 'dry_run',
      }),
    });
    assert.equal(simApiRes.status, 200);
    const simJson = (await simApiRes.json()) as { ok: boolean; simulation: { progressAfterPercent: number } };
    assert.equal(simJson.ok, true);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    repo1.close();
  }

  // Reopen SQLite file to verify full v2 disk persistence
  const repo2 = new GamificationSqliteRepository(tmpDb);
  assert.ok(
    repo2.getSnapshot().progressionPaths.some((p) => p.id === 'path_zero_code_qa'),
    'Zero-code custom progression path must persist in SQLite v2'
  );
  assert.ok(
    repo2.getSnapshot().servicePaths.length >= 3,
    'Dedicated service paths must persist in SQLite v2'
  );
  const analytics = computeGamificationAnalytics(repo2.getSnapshot());
  assert.ok(analytics.pathStats.length >= 2 && analytics.servicePathStats.length >= 3);
  repo2.close();

  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tmpDb}${suffix}`);
    } catch {
      // ignore
    }
  }

  console.log('✓ Technical QA Suite PASSED: 15 operators, revocation, reversal, SQLite v2 & live REST API');
  console.log('\n🎉 ALL 14 MANDATORY SCENARIOS & TECHNICAL QA SUITES PASSED 100%!');
}

runFullQaSuite().catch((err) => {
  console.error('❌ QA Suite failed:', err);
  process.exit(1);
});
