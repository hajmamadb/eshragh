import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import {
  sanitizeForLog,
  sendAiUpstreamError,
  sendInternalError,
} from '../server/http/response';

async function invokeErrorRoute(
  err: unknown,
  flags?: { isNoActiveModel?: boolean; isRateLimit?: boolean; isQuota?: boolean }
) {
  const app = express();
  app.get('/test-ai-err', (_req, res) => {
    sendAiUpstreamError(res, err, 'TEST_AI', flags);
  });
  const server = app.listen(0);
  try {
    const addr = server.address();
    assert.ok(addr && typeof addr !== 'string');
    const res = await fetch(`http://127.0.0.1:${addr.port}/test-ai-err`);
    const body = (await res.json()) as {
      ok?: boolean;
      code?: string;
      message?: string;
      error?: string;
      traceId?: string;
    };
    return { status: res.status, body };
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((e) => (e ? reject(e) : resolve()))
    );
  }
}

test('AI provider failure returns 502 AI_PROVIDER_ERROR with traceId and strips raw upstream secret/details', async () => {
  const { status, body } = await invokeErrorRoute(
    new Error('Upstream 500: invalid api_key=sk-secret-99999 at https://internal.provider/v1')
  );
  assert.equal(status, 502);
  assert.equal(body.ok, false);
  assert.equal(body.code, 'AI_PROVIDER_ERROR');
  assert.ok(body.traceId && body.traceId.length >= 8);
  assert.ok(!body.message?.includes('sk-secret-99999'));
  assert.ok(!body.message?.includes('internal.provider'));
});

test('AI unavailable returns 503 AI_UNAVAILABLE with traceId', async () => {
  const { status, body } = await invokeErrorRoute(
    new Error('NO_ACTIVE_AI_MODEL: internal detail'),
    { isNoActiveModel: true }
  );
  assert.equal(status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.code, 'AI_UNAVAILABLE');
  assert.ok(body.traceId);
  assert.ok(!body.message?.includes('internal detail'));
});

test('AI timeout returns 503 AI_TIMEOUT with traceId', async () => {
  const err = new Error('The operation was aborted due to timeout');
  err.name = 'AbortError';
  const { status, body } = await invokeErrorRoute(err);
  assert.equal(status, 503);
  assert.equal(body.code, 'AI_TIMEOUT');
  assert.ok(body.traceId);
});

test('AI quota/rate-limit returns 429 AI_QUOTA_EXCEEDED with traceId', async () => {
  const { status, body } = await invokeErrorRoute(new Error('429 RESOURCE_EXHAUSTED'), {
    isQuota: true,
  });
  assert.equal(status, 429);
  assert.equal(body.code, 'AI_QUOTA_EXCEEDED');
  assert.ok(body.traceId);
});

test('secrets, tokens, cookies, and internal URLs are never exposed in AI error response or console.error logs', async () => {
  const capturedLogs: string[] = [];
  const origError = console.error;
  console.error = (...args: unknown[]) => {
    capturedLogs.push(args.map((a) => String(a)).join(' '));
  };

  const secretSamples = [
    'sk-live-secret-99887766',
    'MY_API_KEY_12345',
    'ALT_KEY_67890',
    'BEARER_JWT_SUPER_SECRET',
    'RAW_TOKEN_VALUE_XYZ',
    'RAW_SECRET_VALUE_ABC',
    'SUPER_PASS_9911',
    'SESS_TOK_VALUE_7788',
    'SECRET_SQL_TOKEN_REMAINING_ROUTERS_999',
    'SQLITE_CORRUPT_SECRET_TOKEN_XYZ_987654',
    'AbCdEfGhIjKlMnOpQrSt1234567890',
    'session_cookie_secret_val',
    'http://localhost:11434/api/chat',
    'http://192.168.1.50:8080/internal',
    '10.0.0.42:5432',
    'https://internal.provider/v1/completions',
  ];

  const leakyMessage =
    'Upstream 502: api_key=MY_API_KEY_12345 apikey=ALT_KEY_67890 ' +
    'Authorization: Bearer BEARER_JWT_SUPER_SECRET token=RAW_TOKEN_VALUE_XYZ ' +
    'secret=RAW_SECRET_VALUE_ABC password=SUPER_PASS_9911 session_token=SESS_TOK_VALUE_7788 ' +
    'sk-live-secret-99887766 SECRET_SQL_TOKEN_REMAINING_ROUTERS_999 ' +
    'SQLITE_CORRUPT_SECRET_TOKEN_XYZ_987654 AbCdEfGhIjKlMnOpQrSt1234567890 ' +
    'Cookie: eshragh_app_session=session_cookie_secret_val ' +
    'url=http://localhost:11434/api/chat http://192.168.1.50:8080/internal 10.0.0.42:5432 https://internal.provider/v1/completions';

  try {
    const { status, body } = await invokeErrorRoute(new Error(leakyMessage));
    assert.equal(status, 502);
    assert.equal(body.code, 'AI_PROVIDER_ERROR');
    assert.ok(body.traceId);

    const serializedResponse = JSON.stringify(body);
    const serializedLogs = capturedLogs.join('\n');
    for (const secret of secretSamples) {
      assert.equal(
        serializedResponse.includes(secret),
        false,
        `Response must not leak secret: ${secret}`
      );
      assert.equal(
        serializedLogs.includes(secret),
        false,
        `Console log must not leak secret: ${secret}`
      );
    }

    // Verify sanitizeForLog also redacts every pattern for sendInternalError logs
    const sanitized = sanitizeForLog(leakyMessage);
    for (const secret of secretSamples) {
      assert.equal(
        sanitized.includes(secret),
        false,
        `sanitizeForLog must redact: ${secret}`
      );
    }

    // Verify sendInternalError masks secrets in console.error too
    capturedLogs.length = 0;
    const app = express();
    app.get('/test-internal-err', (_req, res) => {
      sendInternalError(res, new Error(leakyMessage), 'خطای داخلی.', 'TEST_INT');
    });
    const server = app.listen(0);
    try {
      const addr = server.address();
      assert.ok(addr && typeof addr !== 'string');
      const res = await fetch(`http://127.0.0.1:${addr.port}/test-internal-err`);
      assert.equal(res.status, 500);
      const intBody = JSON.stringify(await res.json());
      const intLogs = capturedLogs.join('\n');
      for (const secret of secretSamples) {
        assert.equal(intBody.includes(secret), false);
        assert.equal(intLogs.includes(secret), false);
      }
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((e) => (e ? reject(e) : resolve()))
      );
    }
  } finally {
    console.error = origError;
  }
});
