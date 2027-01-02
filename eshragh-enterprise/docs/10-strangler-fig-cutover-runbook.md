# راهنمای عملیاتی Production Hardening و Strangler Fig Cutover

این سند گام‌های پس از استقرار نسخه `/next/` را پوشش می‌دهد:

1. **Worker پردازشگر Outbox/Inbox بومی روی PostgreSQL 16 (بدون نیاز به Docker/RabbitMQ)**
2. **اتصال واقعی سرویس‌های TSMS (پیامک OTP)، ربات بله و هوش مصنوعی ISMC/OpenAI-compatible**
3. **بهینه‌سازی حافظه روی سرور ۲ گیگابایتی (`DOTNET_gcServer=0` + `MemoryMax=192M`)**
4. **جایگزینی تدریجی مسیر اصلی `/` (Strangler Fig Cutover) و بازگشت آنی (Rollback)**

---

## ۱. جریان رویدادها (Transactional Outbox / Inbox)

هر سرویس پس از ذخیرهٔ تراکنش دامنه، رویداد را در جدول `outbox_messages` همان دیتابیس ذخیره می‌کند. `OutboxRelayHostedService<TDbContext>` هر ۵ ثانیه رکوردهای ارسال‌نشده را به `/internal/events` سرویس‌های مقصد ارسال می‌کند (با هدر `X-Internal-Event-Key`، `X-Correlation-Id` و `X-Idempotency-Key`):

| رویداد | سرویس‌های مقصد |
|---|---|
| `UserRegistered` | `Gamification` (+5)، `AdminOps` (Audit) |
| `ProfileCompleted` | `Gamification` (+10)، `AdminOps` (Audit) |
| `ActivityCardPublished` | `SmartDossier` (ساخت پرونده)، `Gamification` (+20 اولین کارت)، `AdminOps` |
| `ActivityCardDeleted` | `SmartDossier` (حذف پرونده)، `Gamification` (برگشت امتیاز)، `AdminOps` |
| `VerificationFieldDecided` | `Gamification` (+10 در تأیید انسانی)، `Communications`، `AdminOps` |
| `AnnouncementPublished` | `AdminOps` (Audit) |

- تمام سرویس‌های مصرف‌کننده قبل از اجرای منطق، `idempotency_key` را در جدول `inbox_messages` ثبت/بررسی می‌کنند تا هیچ رویدادی دوباره پردازش نشود.
- وضعیت صف هر سرویس در `GET http://127.0.0.1:<port>/health/outbox` قابل پایش است.

---

## ۲. ادغام‌های واقعی و امنیت

- **TSMS (`Eshragh.Identity.Service`):** ارسال پیامک OTP چهاررقمی با فرمت WebOTP (`@masalname.ir #code`). در صورت غیرفعال‌بودن یا نبود کلید، حالت `simulated` برگردانده می‌شود و کد OTP هرگز در پاسخ HTTP افشا نمی‌شود.
- **بله (`Eshragh.Identity.Service`):** ارسال OTP به کاربران متصل‌شده در `bale_chat_links` و endpoint آماده `POST /api/v1/identity/bale/webhook` با تأیید `X-Bale-Bot-Api-Secret-Token` و صدور لینک یک‌بارمصرف ۶۰ ثانیه‌ای فقط برای صاحب حساب.
  - **مهم:** اسکریپت `04` وب‌هوک ربات بله را تغییر نمی‌دهد تا سامانه قدیمی بدون اختلال به کار خود ادامه دهد.
- **هوش مصنوعی (`Eshragh.SmartDossier.Service`):** endpointهای `GET /api/v1/dossiers/ai/status` و `POST /api/v1/dossiers/pre-review`:
  - پیش از ارسال متن به مدل، `PiiMasker` شماره موبایل، کد ملی و ایمیل را ماسک می‌کند.
  - مهارت‌های پیشنهادی فقط به کاتالوگ رسمی ۳۰۱ مهارت محدود می‌شوند.
  - `CanAutoApprove` همیشه `false`، `ProposedStatus` همیشه `pending_human_review` و سقف اطمینان بدون شواهد مستقل `<= 88%` است.
- وضعیت ادغام‌ها (فقط boolean و نام مدل، بدون هیچ Secret) از طریق `/api/v1/identity/integrations/status` و `/api/v1/dossiers/ai/status` قابل مشاهده است.

---

## ۳. ارتقای سرور با اسکریپت `04`

```powershell
ssh -t mamad "sudo bash /home/bakhtiari/eshragh-enterprise-backend/scripts/04-upgrade-production-runtime.sh"
```

این اسکریپت به‌صورت کاملاً ایمن:
- باینری‌های جدید `.NET 9` را در `/opt/eshragh-enterprise/` جایگزین می‌کند.
- تنظیمات `integrations.env` (`chmod 600`) را فقط به‌صورت read-only از سامانه قدیمی استخراج می‌کند (بدون چاپ هیچ رمزی).
- `Maximum Pool Size=8` را روی رشته‌های اتصال Npgsql اعمال می‌کند.
- `DOTNET_gcServer=0`، `DOTNET_GCConserveMemory=9`، `DOTNET_GCHeapHardLimit=0x6000000` و `MemoryMax=192M` را تنظیم و سرویس‌ها را با فاصله ۲ ثانیه restart می‌کند.

---

## ۴. Strangler Fig Cutover (فقط پس از تأیید نهایی کسب‌وکار)

1. مشاهده وضعیت فعلی:
   ```powershell
   ssh -t mamad "sudo bash /home/bakhtiari/eshragh-enterprise-backend/scripts/05-strangler-cutover.sh --status"
   ```
2. در زمان cutover: یک بیلد با `NEXT_PUBLIC_BASE_PATH=''` در `/var/www/eshragh-root` قرار دهید و سپس:
   ```powershell
   ssh -t mamad "sudo bash /home/bakhtiari/eshragh-enterprise-backend/scripts/05-strangler-cutover.sh --cutover"
   ```
3. بازگشت آنی (Rollback) به سامانه قدیمی:
   ```powershell
   ssh -t mamad "sudo bash /home/bakhtiari/eshragh-enterprise-backend/scripts/05-strangler-cutover.sh --rollback"
   ```
