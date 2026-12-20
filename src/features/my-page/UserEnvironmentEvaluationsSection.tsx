import React, { useEffect, useState } from 'react';
import {
  Archive,
  Award,
  CheckCircle2,
  Clock,
  Globe,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  AminSummaryUserItem,
  fetchAmin1405Summary,
  fetchDistributorEvaluations,
} from '../../services/evaluation-policy.service';
import type { DistributorEnvironmentEvaluationRecord } from '../../types/evaluation-policy';

interface UserEnvironmentEvaluationsSectionProps {
  userId?: string;
  userPhone?: string;
}

export const UserEnvironmentEvaluationsSection: React.FC<
  UserEnvironmentEvaluationsSectionProps
> = ({ userId, userPhone }) => {
  const [envEvals, setEnvEvals] = useState<DistributorEnvironmentEvaluationRecord[]>([]);
  const [aminData, setAminData] = useState<AminSummaryUserItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [swModal, setSwModal] = useState<DistributorEnvironmentEvaluationRecord | null>(null);

  useEffect(() => {
    if (!userId && !userPhone) {
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    Promise.all([
      fetchDistributorEvaluations({
        userId: userId || undefined,
        userPhone: !userId ? userPhone : undefined,
        userView: true, // Strictly strips raw numeric per-field scores per PDF page 9
      }).catch(() => []),
      userId
        ? fetchAmin1405Summary(userId)
            .then((r) => r.users[0] || null)
            .catch(() => null)
        : Promise.resolve(null),
    ])
      .then(([evals, amin]) => {
        if (!mounted) return;
        setEnvEvals(evals);
        setAminData(amin);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [userId, userPhone]);

  if (loading) return null;

  const hasAmin =
    aminData &&
    (aminData.totalStandardHours > 0 ||
      aminData.distributorAminDays > 0 ||
      aminData.roles.length > 0);
  if (!hasAmin && envEvals.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="سوابق ارزیابی محیط و اعتبارنامه امین"
      className="space-y-4"
      dir="rtl"
    >
      {/* Amin 1405 Standard Hours & Specialist Credentials */}
      {hasAmin && aminData && (
        <div className="rounded-2xl border border-indigo-200 bg-gradient-to-l from-indigo-50/70 via-white to-emerald-50/50 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Award className="h-4 w-4 text-indigo-600" />
              اعتبارنامه تخصصی و ساعت استاندارد امین ۱۴۰۵
            </h3>
            <span className="rounded-full bg-white border border-indigo-200 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-700">
              {toPersianDigits(aminData.approvedEvaluationsCount)} ارزیابی مؤثر
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-slate-500">مجموع ساعت استاندارد</div>
              <div className="text-lg font-black text-indigo-700 mt-0.5">
                {toPersianDigits(aminData.totalStandardHours)} ساعت
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-slate-500">میانگین متحرک ۳ ماه فعال</div>
              <div className="text-lg font-black text-sky-700 mt-0.5">
                {toPersianDigits(aminData.rollingAverageHours)} ساعت
              </div>
            </div>
            <div className="rounded-xl bg-white border border-slate-200 p-3">
              <div className="text-slate-500">روز امین توزیع‌گری</div>
              <div className="text-lg font-black text-emerald-700 mt-0.5">
                {toPersianDigits(aminData.distributorAminDays)} روز
              </div>
            </div>
          </div>

          {aminData.roles.filter((r) => r.grade !== 'D').length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {aminData.roles
                .filter((r) => r.grade !== 'D')
                .map((r, idx) => (
                  <div
                    key={idx}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-white px-3 py-1.5 text-xs"
                  >
                    <CheckCircle2
                      className={`h-3.5 w-3.5 ${
                        r.isCurrentlyActive ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    />
                    <span className="font-bold text-slate-800">{r.skillName || r.roleTitle}</span>
                    <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700">
                      سطح {r.grade === 'A' ? 'الف' : r.grade === 'B' ? 'ب' : 'ج'}
                    </span>
                    <span className="text-[10px] text-slate-500">
                      {r.isCurrentlyActive ? 'اعتبار جاری' : 'منقضی'}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Environment Evaluation History Table (PDF Page 9 — Strengths/Weaknesses only) */}
      {envEvals.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Globe className="h-4 w-4 text-sky-600" />
              سوابق ارزیابی محیط‌های من ({toPersianDigits(envEvals.length)})
            </h3>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="p-2.5">نام محیط</th>
                  <th className="p-2.5">ارزیاب</th>
                  <th className="p-2.5">امتیاز (از ۱۰۰)</th>
                  <th className="p-2.5">سطح محیط</th>
                  <th className="p-2.5">وضعیت</th>
                  <th className="p-2.5">تاریخ</th>
                  <th className="p-2.5">بازخورد</th>
                </tr>
              </thead>
              <tbody>
                {envEvals.map((ev) => (
                  <tr key={ev.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                    <td className="p-2.5 font-bold text-slate-900">{ev.environmentTitle}</td>
                    <td className="p-2.5 text-slate-600">{ev.evaluatorName}</td>
                    <td className="p-2.5 font-black text-indigo-700">
                      {toPersianDigits(ev.finalScore)} / ۱۰۰
                    </td>
                    <td className="p-2.5">
                      <span className="rounded-full bg-sky-50 border border-sky-200 px-2.5 py-0.5 text-[11px] font-bold text-sky-800">
                        {ev.levelLabel}
                      </span>
                    </td>
                    <td className="p-2.5">
                      {ev.status === 'latest' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                          <Clock className="h-3 w-3" /> آخرین ارزیابی
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">
                          <Archive className="h-3 w-3" /> آرشیوشده
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 text-slate-500">
                      {new Date(ev.evaluatedAt).toLocaleDateString('fa-IR')}
                    </td>
                    <td className="p-2.5">
                      <button
                        type="button"
                        onClick={() => setSwModal(ev)}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-[11px] font-bold text-indigo-700 hover:bg-indigo-100"
                      >
                        نقاط قوت و ضعف
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Strengths & Weaknesses Modal (strictly NO numeric per-field scores or stats) */}
      {swModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          onClick={() => setSwModal(null)}
        >
          <div
            className="w-full max-w-lg rounded-2xl bg-white p-5 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
            dir="rtl"
          >
            <div className="flex items-start justify-between gap-2 border-b border-slate-100 pb-3">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  نقاط قوت و ضعف محیط: {swModal.environmentTitle}
                </h4>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  امتیاز کل: {toPersianDigits(swModal.finalScore)} از ۱۰۰ ({swModal.levelLabel})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSwModal(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3 space-y-1.5">
                <div className="font-bold text-emerald-800 flex items-center gap-1">
                  <TrendingUp className="h-3.5 w-3.5" /> نقاط قوت
                </div>
                {swModal.strengths.length === 0 ? (
                  <p className="text-slate-500">نقطه قوت مشخصی ثبت نشده است.</p>
                ) : (
                  <ul className="list-disc pr-4 space-y-1 text-slate-700">
                    {swModal.strengths.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3 space-y-1.5">
                <div className="font-bold text-rose-800 flex items-center gap-1">
                  <Sparkles className="h-3.5 w-3.5" /> نقاط قابل بهبود (ضعف)
                </div>
                {swModal.weaknesses.length === 0 ? (
                  <p className="text-slate-500">نقطه ضعفی گزارش نشده است.</p>
                ) : (
                  <ul className="list-disc pr-4 space-y-1 text-slate-700">
                    {swModal.weaknesses.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
