import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const WEB_ROOT = path.resolve(process.cwd());
const REPO_ROOT = path.resolve(WEB_ROOT, '..', '..', '..');
const ENTERPRISE_ROOT = path.resolve(WEB_ROOT, '..', '..');

function routeExists(relPath: string): boolean {
  const candidates = [
    path.join(WEB_ROOT, 'src', 'app', relPath, 'page.tsx'),
    path.join(WEB_ROOT, 'src', 'app', '(portal)', relPath, 'page.tsx'),
  ];
  return candidates.some((c) => fs.existsSync(c));
}

test('Route parity: every legacy user and admin route maps to a real Next.js App Router page', () => {
  const requiredUserRoutes = [
    'auth',
    'security-setup',
    'profile-completion',
    'dashboard',
    'workspace',
    'my-page',
    'explore',
    'activity',
    'direct',
    'role-qa',
    'group',
    path.join('group', '[groupName]'),
    'points',
    'services',
    'notifications',
  ];
  for (const r of requiredUserRoutes) {
    assert.ok(routeExists(r), `Missing Enterprise user route: ${r}`);
  }

  const requiredAdminRoutes = [
    'admin',
    path.join('admin', 'verification'),
    path.join('admin', 'verification', 'identity'),
    path.join('admin', 'verification', 'ownership'),
    path.join('admin', 'verification', 'roles'),
    path.join('admin', 'verification', 'skills'),
    path.join('admin', 'evaluation'),
    path.join('admin', 'users'),
    path.join('admin', 'activity-cards'),
    path.join('admin', 'dossiers'),
    path.join('admin', 'skills'),
    path.join('admin', 'gamification'),
    path.join('admin', 'announcements'),
    path.join('admin', 'hub-services'),
    path.join('admin', 'feedback'),
    path.join('admin', 'settings'),
    path.join('admin', 'settings', 'permissions'),
    path.join('admin', 'settings', 'services'),
    path.join('admin', 'ai-models'),
    path.join('admin', 'tsms'),
    path.join('admin', 'bale'),
  ];
  for (const r of requiredAdminRoutes) {
    assert.ok(routeExists(r), `Missing Enterprise admin route: ${r}`);
  }
});

test('API & Gateway parity: client API_ROUTES and YARP appsettings include all parity prefixes', () => {
  const clientSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'lib', 'api', 'client.ts'), 'utf8');
  const gatewayJson = JSON.parse(
    fs.readFileSync(path.join(ENTERPRISE_ROOT, 'backend', 'src', 'Gateway', 'Eshragh.ApiGateway', 'appsettings.json'), 'utf8')
  );
  const routes = Object.values(gatewayJson.ReverseProxy.Routes) as Array<{ Match: { Path: string } }>;
  const matchPaths = routes.map((r) => r.Match.Path);

  const requiredPrefixes = [
    '/api/v1/identity',
    '/api/v1/activities',
    '/api/v1/dossiers',
    '/api/v1/catalog',
    '/api/v1/role-documents',
    '/api/v1/role-qa',
    '/api/v1/evaluations',
    '/api/v1/gamification',
    '/api/v1/communications',
    '/api/v1/direct',
    '/api/v1/notifications',
    '/api/v1/groups',
    '/api/v1/hub-services',
    '/api/v1/admin',
    '/api/v1/ai-models',
    '/api/v1/integrations',
  ];

  for (const prefix of requiredPrefixes) {
    assert.ok(clientSrc.includes(prefix), `client.ts missing API prefix: ${prefix}`);
    assert.ok(
      matchPaths.some((p) => p.startsWith(`${prefix}/`)),
      `YARP Gateway missing route for prefix: ${prefix}`
    );
  }
});

test('Official 301 catalog seed exists with >= 301 unique IDs in backend and migration SQL', () => {
  const seedPath = path.join(
    ENTERPRISE_ROOT,
    'backend',
    'src',
    'Services',
    'Eshragh.SmartDossier.Service',
    'Seeds',
    'smart-skill-catalog-301.json'
  );
  assert.ok(fs.existsSync(seedPath), 'Embedded smart-skill-catalog-301.json missing');
  const items = JSON.parse(fs.readFileSync(seedPath, 'utf8')) as Array<{ id: string }>;
  assert.ok(items.length >= 301, `Expected >= 301 catalog items, got ${items.length}`);
  const uniqueIds = new Set(items.map((x) => x.id));
  assert.equal(uniqueIds.size, items.length, 'Duplicate skill IDs detected in 301 catalog seed');

  const sqlPath = path.join(ENTERPRISE_ROOT, 'database', 'migrations', '11_seed_301_catalog.sql');
  assert.ok(fs.existsSync(sqlPath), '11_seed_301_catalog.sql missing');
  const sql = fs.readFileSync(sqlPath, 'utf8');
  const inserts = (sql.match(/INSERT INTO smart_skill_catalog/g) || []).length;
  assert.ok(inserts >= 301, `Expected >= 301 SQL inserts, got ${inserts}`);
});

test('Gateway mode never initializes SEED_* data and my-page has no legacy placeholder toasts', () => {
  const storeSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'lib', 'store', 'eshragh-store.tsx'), 'utf8');
  assert.ok(storeSrc.includes("if (mode === 'gateway')"), 'eshragh-store must branch empty state in gateway mode');
  assert.ok(storeSrc.includes('isAuthenticated: false'), 'gateway mode must start unauthenticated');

  const myPageSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'app', '(portal)', 'my-page', 'page.tsx'), 'utf8');
  assert.ok(!myPageSrc.includes('در فاز ۲ متصل می‌شود'), 'Placeholder toast remains in my-page');
  assert.ok(!myPageSrc.includes('در نسخه متصل به بک‌اند فعال می‌شود'), 'Placeholder toast remains in my-page');
  assert.ok(!myPageSrc.includes('پیشنهاد همکاری مشترک در فاز ۲ فعال می‌شود'), 'Placeholder toast remains in my-page');
  assert.ok(fs.existsSync(path.join(REPO_ROOT, 'src', 'lib', 'routes.ts')), 'Legacy routes.ts must stay intact');
});

test('Access guards: AdminShell and MobileAppShell fail closed with /auth link and zero inline auth hints', () => {
  const adminShellSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'components', 'admin', 'AdminShell.tsx'), 'utf8');
  assert.ok(adminShellSrc.includes('!isAuthenticated'), 'AdminShell must block unauthenticated users before rendering children');
  assert.ok(adminShellSrc.includes('href="/auth"'), 'AdminShell must link unauthorized users to /auth');
  assert.ok(adminShellSrc.includes('عدم دسترسی'), 'AdminShell must render Access Denied message for unauthorized roles');

  const mobileShellSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'components', 'navigation', 'MobileAppShell.tsx'), 'utf8');
  assert.ok(mobileShellSrc.includes('!isAuthenticated'), 'MobileAppShell must gate private routes on authentication');
  assert.ok(mobileShellSrc.includes('href="/auth"'), 'MobileAppShell must link unauthenticated users to /auth');

  const coreSettingsSrc = fs.readFileSync(path.join(WEB_ROOT, 'src', 'components', 'admin', 'CoreSettingsWorkspace.tsx'), 'utf8');
  assert.ok(!coreSettingsSrc.includes('نیازمند ورود مدیر'), 'CoreSettingsWorkspace must not display inline "نیازمند ورود مدیر" labels');
});
