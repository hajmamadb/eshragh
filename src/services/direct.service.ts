import { COMMUNITY_EXPLORE_ACTIVITIES } from '../data/explore-activities';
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

function createInitialNotes(): DirectNote[] {
  return [
    {
      id: 'note-mahdi',
      username: 'mahdi_tabyin',
      fullName: 'سید محمدمهدی حسینی',
      initials: 'مح',
      text: 'در حال تدوین رشته‌پست پاسخ به شبهات دانشجویی',
      updatedAtLabel: '۲۰ دقیقه پیش',
      isOnline: true,
    },
    {
      id: 'note-zahra',
      username: 'zahra_noornegar',
      fullName: 'زهرا سادات موسوی',
      initials: 'زم',
      text: 'آماده همکاری در طراحی پوستر پویش‌های فرهنگی',
      updatedAtLabel: '۱ ساعت پیش',
      isOnline: true,
    },
    {
      id: 'note-alireza',
      username: 'alireza_ravaq',
      fullName: 'علیرضا کریمی',
      initials: 'عک',
      text: 'اپیزود جدید پادکست رواق امشب منتشر می‌شود',
      updatedAtLabel: '۲ ساعت پیش',
      isOnline: false,
    },
    {
      id: 'note-mehdi-dev',
      username: 'mehdi_dev_media',
      fullName: 'مهدی رضاییان',
      initials: 'مر',
      text: 'تست ابزار رصد کانال‌های ایتا و بله',
      updatedAtLabel: '۳ ساعت پیش',
      isOnline: true,
    },
    {
      id: 'note-fatemeh',
      username: 'fatemeh_khanevadeh',
      fullName: 'فاطمه طاهری',
      initials: 'فط',
      text: 'جمع‌بندی محتوای کارگاه خانواده و آرامش',
      updatedAtLabel: '۵ ساعت پیش',
      isOnline: false,
    },
  ];
}

