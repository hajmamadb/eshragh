import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, RefreshCw, ShieldAlert, X } from 'lucide-react';
import { formatPhoneDisplay, toEnglishDigits, toPersianDigits } from '../../lib/normalization';
import {
  requestBaleApprovalStatus,
  OtpChannelPreference,
  requestOtp,
  verifyOtpCode,
} from '../../services/auth.service';
import { reportDiagnosticEvent } from '../../lib/diagnostics';

interface OtpCredentialRequestOptions extends CredentialRequestOptions {
  otp: { transport: string[] };
}

interface OtpVerificationModalProps {
  open: boolean;
  phone: string;
  title?: string;
  subtitle?: string;
  simulated?: boolean;
  channel?: OtpChannelPreference;
  channels?: {
    sms: 'sent' | 'simulated' | 'failed' | 'skipped';
    bale: 'sent' | 'failed' | 'not_linked' | 'skipped';
  };
  botUrl?: string | null;
  baleApprovalToken?: string;
  retryAfterSeconds?: number;
  onClose: () => void;
  onVerified: () => void;
}

export const OtpVerificationModal: React.FC<OtpVerificationModalProps> = ({
  open,
  phone,
  title = 'تأیید شماره تلفن همراه',
  subtitle,
  simulated = false,
  channel = 'both',
  channels,
  botUrl,
  baleApprovalToken,
  retryAfterSeconds,
  onClose,
  onVerified,
}) => {
  const [digits, setDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [secondsLeft, setSecondsLeft] = useState(60);
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [isSimulated, setIsSimulated] = useState(simulated);
  const [deliveryChannels, setDeliveryChannels] = useState(channels);
  const [activeBotUrl, setActiveBotUrl] = useState(botUrl);
  const [activeBaleApprovalToken, setActiveBaleApprovalToken] =
    useState(baleApprovalToken);
  const [baleApprovalExpired, setBaleApprovalExpired] = useState(false);
  const [baleApprovalConnectionIssue, setBaleApprovalConnectionIssue] =
    useState(false);
  const [smsAutofillAttempt, setSmsAutofillAttempt] = useState(0);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const finishedRef = useRef(false);
  const verificationInFlightRef = useRef(false);
  const lastAttemptedCodeRef = useRef('');
  const onVerifiedRef = useRef(onVerified);

  useEffect(() => {
    onVerifiedRef.current = onVerified;
  }, [onVerified]);

  useEffect(() => {
    if (!open) return;
    setDigits(['', '', '', '', '', '']);
    setSecondsLeft(
      retryAfterSeconds ??
        (channel === 'bale' ? 15 : channel === 'sms' ? 60 : 60)
    );
    setError(null);
    setIsSimulated(simulated);
    setDeliveryChannels(channels);
    setActiveBotUrl(botUrl);
    setActiveBaleApprovalToken(baleApprovalToken);
    setBaleApprovalExpired(false);
    setBaleApprovalConnectionIssue(false);
    setIsVerifying(false);
    finishedRef.current = false;
    verificationInFlightRef.current = false;
    lastAttemptedCodeRef.current = '';
    setSmsAutofillAttempt(0);
    const timer = setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [
    open,
    simulated,
    channels,
    botUrl,
    baleApprovalToken,
    channel,
    retryAfterSeconds,
  ]);

  useEffect(() => {
    if (!open || !activeBaleApprovalToken) return;
    let cancelled = false;
    let reportedFailure = false;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const pollApproval = async () => {
      const result = await requestBaleApprovalStatus(activeBaleApprovalToken);
      if (cancelled || finishedRef.current) return;
      if (!result.ok) {
        setBaleApprovalConnectionIssue(true);
        if (!reportedFailure) {
          reportDiagnosticEvent('auth.otp.bale_approval.poll_failed', {
            httpStatus: result.httpStatus,
            errorName: result.errorName,
          });
          reportedFailure = true;
        }
        timeout = setTimeout(() => void pollApproval(), 2000);
        return;
      }
      reportedFailure = false;
      setBaleApprovalConnectionIssue(false);
      if (result.status === 'approved') {
        finishedRef.current = true;
        setActiveBaleApprovalToken(undefined);
        reportDiagnosticEvent('auth.otp.bale_approval.succeeded');
        onVerifiedRef.current();
        return;
      }
      if (result.status === 'expired') {
        setActiveBaleApprovalToken(undefined);
        setBaleApprovalExpired(true);
        reportDiagnosticEvent('auth.otp.bale_approval.expired');
        return;
      }
      timeout = setTimeout(() => void pollApproval(), 2000);
    };
    void pollApproval();
    return () => {
      cancelled = true;
      if (timeout) clearTimeout(timeout);
    };
  }, [open, activeBaleApprovalToken]);

  useEffect(() => {
    if (
      !open ||
      channel === 'bale' ||
      (deliveryChannels && deliveryChannels.sms !== 'sent') ||
      !window.isSecureContext ||
      !('OTPCredential' in window) ||
      !navigator.credentials
    ) {
      return;
    }

    const controller = new AbortController();
    const request: OtpCredentialRequestOptions = {
      otp: { transport: ['sms'] },
      signal: controller.signal,
    };
    reportDiagnosticEvent('auth.otp.autofill.started');
    void navigator.credentials
      .get(request)
      .then((credential) => {
        if (!credential || !('code' in credential) || typeof credential.code !== 'string') {
          return;
        }
        const code = toEnglishDigits(credential.code).replace(/\D/g, '').slice(0, 6);
        if (code.length !== 6) return;
        lastAttemptedCodeRef.current = '';
        setDigits(Array.from({ length: 6 }, (_digit, index) => code[index]));
        setError(null);
        reportDiagnosticEvent('auth.otp.autofill.succeeded');
        inputRefs.current[5]?.focus();
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === 'AbortError') return;
        reportDiagnosticEvent('auth.otp.autofill.failed', {
          errorName: error instanceof Error ? error.name : 'OtpAutofillError',
        });
      });

    return () => controller.abort();
  }, [open, channel, deliveryChannels?.sms, smsAutofillAttempt]);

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
    lastAttemptedCodeRef.current = '';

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
    if (e.key === 'Backspace' || e.key === 'Delete') {
      lastAttemptedCodeRef.current = '';
    }
  };

  const verifyCompleteCode = useCallback(async () => {
    const code = digits.join('');
    if (
      code.length !== 6 ||
      finishedRef.current ||
      verificationInFlightRef.current ||
      lastAttemptedCodeRef.current === code
    ) {
      return;
    }

    lastAttemptedCodeRef.current = code;
    verificationInFlightRef.current = true;
    setIsVerifying(true);
    setError(null);
    try {
      const result = await verifyOtpCode(phone, code);
      if (!result.ok) {
        setError(result.message || 'کد تأیید معتبر نیست.');
        return;
      }
      if (finishedRef.current) return;
      finishedRef.current = true;
      onVerifiedRef.current();
    } catch (verificationError) {
      setError(
        verificationError instanceof Error
          ? verificationError.message
          : 'بررسی کد تأیید انجام نشد.'
      );
    } finally {
      verificationInFlightRef.current = false;
      setIsVerifying(false);
    }
  }, [digits, phone]);

  useEffect(() => {
    if (!open) return;
    if (digits.join('').length === 6) {
      void verifyCompleteCode();
    }
  }, [open, digits, verifyCompleteCode]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const code = digits.join('');
    if (code.length < 6) {
      setError('لطفاً هر ۶ رقم کد تأیید را وارد کنید.');
      return;
    }
    lastAttemptedCodeRef.current = '';
    void verifyCompleteCode();
  };

  const formatCountdown = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return toPersianDigits(`${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`);
  };

  const deliveryMessage = (() => {
    if (!deliveryChannels) return null;
    const { sms, bale } = deliveryChannels;
    if (sms === 'sent' && bale === 'skipped') return 'کد ورود از طریق پیامک ارسال شد.';
    if (sms === 'skipped' && bale === 'sent') return 'کد ورود از طریق ربات بله ارسال شد.';
    if (sms === 'sent' && bale === 'sent') return 'کد ورود از طریق پیامک و ربات بله ارسال شد.';
    if (sms === 'sent' && bale === 'not_linked') {
      return activeBotUrl
        ? 'کد پیامک شد؛ برای دریافت هم‌زمان در دفعات بعد، ربات بله را به شمارهٔ خود متصل کنید.'
        : 'کد پیامک شد؛ نام کاربری ربات بله در تنظیمات سرور موجود نیست.';
    }
    if (sms === 'sent' && bale === 'failed') {
      return 'کد پیامک شد، اما ارسال آن از طریق ربات بله ناموفق بود.';
    }
    if (sms === 'simulated' && bale === 'sent') {
      return 'کد از طریق ربات بله ارسال شد؛ سرویس پیامک در حالت شبیه‌سازی است.';
    }
    if (sms === 'simulated' && bale === 'failed') {
      return 'ارسال پیامک شبیه‌سازی شد و ارسال از طریق بله ناموفق بود.';
    }
    if (sms === 'simulated') {
      return activeBotUrl
        ? 'ارسال واقعی پیامک پیکربندی نشده است و ربات بله هنوز به این شماره متصل نیست؛ کد فقط در سرور نگه‌داری می‌شود.'
        : 'ارسال واقعی پیامک پیکربندی نشده است و نام کاربری ربات بله نیز در تنظیمات سرور موجود نیست.';
    }
    if (sms === 'failed' && bale === 'sent') {
      return 'کد از طریق ربات بله ارسال شد، اما ارسال پیامک ناموفق بود.';
    }
    return 'ارسال پیامک انجام نشد.';
  })();

  const handleResend = async () => {
    setError(null);
    setIsResending(true);
    const result = await requestOtp(phone, channel);
    setIsResending(false);
    if (!result.ok) {
      if (
        typeof result.retryAfterSeconds === 'number' &&
        result.retryAfterSeconds > 0
      ) {
        setError(null);
        setSecondsLeft(result.retryAfterSeconds);
        return;
      }
      setError(result.message || 'ارسال دوباره کد انجام نشد.');
      return;
    }
    setDeliveryChannels(result.channels);
    setActiveBotUrl(result.botUrl);
    setActiveBaleApprovalToken(result.baleApprovalToken);
    setBaleApprovalExpired(false);
    setBaleApprovalConnectionIssue(false);
    setIsSimulated(result.delivery === 'simulated');
    setSecondsLeft(channel === 'bale' ? 15 : channel === 'sms' ? 60 : 60);
    setDigits(['', '', '', '', '', '']);
    verificationInFlightRef.current = false;
    lastAttemptedCodeRef.current = '';
    setSmsAutofillAttempt((attempt) => attempt + 1);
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
                  کد شش‌رقمی این درخواست برای شمارهٔ{' '}
                  <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                    {formatPhoneDisplay(phone)}
                  </bdi>{' '}
                  است.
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

        {deliveryMessage && (
          <div className="mt-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs text-brand-text">
            <p>{deliveryMessage}</p>
            {deliveryChannels?.bale === 'not_linked' && activeBotUrl && (
              <a
                href={activeBotUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex min-h-[40px] items-center font-bold text-brand-primary underline"
              >
                اتصال ربات بله برای دریافت هم‌زمان کد
              </a>
            )}
          </div>
        )}
        {activeBaleApprovalToken && (
          <div className="mt-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs leading-5 text-brand-text">
            <p>
              اگر ورود را خودتان آغاز کرده‌اید، دکمهٔ تأیید را در گفت‌وگوی ربات بله بزنید؛
              این صفحه پس از تأیید خودکار ادامه می‌یابد. اگر درخواست را آغاز نکرده‌اید،
              آن را تأیید نکنید.
            </p>
            {activeBotUrl ? (
              <a
                href={activeBotUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-flex min-h-[40px] items-center font-bold text-brand-primary underline"
              >
                باز کردن ربات بله برای تأیید
              </a>
            ) : (
              <p className="mt-2 text-status-gray">
                پیوند ربات بله در تنظیمات سرور موجود نیست؛ کد را به‌صورت دستی وارد کنید.
              </p>
            )}
          </div>
        )}
        {baleApprovalExpired && (
          <p role="status" className="mt-3 text-xs text-status-gray">
            درخواست تأیید بله منقضی شد؛ می‌توانید کد را دستی وارد یا دوباره درخواست کنید.
          </p>
        )}
        {baleApprovalConnectionIssue && activeBaleApprovalToken && (
          <p role="status" className="mt-3 text-xs text-status-gray">
            ارتباط برای بررسی تأیید بله برقرار نشد؛ تلاش دوباره ادامه دارد و می‌توانید کد را دستی وارد کنید.
          </p>
        )}
        <p className="mt-3 text-[11px] leading-5 text-status-gray">
          کد پیامکی در مرورگرهای پشتیبان خودکار وارد می‌شود. در بله می‌توانید کد را دستی
          وارد کنید یا فقط اگر خودتان درخواست ورود داده‌اید، دکمهٔ تأیید را بزنید.
        </p>
        {isSimulated && !deliveryChannels && (
          <div className="mt-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs text-brand-text">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-1 h-4 w-4 shrink-0 text-status-blue" />
              <p>هیچ‌یک از کانال‌ها ارسال واقعی را تأیید نکردند؛ کد این درخواست فقط در سرور نگهداری می‌شود.</p>
            </div>
          </div>
        )}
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
                autoComplete={index === 0 ? 'one-time-code' : 'off'}
                maxLength={6}
                value={digit ? toPersianDigits(digit) : ''}
                onChange={(e) => handleDigitChange(index, e.target.value)}
                onPaste={(e) => {
                  const pasted = toEnglishDigits(e.clipboardData.getData('text')).replace(/\D/g, '');
                  if (!pasted) return;
                  e.preventDefault();
                  lastAttemptedCodeRef.current = '';
                  setError(null);
                  setDigits(Array.from({ length: 6 }, (_, i) => pasted[i] || ''));
                  inputRefs.current[Math.min(pasted.length, 5)]?.focus();
                }}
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
                ارسال مجدد تا <bdi dir="ltr">{formatCountdown(secondsLeft)}</bdi> دیگر
              </span>
            ) : (
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={isResending}
                className="inline-flex min-h-[44px] items-center gap-1.5 font-bold text-brand-primary"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isResending ? 'animate-spin' : ''}`} />
                <span>{isResending ? 'در حال ارسال' : 'ارسال مجدد'}</span>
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
            disabled={isVerifying}
            className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:cursor-not-allowed disabled:opacity-60"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>تأیید و ورود به داشبورد</span>
          </button>
        </form>
      </div>
    </div>
  );
};
