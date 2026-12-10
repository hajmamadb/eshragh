import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  FileText,
  Image as ImageIcon,
  Link2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  detectPlatformFromUrl,
  normalizeSafeHttpUrl,
} from '../../lib/validation';
import {
  LocalMediaAttachmentDraft,
  QuickActivityDraft,
} from '../../types/activity';
import { UserProfile } from '../../types/user';
import {
  formatSizeLabel,
  getMediaCategoryLabel,
  readLocalMediaAttachment,
  renderMediaCategoryIcon,
  renderPlatformIcon,
} from '../activity-registration/LinkActivityIntroSection';

interface FirstStepActivityCardProps {
  user: UserProfile | null;
  onStartActivity: (draft: QuickActivityDraft) => void;
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const FirstStepActivityCard: React.FC<FirstStepActivityCardProps> = ({
  user,
  onStartActivity,
  onNotify,
}) => {
  const [description, setDescription] = useState('');
  const [link, setLink] = useState('');
  const [attachments, setAttachments] = useState<LocalMediaAttachmentDraft[]>([]);
  const [coverImageDataUrl, setCoverImageDataUrl] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(6);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (isFormOpen) return;

    const countdownInterval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const openTimer = window.setTimeout(() => {
      setIsFormOpen(true);
    }, 6000);

    return () => {
      window.clearInterval(countdownInterval);
      window.clearTimeout(openTimer);
    };
  }, [isFormOpen]);

  const firstName = user?.firstName?.trim();
  const hasPersonalName =
    Boolean(firstName) &&
    firstName !== 'کاربر' &&
    firstName !== 'کنشگر' &&
    firstName !== 'مهمان';
  const welcomeTitle = hasPersonalName
    ? `${firstName} عزیز، به اشراق خوش آمدید!`
    : 'به شبکه اشراق خوش آمدید!';

  const trimmedLink = link.trim();
  const safeLink = trimmedLink ? normalizeSafeHttpUrl(trimmedLink) : null;
  const detectedPlatform = trimmedLink ? detectPlatformFromUrl(trimmedLink) : null;
  const isLinkValid = trimmedLink ? Boolean(safeLink) : true;

  const handleCoverSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      onNotify('error', 'لطفاً یک فایل تصویری معتبر انتخاب کنید');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const src = typeof reader.result === 'string' ? reader.result : null;
      if (!src) return;
      const img = new Image();
      img.onload = () => {
        const maxWidth = 720;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          try {
            setCoverImageDataUrl(canvas.toDataURL('image/jpeg', 0.82));
          } catch {
            setCoverImageDataUrl(src);
          }
        } else {
          setCoverImageDataUrl(src);
        }
        setErrorMsg(null);
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  };

  const handleFilesSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;

    setErrorMsg(null);
    const remainingSlots = Math.max(0, 6 - attachments.length);
    if (remainingSlots === 0) {
      onNotify('info', 'حداکثر ۶ فایل قابل بارگذاری است');
      return;
    }

    const picked = files.slice(0, remainingSlots);
    const parsedList = await Promise.all(picked.map((file) => readLocalMediaAttachment(file)));
    setAttachments((prev) => [...prev, ...parsedList]);
  };

  const handleRemoveAttachment = (attId: string) => {
    setAttachments((prev) => prev.filter((item) => item.id !== attId));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const hasDescription = description.trim().length > 0;
    const hasLink = trimmedLink.length > 0;
    const hasAttachments = attachments.length > 0;
    const hasCover = Boolean(coverImageDataUrl);

    if (!hasDescription && !hasLink && !hasAttachments && !hasCover) {
      setErrorMsg('برای شروع، حداقل توضیح، لینک یا یک فایل و تصویر شاخص بارگذاری کنید.');
      return;
    }

    if (hasLink && !safeLink) {
      setErrorMsg('نشانی لینک معتبر نیست. لطفاً آدرس کامل (مثلاً https://eitaa.com/...) وارد کنید.');
      return;
    }

    if (!hasLink && !hasAttachments && !hasCover && description.trim().length < 10) {
      setErrorMsg('برای شروع تحلیل همیار هوشمند، توضیح فعالیت را حداقل ۱۰ کاراکتر بنویسید یا یک لینک و فایل اضافه کنید.');
      return;
    }

    onStartActivity({
      id: `quick-draft-${Date.now()}`,
      description: description.trim(),
      link: safeLink || '',
      attachments,
      coverImageDataUrl: coverImageDataUrl || undefined,
      autoAnalyze: true,
    });
  };

  return (
    <section
      aria-labelledby="dashboard-first-step-heading"
      className="relative overflow-hidden rounded-[16px] border-2 border-brand-primary/25 bg-brand-surface shadow-[0_14px_34px_rgba(8,10,79,0.12)] motion-enter"
    >
      {/* Hero Attention Header with Corner "گام اول" Tag */}
      <div className="relative overflow-hidden bg-brand-gradient px-4 pt-5 pb-4 text-brand-surface">
        {/* Subtle Decorative Geometric Depth */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-10 -start-10 h-28 w-28 rounded-full bg-brand-surface/10"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-8 start-16 h-20 w-20 rounded-full bg-brand-gold-light/15"
        />

        {/* Corner Keyword: گام اول */}
        <div className="absolute top-0 end-0 rounded-es-[14px] bg-brand-gold-light px-3.5 py-1.5 text-xs font-bold text-brand-primary shadow-sm">
          گام اول
        </div>

        <div className="relative space-y-1.5 pe-20">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-brand-gold-light">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span>شروع معرفی در اشراق</span>
          </div>

          <h2
            id="dashboard-first-step-heading"
            className="text-base font-bold leading-snug text-brand-surface"
          >
            {welcomeTitle}
          </h2>

          <p className="text-xs font-normal leading-6 text-brand-surface/90">
            ما منتظریم تا با اولین فعالیت، شما و توانمندی‌های رسانه‌ای‌تان را بیشتر بشناسیم.
          </p>

          {!isFormOpen && (
            <div className="pt-2 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(true)}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] bg-brand-surface px-4 text-xs font-bold text-brand-primary shadow-sm hover:bg-brand-bg active:scale-[0.98] transition-all duration-200"
              >
                <CheckCircle2 className="h-4 w-4 text-brand-tertiary shrink-0" />
                <span>متوجه شدم</span>
              </button>

              <span className="text-[11px] font-medium text-brand-surface/85 tabular-nums">
                باز شدن خودکار تا {toPersianDigits(secondsLeft)} ثانیه
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Concise 3-Field Quick Activity Registration Form (Slides down after 6s or "متوجه شدم") */}
      <div
        aria-hidden={!isFormOpen}
        className={`grid transition-[grid-template-rows,opacity] duration-500 ease-out ${
          isFormOpen
            ? 'grid-rows-[1fr] opacity-100 visible'
            : 'grid-rows-[0fr] opacity-0 invisible pointer-events-none'
        }`}
      >
        <div className="overflow-hidden">
          <form onSubmit={handleSubmit} className="space-y-3.5 p-4">
        {/* Field 1: توضیح */}
        <div className="space-y-1.5">
          <label
            htmlFor="dashboard-quick-description"
            className="flex items-center gap-1.5 text-xs font-bold text-brand-primary"
          >
            <FileText className="h-3.5 w-3.5 text-brand-tertiary" />
            <span>توضیح</span>
          </label>
          <textarea
            id="dashboard-quick-description"
            rows={3}
            value={description}
            onChange={(e) => {
              setDescription(e.target.value);
              setErrorMsg(null);
            }}
            placeholder="به‌طور خلاصه درباره فعالیت، نقش رسانه‌ای و محتوایی که تولید یا منتشر می‌کنید بنویسید..."
            className="w-full rounded-[12px] border border-ui-border-strong bg-ui-subtle/50 p-3 text-xs text-brand-text placeholder:text-status-gray/70 focus:bg-brand-surface transition-colors"
          />
        </div>

        {/* Field 2: لینک */}
        <div className="space-y-1.5">
          <label
            htmlFor="dashboard-quick-link"
            className="flex items-center gap-1.5 text-xs font-bold text-brand-primary"
          >
            <Link2 className="h-3.5 w-3.5 text-brand-tertiary" />
            <span>لینک</span>
          </label>
          <input
            id="dashboard-quick-link"
            type="text"
            dir="ltr"
            value={link}
            onChange={(e) => {
              setLink(e.target.value);
              setErrorMsg(null);
            }}
            placeholder="https://eitaa.com/channel یا t.me/page"
            className={`min-h-[48px] w-full rounded-[12px] border bg-ui-subtle/50 px-3 text-end text-xs text-brand-text placeholder:text-status-gray/70 focus:bg-brand-surface transition-colors ${
              !isLinkValid ? 'border-status-red' : 'border-ui-border-strong'
            }`}
          />
          {detectedPlatform && isLinkValid && (
            <div className="flex items-center justify-between px-1 text-[11px] text-brand-primary">
              <span className="inline-flex items-center gap-1 font-bold">
                {renderPlatformIcon(detectedPlatform.platform, 'h-3.5 w-3.5 text-brand-tertiary')}
                <span>{detectedPlatform.platformLabel}</span>
              </span>
              <bdi dir="ltr" className="truncate max-w-[180px] text-status-gray">
                {detectedPlatform.handleOrDomain}
              </bdi>
            </div>
          )}
        </div>

        {/* Field 3: پیوست و تصویر شاخص */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-bold text-brand-primary">
              <Upload className="h-3.5 w-3.5 text-brand-tertiary" />
              <span>پیوست و تصویر شاخص</span>
            </span>
            {attachments.length > 0 && (
              <bdi dir="ltr" className="text-[11px] font-medium text-status-gray tabular-nums">
                {toPersianDigits(attachments.length)} / {toPersianDigits(6)}
              </bdi>
            )}
          </div>

          <input
            ref={coverInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverSelected}
            className="sr-only"
            aria-label="انتخاب تصویر شاخص فعالیت"
          />

          {coverImageDataUrl ? (
            <div className="flex items-center gap-2 rounded-[10px] border border-brand-primary/25 bg-ui-subtle p-2">
              <img
                src={coverImageDataUrl}
                alt="تصویر شاخص"
                className="h-10 w-14 shrink-0 rounded-[6px] object-cover border border-ui-border"
              />
              <span className="min-w-0 flex-1 text-xs font-bold text-brand-primary truncate">
                تصویر شاخص انتخاب شد
              </span>
              <button
                type="button"
                onClick={() => setCoverImageDataUrl(null)}
                aria-label="حذف تصویر شاخص"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] text-status-gray hover:text-status-red"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => coverInputRef.current?.click()}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors"
            >
              <ImageIcon className="h-4 w-4 text-brand-gold" />
              <span>تصویر شاخص فعالیت (اختیاری)</span>
            </button>
          )}

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.ppt,.pptx,.txt"
            onChange={handleFilesSelected}
            className="sr-only"
            aria-label="بارگذاری فایل نمونه‌کار یا مستند فعالیت"
          />

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={attachments.length >= 6}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-dashed border-brand-primary/40 bg-ui-primary-soft/55 px-3 text-xs font-bold text-brand-primary hover:bg-ui-primary-soft transition-colors duration-200 disabled:opacity-50"
          >
            <Upload className="h-4 w-4 text-brand-tertiary" />
            <span>بارگذاری نمونه‌کار یا فایل (تصویر، ویدئو، صوت، سند)</span>
          </button>

          {attachments.length > 0 && (
            <div className="space-y-1.5">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center gap-2 rounded-[10px] border border-ui-border bg-ui-subtle p-2"
                >
                  {att.thumbnailDataUrl ? (
                    <img
                      src={att.thumbnailDataUrl}
                      alt={att.name}
                      className="h-9 w-9 shrink-0 rounded-[8px] border border-ui-border object-cover"
                    />
                  ) : (
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] bg-ui-primary-soft text-brand-primary">
                      {renderMediaCategoryIcon(att.category, 'h-4 w-4')}
                    </span>
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-xs font-bold text-brand-primary">{att.name}</div>
                    <div className="truncate text-[11px] text-status-gray">
                      {getMediaCategoryLabel(att.category)} · {formatSizeLabel(att.sizeKb)}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveAttachment(att.id)}
                    aria-label={`حذف ${att.name}`}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[8px] text-status-gray hover:bg-ui-red-soft hover:text-status-red transition-colors"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Inline Error Message */}
        {errorMsg && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-[10px] border border-status-red/35 bg-ui-red-soft p-2.5 text-xs font-medium text-status-red"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Primary CTA: ایجاد فعالیت */}
        <button
          type="submit"
          className="flex min-h-[50px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface shadow-sm hover:opacity-95 active:scale-[0.99] transition-all duration-200"
        >
          <span>ایجاد فعالیت</span>
          <ArrowLeft className="h-4 w-4" />
        </button>
          </form>
        </div>
      </div>
    </section>
  );
};
