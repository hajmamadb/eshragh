import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import express from 'express';
import { EshraghCoreDatabase } from '../server/database/core';
import { ACCESS_POLICY_MATRIX } from '../server/auth/access-matrix';
import { createStateRouter } from '../server/state/router';
import { createEvaluationPolicyRouter } from '../server/evaluation-policy/router';
import { createAiModelsRouter } from '../server/ai-models/router';
import { createTsmsAdminRouter } from '../server/sms/router';
import { createBaleAdminRouter } from '../server/bale/admin-router';
import { createSmartDossierRouter } from '../server/smart-dossier/router';
import { createFeedbackRouter } from '../server/feedback/router';

function createSessionCookie(db: EshraghCoreDatabase, phone: string): string {
  const token = 'A'.repeat(42) + (phone.slice(-1) || '1');
  const hash = createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 3600_000);
  db.createAuthSession(hash, phone, now.toISOString(), expires.toISOString());
  return `eshragh_app_session=${token}`;
}

async function withTestServer(
  setup: (app: express.Express, db: EshraghCoreDatabase) => void,
  fn: (baseUrl: string, db: EshraghCoreDatabase) => Promise<void>
) {
  const prevRootAdmins = process.env.SYSTEM_ADMIN_PHONES;
  const prevTsmsToken = process.env.TSMS_ADMIN_TOKEN;
  process.env.SYSTEM_ADMIN_PHONES = '09112713098';
  delete process.env.TSMS_ADMIN_TOKEN;

  const db = new EshraghCoreDatabase(':memory:');
  const app = express();
  app.use(express.json());
  setup(app, db);

  const server = app.listen(0);
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    await fn(`http://127.0.0.1:${addr.port}`, db);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((err) => (err ? reject(err) : resolve()))
    );
    if (prevRootAdmins === undefined) delete process.env.SYSTEM_ADMIN_PHONES;
    else process.env.SYSTEM_ADMIN_PHONES = prevRootAdmins;
    if (prevTsmsToken === undefined) delete process.env.TSMS_ADMIN_TOKEN;
    else process.env.TSMS_ADMIN_TOKEN = prevTsmsToken;
  }
}

test('account ownership enforces 401 unauthenticated, 200 own account, 403 cross-account, 200 root admin, 400 invalid scopeKey', async () => {
  await withTestServer(
    (app, db) => {
      app.use('/api/state', createStateRouter(db));
    },
    async (baseUrl, db) => {
      const userACookie = createSessionCookie(db, '09120000001');
      const rootAdminCookie = createSessionCookie(db, '09112713098');

      // Seed account B
      db.upsertAccountState('phone_09120000002', {
        phone: '09120000002',
        profile: { firstName: 'کاربر', lastName: 'ب', phone: '09120000002' },
      });

      // 1. Unauthenticated GET & PATCH -> 401 AUTH_REQUIRED
      const unauthGet = await fetch(`${baseUrl}/api/state/account/phone_09120000001`);
      assert.equal(unauthGet.status, 401);
      assert.equal(((await unauthGet.json()) as { code?: string }).code, 'AUTH_REQUIRED');

      const unauthPatch = await fetch(`${baseUrl}/api/state/account/phone_09120000001`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ activity: { description: 'unauth' } }),
      });
      assert.equal(unauthPatch.status, 401);

      // 2. User A for own account -> 200 OK + atomic accountRevision 1 -> 2
      const patchA1 = await fetch(`${baseUrl}/api/state/account/phone_09120000001`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: userACookie },
        body: JSON.stringify({ activity: { description: 'first' } }),
      });
      assert.equal(patchA1.status, 200);
      const bodyA1 = (await patchA1.json()) as { accountRevision?: number };
      assert.equal(bodyA1.accountRevision, 1);

      const patchA2 = await fetch(`${baseUrl}/api/state/account/phone_09120000001`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: userACookie },
        body: JSON.stringify({ expectedRevision: 1, activity: { description: 'second' } }),
      });
      assert.equal(patchA2.status, 200);
      const bodyA2 = (await patchA2.json()) as { accountRevision?: number };
      assert.equal(bodyA2.accountRevision, 2);

      // Stale revision 1 -> 409 ACCOUNT_VERSION_CONFLICT
      const stalePatch = await fetch(`${baseUrl}/api/state/account/phone_09120000001`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: userACookie },
        body: JSON.stringify({ expectedRevision: 1, activity: { description: 'stale' } }),
      });
      assert.equal(stalePatch.status, 409);
      assert.equal(((await stalePatch.json()) as { code?: string }).code, 'ACCOUNT_VERSION_CONFLICT');

      // 3. User A attempting to read or patch User B (even with phone query hint) -> 403 ACCOUNT_OWNERSHIP_REQUIRED
      const crossGet = await fetch(
        `${baseUrl}/api/state/account/phone_09120000002?phone=09120000001`,
        { headers: { cookie: userACookie } }
      );
      assert.equal(crossGet.status, 403);
      assert.equal(((await crossGet.json()) as { code?: string }).code, 'ACCOUNT_OWNERSHIP_REQUIRED');

      const crossPatch = await fetch(`${baseUrl}/api/state/account/phone_09120000002`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json', cookie: userACookie },
        body: JSON.stringify({ phone: '09120000001', activity: { description: 'hijack' } }),
      });
      assert.equal(crossPatch.status, 403);
      assert.equal(((await crossPatch.json()) as { code?: string }).code, 'ACCOUNT_OWNERSHIP_REQUIRED');

      // 4. Root admin accessing User B -> 200 OK
      const adminGetB = await fetch(`${baseUrl}/api/state/account/phone_09120000002`, {
        headers: { cookie: rootAdminCookie },
      });
      assert.equal(adminGetB.status, 200);

      // 5. Invalid scopeKey -> 400 VALIDATION_ERROR
      const badScope = await fetch(`${baseUrl}/api/state/account/guest`, {
        headers: { cookie: userACookie },
      });
      assert.equal(badScope.status, 400);
      assert.equal(((await badScope.json()) as { code?: string }).code, 'VALIDATION_ERROR');
    }
  );
});

