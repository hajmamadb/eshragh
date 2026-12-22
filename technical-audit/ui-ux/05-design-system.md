# نظام طراحی پیشنهادی

## 1. Design tokens

### رنگ
| توکن | مقدار پیشنهادی |
|---|---|
| primary | `#080A4F` |
| primary-hover | ترکیب ۸ تا ۱۲ درصد تیره‌تر |
| background | `#F3F5FF` |
| surface | `#FFFFFF` |
| border | `#D8DAE8` یا derived mix فعلی |
| text | `#1A1A2E` |
| muted | `#737373` |
| success | `#0C5C3D` |
| warning | `#F1C40F` |
| error | `#E7000B` |
| info | `#3A81F6` |

گرادیان برند فقط برای هدر و عنصر نمایشی اصلی مجاز باشد؛ در کارت‌های عملیاتی و form actions حذف شود.

### تایپوگرافی
- فونت: Vazirmatn خودمیزبان
- وزن‌ها: ۴۰۰، ۵۰۰، ۷۰۰
- عنوان صفحه: ۲۰ تا ۲۴ پیکسل
- عنوان بخش: ۱۶ تا ۱۸ پیکسل
- متن اصلی: ۱۴ تا ۱۵ پیکسل
- متن کمکی: ۱۲ تا ۱۳ پیکسل
- خط شماره و mixed Persian/Latin: tabular-nums و direction منطقی
- line-height: ۱٫۸ برای متن فارسی

### فاصله
| توکن | مقدار |
|---|---|
| 0 | 0 |
| xs | 8px |
| sm | 12px |
| md | 16px |
| lg | 24px |
| xl | 32px |

radius: 8، 12 و 16؛ برای دکمه و فیلد ۱۲ و برای کارت سطح متوسط ۱۶.

## 2. اجزای مورد استانداردسازی

| کامپوننت | حالت‌های الزامی |
|---|---|
| Button | default, hover, focus, disabled, loading |
| IconButton | default, hover, focus, disabled, destructive |
| Input | default, hover, focus, disabled, error, readOnly |
| Select | default, hover, focus, disabled, error |
| Checkbox / Radio | checked, unchecked, indeterminate, disabled |
| Table | header, row hover, selected, loading, empty, error |
| Card | default, interactive, selected, disabled |
| Tabs | default, active, focus, disabled |
| Modal | sm/md/lg, loading, error, close/focus behavior |
| Drawer | open, close, loading, focus trap |
| Dropdown / Menu | open, active, disabled, keyboard navigation |
| Badge | neutral, success, warning, error, info |
| Tooltip | hover/focus, short text |
| Alert | info, success, warning, error |
| Toast | success, info, error, progress |
| Empty / Loading / Error | صفحه، بخش، ردیف |
| Pagination | normal, compact, disabled |
| Search / Filter | idle, typing, active, no result |

## 3. قواعد مشترک
1. `Button` فقط یک primary و حداکثر یک secondary در هر context اصلی دارد.
2. عملیات کم‌استفاده در Menu/More قرار می‌گیرد.
3. هر فرم از label, hint, error و required state یکسان استفاده می‌کند.
4. Modalها از API و overlay و اندازه مشترک استفاده می‌کنند.
5. دسترسی با رنگ تأیید نمی‌شود؛ متن یا نماد نیز وجود دارد.
6. target touch حداقل ۴۸ پیکسل حفظ شود.
