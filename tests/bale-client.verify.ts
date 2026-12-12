import assert from 'node:assert/strict';
import {
  answerBaleCallbackQuery,
  BaleBotError,
  sendBaleLoginApprovalMessage,
  sendBaleMessage,
} from '../server/bale/client';
import {
  closeBaleSettingsRepository,
  getBaleSettingsRepository,
} from '../server/bale/settings';

async function run() {
  const originalToken = process.env.BALE_BOT_TOKEN;
  const originalSettingsPath = process.env.BALE_SETTINGS_DB_PATH;
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; body: string }> = [];

  try {
    process.env.BALE_BOT_TOKEN = '123456:test-token';
    process.env.BALE_SETTINGS_DB_PATH = ':memory:';
    globalThis.fetch = async (input, init) => {
      requests.push({
        url: String(input),
        body: String(init?.body || ''),
      });
      return new Response(JSON.stringify({ ok: true, result: {} }), { status: 200 });
    };

    await sendBaleMessage('1234567890123', 'کد ورود: 123456');
    assert.equal(
      requests[0].url,
      'https://tapi.bale.ai/bot123456:test-token/sendMessage'
    );
    assert.deepEqual(JSON.parse(requests[0].body), {
      chat_id: '1234567890123',
      text: 'کد ورود: 123456',
    });

    const callbackToken = 'a'.repeat(43);
    await sendBaleLoginApprovalMessage(
      '1234567890123',
      'ورود را فقط در صورت آغاز درخواست تأیید کنید.',
      `otp_approve_${callbackToken}`
    );
    assert.deepEqual(JSON.parse(requests[1].body), {
      chat_id: '1234567890123',
      text: 'ورود را فقط در صورت آغاز درخواست تأیید کنید.',
      reply_markup: {
        inline_keyboard: [[{
          text: 'تأیید ورود به اشراق',
          callback_data: `otp_approve_${callbackToken}`,
        }]],
      },
    });
    await assert.rejects(
      () => sendBaleLoginApprovalMessage('123456789', 'ورود', 'otp_approve_invalid'),
      (error: unknown) =>
        error instanceof BaleBotError && error.statusCode === 400
    );
    await answerBaleCallbackQuery('callback-id', 'ورود تأیید شد.');
    assert.deepEqual(JSON.parse(requests[2].body), {
      callback_query_id: 'callback-id',
      text: 'ورود تأیید شد.',
    });

    globalThis.fetch = async () =>
      new Response(JSON.stringify({ ok: false, error_code: 403 }), { status: 200 });
    await assert.rejects(
      () => sendBaleMessage('123456789', 'کد ورود'),
      (error: unknown) =>
        error instanceof BaleBotError && error.statusCode === 502
    );

    await assert.rejects(
      () => sendBaleMessage('invalid-chat-id', 'کد ورود'),
      (error: unknown) =>
        error instanceof BaleBotError && error.statusCode === 400
    );

    getBaleSettingsRepository().save({ botToken: '' });
    await assert.rejects(
      () => sendBaleMessage('123456789', 'کد ورود'),
      (error: unknown) =>
        error instanceof BaleBotError && error.statusCode === 503
    );

    console.log('Bale bot client verification passed.');
  } finally {
    globalThis.fetch = originalFetch;
    closeBaleSettingsRepository();
    if (originalToken === undefined) delete process.env.BALE_BOT_TOKEN;
    else process.env.BALE_BOT_TOKEN = originalToken;
    if (originalSettingsPath === undefined) delete process.env.BALE_SETTINGS_DB_PATH;
    else process.env.BALE_SETTINGS_DB_PATH = originalSettingsPath;
  }
}

void run();
