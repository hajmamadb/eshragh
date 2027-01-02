'use client';

import React, { useMemo, useState } from 'react';
import { Layers, Plus, Search, Trash2 } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { HubServiceItem } from '@/lib/types';

type CategoryFilter = 'همه' | HubServiceItem['category'];

const CATEGORIES: CategoryFilter[] = ['همه', 'فضاهای کاری', 'هاست و میزبانی', 'سایر خدمات'];

export default function AdminHubServicesPage() {
  const { hubServices, addHubService, deleteHubService } = useEshragh();
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('همه');
  const [q, setQ] = useState('');

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<HubServiceItem['category']>('فضاهای کاری');
  const [costBaha, setCostBaha] = useState('5');
  const [capacityLabel, setCapacityLabel] = useState('');
  const [summary, setSummary] = useState('');
  const [tagsText, setTagsText] = useState('');

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return hubServices.filter((s) => {
      if (categoryFilter !== 'همه' && s.category !== categoryFilter) return false;
      if (!query) return true;
      return `${s.title} ${s.category} ${s.summary} ${s.tags.join(' ')}`.toLowerCase().includes(query);
    });
  }, [categoryFilter, hubServices, q]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !summary.trim()) return;
    const tags = tagsText
      .split(/[،,]/)
      .map((t) => t.trim())
      .filter(Boolean);
    addHubService({
      title: title.trim(),
      category,
      costBaha: Math.max(0, Number(costBaha) || 0),
      capacityLabel: capacityLabel.trim() || undefined,
      summary: summary.trim(),
      tags: tags.length > 0 ? tags : ['خدمت اختصاصی'],
    });
    setTitle('');
    setCostBaha('5');
    setCapacityLabel('');
    setSummary('');
    setTagsText('');
  };

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-[380px_1fr]">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-ui-border bg-white p-5 space-y-3 h-fit"
      >
        <div className="flex items-center gap-2">
          <Layers className="h-5 w-5 text-brand-tertiary" />
          <h2 className="text-sm font-bold text-brand-primary">افزودن خدمت جدید به اشراق هاب</h2>
        </div>

        <div>
          <label htmlFor="srv-title" className="mb-1.5 block text-xs font-bold text-brand-primary">
            عنوان خدمت
          </label>
          <input
            id="srv-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="مثلاً استودیو پادکست تخصصی"
            className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="srv-cat" className="mb-1.5 block text-xs font-bold text-brand-primary">
              دسته‌بندی
            </label>
            <select
              id="srv-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as HubServiceItem['category'])}
              className="h-10 w-full rounded-xl border border-ui-border-strong bg-white px-2.5 text-xs font-bold"
            >
              <option value="فضاهای کاری">فضاهای کاری</option>
              <option value="هاست و میزبانی">هاست و میزبانی</option>
              <option value="سایر خدمات">سایر خدمات</option>
            </select>
          </div>
          <div>
            <label htmlFor="srv-cost" className="mb-1.5 block text-xs font-bold text-brand-primary">
              هزینه (بها)
            </label>
            <input
              id="srv-cost"
              type="number"
              min={0}
              required
              value={costBaha}
              onChange={(e) => setCostBaha(e.target.value)}
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
            />
          </div>
        </div>

        <div>
          <label htmlFor="srv-cap" className="mb-1.5 block text-xs font-bold text-brand-primary">
            ظرفیت (اختیاری)
          </label>
          <input
            id="srv-cap"
            type="text"
            value={capacityLabel}
            onChange={(e) => setCapacityLabel(e.target.value)}
            placeholder="مثلاً ظرفیت: ۱۰ نفر"
            className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
          />
        </div>

        <div>
          <label htmlFor="srv-summary" className="mb-1.5 block text-xs font-bold text-brand-primary">
            توضیح کوتاه
          </label>
          <textarea
            id="srv-summary"
            required
            rows={3}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="شرح امکانات و شرایط استفاده از خدمت..."
            className="w-full rounded-xl border border-ui-border-strong p-3 text-xs leading-6"
          />
        </div>

        <div>
          <label htmlFor="srv-tags" className="mb-1.5 block text-xs font-bold text-brand-primary">
            برچسب‌ها (جداشده با ویرگول)
          </label>
          <input
            id="srv-tags"
            type="text"
            value={tagsText}
            onChange={(e) => setTagsText(e.target.value)}
            placeholder="ضبط صوتی، اتاق جلسات"
            className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
          />
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-brand-gradient text-xs font-bold text-white"
        >
          <Plus className="h-4 w-4" />
          <span>ثبت و نمایش در صفحه خدمات</span>
        </button>
      </form>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ui-border bg-white p-3.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="جستجو در خدمات..."
              className="h-10 w-full rounded-xl border border-ui-border bg-ui-subtle/40 ps-10 pe-3 text-xs"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[34px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
                  categoryFilter === cat
                    ? 'border-brand-primary bg-brand-primary text-white'
                    : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="rounded-2xl border border-ui-border bg-white p-8 text-center text-xs text-status-gray">
            خدمتی مطابق فیلتر انتخاب‌شده یافت نشد.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {filtered.map((s) => (
              <article key={s.id} className="rounded-2xl border border-ui-border bg-white p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[10.5px] font-bold text-brand-tertiary">{s.category}</div>
                    <h3 className="text-sm font-bold text-brand-primary">{s.title}</h3>
                  </div>
                  <span className="rounded-full bg-ui-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-brand-primary tabular-nums whitespace-nowrap">
                    {toPersianDigits(s.costBaha)} بها
                  </span>
                </div>

                <p className="text-xs leading-6 text-brand-text">{s.summary}</p>

                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ui-border pt-2.5">
                  <div className="flex flex-wrap gap-1">
                    {s.capacityLabel && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                        {s.capacityLabel}
                      </span>
                    )}
                    {s.tags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded-full bg-ui-subtle px-2 py-0.5 text-[10px] font-medium text-status-gray"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteHubService(s.id)}
                    aria-label={`حذف خدمت ${s.title}`}
                    className="inline-flex min-h-[32px] items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 text-[11px] font-bold text-rose-700 hover:bg-rose-100"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>حذف</span>
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
