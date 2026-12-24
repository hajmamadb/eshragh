import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { applyMigrations, CORE_MIGRATIONS, type Migration } from './migrations';

test('versioned migrations apply idempotently and record unique ids', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE user_accounts_state (
      account_scope_key TEXT PRIMARY KEY,
      updated_at TEXT NOT NULL
    );
  `);

  const firstRun = applyMigrations(db, CORE_MIGRATIONS);
  assert.equal(firstRun.length, CORE_MIGRATIONS.length);

  const secondRun = applyMigrations(db, CORE_MIGRATIONS);
  assert.deepEqual(secondRun, []);

  const recorded = db
    .prepare('SELECT name FROM schema_migrations ORDER BY name ASC')
    .all() as Array<{ name: string }>;
  assert.deepEqual(
    recorded.map((r) => r.name),
    CORE_MIGRATIONS.map((m) => m.id)
  );
});

test('duplicate migration ids are rejected before any migration executes', () => {
  const db = new DatabaseSync(':memory:');
  const badList: Migration[] = [
    { id: 'dup_01', up: (conn) => conn.exec('CREATE TABLE should_not_exist (id INT)') },
    { id: 'dup_01', up: () => {} },
  ];

  assert.throws(() => applyMigrations(db, badList), /Duplicate migration/);
  const tbl = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='should_not_exist'")
    .get();
  assert.equal(tbl, undefined);
});

test('failed migration rolls back transaction and is NOT recorded in schema_migrations', () => {
  const db = new DatabaseSync(':memory:');
  const failingList: Migration[] = [
    {
      id: 'm_ok_1',
      up: (conn) => conn.exec('CREATE TABLE good_table (id INTEGER PRIMARY KEY)'),
    },
    {
      id: 'm_fail_2',
      up: (conn) => {
        conn.exec('CREATE TABLE partial_table (id INTEGER PRIMARY KEY)');
        throw new Error('simulated mid-migration failure');
      },
    },
  ];

  assert.throws(() => applyMigrations(db, failingList), /simulated mid-migration failure/);

  // First migration succeeded and was committed
  const goodTbl = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='good_table'")
    .get();
  assert.ok(goodTbl);

  // Second migration rolled back completely and was NOT recorded
  const partialTbl = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='partial_table'")
    .get();
  assert.equal(partialTbl, undefined);

  const recorded = db
    .prepare('SELECT name FROM schema_migrations')
    .all() as Array<{ name: string }>;
  assert.deepEqual(
    recorded.map((r) => r.name),
    ['m_ok_1']
  );
});

test('legacy database without account_revision receives default revision 1 via migration', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE user_accounts_state (
      account_scope_key TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    INSERT INTO user_accounts_state (account_scope_key, user_id, updated_at)
    VALUES ('phone_09120000099', 'usr_legacy', '2026-01-01T00:00:00.000Z');
  `);

  applyMigrations(db, CORE_MIGRATIONS);

  const row = db
    .prepare('SELECT account_revision FROM user_accounts_state WHERE account_scope_key = ?')
    .get('phone_09120000099') as { account_revision?: number } | undefined;
  assert.equal(row?.account_revision, 1);
});
