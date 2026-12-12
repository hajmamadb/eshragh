import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bug,
  Camera,
  CheckCircle2,
  Copy,
  Lightbulb,
  Loader2,
  MapPin,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import {
  captureAnnotatedViewportScreenshot,
  CapturedTargetContext,
  inspectFeedbackTarget,
} from '../../lib/feedback-capture';
import { toPersianDigits } from '../../lib/normalization';
import { AppPageDefinition } from '../../lib/routes';
import { submitFeedbackReport } from '../../services/feedback.service';
import {
  FeedbackReportPriority,
  FeedbackReportType,
  FeedbackTriggerMethod,
} from '../../types/feedback';
import { UserProfile } from '../../types/user';

interface GlobalFeedbackOverlayProps {
  pageMeta: AppPageDefinition;
  currentUser: UserProfile | null;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

const TOUCH_HOLD_MS = 7000;
const TOUCH_MOVE_TOLERANCE_PX = 20;

interface MenuState {
  x: number;
  y: number;
  triggerMethod: FeedbackTriggerMethod;
  context: CapturedTargetContext;
}

interface TouchHoldIndicator {
  x: number;
  y: number;
  elapsedMs: number;
}

export const GlobalFeedbackOverlay: React.FC<GlobalFeedbackOverlayProps> = ({
  pageMeta,
  currentUser,
  onNotify,
}) => {
  const pageMetaRef = useRef(pageMeta);
  pageMetaRef.current = pageMeta;

  const [menu, setMenu] = useState<MenuState | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [reportType, setReportType] = useState<FeedbackReportType>('bug_fix');
  const [activeContext, setActiveContext] = useState<CapturedTargetContext | null>(null);
  const [activeTrigger, setActiveTrigger] = useState<FeedbackTriggerMethod>('right_click');

  const [screenshot, setScreenshot] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [capturingShot, setCapturingShot] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<FeedbackReportPriority>('high');
  const [submitting, setSubmitting] = useState(false);
  const [submittedTrackingCode, setSubmittedTrackingCode] = useState<string | null>(null);

  const [touchIndicator, setTouchIndicator] = useState<TouchHoldIndicator | null>(null);

  const holdTimerRef = useRef<number | null>(null);
  const holdTickRef = useRef<number | null>(null);
  const touchStartRef = useRef<{
    x: number;
    y: number;
    startedAt: number;
    target: EventTarget | null;
  } | null>(null);

  const isIgnoredTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest('[data-feedback-ignore="true"]'));
  };

  const clearTouchHold = useCallback(() => {
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (holdTickRef.current !== null) {
      window.clearInterval(holdTickRef.current);
      holdTickRef.current = null;
    }
    touchStartRef.current = null;
    setTouchIndicator(null);
  }, []);

  const triggerContextMenuAt = useCallback(
    (target: EventTarget | null, clientX: number, clientY: number, method: FeedbackTriggerMethod) => {
      const ctx = inspectFeedbackTarget(target, clientX, clientY, pageMetaRef.current);

      // Clamp floating menu inside viewport
      const menuW = 264;
      const menuH = 186;
      const x = Math.max(12, Math.min(window.innerWidth - menuW - 12, clientX));
      const y = Math.max(12, Math.min(window.innerHeight - menuH - 12, clientY));

      setScreenshot(null);
      setCapturingShot(true);
      setMenu({ x, y, triggerMethod: method, context: ctx });

      // Immediately capture annotated screenshot of the live view (before modal covers it!)
      void captureAnnotatedViewportScreenshot(ctx).then((shot) => {
        setScreenshot(shot);
        setCapturingShot(false);
      });
    },
    []
  );

  // Global Right-Click + 7-Second Touch-Hold listeners
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      if (isIgnoredTarget(e.target)) return;
      e.preventDefault();
      clearTouchHold();
      triggerContextMenuAt(e.target, e.clientX, e.clientY, 'right_click');
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        clearTouchHold();
        return;
      }
      if (isIgnoredTarget(e.target)) return;
      const touch = e.touches[0];
      const startX = touch.clientX;
      const startY = touch.clientY;
      const target = e.target;
      const startedAt = Date.now();

      clearTouchHold();
      touchStartRef.current = { x: startX, y: startY, startedAt, target };

      holdTickRef.current = window.setInterval(() => {
        const st = touchStartRef.current;
        if (!st) return;
        const elapsed = Date.now() - st.startedAt;
        if (elapsed >= 600) {
          setTouchIndicator({ x: st.x, y: st.y, elapsedMs: Math.min(TOUCH_HOLD_MS, elapsed) });
        }
      }, 100);

      holdTimerRef.current = window.setTimeout(() => {
        const st = touchStartRef.current;
        clearTouchHold();
        if (!st) return;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(45);
          }
        } catch {
          // ignore vibration failure
        }
        triggerContextMenuAt(st.target, st.x, st.y, 'touch_hold_7s');
      }, TOUCH_HOLD_MS);
    };

    const onTouchMove = (e: TouchEvent) => {
      const st = touchStartRef.current;
      if (!st || e.touches.length !== 1) {
        clearTouchHold();
        return;
      }
      const touch = e.touches[0];
      const dx = Math.abs(touch.clientX - st.x);
      const dy = Math.abs(touch.clientY - st.y);
      if (dx > TOUCH_MOVE_TOLERANCE_PX || dy > TOUCH_MOVE_TOLERANCE_PX) {
        clearTouchHold();
      }
    };

    const onTouchEndOrCancel = () => {
      clearTouchHold();
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenu(null);
      }
    };

    const onGlobalClick = (e: MouseEvent) => {
      if (!isIgnoredTarget(e.target)) {
        setMenu(null);
      }
    };

    window.addEventListener('contextmenu', onContextMenu, true);
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEndOrCancel, { passive: true });
    window.addEventListener('touchcancel', onTouchEndOrCancel, { passive: true });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousedown', onGlobalClick);

    return () => {
      clearTouchHold();
      window.removeEventListener('contextmenu', onContextMenu, true);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEndOrCancel);
      window.removeEventListener('touchcancel', onTouchEndOrCancel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('mousedown', onGlobalClick);
    };
  }, [clearTouchHold, triggerContextMenuAt]);

  const openReportModal = (type: FeedbackReportType) => {
    if (!menu) return;
    setReportType(type);
    setPriority(type === 'bug_fix' ? 'high' : 'medium');
    setActiveContext(menu.context);
    setActiveTrigger(menu.triggerMethod);
    setTitle('');
    setDescription('');
    setSubmittedTrackingCode(null);
    setMenu(null);
    setModalOpen(true);
  };

  const handleRetakeScreenshot = async () => {
    if (!activeContext) return;
    setCapturingShot(true);
    const shot = await captureAnnotatedViewportScreenshot(activeContext);
    setScreenshot(shot);
    setCapturingShot(false);
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      onNotify('info', 'کپی شد', `کد «${code}» در حافظه کپی شد.`);
    } catch {
      // ignore clipboard error
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeContext) return;
    if (description.trim().length < 3) {
      onNotify('error', 'متن گزارش ناقص است', 'لطفاً توضیح کوتاه و شفافی وارد کنید.');
      return;
    }

    setSubmitting(true);
    try {
      const isAdminArea = activeContext.pageKey.startsWith('admin-');
      const baseUserName = currentUser
        ? `${currentUser.firstName || ''} ${currentUser.lastName || ''}`.trim()
        : '';
      const resolvedReporterName = isAdminArea
        ? baseUserName
          ? `${baseUserName} (پنل مدیریت)`
          : 'مدیر سامانه (پنل مدیریت)'
        : baseUserName || 'کاربر مهمان';

      const created = await submitFeedbackReport({
        reportType,
        title: title.trim() || undefined,
        description: description.trim(),
        priority,
        targetCode: activeContext.targetCode,
        pageKey: activeContext.pageKey,
        pageTitle: activeContext.pageTitle,
        pageUrl: activeContext.pageUrl,
        moduleName: activeContext.moduleName,
        componentName: activeContext.componentName,
        sectionName: activeContext.sectionName,
        elementSelector: activeContext.elementSelector,
        elementTag: activeContext.elementTag,
        elementText: activeContext.elementText,
        elementRect: activeContext.elementRect,
        triggerMethod: activeTrigger,
        viewportWidth: activeContext.viewportWidth,
        viewportHeight: activeContext.viewportHeight,
        userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
        reporterUserId: currentUser?.id || currentUser?.phone || (isAdminArea ? 'admin' : 'guest'),
        reporterName: resolvedReporterName,
        reporterPhone: currentUser?.phone || '',
        reporterRole: isAdminArea ? 'admin_panel' : currentUser?.status || '',
        screenshotDataUrl: screenshot?.dataUrl || null,
        screenshotWidth: screenshot?.width,
        screenshotHeight: screenshot?.height,
      });

      setSubmittedTrackingCode(created.trackingCode);
      window.dispatchEvent(new CustomEvent('eshragh:feedback-created', { detail: created }));
      onNotify(
        'success',
        reportType === 'bug_fix' ? 'گزارش اشکال ثبت شد' : 'پیشنهاد شما ثبت شد',
        `کد پیگیری: ${created.trackingCode} — همراه با اسکرین‌شات و کد اختصاصی بخش در دیتابیس ذخیره شد.`
      );
    } catch (err) {
      onNotify(
        'error',
        'خطا در ارسال گزارش',
        err instanceof Error ? err.message : 'ثبت گزارش ناموفق بود.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const touchSecondsRemaining = touchIndicator
    ? Math.max(0, Math.ceil((TOUCH_HOLD_MS - touchIndicator.elapsedMs) / 1000))
    : 7;
  const touchProgressPct = touchIndicator
    ? Math.min(100, Math.round((touchIndicator.elapsedMs / TOUCH_HOLD_MS) * 100))
    : 0;

  return (
    <>
      {/* 7-Second Touch-Hold Visual Ring */}
      {touchIndicator && (
        <div
          data-feedback-ignore="true"
          className="fixed z-[190] pointer-events-none -translate-x-1/2 -translate-y-full"
          style={{
            left: Math.max(88, Math.min(window.innerWidth - 88, touchIndicator.x)),
            top: Math.max(76, touchIndicator.y - 24),
          }}
        >
          <div className="rounded-[12px] border border-brand-tertiary bg-brand-primary/95 px-3 py-2 text-center text-brand-surface shadow-xl backdrop-blur-sm space-y-1.5 min-w-[168px]">
            <div className="text-[11px] font-bold">
              منوی گزارش اشکال ({toPersianDigits(touchSecondsRemaining)} ثانیه)
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/20">
              <div
                className="h-full bg-brand-tertiary transition-all duration-100"
                style={{ width: `${touchProgressPct}%` }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Floating Right-Click / 7s Touch-Hold Context Menu */}
      {menu && (
        <div
          data-feedback-ignore="true"
          role="menu"
          aria-label="منوی گزارش اشکال و پیشنهاد"
          className="fixed z-[195] w-[272px] rounded-[14px] border border-ui-border-strong bg-brand-surface p-2 shadow-2xl animate-in fade-in zoom-in-95 duration-100"
          style={{ left: menu.x, top: menu.y }}
          onContextMenu={(e) => e.preventDefault()}
        >
          <div className="border-b border-ui-border px-2.5 pb-2 pt-1 mb-1.5 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-extrabold text-brand-primary">
                {menu.context.pageKey.startsWith('admin-')
                  ? 'گزارش اشکال پنل مدیریت'
                  : 'منوی گزارش و بازخورد'}
              </span>
              <span className="text-[10px] text-status-gray">
                {menu.triggerMethod === 'touch_hold_7s' ? 'لمس ۷ ثانیه‌ای' : 'کلیک راست'}
              </span>
            </div>
            <div
              dir="ltr"
              className="truncate rounded-[6px] bg-ui-subtle px-2 py-0.5 font-mono text-[10px] font-semibold text-brand-primary"
              title={menu.context.targetCode}
            >
              {menu.context.targetCode}
            </div>
            <div className="truncate text-[10px] text-status-gray">
              {menu.context.pageTitle} ← {menu.context.sectionName}
            </div>
          </div>

          <div className="space-y-1">
            <button
              type="button"
              role="menuitem"
              onClick={() => openReportModal('bug_fix')}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-xs font-bold text-red-700 hover:bg-red-50 transition-colors text-start"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-red-100 text-red-700">
                <Bug className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block">۱- رفع اشکال</span>
                <span className="block text-[10px] font-normal text-status-gray">
                  گزارش خطا، به‌هم‌ریختگی یا مشکل فنی
                </span>
              </span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => openReportModal('feature_request')}
              className="flex w-full items-center gap-2.5 rounded-[10px] px-3 py-2.5 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors text-start"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] bg-brand-tertiary/15 text-brand-tertiary">
                <Lightbulb className="h-4 w-4" />
              </span>
              <span className="min-w-0">
                <span className="block">۲- پیشنهاد افزودن</span>
                <span className="block text-[10px] font-normal text-status-gray">
                  پیشنهاد قابلیت یا بهبود جدید در این بخش
                </span>
              </span>
            </button>
          </div>
        </div>
      )}

      {/* Full Report Submission Modal */}
      {modalOpen && activeContext && (
        <div
          data-feedback-ignore="true"
          className="fixed inset-0 z-[200] flex items-center justify-center bg-brand-primary/50 p-3 sm:p-5 backdrop-blur-[2px]"
          role="dialog"
          aria-modal="true"
          aria-label="فرم ثبت گزارش اشکال یا پیشنهاد"
        >
          <div className="max-h-[92dvh] w-full max-w-xl overflow-y-auto rounded-[16px] border border-ui-border bg-brand-surface shadow-2xl">
            {/* Header */}
            <div className="sticky top-0 z-10 flex items-center justify-between border-b border-ui-border bg-brand-surface px-5 py-3.5">
              <div className="flex items-center gap-2">
                {reportType === 'bug_fix' ? (
                  <Bug className="h-5 w-5 text-red-600" />
                ) : (
                  <Lightbulb className="h-5 w-5 text-brand-tertiary" />
                )}
                <h2 className="text-sm sm:text-base font-extrabold text-brand-primary">
                  {reportType === 'bug_fix'
                    ? 'ثبت گزارش رفع اشکال'
                    : 'ثبت پیشنهاد افزودن قابلیت'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-subtle"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {submittedTrackingCode ? (
              <div className="p-6 text-center space-y-4">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
                  <CheckCircle2 className="h-7 w-7" />
                </div>
                <div className="space-y-1">
                  <h3 className="text-base font-extrabold text-brand-primary">
                    گزارش شما با موفقیت در دیتابیس ثبت شد
                  </h3>
                  <p className="text-xs text-status-gray leading-6">
                    اسکرین‌شات خودکار، لینک دقیق صفحه و کد اختصاصی بخش پیوست شد و در بخش
                    «گزارش اشکال و پیشنهادها» در داشبورد مدیریت قابل مشاهده است.
                  </p>
                </div>
                <div className="inline-flex items-center gap-2 rounded-[10px] border border-ui-border-strong bg-ui-primary-soft px-4 py-2 text-xs font-bold text-brand-primary">
                  <span>کد پیگیری:</span>
                  <code dir="ltr" className="font-mono text-sm">
                    {submittedTrackingCode}
                  </code>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(submittedTrackingCode)}
                    className="rounded p-1 hover:bg-brand-surface"
                    title="کپی کد پیگیری"
                  >
                    <Copy className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="pt-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="h-10 rounded-[10px] bg-brand-primary px-6 text-xs font-bold text-brand-surface"
                  >
                    بستن
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
                {/* Report Type Switcher */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setReportType('bug_fix');
                      setPriority('high');
                    }}
                    className={`flex items-center justify-center gap-2 rounded-[10px] border py-2.5 font-bold transition-colors ${
                      reportType === 'bug_fix'
                        ? 'border-red-500 bg-red-50 text-red-700'
                        : 'border-ui-border bg-brand-bg text-status-gray hover:text-brand-text'
                    }`}
                  >
                    <Bug className="h-4 w-4" />
                    <span>۱- رفع اشکال</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportType('feature_request');
                      setPriority('medium');
                    }}
                    className={`flex items-center justify-center gap-2 rounded-[10px] border py-2.5 font-bold transition-colors ${
                      reportType === 'feature_request'
                        ? 'border-brand-tertiary bg-ui-primary-soft text-brand-primary'
                        : 'border-ui-border bg-brand-bg text-status-gray hover:text-brand-text'
                    }`}
                  >
                    <Lightbulb className="h-4 w-4" />
                    <span>۲- پیشنهاد افزودن</span>
                  </button>
                </div>

                {/* Auto-Captured Target Code & Location Card */}
                <div className="rounded-[12px] border border-ui-border bg-ui-subtle/60 p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-brand-primary">
                      <MapPin className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>کد اختصاصی بخش (صفحه + ماژول + بخش)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleCopyCode(activeContext.targetCode)}
                      className="inline-flex items-center gap-1 rounded-[7px] border border-ui-border bg-brand-surface px-2 py-0.5 font-mono text-[11px] font-bold text-brand-primary hover:bg-ui-primary-soft"
                      dir="ltr"
                    >
                      <Copy className="h-3 w-3" />
                      <span>{activeContext.targetCode}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px] text-status-gray">
                    <div className="truncate">
                      <strong className="text-brand-text">صفحه:</strong> {activeContext.pageTitle}
                    </div>
                    <div className="truncate">
                      <strong className="text-brand-text">ماژول / کامپوننت:</strong>{' '}
                      <span dir="ltr" className="font-mono">
                        {activeContext.componentName}
                      </span>
                    </div>
                    <div className="truncate">
                      <strong className="text-brand-text">بخش انتخابی:</strong>{' '}
                      {activeContext.sectionName}
                    </div>
                    <div className="truncate" dir="ltr">
                      <strong className="text-brand-text">URL:</strong> {activeContext.pageUrl}
                    </div>
                  </div>
                </div>

                {/* Auto-Captured Screenshot Preview */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 font-bold text-brand-primary">
                      <Camera className="h-3.5 w-3.5 text-brand-tertiary" />
                      <span>اسکرین‌شات خودکار محل گزارش (با علامت‌گذاری بخش)</span>
                    </span>
                    <button
                      type="button"
                      disabled={capturingShot}
                      onClick={() => void handleRetakeScreenshot()}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-brand-tertiary hover:underline disabled:opacity-50"
                    >
                      <RefreshCw className={`h-3 w-3 ${capturingShot ? 'animate-spin' : ''}`} />
                      <span>ثبت مجدد</span>
                    </button>
                  </div>

                  {capturingShot ? (
                    <div className="flex h-36 items-center justify-center gap-2 rounded-[10px] border border-dashed border-ui-border-strong bg-brand-bg text-status-gray">
                      <Loader2 className="h-4 w-4 animate-spin text-brand-primary" />
                      <span>در حال ثبت خودکار اسکرین‌شات...</span>
                    </div>
                  ) : screenshot ? (
                    <div className="overflow-hidden rounded-[10px] border border-ui-border bg-slate-900/5">
                      <img
                        src={screenshot.dataUrl}
                        alt="اسکرین‌شات خودکار محل گزارش"
                        className="max-h-52 w-full object-contain bg-slate-100"
                      />
                    </div>
                  ) : (
                    <div className="rounded-[10px] border border-ui-border bg-ui-subtle p-3 text-[11px] text-status-gray">
                      اسکرین‌شات آماده نشد؛ می‌توانید «ثبت مجدد» را بزنید یا بدون تصویر ارسال کنید.
                    </div>
                  )}
                </div>

                {/* Title & Priority */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2 space-y-1">
                    <label className="block font-bold text-brand-primary">
                      عنوان کوتاه (اختیاری)
                    </label>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={
                        reportType === 'bug_fix'
                          ? 'مثلاً: دکمه ذخیره در این بخش کار نمی‌کند'
                          : 'مثلاً: افزودن فیلتر بر اساس استان در این بخش'
                      }
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-3 text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-bold text-brand-primary">اولویت</label>
                    <select
                      value={priority}
                      onChange={(e) => setPriority(e.target.value as FeedbackReportPriority)}
                      className="h-10 w-full rounded-[10px] border border-ui-border bg-brand-bg px-2.5 text-xs text-brand-text focus:border-brand-primary focus:outline-none"
                    >
                      <option value="low">کم</option>
                      <option value="medium">متوسط</option>
                      <option value="high">زیاد</option>
                      <option value="critical">بحرانی</option>
                    </select>
                  </div>
                </div>

                {/* Description */}
                <div className="space-y-1">
                  <label className="block font-bold text-brand-primary">
                    {reportType === 'bug_fix'
                      ? 'توضیح دقیق اشکال *'
                      : 'توضیح پیشنهاد افزودن *'}
                  </label>
                  <textarea
                    required
                    rows={4}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      reportType === 'bug_fix'
                        ? 'شرح دهید دقیقاً چه خطا یا مشکلی در این بخش مشاهده کردید و چه انتظاری داشتید...'
                        : 'شرح دهید چه قابلیتی به این بخش اضافه شود و چه کمکی به کاربر می‌کند...'
                    }
                    className="w-full rounded-[10px] border border-ui-border bg-brand-bg p-3 text-xs text-brand-text leading-6 focus:border-brand-primary focus:outline-none"
                  />
                </div>

                {/* Submit Footer */}
                <div className="flex items-center justify-end gap-2 border-t border-ui-border pt-3.5">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="h-10 rounded-[10px] border border-ui-border bg-brand-surface px-4 text-xs font-bold text-brand-text hover:bg-ui-subtle"
                  >
                    انصراف
                  </button>
                  <button
                    type="submit"
                    disabled={submitting || capturingShot}
                    className="inline-flex h-10 items-center gap-1.5 rounded-[10px] bg-brand-primary px-5 text-xs font-bold text-brand-surface hover:opacity-95 disabled:opacity-50"
                  >
                    {submitting ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span>ثبت و ارسال به داشبورد مدیریت</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
};
