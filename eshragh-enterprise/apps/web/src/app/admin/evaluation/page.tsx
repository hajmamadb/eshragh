'use client';

import React, { useState } from 'react';
import { BarChart3 } from 'lucide-react';
import { calculateWeightedScore, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function AdminEvaluationPage() {
  const { policy } = useEshragh();
  const [content, setContent] = useState(82);
  const [medium, setMedium] = useState(76);
  const [quality, setQuality] = useState(88);
  const [impact, setImpact] = useState(74);

  const result = calculateWeightedScore(
    { content, medium, quality, impact },
    {
      content: policy.contentWeight,
      medium: policy.mediumWeight,
      quality: policy.qualityWeight,
      impact: policy.impactWeight,
    }
  );

  const gradeFa: Record<string, string> = {
    A: 'سطح الف (ممتاز)',
    B: 'سطح ب (خوب)',
    C: 'سطح ج (قابل قبول)',
    D: 'سطح د (نیازمند رشد)',
  };

  return (
    <div className="space-y-4 max-w-3xl">
      <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-4">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-brand-tertiary" />
          <h2 className="text-sm font-bold text-brand-primary">
            ماشین‌حساب رسمی ارزیابی چهارشاخصه وزن‌دار
          </h2>
        </div>

        <p className="rounded-xl bg-ui-subtle p-3 text-xs text-status-gray">
          فرمول رسمی: (محتوا × {toPersianDigits(policy.contentWeight)} + مدیوم ×{' '}
          {toPersianDigits(policy.mediumWeight)} + کیفیت × {toPersianDigits(policy.qualityWeight)} +
          اثرگذاری × {toPersianDigits(policy.impactWeight)}) ÷ ۱۰۰
        </p>

        <div className="space-y-3">
          {[
            { label: 'پیام و محتوا', weight: policy.contentWeight, value: content, set: setContent },
            { label: 'اقتضائات مدیوم', weight: policy.mediumWeight, value: medium, set: setMedium },
            { label: 'کیفیت و مهارت', weight: policy.qualityWeight, value: quality, set: setQuality },
            { label: 'اثرگذاری و انتقال پیام', weight: policy.impactWeight, value: impact, set: setImpact },
          ].map((item) => (
            <div key={item.label} className="space-y-1">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-brand-primary">
                  {item.label} (وزن {toPersianDigits(item.weight)}٪)
                </span>
                <span className="font-bold tabular-nums text-brand-tertiary">
                  {toPersianDigits(item.value)} از ۱۰۰
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={item.value}
                onChange={(e) => item.set(Number(e.target.value))}
                className="w-full accent-[#37BEC1]"
              />
            </div>
          ))}
        </div>

        <div className="rounded-2xl bg-brand-gradient p-5 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-white/80">امتیاز نهایی وزن‌دار</div>
            <div className="text-3xl font-bold tabular-nums">
              {toPersianDigits(result.finalScore)}
              <span className="text-base font-medium text-white/85 ms-1.5">از ۱۰۰</span>
            </div>
          </div>
          <div className="rounded-xl bg-white/18 px-4 py-2 text-sm font-bold">
            {gradeFa[result.grade]}
          </div>
        </div>
      </section>
    </div>
  );
}
