import React, { useEffect, useState } from 'react';
import { Award, Save, Sliders } from 'lucide-react';
import {
  fetchPeerReviewSystemConfig,
  savePeerReviewSystemConfig,
} from '../../services/evaluation-policy.service';
import type { PeerReviewSystemConfig } from '../../types/evaluation-policy';

interface PeerReviewConfigAdminPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const PeerReviewConfigAdminPanel: React.FC<PeerReviewConfigAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [config, setConfig] = useState<PeerReviewSystemConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchPeerReviewSystemConfig()
      .then((c) => setConfig(c))
      .catch((err) =>
        onNotify('error', 'خطا در خواندن تنظیمات ضرایب', err instanceof Error ? err.message : '')
      )
      .finally(() => setLoading(false));
  }, [onNotify]);

  const handleSave = async () => {
    if (!config) return;
    setSaving(true);
    try {
      const saved = await savePeerReviewSystemConfig(config, reviewerName || 'سوپرادمین');
      setConfig(saved);
      onNotify('success', 'تنظیمات ضرایب ارزیابان، امتیازدهی و نشان تخصصی ذخیره شد');
    } catch (err) {
      onNotify('error', 'خطا در ذخیره تنظیمات', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !config) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        در حال بارگذاری تنظیمات ضرایب ارزیابان و امتیازدهی...
      </div>
    );
  }

  return (
    <div className="space-y-4" dir="rtl">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Sliders className="h-4 w-4 text-indigo-600" />
              تنظیمات ضرایب ارزیابان، اقتصاد امتیازدهی و نشان تخصصی نقش‌ها
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              ضرایب نمره‌دهی ارزیابان (الف، ب، ج و عمومی)، امتیازهای مثبت/منفی صاحب کارت، سقف امتیاز روزانه نظردهی و حد نصاب اعطای نشان تخصصی را از اینجا تنظیم کنید.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'در حال ذخیره...' : 'ذخیره تنظیمات ضرایب'}
          </button>
        </div>

        {/* Evaluator Weights */}
        <div className="space-y-2">
          <div className="text-xs font-bold text-slate-800">ضرایب نمره در محاسبه معدل کارت:</div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-emerald-700 font-bold">ضریب ارزیاب سطح الف</span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={config.weights.A}
                onChange={(e) =>
                  setConfig({ ...config, weights: { ...config.weights, A: Number(e.target.value) } })
                }
                className="w-full rounded-xl border border-emerald-200 bg-emerald-50/40 px-3 py-2 font-black text-emerald-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-sky-700 font-bold">ضریب ارزیاب سطح ب</span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={config.weights.B}
                onChange={(e) =>
                  setConfig({ ...config, weights: { ...config.weights, B: Number(e.target.value) } })
                }
                className="w-full rounded-xl border border-sky-200 bg-sky-50/40 px-3 py-2 font-black text-sky-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-amber-700 font-bold">ضریب ارزیاب سطح ج</span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={config.weights.C}
                onChange={(e) =>
                  setConfig({ ...config, weights: { ...config.weights, C: Number(e.target.value) } })
                }
                className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 font-black text-amber-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-700 font-bold">ضریب کاربران عمومی</span>
              <input
                type="number"
                step={0.5}
                min={0.5}
                value={config.weights.public}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    weights: { ...config.weights, public: Number(e.target.value) },
                  })
                }
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 font-black text-slate-800"
              />
            </label>
          </div>
        </div>

        {/* Points Economy */}
        <div className="space-y-2 pt-2 border-t border-slate-100">
          <div className="text-xs font-bold text-slate-800">اقتصاد امتیازدهی و سقف روزانه:</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-600">آستانه بازخورد مثبت (امتیاز از ۱۰۰)</span>
              <input
                type="number"
                min={1}
                max={100}
                value={config.positiveScoreThreshold}
                onChange={(e) =>
                  setConfig({ ...config, positiveScoreThreshold: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="text-emerald-700">امتیاز پایه صاحب کارت برای بازخورد مثبت (× ضریب)</span>
              <input
                type="number"
                min={0}
                value={config.ownerPositiveBasePoints}
                onChange={(e) =>
                  setConfig({ ...config, ownerPositiveBasePoints: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-emerald-200 px-3 py-2 font-bold text-emerald-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-rose-700">کسر امتیاز پایه صاحب کارت برای بازخورد منفی (× ضریب)</span>
              <input
                type="number"
                min={0}
                value={config.ownerNegativePenaltyBasePoints}
                onChange={(e) =>
                  setConfig({ ...config, ownerNegativePenaltyBasePoints: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-rose-200 px-3 py-2 font-bold text-rose-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-indigo-700">پاداش امتیاز ارزیاب برای هر نقد و نمره‌دهی</span>
              <input
                type="number"
                min={0}
                value={config.evaluatorReviewRewardPoints}
                onChange={(e) =>
                  setConfig({ ...config, evaluatorReviewRewardPoints: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-indigo-200 px-3 py-2 font-bold text-indigo-800"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-700">امتیاز هر نظر/دیدگاه کاربر عمومی</span>
              <input
                type="number"
                min={0}
                value={config.publicCommentRewardPoints}
                onChange={(e) =>
                  setConfig({ ...config, publicCommentRewardPoints: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2 font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="text-amber-700 font-bold">سقف روزانه امتیاز نظردهی کاربر عمومی</span>
              <input
                type="number"
                min={0}
                value={config.publicCommentDailyCap}
                onChange={(e) =>
                  setConfig({ ...config, publicCommentDailyCap: Number(e.target.value) })
                }
                className="w-full rounded-xl border border-amber-200 bg-amber-50/40 px-3 py-2 font-black text-amber-800"
              />
            </label>
          </div>
        </div>

        {/* Specialist Role Badge Threshold & Tags */}
        <div className="space-y-2 pt-2 border-t border-slate-100 text-xs">
          <div className="font-bold text-slate-800 flex items-center gap-1.5">
            <Award className="h-4 w-4 text-amber-600" />
            تنظیمات تگ نقش تخصصی و اعطای نشان تخصصی
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
            <label className="space-y-1">
              <span className="text-slate-600">حداقل تعداد کارت‌های مختلف تگ‌شده برای اخذ نشان</span>
              <input
                type="number"
                min={1}
                max={50}
                value={config.specialistBadgeThresholdCards}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    specialistBadgeThresholdCards: Math.max(1, Number(e.target.value)),
                  })
                }
                className="w-full rounded-xl border border-amber-300 bg-amber-50/40 px-3 py-2 font-black text-amber-900"
              />
            </label>
            <label className="space-y-1 lg:col-span-2">
              <span className="text-slate-600">فهرست تگ‌های نقش تخصصی مجاز (با ویرگول جدا کنید)</span>
              <input
                type="text"
                value={config.specialistRoleTagOptions.join('، ')}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    specialistRoleTagOptions: e.target.value
                      .split(/[،,]/)
                      .map((s) => s.trim())
                      .filter(Boolean),
                  })
                }
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            </label>
          </div>
        </div>
      </div>
    </div>
  );
};
