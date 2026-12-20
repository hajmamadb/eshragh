# معماری و ساختار

## کشف معماری

- **Frontend:** React 19، TypeScript، Vite 8، Tailwind CSS 4، رابط RTL و PWA.
- **Backend:** Express در `server.ts` و Routerهای مستقل در `server/`.
- **داده:** SQLite داخلی Node (`node:sqlite`)، چند فایل دیتابیس زیر `data/`؛ Firebase Auth/Firestore نیز از مرورگر استفاده می‌شود.
- **سرویس‌های خارجی:** مدل‌های هوش مصنوعی، شاهکار، پیامک TSMS و ربات بله.
- **استقرار:** GitHub Actions برای type-check، آزمون، build و استقرار مشروط؛ build و deploy عملیاتی در این ممیزی اجرا نشدند.

## نقشه اجزا

```mermaid
flowchart TD
  Browser["React PWA<br/>Pages, features, services"]
  Local["localStorage<br/>صف همگام‌سازی"]
  API["Express API<br/>server.ts + server/* routers"]
  Core["EshraghCoreDatabase<br/>SQLite"]
  Gam["Gamification repository<br/>SQLite JSON payloads"]
  Catalog["AI / role-skills repositories<br/>SQLite"]
  Cloud["Firebase Auth / Firestore"]
  Ext["AI, Shahkar, TSMS, Bale"]
  CI["GitHub Actions"]

  Browser <--> Local
  Browser --> API
  Browser <--> Cloud
  API --> Core
  API --> Gam
  API --> Catalog
  API --> Ext
  CI --> API
```

جریان State بخشی از تغییرات `localStorage` را به `/api/state/*` می‌فرستد؛ سرویس‌های دیگر نیز API یا Firestore را جداگانه صدا می‌زنند. این مدل چند مسیر ماندگاری (مرورگر، SQLite و Firestore) دارد و باید مالکیت و ترتیب همگام‌سازی در قرارداد واحد تعریف شود.

## ارزیابی

- تفکیک دامنه‌ای در `src/features`, `src/services` و `server/*` آغاز شده و APIها اغلب Router مجزا دارند.
- هسته هنوز متمرکز است: `server.ts` حدود ۴٫۴ هزار خط handler و راه‌اندازی دارد؛ `server/database/core.ts` نیز بیش از ۴ هزار خط و مسئول State، کاربران، اعلان‌ها و دیتابیس‌های متعدد است.
- `server/gamification/router.ts` همه عملیات یک دامنه گسترده را در یک Router قرار می‌دهد و موتور، مخزن و قرارداد HTTP به هم نزدیک‌اند.
- تنظیم route سمت مرورگر در `src/App.tsx` و `src/lib/routes.ts` است؛ وابستگی به State و `localStorage` به‌جای Router مستقل، مسیرهای عمیق و جداسازی صفحه را سخت‌تر می‌کند.
- مرزهای امنیتی سراسری برای API تعریف نشده‌اند؛ محافظت در چند Router خاص و با رویه‌های متفاوت انجام می‌شود (SEC-001).
- ساختار چند دیتابیس SQLite به‌تدریج به دیتابیس مرکزی migrate می‌شود؛ راه‌اندازی backend می‌تواند schema، seed و مهاجرت اجرا کند (DB-001).

## نتیجه معماری

معماری فعلی یک **سامانه یکپارچه ماژولارِ درحال گذار** است، نه سرویس‌های مستقل. این انتخاب برای حجم فعلی قابل‌فهم است؛ اما تمرکز منطق در فایل‌های مرکزی، ذخیره‌سازی چندگانه و نبود مرز مجوزدهی مشترک، تغییرات بین‌دامنه‌ای و رشد تیم را پرهزینه می‌کند. ابتدا باید مرزهای auth و مالکیت تثبیت شوند؛ سپس هسته به سرویس‌های حوزه‌ای کوچک‌تر شکسته شود.
