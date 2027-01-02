# ۶. نقشه راه مهاجرت مرحله‌ای (`Strangler Fig Migration Roadmap`)

## فاز ۱ — زیرساخت مستقل، مستندات و فرانت کامل بدون دیتابیس
- [x] ایزوله‌سازی پوشه `eshragh-enterprise/` در `.gitignore` بدون تغییر در کد فعلی
- [x] تدوین مستندات کامل C4، Bounded Context، قراردادهای API و Event و ۴ ADR
- [x] اسکلت `.NET 9` شامل `Eshragh.BuildingBlocks.Contracts`، `Eshragh.ApiGateway (YARP)` و ۸ میکروسرویس In-Memory
- [x] پیاده‌سازی اپلیکیشن کامل `Next.js 15` (همه مسیرهای پورتال کاربر + تمام ۱۱ مسیر `/admin/*` شامل `/admin/hub-services` و `/admin/gamification`) با حالت `mock` بدون نیاز به دیتابیس
- [x] بازرسی و رفع کامل ایرادهای UI/UX موبایل و دسکتاپ با تست زنده مرورگر (۰ خطای کنسول JS)

## فاز ۲ — تکمیل قراردادها، تست‌های واحد و اتصال دوحالته فرانت به YARP Gateway
- [x] تکمیل قوانین هسته در `Eshragh.BuildingBlocks.Contracts` (`DossierRules.ValidateCaseFinalApproval`، `AminHistoryCalculator`، `BaleSecurityRules`)
- [x] ارتقای هر ۸ میکروسرویس `.NET 9` به برابری کامل CRUD و اعتبارسنجی با پنل مدیریت و پورتال کاربر (سیاست نسخه‌دار و `rollback`، کوکی `HttpOnly`، فیلترها)
- [x] ایجاد پروژه تست واحد `xUnit` (`backend/tests/Eshragh.Domain.Tests`) و ثبت در `Eshragh.Enterprise.sln`
- [x] اتصال کامل `eshraghApi` دوحالته (`mock` / `gateway`) به `EshraghProvider` + نمایش زنده وضعیت درگاه در هدر مدیریت
- [x] افزودن تست‌های اجرایی Node 24 (`apps/web/tests/phase2-contracts.test.ts`) و اسکریپت‌های PowerShell (`scripts/dev-backend.ps1` و `scripts/test-backend.ps1`)
- [ ] **وابسته به نصب `.NET 9 SDK` روی سیستم میزبان/CI**: اجرای `scripts/test-backend.ps1` (`dotnet build` + `dotnet test`).

## فاز ۳ — Database-per-Service (`EF Core 9 + PostgreSQL`)، `Outbox/Inbox` و `ETL` از SQLite
- [x] افزودن `Eshragh.BuildingBlocks.Infrastructure` (`StorageOptions`، `OutboxMessageEntity`، `InboxMessageEntity`، `InMemoryOutboxInboxStore` و `OpenTelemetry` extensions)
- [x] تست‌های واحد `OutboxInboxTests.cs` (تضمین `Idempotency` و پردازش دقیقاً یک‌بار به ازای هر مصرف‌کننده)
- [x] ایجاد ۹ اسکریپت DDL ایزوله PostgreSQL (`database/migrations/00_bootstrap_databases.sql` تا `08_eshragh_admin_ops.sql`)
- [x] افزودن `DbContext` اختصاصی EF Core 9 و `appsettings.json` (با حالت پیش‌فرض امن `InMemory` و قالب `Postgres` بدون رمز هاردکدشده) به هر ۸ میکروسرویس
- [x] ساخت و تست ابزار فقط‌خواندنی **SQLite → PostgreSQL ETL** همراه با `SHA-256 Checksum` و `manifest.json` (`tools/etl-sqlite-to-postgres/etl.ts`)
- [ ] **وابسته به سرور دارای PostgreSQL 16+ / Redis / RabbitMQ**: اجرای `setup-postgres-databases.ps1` و تزریق فایل‌های خروجی ETL.

## فاز ۴ — استقرار تولیدی بومی (بدون Docker) و Cutover تدریجی (`Strangler Fig`)
- [x] پیکربندی کامل Nginx معکوس ۴موجی (`deploy/bare-metal/nginx/masalname-strangler.conf`) با طرح بازگشت ۳۰ ثانیه‌ای
- [x] فایل‌های `systemd` بومی بدون Docker (`eshragh-service@.service`، `eshragh-gateway.service`، `eshragh-web.service` و `env.example`)
- [x] اسکریپت‌های انتشار و راه‌اندازی بومی ویندوز (`setup-postgres-databases.ps1` و `publish-native.ps1`)
- [x] مستند کامل استقرار بدون Docker (`docs/07-BARE-METAL-DEPLOYMENT-AND-ETL.md`)
- [x] *Dockerfiles / docker-compose عمداً حذف شدند (بنا به درخواست کاربر: عدم استفاده از Docker).*
- [ ] اجرای موج‌های ۱ تا ۴ روی سرور تولیدی پس از نصب `.NET 9 Runtime` و `PostgreSQL 16+`.
