import {
  getAccountScopeKey,
  readScopedStorage,
  readStorage,
  registerStorageSyncHook,
  STORAGE_KEYS,
  StorageMutationEvent,
  writeScopedStorage,
  writeStorage,
} from '../lib/storage';
import { ActivityRecord } from '../types/activity';
import {
  ActivityRenewalNotification,
  AdminReviewStore,
  SkillEvaluationCriteriaScores,
  SkillEvaluationGrade,
  SkillEvaluationRecord,
  SkillEvaluationStore,
} from '../types/admin';
import { AuthSession, UserProfile } from '../types/user';
import { HttpStatusError, sendJson } from '../lib/http';

type ScopedDomainField =
  | 'activity'
  | 'socialProfile'
  | 'directMessages'
  | 'exploreInteractions'
  | 'diagnosisResult'
  | 'roleSelection'
  | 'followUpAnswers'
  | 'activityDraft';

const SCOPED_KEY_TO_DOMAIN: Record<string, ScopedDomainField> = {
  [STORAGE_KEYS.ACTIVITY_RECORD]: 'activity',
  [STORAGE_KEYS.SOCIAL_PROFILE]: 'socialProfile',
  [STORAGE_KEYS.DIRECT_MESSAGES]: 'directMessages',
  [STORAGE_KEYS.EXPLORE_INTERACTIONS]: 'exploreInteractions',
  [STORAGE_KEYS.DIAGNOSIS_RESULT]: 'diagnosisResult',
  [STORAGE_KEYS.ROLE_SELECTION]: 'roleSelection',
  [STORAGE_KEYS.FOLLOW_UP_ANSWERS]: 'followUpAnswers',
  [STORAGE_KEYS.ACTIVITY_CREATION_DRAFT]: 'activityDraft',
};

interface PendingAccountPatch {
  patch: Record<string, unknown>;
  clearDomains: Set<string>;
}

const pendingAccountPatches = new Map<string, PendingAccountPatch>();
const accountRevisions = new Map<string, string>();
const accountNumericRevisions = new Map<string, number>();
const accountTimers = new Map<string, number>();

const sending = new Set<string>();
const queuePrefix = 'eshragh_pending_v2:';
const globalQueuePrefix = 'eshragh_global_pending_v1:';
let adminReviewsSending = false;
let customRoleBankSending = false;

function persistGlobalQueue(key: string, value: unknown): void {
  if (value === undefined) {
    try { window.localStorage.removeItem(globalQueuePrefix + key); } catch { /* storage unavailable */ }
    return;
  }
  if (!writeStorage(globalQueuePrefix + key, value, { skipRemoteSync: true })) {
    window.dispatchEvent(new CustomEvent('db-error', { detail: 'ذخیره صف محلی انجام نشد.' }));
  }
}

function persistPending(scope: string, entry: PendingAccountPatch) {
  if (!writeStorage(queuePrefix + scope, { patch: entry.patch, clear: [...entry.clearDomains] }, { skipRemoteSync: true })) {
    window.dispatchEvent(new CustomEvent('db-error', { detail: 'فضای ذخیره محلی کافی نیست.' }));
  }
}

let pendingAdminReviews: AdminReviewStore | null = null;
let adminReviewsTimer: number | null = null;

let pendingCustomRoleBank: unknown = undefined;
let customRoleBankTimer: number | null = null;

let syncInitialized = false;
let cachedSkillEvaluations: SkillEvaluationStore = {};

export type DatabaseSyncUiState = 'idle' | 'syncing' | 'synced' | 'error';

export interface DatabaseSyncStatusEventDetail {
  state: DatabaseSyncUiState;
  errorMessage?: string;
}

export function hasPendingDatabaseSync(): boolean {
  return pendingAccountPatches.size > 0 || pendingAdminReviews !== null ||
    pendingCustomRoleBank !== undefined || adminReviewsSending || customRoleBankSending;
}

function notifySyncStatus(
  explicitState?: DatabaseSyncUiState,
  errorMessage?: string
): void {
  const pending = hasPendingDatabaseSync();
  window.dispatchEvent(new CustomEvent('eshragh:sync-status', { detail: pending }));
  const state: DatabaseSyncUiState =
    explicitState ?? (pending ? 'syncing' : 'synced');
  window.dispatchEvent(
    new CustomEvent<DatabaseSyncStatusEventDetail>('eshragh:sync-state', {
      detail: { state, errorMessage },
    })
  );
}

export function retryPendingDatabaseSync(): void {
  if (typeof window === 'undefined') return;
  for (const scopeKey of Array.from(pendingAccountPatches.keys())) {
    flushAccountScope(scopeKey, false);
  }
  if (pendingAdminReviews !== null && !adminReviewsSending) {
    flushAdminReviews();
  }
  if (pendingCustomRoleBank !== undefined && !customRoleBankSending) {
    flushCustomRoleBank();
  }
  notifySyncStatus(hasPendingDatabaseSync() ? 'syncing' : 'synced');
}

export function getCachedSkillEvaluations(): SkillEvaluationStore {
  return cachedSkillEvaluations;
}

function getOrCreatePendingAccount(scopeKey: string): PendingAccountPatch {
  let entry = pendingAccountPatches.get(scopeKey);
  if (!entry) {
    entry = { patch: {}, clearDomains: new Set<string>() };
    pendingAccountPatches.set(scopeKey, entry);
  }
  return entry;
}

