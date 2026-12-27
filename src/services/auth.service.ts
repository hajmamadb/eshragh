import {
  getAccountScopeKey,
  readStorage,
  readScopedStorage,
  removeScopedStorage,
  removeStorage,
  STORAGE_KEYS,
  writeScopedStorage,
  writeStorage,
} from '../lib/storage';
import {
  getDiagnosticRequestHeaders,
  reportDiagnosticEvent,
} from '../lib/diagnostics';
import {
  FOREIGN_UNIQUE_CODE_LENGTH,
  normalizePhone,
  sanitizeDigitsOnly,
} from '../lib/validation';
import {
  AuthSession,
  ExternalAuthProvider,
  Nationality,
  UserLifecycleStatus,
  UserProfile,
} from '../types/user';

export interface ShahkarVerificationResponse {
  matched: boolean;
  mode?: 'live' | 'sandbox';
  trackingId?: string;
  verifiedAt?: string;
  code?: string;
  message: string;
}

interface StoredUserEntry {
  profile: UserProfile;
  passwordMock?: string;
}

const LEGACY_DEFAULT_PASSWORD = 'eshragh1404';
const PASSWORD_HASH_ITERATIONS = 210_000;

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function hexToArrayBuffer(value: string): ArrayBuffer | null {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) return null;
  const buffer = new ArrayBuffer(value.length / 2);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(value.slice(index * 2, index * 2 + 2), 16);
  }
  return buffer;
}

async function derivePasswordHash(password: string, salt: ArrayBuffer, iterations: number): Promise<ArrayBuffer> {
  const encoded = new TextEncoder().encode(password);
  const passwordBuffer = new ArrayBuffer(encoded.length);
  new Uint8Array(passwordBuffer).set(encoded);
  const key = await crypto.subtle.importKey('raw', passwordBuffer, 'PBKDF2', false, [
    'deriveBits',
  ]);
  return crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    key,
    256
  );
}

