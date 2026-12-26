import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import express from 'express';
import { createOperationalRouter, isValidCommitSha } from '../server/ops/router';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const VALID_SHA = '4dd75187d1b7c975f43e27a7d5102f67157a9320';

function runViteBuild(
  outDir: string,
  envOverrides: Record<string, string | undefined>
): { status: number | null; stdout: string; stderr: string } {
  const env: NodeJS.ProcessEnv = { ...process.env };
  delete env.GITHUB_SHA;
  delete env.BUILD_ID;
  for (const [k, v] of Object.entries(envOverrides)) {
    if (v === undefined) delete env[k];
    else env[k] = v;
  }
  const res = spawnSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    ['exec', 'vite', 'build', '--outDir', outDir, '--emptyOutDir'],
    {
      cwd: ROOT_DIR,
      env,
      encoding: 'utf8',
      shell: process.platform === 'win32',
    }
  );
  return {
    status: res.status,
    stdout: res.stdout || '',
    stderr: res.stderr || '',
  };
}

async function queryAppVersion(rootDir: string): Promise<{ status: number; body: Record<string, unknown> }> {
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  const app = express();
  app.use('/api', createOperationalRouter(rootDir));
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr !== 'string');
  try {
    const resp = await fetch(`http://127.0.0.1:${addr.port}/api/app-version`);
    const body = (await resp.json()) as Record<string, unknown>;
    return { status: resp.status, body };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
  }
}

test('isValidCommitSha accepts only 40-char hex commit SHAs and rejects timestamp/short fallbacks', () => {
  assert.equal(isValidCommitSha(VALID_SHA), true);
  assert.equal(isValidCommitSha('my43e8ep'), false);
  assert.equal(isValidCommitSha('development'), false);
  assert.equal(isValidCommitSha('4dd7518'), false);
  assert.equal(isValidCommitSha(''), false);
  assert.equal(isValidCommitSha(null), false);
});

test('production vite build FAILS when GITHUB_SHA is missing or non-SHA timestamp', () => {
  const tmpNoSha = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-nosha-'));
  const tmpBadSha = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-badsha-'));
  try {
    const missingRes = runViteBuild(tmpNoSha, {});
    assert.notEqual(missingRes.status, 0, 'Production build without GITHUB_SHA must fail');
    assert.match(
      `${missingRes.stdout}\n${missingRes.stderr}`,
      /40-character hex commit SHA/i
    );
    assert.equal(fs.existsSync(path.join(tmpNoSha, 'build-info.json')), false);

    const badRes = runViteBuild(tmpBadSha, { GITHUB_SHA: 'my43e8ep' });
    assert.notEqual(badRes.status, 0, 'Production build with timestamp buildId must fail');
    assert.equal(fs.existsSync(path.join(tmpBadSha, 'build-info.json')), false);
  } finally {
    fs.rmSync(tmpNoSha, { recursive: true, force: true });
    fs.rmSync(tmpBadSha, { recursive: true, force: true });
  }
});

test('production vite build with valid 40-char GITHUB_SHA writes exact build-info.json', () => {
  const tmpValid = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-validsha-'));
  try {
    const okRes = runViteBuild(tmpValid, { GITHUB_SHA: VALID_SHA });
    assert.equal(okRes.status, 0, `Expected build to succeed: ${okRes.stderr}`);
    const buildInfoPath = path.join(tmpValid, 'build-info.json');
    assert.equal(fs.existsSync(buildInfoPath), true);
    const info = JSON.parse(fs.readFileSync(buildInfoPath, 'utf8')) as {
      version?: string;
      buildId?: string;
    };
    assert.match(String(info.version), /^mb_\d{3}\.\d{2}\.\d+$/);
    assert.equal(info.buildId, VALID_SHA);
  } finally {
    fs.rmSync(tmpValid, { recursive: true, force: true });
  }
});

test('/api/app-version in production rejects timestamp buildId (my43e8ep) and accepts valid 40-char SHA', async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'eshragh-ops-'));
  const distDir = path.join(tmpRoot, 'dist');
  fs.mkdirSync(distDir, { recursive: true });
  try {
    // Timestamp fallback like my43e8ep MUST be rejected with 503
    fs.writeFileSync(
      path.join(distDir, 'build-info.json'),
      JSON.stringify({ version: 'mb_000.13.00', buildId: 'my43e8ep' })
    );
    const rejected = await queryAppVersion(tmpRoot);
    assert.equal(rejected.status, 503);
    assert.equal(rejected.body.ok, false);

    // Valid 40-char commit SHA MUST succeed with 200
    fs.writeFileSync(
      path.join(distDir, 'build-info.json'),
      JSON.stringify({ version: 'mb_000.13.00', buildId: VALID_SHA })
    );
    const accepted = await queryAppVersion(tmpRoot);
    assert.equal(accepted.status, 200);
    assert.equal(accepted.body.version, 'mb_000.13.00');
    assert.equal(accepted.body.buildId, VALID_SHA);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
