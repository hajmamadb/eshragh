'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { Ban, Plus, Settings, Sparkles, Trophy } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { formatRelativeFa, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type LedgerFilter = 'all' | 'active' | 'pending' | 'revoked';

export default function AdminGamificationPage() {
  const { points, awardManualPoints, revokePointEntry, notify } = useEshragh();
  const [statusFilter, setStatusFilter] = useState<LedgerFilter>('all');
  const [title, setTitle] = useState('');
  const [amount, setAmount] = useState('15');
  const [pointType, setPointType] = useState('امتیاز پیشرفت (XP)');
  const [simEvent, setSimEvent] = useState('FirstActivityRegistered');
  const [simResult, setSimResult] = useState<{ projectedPoints: number; matchedRules: Array<{ ruleId: string; title: string; amount: number }> } | null>(null);
  const [fraudAlerts, setFraudAlerts] = useState<Array<{ id: string; userId: string; severity: string; reason: string; status: string }>>([]);
  const [approvals, setApprovals] = useState<Array<{ id: string; approvalType: string; userId: string; targetId: string; pointsReward: number; status: string }>>([]);

  const handleSimulate = async () => {
    if (getApiMode() !== 'gateway') {
      notify('info', 'شبیه‌ساز فقط در حالت Gateway متصل به سرور فعال است');
      return;
    }
    const res = await eshraghApi.gamificationAdmin.simulateRule(simEvent);
    if (!res.ok) {
      notify('error', 'شبیه‌سازی انجام نشد', res.messageFa);
      return;
    }
    setSimResult({ projectedPoints: res.data.projectedPoints, matchedRules: res.data.matchedRules });
    notify('success', 'شبیه‌سازی بدون تغییر دفتر کل انجام شد');
  };

  const loadGovernance = async () => {
    if (getApiMode() !== 'gateway') return;
    const [fRes, aRes] = await Promise.all([
      eshraghApi.gamificationAdmin.listFraudAlerts(),
      eshraghApi.gamificationAdmin.listApprovals(),
    ]);
    if (fRes.ok) setFraudAlerts(fRes.data.items);
    if (aRes.ok) setApprovals(aRes.data.items);
  };

  const activePoints = useMemo(
    () => points.filter((p) => p.status === 'active').reduce((s, p) => s + p.amount, 0),
    [points]
  );
  const activeCount = points.filter((p) => p.status === 'active').length;
  const revokedCount = points.filter((p) => p.status === 'revoked').length;

  const filtered = useMemo(() => {
    if (statusFilter === 'all') return points;
    return points.filter((p) => p.status === statusFilter);
  }, [points, statusFilter]);

  const handleAward = (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(amount);
    if (!title.trim() || !Number.isFinite(numericAmount) || numericAmount <= 0) return;
    awardManualPoints({
      title: title.trim(),
      amount: Math.round(numericAmount),
      pointType,
    });
    setTitle('');
    setAmount('15');
  };

  return (
    <div className="space-y-5">
      {/* Summary KPIs */}
      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div className="rounded-2xl border border-ui-border bg-white p-4 space-y-1">
          <div className="text-xs font-bold text-status-gray">مجموع امتیازات فعال</div>
          <div className="text-2xl font-bold text-brand-primary tabular-nums">
            {toPersianDigits(activePoints)}
          </div>
        </div>
        <div className="rounded-2xl border border-ui-border bg-white p-4 space-y-1">
          <div className="text-xs font-bold text-status-gray">تعداد رکوردهای فعال</div>
          <div className="text-2xl font-bold text-status-green tabular-nums">
            {toPersianDigits(activeCount)}
          </div>
        </div>
        <div className="rounded-2xl border border-ui-border bg-white p-4 space-y-1">
          <div className="text-xs font-bold text-status-gray">رکوردهای لغوشده</div>
          <div className="text-2xl font-bold text-rose-700 tabular-nums">
            {toPersianDigits(revokedCount)}
          </div>
        </div>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ui-border bg-white p-4">
        <div className="flex items-center gap-2 text-xs text-brand-text">
          <Trophy className="h-4.5 w-4.5 text-brand-gold" />
          <span>مقادیر پیش‌فرض ثبت‌نام، تکمیل پروفایل و اولین فعالیت در صفحه تنظیمات اساسی قابل ویرایش است.</span>
        </div>
        <Link
          href="/admin/settings"
          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-ui-border-strong bg-ui-subtle px-3.5 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft"
        >
          <Settings className="h-4 w-4" />
          <span>ویرایش قوانین امتیازدهی</span>
        </Link>
      </div>

      {/* Award Manual Points Form */}
      <form
        onSubmit={handleAward}
        className="rounded-2xl border border-ui-border bg-white p-4 sm:p-5 space-y-3"
      >
        <h2 className="text-sm font-bold text-brand-primary">ثبت امتیاز تشویقی یا دستی</h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_140px_200px_auto]">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="عنوان رویداد (مثلاً مشارکت برتر در پویش رسانه‌ای)"
            className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
          />
          <input
            type="number"
            min={1}
            required
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="مقدار"
            className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
          />
          <select
            value={pointType}
            onChange={(e) => setPointType(e.target.value)}
            className="h-10 rounded-xl border border-ui-border-strong bg-white px-2.5 text-xs font-bold"
          >
            <option value="امتیاز پیشرفت (XP)">امتیاز پیشرفت (XP)</option>
            <option value="امتیاز اعتبار">امتیاز اعتبار</option>
          </select>
          <button
            type="submit"
            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
          >
            <Plus className="h-4 w-4" />
            <span>ثبت امتیاز</span>
          </button>
        </div>
      </form>

      {/* Rule Dry-Run Simulator & Governance */}
      <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
            <Sparkles className="h-4 w-4 text-brand-gold" />
            <span>شبیه‌ساز قوانین (Dry-Run بدون ثبت امتیاز)</span>
          </div>
          <button type="button" onClick={loadGovernance} className="rounded-lg border border-ui-border-strong px-3 py-1 text-[11px] font-bold text-brand-primary">
            بارگذاری هشدارها و تأییدها
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <select value={simEvent} onChange={(e) => setSimEvent(e.target.value)} className="h-9 rounded-xl border border-ui-border-strong bg-white px-3 text-xs font-bold">
            <option value="UserRegistered">UserRegistered (ثبت‌نام)</option>
            <option value="ProfileCompleted">ProfileCompleted (تکمیل پروفایل)</option>
            <option value="FirstActivityRegistered">FirstActivityRegistered (اولین فعالیت)</option>
            <option value="VerificationItemApproved">VerificationItemApproved (تأیید کارشناس)</option>
          </select>
          <button type="button" onClick={handleSimulate} className="h-9 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white">
            اجرای شبیه‌سازی
          </button>
        </div>
        {simResult && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-950">
            امتیاز پیش‌بینی‌شده: <strong>{toPersianDigits(simResult.projectedPoints)}</strong> ({toPersianDigits(simResult.matchedRules.length)} قانون منطبق — هیچ رکوردی در دفتر کل ثبت نشد).
          </div>
        )}
        {(fraudAlerts.length > 0 || approvals.length > 0) && (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 pt-2 border-t border-ui-border">
            <div className="space-y-1">
              <div className="text-xs font-bold text-brand-primary">هشدارهای ضدتقلب ({toPersianDigits(fraudAlerts.length)})</div>
              {fraudAlerts.map((f) => (
                <div key={f.id} className="flex items-center justify-between rounded-lg border border-ui-border px-2.5 py-1.5 text-[11px]">
                  <span>{f.reason}</span>
                  {f.status !== 'resolved' && (
                    <button type="button" onClick={async () => { await eshraghApi.gamificationAdmin.resolveFraudAlert(f.id, 'بررسی شد'); await loadGovernance(); }} className="text-emerald-700 font-bold">بستن</button>
                  )}
                </div>
              ))}
            </div>
            <div className="space-y-1">
              <div className="text-xs font-bold text-brand-primary">صف تأییدها ({toPersianDigits(approvals.length)})</div>
              {approvals.map((a) => (
                <div key={a.id} className="flex items-center justify-between rounded-lg border border-ui-border px-2.5 py-1.5 text-[11px]">
                  <span>{a.approvalType} ({toPersianDigits(a.pointsReward)}+)</span>
                  {a.status === 'pending' && (
                    <button type="button" onClick={async () => { await eshraghApi.gamificationAdmin.decideApproval(a.id, 'approved'); await loadGovernance(); }} className="text-emerald-700 font-bold">تأیید</button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Ledger Table */}
      <section className="rounded-2xl border border-ui-border bg-white overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-ui-border px-4 py-3">
          <h2 className="text-sm font-bold text-brand-primary">دفتر کل امتیازات</h2>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { k: 'all', l: 'همه' },
                { k: 'active', l: 'فعال' },
                { k: 'pending', l: 'در انتظار' },
                { k: 'revoked', l: 'لغوشده' },
              ] as Array<{ k: LedgerFilter; l: string }>
            ).map((item) => (
              <button
                key={item.k}
                type="button"
                onClick={() => setStatusFilter(item.k)}
                className={`min-h-[32px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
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

        <div className="overflow-x-auto">
          <table className="w-full min-w-[700px] text-start text-xs">
            <thead className="bg-ui-subtle text-status-gray">
              <tr>
                <th className="px-4 py-3 text-start font-bold">عنوان رویداد</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">منبع</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">نوع امتیاز</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">مقدار</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">وضعیت</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">زمان</th>
                <th className="px-4 py-3 text-end font-bold whitespace-nowrap">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-status-gray">
                    رکورد امتیازی مطابق فیلتر انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((p) => (
                  <tr key={p.id} className="hover:bg-ui-subtle/40">
                    <td className="px-4 py-3 font-bold text-brand-primary">{p.title}</td>
                    <td className="px-4 py-3 whitespace-nowrap text-status-gray">{p.sourceLabel}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{p.pointType}</td>
                    <td className="px-4 py-3 font-bold tabular-nums whitespace-nowrap text-brand-primary">
                      {toPersianDigits(p.amount)}+
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                          p.status === 'active'
                            ? 'bg-emerald-50 text-status-green'
                            : p.status === 'pending'
                              ? 'bg-amber-50 text-amber-900'
                              : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {p.status === 'active'
                          ? 'فعال'
                          : p.status === 'pending'
                            ? 'در انتظار'
                            : 'لغوشده'}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-status-gray">
                      {formatRelativeFa(p.createdAt)}
                    </td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      {p.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => revokePointEntry(p.id)}
                          className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          <span>لغو امتیاز</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-status-gray">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
