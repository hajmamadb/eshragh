import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Landmark,
  Loader2,
  Send,
  ShieldAlert,
  X,
} from 'lucide-react';
import { toPersianDigits } from '../../lib/normalization';
import {
  IRAN_MOBILE_LENGTH,
  IRAN_NATIONAL_CODE_LENGTH,
  sanitizeDigitsOnly,
  validateIdentifier,
  validateIranianMobile,
} from '../../lib/validation';
import {
  loginWithExternalGatewayMock,
  verifyShahkarBackend,
} from '../../services/auth.service';
import { AuthSession, ExternalAuthProvider } from '../../types/user';

interface SsoGatewayModalProps {
  provider: ExternalAuthProvider | null;
  onClose: () => void;
  onSuccess: (session: AuthSession, message: string) => void;
}

const PROVIDER_META: Record<
  ExternalAuthProvider,
  {
    title: string;
    subtitle: string;
    Icon: React.ElementType;
    ctaLabel: string;
  }
> = {
  howzeh_sso: {
    title: 'ورود با مرکز خدمات حوزه‌های علمیه',
    subtitle: 'اتصال شبیه‌سازی‌شده به سامانه احراز هویت سخا / مرکز خدمات حوزه',
    Icon: BookOpen,
    ctaLabel: 'تطبیق شاهکار و ورود',
  },
  gov_sso: {
    title: 'ورود با درگاه یکپارچه دولت',
    subtitle: 'اتصال شبیه‌سازی‌شده به پنجره ملی خدمات دولت هوشمند',
    Icon: Landmark,
    ctaLabel: 'تطبیق شاهکار و ورود',
  },
  eitaa_sso: {
    title: 'ورود با پیام‌رسان ایتا',
    subtitle: 'احراز هویت سریع از طریق حساب پیام‌رسان ایتا',
    Icon: Send,
    ctaLabel: 'تطبیق شاهکار و ورود',
  },
};

export const SsoGatewayModal: React.FC<SsoGatewayModalProps> = ({
  provider,
  onClose,
  onSuccess,
}) => {
  const [nationalCode, setNationalCode] = useState('0013520849');
  const [phone, setPhone] = useState('09123456789');
  const [error, setError] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);

  useEffect(() => {
    if (!provider) return;
    setError(null);
    setIsVerifying(false);
  }, [provider]);

  if (!provider) return null;

  const meta = PROVIDER_META[provider];
  const Icon = meta.Icon;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const idErr = validateIdentifier('iranian', nationalCode);
    if (idErr) {
      setError(idErr);
      return;
    }
    const phoneErr = validateIranianMobile(phone);
    if (phoneErr) {
      setError(phoneErr);
      return;
    }

    setIsVerifying(true);
    const shahkar = await verifyShahkarBackend({
      nationality: 'iranian',
      identifier: nationalCode,
      phone,
    });
    setIsVerifying(false);

    if (!shahkar.matched) {
      setError(shahkar.message);
      return;
    }

    const session = loginWithExternalGatewayMock(provider, nationalCode, phone, {
      trackingId: shahkar.trackingId,
      mode: shahkar.mode,
    });
    onSuccess(session, `${meta.title} پس از تطبیق شاهکار با موفقیت انجام شد.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sso-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="motion-modal max-h-[85dvh] w-full max-w-[418px] overflow-y-auto rounded-[20px] border border-ui-border bg-brand-surface p-5 shadow-2xl">

        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-ui-primary-soft text-brand-primary">
              <Icon className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 id="sso-modal-title" className="text-sm font-bold text-brand-primary">
                {meta.title}
              </h2>
              <p className="mt-0.5 text-xs font-normal text-status-gray">
                {meta.subtitle}
              </p>
            </div>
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

        <div className="mt-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs font-normal text-brand-text">
          <div className="flex items-start gap-2">
            <ShieldAlert className="mt-1 h-4 w-4 shrink-0 text-status-blue" />
            <p>
              تطبیق کد ملی ۱۰ رقمی و شماره همراه ۱۱ رقمی در بکند از طریق سامانه شاهکار بررسی
              می‌گردد.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label
                htmlFor="sso-national-code"
                className="text-xs font-bold text-brand-primary"
              >
                کد ملی (۱۰ رقمی)
              </label>
              <bdi dir="ltr" className="text-xs text-status-gray tabular-nums">
                {toPersianDigits(nationalCode.length)} /{' '}
                {toPersianDigits(IRAN_NATIONAL_CODE_LENGTH)}
              </bdi>
            </div>
            <input
              id="sso-national-code"
              type="text"
              inputMode="numeric"
              maxLength={IRAN_NATIONAL_CODE_LENGTH}
              dir="ltr"
              value={nationalCode}
              onChange={(e) => {
                setNationalCode(
                  sanitizeDigitsOnly(e.target.value, IRAN_NATIONAL_CODE_LENGTH)
                );
                setError(null);
              }}
              placeholder="0013520849"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3.5 text-end text-sm text-brand-text tabular-nums"
            />
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="sso-phone" className="text-xs font-bold text-brand-primary">
                شماره تلفن همراه (۱۱ رقمی)
              </label>
              <bdi dir="ltr" className="text-xs text-status-gray tabular-nums">
                {toPersianDigits(phone.length)} / {toPersianDigits(IRAN_MOBILE_LENGTH)}
              </bdi>
            </div>
            <input
              id="sso-phone"
              type="tel"
              inputMode="numeric"
              maxLength={IRAN_MOBILE_LENGTH}
              dir="ltr"
              value={phone}
              onChange={(e) => {
                setPhone(sanitizeDigitsOnly(e.target.value, IRAN_MOBILE_LENGTH));
                setError(null);
              }}
              placeholder="09123456789"
              className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3.5 text-end text-sm text-brand-text tabular-nums"
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 py-2.5 text-xs font-medium text-status-red"
            >
              <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isVerifying}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
          >
            {isVerifying ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>در حال استعلام شاهکار...</span>
              </>
            ) : (
              <>
                <CheckCircle2 className="h-4 w-4" />
                <span>{meta.ctaLabel}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
};
