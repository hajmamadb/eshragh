import assert from 'node:assert/strict';
import express from 'express';
import { createServer } from 'node:http';
import { createDiagnosticsRouter } from '../server/diagnostics/router';
import { closeDiagnosticsRepository } from '../server/diagnostics/logger';
import { closeBaleSettingsRepository } from '../server/bale/settings';

async function run() {
  const originalEnabled = process.env.DIAGNOSTICS_ENABLED;
  const originalDbPath = process.env.DIAGNOSTICS_DB_PATH;
  const originalChatId = process.env.BALE_DIAGNOSTICS_CHAT_ID;
  const originalBaleToken = process.env.BALE_BOT_TOKEN;
  const originalBaleSettingsPath = process.env.BALE_SETTINGS_DB_PATH;
  const originalFetch = globalThis.fetch;
  const originalInfo = console.info;
  const originalError = console.error;
  const capturedLogs: string[] = [];
  const sentBaleMessages: Array<Record<string, unknown>> = [];

  process.env.DIAGNOSTICS_ENABLED = 'true';
  process.env.DIAGNOSTICS_DB_PATH = ':memory:';
  process.env.BALE_DIAGNOSTICS_CHAT_ID = '987654321';
  process.env.BALE_BOT_TOKEN = '123456:test-token';
  process.env.BALE_SETTINGS_DB_PATH = ':memory:';
  console.info = (message?: unknown) => capturedLogs.push(String(message));
  console.error = (message?: unknown) => capturedLogs.push(String(message));
  globalThis.fetch = async (input, init) => {
    if (String(input).includes('tapi.bale.ai')) {
      sentBaleMessages.push(
        JSON.parse(String(init?.body || '{}')) as Record<string, unknown>
      );
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    }
    return originalFetch(input, init);
  };

  const app = express();
  app.use(express.json());
  app.use('/api/diagnostics', createDiagnosticsRouter());
  const server = createServer(app);

  try {
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const endpoint = `http://127.0.0.1:${address.port}/api/diagnostics`;

    const accepted = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'client.error',
        traceId: '4ea3b376-bfb1-4c0c-9c54-a90c5a756747',
        errorName: 'NotAllowedError',
        context: {
          buildId: 'test-build',
          route: '/security-setup',
          browser: 'Chrome 132',
          os: 'Android',
          appMode: 'standalone',
          secureContext: true,
        },
        phone: '09123456789',
        otp: '123456',
        password: 'must-not-be-recorded',
      }),
    });
    assert.equal(accepted.status, 202);

    const rejected = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'arbitrary-event' }),
    });
    assert.equal(rejected.status, 400);
    const forgedServerEvent = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'server.otp.send.failed' }),
    });
    assert.equal(forgedServerEvent.status, 400);
    assert.ok(capturedLogs.some((line) => line.includes('NotAllowedError')));
    const loggedOutput = capturedLogs.join('\n');
    assert.equal(loggedOutput.includes('09123456789'), false);
    assert.equal(loggedOutput.includes('123456'), false);
    assert.equal(loggedOutput.includes('must-not-be-recorded'), false);
    assert.equal(sentBaleMessages.length, 1);
    const baleMessage = String(sentBaleMessages[0].text);
    assert.ok(baleMessage.includes('4ea3b376-bfb1-4c0c-9c54-a90c5a756747'));
    assert.equal(baleMessage.includes('09123456789'), false);
    assert.equal(baleMessage.includes('123456'), false);
    assert.equal(baleMessage.includes('must-not-be-recorded'), false);

    console.log('Diagnostics endpoint verification passed.');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    closeDiagnosticsRepository();
    closeBaleSettingsRepository();
    globalThis.fetch = originalFetch;
    console.info = originalInfo;
    console.error = originalError;
    if (originalEnabled === undefined) delete process.env.DIAGNOSTICS_ENABLED;
    else process.env.DIAGNOSTICS_ENABLED = originalEnabled;
    if (originalDbPath === undefined) delete process.env.DIAGNOSTICS_DB_PATH;
    else process.env.DIAGNOSTICS_DB_PATH = originalDbPath;
    if (originalChatId === undefined) delete process.env.BALE_DIAGNOSTICS_CHAT_ID;
    else process.env.BALE_DIAGNOSTICS_CHAT_ID = originalChatId;
    if (originalBaleToken === undefined) delete process.env.BALE_BOT_TOKEN;
    else process.env.BALE_BOT_TOKEN = originalBaleToken;
    if (originalBaleSettingsPath === undefined) {
      delete process.env.BALE_SETTINGS_DB_PATH;
    } else {
      process.env.BALE_SETTINGS_DB_PATH = originalBaleSettingsPath;
    }
  }
}

void run();
