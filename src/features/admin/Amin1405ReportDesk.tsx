import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  RefreshCw,
  Save,
  Wallet,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  AminSummaryUserItem,
  fetchAmin1405Summary,
  upsertAminPaymentStatus,
} from '../../services/evaluation-policy.service';

interface Amin1405ReportDeskProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const SYNC_STATUS_LABELS: Record<'pending' | 'sent' | 'paid' | 'rejected', string> = {
  pending: 'در انتظار ارسال به امین',
  sent: 'ارسال‌شده به امین',
  paid: 'واریز و تسویه شده',
  rejected: 'ردشده در امین',
};

export const Amin1405ReportDesk: React.FC<Amin1405ReportDeskProps> = ({ onNotify }) => {
  const [users, setUsers] = useState<AminSummaryUserItem[]>([]);
  const [policyVersion, setPolicyVersion] = useState(1);
  const [loading, setLoading] = useState(true);
  const [selectedUser, setSelectedUser] = useState<AminSummaryUserItem | null>(null);
  const [payStatus, setPayStatus] = useState<'pending' | 'sent' | 'paid' | 'rejected'>('sent');
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payTracking, setPayTracking] = useState('');
  const [payNote, setPayNote] = useState('');
  const [savingPay, setSavingPay] = useState(false);
  const [aminSearch, setAminSearch] = useState('');
  const [aminPayFilter, setAminPayFilter] = useState<string>('all');
  const [aminSortBy, setAminSortBy] = useState<'hours_desc' | 'hours_asc' | 'days_desc' | 'evals_desc' | 'name_asc'>('hours_desc');

  const displayedUsers = useMemo(() => {
    const q = aminSearch.trim().toLowerCase();
    return users
      .filter((u) => {
        const lastStatus = u.payments[0]?.syncStatus || 'none';
        if (aminPayFilter !== 'all' && lastStatus !== aminPayFilter) return false;
        if (q && !`${u.fullName} ${u.nationalCode} ${u.phone} ${u.seminaryStatus}`.toLowerCase().includes(q)) {
          return false;
        }
        return true;
      })
      .slice()
      .sort((a, b) => {
        if (aminSortBy === 'hours_asc') return a.totalStandardHours - b.totalStandardHours;
        if (aminSortBy === 'days_desc') return b.distributorAminDays - a.distributorAminDays;
        if (aminSortBy === 'evals_desc') return b.approvedEvaluationsCount - a.approvedEvaluationsCount;
        if (aminSortBy === 'name_asc') return (a.fullName || '').localeCompare(b.fullName || '', 'fa');
        return b.totalStandardHours - a.totalStandardHours;
      });
  }, [users, aminSearch, aminPayFilter, aminSortBy]);

  const loadSummary = async () => {
    setLoading(true);
    try {
      const res = await fetchAmin1405Summary();
      setUsers(res.users);
      setPolicyVersion(res.policyVersion);
    } catch (err) {
      onNotify('error', 'خطا در دریافت گزارش سامانه امین ۱۴۰۵', err instanceof Error ? err.message : '');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSummary();
  }, []);

  const handleExportCsv = () => {
    const header = [
      'شناسه کاربر',
      'نام و نام خانوادگی',
      'کد ملی',
      'وضعیت حوزوی',
      'تعداد ارزیابی مؤثر',
      'مجموع ساعت استاندارد',
      'میانگین متحرک ۳ ماه',
      'روز امین توزیع‌گری',
    ];
    const rows = users.map((u) => [
      u.userId,
      u.fullName,
      u.nationalCode,
      u.seminaryStatus,
      u.approvedEvaluationsCount,
      u.totalStandardHours,
      u.rollingAverageHours,
      u.distributorAminDays,
    ]);
    const csv =
      '\uFEFF' +
      [header, ...rows]
        .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
        .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `amin-1405-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSavePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser) return;
    setSavingPay(true);
    try {
      await upsertAminPaymentStatus({
        userId: selectedUser.userId,
        roleTitle: selectedUser.roles[0]?.roleTitle || 'کنشگر رسانه‌ای',
        periodLabel: '۱۴۰۵',
        standardHours: selectedUser.totalStandardHours,
        aminDays: selectedUser.distributorAminDays,
        syncStatus: payStatus,
        paidAmountRials: payAmount,
        trackingCode: payTracking,
        note: payNote,
      });
      onNotify('success', 'وضعیت تبادل و پرداخت امین ثبت شد');
      setSelectedUser(null);
      await loadSummary();
    } catch (err) {
      onNotify('error', 'خطا در ثبت پرداخت امین', err instanceof Error ? err.message : '');
    } finally {
      setSavingPay(false);
    }
  };

  return (
    <div className="space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-200 bg-gradient-to-l from-emerald-50 via-white to-teal-50 p-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Award className="h-4 w-4 text-emerald-600" />
            گزارش ساعت استاندارد، انتقال مازاد ماهانه و تبادل سامانه امین ۱۴۰۵
          </h3>
          <p className="text-xs text-slate-600 mt-0.5">
            محاسبه‌شده بر اساس نسخه {toPersianDigits(policyVersion)} قوانین سوپرادمین (سقف ۱۸۰ ساعت ماهانه، انتقال مازاد به ماه‌های بعد، میانگین متحرک ۳ ماه فعال و روزهای توزیع‌گری)
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadSummary()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            بروزرسانی
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-700"
          >
            <Download className="h-3.5 w-3.5" />
            خروجی CSV برای سامانه امین
          </button>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
        <div className="p-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center gap-2 text-xs">
          <input
            type="search"
            value={aminSearch}
            onChange={(e) => setAminSearch(e.target.value)}
            placeholder="جستجو نام، کد ملی، موبایل..."
            className="flex-1 min-w-[180px] rounded-xl border border-slate-300 bg-white px-3 py-1.5"
          />
          <select
            value={aminPayFilter}
            onChange={(e) => setAminPayFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="all">همه وضعیت‌های پرداخت</option>
            <option value="none">بدون ثبت پرداخت</option>
            <option value="pending">در انتظار ارسال</option>
            <option value="sent">ارسال‌شده به امین</option>
            <option value="paid">واریز و تسویه‌شده</option>
            <option value="rejected">ردشده</option>
          </select>
          <select
            value={aminSortBy}
            onChange={(e) =>
              setAminSortBy(
                e.target.value as 'hours_desc' | 'hours_asc' | 'days_desc' | 'evals_desc' | 'name_asc'
              )
            }
            aria-label="مرتب‌سازی گزارش امین"
            className="rounded-xl border border-slate-300 bg-white px-2.5 py-1.5 font-semibold"
          >
            <option value="hours_desc">مرتب‌سازی: بیشترین ساعت استاندارد</option>
            <option value="hours_asc">کمترین ساعت استاندارد</option>
            <option value="days_desc">بیشترین روز امین توزیع‌گری</option>
            <option value="evals_desc">بیشترین ارزیابی مؤثر</option>
            <option value="name_asc">نام کاربر (الف تا ی)</option>
          </select>
        </div>
        {loading ? (
          <div className="p-8 text-center text-xs text-slate-500">در حال محاسبه ساعات استاندارد امین...</div>
        ) : displayedUsers.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">کاربری با این فیلتر برای گزارش یافت نشد.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="p-3">کاربر و وضعیت حوزوی</th>
                  <th className="p-3">ارزیابی مؤثر</th>
                  <th className="p-3">مجموع ساعت استاندارد</th>
                  <th className="p-3">تخصیص ماهانه (انتقال مازاد)</th>
                  <th className="p-3">میانگین متحرک ۳ ماه</th>
                  <th className="p-3">روز امین توزیع‌گری</th>
                  <th className="p-3">آخرین وضعیت پرداخت</th>
                  <th className="p-3">عملیات</th>
                </tr>
              </thead>
              <tbody>
                {displayedUsers.map((u) => {
                  const lastPay = u.payments[0];
                  return (
                    <tr key={u.userId} className="border-b border-slate-100 hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{u.fullName}</div>
                        <div className="text-[11px] text-slate-500">
                          {u.nationalCode || u.phone} · {u.seminaryStatus}
                        </div>
                      </td>
                      <td className="p-3 font-semibold text-slate-700">
                        {toPersianDigits(u.approvedEvaluationsCount)} مورد
                      </td>
                      <td className="p-3 font-black text-indigo-700">
                        {toPersianDigits(u.totalStandardHours)} ساعت
                      </td>
                      <td className="p-3">
                        {u.monthlyAllocations.length === 0 ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {u.monthlyAllocations.slice(0, 4).map((m) => (
                              <span
                                key={m.monthIndex}
                                className="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-700"
                              >
                                {m.monthLabel}: {toPersianDigits(m.allocatedHours)}س
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="p-3 font-bold text-sky-700">
                        {toPersianDigits(u.rollingAverageHours)} ساعت
                      </td>
                      <td className="p-3 font-bold text-emerald-700">
                        {toPersianDigits(u.distributorAminDays)} روز
                      </td>
                      <td className="p-3">
                        {lastPay ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                            <CheckCircle2 className="h-3 w-3" />
                            {SYNC_STATUS_LABELS[lastPay.syncStatus]}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600">
                            <Clock className="h-3 w-3" />
                            ثبت نشده
                          </span>
                        )}
                      </td>
                      <td className="p-3">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedUser(u);
                            setPayStatus(lastPay?.syncStatus || 'sent');
                            setPayAmount(lastPay?.paidAmountRials || 0);
                            setPayTracking(lastPay?.trackingCode || '');
                            setPayNote(lastPay?.note || '');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-slate-800"
                        >
                          <Wallet className="h-3.5 w-3.5" />
                          جزئیات و پرداخت
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* User Roles & Payment Return Modal */}
      {selectedUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setSelectedUser(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <h3 className="text-base font-bold text-slate-900">
              پرونده امین و ثبت بازگشت پرداخت: {selectedUser.fullName}
            </h3>

            {/* Roles & Direct Report Links */}
            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700">
                نقش‌ها، اعتبارنامه جاری و لینک مستقیم گزارش‌ها (ماده ۲۴):
              </div>
              {selectedUser.roles.length === 0 ? (
                <div className="text-xs text-slate-500">نقش ارزیابی‌شده‌ای ثبت نشده است.</div>
              ) : (
                <div className="space-y-1.5">
                  {selectedUser.roles.map((r, i) => (
                    <div
                      key={i}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-900">{r.skillName || r.roleTitle}</span>{' '}
                        <span className="text-slate-500">
                          (رده {toPersianDigits(r.tierNumber)} · سطح {r.grade} ·{' '}
                          {toPersianDigits(r.standardHours)} ساعت)
                        </span>
                      </div>
                      <a
                        href={r.directReportUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-indigo-600 hover:underline font-semibold"
                      >
                        لینک گزارش
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Payment Return Form */}
            <form onSubmit={handleSavePayment} className="space-y-3 border-t border-slate-200 pt-3 text-xs">
              <div className="font-bold text-slate-800">ثبت وضعیت تبادل / بازگشت پرداخت سامانه امین</div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <label className="space-y-1">
                  <span className="text-slate-600">وضعیت</span>
                  <select
                    value={payStatus}
                    onChange={(e) =>
                      setPayStatus(e.target.value as 'pending' | 'sent' | 'paid' | 'rejected')
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-semibold"
                  >
                    <option value="pending">در انتظار ارسال</option>
                    <option value="sent">ارسال‌شده به امین</option>
                    <option value="paid">واریز و تسویه شده</option>
                    <option value="rejected">ردشده در امین</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">مبلغ پرداختی (ریال)</span>
                  <input
                    type="number"
                    min={0}
                    value={payAmount}
                    onChange={(e) => setPayAmount(Number(e.target.value))}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
                  />
                </label>
                <label className="space-y-1">
                  <span className="text-slate-600">کد رهگیری امین</span>
                  <input
                    type="text"
                    value={payTracking}
                    onChange={(e) => setPayTracking(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 px-3 py-2"
                  />
                </label>
              </div>
              <input
                type="text"
                placeholder="یادداشت (اختیاری)..."
                value={payNote}
                onChange={(e) => setPayNote(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedUser(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2 font-semibold text-slate-700"
                >
                  بستن
                </button>
                <button
                  type="submit"
                  disabled={savingPay}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  <Save className="h-4 w-4" />
                  {savingPay ? 'در حال ثبت...' : 'ذخیره وضعیت امین'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
