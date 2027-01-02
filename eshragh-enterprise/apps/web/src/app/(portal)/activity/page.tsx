'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function ActivityRegistrationPage() {
  const router = useRouter();
  const { catalog, publishActivityCard } = useEshragh();

  const [step, setStep] = useState<'form' | 'preview'>('form');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [link, setLink] = useState('');
  const [selectedSkillId, setSelectedSkillId] = useState(catalog[0]?.id || 'SK-001');

  const selectedSkill = catalog.find((c) => c.id === selectedSkillId) || catalog[0];

  const handleAnalyze = (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || summary.trim().length < 10) return;
    setStep('preview');
  };

  const handlePublish = () => {
    if (!selectedSkill) return;
    publishActivityCard({
      title: title.trim(),
      summary: summary.trim(),
      roleHint: selectedSkill.role,
      domain: selectedSkill.domain,
      specialty: selectedSkill.specialty,
      skill: selectedSkill.skill,
      link: link.trim() || undefined,
    });
    router.push('/my-page');
  };

  if (step === 'preview' && selectedSkill) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          onClick={() => setStep('form')}
          className="inline-flex min-h-[40px] items-center gap-1 rounded-xl border border-ui-border bg-white px-3 text-xs font-bold text-brand-primary"
        >
          <ArrowRight className="h-4 w-4" />
          <span>بازگشت و اصلاح</span>
        </button>

        <section className="rounded-2xl border border-amber-300 bg-amber-50 p-3.5 text-xs leading-6 text-amber-950 flex gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-1 text-amber-700" />
          <div>
            <strong>اصل قطعی کسب‌وکار:</strong> موارد زیر صرفاً پیش‌بررسی هوش مصنوعی هستند و
            تأیید نهایی منحصراً پس از انتشار کارت و بررسی توسط کارشناس انسانی صادر می‌شود.
          </div>
        </section>

        <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-brand-tertiary">
            <Sparkles className="h-4 w-4" />
            <span>پیش‌نمایش کارت فعالیت (منطبق بر کاتالوگ ۳۰۱ مهارت)</span>
          </div>
          <h2 className="text-base font-bold text-brand-primary">{title}</h2>
          <p className="text-xs leading-6 text-brand-text">{summary}</p>

          <div className="space-y-1.5 rounded-xl bg-ui-subtle p-3 text-xs">
            <div className="flex justify-between">
              <span className="text-status-gray">مسیر کاتالوگ:</span>
              <span className="font-bold text-brand-primary">
                {selectedSkill.role} ← {selectedSkill.domain} ← {selectedSkill.specialty}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-status-gray">مهارت پیشنهادی:</span>
              <span className="font-bold text-brand-primary">
                {selectedSkill.skill} ({selectedSkill.id})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-status-gray">مدرک مورد نیاز:</span>
              <span className="font-bold text-amber-800">{selectedSkill.requiredDocs}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handlePublish}
            className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-gradient text-sm font-bold text-white shadow-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>انتشار فوری کارت و ارسال به صف کارشناس</span>
          </button>
        </section>
      </div>
    );
  }

  return (
    <form onSubmit={handleAnalyze} className="space-y-4">
      <section className="rounded-2xl bg-brand-gradient p-4 text-white space-y-1">
        <h2 className="text-sm font-bold flex items-center gap-1.5">
          <Sparkles className="h-4 w-4 text-brand-gold-light" />
          <span>ثبت فعالیت و پیش‌بررسی هوشمند</span>
        </h2>
        <p className="text-[11px] text-white/85">
          کارت فعالیت بلافاصله پس از تأیید پیش‌نمایش منتشر شده و مؤلفه‌ها وارد صف احراز انسانی می‌شوند.
        </p>
      </section>

      <div className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
        <div>
          <label className="mb-1 block text-xs font-bold text-brand-primary">عنوان فعالیت</label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثلاً: کانال تولید پادکست تاریخ اسلام"
            className="h-11 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-brand-primary">شرح کامل فعالیت</label>
          <textarea
            required
            rows={4}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="توضیح دهید چه خروجی واقعی تولید، منتشر یا مدیریت می‌کنید..."
            className="w-full rounded-xl border border-ui-border-strong p-3 text-xs leading-6"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-brand-primary">
            لینک محیط فعالیت (اختیاری)
          </label>
          <input
            type="url"
            dir="ltr"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            placeholder="https://eitaa.com/your_channel"
            className="h-11 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-bold text-brand-primary">
            مهارت مرتبط از کاتالوگ رسمی ۳۰۱ مهارت
          </label>
          <select
            value={selectedSkillId}
            onChange={(e) => setSelectedSkillId(e.target.value)}
            className="h-11 w-full rounded-xl border border-ui-border-strong bg-white px-3 text-xs"
          >
            {catalog.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} — {c.role} / {c.skill}
              </option>
            ))}
          </select>
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-brand-gradient text-sm font-bold text-white"
        >
          <Sparkles className="h-4 w-4" />
          <span>پیش‌بررسی هوشمند و مشاهده پیش‌نمایش</span>
        </button>
      </div>
    </form>
  );
}
