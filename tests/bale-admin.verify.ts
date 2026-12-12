import assert from 'node:assert/strict';
import http from 'node:http';
import express from 'express';
import { createBaleAdminRouter } from '../server/bale/admin-router';
import { BaleSettingsRepository } from '../server/bale/settings';

async function requestJson(
  port: number,
  method: string,
  path: string,
  token?: string,
  body?: Record<string, unknown>
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
          ...(body ? { 'Content-Type': 'application/json' } : {}),
        },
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
    request.end(body ? JSON.stringify(body) : undefined);
  });
}

async function run() {
  const originalAdminToken = process.env.TSMS_ADMIN_TOKEN;
  const originalBotToken = process.env.BALE_BOT_TOKEN;
  const originalUsername = process.env.BALE_BOT_USERNAME;
  const originalWebhookSecret = process.env.BALE_WEBHOOK_SECRET;
  const adminToken = 'test-service-settings-admin-token';
  const botToken = '123456:test-private-bot-token';
  const repository = new BaleSettingsRepository(':memory:');
  const app = express();
  app.use(express.json());
  app.use('/api/admin/bale', createBaleAdminRouter(repository));
  const server = await new Promise<http.Server>((resolve, reject) => {
    const instance = app.listen(0, '127.0.0.1', () => resolve(instance));
    instance.on('error', reject);
  });
  const address = server.address();
  assert.ok(address && typeof address !== 'string');

  try {
    process.env.TSMS_ADMIN_TOKEN = adminToken;
    process.env.BALE_BOT_TOKEN = '';
    process.env.BALE_BOT_USERNAME = '';
    process.env.BALE_WEBHOOK_SECRET = '';

    const unauthorized = await requestJson(address.port, 'GET', '/api/admin/bale');
    assert.equal(unauthorized.statusCode, 401);

    const saved = await requestJson(
      address.port,
      'PUT',
      '/api/admin/bale',
      adminToken,
      {
        botUsername: '@eshragh_bot',
        botToken,
        webhookSecret: 'a'.repeat(32),
      }
    );
    assert.equal(saved.statusCode, 200);
    assert.equal(saved.body.configured, true);
    assert.equal(saved.body.botUsername, 'eshragh_bot');
    assert.equal(saved.body.hasBotToken, true);
    assert.equal('botToken' in saved.body, false);
    assert.equal(JSON.stringify(saved.body).includes(botToken), false);

    const rotated = await requestJson(
      address.port,
      'POST',
      '/api/admin/bale/webhook-secret/rotate',
      adminToken
    );
    assert.equal(rotated.statusCode, 200);
    assert.notEqual(rotated.body.webhookPath, saved.body.webhookPath);

    const invalid = await requestJson(
      address.port,
      'PUT',
      '/api/admin/bale',
      adminToken,
      { botUsername: 'eshragh_bot', webhookSecret: 'short' }
    );
    assert.equal(invalid.statusCode, 400);

    console.log('Bale admin settings verification passed.');
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
    repository.close();
    if (originalAdminToken === undefined) delete process.env.TSMS_ADMIN_TOKEN;
    else process.env.TSMS_ADMIN_TOKEN = originalAdminToken;
    if (originalBotToken === undefined) delete process.env.BALE_BOT_TOKEN;
    else process.env.BALE_BOT_TOKEN = originalBotToken;
    if (originalUsername === undefined) delete process.env.BALE_BOT_USERNAME;
    else process.env.BALE_BOT_USERNAME = originalUsername;
    if (originalWebhookSecret === undefined) delete process.env.BALE_WEBHOOK_SECRET;
    else process.env.BALE_WEBHOOK_SECRET = originalWebhookSecret;
  }
}

void run();
