import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Loader2,
  ShieldCheck,
  X,
} from 'lucide-react';
import { D4StatusChip } from '../../components/ui/StatusBadge';
import { toPersianDigits } from '../../lib/normalization';
import {
  issueEnvironmentChallengeBackend,
  verifyEnvironmentBackend,
} from '../../services/activity.service';
import {
  ActivityEnvironmentItem,
  PlatformChannelType,
  ProfileActivityCard,
  VerificationMethod,
} from '../../types/activity';
import { renderPlatformIcon } from './LinkActivityIntroSection';

interface EnvironmentVerificationModalProps {
  card: ProfileActivityCard;
  initialEnvironmentId?: string;
  onVerified: (
    cardId: string,
    environmentId: string,
    method: VerificationMethod,
    verifiedAt: string
  ) => void;
  onClose: () => void;
}

interface MethodOption {
  id: VerificationMethod;
  title: string;
  subtitle: string;
  getInstruction: (code: string, handleOrDomain: string) => string;
  getSnippet: (code: string) => string;
}

function getMethodsForPlatform(platform: PlatformChannelType): MethodOption[] {
  if (platform === 'website') {
    return [
      {
        id: 'meta_tag',
        title: 'درج متاتگ HTML در صفحه اصلی وب‌سایت',
        subtitle: 'قرار دادن تگ تأیید مالکیت درون بخش head سایت',
        getInstruction: (_code, domain) =>
          `تگ زیر را در بخش head صفحه اصلی دامنه ${domain} قرار دهید و سپس بررسی مالکیت را بزنید.`,
        getSnippet: (code) => `<meta name="eshragh-verify" content="${code}" />`,
      },
      {
        id: 'dns_or_file',
        title: 'قرار دادن فایل متنی یا رکورد TXT دامنه',
        subtitle: 'ایجاد فایل /.well-known/eshragh-verify.txt روی هاست',
        getInstruction: (_code, domain) =>
          `مقدار زیر را در فایل /.well-known/eshragh-verify.txt روی دامنه ${domain} ذخیره کنید.`,
        getSnippet: (code) => `eshragh-site-verification=${code}`,
      },
    ];
  }

  return [
    {
      id: 'bio_code',
      title: 'درج موقت کد یکتا در بیوگرافی کانال/صفحه',
      subtitle: 'سریع‌ترین روش؛ پس از احراز می‌توانید کد را حذف کنید',
      getInstruction: (_code, handle) =>
        `کد زیر را به‌صورت موقت در توضیحات (بیوگرافی) ${handle} قرار دهید و دکمه بررسی را بزنید.`,
      getSnippet: (code) => `کد احراز اشراق: ${code}`,
    },
    {
      id: 'bot_message',
      title: 'تأیید از طریق بازو / ربات رسمی اشراق',
      subtitle: 'ارسال کد یکتا از حساب مدیر کانال به بازوی رسمی اشراق',
      getInstruction: (_code, handle) =>
        `با حساب مدیر ${handle} کد زیر را به @eshragh_verify_bot ارسال کرده و سپس بررسی را اجرا نمایید.`,
      getSnippet: (code) => `/verify ${code}`,
    },
  ];
}

export const EnvironmentVerificationModal: React.FC<
  EnvironmentVerificationModalProps
