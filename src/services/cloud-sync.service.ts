import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
} from '../lib/firebase';
import {
  getAccountScopeKey,
  readScopedStorage,
  STORAGE_KEYS,
} from '../lib/storage';
import { ActivityRecord } from '../types/activity';
import { DirectStoreState } from '../types/direct';
import { UserProfile } from '../types/user';

export interface CloudSocialSnapshot {
  username: string;
  groups: string[];
  isFollowing: boolean;
  followersCount: number;
  collaboratedCardIds: string[];
}

export interface CloudExploreSnapshot {
  followedUsernames: string[];
  savedItemIds: string[];
  collaboratedCardIds: string[];
  commentsByItemId: Record<string, unknown[]>;
  ratingsByItemId: Record<string, { score: number; criteria: string[] }>;
}

export interface CloudPhoneAccountPayload {
  ownerUid: string;
  accountKey: string;
  phone: string;
  profile: Record<string, unknown>;
  activity: Record<string, unknown>;
  socialProfile: Record<string, unknown>;
  directState: Record<string, unknown>;
  exploreInteractions: Record<string, unknown>;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function sanitizeAccountKey(rawKey: string): string {
  const cleaned = rawKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  if (cleaned.length >= 3 && VALID_ID_REGEX.test(cleaned)) {
    return cleaned;
  }
  return 'phone_default';
}

function stripLargeDataUrls<T>(value: T): T {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (value.startsWith('data:') && value.length > 512) {
      return '' as unknown as T;
    }
    return value.slice(0, 10000) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 100).map((item) => stripLargeDataUrls(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (v === undefined) continue;
      if (
        (k === 'avatarDataUrl' || k === 'coverImageDataUrl' || k === 'dataUrl') &&
        typeof v === 'string' &&
        v.startsWith('data:')
      ) {
        out[k] = null;
      } else {
        out[k] = stripLargeDataUrls(v);
      }
    }
    return out as T;
  }
  return value;
}

function buildSanitizedAccountPayload(
  ownerUid: string,
  user: UserProfile,
  activity: ActivityRecord,
  scopeKey: string
): CloudPhoneAccountPayload {
  const safeAccountKey = sanitizeAccountKey(scopeKey);
  const safePhone = (user.phone || user.identifierValue || safeAccountKey)
    .trim()
    .slice(0, 32)
    .padEnd(4, '0');

  const socialRaw = readScopedStorage<Record<string, unknown>>(
    STORAGE_KEYS.SOCIAL_PROFILE,
    {},
    scopeKey
  );
  const directRaw = readScopedStorage<Partial<DirectStoreState>>(
    STORAGE_KEYS.DIRECT_MESSAGES,
    { myNote: '', threads: [], notes: [] },
    scopeKey
  );
  const exploreRaw = readScopedStorage<Record<string, unknown>>(
    STORAGE_KEYS.EXPLORE_INTERACTIONS,
    {},
    scopeKey
  );

  const sanitizedProfile = stripLargeDataUrls({
    id: user.id,
    phone: user.phone,
    nationality: user.nationality,
    identifierType: user.identifierType,
    identifierValue: user.identifierValue,
    firstName: user.firstName,
    lastName: user.lastName,
    province: user.province,
    seminaryStatus: user.seminaryStatus,
    seminaryLevel: user.seminaryLevel || '',
    seminaryDegreeStatus: user.seminaryDegreeStatus || '',
    nonSeminaryEducation: user.nonSeminaryEducation || '',
    alternativeCertificate: user.alternativeCertificate || '',
    acceptedTerms: Boolean(user.acceptedTerms),
    status: user.status,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  });

  const sanitizedActivity = stripLargeDataUrls({
    profileCards: activity.profileCards || [],
    categories: activity.categories || [],
    description: activity.description || '',
    experience: activity.experience || '',
    participationTypes: activity.participationTypes || [],
    environments: activity.environments || [],
    audiences: activity.audiences || [],
    selectedOutputs: activity.selectedOutputs || [],
    customOutputs: activity.customOutputs || '',
    capacities: activity.capacities || '',
    needs: activity.needs || '',
    updatedAt: activity.updatedAt || new Date().toISOString(),
  });

  const sanitizedSocial = stripLargeDataUrls({
    username: typeof socialRaw.username === 'string' ? socialRaw.username.slice(0, 48) : '',
    groups: Array.isArray(socialRaw.groups) ? socialRaw.groups.slice(0, 20) : [],
    isFollowing: Boolean(socialRaw.isFollowing),
    followersCount:
      typeof socialRaw.followersCount === 'number' ? socialRaw.followersCount : 0,
    collaboratedCardIds: Array.isArray(socialRaw.collaboratedCardIds)
      ? socialRaw.collaboratedCardIds.slice(0, 50)
      : [],
  });

  const sanitizedDirect = stripLargeDataUrls({
    myNote: typeof directRaw.myNote === 'string' ? directRaw.myNote.slice(0, 120) : '',
    threads: Array.isArray(directRaw.threads) ? directRaw.threads.slice(0, 50) : [],
    notes: Array.isArray(directRaw.notes) ? directRaw.notes.slice(0, 20) : [],
  });

  const sanitizedExplore = stripLargeDataUrls({
    followedUsernames: Array.isArray(exploreRaw.followedUsernames)
      ? exploreRaw.followedUsernames.slice(0, 100)
      : [],
    savedItemIds: Array.isArray(exploreRaw.savedItemIds)
      ? exploreRaw.savedItemIds.slice(0, 100)
      : [],
    collaboratedCardIds: Array.isArray(exploreRaw.collaboratedCardIds)
      ? exploreRaw.collaboratedCardIds.slice(0, 100)
      : [],
    commentsByItemId:
      exploreRaw.commentsByItemId && typeof exploreRaw.commentsByItemId === 'object'
        ? exploreRaw.commentsByItemId
        : {},
    ratingsByItemId:
      exploreRaw.ratingsByItemId && typeof exploreRaw.ratingsByItemId === 'object'
        ? exploreRaw.ratingsByItemId
        : {},
  });

  return {
    ownerUid,
    accountKey: safeAccountKey,
    phone: safePhone,
    profile: sanitizedProfile,
    activity: sanitizedActivity,
    socialProfile: sanitizedSocial,
    directState: sanitizedDirect,
    exploreInteractions: sanitizedExplore,
  };
}

