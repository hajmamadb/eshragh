import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  ChevronDown,
  CircleCheck,
  Clock3,
  Info,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Trash2,
  TriangleAlert,
  X,
} from 'lucide-react';
import {
  dismissSystemAnnouncement,
  fetchSystemAnnouncements,
  markSystemAnnouncementRead,
} from '../../services/announcements.service';
import {
  dismissRenewalNotificationInDb,
  fetchRenewalNotificationsFromDb,
  markRenewalNotificationReadInDb,
} from '../../services/state-sync.service';
import type { ActivityRenewalNotification } from '../../types/admin';
import type { SystemAnnouncement } from '../../types/notifications';
import type { UserProfile } from '../../types/user';
import { toPersianDigits } from '../../lib/normalization';
import type { MobileNavTab } from './MobileAppShell';

interface NotificationCenterProps {
  user: UserProfile | null;
  unreadDirectCount: number;
  onSelectTab: (tab: MobileNavTab) => void;
  onOpenNotifications?: () => void;
}

type NotificationSource = 'announcement' | 'renewal' | 'direct';
type NotificationTone = 'info' | 'success' | 'warning';
type NotificationFilter = 'all' | 'unread';

interface PanelPosition {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export function calculateNotificationPanelPosition(input: {
  containerLeft: number;
  containerTop: number;
  frameLeft: number;
  frameRight: number;
  frameBottom: number;
  triggerRight: number;
  triggerBottom: number;
  viewportHeight: number;
}): PanelPosition {
  const width = Math.max(0, Math.min(424, input.frameRight - input.frameLeft - 24));
  const minLeft = input.frameLeft + 12;
  const maxLeft = Math.max(minLeft, input.frameRight - 12 - width);
  const left = Math.max(
    minLeft,
    Math.min(input.triggerRight - width, maxLeft)
  );
  const top = input.triggerBottom + 8;
  const bottom = Math.min(input.viewportHeight, input.frameBottom);
  const maxHeight = Math.max(0, Math.min(590, bottom - top - 12));
  return {
    left: left - input.containerLeft,
    top: top - input.containerTop,
    width,
    maxHeight,
  };
}

interface CenterNotification {
  id: string;
  source: NotificationSource;
  title: string;
  description: string;
  createdAt: string;
  read: boolean;
  tone: NotificationTone;
  announcement?: SystemAnnouncement;
  renewal?: ActivityRenewalNotification;
}

const renewalTitles: Record<ActivityRenewalNotification['notificationType'], string> = {
  initial_grant: 'ثبت ارزیابی مهارت',
  pre_expiry_reminder: 'یادآوری پایان اعتبار مهارت',
  renewal_confirmed: 'تمدید مهارت ثبت شد',
  activity_closed: 'به‌روزرسانی وضعیت فعالیت',
  role_confirmed: 'نقش با موفقیت ثبت شد',
};

function formatRelativeTime(value: string): string {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return '';
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return 'همین حالا';
  if (seconds < 3600) return `${toPersianDigits(Math.floor(seconds / 60))} دقیقه پیش`;
  if (seconds < 86_400) return `${toPersianDigits(Math.floor(seconds / 3600))} ساعت پیش`;
  if (seconds < 604_800) return `${toPersianDigits(Math.floor(seconds / 86_400))} روز پیش`;
  return new Date(timestamp).toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function getDateGroup(value: string): 'today' | 'yesterday' | 'older' {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'older';
  const today = new Date();
  const startOfToday = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const difference = startOfToday.getTime() - startOfDate.getTime();
  if (difference <= 0) return 'today';
  if (difference <= 86_400_000) return 'yesterday';
  return 'older';
}

function getToneClasses(tone: NotificationTone) {
  if (tone === 'success') {
    return {
      icon: 'bg-emerald-100 text-emerald-700',
      badge: 'bg-emerald-50 text-emerald-700',
      Icon: CircleCheck,
    };
  }
  if (tone === 'warning') {
    return {
      icon: 'bg-amber-100 text-amber-800',
      badge: 'bg-amber-50 text-amber-800',
      Icon: TriangleAlert,
    };
  }
  return {
    icon: 'bg-ui-primary-soft text-brand-primary',
    badge: 'bg-brand-primary/10 text-brand-primary',
    Icon: Info,
  };
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  user,
  unreadDirectCount,
  onSelectTab,
  onOpenNotifications,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [filter, setFilter] = useState<NotificationFilter>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [renewalNotifications, setRenewalNotifications] = useState<
    ActivityRenewalNotification[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [panelPosition, setPanelPosition] = useState<PanelPosition | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();

  const refresh = useCallback(async () => {
    if (!user) {
      setAnnouncements([]);
      setRenewalNotifications([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [systemMessages, activityMessages] = await Promise.all([
        fetchSystemAnnouncements(user.id).then(
          (announcements) => ({ announcements }),
          (cause: unknown) => ({ cause })
        ),
        fetchRenewalNotificationsFromDb({
          userId: user.id,
          phone: user.phone,
          limit: 30,
        }),
      ]);
      if ('announcements' in systemMessages) {
        setAnnouncements(systemMessages.announcements);
      } else {
        setError(
          systemMessages.cause instanceof Error
            ? systemMessages.cause.message
            : 'دریافت پیام‌های سامانه انجام نشد.'
        );
      }
      setRenewalNotifications(
        activityMessages.filter((notification) => notification.actionStatus !== 'dismissed')
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'دریافت اعلان‌ها انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    if (!user) return;
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [refresh, user]);

  useEffect(() => {
    if (!isOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !panelRef.current?.contains(event.target) &&
        !triggerRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
        triggerRef.current?.focus();
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;
    const updatePanelPosition = () => {
      const container = containerRef.current;
      const trigger = triggerRef.current;
      if (!container || !trigger) return;

      const containerRect = container.getBoundingClientRect();
      const triggerRect = trigger.getBoundingClientRect();
      const frame = container.closest('.mobile-app-frame');
      const frameRect = frame?.getBoundingClientRect();
      setPanelPosition(calculateNotificationPanelPosition({
        containerLeft: containerRect.left,
        containerTop: containerRect.top,
        frameLeft: frameRect?.left ?? 0,
        frameRight: frameRect?.right ?? window.innerWidth,
        frameBottom: frameRect?.bottom ?? window.innerHeight,
        triggerRight: triggerRect.right,
        triggerBottom: triggerRect.bottom,
        viewportHeight: window.innerHeight,
      }));
    };

    updatePanelPosition();
    window.addEventListener('resize', updatePanelPosition);
    window.addEventListener('scroll', updatePanelPosition, true);
    return () => {
      window.removeEventListener('resize', updatePanelPosition);
      window.removeEventListener('scroll', updatePanelPosition, true);
    };
  }, [isOpen]);

  const items = useMemo<CenterNotification[]>(() => {
    const systemItems: CenterNotification[] = announcements.map((announcement) => ({
      id: `announcement:${announcement.id}`,
      source: 'announcement',
      title: announcement.title,
      description: announcement.body,
      createdAt: announcement.createdAt,
      read: Boolean(announcement.isRead),
      tone: 'info',
      announcement,
    }));
    const renewalItems: CenterNotification[] = renewalNotifications.map((notification) => {
      const needsAction =
        notification.requiresAction && notification.actionStatus === 'pending';
      const tone: NotificationTone =
        notification.notificationType === 'renewal_confirmed'
          ? 'success'
          : needsAction
          ? 'warning'
          : 'info';
      return {
        id: `renewal:${notification.id}`,
        source: 'renewal',
        title: renewalTitles[notification.notificationType] || 'رویداد سامانه',
        description: notification.messageFa,
        createdAt: notification.createdAt,
        read: notification.actionStatus !== 'pending',
        tone,
        renewal: notification,
      };
    });
    const directItems: CenterNotification[] =
      unreadDirectCount > 0
        ? [
            {
              id: 'direct:unread',
              source: 'direct',
              title: 'پیام‌های دایرکت',
              description: `${toPersianDigits(unreadDirectCount)} پیام خوانده‌نشده در صندوق دایرکت دارید.`,
              createdAt: new Date().toISOString(),
              read: false,
              tone: 'info',
            },
          ]
        : [];
    return [...directItems, ...systemItems, ...renewalItems].sort(
      (left, right) =>
        new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime()
    );
  }, [announcements, renewalNotifications, unreadDirectCount]);

  const unreadCount =
    announcements.filter((announcement) => !announcement.isRead).length +
    renewalNotifications.filter(
      (notification) => notification.actionStatus === 'pending'
    ).length +
    unreadDirectCount;
  const visibleItems =
    filter === 'unread' ? items.filter((item) => !item.read) : items;
  const groupedItems = {
    today: visibleItems.filter((item) => getDateGroup(item.createdAt) === 'today'),
    yesterday: visibleItems.filter((item) => getDateGroup(item.createdAt) === 'yesterday'),
    older: visibleItems.filter((item) => getDateGroup(item.createdAt) === 'older'),
  };
  const unreadAnnouncements = announcements.filter((announcement) => !announcement.isRead);
  const unreadRenewalNotifications = renewalNotifications.filter(
    (notification) =>
      !notification.requiresAction && notification.actionStatus === 'pending'
  );
  const readItems = items.filter((item) => item.read && item.source !== 'direct');

  const closePanel = () => {
    setIsOpen(false);
    triggerRef.current?.focus();
  };

  const openTab = (tab: MobileNavTab) => {
    setIsOpen(false);
    onSelectTab(tab);
  };

  const handleMarkRead = async (item: CenterNotification) => {
    if (!user || item.read) return;
    try {
      if (item.source === 'announcement' && item.announcement) {
        await markSystemAnnouncementRead(item.announcement.id, user.id);
        setAnnouncements((previous) =>
          previous.map((announcement) =>
            announcement.id === item.announcement?.id
              ? { ...announcement, isRead: true }
              : announcement
          )
        );
      } else if (item.source === 'renewal' && item.renewal) {
        if (item.renewal.requiresAction) return;
        const marked = await markRenewalNotificationReadInDb(item.renewal.id);
        if (!marked) throw new Error('ثبت خواندن اعلان انجام نشد؛ دوباره تلاش کنید.');
        setRenewalNotifications((previous) =>
          previous.map((notification) =>
            notification.id === item.renewal?.id
              ? { ...notification, actionStatus: 'confirmed_yes' }
              : notification
          )
        );
      }
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت وضعیت خواندن پیام انجام نشد.');
    }
  };

  const handleMarkAllRead = async () => {
    if (
      !user ||
      (unreadAnnouncements.length === 0 && unreadRenewalNotifications.length === 0)
    ) return;
    try {
      await Promise.all(
        [
          ...unreadAnnouncements.map((announcement) =>
            markSystemAnnouncementRead(announcement.id, user.id)
          ),
          ...unreadRenewalNotifications.map(async (notification) => {
            const marked = await markRenewalNotificationReadInDb(notification.id);
            if (!marked) throw new Error('خواندن همهٔ اعلان‌ها انجام نشد.');
          }),
        ]
      );
      const readIds = new Set(unreadAnnouncements.map((announcement) => announcement.id));
      const readRenewalIds = new Set(
        unreadRenewalNotifications.map((notification) => notification.id)
      );
      setAnnouncements((previous) =>
        previous.map((announcement) =>
          readIds.has(announcement.id) ? { ...announcement, isRead: true } : announcement
        )
      );
      setRenewalNotifications((previous) =>
        previous.map((notification) =>
          readRenewalIds.has(notification.id)
            ? { ...notification, actionStatus: 'confirmed_yes' }
            : notification
        )
      );
      setError('');
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'خواندن همهٔ پیام‌ها انجام نشد.';
      await refresh();
      setError(message);
    }
  };

  const handleDismiss = async (item: CenterNotification) => {
    try {
      if (item.source === 'announcement' && item.announcement) {
        await dismissSystemAnnouncement(item.announcement.id);
        setAnnouncements((previous) =>
          previous.filter((announcement) => announcement.id !== item.announcement?.id)
        );
      } else if (item.source === 'renewal' && item.renewal) {
        const dismissed = await dismissRenewalNotificationInDb(item.renewal.id);
        if (!dismissed) throw new Error('حذف رویداد انجام نشد؛ دوباره تلاش کنید.');
        setRenewalNotifications((previous) =>
          previous.filter((notification) => notification.id !== item.renewal?.id)
        );
      }
      setExpandedId(null);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حذف اعلان انجام نشد.');
    }
  };

  const handleClearRead = async () => {
    if (readItems.length === 0) return;
    try {
      await Promise.all(
        readItems.map(async (item) => {
          if (item.source === 'announcement' && item.announcement) {
            await dismissSystemAnnouncement(item.announcement.id);
          } else if (item.source === 'renewal' && item.renewal) {
            const dismissed = await dismissRenewalNotificationInDb(item.renewal.id);
            if (!dismissed) throw new Error('پاک‌سازی رویدادها کامل نشد.');
          }
        })
      );
      const announcementIds = new Set(
        readItems
          .filter((item) => item.source === 'announcement')
          .map((item) => item.announcement?.id)
          .filter((id): id is string => Boolean(id))
      );
      const renewalIds = new Set(
        readItems
          .filter((item) => item.source === 'renewal')
          .map((item) => item.renewal?.id)
          .filter((id): id is string => Boolean(id))
      );
      setAnnouncements((previous) =>
        previous.filter((announcement) => !announcementIds.has(announcement.id))
      );
      setRenewalNotifications((previous) =>
        previous.filter((notification) => !renewalIds.has(notification.id))
      );
      setExpandedId(null);
      setError('');
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : 'پاک‌سازی اعلان‌های خوانده‌شده انجام نشد.';
      await refresh();
      setError(message);
    }
  };

  const renderItem = (item: CenterNotification) => {
    const tone = getToneClasses(item.tone);
    const Icon =
      item.source === 'announcement'
        ? Megaphone
        : item.source === 'renewal'
        ? CalendarClock
        : MessageCircle;
    const isExpanded = expandedId === item.id;
    const needsAction =
      item.renewal?.requiresAction && item.renewal.actionStatus === 'pending';
    const motionTransition = reducedMotion
      ? { duration: 0 }
      : { type: 'spring' as const, stiffness: 420, damping: 34 };

    return (
      <motion.article
        key={item.id}
        layout={!reducedMotion}
        initial={reducedMotion ? false : { opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, height: 0 }}
        transition={motionTransition}
        className={`overflow-hidden rounded-2xl border p-3 transition-colors ${
          item.read
            ? 'border-ui-border bg-brand-surface'
            : 'border-brand-primary/20 bg-ui-primary-soft/70'
        }`}
      >
        <button
          type="button"
          onClick={() => setExpandedId((current) => (current === item.id ? null : item.id))}
          aria-expanded={isExpanded}
          aria-controls={`notification-details-${item.id}`}
          className="flex w-full min-w-0 items-center gap-3 text-start"
        >
          <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${tone.icon}`}>
            <Icon className="h-[18px] w-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-2">
              <span className="truncate text-xs font-extrabold text-brand-text">
                {item.title}
              </span>
              {!item.read && (
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[9px] font-bold ${tone.badge}`}>
                  جدید
                </span>
              )}
            </span>
            <span className="mt-1 block truncate text-[11px] leading-5 text-status-gray">
              {item.description}
            </span>
          </span>
          <span className="flex shrink-0 flex-col items-center gap-1 text-[9px] text-status-gray">
            <span>{formatRelativeTime(item.createdAt)}</span>
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform duration-200 ${
                isExpanded ? 'rotate-180' : ''
              } motion-reduce:transition-none`}
            />
          </span>
        </button>

        <AnimatePresence initial={false}>
          {isExpanded && (
            <motion.div
              id={`notification-details-${item.id}`}
              initial={reducedMotion ? false : { opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0 }}
              transition={motionTransition}
              className="overflow-hidden"
            >
              <div className="ms-[52px] border-t border-ui-border/80 pt-3">
                <p className="whitespace-pre-wrap break-words text-xs leading-6 text-status-gray">
                  {item.description}
                </p>
                {item.renewal?.activityTitle && (
                  <p className="mt-2 text-[10px] font-bold text-brand-tertiary">
                    فعالیت: {item.renewal.activityTitle}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {item.source === 'announcement' &&
                    item.announcement &&
                    !item.read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(item)}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-brand-primary px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-brand-primary/90"
                      >
                        <Check className="h-3.5 w-3.5" />
                        خواندم
                      </button>
                    )}
                  {item.source === 'renewal' &&
                    item.renewal &&
                    !item.renewal.requiresAction &&
                    !item.read && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(item)}
                        className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-brand-primary px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-brand-primary/90"
                      >
                        <Check className="h-3.5 w-3.5" />
                        خواندم
                      </button>
                    )}
                  {item.source === 'direct' && (
                    <button
                      type="button"
                      onClick={() => openTab('direct')}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-brand-primary px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-brand-primary/90"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      رفتن به دایرکت
                    </button>
                  )}
                  {needsAction && (
                    <button
                      type="button"
                      onClick={() => openTab('my-page')}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-amber-700 px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-amber-800"
                    >
                      پیگیری و پاسخ
                    </button>
                  )}
                  {item.source !== 'direct' && (
                    <button
                      type="button"
                      onClick={() => void handleDismiss(item)}
                      aria-label={`حذف اعلان ${item.title}`}
                      className="inline-flex min-h-8 items-center gap-1.5 rounded-lg px-2.5 text-[10px] font-bold text-status-gray transition-colors hover:bg-rose-50 hover:text-rose-700"
                    >
                      <X className="h-3.5 w-3.5" />
                      حذف اعلان
                    </button>
                  )}
                  {item.read && (
                    <span className="ms-auto inline-flex items-center gap-1 text-[10px] text-status-gray">
                      <CheckCheck className="h-3.5 w-3.5 text-emerald-600" />
                      خوانده‌شده
                    </span>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.article>
    );
  };

  const tabClass = (selected: boolean) =>
    `inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-xl px-2 text-[11px] font-bold transition-colors ${
      selected
        ? 'bg-brand-primary text-white shadow-sm'
        : 'text-status-gray hover:bg-ui-subtle hover:text-brand-primary'
    }`;

  const hasNotifications = visibleItems.length > 0;
  const motionTransition = reducedMotion
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 380, damping: 30 };

  return (
    <div ref={containerRef} className="relative" dir="rtl">
      <motion.button
        ref={triggerRef}
        type="button"
        onClick={() => {
          setIsOpen((open) => !open);
          if (!isOpen) void refresh();
        }}
        aria-label={`مرکز اعلان‌ها${unreadCount ? `، ${unreadCount} خوانده‌نشده` : ''}`}
        aria-expanded={isOpen}
        aria-controls="mobile-notification-center"
        title="مرکز اعلان‌ها و پیام‌های سامانه"
        className="relative flex h-12 w-12 items-center justify-center rounded-[12px] text-brand-surface transition-colors duration-200 hover:bg-brand-surface/15 active:scale-[0.97] motion-reduce:transition-none"
        whileTap={reducedMotion ? undefined : { scale: 0.96 }}
      >
        <motion.span
          animate={{ rotate: isOpen ? -12 : 0 }}
          transition={motionTransition}
          className="inline-flex"
        >
          <Bell className="h-5 w-5" />
        </motion.span>
        <AnimatePresence>
          {unreadCount > 0 && (
            <motion.span
              key={unreadCount}
              initial={reducedMotion ? false : { opacity: 0, scale: 0.6, y: -3 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={reducedMotion ? { opacity: 0 } : { opacity: 0, scale: 0.7 }}
              transition={motionTransition}
              aria-hidden="true"
              className="absolute end-1 top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full border border-brand-primary/30 bg-brand-gold px-1 text-[9px] font-extrabold leading-none text-brand-primary shadow-sm"
            >
              {unreadCount > 99 ? '۹۹+' : toPersianDigits(unreadCount)}
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <motion.section
            ref={panelRef}
            id="mobile-notification-center"
            role="dialog"
            aria-label="مرکز اعلان‌ها و پیام‌ها"
            initial={reducedMotion ? false : { opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reducedMotion ? { opacity: 0 } : { opacity: 0, y: -6, scale: 0.98 }}
            transition={motionTransition}
            style={
              panelPosition
                ? {
                    left: panelPosition.left,
                    top: panelPosition.top,
                    width: panelPosition.width,
                    maxHeight: panelPosition.maxHeight,
                  }
                : undefined
            }
            className="absolute z-50 flex flex-col overflow-hidden rounded-[22px] border border-ui-border bg-brand-surface text-brand-text shadow-[0_20px_60px_rgba(8,10,79,0.2)]"
          >
            <header className="bg-brand-gradient px-4 pb-4 pt-4 text-brand-surface">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/20">
                    <Bell className="h-5 w-5" />
                  </span>
                  <div className="min-w-0">
                    <h2 className="truncate text-sm font-extrabold">مرکز اعلان‌ها</h2>
                    <p className="mt-0.5 text-[10px] text-white/75">
                      پیام‌های مدیریت، رویدادها و دایرکت
                    </p>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void refresh()}
                    aria-label="بروزرسانی اعلان‌ها"
                    title="بروزرسانی"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-white/90 transition-colors hover:bg-white/15"
                  >
                    <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={closePanel}
                    aria-label="بستن مرکز اعلان‌ها"
                    className="flex h-9 w-9 items-center justify-center rounded-xl text-white/90 transition-colors hover:bg-white/15"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <div
                className="mt-3 flex items-center justify-between gap-2"
                aria-live="polite"
                aria-atomic="true"
              >
                <p className="text-[11px] text-white/85">
                  {unreadCount
                    ? `${toPersianDigits(unreadCount)} اعلان خوانده‌نشده`
                    : 'همهٔ اعلان‌ها بررسی شده‌اند'}
                </p>
                {unreadAnnouncements.length + unreadRenewalNotifications.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleMarkAllRead()}
                    className="inline-flex min-h-8 items-center gap-1.5 rounded-lg bg-white/15 px-2.5 text-[10px] font-bold text-white transition-colors hover:bg-white/25"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    <span className="max-[380px]:hidden">خواندن همهٔ پیام‌ها</span>
                    <span className="hidden max-[380px]:inline">خواندن همه</span>
                  </button>
                )}
              </div>
            </header>

            <div className="flex items-center gap-1 border-b border-ui-border bg-brand-surface px-3 py-2">
              <button
                type="button"
                onClick={() => setFilter('all')}
                aria-pressed={filter === 'all'}
                className={tabClass(filter === 'all')}
              >
                همه
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[9px]">
                  {toPersianDigits(items.length)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setFilter('unread')}
                aria-pressed={filter === 'unread'}
                className={tabClass(filter === 'unread')}
              >
                خوانده‌نشده
                <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[9px]">
                  {toPersianDigits(unreadCount)}
                </span>
              </button>
              <button
                type="button"
                onClick={() => void handleClearRead()}
                disabled={readItems.length === 0}
                aria-label="پاک‌سازی اعلان‌های خوانده‌شده"
                title="پاک‌سازی خوانده‌شده‌ها"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-status-gray transition-colors hover:bg-rose-50 hover:text-rose-700 disabled:cursor-not-allowed disabled:opacity-35"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>

            {error && (
              <div className="mx-3 mt-3 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2.5 text-[11px] leading-5 text-rose-800">
                <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <p role="alert" className="min-w-0 flex-1">{error}</p>
                <button
                  type="button"
                  onClick={() => setError('')}
                  aria-label="بستن پیام خطا"
                  className="rounded p-0.5 hover:bg-rose-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-3 pt-2">
              {loading && items.length === 0 ? (
                <div className="space-y-2 py-2" aria-label="در حال دریافت اعلان‌ها">
                  {[0, 1, 2].map((index) => (
                    <div
                      key={index}
                      className="flex animate-pulse items-center gap-3 rounded-2xl border border-ui-border p-3"
                    >
                      <span className="h-10 w-10 rounded-xl bg-ui-subtle" />
                      <span className="flex-1 space-y-2">
                        <span className="block h-3 w-2/3 rounded bg-ui-subtle" />
                        <span className="block h-2.5 w-full rounded bg-ui-subtle" />
                      </span>
                    </div>
                  ))}
                </div>
              ) : !hasNotifications ? (
                <div className="flex min-h-52 flex-col items-center justify-center px-6 text-center">
                  <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-ui-primary-soft text-brand-primary">
                    {filter === 'unread' ? (
                      <CheckCheck className="h-7 w-7" />
                    ) : (
                      <Bell className="h-7 w-7" />
                    )}
                  </span>
                  <h3 className="mt-4 text-sm font-extrabold text-brand-primary">
                    {filter === 'unread' ? 'اعلان خوانده‌نشده‌ای ندارید' : 'صندوق اعلان خالی است'}
                  </h3>
                  <p className="mt-1 max-w-[16rem] text-[11px] leading-5 text-status-gray">
                    {filter === 'unread'
                      ? 'وقتی پیام تازه‌ای برسد، اینجا نمایش داده می‌شود.'
                      : 'پیام‌های مدیریت و رویدادهای مهم سامانه در این بخش قرار می‌گیرند.'}
                  </p>
                </div>
              ) : (
                <div className="space-y-4 pt-1">
                  {([
                    ['today', 'امروز'],
                    ['yesterday', 'دیروز'],
                    ['older', 'قدیمی‌تر'],
                  ] as const).map(([group, label]) => {
                    const groupItems = groupedItems[group];
                    if (groupItems.length === 0) return null;
                    return (
                      <section key={group} aria-label={`اعلان‌های ${label}`} className="space-y-2">
                        <h3 className="flex items-center gap-2 px-1 text-[10px] font-extrabold text-status-gray">
                          <Clock3 className="h-3.5 w-3.5 text-brand-tertiary" />
                          {label}
                          <span className="h-px flex-1 bg-ui-border" />
                        </h3>
                        <div className="space-y-2">
                          <AnimatePresence initial={false}>
                            {groupItems.map((item) => renderItem(item))}
                          </AnimatePresence>
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            </div>

            {onOpenNotifications && (
              <div className="border-t border-ui-border bg-ui-subtle/60 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsOpen(false);
                    onOpenNotifications();
                  }}
                  className="flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[11px] bg-brand-primary px-3 text-xs font-bold text-white hover:opacity-95 transition-opacity"
                >
                  <Megaphone className="h-3.5 w-3.5" />
                  <span>مشاهده صفحه کامل اطلاعیه‌ها، پیام‌ها و پشتیبانی</span>
                </button>
              </div>
            )}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
};
