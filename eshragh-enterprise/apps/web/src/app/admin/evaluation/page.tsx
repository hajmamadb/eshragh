'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, BarChart3, CheckCircle2, Layers, ShieldCheck } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { calculateWeightedScore, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type EvalDesk = 'skills' | 'smart_dossier' | 'distributor' | 'amin_1405';

export default function AdminEvaluationPage() {
  const { policy, cards, notify } = useEshragh();
  const [desk, setDesk] = useState<EvalDesk>('skills');
  const [content, setContent] = useState(82);
  const [medium, setMedium] = useState(76);
  const [quality, setQuality] = useState(88);
  const [impact, setImpact] = useState(74);

  // Amin 1405 verified-only history state
  const [startDateVerified, setStartDateVerified] = useState(true);
  const [declaredMonths, setDeclaredMonths] = useState(24);
  const [verifiedMonths, setVerifiedMonths] = useState(14);
  const [aminSummary, setAminSummary] = useState<string | null>(null);
  const [renewals, setRenewals] = useState<Array<{ id: string; activityCardId: string; evidenceNote: string; status: string }>>([]);

  useEffect(() => {
    if (getApiMode() !== 'gateway') return;
    void eshraghApi.evaluationAdmin.listRenewals().then((res) => {
      if (res.ok) setRenewals(res.data.items);
    });
  }, []);

  const result = calculateWeightedScore(
    { content, medium, quality, impact },
    {
      content: policy.contentWeight,
      medium: policy.mediumWeight,
      quality: policy.qualityWeight,
      impact: policy.impactWeight,
    }
  );

  const gradeFa: Record<string, string> = {
    A: 'سطح الف (ممتاز)',
    B: 'سطح ب (خوب)',
    C: 'سطح ج (قابل قبول)',
    D: 'سطح د (نیازمند رشد)',
  };

  const handleCalculateServerScore = async () => {
    if (getApiMode() !== 'gateway') {
      notify('info', 'امتیاز محاسبه شد', `${toPersianDigits(result.finalScore)} از ۱۰۰ (${gradeFa[result.grade]})`);
      return;
    }
    const res = await eshraghApi.evaluations.calculateScore({
      contentScore: content,
      mediumScore: medium,
      qualityScore: quality,
      impactScore: impact,
      contentWeight: policy.contentWeight,
      mediumWeight: policy.mediumWeight,
      qualityWeight: policy.qualityWeight,
      impactWeight: policy.impactWeight,
    });
    if (res.ok) {
      notify('success', 'امتیاز رسمی از سرور محاسبه شد', `${toPersianDigits(res.data.finalScore)} از ۱۰۰ (${gradeFa[res.data.grade]})`);
    } else {
      notify('error', 'خطا در محاسبه امتیاز در سرور', res.messageFa);
    }
  };

  const handleCalculateAmin = async () => {
    if (getApiMode() !== 'gateway') {
      const effective = startDateVerified ? Math.min(declaredMonths, verifiedMonths) : 0;
      setAminSummary(
        startDateVerified
          ? `سابقه معتبر احرازشده: ${toPersianDigits(effective)} ماه (محاسبه‌شده منحصراً از داده‌های تأیید‌شده انسانی).`
          : '۰ ماه معتبر — تاریخ شروع خوداظهاری هنوز توسط کارشناس انسانی تأیید نشده است.'
      );
      return;
    }
    const res = await eshraghApi.evaluations.calculateAminHistory({
      startDateVerifiedByHuman: startDateVerified,
      declaredMonths,
      verifiedMonths,
    });
    if (res.ok) {
      setAminSummary(res.data.summaryFa);
      notify('success', 'گزارش امین ۱۴۰۵ محاسبه شد');
    } else {
      notify('error', 'خطا در محاسبه امین ۱۴۰۵', res.messageFa);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      {/* Exact 4 Legacy Evaluation Sub-Desks */}
      <div
        role="tablist"
        aria-label="میزهای ارزیابی"
        className="flex flex-wrap gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-2"
      >
        {(
          [
            ['skills', 'سطح‌بندی مهارت‌ها (الف · ب · ج · د)', BarChart3],
            ['smart_dossier', 'صف کارشناس پرونده هوشمند', ShieldCheck],
            ['distributor', 'ارزیابی توزیع‌گری', Layers],
            ['amin_1405', 'گزارش امین ۱۴۰۵ و همتایان', Award],
          ] as Array<[EvalDesk, string, React.ComponentType<{ className?: string }>]>
        ).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={desk === key}
            onClick={() => setDesk(key)}
            className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[10px] px-3 text-xs font-bold transition-colors ${
              desk === key
                ? 'bg-brand-primary text-white shadow-xs'
                : 'bg-ui-subtle/70 text-brand-text hover:bg-ui-primary-soft'
            }`}
          >
            <Icon className="h-3.5 w-3.5" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {desk === 'skills' && (
        <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-brand-primary">
              ماشین‌حساب رسمی ارزیابی چهارشاخصه وزن‌دار
            </h2>
            <button
              type="button"
              onClick={() => void handleCalculateServerScore()}
              className="rounded-xl bg-brand-primary px-3.5 py-2 text-xs font-bold text-white"
            >
              محاسبه و اعتبارسنجی در سرور
            </button>
          </div>

          <p className="rounded-xl bg-ui-subtle p-3 text-xs text-status-gray">
            فرمول رسمی: (محتوا × {toPersianDigits(policy.contentWeight)} + مدیوم ×{' '}
            {toPersianDigits(policy.mediumWeight)} + کیفیت × {toPersianDigits(policy.qualityWeight)} +
            اثرگذاری × {toPersianDigits(policy.impactWeight)}) ÷ ۱۰۰
          </p>

          <div className="space-y-3">
            {[
              { label: 'پیام و محتوا', weight: policy.contentWeight, value: content, set: setContent },
              { label: 'اقتضائات مدیوم', weight: policy.mediumWeight, value: medium, set: setMedium },
              { label: 'کیفیت و مهارت', weight: policy.qualityWeight, value: quality, set: setQuality },
              { label: 'اثرگذاری و انتقال پیام', weight: policy.impactWeight, value: impact, set: setImpact },
            ].map((item) => (
              <div key={item.label} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-brand-primary">
                    {item.label} (وزن {toPersianDigits(item.weight)}٪)
                  </span>
                  <span className="font-bold tabular-nums text-brand-tertiary">
                    {toPersianDigits(item.value)} از ۱۰۰
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={item.value}
                  onChange={(e) => item.set(Number(e.target.value))}
                  className="w-full accent-[#37BEC1]"
                />
              </div>
            ))}
          </div>

          <div className="rounded-2xl bg-brand-gradient p-5 text-white flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs text-white/80">امتیاز نهایی وزن‌دار</div>
              <div className="text-3xl font-bold tabular-nums">
                {toPersianDigits(result.finalScore)}
                <span className="text-base font-medium text-white/85 ms-1.5">از ۱۰۰</span>
              </div>
            </div>
            <div className="rounded-xl bg-white/18 px-4 py-2 text-sm font-bold">
              {gradeFa[result.grade]}
            </div>
          </div>
        </section>
      )}

      {desk === 'smart_dossier' && (
        <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-brand-primary">صف کارشناس پرونده هوشمند</h2>
            <Link
              href="/admin/verification"
              className="rounded-xl bg-brand-primary px-3 py-1.5 font-bold text-white"
            >
              ورود به میز احراز کامل ←
            </Link>
          </div>
          <div className="space-y-2">
            {cards.map((card) => (
              <div
                key={card.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ui-border bg-ui-subtle/40 p-3"
              >
                <div>
                  <div className="font-bold text-brand-primary">{card.title}</div>
                  <div className="text-[11px] text-status-gray">
                    مالک: {card.ownerFullName} · پرونده: {card.dossierCaseId}
                  </div>
                </div>
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-bold text-brand-primary border border-ui-border tabular-nums">
                  {toPersianDigits(card.fields.filter((f) => f.status === 'verified_by_human').length)} /{' '}
                  {toPersianDigits(card.fields.length)} مؤلفه تأییدشده
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {desk === 'distributor' && (
        <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-3 text-xs">
          <h2 className="text-sm font-bold text-brand-primary">میز ارزیابی توزیع‌گری و محیط‌های انتشار</h2>
          <p className="text-status-gray leading-6">
            ارزیابی توزیع‌گری بر پایه مستندات واقعی مالکیت/ادمینی محیط، دامنه مخاطب، نظم انتشار و نرخ تعامل محاسبه می‌شود.
            لینک عمومی به‌تنهایی فقط وجود کانال را اثبات می‌کند و مالکیت را احراز نمی‌کند.
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              href="/admin/verification/ownership"
              className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5 hover:border-brand-primary/40"
            >
              <div className="font-bold text-brand-primary">بررسی صف مالکیت محیط‌ها ←</div>
              <div className="mt-1 text-[11px] text-status-gray">مشاهده اسکرین‌شات پنل ادمین یا کد بیو</div>
            </Link>
            <Link
              href="/admin/settings"
              className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5 hover:border-brand-primary/40"
            >
              <div className="font-bold text-brand-primary">تنظیم وزن‌ها و ضرایب توزیع‌گری ←</div>
              <div className="mt-1 text-[11px] text-status-gray">تب‌های «وزن‌های توزیع‌گری» و «ضرایب و پله‌های آمار»</div>
            </Link>
          </div>
        </section>
      )}

      {desk === 'amin_1405' && (
        <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-4 text-xs">
          <h2 className="text-sm font-bold text-brand-primary">محاسبه سابقه معتبر امین ۱۴۰۵</h2>
          <label className="flex items-center gap-2 font-bold text-brand-primary">
            <input
              type="checkbox"
              checked={startDateVerified}
              onChange={(e) => setStartDateVerified(e.target.checked)}
              className="h-4 w-4 accent-[#242760]"
            />
            <span>تاریخ شروع فعالیت توسط کارشناس انسانی احراز شده است</span>
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-bold text-brand-primary">سابقه خوداظهاری (ماه)</label>
              <input
                type="number"
                min={0}
                value={declaredMonths}
                onChange={(e) => setDeclaredMonths(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 font-bold tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block font-bold text-brand-primary">سابقه احرازشده انسانی (ماه)</label>
              <input
                type="number"
                min={0}
                value={verifiedMonths}
                onChange={(e) => setVerifiedMonths(Number(e.target.value))}
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 font-bold tabular-nums"
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleCalculateAmin()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-primary px-4 font-bold text-white"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>محاسبه سابقه معتبر امین ۱۴۰۵</span>
          </button>
          {aminSummary && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 font-bold text-emerald-950">
              {aminSummary}
            </div>
          )}
          {renewals.length > 0 && (
            <div className="space-y-2 border-t border-ui-border pt-3">
              <div className="font-bold text-brand-primary">صف تمدید اعتبار ({toPersianDigits(renewals.length)})</div>
              {renewals.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ui-border px-3 py-2">
                  <span>{r.activityCardId} — {r.evidenceNote} ({r.status})</span>
                  {r.status === 'pending' && (
                    <div className="flex gap-1.5">
                      <button type="button" onClick={async () => { await eshraghApi.evaluationAdmin.reviewRenewal(r.id, 'approved'); setRenewals((prev) => prev.map((x) => x.id === r.id ? { ...x, status: 'approved' } : x)); }} className="rounded-lg bg-emerald-700 px-2.5 py-1 text-[10px] font-bold text-white">تأیید</button>
                      <button type="button" onClick={async () => { await eshraghApi.evaluationAdmin.reviewRenewal(r.id, 'rejected'); setRenewals((prev) => prev.map((x) => x.id === r.id ? { ...x, status: 'rejected' } : x)); }} className="rounded-lg bg-rose-700 px-2.5 py-1 text-[10px] font-bold text-white">رد</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
