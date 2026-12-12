# گزارش ممیزی مستقل فنی و عملکردی موتور گیمیفیکیشن و ۱۶ مسیر مهارتی

> [!NOTE]
> این ممیزی به‌صورت **کاملاً خواندنی (Read-Only)** و بدون ایجاد هیچ تغییر در کد پروژه یا دست‌کاری پایگاه داده زنده (`d:/eshraghnew/data/gamification.sqlite`) انجام شده است. تمام تست‌های تغییردهنده (Mutation) روی یک کپی ایزوله و موقت از SQLite و سرور Express واقعی اجرا شده‌اند و خروجی‌های خام آن‌ها به‌صورت قابل راستی‌آزمایی در این گزارش مستند شده است.

---

## ۱. بررسی داده‌ها

### ۱.۱. راستی‌آزمایی ذخیره‌سازی واقعی در پایگاه داده (SQLite در برابر رابط کاربری)

**نتیجه بررسی:** داده‌ها **واقعاً در پایگاه داده SQLite** ذخیره می‌شوند و صرفاً داده‌های نمایشی در رابط کاربری نیستند.

- مسیر فایل پایگاه داده زنده روی دیسک: [gamification.sqlite](file:///d:/eshraghnew/data/gamification.sqlite)
- وضعیت متادیتا (`gamification_meta`):
  - `initialized = 'true'`
  - `schema_version = '3'`
  - `updated_at = '2026-12-10T13:28:20.471Z'`
- تعداد جداول موجود در SQLite: **۲۶ جدول** (۲۵ جدول موجودیت + جدول `gamification_meta`)

| نام جدول SQLite | تعداد رکورد زنده | وضعیت و توضیح ممیزی |
| --- | :---: | --- |
| `gamification_skill_roadmaps` | **16** | هر ۱۶ مسیر مهارتی آزمایشی با ۴۸ مأموریت توکار (`missions`) |
| `gamification_skill_roadmap_submissions` | **32** | سوابق ارسال و ارزیابی کاربران روی ۱۶ مسیر مهارتی |
| `gamification_multi_role_collabs` | **1** | سناریوی همکاری چندنقشی `mrc_media_campaign_01` با ۴ مشارکت‌کننده |
| `gamification_user_profiles` | **14** | ۱ کاربر واقعی همگام‌سازی‌شده + ۵ کاربر آزمایشی A–E + ۸ نماینده نقش |
| `gamification_badges` | **12** | تعاریف نشان‌ها (نکته: در DB زنده عنوان قدیمی `نشان مهارت احرازشده` باقی مانده؛ بخش ۶) |
| `gamification_user_badges` | **61** | نشان‌های صادرشده برای کاربران (با تفکیک `targetSkillId`) |
| `gamification_point_types` | **4** | پیشرفت (XP)، مشارکت، اعتبار اجتماعی، فعالیت جمعی |
| `gamification_point_ledger` | **89** | دفترکل تراکنش‌های امتیاز |
| `gamification_missions` | **20** | مأموریت‌های عمومی ۷ فصل و مأموریت‌های خدمات |
| `gamification_user_missions` | **280** | وضعیت مأموریت‌های عمومی کاربران |
| `gamification_progression_paths` | **2** | مسیر پیشرفت عمومی ۷ فصلی و مسیر مکمل |
| `gamification_user_path_progress` | **16** | پیشرفت کاربران در مسیرهای پیشرفت |
| `gamification_service_paths` | **3** | مسیرهای اختصاصی خدمات (شهریه تکریمی، بیمه، حمایت آموزشی) |
| `gamification_user_service_paths` | **17** | وضعیت ۸ مرحله‌ای درخواست خدمت کاربران |
| `gamification_levels` | **5** | سطوح ۵گانه کاربر |
| `gamification_rules` / `gamification_rule_versions` | **4 / 4** | قوانین و نسخه‌های Rule Engine |
| `gamification_event_definitions` | **23** | تعاریف رویدادهای سیستم |
| `gamification_event_log` | **0** | **شکاف مهم:** هیچ رویدادی در جدول لاگ رویداد ثبت نشده (توضیح در بخش ۲ و ۶) |
| `gamification_audit_logs` | **124** | لاگ ممیزی عملیات‌ها |
| `gamification_fraud_alerts` | **8** | **یافته بحرانی:** ۸ هشدار `cap_exceeded` روی کاربر `usr-test-b` (توضیح در بخش ۶) |
| `gamification_audiences` / `campaigns` / `rewards` / `badge_chains` | **5 / 1 / 3 / 1** | مخاطبان، کمپین، پاداش‌ها و زنجیره نشان‌ها |

> [!WARNING]
> **نکته معماری درباره ذخیره‌سازی (`server/gamification/database.ts`):** اگرچه ذخیره‌سازی در SQLite واقعی انجام می‌شود، ساختار تمام ۲۵ جدول به شکل `(id TEXT PRIMARY KEY, sort_order INTEGER, payload TEXT, updated_at TEXT)` است (الگوی Document-in-SQLite بدون کلید خارجی رابطه‌ای یا ایندکس روی `userId` / `roadmapId`) و تابع `saveSnapshot()` در [database.ts](file:///d:/eshraghnew/server/gamification/database.ts#L105-L125) در هر بار ذخیره، کل جداول را `DELETE` و مجدداً `INSERT` می‌کند.

---

### ۱.۲. فهرست کامل ۱۶ مسیر مهارتی و تمام ۴۸ مأموریت (استخراج‌شده مستقیم از SQLite زنده)

در تمام ۱۶ مسیر:
- تعداد مأموریت هر مسیر: **۳ مأموریت** (مجموعاً **۴۸ مأموریت**).
- وزن مأموریت‌ها: مرحله ۱ = **۲۵٪**، مرحله ۲ = **۳۵٪**، مرحله ۳ = **۴۰٪** (جمع = **۱۰۰٪**).
- **یافته مهم در مورد «شرط تکمیل»:** در پایگاه داده زنده، فیلد `conditionTree` در **هر ۴۸ مأموریت برابر `null`** است! تکمیل هر مأموریت صرفاً از طریق بررسی انسانی ارزیاب (`verificationMethod = evaluator_review` یا در مسیر ۱۳ مرحله ۳ `expert_authority`) و رعایت زنجیره پیش‌نیاز (`prerequisiteMissionIds`: مرحله ۲ نیازمند تأیید مرحله ۱، مرحله ۳ نیازمند تأیید مرحله ۲) انجام می‌شود و هیچ شرط ترکیبی Rule Engine روی این ۴۸ مأموریت ثبت نشده است.
- ۳ مسیر به صورت `isTopicLevelOnly: true` علامت‌گذاری شده‌اند (`sr_03_live_host`، `sr_04_influencers`، `sr_14_fact_check`) تا درختواره اصلی تغییر نکند.
- تطابق عنوان با `src/data/official-roles.json`: ۱۳ عنوان دقیقاً منطبق و **۳ عنوان نامنطبق** هستند (`گردانندگی گفتگوهای لایو` [موضوع آزمایشی]، `برنامه‌نویسی Front-end`، `آموزش‌های پایه و ترویج بینش رسانه‌ای`).

| # | شناسه مسیر (`roadmapId`) | نقش ← حوزه ← تخصص ← مهارت | تعداد مأموریت | شناسه مأموریت (`missionId`) | عنوان مأموریت | وزن | شرط تکمیل واقعی در سیستم و ارزیاب |
| :---: | --- | --- | :---: | --- | --- | :---: | --- |
| ۱ | `sr_01_essay` | آفرینشگر ← متون ادبی ← نویسندگی ادبی ← **یادداشت / جستار** (`exp-sk-01-essay`) | ۳ | `sr_01_essay_m1`<br>`sr_01_essay_m2`<br>`sr_01_essay_m3` | مرحله ۱ · معرفی و ارائه شواهد: یادداشت / جستار<br>مرحله ۲ · مأموریت عملی: یادداشت / جستار<br>مرحله ۳ · ارزیابی و تأیید توانمندی: یادداشت / جستار | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب تحریریه و متون ادبی)<br>`conditionTree: null` · پیش‌نیاز: `sr_01_essay_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_01_essay_m2` · تأیید `evaluator_review` |
| ۲ | `sr_02_pottery` | آفرینشگر ← هنرهای تجسمی ← هنرهای دستی ← **سفالگری** (`exp-sk-02-pottery`) | ۳ | `sr_02_pottery_m1`<br>`sr_02_pottery_m2`<br>`sr_02_pottery_m3` | مرحله ۱ · معرفی و ارائه شواهد: سفالگری<br>مرحله ۲ · مأموریت عملی: سفالگری<br>مرحله ۳ · ارزیابی و تأیید توانمندی: سفالگری | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (استادکار ارزیاب هنرهای دستی)<br>`conditionTree: null` · پیش‌نیاز: `sr_02_pottery_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_02_pottery_m2` · تأیید `evaluator_review` |
| ۳ | `sr_03_live_host` | تعاملگر ← فردی ← **گردانندگی گفتگوهای لایو** *(موضوع آزمایشی، `topicOnly`)* (`exp-sk-03-live-host`) | ۳ | `sr_03_live_host_m1`<br>`sr_03_live_host_m2`<br>`sr_03_live_host_m3` | مرحله ۱ · معرفی و ارائه شواهد: گردانندگی گفتگوهای لایو<br>مرحله ۲ · مأموریت عملی: گردانندگی گفتگوهای لایو<br>مرحله ۳ · ارزیابی و تأیید توانمندی: گردانندگی گفتگوهای لایو | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب اجرا و مدیریت گفتگو)<br>`conditionTree: null` · پیش‌نیاز: `sr_03_live_host_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_03_live_host_m2` · تأیید `evaluator_review` |
| ۴ | `sr_04_influencers` | تعاملگر ← شبکه‌ای ← **ارتباط با موثرین** *(موضوع آزمایشی، `topicOnly`)* (`exp-sk-04-influencers`) | ۳ | `sr_04_influencers_m1`<br>`sr_04_influencers_m2`<br>`sr_04_influencers_m3` | مرحله ۱ · معرفی و ارائه شواهد: ارتباط با موثرین<br>مرحله ۲ · مأموریت عملی: ارتباط با موثرین<br>مرحله ۳ · ارزیابی و تأیید توانمندی: ارتباط با موثرین | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب تعاملات شبکه‌ای)<br>`conditionTree: null` · پیش‌نیاز: `sr_04_influencers_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_04_influencers_m2` · تأیید `evaluator_review` |
| ۵ | `sr_05_campaigns` | توزیعگر ← عرضه و پخش ← عرضه محتوای دیجیتال ← **کمپین و تبلیغات مجازی** (`exp-sk-05-campaigns`) | ۳ | `sr_05_campaigns_m1`<br>`sr_05_campaigns_m2`<br>`sr_05_campaigns_m3` | مرحله ۱ · معرفی و ارائه شواهد: کمپین و تبلیغات مجازی<br>مرحله ۲ · مأموریت عملی: کمپین و تبلیغات مجازی<br>مرحله ۳ · ارزیابی و تأیید توانمندی: کمپین و تبلیغات مجازی | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب کمپین و توزیع دیجیتال)<br>`conditionTree: null` · پیش‌نیاز: `sr_05_campaigns_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_05_campaigns_m2` · تأیید `evaluator_review` |
| ۶ | `sr_06_telegram` | توزیعگر ← سکوهای مجازی ← کانال پیام‌رسان ← **تلگرام** (`exp-sk-06-telegram`) | ۳ | `sr_06_telegram_m1`<br>`sr_06_telegram_m2`<br>`sr_06_telegram_m3` | مرحله ۱ · معرفی و ارائه شواهد: تلگرام<br>مرحله ۲ · مأموریت عملی: تلگرام<br>مرحله ۳ · ارزیابی و تأیید توانمندی: تلگرام | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب مدیریت سکوهای پیام‌رسان)<br>`conditionTree: null` · پیش‌نیاز: `sr_06_telegram_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_06_telegram_m2` · تأیید `evaluator_review` |
| ۷ | `sr_07_ido_relation` | سفیر ← رابط نهادهای رسمی ← نهادهای فرهنگی ← **سازمان تبلیغات اسلامی** (`exp-sk-07-ido`) | ۳ | `sr_07_ido_relation_m1`<br>`sr_07_ido_relation_m2`<br>`sr_07_ido_relation_m3` | مرحله ۱ · معرفی و ارائه شواهد: سازمان تبلیغات اسلامی<br>مرحله ۲ · مأموریت عملی: سازمان تبلیغات اسلامی<br>مرحله ۳ · ارزیابی و تأیید توانمندی: سازمان تبلیغات اسلامی | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب تعاملات نهادی)<br>`conditionTree: null` · پیش‌نیاز: `sr_07_ido_relation_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_07_ido_relation_m2` · تأیید `evaluator_review` |
| ۸ | `sr_08_mosque_local` | سفیر ← رابط حلقه‌های جغرافیایی ← فعالیت‌های بومی / محلی ← **محوریت مساجد** (`exp-sk-08-mosques`) | ۳ | `sr_08_mosque_local_m1`<br>`sr_08_mosque_local_m2`<br>`sr_08_mosque_local_m3` | مرحله ۱ · معرفی و ارائه شواهد: محوریت مساجد<br>مرحله ۲ · مأموریت عملی: محوریت مساجد<br>مرحله ۳ · ارزیابی و تأیید توانمندی: محوریت مساجد | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب فعالیت‌های محلی و مسجدی)<br>`conditionTree: null` · پیش‌نیاز: `sr_08_mosque_local_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_08_mosque_local_m2` · تأیید `evaluator_review` |
| ۹ | `sr_09_frontend` | فناور ← نرم‌افزار ← توسعه نرم‌افزار ← **برنامه‌نویسی Front-end** (`exp-sk-09-frontend`) | ۳ | `sr_09_frontend_m1`<br>`sr_09_frontend_m2`<br>`sr_09_frontend_m3` | مرحله ۱ · معرفی و ارائه شواهد: برنامه‌نویسی Front-end<br>مرحله ۲ · مأموریت عملی: برنامه‌نویسی Front-end<br>مرحله ۳ · ارزیابی و تأیید توانمندی: برنامه‌نویسی Front-end | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب ارشد مهندسی نرم‌افزار)<br>`conditionTree: null` · پیش‌نیاز: `sr_09_frontend_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_09_frontend_m2` · تأیید `evaluator_review` |
| ۱۰ | `sr_10_ai_agent` | فناور ← داده و هوش مصنوعی ← هوش مصنوعی AI ← **توسعه عامل هوشمند و ربات AI Agent / Bot** (`exp-sk-10-ai-agent`) | ۳ | `sr_10_ai_agent_m1`<br>`sr_10_ai_agent_m2`<br>`sr_10_ai_agent_m3` | مرحله ۱ · معرفی و ارائه شواهد: توسعه عامل هوشمند و ربات AI Agent / Bot<br>مرحله ۲ · مأموریت عملی: توسعه عامل هوشمند و ربات AI Agent / Bot<br>مرحله ۳ · ارزیابی و تأیید توانمندی: توسعه عامل هوشمند و ربات AI Agent / Bot | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب تخصصی هوش مصنوعی)<br>`conditionTree: null` · پیش‌نیاز: `sr_10_ai_agent_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_10_ai_agent_m2` · تأیید `evaluator_review` |
| ۱۱ | `sr_11_media_research` | متفکر رسانه ← پژوهشگر و مؤلف رسانه ← پژوهش ← **پژوهش کاربردی رسانه** (`exp-sk-11-media-research`) | ۳ | `sr_11_media_research_m1`<br>`sr_11_media_research_m2`<br>`sr_11_media_research_m3` | مرحله ۱ · معرفی و ارائه شواهد: پژوهش کاربردی رسانه<br>مرحله ۲ · مأموریت عملی: پژوهش کاربردی رسانه<br>مرحله ۳ · ارزیابی و تأیید توانمندی: پژوهش کاربردی رسانه | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (هیئت ارزیابی پژوهش رسانه)<br>`conditionTree: null` · پیش‌نیاز: `sr_11_media_research_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_11_media_research_m2` · تأیید `evaluator_review` |
| ۱۲ | `sr_12_media_literacy` | متفکر رسانه ← مربی و منتور رسانه‌ای ← ترویج رسانه ← **آموزش‌های پایه و ترویج بینش رسانه‌ای** (`exp-sk-12-media-literacy`) | ۳ | `sr_12_media_literacy_m1`<br>`sr_12_media_literacy_m2`<br>`sr_12_media_literacy_m3` | مرحله ۱ · معرفی و ارائه شواهد: آموزش‌های پایه و ترویج بینش رسانه‌ای<br>مرحله ۲ · مأموریت عملی: آموزش‌های پایه و ترویج بینش رسانه‌ای<br>مرحله ۳ · ارزیابی و تأیید توانمندی: آموزش‌های پایه و ترویج بینش رسانه‌ای | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب آموزش و ترویج رسانه)<br>`conditionTree: null` · پیش‌نیاز: `sr_12_media_literacy_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_12_media_literacy_m2` · تأیید `evaluator_review` |
| ۱۳ | `sr_13_fiqh_law` | مرجع پاسخ ← کنشگر علمی-تخصصی در رسانه ← علوم و معارف اسلامی ← **فقه، حقوق، احکام و مسائل مستحدثه** (`exp-sk-13-fiqh`) | ۳ | `sr_13_fiqh_law_m1`<br>`sr_13_fiqh_law_m2`<br>`sr_13_fiqh_law_m3` | مرحله ۱ · معرفی و ارائه شواهد: فقه، حقوق، احکام و مسائل مستحدثه<br>مرحله ۲ · مأموریت عملی: فقه، حقوق، احکام و مسائل مستحدثه<br>مرحله ۳ · ارزیابی و تأیید توانمندی: فقه، حقوق، احکام و مسائل مستحدثه | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (کارشناس واجد صلاحیت فقهی و حقوقی)<br>`conditionTree: null` · پیش‌نیاز: `sr_13_fiqh_law_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_13_fiqh_law_m2` · تأیید **`expert_authority`** |
| ۱۴ | `sr_14_fact_check` | مرجع پاسخ ← ارزیاب و راستی‌آزمای علمی-تخصصی در رسانه ← **اعتبارسنجی محتوا** *(موضوع آزمایشی، `topicOnly`)* (`exp-sk-14-fact-check`) | ۳ | `sr_14_fact_check_m1`<br>`sr_14_fact_check_m2`<br>`sr_14_fact_check_m3` | مرحله ۱ · معرفی و ارائه شواهد: اعتبارسنجی محتوا<br>مرحله ۲ · مأموریت عملی: اعتبارسنجی محتوا<br>مرحله ۳ · ارزیابی و تأیید توانمندی: اعتبارسنجی محتوا | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب تخصصی راستی‌آزمایی)<br>`conditionTree: null` · پیش‌نیاز: `sr_14_fact_check_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_14_fact_check_m2` · تأیید `evaluator_review` |
| ۱۵ | `sr_15_prod_mgr` | پیشران ← مدیر تیم رسانه‌ای ← مدیریت / مسئولیت ← **مدیر تولید** (`exp-sk-15-prod-mgr`) | ۳ | `sr_15_prod_mgr_m1`<br>`sr_15_prod_mgr_m2`<br>`sr_15_prod_mgr_m3` | مرحله ۱ · معرفی و ارائه شواهد: مدیر تولید<br>مرحله ۲ · مأموریت عملی: مدیر تولید<br>مرحله ۳ · ارزیابی و تأیید توانمندی: مدیر تولید | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب مدیریت تولید رسانه‌ای)<br>`conditionTree: null` · پیش‌نیاز: `sr_15_prod_mgr_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_15_prod_mgr_m2` · تأیید `evaluator_review` |
| ۱۶ | `sr_16_podcast_dir` | پیشران ← مدیر تیم رسانه‌ای ← کارگردانی ← **پادکست** (`exp-sk-16-podcast-dir`) | ۳ | `sr_16_podcast_dir_m1`<br>`sr_16_podcast_dir_m2`<br>`sr_16_podcast_dir_m3` | مرحله ۱ · معرفی و ارائه شواهد: پادکست<br>مرحله ۲ · مأموریت عملی: پادکست<br>مرحله ۳ · ارزیابی و تأیید توانمندی: پادکست | ۲۵٪<br>۳۵٪<br>۴۰٪ | `conditionTree: null` · پیش‌نیاز: ندارد · تأیید `evaluator_review` (ارزیاب کارگردانی و تولید صوتی)<br>`conditionTree: null` · پیش‌نیاز: `sr_16_podcast_dir_m1` · تأیید `evaluator_review`<br>`conditionTree: null` · پیش‌نیاز: `sr_16_podcast_dir_m2` · تأیید `evaluator_review` |

