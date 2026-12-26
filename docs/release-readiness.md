# سند آمادگی انتشار سامانه اشراق (Release Readiness & Runbook — Group 4)

این سند برنامه کامل استقرار، پشتیبان‌گیری، بررسی سلامت پس از انتشار و بازگشت (Rollback) را برای نسخه آماده انتشار مشخص می‌کند. هیچ استقراری بدون دریافت **تأیید صریح کاربر (Deploy Approval)** مجاز نیست.

---

## ۱. مشخصات انتشار و قوانین الزامی `buildId`

> **قوانین قطعی و غیرقابل تخطی Build و Deploy:**
> 1. **ساخت نسخه production (`vite build`) بدون `GITHUB_SHA` معتبر ۴۰ کاراکتری (hex) اکیداً ممنوع است** و به‌صورت خودکار با خطا متوقف می‌شود (هیچ fallback زمانی مانند `Date.now().toString(36)` یا `development` در production مجاز نیست).
> 2. مقدار `buildId` داخل `dist/build-info.json` و خروجی `/api/app-version` باید **همیشه دقیقاً برابر SHA ۴۰ کاراکتری همان commit** باشد.
> 3. **پیش از استقرار و پس از استقرار** باید `dist/build-info.json` و `/api/app-version` با `GITHUB_SHA` مورد انتظار تطبیق داده شوند و در صورت هرگونه مغایرت، فرایند deploy متوقف یا rollback شود.

| فیلد | مقدار |
| :--- | :--- |
| **نسخه قبلی در مخزن (`APP_VERSION`)** | `mb_000.12.96` (هم‌شماره با نسخه فعلی مستقر در production) |
| **نسخه آماده انتشار (`APP_VERSION`)** | **`mb_000.12.97`** (الزامی جهت تمایز قطعی از نسخه `mb_000.12.96` مستقر در production) |
| **Base Commit / Test Build ID** | `f4c1b3c95ebb83a34bd0ba9634f85f995fce07df` (`GITHUB_SHA` آزمایشی در preflight: `preflight-mb-000-12-97-f4c1b3c`؛ در استقرار واقعی برابر `GITHUB_SHA` کامیت جدید خواهد بود) |
| **مسیر Artifact موقت (خارج از repo)** | `C:\Users\bakhtiari\.gemini\antigravity\brain\45c2dee9-a70a-4922-bf17-17998cfb1e08\scratch\release-artifact\mb_000.12.97\dist` |
| **تعداد و حجم کل فایل‌های Artifact** | `72` فایل — `3,393.48 KB` (`index-*.js`: ~`499.6 kB` / gzip ~`126.4 kB`) |
| **فایل‌های حساس/غیرمجاز در Artifact** | `0` (فاقد `.env`، `sqlite`، `uploads`، `role-documents` و فایل‌های `.test.`/`.verify.`) |
| **وضعیت تولید فعلی (`masalname.ir`)** | **عقب‌تر از working tree فعلی است** (`PRODUCTION_MAPPING_BLOCKER`: production روی `mb_000.12.96` / `f4c1b3c` است و اصلاحات مالکیت حساب، `account_revision`، استاندارد خطاها و sanitization لاگ‌ها هنوز مستقر نشده‌اند) |
| **وضعیت Deploy** | **استقرار (deploy) هنوز انجام نشده است** و منوط به اعلام صریح «تأیید deploy» توسط مالک پروژه است. |
| **الزام Backup و Rollback** | اجرای Backup کامل SQLite و آپلودها پیش از deploy و آمادگی Rollback فوری در صورت خطا **الزامی** است. |
| **تصمیم‌های محصولی گروه سوم** | تصمیم‌های محصولی **`PD-001` تا `PD-008`** در `docs/product-decisions.md` همچنان با وضعیت `blocked` نیازمند تأیید رسمی هستند و تغییری برای آن‌ها وارد این انتشار نشده است. |

---

## ۲. فهرست Artifact و بسته‌های استقرار

