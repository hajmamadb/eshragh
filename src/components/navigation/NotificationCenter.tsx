import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  Check,
  Clock3,
  MessageCircle,
  Megaphone,
  X,
} from 'lucide-react';
import {
  fetchSystemAnnouncements,
  markSystemAnnouncementRead,
} from '../../services/announcements.service';
import { fetchRenewalNotificationsFromDb } from '../../services/state-sync.service';
import { ActivityRenewalNotification } from '../../types/admin';
import { SystemAnnouncement } from '../../types/notifications';
import { UserProfile } from '../../types/user';
import { toPersianDigits } from '../../lib/normalization';
import type { MobileNavTab } from './MobileAppShell';

interface NotificationCenterProps {
  user: UserProfile | null;
  unreadDirectCount: number;
  onSelectTab: (tab: MobileNavTab) => void;
}

const renewalTitles: Record<ActivityRenewalNotification['notificationType'], string> = {
  initial_grant: 'پیام مدیریت: ثبت ارزیابی مهارت',
  pre_expiry_reminder: 'یادآوری سامانه: پایان اعتبار مهارت',
  renewal_confirmed: 'پیام مدیریت: تمدید مهارت ثبت شد',
  activity_closed: 'به‌روزرسانی سامانه: وضعیت فعالیت',
};

function formatAnnouncementDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('fa-IR', {
    dateStyle: 'short',
    timeStyle: 'short',
  });
}

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  user,
  unreadDirectCount,
  onSelectTab,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [renewalNotifications, setRenewalNotifications] = useState<
    ActivityRenewalNotification[]
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
        fetchSystemAnnouncements(user.id),
        fetchRenewalNotificationsFromDb({
          userId: user.id,
          phone: user.phone,
          limit: 30,
        }),
      ]);
      setAnnouncements(systemMessages);
      setRenewalNotifications(activityMessages);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'دریافت اعلان‌ها انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 60_000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const unreadCount =
    announcements.filter((announcement) => !announcement.isRead).length +
    renewalNotifications.filter(
      (notification) =>
        notification.requiresAction && notification.actionStatus === 'pending'
    ).length +
    unreadDirectCount;

  const handleMarkRead = async (announcement: SystemAnnouncement) => {
    if (!user || announcement.isRead) return;
    try {
      await markSystemAnnouncementRead(announcement.id, user.id);
      setAnnouncements((previous) =>
        previous.map((item) =>
          item.id === announcement.id ? { ...item, isRead: true } : item
        )
      );
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'ثبت وضعیت خواندن پیام انجام نشد.');
    }
  };

  const openTab = (tab: MobileNavTab) => {
    setIsOpen(false);
    onSelectTab(tab);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => {
          setIsOpen((open) => !open);
          if (!isOpen) void refresh();
        }}
        aria-label={`اعلان‌ها و پیام‌ها${unreadCount ? `، ${unreadCount} خوانده‌نشده` : ''}`}
        aria-expanded={isOpen}
        aria-controls="mobile-notification-center"
        title="اعلان‌ها و پیام‌های سامانه و مدیریت"
        className="relative flex h-12 w-12 items-center justify-center rounded-[12px] text-brand-surface transition-transform duration-200 hover:bg-brand-surface/15 active:scale-[0.97]"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute end-1 top-1 flex min-h-4 min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] font-bold leading-none text-white">
            {unreadCount > 99 ? '۹۹+' : toPersianDigits(unreadCount)}
          </span>
        )}
      </button>

      {isOpen && (
        <section
          id="mobile-notification-center"
          role="dialog"
          aria-label="اعلان‌ها و پیام‌های سامانه و مدیریت"
          className="absolute end-0 top-[calc(100%+0.5rem)] z-50 max-h-[min(75dvh,38rem)] w-[min(23rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-ui-border bg-brand-surface text-brand-text shadow-xl"
        >
          <header className="flex items-center justify-between gap-3 border-b border-ui-border px-4 py-3">
            <div>
              <h2 className="text-sm font-bold text-brand-primary">اعلان‌ها و پیام‌ها</h2>
              <p className="mt-0.5 text-[11px] text-status-gray">
                پیام‌های مدیریت و رویدادهای سامانه
              </p>
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void refresh()}
                aria-label="بروزرسانی اعلان‌ها"
                title="بروزرسانی"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-status-gray hover:bg-ui-subtle"
              >
                <Clock3 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="بستن اعلان‌ها"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <div className="max-h-[calc(min(75dvh,38rem)-4rem)] space-y-4 overflow-y-auto p-3">
            {error && (
              <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs leading-5 text-rose-700">
                {error}
              </p>
            )}

            {unreadDirectCount > 0 && (
              <button
                type="button"
                onClick={() => openTab('direct')}
                className="flex w-full items-center gap-3 rounded-xl border border-brand-primary/15 bg-ui-primary-soft p-3 text-start"
              >
                <MessageCircle className="h-5 w-5 shrink-0 text-brand-primary" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-brand-primary">پیام‌های مستقیم</span>
                  <span className="mt-1 block text-[11px] text-status-gray">
                    {toPersianDigits(unreadDirectCount)} پیام خوانده‌نشده
                  </span>
                </span>
                <span className="text-xs font-bold text-brand-primary">مشاهده</span>
              </button>
            )}

            <section aria-label="پیام‌های مدیریت" className="space-y-2">
              <h3 className="flex items-center gap-2 px-1 text-xs font-bold text-brand-primary">
                <Megaphone className="h-4 w-4" />
                پیام‌های مدیریت
              </h3>
              {announcements.length === 0 ? (
                <p className="rounded-xl bg-ui-subtle px-3 py-3 text-xs text-status-gray">
                  {loading ? 'در حال دریافت پیام‌ها…' : 'پیام مدیریتی جدیدی ثبت نشده است.'}
                </p>
              ) : (
                announcements.map((announcement) => (
                  <article
                    key={announcement.id}
                    className={`rounded-xl border p-3 ${
                      announcement.isRead
                        ? 'border-ui-border bg-brand-surface'
                        : 'border-brand-primary/20 bg-ui-primary-soft'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="text-xs font-bold leading-5 text-brand-text">
                        {announcement.title}
                      </h4>
                      {!announcement.isRead && (
                        <span className="shrink-0 rounded-full bg-brand-primary px-2 py-0.5 text-[10px] font-bold text-white">
                          جدید
                        </span>
                      )}
                    </div>
                    <p className="mt-1 whitespace-pre-wrap text-xs leading-6 text-status-gray">
                      {announcement.body}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-status-gray">
                      <span>{announcement.createdBy || 'مدیر سامانه'}</span>
                      <span>{formatAnnouncementDate(announcement.createdAt)}</span>
                    </div>
                    {!announcement.isRead && (
                      <button
                        type="button"
                        onClick={() => void handleMarkRead(announcement)}
                        className="mt-2 inline-flex min-h-8 items-center gap-1 rounded-lg px-2 text-[11px] font-bold text-brand-primary hover:bg-brand-primary/5"
                      >
                        <Check className="h-3.5 w-3.5" />
                        خواندم
                      </button>
                    )}
                  </article>
                ))
              )}
            </section>

            <section aria-label="رویدادهای سامانه و رسیدگی مدیریت" className="space-y-2">
              <h3 className="flex items-center gap-2 px-1 text-xs font-bold text-brand-primary">
                <Bell className="h-4 w-4" />
                رویدادهای سامانه و رسیدگی مدیریت
              </h3>
              {renewalNotifications.length === 0 ? (
                <p className="rounded-xl bg-ui-subtle px-3 py-3 text-xs text-status-gray">
                  رویداد تازه‌ای برای نمایش وجود ندارد.
                </p>
              ) : (
                renewalNotifications.slice(0, 15).map((notification) => {
                  const needsAction =
                    notification.requiresAction &&
                    notification.actionStatus === 'pending';
                  return (
                    <article
                      key={notification.id}
                      className="rounded-xl border border-ui-border p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <h4 className="text-xs font-bold leading-5 text-brand-text">
                          {renewalTitles[notification.notificationType] ||
                            'رویداد سامانه'}
                        </h4>
                        {needsAction && (
                          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                            نیازمند پیگیری
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-xs leading-6 text-status-gray">
                        {notification.messageFa}
                      </p>
                      <div className="mt-2 flex items-center justify-between gap-2 text-[10px] text-status-gray">
                        <span>{notification.activityTitle}</span>
                        <span>{formatAnnouncementDate(notification.createdAt)}</span>
                      </div>
                      {needsAction && (
                        <button
                          type="button"
                          onClick={() => openTab('my-page')}
                          className="mt-2 min-h-8 rounded-lg px-2 text-[11px] font-bold text-brand-primary hover:bg-brand-primary/5"
                        >
                          پیگیری و پاسخ
                        </button>
                      )}
                    </article>
                  );
                })
              )}
            </section>

            {loading && announcements.length > 0 && (
              <p className="text-center text-[10px] text-status-gray">در حال بروزرسانی…</p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
