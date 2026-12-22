# واکنش‌گرایی و دسترس‌پذیری

## اندازه‌های هدف
- Mobile: 375px
- Tablet: 768px
- Laptop: 1366px
- Desktop: 1920px

## نتایج مبنی بر کد
| منطقه | 375 | 768 | 1366 | 1920 | ایراد |
|---|---|---|---|---|---|
| Mobile shell | 450px محدودشده | frame با حاشیه | جزوه تیره در desktop نیست | جزوه موبایل | قابل استفاده ولی محدود به موبایل |
| Appbar | 64px، دکمه‌ها فشرده | بهبود می‌شود | روی shell موبایل | روی shell موبایل | در 375 AppBar دارای لوگو، عنوان، مدیریت، اعلان و خروج هم‌زمان |
| Smart footer | 5 ستون | 450px مرکز | 450px مرکز | 450px مرکز | notch و resize فعلی قابل خطاست؛ 375 قاعده touch هر کلید دارد |
| Auth | مشاهده‌شده و قابل‌نمایش | نامشخص | نامشخص | نامشخص | در screenshot ارتفاع زیاد و چند روش هم‌زمان |
| Tables مدیریتی | Drawer و scroll | نیازمند بررسی | sidebar + table | فضای زیاد | احتمال scroll افقی و چسبندگی ستون‌ها |
| Modal | scroll نیاز دارد | باید تأیید شود | باید تأیید شود | باید تأیید شود | اندازه‌های متفاوت inline |

## دسترس‌پذیری تأییدشده در کد
- `direction: rtl` و logical properties در [index.css](../../src/index.css:99)
- focus ring عمومی در [index.css](../../src/index.css:122)
- برخی `aria-label`, `aria-modal`, `aria-expanded`
- reduced-motion در animationها
- برخی role dialog و landmarkها

## ریسک‌های شناسایی‌شده
1. اسکرول افقی در جداول گسترده بررسی نشده و در کد چند container با عرض ثابت احتمالی وجود دارد.
2. برخی رنگ‌های متن مستقیم در MyPage کنتراستشان مستند نیست.
3. همه IconButtonها label قابل‌دستیابی ندارند.
4. کنترل Drawer در mobile از `aria-haspopup` و بازگشت focus مطمئن نیست.
5. منوی footer با labelهای 10px در 375px خوانایی حداقلی دارد.
6. Tab active فقط با opacity و y position تفاوت دارد؛ در حالت پررنگ و focus باید بررسی شود.
7. چند Modal ممکن است trap focus، Escape و scroll lock یکسان نداشته باشند.
8. ترتیب tab در پنل‌های مدیریتی ممکن است به دلیل stateهای inline تغییر کند.

## چک‌لیست نهایی مورد نیاز
- استفاده Keyboard-only و Escape
- بررسی contrast حداقل 4.5:1 برای متن طبیعی
- بررسی min touch target 48×48
- بررسی zoom 200%
- بررسی Live region برای Toast و پیام خطا
- بررسی overflow افقی 375 و 768
- بررسی viewport 1920 برای پر شدن بی‌رویه
