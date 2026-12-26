import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ADMIN_NAV_GROUPS,
  ADMIN_SECTION_META,
  AdminSectionKey,
  buildAppRouteUrl,
  getAdminSectionMeta,
  getPageMetaForContext,
  parseAppLocation,
} from './routes';

test('every admin section has a dedicated canonical route that survives refresh round-trip', () => {
  const sections = Object.keys(ADMIN_SECTION_META) as AdminSectionKey[];
  assert.ok(sections.length >= 17);

  for (const section of sections) {
    const meta = getAdminSectionMeta(section);
    assert.ok(meta.navLabel.length > 0 && meta.navLabel.length <= 24, `navLabel too long for ${section}`);
    assert.ok(meta.fullTitle.length > 0);
    assert.ok(meta.subtitle.length > 0);
    assert.ok(meta.groupLabel.length > 0);

    const url = buildAppRouteUrl({ page: 'admin', adminSection: section });
    assert.equal(url, meta.routePath);

    const parsed = parseAppLocation({ pathname: url, search: '', hash: '' });
    assert.equal(parsed.page, 'admin');
    assert.equal(parsed.adminSection, section);

    const pageMeta = getPageMetaForContext('admin', section);
    assert.equal(pageMeta.routePath, url);
    assert.ok(pageMeta.titleFa.includes(meta.fullTitle));
  }
});

test('all 6 standard admin navigation groups exist and map to valid sections', () => {
  assert.equal(ADMIN_NAV_GROUPS.length, 6);
  for (const group of ADMIN_NAV_GROUPS) {
    assert.ok(group.sections.length >= 1);
    for (const sec of group.sections) {
      assert.equal(ADMIN_SECTION_META[sec].groupKey, group.key);
    }
  }
});

test('backward-compatible admin route aliases and deep-link skill IDs resolve cleanly', () => {
  assert.equal(
    parseAppLocation({ pathname: '/admin/role-skills', search: '', hash: '' }).adminSection,
    'role-skills'
  );
  assert.equal(
    parseAppLocation({ pathname: '/admin/core-settings', search: '', hash: '' }).adminSection,
    'core-settings'
  );
  assert.equal(
    parseAppLocation({ pathname: '/admin', search: '', hash: '' }).adminSection,
    'overview'
  );

  const skillDeepLink = parseAppLocation({
    pathname: '/admin/skills/SK-001',
    search: '',
    hash: '',
  });
  assert.equal(skillDeepLink.page, 'admin');
  assert.equal(skillDeepLink.adminSection, 'role-skills');
  assert.equal(skillDeepLink.roleSkillEntryId, 'SK-001');

  const legacySkillDeepLink = parseAppLocation({
    pathname: '/admin/role-skills/SK-002',
    search: '',
    hash: '',
  });
  assert.equal(legacySkillDeepLink.adminSection, 'role-skills');
  assert.equal(legacySkillDeepLink.roleSkillEntryId, 'SK-002');
});

test('all 9 core admin production routes parse and build canonically', () => {
  const requiredRoutes: Array<[string, AdminSectionKey]> = [
    ['/admin', 'overview'],
    ['/admin/verification', 'verification'],
    ['/admin/evaluation', 'evaluation'],
    ['/admin/users', 'users'],
    ['/admin/activity-cards', 'activity-cards'],
    ['/admin/skills', 'role-skills'],
    ['/admin/announcements', 'announcements'],
    ['/admin/feedback', 'feedback'],
    ['/admin/settings', 'core-settings'],
  ];

  for (const [pathname, expectedSection] of requiredRoutes) {
    const parsed = parseAppLocation({ pathname, search: '', hash: '' });
    assert.equal(parsed.page, 'admin', `Expected admin page for ${pathname}`);
    assert.equal(parsed.adminSection, expectedSection, `Expected ${expectedSection} for ${pathname}`);
    const built = buildAppRouteUrl({ page: 'admin', adminSection: expectedSection });
    assert.equal(built, pathname, `Expected canonical build URL ${pathname}`);
  }
});

test('/points user score page parses and builds canonically', () => {
  const parsed = parseAppLocation({ pathname: '/points', search: '', hash: '' });
  assert.equal(parsed.page, 'points');
  assert.equal(buildAppRouteUrl({ page: 'points' }), '/points');
  const meta = getPageMetaForContext('points');
  assert.equal(meta.routePath, '/points');
  assert.equal(meta.titleFa, 'امتیازات من');
});

test('/services and /admin/hub-services parse and build canonically', () => {
  const userSrv = parseAppLocation({ pathname: '/services', search: '', hash: '' });
  assert.equal(userSrv.page, 'services');
  assert.equal(buildAppRouteUrl({ page: 'services' }), '/services');
  assert.equal(getPageMetaForContext('services').titleFa, 'خدمات اشراق');

  const adminSrv = parseAppLocation({ pathname: '/admin/hub-services', search: '', hash: '' });
  assert.equal(adminSrv.page, 'admin');
  assert.equal(adminSrv.adminSection, 'hub-services');
  assert.equal(buildAppRouteUrl({ page: 'admin', adminSection: 'hub-services' }), '/admin/hub-services');
});
