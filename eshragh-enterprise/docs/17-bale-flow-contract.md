# قرارداد جریان‌های ربات بله و لینک یک‌بارمصرف

## اصول امنیتی
- وب‌هوک بله از دو مسیر `POST /api/v1/identity/bale/webhook` (هدر `X-Bale-Bot-Api-Secret-Token`) و `POST /api/v1/identity/bale/webhook/{secret}` پشتیبانی می‌کند.
- در محیط `Production` اگر `BaleWebhookSecret` تنظیم نشده باشد پاسخ `503` و در صورت عدم تطابق پاسخ `403` برگردانده می‌شود.
- تطبیق `senderChatId == callbackChatId == activeLinkedChatId` الزامی است.
- کد لینک کوتاه یک‌بارمصرف (`60s` TTL) فقط به‌صورت `SHA-256` (`code_hash`) ذخیره می‌شود.
- تمام مسیرهای `targetPath` توسط `SafeRedirectValidator` اعتبارسنجی می‌شوند تا از Open Redirect (`//`, `https://`, `\`, `javascript:`, `@`) جلوگیری شود.
- درخواست‌های `HEAD` و ربات‌های پیش‌نمایش لینک (مانند `Bale`, `TelegramBot`, `WhatsApp`) لینک یک‌بارمصرف را مصرف نمی‌کنند.
- endpoint صدور دستی `POST /api/v1/identity/bale/intents/{intentId}/mint` فقط با `X-Internal-Event-Key` یا `X-Bale-Bot-Api-Secret-Token` مجاز است.

## نمودار ۴: تأیید ورود سریع با دکمه شیشه‌ای بله

```mermaid
sequenceDiagram
    participant U as کاربر (صفحه /auth)
    participant I as Identity Service
    participant B as Bale Bot API
    participant DB as eshragh_identity

    I->>DB: ذخیره token_hash در bale_login_approvals (status=pending, TTL=120s)
    I->>B: ارسال دکمه inline (otp_approve_<43char>)
    loop هر ۲.۵ ثانیه
        U->>I: POST /api/v1/identity/bale/approval-status {token}
        I-->>U: 200 {status: "pending"}
    end
    B->>I: POST /api/v1/identity/bale/webhook (callback_query)
    I->>DB: تطبیق senderChatId == activeLinkedChatId -> status=approved
    I->>B: answerCallbackQuery + پیام bale.login.approved.fa
    U->>I: POST /api/v1/identity/bale/approval-status {token}
    I->>DB: status=consumed + ایجاد auth_sessions
    I-->>U: 200 {status: "approved", authenticated: true, nextPath} + Set-Cookie
```

## نمودار ۵: لینک یک‌بارمصرف ۶۰ ثانیه‌ای بله (Magic Link)

```mermaid
sequenceDiagram
    participant A as سرویس/مدیر
    participant I as Identity Service
    participant B as Bale Bot API
    participant U as کاربر (مرورگر)
    participant DB as eshragh_identity

    A->>I: POST /api/v1/identity/bale/intents {phone, targetPath}
    I->>I: SafeRedirectValidator.IsSafeRelativePath(targetPath)
    I->>DB: لغو intentهای قبلی + ثبت intent جدید (open_esh_<id>)
    B->>I: callback_query (open_esh_<id>)
    I->>DB: بررسی مالکیت chat_id -> درج code_hash (TTL=60s, max_uses=1)
    I->>B: ارسال لینک یک‌بارمصرف https://masalname.ir/l/{code}
    U->>I: GET /api/v1/identity/bale/links/{code}
    alt Crawler / HEAD
        I-->>U: 200 HTML پیش‌نمایش بدون مصرف لینک
    else کاربر واقعی
        I->>DB: consumed_at_utc=now, used_count=1 + درج auth_sessions
        I-->>U: 302 Location: {safeTargetPath}?bale_auto=1 + Set-Cookie
    end
```
