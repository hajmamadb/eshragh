import assert from 'node:assert/strict';
import test from 'node:test';
import { processGamificationEvent } from './engine';
import { computeUserPointBalances } from './field-catalog';
import {
  createInitialGamificationSeed,
  ensureOnboardingMilestonesInSnapshot,
  ONBOARDING_MILESTONE_RULE_IDS,
} from './seed';

function sumPoints(userId: string, state: ReturnType<typeof createInitialGamificationSeed>): number {
  return Object.values(computeUserPointBalances(userId, state).byId).reduce((a, b) => a + b, 0);
}

test('onboarding milestone rules award 5 + 10 + 20 = 35 points once per user', () => {
  const state = createInitialGamificationSeed();
  const userId = state.userProfiles[0].userId;
  const beforeTotal = sumPoints(userId, state);

  const r1 = processGamificationEvent({
    state,
    userId,
    eventType: 'UserRegistered',
    trustTier: 'self_declared',
    idempotencyKey: `Onboarding::UserRegistered::${userId}`,
  });
  assert.equal(r1.duplicate, false);
  assert.ok(r1.matchedRuleIds.includes(ONBOARDING_MILESTONE_RULE_IDS.userRegistered));

  const r2 = processGamificationEvent({
    state,
    userId,
    eventType: 'ProfileCompleted',
    trustTier: 'self_declared',
    idempotencyKey: `Onboarding::ProfileCompleted::${userId}`,
  });
  assert.equal(r2.duplicate, false);
  assert.ok(r2.matchedRuleIds.includes(ONBOARDING_MILESTONE_RULE_IDS.profileCompleted));

  const r3 = processGamificationEvent({
    state,
    userId,
    eventType: 'FirstActivityRegistered',
    trustTier: 'documented',
    idempotencyKey: `Onboarding::FirstActivityRegistered::${userId}`,
  });
  assert.equal(r3.duplicate, false);
  assert.ok(r3.matchedRuleIds.includes(ONBOARDING_MILESTONE_RULE_IDS.firstActivityRegistered));

  const afterFirst = sumPoints(userId, state);
  assert.equal(afterFirst - beforeTotal, 35);

  // Re-emitting with same or different idempotencyKey must NOT double-award (isOneTime=true)
  processGamificationEvent({
    state,
    userId,
    eventType: 'UserRegistered',
    trustTier: 'self_declared',
    idempotencyKey: `Onboarding::UserRegistered::${userId}::retry`,
  });
  processGamificationEvent({
    state,
    userId,
    eventType: 'ProfileCompleted',
    trustTier: 'self_declared',
    idempotencyKey: `Onboarding::ProfileCompleted::${userId}::retry`,
  });
  processGamificationEvent({
    state,
    userId,
    eventType: 'FirstActivityRegistered',
    trustTier: 'documented',
    idempotencyKey: `Onboarding::FirstActivityRegistered::${userId}::retry`,
  });

  const afterRetry = sumPoints(userId, state);
  assert.equal(afterRetry - beforeTotal, 35);
});

test('ensureOnboardingMilestonesInSnapshot adds missing rules and preserves admin edits', () => {
  const state = createInitialGamificationSeed();

  // Simulate legacy production DB missing the 3 onboarding rules and 2 new event defs
  state.rules = state.rules.filter(
    (r) =>
      r.id !== ONBOARDING_MILESTONE_RULE_IDS.userRegistered &&
      r.id !== ONBOARDING_MILESTONE_RULE_IDS.profileCompleted &&
      r.id !== ONBOARDING_MILESTONE_RULE_IDS.firstActivityRegistered
  );
  state.eventDefinitions = state.eventDefinitions.filter(
    (e) => e.code !== 'ProfileCompleted' && e.code !== 'FirstActivityRegistered'
  );

  const added = ensureOnboardingMilestonesInSnapshot(state);
  assert.equal(added, true);
  assert.ok(state.rules.some((r) => r.id === ONBOARDING_MILESTONE_RULE_IDS.userRegistered));
  assert.ok(state.rules.some((r) => r.id === ONBOARDING_MILESTONE_RULE_IDS.profileCompleted));
  assert.ok(state.rules.some((r) => r.id === ONBOARDING_MILESTONE_RULE_IDS.firstActivityRegistered));

  // Admin customizes registration points from 5 to 15
  const regRule = state.rules.find((r) => r.id === ONBOARDING_MILESTONE_RULE_IDS.userRegistered)!;
  regRule.actions[0].amount = 15;

  // Running ensure again must NOT overwrite the admin's customization
  const addedAgain = ensureOnboardingMilestonesInSnapshot(state);
  assert.equal(addedAgain, false);
  const regRuleAfter = state.rules.find(
    (r) => r.id === ONBOARDING_MILESTONE_RULE_IDS.userRegistered
  )!;
  assert.equal(regRuleAfter.actions[0].amount, 15);

  // Verify a user receives the admin-updated 15 points from rule_user_registered
  const userId = state.userProfiles[0].userId;
  processGamificationEvent({
    state,
    userId,
    eventType: 'UserRegistered',
    trustTier: 'self_declared',
    idempotencyKey: `Onboarding::UserRegistered::${userId}`,
  });
  const regEntries = state.pointLedger.filter(
    (entry) =>
      entry.userId === userId &&
      entry.ruleId === ONBOARDING_MILESTONE_RULE_IDS.userRegistered
  );
  assert.equal(regEntries.length, 1);
  assert.equal(regEntries[0].amount, 15);
});
