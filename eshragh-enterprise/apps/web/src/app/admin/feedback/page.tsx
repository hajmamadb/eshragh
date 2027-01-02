'use client';

import React, { useMemo, useState } from 'react';
import { Headphones, Search, Send, XCircle } from 'lucide-react';
import { formatRelativeFa } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type TicketFilter = 'all' | 'open' | 'resolved' | 'rejected';

export default function AdminFeedbackPage() {
  const { tickets, replySupportTicket } = useEshragh();
  const [replies, setReplies] = useState<Record<string, string>>({});
  const [statusFilter, setStatusFilter] = useState<TicketFilter>('all');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return tickets.filter((t) => {
      if (statusFilter === 'open' && (t.status === 'resolved' || t.status === 'rejected')) return false;
      if (statusFilter === 'resolved' && t.status !== 'resolved') return false;
      if (statusFilter === 'rejected' && t.status !== 'rejected') return false;
      if (!query) return true;
      return `${t.trackingCode} ${t.subject} ${t.description} ${t.reporterName} ${t.reporterPhone}`
        .toLowerCase()
        .includes(query);
    });
  }, [q, statusFilter, tickets]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
          <Headphones className="h-5 w-5 text-brand-tertiary" />
          <span>صف تیکت‌ها و پیام‌های پشتیبانی کاربران</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ui-border bg-white p-3.5">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو بر اساس کد پیگیری، موضوع یا نام کاربر..."
            className="h-10 w-full rounded-xl border border-ui-border bg-ui-subtle/40 ps-10 pe-3 text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { k: 'all', l: 'همه' },
              { k: 'open', l: 'باز / در انتظار پاسخ' },
              { k: 'resolved', l: 'پاسخ‌داده‌شده' },
              { k: 'rejected', l: 'ردشده' },
            ] as Array<{ k: TicketFilter; l: string }>
          ).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setStatusFilter(item.k)}
              className={`min-h-[34px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
                statusFilter === item.k
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
              }`}
            >
              {item.l}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-ui-border bg-white p-8 text-center text-xs text-status-gray">
          تیکتی مطابق فیلتر انتخاب‌شده یافت نشد.
        </div>
      ) : (
        filtered.map((t) => (
          <article key={t.id} className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-brand-primary">
                  {t.trackingCode} — {t.subject}
                </div>
                <div className="text-[11px] text-status-gray">
                  {t.reporterName} (<bdi dir="ltr">{t.reporterPhone}</bdi>) · {formatRelativeFa(t.createdAt)}
                </div>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold whitespace-nowrap ${
                  t.status === 'resolved'
                    ? 'bg-emerald-50 text-status-green'
                    : t.status === 'rejected'
                      ? 'bg-rose-50 text-rose-700'
                      : 'bg-sky-50 text-sky-700'
                }`}
              >
                {t.status === 'resolved'
                  ? 'پاسخ‌داده‌شده'
                  : t.status === 'rejected'
                    ? 'ردشده'
                    : 'در انتظار پاسخ'}
              </span>
            </div>

            <p className="text-xs leading-6 text-brand-text">{t.description}</p>

            {t.adminNote && (
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-xs text-emerald-950">
                <strong>پاسخ ثبت‌شده:</strong> {t.adminNote}
              </div>
            )}

            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={replies[t.id] || ''}
                onChange={(e) => setReplies((p) => ({ ...p, [t.id]: e.target.value }))}
                placeholder="پاسخ تیم پشتیبانی یا دلیل رد را بنویسید..."
                className="h-10 flex-1 rounded-xl border border-ui-border-strong px-3 text-xs"
              />
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const msg = (replies[t.id] || '').trim();
                    if (!msg) return;
                    replySupportTicket(t.id, msg, 'resolved');
                    setReplies((p) => ({ ...p, [t.id]: '' }));
                  }}
                  className="inline-flex min-h-[40px] flex-1 sm:flex-none items-center justify-center gap-1.5 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>ثبت پاسخ</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const msg = (replies[t.id] || '').trim() || 'این درخواست توسط تیم پشتیبانی رد شد.';
                    replySupportTicket(t.id, msg, 'rejected');
                    setReplies((p) => ({ ...p, [t.id]: '' }));
                  }}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1 rounded-xl border border-rose-200 bg-rose-50 px-3 text-xs font-bold text-rose-700 hover:bg-rose-100"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  <span>رد</span>
                </button>
              </div>
            </div>
          </article>
        ))
      )}
    </div>
  );
}
