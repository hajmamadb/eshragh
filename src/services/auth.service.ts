import {
  getAccountScopeKey,
  readStorage,
  removeStorage,
  STORAGE_KEYS,
  writeStorage,
} from '../lib/storage';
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
  passwordMock: string;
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
  message?: string;
}

async function postOtpRequest(path: string, payload: Record<string, string>): Promise<OtpRequestResponse> {
  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as OtpRequestResponse;
    if (!response.ok || !data.ok) {
      return {
        ok: false,
        message: data.message || 'درخواست کد تأیید انجام نشد.',
        botUrl: data.botUrl ?? null,
      };
    }
    return data;
  } catch {
    return { ok: false, message: 'ارتباط با سرور برای کد تأیید برقرار نشد.' };
  }
}

export function requestOtp(
  phone: string,
  channel: OtpChannelPreference = 'both'
): Promise<OtpRequestResponse> {
  return postOtpRequest('/api/auth/send-otp', {
    phone: normalizePhone(phone),
    channel,
  });
}

export function verifyOtpCode(phone: string, code: string): Promise<OtpRequestResponse> {
  return postOtpRequest('/api/auth/verify-otp', { phone: normalizePhone(phone), code });
}

function getRegisteredUsers(): StoredUserEntry[] {
  return readStorage<StoredUserEntry[]>(STORAGE_KEYS.REGISTERED_USERS, []);
}

function saveRegisteredUsers(users: StoredUserEntry[]): void {
  writeStorage(STORAGE_KEYS.REGISTERED_USERS, users);
}

function upsertRegisteredUser(profile: UserProfile, passwordMock?: string): void {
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
    existingUsers.push({
      profile,
      passwordMock: passwordMock ?? 'eshragh1404',
    });
  }
  saveRegisteredUsers(existingUsers);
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
  draft: Omit<UserProfile, 'id' | 'status' | 'createdAt' | 'updatedAt'>,
  passwordMock = 'eshragh1404'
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

  upsertRegisteredUser(profile, passwordMock);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'registration',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return session;
}

export function loginWithPasswordMock(
  phone: string,
  password: string,
  rememberMe: boolean
): { ok: true; session: AuthSession } | { ok: false; error: string } {
  const normalizedPhone = normalizePhone(phone);
  if (!password.trim()) {
    return { ok: false, error: 'لطفاً یک رمز عبور وارد کنید.' };
  }

  const found = findUserByPhone(normalizedPhone);
  const now = new Date().toISOString();
  const scopeKey = getAccountScopeKey({
    phone: normalizedPhone,
    nationality: 'iranian',
    identifierType: 'national_code',
    identifierValue: '',
  });

  const profile: UserProfile = found
    ? {
        ...found.profile,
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
        nonSeminaryEducation: '',
        acceptedTerms: true,
        isPhoneVerifiedMock: true,
        rememberMe,
        status: 'initial_info',
        createdAt: now,
        updatedAt: now,
      };

  upsertRegisteredUser(profile, password);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'password',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return { ok: true, session };
}

export function loginWithForeignUniqueCodeMock(
  uniqueCode: string,
  password: string,
  rememberMe: boolean
): { ok: true; session: AuthSession } | { ok: false; error: string } {
  const normalizedCode = sanitizeDigitsOnly(uniqueCode, FOREIGN_UNIQUE_CODE_LENGTH);
  if (!password.trim()) {
    return { ok: false, error: 'لطفاً یک رمز عبور وارد کنید.' };
  }

  const found = findUserByIdentifier(normalizedCode);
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

  upsertRegisteredUser(profile, password);

  const session: AuthSession = {
    isAuthenticated: true,
    authMethod: 'foreign_unique_code',
    user: profile,
    lastLoginAt: now,
  };
  saveAuthSession(session);
  return { ok: true, session };
}

export function loginWithOtpMock(phone: string, rememberMe = true): AuthSession {
  const normalizedPhone = normalizePhone(phone);
  const found = findUserByPhone(normalizedPhone);
  const now = new Date().toISOString();
  const scopeKey = getAccountScopeKey({
    phone: normalizedPhone,
    nationality: 'iranian',
    identifierType: 'national_code',
    identifierValue: '',
  });

  const profile: UserProfile = found
    ? { ...found.profile, isPhoneVerifiedMock: true, rememberMe, updatedAt: now }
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
