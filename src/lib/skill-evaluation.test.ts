import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeTotalCriteriaScore,
  CURRENT_SKILL_EVALUATION_RUBRIC_VERSION,
  GRADE_DEFAULT_CRITERIA,
  normalizeSkillCriteria,
} from './skill-evaluation';

test('current rubric uses weighted 25/15/30/30 criteria and totals 100', () => {
  const criteria = normalizeSkillCriteria(
    { quantity: 25, quality: 25, content: 30, environment: 30 },
    CURRENT_SKILL_EVALUATION_RUBRIC_VERSION
  );

  assert.deepEqual(criteria, {
    quantity: 25,
    quality: 15,
    content: 30,
    environment: 30,
  });
  assert.equal(computeTotalCriteriaScore(criteria), 100);
});

test('legacy rubric retains four 25-point criteria without changing saved scores', () => {
  const criteria = normalizeSkillCriteria({
    quantity: 25,
    quality: 25,
    content: 25,
    environment: 25,
  });

  assert.equal(computeTotalCriteriaScore(criteria, 1), 100);
});

test('current quick-grade presets stay within the new weighted maxima', () => {
  assert.deepEqual(
    Object.fromEntries(
      Object.entries(GRADE_DEFAULT_CRITERIA).map(([grade, criteria]) => [
        grade,
        computeTotalCriteriaScore(criteria),
      ])
    ),
    { A: 90, B: 70, C: 50, D: 25 }
  );
});
