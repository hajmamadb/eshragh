import assert from 'node:assert/strict';
import {
  changeUserPassword,
  hasConfiguredPassword,
  loginWithOtpMock,
  loginWithPasswordMock,
  registerMockUser,
  setUserPassword,
} from '../src/services/auth.service';
import { parseAppLocation } from '../src/lib/routes';
import { STORAGE_KEYS, writeStorage } from '../src/lib/storage';

const storage = new Map<string, string>();
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  },
});

async function run() {
  const session = registerMockUser({
    phone: '09123456789',
    nationality: 'iranian',
    identifierType: 'national_code',
    identifierValue: '0012345678',
    firstName: 'کاربر',
    lastName: 'آزمایشی',
    province: 'تهران',
    seminaryStatus: 'non_seminary',
    acceptedTerms: true,
    isPhoneVerifiedMock: true,
    rememberMe: true,
  });

  assert.ok(session.user);
  assert.equal(hasConfiguredPassword(session.user), false);
  assert.equal(
    hasConfiguredPassword({ ...session.user, passwordSet: true }),
    false
  );
  assert.equal(
    (await loginWithPasswordMock(session.user.phone, 'temporary-password', true)).ok,
    false
  );

  const updatedProfile = await setUserPassword(session.user, 'secure-test-password');
  assert.equal(hasConfiguredPassword(updatedProfile), true);
  const storedUsers = JSON.parse(
    storage.get(STORAGE_KEYS.REGISTERED_USERS) || '[]'
  ) as Array<{ passwordMock?: string }>;
  assert.equal(storedUsers[0].passwordMock?.startsWith('pbkdf2-sha256$'), true);
  assert.equal(storedUsers[0].passwordMock?.includes('secure-test-password'), false);
  assert.equal(
    (await loginWithPasswordMock(updatedProfile.phone, 'incorrect-password', true)).ok,
    false
  );
  assert.equal(
    (await loginWithPasswordMock(updatedProfile.phone, 'secure-test-password', true)).ok,
    true
  );
  await assert.rejects(
    changeUserPassword(updatedProfile, 'incorrect-password', 'new-secure-password'),
    /رمز عبور فعلی/
  );
  await changeUserPassword(
    updatedProfile,
    'secure-test-password',
    'new-secure-password'
  );
  assert.equal(
    (await loginWithPasswordMock(updatedProfile.phone, 'secure-test-password', true)).ok,
    false
  );
  assert.equal(
    (await loginWithPasswordMock(updatedProfile.phone, 'new-secure-password', true)).ok,
    true
  );

  const legacyProfile = { ...updatedProfile, passwordSet: undefined };
  writeStorage(STORAGE_KEYS.REGISTERED_USERS, [
    { profile: legacyProfile, passwordMock: 'eshragh1404' },
  ]);
  assert.equal(hasConfiguredPassword(legacyProfile), false);
  const otpSession = loginWithOtpMock('09123456780');
  assert.equal(otpSession.authMethod, 'otp');
  assert.equal(otpSession.user && hasConfiguredPassword(otpSession.user), false);

  assert.equal(
    parseAppLocation({
      pathname: '/security-setup',
      search: '',
      hash: '',
    }).page,
    'security-setup'
  );

  console.log('Password setup flow verification passed.');
}

void run();
