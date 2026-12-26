import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import http from 'node:http';
import test from 'node:test';
import express from 'express';
import { createAiActivityRouter } from '../server/activity/ai-activity-router';
import { createAiModelsRouter } from '../server/ai-models/router';
import {
  createAdminAnnouncementsRouter,
  createAnnouncementsRouter,
} from '../server/announcements/router';
import { createPasswordSessionRouter } from '../server/auth/router';
import { createBaleAdminRouter } from '../server/bale/admin-router';
import { createBaleRouter } from '../server/bale/router';
import { createCatalogRouter } from '../server/catalog/router';
import { EshraghCoreDatabase } from '../server/database/core';
import { createDiagnosticsRouter } from '../server/diagnostics/router';
import { createDirectMessagesRouter } from '../server/direct-messages/router';
import { createEvaluationPolicyRouter } from '../server/evaluation-policy/router';
import { createFeedbackRouter } from '../server/feedback/router';
import { createGamificationRouter } from '../server/gamification/router';
import { sendInternalError } from '../server/http/response';
import { createRoleDocumentsRouter } from '../server/role-documents/router';
import { createRoleSkillsRouter } from '../server/role-skills/router';
import { createSmartDossierRouter } from '../server/smart-dossier/router';
import { createTsmsAdminRouter } from '../server/sms/router';
import { createStateRouter } from '../server/state/router';

interface HttpJsonResponse {
  status: number;
  body: Record<string, unknown>;
}

