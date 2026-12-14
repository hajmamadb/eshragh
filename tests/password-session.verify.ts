import assert from 'node:assert/strict';
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import express from 'express';
import { createServer } from 'node:http';
import test from 'node:test';
import { createPasswordSessionRouter } from '../server/auth/router';
import { createDirectMessagesRouter } from '../server/direct-messages/router';
import { EshraghCoreDatabase } from '../server/database/core';

test('password login issues a server messaging session and logout revokes it', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const phone = '09123456789';
  const password = 'secure-password';
  const salt = randomBytes(16);
  const hash = pbkdf2Sync(password, salt, 210_000, 32, 'sha256').toString('hex');
  db.upsertAccountState(`phone_${phone}`, {
    userId: 'password-user',
    phone,
    passwordMock: `pbkdf2-sha256$210000$${salt.toString('hex')}$${hash}`,
    profile: { id: 'password-user', phone },
  });

  const app = express();
  app.use(express.json());
  app.use('/api/auth', createPasswordSessionRouter(db));
  app.use('/api/direct-messages', createDirectMessagesRouter(db));
  const server = createServer(app);
  server.listen(0, '127.0.0.1');
  await new Promise<void>((resolve) => server.once('listening', resolve));
  const address = server.address();
  assert.ok(address && typeof address !== 'string');
  const origin = `http://127.0.0.1:${address.port}`;

  try {
    const invalidOrigin = await fetch(`${origin}/api/auth/password-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ phone, password }),
    });
    assert.equal(invalidOrigin.status, 403);

    const invalidPassword = await fetch(`${origin}/api/auth/password-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ phone, password: 'wrong-password' }),
    });
    assert.equal(invalidPassword.status, 401);

    const login = await fetch(`${origin}/api/auth/password-session`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: origin },
      body: JSON.stringify({ phone, password }),
    });
    assert.equal(login.status, 200);
    const cookies = login.headers.get('set-cookie') || '';
    const appSession = /eshragh_app_session=([A-Za-z0-9_-]{43})/.exec(cookies)?.[1];
    assert.ok(appSession);

    const inbox = await fetch(`${origin}/api/direct-messages/`, {
      headers: { Cookie: `eshragh_app_session=${appSession}` },
    });
    assert.equal(inbox.status, 200);

    const logout = await fetch(`${origin}/api/direct-messages/session/logout`, {
      method: 'POST',
      headers: {
        Origin: origin,
        Cookie: `eshragh_app_session=${appSession}`,
      },
    });
    assert.equal(logout.status, 200);

    const revokedInbox = await fetch(`${origin}/api/direct-messages/`, {
      headers: { Cookie: `eshragh_app_session=${appSession}` },
    });
    assert.equal(revokedInbox.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve()))
    );
  }
});
