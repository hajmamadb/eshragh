import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, KeyRound, Loader2, LockKeyhole, Save, ShieldAlert, Smartphone } from 'lucide-react';
import {
  clearTsmsAdminToken,
  fetchTsmsSettings,
  saveTsmsSettings,
  setTsmsAdminToken,
  TsmsPublicSettings,
} from '../../services/tsms-admin.service';

interface TsmsAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const TsmsAdminWorkspace: React.FC<TsmsAdminWorkspaceProps> = ({ onNotify }) => {
  const [settings, setSettings] = useState<TsmsPublicSettings | null>(null);
  const [token, setToken] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sender, setSender] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchTsmsSettings();
      setSettings(data);
      setUsername(data.username);
      setSender(data.sender);
    } catch (cause) {
      setSettings(null);
      setError(cause instanceof Error ? cause.message : 'دریافت تنظیمات TSMS انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setTsmsAdminToken(token);
    await load();
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const data = await saveTsmsSettings({ username, sender, ...(password ? { password } : {}) });
      setSettings(data);
      setPassword('');
      onNotify('success', 'تنظیمات TSMS ذخیره شد', data.configured ? 'سرویس برای ارسال پیامک آماده است.' : 'برای فعال‌شدن ارسال، هر سه مقدار را کامل کنید.');
    } catch (cause) {
      onNotify('error', 'ذخیره تنظیمات ناموفق بود', cause instanceof Error ? cause.message : undefined);
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <div className="flex items-center gap-2 p-6 text-sm text-status-gray"><Loader2 className="h-4 w-4 animate-spin" />در حال دریافت تنظیمات پیامک…</div>;

  if (!settings) return (
    <section className="mx-auto max-w-xl rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
      <div className="flex items-center gap-3"><LockKeyhole className="h-5 w-5 text-brand-primary" /><h2 className="text-base font-bold text-brand-primary">دسترسی امن به تنظیمات TSMS</h2></div>
      <p className="mt-3 text-sm leading-6 text-status-gray">توکن مدیریت سرویس‌ها باید در متغیر <code dir="ltr">TSMS_ADMIN_TOKEN</code> سرور تنظیم شده باشد. این توکن برای تنظیمات TSMS و ربات بله به‌کار می‌رود و فقط در نشست فعلی مرورگر نگهداری می‌شود.</p>
      <form onSubmit={unlock} className="mt-5 space-y-3">
        <input type="password" autoComplete="current-password" value={token} onChange={(event) => setToken(event.target.value)} className="min-h-12 w-full rounded-xl border border-ui-border-strong px-3 text-sm" placeholder="توکن مدیریت سرویس‌ها" aria-label="توکن مدیریت سرویس‌ها" />
        {error && <p role="alert" className="text-sm text-status-red">{error}</p>}
        <button disabled={!token.trim()} className="min-h-11 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50">بررسی دسترسی</button>
      </form>
    </section>
  );

  return (
    <div className="mx-auto max-w-3xl space-y-5" data-eshragh-module="TsmsAdminWorkspace">
      <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3"><Smartphone className="h-5 w-5 text-brand-primary" /><div><h2 className="text-base font-bold text-brand-primary">سرویس پیامکی TSMS</h2><p className="mt-1 text-xs text-status-gray">ارسال پیامک کد تأیید از طریق درگاه TSMS</p></div></div>
          <span className={`rounded-full px-3 py-1 text-xs font-bold ${settings.configured ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-700'}`}>{settings.configured ? 'تنظیم و آماده' : 'نیازمند تنظیم'}</span>
        </div>

        <form onSubmit={save} className="mt-6 space-y-4">
          <label className="block space-y-1.5"><span className="text-sm font-bold text-brand-text">نام کاربری پنل TSMS</span><input required autoComplete="username" maxLength={120} value={username} onChange={(event) => setUsername(event.target.value)} className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm" /></label>
          <label className="block space-y-1.5"><span className="flex items-center gap-2 text-sm font-bold text-brand-text"><KeyRound className="h-4 w-4" />رمز عبور پنل TSMS</span><input type="password" autoComplete="new-password" maxLength={240} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={settings.hasPassword ? 'برای حفظ رمز ذخیره‌شده خالی بگذارید' : 'رمز عبور TSMS'} className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm" /><span className="text-xs text-status-gray">رمز فقط سمت سرور ذخیره می‌شود و دوباره در داشبورد نمایش داده نمی‌شود.</span></label>
          <label className="block space-y-1.5"><span className="text-sm font-bold text-brand-text">شماره خط ارسال‌کننده</span><input required maxLength={40} value={sender} onChange={(event) => setSender(event.target.value)} dir="ltr" className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm" placeholder="شماره اختصاصی ارسال پیامک" /></label>
          <div className="flex flex-wrap items-center gap-3 pt-2"><button disabled={saving} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-60">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}ذخیره تنظیمات</button><button type="button" onClick={() => { clearTsmsAdminToken(); setSettings(null); setError('توکن مدیریت پاک شد. برای ادامه دوباره وارد کنید.'); }} className="min-h-11 rounded-xl border border-ui-border px-4 text-sm font-medium text-status-gray">قفل تنظیمات</button></div>
        </form>
      </section>

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" /><p>ذخیره‌سازی اعتبارنامه، پیامک آزمایشی ارسال نمی‌کند. پس از ذخیره، ارسال کدهای ورود از تنظیمات جدید استفاده می‌کند.</p><CheckCircle2 className="hidden" /></div>
    </div>
  );
};
