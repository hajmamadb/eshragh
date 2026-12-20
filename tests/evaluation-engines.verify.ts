import assert from 'node:assert/strict';
import {
  allocateMonthlyStandardHours,
  computeDistributorEnvironmentScore,
  computeRollingAverage,
  computeSkillGradeFromPolicy,
  computeStandardHours,
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG,
  DEFAULT_EVALUATION_POLICY_CONFIG,
  lookupStatTierScore,
} from '../src/lib/evaluation-engines';

// 1. Amin 1405 Grade Thresholds (Art. 7)
assert.equal(computeSkillGradeFromPolicy(40, DEFAULT_EVALUATION_POLICY_CONFIG), 'D');
assert.equal(computeSkillGradeFromPolicy(41, DEFAULT_EVALUATION_POLICY_CONFIG), 'C');
assert.equal(computeSkillGradeFromPolicy(60, DEFAULT_EVALUATION_POLICY_CONFIG), 'C');
assert.equal(computeSkillGradeFromPolicy(61, DEFAULT_EVALUATION_POLICY_CONFIG), 'B');
assert.equal(computeSkillGradeFromPolicy(80, DEFAULT_EVALUATION_POLICY_CONFIG), 'B');
assert.equal(computeSkillGradeFromPolicy(81, DEFAULT_EVALUATION_POLICY_CONFIG), 'A');
assert.equal(computeSkillGradeFromPolicy(100, DEFAULT_EVALUATION_POLICY_CONFIG), 'A');

// 2. Amin 1405 10 Time Tiers (Art. 10)
assert.equal(computeStandardHours(1, 'A', DEFAULT_EVALUATION_POLICY_CONFIG), 9);
assert.equal(computeStandardHours(1, 'B', DEFAULT_EVALUATION_POLICY_CONFIG), 5);
assert.equal(computeStandardHours(1, 'C', DEFAULT_EVALUATION_POLICY_CONFIG), 3);
assert.equal(computeStandardHours(10, 'A', DEFAULT_EVALUATION_POLICY_CONFIG), 4380);
assert.equal(computeStandardHours(10, 'B', DEFAULT_EVALUATION_POLICY_CONFIG), 2628);
assert.equal(computeStandardHours(10, 'C', DEFAULT_EVALUATION_POLICY_CONFIG), 1460);
assert.equal(computeStandardHours(5, 'D', DEFAULT_EVALUATION_POLICY_CONFIG), 0);

// 3. Monthly Cap 180h & Carry-Over (500h -> [180, 180, 140])
const alloc = allocateMonthlyStandardHours(500, DEFAULT_EVALUATION_POLICY_CONFIG);
assert.equal(alloc.length, 3);
assert.equal(alloc[0].allocatedHours, 180);
assert.equal(alloc[1].allocatedHours, 180);
assert.equal(alloc[2].allocatedHours, 140);

// 4. Rolling 3-Month Active Average (zero-activity months excluded from denominator)
const roll1 = computeRollingAverage(
  [
    { monthKey: '1405-01', scores: [] },
    { monthKey: '1405-02', scores: [120] },
    { monthKey: '1405-03', scores: [] },
    { monthKey: '1405-04', scores: [180] },
    { monthKey: '1405-05', scores: [60] },
  ],
  3
);
assert.equal(roll1.averageScore, 120);
assert.equal(roll1.activeMonthsUsed, 3);

// 5. Distributor PDF Stat Tiers (0..100 scale)
assert.equal(lookupStatTierScore(500, DEFAULT_DISTRIBUTOR_EVAL_CONFIG.memberTiers), 40);
assert.equal(lookupStatTierScore(25000, DEFAULT_DISTRIBUTOR_EVAL_CONFIG.memberTiers), 80);
assert.equal(lookupStatTierScore(60000, DEFAULT_DISTRIBUTOR_EVAL_CONFIG.memberTiers), 100);
assert.equal(lookupStatTierScore(60000, DEFAULT_DISTRIBUTOR_EVAL_CONFIG.viewTiers), 100);

// 6. Distributor PDF Scoring: Qualitative Audience, Multiplicative Bonus, Cap 100, Strengths/Weaknesses, Amin Days
const distRes = computeDistributorEnvironmentScore(
  {
    userId: 'u1',
    userFullName: 'تست توزیع‌گر',
    environmentId: 'env1',
    environmentTitle: 'کانال بله',
    environmentUrl: 'https://ble.ir/test',
    environmentType: 'messenger',
    isPrimaryEnvironment: true,
    platformGroupId: 'low', // +20% niche platform
    topicGroupId: 'low', // +20% niche topic -> total +40%
    memberCount: 10000,
    avgViews: 5000,
    avgLikes: 500,
    avgComments: 100,
    parameterScores: {
      religious_content: 10,
      story: 8,
      avatar_design: -3,
    },
    aminReportCount: 25,
    evaluatorName: 'ارزیاب',
  },
  DEFAULT_DISTRIBUTOR_EVAL_CONFIG
);

assert.equal(distRes.platformBonusPercent, 20);
assert.equal(distRes.topicBonusPercent, 20);
assert.ok(distRes.finalScore <= 100 && distRes.finalScore >= 0);
assert.ok(distRes.qualitativeAudience > 0);
assert.ok(distRes.strengths.length >= 1);
assert.ok(distRes.weaknesses.length >= 1);
assert.ok(
  !distRes.strengths.some((s) => s.includes('تعداد اعضا') || s.includes('میانگین بازدید'))
);
assert.ok(distRes.aminDaysAwarded <= 90);

console.log('ALL EVALUATION ENGINE TESTS PASSED!', {
  finalScore: distRes.finalScore,
  levelLabel: distRes.levelLabel,
  qualitativeAudience: distRes.qualitativeAudience,
  aminDaysAwarded: distRes.aminDaysAwarded,
  strengths: distRes.strengths,
  weaknesses: distRes.weaknesses,
});
