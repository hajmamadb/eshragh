# API و یکپارچگی

## نقشه API

APIها JSON/HTTP هستند و توسط `server.ts` روی Express mount می‌شوند. مسیرها عمدتاً به فایل Router متناظر می‌رسند؛ OpenAPI، نسخه‌بندی قرارداد و schema runtime مشترک در مخزن مشاهده نشد.

| Prefix | عملیات/نمونه مسیرها | پیاده‌سازی |
|---|---|---|
| `/api/app-version`, `/api/health` | GET نسخه و سلامت | `server.ts` |
| `/api/auth` | POST `send-otp`, `verify-otp`, `bale-approval/status`, `password-session`, `verify-shahkar` | `server.ts`, `server/auth/router.ts` |
| `/api/activity` و `/api/diagnose` | POST تحلیل لینک، کشف metrics، بررسی محیط، پرسش‌وپاسخ، تشخیص | `server.ts` |
| `/api/diagnostics` | POST رخداد تشخیصی | `server/diagnostics/router.ts` |
| `/api/ai-models` | GET لیست؛ POST ساخت/کشف؛ PATCH و DELETE مدل؛ POST تست و انتخاب پیش‌فرض | `server/ai-models/router.ts` |
| `/api/bale`, `/api/admin/bale` | webhook؛ خواندن/تغییر تنظیمات و چرخش secret | `server/bale/*` |
| `/api/admin/tsms` | GET/PUT تنظیمات پیامک | `server/sms/router.ts` |
| `/api/catalog` | bootstrap، خواندن/نوشتن reference، گروه و رسانه گروه | `server/catalog/router.ts` |
| `/api/direct-messages` | خروج، inbox، conversation، ارسال/خواندن/پنهان‌کردن thread | `server/direct-messages/router.ts` |
| `/api/feedback` | overview/list/create/sync/detail/screenshot/update/delete | `server/feedback/router.ts` |
| `/api/gamification` | state/analytics؛ CRUD قواعد و موجودیت‌ها؛ emit/sync کاربران؛ امتیاز، تأیید، مسیر مهارت و همکاری | `server/gamification/router.ts`، ۵۲ route |
| `/api/role-skills` | فهرست، ایجاد/ویرایش/bulk/import/delete/reset | `server/role-skills/router.ts` |
| `/api/role-documents` | health، logout، upload/download/delete | `server/role-documents/router.ts` |
| `/api/state` | global/account، کاربران و ارزیابی مدیریتی، اعلان و explore feed | `server/state/router.ts` |
| `/api/announcements` و `/api/admin/announcements` | اعلان کاربر؛ فهرست، audience، پیش‌نمایش و انتشار مدیریت | `server/announcements/router.ts` |

این فهرست مسیرهای اصلی/خانواده‌ها را پوشش می‌دهد؛ مسیر دقیق و متد هر عملیات در Routerهای بالا ثبت شده است. این ممیزی endpoint زنده یا قرارداد پاسخ همه شاخه‌ها را فراخوانی نکرد.

## ارتباط و قراردادها

- Frontend از `src/services/*` به API داخلی وصل می‌شود؛ `state-sync.service.ts` تغییرات localStorage را با PATCH/PUT به API State می‌فرستد.
- `src/services/cloud-sync.service.ts` علاوه بر SQLite از Firestore استفاده می‌کند؛ قواعد Firestore مالکیت و deny-by-default دارند.
- Types مشترک TypeScript به قرارداد کمک می‌کنند، اما در runtime معتبرسازی خودکار نمی‌کنند. Routerها رفتار خطا و statusهای متفاوت دارند.
- محدودیت JSON عمومی Express برابر 16 MB است؛ مسیرهای فایل نقش body خام و محدودیت جداگانه دارند.
- پیکربندی routeها احراز هویت یکنواخت ندارد؛ جزئیات و اثر در SEC-001/SEC-004 آمده است.
- API کشف مدل از مقصد ورودی برای درخواست خروجی سرور استفاده می‌کند؛ جزئیات در SEC-002 آمده است.

## ارزیابی و پیشنهاد

قراردادهای route برای featureهای فعلی قابل استفاده‌اند، اما نبود schema/نسخه‌بندی و کنترل دسترسی مشترک، تغییر API بدون regression را پرریسک می‌کند. مستند OpenAPI تولیدشده، schema ورودی/خروجی runtime، مدل خطای یکنواخت و تست قرارداد برای هر Router پیشنهاد می‌شود. هیچ مسیر تکراری یا بلااستفاده‌ای فقط از روی کد اعلام نشده؛ برای این نتیجه به telemetry مصرف API نیاز است.