---

## ۲. بررسی موتور گیمیفیکیشن

### ۲.۱. محاسبه درصد پیشرفت

- **در مسیرهای مهارتی (۱۶ مسیر):** تابع `computeSkillRoadmapReport()` در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L97-L214) فقط وزن مأموریت‌های فعال (`isActive === true`) با وضعیت دقیق `approved` را جمع می‌زند (`approvedWeight += m.weight` در خطوط `127-129`) و خروجی را `Math.min(100, approvedWeight)` برمی‌گرداند. وضعیت‌های `submitted_for_review`، `needs_revision` و `rejected` سهم **۰٪** دارند. اعتبارسنجی جمع وزن‌ها (`validateSkillRoadmapWeights` در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L76-L94)) تضمین می‌کند مجموع وزن مأموریت‌های فعال دقیقاً برابر `100` باشد.
- **در مسیر پیشرفت عمومی ۷ فصلی:** تابع `evaluateProgressionPathsForUser()` در [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L790-L930) نسبت `earnedWeight / totalWeight` را برای فصل‌های قابل‌اعمال (با پشتیبانی از `branchConditionTree` و `fastTrackConditionTree`) محاسبه می‌کند.

### ۲.۲. نحوه تشخیص تکمیل مأموریت

- **در مسیرهای مهارتی:** صرفاً از طریق چرخه ارسال و بررسی ارزیاب (`submitSkillRoadmapMission` در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L247-L357) و `reviewSkillRoadmapMission` در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L361-L569)).
  - **ایراد ۱ (شکاف Rule Engine):** فیلد `mission.conditionTree` در `skill-roadmap-engine.ts` **اصلاً خوانده یا ارزیابی نمی‌شود**.
  - **ایراد ۲ (باگ امنیتی/منطقی دورزدن پیش‌نیاز):** تابع `submitSkillRoadmapMission` پیش‌نیازها (`prerequisiteMissionIds`) را در خطوط `270-281` چک می‌کند، اما تابع `reviewSkillRoadmapMission` در خطوط `399-440` **هیچ بررسی پیش‌نیازی انجام نمی‌دهد** و اگر رکورد ارسال وجود نداشته باشد، آن را خودکار ساخته و تأیید می‌کند (تأییدشده با تست زنده `EV_AUDIT_PREREQ_BYPASS_ON_REVIEW` در بخش ۴).
