# راهنمای استقرار خودکار Production با GitHub Actions

هر بار که تغییرات معتبر به شاخه `main` پوش می‌شوند (یا اجرای دستی از طریق `workflow_dispatch` انجام شود)، workflow تعریف‌شده در `.github/workflows/deploy-production.yml` به‌صورت خودکار مراحل `lint`، `ESLint`، تست‌های امنیتی و رگرسیون، `build` با تطبیق دقیق `GITHUB_SHA` و در صورت `DEPLOY_ENABLED=true`، استقرار کنترل‌شده روی سرور production را اجرا می‌کند.

> **قوانین امنیتی ثابت:**
> - هیچ کلید خصوصی، IP، نام کاربر یا مسیر سرور هرگز در کد یا workflow هاردکد نمی‌شود.
> - ساخت production بدون `GITHUB_SHA` معتبر ۴۰ کاراکتری (hex) متوقف می‌شود و `buildId` همیشه دقیقاً برابر SHA همان commit است.
> - `concurrency` فعال است تا دو deploy هم‌زمان اجرا نشوند.

---

## ۱. ساخت کلید اختصاصی SSH Deploy Key

روی سیستم امن مدیر (خارج از مخزن git)، یک کلید اختصاصی بدون passphrase برای GitHub Actions بسازید:

```bash
ssh-keygen -t ed25519 -C "github-actions-eshragh-deploy" -f ./eshragh_deploy_ed25519 -N ""
```

- فایل `eshragh_deploy_ed25519.pub` کلید عمومی است (برای سرور).
- فایل `eshragh_deploy_ed25519` کلید خصوصی است (**هرگز در چت، ایمیل یا مخزن ارسال نکنید**؛ فقط مستقیماً در GitHub Secret ثبت شود).

---

## ۲. ثبت Public Key و بررسی پیش‌نیازهای سرور

روی سرور production با کاربر deploy (`<DEPLOY_USER>`):

```bash
mkdir -p ~/.ssh && chmod 700 ~/.ssh
cat eshragh_deploy_ed25519.pub >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

### بررسی سرویس systemd (`eshragh-masalname.service`)

پیش از اولین deploy، موارد زیر را روی سرور بررسی کنید (workflow نیز همه آن‌ها را به‌صورت خودکار پیش از استقرار کنترل می‌کند):

```bash
systemctl is-active eshragh-masalname.service
systemctl show eshragh-masalname.service -p WorkingDirectory --value
systemctl show eshragh-masalname.service -p User --value
```

- سرویس باید `active` باشد.
- `WorkingDirectory` باید دقیقاً برابر `DEPLOY_APP_DIR` باشد.
- `User` باید دقیقاً برابر `DEPLOY_USER` باشد.
- کاربر `DEPLOY_USER` باید دسترسی نوشتن در `<DEPLOY_APP_DIR>`، `<DEPLOY_APP_DIR>/dist`، `server.ts`، `server/` و `src/` داشته باشد.

### تنظیم sudo محدود (بدون `NOPASSWD: ALL`)

مسیر دقیق `systemctl` را با `command -v systemctl` بررسی کنید (معمولاً `/usr/bin/systemctl`) و با `sudo visudo -f /etc/sudoers.d/eshragh-deploy` فقط دو فرمان زیر را برای `<DEPLOY_USER>` مجاز کنید:

```sudoers
<DEPLOY_USER> ALL=(root) NOPASSWD: /usr/bin/systemctl is-active eshragh-masalname.service, /usr/bin/systemctl restart eshragh-masalname.service
```

تأیید محدودیت با کاربر deploy:

```bash
sudo -n -l /usr/bin/systemctl is-active eshragh-masalname.service
sudo -n -l /usr/bin/systemctl restart eshragh-masalname.service
```

---

## ۳. تولید `known_hosts` معتبر

از روی یک سیستم مطمئن، کلید میزبان سرور را روی پورت SSH استخراج و fingerprint آن را با پنل سرور تطبیق دهید:

```bash
ssh-keyscan -p <DEPLOY_PORT> -H <DEPLOY_HOST>
```

خروجی معتبر این دستور را در Secret با نام `DEPLOY_KNOWN_HOSTS` قرار دهید.

---

## ۴. ثبت Secrets و Variables در GitHub

در مخزن GitHub به مسیر **Settings → Secrets and variables → Actions** بروید:

### الف) Repository Secrets (بخش Secrets)
| نام Secret | توضیح |
| :--- | :--- |
| `DEPLOY_SSH_KEY` | محتوای کامل فایل کلید خصوصی `eshragh_deploy_ed25519` |
| `DEPLOY_KNOWN_HOSTS` | خروجی تأییدشده `ssh-keyscan` روی `<DEPLOY_HOST>` و `<DEPLOY_PORT>` |

### ب) Repository Variables (بخش Variables)
| نام Variable | الزامی/اختیاری | توضیح |
| :--- | :--- | :--- |
| `DEPLOY_ENABLED` | الزامی | مقدار `true` برای فعال‌سازی deploy خودکار (`false` = فقط build و تست) |
| `DEPLOY_HOST` | الزامی | آدرس دامنه یا IP سرور production |
| `DEPLOY_PORT` | الزامی | پورت SSH سرور (عدد بین ۱ تا ۶۵۵۳۵) |
| `DEPLOY_USER` | الزامی | نام کاربر لینوکس سرویس و deploy |
| `DEPLOY_APP_DIR` | الزامی | مسیر واقعی پروژه روی سرور (منطبق با `WorkingDirectory` سرویس) |
| `DEPLOY_HEALTHCHECK_URL` | اختیاری | نشانی پایه سایت (پیش‌فرض: `https://masalname.ir/`) |
| `DEPLOY_BACKEND_HEALTHCHECK_URL` | اختیاری | نشانی سلامت backend (پیش‌فرض: `https://masalname.ir/api/role-documents/health`) |

