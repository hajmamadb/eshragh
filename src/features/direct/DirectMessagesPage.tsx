import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowRight,
  Award,
  BadgeCheck,
  Bell,
  BellOff,
  Check,
  CheckCheck,
  ExternalLink,
  Handshake,
  Heart,
  Info,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Plus,
  Search,
  Send,
  Sparkles,
  SquarePen,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  getAccountScopeKey,
  readScopedStorage,
  STORAGE_KEYS,
} from '../../lib/storage';
import { getReferenceCatalogList } from '../../services/catalog.service';
import {
  loadDirectState,
  saveDirectState,
  toggleMessageReaction,
} from '../../services/direct.service';
import {
  fetchDirectThreads,
  hideDirectConversation,
  markDirectConversationRead,
  openDirectConversation,
  sendDirectMessage,
} from '../../services/direct-messages-api.service';
import {
  fetchPublicExploreFeedFromDb,
  PublicExploreFeedEntry,
} from '../../services/state-sync.service';
import { ActivityRecord } from '../../types/activity';
import {
  DirectFolder,
  DirectMessageAttachment,
  DirectMessageItem,
  DirectNote,
  DirectReaction,
  DirectStoreState,
  DirectThread,
} from '../../types/direct';
import { UserProfile } from '../../types/user';

interface DirectMessagesPageProps {
  user: UserProfile | null;
  activity: ActivityRecord;
  initialThreadId?: string | null;
  onActiveThreadChange?: (isInThread: boolean) => void;
  onUnreadCountChange?: (count: number) => void;
  onOpenExploreProfile?: (username: string) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

function mergeServerThreads(
  remoteThreads: DirectThread[],
  localThreads: DirectThread[]
): DirectThread[] {
  return remoteThreads.map((thread) => {
    const local = localThreads.find(
      (item) => item.peerUsername.toLowerCase() === thread.peerUsername.toLowerCase()
    );
    return {
      ...thread,
      folder: local?.folder || 'primary',
      isPinned: local?.isPinned || false,
      isMuted: local?.isMuted || false,
      messages: thread.messages.map((message) => ({
        ...message,
        reaction: local?.messages.find((item) => item.id === message.id)?.reaction,
      })),
    };
  });
}

// Direct quick replies, reactions, and synergy cards are hydrated from SQLite (reference_catalogs)

export const DirectMessagesPage: React.FC<DirectMessagesPageProps> = ({
  user,
  activity,
  initialThreadId,
  onActiveThreadChange,
  onUnreadCountChange,
  onOpenExploreProfile,
  onNotify,
}) => {
  const QUICK_REPLIES = getReferenceCatalogList<string>('direct_quick_replies', [
    'سلام، وقت بخیر',
    'پیشنهاد هم‌افزایی دارم',
    'ممنون از همراهی شما',
  ]);
  const REACTION_OPTIONS = getReferenceCatalogList<DirectReaction>('direct_reactions', [
    '❤️',
    '👍',
    '🤲',
    '👏',
  ]);
  const SYNERGY_QUICK_CARDS = getReferenceCatalogList<{
    title: string;
    subtitle: string;
    tag: string;
  }>('direct_synergy_quick_cards', []);

  const accountScopeKey = useMemo(() => getAccountScopeKey(user), [user]);
  const [directState, setDirectState] = useState<DirectStoreState>(() =>
    loadDirectState(accountScopeKey)
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialThreadId || null);
  const [activeFolder, setActiveFolder] = useState<DirectFolder>('primary');
  const [searchQuery, setSearchQuery] = useState('');
  const [messagingError, setMessagingError] = useState('');
  const [isSending, setIsSending] = useState(false);

  // Inbox interactive sheets/menus
  const [menuThreadId, setMenuThreadId] = useState<string | null>(null);
  const [showNewChatModal, setShowNewChatModal] = useState(false);
  const [newChatSearch, setNewChatSearch] = useState('');
  const [showNoteModal, setShowNoteModal] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [selectedPeerNote, setSelectedPeerNote] = useState<DirectNote | null>(null);
  const [noteReplyText, setNoteReplyText] = useState('');

  // Active Chat states
  const [messageInput, setMessageInput] = useState('');
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [showAttachSheet, setShowAttachSheet] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showScrollBottomBtn, setShowScrollBottomBtn] = useState(false);

  const messagesContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  const socialMeta = useMemo(
    () =>
      readScopedStorage<{ username?: string; avatarDataUrl?: string | null }>(
        STORAGE_KEYS.SOCIAL_PROFILE,
        {},
        accountScopeKey
      ),
    [accountScopeKey]
  );

