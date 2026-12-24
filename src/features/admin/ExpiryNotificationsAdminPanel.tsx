import React, { useEffect, useMemo, useState } from 'react';
import {
  Bell,
  CheckCircle2,
  ExternalLink,
  Plus,
  RefreshCw,
  Save,
  Send,
  X,
  XCircle,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  fetchExpiryNotificationSettings,
  fetchRenewalSubmissions,
  reviewRenewalSubmission,
  saveExpiryNotificationSettings,
  triggerExpiryReminderScanNow,
} from '../../services/evaluation-policy.service';
import type {
  ExpiryNotificationSettings,
  RenewalSubmissionRecord,
} from '../../types/evaluation-policy';

interface ExpiryNotificationsAdminPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const CHOICE_META: Record<
  RenewalSubmissionRecord['statusChoice'],
  { label: string; badgeClass: string }
> = {
  renew: {
    label: 'درخواست تمدید (با مستندات)',
    badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
  completed: {
    label: 'اتمام فعالیت (گزارش پایان کار)',
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
  },
  unsure: {
    label: 'مطمئن نیستم (نیازمند پیگیری)',
    badgeClass: 'bg-amber-50 text-amber-800 border-amber-200',
  },
};

export const ExpiryNotificationsAdminPanel: React.FC<ExpiryNotificationsAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [settings, setSettings] = useState<ExpiryNotificationSettings | null>(null);
  const [submissions, setSubmissions] = useState<RenewalSubmissionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [runningScan, setRunningScan] = useState(false);
  const [newMilestone, setNewMilestone] = useState('');
  const [daysBySubId, setDaysBySubId] = useState<Record<string, number>>({});
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [subSearch, setSubSearch] = useState('');
  const [subChoiceFilter, setSubChoiceFilter] = useState<string>('all');
  const [subReviewFilter, setSubReviewFilter] = useState<string>('all');
  const [subSortBy, setSubSortBy] = useState<'newest' | 'oldest' | 'status'>('newest');

  const displayedSubmissions = useMemo(() => {
    const q = subSearch.trim().toLowerCase();
    const statusRank: Record<string, number> = { pending: 1, approved: 2, rejected: 3 };
    return submissions
      .filter((s) => {
        if (subChoiceFilter !== 'all' && s.statusChoice !== subChoiceFilter) return false;
        if (subReviewFilter !== 'all' && s.reviewStatus !== subReviewFilter) return false;
        if (q && !`${s.actorName} ${s.skillName} ${s.activityTitle} ${s.note}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => {
        const tA = Date.parse(a.createdAt || '') || 0;
        const tB = Date.parse(b.createdAt || '') || 0;
        if (subSortBy === 'oldest') return tA - tB;
        if (subSortBy === 'status') return (statusRank[a.reviewStatus] || 9) - (statusRank[b.reviewStatus] || 9) || tB - tA;
        return tB - tA;
      });
  }, [submissions, subSearch, subChoiceFilter, subReviewFilter, subSortBy]);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [s, subs] = await Promise.all([
        fetchExpiryNotificationSettings(),
        fetchRenewalSubmissions('all'),
      ]);
      setSettings(s);
      setSubmissions(subs);
    } catch (err) {
      onNotify(
        'error',
        'خطا در دریافت تنظیمات اطلاع‌رسانی انقضا',
        err instanceof Error ? err.message : ''
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSave = async () => {
    if (!settings) return;
    setSaving(true);
    try {
      const saved = await saveExpiryNotificationSettings(settings, reviewerName || 'سوپرادمین');
      setSettings(saved);
      onNotify('success', 'تنظیمات کانال‌ها و زمان‌بندی یادآوری انقضا ذخیره شد');
    } catch (err) {
      onNotify('error', 'خطا در ذخیره تنظیمات', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleRunNow = async () => {
    setRunningScan(true);
    try {
      const res = await triggerExpiryReminderScanNow();
      onNotify(
        'info',
        'بررسی یادآوری‌های سررسید انجام شد',
        `بررسی‌شده: ${toPersianDigits(res.scannedCount)} مورد · ارسال‌شده: ${toPersianDigits(res.dispatchedCount)} اطلاعیه`
      );
    } catch (err) {
      onNotify('error', 'خطا در اجرای یادآوری‌ها', err instanceof Error ? err.message : '');
    } finally {
      setRunningScan(false);
    }
  };

  const handleReview = async (sub: RenewalSubmissionRecord, decision: 'approved' | 'rejected') => {
    setReviewingId(sub.id);
    try {
      const days = daysBySubId[sub.id] || 180;
      await reviewRenewalSubmission(sub.id, {
        decision,
        newValidityDays: decision === 'approved' ? days : 0,
        reviewerName: reviewerName || 'سوپرادمین',
        adminNote:
          decision === 'approved'
            ? `تمدید اعتبار برای ${days} روز تأیید و اعمال شد.`
            : 'درخواست تمدید رد شد.',
      });
      onNotify(
        'success',
        decision === 'approved'
          ? `تمدید «${sub.skillName}» با اعتبار ${toPersianDigits(days)} روز تأیید شد`
          : `درخواست «${sub.skillName}» رد شد`
      );
      await loadAll();
    } catch (err) {
      onNotify('error', 'خطا در ثبت بررسی درخواست', err instanceof Error ? err.message : '');
    } finally {
      setReviewingId(null);
    }
  };

  if (loading || !settings) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        در حال بارگذاری تنظیمات اطلاع‌رسانی انقضا...
      </div>
    );
  }

  return (
    <div className="space-y-5" dir="rtl">
      {/* Channel & Schedule Configuration */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Bell className="h-4 w-4 text-indigo-600" />
              تنظیمات کانال‌ها و زمان‌بندی اطلاع‌رسانی پایان اعتبار (اختصاصی مدیرکل)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              تعیین کنید اطلاعیه‌های ۱۰، ۷، ۳، ۱ روز قبل و روز انقضا از کدام مبادی ارتباطی برای کاربر ارسال شوند.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRunNow}
              disabled={runningScan}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {runningScan ? 'در حال بررسی...' : 'اجرای بررسی و ارسال همین الان'}
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving}
              className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات اطلاع‌رسانی'}
            </button>
          </div>
        </div>

        {/* Enable switch */}
        <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
          <input
            type="checkbox"
            checked={settings.enabled}
            onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })}
            className="h-4 w-4 rounded border-slate-300 text-indigo-600"
          />
          فعال‌سازی ارسال خودکار اطلاعیه‌های یادآوری انقضای نقش‌ـ‌مهارت و کارت فعالیت
        </label>

        {/* Communication Channels */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-700">مبادی ارتباطی فعال برای ارسال اطلاعیه:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {(
              [
                ['inApp', 'اعلانات درون‌برنامه‌ای سامانه'],
                ['bale', 'پیام‌رسان بله (ربات اطلاع‌رسانی)'],
                ['internalTicket', 'تیکت / پیام داخلی سامانه'],
                ['sms', 'پیامک (سرویس TSMS)'],
              ] as Array<[keyof ExpiryNotificationSettings['channels'], string]>
            ).map(([key, label]) => (
              <label
                key={key}
                className={`flex items-center gap-2 rounded-xl border p-3 cursor-pointer transition ${
                  settings.channels[key]
                    ? 'border-indigo-300 bg-indigo-50/70 text-indigo-900 font-bold'
                    : 'border-slate-200 bg-slate-50 text-slate-600'
                }`}
              >
                <input
                  type="checkbox"
                  checked={settings.channels[key]}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      channels: { ...settings.channels, [key]: e.target.checked },
                    })
                  }
                  className="h-4 w-4 rounded border-slate-300 text-indigo-600"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </div>

        {/* Milestone Days */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-700">
            روزهای ارسال یادآوری پیش از انقضا (عدد ۰ به معنای روز پایان اعتبار است):
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {settings.milestoneDays.map((day) => (
              <span
                key={day}
                className="inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-bold text-indigo-800"
              >
                {day === 0 ? 'روز انقضا (۰)' : `${toPersianDigits(day)} روز قبل`}
                <button
                  type="button"
                  onClick={() =>
                    setSettings({
                      ...settings,
                      milestoneDays: settings.milestoneDays.filter((d) => d !== day),
                    })
                  }
                  className="text-indigo-500 hover:text-rose-600"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            ))}
            <div className="inline-flex items-center gap-1">
              <input
                type="number"
                min={0}
                max={90}
                value={newMilestone}
                onChange={(e) => setNewMilestone(e.target.value)}
                placeholder="روز جدید..."
                className="w-24 rounded-xl border border-slate-300 px-2.5 py-1 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  const n = Number(newMilestone);
                  if (newMilestone.trim() === '' || !Number.isFinite(n) || n < 0) return;
                  setSettings({
                    ...settings,
                    milestoneDays: Array.from(
                      new Set([...settings.milestoneDays, Math.round(n)])
                    ).sort((a, b) => b - a),
                  });
                  setNewMilestone('');
                }}
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-2.5 py-1 text-xs font-semibold text-white"
              >
                <Plus className="h-3 w-3" /> افزودن
              </button>
            </div>
          </div>
        </div>

        {/* Base URL & Message Template */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 text-xs">
          <label className="space-y-1">
            <span className="font-bold text-slate-700">آدرس پایه لینک اقدام کاربر</span>
            <input
              type="url"
              dir="ltr"
              value={settings.baseActionUrl}
              onChange={(e) => setSettings({ ...settings, baseActionUrl: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2"
            />
          </label>
          <label className="space-y-1 lg:col-span-2">
            <span className="font-bold text-slate-700">
              قالب متن اطلاعیه (متغیرها: {'{skillName}'}, {'{activityTitle}'}, {'{remainingText}'}, {'{actionUrl}'})
            </span>
            <textarea
              rows={3}
              value={settings.messageTemplate}
              onChange={(e) => setSettings({ ...settings, messageTemplate: e.target.value })}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 leading-6"
            />
          </label>
        </div>
      </div>

      {/* User Renewal / Completion / Unsure Queue */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              صف درخواست‌های اعلام وضعیت و تمدید کاربران ({toPersianDigits(submissions.length)})
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              پس از بررسی مستندات جدید، با تأیید هر درخواست، مدت اعتبار جدید بلافاصله روی نقش‌ـ‌مهارت اعمال می‌شود.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadAll()}
            className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className="h-3.5 w-3.5" /> بروزرسانی
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <input
            type="search"
            value={subSearch}
            onChange={(e) => setSubSearch(e.target.value)}
            placeholder="جستجو نام، مهارت، فعالیت..."
            className="flex-1 min-w-[160px] rounded-xl border border-slate-300 px-3 py-1.5"
          />
          <select
            value={subChoiceFilter}
            onChange={(e) => setSubChoiceFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-2.5 py-1.5 font-semibold"
          >
            <option value="all">همه نوع درخواست‌ها</option>
            <option value="renew">تمدید فعالیت</option>
            <option value="completed">اتمام فعالیت</option>
            <option value="unsure">مطمئن نیستم</option>
          </select>
          <select
            value={subReviewFilter}
            onChange={(e) => setSubReviewFilter(e.target.value)}
            className="rounded-xl border border-slate-300 px-2.5 py-1.5 font-semibold"
          >
            <option value="all">همه وضعیت‌های بررسی</option>
            <option value="pending">در انتظار بررسی</option>
            <option value="approved">تأییدشده</option>
            <option value="rejected">ردشده</option>
          </select>
          <select
            value={subSortBy}
            onChange={(e) => setSubSortBy(e.target.value as 'newest' | 'oldest' | 'status')}
            aria-label="مرتب‌سازی درخواست‌های تمدید"
            className="rounded-xl border border-slate-300 px-2.5 py-1.5 font-semibold"
          >
            <option value="newest">مرتب‌سازی: جدیدترین</option>
            <option value="oldest">قدیمی‌ترین</option>
            <option value="status">بر اساس وضعیت بررسی</option>
          </select>
        </div>

        {displayedSubmissions.length === 0 ? (
          <div className="rounded-xl bg-slate-50 p-6 text-center text-xs text-slate-500">
            درخواست اعلام وضعیت یا تمدیدی با این فیلتر یافت نشد.
          </div>
        ) : (
          <div className="space-y-2.5">
            {displayedSubmissions.map((sub) => {
              const meta = CHOICE_META[sub.statusChoice];
              return (
                <div
                  key={sub.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/50 p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900">{sub.actorName}</span>
                      <span className="text-slate-500">· {sub.skillName}</span>
                      <span className="text-slate-400">({sub.activityTitle})</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}
                      >
                        {meta.label}
                      </span>
                      <span className="rounded-full bg-white border border-slate-200 px-2 py-0.5 text-[10px] text-slate-600">
                        {sub.reviewStatus === 'pending'
                          ? 'در انتظار بررسی'
                          : sub.reviewStatus === 'approved'
                          ? `تأییدشده (${toPersianDigits(sub.newValidityDays)} روز)`
                          : 'ردشده'}
                      </span>
                    </div>
                  </div>

                  {sub.note && (
                    <p className="rounded-lg bg-white border border-slate-200 p-2.5 text-slate-700 leading-5">
                      {sub.note}
                    </p>
                  )}

                  {sub.evidenceLinks.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {sub.evidenceLinks.map((lnk, i) => (
                        <a
                          key={i}
                          href={lnk.startsWith('http') ? lnk : `https://${lnk}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg bg-sky-50 border border-sky-200 px-2.5 py-1 text-[11px] font-semibold text-sky-700 hover:underline"
                          dir="ltr"
                        >
                          <ExternalLink className="h-3 w-3" />
                          {lnk}
                        </a>
                      ))}
                    </div>
                  )}

                  {sub.reviewStatus === 'pending' && (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-200">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                        <span>مدت اعتبار جدید (روز):</span>
                        <input
                          type="number"
                          min={1}
                          max={730}
                          value={daysBySubId[sub.id] ?? 180}
                          onChange={(e) =>
                            setDaysBySubId((prev) => ({
                              ...prev,
                              [sub.id]: Number(e.target.value),
                            }))
                          }
                          className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 text-center font-bold"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={reviewingId === sub.id}
                        onClick={() => void handleReview(sub, 'approved')}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        تأیید احراز و اعمال اعتبار جدید
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === sub.id}
                        onClick={() => void handleReview(sub, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" />
                        رد درخواست
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