- **در مأموریت‌های عمومی:** تابع `evaluateMissionsForUser()` در [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L650-L785) هر گام را با `evaluateRuleGroup(step.conditionTree, facts)` ارزیابی می‌کند.
  - **ایراد بحرانی (باگ تکرار پاداش روی مأموریت تکرارپذیر):** در خط `692` و خطوط `748-770` از [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L692-L774)، برای مأموریتی با `maxCompletions > 1` (مانند `m_ch6_collab_verified` با `maxCompletions: 5`)، چون `completedStepIds` پس از تکمیل ریست نمی‌شود و شرط واقعی (`collaborationsConfirmedCount >= 1`) همچنان برقرار است، هر فراخوانی مجدد `syncAllUsersProgress()` دوباره `completionCount` را افزایش داده و با کلید idempotency جدید (`c2`, `c3`, ..., `c5`) امتیاز را تکرار می‌کند تا به سقف روزانه خورده و در `gamification_fraud_alerts` هشدار `cap_exceeded` تولید کند!

### ۲.۳. نحوه صدور نشان

- در مسیرهای مهارتی، `reviewSkillRoadmapMission()` در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L454-L547) تابع مرکزی `executeRewardActions()` در [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L333-L525) را با `targetSkillId: roadmap.skillId` صدا می‌زند:
  - تأیید مرحله ۱ ← `badge_skill_portfolio_submitted` («نمونه کار ارائه کرده») + `25 XP`
  - تأیید مرحله ۲ ← `badge_skill_practical_done` («فعالیت عملی انجام داده») + `40 XP`
  - تأیید مرحله ۳ ← `badge_skill_evaluated` («مهارت ارزیابی شده») + `60 XP`
  - **احراز رسمی:** فقط زمانی که `mission.stageNumber >= 3 && skillVerificationDecision === 'verified'` باشد، `badge_skill_verified_single` («مهارت احرازشده») + `50` امتیاز اعتبار اجتماعی صادر می‌شود.
  - **نکته:** مقدار امتیاز مراحل (`25 / 40 / 60` و `50`) در خطوط `482` و `525` از [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L482-L525) **به‌صورت ثابت در کد (Hardcoded)** نوشته شده و از پنل مدیریت قابل تنظیم نیست.

