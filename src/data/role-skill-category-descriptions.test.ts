import assert from 'node:assert/strict';
import test from 'node:test';
import { buildInitialRoleSkillEntries } from './role-skill-seed';
import { getRoleSkillCategoryDescriptions } from './role-skill-category-descriptions';

test('literary creator entries receive the literary-content definition', () => {
  const entry = buildInitialRoleSkillEntries().find(
    (item) => item.role === 'آفرینشگر' && item.domain === 'متون ادبی'
  );
  assert.ok(entry);

  const definitions = getRoleSkillCategoryDescriptions(entry);
  assert.deepEqual(
    definitions.map((definition) => definition.category),
    ['تولید محتوا در فضای مجازی', 'محتوای ادبی']
  );
  assert.equal(definitions[1].sourceRole, 'تولیدگر');
  assert.match(definitions[1].description, /کلمات و تخیل/);
});

test('technology specialties receive only their matching category definitions', () => {
  const entry = buildInitialRoleSkillEntries().find(
    (item) =>
      item.role === 'فناور' &&
      item.specialty === 'توسعه نرم افزار' &&
      item.tendency === 'توسعه نرم افزارهای Mobile'
  );
  assert.ok(entry);

  const definitions = getRoleSkillCategoryDescriptions(entry);
  assert.deepEqual(
    definitions.map((definition) => definition.category),
    ['توسعه دهنده وب', 'توسعه دهنده اپلیکشن']
  );
});
