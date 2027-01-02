'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { CheckCircle2, RotateCcw, Sparkles } from 'lucide-react';
import { eshraghApi } from '@/lib/api/client';
import { useEshragh } from '@/lib/store/eshragh-store';

interface QaOption {
  optionId: string;
  label: string;
  hint: string;
}

interface QaQuestion {
  questionId: string;
  topic: string;
  prompt: string;
  evidenceGap: string;
  options: QaOption[];
}

interface QaRec {
  skillId: string;
  role: string;
  domain: string;
  specialty: string;
  tendency: string;
  skill: string;
  requiredDocs: string;
  matchScore: number;
}

interface QaSession {
  id: string;
  status: string;
  initialDescription: string;
  questions: QaQuestion[];
  answers: Array<{ questionId: string; optionId: string; label: string }>;
  recommendations: QaRec[];
  savedSelection?: { skillId: string; role: string; skill: string } | null;
}

export default function RoleQaPage() {
  const { notify } = useEshragh();
  const [description, setDescription] = useState('');
  const [session, setSession] = useState<QaSession | null>(null);
  const [busy, setBusy] = useState(false);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    if (description.trim().length < 10) {
      notify('error', 'لطفاً حداقل ۱۰ کاراکتر درباره فعالیت واقعی خود بنویسید');
      return;
    }
    setBusy(true);
    const res = await eshraghApi.roleQa.start(description.trim());
    setBusy(false);
    if (!res.ok) {
      notify('error', 'شروع جلسه پرسش و پاسخ انجام نشد', res.messageFa);
      return;
    }
    setSession(res.data as unknown as QaSession);
  };

  const handleAnswer = async (questionId: string, optionId: string) => {
    if (!session) return;
    setBusy(true);
    const res = await eshraghApi.roleQa.answer(session.id, questionId, optionId);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'ثبت پاسخ انجام نشد', res.messageFa);
      return;
    }
    setSession(res.data as unknown as QaSession);
  };

  const handleSave = async (skillId: string) => {
    if (!session) return;
    setBusy(true);
    const res = await eshraghApi.roleQa.save(session.id, skillId);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'ذخیره پیشنهاد انجام نشد', res.messageFa);
      return;
    }
    setSession(res.data as unknown as QaSession);
    notify('success', 'پیشنهاد نقش و مهارت در پرونده ذخیره شد');
  };

  const handleRestart = async () => {
    if (!session) return;
    setBusy(true);
    const res = await eshraghApi.roleQa.restart(session.id);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'بازنشانی انجام نشد', res.messageFa);
      return;
    }
    setSession(res.data as unknown as QaSession);
  };

  const answeredIds = new Set((session?.answers || []).map((a) => a.questionId));
  const nextQuestion = session?.questions.find((q) => !answeredIds.has(q.questionId));

  return (
    <div className="space-y-4 pb-6">
      <header className="rounded-2xl border border-ui-border bg-white p-4">
        <div className="flex items-center gap-2 text-brand-primary">
          <Sparkles className="h-5 w-5 text-brand-gold" />
          <h1 className="text-base font-bold">تشخیص هوشمند نقش، حوزه و مهارت</h1>
        </div>
        <p className="mt-1 text-xs text-status-gray">
          به‌جای انتخاب دستی نقش، شرح کوتاهی از خروجی واقعی فعالیت خود بنویسید تا سامانه از کاتالوگ رسمی ۳۰۱ مهارت پیشنهاد دقیق ارائه دهد.
        </p>
      </header>

      {!session && (
        <form onSubmit={handleStart} className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="مثلاً: در پیام‌رسان ایتا کانال آموزشی و پادکست صوتی تولید و منتشر می‌کنم..."
            className="w-full rounded-xl border border-ui-border-strong p-3 text-xs"
          />
          <button
            type="submit"
            disabled={busy}
            className="min-h-[42px] rounded-xl bg-brand-primary px-5 text-xs font-bold text-white disabled:opacity-60"
          >
            {busy ? 'در حال تحلیل...' : 'شروع بررسی هوشمند'}
          </button>
        </form>
      )}

      {session && (
        <>
          <div className="flex items-center justify-between rounded-2xl border border-ui-border bg-white px-4 py-3 text-xs">
            <span className="truncate font-bold text-brand-primary">{session.initialDescription}</span>
            <button
              type="button"
              onClick={handleRestart}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-ui-border-strong px-2.5 py-1 text-[11px] font-bold text-brand-primary"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              اجرای مجدد
            </button>
          </div>

          {nextQuestion && (
            <section className="rounded-2xl border border-brand-primary/20 bg-white p-4 space-y-3">
              <div className="text-[11px] font-bold text-brand-accent">پرسش تکمیلی</div>
              <h2 className="text-sm font-bold text-brand-primary">{nextQuestion.prompt}</h2>
              <div className="space-y-2">
                {nextQuestion.options.map((opt) => (
                  <button
                    key={opt.optionId}
                    type="button"
                    disabled={busy}
                    onClick={() => handleAnswer(nextQuestion.questionId, opt.optionId)}
                    className="flex w-full items-center justify-between rounded-xl border border-ui-border-strong px-3.5 py-3 text-start text-xs hover:bg-ui-primary-soft"
                  >
                    <span className="font-bold text-brand-primary">{opt.label}</span>
                    <span className="text-[10px] text-status-gray">{opt.hint}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          {session.savedSelection && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 space-y-2">
              <div className="flex items-center gap-1.5 font-bold">
                <CheckCircle2 className="h-4 w-4" />
                <span>پیشنهاد ذخیره‌شده: {session.savedSelection.role} — {session.savedSelection.skill} ({session.savedSelection.skillId})</span>
              </div>
              <p className="text-[11px]">این انتخاب صرفاً پیشنهاد کاربر است و تأیید نهایی پس از بررسی کارشناس انسانی ثبت می‌شود.</p>
              <Link href="/activity" className="inline-flex rounded-lg bg-emerald-700 px-3 py-1.5 text-[11px] font-bold text-white">
                ادامه و ثبت کارت فعالیت
              </Link>
            </div>
          )}

          <section className="space-y-2.5">
            <h2 className="text-xs font-bold text-brand-primary">پیشنهادهای کاتالوگ رسمی ۳۰۱ مهارت</h2>
            {(session.recommendations || []).map((rec) => (
              <div key={rec.skillId} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold text-brand-primary">{rec.role} · {rec.specialty} · {rec.skill}</div>
                    <div className="text-[11px] text-status-gray">{rec.skillId} · حوزه: {rec.domain}</div>
                  </div>
                  <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                    تطابق {Math.min(85, rec.matchScore)}%
                  </span>
                </div>
                {rec.requiredDocs && (
                  <p className="text-[11px] text-status-gray">مدرک پیشنهادی برای کارشناس: {rec.requiredDocs}</p>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSave(rec.skillId)}
                  className="min-h-[34px] rounded-lg bg-brand-primary px-3 text-[11px] font-bold text-white"
                >
                  انتخاب و اتصال به پرونده
                </button>
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
