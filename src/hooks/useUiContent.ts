import { useEffect, useState } from 'react';
import type { UiContentConfig } from '../types/evaluation-policy';

export const DEFAULT_UI_CONTENT: UiContentConfig = {
  brandLogoUrl: '/assets/logo-eshragh.svg',
  brandTitleImageUrl: '/assets/title-eshragh.png',
  authLoginTabLabel: 'ورود',
  authRegisterTabLabel: 'ثبت‌نام',
  authLoginButtonLabel: 'ورود به سامانه',
  authOtherMethodsTitle: 'مسیرهای دیگر ورود',
  authBaleButtonLabel: 'ورود با بله',
  authOtpButtonLabel: 'رمز یک‌بارمصرف پیامکی',
  authGovGatewayButtonLabel: 'درگاه دولت من',
  authHawzahButtonLabel: 'مرکز خدمات حوزه',
  authRegisterCharterTitle: 'معرفی اشراق و امضای عهدنامه',
  authRegisterCharterText:
    'شبکه کنشگری رسانه‌ای اشراق بستری برای شناسایی، هم‌افزایی، ارزیابی حرفه‌ای و شبکه‌سازی کنشگران، آفرینشگران، توزیع‌گران و پژوهشگران فضای مجازی در راستای جهاد تبیین و ترویج معارف دینی است.\nعضویت در شبکه اشراق به معنای تعهد به اصالت محتوا، صداقت در ارائه مستندات و آثار، رعایت اخلاق حرفه‌ای رسانه‌ای، پایبندی به قوانین جمهوری اسلامی ایران و مشارکت فعال در هم‌افزایی شبکه‌ای است.\nبا امضای این عهدنامه متعهد می‌شوید اطلاعات هویتی و شواهد فعالیت‌های خود را به‌درستی ثبت کرده و در جهت ارتقای کیفی جریان رسانه‌ای مؤمن و انقلابی همکاری نمایید.',
  authRegisterCharterMoreLabel: 'بیشتر...',
  authRegisterCharterLessLabel: 'بستن متن',
  authRegisterCharterCheckboxLabel: 'موارد ذکر شده را مطالعه کردم و عهدنامه را امضا می‌کنم.',
  authRegisterSubmitLabel: 'تطبیق شاهکار و ادامه',
  authRegisterOtherMethodsTitle: 'ثبت‌نام از مسیرهای دیگر',
  authRegisterGovButtonLabel: 'ثبت‌نام از درگاه دولت',
  authRegisterHawzahButtonLabel: 'ثبت‌نام از درگاه مرکز خدمات حوزه',
  authShahkarFallbackNotice:
    'تطبیق خودکار شاهکار انجام نشد؛ لطفاً مشخصات هویتی خود را کامل کرده و تصویر یکی از مدارک هویتی (صفحه نخست شناسنامه یا کارت ملی) را جهت احراز بارگذاری نمایید.',
  authShahkarDocUploadLabel: 'بارگذاری تصویر مدرک هویتی (صفحه نخست شناسنامه یا کارت ملی) — الزامی',
  postActivityModalTitle: 'کارت فعالیت شما با موفقیت ثبت شد',
  postActivityModalBody:
    'شما وارد پروفایل شدید؛ تا اتمام مراحل احراز مهارت، محیط و... منتظر بمانید.\nاطلاع‌رسانی‌ها از طریق اعلان‌های سامانه و ربات بله به اطلاع شما می‌رسد.',
  postActivityModalButtonLabel: 'متوجه شدم',
  postActivityModalAutoCloseSeconds: 10,
  queueMinutesPerReview: 20,
  queueWorkHoursPerDay: 5,
  queueVerifiersCount: 2,
  pageOverrides: [],
  updatedBy: 'سیستم',
  updatedAt: '',
};

let cachedContent: UiContentConfig = DEFAULT_UI_CONTENT;
let fetchPromise: Promise<UiContentConfig> | null = null;

export async function fetchUiContentConfig(): Promise<UiContentConfig> {
  const res = await fetch('/api/evaluation-policy/ui-content', { cache: 'no-store' });
  const data = await res.json();
  if (!res.ok || !data.ok || !data.content) {
    throw new Error(data.error || 'خطا در دریافت متون سامانه');
  }
  cachedContent = { ...DEFAULT_UI_CONTENT, ...data.content };
  return cachedContent;
}

export async function saveUiContentConfig(
  content: Partial<UiContentConfig>,
  updatedBy: string
): Promise<UiContentConfig> {
  const res = await fetch('/api/evaluation-policy/ui-content', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ content, updatedBy }),
  });
  const data = await res.json();
  if (!res.ok || !data.ok || !data.content) {
    throw new Error(data.error || 'خطا در ذخیره متون سامانه');
  }
  cachedContent = { ...DEFAULT_UI_CONTENT, ...data.content };
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('eshragh:ui-content-updated'));
  }
  return cachedContent;
}

export function useUiContent(): UiContentConfig {
  const [content, setContent] = useState<UiContentConfig>(cachedContent);

  useEffect(() => {
    let mounted = true;
    const load = () => {
      if (!fetchPromise) {
        fetchPromise = fetchUiContentConfig().catch(() => cachedContent);
      }
      void fetchPromise.then((c) => {
        fetchPromise = null;
        if (mounted) setContent(c);
      });
    };
    load();
    const onUpdated = () => {
      if (mounted) setContent(cachedContent);
    };
    window.addEventListener('eshragh:ui-content-updated', onUpdated);
    return () => {
      mounted = false;
      window.removeEventListener('eshragh:ui-content-updated', onUpdated);
    };
  }, []);

  return content;
}
