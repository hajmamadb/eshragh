import React, { useCallback, useEffect, useState } from 'react';
import {
  Bot,
  Copy,
  KeyRound,
  Loader2,
  LockKeyhole,
  RefreshCw,
  Save,
  ShieldAlert,
} from 'lucide-react';
import {
  BalePublicSettings,
  DEFAULT_OTP_MESSAGE_TEMPLATE,
  fetchBaleSettings,
  rotateBaleWebhookSecret,
  saveBaleSettings,
  setTsmsAdminToken,
} from '../../services/tsms-admin.service';

interface BaleAdminWorkspaceProps {
  onNotify: (type: 'success' | 'info' | 'error', title: string, description?: string) => void;
}

export const BaleAdminWorkspace: React.FC<BaleAdminWorkspaceProps> = ({ onNotify }) => {
  const [settings, setSettings] = useState<BalePublicSettings | null>(null);
  const [adminToken, setAdminToken] = useState('');
  const [botUsername, setBotUsername] = useState('');
  const [botToken, setBotToken] = useState('');
  const [webhookSecret, setWebhookSecret] = useState('');
  const [otpMessageTemplate, setOtpMessageTemplate] = useState(DEFAULT_OTP_MESSAGE_TEMPLATE);
  const [clearBotToken, setClearBotToken] = useState(false);
  const [clearWebhookSecret, setClearWebhookSecret] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const current = await fetchBaleSettings();
      setSettings(current);
      setBotUsername(current.botUsername);
      setOtpMessageTemplate(current.otpMessageTemplate || DEFAULT_OTP_MESSAGE_TEMPLATE);
    } catch (error) {
      setSettings(null);
      setLoadError(
        error instanceof Error ? error.message : 'دریافت تنظیمات ربات بله انجام نشد.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const unlock = async (event: React.FormEvent) => {
    event.preventDefault();
    setTsmsAdminToken(adminToken);
    await load();
  };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const updated = await saveBaleSettings({
        botUsername,
        otpMessageTemplate,
        ...(botToken.trim() ? { botToken: botToken.trim() } : {}),
        ...(webhookSecret.trim() ? { webhookSecret: webhookSecret.trim() } : {}),
        ...(clearBotToken ? { clearBotToken: true } : {}),
        ...(clearWebhookSecret ? { clearWebhookSecret: true } : {}),
      });
      setSettings(updated);
      setOtpMessageTemplate(updated.otpMessageTemplate || DEFAULT_OTP_MESSAGE_TEMPLATE);
      setBotToken('');
      setWebhookSecret('');
      setClearBotToken(false);
      setClearWebhookSecret(false);
      onNotify(
        'success',
        'تنظیمات ربات بله ذخیره شد',
        updated.configured
          ? 'ربات و webhook پیکربندی شده‌اند.'
          : 'برای فعال‌شدن ارسال، نام کاربری، توکن و کلید webhook را کامل کنید.'
      );
    } catch (error) {
      onNotify(
        'error',
        'ذخیره تنظیمات بله ناموفق بود',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const rotateSecret = async () => {
    if (
      settings?.hasWebhookSecret &&
      !window.confirm('کلید جدید، URL فعلی webhook را باطل می‌کند. ادامه می‌دهید؟')
    ) {
      return;
    }
    setSaving(true);
    try {
      const updated = await rotateBaleWebhookSecret();
      setSettings(updated);
      setWebhookSecret('');
      setClearWebhookSecret(false);
      onNotify(
        'success',
        'کلید webhook ساخته شد',
        'URL جدید را در متد setWebhook بله ثبت کنید.'
      );
    } catch (error) {
      onNotify(
        'error',
        'ساخت کلید webhook ناموفق بود',
        error instanceof Error ? error.message : undefined
      );
    } finally {
      setSaving(false);
    }
  };

  const copyWebhookUrl = async () => {
    if (!settings?.webhookPath) return;
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${settings.webhookPath}`);
      onNotify('success', 'آدرس webhook کپی شد');
    } catch {
      onNotify('error', 'کپی آدرس webhook انجام نشد', 'آدرس را به‌صورت دستی کپی کنید.');
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-status-gray">
        <Loader2 className="h-4 w-4 animate-spin" />
        در حال دریافت تنظیمات ربات بله…
      </div>
    );
  }

  if (!settings) {
    return (
      <section className="mx-auto max-w-xl rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex items-center gap-3">
          <LockKeyhole className="h-5 w-5 text-brand-primary" />
          <h2 className="text-base font-bold text-brand-primary">دسترسی امن به تنظیمات ربات بله</h2>
        </div>
        <p className="mt-3 text-sm leading-6 text-status-gray">
          توکن مدیریت سرویس‌ها باید در متغیر <code dir="ltr">TSMS_ADMIN_TOKEN</code> سرور تنظیم شده باشد.
          توکن ربات بله در مرورگر ذخیره یا نمایش داده نمی‌شود.
        </p>
        <form onSubmit={unlock} className="mt-5 space-y-3">
          <input
            type="password"
            autoComplete="current-password"
            value={adminToken}
            onChange={(event) => setAdminToken(event.target.value)}
            className="min-h-12 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
            placeholder="توکن مدیریت سرویس‌ها"
            aria-label="توکن مدیریت سرویس‌ها"
          />
          {loadError && <p role="alert" className="text-sm text-status-red">{loadError}</p>}
          <button
            disabled={!adminToken.trim()}
            className="min-h-11 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-50"
          >
            بررسی دسترسی
          </button>
        </form>
      </section>
    );
  }

  const webhookUrl = settings.webhookPath
    ? `${window.location.origin}${settings.webhookPath}`
    : '';

  return (
    <div className="mx-auto max-w-3xl space-y-5" data-eshragh-module="BaleAdminWorkspace">
      <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <Bot className="h-5 w-5 text-brand-primary" />
            <div>
              <h2 className="text-base font-bold text-brand-primary">ربات بله برای کد ورود</h2>
              <p className="mt-1 text-xs text-status-gray">
                اطلاعات دسترسی فقط سمت سرور ذخیره می‌شوند.
              </p>
            </div>
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${
              settings.configured
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-amber-50 text-amber-700'
            }`}
          >
            {settings.configured ? 'تنظیم و آماده' : 'نیازمند تنظیم'}
          </span>
        </div>

        <form onSubmit={save} className="mt-6 space-y-4">
          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-brand-text">نام کاربری ربات بله</span>
            <input
              required
              maxLength={64}
              value={botUsername}
              onChange={(event) => setBotUsername(event.target.value)}
              dir="ltr"
              className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
              placeholder="مثلاً eshragh_bot"
            />
            {settings.botUrl && (
              <a
                href={settings.botUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-block text-xs font-bold text-brand-primary underline"
              >
                بازکردن ربات در بله
              </a>
            )}
          </label>

          <label className="block space-y-1.5">
            <span className="flex items-center gap-2 text-sm font-bold text-brand-text">
              <KeyRound className="h-4 w-4" />
              توکن ربات
            </span>
            <input
              type="password"
              autoComplete="new-password"
              maxLength={512}
              value={botToken}
              onChange={(event) => setBotToken(event.target.value)}
              dir="ltr"
              className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
              placeholder={settings.hasBotToken ? 'ذخیره شده؛ برای حفظ، خالی بگذارید' : 'توکن دریافتی از BotFather'}
            />
            {settings.hasBotToken && (
              <label className="inline-flex items-center gap-2 text-xs text-status-gray">
                <input
                  type="checkbox"
                  checked={clearBotToken}
                  onChange={(event) => setClearBotToken(event.target.checked)}
                />
                پاک‌کردن توکن ذخیره‌شده
              </label>
            )}
          </label>

          <label className="block space-y-1.5">
            <span className="text-sm font-bold text-brand-text">کلید محرمانهٔ webhook</span>
            <input
              type="password"
              autoComplete="new-password"
              maxLength={256}
              value={webhookSecret}
              onChange={(event) => setWebhookSecret(event.target.value)}
              dir="ltr"
              className="min-h-11 w-full rounded-xl border border-ui-border-strong px-3 text-sm"
              placeholder={settings.hasWebhookSecret ? 'ذخیره شده؛ برای حفظ، خالی بگذارید' : 'حداقل ۳۲ نویسه URL-safe'}
            />
            {settings.hasWebhookSecret && (
              <label className="inline-flex items-center gap-2 text-xs text-status-gray">
                <input
                  type="checkbox"
                  checked={clearWebhookSecret}
                  onChange={(event) => setClearWebhookSecret(event.target.checked)}
                />
                پاک‌کردن کلید webhook ذخیره‌شده
              </label>
            )}
          </label>

          <div className="space-y-2 rounded-xl border border-ui-border bg-brand-bg/50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="bale-otp-template" className="text-sm font-bold text-brand-text">
                متن پیام ارسال کد ورود (OTP)
              </label>
              <button
                type="button"
                onClick={() => setOtpMessageTemplate(DEFAULT_OTP_MESSAGE_TEMPLATE)}
                className="text-xs font-medium text-brand-primary underline"
              >
                بازگردانی متن پیش‌فرض
              </button>
            </div>
            <textarea
              id="bale-otp-template"
              rows={3}
              maxLength={500}
              value={otpMessageTemplate}
              onChange={(event) => setOtpMessageTemplate(event.target.value)}
              className="w-full rounded-xl border border-ui-border-strong bg-brand-surface p-3 text-sm leading-6"
              placeholder={DEFAULT_OTP_MESSAGE_TEMPLATE}
            />
            <p className="text-xs text-status-gray">
              عبارت <code dir="ltr">{'{otp}'}</code> به‌صورت خودکار با کد ۶ رقمی جایگزین می‌شود. این متن برای ارسال در ربات بله و پیامک استفاده می‌شود.
            </p>
            <div className="rounded-lg border border-dashed border-ui-border-strong bg-brand-surface p-3">
              <span className="block text-[11px] font-bold text-status-gray">پیش‌نمایش پیام ارسالی:</span>
              <pre className="mt-1 whitespace-pre-wrap font-sans text-xs leading-6 text-brand-text">
                {(otpMessageTemplate.trim() || DEFAULT_OTP_MESSAGE_TEMPLATE).replace(/\{otp\}/gi, '482915')}
              </pre>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              disabled={saving}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brand-primary px-5 text-sm font-bold text-white disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              ذخیره تنظیمات
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void rotateSecret()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-ui-border px-4 text-sm font-medium text-brand-primary disabled:opacity-60"
            >
              <RefreshCw className="h-4 w-4" />
              ساخت کلید webhook
            </button>
          </div>
        </form>
      </section>

      {webhookUrl && (
        <section className="rounded-2xl border border-ui-border bg-brand-surface p-5 sm:p-7">
          <h3 className="text-sm font-bold text-brand-primary">آدرس ثبت webhook در بله</h3>
          <p className="mt-2 text-xs leading-5 text-status-gray">
            این URL شامل کلید محرمانه است؛ آن را فقط در تنظیمات webhook ربات وارد کنید.
          </p>
          <div className="mt-3 flex gap-2">
            <input
              readOnly
              value={webhookUrl}
              dir="ltr"
              className="min-h-11 min-w-0 flex-1 rounded-xl border border-ui-border-strong px-3 text-xs"
              aria-label="آدرس webhook"
            />
            <button
              type="button"
              onClick={() => void copyWebhookUrl()}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-ui-border px-3 text-xs font-bold text-brand-primary"
            >
              <Copy className="h-4 w-4" />
              کپی
            </button>
          </div>
        </section>
      )}

      <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs leading-5 text-amber-900">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <p>
          پس از ذخیره توکن و ساخت URL، متد <code dir="ltr">setWebhook</code> را با URL بالا فراخوانی کنید.
          برای دریافت کد در هر دو کانال، کاربر باید قبلاً ربات را با شمارهٔ خودش متصل کرده باشد.
        </p>
      </div>
    </div>
  );
};
