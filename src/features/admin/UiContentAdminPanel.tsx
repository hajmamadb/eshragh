import React, { useEffect, useState } from 'react';
import { FileText, Save } from 'lucide-react';
import {
  DEFAULT_UI_CONTENT,
  fetchUiContentConfig,
  saveUiContentConfig,
} from '../../hooks/useUiContent';
import type { UiContentConfig } from '../../types/evaluation-policy';

interface UiContentAdminPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const FIELD_DEFINITIONS: Array<{
  key: keyof UiContentConfig;
  label: string;
  multiline?: boolean;
  ltr?: boolean;
}> = [
  { key: 'brandLogoUrl', label: 'آدرس لوگوی رسمی اشراق (SVG/PNG)', ltr: true },
  { key: 'brandTitleImageUrl', label: 'آدرس تصویر تایپوگرافی عنوان شبکه اشراق', ltr: true },
  { key: 'authLoginTabLabel', label: 'عنوان تب ورود' },
  { key: 'authRegisterTabLabel', label: 'عنوان تب ثبت‌نام' },
  { key: 'authLoginButtonLabel', label: 'متن دکمه اصلی ورود' },
  { key: 'authOtherMethodsTitle', label: 'تیتر باکس دوم ورود (مسیرهای دیگر)' },
  { key: 'authBaleButtonLabel', label: 'متن دکمه ورود با بله' },
  { key: 'authOtpButtonLabel', label: 'متن دکمه رمز یک‌بارمصرف' },
  { key: 'authGovGatewayButtonLabel', label: 'متن دکمه درگاه دولت من' },
  { key: 'authHawzahButtonLabel', label: 'متن دکمه مرکز خدمات حوزه' },
  { key: 'authRegisterCharterTitle', label: 'تیتر بخش معرفی اشراق و عهدنامه در ثبت‌نام' },
  {
    key: 'authRegisterCharterText',
    label: 'متن کامل معرفی اشراق و عهدنامه (۳ خط اول نمایش و بقیه با «بیشتر...» باز می‌شود)',
    multiline: true,
  },
  { key: 'authRegisterCharterMoreLabel', label: 'متن دکمه باز کردن عهدنامه (بیشتر...)' },
  { key: 'authRegisterCharterLessLabel', label: 'متن دکمه بستن عهدنامه' },
  { key: 'authRegisterCharterCheckboxLabel', label: 'متن چک‌باکس امضای عهدنامه' },
  { key: 'authRegisterSubmitLabel', label: 'متن دکمه ادامه/تطبیق شاهکار در ثبت‌نام' },
  { key: 'authRegisterOtherMethodsTitle', label: 'تیتر باکس دوم ثبت‌نام (مسیرهای دیگر)' },
  { key: 'authRegisterGovButtonLabel', label: 'متن دکمه ثبت‌نام از درگاه دولت' },
  { key: 'authRegisterHawzahButtonLabel', label: 'متن دکمه ثبت‌نام از درگاه مرکز خدمات حوزه' },
  {
    key: 'authShahkarFallbackNotice',
    label: 'پیام راهنما هنگام بروز مشکل در تطبیق شاهکار',
    multiline: true,
  },
  { key: 'authShahkarDocUploadLabel', label: 'برچسب فیلد آپلود مدرک هویتی در خطای شاهکار' },
];

export const UiContentAdminPanel: React.FC<UiContentAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [content, setContent] = useState<UiContentConfig>(DEFAULT_UI_CONTENT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    fetchUiContentConfig()
      .then((c) => setContent(c))
      .catch((err) =>
        onNotify('error', 'خطا در خواندن متون رابط کاربری', err instanceof Error ? err.message : '')
      )
      .finally(() => setLoading(false));
  }, [onNotify]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveUiContentConfig(content, reviewerName || 'دولوپر');
      setContent(saved);
      onNotify('success', 'تمامی متون، دکمه‌ها و تنظیمات ظاهری ذخیره و اعمال شدند');
    } catch (err) {
      onNotify('error', 'خطا در ذخیره متون', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-xs text-slate-500">
        در حال بارگذاری ویرایشگر متون و دکمه‌ها...
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-4" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-indigo-600" />
            ویرایشگر متون، عنوان دکمه‌ها، عهدنامه و لوگوی سامانه (اختصاصی دولوپر)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            تمامی متون صفحه ورود/ثبت‌نام، متن عهدنامه اشراق، دکمه‌ها و آدرس لوگو بدون هاردکد از دیتابیس خوانده شده و از اینجا قابل ویرایش هستند.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-bold text-white hover:bg-indigo-700 disabled:opacity-50"
        >
          <Save className="h-3.5 w-3.5" />
          {saving ? 'در حال ذخیره...' : 'ذخیره تغییرات در دیتابیس'}
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
        {FIELD_DEFINITIONS.map((field) => (
          <label
            key={field.key}
            className={`space-y-1 ${field.multiline ? 'md:col-span-2' : ''}`}
          >
            <span className="font-bold text-slate-700">{field.label}</span>
            {field.multiline ? (
              <textarea
                rows={4}
                value={String(content[field.key] || '')}
                onChange={(e) => setContent({ ...content, [field.key]: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 leading-6"
              />
            ) : (
              <input
                type="text"
                dir={field.ltr ? 'ltr' : 'rtl'}
                value={String(content[field.key] || '')}
                onChange={(e) => setContent({ ...content, [field.key]: e.target.value })}
                className="w-full rounded-xl border border-slate-300 px-3 py-2"
              />
            )}
          </label>
        ))}
      </div>
    </div>
  );
};