  const myUsername =
    socialMeta.username?.trim() ||
    `eshragh_${(user?.phone || user?.identifierValue || '1404').slice(-4)}`;
  const myInitials = user
    ? `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim() || 'ا'
    : 'ا';

  useEffect(() => {
    const storedState = loadDirectState(accountScopeKey);
    setDirectState(storedState);
    setActiveThreadId(initialThreadId || null);
    const requestedThread = storedState.threads.find((thread) => thread.id === initialThreadId);
    let active = true;
    const refresh = async () => {
      try {
        const remoteThreads = await fetchDirectThreads();
        if (!active) return;
        setMessagingError('');
        setDirectState((previous) =>
          saveDirectState(
            {
              ...previous,
              threads: mergeServerThreads(remoteThreads, previous.threads),
            },
            accountScopeKey
          )
        );
        if (requestedThread) {
          const remoteThread = remoteThreads.find(
            (thread) =>
              thread.peerUsername.toLowerCase() ===
              requestedThread.peerUsername.toLowerCase()
          );
          setActiveThreadId(remoteThread?.id || null);
        } else if (initialThreadId) {
          setActiveThreadId(null);
        }
      } catch (error) {
        if (!active) return;
        if (requestedThread && initialThreadId) setActiveThreadId(null);
        setMessagingError(
          error instanceof Error ? error.message : 'دریافت گفتگوها انجام نشد.'
        );
      }
    };
    void refresh();
    const refreshTimer = window.setInterval(() => void refresh(), 8_000);
    return () => {
      active = false;
      window.clearInterval(refreshTimer);
    };
  }, [accountScopeKey, initialThreadId]);

  // Notify parent when entering/leaving chat thread (to hide bottom tab bar)
  useEffect(() => {
    onActiveThreadChange?.(Boolean(activeThreadId));
  }, [activeThreadId, onActiveThreadChange]);

  // Notify parent about unread count changes
  useEffect(() => {
    const totalUnread = directState.threads.reduce((sum, t) => sum + (t.unreadCount || 0), 0);
    onUnreadCountChange?.(totalUnread);
  }, [directState.threads, onUnreadCountChange]);

  const activeThread = useMemo(
    () => directState.threads.find((t) => t.id === activeThreadId) || null,
    [directState.threads, activeThreadId]
  );

  useEffect(() => {
    if (!activeThread || activeThread.unreadCount === 0) return;
    void markDirectConversationRead(activeThread.id)
      .then(() => {
        setDirectState((previous) =>
          saveDirectState(
            {
              ...previous,
              threads: previous.threads.map((thread) =>
                thread.id === activeThread.id
                  ? {
                      ...thread,
                      unreadCount: 0,
                      messages: thread.messages.map((message) =>
                        message.sender === 'peer' ? { ...message, seen: true } : message
                      ),
                    }
                  : thread
              ),
            },
            accountScopeKey
          )
        );
      })
      .catch((error) => {
        setMessagingError(
          error instanceof Error ? error.message : 'وضعیت خواندن پیام ثبت نشد.'
        );
      });
  }, [activeThread?.id, activeThread?.unreadCount, accountScopeKey]);

  // Scroll to bottom when opening thread or sending new message
  useEffect(() => {
    if (activeThread) {
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 60);
    }
  }, [activeThread?.id, activeThread?.messages.length]);

  const folderCounts = useMemo(() => {
    const primary = directState.threads.filter((t) => t.folder === 'primary');
    const synergy = directState.threads.filter((t) => t.folder === 'synergy');
    const requests = directState.threads.filter((t) => t.folder === 'requests');
    return {
      primaryUnread: primary.reduce((s, t) => s + (t.unreadCount || 0), 0),
      synergyUnread: synergy.reduce((s, t) => s + (t.unreadCount || 0), 0),
      requestsCount: requests.length,
    };
  }, [directState.threads]);

  const visibleThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return directState.threads
      .filter((t) => {
        if (q) {
          const lastMsg = t.messages[t.messages.length - 1]?.text || '';
          const haystack = `${t.peerFullName} ${t.peerUsername} ${t.peerSubtitle} ${lastMsg}`.toLowerCase();
          return haystack.includes(q);
        }
        return t.folder === activeFolder;
      })
      .sort((a, b) => {
        if (Boolean(a.isPinned) !== Boolean(b.isPinned)) {
          return a.isPinned ? -1 : 1;
        }
        return b.updatedAtMs - a.updatedAtMs;
      });
  }, [directState.threads, activeFolder, searchQuery]);

  // Unique community contacts for New Chat modal
  const [dbContacts, setDbContacts] = useState<PublicExploreFeedEntry[]>([]);

  useEffect(() => {
    let active = true;
    void fetchPublicExploreFeedFromDb().then((entries) => {
      if (active) setDbContacts(entries);
    });
    return () => {
      active = false;
    };
  }, [accountScopeKey]);

  const communityContacts = useMemo(() => {
    const map = new Map<
      string,
      {
        username: string;
        fullName: string;
        initials: string;
        subtitle: string;
        groupName: string;
        isVerified: boolean;
      }
    >();
    for (const entry of dbContacts) {
      if (user?.id && entry.userId === user.id) continue;
      const firstCard = entry.profileCards[0];
      if (!map.has(entry.username)) {
        map.set(entry.username, {
          username: entry.username,
          fullName: entry.fullName,
          initials: entry.initials,
          subtitle: `${firstCard?.detectedRole || 'کنشگر اشراق'} · ${entry.province}`,
          groupName: entry.groups[0] || '',
          isVerified: (firstCard?.environments || []).some(
            (e) => e.verificationStatus === 'verified'
          ),
        });
      }
    }
    const list = Array.from(map.values());
    const q = newChatSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.fullName.toLowerCase().includes(q) ||
        c.username.toLowerCase().includes(q) ||
        c.subtitle.toLowerCase().includes(q)
    );
  }, [newChatSearch, dbContacts, user?.id]);

  const handleOpenThread = (thread: DirectThread) => {
    setMenuThreadId(null);
    setReactionPickerMsgId(null);
    setShowInfoModal(false);
    setShowAttachSheet(false);
    if (thread.unreadCount > 0) {
      const next = saveDirectState(
        {
          ...directState,
          threads: directState.threads.map((t) =>
            t.id === thread.id ? { ...t, unreadCount: 0 } : t
          ),
        },
        accountScopeKey
      );
      setDirectState(next);
      void markDirectConversationRead(thread.id).catch((error) => {
        setMessagingError(
          error instanceof Error ? error.message : 'وضعیت خواندن پیام ثبت نشد.'
        );
      });
    }
    setActiveThreadId(thread.id);
  };

  const handleStartChatWithPeer = async (peer: {
    username: string;
    fullName: string;
    initials: string;
    subtitle?: string;
    groupName?: string;
    isVerified?: boolean;
  }) => {
    try {
      const thread = await openDirectConversation(peer.username);
      setDirectState((previous) =>
        saveDirectState(
          {
            ...previous,
            threads: mergeServerThreads(
              [thread, ...previous.threads.filter((item) => item.id !== thread.id)],
              previous.threads
            ),
          },
          accountScopeKey
        )
      );
      setShowNewChatModal(false);
      setNewChatSearch('');
      setActiveThreadId(thread.id);
      setMessagingError('');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'شروع گفت‌وگو انجام نشد.';
      setMessagingError(message);
      onNotify('error', 'شروع گفت‌وگو انجام نشد', message);
    }
  };

  const handleSendMessage = async (
    textToSend: string,
    attachment?: DirectMessageAttachment
  ) => {
    if (!activeThread || isSending) return;
    const clean = textToSend.trim();
    if (!clean && !attachment) return;
    setIsSending(true);
    try {
      const thread = await sendDirectMessage(activeThread.id, clean, attachment);
      setDirectState((previous) =>
        saveDirectState(
          {
            ...previous,
            threads: mergeServerThreads(
              previous.threads.map((item) => (item.id === thread.id ? thread : item)),
              previous.threads
            ),
          },
          accountScopeKey
        )
      );
      setMessageInput('');
      setShowAttachSheet(false);
      setReactionPickerMsgId(null);
      setMessagingError('');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ارسال پیام انجام نشد.';
      setMessagingError(message);
      onNotify('error', 'پیام ارسال نشد', message);
    } finally {
      setIsSending(false);
    }
  };

  const handleTogglePin = (threadId: string) => {
    const target = directState.threads.find((t) => t.id === threadId);
    const next = saveDirectState(
      {
        ...directState,
        threads: directState.threads.map((t) =>
          t.id === threadId ? { ...t, isPinned: !t.isPinned } : t
        ),
      },
      accountScopeKey
    );
    setDirectState(next);
    setMenuThreadId(null);
    if (target) {
      onNotify(
        'info',
        target.isPinned ? 'سنجاق گفتگو برداشته شد' : 'گفتگو در بالای فهرست سنجاق شد'
      );
    }
  };

  const handleToggleMute = (threadId: string) => {
    const target = directState.threads.find((t) => t.id === threadId);
    const next = saveDirectState(
      {
        ...directState,
        threads: directState.threads.map((t) =>
          t.id === threadId ? { ...t, isMuted: !t.isMuted } : t
        ),
      },
      accountScopeKey
    );
    setDirectState(next);
    setMenuThreadId(null);
    if (target) {
      onNotify(
        'info',
        target.isMuted ? 'اعلان گفتگو فعال شد' : 'اعلان گفتگو بی‌صدا شد'
      );
    }
  };

  const handleToggleUnread = (threadId: string) => {
    const next = saveDirectState(
      {
        ...directState,
        threads: directState.threads.map((t) =>
          t.id === threadId
            ? { ...t, unreadCount: t.unreadCount > 0 ? 0 : 1 }
            : t
        ),
      },
      accountScopeKey
    );
    setDirectState(next);
    setMenuThreadId(null);
  };

  const handleDeleteThread = async (threadId: string) => {
    try {
      await hideDirectConversation(threadId);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'حذف گفتگو انجام نشد.';
      setMessagingError(message);
      onNotify('error', 'حذف گفتگو انجام نشد', message);
      return;
    }
    const next = saveDirectState(
      {
        ...directState,
        threads: directState.threads.filter((t) => t.id !== threadId),
      },
      accountScopeKey
    );
    setDirectState(next);
    setMenuThreadId(null);
    if (activeThreadId === threadId) {
      setActiveThreadId(null);
      setShowInfoModal(false);
    }
    onNotify('info', 'گفتگو از صندوق پیام‌ها حذف شد');
  };

  const handleAcceptRequest = (threadId: string) => {
    const next = saveDirectState(
      {
        ...directState,
        threads: directState.threads.map((t) =>
          t.id === threadId ? { ...t, folder: 'primary', unreadCount: 0 } : t
        ),
      },
      accountScopeKey
    );
    setDirectState(next);
    setActiveFolder('primary');
    onNotify('success', 'درخواست گفتگو پذیرفته شد و به پیام‌های اصلی منتقل گردید');
  };

  const handleSaveMyNote = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = noteDraft.trim().slice(0, 60);
    const next = saveDirectState(
      {
        ...directState,
        myNote: clean,
      },
      accountScopeKey
    );
    setDirectState(next);
    setShowNoteModal(false);
    onNotify('success', clean ? 'یادداشت کوتاه شما منتشر شد' : 'یادداشت شما حذف شد');
  };

  const handleSendNoteReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPeerNote || !noteReplyText.trim()) return;
    try {
      const thread = await openDirectConversation(selectedPeerNote.username);
      const updatedThread = await sendDirectMessage(thread.id, noteReplyText.trim(), {
        type: 'note_reply',
        title: `پاسخ به یادداشت ${selectedPeerNote.fullName}`,
        subtitle: selectedPeerNote.text,
      });
      setDirectState((previous) =>
        saveDirectState(
          {
            ...previous,
            threads: mergeServerThreads(
              [updatedThread, ...previous.threads.filter((item) => item.id !== thread.id)],
              previous.threads
            ),
          },
          accountScopeKey
        )
      );
      setSelectedPeerNote(null);
      setNoteReplyText('');
      setActiveThreadId(updatedThread.id);
      onNotify('success', 'پاسخ شما به یادداشت در دایرکت ارسال شد');
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'ارسال پاسخ به یادداشت انجام نشد.';
      setMessagingError(message);
      onNotify('error', 'پاسخ ارسال نشد', message);
    }
  };

  const handleMessagesScroll = () => {
    const el = messagesContainerRef.current;
    if (!el) return;
    const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottomBtn(distFromBottom > 180);
  };

  // ===========================================================================
  // VIEW B: ACTIVE CHAT THREAD (Instagram DM Chat Layout)
  // ===========================================================================
  if (activeThread) {
    const isRequestThread = activeThread.folder === 'requests';

    return (
      <div className="flex h-[calc(100dvh-64px)] flex-col bg-brand-bg">
        {messagingError && (
          <div
            role="alert"
            className="shrink-0 border-b border-status-amber/30 bg-status-amber/10 px-4 py-2 text-xs font-medium text-status-amber"
          >
            {messagingError}
          </div>
        )}
        {/* Sticky Chat Top Bar */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-ui-border bg-brand-surface px-3 py-2.5 shadow-[0_1px_3px_rgba(8,10,79,0.04)]">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveThreadId(null);
                setShowInfoModal(false);
                setShowAttachSheet(false);
              }}
              aria-label="بازگشت به فهرست گفتگوها"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] text-brand-primary hover:bg-ui-subtle"
            >
              <ArrowRight className="h-5 w-5" />
            </button>

            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
            >
              <div className="relative shrink-0">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-brand-surface">
                  {activeThread.peerInitials}
                </div>
                {activeThread.isOnline && (
                  <span
                    aria-label="آنلاین"
                    className="absolute bottom-0 end-0 h-3 w-3 rounded-full bg-status-green ring-2 ring-brand-surface"
                  />
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1">
                  <span className="truncate text-sm font-bold text-brand-primary">
                    {activeThread.peerFullName}
                  </span>
                  {activeThread.isVerified && (
                    <BadgeCheck className="h-4 w-4 shrink-0 text-status-blue" />
                  )}
                  {activeThread.isMuted && (
                    <BellOff className="h-3.5 w-3.5 shrink-0 text-status-gray" />
                  )}
                </div>
                <div className="truncate text-[11px] font-medium text-status-gray">
                  {activeThread.isOnline ? 'آنلاین' : activeThread.peerSubtitle}
                </div>
              </div>
            </button>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setShowAttachSheet((v) => !v)}
              title="ارسال پیشنهاد هم‌افزایی یا فعالیت"
              aria-label="ارسال هم‌افزایی یا فعالیت"
              className="flex h-11 w-11 items-center justify-center rounded-[12px] text-brand-primary hover:bg-ui-primary-soft"
            >
              <Handshake className="h-5 w-5 text-brand-gold" />
            </button>

            <button
              type="button"
              onClick={() => setShowInfoModal(true)}
              title="اطلاعات گفتگو"
              aria-label="اطلاعات گفتگو"
              className="flex h-11 w-11 items-center justify-center rounded-[12px] text-brand-primary hover:bg-ui-primary-soft"
            >
              <Info className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Message Stream */}
        <div
          ref={messagesContainerRef}
          onScroll={handleMessagesScroll}
          onClick={() => {
            if (reactionPickerMsgId) setReactionPickerMsgId(null);
          }}
          className="relative flex-1 overflow-y-auto px-3 py-4 space-y-1.5"
        >
          {/* Instagram-style Peer Profile Intro Card at top of thread */}
          <div className="mb-5 flex flex-col items-center text-center py-3 px-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-gradient text-lg font-bold text-brand-surface shadow-sm">
              {activeThread.peerInitials}
            </div>
            <div className="mt-2.5 flex items-center gap-1">
              <span className="text-sm font-bold text-brand-primary">
                {activeThread.peerFullName}
              </span>
              {activeThread.isVerified && (
                <BadgeCheck className="h-4 w-4 text-status-blue" />
              )}
            </div>
            <div className="text-[11px] font-medium text-status-gray">
              <bdi dir="ltr">@{activeThread.peerUsername}</bdi> · شبکه اشراق
            </div>
            <p className="mt-1 text-[11px] font-normal text-status-gray max-w-[280px]">
              {activeThread.peerSubtitle}
            </p>
            {onOpenExploreProfile && !activeThread.isGroup && (
              <button
                type="button"
                onClick={() => onOpenExploreProfile(activeThread.peerUsername)}
                className="mt-2.5 inline-flex min-h-[36px] items-center gap-1 rounded-[10px] border border-ui-border-strong bg-brand-surface px-3 text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
              >
                <span>مشاهده پروفایل کنشگر</span>
                <ExternalLink className="h-3 w-3" />
              </button>
            )}
          </div>

          {activeThread.messages.length === 0 ? (
            <div className="mx-auto max-w-[300px] rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface/80 p-4 text-center space-y-1.5">
              <MessageCircle className="mx-auto h-6 w-6 text-brand-tertiary" />
              <div className="text-xs font-bold text-brand-primary">
                شروع گفتگوی مستقیم
              </div>
              <p className="text-[11px] text-status-gray">
                پیام یا پیشنهاد هم‌افزایی خود را برای {activeThread.peerFullName} ارسال کنید.
              </p>
            </div>
          ) : (
            activeThread.messages.map((msg, idx) => {
              const prev = activeThread.messages[idx - 1];
              const next = activeThread.messages[idx + 1];
              const isMe = msg.sender === 'me';
              const samePrev = prev && prev.sender === msg.sender;
              const sameNext = next && next.sender === msg.sender;
              const isLastInGroup = !sameNext;
              const isLastOutgoing =
                isMe &&
                idx ===
                  activeThread.messages.reduce(
                    (lastIdx, m, i) => (m.sender === 'me' ? i : lastIdx),
                    -1
                  );

              // Instagram-style grouped bubble corner rounding in RTL
              const bubbleRadiusClass = isMe
                ? [
                    'rounded-[20px]',
                    samePrev ? 'rounded-ss-[6px]' : '',
                    sameNext ? 'rounded-es-[6px]' : '',
                  ].join(' ')
                : [
                    'rounded-[20px]',
                    samePrev ? 'rounded-se-[6px]' : '',
                    sameNext ? 'rounded-ee-[6px]' : '',
                  ].join(' ');

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isMe ? 'items-start' : 'items-end'} ${
                    !samePrev ? 'pt-2' : ''
                  }`}
                >
                  {/* Group participant name on first incoming group message */}
                  {activeThread.isGroup && !isMe && !samePrev && msg.senderName && (
                    <span className="mb-1 me-9 text-[10px] font-bold text-status-gray">
                      {msg.senderName}
                    </span>
                  )}

                  <div
                    className={`flex max-w-[84%] items-end gap-2 ${
                      isMe ? 'flex-row' : 'flex-row-reverse'
                    }`}
                  >
                    {/* Peer small avatar anchored to bottom of incoming message group */}
                    {!isMe && (
                      <div className="w-7 shrink-0">
                        {isLastInGroup && (
                          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-ui-primary-soft border border-ui-border text-[10px] font-bold text-brand-primary">
                            {activeThread.peerInitials}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="relative">
                      {/* Reaction Picker Floating Bar */}
                      {reactionPickerMsgId === msg.id && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`absolute -top-11 z-20 flex items-center gap-1 rounded-full border border-ui-border bg-brand-surface px-2 py-1 shadow-lg ${
                            isMe ? 'start-0' : 'end-0'
                          }`}
                        >
                          {REACTION_OPTIONS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              onClick={() => {
                                setDirectState((prevState) =>
                                  toggleMessageReaction(
                                    prevState,
                                    activeThread.id,
                                    msg.id,
                                    emoji,
                                    accountScopeKey
                                  )
                                );
                                setReactionPickerMsgId(null);
                              }}
                              className={`flex h-8 w-8 items-center justify-center rounded-full text-base transition-transform hover:scale-110 ${
                                msg.reaction === emoji ? 'bg-ui-primary-soft' : ''
                              }`}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      <div
                        onClick={(e) => {
                          e.stopPropagation();
                          setReactionPickerMsgId((curr) =>
                            curr === msg.id ? null : msg.id
                          );
                        }}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setReactionPickerMsgId((curr) =>
                              curr === msg.id ? null : msg.id
                            );
                          }
                        }}
                        title="برای واکنش لمس کنید"
                        className={`cursor-pointer px-3.5 py-2.5 text-xs leading-6 transition-opacity ${bubbleRadiusClass} ${
                          isMe
                            ? 'bg-brand-gradient text-brand-surface shadow-xs'
                            : 'border border-ui-border bg-brand-surface text-brand-text shadow-2xs'
                        }`}
                      >
                        {/* Embedded Structured Attachment Card */}
                        {msg.attachment && (
                          <div
                            className={`mb-2 rounded-[12px] border p-2.5 text-[11px] space-y-1 ${
                              isMe
                                ? 'border-brand-surface/25 bg-brand-surface/15 text-brand-surface'
                                : 'border-ui-border bg-ui-subtle text-brand-primary'
                            }`}
                          >
                            {msg.attachment.tag && (
                              <div
                                className={`text-[10px] font-bold ${
                                  isMe ? 'text-brand-gold-light' : 'text-brand-gold'
                                }`}
                              >
                                {msg.attachment.tag}
                              </div>
                            )}
                            <div className="font-bold leading-5">{msg.attachment.title}</div>
                            {msg.attachment.subtitle && (
                              <div
                                className={`text-[10px] leading-5 ${
                                  isMe ? 'text-brand-surface/85' : 'text-status-gray'
                                }`}
                              >
                                {msg.attachment.subtitle}
                              </div>
                            )}
                          </div>
                        )}

                        {msg.text && (
                          <p className="whitespace-pre-wrap break-words font-normal">
                            {msg.text}
                          </p>
                        )}
                      </div>

                      {/* Reaction Pill tucked at corner */}
                      {msg.reaction && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDirectState((prevState) =>
                              toggleMessageReaction(
                                prevState,
                                activeThread.id,
                                msg.id,
                                msg.reaction!,
                                accountScopeKey
                              )
                            );
                          }}
                          aria-label="حذف واکنش"
                          className={`-mt-2.5 relative z-10 inline-flex h-6 items-center justify-center rounded-full border border-ui-border bg-brand-surface px-1.5 text-xs shadow-xs ${
                            isMe ? 'ms-2' : 'me-2 float-end'
                          }`}
                        >
                          {msg.reaction}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Timestamp + Seen Status on last bubble in group */}
                  {isLastInGroup && (
                    <div
                      className={`mt-1 flex items-center gap-1 text-[10px] text-status-gray tabular-nums ${
                        isMe ? 'ps-1' : 'pe-9'
                      }`}
                    >
                      <span>{msg.createdAt}</span>
                      {isLastOutgoing && (
                        <span className="inline-flex items-center gap-0.5 text-brand-tertiary font-medium">
                          <CheckCheck className="h-3 w-3" />
                          <span>{msg.seen ? 'دیده شد' : 'ارسال شد'}</span>
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Scroll-to-Bottom Floating Button */}
        {showScrollBottomBtn && (
          <div className="relative">
            <button
              type="button"
              onClick={() => messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })}
              aria-label="رفتن به آخرین پیام"
              className="absolute -top-12 end-3 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-ui-border bg-brand-surface text-brand-primary shadow-md hover:bg-ui-subtle"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Message Request Consent Bar OR Active Composer */}
        {isRequestThread ? (
          <div className="shrink-0 border-t border-ui-border bg-brand-surface p-3.5 space-y-2.5">
            <div className="text-center text-xs font-medium text-brand-text">
              آیا درخواست گفتگوی مستقیم از{' '}
              <strong className="text-brand-primary">{activeThread.peerFullName}</strong> را
              می‌پذیرید؟
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleAcceptRequest(activeThread.id)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-brand-gradient px-3 text-xs font-bold text-brand-surface"
              >
                <Check className="h-4 w-4" />
                <span>پذیرش گفتگو</span>
              </button>
              <button
                type="button"
                onClick={() => handleDeleteThread(activeThread.id)}
                className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-status-red/40 bg-ui-red-soft px-3 text-xs font-bold text-status-red"
              >
                <Trash2 className="h-4 w-4" />
                <span>رد و حذف</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="shrink-0 border-t border-ui-border bg-brand-surface/95 backdrop-blur-md px-3 pt-2 pb-3 space-y-2">
            {/* Attach Activity / Synergy Drawer */}
            {showAttachSheet && (
              <div className="rounded-[14px] border border-ui-border bg-ui-subtle p-2.5 space-y-2 motion-enter">
                <div className="flex items-center justify-between text-[11px] font-bold text-brand-primary">
                  <span className="inline-flex items-center gap-1">
                    <Sparkles className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span>ارسال سریع کارت فعالیت یا هم‌افزایی</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowAttachSheet(false)}
                    className="text-status-gray hover:text-brand-primary"
                    aria-label="بستن منوی پیوست"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <div className="max-h-44 overflow-y-auto space-y-1.5">
                  {activity.profileCards.map((card) => (
                    <button
                      key={card.id}
                      type="button"
                      onClick={() =>
                        handleSendMessage('کارت فعالیت من در شبکه اشراق:', {
                          type: 'activity_card',
                          title: card.title,
                          subtitle: card.detectedRole || card.summary.slice(0, 70),
                          tag: 'کارت فعالیت',
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-brand-surface px-2.5 py-2 text-start hover:border-brand-primary/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-brand-primary">
                          {card.title}
                        </div>
                        <div className="truncate text-[10px] text-status-gray">
                          {card.detectedRole}
                        </div>
                      </div>
                      <Award className="h-4 w-4 shrink-0 text-brand-gold" />
                    </button>
                  ))}

                  {SYNERGY_QUICK_CARDS.map((syn) => (
                    <button
                      key={syn.title}
                      type="button"
                      onClick={() =>
                        handleSendMessage('پیشنهاد همکاری برای هم‌فکری در این محور:', {
                          type: 'synergy_invite',
                          title: syn.title,
                          subtitle: syn.subtitle,
                          tag: syn.tag,
                        })
                      }
                      className="flex w-full items-center justify-between gap-2 rounded-[10px] border border-ui-border bg-brand-surface px-2.5 py-2 text-start hover:border-brand-primary/40"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-brand-primary">
                          {syn.title}
                        </div>
                        <div className="truncate text-[10px] text-status-gray">
                          {syn.subtitle}
                        </div>
                      </div>
                      <Handshake className="h-4 w-4 shrink-0 text-brand-tertiary" />
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Quick-Reply Suggestion Chips (like Image 1) */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {QUICK_REPLIES.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => handleSendMessage(chip)}
                  className="shrink-0 whitespace-nowrap rounded-full border border-ui-border bg-brand-bg px-3 py-1 text-[11px] font-medium text-brand-primary hover:border-brand-primary/40 hover:bg-ui-primary-soft transition-colors"
                >
                  {chip}
                </button>
              ))}
            </div>

            {/* Rounded Instagram-style Composer Pill */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage(messageInput);
              }}
              className="flex items-center gap-1.5 rounded-[24px] border border-ui-border-strong bg-brand-surface p-1.5"
            >
              <button
                type="button"
                onClick={() => setShowAttachSheet((v) => !v)}
                aria-label="افزودن پیوست فعالیت یا هم‌افزایی"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-brand-surface transition-transform active:scale-95"
              >
                <Plus className="h-5 w-5" />
              </button>

              <input
                type="text"
                value={messageInput}
                onChange={(e) => setMessageInput(e.target.value)}
                placeholder="پیام خود را بنویسید..."
                aria-label="متن پیام دایرکت"
                className="min-h-[40px] flex-1 bg-transparent px-2 text-xs font-normal text-brand-text placeholder:text-status-gray/70 focus:outline-none"
              />

              {messageInput.trim() ? (
                <button
                  type="submit"
                  aria-label="ارسال پیام"
                  className="flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-brand-gradient px-4 text-xs font-bold text-brand-surface transition-transform active:scale-95"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>ارسال</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendMessage('❤️')}
                  aria-label="ارسال قلب"
                  title="ارسال قلب"
                  className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-brand-primary hover:bg-ui-subtle"
                >
                  <Heart className="h-5 w-5 text-status-red" />
                </button>
              )}
            </form>
          </div>
        )}

        {/* Thread Info Modal */}
        {showInfoModal && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
            role="dialog"
            aria-modal="true"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowInfoModal(false);
            }}
          >
            <div className="motion-modal w-full max-w-[400px] rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-brand-primary">اطلاعات گفتگو</h3>
                <button
                  type="button"
                  onClick={() => setShowInfoModal(false)}
                  aria-label="بستن"
                  className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="flex items-center gap-3 rounded-[14px] bg-ui-subtle p-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-sm font-bold text-brand-surface">
                  {activeThread.peerInitials}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className="truncate text-sm font-bold text-brand-primary">
                      {activeThread.peerFullName}
                    </span>
                    {activeThread.isVerified && (
                      <BadgeCheck className="h-4 w-4 text-status-blue" />
                    )}
                  </div>
                  <div className="text-xs text-status-gray">
                    <bdi dir="ltr">@{activeThread.peerUsername}</bdi>
                  </div>
                  {activeThread.peerGroup && (
                    <div className="mt-0.5 text-[11px] font-medium text-brand-tertiary truncate">
                      {activeThread.peerGroup}
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => handleTogglePin(activeThread.id)}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-[12px] border border-ui-border px-3.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                >
                  <span>
                    {activeThread.isPinned ? 'برداشتن سنجاق گفتگو' : 'سنجاق کردن در بالا'}
                  </span>
                  {activeThread.isPinned ? (
                    <PinOff className="h-4 w-4 text-brand-tertiary" />
                  ) : (
                    <Pin className="h-4 w-4 text-brand-tertiary" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleMute(activeThread.id)}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-[12px] border border-ui-border px-3.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                >
                  <span>
                    {activeThread.isMuted ? 'فعال‌سازی اعلان پیام‌ها' : 'بی‌صدا کردن اعلان‌ها'}
                  </span>
                  {activeThread.isMuted ? (
                    <Bell className="h-4 w-4 text-brand-tertiary" />
                  ) : (
                    <BellOff className="h-4 w-4 text-status-gray" />
                  )}
                </button>

                {onOpenExploreProfile && !activeThread.isGroup && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowInfoModal(false);
                      onOpenExploreProfile(activeThread.peerUsername);
                    }}
                    className="flex min-h-[46px] w-full items-center justify-between rounded-[12px] border border-ui-border px-3.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
                  >
                    <span>مشاهده صفحه کنشگر در اکسپلور</span>
                    <UserCheck className="h-4 w-4 text-brand-primary" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => handleDeleteThread(activeThread.id)}
                  className="flex min-h-[46px] w-full items-center justify-between rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 text-xs font-bold text-status-red"
                >
                  <span>حذف کامل گفتگو</span>
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // ===========================================================================
  // VIEW A: INBOX (Instagram Direct Inbox Layout)
  // ===========================================================================
  return (
    <div className="space-y-4">
      {messagingError && (
        <div
          role="alert"
          className="rounded-[14px] border border-status-amber/30 bg-status-amber/10 px-3 py-2.5 text-xs font-medium text-status-amber"
        >
          {messagingError}
        </div>
      )}
      {/* Top Inbox Header Bar (Username + Compose New Chat) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <h2 className="text-base font-bold text-brand-primary truncate">
            <bdi dir="ltr">@{myUsername}</bdi>
          </h2>
          <span className="text-[11px] font-medium text-status-gray">
            صندوق دایرکت
          </span>
        </div>

        <button
          type="button"
          onClick={() => setShowNewChatModal(true)}
          aria-label="شروع گفتگوی جدید"
          title="گفتگوی جدید"
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors"
        >
          <SquarePen className="h-4 w-4 text-brand-primary" />
          <span>پیام جدید</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="relative flex items-center">
        <Search
          className="pointer-events-none absolute start-3.5 h-4 w-4 text-status-gray"
          aria-hidden="true"
        />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="جستجو در گفتگوها و نام کنشگران..."
          aria-label="جستجو در پیام‌های دایرکت"
          className="min-h-[46px] w-full rounded-[14px] border border-ui-border-strong bg-brand-surface ps-10 pe-10 text-xs font-medium text-brand-text placeholder:text-status-gray/70"
        />
        {searchQuery && (
          <button
            type="button"
            onClick={() => setSearchQuery('')}
            aria-label="پاک کردن جستجو"
            className="absolute end-1 flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:text-brand-primary"
          >
            <X className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Horizontal Notes Strip (Instagram Notes Style) */}
      <section aria-label="یادداشت‌های کوتاه کنشگران" className="pt-1">
        <div className="flex items-start gap-3 overflow-x-auto pb-1.5 pt-6">
          {/* Own Note */}
          <button
            type="button"
            onClick={() => {
              setNoteDraft(directState.myNote);
              setShowNoteModal(true);
            }}
            className="relative flex w-[76px] shrink-0 flex-col items-center text-center group"
          >
            <div className="absolute -top-6 inset-x-0 mx-auto w-fit max-w-[82px] rounded-[12px] border border-ui-border bg-brand-surface px-2 py-1 text-[10px] font-medium text-brand-text shadow-xs line-clamp-2 leading-tight">
              {directState.myNote || 'یادداشت من...'}
            </div>
            <div className="relative mt-2">
              {socialMeta.avatarDataUrl ? (
                <img
                  src={socialMeta.avatarDataUrl}
                  alt="یادداشت من"
                  className="h-14 w-14 rounded-full object-cover border-2 border-ui-border-strong"
                />
              ) : (
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-ui-primary-soft border-2 border-ui-border-strong text-sm font-bold text-brand-primary">
                  {myInitials}
                </div>
              )}
              <span className="absolute -bottom-0.5 -end-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-brand-primary text-brand-surface ring-2 ring-brand-bg">
                <Plus className="h-3 w-3" />
              </span>
            </div>
            <span className="mt-1.5 w-full truncate text-[11px] font-medium text-status-gray">
              یادداشت شما
            </span>
          </button>

          {/* Peers' Notes */}
          {directState.notes.map((note) => (
            <button
              key={note.id}
              type="button"
              onClick={() => {
                setSelectedPeerNote(note);
                setNoteReplyText('');
              }}
              className="relative flex w-[76px] shrink-0 flex-col items-center text-center"
            >
              <div className="absolute -top-6 inset-x-0 mx-auto w-fit max-w-[86px] rounded-[12px] border border-ui-border bg-brand-surface px-2 py-1 text-[10px] font-medium text-brand-primary shadow-xs line-clamp-2 leading-tight">
                {note.text}
              </div>
              <div className="relative mt-2">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-brand-gradient text-sm font-bold text-brand-surface ring-2 ring-brand-surface">
                  {note.initials}
                </div>
                {note.isOnline && (
                  <span
                    aria-label="آنلاین"
                    className="absolute bottom-0 end-0 h-3.5 w-3.5 rounded-full bg-status-green ring-2 ring-brand-bg"
                  />
                )}
              </div>
              <span className="mt-1.5 w-full truncate text-[11px] font-medium text-brand-text">
                {note.fullName.split(' ').slice(0, 2).join(' ')}
              </span>
            </button>
          ))}
        </div>
      </section>

      {/* Segmented Tabs (Messages | Synergy & Groups | Requests) */}
      {!searchQuery.trim() && (
        <div
          role="tablist"
          aria-label="بخش‌های صندوق پیام"
          className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeFolder === 'primary'}
            onClick={() => setActiveFolder('primary')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-[10px] px-2 text-xs transition-colors tabular-nums ${
              activeFolder === 'primary'
                ? 'bg-brand-primary font-bold text-brand-surface'
                : 'font-medium text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span>پیام‌ها</span>
            {folderCounts.primaryUnread > 0 && (
              <span
                className={`text-[10px] font-bold ${
                  activeFolder === 'primary' ? 'text-brand-tertiary' : 'text-status-blue'
                }`}
              >
                ({toPersianDigits(folderCounts.primaryUnread)})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeFolder === 'synergy'}
            onClick={() => setActiveFolder('synergy')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-[10px] px-2 text-xs transition-colors tabular-nums ${
              activeFolder === 'synergy'
                ? 'bg-brand-primary font-bold text-brand-surface'
                : 'font-medium text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span className="truncate">هم‌افزایی</span>
            {folderCounts.synergyUnread > 0 && (
              <span
                className={`text-[10px] font-bold ${
                  activeFolder === 'synergy' ? 'text-brand-tertiary' : 'text-status-blue'
                }`}
              >
                ({toPersianDigits(folderCounts.synergyUnread)})
              </span>
            )}
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeFolder === 'requests'}
            onClick={() => setActiveFolder('requests')}
            className={`flex min-h-[40px] items-center justify-center gap-1 rounded-[10px] px-2 text-xs transition-colors tabular-nums ${
              activeFolder === 'requests'
                ? 'bg-brand-primary font-bold text-brand-surface'
                : 'font-medium text-brand-text hover:bg-ui-subtle'
            }`}
          >
            <span>درخواست‌ها</span>
            {folderCounts.requestsCount > 0 && (
              <span
                className={`text-[10px] font-bold ${
                  activeFolder === 'requests' ? 'text-brand-gold-light' : 'text-brand-gold'
                }`}
              >
                ({toPersianDigits(folderCounts.requestsCount)})
              </span>
            )}
          </button>
        </div>
      )}

      {/* Thread List */}
      <section aria-label="فهرست گفتگوها" className="space-y-1.5">
        {visibleThreads.length === 0 ? (
          <div className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-6 text-center space-y-2">
            <MessageCircle className="mx-auto h-7 w-7 text-brand-tertiary" />
            <div className="text-sm font-bold text-brand-primary">
              گفتگویی در این بخش وجود ندارد
            </div>
            <p className="text-xs font-normal text-status-gray">
              از دکمه «پیام جدید» می‌توانید با کنشگران شبکه اشراق گفتگوی مستقیم آغاز کنید.
            </p>
          </div>
        ) : (
          visibleThreads.map((thread) => {
            const lastMsg = thread.messages[thread.messages.length - 1];
            const previewText = lastMsg
              ? `${lastMsg.sender === 'me' ? 'شما: ' : ''}${
                  lastMsg.text || lastMsg.attachment?.title || 'پیام پیوست‌شده'
                }`
              : 'گفتگو آماده ارسال اولین پیام است';
            const isUnread = thread.unreadCount > 0;
            const isMenuOpen = menuThreadId === thread.id;

            return (
              <div
                key={thread.id}
                className="relative rounded-[16px] border border-ui-border bg-brand-surface transition-colors hover:border-brand-primary/35"
              >
                <div className="flex items-center gap-2.5 p-3">
                  {/* Main clickable thread area */}
                  <button
                    type="button"
                    onClick={() => handleOpenThread(thread)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-start"
                  >
                    {/* Avatar (or dual stacked avatar for group) */}
                    <div className="relative shrink-0">
                      {thread.isGroup ? (
                        <div className="relative h-13 w-13">
                          <div className="absolute top-0 end-0 flex h-9 w-9 items-center justify-center rounded-full bg-brand-gradient text-[11px] font-bold text-brand-surface ring-2 ring-brand-surface">
                            {thread.peerInitials}
                          </div>
                          <div className="absolute bottom-0 start-0 flex h-9 w-9 items-center justify-center rounded-full bg-brand-gold text-[11px] font-bold text-brand-surface ring-2 ring-brand-surface">
                            {thread.secondaryInitials || 'هم'}
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex h-13 w-13 items-center justify-center rounded-full bg-brand-gradient text-sm font-bold text-brand-surface">
                            {thread.peerInitials}
                          </div>
                          {thread.isOnline && (
                            <span
                              aria-label="آنلاین"
                              className="absolute bottom-0 end-0 h-3.5 w-3.5 rounded-full bg-status-green ring-2 ring-brand-surface"
                            />
                          )}
                        </>
                      )}
                    </div>

                    {/* Thread Info */}
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-center gap-1">
                        <span
                          className={`truncate text-sm ${
                            isUnread
                              ? 'font-bold text-brand-primary'
                              : 'font-bold text-brand-text'
                          }`}
                        >
                          {thread.peerFullName}
                        </span>
                        {thread.isVerified && (
                          <BadgeCheck className="h-4 w-4 shrink-0 text-status-blue" />
                        )}
                        {thread.isPinned && (
                          <Pin className="h-3.5 w-3.5 shrink-0 text-brand-gold" />
                        )}
                        {thread.isMuted && (
                          <BellOff className="h-3.5 w-3.5 shrink-0 text-status-gray" />
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 text-xs">
                        <span
                          className={`truncate ${
                            isUnread
                              ? 'font-bold text-brand-primary'
                              : 'font-normal text-status-gray'
                          }`}
                        >
                          {previewText}
                        </span>
                        <span aria-hidden="true" className="text-status-gray shrink-0">
                          ·
                        </span>
                        <span className="shrink-0 text-[11px] font-normal text-status-gray tabular-nums">
                          {thread.updatedAtLabel}
                        </span>
                      </div>
                    </div>
                  </button>

                  {/* End Controls: Unread Dot + More Menu Trigger */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    {isUnread && (
                      <span
                        title={`${toPersianDigits(thread.unreadCount)} پیام خوانده‌نشده`}
                        className="h-2.5 w-2.5 rounded-full bg-status-blue"
                      />
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setMenuThreadId((curr) => (curr === thread.id ? null : thread.id))
                      }
                      aria-label={`گزینه‌های گفتگوی ${thread.peerFullName}`}
                      className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary"
                    >
                      <MoreHorizontal className="h-5 w-5" />
                    </button>
                  </div>
                </div>

                {/* Inline Pin / Mute / Unread / Delete Action Bar (like Image 3) */}
                {isMenuOpen && (
                  <div className="grid grid-cols-4 gap-1 border-t border-ui-border bg-ui-subtle p-1.5 rounded-b-[16px] motion-enter">
                    <button
                      type="button"
                      onClick={() => handleTogglePin(thread.id)}
                      className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-brand-surface px-1 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                    >
                      {thread.isPinned ? (
                        <PinOff className="h-3.5 w-3.5 text-brand-gold" />
                      ) : (
                        <Pin className="h-3.5 w-3.5 text-brand-primary" />
                      )}
                      <span>{thread.isPinned ? 'برداشتن سنجاق' : 'سنجاق'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleMute(thread.id)}
                      className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-brand-surface px-1 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                    >
                      {thread.isMuted ? (
                        <Bell className="h-3.5 w-3.5 text-brand-tertiary" />
                      ) : (
                        <BellOff className="h-3.5 w-3.5 text-status-gray" />
                      )}
                      <span>{thread.isMuted ? 'باصدا' : 'بی‌صدا'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleUnread(thread.id)}
                      className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-brand-surface px-1 text-[10px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                    >
                      <MessageCircle className="h-3.5 w-3.5 text-status-blue" />
                      <span>{isUnread ? 'خوانده‌شد' : 'خوانده‌نشده'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteThread(thread.id)}
                      className="flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-[10px] bg-ui-red-soft px-1 text-[10px] font-bold text-status-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      <span>حذف</span>
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </section>

      {/* New Chat Modal */}
      {showNewChatModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNewChatModal(false);
          }}
        >
          <div className="motion-modal flex max-h-[82dvh] w-full max-w-[418px] flex-col rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
            <div className="flex items-center justify-between border-b border-ui-border px-4 py-3">
              <h3 className="text-sm font-bold text-brand-primary">شروع گفتگوی جدید</h3>
              <button
                type="button"
                onClick={() => setShowNewChatModal(false)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-3 border-b border-ui-border">
              <div className="relative flex items-center">
                <Search className="pointer-events-none absolute start-3 h-4 w-4 text-status-gray" />
                <input
                  type="search"
                  value={newChatSearch}
                  onChange={(e) => setNewChatSearch(e.target.value)}
                  placeholder="جستجوی نام یا شناسه کنشگر..."
                  className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong bg-ui-subtle ps-9 pe-3 text-xs text-brand-text"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {communityContacts.map((contact) => (
                <button
                  key={contact.username}
                  type="button"
                  onClick={() => handleStartChatWithPeer(contact)}
                  className="flex w-full items-center gap-3 rounded-[12px] border border-ui-border bg-brand-surface p-2.5 text-start hover:border-brand-primary/40 hover:bg-ui-subtle"
                >
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-brand-surface">
                    {contact.initials}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span className="truncate text-xs font-bold text-brand-primary">
                        {contact.fullName}
                      </span>
                      {contact.isVerified && (
                        <BadgeCheck className="h-3.5 w-3.5 shrink-0 text-status-blue" />
                      )}
                    </div>
                    <div className="truncate text-[11px] text-status-gray">
                      <bdi dir="ltr">@{contact.username}</bdi> · {contact.subtitle}
                    </div>
                  </div>
                  <Users className="h-4 w-4 shrink-0 text-brand-tertiary" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Own Note Composer Modal */}
      {showNoteModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowNoteModal(false);
          }}
        >
          <div className="motion-modal w-full max-w-[400px] rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-brand-primary">یادداشت کوتاه من</h3>
              <button
                type="button"
                onClick={() => setShowNoteModal(false)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMyNote} className="space-y-3">
              <input
                type="text"
                maxLength={60}
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="مثلاً: آماده هم‌افزایی در پویش جدید..."
                className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
              />
              <div className="flex items-center justify-between text-[11px] text-status-gray tabular-nums">
                <span>در بالای صندوق دایرکت برای همکاران نمایش داده می‌شود</span>
                <span>{toPersianDigits(noteDraft.length)} / ۶۰</span>
              </div>
              <div className="flex gap-2">
                {directState.myNote && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = saveDirectState(
                        { ...directState, myNote: '' },
                        accountScopeKey
                      );
                      setDirectState(next);
                      setShowNoteModal(false);
                      onNotify('info', 'یادداشت شما حذف شد');
                    }}
                    className="min-h-[46px] rounded-[12px] border border-status-red/40 bg-ui-red-soft px-3.5 text-xs font-bold text-status-red"
                  >
                    حذف یادداشت
                  </button>
                )}
                <button
                  type="submit"
                  className="flex min-h-[46px] flex-1 items-center justify-center rounded-[12px] bg-brand-gradient px-4 text-xs font-bold text-brand-surface"
                >
                  انتشار یادداشت
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Peer Note Reply Modal */}
      {selectedPeerNote && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedPeerNote(null);
          }}
        >
          <div className="motion-modal w-full max-w-[400px] rounded-[20px] border border-ui-border bg-brand-surface p-4 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-brand-gradient text-xs font-bold text-brand-surface">
                  {selectedPeerNote.initials}
                </div>
                <div>
                  <div className="text-xs font-bold text-brand-primary">
                    {selectedPeerNote.fullName}
                  </div>
                  <div className="text-[10px] text-status-gray">
                    یادداشت · {selectedPeerNote.updatedAtLabel}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPeerNote(null)}
                aria-label="بستن"
                className="flex h-10 w-10 items-center justify-center rounded-[10px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="rounded-[14px] border border-ui-border bg-ui-subtle p-3 text-xs font-medium text-brand-primary">
              «{selectedPeerNote.text}»
            </div>

            <form onSubmit={handleSendNoteReply} className="space-y-2.5">
              <input
                type="text"
                value={noteReplyText}
                onChange={(e) => setNoteReplyText(e.target.value)}
                placeholder={`پاسخ به یادداشت ${selectedPeerNote.fullName}...`}
                className="min-h-[46px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
              />
              <button
                type="submit"
                disabled={!noteReplyText.trim()}
                className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-xs font-bold text-brand-surface disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                <span>ارسال پاسخ در دایرکت</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
