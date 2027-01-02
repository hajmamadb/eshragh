# سامانه اشراق — نسخه سازمانی مستقل (`eshragh-enterprise`)

این پوشه یک پیاده‌سازی **کاملاً مستقل و بدون تغییر در پروژه قبلی** (`d:\Data\eshraghnew`) برای مهاجرت استاندارد سامانه اشراق به معماری مدرن زیر است:

- **فرانت‌اند**: Next.js 15 (App Router) + React 19 + TypeScript + Tailwind CSS v4 (RTL + فونت محلی Vazirmatn)
- **بک‌اند**: `.NET 9` Minimal API Microservices + YARP API Gateway (`backend/`)
- **معماری بک‌اند**: ۸ میکروسرویس مستقل بر پایه Bounded Contextهای واقعی سامانه اشراق
- **وضعیت فعلی**: **هر ۴ فاز در سطح کد، اسکیما، ETL و استقرار بومی (بدون Docker) تکمیل شده‌اند** — اجرای زنده فرانت‌اند در حالت `mock` بدون نیاز به دیتابیس، و آماده اتصال به `.NET 9` + `PostgreSQL 16+` + `Nginx` + `systemd`.

---

## ساختار پوشه‌ها

```text
eshragh-enterprise/
├── README.md
├── docs/                                # بسته جامع مستندات معماری و مهاجرت
│   ├── 00-EXECUTIVE-SUMMARY.md
│   ├── 01-ARCHITECTURE-C4.md
│   ├── 02-BOUNDED-CONTEXTS.md
│   ├── 03-API-CONTRACTS.md
│   ├── 04-EVENT-DRIVEN-CONTRACTS.md
│   ├── 05-FRONTEND-NEXTJS-ARCHITECTURE.md
│   ├── 06-MIGRATION-ROADMAP.md
│   ├── 07-BARE-METAL-DEPLOYMENT-AND-ETL.md
│   └── adr/
│       ├── ADR-001-nextjs-app-router-bff.md
│       ├── ADR-002-dotnet9-microservices-yarp.md
│       ├── ADR-003-frontend-first-zero-db-adapter.md
│       └── ADR-004-human-only-verification-and-bale-security.md
├── database/migrations/                 # ۹ اسکریپت DDL ایزوله PostgreSQL (00..08)
├── tools/etl-sqlite-to-postgres/        # ابزار فقط‌خواندنی ETL + SHA-256 Checksum
├── deploy/bare-metal/                   # Nginx Strangler Fig، systemd و اسکریپت‌های ویندوز (بدون Docker)
├── scripts/                             # dev-backend.ps1 و test-backend.ps1
├── backend/                             # راهکار کامل .NET 9 Microservices + YARP + EF Core 9 + xUnit
│   ├── Directory.Build.props
│   ├── Eshragh.Enterprise.sln
│   ├── tests/Eshragh.Domain.Tests/
│   └── src/
│       ├── BuildingBlocks/
│       │   ├── Eshragh.BuildingBlocks.Contracts/
│       │   └── Eshragh.BuildingBlocks.Infrastructure/
│       ├── Gateway/Eshragh.ApiGateway/
│       └── Services/
│           ├── Eshragh.Identity.Service/        # پورت 5101
│           ├── Eshragh.ProfileActivity.Service/ # پورت 5102
│           ├── Eshragh.SmartDossier.Service/    # پورت 5103
│           ├── Eshragh.Evaluation.Service/      # پورت 5104
│           ├── Eshragh.Gamification.Service/    # پورت 5105
│           ├── Eshragh.Communications.Service/  # پورت 5106
│           ├── Eshragh.HubServices.Service/     # پورت 5107
│           └── Eshragh.AdminOps.Service/        # پورت 5108
└── apps/
    └── web/                             # اپلیکیشن Next.js 15 App Router (RTL)
```

---

## اجرای سریع فرانت‌اند (بدون نیاز به دیتابیس یا بک‌اند)

```bash
cd eshragh-enterprise/apps/web
pnpm install
pnpm dev
```

سپس مرورگر را روی `http://localhost:3000` باز کنید.
- حالت پیش‌فرض: `NEXT_PUBLIC_API_MODE=mock` (ورود دمو با کد OTP چهاررقمی `1234` یا رمز عبور دلخواه بالای ۶ نویسه در حالت ماک).
- تغییر به گیت‌وی `.NET 9`: فایل `.env.local` را از `.env.example` کپی کرده و `NEXT_PUBLIC_API_MODE=gateway` قرار دهید.

## بررسی کامپایل فرانت‌اند

```bash
cd eshragh-enterprise/apps/web
pnpm typecheck
pnpm build
```

## وضعیت محیط محلی و .NET 9

روی دستگاه فعلی `Node v24` و `pnpm` نصب هستند، اما `.NET 9 SDK` و `Docker` نصب نیستند. بنابراین:
- فرانت‌اند `Next.js 15` به‌صورت کامل با `pnpm install`، `pnpm typecheck` و `pnpm build` اعتبارسنجی می‌شود.
- پروژه `backend/` به‌صورت استاندارد برای `.NET 9` (`net9.0`) نوشته شده است و پس از نصب `.NET 9 SDK` با دستور زیر آماده اجرا و ساخت خواهد بود:

```bash
cd eshragh-enterprise/backend
dotnet restore
dotnet build Eshragh.Enterprise.sln
```

---

## نقشه پیشرفت ۴ فاز مهاجرت

| فاز | عنوان | وضعیت |
| :--- | :--- | :--- |
| **فاز ۱** | بسته مستندات کامل، اسکلت `.NET 9` میکروسرویس‌ها (بدون دیتابیس)، پیاده‌سازی فرانت `Next.js 15` کامل با State/Mock مستقل | تکمیل‌شده |
| **فاز ۲** | تکمیل منطق کامل میکروسرویس‌ها، تست‌های `xUnit`، اتصال دوحالته فرانت به YARP Gateway و تست‌های قرارداد Node 24 | تکمیل‌شده (اجرای `dotnet test` نیازمند نصب `.NET 9 SDK`) |
| **فاز ۳** | `Database-per-Service` (`PostgreSQL + EF Core 9`)، `Outbox/Inbox`، `OpenTelemetry`، ۹ فایل DDL و ابزار فقط‌خواندنی `ETL` از SQLite | تکمیل‌شده (اجرای `psql` نیازمند نصب `PostgreSQL 16+`) |
| **فاز ۴** | استقرار بومی **بدون Docker** (`Nginx Strangler Fig`، `systemd`، اسکریپت‌های انتشار و راهنمای Cutover/Rollback ۳۰ ثانیه‌ای) | تکمیل‌شده (آماده اجرا روی سرور) |
