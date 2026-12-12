import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  PlusSquare,
  RefreshCw,
  Share,
  Smartphone,
  X,
} from 'lucide-react';
import {
  checkForServerBuild,
  dismissPwaBanner,
  getPwaState,
  isPwaBannerDismissed,
  promptPwaInstall,
  PwaInstallState,
  subscribePwaState,
} from '../../lib/pwa';

interface PwaInstallPromptProps {
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export function usePwaInstallState(): PwaInstallState {
  const [state, setState] = useState<PwaInstallState>(() => getPwaState());
  useEffect(() => {
    setState(getPwaState());
    return subscribePwaState(() => setState(getPwaState()));
  }, []);
  return state;
}

export const PwaIosGuideModal: React.FC<{ isOpen: boolean; onClose: () => void }> = ({
  isOpen,
  onClose,
}) => {
  if (!isOpen) return null;
  return (
    <div
      data-feedback-ignore="true"
      className="fixed inset-0 z-[230] flex items-end sm:items-center justify-center bg-[#080A4F]/50 p-3 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="راهنمای نصب وب‌اپلیکیشن اشراق در آیفون"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[390px] rounded-[20px] border border-ui-border bg-white p-4 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2 border-b border-ui-border pb-3">
          <div className="flex items-center gap-2.5">
            <img
              src="/icons/icon-192.png"
              alt="آیکن اشراق"
              className="h-10 w-10 rounded-[11px] shadow-xs"
            />
            <div>
              <h3 className="text-sm font-extrabold text-[#080A4F]">نصب اشراق روی صفحه اصلی آیفون</h3>
              <p className="text-[11px] text-status-gray">دسترسی سریع و تمام‌صفحه مانند اپلیکیشن بومی</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن"
            className="flex h-8 w-8 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <ol className="space-y-3 text-xs text-brand-text">
          <li className="flex items-start gap-2.5 rounded-[12px] bg-[#F4F5F9] p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#080A4F] text-[11px] font-extrabold text-white">
              ۱
            </span>
            <div className="space-y-1 leading-5">
              <div className="font-bold text-[#080A4F] inline-flex items-center gap-1">
                <span>دکمه اشتراک‌گذاری (Share) را بزنید</span>
                <Share className="h-3.5 w-3.5 text-[#37BEC1]" />
              </div>
              <p className="text-[11px] text-status-gray">
                در نوار پایین مرورگر Safari، روی آیکن اشتراک‌گذاری کلیک کنید.
              </p>
            </div>
          </li>

          <li className="flex items-start gap-2.5 rounded-[12px] bg-[#F4F5F9] p-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#080A4F] text-[11px] font-extrabold text-white">
              ۲
            </span>
            <div className="space-y-1 leading-5">
              <div className="font-bold text-[#080A4F] inline-flex items-center gap-1">
                <span>گزینه Add to Home Screen را انتخاب کنید</span>
                <PlusSquare className="h-3.5 w-3.5 text-[#37BEC1]" />
              </div>
              <p className="text-[11px] text-status-gray">
                سپس در گوشه بالا روی <strong>Add</strong> بزنید تا آیکن اشراق به صفحه اصلی اضافه شود.
              </p>
            </div>
          </li>
        </ol>

        <button
          type="button"
          onClick={onClose}
          className="flex h-11 w-full items-center justify-center rounded-[11px] bg-[#080A4F] text-xs font-bold text-white"
        >
          متوجه شدم
        </button>
      </div>
    </div>
  );
};

export const PwaInstallPrompt: React.FC<PwaInstallPromptProps> = ({ onNotify }) => {
  const pwa = usePwaInstallState();
  const [dismissed, setDismissed] = useState<boolean>(() => isPwaBannerDismissed());
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const [isPrompting, setIsPrompting] = useState(false);

  if (pwa.isStandalone || pwa.isInstalled || dismissed) {
    return null;
  }

  // Show only when browser supports native install prompt OR on iOS Safari
  const shouldShow = pwa.canPromptInstall || pwa.isIos;
  if (!shouldShow) return null;

  const handleInstallClick = async () => {
    if (pwa.canPromptInstall) {
      setIsPrompting(true);
      const outcome = await promptPwaInstall();
      setIsPrompting(false);
      if (outcome === 'accepted') {
        onNotify?.('success', 'اپلیکیشن اشراق در حال نصب است', 'آیکن اشراق به صفحه اصلی دستگاه شما اضافه می‌شود.');
      } else if (outcome === 'dismissed') {
        dismissPwaBanner();
        setDismissed(true);
      }
      return;
    }
    if (pwa.isIos) {
      setIosGuideOpen(true);
    }
  };

  const handleDismiss = () => {
    dismissPwaBanner();
    setDismissed(true);
  };

  return (
    <>
      <div
        data-feedback-ignore="true"
        role="region"
        aria-label="نصب وب‌اپلیکیشن اشراق"
        className="fixed bottom-[86px] inset-x-3 sm:inset-x-auto sm:end-4 sm:bottom-5 z-[140] mx-auto max-w-[400px] sm:w-[340px]"
      >
        <div className="flex items-center gap-2.5 rounded-[16px] border border-[#080A4F]/15 bg-white/95 p-2.5 shadow-[0_12px_32px_rgba(8,10,79,0.16)] backdrop-blur-md">
          <img
            src="/icons/icon-192.png"
            alt="اشراق"
            className="h-10 w-10 shrink-0 rounded-[11px] shadow-xs"
          />

          <div className="min-w-0 flex-1">
            <div className="text-xs font-extrabold text-[#080A4F] truncate">
              نصب وب‌اپلیکیشن اشراق
            </div>
            <div className="text-[10.5px] text-status-gray leading-4 truncate">
              دسترسی سریع، تمام‌صفحه و بدون نیاز به مرورگر
            </div>
          </div>

          <button
            type="button"
            disabled={isPrompting}
            onClick={() => void handleInstallClick()}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-[10px] bg-[#080A4F] px-3 text-[11px] font-extrabold text-white hover:bg-[#14176B] active:scale-[0.98] disabled:opacity-60 transition-all"
          >
            <Download className="h-3.5 w-3.5" />
            <span>{pwa.canPromptInstall ? 'نصب' : 'راهنما'}</span>
          </button>

          <button
            type="button"
            onClick={handleDismiss}
            aria-label="بستن پیشنهاد نصب"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-status-gray hover:bg-ui-subtle"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <PwaIosGuideModal isOpen={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
};

export const PwaSettingsInstallRow: React.FC<{
  onNotify?: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}> = ({ onNotify }) => {
  const pwa = usePwaInstallState();
  const [iosGuideOpen, setIosGuideOpen] = useState(false);
  const isInstalled = pwa.isStandalone || pwa.isInstalled;

  const handleClick = async () => {
    if (pwa.versionStatus === 'error') {
      void checkForServerBuild();
      onNotify?.('info', 'در حال بررسی دوباره نسخه سرور');
      return;
    }
    if (isInstalled && pwa.versionStatus === 'update-available') {
      onNotify?.(
        'info',
        'نسخه جدید در حال دریافت است',
        'پس از تکمیل دریافت، برنامه به‌صورت خودکار بازآوری می‌شود.'
      );
      return;
    }
    if (isInstalled) {
      onNotify?.('info', 'اپلیکیشن اشراق قبلاً نصب شده است');
      return;
    }
    if (pwa.canPromptInstall) {
      const outcome = await promptPwaInstall();
      if (outcome === 'accepted') {
        onNotify?.('success', 'اپلیکیشن اشراق در حال نصب است');
      }
      return;
    }
    if (pwa.isIos) {
      setIosGuideOpen(true);
      return;
    }
    onNotify?.(
      'info',
      'نصب اپلیکیشن از منوی مرورگر',
      'در کروم یا اج، از منوی بالای مرورگر گزینه «Install app» یا «Add to Home screen» را انتخاب کنید.'
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label="بررسی نسخه و نصب اپلیکیشن اشراق"
        className="flex w-full items-center justify-between gap-3 rounded-[12px] bg-[#F4F4F7] px-3.5 py-3 text-right hover:bg-[#ECEEF6] transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-[#080A4F] text-white">
            {pwa.isStandalone || pwa.isInstalled ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
            ) : (
              <Smartphone className="h-4 w-4" />
            )}
          </span>
          <div className="min-w-0">
            <div className="text-xs font-extrabold text-[#111322]">
              {isInstalled ? (
                <>
                  نسخه نصب‌شده:{' '}
                  <bdi dir="ltr">{pwa.currentVersion}</bdi>
                </>
              ) : pwa.serverVersion ? (
                <>
                  نسخه <bdi dir="ltr">{pwa.serverVersion}</bdi> آماده نصب است
                </>
              ) : pwa.versionStatus === 'error' ? (
                'نسخه سرور دریافت نشد'
              ) : (
                'در حال بررسی نسخه قابل نصب…'
              )}
            </div>
            <div className="text-[11px] text-[#6C7182] truncate">
              {isInstalled && pwa.serverVersion ? (
                <>
                  {pwa.versionStatus === 'update-available'
                    ? 'نسخه سرور برای به‌روزرسانی: '
                    : 'نسخه سرور: '}
                  <bdi dir="ltr">{pwa.serverVersion}</bdi>
                </>
              ) : !isInstalled && pwa.serverVersion ? (
                'برای افزودن این نسخه به صفحه اصلی، گزینه نصب را بزنید'
              ) : pwa.versionStatus === 'error' ? (
                'برای تلاش دوباره لمس کنید'
              ) : (
                'پس از بررسی، نسخه در دسترس نمایش داده می‌شود'
              )}
            </div>
          </div>
        </div>
        {isInstalled && pwa.versionStatus === 'update-available' ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-900">
            به‌روزرسانی
          </span>
        ) : pwa.versionStatus === 'error' ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-red-100 px-2.5 py-1 text-[11px] font-bold text-red-900">
            <RefreshCw className="h-3 w-3" />
            تلاش دوباره
          </span>
        ) : pwa.versionStatus === 'checking' && isInstalled ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-ui-subtle px-2.5 py-1 text-[11px] font-bold text-status-gray">
            در حال بررسی
          </span>
        ) : pwa.versionStatus === 'current' && isInstalled ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-emerald-100 px-2.5 py-1 text-[11px] font-bold text-emerald-900">
            <CheckCircle2 className="h-3 w-3" />
            به‌روز
          </span>
        ) : (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-[8px] bg-[#080A4F] px-2.5 py-1 text-[11px] font-bold text-white">
            <Download className="h-3 w-3" />
            <span>نصب</span>
          </span>
        )}
      </button>

      <PwaIosGuideModal isOpen={iosGuideOpen} onClose={() => setIosGuideOpen(false)} />
    </>
  );
};
