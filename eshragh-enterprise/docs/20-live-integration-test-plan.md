# برنامه تست زنده Integration و وضعیت Staging

## وضعیت فعلی محیط
- این اجرا بدون commit، push یا deploy انجام شده است و تغییرات جدید هنوز روی سرور زنده `mamad` مستقر نشده‌اند.
- ارسال واقعی SMS (TSMS) و Bale در محیط محلی فعال نیستند؛ تمام قراردادهای تحویل، خطا، Retry، Dead-Letter و Idempotency با **Fake Provider** و **تست‌های قراردادی xUnit** راستی‌آزمایی شده‌اند (`AuthBaleNotificationParityTests.cs`).
- هیچ موفقیت جعلی برای سرویس‌های بیرونی (TSMS، Bale، Shahkar) ثبت نشده است.

## چک‌لیست اجرای تست زنده روی Staging پس از استقرار
1. اجرای migrationهای idempotent:
   - `12a_identity_auth_otp_bale_parity.sql` روی `eshragh_identity`
   - `12b_communications_outbox_templates_parity.sql` روی `eshragh_communications`
2. درخواست OTP با شماره آزمایشی (`POST /api/v1/identity/otp/send`) و بررسی `sms_deliveries`.
3. ثبت‌نام کاربر جدید با OTP و تأیید هدایت به `/profile-completion`.
4. ورود کاربر موجود و بررسی حفظ پروفایل و `isNewUser=false`.
5. ایجاد Bale intent و بررسی دکمه `open_esh_` و `otp_approve_`.
6. ارسال callback معتبر و callback جعلی (با secret اشتباه / `chat_id` نامتطابق) و تأیید `403`.
7. مصرف لینک یک‌بارمصرف ۶۰ ثانیه‌ای و تأیید رد مصرف دوم (`401 LINK_EXPIRED`).
8. تولید یک اعلان واقعی و بررسی `GET /api/v1/communications/notifications` و `/unread-count`.
9. بررسی `GET /api/v1/communications/outbox` برای وضعیت تحویل (`sent` / `failed` / `dead_letter`).
10. تست `logout`، `revoke-all` و ارسال رویداد تکراری جهت تأیید عدم تولید پیام تکراری.

## پیش‌نیازهای Cutover
- تنظیم `Integrations__TsmsUsername`، `Integrations__TsmsPassword`، `Integrations__TsmsSender` و `Integrations__EnableOutboundSms=true`.
- تنظیم `Integrations__BaleBotToken`، `Integrations__BaleBotUsername`، `Integrations__BaleWebhookSecret` و `Integrations__EnableOutboundBale=true`.
- تنظیم `Integrations__ShahkarApiUrl` و `Integrations__ShahkarApiKey` برای تطبیق قطعی شاهکار.
- افزودن مسیر Nginx برای `/l/:code` به Gateway جهت لینک کوتاه یک‌بارمصرف بله.