### ۲.۴. منطق تفکیک خوداظهاری، ارزیابی‌شده و احرازشده

- در مدل `UserSkillRecord`، دو فیلد `declaredLevel` (`1..4`) و `verifiedLevel` (`0..4`) و فیلد ۷وضعیتی `verificationStatus` (`self_declared`, `documented`, `pending_evaluation`, `evaluated`, `verified`, `rejected`, `expired`) به‌طور جداگانه نگهداری می‌شوند.
- در `computeSkillRoadmapReport()` خطوط `170-184` از [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L170-L184)، خروجی به ۴ وضعیت `skillDisplayState` (`self_declared`, `portfolio_submitted`, `evaluated`, `verified`) نگاشت می‌شود.
- **ایراد جزئی در نمایش مرحله ۲:** برای مهارتی که مرحله ۱ و ۲ آن تأیید شده (پیشرفت ۶۰٪ مانند `sr_10_ai_agent` و `sr_13_fiqh_law`) اما مرحله ۳ هنوز تأیید نشده، `skillDisplayState` همچنان `portfolio_submitted` («مهارت دارای نمونه‌کار») برمی‌گرداند و وضعیت میانی «فعالیت عملی انجام‌شده» در `skillDisplayState` تفکیک نشده است (هرچند نشان «فعالیت عملی انجام داده» صادر می‌شود).

### ۲.۵. جلوگیری از ثبت رویداد و پاداش تکراری (Idempotency)

