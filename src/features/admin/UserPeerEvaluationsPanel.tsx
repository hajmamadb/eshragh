import React, { useMemo, useState } from 'react';
import {
  Activity,
  Download,
  Globe2,
  Package,
  RefreshCw,
  Search,
  User,
} from 'lucide-react';
import { AssessmentIcon } from '../../components/icons/AssessmentIcon';
import { toPersianDigits } from '../../lib/normalization';
import { ExplorePeerEvaluationRecord } from '../../services/state-sync.service';

interface UserPeerEvaluationsPanelProps {
  evaluations: ExplorePeerEvaluationRecord[];
  loading: boolean;
  onRefresh: () => void;
}

function getTierMeta(totalScore: number) {
  if (totalScore >= 80) {
    return { label: 'سطح الف (ممتاز)', badge: 'border-emerald-300 bg-emerald-50 text-emerald-800' };
  }
  if (totalScore >= 60) {
    return { label: 'سطح ب (خوب)', badge: 'border-sky-300 bg-sky-50 text-sky-800' };
  }
  if (totalScore >= 40) {
    return { label: 'سطح ج (مقدماتی)', badge: 'border-amber-300 bg-amber-50 text-amber-800' };
  }
  return { label: 'نیازمند ارتقا', badge: 'border-rose-200 bg-rose-50 text-rose-700' };
}

function formatDateFa(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(d);
  } catch {
    return '—';
  }
}