function flushAccountScope(scopeKey: string, keepalive = false): void {
  const timer = accountTimers.get(scopeKey);
  if (timer !== undefined) {
    window.clearTimeout(timer);
    accountTimers.delete(scopeKey);
  }
  const entry = pendingAccountPatches.get(scopeKey);
  if (!entry || sending.has(scopeKey)) return;
  const payload: Record<string, unknown> = { ...entry.patch };
  if (entry.clearDomains.size > 0) {
    payload.clearDomains = Array.from(entry.clearDomains);
  }
  if (Object.keys(payload).length === 0) return;
  sending.add(scopeKey);

  void sendJson(`/api/state/account/${encodeURIComponent(scopeKey)}`, 'PATCH', payload, keepalive)
    .then(async response => {
    const result = await response.json() as { updatedAt?: string; accountRevision?: number };
    if (result.updatedAt) accountRevisions.set(scopeKey, result.updatedAt);
    if (typeof result.accountRevision === 'number' && Number.isFinite(result.accountRevision)) {
      accountNumericRevisions.set(scopeKey, result.accountRevision);
    }
    sending.delete(scopeKey);
    const current = pendingAccountPatches.get(scopeKey);
    if (current !== entry) {
      flushAccountScope(scopeKey);
      return;
    }
    pendingAccountPatches.delete(scopeKey);
    window.localStorage.removeItem(queuePrefix + scopeKey);
    notifySyncStatus(hasPendingDatabaseSync() ? 'syncing' : 'synced');
  }).catch(error => {
    sending.delete(scopeKey);
    const conflict = error instanceof HttpStatusError && error.status === 409;
    const errMsg = conflict
      ? 'تغییر همزمان اطلاعات حساب شناسایی شد. نسخه جدید دریافت و تغییر شما دوباره اعمال می‌شود.'
      : 'ارسال تغییرات به سرور انجام نشد. تغییرات در صف مانده‌اند.';
    window.dispatchEvent(new CustomEvent('db-error', { detail: errMsg }));
    if (!conflict) {
      notifySyncStatus('error', errMsg);
    }
    if (conflict) {
      void fetch(`/api/state/account/${encodeURIComponent(scopeKey)}`, { cache: 'no-store' })
        .then(response => response.ok ? response.json() as Promise<{ accountRevision?: number; state?: Record<string, unknown> & { updatedAt?: string; accountRevision?: number } | null }> : null)
        .then(remote => {
          const remoteState = remote?.state;
          const revision = remoteState?.updatedAt;
          const numericRev =
            typeof remoteState?.accountRevision === 'number'
              ? remoteState.accountRevision
              : typeof remote?.accountRevision === 'number'
              ? remote.accountRevision
              : undefined;
          if (remoteState && (revision || numericRev !== undefined)) {
            if (revision) accountRevisions.set(scopeKey, revision);
            if (numericRev !== undefined) accountNumericRevisions.set(scopeKey, numericRev);
            const current = pendingAccountPatches.get(scopeKey);
            // Hydrate non-pending server domains so changes from other devices are preserved locally
            const DOMAIN_TO_SCOPED_KEY: Record<string, string> = {
              activity: STORAGE_KEYS.ACTIVITY_RECORD,
              socialProfile: STORAGE_KEYS.SOCIAL_PROFILE,
              directMessages: STORAGE_KEYS.DIRECT_MESSAGES,
              exploreInteractions: STORAGE_KEYS.EXPLORE_INTERACTIONS,
              diagnosisResult: STORAGE_KEYS.DIAGNOSIS_RESULT,
              roleSelection: STORAGE_KEYS.ROLE_SELECTION,
              followUpAnswers: STORAGE_KEYS.FOLLOW_UP_ANSWERS,
              activityDraft: STORAGE_KEYS.ACTIVITY_CREATION_DRAFT,
            };
            for (const [domainKey, storageBaseKey] of Object.entries(DOMAIN_TO_SCOPED_KEY)) {
              const isLocallyPending =
                Boolean(current && (domainKey in current.patch || current.clearDomains.has(domainKey)));
              if (!isLocallyPending && remoteState[domainKey] !== undefined && remoteState[domainKey] !== null) {
                writeScopedStorage(storageBaseKey, remoteState[domainKey], scopeKey, {
                  skipRemoteSync: true,
                });
              }
            }
            if (current) {
              if (revision) current.patch.expectedUpdatedAt = revision;
              if (numericRev !== undefined) current.patch.expectedRevision = numericRev;
              persistPending(scopeKey, current);
              accountTimers.set(scopeKey, window.setTimeout(() => flushAccountScope(scopeKey), 1000));
            }
          }
        });
    } else if (!accountTimers.has(scopeKey)) {
      accountTimers.set(scopeKey, window.setTimeout(() => flushAccountScope(scopeKey), 15000));
    }
  });
}

function scheduleAccountPatch(
  scopeKey: string,
  domain: string,
  value: unknown,
  removed = false
): void {
  if (!scopeKey || scopeKey === 'guest') return;
  const prior = getOrCreatePendingAccount(scopeKey);
  const entry = { patch: { ...prior.patch }, clearDomains: new Set(prior.clearDomains) };
  pendingAccountPatches.set(scopeKey, entry);
  const revision = accountRevisions.get(scopeKey);
  if (revision && !entry.patch.expectedUpdatedAt) entry.patch.expectedUpdatedAt = revision;
  const numericRev = accountNumericRevisions.get(scopeKey);
  if (numericRev !== undefined && entry.patch.expectedRevision === undefined) {
    entry.patch.expectedRevision = numericRev;
  }
  if (removed) {
    delete entry.patch[domain];
    entry.clearDomains.add(domain);
  } else {
    entry.clearDomains.delete(domain);
    entry.patch[domain] = value;
  }

  persistPending(scopeKey, entry);
  notifySyncStatus();
  const prev = accountTimers.get(scopeKey);
  if (prev !== undefined) window.clearTimeout(prev);
  const timer = window.setTimeout(() => {
    flushAccountScope(scopeKey, false);
  }, 300);
  accountTimers.set(scopeKey, timer);
}

function queueUser(entry: { profile: UserProfile; passwordMock?: string }) {
  const scope = getAccountScopeKey(entry.profile);
  scheduleAccountPatch(scope, 'profile', entry.profile);
  if (entry.passwordMock) scheduleAccountPatch(scope, 'passwordMock', entry.passwordMock);
}

function flushAdminReviews(keepalive = false): void {
  if (adminReviewsTimer !== null) {
    window.clearTimeout(adminReviewsTimer);
    adminReviewsTimer = null;
  }
  if (!pendingAdminReviews || adminReviewsSending) return;
  const store = pendingAdminReviews;
  pendingAdminReviews = null;
  adminReviewsSending = true;

  void sendJson('/api/state/global/admin-reviews', 'PUT', { store }, keepalive).catch(() => {
    pendingAdminReviews = { ...store, ...pendingAdminReviews };
    window.dispatchEvent(new CustomEvent('db-error', { detail: 'ثبت تصمیم مدیر در صف ارسال مجدد است.' }));
  }).finally(() => {
    adminReviewsSending = false;
    persistGlobalQueue('admin-reviews', pendingAdminReviews ?? undefined);
    if (pendingAdminReviews && adminReviewsTimer === null) {
      adminReviewsTimer = window.setTimeout(() => flushAdminReviews(), 15000);
    }
    notifySyncStatus();
  });
}

