# ۳. قراردادهای API و مسیریابی درگاه (`API Contracts`)

تمامی درخواست‌های فرانت‌اند از طریق `YARP API Gateway` (`http://localhost:5000`) و با پیشوند نسخه‌دار `/api/v1/*` مسیریابی می‌شوند.

---

## ۱. جدول مسیریابی YARP Gateway

| پیشوند مسیر | میکروسرویس مقصد | پورت |
| :--- | :--- | :-: |
| `/api/v1/identity/{**catch-all}` | `Eshragh.Identity.Service` | `5101` |
| `/api/v1/activities/{**catch-all}` | `Eshragh.ProfileActivity.Service` | `5102` |
| `/api/v1/dossiers/{**catch-all}` | `Eshragh.SmartDossier.Service` | `5103` |
| `/api/v1/evaluations/{**catch-all}` | `Eshragh.Evaluation.Service` | `5104` |
| `/api/v1/gamification/{**catch-all}` | `Eshragh.Gamification.Service` | `5105` |
| `/api/v1/communications/{**catch-all}` | `Eshragh.Communications.Service` | `5106` |
| `/api/v1/hub-services/{**catch-all}` | `Eshragh.HubServices.Service` | `5107` |
| `/api/v1/admin/{**catch-all}` | `Eshragh.AdminOps.Service` | `5108` |

سلامت درگاه:
- `GET /health/live` — وضعیت زنده بودن درگاه (`phase-2-in-memory-gateway`)
- `GET /health/ready` — لیست هر ۸ کلاستر متصل به YARP

---

## ۲. فرمت استاندارد خطا (سازگار با RFC 7807)

```json
{
  "ok": false,
  "code": "VALIDATION_ERROR",
  "messageFa": "شماره همراه یا کد تأیید چهاررقمی معتبر نیست.",
  "traceId": "0HN8K1Q2ABCDE",
  "status": 400,
  "details": {}
}
```

کدهای خطای استاندارد:
- `AUTH_REQUIRED` (`401`) — نشست معتبر وجود ندارد
- `FORBIDDEN` (`403`) — عدم مالکیت یا عدم دسترسی کارشناس/مدیر
- `NOT_FOUND` (`404`) — موجودیت یافت نشد
- `VALIDATION_ERROR` (`400`) — خطای اعتبارسنجی ورودی، وزن‌های غیر ۱۰۰٪ یا نقض محدودیت کاتالوگ ۳۰۱
- `CONFLICT` (`409`) — تداخل نسخه، کد مهارت تکراری یا نقض Idempotency
- `HUMAN_REVIEW_REQUIRED` (`422`) — تلاش غیرمجاز برای ثبت وضعیت نهایی توسط AI
- `RATE_LIMITED` (`429`) — تجاوز از سقف نرخ درخواست

---

## ۳. Endpointهای تکمیل‌شده تا فاز ۲

### Identity.Service (`/api/v1/identity`)
- `POST /otp/send` — ارسال کد ۴ رقمی (`sms` | `bale` | `both`)
- `POST /otp/verify` — تأیید کد ۴ رقمی و صدور کوکی `HttpOnly` (`eshragh_app_session`)
- `GET /session` — بازیابی نشست فعلی کاربر از کوکی سرور
- `POST /logout` — ابطال نشست و حذف کوکی `HttpOnly`
- `GET /users` — فهرست کاربران با پشتیبانی از `?q=` و `?filter=` (`verified` | `pending` | `bale_linked`)
- `PATCH /users/{userId}` — تغییر `accessRole` و وضعیت `identityVerified`
- `POST /bale/intents` — ثبت قصد ورود شیشه‌ای متصل به `chat_id` کاربر (`open_esh_<intentId>`)
- `POST /bale/intents/{intentId}/mint` — صدور لینک یک‌بارمصرف ۶۰ ثانیه‌ای فقط برای صاحب `chat_id`
- `POST /bale/links/{code}/consume` — مصرف و سوزاندن آنی لینک یک‌بارمصرف + صدور کوکی `HttpOnly`

### ProfileActivity.Service (`/api/v1/activities`)
- `GET /cards` — لیست کارت‌های مالک (شامل کارت‌های آرشیوشده با برچسب `archivedAt`)
- `GET /cards/{id}` — جزئیات یک کارت فعالیت
- `POST /cards` — انتشار فوری کارت فعالیت (بدون انتظار برای تأیید کارشناس)
- `POST /cards/{id}/archive` — بایگانی (مخفی‌سازی از عمومی، قابل مشاهده برای مالک)
- `POST /cards/{id}/unarchive` — خروج از بایگانی و فعال‌سازی مجدد
- `DELETE /cards/{id}` — حذف کامل کارت فعالیت
- `GET /explore` — فید عمومی اکسپلور (اکیداً بدون کارت‌های دارای `archivedAt`)

