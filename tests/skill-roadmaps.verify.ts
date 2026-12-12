import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import officialRolesRaw from '../src/data/official-roles.json';
import { computeUserPointBalances } from '../src/gamification/field-catalog';
import { createInitialGamificationSeed } from '../src/gamification/seed';
import {
  advanceMultiRoleCollabParticipant,
  computeSkillRoadmapReport,
  reviewSkillRoadmapMission,
  simulateSkillRoadmapAction,
  submitSkillRoadmapMission,
  validateSkillRoadmapWeights,
} from '../src/gamification/skill-roadmap-engine';
import { GamificationSqliteRepository } from '../server/gamification/database';
import { createGamificationRouter } from '../server/gamification/router';

async function runSkillRoadmapsVerification() {
  console.log('=== 16-Skill Roadmaps & 10 Mandatory Scenarios Verification Suite ===\n');

  const state = createInitialGamificationSeed();

  // 0. Verify official-roles.json is untouched (still 8 roles, 294 rows)
  assert.equal(officialRolesRaw.roles.length, 8);
  assert.equal(officialRolesRaw.totalRows, 294);
  assert.equal(state.skillRoadmaps.length, 16, 'Must seed all 16 selected experimental skill roadmaps');

  // Verify each of the 16 roadmaps: 3 missions, weights 25+35+40=100, experimental flag
  for (const rm of state.skillRoadmaps) {
    assert.equal(rm.isExperimentalTestData, true, `${rm.code} must be flagged experimental`);
    assert.equal(rm.missions.length, 3, `${rm.code} must have 3 stages`);
    const wCheck = validateSkillRoadmapWeights(rm);
    assert.equal(wCheck.valid, true, `${rm.code} weights must sum to 100%`);
    assert.deepEqual(
      rm.missions.map((m) => m.weight),
      [25, 35, 40],
      `${rm.code} default weights must be 25/35/40`
    );
  }

  // Verify topic-level-only flags on #3, #4, #14 and guardrails on #6, #7, #13
  for (const code of ['sr_03_live_host', 'sr_04_influencers', 'sr_14_fact_check']) {
    const rm = state.skillRoadmaps.find((r) => r.code === code)!;
    assert.equal(rm.isTopicLevelOnly, true, `${code} must be flagged isTopicLevelOnly`);
  }
  for (const code of ['sr_06_telegram', 'sr_07_ido_relation', 'sr_13_fiqh_law']) {
    const rm = state.skillRoadmaps.find((r) => r.code === code)!;
    assert.ok(rm.specialGuardrailNote && rm.specialGuardrailNote.length > 20, `${code} must carry explicit guardrail note`);
  }
  console.log('✓ All 16 skill roadmaps validated (hierarchy, 25/35/40 weights, topic flags & guardrails)');

  // Verify 8 role-representative experimental users exist (2 skills each = 16 total)
  const roleUsers = state.userProfiles.filter((u) => u.userId.startsWith('usr-role-'));
  assert.equal(roleUsers.length, 8, 'Must seed 8 role-representative experimental users');
  for (const u of roleUsers) {
    assert.equal(u.skills.length, 2, `${u.userId} must have 2 skills from their role`);
  }
  console.log('✓ All 8 role-representative experimental users validated (2 skills each)');

  // --------------------------------------------------------------------------
  // Run All 10 Mandatory Scenarios on a fresh roadmap (Skill #8: محوریت مساجد for usr-role-4-ambassador)
  // --------------------------------------------------------------------------
  const testUser = 'usr-role-4-ambassador';
  const testRoadmapId = 'sr_08_mosque_local';
  const m1 = 'sr_08_mosque_local_m1';
  const m2 = 'sr_08_mosque_local_m2';
  const m3 = 'sr_08_mosque_local_m3';

  // Scenario 1: Skill registered self-declared only -> 0%, no verified badge
  const rep1 = computeSkillRoadmapReport(state, testUser, testRoadmapId)!;
  assert.equal(rep1.progressPercent, 0);
  assert.equal(rep1.skillDisplayState, 'self_declared');
  assert.equal(rep1.issuedBadges.includes('مهارت احرازشده'), false);
  console.log('✓ Scenario 1 PASSED: Self-declared skill has 0% progress and no verified badge');

  // Scenario 2: Submit portfolio (Stage 1) -> stays 0% until approved -> approve -> 25% + 'نمونه کار ارائه کرده' ONLY
  const sub1 = submitSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m1,
    submissionNote: 'معرفی مسجد جامع محله و سابقه برنامه‌های فرهنگی',
    attachments: [{ type: 'note', title: 'معرفی مسجد', value: 'مسجد جامع حضرت ولی‌عصر (عج)' }],
  });
  assert.equal(sub1.ok, true);
  assert.equal(
    computeSkillRoadmapReport(state, testUser, testRoadmapId)!.progressPercent,
    0,
    'Submitting Stage 1 for review MUST NOT increase progress before approval'
  );
  reviewSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m1,
    decision: 'approved',
    evaluatorName: 'ارزیاب محلی',
    evaluatorNote: 'شواهد اولیه تأیید شد.',
  });
  const rep2 = computeSkillRoadmapReport(state, testUser, testRoadmapId)!;
  assert.equal(rep2.progressPercent, 25);
  assert.equal(rep2.skillDisplayState, 'portfolio_submitted');
  assert.ok(rep2.issuedBadges.includes('نمونه کار ارائه کرده'));
  assert.equal(rep2.issuedBadges.includes('مهارت احرازشده'), false);
  console.log('✓ Scenario 2 PASSED: Stage 1 approved -> 25%, portfolio badge only (NOT verified)');

  // Scenario 3: Practical mission (Stage 2) -> reject -> revise & resubmit -> approve -> 60%
  submitSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m2,
    submissionNote: 'ارسال اولیه ناقص',
  });
  reviewSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m2,
    decision: 'rejected',
    evaluatorName: 'ارزیاب محلی',
    evaluatorNote: 'گزارش هماهنگی با مسئول مسجد پیوست نشده است.',
  });
  assert.equal(
    computeSkillRoadmapReport(state, testUser, testRoadmapId)!.progressPercent,
    25,
    'Rejected mission must NOT increase progress'
  );
  // Revise & resubmit!
  const resub2 = submitSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m2,
    submissionNote: 'اصلاح شد: گزارش کامل اجرای نشست محلی با تأیید مسئول مسجد پیوست شد.',
    attachments: [{ type: 'file', title: 'گزارش فعالیت محلی.pdf', value: 'mosque-report.pdf' }],
  });
  assert.equal(resub2.ok, true);
  assert.equal(resub2.submission?.revisionCount, 1);
  reviewSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m2,
    decision: 'approved',
    evaluatorName: 'ارزیاب محلی',
    evaluatorNote: 'فعالیت عملی باکیفیت انجام شد.',
  });
  const rep3 = computeSkillRoadmapReport(state, testUser, testRoadmapId)!;
  assert.equal(rep3.progressPercent, 60, 'Scenario 3: Stage 1 (25%) + Stage 2 (35%) = 60%');
  assert.ok(rep3.issuedBadges.includes('فعالیت عملی انجام داده'));
  console.log('✓ Scenario 3 PASSED: Stage 2 rejection -> revision -> approval reaches 60%');

  // Scenario 4: Submit Stage 3 (unreviewed) -> MUST NOT reach 100%!
  submitSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m3,
    submissionNote: 'گزارش بازخورد مخاطبان و مسئول مسجد ارسال شد.',
  });
  const rep4 = computeSkillRoadmapReport(state, testUser, testRoadmapId)!;
  assert.equal(rep4.progressPercent, 60, 'Scenario 4: Unreviewed Stage 3 MUST stay at 60%, NOT 100%');
  assert.equal(rep4.pendingReviewMissions, 1);
  console.log('✓ Scenario 4 PASSED: Stage 3 submitted_for_review stays at 60% until evaluator reviews');

  // Scenario 5 & 6: Evaluator approves Stage 3 WITHOUT official verification -> 100% evaluated, NO verified badge!
  // (Verify on seeded Skill #7 of usr-role-4-ambassador first!)
  const repSkill7 = computeSkillRoadmapReport(state, 'usr-role-4-ambassador', 'sr_07_ido_relation')!;
  assert.equal(repSkill7.progressPercent, 100, 'Scenario 6: Roadmap reaches 100%');
  assert.equal(repSkill7.skillDisplayState, 'evaluated', 'Scenario 6: Skill is evaluated, NOT verified');
  assert.equal(
    repSkill7.issuedBadges.includes('مهارت احرازشده'),
    false,
    'Scenario 6: Verified badge MUST NOT be issued when evaluator does not verify skill!'
  );

  // Now evaluator approves & verifies Stage 3 of Skill #8 -> 100% + verified badge!
  reviewSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m3,
    decision: 'approved',
    evaluatorName: 'ارزیاب فعالیت‌های محلی',
    evaluatorNote: 'کیفیت اجرا و بازخورد تأیید و مهارت احراز شد.',
    skillVerificationDecision: 'verified',
    evaluatedSkillLevel: 4,
  });
  const rep5 = computeSkillRoadmapReport(state, testUser, testRoadmapId)!;
  assert.equal(rep5.progressPercent, 100);
  assert.equal(rep5.skillDisplayState, 'verified');
  assert.equal(rep5.evaluatedSkillLevel, 4);
  assert.ok(rep5.issuedBadges.includes('مهارت ارزیابی شده'));
  assert.ok(rep5.issuedBadges.includes('مهارت احرازشده'));
  console.log('✓ Scenarios 5 & 6 PASSED: 100% verified vs 100% evaluated-without-verification strictly separated');

  // Scenario 7: Skill 1 of usr-role-1-creator is verified, Skill 2 (سفالگری) stays self_declared!
  const creatorSkill1 = computeSkillRoadmapReport(state, 'usr-role-1-creator', 'sr_01_essay')!;
  const creatorSkill2 = computeSkillRoadmapReport(state, 'usr-role-1-creator', 'sr_02_pottery')!;
  assert.equal(creatorSkill1.skillDisplayState, 'verified');
  assert.equal(creatorSkill1.progressPercent, 100);
  assert.equal(creatorSkill2.skillDisplayState, 'self_declared');
  assert.equal(creatorSkill2.progressPercent, 0);
  console.log('✓ Scenario 7 PASSED: Verifying 1 skill leaves user’s 2nd skill strictly self_declared & 0%');

  // Scenario 8: Resubmitting / re-approving already approved mission produces ZERO duplicate points or badges
  const xpBeforeDup = computeUserPointBalances(testUser, state).byCode.progress;
  const badgesBeforeDup = state.userBadges.filter((b) => b.userId === testUser).length;
  const dupSub = submitSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m3,
    submissionNote: 'تلاش تکراری ارسال',
  });
  assert.equal(dupSub.duplicate, true);
  reviewSkillRoadmapMission({
    state,
    userId: testUser,
    roadmapId: testRoadmapId,
    missionId: m3,
    decision: 'approved',
    evaluatorName: 'ارزیاب فعالیت‌های محلی',
    evaluatorNote: 'تأیید تکراری',
    skillVerificationDecision: 'verified',
    evaluatedSkillLevel: 4,
  });
  assert.equal(computeUserPointBalances(testUser, state).byCode.progress, xpBeforeDup);
  assert.equal(state.userBadges.filter((b) => b.userId === testUser).length, badgesBeforeDup);
  console.log('✓ Scenario 8 PASSED: Duplicate mission submission/approval grants ZERO duplicate rewards');

  // Scenario 9: Admin changes weights (rejects sum != 100%, accepts 20/30/50 -> recalculates 60% -> 50%!)
  const rm10 = state.skillRoadmaps.find((r) => r.id === 'sr_10_ai_agent')!;
  assert.equal(
    computeSkillRoadmapReport(state, 'usr-role-5-technologist', 'sr_10_ai_agent')!.progressPercent,
    60
  );
  // Test invalid weight sum rejection
  const badClone = JSON.parse(JSON.stringify(rm10));
  badClone.missions[0].weight = 20;
  badClone.missions[1].weight = 30;
  badClone.missions[2].weight = 30; // sum 80 != 100
  assert.equal(validateSkillRoadmapWeights(badClone).valid, false, 'Sum != 100% must be rejected');

  // Apply valid new weights: 20 + 30 + 50 = 100
  rm10.missions[0].weight = 20;
  rm10.missions[1].weight = 30;
  rm10.missions[2].weight = 50;
  assert.equal(validateSkillRoadmapWeights(rm10).valid, true);
  assert.equal(
    computeSkillRoadmapReport(state, 'usr-role-5-technologist', 'sr_10_ai_agent')!.progressPercent,
    50,
    'Scenario 9: Recalculated progress with weights 20+30 must be 50%'
  );
  console.log('✓ Scenario 9 PASSED: Weight validation (sum=100%) and dynamic progress recalculation verified');

  // Scenario 10: Multi-role collaboration (4 roles) — independent shares & badge ONLY on outcome_confirmed!
  const collab = state.multiRoleCollaborations[0];
  assert.equal(collab.participants.length, 4);
  const creatorHasCollabBefore = state.userBadges.some(
    (b) => b.userId === 'usr-role-1-creator' && b.badgeId === 'badge_collaborator'
  );
  assert.equal(creatorHasCollabBefore, false, 'Delivered (stage 4) must NOT grant collaborator badge yet');
  advanceMultiRoleCollabParticipant({
    state,
    collabId: collab.id,
    userId: 'usr-role-1-creator',
    nextStage: 'outcome_confirmed',
    evaluatorNote: 'نتیجه نهایی تأیید شد.',
    actor: 'ناظر پروژه',
  });
  assert.equal(
    state.userBadges.some(
      (b) => b.userId === 'usr-role-1-creator' && b.badgeId === 'badge_collaborator' && b.status === 'active'
    ),
    true,
    'Scenario 10: Collaborator badge granted ONLY after outcome_confirmed'
  );
  assert.equal(
    state.userBadges.some(
      (b) => b.userId === 'usr-role-3-distributor' && b.badgeId === 'badge_collaborator'
    ),
    false,
    'Scenario 10: Other participant still in_progress must NOT receive badge'
  );
  console.log('✓ Scenario 10 PASSED: Multi-role collaboration tracks independent shares & stages');

  // Dry-Run Lab Simulator test (zero mutation!)
  const preSimPct = computeSkillRoadmapReport(state, 'usr-role-7-authority', 'sr_13_fiqh_law')!.progressPercent;
  const drySim = simulateSkillRoadmapAction({
    state,
    mode: 'dry_run',
    action: 'approve_and_verify',
    userId: 'usr-role-7-authority',
    roadmapId: 'sr_13_fiqh_law',
    missionId: 'sr_13_fiqh_law_m3',
    evaluatedSkillLevel: 4,
  });
  assert.equal(drySim.before?.progressPercent, 60);
  assert.equal(drySim.after?.progressPercent, 100);
  assert.equal(
    computeSkillRoadmapReport(state, 'usr-role-7-authority', 'sr_13_fiqh_law')!.progressPercent,
    preSimPct,
    'Lab Dry-Run MUST NOT mutate real user state'
  );
  console.log('✓ Dry-Run Lab Simulator PASSED: Accurate preview (60% -> 100%) with zero real mutation');

  // SQLite v3 persistence & live Express REST API test for Skill Roadmaps Lab
  const tmpDb = path.join(os.tmpdir(), `eshragh-skill-lab-v3-${Date.now()}.sqlite`);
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
    // Reject invalid weight sum via API (400)
    const badRes = await fetch(`${baseUrl}/skill-roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: badClone }),
    });
    assert.equal(badRes.status, 400, 'API must reject skill roadmap whose active weights != 100%');

    // Create brand-new zero-code skill roadmap via API (200)
    const customRm = JSON.parse(JSON.stringify(rm10));
    customRm.id = 'sr_zero_code_17';
    customRm.code = 'sr_zero_code_17';
    customRm.skillTitle = 'تدوین مستند (ساخته‌شده بدون کد)';
    customRm.skillId = 'exp-sk-17-custom';
    const okRes = await fetch(`${baseUrl}/skill-roadmaps`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ item: customRm }),
    });
    assert.equal(okRes.status, 200);

    // Dry-run simulate via HTTP API
    const simHttp = await fetch(`${baseUrl}/skill-roadmaps/simulate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        mode: 'dry_run',
        action: 'approve',
        userId: 'usr-role-7-authority',
        roadmapId: 'sr_13_fiqh_law',
        missionId: 'sr_13_fiqh_law_m3',
      }),
    });
    assert.equal(simHttp.status, 200);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    repo1.close();
  }

  // Reopen SQLite v3 DB to confirm persistence
  const repo2 = new GamificationSqliteRepository(tmpDb);
  assert.equal(repo2.getSnapshot().skillRoadmaps.length, 17, '16 seeded + 1 custom zero-code roadmap persisted');
  repo2.close();

  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tmpDb}${suffix}`);
    } catch {
      // ignore
    }
  }
  console.log('✓ SQLite v3 & Express REST API PASSED: All 16 + custom zero-code roadmaps persisted');

  // Print clean per-skill report across all 16 roadmaps
  console.log('\n--- Per-Skill Experimental Report (16/16 Roadmaps) ---');
  const freshSeed = createInitialGamificationSeed();
  freshSeed.skillRoadmaps.forEach((rm, i) => {
    const uid = rm.assignedUserIds[0];
    const rpt = computeSkillRoadmapReport(freshSeed, uid, rm.id)!;
    console.log(
      `${String(i + 1).padStart(2, '0')}. [${rm.roleTitle}] ${rm.skillTitle} => ${rpt.progressPercent}% | state=${rpt.skillDisplayState} | badges=[${rpt.issuedBadges.join(', ')}]`
    );
  });

  console.log('\n🎉 ALL 16 SKILL ROADMAPS & 10 MANDATORY SCENARIOS PASSED 100%!');
}

runSkillRoadmapsVerification().catch((err) => {
  console.error('❌ Skill Roadmaps verification failed:', err);
  process.exit(1);
});