function flushCustomRoleBank(keepalive = false): void {
  if (customRoleBankTimer !== null) {
    window.clearTimeout(customRoleBankTimer);
    customRoleBankTimer = null;
  }
  if (pendingCustomRoleBank === undefined || customRoleBankSending) return;
  const value = pendingCustomRoleBank;
  pendingCustomRoleBank = undefined;
  customRoleBankSending = true;

  void sendJson('/api/state/global/kv/custom_role_bank', 'PUT', { value }, keepalive).catch(() => {
    if (pendingCustomRoleBank === undefined) pendingCustomRoleBank = value;
    window.dispatchEvent(new CustomEvent('db-error', { detail: 'تغییرات بانک نقش‌ها در صف ارسال مجدد است.' }));
  }).finally(() => {
    customRoleBankSending = false;
    persistGlobalQueue('custom-role-bank', pendingCustomRoleBank);
    if (pendingCustomRoleBank !== undefined && customRoleBankTimer === null) {
      customRoleBankTimer = window.setTimeout(() => flushCustomRoleBank(), 15000);
    }
    notifySyncStatus();
  });
}

export function flushAllPendingDatabaseSyncs(keepalive = false): void {
  for (const scopeKey of Array.from(pendingAccountPatches.keys())) {
    flushAccountScope(scopeKey, keepalive);
  }
  flushAdminReviews(keepalive);
  flushCustomRoleBank(keepalive);
}

function handleStorageMutation(event: StorageMutationEvent): void {
  if (typeof window === 'undefined') return;

  if (event.scope === 'scoped') {
    const domain = SCOPED_KEY_TO_DOMAIN[event.baseKey];
    if (!domain || !event.scopeKey || event.scopeKey === 'guest') return;
    scheduleAccountPatch(event.scopeKey, domain, event.value, Boolean(event.removed));
    return;
  }

  // Global keys
  if (event.baseKey === STORAGE_KEYS.AUTH_SESSION && !event.removed) {
    const session = event.value as Partial<AuthSession> | undefined;
    if (session?.isAuthenticated && session.user) {
      const scopeKey = getAccountScopeKey(session.user);
      if (scopeKey && scopeKey !== 'guest') {
        scheduleAccountPatch(scopeKey, 'profile', session.user, false);
      }
    }
    return;
  }

  if (event.baseKey === STORAGE_KEYS.REGISTERED_USERS && !event.removed && Array.isArray(event.value)) {
    for (const user of event.value) queueUser(user);
    return;
  }

  if (
    event.baseKey === STORAGE_KEYS.ADMIN_REVIEWS &&
    !event.removed &&
    event.value &&
    typeof event.value === 'object'
  ) {
    pendingAdminReviews = event.value as AdminReviewStore;
    persistGlobalQueue('admin-reviews', pendingAdminReviews);
    notifySyncStatus();
    if (adminReviewsTimer !== null) window.clearTimeout(adminReviewsTimer);
    adminReviewsTimer = window.setTimeout(() => flushAdminReviews(false), 250);
    return;
  }

  if (event.baseKey === STORAGE_KEYS.CUSTOM_ROLE_BANK && !event.removed) {
    pendingCustomRoleBank = event.value;
    persistGlobalQueue('custom-role-bank', pendingCustomRoleBank);
    notifySyncStatus();
    if (customRoleBankTimer !== null) window.clearTimeout(customRoleBankTimer);
    customRoleBankTimer = window.setTimeout(() => flushCustomRoleBank(false), 350);
  }
}

export function initDatabaseStateSync(): void {
  if (syncInitialized || typeof window === 'undefined') return;
  syncInitialized = true;
  registerStorageSyncHook(handleStorageMutation);
  window.addEventListener('online', () => flushAllPendingDatabaseSyncs());
  try {
    pendingAdminReviews = readStorage<AdminReviewStore | null>(globalQueuePrefix + 'admin-reviews', null);
    pendingCustomRoleBank = readStorage<unknown>(globalQueuePrefix + 'custom-role-bank', undefined);
    flushAdminReviews();
    flushCustomRoleBank();
    const storageKeys = new Set<string>(Object.keys(window.localStorage));
    if (typeof window.localStorage.length === 'number' && typeof window.localStorage.key === 'function') {
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k) storageKeys.add(k);
      }
    }
    for (const key of storageKeys) {
      if (!key.startsWith(queuePrefix)) continue;
      const saved = readStorage<{ patch: Record<string, unknown>; clear: string[] } | null>(key, null);
      if (!saved?.patch) continue;
      const scope = key.slice(queuePrefix.length);
      pendingAccountPatches.set(scope, { patch: saved.patch, clearDomains: new Set(saved.clear) });
      if (typeof saved.patch.expectedUpdatedAt === 'string') accountRevisions.set(scope, saved.patch.expectedUpdatedAt);
      if (typeof saved.patch.expectedRevision === 'number') accountNumericRevisions.set(scope, saved.patch.expectedRevision);
      flushAccountScope(scope);
    }
    notifySyncStatus();
  } catch {
    window.dispatchEvent(new CustomEvent('db-error', { detail: 'صف ذخیره محلی در دسترس نیست.' }));
  }

  window.addEventListener('pagehide', () => {
    flushAllPendingDatabaseSyncs(true);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushAllPendingDatabaseSyncs(true);
    }
  });
}

/** Test-only reset helper for deterministic unit tests (reload simulation). */
export function resetDatabaseStateSyncForTests(): void {
  syncInitialized = false;
  pendingAccountPatches.clear();
  accountRevisions.clear();
  accountNumericRevisions.clear();
  for (const t of accountTimers.values()) {
    if (typeof window !== 'undefined') window.clearTimeout(t);
  }
  accountTimers.clear();
  sending.clear();
  pendingAdminReviews = null;
  pendingCustomRoleBank = undefined;
  adminReviewsSending = false;
  customRoleBankSending = false;
}

export interface RemoteAccountStateResponse {
  found: boolean;
  state: {
    accountScopeKey: string;
    userId: string;
    phone: string;
    identifierValue: string;
    profile: UserProfile | null;
    activity: ActivityRecord | null;
    socialProfile: Record<string, unknown> | null;
    directMessages: Record<string, unknown> | null;
    exploreInteractions: Record<string, unknown> | null;
    diagnosisResult: Record<string, unknown> | null;
    roleSelection: Record<string, unknown> | null;
    followUpAnswers: Record<string, unknown> | null;
    activityDraft: Record<string, unknown> | null;
    updatedAt: string;
  } | null;
}