- **لایه رویداد عمومی (`processGamificationEvent`):** وجود `idempotencyKey` را در `state.eventLog` چک می‌کند.
- **لایه پاداش (`executeRewardActions`):** در خطوط `393` و `468-475` از [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L393-L475) از تکرار رکورد `pointLedger` و `userBadges` برای همان `actionKey` جلوگیری می‌کند.
- **لایه مسیر مهارتی:** `submitSkillRoadmapMission` (خطوط `289-295`) ارسال مجدد مأموریت تأییدشده یا کلید تکراری را با `duplicate: true` متوقف می‌کند. `reviewSkillRoadmapMission` (خطوط `426-438`) نیز تأیید تکراری با همان تصمیم و همان `idemKey` را متوقف می‌کند.
- **دو شکاف واقعی کشف‌شده در ممیزی:**
  1. **رکوردهای پیش‌ساخته (`seed.ts`):** سابمیشن‌های ازپیش‌تأییدشده در seed فاقد `lastIdempotencyKey` و فاقد رکورد متناظر در `point_ledger` هستند؛ در نتیجه تأیید مجدد مرحله ۱ در تست زنده Dry Run (بخش ۴) باعث صدور **یک‌باره `+25 XP` اضافی** شد (نشان تکرار نشد اما XP مجدداً محاسبه شد).
  2. **گسست از Event Bus (`gamification_event_log = 0`):** هیچ‌یک از توابع `submitSkillRoadmapMission`، `reviewSkillRoadmapMission` و `advanceMultiRoleCollabParticipant` رویدادی به `processGamificationEvent` ارسال نمی‌کنند و در جدول `gamification_event_log` صفر رکورد ثبت شده است.

---

## ۳. بررسی کاربران آزمایشی (استخراج مستقیم از SQLite زنده)

در پایگاه داده زنده **۱۴ کاربر** وجود دارد (۱ کاربر واقعی همگام‌سازی‌شده + ۵ کاربر آزمایشی فاز اول A–E + ۸ نماینده نقش‌های اصلی برای ۱۶ مسیر مهارتی):