---

## ۵. فعال‌سازی `DEPLOY_ENABLED` و اجرای اولین Deploy آزمایشی

1. ابتدا مقدار `DEPLOY_ENABLED` را روی `true` تنظیم کنید.
2. در تب **Actions** مخزن، workflow **«ساخت و استقرار production»** را انتخاب کرده و روی **Run workflow** (روی شاخه `main`) کلیک کنید — یا یک کامیت معتبر به `main` پوش نمایید.
3. برای مشاهده لاگ زنده، روی اجرای جاری کلیک کنید و دو job زیر را بررسی کنید:
   - **`build`**: اجرای `pnpm lint`، `eslint.quality.mjs`، تست‌های متمرکز، بررسی `GITHUB_SHA`، اجرای `pnpm build` و تطبیق `dist/build-info.json`.
   - **`deploy`**: استقرار backend (در صورت تغییر `server.ts`, `server/`, `src/lib/`, `src/types/`, `src/data/`, `src/gamification/`)، استقرار اتمیک `dist/`، و بررسی سلامت `/api/app-version`، `/api/health` و `/api/role-documents/health`.

---

## ۶. بررسی سلامت و Rollback

### Rollback خودکار در Workflow
- اگر restart سرویس یا health check بک‌اند شکست بخورد، workflow به‌صورت خودکار نسخه backup همان اجرا (`.backend-backup-<run_tag>`) را بازمی‌گرداند و سرویس را restart می‌کند.
- اگر استقرار frontend شکست بخورد، backend نیز به نسخه قبلی برگردانده می‌شود.
- اگر بررسی نهایی `/api/app-version` (تطابق `version` و `buildId == GITHUB_SHA`)، `/api/health` (`ok == true`) یا `/api/role-documents/health` پس از ۱۲ تلاش ناموفق باشد، هر دو بخش frontend (`.dist-backup-<sha>`) و backend به‌طور خودکار rollback می‌شوند.

### Rollback دستی اضطراری روی سرور
1. **Frontend**: جایگزینی `<DEPLOY_APP_DIR>/dist` از آخرین پوشه `.dist-backup-<sha>`.
2. **Backend**: بازگردانی `server.ts`, `server/`, `src/` از `.backend-backup-<run_tag>` و اجرای `sudo /usr/bin/systemctl restart eshragh-masalname.service`.
3. **دیتابیس و فایل‌های خصوصی**: `.env`، `data/`، `node_modules/` و `data/uploads/role-documents` در فرایند deploy هرگز حذف یا بازنویسی نمی‌شوند؛ برای rollback دیتابیس در صورت نیاز از backup زمان‌دار SQLite استفاده کنید.

---

## ۷. نکات عملیاتی و عیب‌یابی

- فایل‌های خصوصی نقش/مهارت زیر `data/uploads/role-documents` خارج از `dist` ذخیره می‌شوند و باید در backup روزانه سرور لحاظ شوند.
- دسترسی مدیر ریشه برای «پیام‌های عمومی» از متغیر محیطی `SYSTEM_ADMIN_PHONES` روی سرور خوانده می‌شود (هرگز در کد یا GitHub قرار ندهید).
- برای عیب‌یابی موقت ورود OTP/PWA، متغیرهای `DIAGNOSTICS_ENABLED`، `BALE_DIAGNOSTICS_CHAT_ID` و `VITE_DIAGNOSTICS_ENABLED` را روی سرور تنظیم و پس از بررسی دوباره `false` کنید.
