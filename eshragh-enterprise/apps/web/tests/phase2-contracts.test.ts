import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { calculateWeightedScore, toEnglishDigits, toPersianDigits } from '../src/lib/persian.ts';
import { API_ROUTES, gatewayFetch, getApiMode } from '../src/lib/api/client.ts';

test('toPersianDigits and toEnglishDigits roundtrip cleanly', () => {
  const original = '09112713098';
  const fa = toPersianDigits(original);
  assert.equal(fa, '۰۹۱۱۲۷۱۳۰۹۸');
  assert.equal(toEnglishDigits(fa), original);
});

test('calculateWeightedScore enforces official formula and A/B/C/D grades', () => {
  const weights = { content: 30, medium: 20, quality: 30, impact: 20 };

  assert.deepEqual(
    calculateWeightedScore({ content: 90, medium: 85, quality: 90, impact: 80 }, weights),
    { finalScore: 87, grade: 'A' }
  );
  assert.deepEqual(
    calculateWeightedScore({ content: 82, medium: 76, quality: 88, impact: 74 }, weights),
    { finalScore: 81, grade: 'B' }
  );
  assert.deepEqual(
    calculateWeightedScore({ content: 60, medium: 55, quality: 65, impact: 50 }, weights),
    { finalScore: 58.5, grade: 'C' }
  );
  assert.deepEqual(
    calculateWeightedScore({ content: 40, medium: 30, quality: 45, impact: 35 }, weights),
    { finalScore: 38.5, grade: 'D' }
  );
});

test('gatewayFetch short-circuits in mock mode without network calls', async () => {
  const prevMode = process.env.NEXT_PUBLIC_API_MODE;
  process.env.NEXT_PUBLIC_API_MODE = 'mock';
  try {
    assert.equal(getApiMode(), 'mock');
    const res = await gatewayFetch('/api/v1/admin/policy');
    assert.equal(res.ok, false);
    if (!res.ok) {
      assert.equal(res.status, 0);
    }
  } finally {
    if (prevMode === undefined) delete process.env.NEXT_PUBLIC_API_MODE;
    else process.env.NEXT_PUBLIC_API_MODE = prevMode;
  }
});

test('gatewayFetch injects X-Correlation-Id, unwraps ApiOkResponse, and propagates 422 messageFa', async () => {
  let receivedCorrelationId: string | undefined;
  let receivedContentType: string | undefined;

  const server = http.createServer((req, res) => {
    receivedCorrelationId = req.headers['x-correlation-id'] as string | undefined;
    receivedContentType = req.headers['content-type'] as string | undefined;

    if (req.url === '/api/v1/evaluations/score') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          data: { finalScore: 81, grade: 'B' },
          traceId: 'trace-test-1',
        })
      );
      return;
    }

    if (req.url === '/api/v1/dossiers/cases/case-1/final-decision') {
      res.writeHead(422, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: false,
          code: 'HUMAN_REVIEW_REQUIRED',
          messageFa: 'هوش مصنوعی مجاز به صدور تأیید نهایی نیست.',
          status: 422,
        })
      );
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, messageFa: 'یافت نشد' }));
  });

  await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  assert(address && typeof address === 'object');

  const prevMode = process.env.NEXT_PUBLIC_API_MODE;
  const prevUrl = process.env.NEXT_PUBLIC_GATEWAY_URL;
  process.env.NEXT_PUBLIC_API_MODE = 'gateway';
  process.env.NEXT_PUBLIC_GATEWAY_URL = `http://127.0.0.1:${address.port}`;

  try {
    const okRes = await gatewayFetch<{ finalScore: number; grade: string }>(
      '/api/v1/evaluations/score',
      { method: 'POST', body: JSON.stringify({}) }
    );
    assert.equal(okRes.ok, true);
    if (okRes.ok) {
      assert.deepEqual(okRes.data, { finalScore: 81, grade: 'B' });
    }
    assert.ok(receivedCorrelationId && receivedCorrelationId.length > 0);
    assert.equal(receivedContentType, 'application/json');

    const errRes = await gatewayFetch('/api/v1/dossiers/cases/case-1/final-decision', {
      method: 'POST',
      body: JSON.stringify({ decision: 'approved' }),
    });
    assert.equal(errRes.ok, false);
    if (!errRes.ok) {
      assert.equal(errRes.status, 422);
      assert.equal(errRes.code, 'HUMAN_REVIEW_REQUIRED');
      assert.equal(errRes.messageFa, 'هوش مصنوعی مجاز به صدور تأیید نهایی نیست.');
    }
  } finally {
    if (prevMode === undefined) delete process.env.NEXT_PUBLIC_API_MODE;
    else process.env.NEXT_PUBLIC_API_MODE = prevMode;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_GATEWAY_URL;
    else process.env.NEXT_PUBLIC_GATEWAY_URL = prevUrl;
    await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
  }
});

test('API_ROUTES match all 8 YARP routes configured in appsettings.json', () => {
  const appsettingsPath = resolve(
    process.cwd(),
    '..',
    '..',
    'backend',
    'src',
    'Gateway',
    'Eshragh.ApiGateway',
    'appsettings.json'
  );
  const raw = readFileSync(appsettingsPath, 'utf8');
  const config = JSON.parse(raw) as {
    ReverseProxy: {
      Routes: Record<string, { Match: { Path: string } }>;
    };
  };

  const configuredPrefixes = Object.values(config.ReverseProxy.Routes).map((r) =>
    r.Match.Path.replace('/{**catch-all}', '')
  );

  for (const prefix of [
    API_ROUTES.identity,
    API_ROUTES.activities,
    API_ROUTES.dossiers,
    API_ROUTES.evaluations,
    API_ROUTES.gamification,
    API_ROUTES.communications,
    API_ROUTES.hubServices,
    API_ROUTES.admin,
  ]) {
    assert.ok(
      configuredPrefixes.includes(prefix),
      `Expected YARP appsettings.json to configure route prefix ${prefix}`
    );
  }
});

test('production rejects mock mode and defaults to same-origin gateway', () => {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevMode = process.env.NEXT_PUBLIC_API_MODE;
  const prevUrl = process.env.NEXT_PUBLIC_GATEWAY_URL;
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = 'production';
    delete process.env.NEXT_PUBLIC_API_MODE;
    delete process.env.NEXT_PUBLIC_GATEWAY_URL;
    assert.equal(getApiMode(), 'gateway');

    process.env.NEXT_PUBLIC_API_MODE = 'mock';
    assert.throws(() => getApiMode(), /mock/i);
  } finally {
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
    if (prevMode === undefined) delete process.env.NEXT_PUBLIC_API_MODE;
    else process.env.NEXT_PUBLIC_API_MODE = prevMode;
    if (prevUrl === undefined) delete process.env.NEXT_PUBLIC_GATEWAY_URL;
    else process.env.NEXT_PUBLIC_GATEWAY_URL = prevUrl;
  }
});

test('eshragh-store guards localStorage strictly to mock mode', () => {
  const storePath = resolve(process.cwd(), 'src', 'lib', 'store', 'eshragh-store.tsx');
  const src = readFileSync(storePath, 'utf8');
  assert.ok(
    src.includes("if (getApiMode() !== 'mock')"),
    'Expected localStorage read effect to bail out in gateway mode'
  );
  assert.ok(
    src.includes("if (!hydrated || getApiMode() !== 'mock') return;"),
    'Expected localStorage write effect to bail out in gateway mode'
  );
});