export interface GlobalStateResponse {
  registeredUsers: Array<{ profile: UserProfile; passwordMock?: string }>;
  adminReviews: AdminReviewStore;
  skillEvaluations?: SkillEvaluationStore;
  customRoleBank: unknown;
  syncedAt: string;
}

export interface AdminDossiersDbResponse {
  users: Array<{
    scopeKey: string;
    profile: UserProfile;
    activity: ActivityRecord | null;
    updatedAt: string;
  }>;
  adminReviews: AdminReviewStore;
  generatedAt: string;
}

export async function hydrateGlobalStateFromDb(): Promise<GlobalStateResponse | null> {
  try {
    const response = await fetch('/api/state/global', { cache: 'no-store' });
    if (!response.ok) return null;
    const data = (await response.json()) as GlobalStateResponse;

    // 1. Merge registered users (DB + any unsynced local-only entries)
    const localUsers = readStorage<Array<{ profile: UserProfile; passwordMock?: string }>>(
      STORAGE_KEYS.REGISTERED_USERS,
      []
    );
    const mergedUsersMap = new Map<string, { profile: UserProfile; passwordMock?: string }>();
    for (const u of data.registeredUsers || []) {
      if (!u?.profile) continue;
      mergedUsersMap.set(getAccountScopeKey(u.profile), u);
    }
    for (const lu of localUsers) {
      if (!lu?.profile) continue;
      const key = getAccountScopeKey(lu.profile);
      if (!mergedUsersMap.has(key)) {
        mergedUsersMap.set(key, lu);
        queueUser(lu);
      }
    }
    const mergedUsers = Array.from(mergedUsersMap.values());
    if (mergedUsers.length > 0) {
      writeStorage(STORAGE_KEYS.REGISTERED_USERS, mergedUsers, { skipRemoteSync: true });
    }

    // 2. Merge admin reviews (prefer newer updatedAt)
    const localReviews = readStorage<AdminReviewStore>(STORAGE_KEYS.ADMIN_REVIEWS, {});
    const mergedReviews: AdminReviewStore = { ...(data.adminReviews || {}) };
    let hasLocalNewerReviews = false;
    for (const [itemId, localEntry] of Object.entries(localReviews)) {
      const remoteEntry = mergedReviews[itemId];
      if (
        !remoteEntry ||
        Date.parse(localEntry.updatedAt || '') > Date.parse(remoteEntry.updatedAt || '')
      ) {
        mergedReviews[itemId] = localEntry;
        hasLocalNewerReviews = true;
      }
    }
    if (Object.keys(mergedReviews).length > 0) {
      writeStorage(STORAGE_KEYS.ADMIN_REVIEWS, mergedReviews, { skipRemoteSync: true });
    }
    if (hasLocalNewerReviews) {
      pendingAdminReviews = mergedReviews;
      flushAdminReviews(false);
    }

    // 3. Merge custom role bank
    if (data.customRoleBank && typeof data.customRoleBank === 'object') {
      const localBank = readStorage<unknown>(STORAGE_KEYS.CUSTOM_ROLE_BANK, null);
      if (!localBank) {
        writeStorage(STORAGE_KEYS.CUSTOM_ROLE_BANK, data.customRoleBank, {
          skipRemoteSync: true,
        });
      }
    }

    // 4. Hydrate in-memory cache of official Stage-2 skill evaluations
    if (data.skillEvaluations && typeof data.skillEvaluations === 'object') {
      cachedSkillEvaluations = data.skillEvaluations;
    }

    return data;
  } catch {
    return null;
  }
}