function createInitialThreads(): DirectThread[] {
  const now = Date.now();
  const min = 60 * 1000;
  const hour = 60 * min;

  return [
    {
      id: 'thread-mahdi_tabyin',
      peerUsername: 'mahdi_tabyin',
      peerFullName: 'سید محمدمهدی حسینی',
      peerInitials: 'مح',
      peerSubtitle: 'تولیدکننده محتوای دینی · قرارگاه تبیین معارف',
      peerGroup: 'قرارگاه محتوایی تبیین معارف',
      isVerified: true,
      isOnline: true,
      folder: 'primary',
      isPinned: true,
      unreadCount: 2,
      updatedAtLabel: '۱۲ دقیقه پیش',
      updatedAtMs: now - 12 * min,
      messages: [
        {
          id: 'm-101',
          sender: 'peer',
          text: 'سلام وقت بخیر، فعالیت‌های اخیر شما در شبکه اشراق خیلی منظم و اثرگذار بود.',
          createdAt: '۱۰:۱۴',
          timestampMs: now - 45 * min,
        },
        {
          id: 'm-102',
          sender: 'me',
          text: 'سلام و عرض ادب، لطف دارید جناب حسینی. محتوای تبیینی شما در ایتا هم بسیار دقیق است.',
          createdAt: '۱۰:۱۸',
          timestampMs: now - 40 * min,
          reaction: '❤️',
          seen: true,
        },
        {
          id: 'm-103',
          sender: 'peer',
          text: 'برای پویش هفته آینده در دانشگاه‌ها دنبال چند تولیدکننده محتوای همراه هستیم.',
          createdAt: '۱۰:۳۲',
          timestampMs: now - 15 * min,
        },
        {
          id: 'm-104',
          sender: 'peer',
          text: 'اگر فرصت دارید محورهای پیشنهادی رو اینجا هم‌فکری کنیم.',
          createdAt: '۱۰:۳۳',
          timestampMs: now - 12 * min,
          attachment: {
            type: 'synergy_invite',
            title: 'پیشنهاد هم‌افزایی: پویش معارف دانشجویی',
            subtitle: 'تولید ۵ ویدئوی یک‌دقیقه‌ای مشترک در ایتا و روبیکا',
            tag: 'هم‌افزایی رسانه‌ای',
          },
        },
      ],
    },
    {
      id: 'thread-zahra_noornegar',
      peerUsername: 'zahra_noornegar',
      peerFullName: 'زهرا سادات موسوی',
      peerInitials: 'زم',
      peerSubtitle: 'طراح گرافیک و موشن‌گرافی · استودیو نورنگار',
      peerGroup: 'استودیو گرافیک و موشن نورنگار',
      isVerified: true,
      isOnline: true,
      folder: 'primary',
      isPinned: false,
      unreadCount: 0,
      updatedAtLabel: '۱ ساعت پیش',
      updatedAtMs: now - 1 * hour,
      messages: [
        {
          id: 'm-201',
          sender: 'me',
          text: 'سلام خانم موسوی، فایل سناریوی پویش جدید رو آماده کردیم برای طراحی موشن‌پوستر.',
          createdAt: '۰۹:۲۰',
          timestampMs: now - 2 * hour,
        },
        {
          id: 'm-202',
          sender: 'peer',
          text: 'سلام وقت بخیر، بسیار عالی! پالت رنگ و ابعاد خروجی برای ایتا رو برام بفرستید لطفاً.',
          createdAt: '۰۹:۴۵',
          timestampMs: now - 1 * hour,
          reaction: '👍',
        },
      ],
    },
    {
      id: 'thread-group-synergy',
      peerUsername: 'synergy_tabyin_group',
      peerFullName: 'کارگروه هم‌افزایی تولید محتوا',
      peerInitials: 'کح',
      secondaryInitials: 'من',
      peerSubtitle: 'گروه هم‌افزایی · ۴ عضو فعال',
      peerGroup: 'شبکه هم‌افزایی پویش‌های رسانه‌ای',
      isVerified: true,
      isOnline: true,
      isGroup: true,
      folder: 'synergy',
      isPinned: true,
      unreadCount: 1,
      updatedAtLabel: '۲ ساعت پیش',
      updatedAtMs: now - 2 * hour,
      messages: [
        {
          id: 'm-301',
          sender: 'peer',
          senderName: 'محمدصادق نبوی',
          text: 'سلام به همه همراهان کارگروه؛ تقویم انتشار هماهنگ دهه کرامت در جدول زیر نهایی شد.',
          createdAt: '۰۸:۵۰',
          timestampMs: now - 3 * hour,
        },
        {
          id: 'm-302',
          sender: 'me',
          text: 'سپاسگزارم، سهم تولید کلیپ‌های تبیینی رو تیم ما تقبل می‌کنه.',
          createdAt: '۰۹:۰۵',
          timestampMs: now - 2.5 * hour,
          seen: true,
        },
        {
          id: 'm-303',
          sender: 'peer',
          senderName: 'علیرضا کریمی',
          text: 'ما هم بخش روایت صوتی و پادکست کوتاه این پویش رو آماده می‌کنیم.',
          createdAt: '۰۹:۱۸',
          timestampMs: now - 2 * hour,
        },
      ],
    },
    {
      id: 'thread-mehdi_dev_media',
      peerUsername: 'mehdi_dev_media',
      peerFullName: 'مهدی رضاییان',
      peerInitials: 'مر',
      peerSubtitle: 'توسعه‌دهنده وب و ربات پیام‌رسان',
      peerGroup: 'تیم فناوری‌های رسانه‌ای فجر',
      isVerified: true,
      isOnline: false,
      folder: 'primary',
      unreadCount: 0,
      updatedAtLabel: 'دیروز',
      updatedAtMs: now - 20 * hour,
      messages: [
        {
          id: 'm-401',
          sender: 'peer',
          text: 'بات دریافت نظرات مخاطبان در ایتا روی سرور مستقر شد و آماده آزمایش هست.',
          createdAt: 'دیروز',
          timestampMs: now - 22 * hour,
        },
        {
          id: 'm-402',
          sender: 'me',
          text: 'دست‌مریزاد، فردا لینک کانال رو براتون ارسال می‌کنم تا متصل کنیم.',
          createdAt: 'دیروز',
          timestampMs: now - 20 * hour,
          seen: true,
        },
      ],
    },
    {
      id: 'thread-hossein_docfilm',
      peerUsername: 'hossein_docfilm',
      peerFullName: 'حسین جعفری',
      peerInitials: 'حج',
      peerSubtitle: 'کارگردان مستند · روایت پیشرفت',
      peerGroup: 'گروه مستندسازی روایت پیشرفت',
      isVerified: true,
      isOnline: false,
      folder: 'requests',
      unreadCount: 1,
      updatedAtLabel: '۳ ساعت پیش',
      updatedAtMs: now - 3 * hour,
      messages: [
        {
          id: 'm-501',
          sender: 'peer',
          text: 'سلام و احترام، در حال ساخت یک مستند کوتاه درباره فعالان رسانه‌ای مردمی هستیم؛ مایل به گفت‌وگو و هم‌افزایی هستید؟',
          createdAt: '۰۸:۱۰',
          timestampMs: now - 3 * hour,
        },
      ],
    },
    {
      id: 'thread-narjes_baghche',
      peerUsername: 'narjes_baghche',
      peerFullName: 'نرجس خاتون اکبری',
      peerInitials: 'نا',
      peerSubtitle: 'قصه‌گو و تصویرساز کودک و نوجوان',
      peerGroup: 'کارگاه قصه و تصویر باغچه نور',
      isVerified: false,
      isOnline: true,
      folder: 'requests',
      unreadCount: 1,
      updatedAtLabel: 'دیروز',
      updatedAtMs: now - 26 * hour,
      messages: [
        {
          id: 'm-601',
          sender: 'peer',
          text: 'سلام، برای مجموعه داستان‌های صوتی نوجوانان دنبال گوینده و همکار تدوین هستیم. خوشحال می‌شم کارهاتون رو ببینم.',
          createdAt: 'دیروز',
          timestampMs: now - 26 * hour,
        },
      ],
    },
  ];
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

  // Keep reference helpers reachable only if explicitly imported; new phone accounts start completely empty
  void createInitialNotes;
  void createInitialThreads;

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

  // Look up rich metadata from community activities if available
  const communityMatch = COMMUNITY_EXPLORE_ACTIVITIES.find(
    (item) => item.ownerUsername.toLowerCase() === peer.username.toLowerCase()
  );

  const newThread: DirectThread = {
    id: `thread-${peer.username}-${Date.now()}`,
    peerUsername: peer.username,
    peerFullName: peer.fullName || communityMatch?.ownerFullName || peer.username,
    peerInitials: peer.initials || communityMatch?.ownerInitials || 'کا',
    peerSubtitle:
      peer.subtitle ||
      (communityMatch
        ? `${communityMatch.card.detectedRole} · ${communityMatch.ownerCity}`
        : 'کنشگر شبکه اشراق'),
    peerGroup: peer.groupName || communityMatch?.ownerGroup,
    isVerified:
      peer.isVerified ??
      (communityMatch
        ? communityMatch.card.environments.some((e) => e.verificationStatus === 'verified')
        : false),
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
