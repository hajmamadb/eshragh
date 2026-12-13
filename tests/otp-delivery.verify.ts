import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { closeBaleSettingsRepository } from '../server/bale/settings';
import { closeBaleLoginApprovalRepository } from '../server/sms/bale-login-approvals';
import { closeTsmsSettingsRepository } from '../server/sms/settings';
import {
  approveBaleLogin,
  consumeBaleLoginApproval,
  deliverOtpMessage,
  formatOtpSmsMessage,
  sendOtp,
  SmsServiceError,
  verifyOtp,
} from '../server/sms/tsms';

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
  const originalNow = Date.now;
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-otp-delivery-'));
  const requestedHosts: string[] = [];
  const requestedMessages: Array<{ host: string; message: string | null }> = [];

  try {
    process.chdir(tempDir);
    process.env.TSMS_USERNAME = 'test-user';
    process.env.TSMS_PASSWORD = 'test-password';
    process.env.TSMS_SENDER = '3000000000';
    process.env.BALE_BOT_TOKEN = '123456:test-token';
    process.env.BALE_SETTINGS_DB_PATH = ':memory:';
    process.env.NODE_ENV = 'test';
    assert.equal(
      formatOtpSmsMessage('کد ورود شما: 482915', '482915', 'masalname.ir'),
      'کد ورود شما: 482915\n\n@masalname.ir #482915'
    );
    assert.equal(
      formatOtpSmsMessage('کد ورود شما: 482915', '482915', 'https://bad-domain'),
      'کد ورود شما: 482915'
    );
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input));
      requestedHosts.push(url.hostname);
      if (url.hostname === 'tsms.ir') {
        requestedMessages.push({
          host: url.hostname,
          message: url.searchParams.get('message'),
        });
        return new Response('12345', { status: 200 });
      }
      requestedMessages.push({
        host: url.hostname,
        message: String(
          (JSON.parse(String(init?.body || '{}')) as { text?: string }).text || ''
        ),
      });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };

    const baleMessage = 'کد ورود: 482915';
    const smsMessage = formatOtpSmsMessage(
      baleMessage,
      '482915',
      'masalname.ir'
    );
    const both = await deliverOtpMessage(
      '09123456789',
      baleMessage,
      '987654321',
      'both',
      smsMessage
    );
    assert.deepEqual(both, { sms: 'sent', bale: 'sent' });
    assert.deepEqual(new Set(requestedHosts), new Set(['tsms.ir', 'tapi.bale.ai']));
    assert.equal(
      requestedMessages.find((request) => request.host === 'tsms.ir')?.message,
      `${baleMessage}\n\n@masalname.ir #482915`
    );
    assert.equal(
      requestedMessages.find((request) => request.host === 'tapi.bale.ai')?.message,
      baleMessage
    );

    requestedHosts.length = 0;
    requestedMessages.length = 0;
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

    globalThis.fetch = async (_input, init) => {
      requestedMessages.push({
        host: 'tapi.bale.ai',
        message: String(
          (JSON.parse(String(init?.body || '{}')) as { text?: string }).text || ''
        ),
      });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };
    const linkedChatId = '987654321';
    const approvalDelivery = await sendOtp(
      '09123456789',
      'bale',
      'trace-approval-test',
      () => linkedChatId
    );
    const approvalToken = approvalDelivery.baleApprovalToken;
    assert.match(approvalToken || '', /^[A-Za-z0-9_-]{43}$/);
    const approvalMessage = requestedMessages[requestedMessages.length - 1].message || '';
    assert.match(approvalMessage, /اگر خودتان درخواست ورود داده‌اید/);
    assert.equal(
      approveBaleLogin(approvalToken!, '987654320', () => linkedChatId).accepted,
      false
    );
    assert.equal(
      approveBaleLogin(approvalToken!, linkedChatId, () => null).accepted,
      false
    );
    assert.equal(
      approveBaleLogin(approvalToken!, linkedChatId, () => linkedChatId).accepted,
      true
    );
    closeBaleLoginApprovalRepository();
    assert.equal(consumeBaleLoginApproval(approvalToken!).status, 'approved');
    closeBaleLoginApprovalRepository();
    assert.equal(consumeBaleLoginApproval(approvalToken!).status, 'expired');
    const deliveredCode = approvalMessage.match(/\b(\d{6})\b/)?.[1];
    assert.ok(deliveredCode);
    await assert.rejects(
      () => sendOtp('09123456789', 'bale', undefined, () => linkedChatId),
      (error: unknown) =>
        error instanceof SmsServiceError &&
        error.diagnosticCode === 'OTP_RESEND_TOO_SOON' &&
        error.retryAfterSeconds === 60
    );
    assert.equal(verifyOtp('09123456789', deliveredCode), true);

    Date.now = () => originalNow() + 61_000;
    const expiredDelivery = await sendOtp(
      '09123456789',
      'bale',
      undefined,
      () => linkedChatId
    );
    Date.now = () => originalNow() + 182_000;
    assert.equal(
      consumeBaleLoginApproval(expiredDelivery.baleApprovalToken || '').status,
      'expired'
    );

    console.log('Dual-channel OTP delivery verification passed.');
  } finally {
    globalThis.fetch = originalFetch;
    Date.now = originalNow;
    closeBaleLoginApprovalRepository();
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
