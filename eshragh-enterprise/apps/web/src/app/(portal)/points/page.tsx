'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpDown, Award, Coins, RefreshCw, Trophy, Users } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { formatRelativeFa, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type Tab = 'ledger' | 'skills' | 'peer';
type StatusFilter = 'all' | 'active' | 'pending' | 'revoked';
type SortMode = 'newest' | 'oldest' | 'amount_desc' | 'amount_asc' | 'source_asc';

export default function PointsPage() {
  const { user, points, cards, refreshFromGateway, notify } = useEshragh();
  const [activeTab, setActiveTab] = useState<Tab>('ledger');
  const [ledgerFilter, setLedgerFilter] = useState<StatusFilter>('all');
  const [ledgerSort, setLedgerSort] = useState<SortMode>('newest');
  const [badgesCount, setBadgesCount] = useState<number>(0);

  useEffect(() => {
    if (getApiMode() !== 'gateway') return;
    void eshraghApi.gamificationAdmin.getState().then((res) => {
      if (res.ok) setBadgesCount(res.data.userBadges.length);
    });
  }, [user?.id]);

  const activeTotal = points
    .filter((p) => p.status === 'active')
    .reduce((sum, p) => sum + p.amount, 0);

  const verifiedSkillsCount = cards.reduce(
    (sum, c) => sum + c.fields.filter((f) => f.status === 'verified_by_human').length,
    0
  );

  const nextLevelMin = 100;
  const levelProgressPercent = Math.min(100, Math.round((activeTotal / nextLevelMin) * 100));

  const visibleLedger = useMemo(() => {
    const base =
      ledgerFilter === 'all' ? points : points.filter((p) => p.status === ledgerFilter);
    return base.slice().sort((a, b) => {
      const tA = new Date(a.createdAt).getTime();
      const tB = new Date(b.createdAt).getTime();
      if (ledgerSort === 'oldest') return tA - tB;
      if (ledgerSort === 'amount_desc') return b.amount - a.amount;
      if (ledgerSort === 'amount_asc') return a.amount - b.amount;
      if (ledgerSort === 'source_asc') return a.sourceLabel.localeCompare(b.sourceLabel, 'fa');
      return tB - tA;
    });
  }, [ledgerFilter, ledgerSort, points]);

  return (
    <div className="space-y-4">
      {/* Exact Hero Summary Card from UserPointsPage */}
      <section className="rounded-[18px] bg-brand-gradient p-4 text-brand-surface shadow-sm space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1 min-w-0">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-brand-surface/85">
              <Trophy className="h-4 w-4 text-brand-gold-light shrink-0" />
              <span>کارنامه و محاسبه امتیازات من</span>
            </div>
            <div className="flex items-baseline gap-2">
              <span className="text-3xl font-extrabold tabular-nums">
                {toPersianDigits(activeTotal.toLocaleString('en-US'))}
              </span>
              <span className="text-xs font-medium text-brand-surface/85">امتیاز فعال</span>
            </div>
          </div>

          <button
            type="button"
            onClick={async () => {
              await refreshFromGateway();
              notify('info', 'امتیازات به‌روزرسانی شد');
            }}
            aria-label="بروزرسانی امتیازات"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-white/15 text-white hover:bg-white/25"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {/* Level Progress */}
        <div className="rounded-[12px] bg-white/12 p-3 space-y-1.5 backdrop-blur-xs">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>سطح فعلی: سطح ۱ · کنشگر فعال</span>
            <span className="text-[11px] font-medium text-brand-surface/90 tabular-nums">
              {toPersianDigits(Math.max(0, nextLevelMin - activeTotal))} امتیاز تا «سطح ۲»
            </span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-white/20">
            <div
              className="h-full rounded-full bg-brand-gold-light transition-all duration-300"
              style={{ width: `${levelProgressPercent}%` }}
            />
          </div>
        </div>

        {/* 4 Breakdown Mini-KPIs */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">دفتر کل فعالیت و مأموریت</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(activeTotal)} امتیاز
            </div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">مؤلفه‌های احرازشده انسانی</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(verifiedSkillsCount)} مورد
            </div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">امتیاز ارزیابی همتایان</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">۰ امتیاز</div>
          </div>
          <div className="rounded-[10px] bg-white/10 p-2.5">
            <div className="text-[10px] text-brand-surface/80">نشان‌های فعال کسب‌شده</div>
            <div className="mt-0.5 text-sm font-extrabold tabular-nums">
              {toPersianDigits(badgesCount)} نشان
            </div>
          </div>
        </div>
      </section>

      {/* 3 Tabs */}
      <div
        role="tablist"
        className="grid grid-cols-3 gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-1.5"
      >
        {([
          ['ledger', `ریز امتیازات (${toPersianDigits(points.length)})`, Coins],
          ['skills', `ارزیابی مهارت (${toPersianDigits(verifiedSkillsCount)})`, Award],
          ['peer', 'ارزیابی همتا (۰)', Users],
        ] as const).map(([key, label, Icon]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={activeTab === key}
            onClick={() => setActiveTab(key)}
            className={`flex min-h-[42px] items-center justify-center gap-1 rounded-[10px] px-1.5 text-[10.5px] font-bold transition-colors ${
              activeTab === key
                ? 'bg-brand-primary text-brand-surface shadow-xs'
                : 'text-status-gray hover:bg-ui-subtle hover:text-brand-primary'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {activeTab === 'ledger' ? (
        <section className="space-y-3">
          {/* Status Filter Pills + Sort Dropdown */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {([
                ['all', 'همه'],
                ['active', 'فعال'],
                ['pending', 'در انتظار تأیید'],
                ['revoked', 'اصلاح / لغو'],
              ] as const).map(([k, l]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setLedgerFilter(k)}
                  className={`min-h-[34px] rounded-[8px] px-3 text-[11px] font-bold transition-colors ${
                    ledgerFilter === k
                      ? 'bg-brand-primary text-white'
                      : 'bg-brand-surface border border-ui-border text-status-gray hover:text-brand-primary'
                  }`}
                >
                  {l}
                </button>
              ))}
            </div>

            <label className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[8px] border border-ui-border bg-brand-surface px-2.5 text-[11px] font-bold text-brand-primary">
              <ArrowUpDown className="h-3.5 w-3.5 shrink-0" />
              <select
                aria-label="مرتب‌سازی ریز امتیازات"
                value={ledgerSort}
                onChange={(e) => setLedgerSort(e.target.value as SortMode)}
                className="bg-transparent text-[11px] font-bold text-brand-primary focus:outline-none"
              >
                <option value="newest">جدیدترین تاریخ</option>
                <option value="oldest">قدیمی‌ترین تاریخ</option>
                <option value="amount_desc">بیشترین امتیاز</option>
                <option value="amount_asc">کمترین امتیاز</option>
                <option value="source_asc">بر اساس منبع امتیاز</option>
              </select>
            </label>
          </div>

          <div className="space-y-2.5">
            {visibleLedger.map((entry) => (
              <article
                key={entry.id}
                className={`rounded-[14px] border bg-brand-surface p-3.5 flex items-center justify-between gap-3 ${
                  entry.status === 'revoked' ? 'border-rose-200 opacity-75' : 'border-ui-border'
                }`}
              >
                <div className="min-w-0 space-y-1">
                  <div className="text-xs font-extrabold text-brand-primary leading-5">
                    {entry.title}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 text-[10.5px] text-status-gray">
                    <span className="rounded-[6px] bg-ui-primary-soft px-2 py-0.5 font-bold text-brand-primary">
                      {entry.sourceLabel}
                    </span>
                    <span>· {entry.pointType}</span>
                    <span>· {formatRelativeFa(entry.createdAt)}</span>
                  </div>
                </div>

                <div className="text-end shrink-0 space-y-1">
                  <div
                    className={`text-sm font-extrabold tabular-nums ${
                      entry.status === 'revoked' ? 'line-through text-status-red' : 'text-status-green'
                    }`}
                  >
                    +{toPersianDigits(entry.amount)}
                  </div>
                  <span
                    className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
                      entry.status === 'active'
                        ? 'bg-ui-green-soft text-status-green'
                        : entry.status === 'revoked'
                          ? 'bg-ui-red-soft text-status-red'
                          : 'bg-ui-yellow-soft text-amber-900'
                    }`}
                  >
                    {entry.status === 'active' ? 'فعال' : entry.status === 'revoked' ? 'لغوشده' : 'در انتظار'}
                  </span>
                </div>
              </article>
            ))}
          </div>
        </section>
      ) : (
        <div className="rounded-[14px] border border-ui-border bg-brand-surface p-6 text-center text-xs text-status-gray">
          هنوز رکورد جدیدی در این تب ثبت نشده است.
        </div>
      )}
    </div>
  );
}
