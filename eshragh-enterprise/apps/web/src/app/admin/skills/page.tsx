'use client';

import React, { useMemo, useState } from 'react';
import { BookOpen, Download, Plus, RotateCcw, Search, Trash2, X } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function AdminSkillsPage() {
  const { catalog, addCatalogSkill, deleteCatalogSkill, refreshFromGateway, notify } = useEshragh();

  const handleExport = async () => {
    if (getApiMode() === 'gateway') {
      const res = await eshraghApi.catalog.exportAll();
      if (!res.ok) {
        notify('error', 'خطا در خروجی گرفتن از کاتالوگ', res.messageFa);
        return;
      }
      const blob = new Blob([JSON.stringify(res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'eshragh-catalog-301.json';
      a.click();
      URL.revokeObjectURL(url);
      notify('success', 'خروجی JSON کاتالوگ دانلود شد');
      return;
    }
    notify('info', 'خروجی JSON فقط در حالت Gateway فعال است');
  };

  const handleResetOfficial = async () => {
    if (getApiMode() !== 'gateway') return;
    const res = await eshraghApi.catalog.reset();
    if (!res.ok) {
      notify('error', 'بازنشانی کاتالوگ انجام نشد', res.messageFa);
      return;
    }
    await refreshFromGateway();
    notify('success', `کاتالوگ رسمی با ${res.data.totalCount} مهارت همگام شد`);
  };
  const [q, setQ] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('همه');
  const [showAddForm, setShowAddForm] = useState(false);

  const [id, setId] = useState('');
  const [role, setRole] = useState('آفرینشگر');
  const [domain, setDomain] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [skill, setSkill] = useState('');
  const [requiredDocs, setRequiredDocs] = useState('');

  const roles = useMemo(
    () => ['همه', ...Array.from(new Set(catalog.map((c) => c.role)))],
    [catalog]
  );

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return catalog.filter((c) => {
      if (roleFilter !== 'همه' && c.role !== roleFilter) return false;
      if (!query) return true;
      return `${c.id} ${c.role} ${c.domain} ${c.specialty} ${c.skill}`.toLowerCase().includes(query);
    });
  }, [catalog, q, roleFilter]);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const code = id.trim().toUpperCase();
    if (!/^SK-\d{3,}$/.test(code)) {
      notify('error', 'کد مهارت نامعتبر است', 'الگوی استاندارد مانند SK-302 را وارد کنید.');
      return;
    }
    if (catalog.some((c) => c.id.toUpperCase() === code)) {
      notify('error', 'کد مهارت تکراری است', `ردیف ${code} قبلاً ثبت شده است.`);
      return;
    }
    if (!role.trim() || !domain.trim() || !specialty.trim() || !skill.trim() || !requiredDocs.trim()) {
      notify('error', 'لطفاً تمام فیلدهای الزامی را تکمیل کنید');
      return;
    }

    addCatalogSkill({
      id: code,
      role: role.trim(),
      domain: domain.trim(),
      specialty: specialty.trim(),
      skill: skill.trim(),
      requiredDocs: requiredDocs.trim(),
    });
    setId('');
    setDomain('');
    setSpecialty('');
    setSkill('');
    setRequiredDocs('');
    setShowAddForm(false);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو بر اساس کد، نقش، حوزه، تخصص یا مهارت..."
            className="h-10 w-full rounded-xl border border-ui-border bg-white ps-10 pe-3 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-ui-primary-soft px-3 py-1.5 text-[11px] font-bold text-brand-primary whitespace-nowrap">
            <BookOpen className="h-3.5 w-3.5" />
            <span>{toPersianDigits(catalog.length)} ردیف (هدف نهایی: ۳۰۱ مهارت)</span>
          </span>
          <button
            type="button"
            onClick={handleExport}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-ui-border-strong bg-white px-3 text-xs font-bold text-brand-primary"
          >
            <Download className="h-4 w-4" />
            <span>خروجی</span>
          </button>
          <button
            type="button"
            onClick={handleResetOfficial}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-ui-border-strong bg-white px-3 text-xs font-bold text-brand-primary"
          >
            <RotateCcw className="h-4 w-4" />
            <span>بازنشانی ۳۰۱</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAddForm((v) => !v)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-brand-primary px-3.5 text-xs font-bold text-white"
          >
            {showAddForm ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            <span>{showAddForm ? 'بستن فرم' : 'افزودن مهارت جدید'}</span>
          </button>
        </div>
      </div>

      {showAddForm && (
        <form
          onSubmit={handleAdd}
          className="rounded-2xl border border-ui-border bg-white p-4 space-y-3"
        >
          <h2 className="text-xs font-extrabold text-brand-primary">ثبت ردیف جدید در کاتالوگ مهارت‌ها</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <input
              type="text"
              required
              value={id}
              onChange={(e) => setId(e.target.value)}
              placeholder="کد مهارت (مثلاً SK-302)"
              dir="ltr"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <input
              type="text"
              required
              value={role}
              onChange={(e) => setRole(e.target.value)}
              placeholder="نقش (مثلاً آفرینشگر)"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <input
              type="text"
              required
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              placeholder="حوزه تخصصی"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <input
              type="text"
              required
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              placeholder="تخصص"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <input
              type="text"
              required
              value={skill}
              onChange={(e) => setSkill(e.target.value)}
              placeholder="عنوان مهارت"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <input
              type="text"
              required
              value={requiredDocs}
              onChange={(e) => setRequiredDocs(e.target.value)}
              placeholder="مدرک لازم جهت احراز"
              className="h-10 rounded-xl border border-ui-border-strong px-3 text-xs"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-status-green px-4 text-xs font-bold text-white"
            >
              <Plus className="h-4 w-4" />
              <span>ثبت در کاتالوگ</span>
            </button>
          </div>
        </form>
      )}

      {/* Role Filter Chips */}
      <div className="flex flex-wrap gap-1.5">
        {roles.map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRoleFilter(r)}
            className={`min-h-[34px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
              roleFilter === r
                ? 'border-brand-primary bg-brand-primary text-white'
                : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
            }`}
          >
            {r === 'همه' ? 'همه نقش‌ها' : r}
          </button>
        ))}
      </div>

      <section className="rounded-2xl border border-ui-border bg-white overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-start text-xs">
            <thead className="bg-ui-subtle text-status-gray">
              <tr>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">کد</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">نقش</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">حوزه تخصصی</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">تخصص</th>
                <th className="px-4 py-3 text-start font-bold whitespace-nowrap">مهارت</th>
                <th className="px-4 py-3 text-start font-bold">مدرک لازم</th>
                <th className="px-4 py-3 text-end font-bold whitespace-nowrap">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ui-border">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-xs text-status-gray">
                    مهارتی مطابق فیلتر انتخاب‌شده یافت نشد.
                  </td>
                </tr>
              ) : (
                filtered.map((c) => (
                  <tr key={c.id} className="hover:bg-ui-subtle/40">
                    <td className="px-4 py-3 font-bold text-brand-tertiary whitespace-nowrap" dir="ltr">
                      {c.id}
                    </td>
                    <td className="px-4 py-3 font-bold text-brand-primary whitespace-nowrap">
                      {c.role}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{c.domain}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{c.specialty}</td>
                    <td className="px-4 py-3 font-bold">{c.skill}</td>
                    <td className="px-4 py-3 text-status-gray">{c.requiredDocs}</td>
                    <td className="px-4 py-3 text-end whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => deleteCatalogSkill(c.id)}
                        aria-label={`حذف مهارت ${c.id}`}
                        title="حذف از کاتالوگ"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-rose-200 bg-rose-50/70 text-rose-700 hover:bg-rose-100"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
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