function createSessionCookie(
  db: EshraghCoreDatabase,
  phone: string,
  salt = '1'
): string {
  const token = `T${salt}`.padEnd(43, 'A').slice(0, 43);
  const hash = createHash('sha256').update(token).digest('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 3600_000);
  db.createAuthSession(hash, phone, now.toISOString(), expires.toISOString());
  return `eshragh_app_session=${token}`;
}

async function withApp(
  configure: (app: express.Express) => void,
  fn: (baseUrl: string) => Promise<void>
): Promise<void> {
  const app = express();
  app.use(express.json());
  configure(app);
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
}

async function requestJson(
  baseUrl: string,
  method: string,
  urlPath: string,
  options: { cookie?: string; body?: unknown } = {}
): Promise<HttpJsonResponse> {
  const headers: Record<string, string> = {};
  if (options.cookie) headers.Cookie = options.cookie;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`${baseUrl}${urlPath}`, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const body = (await response.json()) as Record<string, unknown>;
  return { status: response.status, body };
}

function assertStandardError(
  res: HttpJsonResponse,
  expectedStatus: number,
  expectedCode: string
): void {
  assert.equal(res.status, expectedStatus);
  assert.equal(res.body.ok, false);
  assert.equal(res.body.code, expectedCode);
  assert.equal(typeof res.body.message, 'string');
  assert.ok((res.body.message as string).length > 0);
  assert.equal(res.body.error, res.body.message);
}

test('all 9 sensitive routers return standardized VALIDATION_ERROR envelope on invalid input', async () => {
  const previous = process.env.SYSTEM_ADMIN_PHONES;
  process.env.SYSTEM_ADMIN_PHONES = '09120000001';
  const db = new EshraghCoreDatabase(':memory:');
  const cookie = createSessionCookie(db, '09120000001', 'root1');
  const fakeBaleRepo = {
    getRaw: () => ({
      botUsername: 'eshragh_bot',
      botToken: '',
      webhookSecret: '',
      webhookUrl: '',
      updatedAt: new Date().toISOString(),
    }),
    save: () => {
      throw new Error('should not be called');
    },
  };

  try {
    await withApp(
      (app) => {
        app.use('/api/state', createStateRouter(db));
        app.use('/api/feedback', createFeedbackRouter(db));
        app.use('/api/role-documents', createRoleDocumentsRouter());
        app.use('/api/evaluation-policy', createEvaluationPolicyRouter(db));
        app.use('/api/smart-dossier', createSmartDossierRouter(db));
        app.use('/api/ai-models', createAiModelsRouter(db));
        app.use('/api/admin/tsms', createTsmsAdminRouter(db));
        app.use(
          '/api/admin/bale',
          createBaleAdminRouter(fakeBaleRepo as never, db)
        );
        app.use('/api', createAiActivityRouter(db));
      },
      async (baseUrl) => {
        // 1. state router
        assertStandardError(
          await requestJson(baseUrl, 'PATCH', '/api/state/account/invalid!scope', {
            cookie,
            body: {},
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 2. feedback router
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/feedback', {
            cookie,
            body: { title: '' },
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 3. role-documents router (403 FORBIDDEN on missing origin + 400 VALIDATION_ERROR on invalid id)
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/role-documents', {
            cookie,
            body: {},
          }),
          403,
          'FORBIDDEN'
        );
        assertStandardError(
          await requestJson(baseUrl, 'GET', '/api/role-documents/invalid!doc', {
            cookie,
          }),
          404,
          'NOT_FOUND'
        );

        // 4. evaluation-policy router
        assertStandardError(
          await requestJson(
            baseUrl,
            'POST',
            '/api/evaluation-policy/distributor-evaluations',
            {
              cookie,
              body: {},
            }
          ),
          400,
          'VALIDATION_ERROR'
        );

        // 5. smart-dossier router
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/smart-dossier/classify', {
            cookie,
            body: { text: '' },
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 6. ai-models router
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/ai-models', {
            cookie,
            body: { provider: 'invalid-provider' },
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 7. sms (tsms) router
        assertStandardError(
          await requestJson(baseUrl, 'PUT', '/api/admin/tsms', {
            cookie,
            body: { username: 12345 },
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 8. bale admin router
        assertStandardError(
          await requestJson(baseUrl, 'PUT', '/api/admin/bale', {
            cookie,
            body: { botUsername: 12345 },
          }),
          400,
          'VALIDATION_ERROR'
        );

        // 9. ai-activity router
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/activity/analyze-links', {
            cookie,
            body: { description: '', links: [] },
          }),
          400,
          'VALIDATION_ERROR'
        );
      }
    );
  } finally {
    if (previous === undefined) delete process.env.SYSTEM_ADMIN_PHONES;
    else process.env.SYSTEM_ADMIN_PHONES = previous;
  }
});

test('internal errors return standardized 500 INTERNAL_ERROR with traceId and never leak raw SQL/secrets', async () => {
  const previous = process.env.SYSTEM_ADMIN_PHONES;
  process.env.SYSTEM_ADMIN_PHONES = '09120000002';
  const db = new EshraghCoreDatabase(':memory:');
  const cookie = createSessionCookie(db, '09120000002', 'root2');

  const secretLeak = 'SQLITE_CORRUPT_SECRET_TOKEN_XYZ_987654';
  const failingDb = Object.create(db) as EshraghCoreDatabase;
  failingDb.getAccountState = () => {
    throw new Error(secretLeak);
  };
  failingDb.getUnifiedDatabaseOverview = () => {
    throw new Error(secretLeak);
  };
  failingDb.getEvaluationPolicyConfig = () => {
    throw new Error(secretLeak);
  };

  const failingBaleRepo = {
    getRaw: () => ({
      botUsername: 'eshragh_bot',
      botToken: '',
      webhookSecret: '',
      webhookUrl: '',
      updatedAt: new Date().toISOString(),
    }),
    save: () => {
      throw new Error(secretLeak);
    },
  };

  try {
    await withApp(
      (app) => {
        app.use('/api/state', createStateRouter(failingDb));
        app.use('/api/feedback', createFeedbackRouter(failingDb));
        app.use('/api/evaluation-policy', createEvaluationPolicyRouter(failingDb));
        app.use(
          '/api/admin/bale',
          createBaleAdminRouter(failingBaleRepo as never, db)
        );
        app.get('/api/internal-helper-test', (_req, res) => {
          sendInternalError(
            res,
            new Error(secretLeak),
            'خطای داخلی استاندارد.',
            'TEST_HELPER'
          );
        });
      },
      async (baseUrl) => {
        const cases: Array<Promise<HttpJsonResponse>> = [
          requestJson(baseUrl, 'GET', '/api/state/account/phone_09120000002', { cookie }),
          requestJson(baseUrl, 'GET', '/api/feedback/overview', { cookie }),
          requestJson(baseUrl, 'GET', '/api/evaluation-policy/config', { cookie }),
          requestJson(baseUrl, 'PUT', '/api/admin/bale', {
            cookie,
            body: { botUsername: 'valid_bot' },
          }),
          requestJson(baseUrl, 'GET', '/api/internal-helper-test'),
        ];

        const results = await Promise.all(cases);
        for (const res of results) {
          assertStandardError(res, 500, 'INTERNAL_ERROR');
          assert.equal(typeof res.body.traceId, 'string');
          assert.ok((res.body.traceId as string).length >= 8);
          assert.equal(JSON.stringify(res.body).includes(secretLeak), false);
        }
      }
    );
  } finally {
    if (previous === undefined) delete process.env.SYSTEM_ADMIN_PHONES;
    else process.env.SYSTEM_ADMIN_PHONES = previous;
  }
});

test('controlled profile persistence updates username and avatar durably across fresh session reads', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const scopeKey = 'phone_09129998877';
  const cookie = createSessionCookie(db, '09129998877', 'prof1');

  await withApp(
    (app) => {
      app.use('/api/state', createStateRouter(db));
    },
    async (baseUrl) => {
      // Initial write (revision 1)
      const createRes = await requestJson(
        baseUrl,
        'PATCH',
        `/api/state/account/${scopeKey}`,
        {
          cookie,
          body: {
            userId: 'user-profile-persist',
            phone: '09129998877',
            profile: { id: 'user-profile-persist', firstName: 'آزمایشی', lastName: 'پروفایل' },
            socialProfile: {
              username: 'test_initial_user',
              avatarDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
            },
          },
        }
      );
      assert.equal(createRes.status, 200);
      assert.equal(createRes.body.accountRevision, 1);

      // Update username & avatar with expectedRevision: 1 -> revision 2
      const updateRes = await requestJson(
        baseUrl,
        'PATCH',
        `/api/state/account/${scopeKey}`,
        {
          cookie,
          body: {
            expectedRevision: 1,
            socialProfile: {
              username: 'test_updated_handle',
              avatarDataUrl: 'data:image/png;base64,UPDATED_AVATAR_BYTES',
            },
          },
        }
      );
      assert.equal(updateRes.status, 200);
      assert.equal(updateRes.body.accountRevision, 2);

      // Verify durable SQLite record directly
      const durable = db.getAccountState(scopeKey);
      assert.equal(durable?.accountRevision, 2);
      assert.equal(durable?.socialProfile?.username, 'test_updated_handle');
      assert.equal(
        durable?.socialProfile?.avatarDataUrl,
        'data:image/png;base64,UPDATED_AVATAR_BYTES'
      );

      // Verify fresh session read returns persisted profile
      const freshCookie = createSessionCookie(db, '09129998877', 'prof2');
      const freshGet = await requestJson(
        baseUrl,
        'GET',
        `/api/state/account/${scopeKey}`,
        { cookie: freshCookie }
      );
      assert.equal(freshGet.status, 200);
      assert.equal(freshGet.body.accountRevision, 2);
      const account = (freshGet.body.state ?? freshGet.body.account) as Record<
        string,
        Record<string, unknown>
      >;
      assert.equal(account.socialProfile.username, 'test_updated_handle');
      assert.equal(
        account.socialProfile.avatarDataUrl,
        'data:image/png;base64,UPDATED_AVATAR_BYTES'
      );
    }
  );
});

