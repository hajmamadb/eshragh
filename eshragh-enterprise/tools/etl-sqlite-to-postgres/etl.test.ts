import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runEtlMigration } from './etl.ts';

test('runEtlMigration exports idempotent SQL with safe escaping and deterministic SHA-256 checksums', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-etl-test-'));
  const dataDir = path.join(tmpDir, 'data');
  const out1 = path.join(tmpDir, 'out1');
  const out2 = path.join(tmpDir, 'out2');
  fs.mkdirSync(dataDir, { recursive: true });

  try {
    const core = new DatabaseSync(path.join(dataDir, 'eshragh-core.sqlite'));
    core.exec(`
      CREATE TABLE users_registry (
        user_id TEXT PRIMARY KEY,
        phone TEXT,
        full_name TEXT,
        role TEXT,
        province TEXT,
        shahkar_verified INTEGER,
        profile_json TEXT,
        last_login_at TEXT,
        created_at TEXT,
        updated_at TEXT
      );
      CREATE TABLE system_announcements (
        id TEXT PRIMARY KEY,
        title TEXT,
        body TEXT,
        created_by TEXT,
        created_at TEXT
      );
    `);
    core
      .prepare(
        `INSERT INTO users_registry VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        'u-1',
        '09112713098',
        "محمد بختیاری O'Brien",
        'developer',
        'تهران',
        1,
        '{"bio":"تست"}',
        '2026-12-30T10:00:00.000Z',
        '2026-12-01T10:00:00.000Z',
        '2026-12-30T10:00:00.000Z'
      );
    core
      .prepare(`INSERT INTO system_announcements VALUES (?, ?, ?, ?, ?)`)
      .run('ann-1', "اعلان 'مهم'", 'متن فارسی تست', 'admin', '2026-12-30T10:00:00.000Z');
    core.close();

    const gami = new DatabaseSync(path.join(dataDir, 'gamification.sqlite'));
    gami.exec(`
      CREATE TABLE gamification_point_ledger (
        id TEXT PRIMARY KEY,
        sort_order INTEGER,
        payload TEXT,
        updated_at TEXT
      );
    `);
    gami
      .prepare(`INSERT INTO gamification_point_ledger VALUES (?, ?, ?, ?)`)
      .run(
        'led-1',
        1,
        JSON.stringify({ userId: 'u-1', amount: 20, eventType: 'FirstActivityRegistered', status: 'active' }),
        '2026-12-30T10:00:00.000Z'
      );
    gami.close();

    const run1 = runEtlMigration({ dataDir, outDir: out1, dryRun: false });
    const run2 = runEtlMigration({ dataDir, outDir: out2, dryRun: false });

    assert.equal(run1.tables.length, 3);
    assert.deepEqual(
      run1.tables.map((t) => ({ t: t.targetTable, n: t.rowCount, h: t.sha256 })),
      run2.tables.map((t) => ({ t: t.targetTable, n: t.rowCount, h: t.sha256 }))
    );

    const usersSql = fs.readFileSync(path.join(out1, 'eshragh_identity__users.sql'), 'utf8');
    assert.ok(usersSql.includes("O''Brien"), 'Single quotes must be escaped for PostgreSQL');
    assert.ok(usersSql.includes('ON CONFLICT (user_id) DO NOTHING;'));
    assert.ok(fs.existsSync(path.join(out1, 'manifest.json')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runEtlMigration performs strict read-only dry-run audit against legacy data directory without touching files', () => {
  const legacyDataDir = path.resolve(process.cwd(), 'data');
  const corePath = path.join(legacyDataDir, 'eshragh-core.sqlite');
  const gamiPath = path.join(legacyDataDir, 'gamification.sqlite');
  if (!fs.existsSync(corePath) || !fs.existsSync(gamiPath)) {
    return;
  }

  const coreBefore = fs.statSync(corePath);
  const gamiBefore = fs.statSync(gamiPath);

  const manifest = runEtlMigration({ dataDir: legacyDataDir, dryRun: true });
  assert.equal(manifest.dryRun, true);
  assert.ok(manifest.tables.length > 0, 'Expected at least one audited table from legacy SQLite');
  for (const t of manifest.tables) {
    assert.equal(t.sha256.length, 64, `Expected SHA-256 hex digest for ${t.sourceTable}`);
  }

  const coreAfter = fs.statSync(corePath);
  const gamiAfter = fs.statSync(gamiPath);
  assert.equal(coreAfter.mtimeMs, coreBefore.mtimeMs);
  assert.equal(coreAfter.size, coreBefore.size);
  assert.equal(gamiAfter.mtimeMs, gamiBefore.mtimeMs);
  assert.equal(gamiAfter.size, gamiBefore.size);
});
