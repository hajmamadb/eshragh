'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, RotateCcw, Save, Settings, ShieldCheck } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { PolicySettings } from '@/lib/types';

export default function AdminSettingsPage() {
  const { policy, updatePolicy } = useEshragh();
  const [draft, setDraft] = useState<PolicySettings>(policy);

  useEffect(() => {
    setDraft(policy);
  }, [policy]);

  const weightSum =
    Number(draft.contentWeight || 0) +
    Number(draft.mediumWeight || 0) +
    Number(draft.qualityWeight || 0) +
    Number(draft.impactWeight || 0);

  const isWeightValid = weightSum === 100;
  const isOtpValid = draft.otpDigits >= 4 && draft.otpDigits <= 6;
  const isTtlValid = draft.baleMagicLinkTtlSeconds >= 30 && draft.baleMagicLinkTtlSeconds <= 300;
  const isValid = isWeightValid && isOtpValid && isTtlValid;

  const isDirty = JSON.stringify(draft) !== JSON.stringify(policy);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isValid || !isDirty) return;
    updatePolicy({
      registrationPoints: Math.max(0, Number(draft.registrationPoints) || 0),
      profileCompletedPoints: Math.max(0, Number(draft.profileCompletedPoints) || 0),
      firstActivityPoints: Math.max(0, Number(draft.firstActivityPoints) || 0),
      contentWeight: Number(draft.contentWeight) || 0,
      mediumWeight: Number(draft.mediumWeight) || 0,
      qualityWeight: Number(draft.qualityWeight) || 0,
      impactWeight: Number(draft.impactWeight) || 0,
      otpDigits: Number(draft.otpDigits) || 4,
      baleTwoStepEnabled: Boolean(draft.baleTwoStepEnabled),
      baleMagicLinkTtlSeconds: Number(draft.baleMagicLinkTtlSeconds) || 60,
    });
  };

  return (
    <form onSubmit={handleSave} className="space-y-4 max-w-3xl">
      <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings className="h-5 w-5 text-brand-tertiary" />
            <h2 className="text-sm font-bold text-brand-primary">
              سیاست‌های اساسی احراز، امنیت و امتیازدهی
            </h2>
          </div>
          {isDirty && (
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-900">
              تغییرات ذخیره‌نشده
            </span>
          )}
        </div>

        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5 text-xs text-emerald-950 flex items-center gap-2.5">
          <ShieldCheck className="h-5 w-5 shrink-0 text-status-green" />
          <span>
            تأیید نهایی انسانی (Human-only Final Approval) در سطح هسته قفل است و هوش مصنوعی هرگز
            مجوز صدور تأیید نهایی (approved) ندارد.
          </span>
        </div>

        {/* Onboarding Points */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-extrabold text-brand-primary">قوانین امتیازدهی شروع کار</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="reg-pts" className="mb-2 block text-xs font-bold text-brand-primary">
                امتیاز ثبت‌نام
              </label>
              <input
                id="reg-pts"
                type="number"
                min={0}
                value={draft.registrationPoints}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, registrationPoints: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="profile-pts" className="mb-2 block text-xs font-bold text-brand-primary">
                امتیاز تکمیل پروفایل
              </label>
              <input
                id="profile-pts"
                type="number"
                min={0}
                value={draft.profileCompletedPoints}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, profileCompletedPoints: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="first-act-pts" className="mb-2 block text-xs font-bold text-brand-primary">
                امتیاز اولین فعالیت
              </label>
              <input
                id="first-act-pts"
                type="number"
                min={0}
                value={draft.firstActivityPoints}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, firstActivityPoints: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
              />
            </div>
          </div>
        </div>

        {/* Evaluation Weights */}
        <div className="space-y-3 border-t border-ui-border pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-extrabold text-brand-primary">وزن شاخص‌های چهارگانه ارزیابی</h3>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                isWeightValid
                  ? 'bg-emerald-50 text-status-green border border-emerald-200'
                  : 'bg-rose-50 text-rose-700 border border-rose-200'
              }`}
            >
              {isWeightValid ? (
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              ) : (
                <AlertCircle className="h-3.5 w-3.5 shrink-0" />
              )}
              <span>مجموع وزن‌های ارزیابی: {toPersianDigits(weightSum)}٪</span>
            </span>
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[
              { k: 'contentWeight' as const, l: 'وزن محتوا (٪)' },
              { k: 'mediumWeight' as const, l: 'وزن مدیوم (٪)' },
              { k: 'qualityWeight' as const, l: 'وزن کیفیت (٪)' },
              { k: 'impactWeight' as const, l: 'وزن اثرگذاری (٪)' },
            ].map((w) => (
              <div key={w.k}>
                <label htmlFor={w.k} className="mb-2 block text-[11px] font-bold text-brand-primary">
                  {w.l}
                </label>
                <input
                  id={w.k}
                  type="number"
                  min={0}
                  max={100}
                  value={draft[w.k]}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, [w.k]: Number(e.target.value) }))
                  }
                  className={`h-10 w-full rounded-xl border px-3 text-xs font-bold tabular-nums ${
                    isWeightValid ? 'border-ui-border-strong' : 'border-rose-300 bg-rose-50/30'
                  }`}
                />
              </div>
            ))}
          </div>

          {!isWeightValid && (
            <p role="alert" className="text-xs font-bold text-rose-700">
              مجموع وزن‌ها باید دقیقاً ۱۰۰٪ باشد تا امکان ذخیره تنظیمات فعال شود.
            </p>
          )}
        </div>

        {/* OTP & Bale Security */}
        <div className="space-y-3 border-t border-ui-border pt-4">
          <h3 className="text-xs font-extrabold text-brand-primary">تنظیمات امنیتی ورود و ربات بله</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="otp-digits" className="mb-2 block text-xs font-bold text-brand-primary">
                طول کد ورود OTP پیامک و بله (۴ تا ۶ رقم)
              </label>
              <input
                id="otp-digits"
                type="number"
                min={4}
                max={6}
                value={draft.otpDigits}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, otpDigits: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
              />
              {!isOtpValid && (
                <p className="mt-1 text-[11px] font-bold text-rose-700">مقدار باید بین ۴ تا ۶ رقم باشد.</p>
              )}
            </div>

            <div>
              <label htmlFor="magic-ttl" className="mb-2 block text-xs font-bold text-brand-primary">
                اعتبار لینک یک‌بارمصرف بله (ثانیه: ۳۰ تا ۳۰۰)
              </label>
              <input
                id="magic-ttl"
                type="number"
                min={30}
                max={300}
                value={draft.baleMagicLinkTtlSeconds}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, baleMagicLinkTtlSeconds: Number(e.target.value) }))
                }
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
              />
              {!isTtlValid && (
                <p className="mt-1 text-[11px] font-bold text-rose-700">مقدار باید بین ۳۰ تا ۳۰۰ ثانیه باشد.</p>
              )}
            </div>
          </div>

          <label className="flex items-center gap-2.5 rounded-xl bg-ui-subtle p-3.5 text-xs text-brand-text cursor-pointer">
            <input
              type="checkbox"
              checked={draft.baleTwoStepEnabled}
              onChange={(e) =>
                setDraft((prev) => ({ ...prev, baleTwoStepEnabled: e.target.checked }))
              }
              className="h-4 w-4 accent-[#080A4F]"
            />
            <span>
              ورود دومرحله‌ای با <strong>دکمه شیشه‌ای امن بله</strong> (سوختن آنی لینک پس از ۱ بار مصرف)
            </span>
          </label>
        </div>

        {/* Explicit Save / Revert Actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-ui-border pt-4">
          <button
            type="submit"
            disabled={!isDirty || !isValid}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-brand-primary px-5 text-xs font-bold text-white transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <Save className="h-4 w-4" />
            <span>ذخیره تنظیمات</span>
          </button>

          <button
            type="button"
            disabled={!isDirty}
            onClick={() => setDraft(policy)}
            className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-ui-border-strong bg-white px-4 text-xs font-bold text-brand-primary transition-opacity disabled:opacity-45 disabled:cursor-not-allowed"
          >
            <RotateCcw className="h-4 w-4" />
            <span>بازگردانی</span>
          </button>
        </div>
      </section>
    </form>
  );
}
