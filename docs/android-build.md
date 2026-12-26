# ساخت نسخه Android اشراق

## مشخصات فعلی

- `applicationId`: `ir.faslevasl.eshragh`
- `compileSdk`: `36`
- `targetSdk`: `36`
- `minSdk`: `26` (Android 8.0)
- `versionCode`: `1300`
- `versionName`: `13.00`
- نام برنامه: `اشراق`

پروژه با Capacitor ساخته شده و فایل‌های وب از `dist/` به `android/app/src/main/assets/public/` کپی می‌شوند.

## پیش‌نیازهای لپ‌تاپ سازنده

1. Android Studio جدید
2. Android SDK Platform 36
3. Android SDK Build-Tools و Platform-Tools
4. JDK 17 یا JDK همراه Android Studio

## ساخت روی لپ‌تاپ

```powershell
pnpm install --frozen-lockfile
$env:GITHUB_SHA = (git rev-parse HEAD)
pnpm build
pnpm exec cap sync android
pnpm exec cap open android
```

در Android Studio ابتدا Gradle Sync را انجام دهید و سپس از مسیر `Build > Generate Signed Bundle / APK` خروجی AAB یا APK بسازید.

## اتصال بدون نیاز به ساخت APK جدید

نسخه Android همیشه از `https://masalname.ir` به‌عنوان **Bootstrap URL ثابت** استفاده می‌کند. این origin باید ثابت بماند تا فراخوانی‌های نسبی `/api/...`، cookie نشست و بررسی‌های same-origin بدون CORS اضافی کار کنند.

برای تغییر مقصد واقعی سرویس، دامنه `masalname.ir` را تغییر ندهید. مقصد را پشت reverse proxy، load balancer یا DNS به سرور جدید منتقل کنید:

```powershell
pnpm android:sync
```

در نتیجه، تغییر upstream یا مقصد backend از پنل عملیات/زیرساخت باعث نیاز به ساخت APK جدید نمی‌شود. فقط Bootstrap Domain و قرارداد HTTPS باید حفظ شوند.

تغییر `applicationId` پس از انتشار، اپ جدیدی در Google Play ایجاد می‌کند.