| شناسه کاربر (`userId`) | نام کاربر | مهارت‌ها (سطح خوداظهاری / سطح ارزیابی‌شده) | وضعیت احراز مهارت | وضعیت مأموریت‌های مسیر مهارتی (۱۶ مسیر) |
| --- | --- | --- | --- | --- |
| `live_phone_09112713098` | کاربر 3098 *(کاربر زنده)* | ۱. انتخاب و بازنشر محتوا (`3 / 0`)<br>۲. مدیریت کانال تلگرام (`3 / 3`)<br>۳. برنامه‌ریزی محتوایی (`3 / 3`)<br>۴. ارتباط اسناد پیوست‌شده (`3 / 0`) | ۱. خوداظهاری<br>۲. **احرازشده**<br>۳. **احرازشده**<br>۴. خوداظهاری | بدون ارسال در ۱۶ مسیر مهارتی (۰ سابمیشن) |
| `usr-test-a` | حسین محمدی (کاربر A · تازه‌وارد) | ۱. متن کوتاه / کپشن (`3 / 0`)<br>۲. یادداشت / جستار (`2 / 0`) | هر دو خوداظهاری | ۰ سابمیشن (۰ نشان) |
| `usr-test-b` | سید محمدمهدی حسینی (کاربر B · متخصص باتجربه) | ۱. یادداشت / جستار (`4 / 4`)<br>۲. پاسخگویی کلامی و اعتقادی (`4 / 4`)<br>۳. تحلیل جریان رسانه‌ای (`3 / 3`) | ۱ و ۲. **احرازشده**<br>۳. **ارزیابی‌شده** | ۰ سابمیشن در ۱۶ مسیر (۹ نشان عمومی؛ **۸ هشدار `cap_exceeded` فعال در DB**) |
| `usr-test-c` | زهرا سادات موسوی (کاربر C · فعال اجتماعی) | ۱. طراحی پوستر فرهنگی (`4 / 0`) | مستند ارائه‌شده (`documented`) | ۰ سابمیشن در ۱۶ مسیر (۳ نشان اجتماعی) |
| `usr-test-d` | علیرضا کریمی (کاربر D · دارای رسانه) | ۱. تولید و اجرا پادکست (`3 / 0`) | خوداظهاری | ۰ سابمیشن (۰ نشان؛ ۱ رسانه احرازشده و ۱ رسانه خوداظهاری) |
| `usr-test-e` | مهدی رضاییان (کاربر E · متقاضی خدمت) | ۱. توسعه اپلیکیشن وب (`4 / 0`)<br>۲. ساخت ربات بله و ایتا (`3 / 0`) | ۱. در انتظار ارزیابی<br>۲. خوداظهاری | ۰ سابمیشن (متقاضی مسیر خدمت شهریه تکریمی) |
| `usr-role-1-creator` | امیرحسین نجفی (نماینده آفرینشگر) | ۱. یادداشت / جستار (`4 / 4`)<br>۲. سفالگری (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_01_essay`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_02_pottery`: m1 ← **submitted_for_review** (۰٪) |
| `usr-role-2-interactor` | فاطمه طاهری (نماینده تعاملگر) | ۱. گردانندگی گفتگوهای لایو (`4 / 3`)<br>۲. ارتباط با موثرین (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_03_live_host`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_04_influencers`: m1 ← **approved**، m2 ← **rejected** (۲۵٪) |
| `usr-role-3-distributor` | محمدجواد صادقی (نماینده توزیعگر) | ۱. کمپین و تبلیغات مجازی (`4 / 3`)<br>۲. تلگرام (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_05_campaigns`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_06_telegram`: m1 ← **approved** (۲۵٪؛ مالکیت کانال احرازنشده) |
| `usr-role-4-ambassador` | مصطفی اکبری (نماینده سفیر) | ۱. سازمان تبلیغات اسلامی (`4 / 2`)<br>۲. محوریت مساجد (`2 / 0`) | ۱. **ارزیابی‌شده** *(احرازنشده)*<br>۲. خوداظهاری | `sr_07_ido_relation`: m1, m2, m3 ← **approved** با `not_verified` (۱۰۰٪ بدون نشان احراز)<br>`sr_08_mosque_local`: ۰ ارسال (۰٪) |
| `usr-role-5-technologist` | سجاد رضایی (نماینده فناور) | ۱. برنامه‌نویسی Front-end (`4 / 4`)<br>۲. توسعه عامل هوشمند AI (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_09_frontend`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_10_ai_agent`: m1, m2 ← **approved** (۶۰٪) |
| `usr-role-6-thinker` | مریم کاظمی (نماینده متفکر رسانه) | ۱. پژوهش کاربردی رسانه (`4 / 4`)<br>۲. آموزش‌های پایه بینش رسانه‌ای (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_11_media_research`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_12_media_literacy`: m1 ← **submitted_for_review** (۰٪) |
| `usr-role-7-authority` | حجت‌الاسلام مهدی شریفی (نماینده مرجع پاسخ) | ۱. فقه، حقوق، احکام (`4 / 0`)<br>۲. اعتبارسنجی محتوا (`2 / 0`) | ۱. در انتظار ارزیابی<br>۲. خوداظهاری | `sr_13_fiqh_law`: m1, m2 ← **approved**، m3 ← **submitted_for_review** (۶۰٪)<br>`sr_14_fact_check`: ۰ ارسال (۰٪) |
| `usr-role-8-driver` | حامد جلالی (نماینده پیشران) | ۱. مدیر تولید (`4 / 3`)<br>۲. پادکست (`2 / 0`) | ۱. **احرازشده**<br>۲. خوداظهاری | `sr_15_prod_mgr`: m1, m2, m3 ← **approved** (۱۰۰٪، احراز)<br>`sr_16_podcast_dir`: m1 ← **needs_revision** (۰٪) |

---

## ۴ و ۵. اجرای تست و شواهد قابل راستی‌آزمایی

تست‌های زیر روی یک کپی ایزوله از SQLite و سرور Express واقعی (`POST /api/gamification/...`) و همچنین بررسی خواندنی رابط کاربری زنده (`http://localhost:6500`) اجرا شده‌اند.

### ۴.۱. جدول اجرای سناریوها (۱۰ سناریوی الزامی + ۳ تست ممیزی تکمیلی)

| شناسه تست | وضعیت اولیه | اقدام انجام‌شده | نتیجه مورد انتظار | نتیجه واقعی سیستم و شواهد | وضعیت |
| :---: | --- | --- | --- | --- | :---: |
| **S1** | `usr-role-4-ambassador` روی `sr_08_mosque_local`؛ مهارت `محوریت مساجد` ثبت‌شده با سطح خوداظهاری `2` و بدون ارسال | بررسی گزارش مسیر (`computeSkillRoadmapReport`) پیش از ارسال هر مأموریت | پیشرفت `0%`، وضعیت `self_declared`، هیچ نشان احرازشده صادر نشود | `progressPercent: 0`، `skillDisplayState: "self_declared"`، `issuedBadges: []`، `evaluatedSkillLevel: 0` | **موفق** |
| **S2** | ادامه S1 (`sr_08_mosque_local` پیشرفت `0%`) | ارسال مرحله ۱ (`sr_08_mosque_local_m1`) عبر `POST /skill-roadmaps/submit` و سپس تأیید عبر `POST /skill-roadmaps/review` | پیش از تأیید `0%`؛ پس از تأیید `25%`، نشان «نمونه کار ارائه کرده»، بدون نشان احرازشده | `submissionId: srs-1796909405463-k3loz`؛ پیش از تأیید `0%`؛ پس از تأیید `25%`، `displayState: "portfolio_submitted"`، پاداش: `نشان «نمونه کار ارائه کرده: محوریت مساجد»` + `+25 XP` | **موفق** |
| **S3** | `sr_08_mosque_local` پیشرفت `25%` | ارسال `sr_08_mosque_local_m2` ← رد توسط ارزیاب (`rejected`) ← اصلاح و ارسال مجدد ← تأیید (`approved`) | در زمان رد پیشرفت ثابت `25%`؛ با اصلاح `revisionCount = 1`؛ پس از تأیید `60%` و نشان مرحله ۲ | `pctWhileRejected: 25`، `revisionCount: 1`، `pctAfterApprove: 60`، نشان‌ها: `["فعالیت عملی انجام داده", "نمونه کار ارائه کرده"]` | **موفق** |
| **S4** | `sr_08_mosque_local` پیشرفت `60%` | ارسال `sr_08_mosque_local_m3` برای بررسی ارزیاب بدون ثبت نظر ارزیاب | پیشرفت نباید ۱۰۰٪ شود؛ `pendingCount = 1` و `progressPercent = 60` | `submissionId: srs-1796909405560-8innq`، `pctWhilePendingReview: 60`، `pendingCount: 1` | **موفق** |
| **S5** | ادامه S4 (`sr_08_mosque_local_m3` در انتظار بررسی) | تأیید مرحله ۳ توسط ارزیاب با `decision: "approved"`، `skillVerificationDecision: "verified"` و سطح `4` | پیشرفت `100%`، وضعیت `verified`، سطح ارزیابی‌شده `4`، صدور نشان «مهارت احرازشده» | `pct: 100`، `displayState: "verified"`، `evaluatedLevel: 4`، پاداش‌ها: نشان «مهارت ارزیابی شده»، `+60 XP`، نشان «مهارت احرازشده»، `+50 اعتبار اجتماعی` | **موفق** |
| **S6** | `usr-role-4-ambassador` روی `sr_07_ido_relation` (مراحل ۱ تا ۳ تأییدشده با `skillVerificationDecision: "not_verified"`) | بررسی گزارش مسیر و لیست نشان‌های فعال کاربر برای `exp-sk-07-ido` | پیشرفت `100%`، وضعیت `evaluated`، **عدم صدور** نشان «مهارت احرازشده» | `pct: 100`، `displayState: "evaluated"`، `badges: ["نمونه کار ارائه کرده", "فعالیت عملی انجام داده", "مهارت ارزیابی شده"]` (بدون نشان احراز) | **موفق** |
| **S7** | `usr-role-1-creator` دارای دو مهارت `sr_01_essay` (تکمیل و احراز) و `sr_02_pottery` (مأموریت ۱ در انتظار بررسی) | مقایسه وضعیت دو مهارت کاربر | مهارت اول `100%` و `verified`؛ مهارت دوم کاملاً مستقل، `0%` و `self_declared` بدون نشت نشان | `sr_01_essay`: `100% / verified / 4 نشان`؛ `sr_02_pottery`: `0% / self_declared / []` | **موفق** |
| **S8** | پس از تکمیل `sr_08_mosque_local_m3` با `xpPre = 195` و `badgesPre = 7` | ارسال مجدد همان مأموریت و تأیید مجدد با همان `idempotencyKey` | علامت‌گذاری `duplicate: true` و بدون تغییر XP یا تعداد نشان | `subDuplicateFlag: true`، `revDuplicateFlag: true`، `xpPost: 195`، `badgesPost: 7` *(اما برای رکوردهای Seed که `lastIdempotencyKey` ندارند، در Dry Run زنده یک‌بار XP اضافه محاسبه شد ← **ناقص**)* | **ناقص** |
| **S9** | `usr-role-5-technologist` روی `sr_10_ai_agent` (مراحل ۱ و ۲ تأییدشده = `25+35 = 60%`) | ۱) تغییر نامعتبر وزن‌ها به `20/30/30` (جمع `80`) عبر `POST /skill-roadmaps`<br>۲) تغییر معتبر به `20/30/50` (جمع `100`) | ۱) رد درخواست با خطای `400`<br>۲) پذیرش با `200` و بازمحاسبه پیشرفت کاربر از `60%` به `50%` | ۱) `HTTP 400`: «مجموع وزن مأموریت‌های فعال باید دقیقاً ۱۰۰ درصد باشد (مجموع فعلی: 80 درصد).»<br>۲) `HTTP 200`، `pctBeforeWeightChange: 60` ← `pctAfterWeightChange: 50` | **موفق** |
| **S10** | همکاری چندنقشی `mrc_media_campaign_01` با ۴ نقش و سهم‌های `30% / 25% / 25% / 20%` | پیشبرد تنها مشارکت‌کننده اول (`usr-role-1-creator`) به مرحله `outcome_confirmed` عبر `POST /multi-role-collabs/advance` | فقط برای نفر اول نشان همکاری موفق صادر شود و مراحل ۳ نفر دیگر مستقل بماند | `grantsForCreator: ["نشان «همکار موفق شبکه»", "+80 امتیاز مشارکت", "+70 امتیاز فعالیت جمعی"]`؛ سایر اعضا مستقل در `evaluated` (`25%`)، `in_progress` (`25%`) و `accepted` (`20%`) باقی ماندند | **موفق** |
| **M1 (تست Dry Run)** | `usr-role-7-authority` روی `sr_13_fiqh_law` با پیشرفت واقعی `60%` | فراخوانی `POST /skill-roadmaps/dry-run` برای شبیه‌سازی تأیید و احراز مرحله ۳ | نمایش شبیه‌سازی `100%` بدون هرگونه تغییر در دیتابیس واقعی | `beforePct: 60`، `simulatedAfterPct: 100`، `actualDbPctAfterDryRun: 60`، `unchanged: true` | **موفق** |
| **M2 (تست دورزدن پیش‌نیاز)** | `usr-role-7-authority` روی `sr_14_fact_check` با ۰ ارسال (مراحل ۱ و ۲ شروع‌نشده) | ارسال مستقیم `POST /skill-roadmaps/review` برای **مرحله ۳** (`sr_14_fact_check_m3`) با `decision: "approved"` و `skillVerificationDecision: "verified"` | **باید رد شود (`HTTP 400`)** زیرا پیش‌نیازهای مرحله ۱ و ۲ تأیید نشده‌اند | **تست شکست خورد!** پاسخ **`HTTP 200`** برگشت، پیشرفت `40%` شد، مهارت `verified` شد و نشان‌های `مهارت احرازشده` و `مهارت ارزیابی شده` بدون انجام مراحل ۱ و ۲ صادر شدند! | **ناموفق** |
| **M3 (تست همگام‌سازی زنده DB)** | فایل زنده `data/gamification.sqlite` پس از چند بار باز شدن اپلیکیشن | بررسی مستقیم جدول `gamification_fraud_alerts` و `gamification_user_missions` در SQLite زنده | عدم تکرار پاداش روی یک همکاری واحد | **۸ هشدار `cap_exceeded`** برای `usr-test-b` ثبت شده زیرا `syncAllUsersProgress()` در هر sync مأموریت `m_ch6_collab_verified` (`maxCompletions: 5`) را دوباره تکمیل می‌کند | **ناموفق** |

