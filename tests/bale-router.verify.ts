import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import express from 'express';
import { createBaleRouter } from '../server/bale/router';
import { closeBaleSettingsRepository } from '../server/bale/settings';
import { EshraghCoreDatabase } from '../server/database/core';
import { closeBaleLoginApprovalRepository } from '../server/sms/bale-login-approvals';
import {
  consumeBaleLoginApproval,
  sendOtp,
} from '../server/sms/tsms';
import { closeTsmsSettingsRepository } from '../server/sms/settings';

async function postJson(
  port: number,
  path: string,
  body: Record<string, unknown>
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      },
      (response) => {
        let responseBody = '';
        response.setEncoding('utf8');
        response.on('data', (chunk) => (responseBody += chunk));
        response.on('end', () => {
          resolve({
            statusCode: response.statusCode || 0,
            body: JSON.parse(responseBody) as Record<string, unknown>,
          });
        });
      }
    );
    request.on('error', reject);
    request.end(JSON.stringify(body));
  });
}

async function run() {
  const originalSecret = process.env.BALE_WEBHOOK_SECRET;
  const originalToken = process.env.BALE_BOT_TOKEN;
  const originalSettingsPath = process.env.BALE_SETTINGS_DB_PATH;
  const originalFetch = globalThis.fetch;
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-bale-router-'));
  process.chdir(tempDir);
  const sentMessages: Array<Record<string, unknown>> = [];
  const database = new EshraghCoreDatabase(':memory:');
  const webhookSecret = 'test-webhook-secret-12345678901234567890';
  const app = express();
  app.use(express.json());
  app.use('/api/bale', createBaleRouter(database));
  const server = await new Promise<http.Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    process.env.BALE_WEBHOOK_SECRET = webhookSecret;
    process.env.BALE_BOT_TOKEN = '123456:test-token';
    process.env.BALE_SETTINGS_DB_PATH = ':memory:';
    globalThis.fetch = async (_input, init) => {
      sentMessages.push(JSON.parse(String(init?.body || '{}')) as Record<string, unknown>);
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };

    const start = await postJson(address.port, '/api/bale/webhook/wrong-secret', {});
    assert.equal(start.statusCode, 401);

    const started = await postJson(
      address.port,
      `/api/bale/webhook/${webhookSecret}`,
      {
        update_id: 1,
        message: {
          chat: { id: 987654321, type: 'private' },
          from: { id: 987654321 },
          text: '/start',
        },
      }
    );
    assert.equal(started.statusCode, 200);
    assert.equal(
      (sentMessages[0].reply_markup as { keyboard: Array<Array<{ request_contact?: boolean }>> })
        .keyboard[0][0].request_contact,
      true
    );

    await postJson(address.port, `/api/bale/webhook/${webhookSecret}`, {
      update_id: 5,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321 },
        text: '/id',
      },
    });
    assert.equal(sentMessages[1].text, 'شناسه گفت‌وگوی شما: 987654321');

    await postJson(address.port, `/api/bale/webhook/${webhookSecret}`, {
      update_id: 2,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321 },
        contact: { phone_number: '+989123456789' },
      },
    });
    assert.equal(database.getBaleChatId('09123456789'), null);

    await postJson(address.port, `/api/bale/webhook/${webhookSecret}`, {
      update_id: 3,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321 },
        contact: {
          phone_number: '+989123456789',
          user_id: 987654321,
        },
      },
    });
    assert.equal(database.getBaleChatId('09123456789'), '987654321');

    const approvalDelivery = await sendOtp(
      '09123456789',
      'bale',
      'trace-router-test',
      (phone) => database.getBaleChatId(phone)
    );
    const approvalToken = approvalDelivery.baleApprovalToken;
    assert.match(approvalToken || '', /^[A-Za-z0-9_-]{43}$/);
    const approvalKeyboard = sentMessages[sentMessages.length - 1].reply_markup as {
      inline_keyboard: Array<Array<{ callback_data: string }>>;
    };
    const callbackData = approvalKeyboard.inline_keyboard[0][0].callback_data;
    const approved = await postJson(
      address.port,
      `/api/bale/webhook/${webhookSecret}`,
      {
        update_id: 6,
        callback_query: {
          id: 'approval-callback-id',
          from: { id: 987654321 },
          message: { chat: { id: 987654321, type: 'private' } },
          data: callbackData,
        },
      }
    );
    assert.equal(approved.statusCode, 200);
    assert.equal(sentMessages[sentMessages.length - 2].callback_query_id, 'approval-callback-id');
    assert.equal(sentMessages[sentMessages.length - 1].chat_id, '987654321');
    assert.match(String(sentMessages[sentMessages.length - 1].text), /با موفقیت انجام شد/);
    closeBaleLoginApprovalRepository();
    assert.equal(consumeBaleLoginApproval(approvalToken!).status, 'approved');
    await postJson(address.port, `/api/bale/webhook/${webhookSecret}`, {
      update_id: 7,
      callback_query: {
        id: 'approval-replay-id',
        from: { id: 987654321 },
        message: { chat: { id: 987654321, type: 'private' } },
        data: callbackData,
      },
    });
    assert.equal(sentMessages[sentMessages.length - 2].callback_query_id, 'approval-replay-id');
    assert.equal(sentMessages[sentMessages.length - 1].chat_id, '987654321');
    assert.match(String(sentMessages[sentMessages.length - 1].text), /مهلت آن پایان یافته است/);

    await postJson(address.port, `/api/bale/webhook/${webhookSecret}`, {
      update_id: 4,
      message: {
        chat: { id: 987654321, type: 'private' },
        from: { id: 987654321 },
        text: '/stop',
      },
    });
    assert.equal(database.getBaleChatId('09123456789'), null);

    console.log('Bale webhook verification passed.');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    globalThis.fetch = originalFetch;
    closeBaleLoginApprovalRepository();
    closeBaleSettingsRepository();
    closeTsmsSettingsRepository();
    process.chdir(originalCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
    if (originalSecret === undefined) delete process.env.BALE_WEBHOOK_SECRET;
    else process.env.BALE_WEBHOOK_SECRET = originalSecret;
    if (originalToken === undefined) delete process.env.BALE_BOT_TOKEN;
    else process.env.BALE_BOT_TOKEN = originalToken;
    if (originalSettingsPath === undefined) delete process.env.BALE_SETTINGS_DB_PATH;
    else process.env.BALE_SETTINGS_DB_PATH = originalSettingsPath;
  }
}

void run();
