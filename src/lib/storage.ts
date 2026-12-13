import { normalizePhone, sanitizeDigitsOnly } from './validation';
import type { AuthSession, UserProfile } from '../types/user';

export const STORAGE_KEYS = {
  AUTH_SESSION: 'eshragh_auth_session_v1',
  REGISTERED_USERS: 'eshragh_registered_users_v1',
  QUICK_LOGIN_CREDENTIAL: 'eshragh_quick_login_credential_v1',
  ACTIVITY_RECORD: 'eshragh_activity_record_v1',
  DIAGNOSIS_RESULT: 'eshragh_diagnosis_result_v1',
  ROLE_SELECTION: 'eshragh_role_selection_v1',
  CUSTOM_ROLE_BANK: 'eshragh_custom_role_bank_v1',
  CURRENT_PAGE: 'eshragh_current_page_v1',
  FOLLOW_UP_ANSWERS: 'eshragh_followup_answers_v1',
  ACTIVITY_CREATION_DRAFT: 'eshragh_activity_creation_draft_v1',
  SOCIAL_PROFILE: 'eshragh_social_profile_v1',
  EXPLORE_INTERACTIONS: 'eshragh_explore_interactions_v1',
  DIRECT_MESSAGES: 'eshragh_direct_messages_v1',
  ADMIN_REVIEWS: 'eshragh_admin_reviews_v1',
  GAMIFICATION_CACHE: 'eshragh_gamification_db_cache_v1',
} as const;

export interface StorageWriteOptions {
  skipRemoteSync?: boolean;
  syncValue?: unknown;
}

export interface StorageMutationEvent {
  scope: 'global' | 'scoped';
  baseKey: string;
  scopeKey?: string;
  value?: unknown;
  removed?: boolean;
}

type StorageSyncHook = (event: StorageMutationEvent) => void;

const storageSyncHooks = new Set<StorageSyncHook>();

export function registerStorageSyncHook(hook: StorageSyncHook): () => void {
  storageSyncHooks.add(hook);
  return () => {
    storageSyncHooks.delete(hook);
  };
}

function notifyStorageSyncHooks(event: StorageMutationEvent): void {
  for (const hook of storageSyncHooks) {
    try {
      hook(event);
    } catch {
      // Never let remote sync hook break local read/write flow
    }
  }
}

export function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeStorage<T>(
  key: string,
  value: T,
  options?: StorageWriteOptions
): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    if (!options?.skipRemoteSync) {
      notifyStorageSyncHooks({
        scope: 'global',
        baseKey: key,
        value: options?.syncValue ?? value,
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key: string, options?: StorageWriteOptions): void {
  try {
    window.localStorage.removeItem(key);
    if (!options?.skipRemoteSync) {
      notifyStorageSyncHooks({
        scope: 'global',
        baseKey: key,
        removed: true,
      });
    }
  } catch {
    // ignore storage errors
  }
}

export function getAccountScopeKey(
  user?: Pick<
    UserProfile,
    'phone' | 'nationality' | 'identifierType' | 'identifierValue'
  > | null
): string {
  if (!user) return 'guest';

  if (
    user.nationality === 'foreign' ||
    user.identifierType === 'unique_foreign_code'
  ) {
    const code = sanitizeDigitsOnly(user.identifierValue || '', 12);
    if (code) return `foreign_${code}`;
  }

  const normalizedPhone = normalizePhone(user.phone || '');
  if (normalizedPhone) {
    return `phone_${normalizedPhone.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  }

  const fallbackId = sanitizeDigitsOnly(user.identifierValue || '', 16);
  return fallbackId ? `id_${fallbackId}` : 'guest';
}

export function getActiveAccountScopeKey(): string {
  const session = readStorage<Partial<AuthSession> | null>(
    STORAGE_KEYS.AUTH_SESSION,
    null
  );
  if (!session?.isAuthenticated || !session.user) {
    return 'guest';
  }
  return getAccountScopeKey(session.user);
}

export function getScopedStorageKey(baseKey: string, scopeKey?: string): string {
  const resolvedScope = (scopeKey || getActiveAccountScopeKey()).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  return `${baseKey}__${resolvedScope}`;
}

export function readScopedStorage<T>(
  baseKey: string,
  fallback: T,
  scopeKey?: string
): T {
  return readStorage<T>(getScopedStorageKey(baseKey, scopeKey), fallback);
}

export function writeScopedStorage<T>(
  baseKey: string,
  value: T,
  scopeKey?: string,
  options?: StorageWriteOptions
): boolean {
  const resolvedScope = (scopeKey || getActiveAccountScopeKey()).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  const ok = writeStorage<T>(`${baseKey}__${resolvedScope}`, value, {
    skipRemoteSync: true,
  });
  if (!options?.skipRemoteSync) {
    notifyStorageSyncHooks({
      scope: 'scoped',
      baseKey,
      scopeKey: resolvedScope,
      value,
    });
  }
  return ok;
}

export function removeScopedStorage(
  baseKey: string,
  scopeKey?: string,
  options?: StorageWriteOptions
): void {
  const resolvedScope = (scopeKey || getActiveAccountScopeKey()).replace(
    /[^a-zA-Z0-9_-]/g,
    '_'
  );
  removeStorage(`${baseKey}__${resolvedScope}`, { skipRemoteSync: true });
  if (!options?.skipRemoteSync) {
    notifyStorageSyncHooks({
      scope: 'scoped',
      baseKey,
      scopeKey: resolvedScope,
      removed: true,
    });
  }
}
