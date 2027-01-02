'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Bell,
  Check,
  CheckCheck,
  Headphones,
  Megaphone,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { formatRelativeFa, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type TabKey = 'all' | 'announcements' | 'verification' | 'support';

interface GatewayNotifRow {
  id: string;
  category: string;
  priority?: string;
  source?: string;
  title: string;
  body: string;
  severity: string;
  actionUrl?: string;
  readAtUtc?: string;
  createdAtUtc: string;
}

export default function NotificationsPage() {
  const {
    notifications,
    tickets,
    threads,
    markNotificationRead,
    markAllNotificationsRead,
    dismissNotification,
    createSupportTicket,
  } = useEshragh();

  const [tab, setTab] = useState<TabKey>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [q, setQ] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [gwItems, setGwItems] = useState<GatewayNotifRow[]>([]);
  const [gwUnread, setGwUnread] = useState<number | null>(null);
  const [gwPage, setGwPage] = useState(1);
  const [gwHasMore, setGwHasMore] = useState(false);

  const loadGatewayNotifications = useCallback(async (pageToLoad: number, append: boolean) => {
    if (getApiMode() !== 'gateway') return;
    const [listRes, countRes] = await Promise.all([
      eshraghApi.notifications.list({ page: pageToLoad, pageSize: 20, unreadOnly: onlyUnread }),
      eshraghApi.notifications.getUnreadCount(),
    ]);
    if (listRes.ok) {
      setGwItems((prev) => (append ? [...prev, ...listRes.data.items] : listRes.data.items));
      setGwHasMore(Boolean(listRes.data.hasMore));
      setGwPage(pageToLoad);
      setGwUnread(listRes.data.unreadCount);
    }
    if (countRes.ok) {
      setGwUnread(countRes.data.unreadCount);
    }
  }, [onlyUnread]);

  useEffect(() => {
    void loadGatewayNotifications(1, false);
  }, [loadGatewayNotifications]);

  const activeNotifications = useMemo(() => {
    if (getApiMode() === 'gateway' && gwItems.length > 0) {
      return gwItems.map((n) => ({
        id: n.id,
        category: n.category === 'verification' ? 'verification' as const : 'announcements' as const,
        sourceLabel: n.source || n.category,
        priority: n.priority || 'normal',
        title: n.title,
        body: n.body,
        read: Boolean(n.readAtUtc),
        actionUrl: n.actionUrl,
        actionLabel: 'مشاهده',
        createdAt: n.createdAtUtc,
      }));
    }
    return notifications.map((n) => ({ ...n, priority: 'normal' }));
  }, [gwItems, notifications]);

  const unreadDirect = threads.reduce((s, t) => s + t.unreadCount, 0);
  const totalAnn = activeNotifications.filter((n) => n.category === 'announcements').length;
  const totalVer = activeNotifications.filter((n) => n.category === 'verification').length;
  const unreadAnn = activeNotifications.filter((n) => n.category === 'announcements' && !n.read).length;
  const unreadVer = activeNotifications.filter((n) => n.category === 'verification' && !n.read).length;
  const totalUnreadDisplay = gwUnread ?? (unreadAnn + unreadVer);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return activeNotifications.filter((n) => {
      if (tab === 'announcements' && n.category !== 'announcements') return false;
      if (tab === 'verification' && n.category !== 'verification') return false;
      if (onlyUnread && n.read) return false;
      if (query && !`${n.title} ${n.body} ${n.sourceLabel}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [activeNotifications, onlyUnread, q, tab]);

  const handleSubmitTicket = (e: React.FormEvent) => {
    e.preventDefault();
    if (body.trim().length < 5) return;
    createSupportTicket(subject.trim(), body.trim());
    setSubject('');
    setBody('');
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-brand-gradient p-4 text-white space-y-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15">
            <Bell className="h-5 w-5 text-brand-gold-light" />
          </span>
          <div>
            <h2 className="text-sm font-bold">مرکز اطلاعیه‌ها و پیام‌ها</h2>
            <p className="text-[11px] text-white/80">
              اطلاعیه‌های سیستمی، احراز و مهارت، دایرکت و تیکت پشتیبانی
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-white/14 py-2">
            <div className="text-base font-bold tabular-nums">{toPersianDigits(totalUnreadDisplay)}</div>
            <div className="text-[10px] text-white/85">خوانده‌نشده</div>
          </div>
          <div className="rounded-xl bg-white/14 py-2">
            <div className="text-base font-bold tabular-nums">{toPersianDigits(tickets.length)}</div>
            <div className="text-[10px] text-white/85">تیکت پشتیبانی</div>
          </div>
          <Link href="/direct" className="rounded-xl bg-white/14 py-2 hover:bg-white/20">
            <div className="text-base font-bold tabular-nums">{toPersianDigits(unreadDirect)}</div>
            <div className="text-[10px] text-white/85">دایرکت جدید ↗</div>
          </Link>
        </div>

        {unreadAnn + unreadVer > 0 && (
          <button
            type="button"
            onClick={markAllNotificationsRead}
            className="inline-flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl bg-white/18 text-xs font-bold hover:bg-white/25"
          >
            <CheckCheck className="h-4 w-4" />
            <span>خواندن همه اطلاعیه‌ها</span>
          </button>
        )}
      </section>

      <div className="grid grid-cols-4 gap-1 rounded-xl border border-ui-border bg-white p-1">
        {([
          { k: 'all', l: 'همه', c: notifications.length, hasUnread: unreadAnn + unreadVer > 0 },
          { k: 'announcements', l: 'اطلاعیه‌ها', c: totalAnn, hasUnread: unreadAnn > 0 },
          { k: 'verification', l: 'احراز', c: totalVer, hasUnread: unreadVer > 0 },
          { k: 'support', l: 'پشتیبانی', c: tickets.length, hasUnread: false },
        ] as Array<{ k: TabKey; l: string; c: number; hasUnread: boolean }>).map((item) => (
          <button
            key={item.k}
            type="button"
            onClick={() => setTab(item.k)}
            className={`relative flex min-h-[42px] flex-col items-center justify-center rounded-lg text-[10.5px] font-bold ${
              tab === item.k ? 'bg-brand-primary text-white' : 'text-status-gray'
            }`}
          >
            {item.hasUnread && (
              <span
                aria-hidden="true"
                className={`absolute top-1.5 end-1.5 h-1.5 w-1.5 rounded-full ${
                  tab === item.k ? 'bg-brand-gold-light' : 'bg-status-red'
                }`}
              />
            )}
            <span>{item.l}</span>
            <span className="text-[9px] opacity-80 tabular-nums">{toPersianDigits(item.c)}</span>
          </button>
        ))}
      </div>

      {tab === 'support' ? (
        <div className="space-y-3">
          <Link
            href="/direct"
            className="flex items-center justify-between rounded-2xl border border-ui-border bg-white p-3.5"
          >
            <div className="flex items-center gap-2.5">
              <MessageCircle className="h-5 w-5 text-brand-primary" />
              <div>
                <div className="text-xs font-bold text-brand-primary">گفت‌وگوهای خصوصی (دایرکت)</div>
                <div className="text-[11px] text-status-gray">ارسال و دریافت پیام مستقیم</div>
              </div>
            </div>
            <ArrowLeft className="h-4 w-4 text-brand-primary" />
          </Link>

          <form onSubmit={handleSubmitTicket} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Headphones className="h-4 w-4" />
              <span>ارسال پیام جدید به پشتیبانی</span>
            </h3>
            <input
              type="text"
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              placeholder="موضوع پیام"
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <textarea
              rows={3}
              required
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="شرح درخواست یا گزارش خود را بنویسید..."
              className="w-full rounded-xl border border-ui-border-strong p-3 text-xs"
            />
            <button
              type="submit"
              className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand-gradient text-xs font-bold text-white"
            >
              <Send className="h-4 w-4" />
              <span>ثبت و ارسال</span>
            </button>
          </form>

          <div className="space-y-2.5">
            {tickets.map((t) => (
              <article key={t.id} className="rounded-2xl border border-ui-border bg-white p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-brand-primary">{t.trackingCode} — {t.subject}</span>
                  <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-[10px] font-bold text-brand-primary">
                    {t.status === 'resolved' ? 'پاسخ‌داده‌شده' : 'در حال بررسی'}
                  </span>
                </div>
                <p className="text-xs leading-6 text-brand-text">{t.description}</p>
                {t.adminNote && (
                  <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-2.5 text-xs text-emerald-950">
                    <strong>پاسخ پشتیبانی:</strong> {t.adminNote}
                  </div>
                )}
              </article>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="جستجو در اطلاعیه‌ها..."
                className="h-10 w-full rounded-xl border border-ui-border bg-white ps-10 pe-3 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={() => setOnlyUnread((v) => !v)}
              className={`min-h-[40px] rounded-xl border px-3 text-[11px] font-bold ${
                onlyUnread ? 'border-brand-primary bg-brand-primary text-white' : 'border-ui-border bg-white text-status-gray'
              }`}
            >
              خوانده‌نشده
            </button>
          </div>

          {filtered.length === 0 && (
            <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">
              اطلاعیه‌ای مطابق فیلتر انتخاب‌شده یافت نشد.
            </div>
          )}

          {filtered.map((n) => (
            <article
              key={n.id}
              className={`rounded-2xl border bg-white p-3.5 space-y-2 ${
                !n.read ? 'border-brand-primary/35 shadow-xs' : 'border-ui-border'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ui-primary-soft text-brand-primary">
                    {n.category === 'announcements' ? (
                      <Megaphone className="h-4 w-4" />
                    ) : (
                      <ShieldCheck className="h-4 w-4" />
                    )}
                  </span>
                  <div>
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-status-gray">
                      <span>{n.sourceLabel}</span>
                      {n.priority === 'high' && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] text-amber-800">فوری</span>
                      )}
                    </div>
                    <h3 className="text-xs font-bold text-brand-primary">{n.title}</h3>
                  </div>
                </div>
                <span className="text-[10px] text-status-gray">{formatRelativeFa(n.createdAt)}</span>
              </div>

              <p className="text-xs leading-6 text-brand-text">{n.body}</p>

              <div className="flex items-center justify-between border-t border-ui-border pt-2">
                <div className="flex gap-1.5">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => {
                        markNotificationRead(n.id);
                        setGwItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, readAtUtc: new Date().toISOString() } : x)));
                        setGwUnread((prev) => (prev !== null ? Math.max(0, prev - 1) : null));
                      }}
                      className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-ui-subtle px-2.5 text-[10.5px] font-bold text-brand-primary"
                    >
                      <Check className="h-3.5 w-3.5" />
                      <span>خواندم</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      dismissNotification(n.id);
                      setGwItems((prev) => prev.filter((x) => x.id !== n.id));
                    }}
                    aria-label={`بستن ${n.title}`}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2 text-[10.5px] text-status-gray hover:bg-rose-50 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>بستن</span>
                  </button>
                </div>
                {n.actionUrl && (
                  <Link
                    href={n.actionUrl}
                    className="rounded-lg bg-brand-primary px-2.5 py-1.5 text-[10.5px] font-bold text-white"
                  >
                    {n.actionLabel || 'مشاهده'}
                  </Link>
                )}
              </div>
            </article>
          ))}

          {gwHasMore && (
            <button
              type="button"
              onClick={() => void loadGatewayNotifications(gwPage + 1, true)}
              className="min-h-[40px] w-full rounded-xl border border-ui-border-strong bg-white text-xs font-bold text-brand-primary"
            >
              بارگذاری اطلاعیه‌های بیشتر
            </button>
          )}
        </div>
      )}
    </div>
  );
}
