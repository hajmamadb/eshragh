'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, CheckCircle2, UserCheck } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { useEshragh } from '@/lib/store/eshragh-store';

const PROVINCES = [
  'تهران', 'قم', 'اصفهان', 'خراسان رضوی', 'فارس', 'آذربایجان شرقی', 'مازندران',
  'گیلان', 'خوزستان', 'کرمان', 'یزد', 'مرکزی', 'البرز', 'همدان', 'سایر استان‌ها',
];

const INITIAL_ROLES = ['آفرینشگر', 'توزیعگر', 'مرجع پاسخ', 'آموزشگر', 'فناور', 'مدیر تشکل'];

export default function ProfileCompletionPage() {
  const { notify, refreshFromGateway, policy } = useEshragh();
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [province, setProvince] = useState('تهران');
  const [roleLabel, setRoleLabel] = useState('آفرینشگر');
  const [bio, setBio] = useState('');
  const [completed, setCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      if (getApiMode() === 'mock') {
        setLoading(false);
        return;
      }
      const res = await eshraghApi.identity.getProfile();
      if (!active) return;
      if (!res.ok) {
        setError(res.messageFa);
        setLoading(false);
        return;
      }
      setFullName(res.data.fullName || '');
      setUsername(res.data.username || '');
      setProvince(res.data.province || 'تهران');
      setRoleLabel(res.data.roleLabel || 'آفرینشگر');
      setBio(res.data.bio || '');
      setCompleted(Boolean(res.data.profileCompleted));
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const completionPct = Math.round(
    ([fullName.trim(), province.trim(), roleLabel.trim(), bio.trim()].filter(Boolean).length / 4) * 100
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !province.trim() || !roleLabel.trim()) {
      notify('error', 'تکمیل نام، استان و نقش اولیه الزامی است');
      return;
    }
    setSaving(true);
    const res = await eshraghApi.identity.completeProfile({
      fullName: fullName.trim(),
      username: username.trim() || undefined,
      province: province.trim(),
      roleLabel: roleLabel.trim(),
      bio: bio.trim(),
    });
    setSaving(false);
    if (!res.ok) {
      notify('error', 'ذخیره اطلاعات انجام نشد', res.messageFa);
      return;
    }
    setCompleted(true);
    if (res.data.milestoneAwarded) {
      notify('success', 'پروفایل تکمیل شد', `+${res.data.pointsReward} امتیاز تکمیل پروفایل ثبت شد.`);
    } else {
      notify('success', 'اطلاعات پروفایل به‌روزرسانی شد');
    }
    await refreshFromGateway();
  };

  return (
    <div className="space-y-4 pb-6">
      <header className="rounded-2xl border border-ui-border bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-brand-primary">
            <UserCheck className="h-5 w-5" />
            <h1 className="text-base font-bold">تکمیل اطلاعات پروفایل</h1>
          </div>
          {completed && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-800">
              <CheckCircle2 className="h-3.5 w-3.5" />
              تکمیل‌شده
            </span>
          )}
        </div>
        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px] text-status-gray">
            <span>درصد تکمیل پروفایل</span>
            <span className="font-bold text-brand-primary">{completionPct}%</span>
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-ui-subtle">
            <div className="h-full rounded-full bg-brand-primary transition-all" style={{ width: `${completionPct}%` }} />
          </div>
        </div>
      </header>

      {!completed && (
        <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          <Award className="h-4 w-4 shrink-0" />
          <span>با تکمیل اطلاعات پایه، امتیاز تکمیل پروفایل ({policy.profileCompletedPoints} امتیاز) یک‌بار به کارنامه شما افزوده می‌شود.</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">
          در حال بارگذاری اطلاعات...
        </div>
      ) : error ? (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">{error}</div>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3 rounded-2xl border border-ui-border bg-white p-4">
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-brand-primary">نام و نام خانوادگی</span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-brand-primary">نام کاربری</span>
            <input
              type="text"
              dir="ltr"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
            />
          </label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-brand-primary">استان</span>
              <select
                value={province}
                onChange={(e) => setProvince(e.target.value)}
                className="h-10 w-full rounded-xl border border-ui-border-strong bg-white px-2.5 text-xs"
              >
                {PROVINCES.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs">
              <span className="font-bold text-brand-primary">حوزه / نقش اولیه</span>
              <select
                value={roleLabel}
                onChange={(e) => setRoleLabel(e.target.value)}
                className="h-10 w-full rounded-xl border border-ui-border-strong bg-white px-2.5 text-xs"
              >
                {INITIAL_ROLES.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </label>
          </div>
          <label className="block space-y-1 text-xs">
            <span className="font-bold text-brand-primary">معرفی کوتاه (بیو)</span>
            <textarea
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full rounded-xl border border-ui-border-strong p-3 text-xs"
            />
          </label>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] rounded-xl bg-brand-primary px-5 text-xs font-bold text-white disabled:opacity-60"
            >
              {saving ? 'در حال ذخیره...' : completed ? 'به‌روزرسانی پروفایل' : 'تکمیل و دریافت امتیاز'}
            </button>
            <Link
              href="/security-setup"
              className="inline-flex min-h-[42px] items-center rounded-xl border border-ui-border-strong bg-ui-subtle px-4 text-xs font-bold text-brand-primary"
            >
              تنظیمات امنیت ورود
            </Link>
          </div>
        </form>
      )}
    </div>
  );
}
