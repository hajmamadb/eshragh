# قرارداد جریان‌های احراز هویت (OTP، ثبت‌نام، گذرواژه، شاهکار)

## پارامترهای مشترک (منطبق بر Legacy)
- تعداد ارقام OTP: `4` رقم (پذیرش ارقام فارسی و عربی و نرمال‌سازی به لاتین)
- مدت اعتبار OTP: `120` ثانیه (`2` دقیقه)
- فاصله ارسال مجدد (cooldown): `60` ثانیه (`429 OTP_COOLDOWN` با هدر `Retry-After`)
- سقف تلاش اشتباه OTP: `5` تلاش، سپس قفل موقت `15` دقیقه‌ای (`429 OTP_LOCKED`)
- سقف ارسال OTP در پنجره ۱۵ دقیقه‌ای: `5` درخواست (`429 RATE_LIMITED`)
- ذخیره OTP در پایگاه داده: فقط `SHA-256(phone + ":" + code)` در `otp_challenges.code_hash`؛ کد خام هرگز در پاسخ یا لاگ برنمی‌گردد.
- سقف تلاش اشتباه گذرواژه: `8` تلاش در `15` دقیقه (`429 RATE_LIMITED`).

## کدهای خطای استاندارد فارسی
| کد | HTTP | پیام فارسی (`messageFa`) |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | شماره همراه معتبر نیست / کد تأیید باید دقیقاً ۴ رقم باشد. |
| `BALE_CHAT_NOT_LINKED` | 400 | حساب بله شما هنوز به این شماره متصل نشده است. |
| `OTP_COOLDOWN` | 429 | برای ارسال دوباره کد، کمی صبر کنید. |
| `RATE_LIMITED` | 429 | تعداد درخواست بیش از حد مجاز است. |
| `OTP_LOCKED` | 429 | به دلیل تلاش‌های ناموفق مکرر، درخواست کد موقتاً قفل شده است. |
| `INVALID_OTP` | 400 | کد تأیید نادرست است. |
| `OTP_EXPIRED` | 400 | مهلت اعتبار کد تأیید به پایان رسیده است. |
| `OTP_ALREADY_USED` | 400 | این کد تأیید قبلاً استفاده شده است. |
| `TSMS_NOT_CONFIGURED` | 503 | سرویس پیامک در سرور پیکربندی نشده است. |
| `OTP_ALL_CHANNELS_FAILED` | 502 | ارسال کد تأیید از تمام کانال‌های انتخابی ناموفق بود. |

## نمودار ۱: ورود با OTP (SMS / Bale / Both)

```mermaid
sequenceDiagram
    participant U as کاربر (Next.js /auth)
    participant G as YARP Gateway
    participant I as Identity Service
    participant DB as eshragh_identity
    participant S as TSMS / Bale

    U->>G: POST /api/v1/identity/otp/send {phone, channel}
    G->>I: Forward + X-Correlation-Id
    I->>DB: بررسی otp_challenges و bale_chat_links
    alt cooldown / locked / rate-limit
        I-->>U: 429 {code, messageFa, retryAfterSeconds}
    else مجاز
        I->>DB: ذخیره code_hash (TTL=120s) + sms_deliveries + bale_login_approvals
        I->>S: ارسال WebOTP پیامکی و/یا دکمه otp_approve_ در بله
        I-->>U: 200 {channels, expiresInSeconds: 120, retryAfterSeconds: 60, baleApprovalToken}
    end
    U->>G: POST /api/v1/identity/otp/verify {phone, code}
    G->>I: Forward
    I->>DB: اعتبارسنجی ثابت‌زمان hash و مصرف یک‌بارمصرف
    I->>DB: ایجاد auth_sessions (token_hash، TTL=7d)
    I-->>U: 200 + Set-Cookie eshragh_app_session (HttpOnly, SameSite=Lax, Secure in prod)
```

## نمودار ۲: ثبت‌نام کاربر جدید و Onboarding

```mermaid
sequenceDiagram
    participant U as کاربر جدید
    participant I as Identity Service
    participant DB as eshragh_identity
    participant O as Outbox Relay
    participant C as Communications / Gamification

    U->>I: POST /api/v1/identity/otp/verify {phone, code}
    I->>DB: کاربر یافت نشد -> درج users (full_name="", profile_completed=false)
    I->>DB: درج UserRegistered در outbox_messages
    I-->>U: 200 {isNewUser: true, profileCompleted: false, nextPath: "/profile-completion"}
    O->>C: POST /internal/events (UserRegistered)
    C-->>U: اعلان خوش‌آمدگویی (user.registered.fa)
    U->>I: POST /api/v1/identity/profile/complete
    I->>DB: profile_completed=true + ProfileCompleted outbox
    I-->>U: 200 {milestoneAwarded: true, pointsReward: 10}
```

## نمودار ۳: ورود با گذرواژه

```mermaid
sequenceDiagram
    participant U as کاربر
    participant I as Identity Service
    participant DB as eshragh_identity

    U->>I: POST /api/v1/identity/password/login {phone, password}
    I->>I: بررسی rate-limit (۸ تلاش/۱۵ دقیقه)
    I->>DB: خواندن users (password_hash, password_salt)
    I->>I: مقایسه PBKDF2-SHA256 (100k iterations, fixed-time)
    alt نامعتبر
        I-->>U: 401 AUTH_REQUIRED
    else معتبر
        I->>DB: درج auth_sessions (token_hash، TTL=7d)
        I-->>U: 200 + Set-Cookie eshragh_app_session
    end
```