### SmartDossier.Service (`/api/v1/dossiers`)
- `GET /catalog` — جستجو و فیلتر نقش در کاتالوگ رسمی ۳۰۱ مهارت
- `POST /catalog` — افزودن مهارت جدید با اعتبارسنجی `^SK-\d{3,}$` و جلوگیری از کد تکراری (`409`)
- `DELETE /catalog/{skillId}` — حذف ردیف مهارت از کاتالوگ
- `GET /cases` — لیست پرونده‌های احراز
- `GET /queue` — لیست آیتم‌های صف بررسی با پشتیبانی از `?status=` و `?q=`
- `POST /cases` — ساخت خودکار پرونده + صف ۲۸ مؤلفه پس از انتشار کارت (Idempotent بر اساس `activityCardId`)
- `PATCH /queue/{fieldItemId}/review` — ثبت تصمیم انسانی (`verified_by_human`, `rejected_by_human`, `needs_document`, ...) — `reviewerId` از نشست (`X-Verified-Reviewer-Id`) استخراج می‌شود
- `POST /cases/{caseId}/final-decision` — صدور تصمیم نهایی پرونده با اجرای `DossierRules.ValidateCaseFinalApproval` (ممنوعیت AI با `422` و رد `reviewedFields` ناقص با `400`)
- `DELETE /cards/{cardId}` — پاکسازی پرونده و صف مرتبط با کارت حذف‌شده

### Evaluation.Service (`/api/v1/evaluations`)
- `POST /score` — محاسبه امتیاز چهارشاخصه وزن‌دار (الزام سخت‌گیرانه جمع وزن‌ها = `100`)
- `POST /amin-history` — محاسبه سابقه امین منحصراً از تاریخ تأییدشده توسط کارشناس (`AminHistoryCalculator`)

### Gamification.Service (`/api/v1/gamification`)
- `GET /ledger` — دفتر کل امتیازات برای پنل مدیریت (پشتیبانی از `?status=`)
- `GET /ledger/{userId}` — ریز امتیازات کاربر با قابلیت مرتب‌سازی (`oldest`, `amount_desc`, `amount_asc`)
- `POST /events` — ثبت رویداد Idempotent
- `POST /ledger/{entryId}/revoke` — لغو یک رکورد امتیاز توسط مدیریت
- `POST /activity-card-deleted` — ابطال (`revoked`) امتیازات مرتبط با کارت حذف‌شده

### Communications.Service (`/api/v1/communications`)
- `GET /announcements` و `POST /announcements` — فهرست و انتشار اطلاعیه‌های سامانه
- `PUT /announcements/{id}` و `DELETE /announcements/{id}` — ویرایش و حذف اطلاعیه
- `GET /support` — لیست تیکت‌ها برای مدیریت (پشتیبانی از `?status=open|resolved|rejected`)
- `GET /support/mine` و `POST /support` — ثبت و پیگیری تیکت‌های کاربر
- `PATCH /support/{id}` — ثبت پاسخ یا رد تیکت توسط تیم پشتیبانی

### HubServices.Service (`/api/v1/hub-services`)
- `GET /services` — کاتالوگ ۹ فضا و خدمت اشراق هاب (پشتیبانی از `?category=`)
- `POST /services` و `DELETE /services/{id}` — افزودن و حذف خدمت از پنل مدیریت
- `POST /services/{id}/requests` — ثبت درخواست رزرو فضا یا دریافت خدمت

### AdminOps.Service (`/api/v1/admin`)
- `GET /overview` — شاخص‌های کلان مدیریتی و نسخه فعال سیاست
- `GET /audit-logs` — گزارش‌های ممیزی تغییرات سیاست و تصمیم‌ها
- `GET /policy` — تنظیمات عمومی سیاست احراز (هرگز پرامپت‌های داخلی AI را برنمی‌گرداند)
- `PUT /policy` — به‌روزرسانی سیاست نسخه‌دار (قفل بودن `requireHumanFinalApproval=true`، جمع وزن‌ها = `100`، OTP `4..6`، TTL `30..300`)
- `POST /policy/rollback/{version}` — بازگردانی سیاست به نسخه قبلی با ثبت audit log

---

## ۴. قرارداد آداپتور دوحالته فرانت‌اند (`NEXT_PUBLIC_API_MODE`)

| مقدار متغیر محیطی | رفتار `eshraghApi` / `EshraghProvider` |
| :--- | :--- |
| `mock` (پیش‌فرض فاز ۱) | اجرای کامل بدون دیتابیس و بدون نیاز به روشن بودن بک‌اند با `localStorage` |
| `gateway` (فاز ۲+) | بررسی `/health/live`، هیدراته‌کردن داده‌ها از YARP Gateway و ارسال تغییرات به `/api/v1/*` با `credentials: 'include'` و `X-Correlation-Id` |
