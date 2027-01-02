'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  KeyRound,
  Megaphone,
  MessageSquareText,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';
import type { ManagedUser, PolicySettings } from '@/lib/types';

export type CoreSettingsTab =
  | 'ui_content'
  | 'entity_roles'
  | 'smart_dossier'
  | 'ai_models'
  | 'tsms'
  | 'bale'
  | 'gamification'
  | 'amin_rules'
  | 'skill_tiers'
  | 'dist_rubric'
  | 'dist_bonuses'
  | 'expiry_notifications'
  | 'peer_review_weights';

const TABS: Array<[CoreSettingsTab, string]> = [
  ['ui_content', 'متون و ظاهر'],
  ['entity_roles', 'دسترسی‌ها و نقش‌ها'],
  ['smart_dossier', 'پرونده هوشمند'],
  ['ai_models', 'مدل‌های AI'],
  ['tsms', 'پیامک TSMS'],
  ['bale', 'ربات بله'],
  ['gamification', 'گیمیفیکیشن'],
  ['amin_rules', 'قوانین امین ۱۴۰۵'],
  ['skill_tiers', 'رده‌های زمانی مهارت'],
  ['dist_rubric', 'وزن‌های توزیع‌گری'],
  ['dist_bonuses', 'ضرایب و پله‌های آمار'],
  ['expiry_notifications', 'یادآوری انقضا'],
  ['peer_review_weights', 'ضرایب ارزیابان'],
];

const ROLE_LABELS: Record<ManagedUser['accessRole'], string> = {
  user: 'کنشگر عادی (user)',
  expert: 'کارشناس (expert)',
  reviewer: 'ارزیاب (reviewer)',
  admin: 'مدیر (admin)',
  developer: 'توسعه‌دهنده (developer)',
};

