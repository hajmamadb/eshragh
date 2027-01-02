'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Fingerprint, KeyRound, LogOut, ShieldCheck, Smartphone, Trash2 } from 'lucide-react';
import { eshraghApi, getApiMode } from '@/lib/api/client';
import { formatRelativeFa } from '@/lib/persian';
import { useEshragh } from '@/lib/store/eshragh-store';

interface SecurityStatusState {
  hasPassword: boolean;
  shahkarVerified: boolean;
  shahkarVerifiedAt?: string;
  baleLinked: boolean;
  passkeys: Array<{ credentialId: string; label: string; createdAtUtc: string }>;
  activeSessions: Array<{
    sessionId: string;
    userAgent: string;
    ipAddress: string;
    createdAt: string;
    expiresAt: string;
    isCurrent: boolean;
  }>;
}

export default function SecuritySetupPage() {
  const { notify, refreshFromGateway } = useEshragh();
  const [status, setStatus] = useState<SecurityStatusState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [nationality, setNationality] = useState<'iranian' | 'foreign'>('iranian');
  const [nationalId, setNationalId] = useState('');
  const [busy, setBusy] = useState(false);
  const [passkeySupported, setPasskeySupported] = useState(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setError('');
    if (getApiMode() === 'mock') {
      setStatus({
        hasPassword: false,
        shahkarVerified: false,
        baleLinked: true,
        passkeys: [],
        activeSessions: [],
      });
      setLoading(false);
      return;
    }
    const res = await eshraghApi.identity.getSecurityStatus();
    if (!res.ok) {
      setError(res.messageFa);
      setLoading(false);
      return;
    }
    setStatus(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    setPasskeySupported(typeof window !== 'undefined' && typeof window.PublicKeyCredential !== 'undefined');
    void loadStatus();
  }, [loadStatus]);

  const handleSavePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      notify('error', 'گذرواژه باید حداقل ۸ کاراکتر باشد');
      return;
    }
    setBusy(true);
    const res = status?.hasPassword && currentPassword
      ? await eshraghApi.identity.passwordChange(currentPassword, newPassword)
      : await eshraghApi.identity.passwordSetup(newPassword, currentPassword || undefined);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'ثبت گذرواژه انجام نشد', res.messageFa);
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    notify('success', 'گذرواژه با موفقیت تنظیم شد');
    await loadStatus();
  };

  const handleShahkar = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const res = await eshraghApi.identity.verifyShahkar(nationalId.trim(), nationality);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'بررسی کد ملی انجام نشد', res.messageFa);
      return;
    }
    notify(res.data.shahkarVerified ? 'success' : 'info', res.data.messageFa);
    await loadStatus();
    await refreshFromGateway();
  };

  const handleRevokeAll = async (keepCurrent: boolean) => {
    setBusy(true);
    const res = await eshraghApi.identity.revokeAllSessions(keepCurrent);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'خروج از نشست‌ها انجام نشد', res.messageFa);
      return;
    }
    notify('success', keepCurrent ? 'سایر نشست‌ها بسته شدند' : 'از همه نشست‌ها خارج شدید');
    await loadStatus();
  };

  const handleAddPasskey = async () => {
    if (!passkeySupported) {
      notify('info', 'این مرورگر از Passkey پشتیبانی نمی‌کند');
      return;
    }
    const credentialId = `pk-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    setBusy(true);
    const res = await eshraghApi.identity.registerPasskey(credentialId, 'دستگاه فعلی');
    setBusy(false);
    if (!res.ok) {
      notify('error', 'ثبت Passkey انجام نشد', res.messageFa);
      return;
    }
    notify('success', 'کلید عبور (Passkey) ثبت شد');
    await loadStatus();
  };

  const handleRemovePasskey = async (id: string) => {
    setBusy(true);
    const res = await eshraghApi.identity.deletePasskey(id);
    setBusy(false);
    if (!res.ok) {
      notify('error', 'حذف Passkey انجام نشد', res.messageFa);
      return;
    }
    notify('info', 'کلید عبور حذف شد');
    await loadStatus();
  };

  return (
    <div className="space-y-4 pb-6">
      <header className="rounded-2xl border border-ui-border bg-white p-4">
        <div className="flex items-center gap-2 text-brand-primary">
          <ShieldCheck className="h-5 w-5" />
          <h1 className="text-base font-bold">امنیت ورود و مدیریت نشست‌ها</h1>
        </div>
        <p className="mt-1 text-xs text-status-gray">
          گذرواژه، احراز شاهکار، کلید عبور (Passkey) و نشست‌های فعال حساب شما
        </p>
      </header>

      {loading && (
        <div className="rounded-2xl border border-ui-border bg-white p-6 text-center text-xs text-status-gray">
          در حال دریافت وضعیت امنیتی...
        </div>
      )}

      {!loading && error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-4 text-xs text-rose-800">
          {error}
        </div>
      )}

      {!loading && status && (
        <>
          <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-xl border border-ui-border bg-white p-3">
              <div className="text-[11px] text-status-gray">گذرواژه</div>
              <div className={`mt-1 text-xs font-bold ${status.hasPassword ? 'text-status-green' : 'text-amber-700'}`}>
                {status.hasPassword ? 'تنظیم‌شده' : 'تنظیم‌نشده'}
              </div>
            </div>
            <div className="rounded-xl border border-ui-border bg-white p-3">
              <div className="text-[11px] text-status-gray">شاهکار</div>
              <div className={`mt-1 text-xs font-bold ${status.shahkarVerified ? 'text-status-green' : 'text-amber-700'}`}>
                {status.shahkarVerified ? 'تأییدشده' : 'در انتظار'}
              </div>
            </div>
            <div className="rounded-xl border border-ui-border bg-white p-3">
              <div className="text-[11px] text-status-gray">اتصال بله</div>
              <div className={`mt-1 text-xs font-bold ${status.baleLinked ? 'text-status-green' : 'text-status-gray'}`}>
                {status.baleLinked ? 'متصل' : 'نامتصل'}
              </div>
            </div>
            <div className="rounded-xl border border-ui-border bg-white p-3">
              <div className="text-[11px] text-status-gray">نشست فعال</div>
              <div className="mt-1 text-xs font-bold text-brand-primary">
                {status.activeSessions.length} دستگاه
              </div>
            </div>
          </section>

          <form onSubmit={handleSavePassword} className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
              <KeyRound className="h-4 w-4" />
              <span>تنظیم یا تغییر گذرواژه</span>
            </div>
            {status.hasPassword && (
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="گذرواژه فعلی"
                className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
              />
            )}
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="گذرواژه جدید (حداقل ۸ کاراکتر)"
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="min-h-[40px] rounded-xl bg-brand-primary px-4 text-xs font-bold text-white disabled:opacity-60"
            >
              ذخیره گذرواژه
            </button>
          </form>

          <form onSubmit={handleShahkar} className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
              <CheckCircle2 className="h-4 w-4" />
              <span>تطبیق هویتی (شاهکار)</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setNationality('iranian');
                  setNationalId('');
                }}
                className={`min-h-[36px] rounded-xl border text-xs font-bold ${
                  nationality === 'iranian' ? 'border-brand-primary bg-ui-blue-soft text-brand-primary' : 'border-ui-border bg-white text-status-gray'
                }`}
              >
                ایرانی (کد ملی ۱۰ رقمی)
              </button>
              <button
                type="button"
                onClick={() => {
                  setNationality('foreign');
                  setNationalId('');
                }}
                className={`min-h-[36px] rounded-xl border text-xs font-bold ${
                  nationality === 'foreign' ? 'border-brand-primary bg-ui-blue-soft text-brand-primary' : 'border-ui-border bg-white text-status-gray'
                }`}
              >
                اتباع (کد یکتا ۱۲ رقمی)
              </button>
            </div>
            <input
              type="text"
              dir="ltr"
              required
              maxLength={nationality === 'foreign' ? 12 : 10}
              value={nationalId}
              onChange={(e) => setNationalId(e.target.value.replace(/\D/g, '').slice(0, nationality === 'foreign' ? 12 : 10))}
              placeholder={nationality === 'foreign' ? 'کد یکتای اتباع ۱۲ رقمی' : 'کد ملی ۱۰ رقمی'}
              className="h-10 w-full rounded-xl border border-ui-border-strong px-3 text-xs font-bold tracking-widest"
            />
            <button
              type="submit"
              disabled={busy || nationalId.length !== (nationality === 'foreign' ? 12 : 10)}
              className="min-h-[40px] rounded-xl bg-brand-accent px-4 text-xs font-bold text-white disabled:opacity-60"
            >
              بررسی و ثبت کد هویتی
            </button>
          </form>

          <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
                <Fingerprint className="h-4 w-4" />
                <span>کلید عبور (Passkey)</span>
              </div>
              <button
                type="button"
                disabled={busy || !passkeySupported}
                onClick={handleAddPasskey}
                className="min-h-[34px] rounded-lg border border-ui-border-strong bg-ui-subtle px-3 text-[11px] font-bold text-brand-primary disabled:opacity-50"
              >
                ثبت دستگاه جدید
              </button>
            </div>
            {!passkeySupported && (
              <p className="text-[11px] text-status-gray">مرورگر فعلی از WebAuthn / Passkey پشتیبانی نمی‌کند.</p>
            )}
            {status.passkeys.length === 0 ? (
              <p className="text-xs text-status-gray">هیچ کلید عبوری ثبت نشده است.</p>
            ) : (
              <div className="space-y-2">
                {status.passkeys.map((pk) => (
                  <div key={pk.credentialId} className="flex items-center justify-between rounded-xl border border-ui-border px-3 py-2 text-xs">
                    <div>
                      <div className="font-bold text-brand-primary">{pk.label}</div>
                      <div className="text-[11px] text-status-gray">{formatRelativeFa(pk.createdAtUtc)}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemovePasskey(pk.credentialId)}
                      className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50"
                      aria-label="حذف Passkey"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-ui-border bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-sm font-bold text-brand-primary">
                <Smartphone className="h-4 w-4" />
                <span>نشست‌های فعال</span>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRevokeAll(true)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-ui-border-strong px-3 text-[11px] font-bold text-brand-primary"
                >
                  بستن سایر دستگاه‌ها
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleRevokeAll(false)}
                  className="inline-flex min-h-[34px] items-center gap-1 rounded-lg bg-rose-700 px-3 text-[11px] font-bold text-white"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>خروج از همه نشست‌ها</span>
                </button>
              </div>
            </div>
            {status.activeSessions.length === 0 ? (
              <p className="text-xs text-status-gray">نشست فعالی ثبت نشده است.</p>
            ) : (
              <div className="space-y-2">
                {status.activeSessions.map((s) => (
                  <div key={s.sessionId} className="flex items-center justify-between rounded-xl border border-ui-border px-3 py-2 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-bold text-brand-primary">{s.userAgent}</div>
                      <div className="text-[11px] text-status-gray">{s.ipAddress || '—'} · {formatRelativeFa(s.createdAt)}</div>
                    </div>
                    {s.isCurrent && (
                      <span className="shrink-0 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                        نشست فعلی
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
