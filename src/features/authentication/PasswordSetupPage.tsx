import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { EshraghLogo } from '../../components/brand/EshraghLogo';
import { registerQuickLoginCredential } from '../../services/auth.service';
import { UserProfile } from '../../types/user';

interface PasswordSetupPageProps {
  user: UserProfile;
  onPasswordSet: (password: string) => void | Promise<void>;
  onComplete: () => void;
}

export const PasswordSetupPage: React.FC<PasswordSetupPageProps> = ({
  user,
  onPasswordSet,
  onComplete,
}) => {
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPasswordSaved, setIsPasswordSaved] = useState(false);
  const [isRegisteringQuickLogin, setIsRegisteringQuickLogin] = useState(false);
  const [quickLoginReady, setQuickLoginReady] = useState(false);

  const handlePasswordSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('رمز عبور باید دست‌کم ۸ نویسه باشد.');
      return;
    }
    if (password !== confirmation) {
      setError('تکرار رمز عبور با رمز واردشده یکسان نیست.');
      return;
    }
    try {
      await onPasswordSet(password);
      setIsPasswordSaved(true);
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : 'ذخیره رمز عبور انجام نشد.'
      );
    }
  };

  const handleRegisterQuickLogin = async () => {
    setError(null);
    setIsRegisteringQuickLogin(true);
    try {
      await registerQuickLoginCredential(user);
      setQuickLoginReady(true);
    } catch (registrationError) {
      setError(
        registrationError instanceof Error
          ? registrationError.message
          : 'ثبت ورود سریع در این دستگاه انجام نشد.'
      );
    } finally {
      setIsRegisteringQuickLogin(false);
    }
  };

  return (
    <div className="mobile-viewport-canvas">
      <main className="mobile-app-frame flex min-h-screen flex-col bg-brand-bg">
        <header className="bg-brand-gradient px-5 pb-8 pt-7 text-brand-surface">
          <EshraghLogo size="md" showTagline variant="onBrand" />
          <h1 className="mt-6 text-xl font-bold">تکمیل امنیت حساب کاربری</h1>
          <p className="mt-2 text-sm leading-7 text-brand-surface/85">
            پیش از ادامه، برای حساب خود رمز عبور تعیین کنید و در صورت تمایل ورود سریع این
            دستگاه را فعال کنید.
          </p>
        </header>

        <section className="flex-1 space-y-5 px-4 py-6">
          {!isPasswordSaved ? (
            <form
              onSubmit={handlePasswordSubmit}
              className="space-y-4 rounded-2xl border border-ui-border bg-brand-surface p-4 shadow-sm"
            >
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ui-blue-soft text-brand-primary">
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-bold text-brand-text">تنظیم رمز عبور</h2>
                  <p className="mt-1 text-xs leading-6 text-status-gray">
                    رمز عبور جدید حداقل ۸ نویسه داشته باشد.
                  </p>
                </div>
              </div>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-brand-primary">رمز عبور جدید</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                  placeholder="حداقل ۸ نویسه"
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-brand-primary">تکرار رمز عبور</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  required
                  value={confirmation}
                  onChange={(event) => setConfirmation(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                  placeholder="رمز عبور را دوباره وارد کنید"
                />
              </label>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs leading-6 text-status-red"
                >
                  <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                ثبت رمز عبور
              </button>
            </form>
          ) : (
            <div className="space-y-4 rounded-2xl border border-ui-border bg-brand-surface p-4 shadow-sm">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ui-green-soft text-status-green">
                  <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h2 className="font-bold text-brand-text">رمز عبور تنظیم شد</h2>
                  <p className="mt-1 text-xs leading-6 text-status-gray">
                    برای دفعات بعد، می‌توانید ورود سریع را با سازوکار امنیتی دستگاه خود
                    فعال کنید.
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isRegisteringQuickLogin || quickLoginReady}
                onClick={() => void handleRegisterQuickLogin()}
                className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl border border-brand-primary/30 bg-ui-blue-soft px-4 text-sm font-bold text-brand-primary disabled:opacity-70"
              >
                {isRegisteringQuickLogin ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : quickLoginReady ? (
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Fingerprint className="h-5 w-5" aria-hidden="true" />
                )}
                {quickLoginReady
                  ? 'ورود سریع این دستگاه فعال شد'
                  : 'تنظیم ورود سریع با اثر انگشت یا Passkey'}
              </button>
              <p className="text-xs leading-6 text-status-gray">
                روش‌های قابل استفاده، مانند اثر انگشت، تشخیص چهره یا قفل دستگاه، به
                امکانات مرورگر و دستگاه شما بستگی دارد.
              </p>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-status-red/30 bg-ui-red-soft px-3 py-2.5 text-xs leading-6 text-status-red"
                >
                  <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="button"
                onClick={onComplete}
                className="flex min-h-12 w-full items-center justify-center rounded-xl bg-brand-gradient px-4 text-sm font-bold text-brand-surface"
              >
                ادامه به سامانه
              </button>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