export const UserPeerEvaluationsPanel: React.FC<UserPeerEvaluationsPanelProps> = ({
  evaluations,
  loading,
  onRefresh,
}) => {
  const [typeFilter, setTypeFilter] = useState<'all' | 'product' | 'environment' | 'activity'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(
    () => ({
      all: evaluations.length,
      product: evaluations.filter((e) => e.targetType === 'product').length,
      environment: evaluations.filter((e) => e.targetType === 'environment').length,
      activity: evaluations.filter((e) => e.targetType === 'activity').length,
    }),
    [evaluations]
  );

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return evaluations.filter((ev) => {
      if (typeFilter !== 'all' && ev.targetType !== typeFilter) return false;
      if (!q) return true;
      return [
        ev.targetTitle,
        ev.evaluatorName,
        ev.evaluatorUsername,
        ev.ownerUsername,
        ev.note,
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [evaluations, typeFilter, searchQuery]);

  const handleExportCsv = () => {
    const header = [
      'نوع مورد',
      'عنوان مورد ارزیابی‌شده',
      'نام کاربری مالک',
      'نام ارزیاب',
      'نام کاربری ارزیاب',
      'امتیاز کل (از ۱۰۰)',
      'کمیت (از ۲۵)',
      'کیفیت (از ۲۵)',
      'محتوا (از ۲۵)',
      'محیط (از ۲۵)',
      'توضیحات ارزیاب',
      'تاریخ ثبت/بروزرسانی',
    ];
    const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const typeLabel = (t: string) =>
      t === 'product' ? 'محصول' : t === 'environment' ? 'محیط' : 'فعالیت';
    const rows = filtered.map((ev) => [
      typeLabel(ev.targetType),
      ev.targetTitle,
      ev.ownerUsername,
      ev.evaluatorName,
      ev.evaluatorUsername,
      ev.totalScore,
      ev.scores.quantity,
      ev.scores.quality,
      ev.scores.content,
      ev.scores.environment,
      ev.note,
      ev.updatedAt,
    ]);
    const csv = '\uFEFF' + [header, ...rows].map((r) => r.map(esc).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `eshragh-user-evaluations-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderTypeBadge = (t: ExplorePeerEvaluationRecord['targetType']) => {
    if (t === 'product') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700">
          <Package className="h-3 w-3" />
          محصول / اثر
        </span>
      );
    }
    if (t === 'environment') {
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-700">
          <Globe2 className="h-3 w-3" />
          محیط فعالیت
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-bold text-amber-800">
        <Activity className="h-3 w-3" />
        کارت فعالیت
      </span>
    );
  };

  return (
    <div className="space-y-4" data-eshragh-section="admin-user-peer-evaluations">
      {/* Toolbar */}
      <section className="rounded-[14px] border border-ui-border bg-brand-surface p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AssessmentIcon className="h-5 w-5 text-brand-primary" />
            <div>
              <h3 className="text-sm font-bold text-brand-primary">
                ارزیابی‌های ۴ مولفه‌ای ثبت‌شده توسط کاربران در اکسپلور
              </h3>
              <p className="text-xs text-status-gray">
                تمام ارزیابی‌های ثبت‌شده روی محصولات، محیط‌ها و صفحات جزئیات فعالیت به‌صورت زنده از دیتابیس SQLite
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-ui-border bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>بروزرسانی</span>
            </button>
            {filtered.length > 0 && (
              <button
                type="button"
                onClick={handleExportCsv}
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] bg-brand-primary px-3 text-xs font-bold text-brand-surface"
              >
                <Download className="h-3.5 w-3.5" />
                <span>خروجی CSV</span>
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `همه (${toPersianDigits(counts.all)})` },
                { id: 'product', label: `محصولات (${toPersianDigits(counts.product)})` },
                { id: 'environment', label: `محیط‌ها (${toPersianDigits(counts.environment)})` },
                { id: 'activity', label: `فعالیت‌ها (${toPersianDigits(counts.activity)})` },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => setTypeFilter(chip.id)}
                className={`min-h-[36px] rounded-[10px] border px-3 text-xs font-bold transition-colors ${
                  typeFilter === chip.id
                    ? 'border-brand-primary bg-brand-primary text-brand-surface'
                    : 'border-ui-border bg-brand-surface text-brand-text hover:bg-ui-subtle'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:max-w-xs">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در نام ارزیاب، عنوان یا توضیحات..."
              className="h-10 w-full rounded-[10px] border border-ui-border-strong bg-brand-surface ps-9 pe-3 text-xs"
            />
          </div>
        </div>
      </section>

      {/* List */}
      {filtered.length === 0 ? (
        <section className="rounded-[16px] border border-dashed border-ui-border-strong bg-brand-surface p-8 text-center space-y-2">
          <AssessmentIcon className="mx-auto h-8 w-8 text-brand-tertiary" />
          <div className="text-sm font-bold text-brand-primary">
            هنوز ارزیابی کاربری در این بخش ثبت نشده است
          </div>
          <p className="text-xs text-status-gray">
            وقتی کاربران در صفحه اکسپلور (تب‌های محصولات، محیط‌ها یا جزئیات فعالیت) ارزیابی ثبت کنند، تمام جزئیات آن بلافاصله اینجا نمایش داده می‌شود.
          </p>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {filtered.map((ev) => {
            const tier = getTierMeta(ev.totalScore);
            return (
              <article
                key={ev.id}
                className="rounded-[14px] border border-ui-border bg-brand-surface p-4 shadow-xs space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {renderTypeBadge(ev.targetType)}
                      <span className="text-[11px] text-status-gray">
                        {formatDateFa(ev.updatedAt)}
                      </span>
                    </div>
                    <h4 className="text-sm font-bold text-brand-primary">{ev.targetTitle}</h4>
                    {ev.ownerUsername && (
                      <div className="text-[11px] text-status-gray">
                        صاحب اثر/محیط: <bdi dir="ltr">@{ev.ownerUsername}</bdi>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <span className="text-base font-extrabold text-brand-primary tabular-nums">
                      {toPersianDigits(ev.totalScore)} / ۱۰۰
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${tier.badge}`}
                    >
                      {tier.label}
                    </span>
                  </div>
                </div>

                {/* 4 Criteria Breakdown */}
                <div className="grid grid-cols-4 gap-1.5 text-center text-[11px] tabular-nums">
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle px-2 py-1.5">
                    <div className="text-[10px] text-status-gray">کمیت</div>
                    <div className="font-extrabold text-brand-primary">
                      {toPersianDigits(ev.scores.quantity)} / ۲۵
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle px-2 py-1.5">
                    <div className="text-[10px] text-status-gray">کیفیت</div>
                    <div className="font-extrabold text-brand-primary">
                      {toPersianDigits(ev.scores.quality)} / ۲۵
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle px-2 py-1.5">
                    <div className="text-[10px] text-status-gray">محتوا</div>
                    <div className="font-extrabold text-brand-primary">
                      {toPersianDigits(ev.scores.content)} / ۲۵
                    </div>
                  </div>
                  <div className="rounded-[10px] border border-ui-border bg-ui-subtle px-2 py-1.5">
                    <div className="text-[10px] text-status-gray">محیط</div>
                    <div className="font-extrabold text-brand-primary">
                      {toPersianDigits(ev.scores.environment)} / ۲۵
                    </div>
                  </div>
                </div>

                {/* Evaluator Info + Note */}
                <div className="rounded-[10px] bg-ui-subtle/70 p-2.5 space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs">
                    <User className="h-3.5 w-3.5 text-brand-tertiary" />
                    <span className="text-status-gray">ارزیاب:</span>
                    <strong className="font-bold text-brand-primary">{ev.evaluatorName}</strong>
                    {ev.evaluatorUsername && (
                      <bdi dir="ltr" className="text-[11px] text-status-gray">
                        (@{ev.evaluatorUsername})
                      </bdi>
                    )}
                  </div>
                  {ev.note ? (
                    <p className="text-xs leading-6 text-brand-text">{ev.note}</p>
                  ) : (
                    <p className="text-[11px] italic text-status-gray">بدون توضیح متنی</p>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