1. **Frontend Bundle (`frontend-dist`)**:
   - `build-info.json`: `{"version":"mb_000.12.97","buildId":"preflight-mb-000-12-97-f4c1b3c"}` (در CI واقعی `buildId` برابر `GITHUB_SHA` کامیت جدید خواهد بود)
   - `index.html` (`2.48 kB`), `sw.js`, `manifest.webmanifest`, `favicon.ico`
   - `assets/index-nB84Fq-B.js` (`499.63 kB`), `assets/index-B58sq5qt.css` (`142.85 kB`)
   - Chunkهای تفکیک‌شده (`vendor-react` `218.21 kB`, `vendor-motion-icons` `160.33 kB`, `EvaluationPolicyAdminWorkspace` `354.87 kB`, `UserDashboardPage` `171.17 kB`, `AdminDashboardPage` `76.29 kB`, `MyPage` `68.59 kB`, `ExplorePage` `62.40 kB`)
2. **Backend Runtime (`backend-runtime`)** مطابق `.github/workflows/deploy-production.yml`:
   - `server.ts`, `server/`, `src/lib/`, `src/types/`, `src/data/`, `src/gamification/`

---

## ۳. مسیرهای Backup پیش از استقرار

| دارایی | مسیر منبع روی سرور Production | مسیر Backup (با برچسب زمانی) | مسئول | Timeout |
| :--- | :--- | :--- | :--- | :--- |
| **دیتابیس‌های SQLite** | `/var/www/eshragh/data/*.sqlite` (شامل `eshragh-core.sqlite`, `gamification.sqlite`, `role-skills.sqlite`, `smart-dossier.sqlite`, `ai-models.sqlite`) | `/var/backups/eshragh/<YYYYMMDD-HHMMSS>/db/` (اجرا با `sqlite3 <db> ".backup '<dest>'"` برای ثبات WAL) | مهندس DevOps / توسعه‌دهنده | ۲ دقیقه |
| **فایل‌های Upload و مدارک نقش** | `/var/www/eshragh/data/role-documents/` و `/var/www/eshragh/uploads/` (در صورت وجود) | `/var/backups/eshragh/<YYYYMMDD-HHMMSS>/uploads/` (`tar -czf uploads.tar.gz ...`) | مهندس DevOps / توسعه‌دهنده | ۳ دقیقه |
| **نسخه فعلی Frontend و Backend** | `/var/www/eshragh/dist/` و `/var/www/eshragh/server/` | `/var/backups/eshragh/<YYYYMMDD-HHMMSS>/app-prev/` | مهندس DevOps / توسعه‌دهنده | ۱ دقیقه |

---

## ۴. ترتیب استقرار (Deploy Order)

| گام | شرح عملیات | مسئول | زمان تخمینی | Timeout |
| :--- | :--- | :--- | :--- | :--- |
| **۱** | دریافت تأیید صریح کاربر (`Deploy Approval`) و انجام commit + push به `main` (یا اجرای دستی پس از تأیید) | مالک پروژه / توسعه‌دهنده | ۱ دقیقه | — |
| **۲** | اجرای Backup کامل SQLite (`.backup`)، پوشه مدارک/آپلودها و کپی نسخه قبلی `dist` و `server` | DevOps / اسکریپت deploy | ۱ دقیقه | ۵ دقیقه |
| **۳** | انتقال `backend-runtime` و راه‌اندازی مجدد سرویس Node/PM2/systemd (اجرای خودکار تراکنشی migrationهای `0001`، `0002`، `0003` در startup) | DevOps / CI | ۱ دقیقه | ۳ دقیقه |
| **۴** | انتقال اتمیک `frontend-dist` به `/var/www/eshragh/dist` (با `rsync --delete` یا swap دایرکتوری) و reload وب‌سرور (Nginx) | DevOps / CI | ۳۰ ثانیه | ۲ دقیقه |
| **۵** | اجرای بررسی‌های سلامت پس از استقرار (Health Check & Smoke Tests) | توسعه‌دهنده / CI | ۱ دقیقه | ۳ دقیقه |

---

## ۵. بررسی سلامت پس از استقرار (Post-Deploy Health Checks)

