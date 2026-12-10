import React, { useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { formatPhoneDisplay, toEnglishDigits, toPersianDigits } from '../../lib/normalization';
import { PROTOTYPE_MOCK_OTP } from '../../services/auth.service';

interface OtpVerificationModalProps {
  open: boolean;
  phone: string;
  title?: string;
  subtitle?: string;
  onClose: () => void;
  onVerified: () => void;
}

export const OtpVerificationModal: React.FC<OtpVerificationModalProps> = ({
  open,
  phone,
  title = 'تأیید شماره تلفن همراه',
  subtitle,
  onClose,
  onVerified,
}) => {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [secondsLeft, setSecondsLeft] = useState(120);
  const [error, setError] = useState<string | null>(null);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    setDigits(['', '', '', '', '', '']);
    setSecondsLeft(120);
    setError(null);
    const timer = setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [open]);

  useEffect(() => {
    if (!open || secondsLeft <= 0) return;
    const interval = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [open, secondsLeft]);

  if (!open) return null;

  const handleDigitChange = (index: number, raw: string) => {
    const cleaned = toEnglishDigits(raw).replace(/\D/g, '');
    setError(null);

    if (cleaned.length > 1) {
      const next = [...digits];
      for (let i = 0; i < 6; i++) {
        next[i] = cleaned[i] || '';
      }
      setDigits(next);
      const focusIdx = Math.min(cleaned.length, 5);
      inputRefs.current[focusIdx]?.focus();
      return;
    }

    const next = [...digits];
    next[index] = cleaned;
    setDigits(next);
    if (cleaned && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < 6) {
      setError('لطفاً هر ۶ رقم کد تأیید را وارد کنید.');
      return;
    }
    if (code !== PROTOTYPE_MOCK_OTP) {
      setError(
        `کد واردشده نادرست است. کد آزمایشی ${toPersianDigits(
          PROTOTYPE_MOCK_OTP
        )} را وارد کنید.`
      );
      return;
    }
    onVerified();
  };

  const handleFillTestCode = () => {
    setDigits(PROTOTYPE_MOCK_OTP.split(''));
    setError(null);
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return toPersianDigits(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="otp-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-5 shadow-2xl">

        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 id="otp-modal-title" className="text-base font-bold text-brand-primary">
              {title}
            </h2>
            <p className="mt-1 text-xs font-normal text-status-gray">
              {subtitle || (
                <>
                  کد شش‌رقمی برای شماره{' '}
                  <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                    {formatPhoneDisplay(phone)}
                  </bdi>{' '}
                  شبیه‌سازی شد.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs text-brand-text">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-1 h-4 w-4 shrink-0 text-status-blue" />
            <div className="space-y-1">
              <p className="font-bold text-brand-primary">احراز هویت شبیه‌سازی‌شده</p>
              <p className="font-normal">
                برای ادامه از کد آزمایشی{' '}
                <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                  {toPersianDigits(PROTOTYPE_MOCK_OTP)}
                </bdi>{' '}
                استفاده کنید.
              </p>
              <button
                type="button"
                onClick={handleFillTestCode}
                className="min-h-[36px] text-xs font-bold text-brand-primary underline underline-offset-4"
              >
                درج خودکار کد آزمایشی
              </button>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4">
          <label className="block text-xs font-bold text-brand-primary mb-2">
            کد شش‌رقمی تأیید
          </label>
          <div dir="ltr" className="grid grid-cols-6 gap-2">
            {digits.map((digit, index) => (
              <input
                key={index}
                ref={(el) => {
                  inputRefs.current[index] = el;
                }}
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={digit ? toPersianDigits(digit) : ''}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onKeyDown={(e) => handleKeyDown(index, e)}
                aria-label={`رقم ${toPersianDigits(index + 1)} کد تأیید`}
                className={`h-12 w-full rounded-[12px] border text-center text-base font-bold tabular-nums transition-colors duration-200 ${
                  error
                    ? 'border-status-red bg-ui-red-soft text-brand-text'
                    : digit
                    ? 'border-brand-primary bg-ui-primary-soft text-brand-primary'
                    : 'border-ui-border-strong bg-brand-surface text-brand-text'
                }`}
              />
            ))}
          </div>

          {error && (
            <div
              role="alert"
              className="mt-3 flex items-center gap-1.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="mt-4 flex items-center justify-between text-xs text-status-gray">
            {secondsLeft > 0 ? (
              <span className="tabular-nums">
                ارسال مجدد تا <bdi dir="ltr">{formatCountdown(secondsLeft)}</bdi>
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setSecondsLeft(120);
                  setError(null);
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 font-bold text-brand-primary"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                <span>ارسال مجدد</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] font-medium text-status-gray hover:text-brand-primary"
            >
              تغییر شماره همراه
            </button>
          </div>

          <button
            type="submit"
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>تأیید و ورود به داشبورد</span>
          </button>
        </form>
      </div>
    </div>
  );
};
