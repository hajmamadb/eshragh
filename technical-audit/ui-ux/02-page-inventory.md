# فهرست صفحات، اجزا و مسیرها

## صفحات اصلی
| صفحه | کامپوننت اصلی | مسیر | نقش‌های محتمل |
|---|---|---|---|
| ورود و ثبت‌نام | `AuthPage` | `/auth`، `/login` | مهمان |
| تنظیم امنیت | `PasswordSetupPage` | `/security-setup` | کاربر تازه‌وارد |
| تکمیل اولیه | `InitialProfileCompletionPage` | `/profile-completion` | کاربر تازه‌وارد |
| داشبورد | `UserDashboardPage` | `/dashboard` | کاربر |
| صفحه من | `MyPage` | `/my-page` | کاربر |
| اکسپلور | `ExplorePage` | `/explore`، `/explore?user=` | کاربر |
| ثبت فعالیت | `ActivityRegistrationPage` | `/activity` | کاربر |
| دایرکت | `DirectMessagesPage` | `/direct`، `/direct?thread=` | کاربر |
| نقش و مهارت | `RoleQaPage` | `/role-qa` | کاربر |
| پروفایل گروه | `GroupProfilePage` | `/group/:name` | کاربر، عضو یا مدیر گروه |
| مدیریت | `AdminDashboardPage` | `/admin/*` | نقش مدیریتی |

## بخش‌های مدیریت
| کلید | مسیر | هدف |
|---|---|---|
| verification | `/admin/verification` | احراز هویت، مالکیت و مراحل |
| evaluation | `/admin/evaluation` | ارزیابی مهارت‌ها |
| users | `/admin/users` | مدیریت کاربران |
| activity-cards | `/admin/activity-cards` | کارت‌های فعالیت |
| gamification | `/admin/gamification` | قواعد و پاداش‌ها |
| role-skills | `/admin/role-skills` | شناسنامه نقش مهارت |
| ai-models | `/admin/ai-models` | تنظیم مدل هوش مصنوعی |
| tsms | `/admin/tsms` | سرویس پیامک |
| bale | `/admin/bale` | تنظیم ربات بله |
| feedback | `/admin/feedback` | گزارش اشکال و پیشنهاد |
| announcements | `/admin/announcements` | پیام عمومی |

## Modal، Drawer و پنل‌های جانبی
- ورود OTP: `OtpVerificationModal`
- درگاه SSO: `SsoGatewayModal`
- تشخیص محیط و معیارها: `ChannelMetricsDetectorModal`
- احراز محیط: `EnvironmentVerificationModal`
- جزئیات نقش و مهارت: `RoleSkillDetailModal`
- پیش‌نمایش تصویر: `ImageLightboxModal`
- بازرسی مدیریتی: `AdminInspectorPanel`
- منوی موبایل مدیریت: Drawer موقت
- فیدبک جهانی: `GlobalFeedbackOverlay`
- نصب PWA: `PwaSettingsInstallRow`, `PwaInstallPrompt`

## اجزای مرزی مشترک
- AppBar موبایل و ناوبری پنجم: `MobileAppShell`, `SmartFooterMenu`
- Notification center
- Status badge
- Entity avatar
- Toast container
- Selectable tile
- Metrics chart
- Activity card specs و cover preview
- Gamification widgets

## نبودهای ساختاری مستند
1. کامپوننت دکمه یا ورودی عمومی واحد در کد یافت نشد؛ اکثر عناصر متناظر inline کلاس‌دارند.
2. Table به‌صورت اجزای مستقل یا markup تکراری در workspaceهای مختلف پیاده شده است.
3. Modalها در چند مسیر مستقل پیاده شده‌اند و اندازه و رفتارسهمی کاملاً یکسان نیستند.
4. Layoutهای کارت، چیدمان خطا و empty state بین صفحات بازتعریف شده‌اند.
