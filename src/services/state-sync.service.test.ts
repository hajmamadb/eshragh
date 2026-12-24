import assert from 'node:assert/strict';
import test from 'node:test';

function createMockBrowserEnv(initialValues?: Map<string, string>) {
  const values = initialValues ?? new Map<string, string>();
  const localStorage = {
    get length() {
      return values.size;
    },
    key: (index: number) => Array.from(values.keys())[index] ?? null,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
    removeItem: (key: string) => {
      values.delete(key);
    },
  };
  const timers = new Map<number, () => void>();
  let nextTimerId = 1;
  const events = new EventTarget();
  const browser = Object.assign(events, {
    localStorage,
    setTimeout: (fn: () => void) => {
      const id = nextTimerId++;
      timers.set(id, fn);
      return id;
    },
    clearTimeout: (id: number) => {
      timers.delete(id);
    },
  });

  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const originalFetch = globalThis.fetch;

  Object.defineProperty(globalThis, 'window', { configurable: true, value: browser });
  Object.defineProperty(globalThis, 'document', { configurable: true, value: new EventTarget() });

  const runTimers = () => {
    const callbacks = Array.from(timers.values());
    timers.clear();
    for (const cb of callbacks) cb();
  };

  const cleanup = () => {
    globalThis.fetch = originalFetch;
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  };

  return { values, runTimers, cleanup };
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 15));

test('role bank sync retains failed HTTP 500 writes and sends the latest change', async () => {
  const env = createMockBrowserEnv();
  try {
    const {
      initDatabaseStateSync,
      flushAllPendingDatabaseSyncs,
      resetDatabaseStateSyncForTests,
    } = await import('./state-sync.service');
    const { writeStorage, STORAGE_KEYS } = await import('../lib/storage');
    resetDatabaseStateSyncForTests();
    initDatabaseStateSync();

    globalThis.fetch = async () => new Response(null, { status: 500 });
    writeStorage(STORAGE_KEYS.CUSTOM_ROLE_BANK, { revision: 1 });
    flushAllPendingDatabaseSyncs();
    await settle();
    const key = 'eshragh_global_pending_v1:custom-role-bank';
    assert.deepEqual(JSON.parse(env.values.get(key)!), { revision: 1 });

    let finish!: (response: Response) => void;
    const bodies: string[] = [];
    globalThis.fetch = async (_url, init) => {
      bodies.push(String(init?.body));
      return new Promise<Response>((resolve) => {
        finish = resolve;
      });
    };
    flushAllPendingDatabaseSyncs();
    writeStorage(STORAGE_KEYS.CUSTOM_ROLE_BANK, { revision: 2 });
    finish(new Response(null, { status: 200 }));
    await settle();
    assert.deepEqual(JSON.parse(env.values.get(key)!), { revision: 2 });
    flushAllPendingDatabaseSyncs();
    finish(new Response(null, { status: 200 }));
    await settle();
    assert.equal(env.values.has(key), false);
    assert.deepEqual(
      bodies.map((body) => JSON.parse(body).value.revision),
      [1, 2]
    );
  } finally {
    env.cleanup();
  }
});