export async function hydrateAccountStateFromDb(
  user: UserProfile,
  scopeKey: string
): Promise<{
  hydratedFromDb: boolean;
  profile: UserProfile | null;
  activity: ActivityRecord | null;
}> {
  if (!scopeKey || scopeKey === 'guest') {
    return { hydratedFromDb: false, profile: null, activity: null };
  }

  try {
    const qs = new URLSearchParams();
    if (user.phone) qs.set('phone', user.phone);
    if (user.identifierValue) qs.set('identifier', user.identifierValue);

    const response = await fetch(
      `/api/state/account/${encodeURIComponent(scopeKey)}?${qs.toString()}`,
      { cache: 'no-store' }
    );
    if (!response.ok) {
      return { hydratedFromDb: false, profile: null, activity: null };
    }
    const payload = (await response.json()) as RemoteAccountStateResponse;
    const remote = payload.state;
    if (remote?.updatedAt) accountRevisions.set(scopeKey, remote.updatedAt);

    // Gather existing local scoped data so we can upload any unsynced legacy local data
    const localActivity = readScopedStorage<ActivityRecord | null>(
      STORAGE_KEYS.ACTIVITY_RECORD,
      null,
      scopeKey
    );
    const localSocial = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.SOCIAL_PROFILE,
      null,
      scopeKey
    );
    const localDirect = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.DIRECT_MESSAGES,
      null,
      scopeKey
    );
    const localExplore = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.EXPLORE_INTERACTIONS,
      null,
      scopeKey
    );
    const localDiagnosis = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.DIAGNOSIS_RESULT,
      null,
      scopeKey
    );
    const localRoleSel = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.ROLE_SELECTION,
      null,
      scopeKey
    );
    const localFollowUp = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.FOLLOW_UP_ANSWERS,
      null,
      scopeKey
    );
    const localDraft = readScopedStorage<Record<string, unknown> | null>(
      STORAGE_KEYS.ACTIVITY_CREATION_DRAFT,
      null,
      scopeKey
    );

    const backfillPatch: Record<string, unknown> = {};
    let hydratedFromDb = false;

    // Profile
    let resolvedProfile: UserProfile | null = null;
    if (remote?.profile) {
      resolvedProfile = { ...user, ...remote.profile, rememberMe: user.rememberMe };
      if (user.shahkarVerified && !remote.profile.shahkarVerified && user.identifierValue === remote.profile.identifierValue) {
        resolvedProfile.shahkarVerified = true;
        resolvedProfile.shahkarMode = user.shahkarMode;
        resolvedProfile.shahkarTrackingId = user.shahkarTrackingId;
      }
      hydratedFromDb = true;
    } else {
      backfillPatch.profile = user;
    }

    // Activity
    let resolvedActivity: ActivityRecord | null = null;
    if (remote?.activity) {
      if (!pendingAccountPatches.get(scopeKey)?.patch.activity) {
        writeScopedStorage(STORAGE_KEYS.ACTIVITY_RECORD, remote.activity, scopeKey, { skipRemoteSync: true });
        resolvedActivity = remote.activity;
        hydratedFromDb = true;
      }
    } else if (localActivity) {
      backfillPatch.activity = localActivity;
    }

    // All other operational domains
    const domainMappings: Array<{
      storageKey: string;
      domainKey: ScopedDomainField;
      localVal: Record<string, unknown> | null;
      remoteVal: Record<string, unknown> | null;
    }> = [
      {
        storageKey: STORAGE_KEYS.SOCIAL_PROFILE,
        domainKey: 'socialProfile',
        localVal: localSocial,
        remoteVal: remote?.socialProfile || null,
      },
      {
        storageKey: STORAGE_KEYS.DIRECT_MESSAGES,
        domainKey: 'directMessages',
        localVal: localDirect,
        remoteVal: remote?.directMessages || null,
      },
      {
        storageKey: STORAGE_KEYS.EXPLORE_INTERACTIONS,
        domainKey: 'exploreInteractions',
        localVal: localExplore,
        remoteVal: remote?.exploreInteractions || null,
      },
      {
        storageKey: STORAGE_KEYS.DIAGNOSIS_RESULT,
        domainKey: 'diagnosisResult',
        localVal: localDiagnosis,
        remoteVal: remote?.diagnosisResult || null,
      },
      {
        storageKey: STORAGE_KEYS.ROLE_SELECTION,
        domainKey: 'roleSelection',
        localVal: localRoleSel,
        remoteVal: remote?.roleSelection || null,
      },
      {
        storageKey: STORAGE_KEYS.FOLLOW_UP_ANSWERS,
        domainKey: 'followUpAnswers',
        localVal: localFollowUp,
        remoteVal: remote?.followUpAnswers || null,
      },
      {
        storageKey: STORAGE_KEYS.ACTIVITY_CREATION_DRAFT,
        domainKey: 'activityDraft',
        localVal: localDraft,
        remoteVal: remote?.activityDraft || null,
      },
    ];

    for (const item of domainMappings) {
      const pending = pendingAccountPatches.get(scopeKey);
      if (pending && (item.domainKey in pending.patch || pending.clearDomains.has(item.domainKey))) continue;
      if (item.remoteVal && !item.localVal) {
        writeScopedStorage(item.storageKey, item.remoteVal, scopeKey, {
          skipRemoteSync: true,
        });
        hydratedFromDb = true;
      } else if (item.remoteVal && item.localVal) {
        const remoteTs = Date.parse(String(item.remoteVal.updatedAt || remote?.updatedAt || ''));
        const localTs = Date.parse(String(item.localVal.updatedAt || ''));
        if (Number.isFinite(remoteTs) && (!Number.isFinite(localTs) || remoteTs > localTs)) {
          writeScopedStorage(item.storageKey, item.remoteVal, scopeKey, {
            skipRemoteSync: true,
          });
          hydratedFromDb = true;
        }
      } else if (!item.remoteVal && item.localVal) {
        backfillPatch[item.domainKey] = item.localVal;
      }
    }

    for (const [domain, value] of Object.entries(backfillPatch)) {
      if (!(domain in (pendingAccountPatches.get(scopeKey)?.patch || {}))) scheduleAccountPatch(scopeKey, domain, value);
    }

    return {
      hydratedFromDb,
      profile: resolvedProfile,
      activity: resolvedActivity,
    };
  } catch {
    return { hydratedFromDb: false, profile: null, activity: null };
  }
}

export type AdminDossiersFetchResult =
  | { ok: true; data: AdminDossiersDbResponse }
  | { ok: false; status: number; unauthorized: boolean; message: string };

export async function fetchAdminDossiersResultFromDb(): Promise<AdminDossiersFetchResult> {
  try {
    const response = await fetch('/api/state/admin/dossiers-data', { cache: 'no-store' });
    if (!response.ok) {
      const unauthorized = response.status === 401 || response.status === 403;
      return {
        ok: false,
        status: response.status,
        unauthorized,
        message: unauthorized
          ? 'نشست ورود معتبر مدیر شناسایی نشد یا حساب فعلی مجوز مشاهده این بخش را ندارد.'
          : 'دریافت داده‌های پنل مدیریت از سرور ناموفق بود. لطفاً دوباره تلاش کنید.',
      };
    }
    const data = (await response.json()) as AdminDossiersDbResponse;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      status: 0,
      unauthorized: false,
      message: 'ارتباط با سرور برای دریافت داده‌های مدیریت برقرار نشد. لطفاً دوباره تلاش کنید.',
    };
  }
}

export async function fetchAdminDossiersFromDb(): Promise<AdminDossiersDbResponse | null> {
  const result = await fetchAdminDossiersResultFromDb();
  return result.ok ? result.data : null;
}

export interface PublicExploreFeedEntry {
  identityVerified: boolean;
  userId: string;
  fullName: string;
  username: string;
  initials: string;
  province: string;
  groups: string[];
  followersCount: number;
  avatarDataUrl: string | null;
  profileCards: ActivityRecord['profileCards'];
}

export interface PublicExploreProfileEntry {
  userId: string;
  fullName: string;
  username: string;
  initials: string;
  province: string;
  bio: string;
  identityVerified: boolean;
  groups: string[];
  followersCount: number;
  avatarDataUrl: string | null;
  activitiesCount: number;
  verifiedEnvironmentsCount: number;
  roles: string[];
  skills: string[];
}

export interface PublicExploreSkillEvaluation {
  itemId: string;
  cardId: string;
  userId: string;
  skillName: string;
  activityTitle: string;
  grade: 'A' | 'B' | 'C' | 'D' | string;
  scorePercent: number | null;
  evaluatorNote?: string;
  validityDays?: number;
  expiresAt?: string;
  status?: string;
}

export interface ExplorePeerEvaluationComment {
  id: string;
  reviewId: string;
  authorScopeKey: string;
  authorName: string;
  authorTier: 'A' | 'B' | 'C' | 'public';
  body: string;
  createdAt: string;
}