async function hashPassword(password: string): Promise<string> {
  const salt = new ArrayBuffer(16);
  crypto.getRandomValues(new Uint8Array(salt));
  const hash = await derivePasswordHash(password, salt, PASSWORD_HASH_ITERATIONS);
  return `pbkdf2-sha256$${PASSWORD_HASH_ITERATIONS}$${bytesToHex(
    new Uint8Array(salt)
  )}$${bytesToHex(new Uint8Array(hash))}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [algorithm, iterationsValue, saltHex, expectedHash] = stored.split('$');
  if (algorithm !== 'pbkdf2-sha256') return stored === password;

  const iterations = Number(iterationsValue);
  const salt = hexToArrayBuffer(saltHex || '');
  const expected = hexToArrayBuffer(expectedHash || '');
  if (
    !Number.isInteger(iterations) ||
    iterations < 100_000 ||
    iterations > 1_000_000 ||
    !salt ||
    salt.byteLength !== 16 ||
    !expected ||
    expected.byteLength !== 32
  ) {
    return false;
  }

  const actual = new Uint8Array(
    await derivePasswordHash(password, salt, iterations)
  );
  const expectedBytes = new Uint8Array(expected);
  let mismatch = 0;
  for (let index = 0; index < actual.length; index += 1) {
    mismatch |= actual[index] ^ expectedBytes[index];
  }
  return mismatch === 0;
}

function encodeBase64Url(value: ArrayBuffer): string {
  const bytes = new Uint8Array(value);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function decodeBase64Url(value: string): ArrayBuffer {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(base64 + '='.repeat((4 - (base64.length % 4)) % 4));
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return buffer;
}

function createWebAuthnChallenge(): ArrayBuffer {
  const buffer = new ArrayBuffer(32);
  crypto.getRandomValues(new Uint8Array(buffer));
  return buffer;
}

const DEFAULT_SESSION: AuthSession = {
  isAuthenticated: false,
  authMethod: 'password',
  user: null,
  lastLoginAt: null,
};

export function getAuthSession(): AuthSession {
  return readStorage<AuthSession>(STORAGE_KEYS.AUTH_SESSION, DEFAULT_SESSION);
}

export function saveAuthSession(session: AuthSession): void {
  writeStorage(STORAGE_KEYS.AUTH_SESSION, session);
}

export function clearAuthSession(): void {
  removeStorage(STORAGE_KEYS.AUTH_SESSION);
}

export type OtpChannelPreference = 'both' | 'sms' | 'bale';

export interface OtpRequestResponse {
  ok: boolean;
  delivery?: 'sent' | 'simulated';
  channels?: {
    sms: 'sent' | 'simulated' | 'failed' | 'skipped';
    bale: 'sent' | 'failed' | 'not_linked' | 'skipped';
  };
  botUrl?: string | null;
  baleApprovalToken?: string;
  message?: string;
  retryAfterSeconds?: number;
}

export type BaleApprovalStatus = 'pending' | 'approved' | 'expired';
export type BaleApprovalStatusResult =
  | { ok: true; status: BaleApprovalStatus }
  | { ok: false; errorName: string; httpStatus?: number };

async function postOtpRequest(
  path: string,
  payload: {
    phone: string;
    channel?: OtpChannelPreference;
    code?: string;
  },
  operation: 'send' | 'verify'
): Promise<OtpRequestResponse> {
  const traceId = getDiagnosticRequestHeaders()['X-Diagnostic-Id'];
  const startedEvent =
    operation === 'send' ? 'auth.otp.send.started' : 'auth.otp.verify.started';
  const succeededEvent =
    operation === 'send' ? 'auth.otp.send.succeeded' : 'auth.otp.verify.succeeded';
  const failedEvent =
    operation === 'send' ? 'auth.otp.send.failed' : 'auth.otp.verify.failed';
  reportDiagnosticEvent(startedEvent, {
    traceId,
    otpChannel: operation === 'send' ? payload.channel : undefined,
  });
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getDiagnosticRequestHeaders(),
      },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as OtpRequestResponse & {
      profile?: UserProfile | null;
    };
    if (!response.ok || !data.ok) {
      reportDiagnosticEvent(failedEvent, {
        traceId,
        httpStatus: response.status,
        errorName: 'OtpRequestError',
      });
      return {
        ok: false,
        message: data.message || 'درخواست کد تأیید انجام نشد.',
        botUrl: data.botUrl ?? null,
        retryAfterSeconds:
          typeof data.retryAfterSeconds === 'number'
            ? data.retryAfterSeconds
            : undefined,
      };
    }
    if (operation === 'verify' && data.profile && typeof data.profile === 'object') {
      cacheVerifiedServerProfile(data.profile);
    }
    reportDiagnosticEvent(succeededEvent, {
      traceId,
      httpStatus: response.status,
    });
    return data;
  } catch (error) {
    reportDiagnosticEvent(failedEvent, {
      traceId,
      errorName: error instanceof Error ? error.name : 'NetworkError',
    });
    return { ok: false, message: 'ارتباط با سرور برای کد تأیید برقرار نشد.' };
  }
}

export function requestOtp(
  phone: string,
  channel: OtpChannelPreference = 'both'
): Promise<OtpRequestResponse> {
  return postOtpRequest(
    '/api/auth/send-otp',
    { phone: normalizePhone(phone), channel },
    'send'
  );
}

export async function requestBaleApprovalStatus(
  token: string
): Promise<BaleApprovalStatusResult> {
  try {
    const response = await fetch('/api/auth/bale-approval/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getDiagnosticRequestHeaders(),
      },
      body: JSON.stringify({ token }),
      cache: 'no-store',
    });
    if (!response.ok) {
      return {
        ok: false,
        errorName: 'BaleApprovalRequestError',
        httpStatus: response.status,
      };
    }
    const data = (await response.json()) as {
      ok?: boolean;
      status?: BaleApprovalStatus;
      profile?: UserProfile | null;
    };
    if (
      !data.ok ||
      (data.status !== 'pending' &&
        data.status !== 'approved' &&
        data.status !== 'expired')
    ) {
      return { ok: false, errorName: 'InvalidBaleApprovalResponse' };
    }
    if (data.status === 'approved' && data.profile && typeof data.profile === 'object') {
      cacheVerifiedServerProfile(data.profile);
    }
    return { ok: true, status: data.status };
  } catch (error) {
    return {
      ok: false,
      errorName: error instanceof Error ? error.name : 'NetworkError',
    };
  }
}

export function verifyOtpCode(phone: string, code: string): Promise<OtpRequestResponse> {
  return postOtpRequest(
    '/api/auth/verify-otp',
    { phone: normalizePhone(phone), code },
    'verify'
  );
}

let cachedServerVerifiedProfile: UserProfile | null = null;

function cacheVerifiedServerProfile(profile: UserProfile | null | undefined): void {
  if (profile && typeof profile === 'object' && profile.phone) {
    cachedServerVerifiedProfile = profile;
  }
}

function consumeCachedServerProfile(phone: string): UserProfile | null {
  const target = normalizePhone(phone);
  if (
    cachedServerVerifiedProfile &&
    normalizePhone(cachedServerVerifiedProfile.phone || '') === target
  ) {
    const found = cachedServerVerifiedProfile;
    cachedServerVerifiedProfile = null;
    return found;
  }
  return null;
}

export async function fetchServerAuthSession(): Promise<{
  authenticated: boolean;
  phone?: string;
  profile?: UserProfile | null;
}> {
  try {
    const response = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!response.ok) return { authenticated: false };
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      authenticated?: boolean;
      phone?: string;
      profile?: UserProfile | null;
    };
    if (!data.ok || !data.authenticated || !data.phone) {
      return { authenticated: false };
    }
    return {
      authenticated: true,
      phone: data.phone,
      profile: data.profile ?? null,
    };
  } catch {
    return { authenticated: false };
  }
}

export async function verifyPasswordSession(
  phone: string,
  password: string,
  identifierValue = ''
): Promise<{ ok: boolean; message?: string; profile?: UserProfile | null }> {
  try {
    const response = await fetch('/api/auth/password-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...getDiagnosticRequestHeaders(),
      },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify({
        phone: normalizePhone(phone),
        identifierValue: sanitizeDigitsOnly(identifierValue, 32),
        password,
      }),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      message?: string;
      profile?: UserProfile | null;
    };
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        message: data.message || 'ورود امن با گذرواژه در سرور تأیید نشد.',
      };
    }
    if (data.profile) cacheVerifiedServerProfile(data.profile);
    return { ok: true, profile: data.profile ?? null };
  } catch {
    return {
      ok: false,
      message: 'ارتباط با سرور برای تأیید گذرواژه برقرار نشد.',
    };
  }
}

function getRegisteredUsers(): StoredUserEntry[] {
  return readStorage<StoredUserEntry[]>(STORAGE_KEYS.REGISTERED_USERS, []);
}


function upsertRegisteredUser(profile: UserProfile, passwordMock?: string): boolean {
  const targetScope = getAccountScopeKey(profile);
  const existingUsers = getRegisteredUsers();
  const idx = existingUsers.findIndex(
    (u) => getAccountScopeKey(u.profile) === targetScope
  );

  if (idx >= 0) {
    existingUsers[idx] = {
      profile,
      passwordMock: passwordMock ?? existingUsers[idx].passwordMock,
    };
  } else {
    existingUsers.push({ profile, passwordMock });
  }
  return writeStorage(STORAGE_KEYS.REGISTERED_USERS, existingUsers, {
    syncValue: [{ profile, passwordMock }],
  });
}

export function hasConfiguredPassword(profile: UserProfile): boolean {
  const user = getRegisteredUsers().find(
    (entry) => getAccountScopeKey(entry.profile) === getAccountScopeKey(profile)
  );
  return Boolean(
    user?.passwordMock &&
      user.passwordMock !== LEGACY_DEFAULT_PASSWORD &&
      user.passwordMock.trim()
  );
}

export async function setUserPassword(
  profile: UserProfile,
  password: string
): Promise<UserProfile> {
  if (password.length < 8 || password.length > 128) {
    throw new Error('رمز عبور باید بین ۸ تا ۱۲۸ نویسه باشد.');
  }
  const updatedProfile: UserProfile = {
    ...profile,
    passwordSet: true,
    updatedAt: new Date().toISOString(),
  };
  const passwordHash = await hashPassword(password);
  if (!upsertRegisteredUser(updatedProfile, passwordHash)) {
    throw new Error('ذخیره رمز عبور انجام نشد. فضای ذخیره‌سازی دستگاه را بررسی کنید.');
  }
  return updatedProfile;
}

export async function changeUserPassword(
  profile: UserProfile,
  currentPassword: string,
  newPassword: string
): Promise<UserProfile> {
  if (hasConfiguredPassword(profile)) {
    const storedUser = getRegisteredUsers().find(
      (entry) => getAccountScopeKey(entry.profile) === getAccountScopeKey(profile)
    );
    if (
      !storedUser?.passwordMock ||
      !(await verifyPassword(currentPassword, storedUser.passwordMock))
    ) {
      throw new Error('رمز عبور فعلی صحیح نیست.');
    }
  }
  return setUserPassword(profile, newPassword);
}

export function hasQuickLoginCredential(profile: UserProfile): boolean {
  const stored = readScopedStorage<{ credentialId?: string } | null>(
    STORAGE_KEYS.QUICK_LOGIN_CREDENTIAL,
    null,
    getAccountScopeKey(profile)
  );
  return Boolean(stored?.credentialId);
}

export async function isPlatformAuthenticatorAvailable(): Promise<boolean> {
  if (
    typeof window === 'undefined' ||
    !window.isSecureContext ||
    !navigator.credentials ||
    !window.PublicKeyCredential
  ) {
    return false;
  }

  const check =
    window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable;
  return typeof check === 'function'
    ? check.call(window.PublicKeyCredential)
    : true;
}

export function removeQuickLoginCredential(profile: UserProfile): void {
  removeScopedStorage(
    STORAGE_KEYS.QUICK_LOGIN_CREDENTIAL,
    getAccountScopeKey(profile)
  );
  if (hasQuickLoginCredential(profile)) {
    throw new Error('غیرفعال‌سازی ورود سریع در این دستگاه انجام نشد.');
  }
}

export async function registerQuickLoginCredential(profile: UserProfile): Promise<void> {
  reportDiagnosticEvent('auth.passkey.register.started');
  try {
    if (!hasConfiguredPassword(profile)) {
      throw new Error('برای فعال‌کردن ورود سریع، ابتدا رمز عبور حساب را تنظیم کنید.');
    }
    if (
      !window.isSecureContext ||
      !navigator.credentials ||
      !window.PublicKeyCredential
    ) {
      throw new Error('ورود سریع در این مرورگر یا اتصال امن پشتیبانی نمی‌شود.');
    }

    const userId = new TextEncoder().encode(profile.id);
    if (userId.length > 64) {
      throw new Error('شناسه کاربری برای ثبت ورود سریع معتبر نیست.');
    }

    let credential: Credential | null;
    try {
      credential = await navigator.credentials.create({
        publicKey: {
          challenge: createWebAuthnChallenge(),
          rp: { name: 'سامانه اشراق', id: window.location.hostname },
          user: {
            id: userId,
            name: profile.phone,
            displayName: `${profile.firstName} ${profile.lastName}`.trim(),
          },
          pubKeyCredParams: [
            { type: 'public-key', alg: -7 },
            { type: 'public-key', alg: -257 },
          ],
          authenticatorSelection: {
            authenticatorAttachment: 'platform',
            residentKey: 'required',
            userVerification: 'required',
          },
          timeout: 120_000,
          attestation: 'none',
        },
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        const translated = new Error(
          'تأیید دستگاه انجام نشد یا مهلت آن پایان یافت. قفل صفحه/اثر انگشت را فعال کنید و دوباره تلاش کنید.'
        );
        translated.name = error.name;
        throw translated;
      }
      if (error instanceof DOMException && error.name === 'NotSupportedError') {
        const translated = new Error('این دستگاه از Passkey بیومتریک پشتیبانی نمی‌کند.');
        translated.name = error.name;
        throw translated;
      }
      throw error;
    }

    if (!(credential instanceof PublicKeyCredential)) {
      throw new Error('ثبت ورود سریع در دستگاه انجام نشد.');
    }

    const saved = writeScopedStorage(
      STORAGE_KEYS.QUICK_LOGIN_CREDENTIAL,
      { credentialId: credential.id },
      getAccountScopeKey(profile)
    );
    if (!saved) {
      throw new Error('ذخیره تنظیم ورود سریع در این دستگاه انجام نشد.');
    }
    reportDiagnosticEvent('auth.passkey.register.succeeded');
  } catch (error) {
    reportDiagnosticEvent('auth.passkey.register.failed', {
      errorName: error instanceof Error ? error.name : 'PasskeyRegistrationError',
    });
    throw error;
  }
}

export function findQuickLoginProfile(
  nationality: Nationality,
  phone: string,
  identifier: string
): UserProfile | undefined {
  const entry =
    nationality === 'foreign'
      ? findUserByIdentifier(identifier)
      : findUserByPhone(phone);
  return entry && hasConfiguredPassword(entry.profile) &&
    hasQuickLoginCredential(entry.profile)
    ? entry.profile
    : undefined;
}

export async function loginWithQuickPasskeyMock(
  profile: UserProfile,
  rememberMe: boolean
): Promise<AuthSession> {
  reportDiagnosticEvent('auth.passkey.login.started');
  try {
    if (!navigator.credentials || !window.PublicKeyCredential) {
      throw new Error('ورود سریع در این مرورگر پشتیبانی نمی‌شود.');
    }
    const stored = readScopedStorage<{ credentialId?: string } | null>(
      STORAGE_KEYS.QUICK_LOGIN_CREDENTIAL,
      null,
      getAccountScopeKey(profile)
    );
    if (!stored?.credentialId) {
      throw new Error('برای این حساب ورود سریعی در این دستگاه ثبت نشده است.');
    }

    let credential: Credential | null;
    try {
      credential = await navigator.credentials.get({
        publicKey: {
          challenge: createWebAuthnChallenge(),
          rpId: window.location.hostname,
          allowCredentials: [
            {
              type: 'public-key',
              id: decodeBase64Url(stored.credentialId),
            },
          ],
          userVerification: 'required',
          timeout: 120_000,
        },
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'NotAllowedError') {
        const translated = new Error(
          'تأیید بیومتریک انجام نشد یا مهلت آن پایان یافت. دوباره تلاش کنید و درخواست گوشی را تأیید کنید.'
        );
        translated.name = error.name;
        throw translated;
      }
      throw error;
    }

    if (
      !(credential instanceof PublicKeyCredential) ||
      credential.id !== stored.credentialId
    ) {
      throw new Error('تأیید ورود سریع انجام نشد.');
    }

    const user: UserProfile = {
      ...profile,
      rememberMe,
      updatedAt: new Date().toISOString(),
    };
    upsertRegisteredUser(user);
    const session: AuthSession = {
      isAuthenticated: true,
      authMethod: 'passkey',
      user,
      lastLoginAt: new Date().toISOString(),
    };
    saveAuthSession(session);
    reportDiagnosticEvent('auth.passkey.login.succeeded', {
      authMethod: 'passkey',
    });
    return session;
  } catch (error) {
    reportDiagnosticEvent('auth.passkey.login.failed', {
      errorName: error instanceof Error ? error.name : 'PasskeyLoginError',
    });
    throw error;
  }
}

export function setRegisteredUserProfile(profile: UserProfile): void {
  upsertRegisteredUser(profile);
}

export function findUserByPhone(phone: string): StoredUserEntry | undefined {
  const normalized = normalizePhone(phone);
  return getRegisteredUsers().find((u) => normalizePhone(u.profile.phone) === normalized);
}

export function findUserByIdentifier(identifier: string): StoredUserEntry | undefined {
  const normalized = sanitizeDigitsOnly(identifier, FOREIGN_UNIQUE_CODE_LENGTH);
  return getRegisteredUsers().find(
    (u) =>
      sanitizeDigitsOnly(u.profile.identifierValue, FOREIGN_UNIQUE_CODE_LENGTH) ===
      normalized
  );
}

export async function verifyShahkarBackend(payload: {
  nationality: Nationality;
  identifier: string;
  phone: string;
}): Promise<ShahkarVerificationResponse> {
  try {
    const response = await fetch('/api/auth/verify-shahkar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    const data = (await response.json().catch(() => ({}))) as ShahkarVerificationResponse;
    if (!response.ok || !data.matched) {
      return {
        matched: false,
        mode: data.mode,
        code: data.code || 'SHAHKAR_FAILED',
        message:
          data.message ||
          'تطبیق شماره همراه و شناسه هویتی در سامانه شاهکار تأیید نشد.',
      };
    }

    return data;
  } catch {
    return {
      matched: false,
      code: 'NETWORK_ERROR',
      message: 'ارتباط با سرور برای استعلام سامانه شاهکار برقرار نشد.',
    };
  }
}

export function registerMockUser(
  draft: Omit<UserProfile, 'id' | 'status' | 'createdAt' | 'updatedAt'>
): AuthSession {
  const now = new Date().toISOString();
  const normalizedPhone = normalizePhone(draft.phone);
  const candidateScope = getAccountScopeKey({
    phone: normalizedPhone,
    nationality: draft.nationality,
    identifierType: draft.identifierType,
    identifierValue: draft.identifierValue,
  });
  const existingUsers = getRegisteredUsers();
  const existingIdx = existingUsers.findIndex(
    (u) => getAccountScopeKey(u.profile) === candidateScope
  );

  const profile: UserProfile = {
    ...draft,
    phone: normalizedPhone,
    id: existingIdx >= 0 ? existingUsers[existingIdx].profile.id : `usr_${candidateScope}`,
    status: existingIdx >= 0 ? existingUsers[existingIdx].profile.status : 'initial_info',
    createdAt: existingIdx >= 0 ? existingUsers[existingIdx].profile.createdAt : now,
    updatedAt: now,
  };

  upsertRegisteredUser(profile);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'registration',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return session;
}

export async function loginWithPasswordMock(
  phone: string,
  password: string,
  rememberMe: boolean,
  serverProfile?: UserProfile | null
): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const normalizedPhone = normalizePhone(phone);
  if (!password.trim()) {
    return { ok: false, error: 'لطفاً یک رمز عبور وارد کنید.' };
  }

  const found = findUserByPhone(normalizedPhone);
  const effectiveProfile = serverProfile || found?.profile || null;
  if (!effectiveProfile) {
    return {
      ok: false,
      error: 'حسابی با این شماره یافت نشد. با رمز یک‌بارمصرف وارد شوید یا حساب جدید بسازید.',
    };
  }
  if (!serverProfile) {
    if (found && !hasConfiguredPassword(found.profile)) {
      return {
        ok: false,
        error: 'برای این حساب هنوز رمز عبور تنظیم نشده است؛ با رمز یک‌بارمصرف وارد شوید.',
      };
    }
    if (
      found &&
      (!found.passwordMock || !(await verifyPassword(password, found.passwordMock)))
    ) {
      return { ok: false, error: 'رمز عبور واردشده صحیح نیست.' };
    }
  }
  const now = new Date().toISOString();

  const profile: UserProfile = {
    ...effectiveProfile,
    phone: normalizedPhone,
    passwordSet: true,
    rememberMe,
    updatedAt: now,
  };

  const passwordHash = found?.passwordMock || (await hashPassword(password));
  upsertRegisteredUser(profile, passwordHash);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'password',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return { ok: true, session };
}

export async function loginWithForeignUniqueCodeMock(
  uniqueCode: string,
  password: string,
  rememberMe: boolean
): Promise<{ ok: true; session: AuthSession } | { ok: false; error: string }> {
  const normalizedCode = sanitizeDigitsOnly(uniqueCode, FOREIGN_UNIQUE_CODE_LENGTH);
  if (!password.trim()) {
    return { ok: false, error: 'لطفاً یک رمز عبور وارد کنید.' };
  }

  const found = findUserByIdentifier(normalizedCode);
  if (!found) {
    return {
      ok: false,
      error: 'حسابی با این کد یکتا یافت نشد. با حساب تأییدشده وارد شوید یا ثبت‌نام کنید.',
    };
  }
  if (found && !hasConfiguredPassword(found.profile)) {
    return {
      ok: false,
      error: 'برای این حساب هنوز رمز عبور تنظیم نشده است؛ با رمز یک‌بارمصرف وارد شوید.',
    };
  }
  if (
    found &&
    (!found.passwordMock || !(await verifyPassword(password, found.passwordMock)))
  ) {
    return { ok: false, error: 'رمز عبور واردشده صحیح نیست.' };
  }
  const now = new Date().toISOString();
  const scopeKey = `foreign_${normalizedCode}`;

  const profile: UserProfile = found
    ? { ...found.profile, rememberMe, updatedAt: now }
    : {
        id: `usr_${scopeKey}`,
        phone: normalizedCode,
        nationality: 'foreign',
        identifierType: 'unique_foreign_code',
        identifierValue: normalizedCode,
        firstName: 'کاربر',
        lastName: normalizedCode.slice(-4),
        province: '',
        seminaryStatus: 'non_seminary',
        acceptedTerms: true,
        isPhoneVerifiedMock: true,
        rememberMe,
        status: 'initial_info',
        createdAt: now,
        updatedAt: now,
      };

  const passwordHash = found?.passwordMock || (await hashPassword(password));
  upsertRegisteredUser(profile, passwordHash);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'foreign_unique_code',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return { ok: true, session };
}

export function loginWithOtpMock(
  phone: string,
  rememberMe = true,
  serverProfile?: UserProfile | null
): AuthSession {
  const normalizedPhone = normalizePhone(phone);
  const found = findUserByPhone(normalizedPhone);
  const resolvedServerProfile = serverProfile || consumeCachedServerProfile(normalizedPhone);
  const baseProfile = resolvedServerProfile || found?.profile || null;
  const now = new Date().toISOString();
  const scopeKey = getAccountScopeKey({
    phone: normalizedPhone,
    nationality: baseProfile?.nationality || 'iranian',
    identifierType: baseProfile?.identifierType || 'national_code',
    identifierValue: baseProfile?.identifierValue || '',
  });

  const profile: UserProfile = baseProfile
    ? {
        ...baseProfile,
        phone: normalizedPhone,
        isPhoneVerifiedMock: true,
        rememberMe,
        updatedAt: now,
      }
    : {
        id: `usr_${scopeKey}`,
        phone: normalizedPhone,
        nationality: 'iranian',
        identifierType: 'national_code',
        identifierValue: '',
        firstName: 'کاربر',
        lastName: normalizedPhone.slice(-4),
        province: '',
        seminaryStatus: 'non_seminary',
        acceptedTerms: true,
        isPhoneVerifiedMock: true,
        rememberMe,
        status: 'initial_info',
        createdAt: now,
        updatedAt: now,
      };

  upsertRegisteredUser(profile);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'otp',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return session;
}

export function loginWithExternalGatewayMock(
  provider: ExternalAuthProvider,
  nationalCode: string,
  phone: string,
  shahkarMeta?: { trackingId?: string; mode?: 'live' | 'sandbox' }
): AuthSession {
  const normalizedPhone = normalizePhone(phone);
  const normalizedId = sanitizeDigitsOnly(nationalCode, 10);
  const found = findUserByPhone(normalizedPhone);
  const now = new Date().toISOString();
  const scopeKey = getAccountScopeKey({
    phone: normalizedPhone,
    nationality: 'iranian',
    identifierType: 'national_code',
    identifierValue: normalizedId,
  });

  const defaultsByProvider: Record<
    ExternalAuthProvider,
    { firstName: string; lastName: string; seminaryStatus: 'seminary' | 'non_seminary'; province: string }
  > = {
    howzeh_sso: {
      firstName: 'طلبه کنشگر',
      lastName: normalizedPhone.slice(-4),
      seminaryStatus: 'seminary',
      province: 'قم',
    },
    gov_sso: {
      firstName: 'کاربر تأییدشده',
      lastName: normalizedPhone.slice(-4),
      seminaryStatus: 'non_seminary',
      province: '',
    },
    eitaa_sso: {
      firstName: 'کاربر ایتا',
      lastName: normalizedPhone.slice(-4),
      seminaryStatus: 'non_seminary',
      province: '',
    },
  };

  const defaults = defaultsByProvider[provider];
  const profile: UserProfile = found
    ? {
        ...found.profile,
        identifierValue: normalizedId,
        passwordSet: true,
        shahkarVerified: true,
        shahkarTrackingId: shahkarMeta?.trackingId,
        shahkarMode: shahkarMeta?.mode,
        updatedAt: now,
      }
    : {
        id: `usr_${scopeKey}`,
        phone: normalizedPhone,
        nationality: 'iranian',
        identifierType: 'national_code',
        identifierValue: normalizedId,
        passwordSet: true,
        firstName: defaults.firstName,
        lastName: defaults.lastName,
        province: defaults.province,
        seminaryStatus: defaults.seminaryStatus,
        acceptedTerms: true,
        isPhoneVerifiedMock: true,
        shahkarVerified: true,
        shahkarTrackingId: shahkarMeta?.trackingId,
        shahkarMode: shahkarMeta?.mode,
        rememberMe: true,
        status: 'initial_info',
        createdAt: now,
        updatedAt: now,
      };

  upsertRegisteredUser(profile);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: provider,
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return session;
}

export function updateUserLifecycleStatus(status: UserLifecycleStatus): AuthSession {
  const session = getAuthSession();
  if (!session.user) return session;
  const updatedUser: UserProfile = {
    ...session.user,
    status,
    updatedAt: new Date().toISOString(),
  };
  upsertRegisteredUser(updatedUser);
  const updated: AuthSession = {
    ...session,
    user: updatedUser,
  };
  saveAuthSession(updated);
  return updated;
}
