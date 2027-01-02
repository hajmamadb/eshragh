import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const webRoot = path.resolve(import.meta.dirname, '..');

test('Auth page supports password, OTP, Bale approval polling, forgot password, and registration', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/auth/page.tsx'), 'utf8');
  assert.match(src, /bale_otp/);
  assert.match(src, /forgot/);
  assert.match(src, /pollBaleApproval/);
  assert.match(src, /passwordReset/);
  assert.match(src, /getSafeReturnTo/);
  assert.doesNotMatch(src, /فاز ۱ \(نسخه مستقل/);
});

test('Legacy /login route redirects to /auth', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/login/page.tsx'), 'utf8');
  assert.match(src, /redirect\('\/auth'\)/);
});

test('API client exposes full auth, Bale approval, Shahkar nationality, and notification center parity', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/lib/api/client.ts'), 'utf8');
  assert.match(src, /pollBaleApproval/);
  assert.match(src, /refreshSession/);
  assert.match(src, /passwordChange/);
  assert.match(src, /passwordReset/);
  assert.match(src, /nationality: 'iranian' \| 'foreign'/);
  assert.match(src, /getUnreadCount/);
  assert.match(src, /communicationsAdmin/);
  assert.match(src, /bale\/approval-status/);
});

test('Security setup supports Iranian and Foreign Shahkar verification', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/(portal)/security-setup/page.tsx'), 'utf8');
  assert.match(src, /foreign/);
  assert.match(src, /کد یکتای اتباع/);
  assert.match(src, /passwordChange/);
});

test('Notifications hub consumes unread-count and paginated gateway API', () => {
  const src = fs.readFileSync(path.join(webRoot, 'src/app/(portal)/notifications/page.tsx'), 'utf8');
  assert.match(src, /getUnreadCount/);
  assert.match(src, /hasMore/);
  assert.match(src, /بارگذاری اطلاعیه‌های بیشتر/);
});