---

### ۴.۲. شواهد بصری رابط کاربری (تأییدشده توسط میزبان روی `http://localhost:6500`)

تصویر زیر توسط عامل مرورگر در محیط زنده `http://localhost:6500` گرفته و مسیر آن توسط میزبان (`BROWSER_HOST_FACTS`) تأیید شده است. در این تصویر (نمای کاربری موبایل برای `امیرحسین نجفی · نماینده نقش آفرینشگر`) تفکیک دو مهارت زیرمجموعه یک نقش، شمارنده‌های وضعیت (`۲ مهارت ثبت‌شده · ۰ مستندشده · ۱ احرازشده رسمی`)، نمایش جداگانه نوار خوداظهاری در برابر ارزیابی‌شده برای `یادداشت / جستار` (`✓ احرازشده · خیلی خوب / خیلی خوب`) در مقابل `سفالگری` (`خوداظهاری · متوسط / احراز نشده`) و وضعیت `شروع‌نشده` مراحل ۲ و ۳ `سفالگری` به‌وضوح دیده می‌شود:

![نمای واقعی داشبورد کاربری درخت مهارت و تفکیک خوداظهاری و احرازشده](C:/Users/Mamad_Surface/.gemini/antigravity/brain/e34b53cf-c130-43e5-a691-7ca1d3f24f18/browser_evidence/52406c48-81cd-495a-aaf8-1d6bda352e7a/final_step_24.png)

---

## ۶. گزارش نهایی و فهرست اولویت‌بندی‌شده ایرادات

### ۶.۱. ماتریس وضعیت نهایی (بر مبنای شواهد عینی)

