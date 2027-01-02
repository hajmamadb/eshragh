# ۷. راهنمای استقرار بومی (بدون Docker) و انتقال داده از SQLite

این راهنما مخصوص محیط‌های **بدون Docker (Bare-Metal Linux / Windows)** طراحی شده است تا نسخه سازمانی `Next.js 15 + .NET 9 Microservices` بدون هیچ کانتینری روی سرور واقعی اجرا و به‌صورت تدریجی (Strangler Fig) جایگزین سامانه قبلی شود.

---

## ۱. پیش‌نیازهای بومی روی سرور
- **Node.js 24 LTS** + `pnpm`
- **.NET 9 Runtime / SDK** (`dotnet --version`)
- **PostgreSQL 16+** (نصب مستقیم به‌عنوان سرویس سیستم‌عامل)
- **Redis 7+** (اختیاری در فاز ۲، الزامی در مقیاس تولیدی فاز ۳+)
- **RabbitMQ 3.13+** (برای پردازش رویدادمحور غیرهمگام و مصرف جداول `outbox_messages`/`inbox_messages`)
- **Nginx** + گواهی TLS (`certbot`)

---

## ۲. راه‌اندازی ۸ دیتابیس مستقل (`Database-per-Service`)

ابتدا نقش کم‌دسترسی `eshragh` را در PostgreSQL بسازید (رمز قوی خارج از مخزن نگه داشته شود):

```sql
CREATE ROLE eshragh WITH LOGIN PASSWORD '<STRONG_PASSWORD>';
```

سپس روی ویندوز اسکریپت [setup-postgres-databases.ps1](file:///d:/Data/eshraghnew/eshragh-enterprise/deploy/bare-metal/windows/setup-postgres-databases.ps1) را اجرا کنید یا روی لینوکس:

```bash
psql -U postgres -f database/migrations/00_bootstrap_databases.sql
psql -U eshragh -d eshragh_identity        -v ON_ERROR_STOP=1 -f database/migrations/01_eshragh_identity.sql
psql -U eshragh -d eshragh_activities      -v ON_ERROR_STOP=1 -f database/migrations/02_eshragh_activities.sql
psql -U eshragh -d eshragh_dossiers        -v ON_ERROR_STOP=1 -f database/migrations/03_eshragh_dossiers.sql
psql -U eshragh -d eshragh_evaluations     -v ON_ERROR_STOP=1 -f database/migrations/04_eshragh_evaluations.sql
psql -U eshragh -d eshragh_gamification    -v ON_ERROR_STOP=1 -f database/migrations/05_eshragh_gamification.sql
psql -U eshragh -d eshragh_communications  -v ON_ERROR_STOP=1 -f database/migrations/06_eshragh_communications.sql
psql -U eshragh -d eshragh_hub_services    -v ON_ERROR_STOP=1 -f database/migrations/07_eshragh_hub_services.sql
psql -U eshragh -d eshragh_admin_ops       -v ON_ERROR_STOP=1 -f database/migrations/08_eshragh_admin_ops.sql
```

---

## ۳. انتقال داده امن (Read-Only ETL) از SQLite به PostgreSQL

ابزار [`tools/etl-sqlite-to-postgres/etl.ts`](file:///d:/Data/eshraghnew/eshragh-enterprise/tools/etl-sqlite-to-postgres/etl.ts) فایل‌های SQLite قبلی را **فقط خواندنی** باز می‌کند، فایل‌های SQL کاملاً Idempotent (`ON CONFLICT DO NOTHING`) می‌سازد و برای هر جدول **تعداد رکورد + SHA-256 Checksum** را در `manifest.json` ذخیره می‌کند.

```bash
# ۱) ممیزی فقط‌خواندنی (بدون تولید فایل خروجی)
node eshragh-enterprise/tools/etl-sqlite-to-postgres/etl.ts --dry-run --data-dir ./data

# ۲) تولید فایل‌های SQL قابل انتقال + manifest.json
node eshragh-enterprise/tools/etl-sqlite-to-postgres/etl.ts --write --data-dir ./data --out-dir ./etl-output
```

---

## ۴. انتشار بومی (`Native Publish`) و اجرای systemd

1. روی ویندوز یا سرور بیلد:
   ```powershell
   .\eshragh-enterprise\deploy\bare-metal\windows\publish-native.ps1 -Runtime linux-x64
   ```
2. کپی خروجی به `/opt/eshragh-enterprise/` و تنظیم متغیرها در `/etc/eshragh-enterprise/eshragh.env` (بر اساس `deploy/bare-metal/systemd/env.example` با `chmod 600`).
3. فعال‌سازی سرویس‌های systemd:
   ```bash
   sudo cp deploy/bare-metal/systemd/*.service /etc/systemd/system/
   sudo systemctl daemon-reload
   for svc in Identity ProfileActivity SmartDossier Evaluation Gamification Communications HubServices AdminOps; do
     sudo systemctl enable --now "eshragh-service@${svc}.service"
   done
   sudo systemctl enable --now eshragh-gateway.service eshragh-web.service
   ```

---

## ۵. Cutover تدریجی با Nginx (Strangler Fig) و Rollback در ۳۰ ثانیه

پیکربندی آماده در `deploy/bare-metal/nginx/masalname-strangler.conf` قرار دارد:
- **موج ۱**: `/services`، `/points`، `/notifications`
- **موج ۲**: `/explore`، `/direct`، `/my-page`، `/workspace`
- **موج ۳**: `/activity`، `/dashboard`، `/admin`
- **موج ۴ (نهایی)**: `/auth`، `/l/`، `/api/bale/webhook`

> **طرح بازگشت (Rollback)**: سامانه قبلی همچنان دست‌نخورده روی پورت `3001` فعال می‌ماند؛ در صورت مشاهده هر خطا کافی است بلوک موج فعال را در Nginx کامنت کرده و `sudo nginx -t && sudo systemctl reload nginx` را اجرا کنید.
