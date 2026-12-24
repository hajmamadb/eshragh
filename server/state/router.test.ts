import assert from 'node:assert/strict';
import test from 'node:test';
import express from 'express';
import { EshraghCoreDatabase } from '../database/core';
import { createStateRouter } from './router';

test('notification read endpoint is registered and requires an authenticated app session', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const app = express();
  app.use('/api/state', createStateRouter(db));

  const server = app.listen(0);
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');

    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/state/notifications/test-notification/read`,
      { method: 'POST' }
    );

    assert.equal(response.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});

test('account state endpoints require an authenticated app session', async () => {
  const db = new EshraghCoreDatabase(':memory:');
  const app = express();
  app.use('/api/state', createStateRouter(db));
  const server = app.listen(0);
  try {
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/state/account/phone_09123456789`
    );
    assert.equal(response.status, 401);
  } finally {
    await new Promise<void>((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }
});
