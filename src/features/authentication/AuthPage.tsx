import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  Fingerprint,
  Globe,
  IdCard,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  Phone,
  Send,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from 'lucide-react';
import { EshraghLogo } from '../../components/brand/EshraghLogo';
import { SelectableTile } from '../../components/tiles/SelectableTile';
import {
  IRAN_PROVINCES,
  NON_SEMINARY_EDUCATION,
  SEMINARY_DEGREE_STATUSES,
  SEMINARY_LEVELS,
} from '../../data/activity-catalog';
import { toPersianDigits } from '../../lib/normalization';
import {
  FOREIGN_UNIQUE_CODE_LENGTH,
  IRAN_MOBILE_LENGTH,
  IRAN_NATIONAL_CODE_LENGTH,
  normalizePhone,
  sanitizeDigitsOnly,
  validateForeignUniqueCode,
  validateIdentifier,
  validateIranianMobile,
} from '../../lib/validation';
import {
  loginWithForeignUniqueCodeMock,
  loginWithOtpMock,
  loginWithPasswordMock,
  findQuickLoginProfile,
  loginWithQuickPasskeyMock,
  OtpChannelPreference,
  requestOtp,
  registerMockUser,
  clearAuthSession,
  verifyPasswordSession,
  verifyShahkarBackend,
} from '../../services/auth.service';
import {
  AuthSession,
  ExternalAuthProvider,
  IdentifierType,
  Nationality,
  SeminaryStatus,
} from '../../types/user';
import { OtpVerificationModal } from './OtpVerificationModal';
import { SsoGatewayModal } from './SsoGatewayModal';

interface AuthPageProps {
  onAuthSuccess: (session: AuthSession, message: string) => void;
}

type AuthTab = 'login' | 'register';
type LoginMode = 'password' | 'otp' | 'bale_otp' | 'forgot';
type RegisterStep = 1 | 2;

