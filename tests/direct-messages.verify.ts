import assert from 'node:assert/strict';
import { createHash, pbkdf2Sync, randomBytes } from 'node:crypto';
import express from 'express';
import { createServer } from 'node:http';
import test from 'node:test';
import { createDirectMessagesRouter } from '../server/direct-messages/router';
import { EshraghCoreDatabase } from '../server/database/core';

function registerPublicUser(
  db: EshraghCoreDatabase,
  userId: string,
  phone: string,
  username: string
): void {
  db.upsertAccountState(`phone_${phone}`, {
    userId,
    phone,
    profile: {
      id: userId,
      firstName: username,
      lastName: 'Member',
      phone,
    },
    activity: {
      profileCards: [{ id: `card-${userId}`, title: 'Public activity' }],
    },
    socialProfile: { username },
  });
}

function createMessagingSession(db: EshraghCoreDatabase, phone: string): string {
  const token = randomBytes(32).toString('base64url');
  db.createAuthSession(
    createHash('sha256').update(token).digest('hex'),
    phone,
    new Date().toISOString(),
    new Date(Date.now() + 60 * 60_000).toISOString()
  );
  return token;
}

test('direct messaging requires authenticated sessions and persists private messages per participant', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const alicePhone = '09123456789';
  const bobPhone = '09123456780';
  const outsiderPhone = '09123456781';
  registerPublicUser(db, 'alice-id', alicePhone, 'alice');
  registerPublicUser(db, 'bob-id', bobPhone, 'bob');
  registerPublicUser(db, 'outsider-id', outsiderPhone, 'outsider');

  db.requestBalePhoneShare('20002');
  assert.equal(db.linkBaleChat(bobPhone, '20002'), true);

  const aliceToken = createMessagingSession(db, alicePhone);
  const bobToken = createMessagingSession(db, bobPhone);
  const outsiderToken = createMessagingSession(db, outsiderPhone);
  const app = express();
  app.use(express.json());
  app.use('/api/direct-messages', createDirectMessagesRouter(db));
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;

  const request = (path: string, token?: string, method = 'GET', body?: unknown) =>
    fetch(`${origin}/api/direct-messages${path}`, {
      method,
      headers: {
        ...(token ? { Cookie: `eshragh_messaging_session=${token}` } : {}),
        ...(body ? { 'Content-Type': 'application/json', Origin: origin } : {}),
        ...(method === 'DELETE' ? { Origin: origin } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });

  try {
    const anonymous = await request('/');
    assert.equal(anonymous.status, 401);

    const opened = await request('/conversations', aliceToken, 'POST', {
      peerUsername: 'bob',
    });
    assert.equal(opened.status, 200);
    const openedBody = (await opened.json()) as {
      thread: { id: string; peerUsername: string };
    };
    assert.equal(openedBody.thread.peerUsername, 'bob');

    const sent = await request(
      `/${openedBody.thread.id}/messages`,
      aliceToken,
      'POST',
      { text: 'محتوای محرمانهٔ پیام' }
    );
    assert.equal(sent.status, 200);

    const inbox = await request('/', bobToken);
    const inboxBody = (await inbox.json()) as {
      unreadCount: number;
      threads: Array<{ id: string; unreadCount: number; messages: Array<{ text: string }> }>;
    };
    assert.equal(inboxBody.unreadCount, 1);
    assert.equal(inboxBody.threads[0]?.messages[0]?.text, 'محتوای محرمانهٔ پیام');

    const forbiddenSend = await request(
      `/${openedBody.thread.id}/messages`,
      outsiderToken,
      'POST',
      { text: 'دسترسی غیرمجاز' }
    );
    assert.equal(forbiddenSend.status, 404);

    const markRead = await request(
      `/${openedBody.thread.id}/read`,
      bobToken,
      'POST',
      {}
    );
    assert.equal(markRead.status, 200);
    const readInbox = await request('/', bobToken);
    const readBody = (await readInbox.json()) as { unreadCount: number };
    assert.equal(readBody.unreadCount, 0);

    const notification = db.claimBaleNotificationBatch(1)[0];
    assert.ok(notification);
    assert.equal(notification.chatId, '20002');
    assert.match(notification.message, /پیام تازه‌ای/);
    assert.equal(notification.message.includes('محتوای محرمانهٔ پیام'), false);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});

test('server password verification authenticates the synced account and rejects incorrect credentials', () => {
  const db = new EshraghCoreDatabase(':memory:');
  const phone = '09123456789';
  const identifierValue = '0123456789';
  const password = 'secure-password';
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 210_000, 32, 'sha256').toString('hex');
  db.upsertAccountState(`phone_${phone}`, {
    userId: 'password-user',
    phone,
    identifierValue,
    passwordMock: `pbkdf2-sha256$210000$${salt.toString('hex')}$${hash}`,
    profile: {
      id: 'password-user',
      phone,
      identifierValue,
    },
  });

  assert.equal(db.verifyPasswordLogin(phone, '', password), phone);
  assert.equal(db.verifyPasswordLogin('', identifierValue, password), phone);
  assert.equal(db.verifyPasswordLogin(phone, '', 'wrong-password'), null);
  assert.equal(db.verifyPasswordLogin('09123456780', '', password), null);
});
