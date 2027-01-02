'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Eye, EyeOff, Lock, Phone, Send, Smartphone } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { toEnglishDigits, toPersianDigits } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

export default function AuthPage() {
  const router = useRouter();
  const { loginDemo, refreshFromGateway, notify } = useEshragh();

  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [loginMode, setLoginMode] = useState<'password' | 'otp'>('password');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [otpSent, setOtpSent] = useState(false);
  const [digits, setDigits] = useState(['', '', '', '']);
  const refs = useRef<Array<HTMLInputElement | null>>([]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = toEnglishDigits(phone).replace(/\D/g, '');
    if (!/^09\d{9}$/.test(clean) || password.length < 4) {
      notify('error', 'شماره یا گذرواژه نامعتبر است');
      return;
    }
    if (getApiMode() === 'gateway') {
      const res = await eshraghApi.identity.passwordLogin(clean, password);
      if (!res.ok) {
        notify('error', 'ورود ناموفق', res.messageFa);
        return;
      }
      await refreshFromGateway();
      notify('success', 'ورود موفق به سامانه اشراق');
      router.push(res.data.profileCompleted ? '/dashboard' : '/profile-completion');
      return;
    }
    loginDemo(clean);
    router.push('/dashboard');
  };

  const handleSendOtp = async () => {
    const clean = toEnglishDigits(phone).replace(/\D/g, '');
    if (!/^09\d{9}$/.test(clean)) {
      notify('error', 'شماره همراه معتبر نیست');
      return;
    }
    setPhone(clean);
    if (getApiMode() === 'gateway') {
      const res = await eshraghApi.identity.sendOtp(clean, 'both');
      if (!res.ok) {
        notify('error', 'ارسال کد تأیید انجام نشد', res.messageFa);
        return;
      }
      setOtpSent(true);
      notify('success', 'کد تأیید ۴ رقمی ارسال شد');
      setTimeout(() => refs.current[0]?.focus(), 60);
      return;
    }
    setOtpSent(true);
    notify('info', 'کد تأیید ۴ رقمی ارسال شد', 'کد آزمایشی در حالت ماک: ۱۲۳۴');
    setTimeout(() => refs.current[0]?.focus(), 60);
  };

  const handleDigit = async (idx: number, raw: string) => {
    const cleaned = toEnglishDigits(raw).replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[idx] = cleaned;
    setDigits(next);
    if (cleaned && idx < 3) refs.current[idx + 1]?.focus();
    if (next.join('').length === 4) {
      const otpCode = next.join('');
      if (getApiMode() === 'gateway') {
        const res = await eshraghApi.identity.verifyOtp(phone, otpCode);
        if (!res.ok) {
          notify('error', 'کد واردشده نادرست یا منقضی است', res.messageFa);
          return;
        }
        await refreshFromGateway();
        notify('success', 'ورود موفق به سامانه اشراق');
        router.push('/dashboard');
        return;
      }
      if (otpCode === '1234') {
        loginDemo(phone);
        router.push('/dashboard');
      } else {
        notify('error', 'کد واردشده نادرست است', 'کد دمو: ۱۲۳۴');
      }
    }
  };

  return (
    <div className="mobile-viewport-canvas">
      <div className="mobile-app-frame flex flex-col">
        {/* Clean White Brand Header — 1:1 with original AuthPage */}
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
          {/* Segmented Auth Tabs OUTSIDE & ABOVE the main card */}
          <div
            role="tablist"
            aria-label="حالت ورود یا ثبت‌نام"
            className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-ui-border bg-ui-subtle p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'login'}
              onClick={() => setActiveTab('login')}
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
              onClick={() => setActiveTab('register')}
              className={`min-h-[46px] rounded-[9px] px-3 text-sm transition-colors whitespace-nowrap ${
                activeTab === 'register'
                  ? 'bg-brand-surface font-bold text-brand-primary shadow-xs'
                  : 'text-status-gray font-medium hover:text-brand-primary'
              }`}
            >
              ثبت‌نام
            </button>
          </div>

          <div className="rounded-[16px] border border-ui-border bg-brand-surface p-4 shadow-sm">
            {activeTab === 'login' ? (
              loginMode === 'password' ? (
                <form onSubmit={handlePasswordSubmit} className="space-y-4">
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label htmlFor="login-phone" className="text-xs font-bold text-brand-primary">
                        شماره همراه (نام کاربری)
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
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient px-4 text-sm font-bold text-brand-surface shadow-sm"
                  >
                    <span>ورود به سامانه</span>
                    <ArrowLeft className="h-4 w-4" />
                  </button>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode('otp');
                        setOtpSent(false);
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-ui-subtle px-2 text-xs font-bold text-brand-primary"
                    >
                      <Smartphone className="h-4 w-4 shrink-0" />
                      <span>رمز یک‌بارمصرف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLoginMode('otp');
                        setOtpSent(false);
                      }}
                      className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-[12px] border border-ui-border-strong bg-ui-subtle px-2 text-xs font-bold text-brand-primary"
                    >
                      <Send className="h-4 w-4 shrink-0 text-brand-tertiary" />
                      <span>ورود با بله</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs font-bold text-brand-primary">
                    ورود با کد چهاررقمی پیامک / بله
                  </div>
                  {!otpSent ? (
                    <button
                      type="button"
                      onClick={handleSendOtp}
                      className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[12px] bg-brand-gradient text-sm font-bold text-white"
                    >
                      <span>دریافت کد تأیید چهاررقمی</span>
                      <ArrowLeft className="h-4 w-4" />
                    </button>
                  ) : (
                    <>
                      <p className="rounded-[10px] bg-ui-blue-soft px-3 py-2 text-xs text-brand-primary">
                        کد دمو در حالت بدون دیتابیس: <strong>۱۲۳۴</strong>
                      </p>
                      <div dir="ltr" className="mx-auto grid max-w-[260px] grid-cols-4 gap-2.5">
                        {digits.map((d, i) => (
                          <input
                            key={i}
                            ref={(el) => {
                              refs.current[i] = el;
                            }}
                            type="text"
                            inputMode="numeric"
                            maxLength={1}
                            value={d ? toPersianDigits(d) : ''}
                            onChange={(e) => handleDigit(i, e.target.value)}
                            aria-label={`رقم ${toPersianDigits(i + 1)}`}
                            className="h-12 w-full rounded-[12px] border border-ui-border-strong text-center text-base font-bold text-brand-primary"
                          />
                        ))}
                      </div>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => setLoginMode('password')}
                    className="min-h-[42px] w-full rounded-[12px] border border-ui-border bg-ui-subtle text-xs font-bold text-brand-primary"
                  >
                    بازگشت به ورود با رمز عبور
                  </button>
                </div>
              )
            ) : (
              <div className="space-y-3">
                <div className="rounded-[12px] border border-indigo-200 bg-indigo-50/40 p-3.5 space-y-1.5 text-xs">
                  <div className="font-extrabold text-brand-primary">منشور شبکه کنشگری اشراق</div>
                  <p className="leading-6 text-brand-text">
                    در فاز ۱ (نسخه مستقل Next.js 15 بدون دیتابیس) می‌توانید از تب «ورود» با کد
                    دمو ۱۲۳۴ یا هر رمز بالای ۴ نویسه مستقیماً وارد سامانه شوید.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('login')}
                  className="flex min-h-[46px] w-full items-center justify-center rounded-[12px] bg-brand-gradient text-xs font-bold text-white"
                >
                  ادامه از تب ورود
                </button>
              </div>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
