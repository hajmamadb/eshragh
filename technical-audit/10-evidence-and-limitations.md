# شواهد، روش بررسی و محدودیت‌ها

## روش

1. ساختار مخزن و وضعیت Git فهرست شد؛ وضعیت اولیه clean بود.
2. فناوری‌ها و فرمان‌ها از manifest، lockfile، Vite، TypeScript و workflow شناسایی شدند.
3. الگوهای route، auth، fetch، persistence، transaction و خطا در source با جست‌وجوی ایستا پیدا و فایل‌های حساس منتخب به‌صورت مستقیم خوانده شدند.
4. SQLiteها با `mode=ro` باز شدند و فقط نام جدول، ستون، کلید و FK/Index از PRAGMA خوانده شد. هیچ رکورد یا row count خوانده نشد.
5. `pnpm lint` و همان مجموعه تست متمرکز CI اجرا شد؛ build اجرا نشد.

## مسیرهای پوشش‌داده‌شده

- پیکربندی: `package.json`, `pnpm-lock.yaml`, `bun.lock`, `pnpm-workspace.yaml`, `tsconfig.json`, `vite.config.ts`, `eslint.config.mjs`, `.gitignore`.
- Backend: `server.ts`; شاخه‌های `server/auth`, `server/admin`, `server/ai-models`, `server/announcements`, `server/bale`, `server/catalog`, `server/database`, `server/diagnostics`, `server/direct-messages`, `server/feedback`, `server/gamification`, `server/role-documents`, `server/role-skills`, `server/sms`, `server/state`.
- Frontend: `src/App.tsx`; پوشه‌های `src/components`, `src/data`, `src/features`, `src/gamification`, `src/lib`, `src/services`, `src/styles`, `src/types`.
- زیرساخت و مستندات: `firestore.rules`, `.github/workflows/deploy-production.yml`, `docs/deployment.md`, `docs/gamification-architecture.md`.
- آزمون‌ها: فایل‌های `*.test.ts(x)` و `*.verify.ts` در `src/`, `server/`, `tests/`.
- موجودی `rg` شامل حدود ۲۰۲ فایل متنی/کدی خارج از dependency، build، داده و باینری بود. این به معنی خواندن خط‌به‌خط همه ۲۰۲ فایل نیست؛ جست‌وجوی سراسری و بازبینی عمیق روی هسته‌ها و مسیرهای پرریسک انجام شد.

## نتایج قابل تکرار

- `pnpm lint` → اجرای `tsc --noEmit`، exit code 0.
- آزمون‌های متمرکز workflow با `pnpm exec tsx --test ...` → ۱۸ pass، ۰ fail.
- metadata SQLite: شش فایل `.sqlite`، ۵۲ جدول در دیتابیس اصلی؛ فقط دو FK در Schema اصلی. داده واقعی خوانده نشد.
- فایل‌های محیطی: محتوای `.env` و `.env.deploy` خوانده نشد. `git ls-files '.env*'` فقط `.env.example` را نشان داد.
- هیچ فایل منبع، دیتابیس اصلی، migration، dependency، history، deploy یا سرویس تولید تغییر داده نشد. فایل‌های گزارش این پوشه خروجی مجاز این مأموریت‌اند.

## موارد بررسی‌نشده/محدودیت

- داده/تعداد رکورد، query plan، مهاجرت واقعی، صحت production DB، backup و recovery.
- سرویس زنده و مرورگر، پیکربندی proxy/TLS/CORS و دسترسی واقعی شبکه؛ هیچ تست نفوذ یا درخواست endpoint انجام نشد.
- فایل‌های `.env*` غیرنمونه، logها، داده کاربران، باینری‌ها/آرشیوهای `TSMS/`، PDF/XLSX و build خروجی `dist/`.
- آسیب‌پذیری شناخته‌شده وابستگی‌ها: اسکن CVE انجام نشد؛ نیازمند advisory scan کنترل‌شده و خارج از این محیط است.
- سنجش بار، کارایی، memory profile، پوشش تست، E2E، دسترس‌پذیری بصری و تجربه واقعی کاربران.
- تاریخچه Git و محتوای commitها؛ فقط وضعیت اولیه working tree مشاهده شد.
- `pnpm build` عمداً اجرا نشد چون `vite.config.ts` فایل `APP_VERSION` را تغییر می‌دهد و build در `dist/` می‌نویسد.

## سطح اطمینان

«قطعی» در این گزارش به معنی مشاهده مستقیم رفتار/کد در مخزن است؛ به معنی اثبات سوءاستفاده در محیط تولید نیست. برای مواردی که به تنظیمات یا شبکه وابسته‌اند، اطمینان «احتمالی» ثبت شده و مقدارهای محرمانه برای تعیین وضعیت خوانده نشده‌اند.