> = ({ card, initialEnvironmentId, onVerified, onClose }) => {
  const defaultEnvId = useMemo(() => {
    if (
      initialEnvironmentId &&
      card.environments.some((e) => e.id === initialEnvironmentId)
    ) {
      return initialEnvironmentId;
    }
    const firstUnverified = card.environments.find(
      (e) => e.verificationStatus !== 'verified'
    );
    return firstUnverified?.id || card.environments[0]?.id || '';
  }, [card.environments, initialEnvironmentId]);

  const [activeEnvId, setActiveEnvId] = useState<string>(defaultEnvId);
  const activeEnv: ActivityEnvironmentItem | undefined = useMemo(
    () => card.environments.find((e) => e.id === activeEnvId) || card.environments[0],
    [card.environments, activeEnvId]
  );

  const methodOptions = useMemo(
    () => getMethodsForPlatform(activeEnv?.platform || 'other'),
    [activeEnv?.platform]
  );

  const [selectedMethod, setSelectedMethod] = useState<VerificationMethod>(
    methodOptions[0].id
  );
  const [confirmedPlacement, setConfirmedPlacement] = useState(false);
  const [copied, setCopied] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [serverCode, setServerCode] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    setSelectedMethod(methodOptions[0].id);
    setConfirmedPlacement(false);
    setCopied(false);
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [activeEnvId, methodOptions]);

  useEffect(() => {
    if (!activeEnv) return;
    let cancelled = false;
    void issueEnvironmentChallengeBackend({
      url: activeEnv.url,
      platform: activeEnv.platform,
      method: selectedMethod,
    }).then((res) => {
      if (cancelled) return;
      if (res.ok) {
        setServerCode(res.verificationCode);
      } else {
        setServerCode('');
        setErrorMsg(res.message);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeEnv?.url, activeEnv?.platform, selectedMethod]);

  if (!activeEnv) return null;

  const effectiveCode = serverCode || activeEnv.verificationCode;
  const currentMethodObj =
    methodOptions.find((m) => m.id === selectedMethod) || methodOptions[0];
  const snippet = currentMethodObj.getSnippet(effectiveCode);
  const instruction = currentMethodObj.getInstruction(
    effectiveCode,
    activeEnv.handleOrDomain
  );

  const remainingUnverified = card.environments.filter(
    (e) => e.verificationStatus !== 'verified' && e.id !== activeEnv.id
  );

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleRunVerification = async () => {
    setErrorMsg(null);
    setSuccessMsg(null);

    if (!confirmedPlacement) {
      setErrorMsg('لطفاً ابتدا درج کد یکتا را تأیید کنید تا بررسی مالکیت انجام شود.');
      return;
    }

    setIsVerifying(true);
    const result = await verifyEnvironmentBackend({
      url: activeEnv.url,
      platform: activeEnv.platform,
      verificationCode: effectiveCode,
      method: selectedMethod,
    });
    setIsVerifying(false);

    if (!result.verified) {
      setErrorMsg(result.message);
      return;
    }

    const verifiedAt = result.verifiedAt || new Date().toISOString();
    onVerified(card.id, activeEnv.id, selectedMethod, verifiedAt);
    setSuccessMsg(result.message);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="verify-env-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-brand-primary/50 p-4 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="motion-modal flex max-h-[85dvh] w-full max-w-[418px] flex-col overflow-hidden rounded-[20px] border border-ui-border bg-brand-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-ui-border px-4 py-3.5">
          <div className="min-w-0">
            <h2
              id="verify-env-modal-title"
              className="text-sm font-bold text-brand-primary truncate"
            >
              احراز مالکیت محیط فعالیت
            </h2>
            <p className="mt-0.5 text-xs font-normal text-status-gray truncate">
              {card.title}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="بستن پنجره احراز"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] text-status-gray hover:bg-ui-subtle hover:text-brand-primary"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
          {/* Switcher if multiple environments */}
          {card.environments.length > 1 && (
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-brand-primary">
                محیط‌های این فعالیت ({toPersianDigits(card.environments.length)})
              </div>
              <div className="flex flex-wrap gap-2">
                {card.environments.map((env) => {
                  const isActive = env.id === activeEnv.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      onClick={() => setActiveEnvId(env.id)}
                      className={`min-h-[40px] rounded-[8px] border px-3 text-xs font-bold transition-colors duration-200 ${
                        isActive
                          ? 'border-brand-primary bg-brand-primary text-brand-surface'
                          : 'border-ui-border bg-ui-subtle text-brand-primary'
                      }`}
                    >
                      {env.platformLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Active Environment Banner */}
          <div className="flex items-center justify-between gap-2 rounded-[12px] bg-ui-subtle p-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-brand-surface text-brand-primary border border-ui-border">
                {renderPlatformIcon(activeEnv.platform, 'h-5 w-5')}
              </span>
              <div className="min-w-0">
                <div className="text-xs font-bold text-brand-primary truncate">
                  {activeEnv.title}
                </div>
                <a
                  href={activeEnv.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-status-gray max-w-[180px]"
                >
                  <bdi dir="ltr" className="truncate">
                    {activeEnv.handleOrDomain}
                  </bdi>
                  <ExternalLink className="h-3 w-3 shrink-0" />
                </a>
              </div>
            </div>

            {activeEnv.verificationStatus === 'verified' ? (
              <D4StatusChip status="green" label="احراز شده" compact />
            ) : (
              <D4StatusChip status="yellow" label="در نوبت احراز" compact />
            )}
          </div>

          {activeEnv.verificationStatus === 'verified' ? (
            <div className="rounded-[12px] border border-status-green/30 bg-ui-green-soft p-4 text-center space-y-3">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[12px] bg-status-green text-brand-surface">
                <CheckCircle2 className="h-6 w-6" />
              </div>
              <h3 className="text-sm font-bold text-brand-primary">
                مالکیت این محیط با موفقیت احراز شد
              </h3>
              <p className="text-xs font-normal text-brand-text">
                {successMsg || `نشان احراز مالکیت برای «${activeEnv.title}» در داشبورد ثبت شد.`}
              </p>

              {remainingUnverified.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setActiveEnvId(remainingUnverified[0].id)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-xs font-bold text-brand-surface"
                >
                  <span>احراز محیط بعدی ({remainingUnverified[0].platformLabel})</span>
                  <ArrowLeft className="h-4 w-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] w-full rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
                >
                  بازگشت به داشبورد
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="space-y-2">
                <div className="text-xs font-bold text-brand-primary">
                  گام ۱: روش احراز مالکیت
                </div>
                <div className="space-y-2">
                  {methodOptions.map((opt) => {
                    const active = selectedMethod === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setSelectedMethod(opt.id);
                          setErrorMsg(null);
                        }}
                        className={`min-h-[48px] w-full rounded-[12px] border p-3 text-start transition-colors duration-200 ${
                          active
                            ? 'border-brand-primary bg-ui-primary-soft'
                            : 'border-ui-border bg-brand-surface'
                        }`}
                      >
                        <div className="text-xs font-bold text-brand-primary">{opt.title}</div>
                        <div className="mt-0.5 text-[11px] font-normal text-status-gray">
                          {opt.subtitle}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="rounded-[12px] border border-ui-border bg-ui-subtle p-3 space-y-3">
                <div className="text-xs font-bold text-brand-primary">
                  گام ۲: درج کد یکتای احراز
                </div>
                <p className="text-xs font-normal text-brand-text">{instruction}</p>

                <div className="flex items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-brand-surface px-3 py-2">
                  <code dir="ltr" className="text-xs font-bold text-brand-primary truncate">
                    {snippet}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopySnippet}
                    className="inline-flex min-h-[40px] shrink-0 items-center gap-1 rounded-[8px] border border-ui-border-strong bg-ui-subtle px-2.5 text-xs font-bold text-brand-primary"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-status-green" />
                        <span>کپی شد</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>کپی</span>
                      </>
                    )}
                  </button>
                </div>

                <label className="flex min-h-[48px] items-start gap-2.5 cursor-pointer pt-1">
                  <input
                    type="checkbox"
                    checked={confirmedPlacement}
                    onChange={(e) => {
                      setConfirmedPlacement(e.target.checked);
                      setErrorMsg(null);
                    }}
                    className="mt-1 h-5 w-5 rounded border-ui-border-strong accent-brand-primary shrink-0"
                  />
                  <span className="text-xs font-medium text-brand-text">
                    کد یکتای احراز را در محیط فعالیت قرار دادم و آماده بررسی مالکیت هستم.
                  </span>
                </label>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs font-medium text-status-red"
                >
                  <AlertCircle className="mt-1 h-4 w-4 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[48px] rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
                >
                  بعداً
                </button>
                <button
                  type="button"
                  disabled={isVerifying}
                  onClick={handleRunVerification}
                  className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
                >
                  {isVerifying ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      <span>در حال بررسی...</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="h-4 w-4" />
                      <span>تأیید احراز مالکیت</span>
                    </>
                  )}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
