import assert from 'node:assert/strict';
import catalog301 from '../src/data/smart-skill-catalog-301.json';
import {
  buildAiSmartSkillOutput,
  calculateWeightedDossierScore,
  DEFAULT_SMART_DOSSIER_POLICY,
  resolveEffectiveWeights,
  searchSmartSkillCatalog,
  validateWeightsSum100,
} from '../src/lib/smart-dossier-engine';
import type { SmartSkillCatalogEntry } from '../src/types/smart-dossier';

const entries = catalog301 as SmartSkillCatalogEntry[];

// 1. Catalog completeness & canonical role normalization
assert.equal(entries.length, 301, 'Catalog must have exactly 301 skills');
assert.ok(
  entries.every((e) => e.role !== 'مرجع پاسخ'),
  'All legacy مرجع پاسخ roles must be normalized to مرجع پاسخگو'
);

// 2. Weight validation for base + all 8 roles
assert.ok(validateWeightsSum100(DEFAULT_SMART_DOSSIER_POLICY.baseWeights), 'Base weights sum = 100');
for (const [role, w] of Object.entries(DEFAULT_SMART_DOSSIER_POLICY.roleWeights)) {
  assert.ok(validateWeightsSum100(w), `Role ${role} weights must sum to 100`);
}

// 3. Weighted formula verification matching Sheet 6 sample CASE-001 (آفرینشگر: 25/15/35/25)
// Scores: content=80, medium=70, quality=85, impact=75 => (80*25 + 70*15 + 85*35 + 75*25)/100 = 79.0
const creatorWeights = resolveEffectiveWeights(DEFAULT_SMART_DOSSIER_POLICY, 'آفرینشگر');
assert.equal(creatorWeights.source, 'role');
const resCreator = calculateWeightedDossierScore(
  { content: 80, medium: 70, quality: 85, impact: 75 },
  creatorWeights.weights,
  DEFAULT_SMART_DOSSIER_POLICY.levelThresholds,
  creatorWeights.source
);
assert.equal(resCreator.finalScore, 79);
assert.equal(resCreator.levelLabel, 'خوب');
assert.equal(resCreator.grade, 'B');

// 4. Excellent & Rejected threshold boundaries
const resHigh = calculateWeightedDossierScore(
  { content: 90, medium: 85, quality: 92, impact: 88 },
  DEFAULT_SMART_DOSSIER_POLICY.baseWeights
);
assert.equal(resHigh.levelLabel, 'عالی');
assert.equal(resHigh.grade, 'A');

const resLow = calculateWeightedDossierScore(
  { content: 30, medium: 35, quality: 40, impact: 30 },
  DEFAULT_SMART_DOSSIER_POLICY.baseWeights
);
assert.equal(resLow.levelLabel, 'احراز نشد');
assert.equal(resLow.grade, 'D');

// 5. Catalog search & 11-field AI output
const hits = searchSmartSkillCatalog(
  'غزل و قصیده می‌نویسم و در قالب شعر کلاسیک فعالیت دارم',
  entries,
  DEFAULT_SMART_DOSSIER_POLICY
);
assert.ok(hits.length > 0, 'Must find matching skills');
assert.equal(hits[0].entry.id, 'SK-001', 'Top match for classic poetry should be SK-001');

const aiOut = buildAiSmartSkillOutput(
  'غزل و قصیده می‌نویسم و در قالب شعر کلاسیک فعالیت دارم',
  entries,
  DEFAULT_SMART_DOSSIER_POLICY
);
assert.ok(aiOut !== null, 'AI structured output should not be null');
assert.equal(aiOut?.role, 'آفرینشگر');
assert.equal(aiOut?.domain, 'متون ادبی');
assert.equal(aiOut?.specialty, 'شعر');
assert.equal(aiOut?.tendency, 'کلاسیک');
assert.ok(Array.isArray(aiOut?.required_report) && aiOut.required_report.length >= 3);

console.log('ALL SMART DOSSIER ENGINE TESTS PASSED (301 skills, weights, thresholds, 11-field AI output).');