export async function ensureUserCloudRoot(): Promise<string | null> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return null;

  const uid = currentUser.uid;
  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, userPath);
  }

  const email = (currentUser.email || 'user@eshragh.local').slice(0, 254);
  const displayName = (currentUser.displayName || '').slice(0, 120);

  if (!snap.exists()) {
    try {
      await setDoc(userRef, {
        ownerUid: uid,
        email,
        displayName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, userPath);
    }
  } else {
    try {
      await updateDoc(userRef, {
        email,
        displayName,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, userPath);
    }
  }

  return uid;
}

export async function pushPhoneAccountToCloud(
  user: UserProfile,
  activity: ActivityRecord
): Promise<void> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;

  const uid = await ensureUserCloudRoot();
  if (!uid) return;

  const scopeKey = getAccountScopeKey(user);
  const payload = buildSanitizedAccountPayload(uid, user, activity, scopeKey);
  const accountPath = `users/${uid}/accounts/${payload.accountKey}`;
  const accountRef = doc(db, 'users', uid, 'accounts', payload.accountKey);

  let existingSnap;
  try {
    existingSnap = await getDoc(accountRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, accountPath);
  }

  if (!existingSnap.exists()) {
    try {
      await setDoc(accountRef, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, accountPath);
    }
  } else {
    try {
      await updateDoc(accountRef, {
        phone: payload.phone,
        profile: payload.profile,
        activity: payload.activity,
        socialProfile: payload.socialProfile,
        directState: payload.directState,
        exploreInteractions: payload.exploreInteractions,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, accountPath);
    }
  }
}

export async function pullPhoneAccountFromCloud(
  user: UserProfile
): Promise<Partial<CloudPhoneAccountPayload> | null> {
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return null;

  const uid = currentUser.uid;
  const scopeKey = sanitizeAccountKey(getAccountScopeKey(user));
  const accountPath = `users/${uid}/accounts/${scopeKey}`;
  const accountRef = doc(db, 'users', uid, 'accounts', scopeKey);

  try {
    const snap = await getDoc(accountRef);
    if (!snap.exists()) return null;
    return snap.data() as Partial<CloudPhoneAccountPayload>;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, accountPath);
  }
}

let syncTimer: number | null = null;

export function scheduleCloudSync(user: UserProfile | null, activity: ActivityRecord): void {
  if (!user) return;
  const currentUser = auth.currentUser;
  if (!currentUser || !currentUser.emailVerified) return;

  if (syncTimer !== null) {
    window.clearTimeout(syncTimer);
  }
  syncTimer = window.setTimeout(() => {
    syncTimer = null;
    void pushPhoneAccountToCloud(user, activity).catch((err) => {
      console.error('Cloud sync deferred error:', err);
    });
  }, 1400);
}
