import {
  readScopedStorage,
  STORAGE_KEYS,
  writeScopedStorage,
} from '../lib/storage';
import {
  DirectFolder,
  DirectMessageAttachment,
  DirectMessageItem,
  DirectNote,
  DirectReaction,
  DirectStoreState,
  DirectThread,
} from '../types/direct';

function formatNowTime(): string {
  try {
    return new Date().toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'الان';
  }
}

export function createEmptyDirectState(): DirectStoreState {
  return {
    myNote: '',
    threads: [],
    notes: [],
  };
}

export function loadDirectState(scopeKey?: string): DirectStoreState {
  const saved = readScopedStorage<Partial<DirectStoreState> | null>(
    STORAGE_KEYS.DIRECT_MESSAGES,
    null,
    scopeKey
  );

  if (saved && Array.isArray(saved.threads)) {
    return {
      myNote: typeof saved.myNote === 'string' ? saved.myNote : '',
      threads: saved.threads,
      notes: Array.isArray(saved.notes) ? saved.notes : [],
    };
  }

  const initial: DirectStoreState = createEmptyDirectState();
  writeScopedStorage(STORAGE_KEYS.DIRECT_MESSAGES, initial, scopeKey);
  return initial;
}

export function saveDirectState(
  state: DirectStoreState,
  scopeKey?: string
): DirectStoreState {
  writeScopedStorage(STORAGE_KEYS.DIRECT_MESSAGES, state, scopeKey);
  return state;
}

export function getUnreadDirectCount(scopeKey?: string): number {
  const state = loadDirectState(scopeKey);
  return state.threads.reduce((acc, t) => acc + (t.unreadCount || 0), 0);
}

export interface PeerDescriptor {
  username: string;
  fullName: string;
  initials: string;
  subtitle?: string;
  groupName?: string;
  isVerified?: boolean;
  folder?: DirectFolder;
}

export function openOrCreateDirectThread(
  peer: PeerDescriptor,
  scopeKey?: string
): {
  state: DirectStoreState;
  threadId: string;
} {
  const state = loadDirectState(scopeKey);
  const existing = state.threads.find(
    (t) => t.peerUsername.toLowerCase() === peer.username.toLowerCase()
  );

  if (existing) {
    const nextThreads = state.threads.map((t) =>
      t.id === existing.id ? { ...t, unreadCount: 0 } : t
    );
    const nextState = saveDirectState({ ...state, threads: nextThreads }, scopeKey);
    return { state: nextState, threadId: existing.id };
  }

  const newThread: DirectThread = {
    id: `thread-${peer.username}-${Date.now()}`,
    peerUsername: peer.username,
    peerFullName: peer.fullName || peer.username,
    peerInitials: peer.initials || 'کا',
    peerSubtitle: peer.subtitle || 'کنشگر شبکه اشراق',
    peerGroup: peer.groupName,
    isVerified: peer.isVerified ?? false,
    isOnline: true,
    folder: peer.folder || 'primary',
    unreadCount: 0,
    updatedAtLabel: 'جدید',
    updatedAtMs: Date.now(),
    messages: [],
  };

  const nextState = saveDirectState(
    {
      ...state,
      threads: [newThread, ...state.threads],
    },
    scopeKey
  );

  return { state: nextState, threadId: newThread.id };
}

export function appendDirectMessage(
  state: DirectStoreState,
  threadId: string,
  text: string,
  attachment?: DirectMessageAttachment,
  scopeKey?: string
): DirectStoreState {
  const cleanText = text.trim();
  if (!cleanText && !attachment) return state;

  const nowMs = Date.now();
  const timeLabel = formatNowTime();

  const newMessage: DirectMessageItem = {
    id: `msg-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
    sender: 'me',
    text: cleanText,
    createdAt: timeLabel,
    timestampMs: nowMs,
    attachment,
    seen: false,
  };

  const nextThreads = state.threads.map((t) => {
    if (t.id !== threadId) return t;
    return {
      ...t,
      folder: t.folder === 'requests' ? ('primary' as DirectFolder) : t.folder,
      unreadCount: 0,
      updatedAtLabel: 'هم‌اکنون',
      updatedAtMs: nowMs,
      messages: [...t.messages, newMessage],
    };
  });

  return saveDirectState({ ...state, threads: nextThreads }, scopeKey);
}

export function toggleMessageReaction(
  state: DirectStoreState,
  threadId: string,
  messageId: string,
  reaction: DirectReaction,
  scopeKey?: string
): DirectStoreState {
  const nextThreads = state.threads.map((t) => {
    if (t.id !== threadId) return t;
    return {
      ...t,
      messages: t.messages.map((m) =>
        m.id === messageId
          ? { ...m, reaction: m.reaction === reaction ? undefined : reaction }
          : m
      ),
    };
  });
  return saveDirectState({ ...state, threads: nextThreads }, scopeKey);
}