export const AuthPage: React.FC<AuthPageProps> = ({ onAuthSuccess }) => {
  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [serverVersion, setServerVersion] = useState<string>(
    typeof __APP_VERSION__ === 'undefined' ? 'development' : __APP_VERSION__
  );

  useEffect(() => {
    let cancelled = false;
    void fetch('/api/app-version', { cache: 'no-store' })
      .then(async (response) => {
        if (!response.ok) return;
        const data = (await response.json()) as { version?: unknown };
        if (
          !cancelled &&
          typeof data.version === 'string' &&
          /^mb_\d{3}\.\d{2}\.\d+$/.test(data.version)
        ) {
          setServerVersion(data.version);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Login form state
  const [loginNationality, setLoginNationality] = useState<Nationality>('iranian');
  const [loginPhone, setLoginPhone] = useState('');
  const [loginForeignUniqueCode, setLoginForeignUniqueCode] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loginBotUrl, setLoginBotUrl] = useState<string | null>(null);
  const [isRequestingOtp, setIsRequestingOtp] = useState(false);
  const [isQuickLoginInProgress, setIsQuickLoginInProgress] = useState(false);
  const [activeSsoProvider, setActiveSsoProvider] =
    useState<ExternalAuthProvider | null>(null);

  // Registration state
  const [regStep, setRegStep] = useState<RegisterStep>(1);
  const [nationality, setNationality] = useState<Nationality>('iranian');
  const [identifierType, setIdentifierType] = useState<IdentifierType>('national_code');
  const [identifierValue, setIdentifierValue] = useState('');
  const [regPhone, setRegPhone] = useState('');
  const [isVerifyingShahkar, setIsVerifyingShahkar] = useState(false);
  const [shahkarResult, setShahkarResult] = useState<{
    trackingId?: string;
    mode?: 'live' | 'sandbox';
    message: string;
  } | null>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [province, setProvince] = useState('تهران');
  const [seminaryStatus, setSeminaryStatus] = useState<SeminaryStatus>('seminary');
  const [seminaryLevel, setSeminaryLevel] = useState(SEMINARY_LEVELS[2]);
  const [seminaryDegreeStatus, setSeminaryDegreeStatus] = useState(
    SEMINARY_DEGREE_STATUSES[0]
  );
  const [nonSeminaryEducation, setNonSeminaryEducation] = useState(
    NON_SEMINARY_EDUCATION[2]
  );
  const [alternativeCertificate, setAlternativeCertificate] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [showTermsPreview, setShowTermsPreview] = useState(false);
  const [regError, setRegError] = useState<string | null>(null);

  // OTP modal state
  const [otpModal, setOtpModal] = useState<{
    open: boolean;
    phone: string;
    context: 'login_otp' | 'forgot_password' | 'register';
    simulated: boolean;
    channel?: OtpChannelPreference;
    channels?: {
      sms: 'sent' | 'simulated' | 'failed' | 'skipped';
      bale: 'sent' | 'failed' | 'not_linked' | 'skipped';
    };
    botUrl?: string | null;
    baleApprovalToken?: string;
    retryAfterSeconds?: number;
  }>({
    open: false,
    phone: '',
    context: 'login_otp',
    simulated: false,
    channel: 'both',
  });

  const handleNationalityChange = (next: Nationality) => {
    setNationality(next);
    setIdentifierValue('');
    setShahkarResult(null);
    setRegError(null);
    setIdentifierType(next === 'iranian' ? 'national_code' : 'unique_foreign_code');
  };

  const handlePasswordLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);

    if (loginNationality === 'foreign') {
      const codeErr = validateForeignUniqueCode(loginForeignUniqueCode);
      if (codeErr) {
        setLoginError(codeErr);
        return;
      }
      try {
        const result = await loginWithForeignUniqueCodeMock(
          loginForeignUniqueCode,
          loginPassword,
          rememberMe
        );
        if (!result.ok) {
          setLoginError(result.error);
          return;
        }
        const verified = await verifyPasswordSession(
          result.session.user?.phone || '',
          loginPassword,
          result.session.user?.identifierValue || loginForeignUniqueCode
        );
        if (!verified.ok) {
          clearAuthSession();
          setLoginError(verified.message || 'ورود امن با گذرواژه تأیید نشد.');
          return;
        }
        onAuthSuccess(result.session, 'ورود کاربر اتباع با کد یکتا با موفقیت انجام شد.');
      } catch (loginError) {
        setLoginError(
          loginError instanceof Error ? loginError.message : 'ورود انجام نشد.'
        );
      }
      return;
    }

    const phoneErr = validateIranianMobile(loginPhone);
    if (phoneErr) {
      setLoginError(phoneErr);
      return;
    }
    try {
      const result = await loginWithPasswordMock(loginPhone, loginPassword, rememberMe);
      if (!result.ok) {
        setLoginError(result.error);
        return;
      }
      const verified = await verifyPasswordSession(loginPhone, loginPassword);
      if (!verified.ok) {
        clearAuthSession();
        setLoginError(verified.message || 'ورود امن با گذرواژه تأیید نشد.');
        return;
      }
      onAuthSuccess(result.session, 'ورود به سامانه اشراق با موفقیت انجام شد.');
    } catch (loginError) {
      setLoginError(loginError instanceof Error ? loginError.message : 'ورود انجام نشد.');
    }
  };

  const handleQuickLoginSubmit = async () => {
    setLoginError(null);
    const codeError =
      loginNationality === 'foreign'
        ? validateForeignUniqueCode(loginForeignUniqueCode)
        : validateIranianMobile(loginPhone);
    if (codeError) {
      setLoginError(codeError);
      return;
    }

    const profile = findQuickLoginProfile(
      loginNationality,
      loginPhone,
      loginForeignUniqueCode
    );
    if (!profile) {
      setLoginError('برای این حساب، ورود سریع در این دستگاه تنظیم نشده است.');
      return;
    }

    setIsQuickLoginInProgress(true);
    try {
      const session = await loginWithQuickPasskeyMock(profile, rememberMe);
      onAuthSuccess(session, 'ورود سریع با Passkey با موفقیت انجام شد.');
    } catch (quickLoginError) {
      setLoginError(
        quickLoginError instanceof Error
          ? quickLoginError.message
          : 'تأیید ورود سریع انجام نشد.'
      );
    } finally {
      setIsQuickLoginInProgress(false);
    }
  };

  const sendLoginOtp = async (
    channel: OtpChannelPreference,
    context: 'login_otp' | 'forgot_password'
  ) => {
    setLoginError(null);
    setLoginBotUrl(null);
    const phoneErr = validateIranianMobile(loginPhone);
    if (phoneErr) {
      setLoginError(phoneErr);
      return;
    }
    setIsRequestingOtp(true);
    const phone = normalizePhone(loginPhone);
    const result = await requestOtp(phone, channel);
    setIsRequestingOtp(false);
    if (!result.ok) {
      if (
        typeof result.retryAfterSeconds === 'number' &&
        result.retryAfterSeconds > 0
      ) {
        setLoginError(null);
        setLoginBotUrl(null);
        setOtpModal({
          open: true,
          phone,
          context,
          simulated: false,
          channel,
          retryAfterSeconds: result.retryAfterSeconds,
        });
        return;
      }
      setLoginError(result.message || 'ارسال کد تأیید انجام نشد.');
      if (channel === 'bale' && result.botUrl) {
        setLoginBotUrl(result.botUrl);
      }
      return;
    }
    setOtpModal({
      open: true,
      phone,
      context,
      simulated: result.delivery === 'simulated',
      channel,
      channels: result.channels,
      botUrl: result.botUrl,
      baleApprovalToken: result.baleApprovalToken,
    });
  };

  const handleOtpOrForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const channel: OtpChannelPreference =
      loginMode === 'bale_otp' ? 'bale' : loginMode === 'otp' ? 'sms' : 'both';
    await sendLoginOtp(channel, loginMode === 'forgot' ? 'forgot_password' : 'login_otp');
  };

  const handleRegStep1Continue = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);
    setShahkarResult(null);

    const idErr = validateIdentifier(nationality, identifierValue);
    if (idErr) {
      setRegError(idErr);
      return;
    }
    const phoneErr = validateIranianMobile(regPhone);
    if (phoneErr) {
      setRegError(phoneErr);
      return;
    }

    setIsVerifyingShahkar(true);
    const verification = await verifyShahkarBackend({
      nationality,
      identifier: identifierValue,
      phone: regPhone,
    });
    setIsVerifyingShahkar(false);

    if (!verification.matched) {
      setRegError(verification.message);
      return;
    }

    setShahkarResult({
      trackingId: verification.trackingId,
      mode: verification.mode,
      message: verification.message,
    });
    setRegStep(2);
  };

  const handleRegStep2Submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegError(null);

    if (firstName.trim().length < 2) {
      setRegError('لطفاً نام خود را به‌طور کامل وارد کنید.');
      return;
    }
    if (lastName.trim().length < 2) {
      setRegError('لطفاً نام خانوادگی خود را به‌طور کامل وارد کنید.');
      return;
    }
    if (!province) {
      setRegError('لطفاً استان محل سکونت را انتخاب کنید.');
      return;
    }
    if (!acceptedTerms) {
      setRegError('برای ایجاد حساب کاربری، پذیرش قوانین و ضوابط سامانه الزامی است.');
      return;
    }

    setIsRequestingOtp(true);
    const phone = normalizePhone(regPhone);
    const result = await requestOtp(phone);
    setIsRequestingOtp(false);
    if (!result.ok) {
      setRegError(result.message || 'ارسال کد تأیید انجام نشد.');
      return;
    }

    setOtpModal({
      open: true,
      phone,
      context: 'register',
      simulated: result.delivery === 'simulated',
      channels: result.channels,
      botUrl: result.botUrl,
      baleApprovalToken: result.baleApprovalToken,
    });
  };

  const handleOtpVerified = () => {
    const context = otpModal.context;
    const verifiedPhone = otpModal.phone;
    setOtpModal((prev) => ({ ...prev, open: false }));

    if (context === 'register') {
      const session = registerMockUser({
        phone: verifiedPhone,
        nationality,
        identifierType,
        identifierValue: identifierValue.trim(),
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        province,
        seminaryStatus,
        seminaryLevel: seminaryStatus === 'seminary' ? seminaryLevel : undefined,
        seminaryDegreeStatus:
          seminaryStatus === 'seminary' ? seminaryDegreeStatus : undefined,
        nonSeminaryEducation:
          seminaryStatus === 'non_seminary' ? nonSeminaryEducation : undefined,
        alternativeCertificate:
          seminaryStatus === 'non_seminary' && alternativeCertificate.trim()
            ? alternativeCertificate.trim()
            : undefined,
        acceptedTerms,
        isPhoneVerifiedMock: true,
        shahkarVerified: Boolean(shahkarResult),
        shahkarTrackingId: shahkarResult?.trackingId,
        shahkarMode: shahkarResult?.mode,
        rememberMe: true,
      });
      onAuthSuccess(
        session,
        'حساب کاربری شما با موفقیت ایجاد شد. به داشبورد کاربری خوش آمدید.'
      );
      return;
    }

    const session = loginWithOtpMock(verifiedPhone, rememberMe);
    onAuthSuccess(
      session,
      context === 'forgot_password'
        ? 'شماره همراه تأیید شد و وارد سامانه شدید.'
        : 'ورود با رمز یک‌بارمصرف با موفقیت انجام شد.'
    );
  };

  const identifierMaxLength =
    nationality === 'iranian'
      ? IRAN_NATIONAL_CODE_LENGTH
      : FOREIGN_UNIQUE_CODE_LENGTH;

  const identifierLabel =
    nationality === 'iranian' ? 'کد ملی (۱۰ رقمی)' : 'کد یکتای اتباع (۱۲ رقمی)';

  const identifierPlaceholder =
    nationality === 'iranian' ? 'کد ملی ۱۰ رقمی' : 'کد یکتای ۱۲ رقمی';
  const quickLoginProfile = findQuickLoginProfile(
    loginNationality,
    loginPhone,
    loginForeignUniqueCode
  );

  return (
    <div className="mobile-viewport-canvas">
      <div className="mobile-app-frame flex flex-col">
        {/* Mobile Brand Header (brand-gradient allowed on header per PRD 10.1) */}
        <header className="bg-brand-gradient px-4 pt-6 pb-10 text-brand-surface">
          <EshraghLogo size="md" showTagline variant="onBrand" />
          <h1 className="mt-4 text-lg font-bold text-brand-surface text-balance">
            پنجره ورود کنشگران رسانه‌ای
          </h1>
          <p className="mt-1 text-xs font-normal text-brand-surface/90">
            معرفی محیط‌های فعالیت، پایش رشد و مدیریت نقش‌ها و مهارت‌ها در بستر موبایل
          </p>
        </header>

        {/* Main Mobile Card */}
        <main className="flex-1 px-4 -mt-5 pb-8 motion-enter">
          <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 shadow-sm">
            {/* Segmented Auth Tabs (48px touch targets) */}
            <div
              role="tablist"
              aria-label="حالت ورود یا ثبت‌نام"
              className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-ui-border bg-ui-subtle p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'login'}
                onClick={() => {
                  setActiveTab('login');
                  setLoginError(null);
                }}
                className={`min-h-[48px] rounded-[8px] px-3 text-sm font-bold transition-colors duration-200 whitespace-nowrap ${
                  activeTab === 'login'
                    ? 'bg-brand-surface text-brand-primary shadow-xs'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                ورود به اشراق
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === 'register'}
                onClick={() => {
                  setActiveTab('register');
                  setRegError(null);
                }}
                className={`min-h-[48px] rounded-[8px] px-3 text-sm font-bold transition-colors duration-200 whitespace-nowrap ${
                  activeTab === 'register'
                    ? 'bg-brand-surface text-brand-primary shadow-xs'
                    : 'text-status-gray font-medium hover:text-brand-primary'
                }`}
              >
                ایجاد حساب کاربری
              </button>
            </div>

            {/* LOGIN TAB */}
            {activeTab === 'login' && (
              <div className="mt-4">
                {loginMode === 'password' && (
                  <form onSubmit={handlePasswordLoginSubmit} className="space-y-4">
                    {/* Nationality Switch */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <h2 className="text-base font-bold text-brand-primary">خوش آمدید</h2>
                        <div className="inline-flex rounded-[8px] border border-ui-border bg-ui-subtle p-0.5 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setLoginNationality('iranian');
                              setLoginError(null);
                            }}
                            className={`min-h-[36px] rounded-[6px] px-3 font-medium transition-colors duration-200 whitespace-nowrap ${
                              loginNationality === 'iranian'
                                ? 'bg-brand-surface text-brand-primary font-bold shadow-xs'
                                : 'text-status-gray'
                            }`}
                          >
                            ایرانی
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLoginNationality('foreign');
                              setLoginError(null);
                            }}
                            className={`min-h-[36px] rounded-[6px] px-3 font-medium transition-colors duration-200 whitespace-nowrap ${
                              loginNationality === 'foreign'
                                ? 'bg-brand-surface text-brand-primary font-bold shadow-xs'
                                : 'text-status-gray'
                            }`}
                          >
                            اتباع (کد یکتا)
                          </button>
                        </div>
                      </div>
                      <p className="text-xs font-normal text-status-gray">
                        {loginNationality === 'iranian'
                          ? 'با شماره همراه یا یکی از درگاه‌های رسمی زیر وارد شوید.'
                          : 'ورود کاربر اتباع صرفاً از طریق کد یکتای ۱۲ رقمی انجام می‌شود.'}
                      </p>
                    </div>

                    {loginNationality === 'iranian' ? (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label
                            htmlFor="login-phone"
                            className="text-xs font-bold text-brand-primary"
                          >
                            شماره همراه
                          </label>
                          <bdi
                            dir="ltr"
                            className="text-xs font-normal text-status-gray tabular-nums"
                          >
                            {toPersianDigits(loginPhone.length)} /{' '}
                            {toPersianDigits(IRAN_MOBILE_LENGTH)}
                          </bdi>
                        </div>
                        <div className="relative">
                          <Phone className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                          <input
                            id="login-phone"
                            type="tel"
                            inputMode="numeric"
                            maxLength={IRAN_MOBILE_LENGTH}
                            dir="ltr"
                            value={loginPhone}
                            onChange={(e) => {
                              setLoginPhone(
                                sanitizeDigitsOnly(e.target.value, IRAN_MOBILE_LENGTH)
                              );
                              setLoginError(null);
                            }}
                            placeholder="09XXXXXXXXX"
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3.5 text-center text-sm font-normal text-brand-text placeholder:text-status-gray/60 tabular-nums"
                          />
                        </div>
                      </div>
                    ) : (
                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <label
                            htmlFor="login-foreign-unique"
                            className="text-xs font-bold text-brand-primary"
                          >
                            کد یکتای اتباع (۱۲ رقمی)
                          </label>
                          <bdi
                            dir="ltr"
                            className="text-xs font-normal text-status-gray tabular-nums"
                          >
                            {toPersianDigits(loginForeignUniqueCode.length)} /{' '}
                            {toPersianDigits(FOREIGN_UNIQUE_CODE_LENGTH)}
                          </bdi>
                        </div>
                        <div className="relative">
                          <Globe className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                          <input
                            id="login-foreign-unique"
                            type="text"
                            inputMode="numeric"
                            maxLength={FOREIGN_UNIQUE_CODE_LENGTH}
                            dir="ltr"
                            value={loginForeignUniqueCode}
                            onChange={(e) => {
                              setLoginForeignUniqueCode(
                                sanitizeDigitsOnly(
                                  e.target.value,
                                  FOREIGN_UNIQUE_CODE_LENGTH
                                )
                              );
                              setLoginError(null);
                            }}
                            placeholder="991234567890"
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3.5 text-end text-sm font-normal text-brand-text placeholder:text-status-gray/60 tabular-nums"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="login-password"
                          className="text-xs font-bold text-brand-primary"
                        >
                          رمز عبور
                        </label>
                        {loginNationality === 'iranian' && (
                          <button
                            type="button"
                            onClick={() => {
                              setLoginMode('forgot');
                              setLoginError(null);
                            }}
                            className="text-xs font-medium text-brand-primary underline underline-offset-4"
                          >
                            فراموشی رمز عبور
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                        <input
                          id="login-password"
                          type={showPassword ? 'text' : 'password'}
                          value={loginPassword}
                          onChange={(e) => {
                            setLoginPassword(e.target.value);
                            setLoginError(null);
                          }}
                          placeholder="رمز عبور خود را وارد کنید"
                          className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-12 text-sm font-normal text-brand-text placeholder:text-status-gray/60"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'مخفی کردن رمز عبور' : 'نمایش رمز عبور'}
                          className="absolute end-1 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center rounded-[8px] text-status-gray hover:text-brand-primary"
                        >
                          {showPassword ? (
                            <EyeOff className="h-4 w-4" />
                          ) : (
                            <Eye className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </div>

                    <label className="flex min-h-[48px] items-center gap-2.5 text-xs font-medium text-brand-text cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="h-5 w-5 rounded border-ui-border-strong accent-brand-primary"
                      />
                      <span>مرا به خاطر بسپار</span>
                    </label>

                    {loginError && (
                      <div
                        role="alert"
                        className="flex flex-col gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 py-2.5 text-xs font-medium text-status-red"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{loginError}</span>
                        </div>
                        {loginBotUrl && (
                          <a
                            href={loginBotUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-bold text-white"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>بازکردن ربات بله و اتصال شماره</span>
                          </a>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface active:scale-[0.99] transition-transform duration-200"
                    >
                      <span>
                        {loginNationality === 'iranian'
                          ? 'ورود به سامانه'
                          : 'ورود با کد یکتای اتباع'}
                      </span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>

                    {quickLoginProfile && (
                      <button
                        type="button"
                        disabled={isQuickLoginInProgress}
                        onClick={() => void handleQuickLoginSubmit()}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] border border-brand-primary/30 bg-ui-blue-soft px-4 text-sm font-bold text-brand-primary disabled:opacity-60"
                      >
                        {isQuickLoginInProgress ? (
                          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <Fingerprint className="h-5 w-5" aria-hidden="true" />
                        )}
                        ورود سریع با اثر انگشت یا Passkey
                      </button>
                    )}

                    {loginNationality === 'iranian' ? (
                      <>
                        <div className="relative py-1">
                          <div className="absolute inset-0 flex items-center">
                            <div className="w-full border-t border-ui-border" />
                          </div>
                          <div className="relative flex justify-center">
                            <span className="bg-brand-surface px-3 text-xs font-normal text-status-gray">
                              یا مسیرهای ورود جایگزین
                            </span>
                          </div>
                        </div>

                        {/* 4 Alternative Login Buttons in 2 Rows × 2 Columns */}
                        <div className="grid grid-cols-2 gap-2.5">
                          <button
                            type="button"
                            disabled={isRequestingOtp}
                            onClick={() => {
                              setLoginError(null);
                              setLoginBotUrl(null);
                              if (!validateIranianMobile(loginPhone)) {
                                void sendLoginOtp('sms', 'login_otp');
                              } else {
                                setLoginMode('otp');
                              }
                            }}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200 whitespace-nowrap disabled:opacity-60"
                          >
                            <Smartphone className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">رمز یک‌بارمصرف</span>
                          </button>

                          <button
                            type="button"
                            disabled={isRequestingOtp}
                            onClick={() => {
                              setLoginError(null);
                              setLoginBotUrl(null);
                              if (!validateIranianMobile(loginPhone)) {
                                void sendLoginOtp('bale', 'login_otp');
                              } else {
                                setLoginMode('bale_otp');
                              }
                            }}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200 whitespace-nowrap disabled:opacity-60"
                          >
                            <Send className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">ورود با بله</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveSsoProvider('gov_sso')}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200 whitespace-nowrap"
                          >
                            <Landmark className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">درگاه یکپارچه دولت</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setActiveSsoProvider('howzeh_sso')}
                            className="flex min-h-[48px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-2.5 text-xs font-bold text-brand-primary hover:bg-ui-subtle transition-colors duration-200 whitespace-nowrap"
                          >
                            <BookOpen className="h-4 w-4 shrink-0 text-brand-tertiary" />
                            <span className="truncate">مرکز خدمات حوزه</span>
                          </button>
                        </div>
                      </>
                    ) : (
                      <div className="rounded-[12px] border border-ui-border bg-ui-subtle px-3.5 py-2.5 text-xs font-normal text-brand-text">
                        حساب‌های اتباع تنها با کد یکتای ۱۲ رقمی احراز می‌شوند. اگر هنوز ثبت‌نام
                        نکرده‌اید، از تب «ایجاد حساب کاربری» اقدام کنید.
                      </div>
                    )}
                  </form>
                )}

                {(loginMode === 'otp' || loginMode === 'bale_otp' || loginMode === 'forgot') && (
                  <form onSubmit={handleOtpOrForgotSubmit} className="space-y-4">
                    <div>
                      <h2 className="text-base font-bold text-brand-primary">
                        {loginMode === 'forgot'
                          ? 'بازیابی دسترسی با کد تأیید'
                          : loginMode === 'bale_otp'
                          ? 'ورود با بله'
                          : 'ورود با رمز یک‌بارمصرف پیامکی'}
                      </h2>
                      <p className="mt-1 text-xs font-normal text-status-gray">
                        {loginMode === 'forgot'
                          ? 'شماره همراه ثبت‌شده خود را وارد کنید تا کد تأیید شش‌رقمی ارسال شود.'
                          : loginMode === 'bale_otp'
                          ? 'شماره همراه متصل به ربات بله را وارد کنید تا کد ورود در بله برایتان ارسال شود.'
                          : 'شماره همراه خود را وارد کنید تا کد تأیید از طریق پیامک ارسال شود.'}
                      </p>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="otp-login-phone"
                          className="text-xs font-bold text-brand-primary"
                        >
                          شماره همراه
                        </label>
                        <bdi
                          dir="ltr"
                          className="text-xs font-normal text-status-gray tabular-nums"
                        >
                          {toPersianDigits(loginPhone.length)} /{' '}
                          {toPersianDigits(IRAN_MOBILE_LENGTH)}
                        </bdi>
                      </div>
                      <div className="relative">
                        <KeyRound className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                        <input
                          id="otp-login-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={IRAN_MOBILE_LENGTH}
                          dir="ltr"
                          value={loginPhone}
                          onChange={(e) => {
                            setLoginPhone(
                              sanitizeDigitsOnly(e.target.value, IRAN_MOBILE_LENGTH)
                            );
                            setLoginError(null);
                          }}
                          placeholder="09XXXXXXXXX"
                          className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3.5 text-end text-sm font-normal text-brand-text tabular-nums"
                        />
                      </div>
                    </div>

                    {loginError && (
                      <div
                        role="alert"
                        className="flex flex-col gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 py-2.5 text-xs font-medium text-status-red"
                      >
                        <div className="flex items-start gap-2">
                          <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>{loginError}</span>
                        </div>
                        {loginBotUrl && (
                          <a
                            href={loginBotUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex w-fit items-center gap-1.5 rounded-lg bg-brand-primary px-3 py-1.5 text-xs font-bold text-white"
                          >
                            <Send className="h-3.5 w-3.5" />
                            <span>بازکردن ربات بله و اتصال شماره</span>
                          </a>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isRequestingOtp}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
                    >
                      <span>
                        {isRequestingOtp
                          ? 'در حال ارسال کد…'
                          : loginMode === 'bale_otp'
                          ? 'دریافت کد ورود در بله'
                          : loginMode === 'otp'
                          ? 'دریافت کد پیامکی'
                          : 'دریافت کد تأیید شش‌رقمی'}
                      </span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode('password');
                        setLoginError(null);
                        setLoginBotUrl(null);
                      }}
                      className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-ui-border bg-ui-subtle px-4 text-xs font-bold text-brand-primary"
                    >
                      <ArrowRight className="h-4 w-4" />
                      <span>بازگشت به ورود با رمز عبور</span>
                    </button>
                  </form>
                )}
              </div>
            )}

            {/* REGISTER TAB (2-Step) */}
            {activeTab === 'register' && (
              <div className="mt-4">
                <div className="mb-4 flex items-center justify-between gap-2 rounded-[12px] border border-ui-border bg-ui-subtle px-3 py-2.5">
                  <div className="flex items-center gap-2 text-xs font-bold text-brand-primary">
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-[8px] text-xs font-bold tabular-nums ${
                        regStep === 1
                          ? 'bg-brand-primary text-brand-surface'
                          : 'bg-status-green text-brand-surface'
                      }`}
                    >
                      {regStep > 1 ? <Check className="h-3.5 w-3.5" /> : '۱'}
                    </span>
                    <span>اطلاعات هویتی</span>
                  </div>
                  <div className="h-px flex-1 bg-ui-border-strong" />
                  <div
                    className={`flex items-center gap-2 text-xs font-bold ${
                      regStep === 2 ? 'text-brand-primary' : 'text-status-gray'
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 items-center justify-center rounded-[8px] text-xs font-bold tabular-nums ${
                        regStep === 2
                          ? 'bg-brand-primary text-brand-surface'
                          : 'bg-brand-surface border border-ui-border text-status-gray'
                      }`}
                    >
                      ۲
                    </span>
                    <span>اطلاعات پایه</span>
                  </div>
                </div>

                {regStep === 1 && (
                  <form onSubmit={handleRegStep1Continue} className="space-y-4">
                    <div>
                      <span className="block text-xs font-bold text-brand-primary mb-2">
                        ملیت
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <SelectableTile
                          compact
                          selected={nationality === 'iranian'}
                          onClick={() => handleNationalityChange('iranian')}
                          title="ایرانی"
                          icon={<IdCard className="h-4 w-4" />}
                        />
                        <SelectableTile
                          compact
                          selected={nationality === 'foreign'}
                          onClick={() => handleNationalityChange('foreign')}
                          title="اتباع"
                          icon={<Globe className="h-4 w-4" />}
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-brand-primary mb-1.5">
                        نوع شناسه هویتی
                      </span>
                      <div className="flex min-h-[48px] items-center justify-between rounded-[12px] border border-ui-border bg-ui-subtle px-3.5 text-xs font-medium text-brand-primary">
                        <span>
                          {nationality === 'iranian'
                            ? 'کد ملی (شهروند ایرانی)'
                            : 'کد یکتای اتباع (تنها شناسه مجاز)'}
                        </span>
                        <span className="text-[11px] font-normal text-status-gray">
                          {nationality === 'iranian' ? '۱۰ رقم عددی' : '۱۲ رقم عددی'}
                        </span>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="identifier-value"
                          className="text-xs font-bold text-brand-primary"
                        >
                          {identifierLabel}
                        </label>
                        <bdi
                          dir="ltr"
                          className="text-xs font-normal text-status-gray tabular-nums"
                        >
                          {toPersianDigits(identifierValue.length)} /{' '}
                          {toPersianDigits(identifierMaxLength)}
                        </bdi>
                      </div>
                      <input
                        id="identifier-value"
                        type="text"
                        inputMode="numeric"
                        maxLength={identifierMaxLength}
                        dir="ltr"
                        value={identifierValue}
                        onChange={(e) => {
                          setIdentifierValue(
                            sanitizeDigitsOnly(e.target.value, identifierMaxLength)
                          );
                          setShahkarResult(null);
                          setRegError(null);
                        }}
                        placeholder={identifierPlaceholder}
                        className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3.5 text-end text-sm font-normal text-brand-text placeholder:text-status-gray/60 tabular-nums"
                      />
                    </div>

                    <div>
                      <div className="mb-1.5 flex items-center justify-between">
                        <label
                          htmlFor="reg-phone"
                          className="text-xs font-bold text-brand-primary"
                        >
                          شماره تلفن همراه (۱۱ رقمی)
                        </label>
                        <bdi
                          dir="ltr"
                          className="text-xs font-normal text-status-gray tabular-nums"
                        >
                          {toPersianDigits(regPhone.length)} /{' '}
                          {toPersianDigits(IRAN_MOBILE_LENGTH)}
                        </bdi>
                      </div>
                      <div className="relative">
                        <Phone className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                        <input
                          id="reg-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={IRAN_MOBILE_LENGTH}
                          dir="ltr"
                          value={regPhone}
                          onChange={(e) => {
                            setRegPhone(
                              sanitizeDigitsOnly(e.target.value, IRAN_MOBILE_LENGTH)
                            );
                            setShahkarResult(null);
                            setRegError(null);
                          }}
                          placeholder="09XXXXXXXXX"
                          className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3.5 text-end text-sm font-normal text-brand-text tabular-nums"
                        />
                      </div>
                      <p className="mt-1.5 text-xs font-normal text-status-gray">
                        تطبیق مالکیت شماره همراه با{' '}
                        {nationality === 'iranian' ? 'کد ملی' : 'کد یکتا'} توسط{' '}
                        <strong className="font-bold text-brand-primary">سامانه شاهکار</strong>{' '}
                        الزامی است.
                      </p>
                    </div>

                    {regError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 py-2.5 text-xs font-medium text-status-red"
                      >
                        <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{regError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={isVerifyingShahkar}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface disabled:opacity-60"
                    >
                      {isVerifyingShahkar ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          <span>در حال استعلام از سامانه شاهکار...</span>
                        </>
                      ) : (
                        <>
                          <span>تطبیق شاهکار و ادامه</span>
                          <ArrowLeft className="h-4 w-4" />
                        </>
                      )}
                    </button>
                  </form>
                )}

                {regStep === 2 && (
                  <form onSubmit={handleRegStep2Submit} className="space-y-4">
                    {shahkarResult && (
                      <div className="flex items-start gap-2.5 rounded-[12px] border border-status-green/30 bg-ui-green-soft px-3.5 py-2.5 text-xs text-status-green">
                        <CheckCircle2 className="mt-1 h-4 w-4 shrink-0" />
                        <div>
                          <div className="font-bold">تطبیق شاهکار تأیید شد</div>
                          <div className="mt-0.5 text-brand-text font-normal">
                            {shahkarResult.message}
                            {shahkarResult.trackingId && (
                              <bdi dir="ltr" className="ms-1.5 font-bold tabular-nums">
                                ({shahkarResult.trackingId})
                              </bdi>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label
                          htmlFor="reg-firstname"
                          className="block text-xs font-bold text-brand-primary mb-1.5"
                        >
                          نام
                        </label>
                        <input
                          id="reg-firstname"
                          type="text"
                          value={firstName}
                          onChange={(e) => {
                            setFirstName(e.target.value);
                            setRegError(null);
                          }}
                          placeholder="محمدحسین"
                          className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor="reg-lastname"
                          className="block text-xs font-bold text-brand-primary mb-1.5"
                        >
                          نام خانوادگی
                        </label>
                        <input
                          id="reg-lastname"
                          type="text"
                          value={lastName}
                          onChange={(e) => {
                            setLastName(e.target.value);
                            setRegError(null);
                          }}
                          placeholder="رضایی"
                          className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                        />
                      </div>
                    </div>

                    <div>
                      <label
                        htmlFor="reg-province"
                        className="block text-xs font-bold text-brand-primary mb-1.5"
                      >
                        استان محل سکونت
                      </label>
                      <select
                        id="reg-province"
                        value={province}
                        onChange={(e) => setProvince(e.target.value)}
                        className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                      >
                        {IRAN_PROVINCES.map((prov) => (
                          <option key={prov} value={prov}>
                            {prov}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <span className="block text-xs font-bold text-brand-primary mb-2">
                        وضعیت تحصیلات حوزوی
                      </span>
                      <div className="grid grid-cols-2 gap-2.5">
                        <SelectableTile
                          compact
                          selected={seminaryStatus === 'seminary'}
                          onClick={() => setSeminaryStatus('seminary')}
                          title="حوزوی"
                        />
                        <SelectableTile
                          compact
                          selected={seminaryStatus === 'non_seminary'}
                          onClick={() => setSeminaryStatus('non_seminary')}
                          title="غیرحوزوی"
                        />
                      </div>
                    </div>

                    {seminaryStatus === 'seminary' ? (
                      <div className="space-y-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3">
                        <div>
                          <label
                            htmlFor="seminary-level"
                            className="block text-xs font-bold text-brand-primary mb-1"
                          >
                            سطح تحصیلات حوزوی
                          </label>
                          <select
                            id="seminary-level"
                            value={seminaryLevel}
                            onChange={(e) => setSeminaryLevel(e.target.value)}
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                          >
                            {SEMINARY_LEVELS.map((lvl) => (
                              <option key={lvl} value={lvl}>
                                {lvl}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="seminary-degree"
                            className="block text-xs font-bold text-brand-primary mb-1"
                          >
                            مدرک یا وضعیت تحصیلی
                          </label>
                          <select
                            id="seminary-degree"
                            value={seminaryDegreeStatus}
                            onChange={(e) => setSeminaryDegreeStatus(e.target.value)}
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                          >
                            {SEMINARY_DEGREE_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-3 rounded-[12px] border border-ui-border bg-ui-subtle p-3">
                        <div>
                          <label
                            htmlFor="non-seminary-edu"
                            className="block text-xs font-bold text-brand-primary mb-1"
                          >
                            تحصیلات دانشگاهی یا عمومی
                          </label>
                          <select
                            id="non-seminary-edu"
                            value={nonSeminaryEducation}
                            onChange={(e) => setNonSeminaryEducation(e.target.value)}
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                          >
                            {NON_SEMINARY_EDUCATION.map((ed) => (
                              <option key={ed} value={ed}>
                                {ed}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label
                            htmlFor="alt-cert"
                            className="block text-xs font-bold text-brand-primary mb-1"
                          >
                            مدارک مهارتی جایگزین (اختیاری)
                          </label>
                          <input
                            id="alt-cert"
                            type="text"
                            value={alternativeCertificate}
                            onChange={(e) => setAlternativeCertificate(e.target.value)}
                            placeholder="مثلاً دوره تدوین، سواد رسانه..."
                            className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface px-3 text-xs text-brand-text"
                          />
                        </div>
                      </div>
                    )}

                    <div>
                      <label className="flex min-h-[48px] items-start gap-2.5 text-xs font-normal text-brand-text cursor-pointer pt-1">
                        <input
                          type="checkbox"
                          checked={acceptedTerms}
                          onChange={(e) => {
                            setAcceptedTerms(e.target.checked);
                            setRegError(null);
                          }}
                          className="mt-1 h-5 w-5 rounded border-ui-border-strong accent-brand-primary shrink-0"
                        />
                        <span>
                          <button
                            type="button"
                            onClick={() => setShowTermsPreview((p) => !p)}
                            className="font-bold text-brand-primary underline underline-offset-4"
                          >
                            قوانین و ضوابط شبکه کنشگری اشراق
                          </button>{' '}
                          را مطالعه کرده و می‌پذیرم.
                        </span>
                      </label>
                      {showTermsPreview && (
                        <div className="mt-2 rounded-[12px] border border-ui-border bg-ui-subtle p-3 text-xs font-normal text-status-gray">
                          اطلاعات ثبت‌شده برای معرفی فعالیت‌ها، پایش محیط‌ها و مدیریت نقش‌ها به کار
                          می‌رود. تأیید نهایی مالکیت محیط‌ها و نشان‌ها بر پایه احراز انجام می‌شود.
                        </div>
                      )}
                    </div>

                    {regError && (
                      <div
                        role="alert"
                        className="flex items-start gap-2 rounded-[12px] border border-status-red/30 bg-ui-red-soft px-3.5 py-2.5 text-xs font-medium text-status-red"
                      >
                        <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                        <span>{regError}</span>
                      </div>
                    )}

                    <div className="flex flex-col-reverse gap-2.5 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setRegStep(1);
                          setRegError(null);
                        }}
                        className="flex min-h-[48px] w-full items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-brand-surface px-4 text-xs font-bold text-brand-primary"
                      >
                        <ArrowRight className="h-4 w-4" />
                        <span>مرحله قبل</span>
                      </button>
                      <button
                        type="submit"
                        disabled={isRequestingOtp}
                        className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
                      >
                        <UserCheck className="h-4 w-4" />
                        <span>{isRequestingOtp ? 'در حال ارسال کد…' : 'ایجاد حساب و تأیید شماره همراه'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Footer Utilities */}
            <div className="mt-5 flex flex-col gap-2 border-t border-ui-border pt-4 text-xs text-status-gray">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 shrink-0 text-status-green" />
                <span>ذخیره‌سازی خودکار اطلاعات در دیتابیس سامانه فعال است.</span>
              </div>
              <div className="flex items-center justify-center border-t border-ui-border/70 pt-3">
                <span className="text-[11px] text-status-gray">
                  نسخهٔ{' '}
                  <bdi dir="ltr" className="font-bold text-brand-primary tabular-nums">
                    {serverVersion}
                  </bdi>
                </span>
              </div>
            </div>
          </div>
        </main>

        <OtpVerificationModal
          open={otpModal.open}
          phone={otpModal.phone}
          simulated={otpModal.simulated}
          channel={otpModal.channel}
          channels={otpModal.channels}
          botUrl={otpModal.botUrl}
          baleApprovalToken={otpModal.baleApprovalToken}
          retryAfterSeconds={otpModal.retryAfterSeconds}
          title={
            otpModal.context === 'register'
              ? 'تأیید شماره همراه برای تکمیل ثبت‌نام'
              : otpModal.context === 'forgot_password'
              ? 'تأیید شماره همراه برای بازیابی دسترسی'
              : otpModal.channel === 'bale'
              ? 'ورود با بله'
              : 'ورود با رمز یک‌بارمصرف پیامکی'
          }
          onClose={() => setOtpModal((prev) => ({ ...prev, open: false }))}
          onVerified={handleOtpVerified}
        />

        <SsoGatewayModal
          provider={activeSsoProvider}
          onClose={() => setActiveSsoProvider(null)}
          onSuccess={(session, message) => {
            setActiveSsoProvider(null);
            onAuthSuccess(session, message);
          }}
        />
      </div>
    </div>
  );
};
