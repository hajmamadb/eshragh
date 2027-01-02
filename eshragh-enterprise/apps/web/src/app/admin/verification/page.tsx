'use client';

import React, { useMemo, useState } from 'react';
import { CheckCircle2, FileWarning, Search, ShieldCheck, XCircle } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type StatusFilter = 'all' | 'pending' | 'needs_document' | 'verified' | 'rejected';
type CategoryFilter = 'all' | 'role_skill' | 'ownership' | 'basic';

function matchesCategory(fieldKey: string, category: CategoryFilter): boolean {
  if (category === 'all') return true;
  if (category === 'role_skill') return fieldKey === 'roles' || fieldKey === 'skills';
  if (category === 'ownership') return fieldKey.includes('environment') || fieldKey.includes('ownership');
  return fieldKey !== 'roles' && fieldKey !== 'skills' && !fieldKey.includes('environment') && !fieldKey.includes('ownership');
}

export default function AdminVerificationPage() {
  const { cards, reviewField } = useEshragh();
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');

  const filteredCards = useMemo(() => {
    const query = q.trim().toLowerCase();
    return cards
      .map((card) => {
        const fields = card.fields.filter((f) => {
          if (statusFilter === 'pending') {
            if (f.status === 'verified_by_human' || f.status === 'rejected_by_human' || f.status === 'needs_document') {
              return false;
            }
          } else if (statusFilter === 'needs_document' && f.status !== 'needs_document') {
            return false;
          } else if (statusFilter === 'verified' && f.status !== 'verified_by_human') {
            return false;
          } else if (statusFilter === 'rejected' && f.status !== 'rejected_by_human') {
            return false;
          }

          if (!matchesCategory(f.fieldKey, categoryFilter)) return false;

          if (query) {
            const hay = `${card.title} ${card.ownerFullName} ${card.dossierCaseId} ${f.label} ${f.value}`.toLowerCase();
            if (!hay.includes(query)) return false;
          }
          return true;
        });

        return { ...card, fields };
      })
      .filter((c) => c.fields.length > 0);
  }, [cards, categoryFilter, q, statusFilter]);

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 shrink-0 text-amber-700" />
        <span>
          هوش مصنوعی تنها پیش‌بررسی انجام می‌دهد. تصمیم‌های این صفحه با هویت کارشناس نشست ثبت شده
          و بلافاصله روی کارت کاربر و مرکز اطلاعیه‌ها منعکس می‌شوند.
        </span>
      </div>

      {/* Filters & Search Toolbar */}
      <div className="rounded-2xl border border-ui-border bg-white p-3.5 space-y-3">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute top-1/2 start-3 h-4 w-4 -translate-y-1/2 text-status-gray" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="جستجو در عنوان کارت، مالک، پرونده یا فیلد..."
            className="h-10 w-full rounded-xl border border-ui-border bg-ui-subtle/40 ps-10 pe-3 text-xs"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-status-gray">وضعیت:</span>
          {(
            [
              { k: 'all', l: 'همه' },
              { k: 'pending', l: 'در انتظار تصمیم' },
              { k: 'needs_document', l: 'نیازمند مدرک' },
              { k: 'verified', l: 'تأییدشده' },
              { k: 'rejected', l: 'ردشده' },
            ] as Array<{ k: StatusFilter; l: string }>
          ).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setStatusFilter(item.k)}
              className={`min-h-[34px] rounded-full border px-3 text-[11px] font-bold transition-colors ${
                statusFilter === item.k
                  ? 'border-brand-primary bg-brand-primary text-white'
                  : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
              }`}
            >
              {item.l}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold text-status-gray">زیرصف احراز:</span>
          {(
            [
              { k: 'all', l: 'همه مؤلفه‌ها' },
              { k: 'role_skill', l: 'نقش و مهارت' },
              { k: 'ownership', l: 'مالکیت محیط' },
              { k: 'basic', l: 'اطلاعات پایه' },
            ] as Array<{ k: CategoryFilter; l: string }>
          ).map((item) => (
            <button
              key={item.k}
              type="button"
              onClick={() => setCategoryFilter(item.k)}
              className={`min-h-[32px] rounded-lg border px-2.5 text-[11px] font-bold transition-colors ${
                categoryFilter === item.k
                  ? 'border-brand-tertiary bg-ui-tertiary-soft text-brand-primary'
                  : 'border-ui-border bg-white text-status-gray hover:text-brand-primary'
              }`}
            >
              {item.l}
            </button>
          ))}
        </div>
      </div>

      {filteredCards.length === 0 ? (
        <div className="rounded-2xl border border-ui-border bg-white p-8 text-center text-xs text-status-gray">
          هیچ فیلد یا پرونده‌ای مطابق فیلترهای انتخاب‌شده یافت نشد.
        </div>
      ) : (
        filteredCards.map((card) => (
          <section
            key={card.id}
            className="rounded-2xl border border-ui-border bg-white p-4 md:p-5 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-ui-border pb-3">
              <div>
                <h2 className="text-sm font-bold text-brand-primary">{card.title}</h2>
                <p className="text-xs text-status-gray">
                  مالک: {card.ownerFullName} · پرونده: {card.dossierCaseId} · نقش پیشنهادی: {card.roleHint}
                </p>
              </div>
              {card.archivedAt && (
                <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[10.5px] font-bold text-amber-900">
                  آرشیو شده توسط کاربر
                </span>
              )}
            </div>

            <div className="space-y-2.5">
              {card.fields.map((f) => {
                const key = `${card.id}:${f.fieldKey}`;
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-ui-border bg-ui-subtle/60 p-3 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="text-xs">
                        <span className="font-bold text-brand-primary">{f.label}:</span>{' '}
                        <span>{f.value}</span>
                        <span className="ms-2 text-[10.5px] text-status-gray tabular-nums">
                          (اطمینان AI: {toPersianDigits(f.confidencePercent)}٪)
                        </span>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap ${
                          f.status === 'verified_by_human'
                            ? 'bg-emerald-100 text-status-green'
                            : f.status === 'rejected_by_human'
                              ? 'bg-rose-100 text-rose-700'
                              : f.status === 'needs_document'
                                ? 'bg-amber-100 text-amber-900'
                                : 'bg-sky-100 text-sky-800'
                        }`}
                      >
                        {f.status === 'verified_by_human'
                          ? 'تأیید نهایی کارشناس'
                          : f.status === 'rejected_by_human'
                            ? 'ردشده'
                            : f.status === 'needs_document'
                              ? 'نیازمند مدرک'
                              : 'در انتظار تصمیم انسانی'}
                      </span>
                    </div>

                    {f.requiredDocuments && (
                      <div className="text-[11px] text-amber-800">
                        مدرک مورد نیاز: {f.requiredDocuments}
                      </div>
                    )}

                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <input
                        type="text"
                        value={notes[key] || ''}
                        onChange={(e) => setNotes((p) => ({ ...p, [key]: e.target.value }))}
                        placeholder="یادداشت کارشناس (در رد یا درخواست مدرک نمایش داده می‌شود)..."
                        className="h-9 flex-1 rounded-lg border border-ui-border-strong bg-white px-3 text-xs"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            reviewField(
                              card.id,
                              f.fieldKey,
                              'verified_by_human',
                              notes[key] || 'شواهد بررسی و مورد تأیید نهایی کارشناس قرار گرفت.'
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-status-green px-3 text-[11px] font-bold text-white"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          <span>تأیید</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewField(
                              card.id,
                              f.fieldKey,
                              'needs_document',
                              notes[key] || 'لطفاً مدرک تکمیلی و مستقل بارگذاری نمایید.'
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-amber-500 px-3 text-[11px] font-bold text-white"
                        >
                          <FileWarning className="h-3.5 w-3.5" />
                          <span>نیاز به مدرک</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            reviewField(
                              card.id,
                              f.fieldKey,
                              'rejected_by_human',
                              notes[key] || 'مستندات ارائه شده برای این مؤلفه کافی نبود.'
                            )
                          }
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-rose-600 px-3 text-[11px] font-bold text-white"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          <span>رد</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