test('central access matrix matches sensitive routes and enforces default-closed auth', async () => {
  // Verify matrix itself covers all critical sensitive prefixes
  const prefixes = new Set(ACCESS_POLICY_MATRIX.map((e) => e.routePrefix));
  for (const required of [
    '/api/state/account/:scopeKey',
    '/api/state/admin',
    '/api/evaluation-policy/config',
    '/api/ai-models',
    '/api/admin/tsms',
    '/api/admin/bale',
    '/api/feedback',
  ]) {
    assert.ok(prefixes.has(required), `ACCESS_POLICY_MATRIX must include ${required}`);
  }

  await withTestServer(
    (app, db) => {
      app.use('/api/state', createStateRouter(db));
      app.use('/api/evaluation-policy', createEvaluationPolicyRouter(db));
      app.use('/api/ai-models', createAiModelsRouter(db));
      app.use('/api/admin/tsms', createTsmsAdminRouter(db));
      app.use('/api/admin/bale', createBaleAdminRouter(undefined, db));
      app.use('/api/smart-dossier', createSmartDossierRouter(db));
      app.use('/api/feedback', createFeedbackRouter(db));
    },
    async (baseUrl, db) => {
      const userCookie = createSessionCookie(db, '09120000001');
      const rootAdminCookie = createSessionCookie(db, '09112713098');

      // Sensitive admin endpoints must return 401 unauthenticated, 403 for regular user, 200 for root admin
      const adminEndpoints = [
        '/api/state/admin/users',
        '/api/evaluation-policy/config',
        '/api/ai-models',
        '/api/feedback',
        '/api/feedback/overview',
      ];
      for (const ep of adminEndpoints) {
        const rUnauth = await fetch(`${baseUrl}${ep}`);
        assert.equal(rUnauth.status, 401, `${ep} must return 401 without session`);

        const rUser = await fetch(`${baseUrl}${ep}`, { headers: { cookie: userCookie } });
        assert.equal(rUser.status, 403, `${ep} must return 403 for regular user`);

        const rAdmin = await fetch(`${baseUrl}${ep}`, { headers: { cookie: rootAdminCookie } });
        assert.equal(rAdmin.status, 200, `${ep} must return 200 for root admin`);
      }

      // Service settings fail-closed when TSMS_ADMIN_TOKEN is unset
      for (const ep of ['/api/admin/tsms', '/api/admin/bale']) {
        assert.equal((await fetch(`${baseUrl}${ep}`)).status, 401);
        assert.equal((await fetch(`${baseUrl}${ep}`, { headers: { cookie: userCookie } })).status, 401);
        assert.equal((await fetch(`${baseUrl}${ep}`, { headers: { cookie: rootAdminCookie } })).status, 200);
      }
    }
  );
});
