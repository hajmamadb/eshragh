import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BellRing, Loader2, LockKeyhole, Megaphone, Send, Users } from 'lucide-react';
import {
  AnnouncementAudienceCriteria,
  AnnouncementAudienceOptions,
  fetchAdminSystemAnnouncements,
  fetchAnnouncementAudienceOptions,
  publishSystemAnnouncement,
  previewSystemAnnouncementAudience,
} from '../../services/announcements.service';
import { SystemAnnouncement } from '../../types/notifications';
import { toPersianDigits } from '../../lib/normalization';
import { AdminTableSkeleton } from '../../components/feedback/PageSkeletons';
import { AdminDashboardProps } from '../../types/admin';

type Props = Pick<AdminDashboardProps, 'onNotify'>;

function formatAnnouncementDate(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  return date.toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
}

export const SystemAnnouncementsAdminWorkspace: React.FC<Props> = ({ onNotify }) => {
  const [announcements, setAnnouncements] = useState<SystemAnnouncement[] | null>(null);
  const [audienceOptions, setAudienceOptions] =
    useState<AnnouncementAudienceOptions | null>(null);
  const [audience, setAudience] = useState<AnnouncementAudienceCriteria>({
    mode: 'all',
    roles: [],
    specialties: [],
    skills: [],
    tendencies: [],
    provinces: [],
  });
  const [recipientCount, setRecipientCount] = useState<number | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [sendViaBale, setSendViaBale] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [annSearch, setAnnSearch] = useState('');
  const [annAudienceFilter, setAnnAudienceFilter] = useState<'all' | 'everyone' | 'filtered' | 'bale'>('all');
  const [annSortBy, setAnnSortBy] = useState<'newest' | 'oldest' | 'most_read'>('newest');

  const displayedAnnouncements = useMemo(() => {
    const list = announcements || [];
    const q = annSearch.trim().toLowerCase();
    return list
      .filter((a) => {
        if (annAudienceFilter === 'everyone' && a.audienceMode === 'filtered') return false;
        if (annAudienceFilter === 'filtered' && a.audienceMode !== 'filtered') return false;
        if (annAudienceFilter === 'bale' && !a.sendViaBale) return false;
        if (q && !`${a.title} ${a.body} ${a.createdBy}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        const tA = Date.parse(a.createdAt || '') || 0;
        const tB = Date.parse(b.createdAt || '') || 0;
        if (annSortBy === 'oldest') return tA - tB;
        if (annSortBy === 'most_read') return (b.readCount || 0) - (a.readCount || 0) || tB - tA;
        return tB - tA;
      });
  }, [announcements, annSearch, annAudienceFilter, annSortBy]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextAnnouncements, options] = await Promise.all([
        fetchAdminSystemAnnouncements(),
        fetchAnnouncementAudienceOptions(),
      ]);
      setAnnouncements(nextAnnouncements);
      setAudienceOptions(options);
    } catch (cause) {
      setAnnouncements(null);
      setAudienceOptions(null);
      setError(cause instanceof Error ? cause.message : 'دریافت پیام‌های مدیریت انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!audienceOptions) return;
    if (audience.mode === 'all') {
      setRecipientCount(audienceOptions.totalUsers);
      setPreviewLoading(false);
      return;
    }

    let active = true;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      void previewSystemAnnouncementAudience(audience)
        .then((count) => {
          if (active) setRecipientCount(count);
        })
        .catch((cause) => {
          if (active) {
            setRecipientCount(null);
            setError(
              cause instanceof Error ? cause.message : 'محاسبهٔ مخاطبان انجام نشد.'
            );
          }
        })
        .finally(() => {
          if (active) setPreviewLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [audience, audienceOptions]);

  const publish = async (event: React.FormEvent) => {
    event.preventDefault();
    if (recipientCount === null || recipientCount < 1 || previewLoading) return;
    const targetLabel =
      audience.mode === 'all' ? 'همهٔ کاربران' : `${toPersianDigits(recipientCount)} کاربر انتخاب‌شده`;
    const baleLabel = sendViaBale ? ' و ارسال متن کامل از طریق ربات بله' : '';
    if (!window.confirm(`این پیام برای ${targetLabel}${baleLabel} منتشر شود؟`)) return;
    setSaving(true);
    setError('');
    try {
      const created = await publishSystemAnnouncement({
        title,
        body,
        audience,
        sendViaBale,
      });
      setAnnouncements((previous) => [created, ...(previous || [])]);
      setTitle('');
      setBody('');
      setSendViaBale(false);
      onNotify(
        'success',
        'پیام منتشر شد',
        sendViaBale
          ? 'پیام در مرکز اعلان مخاطبان قرار گرفت و برای مخاطبان دارای گفت‌وگوی بله ارسال شد.'
          : 'پیام در مرکز اعلان مخاطبان قرار گرفت.'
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
    return <AdminTableSkeleton label="در حال دریافت پیام‌های مدیریت" rows={4} />;
  }

  if (announcements === null) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <LockKeyhole className="h-5 w-5 text-brand-primary" />
          <h2 className="text-base font-bold text-brand-primary">دسترسی امن پیام‌های مدیریت</h2>
        </div>
        <p className="mt-3 text-sm leading-6 text-status-gray">
          برای انتشار پیام، با حساب مدیر سامانه وارد شوید. دسترسی با نشست امن ورود و شماره‌های مجاز
          پیکربندی‌شده روی سرور بررسی می‌شود؛ در این صفحه نیازی به توکن نیست.
        </p>
        {error && <p role="alert" className="mt-4 text-sm text-status-red">{error}</p>}
        <button
          type="button"
          onClick={() => void load()}
          disabled={loading}
          className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50"
        >
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          تلاش دوباره
          </button>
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
              مخاطبان را بر اساس ویژگی‌های حساب انتخاب کنید؛ می‌توانید ارسال متن کامل از طریق ربات بله را هم فعال کنید.
            </p>
          </div>
        </div>

        <form onSubmit={(event) => void publish(event)} className="mt-5 space-y-4">
          <fieldset className="space-y-3 rounded-xl border border-ui-border p-4">
            <legend className="px-1 text-sm font-bold text-brand-text">مخاطبان پیام</legend>
            <div className="flex flex-wrap gap-3 text-sm">
              <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-ui-border px-3">
                <input
                  type="radio"
                  name="announcement-audience-mode"
                  checked={audience.mode === 'all'}
                  onChange={() => setAudience((current) => ({ ...current, mode: 'all' }))}
                />
                همهٔ کاربران
              </label>
              <label className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-ui-border px-3">
                <input
                  type="radio"
                  name="announcement-audience-mode"
                  checked={audience.mode === 'filtered'}
                  onChange={() => setAudience((current) => ({ ...current, mode: 'filtered' }))}
                />
                انتخاب بر اساس ویژگی
              </label>
            </div>
            {audience.mode === 'filtered' && audienceOptions && (
              <div className="grid gap-3 sm:grid-cols-2">
                {([
                  ['roles', 'نقش'],
                  ['specialties', 'تخصص'],
                  ['skills', 'مهارت'],
                  ['tendencies', 'گرایش'],
                  ['provinces', 'استان'],
                ] as const).map(([field, label]) => (
                  <label key={field} className="block space-y-1.5">
                    <span className="text-xs font-bold text-brand-text">{label}</span>
                    <select
                      multiple
                      value={audience[field]}
                      onChange={(event) => {
                        const values = Array.from(
                          event.currentTarget.selectedOptions,
                          (option) => option.value
                        );
                        setAudience((current) => ({ ...current, [field]: values }));
                      }}
                      className="min-h-24 w-full rounded-xl border border-ui-border-strong bg-white p-2 text-sm"
                      aria-label={`فیلتر ${label}`}
                    >
                      {(audienceOptions[field] || []).map((value) => (
                        <option key={value} value={value}>{value}</option>
                      ))}
                    </select>
                    <span className="text-[10px] text-status-gray">
                      برای انتخاب چند مورد، کلید Ctrl را نگه دارید.
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 text-sm text-brand-primary" aria-live="polite">
              {previewLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Users className="h-4 w-4" />
              )}
              {previewLoading
                ? 'در حال محاسبهٔ مخاطبان…'
                : `تعداد مخاطبان: ${recipientCount === null ? '—' : toPersianDigits(recipientCount)}`}
            </div>
          </fieldset>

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

          <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-ui-border p-4">
            <input
              type="checkbox"
              checked={sendViaBale}
              onChange={(event) => setSendViaBale(event.target.checked)}
              className="mt-1"
            />
            <span>
              <span className="block text-sm font-bold text-brand-text">
                ارسال همین متن از طریق ربات بله
              </span>
              <span className="mt-1 block text-xs leading-5 text-status-gray">
                فقط برای مخاطبان انتخاب‌شده‌ای که حسابشان به گفت‌وگوی بله متصل است ارسال می‌شود.
              </span>
            </span>
          </label>

          {error && <p role="alert" className="text-sm text-status-red">{error}</p>}
          <button
            type="submit"
            disabled={
              saving ||
              previewLoading ||
              recipientCount === null ||
              recipientCount < 1 ||
              !title.trim() ||
              !body.trim()
            }
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            انتشار برای {recipientCount === null ? '—' : toPersianDigits(recipientCount)} مخاطب
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BellRing className="h-5 w-5 text-brand-primary" />
            <h2 className="text-base font-bold text-brand-primary">پیام‌های منتشرشده</h2>
            <span className="rounded-full bg-ui-primary-soft px-2 py-0.5 text-xs font-bold text-brand-primary">
              {toPersianDigits(displayedAnnouncements.length)}
            </span>
          </div>
          <div className="flex w-full sm:w-auto flex-wrap items-center gap-2 text-xs">
            <input
              type="search"
              value={annSearch}
              onChange={(e) => setAnnSearch(e.target.value)}
              aria-label="جستجو در پیام‌های منتشرشده"
              placeholder="جستجو در عنوان یا متن..."
              className="h-10 w-full sm:w-auto rounded-xl border border-ui-border bg-brand-bg px-3 text-xs"
            />
            <select
              value={annAudienceFilter}
              onChange={(e) => setAnnAudienceFilter(e.target.value as 'all' | 'everyone' | 'filtered' | 'bale')}
              aria-label="فیلتر نوع مخاطب پیام‌ها"
              className="h-10 w-full sm:w-auto rounded-xl border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="all">همه پیام‌ها</option>
              <option value="everyone">مخاطب: همه کاربران</option>
              <option value="filtered">مخاطب: انتخاب‌شده</option>
              <option value="bale">ارسال‌شده به بله</option>
            </select>
            <select
              value={annSortBy}
              onChange={(e) => setAnnSortBy(e.target.value as 'newest' | 'oldest' | 'most_read')}
              aria-label="مرتب‌سازی پیام‌های منتشرشده"
              className="h-10 w-full sm:w-auto rounded-xl border border-ui-border bg-brand-bg px-2.5 text-xs font-semibold"
            >
              <option value="newest">مرتب‌سازی: جدیدترین</option>
              <option value="oldest">قدیمی‌ترین</option>
              <option value="most_read">بیشترین بازدید</option>
            </select>
          </div>
        </div>
        <div className="mt-4 space-y-3">
          {displayedAnnouncements.length === 0 ? (
            <p className="rounded-xl bg-ui-subtle p-4 text-sm text-status-gray">
              پیامی با این فیلتر یافت نشد.
            </p>
          ) : (
            displayedAnnouncements.map((announcement) => (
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
                  {' · '}
                  {announcement.audienceMode === 'filtered'
                    ? `${toPersianDigits(announcement.recipientCount || 0)} مخاطب انتخاب‌شده`
                    : 'همهٔ کاربران'}
                  {announcement.sendViaBale ? ' · ارسال به بله' : ''}
                </p>
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