### الف) بررسی `/api/app-version`
- درخواست: `GET https://masalname.ir/api/app-version`
- معیار موفقیت:
  - HTTP `200`
  - مقدار `version` برابر نسخه منتشرشده (`mb_000.12.97`)
  - مقدار `buildId` دقیقاً برابر `GITHUB_SHA` همان commit منتشرشده
  - تطابق کامل با `GET https://masalname.ir/build-info.json`

### ب) بررسی `/api/health`
- درخواست: `GET https://masalname.ir/api/health`
- معیار موفقیت:
  - HTTP `200` و `ok: true`
  - `fallbackEngineReady: true`
  - بررسی وضعیت `aiConfigured` و `shahkarConfigured` (در حال حاضر هر دو `false` در production؛ نباید خطای ۵۰۰ تولید شود)

### ج) بررسی‌های دود (Smoke Tests)
1. `GET /api/state/account/phone_09120000000` بدون کوکی نشست -> باید `401` با `{ ok: false, code: "AUTH_REQUIRED" }` برگرداند.
2. `GET /api/explore` -> HTTP `200` بدون کارت‌های `archivedAt`.
3. لاگ سرویس (`journalctl` / `pm2 logs`): بدون خطای uncaught، بدون `SQLITE_ERROR` و بدون هیچ secret/token.

---

## ۶. معیار تشخیص خطا (Failure Criteria)

در صورت وقوع هر یک از موارد زیر، استقرار **ناموفق** تلقی شده و Rollback فوری اجرا می‌شود:
1. خطای HTTP غیر از `200` روی `/api/health` یا `/api/app-version` پس از ۳ تلاش متوالی (هر ۱۰ ثانیه).
2. عدم تطابق `buildId` بین `/api/app-version` و `GITHUB_SHA` مورد انتظار.
3. خطای migration در startup سرور یا کرش مکرر پروسه backend (بیش از ۲ بار restart در ۶۰ ثانیه).
4. خطای ۵۰۰ در ورود، خواندن پروفایل یا Explore، یا نرخ خطای ۵xx بالای ۲٪ در ۵ دقیقه اول پس از استقرار.

---

## ۷. مراحل Rollback

### الف) Rollback Frontend (مسئول: DevOps / توسعه‌دهنده — Timeout: ۲ دقیقه)
1. جایگزینی `/var/www/eshragh/dist` از `/var/backups/eshragh/<TIMESTAMP>/app-prev/dist/`.
2. Reload وب‌سرور (`nginx -s reload`).
3. تأیید بازگشت `build-info.json` به نسخه قبلی.

### ب) Rollback Backend (مسئول: DevOps / توسعه‌دهنده — Timeout: ۳ دقیقه)
1. توقف سرویس backend (`pm2 stop eshragh` یا `systemctl stop eshragh`).
2. بازگردانی کدهای `server.ts`, `server/`, `src/lib/`, `src/types/`, `src/data/`, `src/gamification/` از `/var/backups/eshragh/<TIMESTAMP>/app-prev/`.
3. شروع مجدد سرویس و تأیید `GET /api/health` (`ok: true`).

### ج) Rollback Migration (مسئول: توسعه‌دهنده ارشد / DBA — Timeout: ۵ دقیقه)
- هر ۳ migration فعلی (`0001_core_indexes_and_short_links`، `0002_peer_review_audit_and_entity_roles`، `0003_account_concurrency_revision`) **کاملاً افزایشی (additive و non-destructive)** هستند؛ بنابراین کد نسخه قبلی حتی در حضور ستون `account_revision` و جدول `short_links` بدون خطا به کار خود ادامه می‌دهد.
- در صورت بروز هرگونه خرابی یا نیاز به بازگشت کامل دیتابیس:
  1. توقف سرویس backend.
  2. جابه‌جایی فایل‌های فعلی `*.sqlite*` (شامل `-wal` و `-shm`) به مسیر قرنطینه.
  3. بازیابی کامل فایل‌های `.sqlite` از `/var/backups/eshragh/<TIMESTAMP>/db/`.
  4. اجرای `PRAGMA integrity_check;` روی دیتابیس بازیابی‌شده و شروع مجدد سرویس.
