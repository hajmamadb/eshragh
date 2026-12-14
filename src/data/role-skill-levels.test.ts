import assert from 'node:assert/strict';
import test from 'node:test';
import { buildInitialRoleSkillEntries } from './role-skill-seed';
import { getRoleSkillLevelData } from './role-skill-levels';

test('every seeded role-skill entry has its ranking and level hours', () => {
  const entries = buildInitialRoleSkillEntries();
  assert.equal(entries.length, 301);

  for (const entry of entries) {
    const levelData = getRoleSkillLevelData(entry);
    assert.ok(levelData, `Missing rank data for ${entry.role} / ${entry.tendency}`);
    assert.ok(levelData.timeRank !== null);
    assert.ok(levelData.hoursAlpha !== null);
    assert.ok(levelData.hoursBeta !== null);
    assert.ok(levelData.hoursGamma !== null);
  }
});

test('rank lookup tolerates spacing differences in the source catalog', () => {
  const entry = buildInitialRoleSkillEntries().find(
    (item) => item.tendency === 'صفحه آرا / صفحات اسلاید'
  );
  assert.ok(entry);

  const levelData = getRoleSkillLevelData(entry);
  assert.equal(levelData?.timeRank, 2);
  assert.equal(levelData?.hoursAlpha, 18);
  assert.equal(levelData?.hoursBeta, 11);
  assert.equal(levelData?.hoursGamma, 6);
});
