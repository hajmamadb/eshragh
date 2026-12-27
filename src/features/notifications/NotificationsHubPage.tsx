import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  Check,
  CheckCheck,
  CircleCheck,
  Clock3,
  Headphones,
  Loader2,
  Megaphone,
  MessageCircle,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import {
  dismissSystemAnnouncement,
  fetchSystemAnnouncements,
  markSystemAnnouncementRead,
} from '../../services/announcements.service';
import { smartDossierService } from '../../services/smart-dossier.service';
import {
  dismissRenewalNotificationInDb,
  fetchRenewalNotificationsFromDb,
  markRenewalNotificationReadInDb,
} from '../../services/state-sync.service';
import { toPersianDigits } from '../../lib/normalization';
import type { ActivityRenewalNotification } from '../../types/admin';
import type { FeedbackReportItem, FeedbackReportStatus } from '../../types/feedback';
import type { SystemAnnouncement } from '../../types/notifications';
import type { DossierNotificationRecord } from '../../types/smart-dossier';
import type { UserProfile } from '../../types/user';

interface NotificationsHubPageProps {
  user: UserProfile | null;
  unreadDirectCount?: number;
  onOpenDirect: () => void;
  onNavigatePath: (path: string) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

type HubTab = 'all' | 'announcements' | 'verification' | 'support';
type ReadFilter = 'all' | 'unread';

interface UnifiedNotificationItem {
  id: string;
  rawId: string;
  category: 'announcements' | 'verification';
  sourceLabel: string;
  tone: 'info' | 'success' | 'warning';
  title: string;
  body: string;
  createdAt: string;
  read: boolean;
  actionUrl?: string;
  actionLabel?: string;
  kind: 'announcement' | 'dossier' | 'renewal';
  highlighted?: boolean;
}

const RENEWAL_TITLES: Record<ActivityRenewalNotification['notificationType'], string> = {
  initial_grant: 'ثبت ارزیابی مهارت',
  pre_expiry_reminder: 'یادآوری پایان اعتبار مهارت',
  renewal_confirmed: 'تمدید مهارت ثبت شد',
  activity_closed: 'به‌روزرسانی وضعیت فعالیت',
  role_confirmed: 'تأیید نهایی نقش',
};

const SUPPORT_STATUS_META: Record<
  FeedbackReportStatus,
  { label: string; badgeClass: string }
> = {
  new: { label: 'در انتظار بررسی', badgeClass: 'bg-sky-50 text-sky-700 border-sky-200' },
  in_review: { label: 'در حال بررسی', badgeClass: 'bg-amber-50 text-amber-800 border-amber-200' },
  in_progress: { label: 'در دست پیگیری', badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
  resolved: { label: 'پاسخ داده‌شده / حل‌شده', badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
  rejected: { label: 'ردشده', badgeClass: 'bg-rose-50 text-rose-700 border-rose-200' },
};

function formatRelativeFa(value: string): string {
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'همین حالا';
  if (diffSec < 3600) return `${toPersianDigits(Math.floor(diffSec / 60))} دقیقه پیش`;
  if (diffSec < 86_400) return `${toPersianDigits(Math.floor(diffSec / 3600))} ساعت پیش`;
  if (diffSec < 604_800) return `${toPersianDigits(Math.floor(diffSec / 86_400))} روز پیش`;
  return new Date(ts).toLocaleDateString('fa-IR', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export const NotificationsHubPage: React.FC<NotificationsHubPageProps> = ({
  user,
  unreadDirectCount = 0,
  onOpenDirect,
  onNavigatePath,
  onNotify,
}) => {
  const initialParams = useMemo(() => {
    if (typeof window === 'undefined') return { announcementId: null as string | null, tab: 'all' as HubTab };
    const sp = new URLSearchParams(window.location.search);
    const announcementId = sp.get('announcement');
    const rawTab = sp.get('tab');
    const tab: HubTab =
      rawTab === 'announcements' || rawTab === 'verification' || rawTab === 'support'
        ? rawTab
        : announcementId
          ? 'announcements'
          : 'all';
    return { announcementId, tab };
  }, []);

  const [activeTab, setActiveTab] = useState<HubTab>(initialParams.tab);
  const [readFilter, setReadFilter] = useState<ReadFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [highlightedAnnouncementId, setHighlightedAnnouncementId] = useState<string | null>(
    initialParams.announcementId
  );

  const [announcements, setAnnouncements] = useState<SystemAnnouncement[]>([]);
  const [dossierNotifs, setDossierNotifs] = useState<DossierNotificationRecord[]>([]);
  const [renewalNotifs, setRenewalNotifs] = useState<ActivityRenewalNotification[]>([]);
  const [supportTickets, setSupportTickets] = useState<FeedbackReportItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Support ticket composer
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');
  const [isSendingSupport, setIsSendingSupport] = useState(false);

  const loadAll = useCallback(async () => {
    if (!user) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [annRes, dossierRes, renewalRes, supportRes] = await Promise.allSettled([
        fetchSystemAnnouncements(user.id),
        smartDossierService.listNotifications(),
        fetchRenewalNotificationsFromDb({ userId: user.id, phone: user.phone, limit: 50 }),
        fetch('/api/feedback/mine', { credentials: 'include', cache: 'no-store' }).then(
          async (r) => {
            if (!r.ok) return [] as FeedbackReportItem[];
            const d = (await r.json().catch(() => ({}))) as { reports?: FeedbackReportItem[] };
            return Array.isArray(d.reports) ? d.reports : [];
          }
        ),
      ]);

      if (annRes.status === 'fulfilled') setAnnouncements(annRes.value);
      if (dossierRes.status === 'fulfilled') {
        setDossierNotifs(dossierRes.value.filter((n) => !n.dismissedAt));
      }
      if (renewalRes.status === 'fulfilled') {
        setRenewalNotifs(renewalRes.value.filter((n) => n.actionStatus !== 'dismissed'));
      }
      if (supportRes.status === 'fulfilled') setSupportTickets(supportRes.value);

      if (annRes.status === 'rejected' && dossierRes.status === 'rejected') {
        setError('دریافت اطلاعیه‌ها و پیام‌ها با خطا مواجه شد. لطفاً دوباره تلاش کنید.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در بارگذاری اطلاعیه‌ها.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // Auto-mark deep-linked announcement as read once loaded
  useEffect(() => {
    if (!highlightedAnnouncementId || !user) return;
    const found = announcements.find((a) => a.id === highlightedAnnouncementId);
    if (found && !found.isRead) {
      void markSystemAnnouncementRead(found.id, user.id)
        .then(() => {
          setAnnouncements((prev) =>
            prev.map((a) => (a.id === found.id ? { ...a, isRead: true } : a))
          );
        })
        .catch(() => {});
    }
  }, [announcements, highlightedAnnouncementId, user]);

  const unifiedItems = useMemo<UnifiedNotificationItem[]>(() => {
    const list: UnifiedNotificationItem[] = [];

    for (const a of announcements) {
      list.push({
        id: `ann:${a.id}`,
        rawId: a.id,
        category: 'announcements',
        sourceLabel: 'اطلاعیه سامانه',
        tone: 'info',
        title: a.title,
        body: a.body,
        createdAt: a.createdAt,
        read: Boolean(a.isRead),
        kind: 'announcement',
        highlighted: highlightedAnnouncementId === a.id,
      });
    }

    for (const d of dossierNotifs) {
      const tone: UnifiedNotificationItem['tone'] =
        d.eventKind === 'item_verified' ||
        d.eventKind === 'verification_points_awarded' ||
        d.eventKind === 'amin_history_calculated'
          ? 'success'
          : d.eventKind === 'needs_document' ||
              d.eventKind === 'needs_revision' ||
              d.eventKind === 'item_rejected'
            ? 'warning'
            : 'info';
      list.push({
        id: `dos:${d.id}`,
        rawId: d.id,
        category: 'verification',
        sourceLabel: 'پرونده احراز هوشمند',
        tone,
        title: d.title,
        body: d.message,
        createdAt: d.createdAt,
        read: Boolean(d.readAt),
        actionUrl: d.actionUrl || undefined,
        actionLabel:
          d.eventKind === 'needs_document'
            ? 'بارگذاری مدرک'
            : d.eventKind === 'needs_revision'
              ? 'اصلاح اطلاعات'
              : 'مشاهده جزئیات',
        kind: 'dossier',
      });
    }

    for (const r of renewalNotifs) {
      const isActionable =
        r.notificationType === 'pre_expiry_reminder' && r.actionStatus === 'pending';
      const tone: UnifiedNotificationItem['tone'] =
        r.notificationType === 'role_confirmed' || r.notificationType === 'renewal_confirmed'
          ? 'success'
          : isActionable
            ? 'warning'
            : 'info';
      list.push({
        id: `ren:${r.id}`,
        rawId: r.id,
        category: 'verification',
        sourceLabel: r.notificationType === 'role_confirmed' ? 'تأیید نقش' : 'اعتبار مهارت',
        tone,
        title: RENEWAL_TITLES[r.notificationType] || 'اعلان مهارت',
        body: r.messageFa,
        createdAt: r.createdAt,
        read: r.actionStatus !== 'pending',
        actionUrl:
          r.notificationType === 'role_confirmed'
            ? '/my-page'
            : `/my-page?renewalCard=${encodeURIComponent(r.cardId)}&renewalItem=${encodeURIComponent(r.itemId)}`,
        actionLabel: isActionable ? 'پاسخ و تمدید اعتبار' : 'مشاهده در صفحه من',
        kind: 'renewal',
      });
    }

    return list.sort((a, b) => {
      if (a.highlighted && !b.highlighted) return -1;
      if (!a.highlighted && b.highlighted) return 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [announcements, dossierNotifs, highlightedAnnouncementId, renewalNotifs]);

  const unreadAnnouncementsCount = announcements.filter((a) => !a.isRead).length;
  const unreadVerificationCount =
    dossierNotifs.filter((d) => !d.readAt).length +
    renewalNotifs.filter((r) => r.actionStatus === 'pending').length;
  const totalUnread = unreadAnnouncementsCount + unreadVerificationCount + unreadDirectCount;

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return unifiedItems.filter((item) => {
      if (activeTab === 'announcements' && item.category !== 'announcements') return false;
      if (activeTab === 'verification' && item.category !== 'verification') return false;
      if (readFilter === 'unread' && item.read) return false;
      if (q) {
        const hay = `${item.title} ${item.body} ${item.sourceLabel}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [activeTab, readFilter, searchQuery, unifiedItems]);

  const handleMarkRead = async (item: UnifiedNotificationItem) => {
    if (!user || item.read || busyId) return;
    setBusyId(item.id);
    try {
      if (item.kind === 'announcement') {
        await markSystemAnnouncementRead(item.rawId, user.id);
        setAnnouncements((prev) =>
          prev.map((a) => (a.id === item.rawId ? { ...a, isRead: true } : a))
        );
      } else if (item.kind === 'dossier') {
        await smartDossierService.markNotificationRead(item.rawId);
        setDossierNotifs((prev) =>
          prev.map((d) =>
            d.id === item.rawId ? { ...d, readAt: new Date().toISOString() } : d
          )
        );
      } else if (item.kind === 'renewal') {
        await markRenewalNotificationReadInDb(item.rawId);
        setRenewalNotifs((prev) =>
          prev.map((r) =>
            r.id === item.rawId ? { ...r, actionStatus: 'confirmed_yes' } : r
          )
        );
      }
    } catch {
      onNotify('error', 'خطا در ثبت وضعیت خوانده‌شده');
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (item: UnifiedNotificationItem) => {
    if (!user || busyId) return;
    setBusyId(item.id);
    try {
      if (item.kind === 'announcement') {
        await dismissSystemAnnouncement(item.rawId);
        setAnnouncements((prev) => prev.filter((a) => a.id !== item.rawId));
        if (highlightedAnnouncementId === item.rawId) setHighlightedAnnouncementId(null);
      } else if (item.kind === 'dossier') {
        await fetch(`/api/smart-dossier/notifications/${encodeURIComponent(item.rawId)}/dismiss`, {
          method: 'POST',
          credentials: 'include',
        });
        setDossierNotifs((prev) => prev.filter((d) => d.id !== item.rawId));
      } else if (item.kind === 'renewal') {
        await dismissRenewalNotificationInDb(item.rawId);
        setRenewalNotifs((prev) => prev.filter((r) => r.id !== item.rawId));
      }
      onNotify('info', 'اعلان از فهرست شما بسته شد');
    } catch {
      onNotify('error', 'خطا در بستن اعلان');
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    if (!user) return;
    const unreadItems = unifiedItems.filter((i) => !i.read);
    if (unreadItems.length === 0) return;
    setBusyId('all');
    try {
      await Promise.allSettled(
        unreadItems.map((item) => {
          if (item.kind === 'announcement') {
            return markSystemAnnouncementRead(item.rawId, user.id);
          }
          if (item.kind === 'dossier') {
            return smartDossierService.markNotificationRead(item.rawId);
          }
          return markRenewalNotificationReadInDb(item.rawId);
        })
      );
      const now = new Date().toISOString();
      setAnnouncements((prev) => prev.map((a) => ({ ...a, isRead: true })));
      setDossierNotifs((prev) => prev.map((d) => ({ ...d, readAt: d.readAt || now })));
      setRenewalNotifs((prev) =>
        prev.map((r) =>
          r.actionStatus === 'pending' ? { ...r, actionStatus: 'confirmed_yes' } : r
        )
      );
      onNotify('success', 'همه اطلاعیه‌ها و اعلان‌ها خوانده شدند');
    } finally {
      setBusyId(null);
    }
  };

  const handleSendSupportTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || isSendingSupport) return;
    const desc = supportMessage.trim();
    if (desc.length < 8) {
      onNotify('error', 'متن پیام پشتیبانی کوتاه است', 'لطفاً حداقل ۸ نویسه توضیح بنویسید.');
      return;
    }
    setIsSendingSupport(true);
    try {
      const fullDescription = supportSubject.trim()
        ? `موضوع: ${supportSubject.trim()}\n\n${desc}`
        : desc;
      const res = await fetch('/api/feedback', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportType: 'feature_request',
          priority: 'medium',
          title: supportSubject.trim() || 'درخواست پشتیبانی کاربر',
          description: fullDescription,
          targetCode: 'NTFS',
          pageKey: 'notifications',
          pageTitle: 'مرکز اطلاعیه‌ها و پشتیبانی',
          pageUrl: typeof window !== 'undefined' ? window.location.href : '/notifications',
          moduleName: 'NotificationsHubPage',
          componentName: 'SupportComposer',
          sectionName: 'SupportTab',
          elementSelector: 'form',
          elementTag: 'form',
          elementText: supportSubject.trim() || 'پشتیبانی',
          triggerMethod: 'right_click',
          viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 390,
          viewportHeight: typeof window !== 'undefined' ? window.innerHeight : 844,
          reporterUserId: user.id,
          reporterName: `${user.firstName} ${user.lastName}`.trim(),
          reporterPhone: user.phone,
          reporterRole: 'user',
        }),
      });
      if (!res.ok) {
        const d = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(d.error || 'ارسال پیام به پشتیبانی ناموفق بود.');
      }
      setSupportSubject('');
      setSupportMessage('');
      onNotify(
        'success',
        'پیام پشتیبانی با موفقیت ثبت شد',
        'تیم پشتیبانی اشراق پیام شما را بررسی و پاسخ را در همین بخش ثبت می‌کند.'
      );
      await loadAll();
    } catch (err) {
      onNotify(
        'error',
        'خطا در ارسال پیام پشتیبانی',
        err instanceof Error ? err.message : 'لطفاً دوباره تلاش کنید.'
      );
    } finally {
      setIsSendingSupport(false);
    }
  };

  return (
    <div className="space-y-4 pb-6" data-eshragh-module="NotificationsHubPage">
      {/* Hero Summary Card */}
      <section className="rounded-[20px] bg-brand-gradient p-4 text-white shadow-md space-y-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-white/15 backdrop-blur-xs">
              <Bell className="h-5 w-5 text-brand-gold-light" />
            </span>
            <div>
              <h2 className="text-base font-extrabold leading-6">
                مرکز اطلاعیه‌ها و پیام‌ها
              </h2>
              <p className="text-[11px] text-white/80">
                اطلاعیه‌های سیستمی، احراز و مهارت، و پیگیری پشتیبانی در یک صفحه
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            aria-label="بروزرسانی اطلاعیه‌ها"
            title="بروزرسانی"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-white/15 text-white hover:bg-white/25 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-[12px] bg-white/12 px-2 py-2 backdrop-blur-xs">
            <div className="text-lg font-extrabold tabular-nums">
              {toPersianDigits(totalUnread)}
            </div>
            <div className="text-[10px] text-white/85">خوانده‌نشده کل</div>
          </div>
          <div className="rounded-[12px] bg-white/12 px-2 py-2 backdrop-blur-xs">
            <div className="text-lg font-extrabold tabular-nums">
              {toPersianDigits(announcements.length)}
            </div>
            <div className="text-[10px] text-white/85">اطلاعیه‌های سامانه</div>
          </div>
          <button
            type="button"
            onClick={onOpenDirect}
            className="rounded-[12px] bg-white/12 px-2 py-2 backdrop-blur-xs hover:bg-white/20 transition-colors"
          >
            <div className="text-lg font-extrabold tabular-nums">
              {toPersianDigits(unreadDirectCount)}
            </div>
            <div className="text-[10px] text-white/85">دایرکت جدید ↗</div>
          </button>
        </div>

        {unifiedItems.some((i) => !i.read) && (
          <button
            type="button"
            onClick={() => void handleMarkAllRead()}
            disabled={busyId === 'all'}
            className="inline-flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-[12px] bg-white/15 px-3 text-xs font-bold text-white hover:bg-white/25 disabled:opacity-60 transition-colors"
          >
            <CheckCheck className="h-4 w-4" />
            <span>علامت‌گذاری همه به‌عنوان خوانده‌شده</span>
          </button>
        )}
      </section>

      {/* Category Tabs */}
      <div className="grid grid-cols-4 gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-1.5 shadow-xs">
        {(
          [
            { key: 'all', label: 'همه', count: unifiedItems.length },
            { key: 'announcements', label: 'اطلاعیه‌ها', count: unreadAnnouncementsCount },
            { key: 'verification', label: 'احراز و مهارت', count: unreadVerificationCount },
            { key: 'support', label: 'پشتیبانی', count: supportTickets.length },
          ] as Array<{ key: HubTab; label: string; count: number }>
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`flex min-h-[42px] flex-col items-center justify-center gap-0.5 rounded-[10px] px-1.5 py-1 text-[11px] font-bold transition-colors ${
                active
                  ? 'bg-[#242760] text-white shadow-xs'
                  : 'text-[#5D6275] hover:bg-[#F4F4F7]'
              }`}
            >
              <span className="truncate">{tab.label}</span>
              {tab.count > 0 && (
                <span
                  className={`rounded-full px-1.5 text-[9.5px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-[#E8EAF4] text-[#242760]'
                  }`}
                >
                  {toPersianDigits(tab.count)}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Support & Direct Messages Tab */}
      {activeTab === 'support' ? (
        <div className="space-y-4">
          {/* Quick Direct Messages Card */}
          <div className="flex items-center justify-between gap-3 rounded-[16px] border border-ui-border bg-brand-surface p-3.5 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#ECEEF8] text-[#242760]">
                <MessageCircle className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold text-[#242760]">
                  گفت‌وگوهای خصوصی (دایرکت)
                </div>
                <p className="text-[11px] text-[#6C7182]">
                  {unreadDirectCount > 0
                    ? `${toPersianDigits(unreadDirectCount)} پیام خوانده‌نشده در دایرکت دارید.`
                    : 'پیام‌های خصوصی شما با سایر کنشگران اشراق'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenDirect}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1 rounded-[10px] bg-[#242760] px-3 text-[11px] font-bold text-white"
            >
              <span>ورود به دایرکت</span>
              <ArrowLeft className="h-3.5 w-3.5" />
            </button>
          </div>

          {/* Support Ticket Form */}
          <form
            onSubmit={(e) => void handleSendSupportTicket(e)}
            className="rounded-[16px] border border-ui-border bg-brand-surface p-4 shadow-xs space-y-3"
          >
            <div className="flex items-center gap-2">
              <Headphones className="h-4.5 w-4.5 text-[#242760]" />
              <h3 className="text-xs font-extrabold text-[#242760]">
                ارسال پیام یا درخواست جدید به پشتیبانی اشراق
              </h3>
            </div>

            <input
              type="text"
              value={supportSubject}
              onChange={(e) => setSupportSubject(e.target.value)}
              placeholder="موضوع پیام (مثلاً: پیگیری احراز، گزارش مشکل فنی، پیشنهاد...)"
              className="h-11 w-full rounded-[11px] border border-[#DCE0EC] bg-[#FAFBFD] px-3 text-xs text-[#222437] focus:border-[#242760] focus:outline-none"
            />

            <textarea
              rows={3}
              value={supportMessage}
              onChange={(e) => setSupportMessage(e.target.value)}
              placeholder="شرح کامل پیام یا درخواست خود را بنویسید..."
              className="w-full rounded-[11px] border border-[#DCE0EC] bg-[#FAFBFD] p-3 text-xs leading-6 text-[#222437] focus:border-[#242760] focus:outline-none"
            />

            <button
              type="submit"
              disabled={isSendingSupport}
              className="inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-xs font-bold text-white shadow-xs disabled:opacity-60"
            >
              {isSendingSupport ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>در حال ارسال...</span>
                </>
              ) : (
                <>
                  <Send className="h-4 w-4" />
                  <span>ثبت و ارسال به پشتیبانی</span>
                </>
              )}
            </button>
          </form>

          {/* Previous Support Tickets */}
          <section className="space-y-2.5">
            <h3 className="px-1 text-xs font-extrabold text-[#242760]">
              سوابق پیام‌ها و تیکت‌های پشتیبانی شما ({toPersianDigits(supportTickets.length)})
            </h3>
            {supportTickets.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#D8DBE7] bg-[#F8F9FC] p-5 text-center text-xs text-[#6C7182]">
                هنوز پیام یا تیکت پشتیبانی ثبت نکرده‌اید.
              </div>
            ) : (
              supportTickets.map((ticket) => {
                const st = SUPPORT_STATUS_META[ticket.status] || SUPPORT_STATUS_META.new;
                return (
                  <article
                    key={ticket.id}
                    className="rounded-[14px] border border-ui-border bg-brand-surface p-3.5 space-y-2 shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-extrabold text-[#242760] tabular-nums">
                        کد پیگیری: {ticket.trackingCode}
                      </span>
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${st.badgeClass}`}
                      >
                        {st.label}
                      </span>
                    </div>
                    <p className="whitespace-pre-line text-xs leading-6 text-[#2D3142]">
                      {ticket.description}
                    </p>
                    {ticket.adminNote && (
                      <div className="rounded-[10px] border border-emerald-200 bg-emerald-50/70 p-2.5 text-xs leading-6 text-emerald-950">
                        <div className="font-extrabold text-emerald-800 mb-0.5">
                          پاسخ تیم پشتیبانی:
                        </div>
                        <p className="whitespace-pre-line">{ticket.adminNote}</p>
                      </div>
                    )}
                    <div className="flex items-center gap-1 text-[10.5px] text-[#757B8C]">
                      <Clock3 className="h-3 w-3" />
                      <span>{formatRelativeFa(ticket.createdAt)}</span>
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      ) : (
        /* Announcements & Verification Unified Stream */
        <div className="space-y-3">
          {/* Search + Read Status Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-[#8E93A4]" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو در اطلاعیه‌ها و پیام‌ها..."
                className="h-10 w-full rounded-[11px] border border-ui-border bg-brand-surface ps-9 pe-3 text-xs text-[#222437] focus:border-[#242760] focus:outline-none"
              />
            </div>

            <div className="flex items-center rounded-[11px] border border-ui-border bg-brand-surface p-0.5">
              {(
                [
                  { id: 'all', label: 'همه' },
                  { id: 'unread', label: 'خوانده‌نشده' },
                ] as Array<{ id: ReadFilter; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReadFilter(opt.id)}
                  className={`min-h-[34px] rounded-[9px] px-2.5 text-[11px] font-bold transition-colors ${
                    readFilter === opt.id
                      ? 'bg-[#242760] text-white'
                      : 'text-[#6C7182] hover:text-[#242760]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-[12px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
            >
              <span>{error}</span>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="shrink-0 font-bold underline"
              >
                تلاش مجدد
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-2.5">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-28 animate-pulse rounded-[14px] border border-ui-border bg-[#F4F5FA]"
                />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="rounded-[16px] border border-dashed border-[#D8DBE7] bg-[#F8F9FC] p-7 text-center space-y-2">
              <Sparkles className="mx-auto h-7 w-7 text-[#242760]/70" />
              <div className="text-sm font-bold text-[#242760]">
                {readFilter === 'unread'
                  ? 'همه اطلاعیه‌ها و پیام‌ها خوانده شده‌اند'
                  : 'اطلاعیه یا پیامی در این بخش وجود ندارد'}
              </div>
              <p className="text-xs text-[#6C7182]">
                هر زمان اطلاعیه سیستمی، نتیجه احراز یا یادآوری جدیدی ثبت شود، در اینجا و از طریق
                بله برای شما نمایش داده می‌شود.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredItems.map((item) => {
                const Icon =
                  item.kind === 'announcement'
                    ? Megaphone
                    : item.kind === 'dossier'
                      ? ShieldCheck
                      : item.tone === 'warning'
                        ? TriangleAlert
                        : item.tone === 'success'
                          ? CircleCheck
                          : CalendarClock;

                const toneBadge =
                  item.tone === 'success'
                    ? 'bg-emerald-50 text-emerald-700'
                    : item.tone === 'warning'
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-[#ECEEF8] text-[#242760]';

                return (
                  <article
                    key={item.id}
                    className={`rounded-[15px] border bg-brand-surface p-3.5 space-y-2.5 shadow-xs transition-all ${
                      item.highlighted
                        ? 'border-[#242760] ring-2 ring-[#242760]/20 bg-[#FAFBFD]'
                        : !item.read
                          ? 'border-[#242760]/35 bg-[#FCFDFE]'
                          : 'border-ui-border'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[11px] ${toneBadge}`}
                        >
                          <Icon className="h-4.5 w-4.5" />
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${toneBadge}`}>
                              {item.sourceLabel}
                            </span>
                            {!item.read && (
                              <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[9.5px] font-extrabold text-rose-700">
                                جدید
                              </span>
                            )}
                            {item.highlighted && (
                              <span className="inline-flex items-center rounded-full bg-[#242760] px-2 py-0.5 text-[9.5px] font-bold text-white">
                                لینک انتخاب‌شده
                              </span>
                            )}
                          </div>
                          <h3 className="mt-1 text-xs font-extrabold text-[#242760] leading-5">
                            {item.title}
                          </h3>
                        </div>
                      </div>

                      <span className="shrink-0 text-[10px] text-[#757B8C] tabular-nums">
                        {formatRelativeFa(item.createdAt)}
                      </span>
                    </div>

                    <p className="whitespace-pre-line text-xs leading-6 text-[#2D3142]">
                      {item.body}
                    </p>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#ECEEF4] pt-2.5">
                      <div className="flex items-center gap-1.5">
                        {!item.read && (
                          <button
                            type="button"
                            disabled={busyId === item.id}
                            onClick={() => void handleMarkRead(item)}
                            className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-[#DCE0EC] bg-[#F8F9FC] px-2.5 text-[11px] font-bold text-[#242760] hover:bg-[#ECEEF6] disabled:opacity-50"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>خواندم</span>
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={busyId === item.id}
                          onClick={() => void handleDismiss(item)}
                          aria-label={`بستن اعلان ${item.title}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] border border-transparent px-2 text-[11px] font-medium text-[#757B8C] hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>بستن</span>
                        </button>
                      </div>

                      {item.actionUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            if (!item.read) void handleMarkRead(item);
                            onNavigatePath(item.actionUrl!);
                          }}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-[9px] bg-[#242760] px-3 text-[11px] font-bold text-white hover:bg-[#1B1E4C]"
                        >
                          <span>{item.actionLabel || 'مشاهده'}</span>
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
