import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeBaleSettingsRepository } from '../server/bale/settings';
import { closeTsmsSettingsRepository } from '../server/sms/settings';
import { deliverOtpMessage, SmsServiceError } from '../server/sms/tsms';

async function run() {
  const envKeys = [
    'TSMS_USERNAME',
    'TSMS_PASSWORD',
    'TSMS_SENDER',
    'BALE_BOT_TOKEN',
    'BALE_SETTINGS_DB_PATH',
    'NODE_ENV',
  ] as const;
  const originalEnv = Object.fromEntries(
    envKeys.map((key) => [key, process.env[key]])
  );
  const originalFetch = globalThis.fetch;
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-otp-delivery-'));
  const requestedHosts: string[] = [];

  try {
    process.chdir(tempDir);
    process.env.TSMS_USERNAME = 'test-user';
    process.env.TSMS_PASSWORD = 'test-password';
    process.env.TSMS_SENDER = '3000000000';
    process.env.BALE_BOT_TOKEN = '123456:test-token';
    process.env.BALE_SETTINGS_DB_PATH = ':memory:';
    process.env.NODE_ENV = 'test';
    globalThis.fetch = async (input) => {
      requestedHosts.push(new URL(String(input)).hostname);
      if (String(input).includes('tsms.ir')) {
        return new Response('12345', { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };

    const both = await deliverOtpMessage(
      '09123456789',
      'کد ورود: 123456',
      '987654321'
    );
    assert.deepEqual(both, { sms: 'sent', bale: 'sent' });
    assert.deepEqual(new Set(requestedHosts), new Set(['tsms.ir', 'tapi.bale.ai']));

    requestedHosts.length = 0;
    const smsOnly = await deliverOtpMessage('09123456789', 'کد ورود', null);
    assert.deepEqual(smsOnly, { sms: 'sent', bale: 'not_linked' });
    assert.deepEqual(requestedHosts, ['tsms.ir']);

    globalThis.fetch = async (input) => {
      if (String(input).includes('tsms.ir')) return new Response('-1', { status: 200 });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };
    const partialFailure = await deliverOtpMessage(
      '09123456789',
      'کد ورود',
      '987654321'
    );
    assert.deepEqual(partialFailure, {
      sms: 'failed',
      bale: 'sent',
      diagnosticCodes: { sms: 'TSMS_CODE_-1' },
    });
    await assert.rejects(
      () => deliverOtpMessage('09123456789', 'کد ورود', null, 'sms'),
      (error: unknown) =>
        error instanceof SmsServiceError &&
        error.diagnosticCode === 'TSMS_CODE_-1'
    );

    console.log('Dual-channel OTP delivery verification passed.');
  } finally {
    globalThis.fetch = originalFetch;
    closeBaleSettingsRepository();
    closeTsmsSettingsRepository();
    process.chdir(originalCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
    for (const key of envKeys) {
      const value = originalEnv[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

void run();