test('account sync retains pending patch on network disconnect and flushes on reconnect', async () => {
  const env = createMockBrowserEnv();
  try {
    const {
      initDatabaseStateSync,
      flushAllPendingDatabaseSyncs,
      resetDatabaseStateSyncForTests,
    } = await import('./state-sync.service');
    const { writeScopedStorage, STORAGE_KEYS } = await import('../lib/storage');
    resetDatabaseStateSyncForTests();
    initDatabaseStateSync();

    // Simulate offline / network failure
    globalThis.fetch = async () => {
      throw new TypeError('Failed to fetch');
    };
    writeScopedStorage(STORAGE_KEYS.ACTIVITY_RECORD, { description: 'offline edit' }, 'phone_09120000001');
    flushAllPendingDatabaseSyncs();
    await settle();

    const pendingKey = 'eshragh_pending_v2:phone_09120000001';
    assert.ok(env.values.has(pendingKey), 'Pending patch must stay in localStorage after network error');

    // Network restored
    let sentPayload: Record<string, unknown> | null = null;
    globalThis.fetch = async (_url, init) => {
      sentPayload = JSON.parse(String(init?.body || '{}'));
      return new Response(JSON.stringify({ ok: true, updatedAt: '2026-12-24T10:00:00.000Z' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };
    window.dispatchEvent(new Event('online'));
    await settle();

    assert.equal(env.values.has(pendingKey), false, 'Pending patch must clear after 200 OK');
    assert.deepEqual((sentPayload as Record<string, unknown> | null)?.activity, {
      description: 'offline edit',
    });
  } finally {
    env.cleanup();
  }
});

test('account sync handles 409 ACCOUNT_VERSION_CONFLICT by preserving other server domains and re-applying only local domain', async () => {
  const env = createMockBrowserEnv();
  try {
    const {
      initDatabaseStateSync,
      flushAllPendingDatabaseSyncs,
      resetDatabaseStateSyncForTests,
    } = await import('./state-sync.service');
    const { writeScopedStorage, readScopedStorage, STORAGE_KEYS } = await import('../lib/storage');
    resetDatabaseStateSyncForTests();
    initDatabaseStateSync();

    const scopeKey = 'phone_09120000002';
    const patchCalls: Array<Record<string, unknown>> = [];
    let attempt = 0;

    globalThis.fetch = async (url, init) => {
      const method = init?.method || 'GET';
      if (method === 'PATCH') {
        attempt += 1;
        const body = JSON.parse(String(init?.body || '{}')) as Record<string, unknown>;
        patchCalls.push(body);
        if (attempt === 1) {
          return new Response(
            JSON.stringify({
              ok: false,
              code: 'ACCOUNT_VERSION_CONFLICT',
              message: 'نسخه تغییر کرده است',
            }),
            { status: 409, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(JSON.stringify({ ok: true, updatedAt: '2026-12-24T12:00:00.000Z' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      // GET remote account state with a concurrent edit on a DIFFERENT domain (socialProfile)
      if (String(url).includes(`/api/state/account/${scopeKey}`)) {
        return new Response(
          JSON.stringify({
            found: true,
            state: {
              updatedAt: '2026-12-24T11:00:00.000Z',
              socialProfile: { bio: 'updated from device B' },
              activity: { description: 'old server activity' },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(null, { status: 404 });
    };

    // Device A edits ONLY `activity` domain
    writeScopedStorage(STORAGE_KEYS.ACTIVITY_RECORD, { description: 'edited on device A' }, scopeKey);
    flushAllPendingDatabaseSyncs();
    await settle();

    // Retry timer scheduled after 409 -> execute it
    env.runTimers();
    await settle();

    assert.equal(patchCalls.length, 2, 'Should retry PATCH after 409');
    assert.equal(patchCalls[1].expectedUpdatedAt, '2026-12-24T11:00:00.000Z');
    assert.deepEqual(patchCalls[1].activity, { description: 'edited on device A' });
    assert.equal(patchCalls[1].socialProfile, undefined, 'Must NOT overwrite other server domain');

    // Other device's domain change must be preserved locally
    const hydratedSocial = readScopedStorage<{ bio?: string } | null>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      null,
      scopeKey
    );
    assert.deepEqual(hydratedSocial, { bio: 'updated from device B' });
    assert.equal(env.values.has(`eshragh_pending_v2:${scopeKey}`), false);
  } finally {
    env.cleanup();
  }
});

test('account sync recovers and flushes queued pending patches after page reload', async () => {
  const persistedStorage = new Map<string, string>();
  const scopeKey = 'phone_09120000003';
  persistedStorage.set(
    `eshragh_pending_v2:${scopeKey}`,
    JSON.stringify({
      patch: {
        activity: { description: 'saved before reload' },
        expectedUpdatedAt: '2026-12-24T09:00:00.000Z',
      },
      clear: [],
    })
  );

  const env = createMockBrowserEnv(persistedStorage);
  try {
    const {
      initDatabaseStateSync,
      resetDatabaseStateSyncForTests,
    } = await import('./state-sync.service');
    resetDatabaseStateSyncForTests();

    let recoveredBody: Record<string, unknown> | null = null;
    globalThis.fetch = async (_url, init) => {
      recoveredBody = JSON.parse(String(init?.body || '{}'));
      return new Response(JSON.stringify({ ok: true, updatedAt: '2026-12-24T09:05:00.000Z' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    };

    // Simulate reload: initDatabaseStateSync loads persisted queue from localStorage and flushes
    initDatabaseStateSync();
    await settle();

    assert.ok(recoveredBody, 'Recovered patch should be sent after reload');
    assert.deepEqual((recoveredBody as Record<string, unknown>).activity, {
      description: 'saved before reload',
    });
    assert.equal(persistedStorage.has(`eshragh_pending_v2:${scopeKey}`), false);
  } finally {
    env.cleanup();
  }
});
