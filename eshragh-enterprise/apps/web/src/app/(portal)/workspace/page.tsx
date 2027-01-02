'use client';

import React from 'react';
import Link from 'next/link';
import { Briefcase, CheckCircle2, FileWarning, Plus, ShieldCheck } from 'lucide-react';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function WorkspacePage() {
  const { user, cards } = useEshragh();

  const ownCards = cards.filter((c) => c.ownerId === user?.id && !c.archivedAt);
  const items = ownCards.flatMap((c) =>
    c.fields.map((f) => ({ card: c, field: f }))
  );
  const needsDoc = items.filter((i) => i.field.status === 'needs_document');
  const verified = items.filter((i) => i.field.status === 'verified_by_human');

  return (
    <div className="space-y-4">
      <section className="rounded-[16px] bg-brand-gradient p-4 text-white space-y-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            <Briefcase className="h-5 w-5 text-brand-gold-light" />
            <span>میزکار احراز و تکمیل مدارک</span>
          </div>
          <Link
            href="/activity"
            className="inline-flex h-9 items-center gap-1 rounded-[10px] bg-white/15 px-3 text-[11px] font-bold hover:bg-white/25"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>فعالیت جدید</span>
          </Link>
        </div>
        <p className="text-[11px] text-white/85">
          {toPersianDigits(needsDoc.length)} مؤلفه نیازمند مدرک · {toPersianDigits(verified.length)} مؤلفه احرازشده
        </p>
      </section>

      {needsDoc.length > 0 && (
        <section className="space-y-2.5">
          <h2 className="text-xs font-extrabold text-brand-primary flex items-center gap-1.5">
            <FileWarning className="h-4 w-4 text-amber-600" />
            <span>موارد نیازمند بارگذاری مدرک</span>
          </h2>
          {needsDoc.map(({ card, field }) => (
            <article
              key={`${card.id}:${field.fieldKey}`}
              className="rounded-[14px] border border-amber-300 bg-ui-yellow-soft/60 p-3.5 space-y-1.5"
            >
              <div className="text-xs font-extrabold text-brand-primary">
                {field.label}: {field.value}
              </div>
              <div className="text-[11px] text-status-gray">کارت: {card.title}</div>
              {field.requiredDocuments && (
                <p className="text-xs leading-6 text-amber-950">{field.requiredDocuments}</p>
              )}
              <Link
                href="/my-page"
                className="inline-flex min-h-[36px] items-center rounded-[10px] bg-brand-primary px-3 text-[11px] font-bold text-white"
              >
                مشاهده کارت و اقدام
              </Link>
            </article>
          ))}
        </section>
      )}

      <section className="space-y-2.5">
        <h2 className="text-xs font-extrabold text-brand-primary flex items-center gap-1.5">
          <ShieldCheck className="h-4 w-4 text-status-green" />
          <span>مؤلفه‌های احرازشده ({toPersianDigits(verified.length)})</span>
        </h2>
        {verified.length === 0 ? (
          <div className="rounded-[14px] border border-ui-border bg-brand-surface p-4 text-xs text-status-gray">
            هنوز مؤلفه‌ای توسط کارشناس تأیید نهایی نشده است.
          </div>
        ) : (
          verified.map(({ card, field }) => (
            <div
              key={`${card.id}:${field.fieldKey}`}
              className="flex items-center justify-between gap-2 rounded-[14px] border border-ui-border bg-brand-surface p-3"
            >
              <div>
                <div className="text-xs font-bold text-brand-primary">{field.label}: {field.value}</div>
                <div className="text-[10.5px] text-status-gray">{card.title}</div>
              </div>
              <span className="inline-flex items-center gap-1 rounded-full bg-ui-green-soft px-2.5 py-0.5 text-[10px] font-bold text-status-green">
                <CheckCircle2 className="h-3 w-3" />
                تأیید کارشناس
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}