export interface ExplorePeerEvaluationMetaAudit {
  id: string;
  reviewId: string;
  auditorScopeKey: string;
  auditorName: string;
  auditorEntityRole: 'developer' | 'general_manager' | 'official_expert' | 'activist';
  accuracyScore: number;
  verdict: 'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected';
  note: string;
  createdAt: string;
}

export interface ExplorePeerEvaluationRecord {
  id: string;
  targetType: 'product' | 'environment' | 'activity' | 'user';
  targetId: string;
  targetTitle: string;
  activityItemId: string;
  ownerUsername: string;
  evaluatorScopeKey: string;
  evaluatorUserId: string;
  evaluatorName: string;
  evaluatorUsername: string;
  reviewBox?: 'evaluator' | 'public';
  evaluatorTier?: 'A' | 'B' | 'C' | 'public';
  evaluatorEntityRole?: 'developer' | 'general_manager' | 'official_expert' | 'activist';
  weight?: number;
  roleTag?: string;
  scores: {
    quantity: number;
    quality: number;
    content: number;
    environment: number;
  };
  totalScore: number;
  note: string;
  vetoed?: boolean;
  vetoMode?: 'exclude_from_avg' | 'rejected' | '';
  vetoedBy?: string;
  vetoedAt?: string;
  vetoReason?: string;
  comments?: ExplorePeerEvaluationComment[];
  metaAudits?: ExplorePeerEvaluationMetaAudit[];
  ownerPointsDelta?: number;
  reviewerPointsDelta?: number;
  badgeGranted?: { roleTag: string; distinctCardCount: number; granted: boolean } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicExploreSnapshot {
  entries: PublicExploreFeedEntry[];
  profiles: PublicExploreProfileEntry[];
  savesByCardId: Record<string, string[]>;
  reviewStatuses: Record<string, string>;
  skillEvaluations: Record<string, PublicExploreSkillEvaluation>;
  peerEvaluations: Record<string, ExplorePeerEvaluationRecord[]>;
}

let cachedExploreSavesByCardId: Record<string, string[]> = {};
let cachedExploreProfiles: PublicExploreProfileEntry[] = [];
let cachedExploreReviewStatuses: Record<string, string> = {};
let cachedExploreSkillEvaluations: Record<string, PublicExploreSkillEvaluation> = {};
let cachedExplorePeerEvaluations: Record<string, ExplorePeerEvaluationRecord[]> = {};

export function getCachedExploreSavesByCardId(): Record<string, string[]> {
  return cachedExploreSavesByCardId;
}

export function getCachedExploreSnapshot(): Omit<PublicExploreSnapshot, 'entries'> {
  return {
    profiles: cachedExploreProfiles,
    savesByCardId: cachedExploreSavesByCardId,
    reviewStatuses: cachedExploreReviewStatuses,
    skillEvaluations: cachedExploreSkillEvaluations,
    peerEvaluations: cachedExplorePeerEvaluations,
  };
}

export async function fetchPublicExploreSnapshotFromDb(): Promise<PublicExploreSnapshot> {
  try {
    const response = await fetch('/api/state/explore-feed', { cache: 'no-store' });
    if (!response.ok) {
      return {
        entries: [],
        profiles: cachedExploreProfiles,
        savesByCardId: cachedExploreSavesByCardId,
        reviewStatuses: cachedExploreReviewStatuses,
        skillEvaluations: cachedExploreSkillEvaluations,
        peerEvaluations: cachedExplorePeerEvaluations,
      };
    }
    const data = (await response.json()) as {
      entries?: PublicExploreFeedEntry[];
      profiles?: PublicExploreProfileEntry[];
      savesByCardId?: Record<string, string[]>;
      reviewStatuses?: Record<string, string>;
      skillEvaluations?: Record<string, PublicExploreSkillEvaluation>;
      peerEvaluations?: Record<string, ExplorePeerEvaluationRecord[]>;
    };
    if (data.savesByCardId && typeof data.savesByCardId === 'object') {
      cachedExploreSavesByCardId = data.savesByCardId;
    }
    if (Array.isArray(data.profiles)) {
      cachedExploreProfiles = data.profiles;
    }
    if (data.reviewStatuses && typeof data.reviewStatuses === 'object') {
      cachedExploreReviewStatuses = data.reviewStatuses;
    }
    if (data.skillEvaluations && typeof data.skillEvaluations === 'object') {
      cachedExploreSkillEvaluations = data.skillEvaluations;
    }
    if (data.peerEvaluations && typeof data.peerEvaluations === 'object') {
      cachedExplorePeerEvaluations = data.peerEvaluations;
    }
    return {
      entries: Array.isArray(data.entries) ? data.entries : [],
      profiles: cachedExploreProfiles,
      savesByCardId: cachedExploreSavesByCardId,
      reviewStatuses: cachedExploreReviewStatuses,
      skillEvaluations: cachedExploreSkillEvaluations,
      peerEvaluations: cachedExplorePeerEvaluations,
    };
  } catch {
    return {
      entries: [],
      profiles: cachedExploreProfiles,
      savesByCardId: cachedExploreSavesByCardId,
      reviewStatuses: cachedExploreReviewStatuses,
      skillEvaluations: cachedExploreSkillEvaluations,
      peerEvaluations: cachedExplorePeerEvaluations,
    };
  }
}

export async function fetchExplorePeerEvaluationsFromDb(): Promise<ExplorePeerEvaluationRecord[]> {
  try {
    const response = await fetch('/api/state/explore-evaluations', { cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as {
      evaluations?: ExplorePeerEvaluationRecord[];
      grouped?: Record<string, ExplorePeerEvaluationRecord[]>;
    };
    if (data.grouped && typeof data.grouped === 'object') {
      cachedExplorePeerEvaluations = data.grouped;
    }
    return Array.isArray(data.evaluations) ? data.evaluations : [];
  } catch {
    return [];
  }
}

export async function submitExplorePeerEvaluation(payload: {
  targetType: 'product' | 'environment' | 'activity' | 'user';
  targetId: string;
  targetTitle: string;
  activityItemId?: string;
  ownerUsername?: string;
  evaluatorScopeKey: string;
  evaluatorUserId?: string;
  evaluatorName: string;
  evaluatorUsername?: string;
  reviewBox?: 'evaluator' | 'public';
  roleTag?: string;
  scores: {
    quantity: number;
    quality: number;
    content: number;
    environment: number;
  };
  note: string;
}): Promise<{
  ok: boolean;
  evaluation?: ExplorePeerEvaluationRecord;
  evaluationsForTarget?: ExplorePeerEvaluationRecord[];
  error?: string;
}> {
  try {
    const response = await fetch('/api/state/explore-evaluations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      evaluation?: ExplorePeerEvaluationRecord;
      evaluationsForTarget?: ExplorePeerEvaluationRecord[];
      error?: string;
    };
    if (!response.ok || !data.ok || !data.evaluation) {
      return { ok: false, error: data.error || 'ثبت ارزیابی انجام نشد.' };
    }
    const key = `${payload.targetType}:${payload.targetId}`;
    cachedExplorePeerEvaluations = {
      ...cachedExplorePeerEvaluations,
      [key]: data.evaluationsForTarget || [data.evaluation],
    };
    return {
      ok: true,
      evaluation: data.evaluation,
      evaluationsForTarget: data.evaluationsForTarget,
    };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برای ثبت ارزیابی برقرار نشد.' };
  }
}

export async function addPeerReviewCommentInDb(
  reviewId: string,
  payload: {
    authorScopeKey: string;
    authorUserId?: string;
    authorName: string;
    body: string;
  }
): Promise<{
  ok: boolean;
  comment?: ExplorePeerEvaluationComment;
  pointsAwarded?: number;
  error?: string;
}> {
  try {
    const res = await fetch(
      `/api/state/explore-evaluations/${encodeURIComponent(reviewId)}/comments`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'خطا در ثبت دیدگاه' };
    }
    return { ok: true, comment: data.comment, pointsAwarded: Number(data.pointsAwarded || 0) };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برقرار نشد.' };
  }
}

export async function vetoPeerEvaluationInDb(
  reviewId: string,
  payload: {
    vetoed: boolean;
    vetoMode?: 'exclude_from_avg' | 'rejected' | 'none';
    actorScopeKey: string;
    actorUserId?: string;
    actorName: string;
    reason?: string;
  }
): Promise<{
  ok: boolean;
  targetKey?: string;
  evaluationsForTarget?: ExplorePeerEvaluationRecord[];
  error?: string;
}> {
  try {
    const res = await fetch(
      `/api/state/explore-evaluations/${encodeURIComponent(reviewId)}/veto`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'خطا در اعمال وتو' };
    }
    if (data.targetKey && Array.isArray(data.evaluationsForTarget)) {
      cachedExplorePeerEvaluations = {
        ...cachedExplorePeerEvaluations,
        [data.targetKey]: data.evaluationsForTarget,
      };
    }
    return {
      ok: true,
      targetKey: data.targetKey,
      evaluationsForTarget: data.evaluationsForTarget,
    };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برقرار نشد.' };
  }
}

export async function auditPeerEvaluationInDb(
  reviewId: string,
  payload: {
    auditorScopeKey: string;
    auditorUserId?: string;
    auditorName: string;
    accuracyScore: number;
    verdict: 'endorsed' | 'needs_revision' | 'vetoed_from_avg' | 'rejected';
    note?: string;
  }
): Promise<{
  ok: boolean;
  targetKey?: string;
  evaluationsForTarget?: ExplorePeerEvaluationRecord[];
  error?: string;
}> {
  try {
    const res = await fetch(
      `/api/state/explore-evaluations/${encodeURIComponent(reviewId)}/audit`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      return { ok: false, error: data.error || 'خطا در ثبت ارزیابیِ ارزیابی' };
    }
    if (data.targetKey && Array.isArray(data.evaluationsForTarget)) {
      cachedExplorePeerEvaluations = {
        ...cachedExplorePeerEvaluations,
        [data.targetKey]: data.evaluationsForTarget,
      };
    }
    return {
      ok: true,
      targetKey: data.targetKey,
      evaluationsForTarget: data.evaluationsForTarget,
    };
  } catch {
    return { ok: false, error: 'ارتباط با سرور برقرار نشد.' };
  }
}

export async function fetchUserPeerStandingFromDb(params: {
  userKey?: string;
  scopeKey?: string;
  userId?: string;
}): Promise<{
  standing: {
    userKey: string;
    entityRole: 'developer' | 'general_manager' | 'official_expert' | 'activist';
    entityRoleLabel: string;
    evaluatorTier: 'A' | 'B' | 'C' | 'public';
    highestSkillGrade: 'A' | 'B' | 'C' | 'D' | 'none';
    canEvaluateInEvaluatorBox: boolean;
    canVetoPublicComments: boolean;
    canAuditAndVetoAnyEvaluation: boolean;
    evaluatedCardsCount: number;
    overallWeightedScore: number | null;
    overallLevelLabel: string;
    totalPoints: number;
    dailyCommentPointsUsed: number;
    dailyCommentPointsCap: number;
    specialistBadges: Array<{
      roleTag: string;
      distinctCardCount: number;
      threshold: number;
      granted: boolean;
      grantedAt: string;
    }>;
    canCreateSpecialistActivity: boolean;
  };
  config: {
    weights: { A: number; B: number; C: number; public: number };
    specialistBadgeThresholdCards: number;
    specialistRoleTagOptions: string[];
    publicCommentDailyCap: number;
  };
} | null> {
  try {
    const qs = new URLSearchParams();
    if (params.userKey) qs.set('userKey', params.userKey);
    if (params.scopeKey) qs.set('scopeKey', params.scopeKey);
    if (params.userId) qs.set('userId', params.userId);
    const res = await fetch(`/api/state/explore-evaluations/standing?${qs.toString()}`, {
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) return null;
    return { standing: data.standing, config: data.config };
  } catch {
    return null;
  }
}

export async function fetchPublicExploreFeedFromDb(): Promise<PublicExploreFeedEntry[]> {
  const snap = await fetchPublicExploreSnapshotFromDb();
  return snap.entries;
}

export interface AdminUserDirectoryEntry {
  scopeKey: string;
  userId: string;
  phone: string;
  identifierValue: string;
  identifierType: string;
  nationality: string;
  firstName: string;
  lastName: string;
  fullName: string;
  initials: string;
  province: string;
  seminaryStatus: string;
  educationSummary: string;
  shahkarVerified: boolean;
  identityVerified: boolean;
  shahkarTrackingId: string;
  status: string;
  username: string;
  bio: string;
  avatarDataUrl: string | null;
  groups: string[];
  followersCount: number;
  activitiesCount: number;
  environmentsCount: number;
  verifiedEnvsCount: number;
  roles: string[];
  skills: string[];
  directThreadsCount: number;
  savedExploreCount: number;
  feedbackReportsCount: number;
  createdAt: string;
  updatedAt: string;
  profile: UserProfile;
  activity: ActivityRecord | null;
}

export interface AdminUsersDirectoryResponse {
  users: AdminUserDirectoryEntry[];
  stats: {
    totalUsers: number;
    shahkarVerifiedCount: number;
    identityVerifiedCount: number;
    activeWithCardsCount: number;
    totalCardsCount: number;
    totalEnvironmentsCount: number;
  };
  generatedAt: string;
}

export async function fetchAdminUsersFromDb(): Promise<AdminUsersDirectoryResponse | null> {
  try {
    const response = await fetch('/api/state/admin/users', { cache: 'no-store' });
    if (!response.ok) return null;
    return (await response.json()) as AdminUsersDirectoryResponse;
  } catch {
    return null;
  }
}

export async function deleteAdminUserFromDb(scopeKey: string): Promise<boolean> {
  try {
    const response = await fetch(
      `/api/state/admin/users/${encodeURIComponent(scopeKey)}`,
      { method: 'DELETE' }
    );
    return response.ok;
  } catch {
    return false;
  }
}

export async function fetchSkillEvaluationsFromDb(): Promise<SkillEvaluationStore> {
  try {
    const response = await fetch('/api/state/admin/evaluations', { cache: 'no-store' });
    if (!response.ok) return cachedSkillEvaluations;
    const data = (await response.json()) as { evaluations?: SkillEvaluationStore };
    if (data.evaluations && typeof data.evaluations === 'object') {
      cachedSkillEvaluations = data.evaluations;
    }
    return cachedSkillEvaluations;
  } catch {
    return cachedSkillEvaluations;
  }
}

export interface SaveSkillEvaluationPayload {
  cardId?: string;
  userId?: string;
  userPhone?: string;
  skillName?: string;
  activityTitle?: string;
  grade: SkillEvaluationGrade;
  scorePercent?: number | null;
  rubricVersion?: SkillEvaluationRecord['rubricVersion'];
  criteriaScores?: SkillEvaluationCriteriaScores;
  evaluatorNote?: string;
  evaluatedBy?: string;
}

export async function saveSkillEvaluationToDb(
  itemId: string,
  payload: SaveSkillEvaluationPayload
): Promise<SkillEvaluationRecord | null> {
  try {
    const response = await fetch(
      `/api/state/admin/evaluations/${encodeURIComponent(itemId)}`,
      {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as { ok?: boolean; evaluation?: SkillEvaluationRecord };
    if (data.evaluation) {
      cachedSkillEvaluations = {
        ...cachedSkillEvaluations,
        [itemId]: data.evaluation,
      };
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eshragh:evaluations-updated'));
      }
      return data.evaluation;
    }
    return null;
  } catch {
    return null;
  }
}

export async function sendSkillRenewalReminderFromAdmin(
  itemId: string,
  triggeredBy?: string
): Promise<{
  evaluation: SkillEvaluationRecord;
  notification: ActivityRenewalNotification;
} | null> {
  try {
    const response = await fetch(
      `/api/state/admin/evaluations/${encodeURIComponent(itemId)}/send-reminder`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ triggeredBy }),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      evaluation?: SkillEvaluationRecord;
      notification?: ActivityRenewalNotification;
    };
    if (data.evaluation) {
      cachedSkillEvaluations = {
        ...cachedSkillEvaluations,
        [itemId]: data.evaluation,
      };
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eshragh:evaluations-updated'));
      }
    }
    if (data.evaluation && data.notification) {
      return { evaluation: data.evaluation, notification: data.notification };
    }
    return null;
  } catch {
    return null;
  }
}

