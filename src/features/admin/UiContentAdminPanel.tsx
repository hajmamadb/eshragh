import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Pencil, Plus, Save, Search, Trash2 } from 'lucide-react';
import {
  DEFAULT_UI_CONTENT,
  fetchUiContentConfig,
  saveUiContentConfig,
} from '../../hooks/useUiContent';
import type { PageTextOverrideEntry, UiContentConfig } from '../../types/evaluation-policy';

interface UiContentAdminPanelProps {
  reviewerName: string;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const KNOWN_PAGES: Array<{ key: string; title: string }> = [
  { key: '/auth', title: 'ورود و ثبت‌نام' },
  { key: '/dashboard', title: 'داشبورد کاربری' },
  { key: '/workspace', title: 'میزکار' },
  { key: '/activity', title: 'ثبت فعالیت' },
  { key: '/explore', title: 'اکسپلور فعالیت‌ها' },
  { key: '/my-page', title: 'صفحه من' },
  { key: '/direct', title: 'پیام‌های مستقیم' },
  { key: '/admin', title: 'داشبورد مدیریت' },
  { key: '*', title: 'همه صفحات سامانه' },
];

const AUTH_FIELD_DEFINITIONS: Array<{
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

const ELEMENT_TYPE_LABELS: Record<PageTextOverrideEntry['elementType'], string> = {
  heading: 'تیتر / عنوان',
  button: 'دکمه / لینک',
  paragraph: 'توضیح / پاراگراف',
  label: 'برچسب / سرستون',
  other: 'متن عمومی',
};

export const UiContentAdminPanel: React.FC<UiContentAdminPanelProps> = ({
  reviewerName,
  onNotify,
}) => {
  const [content, setContent] = useState<UiContentConfig>(DEFAULT_UI_CONTENT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [activePageKey, setActivePageKey] = useState<string>('/auth');
  const [searchQuery, setSearchQuery] = useState('');

  // Quick-add new page text override
  const [newElementType, setNewElementType] =
    useState<PageTextOverrideEntry['elementType']>('button');
  const [newOriginalText, setNewOriginalText] = useState('');
  const [newCustomText, setNewCustomText] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchUiContentConfig()
      .then((c) => setContent({ ...DEFAULT_UI_CONTENT, ...c, pageOverrides: c.pageOverrides || [] }))
      .catch((err) =>
        onNotify('error', 'خطا در خواندن متون رابط کاربری', err instanceof Error ? err.message : '')
      )
      .finally(() => setLoading(false));
  }, [onNotify]);

  const overrides = content.pageOverrides || [];

  const allPages = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of KNOWN_PAGES) map.set(p.key, p.title);
    for (const o of overrides) {
      if (o.pageKey && !map.has(o.pageKey)) {
        map.set(o.pageKey, o.pageTitle || o.pageKey);
      }
    }
    return Array.from(map.entries()).map(([key, title]) => ({
      key,
      title,
      count: overrides.filter((o) => o.pageKey === key).length,
    }));
  }, [overrides]);

  const pageOverridesFiltered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return overrides.filter((o) => {
      if (o.pageKey !== activePageKey) return false;
      if (q && !`${o.originalText} ${o.customText} ${o.elementType}`.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [overrides, activePageKey, searchQuery]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const saved = await saveUiContentConfig(content, reviewerName || 'دولوپر');
      setContent({ ...DEFAULT_UI_CONTENT, ...saved, pageOverrides: saved.pageOverrides || [] });
      onNotify('success', 'تمامی متون، دکمه‌ها و تنظیمات صفحات در دیتابیس ذخیره و اعمال شدند');
    } catch (err) {
      onNotify('error', 'خطا در ذخیره متون', err instanceof Error ? err.message : '');
    } finally {
      setSaving(false);
    }
  };

  const handleAddOverride = () => {
    const orig = newOriginalText.trim();
    const cust = newCustomText.trim();
    if (!orig || !cust) {
      onNotify('error', 'متن اصلی و متن جدید هر دو الزامی هستند');
      return;
    }
    const pageMeta = allPages.find((p) => p.key === activePageKey);
    const entry: PageTextOverrideEntry = {
      id: `txt-${Date.now()}-${Math.floor(Math.random() * 900 + 100)}`,
      pageKey: activePageKey,
      pageTitle: pageMeta?.title || activePageKey,
      elementType: newElementType,
      originalText: orig,
      customText: cust,
      updatedBy: reviewerName || 'دولوپر',
      updatedAt: new Date().toISOString(),
    };
    setContent((prev) => ({
      ...prev,
      pageOverrides: [
        entry,
        ...(prev.pageOverrides || []).filter(
          (o) => !(o.pageKey === activePageKey && o.originalText.trim() === orig)
        ),
      ],
    }));
    setNewOriginalText('');
    setNewCustomText('');
    onNotify('info', 'متن جدید به لیست صفحه اضافه شد', 'برای ثبت نهایی دکمه «ذخیره تغییرات در دیتابیس» را بزنید.');
  };

  const handleUpdateOverrideText = (id: string, nextText: string) => {
    setContent((prev) => ({
      ...prev,
      pageOverrides: (prev.pageOverrides || []).map((o) =>
        o.id === id ? { ...o, customText: nextText, updatedAt: new Date().toISOString() } : o
      ),
    }));
  };

  const handleDeleteOverride = (id: string) => {
    setContent((prev) => ({
      ...prev,
      pageOverrides: (prev.pageOverrides || []).filter((o) => o.id !== id),
    }));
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
            مدیریت متون، دکمه‌ها، تیترها و توضیحات به تفکیک صفحات (اختصاصی دولوپر)
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            علاوه بر ویرایش از همین پنل به تفکیک هر صفحه، می‌توانید در هر صفحه‌ای از سامانه روی دکمه شناور{' '}
            <strong className="text-indigo-700">«✎ ویرایش زنده متون»</strong> کلیک کرده و متن هر دکمه یا تیتر را مستقیم ویرایش و در دیتابیس ذخیره کنید.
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

      {/* Page Segmentation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-100 pb-3">
        {allPages.map((page) => (
          <button
            key={page.key}
            type="button"
            onClick={() => setActivePageKey(page.key)}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
              activePageKey === page.key
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <span>{page.title}</span>
            <span className="text-[10px] opacity-75" dir="ltr">
              ({page.key})
            </span>
            {page.count > 0 && (
              <span className="rounded-full bg-indigo-500 px-1.5 py-0.5 text-[10px] text-white">
                {page.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Structured Auth & Brand Fields when /auth is selected */}
      {activePageKey === '/auth' && (
        <div className="space-y-2.5">
          <div className="text-xs font-extrabold text-indigo-900">
            تنظیمات ثابت صفحه ورود، ثبت‌نام، لوگو و عهدنامه اشراق
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {AUTH_FIELD_DEFINITIONS.map((field) => (
              <label
                key={field.key}
                className={`space-y-1 ${field.multiline ? 'md:col-span-2' : ''}`}
              >
                <span className="font-bold text-slate-700">{field.label}</span>
                {field.multiline ? (
                  <textarea
                    rows={4}
                    value={String(content[field.key] ?? '')}
                    onChange={(e) =>
                      setContent((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs leading-6"
                  />
                ) : (
                  <input
                    type="text"
                    dir={field.ltr ? 'ltr' : 'rtl'}
                    value={String(content[field.key] ?? '')}
                    onChange={(e) =>
                      setContent((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs"
                  />
                )}
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Structured Post-Activity Welcome Modal Settings when /my-page is selected */}
      {activePageKey === '/my-page' && (
        <div className="space-y-2.5 rounded-2xl border border-indigo-200 bg-indigo-50/40 p-3.5 text-xs">
          <div className="font-extrabold text-indigo-900">
            تنظیمات مودال پیام پس از ثبت کارت فعالیت (انتقال به پروفایل)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="font-bold text-slate-700">تیتر مودال</span>
              <input
                type="text"
                value={String(content.postActivityModalTitle ?? '')}
                onChange={(e) =>
                  setContent((prev) => ({ ...prev, postActivityModalTitle: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">متن دکمه بستن</span>
              <input
                type="text"
                value={String(content.postActivityModalButtonLabel ?? '')}
                onChange={(e) =>
                  setContent((prev) => ({ ...prev, postActivityModalButtonLabel: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </label>
            <label className="space-y-1 md:col-span-2">
              <span className="font-bold text-slate-700">متن پیام مودال</span>
              <textarea
                rows={3}
                value={String(content.postActivityModalBody ?? '')}
                onChange={(e) =>
                  setContent((prev) => ({ ...prev, postActivityModalBody: e.target.value }))
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs leading-6"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">زمان بسته‌شدن خودکار (ثانیه)</span>
              <input
                type="number"
                min={3}
                max={60}
                value={Number(content.postActivityModalAutoCloseSeconds ?? 10)}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    postActivityModalAutoCloseSeconds: Math.max(3, Number(e.target.value) || 10),
                  }))
                }
                className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">زمان پیش‌فرض هر احراز (دقیقه)</span>
              <input
                type="number"
                min={1}
                max={240}
                value={Number(content.queueMinutesPerReview ?? 20)}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    queueMinutesPerReview: Math.max(1, Number(e.target.value) || 20),
                  }))
                }
                className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">ساعت کاری روزانه کارشناس</span>
              <input
                type="number"
                min={1}
                max={24}
                value={Number(content.queueWorkHoursPerDay ?? 5)}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    queueWorkHoursPerDay: Math.max(1, Number(e.target.value) || 5),
                  }))
                }
                className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              />
            </label>
            <label className="space-y-1">
              <span className="font-bold text-slate-700">تعداد کارشناسان احراز</span>
              <input
                type="number"
                min={1}
                max={100}
                value={Number(content.queueVerifiersCount ?? 2)}
                onChange={(e) =>
                  setContent((prev) => ({
                    ...prev,
                    queueVerifiersCount: Math.max(1, Number(e.target.value) || 2),
                  }))
                }
                className="w-32 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold"
              />
            </label>
          </div>
        </div>
      )}

      {/* Per-Page Inline & Custom Text Overrides */}
      <div className="rounded-2xl border border-slate-200 bg-slate-50/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-900 flex items-center gap-1.5">
            <Pencil className="h-3.5 w-3.5 text-indigo-600" />
            متون ویرایش‌شده و اختصاصی صفحه «{allPages.find((p) => p.key === activePageKey)?.title || activePageKey}» ({pageOverridesFiltered.length})
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute right-2.5 top-2.5" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو در متون این صفحه..."
              className="w-full rounded-xl border border-slate-300 bg-white pr-8 pl-3 py-1.5 text-xs"
            />
          </div>
        </div>

        {/* Add new override for current page */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-2 text-xs bg-white rounded-xl border border-slate-200 p-3">
          <select
            value={newElementType}
            onChange={(e) =>
              setNewElementType(e.target.value as PageTextOverrideEntry['elementType'])
            }
            className="md:col-span-2 rounded-lg border border-slate-300 px-2 py-1.5 font-semibold"
          >
            {Object.entries(ELEMENT_TYPE_LABELS).map(([k, lbl]) => (
              <option key={k} value={k}>
                {lbl}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newOriginalText}
            onChange={(e) => setNewOriginalText(e.target.value)}
            placeholder="متن دقیق فعلی در صفحه..."
            className="md:col-span-4 rounded-lg border border-slate-300 px-2.5 py-1.5"
          />
          <input
            type="text"
            value={newCustomText}
            onChange={(e) => setNewCustomText(e.target.value)}
            placeholder="متن جدید جایگزین..."
            className="md:col-span-4 rounded-lg border border-indigo-300 px-2.5 py-1.5"
          />
          <button
            type="button"
            onClick={handleAddOverride}
            className="md:col-span-2 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 font-bold text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            افزودن
          </button>
        </div>

        {/* Overrides List for this page */}
        {pageOverridesFiltered.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-xs text-slate-500">
            هنوز متن ویرایش‌شده‌ای برای این صفحه ثبت نشده است. می‌توانید از کادر بالا اضافه کنید یا مستقیماً وارد این صفحه شده و با دکمه شناور «ویرایش زنده متون» هر متن را کلیک و ذخیره کنید.
          </div>
        ) : (
          <div className="space-y-2">
            {pageOverridesFiltered.map((ov) => (
              <div
                key={ov.id}
                className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 text-[10px] font-bold text-indigo-800">
                    {ELEMENT_TYPE_LABELS[ov.elementType] || 'متن'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteOverride(ov.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-600 hover:text-rose-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    حذف و بازگشت به متن اصلی
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-slate-600">
                    <div className="text-[10px] font-bold text-slate-400 mb-0.5">متن اصلی:</div>
                    {ov.originalText}
                  </div>
                  <div>
                    <div className="text-[10px] font-bold text-indigo-600 mb-0.5">متن جدید ذخیره شده:</div>
                    <input
                      type="text"
                      value={ov.customText}
                      onChange={(e) => handleUpdateOverrideText(ov.id, e.target.value)}
                      className="w-full rounded-lg border border-indigo-300 px-2.5 py-1.5 font-semibold text-slate-900"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