| حوزه / قابلیت مورد ممیزی | وضعیت نهایی | خلاصه دلیل و استناد |
| --- | :---: | --- |
| ذخیره‌سازی ۱۶ مسیر مهارتی و ۴۸ مأموریت در پایگاه داده SQLite واقعی | **موفق** | هر ۱۶ مسیر، ۴۸ مأموریت و ۳۲ سابمیشن روی دیسک در `data/gamification.sqlite` ذخیره شده‌اند. |
| محاسبه درصد پیشرفت مبتنی بر وزن‌های مأموریت‌های تأییدشده + قفل جمع ۱۰۰٪ | **موفق** | در تست‌های S2، S3، S4، S5 و S9 تأیید شد؛ `submitted_for_review` سهم ۰٪ دارد. |
| تفکیک مستقل سطح خوداظهاری، ارزیابی‌شده و احرازشده + تفکیک ۱۰۰٪ مسیر از احراز رسمی | **موفق** | در S1، S5، S6، S7 و اسکرین‌شات زنده تأیید شد (فقط وضعیت میانی مرحله ۲ در `skillDisplayState` جزئی‌نگر نیست). |
| جداسازی پیشرفت دو مهارت یک کاربر و همکاری چندنقشی با سهم مستقل | **موفق** | در S7 و S10 با داده‌های واقعی تأیید شد. |
| اجرای آزمایشی بدون تغییر داده (Dry Run) | **موفق** | در M1 (`beforePct: 60`، `simulatedAfterPct: 100`، دیتابیس واقعی `60%`) تأیید شد. |
| کنترل پیش‌نیازها در تمام مسیرهای API (جلوگیری از تأیید مستقیم مرحله ۳) | **ناموفق** | در M2 (`EV_AUDIT_PREREQ_BYPASS_ON_REVIEW`) با `HTTP 200` دور زده شد. |
| امنیت و احراز هویت / تفکیک دسترسی روی API گیمیفیکیشن (`/api/gamification/*`) | **ناموفق** | هیچ Middleware احراز هویت یا RBAC در [router.ts](file:///d:/eshraghnew/server/gamification/router.ts#L65-L94) وجود ندارد؛ هر کلاینتی می‌تواند کل API ادمین را صدا بزند. |
| پایداری پاداش‌دهی مأموریت‌های تکرارپذیر در `syncAllUsersProgress` | **ناموفق** | باگ فعال در دیتابیس زنده (۸ هشدار `cap_exceeded` روی `usr-test-b` در M3). |
| یکتایی کامل پاداش‌ها و رویدادها (Idempotency + Event Bus) | **ناقص** | برای ارسال‌های جدید کار می‌کند (S8)، اما رکوردهای Seed در تأیید مجدد `+25 XP` اضافه دادند و `gamification_event_log` صفر رکورد دارد. |
| تنظیم‌پذیری کامل شرط تکمیل و امتیازها بدون کدنویسی در آزمایشگاه ۱۶ مسیر | **ناقص** | تمام ۴۸ مأموریت `conditionTree: null` دارند، موتور آن را ارزیابی نمی‌کند، رابط کاربری ویرایشگر شرط و انتخاب کاربر هدف ندارد و امتیاز مراحل (`25/40/60/50`) در کد ثابت است. |
| همگام‌سازی Migration دیتابیس زنده و انطباق کامل عناوین با `official-roles.json` | **ناقص** | عنوان قدیمی `نشان مهارت احرازشده` در DB زنده مانده و ۳ عنوان مسیر با `official-roles.json` تطابق رشته‌ای دقیق ندارند. |
| آپلود فایل واقعی برای مستندات مأموریت‌های مهارتی | **تست‌نشده** | **زیرساخت وجود ندارد:** فرم کاربری (`UserSkillRoadmapsSection.tsx`) فقط متن و لینک می‌گیرد و زیرساخت آپلود/ذخیره‌سازی فایل باینری پیاده‌سازی نشده است. |
| تست هم‌زمانی چندفرایندی روی SQLite (Multi-process write contention) | **تست‌نشده** | با توجه به کش درون‌حافظه‌ای `this.cache` و بازنویسی کامل جداول در `saveSnapshot()`، در محیط چندپراسس تست نشده و ریسک تداخل داده دارد. |
| تست E2E تغییردهنده درون مرورگر (ارسال توسط کاربر ← تأیید در پنل ادمین با کلیک واقعی UI) | **تست‌نشده** | به دلیل الزام خواندنی بودن این ممیزی، تعامل تغییردهنده در مرورگر اجرا نشد (تست‌های تغییر داده در لایه HTTP/SQLite ایزوله انجام شدند). |

---

### ۶.۲. فهرست ایرادات و اصلاحات ضروری به ترتیب اولویت

#### اولویت بحرانی (P0 — مسدودکننده برای محیط واقعی)
1. **افزودن احراز هویت و کنترل دسترسی نقش‌محور (Auth / RBAC) به [router.ts](file:///d:/eshraghnew/server/gamification/router.ts):** تفکیک کامل مسیرهای مدیریتی/ارزیابی (`/review`, `/rules`, `/points/manual-adjust`, `/service-paths/decide`, `/reset-seed`) از مسیرهای کاربری و استخراج `actor` و `userId` از توکن نشست معتبر به‌جای بدنه درخواست کلاینت.
2. **اجبار بررسی پیش‌نیازها و وجود سابمیشن در `reviewSkillRoadmapMission`:** در [skill-roadmap-engine.ts](file:///d:/eshraghnew/src/gamification/skill-roadmap-engine.ts#L399-L420) پیش از تأیید هر مرحله، تأیید شدن تمام `prerequisiteMissionIds` الزامی شود (و امکان ساخت خودکار سابمیشن برای مراحل قفل‌شده مسدود گردد).
3. **رفع باگ تکرار پاداش مأموریت‌های تکرارپذیر (`maxCompletions > 1`):** در `evaluateMissionsForUser` در [engine.ts](file:///d:/eshraghnew/src/gamification/engine.ts#L692-L774)، تکمیل مجدد مأموریت تکرارپذیر باید به یک **رویداد/موجودیت جدید** (مثلاً `collaborationId` جدید) گره بخورد، نه اینکه در هر `syncAllUsersProgress()` با همان حقیقت تجمعی قبلی دوباره پاداش صادر شود.

#### اولویت بالا (P1 — یکپارچگی موتور و قوانین)
4. **اتصال عملیات مسیرهای مهارتی و همکاری چندنقشی به Event Bus (`processGamificationEvent`):** ثبت رویدادهای واقعی در `gamification_event_log` تا قوانین Rule Engine بتوانند به ارسال/تأیید مراحل مهارتی واکنش نشان دهند.
5. **بستن شکاف Idempotency روی رکوردهای Seed و حذف XP ثابت از کد:** تنظیم `lastIdempotencyKey` و رکوردهای متناظر `point_ledger` در `seed.ts`، و انتقال مقدار XP/امتیاز اعتبار هر مرحله (`25/40/60/50`) به فیلد قابل تنظیم در دیتابیس/پنل مدیریت.
6. **پشتیبانی واقعی از `conditionTree` در مسیرهای مهارتی:** ارزیابی `mission.conditionTree` در `skill-roadmap-engine.ts` و افزودن ویرایشگر شرط (Rule Builder) و مدیریت `assignedUserIds` در `SkillRoadmapsLabView.tsx`.

#### اولویت متوسط (P2 — کیفیت داده، ذخیره‌سازی و تجربه کاربری)
7. **بازطراحی لایه ذخیره SQLite در [database.ts](file:///d:/eshraghnew/server/gamification/database.ts):** جایگزینی الگوی `DELETE + Bulk Re-insert` در هر درخواست با عملیات `UPSERT` ردیفی و افزودن ستون‌های ایندکس‌شده (`user_id`, `roadmap_id`, `status`) و حذف وابستگی به کش تک‌پراسس برای آماده شدن در استقرار چندفرایندی.
8. **افزودن زیرساخت آپلود فایل مستندات:** ایجاد Endpoint امن آپلود فایل + انتخابگر فایل در `UserSkillRoadmapsSection.tsx` (به‌جای محدودیت صرف به لینک متنی).
9. **همگام‌سازی داده‌های Seed و درختواره:** افزودن Migration سبک برای به‌روزرسانی عنوان نشان (`مهارت احرازشده`) در دیتابیس‌های موجود، یکسان‌سازی ۳ عنوان نامنطبق با `official-roles.json`، و افزودن وضعیت نمایشی `practical_completed` برای مرحله ۲ (`60%`) در `skillDisplayState`.

#### اولویت پایین (P3 — ظرافت‌های رابط کاربری)
10. **فارسی‌سازی کلیدهای خام در خروجی Dry Run و اصلاح هم‌پوشانی سایدبار:** جایگزینی کلیدهای انگلیسی `approve` / `approve_and_verify` در پیام نتیجه Dry Run با معادل فارسی، و تنظیم فاصله پایینی کارت خلاصه در سایدبار `#admin` در رزولوشن `1440×900`.