export async function respondToSkillRenewalInDb(
  itemId: string,
  payload: {
    response: 'yes' | 'no' | 'completed' | 'renew' | 'unsure';
    continuationNote?: string;
    continuationLink?: string;
    evidenceLinks?: string[];
    actorName?: string;
  }
): Promise<{
  evaluation: SkillEvaluationRecord;
  notification: ActivityRenewalNotification;
} | null> {
  try {
    const response = await fetch(
      `/api/state/evaluations/${encodeURIComponent(itemId)}/respond`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      evaluation?: SkillEvaluationRecord;
      notification?: ActivityRenewalNotification;
    };
    if (data.evaluation) {
      cachedSkillEvaluations = {
        ...cachedSkillEvaluations,
        [itemId]: data.evaluation,
      };
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('eshragh:evaluations-updated'));
      }
    }
    if (data.evaluation && data.notification) {
      return { evaluation: data.evaluation, notification: data.notification };
    }
    return null;
  } catch {
    return null;
  }
}

export async function fetchRenewalNotificationsFromDb(filter?: {
  userId?: string;
  phone?: string;
  itemId?: string;
  limit?: number;
}): Promise<ActivityRenewalNotification[]> {
  try {
    const qs = new URLSearchParams();
    if (filter?.userId) qs.set('userId', filter.userId);
    if (filter?.phone) qs.set('phone', filter.phone);
    if (filter?.itemId) qs.set('itemId', filter.itemId);
    if (filter?.limit) qs.set('limit', String(filter.limit));
    const url = qs.toString() ? `/api/state/notifications?${qs.toString()}` : '/api/state/notifications';
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as { notifications?: ActivityRenewalNotification[] };
    return Array.isArray(data.notifications) ? data.notifications : [];
  } catch {
    return [];
  }
}

export async function dismissRenewalNotificationInDb(notificationId: string): Promise<boolean> {
  try {
    const response = await fetch(
      `/api/state/notifications/${encodeURIComponent(notificationId)}/dismiss`,
      { method: 'POST' }
    );
    return response.ok;
  } catch {
    return false;
  }
}

export async function markRenewalNotificationReadInDb(
  notificationId: string
): Promise<boolean> {
  try {
    const response = await fetch(
      `/api/state/notifications/${encodeURIComponent(notificationId)}/read`,
      { method: 'POST' }
    );
    if (!response.ok) return false;
    const data = (await response.json()) as { ok?: boolean };
    return data.ok === true;
  } catch {
    return false;
  }
}