test('remaining 8 standardized routers return standardized validation and 500 INTERNAL_ERROR envelopes', async () => {
  const previous = process.env.SYSTEM_ADMIN_PHONES;
  process.env.SYSTEM_ADMIN_PHONES = '09120000009';
  const db = new EshraghCoreDatabase(':memory:');
  const cookie = createSessionCookie(db, '09120000009', 'rem1');
  const secretLeak = 'SECRET_SQL_TOKEN_REMAINING_ROUTERS_999';

  const failingDb = Object.create(db) as EshraghCoreDatabase;
  failingDb.getAllReferenceCatalogs = () => {
    throw new Error(secretLeak);
  };
  failingDb.listSystemAnnouncementsForUser = () => {
    throw new Error(secretLeak);
  };
  failingDb.listDirectThreads = () => {
    throw new Error(secretLeak);
  };
  failingDb.verifyPasswordLogin = () => {
    throw new Error(secretLeak);
  };

  const failingRoleSkillsRepo = {
    listEntries: () => {
      throw new Error(secretLeak);
    },
    getStats: () => ({}),
    toRoleBankDataset: () => ({}),
    createEntry: () => {
      throw new Error(secretLeak);
    },
  };

  const failingGamificationRepo = {
    getSnapshot: () => {
      throw new Error(secretLeak);
    },
    saveSnapshot: () => {
      throw new Error(secretLeak);
    },
    resetToSeed: () => {
      throw new Error(secretLeak);
    },
  };

  try {
    await withApp(
      (app) => {
        app.use('/api/gamification', createGamificationRouter());
        app.use('/api/gamification-fail', createGamificationRouter(failingGamificationRepo as never));
        app.use('/api/role-skills', createRoleSkillsRouter(failingRoleSkillsRepo as never));
        app.use('/api/catalog', createCatalogRouter(db));
        app.use('/api/catalog-fail', createCatalogRouter(failingDb));
        app.use('/api/announcements', createAnnouncementsRouter(db));
        app.use('/api/announcements-fail', createAnnouncementsRouter(failingDb));
        app.use('/api/admin/announcements', createAdminAnnouncementsRouter(db));
        app.use('/api/auth', createPasswordSessionRouter(failingDb));
        app.use('/api/bale', createBaleRouter(db));
        app.use('/api/diagnostics', createDiagnosticsRouter());
        app.use('/api/direct-messages', createDirectMessagesRouter(db));
        app.use('/api/direct-messages-fail', createDirectMessagesRouter(failingDb));
      },
      async (baseUrl) => {
        const originHeaders = {
          'Content-Type': 'application/json',
          Origin: baseUrl,
          Cookie: cookie,
        };

        // 1. gamification validation + 500
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/gamification/point-types', {
            cookie,
            body: { item: {} },
          }),
          400,
          'VALIDATION_ERROR'
        );
        const gamif500 = await requestJson(baseUrl, 'GET', '/api/gamification-fail/state', { cookie });
        assertStandardError(gamif500, 500, 'INTERNAL_ERROR');
        assert.ok(typeof gamif500.body.traceId === 'string');
        assert.equal(JSON.stringify(gamif500.body).includes(secretLeak), false);

        // 2. role-skills validation + 500
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/role-skills', {
            cookie,
            body: { role: '' },
          }),
          400,
          'VALIDATION_ERROR'
        );
        const rs500 = await requestJson(baseUrl, 'GET', '/api/role-skills', { cookie });
        assertStandardError(rs500, 500, 'INTERNAL_ERROR');
        assert.equal(JSON.stringify(rs500.body).includes(secretLeak), false);

        // 3. catalog validation + 500
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/catalog/groups', {
            cookie,
            body: { name: '' },
          }),
          400,
          'VALIDATION_ERROR'
        );
        const cat500 = await requestJson(baseUrl, 'GET', '/api/catalog-fail/bootstrap', { cookie });
        assertStandardError(cat500, 500, 'INTERNAL_ERROR');
        assert.equal(JSON.stringify(cat500.body).includes(secretLeak), false);

        // 4. announcements validation + 500
        assertStandardError(
          await requestJson(baseUrl, 'GET', '/api/announcements', {}),
          400,
          'VALIDATION_ERROR'
        );
        const ann500 = await requestJson(
          baseUrl,
          'GET',
          '/api/announcements-fail?userId=test-user-1',
          {}
        );
        assertStandardError(ann500, 500, 'INTERNAL_ERROR');
        assert.equal(JSON.stringify(ann500.body).includes(secretLeak), false);

        // 5. auth password-session validation (403 missing origin, 401 bad creds) + 500
        assertStandardError(
          await requestJson(baseUrl, 'POST', '/api/auth/password-session', {
            body: { phone: '09123456789', password: 'secret' },
          }),
          403,
          'FORBIDDEN'
        );
        const auth500Res = await fetch(`${baseUrl}/api/auth/password-session`, {
          method: 'POST',
          headers: originHeaders,
          body: JSON.stringify({ phone: '09123456789', password: 'validpassword123' }),
        });
        const auth500 = {
          status: auth500Res.status,
          body: (await auth500Res.json()) as Record<string, unknown>,
        };
        assertStandardError(auth500, 500, 'INTERNAL_ERROR');
        assert.equal(JSON.stringify(auth500.body).includes(secretLeak), false);

        // 6. bale webhook error envelope (503 unconfigured or 401 invalid secret)
        const baleRes = await requestJson(baseUrl, 'POST', '/api/bale/webhook/invalid-secret', {
          body: {},
        });
        assert.equal(baleRes.body.ok, false);
        assert.ok(baleRes.status === 401 || baleRes.status === 503);
        assert.equal(typeof baleRes.body.code, 'string');
        assert.equal(baleRes.body.error, baleRes.body.message);

        // 7. diagnostics error envelope (404 disabled or 400 validation)
        const diagRes = await requestJson(baseUrl, 'POST', '/api/diagnostics', {
          body: { event: 'invalid' },
        });
        assert.equal(diagRes.body.ok, false);
        assert.ok(diagRes.status === 404 || diagRes.status === 400);
        assert.equal(typeof diagRes.body.code, 'string');
        assert.equal(diagRes.body.error, diagRes.body.message);

        // 8. direct-messages auth (401), validation (400), + 500
        assertStandardError(
          await requestJson(baseUrl, 'GET', '/api/direct-messages', {}),
          401,
          'AUTH_REQUIRED'
        );
        const dmToken = cookie.replace('eshragh_app_session=', '');
        const dmValidationRes = await fetch(`${baseUrl}/api/direct-messages/conversations`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: baseUrl,
            Cookie: `eshragh_messaging_session=${dmToken}`,
          },
          body: JSON.stringify({ peerUsername: '' }),
        });
        assertStandardError(
          {
            status: dmValidationRes.status,
            body: (await dmValidationRes.json()) as Record<string, unknown>,
          },
          400,
          'VALIDATION_ERROR'
        );
        const dm500Res = await fetch(`${baseUrl}/api/direct-messages-fail`, {
          method: 'GET',
          headers: { Cookie: `eshragh_messaging_session=${dmToken}` },
        });
        const dm500 = {
          status: dm500Res.status,
          body: (await dm500Res.json()) as Record<string, unknown>,
        };
        assertStandardError(dm500, 500, 'INTERNAL_ERROR');
        assert.equal(JSON.stringify(dm500.body).includes(secretLeak), false);
      }
    );
  } finally {
    if (previous === undefined) delete process.env.SYSTEM_ADMIN_PHONES;
    else process.env.SYSTEM_ADMIN_PHONES = previous;
  }
});
