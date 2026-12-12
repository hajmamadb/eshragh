# استقرار production

پس از push شدن commit به شاخهٔ `main`، workflow مربوطه ابتدا lint و build را اجرا می‌کند. استقرار به `masalname.ir` فقط وقتی فعال می‌شود که متغیر مخزن `DEPLOY_ENABLED` برابر `true` باشد.

## راه‌اندازی یک‌باره

1. گذرواژه‌ای را که قبلاً در گفتگو فرستاده شد، پیش از فعال‌سازی deploy عوض کنید. از گذرواژه برای GitHub Actions استفاده نکنید.
2. یک SSH key اختصاصی برای deploy بسازید؛ کلید عمومی را برای کاربر SSH روی سرور در `authorized_keys` ثبت کنید.
3. در تنظیمات GitHub مخزن، بخش **Secrets and variables → Actions**، این دو secret را ثبت کنید:
   - `DEPLOY_SSH_KEY`: کلید خصوصی اختصاصی deploy.
   - `DEPLOY_KNOWN_HOSTS`: خط `known_hosts` سرور روی پورت SSH تنظیم‌شده. fingerprint را پیش از ثبت، از پنل معتبر میزبان تأیید کنید.
4. این repository variables برای مقصد تنظیم شده‌اند: `DEPLOY_HOST`, `DEPLOY_PORT`, `DEPLOY_USER`. در صورت تغییر میزبان، آن‌ها را در همین بخش به‌روز کنید.
5. سرور باید Node.js `24.22.3`، pnpm `12.25.1` و PM2 داشته باشد. نصب وابستگی‌ها فقط lifecycle scriptهای صریحاً مجاز در `pnpm-workspace.yaml` را اجرا می‌کند. فرایند PM2 باید از یک checkout تمیز همین مخزن روی شاخهٔ `main` اجرا شود و `origin` آن به `hajmamadb/eshragh` اشاره کند؛ سرور نیز باید بتواند بدون prompt شاخهٔ `main` را از GitHub دریافت کند.
6. پس از چرخاندن گذرواژه، نصب کلید و ثبت secrets، متغیر repository با نام `DEPLOY_ENABLED` و مقدار `true` را اضافه کنید. برای توقف deploy آن را به `false` تغییر دهید.

## جلوگیری از به‌روزرسانی سرویس اشتباه

Workflow فهرست PM2 را بدون چاپ محیط فرایندها بررسی می‌کند و فقط وقتی deploy می‌کند که دقیقاً یک فرایند PM2 به checkoutای با remote برابر `hajmamadb/eshragh` اشاره کند. اگر صفر یا چند فرایند پیدا شود، deploy متوقف می‌شود. همچنین اگر checkout تغییر محلی داشته باشد یا روی شاخهٔ `main` نباشد، هیچ reset یا پاک‌سازی انجام نمی‌شود و job شکست می‌خورد تا بررسی شود.

پس از build روی سرور، فقط همان فرایند PM2 reload می‌شود و سپس `https://masalname.ir/` بررسی سلامت می‌شود. داده‌های runtime و فایل `.env` تغییر داده یا جایگزین نمی‌شوند.
