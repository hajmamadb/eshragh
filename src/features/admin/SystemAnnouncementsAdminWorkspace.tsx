import React, { useCallback, useEffect, useState } from 'react';
import { BellRing, Loader2, LockKeyhole, Megaphone, Send } from 'lucide-react';
import {
  fetchAdminSystemAnnouncements,
  publishSystemAnnouncement,
} from '../../services/announcements.service';
import {
  getTsmsAdminToken,
  setTsmsAdminToken,
} from '../../services/tsms-admin.service';
import { SystemAnnouncement } from '../../types/notifications';
import { toPersianDigits } from '../../lib/normalization';
import { AdminDashboardProps } from '../../types/admin';

type Props = Pick<AdminDashboardProps, 'onNotify'>;

function formatAnnouncementDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
}

export const SystemAnnouncementsAdminWorkspace: React.FC<Props> = ({ onNotify }) => {
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[] | null>(null);
  const [token, setToken] = useState('');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setAnnouncements(await fetchAdminSystemAnnouncements());
    } catch (cause) {
      setAnnouncements(null);
      setError(cause instanceof Error ? cause.message : 'دریافت پیام‌های مدیریت انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setToken(getTsmsAdminToken());
    void load();
  }, [load]);

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setTsmsAdminToken(token);
    await load();
  };

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!window.confirm('این پیام برای همهٔ کاربران سامانه منتشر شود؟')) return;
    setSaving(true);
    setError('');
    try {
      const created = await publishSystemAnnouncement({ title, body });
      setAnnouncements((previous) => [created, ...(previous || [])]);
      setTitle('');
      setBody('');
      onNotify(
        'success',
        'پیام عمومی منتشر شد',
        'پیام در مرکز اعلان کاربران نمایش داده می‌شود.'
      );
    } catch (cause) {
      const message =
        cause instanceof Error ? cause.message : 'انتشار پیام عمومی انجام نشد.';
      setError(message);
      onNotify('error', 'انتشار پیام ناموفق بود', message);
    } finally {
      setSaving(false);
    }
  };

  if (loading && announcements === null && !error) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-status-gray">
        <Loader2 className="h-4 w-4 animate-spin" />
        در حال دریافت پیام‌های مدیریت…
      </div>
    );
  }

  if (announcements === null) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <LockKeyhole className="h-5 w-5 text-brand-primary" />
          <h2 className="text-base font-bold text-brand-primary">دسترسی امن پیام‌های مدیریت</h2>
        </div>
        <p className="mt-3 text-sm leading-6 text-status-gray">
          برای انتشار پیام عمومی، توکن مدیریت سرویس‌ها را وارد کنید. توکن فقط در نشست فعلی مرورگر
          نگهداری می‌شود و برای هر انتشار، تأیید جداگانه گرفته می‌شود.
        </p>
        <form onSubmit={unlock} className="mt-5 space-y-3">
          <input
            type="password"
            autoComplete="current-password"
            value={token}
            onChange={(event) => setToken(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
            placeholder="توکن مدیریت سرویس‌ها"
            aria-label="توکن مدیریت سرویس‌ها"
          />
          {error && <p role="alert" className="text-sm text-status-red">{error}</p>}
          <button
            disabled={!token.trim() || loading}
            className="min-h-11 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            بررسی دسترسی
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5" data-eshragh-module="SystemAnnouncementsAdminWorkspace">
      <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ui-primary-soft text-brand-primary">
            <Megaphone className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-brand-primary">ارسال پیام عمومی</h2>
            <p className="mt-1 text-xs leading-5 text-status-gray">
              پیام پس از انتشار در مرکز اعلان همهٔ کاربران قرار می‌گیرد و وضعیت خواندن هر کاربر جداگانه
              ثبت می‌شود.
            </p>
          </div>
        </div>

        <form onSubmit={(event) => void publish(event)} className="mt-5 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-brand-text">عنوان پیام</span>
            <input
              required
              maxLength={120}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
              placeholder="عنوان کوتاه و روشن"
            />
            <span className="block text-end text-[10px] text-status-gray">
              {toPersianDigits(title.length)} / ۱۲۰
            </span>
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-brand-text">متن پیام</span>
            <textarea
              required
              maxLength={4000}
              rows={5}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              className="w-full rounded-xl border border-ui-border-strong p-3 text-sm leading-6"
              placeholder="متن پیام برای کاربران…"
            />
            <span className="block text-end text-[10px] text-status-gray">
              {toPersianDigits(body.length)} / ۴۰۰۰
            </span>
          </label>

          {error && <p role="alert" className="text-sm text-status-red">{error}</p>}
          <button
            type="submit"
            disabled={saving || !title.trim() || !body.trim()}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            انتشار برای همه
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex items-center gap-2">
          <BellRing className="h-5 w-5 text-brand-primary" />
          <h2 className="text-base font-bold text-brand-primary">پیام‌های منتشرشده</h2>
          <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-xs font-bold text-brand-primary">
            {toPersianDigits(announcements.length)}
          </span>
        </div>
        <div className="mt-4 space-y-3">
          {announcements.length === 0 ? (
            <p className="rounded-xl bg-ui-subtle p-4 text-sm text-status-gray">
              هنوز پیامی منتشر نشده است.
            </p>
          ) : (
            announcements.map((announcement) => (
              <article
                key={announcement.id}
                className="rounded-xl border border-ui-border p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <h3 className="text-sm font-bold text-brand-text">{announcement.title}</h3>
                  <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700">
                    خوانده‌شده توسط {toPersianDigits(announcement.readCount || 0)} کاربر
                  </span>
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-status-gray">
                  {announcement.body}
                </p>
                <p className="mt-3 text-[11px] text-status-gray">
                  {announcement.createdBy} · {formatAnnouncementDate(announcement.createdAt)}
                </p>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
