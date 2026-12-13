import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, IdCard } from 'lucide-react';
import { EshraghLogo } from '../../components/brand/EshraghLogo';
import {
  FOREIGN_UNIQUE_CODE_LENGTH,
  IRAN_NATIONAL_CODE_LENGTH,
  sanitizeDigitsOnly,
  validateIranianNationalCode,
  validateForeignUniqueCode,
} from '../../lib/validation';
import { UserProfile } from '../../types/user';

interface InitialProfileCompletionPageProps {
  user: UserProfile;
  onComplete: (profile: Pick<UserProfile, 'identifierValue' | 'firstName' | 'lastName'>) => void;
}

export const InitialProfileCompletionPage: React.FC<
  InitialProfileCompletionPageProps
> = ({ user, onComplete }) => {
  const [nationalCode, setNationalCode] = useState(
    user.identifierValue || ''
  );
  const identifierLength =
    user.nationality === 'iranian'
      ? IRAN_NATIONAL_CODE_LENGTH
      : FOREIGN_UNIQUE_CODE_LENGTH;
  const identifierLabel =
    user.nationality === 'iranian'
      ? 'کد ملی ۱۰ رقمی'
      : 'کد یکتای اتباع ۱۲ رقمی';
  const [firstName, setFirstName] = useState(
    user.firstName === 'کاربر' ? '' : user.firstName
  );
  const [lastName, setLastName] = useState(
    user.lastName && !/^کاربر$/.test(user.lastName) ? user.lastName : ''
  );
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    if (user.nationality === 'iranian') {
      if (!validateIranianNationalCode(nationalCode)) {
        setError('کد ملی واردشده معتبر نیست.');
        return;
      }
    } else {
      const uniqueCodeError = validateForeignUniqueCode(nationalCode);
      if (uniqueCodeError) {
        setError(uniqueCodeError);
        return;
      }
    }
    if (!nationalCode.trim()) {
      setError('کد ملی یا کد یکتای هویتی الزامی است.');
      return;
    }
    if (!firstName.trim()) {
      setError('نام را وارد کنید.');
      return;
    }
    if (!lastName.trim()) {
      setError('نام خانوادگی را وارد کنید.');
      return;
    }

    onComplete({
      identifierValue: sanitizeDigitsOnly(
        nationalCode,
        identifierLength
      ),
      firstName: firstName.trim(),
      lastName: lastName.trim(),
    });
  };

  return (
    <div className="mobile-viewport-canvas">
      <main className="mobile-app-frame flex min-h-screen flex-col bg-brand-bg">
        <header className="bg-brand-gradient px-5 pb-8 pt-7 text-brand-surface">
          <EshraghLogo size="md" showTagline variant="onBrand" />
          <h1 className="mt-6 text-xl font-bold">تکمیل اطلاعات اولیه حساب</h1>
          <p className="mt-2 text-sm leading-7 text-brand-surface/85">
            برای ادامه، کد ملی و نام و نام خانوادگی واقعی خود را وارد کنید.
          </p>
        </header>

        <section className="flex-1 px-4 py-6">
          <form
            onSubmit={handleSubmit}
            className="space-y-4 rounded-2xl border border-ui-border bg-brand-surface p-4 shadow-sm"
          >
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ui-blue-soft text-brand-primary">
                <IdCard className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h2 className="font-bold text-brand-text">اطلاعات هویتی</h2>
                <p className="mt-1 text-xs leading-6 text-status-gray">
                  این اطلاعات برای شناسایی و حفظ اطلاعات فعالیت‌های شما استفاده می‌شود.
                </p>
              </div>
            </div>

            <label className="block space-y-1.5">
              <span className="text-xs font-bold text-brand-primary">
                {identifierLabel}
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={identifierLength}
                dir="ltr"
                required
                value={nationalCode}
                onChange={(event) => {
                  setNationalCode(
                    sanitizeDigitsOnly(
                      event.target.value,
                      identifierLength
                    )
                  );
                  setError(null);
                }}
                className="min-h-12 w-full rounded-xl border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text tabular-nums"
                placeholder={identifierLabel}
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-brand-primary">نام</span>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={(event) => {
                    setFirstName(event.target.value);
                    setError(null);
                  }}
                  className="min-h-12 w-full rounded-xl border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                  placeholder="نام"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs font-bold text-brand-primary">نام خانوادگی</span>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={lastName}
                  onChange={(event) => {
                    setLastName(event.target.value);
                    setError(null);
                  }}
                  className="min-h-12 w-full rounded-xl border border-ui-border-strong bg-brand-surface px-3 text-sm text-brand-text"
                  placeholder="نام خانوادگی"
                />
              </label>
            </div>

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
              <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
              تکمیل و ادامه
            </button>
          </form>
        </section>
      </main>
    </div>
  );
};