export function CoreSettingsWorkspace({
  initialTab = 'ui_content',
}: {
  initialTab?: CoreSettingsTab;
}) {
  const { policy, users, updatePolicy, updateManagedUser, notify } = useEshragh();
  const [innerTab, setInnerTab] = useState<CoreSettingsTab>(initialTab);
  const [draft, setDraft] = useState<PolicySettings>(policy);
  const [aiModelsList, setAiModelsList] = useState<Array<{ id: string; provider: string; modelName: string; displayName: string; enabled: boolean; isDefault: boolean; secretConfigured: boolean }>>([]);
  const [policyVersions, setPolicyVersions] = useState<Array<{ version: number; changedBy: string; reason: string; isActive: boolean; createdAtUtc: string }>>([]);
  const [deliveryLogs, setDeliveryLogs] = useState<Array<{ id: string; provider: string; operation: string; success: boolean; summary: string }>>([]);
  const [newModelName, setNewModelName] = useState('');
  const [integrationStatus, setIntegrationStatus] = useState<{
    tsmsConfigured: boolean;
    smsOutboundEnabled: boolean;
    baleConfigured: boolean;
    baleOutboundEnabled: boolean;
    baleBotUsername: string;
  } | null>(null);
  const [aiStatus, setAiStatus] = useState<{
    aiConfigured: boolean;
    aiEnabled: boolean;
    model: string;
    piiMaskingEnabled: boolean;
    humanOnlyFinalApproval: boolean;
    maxUnverifiedConfidence: number;
  } | null>(null);

  // Local distributor rubric draft (sum = 100%)
  const [distWeights, setDistWeights] = useState({
    reach: 30,
    regularity: 25,
    engagement: 25,
    quality: 20,
  });

  useEffect(() => {
    setInnerTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    setDraft(policy);
  }, [policy]);

  useEffect(() => {
    if (getApiMode() !== 'gateway') return;
    let cancelled = false;
    void Promise.all([
      eshraghApi.identity.getIntegrationsStatus(),
      eshraghApi.dossiers.getAiStatus(),
      eshraghApi.aiModels.list(),
      eshraghApi.dossierAdmin.getPolicyVersions(),
      eshraghApi.integrations.deliveryLogs(),
    ]).then(([iRes, aRes, mRes, vRes, lRes]) => {
      if (cancelled) return;
      if (iRes.ok) setIntegrationStatus(iRes.data);
      if (aRes.ok) setAiStatus(aRes.data);
      if (mRes.ok) setAiModelsList(mRes.data.items);
      if (vRes.ok) setPolicyVersions(vRes.data.items);
      if (lRes.ok) setDeliveryLogs(lRes.data.items);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const weightSum =
    Number(draft.contentWeight || 0) +
    Number(draft.mediumWeight || 0) +
    Number(draft.qualityWeight || 0) +
    Number(draft.impactWeight || 0);
  const distSum =
    distWeights.reach + distWeights.regularity + distWeights.engagement + distWeights.quality;
  const isWeightValid = weightSum === 100;
  const isOtpValid = draft.otpDigits >= 4 && draft.otpDigits <= 6;
  const isTtlValid = draft.baleMagicLinkTtlSeconds >= 30 && draft.baleMagicLinkTtlSeconds <= 300;
  const isDirty = JSON.stringify(draft) !== JSON.stringify(policy);

  const handleSavePolicy = () => {
    if (!isWeightValid || !isOtpValid || !isTtlValid) return;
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
    <div className="space-y-4" dir="rtl">
      {/* Exact 13 Legacy Inner Tabs */}
      <div
        role="tablist"
        aria-label="بخش‌های تنظیمات سامانه"
        className="flex flex-wrap gap-1.5 rounded-[14px] border border-ui-border bg-brand-surface p-2"
      >
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={innerTab === key}
            onClick={() => setInnerTab(key)}
            className={`min-h-[36px] rounded-[10px] px-3 py-1.5 text-xs font-bold transition-colors ${
              innerTab === key
                ? 'bg-brand-primary text-brand-surface shadow-xs'
                : 'bg-ui-subtle/70 text-brand-text hover:bg-ui-primary-soft hover:text-brand-primary'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Policy Save Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-ui-border bg-white px-4 py-3">
        <div className="flex items-center gap-2 text-xs text-brand-primary font-bold">
          <ShieldCheck className="h-4.5 w-4.5 text-status-green" />
          <span>تأیید نهایی انسانی در سطح هسته قفل است</span>
          {isDirty && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] text-amber-900">
              تغییرات ذخیره‌نشده
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setDraft(policy)}
            disabled={!isDirty}
            className="inline-flex h-9 items-center gap-1 rounded-xl border border-ui-border-strong px-3 text-xs font-bold text-brand-primary disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>انصراف</span>
          </button>
          <button
            type="button"
            onClick={handleSavePolicy}
            disabled={!isDirty || !isWeightValid || !isOtpValid || !isTtlValid}
            className="inline-flex h-9 items-center gap-1 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white disabled:opacity-40"
          >
            <Save className="h-3.5 w-3.5" />
            <span>ذخیره تنظیمات</span>
          </button>
        </div>
      </div>

      {/* Tab Body */}
      <section className="rounded-2xl border border-ui-border bg-white p-5 space-y-4">
        {innerTab === 'ui_content' && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">متون رابط کاربری و برند سامانه</h2>
            <p className="text-status-gray leading-6">
              تمامی فونت‌ها (Vazirmatn محلی)، پالت رنگی رسمی اشراق و ساختار ناوبری پنل مدیریت با سامانه اصلی هم‌تراز شده‌اند.
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="font-bold text-brand-primary">عنوان سامانه</div>
                <div className="mt-1 text-status-gray">سامانه اشراق — شبکه کنشگری دینی در رسانه‌های نوین</div>
              </div>
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="font-bold text-brand-primary">جهت و تقویم</div>
                <div className="mt-1 text-status-gray">راست‌به‌چپ (RTL) · ارقام فارسی · تاریخ هجری شمسی</div>
              </div>
            </div>
          </div>
        )}

        {innerTab === 'entity_roles' && (
          <div className="space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="h-4.5 w-4.5 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">مدیریت دسترسی‌ها و نقش‌های سیستمی</h2>
            </div>
            <div className="overflow-x-auto rounded-xl border border-ui-border">
              <table className="w-full text-xs">
                <thead className="bg-ui-subtle/70 text-brand-primary">
                  <tr>
                    <th className="p-2.5 text-start font-bold">کاربر</th>
                    <th className="p-2.5 text-start font-bold">شماره همراه</th>
                    <th className="p-2.5 text-start font-bold">نقش دسترسی</th>
                    <th className="p-2.5 text-center font-bold">احراز هویت</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-ui-border">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-2.5 font-bold text-brand-primary">{u.fullName}</td>
                      <td className="p-2.5 tabular-nums text-status-gray">{u.phone}</td>
                      <td className="p-2.5">
                        <select
                          aria-label={`نقش ${u.fullName}`}
                          value={u.accessRole}
                          onChange={(e) =>
                            updateManagedUser(u.id, {
                              accessRole: e.target.value as ManagedUser['accessRole'],
                            })
                          }
                          className="h-8 rounded-lg border border-ui-border-strong bg-white px-2 text-xs"
                        >
                          {(Object.keys(ROLE_LABELS) as Array<ManagedUser['accessRole']>).map((r) => (
                            <option key={r} value={r}>
                              {ROLE_LABELS[r]}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            updateManagedUser(u.id, { identityVerified: !u.identityVerified })
                          }
                          className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-bold ${
                            u.identityVerified
                              ? 'bg-emerald-50 text-emerald-700'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {u.identityVerified ? 'تأییدشده' : 'در انتظار'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {innerTab === 'smart_dossier' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sliders className="h-4.5 w-4.5 text-brand-tertiary" />
                <h2 className="text-sm font-bold text-brand-primary">پیکربندی پرونده هوشمند و وزن شاخص‌های چهارگانه</h2>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  isWeightValid
                    ? 'border border-emerald-200 bg-emerald-50 text-status-green'
                    : 'border border-rose-200 bg-rose-50 text-rose-700'
                }`}
              >
                {isWeightValid ? <CheckCircle2 className="h-3.5 w-3.5" /> : <AlertCircle className="h-3.5 w-3.5" />}
                <span>مجموع وزن‌ها: {toPersianDigits(weightSum)}٪</span>
              </span>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { k: 'contentWeight' as const, l: 'وزن پیام و محتوا (٪)' },
                { k: 'mediumWeight' as const, l: 'وزن اقتضائات مدیوم (٪)' },
                { k: 'qualityWeight' as const, l: 'وزن کیفیت و مهارت (٪)' },
                { k: 'impactWeight' as const, l: 'وزن اثرگذاری (٪)' },
              ].map((w) => (
                <div key={w.k}>
                  <label htmlFor={`sd-${w.k}`} className="mb-1.5 block text-[11px] font-bold text-brand-primary">
                    {w.l}
                  </label>
                  <input
                    id={`sd-${w.k}`}
                    type="number"
                    min={0}
                    max={100}
                    value={draft[w.k]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [w.k]: Number(e.target.value) }))}
                    className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>

            <ul className="list-disc ps-5 text-xs text-status-gray space-y-1">
              <li>سقف اطمینان هوش مصنوعی بدون شواهد مستقل انسانی: حداکثر ۸۸٪</li>
              <li>محدودیت انتخاب نقش و مهارت منحصراً به کاتالوگ رسمی ۳۰۱ مهارت</li>
              <li>هر ۲۸ مؤلفه کارت فعالیت به‌صورت مستقل در صف کارشناس انسانی قرار می‌گیرند.</li>
            </ul>

            {policyVersions.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-ui-border">
                <div className="text-xs font-bold text-brand-primary">تاریخچه نسخه‌های سیاست پرونده هوشمند</div>
                <div className="space-y-1.5">
                  {policyVersions.map((v) => (
                    <div key={v.version} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ui-border px-3 py-2 text-xs">
                      <span>نسخه {toPersianDigits(v.version)} — {v.reason} {v.isActive ? '(فعال)' : ''}</span>
                      {!v.isActive && (
                        <button
                          type="button"
                          onClick={async () => {
                            const res = await eshraghApi.dossierAdmin.rollbackPolicy(v.version);
                            if (!res.ok) notify('error', 'بازگردانی انجام نشد', res.messageFa);
                            else notify('success', `سیاست به نسخه ${v.version} بازگردانی شد`);
                          }}
                          className="rounded-lg border border-ui-border-strong bg-white px-2.5 py-1 text-[11px] font-bold text-brand-primary"
                        >
                          بازگردانی
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {innerTab === 'ai_models' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center gap-2">
              <Bot className="h-5 w-5 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">مدل‌های هوش مصنوعی (SmartDossier AI)</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="text-status-gray">وضعیت پیکربندی</div>
                <div className="mt-1 font-bold text-brand-primary">
                  {aiStatus ? (aiStatus.aiConfigured ? 'متصل' : 'غیرفعال / Fallback') : 'نیازمند ورود مدیر'}
                </div>
              </div>
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="text-status-gray">مدل فعال</div>
                <div className="mt-1 font-bold text-brand-primary" dir="ltr">{aiStatus?.model || 'qwen38'}</div>
              </div>
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="text-status-gray">پوشاندن اطلاعات خصوصی (PII)</div>
                <div className="mt-1 font-bold text-emerald-700">فعال (موبایل · کد ملی · ایمیل)</div>
              </div>
            </div>
            <p className="text-[11px] text-status-gray">
              کلیدهای API و پرامپت‌های داخلی هرگز در پاسخ‌های عمومی یا پنل مرورگر نمایش داده نمی‌شوند.
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <input
                value={newModelName}
                onChange={(e) => setNewModelName(e.target.value)}
                placeholder="نام مدل جدید (مثلاً gpt-4o-mini)"
                dir="ltr"
                className="h-9 flex-1 min-w-[200px] rounded-xl border border-ui-border-strong px-3 text-xs"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!newModelName.trim()) return;
                  const res = await eshraghApi.aiModels.create({ provider: 'openai', modelName: newModelName.trim() });
                  if (!res.ok) { notify('error', 'ثبت مدل انجام نشد', res.messageFa); return; }
                  setNewModelName('');
                  const listRes = await eshraghApi.aiModels.list();
                  if (listRes.ok) setAiModelsList(listRes.data.items);
                  notify('success', 'مدل هوش مصنوعی ثبت شد');
                }}
                className="h-9 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
              >
                افزودن مدل
              </button>
            </div>
            {aiModelsList.length > 0 && (
              <div className="space-y-1.5 pt-2">
                {aiModelsList.map((m) => (
                  <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ui-border px-3 py-2">
                    <div>
                      <span className="font-bold text-brand-primary">{m.displayName || m.modelName}</span>
                      <span className="ms-2 text-[10px] text-status-gray">{m.secretConfigured ? 'کلید محیطی موجود' : 'نیاز به کلید محیطی'}</span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await eshraghApi.aiModels.toggle(m.id);
                          if (!res.ok) { notify('error', 'تغییر وضعیت انجام نشد', res.messageFa); return; }
                          const lr = await eshraghApi.aiModels.list();
                          if (lr.ok) setAiModelsList(lr.data.items);
                        }}
                        className="rounded-lg border border-ui-border-strong px-2.5 py-1 text-[10px] font-bold"
                      >
                        {m.enabled ? 'غیرفعال کردن' : 'فعال کردن'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          const res = await eshraghApi.aiModels.test(m.id);
                          if (!res.ok) notify('error', 'تست انجام نشد', res.messageFa);
                          else notify(res.data.ok ? 'success' : 'info', res.data.summary);
                        }}
                        className="rounded-lg bg-ui-primary-soft px-2.5 py-1 text-[10px] font-bold text-brand-primary"
                      >
                        تست اتصال
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {innerTab === 'tsms' && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-5 w-5 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">تنظیمات پیامک TSMS و کد ورود OTP</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5">
                <div className="text-status-gray">وضعیت اتصال درگاه پیامک</div>
                <div className="mt-1 font-bold text-brand-primary">
                  {integrationStatus
                    ? integrationStatus.tsmsConfigured
                      ? 'پیکربندی‌شده'
                      : 'شبیه‌سازی (Simulated)'
                    : 'نیازمند ورود مدیر'}
                </div>
              </div>
              <div>
                <label htmlFor="otp-digits" className="mb-1.5 block font-bold text-brand-primary">
                  طول کد تأیید OTP (۴ تا ۶ رقم)
                </label>
                <input
                  id="otp-digits"
                  type="number"
                  min={4}
                  max={6}
                  value={draft.otpDigits}
                  onChange={(e) => setDraft((prev) => ({ ...prev, otpDigits: Number(e.target.value) }))}
                  className="h-10 w-full rounded-xl border border-ui-border-strong px-3 font-bold tabular-nums"
                />
              </div>
            </div>
            <div className="rounded-xl bg-ui-subtle p-3 text-[11px] text-brand-text" dir="ltr">
              @masalname.ir #{'•'.repeat(Math.max(4, draft.otpDigits))}
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await eshraghApi.integrations.testTsms();
                if (!res.ok) notify('error', 'بررسی TSMS انجام نشد', res.messageFa);
                else notify(res.data.secretConfigured ? 'success' : 'info', res.data.secretConfigured ? 'کلید محیطی TSMS فعال است.' : 'کلید محیطی TSMS در سرور تنظیم نشده است.');
              }}
              className="h-9 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
            >
              تست وضعیت کلید محیطی TSMS
            </button>
          </div>
        )}

        {innerTab === 'bale' && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-brand-tertiary" />
              <h2 className="text-sm font-bold text-brand-primary">تنظیمات ربات بله و ورود دومرحله‌ای</h2>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-2.5 rounded-xl border border-ui-border p-3.5 font-bold text-brand-primary">
                <input
                  type="checkbox"
                  checked={draft.baleTwoStepEnabled}
                  onChange={(e) =>
                    setDraft((prev) => ({ ...prev, baleTwoStepEnabled: e.target.checked }))
                  }
                  className="h-4 w-4 accent-[#242760]"
                />
                <span>ورود دومرحله‌ای با دکمه شیشه‌ای امن بله</span>
              </label>
              <div>
                <label htmlFor="bale-ttl" className="mb-1.5 block font-bold text-brand-primary">
                  اعتبار لینک یک‌بارمصرف (۳۰ تا ۳۰۰ ثانیه)
                </label>
                <input
                  id="bale-ttl"
                  type="number"
                  min={30}
                  max={300}
                  value={draft.baleMagicLinkTtlSeconds}
                  onChange={(e) =>
                    setDraft((prev) => ({
                      ...prev,
                      baleMagicLinkTtlSeconds: Number(e.target.value),
                    }))
                  }
                  className="h-10 w-full rounded-xl border border-ui-border-strong px-3 font-bold tabular-nums"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                const res = await eshraghApi.integrations.testBale();
                if (!res.ok) notify('error', 'بررسی ربات بله انجام نشد', res.messageFa);
                else notify(res.data.secretConfigured ? 'success' : 'info', res.data.secretConfigured ? 'توکن محیطی بله موجود است.' : 'توکن ربات بله تنظیم نشده است.');
              }}
              className="h-9 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
            >
              تست وضعیت توکن محیطی بله
            </button>
            {deliveryLogs.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-ui-border">
                <div className="font-bold text-brand-primary">آخرین گزارش‌های سرویس‌های بیرونی</div>
                {deliveryLogs.slice(0, 5).map((l) => (
                  <div key={l.id} className="text-[11px] text-status-gray">
                    [{l.provider}] {l.operation}: {l.summary}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {innerTab === 'gamification' && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-brand-primary">قوانین امتیازدهی شروع کار و مسیرهای رشد</h2>
              <Link
                href="/admin/gamification"
                className="rounded-lg bg-ui-primary-soft px-3 py-1.5 font-bold text-brand-primary"
              >
                بازکردن دفتر کامل امتیازات ←
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              {[
                { k: 'registrationPoints' as const, l: 'امتیاز ثبت‌نام' },
                { k: 'profileCompletedPoints' as const, l: 'امتیاز تکمیل پروفایل' },
                { k: 'firstActivityPoints' as const, l: 'امتیاز اولین فعالیت' },
              ].map((item) => (
                <div key={item.k}>
                  <label htmlFor={`gm-${item.k}`} className="mb-1.5 block font-bold text-brand-primary">
                    {item.l}
                  </label>
                  <input
                    id={`gm-${item.k}`}
                    type="number"
                    min={0}
                    value={draft[item.k]}
                    onChange={(e) => setDraft((prev) => ({ ...prev, [item.k]: Number(e.target.value) }))}
                    className="h-10 w-full rounded-xl border border-ui-border-strong px-3 font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {innerTab === 'amin_rules' && (
          <div className="space-y-2 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">قوانین امین ۱۴۰۵</h2>
            <p className="text-status-gray leading-6">
              سابقه فعالیت در گزارش امین ۱۴۰۵ منحصراً از داده‌های تأییدشده توسط کارشناس انسانی محاسبه می‌شود.
              تاریخ شروع یا سابقه خوداظهاری هرگز بدون تأیید انسانی در محاسبه امتیاز نهایی منظور نمی‌گردد.
            </p>
            <Link href="/admin/evaluation" className="inline-block font-bold text-brand-tertiary hover:underline">
              رفتن به ماشین‌حساب امین ۱۴۰۵ در میز ارزیابی ←
            </Link>
          </div>
        )}

        {innerTab === 'skill_tiers' && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">رده‌های زمانی و دوره اعتبار مهارت‌ها</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { tier: 'رده ۱ (پویا و سریع)', days: '۹۰ روز', desc: 'مدیریت شبکه اجتماعی، خبررسانی روزانه' },
                { tier: 'رده ۲ (استاندارد)', days: '۱۸۰ روز', desc: 'تولید محتوا، مداحی، موشن‌گرافیک، پادکست' },
                { tier: 'رده ۳ (ماندگار)', days: '۳۶۵ روز', desc: 'پژوهش تخصصی، نرم‌افزار، تدریس و تألیف' },
              ].map((t) => (
                <div key={t.tier} className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5 space-y-1">
                  <div className="font-bold text-brand-primary">{t.tier}</div>
                  <div className="text-brand-tertiary font-extrabold">{t.days}</div>
                  <div className="text-[11px] text-status-gray">{t.desc}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {innerTab === 'dist_rubric' && (
          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-brand-primary">وزن‌های ارزیابی نقش توزیع‌گری</h2>
              <span className={`font-bold tabular-nums ${distSum === 100 ? 'text-status-green' : 'text-rose-700'}`}>
                مجموع: {toPersianDigits(distSum)}٪
              </span>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                { k: 'reach' as const, l: 'دامنه دسترسی (٪)' },
                { k: 'regularity' as const, l: 'نظم انتشار (٪)' },
                { k: 'engagement' as const, l: 'نرخ تعامل (٪)' },
                { k: 'quality' as const, l: 'کیفیت محتوا (٪)' },
              ].map((w) => (
                <div key={w.k}>
                  <label className="mb-1 block font-bold text-brand-primary">{w.l}</label>
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={distWeights[w.k]}
                    onChange={(e) => setDistWeights((prev) => ({ ...prev, [w.k]: Number(e.target.value) }))}
                    className="h-9 w-full rounded-lg border border-ui-border-strong px-2.5 font-bold tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {innerTab === 'dist_bonuses' && (
          <div className="space-y-2 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">ضرایب و پله‌های آمار محیط‌های فعالیت</h2>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {['سایت و وبلاگ (۱.۲×)', 'پیام‌رسان بومی (۱.۱×)', 'شبکه اجتماعی (۱.۰×)', 'نرم‌افزار / ابزار (۱.۳×)'].map((m) => (
                <div key={m} className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3 font-bold text-brand-primary text-center">
                  {m}
                </div>
              ))}
            </div>
          </div>
        )}

        {innerTab === 'expiry_notifications' && (
          <div className="space-y-3 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">یادآوری انقضای اعتبار مهارت‌ها</h2>
            <p className="text-status-gray">
              آستانه‌های ارسال اعلان یادآوری در سامانه و ربات بله: <strong>۳۰ روز</strong>، <strong>۱۴ روز</strong> و <strong>۷ روز</strong> پیش از پایان دوره اعتبار هر نقش-مهارت.
            </p>
            <button
              type="button"
              onClick={async () => {
                const res = await eshraghApi.evaluationAdmin.runExpiryReminders();
                if (!res.ok) notify('error', 'اجرای یادآور انجام نشد', res.messageFa);
                else notify('success', 'پویش یادآور انقضا انجام شد', `${res.data.scannedCount} ارزیابی بررسی و ${res.data.remindersSent} یادآور ثبت شد.`);
              }}
              className="h-9 rounded-xl bg-brand-primary px-4 text-xs font-bold text-white"
            >
              اجرای فوری پویش یادآور انقضا
            </button>
          </div>
        )}

        {innerTab === 'peer_review_weights' && (
          <div className="space-y-2 text-xs">
            <h2 className="text-sm font-bold text-brand-primary">ضرایب وزن ارزیابان (تخصصی و همتا)</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {[
                { label: 'کارشناس رسمی', weight: '۶۰٪' },
                { label: 'کنشگر سطح الف و ب', weight: '۳۰٪' },
                { label: 'امتیاز عمومی همتایان', weight: '۱۰٪' },
              ].map((p) => (
                <div key={p.label} className="rounded-xl border border-ui-border bg-ui-subtle/40 p-3.5 text-center">
                  <div className="text-status-gray">{p.label}</div>
                  <div className="mt-1 text-lg font-extrabold text-brand-primary">{p.weight}</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
