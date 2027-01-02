'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Phone,
  Send,
  Smartphone,
} from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { toEnglishDigits, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

type AuthTab = 'login' | 'register';
type LoginMode = 'password' | 'otp' | 'bale_otp' | 'forgot';

function getSafeReturnTo(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const raw = new URLSearchParams(window.location.search).get('returnTo');
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.includes('://') || raw.includes('\\')) {
    return undefined;
  }
  return raw;
}

export default function AuthPage() {
  const router = useRouter();
  const { loginDemo, refreshFromGateway, notify } = useEshragh();

  const [activeTab, setActiveTab] = useState<AuthTab>('login');
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [resendTimer, setResendTimer] = useState(0);
  const [baleApprovalToken, setBaleApprovalToken] = useState<string | null>(null);
  const [botUrl, setBotUrl] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [digits, setDigits] = useState(['', '', '', '']);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  // Countdown for OTP resend cooldown
  useEffect(() => {
    if (resendTimer <= 0) return;
    const t = setTimeout(() => setResendTimer((s) => Math.max(0, s - 1)), 1000);
    return () => clearTimeout(t);
  }, [resendTimer]);

  // Show feedback if redirected from expired Bale magic link
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const baleLink = params.get('bale_link');
    if (baleLink) {
      setErrorBanner('لینک یک‌بارمصرف بله قبلاً استفاده شده یا منقضی شده است.');
    }
  }, []);

  // Poll Bale instant approval button status when active
  useEffect(() => {
    if (!baleApprovalToken || getApiMode() !== 'gateway') return;
    let cancelled = false;
    const interval = setInterval(async () => {
      if (cancelled) return;
      const res = await eshraghApi.identity.pollBaleApproval(baleApprovalToken);
      if (cancelled || !res.ok) return;
      if (res.data.status === 'expired') {
        setBaleApprovalToken(null);
        clearInterval(interval);
        return;
      }
      if (res.data.status === 'approved') {
        setBaleApprovalToken(null);
        clearInterval(interval);
        await refreshFromGateway();
        notify('success', 'ورود سریع با ربات بله تأیید شد');
        router.push(res.data.nextPath || (res.data.profileCompleted ? '/dashboard' : '/profile-completion'));
      }
    }, 2500);
    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [baleApprovalToken, notify, refreshFromGateway, router]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    const clean = toEnglishDigits(phone).replace(/\D/g, '');
    if (!/^09\d{9}$/.test(clean) || password.length < 4) {
      setErrorBanner('شماره همراه یا گذرواژه نامعتبر است.');
      return;
    }
    if (getApiMode() === 'gateway') {
      setIsBusy(true);
      const res = await eshraghApi.identity.passwordLogin(clean, password);
      setIsBusy(false);
      if (!res.ok) {
        setErrorBanner(res.messageFa);
        notify('error', 'ورود ناموفق', res.messageFa);
        return;
      }
      await refreshFromGateway();
      notify('success', 'ورود موفق به سامانه اشراق');
      const returnTo = getSafeReturnTo();
      router.push(res.data.profileCompleted ? (returnTo || '/dashboard') : '/profile-completion');
      return;
    }
    loginDemo(clean);
    router.push('/dashboard');
  };

  const handleSendOtp = async (channel: 'sms' | 'bale' | 'both') => {
    setErrorBanner(null);
    setBotUrl(null);
    const clean = toEnglishDigits(phone).replace(/\D/g, '');
    if (!/^09\d{9}$/.test(clean)) {
      setErrorBanner('شماره همراه معتبر ایران (09XXXXXXXXX) را وارد کنید.');
      return;
    }
    setPhone(clean);
    if (getApiMode() === 'gateway') {
      setIsBusy(true);
      const res = await eshraghApi.identity.sendOtp(clean, channel);
      setIsBusy(false);
      if (!res.ok) {
        setErrorBanner(res.messageFa);
        notify('error', 'ارسال کد تأیید انجام نشد', res.messageFa);
        return;
      }
      setOtpSent(true);
      setDigits(['', '', '', '']);
      setResendTimer(res.data.retryAfterSeconds ?? 60);
      setBotUrl(res.data.botUrl ?? null);
      setBaleApprovalToken(res.data.baleApprovalToken ?? null);
      notify(
        'success',
        res.data.baleApprovalToken
          ? 'کد تأیید و دکمه ورود سریع بله ارسال شد'
          : 'کد تأیید ۴ رقمی ارسال شد'
      );
      setTimeout(() => refs.current[0]?.focus(), 60);
      return;
    }
    setOtpSent(true);
    setResendTimer(60);
    notify('info', 'کد تأیید ۴ رقمی ارسال شد', 'کد آزمایشی در محیط توسعه: ۱۲۳۴');
    setTimeout(() => refs.current[0]?.focus(), 60);
  };

  const handleDigit = async (idx: number, raw: string) => {
    const cleaned = toEnglishDigits(raw).replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[idx] = cleaned;
    setDigits(next);
    setErrorBanner(null);
    if (cleaned && idx < 3) refs.current[idx + 1]?.focus();

    if (next.join('').length === 4 && loginMode !== 'forgot') {
      const otpCode = next.join('');
      if (getApiMode() === 'gateway') {
        setIsBusy(true);
        const res = await eshraghApi.identity.verifyOtp(phone, otpCode, getSafeReturnTo());
        setIsBusy(false);
        if (!res.ok) {
          setErrorBanner(res.messageFa);
          notify('error', 'کد واردشده نادرست یا منقضی است', res.messageFa);
          return;
        }
        setBaleApprovalToken(null);
        await refreshFromGateway();
        notify(
          'success',
          res.data.isNewUser ? 'ثبت‌نام انجام شد؛ اطلاعات پایه را کامل کنید' : 'ورود موفق به سامانه اشراق'
        );
        router.push(res.data.nextPath || (res.data.profileCompleted ? '/dashboard' : '/profile-completion'));
        return;
      }
      if (otpCode === '1234') {
        loginDemo(phone);
        router.push('/dashboard');
      } else {
        setErrorBanner('کد واردشده نادرست است.');
      }
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner(null);
    const code = digits.join('');
    if (code.length !== 4 || newPassword.length < 8) {
      setErrorBanner('کد ۴ رقمی و گذرواژه جدید (حداقل ۸ نویسه) الزامی است.');
      return;
    }
    if (getApiMode() === 'gateway') {
      setIsBusy(true);
      const res = await eshraghApi.identity.passwordReset(phone, code, newPassword);
      setIsBusy(false);
      if (!res.ok) {
        setErrorBanner(res.messageFa);
        return;
      }
      notify('success', 'گذرواژه با موفقیت تغییر یافت؛ اکنون وارد شوید.');
      setLoginMode('password');
      setOtpSent(false);
      setDigits(['', '', '', '']);
      setNewPassword('');
    }
  };

  const currentChannel: 'sms' | 'bale' | 'both' =
    loginMode === 'bale_otp' ? 'bale' : loginMode === 'forgot' ? 'sms' : 'both';

  return (
    <div className="mobile-viewport-canvas">
      <div className="mobile-app-frame flex flex-col">
        <header className="bg-white border-b border-ui-border px-4 pt-5 pb-4 flex items-center justify-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${(process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '')}/assets/logo-eshragh.svg`}
            alt="لوگوی اشراق"
            className="h-11 w-11 object-contain shrink-0"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`${(process.env.NEXT_PUBLIC_BASE_PATH || '').replace(/\/+$/, '')}/assets/title-eshragh.png`}
            alt="شبکه کنشگری رسانه‌ای اشراق"
            className="h-9 max-w-[200px] object-contain"
          />
        </header>

        <main className="flex-1 px-4 pt-4 pb-8 motion-enter space-y-3">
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
                setOtpSent(false);
                setErrorBanner(null);
              }}
              className={`min-h-[46px] rounded-[9px] px-3 text-sm transition-colors whitespace-nowrap ${
                activeTab === 'login'
                  ? 'bg-brand-surface font-bold text-brand-primary shadow-xs'
                  : 'text-status-gray font-medium hover:text-brand-primary'
              }`}
            >
              ورود
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'register'}
              onClick={() => {
                setActiveTab('register');
                setLoginMode('otp');
                setOtpSent(false);
                setErrorBanner(null);
              }}
              className={`min-h-[46px] rounded-[9px] px-3 text-sm transition-colors whitespace-nowrap ${
                activeTab === 'register'
                  ? 'bg-brand-surface font-bold text-brand-primary shadow-xs'
                  : 'text-status-gray font-medium hover:text-brand-primary'
              }`}
            >
              ثبت‌نام
            </button>
          </div>

          {errorBanner && (
            <div role="alert" className="rounded-[12px] border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {errorBanner}
            </div>
          )}

          <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 shadow-sm space-y-4">
            {/* Shared Phone Input */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label htmlFor="login-phone" className="text-xs font-bold text-brand-primary">
                  شماره همراه
                </label>
                <bdi dir="ltr" className="text-xs text-status-gray tabular-nums">
                  {toPersianDigits(phone.length)} / ۱۱
                </bdi>
              </div>
              <div className="relative">
                <Phone className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                <input
                  id="login-phone"
                  type="tel"
                  inputMode="numeric"
                  maxLength={11}
                  dir="ltr"
                  value={phone}
                  onChange={(e) => setPhone(toEnglishDigits(e.target.value).replace(/\D/g, ''))}
                  placeholder="09XXXXXXXXX"
                  className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-3.5 text-center text-sm text-brand-text tabular-nums"
                />
              </div>
            </div>

            {activeTab === 'login' && loginMode === 'password' ? (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <label htmlFor="login-password" className="mb-1.5 block text-xs font-bold text-brand-primary">
                    رمز عبور
                  </label>
                  <div className="relative">
                    <Lock className="pointer-events-none absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-status-gray" />
                    <input
                      id="login-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="رمز عبور خود را وارد کنید"
                      className="min-h-[48px] w-full rounded-[12px] border border-ui-border-strong bg-brand-surface ps-10 pe-12 text-sm text-brand-text"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((p) => !p)}
                      aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                      className="absolute end-1 top-1/2 -translate-y-1/2 flex h-11 w-11 items-center justify-center text-status-gray"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isBusy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface shadow-sm disabled:opacity-60"
                >
                  {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>ورود به سامانه</span>}
                  {!isBusy && <ArrowLeft className="h-4 w-4" />}
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('otp');
                      setOtpSent(false);
                      setErrorBanner(null);
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-ui-subtle px-2 text-xs font-bold text-brand-primary"
                  >
                    <Smartphone className="h-4 w-4 shrink-0" />
                    <span>رمز یک‌بارمصرف</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('bale_otp');
                      setOtpSent(false);
                      setErrorBanner(null);
                    }}
                    className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-ui-subtle px-2 text-xs font-bold text-brand-primary"
                  >
                    <Send className="h-4 w-4 shrink-0 text-brand-tertiary" />
                    <span>ورود با بله</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('forgot');
                    setOtpSent(false);
                    setErrorBanner(null);
                  }}
                  className="flex min-h-[38px] w-full items-center justify-center gap-1.5 text-xs font-semibold text-status-gray hover:text-brand-primary"
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>فراموشی رمز عبور</span>
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="rounded-[10px] bg-ui-blue-soft px-3 py-2 text-xs font-medium text-brand-primary">
                  {activeTab === 'register'
                    ? 'ثبت‌نام سریع با تأیید شماره همراه (کد ۴ رقمی پیامک یا بله)'
                    : loginMode === 'bale_otp'
                      ? 'ورود سریع از طریق ربات بله (کد ۴ رقمی + دکمه تأیید آنی)'
                      : loginMode === 'forgot'
                        ? 'بازیابی رمز عبور با تأیید کد ۴ رقمی پیامکی'
                        : 'ورود با کد چهاررقمی پیامک و بله'}
                </div>

                {!otpSent ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleSendOtp(activeTab === 'register' ? 'both' : currentChannel)}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient text-sm font-bold text-white disabled:opacity-60"
                  >
                    {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <span>دریافت کد تأیید چهاررقمی</span>}
                    {!isBusy && <ArrowLeft className="h-4 w-4" />}
                  </button>
                ) : (
                  <form onSubmit={loginMode === 'forgot' ? handleResetPassword : (e) => e.preventDefault()} className="space-y-4">
                    {baleApprovalToken && (
                      <div className="flex items-center gap-2 rounded-[10px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                        <span>درخواست تأیید آنی به ربات بله ارسال شد؛ با زدن دکمه در بله، ورود خودکار انجام می‌شود.</span>
                      </div>
                    )}

                    <div dir="ltr" className="mx-auto grid max-w-[260px] grid-cols-4 gap-2.5">
                      {digits.map((d, i) => (
                        <input
                          key={i}
                          ref={(el) => {
                            refs.current[i] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={i === 0 ? 'one-time-code' : 'off'}
                          maxLength={1}
                          value={d ? toPersianDigits(d) : ''}
                          onChange={(e) => void handleDigit(i, e.target.value)}
                          aria-label={`رقم ${toPersianDigits(i + 1)}`}
                          className="h-12 w-full rounded-[12px] border border-ui-border-strong text-center text-base font-bold text-brand-primary"
                        />
                      ))}
                    </div>

                    {loginMode === 'forgot' && (
                      <div className="space-y-3">
                        <input
                          type="password"
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="رمز عبور جدید (حداقل ۸ نویسه)"
                          className="min-h-[44px] w-full rounded-[12px] border border-ui-border-strong px-3 text-sm"
                        />
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="min-h-[46px] w-full rounded-[12px] bg-brand-gradient text-sm font-bold text-white disabled:opacity-60"
                        >
                          ثبت رمز عبور جدید
                        </button>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs">
                      {resendTimer > 0 ? (
                        <span className="text-status-gray tabular-nums">
                          ارسال مجدد تا {toPersianDigits(resendTimer)} ثانیه دیگر
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void handleSendOtp(activeTab === 'register' ? 'both' : currentChannel)}
                          className="font-bold text-brand-primary underline"
                        >
                          ارسال مجدد کد
                        </button>
                      )}
                      {botUrl && (
                        <a
                          href={botUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="font-bold text-brand-tertiary underline"
                        >
                          باز کردن ربات بله
                        </a>
                      )}
                    </div>
                  </form>
                )}

                {activeTab === 'login' && (
                  <button
                    type="button"
                    onClick={() => {
                      setLoginMode('password');
                      setOtpSent(false);
                      setBaleApprovalToken(null);
                      setErrorBanner(null);
                    }}
                    className="min-h-[42px] w-full rounded-[12px] border border-ui-border bg-ui-subtle text-xs font-bold text-brand-primary"
                  >
                    بازگشت به ورود با رمز عبور
                  </button>
                )}
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
